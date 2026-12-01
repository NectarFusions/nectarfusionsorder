-- Anonymous ratings: no reviewer name, email, comment or fingerprint.
create table if not exists public.quick_bee_ratings (
  id uuid primary key,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now()
);
alter table public.quick_bee_ratings enable row level security;
revoke all on table public.quick_bee_ratings from public, anon, authenticated;
grant select, insert on table public.quick_bee_ratings to service_role;
