import type { ProjectSnapshotDocument } from '@/core/projects/project-snapshot';

export type CanvasRecovery = {
  at: number;
  base: ProjectSnapshotDocument | null;
  document: ProjectSnapshotDocument;
  allowEmpty: boolean;
};

export function findCanvasRecovery(prefix: string) {
  try {
    const entries: { key: string; value: CanvasRecovery }[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      try {
        const value: CanvasRecovery = JSON.parse(localStorage.getItem(key) ?? 'null');
        if (Number.isFinite(value?.at) && Array.isArray(value.document?.cards)) entries.push({ key, value });
      } catch {
        // Another tab's invalid entry does not prevent recovery of a valid copy.
      }
    }
    return entries.sort((a, b) => b.value.at - a.value.at)[0] ?? null;
  } catch {
    return null;
  }
}

export function writeCanvasRecovery(key: string, recovery: CanvasRecovery) {
  try {
    localStorage.setItem(key, JSON.stringify(recovery));
    return true;
  } catch {
    return false;
  }
}

export function clearCanvasRecovery(key: string) {
  try { localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
}
