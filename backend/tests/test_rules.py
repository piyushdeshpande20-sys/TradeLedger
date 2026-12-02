from app.rules import evaluate


def make_summary(**over):
    base = {
        "trade_count": 10,
        "expectancy_r": 0.5,
        "r_trade_count": 10,
        "avg_planned_rr": 3.0,
        "avg_realized_r": 1.5,
        "win_rate": 50.0,
        "payoff_ratio": 2.0,
        "max_loss_streak": 1,
        "charges_pct_of_gross_profit": 5.0,
        "total_charges": 500.0,
        "trades_over_max_hold": 1,
        "time_buckets": {},
        "expiry_split": {},
    }
    base.update(over)
    return base


def make_trades(n=10, plan_id=None, is_open=False):
    return [
        {
            "trade_date": f"2026-01-{(i % 28) + 1:02d}",
            "plan_id": plan_id,
            "is_open": is_open,
        }
        for i in range(n)
    ]


class TestRules:
    def test_empty_no_insights(self):
        assert evaluate({"trade_count": 0}, [], []) == []

    def test_negative_expectancy_critical(self):
        s = make_summary(expectancy_r=-0.5)
        out = evaluate(s, make_trades(), [])
        ids = [i["id"] for i in out]
        assert "negative_expectancy" in ids
        assert out[0]["severity"] == "critical"  # sorted first

    def test_early_exit(self):
        s = make_summary(avg_planned_rr=3.0, avg_realized_r=1.0)
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "early_exit" for i in out)

    def test_early_exit_not_fired_when_realized_close(self):
        s = make_summary(avg_planned_rr=3.0, avg_realized_r=2.5)
        out = evaluate(s, make_trades(), [])
        assert not any(i["id"] == "early_exit" for i in out)

    def test_weak_time_bucket(self):
        s = make_summary(
            win_rate=60.0,
            time_buckets={
                "close_1330_1530": {"trades": 6, "net_pnl": -100, "win_rate": 30.0}
            },
        )
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "weak_time_bucket" for i in out)

    def test_loss_streak_critical(self):
        s = make_summary(max_loss_streak=5)
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "loss_streak" and i["severity"] == "critical" for i in out)

    def test_charges_drag(self):
        s = make_summary(charges_pct_of_gross_profit=20.0)
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "charges_drag" for i in out)

    def test_time_stop_ignored(self):
        s = make_summary(trades_over_max_hold=6)  # 6/10 = 60%
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "time_stop_ignored" for i in out)

    def test_expiry_day_weak(self):
        s = make_summary(
            expiry_split={
                "expiry_day": {"trades": 4, "net_pnl": -100, "win_rate": 25.0},
                "non_expiry": {"trades": 10, "net_pnl": 500, "win_rate": 60.0},
            }
        )
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "expiry_day_weak" for i in out)

    def test_no_plan_warning(self):
        s = make_summary()
        out = evaluate(s, make_trades(plan_id=None), [])
        assert any(i["id"] == "no_plan" for i in out)

    def test_plan_breach(self):
        plans = [{"id": 1, "max_trades": 2, "max_loss": None}]
        trades = [
            {"trade_date": "2026-01-05", "plan_id": 1, "is_open": False},
            {"trade_date": "2026-01-05", "plan_id": 1, "is_open": False},
            {"trade_date": "2026-01-05", "plan_id": 1, "is_open": False},
        ]
        s = make_summary(trade_count=3, r_trade_count=3)
        out = evaluate(s, trades, plans)
        assert any(i["id"] == "plan_breach" for i in out)

    def test_negative_math(self):
        s = make_summary(win_rate=35.0, payoff_ratio=1.2)
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "negative_math" for i in out)

    def test_min_sample_guard(self):
        # only 3 trades — most rules shouldn't fire
        s = make_summary(trade_count=3, r_trade_count=3, expectancy_r=-1.0,
                         win_rate=30.0, payoff_ratio=1.0)
        out = evaluate(s, make_trades(3), [])
        assert not any(i["id"] == "negative_expectancy" for i in out)
        assert not any(i["id"] == "negative_math" for i in out)

    def test_severity_sorting(self):
        s = make_summary(expectancy_r=-0.5, max_loss_streak=5)
        out = evaluate(s, make_trades(), [])
        sevs = [i["severity"] for i in out]
        assert sevs == sorted(sevs, key=lambda x: {"critical": 0, "warning": 1, "info": 2}[x])


class TestPhase4Rules:
    def test_emotion_on_losses(self):
        s = make_summary(
            journal={
                "journaled_trades": 10,
                "avg_emotion_losses": 4.5,
                "avg_emotion_wins": 2.5,
            }
        )
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "emotion_on_losses" for i in out)

    def test_emotion_not_fired_when_balanced(self):
        s = make_summary(
            journal={
                "journaled_trades": 10,
                "avg_emotion_losses": 3.0,
                "avg_emotion_wins": 3.0,
            }
        )
        out = evaluate(s, make_trades(), [])
        assert not any(i["id"] == "emotion_on_losses" for i in out)

    def test_confidence_miscalibrated(self):
        s = make_summary(
            journal={
                "journaled_trades": 10,
                "avg_confidence_losses": 4.5,
                "avg_confidence_wins": 3.0,
            }
        )
        out = evaluate(s, make_trades(), [])
        assert any(i["id"] == "confidence_miscalibrated" for i in out)

    def test_plan_loss_breach(self):
        plans = [{"id": 1, "max_trades": 5, "max_loss": 5000.0}]
        trades = [
            {"trade_date": "2026-01-05", "plan_id": 1, "is_open": False, "net_pnl": -3000},
            {"trade_date": "2026-01-05", "plan_id": 1, "is_open": False, "net_pnl": -3000},
        ]
        s = make_summary(trade_count=2, r_trade_count=2)
        out = evaluate(s, trades, plans)
        assert any(i["id"] == "plan_loss_breach" and i["severity"] == "critical" for i in out)

    def test_plan_loss_not_breached(self):
        plans = [{"id": 1, "max_trades": 5, "max_loss": 5000.0}]
        trades = [
            {"trade_date": "2026-01-05", "plan_id": 1, "is_open": False, "net_pnl": -1000},
            {"trade_date": "2026-01-05", "plan_id": 1, "is_open": False, "net_pnl": 500},
        ]
        s = make_summary(trade_count=2, r_trade_count=2)
        out = evaluate(s, trades, plans)
        assert not any(i["id"] == "plan_loss_breach" for i in out)


class TestRevengeRule:
    def _day_trades(self, pnls):
        return [
            {
                "trade_date": "2026-01-05",
                "entry_time": f"2026-01-05T{9 + i}:30:00",
                "is_open": False,
                "net_pnl": p,
            }
            for i, p in enumerate(pnls)
        ]

    def test_revenge_fires(self):
        # after-loss trades: 500(win), -500, -1000, -200 → 25% win rate
        trades = self._day_trades([-1000, 500, -1000, -500, -1000, -200])
        s = make_summary(trade_count=6, r_trade_count=6)
        out = evaluate(s, trades, [])
        assert any(i["id"] == "revenge_trading" for i in out)

    def test_revenge_not_enough_samples(self):
        trades = self._day_trades([-1000, -500])
        s = make_summary(trade_count=2, r_trade_count=2)
        out = evaluate(s, trades, [])
        assert not any(i["id"] == "revenge_trading" for i in out)

    def test_revenge_not_fired_when_after_loss_wins(self):
        # L,W,L,W,L,W with wins after losses
        trades = self._day_trades([-1000, 800, -1000, 800, -1000, 800])
        s = make_summary(trade_count=6, r_trade_count=6)
        out = evaluate(s, trades, [])
        assert not any(i["id"] == "revenge_trading" for i in out)
