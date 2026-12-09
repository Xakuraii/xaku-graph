# XakuGraph Dual-Platform Architectural Migration Inventory & Plan

- **Baseline Commit:** `ceda69f` (`develop`, immediately following `832ce29`)
- **Target Branch:** `develop`
- **Platforms:**
  - **XakuGraph Desktop:** Tauri 2 + `xakugraph-core` (Rust + Rayon) + Persistent Python 3.12 stdio worker (NO mandatory FastAPI HTTP server)
  - **XakuGraph Web:** Static React/Vite SPA + `xakugraph-wasm` (Rust -> `wasm32-unknown-unknown`) + Web Workers + Browser-native storage (IndexedDB/OPFS) (ZERO FastAPI / ZERO server-side DB)

---

## 1. Existing Feature & Regression Inventory

### 1.1 Health & Studio Overview
| Feature | HTTP Route | Frontend Consumer | Backend Service / Storage | Existing Tests | Desktop Target | Web Target | Regression Risks |
|---|---|---|---|---|---|---|---|
| Engine health & module status | `GET /api/health` | `App.tsx`, `Header.tsx`, `StudioOverview.tsx` | `health.py` | `test_health.py`, `App.test.tsx`, `DesktopBridge.test.tsx` | Tauri IPC runtime info + Python worker handshake | Browser capability probe (`navigator.gpu`, WASM, IndexedDB, OPFS) | `App.test.tsx` expects healthy header & status text when mocked |

### 1.2 Dataset Visualization Module (`web/src/features/datasets/`)
| Feature | HTTP Route | Frontend Consumer | Backend Service / Storage | Existing Tests | Desktop Target | Web Target | Regression Risks |
|---|---|---|---|---|---|---|---|
| List datasets | `GET /api/datasets` | `useDatasetExplorer.ts`, `StudioOverview.tsx`, `useEmbeddingExplorer.ts`, `useMlExplorer.ts` | `DatasetService.list_datasets`, SQLite `datasets` | `test_dataset_upload_api.py` | Persistent Python worker + SQLite (`data/xakugraph.db`) | IndexedDB (`datasets`) + built-in Iris sample | Must preserve `ds-df1d6c1dfa19` (`product-sample.csv`) in `data/xakugraph.db` |
| Built-in Iris sample | `GET /api/datasets/sample` | `useDatasetExplorer.ts` | `DatasetService.load_sample_dataset` (`iris_sample.csv`) | `test_dataset_service.py`, `DatasetExplorer.test.tsx` | Python worker | Built-in browser fixture (exact 30 Iris rows) | Exact column statistics & preview rows |
| Upload dataset (`.csv`, `.json`, `.jsonl`, `.parquet`, `.xlsx`) | `POST /api/datasets/upload` | `useDatasetExplorer.ts` | `DatasetService.upload_dataset`, `loaders.py`, Parquet cache | `test_dataset_loaders.py`, `test_dataset_upload_api.py` | Tauri temp-file staging + Python worker (Polars/fastexcel) | Browser parsers (RFC4180 CSV, JSON/JSONL, lazy `hyparquet`, lazy `fflate` `.xlsx`) + IndexedDB/OPFS | Path traversal, size limits, wrapped JSON `{"data": [...]}` & columnar JSON parity |
| Inspect dataset summary | `GET /api/datasets/{id}` | `useDatasetExplorer.ts` | `DatasetService.get_dataset` | `test_dataset_service.py` | Python worker | Browser dataset engine | Exact `ColumnDetail` schema (`null_percentage`, quartiles, std) |
| Delete user dataset | `DELETE /api/datasets/{id}` | `useDatasetExplorer.ts` | `DatasetService.delete_dataset` | `test_dataset_upload_api.py` | Python worker (sample returns `403` error) | IndexedDB/OPFS delete (sample protected) | Sample protection invariant |
| Paginated search/filter/sort rows | `GET /api/datasets/{id}/rows` | `useDatasetExplorer.ts` | `DatasetAnalysisService.query_rows` | `test_dataset_analysis.py`, `DatasetExplorer.test.tsx` | Python worker (lazy `pl.scan_parquet` optimization) | Browser dataset engine | Null-safe sorting (`nulls_last`), NaN->`null` sanitization |
| Histograms & Box plots | `GET /api/datasets/{id}/distributions` | `useDatasetExplorer.ts` | `DatasetAnalysisService.compute_distributions` | `test_dataset_analysis.py` | Python worker / `xakugraph-core` | `xakugraph-wasm` (`wasm_numeric_profile`) in Web Worker | Constant-column 1-bin edge case, fence/outlier parity |
| Quality & outlier checks | `GET /api/datasets/{id}/quality` | `useDatasetExplorer.ts` | `DatasetAnalysisService.compute_quality` | `test_dataset_analysis.py` | Python worker | Browser + WASM quality checks | Duplicate detection, IQR & Z-score (>3.0) parity |
| Pearson & Spearman correlations | `GET /api/datasets/{id}/correlations` | `useDatasetExplorer.ts` | `DatasetAnalysisService.compute_correlations` | `test_dataset_analysis.py` | Python worker / `xakugraph-core` | `xakugraph-wasm` (`wasm_correlation_matrix`) in Web Worker | Pairwise finite mask, tie-averaged Spearman rank |

