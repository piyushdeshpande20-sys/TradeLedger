# TradeLedger

Local-first trade journaling and insight system for Nifty option buyers.
See `PROJECT.md` for vision and `ROADMAP.md` for the build plan.
Architecture decisions live in `docs/decisions/` (ADRs).

## Stack

- **Backend**: FastAPI + SQLAlchemy 2 + Alembic + SQLite (`~/.tradeledger/tradedb.db`)
- **Frontend**: React + TypeScript (Vite) + Tailwind v4 + shadcn/ui + TanStack Query
- **Python**: 3.13 via `uv`

## Setup

```bash
# Backend (from repo root)
cd backend
uv sync
uv run alembic upgrade head   # create/migrate the SQLite DB
uv run uvicorn app.main:app --port 8000

# Frontend (separate terminal)
cd frontend
npm install   # first time only
npm run dev
```

Open http://localhost:5173 — the Vite dev server proxies `/api` → `localhost:8000`.

## Useful commands

```bash
# Backend
cd backend
uv run pytest            # tests (once added)
uv run alembic revision --autogenerate -m "msg"   # new migration
uv run alembic upgrade head

# Frontend
cd frontend
npm run dev
npx tsc -b                # typecheck
npx shadcn@latest add <component>
```

## Configuration

Backend env vars (see `backend/.env.example`):

- `TRADELEDGER_DB_PATH` — SQLite file location (default `~/.tradeledger/tradedb.db`)
- `TRADELEDGER_CORS_ORIGINS` — allowed origins (default Vite dev server)
