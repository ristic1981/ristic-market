
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
import yfinance as yf
import pandas as pd
import time
import math
import os, json, sqlite3, secrets, threading, re
from urllib.parse import urlparse
from pydantic import BaseModel
from pywebpush import webpush, WebPushException
from datetime import datetime, timezone
import exchange_calendars as xcals
from functools import lru_cache

ROOT = Path(__file__).parent
app = FastAPI(title="Ristic Market API")
# Private deployment: fail closed until the owner sets a strong password in Render.
import base64, hmac
@app.middleware("http")
async def private_access(request: Request, call_next):
    password = os.getenv("RISTIC_PRIVATE_PASSWORD", "")
    if len(password) < 16:
        return PlainTextResponse("Private service: owner configuration required.", status_code=503, headers={"Cache-Control":"no-store"})
    auth = request.headers.get("authorization","")
    valid = False
    if auth.startswith("Basic "):
        try:
            raw = base64.b64decode(auth[6:],validate=True)
            user, supplied = raw.split(b":",1)
            valid = hmac.compare_digest(user,b"ristic") & hmac.compare_digest(supplied,password.encode())
        except (ValueError, UnicodeError):
            pass
    if not valid:
        return PlainTextResponse("Private Ristic Market",status_code=401,headers={"WWW-Authenticate":'Basic realm="Ristic Market", charset="UTF-8"',"Cache-Control":"no-store"})
    response = await call_next(request)
    response.headers["Cache-Control"]="private, no-store"
    return response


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
        daily_fallback = hist.empty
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
        timestamp_kind = "daily_bar" if daily_fallback else "bar"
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
            "ageSeconds": max(0,int(time.time())-timestamp),
            "realtimeVerified": False,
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

