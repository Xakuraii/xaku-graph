/**
 * Pure TypeScript fallback implementations matching `xakugraph-core` / `xakugraph-wasm`
 * numerically for JSDOM test environments or restricted CSP contexts where WASM cannot instantiate.
 */

export interface SimilarityFullResult {
  dimension: number;
  cosine_similarity: number;
  cosine_distance: number;
  euclidean_distance: number;
  manhattan_distance: number;
  dot_product: number;
  angle_degrees: number;
  norm_a: number;
  norm_b: number;
  normalized_a: number[];
  normalized_b: number[];
}

export interface VectorInspectCoreResult {
  label: string;
  dimension: number;
  norm_l2: number;
  norm_l1: number;
  min_value: number;
  max_value: number;
  mean_value: number;
  std_value: number;
  zero_count: number;
  is_unit_normalized: boolean;
  values: number[];
  normalized_values: number[];
}

export interface FlatNeighborRankResult {
  rank: number;
  index: number;
  score: number;
  cosine_similarity: number;
  euclidean_distance: number;
  dot_product: number;
  manhattan_distance: number;
}

export interface NumericProfileResult {
  non_null_count: number;
  min_value: number | null;
  max_value: number | null;
  mean_value: number | null;
  median_value: number | null;
  std_value: number | null;
  q1_value: number | null;
  q3_value: number | null;
  iqr_outlier_count: number;
  zscore_outlier_count: number;
  histogram: Array<{ start: number; end: number; count: number }>;
  boxplot: {
    min: number;
    q1: number;
    median: number;
    q3: number;
    max: number;
    iqr: number;
    lower_fence: number;
    upper_fence: number;
    outlier_count: number;
    sample_outliers: number[];
  } | null;
}

export interface PcaCoreResult {
  coordinates: number[];
  explained_variance_ratio: number[];
  n_samples: number;
  n_components: number;
}

export interface KMeansCoreResult {
  labels: number[];
  summaries: Array<{ cluster_id: number; count: number; percentage: number }>;
}

export interface TextChunkCore {
  chunk_index: number;
  content: string;
  char_count: number;
  char_start: number;
  char_end: number;
}

function assertFiniteArray(arr: ArrayLike<number>, label = 'Vector'): void {
  if (arr.length === 0) {
    throw new Error(`${label} cannot be empty`);
  }
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) {
      throw new Error(`${label} contains NaN or infinite values`);
    }
  }
}

function round6(v: number): number {
  return Math.round(v * 1_000_000) / 1_000_000;
}

export function fallbackComputeSimilarity(
  a: ArrayLike<number>,
  b: ArrayLike<number>
): SimilarityFullResult {
  assertFiniteArray(a, 'Vector A');
  assertFiniteArray(b, 'Vector B');
  if (a.length !== b.length) {
    throw new Error(`Vector dimension mismatch: ${a.length} vs ${b.length}`);
  }

  let dot = 0;
  let sqA = 0;
  let sqB = 0;
  let sqDiff = 0;
  let absDiff = 0;
  const aList = Array.from(a);
  const bList = Array.from(b);

  for (let i = 0; i < aList.length; i++) {
    const x = aList[i];
    const y = bList[i];
    dot += x * y;
    sqA += x * x;
    sqB += y * y;
    const d = x - y;
    sqDiff += d * d;
    absDiff += Math.abs(d);
  }

  const normA = Math.sqrt(sqA);
  const normB = Math.sqrt(sqB);
  const euclidean = Math.sqrt(sqDiff);

  if (normA < 1e-12 || normB < 1e-12) {
    return {
      dimension: aList.length,
      cosine_similarity: 0,
      cosine_distance: 1,
      euclidean_distance: euclidean,
      manhattan_distance: absDiff,
      dot_product: dot,
      angle_degrees: 90,
      norm_a: normA,
      norm_b: normB,
      normalized_a: aList,
      normalized_b: bList,
    };
  }

  const cos = Math.max(-1, Math.min(1, dot / (normA * normB)));
  return {
    dimension: aList.length,
    cosine_similarity: cos,
    cosine_distance: 1 - cos,
    euclidean_distance: euclidean,
    manhattan_distance: absDiff,
    dot_product: dot,
    angle_degrees: (Math.acos(cos) * 180) / Math.PI,
    norm_a: normA,
    norm_b: normB,
    normalized_a: aList.map((x) => x / normA),
    normalized_b: bList.map((x) => x / normB),
  };
}

