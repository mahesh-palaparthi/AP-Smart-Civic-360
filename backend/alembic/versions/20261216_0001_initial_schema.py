"""initial smart civic schema

Revision ID: 20261216_0001
Revises:
Create Date: 2026-12-16
"""

from alembic import op

from app.models import Base


revision = "20261216_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE SEQUENCE IF NOT EXISTS complaint_public_id_seq")
    bind = op.get_bind()
    bind.run_sync(Base.metadata.create_all)


def downgrade() -> None:
    bind = op.get_bind()
    bind.run_sync(Base.metadata.drop_all)
    op.execute("DROP SEQUENCE IF EXISTS complaint_public_id_seq")
