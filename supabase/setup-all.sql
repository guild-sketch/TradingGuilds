-- Trading Guild: the whole database in one script (migrations 0001 to 0011). It is kept up to
-- date as new migrations are added, so this is the only file you need to run.
-- Safe to run more than once and in any state, including a project that already has some or
-- all of it: tables, columns, policies and triggers are only created when missing, and
-- starter rows are skipped when they already exist. Nothing is deleted.
-- Paste all of it into Supabase > SQL Editor and press Run.

-- ===== 0001: trading journal =====
-- Every table is owner-only via row-level security: the database itself refuses to return
-- rows that are not the signed-in user's.

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  firm text,              -- e.g. 'Personal', 'Arctic Funding'
  platform text default 'NinjaTrader',
  max_contracts int,      -- prop firm limits, optional
  max_loss numeric,
  created_at timestamptz not null default now()
);

create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  account_id uuid references public.accounts on delete set null,
  instrument text not null check (instrument in ('MES', 'MNQ')),
  direction text not null check (direction in ('long', 'short')),
  contracts int not null check (contracts > 0),
  entry_time timestamptz not null,
  entry_price numeric not null,
  stop_price numeric,
  target_price numeric,
  fees numeric not null default 0,
  -- Fractal model context
  htf_bias text check (htf_bias in ('bullish', 'bearish', 'neutral')),
  timeframe_pair text,    -- e.g. '4H → 15m'
  session text,           -- e.g. 'NY AM'
  entry_candle text check (entry_candle in ('C3', 'C4', 'other')),
  checklist jsonb not null default '{}'::jsonb,  -- { checklist_item_id: true/false }
  followed_plan boolean,
  emotions text[] not null default '{}',
  mistakes text[] not null default '{}',
  notes text,
  is_backtest boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trade_exits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  trade_id uuid not null references public.trades on delete cascade,
  exit_time timestamptz,
  exit_price numeric not null,
  contracts int not null check (contracts > 0)
);

create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null,
  position int not null default 0,
  active boolean not null default true
);

create table if not exists public.trade_screenshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  trade_id uuid not null references public.trades on delete cascade,
  storage_path text not null,
  caption text,
  created_at timestamptz not null default now()
);

create index if not exists trades_user_id_entry_time_idx on public.trades (user_id, entry_time desc);
create index if not exists trade_exits_trade_id_idx on public.trade_exits (trade_id);
create index if not exists trade_screenshots_trade_id_idx on public.trade_screenshots (trade_id);

-- At most 3 exits per trade, and never more contracts out than in.
create or replace function public.check_trade_exits() returns trigger language plpgsql as $$
declare n int; total int; size int;
begin
  select count(*), coalesce(sum(contracts), 0) into n, total
    from public.trade_exits where trade_id = new.trade_id and id <> new.id;
  select contracts into size from public.trades where id = new.trade_id;
  if size is null then raise exception 'Trade not found'; end if;
  if n + 1 > 3 then raise exception 'A trade can have at most 3 exits'; end if;
  if total + new.contracts > size then raise exception 'Exits exceed trade size'; end if;
  return new;
end $$;
drop trigger if exists trade_exits_limit on public.trade_exits;
create trigger trade_exits_limit before insert or update on public.trade_exits
  for each row execute function public.check_trade_exits();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists trades_updated_at on public.trades;
create trigger trades_updated_at before update on public.trades
  for each row execute function public.touch_updated_at();

-- Row-level security: owner only, on every table.
do $$
declare t text;
begin
  foreach t in array array['accounts','trades','trade_exits','checklist_items','trade_screenshots'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format(
      'create policy "owner only" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Private screenshot bucket; files live under <user_id>/...
insert into storage.buckets (id, name, public) values ('screenshots', 'screenshots', false)
  on conflict (id) do nothing;
-- storage.objects belongs to Supabase, so the policy is only added when missing, never dropped.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'own screenshots') then
    create policy "own screenshots" on storage.objects for all to authenticated
      using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text)
      with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;

