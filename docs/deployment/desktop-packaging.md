# XakuGraph Desktop Packaging & Windows Distribution Guide

XakuGraph Desktop is a **Tauri 2** native application combining:
- Native Rust host & vector computation (`xakugraph-core` with `parallel` / Rayon enabled)
- Persistent Python 3.12 NDJSON processing worker (`app.workers.stdio_worker`, zero mandatory HTTP server)
- Shared React + TypeScript frontend (`web/dist`)

## 1. Prerequisites

- Rust >= `1.80` (with `wasm32-unknown-unknown` target + `wasm-bindgen-cli 0.2.130`)
- Node.js >= `20`
- Python `3.12` + `uv` (or prebuilt `backend/.venv`)
- For full NSIS (`.exe`) and MSI (`.msi`) installer bundling: `@tauri-apps/cli` (`v2`) or `cargo-tauri` + PyInstaller (`uv pip install pyinstaller` in `backend/.venv`)

## 2. Native Release Binary Build (No Installer Tools Required)

```powershell
# Builds web/dist and compiles release XakuGraph.exe without needing PyInstaller/tauri-cli
cd web; npm run build
cd ..; cargo build --release -p xakugraph-desktop
```

Output binary:
- `target/release/xakugraph-desktop.exe` (`~9.9 MB`; embeds `web/dist` directly so it runs **standalone by double-clicking without Vite `localhost:5173`**, and connects to workspace `backend\.venv\Scripts\python.exe` during developer runs).
- Note: `target/debug/xakugraph-desktop.exe` loads Vite's `http://localhost:5173` dev server and should only be launched via `./scripts/dev.ps1`.
- Optional AI/ML packs (`Optional AI & UMAP Pack`: `~220 MB` download / `~950 MB` disk space; `Optional Vector DB Connectors Pack`: `~75 MB` download / `~220 MB` disk space) remain optional to keep the base binary small and can be installed on demand via the **Download & Install** button inside Desktop Studio.

## 3. Standalone Windows Installer Build (`NSIS` + `MSI`)

To package XakuGraph so end users do **not** need Python, Rust, or Node installed:

```powershell
./scripts/package-desktop.ps1
```

What the script performs:
1. Rebuilds portable `xakugraph-wasm` artifacts (`./scripts/build-wasm.ps1`).
2. Freezes `backend/app/workers/stdio_worker.py` using [`backend/xakugraph_worker.spec`](../../backend/xakugraph_worker.spec) into a single executable `xakugraph-worker.exe`.
3. Copies the frozen worker to `desktop/src-tauri/binaries/xakugraph-worker-x86_64-pc-windows-msvc.exe`.
4. Invokes `tauri build --config src-tauri/tauri.package.conf.json`, bundling the sidecar into `target/release/bundle/nsis/` and `target/release/bundle/msi/`.
5. Configures `downloadBootstrapper` WebView2 bootstrap behavior (`desktop/src-tauri/tauri.conf.json`) and preserves user databases/uploads in user data directories across upgrades.

## 4. Sidecar Discovery & Runtime Behavior

At runtime, `PythonWorkerManager` (`desktop/src-tauri/src/python_worker.rs`) resolves the sidecar via `resolve_bundled_worker_exe()` (checking `xakugraph-worker.exe` or `binaries/xakugraph-worker.exe` beside the desktop binary) before falling back to developer `backend\.venv` Python.

## 5. Verification Status Note

- Automated GitHub Actions workflow [`release-desktop.yml`](../../.github/workflows/release-desktop.yml) handles CI builds and GitHub Release uploads on `v*` tags.
- On development workstations without `cargo-tauri`, `pyinstaller`, or a clean Windows VM, only the native binary (`cargo build --release -p xakugraph-desktop`) can be verified locally; full NSIS/MSI upgrade testing on a clean Windows machine requires running the release workflow or installing `tauri-cli` + `pyinstaller`.
