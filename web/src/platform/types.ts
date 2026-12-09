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
} from '../types/api';

export type ExecutionMode = 'desktop' | 'browser';

export type FeatureSupportLevel =
  | 'full'
  | 'limited'
  | 'compatible_model'
  | 'imported_artifact'
  | 'desktop_only'
  | 'unavailable';

export interface FeatureCapability {
  id: string;
  module: 'datasets' | 'embeddings' | 'vectors' | 'rag' | 'ml';
  label: string;
  level: FeatureSupportLevel;
  reason: string;
  alternative?: string;
}

export interface StorageStats {
  mode: ExecutionMode;
  backend: 'sqlite_parquet' | 'indexeddb_opfs';
  usageBytes: number | null;
  quotaBytes: number | null;
  datasetCount?: number;
  embeddingSpaceCount?: number;
  ragCollectionCount?: number;
  mlRunCount?: number;
  persistent: boolean;
}

export interface PlatformCapabilities {
  mode: ExecutionMode;
  tauriDesktop: boolean;
  wasmSupported: boolean;
  wasmLoaded: boolean;
  workersSupported: boolean;
  webGpuSupported: boolean;
  indexedDbSupported: boolean;
  opfsSupported: boolean;
  crossOriginIsolated: boolean;
  storageQuotaBytes: number | null;
  storageUsageBytes: number | null;
  rustCoreVersion: string | null;
  pythonWorkerReady: boolean;
  maxUploadSizeMb: number;
  features: FeatureCapability[];
}

export interface JobProgressEvent {
  jobId: string;
  label: string;
  stage: string;
  percent: number | null;
  cancellable: boolean;
}

export interface JobInfo extends JobProgressEvent {
  status: 'running' | 'completed' | 'cancelled' | 'failed';
  startedAt: number;
  error?: string;
}

export interface ProcessingOptions {
  signal?: AbortSignal;
  onProgress?: (event: JobProgressEvent) => void;
  jobLabel?: string;
}

export interface ProjectExportBundle {
  schema: 'xakugraph-project/v1';
  exportedAt: string;
  sourceMode: ExecutionMode;
  datasets: unknown[];
  embeddingSpaces: unknown[];
  ragCollections: unknown[];
  mlRuns: unknown[];
  preferences?: Record<string, string>;
}

export interface RagArtifactImportPayload {
  name: string;
  model_id?: string;
  documents: Array<{
    doc_id?: string;
    title: string;
    source?: string;
    content?: string;
    metadata?: Record<string, unknown>;
  }>;
  chunks: Array<{
    chunk_id: string;
    doc_id: string;
    doc_title?: string;
    chunk_index: number;
    content: string;
    metadata?: Record<string, unknown>;
    vector: number[];
  }>;
}

export interface ProcessingEngine {
  readonly mode: ExecutionMode;
  readonly label: string;

  getCapabilities(): Promise<PlatformCapabilities>;
  getHealth(options?: ProcessingOptions): Promise<HealthResponse>;
  cancelJob(jobId: string): Promise<boolean>;

  // Datasets
  listDatasets(options?: ProcessingOptions): Promise<DatasetListResponse>;
  getSampleDataset(options?: ProcessingOptions): Promise<DatasetInspectionResponse>;
  getDataset(datasetId: string, options?: ProcessingOptions): Promise<DatasetInspectionResponse>;
  uploadDataset(
    file: File,
    name?: string,
    options?: ProcessingOptions
  ): Promise<DatasetInspectionResponse>;
  deleteDataset(datasetId: string, options?: ProcessingOptions): Promise<DatasetDeleteResponse>;
  queryDatasetRows(
    datasetId: string,
    query?: DatasetRowsQuery,
    options?: ProcessingOptions
  ): Promise<DatasetRowsResponse>;
  getDatasetDistributions(
    datasetId: string,
    bins?: number,
    options?: ProcessingOptions
  ): Promise<DatasetDistributionsResponse>;
  getDatasetQuality(
    datasetId: string,
    options?: ProcessingOptions
  ): Promise<DatasetQualityResponse>;
  getDatasetCorrelations(
    datasetId: string,
    method?: CorrelationMethod,
    options?: ProcessingOptions
  ): Promise<CorrelationMatrixResponse>;

