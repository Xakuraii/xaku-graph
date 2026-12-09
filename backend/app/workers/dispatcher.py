"""Pure service-layer command dispatcher for the persistent Python worker.

This module intentionally avoids importing FastAPI or HTTP transport packages so
the native Tauri desktop runtime can execute all Python AI/ML/Polars services over
stdin/stdout IPC without an HTTP server.
"""

from __future__ import annotations

import gc
import platform
import sys
import threading
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.core.config import settings
from app.schemas.embedding import (
    CreateDatasetEmbeddingSpaceRequest,
    CreateTextEmbeddingSpaceRequest,
    ProjectionRequest,
)
from app.schemas.ml import MlImportRequest, MlTrainRequest
from app.schemas.rag import (
    CreateRagSandboxRequest,
    ExternalConnectionConfig,
    RagCompareRequest,
    RagSearchRequest,
)
from app.schemas.vector import (
    VectorInspectRequest,
    VectorMatrixRequest,
    VectorSearchRequest,
    VectorSimilarityRequest,
)
from app.services.addons.addon_service import (
    AddonCancelledError,
    AddonInstallError,
    addon_service,
    ensure_addons_path_registered,
)
from app.services.datasets.analysis_service import DatasetAnalysisService
from app.services.datasets.dataset_service import (
    DatasetNotFoundError,
    DatasetProtectedError,
    UploadTooLargeError,
    dataset_service,
)
from app.services.datasets.loaders import PathSecurityError
from app.services.embeddings.adapters import (
    AdapterUnavailableError,
    ModalityMismatchError,
    embedding_adapter_registry,
)
from app.services.embeddings.embedding_service import (
    EmbeddingSpaceNotFoundError,
    EmbeddingSpaceProtectedError,
    embedding_service,
)
from app.services.machine_learning.ml_service import (
    MlProtectedRunError,
    MlRunNotFoundError,
    MlTrainingError,
    ml_service,
)
from app.services.rag.rag_service import rag_service
from app.services.similarity.vector_math import VectorMathService
from app.services.vector_databases.connectors import (
    CollectionNotFoundError,
    ConnectorUnavailableError,
    ReadOnlyViolationError,
)
from app.services.visualization.reducers import ReducerUnavailableError

# Register any previously downloaded Desktop optional packs on worker startup.
ensure_addons_path_registered()

ProgressCallback = Callable[[str, float | None], None]


class JobCancelledError(RuntimeError):
    """Raised when a running worker job is cancelled cooperatively."""


