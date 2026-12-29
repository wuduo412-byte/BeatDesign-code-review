import { isAdminReturnPath } from "@/lib/admin-return-path";
import Link from "next/link";

export const metadata = { title: "管理员访问 · AI 视觉创作平台" };

export default async function AdminAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const destination = isAdminReturnPath(next) ? next : "/admin";
  const switchAccount = `/auth/signout?${new URLSearchParams({ next: destination })}`;
  return (
    <main lang="zh-CN" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-6">
      <h1 className="text-2xl font-semibold">需要管理员账号</h1>
      <p className="text-[var(--sub)]">请切换到管理员账号进入运营后台。</p>
      <div className="flex flex-wrap items-center gap-4">
        <form action={switchAccount} method="post">
          <button data-glass-action="frost" className="rounded-full bg-[var(--brand)] px-4 py-2 font-semibold text-[var(--brand-ink)]">
            切换账号
          </button>
        </form>
        <Link data-glass-action="frost" href="http://localhost:3030/" className="underline">返回 BeatDesign</Link>
      </div>
    </main>
  );
}
