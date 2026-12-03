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

const ghostIconClass = 'studio-press flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#A1A1AA] hover:bg-[#1E1E22] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] disabled:opacity-40 cursor-pointer';
const optionClass = 'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#222226] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] disabled:opacity-40 cursor-pointer transition-colors';
const confirmButtonClass = 'flex h-7 items-center justify-center rounded-md border border-[#2E2E34] px-2.5 text-xs font-medium text-[#E4E4E7] hover:bg-[#222226] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer transition-colors';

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
    <section aria-label="Telas" className="relative z-30 flex min-w-0 shrink-0 items-center gap-1.5 border-b border-[#1F1F23] bg-[#0D0D0F] px-3 py-1.5 select-none">
      <div ref={list} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5" aria-label="Telas do projeto">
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
            className="h-7 w-36 shrink-0 rounded-md border border-[#52525B] bg-[#18181B] px-2.5 text-xs text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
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
            className="studio-press h-7 max-w-40 shrink-0 truncate rounded-md px-2.5 text-xs text-[#8E8E93] hover:bg-[#18181B] hover:text-[#E4E4E7] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] aria-[current=true]:bg-[#222226] aria-[current=true]:font-medium aria-[current=true]:text-[#F4F4F5] cursor-pointer"
          >
            {screen.name}
          </button>
        ))}

        <button
          type="button"
          onClick={() => { close(); onAdd(); }}
          className={ghostIconClass}
          aria-label="Nova tela"
          title="Nova tela"
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>

      <div ref={controls} className="relative shrink-0" onKeyDown={(event) => {
        if (event.key === 'Escape' && panel) {
          event.stopPropagation();
          close(true);
        }
      }}>
        <button
          ref={trigger}
          type="button"
          className={ghostIconClass}
          aria-expanded={Boolean(panel)}
          aria-label="Opções da tela ativa"
          title="Opções da tela ativa"
          onClick={() => setPanel(panel ? undefined : 'actions')}
        >
          <Ellipsis size={15} aria-hidden="true" />
        </button>
        {panel && (
          <div className="studio-popover absolute right-0 top-full z-40 mt-1.5 w-56 rounded-lg border border-[#27272A] bg-[#18181B] p-1.5 shadow-2xl">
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
                <div className="my-1 h-px bg-[#27272A]" />
                <button type="button" className={optionClass} disabled={!active.layers.length}
                  onClick={() => { onReset(); close(true); }}>
                  <RotateCcw size={14} aria-hidden="true" /> Limpar camadas da tela
                </button>
                <button type="button" className={`${optionClass} text-[#FCA5A5]`} disabled={screens.length === 1}
                  onClick={() => setPanel('delete')}>
                  <Trash2 size={14} aria-hidden="true" /> Excluir tela
                </button>
              </>
            )}
            {panel === 'delete' && (
              <div className="space-y-3 p-2">
                <p className="break-words text-xs text-[#E4E4E7]">Excluir “{active.name}”?</p>
                <div className="flex justify-end gap-2">
                  <button autoFocus type="button" className={confirmButtonClass} onClick={() => close(true)}>Cancelar</button>
                  <button type="button" className={`${confirmButtonClass} border-[#4C1D24] text-[#FCA5A5] hover:bg-[#26171A]`}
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
