# ADR-0005: Nifty Options Only for v1

**Status**: Accepted · **Date**: 2025-11-30

## Context

Original scope included Nifty + Crude Oil. These instruments differ
fundamentally: Nifty options are European-style, cash-settled, tight spreads;
MCX crude options are American-style, different expiry cycles, wider spreads,
gap risk, and different charge structure (CTT vs STT).

## Decision

v1 supports **Nifty index options bought** only. Schema includes `exchange`
and `instrument_type` fields so MCX can be added later without migration,
but analytics, rules, and UI are Nifty-only.

## Alternatives Considered

- **Both instruments day one** — rejected: doubles analytics scope before
  either is validated; high risk of shipping neither well
- **Generic multi-instrument engine** — rejected: premature abstraction;
  instrument-specific logic (theta curves, settlement, charges) differs enough
  that a generic layer would be leaky anyway

## Consequences

+ Analytics can be deeply correct for one instrument
+ Charge engine and theta models stay tractable
− Crude Oil users wait for v2 (accepted — validate Nifty first)
