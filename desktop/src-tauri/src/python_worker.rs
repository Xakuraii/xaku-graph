use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

use crate::backend_manager::{resolve_backend_dir, resolve_python_executable};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MAX_STDERR_LINES: usize = 50;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerStatusSnapshot {
    pub running: bool,
    pub pid: Option<u32>,
    pub protocol_version: Option<String>,
    pub backend_dir: Option<String>,
    pub recent_stderr: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerProgressPayload {
    pub request_id: Option<String>,
    pub job_id: String,
    pub stage: String,
    pub percent: Option<f64>,
}

type PendingMap = Arc<Mutex<HashMap<String, mpsc::Sender<Value>>>>;
type ProgressCallback = Arc<dyn Fn(WorkerProgressPayload) + Send + Sync>;

struct ActiveWorker {
    child: Child,
    stdin: ChildStdin,
    protocol_version: String,
}

pub struct PythonWorkerManager {
    worker: Mutex<Option<ActiveWorker>>,
    pending: PendingMap,
    stderr_lines: Arc<Mutex<VecDeque<String>>>,
    progress_cb: Mutex<Option<ProgressCallback>>,
}

impl Default for PythonWorkerManager {
    fn default() -> Self {
        Self {
            worker: Mutex::new(None),
            pending: Arc::new(Mutex::new(HashMap::new())),
            stderr_lines: Arc::new(Mutex::new(VecDeque::with_capacity(MAX_STDERR_LINES))),
            progress_cb: Mutex::new(None),
        }
    }
}

/// Searches for a bundled PyInstaller sidecar executable (`xakugraph-worker.exe` or `xakugraph-worker`).
pub fn resolve_bundled_worker_exe() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let parent = exe.parent()?;
    let names = if cfg!(target_os = "windows") {
        ["xakugraph-worker.exe", "binaries/xakugraph-worker.exe"]
    } else {
        ["xakugraph-worker", "binaries/xakugraph-worker"]
    };
    for name in names {
        let candidate = parent.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

impl PythonWorkerManager {
    pub fn set_progress_callback(&self, cb: ProgressCallback) {
        if let Ok(mut guard) = self.progress_cb.lock() {
            *guard = Some(cb);
        }
    }

    fn emit_progress(&self, payload: WorkerProgressPayload) {
        if let Ok(guard) = self.progress_cb.lock() {
            if let Some(cb) = guard.as_ref() {
                cb(payload);
            }
        }
    }

    pub fn status(&self) -> WorkerStatusSnapshot {
        let mut guard = self.worker.lock().expect("worker mutex poisoned");
        let mut running = false;
        let mut pid = None;
        let mut protocol_version = None;

        if let Some(active) = guard.as_mut() {
            match active.child.try_wait() {
                Ok(None) => {
                    running = true;
                    pid = Some(active.child.id());
                    protocol_version = Some(active.protocol_version.clone());
                }
                _ => {
                    *guard = None;
                }
            }
        }

        let stderr = self
            .stderr_lines
            .lock()
            .map(|q| q.iter().cloned().collect())
            .unwrap_or_default();

        WorkerStatusSnapshot {
            running,
            pid,
            protocol_version,
            backend_dir: resolve_backend_dir().map(|p| p.to_string_lossy().into_owned()),
            recent_stderr: stderr,
        }
    }

    fn spawn_worker_locked(
        &self,
        guard: &mut Option<ActiveWorker>,
        progress_cb: Option<ProgressCallback>,
    ) -> Result<(), String> {
        if let Some(active) = guard.as_mut() {
            if matches!(active.child.try_wait(), Ok(None)) {
                return Ok(());
            }
            *guard = None;
        }

        let mut cmd = if let Some(bundled) = resolve_bundled_worker_exe() {
            Command::new(bundled)
        } else {
            let backend_dir = resolve_backend_dir().ok_or_else(|| {
                "Could not locate XakuGraph backend/ directory or bundled xakugraph-worker"
                    .to_string()
            })?;
            let python_bin = resolve_python_executable(&backend_dir);
            let mut c = Command::new(python_bin);
            c.args(["-u", "-m", "app.workers.stdio_worker"])
                .current_dir(&backend_dir);
            c
        };

        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn Python stdio worker: {e}"))?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to attach Python worker stdin".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to attach Python worker stdout".to_string())?;
        let stderr = child
            .stderr
            .take()
            .ok_or_else(|| "Failed to attach Python worker stderr".to_string())?;

        // Drain stderr into ring buffer so worker never deadlocks on full pipe
        let stderr_buf = Arc::clone(&self.stderr_lines);
        thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines().map_while(Result::ok) {
                if let Ok(mut q) = stderr_buf.lock() {
                    if q.len() >= MAX_STDERR_LINES {
                        q.pop_front();
                    }
                    q.push_back(line);
                }
            }
        });

        let (ready_tx, ready_rx) = mpsc::channel::<Result<String, String>>();
        let pending = Arc::clone(&self.pending);

        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut ready_tx_opt = Some(ready_tx);
            let mut buf = String::new();

            loop {
                buf.clear();
                match reader.read_line(&mut buf) {
                    Ok(0) => break,
                    Ok(_) => {
                        let trimmed = buf.trim();
                        if trimmed.is_empty() {
                            continue;
                        }
                        let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
                            continue;
                        };
                        let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        match msg_type {
                            "ready" => {
                                let proto = val
                                    .get("protocol_version")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("1.0")
                                    .to_string();
                                if let Some(tx) = ready_tx_opt.take() {
                                    let _ = tx.send(Ok(proto));
                                }
                            }
                            "progress" => {
                                if let Some(ref cb) = progress_cb {
                                    if let Ok(payload) =
                                        serde_json::from_value::<WorkerProgressPayload>(val.clone())
                                    {
                                        cb(payload);
                                    }
                                }
                            }
                            "response" => {
                                if let Some(req_id) = val.get("request_id").and_then(|v| v.as_str())
                                {
                                    let tx_opt =
                                        pending.lock().ok().and_then(|mut map| map.remove(req_id));
                                    if let Some(tx) = tx_opt {
                                        let _ = tx.send(val);
                                    }
                                }
                            }
                            _ => {}
                        }
                    }
                    Err(_) => break,
                }
            }

            if let Some(tx) = ready_tx_opt.take() {
                let _ = tx.send(Err(
                    "Python worker exited before ready handshake".to_string()
                ));
            }
            if let Ok(mut map) = pending.lock() {
                for (_req_id, tx) in map.drain() {
                    let _ = tx.send(json!({
                        "type": "response",
                        "ok": false,
                        "error": {
                            "code": "WORKER_EXITED",
                            "status": 503,
                            "message": "Python worker terminated unexpectedly."
                        }
                    }));
                }
            }
        });

        let protocol_version = match ready_rx.recv_timeout(Duration::from_secs(30)) {
            Ok(Ok(ver)) => ver,
            Ok(Err(err)) => {
                let _ = child.kill();
                return Err(err);
            }
            Err(_) => {
                let _ = child.kill();
                return Err("Timed out waiting for Python worker ready handshake".to_string());
            }
        };

        *guard = Some(ActiveWorker {
            child,
            stdin,
            protocol_version,
        });
        Ok(())
    }

    pub fn ensure_started(&self) -> Result<WorkerStatusSnapshot, String> {
        let cb = self.progress_cb.lock().ok().and_then(|g| g.clone());
        {
            let mut guard = self
                .worker
                .lock()
                .map_err(|_| "Worker mutex poisoned".to_string())?;
            self.spawn_worker_locked(&mut guard, cb)?;
        }
        Ok(self.status())
    }

    pub fn call(
        &self,
        method: &str,
        params: Value,
        job_id: Option<String>,
        timeout_ms: Option<u64>,
    ) -> Result<Value, String> {
        let request_id = format!("req-{}", uuid::Uuid::new_v4());
        let (tx, rx) = mpsc::channel::<Value>();
        {
            let mut map = self
                .pending
                .lock()
                .map_err(|_| "Pending map mutex poisoned".to_string())?;
            map.insert(request_id.clone(), tx);
        }

        let cb = self.progress_cb.lock().ok().and_then(|g| g.clone());
        let write_result = {
            let mut guard = self
                .worker
                .lock()
                .map_err(|_| "Worker mutex poisoned".to_string())?;
            if let Err(err) = self.spawn_worker_locked(&mut guard, cb) {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&request_id);
                }
                return Err(err);
            }
            let active = guard.as_mut().expect("worker spawned");
            let frame = json!({
                "request_id": request_id,
                "method": method,
                "params": params,
                "job_id": job_id,
            });
            let serialized = format!("{}\n", frame);
            active
                .stdin
                .write_all(serialized.as_bytes())
                .and_then(|_| active.stdin.flush())
        };

        if let Err(err) = write_result {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&request_id);
            }
            // Do NOT auto-retry non-idempotent operations; surface clean error
            return Err(format!("Failed to write request to Python worker: {err}"));
        }

        let timeout = Duration::from_millis(timeout_ms.unwrap_or(120_000));
        let response = match rx.recv_timeout(timeout) {
            Ok(resp) => resp,
            Err(_) => {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&request_id);
                }
                if let Some(jid) = job_id {
                    let _ = self.cancel_job(&jid);
                }
                return Err(format!(
                    "Python worker call '{method}' timed out after {} ms",
                    timeout.as_millis()
                ));
            }
        };

        if response.get("ok").and_then(|v| v.as_bool()) == Some(true) {
            Ok(response.get("result").cloned().unwrap_or(Value::Null))
        } else {
            let err_obj = response.get("error").cloned().unwrap_or(Value::Null);
            let msg = err_obj
                .get("message")
                .and_then(|v| v.as_str())
                .unwrap_or("Python worker error")
                .to_string();
            let code = err_obj
                .get("code")
                .and_then(|v| v.as_str())
                .unwrap_or("INTERNAL");
            Err(format!("[{code}] {msg}"))
        }
    }

    pub fn cancel_job(&self, job_id: &str) -> Result<bool, String> {
        let res = self.call("cancel", json!({ "job_id": job_id }), None, Some(5_000))?;
        Ok(res
            .get("cancelled")
            .and_then(|v| v.as_bool())
            .unwrap_or(false))
    }

    pub fn restart(&self) -> Result<WorkerStatusSnapshot, String> {
        self.stop();
        self.ensure_started()
    }

    pub fn stop(&self) {
        let mut active_opt = {
            let Ok(mut guard) = self.worker.lock() else {
                return;
            };
            guard.take()
        };

        if let Some(mut active) = active_opt.take() {
            let frame = json!({
                "request_id": format!("shutdown-{}", uuid::Uuid::new_v4()),
                "method": "shutdown",
                "params": {},
            });
            let _ = active
                .stdin
                .write_all(format!("{}\n", frame).as_bytes())
                .and_then(|_| active.stdin.flush());
            thread::sleep(Duration::from_millis(120));
            if matches!(active.child.try_wait(), Ok(None)) {
                let _ = active.child.kill();
                let _ = active.child.wait();
            }
        }
    }

    /// Helper used only when emitting synthetic progress in tests.
    #[allow(dead_code)]
    pub fn trigger_progress_for_test(&self, payload: WorkerProgressPayload) {
        self.emit_progress(payload);
    }
}

