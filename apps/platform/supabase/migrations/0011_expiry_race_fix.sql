-- Fix: expire_stale_credits raced concurrent grants/spends. The sweep read a
-- cursor snapshot and then wrote an ABSOLUTE balance, so a grant/spend that
-- committed mid-sweep was silently clobbered (paid credits destroyed or spends
-- reverted). Rewrite with an optimistic guard: apply a RELATIVE delta only if
-- the balance is still exactly the snapshot value; otherwise skip — the row
-- gets picked up by the next daily run.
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
      update profiles
         set credit_balance = credit_balance + (r.fresh - r.credit_balance)
       where id = r.id
         and credit_balance = r.credit_balance; -- optimistic: skip if it moved
      if found then
        insert into credit_ledger (user_id, delta, reason, description)
        values (r.id, r.fresh - r.credit_balance, 'expire',
                'Credit freshness: unused credits older than ' || p_days || ' days');
        v_count := v_count + 1;
      end if;
    end if;
  end loop;
  return v_count;
end $$;

revoke execute on function public.expire_stale_credits(int) from anon, authenticated;
grant execute on function public.expire_stale_credits(int) to service_role;
