"""instrument progression for account growth rules

Revision ID: l1m2n3o4p5q6
Revises: j0k1l2m3n4o5
Create Date: 2026-12-02
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "l1m2n3o4p5q6"
down_revision: Union[str, Sequence[str], None] = "j0k1l2m3n4o5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "instrument_progression",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("underlying", sa.String(50), nullable=False, index=True),
        sa.Column("current_recommended_lots", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("current_actual_lots", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("trades_at_current_lot", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("progression_pnl", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("avg_investment_per_trade", sa.Numeric(14, 2), nullable=True),
        sa.Column("scale_up_threshold", sa.Numeric(14, 2), nullable=True),
        sa.Column("scale_down_threshold", sa.Numeric(14, 2), nullable=True),
        sa.Column("last_alert_type", sa.String(20), nullable=True),
        sa.Column("last_alert_at", sa.DateTime(), nullable=True),
        sa.Column("alert_acknowledged", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("lookback_days", sa.Integer(), nullable=False, server_default="90"),
        sa.Column("min_trades_required", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("underlying", name="uq_instrument_progression"),
    )


def downgrade() -> None:
    op.drop_table("instrument_progression")
