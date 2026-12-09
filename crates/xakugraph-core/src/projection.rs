use serde::{Deserialize, Serialize};

use crate::error::VectorError;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PcaResult {
    pub coordinates: Vec<f64>,
    pub explained_variance_ratio: Vec<f64>,
    pub n_samples: usize,
    pub n_components: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ClusterSummaryCore {
    pub cluster_id: usize,
    pub count: usize,
    pub percentage: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct KMeansResult {
    pub labels: Vec<usize>,
    pub summaries: Vec<ClusterSummaryCore>,
}

/// Jacobi symmetric eigensolver returning `(eigenvalues, eigenvectors_row_major)` sorted descending.
/// `matrix` is `n x n` symmetric.
fn jacobi_eigen_symmetric(mut matrix: Vec<f64>, n: usize) -> (Vec<f64>, Vec<f64>) {
    let mut vecs = vec![0.0_f64; n * n];
    for i in 0..n {
        vecs[i * n + i] = 1.0;
    }
    if n <= 1 {
        let val = if n == 1 { matrix[0] } else { 0.0 };
        return (vec![val], vecs);
    }

    let max_sweeps = 64 * n * n;
    let eps = 1e-12;

    for _ in 0..max_sweeps {
        let mut p = 0usize;
        let mut q = 1usize;
        let mut max_off = 0.0_f64;
        for i in 0..n {
            for j in (i + 1)..n {
                let v = matrix[i * n + j].abs();
                if v > max_off {
                    max_off = v;
                    p = i;
                    q = j;
                }
            }
        }
        if max_off < eps {
            break;
        }

        let app = matrix[p * n + p];
        let aqq = matrix[q * n + q];
        let apq = matrix[p * n + q];
        let tau = (aqq - app) / (2.0 * apq);
        let t = if tau >= 0.0 {
            1.0 / (tau + (1.0 + tau * tau).sqrt())
        } else {
            -1.0 / (-tau + (1.0 + tau * tau).sqrt())
        };
        let c = 1.0 / (1.0 + t * t).sqrt();
        let s = t * c;

        matrix[p * n + p] = app - t * apq;
        matrix[q * n + q] = aqq + t * apq;
        matrix[p * n + q] = 0.0;
        matrix[q * n + p] = 0.0;

        for r in 0..n {
            if r == p || r == q {
                continue;
            }
            let arp = matrix[r * n + p];
            let arq = matrix[r * n + q];
            let new_rp = c * arp - s * arq;
            let new_rq = s * arp + c * arq;
            matrix[r * n + p] = new_rp;
            matrix[p * n + r] = new_rp;
            matrix[r * n + q] = new_rq;
            matrix[q * n + r] = new_rq;
        }

        for r in 0..n {
            let vrp = vecs[r * n + p];
            let vrq = vecs[r * n + q];
            vecs[r * n + p] = c * vrp - s * vrq;
            vecs[r * n + q] = s * vrp + c * vrq;
        }
    }

    let mut pairs: Vec<(f64, usize)> = (0..n).map(|i| (matrix[i * n + i], i)).collect();
    pairs.sort_by(|a, b| b.0.total_cmp(&a.0));

    let mut sorted_vals = Vec::with_capacity(n);
    let mut sorted_vecs = vec![0.0_f64; n * n];
    for (col_new, &(eval, col_old)) in pairs.iter().enumerate() {
        sorted_vals.push(eval.max(0.0));
        for r in 0..n {
            sorted_vecs[r * n + col_new] = vecs[r * n + col_old];
        }
    }
    (sorted_vals, sorted_vecs)
}

/// Fast deterministic top-k symmetric eigensolver via block subspace iteration + Rayleigh-Ritz.
/// Used when matrix size `n > 24` to avoid O(n^3) Jacobi sweeps when only k <= 3..8 components are needed.
fn subspace_eigen_top_k(matrix: &[f64], n: usize, k: usize) -> (Vec<f64>, Vec<f64>) {
    let block = (k + 4).min(n);
    let mut q = vec![0.0_f64; n * block];

    // Deterministic seeded initialization + Modified Gram-Schmidt
    let mut rng = 42_u64;
    for r in 0..n {
        for c in 0..block {
            q[r * block + c] = splitmix64(&mut rng) - 0.5;
        }
    }

    let orthonormalize = |mat: &mut [f64], rows: usize, cols: usize| {
        for c in 0..cols {
            for prev in 0..c {
                let mut dot = 0.0_f64;
                for r in 0..rows {
                    dot += mat[r * cols + c] * mat[r * cols + prev];
                }
                for r in 0..rows {
                    mat[r * cols + c] -= dot * mat[r * cols + prev];
                }
            }
            let mut norm_sq = 0.0_f64;
            for r in 0..rows {
                let v = mat[r * cols + c];
                norm_sq += v * v;
            }
            let norm = norm_sq.sqrt();
            if norm > 1e-14 {
                for r in 0..rows {
                    mat[r * cols + c] /= norm;
                }
            } else {
                mat[c * cols + c] = 1.0;
            }
        }
    };

    orthonormalize(&mut q, n, block);

    let mut z = vec![0.0_f64; n * block];
    for _iter in 0..28 {
        // Z = A * Q
        for r in 0..n {
            let a_row = &matrix[r * n..(r + 1) * n];
            let z_row = &mut z[r * block..(r + 1) * block];
            z_row.fill(0.0);
            for (m, &a_rm) in a_row.iter().enumerate() {
                let q_m = &q[m * block..(m + 1) * block];
                for c in 0..block {
                    z_row[c] += a_rm * q_m[c];
                }
            }
        }
        orthonormalize(&mut z, n, block);
        q.copy_from_slice(&z);
    }

    // Rayleigh-Ritz: B = Q^T * A * Q (block x block)
    let mut aq = vec![0.0_f64; n * block];
    for r in 0..n {
        let a_row = &matrix[r * n..(r + 1) * n];
        let aq_row = &mut aq[r * block..(r + 1) * block];
        for (m, &a_rm) in a_row.iter().enumerate() {
            let q_m = &q[m * block..(m + 1) * block];
            for c in 0..block {
                aq_row[c] += a_rm * q_m[c];
            }
        }
    }

    let mut b_mat = vec![0.0_f64; block * block];
    for i in 0..block {
        for j in i..block {
            let mut sum = 0.0_f64;
            for r in 0..n {
                sum += q[r * block + i] * aq[r * block + j];
            }
            b_mat[i * block + j] = sum;
            b_mat[j * block + i] = sum;
        }
    }

    let (b_vals, b_vecs) = jacobi_eigen_symmetric(b_mat, block);
    let mut out_vecs = vec![0.0_f64; n * k];
    for c in 0..k {
        for r in 0..n {
            let mut v = 0.0_f64;
            for m in 0..block {
                v += q[r * block + m] * b_vecs[m * block + c];
            }
            out_vecs[r * k + c] = v;
        }
    }
    (b_vals[..k].to_vec(), out_vecs)
}

fn symmetric_eigen_top_k(matrix: Vec<f64>, n: usize, k: usize) -> (Vec<f64>, Vec<f64>) {
    if n <= 24 || k * 2 >= n {
        let (vals, full_vecs) = jacobi_eigen_symmetric(matrix, n);
        let mut out_vecs = vec![0.0_f64; n * k];
        for r in 0..n {
            for c in 0..k {
                out_vecs[r * k + c] = full_vecs[r * n + c];
            }
        }
        (vals[..k].to_vec(), out_vecs)
    } else {
        subspace_eigen_top_k(&matrix, n, k)
    }
}

/// Deterministic PCA projection to `n_components` (2D or 3D) returning flat row-major coordinates
/// (`n_samples * n_components`) and explained variance ratios.
pub fn compute_pca(
    matrix: &[f64],
    n_samples: usize,
    dim: usize,
    n_components: usize,
) -> Result<PcaResult, VectorError> {
    if n_components == 0 {
        return Err(VectorError::InvalidParameter(
            "n_components must be >= 1".to_string(),
        ));
    }
    if n_samples == 0 {
        return Ok(PcaResult {
            coordinates: Vec::new(),
            explained_variance_ratio: Vec::new(),
            n_samples: 0,
            n_components,
        });
    }
    if dim == 0 || matrix.len() != n_samples * dim {
        return Err(VectorError::DimensionMismatch {
            expected: n_samples * dim,
            actual: matrix.len(),
        });
    }
    if matrix.iter().any(|x| !x.is_finite()) {
        return Err(VectorError::NonFiniteValue);
    }
    if n_samples == 1 {
        return Ok(PcaResult {
            coordinates: vec![0.0; n_components],
            explained_variance_ratio: vec![0.0; n_components],
            n_samples: 1,
            n_components,
        });
    }

    // Center matrix
    let mut means = vec![0.0_f64; dim];
    for i in 0..n_samples {
        let row = &matrix[i * dim..(i + 1) * dim];
        for (j, &v) in row.iter().enumerate() {
            means[j] += v;
        }
    }
    for m in &mut means {
        *m /= n_samples as f64;
    }

    let mut centered = vec![0.0_f64; n_samples * dim];
    let mut total_scatter = 0.0_f64;
    for i in 0..n_samples {
        let src = &matrix[i * dim..(i + 1) * dim];
        let dst = &mut centered[i * dim..(i + 1) * dim];
        for j in 0..dim {
            let v = src[j] - means[j];
            dst[j] = v;
            total_scatter += v * v;
        }
    }

    let max_comp = n_components.min(n_samples).min(dim);
    let mut coords = vec![0.0_f64; n_samples * n_components];
    let mut ratios = Vec::with_capacity(max_comp);

    if total_scatter <= 1e-24 {
        ratios.resize(max_comp, 0.0);
        return Ok(PcaResult {
            coordinates: coords,
            explained_variance_ratio: ratios,
            n_samples,
            n_components,
        });
    }

    if dim <= n_samples {
        // Primal D x D scatter matrix: X^T X
        let mut cov = vec![0.0_f64; dim * dim];
        for i in 0..n_samples {
            let row = &centered[i * dim..(i + 1) * dim];
            for a in 0..dim {
                let va = row[a];
                for b in a..dim {
                    cov[a * dim + b] += va * row[b];
                }
            }
        }
        for a in 0..dim {
            for b in 0..a {
                cov[a * dim + b] = cov[b * dim + a];
            }
        }

        let (evals, evecs) = symmetric_eigen_top_k(cov, dim, max_comp);
        for k in 0..max_comp {
            let mut max_abs = 0.0_f64;
            let mut sign_flip = 1.0_f64;
            for d in 0..dim {
                let v = evecs[d * max_comp + k];
                if v.abs() > max_abs {
                    max_abs = v.abs();
                    sign_flip = if v < 0.0 { -1.0 } else { 1.0 };
                }
            }
            for i in 0..n_samples {
                let row = &centered[i * dim..(i + 1) * dim];
                let mut proj = 0.0_f64;
                for d in 0..dim {
                    proj += row[d] * evecs[d * max_comp + k] * sign_flip;
                }
                coords[i * n_components + k] = proj;
            }
            let r = (evals[k] / total_scatter).clamp(0.0, 1.0);
            ratios.push((r * 10_000.0).round() / 10_000.0);
        }
    } else {
        // Dual N x N Gram matrix: X X^T (much smaller when dim > n_samples, e.g. 18 x 128)
        let mut gram = vec![0.0_f64; n_samples * n_samples];
        for i in 0..n_samples {
            let ri = &centered[i * dim..(i + 1) * dim];
            for j in i..n_samples {
                let rj = &centered[j * dim..(j + 1) * dim];
                let dot: f64 = ri.iter().zip(rj.iter()).map(|(&a, &b)| a * b).sum();
                gram[i * n_samples + j] = dot;
                gram[j * n_samples + i] = dot;
            }
        }

        let (evals, uvecs) = symmetric_eigen_top_k(gram, n_samples, max_comp);
        for k in 0..max_comp {
            let sigma = evals[k].sqrt();
            // Recover primal loading v_k = X^T u_k / sigma for deterministic sign_flip
            let sign_flip = if sigma > 1e-12 {
                let mut max_abs = 0.0_f64;
                let mut flip = 1.0_f64;
                for d in 0..dim {
                    let mut load = 0.0_f64;
                    for i in 0..n_samples {
                        load += centered[i * dim + d] * uvecs[i * max_comp + k];
                    }
                    load /= sigma;
                    if load.abs() > max_abs {
                        max_abs = load.abs();
                        flip = if load < 0.0 { -1.0 } else { 1.0 };
                    }
                }
                flip
            } else {
                1.0
            };

            for i in 0..n_samples {
                coords[i * n_components + k] = uvecs[i * max_comp + k] * sigma * sign_flip;
            }
            let r = (evals[k] / total_scatter).clamp(0.0, 1.0);
            ratios.push((r * 10_000.0).round() / 10_000.0);
        }
    }

    Ok(PcaResult {
        coordinates: coords,
        explained_variance_ratio: ratios,
        n_samples,
        n_components,
    })
}

#[inline]
fn splitmix64(state: &mut u64) -> f64 {
    *state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
    let mut z = *state;
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^= z >> 31;
    (z >> 11) as f64 / ((1u64 << 53) as f64)
}

#[inline]
fn sq_dist(a: &[f64], b: &[f64]) -> f64 {
    a.iter()
        .zip(b.iter())
        .map(|(&x, &y)| {
            let d = x - y;
            d * d
        })
        .sum()
}

/// Deterministic K-Means++ clustering on original high-dimensional vectors.
pub fn compute_kmeans(
    matrix: &[f64],
    n_samples: usize,
    dim: usize,
    n_clusters: usize,
    seed: u64,
) -> Result<KMeansResult, VectorError> {
    if n_samples == 0 || n_clusters == 0 {
        return Ok(KMeansResult {
            labels: Vec::new(),
            summaries: Vec::new(),
        });
    }
    if dim == 0 || matrix.len() != n_samples * dim {
        return Err(VectorError::DimensionMismatch {
            expected: n_samples * dim,
            actual: matrix.len(),
        });
    }
    if matrix.iter().any(|x| !x.is_finite()) {
        return Err(VectorError::NonFiniteValue);
    }

    let k = n_clusters.clamp(1, n_samples.min(20));
    if k == 1 {
        return Ok(KMeansResult {
            labels: vec![0; n_samples],
            summaries: vec![ClusterSummaryCore {
                cluster_id: 0,
                count: n_samples,
                percentage: 100.0,
            }],
        });
    }

    let mut rng_state = seed.wrapping_add(1);
    let first_idx = ((splitmix64(&mut rng_state) * n_samples as f64) as usize).min(n_samples - 1);
    let mut centroids = Vec::with_capacity(k * dim);
    centroids.extend_from_slice(&matrix[first_idx * dim..(first_idx + 1) * dim]);

    let mut min_dists = vec![f64::INFINITY; n_samples];
    for c_idx in 1..k {
        let last_centroid = &centroids[(c_idx - 1) * dim..c_idx * dim];
        let mut total_dist = 0.0_f64;
        for i in 0..n_samples {
            let d = sq_dist(&matrix[i * dim..(i + 1) * dim], last_centroid);
            if d < min_dists[i] {
                min_dists[i] = d;
            }
            total_dist += min_dists[i];
        }
        let chosen = if total_dist <= 0.0 {
            c_idx % n_samples
        } else {
            let threshold = splitmix64(&mut rng_state) * total_dist;
            let mut acc = 0.0_f64;
            let mut pick = n_samples - 1;
            for (i, &d) in min_dists.iter().enumerate() {
                acc += d;
                if acc >= threshold {
                    pick = i;
                    break;
                }
            }
            pick
        };
        centroids.extend_from_slice(&matrix[chosen * dim..(chosen + 1) * dim]);
    }

    let mut labels = vec![0usize; n_samples];
    for _iter in 0..100 {
        let mut changed = false;
        for i in 0..n_samples {
            let row = &matrix[i * dim..(i + 1) * dim];
            let mut best_c = 0usize;
            let mut best_d = f64::INFINITY;
            for c in 0..k {
                let d = sq_dist(row, &centroids[c * dim..(c + 1) * dim]);
                if d < best_d {
                    best_d = d;
                    best_c = c;
                }
            }
            if labels[i] != best_c {
                labels[i] = best_c;
                changed = true;
            }
        }

        let mut new_centroids = vec![0.0_f64; k * dim];
        let mut counts = vec![0usize; k];
        for i in 0..n_samples {
            let c = labels[i];
            counts[c] += 1;
            let row = &matrix[i * dim..(i + 1) * dim];
            let dst = &mut new_centroids[c * dim..(c + 1) * dim];
            for d in 0..dim {
                dst[d] += row[d];
            }
        }

        let mut shift = 0.0_f64;
        for c in 0..k {
            if counts[c] > 0 {
                let inv = 1.0 / counts[c] as f64;
                for d in 0..dim {
                    new_centroids[c * dim + d] *= inv;
                }
            } else {
                // Keep previous centroid if empty
                new_centroids[c * dim..(c + 1) * dim]
                    .copy_from_slice(&centroids[c * dim..(c + 1) * dim]);
            }
            shift += sq_dist(
                &centroids[c * dim..(c + 1) * dim],
                &new_centroids[c * dim..(c + 1) * dim],
            );
        }
        centroids = new_centroids;
        if !changed || shift < 1e-10 {
            break;
        }
    }

    let mut final_counts = vec![0usize; k];
    for &lbl in &labels {
        final_counts[lbl] += 1;
    }
    let summaries = final_counts
        .into_iter()
        .enumerate()
        .filter(|(_, count)| *count > 0)
        .map(|(cluster_id, count)| ClusterSummaryCore {
            cluster_id,
            count,
            percentage: ((count as f64 / n_samples as f64) * 10_000.0).round() / 100.0,
        })
        .collect();

    Ok(KMeansResult { labels, summaries })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pca_primal_and_dual_variance_and_shape() {
        // Primal path (n_samples >= dim): 6 samples x 3 dims
        let primal = [
            1.0, 2.0, 3.0, 2.0, 4.0, 6.0, 3.0, 6.0, 9.0, 4.0, 8.0, 12.0, 5.0, 10.0, 15.0, 6.0,
            12.0, 18.0,
        ];
        let res_p = compute_pca(&primal, 6, 3, 2).unwrap();
        assert_eq!(res_p.coordinates.len(), 12);
        assert_eq!(res_p.explained_variance_ratio.len(), 2);
        assert!((res_p.explained_variance_ratio[0] - 1.0).abs() < 1e-3);

        // Dual path (dim > n_samples): 4 samples x 8 dims
        let dual = [
            1.0, 0.0, 2.0, 0.0, 1.0, 0.0, 0.5, 0.0, 2.0, 0.0, 4.0, 0.0, 2.0, 0.0, 1.0, 0.0, -1.0,
            1.0, -2.0, 1.0, -1.0, 1.0, -0.5, 1.0, -2.0, 2.0, -4.0, 2.0, -2.0, 2.0, -1.0, 2.0,
        ];
        let res_d = compute_pca(&dual, 4, 8, 3).unwrap();
        assert_eq!(res_d.coordinates.len(), 12);
        let sum_var: f64 = res_d.explained_variance_ratio.iter().sum();
        assert!(sum_var <= 1.0001);
        assert!(sum_var > 0.99);

        // Large-dim subspace path (n > 24): 40 samples x 32 dims with dominant first axis
        let mut big = vec![0.0_f64; 40 * 32];
        for i in 0..40 {
            big[i * 32] = (i as f64 - 19.5) * 3.0;
            big[i * 32 + 1] = ((i % 5) as f64) * 0.2;
        }
        let res_big = compute_pca(&big, 40, 32, 2).unwrap();
        assert_eq!(res_big.coordinates.len(), 80);
        assert!(res_big.explained_variance_ratio[0] > 0.99);
    }

    #[test]
    fn test_kmeans_separates_clusters_deterministically() {
        let data = [
            0.0, 0.0, 0.1, 0.1, -0.1, 0.05, 10.0, 10.0, 10.2, 9.9, 9.8, 10.1,
        ];
        let r1 = compute_kmeans(&data, 6, 2, 2, 42).unwrap();
        let r2 = compute_kmeans(&data, 6, 2, 2, 42).unwrap();
        assert_eq!(r1, r2);
        assert_eq!(r1.labels[0], r1.labels[1]);
        assert_eq!(r1.labels[1], r1.labels[2]);
        assert_eq!(r1.labels[3], r1.labels[4]);
        assert_eq!(r1.labels[4], r1.labels[5]);
        assert_ne!(r1.labels[0], r1.labels[3]);
    }
}
