from datetime import datetime, timezone
from sqlalchemy import BigInteger, DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    admin_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    admin_username: Mapped[str] = mapped_column(String(64), nullable=False, default="system", index=True)
    operation: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    account_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    account_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    target_server_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True, index=True)
    target_server_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    previous_config: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    new_config: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    result: Mapped[str] = mapped_column(String(32), nullable=False, index=True)  # success | failure | pending
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    ip_address: Mapped[str] = mapped_column(String(64), nullable=False, default="unknown")
