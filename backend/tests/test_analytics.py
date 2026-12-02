from app.analytics import compute_summary


def t(
    net,
    gross=None,
    charges=10.0,
    r=None,
    planned_rr=None,
    entry="10:00",
    exit_="10:30",
    exit_reason="manual",
    is_open=False,
    max_hold=25,
    date_="2026-01-05",
    instrument=None,
    entry_price=100.0,
):
    return {
        "trade_date": date_,
        "entry_time": entry,
        "exit_time": exit_,
        "entry_price": entry_price,
        "net_pnl": net,
        "gross_pnl": gross if gross is not None else net + charges,
        "charges": {"total": charges},
        "r_multiple": r,
        "planned_rr": planned_rr,
        "exit_reason": exit_reason,
        "is_open": is_open,
        "max_hold_minutes": max_hold,
        "instrument": instrument,
    }


class TestCoreStats:
    def test_basic_win_loss(self):
        trades = [
            t(1000, r=2.0, planned_rr=3.0, exit_reason="target"),
            t(-500, r=-1.0, planned_rr=3.0, exit_reason="stop_loss"),
            t(300, r=0.5),
        ]
        s = compute_summary(trades)
        assert s["trade_count"] == 3
        assert s["total_net_pnl"] == 800.0
        assert s["win_rate"] == round(2 / 3 * 100, 2)
        assert s["profit_factor"] == round(1300 / 500, 3)
        assert s["avg_win"] == 650.0
        assert s["avg_loss"] == -500.0
        assert s["payoff_ratio"] == round(650 / 500, 3)

    def test_expectancy_r(self):
        trades = [t(100, r=2.0), t(-50, r=-1.0), t(0, r=0.0)]
        s = compute_summary(trades)
        assert s["expectancy_r"] == round((2.0 - 1.0 + 0.0) / 3, 3)
        assert s["r_trade_count"] == 3

    def test_trades_without_sl_excluded_from_r(self):
        trades = [t(100, r=None), t(-50, r=-1.0)]
        s = compute_summary(trades)
        assert s["r_trade_count"] == 1
        assert s["expectancy_r"] == -1.0

    def test_open_trades_excluded(self):
        trades = [t(100, is_open=True), t(-50)]
        s = compute_summary(trades)
        assert s["trade_count"] == 1
        assert s["open_trades"] == 1

    def test_empty(self):
        s = compute_summary([])
        assert s["trade_count"] == 0


class TestDrawdownAndStreak:
    def test_max_drawdown(self):
        # cumulative: +100, +50→150, -200→-50 (dd 200), +300→250
        trades = [
            t(100, date_="2026-01-01", entry="09:30"),
            t(50, date_="2026-01-02", entry="09:30"),
            t(-200, date_="2026-01-03", entry="09:30"),
            t(300, date_="2026-01-04", entry="09:30"),
        ]
        s = compute_summary(trades)
        assert s["max_drawdown"] == -200.0

    def test_loss_streak(self):
        trades = [
            t(-10, date_="2026-01-01"),
            t(-20, date_="2026-01-02"),
            t(5, date_="2026-01-03"),
            t(-1, date_="2026-01-04"),
            t(-2, date_="2026-01-05"),
            t(-3, date_="2026-01-06"),
        ]
        s = compute_summary(trades)
        assert s["max_loss_streak"] == 3


class TestTimeAndHold:
    def test_time_buckets(self):
        trades = [
            t(100, entry="09:45"),   # open bucket
            t(-50, entry="11:00"),   # mid bucket
            t(200, entry="14:00"),   # close bucket
        ]
        s = compute_summary(trades)
        b = s["time_buckets"]
        assert b["open_915_1030"]["trades"] == 1
        assert b["mid_1030_1330"]["net_pnl"] == -50.0
        assert b["close_1330_1530"]["win_rate"] == 100.0

    def test_hold_time_and_overtime(self):
        trades = [
            t(100, entry="10:00", exit_="10:20", max_hold=25),   # 20m ok
            t(-50, entry="10:00", exit_="10:40", max_hold=25),   # 40m over
            t(10, entry="10:00", exit_="10:30", max_hold=25,
              exit_reason="time_stop"),                          # exactly 30? no—30>25 over too
        ]
        s = compute_summary(trades)
        assert s["avg_hold_minutes"] == 30.0
        assert s["trades_over_max_hold"] == 2
        assert s["time_stop_exits"] == 1

    def test_exit_reasons(self):
        trades = [
            t(100, exit_reason="target"),
            t(-50, exit_reason="stop_loss"),
            t(10, exit_reason="target"),
        ]
        s = compute_summary(trades)
        assert s["exit_reasons"] == {"target": 2, "stop_loss": 1}


class TestOptionBuyer:
    def test_by_instrument(self):
        inst_a = {"underlying": "NIFTY", "strike": 24500, "option_type": "CE"}
        inst_b = {"underlying": "NIFTY", "strike": 24600, "option_type": "PE"}
        trades = [
            t(100, instrument=inst_a),
            t(-50, instrument=inst_a),
            t(200, instrument=inst_b),
        ]
        s = compute_summary(trades)
        bi = s["by_instrument"]
        assert bi["NIFTY 24500 CE"]["trades"] == 2
        assert bi["NIFTY 24500 CE"]["net_pnl"] == 50.0
        assert bi["NIFTY 24500 CE"]["win_rate"] == 50.0
        assert bi["NIFTY 24600 PE"]["net_pnl"] == 200.0

    def test_expiry_split(self):
        exp_inst = {"underlying": "NIFTY", "strike": 24500, "option_type": "CE",
                    "expiry_date": "2026-01-06"}
        trades = [
            t(100, date_="2026-01-06", instrument=exp_inst),   # expiry day
            t(-50, date_="2026-01-05", instrument=exp_inst),   # non-expiry
        ]
        s = compute_summary(trades)
        es = s["expiry_split"]
        assert es["expiry_day"]["trades"] == 1
        assert es["expiry_day"]["net_pnl"] == 100.0
        assert es["non_expiry"]["trades"] == 1
        assert es["non_expiry"]["net_pnl"] == -50.0

    def test_avg_entry_premium(self):
        trades = [t(100, entry_price=120.5), t(-50, entry_price=80.0)]
        s = compute_summary(trades)
        assert s["avg_entry_premium"] == 100.25


class TestCharges:
    def test_charges_drag(self):
        # wins sum 2000, charges 30/trade × 2 = 60 → 3%
        trades = [t(1000, charges=30), t(1000, charges=30)]
        s = compute_summary(trades)
        assert s["total_charges"] == 60.0
        assert s["charges_pct_of_gross_profit"] == 3.0
