import type { TextStylePreset, WidgetType } from '../types';

export const STUDIO_DRAG_MIME = 'application/x-daily-studio-item';

export type StudioDragItem =
  | { kind: 'text'; preset: TextStylePreset; label: string }
  | { kind: 'widget'; widgetType: WidgetType; label: string }
  | { kind: 'favorite'; favoriteId: string; label: string };

export function writeStudioDragItem(dataTransfer: DataTransfer, item: StudioDragItem) {
  const serialized = JSON.stringify(item);
  dataTransfer.setData(STUDIO_DRAG_MIME, serialized);
  dataTransfer.setData('text/plain', item.label);
  dataTransfer.effectAllowed = 'copy';
}

export function readStudioDragItem(dataTransfer: DataTransfer): StudioDragItem | null {
  const raw = dataTransfer.getData(STUDIO_DRAG_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StudioDragItem;
    if (parsed && typeof parsed === 'object' && 'kind' in parsed) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function hasStudioDragItem(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes(STUDIO_DRAG_MIME);
}