### 1.3 Embedding Visualization Module (`web/src/features/embeddings/`)
| Feature | HTTP Route | Frontend Consumer | Backend Service / Storage | Existing Tests | Desktop Target | Web Target | Regression Risks |
|---|---|---|---|---|---|---|---|
| List embedding models | `GET /api/embeddings/models` | `useEmbeddingExplorer.ts`, `useRagExplorer.ts` | `EmbeddingAdapterRegistry` | `test_embedding_adapters_and_repo.py`, `test_embeddings_api.py` | Python worker (Hash128, TF-IDF+SVD, Image96, optional SentenceTransformers/CLIP) | Browser adapters (Hash128 WASM, TF-IDF+SVD, Image96 Canvas); PyTorch models clearly marked Desktop-exclusive | Modality isolation (text vs image) |
| List dimensionality reducers | `GET /api/embeddings/reducers` | `useEmbeddingExplorer.ts` | `ReducerRegistry` | `test_embeddings_api.py` | Python worker (PCA, t-SNE, optional UMAP) | Browser reducers (PCA via WASM, t-SNE in Worker); UMAP marked Desktop-exclusive | Clear unavailability messaging |
| List & sample embedding spaces | `GET /api/embeddings/spaces`, `GET /api/embeddings/sample` | `useEmbeddingExplorer.ts` | `EmbeddingService`, SQLite + `.npy` | `test_embedding_adapters_and_repo.py`, `EmbeddingExplorer.test.tsx` | Python worker + `.npy` cache | IndexedDB/OPFS + built-in 18-item AI Concepts sample | Preserve `sample-ai-concepts-embeddings` |
| Create text / dataset / image space | `POST /api/embeddings/spaces/{text,from-dataset,image}` | `useEmbeddingExplorer.ts` | `EmbeddingService` | `test_embeddings_api.py` | Python worker (temp staging for images) | Browser worker + Canvas RGB descriptor (96D) | Modality mismatch enforcement |
| Delete space | `DELETE /api/embeddings/spaces/{id}` | `useEmbeddingExplorer.ts` | `EmbeddingService.delete_space` | `test_embeddings_api.py` | Python worker (sample protected) | IndexedDB/OPFS delete (sample protected) | Protected sample invariant |
| 2D/3D projection + KMeans + filter | `POST /api/embeddings/spaces/{id}/project` | `useEmbeddingExplorer.ts` | `EmbeddingService.project_space` | `test_embeddings_api.py` | Python worker (t-SNE/UMAP) + Rust PCA/KMeans | `xakugraph-wasm` PCA & KMeans + Worker t-SNE | Clustering MUST run on original vectors, never 2D/3D coords |
| Point inspection & exact neighbors | `GET /api/embeddings/spaces/{id}/points/{idx}` | `useEmbeddingExplorer.ts` | `EmbeddingService.inspect_point` | `test_embeddings_api.py`, `EmbeddingExplorer.test.tsx` | Python worker / `xakugraph-core` | `xakugraph-wasm` exact high-dim cosine/euclidean | Must compute neighbors on original vectors |