/// Validates and writes uploaded bytes into a safe staging directory for Python worker ingestion.
pub fn stage_temp_file_in_dir(
    staging_root: &Path,
    filename: &str,
    bytes: &[u8],
) -> Result<PathBuf, String> {
    if bytes.is_empty() {
        return Err("Uploaded file is empty.".to_string());
    }
    let clean_name = Path::new(filename)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "Invalid filename".to_string())?
        .replace(
            |c: char| !(c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-'),
            "_",
        );

    if clean_name.is_empty() || clean_name == "." || clean_name == ".." {
        return Err("Invalid filename".to_string());
    }

    std::fs::create_dir_all(staging_root)
        .map_err(|e| format!("Failed to create staging dir: {e}"))?;
    let target = staging_root.join(format!("{}_{}", uuid::Uuid::new_v4(), clean_name));
    std::fs::write(&target, bytes).map_err(|e| format!("Failed to stage file: {e}"))?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_stage_temp_file_sanitizes_and_writes() {
        let dir = std::env::temp_dir().join(format!("xakugraph_stage_{}", std::process::id()));
        let staged = stage_temp_file_in_dir(&dir, "../../evil name.csv", b"a,b\n1,2\n")
            .expect("staging succeeds");
        assert!(staged.is_file());
        assert!(staged.starts_with(&dir));
        let name = staged.file_name().unwrap().to_string_lossy();
        assert!(name.ends_with("evil_name.csv"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_python_worker_roundtrip_and_restart() {
        if resolve_backend_dir().is_none() {
            return;
        }
        let mgr = PythonWorkerManager::default();
        let st = mgr.ensure_started().expect("worker starts");
        assert!(st.running);
        assert_eq!(st.protocol_version.as_deref(), Some("1.0"));

        let res = mgr
            .call("datasets.sample", json!({}), None, Some(15_000))
            .expect("sample dataset succeeds");
        assert_eq!(res["summary"]["row_count"], 30);

        let restarted = mgr.restart().expect("restart succeeds");
        assert!(restarted.running);
        mgr.stop();
        assert!(!mgr.status().running);
    }
}
