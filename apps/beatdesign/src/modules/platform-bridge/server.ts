// 本地 SaaS 体验版接入层：把 BeatDesign 工作区与 Platform 的账号、余额、模型列表打通。
// 说明：上游 AGENTS.md 规定本仓库不内置账号/积分；此处是体验版分支的显式改造，
// 改动只存在于 apps/beatdesign，upstream/beatdesign 保持原样。

export const PLATFORM_BASE_URL = process.env.PLATFORM_BASE_URL ?? 'http://localhost:3102';
// 浏览器的统一入口：Cookie 按主机名隔离，因此创作端与后台都必须走 localhost。
export const STUDIO_PUBLIC_URL = process.env.STUDIO_PUBLIC_URL ?? 'http://localhost:3030';

import type { StudioCatalogModel } from './studio-catalog';

export type StudioMe = {
  user: { id: string; email: string };
  balance: number;
  role: string;
  plan: string | null;
  models: StudioCatalogModel[];
};

function sessionCookie(cookieHeader: string | null) {
  return cookieHeader?.split(';').map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith('sb-local-session='));
}

export function invalidateStudioMe(cookieHeader: string | null) {
  const cookie = sessionCookie(cookieHeader);
  if (cookie) studioMeCache.delete(cookie);
}

export async function fetchStudioMe(cookieHeader: string | null, fresh = false): Promise<StudioMe | null> {
  return readStudioSession(cookieHeader, fresh).catch(() => null);
}

export async function readStudioSession(cookieHeader: string | null, fresh = false): Promise<StudioMe | null> {
  const cookie = sessionCookie(cookieHeader);
  if (!cookie) return null;
  // 同一 Cookie 在极短时间内复用结果：画布交互会连续打多个接口，
  // 没必要每次都回源 Platform。只缓存成功结果，登录后立即生效。
  const cached = studioMeCache.get(cookie);
  if (!fresh && cached && Date.now() - cached.at < STUDIO_ME_TTL_MS) return cached.me;
  const res = await fetch(`${PLATFORM_BASE_URL}/api/studio/me`, {
    headers: { cookie },
    cache: 'no-store',
  });
  if (res.status === 401) {
    studioMeCache.delete(cookie);
    return null;
  }
  if (!res.ok) throw new Error('Platform session temporarily unavailable');
  const me = (await res.json()) as StudioMe;
  if (studioMeCache.size > 500) studioMeCache.clear();
  studioMeCache.set(cookie, { me, at: Date.now() });
  return me;
}

const STUDIO_ME_TTL_MS = 5_000;
const studioMeCache = new Map<string, { me: StudioMe; at: number }>();

/** 只对需要业务数据的请求解析身份，静态资源不付出额外开销。 */
export function needsIdentity(req: Request): boolean {
  const pathname = new URL(req.url).pathname;
  return pathname.startsWith('/api/') || pathname.startsWith('/_serverFn/') || isDocumentRequest(req);
}

// 只对页面导航做门禁，静态资源与内部 API 放行。
export function isDocumentRequest(req: Request): boolean {
  if (req.method !== 'GET') return false;
  const accept = req.headers.get('accept') ?? '';
  return accept.includes('text/html');
}

export function loginUrl(currentUrl: string): string {
  // 无论请求从 127.0.0.1 还是 localhost 进来，回跳地址统一用 localhost，
  // 否则登录后回到 127.0.0.1 会拿不到 Platform 写在 localhost 上的会话。
  let pathAndQuery = '/';
  try {
    const u = new URL(currentUrl);
    pathAndQuery = `${u.pathname}${u.search}`;
  } catch {}
  const locale = /^\/(zh|ja)(?=\/|\?|$)/.exec(pathAndQuery)?.[0] ?? '';
  return `${STUDIO_PUBLIC_URL}${locale}/sign-in?${new URLSearchParams({ next: pathAndQuery })}`;
}

export function canonicalStudioUrl(currentUrl: string): string | null {
  const u = new URL(currentUrl);
  if (u.hostname !== '127.0.0.1' && u.hostname !== '0.0.0.0') return null;
  return `${STUDIO_PUBLIC_URL}${u.pathname}${u.search}`;
}

export function platformTopUpUrl(): string {
  return `${PLATFORM_BASE_URL}/credits`;
}
