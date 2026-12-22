import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEditorSync, type EditorClient, type StoredProject } from '../api/editor.ts';
import { createInitialDocument, createWidgetLayer } from '../src/data/presets.ts';
import {
  addProjectToWorkspace, collectReferencedMediaIds, copyProjectName, createBlankProject, defaultProjectName,
  deleteProjectLocally, libraryProjects, migrateLegacyWorkspace, projectMediaIds, receiveSnapshot, renameProject,
  sameProject, saveProjectDocument, setProjectArchived, upgradeWorkspace, type WorkspaceData,
} from '../src/store/workspaceData.ts';
import { montageProject, projectFromDocument, type ProjectSummary } from '../src/store/workspaceModel.ts';
import type { DesignProject, SavedTemplate } from '../src/types.ts';
import type {
  EditorSnapshot, ItemChange, ProjectWriteResult, SyncRequest,
} from '../src/store/workspaceModel.ts';

class MemoryEditorClient implements EditorClient {
  private readonly accounts = new Map<string, Map<string, StoredProject>>();
  private readonly library = new Map<string, Map<string, ItemChange>>();

  private projects(account: string) {
    let map = this.accounts.get(account);
    if (!map) {
      map = new Map();
      this.accounts.set(account, map);
    }
    return map;
  }

  private items(account: string) {
    let map = this.library.get(account);
    if (!map) {
      map = new Map();
      this.library.set(account, map);
    }
    return map;
  }

  async getProject(account: string, projectId: string) {
    const project = this.projects(account).get(projectId);
    return project ? structuredClone(project) : null;
  }

  async listProjects(account: string) {
    return [...this.projects(account).values()].map((project) => structuredClone(project));
  }

  async insertProject(
    account: string, projectId: string, revision: number, mutationId: string, document: DesignProject,
  ) {
    const map = this.projects(account);
    if (map.has(projectId)) return false;
    map.set(projectId, {
      projectId, revision, mutationId, document: structuredClone(document), deleted: false,
    });
    return true;
  }

  async updateProject(
    account: string, projectId: string, baseRevision: number, mutationId: string, document: DesignProject,
  ) {
    const map = this.projects(account);
    const existing = map.get(projectId);
    if (!existing || existing.deleted || existing.revision !== baseRevision || existing.mutationId === mutationId) return false;
    map.set(projectId, {
      ...existing, revision: baseRevision + 1, mutationId, document: structuredClone(document),
    });
    return true;
  }

  async tombstoneProject(account: string, projectId: string, baseRevision: number, mutationId: string) {
    const map = this.projects(account);
    const existing = map.get(projectId);
    if (!existing || existing.deleted || existing.revision !== baseRevision) return false;
    map.set(projectId, {
      ...existing, revision: baseRevision + 1, mutationId, deleted: true,
    });
    return true;
  }

  async upsertItem(account: string, change: ItemChange) {
    const items = this.items(account);
    const key = `${change.kind}:${change.id}`;
    const existing = items.get(key);
    if (!existing) {
      items.set(key, structuredClone(change));
    } else if (change.value === null) {
      items.set(key, structuredClone(change));
    }
    // Updating a non-null item over an existing row is a no-op, matching the
    // tombstone-first SQL used by the production client.
  }

  async listFavorites(account: string) {
    return [...this.items(account).values()].flatMap((change) =>
      change.kind === 'favorite' && change.value ? [structuredClone(change.value)] : []);
  }

  async listTemplates(account: string) {
    return [...this.items(account).values()].flatMap((change) =>
      change.kind === 'template' && change.value ? [structuredClone(change.value)] : []);
  }
}

