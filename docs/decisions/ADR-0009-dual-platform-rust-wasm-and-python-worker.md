# ADR-0009: Dual-Platform Architecture with Portable Rust/WASM and Persistent Python Stdio Worker

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** XakuGraph Engineering Team

---

## Context

XakuGraph initially coupled its shared React frontend directly to a local FastAPI HTTP server (`http://127.0.0.1:8000`) for both web sessions and Tauri desktop launches. While effective for single-machine development, this architecture had two limitations:

1. **Public Web Deployment:** Hosting an interactive public demo or zero-install web studio required running FastAPI + Python + Polars/Scikit-learn servers, violating XakuGraph's local-first privacy stance and preventing free-tier static hosting.
2. **Desktop Overhead & Coupling:** Desktop Tauri had to spawn and poll a local HTTP daemon (`uvicorn`), serialize vectors through HTTP/JSON even for trivial operations, and pay process/import latency without dedicated native worker lifecycle recovery.

## Decision

1. **Introduce `ProcessingEngine` Abstraction (`web/src/platform/`):**
   - Route all 5 product modules (`Datasets`, `Embeddings`, `Vectors`, `RAG`, `ML`) through a single typed contract (`engineManager`) with platform adapters (`browser`, `desktop`, and opt-in `http_legacy`) and `PlatformCapabilities` discovery.
2. **Split Rust Computation cleanly into `xakugraph-core` (portable + `parallel`) and `xakugraph-wasm`:**
   - Keep `xakugraph-core` default features `wasm32`-clean (`nalgebra`, `ndarray`, pure Rust numerical kernels), enabling Rayon behind `--features parallel` strictly for native desktop compilation.
   - Compile `xakugraph-wasm` via `wasm-bindgen` for in-browser ES Web Workers (`web/src/workers/compute.worker.ts`).
   - Verified numerical parity against Python NumPy/SciPy/scikit-learn in `benchmarks/verify_rust_parity.py`.
3. **Replace Mandatory Desktop FastAPI with Direct Rust IPC + Persistent Python NDJSON `stdio_worker`:**
   - Execute Vector & Similarity operations (`similarity`, `inspect`, `search`, `matrix`) directly in native Rust inside Tauri without touching Python.
   - Spawn one persistent Python 3.12 subprocess (`python -u -m app.workers.stdio_worker`, or bundled `xakugraph-worker.exe` in packaged installers) communicating over line-delimited JSON on `stdin`/`stdout` while isolating diagnostic logs to `stderr`.
   - Retain `backend/app/main.py` FastAPI HTTP routes strictly as an opt-in developer / compatibility fallback (`-LegacyHttp` / `VITE_ENGINE_MODE=http`).
4. **Implement Standalone Browser Storage & Client Parsers (`web/src/platform/browser/`):**
   - Support `.csv`, `.json`, `.jsonl`, `.parquet` (`hyparquet`), and `.xlsx` (`fflate`) locally in IndexedDB + OPFS, with clear UI classification of Desktop-exclusive capabilities (ChromaDB native clients, UMAP/PyTorch/SentenceTransformers, multi-GB out-of-core Parquet).

## Consequences

- **Positive:** Static web builds (`npm run build:web`) run fully offline in any modern browser on Cloudflare Pages free tier with `$0` backend infrastructure; initial JS bootstrap dropped from `5,256.71 kB` raw (`1,598.62 kB` gzip) to `164.23 kB` raw (`50.21 kB` gzip); Rust desktop/core vector and PCA kernels deliver `5.2x–318.4x` measured latency reductions over Python baselines, and persistent worker warm RPC avoids `~2.5s` cold Python import per call.
- **Tradeoffs / Accepted Constraints:** Packaged Windows installers rely on PyInstaller (`backend/xakugraph_worker.spec`) to freeze the Python AI/ML runtime (~hundreds of MB sidecar), and browser ML/RAG features reflect client capability boundaries honestly rather than emulating heavy PyTorch models via a paid cloud proxy.
