import { openDB, type DBSchema } from 'idb';
import { createInitialDocument } from '../data/presets.ts';
import type {
  BackgroundConfig, DesignDocument, DesignProject, FavoriteLayer, ProjectFormatId, SavedTemplate, SidebarTab,
  StoryProject,
} from '../types.ts';
import { convertProjectFormat, type ConvertProjectOptions } from '../utils/formatConversion.ts';
import { getEditorStorageKeys } from './editorStorage.ts';
import {
  favoriteSchema, isBuiltInMedia, montageDocument, montageProject, montageTemplate, normalizeProject,
  projectFromDocument, projectSchema, projectSummarySchema, templateSchema,
  type EditorSnapshot, type ItemChange, type ProjectDeletionPayload, type ProjectDraftPayload,
  type ProjectSummary,
} from './workspaceModel.ts';

export interface WorkspaceDraft {
  id: string;
  baseRevision: number;
  document: DesignProject;
}

export type ProjectDraft = WorkspaceDraft;

export interface ProjectEntry {
  document: DesignProject;
  revision: number;
  draft?: ProjectDraft;
  conflict?: { document: DesignProject; revision: number };
}

export interface PendingDeletion {
  projectId: string;
  baseRevision: number;
  mutationId: string;
  document?: DesignProject;
  localMediaIds: string[];
}

export interface ProjectRecovery {
  projectId: string;
  projectName: string;
  document: DesignProject;
}

export interface WorkspaceNotice {
  id: string;
  kind: 'active-project-deleted' | 'project-deleted' | 'project-delete-conflict';
  projectId?: string;
  message: string;
  recoveryProjectId?: string;
}

export interface WorkspaceData {
  generation: number;
  section: SidebarTab;
  activeProjectId: string | null;
  projects: Record<string, ProjectEntry>;
  remoteSummaries: Record<string, ProjectSummary>;
  favorites: FavoriteLayer[];
  templates: SavedTemplate[];
  pending: ItemChange[];
  pendingDeletions: PendingDeletion[];
  recoveries: ProjectRecovery[];
  notices: WorkspaceNotice[];
  pendingMediaCleanup: string[];
}

export interface LocalMedia {
  file: Blob;
  name: string | null;
}

export interface LibraryProject {
  id: string;
  name: string;
  formatId: ProjectFormatId;
  screenCount: number;
  updatedAt: number;
  archivedAt: number | null;
  revision: number;
  mutationId: string | null;
  hasLocalDocument: boolean;
  document?: DesignProject;
  pendingDraft: boolean;
  conflict: boolean;
}

type StoredProject = DesignProject | StoryProject | DesignDocument;
type LegacyWorkspace = {
  generation?: number;
  section?: SidebarTab;
  revision?: number;
  document?: StoredProject;
  draft?: { id?: string; baseRevision?: number; document?: StoredProject };
  conflict?: { revision?: number; document?: StoredProject };
  favorites?: unknown;
  templates?: unknown;
  pending?: unknown;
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
  // Older tabs write key [2, account]; a new key keeps them from overwriting projects.
  return [3, account];
}

const LEGACY_WORKSPACE_KEY_VERSION = 2;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validSection(value: unknown): SidebarTab {
  return value === 'media' || value === 'text' || value === 'widgets' || value === 'templates' || value === 'favorites'
    ? value : 'media';
}

function nonNegativeInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function normalizeFavorites(value: unknown): FavoriteLayer[] {
  if (!Array.isArray(value)) return [];
  const favorites: FavoriteLayer[] = [];
  for (const favorite of value) {
    const parsed = favoriteSchema.safeParse(favorite);
    if (parsed.success) favorites.push(parsed.data);
  }
  return favorites;
}

function normalizeTemplates(value: unknown): SavedTemplate[] {
  if (!Array.isArray(value)) return [];
  const templates: SavedTemplate[] = [];
  for (const template of value) {
    const parsed = templateSchema.safeParse(template);
    if (parsed.success) templates.push(parsed.data);
  }
  return templates;
}

function normalizePending(value: unknown): ItemChange[] {
  if (!Array.isArray(value)) return [];
  const pending: ItemChange[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (item.kind === 'favorite' && item.value !== null) {
      const parsed = favoriteSchema.safeParse(item.value);
      if (parsed.success && typeof item.id === 'string') pending.push({ kind: 'favorite', id: item.id, value: parsed.data });
      continue;
    }
    if (item.kind === 'template' && item.value !== null) {
      const parsed = templateSchema.safeParse(item.value);
      if (parsed.success && typeof item.id === 'string') pending.push({ kind: 'template', id: item.id, value: parsed.data });
    }
  }
  return pending;
}

