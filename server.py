
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
import yfinance as yf
import pandas as pd
import time

ROOT = Path(__file__).parent
app = FastAPI(title="Ristic Market API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.get("/api/quote/{symbol:path}")
def quote(symbol: str):
    symbol = symbol.strip().upper()
    if not symbol or len(symbol) > 30:
        raise HTTPException(400, "Invalid symbol")
    try:
        t = yf.Ticker(symbol)
        hist = t.history(period="5d", interval="5m", auto_adjust=False)
        if hist.empty:
            hist = t.history(period="1mo", interval="1d", auto_adjust=False)
        if hist.empty:
            raise HTTPException(404, "No quote data returned for this symbol")
        hist = hist.dropna(subset=["Close"])
        last = hist.iloc[-1]
        price = float(last["Close"])
        daily = t.history(period="1mo", interval="1d", auto_adjust=False).dropna(subset=["Close"])
        quote_date = hist.index[-1].date()
        prior = daily[daily.index.date < quote_date]
        if prior.empty:
            raise HTTPException(502, "Previous trading day close unavailable")
        previous = float(prior.iloc[-1]["Close"])
        info = {}
        try:
            fast = t.fast_info
            currency = fast.get("currency", None)
        except Exception:
            currency = None
        return {
            "symbol": symbol, "price": price, "previous": previous,
            "change": price-previous,
            "changePct": ((price-previous)/previous*100) if previous else 0,
            "currency": currency or ("SEK" if symbol.endswith(".ST") else "USD"),
            "timestamp": int(hist.index[-1].timestamp()),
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
