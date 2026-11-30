import { openDB, type DBSchema } from 'idb';
import { createInitialDocument } from '../data/presets.ts';
import type { BackgroundConfig, DesignDocument, FavoriteLayer, SavedTemplate, SidebarTab, StoryProject } from '../types.ts';
import { getEditorStorageKeys } from './editorStorage.ts';
import {
  favoriteSchema, isBuiltInMedia, montageDocument, montageProject, montageTemplate, projectFromDocument, templateSchema,
  type EditorSnapshot, type ItemChange,
} from './workspaceModel.ts';

export interface WorkspaceDraft {
  id: string;
  baseRevision: number;
  document: StoryProject;
}

export interface WorkspaceData {
  generation: number;
  section: SidebarTab;
  document: StoryProject;
  revision: number;
  draft?: WorkspaceDraft;
  conflict?: { document: StoryProject; revision: number };
  favorites: FavoriteLayer[];
  templates: SavedTemplate[];
  pending: ItemChange[];
}

export interface LocalMedia {
  file: Blob;
  name: string | null;
}

type LegacyWorkspace = Omit<WorkspaceData, 'document' | 'draft' | 'conflict'> & {
  document: DesignDocument;
  draft?: Omit<WorkspaceDraft, 'document'> & { document: DesignDocument };
  conflict?: { document: DesignDocument; revision: number };
};

interface EditorDatabase extends DBSchema {
  workspace: { key: string | [number, string]; value: WorkspaceData | LegacyWorkspace };
  media: { key: [string, string]; value: LocalMedia };
}

let database: ReturnType<typeof openDB<EditorDatabase>> | undefined;

function editorDatabase() {
  return database ??= openDB<EditorDatabase>('daily-studio-editor', 1, {
    upgrade(db) {
      db.createObjectStore('workspace');
      db.createObjectStore('media');
    },
    terminated() {
      database = undefined;
    },
  }).catch((error: unknown) => {
    database = undefined;
    throw error;
  });
}

function workspaceKey(account: string): [number, string] {
  // Older tabs still use the account string and cannot overwrite the project.
  return [2, account];
}

export async function readWorkspace(account: string): Promise<WorkspaceData | undefined> {
  return (await editorDatabase()).get('workspace', workspaceKey(account)) as Promise<WorkspaceData | undefined>;
}

export async function readMedia(account: string, id: string) {
  return (await editorDatabase()).get('media', [account, id]);
}

export async function writeMedia(account: string, id: string, media: LocalMedia) {
  await (await editorDatabase()).put('media', media, [account, id]);
}

