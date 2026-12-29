-- Owner/admin pass-through pricing toggle: when on (admins only), generations
-- charge raw fal-cost credits with no retail markup applied.
alter table public.profiles
  add column if not exists admin_passthrough boolean not null default false;
