import {
  ClusterSummary,
  CreateDatasetEmbeddingSpaceRequest,
  CreateTextEmbeddingSpaceRequest,
  EmbeddingModality,
  EmbeddingModelInfo,
  EmbeddingSpaceDeleteResponse,
  EmbeddingSpaceListResponse,
  EmbeddingSpaceSummary,
  NearestNeighborItem,
  PointInspectionResponse,
  ProjectedPoint,
  ProjectionRequest,
  ProjectionResponse,
  ReducerInfo,
} from '../../types/api';
import { computeClient } from '../../workers/computeClient';
import { browserStorage } from '../storage/browserStorage';
import { loadBrowserDataset } from './datasetEngine';
import { SAMPLE_AI_CONCEPTS, SAMPLE_EMBEDDING_SPACE_ID } from './sampleFixtures';

export interface StoredEmbeddingItem {
  index: number;
  label: string;
  content: string;
  snippet: string;
  metadata: Record<string, unknown>;
}

export interface StoredEmbeddingSpace {
  id: string;
  name: string;
  modality: EmbeddingModality;
  model_id: string;
  dimensions: number;
  item_count: number;
  metadata_keys: string[];
  source_dataset_id: string | null;
  is_sample: boolean;
  created_at: string;
  items: StoredEmbeddingItem[];
  vectors: number[]; // flat row-major float array (for IndexedDB portability)
}

function makeSnippet(text: string, maxLen = 120): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

export function computeTfidf64Vectors(texts: string[]): Float32Array {
  const DIM = 64;
  const n = texts.length;
  const out = new Float32Array(n * DIM);
  if (n === 0) return out;

  const docsTokens = texts.map((t) =>
    t
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2)
  );

  const df = new Map<string, number>();
  for (const tokens of docsTokens) {
    const uniq = new Set(tokens);
    for (const tok of uniq) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
  }

  const vocab = Array.from(df.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, DIM)
    .map(([tok]) => tok);
  const tokToCol = new Map(vocab.map((tok, idx) => [tok, idx]));

  for (let r = 0; r < n; r++) {
    const tokens = docsTokens[r];
    const tf = new Map<number, number>();
    for (const tok of tokens) {
      const col = tokToCol.get(tok);
      if (col !== undefined) tf.set(col, (tf.get(col) ?? 0) + 1);
    }
    const base = r * DIM;
    let normSq = 0;
    for (const [col, count] of tf.entries()) {
      const idf = Math.log((1 + n) / (1 + (df.get(vocab[col]) ?? 0))) + 1;
      const w = (1 + Math.log(count)) * idf;
      out[base + col] = w;
      normSq += w * w;
    }
    const norm = Math.sqrt(normSq);
    if (norm > 1e-12) {
      for (let c = 0; c < DIM; c++) out[base + c] /= norm;
    }
  }
  return out;
}

async function computeImageDescriptor96(files: File[]): Promise<{
  vectors: Float32Array;
  items: StoredEmbeddingItem[];
}> {
  const DIM = 96;
  const vectors = new Float32Array(files.length * DIM);
  const items: StoredEmbeddingItem[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const base = i * DIM;
    let width = 64;
    let height = 64;

    // Decode via createImageBitmap + OffscreenCanvas/Canvas if available in browser
    let decoded = false;
    if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
      try {
        const bitmap = await createImageBitmap(file);
        width = bitmap.width;
        height = bitmap.height;
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, 64, 64);
          const data = ctx.getImageData(0, 0, 64, 64).data;
          const totalPx = 64 * 64;
          for (let p = 0; p < totalPx; p++) {
            const r = data[p * 4];
            const g = data[p * 4 + 1];
            const b = data[p * 4 + 2];
            vectors[base + Math.min(15, r >> 4)] += 1 / totalPx;
            vectors[base + 16 + Math.min(15, g >> 4)] += 1 / totalPx;
            vectors[base + 32 + Math.min(15, b >> 4)] += 1 / totalPx;
          }
          // 4x4 spatial color means
          for (let gy = 0; gy < 4; gy++) {
            for (let gx = 0; gx < 4; gx++) {
              let sr = 0;
              let sg = 0;
              let sb = 0;
              for (let y = gy * 16; y < (gy + 1) * 16; y++) {
                for (let x = gx * 16; x < (gx + 1) * 16; x++) {
                  const idx = (y * 64 + x) * 4;
                  sr += data[idx] / 255;
                  sg += data[idx + 1] / 255;
                  sb += data[idx + 2] / 255;
                }
              }
              const patchBase = base + 48 + (gy * 4 + gx) * 3;
              vectors[patchBase] = sr / 256;
              vectors[patchBase + 1] = sg / 256;
              vectors[patchBase + 2] = sb / 256;
            }
          }
          decoded = true;
        }
        bitmap.close?.();
      } catch {
        // Fallback below
      }
    }

    if (!decoded) {
      // Deterministic byte descriptor fallback for headless/JSDOM tests
      const bytes = new Uint8Array(await file.arrayBuffer());
      for (let bIdx = 0; bIdx < bytes.length; bIdx++) {
        vectors[base + (bytes[bIdx] % DIM)] += 1;
      }
    }

    let normSq = 0;
    for (let d = 0; d < DIM; d++) normSq += vectors[base + d] * vectors[base + d];
    const norm = Math.sqrt(normSq);
    if (norm > 1e-12) {
      for (let d = 0; d < DIM; d++) vectors[base + d] /= norm;
    }

    const ext = file.name.split('.').pop()?.toUpperCase() || 'IMG';
    items.push({
      index: i,
      label: file.name,
      content: `${file.name} (${width}x${height} ${ext})`,
      snippet: `${width}x${height} ${ext} · ${(file.size / 1024).toFixed(1)} KB`,
      metadata: {
        format: ext,
        mode: 'RGB',
        resolution: `${width}x${height}`,
      },
    });
  }

  return { vectors, items };
}

