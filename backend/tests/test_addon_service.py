from __future__ import annotations

import threading
from pathlib import Path

import pytest

from app.services.addons import addon_service as addon_mod
from app.services.addons.addon_service import AddonCancelledError, format_storage_mb
from app.workers.dispatcher import WorkerDispatchError, dispatch_command


def test_format_storage_mb_uses_mb_and_gb_without_mib():
    assert format_storage_mb(220) == "220 MB"
    assert format_storage_mb(950) == "950 MB"
    assert format_storage_mb(1250) == "1.25 GB"
    assert "MiB" not in format_storage_mb(220)
    assert "GiB" not in format_storage_mb(1250)


def test_addons_list_reports_clear_details_and_storage_sizes():
    packs = dispatch_command("addons.list", {})
    by_id = {p["id"]: p for p in packs}
    assert set(by_id.keys()) == {"ml_suite", "rag_connectors"}

    ml = by_id["ml_suite"]
    assert "UMAP" in ml["title"]
    assert "MB" in ml["download_size_label"]
    assert "MB" in ml["disk_size_label"] or "GB" in ml["disk_size_label"]
    assert "MiB" not in ml["download_size_label"]
    assert "MiB" not in ml["disk_size_label"]
    assert len(ml["unlocks"]) >= 3
    assert "already work without it" in ml["details"]


def test_addons_install_unknown_pack_raises_bad_request():
    with pytest.raises(WorkerDispatchError) as exc_info:
        dispatch_command("addons.install", {"pack_id": "nonexistent_pack"})
    assert exc_info.value.status == 400


def test_addons_install_runs_and_handles_cancellation(
    isolated_storage: Path, monkeypatch: pytest.MonkeyPatch
):
    installed_state = {"ml": False}

    def fake_has(mod: str) -> bool:
        if mod in ("umap", "torch", "sentence_transformers"):
            return installed_state["ml"]
        return False

    monkeypatch.setattr(addon_mod, "_is_module_available", fake_has)
    monkeypatch.setattr(addon_mod, "_measure_installed_size_mb", lambda _d: 842.0)
    monkeypatch.setattr(addon_mod, "_resolve_installer_command", lambda _p: (["uv", "noop"], None))

    class FakeProc:
        def __init__(self, should_finish: bool) -> None:
            self.returncode = 0
            self._polls = 0
            self._should_finish = should_finish
            self.stdout = None
            self.terminated = False

        def poll(self):
            self._polls += 1
            if self._should_finish and self._polls >= 2:
                installed_state["ml"] = True
                return 0
            return None

        def terminate(self):
            self.terminated = True

        def wait(self, timeout=None):
            return 0

        def kill(self):
            self.terminated = True

    cancel = threading.Event()
    cancel.set()
    monkeypatch.setattr(addon_mod.subprocess, "Popen", lambda *a, **kw: FakeProc(False))
    with pytest.raises(AddonCancelledError):
        addon_mod.addon_service.install_pack("ml_suite", cancel_event=cancel)

    progress_stages: list[str] = []
    monkeypatch.setattr(addon_mod.subprocess, "Popen", lambda *a, **kw: FakeProc(True))
    res = addon_mod.addon_service.install_pack(
        "ml_suite",
        progress_cb=lambda stage, _pct: progress_stages.append(stage),
    )
    assert res.installed_now is True
    assert res.pack.installed is True
    assert res.pack.disk_size_label == "842 MB installed"
    assert len(progress_stages) == 2
