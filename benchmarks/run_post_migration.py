"""Post-migration benchmark runner for XakuGraph (Phase 7).

Measures:
- Eager Parquet read + query_rows vs lazy scan_parquet pushdown on 50,000 rows x 10 cols.
- Cold Python module startup vs persistent stdio_worker startup and warm RPC latency.
- Code-split frontend bundle chunk sizes from web/dist/assets/.
- Consolidated comparison against baseline_results.json and rust_core_results.json.
"""

from __future__ import annotations

import gzip
import json
import os
import platform
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))

import numpy as np  # noqa: E402
import polars as pl  # noqa: E402

from app.services.datasets.analysis_service import DatasetAnalysisService  # noqa: E402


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


def _measure_parquet_queries() -> dict[str, Any]:
    df = _make_synthetic_df(50_000)
    with tempfile.TemporaryDirectory() as tmpdir:
        pq_path = Path(tmpdir) / "synthetic_50k.parquet"
        df.write_parquet(pq_path)

        eager = _bench(
            lambda: DatasetAnalysisService.query_rows(
                pl.read_parquet(pq_path),
                "bench-50k",
                filter_col="category",
                filter_value="alpha",
                sort_by="f1",
                sort_desc=True,
                offset=100,
                limit=50,
            ),
            iterations=7,
        )
        lazy = _bench(
            lambda: DatasetAnalysisService.query_parquet_lazy(
                pq_path,
                "bench-50k",
                filter_col="category",
                filter_value="alpha",
                sort_by="f1",
                sort_desc=True,
                offset=100,
                limit=50,
            ),
            iterations=7,
        )
        return {
            "rows": 50_000,
            "cols": 10,
            "parquet_size_kb": round(pq_path.stat().st_size / 1024.0, 2),
            "eager_read_and_query": eager,
            "lazy_scan_and_query": lazy,
        }


