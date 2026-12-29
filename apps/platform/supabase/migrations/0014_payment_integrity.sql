-- Payment-integrity hardening (pre-launch audit, 2026-07-09).
--  1) payment_past_due: a failed renewal keeps the plan record (so the customer
--     can re-pay in the portal) but must BLOCK all generation until they pay.
--  2) refund_credits: never mint on an uncharged job; idempotent per job.
--  3) reverse_credits: claw back credits on a Stripe refund / chargeback.

-- 1) Failed-payment block flag. Kept separate from `plan` so the subscription
--    record (customer id, sub id) survives for the re-payment flow.
alter table public.profiles
  add column if not exists payment_past_due boolean not null default false;

-- 3a) Allow a 'reversal' ledger reason (refund/chargeback claw-back).
alter table public.credit_ledger drop constraint if exists credit_ledger_reason_check;
alter table public.credit_ledger add constraint credit_ledger_reason_check
  check (reason in ('grant','spend','refund','expire','reversal'));

-- 2) Refund: return credits for a failed job — but ONLY if that job was
--    actually charged, and never twice. Without these guards a stranded job
--    that was force-failed before its spend committed (or a double finalize)
--    could mint credits that were never collected.
create or replace function public.refund_credits(
  p_user uuid, p_amount int, p_model text, p_job uuid, p_description text
) returns int
language plpgsql security definer set search_path = public as $$
declare v_balance int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  -- Never refund a job that was never charged (no matching spend row).
  if p_job is not null and not exists (
    select 1 from public.credit_ledger where job_id = p_job and reason = 'spend'
  ) then
    return (select credit_balance from public.profiles where id = p_user);
  end if;
  -- Idempotent: a job refunds at most once.
  if p_job is not null and exists (
    select 1 from public.credit_ledger where job_id = p_job and reason = 'refund'
  ) then
    return (select credit_balance from public.profiles where id = p_user);
  end if;
  update public.profiles set credit_balance = credit_balance + p_amount
    where id = p_user returning credit_balance into v_balance;
  if v_balance is null then raise exception 'profile_not_found'; end if;
  insert into public.credit_ledger(user_id, delta, reason, model, job_id, description)
    values (p_user, p_amount, 'refund', p_model, p_job, p_description);
  return v_balance;
end;
$$;

-- 3b) Reverse (claw back) granted credits on a Stripe refund/chargeback.
--     Debits up to the granted amount, flooring the balance at 0 (credits may
--     already be spent — we never drive a balance negative). Exactly-once is
--     enforced by the caller (webhook billing_events claim on the event id).
create or replace function public.reverse_credits(
  p_user uuid, p_amount int, p_description text
) returns int
language plpgsql security definer set search_path = public as $$
declare v_balance int; v_debit int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  select credit_balance into v_balance from public.profiles where id = p_user for update;
  if v_balance is null then raise exception 'profile_not_found'; end if;
  v_debit := least(p_amount, v_balance); -- never below zero
  if v_debit <= 0 then return v_balance; end if;
  update public.profiles set credit_balance = credit_balance - v_debit where id = p_user;
  insert into public.credit_ledger(user_id, delta, reason, model, job_id, description)
    values (p_user, -v_debit, 'reversal', null, null, p_description);
  return v_balance - v_debit;
end;
$$;

revoke execute on function public.reverse_credits(uuid, int, text) from anon, authenticated;
grant execute on function public.reverse_credits(uuid, int, text) to service_role;
