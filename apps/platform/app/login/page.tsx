"use client";

import { isAdminReturnPath } from "@/lib/admin-return-path";
import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { Coins } from "lucide-react";
import { APP_NAME } from "@/lib/config";

function preventSpace(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === " " && !event.nativeEvent.isComposing) event.preventDefault();
}

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [next, setNext] = useState<string | null>(null);

  // 创作端跳转过来时携带 next，登录后回到原页面（只允许本机地址）。
  useEffect(() => {
    setReady(true);
    const raw = new URLSearchParams(window.location.search).get("next");
    if (!raw) return;
    if (isAdminReturnPath(raw)) {
      setNext(raw);
      return;
    }
    try {
      const u = new URL(raw);
      const okHost = u.hostname === "localhost" || u.hostname === "127.0.0.1";
      if (okHost && (u.protocol === "http:" || u.protocol === "https:")) setNext(u.toString());
    } catch {}
  }, []);

  const adminLogin = next?.startsWith("/admin") === true;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ready || pending) return;
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/local-auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: mode, scope:adminLogin?"admin":"studio", email: email.toLowerCase(), password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.data?.user) {
        const message = json?.error?.message;
        setError(res.status===403?"请使用可用的管理员账号。":res.status === 401 ? "邮箱或密码不正确。" :
          typeof message === "string" && message.includes("already registered")
            ? "此邮箱已注册，请直接登录。" : "暂时无法完成登录或注册，请稍后重试。");
        return;
      }
      window.location.assign(next ?? "/explore");
    } catch {
      setError("无法连接登录服务，请重试。");
    } finally {
      setPending(false);
    }
  }

  return (
    <div lang="zh-CN" className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-5 py-4">
        <div className="font-display text-[19px] font-bold tracking-[-0.02em]">{APP_NAME}</div>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-24">
        <div
          className="w-full max-w-sm rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-7"
          style={{ boxShadow: "var(--shadow)" }}
        >
          <div className="mb-6 text-center">
            <span className="mb-4 inline-grid size-11 place-items-center rounded-full bg-[var(--inset)]">
              <Coins className="size-5 text-[var(--brand)]" />
            </span>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">
              {adminLogin ? "运营后台登录" : mode === "login" ? `登录 ${APP_NAME}` : "创建账号"}
            </h1>
            <p className="mt-1 text-[14px] text-[var(--sub)]">
              {adminLogin ? "请使用管理员账号登录。" : "使用邮箱和密码。"}
            </p>
          </div>

          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[var(--sub)]">
              邮箱
              <input
                type="email"
                autoComplete="email"
                value={email}
                required
                disabled={!ready}
                onKeyDown={preventSpace}
                onChange={(e) => setEmail(e.target.value.replace(/\s/g, ""))}
                className="rounded-[var(--r-control)] border border-[var(--line-strong)] bg-[var(--inset)] px-3.5 py-2.5 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                placeholder="you@example.com"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[var(--sub)]">
              密码
              <input
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                required
                disabled={!ready}
                minLength={6}
                onKeyDown={preventSpace}
                onChange={(e) => setPassword(e.target.value.replace(/\s/g, ""))}
                className="rounded-[var(--r-control)] border border-[var(--line-strong)] bg-[var(--inset)] px-3.5 py-2.5 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                placeholder="至少 6 个字符"
              />
            </label>

            {error && (
              <div role="alert" className="rounded-[var(--r-control)] border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-[13px] text-[var(--danger)]">
                {error}
              </div>
            )}

            <button data-glass-action="solid"
              type="submit"
              disabled={!ready || pending}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-[var(--r-control)] bg-[var(--brand)] px-4 py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {pending ? "提交中…" : mode === "login" ? "登录" : "创建账号"}
            </button>
          </form>

          <div className="mt-5 text-center text-[13px] text-[var(--sub)]">
            {!adminLogin && (mode === "login" ? (
              <>
                没有账号？{" "}
                <button data-glass-action="solid" type="button" disabled={!ready || pending} className="font-semibold text-[var(--brand)]" onClick={() => { setMode("register"); setError(null); }}>
                  注册
                </button>
              </>
            ) : (
              <>
                已有账号？{" "}
                <button data-glass-action="solid" type="button" disabled={!ready || pending} className="font-semibold text-[var(--brand)]" onClick={() => { setMode("login"); setError(null); }}>
                  登录
                </button>
              </>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