export function fallbackInspectVector(
  values: ArrayLike<number>,
  label = 'Vector'
): VectorInspectCoreResult {
  assertFiniteArray(values, label);
  const arr = Array.from(values);
  const n = arr.length;
  let sum = 0;
  let sq = 0;
  let l1 = 0;
  let minV = Infinity;
  let maxV = -Infinity;
  let zeroCount = 0;

  for (const x of arr) {
    sum += x;
    sq += x * x;
    l1 += Math.abs(x);
    if (x < minV) minV = x;
    if (x > maxV) maxV = x;
    if (Math.abs(x) < 1e-12) zeroCount += 1;
  }

  const normL2 = Math.sqrt(sq);
  const mean = sum / n;
  let varSum = 0;
  for (const x of arr) {
    const d = x - mean;
    varSum += d * d;
  }

  return {
    label,
    dimension: n,
    norm_l2: normL2,
    norm_l1: l1,
    min_value: minV,
    max_value: maxV,
    mean_value: mean,
    std_value: Math.sqrt(varSum / n),
    zero_count: zeroCount,
    is_unit_normalized: Math.abs(normL2 - 1) < 1e-4,
    values: arr,
    normalized_values: normL2 >= 1e-12 ? arr.map((x) => x / normL2) : arr,
  };
}

export function fallbackSearchNeighborsFlat(
  query: ArrayLike<number>,
  matrix: ArrayLike<number>,
  dim: number,
  metric: string,
  topK: number
): FlatNeighborRankResult[] {
  assertFiniteArray(query, 'Query vector');
  assertFiniteArray(matrix, 'Candidate matrix');
  if (dim <= 0 || query.length !== dim || matrix.length % dim !== 0) {
    throw new Error('Vector dimension mismatch in neighbor search');
  }
  const n = matrix.length / dim;
  let qSq = 0;
  for (let d = 0; d < dim; d++) qSq += query[d] * query[d];
  const qNorm = Math.sqrt(qSq);

  const items: FlatNeighborRankResult[] = [];
  for (let i = 0; i < n; i++) {
    const base = i * dim;
    let dot = 0;
    let cSq = 0;
    let eucSq = 0;
    let man = 0;
    for (let d = 0; d < dim; d++) {
      const q = query[d];
      const c = matrix[base + d];
      dot += q * c;
      cSq += c * c;
      const diff = q - c;
      eucSq += diff * diff;
      man += Math.abs(diff);
    }
    const cNorm = Math.sqrt(cSq);
    const cos =
      qNorm >= 1e-12 && cNorm >= 1e-12 ? Math.max(-1, Math.min(1, dot / (qNorm * cNorm))) : 0;
    const euc = Math.sqrt(eucSq);
    const score =
      metric === 'cosine_similarity'
        ? cos
        : metric === 'euclidean_distance'
        ? euc
        : metric === 'dot_product'
        ? dot
        : man;

    items.push({
      rank: 0,
      index: i,
      score,
      cosine_similarity: cos,
      euclidean_distance: euc,
      dot_product: dot,
      manhattan_distance: man,
    });
  }

  const higher = metric === 'cosine_similarity' || metric === 'dot_product';
  items.sort((a, b) => (higher ? b.score - a.score : a.score - b.score));
  return items.slice(0, Math.max(1, Math.min(topK, n))).map((item, idx) => ({
    ...item,
    rank: idx + 1,
    score: round6(item.score),
    cosine_similarity: round6(item.cosine_similarity),
    euclidean_distance: round6(item.euclidean_distance),
    dot_product: round6(item.dot_product),
    manhattan_distance: round6(item.manhattan_distance),
  }));
}

