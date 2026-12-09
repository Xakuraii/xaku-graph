from pathlib import Path

import pytest

from app.services.machine_learning.ml_service import SAMPLE_IRIS_RUN_ID
from app.workers.dispatcher import WorkerDispatchError, dispatch_command


def test_list_and_get_ml_runs_dispatch(isolated_storage: Path) -> None:
    data = dispatch_command("ml.runs", {})
    assert data["total"] >= 2

    detail = dispatch_command("ml.get_run", {"run_id": SAMPLE_IRIS_RUN_ID})
    assert detail["task_type"] == "classification"
    assert len(detail["training_history"]) == 10
    assert detail["classification"]["accuracy"] > 0.8


def test_train_import_and_delete_ml_run_dispatch(isolated_storage: Path) -> None:
    trained = dispatch_command(
        "ml.train",
        {
            "name": "Worker Iris GBDT",
            "dataset_id": "sample-iris-dataset",
            "task_type": "classification",
            "target_column": "species",
            "algorithm": "gradient_boosting",
            "n_steps": 5,
            "test_size": 0.25,
        },
    )
    assert trained["source"] == "local_training"
    assert len(trained["training_history"]) == 5

    imported = dispatch_command(
        "ml.import_run",
        {
            "name": "Worker Imported Regression",
            "task_type": "regression",
            "algorithm": "lightgbm",
            "target_column": "score",
            "predictions": [
                {"actual": 5.0, "predicted": 5.2},
                {"actual": 10.0, "predicted": 9.7},
                {"actual": 15.0, "predicted": 14.9},
            ],
        },
    )
    assert imported["regression"]["r2"] > 0.95

    del_res = dispatch_command("ml.delete_run", {"run_id": trained["id"]})
    assert del_res["deleted"] is True


def test_ml_dispatch_error_codes(isolated_storage: Path) -> None:
    with pytest.raises(WorkerDispatchError) as prot:
        dispatch_command("ml.delete_run", {"run_id": SAMPLE_IRIS_RUN_ID})
    assert prot.value.status == 403

    with pytest.raises(WorkerDispatchError) as missing_run:
        dispatch_command("ml.get_run", {"run_id": "nonexistent-id"})
    assert missing_run.value.status == 404

    with pytest.raises(WorkerDispatchError) as missing_ds:
        dispatch_command(
            "ml.train",
            {
                "dataset_id": "missing-ds",
                "task_type": "classification",
                "target_column": "species",
            },
        )
    assert missing_ds.value.status == 404

    with pytest.raises(WorkerDispatchError) as bad_target:
        dispatch_command(
            "ml.train",
            {
                "dataset_id": "sample-iris-dataset",
                "task_type": "regression",
                "target_column": "species",
                "algorithm": "ridge",
            },
        )
    assert bad_target.value.status == 400
