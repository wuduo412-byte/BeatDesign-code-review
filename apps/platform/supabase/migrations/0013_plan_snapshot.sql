-- Snapshot the plan that was actually PAID FOR at the current billing period
-- start. The annual drip (months 2-12) must grant this plan's credits, NOT the
-- profile's mutable `plan` — a mid-year upgrade changes `plan` immediately via
-- subscription.updated, which would otherwise make the drip grant the higher
-- (unpaid-for) tier for the rest of the year. Set in invoice.paid on real
-- period boundaries only; the drip cron reads it.
alter table public.profiles
  add column if not exists plan_snapshot text;
