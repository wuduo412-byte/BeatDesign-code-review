alter table public.local_orders add column if not exists amount_cents bigint;
update public.local_orders set amount_cents = (amount_usd * 100)::bigint where amount_cents is null;
