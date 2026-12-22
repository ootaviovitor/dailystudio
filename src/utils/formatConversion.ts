import { formatProjectName, getFormat, type ProjectFormatId } from '../formats.ts';
import type { BackgroundConfig, DesignProject, Layer, ScreenContent, StoryScreen } from '../types.ts';

export type IdFactory = (prefix: string) => string;

export interface ConvertScreenOptions {
  idFactory?: IdFactory;
  localMediaIds?: ReadonlyMap<string, string>;
}

export interface ConvertProjectOptions extends ConvertScreenOptions {
  projectId?: string;
  name?: string;
  now?: number;
}

function defaultIdFactory(prefix: string): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
  return `${prefix}_${random}`;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function convertBackground(
  background: BackgroundConfig,
  localMediaIds?: ReadonlyMap<string, string>,
): BackgroundConfig {
  const copy = structuredClone(background);
  if (copy.localMediaId && localMediaIds?.has(copy.localMediaId)) {
    copy.localMediaId = localMediaIds.get(copy.localMediaId);
  }
  return copy;
}

function convertLayer(
  layer: Layer,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  idFactory: IdFactory,
): Layer {
  const copy = structuredClone(layer);
  copy.id = idFactory(copy.type === 'text' ? 'txt' : 'wdg');
  copy.x = clamp(copy.x * (targetWidth / sourceWidth), 0, targetWidth);
  copy.y = clamp(copy.y * (targetHeight / sourceHeight), 0, targetHeight);
  return copy;
}

export function convertScreenContent(
  content: ScreenContent,
  sourceFormatId: ProjectFormatId,
  targetFormatId: ProjectFormatId,
  options: ConvertScreenOptions = {},
): ScreenContent {
  const source = getFormat(sourceFormatId);
  const target = getFormat(targetFormatId);
  const idFactory = options.idFactory ?? defaultIdFactory;
  return {
    background: convertBackground(content.background, options.localMediaIds),
    layers: content.layers.map((layer) => convertLayer(
      layer, source.width, source.height, target.width, target.height, idFactory,
    )),
  };
}

export function convertScreen(
  screen: StoryScreen,
  sourceFormatId: ProjectFormatId,
  targetFormatId: ProjectFormatId,
  options: ConvertScreenOptions = {},
): StoryScreen {
  const idFactory = options.idFactory ?? defaultIdFactory;
  return {
    ...convertScreenContent(screen, sourceFormatId, targetFormatId, options),
    id: idFactory('screen'),
    name: screen.name,
  };
}

export function convertProjectFormat(
  project: DesignProject,
  targetFormatId: ProjectFormatId,
  options: ConvertProjectOptions = {},
): DesignProject {
  const idFactory = options.idFactory ?? defaultIdFactory;
  const now = options.now ?? Date.now();
  const projectName = options.name ?? formatProjectName(project.projectName, targetFormatId);
  return {
    version: 3,
    id: options.projectId ?? idFactory('project'),
    name: projectName,
    projectName,
    formatId: targetFormatId,
    screens: project.screens.map((screen) => convertScreen(
      screen, project.formatId, targetFormatId, { ...options, idFactory },
    )),
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
  };
}
