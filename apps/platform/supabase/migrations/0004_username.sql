-- Display username for the Settings page. Set server-side only (service_role);
-- no client UPDATE policy on profiles, same as the rest of the columns.
alter table public.profiles
  add column if not exists username text;

-- Unique when set (case-insensitive), multiple NULLs allowed.
create unique index if not exists idx_profiles_username
  on public.profiles (lower(username))
  where username is not null;
