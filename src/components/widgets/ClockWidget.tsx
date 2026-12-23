import React, { useEffect, useState } from 'react';
import { ClockWidgetData, WidgetTheme } from '../../types';
import { MIN_RETRO_CLOCK_WIDTH } from '../../utils/layerGeometry';

interface ClockWidgetProps {
  data: ClockWidgetData;
  theme: WidgetTheme;
  manualWidth?: number;
  isEditing: boolean;
  onChange: (patch: Partial<ClockWidgetData>) => void;
  onFinishEdit: () => void;
}

function getFormattedNow(): { time: string; date: string } {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const dateStr = now.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  return {
    time: `${hours}:${minutes}`,
    date: dateStr.replace('.', '').toUpperCase(),
  };
}

export const ClockWidget: React.FC<ClockWidgetProps> = ({
  data,
  theme,
  manualWidth,
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const [live, setLive] = useState(getFormattedNow);
  const hasManualWidth = manualWidth !== undefined;
  const clockWidth = hasManualWidth ? { width: manualWidth, minWidth: 'min-content' } : undefined;

  useEffect(() => {
    if (data.mode !== 'auto') return;
    setLive(getFormattedNow());
    const interval = window.setInterval(() => {
      setLive(getFormattedNow());
    }, 15000);
    return () => window.clearInterval(interval);
  }, [data.mode]);

  const displayTime = data.mode === 'auto' ? live.time : data.manualTime || '00:00';
  const [hh, mm] = displayTime.includes(':')
    ? displayTime.split(':')
    : [displayTime.slice(0, 2) || '00', displayTime.slice(2, 4) || '00'];

  const handleInlineEdit = (value: string) => {
    onChange({ mode: 'manual', manualTime: value });
  };

  const timeInput = (color: string) => isEditing && (
    <input
      autoFocus
      type="text"
      value={data.mode === 'auto' ? displayTime : data.manualTime}
      maxLength={5}
      aria-label="Editar horário no canvas"
      onPointerDown={(event) => event.stopPropagation()}
      onChange={(event) => handleInlineEdit(event.target.value)}
      onBlur={onFinishEdit}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === 'Escape') onFinishEdit();
      }}
      className="absolute inset-0 h-full w-full rounded-lg bg-black/20 text-center outline-none select-text"
      style={{ font: 'inherit', letterSpacing: 'inherit', color }}
    />
  );

  if (data.visual === 'minimal') {
    const textColor = theme === 'dark' ? '#09090B' : '#FFFFFF';
    const subColor = theme === 'dark' ? 'rgba(9,9,11,0.68)' : 'rgba(255,255,255,0.78)';
    return (
      <div
        className="flex flex-col items-center select-none whitespace-nowrap px-8 py-4"
        data-clock-min-padding={12}
        style={{ ...clockWidth, paddingInline: hasManualWidth ? 12 : undefined }}
      >
        <div
          className="relative"
          data-clock-content
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: '136px',
            fontWeight: 700,
            lineHeight: 1,
            letterSpacing: '-0.03em',
            color: textColor,
            fontVariantNumeric: 'tabular-nums',
            textShadow:
              theme === 'dark'
                ? '0 4px 18px rgba(255,255,255,0.22)'
                : '0 8px 36px rgba(0,0,0,0.45)',
          }}
        >
          <span className={isEditing ? 'invisible' : undefined}>{displayTime}</span>
          {timeInput(textColor)}
        </div>
        {data.showDate && (
          <div
            className="mt-3 tracking-[0.22em]"
            data-clock-content
            style={{
              fontFamily: '"Space Mono", monospace',
              fontSize: '26px',
              color: subColor,
              textShadow:
                theme === 'dark' ? 'none' : '0 2px 12px rgba(0,0,0,0.45)',
            }}
          >
            {live.date}
          </div>
        )}
      </div>
    );
  }

  if (data.visual === 'glass') {
    const surfaceStyle: React.CSSProperties =
      theme === 'light'
        ? {
            backgroundColor: 'rgba(244, 244, 245, 0.88)',
            border: '2px solid rgba(255, 255, 255, 0.9)',
            color: '#09090B',
          }
        : theme === 'dark'
          ? {
              backgroundColor: 'rgba(12, 12, 14, 0.84)',
              border: '2px solid rgba(255, 255, 255, 0.14)',
              color: '#F4F4F5',
            }
          : theme === 'gradient'
            ? {
                background: 'linear-gradient(135deg, rgba(63,63,70,0.75) 0%, rgba(24,24,27,0.88) 100%)',
                border: '2px solid rgba(255, 255, 255, 0.2)',
                color: '#FFFFFF',
              }
            : {
                backgroundColor: 'rgba(24, 24, 27, 0.42)',
                border: '2px solid rgba(255, 255, 255, 0.24)',
                color: '#FFFFFF',
                backdropFilter: 'blur(24px)',
                WebkitBackdropFilter: 'blur(24px)',
              };

    return (
      <div
        className="flex flex-col items-center justify-center whitespace-nowrap rounded-[42px] px-14 py-8 shadow-[0_24px_60px_rgba(0,0,0,0.35)]"
        data-clock-min-padding={14}
        data-frosted-surface={theme === 'frosted' ? 'true' : undefined}
        data-frosted-kind={theme === 'frosted' ? 'rect' : undefined}
        data-frosted-blur={theme === 'frosted' ? '24' : undefined}
        data-frosted-radius={theme === 'frosted' ? '42' : undefined}
        data-frosted-fill={theme === 'frosted' ? 'rgba(24, 24, 27, 0.42)' : undefined}
        style={{
          ...surfaceStyle,
          ...clockWidth,
          paddingInline: hasManualWidth ? 14 : undefined,
        }}
      >
        <div
          className="relative"
          data-clock-content
          style={{
            fontFamily: '"Inter", sans-serif',
            fontSize: '104px',
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span className={isEditing ? 'invisible' : undefined}>{displayTime}</span>
          {timeInput('inherit')}
        </div>
        {data.showDate && (
          <div
            className="mt-2 tracking-[0.2em] opacity-75"
            data-clock-content
            style={{
              fontFamily: '"Space Mono", monospace',
              fontSize: '23px',
            }}
          >
            {live.date}
          </div>
        )}
      </div>
    );
  }

  // Digital retrô (split-flap / desk clock aesthetic inspired by user's focus photos)
  const isLightRetro = theme === 'light';
  const cardBg = isLightRetro
    ? '#F4F4F5'
    : theme === 'gradient'
      ? 'linear-gradient(180deg, #27272A 0%, #141417 100%)'
      : '#141417';
  const digitColor = isLightRetro ? '#09090B' : '#F4F4F5';
  const bezelBg = isLightRetro
    ? 'rgba(228, 228, 231, 0.92)'
    : theme === 'frosted'
      ? 'rgba(18, 18, 21, 0.62)'
      : '#09090B';
  const bezelBorder = isLightRetro
    ? 'rgba(9, 9, 11, 0.14)'
    : 'rgba(255, 255, 255, 0.14)';

  return (
    <div
      className="flex flex-col items-center whitespace-nowrap rounded-[36px] p-5 shadow-[0_28px_70px_rgba(0,0,0,0.48)]"
      data-frosted-surface={theme === 'frosted' ? 'true' : undefined}
      data-frosted-kind={theme === 'frosted' ? 'rect' : undefined}
      data-frosted-blur={theme === 'frosted' ? '20' : undefined}
      data-frosted-radius={theme === 'frosted' ? '36' : undefined}
      data-frosted-fill={theme === 'frosted' ? 'rgba(18, 18, 21, 0.62)' : undefined}
      style={{
        backgroundColor: bezelBg,
        border: `2px solid ${bezelBorder}`,
        backdropFilter: theme === 'frosted' ? 'blur(20px)' : undefined,
        WebkitBackdropFilter: theme === 'frosted' ? 'blur(20px)' : undefined,
        width: manualWidth,
        minWidth: MIN_RETRO_CLOCK_WIDTH,
        paddingInline: hasManualWidth ? 'clamp(12px, (100% - 388px) / 2, 20px)' : undefined,
      }}
    >
      <div
        className="relative flex items-center gap-4"
        style={{
          width: hasManualWidth ? '100%' : undefined,
          gap: hasManualWidth ? 'clamp(8px, 3%, 16px)' : undefined,
          fontFamily: '"Space Mono", monospace',
          fontSize: '96px',
          fontWeight: 700,
          lineHeight: 1,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {[hh.padStart(2, '0'), mm.padStart(2, '0')].map((pair, idx) => (
          <React.Fragment key={idx}>
            <div
              className="relative flex h-[156px] w-[176px] items-center justify-center rounded-[22px] overflow-hidden"
              style={{
                background: cardBg,
                border: isLightRetro
                  ? '2px solid rgba(9,9,11,0.1)'
                  : '2px solid rgba(255,255,255,0.08)',
                flex: hasManualWidth ? '1 1 0' : undefined,
              }}
            >
              <span className={isEditing ? 'invisible' : undefined} style={{ color: digitColor }}>
                {pair}
              </span>
              {/* Split-flap hinge divider */}
              <div
                className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2"
                style={{
                  backgroundColor: isLightRetro
                    ? 'rgba(0,0,0,0.12)'
                    : 'rgba(0,0,0,0.65)',
                }}
              />
            </div>
            {idx === 0 && (
              <div className={`flex shrink-0 flex-col gap-4 ${isEditing ? 'invisible' : ''}`}>
                <span
                  className="h-3.5 w-3.5 rounded-full"
                  style={{ backgroundColor: digitColor, opacity: 0.7 }}
                />
                <span
                  className="h-3.5 w-3.5 rounded-full"
                  style={{ backgroundColor: digitColor, opacity: 0.7 }}
                />
              </div>
            )}
          </React.Fragment>
        ))}
        {timeInput(digitColor)}
      </div>

      {data.showDate && (
        <div
          className="mt-4 tracking-[0.24em]"
          style={{
            fontFamily: '"Space Mono", monospace',
            fontSize: '21px',
            color: isLightRetro ? 'rgba(9,9,11,0.65)' : 'rgba(244,244,245,0.68)',
          }}
        >
          {live.date}
        </div>
      )}
    </div>
  );
};
