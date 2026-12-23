import React from 'react';
import { CheckCircle2, Circle, ListChecks, Plus, X } from 'lucide-react';
import { InlineText } from '../InlineText';
import { TaskListWidgetData, WidgetTheme } from '../../types';
import { createId } from '../../data/presets';

interface TaskListWidgetProps {
  data: TaskListWidgetData;
  theme: WidgetTheme;
  isEditing: boolean;
  onChange: (patch: Partial<TaskListWidgetData>) => void;
  onFinishEdit: () => void;
}

export const TaskListWidget: React.FC<TaskListWidgetProps> = ({
  data,
  theme,
  isEditing,
  onChange,
  onFinishEdit,
}) => {
  const s = themes[theme];

  const doneCount = data.items.filter((i) => i.done).length;
  const totalCount = data.items.length;
  const percent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const toggleItem = (itemId: string) => {
    onChange({
      items: data.items.map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      ),
    });
  };

  const updateItemText = (itemId: string, text: string) => {
    onChange({
      items: data.items.map((item) =>
        item.id === itemId ? { ...item, text } : item
      ),
    });
  };

  const deleteItem = (itemId: string) => {
    onChange({
      items: data.items.filter((item) => item.id !== itemId),
    });
  };

  const addItem = () => {
    onChange({
      items: [...data.items, { id: createId('item'), text: '', done: false }],
    });
  };

  const backgroundStyle: React.CSSProperties | undefined =
    data.backgroundMode === 'card'
      ? s.card
      : data.backgroundMode === 'custom'
        ? { backgroundColor: data.customBackgroundColor }
        : undefined;

  const showCard = data.backgroundMode !== 'none';

  return (
    <div className="flex select-none flex-col" style={s.wrapper}>
      {showCard && (
        <div
          className="rounded-[28px] px-8 py-6"
          data-frosted-surface={data.backgroundMode === 'card' && theme === 'frosted' ? 'true' : undefined}
          data-frosted-kind={data.backgroundMode === 'card' && theme === 'frosted' ? 'rect' : undefined}
          data-frosted-blur={data.backgroundMode === 'card' && theme === 'frosted' ? '26' : undefined}
          data-frosted-radius={data.backgroundMode === 'card' && theme === 'frosted' ? '28' : undefined}
          data-frosted-fill={data.backgroundMode === 'card' && theme === 'frosted' ? 'rgba(24,24,27,0.56)' : undefined}
          style={backgroundStyle}
        >
          <WidgetContent />
        </div>
      )}
      {!showCard && <WidgetContent />}
    </div>
  );

  function WidgetContent() {
    return (
      <>
        {/* Title */}
        <div className="flex items-center gap-3 mb-3">
          <ListChecks size={s.titleIconSize} color={s.titleColor} className="shrink-0" />
          <InlineText
            text={data.title}
            fallback="Tarefas do Dia"
            isEditing={isEditing}
            onChange={(title) => onChange({ title })}
            onFinishEdit={onFinishEdit}
            style={{
              fontFamily: s.titleFont,
              fontSize: s.titleSize,
              fontWeight: 700,
              lineHeight: 1.3,
              color: s.titleColor,
            }}
          />
        </div>

        {/* Items */}
        <div className="space-y-2">
          {data.items.map((item, index) => (
            <div
              key={item.id}
              className="flex items-center gap-3 group/item"
              style={{ opacity: item.done ? 0.5 : 1 }}
            >
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => toggleItem(item.id)}
                className="shrink-0 cursor-pointer bg-transparent border-none p-0"
              >
                {item.done ? (
                  <CheckCircle2 size={s.checkSize} color={s.checkDoneColor} />
                ) : (
                  <Circle size={s.checkSize} color={s.checkColor} />
                )}
              </button>

              <InlineText
                text={item.text}
                fallback={`Tarefa ${index + 1}`}
                isEditing={isEditing}
                onChange={(text) => updateItemText(item.id, text)}
                onFinishEdit={onFinishEdit}
                style={{
                  flexGrow: 1,
                  fontFamily: s.itemFont,
                  fontSize: s.itemSize,
                  fontWeight: item.done ? 400 : 600,
                  lineHeight: 1.35,
                  color: s.itemColor,
                  textDecoration: item.done ? 'line-through' : 'none',
                }}
              />

              {isEditing && (
                <button
                  type="button"
                  onClick={() => deleteItem(item.id)}
                  className="shrink-0 opacity-0 group-hover/item:opacity-100 text-[#71717A] hover:text-[#FCA5A5] transition-all cursor-pointer bg-transparent border-none p-0"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Add item button (edit mode only) */}
        {isEditing && (
          <button
            type="button"
            onClick={addItem}
            className="mt-2 flex items-center gap-1.5 text-[#71717A] hover:text-[#F4F4F5] transition-colors cursor-pointer bg-transparent border-none"
          >
            <Plus size={16} />
            <span className="text-xs">Adicionar tarefa</span>
          </button>
        )}

        {/* Percentage */}
        {data.showPercentage && totalCount > 0 && (
          <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${s.percentDividerColor}` }}>
            <div className="flex items-center justify-between">
              <span
                style={{
                  fontFamily: s.itemFont,
                  fontSize: s.percentSize,
                  color: s.percentColor,
                }}
              >
                {doneCount}/{totalCount} tarefas
              </span>
              <span
                style={{
                  fontFamily: s.itemFont,
                  fontSize: s.percentSize,
                  color: s.percentColor,
                  fontWeight: 700,
                }}
              >
                {percent}%
              </span>
            </div>
            <div
              className="mt-1.5 h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: s.percentTrackColor }}
            >
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${percent}%`, backgroundColor: s.percentBarColor }}
              />
            </div>
          </div>
        )}
      </>
    );
  }
};

