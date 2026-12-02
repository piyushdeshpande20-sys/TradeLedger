"""account value, capital adjustments, daily equity (M4.4)

Revision ID: j0k1l2m3n4o5
Revises: i9j0k1l2m3n4
Create Date: 2026-12-02
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "j0k1l2m3n4o5"
down_revision: Union[str, Sequence[str], None] = "i9j0k1l2m3n4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "account_value",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("capital", sa.Numeric(14, 2), nullable=False),
        sa.Column("as_of_date", sa.Date(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_table(
        "capital_adjustments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("adj_date", sa.Date(), nullable=False, index=True),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("note", sa.String(200), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_table(
        "daily_equity",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("equity_date", sa.Date(), nullable=False, index=True),
        sa.Column("capital", sa.Numeric(14, 2), nullable=False),
        sa.Column("realized_pnl", sa.Numeric(14, 2), nullable=False),
        sa.Column("open_mtm", sa.Numeric(14, 2), nullable=False),
        sa.Column("equity", sa.Numeric(14, 2), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("equity_date", name="uq_daily_equity"),
    )


def downgrade() -> None:
    op.drop_table("daily_equity")
    op.drop_table("capital_adjustments")
    op.drop_table("account_value")
