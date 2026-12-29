import { withDatabaseTransaction } from '@/core/db/transaction-context';

import { randomUUID } from 'crypto';
import { resolveProjectCover } from './project-settings';
import { getDb } from '@/core/workspace-lib/db-adapter';
import { project, projectCanvasState } from '@/config/db/schema';
import {
  type ProjectSnapshotDocument,
  createEmptyProjectSnapshot,
  hasProjectSnapshotVersionConflict,
  isDestructiveEmptyProjectSnapshot,
  normalizeProjectSnapshotDocument,
} from '@/core/projects/project-snapshot';
import { and, desc, eq } from 'drizzle-orm';
import {
  currentUserId,
  isUnscopedContext,
} from '@/modules/platform-bridge/request-context';
import {
  defaultWorkspaceMode,
  resolveWorkspaceMode,
  type WorkspaceMode,
} from '@/config/workspace-modes';

const DEFAULT_PROJECT_NAME = 'Untitled project';

const trimProjectName = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_PROJECT_NAME;
};

export const createProject = async ({
  name,
  initialSnapshot,
  workspaceMode = defaultWorkspaceMode,
}: {
  name?: string | null;
  initialSnapshot?: ProjectSnapshotDocument;
  workspaceMode?: WorkspaceMode;
}) => {
  const id = randomUUID();
  const now = new Date();
  const document = initialSnapshot ?? createEmptyProjectSnapshot();

  // 归属写入只发生在服务端：ownerId 来自 Platform 会话，客户端无法指定。
  const ownerId = currentUserId();
  if (!isUnscopedContext() && !ownerId) {
    throw new Error('Authentication required');
  }

  await withDatabaseTransaction(async () => {
    const transaction = await getDb();
    await transaction.insert(project).values({
    id,
    ownerId: ownerId ?? null,
    name: trimProjectName(name),
    coverAssetId: null,
    coverMode: 'auto',
    status: 'active',
    currentStateVersion: 1,
    lastWorkspaceMode: resolveWorkspaceMode(workspaceMode),
    lastOpenedAt: now,
    createdAt: now,
    updatedAt: now,
  });

    await transaction.insert(projectCanvasState).values({
    projectId: id,
    documentJson: document,
    version: 1,
    updatedAt: now,
  });

  });

  return {
    id,
    name: trimProjectName(name),
    snapshot: document,
  };
};

export const loadProjects = async ({ limit = 24 }: { limit?: number }) => {
  const db = await getDb();
  const ownerId = currentUserId();
  if (!isUnscopedContext() && !ownerId) return [];
  const projects = await db
    .select()
    .from(project)
    .where(
      ownerId
        ? and(eq(project.status, 'active'), eq(project.ownerId, ownerId))
        : eq(project.status, 'active')
    )
    .orderBy(
      desc(project.lastOpenedAt),
      desc(project.updatedAt),
      desc(project.createdAt)
    )
    .limit(limit);

  return Promise.all(
    projects.map(async (entry: any) => ({
      ...entry,
      coverImageUrl: (await resolveProjectCover(db, entry))?.publicUrl ?? null,
    }))
  );
};

export const getProject = async ({ projectId }: { projectId: string }) => {
  const ownerId = currentUserId();
  // 未登录且非系统上下文：一律视为不存在，避免任何接口绕过归属。
  if (!isUnscopedContext() && !ownerId) return null;

  const db = await getDb();
  const rows = await db
    .select()
    .from(project)
    .where(
      ownerId
        ? and(eq(project.id, projectId), eq(project.ownerId, ownerId))
        : eq(project.id, projectId)
    )
    .limit(1);

  return rows[0] ?? null;
};

export const getActiveProject = async ({
  projectId,
}: {
  projectId: string;
}) => {
  const currentProject = await getProject({ projectId });
  return currentProject?.status === 'active' ? currentProject : null;
};

export const renameProject = async ({
  projectId,
  name,
}: {
  projectId: string;
  name: string;
}) => {
  const nextName = trimProjectName(name);
  const db = await getDb();
  const ownerId = currentUserId();
  await db
    .update(project)
    .set({
      name: nextName,
      updatedAt: new Date(),
    })
    .where(
      ownerId
        ? and(eq(project.id, projectId), eq(project.ownerId, ownerId))
        : eq(project.id, projectId)
    );

  return nextName;
};

export const markProjectOpened = async ({
  projectId,
  workspaceMode,
}: {
  projectId: string;
  workspaceMode?: WorkspaceMode;
}) => {
  const db = await getDb();
  const now = new Date();
  const ownerId = currentUserId();
  await db
    .update(project)
    .set({
      lastOpenedAt: now,
      ...(workspaceMode
        ? { lastWorkspaceMode: resolveWorkspaceMode(workspaceMode) }
        : {}),
    })
    .where(
      ownerId
        ? and(eq(project.id, projectId), eq(project.ownerId, ownerId))
        : eq(project.id, projectId)
    );
};

