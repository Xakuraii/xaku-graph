"""Verify numerical parity between Rust xakugraph-core and Python services."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import polars as pl

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "backend"))

from app.schemas.vector import NamedVectorInput  # noqa: E402
from app.services.datasets.analysis_service import DatasetAnalysisService  # noqa: E402
from app.services.similarity.vector_math import VectorMathService  # noqa: E402
from app.services.vector_databases.connectors import chunk_text_sliding_window  # noqa: E402
from app.services.visualization.reducers import PCAReducer  # noqa: E402


def assert_close(a: float, b: float, tol: float = 1e-5, label: str = "") -> None:
    if abs(a - b) > tol:
        raise AssertionError(f"Parity mismatch [{label}]: rust={a} vs python={b} (tol={tol})")


def main() -> None:
    proc = subprocess.run(
        ["cargo", "run", "--quiet", "-p", "xakugraph-core", "--example", "parity_dump", "--", "--run"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    rust = json.loads(proc.stdout)

    # 1. Pairwise similarity
    py_sim = VectorMathService.compute_similarity([1.0, 2.0, 3.0, 4.0], [2.0, 3.0, 4.0, 5.0])
    assert_close(rust["sim"]["cosine_similarity"], py_sim.cosine_similarity, 1e-6, "cos_sim")
    assert_close(rust["sim"]["euclidean_distance"], py_sim.euclidean_distance, 1e-6, "euc_dist")
    assert_close(rust["sim"]["manhattan_distance"], py_sim.manhattan_distance or 0.0, 1e-6, "man_dist")
    assert_close(rust["sim"]["dot_product"], py_sim.dot_product, 1e-6, "dot")
    assert_close(rust["sim"]["angle_degrees"], py_sim.angle_degrees or 0.0, 1e-6, "angle")

    py_zero = VectorMathService.compute_similarity([0.0, 0.0], [1.0, 2.0])
    assert_close(rust["sim_zero"]["cosine_similarity"], py_zero.cosine_similarity, 1e-6, "zero_cos")
    assert_close(rust["sim_zero"]["angle_degrees"], py_zero.angle_degrees or 0.0, 1e-6, "zero_ang")

    # 2. Vector inspect
    py_insp = VectorMathService.inspect_vector([0.0, 3.0, 4.0], label="v")
    assert_close(rust["insp"]["norm_l2"], py_insp.norm_l2, 1e-6, "insp_l2")
    assert_close(rust["insp"]["norm_l1"], py_insp.norm_l1, 1e-6, "insp_l1")
    assert_close(rust["insp"]["std_value"], py_insp.std_value, 1e-6, "insp_std")
    assert rust["insp"]["zero_count"] == py_insp.zero_count

    # 3. Search & Pairwise Matrix
    cands = [
        NamedVectorInput(id="0", values=[0.85, 0.42, 0.15, 0.90]),
        NamedVectorInput(id="1", values=[0.80, 0.48, 0.20, 0.84]),
        NamedVectorInput(id="2", values=[-0.60, -0.45, 0.75, -0.50]),
    ]
    py_search = VectorMathService.search_neighbors(
        [0.82, 0.45, 0.18, 0.88], cands, metric="cosine_similarity", top_k=3
    )
    assert [str(r["index"]) for r in rust["search"]] == [r.id for r in py_search.results]
    for r_rust, r_py in zip(rust["search"], py_search.results, strict=True):
        assert_close(r_rust["score"], r_py.score, 1e-5, f"search_{r_py.id}")

    py_mat = VectorMathService.compute_pairwise_matrix(cands, metric="euclidean_distance")
    rust_mat_flat = rust["matrix"]
    for i in range(3):
        for j in range(3):
            assert_close(rust_mat_flat[i * 3 + j], py_mat.matrix[i][j], 1e-5, f"mat_{i}_{j}")

    # 4. Numeric profile + Correlations
    col1 = [5.1, 4.9, 4.7, 4.6, 5.0, 7.0, 6.4, 6.9, 6.3, 100.0]
    col2 = [3.5, 3.0, 3.2, 3.1, 3.6, 3.2, 3.2, 3.1, 3.3, 2.0]
    df = pl.DataFrame({"c1": col1, "c2": col2})
    py_dist = DatasetAnalysisService.compute_distributions(df, "parity", bins=5).distributions[0]
    assert py_dist.boxplot is not None
    assert_close(rust["profile"]["boxplot"]["q1"], py_dist.boxplot.q1, 1e-6, "q1")
    assert_close(rust["profile"]["boxplot"]["median"], py_dist.boxplot.median, 1e-6, "median")
    assert_close(rust["profile"]["boxplot"]["q3"], py_dist.boxplot.q3, 1e-6, "q3")
    assert rust["profile"]["iqr_outlier_count"] == py_dist.boxplot.outlier_count
    assert [b["count"] for b in rust["profile"]["histogram"]] == [
        b.count for b in (py_dist.histogram or [])
    ]

    py_pearson = DatasetAnalysisService.compute_correlations(df, "parity", "pearson").matrix
    py_spearman = DatasetAnalysisService.compute_correlations(df, "parity", "spearman").matrix
    assert_close(rust["pearson"][0][1], py_pearson[0][1] or 0.0, 1e-4, "pearson")
    assert_close(rust["spearman"][0][1], py_spearman[0][1] or 0.0, 1e-4, "spearman")

    # 5. PCA explained variance ratio
    pca_arr = np.array(
        [
            [1.0, 0.0, 2.0, 1.0],
            [2.0, 1.0, 4.0, 0.0],
            [-1.0, 2.0, -2.0, 3.0],
            [-2.0, -3.0, -4.0, -4.0],
        ],
        dtype=np.float64,
    )
    py_pca = PCAReducer().reduce(pca_arr, n_components=2)
    assert py_pca.explained_variance_ratio is not None
    for idx, (r_var, p_var) in enumerate(
        zip(rust["pca"]["explained_variance_ratio"], py_pca.explained_variance_ratio, strict=True)
    ):
        assert_close(r_var, p_var, 1e-4, f"pca_var_{idx}")

    # 6. Sliding-window chunking
    text = "XakuGraph is a local-first Data and AI Visualization Studio engineered around strict privacy boundaries."
    py_chunks = chunk_text_sliding_window(text, chunk_size=35, chunk_overlap=8)
    assert [c["content"] for c in rust["chunks"]] == [c["content"] for c in py_chunks]

    print("ALL RUST <-> PYTHON PARITY CHECKS PASSED!")


if __name__ == "__main__":
    main()
