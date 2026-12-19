import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialDocument,
  createTextLayer,
  TEXT_STYLE_PRESETS,
} from '../src/data/presets.ts';
import {
  favoriteSchema,
  montageProject,
  projectFromDocument,
  syncRequestSchema,
} from '../src/store/workspaceModel.ts';
import {
  getTextBackgroundOpacity,
  getTextBackgroundRadius,
  getTextPadding,
  hasTextBackground,
} from '../src/utils/layerGeometry.ts';
import {
  buildLineHighlightPath,
  getLineHighlightGap,
  mergeLineFragments,
} from '../src/utils/lineHighlightPath.ts';

test('lineHighlight preset is registered as the 5th quick style with expected defaults', () => {
  assert.equal(TEXT_STYLE_PRESETS.length, 5);
  assert.deepEqual(
    TEXT_STYLE_PRESETS.map((p) => p.id),
    ['clean', 'solid', 'glass', 'neon', 'lineHighlight'],
  );

  const preset = TEXT_STYLE_PRESETS[4];
  assert.equal(preset.name, 'Destaque por linha');
  assert.equal(preset.description, 'Fundo individual em cada linha');

  const layer = createTextLayer('lineHighlight');
  assert.equal(layer.stylePreset, 'lineHighlight');
  assert.equal(layer.backgroundColor, '#FFFFFF');
  assert.equal(layer.color, '#09090B');
  assert.equal(layer.textAlign, 'center');
  assert.equal(hasTextBackground(layer), true);
  assert.equal(getTextBackgroundOpacity(layer), 1);
  assert.equal(getTextBackgroundRadius(layer), 0);
  assert.deepEqual(getTextPadding(layer), { x: 14, y: 6 });
});

test('lineHighlight colors, opacity and radius persist cleanly through project and favorite schemas', () => {
  const layer = {
    ...createTextLayer('lineHighlight'),
    color: '#FDE68A',
    backgroundColor: '#18181B',
    backgroundOpacity: 0.78,
    backgroundRadius: 12,
    text: 'Linha um\nLinha dois maior\nFim',
  };

  const doc = createInitialDocument();
  doc.layers.push(layer);
  const synced = montageProject(projectFromDocument(doc));
  syncRequestSchema.parse({
    draft: { id: 'highlight-draft', baseRevision: 0, document: synced },
    items: [],
  });

  const persisted = synced.screens[0].layers[0];
  assert.equal(persisted.type, 'text');
  assert.equal(persisted.stylePreset, 'lineHighlight');
  assert.equal(persisted.color, '#FDE68A');
  assert.equal(persisted.backgroundColor, '#18181B');
  assert.equal(persisted.backgroundOpacity, 0.78);
  assert.equal(persisted.backgroundRadius, 12);

  const fav = favoriteSchema.parse({ id: 'fav_highlight', layer });
  assert.equal(fav.layer.type, 'text');
  assert.equal(fav.layer.stylePreset, 'lineHighlight');
  assert.equal(fav.layer.backgroundColor, '#18181B');
});

test('mergeLineFragments combines inline runs on the same line and ignores empty rects', () => {
  const merged = mergeLineFragments(
    [
      { left: 100, right: 180, top: 10, bottom: 60 },
      { left: 180, right: 260, top: 11.5, bottom: 61.5 }, // bold run slightly shifted
      { left: 50, right: 50, top: 10, bottom: 60 }, // empty width
      { left: 130, right: 230, top: 76, bottom: 126 },
    ],
    66,
  );

  assert.equal(merged.length, 2);
  assert.deepEqual(merged[0], { left: 100, right: 260, top: 10, bottom: 61.5 });
  assert.deepEqual(merged[1], { left: 130, right: 230, top: 76, bottom: 126 });
});

test('buildLineHighlightPath draws one sharp rect per line, separated by a gap', () => {
  const lines = [
    { left: 100, right: 300, top: 0, bottom: 75 },
    { left: 40, right: 360, top: 75, bottom: 150 },
    { left: 140, right: 260, top: 150, bottom: 225 },
  ];
  const gap = getLineHighlightGap(50);
  assert.equal(gap, 7.5);
  const path = buildLineHighlightPath(lines, { paddingX: 14, lineHeight: 75, lineGap: gap });
  assert.equal((path.match(/Z/g) ?? []).length, 3);
  assert.equal((path.match(/Q/g) ?? []).length, 0);
  const [a, b] = path.split('Z');
  // rect 1: x 86..314, y 3.75..71.25 ; rect 2 starts at y 78.75 -> 7.5px gap
  assert.ok(a.includes('M 86 3.75') && a.includes('H 314') && a.includes('V 71.25'));
  assert.ok(b.includes('M 26 78.75') && b.includes('H 374'));
});

test('buildLineHighlightPath supports optional radius', () => {
  const path = buildLineHighlightPath(
    [{ left: 100, right: 300, top: 0, bottom: 75 }],
    { paddingX: 14, lineHeight: 75, lineGap: 7.5, radius: 8 },
  );
  assert.equal((path.match(/Q/g) ?? []).length, 4);
});
