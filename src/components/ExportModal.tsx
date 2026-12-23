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
      <div className="studio-dialog studio-popover-surface w-full max-w-[420px] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-ds-divider">
          <div className="flex items-center gap-2.5">
            {state.mode === 'batch' ? (
              <FolderArchive size={16} className="text-ds-text" />
            ) : state.mode === 'video' ? (
              <Film size={16} className="text-ds-text" />
            ) : (
              <ImageIcon size={16} className="text-ds-text" />
            )}
            <h2
              id="export-modal-title"
              className="text-sm font-semibold text-ds-text"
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
              className="studio-press studio-btn-secondary flex h-7 w-7 items-center justify-center rounded-md"
              aria-label="Fechar"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {hasError ? (
            <div className="flex items-start gap-3 rounded-lg bg-ds-danger-bg border border-ds-danger-border p-3.5 text-xs text-ds-danger-text">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-ds-danger-text" />
              <p className="leading-relaxed">{state.error}</p>
            </div>
          ) : (
            <>
              {state.batchProgress && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-ds-text-secondary">
                  <span className="truncate font-medium">
                    Tela {state.batchProgress.current} de {state.batchProgress.total} · {state.batchProgress.screenName}
                  </span>
                  <span className="font-ui-mono text-ds-text-label shrink-0">
                    {state.batchProgress.current}/{state.batchProgress.total}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-ds-text-muted leading-snug" aria-live="polite">
                  {state.statusText}
                </span>
                <span className="font-ui-mono font-medium text-ds-text tabular-nums shrink-0">
                  {state.progress}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={state.statusText || 'Progresso da exportação'}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={state.progress}
                className="h-2.5 w-full rounded-full border border-ds-border-subtle bg-ds-well overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 studio-ease ${
                    isDone ? 'bg-ds-success-text' : 'bg-ds-accent'
                  }`}
                  style={{ width: `${state.progress}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-ds-text-label">
                <span>Formato: {state.formatLabel}</span>
                <span className="font-ui-mono">{format.width} × {format.height} px</span>
              </div>

              {isDone && (
                <div className="studio-panel-enter flex items-center gap-2 rounded-lg border border-ds-success-border bg-ds-success-bg px-3 py-2 text-xs text-ds-success-text">
                  <CheckCircle2 size={15} className="studio-pop shrink-0" />
                  <span>Arquivo salvo automaticamente no seu computador.</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-ds-divider bg-ds-panel">
          {isDone || hasError ? (
            <button
              type="button"
              onClick={onClose}
              className="studio-press studio-btn-primary h-9 px-4 rounded-lg text-xs"
            >
              Concluir
            </button>
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="studio-press studio-btn-secondary h-9 px-4 rounded-lg text-xs"
            >
              Cancelar exportação
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
