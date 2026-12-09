# XakuGraph Desktop Shell Architecture (Tauri 2)

The `desktop/` application wraps the shared React UI (`web/dist`) in a native Windows Tauri 2 WebView2 shell (`xakugraph-desktop`), runs high-speed vector workloads directly in Rust (`xakugraph-core` with Rayon `parallel`), and manages a persistent Python 3.12 NDJSON `stdio_worker` process without requiring a local FastAPI HTTP server.

---

## 1. Component Topology

```text
+-------------------------------------------------------------------+
|                     xakugraph-desktop (Tauri 2)                   |
|  - WebView2 rendering web/dist (desktopAdapter -> Tauri IPC)      |
|  - Direct Rust IPC: compute_vector_similarity / inspect /         |
|    rank_vector_neighbors / compute_pairwise_vector_matrix         |
|  - PythonWorkerManager (`python_worker.rs`): persistent NDJSON    |
|    subprocess lifecycle, progress events, cancellation, restart   |
+-------------------------------+-----------------------------------+
                                |
          Length/line-delimited NDJSON over stdin/stdout
          (logs & print statements isolated to stderr)
                                |
+-------------------------------v-----------------------------------+
|              Python Worker (`app.workers.stdio_worker`)           |
|  - Bundled `xakugraph-worker.exe` sidecar OR `backend/.venv`      |
|  - Pure service-layer dispatcher (`app/workers/dispatcher.py`)   |
|  - Polars (`scan_parquet`), Scikit-Learn, SQLite (`data/xakugraph.db`) |
+-------------------------------------------------------------------+
```

*(Legacy `backend_manager.rs` FastAPI HTTP supervisor commands remain intact only for opt-in `VITE_ENGINE_MODE=http` fallback.)*

---

## 2. Persistent Python Worker (`desktop/src-tauri/src/python_worker.rs`)

- **Worker Discovery:** Checks `resolve_bundled_worker_exe()` (`xakugraph-worker.exe` or `binaries/xakugraph-worker.exe` beside `xakugraph-desktop.exe`) before falling back to `backend/.venv/Scripts/python.exe -u -m app.workers.stdio_worker` (or Unix `.venv/bin/python`).
- **Silent Windows Execution:** Spawns without flashing a console window via `CREATE_NO_WINDOW` (`0x0800_0000`) and bounds OpenMP/Polars thread pools (`POLARS_MAX_THREADS`, `OMP_NUM_THREADS`, `OPENBLAS_NUM_THREADS`, `MKL_NUM_THREADS`).
- **Protocol & Cancellation:** Uses `protocol_version: "1.0"` NDJSON messages (`ready`, `progress`, `response`) with a 30s ready handshake timeout, child cleanup on timeout, unique `request_id` correlation, cooperative cancellation (`cancel`), clean `shutdown`, and `restart` recovery.
- **File Staging:** `desktop_stage_temp_file` sanitizes uploaded filenames against traversal characters and writes bytes into a scoped temp directory (`xakugraph_staging`) before handing file paths to the Python worker.

---

## 3. Tauri IPC Commands (`desktop/src-tauri/src/main.rs`)

- **Native Rust Compute Commands:** `compute_vector_similarity`, `inspect_vector`, `rank_vector_neighbors`, `compute_pairwise_vector_matrix`, `get_core_version`, `get_desktop_runtime_info`
- **Worker Control & Dispatch Commands:** `python_worker_call`, `python_worker_cancel`, `python_worker_status`, `python_worker_restart`, `desktop_stage_temp_file`
- **Legacy Compatibility Commands:** `ensure_backend_running` (opt-in legacy HTTP startup on port `8000` only if explicitly requested)

---

## 4. Developer & Packaging Workflows

- **Desktop Dev Launch:** `./scripts/dev.ps1 -Desktop` (or `./scripts/dev.sh --desktop`) runs Vite on `http://localhost:5173` and launches `xakugraph-desktop` directly with Tauri IPC + persistent `stdio_worker` (no `uvicorn` process spawned). Pass `-LegacyHttp` for the legacy FastAPI path.
- **Release Binary:** `cargo build --release -p xakugraph-desktop` outputs `target/release/xakugraph-desktop.exe`.
- **Windows NSIS/MSI Packaging:** `./scripts/package-desktop.ps1` freezes `stdio_worker.py` via PyInstaller (`backend/xakugraph_worker.spec`) and runs `tauri build --config src-tauri/tauri.package.conf.json`. See [`docs/deployment/desktop-packaging.md`](../deployment/desktop-packaging.md).
