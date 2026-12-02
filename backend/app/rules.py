"""Deterministic insight rules engine (ADR-0004: rules before LLM).

Each rule inspects the analytics summary (+ raw trades/plans where needed)
and emits zero or more insights. Rules are pure functions — no DB access.

Insight shape:
    {id, severity: info|warning|critical, category, title, detail, evidence}
"""

from __future__ import annotations

from collections import Counter
from typing import Any

MIN_TRADES = 5  # minimum sample before rules fire


def _f(v) -> float | None:
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _insight(id_: str, severity: str, category: str, title: str, detail: str, evidence: dict) -> dict:
    return {
        "id": id_,
        "severity": severity,
        "category": category,
        "title": title,
        "detail": detail,
        "evidence": evidence,
    }


def evaluate(summary: dict, trades: list[dict], plans: list[dict]) -> list[dict]:
    insights: list[dict] = []
    n = summary.get("trade_count", 0)
    if n == 0:
        return insights

    # --- 1. Negative expectancy ---
    er = summary.get("expectancy_r")
    if er is not None and summary.get("r_trade_count", 0) >= MIN_TRADES and er < 0:
        insights.append(_insight(
            "negative_expectancy", "critical", "risk",
            "Negative expectancy in R",
            f"Your average trade loses {abs(er)}R. At this expectancy, no win rate saves you — fix the edge or stop.",
            {"expectancy_r": er, "r_trades": summary["r_trade_count"]},
        ))
    elif er is not None and er > 0 and er < 0.2 and summary.get("r_trade_count", 0) >= MIN_TRADES:
        insights.append(_insight(
            "thin_expectancy", "warning", "risk",
            "Thin positive expectancy",
            f"Expectancy is only +{er}R — one bad streak wipes weeks of gains. Verify your edge is real.",
            {"expectancy_r": er},
        ))

    # --- 2. Exiting winners early ---
    planned = summary.get("avg_planned_rr")
    realized = summary.get("avg_realized_r")
    if (
        planned and realized is not None
        and summary.get("r_trade_count", 0) >= MIN_TRADES
        and realized < planned * 0.5
    ):
        insights.append(_insight(
            "early_exit", "warning", "execution",
            "You exit winners far below plan",
            f"Planned R:R averages {planned}:1 but realized is {realized}R — you are cutting winners early or targets are unrealistic.",
            {"avg_planned_rr": planned, "avg_realized_r": realized},
        ))

    # --- 3. Time-of-day weakness ---
    overall_wr = summary.get("win_rate")
    buckets = summary.get("time_buckets") or {}
    for bname, b in buckets.items():
        if b["trades"] >= MIN_TRADES and overall_wr and b.get("win_rate") is not None:
            if b["win_rate"] < overall_wr * 0.6:
                insights.append(_insight(
                    "weak_time_bucket", "warning", "timing",
                    f"Weak performance in {bname.replace('_', ' ')}",
                    f"Win rate {b['win_rate']}% vs overall {overall_wr}% in that window — consider sitting out.",
                    {"bucket": bname, "bucket_win_rate": b["win_rate"], "overall_win_rate": overall_wr},
                ))

    # --- 4. Loss streaks ---
    streak = summary.get("max_loss_streak", 0)
    if streak >= 4:
        insights.append(_insight(
            "loss_streak", "critical", "psychology",
            f"{streak} consecutive losses at worst",
            "Long losing streaks destroy discipline. Check if size increased after losses (revenge trading).",
            {"max_loss_streak": streak},
        ))
    elif streak == 3:
        insights.append(_insight(
            "loss_streak", "warning", "psychology",
            "3+ consecutive losses occurred",
            "Monitor whether trade size or frequency increased during the streak.",
            {"max_loss_streak": streak},
        ))

    # --- 5. Charges drag ---
    chg = summary.get("charges_pct_of_gross_profit")
    if chg is not None and chg > 15 and summary.get("trade_count", 0) >= MIN_TRADES:
        insights.append(_insight(
            "charges_drag", "warning", "costs",
            f"Charges eat {chg}% of gross profit",
            "High turnover or small targets amplify cost drag. Wider targets or fewer trades improve net edge.",
            {"charges_pct_of_gross_profit": chg, "total_charges": summary.get("total_charges")},
        ))

    # --- 6. Ignoring time stop ---
    over = summary.get("trades_over_max_hold", 0)
    if n >= MIN_TRADES and over / n > 0.4:
        insights.append(_insight(
            "time_stop_ignored", "warning", "discipline",
            "Most trades exceed max hold time",
            f"{over}/{n} trades ran past max_hold_minutes — theta decay accelerates; your time-stop rule isn't being followed.",
            {"over_max_hold": over, "total": n},
        ))

    # --- 7. Expiry-day underperformance ---
    es = summary.get("expiry_split") or {}
    ed, ne = es.get("expiry_day") or {}, es.get("non_expiry") or {}
    if (
        ed.get("trades", 0) >= 3 and ne.get("trades", 0) >= MIN_TRADES
        and ed.get("win_rate") is not None and ne.get("win_rate") is not None
        and ed["win_rate"] < ne["win_rate"] * 0.6
    ):
        insights.append(_insight(
            "expiry_day_weak", "info", "strategy",
            "Expiry-day trades underperform",
            f"Win rate {ed['win_rate']}% on expiry vs {ne['win_rate']}% otherwise — consider avoiding expiry-day buying.",
            {"expiry_win_rate": ed["win_rate"], "non_expiry_win_rate": ne["win_rate"]},
        ))

    # --- 8. Plan adherence ---
    plan_by_id = {p["id"]: p for p in plans}
    linked = [t for t in trades if t.get("plan_id")]
    if n >= MIN_TRADES and len(linked) / n < 0.5:
        insights.append(_insight(
            "no_plan", "warning", "discipline",
            "Most trades have no daily plan",
            f"Only {len(linked)}/{n} trades linked to a plan — trading without pre-defined risk is the #1 retail killer.",
            {"linked": len(linked), "total": n},
        ))

    # trades exceeding plan max_trades on a day
    day_counts: Counter = Counter()
    day_plan: dict = {}
    for t in trades:
        if t.get("is_open"):
            continue
        d = str(t.get("trade_date"))
        day_counts[d] += 1
        if t.get("plan_id"):
            day_plan[d] = t["plan_id"]
    breaches = []
    for d, cnt in day_counts.items():
        pid = day_plan.get(d)
        if pid and pid in plan_by_id:
            mt = plan_by_id[pid].get("max_trades")
            if mt and cnt > mt:
                breaches.append({"date": d, "trades": cnt, "max": mt})
    if breaches:
        insights.append(_insight(
            "plan_breach", "warning", "discipline",
            f"Exceeded planned trade count on {len(breaches)} day(s)",
            "Overtrading beyond plan is a classic edge-destroyer. The plan exists to be followed.",
            {"breaches": breaches[:5]},
        ))

    # --- 9. Low win rate with poor payoff ---
    wr = summary.get("win_rate")
    pr = summary.get("payoff_ratio")
    if wr is not None and pr is not None and n >= MIN_TRADES:
        if wr < 40 and pr < 1.5:
            insights.append(_insight(
                "negative_math", "critical", "edge",
                "Win rate × payoff can't sustain profitability",
                f"{wr}% win rate with {pr}:1 payoff needs >{round(100/(1+pr),0)}% wins just to break even before charges.",
                {"win_rate": wr, "payoff_ratio": pr},
            ))

    # --- 10. Emotion on losers ---
    js = summary.get("journal") or {}
    if (
        js.get("journaled_trades", 0) >= MIN_TRADES
        and js.get("avg_emotion_losses") is not None
        and js.get("avg_emotion_wins") is not None
        and js["avg_emotion_losses"] >= 4
        and js["avg_emotion_wins"] <= 3
    ):
        insights.append(_insight(
            "emotion_on_losses", "warning", "psychology",
            "You feel most confident before losers",
            f"Avg emotion {js['avg_emotion_losses']}/5 on losing trades vs {js['avg_emotion_wins']}/5 on winners — emotional entries precede losses.",
            {"emotion_losses": js["avg_emotion_losses"], "emotion_wins": js["avg_emotion_wins"]},
        ))

    # --- 11. Confidence miscalibration ---
    if (
        js.get("journaled_trades", 0) >= MIN_TRADES
        and js.get("avg_confidence_losses") is not None
        and js.get("avg_confidence_wins") is not None
        and js["avg_confidence_losses"] > js["avg_confidence_wins"] + 0.5
    ):
        insights.append(_insight(
            "confidence_miscalibrated", "info", "psychology",
            "Confidence is higher on losers than winners",
            "Your self-rated confidence doesn't predict outcomes — review what drives it.",
            {"conf_losses": js["avg_confidence_losses"], "conf_wins": js["avg_confidence_wins"]},
        ))

    # --- 12. Plan max-loss breach ---
    plan_loss = {p["id"]: p.get("max_loss") for p in plans if p.get("max_loss")}
    if plan_loss:
        day_pnl: dict[int, float] = {}
        for t in trades:
            if t.get("is_open") or not t.get("plan_id"):
                continue
            pid = t["plan_id"]
            if pid in plan_loss:
                day_pnl[pid] = day_pnl.get(pid, 0.0) + (_f(t.get("net_pnl")) or 0.0)
        breaches = [
            {"plan_id": pid, "net_pnl": round(pnl, 2), "max_loss": plan_loss[pid]}
            for pid, pnl in day_pnl.items()
            if pnl < -plan_loss[pid]
        ]
        if breaches:
            insights.append(_insight(
                "plan_loss_breach", "critical", "discipline",
                f"Daily max-loss breached on {len(breaches)} plan(s)",
                "Losing more than planned in a day is the fastest way to blow an account. Stop after max loss, always.",
                {"breaches": breaches[:5]},
            ))

    # --- 13. Revenge trading ---
    # Trades taken shortly after a losing trade (same day) vs after a win.
    by_day: dict[str, list[dict]] = {}
    for t in trades:
        if t.get("is_open"):
            continue
        by_day.setdefault(str(t.get("trade_date")), []).append(t)
    after_loss, after_win = [], []
    for day_trades in by_day.values():
        day_trades.sort(key=lambda t: str(t.get("entry_time") or ""))
        for prev, cur in zip(day_trades, day_trades[1:]):
            prev_pnl = _f(prev.get("net_pnl"))
            cur_pnl = _f(cur.get("net_pnl"))
            if prev_pnl is None or cur_pnl is None:
                continue
            (after_loss if prev_pnl < 0 else after_win).append(cur_pnl)
    if len(after_loss) >= 3:
        loss_wr = sum(1 for p in after_loss if p > 0) / len(after_loss) * 100
        if loss_wr < 40:
            insights.append(_insight(
                "revenge_trading", "warning", "psychology",
                "Trades after losses underperform",
                f"Win rate {round(loss_wr)}% on trades taken right after a loser (n={len(after_loss)}) — classic revenge-trading signature.",
                {"after_loss_trades": len(after_loss), "after_loss_win_rate": round(loss_wr, 1)},
            ))

    # severity ordering: critical → warning → info
    order = {"critical": 0, "warning": 1, "info": 2}
    insights.sort(key=lambda i: order[i["severity"]])
    return insights
