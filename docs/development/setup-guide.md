# Developer Setup Guide

## System Prerequisites
- **Operating System:** Windows 10/11 (primary), Linux, or macOS
- **Python:** 3.12 (with `uv` recommended — needed for backend services & desktop Python worker)
- **Node.js:** >= 20.x with `npm`
- **Rust & Cargo:** >= 1.80 (plus `rustup target add wasm32-unknown-unknown` and `wasm-bindgen-cli 0.2.130` for rebuilding WASM)

## Quick Setup (PowerShell)
```powershell
# 1a. Launch standalone Web Studio (browser WASM + Web Worker, no Python server)
./scripts/dev.ps1

# 1b. Launch Tauri Desktop Studio (native Rust + persistent Python stdio worker)
./scripts/dev.ps1 -Desktop

# 1c. Launch legacy FastAPI + Vite HTTP dev mode
./scripts/dev.ps1 -LegacyHttp

# 2. Run all quality checks (Ruff, tsc --noEmit, cargo fmt, wasm32 check)
./scripts/check.ps1

# 3. Run all automated test suites (Rust core/wasm/desktop, pytest, Vitest)
./scripts/test.ps1

# 4. Build WASM bindings & production static bundles
./scripts/build-wasm.ps1
./scripts/build.ps1
```

## Manual Verification Commands

### Backend & Worker (`backend/`)
```powershell
cd backend
uv venv --python 3.12 .venv
uv pip install -e ".[dev]"
.venv\Scripts\ruff check app tests
.venv\Scripts\ruff format --check app tests
.venv\Scripts\pytest -v
```

### Frontend & Standalone Web (`web/`)
```powershell
cd web
npm install
npm run lint
npm test
npm run build        # Default desktop/auto bundle
npm run build:web    # Standalone Cloudflare Pages browser bundle (VITE_ENGINE_MODE=browser)
```

### Rust Core, WASM, & Desktop (`Cargo` workspace root)
```powershell
cargo fmt --check
cargo test -p xakugraph-core
cargo test -p xakugraph-core --features parallel
cargo test -p xakugraph-wasm
cargo test -p xakugraph-desktop
cargo build --release -p xakugraph-desktop
```
