-- Close the free tier for launch.
--
-- 0018 put every new signup on plan='free' with 50 credits. The launch build
-- hides the free tier from every customer surface (lib/config FREE_TIER_PUBLIC
-- = false), but the trigger kept minting accounts into it — so the paywall was
-- not actually the gate, and each signup carried ~$0.50 of real provider spend
-- that anyone could farm by re-registering with a new address.
--
-- New accounts now land with NO plan and NO credits, which makes
-- requireSubscription() the real gate: sign up -> /plans -> pay. The free-tier
-- CODE PATH is deliberately left intact (lib/plans entitlements, the
-- /api/generate free branch) so flipping FREE_TIER_PUBLIC back on only needs
-- this trigger changed back.
--
-- Existing free accounts are untouched: they keep their plan and their credits.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role, credit_balance, plan, terms_accepted_at)
  values (new.id, new.email, 'user', 0, null, now())
  on conflict (id) do nothing;
  return new;
end;
$$;
