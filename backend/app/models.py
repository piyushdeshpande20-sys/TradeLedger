import enum
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Time,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Exchange(str, enum.Enum):
    NSE = "NSE"
    BSE = "BSE"
    MCX = "MCX"


class InstrumentType(str, enum.Enum):
    INDEX_OPTION = "INDEX_OPTION"
    STOCK_OPTION = "STOCK_OPTION"
    COMMODITY_OPTION = "COMMODITY_OPTION"
    FUTURES = "FUTURES"


class OptionType(str, enum.Enum):
    CE = "CE"
    PE = "PE"


class TradeSide(str, enum.Enum):
    BUY = "BUY"
    SELL = "SELL"


class ExitReason(str, enum.Enum):
    TARGET = "target"
    STOP_LOSS = "stop_loss"
    TIME_STOP = "time_stop"
    MANUAL = "manual"
    EXPIRY = "expiry"


class Instrument(Base):
    __tablename__ = "instruments"

    id: Mapped[int] = mapped_column(primary_key=True)
    underlying: Mapped[str] = mapped_column(String(50), index=True)  # e.g. NIFTY
    exchange: Mapped[Exchange] = mapped_column(Enum(Exchange))
    instrument_type: Mapped[InstrumentType] = mapped_column(
        Enum(InstrumentType), default=InstrumentType.INDEX_OPTION
    )
    expiry_date: Mapped[date] = mapped_column(Date)
    strike: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    option_type: Mapped[OptionType | None] = mapped_column(Enum(OptionType), nullable=True)
    lot_size: Mapped[int] = mapped_column(Integer, default=65)
    tick_size: Mapped[Decimal] = mapped_column(Numeric(10, 4), default=Decimal("0.05"))
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    trades: Mapped[list["Trade"]] = relationship(back_populates="instrument")
    attributes: Mapped[list["InstrumentAttribute"]] = relationship(
        back_populates="instrument", cascade="all, delete-orphan"
    )


