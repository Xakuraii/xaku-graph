# XakuGraph Desktop Shell Architecture (Tauri 2)

The `desktop/` application wraps the shared React UI (`web/dist`) in a native Windows Tauri 2 WebView2 shell (`xakugraph-desktop`), runs high-speed vector workloads directly in Rust (`xakugraph-core` with Rayon `parallel`), and manages a persistent Python 3.12 NDJSON `stdio_worker` process directly over `stdin`/`stdout` (zero HTTP server).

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
          Line-delimited NDJSON over stdin/stdout
          (logs & print statements isolated to stderr)
                                |
+-------------------------------v-----------------------------------+
|              Python Worker (`app.workers.stdio_worker`)           |
|  - Bundled `xakugraph-worker.exe` sidecar OR `backend/.venv`      |
|  - Pure service-layer dispatcher (`app/workers/dispatcher.py`)   |
|  - Polars (`scan_parquet`), Scikit-Learn, SQLite (`data/xakugraph.db`) |
+-------------------------------------------------------------------+
```

---

## 2. Backend Discovery & Persistent Python Worker (`backend_manager.rs`, `python_worker.rs`)

- **Worker & Runtime Discovery (`backend_manager.rs`):** Locates `backend/app/workers/stdio_worker.py` across ancestor paths and prefers `backend/.venv/Scripts/python.exe` (or `.venv/bin/python` on Unix), falling back cleanly when frozen sidecar binaries exist.
- **Sidecar Binary Resolution (`resolve_bundled_worker_exe`):** Checks `xakugraph-worker.exe` or `binaries/xakugraph-worker.exe` beside `xakugraph-desktop.exe` before falling back to developer `backend/.venv`.
- **Silent Windows Execution:** Spawns without flashing a console window via `CREATE_NO_WINDOW` (`0x0800_0000`) and bounds OpenMP/Polars thread pools (`POLARS_MAX_THREADS`, `OMP_NUM_THREADS`, `OPENBLAS_NUM_THREADS`, `MKL_NUM_THREADS`).
- **Protocol & Cancellation:** Uses `protocol_version: "1.0"` NDJSON messages (`ready`, `progress`, `response`) with a 30s ready handshake timeout (killing stalled child processes on timeout), unique `request_id` correlation, cooperative cancellation (`cancel`), clean `shutdown`, and `restart` recovery.
- **File Staging:** `desktop_stage_temp_file` sanitizes uploaded filenames against traversal characters and writes bytes into a scoped temp directory (`xakugraph_staging`) before handing file paths to the Python worker.

---

## 3. Tauri IPC Commands (`desktop/src-tauri/src/main.rs`)

- **Native Rust Compute Commands:** `compute_vector_similarity_native`, `native_vector_similarity_full`, `native_vector_inspect`, `native_vector_search_inline`, `native_vector_matrix`, `get_core_version`, `get_desktop_runtime_info`
- **Worker Control & Dispatch Commands:** `python_worker_call`, `python_worker_cancel`, `python_worker_status`, `python_worker_restart`, `desktop_stage_temp_file`

---

## 4. Developer & Packaging Workflows

- **Build First:** Run `./scripts/build.ps1 -Desktop` (or `cargo build -p xakugraph-desktop`) whenever Rust or native shell code changes.
- **Run-Only Dev Launch:** `./scripts/dev.ps1` (or `./scripts/dev.ps1 -Desktop` / `./scripts/dev.sh`) validates prerequisites and launches Vite (`http://localhost:5173`) alongside the pre-built `xakugraph-desktop` executable without rebuilding. Pass `-WebOnly` (`--web-only`) to run standalone Browser WASM mode.
- **Release Binary:** `cargo build --release -p xakugraph-desktop` outputs `target/release/xakugraph-desktop.exe`.
- **Windows NSIS/MSI Packaging:** `./scripts/package-desktop.ps1` freezes `stdio_worker.py` via PyInstaller (`backend/xakugraph_worker.spec`) and runs `tauri build --config src-tauri/tauri.package.conf.json`. See [`docs/deployment/desktop-packaging.md`](../deployment/desktop-packaging.md).
