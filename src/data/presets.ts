import { getFormat, type ProjectFormatId } from '../formats.ts';
import type {
  DesignDocument,
  FontFamilyName,
  SavedTemplate,
  TextLayer,
  TextStylePreset,
  WidgetLayer,
  WidgetType,
} from '../types.ts';

const STORY_HEIGHT = getFormat('story').height;

export type TextFontWeight = TextLayer['fontWeight'];

export const FONT_FAMILIES: { name: FontFamilyName; label: string; category: string }[] = [
  { name: 'Inter', label: 'Inter', category: 'Moderna' },
  { name: 'Montserrat', label: 'Montserrat', category: 'Geométrica' },
  { name: 'Playfair Display', label: 'Playfair Display', category: 'Editorial' },
  { name: 'Caveat', label: 'Caveat', category: 'Manuscrita' },
  { name: 'Space Mono', label: 'Space Mono', category: 'Monoespaçada' },
  { name: 'Bebas Neue', label: 'Bebas Neue', category: 'Impacto' },
];

export const FONT_SUPPORTED_WEIGHTS: Record<FontFamilyName, readonly TextFontWeight[]> = {
  Inter: [400, 600, 700],
  Montserrat: [400, 600, 700],
  'Playfair Display': [400, 600, 700],
  Caveat: [400, 600, 700],
  'Space Mono': [400, 700],
  'Bebas Neue': [400],
};

/** Returns `weight` if bundled for `fontFamily`, or the closest supported weight. */
export function resolveSupportedFontWeight(
  fontFamily: FontFamilyName,
  weight: TextFontWeight,
): TextFontWeight {
  const supported = FONT_SUPPORTED_WEIGHTS[fontFamily];
  if (supported.includes(weight)) return weight;
  return supported.reduce((best, candidate) =>
    Math.abs(candidate - weight) < Math.abs(best - weight) ? candidate : best,
  );
}

export const SOLID_COLORS: { name: string; value: string }[] = [
  { name: 'Preto Puro', value: '#09090B' },
  { name: 'Carvão', value: '#141417' },
  { name: 'Grafite Escuro', value: '#222226' },
  { name: 'Ardósia', value: '#3F3F46' },
  { name: 'Cinza Médio', value: '#71717A' },
  { name: 'Prata Fosco', value: '#A1A1AA' },
  { name: 'Pedra Clara', value: '#D4D4D8' },
  { name: 'Branco Estúdio', value: '#F4F4F5' },
  { name: 'Areia Neutra', value: '#E7E5E4' },
  { name: 'Marinho Noturno', value: '#111827' },
];

export const GRADIENT_PRESETS: { id: string; name: string; value: string }[] = [
  {
    id: 'obsidiana',
    name: 'Obsidiana',
    value: 'linear-gradient(160deg, #09090B 0%, #1C1C21 50%, #0B0B0E 100%)',
  },
  {
    id: 'titanio',
    name: 'Titânio Escovado',
    value: 'linear-gradient(145deg, #18181B 0%, #3F3F46 48%, #141417 100%)',
  },
  {
    id: 'nevoa',
    name: 'Névoa de Estúdio',
    value: 'linear-gradient(180deg, #27272A 0%, #141417 58%, #09090B 100%)',
  },
  {
    id: 'crepusculo',
    name: 'Crepúsculo Urbano',
    value: 'linear-gradient(165deg, #151821 0%, #2B303C 48%, #101116 100%)',
  },
  {
    id: 'concreto',
    name: 'Concreto Minimal',
    value: 'linear-gradient(160deg, #D4D4D8 0%, #9CA3AF 52%, #3F3F46 100%)',
  },
  {
    id: 'papel-frio',
    name: 'Papel Frio',
    value: 'linear-gradient(180deg, #F4F4F5 0%, #E4E4E7 52%, #C7C7CC 100%)',
  },
  {
    id: 'grafite-quente',
    name: 'Grafite Quente',
    value: 'linear-gradient(155deg, #1C1917 0%, #332E2B 48%, #0C0A09 100%)',
  },
  {
    id: 'luz-monitor',
    name: 'Luz de Mesa',
    value: 'radial-gradient(circle at 50% 18%, #3F3F46 0%, #18181B 48%, #09090B 100%)',
  },
];

