from pathlib import Path

import polars as pl
import pytest

from app.core.config import settings
from app.workers.dispatcher import WorkerDispatchError, dispatch_command


def test_list_datasets_includes_sample(isolated_storage: Path):
    data = dispatch_command("datasets.list", {})
    assert data["total"] >= 1
    ids = [d["id"] for d in data["datasets"]]
    assert "sample-iris-dataset" in ids


def test_upload_list_get_and_delete_csv(isolated_storage: Path, tmp_path: Path):
    csv_file = tmp_path / "metrics.csv"
    csv_file.write_bytes(b"feature_a,feature_b,category\n1.0,10,alpha\n2.5,20,beta\n3.0,,alpha\n")

    uploaded = dispatch_command(
        "datasets.ingest_file",
        {"file_path": str(csv_file), "filename": "metrics.csv", "name": "Custom Metrics CSV"},
    )
    dataset_id = uploaded["summary"]["id"]

    assert uploaded["summary"]["name"] == "Custom Metrics CSV"
    assert uploaded["summary"]["row_count"] == 3
    assert uploaded["summary"]["column_count"] == 3
    assert uploaded["summary"]["is_sample"] is False
    assert uploaded["summary"]["source_format"] == "csv"

    assert (isolated_storage / "processed" / f"{dataset_id}.parquet").exists()

    list_res = dispatch_command("datasets.list", {})
    assert any(d["id"] == dataset_id for d in list_res["datasets"])

    get_res = dispatch_command("datasets.get", {"dataset_id": dataset_id})
    assert get_res["summary"]["id"] == dataset_id

    del_res = dispatch_command("datasets.delete", {"dataset_id": dataset_id})
    assert del_res["deleted"] is True

    assert not (isolated_storage / "processed" / f"{dataset_id}.parquet").exists()
    with pytest.raises(WorkerDispatchError) as exc_info:
        dispatch_command("datasets.get", {"dataset_id": dataset_id})
    assert exc_info.value.status == 404


def test_upload_excel_xlsx(isolated_storage: Path, tmp_path: Path):
    df = pl.DataFrame({"x": [1, 2, 3], "y": [4.5, 5.5, 6.5]})
    xlsx_path = tmp_path / "workbook.xlsx"
    df.write_excel(xlsx_path)

    data = dispatch_command(
        "datasets.ingest_file",
        {"file_path": str(xlsx_path), "filename": "workbook.xlsx"},
    )
    assert data["summary"]["source_format"] == "xlsx"
    assert data["summary"]["row_count"] == 3


def test_upload_rejects_invalid_extension_and_traversal(isolated_storage: Path, tmp_path: Path):
    py_file = tmp_path / "script.py"
    py_file.write_bytes(b"print('hi')")
    with pytest.raises(WorkerDispatchError) as bad_ext:
        dispatch_command(
            "datasets.ingest_file",
            {"file_path": str(py_file), "filename": "script.py"},
        )
    assert bad_ext.value.status == 400

    trav_file = tmp_path / "valid_temp.csv"
    trav_file.write_bytes(b"a,b\n1,2\n")
    with pytest.raises(WorkerDispatchError) as traversal:
        dispatch_command(
            "datasets.ingest_file",
            {"file_path": str(trav_file), "filename": "../../etc/passwd.csv"},
        )
    assert traversal.value.status == 400

    empty_file = tmp_path / "empty.csv"
    empty_file.write_bytes(b"")
    with pytest.raises(WorkerDispatchError) as empty_err:
        dispatch_command(
            "datasets.ingest_file",
            {"file_path": str(empty_file), "filename": "empty.csv"},
        )
    assert empty_err.value.status == 400


def test_upload_enforces_size_limit(
    isolated_storage: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 0)
    tiny_file = tmp_path / "tiny.csv"
    tiny_file.write_bytes(b"a,b\n1,2\n")
    with pytest.raises(WorkerDispatchError) as exc_info:
        dispatch_command(
            "datasets.ingest_file",
            {"file_path": str(tiny_file), "filename": "tiny.csv"},
        )
    assert exc_info.value.status == 413


def test_cannot_delete_sample_dataset(isolated_storage: Path):
    with pytest.raises(WorkerDispatchError) as exc_info:
        dispatch_command("datasets.delete", {"dataset_id": "sample-iris-dataset"})
    assert exc_info.value.status == 403
