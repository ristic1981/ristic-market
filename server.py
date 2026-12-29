
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
import yfinance as yf
import pandas as pd
import time
import math
from functools import lru_cache

ROOT = Path(__file__).parent
app = FastAPI(title="Ristic Market API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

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
        meta = t.history_metadata
        quote_date = hist.index[-1].date()
        timestamp = int(hist.index[-1].timestamp())
        timestamp_kind = "bar"
        market_time = meta.get("regularMarketTime")
        market_price = meta.get("regularMarketPrice")
        if market_time and market_price is not None and math.isfinite(float(market_price)) and int(market_time) >= timestamp and int(market_time) <= time.time()+60:
            price = float(market_price)
            timestamp = int(market_time)
            timestamp_kind = "provider"
            quote_date = pd.Timestamp(timestamp, unit="s", tz="UTC").tz_convert(hist.index.tz).date()
        prior = daily[daily.index.date < quote_date]
        if prior.empty:
            raise HTTPException(502, "Previous trading day close unavailable")
        previous = float(prior.iloc[-1]["Close"])
        if not math.isfinite(price) or not math.isfinite(previous) or previous <= 0:
            raise HTTPException(502, "Invalid quote data")
        currency = meta.get("currency")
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
