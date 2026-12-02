from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.analytics import compute_summary
from app.db import get_db
from app.models import DailyPlan, Playbook, Trade
from app.rules import evaluate
from app.routers.trades import _to_read

router = APIRouter(prefix="/reports", tags=["reports"])


def _iso_week_range(year: int, week: int) -> tuple[date, date]:
    """Return (monday, sunday) for an ISO week."""
    jan4 = date(year, 1, 4)
    monday = jan4 - timedelta(days=jan4.isoweekday() - 1) + timedelta(weeks=week - 1)
    return monday, monday + timedelta(days=6)


@router.get("/weekly")
def weekly_report(
    db: Session = Depends(get_db),
    year: int | None = Query(default=None),
    week: int | None = Query(default=None, ge=1, le=53),
):
    today = date.today()
    if year is None or week is None:
        iso = today.isocalendar()
        year, week = iso.year, iso.week
    monday, sunday = _iso_week_range(year, week)

    stmt = (
        select(Trade)
        .options(selectinload(Trade.instrument), selectinload(Trade.journal))
        .where(Trade.trade_date >= monday, Trade.trade_date <= sunday)
        .order_by(Trade.trade_date, Trade.entry_time)
    )
    trades = [_to_read(t).model_dump() for t in db.scalars(stmt).all()]

    plans = [
        {
            "id": p.id,
            "plan_date": p.plan_date.isoformat(),
            "max_trades": p.max_trades,
            "max_loss": float(p.max_loss) if p.max_loss is not None else None,
            "planned_setups": [
                s.get("setup")
                for s in (p.planned_setups or [])
                if isinstance(s, dict) and s.get("setup")
            ],
        }
        for p in db.scalars(
            select(DailyPlan).where(
                DailyPlan.plan_date >= monday, DailyPlan.plan_date <= sunday
            )
        ).all()
    ]

    summary = compute_summary(trades)
    insights = evaluate(summary, trades, plans)

    # adherence: % of trades linked to a plan, days planned vs traded
    closed = [t for t in trades if not t.get("is_open")]
    linked = sum(1 for t in closed if t.get("plan_id") or t.get("playbook_id"))
    traded_days = {str(t.get("trade_date")) for t in closed}
    planned_days = {p["plan_date"] for p in plans}

    # M4.1 plan-vs-actual: setup-level adherence
    planned_setup_names = {
        name for p in plans for name in p["planned_setups"]
    }
    # playbook fallback: setup names from playbooks linked to trades
    pb_ids = {t.get("playbook_id") for t in closed if t.get("playbook_id")}
    if pb_ids:
        for pb in db.scalars(select(Playbook).where(Playbook.id.in_(pb_ids))).all():
            for s in pb.setup_library or []:
                if isinstance(s, dict) and s.get("setup"):
                    planned_setup_names.add(s["setup"])
    tagged = [t for t in closed if t.get("setup")]
    matched = [t for t in tagged if t.get("setup") in planned_setup_names]
    unplanned = [t for t in closed if not t.get("plan_id") and not t.get("playbook_id")]

    return {
        "week": f"{year}-W{week:02d}",
        "from": monday.isoformat(),
        "to": sunday.isoformat(),
        "summary": summary,
        "insights": insights[:5],  # top 5 by severity
        "adherence": {
            "trades_linked_pct": round(linked / len(closed) * 100, 1) if closed else None,
            "days_planned": len(planned_days),
            "days_traded": len(traded_days),
            "unplanned_trade_days": sorted(traded_days - planned_days),
            "setups_planned": len(planned_setup_names),
            "trades_tagged": len(tagged),
            "setup_match_pct": round(len(matched) / len(tagged) * 100, 1) if tagged else None,
            "unplanned_trades": len(unplanned),
        },
    }
