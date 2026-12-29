import { createFileRoute } from '@tanstack/react-router';
import { sql } from 'drizzle-orm';
import { getDb } from '@/core/workspace-lib/db-adapter';
import { readStudioSession } from '@/modules/platform-bridge/server';

// Shared by the account controls and the model catalog.
async function GET({ request }: { request: Request }) {
  const headers = { 'cache-control': 'no-store' };
  try {
    const me = await readStudioSession(request.headers.get('cookie'), true);
    if (!me) return Response.json({ error: 'not signed in' }, { status: 401, headers });
    const model = new URL(request.url).searchParams.get("checkModelReference");
    if (model !== null) {
      if (me.role !== "admin") return Response.json({ error: "需要管理员权限" }, { status: 403, headers });
      const key = JSON.stringify(model);
      const db = await getDb();
      const result = await db.get(sql`select (
        exists(select 1 from generation_history where instr(input, ${key}) > 0 or instr(output, ${key}) > 0 or instr(submitted_params, ${key}) > 0)
        or exists(select 1 from config where value = ${model} or instr(value, ${key}) > 0)
        or exists(select 1 from project_timeline_state where instr(document_json, ${key}) > 0)
        or exists(select 1 from project_organization_state where instr(document_json, ${key}) > 0)
        or exists(select 1 from project_canvas_state where instr(document_json, ${key}) > 0)
        or exists(select 1 from project_workflow_state where instr(form_json, ${key}) > 0 or instr(selection_json, ${key}) > 0 or instr(layout_json, ${key}) > 0)
        or exists(select 1 from workflow_template where instr(definition_json, ${key}) > 0)
      ) as referenced`);
      if (result?.referenced !== 0 && result?.referenced !== 1) {
        return Response.json({ error: "无法核对模型引用" }, { status: 503, headers });
      }
      return Response.json({ referenced: result.referenced === 1 }, { headers });
    }
    return Response.json(me, { headers });
  } catch {
    return Response.json({ error: 'account service unavailable' }, { status: 503, headers });
  }
}

export const Route = createFileRoute('/api/platform/me')({
  server: {
    handlers: { GET },
  },
});
