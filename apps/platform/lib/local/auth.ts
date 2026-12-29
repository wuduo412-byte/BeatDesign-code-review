import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { getDb } from "./pg";

// 本地账号与会话：替代 Supabase Auth（GoTrue）。密码使用 scrypt 加盐哈希，
// 会话存 auth.sessions，令牌放在 httpOnly Cookie 中。

export const ADMIN_COOKIE = "sb-local-admin";
export const SESSION_COOKIE = "sb-local-session";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export type LocalUser = { id: string; email: string };

export async function findUserByEmail(email: string) {
  const db = await getDb();
  const r = await db.query<{ id: string; email: string; encrypted_password: string | null }>(
    `select id, email, encrypted_password from auth.users where lower(email) = lower($1) limit 1`,
    [email],
  );
  return r.rows[0] ?? null;
}

export async function getUserById(id: string) {
  const db = await getDb();
  const r = await db.query<{ id: string; email: string }>(
    `select id, email from auth.users where id = $1 limit 1`,
    [id],
  );
  return r.rows[0] ?? null;
}

export async function createUser(email: string, password: string): Promise<LocalUser> {
  const db = await getDb();
  const existing = await findUserByEmail(email);
  if (existing) {
    const err = new Error("User already registered") as Error & { code?: string };
    err.code = "user_exists";
    throw err;
  }
  const id = randomUUID();
  await db.query(
    `insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
     values ($1, $2, $3, now(), '{}'::jsonb)`,
    [id, email, hashPassword(password)],
  );
  return { id, email };
}

export async function createSession(userId: string): Promise<string> {
  const db = await getDb();
  const token = randomBytes(24).toString("hex");
  await db.query(
    `insert into auth.sessions (id, user_id, expires_at) values ($1, $2, now() + interval '7 days')`,
    [token, userId],
  );
  return token;
}

export async function getSessionUser(token: string | undefined | null): Promise<LocalUser | null> {
  if (!token) return null;
  const db = await getDb();
  const r = await db.query<{ id: string; email: string }>(
    `select u.id, u.email from auth.sessions s join auth.users u on u.id = s.user_id
     where s.id = $1 and s.expires_at > now() limit 1`,
    [token],
  );
  return r.rows[0] ?? null;
}

export async function destroySession(token: string | undefined | null) {
  if (!token) return;
  const db = await getDb();
  await db.query(`delete from auth.sessions where id = $1`, [token]);
}

export async function deleteUser(userId: string) {
  const db = await getDb();
  await db.query(`delete from auth.users where id = $1`, [userId]);
}
