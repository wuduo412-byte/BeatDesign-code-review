import { cookies } from "next/headers";
import { createQuerySurface, type Ctx } from "./query";
import { createLocalStorage } from "./storage";
import { ADMIN_COOKIE, SESSION_COOKIE, getSessionUser, createUser, findUserByEmail, verifyPassword, createSession, destroySession, deleteUser } from "./auth";

// 组合出与 @supabase/supabase-js 近似的客户端表面（from / rpc / auth / storage）。

type SessionUser = { id: string; email: string } | null;

function authSurface(getUser: () => Promise<SessionUser>) {
  return {
    async getUser() {
      const user = await getUser();
      return { data: { user: user ? { id: user.id, email: user.email } : null }, error: null };
    },
    async getSession() {
      const user = await getUser();
      return { data: { session: user ? { user: { id: user.id, email: user.email } } : null }, error: null };
    },
    onAuthStateChange() {
      return { data: { subscription: { unsubscribe() {} } } };
    },
  };
}

export async function createServerLocalClient(admin=false) {
  const store = await cookies();
  const token = store.get(admin?ADMIN_COOKIE:SESSION_COOKIE)?.value;
  let cached: SessionUser | undefined;
  const load = async () => {
    if (cached === undefined) cached = await getSessionUser(token);
    return cached;
  };
  const user = await load();
  const ctx: Ctx = { userId: user?.id ?? null, admin: false };

  return {
    ...createQuerySurface(ctx),
    storage: createLocalStorage(ctx),
    auth: {
      ...authSurface(load),
      async signOut() {
        await destroySession(token);
        return { error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const u = await findUserByEmail(email);
        if (!u || !verifyPassword(password, u.encrypted_password)) {
          return { data: { user: null }, error: { message: "Invalid login credentials" } };
        }
        return { data: { user: { id: u.id, email: u.email } }, error: null };
      },
      async signUp({ email, password }: { email: string; password: string }) {
        try {
          const u = await createUser(email, password);
          return { data: { user: { id: u.id, email: u.email } }, error: null };
        } catch (e: any) {
          return { data: { user: null }, error: { message: String(e?.message ?? e) } };
        }
      },
      async signInWithOtp(_args?: { email?: string; options?: unknown }) {
        return { data: null, error: { message: "Magic link is disabled in local mode — use email + password." } };
      },
      async signInWithOAuth(_args?: { provider?: string; options?: unknown }) {
        return { data: null, error: { message: "OAuth providers are not enabled in local mode." } };
      },
      async verifyOtp(_args?: { type?: string; token_hash?: string; token?: string }) {
        return { data: null, error: { message: "OTP is disabled in local mode." } };
      },
      async exchangeCodeForSession(_code?: string) {
        return { data: null, error: { message: "PKCE exchange is disabled in local mode." } };
      },
    },
  };
}

export function createAdminLocalClient() {
  const ctx: Ctx = { userId: null, admin: true };
  return {
    ...createQuerySurface(ctx),
    storage: createLocalStorage(ctx),
    auth: {
      ...authSurface(async () => null),
      admin: {
        async deleteUser(id: string) {
          try {
            await deleteUser(id);
            return { data: {}, error: null };
          } catch (e: any) {
            return { data: null, error: { message: String(e?.message ?? e) } };
          }
        },
      },
    },
  };
}

export type LocalClient = Awaited<ReturnType<typeof createServerLocalClient>> | ReturnType<typeof createAdminLocalClient>;
