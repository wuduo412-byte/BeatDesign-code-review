import { LogsPanel, type LogRow } from "@/components/app/logs-panel";
import { requireAdmin } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "事件日志 · AI 视觉创作平台" };

export const dynamic = "force-dynamic";

// Admin-only event log: failures, security/abuse signals, billing anomalies,
// admin actions. One place for owners to look for bugs/audits at launch.
export default async function AdminLogsPage() {
  await requireAdmin("/admin/logs");
  const admin = createAdminClient();

  const { data: events } = await admin
    .from("event_log")
    .select("id, created_at, level, category, summary, detail, user_id, job_id")
    .order("created_at", { ascending: false })
    .limit(300);

  // Resolve emails for the events' users in one bounded query.
  const userIds = [...new Set((events ?? []).map((e: Record<string, any>) => e.user_id).filter(Boolean))] as string[];
  const { data: users } = userIds.length
    ? await admin.from("profiles").select("id, email").in("id", userIds)
    : { data: [] as { id: string; email: string }[] };
  const emailById = new Map((users ?? []).map((u: Record<string, any>) => [u.id, u.email]));

  const rows: LogRow[] = (events ?? []).map((e: Record<string, any>) => ({
    id: e.id as string,
    created_at: e.created_at as string,
    level: e.level as LogRow["level"],
    category: e.category as string,
    summary: e.summary as string,
    email: e.user_id ? (emailById.get(e.user_id as string) ?? null) : null,
    job_id: (e.job_id as string) ?? null,
    detail: e.detail,
  }));

  return <LogsPanel rows={rows} />;
}
