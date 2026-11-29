import assert from 'node:assert/strict';
import test from 'node:test';
import { handleEditorRequest } from '../api/editor.ts';
import { createInitialDocument, createWidgetLayer } from '../src/data/presets.ts';
import { queueItem, receiveSnapshot, type WorkspaceData } from '../src/store/workspaceData.ts';
import { montageDocument, syncRequestSchema, type EditorSnapshot } from '../src/store/workspaceModel.ts';

function workspace(): WorkspaceData {
  return { generation: 0, document: createInitialDocument(), section: 'favorites', revision: 0, pending: [], favorites: [], templates: [] };
}

test('the synced montage retains framing and a media reference without the file or its name', () => {
  const doc = createInitialDocument();
  doc.background = { ...doc.background, type: 'image', mediaUrl: 'data:image/png;base64,eA==',
    mediaName: 'my-photo.png', localMediaId: 'photo-1', scale: 1.4, offsetY: 23 };
  assert.equal(syncRequestSchema.safeParse({ draft: { id: 'draft', baseRevision: 0, document: doc }, items: [] }).success, false);
  const synced = montageDocument(doc);
  assert.equal(synced.background.mediaUrl, null);
  assert.equal(synced.background.mediaName, null);
  assert.equal(synced.background.localMediaId, 'photo-1');
  assert.equal(synced.background.offsetY, 23);
  assert.equal(synced.background.scale, 1.4);
});

test('a conflict preserves the local document and the browser section', () => {
  const local = workspace();
  local.document.projectName = 'Local';
  local.draft = { id: 'local', baseRevision: 0, document: local.document };
  const remote: EditorSnapshot = {
    document: { ...createInitialDocument(), projectName: 'Conta' }, revision: 1, documentMutation: 'remote',
    favorites: [], templates: [],
  };
  const next = receiveSnapshot(local, remote, { items: [] });
  assert.equal(next.document.projectName, 'Local');
  assert.equal(next.conflict?.document.projectName, 'Conta');
  assert.equal(next.conflict?.revision, 1);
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