function emptyWorkspace(): WorkspaceData {
  return {
    generation: 0,
    section: 'media',
    activeProjectId: null,
    projects: {},
    remoteSummaries: {},
    favorites: [],
    templates: [],
    pending: [],
    pendingDeletions: [],
    recoveries: [],
    notices: [],
    pendingMediaCleanup: [],
  };
}

function migrateProjectDocument(value: unknown, now: number): DesignProject {
  const project = normalizeProject(value);
  return {
    ...project,
    id: 'legacy-main',
    name: project.name,
    projectName: project.name,
    formatId: 'story',
    createdAt: project.createdAt > 0 ? project.createdAt : now,
    updatedAt: project.updatedAt > 0 ? project.updatedAt : now,
  };
}

export function migrateLegacyWorkspace(legacy: LegacyWorkspace, now = Date.now()): WorkspaceData {
  if (!legacy || typeof legacy !== 'object') return emptyWorkspace();
  const favorites = normalizeFavorites(legacy.favorites);
  const templates = normalizeTemplates(legacy.templates);
  const pending = normalizePending(legacy.pending);
  const generation = nonNegativeInt(legacy.generation);
  const section = validSection(legacy.section);
  if (legacy.document === undefined) {
    return {
      ...emptyWorkspace(),
      generation,
      section,
      favorites,
      templates,
      pending,
    };
  }
  const document = migrateProjectDocument(legacy.document, now);
  const draft = legacy.draft && isRecord(legacy.draft) && legacy.draft.document !== undefined
    ? {
      id: typeof legacy.draft.id === 'string' && legacy.draft.id ? legacy.draft.id : crypto.randomUUID(),
      baseRevision: nonNegativeInt(legacy.draft.baseRevision),
      document: migrateProjectDocument(legacy.draft.document, now),
    }
    : undefined;
  const conflict = legacy.conflict && isRecord(legacy.conflict) && legacy.conflict.document !== undefined
    ? {
      document: migrateProjectDocument(legacy.conflict.document, now),
      revision: nonNegativeInt(legacy.conflict.revision),
    }
    : undefined;
  return {
    generation,
    section,
    activeProjectId: document.archivedAt === null ? 'legacy-main' : null,
    projects: {
      'legacy-main': {
        document,
        revision: nonNegativeInt(legacy.revision),
        ...(draft ? { draft } : {}),
        ...(conflict ? { conflict } : {}),
      },
    },
    remoteSummaries: {},
    favorites,
    templates,
    pending,
    pendingDeletions: [],
    recoveries: [],
    notices: [],
    pendingMediaCleanup: [],
  };
}

export function upgradeWorkspace(raw: unknown): WorkspaceData {
  if (!isRecord(raw)) return emptyWorkspace();
  if ('document' in raw && !('projects' in raw)) {
    return migrateLegacyWorkspace(raw as LegacyWorkspace);
  }
  const projects: Record<string, ProjectEntry> = {};
  if (isRecord(raw.projects)) {
    for (const value of Object.values(raw.projects)) {
      if (!isRecord(value) || value.document === undefined) continue;
      const document = normalizeProject(value.document);
      const entry: ProjectEntry = {
        document,
        revision: nonNegativeInt(value.revision),
      };
      if (isRecord(value.draft) && value.draft.document !== undefined) {
        entry.draft = {
          id: typeof value.draft.id === 'string' && value.draft.id ? value.draft.id : crypto.randomUUID(),
          baseRevision: nonNegativeInt(value.draft.baseRevision),
          document: normalizeProject(value.draft.document),
        };
      }
      if (isRecord(value.conflict) && value.conflict.document !== undefined) {
        entry.conflict = {
          document: normalizeProject(value.conflict.document),
          revision: nonNegativeInt(value.conflict.revision),
        };
      }
      projects[document.id] = entry;
    }
  }
  const remoteSummaries: Record<string, ProjectSummary> = {};
  if (isRecord(raw.remoteSummaries)) {
    for (const value of Object.values(raw.remoteSummaries)) {
      const parsed = snapshotSummary(value);
      if (parsed) remoteSummaries[parsed.id] = parsed;
    }
  }
  const pendingDeletions: PendingDeletion[] = [];
  if (Array.isArray(raw.pendingDeletions)) {
    for (const value of raw.pendingDeletions) {
      if (!isRecord(value) || typeof value.projectId !== 'string' || typeof value.mutationId !== 'string') continue;
      let document: DesignProject | undefined;
      if (value.document !== undefined) {
        const parsed = projectSchema.safeParse(value.document);
        if (parsed.success) document = parsed.data;
      }
      pendingDeletions.push({
        projectId: value.projectId,
        baseRevision: nonNegativeInt(value.baseRevision),
        mutationId: value.mutationId,
        ...(document ? { document } : {}),
        localMediaIds: Array.isArray(value.localMediaIds)
          ? value.localMediaIds.filter((id): id is string => typeof id === 'string') : [],
      });
    }
  }
  const recoveries: ProjectRecovery[] = [];
  if (Array.isArray(raw.recoveries)) {
    for (const value of raw.recoveries) {
      if (!isRecord(value) || typeof value.projectId !== 'string' || value.document === undefined) continue;
      const parsed = projectSchema.safeParse(value.document);
      if (parsed.success) {
        recoveries.push({
          projectId: value.projectId,
          projectName: typeof value.projectName === 'string' ? value.projectName : parsed.data.name,
          document: parsed.data,
        });
      }
    }
  }
  const notices: WorkspaceNotice[] = [];
  if (Array.isArray(raw.notices)) {
    for (const value of raw.notices) {
      if (!isRecord(value) || typeof value.id !== 'string' || typeof value.message !== 'string') continue;
      if (value.kind !== 'active-project-deleted' && value.kind !== 'project-deleted'
        && value.kind !== 'project-delete-conflict') continue;
      notices.push({
        id: value.id,
        kind: value.kind,
        message: value.message,
        ...(typeof value.projectId === 'string' ? { projectId: value.projectId } : {}),
        ...(typeof value.recoveryProjectId === 'string' ? { recoveryProjectId: value.recoveryProjectId } : {}),
      });
    }
  }
  const requestedActive = typeof raw.activeProjectId === 'string' ? raw.activeProjectId : null;
  const activeEntry = requestedActive ? projects[requestedActive] : undefined;
  const activeProjectId = activeEntry && activeEntry.document.archivedAt === null ? requestedActive : null;
  return {
    generation: nonNegativeInt(raw.generation),
    section: validSection(raw.section),
    activeProjectId,
    projects,
    remoteSummaries,
    favorites: normalizeFavorites(raw.favorites),
    templates: normalizeTemplates(raw.templates),
    pending: normalizePending(raw.pending),
    pendingDeletions,
    recoveries,
    notices,
    pendingMediaCleanup: Array.isArray(raw.pendingMediaCleanup)
      ? raw.pendingMediaCleanup.filter((id): id is string => typeof id === 'string') : [],
  };
}

