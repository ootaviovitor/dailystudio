import assert from 'node:assert/strict';
import test from 'node:test';
import { handleEditorRequest } from '../api/editor.ts';
import { createInitialDocument, createWidgetLayer } from '../src/data/presets.ts';
import { getFocusGridLayout, normalizeFocusDays, toggleFocusDayCell } from '../src/utils/focusDays.ts';
import { mergeProjectChanges, queueItem, receiveSnapshot, upgradeWorkspace, type WorkspaceData } from '../src/store/workspaceData.ts';
import { montageProject, projectFromDocument, snapshotSchema, syncRequestSchema, type EditorSnapshot } from '../src/store/workspaceModel.ts';

function workspace(): WorkspaceData {
  const document = projectFromDocument(createInitialDocument());
  return {
    generation: 0,
    section: 'favorites',
    activeProjectId: document.id,
    projects: {
      [document.id]: { document, revision: 0 },
    },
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

test('the synced project retains independent framing and media references without the files or their names', () => {
  const doc = createInitialDocument();
  doc.background = { ...doc.background, type: 'image', mediaUrl: 'data:image/png;base64,eA==',
    mediaName: 'my-photo.png', localMediaId: 'photo-1', imageSizing: 'fit', scale: 1.4, offsetY: 23 };
  const project = projectFromDocument(doc);
  project.screens.push({
    ...project.screens[0], id: 'screen-2', name: 'Tela 2',
    background: { ...doc.background, localMediaId: 'photo-2', imageSizing: undefined, offsetY: -19, scale: 1.1 },
  });
  const request = { drafts: [{ projectId: project.id, mutationId: 'draft', baseRevision: 0, document: project }], items: [] };
  assert.equal(syncRequestSchema.safeParse(request).success, false);
  const synced = montageProject(project);
  syncRequestSchema.parse({ ...request, drafts: [{ ...request.drafts[0], document: synced }] });
  assert.deepEqual(synced.screens.map(({ background }) =>
    [background.mediaUrl, background.mediaName, background.localMediaId, background.imageSizing, background.offsetY, background.scale]
  ), [[null, null, 'photo-1', 'fit', 23, 1.4], [null, null, 'photo-2', undefined, -19, 1.1]]);
});

test('legacy stored projects, drafts and conflicts open on the same screen and legacy writes are rejected', () => {
  const document = createInitialDocument();
  document.background = { ...document.background, type: 'video', localMediaId: 'clip', offsetX: -10 };
  document.layers.push(createWidgetLayer('clock'));
  const accountDocument = { ...document, projectName: 'Conta' };
  const migrated = upgradeWorkspace({
    generation: 2, section: 'favorites', revision: 3, document,
    draft: { id: 'draft', baseRevision: 2, document },
    conflict: { revision: 3, document: accountDocument },
    favorites: [], templates: [], pending: [],
  });
  const project = migrated.projects['legacy-main'];
  assert.equal(migrated.activeProjectId, 'legacy-main');
  assert.equal(project.document.id, 'legacy-main');
  assert.equal(project.document.formatId, 'story');
  assert.equal(project.revision, 3);
  assert.equal(project.conflict?.document.name, 'Conta');
  assert.equal(project.conflict?.revision, 3);
  assert.deepEqual(project.draft, { id: 'draft', baseRevision: 2, document: project.document });
  assert.deepEqual(project.document.screens[0], {
    id: 'screen-1', name: 'Tela 1', background: document.background, layers: document.layers,
  });
  const remote = snapshotSchema.parse({
    projects: [{
      id: 'legacy-main', name: 'Conta', formatId: 'story', screenCount: 1, revision: 3,
      updatedAt: 0, archivedAt: null, mutationId: 'server',
    }],
    projectId: 'legacy-main',
    document: accountDocument, documentMutation: 'server', revision: 3, favorites: [], templates: [],
  });
  assert.equal(remote.document?.name, 'Conta');
  assert.equal(syncRequestSchema.safeParse({
    draft: { id: 'draft', baseRevision: 2, document }, items: [],
  }).success, false);
});

test('an edit from one tab preserves edits and screen order saved by another tab', () => {
  const base = workspace().projects['legacy-main'].document;
  const first = base.screens[0];
  const second = { ...first, id: 'screen-2', name: 'Tela 2' };
  base.screens.push(second);
  const edited = { ...base, screens: [{ ...first, layers: [createWidgetLayer('clock')] }, second] };
  const latest = { ...base, screens: [{ ...second, name: 'Vídeo', layers: [createWidgetLayer('check')] }, first] };
  const merged = mergeProjectChanges(base, edited, latest);
  assert.deepEqual(merged.screens, [latest.screens[0], edited.screens[0]]);
});

test('a conflict preserves the local document and the browser section', () => {
  const local = workspace();
  const project = local.projects['legacy-main'];
  const localDocument = { ...project.document, name: 'Local', projectName: 'Local' };
  project.document = localDocument;
  project.draft = { id: 'local', baseRevision: 0, document: localDocument };
  const remoteDocument = {
    ...localDocument,
    name: 'Conta',
    projectName: 'Conta',
    screens: [...localDocument.screens, { ...localDocument.screens[0], id: 'screen-2', name: 'Outra tela' }],
  };
  const remote: EditorSnapshot = {
    projects: [{
      id: 'legacy-main', name: 'Conta', formatId: 'story', screenCount: 2, revision: 1,
      updatedAt: remoteDocument.updatedAt, archivedAt: null, mutationId: 'remote',
    }],
    projectId: 'legacy-main',
    document: remoteDocument,
    revision: 1,
    documentMutation: 'remote',
    favorites: [],
    templates: [],
    results: [{ projectId: 'legacy-main', status: 'conflict', revision: 1, mutationId: 'remote', document: remoteDocument }],
  };
  const next = receiveSnapshot(local, remote, {
    drafts: [{ projectId: 'legacy-main', mutationId: 'local', baseRevision: 0, document: localDocument }],
    items: [],
  });
  const entry = next.projects['legacy-main'];
  assert.equal(entry.document.name, 'Local');
  assert.equal(entry.conflict?.document.name, 'Conta');
  assert.equal(entry.conflict?.revision, 1);
  assert.equal(entry.conflict?.document.screens.length, 2);
  assert.equal(entry.document.screens.length, 1);
  assert.equal(next.section, 'favorites');
  assert.equal(entry.draft?.baseRevision, 0);
});

test('a response to an earlier edit advances the base of a newer local draft and preserves queued deletion', () => {
  const local = workspace();
  const favorite = { id: 'clock', layer: createWidgetLayer('clock') };
  const add = { kind: 'favorite', id: favorite.id, value: favorite } as const;
  const del = { kind: 'favorite', id: favorite.id, value: null } as const;
  const original = local.projects['legacy-main'].document;
  const firstDocument = { ...original, name: 'First', projectName: 'First' };
  const secondDocument = { ...original, name: 'Second', projectName: 'Second' };
  local.projects['legacy-main'] = {
    document: secondDocument,
    revision: 0,
    draft: { id: 'second', baseRevision: 0, document: secondDocument },
  };
  const first = { projectId: 'legacy-main', mutationId: 'first', baseRevision: 0, document: firstDocument };
  const next = receiveSnapshot(queueItem(queueItem(local, add), del), {
    projects: [{
      id: 'legacy-main', name: 'First', formatId: 'story', screenCount: 1, revision: 1,
      updatedAt: firstDocument.updatedAt, archivedAt: null, mutationId: first.mutationId,
    }],
    projectId: 'legacy-main',
    document: firstDocument,
    revision: 1,
    documentMutation: first.mutationId,
    favorites: [favorite],
    templates: [],
    results: [{ projectId: 'legacy-main', status: 'saved', revision: 1, mutationId: first.mutationId }],
  }, { drafts: [first], items: [add] });
  const entry = next.projects['legacy-main'];
  assert.equal(entry.draft?.baseRevision, 1);
  assert.equal(entry.document.name, 'Second');
  assert.deepEqual(next.favorites, []);
  assert.deepEqual(next.pending, [del]);
});

test('the editor endpoint rejects missing, unverified and different-account sessions', async () => {
  const url = 'https://editor.test/api/editor';
  assert.equal((await handleEditorRequest(new Request(url))).status, 401);
  const request = new Request(url, { headers: { Cookie: 'token=fixture', 'X-Editor-Account': 'own' } });
  for (const user of [{ id: 'other', emailVerified: true }, { id: 'own', emailVerified: false }]) {
    const response = await handleEditorRequest(request, {}, async () => Response.json({ user, session: {} }));
    assert.equal(response.status, 401);
  }
});

test('focusDays widget syncs cleanly in both counter and grid variations and clamps day counts', () => {
  const counterLayer = createWidgetLayer('focusDays');
  assert.equal(counterLayer.widgetType, 'focusDays');
  assert.deepEqual(counterLayer.focusDays, {
    title: 'Foco no Projeto',
    currentDay: 4,
    totalDays: 21,
    visual: 'counter',
  });

  const gridLayer = {
    ...createWidgetLayer('focusDays'),
    focusDays: {
      title: '21 Dias Sem Açúcar',
      currentDay: 4,
      totalDays: 21,
      visual: 'grid' as const,
    },
  };

  const doc = createInitialDocument();
  doc.layers.push(counterLayer, gridLayer);
  const synced = montageProject(projectFromDocument(doc));
  syncRequestSchema.parse({ draft: { id: 'focus-draft', baseRevision: 0, document: synced }, items: [] });
  assert.equal(synced.screens[0].layers.length, 2);

  assert.deepEqual(normalizeFocusDays(25, 21), { currentDay: 21, totalDays: 21 });
  assert.deepEqual(normalizeFocusDays(-3, 0), { currentDay: 0, totalDays: 1 });
  assert.deepEqual(normalizeFocusDays(10, 500), { currentDay: 10, totalDays: 365 });

  assert.equal(toggleFocusDayCell(4, 21, 3), 3); // clicking 4th (last checked) unchecks it
  assert.equal(toggleFocusDayCell(4, 21, 4), 5); // clicking 5th checks up to day 5
  assert.equal(toggleFocusDayCell(4, 21, 1), 2); // clicking 2nd sets currentDay to 2

  assert.equal(getFocusGridLayout(21).columns, 7);
  assert.equal(getFocusGridLayout(7).columns, 7);
  assert.equal(getFocusGridLayout(100).columns, 10);
  assert.equal(getFocusGridLayout(365).columns, 15);
});
