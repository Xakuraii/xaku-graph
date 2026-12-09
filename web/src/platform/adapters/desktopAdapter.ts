import {
  AddonInstallResponse,
  AddonPackId,
  AddonPackInfo,
  CorrelationMatrixResponse,
  CorrelationMethod,
  CreateDatasetEmbeddingSpaceRequest,
  CreateRagSandboxRequest,
  CreateTextEmbeddingSpaceRequest,
  DatasetDeleteResponse,
  DatasetDistributionsResponse,
  DatasetInspectionResponse,
  DatasetListResponse,
  DatasetQualityResponse,
  DatasetRowsQuery,
  DatasetRowsResponse,
  EmbeddingModality,
  EmbeddingModelInfo,
  EmbeddingSpaceDeleteResponse,
  EmbeddingSpaceListResponse,
  EmbeddingSpaceSummary,
  ExternalConnectionConfig,
  HealthResponse,
  MlDeleteResponse,
  MlImportRequest,
  MlRunDetail,
  MlRunListResponse,
  MlTrainRequest,
  PointInspectionResponse,
  ProjectionRequest,
  ProjectionResponse,
  RagCollectionInspectResponse,
  RagCollectionListResponse,
  RagCollectionSummary,
  RagCompareRequest,
  RagCompareResponse,
  RagDeleteResponse,
  RagSearchRequest,
  RagSearchResponse,
  ReducerInfo,
  VectorDbConnectorInfo,
  VectorInspectRequest,
  VectorInspectResponse,
  VectorMatrixRequest,
  VectorMatrixResponse,
  VectorSearchRequest,
  VectorSearchResponse,
  VectorSimilarityRequest,
  VectorSimilarityResponse,
} from '../../types/api';
import { detectPlatformCapabilities } from '../capabilities';
import { ApiError } from '../errors';
import {
  PlatformCapabilities,
  ProcessingEngine,
  ProcessingOptions,
  StorageStats,
} from '../types';

interface TauriWin extends Window {
  __TAURI_INTERNALS__?: {
    invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  __TAURI__?: {
    core?: {
      invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  };
}

function getInvoke(): (<T>(cmd: string, args?: Record<string, unknown>) => Promise<T>) | null {
  if (typeof window === 'undefined') return null;
  const win = window as TauriWin;
  if (typeof win.__TAURI_INTERNALS__?.invoke === 'function') {
    return win.__TAURI_INTERNALS__.invoke.bind(win.__TAURI_INTERNALS__);
  }
  if (typeof win.__TAURI__?.core?.invoke === 'function') {
    return win.__TAURI__.core.invoke.bind(win.__TAURI__.core);
  }
  return null;
}

function parseWorkerError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const match = /^\[([A-Z_]+)\]\s*(.*)$/.exec(msg);
  if (match) {
    const code = match[1];
    const clean = match[2];
    const status =
      code === 'NOT_FOUND'
        ? 404
        : code === 'FORBIDDEN'
        ? 403
        : code === 'TOO_LARGE'
        ? 413
        : code === 'UNAVAILABLE'
        ? 501
        : code === 'CANCELLED'
        ? 499
        : code === 'BAD_REQUEST'
        ? 400
        : 500;
    return new ApiError(status, clean);
  }
  return new ApiError(500, msg);
}

async function invokeNative<T>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
  const invoke = getInvoke();
  if (!invoke) return undefined;
  return invoke<T>(cmd, args);
}