export async function embedBrowserTexts(
  modelId: string,
  texts: string[],
  signal?: AbortSignal
): Promise<Float32Array> {
  if (modelId === 'local-text-hash-128') {
    return computeClient.embedTextsHash128(texts, signal);
  }
  if (modelId === 'local-text-tfidf-64') {
    return computeTfidf64Vectors(texts);
  }
  if (modelId === 'sentence-transformers/all-MiniLM-L6-v2') {
    throw new Error(
      'PyTorch SentenceTransformer models require XakuGraph Desktop. Select a browser-compatible model such as local-text-hash-128 or local-text-tfidf-64.'
    );
  }
  throw new Error(`Unknown or incompatible text embedding model '${modelId}'.`);
}

async function ensureSampleEmbeddingSpace(signal?: AbortSignal): Promise<StoredEmbeddingSpace> {
  const existing = await browserStorage.getItem<StoredEmbeddingSpace>(
    'embedding_spaces',
    SAMPLE_EMBEDDING_SPACE_ID
  );
  if (existing) return existing;

  const texts = SAMPLE_AI_CONCEPTS.map((c) => c.text);
  const vecs = await computeClient.embedTextsHash128(texts, signal);
  const sample: StoredEmbeddingSpace = {
    id: SAMPLE_EMBEDDING_SPACE_ID,
    name: 'AI & Data Concepts Sample (18 texts)',
    modality: 'text',
    model_id: 'local-text-hash-128',
    dimensions: 128,
    item_count: SAMPLE_AI_CONCEPTS.length,
    metadata_keys: ['category', 'level'],
    source_dataset_id: null,
    is_sample: true,
    created_at: '2026-11-21T07:00:00Z',
    items: SAMPLE_AI_CONCEPTS.map((item, index) => ({
      index,
      label: item.label,
      content: item.text,
      snippet: makeSnippet(item.text),
      metadata: item.metadata,
    })),
    vectors: Array.from(vecs),
  };
  await browserStorage.putItem('embedding_spaces', sample);
  return sample;
}

function toSummary(space: StoredEmbeddingSpace): EmbeddingSpaceSummary {
  return {
    id: space.id,
    name: space.name,
    modality: space.modality,
    model_id: space.model_id,
    dimensions: space.dimensions,
    item_count: space.item_count,
    metadata_keys: space.metadata_keys,
    source_dataset_id: space.source_dataset_id,
    is_sample: space.is_sample,
    created_at: space.created_at,
  };
}

export async function loadBrowserEmbeddingSpace(
  spaceId: string,
  signal?: AbortSignal
): Promise<StoredEmbeddingSpace> {
  if (spaceId === SAMPLE_EMBEDDING_SPACE_ID) {
    return ensureSampleEmbeddingSpace(signal);
  }
  const space = await browserStorage.getItem<StoredEmbeddingSpace>('embedding_spaces', spaceId);
  if (!space) {
    throw new Error(`Embedding space '${spaceId}' not found.`);
  }
  return space;
}

