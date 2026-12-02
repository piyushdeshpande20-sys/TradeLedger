# TradeLedger — Build Roadmap

Stack: **React (Vite + TS) · FastAPI · SQLite · pandas · pytest**
Architecture: local-first; backend is source of truth; analytics run server-side.

Legend: `→` dependency · `‖` can run in parallel

---

## Phase 0 — Foundation (Week 0–1)

### M0.1 Project Scaffold
- Monorepo: `backend/` (FastAPI, SQLAlchemy 2.0, Alembic, pytest) +
  `frontend/` (Vite + React + TS, TanStack Query, Tailwind + shadcn/ui)
- SQLite at `~/.tradeledger/tradedb.db`
- Vite proxy `/api` → `localhost:8000`; `.env.example`, `.gitignore`
- **Deps**: none · **Blockers**: none

### M0.2 Core Schema
- Tables: `instruments`, `trades`, `daily_plans`, `journal_entries`,
  `market_context`
- One row per round-trip trade (no multi-leg spreads in v1)
- Alembic migration + instrument seed data
- **Deps**: M0.1 · **Blockers**: schema is painful to change after data
  exists — review before M1

---

## Phase 1 — Data Capture (Week 1–3)

### M1.1 Trade Entry API
- `POST/GET/PATCH/DELETE /trades`, `GET /instruments` (autocomplete)
- Server-side charge calculation; validation; duplicate-trade guard
- **Deps**: M0.2 · **Blockers**: none

### M1.2 Charges Engine ‖
- Pure module `charges.py` + golden-value pytest suite
- NSE F&O: brokerage, STT 0.1% sell, txn, SEBI, GST 18%, stamp 0.003% buy
- **Deps**: M0.2 · **Blockers**: M2 analytics blocked until correct

### M1.3 Trade Entry UI
- Keyboard-first form (<60s/trade), trade list, filters, net P&L column
- **Deps**: M1.1 · **Blockers**: none

### M1.4 Daily Plan Entry
- Pre-market plan: max_loss, max_trades, planned setups; `plan_id` link;
  unplanned-trade flag
- **Deps**: M1.1, M1.3 · **Blockers**: none

### M1.5 Instrument & Plan Management — DONE
- Instruments page: search, create, edit, deactivate/archive; hard-delete only
  unused contracts; duplicate natural-key protection
- Plans: delete unused plans; block deletion when trades are linked
- Log-a-trade flow: inline "Create plan" when no plan exists for the selected
  date; clear stale plan selection when the trade date changes
- **Deps**: M1.1, M1.3, M1.4 · **Blockers**: none

### M1.6 Playbook-Driven Daily Planning — DONE
- Reusable playbook/ruleset for recurring trader rules: risk defaults, sizing
  method, square-off time, no-trade windows, setup library, pre-trade checklist
- Daily plan becomes a thin override layer: bias, key levels, selected setups,
  event-risk flag, and optional max-loss/max-trades overrides
- `DailyPlan.rules_snapshot` freezes the playbook rules used that day so
  historical plans remain accurate after playbook edits
- Plans UI: "Start today" creates a plan from the default playbook with minimal
  daily input; playbook editor for recurring rules
- Trade form: show plan-derived checklist and block hard rule breaches
- **Deps**: M1.4, M1.5 · **Blockers**: none

### M1.7 Plan & Playbook UX Polish — DONE
- Group the daily plan form into scannable sections (context / risk & setups /
  review) to reduce cognitive load
- Show effective rules summary and distinguish playbook-inherited values from
  same-day overrides
- Replace raw JSON editing for no-trade windows and liquidity filters with
  structured inputs plus an advanced JSON escape hatch
- Make the trade-form checklist actionable: clear auto-pass/auto-fail/manual
  states and require manual confirms before saving
- Add daily speed actions: prev/next day, copy previous plan, and richer plan
  table badges for bias/event risk
- **Deps**: M1.6 · **Blockers**: none

**Exit**: full trading day (plan + trades) logged in <3 min; net P&L correct.

---

## Phase 2 — Analytics (Week 3–5)

### M2.1 Core Metrics — DONE
- Expectancy in R (risk = premium paid), win rate, profit factor,
  drawdown, loss streaks, time-of-day buckets, hold-time vs P&L
- **Deps**: M1.2 · **Blockers**: R definition must be documented

