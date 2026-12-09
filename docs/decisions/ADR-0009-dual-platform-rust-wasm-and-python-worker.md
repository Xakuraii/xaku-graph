# ADR-0009: Dual-Platform Architecture with Portable Rust/WASM and Persistent Python Stdio Worker

- **Status:** Accepted (Supersedes ADR-0008)
- **Date:** 2026-12-09
- **Deciders:** XakuGraph Engineering Team

---

## Context

XakuGraph originally coupled its shared React frontend to a local HTTP REST server (`backend/app/main.py` on `127.0.0.1:8000`) for both browser usage and Tauri desktop sessions. While simple initially, this prevented static zero-server public web deployment and forced Desktop launches to spawn and poll a local HTTP daemon (`uvicorn`) while serializing vectors over HTTP/JSON.

## Decision

1. **Unified `ProcessingEngine` Contract (`web/src/platform/`):**
   - Route all 5 modules (`Datasets`, `Embeddings`, `Vectors`, `RAG`, `ML`) through `engineManager` with two clean runtime modes: `'desktop'` and `'browser'`, plus explicit `PlatformCapabilities` discovery and request-scoped `AbortController` cancellation.
2. **Portable `xakugraph-core` (`+ parallel`) & `xakugraph-wasm`:**
   - Keep `xakugraph-core` default features `wasm32`-clean (`nalgebra`, `ndarray`, pure Rust numerical kernels), enabling Rayon (`--features parallel`) for Desktop native compilation.
   - Compile `xakugraph-wasm` via `wasm-bindgen` into browser ES Web Workers (`web/src/workers/compute.worker.ts`) with verified Python numerical parity (`benchmarks/verify_rust_parity.py`).
3. **Retire HTTP REST API Completely & Use Direct Rust IPC + Persistent Python NDJSON `stdio_worker`:**
   - Execute Desktop Vector & Similarity operations directly inside native Rust (`xakugraph-core` + Rayon).
   - Run all heavier Desktop services (`Datasets`, `Embeddings`, `RAG`, `ML`) via one persistent Python 3.12 subprocess (`app.workers.stdio_worker`, or bundled `xakugraph-worker.exe`) using line-delimited JSON over `stdin`/`stdout` and isolating logs to `stderr`.
   - Permanently delete the unused FastAPI transport layer (`backend/app/main.py`, `backend/app/api/`, `httpAdapter.ts`, `docs/api/`, and `fastapi`/`uvicorn`/`httpx` dependencies).
4. **Full Desktop Capabilities vs Bounded Standalone Web Capabilities:**
   - Desktop unlocks unrestricted Polars/Parquet ingestion, full Scikit-Learn ML training (`random_forest`, `gradient_boosting`, `logistic_regression`, `ridge`), PyTorch neural embeddings, UMAP, and read-only ChromaDB/Qdrant connectors.
   - Standalone Web supports all 5 modules locally in browser memory/IndexedDB/OPFS with explicit safe bounds (`<=50 MB` datasets, browser ML `<=2,000` rows / `<=10` steps excluding Gradient Boosting) and presents a **Download Desktop** CTA linking to GitHub Releases.

## Consequences

- **Positive:** `$0` recurring server infrastructure for public Web deployment (Cloudflare Pages static build); zero Python daemon/port conflicts on Desktop; initial JS entry chunk reduced from `5,256.71 kB` raw to `161.15 kB` raw; `5.2x–318.4x` native Rust kernel speedups and `0.132 ms` warm worker health RPC latency.
- **Tradeoffs:** Desktop installers freeze the Python AI/ML worker via PyInstaller (`backend/xakugraph_worker.spec`), and Web users are guided clearly to the Desktop release for heavy PyTorch/ChromaDB/Scikit-Learn workflows.
