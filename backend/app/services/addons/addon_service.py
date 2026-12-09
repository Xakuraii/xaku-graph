from __future__ import annotations

import importlib
import importlib.metadata
import importlib.util
import shutil
import site
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.core.config import settings
from app.schemas.addon import AddonInstallResponse, AddonPackId, AddonPackInfo

ProgressCallback = Callable[[str, float | None], None]


class AddonCancelledError(RuntimeError):
    """Raised when an optional pack installation is cancelled."""


class AddonInstallError(ValueError):
    """Raised when installing an optional pack fails or cannot run."""


@dataclass(frozen=True)
class _PackDefinition:
    id: AddonPackId
    title: str
    summary: str
    details: str
    unlocks: tuple[str, ...]
    packages: tuple[str, ...]
    import_modules: tuple[str, ...]
    dist_names: tuple[str, ...]
    download_size_mb: int
    disk_size_mb: int


_PACK_DEFINITIONS: dict[AddonPackId, _PackDefinition] = {
    "ml_suite": _PackDefinition(
        id="ml_suite",
        title="Optional AI & UMAP Pack",
        summary="Adds UMAP manifold projection plus offline neural text and image embeddings.",
        details=(
            "Optional download to keep XakuGraph Desktop lightweight by default. "
            "Core Desktop features (PCA, t-SNE, Hash-128, TF-IDF + SVD, visual descriptors, "
            "and full Scikit-Learn training including Gradient Boosting) already work without it."
        ),
        unlocks=(
            "UMAP 2D & 3D manifold projection",
            "all-MiniLM-L6-v2 neural sentence embeddings (384D)",
            "CLIP ViT-B/32 neural image embeddings (512D)",
        ),
        packages=(
            "umap-learn>=0.5.6",
            "torch>=2.4.0",
            "sentence-transformers>=3.0.0",
        ),
        import_modules=("umap", "torch", "sentence_transformers"),
        dist_names=("umap-learn", "torch", "sentence-transformers"),
        download_size_mb=220,
        disk_size_mb=950,
    ),
    "rag_connectors": _PackDefinition(
        id="rag_connectors",
        title="Optional Vector DB Connectors Pack",
        summary="Adds read-only local ChromaDB and Qdrant external vector database connectors.",
        details=(
            "Optional download for connecting directly to existing external ChromaDB folders or "
            "Qdrant servers in read-only mode. Local RAG sandboxes and JSON artifact imports "
            "already work without installing this pack."
        ),
        unlocks=(
            "ChromaDB local & server read-only inspection",
            "Qdrant read-only collection & vector search",
        ),
        packages=(
            "chromadb>=0.5.0",
            "qdrant-client>=1.11.0",
        ),
        import_modules=("chromadb", "qdrant_client"),
        dist_names=("chromadb", "qdrant-client"),
        download_size_mb=75,
        disk_size_mb=220,
    ),
}


def format_storage_mb(mb: float) -> str:
    """Format storage sizes using user-friendly decimal MB / GB units."""
    if mb >= 1000.0:
        return f"{mb / 1000.0:.2f} GB"
    return f"{round(mb)} MB"


def get_addons_target_dir() -> Path:
    py_tag = f"py{sys.version_info.major}{sys.version_info.minor}"
    return (settings.DATA_DIR / "addons" / py_tag).resolve()


def ensure_addons_path_registered() -> Path:
    target = get_addons_target_dir()
    if target.is_dir():
        target_str = str(target)
        already_present = False
        for entry in sys.path:
            if not entry:
                continue
            try:
                if Path(entry).resolve() == target:
                    already_present = True
                    break
            except OSError:
                continue
        if not already_present:
            # Append after core bundle/venv paths so bundled NumPy/SciPy/Pydantic are never shadowed.
            site.addsitedir(target_str)
            importlib.invalidate_caches()
    return target


