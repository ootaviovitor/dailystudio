import React from 'react';
import { WidgetLayer } from '../../types';
import { ClockWidget } from './ClockWidget';
import { QuestionWidget } from './QuestionWidget';
import { PollWidget } from './PollWidget';
import { MentionWidget } from './MentionWidget';

interface WidgetRendererProps {
  layer: WidgetLayer;
  isEditing: boolean;
  onUpdateWidgetData: (patch: Partial<WidgetLayer>) => void;
  onFinishEdit: () => void;
}

export const WidgetRenderer: React.FC<WidgetRendererProps> = ({
  layer,
  isEditing,
  onUpdateWidgetData,
  onFinishEdit,
}) => {
  switch (layer.widgetType) {
    case 'clock':
      if (!layer.clock) return null;
      return (
        <ClockWidget
          data={layer.clock}
          theme={layer.theme}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ clock: { ...layer.clock!, ...patch } })
          }
          onFinishEdit={onFinishEdit}
        />
      );
    case 'question':
      if (!layer.question) return null;
      return (
        <QuestionWidget
          data={layer.question}
          theme={layer.theme}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ question: { ...layer.question!, ...patch } })
          }
          onFinishEdit={onFinishEdit}
        />
      );
    case 'poll':
      if (!layer.poll) return null;
      return (
        <PollWidget
          data={layer.poll}
          theme={layer.theme}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ poll: { ...layer.poll!, ...patch } })
          }
          onFinishEdit={onFinishEdit}
        />
      );
    case 'mention':
      if (!layer.mention) return null;
      return (
        <MentionWidget
          data={layer.mention}
          theme={layer.theme}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ mention: { ...layer.mention!, ...patch } })
          }
          onFinishEdit={onFinishEdit}
        />
      );
    default:
      return null;
  }
};