export const browserEmbeddingEngine = {
  listModels(modality?: EmbeddingModality): EmbeddingModelInfo[] {
    const all: EmbeddingModelInfo[] = [
      {
        model_id: 'local-text-hash-128',
        name: 'Local Hash N-Gram Text (128D WASM)',
        modality: 'text',
        dimensions: 128,
        description:
          'Deterministic, zero-download 128D text encoder running in WebAssembly inside a Web Worker.',
        available: true,
        is_local_lightweight: true,
        install_hint: null,
      },
      {
        model_id: 'local-text-tfidf-64',
        name: 'Local TF-IDF Text (64D Browser)',
        modality: 'text',
        dimensions: 64,
        description: 'Corpus-aware TF-IDF text representation computed locally in the browser.',
        available: true,
        is_local_lightweight: true,
        install_hint: null,
      },
      {
        model_id: 'local-image-descriptor-96',
        name: 'Local Visual Descriptor Image (96D Canvas)',
        modality: 'image',
        dimensions: 96,
        description:
          'Browser Canvas 16-bin RGB color histogram (48D) + 4x4 spatial color grid (48D).',
        available: true,
        is_local_lightweight: true,
        install_hint: null,
      },
      {
        model_id: 'sentence-transformers/all-MiniLM-L6-v2',
        name: 'all-MiniLM-L6-v2 (384D Neural · Desktop)',
        modality: 'text',
        dimensions: 384,
        description: 'PyTorch SentenceTransformer model available in XakuGraph Desktop.',
        available: false,
        is_local_lightweight: false,
        install_hint: 'Desktop-exclusive PyTorch model. Use Local Hash N-Gram or TF-IDF in browser.',
      },
      {
        model_id: 'sentence-transformers/clip-ViT-B-32',
        name: 'CLIP ViT-B/32 Image (512D Neural · Desktop)',
        modality: 'image',
        dimensions: 512,
        description: 'PyTorch CLIP vision encoder available in XakuGraph Desktop.',
        available: false,
        is_local_lightweight: false,
        install_hint: 'Desktop-exclusive CLIP model. Use Local Visual Descriptor Image in browser.',
      },
    ];
    return modality ? all.filter((m) => m.modality === modality) : all;
  },

  listReducers(): ReducerInfo[] {
    return [
      {
        method: 'pca',
        name: 'PCA (Principal Component Analysis · WASM)',
        description: 'Deterministic linear projection maximizing variance via xakugraph-wasm.',
        available: true,
        supports_3d: true,
        install_hint: null,
      },
      {
        method: 'tsne',
        name: 't-SNE (Worker Execution)',
        description: 'Non-linear neighborhood projection computed off-thread in a Web Worker.',
        available: true,
        supports_3d: true,
        install_hint: null,
      },
      {
        method: 'umap',
        name: 'UMAP (Desktop Exclusive)',
        description: 'UMAP manifold reduction requires Python umap-learn on XakuGraph Desktop.',
        available: false,
        supports_3d: true,
        install_hint: 'Available on XakuGraph Desktop. Use PCA or t-SNE in the browser.',
      },
    ];
  },

  async listSpaces(signal?: AbortSignal): Promise<EmbeddingSpaceListResponse> {
    await ensureSampleEmbeddingSpace(signal);
    const all = await browserStorage.listItems<StoredEmbeddingSpace>('embedding_spaces');
    all.sort((a, b) => Number(b.is_sample) - Number(a.is_sample) || b.created_at.localeCompare(a.created_at));
    const summaries = all.map(toSummary);
    return { spaces: summaries, total: summaries.length };
  },

  async createTextSpace(
    payload: CreateTextEmbeddingSpaceRequest,
    signal?: AbortSignal
  ): Promise<EmbeddingSpaceSummary> {
    if (payload.items.length < 2) {
      throw new Error('At least 2 items are required to create an embedding space.');
    }
    const texts = payload.items.map((i) => i.text);
    const vecs = await embedBrowserTexts(payload.model_id, texts, signal);
    const dim = payload.model_id === 'local-text-tfidf-64' ? 64 : 128;
    const metaKeys = new Set<string>();
    const items: StoredEmbeddingItem[] = payload.items.map((it, idx) => {
      const meta = it.metadata ?? {};
      for (const k of Object.keys(meta)) metaKeys.add(k);
      return {
        index: idx,
        label: it.label?.trim() || `Item ${idx + 1}`,
        content: it.text,
        snippet: makeSnippet(it.text),
        metadata: meta,
      };
    });

    const record: StoredEmbeddingSpace = {
      id: `emb-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`,
      name: payload.name.trim() || 'Browser Text Embeddings',
      modality: 'text',
      model_id: payload.model_id,
      dimensions: dim,
      item_count: items.length,
      metadata_keys: Array.from(metaKeys).sort(),
      source_dataset_id: null,
      is_sample: false,
      created_at: new Date().toISOString(),
      items,
      vectors: Array.from(vecs),
    };
    await browserStorage.putItem('embedding_spaces', record);
    return toSummary(record);
  },

  async createSpaceFromDataset(
    payload: CreateDatasetEmbeddingSpaceRequest,
    signal?: AbortSignal
  ): Promise<EmbeddingSpaceSummary> {
    const ds = await loadBrowserDataset(payload.dataset_id);
    if (!ds.columns.includes(payload.text_column)) {
      throw new Error(`Column '${payload.text_column}' does not exist in dataset.`);
    }
    const maxRows = Math.min(payload.max_rows ?? 500, 2000);
    const subset = ds.rows.slice(0, maxRows);
    if (subset.length < 2) {
      throw new Error('Dataset must have at least 2 rows to create an embedding space.');
    }
    const texts = subset.map((r) => (r[payload.text_column] == null ? '' : String(r[payload.text_column])));
    const vecs = await embedBrowserTexts(payload.model_id, texts, signal);
    const dim = payload.model_id === 'local-text-tfidf-64' ? 64 : 128;
    const items: StoredEmbeddingItem[] = subset.map((row, idx) => {
      const meta: Record<string, unknown> = {};
      for (const col of payload.metadata_columns) {
        meta[col] = row[col] == null ? null : String(row[col]);
      }
      return {
        index: idx,
        label: `Row ${idx + 1}`,
        content: texts[idx],
        snippet: makeSnippet(texts[idx]),
        metadata: meta,
      };
    });

    const record: StoredEmbeddingSpace = {
      id: `emb-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`,
      name: payload.name?.trim() || `${ds.name} · ${payload.text_column}`,
      modality: 'text',
      model_id: payload.model_id,
      dimensions: dim,
      item_count: items.length,
      metadata_keys: [...payload.metadata_columns],
      source_dataset_id: ds.id,
      is_sample: false,
      created_at: new Date().toISOString(),
      items,
      vectors: Array.from(vecs),
    };
    await browserStorage.putItem('embedding_spaces', record);
    return toSummary(record);
  },

  async createImageSpace(
    name: string,
    modelId: string,
    files: File[]
  ): Promise<EmbeddingSpaceSummary> {
    if (modelId !== 'local-image-descriptor-96') {
      throw new Error(`Model '${modelId}' is unavailable in browser mode.`);
    }
    if (files.length < 2) {
      throw new Error('At least 2 images are required to create an image embedding space.');
    }
    const { vectors, items } = await computeImageDescriptor96(files);
    const record: StoredEmbeddingSpace = {
      id: `emb-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`,
      name: name.trim() || 'Local Image Embeddings',
      modality: 'image',
      model_id: modelId,
      dimensions: 96,
      item_count: items.length,
      metadata_keys: ['format', 'mode', 'resolution'],
      source_dataset_id: null,
      is_sample: false,
      created_at: new Date().toISOString(),
      items,
      vectors: Array.from(vectors),
    };
    await browserStorage.putItem('embedding_spaces', record);
    return toSummary(record);
  },

  async deleteSpace(spaceId: string): Promise<EmbeddingSpaceDeleteResponse> {
    if (spaceId === SAMPLE_EMBEDDING_SPACE_ID) {
      throw new Error('Cannot delete the built-in sample embedding space.');
    }
    const existing = await browserStorage.getItem<StoredEmbeddingSpace>('embedding_spaces', spaceId);
    if (!existing) {
      throw new Error(`Embedding space '${spaceId}' not found.`);
    }
    await browserStorage.deleteItem('embedding_spaces', spaceId);
    return {
      id: spaceId,
      deleted: true,
      message: `Embedding space '${existing.name}' deleted successfully.`,
    };
  },

  async projectSpace(
    spaceId: string,
    request: ProjectionRequest,
    signal?: AbortSignal
  ): Promise<ProjectionResponse> {
    if (request.method === 'umap') {
      throw new Error('UMAP is Desktop-exclusive. Switch to PCA or t-SNE in the browser.');
    }
    const space = await loadBrowserEmbeddingSpace(spaceId, signal);
    const n = space.item_count;
    const dim = space.dimensions;
    const mat = Float64Array.from(space.vectors);

    let coords: number[] = [];
    let explained: number[] | null = null;
    let effectiveParams: Record<string, unknown> = { n_components: request.dimensions };

    if (request.method === 'pca') {
      const pca = await computeClient.pcaProject(mat, n, dim, request.dimensions, signal);
      coords = pca.coordinates;
      explained = pca.explained_variance_ratio;
      effectiveParams = { n_components: request.dimensions, engine: 'xakugraph-wasm' };
    } else {
      const tsne = await computeClient.tsneProject(
        mat,
        n,
        dim,
        request.dimensions,
        request.perplexity,
        signal
      );
      coords = tsne.coordinates;
      effectiveParams = {
        n_components: request.dimensions,
        perplexity: tsne.effectivePerplexity,
        engine: 'web-worker',
      };
    }

    // K-Means always runs on original high-dimensional vectors
    const km = await computeClient.kmeansCluster(mat, n, dim, request.n_clusters, signal);
    const clusters: ClusterSummary[] = km.summaries.map((c) => ({
      cluster_id: c.cluster_id,
      count: c.count,
      percentage: c.percentage,
    }));

    const points: ProjectedPoint[] = [];
    for (let idx = 0; idx < n; idx++) {
      const item = space.items[idx];
      const meta = item.metadata ?? {};
      if (request.filter_key && request.filter_value) {
        const val = meta[request.filter_key];
        if (val === null || val === undefined || !String(val).toLowerCase().includes(request.filter_value.toLowerCase())) {
          continue;
        }
      }
      const base = idx * request.dimensions;
      points.push({
        index: idx,
        label: item.label,
        snippet: item.snippet,
        x: Math.round((coords[base] ?? 0) * 100000) / 100000,
        y: Math.round((coords[base + 1] ?? 0) * 100000) / 100000,
        z: request.dimensions === 3 ? Math.round((coords[base + 2] ?? 0) * 100000) / 100000 : null,
        cluster: km.labels[idx] ?? null,
        metadata: meta,
      });
    }

    return {
      space: toSummary(space),
      method: request.method,
      dimensions: request.dimensions,
      points,
      clusters,
      explained_variance_ratio: explained,
      total_points: n,
      filtered_points: points.length,
      effective_params: effectiveParams,
    };
  },

  async inspectPoint(
    spaceId: string,
    pointIndex: number,
    topK = 5,
    signal?: AbortSignal
  ): Promise<PointInspectionResponse> {
    const space = await loadBrowserEmbeddingSpace(spaceId, signal);
    if (pointIndex < 0 || pointIndex >= space.item_count) {
      throw new Error(`Point index ${pointIndex} out of bounds.`);
    }
    const dim = space.dimensions;
    const mat = Float64Array.from(space.vectors);
    const target = Array.from(mat.subarray(pointIndex * dim, (pointIndex + 1) * dim));

    const [inspected, ranked] = await Promise.all([
      computeClient.inspectVector(target, space.items[pointIndex].label, signal),
      computeClient.searchNeighborsFlat(
        target,
        mat,
        dim,
        'cosine_similarity',
        Math.min(space.item_count, topK + 1),
        signal
      ),
    ]);

    const neighbors: NearestNeighborItem[] = ranked
      .filter((r) => r.index !== pointIndex)
      .slice(0, topK)
      .map((r) => ({
        index: r.index,
        label: space.items[r.index].label,
        snippet: space.items[r.index].snippet,
        cosine_similarity: Math.round(r.cosine_similarity * 100000) / 100000,
        euclidean_distance: Math.round(r.euclidean_distance * 100000) / 100000,
        metadata: space.items[r.index].metadata ?? {},
      }));

    const item = space.items[pointIndex];
    const previewCount = Math.min(32, dim);
    return {
      space_id: space.id,
      index: pointIndex,
      label: item.label,
      content: item.content,
      modality: space.modality,
      metadata: item.metadata ?? {},
      original_dimension: dim,
      vector_norm: Math.round(inspected.norm_l2 * 100000) / 100000,
      vector_min: Math.round(inspected.min_value * 100000) / 100000,
      vector_max: Math.round(inspected.max_value * 100000) / 100000,
      vector_mean: Math.round(inspected.mean_value * 100000) / 100000,
      vector_preview: target.slice(0, previewCount).map((v) => Math.round(v * 100000) / 100000),
      neighbors,
      similarity_basis: 'original_high_dimensional_vectors',
    };
  },
};