export function fallbackPairwiseMatrixFlat(
  matrix: ArrayLike<number>,
  n: number,
  dim: number,
  metric: string
): Float64Array {
  assertFiniteArray(matrix, 'Vectors');
  const out = new Float64Array(n * n);
  const norms = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sq = 0;
    for (let d = 0; d < dim; d++) {
      const v = matrix[i * dim + d];
      sq += v * v;
    }
    norms[i] = Math.sqrt(sq);
  }

  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let val = 0;
      if (metric === 'cosine_similarity') {
        if (i === j) {
          val = norms[i] >= 1e-12 ? 1 : 0;
        } else if (norms[i] >= 1e-12 && norms[j] >= 1e-12) {
          let dot = 0;
          for (let d = 0; d < dim; d++) dot += matrix[i * dim + d] * matrix[j * dim + d];
          val = Math.max(-1, Math.min(1, dot / (norms[i] * norms[j])));
        }
      } else if (metric === 'euclidean_distance') {
        let sq = 0;
        for (let d = 0; d < dim; d++) {
          const diff = matrix[i * dim + d] - matrix[j * dim + d];
          sq += diff * diff;
        }
        val = Math.sqrt(sq);
      } else if (metric === 'dot_product') {
        for (let d = 0; d < dim; d++) val += matrix[i * dim + d] * matrix[j * dim + d];
      } else {
        for (let d = 0; d < dim; d++) val += Math.abs(matrix[i * dim + d] - matrix[j * dim + d]);
      }
      const r = round6(val);
      out[i * n + j] = r;
      out[j * n + i] = r;
    }
  }
  return out;
}

function quantileSorted(sorted: number[], p: number): number {
  if (sorted.length === 1) return sorted[0];
  const idx = p * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function fallbackNumericProfile(
  values: ArrayLike<number>,
  bins: number
): NumericProfileResult {
  const finite: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (Number.isFinite(values[i])) finite.push(values[i]);
  }
  const n = finite.length;
  if (n === 0) {
    return {
      non_null_count: 0,
      min_value: null,
      max_value: null,
      mean_value: null,
      median_value: null,
      std_value: null,
      q1_value: null,
      q3_value: null,
      iqr_outlier_count: 0,
      zscore_outlier_count: 0,
      histogram: [],
      boxplot: null,
    };
  }
  const sorted = [...finite].sort((a, b) => a - b);
  const minV = sorted[0];
  const maxV = sorted[n - 1];
  const q1 = quantileSorted(sorted, 0.25);
  const median = quantileSorted(sorted, 0.5);
  const q3 = quantileSorted(sorted, 0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;

  let sum = 0;
  for (const v of finite) sum += v;
  const mean = sum / n;
  let varSum = 0;
  for (const v of finite) varSum += (v - mean) ** 2;
  const std = Math.sqrt(varSum / n);

  let iqrOut = 0;
  let zOut = 0;
  const sampleOutliers: number[] = [];
  for (const v of finite) {
    if (v < lowerFence || v > upperFence) {
      iqrOut += 1;
      if (sampleOutliers.length < 50) sampleOutliers.push(v);
    }
    if (std > 1e-12 && Math.abs((v - mean) / std) > 3) zOut += 1;
  }

  const effBins = Math.max(2, Math.min(bins, 100));
  let histogram: Array<{ start: number; end: number; count: number }>;
  if (Math.abs(maxV - minV) <= 1e-12 * Math.max(1, Math.abs(maxV))) {
    histogram = [{ start: minV, end: maxV, count: n }];
  } else {
    const width = (maxV - minV) / effBins;
    const counts = new Array<number>(effBins).fill(0);
    for (const v of finite) {
      const b = Math.min(effBins - 1, Math.floor((v - minV) / width));
      counts[b] += 1;
    }
    histogram = counts.map((count, i) => ({
      start: minV + i * width,
      end: i + 1 === effBins ? maxV : minV + (i + 1) * width,
      count,
    }));
  }

  return {
    non_null_count: n,
    min_value: minV,
    max_value: maxV,
    mean_value: mean,
    median_value: median,
    std_value: std,
    q1_value: q1,
    q3_value: q3,
    iqr_outlier_count: iqrOut,
    zscore_outlier_count: zOut,
    histogram,
    boxplot: {
      min: minV,
      q1,
      median,
      q3,
      max: maxV,
      iqr,
      lower_fence: lowerFence,
      upper_fence: upperFence,
      outlier_count: iqrOut,
      sample_outliers: sampleOutliers,
    },
  };
}

function pearsonPair(x: number[], y: number[]): number | null {
  const n = x.length;
  if (n < 2) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    num += dx * dy;
    sx += dx * dx;
    sy += dy * dy;
  }
  if (Math.sqrt(sx / n) < 1e-12 || Math.sqrt(sy / n) < 1e-12) return null;
  const denom = Math.sqrt(sx * sy);
  if (denom <= 0) return null;
  const r = Math.max(-1, Math.min(1, num / denom));
  return Number.isFinite(r) ? Math.round(r * 10000) / 10000 : null;
}

