# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules

spec_dir = Path(SPECPATH).resolve()

hiddenimports = (
    collect_submodules("app")
    + collect_submodules("pydantic")
    + collect_submodules("polars")
    + collect_submodules("sklearn")
    + ["scipy.stats", "scipy._cyutility", "openpyxl"]
)

a = Analysis(
    [str(spec_dir / "app" / "workers" / "stdio_worker.py")],
    pathex=[str(spec_dir)],
    binaries=[],
    datas=[
        (str(spec_dir.parent / "data" / "samples"), "data/samples"),
    ],
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["tkinter", "matplotlib", "pytest", "ruff"],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="xakugraph-worker",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
)
