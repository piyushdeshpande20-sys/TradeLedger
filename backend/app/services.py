from datetime import date
from decimal import ROUND_CEILING, ROUND_FLOOR, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.charges import calculate_charges, trade_turnovers
from app.models import Instrument, InstrumentAttribute


def compute_trade_pnl(
    *,
    entry_side: str,
    exit_side: str,
    entry_price: Decimal,
    exit_price: Decimal | None,
    qty_lots: int,
    lot_size: int,
    exchange: str = "NSE",
) -> tuple[Decimal | None, dict | None, Decimal | None]:
    """Return (gross_pnl, charges_dict, net_pnl).

    gross_pnl is None for open trades (no exit yet).
    """
    units = Decimal(qty_lots * lot_size)

    buy_to, sell_to = trade_turnovers(
        entry_price=entry_price,
        exit_price=exit_price,
        qty_lots=qty_lots,
        lot_size=lot_size,
        entry_side=entry_side,
        exit_side=exit_side,
    )

    num_orders = 1 if exit_price is None else 2
    charges = calculate_charges(
        buy_turnover=buy_to,
        sell_turnover=sell_to,
        num_orders=num_orders,
        exchange=exchange,
    )

    if exit_price is None:
        return None, charges.as_dict(), None

    if entry_side == "BUY" and exit_side == "SELL":
        gross = (exit_price - entry_price) * units
    elif entry_side == "SELL" and exit_side == "BUY":
        gross = (entry_price - exit_price) * units
    else:
        # same-side round trip shouldn't happen; treat as 0
        gross = Decimal("0")

    gross = gross.quantize(Decimal("0.01"))
    net = (gross - charges.total).quantize(Decimal("0.01"))
    return gross, charges.as_dict(), net


# ---------- Effective-dated instrument attributes (M4.5) ----------


def effective_lot_size(db: Session, instrument: Instrument, as_of: date) -> int:
    """Lot size in force for `instrument` on `as_of`.

    Falls back to the instrument's current lot_size when no attribute rows
    exist (pre-M4.5 data).
    """
    attr = db.scalar(
        select(InstrumentAttribute)
        .where(
            InstrumentAttribute.instrument_id == instrument.id,
            InstrumentAttribute.attribute == "lot_size",
            InstrumentAttribute.effective_from <= as_of,
        )
        .order_by(InstrumentAttribute.effective_from.desc())
        .limit(1)
    )
    if attr is not None:
        try:
            return int(attr.value)
        except ValueError:
            pass
    return instrument.lot_size


def record_lot_size_change(
    db: Session, instrument: Instrument, new_lot_size: int, effective_from: date
) -> None:
    """Append an effective-dated lot_size attribute row."""
    db.add(
        InstrumentAttribute(
            instrument_id=instrument.id,
            attribute="lot_size",
            value=str(new_lot_size),
            effective_from=effective_from,
        )
    )


# ---------- Planned-risk model (ADR-0009) ----------


def risk_points(entry_price: Decimal, sl_price: Decimal, entry_side: str) -> Decimal:
    """Absolute distance between entry and planned SL, in premium points."""
    return abs(entry_price - sl_price)


def compute_r_multiple(
    *,
    net_pnl: Decimal | None,
    entry_price: Decimal,
    planned_sl_price: Decimal | None,
    qty_lots: int,
    lot_size: int,
    entry_side: str,
) -> Decimal | None:
    """R-multiple = net_pnl / (risk_points * units). None if not computable."""
    if net_pnl is None or planned_sl_price is None:
        return None
    rp = risk_points(entry_price, planned_sl_price, entry_side)
    if rp <= 0:
        return None
    risk_value = rp * Decimal(qty_lots * lot_size)
    if risk_value <= 0:
        return None
    return (net_pnl / risk_value).quantize(Decimal("0.001"))


def derive_planned_rr(
    *,
    entry_price: Decimal,
    planned_sl_price: Decimal,
    planned_target_price: Decimal,
    entry_side: str,
) -> Decimal | None:
    """planned_rr = reward_points / risk_points. None if degenerate."""
    rp = risk_points(entry_price, planned_sl_price, entry_side)
    if rp <= 0:
        return None
    if entry_side == "BUY":
        reward = planned_target_price - entry_price
    else:
        reward = entry_price - planned_target_price
    if reward <= 0:
        return Decimal("0")
    return (reward / rp).quantize(Decimal("0.001"))


def suggest_target(
    *,
    entry_price: Decimal,
    sl_price: Decimal,
    rr: Decimal,
    qty_lots: int,
    lot_size: int,
    entry_side: str = "BUY",
    tick_size: Decimal = Decimal("0.05"),
    exchange: str = "NSE",
    iterations: int = 6,
) -> dict:
    """Charge-adjusted target premium so that NET pnl achieves `rr` × planned risk.

    Fixed-point iteration: charges depend on exit turnover which depends on
    the target price. Converges quickly since charges vary slowly with price.
    Result is rounded UP to the tick so net R:R is never below the request.
    """
    units = Decimal(qty_lots * lot_size)
    rp = risk_points(entry_price, sl_price, entry_side)
    risk_value = rp * units

    # initial guess: naive gross target
    if entry_side == "BUY":
        target = entry_price + rr * rp
    else:
        target = entry_price - rr * rp

    exit_side = "SELL" if entry_side == "BUY" else "BUY"
    charges_total = Decimal("0")

    for _ in range(iterations):
        gross, charges_dict, net = compute_trade_pnl(
            entry_side=entry_side,
            exit_side=exit_side,
            entry_price=entry_price,
            exit_price=target,
            qty_lots=qty_lots,
            lot_size=lot_size,
            exchange=exchange,
        )
        charges_total = Decimal(str(charges_dict["total"]))
        # required gross so that net == rr * risk_value
        required_gross = rr * risk_value + charges_total
        if entry_side == "BUY":
            new_target = entry_price + required_gross / units
        else:
            new_target = entry_price - required_gross / units
        if abs(new_target - target) < Decimal("0.001"):
            target = new_target
            break
        target = new_target

    # round to tick, away from entry (up for BUY target, down for SELL target)
    if entry_side == "BUY":
        ticks = (target / tick_size).to_integral_value(rounding=ROUND_CEILING)
        target = (ticks * tick_size).quantize(Decimal("0.01"))
    else:
        ticks = (target / tick_size).to_integral_value(rounding=ROUND_FLOOR)
        target = (ticks * tick_size).quantize(Decimal("0.01"))

    gross, charges_dict, net = compute_trade_pnl(
        entry_side=entry_side,
        exit_side=exit_side,
        entry_price=entry_price,
        exit_price=target,
        qty_lots=qty_lots,
        lot_size=lot_size,
        exchange=exchange,
    )
    achieved_rr = None
    if net is not None and risk_value > 0:
        achieved_rr = (net / risk_value).quantize(Decimal("0.001"))

    return {
        "suggested_target": float(target),
        "risk_points": float(rp),
        "risk_value": float(risk_value),
        "charges_at_target": charges_dict["total"],
        "expected_net_pnl": float(net) if net is not None else None,
        "achieved_rr": float(achieved_rr) if achieved_rr is not None else None,
    }
