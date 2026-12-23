import React from 'react';
import { Check, Target } from 'lucide-react';
import { FocusDaysWidgetData, WidgetTheme } from '../../types';
import {
  getFocusGridLayout,
  normalizeFocusDays,
  toggleFocusDayCell,
} from '../../utils/focusDays';
import { InlineText } from '../InlineText';

interface FocusDaysWidgetProps {
  data: FocusDaysWidgetData;
  theme: WidgetTheme;
  isEditing: boolean;
  onChange: (patch: Partial<FocusDaysWidgetData>) => void;
  onFinishEdit: () => void;
}

export const FocusDaysWidget: React.FC<FocusDaysWidgetProps> = ({
  data,
  theme,
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const s = themes[theme];
  const { currentDay, totalDays } = normalizeFocusDays(data.currentDay, data.totalDays);
  const progressPercent = Math.round((currentDay / totalDays) * 100);

  if (data.visual === 'grid') {
    const layout = getFocusGridLayout(totalDays);
    const gridWidth = layout.columns * layout.cellSize + (layout.columns - 1) * layout.gap;

    return (
      <div
        className="flex select-none flex-col rounded-[32px] px-9 py-8"
        data-frosted-surface={theme === 'frosted' ? 'true' : undefined}
        data-frosted-kind={theme === 'frosted' ? 'rect' : undefined}
        data-frosted-blur={theme === 'frosted' ? '26' : undefined}
        data-frosted-radius={theme === 'frosted' ? '32' : undefined}
        data-frosted-fill={theme === 'frosted' ? 'rgba(24,24,27,0.56)' : undefined}
        style={{
          ...s.card,
          minWidth: Math.max(360, gridWidth + 72),
        }}
      >
        <div
          className="mb-6 flex items-center justify-between gap-6"
          style={{ width: Math.max(288, gridWidth) }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <Target size={32} strokeWidth={2.2} color={s.accentColor} className="shrink-0" />
            <InlineText
              text={data.title}
              fallback="Dias de Foco"
              isEditing={isEditing}
              onChange={(title) => onChange({ title })}
              onFinishEdit={onFinishEdit}
              style={{
                flexGrow: 1,
                fontFamily: '"Montserrat", sans-serif',
                fontSize: '32px',
                fontWeight: 700,
                lineHeight: 1.25,
                color: s.titleColor,
              }}
            />
          </div>

          <span
            className="shrink-0"
            style={{
              fontFamily: '"Space Mono", monospace',
              fontSize: '24px',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              color: s.mutedColor,
            }}
          >
            {currentDay}/{totalDays}
          </span>
        </div>

        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${layout.columns}, ${layout.cellSize}px)`,
            gap: `${layout.gap}px`,
          }}
        >
          {Array.from({ length: totalDays }, (_, index) => {
            const checked = index < currentDay;
            return (
              <button
                key={index}
                type="button"
                aria-label={`Dia ${index + 1} de ${totalDays}`}
                aria-pressed={checked}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() =>
                  onChange({
                    currentDay: toggleFocusDayCell(currentDay, totalDays, index),
                  })
                }
                className="flex items-center justify-center p-0 transition-transform active:scale-95 cursor-pointer"
                style={{
                  width: layout.cellSize,
                  height: layout.cellSize,
                  borderRadius: layout.radius,
                  backgroundColor: checked ? s.checkedBg : s.uncheckedBg,
                  border: checked ? `2px solid ${s.checkedBg}` : s.uncheckedBorder,
                  color: s.checkedIconColor,
                }}
              >
                {checked && (
                  <Check size={layout.iconSize} strokeWidth={3} color={s.checkedIconColor} />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Counter variation ("dia 4/21")
  return (
    <div
      className="flex select-none flex-col rounded-[32px] px-10 py-8"
      data-frosted-surface={theme === 'frosted' ? 'true' : undefined}
      data-frosted-kind={theme === 'frosted' ? 'rect' : undefined}
      data-frosted-blur={theme === 'frosted' ? '26' : undefined}
      data-frosted-radius={theme === 'frosted' ? '32' : undefined}
      data-frosted-fill={theme === 'frosted' ? 'rgba(24,24,27,0.56)' : undefined}
      style={{
        ...s.card,
        minWidth: 380,
      }}
    >
      <div className="flex items-center gap-3.5">
        <Target size={32} strokeWidth={2.2} color={s.accentColor} className="shrink-0" />
        <InlineText
          text={data.title}
          fallback="Dias de Foco"
          isEditing={isEditing}
          onChange={(title) => onChange({ title })}
          onFinishEdit={onFinishEdit}
          style={{
            flexGrow: 1,
            fontFamily: '"Montserrat", sans-serif',
            fontSize: '32px',
            fontWeight: 700,
            lineHeight: 1.25,
            color: s.titleColor,
          }}
        />
      </div>

      <div
        className="mt-5 flex items-baseline gap-3 whitespace-nowrap"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        <span
          style={{
            fontFamily: '"Inter", sans-serif',
            fontSize: '36px',
            fontWeight: 600,
            lineHeight: 1,
            color: s.mutedColor,
          }}
        >
          dia
        </span>
        <span
          style={{
            fontFamily: '"Space Mono", monospace',
            fontSize: '76px',
            fontWeight: 700,
            lineHeight: 1,
            letterSpacing: '-0.03em',
            color: s.numberColor,
          }}
        >
          {currentDay}
        </span>
        <span
          style={{
            fontFamily: '"Space Mono", monospace',
            fontSize: '42px',
            fontWeight: 700,
            lineHeight: 1,
            color: s.mutedColor,
          }}
        >
          /{totalDays}
        </span>
      </div>

      <div
        className="mt-5 h-2.5 w-full overflow-hidden rounded-full"
        style={{ backgroundColor: s.trackColor }}
      >
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${progressPercent}%`,
            backgroundColor: s.accentColor,
          }}
        />
      </div>
    </div>
  );
};