async function workerCall<T>(
  method: string,
  params: Record<string, unknown> = {},
  options?: ProcessingOptions,
  timeoutMs = 180_000
): Promise<T> {
  const invoke = getInvoke();
  if (!invoke) {
    throw new ApiError(0, 'Tauri desktop IPC is unavailable.');
  }

  const jobId = options?.jobLabel ? `py-${Date.now()}-${Math.random().toString(16).slice(2, 6)}` : undefined;
  const onAbort = () => {
    if (jobId) {
      void invoke('python_worker_cancel', { jobId }).catch(() => false);
    }
  };

  if (options?.signal) {
    if (options.signal.aborted) {
      throw new ApiError(499, 'Operation was cancelled.');
    }
    options.signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const res = await invoke<T>('python_worker_call', {
      method,
      params,
      jobId: jobId ?? null,
      timeoutMs,
    });
    if (res === undefined) {
      throw new ApiError(503, `Desktop Python worker returned no payload for '${method}'.`);
    }
    return res;
  } catch (err) {
    throw parseWorkerError(err);
  } finally {
    options?.signal?.removeEventListener('abort', onAbort);
  }
}

export class DesktopProcessingAdapter implements ProcessingEngine {
  readonly mode = 'desktop' as const;
  readonly label = 'Native Rust + Persistent Python Worker';

  async getCapabilities(): Promise<PlatformCapabilities> {
    const status = await invokeNative<{ running: boolean }>('python_worker_status').catch(
      () => undefined
    );
    return detectPlatformCapabilities('desktop', {
      rustCoreVersion: '1.0.0',
      pythonWorkerReady: Boolean(status?.running),
    });
  }

  async cancelJob(jobId: string): Promise<boolean> {
    const res = await invokeNative<boolean>('python_worker_cancel', { jobId }).catch(() => false);
    return Boolean(res);
  }

  async getStorageStats(): Promise<StorageStats> {
    return {
      mode: this.mode,
      backend: 'sqlite_parquet',
      usageBytes: null,
      quotaBytes: null,
      persistent: true,
    };
  }

  async getHealth(options?: ProcessingOptions): Promise<HealthResponse> {
    return workerCall<HealthResponse>('health', {}, options);
  }

  // Datasets (Persistent Python Worker + Polars)
  listDatasets(options?: ProcessingOptions): Promise<DatasetListResponse> {
    return workerCall('datasets.list', {}, options);
  }

  getSampleDataset(options?: ProcessingOptions): Promise<DatasetInspectionResponse> {
    return workerCall('datasets.sample', {}, options);
  }

  getDataset(datasetId: string, options?: ProcessingOptions): Promise<DatasetInspectionResponse> {
    return workerCall('datasets.get', { dataset_id: datasetId }, options);
  }

  async uploadDataset(
    file: File,
    name?: string,
    options?: ProcessingOptions
  ): Promise<DatasetInspectionResponse> {
    const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
    const stagedPath = await invokeNative<string>('desktop_stage_temp_file', {
      filename: file.name,
      bytes,
    });
    if (!stagedPath) {
      throw new ApiError(500, 'Failed to stage dataset file in Tauri desktop host.');
    }
    return workerCall(
      'datasets.ingest_file',
      {
        file_path: stagedPath,
        filename: file.name,
        name: name?.trim() || null,
        cleanup_staged: true,
      },
      options
    );
  }

  deleteDataset(datasetId: string, options?: ProcessingOptions): Promise<DatasetDeleteResponse> {
    return workerCall('datasets.delete', { dataset_id: datasetId }, options);
  }

  queryDatasetRows(
    datasetId: string,
    query: DatasetRowsQuery = {},
    options?: ProcessingOptions
  ): Promise<DatasetRowsResponse> {
    return workerCall(
      'datasets.query_rows',
      { dataset_id: datasetId, ...query },
      options
    );
  }

  getDatasetDistributions(
    datasetId: string,
    bins = 15,
    options?: ProcessingOptions
  ): Promise<DatasetDistributionsResponse> {
    return workerCall('datasets.distributions', { dataset_id: datasetId, bins }, options);
  }

  getDatasetQuality(
    datasetId: string,
    options?: ProcessingOptions
  ): Promise<DatasetQualityResponse> {
    return workerCall('datasets.quality', { dataset_id: datasetId }, options);
  }

