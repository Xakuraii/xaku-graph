use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
pub struct DesktopRuntimeInfo {
    pub core_version: String,
    pub app_version: String,
    pub platform: String,
    pub worker_running: bool,
    pub worker_pid: Option<u32>,
    pub protocol_version: Option<String>,
    pub backend_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NativeVectorResult {
    pub cosine_similarity: f64,
    pub cosine_distance: f64,
    pub euclidean_distance: f64,
    pub manhattan_distance: f64,
    pub dot_product: f64,
    pub dimension: usize,
}

/// Searches ancestor directories from `start_dir` for the XakuGraph `backend/` engine directory.
pub fn resolve_backend_dir_from(start_dir: &Path) -> Option<PathBuf> {
    for ancestor in start_dir.ancestors() {
        let direct_backend = ancestor.join("backend");
        if direct_backend
            .join("app")
            .join("workers")
            .join("stdio_worker.py")
            .is_file()
        {
            return Some(direct_backend);
        }
        if ancestor
            .join("app")
            .join("workers")
            .join("stdio_worker.py")
            .is_file()
        {
            return Some(ancestor.to_path_buf());
        }
    }
    None
}

/// Locates the backend directory using current working directory or current executable path.
pub fn resolve_backend_dir() -> Option<PathBuf> {
    if let Ok(cwd) = std::env::current_dir() {
        if let Some(found) = resolve_backend_dir_from(&cwd) {
            return Some(found);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            if let Some(found) = resolve_backend_dir_from(parent) {
                return Some(found);
            }
        }
    }
    if let Some(found) = resolve_backend_dir_from(Path::new(env!("CARGO_MANIFEST_DIR"))) {
        return Some(found);
    }
    None
}

/// Finds the preferred Python interpreter inside `backend_dir/.venv` or falls back to system Python.
pub fn resolve_python_executable(backend_dir: &Path) -> String {
    let candidates = if cfg!(target_os = "windows") {
        [
            backend_dir.join(".venv").join("Scripts").join("python.exe"),
            backend_dir.join(".venv").join("bin").join("python"),
        ]
    } else {
        [
            backend_dir.join(".venv").join("bin").join("python"),
            backend_dir.join(".venv").join("Scripts").join("python.exe"),
        ]
    };

    for candidate in candidates {
        if candidate.is_file() {
            return candidate.to_string_lossy().into_owned();
        }
    }

    if cfg!(target_os = "windows") {
        "python".to_string()
    } else {
        "python3".to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_resolve_backend_dir_from_nested_desktop_path() {
        let unique = format!("xakugraph_test_{}", std::process::id());
        let root = std::env::temp_dir().join(unique);
        let nested = root.join("desktop").join("src-tauri");
        let worker_dir = root.join("backend").join("app").join("workers");
        fs::create_dir_all(&nested).expect("create nested dir");
        fs::create_dir_all(&worker_dir).expect("create backend workers dir");
        fs::write(worker_dir.join("stdio_worker.py"), "# worker").expect("write marker file");

        let resolved = resolve_backend_dir_from(&nested);
        assert_eq!(resolved.as_deref(), Some(root.join("backend").as_path()));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_resolve_python_executable_prefers_venv() {
        let unique = format!("xakugraph_py_{}", std::process::id());
        let backend = std::env::temp_dir().join(unique);
        let venv_scripts = if cfg!(target_os = "windows") {
            backend.join(".venv").join("Scripts")
        } else {
            backend.join(".venv").join("bin")
        };
        let py_name = if cfg!(target_os = "windows") {
            "python.exe"
        } else {
            "python"
        };
        fs::create_dir_all(&venv_scripts).expect("create venv dir");
        let expected_py = venv_scripts.join(py_name);
        fs::write(&expected_py, "").expect("create python placeholder");

        assert_eq!(
            resolve_python_executable(&backend),
            expected_py.to_string_lossy()
        );
        let _ = fs::remove_dir_all(&backend);
    }
}
