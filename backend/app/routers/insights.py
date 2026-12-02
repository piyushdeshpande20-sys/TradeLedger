from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.analytics import compute_summary
from app.db import get_db
from app.models import DailyPlan, Trade
from app.rules import evaluate
from app.routers.trades import _to_read

router = APIRouter(prefix="/insights", tags=["insights"])


@router.get("")
def get_insights(
    db: Session = Depends(get_db),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
):
    stmt = select(Trade).options(
        selectinload(Trade.instrument), selectinload(Trade.journal)
    )
    if date_from:
        stmt = stmt.where(Trade.trade_date >= date_from)
    if date_to:
        stmt = stmt.where(Trade.trade_date <= date_to)
    stmt = stmt.order_by(Trade.trade_date, Trade.entry_time)
    trades = [_to_read(t).model_dump() for t in db.scalars(stmt).all()]

    plans = [
        {
            "id": p.id,
            "plan_date": p.plan_date.isoformat(),
            "max_trades": p.max_trades,
            "max_loss": float(p.max_loss) if p.max_loss is not None else None,
        }
        for p in db.scalars(select(DailyPlan)).all()
    ]

    summary = compute_summary(trades)
    insights = evaluate(summary, trades, plans)
    return {
        "trade_count": summary.get("trade_count", 0),
        "insights": insights,
        "summary": summary,
    }
