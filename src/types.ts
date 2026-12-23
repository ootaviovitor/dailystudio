import { PROJECT_FORMATS, type ProjectFormatId } from './formats.ts';

export type { ProjectFormatId } from './formats.ts';

// Legacy aliases for the story format during the transition. New code must read
// the active project format via getFormat(formatId).
export const CANVAS_WIDTH = PROJECT_FORMATS.story.width;
export const CANVAS_HEIGHT = PROJECT_FORMATS.story.height;

export type SidebarTab = 'media' | 'text' | 'widgets' | 'templates' | 'favorites';

export type ZoomMode = 'fit' | 0.5 | 0.75 | 1;

export interface AccountProfile {
  email?: string;
  image?: string | null;
}

export type FontFamilyName =
  | 'Inter'
  | 'Montserrat'
  | 'Playfair Display'
  | 'Caveat'
  | 'Space Mono'
  | 'Bebas Neue';

export type TextStylePreset = 'clean' | 'solid' | 'glass' | 'neon' | 'lineHighlight';

export type TextAlignment = 'left' | 'center' | 'right';

export type WidgetType = 'clock' | 'check' | 'mention' | 'taskList' | 'focusDays';

export type WidgetTheme = 'light' | 'dark' | 'frosted' | 'gradient';

export type ClockVisual = 'minimal' | 'glass' | 'retro';

export type FocusDaysVisual = 'counter' | 'grid';

export interface BackgroundConfig {
  type: 'solid' | 'gradient' | 'image' | 'video';
  color: string;
  gradient: string;
  mediaUrl: string | null;
  mediaName: string | null;
  localMediaId?: string;
  imageSizing?: 'fit'; // Fit large uploads inside the canvas. Defaults to cover.
  scale: number; // Zoom relative to the initial media size
  offsetX: number; // Percentage of canvas width
  offsetY: number; // Percentage of canvas height
  overlayOpacity: number; // 0 to 0.85
  overlayColor: string;
  videoMuted?: boolean;
  videoTrimStart?: number;
  videoTrimEnd?: number;
}

export interface BaseLayer {
  id: string;
  name: string;
  x: number; // Logical center X in canvas coordinates
  y: number; // Logical center Y in canvas coordinates
  rotation: number; // degrees
  opacity: number; // 0.1 to 1
  visible: boolean;
  locked: boolean;
  manualWidth?: number; // Width before scaling, in canvas pixels
}

export interface TextLayer extends BaseLayer {
  type: 'text';
  text: string;
  fontFamily: FontFamilyName;
  fontSize: number;
  scale?: number;
  fontWeight: 400 | 600 | 700;
  width: number;
  textAlign: TextAlignment;
  color: string;
  backgroundColor: string;
  backgroundEnabled?: boolean;
  backgroundOpacity?: number;
  backgroundRadius?: number;
  glowColor?: string;
  stylePreset: TextStylePreset;
  lineHeight: number;
}

export interface ClockWidgetData {
  mode: 'auto' | 'manual';
  manualTime: string;
  visual: ClockVisual;
  showDate: boolean;
}

export interface CheckWidgetData {
  text: string;
}

export interface MentionWidgetData {
  kind: 'mention' | 'location';
  label: string;
}

export interface TaskItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskListWidgetData {
  title: string;
  items: TaskItem[];
  showPercentage: boolean;
  backgroundMode: 'none' | 'card' | 'custom';
  customBackgroundColor: string;
}

export interface FocusDaysWidgetData {
  title: string;
  currentDay: number;
  totalDays: number;
  visual: FocusDaysVisual;
}

export type WidgetData =
  | { widgetType: 'clock'; data: ClockWidgetData }
  | { widgetType: 'check'; data: CheckWidgetData }
  | { widgetType: 'mention'; data: MentionWidgetData }
  | { widgetType: 'taskList'; data: TaskListWidgetData }
  | { widgetType: 'focusDays'; data: FocusDaysWidgetData };

export interface WidgetLayer extends BaseLayer {
  type: 'widget';
  widgetType: WidgetType;
  scale: number; // 0.5 to 2.2
  theme: WidgetTheme;
  clock?: ClockWidgetData;
  check?: CheckWidgetData;
  mention?: MentionWidgetData;
  taskList?: TaskListWidgetData;
  focusDays?: FocusDaysWidgetData;
}

export type Layer = TextLayer | WidgetLayer;

export interface LayerWidth {
  id: string;
  width: number;
  minWidth?: number;
}

export interface ScreenContent {
  background: BackgroundConfig;
  layers: Layer[];
}

export interface DesignDocument extends ScreenContent {
  projectName: string;
}

export interface StoryScreen extends ScreenContent {
  id: string;
  name: string;
}

export interface DesignProject {
  version: 3;
  id: string;
  name: string;
  // Kept as the internal name during the transition; every read, write and
  // merge keeps name and projectName equal so the legacy field never diverges.
  projectName: string;
  formatId: ProjectFormatId;
  screens: StoryScreen[];
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
}

/** Legacy v2 project shape, accepted on read and normalized to version 3. */
export interface StoryProject {
  version: 2;
  projectName: string;
  screens: StoryScreen[];
}

export interface SavedTemplate {
  id: string;
  name: string;
  subtitle: string;
  builtIn?: boolean;
  formatId: ProjectFormatId;
  document: DesignDocument;
  createdAt: number;
}

export interface FavoriteLayer {
  id: string;
  layer: Layer;
}

export interface ExportProgressState {
  active: boolean;
  mode: 'png' | 'video' | 'batch';
  progress: number; // 0 - 100
  statusText: string;
  formatLabel: string;
  error: string | null;
  batchProgress?: {
    current: number;
    total: number;
    screenName: string;
  } | null;
}
