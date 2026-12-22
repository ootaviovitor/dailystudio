import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROJECT_FORMAT_IDS,
  PROJECT_FORMAT_LIST,
  PROJECT_FORMATS,
  formatProjectName,
  getFormat,
  getFormatDimensionsLabel,
  isProjectFormatId,
} from '../src/formats.ts';
import {
  BUILT_IN_TEMPLATES,
  createInitialDocument,
  createTextLayer,
  createWidgetLayer,
} from '../src/data/presets.ts';
import {
  montageProject,
  normalizeProject,
  projectFromDocument,
  projectSchema,
  snapshotSchema,
  syncRequestSchema,
  templateFromScreen,
  templateSchema,
} from '../src/store/workspaceModel.ts';
import { sameProject, upgradeWorkspace } from '../src/store/workspaceData.ts';
import { convertProjectFormat, convertScreen, convertScreenContent } from '../src/utils/formatConversion.ts';
import { alignBackground, getBackgroundGeometry, getFramingLimits } from '../src/utils/backgroundFraming.ts';
import { snapLayerPosition } from '../src/utils/layerAlignment.ts';
import { getLayerLayoutWidth, getMaxLayerWidth } from '../src/utils/layerGeometry.ts';
import { getExportSize } from '../src/utils/exporter.ts';
import type { BackgroundConfig, DesignProject, Layer, ProjectFormatId } from '../src/types.ts';

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} differs from ${expected}`);
}

function fixtureProject(formatId: ProjectFormatId, name = 'Fixture'): DesignProject {
  const doc = createInitialDocument();
  return {
    version: 3,
    id: 'project-1',
    name,
    projectName: name,
    formatId,
    screens: [{ id: 'screen-1', name: 'Tela 1', background: doc.background, layers: [] }],
    createdAt: 1,
    updatedAt: 2,
    archivedAt: null,
  };
}

const photo: BackgroundConfig = {
  type: 'image', color: '#000000', gradient: '', mediaUrl: null, mediaName: null, imageSizing: 'fit',
  scale: 1, offsetX: 0, offsetY: 0, overlayColor: '#000000', overlayOpacity: 0,
};

test('the format registry exposes exactly the four approved formats and their labels', () => {
  assert.deepEqual([...PROJECT_FORMAT_IDS], ['story', 'feed-3-4', 'feed-4-5', 'square']);
  assert.deepEqual(PROJECT_FORMAT_LIST, PROJECT_FORMAT_IDS.map((id) => PROJECT_FORMATS[id]));

  const expected: [ProjectFormatId, string, string, number, number, string][] = [
    ['story', 'Story / Status', 'Instagram e WhatsApp', 1080, 1920, '9:16'],
    ['feed-3-4', 'Feed 3:4', 'Carrossel e post vertical', 1080, 1440, '3:4'],
    ['feed-4-5', 'Feed 4:5', 'Post vertical', 1080, 1350, '4:5'],
    ['square', 'Quadrado 1:1', 'Post quadrado', 1080, 1080, '1:1'],
  ];
  for (const [id, label, usage, width, height, aspectLabel] of expected) {
    const format = getFormat(id);
    assert.equal(format.id, id);
    assert.equal(format.label, label);
    assert.equal(format.usage, usage);
    assert.equal(format.width, width);
    assert.equal(format.height, height);
    assert.equal(format.aspectLabel, aspectLabel);
    assert.equal(getFormatDimensionsLabel(id), `${width}×${height}`);
    assert.deepEqual(getExportSize(id), { width, height });
  }
  assert.equal(isProjectFormatId('story'), true);
  assert.equal(isProjectFormatId('feed-3-4'), true);
  assert.equal(isProjectFormatId('story-16-9'), false);
  assert.equal(isProjectFormatId(16 / 9), false);
  assert.equal(formatProjectName('Carrossel painéis', 'feed-3-4'), 'Carrossel painéis — 3:4');
  assert.equal(formatProjectName('  ', 'square'), 'Sem título — 1:1');
});

test('legacy v2 projects and single-screen documents normalize to v3 story without changing the art', () => {
  const text = { ...createTextLayer('lineHighlight'), id: 'txt-legacy', x: 540, y: 860 };
  const widget = { ...createWidgetLayer('clock'), id: 'wdg-legacy', x: 540, y: 520 };
  const background: BackgroundConfig = {
    type: 'image', color: '#09090B', gradient: 'linear-gradient(#000, #111)', mediaUrl: null, mediaName: null,
    localMediaId: 'photo-1', imageSizing: 'fit', scale: 1.4, offsetX: 12.5, offsetY: -19,
    overlayOpacity: 0.25, overlayColor: '#101010',
  };
  const v2 = {
    version: 2 as const,
    projectName: 'Carrossel painéis',
    screens: [
      { id: 'screen-1', name: 'Tela 1', background, layers: [text, widget] as Layer[] },
      {
        id: 'screen-2', name: 'Tela 2', background: { ...createInitialDocument().background, type: 'solid' as const },
        layers: [],
      },
    ],
  };

  const normalized = normalizeProject(v2);
  assert.equal(normalized.version, 3);
  assert.equal(normalized.id, 'legacy-main');
  assert.equal(normalized.formatId, 'story');
  assert.equal(normalized.name, 'Carrossel painéis');
  assert.equal(normalized.projectName, 'Carrossel painéis');
  assert.equal(normalized.archivedAt, null);
  assert.deepEqual(
    JSON.parse(JSON.stringify(normalized.screens)),
    JSON.parse(JSON.stringify(v2.screens)),
  );

  const legacyDocument = createInitialDocument();
  legacyDocument.projectName = 'Projeto antigo';
  legacyDocument.background = background;
  legacyDocument.layers = [text, widget];
  const fromDocument = normalizeProject(legacyDocument);
  assert.equal(fromDocument.id, 'legacy-main');
  assert.equal(fromDocument.formatId, 'story');
  assert.equal(fromDocument.name, 'Projeto antigo');
  assert.deepEqual(
    JSON.parse(JSON.stringify(fromDocument.screens)),
    JSON.parse(JSON.stringify([
      { id: 'screen-1', name: 'Tela 1', background, layers: [text, widget] },
    ])),
  );

  // Saving and reopening through the v3 schema does not alter the artwork.
  const saved = montageProject(normalized);
  const reopened = normalizeProject(JSON.parse(JSON.stringify(saved)));
  assert.equal(sameProject(saved, reopened), true);
  assert.deepEqual(reopened, JSON.parse(JSON.stringify(saved)));

  // v2 is read-only compatibility: new writes must be v3.
  assert.equal(syncRequestSchema.safeParse({
    draft: { id: 'draft', baseRevision: 0, document: v2 }, items: [],
  }).success, false);
});

test('v3 writes accept name, normalize both name fields and reject invalid formats, empty screens or duplicate ids', () => {
  const base = fixtureProject('feed-3-4', 'Carrossel');
  const { projectName: _projectName, ...namedOnly } = base;
  const parsed = syncRequestSchema.parse({
    draft: { id: 'draft', baseRevision: 0, document: { ...namedOnly, name: 'Carrossel novo' } },
    items: [],
  });
  assert.equal(parsed.draft?.document.name, 'Carrossel novo');
  assert.equal(parsed.draft?.document.projectName, 'Carrossel novo');
  assert.equal(parsed.draft?.document.formatId, 'feed-3-4');
  assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(parsed.draft?.document))), parsed.draft?.document);

  const snapshot = snapshotSchema.parse({
    document: { ...namedOnly, name: 'Da conta' }, documentMutation: null, revision: 2, favorites: [], templates: [],
  });
  assert.equal(snapshot.document?.name, 'Da conta');
  assert.equal(snapshot.document?.projectName, 'Da conta');

  assert.equal(projectSchema.safeParse({ ...base, formatId: 'story-16-9' }).success, false);
  assert.equal(projectSchema.safeParse({ ...base, formatId: 'unknown' }).success, false);
  assert.equal(projectSchema.safeParse({ ...base, screens: [] }).success, false);
  assert.equal(projectSchema.safeParse({
    ...base,
    screens: [base.screens[0], { ...base.screens[0] }],
  }).success, false);
  assert.equal(projectSchema.safeParse({ ...base, name: undefined, projectName: undefined }).success, false);
  assert.equal(syncRequestSchema.safeParse({
    draft: { id: 'draft', baseRevision: 0, document: { ...base, formatId: 'story-16-9' } }, items: [],
  }).success, false);
});

test('conversion story -> 3:4 and 3:4 -> story preserves the original, regenerates ids and media references', () => {
  const story = fixtureProject('story', 'Carrossel painéis');
  const text = { ...createTextLayer('clean'), id: 'txt-a', x: 540, y: 960, fontSize: 78, width: 820, manualWidth: 640, scale: 1.2, rotation: 15 };
  const widget = { ...createWidgetLayer('taskList'), id: 'wdg-a', x: 270, y: 1440, scale: 1.1, rotation: -30 };
  const overflow = { ...createWidgetLayer('check'), id: 'wdg-overflow', x: 2000, y: 3000 };
  story.screens[0] = {
    id: 'screen-a',
    name: 'Tela principal',
    background: {
      type: 'image', color: '#09090B', gradient: 'linear-gradient(#000, #111)', mediaUrl: null, mediaName: null,
      localMediaId: 'media-original', imageSizing: 'fit', scale: 1.25, offsetX: 12, offsetY: -8,
      overlayOpacity: 0.4, overlayColor: '#112233',
    },
    layers: [text, widget, overflow],
  };
  story.screens.push({
    id: 'screen-b',
    name: 'Tela secundária',
    background: { ...createInitialDocument().background, type: 'solid' },
    layers: [{ ...text, id: 'txt-b', x: 135, y: 480 }],
  });

  const original = structuredClone(story);
  const idFactory = (() => {
    let count = 0;
    return (prefix: string) => `${prefix}_new${++count}`;
  })();
  const converted = convertProjectFormat(story, 'feed-3-4', {
    idFactory,
    localMediaIds: new Map([['media-original', 'media-copy']]),
    now: 12345,
  });

  // The source project is untouched.
  assert.deepEqual(story, original);

  assert.equal(converted.version, 3);
  assert.equal(converted.formatId, 'feed-3-4');
  assert.notEqual(converted.id, story.id);
  assert.match(converted.id, /^project_new\d+$/);
  assert.equal(converted.name, 'Carrossel painéis — 3:4');
  assert.equal(converted.projectName, converted.name);
  assert.equal(converted.createdAt, 12345);
  assert.equal(converted.updatedAt, 12345);
  assert.equal(converted.archivedAt, null);
  assert.equal(converted.screens.length, story.screens.length);

  const screenIds = converted.screens.map((screen) => screen.id);
  assert.equal(new Set(screenIds).size, screenIds.length);
  for (const screen of converted.screens) assert.ok(!story.screens.some((source) => source.id === screen.id));

  const [copyText, copyWidget, copyOverflow] = converted.screens[0].layers;
  const layerIds = converted.screens.flatMap((screen) => screen.layers.map((layer) => layer.id));
  assert.equal(new Set(layerIds).size, layerIds.length);
  assert.ok(layerIds.every((id) => !['txt-a', 'wdg-a', 'wdg-overflow', 'txt-b'].includes(id)));

  // y scales by the height ratio (1440 / 1920 = 0.75); x is unchanged because widths are equal.
  if (copyText.type !== 'text') throw new Error('Expected converted text layer');
  assert.equal(copyText.x, 540);
  assert.equal(copyText.y, 720);
  assert.equal(copyText.x / 1080, text.x / 1080);
  assert.equal(copyText.y / 1440, text.y / 1920);
  assert.equal(copyText.fontSize, text.fontSize);
  assert.equal(copyText.width, text.width);
  assert.equal(copyText.manualWidth, text.manualWidth);
  assert.equal(copyText.scale, text.scale);
  assert.equal(copyText.rotation, text.rotation);
  assert.equal(copyText.text, text.text);

  if (copyWidget.type !== 'widget') throw new Error('Expected converted widget layer');
  assert.equal(copyWidget.x, 270);
  assert.equal(copyWidget.y, 1080);
  assert.equal(copyWidget.scale, widget.scale);
  assert.equal(copyWidget.rotation, widget.rotation);
  assert.equal(copyWidget.widgetType, widget.widgetType);
  assert.deepEqual(copyWidget.taskList, widget.taskList);

  // Layer centers outside the new canvas are clamped inside it.
  assert.equal(copyOverflow.x, 1080);
  assert.equal(copyOverflow.y, 1440);

  const sourceBackground = story.screens[0].background;
  const copiedBackground = converted.screens[0].background;
  const { localMediaId: sourceMedia, ...sourceWithoutMedia } = sourceBackground;
  const { localMediaId: copiedMedia, ...copiedWithoutMedia } = copiedBackground;
  assert.equal(sourceMedia, 'media-original');
  assert.equal(copiedMedia, 'media-copy');
  assert.deepEqual(copiedWithoutMedia, sourceWithoutMedia);
  assert.equal(copiedBackground.overlayColor, sourceBackground.overlayColor);
  assert.equal(copiedBackground.overlayOpacity, sourceBackground.overlayOpacity);
  assert.equal(copiedBackground.offsetX, sourceBackground.offsetX);
  assert.equal(copiedBackground.offsetY, sourceBackground.offsetY);
  assert.equal(copiedBackground.scale, sourceBackground.scale);

  assert.equal(converted.screens[1].background.type, 'solid');
  assert.equal(converted.screens[1].layers[0].x, 135);
  assert.equal(converted.screens[1].layers[0].y, 360);

  // Converting back restores relative positions and regenerates ids again.
  const convertedSnapshot = structuredClone(converted);
  const backFactory = (() => {
    let count = 0;
    return (prefix: string) => `${prefix}_back${++count}`;
  })();
  const back = convertProjectFormat(converted, 'story', {
    idFactory: backFactory,
    name: 'Carrossel painéis',
    now: 23456,
  });
  assert.deepEqual(converted, convertedSnapshot);
  assert.equal(back.formatId, 'story');
  assert.equal(back.name, 'Carrossel painéis');
  assert.equal(back.projectName, 'Carrossel painéis');
  assert.notEqual(back.id, converted.id);
  assert.equal(back.screens[0].layers[0].y, 960);
  assert.equal(back.screens[0].layers[1].y, 1440);
  assert.equal(back.screens[0].layers[2].y, 1920);
  assert.ok(back.screens.every((screen) => !screenIds.includes(screen.id)));
  assert.ok(back.screens.flatMap((screen) => screen.layers.map((layer) => layer.id))
    .every((id) => !layerIds.includes(id)));
  // Without a mapping, the existing media reference is still preserved.
  assert.equal(back.screens[0].background.localMediaId, 'media-copy');

  // Embedded preset media is copied by URL.
  const preset = fixtureProject('story');
  preset.screens[0].background = {
    ...preset.screens[0].background,
    type: 'image',
    mediaUrl: BUILT_IN_TEMPLATES.find((template) => template.document.background.mediaUrl)!
      .document.background.mediaUrl,
    mediaName: BUILT_IN_TEMPLATES.find((template) => template.document.background.mediaUrl)!
      .document.background.mediaName,
  };
  const square = convertProjectFormat(preset, 'square', { now: 1 });
  assert.equal(square.screens[0].background.mediaUrl, preset.screens[0].background.mediaUrl);
  assert.equal(square.screens[0].background.mediaName, preset.screens[0].background.mediaName);

  // Screen-level conversion keeps the screen name and regenerates screen and layer ids.
  let screenCount = 0;
  const convertedScreen = convertScreen(
    story.screens[0], 'story', 'feed-4-5',
    { idFactory: (prefix) => `${prefix}_screen${++screenCount}` },
  );
  assert.equal(convertedScreen.name, 'Tela principal');
  assert.notEqual(convertedScreen.id, 'screen-a');
  assert.equal(convertedScreen.layers[0].y, 960 * 1350 / 1920);
});

test('templates remember their format, read old templates as story and convert when applied elsewhere', () => {
  const screen = {
    id: 'screen-1', name: 'Tela 1',
    background: { ...createInitialDocument().background, type: 'solid' as const },
    layers: [{ ...createTextLayer('solid'), id: 'txt-tpl', x: 540, y: 960 }],
  };
  const legacyTemplate = {
    id: 'tpl_old', name: 'Template antigo', subtitle: '1 camadas', createdAt: 10,
    document: { ...createInitialDocument(), projectName: 'Template antigo', background: screen.background, layers: screen.layers },
  };
  const parsedLegacy = templateSchema.parse(legacyTemplate);
  assert.equal(parsedLegacy.formatId, 'story');
  assert.equal(templateSchema.safeParse({ ...legacyTemplate, formatId: 'story-16-9' }).success, false);

  const saved = templateFromScreen(screen, 'feed-3-4', 'Meu template', { id: 'tpl_34', createdAt: 20 });
  assert.equal(saved.formatId, 'feed-3-4');
  assert.equal(saved.name, 'Meu template');
  assert.equal(saved.document.layers[0].id, 'txt-tpl');
  assert.equal(saved.document.layers[0].y, 960);

  const before = structuredClone(parsedLegacy.document);
  const applied = convertScreenContent(parsedLegacy.document, 'story', 'feed-3-4', {
    idFactory: (() => {
      let count = 0;
      return (prefix: string) => `${prefix}_applied${++count}`;
    })(),
  });
  assert.deepEqual(parsedLegacy.document, before);
  assert.equal(applied.layers[0].x, 540);
  assert.equal(applied.layers[0].y, 720);
  assert.notEqual(applied.layers[0].id, 'txt-tpl');
  if (applied.layers[0].type !== 'text') throw new Error('Expected converted template text layer');
  assert.equal(applied.layers[0].fontSize, screen.layers[0].fontSize);
});

test('workspace upgrade preserves legacy favorites and templates, defaulting old templates to story', () => {
  const legacyTemplate = {
    id: 'tpl_old', name: 'Template antigo', subtitle: '1 camadas', createdAt: 10,
    document: createInitialDocument(),
  };
  const favorite = { id: 'fav_old', layer: createWidgetLayer('clock') };
  const migrated = upgradeWorkspace({
    generation: 4,
    section: 'templates',
    revision: 2,
    document: { version: 2, projectName: 'Antigo', screens: projectFromDocument(createInitialDocument()).screens },
    favorites: [favorite],
    templates: [legacyTemplate as never],
    pending: [{ kind: 'template', id: 'tpl_old', value: legacyTemplate as never }],
  });
  assert.equal(migrated.activeProjectId, 'legacy-main');
  assert.equal(migrated.projects['legacy-main'].revision, 2);
  assert.equal(migrated.projects['legacy-main'].document.formatId, 'story');
  assert.equal(migrated.projects['legacy-main'].document.name, 'Antigo');
  assert.deepEqual(migrated.favorites, [favorite]);
  assert.equal(migrated.templates[0].formatId, 'story');
  const queued = migrated.pending[0];
  assert.equal(queued.kind, 'template');
  assert.equal(queued.value && 'formatId' in queued.value ? queued.value.formatId : undefined, 'story');
});

test('framing, center snapping and default insert positions follow the active format instead of 1920', () => {
  const source = { width: 600, height: 400 };
  const scenarios: [ProjectFormatId, number, number][] = [
    ['story', 1080, 1920],
    ['feed-3-4', 1080, 1440],
    ['feed-4-5', 1080, 1350],
    ['square', 1080, 1080],
  ];
  for (const [formatId, width, height] of scenarios) {
    const fit = getBackgroundGeometry(photo, source, formatId).rect;
    assert.equal(fit.width, 600);
    assert.equal(fit.height, 400);
    assert.equal(fit.left, (width - 600) / 2);
    assert.equal(fit.top, (height - 400) / 2);

    const base = getBackgroundGeometry({ ...photo, imageSizing: undefined }, source, formatId);
    const cover = getBackgroundGeometry({ ...photo, imageSizing: undefined, scale: base.coverScale }, source, formatId).rect;
    near(cover.width / cover.height, source.width / source.height);
    assert.ok(cover.width >= width - 0.000001);
    assert.ok(cover.height >= height - 0.000001);
    near(Math.max(width / cover.width, height / cover.height), 1);

    const config = { ...photo, imageSizing: undefined, scale: 2, offsetX: 15, offsetY: -20 };
    const geometry = getBackgroundGeometry(config, source, formatId);
    const aligned = (edge: Parameters<typeof alignBackground>[1]) =>
      getBackgroundGeometry({ ...config, ...alignBackground(geometry.rect, edge, formatId) }, source, formatId).rect;
    near(aligned('left').left, 0);
    near(aligned('right').left + aligned('right').width, width);
    near(aligned('top').top, 0);
    near(aligned('bottom').top + aligned('bottom').height, height);
    assert.equal(aligned('left').top, geometry.rect.top);
    assert.equal(aligned('top').left, geometry.rect.left);
    near(aligned('center').left + aligned('center').width / 2, width / 2);
    near(aligned('center').top + aligned('center').height / 2, height / 2);
    const limits = getFramingLimits(config, geometry, formatId);
    const leftOffset = alignBackground(geometry.rect, 'left', formatId).offsetX;
    assert.ok(leftOffset !== undefined && limits.horizontal >= Math.abs(leftOffset));
  }

  // Center snapping uses 540/720 for 3:4 and 540/540 for square.
  assert.deepEqual(snapLayerPosition(546, 726, undefined, [], 'feed-3-4'), {
    x: 540, y: 720, guideX: 540, guideY: 720,
  });
  assert.deepEqual(snapLayerPosition(546, 536, undefined, [], 'square'), {
    x: 540, y: 540, guideX: 540, guideY: 540,
  });
  assert.deepEqual(snapLayerPosition(700, 952, undefined, [], 'feed-3-4'), {
    x: 700, y: 952, guideX: null, guideY: null,
  });
  assert.deepEqual(snapLayerPosition(700, 960, undefined, [], 'square'), {
    x: 700, y: 960, guideX: null, guideY: null,
  });

  // New text and widgets are placed relative to the active canvas height.
  assert.equal(createTextLayer('clean', 0, 'story').y, 860);
  assert.equal(createTextLayer('clean', 0, 'feed-3-4').y, 645);
  assert.equal(createTextLayer('clean', 0, 'square').y, 484);
  for (const formatId of PROJECT_FORMAT_IDS) {
    const format = getFormat(formatId);
    const textLayer = createTextLayer('clean', 1, formatId);
    assert.equal(textLayer.x, format.width / 2);
    assert.ok(textLayer.y >= 0 && textLayer.y <= format.height);
    const widgetLayer = createWidgetLayer('clock', formatId);
    assert.equal(widgetLayer.x, format.width / 2);
    assert.ok(widgetLayer.y >= 0 && widgetLayer.y <= format.height);
    assert.equal(getMaxLayerWidth(formatId), format.width * 2);
  }
  assert.equal(createWidgetLayer('clock', 'feed-3-4').y, 390);
  assert.equal(createWidgetLayer('clock', 'square').y, 293);

  const taskList = createWidgetLayer('taskList', 'feed-3-4');
  assert.equal(getLayerLayoutWidth(taskList, 'feed-3-4').maxWidth, 1080);
  const clock = createWidgetLayer('clock', 'feed-3-4');
  assert.equal(getLayerLayoutWidth({ ...clock, manualWidth: 99999 }, 'feed-3-4').width, getMaxLayerWidth('feed-3-4'));
});
