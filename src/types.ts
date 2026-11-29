export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;

export type SidebarTab = 'media' | 'text' | 'widgets' | 'templates';

export type ZoomMode = 'fit' | 0.5 | 0.75 | 1;

export type FontFamilyName =
  | 'Inter'
  | 'Montserrat'
  | 'Playfair Display'
  | 'Caveat'
  | 'Space Mono'
  | 'Bebas Neue';

export type TextStylePreset = 'clean' | 'solid' | 'glass' | 'neon';

export type TextAlignment = 'left' | 'center' | 'right';

export type WidgetType = 'clock' | 'question' | 'poll' | 'mention';

export type WidgetTheme = 'light' | 'dark' | 'frosted' | 'gradient';

export type ClockVisual = 'minimal' | 'glass' | 'retro';

export interface BackgroundConfig {
  type: 'solid' | 'gradient' | 'image' | 'video';
  color: string;
  gradient: string;
  mediaUrl: string | null;
  mediaName: string | null;
  scale: number; // 1 to 2.5
  offsetX: number; // -50 to 50 (percent)
  offsetY: number; // -50 to 50 (percent)
  overlayOpacity: number; // 0 to 0.85
  overlayColor: string;
}

export interface BaseLayer {
  id: string;
  name: string;
  x: number; // Logical center X on 1080px canvas
  y: number; // Logical center Y on 1920px canvas
  rotation: number; // degrees
  opacity: number; // 0.1 to 1
  visible: boolean;
  locked: boolean;
}

export interface TextLayer extends BaseLayer {
  type: 'text';
  text: string;
  fontFamily: FontFamilyName;
  fontSize: number;
  fontWeight: 400 | 600 | 700;
  width: number;
  textAlign: TextAlignment;
  color: string;
  backgroundColor: string;
  stylePreset: TextStylePreset;
  lineHeight: number;
}

export interface ClockWidgetData {
  mode: 'auto' | 'manual';
  manualTime: string;
  visual: ClockVisual;
  showDate: boolean;
}

export interface QuestionWidgetData {
  prompt: string;
  placeholder: string;
}

export interface PollWidgetData {
  question: string;
  optionA: string;
  optionB: string;
}

export interface MentionWidgetData {
  kind: 'mention' | 'location';
  label: string;
}

export type WidgetData =
  | { widgetType: 'clock'; data: ClockWidgetData }
  | { widgetType: 'question'; data: QuestionWidgetData }
  | { widgetType: 'poll'; data: PollWidgetData }
  | { widgetType: 'mention'; data: MentionWidgetData };

export interface WidgetLayer extends BaseLayer {
  type: 'widget';
  widgetType: WidgetType;
  scale: number; // 0.5 to 2.2
  theme: WidgetTheme;
  clock?: ClockWidgetData;
  question?: QuestionWidgetData;
  poll?: PollWidgetData;
  mention?: MentionWidgetData;
}

export type Layer = TextLayer | WidgetLayer;

export interface DesignDocument {
  projectName: string;
  background: BackgroundConfig;
  layers: Layer[];
}

export interface SavedTemplate {
  id: string;
  name: string;
  subtitle: string;
  builtIn?: boolean;
  document: DesignDocument;
  createdAt: number;
}

export interface ExportProgressState {
  active: boolean;
  mode: 'png' | 'video';
  progress: number; // 0 - 100
  statusText: string;
  formatLabel: string;
  error: string | null;
}
