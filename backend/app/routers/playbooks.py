from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import DailyPlan, Playbook
from app.schemas import PlaybookCreate, PlaybookRead, PlaybookUpdate

router = APIRouter(prefix="/playbooks", tags=["playbooks"])


def playbook_snapshot(playbook: Playbook) -> dict:
    return {
        "playbook_id": playbook.id,
        "playbook_name": playbook.name,
        "underlying": playbook.underlying,
        "qty_lots": playbook.qty_lots,
        "risk_per_trade": float(playbook.risk_per_trade)
        if playbook.risk_per_trade is not None
        else None,
        "max_daily_loss": float(playbook.max_daily_loss)
        if playbook.max_daily_loss is not None
        else None,
        "max_trades_default": playbook.max_trades_default,
        "position_sizing_method": playbook.position_sizing_method,
        "square_off_time": playbook.square_off_time.isoformat()
        if playbook.square_off_time
        else None,
        "no_trade_windows": playbook.no_trade_windows,
        "setup_library": playbook.setup_library,
        "pre_trade_checklist": playbook.pre_trade_checklist,
        "liquidity_filters": playbook.liquidity_filters,
    }


def _clear_other_defaults(db: Session, exclude_id: int | None = None) -> None:
    stmt = update(Playbook).where(Playbook.is_default.is_(True)).values(is_default=False)
    if exclude_id is not None:
        stmt = stmt.where(Playbook.id != exclude_id)
    db.execute(stmt)


@router.get("", response_model=list[PlaybookRead])
def list_playbooks(db: Session = Depends(get_db)):
    return db.scalars(
        select(Playbook).order_by(Playbook.is_default.desc(), Playbook.name)
    ).all()


@router.post("", response_model=PlaybookRead, status_code=201)
def create_playbook(payload: PlaybookCreate, db: Session = Depends(get_db)):
    if payload.is_default:
        _clear_other_defaults(db)
    playbook = Playbook(**payload.model_dump())
    db.add(playbook)
    db.commit()
    db.refresh(playbook)
    return playbook


@router.patch("/{playbook_id}", response_model=PlaybookRead)
def update_playbook(
    playbook_id: int, payload: PlaybookUpdate, db: Session = Depends(get_db)
):
    playbook = db.get(Playbook, playbook_id)
    if playbook is None:
        raise HTTPException(status_code=404, detail="Playbook not found")

    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default"):
        _clear_other_defaults(db, exclude_id=playbook_id)
    for field, value in data.items():
        setattr(playbook, field, value)

    db.commit()
    db.refresh(playbook)
    return playbook


@router.delete("/{playbook_id}", status_code=204)
def delete_playbook(playbook_id: int, db: Session = Depends(get_db)):
    playbook = db.get(Playbook, playbook_id)
    if playbook is None:
        raise HTTPException(status_code=404, detail="Playbook not found")
    from app.models import Trade
    trade_count = db.scalar(
        select(func.count(Trade.id)).where(Trade.playbook_id == playbook_id)
    ) or 0
    if trade_count:
        raise HTTPException(
            status_code=409,
            detail=f"Playbook is linked to {trade_count} trade(s); unlink them first",
        )
    plan_count = db.scalar(
        select(func.count(DailyPlan.id)).where(DailyPlan.playbook_id == playbook_id)
    ) or 0
    if plan_count:
        raise HTTPException(
            status_code=409,
            detail=f"Playbook is used by {plan_count} plan(s); unlink or delete those plans first",
        )
    db.delete(playbook)
    db.commit()