  getDatasetCorrelations(
    datasetId: string,
    method: CorrelationMethod = 'pearson',
    options?: ProcessingOptions
  ): Promise<CorrelationMatrixResponse> {
    return workerCall('datasets.correlations', { dataset_id: datasetId, method }, options);
  }

  // Vectors (Direct Native Rust xakugraph-core + Rayon via Tauri IPC — zero Python startup!)
  async computeSimilarity(
    payload: VectorSimilarityRequest,
    options?: ProcessingOptions
  ): Promise<VectorSimilarityResponse> {
    const native = await invokeNative<VectorSimilarityResponse>('native_vector_similarity_full', {
      vectorA: payload.vector_a,
      vectorB: payload.vector_b,
    });
    if (native !== undefined) return native;
    return workerCall('vectors.similarity', { ...payload }, options);
  }

  async inspectVector(
    payload: VectorInspectRequest,
    options?: ProcessingOptions
  ): Promise<VectorInspectResponse> {
    const native = await invokeNative<VectorInspectResponse>('native_vector_inspect', {
      values: payload.values,
      label: payload.label ?? 'Vector',
    });
    if (native !== undefined) return native;
    return workerCall('vectors.inspect', { ...payload }, options);
  }

  async searchVectors(
    payload: VectorSearchRequest,
    options?: ProcessingOptions
  ): Promise<VectorSearchResponse> {
    if (!payload.space_id && payload.vectors && payload.vectors.length > 0) {
      const native = await invokeNative<VectorSearchResponse>('native_vector_search_inline', {
        queryVector: payload.query_vector,
        vectors: payload.vectors,
        metric: payload.metric ?? 'cosine_similarity',
        topK: payload.top_k ?? 10,
      });
      if (native !== undefined) return native;
    }
    return workerCall('vectors.search', { ...payload }, options);
  }

  async computeVectorMatrix(
    payload: VectorMatrixRequest,
    options?: ProcessingOptions
  ): Promise<VectorMatrixResponse> {
    const native = await invokeNative<VectorMatrixResponse>('native_vector_matrix', {
      vectors: payload.vectors,
      metric: payload.metric ?? 'cosine_similarity',
    });
    if (native !== undefined) return native;
    return workerCall('vectors.matrix', { ...payload }, options);
  }

  // Embeddings
  listEmbeddingModels(
    modality?: EmbeddingModality,
    options?: ProcessingOptions
  ): Promise<EmbeddingModelInfo[]> {
    return workerCall('embeddings.models', { modality: modality ?? null }, options);
  }

  listReducers(options?: ProcessingOptions): Promise<ReducerInfo[]> {
    return workerCall('embeddings.reducers', {}, options);
  }

  listEmbeddingSpaces(options?: ProcessingOptions): Promise<EmbeddingSpaceListResponse> {
    return workerCall('embeddings.spaces', {}, options);
  }

  createTextEmbeddingSpace(
    payload: CreateTextEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    return workerCall('embeddings.create_text', { ...payload }, options, 300_000);
  }

  createEmbeddingSpaceFromDataset(
    payload: CreateDatasetEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    return workerCall('embeddings.create_from_dataset', { ...payload }, options, 300_000);
  }

  async createImageEmbeddingSpace(
    name: string,
    modelId: string,
    files: File[],
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    const stagedFiles: Array<{ filename: string; file_path: string }> = [];
    for (const file of files) {
      const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
      const filePath = await invokeNative<string>('desktop_stage_temp_file', {
        filename: file.name,
        bytes,
      });
      if (!filePath) {
        throw new ApiError(500, `Failed to stage image file '${file.name}' in Tauri desktop host.`);
      }
      stagedFiles.push({ filename: file.name, file_path: filePath });
    }
    return workerCall(
      'embeddings.create_image_files',
      { name, model_id: modelId, files: stagedFiles, cleanup_staged: true },
      options,
      300_000
    );
  }

