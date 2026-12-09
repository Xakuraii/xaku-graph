# AGENTS.md — Permanent Operating Instructions for AI & Engineering Agents

Welcome to **XakuGraph**. As an engineering agent working on this codebase, you must adhere strictly to the permanent operating instructions documented here.

---

## 1. Project Purpose & Philosophy

XakuGraph is a **local-first Data & AI Visualization Studio** that allows software developers, ML engineers, students, and researchers to explore datasets, inspect mathematical vectors, understand AI embeddings, visualize ML evaluation metrics, and debug RAG pipelines.

### Core Tenets:
1. **Local-First & Privacy-Preserving:** Never transmit user data, datasets, or vector contents to external cloud services or telemetry without explicit user intent.
2. **Deterministic & High-Performance:** Separate high-dimensional vector math from visual projections (PCA, t-SNE, UMAP). Never use 2D/3D projection coordinates for similarity calculations.
3. **Unified Dual-Platform Engine:** The shared React/TypeScript frontend communicates through a platform-independent `ProcessingEngine` contract (`web/src/platform/`):
   - **Desktop (`desktop/`):** Native Rust core (`xakugraph-core` with `parallel`) + persistent Python 3.12 NDJSON `stdio_worker` (zero HTTP server), unlocking unrestricted access across all 5 modules including full Scikit-Learn ML training, UMAP, PyTorch embeddings, and read-only ChromaDB/Qdrant.
   - **Web (`web/` standalone):** Rust compiled to WebAssembly (`xakugraph-wasm`) + Web Workers + browser storage (`IndexedDB` / `OPFS`) with bounded client capabilities (≤50 MB datasets, browser ML ≤2,000 rows / ≤10 steps without Gradient Boosting) plus a Download Desktop release CTA.
4. **Clean Layer Boundaries:** Presentation (React), platform contracts (`ProcessingEngine`), application services, portable WASM worker bindings, and native crates must remain cleanly decoupled.

---

## 2. Monorepo Directory Responsibilities

| Path | Responsibility |
|------|----------------|
| `web/` | React 18 + TypeScript + Vite + Tailwind CSS frontend application, platform adapters, Web Workers, and generated WASM bindings (`src/wasm/pkg/`). Shared across web and desktop. |
| `desktop/` | Tauri 2 desktop shell (`src-tauri`). Coordinates native Rust commands and persistent Python `stdio_worker`. Points directly to `web/` dist and dev server. |
| `backend/` | Python 3.12 service engine (`app/services/`, `app/workers/stdio_worker.py`) with Polars, NumPy, SciPy, Scikit-learn, Pydantic (zero FastAPI/HTTP routes). |
| `crates/xakugraph-core/` | Portable Rust computational core (vector math, stats, correlation, subspace PCA, K-Means, text hashing) with optional `parallel` (Rayon) feature. |
| `crates/xakugraph-wasm/` | WebAssembly crate (`wasm-bindgen`, `wasm32-unknown-unknown`) exposing portable `xakugraph-core` routines to browser Web Workers. |
| `benchmarks/` | Tracked benchmark scripts (`*.py`) and original `baseline_results.json` (regenerated JSON outputs gitignored). |
| `scripts/` | Cross-platform automation scripts (`dev`, `build`, `build-wasm`, `package-desktop`, `release`, `test`, `check`). |
| `dist/` | Versioned local desktop distribution outputs (`dist/v<Version>/`: `*_Setup.exe`, `*_Portable.zip`, `SHA256SUMS.txt`, gitignored). |
| `data/` | Local storage: `samples/` (checked in), `uploads/`, `processed/`, `cache/` (gitignored). |
| `docs/` | Architecture records, deployment guides (`docs/deployment/`), benchmarks (`docs/performance/`), and ADRs (`docs/decisions/`). |
| `.agent/` | Domain context (`context/`), specific rules (`rules/`), and repeatable workflows (`workflows/`). |
| `.github/` | Continuous integration workflows and issue/PR templates. |

