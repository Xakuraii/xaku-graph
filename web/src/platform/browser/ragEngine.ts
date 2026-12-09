import {
  CreateRagSandboxRequest,
  ExternalConnectionConfig,
  RagChunkComparisonItem,
  RagChunkDetail,
  RagCollectionInspectResponse,
  RagCollectionListResponse,
  RagCollectionSummary,
  RagCompareRequest,
  RagCompareResponse,
  RagDeleteResponse,
  RagDocumentSummary,
  RagRetrievedChunk,
  RagSearchRequest,
  RagSearchResponse,
  VectorDbConnectorInfo,
} from '../../types/api';
import { computeClient } from '../../workers/computeClient';
import { browserStorage } from '../storage/browserStorage';
import { RagArtifactImportPayload } from '../types';
import { embedBrowserTexts } from './embeddingEngine';
import { SAMPLE_RAG_COLLECTION_ID, SAMPLE_RAG_DOCUMENTS } from './sampleFixtures';

interface StoredRagChunk {
  chunk_id: string;
  doc_id: string;
  doc_title: string;
  chunk_index: number;
  content: string;
  char_count: number;
  char_start?: number | null;
  char_end?: number | null;
  metadata: Record<string, unknown>;
}

export interface StoredRagCollection {
  id: string;
  name: string;
  model_id: string;
  dimension: number;
  is_sample: boolean;
  metadata_keys: string[];
  created_at: string;
  documents: RagDocumentSummary[];
  chunks: StoredRagChunk[];
  vectors: number[];
}

function toSummary(col: StoredRagCollection): RagCollectionSummary {
  return {
    id: col.id,
    name: col.name,
    connector_type: 'local_rag',
    document_count: col.documents.length,
    chunk_count: col.chunks.length,
    dimension: col.dimension,
    model_id: col.model_id,
    read_only: col.is_sample,
    is_sample: col.is_sample,
    metadata_keys: col.metadata_keys,
    created_at: col.created_at,
  };
}

async function buildRagCollection(params: {
  id: string;
  name: string;
  documents: Array<{
    doc_id?: string;
    title: string;
    source?: string;
    content: string;
    metadata?: Record<string, unknown>;
  }>;
  chunkSize: number;
  chunkOverlap: number;
  modelId: string;
  isSample: boolean;
  signal?: AbortSignal;
}): Promise<StoredRagCollection> {
  const docSummaries: RagDocumentSummary[] = [];
  const chunks: StoredRagChunk[] = [];
  const metaKeys = new Set<string>();

  for (let i = 0; i < params.documents.length; i++) {
    const doc = params.documents[i];
    const docId = doc.doc_id || `doc-${i + 1}`;
    const title = doc.title.trim();
    const source = doc.source || 'browser-sandbox';
    const content = doc.content.trim();
    const docMeta = { ...(doc.metadata ?? {}) };
    for (const k of Object.keys(docMeta)) metaKeys.add(k);

    const split = await computeClient.chunkText(
      content,
      params.chunkSize,
      params.chunkOverlap,
      params.signal
    );
    for (const ch of split) {
      metaKeys.add('source');
      chunks.push({
        chunk_id: `${docId}::c${ch.chunk_index}`,
        doc_id: docId,
        doc_title: title,
        chunk_index: ch.chunk_index,
        content: ch.content,
        char_count: ch.char_count,
        char_start: ch.char_start,
        char_end: ch.char_end,
        metadata: { ...docMeta, source },
      });
    }
    docSummaries.push({
      doc_id: docId,
      title,
      source,
      chunk_count: split.length,
      total_chars: content.length,
      metadata: docMeta,
    });
  }

  if (chunks.length === 0) {
    throw new Error('Documents produced zero non-empty chunks.');
  }

  const vecs = await embedBrowserTexts(
    params.modelId,
    chunks.map((c) => c.content),
    params.signal
  );
  const dim = params.modelId === 'local-text-tfidf-64' ? 64 : 128;

  return {
    id: params.id,
    name: params.name.trim(),
    model_id: params.modelId,
    dimension: dim,
    is_sample: params.isSample,
    metadata_keys: Array.from(metaKeys).sort(),
    created_at: new Date().toISOString(),
    documents: docSummaries,
    chunks,
    vectors: Array.from(vecs),
  };
}