export const FOCUS_SCENE_PHOTOS: { id: string; name: string; url: string }[] = [
  {
    id: 'scene-city-desk',
    name: 'Home Office Crepúsculo',
    url: '/assets/aistudio/image_4e913f16.png',
  },
  {
    id: 'scene-night-study',
    name: 'Estudo Noturno',
    url: '/assets/aistudio/image_f730e899.png',
  },
  {
    id: 'scene-minimal-desk',
    name: 'Mesa Minimalista',
    url: '/assets/aistudio/image_e2fe8f82.png',
  },
];

export const TEXT_COLOR_SWATCHES = [
  '#FFFFFF',
  '#E4E4E7',
  '#A1A1AA',
  '#52525B',
  '#18181B',
  '#09090B',
  '#FDE68A',
  '#E2E8F0',
];

export const TEXT_STYLE_PRESETS: {
  id: TextStylePreset;
  name: string;
  description: string;
  defaults: Partial<TextLayer>;
}[] = [
  {
    id: 'clean',
    name: 'Limpo com sombra',
    description: 'Tipografia pura com sombra suave',
    defaults: {
      text: 'Foco no essencial.',
      fontFamily: 'Montserrat',
      fontSize: 78,
      fontWeight: 700,
      color: '#FFFFFF',
      backgroundColor: '#18181B',
      stylePreset: 'clean',
      textAlign: 'center',
      width: 820,
      lineHeight: 1.15,
    },
  },
  {
    id: 'solid',
    name: 'Caixa sólida arredondada',
    description: 'Bloco contrastante estilo Story',
    defaults: {
      text: 'ROTINA DE ESTUDOS',
      fontFamily: 'Inter',
      fontSize: 54,
      fontWeight: 700,
      color: '#09090B',
      backgroundColor: '#F4F4F5',
      stylePreset: 'solid',
      textAlign: 'center',
      width: 720,
      lineHeight: 1.25,
    },
  },
  {
    id: 'glass',
    name: 'Vidro fosco translúcido',
    description: 'Fundo embaçado com borda sutil',
    defaults: {
      text: 'Sessão de foco profundo — 90 min sem notificações',
      fontFamily: 'Inter',
      fontSize: 44,
      fontWeight: 600,
      color: '#F4F4F5',
      backgroundColor: '#18181B',
      stylePreset: 'glass',
      textAlign: 'center',
      width: 780,
      lineHeight: 1.35,
    },
  },
  {
    id: 'neon',
    name: 'Destaque / Neon',
    description: 'Alto impacto com brilho luminoso',
    defaults: {
      text: 'MODO FOCO ATIVO',
      fontFamily: 'Bebas Neue',
      fontSize: 108,
      fontWeight: 400,
      color: '#FFFFFF',
      backgroundColor: '#D4D4D8',
      stylePreset: 'neon',
      textAlign: 'center',
      width: 820,
      lineHeight: 1.05,
    },
  },
  {
    id: 'lineHighlight',
    name: 'Destaque por linha',
    description: 'Fundo individual em cada linha',
    defaults: {
      text: 'Destaque individual\nem cada linha',
      fontFamily: 'Inter',
      fontSize: 50,
      fontWeight: 700,
      color: '#09090B',
      backgroundColor: '#FFFFFF',
      backgroundOpacity: 1,
      backgroundRadius: 0,
      stylePreset: 'lineHighlight',
      textAlign: 'center',
      width: 780,
      lineHeight: 1.5,
    },
  },
];

export function createId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createTextLayer(
  preset: TextStylePreset = 'clean',
  offsetIndex = 0,
  formatId: ProjectFormatId = 'story',
): TextLayer {
  const presetDef = TEXT_STYLE_PRESETS.find((p) => p.id === preset) ?? TEXT_STYLE_PRESETS[0];
  const d = presetDef.defaults;
  const format = getFormat(formatId);
  return {
    id: createId('txt'),
    type: 'text',
    name: presetDef.name,
    x: format.width / 2,
    y: Math.round((860 + offsetIndex * 45) * format.height / STORY_HEIGHT),
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: d.text ?? 'Seu texto aqui',
    fontFamily: d.fontFamily ?? 'Montserrat',
    fontSize: d.fontSize ?? 64,
    fontWeight: d.fontWeight ?? 700,
    width: d.width ?? 760,
    textAlign: d.textAlign ?? 'center',
    color: d.color ?? '#FFFFFF',
    backgroundColor: preset === 'neon' ? '#18181B' : d.backgroundColor ?? '#F4F4F5',
    ...(d.backgroundOpacity !== undefined ? { backgroundOpacity: d.backgroundOpacity } : {}),
    ...(d.backgroundRadius !== undefined ? { backgroundRadius: d.backgroundRadius } : {}),
    glowColor: preset === 'neon' ? d.backgroundColor : undefined,
    stylePreset: preset,
    lineHeight: d.lineHeight ?? 1.2,
  };
}

