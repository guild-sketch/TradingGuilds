-- Phase 4b: market data for the bar replay. Minute bars exported from NinjaTrader are
-- stored gzipped in a private bucket under <user_id>/..., with one row per upload here.
-- The data stays private: it is from your own data feed, for your own use.
--
-- Safe to run more than once.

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

notify pgrst, 'reload schema';

-- Should print one row: bar_sets | ok
select 'bar_sets' as "table", case when to_regclass('public.bar_sets') is not null then 'ok' else 'MISSING' end as status;
