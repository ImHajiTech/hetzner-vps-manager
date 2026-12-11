from functools import lru_cache
from typing import List
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    APP_NAME: str = "Hetzner Cloud VPS Manager"
    APP_ENV: str = Field(default="production", pattern="^(development|staging|production|test)$")
    DEBUG: bool = False
    DRY_RUN: bool = False

    # Server
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    WORKERS: int = 2

    # Database (PostgreSQL preferred; SQLite supported for lightweight single-server)
    DATABASE_URL: str = "postgresql+psycopg://hetznermgr:change_me@db:5432/hetznermgr"

    # Security & Secrets
    SECRET_KEY: str = Field(default="CHANGE_ME_GENERATE_64_CHAR_RANDOM_HEX_SECRET_KEY", min_length=32)
    # Comma-separated Fernet keys (first key encrypts; all keys decrypt for rotation)
    ENCRYPTION_MASTER_KEYS: str = Field(default="", description="Comma-separated Fernet keys")
    COOKIE_NAME: str = "hcm_session"
    CSRF_COOKIE_NAME: str = "hcm_csrf"
    COOKIE_SECURE: bool = True
    COOKIE_SAMESITE: str = Field(default="lax", pattern="^(lax|strict|none)$")
    COOKIE_DOMAIN: str | None = None

    # Session & Rate Limiting
    SESSION_IDLE_MINUTES: int = 60
    SESSION_ABSOLUTE_HOURS: int = 12
    LOGIN_RATE_LIMIT_ATTEMPTS: int = 5
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 300
    LOGIN_LOCKOUT_SECONDS: int = 900

    # CORS
    ALLOWED_ORIGINS: str = "https://localhost"

    # Hetzner Cloud API (Hardcoded base URL to prevent SSRF)
    HETZNER_API_BASE_URL: str = "https://api.hetzner.cloud/v1"
    HETZNER_API_TIMEOUT_SECONDS: float = 30.0
    HETZNER_API_MAX_RETRIES: int = 3
    HETZNER_ACTION_POLL_INTERVAL_SECONDS: float = 2.0
    HETZNER_ACTION_POLL_TIMEOUT_SECONDS: int = 600

    # Initial Admin Bootstrap (optional for automated deployment)
    INITIAL_ADMIN_USERNAME: str = ""
    INITIAL_ADMIN_PASSWORD: str = ""

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    @property
    def encryption_keys_list(self) -> List[str]:
        return [k.strip() for k in self.ENCRYPTION_MASTER_KEYS.split(",") if k.strip()]

    @field_validator("HETZNER_API_BASE_URL")
    @classmethod
    def validate_hetzner_url(cls, v: str) -> str:
        # Strict SSRF guard: only allow official Hetzner Cloud API host
        if not v.startswith("https://api.hetzner.cloud/"):
            raise ValueError("HETZNER_API_BASE_URL must point to https://api.hetzner.cloud/")
        return v.rstrip("/")


@lru_cache
def get_settings() -> Settings:
    return Settings()
