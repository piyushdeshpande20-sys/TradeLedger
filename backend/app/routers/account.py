from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import AccountValue, CapitalAdjustment, DailyEquity, Trade
from app.schemas_account import (
    AccountValueRead,
    AccountValueUpdate,
    CapitalAdjustmentCreate,
    CapitalAdjustmentRead,
    EquityCurveResponse,
    EquityPoint,
)

router = APIRouter(prefix="/account", tags=["account"])


def _get_account(db: Session) -> AccountValue | None:
    return db.scalar(select(AccountValue).order_by(AccountValue.id).limit(1))


@router.get("", response_model=AccountValueRead | None)
def get_account(db: Session = Depends(get_db)):
    row = _get_account(db)
    if row is None:
        return None
    return AccountValueRead(
        capital=float(row.capital),
        as_of_date=row.as_of_date,
        updated_at=row.updated_at,
    )


@router.put("", response_model=AccountValueRead)
def upsert_account(payload: AccountValueUpdate, db: Session = Depends(get_db)):
    row = _get_account(db)
    if row is None:
        row = AccountValue(capital=payload.capital, as_of_date=payload.as_of_date)
        db.add(row)
    else:
        row.capital = payload.capital
        row.as_of_date = payload.as_of_date
    db.commit()
    db.refresh(row)
    return AccountValueRead(
        capital=float(row.capital),
        as_of_date=row.as_of_date,
        updated_at=row.updated_at,
    )


@router.get("/adjustments", response_model=list[CapitalAdjustmentRead])
def list_adjustments(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(CapitalAdjustment).order_by(CapitalAdjustment.adj_date)
    ).all()
    return [
        CapitalAdjustmentRead(
            id=r.id, adj_date=r.adj_date, amount=float(r.amount),
            note=r.note, created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/adjustments", response_model=CapitalAdjustmentRead, status_code=201)
def create_adjustment(payload: CapitalAdjustmentCreate, db: Session = Depends(get_db)):
    row = CapitalAdjustment(
        adj_date=payload.adj_date, amount=payload.amount, note=payload.note
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return CapitalAdjustmentRead(
        id=row.id, adj_date=row.adj_date, amount=float(row.amount),
        note=row.note, created_at=row.created_at,
    )


@router.delete("/adjustments/{adj_id}", status_code=204)
def delete_adjustment(adj_id: int, db: Session = Depends(get_db)):
    row = db.get(CapitalAdjustment, adj_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Adjustment not found")
    db.delete(row)
    db.commit()


def _capital_at(db: Session, on_date: date) -> Decimal:
    """Starting capital + adjustments up to on_date."""
    acct = _get_account(db)
    base = acct.capital if acct else Decimal("0")
    adj = db.scalar(
        select(func.coalesce(func.sum(CapitalAdjustment.amount), 0)).where(
            CapitalAdjustment.adj_date <= on_date
        )
    )
    return base + Decimal(adj or 0)


@router.get("/equity", response_model=EquityCurveResponse)
def equity_curve(db: Session = Depends(get_db), from_date: date | None = None, to_date: date | None = None):
    """Daily equity curve: capital + cumulative realized P&L + open MTM."""
    stmt = select(Trade.trade_date, func.coalesce(func.sum(Trade.net_pnl), 0)).where(
        Trade.net_pnl.is_not(None)
    ).group_by(Trade.trade_date).order_by(Trade.trade_date)
    if from_date:
        stmt = stmt.where(Trade.trade_date >= from_date)
    if to_date:
        stmt = stmt.where(Trade.trade_date <= to_date)
    daily = {d: Decimal(str(v)) for d, v in db.execute(stmt).all()}

    # open MTM: unrealized P&L of open trades (gross only, charges pending)
    open_rows = db.execute(
        select(Trade.trade_date, func.coalesce(func.sum(Trade.gross_pnl), 0)).where(
            Trade.is_open.is_(True), Trade.gross_pnl.is_not(None)
        ).group_by(Trade.trade_date)
    ).all()
    open_mtm_by_date = {d: Decimal(str(v)) for d, v in open_rows}

    all_dates = sorted(set(daily) | set(open_mtm_by_date))
    points: list[EquityPoint] = []
    cum = Decimal("0")
    peak = None
    max_dd = Decimal("0")
    max_dd_pct = None
    for d in all_dates:
        cum += daily.get(d, Decimal("0"))
        capital = _capital_at(db, d)
        mtm = open_mtm_by_date.get(d, Decimal("0"))
        equity = capital + cum + mtm
        points.append(EquityPoint(
            date=d, capital=float(capital), realized_pnl=float(cum),
            open_mtm=float(mtm), equity=float(equity),
        ))
        if peak is None or equity > peak:
            peak = equity
        dd = peak - equity if peak is not None else Decimal("0")
        if dd > max_dd:
            max_dd = dd
            max_dd_pct = float(dd / peak * 100) if peak else None

    acct = _get_account(db)
    starting = float(acct.capital) if acct else None
    current = float(points[-1].equity) if points else None
    total_pnl = float(points[-1].realized_pnl) if points else None
    roi = None
    if starting and total_pnl is not None:
        roi = round(total_pnl / starting * 100, 2)

    return EquityCurveResponse(
        points=points,
        starting_capital=starting,
        current_equity=current,
        total_pnl=total_pnl,
        roi_pct=roi,
        max_drawdown=float(max_dd) if max_dd else 0.0,
        max_drawdown_pct=max_dd_pct,
    )
