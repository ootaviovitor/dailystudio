import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, Ellipsis, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { StoryScreen } from '../types';

interface ScreenBarProps {
  screens: StoryScreen[];
  active: StoryScreen;
  onSwitch: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (screen: StoryScreen) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onDelete: (id: string) => void;
  onReset: () => void;
  duplicating: boolean;
}

const actionClass = 'flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-zinc-700 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-200 disabled:opacity-40';
const optionClass = 'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-200 disabled:opacity-40';

export function ScreenBar({
  screens, active, onSwitch, onAdd, onRename, onDuplicate, onMove, onDelete, onReset, duplicating,
}: ScreenBarProps) {
  const [panel, setPanel] = useState<'actions' | 'delete'>();
  const [rename, setRename] = useState<{ id: string; name: string }>();
  const restoreCardFocus = useRef<string | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const index = screens.findIndex(({ id }) => active.id === id);

  useEffect(() => {
    const scroller = list.current;
    const selected = scroller?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!scroller || !selected) return;
    selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active.id, index, rename?.id]);

  useLayoutEffect(() => {
    const id = restoreCardFocus.current;
    if (rename || !id) return;
    list.current?.querySelector<HTMLButtonElement>(`[data-screen-id="${CSS.escape(id)}"]`)?.focus();
    restoreCardFocus.current = undefined;
  }, [rename]);

  useEffect(() => {
    if (!panel) return;
    function dismiss(event: PointerEvent) {
      if (!controls.current?.contains(event.target as Node)) setPanel(undefined);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [panel]);

  function close(restoreFocus = false) {
    setPanel(undefined);
    if (restoreFocus) trigger.current?.focus();
  }

  function startRename(screen: StoryScreen) {
    close();
    setRename({ id: screen.id, name: screen.name });
  }

  function finishRename(apply: boolean, restoreFocus = false) {
    if (!rename) return;
    const name = rename.name.trim();
    if (restoreFocus) restoreCardFocus.current = rename.id;
    if (apply && name && screens.some((screen) => screen.id === rename.id && screen.name !== name)) {
      onRename(rename.id, name);
    }
    setRename(undefined);
  }

  return (
    <section aria-label="Telas" className="relative z-30 flex min-w-0 shrink-0 items-center gap-2 border-b border-zinc-800 bg-[#111113] px-3 py-2 sm:gap-3 sm:px-4">
      <span className="shrink-0 text-xs font-semibold text-zinc-200">Telas</span>
      <div ref={list} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto p-0.5" aria-label="Telas do projeto">
        {screens.map((screen) => rename?.id === screen.id ? (
          <input
            key={screen.id}
            type="text"
            aria-label="Nome da tela"
            aria-current={screen.id === active.id}
            autoFocus
            value={rename.name}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setRename({ id: screen.id, name: event.target.value })}
            onBlur={() => finishRename(true)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
              event.preventDefault();
              event.stopPropagation();
              finishRename(event.key === 'Enter', true);
            }}
            className="h-8 w-40 shrink-0 rounded-md border border-zinc-500 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-zinc-200"
          />
        ) : (
          <button
            key={screen.id}
            type="button"
            data-screen-id={screen.id}
            aria-current={screen.id === active.id}
            title={`${screen.name} · Duplo clique para renomear`}
            onClick={() => { close(); onSwitch(screen.id); }}
            onDoubleClick={() => startRename(screen)}
            className="h-8 max-w-40 shrink-0 truncate rounded-md border border-transparent px-2.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-zinc-200 aria-[current=true]:border-zinc-700 aria-[current=true]:bg-zinc-800 aria-[current=true]:font-semibold aria-[current=true]:text-zinc-100"
          >
            {screen.name}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => { close(); onAdd(); }} className={actionClass}
        aria-label="Nova tela" title="Nova tela">
        <Plus size={15} aria-hidden="true" />
        <span className="hidden sm:inline">Nova tela</span>
      </button>
      <button type="button" disabled={!active.layers.length} onClick={onReset} className={actionClass}
        aria-label="Resetar tela" title="Resetar tela">
        <RotateCcw size={14} aria-hidden="true" />
        <span className="hidden sm:inline">Resetar tela</span>
      </button>
      <div ref={controls} className="relative shrink-0" onKeyDown={(event) => {
        if (event.key === 'Escape' && panel) {
          event.stopPropagation();
          close(true);
        }
      }}>
        <button ref={trigger} type="button" className={actionClass} aria-expanded={Boolean(panel)}
          aria-label="Opções da tela ativa" title="Opções da tela ativa"
          onClick={() => setPanel(panel ? undefined : 'actions')}>
          <Ellipsis size={15} aria-hidden="true" />
        </button>
        {panel && (
          <div className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-lg border border-zinc-700 bg-[#18181B] p-1.5 shadow-xl">
            {panel === 'actions' && (
              <>
                <button type="button" className={optionClass} onClick={() => startRename(active)}>
                  <Pencil size={14} aria-hidden="true" /> Renomear tela
                </button>
                <button type="button" className={optionClass} disabled={duplicating}
                  onClick={() => { close(true); onDuplicate(active); }}>
                  <Copy size={14} aria-hidden="true" /> {duplicating ? 'Duplicando tela…' : 'Duplicar tela'}
                </button>
                <button type="button" className={optionClass} disabled={index === 0}
                  onClick={() => { onMove(active.id, -1); close(true); }}>
                  <ArrowLeft size={14} aria-hidden="true" /> Mover para a esquerda
                </button>
                <button type="button" className={optionClass} disabled={index === screens.length - 1}
                  onClick={() => { onMove(active.id, 1); close(true); }}>
                  <ArrowRight size={14} aria-hidden="true" /> Mover para a direita
                </button>
                <button type="button" className={`${optionClass} text-red-300`} disabled={screens.length === 1}
                  onClick={() => setPanel('delete')}>
                  <Trash2 size={14} aria-hidden="true" /> Excluir tela
                </button>
              </>
            )}
            {panel === 'delete' && (
              <div className="space-y-3 p-2">
                <p className="break-words text-xs text-zinc-200">Excluir “{active.name}”?</p>
                <div className="flex justify-end gap-2">
                  <button autoFocus type="button" className={actionClass} onClick={() => close(true)}>Cancelar</button>
                  <button type="button" className={`${actionClass} text-red-300`}
                    onClick={() => { onDelete(active.id); close(true); }}>Excluir</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
