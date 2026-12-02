from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from datetime import datetime, time, date as date_type

from app.db import get_db
from app.models import Trade, Instrument

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("/time-breaches")
def get_time_breaches(db: Session = Depends(get_db)):
    """
    Returns open trades that have exceeded their max_hold_minutes.
    Only includes trades with entry_time set (can't compute hold without it).
    """
    now = datetime.now()
    today = now.date()
    current_time = now.time()

    stmt = (
        select(Trade, Instrument)
        .join(Instrument, Trade.instrument_id == Instrument.id)
        .where(
            Trade.trade_date == today,
            Trade.exit_time.is_(None),
            Trade.exit_price.is_(None),
            Trade.entry_time.isnot(None),
            Trade.max_hold_minutes > 0,
        )
        .order_by(Trade.entry_time)
    )
    result = db.execute(stmt).all()

    breaches = []
    for trade, instrument in result:
        # Calculate hold minutes
        entry_dt = datetime.combine(trade.trade_date, trade.entry_time)
        hold_minutes = (now - entry_dt).total_seconds() / 60

        if hold_minutes > trade.max_hold_minutes:
            breaches.append(
                {
                    "trade_id": trade.id,
                    "instrument": f"{instrument.underlying} {instrument.strike} {instrument.option_type}",
                    "entry_time": trade.entry_time.isoformat(),
                    "entry_price": float(trade.entry_price),
                    "max_hold_minutes": trade.max_hold_minutes,
                    "hold_minutes": round(hold_minutes, 1),
                    "over_by_minutes": round(hold_minutes - trade.max_hold_minutes, 1),
                }
            )

    return {"breaches": breaches}
