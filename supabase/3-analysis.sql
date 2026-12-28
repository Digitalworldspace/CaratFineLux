-- CaratFineLux admin: the Analysis view (admin.html, js/admin-analysis.js).
-- The "Dashboard sync" scheduled task copies these tables in every 2 hours from the CFL leads Sheet, Gmail drafts,
-- the Style Of Life database, Etsy and Meta Ads. Only admin_analysis() reads them, after it checks the session.
-- No buyer names or addresses are kept: business names, statuses and totals only.

create table if not exists cfl_private.crm_leads (
  business text primary key,
  priority text,
  location text,
  status text,
  how_to_reach text,
  date_sent date,
  notes text,
  synced_at timestamptz not null default now()
);

create table if not exists cfl_private.agent_log (
  at_ist text primary key,           -- 'YYYY-MM-DD HH:MM', India time
  run text,
  replies int, followups int, first_emails int, new_leads int, sent int, bounces int,
  what text,
  synced_at timestamptz not null default now()
);

create table if not exists cfl_private.drafts_waiting (
  draft_id text primary key,
  to_domain text,
  created date,
  synced_at timestamptz not null default now()
);

create table if not exists cfl_private.sol_daily (
  day date primary key,
  site_visitors int, site_views int,
  amazon_sessions int, amazon_units int, amazon_sales numeric,
  amazon_ad_spend numeric, amazon_ad_clicks int,
  meta_spend numeric, meta_link_clicks int,
  synced_at timestamptz not null default now()
);

create table if not exists cfl_private.sol_sources (
  source text primary key,
  visitors int, views int,
  synced_at timestamptz not null default now()
);

create table if not exists cfl_private.sol_orders (
  channel text not null,             -- 'Amazon' or 'Etsy'
  order_ref text not null,           -- Amazon: order id and SKU; Etsy: order id
  day date, status text, product text, qty int, amount numeric, currency text,
  synced_at timestamptz not null default now(),
  primary key (channel, order_ref)
);

create table if not exists cfl_private.sync_status (
  part text primary key,             -- 'cfl' or 'sol'
  synced_at timestamptz not null default now(),
  note text
);

alter table cfl_private.crm_leads enable row level security;
alter table cfl_private.agent_log enable row level security;
alter table cfl_private.drafts_waiting enable row level security;
alter table cfl_private.sol_daily enable row level security;
alter table cfl_private.sol_sources enable row level security;
alter table cfl_private.sol_orders enable row level security;
alter table cfl_private.sync_status enable row level security;
revoke all on cfl_private.crm_leads, cfl_private.agent_log, cfl_private.drafts_waiting, cfl_private.sol_daily,
  cfl_private.sol_sources, cfl_private.sol_orders, cfl_private.sync_status from public, anon, authenticated;

-- everything the Analysis view shows, in one answer; stock is read live from public.diamonds
create or replace function public.admin_analysis(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare res jsonb;
begin
  perform cfl_private.require_admin(p_token);
  select jsonb_build_object(
    'cfl', jsonb_build_object(
      'stock', (select jsonb_build_object('stones', count(*), 'value_usd', round(coalesce(sum(d.total_price), 0)))
                from public.diamonds d where d.is_active is not false),
      'stock_by_colour', (select coalesce(jsonb_agg(jsonb_build_object('colour', x.colour, 'stones', x.stones, 'value_usd', x.value_usd) order by x.stones desc), '[]'::jsonb)
                from (select case when nullif(d.color, '') is not null then 'White' else coalesce(initcap(d.extra->>'Fancy Color'), 'Other') end as colour,
                             count(*)::int as stones, round(sum(d.total_price))::int as value_usd
                      from public.diamonds d where d.is_active is not false group by 1) x),
      'leads', (select coalesce(jsonb_agg(to_jsonb(l) - 'synced_at' order by l.business), '[]'::jsonb) from cfl_private.crm_leads l),
      'agent_log', (select coalesce(jsonb_agg(to_jsonb(a) - 'synced_at' order by a.at_ist desc), '[]'::jsonb)
                from (select * from cfl_private.agent_log order by at_ist desc limit 30) a),
      'drafts', (select coalesce(jsonb_agg(to_jsonb(w) - 'synced_at' order by w.created desc nulls last, w.to_domain), '[]'::jsonb) from cfl_private.drafts_waiting w)
    ),
    'sol', jsonb_build_object(
      'daily', (select coalesce(jsonb_agg(to_jsonb(s) - 'synced_at' order by s.day), '[]'::jsonb)
                from cfl_private.sol_daily s where s.day >= (now() at time zone 'Asia/Kolkata')::date - 29),
      'sources', (select coalesce(jsonb_agg(to_jsonb(s) - 'synced_at' order by s.visitors desc nulls last), '[]'::jsonb) from cfl_private.sol_sources s),
      'orders', (select coalesce(jsonb_agg(to_jsonb(o) - 'synced_at' order by o.day desc nulls last, o.channel), '[]'::jsonb)
                from (select * from cfl_private.sol_orders order by day desc nulls last limit 40) o)
    ),
    'synced', (select coalesce(jsonb_object_agg(t.part, jsonb_build_object('at', t.synced_at, 'note', t.note)), '{}'::jsonb) from cfl_private.sync_status t),
    'now', now()
  ) into res;
  return res;
end;
$fn$;

grant execute on function public.admin_analysis(text) to anon, authenticated;
