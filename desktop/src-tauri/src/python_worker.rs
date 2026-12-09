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
    pub runtime_mode: String,
    pub data_dir: Option<String>,
    pub recent_stderr: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct RuntimeStorageConfig {
    pub data_dir: Option<PathBuf>,
    pub runtime_mode: String,
}

impl Default for RuntimeStorageConfig {
    fn default() -> Self {
        Self {
            data_dir: None,
            runtime_mode: "development".to_string(),
        }
    }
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

#[cfg(target_os = "windows")]
mod win_job {
    use std::ffi::c_void;
    use std::mem::size_of;
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;

    const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS: i32 = 9;
    const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x0000_2000;

    #[repr(C)]
    #[derive(Default)]
    struct IoCounters {
        read_operation_count: u64,
        write_operation_count: u64,
        other_operation_count: u64,
        read_transfer_count: u64,
        write_transfer_count: u64,
        other_transfer_count: u64,
    }

    #[repr(C)]
    #[derive(Default)]
    struct JobObjectBasicLimitInformation {
        per_process_user_time_limit: i64,
        per_job_user_time_limit: i64,
        limit_flags: u32,
        minimum_working_set_size: usize,
        maximum_working_set_size: usize,
        active_process_limit: u32,
        affinity: usize,
        priority_class: u32,
        scheduling_class: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct JobObjectExtendedLimitInformation {
        basic_limit_information: JobObjectBasicLimitInformation,
        io_info: IoCounters,
        process_memory_limit: usize,
        job_memory_limit: usize,
        peak_process_memory_used: usize,
        peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateJobObjectW(security_attrs: *const c_void, name: *const u16) -> *mut c_void;
        fn SetInformationJobObject(
            job: *mut c_void,
            info_class: i32,
            info: *const c_void,
            info_len: u32,
        ) -> i32;
        fn AssignProcessToJobObject(job: *mut c_void, process: *mut c_void) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    pub struct JobGuard(*mut c_void);
    unsafe impl Send for JobGuard {}
    unsafe impl Sync for JobGuard {}

    impl Drop for JobGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    CloseHandle(self.0);
                }
            }
        }
    }

    pub fn bind_kill_on_close(child: &Child) -> Option<JobGuard> {
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return None;
            }
            let mut info = JobObjectExtendedLimitInformation::default();
            info.basic_limit_information.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok_set = SetInformationJobObject(
                job,
                JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS,
                &info as *const _ as *const c_void,
                size_of::<JobObjectExtendedLimitInformation>() as u32,
            );
            if ok_set == 0 {
                CloseHandle(job);
                return None;
            }
            let ok_assign = AssignProcessToJobObject(job, child.as_raw_handle());
            if ok_assign == 0 {
                CloseHandle(job);
                return None;
            }
            Some(JobGuard(job))
        }
    }
}

struct ActiveWorker {
    child: Child,
    stdin: ChildStdin,
    protocol_version: String,
    #[cfg(target_os = "windows")]
    _job: Option<win_job::JobGuard>,
}

pub struct PythonWorkerManager {
    worker: Mutex<Option<ActiveWorker>>,
    pending: PendingMap,
    stderr_lines: Arc<Mutex<VecDeque<String>>>,
    progress_cb: Mutex<Option<ProgressCallback>>,
    storage: Mutex<RuntimeStorageConfig>,
}

impl Default for PythonWorkerManager {
    fn default() -> Self {
        Self {
            worker: Mutex::new(None),
            pending: Arc::new(Mutex::new(HashMap::new())),
            stderr_lines: Arc::new(Mutex::new(VecDeque::with_capacity(MAX_STDERR_LINES))),
            progress_cb: Mutex::new(None),
            storage: Mutex::new(RuntimeStorageConfig::default()),
        }
    }
}

impl Drop for PythonWorkerManager {
    fn drop(&mut self) {
        self.stop();
    }
}

