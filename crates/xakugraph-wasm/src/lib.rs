use wasm_bindgen::prelude::*;
use xakugraph_core::{
    chunk_text_sliding_window, compute_correlation_matrix, compute_kmeans, compute_numeric_profile,
    compute_pca, compute_similarity_full, embed_texts_hash128, inspect_vector,
    pairwise_matrix_flat, rank_nearest_neighbors_flat, version, CorrelationMethod,
    SimilarityMetric,
};

fn to_js_err(err: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&err.to_string())
}

#[wasm_bindgen]
pub fn wasm_version() -> String {
    version().to_string()
}

#[wasm_bindgen]
pub fn wasm_compute_similarity(a: &[f64], b: &[f64]) -> Result<String, JsValue> {
    let res = compute_similarity_full(a, b).map_err(to_js_err)?;
    serde_json::to_string(&res).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_inspect_vector(values: &[f64], label: &str) -> Result<String, JsValue> {
    let res = inspect_vector(values, label).map_err(to_js_err)?;
    serde_json::to_string(&res).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_search_neighbors_flat(
    query: &[f64],
    matrix: &[f64],
    dim: usize,
    metric: &str,
    top_k: usize,
) -> Result<String, JsValue> {
    let m = SimilarityMetric::parse(metric).map_err(to_js_err)?;
    let res = rank_nearest_neighbors_flat(query, matrix, dim, m, top_k).map_err(to_js_err)?;
    serde_json::to_string(&res).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_pairwise_matrix_flat(
    matrix: &[f64],
    n: usize,
    dim: usize,
    metric: &str,
) -> Result<Vec<f64>, JsValue> {
    let m = SimilarityMetric::parse(metric).map_err(to_js_err)?;
    pairwise_matrix_flat(matrix, n, dim, m).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_numeric_profile(values: &[f64], bins: usize) -> Result<String, JsValue> {
    let res = compute_numeric_profile(values, bins);
    serde_json::to_string(&res).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_correlation_matrix(
    columns_flat: &[f64],
    n_cols: usize,
    n_rows: usize,
    method: &str,
) -> Result<String, JsValue> {
    if n_cols == 0 {
        return Ok("[]".to_string());
    }
    if columns_flat.len() != n_cols * n_rows {
        return Err(to_js_err(format!(
            "Column matrix length {} does not match n_cols ({n_cols}) * n_rows ({n_rows})",
            columns_flat.len()
        )));
    }
    let m = CorrelationMethod::parse(method).map_err(to_js_err)?;
    let cols: Vec<&[f64]> = (0..n_cols)
        .map(|c| &columns_flat[c * n_rows..(c + 1) * n_rows])
        .collect();
    let res = compute_correlation_matrix(&cols, m).map_err(to_js_err)?;
    serde_json::to_string(&res).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_pca_project(
    matrix: &[f64],
    n_samples: usize,
    dim: usize,
    n_components: usize,
) -> Result<String, JsValue> {
    let res = compute_pca(matrix, n_samples, dim, n_components).map_err(to_js_err)?;
    serde_json::to_string(&res).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_kmeans_cluster(
    matrix: &[f64],
    n_samples: usize,
    dim: usize,
    n_clusters: usize,
) -> Result<String, JsValue> {
    let res = compute_kmeans(matrix, n_samples, dim, n_clusters, 42).map_err(to_js_err)?;
    serde_json::to_string(&res).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn wasm_embed_texts_hash128(texts_json: &str) -> Result<Vec<f32>, JsValue> {
    let texts: Vec<String> = serde_json::from_str(texts_json).map_err(to_js_err)?;
    let refs: Vec<&str> = texts.iter().map(String::as_str).collect();
    Ok(embed_texts_hash128(&refs))
}

#[wasm_bindgen]
pub fn wasm_chunk_text(
    text: &str,
    chunk_size: usize,
    chunk_overlap: usize,
) -> Result<String, JsValue> {
    let res = chunk_text_sliding_window(text, chunk_size, chunk_overlap).map_err(to_js_err)?;
    serde_json::to_string(&res).map_err(to_js_err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_wasm_exports_core_parity() {
        assert_eq!(wasm_version(), "1.0.0");

        let sim = compute_similarity_full(&[1.0, 0.0], &[0.0, 1.0]).unwrap();
        let json = serde_json::to_string(&sim).unwrap();
        assert!(json.contains("\"angle_degrees\":90.0"));

        let chunks = chunk_text_sliding_window("hello world from wasm", 10, 2).unwrap();
        assert!(!chunks.is_empty());

        let emb = embed_texts_hash128(&["vector search", "cosine distance"]);
        assert_eq!(emb.len(), 256);
    }
}
