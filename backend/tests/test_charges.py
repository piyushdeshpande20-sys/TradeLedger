from decimal import Decimal

from app.charges import calculate_charges, trade_turnovers


def test_golden_round_trip_1lot_nifty():
    """Buy 1 lot (75) @ 100, sell @ 150. Hand-computed expected values."""
    buy_to, sell_to = trade_turnovers(
        entry_price=Decimal("100"),
        exit_price=Decimal("150"),
        qty_lots=1,
        lot_size=75,
    )
    assert buy_to == Decimal("7500")
    assert sell_to == Decimal("11250")

    c = calculate_charges(buy_turnover=buy_to, sell_turnover=sell_to)

    assert c.brokerage == Decimal("40.00")          # 2 orders x Rs 20
    assert c.stt == Decimal("11.25")                # 0.1% of 11250
    assert c.stamp_duty == Decimal("0.23")          # 0.003% of 7500 = 0.225 -> 0.23
    assert c.exchange_txn == Decimal("6.66")        # 0.0355% of 18750 = 6.65625
    assert c.sebi == Decimal("0.02")                # 0.0001% of 18750 = 0.01875
    assert c.gst == Decimal("8.40")                 # 18% of (40 + 6.66 + 0.02)
    assert c.total == Decimal("66.56")


def test_open_position_no_exit_charges():
    """Only entry leg executed: no STT (sell-side only), stamp on buy only."""
    buy_to, sell_to = trade_turnovers(
        entry_price=Decimal("100"),
        exit_price=None,
        qty_lots=1,
        lot_size=75,
    )
    assert sell_to == Decimal("0")

    c = calculate_charges(
        buy_turnover=buy_to, sell_turnover=sell_to, num_orders=1
    )
    assert c.brokerage == Decimal("20.00")
    assert c.stt == Decimal("0.00")
    assert c.stamp_duty == Decimal("0.23")
    assert c.total < Decimal("30.00")


def test_option_seller_side_reversal():
    """SELL to open, BUY to exit: STT still hits the sell leg (entry)."""
    buy_to, sell_to = trade_turnovers(
        entry_price=Decimal("100"),
        exit_price=Decimal("80"),
        qty_lots=1,
        lot_size=75,
        entry_side="SELL",
        exit_side="BUY",
    )
    assert sell_to == Decimal("7500")   # entry sell
    assert buy_to == Decimal("6000")    # exit buy

    c = calculate_charges(buy_turnover=buy_to, sell_turnover=sell_to)
    assert c.stt == Decimal("7.50")     # 0.1% of sell turnover 7500
    assert c.stamp_duty == Decimal("0.18")  # 0.003% of 6000 = 0.18


def test_custom_rates_override():
    c = calculate_charges(
        buy_turnover=Decimal("10000"),
        sell_turnover=Decimal("10000"),
        rates={"brokerage_per_order": Decimal("0")},
    )
    assert c.brokerage == Decimal("0.00")
    # STT still applies on sell side
    assert c.stt == Decimal("10.00")


def test_mcx_commodity_options_profile():
    """MCX crude oil options: CTT 0.05% sell-side, txn 0.0418% premium turnover."""
    buy_to, sell_to = trade_turnovers(
        entry_price=Decimal("100"),
        exit_price=Decimal("150"),
        qty_lots=1,
        lot_size=100,
    )
    assert buy_to == Decimal("10000")
    assert sell_to == Decimal("15000")

    c = calculate_charges(buy_turnover=buy_to, sell_turnover=sell_to, exchange="MCX")

    assert c.brokerage == Decimal("40.00")          # 2 orders x Rs 20
    assert c.stt == Decimal("7.50")                 # CTT 0.05% of 15000
    assert c.stamp_duty == Decimal("0.30")          # 0.003% of 10000
    assert c.exchange_txn == Decimal("10.45")       # 0.0418% of 25000 = 10.45
    assert c.sebi == Decimal("0.03")                # 0.0001% of 25000 = 0.025 -> 0.03
    # NSE profile would differ: STT 15.00, txn 8.88
    nse = calculate_charges(buy_turnover=buy_to, sell_turnover=sell_to, exchange="NSE")
    assert nse.stt == Decimal("15.00")
    assert nse.exchange_txn == Decimal("8.88")


def test_zero_turnover():
    c = calculate_charges(buy_turnover=Decimal("0"), sell_turnover=Decimal("0"))
    assert c.stt == Decimal("0.00")
    assert c.stamp_duty == Decimal("0.00")
    # brokerage still applies (orders were executed)
    assert c.brokerage == Decimal("40.00")
    assert c.total == c.brokerage + c.exchange_txn + c.sebi + c.gst
