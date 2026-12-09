#[cfg(feature = "parallel")]
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use crate::error::VectorError;

/// A named vector record with an identifier and high-dimensional components.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VectorRecord {
    pub id: String,
    pub values: Vec<f64>,
}

impl VectorRecord {
    pub fn new(id: impl Into<String>, values: Vec<f64>) -> Self {
        Self {
            id: id.into(),
            values,
        }
    }

    pub fn dimension(&self) -> usize {
        self.values.len()
    }
}

/// Validates that a slice is non-empty and contains only finite numbers.
pub fn validate_finite_non_empty(v: &[f64]) -> Result<(), VectorError> {
    if v.is_empty() {
        return Err(VectorError::EmptyVector);
    }
    if v.iter().any(|x| !x.is_finite()) {
        return Err(VectorError::NonFiniteValue);
    }
    Ok(())
}

/// Computes the L2 norm (Euclidean length) of a slice of f64.
pub fn norm_l2(v: &[f64]) -> f64 {
    v.iter().map(|&x| x * x).sum::<f64>().sqrt()
}

/// Normalizes a vector and returns a new unit-length vector.
pub fn normalize(v: &[f64]) -> Result<Vec<f64>, VectorError> {
    validate_finite_non_empty(v)?;
    let norm = norm_l2(v);
    if norm < 1e-12 {
        return Err(VectorError::ZeroMagnitude);
    }
    Ok(v.iter().map(|&x| x / norm).collect())
}

/// Computes the dot product of two vectors.
pub fn dot_product(a: &[f64], b: &[f64]) -> Result<f64, VectorError> {
    validate_finite_non_empty(a)?;
    validate_finite_non_empty(b)?;
    if a.len() != b.len() {
        return Err(VectorError::DimensionMismatch {
            expected: a.len(),
            actual: b.len(),
        });
    }
    Ok(a.iter().zip(b.iter()).map(|(&x, &y)| x * y).sum())
}

/// Computes the Euclidean distance between two vectors.
pub fn euclidean_distance(a: &[f64], b: &[f64]) -> Result<f64, VectorError> {
    validate_finite_non_empty(a)?;
    validate_finite_non_empty(b)?;
    if a.len() != b.len() {
        return Err(VectorError::DimensionMismatch {
            expected: a.len(),
            actual: b.len(),
        });
    }
    let sum_sq: f64 = a
        .iter()
        .zip(b.iter())
        .map(|(&x, &y)| {
            let diff = x - y;
            diff * diff
        })
        .sum();
    Ok(sum_sq.sqrt())
}

/// Computes the cosine similarity between two vectors: dot(a, b) / (|a| * |b|).
pub fn cosine_similarity(a: &[f64], b: &[f64]) -> Result<f64, VectorError> {
    validate_finite_non_empty(a)?;
    validate_finite_non_empty(b)?;
    if a.len() != b.len() {
        return Err(VectorError::DimensionMismatch {
            expected: a.len(),
            actual: b.len(),
        });
    }
    let norm_a = norm_l2(a);
    let norm_b = norm_l2(b);
    if norm_a < 1e-12 || norm_b < 1e-12 {
        return Err(VectorError::ZeroMagnitude);
    }
    let dot: f64 = a.iter().zip(b.iter()).map(|(&x, &y)| x * y).sum();
    let similarity = dot / (norm_a * norm_b);
    Ok(similarity.clamp(-1.0, 1.0))
}

/// Computes the Manhattan (L1) distance between two vectors.
pub fn manhattan_distance(a: &[f64], b: &[f64]) -> Result<f64, VectorError> {
    validate_finite_non_empty(a)?;
    validate_finite_non_empty(b)?;
    if a.len() != b.len() {
        return Err(VectorError::DimensionMismatch {
            expected: a.len(),
            actual: b.len(),
        });
    }
    Ok(a.iter().zip(b.iter()).map(|(&x, &y)| (x - y).abs()).sum())
}