### 1.4 Vector & Similarity Explorer Module (`web/src/features/vectors/`)
| Feature | HTTP Route | Frontend Consumer | Backend Service / Storage | Existing Tests | Desktop Target | Web Target | Regression Risks |
|---|---|---|---|---|---|---|---|
| Pairwise similarity & distance | `POST /api/vectors/similarity` | `useVectorExplorer.ts` | `VectorMathService.compute_similarity` | `test_vector_similarity.py`, `VectorExplorer.test.tsx`, `DesktopBridge.test.tsx` | **Direct Native Rust (`xakugraph-core`)** via Tauri IPC (0 Python startup) | **`xakugraph-wasm`** in Web Worker | Zero-vector handling (`cos_sim=0`, `angle=90`), NaN/Inf rejection |
| Vector inspection | `POST /api/vectors/inspect` | `useVectorExplorer.ts` | `VectorMathService.inspect_vector` | `test_vector_similarity.py` | **Direct Native Rust (`xakugraph-core`)** | **`xakugraph-wasm`** in Web Worker | L1/L2 norms, `is_unit_normalized` threshold (`1e-4`) |
| Nearest-neighbor ranking | `POST /api/vectors/search` | `useVectorExplorer.ts` | `VectorMathService.search_neighbors` | `test_vector_similarity.py` | **Native Rust (`xakugraph-core` + Rayon)** for inline; Python worker for cached `.npy` space | **`xakugraph-wasm`** in Web Worker (both inline & browser spaces) | Ranking direction per metric |
| Pairwise matrix + 2D PCA plot | `POST /api/vectors/matrix` | `useVectorExplorer.ts` | `VectorMathService.compute_pairwise_matrix` | `test_vector_similarity.py`, `VectorExplorer.test.tsx` | **Native Rust (`xakugraph-core` + Rust PCA)** | **`xakugraph-wasm`** in Web Worker | Matrix computed on original vectors; PCA strictly visual |

### 1.5 RAG Visualization Module (`web/src/features/rag/`)
| Feature | HTTP Route | Frontend Consumer | Backend Service / Storage | Existing Tests | Desktop Target | Web Target | Regression Risks |
|---|---|---|---|---|---|---|---|
| List connectors | `GET /api/rag/connectors` | `useRagExplorer.ts` | `VectorDbRegistry` | `test_rag_api.py`, `RagExplorer.test.tsx` | Python worker (`local_rag`, `chromadb`, `qdrant` read-only) | Browser (`local_rag` + imported RAG JSON artifacts; Qdrant HTTP CORS-only; ChromaDB marked Desktop-exclusive) | Honest capability explanation without paid proxy |
| List & inspect local collections | `GET /api/rag/collections`, `GET /api/rag/collections/{id}` | `useRagExplorer.ts` | `LocalRagStoreConnector` | `test_rag_service.py`, `test_rag_api.py` | Python worker + SQLite/cache | IndexedDB/OPFS + built-in 5-doc XakuGraph KB sample | Preserve `sample-xakugraph-rag-docs` |
| External read-only inspect | `POST /api/rag/external/{collections,inspect}` | `useRagExplorer.ts` | `ChromaReadOnlyConnector`, `QdrantReadOnlyConnector` | `test_rag_service.py`, `test_rag_api.py` | Python worker (strictly read-only) | Direct CORS-enabled Qdrant HTTP read-only or imported RAG JSON artifact | Must never mutate external vector DBs |
| Chunk sandbox create/delete | `POST /api/rag/sandbox`, `DELETE /api/rag/sandbox/{id}` | `useRagExplorer.ts` | `LocalRagStoreConnector.save_collection` | `test_rag_service.py`, `test_rag_api.py` | Python worker | `xakugraph-wasm` sliding-window chunker + Hash128/TF-IDF embeddings | Whitespace boundary snapping parity |
| Retrieval search & compare | `POST /api/rag/search`, `POST /api/rag/compare` | `useRagExplorer.ts` | `RagService.search`, `RagService.compare` | `test_rag_service.py`, `test_rag_api.py`, `RagExplorer.test.tsx` | Python worker | `xakugraph-wasm` vector scoring + Jaccard/rank-delta compare | Model dimension mismatch check |