function averageRanks(vals: number[]): number[] {
  const n = vals.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => vals[a] - vals[b]);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && vals[idx[j]] === vals[idx[i]]) j += 1;
    const avg = 0.5 * (i + 1 + j);
    for (let k = i; k < j; k++) ranks[idx[k]] = avg;
    i = j;
  }
  return ranks;
}

export function fallbackCorrelationMatrix(
  columnsFlat: ArrayLike<number>,
  nCols: number,
  nRows: number,
  method: 'pearson' | 'spearman'
): (number | null)[][] {
  if (nCols === 0) return [];
  const out: (number | null)[][] = Array.from({ length: nCols }, () =>
    new Array<number | null>(nCols).fill(null)
  );
  for (let i = 0; i < nCols; i++) {
    let hasFinite = false;
    for (let r = 0; r < nRows; r++) {
      if (Number.isFinite(columnsFlat[i * nRows + r])) {
        hasFinite = true;
        break;
      }
    }
    out[i][i] = hasFinite ? 1.0 : null;
    for (let j = i + 1; j < nCols; j++) {
      const xi: number[] = [];
      const xj: number[] = [];
      for (let r = 0; r < nRows; r++) {
        const a = columnsFlat[i * nRows + r];
        const b = columnsFlat[j * nRows + r];
        if (Number.isFinite(a) && Number.isFinite(b)) {
          xi.push(a);
          xj.push(b);
        }
      }
      const val =
        method === 'pearson'
          ? pearsonPair(xi, xj)
          : pearsonPair(averageRanks(xi), averageRanks(xj));
      out[i][j] = val;
      out[j][i] = val;
    }
  }
  return out;
}