export function createWidgetLayer(
  widgetType: WidgetType,
  formatId: ProjectFormatId = 'story',
): WidgetLayer {
  const format = getFormat(formatId);
  const yAt = (storyY: number) => Math.round(storyY * format.height / STORY_HEIGHT);
  const base = {
    id: createId('wdg'),
    type: 'widget' as const,
    x: format.width / 2,
    y: yAt(960),
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    scale: 1,
  };

  switch (widgetType) {
    case 'clock':
      return {
        ...base,
        name: 'Relógio',
        widgetType: 'clock',
        y: yAt(520),
        theme: 'frosted',
        clock: {
          mode: 'auto',
          manualTime: '06:26',
          visual: 'retro',
          showDate: true,
        },
      };
    case 'check':
      return {
        ...base,
        name: 'Check de Treino',
        widgetType: 'check',
        y: yAt(1060),
        theme: 'dark',
        check: {
          text: 'Treino concluído!',
        },
      };
    case 'mention':
      return {
        ...base,
        name: 'Menção / Localização',
        widgetType: 'mention',
        y: yAt(1460),
        theme: 'frosted',
        mention: {
          kind: 'location',
          label: 'HOME OFFICE · SÃO PAULO',
        },
      };
    case 'taskList':
      return {
        ...base,
        name: 'Lista de Tarefas',
        widgetType: 'taskList',
        y: yAt(1060),
        theme: 'frosted',
        taskList: {
          title: 'Tarefas do Dia',
          items: [
            { id: createId('item'), text: 'Estudar por 90 min', done: false },
            { id: createId('item'), text: 'Revisar anotações', done: true },
            { id: createId('item'), text: 'Ler 20 páginas', done: false },
            { id: createId('item'), text: 'Sem redes sociais', done: false },
          ],
          showPercentage: true,
          backgroundMode: 'card',
          customBackgroundColor: '#FFFFFF',
        },
      };
    case 'focusDays':
      return {
        ...base,
        name: 'Dias de Foco',
        widgetType: 'focusDays',
        y: yAt(1020),
        theme: 'frosted',
        focusDays: {
          title: 'Foco no Projeto',
          currentDay: 4,
          totalDays: 21,
          visual: 'counter',
        },
      };
  }
}

export function createInitialDocument(): DesignDocument {
  return {
    projectName: 'Sem título',
    background: {
      type: 'gradient',
      color: '#09090B',
      gradient: GRADIENT_PRESETS[0].value,
      mediaUrl: null,
      mediaName: null,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      overlayOpacity: 0.15,
      overlayColor: '#000000',
    },
    layers: [],
  };
}

