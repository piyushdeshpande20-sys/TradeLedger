# ADR-0002: Technology Stack — React + FastAPI + SQLite

**Status**: Accepted · **Date**: 2025-11-30

## Context

Need a stack that supports: local-first operation, fast analytics iteration
(pandas), a responsive UI, and solo-dev velocity.

## Decision

- **Frontend**: React + TypeScript (Vite), TanStack Query, Tailwind + shadcn/ui
- **Backend**: FastAPI + SQLAlchemy 2.0 + Alembic migrations
- **Database**: SQLite at `~/.tradeledger/tradedb.db`
- **Analytics**: pandas, server-side only — never duplicate financial math
  in TypeScript
- **Testing**: pytest (backend/analytics), Vitest (frontend)

## Alternatives Considered

- **Streamlit (Python-only)** — rejected: fastest to MVP but hits a ceiling
  for keyboard-first trade entry UX and long-term product feel. Revisit if
  velocity becomes critical.
- **Electron/Tauri immediately** — rejected: packaging overhead before
  validation (see ADR-0001).
- **Django/Rails backend** — rejected: heavier than needed; FastAPI's
  async + auto-docs fit a local analytics API better.

## Consequences

+ Backend is single source of truth; frontend stays thin
+ pandas analytics are testable and fast on local SQLite
+ TypeScript catches UI bugs early
− Two languages to maintain (accepted — analytics demand Python)
