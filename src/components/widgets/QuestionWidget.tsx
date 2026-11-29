import React from 'react';
import { MessageCircle } from 'lucide-react';
import { QuestionWidgetData, WidgetTheme } from '../../types';

interface QuestionWidgetProps {
  data: QuestionWidgetData;
  theme: WidgetTheme;
  isEditing: boolean;
  onChange: (patch: Partial<QuestionWidgetData>) => void;
  onFinishEdit: () => void;
}

export const QuestionWidget: React.FC<QuestionWidgetProps> = ({
  data,
  theme,
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const cardStyles: Record<
    WidgetTheme,
    {
      container: React.CSSProperties;
      titleColor: string;
      inputBg: string;
      inputBorder: string;
      inputColor: string;
      avatarBg: string;
      avatarBorder: string;
      avatarIcon: string;
    }
  > = {
    light: {
      container: {
        backgroundColor: '#FFFFFF',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.28)',
      },
      titleColor: '#09090B',
      inputBg: '#F4F4F5',
      inputBorder: 'rgba(9, 9, 11, 0.08)',
      inputColor: '#71717A',
      avatarBg: '#18181B',
      avatarBorder: '#FFFFFF',
      avatarIcon: '#F4F4F5',
    },
    dark: {
      container: {
        backgroundColor: '#141417',
        border: '2px solid rgba(255, 255, 255, 0.12)',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.45)',
      },
      titleColor: '#F4F4F5',
      inputBg: '#222226',
      inputBorder: 'rgba(255, 255, 255, 0.08)',
      inputColor: '#A1A1AA',
      avatarBg: '#F4F4F5',
      avatarBorder: '#141417',
      avatarIcon: '#09090B',
    },
    frosted: {
      container: {
        backgroundColor: 'rgba(24, 24, 27, 0.56)',
        border: '2px solid rgba(255, 255, 255, 0.24)',
        backdropFilter: 'blur(26px)',
        WebkitBackdropFilter: 'blur(26px)',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.36)',
      },
      titleColor: '#FFFFFF',
      inputBg: 'rgba(255, 255, 255, 0.14)',
      inputBorder: 'rgba(255, 255, 255, 0.18)',
      inputColor: 'rgba(255, 255, 255, 0.78)',
      avatarBg: '#27272A',
      avatarBorder: 'rgba(255, 255, 255, 0.35)',
      avatarIcon: '#FFFFFF',
    },
    gradient: {
      container: {
        background:
          'linear-gradient(135deg, #F58529 0%, #DD2A7B 52%, #8134AF 100%)',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.4)',
      },
      titleColor: '#FFFFFF',
      inputBg: 'rgba(255, 255, 255, 0.94)',
      inputBorder: 'rgba(255, 255, 255, 0.2)',
      inputColor: '#52525B',
      avatarBg: '#FFFFFF',
      avatarBorder: '#DD2A7B',
      avatarIcon: '#18181B',
    },
  };

  const s = cardStyles[theme];

  return (
    <div className="relative pt-[44px] w-[720px] select-none">
      {/* Avatar badge overlapping top center */}
      <div
        className="absolute left-1/2 top-0 -translate-x-1/2 flex h-[88px] w-[88px] items-center justify-center rounded-full shadow-lg z-10"
        style={{
          backgroundColor: s.avatarBg,
          border: `6px solid ${s.avatarBorder}`,
        }}
      >
        <MessageCircle size={38} strokeWidth={2.2} color={s.avatarIcon} />
      </div>

      {/* Main Card */}
      <div
        className="rounded-[34px] px-[40px] pb-[36px] pt-[64px]"
        style={s.container}
      >
        {isEditing ? (
          <textarea
            autoFocus
            rows={2}
            value={data.prompt}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => onChange({ prompt: e.target.value })}
            onBlur={onFinishEdit}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onFinishEdit();
            }}
            className="w-full resize-none bg-transparent text-center outline-none rounded-xl border border-current/30 px-2 py-1"
            style={{
              fontFamily: '"Inter", sans-serif',
              fontSize: '40px',
              fontWeight: 700,
              lineHeight: 1.25,
              color: s.titleColor,
            }}
          />
        ) : (
          <div
            className="text-center break-words"
            style={{
              fontFamily: '"Inter", sans-serif',
              fontSize: '40px',
              fontWeight: 700,
              lineHeight: 1.25,
              color: s.titleColor,
            }}
          >
            {data.prompt || 'Me pergunte algo...'}
          </div>
        )}

        {/* Simulated Answer Input */}
        <div
          className="mt-[30px] flex min-h-[112px] items-center justify-center rounded-[22px] px-7 py-5 text-center"
          style={{
            backgroundColor: s.inputBg,
            border: `2px solid ${s.inputBorder}`,
          }}
        >
          <span
            style={{
              fontFamily: '"Inter", sans-serif',
              fontSize: '30px',
              fontWeight: 500,
              color: s.inputColor,
            }}
          >
            {data.placeholder || 'Digite sua resposta...'}
          </span>
        </div>
      </div>
    </div>
  );
};
