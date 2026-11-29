import React from 'react';
import { AtSign, MapPin } from 'lucide-react';
import { MentionWidgetData, WidgetTheme } from '../../types';

interface MentionWidgetProps {
  data: MentionWidgetData;
  theme: WidgetTheme;
  isEditing: boolean;
  onChange: (patch: Partial<MentionWidgetData>) => void;
  onFinishEdit: () => void;
}

export const MentionWidget: React.FC<MentionWidgetProps> = ({
  data,
  theme,
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const styles: Record<WidgetTheme, React.CSSProperties> = {
    light: {
      backgroundColor: '#FFFFFF',
      color: '#09090B',
      boxShadow: '0 14px 36px rgba(0,0,0,0.22)',
    },
    dark: {
      backgroundColor: '#141417',
      color: '#F4F4F5',
      border: '2px solid rgba(255,255,255,0.14)',
      boxShadow: '0 14px 36px rgba(0,0,0,0.38)',
    },
    frosted: {
      backgroundColor: 'rgba(24, 24, 27, 0.48)',
      color: '#FFFFFF',
      border: '2px solid rgba(255,255,255,0.26)',
      backdropFilter: 'blur(20px)',
      WebkitBackdropFilter: 'blur(20px)',
      boxShadow: '0 14px 36px rgba(0,0,0,0.28)',
    },
    gradient: {
      background: 'linear-gradient(135deg, #27272A 0%, #52525B 55%, #18181B 100%)',
      color: '#FFFFFF',
      border: '2px solid rgba(255,255,255,0.18)',
      boxShadow: '0 14px 36px rgba(0,0,0,0.36)',
    },
  };

  const displayLabel =
    data.kind === 'mention'
      ? data.label.startsWith('@')
        ? data.label
        : `@${data.label}`
      : data.label;

  return (
    <div
      className="inline-flex items-center gap-[16px] rounded-[24px] px-[34px] py-[20px] whitespace-nowrap select-none"
      style={styles[theme]}
    >
      {data.kind === 'location' ? (
        <MapPin size={34} strokeWidth={2.4} className="shrink-0" />
      ) : (
        <AtSign size={32} strokeWidth={2.4} className="shrink-0 opacity-85" />
      )}

      {isEditing ? (
        <input
          autoFocus
          type="text"
          value={data.label}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => onChange({ label: e.target.value })}
          onBlur={onFinishEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') onFinishEdit();
          }}
          className="min-w-[200px] bg-transparent outline-none border-b-2 border-current"
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: '34px',
            fontWeight: 700,
            letterSpacing: '0.04em',
          }}
        />
      ) : (
        <span
          style={{
            fontFamily: '"Montserrat", sans-serif',
            fontSize: '34px',
            fontWeight: 700,
            letterSpacing: data.kind === 'location' ? '0.06em' : '0.01em',
          }}
        >
          {data.kind === 'mention' ? displayLabel.replace(/^@/, '') : displayLabel || 'Localização'}
        </span>
      )}
    </div>
  );
};
