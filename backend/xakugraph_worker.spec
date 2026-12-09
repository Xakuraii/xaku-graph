# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_submodules

spec_dir = Path(SPECPATH).resolve()

def _runtime_filter(name: str) -> bool:
    return ".tests" not in name and not name.endswith(".tests") and not name.endswith(".conftest")


hiddenimports = (
    collect_submodules("app")
    + collect_submodules("pydantic", filter=_runtime_filter)
    + collect_submodules("polars", filter=_runtime_filter)
    + collect_submodules("sklearn", filter=_runtime_filter)
    + ["scipy.stats", "scipy._cyutility", "openpyxl", "fastexcel", "PIL"]
)

datas = [
    (str(spec_dir.parent / "data" / "samples"), "data/samples"),
]
binaries = []

for pkg in ("pyarrow", "fastexcel"):
    try:
        pkg_datas, pkg_bins, pkg_hidden = collect_all(pkg)
        datas.extend(pkg_datas)
        binaries.extend(pkg_bins)
        hiddenimports.extend(pkg_hidden)
    except Exception:
        pass

a = Analysis(
    [str(spec_dir / "app" / "workers" / "stdio_worker.py")],
    pathex=[str(spec_dir)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "matplotlib",
        "pytest",
        "ruff",
        "IPython",
        "torch",
        "sentence_transformers",
        "transformers",
        "umap",
        "numba",
        "llvmlite",
        "chromadb",
        "qdrant_client",
    ],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="xakugraph-worker",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="xakugraph-worker",
)
