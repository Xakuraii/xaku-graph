use serde::{Deserialize, Serialize};

use crate::error::VectorError;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TextChunk {
    pub chunk_index: usize,
    pub content: String,
    pub char_count: usize,
    pub char_start: usize,
    pub char_end: usize,
}

/// Deterministically splits text into overlapping character-bounded chunks with whitespace snapping.
pub fn chunk_text_sliding_window(
    text: &str,
    chunk_size: usize,
    chunk_overlap: usize,
) -> Result<Vec<TextChunk>, VectorError> {
    if chunk_size == 0 || chunk_overlap >= chunk_size {
        return Err(VectorError::InvalidParameter(
            "chunk_overlap must be strictly smaller than chunk_size and chunk_size > 0".to_string(),
        ));
    }

    let cleaned = text.trim();
    if cleaned.is_empty() {
        return Ok(Vec::new());
    }

    let chars: Vec<char> = cleaned.chars().collect();
    let n = chars.len();
    let mut chunks = Vec::new();
    let mut start = 0usize;
    let mut idx = 0usize;

    while start < n {
        let mut end = (start + chunk_size).min(n);
        if end < n {
            let min_snap = start + (chunk_size / 2).max(1);
            let mut ws = None;
            let mut pos = end;
            while pos > min_snap {
                pos -= 1;
                if chars[pos] == ' ' {
                    ws = Some(pos);
                    break;
                }
            }
            if let Some(found) = ws {
                if found > start {
                    end = found;
                }
            }
        }

        let slice_str: String = chars[start..end].iter().collect();
        let trimmed = slice_str.trim();
        if !trimmed.is_empty() {
            chunks.push(TextChunk {
                chunk_index: idx,
                content: trimmed.to_string(),
                char_count: trimmed.chars().count(),
                char_start: start,
                char_end: end,
            });
            idx += 1;
        }

        if end >= n {
            break;
        }
        start = (start + 1).max(end.saturating_sub(chunk_overlap));
    }

    Ok(chunks)
}

#[inline]
fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

fn tokenize_words(text: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    for ch in text.chars() {
        if ch.is_alphanumeric() {
            for lc in ch.to_lowercase() {
                current.push(lc);
            }
        } else if !current.is_empty() {
            if current.chars().count() >= 2 {
                tokens.push(std::mem::take(&mut current));
            } else {
                current.clear();
            }
        }
    }
    if current.chars().count() >= 2 {
        tokens.push(current);
    }
    tokens
}

/// Deterministic, zero-download 128D L2-normalized text embedding combining 64 word n-gram
/// signed hash features and 64 character-wb n-gram signed hash features.
pub fn embed_texts_hash128(texts: &[&str]) -> Vec<f32> {
    const DIM: usize = 128;
    let mut out = vec![0.0_f32; texts.len() * DIM];

    for (row_idx, &raw) in texts.iter().enumerate() {
        let row = &mut out[row_idx * DIM..(row_idx + 1) * DIM];
        let words = tokenize_words(raw);

        // Word unigrams & bigrams -> buckets 0..64
        for i in 0..words.len() {
            let h1 = fnv1a_64(words[i].as_bytes());
            let b1 = (h1 as usize) & 63;
            let s1 = if ((h1 >> 63) & 1) == 0 {
                1.0_f32
            } else {
                -1.0_f32
            };
            row[b1] += s1;

            if i + 1 < words.len() {
                let bigram = format!("{} {}", words[i], words[i + 1]);
                let h2 = fnv1a_64(bigram.as_bytes());
                let b2 = (h2 as usize) & 63;
                let s2 = if ((h2 >> 63) & 1) == 0 {
                    1.0_f32
                } else {
                    -1.0_f32
                };
                row[b2] += s2;
            }
        }

        // Character word-boundary 3..=5 grams -> buckets 64..128
        for w in &words {
            let padded = format!(" {w} ");
            let chars: Vec<char> = padded.chars().collect();
            for n in 3..=5 {
                if chars.len() < n {
                    continue;
                }
                for start in 0..=(chars.len() - n) {
                    let gram: String = chars[start..start + n].iter().collect();
                    let h = fnv1a_64(gram.as_bytes());
                    let b = 64 + ((h as usize) & 63);
                    let s = if ((h >> 63) & 1) == 0 {
                        1.0_f32
                    } else {
                        -1.0_f32
                    };
                    row[b] += s;
                }
            }
        }

        let norm_sq: f32 = row.iter().map(|&v| v * v).sum();
        let norm = norm_sq.sqrt();
        if norm > 1e-12 {
            for v in row.iter_mut() {
                *v /= norm;
            }
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_chunk_text_sliding_window() {
        let text = "Polars is a fast columnar DataFrame engine built in Rust for analytics.";
        let chunks = chunk_text_sliding_window(text, 30, 8).unwrap();
        assert!(chunks.len() >= 2);
        assert_eq!(chunks[0].chunk_index, 0);
        assert!(chunks[0].char_count <= 30);
    }

    #[test]
    fn test_embed_texts_hash128_deterministic_and_normalized() {
        let texts = [
            "Polars DataFrame columnar engine",
            "Polars DataFrame analytics",
            "Self attention transformer neural network",
        ];
        let v1 = embed_texts_hash128(&texts);
        let v2 = embed_texts_hash128(&texts);
        assert_eq!(v1, v2);
        assert_eq!(v1.len(), 3 * 128);

        for i in 0..3 {
            let norm: f32 = v1[i * 128..(i + 1) * 128]
                .iter()
                .map(|x| x * x)
                .sum::<f32>()
                .sqrt();
            assert!((norm - 1.0).abs() < 1e-5);
        }

        let sim_close: f32 = v1[0..128]
            .iter()
            .zip(v1[128..256].iter())
            .map(|(a, b)| a * b)
            .sum();
        let sim_far: f32 = v1[0..128]
            .iter()
            .zip(v1[256..384].iter())
            .map(|(a, b)| a * b)
            .sum();
        assert!(sim_close > sim_far);
    }
}
