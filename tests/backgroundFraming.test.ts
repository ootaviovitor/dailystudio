import assert from 'node:assert/strict';
import test from 'node:test';
import { CANVAS_HEIGHT, CANVAS_WIDTH, type BackgroundConfig } from '../src/types.ts';
import { alignBackground, getBackgroundGeometry, getFramingLimits } from '../src/utils/backgroundFraming.ts';

const photo: BackgroundConfig = {
  type: 'image', color: '#000000', gradient: '', mediaUrl: null, mediaName: null, imageSizing: 'fit',
  scale: 1, offsetX: 0, offsetY: 0, overlayColor: '#000000', overlayOpacity: 0,
};

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} differs from ${expected}`);
}

test('fit respects native photo size and cover fills the canvas proportionally', () => {
  const small = { width: 600, height: 400 };
  const { fitScale, coverScale } = getBackgroundGeometry(photo, small);
  assert.equal(fitScale, 1);
  assert.deepEqual(getBackgroundGeometry(photo, small).rect, { ...small, left: 240, top: 760 });
  const cover = getBackgroundGeometry({ ...photo, scale: coverScale }, small).rect;
  near(cover.height, CANVAS_HEIGHT);
  assert.ok(cover.width > CANVAS_WIDTH);
  near(cover.width / cover.height, small.width / small.height);

  const screenshot = { width: 1179, height: 2556 };
  const fit = getBackgroundGeometry(photo, screenshot).rect;
  near(fit.height, CANVAS_HEIGHT);
  assert.ok(fit.width < CANVAS_WIDTH);
});

test('edges align the complete media rectangle, including after zoom, while preserving the other axis', () => {
  const source = { width: 600, height: 400 };
  for (const scale of [0.7, 6]) {
    const config = { ...photo, scale, offsetX: 15, offsetY: -20 };
    const { rect } = getBackgroundGeometry(config, source);
    const aligned = (edge: Parameters<typeof alignBackground>[1]) =>
      getBackgroundGeometry({ ...config, ...alignBackground(rect, edge) }, source).rect;

    near(aligned('left').left, 0);
    near(aligned('right').left + rect.width, CANVAS_WIDTH);
    near(aligned('top').top, 0);
    near(aligned('bottom').top + rect.height, CANVAS_HEIGHT);
    assert.equal(aligned('left').top, rect.top);
    assert.equal(aligned('top').left, rect.left);
    near(aligned('center').left + rect.width / 2, CANVAS_WIDTH / 2);
    near(aligned('center').top + rect.height / 2, CANVAS_HEIGHT / 2);
  }
});

test('legacy photos and video retain their cover base, with bounds for saved positions and fitting', () => {
  const source = { width: 1920, height: 1080 };
  const legacy = { ...photo, imageSizing: undefined, offsetX: 112.5, offsetY: 14.3 };
  const video = { ...legacy, type: 'video' as const };
  assert.deepEqual(getBackgroundGeometry(legacy, source), getBackgroundGeometry(video, source));

  const geometry = getBackgroundGeometry(video, source);
  const limits = getFramingLimits(video, geometry);
  near(geometry.rect.height, CANVAS_HEIGHT);
  near((geometry.rect.top + geometry.rect.height / 2 - CANVAS_HEIGHT / 2) * 100 / CANVAS_HEIGHT, video.offsetY);
  near(limits.zoomMin, geometry.fitScale * 100);
  assert.ok(limits.horizontal >= video.offsetX);
  const leftOffset = alignBackground(geometry.rect, 'left').offsetX;
  assert.ok(leftOffset !== undefined && limits.horizontal >= Math.abs(leftOffset));
});