function readLegacy(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

async function importDocument(account: string, value: unknown, mediaId: string) {
  if (!value || typeof value !== 'object') return null;
  const doc = value as DesignDocument;
  const bg = doc.background;
  if (!bg || !Array.isArray(doc.layers)) return null;
  let document = doc;
  if ((bg.type === 'image' || bg.type === 'video') && !isBuiltInMedia(bg.mediaUrl)) {
    const background: BackgroundConfig = {
      ...bg, localMediaId: mediaId, mediaUrl: null, mediaName: null,
    };
    let file: Blob | undefined;
    if (bg.mediaUrl?.startsWith('data:') || bg.mediaUrl?.startsWith('blob:')) {
      try {
        const response = await fetch(bg.mediaUrl);
        if (response.ok) file = await response.blob();
      } catch {
        // An old object URL may have expired. Keep the slot so it can be attached again.
      }
    }
    if (file?.size) await writeMedia(account, mediaId, { file, name: bg.mediaName });
    document = { ...doc, background };
  }
  try {
    return montageDocument(document);
  } catch {
    return null;
  }
}

export function upgradeWorkspace(legacy: LegacyWorkspace): WorkspaceData {
  return {
    ...legacy,
    document: projectFromDocument(legacy.document),
    draft: legacy.draft && { ...legacy.draft, document: projectFromDocument(legacy.draft.document) },
    conflict: legacy.conflict && { ...legacy.conflict, document: projectFromDocument(legacy.conflict.document) },
  };
}

async function importLegacyWorkspace(account: string): Promise<WorkspaceData> {
  const keys = getEditorStorageKeys(account);
  const initial = createInitialDocument();
  const imported = await importDocument(account, readLegacy(keys.document), crypto.randomUUID());
  const document = projectFromDocument(imported ?? initial);
  const favorites: FavoriteLayer[] = [];
  const templates: SavedTemplate[] = [];
  const oldFavorites = readLegacy(keys.favorites);
  if (Array.isArray(oldFavorites)) {
    for (const favorite of oldFavorites) {
      const parsed = favoriteSchema.safeParse(favorite);
      if (parsed.success) favorites.push(parsed.data);
    }
  }
  const oldTemplates = readLegacy(keys.templates);
  if (Array.isArray(oldTemplates)) {
    for (const template of oldTemplates) {
      if (typeof template?.id !== 'string' || !/^[\w-]{1,110}$/.test(template.id)) continue;
      const templateDocument = await importDocument(account, template.document, 'legacy-' + template.id);
      const parsed = templateSchema.safeParse({ ...template, document: templateDocument });
      if (parsed.success) templates.push(parsed.data);
    }
  }
  const data: WorkspaceData = {
    generation: 0, section: 'media', document, revision: 0, favorites, templates,
    pending: [
      ...favorites.slice().reverse().map((value): ItemChange => ({ kind: 'favorite', id: value.id, value })),
      ...templates.slice().reverse().map((value): ItemChange => ({ kind: 'template', id: value.id, value })),
    ],
  };
  if (!sameProject(document, projectFromDocument(initial))) {
    data.draft = { id: crypto.randomUUID(), baseRevision: 0, document };
  }
  return data;
}

export async function loadWorkspace(account: string): Promise<WorkspaceData> {
  const saved = await readWorkspace(account);
  if (saved) return saved;
  const db = await editorDatabase();
  const previous = await db.get('workspace', account) as LegacyWorkspace | undefined;
  const imported = previous ? upgradeWorkspace(previous) : await importLegacyWorkspace(account);
  const key = workspaceKey(account);
  const tx = (await editorDatabase()).transaction('workspace', 'readwrite');
  const existing = await tx.store.get(key) as WorkspaceData | undefined;
  const legacy = existing ? undefined : await tx.store.get(account) as LegacyWorkspace | undefined;
  const data = existing ?? (legacy ? upgradeWorkspace(legacy) : imported);
  if (!existing) await tx.store.put(data, key);
  await tx.done;
  return data;
}

export async function updateWorkspace(account: string, edit: (previous: WorkspaceData) => WorkspaceData) {
  const tx = (await editorDatabase()).transaction('workspace', 'readwrite');
  const key = workspaceKey(account);
  const previous = await tx.store.get(key) as WorkspaceData | undefined;
  if (!previous) throw new Error('Workspace is not initialized');
  const updated = edit(previous);
  const next = updated === previous ? previous : { ...updated, generation: previous.generation + 1 };
  if (next !== previous) await tx.store.put(next, key);
  await tx.done;
  return next;
}

export function sameProject(left: StoryProject, right: StoryProject) {
  // JSONB may reorder keys. The schema normalizes key order before comparison.
  return JSON.stringify(montageProject(left)) === JSON.stringify(montageProject(right));
}

export function mergeProjectChanges(base: StoryProject, edited: StoryProject, latest: StoryProject): StoryProject {
  const baseById = new Map(base.screens.map((screen) => [screen.id, screen]));
  const editedById = new Map(edited.screens.map((screen) => [screen.id, screen]));
  const latestById = new Map(latest.screens.map((screen) => [screen.id, screen]));
  const orderChanged = base.screens.length !== edited.screens.length
    || base.screens.some((screen, index) => screen.id !== edited.screens[index]?.id);

  for (const id of baseById.keys()) {
    if (!editedById.has(id)) latestById.delete(id);
  }
  for (const screen of edited.screens) {
    const before = baseById.get(screen.id);
    const current = latestById.get(screen.id);
    if (!before) {
      latestById.set(screen.id, screen);
    } else if (current) {
      latestById.set(screen.id, {
        ...current,
        name: screen.name === before.name ? current.name : screen.name,
        background: JSON.stringify(screen.background) === JSON.stringify(before.background) ? current.background : screen.background,
        layers: JSON.stringify(screen.layers) === JSON.stringify(before.layers) ? current.layers : screen.layers,
      });
    }
  }
  const order = orderChanged
    ? new Set([...editedById.keys(), ...latestById.keys()])
    : latestById.keys();
  const screens = [...order].flatMap((id) => {
    const screen = latestById.get(id);
    return screen ? [screen] : [];
  });
  return {
    ...latest,
    projectName: edited.projectName === base.projectName ? latest.projectName : edited.projectName,
    screens: screens.length ? screens : [edited.screens[0]],
  };
}

export function applyItem(data: WorkspaceData, change: ItemChange): WorkspaceData {
  if (change.kind === 'favorite') {
    const rest = data.favorites.filter(({ id }) => id !== change.id);
    return { ...data, favorites: change.value ? [change.value, ...rest] : rest };
  }
  const rest = data.templates.filter(({ id }) => id !== change.id);
  return { ...data, templates: change.value ? [change.value, ...rest] : rest };
}

export function queueItem(data: WorkspaceData, change: ItemChange): WorkspaceData {
  const pending = data.pending.filter((item) => item.kind !== change.kind || item.id !== change.id);
  return { ...applyItem(data, change), pending: [...pending, change] };
}

export function receiveSnapshot(
  current: WorkspaceData,
  remote: EditorSnapshot,
  sent: { draft?: WorkspaceDraft; items: ItemChange[] },
): WorkspaceData {
  const pending = current.pending.filter((item) => !sent.items.some((entry) =>
    entry.kind === item.kind && entry.id === item.id && (entry.value === null) === (item.value === null)
  ));
  let next: WorkspaceData = { ...current, pending, favorites: remote.favorites, templates: remote.templates };
  for (const change of pending) next = applyItem(next, change);

  if (remote.revision < current.revision) return current;
  if (!current.draft) {
    return {
      ...next,
      document: remote.document ?? current.document,
      revision: remote.revision,
      conflict: undefined,
    };
  }
  if (remote.documentMutation === current.draft.id || (remote.document && sameProject(current.draft.document, remote.document))) {
    return { ...next, revision: remote.revision, draft: undefined, conflict: undefined };
  }
  if (sent.draft && remote.documentMutation === sent.draft.id && !current.conflict
    && current.draft.baseRevision === sent.draft.baseRevision) {
    return {
      ...next, revision: remote.revision,
      draft: { ...current.draft, baseRevision: remote.revision },
    };
  }
  return {
    ...next, revision: remote.revision,
    conflict: current.draft.baseRevision !== remote.revision && remote.document
      ? { document: remote.document, revision: remote.revision }
      : undefined,
  };
}

export function queueTemplate(data: WorkspaceData, template: SavedTemplate): WorkspaceData {
  return queueItem(data, { kind: 'template', id: template.id, value: montageTemplate(template) });
}
