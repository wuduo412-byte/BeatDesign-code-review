-- Admin-only event log: durable record of failures, security/abuse signals,
-- billing events and admin actions. RAW provider/internal detail lives HERE
-- (server-only, never surfaced to customers — they always see friendly copy).
-- Gives owners one place to look for bugs/audits at launch.
create table if not exists public.event_log (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  level      text not null default 'info' check (level in ('info','warn','error')),
  category   text not null check (category in
             ('generation','billing','security','moderation','admin','system')),
  user_id    uuid references public.profiles(id) on delete set null,
  summary    text not null,          -- short, safe one-liner
  detail     jsonb,                  -- raw error / context (admin-only)
  job_id     uuid references public.jobs(id) on delete set null
);

create index if not exists idx_event_log_created on public.event_log (created_at desc);
create index if not exists idx_event_log_cat on public.event_log (category, created_at desc);
create index if not exists idx_event_log_level on public.event_log (level, created_at desc)
  where level = 'error';

-- Server-only: written + read exclusively via the service-role key (admin
-- surfaces). RLS on with NO policies = no anon/authenticated access at all.
alter table public.event_log enable row level security;

-- Housekeeping: keep the log bounded. A daily cron trims rows older than 30
-- days via this helper (errors kept 90d for audits).
create or replace function public.trim_event_log()
returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  delete from public.event_log
   where (level <> 'error' and created_at < now() - interval '30 days')
      or (level = 'error' and created_at < now() - interval '90 days');
  get diagnostics v = row_count;
  return v;
end;
$$;
revoke execute on function public.trim_event_log() from anon, authenticated;
grant execute on function public.trim_event_log() to service_role;
