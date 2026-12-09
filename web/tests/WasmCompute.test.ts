import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeClient } from '../src/workers/computeClient';
import initWasm, {
  wasm_chunk_text,
  wasm_compute_similarity,
  wasm_correlation_matrix,
  wasm_embed_texts_hash128,
  wasm_inspect_vector,
  wasm_kmeans_cluster,
  wasm_numeric_profile,
  wasm_pairwise_matrix_flat,
  wasm_pca_project,
  wasm_search_neighbors_flat,
  wasm_version,
} from '../src/wasm/pkg/xakugraph_wasm';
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
} from '../src/workers/fallbackMath';

describe('WASM & Worker Compute Numerical Parity', () => {
  it('loads and executes the compiled xakugraph_wasm_bg.wasm binary directly', async () => {
    const wasmPath = path.resolve(__dirname, '../src/wasm/pkg/xakugraph_wasm_bg.wasm');
    const wasmBytes = fs.readFileSync(wasmPath);
    await initWasm({ module_or_path: wasmBytes });

    expect(wasm_version()).toBe('1.0.0');
    const sim = JSON.parse(
      wasm_compute_similarity(new Float64Array([1, 2, 3, 4]), new Float64Array([2, 3, 4, 5]))
    );
    expect(sim.cosine_similarity).toBeCloseTo(40 / Math.sqrt(30 * 54), 6);

    const insp = JSON.parse(wasm_inspect_vector(new Float64Array([0, 3, 4]), 'v'));
    expect(insp.norm_l2).toBeCloseTo(5, 6);

    const search = JSON.parse(
      wasm_search_neighbors_flat(
        new Float64Array([1, 0]),
        new Float64Array([0, 1, 2, 0]),
        2,
        'cosine_similarity',
        2
      )
    );
    expect(search[0].index).toBe(1);

    const pw = wasm_pairwise_matrix_flat(new Float64Array([1, 0, 0, 1]), 2, 2, 'cosine_similarity');
    expect(pw[0]).toBe(1);
    expect(pw[1]).toBe(0);

    const prof = JSON.parse(wasm_numeric_profile(new Float64Array([1, 2, 3, 4, 100]), 4));
    expect(prof.iqr_outlier_count).toBe(1);

    const corr = JSON.parse(
      wasm_correlation_matrix(new Float64Array([1, 2, 2, 10, 10, 20, 20, 30]), 2, 4, 'spearman')
    );
    expect(corr[0][1]).toBe(1);

    const pca = JSON.parse(
      wasm_pca_project(new Float64Array([1, 0, 2, 0, -1, 0, -2, 0]), 4, 2, 2)
    );
    expect(pca.explained_variance_ratio[0]).toBeCloseTo(1, 3);

    const km = JSON.parse(
      wasm_kmeans_cluster(new Float64Array([0, 0, 0.1, 0.1, 10, 10, 10.1, 10.1]), 4, 2, 2)
    );
    expect(km.labels[0]).not.toBe(km.labels[2]);

    const emb = wasm_embed_texts_hash128(JSON.stringify(['vector search', 'vector similarity']));
    expect(emb.length).toBe(256);

    const chunks = JSON.parse(wasm_chunk_text('hello world from xakugraph wasm', 15, 3));
    expect(chunks.length).toBeGreaterThanOrEqual(2);
  });

  it('computes pairwise vector similarity and handles zero vectors & NaN errors', async () => {
    const sim = await computeClient.computeSimilarity([1, 2, 3, 4], [2, 3, 4, 5]);
    expect(sim.dimension).toBe(4);
    expect(sim.dot_product).toBe(40);
    expect(sim.cosine_similarity).toBeCloseTo(40 / Math.sqrt(30 * 54), 6);
    expect(sim.euclidean_distance).toBeCloseTo(2.0, 6);
    expect(sim.manhattan_distance).toBe(4);

    const zero = await computeClient.computeSimilarity([0, 0], [1, 2]);
    expect(zero.cosine_similarity).toBe(0);
    expect(zero.angle_degrees).toBe(90);

    await expect(computeClient.computeSimilarity([1, Number.NaN], [1, 2])).rejects.toThrow();
    await expect(computeClient.computeSimilarity([1, 2], [1, 2, 3])).rejects.toThrow();
    await expect(computeClient.computeSimilarity([], [])).rejects.toThrow();
  });

  it('inspects vectors, ranks nearest neighbors, and builds symmetric pairwise matrices', async () => {
    const insp = await computeClient.inspectVector([0, 3, 4], 'v');
    expect(insp.norm_l2).toBeCloseTo(5, 6);
    expect(insp.norm_l1).toBe(7);
    expect(insp.zero_count).toBe(1);
    expect(insp.is_unit_normalized).toBe(false);

    const matrix = new Float64Array([
      0.85, 0.42, 0.15, 0.9,
      0.8, 0.48, 0.2, 0.84,
      -0.6, -0.45, 0.75, -0.5,
    ]);
    const ranked = await computeClient.searchNeighborsFlat(
      [0.82, 0.45, 0.18, 0.88],
      matrix,
      4,
      'cosine_similarity',
      2
    );
    expect(ranked).toHaveLength(2);
    expect(ranked[0].index).toBe(0);
    expect(ranked[0].rank).toBe(1);

    const pw = await computeClient.pairwiseMatrixFlat(matrix, 3, 4, 'euclidean_distance');
    expect(pw.length).toBe(9);
    expect(pw[0]).toBe(0);
    expect(pw[1]).toBeCloseTo(pw[3], 6);
  });

  it('computes numeric profiles, outliers, and Pearson/Spearman correlations with ties', async () => {
    const vals = new Float64Array([1, 2, 2, 3, 3, 3, 4, 4, 100, Number.NaN]);
    const prof = await computeClient.numericProfile(vals, 5);
    expect(prof.non_null_count).toBe(9);
    expect(prof.iqr_outlier_count).toBe(1);
    expect(prof.histogram.reduce((acc, b) => acc + b.count, 0)).toBe(9);

    const cols = new Float64Array([
      1, 2, 2, 10, 100,
      10, 20, 20, 30, 40,
      1, 1, 1, 1, 1,
    ]);
    const spearman = await computeClient.correlationMatrix(cols, 3, 5, 'spearman');
    expect(spearman[0][1]).toBe(1);
    expect(spearman[0][2]).toBeNull();

    const pearson = fallbackCorrelationMatrix(cols, 3, 5, 'pearson');
    expect(pearson[0][0]).toBe(1);
    expect(pearson[0][1]).toBeGreaterThan(0.7);
  });

  it('computes PCA, K-Means, deterministic hash128 embeddings, and chunking', async () => {
    const mat = new Float64Array([
      1, 0, 2, 1,
      2, 1, 4, 0,
      -1, 2, -2, 3,
      -2, -3, -4, -4,
    ]);
    const pca = await computeClient.pcaProject(mat, 4, 4, 2);
    expect(pca.coordinates).toHaveLength(8);
    expect(pca.explained_variance_ratio.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1.0001);

    const km = await computeClient.kmeansCluster(
      new Float64Array([0, 0, 0.1, 0.1, 10, 10, 10.1, 10.1]),
      4,
      2,
      2
    );
    expect(km.labels[0]).toBe(km.labels[1]);
    expect(km.labels[2]).toBe(km.labels[3]);
    expect(km.labels[0]).not.toBe(km.labels[2]);

    const emb = await computeClient.embedTextsHash128([
      'Polars DataFrame engine',
      'Polars DataFrame analytics',
    ]);
    expect(emb).toHaveLength(256);
    let norm0 = 0;
    for (let i = 0; i < 128; i++) norm0 += emb[i] * emb[i];
    expect(Math.sqrt(norm0)).toBeCloseTo(1, 5);

    const chunks = await computeClient.chunkText(
      'XakuGraph is a local-first Data and AI Visualization Studio engineered around privacy.',
      30,
      8
    );
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    // Direct sync fallback sanity
    expect(fallbackComputeSimilarity([1, 0], [0, 1]).cosine_similarity).toBe(0);
    expect(fallbackInspectVector([1, 0]).is_unit_normalized).toBe(true);
    expect(fallbackSearchNeighborsFlat([1, 0], [1, 0, 0, 1], 2, 'dot_product', 1)[0].index).toBe(0);
    expect(fallbackPairwiseMatrixFlat([1, 0, 0, 1], 2, 2, 'cosine_similarity')[1]).toBe(0);
    expect(fallbackNumericProfile([5, 5, 5], 5).histogram).toHaveLength(1);
    expect(fallbackPcaProject([1, 2, 3, 4], 2, 2, 2).n_samples).toBe(2);
    expect(fallbackKmeansCluster([1, 1, 2, 2], 2, 2, 1).summaries[0].count).toBe(2);
    expect(fallbackEmbedTextsHash128(['hello world']).length).toBe(128);
    expect(fallbackChunkText('hello world from xakugraph', 12, 3).length).toBeGreaterThan(1);
  });
});
