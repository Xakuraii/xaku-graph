import { engineManager } from '../platform/engineManager';
import { ApiError } from '../platform/errors';
import {
  ProcessingOptions,
  RagArtifactImportPayload,
} from '../platform/types';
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

export { ApiError };

export const apiClient = {
  getEngineMode: () => engineManager.getEngine().mode,
  getCapabilities: () => engineManager.getCapabilities(),
  cancelJob: (jobId: string) => engineManager.cancelJob(jobId),

  getHealth: (options?: ProcessingOptions): Promise<HealthResponse> =>
    engineManager.getEngine().getHealth(options),

  listDatasets: (options?: ProcessingOptions): Promise<DatasetListResponse> =>
    engineManager.getEngine().listDatasets(options),
  getSampleDataset: (options?: ProcessingOptions): Promise<DatasetInspectionResponse> =>
    engineManager.getEngine().getSampleDataset(options),
  getDataset: (datasetId: string, options?: ProcessingOptions): Promise<DatasetInspectionResponse> =>
    engineManager.getEngine().getDataset(datasetId, options),

  uploadDataset: (
    file: File,
    name?: string,
    options?: ProcessingOptions
  ): Promise<DatasetInspectionResponse> =>
    engineManager.runTracked(
      `Ingesting ${file.name}`,
      (opts) => engineManager.getEngine().uploadDataset(file, name, opts),
      options
    ),

  deleteDataset: (datasetId: string, options?: ProcessingOptions): Promise<DatasetDeleteResponse> =>
    engineManager.getEngine().deleteDataset(datasetId, options),

  queryDatasetRows: (
    datasetId: string,
    query: DatasetRowsQuery = {},
    options?: ProcessingOptions
  ): Promise<DatasetRowsResponse> =>
    engineManager.getEngine().queryDatasetRows(datasetId, query, options),

  getDatasetDistributions: (
    datasetId: string,
    bins = 15,
    options?: ProcessingOptions
  ): Promise<DatasetDistributionsResponse> =>
    engineManager.getEngine().getDatasetDistributions(datasetId, bins, options),

  getDatasetQuality: (
    datasetId: string,
    options?: ProcessingOptions
  ): Promise<DatasetQualityResponse> =>
    engineManager.getEngine().getDatasetQuality(datasetId, options),

  getDatasetCorrelations: (
    datasetId: string,
    method: CorrelationMethod = 'pearson',
    options?: ProcessingOptions
  ): Promise<CorrelationMatrixResponse> =>
    engineManager.getEngine().getDatasetCorrelations(datasetId, method, options),

  computeSimilarity: (
    payload: VectorSimilarityRequest,
    options?: ProcessingOptions
  ): Promise<VectorSimilarityResponse> =>
    engineManager.getEngine().computeSimilarity(payload, options),

  inspectVector: (
    payload: VectorInspectRequest,
    options?: ProcessingOptions
  ): Promise<VectorInspectResponse> =>
    engineManager.getEngine().inspectVector(payload, options),

  searchVectors: (
    payload: VectorSearchRequest,
    options?: ProcessingOptions
  ): Promise<VectorSearchResponse> =>
    engineManager.getEngine().searchVectors(payload, options),

  computeVectorMatrix: (
    payload: VectorMatrixRequest,
    options?: ProcessingOptions
  ): Promise<VectorMatrixResponse> =>
    engineManager.getEngine().computeVectorMatrix(payload, options),

  listEmbeddingModels: (
    modality?: EmbeddingModality,
    options?: ProcessingOptions
  ): Promise<EmbeddingModelInfo[]> =>
    engineManager.getEngine().listEmbeddingModels(modality, options),

  listReducers: (options?: ProcessingOptions): Promise<ReducerInfo[]> =>
    engineManager.getEngine().listReducers(options),

  listEmbeddingSpaces: (options?: ProcessingOptions): Promise<EmbeddingSpaceListResponse> =>
    engineManager.getEngine().listEmbeddingSpaces(options),

  createTextEmbeddingSpace: (
    payload: CreateTextEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> =>
    engineManager.runTracked(
      `Generating text embeddings (${payload.model_id})`,
      (opts) => engineManager.getEngine().createTextEmbeddingSpace(payload, opts),
      options
    ),

  createEmbeddingSpaceFromDataset: (
    payload: CreateDatasetEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> =>
    engineManager.runTracked(
      `Embedding dataset column ${payload.text_column}`,
      (opts) => engineManager.getEngine().createEmbeddingSpaceFromDataset(payload, opts),
      options
    ),

  createImageEmbeddingSpace: (
    name: string,
    modelId: string,
    files: File[],
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> =>
    engineManager.runTracked(
      `Generating image embeddings (${files.length} files)`,
      (opts) => engineManager.getEngine().createImageEmbeddingSpace(name, modelId, files, opts),
      options
    ),

  deleteEmbeddingSpace: (
    spaceId: string,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceDeleteResponse> =>
    engineManager.getEngine().deleteEmbeddingSpace(spaceId, options),

  projectEmbeddingSpace: (
    spaceId: string,
    payload: ProjectionRequest,
    options?: ProcessingOptions
  ): Promise<ProjectionResponse> =>
    engineManager.runTracked(
      `Projecting embeddings (${payload.method.toUpperCase()} ${payload.dimensions}D)`,
      (opts) => engineManager.getEngine().projectEmbeddingSpace(spaceId, payload, opts),
      options
    ),

  inspectEmbeddingPoint: (
    spaceId: string,
    pointIndex: number,
    topK = 5,
    options?: ProcessingOptions
  ): Promise<PointInspectionResponse> =>
    engineManager.getEngine().inspectEmbeddingPoint(spaceId, pointIndex, topK, options),

  listRagConnectors: (options?: ProcessingOptions): Promise<VectorDbConnectorInfo[]> =>
    engineManager.getEngine().listRagConnectors(options),

  listRagCollections: (options?: ProcessingOptions): Promise<RagCollectionListResponse> =>
    engineManager.getEngine().listRagCollections(options),

  inspectRagCollection: (
    collectionId: string,
    params: { doc_id?: string; search?: string; offset?: number; limit?: number } = {},
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> =>
    engineManager.getEngine().inspectRagCollection(collectionId, params, options),

  listExternalRagCollections: (
    config: ExternalConnectionConfig,
    options?: ProcessingOptions
  ): Promise<RagCollectionListResponse> =>
    engineManager.getEngine().listExternalRagCollections(config, options),

  inspectExternalRagCollection: (
    config: ExternalConnectionConfig,
    offset = 0,
    limit = 50,
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> =>
    engineManager.getEngine().inspectExternalRagCollection(config, offset, limit, options),

  createRagSandbox: (
    payload: CreateRagSandboxRequest,
    options?: ProcessingOptions
  ): Promise<RagCollectionSummary> =>
    engineManager.runTracked(
      `Indexing RAG sandbox (${payload.name})`,
      (opts) => engineManager.getEngine().createRagSandbox(payload, opts),
      options
    ),

  deleteRagSandbox: (
    collectionId: string,
    options?: ProcessingOptions
  ): Promise<RagDeleteResponse> =>
    engineManager.getEngine().deleteRagSandbox(collectionId, options),

  searchRag: (payload: RagSearchRequest, options?: ProcessingOptions): Promise<RagSearchResponse> =>
    engineManager.getEngine().searchRag(payload, options),

  compareRag: (
    payload: RagCompareRequest,
    options?: ProcessingOptions
  ): Promise<RagCompareResponse> =>
    engineManager.getEngine().compareRag(payload, options),

  importRagArtifact: async (
    artifact: RagArtifactImportPayload,
    options?: ProcessingOptions
  ): Promise<RagCollectionSummary> => {
    const engine = engineManager.getEngine();
    if (!engine.importRagArtifact) {
      throw new ApiError(501, 'RAG artifact import is not supported by the active engine.');
    }
    return engine.importRagArtifact(artifact, options);
  },

  listMlRuns: (options?: ProcessingOptions): Promise<MlRunListResponse> =>
    engineManager.getEngine().listMlRuns(options),

  getMlRun: (runId: string, options?: ProcessingOptions): Promise<MlRunDetail> =>
    engineManager.getEngine().getMlRun(runId, options),

  trainMlModel: (payload: MlTrainRequest, options?: ProcessingOptions): Promise<MlRunDetail> =>
    engineManager.runTracked(
      `Training ${payload.algorithm} (${payload.task_type})`,
      (opts) => engineManager.getEngine().trainMlModel(payload, opts),
      options
    ),

  importMlRun: (payload: MlImportRequest, options?: ProcessingOptions): Promise<MlRunDetail> =>
    engineManager.getEngine().importMlRun(payload, options),

  deleteMlRun: (runId: string, options?: ProcessingOptions): Promise<MlDeleteResponse> =>
    engineManager.getEngine().deleteMlRun(runId, options),

  listAddons: async (options?: ProcessingOptions): Promise<AddonPackInfo[]> => {
    const engine = engineManager.getEngine();
    if (!engine.listAddons) return [];
    return engine.listAddons(options);
  },

  installAddon: async (
    packId: AddonPackId,
    options?: ProcessingOptions
  ): Promise<AddonInstallResponse> => {
    const engine = engineManager.getEngine();
    if (!engine.installAddon) {
      throw new ApiError(501, 'Optional Desktop add-ons cannot be installed on this platform.');
    }
    return engineManager.runTracked(
      `Installing optional pack (${packId})`,
      (opts) => engine.installAddon!(packId, opts),
      options
    );
  },
};
