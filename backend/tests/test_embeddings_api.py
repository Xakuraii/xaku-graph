import io
from pathlib import Path

import pytest
from PIL import Image

from app.workers.dispatcher import WorkerDispatchError, dispatch_command


def _write_png(path: Path, rgb: tuple[int, int, int]) -> Path:
    img = Image.new("RGB", (32, 32), color=rgb)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    path.write_bytes(buf.getvalue())
    return path


def test_list_models_and_reducers(isolated_storage: Path):
    models = dispatch_command("embeddings.models", {})
    modalities = {m["modality"] for m in models}
    assert {"text", "image"}.issubset(modalities)

    reducers = dispatch_command("embeddings.reducers", {})
    methods = {r["method"] for r in reducers}
    assert methods == {"pca", "tsne", "umap"}


def test_sample_space_pca_tsne_filter_and_point_inspection(isolated_storage: Path):
    spaces = dispatch_command("embeddings.spaces", {})
    assert any(s["id"] == "sample-ai-concepts-embeddings" for s in spaces["spaces"])

    # PCA 2D
    data_2d = dispatch_command(
        "embeddings.project",
        {
            "space_id": "sample-ai-concepts-embeddings",
            "payload": {"method": "pca", "dimensions": 2, "n_clusters": 3},
        },
    )
    assert data_2d["total_points"] == 18
    assert data_2d["filtered_points"] == 18
    assert len(data_2d["clusters"]) == 3
    assert data_2d["explained_variance_ratio"] is not None
    assert data_2d["points"][0]["z"] is None

    # PCA 3D
    data_3d = dispatch_command(
        "embeddings.project",
        {
            "space_id": "sample-ai-concepts-embeddings",
            "payload": {"method": "pca", "dimensions": 3, "n_clusters": 3},
        },
    )
    assert data_3d["points"][0]["z"] is not None

    # t-SNE 2D with metadata filter
    tsne_data = dispatch_command(
        "embeddings.project",
        {
            "space_id": "sample-ai-concepts-embeddings",
            "payload": {
                "method": "tsne",
                "dimensions": 2,
                "n_clusters": 3,
                "perplexity": 5.0,
                "filter_key": "category",
                "filter_value": "RAG",
            },
        },
    )
    assert tsne_data["total_points"] == 18
    assert tsne_data["filtered_points"] == 6

    # Point inspection computes exact high-dim nearest neighbors
    pt = dispatch_command(
        "embeddings.inspect_point",
        {"space_id": "sample-ai-concepts-embeddings", "point_index": 0, "top_k": 4},
    )
    assert pt["original_dimension"] == 128
    assert pt["similarity_basis"] == "original_high_dimensional_vectors"
    assert len(pt["neighbors"]) == 4
    sims = [n["cosine_similarity"] for n in pt["neighbors"]]
    assert sims == sorted(sims, reverse=True)


def test_create_text_dataset_image_spaces_and_delete(isolated_storage: Path, tmp_path: Path):
    text_res = dispatch_command(
        "embeddings.create_text",
        {
            "name": "Custom Sentences",
            "model_id": "local-text-tfidf-64",
            "items": [
                {"text": "Polars columnar worker", "label": "S1", "metadata": {"tag": "data"}},
                {"text": "Python worker IPC engine", "label": "S2", "metadata": {"tag": "data"}},
                {"text": "Rust cargo crate math", "label": "S3", "metadata": {"tag": "rust"}},
            ],
        },
    )
    text_space_id = text_res["id"]
    assert text_res["dimensions"] == 64

    # Reject image model on text endpoint
    with pytest.raises(WorkerDispatchError) as mismatch_err:
        dispatch_command(
            "embeddings.create_text",
            {
                "name": "Bad Modality",
                "model_id": "local-image-descriptor-96",
                "items": [{"text": "one"}, {"text": "two"}],
            },
        )
    assert mismatch_err.value.status == 400

    # Create from built-in Iris dataset
    ds_res = dispatch_command(
        "embeddings.create_from_dataset",
        {
            "dataset_id": "sample-iris-dataset",
            "text_column": "species",
            "metadata_columns": ["species"],
            "model_id": "local-text-hash-128",
            "max_rows": 15,
        },
    )
    assert ds_res["item_count"] == 15
    assert ds_res["source_dataset_id"] == "sample-iris-dataset"

    # Create image embedding space via staged paths
    p1 = _write_png(tmp_path / "red1.png", (240, 10, 10))
    p2 = _write_png(tmp_path / "red2.png", (225, 25, 20))
    p3 = _write_png(tmp_path / "blue.png", (10, 20, 240))
    img_space = dispatch_command(
        "embeddings.create_image_files",
        {
            "name": "Color Patches",
            "model_id": "local-image-descriptor-96",
            "files": [
                {"file_path": str(p1), "filename": "red1.png"},
                {"file_path": str(p2), "filename": "red2.png"},
                {"file_path": str(p3), "filename": "blue.png"},
            ],
        },
    )
    assert img_space["modality"] == "image"
    assert img_space["dimensions"] == 96

    # Inspect point 0 (red1) -> nearest neighbor should be point 1 (red2), not blue
    img_pt = dispatch_command(
        "embeddings.inspect_point",
        {"space_id": img_space["id"], "point_index": 0, "top_k": 2},
    )
    assert img_pt["neighbors"][0]["label"] == "red2.png"

    # Delete user space
    del_res = dispatch_command("embeddings.delete", {"space_id": text_space_id})
    assert del_res["deleted"] is True

    # Sample space protected
    with pytest.raises(WorkerDispatchError) as prot_err:
        dispatch_command("embeddings.delete", {"space_id": "sample-ai-concepts-embeddings"})
    assert prot_err.value.status == 403
