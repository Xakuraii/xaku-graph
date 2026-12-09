<div align="center">

<img src="web/public/XakuGraph.svg" alt="XakuGraph Logo" width="112" />

# XakuGraph

**Open-source, local-first Data & AI Visualization Studio**  
*Hybrid Rust + Python + WebAssembly engine · High-dimensional math fidelity · Zero cloud uploads · No account required*

<p>
  <a href="https://github.com/Xakuraii/xaku-graph/releases/tag/v1.0.0">
    <img src="https://img.shields.io/badge/release-v1.0.0-16a36a?style=flat-square" alt="Release v1.0.0" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="Apache-2.0 License" />
  </a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20x64%20%7C%20Static%20Web-0078D6?style=flat-square&logo=windows" alt="Windows 10/11 x64 and Static Web" />
  <img src="https://img.shields.io/badge/stack-Tauri%202%20%7C%20React%20%7C%20Rust%20%7C%20WASM%20%7C%20Python%203.12-111827?style=flat-square" alt="Tech Stack" />
</p>

<p>
  <a href="#what-is-xakugraph">What is XakuGraph?</a> •
  <a href="#download--installation">Download</a> •
  <a href="#whats-new-in-v100">What&apos;s New in v1.0.0</a> •
  <a href="#core-modules">Core Modules</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#development--build-from-source">Build from Source</a> •
  <a href="#documentation">Docs</a>
</p>

</div>

---

## What is XakuGraph?

**XakuGraph** is an open-source, local-first **Data & AI Visualization Studio** built for software engineers, ML practitioners, students, and researchers to inspect tabular datasets, high-dimensional vectors, AI embeddings, RAG retrieval pipelines, and machine learning evaluations—directly on your own hardware.

### Why I Built It
Exploring datasets, debugging why two embeddings don&apos;t match, or diagnosing a RAG retriever usually means stitching together fragile throwaway notebooks, slow cloud dashboards, or uploading private data to external hosted tools.

**XakuGraph unifies all five analytical workflows inside one local-first studio**—running natively via **Tauri 2 + Rust + Python 3.12** on Windows Desktop, and directly inside any modern browser via **Rust WebAssembly (`xakugraph-wasm`)** without a backend server or mandatory login.

### Built for Analytical Correctness & Local Privacy
- **High-dimensional math stays exact:** Similarity metrics, nearest neighbors, and K-Means clustering are calculated strictly on original high-dimensional vectors—never on distorted 2D or 3D projection coordinates.
- **Two editions, one shared studio:** Launch instantly in the **Web Edition** (`/` landing page, `/app` workspace with IndexedDB + OPFS persistence) or download **XakuGraph Desktop** to unlock unrestricted dataset scale, Scikit-Learn `Gradient Boosting`, optional neural models, and read-only ChromaDB/Qdrant inspection.
- **Zero telemetry & zero HTTP server on Desktop:** Desktop communicates directly over Tauri IPC and a persistent NDJSON `stdio_worker` subprocess with Win32 orphan-process protection and optional on-demand AI add-on packs.

---

## What's New in v1.0.0

Version **1.0.0** delivers the **Dual-Platform Rust + WASM + Python Engine**, **Standalone Static Web & Landing Experience**, **Windows x64 Setup & Isolated Portable Releases**, and complete coverage across all **five core studio modules**:

- **⚡ Native Rust Core (`xakugraph-core`) & WebAssembly Engine (`xakugraph-wasm`):** Portable mathematical kernels for cosine/dot/Euclidean/Manhattan vector operations, exact nearest-neighbor search, pairwise similarity matrices, numeric profiling, Pearson & tied Spearman correlations, PCA (`subspace_eigen_top_k`), K-Means, sliding-window chunking, and deterministic 128D text hashing—compiled natively with Rayon `parallel` on Desktop and `wasm32` Web Workers in Browser.
- **🖥️ Persistent Python 3.12 Desktop Engine (Zero HTTP Server):** Replaces the legacy FastAPI server with an in-process NDJSON `stdio_worker` managed by Rust (`PythonWorkerManager`), supporting cooperative cancellation, real-time job progress, crash recovery, Unicode-safe paths, and automatic cleanup on exit.
- **📦 Isolated Windows Setup & Portable Distributions:** Packages Python dependencies into a fast-starting PyInstaller `onedir` runtime (`runtime/`). Setup stores user data safely under `%APPDATA%\com.xakugraph.studio\data\` (preserved across uninstalls/upgrades), while Portable keeps data self-contained inside `./data/` via its `.portable` marker.
- **🌐 Independent Static Web Edition & Product Landing:** Serves the Cloudflare Pages landing page at `/` and `/download` without downloading Plotly or WASM upfront, then lazy-loads `/app/*` workspaces powered by `xakugraph-wasm`, `hyparquet`, `fflate`, `IndexedDB`, and `OPFS`.
- **🧩 On-Demand Optional Packs in Desktop:** Keeps base installers lean (`111.25 MB` Setup / `165.11 MB` Portable) while letting Desktop users opt into downloading **Optional AI & UMAP** (`~220 MB` download / `~950 MB` disk) or **Optional Vector DB Connectors** (`~75 MB` download / `~220 MB` disk) with decimal MB/GB size reporting inside the Studio UI.

---

## Core Modules

| Module | Web Edition (WASM + Web Workers) | Desktop Edition (Rust + Python 3.12) | Notes |
| :--- | :--- | :--- | :--- |
| **Dataset Visualization** | CSV, JSON, JSONL, Parquet (`hyparquet`), XLSX (`fflate`), distributions, quality, correlations (`<= 50 MB`) | Full Polars lazy pushdown across large datasets, distributions, IQR/Z-score outliers, Pearson & Spearman correlations | Exact full-dataset vs. sampled badges |
| **Embedding Visualization** | Deterministic 128D text & 96D image descriptors, 2D/3D PCA, t-SNE, K-Means | All browser models + optional **UMAP**, `all-MiniLM-L6-v2`, and `clip-ViT-B-32` packs | Enforces strict text vs. image space separation |
| **Vector & Similarity Explorer** | Cosine, Euclidean, Manhattan, Dot Product, normalization, Top-K ranking, pairwise heatmaps | Native multi-threaded Rust IPC (`xakugraph-core` + Rayon) + Python parity | Always computed on original high-dim vectors |
| **RAG Visualization** | Built-in sample knowledge base, local chunk sandbox, similarity playground, strategy comparison, imported RAG JSON | All local sandbox tools + read-only external **ChromaDB** & **Qdrant** inspection (with optional connector pack) | Strictly read-only vector DB access by default |
| **ML Visualization** | Random Forest, Logistic Regression, Ridge (`<= 2,000` rows, `<= 10` steps), imported JSON runs | Unrestricted Scikit-Learn training (**incl. Gradient Boosting**), permutation importance, error drilldown | Loss curves, confusion matrices, residual plots |

---

## Download & Installation

Pre-built 64-bit Windows packages include **Tauri 2**, native **Rust** acceleration, and the standalone **Python 3.12 `onedir`** runtime—no Python, Node.js, Rust, or Visual Studio installation required.

| Artifact | Format | Verified Size | Notes |
| :--- | :--- | :--- | :--- |
| **Setup Installer** | `XakuGraph_1.0.0_x64_Setup.exe` | `111.25 MB` | Current-user NSIS wizard, Start Menu shortcut, auto WebView2 check, data preserved on uninstall |
| **Portable Archive** | `XakuGraph_1.0.0_x64_Portable.zip` | `165.11 MB` | Zero-install archive (`~453.73 MB` extracted); stores isolated data in `./data/` beside `XakuGraph.exe` |
| **SHA-256 Checksums** | `SHA256SUMS.txt` | `< 1 KB` | Verified SHA-256 digests for Setup and Portable artifacts |

Download from **[GitHub Releases](https://github.com/Xakuraii/xaku-graph/releases/tag/v1.0.0)** or use the **Web Edition** directly without installing.

### Windows SmartScreen & Checksum Verification
Releases are currently unsigned open-source binaries, so Windows Defender SmartScreen may prompt on first run. Click **More info → Run anyway**, verify integrity against `SHA256SUMS.txt`:

```powershell
Get-FileHash .\XakuGraph_1.0.0_x64_Setup.exe -Algorithm SHA256
Get-FileHash .\XakuGraph_1.0.0_x64_Portable.zip -Algorithm SHA256
```

### System Requirements
- **OS:** Windows 10 / Windows 11 (64-bit x86_64) for Desktop · Any modern Chromium/Firefox/Edge browser for Web Edition
- **Runtime:** Microsoft Edge WebView2 Runtime (built into Windows 11/10; auto-bootstrapped by `Setup.exe` if absent)
- **RAM / Disk:** 4 GB RAM minimum (8 GB recommended) · ~455 MB disk for Desktop base install (+ ~1.2 GB if both optional AI & Vector DB packs are installed later)

---

## Architecture

XakuGraph routes one shared React + TypeScript frontend (`web/`) through a typed `ProcessingEngine` contract to either the native Tauri + Rust + Python desktop backend or standalone Rust WASM Web Workers in the browser:

```mermaid
flowchart LR
    UI["React 18 + TypeScript + Vite\n(Shared Workspace + Plotly WebGL)"]
    PE["ProcessingEngine Contract\n(Capabilities, Jobs, Cancellation)"]
    TAURI["Tauri 2 Shell (Desktop)\n(Job Objects, Native FS, Rust Commands)"]
    PY["Python 3.12 stdio_worker\n(Polars, NumPy, SciPy, Scikit-learn)"]
    WORKER["Web Workers + Browser Storage\n(IndexedDB, OPFS, Transferable Buffers)"]
    WASM["Rust WASM (xakugraph-wasm)\n(Compiled from xakugraph-core)"]

    UI <--> PE
    PE -->|"Desktop Mode"| TAURI
    PE -->|"Web Mode"| WORKER
    TAURI <-->|"NDJSON over stdio"| PY
    WORKER <--> WASM
```

### Technical Stack

| Layer | Technology |
| :--- | :--- |
| **Desktop Shell** | Tauri 2 (Native Rust IPC, Win32 Job Object process lifecycle, NSIS + Portable builds) |
| **Shared Frontend** | React 18, TypeScript, Vite 5, Tailwind CSS, `plotly.js-dist-min`, Lucide Icons, `motion/react` (Landing) |
| **Rust Core & WASM** | `xakugraph-core` (Rayon `parallel`, Serde), `xakugraph-wasm` (`wasm-bindgen`, `wasm32-unknown-unknown`) |
| **Python Engine** | Python 3.12 (`polars`, `pyarrow`, `numpy`, `scipy`, `scikit-learn`, `pydantic`, `fastexcel`, `Pillow`) |
| **Browser Parsers & Store** | `hyparquet` (`.parquet`), `fflate` (`.xlsx`), Web Workers, `IndexedDB` + `OPFS` |
| **Desktop Persistence** | SQLite 3 + local Parquet / `.npy` caches (`%APPDATA%` on Setup, `./data/` on Portable) |

---

## Repository Structure

```text
XakuGraph/
├── AGENTS.md                  # Permanent engineering & verification rules
├── LICENSE                    # Apache-2.0 License
├── CHANGELOG.md               # Release & migration history
├── Cargo.toml                 # Cargo workspace (xakugraph-core, xakugraph-wasm, xakugraph-desktop)
├── web/                       # Shared React + Vite + Tailwind frontend, Web Workers & WASM pkg
├── desktop/                   # Tauri 2 native desktop host, Rust vector IPC & stdio_worker lifecycle
├── backend/                   # Python 3.12 domain services, NDJSON stdio_worker & PyInstaller spec
├── crates/
│   ├── xakugraph-core/        # Portable mathematical kernels (+ Rayon parallel on native)
│   └── xakugraph-wasm/        # WebAssembly bindings compiled to web/src/wasm/pkg/
├── benchmarks/                # Cross-engine benchmark & numerical parity suites
├── scripts/                   # Dev launchers, build, WASM, lint, test & fast dist release scripts
├── docs/                      # Architecture, ADRs, benchmarks, development & deployment guides
└── data/                      # Built-in sample datasets & local runtime storage (cache/uploads ignored)
```

---

## Development & Build from Source

### Prerequisites
- **Windows 10 / 11** (64-bit, primary) or Linux / macOS (for web & core development)
- **Python 3.12** with **`uv`**
- **Node.js 20+** (LTS) & **npm 10+**
- **Rust >= 1.80** (`rustup target add wasm32-unknown-unknown`, plus `wasm-bindgen-cli 0.2.130` for WASM rebuilds)

### Local Setup

```powershell
# 1. Clone the repository
git clone https://github.com/Xakuraii/xaku-graph.git
cd xaku-graph

# 2. Initialize Python 3.12 virtualenv
cd backend
uv venv --python 3.12 .venv
uv pip install -e ".[dev]"
cd ..

# 3. Install frontend dependencies
npm --prefix web install

# 4. Build local binaries & WASM once (dev scripts run prebuilt services directly)
.\scripts\build.ps1 -Desktop

# 5. Launch Desktop (Tauri + Python worker) or Standalone Web (zero Python)
.\scripts\dev.ps1
.\scripts\dev.ps1 -WebOnly
```

### Tests, Linting & Release Packaging

```powershell
# Lint & typecheck (Ruff, TypeScript, cargo fmt/check + wasm32)
.\scripts\check.ps1

# Run all automated tests (Rust core/wasm/desktop, pytest, Vitest)
.\scripts\test.ps1

# Build standalone static web bundle (web/dist/)
npm --prefix web run build:web

# Fast desktop distribution build -> dist/v1.0.0/ (Setup .exe + Portable .zip + SHA256SUMS.txt)
.\scripts\release.ps1 -Version "1.0.0"

# Optional flags: -Force (overwrite existing dist), -WithTests (run checks/tests first), -RebuildWasm, -Clean
.\scripts\release.ps1 -Version "1.0.0" -Force -WithTests
```

Output installers are written to `dist/v<Version>/`:
- `XakuGraph_<Version>_x64_Setup.exe` (Windows NSIS Installer)
- `XakuGraph_<Version>_x64_Portable.zip` (Isolated Portable Archive)
- `SHA256SUMS.txt` (Integrity Checksums)

---

## Documentation

| Document | Description |
| :--- | :--- |
| **[docs/architecture/overview.md](docs/architecture/overview.md)** | System architecture, module responsibilities, and computational boundaries |
| **[docs/architecture/dual-platform-migration.md](docs/architecture/dual-platform-migration.md)** | Dual-platform migration details (Desktop native + Static Browser WASM) |
| **[docs/architecture/desktop-shell.md](docs/architecture/desktop-shell.md)** | Tauri 2 host shell, IPC boundary, and Python `stdio_worker` management |
| **[docs/performance/benchmarks.md](docs/performance/benchmarks.md)** | Measured Rust vs. Python benchmarks and optimization baseline |
| **[docs/development/setup-guide.md](docs/development/setup-guide.md)** | Local environment setup, scripts, and test commands |
| **[docs/deployment/desktop-packaging.md](docs/deployment/desktop-packaging.md)** | PyInstaller `onedir` runtime, Setup vs. Portable storage, and `release.ps1` |
| **[docs/deployment/cloudflare-pages.md](docs/deployment/cloudflare-pages.md)** | Static Web build (`web/dist/`), SPA routing, headers, and Cloudflare Pages |
| **[docs/decisions/](docs/decisions/)** | Architecture Decision Records (`ADR-0001` through `ADR-0009`) |

---

## Privacy & Local-First Guarantee

- **Zero Telemetry & No Automatic Uploads:** Datasets, vectors, evaluation runs, and RAG indices stay on your machine (`%APPDATA%` / `./data/` on Desktop, `IndexedDB` / `OPFS` on Browser).
- **Explicit External Actions Only:** Optional Desktop AI/Vector DB packs (`Hugging Face` / PyPI) and user-configured read-only ChromaDB/Qdrant endpoints only connect when explicitly triggered by you.

---

## License

Released under the **[Apache License 2.0](LICENSE)** · Copyright © 2026 **Xakuraii**.