export function fallbackPcaProject(
  matrix: ArrayLike<number>,
  nSamples: number,
  dim: number,
  nComponents: number
): PcaCoreResult {
  if (nSamples === 0) {
    return { coordinates: [], explained_variance_ratio: [], n_samples: 0, n_components: nComponents };
  }
  if (nSamples === 1) {
    return {
      coordinates: new Array(nComponents).fill(0),
      explained_variance_ratio: new Array(nComponents).fill(0),
      n_samples: 1,
      n_components: nComponents,
    };
  }
  const means = new Float64Array(dim);
  for (let i = 0; i < nSamples; i++) {
    for (let d = 0; d < dim; d++) means[d] += matrix[i * dim + d];
  }
  for (let d = 0; d < dim; d++) means[d] /= nSamples;

  const centered = new Float64Array(nSamples * dim);
  let totalScatter = 0;
  for (let i = 0; i < nSamples; i++) {
    for (let d = 0; d < dim; d++) {
      const v = matrix[i * dim + d] - means[d];
      centered[i * dim + d] = v;
      totalScatter += v * v;
    }
  }

  const maxComp = Math.min(nComponents, nSamples, dim);
  const coords = new Array<number>(nSamples * nComponents).fill(0);
  const ratios: number[] = [];
  if (totalScatter <= 1e-24) {
    return {
      coordinates: coords,
      explained_variance_ratio: new Array(maxComp).fill(0),
      n_samples: nSamples,
      n_components: nComponents,
    };
  }

  // Power iteration with deflation on centered matrix directly (O(k * iters * n * d))
  const residual = new Float64Array(centered);
  let state = 42;
  const nextRand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296 - 0.5;
  };

  const prevVecs: Float64Array[] = [];
  for (let k = 0; k < maxComp; k++) {
    const v = new Float64Array(dim);
    for (let d = 0; d < dim; d++) v[d] = nextRand();
    const orth = (vec: Float64Array) => {
      for (const pv of prevVecs) {
        let dot = 0;
        for (let d = 0; d < dim; d++) dot += vec[d] * pv[d];
        for (let d = 0; d < dim; d++) vec[d] -= dot * pv[d];
      }
      let n2 = 0;
      for (let d = 0; d < dim; d++) n2 += vec[d] * vec[d];
      const nm = Math.sqrt(n2) || 1;
      for (let d = 0; d < dim; d++) vec[d] /= nm;
    };
    orth(v);

    const scores = new Float64Array(nSamples);
    for (let iter = 0; iter < 30; iter++) {
      for (let i = 0; i < nSamples; i++) {
        let s = 0;
        for (let d = 0; d < dim; d++) s += residual[i * dim + d] * v[d];
        scores[i] = s;
      }
      v.fill(0);
      for (let i = 0; i < nSamples; i++) {
        const s = scores[i];
        for (let d = 0; d < dim; d++) v[d] += s * residual[i * dim + d];
      }
      orth(v);
    }

    // Sign flip for deterministic orientation
    let maxAbs = 0;
    let flip = 1;
    for (let d = 0; d < dim; d++) {
      if (Math.abs(v[d]) > maxAbs) {
        maxAbs = Math.abs(v[d]);
        flip = v[d] < 0 ? -1 : 1;
      }
    }
    for (let d = 0; d < dim; d++) v[d] *= flip;

    let eigVal = 0;
    for (let i = 0; i < nSamples; i++) {
      let s = 0;
      for (let d = 0; d < dim; d++) s += centered[i * dim + d] * v[d];
      coords[i * nComponents + k] = s;
      eigVal += s * s;
      for (let d = 0; d < dim; d++) residual[i * dim + d] -= s * v[d];
    }
    prevVecs.push(v);
    ratios.push(Math.round(Math.max(0, Math.min(1, eigVal / totalScatter)) * 10000) / 10000);
  }

  return {
    coordinates: coords,
    explained_variance_ratio: ratios,
    n_samples: nSamples,
    n_components: nComponents,
  };
}

