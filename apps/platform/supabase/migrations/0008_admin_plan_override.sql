-- Admin testing aid: view the app as a specific plan tier (or as unsubscribed)
-- without touching the real Stripe-backed plan column. NULL = no override.
alter table public.profiles
  add column if not exists admin_plan_override text
  check (admin_plan_override in ('none', 'starter', 'plus', 'pro'));
