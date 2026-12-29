import { createFileRoute } from '@tanstack/react-router';
import { and, count, desc, eq, gt, max, ne, or, isNull, isNotNull, sql } from 'drizzle-orm';
import { generationHistory, project, projectCanvasState } from '@/config/db/schema';
import { studioHistoryFilter } from '@/core/effects/studio-history-filter';
import { getDb } from '@/core/workspace-lib/db-adapter';
import { currentUserId } from '@/modules/platform-bridge/request-context';

import { validateTrustedWorkspaceJsonMutation } from '@/lib/trusted-local-request';

async function POST({ request }: { request: Request }) {
  const ownerId = currentUserId();
  if (!ownerId) return Response.json({ error: '请先登录。' }, { status: 401 });
  const trust = validateTrustedWorkspaceJsonMutation(request);
  if (!trust.ok) return Response.json({ error: '无法确认请求来源。' }, { status: trust.status });
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== 'string' || typeof body?.archived !== 'boolean') {
    return Response.json({ error: '画布参数无效。' }, { status: 400 });
  }
  const db = await getDb();
  const [updated] = await db
    .update(project)
    .set({ canvasArchivedAt: body.archived ? new Date() : null })
    .where(
      and(eq(project.id, body.id), eq(project.ownerId, ownerId), eq(project.status, 'active'))
    )
    .returning({ id: project.id });
  return updated
    ? Response.json(updated)
    : Response.json({ error: '找不到该画布。' }, { status: 404 });
}

async function GET() {
  const ownerId = currentUserId();
  if (!ownerId) return Response.json({ error: '请登录后查看工作台。' }, { status: 401 });
  const db = await getDb();
  const owned = and(eq(project.ownerId, ownerId), eq(project.status, 'active'));
  // Studio also creates an empty snapshot. Shared projects enter both lists once edited.
  const hasCanvas = or(
    ne(project.lastWorkspaceMode, 'studio'),
    gt(projectCanvasState.version, 1),
    sql`json_array_length(${projectCanvasState.documentJson}, '$.cards') > 0`
  );
  const [canvases, history, archivedCanvases] = await Promise.all([
    db
      .select({
        id: project.id,
        name: sql<string>`coalesce(${project.canvasName}, ${project.name})`,
        revision: project.settingsRevision,
        updatedAt: project.updatedAt,
      })
      .from(project)
      .leftJoin(projectCanvasState, eq(projectCanvasState.projectId, project.id))
      .where(and(owned, hasCanvas, isNull(project.canvasArchivedAt)))
      .orderBy(desc(project.updatedAt), desc(project.createdAt), desc(project.id)),
    db
      .select({
        id: project.id,
        name: project.name,
        revision: project.settingsRevision,
        updatedAt: max(generationHistory.createdAt),
        count: count(),
      })
      .from(generationHistory)
      .innerJoin(project, eq(project.id, generationHistory.projectId))
      .where(and(owned, studioHistoryFilter))
      .groupBy(project.id)
      .orderBy(desc(max(generationHistory.createdAt)), desc(project.id)),
    db
      .select({ id: project.id, revision: project.settingsRevision, name: sql<string>`coalesce(${project.canvasName}, ${project.name})`, updatedAt: project.updatedAt })
      .from(project)
      .where(and(owned, isNotNull(project.canvasArchivedAt)))
      .orderBy(desc(project.canvasArchivedAt)),
  ]);
  return Response.json(
    { canvases, history, archivedCanvases },
    { headers: { 'cache-control': 'private, no-store' } }
  );
}

export const Route = createFileRoute('/api/app/workbench')({
  server: { handlers: { GET, POST } },
});
