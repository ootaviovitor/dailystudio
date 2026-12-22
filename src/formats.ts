export const PROJECT_FORMAT_IDS = ['story', 'feed-3-4', 'feed-4-5', 'square'] as const;

export type ProjectFormatId = (typeof PROJECT_FORMAT_IDS)[number];

export interface ProjectFormat {
  id: ProjectFormatId;
  label: string;
  usage: string;
  width: number;
  height: number;
  aspectLabel: string;
}

export const PROJECT_FORMATS: Record<ProjectFormatId, ProjectFormat> = {
  story: {
    id: 'story',
    label: 'Story / Status',
    usage: 'Instagram e WhatsApp',
    width: 1080,
    height: 1920,
    aspectLabel: '9:16',
  },
  'feed-3-4': {
    id: 'feed-3-4',
    label: 'Feed 3:4',
    usage: 'Carrossel e post vertical',
    width: 1080,
    height: 1440,
    aspectLabel: '3:4',
  },
  'feed-4-5': {
    id: 'feed-4-5',
    label: 'Feed 4:5',
    usage: 'Post vertical',
    width: 1080,
    height: 1350,
    aspectLabel: '4:5',
  },
  square: {
    id: 'square',
    label: 'Quadrado 1:1',
    usage: 'Post quadrado',
    width: 1080,
    height: 1080,
    aspectLabel: '1:1',
  },
};

export const PROJECT_FORMAT_LIST: readonly ProjectFormat[] = PROJECT_FORMAT_IDS.map((id) => PROJECT_FORMATS[id]);

export function isProjectFormatId(value: unknown): value is ProjectFormatId {
  return typeof value === 'string' && (PROJECT_FORMAT_IDS as readonly string[]).includes(value);
}

export function getFormat(formatId: ProjectFormatId): ProjectFormat {
  return PROJECT_FORMATS[formatId];
}

export function formatProjectName(projectName: string, formatId: ProjectFormatId): string {
  const base = projectName.trim() || 'Sem título';
  return `${base} — ${getFormat(formatId).aspectLabel}`;
}

export function getFormatDimensionsLabel(formatId: ProjectFormatId): string {
  const { width, height } = getFormat(formatId);
  return `${width}×${height}`;
}
