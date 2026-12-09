import { vi } from 'vitest';
import { detectPlatformCapabilities } from '../../src/platform/capabilities';
import { engineManager } from '../../src/platform/engineManager';
import { ExecutionMode, ProcessingEngine } from '../../src/platform/types';

export function createMockEngine(
  overrides: Partial<ProcessingEngine> = {},
  mode: ExecutionMode = 'browser'
): ProcessingEngine {
  const base: ProcessingEngine = {
    mode,
    label: mode === 'desktop' ? 'Native Rust + Persistent Python Worker' : 'Browser WASM Engine',
    getCapabilities: vi.fn(() => detectPlatformCapabilities(mode)),
    getHealth: vi.fn(async () => ({
      status: 'healthy',
      version: '1.0.0',
      environment: 'test',
      timestamp: new Date().toISOString(),
      modules: {},
      system_info: {
        python_version: mode === 'desktop' ? '3.12.10' : 'Browser WASM',
        platform: mode === 'desktop' ? 'Windows' : 'Web',
        debug: true,
      },
    })),
    cancelJob: vi.fn(async () => false),
    listDatasets: vi.fn(async () => ({ datasets: [], total: 0 })),
    getSampleDataset: vi.fn(),
    getDataset: vi.fn(),
    uploadDataset: vi.fn(),
    deleteDataset: vi.fn(async (id) => ({
      id,
      deleted: true,
      message: `Deleted ${id}`,
    })),
    queryDatasetRows: vi.fn(),
    getDatasetDistributions: vi.fn(),
    getDatasetQuality: vi.fn(),
    getDatasetCorrelations: vi.fn(),
    computeSimilarity: vi.fn(),
    inspectVector: vi.fn(),
    searchVectors: vi.fn(),
    computeVectorMatrix: vi.fn(),
    listEmbeddingModels: vi.fn(async () => []),
    listReducers: vi.fn(async () => []),
    listEmbeddingSpaces: vi.fn(async () => ({ spaces: [], total: 0 })),
    createTextEmbeddingSpace: vi.fn(),
    createEmbeddingSpaceFromDataset: vi.fn(),
    createImageEmbeddingSpace: vi.fn(),
    deleteEmbeddingSpace: vi.fn(async (id) => ({
      id,
      deleted: true,
      message: `Deleted ${id}`,
    })),
    projectEmbeddingSpace: vi.fn(),
    inspectEmbeddingPoint: vi.fn(),
    listRagConnectors: vi.fn(async () => []),
    listRagCollections: vi.fn(async () => ({ collections: [], total: 0 })),
    inspectRagCollection: vi.fn(),
    listExternalRagCollections: vi.fn(),
    inspectExternalRagCollection: vi.fn(),
    createRagSandbox: vi.fn(),
    deleteRagSandbox: vi.fn(async (id) => ({
      id,
      deleted: true,
      message: `Deleted ${id}`,
    })),
    searchRag: vi.fn(),
    compareRag: vi.fn(),
    listMlRuns: vi.fn(async () => ({ runs: [], total: 0 })),
    getMlRun: vi.fn(),
    trainMlModel: vi.fn(),
    importMlRun: vi.fn(),
    deleteMlRun: vi.fn(async (run_id) => ({
      deleted: true,
      run_id,
      message: `Deleted ${run_id}`,
    })),
  };

  return { ...base, ...overrides };
}

export function installMockEngine(
  overrides: Partial<ProcessingEngine> = {},
  mode: ExecutionMode = 'browser'
): ProcessingEngine {
  const mock = createMockEngine(overrides, mode);
  engineManager.setEngine(mock);
  return mock;
}
