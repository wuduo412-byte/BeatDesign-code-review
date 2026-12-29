import { sql } from 'drizzle-orm';
import { generationHistory, projectCanvasState } from '@/config/db/schema';

// Older quick edits have no sourceCardId. Their result cards still carry the generation ID.
export const studioHistoryFilter = sql`(
  json_extract(${generationHistory.input}, '$._source.sourceSurface') = 'studio'
  or (
    json_extract(${generationHistory.input}, '$._source.sourceSurface') is null
    and json_extract(${generationHistory.input}, '$._source.canvasSource') is null
    and json_extract(${generationHistory.output}, '$.sourceCardId') is null
    and not exists (
      select 1 from ${projectCanvasState} as canvas,
        json_each(canvas.document_json, '$.cards') as card
      where canvas.project_id = ${generationHistory.projectId}
        and json_extract(card.value, '$.sourceGenerationId') = ${generationHistory.id}
    )
  )
)`;
