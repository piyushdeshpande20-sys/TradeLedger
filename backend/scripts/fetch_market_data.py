"""Fetch Nifty 50 + India VIX daily data from Yahoo Finance → market_context.csv.

Usage:
    uv run python scripts/fetch_market_data.py [--start 2024-01-01] [--end 2026-12-31] [--out market_context.csv]

Then import into the app:
    curl -X POST http://localhost:8000/market-context/import -F "file=@market_context.csv"

Network is needed ONLY for this script — the app itself stays fully offline.
"""

import argparse
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", default="2020-01-01")
    parser.add_argument("--end", default=None)
    parser.add_argument("--out", default="market_context.csv")
    args = parser.parse_args()

    try:
        import yfinance as yf
    except ImportError:
        print("yfinance not installed. Run: uv add yfinance", file=sys.stderr)
        return 1

    print(f"Fetching ^NSEI and INDIAVIX from {args.start} ...")
    nifty = yf.download("^NSEI", start=args.start, end=args.end, auto_adjust=True, progress=False)["Close"]
    vix = yf.download("INDIAVIX", start=args.start, end=args.end, auto_adjust=True, progress=False)["Close"]

    import pandas as pd

    df = pd.DataFrame({"nifty_close": nifty, "vix_close": vix}).dropna()
    if df.empty:
        print("No data returned — check tickers/date range.", file=sys.stderr)
        return 1

    df.index.name = "date"
    df.to_csv(args.out)
    print(f"Wrote {len(df)} rows to {args.out}")
    print(f"Import with: curl -X POST http://localhost:8000/market-context/import -F \"file=@{args.out}\"")
    return 0


if __name__ == "__main__":
    sys.exit(main())
