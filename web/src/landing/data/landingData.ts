import type { NavModuleId } from '../../layouts/AppLayout';

export const GITHUB_REPO_URL = 'https://github.com/Xakuraii/xaku-graph';
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_API_LATEST_RELEASE =
  'https://api.github.com/repos/Xakuraii/xaku-graph/releases/latest';
export const GITHUB_DOCS_URL = `${GITHUB_REPO_URL}/tree/develop/docs`;
export const GITHUB_BENCHMARKS_URL = `${GITHUB_REPO_URL}/blob/develop/docs/performance/benchmarks.md`;
export const GITHUB_DESKTOP_GUIDE_URL = `${GITHUB_REPO_URL}/blob/develop/docs/deployment/desktop-packaging.md`;
export const GITHUB_CLOUDFLARE_GUIDE_URL = `${GITHUB_REPO_URL}/blob/develop/docs/deployment/cloudflare-pages.md`;
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues/new/choose`;
export const GITHUB_CONTRIBUTING_URL = `${GITHUB_REPO_URL}/blob/develop/CONTRIBUTING.md`;
export const GITHUB_LICENSE_URL = `${GITHUB_REPO_URL}/blob/develop/LICENSE`;
export const GITHUB_CHANGELOG_URL = `${GITHUB_REPO_URL}/blob/develop/CHANGELOG.md`;

export interface ModuleFeatureSpec {
  id: Exclude<NavModuleId, 'overview'>;
  title: string;
  subtitle: string;
  availability: 'Web + Desktop' | 'Web + Desktop (Full on Desktop)';
  capabilities: string[];
  desktopNotes: string;
  webNotes: string;
}

export const CORE_MODULES: ModuleFeatureSpec[] = [
  {
    id: 'datasets',
    title: 'Dataset Visualization',
    subtitle: 'Schema profiling, distributions, data quality & correlations',
    availability: 'Web + Desktop (Full on Desktop)',
    capabilities: [
      'CSV, JSON, JSONL, Excel (.xlsx), and Apache Parquet ingestion',
      'Column distributions, histograms, and outlier quartile summaries',
      'Missing-value profiling and duplicate row diagnostics',
      'Sortable/filterable table pagination and feature relationship plots',
      'Pearson and Spearman rank correlation matrices',
    ],
    desktopNotes: 'Polars lazy Parquet scan pushdown & multi-hundred-MB local storage',
    webNotes: 'Client-side parsing via hyparquet, fflate & Worker memory (<= 50 MB/file)',
  },
  {
    id: 'embeddings',
    title: 'Embedding Visualization',
    subtitle: '2D/3D manifold projection without conflating vector math',
    availability: 'Web + Desktop (Full on Desktop)',
    capabilities: [
      'Deterministic 128D Hash N-Gram, TF-IDF + SVD, and 96D image descriptors',
      'Optional Desktop SentenceTransformers (all-MiniLM-L6-v2 & CLIP ViT-B/32)',
      'PCA, t-SNE, and optional Desktop UMAP manifold reductions',
      'Interactive 2D and 3D Plotly WebGL scatter views with K-Means clustering',
      'Metadata filtering and original-space nearest-neighbor inspection',
    ],
    desktopNotes: 'Adds UMAP 2D/3D and offline PyTorch neural models via optional AI pack',
    webNotes: 'Supports Hash-128 (WASM), TF-IDF + SVD, Image 96D, PCA, and t-SNE in browser',
  },
  {
    id: 'vectors',
    title: 'Vector & Similarity Explorer',
    subtitle: 'Exact high-dimensional math decoupled from visual projection',
    availability: 'Web + Desktop',
    capabilities: [
      'Cosine similarity, cosine distance, Euclidean, Manhattan, and dot product',
      'L2 normalization checks and per-dimension magnitude inspection',
      'Exact top-K nearest-neighbor search in original vector dimensions',
      'Pairwise similarity heatmap matrices across vector collections',
      'Deterministic parity between native Rust core and browser WebAssembly',
    ],
    desktopNotes: 'Executes in native Rust xakugraph-core with Rayon parallelism',
    webNotes: 'Executes in compiled xakugraph-wasm inside an off-thread Web Worker',
  },
  {
    id: 'rag',
    title: 'RAG Visualization',
    subtitle: 'Document chunk boundaries, retrieval scores & read-only vector stores',
    availability: 'Web + Desktop (Full on Desktop)',
    capabilities: [
      'Document-to-chunk boundary inspection with token/character spans',
      'Chunk metadata filtering and high-dimensional vector previews',
      'Retrieval Playground with similarity score & distance breakdowns',
      'Side-by-side retrieval strategy ranking and Jaccard overlap diffing',
      'Strictly read-only database inspection (never mutates external stores)',
    ],
    desktopNotes: 'Adds optional local ChromaDB directory & HTTP Qdrant read-only connectors',
    webNotes: 'Supports browser chunk sandboxes, JSON artifact import & CORS-enabled Qdrant HTTP',
  },
  {
    id: 'ml',
    title: 'Machine Learning Visualization',
    subtitle: 'Classification, regression evaluation & model experiment diagnostics',
    availability: 'Web + Desktop (Full on Desktop)',
    capabilities: [
      'Training/validation loss & metric progression curves across steps',
      'Accuracy, precision, recall, F1, R2, MAE, and RMSE inspection',
      'Confusion matrices, ROC curves, and regression residual scatter plots',
      'Feature importance rankings and per-sample prediction error review',
      'Cross-platform JSON evaluation run artifact import and comparison',
    ],
    desktopNotes: 'Full Scikit-Learn local training (Logistic, Ridge, Random Forest, Gradient Boosting)',
    webNotes: 'Evaluation artifact inspection plus bounded Logistic/Ridge/RF (<= 2,000 rows, <= 10 steps)',
  },
];

export interface EditionComparisonRow {
  capability: string;
  webEdition: string;
  desktopEdition: string;
  webStatus: 'full' | 'limited' | 'imported' | 'unavailable';
}

export const EDITION_COMPARISON_ROWS: EditionComparisonRow[] = [
  {
    capability: 'Vector & Similarity Math',
    webEdition: 'xakugraph-wasm in Web Worker (exact original-space math)',
    desktopEdition: 'Native Rust xakugraph-core + Rayon multi-threading',
    webStatus: 'full',
  },
  {
    capability: 'Dataset Sizes & Parsing',
    webEdition: 'CSV, JSON, JSONL, Parquet, XLSX up to 50 MB in browser memory',
    desktopEdition: 'Polars lazy scans, Parquet caching & disk-backed local files',
    webStatus: 'limited',
  },
  {
    capability: 'Embeddings & Projections',
    webEdition: 'Hash-128 (WASM), TF-IDF+SVD, Image 96D + PCA & t-SNE',
    desktopEdition: 'Includes optional UMAP, all-MiniLM-L6-v2 (384D) & CLIP ViT-B/32 (512D)',
    webStatus: 'limited',
  },
  {
    capability: 'RAG & Vector Databases',
    webEdition: 'Chunk sandbox, artifact import & CORS-enabled Qdrant HTTP',
    desktopEdition: 'Includes optional local persistent ChromaDB dirs & Qdrant stores',
    webStatus: 'imported',
  },
  {
    capability: 'ML Model Training',
    webEdition: 'Logistic, Ridge & Random Forest (<= 2,000 rows, <= 10 steps) + JSON import',
    desktopEdition: 'Full Scikit-Learn suite including Gradient Boosting + evaluation import',
    webStatus: 'limited',
  },
  {
    capability: 'Local Data Persistence',
    webEdition: 'Browser IndexedDB + OPFS (subject to browser storage quotas)',
    desktopEdition: 'Local filesystem SQLite + Parquet directories under user control',
    webStatus: 'limited',
  },
  {
    capability: 'Runtime & Offline Use',
    webEdition: 'Zero installation static SPA (offline-capable after page cache; models/CORS vary)',
    desktopEdition: 'Tauri 2 Windows app + bundled Python 3.12 NDJSON stdio worker (no HTTP server)',
    webStatus: 'full',
  },
];

export interface TechStackItem {
  name: string;
  layer: string;
  purpose: string;
  scope: 'Shared / Web + Desktop' | 'Desktop Host & Worker' | 'Optional Desktop AI Pack';
}

export const TECH_STACK_ITEMS: TechStackItem[] = [
  {
    name: 'Rust',
    layer: 'Core Computational Engine',
    purpose: 'Vector math, cosine/Euclidean kernels, Spearman stats, PCA, and K-Means in xakugraph-core (+ Rayon).',
    scope: 'Shared / Web + Desktop',
  },
  {
    name: 'WebAssembly',
    layer: 'Browser Compute Target',
    purpose: 'Compiles xakugraph-core into xakugraph-wasm (241.79 kB binary) running inside ES Web Workers.',
    scope: 'Shared / Web + Desktop',
  },
  {
    name: 'Tauri 2',
    layer: 'Desktop Application Shell',
    purpose: 'Manages native windows, file dialogs, IPC vector commands, and persistent worker lifecycles without HTTP.',
    scope: 'Desktop Host & Worker',
  },
  {
    name: 'Python 3.12',
    layer: 'Data & ML Service Worker',
    purpose: 'Runs Polars pipelines, Scikit-Learn training, dimensionality reduction, and vector DB inspection over stdio NDJSON.',
    scope: 'Desktop Host & Worker',
  },
  {
    name: 'Polars',
    layer: 'Columnar Data Engine',
    purpose: 'Handles CSV/JSON/Parquet ingestion with lazy predicate and slice pushdown on Desktop datasets.',
    scope: 'Desktop Host & Worker',
  },
  {
    name: 'Scikit-learn',
    layer: 'Classical ML & Reduction',
    purpose: 'Executes t-SNE reductions plus local Logistic Regression, Ridge, Random Forest, and Gradient Boosting.',
    scope: 'Desktop Host & Worker',
  },
  {
    name: 'PyTorch',
    layer: 'Optional Neural Inference',
    purpose: 'Powers optional SentenceTransformers text (all-MiniLM-L6-v2) and CLIP ViT-B/32 image embeddings on Desktop.',
    scope: 'Optional Desktop AI Pack',
  },
  {
    name: 'SQLite',
    layer: 'Desktop Metadata Catalog',
    purpose: 'Persists dataset summaries, embedding space catalogs, RAG sandboxes, and ML run records locally.',
    scope: 'Desktop Host & Worker',
  },
  {
    name: 'React 18',
    layer: 'Shared UI Presentation',
    purpose: 'Provides code-split workspaces, virtualized inspection views, and a unified ProcessingEngine interface.',
    scope: 'Shared / Web + Desktop',
  },
  {
    name: 'TypeScript',
    layer: 'Typed Contracts & Workers',
    purpose: 'Enforces strict schemas across browser/desktop platform adapters and Web Worker message channels.',
    scope: 'Shared / Web + Desktop',
  },
  {
    name: 'Tailwind CSS',
    layer: 'UI Styling & Theme System',
    purpose: 'Powers dark/light theme polarity, responsive bento layouts, and consistent scientific typography.',
    scope: 'Shared / Web + Desktop',
  },
  {
    name: 'Plotly.js',
    layer: 'Scientific Visualization',
    purpose: 'Renders interactive 2D/3D WebGL scatter manifolds, distributions, heatmaps, and evaluation curves.',
    scope: 'Shared / Web + Desktop',
  },
];
