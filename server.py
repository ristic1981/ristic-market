
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
import yfinance as yf
import pandas as pd
import time
import math
from datetime import datetime, timezone
import exchange_calendars as xcals
from functools import lru_cache

ROOT = Path(__file__).parent
app = FastAPI(title="Ristic Market API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.get("/api/market-status")
def market_status():
    now = pd.Timestamp.now(tz="UTC").floor("min")
    result = {}
    for key, calendar in {"sweden":"XSTO","usa":"XNYS","norway":"XOSL","denmark":"XCSE","finland":"XHEL"}.items():
        try:
            cal = xcals.get_calendar(calendar)
            result[key] = {"open": bool(cal.is_open_on_minute(now)), "nextOpen": int(cal.next_open(now).timestamp())}
        except Exception:
            result[key] = {"open": None}
    return result

@app.get("/api/quote/{symbol:path}")
def quote(symbol: str):
    symbol = symbol.strip().upper()
    if not symbol or len(symbol) > 30:
        raise HTTPException(400, "Invalid symbol")
    return cached_quote(symbol, int(time.time() // 60))

@lru_cache(maxsize=256)
def cached_quote(symbol, minute):
    try:
        t = yf.Ticker(symbol)
        hist = t.history(period="5d", interval="5m", auto_adjust=False)
        if hist.empty:
            hist = t.history(period="1mo", interval="1d", auto_adjust=False)
        if hist.empty:
            raise HTTPException(404, "No quote data returned for this symbol")
        hist = hist.dropna(subset=["Close"])
        if hist.empty:
            raise HTTPException(502, "No valid prices")
        last = hist.iloc[-1]
        price = float(last["Close"])
        daily = t.history(period="1mo", interval="1d", auto_adjust=False).dropna(subset=["Close"])
        quote_date = hist.index[-1].date()
        timestamp = int(hist.index[-1].timestamp())
        timestamp_kind = "bar"
        # Prefer the daily closing value once the exchange session has ended.
        calendar = {"^OMX":"XSTO","^GSPC":"XNYS","^IXIC":"XNYS"}.get(symbol)
        if not calendar:
            calendar = next((v for k,v in {".ST":"XSTO",".OL":"XOSL",".CO":"XCSE",".HE":"XHEL"}.items() if symbol.endswith(k)), None)
        if calendar and not daily.empty:
            try:
                cal = xcals.get_calendar(calendar)
                day = pd.Timestamp(daily.index[-1].date())
                close = cal.session_close(day)
                if pd.Timestamp.now(tz="UTC") >= close + pd.Timedelta(minutes=20) and day.date() >= quote_date:
                    price = float(daily.iloc[-1]["Close"])
                    quote_date = day.date()
                    timestamp = int(close.timestamp())
                    timestamp_kind = "session_close"
            except Exception:
                pass
        prior = daily[daily.index.date < quote_date]
        if prior.empty:
            raise HTTPException(502, "Previous trading day close unavailable")
        previous = float(prior.iloc[-1]["Close"])
        if not math.isfinite(price) or not math.isfinite(previous) or previous <= 0:
            raise HTTPException(502, "Invalid quote data")
        currency = None
        try:
            currency = t.fast_info.get("currency", None)
        except Exception:
            pass
        if not currency:
            suffixes = {".ST": "SEK", ".OL": "NOK", ".CO": "DKK", ".HE": "EUR"}
            currency = next((v for k, v in suffixes.items() if symbol.endswith(k)), None)
        if not currency and not symbol.startswith("^"):
            raise HTTPException(502, "Quote currency unavailable")
        return {
            "symbol": symbol, "price": price, "previous": previous,
            "change": price-previous,
            "changePct": ((price-previous)/previous*100) if previous else 0,
            "currency": currency,
            "timestamp": timestamp,
            "timestampKind": timestamp_kind,
            "fetchedAt": int(time.time()),
            "source": "Yahoo Finance (unofficial; may be delayed)",
            "history": [{"time": int(idx.timestamp()), "close": float(row["Close"])}
                        for idx, row in hist.tail(180).iterrows()]
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(502, f"Quote provider temporarily unavailable: {str(e)[:160]}")

@app.get("/api/search")
def search(q: str):
    try:
        results = yf.Search(q, max_results=12).quotes
        return [{"symbol": x.get("symbol"), "name": x.get("shortname") or x.get("longname") or x.get("symbol"),
                 "exchange": x.get("exchDisp", ""), "type": x.get("quoteType", "")}
                for x in results if x.get("symbol")]
    except Exception:
        return []

app.mount("/", StaticFiles(directory=ROOT / "static", html=True), name="static")
