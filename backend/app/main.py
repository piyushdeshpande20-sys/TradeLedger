from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import Base, engine
from app.routers import account, analytics, alerts, insights, instruments, journal, market, plans, playbooks, progression, reports, trades

settings = get_settings()

app = FastAPI(title="TradeLedger API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    Base.metadata.create_all(bind=engine)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "db": str(settings.db_path)}


app.include_router(instruments.router)
app.include_router(trades.router)
app.include_router(plans.router)
app.include_router(playbooks.router)
app.include_router(journal.router)
app.include_router(analytics.router)
app.include_router(market.router)
app.include_router(insights.router)
app.include_router(reports.router)
app.include_router(alerts.router)
app.include_router(account.router)
app.include_router(progression.router)
