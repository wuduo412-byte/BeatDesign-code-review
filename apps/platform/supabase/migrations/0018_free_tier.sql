-- Free tier: every new signup starts on the Free plan with a one-time 50-credit
-- welcome grant (image-only, standard-model, lowest-quality — enforced in
-- /api/generate + lib/plans). Credits never expire. plan='free' is a non-paid
-- state (planRank < 0); a Stripe subscription overwrites it via the webhook.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role, credit_balance, plan, terms_accepted_at)
  values (new.id, new.email, 'user', 50, 'free', now())
  on conflict (id) do nothing;
  -- Ledger row for the welcome grant (only if the profile was actually created
  -- by this insert — avoid a duplicate grant on conflict-do-nothing).
  if found then
    insert into public.credit_ledger (user_id, delta, reason, description)
    values (new.id, 50, 'grant', 'Welcome — free starter credits');
  end if;
  return new;
end;
$$;
