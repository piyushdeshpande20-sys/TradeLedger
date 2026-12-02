from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import ExitReason, Instrument, Trade, TradeSide
from app.schemas import (
    PartialExitRequest,
    TradeCreate,
    TradeListResponse,
    TradeRead,
    TradeUpdate,
)
from app.services import (
    compute_r_multiple,
    compute_trade_pnl,
    derive_planned_rr,
    effective_lot_size,
    suggest_target,
)

router = APIRouter(prefix="/trades", tags=["trades"])


def _to_read(trade: Trade) -> TradeRead:
    data = {
        c.name: getattr(trade, c.name) for c in Trade.__table__.columns
    }
    data["entry_side"] = trade.entry_side.value
    data["exit_side"] = trade.exit_side.value
    data["exit_reason"] = trade.exit_reason.value if trade.exit_reason else None
    if trade.instrument is not None:
        inst = trade.instrument
        data["instrument"] = {
            "id": inst.id,
            "underlying": inst.underlying,
            "exchange": inst.exchange.value,
            "instrument_type": inst.instrument_type.value,
            "expiry_date": inst.expiry_date,
            "strike": float(inst.strike),
            "option_type": inst.option_type.value if inst.option_type else None,
            "lot_size": inst.lot_size,
            "tick_size": float(inst.tick_size),
            "is_active": inst.is_active,
            "created_at": inst.created_at,
        }
        r_mult = compute_r_multiple(
            net_pnl=trade.net_pnl,
            entry_price=trade.entry_price,
            planned_sl_price=trade.planned_sl_price,
            qty_lots=trade.qty,
            lot_size=trade.lot_size or inst.lot_size,
            entry_side=data["entry_side"],
        )
        data["r_multiple"] = float(r_mult) if r_mult is not None else None
    else:
        data["r_multiple"] = None
    if trade.journal is not None:
        j = trade.journal
        data["journal"] = {
            "id": j.id,
            "trade_id": j.trade_id,
            "emotion": j.emotion,
            "confidence": j.confidence,
            "lesson": j.lesson,
            "created_at": j.created_at,
        }
    else:
        data["journal"] = None
    return TradeRead.model_validate(data)


def _apply_pnl(db: Session, trade: Trade) -> None:
    inst = db.get(Instrument, trade.instrument_id)
    if inst is None:
        raise HTTPException(status_code=400, detail="Instrument not found")
    entry_side = getattr(trade.entry_side, "value", trade.entry_side)
    exit_side = getattr(trade.exit_side, "value", trade.exit_side)
    gross, charges, net = compute_trade_pnl(
        entry_side=entry_side,
        exit_side=exit_side,
        entry_price=trade.entry_price,
        exit_price=trade.exit_price,
        qty_lots=trade.qty,
        lot_size=trade.lot_size or inst.lot_size,
        exchange=getattr(inst.exchange, "value", inst.exchange),
    )
    trade.gross_pnl = gross
    trade.charges = charges
    trade.net_pnl = net
    trade.is_open = trade.exit_price is None


def _update_progression_on_close(db: Session, underlying: str) -> None:
    """Update progression tracking when a trade is closed for an underlying."""
    from app.models import InstrumentProgression

    prog = db.get(InstrumentProgression, underlying)
    if prog is None:
        # Create default progression entry if it doesn't exist
        prog = InstrumentProgression(
            underlying=underlying,
            current_recommended_lots=1,
            current_actual_lots=1,
            trades_at_current_lot=0,
            progression_pnl=Decimal("0"),
            lookback_days=90,
            min_trades_required=15,
        )
        db.add(prog)
        db.commit()
        db.refresh(prog)

    # Recalculate progression P&L and thresholds
    from datetime import date, timedelta

    lookback_date = date.today() - timedelta(days=prog.lookback_days)

    from sqlalchemy import select

    trades = db.scalars(
        select(Trade)
        .join(Instrument)
        .where(
            Instrument.underlying == underlying,
            Trade.is_open == False,
            Trade.trade_date >= lookback_date,
        )
    ).all()

    # Filter trades at current lot level
    current_lot_trades = [t for t in trades if t.qty == prog.current_actual_lots]

    # Update trade count and P&L
    prog.trades_at_current_lot = len(current_lot_trades)
    prog.progression_pnl = sum(Decimal(str(t.net_pnl or 0)) for t in current_lot_trades)

    # Recalculate thresholds if we have enough trades
    if len(current_lot_trades) > 0:
        investments = [
            float(t.entry_price * t.qty * (t.lot_size or 1)) for t in current_lot_trades
        ]
        avg_investment = sum(investments) / len(investments)
        prog.avg_investment_per_trade = Decimal(str(avg_investment))
        prog.scale_up_threshold = Decimal(str(avg_investment * 0.40))
        prog.scale_down_threshold = Decimal(str(avg_investment * 0.30))

    db.commit()