-- New users start with the TTrades Fractal Model checklist (editable) and one account.
create or replace function public.seed_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.checklist_items (user_id, label, position) values
    (new.id, 'Higher-timeframe bias set and timeframe pairing chosen', 1),
    (new.id, 'HTF swing point formed', 2),
    (new.id, 'Candle 2 identified (time and level)', 3),
    (new.id, 'Entry on C3 or C4 continuation', 4),
    (new.id, 'Lower-timeframe confirmation of entry', 5),
    (new.id, 'Inside my session / time window', 6);
  insert into public.accounts (user_id, name, firm) values (new.id, 'Main', 'Personal');
  return new;
end $$;
-- auth.users belongs to Supabase too: add the trigger only when it isn't there.
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'on_auth_user_created' and tgrelid = 'auth.users'::regclass) then
    create trigger on_auth_user_created after insert on auth.users
      for each row execute function public.seed_new_user();
  end if;
end $$;

-- Table privileges. Newer Supabase projects don't grant these automatically on tables
-- created in the SQL editor ("permission denied"). Only signed-in users get access, and
-- RLS above still limits them to their own rows. Named tables only, so the public
-- resource guide's read access for visitors is left alone.
grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.accounts, public.trades, public.trade_exits, public.checklist_items, public.trade_screenshots
  to authenticated;
revoke all
  on public.accounts, public.trades, public.trade_exits, public.checklist_items, public.trade_screenshots
  from anon;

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

-- ===== 0007: backtest sessions =====
-- One study per session; its trades are ordinary trades with is_backtest and a link back.
-- Deleting a session deletes its trades.

create table if not exists public.backtest_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  hypothesis text,                -- what this session is testing
  instrument text check (instrument in ('MES', 'MNQ')),  -- null means both
  period_start date,              -- the market dates replayed, not the days you sat down
  period_end date,
  replay_tool text,               -- e.g. 'NinjaTrader Playback'
  status text not null default 'open' check (status in ('open', 'done')),
  conclusion text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (period_start is null or period_end is null or period_end >= period_start)
);

drop trigger if exists backtest_sessions_updated_at on public.backtest_sessions;
create trigger backtest_sessions_updated_at before update on public.backtest_sessions
  for each row execute function public.touch_updated_at();

alter table public.backtest_sessions enable row level security;
drop policy if exists "owner only" on public.backtest_sessions;
create policy "owner only" on public.backtest_sessions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.backtest_sessions to authenticated;
revoke all on public.backtest_sessions from anon;

-- The link from a trade to its session. The key includes user_id, so a trade can only
-- ever point at a session owned by the same person.
alter table public.trades add column if not exists backtest_session_id uuid;
alter table public.trades drop constraint if exists trades_backtest_session_fk;
alter table public.trades add constraint trades_backtest_session_fk
  foreign key (backtest_session_id, user_id) references public.backtest_sessions (id, user_id) on delete cascade;
alter table public.trades drop constraint if exists trades_session_is_backtest;
alter table public.trades add constraint trades_session_is_backtest
  check (backtest_session_id is null or is_backtest);
create index if not exists trades_backtest_session_idx
  on public.trades (backtest_session_id) where backtest_session_id is not null;

-- ===== 0008: market data for the bar replay =====
-- Minute bars from NinjaTrader, stored gzipped in a private bucket, one row per upload.

create table if not exists public.bar_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  instrument text not null check (instrument in ('MES', 'MNQ')),
  label text not null check (char_length(label) between 1 and 120),
  first_bar timestamptz not null,
  last_bar timestamptz not null,
  bar_count int not null check (bar_count > 0),
  storage_path text not null,
  created_at timestamptz not null default now()
);

alter table public.bar_sets enable row level security;
drop policy if exists "owner only" on public.bar_sets;
create policy "owner only" on public.bar_sets for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.bar_sets to authenticated;
revoke all on public.bar_sets from anon;

-- Private bucket; files live under <user_id>/...
insert into storage.buckets (id, name, public) values ('market-data', 'market-data', false)
  on conflict (id) do nothing;
