import { createFileRoute } from '@tanstack/react-router';

import { listProjectGenerations } from '@/core/effects/project-generations';
import { getProject } from '@/core/projects/projects';

async function GET({ params, request }: { request: Request; params: { projectId: string } }) {
  const project = await getProject({ projectId: params.projectId });
  if (!project) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }

  const studioOnly = new URL(request.url).searchParams.get('surface') === 'studio';
  const items = await listProjectGenerations(params.projectId, 80, studioOnly);
  return Response.json({ items });
}

export const Route = createFileRoute('/api/app/projects/$projectId/generations')(
  {
    server: { handlers: { GET } },
  }
);
