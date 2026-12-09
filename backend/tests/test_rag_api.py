from pathlib import Path

import pytest

from app.workers.dispatcher import WorkerDispatchError, dispatch_command


def test_list_connectors_and_sample_collection(isolated_storage: Path):
    connectors = dispatch_command("rag.connectors", {})
    assert len(connectors) == 3
    assert all(c["read_only"] is True for c in connectors)

    cols = dispatch_command("rag.collections", {})
    assert any(c["id"] == "sample-xakugraph-rag-docs" for c in cols["collections"])

    data = dispatch_command("rag.inspect", {"collection_id": "sample-xakugraph-rag-docs"})
    assert data["collection"]["is_sample"] is True
    assert len(data["documents"]) == 5
    assert len(data["chunks"]) >= 5

    doc_filter = dispatch_command(
        "rag.inspect",
        {"collection_id": "sample-xakugraph-rag-docs", "doc_id": "doc-polars-datasets"},
    )
    assert all(ch["doc_id"] == "doc-polars-datasets" for ch in doc_filter["chunks"])


def test_rag_search_and_metadata_filtering(isolated_storage: Path):
    data = dispatch_command(
        "rag.search",
        {
            "collection_id": "sample-xakugraph-rag-docs",
            "query": "Polars Parquet tabular missing values and outliers",
            "top_k": 3,
            "metric": "cosine_similarity",
        },
    )
    assert data["similarity_basis"] == "original_high_dimensional_vectors"
    assert data["query_vector_dimension"] == 128
    assert len(data["results"]) == 3
    assert data["results"][0]["doc_id"] == "doc-polars-datasets"

    filtered = dispatch_command(
        "rag.search",
        {
            "collection_id": "sample-xakugraph-rag-docs",
            "query": "vector similarity distance",
            "top_k": 5,
            "filter_key": "topic",
            "filter_value": "Vectors",
        },
    )
    assert all(r["metadata"].get("topic") == "Vectors" for r in filtered["results"])


def test_rag_sandbox_creation_comparison_and_deletion(isolated_storage: Path):
    with pytest.raises(WorkerDispatchError) as bad_sandbox:
        dispatch_command(
            "rag.create_sandbox",
            {
                "name": "Invalid Overlap",
                "documents": [{"title": "D1", "content": "Short test document content here."}],
                "chunk_size": 80,
                "chunk_overlap": 80,
                "model_id": "local-text-hash-128",
            },
        )
    assert bad_sandbox.value.status == 400

    sandbox = dispatch_command(
        "rag.create_sandbox",
        {
            "name": "Engineering Notes Sandbox",
            "chunk_size": 100,
            "chunk_overlap": 20,
            "model_id": "local-text-hash-128",
            "documents": [
                {
                    "title": "Vector Index Design",
                    "source": "notes/vectors.md",
                    "content": (
                        "Vector indices store high-dimensional representations for fast cosine similarity search. "
                        "Read-only connectors protect ChromaDB and Qdrant collections from accidental mutation."
                    ),
                    "metadata": {"team": "search"},
                },
                {
                    "title": "Dataset Quality",
                    "source": "notes/quality.md",
                    "content": "Polars detects missing values, duplicate rows, and numeric outliers cleanly.",
                    "metadata": {"team": "data"},
                },
            ],
        },
    )
    sandbox_id = sandbox["id"]

    cmp_data = dispatch_command(
        "rag.compare",
        {
            "query": "ChromaDB Qdrant read-only chunk debugging",
            "strategy_a": {
                "label": "Cosine (Top 3)",
                "collection_id": "sample-xakugraph-rag-docs",
                "metric": "cosine_similarity",
                "top_k": 3,
            },
            "strategy_b": {
                "label": "Euclidean (Top 3)",
                "collection_id": "sample-xakugraph-rag-docs",
                "metric": "euclidean_distance",
                "top_k": 3,
            },
        },
    )
    assert cmp_data["overlap_count"] >= 1
    assert 0.0 <= cmp_data["jaccard_overlap"] <= 1.0
    assert len(cmp_data["comparison_items"]) >= 3

    del_res = dispatch_command("rag.delete_sandbox", {"collection_id": sandbox_id})
    assert del_res["deleted"] is True

    with pytest.raises(WorkerDispatchError) as prot:
        dispatch_command("rag.delete_sandbox", {"collection_id": "sample-xakugraph-rag-docs"})
    assert prot.value.status == 403
