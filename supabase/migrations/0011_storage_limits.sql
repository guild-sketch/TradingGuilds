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
