"""Deterministic trade analytics — pure functions over trade dicts.

Each trade dict must provide:
  trade_date (date|str), entry_time, exit_time (time|str|None),
  net_pnl, gross_pnl (float|None), charges (dict|None with 'total'),
  r_multiple, planned_rr, exit_reason, is_open (bool)
"""

from __future__ import annotations

from datetime import date, datetime, time
from typing import Any


def _to_date(v: Any) -> date | None:
    if v is None:
        return None
    if isinstance(v, date) and not isinstance(v, datetime):
        return v
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, str):
        try:
            return date.fromisoformat(v[:10])
        except ValueError:
            return None
    return None


def _to_minutes(t: Any) -> int | None:
    """Parse 'HH:MM' / 'HH:MM:SS' / time object → minutes since midnight."""
    if t is None:
        return None
    if isinstance(t, time):
        return t.hour * 60 + t.minute
    if isinstance(t, str):
        parts = t.split(":")
        try:
            return int(parts[0]) * 60 + int(parts[1])
        except (ValueError, IndexError):
            return None
    return None


def _f(v: Any) -> float | None:
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _closed(trades: list[dict]) -> list[dict]:
    return [t for t in trades if not t.get("is_open") and _f(t.get("net_pnl")) is not None]


def _with_r(trades: list[dict]) -> list[dict]:
    return [t for t in trades if _f(t.get("r_multiple")) is not None]


def _mean(xs: list[float]) -> float | None:
    return sum(xs) / len(xs) if xs else None


def _bucket(entry_min: int) -> str:
    # NSE session 09:15-15:30; buckets aligned to typical intraday phases
    if entry_min < 10 * 60 + 30:  # before 10:30
        return "open_915_1030"
    if entry_min < 13 * 60 + 30:  # 10:30-13:30
        return "mid_1030_1330"
    return "close_1330_1530"  # after 13:30


