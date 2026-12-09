-- Phase 4a: backtest sessions. A session is one study, such as "Do C4 entries in NY AM
-- hold up on MNQ?". Its trades live in the normal trades table with is_backtest = true
-- and a link back to the session, so screenshots, trade editing and the stats page keep
-- working for them. Deleting a session deletes its trades.
--
-- Safe to run more than once.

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

notify pgrst, 'reload schema';

-- Should print one row: backtest_sessions | ok
select 'backtest_sessions' as "table",
  case when exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'trades' and column_name = 'backtest_session_id')
  then 'ok' else 'MISSING' end as status;
