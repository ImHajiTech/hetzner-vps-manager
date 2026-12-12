"""Upgrade Hetzner external ID columns to BIGINT (64-bit).

Hetzner Cloud action IDs exceed 32-bit signed INTEGER max (2,147,483,647).

Revision ID: 0002_bigint_hetzner_ids
Revises: 0001_initial
Create Date: 2026-12-12 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_bigint_hetzner_ids"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("background_tasks") as batch_op:
        batch_op.alter_column(
            "server_id",
            existing_type=sa.Integer(),
            type_=sa.BigInteger(),
            existing_nullable=True,
        )
        batch_op.alter_column(
            "hetzner_action_id",
            existing_type=sa.Integer(),
            type_=sa.BigInteger(),
            existing_nullable=True,
        )

    with op.batch_alter_table("audit_logs") as batch_op:
        batch_op.alter_column(
            "target_server_id",
            existing_type=sa.Integer(),
            type_=sa.BigInteger(),
            existing_nullable=True,
        )


def downgrade() -> None:
    with op.batch_alter_table("audit_logs") as batch_op:
        batch_op.alter_column(
            "target_server_id",
            existing_type=sa.BigInteger(),
            type_=sa.Integer(),
            existing_nullable=True,
        )

    with op.batch_alter_table("background_tasks") as batch_op:
        batch_op.alter_column(
            "hetzner_action_id",
            existing_type=sa.BigInteger(),
            type_=sa.Integer(),
            existing_nullable=True,
        )
        batch_op.alter_column(
            "server_id",
            existing_type=sa.BigInteger(),
            type_=sa.Integer(),
            existing_nullable=True,
        )
