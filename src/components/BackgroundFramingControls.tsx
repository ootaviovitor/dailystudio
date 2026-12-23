import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  Crosshair, Move, RotateCcw,
} from 'lucide-react';
import type { BackgroundConfig, ProjectFormatId } from '../types';
import { alignBackground, getFramingLimits, type BackgroundAlignment, type BackgroundGeometry, type FramingGesture, type FramingPatch } from '../utils/backgroundFraming';
import { clamp } from '../utils/layerGeometry';

const ALIGNMENTS = [
  { alignment: 'left', label: 'Alinhar fundo à esquerda', icon: AlignStartVertical },
  { alignment: 'center', label: 'Centralizar fundo', icon: Crosshair },
  { alignment: 'right', label: 'Alinhar fundo à direita', icon: AlignEndVertical },
  { alignment: 'top', label: 'Alinhar fundo ao topo', icon: AlignStartHorizontal },
  { alignment: 'bottom', label: 'Alinhar fundo à base', icon: AlignEndHorizontal },
] as const satisfies ReadonlyArray<{ alignment: BackgroundAlignment; label: string; icon: typeof Crosshair }>;

const RESET_FRAMING = { scale: 1, offsetX: 0, offsetY: 0 };
const positionFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, signDisplay: 'exceptZero', useGrouping: false });
const zoomFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, useGrouping: false });
const actionClass = 'rounded-md px-2 py-1.5 text-[11px] font-medium text-ds-text-secondary hover:bg-ds-hover hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent transition-colors cursor-pointer';

export interface BackgroundFramingActions {
  formatId: ProjectFormatId;
  geometry: BackgroundGeometry;
  moving: boolean;
  onToggleMoving: () => void;
  onBeginGesture: () => FramingGesture;
  onCommit: (patch: FramingPatch) => void;
}