/// Computes the cosine distance (1.0 - cosine_similarity) between two vectors.
pub fn cosine_distance(a: &[f64], b: &[f64]) -> Result<f64, VectorError> {
    Ok(1.0 - cosine_similarity(a, b)?)
}

/// Full pairwise similarity and normalization result matching XakuGraph API schema.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VectorSimilarityFull {
    pub dimension: usize,
    pub cosine_similarity: f64,
    pub cosine_distance: f64,
    pub euclidean_distance: f64,
    pub manhattan_distance: f64,
    pub dot_product: f64,
    pub angle_degrees: f64,
    pub norm_a: f64,
    pub norm_b: f64,
    pub normalized_a: Vec<f64>,
    pub normalized_b: Vec<f64>,
}

/// Computes full pairwise metrics with zero-vector parity (`cos_sim = 0.0`, `angle = 90.0`).
pub fn compute_similarity_full(a: &[f64], b: &[f64]) -> Result<VectorSimilarityFull, VectorError> {
    validate_finite_non_empty(a)?;
    validate_finite_non_empty(b)?;
    if a.len() != b.len() {
        return Err(VectorError::DimensionMismatch {
            expected: a.len(),
            actual: b.len(),
        });
    }

    let mut dot = 0.0_f64;
    let mut sum_sq_a = 0.0_f64;
    let mut sum_sq_b = 0.0_f64;
    let mut sum_sq_diff = 0.0_f64;
    let mut sum_abs_diff = 0.0_f64;

    for (&x, &y) in a.iter().zip(b.iter()) {
        dot += x * y;
        sum_sq_a += x * x;
        sum_sq_b += y * y;
        let diff = x - y;
        sum_sq_diff += diff * diff;
        sum_abs_diff += diff.abs();
    }

    let norm_a = sum_sq_a.sqrt();
    let norm_b = sum_sq_b.sqrt();
    let euclidean = sum_sq_diff.sqrt();

    let (cos_sim, cos_dist, angle_degrees, normalized_a, normalized_b) =
        if norm_a < 1e-12 || norm_b < 1e-12 {
            (0.0, 1.0, 90.0, a.to_vec(), b.to_vec())
        } else {
            let cs = (dot / (norm_a * norm_b)).clamp(-1.0, 1.0);
            let cd = 1.0 - cs;
            let deg = cs.acos().to_degrees();
            let na = a.iter().map(|&x| x / norm_a).collect();
            let nb = b.iter().map(|&x| x / norm_b).collect();
            (cs, cd, deg, na, nb)
        };

    Ok(VectorSimilarityFull {
        dimension: a.len(),
        cosine_similarity: cos_sim,
        cosine_distance: cos_dist,
        euclidean_distance: euclidean,
        manhattan_distance: sum_abs_diff,
        dot_product: dot,
        angle_degrees,
        norm_a,
        norm_b,
        normalized_a,
        normalized_b,
    })
}

/// Summary statistics and normalized values for a single vector.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VectorInspectSummary {
    pub label: String,
    pub dimension: usize,
    pub norm_l2: f64,
    pub norm_l1: f64,
    pub min_value: f64,
    pub max_value: f64,
    pub mean_value: f64,
    pub std_value: f64,
    pub zero_count: usize,
    pub is_unit_normalized: bool,
    pub values: Vec<f64>,
    pub normalized_values: Vec<f64>,
}

