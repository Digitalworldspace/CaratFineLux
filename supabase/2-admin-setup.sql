-- CaratFineLux stock admin (admin.html). Run once, after 1-diamonds-table.sql.
--
-- Logins are rows in the table public.admin_logins, kept in the Table Editor (no Supabase Authentication).
-- To add a login, insert a row with a login_id and a password. To change a password, type the new one over the old one and save.
-- The password is stored scrambled (bcrypt) as soon as it is saved, so it can be changed there but not read back.
--
-- The admin page holds only the public anon key. It changes the stock only through the public.admin_* functions below,
-- and each of them checks the admin's session first. Sessions, sign-in attempts and upload tickets live in the
-- schema cfl_private, which the API does not expose.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists cfl_private;
revoke all on schema cfl_private from public;
grant usage on schema cfl_private to anon, authenticated; -- only for the two storage checks at the end

-- one stock number is one stone, whatever its capital letters
create unique index if not exists diamonds_stock_no_lower on public.diamonds (lower(stock_no));

-- ---------- logins (Table Editor) ----------
create table if not exists public.admin_logins (
  id bigint generated always as identity primary key,
  login_id text not null,
  password text not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists admin_logins_login_id_lower on public.admin_logins (lower(login_id));
comment on table public.admin_logins is 'Logins for the CaratFineLux stock admin (admin.html). Add a row to add a login; delete the row to remove it.';
comment on column public.admin_logins.password is 'Type a password of 8 characters or more and save. It is stored scrambled, so it can be changed here but not read back.';
alter table public.admin_logins enable row level security; -- no policies: the API cannot read or change logins
revoke all on public.admin_logins from anon, authenticated;

-- ---------- private tables ----------
create table if not exists cfl_private.sessions (
  token_hash text primary key,
  login bigint not null references public.admin_logins (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists cfl_private.login_attempts (
  id bigint generated always as identity primary key,
  login_key text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_at on cfl_private.login_attempts (at);
create table if not exists cfl_private.upload_tickets (
  ticket text primary key,
  login bigint not null references public.admin_logins (id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists cfl_private.file_removals (
  path text primary key,
  expires_at timestamptz not null
);
do $do$
declare t text;
begin
  foreach t in array array['sessions', 'login_attempts', 'upload_tickets', 'file_removals'] loop
    execute format('alter table cfl_private.%I enable row level security', t);
    execute format('revoke all on cfl_private.%I from public, anon, authenticated', t);
  end loop;
end $do$;

-- ---------- passwords are scrambled on save; a changed password or login id signs that login out ----------
create or replace function cfl_private.logins_prepare() returns trigger
language plpgsql set search_path = '' as $fn$
begin
  new.login_id := btrim(coalesce(new.login_id, ''));
  if new.login_id = '' then raise exception 'The login id cannot be empty.'; end if;
  if new.password is null or btrim(new.password) = '' then raise exception 'The password cannot be empty.'; end if;
  if tg_op = 'INSERT' or new.password is distinct from old.password then
    if new.password !~ '^\$2[abxy]\$[0-9]{2}\$.{53}$' then
      if length(new.password) < 8 then raise exception 'Use a password of 8 characters or more.'; end if;
      new.password := extensions.crypt(new.password, extensions.gen_salt('bf', 10));
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$fn$;
create or replace trigger admin_logins_prepare before insert or update on public.admin_logins
  for each row execute function cfl_private.logins_prepare();

create or replace function cfl_private.logins_signout() returns trigger
language plpgsql security definer set search_path = '' as $fn$
begin
  if new.password is distinct from old.password or new.login_id is distinct from old.login_id then
    delete from cfl_private.sessions where login = new.id;
  end if;
  return null;
end;
$fn$;
create or replace trigger admin_logins_signout after update on public.admin_logins
  for each row execute function cfl_private.logins_signout();

-- ---------- sessions ----------
create or replace function cfl_private.token_hash(p_token text) returns text
language sql stable set search_path = '' as $fn$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$fn$;

create or replace function cfl_private.login_of(p_token text) returns bigint
language sql stable security definer set search_path = '' as $fn$
  select s.login from cfl_private.sessions s
  where s.token_hash = cfl_private.token_hash(p_token) and s.expires_at > now();
$fn$;

create or replace function cfl_private.require_admin(p_token text) returns bigint
language plpgsql stable security definer set search_path = '' as $fn$
declare v bigint;
begin
  v := cfl_private.login_of(p_token);
  if v is null then raise exception 'Not signed in. Sign in again.' using errcode = '28000'; end if;
  return v;
end;
$fn$;

create or replace function public.admin_sign_in(p_login text, p_password text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  k text := lower(btrim(coalesce(p_login, '')));
  l public.admin_logins;
  ok boolean;
  tok text;
  until timestamptz := now() + interval '30 days';
begin
  delete from cfl_private.login_attempts where at < now() - interval '1 day';
  if (select count(*) from cfl_private.login_attempts a where a.login_key = k and a.at > now() - interval '15 minutes') >= 10
     or (select count(*) from cfl_private.login_attempts a where a.at > now() - interval '5 minutes') >= 300 then
    raise exception 'Too many wrong passwords. Wait 15 minutes, then try again.' using errcode = 'P0001';
  end if;
  select * into l from public.admin_logins a where lower(a.login_id) = k;
  if l.id is null then
    perform extensions.crypt(coalesce(p_password, ''), extensions.gen_salt('bf', 10)); -- the same work as a real check
    ok := false;
  else
    ok := extensions.crypt(coalesce(p_password, ''), l.password) = l.password;
  end if;
  if not ok then
    insert into cfl_private.login_attempts (login_key) values (k);
    return null; -- the page says the login id or the password is wrong
  end if;
  delete from cfl_private.login_attempts a where a.login_key = k;
  delete from cfl_private.sessions s where s.expires_at < now();
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into cfl_private.sessions (token_hash, login, expires_at) values (cfl_private.token_hash(tok), l.id, until);
  return jsonb_build_object('token', tok, 'login_id', l.login_id, 'expires_at', until);
end;
$fn$;

create or replace function public.admin_whoami(p_token text) returns text
language sql stable security definer set search_path = '' as $fn$
  select l.login_id from cfl_private.sessions s join public.admin_logins l on l.id = s.login
  where s.token_hash = cfl_private.token_hash(p_token) and s.expires_at > now();
$fn$;

create or replace function public.admin_sign_out(p_token text) returns void
language sql volatile security definer set search_path = '' as $fn$
  delete from cfl_private.sessions where token_hash = cfl_private.token_hash(p_token);
$fn$;

-- ---------- the stock ----------
create or replace function public.admin_diamonds(p_token text) returns setof public.diamonds
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform cfl_private.require_admin(p_token);
  return query select * from public.diamonds d order by d.id;
end;
$fn$;

-- p_id null adds a stone; otherwise changes the keys given in p_row and keeps the others
create or replace function public.admin_save_diamond(p_token text, p_id bigint, p_row jsonb) returns public.diamonds
language plpgsql volatile security definer set search_path = '' as $fn$
declare r public.diamonds;
begin
  perform cfl_private.require_admin(p_token);
  if p_id is null then
    insert into public.diamonds (stock_no, shape, carat, color, clarity, cut, polish, symmetry, fluorescence, measurements,
      depth_pct, table_pct, ratio, lab, cert_no, cert_url, rap_price, discount_pct, price_per_ct, total_price,
      image_url, video_url, type, location, status, comments, extra, is_active)
    select x.stock_no, x.shape, x.carat, x.color, x.clarity, x.cut, x.polish, x.symmetry, x.fluorescence, x.measurements,
      x.depth_pct, x.table_pct, x.ratio, x.lab, x.cert_no, x.cert_url, x.rap_price, x.discount_pct, x.price_per_ct, x.total_price,
      x.image_url, x.video_url, x.type, x.location, x.status, x.comments, coalesce(x.extra, '{}'::jsonb), coalesce(x.is_active, true)
    from jsonb_populate_record(null::public.diamonds, p_row) x
    returning * into r;
  else
    update public.diamonds d set
      (stock_no, shape, carat, color, clarity, cut, polish, symmetry, fluorescence, measurements,
       depth_pct, table_pct, ratio, lab, cert_no, cert_url, rap_price, discount_pct, price_per_ct, total_price,
       image_url, video_url, type, location, status, comments, extra, is_active) =
      (select x.stock_no, x.shape, x.carat, x.color, x.clarity, x.cut, x.polish, x.symmetry, x.fluorescence, x.measurements,
       x.depth_pct, x.table_pct, x.ratio, x.lab, x.cert_no, x.cert_url, x.rap_price, x.discount_pct, x.price_per_ct, x.total_price,
       x.image_url, x.video_url, x.type, x.location, x.status, x.comments, coalesce(x.extra, '{}'::jsonb), coalesce(x.is_active, true)
       from jsonb_populate_record(d, p_row) x)
    where d.id = p_id
    returning * into r;
    if r.id is null then raise exception 'This stone is no longer in the list. Refresh the page.' using errcode = 'P0002'; end if;
  end if;
  return r;
end;
$fn$;

create or replace function public.admin_set_active(p_token text, p_ids bigint[], p_active boolean) returns setof public.diamonds
language plpgsql volatile security definer set search_path = '' as $fn$
begin
  perform cfl_private.require_admin(p_token);
  return query
    with u as (update public.diamonds d set is_active = coalesce(p_active, true) where d.id = any(coalesce(p_ids, '{}')) returning d.*)
    select * from u;
end;
$fn$;

-- adds and updates stones from a stock file; a stone is matched by its stock number, and only the columns in p_columns change
create or replace function public.admin_import(p_token text, p_rows jsonb, p_columns text[]) returns integer
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  allowed constant text[] := array['shape', 'carat', 'color', 'clarity', 'cut', 'polish', 'symmetry', 'fluorescence', 'measurements',
    'depth_pct', 'table_pct', 'ratio', 'lab', 'cert_no', 'cert_url', 'rap_price', 'discount_pct', 'price_per_ct', 'total_price',
    'image_url', 'video_url', 'type', 'location', 'status', 'comments', 'extra', 'is_active'];
  cols text[];
  ins text;
  sel text;
  upd text;
  n integer;
begin
  perform cfl_private.require_admin(p_token);
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'The rows must be a list.'; end if;
  select coalesce(array_agg(c order by array_position(allowed, c)), '{}') into cols
    from (select distinct c from unnest(coalesce(p_columns, '{}')) c where c = any(allowed)) s;
  select string_agg(format('%I', c), ', ' order by o) into ins from unnest(array['stock_no'] || cols) with ordinality u(c, o);
  select string_agg(case c when 'extra' then 'coalesce(x.extra, ''{}''::jsonb)' when 'is_active' then 'coalesce(x.is_active, true)'
    when 'stock_no' then 'nullif(btrim(x.stock_no), '''')' else format('x.%I', c) end, ', ' order by o) into sel
    from unnest(array['stock_no'] || cols) with ordinality u(c, o);
  select string_agg(format('%I = excluded.%I', c, c), ', ') into upd from unnest(cols) c;
  execute format('insert into public.diamonds (%s) select %s from jsonb_populate_recordset(null::public.diamonds, $1) x '
    'on conflict ((lower(stock_no))) do %s', ins, sel, coalesce('update set ' || upd, 'nothing')) using p_rows;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

-- ---------- photos and videos in the bucket "diamonds" ----------
-- marks files that no stone uses any more as removable for 15 minutes, and returns them
create or replace function cfl_private.release_files(p_paths text[]) returns setof text
language plpgsql volatile security definer set search_path = '' as $fn$
begin
  delete from cfl_private.file_removals where expires_at < now();
  return query
    with wanted as (
      select distinct ltrim(btrim(p), '/') as path from unnest(coalesce(p_paths, '{}')) p
      where p is not null and btrim(p) <> '' and btrim(p) !~* '^(https?:)?//'
    ), free as (
      select w.path from wanted w
      where not exists (select 1 from public.diamonds d
        where w.path in (ltrim(d.image_url, '/'), ltrim(d.video_url, '/'), ltrim(d.cert_url, '/')))
    ), ins as (
      insert into cfl_private.file_removals (path, expires_at)
      select f.path, now() + interval '15 minutes' from free f
      on conflict (path) do update set expires_at = excluded.expires_at
      returning file_removals.path
    )
    select ins.path from ins;
end;
$fn$;

-- deletes stones and returns their uploaded files, now free to remove from the bucket
create or replace function public.admin_delete_diamonds(p_token text, p_ids bigint[]) returns setof text
language plpgsql volatile security definer set search_path = '' as $fn$
declare gone text[];
begin
  perform cfl_private.require_admin(p_token);
  with d as (delete from public.diamonds x where x.id = any(coalesce(p_ids, '{}')) returning x.image_url, x.video_url, x.cert_url)
  select coalesce(array_agg(p), '{}') into gone from d, unnest(array[d.image_url, d.video_url, d.cert_url]) p where p is not null;
  return query select * from cfl_private.release_files(gone);
end;
$fn$;

-- for a replaced or removed photo or video: returns the files no stone uses any more
create or replace function public.admin_release_files(p_token text, p_paths text[]) returns setof text
language plpgsql volatile security definer set search_path = '' as $fn$
begin
  perform cfl_private.require_admin(p_token);
  return query select * from cfl_private.release_files(p_paths);
end;
$fn$;

-- a folder name that the admin page may upload into for 15 minutes
create or replace function public.admin_upload_ticket(p_token text) returns text
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v bigint;
  t text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  v := cfl_private.require_admin(p_token);
  delete from cfl_private.upload_tickets where expires_at < now();
  insert into cfl_private.upload_tickets (ticket, login, expires_at) values (t, v, now() + interval '15 minutes');
  return t;
end;
$fn$;

create or replace function cfl_private.upload_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $fn$
  select exists (select 1 from cfl_private.upload_tickets t where t.ticket = split_part(p_name, '/', 1) and t.expires_at > now());
$fn$;
create or replace function cfl_private.removal_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $fn$
  select exists (select 1 from cfl_private.file_removals r where r.path = p_name and r.expires_at > now());
$fn$;

create policy "Admin page uploads with a ticket" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'diamonds' and cfl_private.upload_ok(name));
create policy "Admin page removes released files" on storage.objects
  for delete to anon, authenticated using (bucket_id = 'diamonds' and cfl_private.removal_ok(name));
create policy "Admin page sees released files" on storage.objects
  for select to anon, authenticated using (bucket_id = 'diamonds' and cfl_private.removal_ok(name));

-- ---------- who may call what ----------
do $do$
declare f text;
begin
  foreach f in array array['cfl_private.token_hash(text)', 'cfl_private.login_of(text)', 'cfl_private.require_admin(text)',
      'cfl_private.release_files(text[])', 'cfl_private.logins_prepare()', 'cfl_private.logins_signout()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['cfl_private.upload_ok(text)', 'cfl_private.removal_ok(text)',
      'public.admin_sign_in(text, text)', 'public.admin_whoami(text)', 'public.admin_sign_out(text)', 'public.admin_diamonds(text)',
      'public.admin_save_diamond(text, bigint, jsonb)', 'public.admin_set_active(text, bigint[], boolean)',
      'public.admin_import(text, jsonb, text[])', 'public.admin_delete_diamonds(text, bigint[])',
      'public.admin_release_files(text, text[])', 'public.admin_upload_ticket(text)'] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $do$;