export function fallbackKmeansCluster(
  matrix: ArrayLike<number>,
  nSamples: number,
  dim: number,
  nClusters: number
): KMeansCoreResult {
  if (nSamples === 0 || nClusters <= 0) return { labels: [], summaries: [] };
  const k = Math.max(1, Math.min(nClusters, nSamples, 20));
  if (k === 1) {
    return {
      labels: new Array(nSamples).fill(0),
      summaries: [{ cluster_id: 0, count: nSamples, percentage: 100 }],
    };
  }
  const centroids = new Float64Array(k * dim);
  for (let c = 0; c < k; c++) {
    const srcIdx = Math.floor((c * nSamples) / k);
    for (let d = 0; d < dim; d++) centroids[c * dim + d] = matrix[srcIdx * dim + d];
  }
  const labels = new Array<number>(nSamples).fill(0);
  for (let iter = 0; iter < 50; iter++) {
    let changed = false;
    for (let i = 0; i < nSamples; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        let d2 = 0;
        for (let d = 0; d < dim; d++) {
          const diff = matrix[i * dim + d] - centroids[c * dim + d];
          d2 += diff * diff;
        }
        if (d2 < bestD) {
          bestD = d2;
          bestC = c;
        }
      }
      if (labels[i] !== bestC) {
        labels[i] = bestC;
        changed = true;
      }
    }
    if (!changed && iter > 0) break;
    const sums = new Float64Array(k * dim);
    const counts = new Int32Array(k);
    for (let i = 0; i < nSamples; i++) {
      const c = labels[i];
      counts[c] += 1;
      for (let d = 0; d < dim; d++) sums[c * dim + d] += matrix[i * dim + d];
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        for (let d = 0; d < dim; d++) centroids[c * dim + d] = sums[c * dim + d] / counts[c];
      }
    }
  }
  const counts = new Array<number>(k).fill(0);
  for (const lbl of labels) counts[lbl] += 1;
  const summaries = counts
    .map((count, cluster_id) => ({
      cluster_id,
      count,
      percentage: Math.round((count / nSamples) * 10000) / 100,
    }))
    .filter((s) => s.count > 0);
  return { labels, summaries };
}

function fnv1aHash32(str: string): { bucket: number; sign: number } {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return { bucket: (h >>> 0) & 63, sign: (h & 0x80000000) === 0 ? 1 : -1 };
}

export function fallbackEmbedTextsHash128(texts: string[]): Float32Array {
  const DIM = 128;
  const out = new Float32Array(texts.length * DIM);
  for (let r = 0; r < texts.length; r++) {
    const base = r * DIM;
    const words = texts[r]
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2);
    for (let i = 0; i < words.length; i++) {
      const h1 = fnv1aHash32(words[i]);
      out[base + h1.bucket] += h1.sign;
      if (i + 1 < words.length) {
        const h2 = fnv1aHash32(`${words[i]} ${words[i + 1]}`);
        out[base + h2.bucket] += h2.sign;
      }
    }
    for (const w of words) {
      const padded = ` ${w} `;
      for (let n = 3; n <= 5; n++) {
        for (let s = 0; s <= padded.length - n; s++) {
          const h = fnv1aHash32(padded.slice(s, s + n));
          out[base + 64 + h.bucket] += h.sign;
        }
      }
    }
    let normSq = 0;
    for (let d = 0; d < DIM; d++) normSq += out[base + d] * out[base + d];
    const norm = Math.sqrt(normSq);
    if (norm > 1e-12) {
      for (let d = 0; d < DIM; d++) out[base + d] /= norm;
    }
  }
  return out;
}

export function fallbackChunkText(
  text: string,
  chunkSize: number,
  chunkOverlap: number
): TextChunkCore[] {
  if (chunkSize <= 0 || chunkOverlap >= chunkSize) {
    throw new Error('chunk_overlap must be strictly smaller than chunk_size.');
  }
  const cleaned = text.trim();
  if (!cleaned) return [];
  const chunks: TextChunkCore[] = [];
  let start = 0;
  let idx = 0;
  while (start < cleaned.length) {
    let end = Math.min(cleaned.length, start + chunkSize);
    if (end < cleaned.length) {
      const minSnap = start + Math.max(1, Math.floor(chunkSize / 2));
      const ws = cleaned.lastIndexOf(' ', end - 1);
      if (ws > start && ws >= minSnap) end = ws;
    }
    const slice = cleaned.slice(start, end).trim();
    if (slice) {
      chunks.push({
        chunk_index: idx,
        content: slice,
        char_count: slice.length,
        char_start: start,
        char_end: end,
      });
      idx += 1;
    }
    if (end >= cleaned.length) break;
    start = Math.max(start + 1, end - chunkOverlap);
  }
  return chunks;
}
