import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

// 本地数据层：用 PGlite（WASM 版 PostgreSQL）承载 Platform 原版的 schema、
// RPC 与积分函数，使 Next.js 应用在无 Docker / 无 Supabase 云项目的机器上可跑。

const ROOT = process.cwd();
export const DATA_DIR = path.resolve(ROOT, process.env.LOCAL_DATA_DIR ?? ".localdata/app");
export const STORAGE_DIR = path.resolve(ROOT, process.env.LOCAL_STORAGE_DIR ?? ".localdata/storage");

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
create table if not exists auth.sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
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

export const MODEL_ROUTES_SQL = `
create table if not exists public.model_routes (
  id uuid primary key,
  model_key text not null,
  provider_key text not null,
  key_id uuid not null references public.provider_keys(id) on delete cascade,
  priority int not null default 100,
  enabled boolean not null default true,
  created_at timestamptz default now(),
  unique (model_key, provider_key, key_id)
);
create index if not exists model_routes_lookup_idx
  on public.model_routes (model_key, enabled, priority);
alter table public.model_routes enable row level security;

insert into public.model_routes (id, model_key, provider_key, key_id)
select gen_random_uuid(), m.model_key, m.provider_key, selected.id
from public.model_configs m
join public.provider_configs p on p.key = m.provider_key and p.enabled
cross join lateral (
  select k.id from public.provider_keys k
  where k.provider_id = p.id and k.enabled
  order by k.created_at, k.id limit 1
) selected
where not exists (select 1 from public.model_routes r where r.model_key = m.model_key)
on conflict (model_key, provider_key, key_id) do nothing;
`;

export async function migrateModelRoutes(db: PGlite) {
  await db.transaction(async (tx) => {
    // Serialize the migration marker and the backfill in the same transaction.
    await tx.exec("lock table public.local_migrations in share row exclusive mode");
    const marker = "local_model_routes_v1";
    const applied = await tx.query("select 1 from public.local_migrations where name = $1", [marker]);
    if (applied.rows.length) return;
    await tx.exec(MODEL_ROUTES_SQL);
    await tx.query("insert into public.local_migrations(name) values ($1)", [marker]);
  });
}

type Global = typeof globalThis & { __localDbPromise?: Promise<PGlite>; __localLastSync?: number; __modelRoutesReady?: Promise<void> };

async function syncMigrations(db: PGlite) {
  await db.exec(
    `create table if not exists public.local_migrations(name text primary key, applied_at timestamptz default now())`,
  );
  const applied = new Set(
    (await db.query<{ name: string }>(`select name from public.local_migrations`)).rows.map((r) => r.name),
  );
  const dir = path.join(ROOT, "supabase", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (applied.has(f)) continue;
    await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
    await db.query(`insert into public.local_migrations(name) values ($1)`, [f]);
  }
}

async function init(): Promise<PGlite> {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(STORAGE_DIR, { recursive: true });

  const db = new PGlite(DATA_DIR);
  await db.exec(PRELUDE);
  await syncMigrations(db);
  return db;
}

export async function getDb(): Promise<PGlite> {
  const g = globalThis as Global;
  if (!g.__localDbPromise) g.__localDbPromise = init();
  const db = await g.__localDbPromise;
  // 开发期热重载：新增迁移文件无需重启即可生效（最多每 3 秒检查一次）
  const now = Date.now();
  if (!g.__localLastSync || now - g.__localLastSync > 3000) {
    g.__localLastSync = now;
    try {
      await syncMigrations(db);
    } catch (e) {
      console.error("[local-db] migration sync failed:", e);
    }
  }
  g.__modelRoutesReady ??= migrateModelRoutes(db).catch((error) => {
    delete g.__modelRoutesReady;
    throw error;
  });
  await g.__modelRoutesReady;
  return db;
}
