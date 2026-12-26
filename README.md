
# Ristic Market

A free, installable Progressive Web App (PWA) for Windows and Android.

## Included
- Swedish and US market watchlists
- Auto-refreshing quotes (default 60 seconds; subject to Yahoo Finance availability/delays)
- Custom watchlists, price alerts, portfolio entries
- Interactive price charts (Chart.js)
- Market overview, daily movers, search
- Dark/light theme
- Local browser storage; no account or subscription required

## Important data limitations
The app uses the unofficial Yahoo Finance chart endpoint through a small Python backend (`yfinance`). It is free to use but is not an exchange-authorized real-time feed. Quotes may be delayed, rate-limited, or temporarily unavailable. The app displays the source and update time and must not be used as the sole basis for trading decisions. Alerts are evaluated while the app is open and receiving refreshes; browser background suspension can delay notifications.

## Run locally on Windows
1. Install Python 3.11+ from https://www.python.org/downloads/ (enable "Add Python to PATH").
2. Extract this folder.
3. Double-click `start_windows.bat`.
4. Open http://127.0.0.1:8000 in Edge or Chrome.
5. In Edge/Chrome choose **Install app** / **Add to Home screen** where available.

The backend runs on your PC. Android cannot access a backend running only on your PC when away from home. For Android installation and cross-device use, deploy this folder to an HTTPS host (see below).

## Deploy for Android + Windows installation
Host the app on an HTTPS-capable service you control. The simplest robust setup is a small Python-capable host (Render, Railway, Fly.io, or your own server):
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn server:app --host 0.0.0.0 --port $PORT`
- Set `APP_ORIGIN` to your public HTTPS URL if needed.
- Ensure the host allows outbound HTTPS requests to Yahoo Finance.
Then open the HTTPS URL on Android Chrome and choose **Install app** / **Add to Home screen**. On Windows, open the same URL in Edge/Chrome and choose **Install this site as an app**.

Free hosting tiers may sleep or impose limits. There is no guaranteed free always-on hosting or guaranteed live market feed. The app itself has no subscription or paid API key.

## Symbols
Examples:
- Sweden: `VOLV-B.ST`, `ERIC-B.ST`, `HM-B.ST`, `INVE-B.ST`, `SAND.ST`, `ASSA-B.ST`, `SEB-A.ST`, `NDA-SE.ST`, `ATCO-A.ST`, `AZN.ST`
- US: `AAPL`, `MSFT`, `NVDA`, `TSLA`, `AMZN`, `GOOGL`, `META`, `AMD`, `BRK-B`

Yahoo symbol formats can change. Search uses the Yahoo Finance search endpoint.

## Privacy
Watchlists, alerts, portfolio records, and preferences are stored in the browser's local storage on each device. They do not automatically sync between devices. The quote backend does not require user accounts.
