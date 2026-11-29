import React, { useEffect, useState } from 'react';
import { ClockWidgetData, WidgetTheme } from '../../types';

interface ClockWidgetProps {
  data: ClockWidgetData;
  theme: WidgetTheme;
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
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const [live, setLive] = useState(getFormattedNow);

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

  if (data.visual === 'minimal') {
    const textColor = theme === 'dark' ? '#09090B' : '#FFFFFF';
    const subColor = theme === 'dark' ? 'rgba(9,9,11,0.68)' : 'rgba(255,255,255,0.78)';
    return (
      <div className="flex flex-col items-center select-none px-8 py-4">
        {isEditing ? (
          <input
            autoFocus
            type="text"
            value={displayTime}
            maxLength={5}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => handleInlineEdit(e.target.value)}
            onBlur={onFinishEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') onFinishEdit();
            }}
            className="w-[440px] bg-black/30 text-center outline-none rounded-2xl border border-white/40"
            style={{
              fontFamily: '"Montserrat", sans-serif',
              fontSize: '132px',
              fontWeight: 700,
              lineHeight: 1,
              letterSpacing: '-0.03em',
              color: textColor,
              fontVariantNumeric: 'tabular-nums',
            }}
          />
        ) : (
          <div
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
            {displayTime}
          </div>
        )}
        {data.showDate && (
          <div
            className="mt-3 tracking-[0.22em]"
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
        className="flex flex-col items-center justify-center rounded-[42px] px-14 py-8 shadow-[0_24px_60px_rgba(0,0,0,0.35)]"
        style={surfaceStyle}
      >
        {isEditing ? (
          <input
            autoFocus
            type="text"
            value={displayTime}
            maxLength={5}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => handleInlineEdit(e.target.value)}
            onBlur={onFinishEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') onFinishEdit();
            }}
            className="w-[360px] bg-transparent text-center outline-none border-b-2 border-current"
            style={{
              fontFamily: '"Inter", sans-serif',
              fontSize: '104px',
              fontWeight: 700,
              lineHeight: 1.02,
              fontVariantNumeric: 'tabular-nums',
            }}
          />
        ) : (
          <div
            style={{
              fontFamily: '"Inter", sans-serif',
              fontSize: '104px',
              fontWeight: 700,
              lineHeight: 1.02,
              letterSpacing: '-0.02em',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {displayTime}
          </div>
        )}
        {data.showDate && (
          <div
            className="mt-2 tracking-[0.2em] opacity-75"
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
      className="flex flex-col items-center rounded-[36px] p-5 shadow-[0_28px_70px_rgba(0,0,0,0.48)]"
      style={{
        backgroundColor: bezelBg,
        border: `2px solid ${bezelBorder}`,
        backdropFilter: theme === 'frosted' ? 'blur(20px)' : undefined,
        WebkitBackdropFilter: theme === 'frosted' ? 'blur(20px)' : undefined,
      }}
    >
      {isEditing ? (
        <div className="px-6 py-4">
          <input
            autoFocus
            type="text"
            value={displayTime}
            maxLength={5}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => handleInlineEdit(e.target.value)}
            onBlur={onFinishEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') onFinishEdit();
            }}
            className="w-[340px] bg-transparent text-center outline-none border-b-2 border-white/40"
            style={{
              fontFamily: '"Space Mono", monospace',
              fontSize: '94px',
              fontWeight: 700,
              color: digitColor,
              fontVariantNumeric: 'tabular-nums',
            }}
          />
        </div>
      ) : (
        <div className="flex items-center gap-4">
          {[hh.padStart(2, '0'), mm.padStart(2, '0')].map((pair, idx) => (
            <React.Fragment key={idx}>
              <div
                className="relative flex h-[156px] w-[176px] items-center justify-center rounded-[22px] overflow-hidden"
                style={{
                  background: cardBg,
                  border: isLightRetro
                    ? '2px solid rgba(9,9,11,0.1)'
                    : '2px solid rgba(255,255,255,0.08)',
                }}
              >
                <span
                  style={{
                    fontFamily: '"Space Mono", monospace',
                    fontSize: '96px',
                    fontWeight: 700,
                    lineHeight: 1,
                    color: digitColor,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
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
                <div className="flex flex-col gap-4">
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
        </div>
      )}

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
