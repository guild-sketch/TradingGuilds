# Trading Journal

A private trade log for MES and MNQ micro futures, built around the fractal model.

- **Next.js** on **Vercel**, **Supabase** for login, Postgres and screenshot storage.
- Every table has row-level security: each user sees only their own trades. No trade data lives in this repo.

## Setup
1. Create a Supabase project and run each file in `supabase/migrations/` in order, in its SQL editor.
2. In Supabase → Authentication, create your user, then turn off public sign-ups.
3. Add the env vars in `.env.example` to the Vercel project (`NEXT_PUBLIC_TIMEZONE` is optional, default America/Phoenix).
4. `npm install && npm run dev`. Tests: `npm test`.

## Features
- Public **Today** page: US economic calendar (Forex Factory weekly feed, cached hourly) in your time zone, plus RSS headlines.
- Public **Resources** guide: YouTube videos and channels (latest uploads via YouTube's feed, no API key), glossary, MES/MNQ specs. Editable from the site when signed in.
- Trade log for MES/MNQ with up to 3 exits, live P&L and R, fractal model checklist, review tags.
- Screenshots per trade (private storage; drop, click or paste).
- NinjaTrader 8 Trades-tab CSV import with duplicate protection and a profit cross-check; CSV export.
- Journal filters: live/backtest, contract, side, wins/losses, timeframe pair, date range.
