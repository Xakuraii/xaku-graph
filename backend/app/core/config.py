import os
import sys
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


def _is_frozen_worker() -> bool:
    return bool(getattr(sys, "frozen", False))


def _resolve_samples_dir() -> Path:
    env_override = os.environ.get("XAKUGRAPH_SAMPLES_DIR", "").strip()
    if env_override:
        return Path(env_override).expanduser().resolve()

    if _is_frozen_worker():
        meipass = getattr(sys, "_MEIPASS", None)
        exe_dir = Path(sys.executable).resolve().parent
        candidates = [
            Path(meipass) / "data" / "samples" if meipass else None,
            exe_dir / "_internal" / "data" / "samples",
            exe_dir / "data" / "samples",
        ]
        for candidate in candidates:
            if candidate is not None and candidate.is_dir():
                return candidate

    return Path(__file__).resolve().parent.parent.parent.parent / "data" / "samples"


def _resolve_data_dir() -> Path:
    env_override = os.environ.get("XAKUGRAPH_DATA_DIR", "").strip()
    if env_override:
        return Path(env_override).expanduser().resolve()

    if _is_frozen_worker():
        local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
        if local_app_data:
            return (Path(local_app_data) / "XakuGraph" / "data").resolve()
        return (Path.home() / ".xakugraph" / "data").resolve()

    return Path(__file__).resolve().parent.parent.parent.parent / "data"


_DEFAULT_DATA_DIR = _resolve_data_dir()
_DEFAULT_SAMPLES_DIR = _resolve_samples_dir()


class Settings(BaseSettings):
    PROJECT_NAME: str = "XakuGraph Backend Engine"
    VERSION: str = "1.0.0"
    ENVIRONMENT: str = "production" if _is_frozen_worker() else "development"
    RUNTIME_MODE: str = os.environ.get(
        "XAKUGRAPH_RUNTIME_MODE", "installed" if _is_frozen_worker() else "development"
    )
    DEBUG: bool = not _is_frozen_worker()
    LOG_LEVEL: str = "INFO"

    DATA_DIR: Path = _DEFAULT_DATA_DIR
    UPLOADS_DIR: Path = _DEFAULT_DATA_DIR / "uploads"
    PROCESSED_DIR: Path = _DEFAULT_DATA_DIR / "processed"
    CACHE_DIR: Path = _DEFAULT_DATA_DIR / "cache"
    EMBEDDING_CACHE_DIR: Path = _DEFAULT_DATA_DIR / "cache" / "embeddings"
    RAG_CACHE_DIR: Path = _DEFAULT_DATA_DIR / "cache" / "rag"
    ML_CACHE_DIR: Path = _DEFAULT_DATA_DIR / "cache" / "ml"
    SAMPLES_DIR: Path = _DEFAULT_SAMPLES_DIR
    SQLITE_DB_PATH: Path = _DEFAULT_DATA_DIR / "xakugraph.db"

    ALLOWED_DATASET_EXTENSIONS: tuple[str, ...] = (
        ".csv",
        ".json",
        ".jsonl",
        ".parquet",
        ".xlsx",
    )
    ALLOWED_IMAGE_EXTENSIONS: tuple[str, ...] = (
        ".png",
        ".jpg",
        ".jpeg",
        ".webp",
        ".bmp",
    )
    MAX_UPLOAD_SIZE_MB: int = 100
    MAX_PREVIEW_ROWS: int = 100
    MAX_EMBEDDING_ITEMS: int = 2000

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    def ensure_storage_dirs(self) -> None:
        """Create required local storage directories if they do not exist."""
        try:
            for directory in (
                self.DATA_DIR,
                self.UPLOADS_DIR,
                self.PROCESSED_DIR,
                self.CACHE_DIR,
                self.EMBEDDING_CACHE_DIR,
                self.RAG_CACHE_DIR,
                self.ML_CACHE_DIR,
            ):
                directory.mkdir(parents=True, exist_ok=True)
        except OSError as err:
            raise PermissionError(
                f"XakuGraph data directory '{self.DATA_DIR}' is not writable: {err}"
            ) from err


settings = Settings()
