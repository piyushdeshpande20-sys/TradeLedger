from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import DailyPlan, Playbook, Trade
from app.routers.playbooks import playbook_snapshot
from app.schemas import PlanCreate, PlanRead, PlanUpdate

router = APIRouter(prefix="/plans", tags=["plans"])


@router.get("", response_model=list[PlanRead])
def list_plans(
    db: Session = Depends(get_db),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
):
    stmt = select(DailyPlan).order_by(DailyPlan.plan_date.desc())
    if date_from:
        stmt = stmt.where(DailyPlan.plan_date >= date_from)
    if date_to:
        stmt = stmt.where(DailyPlan.plan_date <= date_to)
    return db.scalars(stmt).all()


@router.get("/by-date/{plan_date}", response_model=PlanRead)
def get_plan_by_date(plan_date: date, db: Session = Depends(get_db)):
    plan = db.scalar(select(DailyPlan).where(DailyPlan.plan_date == plan_date))
    if plan is None:
        raise HTTPException(status_code=404, detail="No plan for this date")
    return plan


@router.post("", response_model=PlanRead, status_code=201)
def create_plan(payload: PlanCreate, db: Session = Depends(get_db)):
    existing = db.scalar(
        select(DailyPlan).where(DailyPlan.plan_date == payload.plan_date)
    )
    if existing:
        raise HTTPException(status_code=409, detail="Plan already exists for this date")

    playbook = None
    if payload.playbook_id is not None:
        playbook = db.get(Playbook, payload.playbook_id)
        if playbook is None:
            raise HTTPException(status_code=404, detail="Playbook not found")

    max_loss = payload.max_loss
    max_trades = payload.max_trades
    qty_lots = payload.qty_lots
    planned_setups = payload.planned_setups
    if playbook is not None:
        if max_loss is None:
            max_loss = playbook.max_daily_loss
        if max_trades is None:
            max_trades = playbook.max_trades_default
        if qty_lots is None:
            qty_lots = playbook.qty_lots
        if planned_setups is None:
            planned_setups = playbook.setup_library

    plan = DailyPlan(
        plan_date=payload.plan_date,
        playbook_id=payload.playbook_id,
        rules_snapshot=playbook_snapshot(playbook) if playbook else None,
        bias=payload.bias,
        key_levels=payload.key_levels,
        event_risk=payload.event_risk,
        max_loss=max_loss,
        max_trades=max_trades,
        qty_lots=qty_lots,
        planned_setups=planned_setups,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


@router.patch("/{plan_id}", response_model=PlanRead)
def update_plan(plan_id: int, payload: PlanUpdate, db: Session = Depends(get_db)):
    plan = db.get(DailyPlan, plan_id)
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan not found")

    data = payload.model_dump(exclude_unset=True)
    if "playbook_id" in data:
        playbook_id = data["playbook_id"]
        if playbook_id is None:
            plan.playbook_id = None
            plan.rules_snapshot = None
        else:
            playbook = db.get(Playbook, playbook_id)
            if playbook is None:
                raise HTTPException(status_code=404, detail="Playbook not found")
            plan.playbook_id = playbook_id
            plan.rules_snapshot = playbook_snapshot(playbook)

    for field in (
        "bias",
        "key_levels",
        "event_risk",
        "max_loss",
        "max_trades",
        "qty_lots",
        "planned_setups",
    ):
        if field in data:
            setattr(plan, field, data[field])

    db.commit()
    db.refresh(plan)
    return plan


@router.delete("/{plan_id}", status_code=204)
def delete_plan(plan_id: int, db: Session = Depends(get_db)):
    plan = db.get(DailyPlan, plan_id)
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan not found")
    trade_count = db.scalar(
        select(func.count(Trade.id)).where(Trade.plan_id == plan_id)
    ) or 0
    if trade_count:
        raise HTTPException(
            status_code=409,
            detail=f"Plan has {trade_count} linked trade(s); delete or relink them first",
        )
    db.delete(plan)
    db.commit()