/// Inspects a vector's L1/L2 norms, min/max/mean/std, sparsity, and normalized form.
pub fn inspect_vector(values: &[f64], label: &str) -> Result<VectorInspectSummary, VectorError> {
    validate_finite_non_empty(values)?;
    let n = values.len() as f64;
    let mut sum = 0.0_f64;
    let mut sum_sq = 0.0_f64;
    let mut norm_l1 = 0.0_f64;
    let mut min_v = f64::INFINITY;
    let mut max_v = f64::NEG_INFINITY;
    let mut zero_count = 0usize;

    for &x in values {
        sum += x;
        sum_sq += x * x;
        norm_l1 += x.abs();
        if x < min_v {
            min_v = x;
        }
        if x > max_v {
            max_v = x;
        }
        if x.abs() < 1e-12 {
            zero_count += 1;
        }
    }

    let norm_l2 = sum_sq.sqrt();
    let mean_value = sum / n;
    let var = values
        .iter()
        .map(|&x| {
            let d = x - mean_value;
            d * d
        })
        .sum::<f64>()
        / n;
    let std_value = var.sqrt();
    let normalized_values = if norm_l2 >= 1e-12 {
        values.iter().map(|&x| x / norm_l2).collect()
    } else {
        values.to_vec()
    };

    Ok(VectorInspectSummary {
        label: label.to_string(),
        dimension: values.len(),
        norm_l2,
        norm_l1,
        min_value: min_v,
        max_value: max_v,
        mean_value,
        std_value,
        zero_count,
        is_unit_normalized: (norm_l2 - 1.0).abs() < 1e-4,
        values: values.to_vec(),
        normalized_values,
    })
}

/// Supported distance / similarity metrics for nearest-neighbor ranking.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SimilarityMetric {
    CosineSimilarity,
    EuclideanDistance,
    DotProduct,
    ManhattanDistance,
}

impl SimilarityMetric {
    pub fn parse(raw: &str) -> Result<Self, VectorError> {
        match raw {
            "cosine_similarity" | "CosineSimilarity" => Ok(Self::CosineSimilarity),
            "euclidean_distance" | "EuclideanDistance" => Ok(Self::EuclideanDistance),
            "dot_product" | "DotProduct" => Ok(Self::DotProduct),
            "manhattan_distance" | "ManhattanDistance" => Ok(Self::ManhattanDistance),
            _ => Err(VectorError::InvalidParameter(format!(
                "Unsupported similarity metric '{raw}'"
            ))),
        }
    }
}

/// Ranked neighbor result produced by batch vector search.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NeighborRank {
    pub id: String,
    pub score: f64,
    pub cosine_similarity: f64,
    pub euclidean_distance: f64,
    pub dot_product: f64,
    pub manhattan_distance: f64,
}

/// Zero-copy index-based neighbor rank returned by flat-matrix search.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FlatNeighborRank {
    pub rank: usize,
    pub index: usize,
    pub score: f64,
    pub cosine_similarity: f64,
    pub euclidean_distance: f64,
    pub dot_product: f64,
    pub manhattan_distance: f64,
}

#[inline]
fn score_pair(query: &[f64], query_norm: f64, cand: &[f64]) -> (f64, f64, f64, f64) {
    let mut dot = 0.0_f64;
    let mut cand_sq = 0.0_f64;
    let mut euc_sq = 0.0_f64;
    let mut man = 0.0_f64;

    for (&q, &c) in query.iter().zip(cand.iter()) {
        dot += q * c;
        cand_sq += c * c;
        let diff = q - c;
        euc_sq += diff * diff;
        man += diff.abs();
    }

    let cand_norm = cand_sq.sqrt();
    let cos = if query_norm >= 1e-12 && cand_norm >= 1e-12 {
        (dot / (query_norm * cand_norm)).clamp(-1.0, 1.0)
    } else {
        0.0
    };
    (cos, euc_sq.sqrt(), dot, man)
}

#[inline]
fn round_6(v: f64) -> f64 {
    (v * 1_000_000.0).round() / 1_000_000.0
}

