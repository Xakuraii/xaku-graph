# XakuGraph Performance Benchmarks & Optimization Report

Measured on the local development workstation before and after the dual-platform architectural migration.

## Environment & Test Conditions

- **OS / Hardware:** `Windows-11-10.0.26300-SP0` (AMD64), 12 logical CPUs
- **Python Runtime:** Python `3.12.10`, Polars `2.1.0`, NumPy `2.5.5`, scikit-learn `1.9.1`
- **Rust / WASM Toolchain:** `rustc 1.100.0`, `xakugraph-core` (`--release --features parallel`), `wasm-bindgen-cli 0.2.130`
- **Frontend Bundler:** Vite `v5.4.21` (`tsc && vite build`)
- **Fixtures & Scripts:**
  - Original pre-migration baseline (tracked in Git): [`benchmarks/run_baseline.py`](../../benchmarks/run_baseline.py) -> [`benchmarks/baseline_results.json`](../../benchmarks/baseline_results.json)
  - Rust Core benchmark (regenerated locally, gitignored): `cargo run --release -p xakugraph-core --features parallel --example bench_core` (`benchmarks/rust_core_results.json`)
  - Post-migration benchmark (regenerated locally, gitignored): [`benchmarks/run_post_migration.py`](../../benchmarks/run_post_migration.py) (`benchmarks/post_migration_results.json`)

---

## 1. Computational Kernels (Python Baseline vs Rust Native Core)

| Workload | Python Baseline Median (ms) | Rust `--release --features parallel` (ms) | Delta Ratio (Baseline / Rust) |
|---|---:|---:|---:|
| Similarity (`2,000`-dim vector x 2, 128D-step equivalent workload) | `129.267` | `1.331` | `97.1x` |
| Nearest-Neighbor Search (`10,000` vectors x `128D`) | `337.178` | `2.735` | `123.3x` |
| Nearest-Neighbor Search (`10,000` vectors x `384D`) | `416.686` | `4.536` | `91.9x` |
| Pairwise Matrix (`200` vectors x `128D`) | `181.143` | `0.569` | `318.4x` |
| PCA 2D (`500` x `128D`, dual-Gram + subspace eigensolver) | `21.105` | `4.052` | `5.2x` |
| K-Means (`k=5`, `500` x `128D`) | `7.753` | `4.186` | `1.9x` |
| Spearman Correlations (`50,000` rows x `8` numeric cols) | `556.639` | `64.251` | `8.7x` |
| Hash N-Gram Text Embedding (`500` texts, `128D`) | `58.775` | `7.094` | `8.3x` |
| Numeric Column Profiling (`50,000` rows x `8` cols) | — | `16.043` | Native Rust baseline |

> Numerical parity between Rust kernels and Python (`NumPy` / `SciPy` / `scikit-learn`) is continuously verified via [`benchmarks/verify_rust_parity.py`](../../benchmarks/verify_rust_parity.py) and `xakugraph_core` unit tests.

---

## 2. Dataset Query Execution (`50,000` rows x `10` columns Parquet)

Measured on a synthetic `3,048.16 KiB` Parquet fixture (`filter_col="category"`, `filter_value="alpha"`, `sort_by="f1"`, `sort_desc=True`, `offset=100`, `limit=50`, 7 iterations):

| Query Strategy | Median (ms) | Mean (ms) | Min (ms) | Max (ms) |
|---|---:|---:|---:|---:|
| Eager `pl.read_parquet` + `DatasetAnalysisService.query_rows` | `12.687` | `12.930` | `9.674` | `19.937` |
| Lazy `pl.scan_parquet` pushdown (`DatasetAnalysisService.query_parquet_lazy`) | `7.912` | `8.118` | `7.308` | `10.024` |

Lazy predicate & slice pushdown cuts median Parquet filter/sort/page query latency by **37.6%** (`12.687 ms -> 7.912 ms`) without materializing unfiltered columns or full DataFrames into Python memory first.

---

## 3. Desktop Python Worker Lifecycle

Eliminating per-operation Python process startup in Tauri (`PythonWorkerManager` + persistent NDJSON `app.workers.stdio_worker`):

| Metric | Measured Result (ms) |
|---|---:|
| Cold `python -c "import ..."` service import (median of 3) | `2,579.251` |
| Persistent worker initial spawn-to-`ready` (`protocol_version: "1.0"`) | `2,459.124` |
| Warm persistent worker `health` RPC round-trip (median / min) | `0.132` / `0.115` |
| Warm persistent worker `datasets.sample` RPC round-trip (median / mean) | `2.853` / `3.513` |

Notice also that native Rust Tauri commands (`compute_vector_similarity`, `inspect_vector`, `rank_vector_neighbors`, `compute_pairwise_vector_matrix`) execute inside the Tauri host without touching Python at all.

---

## 4. Frontend Bundle Splitting & Asset Optimization

Before Phase 7, Vite emitted a single monolithic bundle chunk containing React, all five explorer modules, Lucide icons, and Plotly.js. After introducing route-level `React.lazy` + `Suspense` and Vite `manualChunks` (`react-vendor`, `lucide`, `plotly`):

| Metric | Baseline (Single Bundle) | Post-Migration (Code-Split) |
|---|---:|---:|
| JS Chunk Count | `1` | `14` |
| Initial Entry Chunk (`index-*.js`) — Vite kB (`1000 B`) | `5,256.71 kB` raw / `1,598.62 kB` gzip | `164.20 kB` raw / `50.21 kB` gzip (`160.37 KiB` / `48.83 KiB`) |
| `react-vendor` Shared Chunk | Bundled in entry | `133.93 kB` raw / `43.13 kB` gzip |
| Individual Lazy Explorer Chunks (`Vector`, `Embedding`, `ML`, `RAG`, `Dataset`) | Bundled in entry | `34.62 kB – 52.28 kB` raw each (`7.49 – 11.35 kB` gzip) |
| Lazy `plotly` Chart Chunk | Bundled in entry | `4,799.59 kB` raw / `1,484.05 kB` gzip |
| Browser WASM Binary (`xakugraph_wasm_bg-*.wasm`) | None | `241.79 kB` raw (`236.12 KiB` / `89.19 KiB` gzip) |

Initial entry JS download dropped from **`1,598.62 kB` gzip to `50.21 kB` gzip** (**~96.9% reduction** on initial bootstrap before loading chart or explorer chunks on demand).

Additionally, `PlotlyChart.tsx` now debounces `ResizeObserver` relayouts with `requestAnimationFrame`, and dataset/embedding/RAG hooks use `AbortController` + request sequence guards to cancel superseded background queries.

---

## 5. Measurement Scope & Known Gaps

- Idle/peak desktop RAM consumption, live WebView2 FPS telemetry, and GPU-accelerated inference comparisons (CUDA vs CPU fallback) were **not** benchmarked in this automated run and remain hardware-dependent.
- Browser Web Worker / WASM throughput is functionally verified in Vitest (`tests/WasmCompute.test.ts` and `tests/BrowserAdapter.test.ts`), while native Rust kernels (`xakugraph-core --release`) provide the primary CPU-bound native throughput measurement above.
