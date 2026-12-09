import {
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
  VectorCoordinate2D,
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
import { computeClient } from '../../workers/computeClient';
import { detectPlatformCapabilities } from '../capabilities';
import { browserStorage } from '../storage/browserStorage';
import {
  PlatformCapabilities,
  ProcessingEngine,
  ProcessingOptions,
  ProjectExportBundle,
  RagArtifactImportPayload,
  StorageStats,
} from '../types';
import { browserDatasetEngine } from '../browser/datasetEngine';
import { browserEmbeddingEngine, loadBrowserEmbeddingSpace } from '../browser/embeddingEngine';
import { browserMlEngine } from '../browser/mlEngine';
import { browserRagEngine } from '../browser/ragEngine';

export class BrowserProcessingAdapter implements ProcessingEngine {
  readonly mode = 'browser' as const;
  readonly label = 'Browser WASM Processing Engine';

  async getCapabilities(): Promise<PlatformCapabilities> {
    return detectPlatformCapabilities('browser', {
      wasmLoaded: computeClient.wasmLoaded,
      rustCoreVersion: '1.0.0',
      pythonWorkerReady: false,
    });
  }

  async cancelJob(_jobId: string): Promise<boolean> {
    // Cooperative cancellation is handled via the AbortSignal aborted by engineManager.
    return false;
  }

  async getHealth(): Promise<HealthResponse> {
    await computeClient.getVersion().catch(() => null);
    return {
      status: 'healthy',
      version: '1.0.0',
      environment: 'browser-standalone',
      timestamp: new Date().toISOString(),
      modules: {
        datasets: {
          name: 'Dataset Visualization',
          phase: 2,
          status: 'completed',
          description: 'Browser CSV/JSON/JSONL/Parquet/XLSX ingestion, WASM profiling & correlations',
        },
        embeddings: {
          name: 'Embedding Visualization',
          phase: 3,
          status: 'completed',
          description: 'WASM Hash-128 & TF-IDF/Image96 encoders, PCA/t-SNE 2D/3D, and K-Means',
        },
        vectors: {
          name: 'Vector & Similarity Explorer',
          phase: 4,
          status: 'completed',
          description: 'xakugraph-wasm high-dimensional similarity, neighbor ranking, and matrix',
        },
        rag: {
          name: 'RAG Visualization',
          phase: 5,
          status: 'completed',
          description: 'Browser RAG sandbox, imported artifacts, and CORS-enabled Qdrant inspection',
        },
        machine_learning: {
          name: 'ML Visualization',
          phase: 6,
          status: 'completed',
          description: 'Evaluation import metrics, confusion matrices, and browser-side SGD/RF training',
        },
      },
      system_info: {
        python_version: 'WASM/Browser',
        platform: typeof navigator !== 'undefined' ? navigator.platform || 'Browser' : 'Browser',
        debug: false,
      },
    };
  }

  // Datasets
  listDatasets(): Promise<DatasetListResponse> {
    return browserDatasetEngine.listDatasets();
  }

  getSampleDataset(options?: ProcessingOptions): Promise<DatasetInspectionResponse> {
    return browserDatasetEngine.getSampleDataset(options?.signal);
  }

  getDataset(datasetId: string, options?: ProcessingOptions): Promise<DatasetInspectionResponse> {
    return browserDatasetEngine.getDataset(datasetId, options?.signal);
  }

  uploadDataset(
    file: File,
    name?: string,
    options?: ProcessingOptions
  ): Promise<DatasetInspectionResponse> {
    return browserDatasetEngine.uploadDataset(file, name, options?.signal);
  }

  deleteDataset(datasetId: string): Promise<DatasetDeleteResponse> {
    return browserDatasetEngine.deleteDataset(datasetId);
  }

  queryDatasetRows(datasetId: string, query?: DatasetRowsQuery): Promise<DatasetRowsResponse> {
    return browserDatasetEngine.queryDatasetRows(datasetId, query);
  }

  getDatasetDistributions(
    datasetId: string,
    bins = 15,
    options?: ProcessingOptions
  ): Promise<DatasetDistributionsResponse> {
    return browserDatasetEngine.getDatasetDistributions(datasetId, bins, options?.signal);
  }

  getDatasetQuality(
    datasetId: string,
    options?: ProcessingOptions
  ): Promise<DatasetQualityResponse> {
    return browserDatasetEngine.getDatasetQuality(datasetId, options?.signal);
  }

  getDatasetCorrelations(
    datasetId: string,
    method: CorrelationMethod = 'pearson',
    options?: ProcessingOptions
  ): Promise<CorrelationMatrixResponse> {
    return browserDatasetEngine.getDatasetCorrelations(datasetId, method, options?.signal);
  }

  // Vectors
  computeSimilarity(
    payload: VectorSimilarityRequest,
    options?: ProcessingOptions
  ): Promise<VectorSimilarityResponse> {
    return computeClient.computeSimilarity(payload.vector_a, payload.vector_b, options?.signal);
  }

  inspectVector(
    payload: VectorInspectRequest,
    options?: ProcessingOptions
  ): Promise<VectorInspectResponse> {
    return computeClient.inspectVector(
      payload.values,
      payload.label ?? 'Vector',
      options?.signal
    );
  }

  async searchVectors(
    payload: VectorSearchRequest,
    options?: ProcessingOptions
  ): Promise<VectorSearchResponse> {
    const metric = payload.metric ?? 'cosine_similarity';
    const topK = payload.top_k ?? 10;
    const dim = payload.query_vector.length;

    let ids: string[] = [];
    let labels: string[] = [];
    let flatMat: Float64Array;

    if (payload.space_id) {
      const space = await loadBrowserEmbeddingSpace(payload.space_id, options?.signal);
      if (space.dimensions !== dim) {
        throw new Error(
          `Dimension mismatch: expected ${dim}, embedding space uses ${space.dimensions}`
        );
      }
      ids = space.items.map((item) => String(item.index));
      labels = space.items.map((item) => item.label);
      flatMat = Float64Array.from(space.vectors);
    } else if (payload.vectors && payload.vectors.length > 0) {
      for (const v of payload.vectors) {
        if (v.values.length !== dim) {
          throw new Error(
            `Dimension mismatch for '${v.label || v.id}': expected ${dim}, found ${v.values.length}`
          );
        }
      }
      ids = payload.vectors.map((v) => v.id);
      labels = payload.vectors.map((v) => v.label || v.id);
      flatMat = new Float64Array(payload.vectors.length * dim);
      payload.vectors.forEach((v, idx) => flatMat.set(v.values, idx * dim));
    } else {
      throw new Error('Provide either candidate vectors or a valid embedding space_id.');
    }

    const ranked = await computeClient.searchNeighborsFlat(
      payload.query_vector,
      flatMat,
      dim,
      metric,
      topK,
      options?.signal
    );

    return {
      metric,
      query_dimension: dim,
      total_candidates: ids.length,
      results: ranked.map((r) => ({
        rank: r.rank,
        id: ids[r.index],
        label: labels[r.index],
        score: r.score,
        cosine_similarity: r.cosine_similarity,
        euclidean_distance: r.euclidean_distance,
        dot_product: r.dot_product,
        manhattan_distance: r.manhattan_distance,
      })),
      similarity_basis: 'original_high_dimensional_vectors',
    };
  }

  async computeVectorMatrix(
    payload: VectorMatrixRequest,
    options?: ProcessingOptions
  ): Promise<VectorMatrixResponse> {
    if (!payload.vectors || payload.vectors.length < 2) {
      throw new Error('Vector space matrix requires at least 2 candidate vectors.');
    }
    const metric = payload.metric ?? 'cosine_similarity';
    const n = payload.vectors.length;
    const dim = payload.vectors[0].values.length;
    for (const v of payload.vectors) {
      if (v.values.length !== dim) {
        throw new Error(
          `Vector '${v.id}' dimension (${v.values.length}) does not match expected (${dim})`
        );
      }
    }

    const flat = new Float64Array(n * dim);
    payload.vectors.forEach((v, idx) => flat.set(v.values, idx * dim));

    const pwFlat = await computeClient.pairwiseMatrixFlat(flat, n, dim, metric, options?.signal);
    const matrix: number[][] = [];
    for (let i = 0; i < n; i++) {
      matrix.push(Array.from(pwFlat.subarray(i * n, (i + 1) * n)));
    }

    let projMethod = 'pca_visual_only';
    const coords2d: VectorCoordinate2D[] = [];
    if (dim === 1) {
      projMethod = 'direct_1d';
      for (let i = 0; i < n; i++) {
        coords2d.push({
          id: payload.vectors[i].id,
          label: payload.vectors[i].label || payload.vectors[i].id,
          x: Math.round(flat[i] * 100000) / 100000,
          y: 0,
          norm_l2: Math.round(Math.abs(flat[i]) * 100000) / 100000,
        });
      }
    } else if (dim === 2) {
      projMethod = 'direct_2d';
      for (let i = 0; i < n; i++) {
        const x = flat[i * 2];
        const y = flat[i * 2 + 1];
        coords2d.push({
          id: payload.vectors[i].id,
          label: payload.vectors[i].label || payload.vectors[i].id,
          x: Math.round(x * 100000) / 100000,
          y: Math.round(y * 100000) / 100000,
          norm_l2: Math.round(Math.hypot(x, y) * 100000) / 100000,
        });
      }
    } else {
      const pca = await computeClient.pcaProject(flat, n, dim, 2, options?.signal);
      for (let i = 0; i < n; i++) {
        let sq = 0;
        for (let d = 0; d < dim; d++) sq += flat[i * dim + d] ** 2;
        coords2d.push({
          id: payload.vectors[i].id,
          label: payload.vectors[i].label || payload.vectors[i].id,
          x: Math.round((pca.coordinates[i * 2] ?? 0) * 100000) / 100000,
          y: Math.round((pca.coordinates[i * 2 + 1] ?? 0) * 100000) / 100000,
          norm_l2: Math.round(Math.sqrt(sq) * 100000) / 100000,
        });
      }
    }

    return {
      metric,
      original_dimension: dim,
      labels: payload.vectors.map((v) => v.label || v.id),
      matrix,
      coordinates_2d: coords2d,
      projection_method: projMethod,
      similarity_basis: 'original_high_dimensional_vectors',
    };
  }

  // Embeddings
  async listEmbeddingModels(modality?: EmbeddingModality): Promise<EmbeddingModelInfo[]> {
    return browserEmbeddingEngine.listModels(modality);
  }

  async listReducers(): Promise<ReducerInfo[]> {
    return browserEmbeddingEngine.listReducers();
  }

  listEmbeddingSpaces(options?: ProcessingOptions): Promise<EmbeddingSpaceListResponse> {
    return browserEmbeddingEngine.listSpaces(options?.signal);
  }

  createTextEmbeddingSpace(
    payload: CreateTextEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    return browserEmbeddingEngine.createTextSpace(payload, options?.signal);
  }

  createEmbeddingSpaceFromDataset(
    payload: CreateDatasetEmbeddingSpaceRequest,
    options?: ProcessingOptions
  ): Promise<EmbeddingSpaceSummary> {
    return browserEmbeddingEngine.createSpaceFromDataset(payload, options?.signal);
  }

  createImageEmbeddingSpace(
    name: string,
    modelId: string,
    files: File[]
  ): Promise<EmbeddingSpaceSummary> {
    return browserEmbeddingEngine.createImageSpace(name, modelId, files);
  }

  deleteEmbeddingSpace(spaceId: string): Promise<EmbeddingSpaceDeleteResponse> {
    return browserEmbeddingEngine.deleteSpace(spaceId);
  }

  projectEmbeddingSpace(
    spaceId: string,
    payload: ProjectionRequest,
    options?: ProcessingOptions
  ): Promise<ProjectionResponse> {
    return browserEmbeddingEngine.projectSpace(spaceId, payload, options?.signal);
  }

  inspectEmbeddingPoint(
    spaceId: string,
    pointIndex: number,
    topK = 5,
    options?: ProcessingOptions
  ): Promise<PointInspectionResponse> {
    return browserEmbeddingEngine.inspectPoint(spaceId, pointIndex, topK, options?.signal);
  }

  // RAG
  async listRagConnectors(): Promise<VectorDbConnectorInfo[]> {
    return browserRagEngine.listConnectors();
  }

  listRagCollections(options?: ProcessingOptions): Promise<RagCollectionListResponse> {
    return browserRagEngine.listCollections(options?.signal);
  }

  inspectRagCollection(
    collectionId: string,
    params?: { doc_id?: string; search?: string; offset?: number; limit?: number },
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> {
    return browserRagEngine.inspectCollection(collectionId, params, options?.signal);
  }

  listExternalRagCollections(
    config: ExternalConnectionConfig,
    options?: ProcessingOptions
  ): Promise<RagCollectionListResponse> {
    return browserRagEngine.listExternalCollections(config, options?.signal);
  }

  inspectExternalRagCollection(
    config: ExternalConnectionConfig,
    offset = 0,
    limit = 50,
    options?: ProcessingOptions
  ): Promise<RagCollectionInspectResponse> {
    return browserRagEngine.inspectExternalCollection(config, offset, limit, options?.signal);
  }

  createRagSandbox(
    payload: CreateRagSandboxRequest,
    options?: ProcessingOptions
  ): Promise<RagCollectionSummary> {
    return browserRagEngine.createSandbox(payload, options?.signal);
  }

  deleteRagSandbox(collectionId: string): Promise<RagDeleteResponse> {
    return browserRagEngine.deleteSandbox(collectionId);
  }

  searchRag(payload: RagSearchRequest, options?: ProcessingOptions): Promise<RagSearchResponse> {
    return browserRagEngine.search(payload, options?.signal);
  }

  compareRag(payload: RagCompareRequest, options?: ProcessingOptions): Promise<RagCompareResponse> {
    return browserRagEngine.compare(payload, options?.signal);
  }

  importRagArtifact(artifact: RagArtifactImportPayload): Promise<RagCollectionSummary> {
    return browserRagEngine.importRagArtifact(artifact);
  }

  // Machine Learning
  listMlRuns(): Promise<MlRunListResponse> {
    return browserMlEngine.listRuns();
  }

  getMlRun(runId: string): Promise<MlRunDetail> {
    return browserMlEngine.getRun(runId);
  }

  trainMlModel(payload: MlTrainRequest): Promise<MlRunDetail> {
    return browserMlEngine.trainModel(payload);
  }

  importMlRun(payload: MlImportRequest): Promise<MlRunDetail> {
    return browserMlEngine.importRun(payload);
  }

  deleteMlRun(runId: string): Promise<MlDeleteResponse> {
    return browserMlEngine.deleteRun(runId);
  }

  // Storage & Portability
  getStorageStats(): Promise<StorageStats> {
    return browserStorage.getStats(this.mode);
  }

  clearCache(): Promise<void> {
    return browserStorage.clearAllUserData();
  }

  exportProjectBundle(): Promise<ProjectExportBundle> {
    return browserStorage.exportProjectBundle(this.mode);
  }

  importProjectBundle(bundle: ProjectExportBundle): Promise<{ imported: number }> {
    return browserStorage.importProjectBundle(bundle);
  }

  async listAddons(): Promise<AddonPackInfo[]> {
    return [];
  }
}

export const browserProcessingAdapter = new BrowserProcessingAdapter();
