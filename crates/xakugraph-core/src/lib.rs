//! XakuGraph Core
//! High-performance mathematical, statistical, projection, and text primitives for XakuGraph.

pub mod error;
pub mod projection;
pub mod stats;
pub mod text;
pub mod vector;

pub use error::VectorError;
pub use projection::{compute_kmeans, compute_pca, ClusterSummaryCore, KMeansResult, PcaResult};
pub use stats::{
    compute_correlation_matrix, compute_numeric_profile, BoxPlotStats, CorrelationMethod,
    HistogramBin, NumericColumnProfile,
};
pub use text::{chunk_text_sliding_window, embed_texts_hash128, TextChunk};
pub use vector::{
    compute_similarity_full, cosine_distance, cosine_similarity, dot_product, euclidean_distance,
    inspect_vector, manhattan_distance, norm_l2, normalize, pairwise_matrix_flat,
    rank_nearest_neighbors, rank_nearest_neighbors_flat, FlatNeighborRank, NeighborRank,
    SimilarityMetric, VectorInspectSummary, VectorRecord, VectorSimilarityFull,
};

/// Returns the current version of the XakuGraph core engine.
pub fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_version() {
        assert_eq!(version(), "1.0.0");
    }
}
