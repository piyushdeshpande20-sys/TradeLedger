"""make trades.entry_time nullable

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-01

Allows logging trades without an entry time (time picker optional).
"""

import sqlalchemy as sa
from alembic import op

revision = "e5f6a7b8c9d0"
down_revision = "d4e5f6a7b8c9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("trades") as batch_op:
        batch_op.alter_column(
            "entry_time",
            existing_type=sa.Time(),
            nullable=True,
        )


def downgrade() -> None:
    with op.batch_alter_table("trades") as batch_op:
        batch_op.alter_column(
            "entry_time",
            existing_type=sa.Time(),
            nullable=False,
        )
