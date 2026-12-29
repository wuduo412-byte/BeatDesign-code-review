-- Legal/consent tracking (launch compliance batch, 2026-07-10).
--
--  terms_accepted_at   — clickwrap acceptance at signup ("By continuing you
--                        agree to the Terms/AUP/Privacy" on the auth modal).
--                        Stamped by the signup trigger at account creation —
--                        the account cannot exist without passing the modal.
--  upload_consent_at   — the media-upload agreement (Higgsfield-style): the
--                        user attests they hold rights/consent for every
--                        person visible in media they upload. Recorded once,
--                        server-enforced by /api/upload; re-shown if cleared.

alter table public.profiles
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists upload_consent_at timestamptz;

-- New signups: record clickwrap acceptance at the moment the account is
-- created (account creation is only reachable through the auth modal, whose
-- CTA carries the terms notice).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role, credit_balance, terms_accepted_at)
  values (new.id, new.email, 'user', 0, now())
  on conflict (id) do nothing;
  return new;
end;
$$;
