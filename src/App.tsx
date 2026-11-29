import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditorStore } from './store/useEditorStore';
import { Topbar } from './components/Topbar';
import { Sidebar } from './components/Sidebar';
import { CanvasStage } from './components/CanvasStage';
import { Inspector } from './components/Inspector';
import { ExportModal } from './components/ExportModal';
import { ExportProgressState, LayerWidth } from './types';
import {
  exportStageAsPng,
  exportStageAsVideo,
  getPreferredVideoMime,
} from './utils/exporter';

function isTypingInField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

const INITIAL_EXPORT_STATE: ExportProgressState = {
  active: false,
  mode: 'png',
  progress: 0,
  statusText: '',
  formatLabel: 'PNG',
  error: null,
};

export default function App({ userId, onSignOut, signingOut, signOutError }: {
  userId: string;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
  signOutError?: string;
}) {
  const store = useEditorStore(userId);
  const artboardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [effectiveScale, setEffectiveScale] = useState(0.38);
  const [selectedWidth, setSelectedWidth] = useState<LayerWidth | null>(null);
  const reportSelectedWidth = useCallback((next: LayerWidth | null) => {
    setSelectedWidth((previous) => previous?.id === next?.id && previous?.width === next?.width
      && previous?.minWidth === next?.minWidth
      ? previous
      : next);
  }, []);
  const [exportState, setExportState] = useState<ExportProgressState>(
    INITIAL_EXPORT_STATE
  );

  const hasVideoBackground =
    store.doc.background.type === 'video' && Boolean(store.doc.background.mediaUrl);

  useEffect(() => () => exportAbortRef.current?.abort(), []);

  // PC-First Keyboard Shortcuts (disabled while typing in inputs/textareas)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingInField(e.target)) return;

      const isMod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Undo: Ctrl+Z / Cmd+Z
      if (isMod && !e.shiftKey && key === 'z') {
        e.preventDefault();
        store.undo();
        return;
      }

      // Redo: Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y / Cmd+Y
      if ((isMod && e.shiftKey && key === 'z') || (isMod && key === 'y')) {
        e.preventDefault();
        store.redo();
        return;
      }

      // Duplicate: Ctrl+D / Cmd+D
      if (isMod && key === 'd') {
        if (store.selectedLayerId) {
          e.preventDefault();
          store.duplicateLayer(store.selectedLayerId);
        }
        return;
      }

      // Escape: clear selection/editing
      if (e.key === 'Escape') {
        store.setEditingLayerId(null);
        store.setSelectedLayerId(null);
        return;
      }

      if (!store.selectedLayerId) return;

      // Delete / Backspace: remove selected layer
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        store.deleteLayer(store.selectedLayerId);
        return;
      }

      // Arrow keys: move 2px (Shift + Arrow: 20px)
      const step = e.shiftKey ? 20 : 2;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        store.nudgeLayer(store.selectedLayerId, 0, -step);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        store.nudgeLayer(store.selectedLayerId, 0, step);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        store.nudgeLayer(store.selectedLayerId, -step, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        store.nudgeLayer(store.selectedLayerId, step, 0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    store.selectedLayerId,
    store.undo,
    store.redo,
    store.duplicateLayer,
    store.deleteLayer,
    store.nudgeLayer,
    store.setEditingLayerId,
    store.setSelectedLayerId,
  ]);

  const handleExportPng = useCallback(async () => {
    if (!artboardRef.current) return;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    store.setEditingLayerId(null);

    setExportState({
      active: true,
      mode: 'png',
      progress: 35,
      statusText: 'Carregando fontes e gerando 1080×1920...',
      formatLabel: 'PNG',
      error: null,
    });

    try {
      await exportStageAsPng(
        artboardRef.current,
        store.doc.background,
        videoRef.current,
        controller.signal
      );
      setExportState({
        active: true,
        mode: 'png',
        progress: 100,
        statusText: 'story-design.png gerado com sucesso!',
        formatLabel: 'PNG',
        error: null,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setExportState((prev) => ({
        ...prev,
        progress: 0,
        error:
          err instanceof Error
            ? err.message
            : 'Falha ao exportar a imagem PNG. Tente novamente.',
      }));
    } finally {
      exportAbortRef.current = null;
    }
  }, [store]);

  const handleExportVideo = useCallback(async () => {
    if (!artboardRef.current || !videoRef.current || !hasVideoBackground) return;
    store.setEditingLayerId(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;
    const { label } = getPreferredVideoMime();

    setExportState({
      active: true,
      mode: 'video',
      progress: 4,
      statusText: 'Preparando composição de vídeo...',
      formatLabel: label,
      error: null,
    });

    try {
      await exportStageAsVideo({
        artboardEl: artboardRef.current,
        videoEl: videoRef.current,
        background: store.doc.background,
        signal: controller.signal,
        onProgress: (progress, statusText) => {
          setExportState((prev) => ({
            ...prev,
            progress,
            statusText,
          }));
        },
      });
      if (controller.signal.aborted) {
        setExportState(INITIAL_EXPORT_STATE);
      }
    } catch (err) {
      setExportState((prev) => ({
        ...prev,
        progress: 0,
        error:
          err instanceof Error
            ? err.message
            : 'Não foi possível concluir a exportação do vídeo.',
      }));
    } finally {
      exportAbortRef.current = null;
    }
  }, [hasVideoBackground, store]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
    setExportState(INITIAL_EXPORT_STATE);
  }, []);

  const handleCloseExportModal = useCallback(() => {
    setExportState(INITIAL_EXPORT_STATE);
  }, []);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#09090B] text-[#F4F4F5]">
      <Topbar
        projectName={store.doc.projectName}
        onChangeProjectName={store.setProjectName}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        onUndo={store.undo}
        onRedo={store.redo}
        zoomMode={store.zoomMode}
        effectiveScale={effectiveScale}
        onChangeZoom={store.setZoomMode}
        showSafeArea={store.showSafeArea}
        onToggleSafeArea={() => store.setShowSafeArea((v) => !v)}
        hasVideoBackground={hasVideoBackground}
        isExporting={exportState.active}
        onExportPng={handleExportPng}
        onExportVideo={handleExportVideo}
        onSignOut={onSignOut}
        signingOut={signingOut}
        signOutError={signOutError}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar
          activeTab={store.activeTab}
          onChangeTab={store.setActiveTab}
          background={store.doc.background}
          onUpdateBackground={store.updateBackground}
          onAddText={store.addTextLayer}
          onAddWidget={store.addWidgetLayer}
          onApplyTemplate={store.applyTemplate}
          customTemplates={store.customTemplates}
          onSaveTemplate={store.saveCurrentAsTemplate}
          onDeleteTemplate={store.deleteCustomTemplate}
          favorites={store.favorites}
          onInsertFavorite={store.insertFavorite}
          onRemoveFavorite={store.removeFavorite}
        />

        <CanvasStage
          doc={store.doc}
          selectedLayerId={store.selectedLayerId}
          editingLayerId={store.editingLayerId}
          zoomMode={store.zoomMode}
          showSafeArea={store.showSafeArea}
          isExporting={exportState.active}
          artboardRef={artboardRef}
          videoRef={videoRef}
          onEffectiveScaleChange={setEffectiveScale}
          onSelectedWidthChange={reportSelectedWidth}
          onSelectLayer={store.setSelectedLayerId}
          onStartEditing={store.setEditingLayerId}
          onUpdateLayer={store.updateLayer}
          onRecordSnapshot={store.recordSnapshot}
        />

        <Inspector
          doc={store.doc}
          selectedLayer={store.selectedLayer}
          selectedWidth={selectedWidth?.id === store.selectedLayerId ? selectedWidth : undefined}
          onSaveFavorite={store.saveFavorite}
          onSelectLayer={store.setSelectedLayerId}
          onUpdateBackground={store.updateBackground}
          onUpdateLayer={store.updateLayer}
          onRecordSnapshot={store.recordSnapshot}
          onMoveLayerOrder={store.moveLayerOrder}
          onDuplicateLayer={store.duplicateLayer}
          onDeleteLayer={store.deleteLayer}
          onToggleVisibility={store.toggleLayerVisibility}
          onToggleLock={store.toggleLayerLock}
        />
      </div>

      <ExportModal
        state={exportState}
        onCancel={handleCancelExport}
        onClose={handleCloseExportModal}
      />
    </div>
  );
}
