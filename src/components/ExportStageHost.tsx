import React from 'react';
import { getFormat } from '../formats';
import type { ProjectFormatId, ScreenContent } from '../types';
import { getLayerScale } from '../utils/layerGeometry';
import { TextLayerContent } from './TextLayerContent';
import { WidgetRenderer } from './widgets/WidgetRenderer';

interface ExportStageHostProps {
  doc: ScreenContent;
  formatId: ProjectFormatId;
  artboardRef: React.RefObject<HTMLDivElement | null>;
}

const noop = () => {};

/**
 * Offscreen 1:1 stage dedicated to export measurement and DOM capture.
 * Avoids preview fitScale and CSS zoom so text wrapping and SVG highlights
 * are measured and rasterized at exact native export pixels.
 */
export const ExportStageHost: React.FC<ExportStageHostProps> = ({
  doc,
  formatId,
  artboardRef,
}) => {
  const { width, height } = getFormat(formatId);
  const backgroundStyle: React.CSSProperties =
    doc.background.type === 'gradient'
      ? { background: doc.background.gradient }
      : { backgroundColor: doc.background.color };

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: '-10000px',
        top: 0,
        width: `${width}px`,
        height: `${height}px`,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <div
        ref={artboardRef}
        className="relative overflow-hidden"
        style={{
          width: `${width}px`,
          height: `${height}px`,
        }}
      >
        <div
          data-export-background="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={backgroundStyle}
        >
          {doc.background.overlayOpacity > 0 && (
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: doc.background.overlayColor || '#000000',
                opacity: doc.background.overlayOpacity,
              }}
            />
          )}
        </div>

        {doc.layers.map((layer) => {
          if (!layer.visible) return null;
          const layerScale = getLayerScale(layer);
          return (
            <div
              key={layer.id}
              data-layer-id={layer.id}
              data-layer-rotation={layer.rotation}
              data-layer-scale={layerScale}
              data-layer-opacity={layer.opacity}
              style={{
                position: 'absolute',
                left: `${layer.x}px`,
                top: `${layer.y}px`,
                transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)${
                  layerScale !== 1 ? ` scale(${layerScale})` : ''
                }`,
                transformOrigin: 'center center',
                opacity: layer.opacity,
                width: 'max-content',
              }}
            >
              {layer.type === 'text' ? (
                <TextLayerContent
                  layer={layer}
                  formatId={formatId}
                  canvasScale={1}
                  isEditing={false}
                  onChange={noop}
                  onFinishEdit={noop}
                />
              ) : (
                <WidgetRenderer
                  layer={layer}
                  formatId={formatId}
                  isEditing={false}
                  onUpdateWidgetData={noop}
                  onFinishEdit={noop}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
