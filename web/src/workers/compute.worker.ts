import {
  fallbackChunkText,
  fallbackComputeSimilarity,
  fallbackCorrelationMatrix,
  fallbackEmbedTextsHash128,
  fallbackInspectVector,
  fallbackKmeansCluster,
  fallbackNumericProfile,
  fallbackPairwiseMatrixFlat,
  fallbackPcaProject,
  fallbackSearchNeighborsFlat,
} from './fallbackMath';

interface WasmExports {
  default?: (input?: RequestInfo | URL | Response | BufferSource | WebAssembly.Module) => Promise<unknown>;
  wasm_version(): string;
  wasm_compute_similarity(a: Float64Array, b: Float64Array): string;
  wasm_inspect_vector(values: Float64Array, label: string): string;
  wasm_search_neighbors_flat(
    query: Float64Array,
    matrix: Float64Array,
    dim: number,
    metric: string,
    topK: number
  ): string;
  wasm_pairwise_matrix_flat(
    matrix: Float64Array,
    n: number,
    dim: number,
    metric: string
  ): Float64Array;
  wasm_numeric_profile(values: Float64Array, bins: number): string;
  wasm_correlation_matrix(
    columnsFlat: Float64Array,
    nCols: number,
    nRows: number,
    method: string
  ): string;
  wasm_pca_project(
    matrix: Float64Array,
    nSamples: number,
    dim: number,
    nComponents: number
  ): string;
  wasm_kmeans_cluster(
    matrix: Float64Array,
    nSamples: number,
    dim: number,
    nClusters: number
  ): string;
  wasm_embed_texts_hash128(textsJson: string): Float32Array;
  wasm_chunk_text(text: string, chunkSize: number, chunkOverlap: number): string;
}

let wasmMod: WasmExports | null = null;
let wasmInitPromise: Promise<WasmExports | null> | null = null;

async function ensureWasm(): Promise<WasmExports | null> {
  if (wasmMod) return wasmMod;
  if (!wasmInitPromise) {
    wasmInitPromise = (async () => {
      try {
        const mod = (await import('../wasm/pkg/xakugraph_wasm.js')) as unknown as WasmExports;
        if (typeof mod.default === 'function') {
          await mod.default();
        }
        wasmMod = mod;
        return mod;
      } catch {
        return null;
      }
    })();
  }
  return wasmInitPromise;
}

