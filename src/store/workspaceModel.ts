import { z } from 'zod';
import { createId, FOCUS_SCENE_PHOTOS } from '../data/presets.ts';
import { PROJECT_FORMAT_IDS, type ProjectFormatId } from '../formats.ts';
import type {
  DesignDocument, DesignProject, SavedTemplate, ScreenContent, StoryScreen,
} from '../types.ts';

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
    videoMuted: z.boolean().optional(),
    videoTrimStart: z.number().finite().min(0).optional(),
    videoTrimEnd: z.number().finite().positive().optional(),
  })
    .refine((background) => !background.localMediaId || (background.mediaUrl === null && background.mediaName === null))
    .refine(
      (background) => background.videoTrimEnd === undefined
        || background.videoTrimEnd > (background.videoTrimStart ?? 0),
      { message: 'Invalid video trim bounds' },
    ),
  layers: z.array(layer),
});

export const documentSchema = contentSchema.extend({ projectName: z.string() });

const screenSchema = contentSchema.extend({ id, name: z.string().trim().min(1) });

const screensSchema = z.array(screenSchema).min(1)
  .refine((screens) => new Set(screens.map((screen) => screen.id)).size === screens.length);

const formatIdSchema = z.enum(PROJECT_FORMAT_IDS);
const revision = z.number().int().nonnegative();

export const projectSchema = z.object({
  version: z.literal(3),
  id,
  name: z.string().optional(),
  projectName: z.string().optional(),
  formatId: formatIdSchema,
  screens: screensSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
  archivedAt: z.number().nullable(),
}).refine((project) => project.name !== undefined || project.projectName !== undefined, {
  message: 'Project name is required',
  path: ['name'],
}).transform((project): DesignProject => {
  // The legacy field wins when both are present so in-place mutations and old
  // clients stay coherent; the normalized project always exposes both equal.
  const projectName = project.projectName ?? project.name!;
  return {
    version: 3,
    id: project.id,
    name: projectName,
    projectName,
    formatId: project.formatId,
    screens: project.screens,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    archivedAt: project.archivedAt,
  };
});

const legacyProjectSchema = z.object({
  version: z.literal(2),
  projectName: z.string(),
  screens: screensSchema,
}).transform((project): DesignProject => ({
  version: 3,
  id: 'legacy-main',
  name: project.projectName,
  projectName: project.projectName,
  formatId: 'story',
  screens: project.screens,
  createdAt: 0,
  updatedAt: 0,
  archivedAt: null,
}));

export function projectFromDocument(document: DesignDocument): DesignProject {
  const { projectName, background, layers } = document;
  return {
    version: 3,
    id: 'legacy-main',
    name: projectName,
    projectName,
    formatId: 'story',
    screens: [{ id: 'screen-1', name: 'Tela 1', background, layers }],
    createdAt: 0,
    updatedAt: 0,
    archivedAt: null,
  };
}

export const readableProjectSchema = z.union([
  projectSchema,
  legacyProjectSchema,
  documentSchema.strict().transform(projectFromDocument),
]);

export function normalizeProject(value: unknown): DesignProject {
  return readableProjectSchema.parse(value);
}

export const templateSchema = z.object({
  id, name: z.string(), subtitle: z.string(), createdAt: z.number(),
  formatId: formatIdSchema.default('story'),
  document: documentSchema,
});
export function templateFromScreen(
  screen: StoryScreen,
  formatId: ProjectFormatId,
  name: string,
  options: { id?: string; createdAt?: number } = {},
): SavedTemplate {
  const document = montageDocument({ ...montageContent(screen), projectName: screen.name });
  return templateSchema.parse({
    id: options.id ?? createId('tpl'),
    name: name.trim() || screen.name,
    subtitle: `${document.layers.length} camadas`,
    formatId,
    document,
    createdAt: options.createdAt ?? Date.now(),
  });
}

export const favoriteSchema = z.object({ id, layer });

export const itemChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('favorite'), id, value: favoriteSchema.nullable() }),
  z.object({ kind: z.literal('template'), id, value: templateSchema.nullable() }),
]).refine((change) => !change.value || change.id === change.value.id);

export const projectSummarySchema = z.object({
  id,
  name: z.string(),
  formatId: formatIdSchema,
  screenCount: z.number().int().nonnegative(),
  revision,
  updatedAt: z.number(),
  archivedAt: z.number().nullable(),
  mutationId: id.nullable(),
});

export const projectDraftSchema = z.object({
  projectId: id,
  mutationId: id,
  baseRevision: revision,
  document: projectSchema,
}).refine((draft) => draft.document.id === draft.projectId, {
  message: 'Project id mismatch',
  path: ['projectId'],
});

export const projectDeletionSchema = z.object({
  projectId: id,
  mutationId: id,
  baseRevision: revision,
});

const legacyDraftSchema = z.object({
  id,
  baseRevision: revision,
  document: projectSchema,
});

export const projectWriteResultSchema = z.object({
  projectId: id,
  status: z.enum(['saved', 'conflict', 'deleted']),
  revision,
  mutationId: id.nullable(),
  document: projectSchema.nullable().optional(),
});

export const syncRequestSchema = z.object({
  projectId: id.optional(),
  drafts: z.array(projectDraftSchema).max(25).optional(),
  deletions: z.array(projectDeletionSchema).max(25).optional(),
  // Pre-Spec 2 clients send one draft for the legacy project. It is mapped to
  // legacy-main so it can never silently overwrite a migrated project.
  draft: legacyDraftSchema.optional(),
  items: z.array(itemChangeSchema).max(25).default([]),
}).superRefine((request, context) => {
  const ids = [
    ...(request.drafts ?? []).map((draft) => draft.projectId),
    ...(request.deletions ?? []).map((deletion) => deletion.projectId),
  ];
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: 'custom', message: 'Duplicate project in sync request', path: ['drafts'] });
  }
  if (request.draft && ((request.drafts?.length ?? 0) > 0 || (request.deletions?.length ?? 0) > 0)) {
    context.addIssue({ code: 'custom', message: 'Legacy draft cannot be mixed with projects', path: ['draft'] });
  }
});

export const snapshotSchema = z.object({
  projects: z.array(projectSummarySchema).default([]),
  document: readableProjectSchema.nullable(),
  projectId: id.nullable().optional(),
  revision,
  documentMutation: id.nullable(),
  favorites: z.array(favoriteSchema),
  templates: z.array(templateSchema),
  results: z.array(projectWriteResultSchema).optional(),
});

export type ItemChange = z.infer<typeof itemChangeSchema>;
export type ProjectSummary = z.infer<typeof projectSummarySchema>;
export type ProjectDraftPayload = z.infer<typeof projectDraftSchema>;
export type ProjectDeletionPayload = z.infer<typeof projectDeletionSchema>;
export type ProjectWriteResult = z.infer<typeof projectWriteResultSchema>;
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

export function montageProject(project: DesignProject): DesignProject {
  return projectSchema.parse({
    ...project,
    screens: project.screens.map((screen) => ({ ...screen, ...montageContent(screen) })),
  });
}

export function montageTemplate(template: SavedTemplate): SavedTemplate {
  return templateSchema.parse({ ...template, document: montageDocument(template.document) });
}
