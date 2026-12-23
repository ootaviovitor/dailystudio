import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEditorStore } from './store/useEditorStore';
import { useWorkspace, type WorkspaceController } from './store/useWorkspace';
import { readMedia, writeMedia } from './store/workspaceData';
import { AuthScreen, primaryButton } from './auth/AuthScreen';
import { Topbar } from './components/Topbar';
import { ProjectsLibrary } from './components/ProjectsLibrary';
import { ScreenBar } from './components/ScreenBar';
import { Sidebar } from './components/Sidebar';
import { CanvasStage } from './components/CanvasStage';
import { Inspector } from './components/Inspector';
import { ExportStageHost } from './components/ExportStageHost';
import { ExportModal } from './components/ExportModal';
import { PhoneUploadModal } from './components/PhoneUploadModal';
import type { AccountProfile, BackgroundConfig, ExportProgressState, LayerWidth, ProjectFormatId, StoryScreen } from './types';
import { getFormatDimensionsLabel } from './formats';
import type { StudioDragItem } from './utils/studioDrag';
import {
  computeBatchWeightedProgress,
  exportFileBase,
  formatBatchZipBase,
  getDefaultVideoExportLabel,
} from './utils/videoExportHelpers';
import { measureLayerBounds, type Alignment } from './utils/layerAlignment';
import { getBackgroundGeometry, type FramingGesture, type FramingPatch, type MediaSize } from './utils/backgroundFraming';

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
  batchProgress: null,
};

type AppProps = {
  userId: string;
  profile: AccountProfile;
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
  return <WorkspaceShell {...props} workspace={{ ...workspace, data: workspace.data }} />;
}

function WorkspaceShell({ userId, canSync, offline, ...props }: AppProps & { workspace: WorkspaceController }) {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const activeProject = props.workspace.activeEntry;
  const canEdit = Boolean(
    activeProject
    && activeProject.document.archivedAt === null
    && props.workspace.data.activeProjectId === activeProject.document.id
  );
  if (!canEdit || libraryOpen) {
    return (
      <ProjectsLibrary
        account={userId}
        workspace={props.workspace}
        profile={props.profile}
        offline={offline}
        canClose={canEdit && libraryOpen}
        onClose={() => setLibraryOpen(false)}
        onSignOut={props.onSignOut}
        signingOut={props.signingOut}
        signOutError={props.signOutError}
      />
    );
  }
  return (
    <WorkspaceEditor
      key={activeProject!.document.id}
      userId={userId}
      canSync={canSync}
      offline={offline}
      {...props}
      onOpenProjects={() => setLibraryOpen(true)}
    />
  );
}

