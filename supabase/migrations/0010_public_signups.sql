-- Phase 6: opening the site to sign-ups.
--  * Site admins: only they can change the shared Resources page and glossary. Everyone's own
--    journal data stays owner-only, as before.
--  * delete_my_account(): lets a signed-in user delete their own account and, through the
--    cascades, all of their rows. Their files must be removed through the Storage API first.
--
-- Safe to run more than once. The first account on the project becomes the admin, but only
-- while there is no admin yet; if you run this before creating your own account, run it again
-- after you sign up.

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

notify pgrst, 'reload schema';
