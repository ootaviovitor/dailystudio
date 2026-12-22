import React from 'react';
import type { ProjectFormatId, WidgetLayer } from '../../types';
import { getLayerLayoutWidth } from '../../utils/layerGeometry';
import { CheckWidget } from './CheckWidget';
import { ClockWidget } from './ClockWidget';
import { FocusDaysWidget } from './FocusDaysWidget';
import { MentionWidget } from './MentionWidget';
import { TaskListWidget } from './TaskListWidget';

interface WidgetRendererProps {
  layer: WidgetLayer;
  formatId?: ProjectFormatId;
  isEditing: boolean;
  onUpdateWidgetData: (patch: Partial<WidgetLayer>) => void;
  onFinishEdit: () => void;
}

export const WidgetRenderer: React.FC<WidgetRendererProps> = ({
  layer,
  formatId = 'story',
  ...props
}) => layer.widgetType === 'clock' ? (
  <WidgetContent layer={layer} {...props} />
) : (
  <div style={getLayerLayoutWidth(layer, formatId)}>
    <WidgetContent layer={layer} {...props} />
  </div>
);

function WidgetContent({
  layer,
  isEditing,
  onUpdateWidgetData,
  onFinishEdit,
}: WidgetRendererProps) {
  switch (layer.widgetType) {
    case 'clock':
      if (!layer.clock) return null;
      return (
        <ClockWidget
          data={layer.clock}
          theme={layer.theme}
          manualWidth={layer.manualWidth}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ clock: { ...layer.clock!, ...patch } })
          }
          onFinishEdit={onFinishEdit}
        />
      );
    case 'check':
      if (!layer.check) return null;
      return (
        <CheckWidget
          data={layer.check}
          theme={layer.theme}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ check: { ...layer.check!, ...patch } })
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
    case 'taskList':
      if (!layer.taskList) return null;
      return (
        <TaskListWidget
          data={layer.taskList}
          theme={layer.theme}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ taskList: { ...layer.taskList!, ...patch } })
          }
          onFinishEdit={onFinishEdit}
        />
      );
    case 'focusDays':
      if (!layer.focusDays) return null;
      return (
        <FocusDaysWidget
          data={layer.focusDays}
          theme={layer.theme}
          isEditing={isEditing}
          onChange={(patch) =>
            onUpdateWidgetData({ focusDays: { ...layer.focusDays!, ...patch } })
          }
          onFinishEdit={onFinishEdit}
        />
      );
    default:
      return null;
  }
}
