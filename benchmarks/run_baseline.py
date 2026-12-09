"""Baseline benchmark runner for XakuGraph migration (Stage 0B).

Measures Python/Polars/NumPy/Scikit-learn baseline timings and system metrics
before dual-platform Rust/WASM/Worker migration.
"""

from __future__ import annotations

import json
import os
import platform
import statistics
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

# Ensure backend/app is importable when run from repo root
REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))

import numpy as np  # noqa: E402
import polars as pl  # noqa: E402
import sklearn  # noqa: E402

from app.schemas.embedding import ProjectionRequest  # noqa: E402
from app.schemas.vector import NamedVectorInput  # noqa: E402
from app.services.datasets.analysis_service import DatasetAnalysisService  # noqa: E402
from app.services.datasets.dataset_service import DatasetService  # noqa: E402
from app.services.embeddings.adapters import HashNGramTextAdapter  # noqa: E402
from app.services.similarity.vector_math import VectorMathService  # noqa: E402
from app.services.visualization.clustering import compute_kmeans_clusters  # noqa: E402
from app.services.visualization.reducers import PCAReducer  # noqa: E402


def _bench(fn, iterations: int = 5) -> dict[str, float]:
    times_ms: list[float] = []
    for _ in range(iterations):
        t0 = time.perf_counter()
        fn()
        times_ms.append((time.perf_counter() - t0) * 1000.0)
    return {
        "mean_ms": round(statistics.mean(times_ms), 3),
        "median_ms": round(statistics.median(times_ms), 3),
        "min_ms": round(min(times_ms), 3),
        "max_ms": round(max(times_ms), 3),
        "iterations": iterations,
    }


def _make_synthetic_df(n_rows: int, seed: int = 42) -> pl.DataFrame:
    rng = np.random.default_rng(seed)
    categories = np.array(["alpha", "beta", "gamma", "delta"])
    return pl.DataFrame(
        {
            "id": np.arange(n_rows, dtype=np.int64),
            "f0": rng.normal(10.0, 2.5, size=n_rows),
            "f1": rng.normal(50.0, 12.0, size=n_rows),
            "f2": rng.uniform(0.0, 100.0, size=n_rows),
            "f3": rng.exponential(5.0, size=n_rows),
            "f4": rng.normal(-3.0, 1.0, size=n_rows),
            "f5": rng.normal(0.0, 1.0, size=n_rows),
            "f6": rng.uniform(-50.0, 50.0, size=n_rows),
            "f7": rng.normal(100.0, 25.0, size=n_rows),
            "category": categories[rng.integers(0, len(categories), size=n_rows)],
        }
    )