function snapshotSummary(value: unknown): ProjectSummary | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  const parsed = projectSummarySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function readWorkspace(account: string): Promise<WorkspaceData | undefined> {
  const saved = await (await editorDatabase()).get('workspace', workspaceKey(account));
  return saved ? upgradeWorkspace(saved) : undefined;
}

export async function readMedia(account: string, id: string) {
  return (await editorDatabase()).get('media', [account, id]);
}

export async function writeMedia(account: string, id: string, media: LocalMedia) {
  await (await editorDatabase()).put('media', media, [account, id]);
}

export function documentMediaIds(document: DesignDocument): string[] {
  return document.background.localMediaId ? [document.background.localMediaId] : [];
}

export function projectMediaIds(project: DesignProject): string[] {
  const ids = new Set<string>();
  for (const screen of project.screens) {
    if (screen.background.localMediaId) ids.add(screen.background.localMediaId);
  }
  return [...ids];
}

export function collectReferencedMediaIds(data: WorkspaceData): Set<string> {
  const referenced = new Set<string>();
  const addProject = (project?: DesignProject) => {
    if (!project) return;
    for (const id of projectMediaIds(project)) referenced.add(id);
  };
  const addDocument = (document?: DesignDocument) => {
    if (!document) return;
    for (const id of documentMediaIds(document)) referenced.add(id);
  };
  for (const entry of Object.values(data.projects)) {
    addProject(entry.document);
    addProject(entry.draft?.document);
    addProject(entry.conflict?.document);
  }
  for (const template of data.templates) addDocument(template.document);
  for (const change of data.pending) {
    if (change.kind === 'template' && change.value) addDocument(change.value.document);
  }
  for (const deletion of data.pendingDeletions) {
    addProject(deletion.document);
    for (const id of deletion.localMediaIds) referenced.add(id);
  }
  for (const recovery of data.recoveries) addProject(recovery.document);
  return referenced;
}

export async function copyProjectMedia(
  account: string,
  project: DesignProject,
  createMediaId: () => string = () => crypto.randomUUID(),
): Promise<{ localMediaIds: Map<string, string>; missingMediaIds: string[] }> {
  const localMediaIds = new Map<string, string>();
  const missingMediaIds = new Set<string>();
  for (const mediaId of projectMediaIds(project)) {
    const copyId = createMediaId();
    localMediaIds.set(mediaId, copyId);
    const media = await readMedia(account, mediaId);
    if (!media) {
      missingMediaIds.add(mediaId);
      continue;
    }
    await writeMedia(account, copyId, media);
  }
  return { localMediaIds, missingMediaIds: [...missingMediaIds] };
}

