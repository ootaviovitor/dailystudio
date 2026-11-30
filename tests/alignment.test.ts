import assert from 'node:assert/strict';
import test from 'node:test';
import { createWidgetLayer } from '../src/data/presets.ts';
import { alignLayerPositions, getLayerBounds, snapLayerPosition, snapResizeValue } from '../src/utils/layerAlignment.ts';

test('drag snapping uses rotated edges and retains the artboard center', () => {
  const rotated = getLayerBounds({ x: 90, y: 60, rotation: 90 }, 100, 40);
  const target = getLayerBounds({ x: 200, y: 160, rotation: 0 }, 80, 40);
  assert.equal(rotated.left, 70);
  assert.equal(rotated.top, 10);
  assert.deepEqual(snapLayerPosition(135, 95, rotated, [target]), {
    x: 140, y: 90, guideX: 160, guideY: 140,
  });
  assert.deepEqual(snapLayerPosition(546, 952, rotated, []), {
    x: 540, y: 960, guideX: 540, guideY: 960,
  });
});

test('group alignment leaves the reference, locked targets and hidden layers in place', () => {
  const reference = { ...createWidgetLayer('clock'), x: 150, y: 100, rotation: 90, locked: true };
  const target = { ...createWidgetLayer('check'), x: 300, y: 200, rotation: 0 };
  const locked = { ...target, id: 'locked', locked: true };
  const hidden = { ...target, id: 'hidden', visible: false };
  const layers = [reference, target, locked, hidden];
  const bounds = new Map(layers.map((layer) => [layer.id, getLayerBounds(layer, 100, 40)]));
  const selected = layers.map(({ id }) => id);
  const aligned = alignLayerPositions(layers, selected, bounds, 'left');
  assert.equal(aligned[1].x, 180);
  assert.equal(aligned[1].y, 200);
  assert.equal(aligned[0], reference);
  assert.equal(aligned[2], locked);
  assert.equal(aligned[3], hidden);
});

test('side resizing snaps the moving edge, preserves the anchor and respects size limits', () => {
  const boundsAt = (width: number) => getLayerBounds({ x: 100 + width / 2, y: 160, rotation: 0 }, width, 40);
  const target = getLayerBounds({ x: 260, y: 160, rotation: 0 }, 20, 40);
  assert.deepEqual(snapResizeValue(144, { min: 50, max: 300 }, 1, [target], boundsAt), {
    value: 150, guideX: 250, guideY: null,
  });
  assert.equal(boundsAt(150).left, 100);
  assert.deepEqual(snapResizeValue(144, { min: 50, max: 145 }, 1, [target], boundsAt), {
    value: 144, guideX: null, guideY: null,
  });
});

test('a rotated handle snaps along its movement and proportional resizing can show both guides', () => {
  const rotated = (width: number) => getLayerBounds({ x: 100, y: 100 + width / 2, rotation: 90 }, width, 40);
  const verticalTarget = getLayerBounds({ x: 80, y: 240, rotation: 0 }, 80, 20);
  const vertical = snapResizeValue(126, { min: 50, max: 300 }, 1, [verticalTarget], rotated);
  assert.equal(vertical.guideX, null);
  assert.equal(vertical.guideY, 230);
  assert.equal(rotated(vertical.value).bottom, 230);

  const proportional = (scale: number) => getLayerBounds(
    { x: 100 + 50 * scale, y: 200 + 40 * scale, rotation: 0 }, 100 * scale, 80 * scale,
  );
  const cornerTarget = getLayerBounds({ x: 260, y: 330, rotation: 0 }, 20, 20);
  assert.deepEqual(snapResizeValue(1.45, { min: 0.25, max: 4 }, Math.hypot(100, 80), [cornerTarget], proportional), {
    value: 1.5, guideX: 250, guideY: 320,
  });
});

test('a guide is skipped when wrapping changes the candidate edge', () => {
  const boundsAt = (width: number) => getLayerBounds(
    { x: 100 + width / 2, y: 160, rotation: 30 }, width, 40,
  );
  const measured = (width: number) => getLayerBounds(
    { x: 100 + width / 2, y: 160, rotation: 30 }, width, 80,
  );
  const target = getLayerBounds({ x: boundsAt(150).right + 20, y: 500, rotation: 0 }, 40, 40);
  assert.deepEqual(snapResizeValue(144, { min: 50, max: 300 }, 1, [target], boundsAt, measured), {
    value: 144, guideX: null, guideY: null,
  });
});
