# XakuGraph Desktop Packaging & Windows Distribution Guide

XakuGraph Desktop is a **Tauri 2** native Windows x64 application combining:
- Native Rust host & parallel vector engine (`xakugraph-core` with `parallel` / Rayon, `lto = "thin"`)
- Persistent Python 3.12 NDJSON processing worker (`app.workers.stdio_worker`, packaged via PyInstaller `onedir` into `runtime/`)
- Shared React + TypeScript frontend (`web/dist`, built with `--mode desktop` so public landing-only bundles are omitted)

---

## 1. Prerequisites (Developer / Release Machine)

- **Windows 10 / 11 (x64)**
- **Rust >= `1.80`** (`wasm32-unknown-unknown` target + `wasm-bindgen-cli 0.2.130`)
- **Node.js >= `20`** (`npm`)
- **Python `3.12`** + **`uv`** (`backend/.venv` initialized with `uv pip install -e ".[dev]" pyinstaller`)
- **Tauri CLI v2** (`cargo-tauri` or `npx @tauri-apps/cli@2`)

End users running generated Setup or Portable editions do **not** need Python, Node.js, Rust, Cargo, or Visual Studio Build Tools.

---

## 2. Unified Release Command (`scripts/release.ps1`)

Use one authoritative version across all manifests (`Cargo.toml` crates, `desktop/src-tauri/tauri.conf.json`, `web/package.json`, `backend/pyproject.toml`, and `backend/app/core/config.py`):

```powershell
# Fast Windows dist build -> dist/v1.0.0/ (skips re-running full tests & redundant web rebuilds)
.\scripts\release.ps1 -Version "1.0.0"

# Run lint/test suites before packaging, or rebuild an existing version intentionally
.\scripts\release.ps1 -Version "1.0.0" -Force -WithTests
```

Optional switches: `-Force` (replace existing `dist/v<Version>/`), `-WithTests` (run `check.ps1` + `test.ps1` first), `-RebuildWasm` (recompile `xakugraph-wasm`), `-Clean` (pass `--clean` to PyInstaller).

Generated artifacts in `dist/v<Version>/`:
- `XakuGraph_<Version>_x64_Setup.exe` — NSIS current-user Windows Setup installer (no MSI distributed)
- `XakuGraph_<Version>_x64_Portable.zip` — Self-contained Portable edition (`XakuGraph.exe`, `runtime/`, `resources/`, `.portable`, `LICENSE`, `README.txt`)
- `SHA256SUMS.txt` — Lowercase SHA-256 integrity hashes covering the Setup and Portable archives

The release script never automatically pushes tags or uploads binaries to GitHub.

---

## 3. Setup Edition vs. Portable Edition & Data Isolation

| Feature | Setup Edition (`*_Setup.exe`) | Portable Edition (`*_Portable.zip`) |
|---|---|---|
| Installation | Current-user NSIS wizard (no Admin required) | Extract folder anywhere & run `XakuGraph.exe` |
| Start Menu & Uninstall | Creates Start Menu shortcut & uninstaller | Zero registry entries or installer footprint |
| Python Worker Layout | Installed to `<InstallDir>\runtime\` (`onedir`) | Co-located `<PortableDir>\runtime\` (`onedir`) |
| Data Directory | `%APPDATA%\com.xakugraph.studio\data\` | `<PortableDir>\data\` (activated by `.portable` marker) |
| Data Separation | Preserved across upgrades & ordinary uninstall | Isolated from Setup edition; read-only media falls back cleanly to `%TEMP%\XakuGraph_Portable_ReadOnly\data` |

Both editions bundle core data/ML functionality (`Polars`, `PyArrow`, `NumPy`, `SciPy`, `Scikit-learn`, `fastexcel`, `openpyxl`, `Pillow`). Large optional packs (`Optional AI & UMAP Pack`: `~220 MB` download / `~950 MB` disk; `Optional Vector DB Connectors Pack`: `~75 MB` download / `~220 MB` disk) remain on-demand inside Desktop Studio so installers stay lean.

---

## 4. WebView2, SmartScreen & Checksum Verification

- **WebView2 Runtime:** Modern Windows 11 includes WebView2 out of the box; `tauri.conf.json` configures `downloadBootstrapper` so `XakuGraph_<ver>_x64_Setup.exe` automatically retrieves WebView2 if missing.
- **SmartScreen Security Notice:** Community releases built without a commercial EV code-signing certificate may trigger a Microsoft Defender SmartScreen prompt on first launch.
- **Verify Downloaded Integrity:**
  ```powershell
  Get-FileHash .\XakuGraph_1.0.0_x64_Setup.exe -Algorithm SHA256
  Get-FileHash .\XakuGraph_1.0.0_x64_Portable.zip -Algorithm SHA256
  ```
  Match the hex digests against `SHA256SUMS.txt`. SHA-256 checksums verify file integrity against corruption/tampering and do not replace Authenticode digital signatures.

---

## 5. Manual GitHub Releases & Web CI Separation

- **Desktop Releases (Manual Upload):** Desktop Setup and Portable artifacts are built locally via `.\scripts\release.ps1 -Version "<X.Y.Z>"` into `dist/v<X.Y.Z>/` and uploaded manually to GitHub Releases.
- **Automated CI & Web Builds:** [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) validates Rust, Python, Windows Tauri Desktop tests, and Frontend builds on pushes/PRs, while [`.github/workflows/deploy-web.yml`](../../.github/workflows/deploy-web.yml) remains independent for static Cloudflare Pages deployment (`web/dist/`).
