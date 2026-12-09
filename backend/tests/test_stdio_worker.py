import json
import sqlite3
import subprocess
import sys
import threading
import time
from pathlib import Path

from app.workers.dispatcher import WorkerDispatchError, dispatch_command


def test_dispatcher_covers_all_five_modules(isolated_storage: Path) -> None:
    health = dispatch_command("health")
    assert health["status"] == "healthy"
    assert health["environment"] == "desktop-native-worker"

    # 1. Datasets
    ds_list = dispatch_command("datasets.list")
    assert ds_list["total"] >= 1
    sample_ds = dispatch_command("datasets.sample")
    assert sample_ds["summary"]["row_count"] == 30
    corr = dispatch_command(
        "datasets.correlations", {"dataset_id": "sample-iris-dataset", "method": "spearman"}
    )
    assert len(corr["columns"]) == 4

    # 2. Vectors
    sim = dispatch_command("vectors.similarity", {"vector_a": [1, 0], "vector_b": [0, 1]})
    assert sim["cosine_similarity"] == 0.0
    assert sim["angle_degrees"] == 90.0

    # 3. Embeddings
    spaces = dispatch_command("embeddings.spaces")
    assert spaces["total"] >= 1
    proj = dispatch_command(
        "embeddings.project",
        {
            "space_id": "sample-ai-concepts-embeddings",
            "payload": {"method": "pca", "dimensions": 2, "n_clusters": 3, "perplexity": 10},
        },
    )
    assert len(proj["points"]) == 18

    # 4. RAG
    cols = dispatch_command("rag.collections")
    assert cols["total"] >= 1
    rag_res = dispatch_command(
        "rag.search",
        {
            "collection_id": "sample-xakugraph-rag-docs",
            "query": "vector similarity cosine",
            "top_k": 2,
        },
    )
    assert len(rag_res["results"]) == 2

    # 5. ML
    runs = dispatch_command("ml.runs")
    assert runs["total"] >= 2
    iris_run = dispatch_command("ml.get_run", {"run_id": "sample-ml-iris-classification"})
    assert iris_run["classification"]["accuracy"] > 0.8


def test_dispatcher_cooperative_cancellation_and_errors(isolated_storage: Path) -> None:
    cancel_ev = threading.Event()
    cancel_ev.set()
    try:
        dispatch_command("datasets.list", cancel_event=cancel_ev)
        raise AssertionError("Expected cancellation error")
    except WorkerDispatchError as err:
        assert err.code == "CANCELLED"
        assert err.status == 499


def test_stdio_worker_subprocess_roundtrip_and_clean_shutdown() -> None:
    backend_dir = Path(__file__).resolve().parent.parent
    proc = subprocess.Popen(
        [sys.executable, "-m", "app.workers.stdio_worker"],
        cwd=backend_dir,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    assert proc.stdin is not None
    assert proc.stdout is not None

    try:
        ready_line = proc.stdout.readline()
        ready = json.loads(ready_line)
        assert ready["type"] == "ready"
        assert ready["protocol_version"] == "1.0"

        # Ping
        proc.stdin.write(json.dumps({"request_id": "req-1", "method": "ping"}) + "\n")
        proc.stdin.flush()
        pong = json.loads(proc.stdout.readline())
        assert pong["request_id"] == "req-1"
        assert pong["ok"] is True
        assert pong["result"]["pong"] is True

        # Health + Vector math + Sample dataset via worker pipe
        proc.stdin.write(
            json.dumps(
                {
                    "request_id": "req-2",
                    "method": "datasets.sample",
                    "job_id": "job-sample",
                }
            )
            + "\n"
        )
        proc.stdin.flush()
        resp2 = json.loads(proc.stdout.readline())
        assert resp2["request_id"] == "req-2"
        assert resp2["ok"] is True
        assert resp2["result"]["summary"]["row_count"] == 30

        # Cancel nonexistent job returns cleanly
        proc.stdin.write(
            json.dumps(
                {
                    "request_id": "req-3",
                    "method": "cancel",
                    "params": {"job_id": "nonexistent"},
                }
            )
            + "\n"
        )
        proc.stdin.flush()
        resp3 = json.loads(proc.stdout.readline())
        assert resp3["ok"] is True
        assert resp3["result"]["cancelled"] is False

        # Clean shutdown
        proc.stdin.write(json.dumps({"request_id": "req-4", "method": "shutdown"}) + "\n")
        proc.stdin.flush()
        resp4 = json.loads(proc.stdout.readline())
        assert resp4["ok"] is True
        assert resp4["result"]["shutting_down"] is True

        exit_code = proc.wait(timeout=5)
        assert exit_code == 0
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=3)


def test_existing_user_sqlite_database_compatibility() -> None:
    repo_root = Path(__file__).resolve().parent.parent.parent
    db_path = repo_root / "data" / "xakugraph.db"
    if not db_path.exists():
        return

    with sqlite3.connect(db_path) as conn:
        rows = conn.execute("SELECT id, name FROM datasets").fetchall()
    if any(r[0] == "ds-df1d6c1dfa19" for r in rows):
        ds_list = dispatch_command("datasets.list")
        assert any(d["id"] == "ds-df1d6c1dfa19" for d in ds_list["datasets"])
        insp = dispatch_command("datasets.get", {"dataset_id": "ds-df1d6c1dfa19"})
        assert insp["summary"]["name"] == "product-sample.csv"
        t0 = time.perf_counter()
        rows_res = dispatch_command(
            "datasets.query_rows", {"dataset_id": "ds-df1d6c1dfa19", "limit": 10}
        )
        assert rows_res["total_rows"] >= 1
        assert (time.perf_counter() - t0) < 5.0


def test_stdio_worker_respects_portable_data_dir_and_unicode_path(tmp_path: Path) -> None:
    import os

    backend_dir = Path(__file__).resolve().parent.parent
    portable_data = tmp_path / "Xaku Portable 日本語" / "data"
    env = dict(os.environ)
    env.pop("PYTHONUTF8", None)
    env.pop("PYTHONIOENCODING", None)
    env["XAKUGRAPH_DATA_DIR"] = str(portable_data)
    env["XAKUGRAPH_RUNTIME_MODE"] = "portable"

    proc = subprocess.Popen(
        [sys.executable, "-u", "-m", "app.workers.stdio_worker"],
        cwd=str(backend_dir),
        env=env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    try:
        assert proc.stdout is not None and proc.stdin is not None
        ready = json.loads(proc.stdout.readline())
        assert ready["type"] == "ready"

        proc.stdin.write(json.dumps({"request_id": "p1", "method": "health"}) + "\n")
        proc.stdin.flush()
        health = json.loads(proc.stdout.readline())
        assert health["ok"] is True
        assert health["result"]["system_info"]["runtime_mode"] == "portable"
        assert (
            Path(health["result"]["system_info"]["data_dir"]).resolve() == portable_data.resolve()
        )

        proc.stdin.write(json.dumps({"request_id": "p2", "method": "datasets.list"}) + "\n")
        proc.stdin.flush()
        ds_list = json.loads(proc.stdout.readline())
        assert ds_list["ok"] is True
        assert (portable_data / "xakugraph.db").is_file()

        proc.stdin.write(json.dumps({"request_id": "p3", "method": "shutdown"}) + "\n")
        proc.stdin.flush()
        proc.wait(timeout=5)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=3)
