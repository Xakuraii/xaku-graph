use std::env;
use xakugraph_core::{
    chunk_text_sliding_window, compute_correlation_matrix, compute_numeric_profile, compute_pca,
    compute_similarity_full, inspect_vector, pairwise_matrix_flat, rank_nearest_neighbors_flat,
    CorrelationMethod, SimilarityMetric,
};

fn main() {
    // Reads JSON fixture from stdin or uses deterministic payload to print computed results
    let args: Vec<String> = env::args().collect();
    if args.get(1).map(|s| s.as_str()) != Some("--run") {
        eprintln!("Usage: parity_dump --run");
        std::process::exit(1);
    }

    let a = [1.0, 2.0, 3.0, 4.0];
    let b = [2.0, 3.0, 4.0, 5.0];
    let sim = compute_similarity_full(&a, &b).unwrap();
    let sim_zero = compute_similarity_full(&[0.0, 0.0], &[1.0, 2.0]).unwrap();
    let insp = inspect_vector(&[0.0, 3.0, 4.0], "v").unwrap();

    let query = [0.82, 0.45, 0.18, 0.88];
    let cands = [
        0.85, 0.42, 0.15, 0.90, // 0
        0.80, 0.48, 0.20, 0.84, // 1
        -0.60, -0.45, 0.75, -0.50, // 2
    ];
    let search =
        rank_nearest_neighbors_flat(&query, &cands, 4, SimilarityMetric::CosineSimilarity, 3)
            .unwrap();
    let matrix = pairwise_matrix_flat(&cands, 3, 4, SimilarityMetric::EuclideanDistance).unwrap();

    let col1 = [5.1, 4.9, 4.7, 4.6, 5.0, 7.0, 6.4, 6.9, 6.3, 100.0];
    let col2 = [3.5, 3.0, 3.2, 3.1, 3.6, 3.2, 3.2, 3.1, 3.3, 2.0];
    let prof = compute_numeric_profile(&col1, 5);
    let pearson = compute_correlation_matrix(&[&col1, &col2], CorrelationMethod::Pearson).unwrap();
    let spearman =
        compute_correlation_matrix(&[&col1, &col2], CorrelationMethod::Spearman).unwrap();

    let pca_mat = [
        1.0, 0.0, 2.0, 1.0, // 0
        2.0, 1.0, 4.0, 0.0, // 1
        -1.0, 2.0, -2.0, 3.0, // 2
        -2.0, -3.0, -4.0, -4.0, // 3
    ];
    let pca = compute_pca(&pca_mat, 4, 4, 2).unwrap();
    let chunks = chunk_text_sliding_window(
        "XakuGraph is a local-first Data and AI Visualization Studio engineered around strict privacy boundaries.",
        35,
        8,
    )
    .unwrap();

    let out = serde_json::json!({
        "sim": sim,
        "sim_zero": sim_zero,
        "insp": insp,
        "search": search,
        "matrix": matrix,
        "profile": prof,
        "pearson": pearson,
        "spearman": spearman,
        "pca": pca,
        "chunks": chunks,
    });
    println!("{}", serde_json::to_string(&out).unwrap());
}
