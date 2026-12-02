"""trade setup tag (M4.1)

Revision ID: i9j0k1l2m3n4
Revises: g8b9c0d1e2f3
Create Date: 2026-12-02
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "i9j0k1l2m3n4"
down_revision: Union[str, Sequence[str], None] = "g8b9c0d1e2f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("trades", sa.Column("setup", sa.String(length=100), nullable=True))


def downgrade() -> None:
    op.drop_column("trades", "setup")
