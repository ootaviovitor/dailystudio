import React from 'react';
import { PollWidgetData, WidgetTheme } from '../../types';

interface PollWidgetProps {
  data: PollWidgetData;
  theme: WidgetTheme;
  isEditing: boolean;
  onChange: (patch: Partial<PollWidgetData>) => void;
  onFinishEdit: () => void;
}

export const PollWidget: React.FC<PollWidgetProps> = ({
  data,
  theme,
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const styles: Record<
    WidgetTheme,
    {
      card: React.CSSProperties;
      headerBg: string;
      headerColor: string;
      optionBg: string;
      optionBorder: string;
      optionColor: string;
      badgeBg: string;
      badgeColor: string;
    }
  > = {
    light: {
      card: {
        backgroundColor: '#FFFFFF',
        boxShadow: '0 24px 60px rgba(0,0,0,0.26)',
      },
      headerBg: '#18181B',
      headerColor: '#FFFFFF',
      optionBg: '#F4F4F5',
      optionBorder: 'rgba(9,9,11,0.08)',
      optionColor: '#09090B',
      badgeBg: '#E4E4E7',
      badgeColor: '#18181B',
    },
    dark: {
      card: {
        backgroundColor: '#141417',
        border: '2px solid rgba(255,255,255,0.12)',
        boxShadow: '0 24px 64px rgba(0,0,0,0.46)',
      },
      headerBg: '#222226',
      headerColor: '#FFFFFF',
      optionBg: '#1D1D21',
      optionBorder: 'rgba(255,255,255,0.1)',
      optionColor: '#F4F4F5',
      badgeBg: '#2E2E34',
      badgeColor: '#E4E4E7',
    },
    frosted: {
      card: {
        backgroundColor: 'rgba(20, 20, 23, 0.56)',
        border: '2px solid rgba(255,255,255,0.22)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        boxShadow: '0 24px 60px rgba(0,0,0,0.34)',
      },
      headerBg: 'rgba(255,255,255,0.1)',
      headerColor: '#FFFFFF',
      optionBg: 'rgba(255,255,255,0.12)',
      optionBorder: 'rgba(255,255,255,0.2)',
      optionColor: '#FFFFFF',
      badgeBg: 'rgba(255,255,255,0.2)',
      badgeColor: '#FFFFFF',
    },
    gradient: {
      card: {
        backgroundColor: '#FFFFFF',
        boxShadow: '0 24px 64px rgba(0,0,0,0.36)',
      },
      headerBg: 'linear-gradient(135deg, #27272A 0%, #52525B 55%, #18181B 100%)',
      headerColor: '#FFFFFF',
      optionBg: '#F4F4F5',
      optionBorder: 'rgba(24,24,27,0.1)',
      optionColor: '#18181B',
      badgeBg: '#18181B',
      badgeColor: '#FFFFFF',
    },
  };

  const s = styles[theme];

  return (
    <div
      className="w-[700px] overflow-hidden rounded-[34px] select-none"
      style={s.card}
    >
      {/* Question Header */}
      <div
        className="px-[36px] py-[30px] text-center"
        style={{ background: s.headerBg }}
      >
        {isEditing ? (
          <input
            autoFocus
            type="text"
            value={data.question}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => onChange({ question: e.target.value })}
            onBlur={onFinishEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') onFinishEdit();
            }}
            className="w-full bg-transparent text-center outline-none border-b border-white/40"
            style={{
              fontFamily: '"Inter", sans-serif',
              fontSize: '36px',
              fontWeight: 700,
              color: s.headerColor,
            }}
          />
        ) : (
          <div
            style={{
              fontFamily: '"Inter", sans-serif',
              fontSize: '36px',
              fontWeight: 700,
              lineHeight: 1.25,
              color: s.headerColor,
            }}
          >
            {data.question || 'Faça sua pergunta'}
          </div>
        )}
      </div>

      {/* 2 Pill Options */}
      <div className="flex flex-col gap-[18px] p-[28px]">
        {[
          { key: 'A', value: data.optionA, fallback: 'Opção 1' },
          { key: 'B', value: data.optionB, fallback: 'Opção 2' },
        ].map((opt) => (
          <div
            key={opt.key}
            className="flex items-center gap-[20px] rounded-full px-[24px] py-[20px]"
            style={{
              backgroundColor: s.optionBg,
              border: `2px solid ${s.optionBorder}`,
            }}
          >
            <div
              className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor: s.badgeBg,
                color: s.badgeColor,
                fontFamily: '"Space Mono", monospace',
                fontSize: '26px',
                fontWeight: 700,
              }}
            >
              {opt.key}
            </div>
            <div
              className="flex-1 truncate"
              style={{
                fontFamily: '"Inter", sans-serif',
                fontSize: '32px',
                fontWeight: 600,
                color: s.optionColor,
              }}
            >
              {opt.value || opt.fallback}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