const themes: Record<
  WidgetTheme,
  {
    wrapper: React.CSSProperties;
    card: React.CSSProperties;
    titleFont: string;
    titleSize: string;
    titleIconSize: number;
    titleColor: string;
    itemFont: string;
    itemSize: string;
    itemColor: string;
    checkSize: number;
    checkColor: string;
    checkDoneColor: string;
    percentSize: string;
    percentColor: string;
    percentBarColor: string;
    percentTrackColor: string;
    percentDividerColor: string;
  }
> = {
  light: {
    wrapper: {},
    card: {
      backgroundColor: '#FFFFFF',
      boxShadow: '0 24px 60px rgba(0,0,0,0.26)',
    },
    titleFont: '"Montserrat", sans-serif',
    titleSize: '34px',
    titleIconSize: 30,
    titleColor: '#09090B',
    itemFont: '"Inter", sans-serif',
    itemSize: '28px',
    itemColor: '#27272A',
    checkSize: 26,
    checkColor: '#A1A1AA',
    checkDoneColor: '#16A34A',
    percentSize: '20px',
    percentColor: '#52525B',
    percentBarColor: '#16A34A',
    percentTrackColor: '#E4E4E7',
    percentDividerColor: '#E4E4E7',
  },
  dark: {
    wrapper: {},
    card: {
      backgroundColor: '#141417',
      border: '2px solid rgba(255,255,255,0.12)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.46)',
    },
    titleFont: '"Montserrat", sans-serif',
    titleSize: '34px',
    titleIconSize: 30,
    titleColor: '#F4F4F5',
    itemFont: '"Inter", sans-serif',
    itemSize: '28px',
    itemColor: '#D4D4D8',
    checkSize: 26,
    checkColor: '#71717A',
    checkDoneColor: '#22C55E',
    percentSize: '20px',
    percentColor: '#A1A1AA',
    percentBarColor: '#22C55E',
    percentTrackColor: '#27272A',
    percentDividerColor: '#27272A',
  },
  frosted: {
    wrapper: {},
    card: {
      backgroundColor: 'rgba(24,24,27,0.56)',
      border: '2px solid rgba(255,255,255,0.24)',
      backdropFilter: 'blur(26px)',
      WebkitBackdropFilter: 'blur(26px)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.36)',
    },
    titleFont: '"Montserrat", sans-serif',
    titleSize: '34px',
    titleIconSize: 30,
    titleColor: '#FFFFFF',
    itemFont: '"Inter", sans-serif',
    itemSize: '28px',
    itemColor: '#E4E4E7',
    checkSize: 26,
    checkColor: '#71717A',
    checkDoneColor: '#4ADE80',
    percentSize: '20px',
    percentColor: '#A1A1AA',
    percentBarColor: '#4ADE80',
    percentTrackColor: 'rgba(255,255,255,0.12)',
    percentDividerColor: 'rgba(255,255,255,0.12)',
  },
  gradient: {
    wrapper: {},
    card: {
      background: 'linear-gradient(135deg, #27272A 0%, #52525B 55%, #18181B 100%)',
      boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
    },
    titleFont: '"Montserrat", sans-serif',
    titleSize: '34px',
    titleIconSize: 30,
    titleColor: '#FFFFFF',
    itemFont: '"Inter", sans-serif',
    itemSize: '28px',
    itemColor: '#E4E4E7',
    checkSize: 26,
    checkColor: '#71717A',
    checkDoneColor: '#FFFFFF',
    percentSize: '20px',
    percentColor: '#D4D4D8',
    percentBarColor: '#FFFFFF',
    percentTrackColor: 'rgba(255,255,255,0.18)',
    percentDividerColor: 'rgba(255,255,255,0.18)',
  },
};