def _measure_python_worker() -> dict[str, Any]:
    python_exe = sys.executable

    cold_times_ms: list[float] = []
    for _ in range(3):
        t0 = time.perf_counter()
        subprocess.run(
            [
                python_exe,
                "-c",
                "from app.services.datasets.analysis_service import DatasetAnalysisService; "
                "from app.services.similarity.vector_math import VectorMathService",
            ],
            cwd=str(BACKEND_DIR),
            check=True,
            capture_output=True,
            text=True,
        )
        cold_times_ms.append((time.perf_counter() - t0) * 1000.0)

    spawn_t0 = time.perf_counter()
    proc = subprocess.Popen(
        [python_exe, "-u", "-m", "app.workers.stdio_worker"],
        cwd=str(BACKEND_DIR),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    assert proc.stdin is not None and proc.stdout is not None

    ready_line = proc.stdout.readline().strip()
    worker_ready_ms = (time.perf_counter() - spawn_t0) * 1000.0
    ready_payload = json.loads(ready_line)

    def rpc(req_id: str, method: str, params: dict[str, Any] | None = None) -> float:
        t0 = time.perf_counter()
        msg = json.dumps({"request_id": req_id, "method": method, "params": params or {}})
        proc.stdin.write(msg + "\n")
        proc.stdin.flush()
        while True:
            line = proc.stdout.readline()
            if not line:
                raise RuntimeError(f"Worker exited prematurely on {method}")
            parsed = json.loads(line)
            if parsed.get("type") == "progress":
                continue
            if parsed.get("request_id") == req_id:
                if not parsed.get("ok"):
                    raise RuntimeError(f"Worker error on {method}: {parsed.get('error')}")
                return (time.perf_counter() - t0) * 1000.0

    health_times = [rpc(f"h-{i}", "health") for i in range(10)]
    sample_times = [rpc(f"s-{i}", "datasets.sample") for i in range(5)]

    proc.stdin.write(json.dumps({"request_id": "bye", "method": "shutdown", "params": {}}) + "\n")
    proc.stdin.flush()
    proc.wait(timeout=10)

    return {
        "cold_process_import_ms": {
            "median_ms": round(statistics.median(cold_times_ms), 3),
            "samples_ms": [round(x, 3) for x in cold_times_ms],
        },
        "worker_spawn_to_ready_ms": round(worker_ready_ms, 3),
        "worker_ready_protocol": ready_payload.get("protocol_version"),
        "warm_health_rpc_ms": {
            "median_ms": round(statistics.median(health_times), 3),
            "mean_ms": round(statistics.mean(health_times), 3),
            "min_ms": round(min(health_times), 3),
        },
        "warm_datasets_sample_rpc_ms": {
            "median_ms": round(statistics.median(sample_times), 3),
            "mean_ms": round(statistics.mean(sample_times), 3),
            "min_ms": round(min(sample_times), 3),
        },
    }


def _measure_frontend_bundle() -> dict[str, Any]:
    assets_dir = REPO_ROOT / "web" / "dist" / "assets"
    if not assets_dir.exists():
        return {"error": f"Missing {assets_dir}"}

    js_chunks: list[dict[str, Any]] = []
    wasm_assets: list[dict[str, Any]] = []
    css_assets: list[dict[str, Any]] = []

    for path in sorted(assets_dir.iterdir()):
        if not path.is_file():
            continue
        raw_bytes = path.read_bytes()
        gz_bytes = len(gzip.compress(raw_bytes, compresslevel=6))
        entry = {
            "file": path.name,
            "raw_kb": round(len(raw_bytes) / 1024.0, 2),
            "gzip_kb": round(gz_bytes / 1024.0, 2),
        }
        if path.suffix == ".js":
            js_chunks.append(entry)
        elif path.suffix == ".wasm":
            wasm_assets.append(entry)
        elif path.suffix == ".css":
            css_assets.append(entry)

    js_chunks_sorted = sorted(js_chunks, key=lambda c: c["raw_kb"], reverse=True)
    main_entry = next((c for c in js_chunks if c["file"].startswith("index-")), None)
    return {
        "js_chunk_count": len(js_chunks),
        "main_entry_chunk": main_entry,
        "largest_js_chunks": js_chunks_sorted[:10],
        "wasm_assets": wasm_assets,
        "css_assets": css_assets,
        "total_js_raw_kb": round(sum(c["raw_kb"] for c in js_chunks), 2),
        "total_js_gzip_kb": round(sum(c["gzip_kb"] for c in js_chunks), 2),
    }


def _load_json_auto(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-16", "utf-8"):
        try:
            return json.loads(raw.decode(enc))
        except (UnicodeDecodeError, json.JSONDecodeError):
            continue
    return {}


def main() -> None:
    baseline_path = REPO_ROOT / "benchmarks" / "baseline_results.json"
    rust_path = REPO_ROOT / "benchmarks" / "rust_core_results.json"

    baseline = _load_json_auto(baseline_path)
    rust_core = _load_json_auto(rust_path)

    report: dict[str, Any] = {
        "system": {
            "os": platform.platform(),
            "machine": platform.machine(),
            "cpu_count": os.cpu_count(),
            "python_version": platform.python_version(),
        },
        "parquet_query_50k": _measure_parquet_queries(),
        "python_worker_lifecycle": _measure_python_worker(),
        "frontend_bundle": _measure_frontend_bundle(),
        "baseline_reference": {
            "vectors": baseline.get("vectors"),
            "embeddings": baseline.get("embeddings"),
            "rows_50000_correlations_spearman": baseline.get("datasets", {})
            .get("rows_50000", {})
            .get("correlations_spearman"),
            "frontend_baseline": baseline.get("frontend_baseline"),
        },
        "rust_core_reference": rust_core,
    }

    out_path = REPO_ROOT / "benchmarks" / "post_migration_results.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Wrote post-migration benchmarks to {out_path}")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
