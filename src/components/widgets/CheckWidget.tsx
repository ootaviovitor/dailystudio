import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { CheckWidgetData, WidgetTheme } from '../../types';

interface CheckWidgetProps {
  data: CheckWidgetData;
  theme: WidgetTheme;
  isEditing: boolean;
  onChange: (patch: Partial<CheckWidgetData>) => void;
  onFinishEdit: () => void;
}

export const CheckWidget: React.FC<CheckWidgetProps> = ({
  data,
  theme,
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const s = themes[theme];

  return (
    <div className="select-none" style={{ width: 'fit-content', maxWidth: 780 }}>
      <div
        className="flex items-center gap-5 rounded-[28px] px-9 py-7"
        style={s.card}
      >
        <div className="shrink-0">{s.icon}</div>

        <div className="flex-1 min-w-0">
          {isEditing ? (
            <textarea
              autoFocus
              rows={1}
              value={data.text}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => onChange({ text: e.target.value })}
              onBlur={onFinishEdit}
              onKeyDown={(e) => {
                if (e.key === 'Escape') onFinishEdit();
              }}
              className="w-full resize-none overflow-hidden bg-transparent outline-none rounded-lg border border-current/20 px-2 py-1"
              style={{
                fontFamily: s.textFont,
                fontSize: s.textSize,
                fontWeight: 700,
                lineHeight: 1.3,
                color: s.textColor,
              }}
            />
          ) : (
            <div
              className="break-words"
              style={{
                fontFamily: s.textFont,
                fontSize: s.textSize,
                fontWeight: 700,
                lineHeight: 1.3,
                color: s.textColor,
              }}
            >
              {data.text || 'Treino concluído!'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const themes: Record<
  WidgetTheme,
  {
    card: React.CSSProperties;
    textFont: string;
    textSize: string;
    textColor: string;
    icon: React.ReactNode;
  }
> = {
  light: {
    card: {
      backgroundColor: '#FFFFFF',
      boxShadow: '0 24px 60px rgba(0,0,0,0.26)',
    },
    textFont: '"Inter", sans-serif',
    textSize: '40px',
    textColor: '#09090B',
    icon: <CheckCircle2 size={52} strokeWidth={2} color="#16A34A" />,
  },
  dark: {
    card: {
      backgroundColor: '#141417',
      border: '2px solid rgba(255,255,255,0.12)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.46)',
    },
    textFont: '"Inter", sans-serif',
    textSize: '40px',
    textColor: '#F4F4F5',
    icon: <CheckCircle2 size={52} strokeWidth={2} color="#22C55E" />,
  },
  frosted: {
    card: {
      backgroundColor: 'rgba(24,24,27,0.56)',
      border: '2px solid rgba(255,255,255,0.24)',
      backdropFilter: 'blur(26px)',
      WebkitBackdropFilter: 'blur(26px)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.36)',
    },
    textFont: '"Inter", sans-serif',
    textSize: '40px',
    textColor: '#FFFFFF',
    icon: <CheckCircle2 size={52} strokeWidth={2} color="#4ADE80" />,
  },
  gradient: {
    card: {
      background: 'linear-gradient(135deg, #F58529 0%, #DD2A7B 52%, #8134AF 100%)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
    },
    textFont: '"Inter", sans-serif',
    textSize: '40px',
    textColor: '#FFFFFF',
    icon: <CheckCircle2 size={52} strokeWidth={2} color="#FFFFFF" />,
  },
};