export async function convertProjectWithMedia(
  account: string,
  project: DesignProject,
  targetFormatId: ProjectFormatId,
  options: Omit<ConvertProjectOptions, 'localMediaIds'> & { createMediaId?: () => string } = {},
) {
  const { createMediaId, ...convertOptions } = options;
  const { localMediaIds, missingMediaIds } = await copyProjectMedia(account, project, createMediaId);
  return {
    project: convertProjectFormat(project, targetFormatId, { ...convertOptions, localMediaIds }),
    localMediaIds,
    missingMediaIds,
  };
}

export async function duplicateProjectWithMedia(
  account: string,
  project: DesignProject,
  options: { createMediaId?: () => string; now?: number } = {},
) {
  return convertProjectWithMedia(account, project, project.formatId, {
    ...options,
    name: copyProjectName(project.name),
  });
}

export async function recoverProjectWithMedia(
  account: string,
  recovery: ProjectRecovery,
  options: { createMediaId?: () => string; now?: number } = {},
) {
  return convertProjectWithMedia(account, recovery.document, recovery.document.formatId, {
    ...options,
    name: copyProjectName(recovery.document.name),
  });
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

async function importLegacyStorage(account: string): Promise<WorkspaceData> {
  const keys = getEditorStorageKeys(account);
  const oldDocument = readLegacy(keys.document);
  const oldFavorites = readLegacy(keys.favorites);
  const oldTemplates = readLegacy(keys.templates);
  if (oldDocument === null && oldFavorites === null && oldTemplates === null) return emptyWorkspace();
  const now = Date.now();
  const initial = createInitialDocument();
  const imported = oldDocument !== null
    ? await importDocument(account, oldDocument, crypto.randomUUID()) : null;
  const document = imported ? migrateProjectDocument(projectFromDocument(imported), now) : null;
  const favorites: FavoriteLayer[] = [];
  if (Array.isArray(oldFavorites)) {
    for (const favorite of oldFavorites) {
      const parsed = favoriteSchema.safeParse(favorite);
      if (parsed.success) favorites.push(parsed.data);
    }
  }
  const templates: SavedTemplate[] = [];
  if (Array.isArray(oldTemplates)) {
    for (const template of oldTemplates) {
      if (typeof template?.id !== 'string' || !/^[\w-]{1,110}$/.test(template.id)) continue;
      const templateDocument = await importDocument(account, template.document, 'legacy-' + template.id);
      const parsed = templateSchema.safeParse({ ...template, document: templateDocument });
      if (parsed.success) templates.push(parsed.data);
    }
  }
  const initialProject = migrateProjectDocument(projectFromDocument(initial), now);
  const pending: ItemChange[] = [
    ...favorites.slice().reverse().map((value): ItemChange => ({ kind: 'favorite', id: value.id, value })),
    ...templates.slice().reverse().map((value): ItemChange => ({ kind: 'template', id: value.id, value })),
  ];
  const draft = document && !sameProject(document, initialProject)
    ? { id: crypto.randomUUID(), baseRevision: 0, document } : undefined;
  return {
    generation: 0,
    section: 'media',
    activeProjectId: document ? 'legacy-main' : null,
    projects: document ? {
      'legacy-main': {
        document,
        revision: 0,
        ...(draft ? { draft } : {}),
      },
    } : {},
    remoteSummaries: {},
    favorites,
    templates,
    pending,
    pendingDeletions: [],
    recoveries: [],
    notices: [],
    pendingMediaCleanup: [],
  };
}

export async function loadWorkspace(account: string): Promise<WorkspaceData> {
  const db = await editorDatabase();
  const key = workspaceKey(account);
  const savedRaw = await db.get('workspace', key);
  if (savedRaw) {
    const data = upgradeWorkspace(savedRaw);
    if (JSON.stringify(savedRaw) === JSON.stringify(data)) return data;
    const tx = db.transaction('workspace', 'readwrite');
    const existing = await tx.store.get(key);
    const latest = existing ? upgradeWorkspace(existing) : data;
    await tx.store.put(latest, key);
    await tx.done;
    return latest;
  }
  const previous = (await db.get('workspace', [LEGACY_WORKSPACE_KEY_VERSION, account]))
    ?? (await db.get('workspace', account));
  const imported = previous ? migrateLegacyWorkspace(previous as LegacyWorkspace) : await importLegacyStorage(account);
  const tx = db.transaction('workspace', 'readwrite');
  const existing = await tx.store.get(key);
  const legacy = existing ? undefined : (await tx.store.get([LEGACY_WORKSPACE_KEY_VERSION, account]))
    ?? (await tx.store.get(account));
  const data = existing ? upgradeWorkspace(existing) : (legacy ? migrateLegacyWorkspace(legacy as LegacyWorkspace) : imported);
  if (!existing || JSON.stringify(existing) !== JSON.stringify(data)) {
    await tx.store.put(data, key);
  }
  await tx.done;
  return data;
}

export async function updateWorkspace(account: string, edit: (previous: WorkspaceData) => WorkspaceData) {
  const db = await editorDatabase();
  const key = workspaceKey(account);
  const tx = db.transaction(['workspace', 'media'], 'readwrite');
  const workspaceStore = tx.objectStore('workspace');
  const raw = await workspaceStore.get(key);
  if (!raw) throw new Error('Workspace is not initialized');
  const previous = upgradeWorkspace(raw);
  const updated = edit(previous);
  let next = updated;
  let changed = updated !== previous;
  if (next.pendingMediaCleanup.length) {
    const mediaStore = tx.objectStore('media');
    const referenced = collectReferencedMediaIds(next);
    for (const mediaId of new Set(next.pendingMediaCleanup)) {
      if (!referenced.has(mediaId)) await mediaStore.delete([account, mediaId]);
    }
    next = { ...next, pendingMediaCleanup: [] };
    changed = true;
  }
  if (changed) next = { ...next, generation: previous.generation + 1 };
  if (changed || JSON.stringify(raw) !== JSON.stringify(previous)) {
    await workspaceStore.put(next, key);
  }
  await tx.done;
  return next;
}

export function sameProject(left: DesignProject, right: DesignProject) {
  // JSONB may reorder keys. The schema normalizes key order before comparison.
  return JSON.stringify(montageProject(left)) === JSON.stringify(montageProject(right));
}

export function mergeProjectChanges(base: DesignProject, edited: DesignProject, latest: DesignProject): DesignProject {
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
  const projectName = edited.projectName === base.projectName ? latest.projectName : edited.projectName;
  return {
    ...latest,
    name: projectName,
    projectName,
    archivedAt: edited.archivedAt === base.archivedAt ? latest.archivedAt : edited.archivedAt,
    screens: screens.length ? screens : [edited.screens[0]],
    updatedAt: Math.max(latest.updatedAt, edited.updatedAt),
  };
}

export function saveProjectDocument(
  data: WorkspaceData,
  projectId: string,
  document: DesignProject,
  basedOn: DesignProject,
  observedRevision: number,
): WorkspaceData {
  const entry = data.projects[projectId];
  if (!entry) return data;
  const base = montageProject(basedOn);
  const edited = montageProject(document);
  const diverged = !entry.draft && observedRevision !== entry.revision && !sameProject(entry.document, base);
  const montage = diverged ? edited : mergeProjectChanges(base, edited, entry.document);
  if (sameProject(entry.document, montage)) return data;
  return {
    ...data,
    projects: {
      ...data.projects,
      [projectId]: {
        ...entry,
        document: montage,
        conflict: diverged ? { document: entry.document, revision: entry.revision } : entry.conflict,
        draft: {
          id: crypto.randomUUID(),
          baseRevision: entry.draft?.baseRevision ?? (diverged ? observedRevision : entry.revision),
          document: montage,
        },
      },
    },
  };
}

export function defaultProjectName(now = Date.now()): string {
  const date = new Date(now);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `Projeto ${day}/${month}/${year}`;
}

export function copyProjectName(name: string): string {
  const base = name.trim() || 'Sem título';
  return `${base} (cópia)`;
}

export function createBlankProject(
  formatId: ProjectFormatId,
  options: { name?: string; now?: number; id?: string; screenId?: string } = {},
): DesignProject {
  const now = options.now ?? Date.now();
  const { background, layers } = createInitialDocument();
  const projectName = options.name?.trim() || defaultProjectName(now);
  const id = options.id ?? crypto.randomUUID();
  return projectSchema.parse({
    version: 3,
    id,
    name: projectName,
    projectName,
    formatId,
    screens: [{ id: options.screenId ?? crypto.randomUUID(), name: 'Tela 1', background, layers }],
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
  });
}

export function addProjectToWorkspace(
  data: WorkspaceData,
  project: DesignProject,
  options: { activate?: boolean } = {},
): WorkspaceData {
  const entry: ProjectEntry = {
    document: project,
    revision: 0,
    draft: { id: crypto.randomUUID(), baseRevision: 0, document: project },
  };
  return {
    ...data,
    activeProjectId: options.activate === false ? data.activeProjectId : project.id,
    projects: { ...data.projects, [project.id]: entry },
  };
}

export function editProjectDocument(
  data: WorkspaceData,
  projectId: string,
  change: (document: DesignProject) => DesignProject,
): WorkspaceData {
  const entry = data.projects[projectId];
  if (!entry) return data;
  const edited = montageProject(change(entry.document));
  return saveProjectDocument(data, projectId, edited, entry.document, entry.revision);
}

export function renameProject(data: WorkspaceData, projectId: string, name: string, now = Date.now()): WorkspaceData {
  const entry = data.projects[projectId];
  if (!entry) return data;
  const trimmed = name.trim() || 'Sem título';
  if (trimmed === entry.document.name) return data;
  return editProjectDocument(data, projectId, (document) => ({
    ...document, name: trimmed, projectName: trimmed, updatedAt: now,
  }));
}

export function setProjectArchived(
  data: WorkspaceData,
  projectId: string,
  archived: boolean,
  now = Date.now(),
): WorkspaceData {
  const entry = data.projects[projectId];
  if (!entry) return data;
  if ((entry.document.archivedAt !== null) === archived) return data;
  const updated = editProjectDocument(data, projectId, (document) => ({
    ...document, archivedAt: archived ? now : null, updatedAt: now,
  }));
  return archived && updated.activeProjectId === projectId
    ? { ...updated, activeProjectId: null }
    : updated;
}

export function deleteProjectLocally(data: WorkspaceData, projectId: string): WorkspaceData {
  const entry = data.projects[projectId];
  const summary = data.remoteSummaries[projectId];
  if (!entry && !summary) {
    return data.activeProjectId === projectId ? { ...data, activeProjectId: null } : data;
  }
  const projectDocument = entry?.draft?.document ?? entry?.document;
  const mediaIds = projectDocument ? projectMediaIds(projectDocument) : [];
  if (entry?.document) mediaIds.push(...projectMediaIds(entry.document));
  const uniqueMediaIds = [...new Set(mediaIds)];
  const projects = { ...data.projects };
  delete projects[projectId];
  const remoteSummaries = { ...data.remoteSummaries };
  delete remoteSummaries[projectId];
  const baseRevision = entry?.revision ?? summary?.revision ?? 0;
  const pendingDeletions = data.pendingDeletions.filter((deletion) => deletion.projectId !== projectId);
  let pendingMediaCleanup = data.pendingMediaCleanup;
  if (baseRevision > 0 || summary) {
    pendingDeletions.push({
      projectId,
      baseRevision,
      mutationId: crypto.randomUUID(),
      ...(projectDocument ? { document: projectDocument } : {}),
      localMediaIds: uniqueMediaIds,
    });
  } else {
    pendingMediaCleanup = [...pendingMediaCleanup, ...uniqueMediaIds];
  }
  return {
    ...data,
    activeProjectId: data.activeProjectId === projectId ? null : data.activeProjectId,
    projects,
    remoteSummaries,
    pendingDeletions,
    pendingMediaCleanup,
  };
}

export function libraryProjects(data: WorkspaceData): LibraryProject[] {
  const ids = new Set([...Object.keys(data.projects), ...Object.keys(data.remoteSummaries)]);
  const projects: LibraryProject[] = [];
  for (const id of ids) {
    const entry = data.projects[id];
    const summary = data.remoteSummaries[id];
    if (!entry && !summary) continue;
    if (entry) {
      const local = entry.document;
      const useRemote = Boolean(summary && !entry.draft && !entry.conflict && summary.revision > entry.revision);
      const meta = useRemote && summary ? summary : {
        id,
        name: local.name,
        formatId: local.formatId,
        screenCount: local.screens.length,
        revision: entry.revision,
        updatedAt: local.updatedAt,
        archivedAt: summary && summary.revision > entry.revision ? summary.archivedAt : local.archivedAt,
        mutationId: entry.draft?.id ?? summary?.mutationId ?? null,
      };
      projects.push({
        id,
        name: meta.name,
        formatId: meta.formatId,
        screenCount: meta.screenCount,
        updatedAt: meta.updatedAt,
        archivedAt: meta.archivedAt,
        revision: meta.revision,
        mutationId: meta.mutationId,
        hasLocalDocument: true,
        document: local,
        pendingDraft: Boolean(entry.draft),
        conflict: Boolean(entry.conflict),
      });
    } else if (summary) {
      projects.push({
        id,
        name: summary.name,
        formatId: summary.formatId,
        screenCount: summary.screenCount,
        updatedAt: summary.updatedAt,
        archivedAt: summary.archivedAt,
        revision: summary.revision,
        mutationId: summary.mutationId,
        hasLocalDocument: false,
        pendingDraft: false,
        conflict: false,
      });
    }
  }
  return projects.sort((left, right) =>
    right.updatedAt - left.updatedAt || left.name.localeCompare(right.name, 'pt-BR'));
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

export interface SentWorkspaceChanges {
  drafts?: ProjectDraftPayload[];
  deletions?: ProjectDeletionPayload[];
  items: ItemChange[];
  projectId?: string | null;
}

type MutableLibrary = {
  projects: Record<string, ProjectEntry>;
  pendingDeletions: PendingDeletion[];
  recoveries: ProjectRecovery[];
  notices: WorkspaceNotice[];
  activeProjectId: string | null;
  cleanup: Set<string>;
};

function projectFromEntry(entry: ProjectEntry): DesignProject[] {
  return [entry.document, entry.draft?.document, entry.conflict?.document]
    .filter((project): project is DesignProject => Boolean(project));
}

export function receiveSnapshot(
  current: WorkspaceData,
  remote: EditorSnapshot,
  sent: SentWorkspaceChanges,
): WorkspaceData {
  const sentDrafts = sent.drafts ?? [];
  const sentDeletions = sent.deletions ?? [];
  const pending = current.pending.filter((item) => !sent.items.some((entry) =>
    entry.kind === item.kind && entry.id === item.id && (entry.value === null) === (item.value === null)
  ));
  let next: WorkspaceData = { ...current, pending, favorites: remote.favorites, templates: remote.templates };
  for (const change of pending) next = applyItem(next, change);

  const state: MutableLibrary = {
    projects: { ...next.projects },
    pendingDeletions: [...next.pendingDeletions],
    recoveries: [...next.recoveries],
    notices: [...next.notices],
    activeProjectId: next.activeProjectId,
    cleanup: new Set(next.pendingMediaCleanup),
  };

  const cleanupEntry = (entry: ProjectEntry) => {
    for (const project of projectFromEntry(entry)) {
      for (const mediaId of projectMediaIds(project)) state.cleanup.add(mediaId);
    }
  };
  const addNotice = (notice: WorkspaceNotice) => {
    state.notices = state.notices.filter((existing) =>
      !(existing.kind === notice.kind && existing.projectId === notice.projectId));
    state.notices.push(notice);
  };
  const removeRecovery = (projectId: string) => {
    state.recoveries = state.recoveries.filter((recovery) => recovery.projectId !== projectId);
  };
  const markRemoteDeleted = (projectId: string, entry: ProjectEntry | undefined, hasUnsyncedDraft: boolean) => {
    const localDocument = entry?.draft?.document ?? entry?.document;
    if (entry) cleanupEntry(entry);
    delete state.projects[projectId];
    if (hasUnsyncedDraft && localDocument) {
      removeRecovery(projectId);
      state.recoveries.push({
        projectId,
        projectName: localDocument.name,
        document: localDocument,
      });
    }
    const wasActive = state.activeProjectId === projectId;
    if (wasActive) state.activeProjectId = null;
    const name = localDocument?.name ?? 'Projeto';
    addNotice({
      id: crypto.randomUUID(),
      kind: wasActive ? 'active-project-deleted' : 'project-deleted',
      projectId,
      message: hasUnsyncedDraft
        ? `O projeto "${name}" foi excluído em outra sessão. Sua edição local está disponível para recuperar como cópia.`
        : `O projeto "${name}" foi excluído em outra sessão.`,
      ...(hasUnsyncedDraft ? { recoveryProjectId: projectId } : {}),
    });
  };

  for (const result of remote.results ?? []) {
    // Conflict/deleted results may carry the mutation id stored on the server
    // (the remote mutation), not the id we just sent. Requests allow only one
    // write per project, so the project id identifies the sent change.
    const draftSent = sentDrafts.find((draft) =>
      draft.projectId === result.projectId && draft.mutationId === result.mutationId)
      ?? sentDrafts.find((draft) => draft.projectId === result.projectId);
    if (draftSent) {
      const entry = state.projects[result.projectId];
      if (!entry) continue;
      if (result.status === 'saved') {
        if (entry.draft && entry.draft.id === result.mutationId) {
          state.projects[result.projectId] = { ...entry, revision: result.revision, draft: undefined };
        } else if (entry.draft && entry.draft.baseRevision === draftSent.baseRevision) {
          state.projects[result.projectId] = {
            ...entry,
            revision: result.revision,
            draft: { ...entry.draft, baseRevision: result.revision },
          };
        } else if (!entry.draft) {
          state.projects[result.projectId] = { ...entry, revision: Math.max(entry.revision, result.revision) };
        }
      } else if (result.status === 'conflict') {
        const remoteDocument = result.document ?? undefined;
        if (remoteDocument && result.revision > (entry.conflict?.revision ?? entry.draft?.baseRevision ?? 0)) {
          state.projects[result.projectId] = {
            ...entry,
            revision: Math.max(entry.revision, result.revision),
            conflict: { document: remoteDocument, revision: result.revision },
          };
        } else if (remoteDocument && !entry.conflict) {
          state.projects[result.projectId] = {
            ...entry,
            revision: Math.max(entry.revision, result.revision),
            conflict: { document: remoteDocument, revision: result.revision },
          };
        }
      } else if (result.status === 'deleted') {
        markRemoteDeleted(result.projectId, entry, Boolean(entry.draft));
      }
      continue;
    }
    const deletionSent = sentDeletions.find((deletion) =>
      deletion.projectId === result.projectId && deletion.mutationId === result.mutationId)
      ?? sentDeletions.find((deletion) => deletion.projectId === result.projectId);
    if (deletionSent) {
      const index = state.pendingDeletions.findIndex((deletion) =>
        deletion.projectId === result.projectId && deletion.mutationId === result.mutationId);
      const pendingDeletion = index >= 0 ? state.pendingDeletions[index] : undefined;
      if (result.status === 'saved' || result.status === 'deleted') {
        if (index >= 0) state.pendingDeletions.splice(index, 1);
        if (pendingDeletion) {
          for (const mediaId of pendingDeletion.localMediaIds) state.cleanup.add(mediaId);
          if (pendingDeletion.document) {
            for (const mediaId of projectMediaIds(pendingDeletion.document)) state.cleanup.add(mediaId);
          }
        }
        const removed = state.projects[result.projectId];
        if (removed) {
          cleanupEntry(removed);
          delete state.projects[result.projectId];
        }
      } else if (result.status === 'conflict') {
        if (index >= 0) state.pendingDeletions.splice(index, 1);
        const restored = result.document ?? pendingDeletion?.document;
        if (restored) {
          state.projects[result.projectId] = { document: restored, revision: result.revision };
        }
        const name = restored?.name ?? pendingDeletion?.document?.name ?? 'selecionado';
        addNotice({
          id: crypto.randomUUID(),
          kind: 'project-delete-conflict',
          projectId: result.projectId,
          message: `O projeto "${name}" mudou em outra sessão e não foi excluído. Revise e tente excluir de novo.`,
        });
      }
    }
  }

  const pendingDeletionIds = new Set(state.pendingDeletions.map((deletion) => deletion.projectId));
  const remoteSummaries: Record<string, ProjectSummary> = {};
  for (const summary of remote.projects) {
    // A project queued for deletion stays hidden until the server confirms the
    // tombstone; another project's snapshot must not resurrect its card.
    if (!pendingDeletionIds.has(summary.id)) remoteSummaries[summary.id] = summary;
  }

  // Reconcile local projects with the server summaries (the account library index).
  for (const [id, entry] of Object.entries(state.projects)) {
    const summary = remoteSummaries[id];
    if (!summary) {
      if (entry.revision === 0) continue;
      markRemoteDeleted(id, entry, Boolean(entry.draft));
      continue;
    }
    if (!entry.draft && !entry.conflict && summary.revision < entry.revision) {
      // Keep the newer local copy while the next sync resolves the difference.
      continue;
    }
  }

  // Adopt the full document returned for the requested/active project.
  const returnedId = remote.projectId ?? remote.document?.id ?? null;
  if (returnedId && remote.document && !pendingDeletionIds.has(returnedId)) {
    const returnedDocument = montageProject(normalizeProject(remote.document));
    const revision = remote.revision;
    const summary = remoteSummaries[returnedId];
    const entry = state.projects[returnedId];
    if (!entry) {
      if (summary) state.projects[returnedId] = { document: returnedDocument, revision };
    } else if (entry.conflict) {
      if (revision > entry.conflict.revision) {
        state.projects[returnedId] = {
          ...entry,
          revision: Math.max(entry.revision, revision),
          conflict: { document: returnedDocument, revision },
        };
      }
    } else if (entry.draft) {
      if (revision > entry.draft.baseRevision) {
        if (sameProject(entry.draft.document, returnedDocument)) {
          state.projects[returnedId] = {
            ...entry,
            document: returnedDocument,
            revision,
            draft: undefined,
          };
        } else {
          state.projects[returnedId] = {
            ...entry,
            revision: Math.max(entry.revision, revision),
            conflict: { document: returnedDocument, revision },
          };
        }
      }
    } else if (revision > entry.revision) {
      state.projects[returnedId] = { ...entry, document: returnedDocument, revision };
    }
  }

  const activeEntry = state.activeProjectId ? state.projects[state.activeProjectId] : undefined;
  if (state.activeProjectId && (!activeEntry || activeEntry.document.archivedAt !== null)) {
    state.activeProjectId = null;
  }

  return {
    ...next,
    activeProjectId: state.activeProjectId,
    projects: state.projects,
    remoteSummaries,
    pendingDeletions: state.pendingDeletions,
    recoveries: state.recoveries,
    notices: state.notices,
    pendingMediaCleanup: [...state.cleanup],
  };
}

export function queueTemplate(data: WorkspaceData, template: SavedTemplate): WorkspaceData {
  return queueItem(data, { kind: 'template', id: template.id, value: montageTemplate(template) });
}

export function activeEntry(data: WorkspaceData): ProjectEntry | undefined {
  return data.activeProjectId ? data.projects[data.activeProjectId] : undefined;
}