class InstrumentAttribute(Base):
    """Effective-dated instrument attribute (e.g. lot_size versioning).

    NSE revises lot sizes; historical trades must keep the lot size that was
    in force on their trade date.
    """

    __tablename__ = "instrument_attributes"
    __table_args__ = (
        UniqueConstraint(
            "instrument_id", "attribute", "effective_from", name="uq_instrument_attr"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    instrument_id: Mapped[int] = mapped_column(ForeignKey("instruments.id"))
    attribute: Mapped[str] = mapped_column(String(50))  # e.g. "lot_size"
    value: Mapped[str] = mapped_column(String(100))
    effective_from: Mapped[date] = mapped_column(Date)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    instrument: Mapped[Instrument] = relationship(back_populates="attributes")


class Playbook(Base):
    """Reusable recurring trading rules; daily plans snapshot these rules."""

    __tablename__ = "playbooks"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    underlying: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_default: Mapped[bool] = mapped_column(default=False)
    qty_lots: Mapped[int | None] = mapped_column(Integer, nullable=True)
    risk_per_trade: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    max_daily_loss: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    max_trades_default: Mapped[int | None] = mapped_column(Integer, nullable=True)
    position_sizing_method: Mapped[str | None] = mapped_column(
        String(50), nullable=True
    )
    square_off_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    no_trade_windows: Mapped[list | None] = mapped_column(JSON, nullable=True)
    setup_library: Mapped[list | None] = mapped_column(JSON, nullable=True)
    pre_trade_checklist: Mapped[list | None] = mapped_column(JSON, nullable=True)
    liquidity_filters: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    plans: Mapped[list["DailyPlan"]] = relationship(back_populates="playbook")


class DailyPlan(Base):
    __tablename__ = "daily_plans"

    id: Mapped[int] = mapped_column(primary_key=True)
    plan_date: Mapped[date] = mapped_column(Date, unique=True, index=True)
    playbook_id: Mapped[int | None] = mapped_column(
        ForeignKey("playbooks.id"), nullable=True
    )
    rules_snapshot: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    bias: Mapped[str | None] = mapped_column(String(20), nullable=True)
    key_levels: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    event_risk: Mapped[bool] = mapped_column(default=False)
    max_loss: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    max_trades: Mapped[int | None] = mapped_column(Integer, nullable=True)
    qty_lots: Mapped[int | None] = mapped_column(Integer, nullable=True)
    planned_setups: Mapped[list | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    playbook: Mapped[Playbook | None] = relationship(back_populates="plans")
    trades: Mapped[list["Trade"]] = relationship(back_populates="plan")


class Trade(Base):
    """One row per round-trip trade (entry + exit)."""

    __tablename__ = "trades"
    # Dedup only applies to ungrouped trades — partial exits legitimately
    # share (trade_date, instrument_id, entry_time) within a trade_group.
    __table_args__ = (
        Index(
            "uq_trade_dedup",
            "trade_date",
            "instrument_id",
            "entry_time",
            unique=True,
            sqlite_where=text("trade_group_id IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    trade_date: Mapped[date] = mapped_column(Date, index=True)
    instrument_id: Mapped[int] = mapped_column(ForeignKey("instruments.id"))
    plan_id: Mapped[int | None] = mapped_column(ForeignKey("daily_plans.id"), nullable=True)
    playbook_id: Mapped[int | None] = mapped_column(ForeignKey("playbooks.id"), nullable=True)

    entry_side: Mapped[TradeSide] = mapped_column(Enum(TradeSide), default=TradeSide.BUY)
    exit_side: Mapped[TradeSide] = mapped_column(Enum(TradeSide), default=TradeSide.SELL)
    entry_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    entry_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    exit_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    exit_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    qty: Mapped[int] = mapped_column(Integer)  # in lots
    # Snapshot of the instrument's lot_size on trade_date (M4.5) so historical
    # P&L never recalculates wrong after NSE lot-size revisions.
    lot_size: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Planned-risk model (ADR-0009)
    planned_sl_price: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    planned_target_price: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    planned_rr: Mapped[Decimal | None] = mapped_column(Numeric(8, 3), nullable=True)
    max_hold_minutes: Mapped[int] = mapped_column(
        Integer, default=25, server_default="25"
    )
    exit_reason: Mapped[ExitReason | None] = mapped_column(
        Enum(ExitReason), nullable=True
    )
    trade_group_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Decision metadata (ADR pending): pre-trade conviction for calibration
    # analytics; intended exit price for slippage measurement.
    conviction: Mapped[int | None] = mapped_column(Integer, nullable=True)
    intended_exit_price: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )

    charges: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    gross_pnl: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    net_pnl: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)

    is_open: Mapped[bool] = mapped_column(default=False)
    notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    # Planned-setup tag (M4.1): matches a planned_setups[].setup name from the
    # linked daily plan, enabling plan-vs-actual adherence analytics.
    setup: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    instrument: Mapped[Instrument] = relationship(back_populates="trades")
    plan: Mapped[DailyPlan | None] = relationship(back_populates="trades")
    playbook: Mapped[Playbook | None] = relationship()
    journal: Mapped["JournalEntry | None"] = relationship(
        back_populates="trade", uselist=False, cascade="all, delete-orphan"
    )


class JournalEntry(Base):
    __tablename__ = "journal_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    trade_id: Mapped[int] = mapped_column(
        ForeignKey("trades.id", ondelete="CASCADE"), unique=True
    )
    emotion: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1-5
    confidence: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1-5
    lesson: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    trade: Mapped[Trade] = relationship(back_populates="journal")


class MarketContext(Base):
    """Daily market data for regime segmentation (VIX buckets etc.)."""

    __tablename__ = "market_context"
    __table_args__ = (UniqueConstraint("trade_date", "underlying", name="uq_market_context"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    trade_date: Mapped[date] = mapped_column(Date, index=True)
    underlying: Mapped[str] = mapped_column(String(50), default="NIFTY")
    close_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    vix_close: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AccountValue(Base):
    """Single-row starting capital for account-level ROI/drawdown (M4.4)."""

    __tablename__ = "account_value"

    id: Mapped[int] = mapped_column(primary_key=True)
    capital: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    as_of_date: Mapped[date] = mapped_column(Date)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )


class CapitalAdjustment(Base):
    """Deposits/withdrawals that change account capital over time."""

    __tablename__ = "capital_adjustments"

    id: Mapped[int] = mapped_column(primary_key=True)
    adj_date: Mapped[date] = mapped_column(Date, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))  # + deposit, - withdrawal
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class DailyEquity(Base):
    """End-of-day equity snapshot: capital + realized P&L + open MTM."""

    __tablename__ = "daily_equity"
    __table_args__ = (UniqueConstraint("equity_date", name="uq_daily_equity"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    equity_date: Mapped[date] = mapped_column(Date, index=True)
    capital: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    realized_pnl: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0"))
    open_mtm: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0"))
    equity: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class InstrumentProgression(Base):
    """Track position sizing progression per underlying for account growth rules."""

    __tablename__ = "instrument_progression"
    __table_args__ = (UniqueConstraint("underlying", name="uq_instrument_progression"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    underlying: Mapped[str] = mapped_column(String(50), index=True)

    # Current state
    current_recommended_lots: Mapped[int] = mapped_column(Integer, default=1)
    current_actual_lots: Mapped[int] = mapped_column(Integer, default=1)

    # Progression tracking (resets on lot change)
    trades_at_current_lot: Mapped[int] = mapped_column(Integer, default=0)
    progression_pnl: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0"))

    # Thresholds (calculated from recent trades)
    avg_investment_per_trade: Mapped[Decimal | None] = mapped_column(
        Numeric(14, 2), nullable=True
    )
    scale_up_threshold: Mapped[Decimal | None] = mapped_column(
        Numeric(14, 2), nullable=True
    )
    scale_down_threshold: Mapped[Decimal | None] = mapped_column(
        Numeric(14, 2), nullable=True
    )

    # Alert state
    last_alert_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    last_alert_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    alert_acknowledged: Mapped[bool] = mapped_column(default=False)

    # Configuration
    lookback_days: Mapped[int] = mapped_column(Integer, default=90)
    min_trades_required: Mapped[int] = mapped_column(Integer, default=15)

    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )
