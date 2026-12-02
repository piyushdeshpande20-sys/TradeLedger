import pytest

from app.routers.market import parse_market_csv


class TestParseMarketCsv:
    def test_basic(self):
        csv_text = "date,nifty_close,vix_close\n2026-01-05,24500.5,14.2\n2026-01-06,24600.0,13.8\n"
        rows = parse_market_csv(csv_text)
        assert len(rows) == 2
        assert str(rows[0]["trade_date"]) == "2026-01-05"
        assert float(rows[0]["close_price"]) == 24500.5
        assert float(rows[0]["vix_close"]) == 14.2
        assert rows[0]["underlying"] == "NIFTY"

    def test_aliases(self):
        csv_text = "Date,Close,VIX\n2026-01-05,24500.5,14.2\n"
        rows = parse_market_csv(csv_text)
        assert float(rows[0]["close_price"]) == 24500.5
        assert float(rows[0]["vix_close"]) == 14.2

    def test_vix_only(self):
        csv_text = "trade_date,vix_close\n2026-01-05,14.2\n"
        rows = parse_market_csv(csv_text)
        assert "close_price" not in rows[0]
        assert float(rows[0]["vix_close"]) == 14.2

    def test_missing_date_column(self):
        with pytest.raises(ValueError, match="date column"):
            parse_market_csv("foo,bar\n1,2\n")

    def test_bad_date(self):
        with pytest.raises(ValueError, match="bad date"):
            parse_market_csv("date,vix_close\nnot-a-date,14.2\n")

    def test_bad_number(self):
        with pytest.raises(ValueError, match="bad number"):
            parse_market_csv("date,vix_close\n2026-01-05,abc\n")

    def test_empty_rows_skipped(self):
        csv_text = "date,vix_close\n2026-01-05,14.2\n,\n"
        rows = parse_market_csv(csv_text)
        assert len(rows) == 1
