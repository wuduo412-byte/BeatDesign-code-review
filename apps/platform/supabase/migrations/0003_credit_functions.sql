-- Atomic credit operations. Each does the ledger insert + balance update in a
-- single statement/transaction under a row lock, so balance can never drift from
-- the ledger. Called SERVER-SIDE only (service_role) from the job flow / admin.
-- Never charge a failed job: the job flow calls refund_credits on failure.

-- Spend: deduct on generation submit. Raises 'insufficient_credits' if short.
create or replace function public.spend_credits(
  p_user uuid, p_amount int, p_model text, p_job uuid, p_description text
) returns int
language plpgsql security definer set search_path = public as $$
declare v_balance int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  select credit_balance into v_balance from public.profiles where id = p_user for update;
  if v_balance is null then raise exception 'profile_not_found'; end if;
  if v_balance < p_amount then raise exception 'insufficient_credits'; end if;
  update public.profiles set credit_balance = credit_balance - p_amount where id = p_user;
  insert into public.credit_ledger(user_id, delta, reason, model, job_id, description)
    values (p_user, -p_amount, 'spend', p_model, p_job, p_description);
  return v_balance - p_amount;
end;
$$;

-- Refund: return credits for a failed job (or admin reversal).
create or replace function public.refund_credits(
  p_user uuid, p_amount int, p_model text, p_job uuid, p_description text
) returns int
language plpgsql security definer set search_path = public as $$
declare v_balance int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  update public.profiles set credit_balance = credit_balance + p_amount
    where id = p_user returning credit_balance into v_balance;
  if v_balance is null then raise exception 'profile_not_found'; end if;
  insert into public.credit_ledger(user_id, delta, reason, model, job_id, description)
    values (p_user, p_amount, 'refund', p_model, p_job, p_description);
  return v_balance;
end;
$$;

-- Grant: admin / seed credits.
create or replace function public.grant_credits(
  p_user uuid, p_amount int, p_description text
) returns int
language plpgsql security definer set search_path = public as $$
declare v_balance int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  update public.profiles set credit_balance = credit_balance + p_amount
    where id = p_user returning credit_balance into v_balance;
  if v_balance is null then raise exception 'profile_not_found'; end if;
  insert into public.credit_ledger(user_id, delta, reason, model, job_id, description)
    values (p_user, p_amount, 'grant', null, null, p_description);
  return v_balance;
end;
$$;

-- Server-only: keep end users from calling these directly.
revoke execute on function public.spend_credits(uuid, int, text, uuid, text) from anon, authenticated;
revoke execute on function public.refund_credits(uuid, int, text, uuid, text) from anon, authenticated;
revoke execute on function public.grant_credits(uuid, int, text) from anon, authenticated;
grant execute on function public.spend_credits(uuid, int, text, uuid, text) to service_role;
grant execute on function public.refund_credits(uuid, int, text, uuid, text) to service_role;
grant execute on function public.grant_credits(uuid, int, text) to service_role;
