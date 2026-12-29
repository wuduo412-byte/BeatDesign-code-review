// 客户数据归属：项目/素材以 Platform 用户 ID 为归属键。
// 归属键为 NULL 的历史数据视为「未认领」，任何普通用户都读不到，
// 需要通过 scripts/claim-projects.mjs 显式认领后才能访问。

import { and, eq, inArray, isNotNull } from 'drizzle-orm';

import { project, userAsset } from '@/config/db/schema';
import { getDb } from '@/core/workspace-lib/db-adapter';
import {
  currentUserId,
  hasIdentityContext,
  isSystemContext,
} from './request-context';

/** 当前请求是否具备可用于归属判断的身份（系统身份也算）。 */
export function hasOwnerIdentity(): boolean {
  return isSystemContext() || currentUserId() !== null;
}

/** 未登录时统一返回 404，避免泄露项目是否存在。 */
export function notFoundResponse(message = 'Project not found'): Response {
  return Response.json({ error: message }, { status: 404 });
}

/**
 * 校验当前用户是否拥有该项目。
 * 返回 null 表示放行；返回 Response 表示应直接结束请求。
 */
export async function assertProjectAccess(
  projectId: string,
): Promise<Response | null> {
  if (isSystemContext()) return null;
  const ownerId = currentUserId();
  if (!ownerId) return notFoundResponse();

  const db = await getDb();
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.id, projectId), eq(project.ownerId, ownerId)))
    .limit(1);

  return rows[0] ? null : notFoundResponse();
}

/** 当前用户拥有的项目 ID 列表；用于素材等跨项目查询过滤。 */
export async function ownedProjectIds(): Promise<string[]> {
  const ownerId = currentUserId();
  if (isSystemContext()) {
    const db = await getDb();
    const rows = await db
      .select({ id: project.id })
      .from(project)
      .where(isNotNull(project.ownerId));
    return rows.map((row: { id: string }) => row.id);
  }
  if (!ownerId) return [];
  const db = await getDb();
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.ownerId, ownerId));
  return rows.map((row: { id: string }) => row.id);
}

/** 素材归属：素材若有归属则必须匹配；无归属时回退到来源项目归属。 */
export async function assertAssetAccess(assetId: string): Promise<boolean> {
  if (isSystemContext()) return true;
  const ownerId = currentUserId();
  if (!ownerId) return false;

  const db = await getDb();
  const rows = await db
    .select({
      ownerId: userAsset.ownerId,
      originProjectId: userAsset.originProjectId,
    })
    .from(userAsset)
    .where(eq(userAsset.id, assetId))
    .limit(1);

  const asset = rows[0];
  if (!asset) return false;
  if (asset.ownerId) return asset.ownerId === ownerId;
  if (!asset.originProjectId) return false;

  const ownerRows = await db
    .select({ id: project.id })
    .from(project)
    .where(
      and(
        eq(project.id, asset.originProjectId),
        eq(project.ownerId, ownerId),
      ),
    )
    .limit(1);
  return Boolean(ownerRows[0]);
}

/** 生成任务归属：通过任务关联的项目判断。 */
export async function assertGenerationAccess(
  generationId: string,
): Promise<boolean> {
  if (isSystemContext()) return true;
  const ownerId = currentUserId();
  if (!ownerId) return false;

  const { generationHistory } = await import('@/config/db/schema');
  const db = await getDb();
  const rows = await db
    .select({ projectId: generationHistory.projectId })
    .from(generationHistory)
    .where(eq(generationHistory.id, generationId))
    .limit(1);

  const projectId = rows[0]?.projectId;
  if (!projectId) return false;

  const owned = await db
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.id, projectId), eq(project.ownerId, ownerId)))
    .limit(1);
  return Boolean(owned[0]);
}

/** 当前请求在缺省身份时是否应当被拒绝（用于服务端函数与接口入口）。 */
export function requireIdentity(): Response | null {
  if (isSystemContext()) return null;
  if (currentUserId()) return null;
  return Response.json({ error: 'Authentication required' }, { status: 401 });
}

export { hasIdentityContext };
export { inArray };