-- storage.objects belongs to Supabase, so the policy is only added when missing, never dropped.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'own market data') then
    create policy "own market data" on storage.objects for all to authenticated
      using (bucket_id = 'market-data' and (storage.foldername(name))[1] = (select auth.uid())::text)
      with check (bucket_id = 'market-data' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;

-- ===== 0009: prop-firm rules on accounts =====
-- For the size calculator and the account tracker. Every rule is optional.

alter table public.accounts
  add column if not exists phase text not null default 'personal',
  add column if not exists starting_balance numeric,
  add column if not exists profit_target numeric,
  add column if not exists drawdown_type text,
  add column if not exists drawdown_locks boolean not null default false,
  add column if not exists daily_loss_limit numeric,
  add column if not exists consistency_pct numeric,
  add column if not exists close_by time,
  add column if not exists fee_per_contract numeric,
  add column if not exists payout_days int,
  add column if not exists payout_day_min numeric,
  add column if not exists payout_buffer numeric,
  add column if not exists payout_max numeric,
  add column if not exists rules_source text,
  add column if not exists rules_checked_on date;

-- max_contracts and max_loss came with 0001; they now count micro contracts and dollars.
alter table public.accounts drop constraint if exists accounts_rules_check;
alter table public.accounts add constraint accounts_rules_check check (
  char_length(name) between 1 and 80
  and phase in ('personal', 'challenge', 'funded')
  and (starting_balance is null or starting_balance > 0)
  and (profit_target is null or profit_target > 0)
  and (max_loss is null or (max_loss > 0 and starting_balance is not null))
  and (max_contracts is null or max_contracts > 0)
  and (drawdown_type is null or (drawdown_type in ('trailing_intraday', 'trailing_eod', 'static') and max_loss is not null))
  and (daily_loss_limit is null or daily_loss_limit > 0)
  and (consistency_pct is null or (consistency_pct > 0 and consistency_pct <= 100))
  and (fee_per_contract is null or fee_per_contract >= 0)
  and (payout_days is null or payout_days > 0)
  and (payout_day_min is null or payout_day_min >= 0)
  and (payout_buffer is null or payout_buffer >= 0)
  and (payout_max is null or payout_max > 0)
);

-- Owner-only access for accounts was set up in 0001; repeat the grant so this file stands alone.
grant select, insert, update, delete on public.accounts to authenticated;
revoke all on public.accounts from anon;

-- ===== 0010: open sign-ups =====
-- Only site admins can change the shared Resources page; users can delete their own account.
-- The first account on the project becomes the admin while there is none yet.

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
drop policy if exists "see own admin row" on public.app_admins;
create policy "see own admin row" on public.app_admins for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.app_admins to authenticated;
revoke all on public.app_admins from anon;

insert into public.app_admins (user_id)
  select id from auth.users
  where not exists (select 1 from public.app_admins)
  order by created_at
  limit 1
on conflict do nothing;

create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.app_admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Shared pages: anyone can read; only admins can write.
do $$
declare t text;
begin
  foreach t in array array['resources', 'glossary_terms'] loop
    execute format('drop policy if exists "owner insert" on public.%I', t);
    execute format('drop policy if exists "owner update" on public.%I', t);
    execute format('drop policy if exists "owner delete" on public.%I', t);
    execute format('drop policy if exists "admin insert" on public.%I', t);
    execute format('drop policy if exists "admin update" on public.%I', t);
    execute format('drop policy if exists "admin delete" on public.%I', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated
      with check ((select public.is_admin()) and (select auth.uid()) = user_id)', t);
    execute format('create policy "admin update" on public.%I for update to authenticated
      using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated
      using ((select public.is_admin()))', t);
  end loop;
end $$;

-- Deletes the caller's account. Every table's user_id cascades from auth.users, so all of their
-- rows go with it. Supabase refuses while the user still owns storage files, so the app removes
-- those first. The admin account can't delete itself here, so the shared pages keep an owner.
create or replace function public.delete_my_account() returns void
  language plpgsql security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from public.app_admins where user_id = uid) then
    raise exception 'The site admin account can''t be deleted from the app';
  end if;
  delete from auth.users where id = uid;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ===== 0011: storage limits =====
-- Storage limits. Supabase's free plan has 1 GB of file storage for the whole project, and the
-- upload size checks in the browser are only a courtesy, so the database enforces them:
--  * each file: screenshots up to 10 MB, market-data files up to 50 MB (they are stored gzipped);
--  * each member: 100 MB in total across both buckets. The site admin has no total cap.
-- A member at the cap can still delete files; only new uploads are refused.
--
-- Safe to run more than once. To change the cap, edit storage_quota() and run this again.

create or replace function public.storage_quota() returns bigint
  language sql immutable set search_path = ''
as $$ select 100::bigint * 1024 * 1024 $$;
grant execute on function public.storage_quota() to authenticated;

-- Bytes the signed-in member's files take up, in both buckets.
create or replace function public.my_storage_used() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0)::bigint
  from storage.objects o
  where o.bucket_id in ('screenshots', 'market-data')
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
$$;
revoke all on function public.my_storage_used() from public, anon;
grant execute on function public.my_storage_used() to authenticated;

-- True while the signed-in member may upload more.
create or replace function public.storage_quota_ok() returns boolean
  language sql stable security definer set search_path = ''
as $$ select public.is_admin() or public.my_storage_used() < public.storage_quota() $$;
revoke all on function public.storage_quota_ok() from public, anon;
grant execute on function public.storage_quota_ok() to authenticated;

-- A restrictive policy is ANDed with the existing "own screenshots" and "own market data"
-- policies, so uploads must pass both. storage.objects belongs to Supabase: add it only when
-- missing, never drop it.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'member storage quota') then
    create policy "member storage quota" on storage.objects as restrictive for insert to authenticated
      with check (bucket_id not in ('screenshots', 'market-data') or (select public.storage_quota_ok()));
  end if;