/// Ranks candidate `VectorRecord` items against a `query` vector using original high-dim coordinates.
pub fn rank_nearest_neighbors(
    query: &[f64],
    records: &[VectorRecord],
    metric: SimilarityMetric,
) -> Result<Vec<NeighborRank>, VectorError> {
    if query.is_empty() {
        return Err(VectorError::EmptyVector);
    }

    let mut ranked = Vec::with_capacity(records.len());
    for rec in records {
        let cos = cosine_similarity(query, &rec.values)?;
        let euc = euclidean_distance(query, &rec.values)?;
        let dot = dot_product(query, &rec.values)?;
        let man = manhattan_distance(query, &rec.values)?;

        let score = match metric {
            SimilarityMetric::CosineSimilarity => cos,
            SimilarityMetric::EuclideanDistance => euc,
            SimilarityMetric::DotProduct => dot,
            SimilarityMetric::ManhattanDistance => man,
        };

        ranked.push(NeighborRank {
            id: rec.id.clone(),
            score,
            cosine_similarity: cos,
            euclidean_distance: euc,
            dot_product: dot,
            manhattan_distance: man,
        });
    }

    let higher_is_better = matches!(
        metric,
        SimilarityMetric::CosineSimilarity | SimilarityMetric::DotProduct
    );
    ranked.sort_by(|a, b| {
        if higher_is_better {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        } else {
            a.score
                .partial_cmp(&b.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        }
    });

    Ok(ranked)
}

/// High-throughput flat-buffer nearest-neighbor search (zero per-vector heap allocations).
pub fn rank_nearest_neighbors_flat(
    query: &[f64],
    matrix: &[f64],
    dim: usize,
    metric: SimilarityMetric,
    top_k: usize,
) -> Result<Vec<FlatNeighborRank>, VectorError> {
    validate_finite_non_empty(query)?;
    if dim == 0 || query.len() != dim {
        return Err(VectorError::DimensionMismatch {
            expected: dim,
            actual: query.len(),
        });
    }
    if matrix.is_empty() || !matrix.len().is_multiple_of(dim) {
        return Err(VectorError::InvalidParameter(
            "Candidate matrix length must be a non-zero multiple of query dimension".to_string(),
        ));
    }
    if matrix.iter().any(|x| !x.is_finite()) {
        return Err(VectorError::NonFiniteValue);
    }

    let n = matrix.len() / dim;
    let query_norm = norm_l2(query);

    let compute_item = |idx: usize| -> FlatNeighborRank {
        let slice = &matrix[idx * dim..(idx + 1) * dim];
        let (cos, euc, dot, man) = score_pair(query, query_norm, slice);
        let score = match metric {
            SimilarityMetric::CosineSimilarity => cos,
            SimilarityMetric::EuclideanDistance => euc,
            SimilarityMetric::DotProduct => dot,
            SimilarityMetric::ManhattanDistance => man,
        };
        FlatNeighborRank {
            rank: 0,
            index: idx,
            score,
            cosine_similarity: cos,
            euclidean_distance: euc,
            dot_product: dot,
            manhattan_distance: man,
        }
    };

    #[cfg(feature = "parallel")]
    let mut ranked: Vec<FlatNeighborRank> = if n >= 256 {
        (0..n).into_par_iter().map(compute_item).collect()
    } else {
        (0..n).map(compute_item).collect()
    };

    #[cfg(not(feature = "parallel"))]
    let mut ranked: Vec<FlatNeighborRank> = (0..n).map(compute_item).collect();

    let higher_is_better = matches!(
        metric,
        SimilarityMetric::CosineSimilarity | SimilarityMetric::DotProduct
    );
    ranked.sort_by(|a, b| {
        if higher_is_better {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        } else {
            a.score
                .partial_cmp(&b.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        }
    });

    let k = top_k.max(1).min(n);
    ranked.truncate(k);
    for (pos, item) in ranked.iter_mut().enumerate() {
        item.rank = pos + 1;
        item.score = round_6(item.score);
        item.cosine_similarity = round_6(item.cosine_similarity);
        item.euclidean_distance = round_6(item.euclidean_distance);
        item.dot_product = round_6(item.dot_product);
        item.manhattan_distance = round_6(item.manhattan_distance);
    }

    Ok(ranked)
}

/// Computes an N×N symmetric pairwise similarity/distance matrix in flat row-major layout.
pub fn pairwise_matrix_flat(
    matrix: &[f64],
    n: usize,
    dim: usize,
    metric: SimilarityMetric,
) -> Result<Vec<f64>, VectorError> {
    if n == 0 || dim == 0 {
        return Err(VectorError::EmptyVector);
    }
    if matrix.len() != n * dim {
        return Err(VectorError::DimensionMismatch {
            expected: n * dim,
            actual: matrix.len(),
        });
    }
    if matrix.iter().any(|x| !x.is_finite()) {
        return Err(VectorError::NonFiniteValue);
    }

    let norms: Vec<f64> = (0..n)
        .map(|i| norm_l2(&matrix[i * dim..(i + 1) * dim]))
        .collect();

    let compute_row = |i: usize| -> Vec<f64> {
        let row_i = &matrix[i * dim..(i + 1) * dim];
        let mut out_row = vec![0.0_f64; n];
        for j in i..n {
            let row_j = &matrix[j * dim..(j + 1) * dim];
            let val = match metric {
                SimilarityMetric::CosineSimilarity => {
                    if i == j {
                        if norms[i] >= 1e-12 {
                            1.0
                        } else {
                            0.0
                        }
                    } else if norms[i] >= 1e-12 && norms[j] >= 1e-12 {
                        let dot: f64 = row_i.iter().zip(row_j.iter()).map(|(&a, &b)| a * b).sum();
                        (dot / (norms[i] * norms[j])).clamp(-1.0, 1.0)
                    } else {
                        0.0
                    }
                }
                SimilarityMetric::EuclideanDistance => {
                    let sum_sq: f64 = row_i
                        .iter()
                        .zip(row_j.iter())
                        .map(|(&a, &b)| {
                            let d = a - b;
                            d * d
                        })
                        .sum();
                    sum_sq.sqrt()
                }
                SimilarityMetric::DotProduct => {
                    row_i.iter().zip(row_j.iter()).map(|(&a, &b)| a * b).sum()
                }
                SimilarityMetric::ManhattanDistance => row_i
                    .iter()
                    .zip(row_j.iter())
                    .map(|(&a, &b)| (a - b).abs())
                    .sum(),
            };
            out_row[j] = round_6(val);
        }
        out_row
    };

    #[cfg(feature = "parallel")]
    let upper_rows: Vec<Vec<f64>> = if n >= 64 {
        (0..n).into_par_iter().map(compute_row).collect()
    } else {
        (0..n).map(compute_row).collect()
    };

    #[cfg(not(feature = "parallel"))]
    let upper_rows: Vec<Vec<f64>> = (0..n).map(compute_row).collect();

    let mut flat = vec![0.0_f64; n * n];
    for (i, row) in upper_rows.iter().enumerate() {
        for j in i..n {
            let v = row[j];
            flat[i * n + j] = v;
            flat[j * n + i] = v;
        }
    }
    Ok(flat)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_dot_product() {
        let a = [1.0, 2.0, 3.0];
        let b = [4.0, 5.0, 6.0];
        let result = dot_product(&a, &b).unwrap();
        assert_eq!(result, 32.0);
    }

    #[test]
    fn test_euclidean_distance() {
        let a = [0.0, 0.0];
        let b = [3.0, 4.0];
        let dist = euclidean_distance(&a, &b).unwrap();
        assert!((dist - 5.0).abs() < 1e-9);
    }

    #[test]
    fn test_cosine_similarity() {
        let a = [1.0, 0.0];
        let b = [0.0, 1.0];
        assert!((cosine_similarity(&a, &b).unwrap() - 0.0).abs() < 1e-9);

        let c = [2.0, 2.0];
        let d = [5.0, 5.0];
        assert!((cosine_similarity(&c, &d).unwrap() - 1.0).abs() < 1e-9);

        let e = [1.0, 0.0];
        let f = [-1.0, 0.0];
        assert!((cosine_similarity(&e, &f).unwrap() - (-1.0)).abs() < 1e-9);
    }

    #[test]
    fn test_dimension_mismatch_and_non_finite() {
        let a = [1.0, 2.0];
        let b = [1.0, 2.0, 3.0];
        assert_eq!(
            dot_product(&a, &b),
            Err(VectorError::DimensionMismatch {
                expected: 2,
                actual: 3
            })
        );
        assert_eq!(
            dot_product(&[1.0, f64::NAN], &[1.0, 2.0]),
            Err(VectorError::NonFiniteValue)
        );
        assert_eq!(
            compute_similarity_full(&[0.0, 0.0], &[1.0, 2.0])
                .unwrap()
                .angle_degrees,
            90.0
        );
    }

    #[test]
    fn test_normalize_and_inspect() {
        let v = [3.0, 4.0];
        let norm_v = normalize(&v).unwrap();
        assert!((norm_v[0] - 0.6).abs() < 1e-9);
        assert!((norm_v[1] - 0.8).abs() < 1e-9);
        assert!((norm_l2(&norm_v) - 1.0).abs() < 1e-9);

        let inspected = inspect_vector(&[0.0, 3.0, 4.0], "test").unwrap();
        assert_eq!(inspected.zero_count, 1);
        assert!((inspected.norm_l2 - 5.0).abs() < 1e-9);
        assert!((inspected.norm_l1 - 7.0).abs() < 1e-9);
        assert!(!inspected.is_unit_normalized);
    }

    #[test]
    fn test_manhattan_and_cosine_distance() {
        let a = [1.0, 2.0, 3.0];
        let b = [4.0, 0.0, 7.0];
        let l1 = manhattan_distance(&a, &b).unwrap();
        assert!((l1 - 9.0).abs() < 1e-9);

        let cos_dist = cosine_distance(&[1.0, 0.0], &[0.0, 1.0]).unwrap();
        assert!((cos_dist - 1.0).abs() < 1e-9);
    }

    #[test]
    fn test_rank_nearest_neighbors_and_flat() {
        let query = [1.0, 0.0];
        let records = vec![
            VectorRecord::new("orthogonal", vec![0.0, 1.0]),
            VectorRecord::new("aligned", vec![2.0, 0.0]),
            VectorRecord::new("opposite", vec![-1.0, 0.0]),
        ];

        let by_cos =
            rank_nearest_neighbors(&query, &records, SimilarityMetric::CosineSimilarity).unwrap();
        assert_eq!(by_cos[0].id, "aligned");
        assert_eq!(by_cos[1].id, "orthogonal");
        assert_eq!(by_cos[2].id, "opposite");

        let flat = [0.0, 1.0, 2.0, 0.0, -1.0, 0.0];
        let flat_ranked =
            rank_nearest_neighbors_flat(&query, &flat, 2, SimilarityMetric::CosineSimilarity, 2)
                .unwrap();
        assert_eq!(flat_ranked.len(), 2);
        assert_eq!(flat_ranked[0].index, 1);
        assert_eq!(flat_ranked[1].index, 0);
    }

    #[test]
    fn test_pairwise_matrix_flat() {
        let mat = [1.0, 0.0, 0.0, 1.0, 2.0, 0.0];
        let out = pairwise_matrix_flat(&mat, 3, 2, SimilarityMetric::CosineSimilarity).unwrap();
        assert_eq!(out.len(), 9);
        assert!((out[0] - 1.0).abs() < 1e-6);
        assert!((out[1] - 0.0).abs() < 1e-6);
        assert!((out[2] - 1.0).abs() < 1e-6);
        assert!((out[2 * 3] - 1.0).abs() < 1e-6);
    }
}