### 1.6 ML Visualization Module (`web/src/features/machine-learning/`)
| Feature | HTTP Route | Frontend Consumer | Backend Service / Storage | Existing Tests | Desktop Target | Web Target | Regression Risks |
|---|---|---|---|---|---|---|---|
| List & get ML runs | `GET /api/ml/runs`, `GET /api/ml/runs/{id}` | `useMlExplorer.ts` | `MlService` (Iris RF, Diabetes GBR + `data/cache/ml/`) | `test_ml_service.py`, `test_ml_api.py`, `MlExplorer.test.tsx` | Python worker | IndexedDB + deterministic Iris/Diabetes sample evaluation runs | Preserve exact schema for confusion matrix, metrics, residuals |
| Local model training | `POST /api/ml/train` | `useMlExplorer.ts` | `MlService.train_on_dataset` (Scikit-learn) | `test_ml_service.py`, `test_ml_api.py` | Python worker (full Scikit-learn suite) | Browser JS/Worker training (`logistic_regression`, `ridge`, lightweight `random_forest` + permutation importance; GBDT marked Desktop-exclusive or mapped cleanly) | Training curves, feature importance, prediction records |
| Import evaluation JSON | `POST /api/ml/import` | `useMlExplorer.ts` | `MlService.import_evaluation_run` | `test_ml_service.py`, `test_ml_api.py`, `MlExplorer.test.tsx` | Python worker | Browser-side metrics engine (full classification & regression metrics) | Exact macro/weighted F1 & normalized confusion matrix |
| Delete ML run | `DELETE /api/ml/runs/{id}` | `useMlExplorer.ts` | `MlService.delete_run` | `test_ml_service.py`, `test_ml_api.py` | Python worker (samples protected) | IndexedDB delete (samples protected) | Built-in sample protection (`403`) |

---

## 2. Baseline Measurements (`benchmarks/baseline_results.json`)

Measured on Windows 11 (`AMD64`, 12 logical CPUs), Python 3.12.10, Polars 2.1.0, NumPy 2.5.5, Scikit-learn 1.9.1:

- **Datasets (50,000 rows x 10 cols):**
  - CSV read: `19.496 ms` median (`20.548 ms` mean)
  - Parquet read: `9.346 ms` median (`13.067 ms` mean)
  - Eager `query_rows` (search + sort + page 50): `14.679 ms` median (`26.875 ms` mean)
  - Distributions (15 bins): `22.961 ms` median
  - Quality report: `30.411 ms` median
  - Pearson correlations: `27.943 ms` median
  - Spearman correlations: `556.639 ms` median (`543.931 ms` mean)
- **Vectors (Python `VectorMathService`):**
  - 2,000 pairwise similarity calls @ 128D: `129.267 ms` median (`133.709 ms` mean)
  - Nearest-neighbor search (10,000 x 128D): `337.178 ms` median (`327.606 ms` mean)
  - Nearest-neighbor search (10,000 x 384D): `416.686 ms` median (`430.485 ms` mean)
  - Pairwise matrix + 2D PCA (200 x 128D): `181.143 ms` median (`345.606 ms` mean)
- **Embeddings & Projections (500 x 128D):**
  - `local-text-hash-128` (500 texts): `58.775 ms` median (`83.724 ms` mean)
  - PCA 2D: `21.105 ms` median; PCA 3D: `23.861 ms` median
  - K-Means (k=5): `7.753 ms` median
- **Frontend Production Bundle (Vite):**
  - Single monolithic JS bundle: `5,256.71 kB` raw (`1,598.62 kB` gzip)

---

## 3. Baseline Verification Status (Pre-Migration)

- `backend/.venv/Scripts/pytest -v`: **59 passed**
- `backend/.venv/Scripts/ruff check app tests`: **0 errors**
- `web`: `npm run lint` (`tsc --noEmit`): **0 errors**
- `web`: `npm test`: **7 test files, 28 tests passed**
- `web`: `npm run build`: **succeeded (`5,256.71 kB` single chunk)**
- `cargo test -p xakugraph-core`: **8 passed**
- `cargo test -p xakugraph-desktop`: **4 passed**

