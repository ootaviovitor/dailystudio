import { useLayoutEffect, useRef, useState } from 'react';
import type { ProjectFormatId, TextLayer } from '../types';
import { resolveSupportedFontWeight } from '../data/presets';
import {
  getLayerLayoutWidth,
  getLayerScale,
  getTextBackgroundOpacity,
  getTextBackgroundRadius,
  getTextGlowColor,
  getTextPadding,
  hasTextBackground,
} from '../utils/layerGeometry';
import {
  buildLineHighlightPath,
  getLineHighlightGap,
  mergeLineFragments,
  type MeasuredLineBox,
} from '../utils/lineHighlightPath';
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

interface BackgroundGeometry {
  path: string;
  width: number;
  height: number;
}

function measureBackgroundGeometry(
  box: HTMLDivElement,
  text: HTMLDivElement,
  fallbackScale: number,
  rotated: boolean,
  paddingX: number,
  paddingY: number,
  fontSize: number,
  isLineHighlight: boolean,
  radius: number,
): BackgroundGeometry {
  const layer = rotated ? box.closest<HTMLElement>('[data-layer-id]') : null;
  const transform = layer?.style.transform ?? '';
  const fragments: MeasuredLineBox[] = [];
  const lineHeight = parseFloat(getComputedStyle(text).lineHeight) || fontSize * 1.25;
  const computedBox = getComputedStyle(box);
  let width = parseFloat(computedBox.width) || box.offsetWidth;
  let height = parseFloat(computedBox.height) || box.offsetHeight;

  try {
    // Take the line boxes from the live layout. Neutralizing rotation only
    // during this read keeps them axis-aligned without changing line breaks.
    if (layer) layer.style.transform = 'none';
    const origin = box.getBoundingClientRect();
    const scaleX = width > 0 && origin.width > 0 ? origin.width / width : fallbackScale;
    const scaleY = height > 0 && origin.height > 0 ? origin.height / height : scaleX;
    width = width || (scaleX > 0 ? origin.width / scaleX : 0);
    height = height || (scaleY > 0 ? origin.height / scaleY : 0);

    const range = document.createRange();
    if (isLineHighlight) {
      // Measure visible non-whitespace runs so soft-wrapped trailing spaces do not
      // inflate a line's right edge while preserving multi-node / rich-text support.
      const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const value = node.nodeValue ?? '';
        const matches = value.matchAll(/[^\s\u200B]+/g);
        for (const match of matches) {
          const start = match.index ?? 0;
          range.setStart(node, start);
          range.setEnd(node, start + match[0].length);
          for (const rect of range.getClientRects()) {
            if (!rect.width) continue;
            fragments.push({
              left: (rect.left - origin.left) / scaleX,
              right: (rect.right - origin.left) / scaleX,
              top: (rect.top - origin.top) / scaleY,
              bottom: (rect.bottom - origin.top) / scaleY,
            });
          }
        }
        node = walker.nextNode();
      }
    } else {
      range.selectNodeContents(text);
      for (const rect of range.getClientRects()) {
        if (!rect.width) continue;
        fragments.push({
          left: (rect.left - origin.left) / scaleX,
          right: (rect.right - origin.left) / scaleX,
          top: (rect.top - origin.top) / scaleY,
          bottom: (rect.bottom - origin.top) / scaleY,
        });
      }
    }
  } finally {
    if (layer) layer.style.transform = transform;
  }

  const lines = mergeLineFragments(fragments, lineHeight);
  if (!lines.length) {
    return { path: '', width, height };
  }

  if (isLineHighlight) {
    return {
      path: buildLineHighlightPath(lines, {
        paddingX,
        lineHeight,
        lineGap: getLineHighlightGap(fontSize),
        radius,
      }),
      width,
      height,
    };
  }

  const path = lines.map(({ left, right, top, bottom }) => {
    const centerY = (top + bottom) / 2;
    const halfHeight = Math.max(lineHeight, bottom - top) / 2 + paddingY / 2;
    return roundedRect(left - paddingX, centerY - halfHeight, right + paddingX, centerY + halfHeight, fontSize * 0.24);
  }).join(' ');

  return { path, width, height };
}

export function TextLayerContent({ layer, formatId = 'story', canvasScale, isEditing, onChange, onFinishEdit }: {
  layer: TextLayer;
  formatId?: ProjectFormatId;
  canvasScale: number;
  isEditing: boolean;
  onChange: (text: string) => void;
  onFinishEdit: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<BackgroundGeometry>({ path: '', width: 0, height: 0 });
  const showBackground = hasTextBackground(layer);
  const { x: paddingX, y: paddingY } = getTextPadding(layer);
  const isNeon = layer.stylePreset === 'neon';
  const isGlass = layer.stylePreset === 'glass';
  const isLineHighlight = layer.stylePreset === 'lineHighlight';
  const backgroundOpacity = getTextBackgroundOpacity(layer);
  const backgroundRadius = getTextBackgroundRadius(layer);
  const glow = getTextGlowColor(layer);
  const fontWeight = resolveSupportedFontWeight(layer.fontFamily, layer.fontWeight);
  const scale = canvasScale * getLayerScale(layer);
  const rotated = layer.rotation !== 0;

  useLayoutEffect(() => {
    const box = boxRef.current;
    const text = textRef.current;
    if (!showBackground || !box || !text) return;
    const measure = () =>
      setGeometry(
        measureBackgroundGeometry(
          box,
          text,
          scale,
          rotated,
          paddingX,
          paddingY,
          layer.fontSize,
          isLineHighlight,
          backgroundRadius,
        ),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [
    showBackground,
    scale,
    rotated,
    paddingX,
    paddingY,
    layer.fontSize,
    layer.text,
    layer.fontFamily,
    fontWeight,
    layer.lineHeight,
    layer.textAlign,
    layer.width,
    layer.manualWidth,
    layer.stylePreset,
    isNeon,
    isLineHighlight,
    backgroundRadius,
    isEditing,
  ]);

  return (
    <div ref={boxRef} data-text-layer-content className="relative" style={{
      ...getLayerLayoutWidth(layer, formatId),
      padding: `${paddingY}px ${paddingX}px`,
      fontFamily: `"${layer.fontFamily}", sans-serif`,
      fontSize: layer.fontSize,
    }}>
      {showBackground && geometry.path && isLineHighlight && geometry.width > 0 && geometry.height > 0 && (
        <svg
          aria-hidden="true"
          data-line-highlight-bg="true"
          width={geometry.width}
          height={geometry.height}
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
        >
          <path
            d={geometry.path}
            fill={layer.backgroundColor}
            fillOpacity={backgroundOpacity}
          />
        </svg>
      )}
      {showBackground && geometry.path && !isLineHighlight && (
        <div
          aria-hidden="true"
          data-frosted-surface={isGlass ? 'true' : undefined}
          data-frosted-kind={isGlass ? 'path' : undefined}
          data-frosted-blur={isGlass ? '22' : undefined}
          data-frosted-path={isGlass ? geometry.path : undefined}
          data-frosted-fill={isGlass ? `color-mix(in srgb, ${layer.backgroundColor} 48%, transparent)` : undefined}
          data-frosted-fill-base={isGlass ? layer.backgroundColor : undefined}
          data-frosted-fill-alpha={isGlass ? '0.48' : undefined}
          className="pointer-events-none absolute inset-0"
          style={{
            clipPath: `path("${geometry.path}")`,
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
          fontWeight,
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
