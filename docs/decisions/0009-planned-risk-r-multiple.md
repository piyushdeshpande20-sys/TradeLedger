# ADR-0009: Planned-Risk R-Multiple Model with Charge-Adjusted Targets

## Status
Accepted (pending implementation)

## Context
Option buyers never hold to zero — every trade has a planned stop-loss premium
(e.g. entry ₹100, SL ₹90 → risk = 10 points). The trader targets a risk:reward
ratio, conventionally 1:3 but variable (1:1, 1:2, 1:4, 1:n all valid). Charges
(brokerage, STT, stamp duty, txn, SEBI, GST) erode the reward silently, so a
naive 1:3 target is actually less after costs.

## Decision
1. **Risk unit = planned stop-loss distance**, not premium paid.
   `risk_points = entry_price − planned_sl_price` (BUY side).
   R-multiple = `net_pnl / (risk_points × lot_size × qty)`.
   Trades without a planned SL get `r_multiple = NULL` (never silently
   fall back to premium-at-risk — that would corrupt expectancy stats).

2. **Planned fields are first-class trade data**: `planned_sl_price`,
   `planned_target_price`, `planned_rr` (optional, derived if absent),
   `exit_reason` (target | stop_loss | time_stop | manual | expiry).

3. **Charge-adjusted target suggestion**: the engine computes the target
   premium needed so that *net* P&L achieves the desired R:R after all
   charges. Because charges depend on exit turnover (which depends on the
   target price), solve by fixed-point iteration (converges in ~3 passes).
   API exposes `GET /trades/suggest-target?entry=&sl=&rr=&qty=&instrument_id=`.

4. **Planned vs actual tracking**: analytics compare planned RR vs realized
   R, and classify exits (did price hit target, SL, or was it a discretionary
   exit?). This feeds the Phase 3 rules engine (e.g. "you exit winners early").

## Refinements (user decisions, 2026-11-30)

1. **SL is mandatory** in the trade form — no trade is saved without it.
   **Target is auto-calculated**, not manually entered: default R:R = 1:3,
   solved charge-adjusted via the suggest-target algorithm. The trader may
   override the R:R (1:1, 1:2, 1:4, 1:n) but never types a raw target price.
   Planned target is stored; actual exit is compared against it
   (missed / met / exceeded → feeds exit-quality analytics).

2. **Time stop = 5 candles on the 5-minute chart = 25 minutes** default
   max hold. Stored per trade as `max_hold_minutes` (default 25, editable).
   `exit_reason = 'time_stop'` when exit occurs at/near the limit.

3. **Partial exits — recommendation: linked trade rows via `trade_group_id`.**
   Each partial exit is its own `trades` row (own exit price/time/qty →
   clean per-fill P&L and charges). Rows in a group share the planned
   SL/target/risk defined on the first fill; `trade_group_id` links them.
   Rejected alternatives: (a) single row with notes — loses per-fill
   charges and R accuracy; (b) separate unrelated trades — breaks
   "one idea, multiple exits" analysis.

## Consequences
- Trade entry form gains SL (required), auto-target display, RR selector,
  exit reason, and optional "add partial exit" flow.
- Schema migration needed (new columns on `trades` + `trade_group_id`).
- Expectancy becomes comparable across strikes/dates because R normalizes by planned risk.
- Charges-adjusted targets make the 1:3 plan honest — the trader sees the
  *net* reward, not the gross one.
