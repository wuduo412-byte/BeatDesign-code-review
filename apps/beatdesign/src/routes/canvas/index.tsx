import { createFileRoute } from '@tanstack/react-router';

import { ProductionWorkbench } from '@/components/app/production-workbench';
import { CreateProjectRoutePage } from '@/components/app/create-project-route-page';
import { loadCreateProjectRoute } from '@/core/projects/create-project-route-loader';

const validateProjectIntent = (search: Record<string, unknown>) => ({
  target: (search.target as string) || undefined,
  model: (search.model as string) || undefined,
  prompt: (search.prompt as string) || undefined,
});

export const Route = createFileRoute('/canvas/')({
  validateSearch: validateProjectIntent,
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ deps }) => loadCreateProjectRoute(deps.search, 'canvas'),
  component: CanvasRouteComponent,
});

function CanvasRouteComponent() {
  const data = Route.useLoaderData();
  return data.target || data.model || data.prompt
    ? <CreateProjectRoutePage data={data} />
    : <ProductionWorkbench initialTab="canvas" />;
}
