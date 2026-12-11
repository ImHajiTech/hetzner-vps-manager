from typing import List
from pydantic import BaseModel, Field


class ServerSpecSnapshot(BaseModel):
    name: str
    description: str
    cores: int
    memory_gb: float
    disk_gb: int
    architecture: str
    cpu_type: str
    hourly_price_net: float
    monthly_price_net: float
    hourly_price_gross: float
    monthly_price_gross: float
    currency: str = "EUR"


class UpgradeTargetOption(BaseModel):
    spec: ServerSpecSnapshot
    compatible: bool
    incompatibility_reasons: List[str] = Field(default_factory=list)
    direction: str
    cores_diff: int
    memory_gb_diff: float
    disk_gb_diff: int
    monthly_price_net_diff: float
    monthly_price_gross_diff: float
    available_in_location: bool
    requires_poweroff: bool = True
    disk_upgrade_possible: bool
    disk_upgrade_irreversible: bool = True
    warnings: List[str] = Field(default_factory=list)


class UpgradePreviewResponse(BaseModel):
    account_id: int
    account_name: str
    server_id: int
    server_name: str
    server_status: str
    location: str
    datacenter: str
    current_disk_gb: int
    current_spec: ServerSpecSnapshot
    targets: List[UpgradeTargetOption]
    price_disclaimer: str


class ExecuteUpgradeRequest(BaseModel):
    target_server_type: str = Field(min_length=2, max_length=64)
    upgrade_disk: bool = False
    confirm_poweroff: bool = False
    auto_poweron_after: bool = True
    confirm_disk_irreversible: bool = False
    confirm_downgrade: bool = False
    confirm_upgrade: bool = Field(description="Explicit administrator confirmation required")
