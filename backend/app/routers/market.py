import csv
import io
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import MarketContext

router = APIRouter(prefix="/market-context", tags=["market-context"])

# accepted header aliases → canonical field
_HEADER_ALIASES = {
    "date": "trade_date",
    "trade_date": "trade_date",
    "nifty_close": "close_price",
    "close": "close_price",
    "close_price": "close_price",
    "nifty": "close_price",
    "vix_close": "vix_close",
    "vix": "vix_close",
    "india_vix": "vix_close",
}


def parse_market_csv(text: str) -> list[dict[str, Any]]:
    """Parse CSV text into market-context row dicts. Raises ValueError on bad input."""
    reader = csv.DictReader(io.StringIO(text))
    if reader.fieldnames is None:
        raise ValueError("Empty CSV")

    col_map = {}
    for h in reader.fieldnames:
        key = _HEADER_ALIASES.get(h.strip().lower())
        if key:
            col_map[h] = key
    if "trade_date" not in col_map.values():
        raise ValueError("CSV must have a date column (date/trade_date)")
    if "close_price" not in col_map.values() and "vix_close" not in col_map.values():
        raise ValueError("CSV must have a close_price or vix_close column")

    rows = []
    for i, raw in enumerate(reader, start=2):
        row: dict[str, Any] = {"underlying": "NIFTY", "source": "csv_import"}
        for header, canon in col_map.items():
            val = (raw.get(header) or "").strip()
            if not val:
                continue
            if canon == "trade_date":
                try:
                    row["trade_date"] = date.fromisoformat(val[:10])
                except ValueError:
                    raise ValueError(f"Row {i}: bad date '{val}'")
            else:
                try:
                    row[canon] = Decimal(val)
                except InvalidOperation:
                    raise ValueError(f"Row {i}: bad number '{val}' in {header}")
        if "trade_date" not in row:
            continue
        rows.append(row)
    return rows


@router.post("/import")
def import_csv(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="File must be a .csv")
    text = file.file.read().decode("utf-8-sig")
    try:
        rows = parse_market_csv(text)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

    inserted = updated = 0
    for r in rows:
        existing = db.scalar(
            select(MarketContext).where(
                MarketContext.trade_date == r["trade_date"],
                MarketContext.underlying == r["underlying"],
            )
        )
        if existing:
            if "close_price" in r:
                existing.close_price = r["close_price"]
            if "vix_close" in r:
                existing.vix_close = r["vix_close"]
            existing.source = r.get("source", "csv_import")
            updated += 1
        else:
            db.add(
                MarketContext(
                    trade_date=r["trade_date"],
                    underlying=r["underlying"],
                    close_price=r.get("close_price"),
                    vix_close=r.get("vix_close"),
                    source=r.get("source", "csv_import"),
                )
            )
            inserted += 1
    db.commit()
    return {"inserted": inserted, "updated": updated, "total_rows": len(rows)}


@router.get("")
def list_market_context(
    db: Session = Depends(get_db),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    limit: int = Query(default=2000, le=10000),
):
    stmt = select(MarketContext).order_by(MarketContext.trade_date.desc())
    if date_from:
        stmt = stmt.where(MarketContext.trade_date >= date_from)
    if date_to:
        stmt = stmt.where(MarketContext.trade_date <= date_to)
    rows = db.scalars(stmt.limit(limit)).all()
    return [
        {
            "id": r.id,
            "trade_date": r.trade_date.isoformat(),
            "underlying": r.underlying,
            "close_price": float(r.close_price) if r.close_price is not None else None,
            "vix_close": float(r.vix_close) if r.vix_close is not None else None,
            "source": r.source,
        }
        for r in rows
    ]


@router.post("/single", status_code=201)
def create_market_context(
    payload: dict,
    db: Session = Depends(get_db),
):
    """Manual single-day entry: {trade_date, close_price?, vix_close?}"""
    try:
        td = date.fromisoformat(str(payload["trade_date"])[:10])
    except (KeyError, ValueError):
        raise HTTPException(status_code=422, detail="trade_date (YYYY-MM-DD) required")

    def _dec(v):
        if v is None:
            return None
        try:
            return Decimal(str(v))
        except InvalidOperation:
            raise HTTPException(status_code=422, detail=f"bad number: {v}")

    existing = db.scalar(
        select(MarketContext).where(
            MarketContext.trade_date == td, MarketContext.underlying == "NIFTY"
        )
    )
    if existing:
        if "close_price" in payload:
            existing.close_price = _dec(payload["close_price"])
        if "vix_close" in payload:
            existing.vix_close = _dec(payload["vix_close"])
        existing.source = "manual"
        db.commit()
        return {"id": existing.id, "trade_date": td.isoformat(), "updated": True}

    row = MarketContext(
        trade_date=td,
        underlying="NIFTY",
        close_price=_dec(payload.get("close_price")),
        vix_close=_dec(payload.get("vix_close")),
        source="manual",
    )
    db.add(row)
    db.commit()
    return {"id": row.id, "trade_date": td.isoformat(), "updated": False}
