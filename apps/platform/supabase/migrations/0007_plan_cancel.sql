-- Track scheduled cancellation (Stripe cancel_at_period_end).
alter table public.profiles
  add column if not exists plan_cancels_at timestamptz;
