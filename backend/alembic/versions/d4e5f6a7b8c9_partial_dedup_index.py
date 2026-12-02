"""partial dedup index for trade groups

Revision ID: d4e5f6a7b8c9
Revises: ca2100c1c79d
Create Date: 2026-11-30

Replaces the table-level UNIQUE(trade_date, instrument_id, entry_time)
constraint with a partial unique index that only applies when
trade_group_id IS NULL, so partial exits can share entry details.
"""

import sqlalchemy as sa
from alembic import op

revision = "d4e5f6a7b8c9"
down_revision = "ca2100c1c79d"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("trades") as batch_op:
        batch_op.drop_constraint("uq_trade_dedup", type_="unique")
    op.create_index(
        "uq_trade_dedup",
        "trades",
        ["trade_date", "instrument_id", "entry_time"],
        unique=True,
        sqlite_where=sa.text("trade_group_id IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_trade_dedup", table_name="trades")
    with op.batch_alter_table("trades") as batch_op:
        batch_op.create_unique_constraint(
            "uq_trade_dedup", ["trade_date", "instrument_id", "entry_time"]
        )
