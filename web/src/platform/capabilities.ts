import { isTauriDesktop } from '../services/desktopBridge';
import { ExecutionMode, FeatureCapability, PlatformCapabilities } from './types';

export interface RuntimeProbeResult {
  tauriDesktop: boolean;
  wasmSupported: boolean;
  workersSupported: boolean;
  webGpuSupported: boolean;
  indexedDbSupported: boolean;
  opfsSupported: boolean;
  crossOriginIsolated: boolean;
  storageQuotaBytes: number | null;
  storageUsageBytes: number | null;
}

export async function probeBrowserRuntime(): Promise<RuntimeProbeResult> {
  const hasWindow = typeof window !== 'undefined';
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;

  const wasmSupported = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const workersSupported = typeof Worker !== 'undefined';
  const webGpuSupported = Boolean(nav && 'gpu' in nav);
  const indexedDbSupported = typeof indexedDB !== 'undefined';
  const opfsSupported = Boolean(nav?.storage && typeof nav.storage.getDirectory === 'function');
  const crossOriginIsolated = hasWindow ? Boolean(window.crossOriginIsolated) : false;

  let storageQuotaBytes: number | null = null;
  let storageUsageBytes: number | null = null;
  if (nav?.storage && typeof nav.storage.estimate === 'function') {
    try {
      const est = await nav.storage.estimate();
      storageQuotaBytes = typeof est.quota === 'number' ? est.quota : null;
      storageUsageBytes = typeof est.usage === 'number' ? est.usage : null;
    } catch {
      // Ignore storage estimate rejections in restricted contexts
    }
  }

  return {
    tauriDesktop: isTauriDesktop(),
    wasmSupported,
    workersSupported,
    webGpuSupported,
    indexedDbSupported,
    opfsSupported,
    crossOriginIsolated,
    storageQuotaBytes,
    storageUsageBytes,
  };
}

export function buildFeatureMatrix(mode: ExecutionMode): FeatureCapability[] {
  if (mode === 'desktop' || mode === 'http_legacy') {
    return [
      {
        id: 'datasets_all_formats',
        module: 'datasets',
        label: 'CSV, JSON, JSONL, Parquet & Excel Ingestion',
        level: 'full',
        reason: 'Powered natively by Polars, PyArrow, and fastexcel on local storage.',
      },
      {
        id: 'vectors_native',
        module: 'vectors',
        label: 'High-Dimensional Vector & Matrix Math',
        level: 'full',
        reason:
          mode === 'desktop'
            ? 'Executes directly in native Rust (xakugraph-core + Rayon).'
            : 'Executes locally via NumPy / xakugraph-core.',
      },
      {
        id: 'embeddings_neural',
        module: 'embeddings',
        label: 'Text, Image & Neural Embeddings + PCA / t-SNE / UMAP',
        level: 'full',
        reason: 'Supports local hash/TF-IDF/visual descriptors and optional PyTorch SentenceTransformers & UMAP.',
      },
      {
        id: 'rag_connectors',
        module: 'rag',
        label: 'Local RAG & Read-Only ChromaDB / Qdrant Connectors',
        level: 'full',
        reason: 'Direct read-only access to local ChromaDB directories and local/network Qdrant stores.',
      },
      {
        id: 'ml_training',
        module: 'ml',
        label: 'Scikit-Learn Training & Evaluation Import',
        level: 'full',
        reason: 'Full local training (Random Forest, Gradient Boosting, Logistic, Ridge) and JSON import.',
      },
    ];
  }

  // Standalone browser mode
  return [
    {
      id: 'datasets_browser',
      module: 'datasets',
      label: 'CSV, JSON, JSONL, Parquet & Excel Ingestion',
      level: 'limited',
      reason: 'Parsed locally in browser memory & IndexedDB/OPFS (bounded to 50 MB per file).',
      alternative: 'Use XakuGraph Desktop for multi-hundred-MB datasets and disk-backed Polars/Parquet.',
    },
    {
      id: 'vectors_wasm',
      module: 'vectors',
      label: 'High-Dimensional Vector & Matrix Math',
      level: 'full',
      reason: 'Compiled from xakugraph-core to WebAssembly running off-thread in a Web Worker.',
    },
    {
      id: 'embeddings_browser',
      module: 'embeddings',
      label: 'Browser Embeddings & PCA / t-SNE Projections',
      level: 'compatible_model',
      reason: 'Supports Hash-128 (WASM), TF-IDF+SVD, Image Visual Descriptor (96D), PCA, t-SNE, and K-Means.',
      alternative: 'PyTorch SentenceTransformers, CLIP, and UMAP are Desktop-exclusive.',
    },
    {
      id: 'rag_browser',
      module: 'rag',
      label: 'Local RAG Sandbox & Imported Vector Artifacts',
      level: 'imported_artifact',
      reason: 'Supports local browser RAG collections, imported RAG JSON artifacts, and CORS-enabled Qdrant HTTP URLs.',
      alternative: 'Local filesystem ChromaDB directories require XakuGraph Desktop due to browser sandbox policies.',
    },
    {
      id: 'ml_browser',
      module: 'ml',
      label: 'Evaluation Inspection & Lightweight Browser Training',
      level: 'compatible_model',
      reason: 'Full confusion matrix, regression metrics, and JSON evaluation import plus browser Logistic/Ridge/RF training.',
      alternative: 'Full Scikit-Learn Gradient Boosting & large-scale local training run on XakuGraph Desktop.',
    },
  ];
}

export async function detectPlatformCapabilities(
  mode: ExecutionMode,
  extras: {
    wasmLoaded?: boolean;
    rustCoreVersion?: string | null;
    pythonWorkerReady?: boolean;
  } = {}
): Promise<PlatformCapabilities> {
  const probe = await probeBrowserRuntime();
  return {
    mode,
    tauriDesktop: probe.tauriDesktop,
    wasmSupported: probe.wasmSupported,
    wasmLoaded: Boolean(extras.wasmLoaded),
    workersSupported: probe.workersSupported,
    webGpuSupported: probe.webGpuSupported,
    indexedDbSupported: probe.indexedDbSupported,
    opfsSupported: probe.opfsSupported,
    crossOriginIsolated: probe.crossOriginIsolated,
    storageQuotaBytes: probe.storageQuotaBytes,
    storageUsageBytes: probe.storageUsageBytes,
    rustCoreVersion: extras.rustCoreVersion ?? null,
    pythonWorkerReady: Boolean(extras.pythonWorkerReady),
    maxUploadSizeMb: mode === 'browser' ? 50 : 100,
    features: buildFeatureMatrix(mode),
  };
}
