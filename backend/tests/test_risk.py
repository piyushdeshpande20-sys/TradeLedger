from decimal import Decimal

from app.services import (
    compute_r_multiple,
    derive_planned_rr,
    suggest_target,
)

LOT = 75


class TestComputeRMultiple:
    def test_win_3r(self):
        # entry 100, sl 90 → risk 10 pts × 75 = ₹750. net +2250 → +3R
        r = compute_r_multiple(
            net_pnl=Decimal("2250"),
            entry_price=Decimal("100"),
            planned_sl_price=Decimal("90"),
            qty_lots=1,
            lot_size=LOT,
            entry_side="BUY",
        )
        assert r == Decimal("3.000")

    def test_loss_1r(self):
        # exit at SL: gross = -10 × 75 = -750, charges ~ -70 → net ≈ -820
        # risk = 750 → R ≈ -1.09 (charges make losses slightly worse than -1R)
        r = compute_r_multiple(
            net_pnl=Decimal("-820"),
            entry_price=Decimal("100"),
            planned_sl_price=Decimal("90"),
            qty_lots=1,
            lot_size=LOT,
            entry_side="BUY",
        )
        assert r is not None and r < Decimal("-1.0")

    def test_no_sl_returns_none(self):
        r = compute_r_multiple(
            net_pnl=Decimal("100"),
            entry_price=Decimal("100"),
            planned_sl_price=None,
            qty_lots=1,
            lot_size=LOT,
            entry_side="BUY",
        )
        assert r is None

    def test_open_trade_returns_none(self):
        r = compute_r_multiple(
            net_pnl=None,
            entry_price=Decimal("100"),
            planned_sl_price=Decimal("90"),
            qty_lots=1,
            lot_size=LOT,
            entry_side="BUY",
        )
        assert r is None

    def test_sell_side(self):
        # sell entry 100, sl 110 → risk 10 pts. net +1500 → +2R
        r = compute_r_multiple(
            net_pnl=Decimal("1500"),
            entry_price=Decimal("100"),
            planned_sl_price=Decimal("110"),
            qty_lots=1,
            lot_size=LOT,
            entry_side="SELL",
        )
        assert r == Decimal("2.000")


class TestDerivePlannedRR:
    def test_basic(self):
        rr = derive_planned_rr(
            entry_price=Decimal("100"),
            planned_sl_price=Decimal("90"),
            planned_target_price=Decimal("130"),
            entry_side="BUY",
        )
        assert rr == Decimal("3.000")

    def test_zero_risk(self):
        rr = derive_planned_rr(
            entry_price=Decimal("100"),
            planned_sl_price=Decimal("100"),
            planned_target_price=Decimal("130"),
            entry_side="BUY",
        )
        assert rr is None


class TestSuggestTarget:
    def test_achieves_requested_rr_net_of_charges(self):
        res = suggest_target(
            entry_price=Decimal("100"),
            sl_price=Decimal("90"),
            rr=Decimal("3"),
            qty_lots=1,
            lot_size=LOT,
        )
        # naive target would be 130; charge-adjusted must be higher
        assert res["suggested_target"] > 130.0
        # achieved net R:R must be >= requested (tick rounding rounds up)
        assert res["achieved_rr"] >= 3.0
        # sanity: expected net ≈ 3 × risk_value = 3 × 750 = 2250
        assert res["expected_net_pnl"] >= 2250.0

    def test_charges_increase_target_vs_naive(self):
        res = suggest_target(
            entry_price=Decimal("100"),
            sl_price=Decimal("90"),
            rr=Decimal("2"),
            qty_lots=1,
            lot_size=LOT,
        )
        naive = 100 + 2 * 10  # 120
        assert res["suggested_target"] > naive

    def test_tick_rounding(self):
        res = suggest_target(
            entry_price=Decimal("100.03"),
            sl_price=Decimal("90.01"),
            rr=Decimal("3"),
            qty_lots=1,
            lot_size=LOT,
            tick_size=Decimal("0.05"),
        )
        # target must be a multiple of 0.05
        assert abs(res["suggested_target"] / 0.05 - round(res["suggested_target"] / 0.05)) < 1e-6

    def test_sell_side_target_below_entry(self):
        res = suggest_target(
            entry_price=Decimal("100"),
            sl_price=Decimal("110"),
            rr=Decimal("2"),
            qty_lots=1,
            lot_size=LOT,
            entry_side="SELL",
        )
        assert res["suggested_target"] < 100.0
        assert res["achieved_rr"] >= 2.0
