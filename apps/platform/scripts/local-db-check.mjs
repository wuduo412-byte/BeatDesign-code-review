// 本地 PGlite 数据层：创建 Supabase 兼容的 auth/storage 骨架并执行 Platform 迁移
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const MIG_DIR = path.resolve('supabase/migrations');
const DATA_DIR = path.resolve('.localdata/pglite');

const PRELUDE = `
create schema if not exists auth;
create schema if not exists storage;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean default false, created_at timestamptz default now()
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid,
  metadata jsonb default '{}'::jsonb, created_at timestamptz default now()
);
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1]
$$;
`;

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new PGlite(DATA_DIR);
await db.exec(PRELUDE);

const files = fs.readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).sort();
let failed = [];
for (const f of files) {
  const sql = fs.readFileSync(path.join(MIG_DIR, f), 'utf8');
  try {
    await db.exec(sql);
    console.log('OK  ', f);
  } catch (e) {
    console.log('FAIL', f, '=>', String(e.message).split('\n')[0]);
    failed.push(f);
  }
}
console.log('---');
console.log('applied', files.length - failed.length, '/', files.length, 'failed:', failed.join(','));
const t = await db.query(`select table_name from information_schema.tables where table_schema='public' order by 1`);
console.log('public tables:', t.rows.map((r) => r.table_name).join(', '));
await db.close();
