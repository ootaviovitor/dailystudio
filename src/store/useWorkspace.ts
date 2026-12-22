import { useCallback, useEffect, useRef, useState } from 'react';
import type { DesignProject, FavoriteLayer, ProjectFormatId, SavedTemplate, SidebarTab } from '../types';
import { montageProject, snapshotSchema } from './workspaceModel';
import {
  activeEntry, addProjectToWorkspace, convertProjectWithMedia, createBlankProject, deleteProjectLocally,
  duplicateProjectWithMedia, loadWorkspace, projectMediaIds, queueItem, queueTemplate, readWorkspace,
  receiveSnapshot, recoverProjectWithMedia, renameProject, saveProjectDocument, sameProject, setProjectArchived,
  updateWorkspace, type SentWorkspaceChanges, type WorkspaceData,
} from './workspaceData';

export interface ProjectMutationResult {
  projectId: string | null;
  missingMediaIds: string[];
}

export function useWorkspace(account: string, canSync: boolean) {
  const [data, setData] = useState<WorkspaceData>();
  const [storageError, setStorageError] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [hasSynced, setHasSynced] = useState(false);
  const [localWrites, setLocalWrites] = useState(0);
  const [choosingVersion, setChoosingVersion] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const alive = useRef(false);
  const channel = useRef<BroadcastChannel | undefined>(undefined);

  const accept = useCallback((next: WorkspaceData) => {
    if (alive.current) setData((previous) => !previous || next.generation >= previous.generation ? next : previous);
  }, []);

  useEffect(() => {
    alive.current = true;
    const shared = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('daily-studio-workspace');
    channel.current = shared;
    if (shared) shared.onmessage = (event) => {
      if (event.data === account) void readWorkspace(account).then((value) => {
        if (value) accept(value);
      }).catch(() => {});
    };
    let stopped = false;
    setStorageError(false);
    void loadWorkspace(account).then((value) => {
      if (!stopped) accept(value);
    }).catch(() => {
      if (!stopped) setStorageError(true);
    });
    return () => {
      alive.current = false;
      stopped = true;
      shared?.close();
      channel.current = undefined;
    };
  }, [account, accept, loadAttempt]);

  const commit = useCallback(async (edit: (previous: WorkspaceData) => WorkspaceData, remote = false): Promise<boolean> => {
    if (!remote) setLocalWrites((count) => count + 1);
    try {
      const next = await updateWorkspace(account, edit);
      accept(next);
      if (alive.current) {
        setStorageError(false);
        channel.current?.postMessage(account);
      }
      return true;
    } catch {
      if (alive.current) setStorageError(true);
      return false;
    } finally {
      if (!remote && alive.current) setLocalWrites((count) => count - 1);
    }
  }, [accept, account]);

  const changeSection = useCallback((section: SidebarTab) =>
    commit((previous) => ({ ...previous, section })), [commit]);

  const saveDocument = useCallback((
    projectId: string,
    document: DesignProject,
    basedOn: DesignProject,
    observedRevision: number,
  ) => commit((previous) => saveProjectDocument(previous, projectId, document, basedOn, observedRevision)), [commit]);

  const saveFavorite = (favorite: FavoriteLayer) =>
    commit((previous) => queueItem(previous, { kind: 'favorite', id: favorite.id, value: favorite }));
  const removeFavorite = (id: string) =>
    commit((previous) => queueItem(previous, { kind: 'favorite', id, value: null }));
  const saveTemplate = (template: SavedTemplate) => commit((previous) => queueTemplate(previous, template));
  const removeTemplate = (id: string) =>
    commit((previous) => queueItem(previous, { kind: 'template', id, value: null }));

  const requestSnapshot = useCallback(async (projectId?: string | null) => {
    const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    const response = await fetch('/api/editor' + query, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Editor-Account': account },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Workspace sync failed');
    return snapshotSchema.parse(await response.json());
  }, [account]);

  const ensureProjectDocument = useCallback(async (projectId: string): Promise<boolean> => {
    const latest = await readWorkspace(account);
    const entry = latest?.projects[projectId];
    const summary = latest?.remoteSummaries[projectId];
    const needsFetch = !entry || (!entry.draft && !entry.conflict && Boolean(summary) && summary!.revision > entry.revision);
    if (!needsFetch) return Boolean(entry);
    if (!canSync || !navigator.onLine) return Boolean(entry);
    try {
      const remote = await requestSnapshot(projectId);
      const ok = await commit((current) => receiveSnapshot(current, remote, { items: [] }), true);
      if (!ok) return Boolean(entry);
      const after = await readWorkspace(account);
      setSyncError(false);
      setHasSynced(true);
      return Boolean(after?.projects[projectId]);
    } catch {
      setSyncError(true);
      return Boolean(entry);
    }
  }, [account, canSync, commit, requestSnapshot]);

  const createProject = useCallback(async (name: string, formatId: ProjectFormatId): Promise<string | null> => {
    const project = createBlankProject(formatId, { name });
    const ok = await commit((previous) => addProjectToWorkspace(previous, project, { activate: true }));
    return ok ? project.id : null;
  }, [commit]);

  const renameProjectById = useCallback(async (projectId: string, name: string) => {
    if (!await ensureProjectDocument(projectId)) return false;
    return commit((previous) => renameProject(previous, projectId, name));
  }, [commit, ensureProjectDocument]);

  const archiveProject = useCallback(async (projectId: string) => {
    if (!await ensureProjectDocument(projectId)) return false;
    return commit((previous) => setProjectArchived(previous, projectId, true));
  }, [commit, ensureProjectDocument]);

  const restoreProject = useCallback(async (projectId: string) => {
    if (!await ensureProjectDocument(projectId)) return false;
    return commit((previous) => setProjectArchived(previous, projectId, false));
  }, [commit, ensureProjectDocument]);

  const deleteProject = useCallback((projectId: string) =>
    commit((previous) => deleteProjectLocally(previous, projectId)), [commit]);

  const duplicateProject = useCallback(async (projectId: string): Promise<ProjectMutationResult> => {
    if (!await ensureProjectDocument(projectId)) return { projectId: null, missingMediaIds: [] };
    const current = await readWorkspace(account);
    const source = current?.projects[projectId];
    if (!source) return { projectId: null, missingMediaIds: [] };
    const result = await duplicateProjectWithMedia(account, source.document);
    const ok = await commit((previous) => addProjectToWorkspace(previous, result.project, { activate: false }));
    return { projectId: ok ? result.project.id : null, missingMediaIds: result.missingMediaIds };
  }, [account, commit, ensureProjectDocument]);

  const convertProject = useCallback(async (projectId: string, targetFormatId: ProjectFormatId): Promise<ProjectMutationResult> => {
    if (!await ensureProjectDocument(projectId)) return { projectId: null, missingMediaIds: [] };
    const current = await readWorkspace(account);
    const source = current?.projects[projectId];
    if (!source) return { projectId: null, missingMediaIds: [] };
    const result = await convertProjectWithMedia(account, source.document, targetFormatId);
    const ok = await commit((previous) => addProjectToWorkspace(previous, result.project, { activate: true }));
    return { projectId: ok ? result.project.id : null, missingMediaIds: result.missingMediaIds };
  }, [account, commit, ensureProjectDocument]);

  const openProject = useCallback(async (projectId: string): Promise<boolean> => {
    if (!await ensureProjectDocument(projectId)) return false;
    const latest = await readWorkspace(account);
    const entry = latest?.projects[projectId];
    const summary = latest?.remoteSummaries[projectId];
    const remoteArchived = Boolean(summary && entry && summary.revision > entry.revision && summary.archivedAt !== null);
    if (!entry || entry.document.archivedAt !== null || remoteArchived) return false;
    return commit((previous) => previous.activeProjectId === projectId
      ? previous : { ...previous, activeProjectId: projectId });
  }, [account, commit, ensureProjectDocument]);

  const recoverDeletedProject = useCallback(async (recoveryProjectId: string): Promise<ProjectMutationResult> => {
    const latest = await readWorkspace(account);
    const recovery = latest?.recoveries.find((item) => item.projectId === recoveryProjectId);
    if (!recovery) return { projectId: null, missingMediaIds: [] };
    const result = await recoverProjectWithMedia(account, recovery);
    const oldMediaIds = projectMediaIds(recovery.document);
    const ok = await commit((previous) => {
      const base: WorkspaceData = {
        ...previous,
        recoveries: previous.recoveries.filter((item) => item.projectId !== recoveryProjectId),
        notices: previous.notices.filter((notice) =>
          notice.recoveryProjectId !== recoveryProjectId
          && !(notice.kind === 'active-project-deleted' && notice.projectId === recoveryProjectId)),
        pendingMediaCleanup: [...previous.pendingMediaCleanup, ...oldMediaIds],
      };
      return addProjectToWorkspace(base, result.project, { activate: true });
    });
    return { projectId: ok ? result.project.id : null, missingMediaIds: result.missingMediaIds };
  }, [account, commit]);

  const dismissNotice = useCallback((noticeId: string) => commit((previous) => {
    const notice = previous.notices.find((item) => item.id === noticeId);
    if (!notice) return previous;
    const recovery = notice.recoveryProjectId
      ? previous.recoveries.find((item) => item.projectId === notice.recoveryProjectId) : undefined;
    return {
      ...previous,
      notices: previous.notices.filter((item) => item.id !== noticeId),
      ...(recovery ? {
        recoveries: previous.recoveries.filter((item) => item.projectId !== recovery.projectId),
        pendingMediaCleanup: [...previous.pendingMediaCleanup, ...projectMediaIds(recovery.document)],
      } : {}),
    };
  }), [commit]);

  async function chooseProjectConflict(projectId: string, revision: number, keepMine: boolean) {
    if (!canSync || choosingVersion) return;
    setChoosingVersion(true);
    try {
      const remote = await requestSnapshot(projectId);
      await commit((previous) => {
        const latest = receiveSnapshot(previous, remote, { items: [] });
        const entry = latest.projects[projectId];
        if (!entry?.conflict || entry.conflict.revision !== revision
          || remote.projectId !== projectId || remote.revision !== revision) return latest;
        if (keepMine) {
          if (remote.document && sameProject(entry.document, remote.document)) {
            return {
              ...latest,
              projects: {
                ...latest.projects,
                [projectId]: { ...entry, revision, conflict: undefined, draft: undefined },
              },
            };
          }
          return {
            ...latest,
            projects: {
              ...latest.projects,
              [projectId]: {
                ...entry,
                revision,
                conflict: undefined,
                draft: { id: crypto.randomUUID(), baseRevision: revision, document: entry.document },
              },
            },
          };
        }
        if (!remote.document) return latest;
        return {
          ...latest,
          activeProjectId: latest.activeProjectId === projectId && remote.document.archivedAt !== null
            ? null : latest.activeProjectId,
          projects: {
            ...latest.projects,
            [projectId]: {
              ...entry,
              document: remote.document,
              revision,
              conflict: undefined,
              draft: undefined,
            },
          },
        };
      });
      setSyncError(false);
    } catch {
      setSyncError(true);
    } finally {
      setChoosingVersion(false);
    }
  }

  const ready = data !== undefined;
  const synchronize = useRef<() => void>(() => {});
  useEffect(() => {
    if (!ready || !canSync) return;
    const lifetime = new AbortController();
    let running = false;
    const sync = async () => {
      if (running || !navigator.onLine || lifetime.signal.aborted) return;
      running = true;
      try {
        const send = async () => {
          const latest = await readWorkspace(account);
          if (!latest || lifetime.signal.aborted) return;
          const drafts = Object.entries(latest.projects).flatMap(([projectId, entry]) => {
            if (!entry.draft || entry.conflict) return [];
            return [{
              projectId,
              mutationId: entry.draft.id,
              baseRevision: entry.draft.baseRevision,
              document: montageProject(entry.draft.document),
            }];
          }).slice(0, 25);
          const deletions = latest.pendingDeletions.slice(0, 25).map((deletion) => ({
            projectId: deletion.projectId,
            mutationId: deletion.mutationId,
            baseRevision: deletion.baseRevision,
          }));
          const items = latest.pending.slice(0, 25);
          const requestedProjectId = latest.activeProjectId && latest.projects[latest.activeProjectId]
            ? latest.activeProjectId : null;
          const dirty = drafts.length > 0 || deletions.length > 0 || items.length > 0;
          const query = !dirty && requestedProjectId ? `?projectId=${encodeURIComponent(requestedProjectId)}` : '';
          const sent: SentWorkspaceChanges = { drafts, deletions, items, projectId: requestedProjectId };
          const response = await fetch('/api/editor' + query, {
            method: dirty ? 'POST' : 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'X-Editor-Account': account, ...(dirty ? { 'Content-Type': 'application/json' } : {}) },
            body: dirty ? JSON.stringify({
              ...(requestedProjectId ? { projectId: requestedProjectId } : {}),
              drafts,
              deletions,
              items,
            }) : undefined,
            signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(15000)]),
          });
          if (!response.ok) throw new Error('Workspace sync failed');
          const remote = snapshotSchema.parse(await response.json());
          if (!lifetime.signal.aborted && await commit((current) => receiveSnapshot(current, remote, sent), true)) {
            setSyncError(false);
            setHasSynced(true);
          }
        };
        if (navigator.locks) {
          await navigator.locks.request('daily-studio-sync:' + account, { ifAvailable: true }, (lock) => lock ? send() : undefined);
        } else {
          await send();
        }
      } catch {
        if (!lifetime.signal.aborted) setSyncError(true);
      } finally {
        running = false;
      }
    };
    synchronize.current = () => void sync();
    const tick = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    window.addEventListener('online', tick);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    const interval = setInterval(tick, 15000);
    void sync();
    return () => {
      lifetime.abort();
      synchronize.current = () => {};
      clearInterval(interval);
      window.removeEventListener('online', tick);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [account, canSync, commit, ready]);

  const queued = data?.pending.length ?? 0;
  const pendingDraftKey = data
    ? Object.entries(data.projects)
      .filter(([, entry]) => entry.draft && !entry.conflict)
      .map(([id, entry]) => `${id}:${entry.draft!.id}:${entry.draft!.baseRevision}`)
      .sort()
      .join('|')
    : '';
  const pendingDeletionKey = data
    ? data.pendingDeletions.map((deletion) => `${deletion.projectId}:${deletion.mutationId}:${deletion.baseRevision}`).sort().join('|')
    : '';
  const lastItem = data?.pending.at(-1);
  const lastItemKey = lastItem && [lastItem.kind, lastItem.id, !!lastItem.value].join(':');
  const activeId = data?.activeProjectId ?? null;
  useEffect(() => {
    if (!canSync || (!pendingDraftKey && !queued && !pendingDeletionKey && !activeId)) return;
    const timer = setTimeout(() => synchronize.current(), 750);
    return () => clearTimeout(timer);
  }, [canSync, activeId, pendingDraftKey, pendingDeletionKey, lastItemKey, queued]);

  return {
    data, storageError, syncError, hasSynced, localWrites, choosingVersion, changeSection, saveDocument,
    saveFavorite, removeFavorite, saveTemplate, removeTemplate, chooseProjectConflict,
    createProject, renameProject: renameProjectById, duplicateProject, convertProject, archiveProject, restoreProject,
    deleteProject, openProject, ensureProjectDocument, recoverDeletedProject, dismissNotice,
    activeEntry: data ? activeEntry(data) : undefined,
    retryLoad: () => setLoadAttempt((previous) => previous + 1),
  };
}

export type WorkspaceController = ReturnType<typeof useWorkspace> & { data: WorkspaceData };
