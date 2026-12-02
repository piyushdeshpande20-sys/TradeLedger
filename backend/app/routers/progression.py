from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Instrument, InstrumentProgression, Trade
from app.schemas import (
    InstrumentProgressionRead,
    ProgressionAcknowledge,
    ProgressionCalculationResult,
)

router = APIRouter(prefix="/progression", tags=["progression"])


def create_default_progression(underlying: str) -> InstrumentProgression:
    """Create a default progression entry for a new underlying."""
    return InstrumentProgression(
        underlying=underlying,
        current_recommended_lots=1,
        current_actual_lots=1,
        trades_at_current_lot=0,
        progression_pnl=Decimal("0"),
        lookback_days=90,
        min_trades_required=15,
    )


@router.get("", response_model=list[InstrumentProgressionRead])
def list_progression(db: Session = Depends(get_db)):
    """List all instrument progression entries."""
    return db.scalars(select(InstrumentProgression).order_by(InstrumentProgression.underlying)).all()


@router.get("/{underlying}", response_model=InstrumentProgressionRead)
def get_progression(underlying: str, db: Session = Depends(get_db)):
    """Get progression for a specific underlying."""
    prog = db.get(InstrumentProgression, underlying)
    if prog is None:
        prog = create_default_progression(underlying)
        db.add(prog)
        db.commit()
        db.refresh(prog)
    return prog


@router.post("/calculate/{underlying}", response_model=ProgressionCalculationResult)
def calculate_progression(underlying: str, db: Session = Depends(get_db)):
    """Calculate progression status for an underlying."""
    prog = db.get(InstrumentProgression, underlying)
    if prog is None:
        prog = create_default_progression(underlying)
        db.add(prog)
        db.commit()
        db.refresh(prog)

    # Calculate lookback date
    lookback_date = date.today() - timedelta(days=prog.lookback_days)

    # Get closed trades within lookback window for this underlying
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

    # Check minimum trades requirement
    if len(current_lot_trades) < prog.min_trades_required:
        return ProgressionCalculationResult(
            action="hold",
            current_lots=prog.current_actual_lots,
            reason="insufficient_trades",
            trades_count=len(current_lot_trades),
        )

    # Calculate average investment per trade
    # Investment = entry_price * qty * lot_size
    investments = [
        float(t.entry_price * t.qty * (t.lot_size or 1)) for t in current_lot_trades
    ]
    avg_investment = sum(investments) / len(investments) if investments else 0

    # Calculate P&L at current lot level
    current_lot_pnl = sum(float(t.net_pnl or 0) for t in current_lot_trades)

    # Update thresholds in progression table
    prog.avg_investment_per_trade = Decimal(str(avg_investment))
    prog.scale_up_threshold = Decimal(str(avg_investment * 0.40))
    prog.scale_down_threshold = Decimal(str(avg_investment * 0.30))
    prog.trades_at_current_lot = len(current_lot_trades)
    prog.progression_pnl = Decimal(str(current_lot_pnl))
    db.commit()

    # Check scale-up condition: profit >= 40% of avg investment
    if current_lot_pnl >= float(prog.scale_up_threshold):
        # Set alert state if not already acknowledged
        if prog.last_alert_type != "scale_up" or prog.alert_acknowledged:
            prog.last_alert_type = "scale_up"
            prog.last_alert_at = datetime.utcnow()
            prog.alert_acknowledged = False
            prog.current_recommended_lots = prog.current_actual_lots + 1
            db.commit()
        return ProgressionCalculationResult(
            action="scale_up",
            current_lots=prog.current_actual_lots,
            recommended_lots=prog.current_actual_lots + 1,
            threshold=float(prog.scale_up_threshold),
            current_pnl=current_lot_pnl,
            trades_count=len(current_lot_trades),
        )

    # Check scale-down condition: loss >= 30% of avg investment
    if current_lot_pnl <= -float(prog.scale_down_threshold):
        # Set alert state if not already acknowledged
        if prog.last_alert_type != "scale_down" or prog.alert_acknowledged:
            prog.last_alert_type = "scale_down"
            prog.last_alert_at = datetime.utcnow()
            prog.alert_acknowledged = False
            prog.current_recommended_lots = max(1, prog.current_actual_lots - 1)
            db.commit()
        return ProgressionCalculationResult(
            action="scale_down",
            current_lots=prog.current_actual_lots,
            recommended_lots=max(1, prog.current_actual_lots - 1),
            threshold=float(prog.scale_down_threshold),
            current_pnl=current_lot_pnl,
            trades_count=len(current_lot_trades),
        )

    # Clear alert if back within thresholds
    if prog.last_alert_type and not prog.alert_acknowledged:
        prog.last_alert_type = None
        prog.last_alert_at = None
        prog.alert_acknowledged = False
        prog.current_recommended_lots = prog.current_actual_lots
        db.commit()

    return ProgressionCalculationResult(
        action="hold",
        current_lots=prog.current_actual_lots,
        current_pnl=current_lot_pnl,
        trades_count=len(current_lot_trades),
    )


@router.post("/acknowledge", status_code=200)
def acknowledge_alert(payload: ProgressionAcknowledge, db: Session = Depends(get_db)):
    """Acknowledge a progression alert and update lot sizes."""
    prog = db.get(InstrumentProgression, payload.underlying)
    if prog is None:
        raise HTTPException(status_code=404, detail="Progression entry not found")

    # Update lot sizes
    prog.current_actual_lots = payload.new_lots
    prog.current_recommended_lots = payload.new_lots

    # Reset progression tracking (account-level P&L remains intact)
    prog.trades_at_current_lot = 0
    prog.progression_pnl = Decimal("0")

    # Clear alert state
    prog.last_alert_type = None
    prog.last_alert_at = None
    prog.alert_acknowledged = False

    # Update playbook lot size for this underlying
    from app.models import Playbook

    playbooks = db.scalars(
        select(Playbook).where(
            Playbook.underlying == payload.underlying,
            Playbook.underlying.isnot(None),
        )
    ).all()

    for pb in playbooks:
        pb.qty_lots = payload.new_lots

    db.commit()
    return {"status": "acknowledged", "new_lots": payload.new_lots}