async function ensureSampleRagCollection(signal?: AbortSignal): Promise<StoredRagCollection> {
  const existing = await browserStorage.getItem<StoredRagCollection>(
    'rag_collections',
    SAMPLE_RAG_COLLECTION_ID
  );
  if (existing) return existing;

  const built = await buildRagCollection({
    id: SAMPLE_RAG_COLLECTION_ID,
    name: 'XakuGraph Knowledge Base Sample (5 Docs)',
    documents: SAMPLE_RAG_DOCUMENTS,
    chunkSize: 240,
    chunkOverlap: 40,
    modelId: 'local-text-hash-128',
    isSample: true,
    signal,
  });
  await browserStorage.putItem('rag_collections', built);
  return built;
}

async function loadRagCollection(
  collectionId: string,
  signal?: AbortSignal
): Promise<StoredRagCollection> {
  if (collectionId === SAMPLE_RAG_COLLECTION_ID) {
    return ensureSampleRagCollection(signal);
  }
  const col = await browserStorage.getItem<StoredRagCollection>('rag_collections', collectionId);
  if (!col) {
    throw new Error(`RAG collection '${collectionId}' not found.`);
  }
  return col;
}

function l2Norm(vec: number[]): number {
  let sq = 0;
  for (const v of vec) sq += v * v;
  return Math.sqrt(sq);
}

function buildQdrantBaseUrl(config: ExternalConnectionConfig): string {
  const host = config.host?.trim();
  if (!host) {
    throw new Error(
      'Browser Qdrant read-only access requires a CORS-enabled HTTP host URL (e.g., localhost). Local disk paths require XakuGraph Desktop.'
    );
  }
  const port = config.port ?? 6333;
  const proto = host.startsWith('http://') || host.startsWith('https://') ? '' : 'http://';
  return `${proto}${host.replace(/\/+$/, '')}:${port}`;
}

