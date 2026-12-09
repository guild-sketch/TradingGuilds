-- Phase 3b: one review per trading day. A pre-market plan before the session and a
-- post-session review after it. Trades and rule-break flags are worked out from the
-- trades table, so they are not stored here.

create table public.daily_reviews (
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

create trigger daily_reviews_updated_at before update on public.daily_reviews
  for each row execute function public.touch_updated_at();

alter table public.daily_reviews enable row level security;
create policy "owner only" on public.daily_reviews for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.daily_reviews to authenticated;
revoke all on public.daily_reviews from anon;
