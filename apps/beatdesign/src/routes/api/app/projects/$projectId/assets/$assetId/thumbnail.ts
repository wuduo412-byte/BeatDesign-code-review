import { createFileRoute } from '@tanstack/react-router';
import { getProjectVideoThumbnailResponse } from '@/core/projects/project-video-thumbnail';
import { assertProjectAccess } from '@/modules/platform-bridge/ownership';

export const Route = createFileRoute('/api/app/projects/$projectId/assets/$assetId/thumbnail')({
  server: { handlers: { GET: async ({ request, params }) => {
    const denied = await assertProjectAccess(params.projectId);
    if (denied) return denied;
    return getProjectVideoThumbnailResponse(request, params);
  } } },
});