export const BUILT_IN_TEMPLATES: SavedTemplate[] = [
  {
    id: 'tpl_caixinha',
    name: 'Rotina Diária',
    subtitle: 'Checklist de hábitos e foco',
    builtIn: true,
    formatId: 'story',
    createdAt: 1,
    document: {
      projectName: 'Rotina Diária',
      background: {
        type: 'gradient',
        color: '#09090B',
        gradient: GRADIENT_PRESETS[3].value,
        mediaUrl: null,
        mediaName: null,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        overlayOpacity: 0.1,
        overlayColor: '#000000',
      },
      layers: [
        {
          id: 'tpl_c_tag',
          type: 'widget',
          name: 'Menção',
          widgetType: 'mention',
          x: 540,
          y: 430,
          rotation: 0,
          opacity: 0.92,
          visible: true,
          locked: false,
          scale: 0.95,
          theme: 'frosted',
          mention: {
            kind: 'mention',
            label: '@seu.perfil',
          },
        },
        {
          id: 'tpl_c_title',
          type: 'text',
          name: 'Chamada',
          x: 540,
          y: 660,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: 'Pausa pro café.\nO que você quer saber?',
          fontFamily: 'Montserrat',
          fontSize: 64,
          fontWeight: 700,
          width: 840,
          textAlign: 'center',
          color: '#FFFFFF',
          backgroundColor: '#18181B',
          stylePreset: 'clean',
          lineHeight: 1.18,
        },
        {
          id: 'tpl_c_check',
          type: 'widget',
          name: 'Check de Treino',
          widgetType: 'check',
          x: 540,
          y: 1120,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          scale: 1.05,
          theme: 'dark',
          check: {
            text: 'Treino concluído!',
          },
        },
      ],
    },
  },
  {
    id: 'tpl_dica',
    name: 'Foco do Dia',
    subtitle: 'Dica rápida com check de produtividade',
    builtIn: true,
    formatId: 'story',
    createdAt: 2,
    document: {
      projectName: 'Foco do Dia',
      background: {
        type: 'gradient',
        color: '#E4E4E7',
        gradient: GRADIENT_PRESETS[5].value,
        mediaUrl: null,
        mediaName: null,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        overlayOpacity: 0,
        overlayColor: '#000000',
      },
      layers: [
        {
          id: 'tpl_d_kicker',
          type: 'text',
          name: 'Etiqueta',
          x: 540,
          y: 440,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: 'DICA DE PRODUTIVIDADE',
          fontFamily: 'Space Mono',
          fontSize: 28,
          fontWeight: 700,
          width: 560,
          textAlign: 'center',
          color: '#F4F4F5',
          backgroundColor: '#18181B',
          stylePreset: 'solid',
          lineHeight: 1.2,
        },
        {
          id: 'tpl_d_title',
          type: 'text',
          name: 'Título Editorial',
          x: 540,
          y: 720,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: 'Deixe o celular em outro cômodo nos primeiros 45 minutos.',
          fontFamily: 'Playfair Display',
          fontSize: 70,
          fontWeight: 700,
          width: 860,
          textAlign: 'center',
          color: '#09090B',
          backgroundColor: '#FFFFFF',
          stylePreset: 'clean',
          lineHeight: 1.18,
        },
        {
          id: 'tpl_d_check',
          type: 'widget',
          name: 'Check de Treino',
          widgetType: 'check',
          x: 540,
          y: 1220,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          scale: 1,
          theme: 'dark',
          check: {
            text: 'Sessão de foco completada!',
          },
        },
      ],
    },
  },
  {
    id: 'tpl_bastidores',
    name: 'Bastidores com Relógio',
    subtitle: 'Foto de foco + relógio retrô',
    builtIn: true,
    formatId: 'story',
    createdAt: 3,
    document: {
      projectName: 'Bastidores com Relógio',
      background: {
        type: 'image',
        color: '#09090B',
        gradient: GRADIENT_PRESETS[0].value,
        mediaUrl: FOCUS_SCENE_PHOTOS[1].url,
        mediaName: FOCUS_SCENE_PHOTOS[1].name,
        scale: 1.05,
        offsetX: 0,
        offsetY: 0,
        overlayOpacity: 0.42,
        overlayColor: '#000000',
      },
      layers: [
        {
          id: 'tpl_b_clock',
          type: 'widget',
          name: 'Relógio Retrô',
          widgetType: 'clock',
          x: 540,
          y: 520,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          scale: 1.1,
          theme: 'dark',
          clock: {
            mode: 'auto',
            manualTime: '06:26',
            visual: 'retro',
            showDate: true,
          },
        },
        {
          id: 'tpl_b_title',
          type: 'text',
          name: 'Nota de Bastidores',
          x: 540,
          y: 1260,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: 'Silêncio, luminária ligada e meta clara para hoje.',
          fontFamily: 'Inter',
          fontSize: 48,
          fontWeight: 600,
          width: 820,
          textAlign: 'center',
          color: '#F4F4F5',
          backgroundColor: '#111113',
          stylePreset: 'glass',
          lineHeight: 1.32,
        },
        {
          id: 'tpl_b_loc',
          type: 'widget',
          name: 'Localização',
          widgetType: 'mention',
          x: 540,
          y: 1470,
          rotation: 0,
          opacity: 0.95,
          visible: true,
          locked: false,
          scale: 0.95,
          theme: 'frosted',
          mention: {
            kind: 'location',
            label: 'MESA DE ESTUDOS',
          },
        },
      ],
    },
  },
];