/** Deterministic exact t-SNE in Worker so high-dimensional UI threads never freeze. */
export function runTsneInWorker(
  matrix: Float64Array,
  nSamples: number,
  dim: number,
  nComponents: number,
  perplexity: number
): { coordinates: number[]; effectivePerplexity: number } {
  if (nSamples < 3) {
    throw new Error('t-SNE requires at least 3 items in the embedding space.');
  }
  const effPerp = Math.min(Math.max(2, perplexity), Math.max(1, nSamples - 1));

  // Pairwise squared distances on original high-dim vectors
  const distSq = new Float64Array(nSamples * nSamples);
  for (let i = 0; i < nSamples; i++) {
    for (let j = i + 1; j < nSamples; j++) {
      let s = 0;
      for (let d = 0; d < dim; d++) {
        const diff = matrix[i * dim + d] - matrix[j * dim + d];
        s += diff * diff;
      }
      distSq[i * nSamples + j] = s;
      distSq[j * nSamples + i] = s;
    }
  }

  // Compute P_{j|i} via binary search for target entropy log(effPerp)
  const targetH = Math.log(effPerp);
  const pCond = new Float64Array(nSamples * nSamples);
  for (let i = 0; i < nSamples; i++) {
    let betaMin = -Infinity;
    let betaMax = Infinity;
    let beta = 1.0;
    for (let iter = 0; iter < 40; iter++) {
      let sumP = 0;
      let sumDP = 0;
      for (let j = 0; j < nSamples; j++) {
        if (i === j) continue;
        const d2 = distSq[i * nSamples + j];
        const pj = Math.exp(-d2 * beta);
        pCond[i * nSamples + j] = pj;
        sumP += pj;
        sumDP += d2 * pj;
      }
      if (sumP <= 1e-12) break;
      const h = Math.log(sumP) + (beta * sumDP) / sumP;
      const diff = h - targetH;
      if (Math.abs(diff) < 1e-5) break;
      if (diff > 0) {
        betaMin = beta;
        beta = Number.isFinite(betaMax) ? 0.5 * (beta + betaMax) : beta * 2;
      } else {
        betaMax = beta;
        beta = Number.isFinite(betaMin) ? 0.5 * (beta + betaMin) : beta * 0.5;
      }
    }
    let rowSum = 0;
    for (let j = 0; j < nSamples; j++) rowSum += pCond[i * nSamples + j];
    if (rowSum > 0) {
      for (let j = 0; j < nSamples; j++) pCond[i * nSamples + j] /= rowSum;
    }
  }

  const P = new Float64Array(nSamples * nSamples);
  const inv2N = 1 / (2 * nSamples);
  for (let i = 0; i < nSamples; i++) {
    for (let j = i + 1; j < nSamples; j++) {
      const pij = Math.max(1e-12, (pCond[i * nSamples + j] + pCond[j * nSamples + i]) * inv2N);
      P[i * nSamples + j] = pij;
      P[j * nSamples + i] = pij;
    }
  }

  // Deterministic initialization from PCA scaled to 1e-4, or LCG fallback
  const Y = new Float64Array(nSamples * nComponents);
  const pcaInit = fallbackPcaProject(matrix, nSamples, dim, nComponents);
  for (let i = 0; i < Y.length; i++) {
    Y[i] = (pcaInit.coordinates[i] || 0) * 0.01;
  }

  const dY = new Float64Array(nSamples * nComponents);
  const iY = new Float64Array(nSamples * nComponents);
  const Q = new Float64Array(nSamples * nSamples);
  const invDist = new Float64Array(nSamples * nSamples);
  const maxIter = nSamples <= 150 ? 250 : 180;
  const lr = 120;

  for (let iter = 0; iter < maxIter; iter++) {
    const exag = iter < 60 ? 4.0 : 1.0;
    const momentum = iter < 60 ? 0.5 : 0.8;
    let sumQ = 0;
    for (let i = 0; i < nSamples; i++) {
      for (let j = i + 1; j < nSamples; j++) {
        let d2 = 0;
        for (let c = 0; c < nComponents; c++) {
          const diff = Y[i * nComponents + c] - Y[j * nComponents + c];
          d2 += diff * diff;
        }
        const q = 1 / (1 + d2);
        invDist[i * nSamples + j] = q;
        invDist[j * nSamples + i] = q;
        sumQ += 2 * q;
      }
    }
    const safeSumQ = Math.max(sumQ, 1e-12);
    for (let k = 0; k < Q.length; k++) {
      Q[k] = Math.max(1e-12, invDist[k] / safeSumQ);
    }

    dY.fill(0);
    for (let i = 0; i < nSamples; i++) {
      for (let j = 0; j < nSamples; j++) {
        if (i === j) continue;
        const mult = 4 * (exag * P[i * nSamples + j] - Q[i * nSamples + j]) * invDist[i * nSamples + j];
        for (let c = 0; c < nComponents; c++) {
          dY[i * nComponents + c] += mult * (Y[i * nComponents + c] - Y[j * nComponents + c]);
        }
      }
    }

    for (let k = 0; k < Y.length; k++) {
      iY[k] = momentum * iY[k] - lr * dY[k];
      Y[k] += iY[k];
    }
  }

  return { coordinates: Array.from(Y), effectivePerplexity: Math.round(effPerp * 100) / 100 };
}

interface WorkerRequest {
  id: string;
  op: string;
  payload: Record<string, unknown>;
}

