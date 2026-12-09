import { resolveApiBase } from '../../services/desktopBridge';
import {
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

async function httpRequest<T>(
  endpoint: string,
  options?: RequestInit,
  processingOptions?: ProcessingOptions
): Promise<T> {
  const url = `${resolveApiBase()}${endpoint}`;
  const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData;
  const headers: HeadersInit = isFormData
    ? { ...options?.headers }
    : {
        'Content-Type': 'application/json',
        ...options?.headers,
      };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      signal: processingOptions?.signal ?? options?.signal,
    });

    if (!response.ok) {
      let detail = `Request failed with status ${response.status}`;
      try {
        const errorJson = await response.json();
        detail = errorJson.detail || detail;
      } catch {
        // Fallback to status message
      }
      throw new ApiError(response.status, detail);
    }

    return (await response.json()) as T;
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : 'Network error or backend unreachable';
    throw new ApiError(0, message);
  }
}

export class HttpProcessingAdapter implements ProcessingEngine {
  readonly mode = 'http_legacy' as const;
  readonly label = 'Local HTTP Engine (Legacy FastAPI)';

  async getCapabilities(): Promise<PlatformCapabilities> {
    return detectPlatformCapabilities(this.mode, {
      rustCoreVersion: '1.0.0',
      pythonWorkerReady: true,
    });
  }