end $$;

-- Per-file size limits on the buckets. If Supabase refuses the change here, set them by hand in
-- Storage > the bucket > Edit bucket; everything else still applies.
do $$ begin
  update storage.buckets set file_size_limit = 10 * 1024 * 1024 where id = 'screenshots';
  update storage.buckets set file_size_limit = 50 * 1024 * 1024 where id = 'market-data';
exception when others then
  raise notice 'Could not set bucket file size limits (%). Set them in Storage > Edit bucket.', sqlerrm;
end $$;

-- Tell the API about the new tables straight away.
notify pgrst, 'reload schema';

-- Check: every row should say "ok".
select t as "part", case when ok then 'ok' else 'MISSING' end as status
from (values
  ('trades', to_regclass('public.trades') is not null),
  ('trade_exits', to_regclass('public.trade_exits') is not null),
  ('checklist_items', to_regclass('public.checklist_items') is not null),
  ('trade_screenshots', to_regclass('public.trade_screenshots') is not null),
  ('csv import columns', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'trades' and column_name = 'external_key')),
  ('resources', to_regclass('public.resources') is not null),
  ('glossary_terms', to_regclass('public.glossary_terms') is not null),
  ('playbooks', to_regclass('public.playbooks') is not null),
  ('playbook_examples', to_regclass('public.playbook_examples') is not null),
  ('daily_reviews', to_regclass('public.daily_reviews') is not null),
  ('backtest_sessions', to_regclass('public.backtest_sessions') is not null),
  ('trades.backtest_session_id', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'trades' and column_name = 'backtest_session_id')),
  ('bar_sets', to_regclass('public.bar_sets') is not null),
  ('market-data storage', exists (select 1 from storage.buckets where id = 'market-data')),
  ('account rules', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'consistency_pct')),
  ('site admin (if missing: sign up, then run this again)', exists (select 1 from public.app_admins)),
  ('delete my account', to_regprocedure('public.delete_my_account()') is not null),
  ('storage limits', exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'member storage quota'))
) as c(t, ok);
