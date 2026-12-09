// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backend_manager;
mod python_worker;

use backend_manager::{resolve_backend_dir, DesktopRuntimeInfo, NativeVectorResult};
use python_worker::{
    resolve_bundled_worker_exe, resolve_runtime_storage_for, stage_temp_file_in_dir,
    PythonWorkerManager, WorkerStatusSnapshot,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;
use tauri::{Emitter, Manager, RunEvent};
use xakugraph_core::{
    compute_pca, compute_similarity_full, inspect_vector, pairwise_matrix_flat,
    rank_nearest_neighbors_flat, SimilarityMetric, VectorInspectSummary, VectorSimilarityFull,
};

#[derive(Debug, Clone, Deserialize)]
pub struct NativeNamedVector {
    pub id: String,
    pub label: Option<String>,
    pub values: Vec<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NativeRankedVectorItem {
    pub rank: usize,
    pub id: String,
    pub label: String,
    pub score: f64,
    pub cosine_similarity: f64,
    pub euclidean_distance: f64,
    pub dot_product: f64,
    pub manhattan_distance: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct NativeVectorSearchResponse {
    pub metric: String,
    pub query_dimension: usize,
    pub total_candidates: usize,
    pub results: Vec<NativeRankedVectorItem>,
    pub similarity_basis: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct NativeVectorCoordinate2D {
    pub id: String,
    pub label: String,
    pub x: f64,
    pub y: f64,
    pub norm_l2: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct NativeVectorMatrixResponse {
    pub metric: String,
    pub original_dimension: usize,
    pub labels: Vec<String>,
    pub matrix: Vec<Vec<f64>>,
    pub coordinates_2d: Vec<NativeVectorCoordinate2D>,
    pub projection_method: String,
    pub similarity_basis: String,
}

#[tauri::command]
fn get_core_version() -> String {
    xakugraph_core::version().to_string()
}

#[tauri::command]
fn get_desktop_runtime_info(
    worker: tauri::State<'_, Arc<PythonWorkerManager>>,
) -> DesktopRuntimeInfo {
    let status = worker.status();
    DesktopRuntimeInfo {
        core_version: xakugraph_core::version().to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
        worker_running: status.running,
        worker_pid: status.pid,
        protocol_version: status.protocol_version,
        backend_dir: status
            .backend_dir
            .or_else(|| resolve_backend_dir().map(|p| p.to_string_lossy().into_owned())),
    }
}

#[tauri::command]
fn compute_vector_similarity_native(
    vector_a: Vec<f64>,
    vector_b: Vec<f64>,
) -> Result<NativeVectorResult, String> {
    let full = compute_similarity_full(&vector_a, &vector_b).map_err(|e| e.to_string())?;
    Ok(NativeVectorResult {
        cosine_similarity: full.cosine_similarity,
        cosine_distance: full.cosine_distance,
        euclidean_distance: full.euclidean_distance,
        manhattan_distance: full.manhattan_distance,
        dot_product: full.dot_product,
        dimension: full.dimension,
    })
}

#[tauri::command]
fn native_vector_similarity_full(
    vector_a: Vec<f64>,
    vector_b: Vec<f64>,
) -> Result<VectorSimilarityFull, String> {
    compute_similarity_full(&vector_a, &vector_b).map_err(|e| e.to_string())
}

#[tauri::command]
fn native_vector_inspect(
    values: Vec<f64>,
    label: Option<String>,
) -> Result<VectorInspectSummary, String> {
    inspect_vector(&values, label.as_deref().unwrap_or("Vector")).map_err(|e| e.to_string())
}

#[tauri::command]
fn native_vector_search_inline(
    query_vector: Vec<f64>,
    vectors: Vec<NativeNamedVector>,
    metric: Option<String>,
    top_k: Option<usize>,
) -> Result<NativeVectorSearchResponse, String> {
    if vectors.is_empty() {
        return Err("Provide at least one candidate vector.".to_string());
    }
    let dim = query_vector.len();
    if dim == 0 {
        return Err("Query vector cannot be empty".to_string());
    }

    let metric_str = metric.unwrap_or_else(|| "cosine_similarity".to_string());
    let parsed_metric = SimilarityMetric::parse(&metric_str).map_err(|e| e.to_string())?;

    let mut flat = Vec::with_capacity(vectors.len() * dim);
    for v in &vectors {
        if v.values.len() != dim {
            let lbl = v.label.as_deref().unwrap_or(&v.id);
            return Err(format!(
                "Dimension mismatch for '{lbl}': expected {dim}, found {}",
                v.values.len()
            ));
        }
        flat.extend_from_slice(&v.values);
    }

    let ranked = rank_nearest_neighbors_flat(
        &query_vector,
        &flat,
        dim,
        parsed_metric,
        top_k.unwrap_or(10),
    )
    .map_err(|e| e.to_string())?;

    let results = ranked
        .into_iter()
        .map(|r| {
            let src = &vectors[r.index];
            NativeRankedVectorItem {
                rank: r.rank,
                id: src.id.clone(),
                label: src.label.clone().unwrap_or_else(|| src.id.clone()),
                score: r.score,
                cosine_similarity: r.cosine_similarity,
                euclidean_distance: r.euclidean_distance,
                dot_product: r.dot_product,
                manhattan_distance: r.manhattan_distance,
            }
        })
        .collect();

    Ok(NativeVectorSearchResponse {
        metric: metric_str,
        query_dimension: dim,
        total_candidates: vectors.len(),
        results,
        similarity_basis: "original_high_dimensional_vectors".to_string(),
    })
}

#[tauri::command]
fn native_vector_matrix(
    vectors: Vec<NativeNamedVector>,
    metric: Option<String>,
) -> Result<NativeVectorMatrixResponse, String> {
    if vectors.len() < 2 {
        return Err("Vector space matrix requires at least 2 candidate vectors.".to_string());
    }
    let dim = vectors[0].values.len();
    if dim == 0 {
        return Err("Vector cannot be empty".to_string());
    }
    let metric_str = metric.unwrap_or_else(|| "cosine_similarity".to_string());
    let parsed_metric = SimilarityMetric::parse(&metric_str).map_err(|e| e.to_string())?;

    let n = vectors.len();
    let mut flat = Vec::with_capacity(n * dim);
    for v in &vectors {
        if v.values.len() != dim {
            return Err(format!(
                "Vector '{}' dimension ({}) does not match expected ({dim})",
                v.id,
                v.values.len()
            ));
        }
        flat.extend_from_slice(&v.values);
    }

    let pw_flat = pairwise_matrix_flat(&flat, n, dim, parsed_metric).map_err(|e| e.to_string())?;
    let mut matrix = Vec::with_capacity(n);
    for i in 0..n {
        matrix.push(pw_flat[i * n..(i + 1) * n].to_vec());
    }

    let round5 = |val: f64| (val * 100_000.0).round() / 100_000.0;
    let mut coords_2d = Vec::with_capacity(n);
    let projection_method = if dim == 1 {
        for (i, v) in vectors.iter().enumerate() {
            coords_2d.push(NativeVectorCoordinate2D {
                id: v.id.clone(),
                label: v.label.clone().unwrap_or_else(|| v.id.clone()),
                x: round5(flat[i]),
                y: 0.0,
                norm_l2: round5(flat[i].abs()),
            });
        }
        "direct_1d"
    } else if dim == 2 {
        for (i, v) in vectors.iter().enumerate() {
            let x = flat[i * 2];
            let y = flat[i * 2 + 1];
            coords_2d.push(NativeVectorCoordinate2D {
                id: v.id.clone(),
                label: v.label.clone().unwrap_or_else(|| v.id.clone()),
                x: round5(x),
                y: round5(y),
                norm_l2: round5(x.hypot(y)),
            });
        }
        "direct_2d"
    } else {
        let pca = compute_pca(&flat, n, dim, 2).map_err(|e| e.to_string())?;
        for (i, v) in vectors.iter().enumerate() {
            let norm_l2 = xakugraph_core::norm_l2(&flat[i * dim..(i + 1) * dim]);
            coords_2d.push(NativeVectorCoordinate2D {
                id: v.id.clone(),
                label: v.label.clone().unwrap_or_else(|| v.id.clone()),
                x: round5(pca.coordinates[i * 2]),
                y: round5(pca.coordinates[i * 2 + 1]),
                norm_l2: round5(norm_l2),
            });
        }
        "pca_visual_only"
    };

    Ok(NativeVectorMatrixResponse {
        metric: metric_str,
        original_dimension: dim,
        labels: vectors
            .iter()
            .map(|v| v.label.clone().unwrap_or_else(|| v.id.clone()))
            .collect(),
        matrix,
        coordinates_2d: coords_2d,
        projection_method: projection_method.to_string(),
        similarity_basis: "original_high_dimensional_vectors".to_string(),
    })
}

#[tauri::command]
async fn python_worker_call(
    worker: tauri::State<'_, Arc<PythonWorkerManager>>,
    method: String,
    params: Option<Value>,
    job_id: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<Value, String> {
    let mgr = Arc::clone(worker.inner());
    let payload = params.unwrap_or_else(|| serde_json::json!({}));
    tauri::async_runtime::spawn_blocking(move || mgr.call(&method, payload, job_id, timeout_ms))
        .await
        .map_err(|e| format!("Worker task join error: {e}"))?
}

#[tauri::command]
async fn python_worker_cancel(
    worker: tauri::State<'_, Arc<PythonWorkerManager>>,
    job_id: String,
) -> Result<bool, String> {
    let mgr = Arc::clone(worker.inner());
    tauri::async_runtime::spawn_blocking(move || mgr.cancel_job(&job_id))
        .await
        .map_err(|e| format!("Worker cancel join error: {e}"))?
}

#[tauri::command]
fn python_worker_status(
    worker: tauri::State<'_, Arc<PythonWorkerManager>>,
) -> WorkerStatusSnapshot {
    worker.status()
}

#[tauri::command]
async fn python_worker_restart(
    worker: tauri::State<'_, Arc<PythonWorkerManager>>,
) -> Result<WorkerStatusSnapshot, String> {
    let mgr = Arc::clone(worker.inner());
    tauri::async_runtime::spawn_blocking(move || mgr.restart())
        .await
        .map_err(|e| format!("Worker restart join error: {e}"))?
}

#[tauri::command]
fn desktop_stage_temp_file(
    app: tauri::AppHandle,
    worker: tauri::State<'_, Arc<PythonWorkerManager>>,
    filename: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    let cache_dir = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("xakugraph_staging"));
    let staging_root = worker.staging_dir(cache_dir);
    let staged = stage_temp_file_in_dir(&staging_root, &filename, &bytes)?;
    Ok(staged.to_string_lossy().into_owned())
}

fn main() {
    let worker_mgr = Arc::new(PythonWorkerManager::default());

    let app = tauri::Builder::default()
        .manage(worker_mgr)
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let worker_state = app.state::<Arc<PythonWorkerManager>>();
            if let Ok(exe_path) = std::env::current_exe() {
                if let Some(exe_dir) = exe_path.parent() {
                    let app_data_dir = app.path().app_data_dir().ok();
                    let has_bundled = resolve_bundled_worker_exe().is_some();
                    let storage_cfg =
                        resolve_runtime_storage_for(exe_dir, app_data_dir.as_deref(), has_bundled);
                    worker_state.configure_storage(storage_cfg);
                }
            }

            let handle = app.handle().clone();
            worker_state.set_progress_callback(Arc::new(move |payload| {
                let _ = handle.emit("xakugraph://job-progress", payload);
            }));

            // Warm up persistent Python stdio worker in the background without blocking UI startup.
            let bg_mgr = Arc::clone(worker_state.inner());
            std::thread::spawn(move || {
                let _ = bg_mgr.ensure_started();
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_core_version,
            get_desktop_runtime_info,
            compute_vector_similarity_native,
            native_vector_similarity_full,
            native_vector_inspect,
            native_vector_search_inline,
            native_vector_matrix,
            python_worker_call,
            python_worker_cancel,
            python_worker_status,
            python_worker_restart,
            desktop_stage_temp_file
        ])
        .build(tauri::generate_context!())
        .expect("error while building XakuGraph desktop application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
            let worker_state = app_handle.state::<Arc<PythonWorkerManager>>();
            worker_state.stop();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_native_vector_similarity_command() {
        let res = compute_vector_similarity_native(vec![1.0, 0.0], vec![0.0, 1.0])
            .expect("orthogonal computation succeeds");
        assert!((res.cosine_similarity - 0.0).abs() < 1e-9);
        assert!((res.euclidean_distance - std::f64::consts::SQRT_2).abs() < 1e-9);
        assert_eq!(res.dimension, 2);
    }

    #[test]
    fn test_native_vector_search_and_matrix_commands() {
        let candidates = vec![
            NativeNamedVector {
                id: "a".into(),
                label: Some("Aligned".into()),
                values: vec![2.0, 0.0, 0.0],
            },
            NativeNamedVector {
                id: "b".into(),
                label: Some("Orthogonal".into()),
                values: vec![0.0, 1.0, 0.0],
            },
        ];
        let search = native_vector_search_inline(
            vec![1.0, 0.0, 0.0],
            candidates.clone(),
            Some("cosine_similarity".into()),
            Some(2),
        )
        .expect("inline search succeeds");
        assert_eq!(search.results[0].id, "a");

        let matrix = native_vector_matrix(candidates, Some("euclidean_distance".into()))
            .expect("matrix succeeds");
        assert_eq!(matrix.projection_method, "pca_visual_only");
        assert_eq!(matrix.coordinates_2d.len(), 2);
    }
}