export function BackgroundFramingControls({
  background, formatId, geometry, moving, onToggleMoving, onBeginGesture, onCommit,
}: BackgroundFramingActions & { background: BackgroundConfig }) {
  const { zoomMin, zoomMax, horizontal, vertical } = getFramingLimits(background, geometry, formatId);
  const fields = [
    { label: 'Zoom', name: 'Zoom do fundo', key: 'scale', factor: 100, min: zoomMin, max: zoomMax },
    { label: 'Horizontal', name: 'Posição horizontal do fundo', key: 'offsetX', factor: 1, min: -horizontal, max: horizontal },
    { label: 'Vertical', name: 'Posição vertical do fundo', key: 'offsetY', factor: 1, min: -vertical, max: vertical },
  ] as const;

  return (
    <section aria-label="Enquadramento" className="space-y-3 border-b border-ds-divider pb-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="studio-section-title">Enquadramento</h3>
        <button type="button" onClick={() => onCommit(RESET_FRAMING)} className={`${actionClass} border border-ds-border-subtle flex items-center gap-1`}>
          <RotateCcw size={11} aria-hidden="true" />
          Resetar
        </button>
      </div>

      <button
        type="button"
        aria-pressed={moving}
        onClick={onToggleMoving}
        className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent ${
          moving
            ? 'border-ds-accent-border bg-ds-accent-bg text-ds-accent hover:text-white'
            : 'border-ds-border-control bg-ds-control text-ds-text hover:bg-ds-hover hover:border-ds-border-hover'
        }`}
      >
        <Move size={14} aria-hidden="true" />
        {moving ? 'Concluir' : 'Mover fundo'}
      </button>

      <div className="space-y-1.5">
        <div role="group" aria-label="Alinhar fundo à prancheta" className="grid grid-cols-5 gap-0.5 rounded-lg border border-ds-border-subtle bg-ds-well p-1">
          {ALIGNMENTS.map(({ alignment, label, icon: Icon }) => (
            <button
              key={alignment}
              type="button"
              title={label}
              aria-label={label}
              className={`${actionClass} grid h-8 place-items-center px-0`}
              onClick={() => onCommit(alignBackground(geometry.rect, alignment, formatId))}
            >
              <Icon size={15} aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" title="Mostrar o fundo inteiro" className="studio-press studio-btn-secondary rounded-md py-1.5 text-[11px]" onClick={() => onCommit({ ...RESET_FRAMING, scale: geometry.fitScale })}>
            Ajustar
          </button>
          <button type="button" title="Cobrir toda a prancheta" className="studio-press studio-btn-secondary rounded-md py-1.5 text-[11px]" onClick={() => onCommit({ ...RESET_FRAMING, scale: geometry.coverScale })}>
            Preencher
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        {fields.map(({ label, name, key, factor, min, max }) => (
          <FramingField
            key={key}
            label={label}
            name={name}
            value={background[key] * factor}
            min={min}
            max={max}
            format={key === 'scale' ? zoomFormat : positionFormat}
            property={key}
            factor={factor}
            onBeginGesture={onBeginGesture}
            onCommit={onCommit}
          />
        ))}
      </div>
    </section>
  );
}

interface FramingFieldProps {
  label: string;
  name: string;
  value: number;
  min: number;
  max: number;
  format: Intl.NumberFormat;
  property: keyof FramingPatch;
  factor: number;
  onBeginGesture: () => FramingGesture;
  onCommit: (patch: FramingPatch) => void;
}

function parsePercent(text: string) {
  const normalized = text.trim().replace(/\s*%$/, '').replace(',', '.');
  const number = Number(normalized);
  if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) || !Number.isFinite(number)) return null;
  return number;
}

function FramingField({ label, name, value, min, max, format, property, factor, onBeginGesture, onCommit }: FramingFieldProps) {
  const [text, setText] = useState<string | null>(null);
  const slider = useRef<HTMLInputElement>(null);
  const framing = useRef({ value, min, max, property, factor, onBeginGesture });
  const drag = useRef<{ id: number; x: number; start?: { value: number; min: number; max: number; gesture: FramingGesture } } | null>(null);

  useLayoutEffect(() => {
    framing.current = { value, min, max, property, factor, onBeginGesture };
  }, [value, min, max, property, factor, onBeginGesture]);

  const cancelDrag = useCallback(() => {
    const pointer = drag.current;
    if (!pointer) return;
    drag.current = null;
    const element = slider.current;
    if (element?.hasPointerCapture(pointer.id)) element.releasePointerCapture(pointer.id);
    pointer.start?.gesture.cancel();
  }, []);

  useLayoutEffect(() => {
    function handlePointer(event: PointerEvent) {
      const pointer = drag.current;
      if (!pointer || pointer.id !== event.pointerId) return;
      if (event.type === 'pointercancel') {
        cancelDrag();
        return;
      }
      const finish = event.type === 'pointerup';
      if (finish) drag.current = null;
      const delta = event.clientX - pointer.x;
      if (!pointer.start && delta === 0) return;

      // Focusing the slider can commit a value from the adjacent field first.
      const { value, min, max, property, factor, onBeginGesture } = framing.current;
      const start = pointer.start ??= { value, min, max, gesture: onBeginGesture() };
      const next = clamp(start.value + delta / 4, start.min, start.max);
      const patch = { [property]: next / factor };
      if (finish) start.gesture.commit(patch);
      else start.gesture.preview(patch);
    }
    window.addEventListener('pointermove', handlePointer);
    window.addEventListener('pointerup', handlePointer);
    window.addEventListener('pointercancel', handlePointer);
    window.addEventListener('blur', cancelDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointer);
      window.removeEventListener('pointerup', handlePointer);
      window.removeEventListener('pointercancel', handlePointer);
      window.removeEventListener('blur', cancelDrag);
      cancelDrag();
    };
  }, [cancelDrag]);

  function commitValue(next: number) {
    onCommit({ [property]: clamp(next, min, max) / factor });
  }

  function commitText() {
    if (text === null) return;
    setText(null);
    const parsed = parsePercent(text);
    if (parsed !== null) commitValue(parsed);
  }

  function handleArrows(event: KeyboardEvent<HTMLInputElement>) {
    const direction = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1
      : event.key === 'ArrowDown' || event.key === 'ArrowLeft' ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const start = text === null ? value : parsePercent(text) ?? value;
    setText(null);
    const step = event.shiftKey ? 1 : 0.1;
    commitValue(start + direction * step);
  }

  const sliderPct = max > min ? `${clamp(((value - min) / (max - min)) * 100, 0, 100)}%` : '0%';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="studio-field-label">{label}</span>
        <label className="flex items-center rounded-md border border-ds-border-control bg-ds-well pr-1.5 text-ds-text focus-within:border-ds-accent focus-within:outline-2 focus-within:outline-ds-accent font-ui-mono">
          <input
            aria-label={`Valor de ${name.toLowerCase()}`}
            type="text"
            inputMode="decimal"
            size={6}
            value={text ?? format.format(value)}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setText(event.target.value)}
            onBlur={commitText}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              } else if (event.key === 'Escape' && text !== null) {
                event.stopPropagation();
                setText(null);
              } else {
                handleArrows(event);
              }
            }}
            className="min-w-0 bg-transparent py-0.5 pl-1.5 pr-0.5 text-right outline-none"
          />
          <span aria-hidden="true" className="text-ds-text-label">%</span>
        </label>
      </div>
      <input
        ref={slider}
        type="range"
        aria-label={name}
        aria-valuetext={`${format.format(value)}%`}
        min={min}
        max={max}
        step="any"
        value={value}
        style={{ '--slider-pct': sliderPct } as React.CSSProperties}
        onChange={(event) => commitValue(Number(event.target.value))}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && drag.current) {
            cancelDrag();
            return;
          }
          handleArrows(event);
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary || drag.current) return;
          event.preventDefault();
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX };
        }}
        className="studio-slider studio-framing-slider block touch-none"
      />
    </div>
  );
}
