import { z } from 'zod';
import { FOCUS_SCENE_PHOTOS } from '../data/presets.ts';
import type { DesignDocument, SavedTemplate, ScreenContent, StoryProject } from '../types.ts';

const id = z.string().regex(/^[\w-]{1,128}$/);
const baseLayer = z.object({
  id, name: z.string(), x: z.number(), y: z.number(), rotation: z.number(), opacity: z.number(),
  visible: z.boolean(), locked: z.boolean(), manualWidth: z.number().optional(),
});
const layer = z.discriminatedUnion('type', [
  baseLayer.extend({
    type: z.literal('text'), text: z.string(),
    fontFamily: z.enum(['Inter', 'Montserrat', 'Playfair Display', 'Caveat', 'Space Mono', 'Bebas Neue']),
    fontSize: z.number(), scale: z.number().optional(), fontWeight: z.union([z.literal(400), z.literal(600), z.literal(700)]),
    width: z.number(), textAlign: z.enum(['left', 'center', 'right']), color: z.string(),
    backgroundColor: z.string(), backgroundEnabled: z.boolean().optional(),
    backgroundOpacity: z.number().min(0).max(1).optional(), backgroundRadius: z.number().min(0).max(64).optional(),
    glowColor: z.string().optional(),
    stylePreset: z.enum(['clean', 'solid', 'glass', 'neon', 'lineHighlight']), lineHeight: z.number(),
  }),
  baseLayer.extend({
    type: z.literal('widget'), widgetType: z.enum(['clock', 'check', 'mention', 'taskList', 'focusDays']), scale: z.number(),
    theme: z.enum(['light', 'dark', 'frosted', 'gradient']),
    clock: z.object({ mode: z.enum(['auto', 'manual']), manualTime: z.string(), visual: z.enum(['minimal', 'glass', 'retro']), showDate: z.boolean() }).optional(),
    check: z.object({ text: z.string() }).optional(),
    mention: z.object({ kind: z.enum(['mention', 'location']), label: z.string() }).optional(),
    taskList: z.object({
      title: z.string(),
      items: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean() })),
      showPercentage: z.boolean(),
      backgroundMode: z.enum(['none', 'card', 'custom']),
      customBackgroundColor: z.string(),
    }).optional(),
    focusDays: z.object({
      title: z.string(),
      currentDay: z.number().int().min(0),
      totalDays: z.number().int().min(1),
      visual: z.enum(['counter', 'grid']),
    }).optional(),
  }),
]);

const builtInMedia = new Set(FOCUS_SCENE_PHOTOS.map(({ url }) => url));
export function isBuiltInMedia(url: string | null): boolean {
  return url !== null && builtInMedia.has(url);
}

const contentSchema = z.object({
  background: z.object({
    type: z.enum(['solid', 'gradient', 'image', 'video']),
    color: z.string(),
    gradient: z.string().refine((value) => !/url\s*\(/i.test(value)),
    mediaUrl: z.string().refine(isBuiltInMedia).nullable(),
    mediaName: z.string().nullable(),
    localMediaId: id.optional(),
    imageSizing: z.literal('fit').optional(),
    scale: z.number(), offsetX: z.number(), offsetY: z.number(),
    overlayOpacity: z.number(), overlayColor: z.string(),
  }).refine((background) => !background.localMediaId || (background.mediaUrl === null && background.mediaName === null)),
  layers: z.array(layer),
});

export const documentSchema = contentSchema.extend({ projectName: z.string() });

export const projectSchema = z.object({
  version: z.literal(2),
  projectName: z.string(),
  screens: z.array(contentSchema.extend({ id, name: z.string().trim().min(1) })).min(1)
    .refine((screens) => new Set(screens.map((screen) => screen.id)).size === screens.length),
});

export function projectFromDocument(document: DesignDocument): StoryProject {
  const { projectName, background, layers } = document;
  return { version: 2, projectName, screens: [{ id: 'screen-1', name: 'Tela 1', background, layers }] };
}

const readableProjectSchema = z.union([
  projectSchema,
  documentSchema.strict().transform(projectFromDocument),
]);

export const templateSchema = z.object({
  id, name: z.string(), subtitle: z.string(), createdAt: z.number(), document: documentSchema,
});
export const favoriteSchema = z.object({ id, layer });

export const itemChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('favorite'), id, value: favoriteSchema.nullable() }),
  z.object({ kind: z.literal('template'), id, value: templateSchema.nullable() }),
]).refine((change) => !change.value || change.id === change.value.id);

const revision = z.number().int().nonnegative();
export const syncRequestSchema = z.object({
  draft: z.object({ id, baseRevision: revision, document: projectSchema }).optional(),
  items: z.array(itemChangeSchema).max(25),
});

export const snapshotSchema = z.object({
  document: readableProjectSchema.nullable(),
  revision,
  documentMutation: id.nullable(),
  favorites: z.array(favoriteSchema),
  templates: z.array(templateSchema),
});

export type ItemChange = z.infer<typeof itemChangeSchema>;
export type EditorSnapshot = z.infer<typeof snapshotSchema>;
export type SyncRequest = z.infer<typeof syncRequestSchema>;

export function montageContent(document: ScreenContent): ScreenContent {
  const { background } = document;
  const preset = background.type === 'image' && !background.localMediaId && isBuiltInMedia(background.mediaUrl);
  return contentSchema.parse({
    ...document,
    background: {
      ...background,
      mediaUrl: preset ? background.mediaUrl : null,
      mediaName: preset ? background.mediaName : null,
    },
  });
}

export function montageDocument(document: DesignDocument): DesignDocument {
  return { ...montageContent(document), projectName: document.projectName };
}

export function montageProject(project: StoryProject): StoryProject {
  return projectSchema.parse({
    ...project,
    screens: project.screens.map((screen) => ({ ...screen, ...montageContent(screen) })),
  });
}

export function montageTemplate(template: SavedTemplate): SavedTemplate {
  return templateSchema.parse({ ...template, document: montageDocument(template.document) });
}
