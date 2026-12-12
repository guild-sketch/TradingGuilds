# Trading Journal

A private trade log for MES and MNQ micro futures, built around the fractal model.

- **Next.js** on **Vercel**, **Supabase** for login, Postgres and screenshot storage.
- Every table has row-level security: each user sees only their own trades. No trade data lives in this repo.

## Setup
1. Create a Supabase project and run each file in `supabase/migrations/` in order, in its SQL editor. (Or run `supabase/setup-all.sql` instead: it sets up every migration in one go, adds only what is missing on a project that is already part-way there, and is safe to re-run. It is kept up to date as migrations are added.)
2. Sign up on the site (visitors land on the sign-up page first; Today, Resources and the legal pages stay public) (or create your user in Supabase → Authentication), then run `setup-all.sql` again: the first account becomes the site owner, who alone can edit Resources and see the ETF map. Set `LEGAL.operator` and `LEGAL.contact` in `src/lib/legal.ts` before opening sign-ups; until then the legal pages show a draft banner.
3. In Supabase → Authentication, allow new users to sign up. The site ships with `EMAIL_SENDING = false` in `src/lib/legal.ts`: turn off "Confirm email" (Sign In / Providers → Email) so new members are signed straight in; there is no password reset by email in this mode. To turn email on later, set up a custom SMTP sender (Supabase's built-in sender only reaches your own team), set the Site URL and add `https://<your-domain>/auth/confirm` to the redirect URLs under URL Configuration, turn "Confirm email" back on, and set `EMAIL_SENDING = true`.
4. Optional bot check: create a free Cloudflare Turnstile widget for your domain, add its site key to Vercel as `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and redeploy, then (only after that deploy is live, or sign-ins break) turn on CAPTCHA in Supabase → Authentication → Bot and Abuse Protection with Turnstile and the widget's secret key.
5. Add the env vars in `.env.example` to the Vercel project (`NEXT_PUBLIC_TIMEZONE` is optional, default America/Phoenix; `FINNHUB_API_KEY` is optional and turns on the ETF market map).
6. `npm install && npm run dev`. Tests: `npm test`.

## Features
- Public **Today** page: US economic calendar (Forex Factory weekly feed, cached hourly) in your time zone, plus RSS headlines.
- Public **Resources** guide: YouTube videos and channels (latest uploads via YouTube's feed, no API key), glossary, MES/MNQ specs. Editable from the site by the site owner.
- Trade log for MES/MNQ with up to 3 exits, live P&L and R, fractal model checklist, review tags.
- Screenshots per trade (private storage; drop, click or paste).
- NinjaTrader 8 Trades-tab CSV import with duplicate protection and a profit cross-check; CSV export.
- Journal filters: live/backtest, contract, side, wins/losses, timeframe pair, date range.
- Private **Playbook**: written rules, risk limits, an editable entry checklist and A+ example charts.
- Private **Daily review**: pre-market plan, post-session review and rule-break flags, on a month calendar shaded by P&L.
- Private **Stats**: equity curve, heat maps (day × time, session × timeframe pair) and breakdowns by plan, setup, mistakes and more.
- Private **Backtest** sessions: one question per session, a fast replay logger (context carries over between setups), results in R with likely ranges, an R curve, breakdowns by candle, bias, checklist and session, and a side-by-side with live trades. Backtest trades stay out of live stats and daily reviews.
- Private **Bar replay**: upload NinjaTrader 1-minute exports (stored gzipped in a private bucket), step or play them bar by bar on a higher and a lower timeframe with nothing ahead of the cursor, and trade from the chart: stops and targets fill automatically (stop first when one minute touches both) and each trade logs to its backtest session. Charts use [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (Apache 2.0).
- Private **Risk**: a size calculator (contracts from entry, stop and risk budget, fees included, held under the playbook's and the account's limits) and an account tracker for prop-firm rules: trailing (intraday or end-of-day) or static max loss, daily loss limit, consistency, contract cap, a daily close-by time and payout days. Includes a preset for Arctic Funding's Futures One Step rules as published on Dec 11, 2026; check the firm's site before relying on it.
- **Accounts for anyone**: sign up with email and password (with an 18+ and terms checkbox; email confirmation and password reset once email is switched on), and an Account page to change the password, download trades as CSV, or delete the account and every file in it. Terms of Use, Privacy Policy and Risk Disclosure pages are linked from every page footer.
- **Storage limits** enforced by the database: 10 MB per screenshot, 50 MB per stored bar file, 100 MB per member in total (the site owner has no cap). Members see their use on the Account page, and can download a JSON backup of everything they've saved.
- Private **Market map** on Today: index, sector and cross-asset ETFs coloured by today's % change (Finnhub free tier, shown only to the site owner because its free data is for personal use).
