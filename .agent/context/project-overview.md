# XakuGraph Project Context

XakuGraph is an open-source, local-first Data & AI Visualization Studio running across **Desktop (Tauri 2 + Rust + persistent Python stdio worker)** and **Standalone Web (`xakugraph-wasm` + Web Workers + IndexedDB/OPFS)**.

## Target Audience
- Software developers
- AI/ML researchers and students
- Data scientists
- RAG pipeline practitioners

## Core Studio Modules
1. **Dataset Visualization:** Local ingestion (`.csv`, `.json`, `.jsonl`, `.parquet`, `.xlsx`), statistical profiling, distributions, quality diagnostics, correlations, and lazy Parquet pushdown.
2. **Embedding Visualization:** Deterministic local text/image adapters, optional desktop neural adapters, PCA/t-SNE/UMAP projections, K-Means clustering on high-dim vectors, and 2D/3D Plotly inspection.
3. **Vector & Similarity Explorer:** Pairwise comparisons, norms, nearest-neighbor search, and pairwise matrices executed natively in `xakugraph-core` / `xakugraph-wasm`.
4. **RAG Visualization:** Chunk inspection, sliding-window sandboxes, retrieval playground, strategy comparison, and strictly read-only ChromaDB/Qdrant inspection.
5. **ML Visualization:** Training/validation curves, confusion matrices, regression error diagnostics, permutation feature importance, and local/imported run comparison.