@router.get("", response_model=TradeListResponse)
def list_trades(
    db: Session = Depends(get_db),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    instrument_id: int | None = None,
    limit: int = Query(default=500, le=5000),
    offset: int = 0,
):
    stmt = select(Trade).options(selectinload(Trade.instrument), selectinload(Trade.journal))
    count_stmt = select(func.count(Trade.id))
    if date_from:
        stmt = stmt.where(Trade.trade_date >= date_from)
        count_stmt = count_stmt.where(Trade.trade_date >= date_from)
    if date_to:
        stmt = stmt.where(Trade.trade_date <= date_to)
        count_stmt = count_stmt.where(Trade.trade_date <= date_to)
    if instrument_id:
        stmt = stmt.where(Trade.instrument_id == instrument_id)
        count_stmt = count_stmt.where(Trade.instrument_id == instrument_id)

    total = db.scalar(count_stmt) or 0
    trades = db.scalars(
        stmt.order_by(Trade.trade_date.desc(), Trade.entry_time.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return TradeListResponse(items=[_to_read(t) for t in trades], total=total)


def _resolve_target(
    db: Session,
    *,
    entry_price: Decimal,
    sl_price: Decimal,
    rr: Decimal,
    qty: int,
    instrument_id: int,
    entry_side: str,
    lot_size: int | None = None,
) -> Decimal:
    """Charge-adjusted target premium for the given R:R."""
    inst = db.get(Instrument, instrument_id)
    if inst is None:
        raise HTTPException(status_code=404, detail="Instrument not found")
    result = suggest_target(
        entry_price=entry_price,
        sl_price=sl_price,
        rr=rr,
        qty_lots=qty,
        lot_size=lot_size or inst.lot_size,
        entry_side=entry_side,
        tick_size=inst.tick_size,
        exchange=getattr(inst.exchange, "value", inst.exchange),
    )
    return Decimal(str(result["suggested_target"]))


@router.get("/suggest-target")
def get_suggested_target(
    entry_price: Decimal = Query(gt=0),
    sl_price: Decimal = Query(gt=0),
    rr: Decimal = Query(default=Decimal("3"), gt=0),
    qty: int = Query(default=1, gt=0),
    instrument_id: int = Query(...),
    entry_side: str = Query(default="BUY", pattern="^(BUY|SELL)$"),
    db: Session = Depends(get_db),
):
    inst = db.get(Instrument, instrument_id)
    if inst is None:
        raise HTTPException(status_code=404, detail="Instrument not found")
    return suggest_target(
        entry_price=entry_price,
        sl_price=sl_price,
        rr=rr,
        qty_lots=qty,
        lot_size=inst.lot_size,
        entry_side=entry_side,
        tick_size=inst.tick_size,
        exchange=getattr(inst.exchange, "value", inst.exchange),
    )


@router.post("", response_model=TradeRead, status_code=201)
def create_trade(payload: TradeCreate, db: Session = Depends(get_db)):
    if payload.exit_time is not None and payload.exit_price is None:
        raise HTTPException(status_code=422, detail="exit_time set but exit_price missing")
    if payload.exit_price is not None and payload.exit_time is None:
        raise HTTPException(status_code=422, detail="exit_price set but exit_time missing")
    inst = db.get(Instrument, payload.instrument_id)
    if inst is None:
        raise HTTPException(status_code=404, detail="Instrument not found")
    if payload.plan_id is not None:
        from app.models import DailyPlan

        if db.get(DailyPlan, payload.plan_id) is None:
            raise HTTPException(status_code=404, detail="Plan not found")

    # SL must be on the correct side of entry
    if payload.entry_side == "BUY" and payload.planned_sl_price >= payload.entry_price:
        raise HTTPException(status_code=422, detail="BUY trade: SL must be below entry price")
    if payload.entry_side == "SELL" and payload.planned_sl_price <= payload.entry_price:
        raise HTTPException(status_code=422, detail="SELL trade: SL must be above entry price")

    lot_size = effective_lot_size(db, inst, payload.trade_date)

    # Auto-compute charge-adjusted target when not explicitly provided
    planned_target = payload.planned_target_price
    planned_rr = payload.planned_rr
    if planned_target is None:
        rr = planned_rr if planned_rr is not None else Decimal("3")
        planned_target = _resolve_target(
            db,
            entry_price=payload.entry_price,
            sl_price=payload.planned_sl_price,
            rr=rr,
            qty=payload.qty,
            instrument_id=payload.instrument_id,
            entry_side=payload.entry_side,
            lot_size=lot_size,
        )
        planned_rr = rr
    elif planned_rr is None:
        planned_rr = derive_planned_rr(
            entry_price=payload.entry_price,
            planned_sl_price=payload.planned_sl_price,
            planned_target_price=planned_target,
            entry_side=payload.entry_side,
        )

    trade = Trade(
        trade_date=payload.trade_date,
        instrument_id=payload.instrument_id,
        plan_id=payload.plan_id,
        playbook_id=payload.playbook_id,
        entry_side=TradeSide(payload.entry_side),
        exit_side=TradeSide(payload.exit_side),
        entry_time=payload.entry_time,
        entry_price=payload.entry_price,
        planned_sl_price=payload.planned_sl_price,
        planned_target_price=planned_target,
        planned_rr=planned_rr,
        max_hold_minutes=payload.max_hold_minutes,
        exit_reason=ExitReason(payload.exit_reason) if payload.exit_reason else None,
        trade_group_id=payload.trade_group_id,
        conviction=payload.conviction,
        exit_time=payload.exit_time,
        exit_price=payload.exit_price,
        qty=payload.qty,
        lot_size=lot_size,
        notes=payload.notes,
        setup=payload.setup,
    )
    _apply_pnl(db, trade)
    db.add(trade)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Duplicate trade: same date, instrument and entry time already logged",
        )
    db.refresh(trade)
    trade.instrument = db.get(Instrument, trade.instrument_id)

    # Update progression if trade was closed
    if trade.exit_price is not None:
        _update_progression_on_close(db, inst.underlying)

    return _to_read(trade)


@router.get("/{trade_id}", response_model=TradeRead)
def get_trade(trade_id: int, db: Session = Depends(get_db)):
    trade = db.scalar(
        select(Trade)
        .where(Trade.id == trade_id)
        .options(selectinload(Trade.instrument), selectinload(Trade.journal))
    )
    if trade is None:
        raise HTTPException(status_code=404, detail="Trade not found")
    return _to_read(trade)


@router.patch("/{trade_id}", response_model=TradeRead)
def update_trade(trade_id: int, payload: TradeUpdate, db: Session = Depends(get_db)):
    trade = db.get(Trade, trade_id)
    if trade is None:
        raise HTTPException(status_code=404, detail="Trade not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        if field in ("entry_side", "exit_side") and value is not None:
            value = TradeSide(value)
        elif field == "exit_reason" and value is not None:
            value = ExitReason(value)
        setattr(trade, field, value)

    # Recompute charge-adjusted target if risk inputs changed and no explicit target given
    risk_changed = any(
        f in payload.model_fields_set
        for f in ("entry_price", "planned_sl_price", "planned_rr", "qty")
    )
    if (
        risk_changed
        and "planned_target_price" not in payload.model_fields_set
        and trade.planned_sl_price is not None
    ):
        rr = trade.planned_rr if trade.planned_rr is not None else Decimal("3")
        trade.planned_target_price = _resolve_target(
            db,
            entry_price=trade.entry_price,
            sl_price=trade.planned_sl_price,
            rr=rr,
            qty=trade.qty,
            instrument_id=trade.instrument_id,
            entry_side=getattr(trade.entry_side, "value", trade.entry_side),
            lot_size=trade.lot_size,
        )
        trade.planned_rr = rr
    elif (
        "planned_target_price" in payload.model_fields_set
        and trade.planned_rr is None
        and trade.planned_sl_price is not None
        and trade.planned_target_price is not None
    ):
        trade.planned_rr = derive_planned_rr(
            entry_price=trade.entry_price,
            planned_sl_price=trade.planned_sl_price,
            planned_target_price=trade.planned_target_price,
            entry_side=getattr(trade.entry_side, "value", trade.entry_side),
        )

    if (trade.exit_time is None) != (trade.exit_price is None):
        raise HTTPException(
            status_code=422, detail="exit_time and exit_price must be set together"
        )

    _apply_pnl(db, trade)
    db.commit()
    db.refresh(trade)
    trade.instrument = db.get(Instrument, trade.instrument_id)

    # Update progression if trade was closed
    if trade.exit_price is not None:
        _update_progression_on_close(db, trade.instrument.underlying)

    return _to_read(trade)


@router.post("/{trade_id}/partial-exit", response_model=TradeRead)
def partial_exit(
    trade_id: int, payload: PartialExitRequest, db: Session = Depends(get_db)
):
    """Split `exit_qty` lots off an open trade into a closed sibling row.

    The original trade keeps the remaining qty and stays open; the sibling
    carries the exit details. Both share a trade_group_id (the original's id
    when ungrouped) so analytics can relate them.
    """
    trade = db.get(Trade, trade_id)
    if trade is None:
        raise HTTPException(status_code=404, detail="Trade not found")
    if trade.exit_price is not None:
        raise HTTPException(
            status_code=422, detail="Only open trades can be partially exited"
        )
    if payload.exit_qty >= trade.qty:
        raise HTTPException(
            status_code=422,
            detail="exit_qty must be less than the trade qty; exit the full position instead",
        )

    group_id = trade.trade_group_id or trade.id
    trade.trade_group_id = group_id
    trade.qty -= payload.exit_qty
    _apply_pnl(db, trade)

    exit_trade = Trade(
        trade_date=trade.trade_date,
        instrument_id=trade.instrument_id,
        plan_id=trade.plan_id,
        entry_side=trade.entry_side,
        exit_side=(
            TradeSide.SELL if trade.entry_side == TradeSide.BUY else TradeSide.BUY
        ),
        entry_time=trade.entry_time,
        entry_price=trade.entry_price,
        planned_sl_price=trade.planned_sl_price,
        planned_target_price=trade.planned_target_price,
        planned_rr=trade.planned_rr,
        max_hold_minutes=trade.max_hold_minutes,
        exit_reason=ExitReason(payload.exit_reason) if payload.exit_reason else None,
        trade_group_id=group_id,
        playbook_id=trade.playbook_id,
        intended_exit_price=payload.intended_exit_price,
        exit_time=payload.exit_time,
        exit_price=payload.exit_price,
        qty=payload.exit_qty,
        lot_size=trade.lot_size,
        notes=payload.notes,
        setup=trade.setup,
    )
    _apply_pnl(db, exit_trade)
    db.add(exit_trade)
    db.commit()
    db.refresh(exit_trade)
    exit_trade.instrument = db.get(Instrument, exit_trade.instrument_id)

    # Update progression for the underlying
    _update_progression_on_close(db, exit_trade.instrument.underlying)

    return _to_read(exit_trade)


@router.delete("/{trade_id}", status_code=204)
def delete_trade(trade_id: int, db: Session = Depends(get_db)):
    trade = db.get(Trade, trade_id)
    if trade is None:
        raise HTTPException(status_code=404, detail="Trade not found")
    db.delete(trade)
    db.commit()
