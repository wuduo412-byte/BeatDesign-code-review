// Server-only audit/event logger. Writes to public.event_log via the service
// role. Fire-and-forget: logging must NEVER throw into or slow down the caller
// (a failed log is itself swallowed + console.error'd). RAW provider/internal
// detail is safe to store here 鈥?the table is admin-only (RLS, no policies).
import type { DbClient } from "@/lib/db-client";

export type LogLevel = "info" | "warn" | "error";
export type LogCategory =
  | "generation"
  | "billing"
  | "security"
  | "moderation"
  | "admin"
  | "system";

export interface LogEvent {
  level?: LogLevel;
  category: LogCategory;
  summary: string;
  userId?: string | null;
  jobId?: string | null;
  detail?: unknown; // raw error text / context object 鈥?admin-only
}

// Detail is normalized to a JSON-safe object and size-capped so a giant
// provider payload can't bloat the row.
function normalizeDetail(detail: unknown): Record<string, unknown> | null {
  if (detail == null) return null;
  try {
    if (detail instanceof Error) {
      return { message: detail.message, stack: detail.stack?.slice(0, 4000) };
    }
    if (typeof detail === "string") return { text: detail.slice(0, 8000) };
    const json = JSON.parse(JSON.stringify(detail));
    const str = JSON.stringify(json);
    return str.length > 8000 ? { text: str.slice(0, 8000) } : (json as Record<string, unknown>);
  } catch {
    return { text: String(detail).slice(0, 8000) };
  }
}

export async function logEvent(admin: DbClient, e: LogEvent): Promise<void> {
  try {
    await admin.from("event_log").insert({
      level: e.level ?? "info",
      category: e.category,
      summary: e.summary.slice(0, 500),
      user_id: e.userId ?? null,
      job_id: e.jobId ?? null,
      detail: normalizeDetail(e.detail),
    });
  } catch (err) {
    console.error("logEvent failed:", (err as Error).message);
  }
}