def run_benchmarks() -> dict[str, Any]:
    results: dict[str, Any] = {
        "system": {
            "os": platform.platform(),
            "machine": platform.machine(),
            "cpu_count": os.cpu_count(),
            "python_version": platform.python_version(),
            "polars_version": pl.__version__,
            "numpy_version": np.__version__,
            "sklearn_version": sklearn.__version__,
        },
        "datasets": {},
        "vectors": {},
        "embeddings": {},
        "frontend_baseline": {
            "vite_prod_raw_js_kb": 5256.71,
            "vite_prod_gzip_js_kb": 1598.62,
            "single_bundle_chunks": 1,
        },
    }

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        for n_rows in (10_000, 50_000):
            df = _make_synthetic_df(n_rows)
            csv_path = tmp / f"bench_{n_rows}.csv"
            parquet_path = tmp / f"bench_{n_rows}.parquet"
            df.write_csv(csv_path)
            df.write_parquet(parquet_path)

            key = f"rows_{n_rows}"
            results["datasets"][key] = {
                "csv_read": _bench(lambda p=csv_path: pl.read_csv(p, try_parse_dates=True), 3),
                "parquet_write": _bench(lambda d=df, p=parquet_path: d.write_parquet(p), 3),
                "parquet_read": _bench(lambda p=parquet_path: pl.read_parquet(p), 3),
                "inspect_dataframe": _bench(
                    lambda d=df: DatasetService.inspect_dataframe(d, "bench", "bench", "csv"), 3
                ),
                "query_rows_eager": _bench(
                    lambda d=df: DatasetAnalysisService.query_rows(
                        d, "bench", search="beta", sort_by="f1", sort_desc=True, offset=0, limit=50
                    ),
                    5,
                ),
                "distributions": _bench(
                    lambda d=df: DatasetAnalysisService.compute_distributions(d, "bench", bins=15),
                    3,
                ),
                "quality": _bench(
                    lambda d=df: DatasetAnalysisService.compute_quality(d, "bench"), 3
                ),
                "correlations_pearson": _bench(
                    lambda d=df: DatasetAnalysisService.compute_correlations(d, "bench", "pearson"),
                    3,
                ),
                "correlations_spearman": _bench(
                    lambda d=df: DatasetAnalysisService.compute_correlations(
                        d, "bench", "spearman"
                    ),
                    3,
                ),
            }

    # Vector workloads
    rng = np.random.default_rng(42)
    pairs_a = rng.normal(size=(2_000, 128)).tolist()
    pairs_b = rng.normal(size=(2_000, 128)).tolist()
    results["vectors"]["similarity_2k_128d"] = _bench(
        lambda: [
            VectorMathService.compute_similarity(a, b)
            for a, b in zip(pairs_a, pairs_b, strict=True)
        ],
        3,
    )

    query_128 = rng.normal(size=128).tolist()
    cand_10k_128 = [
        NamedVectorInput(id=f"v{i}", values=row)
        for i, row in enumerate(rng.normal(size=(10_000, 128)).tolist())
    ]
    results["vectors"]["search_10k_128d"] = _bench(
        lambda: VectorMathService.search_neighbors(
            query_vector=query_128,
            vectors=cand_10k_128,
            metric="cosine_similarity",
            top_k=10,
        ),
        3,
    )

    query_384 = rng.normal(size=384).tolist()
    cand_10k_384 = [
        NamedVectorInput(id=f"v{i}", values=row)
        for i, row in enumerate(rng.normal(size=(10_000, 384)).tolist())
    ]
    results["vectors"]["search_10k_384d"] = _bench(
        lambda: VectorMathService.search_neighbors(
            query_vector=query_384,
            vectors=cand_10k_384,
            metric="cosine_similarity",
            top_k=10,
        ),
        3,
    )

    cand_200_128 = cand_10k_128[:200]
    results["vectors"]["pairwise_matrix_200_128d"] = _bench(
        lambda: VectorMathService.compute_pairwise_matrix(
            vectors=cand_200_128, metric="cosine_similarity"
        ),
        3,
    )

    # Embedding + PCA + KMeans workloads
    texts = [
        f"XakuGraph local-first vector analytics sentence number {i} for embedding benchmark"
        for i in range(500)
    ]
    adapter = HashNGramTextAdapter()
    results["embeddings"]["hash_128_500_texts"] = _bench(lambda: adapter.embed_texts(texts), 5)

    emb_mat = adapter.embed_texts(texts).astype(np.float64)
    pca = PCAReducer()
    _ = ProjectionRequest(method="pca", dimensions=3, n_clusters=5, perplexity=10)
    results["embeddings"]["pca_2d_500_128d"] = _bench(
        lambda: pca.reduce(emb_mat, n_components=2), 5
    )
    results["embeddings"]["pca_3d_500_128d"] = _bench(
        lambda: pca.reduce(emb_mat, n_components=3), 5
    )
    results["embeddings"]["kmeans_5_500_128d"] = _bench(
        lambda: compute_kmeans_clusters(emb_mat, n_clusters=5), 5
    )

    return results


if __name__ == "__main__":
    out_path = REPO_ROOT / "benchmarks" / "baseline_results.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = run_benchmarks()
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote baseline benchmarks to {out_path}")
    print(json.dumps(payload, indent=2))
