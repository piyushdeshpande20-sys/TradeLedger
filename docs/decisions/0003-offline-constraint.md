# ADR-0003: Offline Constraint Is Non-Negotiable

**Status**: Accepted · **Date**: 2025-11-30

## Context

The product serves day traders during market hours. Connectivity is
unreliable exactly when the tool is needed. Broker APIs require internet
and add integration fragility.

## Decision

- No external API calls in the core path (analytics, journaling, insights)
- Broker data enters via **file import** (CSV/statement parsing), never live APIs
- Historical market data (Nifty/VIX) is downloaded once and stored locally
- If any feature seems to need the internet, it is redesigned or deferred

## Alternatives Considered

- **Broker API integration** — rejected for v1: requires connectivity,
  per-broker auth flows, rate limits, and ToS complexity. File import
  delivers 90% of the value at 10% of the cost.
- **Cloud-synced journal** — rejected: see ADR-0001.

## Consequences

+ Works in hostels, trains, bad networks — anywhere
+ No API keys, no auth, no rate limits to manage
+ Historical data is a one-time ETL, then fully offline
− No real-time data; insights are post-trade and pre-market, not intraday alerts
− Broker import parsers must handle messy formats (budgeted in M5.2)
