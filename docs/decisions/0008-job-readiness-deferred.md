# ADR-0008: Job-Readiness / "Quit Your Job" Feature Deferred Indefinitely

**Status**: Accepted · **Date**: 2025-11-30

## Context

The original idea included telling traders when they're "ready" to trade
full-time. This is the most ethically risky feature: the system analyzes
*past* trades and cannot predict future profitability. A premature "yes"
could cost someone their livelihood.

## Decision

Do not build a readiness verdict. If consistency metrics mature (6+ months
data), expose **neutral metrics only** — profitable-period ratio, max
drawdown, expectancy stability — and let the trader decide. Any future
feature must include explicit disclaimers and must never output a binary
"ready / not ready" recommendation.

## Alternatives Considered

- **Readiness score in v1** — rejected: no predictive validity, high harm
  potential, destroys trust if wrong
- **Never address it** — rejected: traders will ask; better to have a
  documented position than silence

## Consequences

+ Avoids the highest-liability feature in the product
+ Forces focus on what the data can actually support: consistency metrics
− A headline feature the user originally wanted is gone (accepted —
  ethical constraint overrides feature wishlist)
