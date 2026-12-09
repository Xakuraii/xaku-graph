from typing import Literal

from pydantic import BaseModel, Field

AddonPackId = Literal["ml_suite", "rag_connectors"]


class AddonPackInfo(BaseModel):
    id: AddonPackId
    title: str
    summary: str
    details: str
    unlocks: list[str] = Field(default_factory=list)
    packages: list[str] = Field(default_factory=list)
    download_size_mb: int
    disk_size_mb: int
    download_size_label: str
    disk_size_label: str
    installed_size_mb: float | None = None
    installed: bool
    can_install: bool
    install_blocked_reason: str | None = None


class AddonInstallResponse(BaseModel):
    pack: AddonPackInfo
    installed_now: bool
    message: str
