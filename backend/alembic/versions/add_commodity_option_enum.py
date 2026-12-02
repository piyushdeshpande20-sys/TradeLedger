"""add COMMODITY_OPTION to instrument_type enum

Revision ID: add_commodity_option
Revises: k1l2m3n4o5p6
Create Date: 2026-12-02

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'add_commodity_option'
down_revision: Union[str, Sequence[str], None] = 'k1l2m3n4o5p6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # SQLite doesn't support ALTER ENUM; use batch mode to recreate the table
    # with the updated enum definition (ORM has COMMODITY_OPTION already)
    with op.batch_alter_table('instruments') as batch_op:
        batch_op.alter_column(
            'instrument_type',
            existing_type=sa.Enum('INDEX_OPTION', 'STOCK_OPTION', 'FUTURES', name='instrumenttype'),
            type_=sa.Enum('INDEX_OPTION', 'STOCK_OPTION', 'COMMODITY_OPTION', 'FUTURES', name='instrumenttype'),
            existing_nullable=False
        )


def downgrade() -> None:
    with op.batch_alter_table('instruments') as batch_op:
        batch_op.alter_column(
            'instrument_type',
            existing_type=sa.Enum('INDEX_OPTION', 'STOCK_OPTION', 'COMMODITY_OPTION', 'FUTURES', name='instrumenttype'),
            type_=sa.Enum('INDEX_OPTION', 'STOCK_OPTION', 'FUTURES', name='instrumenttype'),
            existing_nullable=False
        )