export const browserRagEngine = {
  listConnectors(): VectorDbConnectorInfo[] {
    return [
      {
        connector_type: 'local_rag',
        name: 'Local Browser RAG Store (IndexedDB + WASM)',
        description:
          'Built-in local RAG knowledge base, chunking sandbox, and imported RAG vector artifacts.',
        available: true,
        read_only: true,
        connection_fields: [],
        install_hint: null,
      },
      {
        connector_type: 'chromadb',
        name: 'ChromaDB (Desktop Exclusive)',
        description:
          'Local persistent ChromaDB directories and Python client require XakuGraph Desktop due to browser filesystem restrictions.',
        available: false,
        read_only: true,
        connection_fields: ['path', 'host', 'port', 'collection_name'],
        install_hint:
          'Use XakuGraph Desktop for ChromaDB, or export a RAG JSON artifact to inspect in the browser.',
      },
      {
        connector_type: 'qdrant',
        name: 'Qdrant HTTP (CORS-Permitted Read-Only)',
        description:
          'Direct read-only browser queries to a CORS-enabled Qdrant HTTP endpoint (no proxy server).',
        available: true,
        read_only: true,
        connection_fields: ['host', 'port', 'collection_name'],
        install_hint:
          'Requires Qdrant HTTP CORS enabled on target server. Local Qdrant disk paths require XakuGraph Desktop.',
      },
    ];
  },

  async listCollections(signal?: AbortSignal): Promise<RagCollectionListResponse> {
    await ensureSampleRagCollection(signal);
    const cols = await browserStorage.listItems<StoredRagCollection>('rag_collections');
    cols.sort((a, b) => Number(b.is_sample) - Number(a.is_sample) || b.created_at.localeCompare(a.created_at));
    return { collections: cols.map(toSummary), total: cols.length };
  },

  async inspectCollection(
    collectionId: string,
    params: { doc_id?: string; search?: string; offset?: number; limit?: number } = {},
    signal?: AbortSignal
  ): Promise<RagCollectionInspectResponse> {
    const col = await loadRagCollection(collectionId, signal);
    const needle = params.search?.trim().toLowerCase() ?? '';
    const filtered: Array<{ idx: number; ch: StoredRagChunk }> = [];
    for (let idx = 0; idx < col.chunks.length; idx++) {
      const ch = col.chunks[idx];
      if (params.doc_id && ch.doc_id !== params.doc_id) continue;
      if (
        needle &&
        !ch.content.toLowerCase().includes(needle) &&
        !ch.doc_title.toLowerCase().includes(needle)
      ) {
        continue;
      }
      filtered.push({ idx, ch });
    }

    const offset = Math.max(0, params.offset ?? 0);
    const limit = Math.max(1, Math.min(params.limit ?? 50, 200));
    const page = filtered.slice(offset, offset + limit);
    const dim = col.dimension;

    const chunkDetails: RagChunkDetail[] = page.map(({ idx, ch }) => {
      const vec = col.vectors.slice(idx * dim, (idx + 1) * dim);
      return {
        chunk_id: ch.chunk_id,
        doc_id: ch.doc_id,
        doc_title: ch.doc_title,
        chunk_index: ch.chunk_index,
        content: ch.content,
        char_count: ch.char_count,
        char_start: ch.char_start ?? null,
        char_end: ch.char_end ?? null,
        metadata: ch.metadata,
        embedding_dimension: dim,
        embedding_norm: Math.round(l2Norm(vec) * 100000) / 100000,
        embedding_preview: vec.slice(0, Math.min(16, dim)).map((v) => Math.round(v * 100000) / 100000),
      };
    });

    return {
      collection: toSummary(col),
      documents: col.documents,
      chunks: chunkDetails,
      total_chunks: filtered.length,
      offset,
      limit,
    };
  },

  async listExternalCollections(
    config: ExternalConnectionConfig,
    signal?: AbortSignal
  ): Promise<RagCollectionListResponse> {
    if (config.connector_type === 'chromadb') {
      throw new Error(
        'ChromaDB connections are Desktop-exclusive due to browser filesystem and CORS policies. Export a RAG JSON artifact or use XakuGraph Desktop.'
      );
    }
    const base = buildQdrantBaseUrl(config);
    const resp = await fetch(`${base}/collections`, { signal });
    if (!resp.ok) {
      throw new Error(`Qdrant HTTP request failed (${resp.status}). Check host and CORS headers.`);
    }
    const json = (await resp.json()) as { result?: { collections?: Array<{ name: string }> } };
    const cols: RagCollectionSummary[] = (json.result?.collections ?? []).map((c) => ({
      id: c.name,
      name: c.name,
      connector_type: 'qdrant',
      document_count: 0,
      chunk_count: 0,
      dimension: 0,
      read_only: true,
      is_sample: false,
      metadata_keys: [],
    }));
    return { collections: cols, total: cols.length };
  },

  async inspectExternalCollection(
    config: ExternalConnectionConfig,
    offset = 0,
    limit = 50,
    signal?: AbortSignal
  ): Promise<RagCollectionInspectResponse> {
    if (config.connector_type === 'chromadb') {
      throw new Error(
        'ChromaDB inspection is Desktop-exclusive. Export a RAG artifact JSON or run XakuGraph Desktop.'
      );
    }
    if (!config.collection_name) {
      throw new Error('collection_name is required to inspect an external Qdrant collection.');
    }
    const base = buildQdrantBaseUrl(config);
    const resp = await fetch(
      `${base}/collections/${encodeURIComponent(config.collection_name)}/points/scroll`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit, with_payload: true, with_vector: true }),
        signal,
      }
    );
    if (!resp.ok) {
      throw new Error(`Qdrant scroll failed (${resp.status}).`);
    }
    const json = (await resp.json()) as {
      result?: {
        points?: Array<{
          id: string | number;
          payload?: Record<string, unknown>;
          vector?: number[];
        }>;
      };
    };
    const pts = json.result?.points ?? [];
    let dim = 0;
    const chunks: RagChunkDetail[] = pts.map((pt, idx) => {
      const payload = pt.payload ?? {};
      const content = String(payload.content ?? payload.text ?? payload.document ?? '');
      const vec = Array.isArray(pt.vector) ? pt.vector : [];
      if (vec.length > 0) dim = vec.length;
      return {
        chunk_id: String(pt.id),
        doc_id: String(payload.doc_id ?? pt.id),
        doc_title: String(payload.title ?? payload.doc_title ?? pt.id),
        chunk_index: idx,
        content,
        char_count: content.length,
        metadata: payload,
        embedding_dimension: vec.length,
        embedding_norm: vec.length > 0 ? Math.round(l2Norm(vec) * 100000) / 100000 : null,
        embedding_preview: vec.slice(0, 16).map((v) => Math.round(v * 100000) / 100000),
      };
    });

    return {
      collection: {
        id: config.collection_name,
        name: config.collection_name,
        connector_type: 'qdrant',
        document_count: chunks.length,
        chunk_count: chunks.length,
        dimension: dim,
        read_only: true,
        is_sample: false,
        metadata_keys: [],
      },
      documents: [],
      chunks,
      total_chunks: chunks.length,
      offset,
      limit,
    };
  },

  async createSandbox(
    payload: CreateRagSandboxRequest,
    signal?: AbortSignal
  ): Promise<RagCollectionSummary> {
    const id = `rag-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`;
    const col = await buildRagCollection({
      id,
      name: payload.name,
      documents: payload.documents,
      chunkSize: payload.chunk_size,
      chunkOverlap: payload.chunk_overlap,
      modelId: payload.model_id,
      isSample: false,
      signal,
    });
    await browserStorage.putItem('rag_collections', col);
    return toSummary(col);
  },

  async importRagArtifact(artifact: RagArtifactImportPayload): Promise<RagCollectionSummary> {
    if (!artifact.chunks || artifact.chunks.length === 0) {
      throw new Error('Imported RAG artifact must include at least one chunk with vectors.');
    }
    const dim = artifact.chunks[0].vector.length;
    if (dim === 0) {
      throw new Error('Imported RAG chunks must contain non-empty vectors.');
    }
    const flatVectors = new Array<number>(artifact.chunks.length * dim);
    const metaKeys = new Set<string>();
    const chunks: StoredRagChunk[] = artifact.chunks.map((ch, idx) => {
      if (ch.vector.length !== dim) {
        throw new Error(`Chunk '${ch.chunk_id}' vector dimension mismatch.`);
      }
      for (let d = 0; d < dim; d++) flatVectors[idx * dim + d] = ch.vector[d];
      const meta = ch.metadata ?? {};
      for (const k of Object.keys(meta)) metaKeys.add(k);
      return {
        chunk_id: ch.chunk_id,
        doc_id: ch.doc_id,
        doc_title: ch.doc_title ?? ch.doc_id,
        chunk_index: ch.chunk_index,
        content: ch.content,
        char_count: ch.content.length,
        metadata: meta,
      };
    });

    const docMap = new Map<string, RagDocumentSummary>();
    for (const d of artifact.documents ?? []) {
      const id = d.doc_id || d.title;
      docMap.set(id, {
        doc_id: id,
        title: d.title,
        source: d.source ?? 'imported-artifact',
        chunk_count: 0,
        total_chars: d.content?.length ?? 0,
        metadata: d.metadata ?? {},
      });
    }
    for (const ch of chunks) {
      const existing = docMap.get(ch.doc_id);
      if (existing) {
        existing.chunk_count += 1;
      } else {
        docMap.set(ch.doc_id, {
          doc_id: ch.doc_id,
          title: ch.doc_title,
          source: 'imported-artifact',
          chunk_count: 1,
          total_chars: ch.content.length,
          metadata: ch.metadata,
        });
      }
    }

    const col: StoredRagCollection = {
      id: `rag-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`,
      name: artifact.name.trim() || 'Imported RAG Artifact',
      model_id: artifact.model_id ?? 'local-text-hash-128',
      dimension: dim,
      is_sample: false,
      metadata_keys: Array.from(metaKeys).sort(),
      created_at: new Date().toISOString(),
      documents: Array.from(docMap.values()),
      chunks,
      vectors: flatVectors,
    };
    await browserStorage.putItem('rag_collections', col);
    return toSummary(col);
  },

  async deleteSandbox(collectionId: string): Promise<RagDeleteResponse> {
    if (collectionId === SAMPLE_RAG_COLLECTION_ID) {
      throw new Error('Cannot delete the built-in sample RAG collection.');
    }
    const existing = await browserStorage.getItem<StoredRagCollection>('rag_collections', collectionId);
    if (!existing) {
      throw new Error(`RAG collection '${collectionId}' not found.`);
    }
    await browserStorage.deleteItem('rag_collections', collectionId);
    return {
      id: collectionId,
      deleted: true,
      message: `RAG sandbox collection '${collectionId}' deleted successfully.`,
    };
  },

  async search(request: RagSearchRequest, signal?: AbortSignal): Promise<RagSearchResponse> {
    if (request.connection_config) {
      throw new Error(
        'External vector DB search is not supported directly in offline browser mode; inspect local/imported collections or use XakuGraph Desktop.'
      );
    }
    const col = await loadRagCollection(request.collection_id, signal);
    const effectiveModel = request.model_id || col.model_id || 'local-text-hash-128';
    const qArr = await embedBrowserTexts(effectiveModel, [request.query], signal);
    if (qArr.length !== col.dimension) {
      throw new Error(
        `Model '${effectiveModel}' produces ${qArr.length}D vectors, but collection '${col.name}' uses ${col.dimension}D vectors.`
      );
    }
    const queryVec = Array.from(qArr);
    const metric = request.metric ?? 'cosine_similarity';
    const topK = request.top_k ?? 5;

    const candidateIndices: number[] = [];
    for (let i = 0; i < col.chunks.length; i++) {
      const ch = col.chunks[i];
      if (request.filter_key && request.filter_value) {
        const val = ch.metadata?.[request.filter_key];
        if (val === undefined || val === null || !String(val).toLowerCase().includes(request.filter_value.toLowerCase())) {
          continue;
        }
      }
      candidateIndices.push(i);
    }

    let results: RagRetrievedChunk[] = [];
    if (candidateIndices.length > 0) {
      const dim = col.dimension;
      const subMat = new Float64Array(candidateIndices.length * dim);
      for (let pos = 0; pos < candidateIndices.length; pos++) {
        const origIdx = candidateIndices[pos];
        for (let d = 0; d < dim; d++) {
          subMat[pos * dim + d] = col.vectors[origIdx * dim + d];
        }
      }
      const ranked = await computeClient.searchNeighborsFlat(
        queryVec,
        subMat,
        dim,
        metric,
        topK,
        signal
      );
      results = ranked.map((r) => {
        const origIdx = candidateIndices[r.index];
        const ch = col.chunks[origIdx];
        const vec = col.vectors.slice(origIdx * dim, (origIdx + 1) * dim);
        return {
          rank: r.rank,
          chunk_id: ch.chunk_id,
          doc_id: ch.doc_id,
          doc_title: ch.doc_title,
          chunk_index: ch.chunk_index,
          content: ch.content,
          score: Math.round(r.score * 100000) / 100000,
          cosine_similarity: Math.round(r.cosine_similarity * 100000) / 100000,
          euclidean_distance: Math.round(r.euclidean_distance * 100000) / 100000,
          dot_product: Math.round(r.dot_product * 100000) / 100000,
          metadata: ch.metadata,
          embedding_preview: vec.slice(0, Math.min(16, dim)).map((v) => Math.round(v * 100000) / 100000),
        };
      });
    }

    return {
      collection_id: col.id,
      query: request.query,
      metric,
      model_id: effectiveModel,
      query_vector_dimension: queryVec.length,
      query_vector_preview: queryVec
        .slice(0, Math.min(16, queryVec.length))
        .map((v) => Math.round(v * 100000) / 100000),
      total_candidates: candidateIndices.length,
      results,
      similarity_basis: 'original_high_dimensional_vectors',
    };
  },

  async compare(request: RagCompareRequest, signal?: AbortSignal): Promise<RagCompareResponse> {
    const [runA, runB] = await Promise.all([
      this.search(
        {
          collection_id: request.strategy_a.collection_id,
          query: request.query,
          top_k: request.strategy_a.top_k,
          metric: request.strategy_a.metric,
          model_id: request.strategy_a.model_id,
        },
        signal
      ),
      this.search(
        {
          collection_id: request.strategy_b.collection_id,
          query: request.query,
          top_k: request.strategy_b.top_k,
          metric: request.strategy_b.metric,
          model_id: request.strategy_b.model_id,
        },
        signal
      ),
    ]);

    const mapA = new Map(runA.results.map((r) => [r.chunk_id, r]));
    const mapB = new Map(runB.results.map((r) => [r.chunk_id, r]));
    const orderedIds = Array.from(
      new Set([...runA.results.map((r) => r.chunk_id), ...runB.results.map((r) => r.chunk_id)])
    );

    const overlapCount = orderedIds.filter((id) => mapA.has(id) && mapB.has(id)).length;
    const unionCount = orderedIds.length;
    const jaccard = unionCount > 0 ? Math.round((overlapCount / unionCount) * 10000) / 10000 : 0;

    const comparisonItems: RagChunkComparisonItem[] = orderedIds.map((cid) => {
      const a = mapA.get(cid);
      const b = mapB.get(cid);
      const ref = (a ?? b)!;
      return {
        chunk_id: cid,
        doc_title: ref.doc_title,
        chunk_index: ref.chunk_index,
        rank_a: a ? a.rank : null,
        rank_b: b ? b.rank : null,
        rank_delta: a && b ? a.rank - b.rank : null,
        score_a: a ? a.score : null,
        score_b: b ? b.score : null,
        status: a && b ? 'both' : a ? 'only_a' : 'only_b',
      };
    });

    return {
      query: request.query,
      run_a: runA,
      run_b: runB,
      overlap_count: overlapCount,
      jaccard_overlap: jaccard,
      comparison_items: comparisonItems,
    };
  },
};
