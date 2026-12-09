import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserProcessingAdapter } from '../src/platform/adapters/browserAdapter';
import { engineManager } from '../src/platform/engineManager';
import { apiClient } from '../src/services/apiClient';

describe('Standalone BrowserProcessingAdapter (Zero FastAPI)', () => {
  let adapter: BrowserProcessingAdapter;

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('FastAPI backend disabled in browser standalone test'))
    );
    adapter = new BrowserProcessingAdapter();
    engineManager.registerAdapters({ browserAdapter: adapter });
    engineManager.setEngine(adapter);
  });

  afterEach(async () => {
    await adapter.clearCache();
    engineManager.resetEngine();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('activates browser mode automatically when HTTP health check fails', async () => {
    engineManager.resetEngine();
    const resolved = await engineManager.resolveBestEngine();
    expect(resolved.mode).toBe('browser');
    const health = await resolved.getHealth();
    expect(health.status).toBe('healthy');
    expect(health.environment).toBe('browser-standalone');
  });

  it('Module 1 (Datasets): runs sample, CSV/JSON upload, query, distributions, quality, correlations, delete', async () => {
    const list0 = await apiClient.listDatasets();
    expect(list0.datasets.some((d) => d.id === 'sample-iris-dataset')).toBe(true);

    const sample = await apiClient.getSampleDataset();
    expect(sample.summary.row_count).toBe(30);
    expect(sample.columns).toHaveLength(5);

    const csvText = 'name,score,group\nalpha,10,A\nbeta,20,B\ngamma,30,A\ndelta,100,B\n';
    const file = new File([csvText], 'metrics.csv', { type: 'text/csv' });
    const uploaded = await apiClient.uploadDataset(file, 'Browser Metrics');
    expect(uploaded.summary.row_count).toBe(4);

    const rows = await apiClient.queryDatasetRows(uploaded.summary.id, {
      filter_col: 'group',
      filter_value: 'A',
      sort_by: 'score',
      sort_desc: true,
    });
    expect(rows.filtered_rows).toBe(2);
    expect(rows.rows[0].name).toBe('gamma');

    const dist = await apiClient.getDatasetDistributions(uploaded.summary.id, 4);
    expect(dist.distributions.find((d) => d.column === 'score')?.kind).toBe('numeric');

    const qual = await apiClient.getDatasetQuality(uploaded.summary.id);
    expect(qual.completeness_percentage).toBe(100);

    const corr = await apiClient.getDatasetCorrelations('sample-iris-dataset', 'spearman');
    expect(corr.columns).toHaveLength(4);
    expect(corr.matrix[0][0]).toBe(1);

    await expect(apiClient.deleteDataset('sample-iris-dataset')).rejects.toThrow();
    const del = await apiClient.deleteDataset(uploaded.summary.id);
    expect(del.deleted).toBe(true);
  });

  it('Module 2 (Vectors): computes pairwise similarity, inspect, ranking, and pairwise matrix', async () => {
    const sim = await apiClient.computeSimilarity({
      vector_a: [1, 0, 0],
      vector_b: [0, 1, 0],
    });
    expect(sim.cosine_similarity).toBe(0);
    expect(sim.angle_degrees).toBe(90);

    const insp = await apiClient.inspectVector({ label: 'v', values: [3, 4] });
    expect(insp.norm_l2).toBeCloseTo(5, 6);

    const search = await apiClient.searchVectors({
      query_vector: [1, 0],
      vectors: [
        { id: 'a', values: [0, 1] },
        { id: 'b', values: [2, 0] },
      ],
      metric: 'cosine_similarity',
      top_k: 2,
    });
    expect(search.results[0].id).toBe('b');

    const mat = await apiClient.computeVectorMatrix({
      vectors: [
        { id: 'v1', values: [1, 0, 0] },
        { id: 'v2', values: [0, 1, 0] },
        { id: 'v3', values: [0, 0, 1] },
      ],
      metric: 'euclidean_distance',
    });
    expect(mat.coordinates_2d).toHaveLength(3);
    expect(mat.projection_method).toBe('pca_visual_only');
  });

  it('Module 3 (Embeddings): runs sample PCA/t-SNE, point inspection, text space, and dataset space', async () => {
    const models = await apiClient.listEmbeddingModels();
    expect(models.find((m) => m.model_id === 'local-text-hash-128')?.available).toBe(true);
    expect(models.find((m) => m.model_id === 'sentence-transformers/all-MiniLM-L6-v2')?.available).toBe(false);

    const reducers = await apiClient.listReducers();
    expect(reducers.find((r) => r.method === 'pca')?.available).toBe(true);
    expect(reducers.find((r) => r.method === 'umap')?.available).toBe(false);

    const proj = await apiClient.projectEmbeddingSpace('sample-ai-concepts-embeddings', {
      method: 'pca',
      dimensions: 3,
      n_clusters: 3,
      perplexity: 10,
    });
    expect(proj.points).toHaveLength(18);
    expect(proj.clusters.length).toBeGreaterThanOrEqual(1);

    const point = await apiClient.inspectEmbeddingPoint('sample-ai-concepts-embeddings', 0, 3);
    expect(point.neighbors).toHaveLength(3);
    expect(point.similarity_basis).toBe('original_high_dimensional_vectors');

    const created = await apiClient.createTextEmbeddingSpace({
      name: 'Browser Text Space',
      model_id: 'local-text-hash-128',
      items: [
        { text: 'Rust WebAssembly vector engine', label: 'WASM' },
        { text: 'Polars columnar data processing', label: 'Polars' },
        { text: 'Cosine similarity nearest neighbor', label: 'Cosine' },
      ],
    });
    expect(created.item_count).toBe(3);

    const projTsne = await apiClient.projectEmbeddingSpace(created.id, {
      method: 'tsne',
      dimensions: 2,
      n_clusters: 2,
      perplexity: 2,
    });
    expect(projTsne.points).toHaveLength(3);
  });

  it('Module 4 (RAG): runs local sample, sandbox creation, search, comparison, and artifact import', async () => {
    const connectors = await apiClient.listRagConnectors();
    expect(connectors.find((c) => c.connector_type === 'local_rag')?.available).toBe(true);
    expect(connectors.find((c) => c.connector_type === 'chromadb')?.available).toBe(false);

    const inspected = await apiClient.inspectRagCollection('sample-xakugraph-rag-docs');
    expect(inspected.documents).toHaveLength(5);
    expect(inspected.total_chunks).toBeGreaterThan(5);

    const sandbox = await apiClient.createRagSandbox({
      name: 'Browser Sandbox',
      chunk_size: 120,
      chunk_overlap: 20,
      model_id: 'local-text-hash-128',
      documents: [
        {
          title: 'Local Vector Doc',
          content: 'XakuGraph computes exact cosine similarity using original high-dimensional vectors.',
        },
        {
          title: 'Browser Storage Doc',
          content: 'IndexedDB and OPFS store browser datasets and RAG collections locally without uploads.',
        },
      ],
    });
    expect(sandbox.chunk_count).toBeGreaterThanOrEqual(2);

    const cmp = await apiClient.compareRag({
      query: 'cosine similarity high dimensional vectors',
      strategy_a: {
        label: 'Cosine',
        collection_id: sandbox.id,
        metric: 'cosine_similarity',
        top_k: 2,
      },
      strategy_b: {
        label: 'Euclidean',
        collection_id: sandbox.id,
        metric: 'euclidean_distance',
        top_k: 2,
      },
    });
    expect(cmp.jaccard_overlap).toBeGreaterThan(0);

    const imported = await apiClient.importRagArtifact({
      name: 'Exported RAG Snapshot',
      documents: [{ doc_id: 'd1', title: 'Exported Doc' }],
      chunks: [
        {
          chunk_id: 'c1',
          doc_id: 'd1',
          chunk_index: 0,
          content: 'Imported chunk text',
          vector: [1, 0, 0, 0],
        },
      ],
    });
    expect(imported.dimension).toBe(4);
  });

  it('Module 5 (ML): runs sample runs, JSON evaluation import, browser training, and project bundle portability', async () => {
    const runs = await apiClient.listMlRuns();
    expect(runs.total).toBeGreaterThanOrEqual(2);

    const imported = await apiClient.importMlRun({
      name: 'Imported Classifier Eval',
      task_type: 'classification',
      algorithm: 'xgboost',
      target_column: 'label',
      predictions: [
        { actual: 'cat', predicted: 'cat', confidence: 0.9 },
        { actual: 'cat', predicted: 'dog', confidence: 0.6 },
        { actual: 'dog', predicted: 'dog', confidence: 0.95 },
        { actual: 'dog', predicted: 'dog', confidence: 0.88 },
      ],
    });
    expect(imported.classification?.accuracy).toBeCloseTo(0.75, 5);
    expect(imported.classification?.confusion_matrix.labels).toEqual(['cat', 'dog']);

    const trained = await apiClient.trainMlModel({
      name: 'Browser Iris Logistic',
      dataset_id: 'sample-iris-dataset',
      task_type: 'classification',
      target_column: 'species',
      feature_columns: ['sepal_length', 'sepal_width', 'petal_length', 'petal_width'],
      algorithm: 'logistic_regression',
      test_size: 0.3,
      n_steps: 4,
    });
    expect(trained.training_history).toHaveLength(4);
    expect(trained.classification?.accuracy).toBeGreaterThan(0.4);

    await expect(
      apiClient.trainMlModel({
        name: 'Blocked Web GBDT',
        dataset_id: 'sample-iris-dataset',
        task_type: 'classification',
        target_column: 'species',
        feature_columns: ['sepal_length', 'sepal_width', 'petal_length', 'petal_width'],
        algorithm: 'gradient_boosting',
        test_size: 0.3,
        n_steps: 4,
      })
    ).rejects.toThrow(/Gradient Boosting.*Desktop/i);

    await expect(
      apiClient.trainMlModel({
        name: 'Too Many Browser Steps',
        dataset_id: 'sample-iris-dataset',
        task_type: 'classification',
        target_column: 'species',
        feature_columns: ['sepal_length', 'sepal_width'],
        algorithm: 'logistic_regression',
        test_size: 0.3,
        n_steps: 20,
      })
    ).rejects.toThrow(/limited to 10 steps/i);

    // Cross-platform project bundle export/import
    const bundle = await adapter.exportProjectBundle();
    expect(bundle.schema).toBe('xakugraph-project/v1');
    await adapter.clearCache();
    const restored = await adapter.importProjectBundle(bundle);
    expect(restored.imported).toBeGreaterThanOrEqual(2);
  });
});
