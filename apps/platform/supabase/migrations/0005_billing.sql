-- Stripe billing wiring.
alter table public.profiles
  add column if not exists stripe_customer_id text,
  add column if not exists plan text; -- 'starter' | 'plus' | 'pro' | null

create index if not exists idx_profiles_stripe_customer
  on public.profiles (stripe_customer_id)
  where stripe_customer_id is not null;

-- Processed Stripe events — makes webhook credit grants exactly-once.
create table if not exists public.billing_events (
  id         text primary key, -- Stripe event id
  type       text,
  created_at timestamptz not null default now()
);
alter table public.billing_events enable row level security; -- server-only (no policies)