  deleteEmbeddingSpace(
    spaceId: string,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceDeleteResponse> {
    return workerCall('embeddings.delete', { space_id: spaceId }, options);
  }

  projectEmbeddingSpace(
    spaceId: string,
    payload: ProjectionRequest,
    options?: ProcessingOptions
  ): Promise<ProjectionResponse> {
    return workerCall('embeddings.project', { space_id: spaceId, payload }, options, 300_000);
  }

  inspectEmbeddingPoint(
    spaceId: string,
    pointIndex: number,
    topK = 5,
    options?: ProcessingOptions
  ): Promise<PointInspectionResponse> {
    return workerCall(
      'embeddings.inspect_point',
      { space_id: spaceId, point_index: pointIndex, top_k: topK },
      options
    );
  }

  // RAG
  listRagConnectors(options?: ProcessingOptions): Promise<VectorDbConnectorInfo[]> {
    return workerCall('rag.connectors', {}, options);
  }

  listRagCollections(options?: ProcessingOptions): Promise<RagCollectionListResponse> {
    return workerCall('rag.collections', {}, options);
  }

  inspectRagCollection(
    collectionId: string,
    params: { doc_id?: string; search?: string; offset?: number; limit?: number } = {},
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> {
    return workerCall('rag.inspect', { collection_id: collectionId, ...params }, options);
  }

  listExternalRagCollections(
    config: ExternalConnectionConfig,
    options?: ProcessingOptions
  ): Promise<RagCollectionListResponse> {
    return workerCall('rag.external_collections', { ...config }, options);
  }

  inspectExternalRagCollection(
    config: ExternalConnectionConfig,
    offset = 0,
    limit = 50,
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> {
    return workerCall('rag.external_inspect', { config, offset, limit }, options);
  }

  createRagSandbox(
    payload: CreateRagSandboxRequest,
    options?: ProcessingOptions
  ): Promise<RagCollectionSummary> {
    return workerCall('rag.create_sandbox', { ...payload }, options, 300_000);
  }

  deleteRagSandbox(collectionId: string, options?: ProcessingOptions): Promise<RagDeleteResponse> {
    return workerCall('rag.delete_sandbox', { collection_id: collectionId }, options);
  }

  searchRag(payload: RagSearchRequest, options?: ProcessingOptions): Promise<RagSearchResponse> {
    return workerCall('rag.search', { ...payload }, options);
  }

  compareRag(payload: RagCompareRequest, options?: ProcessingOptions): Promise<RagCompareResponse> {
    return workerCall('rag.compare', { ...payload }, options);
  }

  // ML
  listMlRuns(options?: ProcessingOptions): Promise<MlRunListResponse> {
    return workerCall('ml.runs', {}, options);
  }

  getMlRun(runId: string, options?: ProcessingOptions): Promise<MlRunDetail> {
    return workerCall('ml.get_run', { run_id: runId }, options);
  }

  trainMlModel(payload: MlTrainRequest, options?: ProcessingOptions): Promise<MlRunDetail> {
    return workerCall('ml.train', { ...payload }, options);
  }

  importMlRun(payload: MlImportRequest, options?: ProcessingOptions): Promise<MlRunDetail> {
    return workerCall('ml.import_run', { ...payload }, options);
  }

  deleteMlRun(runId: string, options?: ProcessingOptions): Promise<MlDeleteResponse> {
    return workerCall('ml.delete_run', { run_id: runId }, options);
  }

  listAddons(options?: ProcessingOptions): Promise<AddonPackInfo[]> {
    return workerCall('addons.list', {}, options);
  }

  installAddon(
    packId: AddonPackId,
    options?: ProcessingOptions
  ): Promise<AddonInstallResponse> {
    return workerCall('addons.install', { pack_id: packId }, options, 600_000);
  }
}

export const desktopProcessingAdapter = new DesktopProcessingAdapter();
