import React, { useEffect, useRef } from 'react';
import { AlertCircle, CheckCircle2, Film, FolderArchive, Image as ImageIcon, X } from 'lucide-react';
import { ExportProgressState, ProjectFormatId } from '../types';
import { getFormat, getFormatDimensionsLabel } from '../formats';

interface ExportModalProps {
  state: ExportProgressState;
  formatId: ProjectFormatId;
  onCancel: () => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  state,
  formatId,
  onCancel,
  onClose,
}) => {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.active) dialog.current?.focus();
  }, [state.active]);
  if (!state.active) return null;

  const isDone = state.progress >= 100 && !state.error;
  const hasError = Boolean(state.error);
  const format = getFormat(formatId);
  const dimensionsLabel = getFormatDimensionsLabel(formatId);

  return (
    <div
      ref={dialog}
      tabIndex={-1}
      className="studio-scrim fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        if (isDone || hasError) onClose();
        else onCancel();
      }}
    >
      <div className="studio-dialog w-full max-w-[420px] rounded-xl bg-[#141417] border border-[#27272A] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#222226]">
          <div className="flex items-center gap-2.5">
            {state.mode === 'batch' ? (
              <FolderArchive size={16} className="text-[#E4E4E7]" />
            ) : state.mode === 'video' ? (
              <Film size={16} className="text-[#E4E4E7]" />
            ) : (
              <ImageIcon size={16} className="text-[#E4E4E7]" />
            )}
            <h2
              id="export-modal-title"
              className="text-sm font-semibold text-[#F4F4F5]"
            >
              {state.mode === 'batch'
                ? `Exportando Projeto (${dimensionsLabel})`
                : state.mode === 'video'
                  ? `Exportando Vídeo (${dimensionsLabel})`
                  : 'Exportando Imagem PNG'}
            </h2>
          </div>

          {(isDone || hasError) && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-[#A1A1AA] hover:bg-[#222226] hover:text-[#F4F4F5] transition-colors"
              aria-label="Fechar"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {hasError ? (
            <div className="flex items-start gap-3 rounded-lg bg-[#1F1215] border border-[#4C1D24] p-3.5 text-xs text-[#FCA5A5]">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-[#F87171]" />
              <p className="leading-relaxed">{state.error}</p>
            </div>
          ) : (
            <>
              {state.batchProgress && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#D4D4D8]">
                  <span className="truncate font-medium">
                    Tela {state.batchProgress.current} de {state.batchProgress.total} · {state.batchProgress.screenName}
                  </span>
                  <span className="font-ui-mono text-[#8E8E93] shrink-0">
                    {state.batchProgress.current}/{state.batchProgress.total}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-[#A1A1AA] leading-snug" aria-live="polite">
                  {state.statusText}
                </span>
                <span className="font-ui-mono font-medium text-[#F4F4F5] tabular-nums shrink-0">
                  {state.progress}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={state.statusText || 'Progresso da exportação'}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={state.progress}
                className="h-2 w-full rounded-full bg-[#222226] overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-[#F4F4F5] transition-[width] duration-300 studio-ease"
                  style={{ width: `${state.progress}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#8E8E93]">
                <span>Formato: {state.formatLabel}</span>
                <span className="font-ui-mono">{format.width} × {format.height} px</span>
              </div>

              {isDone && (
                <div className="studio-panel-enter flex items-center gap-2 text-xs text-[#D4D4D8] pt-1">
                  <CheckCircle2 size={15} className="studio-pop text-[#E4E4E7]" />
                  <span>Arquivo salvo automaticamente no seu computador.</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#222226] bg-[#111113]">
          {isDone || hasError ? (
            <button
              type="button"
              onClick={onClose}
              className="studio-press px-4 py-1.5 rounded-lg bg-[#F4F4F5] text-[#09090B] text-xs font-semibold hover:bg-white cursor-pointer"
            >
              Concluir
            </button>
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="studio-press px-4 py-1.5 rounded-lg bg-[#222226] text-[#E4E4E7] text-xs font-medium hover:bg-[#2E2E34] cursor-pointer"
            >
              Cancelar exportação
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
