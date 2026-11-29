import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditorStore } from './store/useEditorStore';
import { useWorkspace, type WorkspaceController } from './store/useWorkspace';
import { readMedia, writeMedia } from './store/workspaceData';
import { AuthScreen, primaryButton } from './auth/AuthScreen';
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

type AppProps = {
  userId: string;
  offline: boolean;
  canSync: boolean;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
  signOutError?: string;
};

export default function App(props: AppProps) {
  const workspace = useWorkspace(props.userId, props.canSync && !props.offline);
  if (!workspace.data) {
    return (
      <AuthScreen title={workspace.storageError ? 'Armazenamento local indisponível' : 'Abrindo editor…'}>
        {workspace.storageError && <button type="button" className={primaryButton} onClick={workspace.retryLoad}>Tentar novamente</button>}
      </AuthScreen>
    );
  }
  return <WorkspaceEditor {...props} workspace={{ ...workspace, data: workspace.data }} />;
}

function WorkspaceEditor({ userId, offline, canSync, onSignOut, signingOut, signOutError, workspace }: AppProps & {
  workspace: WorkspaceController;
}) {
  const store = useEditorStore(workspace);
  const artboardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const reattachInput = useRef<HTMLInputElement>(null);
  const [mediaError, setMediaError] = useState<string>();
  const [mediaVersion, setMediaVersion] = useState(0);
  const [attachment, setAttachment] = useState<{ id: string; url: string; name: string | null }>();

  const storedBackground = store.doc.background;
  const localMediaId = storedBackground.localMediaId;
  useEffect(() => {
    if (!localMediaId) return;
    let stopped = false;
    let objectUrl: string | undefined;
    void readMedia(userId, localMediaId).then((media) => {
      if (stopped) return;
      if (media) {
        objectUrl = URL.createObjectURL(media.file);
        setAttachment({ id: localMediaId, url: objectUrl, name: media.name });
      } else {
        setAttachment(undefined);
      }
    }).catch(() => { if (!stopped) setMediaError('Não foi possível ler a mídia neste navegador.'); });
    return () => {
      stopped = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [userId, localMediaId, mediaVersion]);

  const activeAttachment = attachment?.id === localMediaId ? attachment : undefined;
  const background = activeAttachment
    ? { ...storedBackground, mediaUrl: activeAttachment.url, mediaName: activeAttachment.name }
    : storedBackground;
  const missingMedia = !!localMediaId && !activeAttachment;
  const document = { ...store.doc, background };

  async function selectMedia(file: File, type: 'image' | 'video', reattach = false) {
    setMediaError(undefined);
    const formats = type === 'image' ? /\.(jpe?g|png|webp)$/i : /\.(mp4|webm|mov)$/i;
    if (!file.size || (!file.type.startsWith(type + '/') && !formats.test(file.name))) {
      setMediaError('Selecione um arquivo de ' + (type === 'image' ? 'imagem' : 'vídeo') + ' compatível.');
      return;
    }
    const id = reattach && missingMedia && storedBackground.type === type ? localMediaId! : crypto.randomUUID();
    try {
      await writeMedia(userId, id, { file, name: file.name });
      if (reattach && id === localMediaId) {
        setMediaVersion((version) => version + 1);
      } else {
        store.updateBackground({
          type, localMediaId: id, mediaUrl: null, mediaName: null,
          scale: 1, offsetX: 0, offsetY: 0, overlayOpacity: 0.25,
        });
      }
    } catch {
      setMediaError('Não foi possível guardar a mídia neste navegador.');
    }
  }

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
    background.type === 'video' && Boolean(background.mediaUrl);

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
    if (missingMedia) {
      void store.setActiveTab('media');
      setExportState({ ...INITIAL_EXPORT_STATE, active: true, error: 'Selecione a mídia original ou escolha outro fundo antes de exportar.' });
      return;
    }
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
        background,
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
  }, [store, background, missingMedia]);

  const handleExportVideo = useCallback(async () => {
    if (missingMedia) {
      void store.setActiveTab('media');
      setExportState({ ...INITIAL_EXPORT_STATE, active: true, error: 'Selecione a mídia original ou escolha outro fundo antes de exportar.' });
      return;
    }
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
        background,
        signal: controller.signal,
        onProgress: (progress, statusText, formatLabel) => {
          setExportState((prev) => ({
            ...prev,
            progress,
            statusText,
            formatLabel: formatLabel ?? prev.formatLabel,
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
  }, [hasVideoBackground, store, background, missingMedia]);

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
        hasVideoBackground={background.type === 'video'}
        isExporting={exportState.active}
        onExportPng={handleExportPng}
        onExportVideo={handleExportVideo}
        onSignOut={onSignOut}
        signingOut={signingOut}
        signOutError={signOutError}
      />

      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-800 bg-[#111113] px-4 py-1.5 text-xs text-zinc-300">
        <span role="status">
          {workspace.storageError ? 'Falha no salvamento neste navegador'
          : workspace.localWrites ? 'Salvando neste navegador…'
            : offline ? 'Sem conexão · Salvo neste navegador'
              : workspace.syncError ? 'Salvo neste navegador · Sincronização pendente'
                : workspace.hasSynced && !workspace.data.draft && !workspace.data.pending.length ? 'Sincronizado'
                  : 'Salvo neste navegador'}
        </span>
        {workspace.storageError && <button type="button" className="underline underline-offset-4" onClick={store.retryDocument}>Tentar salvar o rascunho novamente</button>}
        {mediaError && <span role="alert" className="text-red-300">{mediaError}</span>}
        {missingMedia && (
          <>
            <span>A mídia deste fundo não está disponível neste navegador.</span>
            <input ref={reattachInput} type="file" className="hidden"
              accept={storedBackground.type === 'video' ? 'video/mp4,video/webm,video/quicktime,.mov' : 'image/jpeg,image/png,image/webp'}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void selectMedia(file, storedBackground.type === 'video' ? 'video' : 'image', true);
                event.currentTarget.value = '';
              }} />
            <button type="button" className="underline underline-offset-4" onClick={() => reattachInput.current?.click()}>Selecionar mídia</button>
          </>
        )}
        {workspace.data.conflict && (
          <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-amber-200">
            <span role="status">Há outra edição na sua conta. Seu rascunho está salvo neste navegador.</span>
            <button type="button" disabled={!canSync || workspace.choosingVersion} className="underline underline-offset-4 disabled:opacity-50"
              onClick={() => void workspace.chooseDocument(workspace.data.conflict!.revision, false)}>Usar a versão da conta</button>
            <button type="button" disabled={!canSync || workspace.choosingVersion} className="underline underline-offset-4 disabled:opacity-50"
              onClick={() => void workspace.chooseDocument(workspace.data.conflict!.revision, true)}>Usar minha edição</button>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar
          activeTab={store.activeTab}
          onChangeTab={store.setActiveTab}
          background={background}
          onUpdateBackground={store.updateBackground}
          onSelectMedia={selectMedia}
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
          doc={document}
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
          doc={document}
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
