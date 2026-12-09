#[cfg(feature = "parallel")]
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use crate::error::VectorError;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HistogramBin {
    pub start: f64,
    pub end: f64,
    pub count: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BoxPlotStats {
    pub min: f64,
    pub q1: f64,
    pub median: f64,
    pub q3: f64,
    pub max: f64,
    pub iqr: f64,
    pub lower_fence: f64,
    pub upper_fence: f64,
    pub outlier_count: usize,
    pub sample_outliers: Vec<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NumericColumnProfile {
    pub non_null_count: usize,
    pub min_value: Option<f64>,
    pub max_value: Option<f64>,
    pub mean_value: Option<f64>,
    pub median_value: Option<f64>,
    pub std_value: Option<f64>,
    pub q1_value: Option<f64>,
    pub q3_value: Option<f64>,
    pub iqr_outlier_count: usize,
    pub zscore_outlier_count: usize,
    pub histogram: Vec<HistogramBin>,
    pub boxplot: Option<BoxPlotStats>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CorrelationMethod {
    Pearson,
    Spearman,
}

impl CorrelationMethod {
    pub fn parse(raw: &str) -> Result<Self, VectorError> {
        match raw {
            "pearson" | "Pearson" => Ok(Self::Pearson),
            "spearman" | "Spearman" => Ok(Self::Spearman),
            _ => Err(VectorError::InvalidParameter(format!(
                "Unsupported correlation method '{raw}'"
            ))),
        }
    }
}

/// Linear-interpolated quantile matching NumPy `np.percentile(..., method='linear')`.
fn quantile_sorted(sorted: &[f64], p: f64) -> f64 {
    debug_assert!(!sorted.is_empty());
    if sorted.len() == 1 {
        return sorted[0];
    }
    let idx = p.clamp(0.0, 1.0) * (sorted.len() - 1) as f64;
    let lo = idx.floor() as usize;
    let hi = idx.ceil() as usize;
    let frac = idx - lo as f64;
    sorted[lo] * (1.0 - frac) + sorted[hi] * frac
}

/// Computes descriptive stats, quartiles, IQR/Z-score outliers, and histogram bins over finite values.
pub fn compute_numeric_profile(values: &[f64], bins: usize) -> NumericColumnProfile {
    let mut finite: Vec<f64> = values.iter().copied().filter(|x| x.is_finite()).collect();
    let count = finite.len();
    if count == 0 {
        return NumericColumnProfile {
            non_null_count: 0,
            min_value: None,
            max_value: None,
            mean_value: None,
            median_value: None,
            std_value: None,
            q1_value: None,
            q3_value: None,
            iqr_outlier_count: 0,
            zscore_outlier_count: 0,
            histogram: Vec::new(),
            boxplot: None,
        };
    }

    let mut sorted = finite.clone();
    sorted.sort_by(|a, b| a.total_cmp(b));

    let min_v = sorted[0];
    let max_v = sorted[count - 1];
    let q1 = quantile_sorted(&sorted, 0.25);
    let median = quantile_sorted(&sorted, 0.50);
    let q3 = quantile_sorted(&sorted, 0.75);
    let iqr = q3 - q1;
    let lower_fence = q1 - 1.5 * iqr;
    let upper_fence = q3 + 1.5 * iqr;

    let sum: f64 = finite.iter().sum();
    let mean = sum / count as f64;
    let var = finite
        .iter()
        .map(|&v| {
            let d = v - mean;
            d * d
        })
        .sum::<f64>()
        / count as f64;
    let std = var.sqrt();

    let mut iqr_outliers = 0usize;
    let mut sample_outliers = Vec::new();
    let mut zscore_outliers = 0usize;

    for &v in &finite {
        if v < lower_fence || v > upper_fence {
            iqr_outliers += 1;
            if sample_outliers.len() < 50 {
                sample_outliers.push(v);
            }
        }
        if std > 1e-12 && ((v - mean).abs() / std) > 3.0 {
            zscore_outliers += 1;
        }
    }

    // Preserve original-order appearance if needed; keep sample_outliers deterministic
    let effective_bins = bins.clamp(2, 100);
    let histogram = if (max_v - min_v).abs() <= 1e-12 * max_v.abs().max(1.0) {
        vec![HistogramBin {
            start: min_v,
            end: max_v,
            count,
        }]
    } else {
        let width = (max_v - min_v) / effective_bins as f64;
        let mut counts = vec![0usize; effective_bins];
        for &v in finite.iter() {
            let mut b = ((v - min_v) / width).floor() as usize;
            if b >= effective_bins {
                b = effective_bins - 1;
            }
            counts[b] += 1;
        }
        counts
            .into_iter()
            .enumerate()
            .map(|(i, c)| HistogramBin {
                start: min_v + i as f64 * width,
                end: if i + 1 == effective_bins {
                    max_v
                } else {
                    min_v + (i + 1) as f64 * width
                },
                count: c,
            })
            .collect()
    };
    finite.clear();

    NumericColumnProfile {
        non_null_count: count,
        min_value: Some(min_v),
        max_value: Some(max_v),
        mean_value: Some(mean),
        median_value: Some(median),
        std_value: Some(std),
        q1_value: Some(q1),
        q3_value: Some(q3),
        iqr_outlier_count: iqr_outliers,
        zscore_outlier_count: zscore_outliers,
        histogram,
        boxplot: Some(BoxPlotStats {
            min: min_v,
            q1,
            median,
            q3,
            max: max_v,
            iqr,
            lower_fence,
            upper_fence,
            outlier_count: iqr_outliers,
            sample_outliers,
        }),
    }
}

fn pearson_pair(x: &[f64], y: &[f64]) -> Option<f64> {
    let n = x.len();
    if n < 2 {
        return None;
    }
    let nf = n as f64;
    let mean_x = x.iter().sum::<f64>() / nf;
    let mean_y = y.iter().sum::<f64>() / nf;

    let mut num = 0.0_f64;
    let mut ss_x = 0.0_f64;
    let mut ss_y = 0.0_f64;
    for (&xi, &yi) in x.iter().zip(y.iter()) {
        let dx = xi - mean_x;
        let dy = yi - mean_y;
        num += dx * dy;
        ss_x += dx * dx;
        ss_y += dy * dy;
    }
    if (ss_x / nf).sqrt() < 1e-12 || (ss_y / nf).sqrt() < 1e-12 {
        return None;
    }
    let denom = (ss_x * ss_y).sqrt();
    if denom <= 0.0 {
        return None;
    }
    let r = (num / denom).clamp(-1.0, 1.0);
    if r.is_finite() {
        Some((r * 10_000.0).round() / 10_000.0)
    } else {
        None
    }
}

/// Computes average-tie ranks (1-based) matching `scipy.stats.rankdata(..., method='average')`.
fn average_ranks(vals: &[f64]) -> Vec<f64> {
    let n = vals.len();
    let mut idx: Vec<usize> = (0..n).collect();
    idx.sort_by(|&a, &b| vals[a].total_cmp(&vals[b]));

    let mut ranks = vec![0.0_f64; n];
    let mut i = 0;
    while i < n {
        let mut j = i + 1;
        while j < n && vals[idx[j]] == vals[idx[i]] {
            j += 1;
        }
        let avg_rank = 0.5 * ((i + 1) as f64 + j as f64);
        for k in i..j {
            ranks[idx[k]] = avg_rank;
        }
        i = j;
    }
    ranks
}

fn spearman_pair(x: &[f64], y: &[f64]) -> Option<f64> {
    if x.len() < 2 {
        return None;
    }
    let rx = average_ranks(x);
    let ry = average_ranks(y);
    pearson_pair(&rx, &ry)
}

/// Computes pairwise Pearson or Spearman correlation matrix across equal-length numeric columns.
/// Non-finite (NaN/Inf) entries act as masked nulls on a pairwise basis.
pub fn compute_correlation_matrix(
    columns: &[&[f64]],
    method: CorrelationMethod,
) -> Result<Vec<Vec<Option<f64>>>, VectorError> {
    let m = columns.len();
    if m == 0 {
        return Ok(Vec::new());
    }
    let n_rows = columns[0].len();
    for col in columns {
        if col.len() != n_rows {
            return Err(VectorError::DimensionMismatch {
                expected: n_rows,
                actual: col.len(),
            });
        }
    }

    let compute_col_row = |i: usize| -> Vec<Option<f64>> {
        let mut row = vec![None; m];
        let col_i = columns[i];
        row[i] = if col_i.iter().any(|v| v.is_finite()) {
            Some(1.0)
        } else {
            None
        };
        for j in (i + 1)..m {
            let col_j = columns[j];
            let mut xi = Vec::new();
            let mut xj = Vec::new();
            for (&a, &b) in col_i.iter().zip(col_j.iter()) {
                if a.is_finite() && b.is_finite() {
                    xi.push(a);
                    xj.push(b);
                }
            }
            row[j] = match method {
                CorrelationMethod::Pearson => pearson_pair(&xi, &xj),
                CorrelationMethod::Spearman => spearman_pair(&xi, &xj),
            };
        }
        row
    };

    #[cfg(feature = "parallel")]
    let upper: Vec<Vec<Option<f64>>> = if m >= 4 {
        (0..m).into_par_iter().map(compute_col_row).collect()
    } else {
        (0..m).map(compute_col_row).collect()
    };

    #[cfg(not(feature = "parallel"))]
    let upper: Vec<Vec<Option<f64>>> = (0..m).map(compute_col_row).collect();

    let mut out = vec![vec![None; m]; m];
    for i in 0..m {
        out[i][i] = upper[i][i];
        for j in (i + 1)..m {
            out[i][j] = upper[i][j];
            out[j][i] = upper[i][j];
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_numeric_profile_constant_and_outliers() {
        let constant = [5.0, 5.0, 5.0, 5.0, f64::NAN];
        let prof_const = compute_numeric_profile(&constant, 10);
        assert_eq!(prof_const.non_null_count, 4);
        assert_eq!(prof_const.histogram.len(), 1);
        assert_eq!(prof_const.histogram[0].count, 4);
        assert_eq!(prof_const.iqr_outlier_count, 0);

        let vals = [1.0, 2.0, 2.0, 3.0, 3.0, 3.0, 4.0, 4.0, 100.0];
        let prof = compute_numeric_profile(&vals, 5);
        assert_eq!(prof.non_null_count, 9);
        assert_eq!(prof.iqr_outlier_count, 1);
        assert_eq!(prof.histogram.iter().map(|b| b.count).sum::<usize>(), 9);
    }

    #[test]
    fn test_correlations_pearson_and_spearman_ties() {
        let a = [1.0, 2.0, 3.0, 4.0, 5.0];
        let b = [2.0, 4.0, 6.0, 8.0, 10.0];
        let c = [5.0, 4.0, 3.0, 2.0, 1.0];
        let pearson =
            compute_correlation_matrix(&[&a, &b, &c], CorrelationMethod::Pearson).unwrap();
        assert_eq!(pearson[0][1], Some(1.0));
        assert_eq!(pearson[0][2], Some(-1.0));

        // Monotonic non-linear with ties
        let x = [1.0, 2.0, 2.0, 10.0, 100.0];
        let y = [10.0, 20.0, 20.0, 30.0, 40.0];
        let spearman = compute_correlation_matrix(&[&x, &y], CorrelationMethod::Spearman).unwrap();
        assert_eq!(spearman[0][1], Some(1.0));
    }

    #[test]
    fn test_correlations_constant_returns_none() {
        let a = [1.0, 1.0, 1.0];
        let b = [1.0, 2.0, 3.0];
        let mat = compute_correlation_matrix(&[&a, &b], CorrelationMethod::Pearson).unwrap();
        assert_eq!(mat[0][0], Some(1.0));
        assert_eq!(mat[0][1], None);
    }
}
