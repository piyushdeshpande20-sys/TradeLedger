"""playbook-direct trade linking + qty_lots (M4.8)

Revision ID: k1l2m3n4o5p6
Revises: j0k1l2m3n4o5
Create Date: 2026-12-02
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "k1l2m3n4o5p6"
down_revision: Union[str, Sequence[str], None] = "j0k1l2m3n4o5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("playbooks", sa.Column("underlying", sa.String(50), nullable=True))
    op.add_column("playbooks", sa.Column("qty_lots", sa.Integer(), nullable=True))
    op.add_column("daily_plans", sa.Column("qty_lots", sa.Integer(), nullable=True))
    op.add_column("trades", sa.Column("playbook_id", sa.Integer(), nullable=True))
    # SQLite cannot ALTER-add FK constraints; the ORM relationship enforces
    # integrity at the application layer (consistent with existing tables).


def downgrade() -> None:
    op.drop_column("trades", "playbook_id")
    op.drop_column("daily_plans", "qty_lots")
    op.drop_column("playbooks", "qty_lots")
    op.drop_column("playbooks", "underlying")
