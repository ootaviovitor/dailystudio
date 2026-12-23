import React from 'react';
import { AtSign, MapPin } from 'lucide-react';
import { MentionWidgetData, WidgetTheme } from '../../types';
import { InlineText } from '../InlineText';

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

  const displayLabel = data.kind === 'mention' ? data.label.replace(/^@/, '') : data.label;

  return (
    <div
      className="flex items-center gap-[16px] rounded-[24px] px-[34px] py-[20px] select-none"
      data-frosted-surface={theme === 'frosted' ? 'true' : undefined}
      data-frosted-kind={theme === 'frosted' ? 'rect' : undefined}
      data-frosted-blur={theme === 'frosted' ? '20' : undefined}
      data-frosted-radius={theme === 'frosted' ? '24' : undefined}
      data-frosted-fill={theme === 'frosted' ? 'rgba(24, 24, 27, 0.48)' : undefined}
      style={styles[theme]}
    >
      {data.kind === 'location' ? (
        <MapPin size={34} strokeWidth={2.4} className="shrink-0" />
      ) : (
        <AtSign size={32} strokeWidth={2.4} className="shrink-0 opacity-85" />
      )}

      <InlineText
        text={data.label}
        displayText={displayLabel}
        fallback={data.kind === 'location' ? 'Localização' : undefined}
        isEditing={isEditing}
        onChange={(label) => onChange({ label })}
        onFinishEdit={onFinishEdit}
        singleLine
        style={{
          flexGrow: 1,
          fontFamily: '"Montserrat", sans-serif',
          fontSize: '34px',
          fontWeight: 700,
          letterSpacing: data.kind === 'location' ? '0.06em' : '0.01em',
        }}
      />
    </div>
  );
};
