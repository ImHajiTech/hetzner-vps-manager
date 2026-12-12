import re
from typing import Any, Dict, List
from pydantic import BaseModel, Field, field_validator

HOSTNAME_RE = re.compile(r"^[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?)*$")


class CloudInitOptions(BaseModel):
    enabled: bool = False
    update_packages: bool = True
    timezone: str = Field(default="Asia/Tehran", max_length=64)
    hostname: str | None = Field(default=None, max_length=63)
    configure_ssh_hardening: bool = True
    create_admin_user: bool = False
    admin_username: str = Field(default="sysadmin", pattern=r"^[a-z_][a-z0-9_-]{0,31}$")
    admin_ssh_public_keys: List[str] = Field(default_factory=list)
    configure_ufw: bool = True
    ufw_allowed_ssh_cidrs: List[str] = Field(default_factory=list)
    ufw_allow_http: bool = False
    ufw_allow_https: bool = False
    install_basic_utilities: bool = True
    configure_unattended_upgrades: bool = True
    configure_fail2ban: bool = True
    install_docker: bool = False
    configure_swap: bool = False
    swap_size_gb: int = Field(default=2, ge=1, le=32)
    custom_yaml: str | None = None


class CreateServerRequest(BaseModel):
    account_id: int
    name: str | None = Field(default=None, max_length=63)
    auto_generate_name: bool = False
    name_prefix: str = Field(default="vps", pattern=r"^[a-z0-9][a-z0-9-]{0,15}$")
    location: str = Field(min_length=2, max_length=32)
    server_type: str = Field(min_length=2, max_length=64)
    image: str = Field(min_length=1, max_length=128)
    enable_ipv4: bool = True
    enable_ipv6: bool = True
    ssh_keys: List[int] = Field(default_factory=list)
    firewalls: List[int] = Field(default_factory=list)
    networks: List[int] = Field(default_factory=list)
    backups: bool = False
    placement_group: int | None = None
    labels: Dict[str, str] = Field(default_factory=dict)
    cloud_init: CloudInitOptions | None = None
    user_data: str | None = None
    start_after_create: bool = True

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        v = v.strip()
        if not HOSTNAME_RE.match(v):
            raise ValueError("Server name must be a valid RFC 1123 hostname.")
        return v


class RenameServerRequest(BaseModel):
    name: str = Field(min_length=1, max_length=63)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        v = v.strip()
        if not HOSTNAME_RE.match(v):
            raise ValueError("Invalid RFC 1123 hostname")
        return v


class DeleteServerRequest(BaseModel):
    confirm_server_name: str = Field(min_length=1, max_length=63)


class RebuildServerRequest(BaseModel):
    image: str = Field(min_length=1, max_length=128)
    confirm_server_name: str = Field(min_length=1, max_length=63)


class PowerActionRequest(BaseModel):
    confirm_destructive: bool = False


class ServerSummary(BaseModel):
    id: int
    account_id: int
    account_name: str
    name: str
    status: str
    server_type: str
    server_type_description: str
    cores: int
    memory_gb: float
    disk_gb: int
    architecture: str
    location: str
    datacenter: str
    ipv4: str | None
    ipv6: str | None
    image_name: str | None
    image_description: str | None
    backup_window: str | None
    hourly_price_net: float
    monthly_price_net: float
    hourly_price_gross: float
    monthly_price_gross: float
    currency: str = "EUR"
    outgoing_traffic: int = 0
    ingoing_traffic: int = 0
    included_traffic: int = 0
    total_traffic: int = 0
    traffic_usage_percent: float = 0.0
    traffic_overage_bytes: int = 0
    created: str
    labels: Dict[str, str] = Field(default_factory=dict)


class ServerListResponse(BaseModel):
    items: List[ServerSummary]
    total: int
    page: int
    page_size: int
    total_pages: int
    errors: List[Dict[str, Any]] = Field(default_factory=list)