function blankWorkspace(): WorkspaceData {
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

function summaryOf(project: DesignProject, revision: number, mutationId: string): ProjectSummary {
  return {
    id: project.id,
    name: project.name,
    formatId: project.formatId,
    screenCount: project.screens.length,
    revision,
    updatedAt: project.updatedAt,
    archivedAt: project.archivedAt,
    mutationId,
  };
}

function draftRequest(project: DesignProject, mutationId: string, baseRevision: number): SyncRequest {
  return {
    projectId: project.id,
    drafts: [{
      projectId: project.id,
      mutationId,
      baseRevision,
      document: montageProject(project),
    }],
    items: [],
  };
}

function resultFor(snapshot: EditorSnapshot, projectId: string): ProjectWriteResult {
  const result = snapshot.results?.find((entry) => entry.projectId === projectId);
  assert.ok(result, `missing result for ${projectId}`);
  return result;
}

test('blank projects get a readable default name, requested format and start with one empty screen', () => {
  const now = new Date(2026, 11, 22, 10, 30).getTime();
  assert.equal(defaultProjectName(now), 'Projeto 22/12/2026');
  const project = createBlankProject('feed-3-4', { name: '   ', now, id: 'project-1', screenId: 'screen-1' });
  assert.equal(project.version, 3);
  assert.equal(project.id, 'project-1');
  assert.equal(project.name, 'Projeto 22/12/2026');
  assert.equal(project.projectName, project.name);
  assert.equal(project.formatId, 'feed-3-4');
  assert.equal(project.archivedAt, null);
  assert.equal(project.createdAt, now);
  assert.equal(project.updatedAt, now);
  assert.equal(project.screens.length, 1);
  assert.equal(project.screens[0].id, 'screen-1');
  assert.deepEqual(project.screens[0].layers, []);

  const data = addProjectToWorkspace(blankWorkspace(), project, { activate: true });
  assert.equal(data.activeProjectId, 'project-1');
  assert.equal(data.projects['project-1'].revision, 0);
  assert.equal(data.projects['project-1'].draft?.baseRevision, 0);
  assert.deepEqual(libraryProjects(data).map((entry) => entry.id), ['project-1']);
});

test('local workspace migration keeps the current project, draft, conflict, section, library and media references', () => {
  const oldDocument = projectFromDocument(createInitialDocument());
  oldDocument.name = 'Carrossel painéis';
  oldDocument.projectName = oldDocument.name;
  const imageDocument = structuredClone(oldDocument);
  imageDocument.screens[0].background = {
    ...imageDocument.screens[0].background,
    type: 'image', mediaUrl: null, mediaName: null, localMediaId: 'media-draft',
  };
  const conflictDocument = structuredClone(oldDocument);
  conflictDocument.name = 'Conta';
  conflictDocument.projectName = 'Conta';
  const favorite = { id: 'fav_1', layer: createWidgetLayer('clock') };
  const template: SavedTemplate = {
    id: 'tpl_1',
    name: 'Template antigo',
    subtitle: '1 camadas',
    createdAt: 10,
    formatId: 'story',
    document: createInitialDocument(),
  };
  const migrated = migrateLegacyWorkspace({
    generation: 7,
    section: 'templates',
    revision: 4,
    document: oldDocument,
    draft: { id: 'draft-1', baseRevision: 3, document: imageDocument },
    conflict: { revision: 4, document: conflictDocument },
    favorites: [favorite],
    templates: [template as never],
    pending: [{ kind: 'favorite', id: favorite.id, value: favorite }],
  }, 1000);

  const entry = migrated.projects['legacy-main'];
  assert.equal(migrated.generation, 7);
  assert.equal(migrated.section, 'templates');
  assert.equal(migrated.activeProjectId, 'legacy-main');
  assert.equal(entry.document.id, 'legacy-main');
  assert.equal(entry.document.formatId, 'story');
  assert.equal(entry.document.name, 'Carrossel painéis');
  assert.equal(entry.revision, 4);
  assert.equal(entry.draft?.id, 'draft-1');
  assert.equal(entry.draft?.baseRevision, 3);
  assert.equal(entry.draft?.document.screens[0].background.localMediaId, 'media-draft');
  assert.equal(entry.conflict?.revision, 4);
  assert.equal(entry.conflict?.document.name, 'Conta');
  assert.deepEqual(migrated.favorites, [favorite]);
  assert.equal(migrated.templates[0].formatId, 'story');
  assert.deepEqual(migrated.pending, [{ kind: 'favorite', id: favorite.id, value: favorite }]);
  assert.deepEqual(projectMediaIds(entry.draft!.document), ['media-draft']);
});

test('local migration without a legacy project does not create a phantom project', () => {
  const favorite = { id: 'fav_1', layer: createWidgetLayer('clock') };
  const migrated = migrateLegacyWorkspace({ generation: 2, section: 'favorites', favorites: [favorite] });
  assert.deepEqual(migrated.projects, {});
  assert.equal(migrated.activeProjectId, null);
  assert.equal(migrated.section, 'favorites');
  assert.deepEqual(migrated.favorites, [favorite]);
});

test('rename, archive and restore update the project and library metadata without losing drafts', () => {
  const project = createBlankProject('story', { name: 'Original', now: 100, id: 'project-a', screenId: 'screen-a' });
  let data = addProjectToWorkspace(blankWorkspace(), project, { activate: true });
  data = renameProject(data, project.id, 'Renomeado', 200);
  let entry = data.projects[project.id];
  assert.equal(entry.document.name, 'Renomeado');
  assert.equal(entry.document.projectName, 'Renomeado');
  assert.equal(entry.document.updatedAt, 200);
  assert.equal(entry.draft?.document.name, 'Renomeado');

  data = setProjectArchived(data, project.id, true, 300);
  entry = data.projects[project.id];
  assert.equal(data.activeProjectId, null);
  assert.equal(entry.document.archivedAt, 300);
  assert.equal(entry.draft?.document.archivedAt, 300);
  assert.equal(libraryProjects(data)[0].archivedAt, 300);

  data = setProjectArchived(data, project.id, false, 400);
  assert.equal(data.projects[project.id].document.archivedAt, null);
  assert.equal(data.projects[project.id].draft?.document.archivedAt, null);
  assert.equal(libraryProjects(data)[0].archivedAt, null);
});

test('deleting a synced project queues a tombstone and protects media until the server confirms', () => {
  const project = createBlankProject('story', { name: 'Com mídia', now: 100, id: 'project-media', screenId: 'screen-a' });
  project.screens[0].background = {
    ...project.screens[0].background, type: 'image', mediaUrl: null, mediaName: null, localMediaId: 'unique-media',
  };
  project.screens.push({
    ...project.screens[0],
    id: 'screen-b',
    name: 'Tela 2',
    background: { ...project.screens[0].background, localMediaId: 'shared-media' },
  });
  let data = addProjectToWorkspace(blankWorkspace(), project, { activate: true });
  data.projects[project.id].revision = 2;
  data.projects[project.id].draft = undefined;
  data.remoteSummaries[project.id] = summaryOf(project, 2, 'mutation-2');
  const templateDocument = createInitialDocument();
  templateDocument.background = {
    ...templateDocument.background, type: 'image', mediaUrl: null, mediaName: null, localMediaId: 'shared-media',
  };
  data.templates = [{
    id: 'tpl_media', name: 'Template', subtitle: '0 camadas', createdAt: 1,
    formatId: 'story', document: templateDocument,
  }];

  const deleted = deleteProjectLocally(data, project.id);
  assert.equal(deleted.projects[project.id], undefined);
  assert.equal(deleted.remoteSummaries[project.id], undefined);
  assert.equal(deleted.activeProjectId, null);
  assert.equal(deleted.pendingDeletions.length, 1);
  assert.deepEqual(deleted.pendingDeletions[0].localMediaIds.sort(), ['shared-media', 'unique-media']);
  assert.equal(deleted.pendingDeletions[0].baseRevision, 2);
  assert.equal(deleted.pendingMediaCleanup.length, 0);
  const protectedDuringDelete = collectReferencedMediaIds(deleted);
  assert.ok(protectedDuringDelete.has('unique-media'));
  assert.ok(protectedDuringDelete.has('shared-media'));

  const whilePending = receiveSnapshot(deleted, {
    projects: [summaryOf(project, 2, 'mutation-2')],
    projectId: project.id,
    document: project,
    revision: 2,
    documentMutation: 'mutation-2',
    favorites: [],
    templates: deleted.templates,
  }, { items: [] });
  assert.deepEqual(libraryProjects(whilePending).map((entry) => entry.id), []);
  assert.equal(Object.hasOwn(whilePending.remoteSummaries, project.id), false);
  assert.equal(Object.hasOwn(whilePending.projects, project.id), false);

  const confirmed = receiveSnapshot(deleted, {
    projects: [],
    projectId: null,
    document: null,
    revision: 0,
    documentMutation: null,
    favorites: [],
    templates: deleted.templates,
    results: [{
      projectId: project.id,
      status: 'saved',
      revision: 3,
      mutationId: deleted.pendingDeletions[0].mutationId,
    }],
  }, { deletions: [{ projectId: project.id, mutationId: deleted.pendingDeletions[0].mutationId, baseRevision: 2 }], items: [] });
  assert.equal(confirmed.pendingDeletions.length, 0);
  assert.deepEqual(confirmed.pendingMediaCleanup.sort(), ['shared-media', 'unique-media']);
  const referencedAfterDelete = collectReferencedMediaIds(confirmed);
  assert.equal(referencedAfterDelete.has('unique-media'), false);
  assert.equal(referencedAfterDelete.has('shared-media'), true);
  assert.deepEqual(
    confirmed.pendingMediaCleanup.filter((id) => !referencedAfterDelete.has(id)),
    ['unique-media'],
  );
});

test('deleting a never-synced project cleans its media immediately and queues no tombstone', () => {
  const project = createBlankProject('story', { name: 'Local', now: 100, id: 'project-local', screenId: 'screen-a' });
  project.screens[0].background = {
    ...project.screens[0].background, type: 'image', mediaUrl: null, mediaName: null, localMediaId: 'local-media',
  };
  const data = addProjectToWorkspace(blankWorkspace(), project, { activate: true });
  const deleted = deleteProjectLocally(data, project.id);
  assert.equal(deleted.pendingDeletions.length, 0);
  assert.deepEqual(deleted.pendingMediaCleanup, ['local-media']);
  assert.equal(collectReferencedMediaIds(deleted).has('local-media'), false);
});

test('remote deletion of the active project offers local draft recovery instead of resurrecting it', () => {
  const project = createBlankProject('story', { name: 'Ativo', now: 100, id: 'project-active', screenId: 'screen-a' });
  let data = addProjectToWorkspace(blankWorkspace(), project, { activate: true });
  data.projects[project.id].revision = 1;
  data.projects[project.id].document = { ...project, name: 'Editado', projectName: 'Editado' };
  data.projects[project.id].draft = {
    id: 'local-draft',
    baseRevision: 1,
    document: data.projects[project.id].document,
  };
  const other = createBlankProject('square', { name: 'Outro', now: 200, id: 'project-other', screenId: 'screen-b' });
  data = addProjectToWorkspace(data, other, { activate: false });
  data.projects[other.id].revision = 1;
  data.projects[other.id].draft = undefined;

  const next = receiveSnapshot(data, {
    projects: [summaryOf(other, 1, 'other-mutation')],
    projectId: other.id,
    document: other,
    revision: 1,
    documentMutation: 'other-mutation',
    favorites: [],
    templates: [],
    results: [{
      projectId: project.id,
      status: 'deleted',
      revision: 2,
      mutationId: 'server-delete',
    }],
  }, {
    drafts: [{ projectId: project.id, mutationId: 'local-draft', baseRevision: 1, document: data.projects[project.id].document }],
    items: [],
  });

  assert.equal(next.projects[project.id], undefined);
  assert.equal(next.activeProjectId, null);
  assert.ok(next.projects[other.id]);
  assert.equal(next.recoveries.length, 1);
  assert.equal(next.recoveries[0].projectId, project.id);
  assert.equal(next.recoveries[0].document.name, 'Editado');
  assert.equal(next.notices.length, 1);
  assert.equal(next.notices[0].kind, 'active-project-deleted');
  assert.equal(next.notices[0].recoveryProjectId, project.id);
  assert.ok(next.pendingMediaCleanup.length >= 0);
});

test('a conflict in one project does not block saving another project', () => {
  const projectA = createBlankProject('story', { name: 'A', now: 100, id: 'project-a', screenId: 'screen-a' });
  const projectB = createBlankProject('square', { name: 'B', now: 200, id: 'project-b', screenId: 'screen-b' });
  let data = addProjectToWorkspace(blankWorkspace(), projectA, { activate: false });
  data = addProjectToWorkspace(data, projectB, { activate: true });
  data.projects[projectA.id].revision = 1;
  data.projects[projectB.id].revision = 1;
  const localA = { ...projectA, name: 'A local', projectName: 'A local' };
  const localB = { ...projectB, name: 'B nova', projectName: 'B nova' };
  data.projects[projectA.id].document = localA;
  data.projects[projectA.id].draft = { id: 'draft-a', baseRevision: 0, document: localA };
  data.projects[projectB.id].document = localB;
  data.projects[projectB.id].draft = { id: 'draft-b', baseRevision: 1, document: localB };
  const remoteA = { ...projectA, name: 'A conta', projectName: 'A conta' };
  const remoteB = localB;

  const next = receiveSnapshot(data, {
    projects: [summaryOf(remoteA, 2, 'remote-a'), summaryOf(remoteB, 2, 'draft-b')],
    projectId: projectB.id,
    document: remoteB,
    revision: 2,
    documentMutation: 'draft-b',
    favorites: [],
    templates: [],
    results: [
      {
        projectId: projectA.id,
        status: 'conflict',
        revision: 2,
        mutationId: 'remote-a',
        document: remoteA,
      },
      {
        projectId: projectB.id,
        status: 'saved',
        revision: 2,
        mutationId: 'draft-b',
      },
    ],
  }, {
    drafts: [
      { projectId: projectA.id, mutationId: 'draft-a', baseRevision: 0, document: localA },
      { projectId: projectB.id, mutationId: 'draft-b', baseRevision: 1, document: localB },
    ],
    items: [],
  });

  const entryA = next.projects[projectA.id];
  const entryB = next.projects[projectB.id];
  assert.equal(entryA.conflict?.revision, 2);
  assert.equal(entryA.conflict?.document.name, 'A conta');
  assert.equal(entryA.document.name, 'A local');
  assert.equal(entryB.conflict, undefined);
  assert.equal(entryB.draft, undefined);
  assert.equal(entryB.revision, 2);
  assert.equal(entryB.document.name, 'B nova');
  assert.equal(next.activeProjectId, projectB.id);
  assert.equal(libraryProjects(next).find((project) => project.id === projectA.id)?.conflict, true);
  assert.equal(libraryProjects(next).find((project) => project.id === projectB.id)?.conflict, false);
});

test('the editor sync API saves several projects independently and reports per-project results', async () => {
  const client = new MemoryEditorClient();
  const projectA = createBlankProject('feed-3-4', { name: 'Carrossel', now: 100, id: 'project-a', screenId: 'screen-a' });
  const projectB = createBlankProject('square', { name: 'Quadrado', now: 200, id: 'project-b', screenId: 'screen-b' });
  const createdA = await applyEditorSync(client, 'account-a', draftRequest(projectA, 'create-a', 0), { projectId: projectA.id });
  assert.deepEqual(resultFor(createdA, projectA.id), {
    projectId: projectA.id, status: 'saved', revision: 1, mutationId: 'create-a',
  });
  const createdB = await applyEditorSync(client, 'account-a', draftRequest(projectB, 'create-b', 0), { projectId: projectB.id });
  assert.equal(resultFor(createdB, projectB.id).status, 'saved');
  assert.deepEqual(createdB.projects.map((project) => project.id).sort(), [projectA.id, projectB.id]);
  assert.equal(createdB.document?.id, projectB.id);

  const editedA = { ...projectA, name: 'Carrossel editado', projectName: 'Carrossel editado', updatedAt: 300 };
  const editedB = { ...projectB, name: 'Quadrado editado', projectName: 'Quadrado editado', updatedAt: 400 };
  const synced = await applyEditorSync(client, 'account-a', {
    projectId: projectA.id,
    drafts: [
      { projectId: projectA.id, mutationId: 'edit-a', baseRevision: 1, document: editedA },
      { projectId: projectB.id, mutationId: 'edit-b', baseRevision: 1, document: editedB },
    ],
    items: [],
  }, { projectId: projectA.id });
  assert.equal(resultFor(synced, projectA.id).status, 'saved');
  assert.equal(resultFor(synced, projectA.id).revision, 2);
  assert.equal(resultFor(synced, projectB.id).status, 'saved');
  assert.equal(resultFor(synced, projectB.id).revision, 2);
  assert.equal(synced.document?.id, projectA.id);
  assert.equal(synced.document?.name, 'Carrossel editado');
  assert.equal(synced.projects.find((project) => project.id === projectB.id)?.name, 'Quadrado editado');
  assert.equal(synced.projects.find((project) => project.id === projectB.id)?.screenCount, 1);

  const staleA = { ...editedA, name: 'A antigo', projectName: 'A antigo' };
  const editedBAgain = { ...editedB, name: 'Quadrado 2', projectName: 'Quadrado 2', updatedAt: 500 };
  const mixed = await applyEditorSync(client, 'account-a', {
    drafts: [
      { projectId: projectA.id, mutationId: 'stale-a', baseRevision: 1, document: staleA },
      { projectId: projectB.id, mutationId: 'edit-b-2', baseRevision: 2, document: editedBAgain },
    ],
    items: [],
  }, { projectId: projectA.id });
  const conflictA = resultFor(mixed, projectA.id);
  assert.equal(conflictA.status, 'conflict');
  assert.equal(conflictA.revision, 2);
  assert.equal(conflictA.document?.name, 'Carrossel editado');
  assert.equal(resultFor(mixed, projectB.id).status, 'saved');
  assert.equal(resultFor(mixed, projectB.id).revision, 3);
  assert.equal(mixed.document?.id, projectA.id);
  assert.equal(mixed.document?.name, 'Carrossel editado');
  assert.equal(mixed.projects.find((project) => project.id === projectB.id)?.name, 'Quadrado 2');
  assert.equal(mixed.projects.find((project) => project.id === projectA.id)?.revision, 2);
  assert.equal(sameProject(editedA, projectA), false);
});

test('project reads and writes stay isolated per account even when the project id is known', async () => {
  const client = new MemoryEditorClient();
  const projectA = createBlankProject('story', { name: 'Conta A', now: 100, id: 'shared-id', screenId: 'screen-a' });
  await applyEditorSync(client, 'account-a', draftRequest(projectA, 'create-a', 0), { projectId: projectA.id });

  const foreignRead = await applyEditorSync(client, 'account-b', undefined, { projectId: projectA.id });
  assert.deepEqual(foreignRead.projects, []);
  assert.equal(foreignRead.document, null);
  assert.equal(foreignRead.projectId, null);
  assert.equal(foreignRead.revision, 0);

  const foreignWrite = await applyEditorSync(client, 'account-b', draftRequest({ ...projectA, name: 'Invasor' }, 'invade', 1), {
    projectId: projectA.id,
  });
  assert.equal(resultFor(foreignWrite, projectA.id).status, 'conflict');
  assert.equal(resultFor(foreignWrite, projectA.id).document, null);

  const accountA = await applyEditorSync(client, 'account-a', undefined, { projectId: projectA.id });
  assert.equal(accountA.document?.name, 'Conta A');
  assert.equal(accountA.projects.length, 1);
  assert.equal(accountA.projects[0].name, 'Conta A');
  assert.equal(accountA.revision, 1);
});

test('tombstones hide deleted projects, reject later drafts and stay idempotent on replay', async () => {
  const client = new MemoryEditorClient();
  const project = createBlankProject('story', { name: 'Excluir', now: 100, id: 'project-delete', screenId: 'screen-a' });
  await applyEditorSync(client, 'account-a', draftRequest(project, 'create', 0));
  const conflictDelete = await applyEditorSync(client, 'account-a', {
    deletions: [{ projectId: project.id, mutationId: 'delete-stale', baseRevision: 0 }],
    items: [],
  });
  assert.equal(resultFor(conflictDelete, project.id).status, 'conflict');
  assert.equal(resultFor(conflictDelete, project.id).document?.name, 'Excluir');
  assert.equal(conflictDelete.projects.length, 1);

  const deleted = await applyEditorSync(client, 'account-a', {
    deletions: [{ projectId: project.id, mutationId: 'delete-ok', baseRevision: 1 }],
    items: [],
  });
  assert.deepEqual(resultFor(deleted, project.id), {
    projectId: project.id, status: 'saved', revision: 2, mutationId: 'delete-ok',
  });
  assert.deepEqual(deleted.projects, []);
  assert.equal(deleted.document, null);
  assert.equal(deleted.projectId, null);

  const replay = await applyEditorSync(client, 'account-a', {
    deletions: [{ projectId: project.id, mutationId: 'delete-ok', baseRevision: 1 }],
    items: [],
  });
  assert.equal(resultFor(replay, project.id).status, 'saved');
  assert.equal(replay.projects.length, 0);

  const lateDraft = await applyEditorSync(client, 'account-a', draftRequest(project, 'late-draft', 2));
  assert.equal(resultFor(lateDraft, project.id).status, 'deleted');
  assert.deepEqual(lateDraft.projects, []);
  assert.equal(lateDraft.document, null);

  const foreign = await applyEditorSync(client, 'account-b', undefined, { projectId: project.id });
  assert.deepEqual(foreign.projects, []);
  const listA = await client.listProjects('account-a');
  assert.equal(listA.length, 1);
  assert.equal(listA[0].deleted, true);
});

test('a legacy single-draft client cannot overwrite a project migrated with a newer revision', async () => {
  const client = new MemoryEditorClient();
  const legacy = createBlankProject('story', { name: 'Projeto legado', now: 100, id: 'legacy-main', screenId: 'screen-1' });
  await applyEditorSync(client, 'account-a', draftRequest(legacy, 'v1', 0));
  const newer = { ...legacy, name: 'Migrado', projectName: 'Migrado', updatedAt: 200 };
  await applyEditorSync(client, 'account-a', draftRequest(newer, 'v2', 1));

  const legacyDocument = { ...projectFromDocument(createInitialDocument()), name: 'Antigo', projectName: 'Antigo' };
  const snapshot = await applyEditorSync(client, 'account-a', {
    draft: { id: 'legacy-draft', baseRevision: 0, document: legacyDocument },
    items: [],
  });
  const result = resultFor(snapshot, 'legacy-main');
  assert.equal(result.status, 'conflict');
  assert.equal(result.revision, 2);
  assert.equal(result.document?.name, 'Migrado');
  assert.equal(snapshot.document?.id, 'legacy-main');
  assert.equal(snapshot.document?.name, 'Migrado');
  const stored = await client.getProject('account-a', 'legacy-main');
  assert.equal(stored?.revision, 2);
  assert.equal(stored?.mutationId, 'v2');
  assert.equal(stored?.document.name, 'Migrado');

  const replay = await applyEditorSync(client, 'account-a', {
    draft: { id: 'v2', baseRevision: 1, document: projectFromDocument(createInitialDocument()) },
    items: [],
  });
  assert.equal(resultFor(replay, 'legacy-main').status, 'saved');
  assert.equal(replay.document?.name, 'Migrado');
});

test('favorites and templates still sync with tombstones for the owning account', async () => {
  const client = new MemoryEditorClient();
  const favorite = { id: 'fav_clock', layer: createWidgetLayer('clock') };
  const project = createBlankProject('story', { name: 'Base', now: 100, id: 'project-base', screenId: 'screen-a' });
  const saved = await applyEditorSync(client, 'account-a', {
    drafts: [{
      projectId: project.id, mutationId: 'create', baseRevision: 0, document: montageProject(project),
    }],
    items: [
      { kind: 'favorite', id: favorite.id, value: favorite },
      { kind: 'template', id: 'tpl_1', value: {
        id: 'tpl_1', name: 'Template', subtitle: '0 camadas', createdAt: 1, formatId: 'story',
        document: createInitialDocument(),
      } },
    ],
  });
  assert.deepEqual(saved.favorites, [favorite]);
  assert.equal(saved.templates.length, 1);
  assert.equal((await applyEditorSync(client, 'account-b')).favorites.length, 0);

  const removed = await applyEditorSync(client, 'account-a', {
    items: [{ kind: 'favorite', id: favorite.id, value: null }],
  });
  assert.deepEqual(removed.favorites, []);
  assert.equal(removed.templates.length, 1);
  const replayAdd = await applyEditorSync(client, 'account-a', {
    items: [{ kind: 'favorite', id: favorite.id, value: favorite }],
  });
  assert.deepEqual(replayAdd.favorites, []);
});

test('editing a background project keeps its draft and never switches the active project', () => {
  const projectA = createBlankProject('feed-3-4', { name: 'A', now: 100, id: 'project-a', screenId: 'screen-a' });
  const projectB = createBlankProject('square', { name: 'B', now: 200, id: 'project-b', screenId: 'screen-b' });
  let data = addProjectToWorkspace(blankWorkspace(), projectA, { activate: true });
  data = addProjectToWorkspace(data, projectB, { activate: true });
  data.projects[projectB.id].revision = 1;
  data.projects[projectB.id].draft = undefined;
  assert.equal(data.activeProjectId, projectB.id);

  const editedA = { ...projectA, name: 'A editado', projectName: 'A editado', updatedAt: 300 };
  data = saveProjectDocument(data, projectA.id, editedA, projectA, 0);
  assert.equal(data.activeProjectId, projectB.id);
  assert.equal(data.projects[projectA.id].document.name, 'A editado');
  assert.ok(data.projects[projectA.id].draft);
  assert.equal(data.projects[projectA.id].draft?.baseRevision, 0);
  assert.equal(data.projects[projectB.id].draft, undefined);
  assert.equal(data.projects[projectA.id].document.formatId, 'feed-3-4');
  assert.equal(data.projects[projectB.id].document.formatId, 'square');
  assert.equal(libraryProjects(data).find((entry) => entry.id === projectA.id)?.pendingDraft, true);
  assert.equal(libraryProjects(data).find((entry) => entry.id === projectB.id)?.pendingDraft, false);
});

test('the v3 local workspace round-trips projects, pending queues, recoveries and notices', () => {
  const project = createBlankProject('feed-4-5', { name: 'Ativo', now: 100, id: 'project-active', screenId: 'screen-a' });
  let data = addProjectToWorkspace(blankWorkspace(), project, { activate: true });
  data.projects[project.id].revision = 2;
  data.projects[project.id].draft = { id: 'draft-1', baseRevision: 2, document: project };
  data.remoteSummaries[project.id] = summaryOf(project, 2, 'remote-1');
  data.remoteSummaries['archived-project'] = {
    ...summaryOf(project, 3, 'remote-2'), id: 'archived-project', name: 'Arquivado', archivedAt: 500,
  };
  data.pending = [{ kind: 'favorite', id: 'fav-1', value: { id: 'fav-1', layer: createWidgetLayer('clock') } }];
  data.pendingDeletions = [{
    projectId: 'deleted-project', baseRevision: 4, mutationId: 'delete-1',
    document: { ...project, id: 'deleted-project', name: 'Excluído', projectName: 'Excluído' },
    localMediaIds: ['media-a'],
  }];
  data.recoveries = [{ projectId: 'gone-project', projectName: 'Gone', document: { ...project, id: 'gone-project' } }];
  data.notices = [{
    id: 'notice-1', kind: 'active-project-deleted', projectId: 'gone-project',
    message: 'Excluído em outra sessão', recoveryProjectId: 'gone-project',
  }];
  data.pendingMediaCleanup = ['media-b'];
  const restored = upgradeWorkspace(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(restored, data);
});

test('copy naming stays readable for duplicates and converted copies', () => {
  assert.equal(copyProjectName('Campanha'), 'Campanha (cópia)');
  assert.equal(copyProjectName('   '), 'Sem título (cópia)');
});
