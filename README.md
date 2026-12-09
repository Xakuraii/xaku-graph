# XakuGraph

> **High-Performance, Local-First Data & AI Visualization Studio**

XakuGraph is an open-source, local-first interactive visualization studio designed for software engineers, ML practitioners, students, and researchers. It enables deep exploration of tabular datasets, inspection of high-dimensional vectors, visualization of AI embeddings, evaluation of machine learning models, and interactive debugging of Retrieval-Augmented Generation (RAG) pipelines — all executing directly on your local machine with strict privacy and zero cloud dependencies.

---

## Key Capabilities

1. **Dataset Visualization (Phase 2):** Ingest and inspect CSV, JSON, JSONL, and Parquet data. Instant statistical profiling, column distributions, null detection, and memory-aware tabular browsing powered by Polars.
2. **Embedding Visualization (Phase 3):** High-dimensional representation analysis with pluggable model adapters, PCA, t-SNE, and UMAP dimensionality reduction in interactive 2D/3D WebGL environments.
3. **Vector & Similarity Explorer (Phase 4):** Precise mathematical vector operations (Cosine Similarity, Euclidean Distance, Dot Product, L2 Normalization) computed strictly in original high-dimensional space.
4. **RAG Visualization & Inspection (Phase 5):** Document chunking analysis, retrieval playground, and non-destructive read-only connectors for local vector databases (ChromaDB, Qdrant).
5. **ML Model Visualization (Phase 6):** Training and validation loss curves, classification confusion matrices, regression error plots, and feature importance analysis.

---

## Architectural Principles

- **Local-First & Private:** Datasets and vector stores are processed locally on the user's device and are never transmitted to external cloud telemetry or upload servers.
- **Dual-Platform Shared Studio:** One React + TypeScript frontend (`web/`) executes cleanly across both platforms via a typed `ProcessingEngine` abstraction and route-level code splitting:
  - **XakuGraph Desktop (Tauri 2):** Opens directly into the workspace (bypassing the public landing page) and combines native multi-threaded Rust computation (`xakugraph-core`) with a persistent Python 3.12 NDJSON `stdio_worker` (zero HTTP server), unlocking unrestricted Scikit-Learn training, optional PyTorch/SentenceTransformers, UMAP, and read-only ChromaDB/Qdrant connectors.
  - **XakuGraph Web (Static SPA):** Serves the product landing page at `/` and `/download` (with zero Plotly or WASM download on entry) and launches the interactive studio workspace at `/app` (`/app/datasets`, `/app/embeddings`, `/app/vectors`, `/app/rag`, `/app/ml`) powered by `xakugraph-wasm`, Web Workers, and browser `IndexedDB`/`OPFS` storage.

---

## Repository Structure

```
XakuGraph/
├── AGENTS.md                  # Permanent AI & engineering agent instructions
├── README.md                  # Project overview & quick start
├── CHANGELOG.md               # Release & migration history
├── Cargo.toml                 # Cargo workspace (xakugraph-core, xakugraph-wasm, xakugraph-desktop)
├── .python-version            # Python 3.12 pinned version
├── web/                       # React 18 + Vite + Tailwind + Web Workers + WASM UI (Web & Desktop)
├── desktop/                   # Tauri 2 desktop shell + persistent Python stdio worker manager
├── backend/                   # Python 3.12 domain services, NDJSON stdio_worker, PyInstaller spec
├── crates/
│   ├── xakugraph-core/        # Portable Rust math, stats, PCA, K-Means, text kernels (+ parallel Rayon)
│   └── xakugraph-wasm/        # wasm32-unknown-unknown wasm-bindgen bindings for Web Workers
├── benchmarks/                # Benchmark & parity scripts + original baseline_results.json
├── scripts/                   # Cross-platform scripts (run-only dev, build, build-wasm, package-desktop, test, check)
├── tests/                     # Integration and end-to-end test suites
├── docs/                      # Architecture, deployment, performance benchmarks, & ADRs
├── .agent/                    # Context, rules, and workflows for coding agents
└── data/                      # Local datasets, SQLite metadata, samples, and caches
```

---

## Quick Start (Windows PowerShell)

### Prerequisites
- **Python 3.12** (managed with `uv` recommended — required for desktop/backend development)
- **Node.js** (v20+ with `npm`)
- **Rust & Cargo** (>= 1.80, with `wasm32-unknown-unknown` target and `wasm-bindgen-cli 0.2.130` for WASM builds)

### 1. Build Once & Launch Local Development Studio
`dev.ps1` and `dev.sh` only run pre-built services and do **not** compile Rust binaries:

```powershell
# First build Desktop binary + Web distributions + WASM
./scripts/build.ps1 -Desktop

# Run Tauri Desktop (Vite + pre-built Desktop app with Rust IPC + persistent Python worker)
./scripts/dev.ps1

# Run Standalone Web only (Browser WASM + Web Worker, zero Python)
./scripts/dev.ps1 -WebOnly
```

### 2. Run All Automated Tests
```powershell
./scripts/test.ps1
```
Runs `xakugraph-core` (portable & `parallel`), `xakugraph-wasm`, `xakugraph-desktop`, backend `pytest`, and frontend Vitest suites.

### 3. Run Quality & Lint Checks
```powershell
./scripts/check.ps1
```
Runs Ruff lint & format checks, TypeScript typecheck (`tsc --noEmit`), `cargo fmt --check`, and `wasm32-unknown-unknown` compile verification.

### 4. Build WASM, Web Static Bundle, & Desktop Release
```powershell
# Build portable Rust -> WebAssembly artifacts into web/src/wasm/pkg/
./scripts/build-wasm.ps1

# Build standalone static web bundle (web/dist/) + Python checks
./scripts/build.ps1

# Include Tauri release binary build
./scripts/build.ps1 -Desktop

# Package Windows NSIS/MSI installers with frozen PyInstaller worker (requires tauri-cli & pyinstaller)
./scripts/package-desktop.ps1
```

See [Cloudflare Pages Deployment Guide](docs/deployment/cloudflare-pages.md), [Desktop Packaging Guide](docs/deployment/desktop-packaging.md), and [Benchmarks](docs/performance/benchmarks.md) for full details.

---

## Linux & macOS Equivalent Commands

```bash
chmod +x scripts/*.sh
./scripts/dev.sh     # Launch development servers
./scripts/test.sh    # Run automated test suites
./scripts/check.sh   # Run linters and typecheckers
./scripts/build.sh   # Build production packages
```

---

## License

Dual-licensed under either Apache License 2.0 or MIT License at your option. See `LICENSE` for details.
