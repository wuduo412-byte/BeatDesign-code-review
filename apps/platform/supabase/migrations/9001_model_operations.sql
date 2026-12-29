alter table public.model_configs
  add column if not exists label text,
  add column if not exists description text,
  add column if not exists type text,
  add column if not exists unit text,
  add column if not exists upstream_model text,
  add column if not exists params jsonb,
  add column if not exists beat_template text,
  add column if not exists archived boolean default false,
  add column if not exists sort_order int default 100;
