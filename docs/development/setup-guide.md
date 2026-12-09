# Developer Setup Guide

## System Prerequisites
- **Operating System:** Windows 10/11 (primary), Linux, or macOS
- **Python:** 3.12 (with `uv` recommended — needed for Desktop Python worker services)
- **Node.js:** >= 20.x with `npm`
- **Rust & Cargo:** >= 1.80 (plus `rustup target add wasm32-unknown-unknown` and `wasm-bindgen-cli 0.2.130` for rebuilding WASM)

## Quick Build & Run Workflow (PowerShell)

`scripts/dev.ps1` and `scripts/dev.sh` **only launch** already-built binaries and Vite — they never compile Rust or install packages. Build once first:

```powershell
# 1. Install frontend deps & Python venv (first-time setup)
cd web; npm install; cd ..
cd backend; uv venv --python 3.12 .venv; uv pip install -e ".[dev]"; cd ..

# 2. Build Rust core, WASM, Web dist, and Desktop executable
./scripts/build.ps1 -Desktop

# 3a. Run Tauri Desktop Studio (native Rust IPC + persistent Python worker)
./scripts/dev.ps1

# 3b. Run Standalone Web Studio (Browser WASM + Web Worker, no Python required)
./scripts/dev.ps1 -WebOnly

# 4. Run all quality checks (Ruff, tsc --noEmit, cargo fmt, wasm32 check)
./scripts/check.ps1

# 5. Run all automated test suites (Rust core/wasm/desktop, pytest, Vitest)
./scripts/test.ps1
```

## Manual Verification Commands

### Backend & Worker (`backend/`)
```powershell
cd backend
.venv\Scripts\ruff check app tests
.venv\Scripts\ruff format --check app tests
.venv\Scripts\pytest -v
```

### Frontend & Standalone Web (`web/`)
```powershell
cd web
npm run lint
npm test
npm run build        # Default auto/desktop bundle
npm run build:web    # Standalone Cloudflare Pages browser bundle (VITE_ENGINE_MODE=browser)
```

### Rust Core, WASM, & Desktop (`Cargo` workspace root)
```powershell
cargo fmt --check
cargo test -p xakugraph-core
cargo test -p xakugraph-core --features parallel
cargo test -p xakugraph-wasm
cargo check -p xakugraph-wasm --target wasm32-unknown-unknown
cargo test -p xakugraph-desktop
cargo build --release -p xakugraph-desktop
```