def _is_module_available(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


def _measure_installed_size_mb(dist_names: tuple[str, ...]) -> float | None:
    total_bytes = 0
    found_any = False
    for dist_name in dist_names:
        try:
            dist = importlib.metadata.distribution(dist_name)
        except importlib.metadata.PackageNotFoundError:
            continue
        found_any = True
        for rel_path in dist.files or ():
            try:
                p = dist.locate_file(rel_path)
                if p.is_file():
                    total_bytes += p.stat().st_size
            except OSError:
                continue
    if not found_any or total_bytes <= 0:
        return None
    return round(total_bytes / 1_000_000.0, 1)


def _resolve_uv_binary() -> str | None:
    which_uv = shutil.which("uv")
    if which_uv:
        return which_uv
    exe_name = "uv.exe" if sys.platform.startswith("win") else "uv"
    candidates = [
        Path.home() / ".local" / "bin" / exe_name,
        Path.home() / ".cargo" / "bin" / exe_name,
        Path(sys.executable).resolve().parent / exe_name,
    ]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return None


def _resolve_installer_command(packages: tuple[str, ...]) -> tuple[list[str] | None, str | None]:
    is_frozen = bool(getattr(sys, "frozen", False))
    uv_bin = _resolve_uv_binary()

    if not is_frozen:
        if uv_bin:
            return (
                [uv_bin, "pip", "install", "--python", sys.executable, *packages],
                None,
            )
        if _is_module_available("pip"):
            return (
                [sys.executable, "-m", "pip", "install", "--no-warn-script-location", *packages],
                None,
            )
        return None, "Neither 'uv' nor 'pip' was found in this Python environment."

    if uv_bin:
        addons_dir = get_addons_target_dir()
        addons_dir.mkdir(parents=True, exist_ok=True)
        py_ver = f"{sys.version_info.major}.{sys.version_info.minor}"
        return (
            [
                uv_bin,
                "pip",
                "install",
                "--python-version",
                py_ver,
                "--target",
                str(addons_dir),
                *packages,
            ],
            None,
        )
    return (
        None,
        "Install 'uv' (https://docs.astral.sh/uv/) or run from the source environment to download optional packs.",
    )


class AddonService:
    """Manage optional Desktop extension packs on user request."""

    def list_packs(self) -> list[AddonPackInfo]:
        ensure_addons_path_registered()
        probe_cmd, blocked_reason = _resolve_installer_command(("umap-learn",))
        can_install = probe_cmd is not None

        packs: list[AddonPackInfo] = []
        for defn in _PACK_DEFINITIONS.values():
            installed = all(_is_module_available(mod) for mod in defn.import_modules)
            measured_mb = _measure_installed_size_mb(defn.dist_names) if installed else None
            packs.append(
                AddonPackInfo(
                    id=defn.id,
                    title=defn.title,
                    summary=defn.summary,
                    details=defn.details,
                    unlocks=list(defn.unlocks),
                    packages=list(defn.packages),
                    download_size_mb=defn.download_size_mb,
                    disk_size_mb=defn.disk_size_mb,
                    download_size_label=f"~{format_storage_mb(defn.download_size_mb)} download",
                    disk_size_label=(
                        f"{format_storage_mb(measured_mb)} installed"
                        if measured_mb is not None
                        else f"~{format_storage_mb(defn.disk_size_mb)} disk space"
                    ),
                    installed_size_mb=measured_mb,
                    installed=installed,
                    can_install=can_install,
                    install_blocked_reason=None if can_install or installed else blocked_reason,
                )
            )
        return packs

    def install_pack(
        self,
        pack_id: str,
        *,
        cancel_event: threading.Event | None = None,
        progress_cb: ProgressCallback | None = None,
    ) -> AddonInstallResponse:
        if pack_id not in _PACK_DEFINITIONS:
            raise ValueError(f"Unknown optional pack '{pack_id}'.")

        defn = _PACK_DEFINITIONS[pack_id]  # type: ignore[index]
        ensure_addons_path_registered()

        already_installed = all(_is_module_available(mod) for mod in defn.import_modules)
        if already_installed:
            current = next(p for p in self.list_packs() if p.id == pack_id)
            return AddonInstallResponse(
                pack=current,
                installed_now=False,
                message=f"{defn.title} is already installed and ready.",
            )

        cmd, blocked_reason = _resolve_installer_command(defn.packages)
        if cmd is None:
            raise AddonInstallError(blocked_reason or "Package installer is unavailable.")

        if progress_cb:
            progress_cb(
                f"Downloading {defn.title} (~{format_storage_mb(defn.download_size_mb)})", 20.0
            )

        proc = subprocess.Popen(
            cmd,
            cwd=str(settings.DATA_DIR.parent),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )

        output_tail: list[str] = []
        while proc.poll() is None:
            if cancel_event is not None and cancel_event.is_set():
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                raise AddonCancelledError("Optional pack installation was cancelled.")
            if proc.stdout is not None:
                line = proc.stdout.readline()
                if line:
                    output_tail.append(line.strip())
                    if len(output_tail) > 20:
                        output_tail.pop(0)
                    continue
            time.sleep(0.1)

        if proc.stdout is not None:
            rem = proc.stdout.read()
            if rem:
                output_tail.extend([ln.strip() for ln in rem.splitlines() if ln.strip()])
                output_tail = output_tail[-20:]

        if proc.returncode != 0:
            err_detail = output_tail[-1] if output_tail else f"exit code {proc.returncode}"
            raise AddonInstallError(f"Failed to install {defn.title}: {err_detail}")

        if progress_cb:
            progress_cb(f"Activating {defn.title}", 95.0)

        ensure_addons_path_registered()
        importlib.invalidate_caches()

        updated: Any = next(p for p in self.list_packs() if p.id == pack_id)
        if not updated.installed:
            raise AddonInstallError(
                f"Installation finished, but required modules for {defn.title} are still not importable."
            )

        return AddonInstallResponse(
            pack=updated,
            installed_now=True,
            message=f"{defn.title} installed and activated ({updated.disk_size_label}). Ready to use immediately.",
        )


addon_service = AddonService()