### M2.2 Option-Buyer Analytics — DONE
- Theta cost estimate, expiry-day split, strike-distance, charges % of P&L
- **Deps**: M2.1 · **Blockers**: needs underlying price (M2.3)

### M2.3 Market Context Data — PARTIAL (CSV import + manual entry done; VIX-bucket segmentation pending)
- Historical Nifty + India VIX daily CSVs → `market_context` table
- VIX-bucket segmentation; intraday price deferred (daily close proxy)
- **Deps**: M0.2 · **Blockers**: NSE archive ETL, 1–2 days budget

### M2.4 Analytics API — DONE
- `GET /analytics/summary?from&to` — all metrics as JSON
- **Deps**: M2.1, M2.2 · **Blockers**: none

---

## Phase 3 — Insight Engine (Week 5–7)

### M3.1 Rules Framework — DONE
- `Insight` dataclass (severity, evidence_trades, metric, threshold,
  confidence); suppress n < 30
- **Deps**: M2.4 · **Blockers**: none

### M3.2 First 5 Rules — DONE (13 rules implemented)
1. Theta bleed (hold time × decay vs profitable cohort)
2. Charges drag (>15% of gross P&L)
3. Time-of-day leak (negative-expectancy bucket, n ≥ 10)
4. Plan deviation (% trades without plan)
5. Revenge-trade detector (P&L after loss vs after win)
- **Deps**: M3.1, M2.x · **Blockers**: thresholds need real-data tuning

### M3.3 Insights UI — DONE
- Ranked panel, severity sort, evidence-trade drill-down, weekly digest
- **Deps**: M3.2, M1.3 · **Blockers**: none

### M3.4 Live Trade Assistant (P0) — DONE
- Open-positions strip on Trades page: manual LTP input per open trade
  (persisted, ±1pt steppers), unrealized P&L, points-to-SL / points-to-target,
  R-progress bar + MFE, time-stop countdown with amber warning before breach
- **Deps**: M1.3 · **Blockers**: none (manual price input; broker feed deferred)

### M3.5 Execution Copilot (P1)
- ~~Trailing-SL prompts~~ **DONE** — ephemeral live guide on open-position
  cards (never persisted): pre-target 1R-step rungs (curR [1,2)→BE,
  [2,3)→+1R …); post-target 4-tick ratchet — SL steps every 4 pts of LTP
  travel past `planned_target_price` with 1R buffer, direction-aware
- ~~Pre-trade risk gate vs daily plan~~ **DONE** — TradeForm blocks submit
  when plan max_trades reached or risk + day loss exceeds max_loss
- ~~Grouped-trade rollup~~ **DONE** — summary strip + click-to-filter chips
  (collapsible per-row variant deferred)
- **Deps**: M3.4, M1.4 · **Blockers**: none

### M3.6 Entry Intelligence (P2)
- Setup templates with hotkeys, entry-quality score, context-aware defaults
  from plan + last trade, in-trade decision notes
- **Deps**: M3.5, M4.1 · **Blockers**: none

### M3.7 Decision Metadata & Execution Quality — DONE
- Entry: conviction score (1–5) captured pre-trade for calibration analytics
- Ledger: R-progress bar + MFE on open trades, charges-as-%-of-gross column,
  hold-time vs max-hold variance, partial-exit group P&L rollup,
  intended-vs-actual exit price (slippage) field
- **Deps**: M3.4 · **Blockers**: none

---

## Phase 4 — Behavior Loop (Week 7–9)

### M4.1 Plan-vs-Actual Diff — DONE
- `trades.setup` tag (matches `planned_setups[].setup`); TradeForm offers
  setup dropdown from the linked plan; partial-exit siblings inherit the tag
- Weekly report adherence: setups_planned, trades_tagged, setup_match_pct,
  unplanned_trades alongside existing plan-link/day metrics
- **Deps**: M1.4, M3.1 · **Blockers**: none

### M4.2 Journal Entries — DONE
- Post-trade emotion/confidence 1–5 + lesson; correlation analytics
  (needs ≥50 entries; show insufficient-data state)
- **Deps**: M1.3 · **Blockers**: none

### M4.3 Weekly Report — DONE
- `GET /reports/weekly` — P&L, expectancy, top-3 insights, adherence;
  printable view
- **Deps**: M3.2, M4.1 · **Blockers**: none

