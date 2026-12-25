-- CaratFineLux stock list for diamonds.html. Already run in the Supabase project Gems (25 Dec 2026).
-- Anyone can read listed stones; the public (anon) key cannot write.
create table if not exists public.diamonds (
  id bigint generated always as identity primary key,
  stock_no text unique,
  shape text,
  carat numeric,
  color text,
  clarity text,
  cut text,
  polish text,
  symmetry text,
  fluorescence text,
  measurements text,
  depth_pct numeric,
  table_pct numeric,
  ratio numeric,
  lab text,
  cert_no text,
  cert_url text,
  rap_price numeric,
  discount_pct numeric,
  price_per_ct numeric,
  total_price numeric,
  image_url text,
  video_url text,
  type text,
  location text,
  status text,
  comments text,
  extra jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.diamonds is 'CaratFineLux stock list shown on diamonds.html. Set is_active = false to hide a stone (sold or on hold) without deleting it.';

create or replace function public.diamonds_touch() returns trigger
language plpgsql set search_path = '' as $fn$
begin
  new.updated_at := now();
  return new;
end;
$fn$;
create or replace trigger diamonds_touch before update on public.diamonds
for each row execute function public.diamonds_touch();

alter table public.diamonds enable row level security;
create policy "Anyone can read listed diamonds" on public.diamonds
  for select to anon, authenticated using (is_active);
revoke all on public.diamonds from anon, authenticated;
grant select on public.diamonds to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diamonds', 'diamonds', true, 52428800, array['image/jpeg','image/png','image/webp','video/mp4'])
on conflict (id) do nothing;
