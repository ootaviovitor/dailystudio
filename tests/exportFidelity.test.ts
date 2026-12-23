import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FONT_FAMILIES,
  FONT_SUPPORTED_WEIGHTS,
  resolveSupportedFontWeight,
} from '../src/data/presets.ts';
import { PROJECT_FORMAT_IDS, getFormat } from '../src/formats.ts';
import { exportFileBase, getExportSize } from '../src/utils/exporter.ts';
import { hexToRgba } from '../src/utils/frostedBackdrop.ts';

test('supported font weights cover all registered font families and resolve fallbacks deterministically', () => {
  for (const family of FONT_FAMILIES) {
    const supported = FONT_SUPPORTED_WEIGHTS[family.name];
    assert.ok(supported.length >= 1, `${family.name} should declare at least one weight`);
    for (const w of supported) {
      assert.equal(resolveSupportedFontWeight(family.name, w), w);
    }
  }

  assert.equal(resolveSupportedFontWeight('Bebas Neue', 700), 400);
  assert.equal(resolveSupportedFontWeight('Bebas Neue', 600), 400);
  assert.equal(resolveSupportedFontWeight('Space Mono', 600), 700);
  assert.equal(resolveSupportedFontWeight('Playfair Display', 400), 400);
  assert.equal(resolveSupportedFontWeight('Playfair Display', 600), 600);
  assert.equal(resolveSupportedFontWeight('Caveat', 400), 400);
  assert.equal(resolveSupportedFontWeight('Caveat', 600), 600);
});

test('hexToRgba converts 3-digit and 6-digit hex colors cleanly for frosted Canvas 2D fills', () => {
  assert.equal(hexToRgba('#18181B', 0.48), 'rgba(24, 24, 27, 0.48)');
  assert.equal(hexToRgba('#fff', 0.5), 'rgba(255, 255, 255, 0.5)');
  assert.equal(hexToRgba('rgb(0,0,0)', 0.5), null);
});

test('export size and file base respect every project format', () => {
  for (const id of PROJECT_FORMAT_IDS) {
    const format = getFormat(id);
    assert.deepEqual(getExportSize(id), { width: format.width, height: format.height });
  }
  assert.equal(exportFileBase('Meu Projeto!', 'Tela Inicial', 0), 'meu-projeto-01-tela-inicial');
});
