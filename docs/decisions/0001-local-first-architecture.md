# ADR-0001: Local-First Architecture

**Status**: Accepted · **Date**: 2025-11-30

## Context

Trade data (P&L, capital, strategies) is highly sensitive. The product's core
requirement is offline operation — traders can't depend on connectivity
during market hours, and their internet will fail at the worst times.

## Decision

Build local-first: all data lives in a local SQLite database; the app runs
entirely on the user's machine. No cloud dependency in the core path.
Architecture must permit optional cloud sync later, but sync is not built in v1.

## Alternatives Considered

- **Cloud website (React + hosted backend)** — rejected: violates offline
  constraint, adds server costs, privacy liability, and abandons the core
  differentiator before product-market fit is proven.
- **Native desktop app (Electron/Tauri from day one)** — rejected for now:
  packaging/signing/distribution is a 3–4 week distraction for a solo dev
  validating an idea. Deferred to post-dogfooding (M5.3).
- **PWA with local storage** — rejected: fragile for financial data,
  storage limits, poor SQLite support.

## Consequences

+ Privacy is a genuine selling point, not a compromise
+ Zero server costs; works during market hours regardless of connectivity
+ No multi-device access until sync is built (accepted trade-off)
− Distribution is manual until packaging milestone
− No usage analytics unless explicitly added later
