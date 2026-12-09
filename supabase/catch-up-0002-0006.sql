-- Trading Guild: catch-up for everything after the original journal setup (0002 to 0006).
-- Safe to run more than once and in any state: tables, policies and triggers are created
-- only if missing, and starter rows are skipped when they already exist. Nothing is deleted.
-- Paste all of it into Supabase > SQL Editor and press Run.

-- ===== 0002: CSV import tracking =====
-- Track where a trade came from so CSV re-imports don't create duplicates.
alter table public.trades add column if not exists source text not null default 'manual';
alter table public.trades add column if not exists external_key text;
create unique index if not exists trades_user_external_key on public.trades (user_id, external_key)
  where external_key is not null;

-- ===== 0003: resource guide and glossary =====
-- Phase 2: public resource guide (YouTube channels/videos, links) and glossary.
-- Anyone can read; only the signed-in owner can add, edit or delete.

create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('channel', 'video', 'link')),
  url text not null,
  title text,            -- optional override; videos fill in from YouTube when empty
  author text,
  topic text not null default 'General',
  note text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.glossary_terms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  term text not null,
  definition text not null,
  position int not null default 0
);

do $$
declare t text;
begin
  foreach t in array array['resources', 'glossary_terms'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "public read" on public.%I', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
    execute format('drop policy if exists "owner insert" on public.%I', t);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('drop policy if exists "owner update" on public.%I', t);
    execute format('create policy "owner update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('drop policy if exists "owner delete" on public.%I', t);
    execute format('create policy "owner delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

grant select on public.resources, public.glossary_terms to anon;
grant select, insert, update, delete on public.resources, public.glossary_terms to authenticated;

-- Starter content, owned by the first (only) user. Edit or delete it from the site.
do $$
declare owner uuid := (select id from auth.users order by created_at limit 1);
begin
  if owner is null then return; end if;

  -- Only seed an empty guide, so starter rows you've deleted on the site don't come back.
  if not exists (select 1 from public.resources) then
  insert into public.resources (user_id, kind, url, title, author, topic, note, position)
  select v.* from (values
    (owner, 'channel', 'https://www.youtube.com/@ttrades_edu', 'TTrades', 'TTrades', 'Fractal model', 'Home of the fractal model (TTFM). Start with the fundamentals playbook.', 1),
    (owner, 'video', 'https://www.youtube.com/watch?v=TNybDCtwBnc', 'TTrades Playbook | Fractal Model Fundamentals (TTFM)', 'TTrades', 'Fractal model', null, 2),
    (owner, 'video', 'https://www.youtube.com/watch?v=yiuFUp0kFz8', 'How To Start Day Trading In 2026 [Full Tutorial]', 'TJR', 'Getting started', null, 10),
    (owner, 'video', 'https://www.youtube.com/watch?v=8LRQIDAzyv8', 'Trading Explained For Complete Beginners - In 17 Minutes', 'Jason Graystone', 'Getting started', null, 11),
    (owner, 'video', 'https://www.youtube.com/watch?v=j3684ELatt0', 'How To Day Trade: The Ultimate Beginner Guide', 'TradingLab', 'Getting started', null, 12),
    (owner, 'video', 'https://www.youtube.com/watch?v=m4WOwgUMQuc', 'The BEST Candlestick Pattern Guide You''ll EVER FIND', 'Data Trader', 'Price action', null, 20),
    (owner, 'video', 'https://www.youtube.com/watch?v=gOOgSVOELnM', 'How To ACURATELY Find a Daily Bias Everyday', 'Hudson Shaffer', 'Bias and sessions', null, 30),
    (owner, 'video', 'https://www.youtube.com/watch?v=FsGRDsouWXk', 'EXPOSING my Asia Session Strategy', 'kbtrades', 'Bias and sessions', null, 31),
    (owner, 'video', 'https://www.youtube.com/watch?v=Xpbz3ppWV8k', null, null, 'More to watch', null, 40),
    (owner, 'video', 'https://www.youtube.com/watch?v=J0w-GEGsHtk', null, null, 'More to watch', null, 41)
  ) as v(user_id, kind, url, title, author, topic, note, position)
  where not exists (select 1 from public.resources r where r.url = v.url);
  end if;

  if not exists (select 1 from public.glossary_terms) then
  insert into public.glossary_terms (user_id, term, definition, position)
  select v.* from (values
    (owner, 'HTF / LTF', 'Higher timeframe and lower timeframe. The HTF sets the bias and the target; the LTF is where the entry is timed.', 1),
    (owner, 'Timeframe pairing', 'The HTF candle being traded matched with the LTF chart used to execute it, for example a 4H candle traded from the 15m chart.', 2),
    (owner, 'Swing point', 'A candle whose high (or low) is beyond the candles on either side of it. Price has to form one before a reversal is in play.', 3),
    (owner, 'Candle 2 (C2)', 'The HTF candle expected to cause the reversal. Marking its time and level is the first job of the model.', 4),
    (owner, 'C3 / C4', 'The continuation candles after Candle 2. Entries are taken as C3 or C4 develops.', 5),
    (owner, 'Liquidity sweep', 'Price trading through an obvious prior high or low, taking the resting orders there, before reversing.', 6),
    (owner, 'Red-folder news', 'High-impact scheduled releases such as CPI, NFP and FOMC. Spreads widen and price can jump; stand aside around them.', 7),
    (owner, 'R-multiple', 'Profit or loss divided by the amount risked. A trade that makes twice its risk is +2R; a full stop-out is -1R.', 8)
  ) as v(user_id, term, definition, position)
  where not exists (select 1 from public.glossary_terms g where g.term = v.term);
  end if;
end $$;

-- ===== 0004: more resources =====
-- More starter resources: creator channels, two more videos, and CME/Topstep reading.
-- Safe to run twice: rows whose URL already exists are skipped.
do $$
declare owner uuid := (select id from auth.users order by created_at limit 1);
begin
  if owner is null then return; end if;
  -- Already added before? Then skip, so anything you've deleted since stays deleted.
  if exists (select 1 from public.resources where url in (
    'https://www.youtube.com/watch?v=CqMIh-Vvhbg', 'https://www.youtube.com/watch?v=z6dum9NZKTs',
    'https://www.youtube.com/channel/UCGHBUXjDCeiIXNdKR0HUZnA', 'https://www.youtube.com/channel/UCcNF8uo5xFNPf4vGg3W3NaA',
    'https://www.cmegroup.com/education/courses/understanding-micro-futures-contracts-at-cme-group')) then return; end if;

  insert into public.resources (user_id, kind, url, title, author, topic, note, position)
  select owner, v.kind, v.url, v.title, v.author, v.topic, v.note, v.position
  from (values
    ('video',   'https://www.youtube.com/watch?v=CqMIh-Vvhbg', 'Intro To TTrades Fractal Model [Indicator & Settings]', 'TTrades', 'Fractal model', 'Sets up the fractal model indicator so the setups are marked on your chart.', 3),
    ('video',   'https://www.youtube.com/watch?v=z6dum9NZKTs', 'Risk Management Protocol for Futures Prop Firms', 'Tanja Trades', 'Risk and prop firms', 'Position sizing and risk tiers for funded futures accounts.', 25),
    ('link',    'https://www.topstep.com/blog/risk-management-for-day-traders', 'Risk management for new day traders', 'Topstep', 'Risk and prop firms', null, 26),
    ('link',    'https://www.cmegroup.com/education/videos/micro-e-mini-futures-overview.html', 'Micro E-mini futures overview (video)', 'CME Group', 'Futures basics', 'Straight from the exchange: what the micro contracts are and how they trade.', 50),
    ('link',    'https://www.cmegroup.com/education/courses/understanding-micro-futures-contracts-at-cme-group', 'Understanding Micro futures contracts (free course)', 'CME Group', 'Futures basics', null, 51),
    ('link',    'https://www.cmegroup.com/education/courses/building-a-trade-plan/keep-a-trade-log', 'Building a trade plan: keep a trade log', 'CME Group', 'Futures basics', 'Why the journal on this site matters.', 52),
    ('channel', 'https://www.youtube.com/channel/UCGHBUXjDCeiIXNdKR0HUZnA', 'TJR', 'TJR', 'Channels to follow', null, 60),
    ('channel', 'https://www.youtube.com/channel/UCMncigsRCmRNJ-WuwnWwjEg', 'Hudson Shaffer', 'Hudson Shaffer', 'Channels to follow', null, 61),
    ('channel', 'https://www.youtube.com/channel/UCHyoJf1L7XckC-EcXie4V-w', 'kbtrades', 'kbtrades', 'Channels to follow', null, 62),
    ('channel', 'https://www.youtube.com/channel/UCwIsRM8qBXobpAnzVJ0c4IQ', 'Data Trader', 'Data Trader', 'Channels to follow', null, 63),
    ('channel', 'https://www.youtube.com/channel/UCCbv0qixG-cyokxEY3kELtg', 'TradingLab', 'TradingLab', 'Channels to follow', null, 64),
    ('channel', 'https://www.youtube.com/channel/UCCDu1S_OmR5XtM-AzL-_U1Q', 'Jason Graystone', 'Jason Graystone', 'Channels to follow', null, 65),
    ('channel', 'https://www.youtube.com/channel/UCcNF8uo5xFNPf4vGg3W3NaA', 'Tanja Trades', 'Tanja Trades', 'Channels to follow', null, 66)
  ) as v(kind, url, title, author, topic, note, position)
  where not exists (select 1 from public.resources r where r.url = v.url);
end $$;

-- ===== 0005: playbook =====
-- Phase 3a: private playbook (one per user), risk limits, and A+ example screenshots.

create table if not exists public.playbooks (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  name text not null default 'My playbook',
  setup text,
  entry_rules text,
  invalidation text,
  management text,
  sessions text,
  no_trade text,
  max_risk_per_trade numeric check (max_risk_per_trade is null or max_risk_per_trade > 0),
  max_daily_loss numeric check (max_daily_loss is null or max_daily_loss > 0),
  max_trades_per_day int check (max_trades_per_day is null or max_trades_per_day > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.playbook_examples (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  storage_path text not null,
  caption text,
  created_at timestamptz not null default now()
);

drop trigger if exists playbooks_updated_at on public.playbooks;
create trigger playbooks_updated_at before update on public.playbooks
  for each row execute function public.touch_updated_at();

do $$
declare t text;
begin
  foreach t in array array['playbooks', 'playbook_examples'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format(
      'create policy "owner only" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

grant select, insert, update, delete on public.playbooks, public.playbook_examples to authenticated;
revoke all on public.playbooks, public.playbook_examples from anon;

-- ===== 0006: daily reviews =====
-- Phase 3b: one review per trading day. A pre-market plan before the session and a
-- post-session review after it. Trades and rule-break flags are worked out from the
-- trades table, so they are not stored here.

create table if not exists public.daily_reviews (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  -- Before the session
  bias text check (bias in ('bullish', 'bearish', 'neutral')),
  key_levels text,
  plan text,
  readiness smallint check (readiness between 1 and 5),
  -- After the session
  went_well text,
  to_improve text,
  lesson text,
  grade text check (grade in ('A', 'B', 'C', 'D', 'F')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

drop trigger if exists daily_reviews_updated_at on public.daily_reviews;
create trigger daily_reviews_updated_at before update on public.daily_reviews
  for each row execute function public.touch_updated_at();

alter table public.daily_reviews enable row level security;
drop policy if exists "owner only" on public.daily_reviews;
create policy "owner only" on public.daily_reviews for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.daily_reviews to authenticated;
revoke all on public.daily_reviews from anon;

-- Tell the API about the new tables straight away.
notify pgrst, 'reload schema';

-- Check: every row should say "ok".
select t as "table", case when to_regclass('public.' || t) is not null then 'ok' else 'MISSING' end as status
from unnest(array['trades', 'resources', 'glossary_terms', 'playbooks', 'playbook_examples', 'daily_reviews']) as t;
