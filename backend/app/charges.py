"""Exchange charge engine (NSE equity F&O + MCX commodity options).

All rates are effective-dated. Charges are computed on *executed premium
turnover* (price x qty x lot_size), not notional.

NSE equity derivatives (retail):
  - Brokerage: flat per executed order (entry + exit = 2 orders)
  - STT: 0.1% on SELL side premium only (options)
  - Exchange txn: ~0.0355% on both sides (NSE; verify periodically)
  - SEBI: Rs 10 per crore = 0.0001% on total turnover
  - GST: 18% on (brokerage + exchange txn + SEBI)
  - Stamp duty: 0.003% on BUY side premium only

MCX commodity options (e.g. crude oil):
  - Brokerage: flat per executed order (same as NSE profile)
  - CTT: 0.05% on SELL side premium only (commodity options; replaces STT)
  - Exchange txn: 0.0418% on premium turnover, both sides (MCX)
  - SEBI: Rs 10 per crore = 0.0001% on total turnover
  - GST: 18% on (brokerage + exchange txn + SEBI)
  - Stamp duty: 0.003% on BUY side premium only

Rates verified against Zerodha/Rupeezy published charge cards (Dec 2026);
re-verify periodically as exchanges/brokers revise.
"""

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

# --- Rate cards (update when exchanges/brokers revise; keep effective-dated) ---
# Key "stt" holds STT for NSE and CTT for MCX (same breakdown slot).

CHARGE_PROFILES: dict[str, dict[str, Decimal]] = {
    "NSE": {
        "brokerage_per_order": Decimal("20.00"),
        "stt_sell_pct": Decimal("0.001"),          # 0.1% on sell premium
        "exchange_txn_pct": Decimal("0.000355"),   # ~0.0355% both sides
        "sebi_pct": Decimal("0.000001"),           # Rs 10/crore = 0.0001%
        "gst_pct": Decimal("0.18"),                # on brokerage+txn+sebi
        "stamp_buy_pct": Decimal("0.00003"),       # 0.003% on buy premium
    },
    "MCX": {
        "brokerage_per_order": Decimal("20.00"),
        "stt_sell_pct": Decimal("0.0005"),         # CTT 0.05% on sell premium
        "exchange_txn_pct": Decimal("0.000418"),   # 0.0418% premium turnover
        "sebi_pct": Decimal("0.000001"),           # Rs 10/crore = 0.0001%
        "gst_pct": Decimal("0.18"),                # on brokerage+txn+sebi
        "stamp_buy_pct": Decimal("0.00003"),       # 0.003% on buy premium
    },
}

# Backward-compatible alias (NSE profile).
CHARGE_RATES = CHARGE_PROFILES["NSE"]


def _paise(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class ChargesBreakdown:
    brokerage: Decimal
    stt: Decimal
    exchange_txn: Decimal
    sebi: Decimal
    gst: Decimal
    stamp_duty: Decimal
    total: Decimal

    def as_dict(self) -> dict[str, float]:
        return {k: float(v) for k, v in {
            "brokerage": self.brokerage,
            "stt": self.stt,
            "exchange_txn": self.exchange_txn,
            "sebi": self.sebi,
            "gst": self.gst,
            "stamp_duty": self.stamp_duty,
            "total": self.total,
        }.items()}


def calculate_charges(
    *,
    buy_turnover: Decimal,
    sell_turnover: Decimal,
    num_orders: int = 2,
    rates: dict[str, Decimal] | None = None,
    exchange: str = "NSE",
) -> ChargesBreakdown:
    """Compute round-trip charges for an options trade.

    buy_turnover / sell_turnover: premium x qty x lot_size for each leg.
    num_orders: executed orders (default 2 = entry + exit).
    exchange: "NSE" or "MCX" — selects the rate card unless `rates` overrides.
    """
    profile = CHARGE_PROFILES.get(exchange.upper(), CHARGE_PROFILES["NSE"])
    r = {**profile, **(rates or {})}

    brokerage = _paise(Decimal(str(r["brokerage_per_order"])) * num_orders)

    stt = _paise(sell_turnover * Decimal(str(r["stt_sell_pct"])))
    stamp_duty = _paise(buy_turnover * Decimal(str(r["stamp_buy_pct"])))

    total_turnover = buy_turnover + sell_turnover
    exchange_txn = _paise(total_turnover * Decimal(str(r["exchange_txn_pct"])))
    sebi = _paise(total_turnover * Decimal(str(r["sebi_pct"])))

    gst = _paise(
        (brokerage + exchange_txn + sebi) * Decimal(str(r["gst_pct"]))
    )

    total = _paise(brokerage + stt + exchange_txn + sebi + gst + stamp_duty)

    return ChargesBreakdown(
        brokerage=brokerage,
        stt=stt,
        exchange_txn=exchange_txn,
        sebi=sebi,
        gst=gst,
        stamp_duty=stamp_duty,
        total=total,
    )


def trade_turnovers(
    *,
    entry_price: Decimal,
    exit_price: Decimal | None,
    qty_lots: int,
    lot_size: int,
    entry_side: str = "BUY",
    exit_side: str = "SELL",
) -> tuple[Decimal, Decimal]:
    """Return (buy_turnover, sell_turnover) for a round-trip trade.

    For an option buyer: entry BUY, exit SELL.
    Open positions (no exit) return sell_turnover=0.
    """
    units = Decimal(qty_lots * lot_size)
    buy_turnover = Decimal("0")
    sell_turnover = Decimal("0")

    if entry_side == "BUY":
        buy_turnover += entry_price * units
    else:
        sell_turnover += entry_price * units

    if exit_price is not None:
        if exit_side == "SELL":
            sell_turnover += exit_price * units
        else:
            buy_turnover += exit_price * units

    return buy_turnover, sell_turnover
