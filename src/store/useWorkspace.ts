import { useCallback, useEffect, useRef, useState } from 'react';
import type { DesignProject, FavoriteLayer, SavedTemplate, SidebarTab } from '../types';
import { montageProject, snapshotSchema } from './workspaceModel';
import {
  loadWorkspace, mergeProjectChanges, queueItem, queueTemplate, readWorkspace, receiveSnapshot, sameProject,
  updateWorkspace, type WorkspaceData,
} from './workspaceData';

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

  const saveDocument = useCallback((document: DesignProject, basedOn: DesignProject, observedRevision: number) => commit((previous) => {
    const base = montageProject(basedOn);
    const edited = montageProject(document);
    const diverged = !previous.draft && observedRevision !== previous.revision && !sameProject(previous.document, base);
    const montage = diverged ? edited : mergeProjectChanges(base, edited, previous.document);
    if (sameProject(previous.document, montage)) return previous;
    return {
      ...previous,
      document: montage,
      conflict: diverged ? { document: previous.document, revision: previous.revision } : previous.conflict,
      draft: {
        id: crypto.randomUUID(),
        baseRevision: previous.draft?.baseRevision ?? (diverged ? observedRevision : previous.revision),
        document: montage,
      },
    };
  }), [commit]);

  const saveFavorite = (favorite: FavoriteLayer) =>
    commit((previous) => queueItem(previous, { kind: 'favorite', id: favorite.id, value: favorite }));
  const removeFavorite = (id: string) =>
    commit((previous) => queueItem(previous, { kind: 'favorite', id, value: null }));
  const saveTemplate = (template: SavedTemplate) => commit((previous) => queueTemplate(previous, template));
  const removeTemplate = (id: string) =>
    commit((previous) => queueItem(previous, { kind: 'template', id, value: null }));

  async function chooseDocument(revision: number, keepMine: boolean) {
    if (!canSync || choosingVersion) return;
    setChoosingVersion(true);
    try {
      const response = await fetch('/api/editor', {
        credentials: 'same-origin', cache: 'no-store', headers: { 'X-Editor-Account': account },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('Could not verify workspace revision');
      const remote = snapshotSchema.parse(await response.json());
      await commit((previous) => {
        const latest = receiveSnapshot(previous, remote, { items: [] });
        if (latest.conflict?.revision !== revision || remote.revision !== revision) return latest;
        return {
          ...latest,
          conflict: undefined,
          document: keepMine ? latest.document : latest.conflict.document,
          draft: keepMine ? { id: crypto.randomUUID(), baseRevision: revision, document: latest.document } : undefined,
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
          const sent = { draft: latest.conflict ? undefined : latest.draft, items: latest.pending.slice(0, 25) };
          const dirty = !!sent.draft || sent.items.length > 0;
          const response = await fetch('/api/editor', {
            method: dirty ? 'POST' : 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'X-Editor-Account': account, ...(dirty ? { 'Content-Type': 'application/json' } : {}) },
            body: dirty ? JSON.stringify(sent) : undefined,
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
  const draftId = data?.conflict ? undefined : data?.draft?.id;
  const lastItem = data?.pending.at(-1);
  const lastItemKey = lastItem && [lastItem.kind, lastItem.id, !!lastItem.value].join(':');
  useEffect(() => {
    if (!canSync || (!draftId && !queued)) return;
    const timer = setTimeout(() => synchronize.current(), 750);
    return () => clearTimeout(timer);
  }, [canSync, draftId, lastItemKey, queued]);

  return {
    data, storageError, syncError, hasSynced, localWrites, choosingVersion, changeSection, saveDocument,
    saveFavorite, removeFavorite, saveTemplate, removeTemplate, chooseDocument,
    retryLoad: () => setLoadAttempt((previous) => previous + 1),
  };
}

export type WorkspaceController = ReturnType<typeof useWorkspace> & { data: WorkspaceData };