function WorkspaceEditor({
  userId, profile, offline, canSync, onSignOut, signingOut, signOutError, workspace, onOpenProjects,
}: AppProps & {
  workspace: WorkspaceController;
  onOpenProjects: () => void;
}) {
  const activeEntry = workspace.data.projects[workspace.data.activeProjectId ?? ''];
  if (!activeEntry) throw new Error('Active project is missing');
  const store = useEditorStore(workspace, userId, activeEntry.document.id, activeEntry.document);
  const formatId = store.project.formatId;
  const dimensionsLabel = getFormatDimensionsLabel(formatId);
  const artboardRef = useRef<HTMLDivElement>(null);
  const exportArtboardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const reattachInput = useRef<HTMLInputElement>(null);
  const [mediaError, setMediaError] = useState<{ screenId: string; message: string }>();
  const [mediaVersions, setMediaVersions] = useState<Record<string, number>>({});
  const [attachment, setAttachment] = useState<{
    id: string; version: number; url?: string; name?: string | null; error?: string;
  }>();
  const [exportStage, setExportStage] = useState<{
    mountKey: string;
    screen: StoryScreen;
    background: BackgroundConfig;
  } | null>(null);
  const stageMountWaiterRef = useRef<{
    mountKey: string;
    resolve: (el: HTMLDivElement) => void;
  } | null>(null);
  const [exportJob, setExportJob] = useState<{
    id: symbol;
    userId: string;
    formatId: ProjectFormatId;
    projectName: string;
    activeScreenId: string;
    mode: 'png' | 'video' | 'batch-auto' | 'batch-png';
    screens: StoryScreen[];
    activeScreenIndex: number;
    filename: string;
    background: BackgroundConfig;
    controller: AbortController;
  } | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [phoneUploadOpen, setPhoneUploadOpen] = useState(false);
  const [backgroundPreview, setBackgroundPreview] = useState<Partial<BackgroundConfig> | null>(null);
  const [backgroundMediaSize, setBackgroundMediaSize] = useState<{ key: string; size: MediaSize }>();
  const [videoDurationMeta, setVideoDurationMeta] = useState<{ key: string; duration: number }>();
  const [movingBackground, setMovingBackground] = useState(false);
  const [framingDraft, setFramingDraft] = useState<{ key: string; patch: FramingPatch } | null>(null);
  const [exportState, setExportState] = useState(INITIAL_EXPORT_STATE);
  const activeFramingGesture = useRef<symbol | null>(null);
  const [draggingItem, setDraggingItem] = useState<StudioDragItem | null>(null);
  const latestUpload = useRef(new Map<string, symbol>());

  const storedBackground = store.doc.background;
  const localMediaId = storedBackground.localMediaId;
  const mediaVersion = localMediaId ? mediaVersions[localMediaId] ?? 0 : 0;
  useLayoutEffect(() => {
    setAttachment(undefined);
    if (!localMediaId) return;
    let stopped = false;
    let objectUrl: string | undefined;
    void readMedia(userId, localMediaId).then((media) => {
      if (stopped) return;
      if (media) {
        objectUrl = URL.createObjectURL(media.file);
        setAttachment({ id: localMediaId, version: mediaVersion, url: objectUrl, name: media.name });
      } else {
        setAttachment({ id: localMediaId, version: mediaVersion });
      }
    }).catch(() => {
      if (!stopped) setAttachment({ id: localMediaId, version: mediaVersion, error: 'Não foi possível ler a mídia neste navegador.' });
    });
    return () => {
      stopped = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [userId, localMediaId, mediaVersion]);

  const activeAttachment = attachment?.id === localMediaId && attachment?.version === mediaVersion ? attachment : undefined;
  const background = activeAttachment?.url
    ? { ...storedBackground, mediaUrl: activeAttachment.url, mediaName: activeAttachment.name ?? null }
    : storedBackground;
  const loadingMedia = !!localMediaId && !activeAttachment;
  const missingMedia = !!localMediaId && !!activeAttachment && !activeAttachment.url;
  const activeBackgroundPreview = !exportJob ? backgroundPreview : null;
  const previewedBackground = activeBackgroundPreview
    ? { ...background, ...activeBackgroundPreview }
    : background;
  const mediaKey = previewedBackground.mediaUrl
    ? `${store.doc.id}:${previewedBackground.type}:${previewedBackground.mediaUrl}` : '';
  const mediaSize = mediaKey && backgroundMediaSize?.key === mediaKey ? backgroundMediaSize.size : undefined;
  const videoDuration = mediaKey && videoDurationMeta?.key === mediaKey ? videoDurationMeta.duration : undefined;
  const hasLayerSelection = store.selectedLayerIds.length > 0;
  const isPreviewingBackground = Boolean(activeBackgroundPreview);
  const canFrame = Boolean(mediaSize) && !isPreviewingBackground && !exportState.active && !hasLayerSelection;
  const framedBackground = canFrame && framingDraft?.key === mediaKey
    ? { ...previewedBackground, ...framingDraft.patch }
    : previewedBackground;
  const geometry = mediaSize ? getBackgroundGeometry(framedBackground, mediaSize, formatId) : undefined;
  const document = { ...store.doc, background: previewedBackground };
  const activeMediaError = (mediaError?.screenId === store.doc.id ? mediaError.message : undefined) ?? activeAttachment?.error;

  const cancelFramingGesture = useCallback(() => {
    activeFramingGesture.current = null;
    setFramingDraft(null);
  }, []);

  const exitBackgroundMove = useCallback(() => {
    cancelFramingGesture();
    setMovingBackground(false);
  }, [cancelFramingGesture]);

  useLayoutEffect(() => {
    exitBackgroundMove();
  }, [mediaKey, isPreviewingBackground, exportState.active, hasLayerSelection, exitBackgroundMove]);

  function reportBackgroundMediaSize(size: MediaSize) {
    setBackgroundMediaSize((previous) => previous?.key === mediaKey && previous.size.width === size.width
      && previous.size.height === size.height ? previous : { key: mediaKey, size });
  }

  function commitFraming(patch: FramingPatch, screen = store.doc) {
    cancelFramingGesture();
    const changed = (['scale', 'offsetX', 'offsetY'] as const).some((key) => {
      const value = patch[key];
      return value !== undefined && Math.abs(value - screen.background[key]) > 1e-8;
    });
    if (changed) store.updateBackground(patch, true, screen.id, screen.background);
  }

  function beginFramingGesture(): FramingGesture {
    const screen = store.doc;
    const id = Symbol();
    cancelFramingGesture();
    activeFramingGesture.current = id;
    return {
      preview(patch) {
        if (activeFramingGesture.current === id) setFramingDraft({ key: mediaKey, patch });
      },
      commit(patch) {
        if (activeFramingGesture.current === id) commitFraming(patch, screen);
      },
      cancel() {
        if (activeFramingGesture.current === id) cancelFramingGesture();
      },
    };
  }

  const handleDropStudioItem = useCallback(
    (item: StudioDragItem, position: { x: number; y: number }) => {
      setDraggingItem(null);
      if (item.kind === 'text') {
        store.addTextLayer(item.preset, position);
      } else if (item.kind === 'widget') {
        store.addWidgetLayer(item.widgetType, position);
      } else if (item.kind === 'favorite') {
        const favorite = store.favorites.find((f) => f.id === item.favoriteId);
        if (favorite) store.insertFavorite(favorite, position);
      }
    },
    [store]
  );

  const handleDropMediaFile = useCallback(
    (file: File) => {
      setDraggingItem(null);
      const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name);
      const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
      if (isVideo) void selectMedia(file, 'video');
      else if (isImage) void selectMedia(file, 'image');
    },
    [selectMedia]
  );

  async function selectMedia(file: File, type: 'image' | 'video', reattach = false): Promise<boolean> {
    const screenId = store.doc.id;
    const originalBackground = store.doc.background;
    setMediaError(undefined);
    const formats = type === 'image' ? /\.(jpe?g|png|webp)$/i : /\.(mp4|webm|mov)$/i;
    if (!file.size || (!file.type.startsWith(type + '/') && !formats.test(file.name))) {
      setMediaError({ screenId, message: 'Selecione um arquivo de ' + (type === 'image' ? 'imagem' : 'vídeo') + ' compatível.' });
      return false;
    }
    exitBackgroundMove();
    const reattachId = reattach && missingMedia && originalBackground.type === type ? originalBackground.localMediaId : undefined;
    const id = reattachId ?? crypto.randomUUID();
    const upload = Symbol();
    latestUpload.current.set(screenId, upload);
    try {
      await writeMedia(userId, id, { file, name: file.name });
      if (latestUpload.current.get(screenId) !== upload) return false;
      if (reattachId) {
        setMediaVersions((versions) => ({ ...versions, [id]: (versions[id] ?? 0) + 1 }));
      } else {
        store.updateBackground({
          type, localMediaId: id, mediaUrl: null, mediaName: null,
          imageSizing: type === 'image' ? 'fit' : undefined,
          scale: 1, offsetX: 0, offsetY: 0, overlayOpacity: 0.25,
          videoMuted: undefined, videoTrimStart: undefined, videoTrimEnd: undefined,
        }, true, screenId, originalBackground);
      }
      return true;
    } catch {
      if (latestUpload.current.get(screenId) === upload) {
        setMediaError({ screenId, message: 'Não foi possível guardar a mídia neste navegador.' });
      }
      return false;
    } finally {
      if (latestUpload.current.get(screenId) === upload) latestUpload.current.delete(screenId);
    }
  }

  async function duplicateScreen(screen: StoryScreen) {
    setMediaError(undefined);
    const mediaId = screen.background.localMediaId;
    if (!mediaId) {
      store.duplicateScreen(screen);
      return;
    }
    setDuplicating(true);
    try {
      const copyId = crypto.randomUUID();
      const media = await readMedia(userId, mediaId);
      if (media) await writeMedia(userId, copyId, media);
      store.duplicateScreen(screen, copyId);
    } catch {
      setMediaError({ screenId: screen.id, message: 'Não foi possível copiar a mídia desta tela.' });
    } finally {
      setDuplicating(false);
    }
  }

  function alignLayers(alignment: Alignment) {
    if (!artboardRef.current) return;
    store.alignLayers(alignment, measureLayerBounds(artboardRef.current, store.doc.layers));
  }

  const [effectiveScale, setEffectiveScale] = useState(0.38);
  const [selectedWidth, setSelectedWidth] = useState<LayerWidth | null>(null);
  const reportSelectedWidth = useCallback((next: LayerWidth | null) => {
    setSelectedWidth((previous) => previous?.id === next?.id && previous?.width === next?.width
      && previous?.minWidth === next?.minWidth
      ? previous
      : next);
  }, []);
  const hasVideoBackground =
    background.type === 'video' && Boolean(background.mediaUrl);

  useEffect(() => () => exportAbortRef.current?.abort(), []);
  useEffect(() => {
    setBackgroundPreview(null);
  }, [store.doc.id]);

  // PC-First Keyboard Shortcuts (disabled while typing in inputs/textareas)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (movingBackground || activeFramingGesture.current)) {
        e.preventDefault();
        exitBackgroundMove();
        return;
      }
      if (exportState.active || isTypingInField(e.target)) return;

      const isMod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Undo: Ctrl+Z / Cmd+Z
      if (isMod && !e.shiftKey && key === 'z') {
        e.preventDefault();
        cancelFramingGesture();
        store.undo();
        return;
      }

      // Redo: Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y / Cmd+Y
      if ((isMod && e.shiftKey && key === 'z') || (isMod && key === 'y')) {
        e.preventDefault();
        cancelFramingGesture();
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
    exportState.active,
    movingBackground,
    exitBackgroundMove,
    cancelFramingGesture,
    store.selectedLayerId,
    store.undo,
    store.redo,
    store.duplicateLayer,
    store.deleteLayer,
    store.nudgeLayer,
    store.setEditingLayerId,
    store.setSelectedLayerId,
  ]);

  useLayoutEffect(() => {
    const waiter = stageMountWaiterRef.current;
    const el = exportArtboardRef.current;
    if (waiter && exportStage?.mountKey === waiter.mountKey && el) {
      stageMountWaiterRef.current = null;
      waiter.resolve(el);
    }
  }, [exportStage]);

  const mountExportStageForScreen = useCallback((
    screen: StoryScreen,
    resolvedBackground: BackgroundConfig,
    mountKey: string,
    signal: AbortSignal,
  ): Promise<HTMLDivElement> => {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      const onAbort = () => {
        if (stageMountWaiterRef.current?.mountKey === mountKey) {
          stageMountWaiterRef.current = null;
        }
        reject(signal.reason);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      stageMountWaiterRef.current = {
        mountKey,
        resolve: (el) => {
          signal.removeEventListener('abort', onAbort);
          resolve(el);
        },
      };
      setExportStage({ mountKey, screen, background: resolvedBackground });
    });
  }, []);

  useEffect(() => {
    if (!exportJob) return;
    const {
      id,
      userId: jobUserId,
      formatId: jobFormatId,
      projectName: jobProjectName,
      activeScreenId,
      mode,
      screens: jobScreens,
      filename,
      background: jobBackground,
      controller,
    } = exportJob;
    const video = videoRef.current;
    const imageEl = artboardRef.current?.querySelector<HTMLImageElement>('[data-export-background="true"] img');

    void (async () => {
      try {
        if (mode === 'batch-auto' || mode === 'batch-png') {
          const totalScreens = jobScreens.length;
          const missingScreens: string[] = [];
          const cachedMedia = new Map<string, { file: Blob; name: string | null }>();

          setExportState((prev) => ({
            ...prev,
            progress: 2,
            statusText: 'Verificando mídias do projeto…',
            formatLabel: 'ZIP',
            batchProgress: null,
          }));

          for (const screen of jobScreens) {
            controller.signal.throwIfAborted();
            const mediaId = screen.background.localMediaId;
            if (!mediaId || cachedMedia.has(mediaId)) continue;
            const media = await readMedia(jobUserId, mediaId);
            controller.signal.throwIfAborted();
            if (!media?.file) {
              missingScreens.push(screen.name);
            } else {
              cachedMedia.set(mediaId, { file: media.file, name: media.name });
            }
          }

          if (missingScreens.length > 0) {
            throw new Error(
              `Reconecte a mídia local antes de exportar o projeto nas telas: ${missingScreens.join(', ')}.`,
            );
          }

          const [{ renderStageAsPngBlob, renderStageAsVideoBlob, triggerBlobDownload }, { buildZipBlob }] =
            await Promise.all([
              import('./utils/exporter'),
              import('./utils/zipArchive'),
            ]);
          controller.signal.throwIfAborted();

          const zipEntries: Array<{ filename: string; blob: Blob }> = [];

          for (let i = 0; i < totalScreens; i++) {
            controller.signal.throwIfAborted();
            const screen = jobScreens[i]!;
            const isActiveScreen = screen.id === activeScreenId;
            const mediaId = screen.background.localMediaId;
            const storedMedia = mediaId ? cachedMedia.get(mediaId) : undefined;
            const tempObjectUrl = storedMedia ? URL.createObjectURL(storedMedia.file) : null;

            const screenBackground: BackgroundConfig = tempObjectUrl
              ? { ...screen.background, mediaUrl: tempObjectUrl, mediaName: storedMedia?.name ?? null }
              : screen.background;

            try {
              const stepBaseProgress = computeBatchWeightedProgress(i, totalScreens, 2);
              setExportState((prev) => ({
                ...prev,
                progress: stepBaseProgress,
                statusText: `Preparando ${screen.name}…`,
                formatLabel: mode === 'batch-auto' && screenBackground.type === 'video' ? 'MP4' : 'PNG',
                batchProgress: { current: i + 1, total: totalScreens, screenName: screen.name },
              }));

              const exportArtboard = await mountExportStageForScreen(
                screen,
                screenBackground,
                `${screen.id}:batch:${i}`,
                controller.signal,
              );
              controller.signal.throwIfAborted();

              const screenBase = exportFileBase(jobProjectName, screen.name, i);
              if (mode === 'batch-auto' && screenBackground.type === 'video') {
                const artifact = await renderStageAsVideoBlob({
                  artboardEl: exportArtboard,
                  videoEl: isActiveScreen ? video : null,
                  videoBlob: storedMedia?.file ?? null,
                  background: screenBackground,
                  formatId: jobFormatId,
                  signal: controller.signal,
                  onProgress: (screenPercent, statusText, formatLabel) => {
                    if (controller.signal.aborted) return;
                    setExportState((prev) => ({
                      ...prev,
                      progress: computeBatchWeightedProgress(i, totalScreens, screenPercent),
                      statusText,
                      formatLabel: formatLabel ?? prev.formatLabel,
                      batchProgress: { current: i + 1, total: totalScreens, screenName: screen.name },
                    }));
                  },
                });
                if (controller.signal.aborted) return;
                if (!artifact) {
                  throw new Error(`Não foi possível renderizar o vídeo da tela "${screen.name}".`);
                }
                zipEntries.push({
                  filename: `${screenBase}.${artifact.extension}`,
                  blob: artifact.blob,
                });
              } else {
                const artifact = await renderStageAsPngBlob({
                  artboardEl: exportArtboard,
                  background: screenBackground,
                  formatId: jobFormatId,
                  videoEl: null,
                  videoBlob: storedMedia?.file ?? null,
                  imageEl: isActiveScreen ? imageEl : null,
                  signal: controller.signal,
                });
                controller.signal.throwIfAborted();
                zipEntries.push({
                  filename: `${screenBase}.png`,
                  blob: artifact.blob,
                });
              }
            } finally {
              if (tempObjectUrl) URL.revokeObjectURL(tempObjectUrl);
            }
          }

          controller.signal.throwIfAborted();
          setExportState((prev) => ({
            ...prev,
            progress: 97,
            statusText: `Empacotando ${totalScreens} telas em ZIP…`,
            formatLabel: 'ZIP',
            batchProgress: null,
          }));

          const zipBlob = await buildZipBlob(zipEntries, controller.signal);
          controller.signal.throwIfAborted();
          const zipFilename = `${formatBatchZipBase(jobProjectName)}.zip`;
          triggerBlobDownload(zipBlob, zipFilename, 30_000);
          setExportState((prev) => ({
            ...prev,
            progress: 100,
            statusText: `${zipFilename} gerado com ${totalScreens} telas!`,
            formatLabel: 'ZIP',
            batchProgress: null,
          }));
          return;
        }

        const singleScreen = jobScreens[0]!;
        const [{ exportStageAsPng, exportStageAsVideo }, exportArtboard] = await Promise.all([
          import('./utils/exporter'),
          mountExportStageForScreen(
            singleScreen,
            jobBackground,
            `${singleScreen.id}:single`,
            controller.signal,
          ),
        ]);
        controller.signal.throwIfAborted();

        if (mode === 'video') {
          await exportStageAsVideo({
            artboardEl: exportArtboard,
            videoEl: video,
            loadVideoBlob: async () => {
              if (jobBackground.localMediaId) {
                const stored = await readMedia(jobUserId, jobBackground.localMediaId);
                if (stored?.file) return stored.file;
              }
              if (jobBackground.mediaUrl) {
                const response = await fetch(jobBackground.mediaUrl, { signal: controller.signal });
                if (response.ok) return await response.blob();
              }
              return null;
            },
            background: jobBackground,
            filename,
            formatId: jobFormatId,
            signal: controller.signal,
            onProgress: (progress, statusText, formatLabel) => {
              if (!controller.signal.aborted) {
                setExportState((prev) => ({ ...prev, progress, statusText, formatLabel: formatLabel ?? prev.formatLabel }));
              }
            },
          });
        } else {
          await exportStageAsPng({
            artboardEl: exportArtboard,
            background: jobBackground,
            filename,
            formatId: jobFormatId,
            videoEl: video,
            imageEl,
            signal: controller.signal,
          });
          if (!controller.signal.aborted) {
            setExportState((prev) => ({ ...prev, progress: 100, statusText: `${filename}.png gerado com sucesso!` }));
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setExportState((prev) => ({
          ...prev,
          progress: 0,
          batchProgress: null,
          error: error instanceof Error ? error.message : 'Não foi possível concluir a exportação.',
        }));
      } finally {
        stageMountWaiterRef.current = null;
        if (exportAbortRef.current === controller) exportAbortRef.current = null;
        setExportStage(null);
        setExportJob((current) => (current?.id === id ? null : current));
      }
    })();
  }, [exportJob, mountExportStageForScreen]);

  function handleExport(mode: 'png' | 'video' | 'batch-auto' | 'batch-png') {
    const artboard = artboardRef.current;
    if (!artboard || loadingMedia || exportState.active || exportAbortRef.current) return;
    const isBatch = mode === 'batch-auto' || mode === 'batch-png';
    if (!isBatch && missingMedia) {
      void store.setActiveTab('media');
      setExportState({ ...INITIAL_EXPORT_STATE, active: true, error: 'Selecione a mídia original ou escolha outro fundo antes de exportar.' });
      return;
    }
    if (mode === 'video' && !hasVideoBackground) return;

    const screenIndex = store.project.screens.findIndex(({ id }) => id === store.doc.id);
    const filename = exportFileBase(store.project.projectName, store.doc.name, screenIndex);
    const controller = new AbortController();
    exportAbortRef.current = controller;
    exitBackgroundMove();
    store.setEditingLayerId(null);
    const jobScreens = isBatch ? [...store.project.screens] : [store.doc];
    setExportJob({
      id: Symbol(),
      userId,
      formatId,
      projectName: store.project.projectName,
      activeScreenId: store.doc.id,
      mode,
      screens: jobScreens,
      activeScreenIndex: screenIndex,
      filename,
      background,
      controller,
    });
    setExportState({
      active: true,
      mode: isBatch ? 'batch' : mode,
      progress: isBatch ? 2 : mode === 'png' ? 35 : 4,
      statusText: isBatch
        ? `Verificando mídias de ${jobScreens.length} telas…`
        : mode === 'png'
          ? `Carregando fontes e gerando ${dimensionsLabel}…`
          : 'Preparando composição de vídeo…',
      formatLabel: isBatch ? 'ZIP' : mode === 'png' ? 'PNG' : getDefaultVideoExportLabel(),
      error: null,
      batchProgress: null,
    });
  }

  const handleCloseExportModal = useCallback(() => {
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    stageMountWaiterRef.current = null;
    setExportJob(null);
    setExportStage(null);
    setExportState(INITIAL_EXPORT_STATE);
  }, []);

  const activeConflict = activeEntry.conflict;
  const hasPendingChanges = Boolean(activeEntry.draft) || workspace.data.pendingDeletions.length > 0
    || workspace.data.pending.length > 0
    || Object.values(workspace.data.projects).some((entry) => entry.draft && !entry.conflict);
  const syncState = workspace.storageError
    ? { label: 'Falha ao salvar', tone: 'error' as const }
    : workspace.localWrites
      ? { label: 'Salvando…', tone: 'saving' as const }
      : offline
        ? { label: 'Offline', tone: 'offline' as const }
        : workspace.syncError
          ? { label: 'Sync pendente', tone: 'warning' as const }
          : workspace.hasSynced && !hasPendingChanges
            ? { label: 'Sincronizado', tone: 'ok' as const }
            : { label: 'Salvo localmente', tone: 'ok' as const };

  const hasStatusAlert = Boolean(
    workspace.storageError || activeMediaError || loadingMedia || missingMedia || activeConflict
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#09090B] text-[#F4F4F5]">
      <div className="flex min-h-0 flex-1 flex-col" inert={exportState.active}>
        <Topbar
          projectName={store.project.projectName}
          formatId={formatId}
          onChangeProjectName={store.setProjectName}
          onOpenProjects={onOpenProjects}
          syncLabel={syncState.label}
          syncTone={syncState.tone}
          canUndo={store.canUndo}
          canRedo={store.canRedo}
          onUndo={() => { cancelFramingGesture(); store.undo(); }}
          onRedo={() => { cancelFramingGesture(); store.redo(); }}
          zoomMode={store.zoomMode}
          effectiveScale={effectiveScale}
          onChangeZoom={store.setZoomMode}
          showSafeArea={store.showSafeArea}
          onToggleSafeArea={() => store.setShowSafeArea((v) => !v)}
          hasVideoBackground={background.type === 'video'}
          screenCount={store.project.screens.length}
          hasAnyVideoScreen={store.project.screens.some((screen) => screen.background.type === 'video')}
          isExporting={exportState.active || loadingMedia}
          onExportPng={() => void handleExport('png')}
          onExportVideo={() => void handleExport('video')}
          onExportBatchAuto={() => void handleExport('batch-auto')}
          onExportBatchPng={() => void handleExport('batch-png')}
          profile={profile}
          onSignOut={onSignOut}
          signingOut={signingOut}
          signOutError={signOutError}
        />

        {hasStatusAlert && (
          <div className="studio-panel-enter flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-ds-divider bg-ds-elevated px-4 py-2 text-xs text-ds-text-secondary">
            {workspace.storageError && (
              <>
                <span role="alert" className="text-ds-danger-text">Falha no salvamento neste navegador.</span>
                <button type="button" className="studio-btn-secondary rounded-md px-2 py-1 text-[11px]" onClick={store.retryDocument}>
                  Tentar novamente
                </button>
              </>
            )}
            {activeMediaError && <span role="alert" className="text-ds-danger-text">{activeMediaError}</span>}
            {loadingMedia && <span role="status" className="text-ds-text-label">Carregando mídia da tela…</span>}
            {missingMedia && (
              <>
                <span className="text-ds-text-secondary">A mídia deste fundo não está disponível neste navegador.</span>
                <input ref={reattachInput} type="file" className="hidden"
                  accept={storedBackground.type === 'video' ? 'video/mp4,video/webm,video/quicktime,.mov' : 'image/jpeg,image/png,image/webp'}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) void selectMedia(file, storedBackground.type === 'video' ? 'video' : 'image', true);
                    event.currentTarget.value = '';
                  }} />
                <button type="button" className="studio-btn-secondary rounded-md px-2 py-1 text-[11px]" onClick={() => reattachInput.current?.click()}>
                  Selecionar mídia
                </button>
              </>
            )}
            {activeConflict && (
              <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-amber-200">
                <span role="status">Há outra edição deste projeto na sua conta. Seu rascunho está salvo neste navegador.</span>
                <button type="button" disabled={!canSync || workspace.choosingVersion} className="rounded-md border border-amber-400/50 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-ds-accent disabled:opacity-50 cursor-pointer"
                  onClick={() => void workspace.chooseProjectConflict(activeEntry.document.id, activeConflict.revision, false)}>Usar a versão da conta</button>
                <button type="button" disabled={!canSync || workspace.choosingVersion} className="rounded-md border border-amber-400/50 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-ds-accent disabled:opacity-50 cursor-pointer"
                  onClick={() => void workspace.chooseProjectConflict(activeEntry.document.id, activeConflict.revision, true)}>Usar minha edição</button>
              </div>
            )}
          </div>
        )}

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <Sidebar
            activeTab={store.activeTab}
            onChangeTab={store.setActiveTab}
            background={background}
            onUpdateBackground={store.updateBackground}
            onPreviewBackground={setBackgroundPreview}
            onSelectMedia={selectMedia}
            onOpenPhoneUpload={() => setPhoneUploadOpen(true)}
            onAddText={store.addTextLayer}
            onAddWidget={store.addWidgetLayer}
            onApplyTemplate={store.applyTemplate}
            customTemplates={store.customTemplates}
            onSaveTemplate={store.saveCurrentAsTemplate}
            onDeleteTemplate={store.deleteCustomTemplate}
            favorites={store.favorites}
            onInsertFavorite={store.insertFavorite}
            onRemoveFavorite={store.removeFavorite}
            onDragItemChange={setDraggingItem}
          />

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <ScreenBar
              screens={store.project.screens}
              active={store.doc}
              onSwitch={store.switchScreen}
              onAdd={store.addScreen}
              onRename={store.renameScreen}
              onDuplicate={(screen) => void duplicateScreen(screen)}
              onMove={store.moveScreen}
              onDelete={store.deleteScreen}
              onReset={store.resetScreen}
              duplicating={duplicating}
            />

            <CanvasStage
              key={store.doc.id}
              doc={{ ...document, background: framedBackground }}
              formatId={formatId}
              selectedLayerId={store.selectedLayerId}
              selectedLayerIds={store.selectedLayerIds}
              editingLayerId={store.editingLayerId}
              zoomMode={store.zoomMode}
              showSafeArea={store.showSafeArea}
              isExporting={exportState.active}
              isPreviewingBackground={isPreviewingBackground}
              draggingItem={draggingItem}
              artboardRef={artboardRef}
              videoRef={videoRef}
              backgroundRect={geometry?.rect}
              onBackgroundMediaSize={reportBackgroundMediaSize}
              onBackgroundVideoDuration={(duration) => {
                if (mediaKey) setVideoDurationMeta({ key: mediaKey, duration });
              }}
              onBeginBackgroundMove={canFrame && movingBackground ? beginFramingGesture : undefined}
              onExitBackgroundMove={exitBackgroundMove}
              onEffectiveScaleChange={setEffectiveScale}
              onSelectedWidthChange={reportSelectedWidth}
              onSelectLayer={store.setSelectedLayerId}
              onStartEditing={store.setEditingLayerId}
              onUpdateLayer={store.updateLayer}
              onRecordSnapshot={store.recordSnapshot}
              onDropStudioItem={handleDropStudioItem}
              onDropMediaFile={handleDropMediaFile}
            />
          </div>

          <Inspector
            doc={document}
            formatId={formatId}
            videoTrimContext={background.type === 'video' ? {
              duration: videoDuration,
              getCurrentTime: () => videoRef.current?.currentTime ?? 0,
              seekTo: (time) => {
                const v = videoRef.current;
                if (v) v.currentTime = time;
              },
            } : undefined}
            framing={canFrame && geometry ? {
              mediaKey,
              formatId,
              background: framedBackground,
              geometry,
              moving: movingBackground,
              onToggleMoving: () => {
                if (movingBackground) exitBackgroundMove();
                else setMovingBackground(true);
              },
              onBeginGesture: beginFramingGesture,
              onCommit: commitFraming,
            } : undefined}
            selectedLayer={store.selectedLayer}
            selectedLayerIds={store.selectedLayerIds}
            onAlignLayers={alignLayers}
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
      </div>

      {exportStage && exportJob && (
        <ExportStageHost
          key={exportStage.mountKey}
          doc={{ ...exportStage.screen, background: exportStage.background }}
          formatId={exportJob.formatId}
          artboardRef={exportArtboardRef}
        />
      )}

      <ExportModal
        state={exportState}
        formatId={formatId}
        onCancel={handleCloseExportModal}
        onClose={handleCloseExportModal}
      />

      <PhoneUploadModal
        open={phoneUploadOpen}
        userId={userId}
        onClose={() => setPhoneUploadOpen(false)}
        onFile={selectMedia}
      />
    </div>
  );
}
