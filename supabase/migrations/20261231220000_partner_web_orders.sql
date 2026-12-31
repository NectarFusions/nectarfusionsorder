create table public.partner_web_orders (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique,
 created_at timestamptz not null default now(),
 kind text not null check (kind in ('cafe','trial','retail')),
 version text not null,
 email text not null,
 fields jsonb not null check(jsonb_typeof(fields)='object'),
 status text not null default 'Submitted' check(status in ('Submitted','In review','Confirmed','Completed','Declined')),
 source_key text not null
);
alter table public.partner_web_orders enable row level security;
revoke all on public.partner_web_orders from public, anon, authenticated;
grant select,insert,update on public.partner_web_orders to service_role;
create index partner_web_orders_mail on public.partner_web_orders(email,created_at desc);
create index partner_web_orders_source on public.partner_web_orders(source_key,created_at desc);
create index partner_web_orders_time on public.partner_web_orders(created_at desc);