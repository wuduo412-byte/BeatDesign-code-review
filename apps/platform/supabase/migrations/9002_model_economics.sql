create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
insert into public.app_settings (key,value) values ('credit_value_cents','1') on conflict (key) do nothing;
alter table public.model_configs
  add column if not exists cost_cents int check (cost_cents >= 0),
  add column if not exists cost_note text;
