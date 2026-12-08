import assert from 'node:assert/strict';
import test from 'node:test';
import { handleEditorRequest } from '../api/editor.ts';
import { createInitialDocument, createWidgetLayer } from '../src/data/presets.ts';
import { getFocusGridLayout, normalizeFocusDays, toggleFocusDayCell } from '../src/utils/focusDays.ts';
import { mergeProjectChanges, queueItem, receiveSnapshot, upgradeWorkspace, type WorkspaceData } from '../src/store/workspaceData.ts';
import { montageProject, projectFromDocument, snapshotSchema, syncRequestSchema, type EditorSnapshot } from '../src/store/workspaceModel.ts';

function workspace(): WorkspaceData {
  return { generation: 0, document: projectFromDocument(createInitialDocument()), section: 'favorites', revision: 0, pending: [], favorites: [], templates: [] };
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
  const request = { draft: { id: 'draft', baseRevision: 0, document: project }, items: [] };
  assert.equal(syncRequestSchema.safeParse(request).success, false);
  const synced = montageProject(project);
  syncRequestSchema.parse({ ...request, draft: { ...request.draft, document: synced } });
  assert.deepEqual(synced.screens.map(({ background }) =>
    [background.mediaUrl, background.mediaName, background.localMediaId, background.imageSizing, background.offsetY, background.scale]
  ), [[null, null, 'photo-1', 'fit', 23, 1.4], [null, null, 'photo-2', undefined, -19, 1.1]]);
});

test('legacy stored projects, drafts and conflicts open on the same screen and legacy writes are rejected', () => {
  const { document: _project, ...legacyFields } = workspace();
  const document = createInitialDocument();
  document.background = { ...document.background, type: 'video', localMediaId: 'clip', offsetX: -10 };
  document.layers.push(createWidgetLayer('clock'));
  const accountDocument = { ...document, projectName: 'Conta' };
  const migrated = upgradeWorkspace({
    ...legacyFields, revision: 3, document,
    draft: { id: 'draft', baseRevision: 2, document },
    conflict: { revision: 3, document: accountDocument },
  });
  const remote = snapshotSchema.parse({
    document: accountDocument, documentMutation: 'server', revision: 3, favorites: [], templates: [],
  });
  assert.deepEqual(migrated.conflict?.document, remote.document);
  assert.deepEqual(migrated.draft, { id: 'draft', baseRevision: 2, document: migrated.document });
  assert.deepEqual(migrated.document.screens[0], {
    id: 'screen-1', name: 'Tela 1', background: document.background, layers: document.layers,
  });
  assert.equal(syncRequestSchema.safeParse({
    draft: { id: 'draft', baseRevision: 2, document }, items: [],
  }).success, false);
});

test('an edit from one tab preserves edits and screen order saved by another tab', () => {
  const { document: base } = workspace();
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
  local.document.projectName = 'Local';
  local.draft = { id: 'local', baseRevision: 0, document: local.document };
  const remote: EditorSnapshot = {
    document: { ...local.document, projectName: 'Conta', screens: [...local.document.screens,
      { ...local.document.screens[0], id: 'screen-2', name: 'Outra tela' }] }, revision: 1, documentMutation: 'remote',
    favorites: [], templates: [],
  };
  const next = receiveSnapshot(local, remote, { items: [] });
  assert.equal(next.document.projectName, 'Local');
  assert.equal(next.conflict?.document.projectName, 'Conta');
  assert.equal(next.conflict?.revision, 1);
  assert.equal(next.conflict?.document.screens.length, 2);
  assert.equal(next.document.screens.length, 1);
  assert.equal(next.section, 'favorites');
  assert.equal(next.draft?.baseRevision, 0);
});

test('a response to an earlier edit advances the base of a newer local draft and preserves queued deletion', () => {
  const local = workspace();
  const favorite = { id: 'clock', layer: createWidgetLayer('clock') };
  const add = { kind: 'favorite', id: favorite.id, value: favorite } as const;
  const del = { kind: 'favorite', id: favorite.id, value: null } as const;
  const first = { id: 'first', baseRevision: 0, document: { ...local.document, projectName: 'First' } };
  local.document = { ...local.document, projectName: 'Second' };
  local.draft = { id: 'second', baseRevision: 0, document: local.document };
  const next = receiveSnapshot(queueItem(queueItem(local, add), del), {
    document: first.document, revision: 1, documentMutation: first.id, favorites: [favorite], templates: [],
  }, { draft: first, items: [add] });
  assert.equal(next.draft?.baseRevision, 1);
  assert.equal(next.document.projectName, 'Second');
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