---

## Phase 4.5 — Capital & Instrument Integrity

### M4.4 Account Value & Equity Tracking — DONE
- `account_value` (starting capital + as_of_date), `capital_adjustments`
  (deposits/withdrawals), `daily_equity` snapshot table (writer deferred —
  equity curve is computed on-the-fly)
- `GET/PUT /account`, `GET/POST/DELETE /account/adjustments`,
  `GET /account/equity` (daily curve, ROI %, max drawdown)
- Insights page: Account & Equity panel — capital form, adjustments,
  SVG equity curve, ROI/DD stats
- **Deps**: M1.3, M3.4 · **Blockers**: none

### M4.5 Effective-Dated Instrument Attributes — DONE
- Generic `instrument_attributes` table (attribute, value, effective_from,
  effective_to) — first use: lot_size versioning (NSE revises lot sizes)
- Denormalize `lot_size` snapshot onto `trades` at entry so historical
  investment/ROI never recalculates wrong
- Backfill existing instruments (effective_from = created_at or 2020-01-01)
- **Deps**: none · **Blockers**: none — do before M5 dogfooding so trial
  data is correct

### M4.6 Multi-Exchange Support (NSE + MCX) — IN PROGRESS
- Trade Nifty (NSE, lot 65) and Crude Oil (MCX, lot 100) in parallel, 1 lot each
- `COMMODITY_OPTION` instrument type; per-exchange charge profiles
  (MCX: CTT 0.05% sell-side, txn 0.0418% premium turnover)
- Exchange-aware P&L, R-multiple, and charge-adjusted target suggestions
- **Deps**: M4.5 · **Blockers**: verify broker charge card matches profiles

### M4.7 Portfolio Risk & Per-Instrument Analytics — TODO
- Combined open-risk cap across correlated underlyings (Nifty ~ BankNifty)
- Per-instrument expectancy / insight segmentation
- Per-exchange market hours for time-of-day buckets and no-trade windows
- **Deps**: M4.6 · **Blockers**: none

### M4.8 Playbook-Direct Trade Linking — DONE
- `trades.playbook_id`; playbook is the default rules source when no daily
  plan is linked (checklist, setup library, square-off, risk gate)
- Plan remains optional override layer (bias, key levels, event risk,
  max-loss/max-trades/qty overrides); plan snapshot wins when present
- `playbooks.underlying` + `playbooks.qty_lots` (default lots);
  `daily_plans.qty_lots` override; TradeForm auto-selects playbook by
  instrument underlying and prefills qty
- Risk gate now uses day-level trades (not plan-linked only); weekly
  adherence counts playbook-linked trades and playbook setup library
- **Deps**: M1.6 · **Blockers**: none

### M4.9 Position Sizing Progression — DONE
- `instrument_progression` table tracks per-underlying lot sizing progression
- Scale-up rule: profit ≥ 40% of avg investment (min 15 trades at current lot)
- Scale-down rule: loss ≥ 30% of avg investment
- 90-day lookback window; progression P&L resets on lot change (account P&L intact)
- Backend: `/progression/calculate/{underlying}` endpoint, `/progression/acknowledge` updates playbook lot sizes
- Frontend: PositionSizingPanel on Insights page with manual calculation and acknowledgment
- **Deps**: M4.4 · **Blockers**: none

---

## Phase 5 — Dogfooding & Hardening (Week 9–13)

### M5.1 Self-Trial (4 weeks real trades)
- Fix top-3 friction points; validate insights against memory
- **Deps**: all · **Blockers**: calendar-bound

### M5.2 Broker CSV Import (one broker only)
- Parse → canonical schema → preview → dedup import
- **Deps**: M5.1 · **Blockers**: only if manual entry proved painful

### M5.3 Packaging Decision
- Tauri (recommended) vs Electron vs stay local — decide post-dogfooding
- **Deps**: M5.1 · **Blockers**: none (deliberately deferred)

---

## Critical Path

```
M0.2 schema → M1.2 charges → M2.1 analytics → M3.1 rules
            → M3.2 insights → M4.x loop → M5 dogfood
```

**Longest-lead item: your own trading data.** Insight quality depends on
months of logged trades — start logging manually now as ground truth.

## Deferred

Crude Oil analytics · LLM narrative layer · multi-user · cloud sync ·
job-readiness scoring · real-time market data
