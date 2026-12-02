from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field


class AccountValueRead(BaseModel):
    capital: float
    as_of_date: date
    updated_at: datetime


class AccountValueUpdate(BaseModel):
    capital: Decimal = Field(gt=0)
    as_of_date: date


class CapitalAdjustmentCreate(BaseModel):
    adj_date: date
    amount: Decimal  # + deposit, - withdrawal
    note: str | None = Field(default=None, max_length=200)


class CapitalAdjustmentRead(BaseModel):
    id: int
    adj_date: date
    amount: float
    note: str | None
    created_at: datetime


class EquityPoint(BaseModel):
    date: date
    capital: float
    realized_pnl: float
    open_mtm: float
    equity: float


class EquityCurveResponse(BaseModel):
    points: list[EquityPoint]
    starting_capital: float | None
    current_equity: float | None
    total_pnl: float | None
    roi_pct: float | None
    max_drawdown: float | None
    max_drawdown_pct: float | None