class WorkerDispatchError(Exception):
    """Structured domain error mapped to worker protocol error codes."""

    def __init__(self, code: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def _check_cancelled(cancel_event: threading.Event | None) -> None:
    if cancel_event is not None and cancel_event.is_set():
        raise JobCancelledError("Operation was cancelled by user.")


def _dump(obj: Any) -> Any:
    if hasattr(obj, "model_dump"):
        return obj.model_dump(mode="json")
    if isinstance(obj, list):
        return [_dump(item) for item in obj]
    return obj


def _build_health() -> dict[str, Any]:
    return {
        "status": "healthy",
        "version": settings.VERSION,
        "environment": "desktop-native-worker",
        "timestamp": datetime.now(UTC).isoformat(),
        "modules": {
            "datasets": {
                "name": "Dataset Visualization",
                "phase": 2,
                "status": "completed",
                "description": "CSV, JSON, JSONL, Parquet, and Excel import, statistics, distributions, quality checks, outliers, and correlations",
            },
            "embeddings": {
                "name": "Embedding Visualization",
                "phase": 3,
                "status": "completed",
                "description": "Text & image embedding adapters, local .npy cache, PCA/t-SNE/UMAP projections, clustering, and 2D/3D inspection",
            },
            "vectors": {
                "name": "Vector & Similarity Explorer",
                "phase": 4,
                "status": "completed",
                "description": "Vector inspection, L2 normalization, cosine/euclidean/manhattan/dot metrics, and native xakugraph-core acceleration",
            },
            "rag": {
                "name": "RAG Visualization",
                "phase": 5,
                "status": "completed",
                "description": "Document & chunk inspection, read-only ChromaDB/Qdrant connectors, retrieval playground, and side-by-side comparison",
            },
            "machine_learning": {
                "name": "ML Visualization",
                "phase": 6,
                "status": "completed",
                "description": "Training/validation curves, confusion matrix, classification/regression diagnostics, permutation feature importance, and prediction error inspection",
            },
        },
        "system_info": {
            "python_version": sys.version,
            "platform": platform.platform(),
            "debug": settings.DEBUG,
            "runtime_mode": settings.RUNTIME_MODE,
            "data_dir": str(settings.DATA_DIR),
            "is_frozen": bool(getattr(sys, "frozen", False)),
        },
    }


def _unload_idle_models() -> dict[str, Any]:
    unloaded = 0
    for info in embedding_adapter_registry.list_models():
        adapter = embedding_adapter_registry.get(info.model_id)
        if hasattr(adapter, "_model") and getattr(adapter, "_model", None) is not None:
            adapter._model = None  # noqa: SLF001
            unloaded += 1
    gc.collect()
    return {"unloaded_models": unloaded}


def dispatch_command(
    method: str,
    params: dict[str, Any] | None = None,
    *,
    cancel_event: threading.Event | None = None,
    progress_cb: ProgressCallback | None = None,
) -> Any:
    """Execute a processing command against XakuGraph application services."""
    args = params or {}
    ensure_addons_path_registered()

    try:
        _check_cancelled(cancel_event)
        if method == "health":
            return _build_health()

        if method == "worker.unload_idle_models":
            return _unload_idle_models()

        if method == "addons.list":
            return _dump(addon_service.list_packs())

        if method == "addons.install":
            pack_id = str(args.get("pack_id", ""))
            return _dump(
                addon_service.install_pack(
                    pack_id,
                    cancel_event=cancel_event,
                    progress_cb=progress_cb,
                )
            )

        # --- Datasets ---
        if method == "datasets.list":
            return _dump(dataset_service.list_datasets())

        if method == "datasets.sample":
            return _dump(dataset_service.load_sample_dataset())

        if method == "datasets.get":
            return _dump(dataset_service.get_dataset(str(args["dataset_id"])))

        if method == "datasets.ingest_file":
            staged_path = Path(str(args["file_path"])).resolve()
            original_name = str(args.get("filename") or staged_path.name)
            display_name = args.get("name")
            if not staged_path.is_file():
                raise DatasetNotFoundError(f"Staged dataset file not found: {staged_path}")
            if progress_cb:
                progress_cb("Parsing dataset file", 25.0)
            try:
                with staged_path.open("rb") as fh:
                    res = dataset_service.upload_dataset(
                        filename=original_name,
                        file_stream=fh,
                        display_name=display_name,
                    )
            finally:
                if args.get("cleanup_staged", True):
                    staged_path.unlink(missing_ok=True)
            if progress_cb:
                progress_cb("Completed dataset ingestion", 100.0)
            return _dump(res)

        if method == "datasets.delete":
            return _dump(dataset_service.delete_dataset(str(args["dataset_id"])))

        if method == "datasets.query_rows":
            dataset_id = str(args["dataset_id"])
            if hasattr(dataset_service, "query_dataset_rows"):
                res = dataset_service.query_dataset_rows(
                    dataset_id=dataset_id,
                    search=args.get("search"),
                    filter_col=args.get("filter_col"),
                    filter_value=args.get("filter_value"),
                    sort_by=args.get("sort_by"),
                    sort_desc=bool(args.get("sort_desc", False)),
                    offset=int(args.get("offset", 0)),
                    limit=int(args.get("limit", 50)),
                )
            else:
                _, df = dataset_service.load_dataframe(dataset_id)
                res = DatasetAnalysisService.query_rows(
                    df=df,
                    dataset_id=dataset_id,
                    search=args.get("search"),
                    filter_col=args.get("filter_col"),
                    filter_value=args.get("filter_value"),
                    sort_by=args.get("sort_by"),
                    sort_desc=bool(args.get("sort_desc", False)),
                    offset=int(args.get("offset", 0)),
                    limit=int(args.get("limit", 50)),
                )
            return _dump(res)

        if method == "datasets.distributions":
            dataset_id = str(args["dataset_id"])
            _, df = dataset_service.load_dataframe(dataset_id)
            _check_cancelled(cancel_event)
            return _dump(
                DatasetAnalysisService.compute_distributions(
                    df=df,
                    dataset_id=dataset_id,
                    bins=int(args.get("bins", 15)),
                    top_categories=int(args.get("top_categories", 15)),
                )
            )

        if method == "datasets.quality":
            dataset_id = str(args["dataset_id"])
            _, df = dataset_service.load_dataframe(dataset_id)
            _check_cancelled(cancel_event)
            return _dump(DatasetAnalysisService.compute_quality(df=df, dataset_id=dataset_id))

        if method == "datasets.correlations":
            dataset_id = str(args["dataset_id"])
            _, df = dataset_service.load_dataframe(dataset_id)
            _check_cancelled(cancel_event)
            corr_method = args.get("method", "pearson")
            return _dump(
                DatasetAnalysisService.compute_correlations(
                    df=df,
                    dataset_id=dataset_id,
                    method=corr_method,
                )
            )

        # --- Vectors ---
        if method == "vectors.similarity":
            req = VectorSimilarityRequest.model_validate(args)
            return _dump(VectorMathService.compute_similarity(req.vector_a, req.vector_b))

        if method == "vectors.inspect":
            req = VectorInspectRequest.model_validate(args)
            return _dump(VectorMathService.inspect_vector(req.values, label=req.label))

        if method == "vectors.search":
            req = VectorSearchRequest.model_validate(args)
            return _dump(
                VectorMathService.search_neighbors(
                    query_vector=req.query_vector,
                    vectors=req.vectors,
                    space_id=req.space_id,
                    metric=req.metric,
                    top_k=req.top_k,
                )
            )

        if method == "vectors.matrix":
            req = VectorMatrixRequest.model_validate(args)
            return _dump(
                VectorMathService.compute_pairwise_matrix(
                    vectors=req.vectors,
                    metric=req.metric,
                )
            )

        # --- Embeddings ---
        if method == "embeddings.models":
            modality = args.get("modality")
            return _dump(embedding_service.list_models(modality=modality))

        if method == "embeddings.reducers":
            return _dump(embedding_service.list_reducers())

        if method == "embeddings.spaces":
            return _dump(embedding_service.list_spaces())

        if method == "embeddings.sample":
            return _dump(embedding_service.ensure_sample_space())

        if method == "embeddings.create_text":
            req = CreateTextEmbeddingSpaceRequest.model_validate(args)
            if progress_cb:
                progress_cb("Generating text embeddings", 30.0)
            res = embedding_service.create_text_space(req)
            _check_cancelled(cancel_event)
            return _dump(res)

        if method == "embeddings.create_from_dataset":
            req = CreateDatasetEmbeddingSpaceRequest.model_validate(args)
            if progress_cb:
                progress_cb("Encoding dataset column", 30.0)
            res = embedding_service.create_text_space_from_dataset(req)
            _check_cancelled(cancel_event)
            return _dump(res)

        if method == "embeddings.create_image_files":
            name = str(args.get("name", "Local Image Embeddings"))
            model_id = str(args.get("model_id", "local-image-descriptor-96"))
            files_arg = args.get("files", [])
            payloads: list[tuple[str, bytes]] = []
            cleanup_paths: list[Path] = []
            try:
                for item in files_arg:
                    fpath = Path(str(item["file_path"])).resolve()
                    fname = str(item.get("filename") or fpath.name)
                    if not fpath.is_file():
                        raise ValueError(f"Staged image file not found: {fpath}")
                    cleanup_paths.append(fpath)
                    raw = fpath.read_bytes()
                    if not raw:
                        raise ValueError(f"Uploaded image '{fname}' is empty.")
                    payloads.append((fname, raw))
                if progress_cb:
                    progress_cb("Generating image embeddings", 40.0)
                _check_cancelled(cancel_event)
                return _dump(
                    embedding_service.create_image_space(
                        name=name,
                        model_id=model_id,
                        image_files=payloads,
                    )
                )
            finally:
                if args.get("cleanup_staged", True):
                    for p in cleanup_paths:
                        p.unlink(missing_ok=True)

        if method == "embeddings.delete":
            return _dump(embedding_service.delete_space(str(args["space_id"])))

        if method == "embeddings.project":
            space_id = str(args["space_id"])
            req = ProjectionRequest.model_validate(args["payload"])
            if progress_cb:
                progress_cb(f"Computing {req.method.upper()} projection", 35.0)
            res = embedding_service.project_space(space_id, req)
            _check_cancelled(cancel_event)
            return _dump(res)

        if method == "embeddings.inspect_point":
            return _dump(
                embedding_service.inspect_point(
                    space_id=str(args["space_id"]),
                    point_index=int(args["point_index"]),
                    top_k=int(args.get("top_k", 5)),
                )
            )

        # --- RAG ---
        if method == "rag.connectors":
            return _dump(rag_service.list_connectors())

        if method == "rag.collections":
            return _dump(rag_service.list_collections(connector_type="local_rag"))

        if method == "rag.inspect":
            return _dump(
                rag_service.inspect_collection(
                    collection_id=str(args["collection_id"]),
                    connector_type="local_rag",
                    doc_id=args.get("doc_id"),
                    search=args.get("search"),
                    offset=int(args.get("offset", 0)),
                    limit=int(args.get("limit", 50)),
                )
            )

        if method == "rag.external_collections":
            cfg = ExternalConnectionConfig.model_validate(args)
            return _dump(
                rag_service.list_collections(
                    connector_type=cfg.connector_type,
                    connection_config=cfg,
                )
            )

        if method == "rag.external_inspect":
            cfg = ExternalConnectionConfig.model_validate(args["config"])
            if not cfg.collection_name:
                raise ValueError("collection_name is required to inspect an external collection.")
            return _dump(
                rag_service.inspect_collection(
                    collection_id=cfg.collection_name,
                    connector_type=cfg.connector_type,
                    offset=int(args.get("offset", 0)),
                    limit=int(args.get("limit", 50)),
                    connection_config=cfg,
                )
            )

        if method == "rag.create_sandbox":
            req = CreateRagSandboxRequest.model_validate(args)
            if progress_cb:
                progress_cb("Chunking and indexing documents", 40.0)
            return _dump(rag_service.create_sandbox_collection(req))

        if method == "rag.delete_sandbox":
            return _dump(rag_service.delete_sandbox_collection(str(args["collection_id"])))

        if method == "rag.search":
            req = RagSearchRequest.model_validate(args)
            return _dump(rag_service.search(req))

        if method == "rag.compare":
            req = RagCompareRequest.model_validate(args)
            return _dump(rag_service.compare(req))

        # --- Machine Learning ---
        if method == "ml.runs":
            return _dump(ml_service.list_runs())

        if method == "ml.get_run":
            return _dump(ml_service.get_run(str(args["run_id"])))

        if method == "ml.train":
            req = MlTrainRequest.model_validate(args)
            if progress_cb:
                progress_cb(f"Training {req.algorithm} model", 25.0)
            res = ml_service.train_on_dataset(req)
            _check_cancelled(cancel_event)
            return _dump(res)

        if method == "ml.import_run":
            req = MlImportRequest.model_validate(args)
            return _dump(ml_service.import_evaluation_run(req))

        if method == "ml.delete_run":
            return _dump(ml_service.delete_run(str(args["run_id"])))

        raise WorkerDispatchError("UNKNOWN_METHOD", f"Unsupported worker method '{method}'", 400)

    except (JobCancelledError, AddonCancelledError) as err:
        raise WorkerDispatchError("CANCELLED", str(err), 499) from err
    except (
        DatasetNotFoundError,
        EmbeddingSpaceNotFoundError,
        CollectionNotFoundError,
        MlRunNotFoundError,
    ) as err:
        raise WorkerDispatchError("NOT_FOUND", str(err), 404) from err
    except (
        DatasetProtectedError,
        EmbeddingSpaceProtectedError,
        ReadOnlyViolationError,
        MlProtectedRunError,
    ) as err:
        raise WorkerDispatchError("FORBIDDEN", str(err), 403) from err
    except UploadTooLargeError as err:
        raise WorkerDispatchError("TOO_LARGE", str(err), 413) from err
    except (
        AdapterUnavailableError,
        ReducerUnavailableError,
        ConnectorUnavailableError,
    ) as err:
        raise WorkerDispatchError("UNAVAILABLE", str(err), 501) from err
    except (
        PathSecurityError,
        ModalityMismatchError,
        MlTrainingError,
        AddonInstallError,
        ValueError,
        KeyError,
    ) as err:
        raise WorkerDispatchError("BAD_REQUEST", str(err), 400) from err
    except WorkerDispatchError:
        raise
    except Exception as err:
        raise WorkerDispatchError("INTERNAL", str(err), 500) from err