---

## 4. Target Architectural Boundaries & Phased Sequence

1. **Shared Processing Interface (`web/src/platform/`):** Abstract all 5 modules behind `ProcessingEngine` + `PlatformCapabilities` + `JobManager`, keeping `apiClient.ts` backward-compatible during incremental migration.
2. **Rust Core (`crates/xakugraph-core`):** Portable math, stats, correlation, PCA, K-Means, sliding-window chunking, and hash embeddings (`default` features = `wasm32`-compatible; optional `parallel` feature = Rayon for desktop native).
3. **WASM Engine (`crates/xakugraph-wasm`):** Compiles portable `xakugraph-core` algorithms to `wasm32-unknown-unknown`, invoked from a dedicated Web Worker (`web/src/workers/compute.worker.ts`) via Transferable `ArrayBuffer`s.
4. **Standalone Browser Engine (`web/src/platform/browser/`):** Full offline browser capability for all 5 modules using `xakugraph-wasm`, IndexedDB + OPFS, RFC4180 CSV/JSON/JSONL, lazy `hyparquet` (Parquet), and lazy `fflate` (`.xlsx`), deployable on Cloudflare Pages free tier with zero backend server, with clear Web limits and a **Download Desktop** CTA.
5. **Native Desktop Engine (`desktop/src-tauri` + `backend/app/workers/`):** Tauri 2 executes vector math directly in Rust (`xakugraph-core` + Rayon) and spawns a persistent Python NDJSON `stdio_worker` for full Polars, Scikit-learn, PyTorch/SentenceTransformers, ChromaDB, and Qdrant — with cooperative cancellation, progress events, and crash recovery.
6. **Complete FastAPI HTTP Retirement:** All FastAPI routes (`backend/app/main.py`, `backend/app/api/`), `uvicorn`/`httpx` dependencies, `docs/api/`, and `httpAdapter.ts` have been removed after migrating all 63 backend tests and 44 frontend Vitest tests directly to worker dispatch and `ProcessingEngine` adapters.

---

## 5. Migration Completion Status (Phases 0–9)

| Phase | Scope | Commit / Outcome |
|---|---|---|
| Stage 0A & 0B | Updated logo/icons, baseline audit, and `benchmarks/baseline_results.json` | Completed (`ceda69f`, `e3fd706`) |
| Phase 1 | Shared `ProcessingEngine`, `PlatformCapabilities`, `EngineManager`, and `httpAdapter` | Completed (`cfe8f9d`) |
| Phase 2 | Expanded `xakugraph-core` (`parallel` optional) & Python parity suite | Completed (`c959a00`) |
| Phase 3 | `xakugraph-wasm` (`wasm32-unknown-unknown`) & ES Web Worker compute bridge | Completed (`0100fc1`) |
| Phase 4 | Standalone `browserAdapter`, `hyparquet`/`fflate` parsers, IndexedDB/OPFS storage | Completed (`37ca9c0`) |
| Phase 5 | Native Rust Tauri vector IPC + persistent Python NDJSON `stdio_worker` | Completed (`63ad339`) |
| Phase 6 & Cleanup | Decoupled `scripts/`, then deleted unused FastAPI REST API (`main.py`, `api/`, `httpAdapter.ts`, `docs/api/`) | Completed (`26fcab1`, `e69a277`) |
| Phase 7 | Lazy Vite module splitting, `PlotlyChart` rAF resize, lazy `scan_parquet`, benchmarks | Completed (`927f604`) |
| Phase 8 | Cloudflare Pages static web bundle (`_headers`, `_redirects`) & Desktop packaging config | Completed (`a66a544`) |
| Phase 9 | Final docs alignment, `ADR-0009`, cross-platform verification, & regression sign-off | Completed |

See [`docs/performance/benchmarks.md`](../performance/benchmarks.md), [`docs/deployment/cloudflare-pages.md`](../deployment/cloudflare-pages.md), and [`docs/deployment/desktop-packaging.md`](../deployment/desktop-packaging.md) for measured performance comparisons and operational guides.
