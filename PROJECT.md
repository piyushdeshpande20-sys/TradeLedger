# TradeLedger

An offline, local-first trade journaling and insight system for retail day traders
who trade **Nifty index options (buyers)**. Crude Oil (MCX) support is planned for v2.

## Problem

Option buyers lose money systematically — to theta decay, charges drag, poor
time-of-day entries, undisciplined execution, and absence of a written plan.
Existing journals record trades but don't tell the trader *what to change*.

## Users

- Primary: the developer (dogfooding)
- Target: retail Nifty option buyers trading ~1 lot, seeking to grow into
  professional, profitable traders

## Core Philosophy

> A personal trading research lab — not a journal.
> Trades are experiments; insights are falsifiable hypotheses; the system
> tracks whether interventions actually change behavior.

- **Insight-driven, not journal-driven.** The journal is a data-collection
  cost center; the insight engine is the product.
- **Offline-first.** No cloud dependency in the core path. Trade data is
  sensitive; it stays on the user's machine.
- **Statistical honesty over insight volume.** 3 high-confidence insights
  beat 30 speculative ones. Suppress signals below n=30.
- **Rules before AI.** Deterministic, explainable insights first. LLM only
  narrates verified findings (v2+).

## Definition of Done (MVP)

A working local app where a Nifty option buyer can:

1. Log/import a day's trades in under 2–3 minutes
2. See verified, rules-based insights (win rate, theta cost, time-of-day
   edge, charges drag, plan-vs-actual deviations)
3. Get a weekly report identifying top 3 leaks with supporting trades
4. Track consistency metrics over months (expectancy in R, drawdown,
   profitable-period ratio)

## Explicit Non-Goals (v1)

- Crude Oil / MCX analytics (schema supports it; analytics don't)
- LLM-generated insights
- Multi-user / accounts
- Cloud sync or any hosted backend
- Job-readiness / "quit your job" scoring (needs 6+ months of data to mean
  anything; ethically risky to output prematurely)
- Real-time market data / live option chains

## Key Domain Knowledge

- Indian F&O charge structure (STT sell-side, stamp duty buy-side, GST,
  SEBI fees) — get this exactly right; every downstream metric depends on it
- Theta decay dominates option-buyer P&L; hold-time is a first-class metric
- VIX/IV regime strongly conditions option-buyer expectancy
- Expectancy (R-multiples) is the primary metric, never win rate alone
