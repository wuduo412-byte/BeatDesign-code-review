-- APPNAME schema (plan §2.1): profiles, jobs, credit_ledger + RLS + signup trigger.
-- Balance model: credit_ledger is the source of truth (sum of deltas); profiles.credit_balance
-- is a cached mirror updated in the same transaction as each ledger insert (server-side).

-- ========================================================================
-- profiles (1:1 with auth.users)
-- ========================================================================
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text,
  role          text not null default 'user' check (role in ('user','admin')),
  credit_balance int  not null default 0,
  created_at    timestamptz not null default now()
);

-- ========================================================================
-- jobs (one row per generation)
-- ========================================================================
create table if not exists public.jobs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles(id) on delete cascade,
  type                text not null check (type in ('image','video')),
  model               text not null,                       -- registry key, e.g. 'seedance-2-fast'
  provider            text not null check (provider in ('fal','openai','mock')),
  status              text not null default 'queued'
                        check (status in ('queued','processing','succeeded','failed')),
  prompt              text,
  params              jsonb not null default '{}'::jsonb,  -- {seconds, aspect_ratio, ...}
  input_media_url     text,                                -- image-to-video / image edit
  output_media_url    text,                                -- result in Storage
  credits_cost        int not null default 0,
  provider_request_id text,                                -- fal queue request id
  error               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- ========================================================================
-- credit_ledger (source of truth for the balance)
-- ========================================================================
create table if not exists public.credit_ledger (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  delta       int  not null,                               -- +grant / -spend / +refund
  reason      text not null check (reason in ('grant','spend','refund')),
  model       text,
  job_id      uuid references public.jobs(id) on delete set null,
  description text,
  created_at  timestamptz not null default now()
);

create index if not exists idx_jobs_user   on public.jobs(user_id, created_at desc);
create index if not exists idx_ledger_user on public.credit_ledger(user_id, created_at desc);

-- ========================================================================
-- updated_at maintenance for jobs
-- ========================================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_jobs_updated on public.jobs;
create trigger trg_jobs_updated
  before update on public.jobs
  for each row execute function public.set_updated_at();

-- ========================================================================
-- auto-create a profile row on signup (credit_balance=0, role='user')
-- ========================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role, credit_balance)
  values (new.id, new.email, 'user', 0)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ========================================================================
-- Row Level Security
-- Each user may only READ their own rows. All WRITES (jobs, ledger, balance)
-- happen server-side with the service_role key, which bypasses RLS.
-- profiles has NO update policy on purpose: credit_balance / role must never be
-- client-editable. Grants + admin actions go through the server.
-- ========================================================================
alter table public.profiles      enable row level security;
alter table public.jobs          enable row level security;
alter table public.credit_ledger enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "jobs_select_own" on public.jobs;
create policy "jobs_select_own" on public.jobs
  for select using (auth.uid() = user_id);

drop policy if exists "ledger_select_own" on public.credit_ledger;
create policy "ledger_select_own" on public.credit_ledger
  for select using (auth.uid() = user_id);