  async cancelJob(_jobId: string): Promise<boolean> {
    return false;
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

  getHealth(options?: ProcessingOptions): Promise<HealthResponse> {
    return httpRequest<HealthResponse>('/health', undefined, options);
  }

  listDatasets(options?: ProcessingOptions): Promise<DatasetListResponse> {
    return httpRequest<DatasetListResponse>('/datasets', undefined, options);
  }

  getSampleDataset(options?: ProcessingOptions): Promise<DatasetInspectionResponse> {
    return httpRequest<DatasetInspectionResponse>('/datasets/sample', undefined, options);
  }

  getDataset(datasetId: string, options?: ProcessingOptions): Promise<DatasetInspectionResponse> {
    return httpRequest<DatasetInspectionResponse>(
      `/datasets/${encodeURIComponent(datasetId)}`,
      undefined,
      options
    );
  }

  uploadDataset(
    file: File,
    name?: string,
    options?: ProcessingOptions
  ): Promise<DatasetInspectionResponse> {
    const formData = new FormData();
    formData.append('file', file);
    if (name && name.trim().length > 0) {
      formData.append('name', name.trim());
    }
    return httpRequest<DatasetInspectionResponse>(
      '/datasets/upload',
      { method: 'POST', body: formData },
      options
    );
  }

  deleteDataset(datasetId: string, options?: ProcessingOptions): Promise<DatasetDeleteResponse> {
    return httpRequest<DatasetDeleteResponse>(
      `/datasets/${encodeURIComponent(datasetId)}`,
      { method: 'DELETE' },
      options
    );
  }

  queryDatasetRows(
    datasetId: string,
    query: DatasetRowsQuery = {},
    options?: ProcessingOptions
  ): Promise<DatasetRowsResponse> {
    const params = new URLSearchParams();
    if (query.search) params.set('search', query.search);
    if (query.filter_col) params.set('filter_col', query.filter_col);
    if (query.filter_value) params.set('filter_value', query.filter_value);
    if (query.sort_by) params.set('sort_by', query.sort_by);
    if (query.sort_desc !== undefined) params.set('sort_desc', String(query.sort_desc));
    if (query.offset !== undefined) params.set('offset', String(query.offset));
    if (query.limit !== undefined) params.set('limit', String(query.limit));

    const qs = params.toString();
    return httpRequest<DatasetRowsResponse>(
      `/datasets/${encodeURIComponent(datasetId)}/rows${qs ? `?${qs}` : ''}`,
      undefined,
      options
    );
  }

  getDatasetDistributions(
    datasetId: string,
    bins = 15,
    options?: ProcessingOptions
  ): Promise<DatasetDistributionsResponse> {
    return httpRequest<DatasetDistributionsResponse>(
      `/datasets/${encodeURIComponent(datasetId)}/distributions?bins=${bins}`,
      undefined,
      options
    );
  }

  getDatasetQuality(
    datasetId: string,
    options?: ProcessingOptions
  ): Promise<DatasetQualityResponse> {
    return httpRequest<DatasetQualityResponse>(
      `/datasets/${encodeURIComponent(datasetId)}/quality`,
      undefined,
      options
    );
  }

  getDatasetCorrelations(
    datasetId: string,
    method: CorrelationMethod = 'pearson',
    options?: ProcessingOptions
  ): Promise<CorrelationMatrixResponse> {
    return httpRequest<CorrelationMatrixResponse>(
      `/datasets/${encodeURIComponent(datasetId)}/correlations?method=${method}`,
      undefined,
      options
    );
  }

  computeSimilarity(
    payload: VectorSimilarityRequest,
    options?: ProcessingOptions
  ): Promise<VectorSimilarityResponse> {
    return httpRequest<VectorSimilarityResponse>(
      '/vectors/similarity',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  inspectVector(
    payload: VectorInspectRequest,
    options?: ProcessingOptions
  ): Promise<VectorInspectResponse> {
    return httpRequest<VectorInspectResponse>(
      '/vectors/inspect',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  searchVectors(
    payload: VectorSearchRequest,
    options?: ProcessingOptions
  ): Promise<VectorSearchResponse> {
    return httpRequest<VectorSearchResponse>(
      '/vectors/search',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  computeVectorMatrix(
    payload: VectorMatrixRequest,
    options?: ProcessingOptions
  ): Promise<VectorMatrixResponse> {
    return httpRequest<VectorMatrixResponse>(
      '/vectors/matrix',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  listEmbeddingModels(
    modality?: EmbeddingModality,
    options?: ProcessingOptions
  ): Promise<EmbeddingModelInfo[]> {
    return httpRequest<EmbeddingModelInfo[]>(
      `/embeddings/models${modality ? `?modality=${modality}` : ''}`,
      undefined,
      options
    );
  }

  listReducers(options?: ProcessingOptions): Promise<ReducerInfo[]> {
    return httpRequest<ReducerInfo[]>('/embeddings/reducers', undefined, options);
  }

  listEmbeddingSpaces(options?: ProcessingOptions): Promise<EmbeddingSpaceListResponse> {
    return httpRequest<EmbeddingSpaceListResponse>('/embeddings/spaces', undefined, options);
  }

  createTextEmbeddingSpace(
    payload: CreateTextEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    return httpRequest<EmbeddingSpaceSummary>(
      '/embeddings/spaces/text',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  createEmbeddingSpaceFromDataset(
    payload: CreateDatasetEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    return httpRequest<EmbeddingSpaceSummary>(
      '/embeddings/spaces/from-dataset',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  createImageEmbeddingSpace(
    name: string,
    modelId: string,
    files: File[],
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    const formData = new FormData();
    formData.append('name', name);
    formData.append('model_id', modelId);
    for (const file of files) {
      formData.append('files', file);
    }
    return httpRequest<EmbeddingSpaceSummary>(
      '/embeddings/spaces/image',
      { method: 'POST', body: formData },
      options
    );
  }

  deleteEmbeddingSpace(
    spaceId: string,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceDeleteResponse> {
    return httpRequest<EmbeddingSpaceDeleteResponse>(
      `/embeddings/spaces/${encodeURIComponent(spaceId)}`,
      { method: 'DELETE' },
      options
    );
  }

  projectEmbeddingSpace(
    spaceId: string,
    payload: ProjectionRequest,
    options?: ProcessingOptions
  ): Promise<ProjectionResponse> {
    return httpRequest<ProjectionResponse>(
      `/embeddings/spaces/${encodeURIComponent(spaceId)}/project`,
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  inspectEmbeddingPoint(
    spaceId: string,
    pointIndex: number,
    topK = 5,
    options?: ProcessingOptions
  ): Promise<PointInspectionResponse> {
    return httpRequest<PointInspectionResponse>(
      `/embeddings/spaces/${encodeURIComponent(spaceId)}/points/${pointIndex}?top_k=${topK}`,
      undefined,
      options
    );
  }

  listRagConnectors(options?: ProcessingOptions): Promise<VectorDbConnectorInfo[]> {
    return httpRequest<VectorDbConnectorInfo[]>('/rag/connectors', undefined, options);
  }

  listRagCollections(options?: ProcessingOptions): Promise<RagCollectionListResponse> {
    return httpRequest<RagCollectionListResponse>('/rag/collections', undefined, options);
  }

  inspectRagCollection(
    collectionId: string,
    params: { doc_id?: string; search?: string; offset?: number; limit?: number } = {},
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> {
    const sp = new URLSearchParams();
    if (params.doc_id) sp.set('doc_id', params.doc_id);
    if (params.search) sp.set('search', params.search);
    if (params.offset !== undefined) sp.set('offset', String(params.offset));
    if (params.limit !== undefined) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return httpRequest<RagCollectionInspectResponse>(
      `/rag/collections/${encodeURIComponent(collectionId)}${qs ? `?${qs}` : ''}`,
      undefined,
      options
    );
  }

  listExternalRagCollections(
    config: ExternalConnectionConfig,
    options?: ProcessingOptions
  ): Promise<RagCollectionListResponse> {
    return httpRequest<RagCollectionListResponse>(
      '/rag/external/collections',
      { method: 'POST', body: JSON.stringify(config) },
      options
    );
  }

  inspectExternalRagCollection(
    config: ExternalConnectionConfig,
    offset = 0,
    limit = 50,
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> {
    return httpRequest<RagCollectionInspectResponse>(
      `/rag/external/inspect?offset=${offset}&limit=${limit}`,
      { method: 'POST', body: JSON.stringify(config) },
      options
    );
  }

  createRagSandbox(
    payload: CreateRagSandboxRequest,
    options?: ProcessingOptions
  ): Promise<RagCollectionSummary> {
    return httpRequest<RagCollectionSummary>(
      '/rag/sandbox',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  deleteRagSandbox(collectionId: string, options?: ProcessingOptions): Promise<RagDeleteResponse> {
    return httpRequest<RagDeleteResponse>(
      `/rag/sandbox/${encodeURIComponent(collectionId)}`,
      { method: 'DELETE' },
      options
    );
  }

  searchRag(payload: RagSearchRequest, options?: ProcessingOptions): Promise<RagSearchResponse> {
    return httpRequest<RagSearchResponse>(
      '/rag/search',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  compareRag(
    payload: RagCompareRequest,
    options?: ProcessingOptions
  ): Promise<RagCompareResponse> {
    return httpRequest<RagCompareResponse>(
      '/rag/compare',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  listMlRuns(options?: ProcessingOptions): Promise<MlRunListResponse> {
    return httpRequest<MlRunListResponse>('/ml/runs', undefined, options);
  }

  getMlRun(runId: string, options?: ProcessingOptions): Promise<MlRunDetail> {
    return httpRequest<MlRunDetail>(
      `/ml/runs/${encodeURIComponent(runId)}`,
      undefined,
      options
    );
  }

  trainMlModel(payload: MlTrainRequest, options?: ProcessingOptions): Promise<MlRunDetail> {
    return httpRequest<MlRunDetail>(
      '/ml/train',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  importMlRun(payload: MlImportRequest, options?: ProcessingOptions): Promise<MlRunDetail> {
    return httpRequest<MlRunDetail>(
      '/ml/import',
      { method: 'POST', body: JSON.stringify(payload) },
      options
    );
  }

  deleteMlRun(runId: string, options?: ProcessingOptions): Promise<MlDeleteResponse> {
    return httpRequest<MlDeleteResponse>(
      `/ml/runs/${encodeURIComponent(runId)}`,
      { method: 'DELETE' },
      options
    );
  }
}

export const httpProcessingAdapter = new HttpProcessingAdapter();
