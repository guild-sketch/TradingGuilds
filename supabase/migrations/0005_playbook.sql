-- Phase 3a: private playbook (one per user), risk limits, and A+ example screenshots.

create table public.playbooks (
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

create table public.playbook_examples (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  storage_path text not null,
  caption text,
  created_at timestamptz not null default now()
);

create trigger playbooks_updated_at before update on public.playbooks
  for each row execute function public.touch_updated_at();

do $$
declare t text;
begin
  foreach t in array array['playbooks', 'playbook_examples'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "owner only" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

grant select, insert, update, delete on public.playbooks, public.playbook_examples to authenticated;
revoke all on public.playbooks, public.playbook_examples from anon;
