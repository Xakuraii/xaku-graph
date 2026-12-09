from app.workers.dispatcher import dispatch_command


def test_health_worker_dispatch():
    data = dispatch_command("health", {})
    assert data["status"] == "healthy"
    assert "version" in data
    assert "modules" in data
    assert "datasets" in data["modules"]
    assert "embeddings" in data["modules"]
    assert "rag" in data["modules"]
    assert "machine_learning" in data["modules"]
    assert "vectors" in data["modules"]
    assert "system_info" in data
