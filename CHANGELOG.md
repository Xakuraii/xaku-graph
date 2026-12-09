# Changelog

All notable changes to XakuGraph will be documented in this file.

## [Unreleased] - Dual-Platform Migration (Desktop Native + Standalone Static Web)

### Added
- **Unified Processing Abstraction (`web/src/platform/`):** Platform-independent `ProcessingEngine` contract, capability classification (`PlatformCapabilities`), `EngineManager`, `JobProgressBar`, and shared cancellation (`AbortController`) across all 5 modules.
- **Expanded Rust Core (`crates/xakugraph-core/`):** Portable implementations of vector inspection/ranking/pairwise matrices, numeric profiling, Pearson & tied Spearman correlation matrices, dual-Gram + block-subspace PCA (`subspace_eigen_top_k`), K-Means clustering, sliding-window text chunking, and 128D FNV-1a hash n-gram embeddings with optional `parallel` (Rayon) desktop acceleration and Python numerical parity suite (`benchmarks/verify_rust_parity.py`).
- **WebAssembly Engine (`crates/xakugraph-wasm/` & `web/src/workers/`):** `wasm-bindgen` crate compiled to `wasm32-unknown-unknown` (`xakugraph_wasm_bg.wasm`), build scripts (`scripts/build-wasm.{ps1,sh}`), and ES Web Worker (`compute.worker.ts`) with transferable buffers and JavaScript fallback math.
- **Standalone Browser Engine & Desktop Download CTA (`web/src/platform/browser/`, `Header.tsx`, `DesktopDownloadBanner.tsx`):** Client-side processing across all 5 studio modules using `xakugraph-wasm`, RFC4180 CSV/JSON/JSONL, `hyparquet` (`.parquet`), `fflate` (`.xlsx`), Canvas image descriptors, IndexedDB (`xakugraph_local_v1`) + OPFS storage with quota reporting, `xakugraph-project/v1` project export/import, bounded web ML limits (`Gradient Boosting` Desktop-only, `<=2,000` rows / `<=10` steps), and prominent **Download Desktop** links to GitHub Releases.
- **Desktop Native Rust + Persistent Python Worker (`desktop/src-tauri/` & `backend/app/workers/`):** Direct native Rust vector Tauri IPC commands (`compute_vector_similarity_native`, `native_vector_similarity_full`, `native_vector_inspect`, `native_vector_search_inline`, `native_vector_matrix`), `PythonWorkerManager` spawning persistent NDJSON `stdio_worker` (`protocol_version: "1.0"`, cooperative cancellation, progress events, crash recovery/restart, temp-file staging), and unrestricted access across all 5 modules.
- **Windows Production Distribution (`scripts/release.ps1`, `scripts/package-desktop.ps1`, `backend/xakugraph_worker.spec`, `desktop/src-tauri/`):**
  - Switched PyInstaller bundling to reliable one-directory (`onedir`) worker packaging under `runtime/`, eliminating temp `_MEI` extraction overhead.
  - Added explicit `Portable` vs. `Installed` storage isolation in Rust (`python_worker.rs`) and Python (`config.py`) so Portable archives persist `./data/` beside `XakuGraph.exe` (with isolated fallback on read-only paths), while Setup installs persist under `%APPDATA%\com.xakugraph.studio\data\` across upgrades/uninstalls.
  - Added unified SemVer release orchestrator [`scripts/release.ps1`](scripts/release.ps1) generating `dist/v<Version>/XakuGraph_<Version>_x64_Setup.exe`, `XakuGraph_<Version>_x64_Portable.zip`, and verified `SHA256SUMS.txt` (NSIS Setup only, no MSI), synced with [`.github/workflows/release-desktop.yml`](.github/workflows/release-desktop.yml).
- **Cloudflare Pages & Static Web Landing (`web/src/landing/`, `web/public/_headers`, `_redirects`):** Route-split web entry (`/`, `/download`, `/app/*`) with desktop bypass directly into `WorkspaceApp`, standalone web build mode (`npm run build:web`), desktop tree-shaking build mode (`vite build --mode desktop`), and deployment documentation (`docs/deployment/`).

### Changed & Removed
- **Removed FastAPI HTTP Layer:** Deleted unused FastAPI routes (`backend/app/main.py`, `backend/app/api/`), `web/src/platform/adapters/httpAdapter.ts`, `docs/api/`, and `fastapi`/`uvicorn`/`python-multipart`/`httpx` dependencies; migrated all backend tests and frontend Vitest suites to `dispatch_command` and `ProcessingEngine` mocks.
- **Run-Only Dev Launchers & Selective Benchmark Ignoring:** Updated `scripts/dev.{ps1,sh}` to launch pre-built binaries/Vite without building or invoking HTTP servers, and ignored regenerated benchmark outputs (`benchmarks/post_migration_results.json`, `benchmarks/rust_core_results.json`) while keeping benchmark scripts (`*.py`) and `benchmarks/baseline_results.json` tracked.
- Regenerated desktop icons (`desktop/src-tauri/icons/`) and web logo assets (`web/public/XakuGraph.{png,svg}`) from the updated `1024x1024` brand logo, added route-level `React.lazy` code splitting + Vite `manualChunks`, `PlotlyChart` rAF resize throttling, and lazy `pl.scan_parquet` pushdown (`DatasetAnalysisService.query_parquet_lazy`).

## [1.0.0] - Stable Release

### Changed
- Bumped workspace version to `1.0.0` across `backend/`, `web/`, `crates/xakugraph-core/`, `desktop/src-tauri/`, and `Header` UI badges.
- Configured the Tauri desktop shell window to launch maximized by default (`maximized: true` in `desktop/src-tauri/tauri.conf.json`).
- Updated `scripts/dev.ps1` and `scripts/dev.sh` to launch FastAPI, Vite Web Studio, and the existing debug desktop executable directly without rebuilding on every start.

## [0.7.0] - Phase 7 Desktop Application (Tauri 2)

### Added
- Windows Tauri 2 backend lifecycle manager (`desktop/src-tauri/src/backend_manager.rs`) with automatic packaged FastAPI startup (`CREATE_NO_WINDOW`), port `8000` reuse detection, exit shutdown cleanup, and Tauri IPC commands (`get_core_version`, `get_desktop_runtime_info`, `ensure_backend_running`, `compute_vector_similarity_native`).
- Backend CORS allowlist support for Tauri WebView2 origins (`http://tauri.localhost`, `https://tauri.localhost`) in `backend/app/core/config.py`.
- Frontend `desktopBridge` (`web/src/services/desktopBridge.ts`) and dynamic `resolveApiBase()` routing in `apiClient.ts`, plus automatic backend recovery in `App.tsx`, manual `Reconnect` action in `Header.tsx`, and Vitest coverage (`DesktopBridge.test.tsx`).
- Updated `desktop/src-tauri/tauri.conf.json`, `scripts/dev.ps1 -Desktop`, `scripts/check.ps1`, and `scripts/test.ps1` to verify both `xakugraph-core` and `xakugraph-desktop`.
- Desktop shell architecture guide (`docs/architecture/desktop-shell.md`) and `ADR-0008`.

## [0.6.0] - Phase 6 ML Visualization

### Added
- `MlService` (`backend/app/services/machine_learning/ml_service.py`) with two offline sample runs (`sample-ml-iris-classification`, `sample-ml-diabetes-regression`), local Scikit-Learn training on any uploaded dataset (`random_forest`, `gradient_boosting`, `logistic_regression`, `ridge`), validation permutation feature importance, and external JSON evaluation import persisted under `data/cache/ml/`.
- ML REST API (`/api/ml/*`): run listing, run inspection, local training, external evaluation import, and custom run deletion.
- Interactive React ML Visualization module (`MlExplorer`, `useMlExplorer`, `MlRunBar`, `MlRunBuilder`, `MlTrainingPanel`, `MlEvaluationPanel`, `MlExplainabilityPanel`) supporting training/validation loss & score curves, raw/normalized confusion matrix heatmaps, per-class precision/recall/F1 charts, regression Predicted vs Actual + Residual plots, feature importance comparison, and filterable misclassification error drilling.
- ADR-0007 and ML API documentation (`docs/api/ml.md`), completing all 5 core XakuGraph studio modules.

## [0.5.0] - Phase 5 RAG Visualization

### Added
- Read-only `VectorDbConnectorRegistry` with built-in `LocalRagStoreConnector` (`sample-xakugraph-rag-docs` 5-document knowledge base + isolated `data/cache/rag/` chunking sandboxes) and lazy optional `ChromaReadOnlyConnector` / `QdrantReadOnlyConnector`.
- RAG REST API (`/api/rag/*`): connector discovery, local & external read-only collection inspection, local sliding-window chunk sandbox CRUD, retrieval playground search (`cosine_similarity`, `euclidean_distance`, `dot_product`, metadata filtering), and side-by-side strategy comparison (`overlap_count`, `jaccard_overlap`, rank deltas).
- Interactive React RAG Visualization module (`RagExplorer`, `useRagExplorer`, `RagCollectionBar`, `RagSandboxBuilder`, `RagDocumentsPanel`, `RagPlaygroundPanel`, `RagComparePanel`) with chunk/vector inspection, score ranking charts, and side-by-side comparison tables.
- ADR-0006 and RAG API documentation (`docs/api/rag.md`).

## [0.4.0] - Phase 4 Vector & Similarity Explorer

### Added
- Native Rust primitives in `xakugraph-core`: `manhattan_distance`, `cosine_distance`, `SimilarityMetric`, `NeighborRank`, and `rank_nearest_neighbors`.
- Backend vector inspection, nearest-neighbor ranking (`POST /api/vectors/search` supporting custom vectors and cached embedding spaces), and pairwise matrix + 2D visual space endpoints (`POST /api/vectors/matrix`).
- Enhanced React Vector Explorer (`useVectorExplorer`, `VectorPairwisePanel`, `VectorRankingPanel`, `VectorSpacePanel`) with component-wise comparison charts, multi-metric neighbor ranking tables, pairwise heatmaps, and 2D vector space plots.
- ADR-0005 and Vectors API documentation (`docs/api/vectors.md`).

## [0.3.0] - Phase 3 Embedding Visualization

### Added
- Extensible `EmbeddingAdapterRegistry` with modality enforcement (`text` vs `image`), built-in deterministic local encoders (`local-text-hash-128`, `local-text-tfidf-64`, `local-image-descriptor-96`), and optional neural adapters (`all-MiniLM-L6-v2`, `clip-ViT-B-32`).
- Dedicated local embedding cache (`EmbeddingRepository`) storing vector matrices as `.npy` files under `data/cache/embeddings/` with SQLite metadata.
- Dimensionality reduction registry (`PCA`, `t-SNE`, optional `UMAP`) and high-dimensional K-Means clustering.
- Embeddings REST API (`/api/embeddings/*`) supporting text spaces, dataset-column embedding, local image spaces, 2D/3D projections, metadata filtering, and exact high-dimensional nearest-neighbor inspection.
- Interactive React Embedding Visualization module (`EmbeddingExplorer`, `useEmbeddingExplorer`, `EmbeddingSpaceBar`, `EmbeddingSpaceBuilder`, `ProjectionControlsBar`, `EmbeddingProjectionPlot`, `EmbeddingPointInspector`) with 2D/3D Plotly scatter plots and click-to-inspect high-dim neighbors.
- ADR-0004 and Embeddings API documentation (`docs/api/embeddings.md`).

## [0.2.0] - Phase 2 Dataset Visualization

### Added
- Dataset loader adapter registry supporting `.csv`, `.json`, `.jsonl`, `.parquet`, and `.xlsx` (`fastexcel` / Polars `calamine`).
- Persistent SQLite metadata repository (`DatasetRepository`) and local Parquet processed cache.
- Secure multipart file upload (`POST /api/datasets/upload`), dataset listing (`GET /api/datasets`), inspection (`GET /api/datasets/{id}`), and deletion (`DELETE /api/datasets/{id}`) with path traversal guards and streaming size limits.
- Statistical analysis engine (`DatasetAnalysisService`) with paginated/searchable/filterable/sortable row queries, histogram & box-plot distributions, missing-value & duplicate quality checks, IQR & Z-score outlier detection, and Pearson/Spearman correlation matrices.
- Interactive React frontend powered by `plotly.js-dist-min` (`PlotlyChart`, `useDatasetExplorer`, `DatasetManagerBar`, `DatasetRowsTable`, `DatasetDistributionsPanel`, `DatasetQualityPanel`, `DatasetCorrelationsPanel`) and live Studio Dashboard registry integration.
- Automated unit and API tests covering loaders, path security, upload limits, numerical analysis, and React visualization tabs.
- ADR-0003 and Datasets API documentation (`docs/api/datasets.md`).

## [0.1.0] - Phase 0 & Phase 1 Foundation

### Added
- Monorepo structure with `web/`, `desktop/`, `backend/`, `crates/`, and `scripts/`.
- Rust core crate `xakugraph-core` providing vector math primitives (cosine similarity, euclidean distance, dot product, normalization) with unit test coverage.
- Python 3.12 FastAPI processing engine configured with Polars, NumPy, SciPy, Scikit-learn, and Pydantic V2 schemas.
- Dataset inspection service and API endpoint serving the Iris benchmark sample dataset.
- High-dimensional vector similarity endpoint with mathematical validation.
- Shared React 18 + TypeScript + Vite frontend with Tailwind CSS, dark/light theme support, and sidebar navigation across all 5 planned studio modules.
- Desktop shell configuration with Tauri 2 linked directly to the shared frontend.
- Cross-platform PowerShell and Bash automation scripts (`dev`, `build`, `test`, `check`).
- GitHub Actions CI workflow for Rust, Python, and TypeScript validation.
- Developer documentation, architecture specifications, ADR-0001, and ADR-0002.
