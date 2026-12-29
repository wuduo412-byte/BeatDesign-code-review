-- Launch-hardening batch (bulletproof audit, 2026-07-10).

-- 1) Account suspension (fal ToS flow-down: we must be able to suspend a user
--    on the provider's direction, and for AUP violations). Gated in
--    /api/generate, /api/llm, /api/upload.
alter table public.profiles
  add column if not exists suspended boolean not null default false,
  add column if not exists suspended_reason text;

-- 2) Refund idempotency backstop: the per-job guard in refund_credits is a
--    TOCTOU check. A partial unique index makes a duplicate refund insert
--    fail at the DB level (rolls back the balance increment), closing the race.
create unique index if not exists uq_ledger_one_refund_per_job
  on public.credit_ledger (job_id)
  where reason = 'refund' and job_id is not null;

-- 3) Generic per-key rate limiter (fixed-window). Backs abuse limits on
--    uncosted endpoints (upload, report, consent). Returns TRUE if the hit is
--    allowed, FALSE if the window quota is exceeded. Atomic under a row lock.
create table if not exists public.rate_limits (
  key          text primary key,
  count        int  not null default 0,
  window_start timestamptz not null default now()
);
alter table public.rate_limits enable row level security; -- server-only

create or replace function public.rate_limit_hit(
  p_key text, p_max int, p_window_seconds int
) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_count int; v_start timestamptz;
begin
  insert into public.rate_limits (key, count, window_start)
    values (p_key, 1, now())
  on conflict (key) do update
    set count = case
          when public.rate_limits.window_start < now() - make_interval(secs => p_window_seconds)
            then 1
          else public.rate_limits.count + 1
        end,
        window_start = case
          when public.rate_limits.window_start < now() - make_interval(secs => p_window_seconds)
            then now()
          else public.rate_limits.window_start
        end
  returning count into v_count;
  return v_count <= p_max;
end;
$$;
revoke execute on function public.rate_limit_hit(text, int, int) from anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;
