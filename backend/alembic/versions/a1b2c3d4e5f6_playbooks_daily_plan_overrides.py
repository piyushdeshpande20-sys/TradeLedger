"""playbooks and daily plan overrides

Revision ID: a1b2c3d4e5f6
Revises: f7a8b9c0d1e2
Create Date: 2026-12-02
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "f7a8b9c0d1e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "playbooks",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("is_default", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("risk_per_trade", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("max_daily_loss", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("max_trades_default", sa.Integer(), nullable=True),
        sa.Column("position_sizing_method", sa.String(length=50), nullable=True),
        sa.Column("square_off_time", sa.Time(), nullable=True),
        sa.Column("no_trade_windows", sa.JSON(), nullable=True),
        sa.Column("setup_library", sa.JSON(), nullable=True),
        sa.Column("pre_trade_checklist", sa.JSON(), nullable=True),
        sa.Column("liquidity_filters", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    with op.batch_alter_table("daily_plans") as batch_op:
        batch_op.add_column(sa.Column("playbook_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("rules_snapshot", sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column("bias", sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column("key_levels", sa.JSON(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "event_risk",
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            )
        )
        batch_op.create_foreign_key(
            "fk_daily_plans_playbook_id_playbooks",
            "playbooks",
            ["playbook_id"],
            ["id"],
        )


def downgrade() -> None:
    with op.batch_alter_table("daily_plans") as batch_op:
        batch_op.drop_constraint(
            "fk_daily_plans_playbook_id_playbooks", type_="foreignkey"
        )
        batch_op.drop_column("playbook_id")
        batch_op.drop_column("rules_snapshot")
        batch_op.drop_column("bias")
        batch_op.drop_column("key_levels")
        batch_op.drop_column("event_risk")
    op.drop_table("playbooks")
