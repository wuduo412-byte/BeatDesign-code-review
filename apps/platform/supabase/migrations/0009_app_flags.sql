-- Tiny ops key/value store (service-role only). First use: the provider
-- circuit breaker — when fal reports an exhausted/locked balance we pause
-- generation for customers instead of surfacing provider errors.
create table if not exists public.app_flags (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_flags enable row level security;
-- No policies: only the service role reads/writes app flags.
