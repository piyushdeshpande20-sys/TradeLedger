# ADR-0006: Charges Engine Built Early, Before Analytics

**Status**: Accepted · **Date**: 2025-11-30

## Context

For option buyers at 1 lot, charges (STT sell-side 0.1%, stamp duty,
brokerage, GST, SEBI fees, exchange txn) can consume 10–20% of gross P&L.
Every downstream metric — net P&L, expectancy, charges-drag insight — is
wrong if charges are wrong.

## Decision

Build `charges.py` as a pure, deterministic, golden-value-tested module in
Phase 1 (M1.2), before any analytics. It is a dependency of M2, not an
afterthought.

## Alternatives Considered

- **Flat-fee approximation first, refine later** — rejected: silently wrong
  numbers poison every insight; better to be correct early
- **User-entered charges per trade** — rejected: error-prone, defeats the
  purpose of automated insight

## Consequences

+ All P&L metrics are auditable against broker contract notes
+ Charges-drag insight (rule #2) is trustworthy
− Requires accurate NSE F&O charge schedule; must be updated when rates change
  (document effective dates in code)
