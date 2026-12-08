-- Trading journal schema. Every table is owner-only via row-level security:
-- the database itself refuses to return rows that are not the signed-in user's.

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  firm text,              -- e.g. 'Personal', 'Arctic Funding'
  platform text default 'NinjaTrader',
  max_contracts int,      -- prop firm limits, optional
  max_loss numeric,
  created_at timestamptz not null default now()
);

create table public.trades (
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

create table public.trade_exits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  trade_id uuid not null references public.trades on delete cascade,
  exit_time timestamptz,
  exit_price numeric not null,
  contracts int not null check (contracts > 0)
);

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null,
  position int not null default 0,
  active boolean not null default true
);

create table public.trade_screenshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  trade_id uuid not null references public.trades on delete cascade,
  storage_path text not null,
  caption text,
  created_at timestamptz not null default now()
);

create index on public.trades (user_id, entry_time desc);
create index on public.trade_exits (trade_id);
create index on public.trade_screenshots (trade_id);

-- At most 3 exits per trade, and never more contracts out than in.
create function public.check_trade_exits() returns trigger language plpgsql as $$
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
create trigger trade_exits_limit before insert or update on public.trade_exits
  for each row execute function public.check_trade_exits();

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger trades_updated_at before update on public.trades
  for each row execute function public.touch_updated_at();

-- Row-level security: owner only, on every table.
do $$
declare t text;
begin
  foreach t in array array['accounts','trades','trade_exits','checklist_items','trade_screenshots'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "owner only" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Private screenshot bucket; files live under <user_id>/...
insert into storage.buckets (id, name, public) values ('screenshots', 'screenshots', false)
  on conflict (id) do nothing;
create policy "own screenshots" on storage.objects for all to authenticated
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- New users start with the TTrades Fractal Model checklist (editable) and one account.
create function public.seed_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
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
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.seed_new_user();

-- Table privileges. Newer Supabase projects don't grant these automatically on
-- tables created in the SQL editor, which shows up as "permission denied".
-- Only signed-in users get access; RLS above still limits them to their own rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