const cancelledIds = new Set<string>();

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
    const { id, op, payload } = event.data;
    if (op === '__cancel') {
      cancelledIds.add(String(payload.targetId));
      return;
    }
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      self.postMessage({ id, ok: false, error: 'Cancelled' });
      return;
    }

    try {
      const wasm = await ensureWasm();
      let result: unknown;
      let transfer: Transferable[] = [];

      switch (op) {
        case 'version': {
          result = {
            wasmLoaded: Boolean(wasm),
            version: wasm ? wasm.wasm_version() : '1.0.0-ts-fallback',
          };
          break;
        }
        case 'similarity': {
          const a = payload.a as Float64Array;
          const b = payload.b as Float64Array;
          result = wasm
            ? JSON.parse(wasm.wasm_compute_similarity(a, b))
            : fallbackComputeSimilarity(a, b);
          break;
        }
        case 'inspectVector': {
          const values = payload.values as Float64Array;
          const label = String(payload.label ?? 'Vector');
          result = wasm
            ? JSON.parse(wasm.wasm_inspect_vector(values, label))
            : fallbackInspectVector(values, label);
          break;
        }
        case 'searchNeighbors': {
          const query = payload.query as Float64Array;
          const matrix = payload.matrix as Float64Array;
          const dim = Number(payload.dim);
          const metric = String(payload.metric);
          const topK = Number(payload.topK);
          result = wasm
            ? JSON.parse(wasm.wasm_search_neighbors_flat(query, matrix, dim, metric, topK))
            : fallbackSearchNeighborsFlat(query, matrix, dim, metric, topK);
          break;
        }
        case 'pairwiseMatrix': {
          const matrix = payload.matrix as Float64Array;
          const n = Number(payload.n);
          const dim = Number(payload.dim);
          const metric = String(payload.metric);
          const out = wasm
            ? wasm.wasm_pairwise_matrix_flat(matrix, n, dim, metric)
            : fallbackPairwiseMatrixFlat(matrix, n, dim, metric);
          const copy = new Float64Array(out);
          result = copy;
          transfer = [copy.buffer];
          break;
        }
        case 'numericProfile': {
          const values = payload.values as Float64Array;
          const bins = Number(payload.bins);
          result = wasm
            ? JSON.parse(wasm.wasm_numeric_profile(values, bins))
            : fallbackNumericProfile(values, bins);
          break;
        }
        case 'correlationMatrix': {
          const columnsFlat = payload.columnsFlat as Float64Array;
          const nCols = Number(payload.nCols);
          const nRows = Number(payload.nRows);
          const method = String(payload.method) as 'pearson' | 'spearman';
          result = wasm
            ? JSON.parse(wasm.wasm_correlation_matrix(columnsFlat, nCols, nRows, method))
            : fallbackCorrelationMatrix(columnsFlat, nCols, nRows, method);
          break;
        }
        case 'pcaProject': {
          const matrix = payload.matrix as Float64Array;
          const nSamples = Number(payload.nSamples);
          const dim = Number(payload.dim);
          const nComponents = Number(payload.nComponents);
          result = wasm
            ? JSON.parse(wasm.wasm_pca_project(matrix, nSamples, dim, nComponents))
            : fallbackPcaProject(matrix, nSamples, dim, nComponents);
          break;
        }
        case 'kmeansCluster': {
          const matrix = payload.matrix as Float64Array;
          const nSamples = Number(payload.nSamples);
          const dim = Number(payload.dim);
          const nClusters = Number(payload.nClusters);
          result = wasm
            ? JSON.parse(wasm.wasm_kmeans_cluster(matrix, nSamples, dim, nClusters))
            : fallbackKmeansCluster(matrix, nSamples, dim, nClusters);
          break;
        }
        case 'embedTextsHash128': {
          const texts = payload.texts as string[];
          const out = wasm
            ? wasm.wasm_embed_texts_hash128(JSON.stringify(texts))
            : fallbackEmbedTextsHash128(texts);
          const copy = new Float32Array(out);
          result = copy;
          transfer = [copy.buffer];
          break;
        }
        case 'chunkText': {
          const text = String(payload.text);
          const chunkSize = Number(payload.chunkSize);
          const chunkOverlap = Number(payload.chunkOverlap);
          result = wasm
            ? JSON.parse(wasm.wasm_chunk_text(text, chunkSize, chunkOverlap))
            : fallbackChunkText(text, chunkSize, chunkOverlap);
          break;
        }
        case 'tsneProject': {
          const matrix = payload.matrix as Float64Array;
          const nSamples = Number(payload.nSamples);
          const dim = Number(payload.dim);
          const nComponents = Number(payload.nComponents);
          const perplexity = Number(payload.perplexity);
          result = runTsneInWorker(matrix, nSamples, dim, nComponents, perplexity);
          break;
        }
        default:
          throw new Error(`Unknown worker compute operation: ${op}`);
      }

      if (cancelledIds.has(id)) {
        cancelledIds.delete(id);
        self.postMessage({ id, ok: false, error: 'Cancelled' });
        return;
      }

      self.postMessage({ id, ok: true, result, wasmLoaded: Boolean(wasm) }, { transfer });
    } catch (err) {
      self.postMessage({
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
}
