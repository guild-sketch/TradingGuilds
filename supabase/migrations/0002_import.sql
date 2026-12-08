-- Track where a trade came from so CSV re-imports don't create duplicates.
alter table public.trades add column if not exists source text not null default 'manual';
alter table public.trades add column if not exists external_key text;
create unique index if not exists trades_user_external_key on public.trades (user_id, external_key)
  where external_key is not null;
