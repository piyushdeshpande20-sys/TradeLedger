from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Instrument, Trade
from app.services import record_lot_size_change
from app.schemas import (
    InstrumentCreate,
    InstrumentDeleteResult,
    InstrumentRead,
    InstrumentUpdate,
)

router = APIRouter(prefix="/instruments", tags=["instruments"])


def _trade_count(db: Session, instrument_id: int) -> int:
    return (
        db.scalar(
            select(func.count(Trade.id)).where(Trade.instrument_id == instrument_id)
        )
        or 0
    )


def _create_values(payload: InstrumentCreate) -> dict:
    return {
        "underlying": payload.underlying.upper(),
        "exchange": payload.exchange,
        "instrument_type": payload.instrument_type,
        "expiry_date": payload.expiry_date,
        "strike": payload.strike,
        "option_type": payload.option_type,
        "lot_size": payload.lot_size,
        "tick_size": payload.tick_size,
        "is_active": True,
    }


def _duplicate_filter(values: dict, exclude_id: int | None = None):
    stmt = select(Instrument).where(
        Instrument.underlying == str(values["underlying"]).upper(),
        Instrument.exchange == values["exchange"],
        Instrument.instrument_type == values["instrument_type"],
        Instrument.expiry_date == values["expiry_date"],
        Instrument.strike == values["strike"],
    )
    if values["option_type"] is None:
        stmt = stmt.where(Instrument.option_type.is_(None))
    else:
        stmt = stmt.where(Instrument.option_type == values["option_type"])
    if exclude_id is not None:
        stmt = stmt.where(Instrument.id != exclude_id)
    return stmt


def _identity_changed(inst: Instrument, values: dict) -> bool:
    return (
        inst.underlying != str(values["underlying"]).upper()
        or inst.exchange.value != values["exchange"]
        or inst.instrument_type.value != values["instrument_type"]
        or inst.expiry_date != values["expiry_date"]
        or inst.strike != values["strike"]
        or (inst.option_type.value if inst.option_type else None) != values["option_type"]
    )


@router.get("", response_model=list[InstrumentRead])
def list_instruments(
    db: Session = Depends(get_db),
    search: str | None = Query(default=None),
    active_only: bool = True,
    limit: int = Query(default=100, le=1000),
):
    stmt = select(Instrument).order_by(
        Instrument.expiry_date, Instrument.strike, Instrument.option_type
    )
    if active_only:
        stmt = stmt.where(Instrument.is_active.is_(True))
    if search:
        like = f"%{search.upper()}%"
        stmt = stmt.where(
            or_(
                Instrument.underlying.ilike(like),
                Instrument.option_type.ilike(like),
            )
        )
    return db.scalars(stmt.limit(limit)).all()


@router.post("", response_model=InstrumentRead, status_code=201)
def create_instrument(payload: InstrumentCreate, db: Session = Depends(get_db)):
    if db.scalar(_duplicate_filter(_create_values(payload))) is not None:
        raise HTTPException(status_code=409, detail="Instrument already exists")
    inst = Instrument(
        underlying=payload.underlying.upper(),
        exchange=payload.exchange,
        instrument_type=payload.instrument_type,
        expiry_date=payload.expiry_date,
        strike=payload.strike,
        option_type=payload.option_type,
        lot_size=payload.lot_size,
        tick_size=payload.tick_size,
    )
    db.add(inst)
    db.flush()
    record_lot_size_change(db, inst, payload.lot_size, date.today())
    db.commit()
    db.refresh(inst)
    return inst


@router.patch("/{instrument_id}", response_model=InstrumentRead)
def update_instrument(
    instrument_id: int, payload: InstrumentUpdate, db: Session = Depends(get_db)
):
    inst = db.get(Instrument, instrument_id)
    if inst is None:
        raise HTTPException(status_code=404, detail="Instrument not found")

    data = payload.model_dump(exclude_unset=True)
    values = {
        "underlying": data.get("underlying", inst.underlying),
        "exchange": data.get("exchange", inst.exchange.value),
        "instrument_type": data.get("instrument_type", inst.instrument_type.value),
        "expiry_date": data.get("expiry_date", inst.expiry_date),
        "strike": data.get("strike", inst.strike),
        "option_type": data.get(
            "option_type", inst.option_type.value if inst.option_type else None
        ),
        "lot_size": data.get("lot_size", inst.lot_size),
        "tick_size": data.get("tick_size", inst.tick_size),
        "is_active": data.get("is_active", inst.is_active),
    }

    trade_count = _trade_count(db, instrument_id)
    if trade_count and _identity_changed(inst, values):
        raise HTTPException(
            status_code=409,
            detail="Cannot change contract identity after trades are linked; create a new instrument or deactivate this one",
        )
    if db.scalar(_duplicate_filter(values, exclude_id=instrument_id)) is not None:
        raise HTTPException(status_code=409, detail="Instrument already exists")

    if "underlying" in data:
        inst.underlying = data["underlying"].upper()
    if "exchange" in data:
        inst.exchange = data["exchange"]
    if "instrument_type" in data:
        inst.instrument_type = data["instrument_type"]
    if "expiry_date" in data:
        inst.expiry_date = data["expiry_date"]
    if "strike" in data:
        inst.strike = data["strike"]
    if "option_type" in data:
        inst.option_type = data["option_type"]
    if "lot_size" in data and data["lot_size"] != inst.lot_size:
        record_lot_size_change(db, inst, data["lot_size"], date.today())
    if "lot_size" in data:
        inst.lot_size = data["lot_size"]
    if "tick_size" in data:
        inst.tick_size = data["tick_size"]
    if "is_active" in data:
        inst.is_active = data["is_active"]

    db.commit()
    db.refresh(inst)
    return inst


@router.delete("/{instrument_id}", response_model=InstrumentDeleteResult)
def delete_instrument(instrument_id: int, db: Session = Depends(get_db)):
    inst = db.get(Instrument, instrument_id)
    if inst is None:
        raise HTTPException(status_code=404, detail="Instrument not found")

    trade_count = _trade_count(db, instrument_id)
    if trade_count:
        inst.is_active = False
        db.commit()
        return InstrumentDeleteResult(
            id=inst.id, deleted=False, deactivated=True, trade_count=trade_count
        )

    db.delete(inst)
    db.commit()
    return InstrumentDeleteResult(
        id=instrument_id, deleted=True, deactivated=False, trade_count=0
    )
