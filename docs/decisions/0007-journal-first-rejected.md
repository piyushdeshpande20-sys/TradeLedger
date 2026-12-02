# ADR-0007: Journal-First Approach Rejected

**Status**: Accepted · **Date**: 2025-11-30

## Context

The natural instinct is to build the trade-entry CRUD app first because it's
buildable and familiar. But a trade journal is a commodity — dozens of free
journals exist. The insight engine is the differentiated product.

## Decision

Design analytics backward: define the highest-value insights first, let them
dictate the data model. The schema serves the analytics, not the other way
around. Journal UI is built to be *fast* (<60s/trade) because adherence is
the binding constraint — a beautiful journal nobody fills in is worthless.

## Alternatives Considered

- **Journal-first, insights later** — rejected: risks building a beautiful
  CRUD app with no analytical payoff; schema designed without analytics
  knowledge gets rewritten
- **Insights-first with synthetic data** — partially adopted: rules are
  prototyped against synthetic trades in tests before real data exists

## Consequences

+ Schema captures what analytics actually need (timestamps to the minute,
  plan linkage, emotion fields)
+ Development stays focused on the product's actual value
− Requires discipline to design schema before seeing the UI (accepted)