@app.get("/api/analysis/{symbol:path}")
def analysis(symbol: str):
    symbol = symbol.strip().upper()
    if not symbol or len(symbol)>30:
        raise HTTPException(400,"Invalid symbol")
    return cached_analysis(symbol, int(time.time()//900))

@lru_cache(maxsize=128)
def cached_analysis(symbol, bucket):
    try:
        h = yf.Ticker(symbol).history(period="2y", interval="1d", auto_adjust=True)
        c = h["Close"].dropna()
        if len(c)<2:
            raise ValueError("Insufficient history")
        delta = c.diff()
        def wilder(v):
            out = pd.Series(float("nan"), index=v.index)
            if len(v)>14:
                out.iloc[14] = v.iloc[1:15].mean()
                for i in range(15,len(v)):
                    out.iloc[i] = (out.iloc[i-1]*13+v.iloc[i])/14
            return out
        gain = wilder(delta.clip(lower=0))
        loss = wilder(-delta.clip(upper=0))
        rsi = 100-100/(1+gain/loss)
        rsi = rsi.mask((gain==0)&(loss==0),50)
        macd = c.ewm(span=12,adjust=False,min_periods=12).mean()-c.ewm(span=26,adjust=False,min_periods=26).mean()
        signal = macd.ewm(span=9,adjust=False,min_periods=9).mean()
        frame = pd.DataFrame({"close":c,"ma50":c.rolling(50).mean(),"ma200":c.rolling(200).mean(),"rsi":rsi,"macd":macd,"signal":signal})
        return {"symbol":symbol,"points":[{"date":str(i.date()),**{k:float(v) if math.isfinite(v) else None for k,v in row.items()}} for i,row in frame.tail(252).iterrows()]}
    except Exception:
        raise HTTPException(502,"Historical data unavailable")

@app.get("/api/company-events/{symbol:path}")
def company_events(symbol: str):
    symbol = symbol.strip().upper()
    if not symbol or len(symbol)>30:
        raise HTTPException(400,"Invalid symbol")
    return cached_events(symbol, int(time.time()//1800))

@lru_cache(maxsize=128)
def cached_events(symbol, bucket):
    t = yf.Ticker(symbol)
    news, dates = [], []
    news_ok, calendar_ok = False, False
    try:
        for item in t.get_news(count=8):
            c = item.get("content") or item
            url = (c.get("canonicalUrl") or {}).get("url") or (c.get("clickThroughUrl") or {}).get("url") or c.get("link")
            if c.get("title") and isinstance(url,str) and url.startswith("https://"):
                news.append({"title":c["title"],"url":url,"publisher":(c.get("provider") or {}).get("displayName") or c.get("publisher"),"published":c.get("pubDate") or c.get("providerPublishTime")})
        news_ok = True
    except Exception:
        pass
    try:
        cal = t.calendar or {}
        for d in cal.get("Earnings Date",[]) or []:
            day = pd.Timestamp(d).date()
            if day >= datetime.now(timezone.utc).date():
                dates.append(str(day))
        calendar_ok = True
    except Exception:
        pass
    return {"news":news,"earnings":sorted(set(dates)),"newsAvailable":news_ok,"calendarAvailable":calendar_ok}

@app.get("/api/disclosures/{symbol:path}")
def disclosures(symbol: str):
    symbol = symbol.strip().upper()
    if not symbol or len(symbol)>30:
        raise HTTPException(400,"Invalid symbol")
    return cached_disclosures(symbol,int(time.time()//3600))

@lru_cache(maxsize=128)
def cached_disclosures(symbol,bucket):
    t = yf.Ticker(symbol)
    result = {"dividends":[],"insiders":[],"upcoming":{},"source":"Yahoo Finance"}
    try:
        h = t.history(period="1y",auto_adjust=False)
        result["dividends"] = [{"date":str(i.date()),"amount":float(v)} for i,v in h["Dividends"].items() if math.isfinite(v) and v>0]
    except Exception:
        pass
    try:
        for k in ("Dividend Date","Ex-Dividend Date"):
            v = (t.calendar or {}).get(k)
            if v is not None and not pd.isna(v):
                result["upcoming"][k] = str(pd.Timestamp(v).date())
    except Exception:
        pass
    try:
        for _,row in t.insider_transactions.head(15).iterrows():
            result["insiders"].append({k:str(row[k]) for k in ("Start Date","Insider","Position","Transaction","Shares","Value","Text") if k in row and pd.notna(row[k])})
    except Exception:
        pass
    return result

@app.get("/api/fx")
def fx():
    return cached_fx(int(time.time()//900))

@lru_cache(maxsize=32)
def cached_fx(bucket):
    rates = {"SEK":{"rate":1,"timestamp":None}}
    for currency in ("USD","EUR","NOK","DKK","GBP","CHF","CAD","JPY"):
        try:
            h = yf.Ticker(currency+"SEK=X").history(period="5d",interval="1h")["Close"].dropna()
            v = float(h.iloc[-1])
            if math.isfinite(v) and v>0:
                rates[currency] = {"rate":v,"timestamp":int(h.index[-1].timestamp())}
        except Exception:
            pass
    return {"rates":rates,"source":"Yahoo Finance","realtimeVerified":False}

# Background alerts are opt-in and disabled until persistent storage and VAPID are configured.
PUSH_PUBLIC = os.getenv("VAPID_PUBLIC_KEY","")
PUSH_PRIVATE = os.getenv("VAPID_PRIVATE_KEY","")
PUSH_SUBJECT = os.getenv("VAPID_SUBJECT","")
PUSH_DB = os.getenv("PUSH_DB_PATH","")
def push_ready():
    return os.getenv("RISTIC_ENABLE_BACKGROUND_PUSH","") == "1" and bool(PUSH_PUBLIC and PUSH_PRIVATE and PUSH_SUBJECT and PUSH_DB)

def push_db():
    db = sqlite3.connect(PUSH_DB,timeout=10)
    db.execute("CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, symbol TEXT, direction TEXT, price REAL, subscription TEXT, expires INTEGER)")
    return db

class PushAlert(BaseModel):
    symbol: str
    direction: str
    price: float
    subscription: dict

@app.get("/api/push/config")
def push_config():
    return {"enabled":push_ready(),"publicKey":PUSH_PUBLIC if push_ready() else None}

@app.post("/api/push/alerts")
def push_create(a: PushAlert):
    if not push_ready():
        raise HTTPException(503,"Background alerts not configured")
    endpoint = a.subscription.get("endpoint","")
    u = urlparse(endpoint)
    if u.scheme!="https" or u.hostname not in ("fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com") or u.username or u.password or u.port not in (None,443):
        raise HTTPException(400,"Unsupported push endpoint")
    keys = a.subscription.get("keys",{})
    if not all(isinstance(keys.get(k),str) and re.fullmatch(r"[A-Za-z0-9_-]{16,200}",keys[k]) for k in ("auth","p256dh")):
        raise HTTPException(400,"Invalid subscription")
    if not re.fullmatch(r"[A-Z0-9.^=-]{1,30}",a.symbol) or a.direction not in ("above","below") or not math.isfinite(a.price) or a.price<=0:
        raise HTTPException(400,"Invalid alert")
    token = secrets.token_urlsafe(32)
    with push_db() as db:
        db.execute("DELETE FROM alerts WHERE expires<?",(int(time.time()),))
        if db.execute("SELECT COUNT(*) FROM alerts").fetchone()[0]>=500:
            raise HTTPException(429,"Alert capacity reached")
        db.execute("INSERT INTO alerts VALUES (?,?,?,?,?,?)",(token,a.symbol,a.direction,a.price,json.dumps({"endpoint":endpoint,"keys":keys}),int(time.time())+30*86400))
    return {"id":token,"expiresInDays":30}

@app.delete("/api/push/alerts/{token}")
def push_delete(token: str):
    if not push_ready():
        raise HTTPException(503,"Background alerts not configured")
    with push_db() as db:
        db.execute("DELETE FROM alerts WHERE id=?",(token,))
    return {"ok":True}

def push_loop():
    while True:
        try:
            with push_db() as db:
                db.execute("DELETE FROM alerts WHERE expires<?",(int(time.time()),))
                rows=db.execute("SELECT id,symbol,direction,price,subscription FROM alerts").fetchall()
            current={}
            for token,symbol,direction,target,subscription in rows:
                try:
                    if symbol not in current:
                        current[symbol]=quote(symbol)
                    q=current[symbol]
                    if q["timestampKind"]!="bar" or time.time()-q["timestamp"]>1800:
                        continue
                    if not (q["price"]>=target if direction=="above" else q["price"]<=target):
                        continue
                    webpush(subscription_info=json.loads(subscription),data=json.dumps({"title":"Ristic Market","body":f"{symbol}: {q['price']:.2f} {q['currency']} (target {target:g})"}),vapid_private_key=PUSH_PRIVATE,vapid_claims={"sub":PUSH_SUBJECT},timeout=10,ttl=300)
                    with push_db() as db:
                        db.execute("DELETE FROM alerts WHERE id=?",(token,))
                except WebPushException as e:
                    if e.response is not None and e.response.status_code in (404,410):
                        with push_db() as db:
                            db.execute("DELETE FROM alerts WHERE id=?",(token,))
                except Exception:
                    continue
        except Exception:
            pass
        time.sleep(60)

@app.on_event("startup")
def start_push():
    if push_ready():
        with push_db():
            pass
        threading.Thread(target=push_loop,daemon=True).start()

@app.get("/api/health")
def health():
    return {"status":"ok","version":"2.2.2","pushConfigured":push_ready()}

app.mount("/", StaticFiles(directory=ROOT / "static", html=True), name="static")
