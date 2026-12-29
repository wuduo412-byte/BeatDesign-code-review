import Link from "next/link";
import type { ReactNode } from "react";

export const metadata = { title: "运营后台 · AI 视觉创作平台" };

const links = [
  ["/admin", "用户管理"],
  ["/admin#recent-jobs", "生成任务"],
  ["/admin/billing", "订单与积分"],
  ["/admin/channels", "渠道管理"],
  ["/admin/providers", "模型管理"],
  ["/admin/logs", "事件日志"],
] as const;

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div lang="zh-CN" className="min-h-dvh lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-6 border-b border-slate-800 bg-slate-950 px-4 py-5 text-slate-100 lg:sticky lg:top-0 lg:h-dvh lg:border-b-0 lg:border-r">
        <Link href="/admin" className="px-2 text-lg font-semibold">运营后台</Link>
        <nav aria-label="运营导航" className="flex flex-wrap gap-1 lg:flex-col">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-2 py-2 text-sm hover:bg-slate-800">
              {label}
            </Link>
          ))}
        </nav>
        <form action="/auth/signout?next=%2Fadmin" method="post" className="lg:mb-9 lg:mt-auto">
          <button data-glass-action="frost" className="rounded-lg px-2 py-2 text-sm text-slate-300 hover:bg-slate-800">退出后台</button>
        </form>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