export const loadProjectWithLatestSnapshot = async ({
  projectId,
}: {
  projectId: string;
}) => {
  const db = await getDb();
  const currentProject = await getActiveProject({ projectId });
  if (!currentProject) {
    return null;
  }

  const snapshotRows = await db
    .select()
    .from(projectCanvasState)
    .where(eq(projectCanvasState.projectId, projectId))
    .limit(1);

  return {
    project: currentProject,
    snapshotVersion: snapshotRows[0]?.version ?? 1,
    snapshot: normalizeProjectSnapshotDocument(
      snapshotRows[0]?.documentJson ?? createEmptyProjectSnapshot()
    ),
  };
};

export const deleteProjects = async ({
  projectIds,
}: {
  projectIds: string[];
}) => {
  if (projectIds.length === 0) return;

  const db = await getDb();
  const now = new Date();
  const ownerId = currentUserId();

  for (const projectId of projectIds) {
    await db
      .update(project)
      .set({
        status: 'deleted',
        deletedAt: now,
        updatedAt: now,
      })
      .where(
        ownerId
          ? and(eq(project.id, projectId), eq(project.ownerId, ownerId))
          : eq(project.id, projectId)
      );
  }
};

const saveProjectSnapshotInsideTransaction = async ({
  projectId,
  document,
  baseVersion,
  allowEmpty = false,
}: {
  projectId: string;
  document: ProjectSnapshotDocument;
  baseVersion?: number | null;
  allowEmpty?: boolean;
}) => {
  const db = await getDb();
  const currentProject = await getActiveProject({ projectId });
  if (!currentProject) {
    throw new Error('Project not found');
  }

  const normalizedDocument = normalizeProjectSnapshotDocument(document);
  const stateRows = await db
    .select()
    .from(projectCanvasState)
    .where(eq(projectCanvasState.projectId, projectId))
    .limit(1);

  const currentState = stateRows[0] ?? null;
  if (
    document.version !== 4 &&
    (currentState?.documentJson as ProjectSnapshotDocument)?.organization
  )
    throw new Error(
      'This Canvas uses organization metadata. Reload with the current client before saving.'
    );
  const { validateOrganizationBindings } =
    await import('@/core/organization/service');
  await validateOrganizationBindings(projectId, normalizedDocument);
  const previousDocument = currentState
    ? normalizeProjectSnapshotDocument(currentState.documentJson)
    : null;
  if (
    previousDocument &&
    isDestructiveEmptyProjectSnapshot({
      previous: previousDocument,
      next: normalizedDocument,
    }) &&
    !allowEmpty
  ) {
    const error = new Error(
      'Refusing to replace a non-empty project snapshot with an unconfirmed empty snapshot'
    );
    error.name = 'ProjectSnapshotDestructiveEmptyRejected';
    throw error;
  }
  const nextSerialized = JSON.stringify(normalizedDocument);
  const previousSerialized = previousDocument
    ? JSON.stringify(previousDocument)
    : null;

  const throwVersionConflict = (currentVersion: number) => {
    const error = new Error('Project snapshot version conflict') as Error & {
      currentVersion?: number;
    };
    error.name = 'ProjectSnapshotVersionConflict';
    error.currentVersion = currentVersion;
    throw error;
  };

  if (
    currentState &&
    hasProjectSnapshotVersionConflict({
      currentVersion: currentState.version,
      baseVersion,
      documentChanged: previousSerialized !== nextSerialized,
    })
  ) {
    throwVersionConflict(currentState.version);
  }
  const nextVersion = (currentState?.version ?? 0) + 1;
  const now = new Date();

  if (previousSerialized !== nextSerialized) {
    if (currentState) {
      const updated = await db
        .update(projectCanvasState)
        .set({
          documentJson: normalizedDocument,
          version: nextVersion,
          updatedAt: now,
        })
        .where(
          and(
            eq(projectCanvasState.projectId, projectId),
            eq(projectCanvasState.version, baseVersion as number)
          )
        )
        .returning({ version: projectCanvasState.version });
      if (updated.length === 0) {
        const latest = await db
          .select({ version: projectCanvasState.version })
          .from(projectCanvasState)
          .where(eq(projectCanvasState.projectId, projectId))
          .limit(1);
        throwVersionConflict(latest[0]?.version ?? currentState.version);
      }
    } else {
      const inserted = await db
        .insert(projectCanvasState)
        .values({
          projectId,
          documentJson: normalizedDocument,
          version: nextVersion,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning({ version: projectCanvasState.version });
      if (inserted.length === 0) {
        const latest = await db
          .select({ version: projectCanvasState.version })
          .from(projectCanvasState)
          .where(eq(projectCanvasState.projectId, projectId))
          .limit(1);
        throwVersionConflict(latest[0]?.version ?? 1);
      }
    }

    await db
      .update(project)
      .set({
        currentStateVersion: nextVersion,
        updatedAt: now,
        lastOpenedAt: now,
      })
      .where(eq(project.id, projectId));
  } else {
    await db
      .update(project)
      .set({
        lastOpenedAt: now,
      })
      .where(eq(project.id, projectId));
  }

  return {
    version:
      previousSerialized === nextSerialized
        ? (currentState?.version ?? 1)
        : nextVersion,
  };
};

export const saveProjectSnapshot = (
  input: Parameters<typeof saveProjectSnapshotInsideTransaction>[0]
) => withDatabaseTransaction(() => saveProjectSnapshotInsideTransaction(input));
