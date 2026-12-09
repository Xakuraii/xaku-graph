import { runTsneInWorker } from './compute.worker';
import {
  FlatNeighborRankResult,
  KMeansCoreResult,
  NumericProfileResult,
  PcaCoreResult,
  SimilarityFullResult,
  TextChunkCore,
  VectorInspectCoreResult,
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

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

class ComputeClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingCall>();
  private seq = 0;
  private wasmLoadedFlag = false;

  get wasmLoaded(): boolean {
    return this.wasmLoadedFlag;
  }

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker) {
      return this.worker;
    }
    try {
      const worker = new Worker(new URL('./compute.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<{ id: string; ok: boolean; result?: unknown; error?: string; wasmLoaded?: boolean }>) => {
        const { id, ok, result, error, wasmLoaded } = event.data;
        if (typeof wasmLoaded === 'boolean') {
          this.wasmLoadedFlag = wasmLoaded;
        }
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        if (ok) {
          entry.resolve(result);
        } else {
          entry.reject(new Error(error || 'Worker compute failed'));
        }
      };
      worker.onerror = (err) => {
        const msg = err instanceof ErrorEvent ? err.message : 'Compute worker crashed';
        for (const [id, entry] of this.pending.entries()) {
          entry.reject(new Error(msg));
          this.pending.delete(id);
        }
        this.worker?.terminate();
        this.worker = null;
      };
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private callWorker<T>(
    op: string,
    payload: Record<string, unknown>,
    transfer: Transferable[] = [],
    signal?: AbortSignal,
    directFallback?: () => T
  ): Promise<T> {
    if (signal?.aborted) {
      return Promise.reject(new Error('Operation cancelled'));
    }

    const worker = this.getWorker();
    if (!worker && directFallback) {
      try {
        return Promise.resolve(directFallback());
      } catch (err) {
        return Promise.reject(err);
      }
    }
    if (!worker) {
      return Promise.reject(new Error('Web Workers are unavailable and no fallback provided'));
    }

    this.seq += 1;
    const id = `cmp-${this.seq}`;

    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        this.pending.delete(id);
        worker.postMessage({ id: `${id}-cancel`, op: '__cancel', payload: { targetId: id } });
        reject(new Error('Operation cancelled'));
      };
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.pending.set(id, {
        resolve: (val) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(val as T);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
      });

      worker.postMessage({ id, op, payload }, transfer);
    });
  }

  async getVersion(): Promise<{ wasmLoaded: boolean; version: string }> {
    return this.callWorker('version', {}, [], undefined, () => ({
      wasmLoaded: false,
      version: '1.0.0-ts-fallback',
    }));
  }

  computeSimilarity(
    a: number[],
    b: number[],
    signal?: AbortSignal
  ): Promise<SimilarityFullResult> {
    const arrA = new Float64Array(a);
    const arrB = new Float64Array(b);
    return this.callWorker(
      'similarity',
      { a: arrA, b: arrB },
      [arrA.buffer, arrB.buffer],
      signal,
      () => fallbackComputeSimilarity(a, b)
    );
  }

  inspectVector(
    values: number[],
    label = 'Vector',
    signal?: AbortSignal
  ): Promise<VectorInspectCoreResult> {
    const arr = new Float64Array(values);
    return this.callWorker(
      'inspectVector',
      { values: arr, label },
      [arr.buffer],
      signal,
      () => fallbackInspectVector(values, label)
    );
  }

  searchNeighborsFlat(
    query: number[],
    matrix: Float64Array,
    dim: number,
    metric: string,
    topK: number,
    signal?: AbortSignal
  ): Promise<FlatNeighborRankResult[]> {
    const qArr = new Float64Array(query);
    const mCopy = new Float64Array(matrix);
    return this.callWorker(
      'searchNeighbors',
      { query: qArr, matrix: mCopy, dim, metric, topK },
      [qArr.buffer, mCopy.buffer],
      signal,
      () => fallbackSearchNeighborsFlat(query, matrix, dim, metric, topK)
    );
  }

  pairwiseMatrixFlat(
    matrix: Float64Array,
    n: number,
    dim: number,
    metric: string,
    signal?: AbortSignal
  ): Promise<Float64Array> {
    const mCopy = new Float64Array(matrix);
    return this.callWorker(
      'pairwiseMatrix',
      { matrix: mCopy, n, dim, metric },
      [mCopy.buffer],
      signal,
      () => fallbackPairwiseMatrixFlat(matrix, n, dim, metric)
    );
  }

  numericProfile(
    values: Float64Array,
    bins: number,
    signal?: AbortSignal
  ): Promise<NumericProfileResult> {
    const copy = new Float64Array(values);
    return this.callWorker(
      'numericProfile',
      { values: copy, bins },
      [copy.buffer],
      signal,
      () => fallbackNumericProfile(values, bins)
    );
  }

  correlationMatrix(
    columnsFlat: Float64Array,
    nCols: number,
    nRows: number,
    method: 'pearson' | 'spearman',
    signal?: AbortSignal
  ): Promise<(number | null)[][]> {
    const copy = new Float64Array(columnsFlat);
    return this.callWorker(
      'correlationMatrix',
      { columnsFlat: copy, nCols, nRows, method },
      [copy.buffer],
      signal,
      () => fallbackCorrelationMatrix(columnsFlat, nCols, nRows, method)
    );
  }

  pcaProject(
    matrix: Float64Array,
    nSamples: number,
    dim: number,
    nComponents: number,
    signal?: AbortSignal
  ): Promise<PcaCoreResult> {
    const copy = new Float64Array(matrix);
    return this.callWorker(
      'pcaProject',
      { matrix: copy, nSamples, dim, nComponents },
      [copy.buffer],
      signal,
      () => fallbackPcaProject(matrix, nSamples, dim, nComponents)
    );
  }

  kmeansCluster(
    matrix: Float64Array,
    nSamples: number,
    dim: number,
    nClusters: number,
    signal?: AbortSignal
  ): Promise<KMeansCoreResult> {
    const copy = new Float64Array(matrix);
    return this.callWorker(
      'kmeansCluster',
      { matrix: copy, nSamples, dim, nClusters },
      [copy.buffer],
      signal,
      () => fallbackKmeansCluster(matrix, nSamples, dim, nClusters)
    );
  }

  embedTextsHash128(texts: string[], signal?: AbortSignal): Promise<Float32Array> {
    return this.callWorker(
      'embedTextsHash128',
      { texts },
      [],
      signal,
      () => fallbackEmbedTextsHash128(texts)
    );
  }

  chunkText(
    text: string,
    chunkSize: number,
    chunkOverlap: number,
    signal?: AbortSignal
  ): Promise<TextChunkCore[]> {
    return this.callWorker(
      'chunkText',
      { text, chunkSize, chunkOverlap },
      [],
      signal,
      () => fallbackChunkText(text, chunkSize, chunkOverlap)
    );
  }

  tsneProject(
    matrix: Float64Array,
    nSamples: number,
    dim: number,
    nComponents: number,
    perplexity: number,
    signal?: AbortSignal
  ): Promise<{ coordinates: number[]; effectivePerplexity: number }> {
    const copy = new Float64Array(matrix);
    return this.callWorker(
      'tsneProject',
      { matrix: copy, nSamples, dim, nComponents, perplexity },
      [copy.buffer],
      signal,
      () => runTsneInWorker(matrix, nSamples, dim, nComponents, perplexity)
    );
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}

export const computeClient = new ComputeClient();