const themes: Record<
  WidgetTheme,
  {
    card: React.CSSProperties;
    titleColor: string;
    numberColor: string;
    mutedColor: string;
    accentColor: string;
    trackColor: string;
    checkedBg: string;
    checkedIconColor: string;
    uncheckedBg: string;
    uncheckedBorder: string;
  }
> = {
  light: {
    card: {
      backgroundColor: '#FFFFFF',
      boxShadow: '0 24px 60px rgba(0,0,0,0.26)',
    },
    titleColor: '#09090B',
    numberColor: '#09090B',
    mutedColor: '#52525B',
    accentColor: '#16A34A',
    trackColor: '#E4E4E7',
    checkedBg: '#16A34A',
    checkedIconColor: '#FFFFFF',
    uncheckedBg: '#F4F4F5',
    uncheckedBorder: '2px solid #D4D4D8',
  },
  dark: {
    card: {
      backgroundColor: '#141417',
      border: '2px solid rgba(255,255,255,0.12)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.46)',
    },
    titleColor: '#F4F4F5',
    numberColor: '#FFFFFF',
    mutedColor: '#A1A1AA',
    accentColor: '#22C55E',
    trackColor: '#27272A',
    checkedBg: '#22C55E',
    checkedIconColor: '#09090B',
    uncheckedBg: '#1D1D21',
    uncheckedBorder: '2px solid rgba(255,255,255,0.14)',
  },
  frosted: {
    card: {
      backgroundColor: 'rgba(24,24,27,0.56)',
      border: '2px solid rgba(255,255,255,0.24)',
      backdropFilter: 'blur(26px)',
      WebkitBackdropFilter: 'blur(26px)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.36)',
    },
    titleColor: '#FFFFFF',
    numberColor: '#FFFFFF',
    mutedColor: 'rgba(255,255,255,0.74)',
    accentColor: '#4ADE80',
    trackColor: 'rgba(255,255,255,0.16)',
    checkedBg: '#4ADE80',
    checkedIconColor: '#09090B',
    uncheckedBg: 'rgba(255,255,255,0.08)',
    uncheckedBorder: '2px solid rgba(255,255,255,0.24)',
  },
  gradient: {
    card: {
      background: 'linear-gradient(135deg, #27272A 0%, #52525B 55%, #18181B 100%)',
      border: '2px solid rgba(255,255,255,0.16)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.42)',
    },
    titleColor: '#FFFFFF',
    numberColor: '#FFFFFF',
    mutedColor: 'rgba(255,255,255,0.78)',
    accentColor: '#FFFFFF',
    trackColor: 'rgba(255,255,255,0.2)',
    checkedBg: '#FFFFFF',
    checkedIconColor: '#18181B',
    uncheckedBg: 'rgba(255,255,255,0.09)',
    uncheckedBorder: '2px solid rgba(255,255,255,0.26)',
  },
};
