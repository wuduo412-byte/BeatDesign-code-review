-- Launch prep: comp access, credit expiry, concurrency support.

-- Comp access (friends & family): acts as the user's plan whenever they have
-- no Stripe subscription. Set from the admin panel; never touched by billing.
alter table public.profiles add column if not exists comp_plan text
  check (comp_plan in ('starter','plus','pro'));

-- Credit freshness: allow 'expire' ledger entries (60-day sweep, daily cron).
alter table public.credit_ledger drop constraint if exists credit_ledger_reason_check;
alter table public.credit_ledger add constraint credit_ledger_reason_check
  check (reason in ('grant','spend','refund','expire'));

-- Fast in-flight lookups for per-plan concurrency limits.
create index if not exists idx_jobs_user_active
  on public.jobs (user_id) where status in ('queued','processing');

-- 60-day credit freshness sweep (FIFO approximation): a balance can never
-- exceed the positive credits (grants + refunds) received in the last N days;
-- anything above that has provably sat unused for N days and expires.
create or replace function public.expire_stale_credits(p_days int default 60)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
  r record;
begin
  for r in
    select p.id,
           p.credit_balance,
           coalesce((
             select sum(l.delta) from credit_ledger l
             where l.user_id = p.id
               and l.delta > 0
               and l.created_at > now() - make_interval(days => p_days)
           ), 0) as fresh
    from profiles p
    where p.credit_balance > 0
  loop
    if r.credit_balance > r.fresh then
      insert into credit_ledger (user_id, delta, reason, description)
      values (r.id, r.fresh - r.credit_balance, 'expire',
              'Credit freshness: unused credits older than ' || p_days || ' days');
      update profiles set credit_balance = r.fresh where id = r.id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

revoke execute on function public.expire_stale_credits(int) from anon, authenticated;
grant execute on function public.expire_stale_credits(int) to service_role;
