from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import JournalEntry, Trade
from app.schemas import JournalRead, JournalUpsert

router = APIRouter(prefix="/trades/{trade_id}/journal", tags=["journal"])


@router.get("", response_model=JournalRead)
def get_journal(trade_id: int, db: Session = Depends(get_db)):
    entry = db.scalar(
        select(JournalEntry).where(JournalEntry.trade_id == trade_id)
    )
    if entry is None:
        raise HTTPException(status_code=404, detail="No journal entry")
    return entry


@router.put("", response_model=JournalRead)
def upsert_journal(
    trade_id: int, payload: JournalUpsert, db: Session = Depends(get_db)
):
    if db.get(Trade, trade_id) is None:
        raise HTTPException(status_code=404, detail="Trade not found")

    entry = db.scalar(
        select(JournalEntry).where(JournalEntry.trade_id == trade_id)
    )
    if entry is None:
        entry = JournalEntry(trade_id=trade_id)
        db.add(entry)

    entry.emotion = payload.emotion
    entry.confidence = payload.confidence
    entry.lesson = payload.lesson
    db.commit()
    db.refresh(entry)
    return entry
