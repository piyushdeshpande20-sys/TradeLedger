"""instrument attributes + trade lot_size snapshot (M4.5)

Revision ID: g8b9c0d1e2f3
Revises: a1b2c3d4e5f6
Create Date: 2026-12-02
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "g8b9c0d1e2f3"
down_revision: Union[str, Sequence[str], None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "instrument_attributes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("instrument_id", sa.Integer(), sa.ForeignKey("instruments.id"), nullable=False),
        sa.Column("attribute", sa.String(length=50), nullable=False),
        sa.Column("value", sa.String(length=100), nullable=False),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("effective_to", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint(
            "instrument_id", "attribute", "effective_from", name="uq_instrument_attr"
        ),
    )
    op.add_column("trades", sa.Column("lot_size", sa.Integer(), nullable=True))

    # Backfill: snapshot current lot_size onto existing trades.
    op.execute(
        """
        UPDATE trades
        SET lot_size = (
            SELECT lot_size FROM instruments WHERE instruments.id = trades.instrument_id
        )
        WHERE lot_size IS NULL
        """
    )
    # Backfill: one attribute row per instrument, effective from its creation date.
    op.execute(
        """
        INSERT INTO instrument_attributes
            (instrument_id, attribute, value, effective_from, created_at)
        SELECT
            id,
            'lot_size',
            CAST(lot_size AS TEXT),
            COALESCE(date(created_at), '2020-01-01'),
            datetime('now')
        FROM instruments
        """
    )


def downgrade() -> None:
    op.drop_column("trades", "lot_size")
    op.drop_table("instrument_attributes")
