-- Private 'generations' bucket. Results are served via short-lived SIGNED URLs
-- created server-side (service_role), so the app works regardless of these object
-- policies. The read policy is defense-in-depth: files live under a top-level
-- folder named after the owner's user id (e.g. '<uid>/<job_id>.png'), and a user
-- may only directly read objects in their own folder. Writes/deletes are
-- server-only (no authenticated policy => denied).

insert into storage.buckets (id, name, public)
values ('generations', 'generations', false)
on conflict (id) do nothing;

drop policy if exists "generations_read_own" on storage.objects;
create policy "generations_read_own" on storage.objects
  for select
  using (
    bucket_id = 'generations'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