def compute_summary(trades: list[dict]) -> dict[str, Any]:
    closed = _closed(trades)
    n = len(closed)
    if n == 0:
        return {"trade_count": 0, "note": "no closed trades in range"}

    nets = [_f(t["net_pnl"]) for t in closed]
    grosses = [_f(t.get("gross_pnl")) for t in closed]
    wins = [x for x in nets if x > 0]
    losses = [x for x in nets if x < 0]
    scratches = [x for x in nets if x == 0]

    # --- core stats ---
    total_net = sum(nets)
    total_gross = sum(g for g in grosses if g is not None)
    total_charges = sum(
        (_f((t.get("charges") or {}).get("total")) or 0.0) for t in closed
    )
    win_rate = len(wins) / n
    profit_factor = (
        sum(wins) / abs(sum(losses)) if losses and sum(losses) != 0 else None
    )
    avg_win = _mean(wins)
    avg_loss = _mean(losses)
    payoff = (
        (avg_win / abs(avg_loss))
        if avg_win is not None and avg_loss is not None and avg_loss != 0
        else None
    )

    # --- R-multiple stats (only trades with planned SL) ---
    r_trades = _with_r(closed)
    r_vals = [_f(t["r_multiple"]) for t in r_trades]
    r_wins = [r for r in r_vals if r > 0]
    r_losses = [r for r in r_vals if r < 0]
    expectancy_r = _mean(r_vals)
    r_win_rate = (len(r_wins) / len(r_vals)) if r_vals else None
    r_profit_factor = (
        sum(r_wins) / abs(sum(r_losses))
        if r_losses and sum(r_losses) != 0
        else None
    )

    # planned vs realized
    planned_rrs = [_f(t.get("planned_rr")) for t in closed if _f(t.get("planned_rr")) is not None]
    realized_rs = [_f(t.get("r_multiple")) for t in closed if _f(t.get("r_multiple")) is not None]

    # --- drawdown on cumulative net pnl (chronological) ---
    ordered = sorted(
        closed,
        key=lambda t: (_to_date(t.get("trade_date")) or date.min, _to_minutes(t.get("entry_time")) or 0),
    )
    cum = 0.0
    peak = 0.0
    max_dd = 0.0
    for t in ordered:
        cum += _f(t["net_pnl"]) or 0.0
        peak = max(peak, cum)
        max_dd = min(max_dd, cum - peak)

    # --- loss streak ---
    streak = max_streak = 0
    for t in ordered:
        if (_f(t["net_pnl"]) or 0) < 0:
            streak += 1
            max_streak = max(max_streak, streak)
        else:
            streak = 0

    # --- time-of-day buckets ---
    buckets: dict[str, dict[str, Any]] = {}
    for t in closed:
        m = _to_minutes(t.get("entry_time"))
        if m is None:
            continue
        b = _bucket(m)
        d = buckets.setdefault(b, {"trades": 0, "net_pnl": 0.0, "wins": 0})
        d["trades"] += 1
        d["net_pnl"] += _f(t["net_pnl"]) or 0.0
        if (_f(t["net_pnl"]) or 0) > 0:
            d["wins"] += 1
    for d in buckets.values():
        d["win_rate"] = (
            round(d["wins"] / d["trades"] * 100, 2) if d["trades"] else None
        )
        d.pop("wins", None)

    # --- hold time vs max_hold_minutes ---
    holds = []
    over_hold = 0
    timed_out = 0
    for t in closed:
        em = _to_minutes(t.get("entry_time"))
        xm = _to_minutes(t.get("exit_time"))
        if em is None or xm is None:
            continue
        # handle overnight wrap (shouldn't happen intraday, but be safe)
        diff = xm - em if xm >= em else xm + 24 * 60 - em
        holds.append(diff)
        mh = t.get("max_hold_minutes")
        if mh and diff > int(mh):
            over_hold += 1
        if t.get("exit_reason") == "time_stop":
            timed_out += 1

    # --- exit reason distribution ---
    exit_reasons: dict[str, int] = {}
    for t in closed:
        r = t.get("exit_reason") or "unknown"
        exit_reasons[r] = exit_reasons.get(r, 0) + 1

    # --- charges drag ---
    charges_pct_of_gross_profit = (
        total_charges / sum(wins) if wins and sum(wins) else None
    )

    # --- option-buyer specifics (M2.2) ---
    # per-instrument breakdown
    by_instrument: dict[str, dict[str, Any]] = {}
    # expiry-day vs non-expiry-day split (theta decay hits hardest on expiry)
    expiry_stats = {"expiry_day": {"trades": 0, "net_pnl": 0.0, "wins": 0},
                    "non_expiry": {"trades": 0, "net_pnl": 0.0, "wins": 0}}
    premiums = []

    for t in closed:
        inst = t.get("instrument") or {}
        label = " ".join(
            str(x)
            for x in (inst.get("underlying"), inst.get("strike"), inst.get("option_type"))
            if x
        ) or f"inst#{t.get('instrument_id')}"
        d = by_instrument.setdefault(label, {"trades": 0, "net_pnl": 0.0, "wins": 0})
        net = _f(t["net_pnl"]) or 0.0
        d["trades"] += 1
        d["net_pnl"] += net
        if net > 0:
            d["wins"] += 1

        td = _to_date(t.get("trade_date"))
        exp = inst.get("expiry_date")
        exp_d = _to_date(exp) if exp else None
        bucket = "expiry_day" if (td and exp_d and td == exp_d) else "non_expiry"
        e = expiry_stats[bucket]
        e["trades"] += 1
        e["net_pnl"] += net
        if net > 0:
            e["wins"] += 1

        ep = _f(t.get("entry_price"))
        if ep is not None:
            premiums.append(ep)

    for d in by_instrument.values():
        d["win_rate"] = round(d["wins"] / d["trades"] * 100, 2) if d["trades"] else None
        d["net_pnl"] = round(d["net_pnl"], 2)
        d.pop("wins", None)
    for e in expiry_stats.values():
        e["win_rate"] = round(e["wins"] / e["trades"] * 100, 2) if e["trades"] else None
        e["net_pnl"] = round(e["net_pnl"], 2)
        e.pop("wins", None)

    # --- journal / emotion analytics ---
    journaled = [t for t in closed if t.get("journal")]
    j_wins = [t for t in journaled if (_f(t["net_pnl"]) or 0) > 0]
    j_losses = [t for t in journaled if (_f(t["net_pnl"]) or 0) < 0]

    def _avg(field: str, subset: list[dict]) -> float | None:
        vals = []
        for t in subset:
            j = t.get("journal") or {}
            v = j.get(field)
            if v is not None:
                vals.append(float(v))
        return round(sum(vals) / len(vals), 2) if vals else None

    # --- theta drag estimate (heuristic) ---
    # Assumes premium decays roughly linearly to zero at expiry:
    # theta/day ≈ entry_price / days_to_expiry. Estimate only — real theta
    # is nonlinear and depends on moneyness/IV.
    theta_drag = 0.0
    theta_trades = 0
    for t in closed:
        inst = t.get("instrument") or {}
        exp = inst.get("expiry_date")
        entry = _f(t.get("entry_price"))
        qty = _f(t.get("qty"))
        lot = _f(inst.get("lot_size")) or 1
        if not exp or entry is None or qty is None:
            continue
        try:
            exp_d = date.fromisoformat(str(exp)[:10])
            td = date.fromisoformat(str(t.get("trade_date"))[:10])
        except ValueError:
            continue
        dte = (exp_d - td).days
        if dte <= 0:
            continue
        hold_days = None
        et, xt = t.get("entry_time"), t.get("exit_time")
        if et and xt:
            try:
                et_dt = datetime.fromisoformat(str(et).replace("Z", "+00:00"))
                xt_dt = datetime.fromisoformat(str(xt).replace("Z", "+00:00"))
                hold_days = max((xt_dt - et_dt).total_seconds() / 86400, 0)
            except ValueError:
                pass
        if hold_days is None:
            continue
        theta_per_day = entry / dte
        theta_drag += theta_per_day * hold_days * qty * lot
        theta_trades += 1

    journal_stats = {
        "coverage_pct": round(len(journaled) / n * 100, 1) if n else None,
        "journaled_trades": len(journaled),
        "avg_emotion_wins": _avg("emotion", j_wins),
        "avg_emotion_losses": _avg("emotion", j_losses),
        "avg_confidence_wins": _avg("confidence", j_wins),
        "avg_confidence_losses": _avg("confidence", j_losses),
        "lessons_count": sum(
            1 for t in journaled if (t.get("journal") or {}).get("lesson")
        ),
    }

    return {
        "trade_count": n,
        "open_trades": len(trades) - n,
        "total_net_pnl": round(total_net, 2),
        "total_gross_pnl": round(total_gross, 2),
        "total_charges": round(total_charges, 2),
        "charges_pct_of_gross_profit": (
            round(charges_pct_of_gross_profit * 100, 2)
            if charges_pct_of_gross_profit is not None
            else None
        ),
        "win_rate": round(win_rate * 100, 2),
        "profit_factor": round(profit_factor, 3) if profit_factor is not None else None,
        "avg_win": round(avg_win, 2) if avg_win is not None else None,
        "avg_loss": round(avg_loss, 2) if avg_loss is not None else None,
        "payoff_ratio": round(payoff, 3) if payoff is not None else None,
        "expectancy_r": round(expectancy_r, 3) if expectancy_r is not None else None,
        "r_trade_count": len(r_trades),
        "r_win_rate": round(r_win_rate * 100, 2) if r_win_rate is not None else None,
        "r_profit_factor": (
            round(r_profit_factor, 3) if r_profit_factor is not None else None
        ),
        "avg_planned_rr": _mean(planned_rrs),
        "avg_realized_r": _mean(realized_rs),
        "max_drawdown": round(max_dd, 2),
        "max_loss_streak": max_streak,
        "scratch_trades": len(scratches),
        "time_buckets": buckets,
        "avg_hold_minutes": round(_mean(holds), 1) if holds else None,
        "trades_over_max_hold": over_hold,
        "time_stop_exits": timed_out,
        "exit_reasons": exit_reasons,
        "by_instrument": by_instrument,
        "expiry_split": expiry_stats,
        "avg_entry_premium": round(_mean(premiums), 2) if premiums else None,
        "theta_drag_estimate": round(theta_drag, 2) if theta_trades else None,
        "theta_trades": theta_trades,
        "journal": journal_stats,
    }