fn is_dir_writable(dir: &Path) -> bool {
    if std::fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(format!(".xakugraph_write_probe_{}", std::process::id()));
    match std::fs::write(&probe, b"ok") {
        Ok(()) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Resolves bundled PyInstaller worker inside `start_dir` (prefers onedir `runtime/`).
pub fn resolve_bundled_worker_exe_from(start_dir: &Path) -> Option<PathBuf> {
    let candidates = if cfg!(target_os = "windows") {
        [
            start_dir.join("runtime").join("xakugraph-worker.exe"),
            start_dir
                .join("resources")
                .join("runtime")
                .join("xakugraph-worker.exe"),
            start_dir.join("xakugraph-worker.exe"),
            start_dir.join("binaries").join("xakugraph-worker.exe"),
        ]
    } else {
        [
            start_dir.join("runtime").join("xakugraph-worker"),
            start_dir
                .join("resources")
                .join("runtime")
                .join("xakugraph-worker"),
            start_dir.join("xakugraph-worker"),
            start_dir.join("binaries").join("xakugraph-worker"),
        ]
    };
    candidates.into_iter().find(|candidate| candidate.is_file())
}

/// Searches beside the running executable for a bundled PyInstaller worker.
pub fn resolve_bundled_worker_exe() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let parent = exe.parent()?;
    resolve_bundled_worker_exe_from(parent)
}

/// Determines isolated data storage location for Portable, Setup-Installed, or Development mode.
pub fn resolve_runtime_storage_for(
    exe_dir: &Path,
    app_data_dir: Option<&Path>,
    has_bundled_worker: bool,
) -> RuntimeStorageConfig {
    let is_portable =
        exe_dir.join(".portable").is_file() || std::env::var_os("XAKUGRAPH_PORTABLE").is_some();

    if is_portable {
        let local_data = exe_dir.join("data");
        if is_dir_writable(&local_data) {
            return RuntimeStorageConfig {
                data_dir: Some(local_data),
                runtime_mode: "portable".to_string(),
            };
        }
        let fallback = std::env::temp_dir()
            .join("XakuGraph_Portable_ReadOnly")
            .join("data");
        let _ = std::fs::create_dir_all(&fallback);
        return RuntimeStorageConfig {
            data_dir: Some(fallback),
            runtime_mode: "portable_readonly".to_string(),
        };
    }

    if has_bundled_worker {
        let base_dir = app_data_dir.map(PathBuf::from).or_else(|| {
            std::env::var_os("LOCALAPPDATA").map(|p| PathBuf::from(p).join("com.xakugraph.studio"))
        });
        if let Some(base) = base_dir {
            let data_dir = base.join("data");
            let _ = std::fs::create_dir_all(&data_dir);
            return RuntimeStorageConfig {
                data_dir: Some(data_dir),
                runtime_mode: "installed".to_string(),
            };
        }
    }

    RuntimeStorageConfig::default()
}

impl PythonWorkerManager {
    pub fn configure_storage(&self, config: RuntimeStorageConfig) {
        if config.runtime_mode == "portable_readonly" {
            if let Ok(mut q) = self.stderr_lines.lock() {
                q.push_back(format!(
                    "[WARN] Portable folder is read-only; using isolated fallback data directory: {}",
                    config
                        .data_dir
                        .as_deref()
                        .map(|p| p.display().to_string())
                        .unwrap_or_default()
                ));
            }
        }
        if let Ok(mut guard) = self.storage.lock() {
            *guard = config;
        }
    }

    pub fn current_storage(&self) -> RuntimeStorageConfig {
        self.storage.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn staging_dir(&self, fallback_cache_dir: PathBuf) -> PathBuf {
        let storage = self.current_storage();
        if let Some(data_dir) = storage.data_dir {
            return data_dir.join("uploads_staging");
        }
        fallback_cache_dir.join("uploads")
    }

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

        let storage = self.current_storage();
        WorkerStatusSnapshot {
            running,
            pid,
            protocol_version,
            backend_dir: resolve_backend_dir().map(|p| p.to_string_lossy().into_owned()),
            runtime_mode: storage.runtime_mode,
            data_dir: storage.data_dir.map(|p| p.to_string_lossy().into_owned()),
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

        let storage = self.current_storage();
        if let Some(data_dir) = &storage.data_dir {
            cmd.env("XAKUGRAPH_DATA_DIR", data_dir);
        }
        cmd.env("XAKUGRAPH_RUNTIME_MODE", &storage.runtime_mode);
        cmd.env("PYTHONUTF8", "1");
        cmd.env("PYTHONIOENCODING", "utf-8");

        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn Python stdio worker: {e}"))?;

        #[cfg(target_os = "windows")]
        let _job = win_job::bind_kill_on_close(&child);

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
            #[cfg(target_os = "windows")]
            _job,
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
    fn test_resolve_bundled_worker_prefers_onedir_runtime() {
        let root = std::env::temp_dir().join(format!("xakugraph_rt_{}", std::process::id()));
        let rt_dir = root.join("runtime");
        std::fs::create_dir_all(&rt_dir).expect("create runtime dir");
        let exe_name = if cfg!(target_os = "windows") {
            "xakugraph-worker.exe"
        } else {
            "xakugraph-worker"
        };
        let rt_exe = rt_dir.join(exe_name);
        let flat_exe = root.join(exe_name);
        std::fs::write(&rt_exe, b"rt").expect("write runtime marker");
        std::fs::write(&flat_exe, b"flat").expect("write flat marker");

        let found = resolve_bundled_worker_exe_from(&root).expect("worker resolves");
        assert_eq!(found, rt_exe);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_portable_and_installed_storage_isolation() {
        let root = std::env::temp_dir().join(format!("xakugraph_stor_{}", std::process::id()));
        let portable_dir = root.join("portable app 日本語");
        let app_data_dir = root.join("app_data");
        std::fs::create_dir_all(&portable_dir).expect("create portable dir");
        std::fs::write(portable_dir.join(".portable"), b"").expect("create .portable marker");

        let portable_cfg = resolve_runtime_storage_for(&portable_dir, Some(&app_data_dir), true);
        assert_eq!(portable_cfg.runtime_mode, "portable");
        assert_eq!(portable_cfg.data_dir, Some(portable_dir.join("data")));
        assert!(!app_data_dir.join("data").exists());

        let installed_dir = root.join("installed_app");
        std::fs::create_dir_all(&installed_dir).expect("create installed dir");
        let installed_cfg = resolve_runtime_storage_for(&installed_dir, Some(&app_data_dir), true);
        assert_eq!(installed_cfg.runtime_mode, "installed");
        assert_eq!(installed_cfg.data_dir, Some(app_data_dir.join("data")));

        let dev_cfg = resolve_runtime_storage_for(&installed_dir, Some(&app_data_dir), false);
        assert_eq!(dev_cfg.runtime_mode, "development");
        assert!(dev_cfg.data_dir.is_none());

        let _ = std::fs::remove_dir_all(&root);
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
