from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


# ---------- Instruments ----------

class InstrumentCreate(BaseModel):
    underlying: str = Field(min_length=1, max_length=50)
    exchange: Literal["NSE", "BSE", "MCX"] = "NSE"
    instrument_type: Literal["INDEX_OPTION", "STOCK_OPTION", "COMMODITY_OPTION", "FUTURES"] = "INDEX_OPTION"
    expiry_date: date
    strike: Decimal = Field(gt=0)
    option_type: Literal["CE", "PE"] | None = None
    lot_size: int = Field(default=65, gt=0)
    tick_size: Decimal = Decimal("0.05")


class InstrumentRead(InstrumentCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    is_active: bool
    created_at: datetime


class InstrumentUpdate(BaseModel):
    underlying: str | None = Field(default=None, min_length=1, max_length=50)
    exchange: Literal["NSE", "BSE", "MCX"] | None = None
    instrument_type: Literal["INDEX_OPTION", "STOCK_OPTION", "COMMODITY_OPTION", "FUTURES"] | None = None
    expiry_date: date | None = None
    strike: Decimal | None = Field(default=None, gt=0)
    option_type: Literal["CE", "PE"] | None = None
    lot_size: int | None = Field(default=None, gt=0)
    tick_size: Decimal | None = None
    is_active: bool | None = None


class InstrumentDeleteResult(BaseModel):
    id: int
    deleted: bool
    deactivated: bool
    trade_count: int


# ---------- Journal Entries ----------

class JournalUpsert(BaseModel):
    emotion: int | None = Field(default=None, ge=1, le=5)
    confidence: int | None = Field(default=None, ge=1, le=5)
    lesson: str | None = Field(default=None, max_length=1000)


class JournalRead(JournalUpsert):
    model_config = ConfigDict(from_attributes=True)

    id: int
    trade_id: int
    created_at: datetime


# ---------- Trades ----------

ExitReasonLiteral = Literal["target", "stop_loss", "time_stop", "manual", "expiry"]


class TradeCreate(BaseModel):
    trade_date: date
    instrument_id: int
    plan_id: int | None = None
    playbook_id: int | None = None
    entry_side: Literal["BUY", "SELL"] = "BUY"
    exit_side: Literal["BUY", "SELL"] = "SELL"
    entry_time: time | None = None
    entry_price: Decimal = Field(gt=0)
    planned_sl_price: Decimal = Field(gt=0)
    planned_target_price: Decimal | None = Field(default=None, gt=0)
    planned_rr: Decimal | None = Field(default=None, gt=0)
    max_hold_minutes: int = Field(default=25, gt=0)
    exit_reason: ExitReasonLiteral | None = None
    trade_group_id: int | None = None
    conviction: int | None = Field(default=None, ge=1, le=5)
    exit_time: time | None = None
    exit_price: Decimal | None = Field(default=None, gt=0)
    qty: int = Field(gt=0, description="number of lots")
    notes: str | None = Field(default=None, max_length=1000)
    setup: str | None = Field(default=None, max_length=100)


class TradeUpdate(BaseModel):
    plan_id: int | None = None
    playbook_id: int | None = None
    entry_time: time | None = None
    entry_price: Decimal | None = Field(default=None, gt=0)
    planned_sl_price: Decimal | None = Field(default=None, gt=0)
    planned_target_price: Decimal | None = Field(default=None, gt=0)
    planned_rr: Decimal | None = Field(default=None, gt=0)
    max_hold_minutes: int | None = Field(default=None, gt=0)
    exit_reason: ExitReasonLiteral | None = None
    trade_group_id: int | None = None
    conviction: int | None = Field(default=None, ge=1, le=5)
    intended_exit_price: Decimal | None = Field(default=None, gt=0)
    exit_time: time | None = None
    exit_price: Decimal | None = Field(default=None, gt=0)
    qty: int | None = Field(default=None, gt=0)
    notes: str | None = Field(default=None, max_length=1000)
    setup: str | None = Field(default=None, max_length=100)


class PartialExitRequest(BaseModel):
    exit_qty: int = Field(gt=0, description="lots being exited")
    exit_time: time | None = None
    exit_price: Decimal = Field(gt=0)
    intended_exit_price: Decimal | None = Field(default=None, gt=0)
    exit_reason: ExitReasonLiteral | None = None
    notes: str | None = Field(default=None, max_length=1000)


class TradeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    trade_date: date
    instrument_id: int
    plan_id: int | None
    entry_side: str
    exit_side: str
    entry_time: time | None
    entry_price: float
    exit_time: time | None
    exit_price: float | None
    qty: int
    lot_size: int | None = None
    planned_sl_price: float | None
    planned_target_price: float | None
    planned_rr: float | None
    max_hold_minutes: int
    exit_reason: str | None
    trade_group_id: int | None
    conviction: int | None
    intended_exit_price: float | None
    r_multiple: float | None
    charges: dict[str, Any] | None
    gross_pnl: float | None
    net_pnl: float | None
    is_open: bool
    notes: str | None
    setup: str | None = None
    playbook_id: int | None = None
    created_at: datetime
    instrument: InstrumentRead | None = None
    journal: JournalRead | None = None


class TradeListResponse(BaseModel):
    items: list[TradeRead]
    total: int


# ---------- Playbooks ----------

class PlaybookCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    underlying: str | None = Field(default=None, max_length=50)
    is_default: bool = False
    qty_lots: int | None = Field(default=None, gt=0)
    risk_per_trade: Decimal | None = Field(default=None, ge=0)
    max_daily_loss: Decimal | None = Field(default=None, ge=0)
    max_trades_default: int | None = Field(default=None, gt=0)
    position_sizing_method: str | None = Field(default=None, max_length=50)
    square_off_time: time | None = None
    no_trade_windows: list[dict[str, Any]] | None = None
    setup_library: list[dict[str, Any]] | None = None
    pre_trade_checklist: list[dict[str, Any]] | None = None
    liquidity_filters: dict[str, Any] | None = None


class PlaybookUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    underlying: str | None = Field(default=None, max_length=50)
    is_default: bool | None = None
    qty_lots: int | None = Field(default=None, gt=0)
    risk_per_trade: Decimal | None = Field(default=None, ge=0)
    max_daily_loss: Decimal | None = Field(default=None, ge=0)
    max_trades_default: int | None = Field(default=None, gt=0)
    position_sizing_method: str | None = Field(default=None, max_length=50)
    square_off_time: time | None = None
    no_trade_windows: list[dict[str, Any]] | None = None
    setup_library: list[dict[str, Any]] | None = None
    pre_trade_checklist: list[dict[str, Any]] | None = None
    liquidity_filters: dict[str, Any] | None = None


class PlaybookRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    underlying: str | None
    is_default: bool
    qty_lots: int | None
    risk_per_trade: float | None
    max_daily_loss: float | None
    max_trades_default: int | None
    position_sizing_method: str | None
    square_off_time: time | None
    no_trade_windows: list[dict[str, Any]] | None
    setup_library: list[dict[str, Any]] | None
    pre_trade_checklist: list[dict[str, Any]] | None
    liquidity_filters: dict[str, Any] | None
    created_at: datetime


# ---------- Daily Plans ----------

PlanBias = Literal["BULLISH", "BEARISH", "NEUTRAL", "NO_TRADE"]


class PlanCreate(BaseModel):
    plan_date: date
    playbook_id: int | None = None
    bias: PlanBias | None = None
    key_levels: dict[str, Any] | None = None
    event_risk: bool = False
    max_loss: Decimal | None = Field(default=None, ge=0)
    max_trades: int | None = Field(default=None, gt=0)
    qty_lots: int | None = Field(default=None, gt=0)
    planned_setups: list[dict[str, Any]] | None = None


class PlanUpdate(BaseModel):
    playbook_id: int | None = None
    bias: PlanBias | None = None
    key_levels: dict[str, Any] | None = None
    event_risk: bool | None = None
    max_loss: Decimal | None = Field(default=None, ge=0)
    max_trades: int | None = Field(default=None, gt=0)
    qty_lots: int | None = Field(default=None, gt=0)
    planned_setups: list[dict[str, Any]] | None = None


class PlanRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    plan_date: date
    playbook_id: int | None
    rules_snapshot: dict[str, Any] | None
    bias: str | None
    key_levels: dict[str, Any] | None
    event_risk: bool
    max_loss: float | None
    max_trades: int | None
    qty_lots: int | None
    planned_setups: list[dict[str, Any]] | None
    created_at: datetime


# ---------- Instrument Progression ----------


class InstrumentProgressionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    underlying: str
    current_recommended_lots: int
    current_actual_lots: int
    trades_at_current_lot: int
    progression_pnl: float
    avg_investment_per_trade: float | None
    scale_up_threshold: float | None
    scale_down_threshold: float | None
    last_alert_type: str | None
    last_alert_at: datetime | None
    alert_acknowledged: bool
    lookback_days: int
    min_trades_required: int
    updated_at: datetime


class ProgressionCalculationResult(BaseModel):
    action: Literal["scale_up", "scale_down", "hold"]
    current_lots: int
    recommended_lots: int | None = None
    threshold: float | None = None
    current_pnl: float | None = None
    trades_count: int | None = None
    reason: str | None = None


class ProgressionAcknowledge(BaseModel):
    underlying: str
    new_lots: int


