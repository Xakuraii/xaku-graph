# XakuGraph System Architecture

## Overview

XakuGraph is a modular, local-first Data & AI Visualization Studio powering both a **native Tauri 2 desktop edition** and a **zero-backend static web edition** from one shared React + TypeScript codebase.

## Dual-Platform Layer Decomposition

```text
+-------------------------------------------------------------------+
|                     Shared Presentation Layer                     |
|         React 18 + Vite + TypeScript + Tailwind + Plotly          |
|        (Modules: Datasets, Embeddings, Vectors, RAG, ML)          |
+---------------------------------+---------------------------------+
                                  |
             Unified Processing Interface (`web/src/platform/`)
             `ProcessingEngine` + `PlatformCapabilities` + `JobManager`
                                  |
           +----------------------+----------------------+
           |                                             |
+----------v----------+                       +----------v----------+
|   Desktop Adapter   |                       |   Browser Adapter   |
|  (`desktopAdapter`) |                       |  (`browserAdapter`) |
+----------+----------+                       +----------+----------+
           | Tauri IPC                                   | Worker RPC / Storage
+----------v----------+                       +----------v----------+
| Tauri 2 Rust Core   |                       | Web Workers + WASM  |
| (`xakugraph-core`   |                       | (`xakugraph-wasm`,  |
|  + Rayon parallel)  |                       |  hyparquet, fflate) |
+----------+----------+                       +----------+----------+
           | NDJSON stdio RPC (`stdio_worker`)           | IndexedDB / OPFS
+----------v----------+                       +----------v----------+
| Python 3.12 Engine  |                       | Browser Local Data  |
| Polars, Sklearn,    |                       | Zero Server / $0    |
| PyTorch, Vector DBs |                       | Static Hosting      |
+---------------------+                       +---------------------+
```

## Key Invariants

1. **Local-First Privacy:** Datasets, embeddings, and vector contents are processed locally on the user's device on both platforms.
2. **Deterministic Distance Calculation:** Distance and similarity calculations always execute against original high-dimensional vectors (never 2D or 3D reduced projection coordinates).
3. **Non-destructive Vector DB Access:** Connectors to ChromaDB and Qdrant operate in **read-only mode** by default.
4. **Honest Platform Capabilities:** Desktop runs unrestricted across all 5 modules (full Scikit-Learn including Gradient Boosting, UMAP, PyTorch/SentenceTransformers, native ChromaDB/Qdrant, multi-GB out-of-core Parquet), whereas the standalone web edition surfaces explicit client limits (≤50 MB datasets, browser ML limited to Logistic/Ridge/Random Forest up to 2,000 rows and 10 steps) alongside a **Download Desktop** release link (`https://github.com/Xakuraii/xaku-graph/releases`).
