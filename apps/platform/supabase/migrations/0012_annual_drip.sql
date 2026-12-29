-- Annual subscriptions: Stripe emits ONE invoice per year, but the product
-- promises the monthly credit grant every month. These fields let a daily
-- cron (app/api/cron/annual-grants) drip creditsMonthly each month of the
-- paid year, exactly-once via billing_events.
alter table public.profiles
  add column if not exists plan_interval text check (plan_interval in ('month','year')),
  add column if not exists plan_period_start timestamptz,
  add column if not exists stripe_subscription_id text;
