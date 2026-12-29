import { getDb } from "@/lib/local/pg";

type Actor = { id: string; email: string };
type Audit = {
  action: string; targetType: string; targetId: string; before: unknown; after: unknown;
};

export async function writeAdminAudit(actor: Actor, event: Audit) {
  try {
    const db = await getDb();
    const detail = { kind: "admin_audit", ...event, actorId: actor.id, actorEmail: actor.email, at: new Date().toISOString() };
    await db.query(
      "insert into public.event_log (category,user_id,summary,detail) values ('admin',$1,$2,$3::jsonb)",
      [actor.id, event.action, JSON.stringify(detail)],
    );
  } catch (error) {
    console.error("[admin_audit] write failed", event.action, event.targetId, error);
  }
}
