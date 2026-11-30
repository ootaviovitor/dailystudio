import { useLayoutEffect, useRef, useState } from 'react';
import { TextLayer } from '../types';
import {
  getLayerLayoutWidth,
  getLayerScale,
  getTextGlowColor,
  getTextPadding,
  hasTextBackground,
} from '../utils/layerGeometry';
import { InlineText } from './InlineText';

function roundedRect(left: number, top: number, right: number, bottom: number, radius: number) {
  const r = Math.min(radius, (right - left) / 2, (bottom - top) / 2);
  return [
    `M ${left + r} ${top} H ${right - r} Q ${right} ${top} ${right} ${top + r}`,
    `V ${bottom - r} Q ${right} ${bottom} ${right - r} ${bottom}`,
    `H ${left + r} Q ${left} ${bottom} ${left} ${bottom - r}`,
    `V ${top + r} Q ${left} ${top} ${left + r} ${top} Z`,
  ].join(' ');
}

function getBackgroundPath(
  box: HTMLDivElement,
  text: HTMLDivElement,
  scale: number,
  rotated: boolean,
  paddingX: number,
  paddingY: number,
  fontSize: number,
) {
  const layer = rotated ? box.closest<HTMLElement>('[data-layer-id]') : null;
  const transform = layer?.style.transform ?? '';
  const lines: { left: number; right: number; top: number; bottom: number }[] = [];
  const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
  try {
    // Take the line boxes from the live layout. Neutralizing rotation only
    // during this read keeps them axis-aligned without changing line breaks.
    if (layer) layer.style.transform = 'none';
    const origin = box.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(text);
    for (const rect of range.getClientRects()) {
      if (!rect.width) continue;
      const left = (rect.left - origin.left) / scale;
      const right = (rect.right - origin.left) / scale;
      const top = (rect.top - origin.top) / scale;
      const bottom = (rect.bottom - origin.top) / scale;
      // Bidirectional runs on one line can produce multiple fragments.
      const line = lines.find((line) => Math.abs(line.top - top) < 1);
      if (line) {
        line.left = Math.min(line.left, left);
        line.right = Math.max(line.right, right);
        line.bottom = Math.max(line.bottom, bottom);
      } else {
        lines.push({ left, right, top, bottom });
      }
    }
  } finally {
    if (layer) layer.style.transform = transform;
  }

  return lines.map(({ left, right, top, bottom }) => {
    const centerY = (top + bottom) / 2;
    const halfHeight = Math.max(lineHeight, bottom - top) / 2 + paddingY / 2;
    return roundedRect(left - paddingX, centerY - halfHeight, right + paddingX, centerY + halfHeight, fontSize * 0.24);
  }).join(' ');
}

export function TextLayerContent({ layer, canvasScale, isEditing, onChange, onFinishEdit }: {
  layer: TextLayer;
  canvasScale: number;
  isEditing: boolean;
  onChange: (text: string) => void;
  onFinishEdit: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState('');
  const showBackground = hasTextBackground(layer);
  const { x: paddingX, y: paddingY } = getTextPadding(layer);
  const isNeon = layer.stylePreset === 'neon';
  const isGlass = layer.stylePreset === 'glass';
  const glow = getTextGlowColor(layer);
  const scale = canvasScale * getLayerScale(layer);
  const rotated = layer.rotation !== 0;

  useLayoutEffect(() => {
    const box = boxRef.current;
    const text = textRef.current;
    if (!showBackground || !box || !text) return;
    const measure = () => setPath(getBackgroundPath(box, text, scale, rotated, paddingX, paddingY, layer.fontSize));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [showBackground, scale, rotated, paddingX, paddingY, layer.fontSize, layer.text,
    layer.fontFamily, layer.fontWeight, layer.lineHeight, layer.textAlign, layer.width, layer.manualWidth, isNeon]);

  return (
    <div ref={boxRef} data-text-layer-content className="relative" style={{
      ...getLayerLayoutWidth(layer),
      padding: `${paddingY}px ${paddingX}px`,
      fontFamily: `"${layer.fontFamily}", sans-serif`,
      fontSize: layer.fontSize,
    }}>
      {showBackground && path && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            clipPath: `path("${path}")`,
            backgroundColor: isGlass
              ? `color-mix(in srgb, ${layer.backgroundColor} 48%, transparent)`
              : layer.backgroundColor,
            backdropFilter: isGlass ? 'blur(22px)' : undefined,
          }}
        />
      )}
      <InlineText
        text={layer.text}
        textRef={textRef}
        isEditing={isEditing}
        onChange={onChange}
        onFinishEdit={onFinishEdit}
        style={{
          minWidth: '1ch',
          fontWeight: layer.fontWeight,
          lineHeight: layer.lineHeight,
          textAlign: layer.textAlign,
          color: layer.color,
          letterSpacing: isNeon ? '0.03em' : undefined,
          textShadow: isNeon
            ? `0 0 14px ${glow}, 0 0 36px ${glow}, 0 6px 24px rgba(0,0,0,0.6)`
            : layer.stylePreset === 'clean' && !['#09090b', '#18181b'].includes(layer.color.toLowerCase())
              ? '0 6px 28px rgba(0,0,0,0.55)'
              : undefined,
        }}
      />
    </div>
  );
}
