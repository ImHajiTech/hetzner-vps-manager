"""Add RBAC permissions and Hetzner account scoping for admin users.

Revision ID: 0003_rbac_admins
Revises: 0002_bigint_hetzner_ids
Create Date: 2026-12-12 01:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_rbac_admins"
down_revision = "0002_bigint_hetzner_ids"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "admin_users",
        sa.Column("all_accounts", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.add_column(
        "admin_users",
        sa.Column("permissions", sa.JSON(), nullable=True),
    )

    op.create_table(
        "admin_account_access",
        sa.Column("admin_id", sa.Integer(), sa.ForeignKey("admin_users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("account_id", sa.Integer(), sa.ForeignKey("hetzner_accounts.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_admin_account_access_admin_id", "admin_account_access", ["admin_id"])
    op.create_index("ix_admin_account_access_account_id", "admin_account_access", ["account_id"])


def downgrade() -> None:
    op.drop_table("admin_account_access")
    op.drop_column("admin_users", "permissions")
    op.drop_column("admin_users", "all_accounts")