---

## 3. Technology Stack & Minimum Versions

- **OS Target:** Windows (primary), Linux, macOS
- **Python:** 3.12 (managed via `uv` with `.python-version`)
- **Node.js:** >= 20 (package manager: `npm`)
- **Rust / Cargo:** >= 1.80 (2021 edition)
- **Tauri:** 2.x
- **Frontend Stack:** React 18, TypeScript, Tailwind CSS, Motion (`motion/react` on web landing route), Lucide-React, Plotly.js, `hyparquet`, `fflate`, Web Workers, `xakugraph-wasm`, Vitest
- **Backend & Native Stack:** Python 3.12 (`stdio_worker` NDJSON RPC), Pydantic v2, Polars, NumPy, SciPy, Scikit-learn, Ruff, Pytest; Rust `xakugraph-core` (`parallel` Rayon), `xakugraph-wasm` (`wasm-bindgen`), Tauri 2

---

## 4. Coding Standards

### Python (Backend)
- Adhere to PEP 8 standards enforced by Ruff (`ruff check` and `ruff format`).
- Use modern Python 3.12 typing (`list[str]`, `dict[str, Any]`, `X | None`).
- Use Pydantic v2 `BaseModel` and `SettingsConfigDict` for configurations and data validation.
- All service methods must be type-annotated and handle errors explicitly with custom domain exceptions (`raise ... from err`).
- Keep CPU-bound heavy calculations responsive via Polars lazy scans and cooperative cancellation checkpoints inside `dispatcher.py`.

### TypeScript / React (Frontend)
- Enable TypeScript strict mode with no implicit `any`.
- Keep business logic in `services/` or custom `hooks/`, not embedded inside UI presentational components.
- Style with Tailwind CSS utility classes; avoid inline styles.
- Support Dark and Light themes natively via Tailwind `class` mode.
- Avoid fabricated mock data in user-facing components; clearly label any sample fixture data as such.

### Rust (Core & Shell)
- Standard Rust formatting (`cargo fmt`).
- Provide thorough unit tests for all mathematical routines.
- Avoid premature rewrites: benchmark operations in Python before migrating them to Rust.
- Propagate errors using custom `thiserror` types; avoid unwrap in library code.

---

## 5. Mandatory Verification & Testing Rules

**The Iron Law:** No claims of completion without fresh verification evidence.

Before declaring any task or step complete:
1. Run backend lint, format, & tests: `cd backend && .venv\Scripts\ruff check app tests && .venv\Scripts\ruff format --check app tests && .venv\Scripts\pytest`
2. Run frontend typecheck, tests, & dual builds: `cd web && npm run lint && npm test && npm run build && npm run build:web`
3. Run Rust formatting & all workspace crate tests: `cargo fmt --check && cargo test -p xakugraph-core && cargo test -p xakugraph-core --features parallel && cargo test -p xakugraph-wasm && cargo test -p xakugraph-desktop`

---

## 6. Security & Privacy Requirements

1. **Path Traversal Prevention:** Always validate and normalize file paths when saving or reading datasets.
2. **File Validation:** Restrict allowed dataset file extensions to supported tabular formats (`.csv`, `.json`, `.jsonl`, `.parquet`, `.xlsx`).
3. **Safe Memory Bounds:** Impose dataset preview limits (`MAX_PREVIEW_ROWS`) and memory size constraints.
4. **Vector Database Connectors:** Must operate in **read-only mode** unless explicit destructive actions are commanded by the user with confirmation.

---

## 7. Development Workflow

1. Check `.agent/rules/` and `docs/decisions/` before modifying architectural components.
2. Maintain `task.md` or step checklists during complex refactorings.
3. Write automated tests concurrently with implementation code.
4. Record major structural choices in `docs/decisions/ADR-xxxx.md`.
