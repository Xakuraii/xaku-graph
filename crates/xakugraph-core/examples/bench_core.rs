use std::time::Instant;

use xakugraph_core::{
    compute_correlation_matrix, compute_kmeans, compute_numeric_profile, compute_pca,
    compute_similarity_full, embed_texts_hash128, pairwise_matrix_flat,
    rank_nearest_neighbors_flat, CorrelationMethod, SimilarityMetric,
};

fn lcg_vec(seed: &mut u64, len: usize) -> Vec<f64> {
    let mut out = Vec::with_capacity(len);
    for _ in 0..len {
        *seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        let u = ((*seed >> 33) as f64) / (u32::MAX as f64) * 2.0 - 1.0;
        out.push(u);
    }
    out
}

fn bench_ms<F: FnMut()>(mut f: F, iters: usize) -> f64 {
    f(); // warmup
    let mut best = f64::INFINITY;
    let mut sum = 0.0;
    for _ in 0..iters {
        let t0 = Instant::now();
        f();
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        if ms < best {
            best = ms;
        }
        sum += ms;
    }
    let _ = best;
    sum / iters as f64
}

fn main() {
    let mut seed = 42u64;
    let pairs_a: Vec<Vec<f64>> = (0..2_000).map(|_| lcg_vec(&mut seed, 128)).collect();
    let pairs_b: Vec<Vec<f64>> = (0..2_000).map(|_| lcg_vec(&mut seed, 128)).collect();

    let sim_ms = bench_ms(
        || {
            for (a, b) in pairs_a.iter().zip(pairs_b.iter()) {
                std::hint::black_box(compute_similarity_full(a, b).unwrap());
            }
        },
        5,
    );

    let q128 = lcg_vec(&mut seed, 128);
    let mat_10k_128 = lcg_vec(&mut seed, 10_000 * 128);
    let search_128_ms = bench_ms(
        || {
            std::hint::black_box(
                rank_nearest_neighbors_flat(
                    &q128,
                    &mat_10k_128,
                    128,
                    SimilarityMetric::CosineSimilarity,
                    10,
                )
                .unwrap(),
            );
        },
        5,
    );

    let q384 = lcg_vec(&mut seed, 384);
    let mat_10k_384 = lcg_vec(&mut seed, 10_000 * 384);
    let search_384_ms = bench_ms(
        || {
            std::hint::black_box(
                rank_nearest_neighbors_flat(
                    &q384,
                    &mat_10k_384,
                    384,
                    SimilarityMetric::CosineSimilarity,
                    10,
                )
                .unwrap(),
            );
        },
        5,
    );

    let mat_200_128 = &mat_10k_128[..200 * 128];
    let matrix_ms = bench_ms(
        || {
            std::hint::black_box(
                pairwise_matrix_flat(mat_200_128, 200, 128, SimilarityMetric::CosineSimilarity)
                    .unwrap(),
            );
        },
        5,
    );

    let mat_500_128 = &mat_10k_128[..500 * 128];
    let pca2_ms = bench_ms(
        || {
            std::hint::black_box(compute_pca(mat_500_128, 500, 128, 2).unwrap());
        },
        5,
    );
    let kmeans_ms = bench_ms(
        || {
            std::hint::black_box(compute_kmeans(mat_500_128, 500, 128, 5, 42).unwrap());
        },
        5,
    );

    let col_data: Vec<Vec<f64>> = (0..8).map(|_| lcg_vec(&mut seed, 50_000)).collect();
    let col_refs: Vec<&[f64]> = col_data.iter().map(|c| c.as_slice()).collect();
    let spearman_ms = bench_ms(
        || {
            std::hint::black_box(
                compute_correlation_matrix(&col_refs, CorrelationMethod::Spearman).unwrap(),
            );
        },
        3,
    );
    let profile_ms = bench_ms(
        || {
            for c in &col_refs {
                std::hint::black_box(compute_numeric_profile(c, 15));
            }
        },
        3,
    );

    let texts: Vec<String> = (0..500)
        .map(|i| format!("XakuGraph local-first vector analytics sentence number {i}"))
        .collect();
    let text_refs: Vec<&str> = texts.iter().map(|s| s.as_str()).collect();
    let embed_ms = bench_ms(
        || {
            std::hint::black_box(embed_texts_hash128(&text_refs));
        },
        5,
    );

    println!(
        "{{\n  \"similarity_2k_128d_ms\": {sim_ms:.3},\n  \"search_10k_128d_ms\": {search_128_ms:.3},\n  \"search_10k_384d_ms\": {search_384_ms:.3},\n  \"pairwise_matrix_200_128d_ms\": {matrix_ms:.3},\n  \"pca_2d_500_128d_ms\": {pca2_ms:.3},\n  \"kmeans_5_500_128d_ms\": {kmeans_ms:.3},\n  \"correlations_spearman_50k_8cols_ms\": {spearman_ms:.3},\n  \"numeric_profile_50k_8cols_ms\": {profile_ms:.3},\n  \"hash_128_500_texts_ms\": {embed_ms:.3}\n}}"
    );
}