  // Vectors
  computeSimilarity(
    payload: VectorSimilarityRequest,
    options?: ProcessingOptions
  ): Promise<VectorSimilarityResponse>;
  inspectVector(
    payload: VectorInspectRequest,
    options?: ProcessingOptions
  ): Promise<VectorInspectResponse>;
  searchVectors(
    payload: VectorSearchRequest,
    options?: ProcessingOptions
  ): Promise<VectorSearchResponse>;
  computeVectorMatrix(
    payload: VectorMatrixRequest,
    options?: ProcessingOptions
  ): Promise<VectorMatrixResponse>;

  // Embeddings
  listEmbeddingModels(
    modality?: EmbeddingModality,
    options?: ProcessingOptions
  ): Promise<EmbeddingModelInfo[]>;
  listReducers(options?: ProcessingOptions): Promise<ReducerInfo[]>;
  listEmbeddingSpaces(options?: ProcessingOptions): Promise<EmbeddingSpaceListResponse>;
  createTextEmbeddingSpace(
    payload: CreateTextEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary>;
  createEmbeddingSpaceFromDataset(
    payload: CreateDatasetEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary>;
  createImageEmbeddingSpace(
    name: string,
    modelId: string,
    files: File[],
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary>;
  deleteEmbeddingSpace(
    spaceId: string,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceDeleteResponse>;
  projectEmbeddingSpace(
    spaceId: string,
    payload: ProjectionRequest,
    options?: ProcessingOptions
  ): Promise<ProjectionResponse>;
  inspectEmbeddingPoint(
    spaceId: string,
    pointIndex: number,
    topK?: number,
    options?: ProcessingOptions
  ): Promise<PointInspectionResponse>;

  // RAG
  listRagConnectors(options?: ProcessingOptions): Promise<VectorDbConnectorInfo[]>;
  listRagCollections(options?: ProcessingOptions): Promise<RagCollectionListResponse>;
  inspectRagCollection(
    collectionId: string,
    params?: { doc_id?: string; search?: string; offset?: number; limit?: number },
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse>;
  listExternalRagCollections(
    config: ExternalConnectionConfig,
    options?: ProcessingOptions
  ): Promise<RagCollectionListResponse>;
  inspectExternalRagCollection(
    config: ExternalConnectionConfig,
    offset?: number,
    limit?: number,
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse>;
  createRagSandbox(
    payload: CreateRagSandboxRequest,
    options?: ProcessingOptions
  ): Promise<RagCollectionSummary>;
  deleteRagSandbox(
    collectionId: string,
    options?: ProcessingOptions
  ): Promise<RagDeleteResponse>;
  searchRag(payload: RagSearchRequest, options?: ProcessingOptions): Promise<RagSearchResponse>;
  compareRag(
    payload: RagCompareRequest,
    options?: ProcessingOptions
  ): Promise<RagCompareResponse>;
  importRagArtifact?(
    artifact: RagArtifactImportPayload,
    options?: ProcessingOptions
  ): Promise<RagCollectionSummary>;

  // Machine Learning
  listMlRuns(options?: ProcessingOptions): Promise<MlRunListResponse>;
  getMlRun(runId: string, options?: ProcessingOptions): Promise<MlRunDetail>;
  trainMlModel(payload: MlTrainRequest, options?: ProcessingOptions): Promise<MlRunDetail>;
  importMlRun(payload: MlImportRequest, options?: ProcessingOptions): Promise<MlRunDetail>;
  deleteMlRun(runId: string, options?: ProcessingOptions): Promise<MlDeleteResponse>;

  // Storage & Portability
  getStorageStats?(): Promise<StorageStats>;
  clearCache?(): Promise<void>;
  exportProjectBundle?(): Promise<ProjectExportBundle>;
  importProjectBundle?(bundle: ProjectExportBundle): Promise<{ imported: number }>;

  // Optional Desktop Extension Packs
  listAddons?(options?: ProcessingOptions): Promise<AddonPackInfo[]>;
  installAddon?(
    packId: AddonPackId,
    options?: ProcessingOptions
  ): Promise<AddonInstallResponse>;
}
