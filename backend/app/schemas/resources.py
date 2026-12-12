from typing import Dict, List
from pydantic import BaseModel, Field, field_validator


class SshKeyCreate(BaseModel):
    account_id: int
    name: str = Field(min_length=1, max_length=128)
    public_key: str = Field(min_length=20, max_length=16384)
    labels: Dict[str, str] = Field(default_factory=dict)

    @field_validator("public_key")
    @classmethod
    def validate_public_key(cls, v: str) -> str:
        cleaned = v.strip()
        if "PRIVATE KEY" in cleaned.upper():
            raise ValueError("Private keys are strictly rejected. Provide an SSH public key only.")
        valid_prefixes = (
            "ssh-ed25519 ", "ssh-rsa ",
            "ecdsa-sha2-nistp256 ", "ecdsa-sha2-nistp384 ", "ecdsa-sha2-nistp521 ",
            "sk-ssh-ed25519@openssh.com ", "sk-ecdsa-sha2-nistp256@openssh.com ",
        )
        if not cleaned.startswith(valid_prefixes):
            raise ValueError("Invalid OpenSSH public key format.")
        if "\n" in cleaned or "\r" in cleaned:
            raise ValueError("Public key must be a single line.")
        return cleaned


class FirewallRuleSchema(BaseModel):
    direction: str = Field(pattern="^(in|out)$")
    protocol: str = Field(pattern="^(tcp|udp|icmp|esp|gre)$")
    port: str | None = Field(default=None, max_length=32)
    source_ips: List[str] = Field(default_factory=list)
    destination_ips: List[str] = Field(default_factory=list)
    description: str | None = Field(default=None, max_length=255)


class FirewallCreate(BaseModel):
    account_id: int
    name: str = Field(min_length=1, max_length=128)
    rules: List[FirewallRuleSchema] = Field(default_factory=list)
    apply_to_server_ids: List[int] = Field(default_factory=list)
    labels: Dict[str, str] = Field(default_factory=dict)


class FirewallUpdateRules(BaseModel):
    rules: List[FirewallRuleSchema]
    confirm_ssh_lockout_override: bool = False


class FirewallAssignRequest(BaseModel):
    server_ids: List[int] = Field(min_length=1)


class CloudInitValidateRequest(BaseModel):
    yaml_content: str = Field(max_length=32768)


class CloudInitValidateResponse(BaseModel):
    valid: bool
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    parsed_keys: List[str] = Field(default_factory=list)


class AppSettingsUpdate(BaseModel):
    language: str | None = Field(default=None, pattern="^(fa|en|ru|zh)$")
    use_jalali_dates: bool | None = None
    use_persian_digits: bool | None = None
    default_ssh_allowed_cidr: str | None = Field(default=None, max_length=128)
    auto_refresh_seconds: int | None = Field(default=None, ge=0, le=300)
    show_gross_prices: bool | None = None
