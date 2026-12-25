-- CaratFineLux stock admin (admin.html): who may change the stock, and what they may change.
-- Run once after 1-diamonds-table.sql.

-- Admins: Supabase logins that may add, change and delete stones and their photos and videos.
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  added_at timestamptz not null default now()
);
-- Row level security with no policies: only the project owner (dashboard or SQL) can read or change this list.
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$fn$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Stones: admins see hidden stones too and can add, change and delete. The public keeps read-only access to listed stones.
create policy "Admins can read every diamond" on public.diamonds
  for select to authenticated using ((select public.is_admin()));
create policy "Admins can add diamonds" on public.diamonds
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can change diamonds" on public.diamonds
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete diamonds" on public.diamonds
  for delete to authenticated using ((select public.is_admin()));
grant select, insert, update, delete on public.diamonds to authenticated;
do $do$ begin
  execute format('grant usage, select on sequence %s to authenticated', pg_get_serial_sequence('public.diamonds', 'id'));
end $do$;

-- Photos and videos in the public bucket "diamonds": anyone can open them by link; only admins can upload, replace or delete.
create policy "Admins can list diamond media" on storage.objects
  for select to authenticated using (bucket_id = 'diamonds' and (select public.is_admin()));
create policy "Admins can upload diamond media" on storage.objects
  for insert to authenticated with check (bucket_id = 'diamonds' and (select public.is_admin()));
create policy "Admins can replace diamond media" on storage.objects
  for update to authenticated using (bucket_id = 'diamonds' and (select public.is_admin()))
  with check (bucket_id = 'diamonds' and (select public.is_admin()));
create policy "Admins can delete diamond media" on storage.objects
  for delete to authenticated using (bucket_id = 'diamonds' and (select public.is_admin()));

-- To make a login an admin (after creating it under Authentication > Users > Add user):
--   insert into public.admins (user_id, email)
--   select id, email from auth.users where lower(email) = lower('name@example.com')
--   on conflict (user_id) do nothing;
