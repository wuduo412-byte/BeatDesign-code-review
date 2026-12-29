import { createFileRoute } from '@tanstack/react-router';
import { loadProjectRevision } from '@/core/projects/project-revision';
import { assertProjectAccess } from '@/modules/platform-bridge/ownership';

export const Route = createFileRoute('/api/app/projects/$projectId/revision')({
  server: { handlers: { GET: async ({ params }) => {
    const denied = await assertProjectAccess(params.projectId);
    if (denied) return denied;
    const revision = await loadProjectRevision(params.projectId);
    return revision
      ? Response.json(revision, { headers: { 'cache-control': 'no-store' } })
      : Response.json({ error: 'Project not found' }, { status: 404 });
  } } },
});
