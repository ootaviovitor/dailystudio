import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackgroundConfig,
  DesignProject,
  FavoriteLayer,
  Layer,
  SavedTemplate,
  ScreenContent,
  StoryScreen,
  TextStylePreset,
  WidgetType,
  ZoomMode,
} from '../types';
import { getFormat } from '../formats';
import {
  createId,
  createInitialDocument,
  createTextLayer,
  createWidgetLayer,
} from '../data/presets';
import { sameProject } from './workspaceData';
import { montageContent, templateFromScreen } from './workspaceModel';
import { convertScreenContent } from '../utils/formatConversion';
import { alignLayerPositions, type Alignment, type LayerBounds } from '../utils/layerAlignment';
import type { WorkspaceController } from './useWorkspace';

const MAX_HISTORY = 50;

interface HistoryState {
  past: ScreenContent[];
  future: ScreenContent[];
}

const EMPTY_HISTORY: HistoryState = { past: [], future: [] };

export function useEditorStore(
  workspace: WorkspaceController,
  account: string,
  projectId: string,
  initialDocument: DesignProject,
) {
  const screenKey = `daily-studio-active-screen:${account}`;
  const [requestedScreenId, setRequestedScreenId] = useState(() => {
    try {
      return localStorage.getItem(screenKey);
    } catch {
      return null;
    }
  });
  const [project, setProject] = useState(initialDocument);
  const currentProject = useRef(project);
  const historyByScreen = useRef(new Map<string, HistoryState>());
  const pendingSaves = useRef(0);
  const saveQueue = useRef(Promise.resolve());
  const [settledSaves, setSettledSaves] = useState(0);
  const baseRevision = useRef(workspace.data.projects[projectId]?.revision ?? 0);
  const unsaved = useRef<{ document: DesignProject; basedOn: DesignProject; revision: number } | undefined>(undefined);

  const [selection, setSelection] = useState<string[]>([]);
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [showSafeArea, setShowSafeArea] = useState<boolean>(false);

  const doc = project.screens.find(({ id }) => id === requestedScreenId) ?? project.screens[0];
  const activeScreenId = doc.id;
  const history = historyByScreen.current.get(activeScreenId) ?? EMPTY_HISTORY;
  const selectedLayerIds = selection.filter((id) => doc.layers.some((layer) => layer.id === id));
  const selectedLayerId = selectedLayerIds.length === 1 ? selectedLayerIds[0] : null;
  const selectedLayer = doc.layers.find((layer) => layer.id === selectedLayerId) ?? null;

  useEffect(() => {
    try {
      localStorage.setItem(screenKey, activeScreenId);
    } catch {
      // Screen navigation still works without browser preferences.
    }
  }, [activeScreenId, screenKey]);

  const activeProject = workspace.data.projects[projectId];
  const activeDocument = activeProject?.document;
  const activeRevision = activeProject?.revision ?? 0;
  useEffect(() => {
    if (!activeDocument || pendingSaves.current || unsaved.current) return;
    baseRevision.current = activeRevision;
    const previous = currentProject.current;
    const next = activeDocument;
    if (sameProject(previous, next)) return;
    for (const screen of previous.screens) {
      const incoming = next.screens.find(({ id }) => id === screen.id);
      if (!incoming || JSON.stringify(montageContent(screen)) !== JSON.stringify(montageContent(incoming))) {
        historyByScreen.current.delete(screen.id);
        if (screen.id === activeScreenId) {
          setSelection([]);
          setEditingLayerId(null);
          if (!incoming) setRequestedScreenId(next.screens[0].id);
        }
      }
    }
    currentProject.current = next;
    setProject(next);
  }, [activeDocument, activeRevision, settledSaves, activeScreenId]);

  const saveDocument = workspace.saveDocument;
  const persist = useCallback((document: DesignProject, basedOn: DesignProject, revision = baseRevision.current) => {
    pendingSaves.current++;
    saveQueue.current = saveQueue.current.then(async () => {
      const base = unsaved.current?.basedOn ?? basedOn;
      const observedRevision = unsaved.current?.revision ?? revision;
      try {
        const saved = await saveDocument(projectId, document, base, observedRevision);
        unsaved.current = saved ? undefined : { document, basedOn: base, revision: observedRevision };
      } finally {
        pendingSaves.current--;
        if (!pendingSaves.current) setSettledSaves((count) => count + 1);
      }
    });
  }, [projectId, saveDocument]);

  const updateProject = useCallback((update: (project: DesignProject) => DesignProject) => {
    const previous = currentProject.current;
    const updated = update(previous);
    if (updated === previous) return;
    const projectName = updated.projectName !== previous.projectName
      ? updated.projectName
      : updated.name;
    const next: DesignProject = {
      ...updated,
      name: projectName,
      projectName,
      updatedAt: updated.updatedAt === previous.updatedAt ? Date.now() : updated.updatedAt,
    };
    currentProject.current = next;
    setProject(next);
    persist(next, previous);
  }, [persist]);

  const setSelectedLayerId = useCallback((id: string | null, extend = false) => {
    setSelection((current) => {
      if (id === null) return [];
      if (!extend) return [id];
      const layers = currentProject.current.screens.find((screen) => screen.id === activeScreenId)?.layers ?? [];
      const visible = current.filter((selectedId) => layers.some((layer) => layer.id === selectedId && layer.visible));
      return visible.includes(id) ? visible.filter((selectedId) => selectedId !== id) : [...visible, id];
    });
    setEditingLayerId((current) => !extend && current === id ? current : null);
  }, [activeScreenId]);

  const switchScreen = useCallback((id: string) => {
    if (id === activeScreenId) return;
    setRequestedScreenId(id);
    setSelection([]);
    setEditingLayerId(null);
  }, [activeScreenId]);

  const recordSnapshot = useCallback((snapshot: ScreenContent, screenId = activeScreenId) => {
    const previous = historyByScreen.current.get(screenId) ?? EMPTY_HISTORY;
    historyByScreen.current.set(screenId, {
      past: [...previous.past.slice(-(MAX_HISTORY - 1)), montageContent(snapshot)],
      future: [],
    });
  }, [activeScreenId]);

  const updateDocument = useCallback((
    update: (screen: StoryScreen) => ScreenContent,
    recordHistory = true,
    screenId = activeScreenId,
  ) => {
    updateProject((current) => {
      const screen = current.screens.find(({ id }) => id === screenId);
      if (!screen) return current;
      const next = update(screen);
      if (next === screen) return current;
      if (recordHistory) recordSnapshot(screen, screenId);
      return {
        ...current,
        screens: current.screens.map((item) => item.id === screenId
          ? { ...item, background: next.background, layers: next.layers } : item),
      };
    });
  }, [activeScreenId, recordSnapshot, updateProject]);

  const restoreHistory = useCallback((direction: 'undo' | 'redo') => {
    updateDocument((screen) => {
      const { past, future } = historyByScreen.current.get(activeScreenId) ?? EMPTY_HISTORY;
      const restored = direction === 'undo' ? past.at(-1) : future[0];
      if (!restored) return screen;
      const current = montageContent(screen);
      historyByScreen.current.set(activeScreenId, direction === 'undo' ? {
        past: past.slice(0, -1),
        future: [current, ...future.slice(0, MAX_HISTORY - 1)],
      } : {
        past: [...past.slice(-(MAX_HISTORY - 1)), current],
        future: future.slice(1),
      });
      setSelection((ids) => ids.filter((id) => restored.layers.some((layer) => layer.id === id)));
      return restored;
    }, false);
    setEditingLayerId(null);
  }, [activeScreenId, updateDocument]);

  const undo = useCallback(() => restoreHistory('undo'), [restoreHistory]);
  const redo = useCallback(() => restoreHistory('redo'), [restoreHistory]);

  const setProjectName = useCallback(
    (projectName: string) => {
      updateProject((current) => current.projectName === projectName && current.name === projectName
        ? current : { ...current, name: projectName, projectName });
    },
    [updateProject]
  );

  function addScreen() {
    const id = crypto.randomUUID();
    updateProject((current) => {
      const names = new Set(current.screens.map((screen) => screen.name));
      let number = 1;
      while (names.has(`Tela ${number}`)) number++;
      const { background, layers } = createInitialDocument();
      return { ...current, screens: [...current.screens, { id, name: `Tela ${number}`, background, layers }] };
    });
    switchScreen(id);
  }

  function renameScreen(id: string, name: string) {
    const label = name.trim();
    if (!label) return;
    updateProject((current) => ({
      ...current,
      screens: current.screens.map((screen) => screen.id === id ? { ...screen, name: label } : screen),
    }));
  }

  function duplicateScreen(source: StoryScreen, localMediaId?: string) {
    const copy = structuredClone(source);
    copy.id = crypto.randomUUID();
    copy.name = `${source.name} (cópia)`;
    if (localMediaId) copy.background.localMediaId = localMediaId;
    copy.layers = copy.layers.map((layer) => ({
      ...layer,
      id: createId(layer.type === 'text' ? 'txt' : 'wdg'),
    }));
    if (!currentProject.current.screens.some((screen) => screen.id === source.id)) return;
    updateProject((current) => {
      const position = current.screens.findIndex((screen) => screen.id === source.id);
      const screens = [...current.screens];
      screens.splice(position + 1, 0, copy);
      return { ...current, screens };
    });
    switchScreen(copy.id);
  }

  function moveScreen(id: string, direction: -1 | 1) {
    updateProject((current) => {
      const index = current.screens.findIndex((screen) => screen.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.screens.length) return current;
      const screens = [...current.screens];
      [screens[index], screens[target]] = [screens[target], screens[index]];
      return { ...current, screens };
    });
  }

  function deleteScreen(id: string) {
    const { screens } = currentProject.current;
    const index = screens.findIndex((screen) => screen.id === id);
    if (index < 0 || screens.length === 1) return;
    updateProject((current) => ({ ...current, screens: current.screens.filter((screen) => screen.id !== id) }));
    historyByScreen.current.delete(id);
    if (id === activeScreenId) switchScreen((screens[index + 1] ?? screens[index - 1]).id);
  }

  function resetScreen() {
    updateDocument((screen) => screen.layers.length ? { ...screen, layers: [] } : screen);
    setSelectedLayerId(null);
  }

  function alignLayers(alignment: Alignment, bounds: ReadonlyMap<string, LayerBounds>) {
    updateDocument((screen) => {
      const layers = alignLayerPositions(screen.layers, selectedLayerIds, bounds, alignment);
      return layers === screen.layers ? screen : { ...screen, layers };
    });
  }

  const updateBackground = useCallback(
    (patch: Partial<BackgroundConfig>, recordHistory = true, screenId?: string, expected?: BackgroundConfig) => {
      updateDocument(
        (screen) => {
          if (expected && screen.background !== expected
            && JSON.stringify(montageContent({ background: screen.background, layers: [] }).background)
              !== JSON.stringify(montageContent({ background: expected, layers: [] }).background)) return screen;
          const replacesLocalMedia = patch.mediaUrl || patch.type === 'solid' || patch.type === 'gradient';
          const clearsVideoState = replacesLocalMedia || patch.type === 'image';
          return {
            ...screen,
            background: {
              ...screen.background,
              ...(replacesLocalMedia ? { localMediaId: undefined, imageSizing: undefined } : {}),
              ...(clearsVideoState ? { videoMuted: undefined, videoTrimStart: undefined, videoTrimEnd: undefined } : {}),
              ...patch,
            },
          };
        },
        recordHistory,
        screenId,
      );
    },
    [updateDocument]
  );

  const addTextLayer = useCallback(
    (preset: TextStylePreset = 'clean', position?: { x: number; y: number }) => {
      const formatId = currentProject.current.formatId;
      const format = getFormat(formatId);
      const base = createTextLayer(preset, doc.layers.length % 4, formatId);
      const newLayer = position
        ? {
            ...base,
            x: Math.round(Math.max(120, Math.min(format.width - 120, position.x))),
            y: Math.round(Math.max(160, Math.min(format.height - 160, position.y))),
          }
        : base;
      updateDocument((d) => ({
        ...d,
        layers: [...d.layers, newLayer],
      }));
      setSelectedLayerId(newLayer.id);
      setEditingLayerId(null);
    },
    [doc.layers.length, updateDocument]
  );

  const addWidgetLayer = useCallback(
    (widgetType: WidgetType, position?: { x: number; y: number }) => {
      const formatId = currentProject.current.formatId;
      const format = getFormat(formatId);
      const base = createWidgetLayer(widgetType, formatId);
      const newLayer = position
        ? {
            ...base,
            x: Math.round(Math.max(140, Math.min(format.width - 140, position.x))),
            y: Math.round(Math.max(180, Math.min(format.height - 180, position.y))),
          }
        : base;
      updateDocument((d) => ({
        ...d,
        layers: [...d.layers, newLayer],
      }));
      setSelectedLayerId(newLayer.id);
      setEditingLayerId(null);
    },
    [updateDocument]
  );

  const updateLayer = useCallback(
    (id: string, patch: Partial<Layer>, recordHistory = true) => {
      updateDocument(
        (d) => ({
          ...d,
          layers: d.layers.map((layer) =>
            layer.id === id ? ({ ...layer, ...patch } as Layer) : layer
          ),
        }),
        recordHistory
      );
    },
    [updateDocument]
  );

  const deleteLayer = useCallback(
    (id: string) => {
      updateDocument((d) => ({
        ...d,
        layers: d.layers.filter((layer) => layer.id !== id),
      }));
      setSelection((current) => current.filter((selectedId) => selectedId !== id));
      setEditingLayerId((curr) => (curr === id ? null : curr));
    },
    [updateDocument]
  );

  const duplicateLayer = useCallback(
    (id: string) => {
      const source = doc.layers.find((l) => l.id === id);
      if (!source) return;
      const format = getFormat(currentProject.current.formatId);
      const cloned = JSON.parse(JSON.stringify(source)) as Layer;
      cloned.id = createId(cloned.type === 'text' ? 'txt' : 'wdg');
      cloned.name = `${cloned.name} (Cópia)`;
      cloned.x = Math.min(format.width - 60, cloned.x + 32);
      cloned.y = Math.min(format.height - 60, cloned.y + 32);
      cloned.locked = false;

      updateDocument((d) => {
        const idx = d.layers.findIndex((l) => l.id === id);
        const nextLayers = [...d.layers];
        nextLayers.splice(idx + 1, 0, cloned);
        return { ...d, layers: nextLayers };
      });
      setSelectedLayerId(cloned.id);
      setEditingLayerId(null);
    },
    [doc.layers, updateDocument]
  );

  const moveLayerOrder = useCallback(
    (id: string, direction: 'up' | 'down' | 'front' | 'back') => {
      updateDocument((d) => {
        const idx = d.layers.findIndex((l) => l.id === id);
        if (idx === -1) return d;
        const next = [...d.layers];
        const [item] = next.splice(idx, 1);

        if (direction === 'front') {
          next.push(item);
        } else if (direction === 'back') {
          next.unshift(item);
        } else if (direction === 'up') {
          next.splice(Math.min(next.length, idx + 1), 0, item);
        } else {
          next.splice(Math.max(0, idx - 1), 0, item);
        }
        return { ...d, layers: next };
      });
    },
    [updateDocument]
  );

  const toggleLayerVisibility = useCallback(
    (id: string) => {
      updateDocument((d) => ({
        ...d,
        layers: d.layers.map((l) =>
          l.id === id ? { ...l, visible: !l.visible } : l
        ),
      }));
      setSelection((current) => current.length > 1 ? current.filter((selectedId) => selectedId !== id) : current);
    },
    [updateDocument]
  );

  const toggleLayerLock = useCallback(
    (id: string) => {
      updateDocument((d) => ({
        ...d,
        layers: d.layers.map((l) =>
          l.id === id ? { ...l, locked: !l.locked } : l
        ),
      }));
      setEditingLayerId((curr) => (curr === id ? null : curr));
    },
    [updateDocument]
  );

  const nudgeLayer = useCallback(
    (id: string, dx: number, dy: number) => {
      updateDocument((d) => ({
        ...d,
        layers: d.layers.map((l) => {
          if (l.id !== id || l.locked) return l;
          return {
            ...l,
            x: Math.round(l.x + dx),
            y: Math.round(l.y + dy),
          };
        }),
      }));
    },
    [updateDocument]
  );

  const applyTemplate = useCallback(
    (template: SavedTemplate) => {
      const targetFormatId = currentProject.current.formatId;
      const sourceFormatId = template.formatId ?? 'story';
      const converted = convertScreenContent(template.document, sourceFormatId, targetFormatId, {
        idFactory: createId,
      });
      updateDocument(() => converted, true);
      setSelectedLayerId(null);
      setEditingLayerId(null);
    },
    [updateDocument]
  );

  const saveCurrentAsTemplate = useCallback(
    (name: string) => workspace.saveTemplate(templateFromScreen(doc, project.formatId, name)),
    [doc, project.formatId, workspace.saveTemplate]
  );

  const saveFavorite = (layer: Layer) => workspace.saveFavorite({
    id: createId('fav'), layer: structuredClone(layer),
  });

  const insertFavorite = (favorite: FavoriteLayer, position?: { x: number; y: number }) => {
    const format = getFormat(currentProject.current.formatId);
    const layer = {
      ...structuredClone(favorite.layer),
      id: createId(favorite.layer.type === 'text' ? 'txt' : 'wdg'),
      x: position ? Math.round(Math.max(120, Math.min(format.width - 120, position.x))) : format.width / 2,
      y: position ? Math.round(Math.max(160, Math.min(format.height - 160, position.y))) : format.height / 2,
      visible: true,
      locked: false,
    };
    updateDocument((d) => ({ ...d, layers: [...d.layers, layer] }), true);
    setSelectedLayerId(layer.id);
    setEditingLayerId(null);
  };

  return {
    project,
    doc,
    switchScreen,
    addScreen,
    renameScreen,
    duplicateScreen,
    moveScreen,
    deleteScreen,
    resetScreen,
    alignLayers,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo,
    redo,
    recordSnapshot,
    selectedLayerId,
    selectedLayerIds,
    setSelectedLayerId,
    selectedLayer,
    editingLayerId,
    setEditingLayerId,
    zoomMode,
    setZoomMode,
    showSafeArea,
    setShowSafeArea,
    activeTab: workspace.data.section,
    setActiveTab: workspace.changeSection,
    setProjectName,
    updateBackground,
    addTextLayer,
    addWidgetLayer,
    updateLayer,
    deleteLayer,
    duplicateLayer,
    moveLayerOrder,
    toggleLayerVisibility,
    toggleLayerLock,
    nudgeLayer,
    applyTemplate,
    customTemplates: workspace.data.templates,
    saveCurrentAsTemplate,
    deleteCustomTemplate: workspace.removeTemplate,
    favorites: workspace.data.favorites,
    saveFavorite,
    removeFavorite: workspace.removeFavorite,
    insertFavorite,
    retryDocument: () => {
      const failed = unsaved.current;
      if (failed && !pendingSaves.current) persist(failed.document, failed.basedOn, failed.revision);
    },
  };
}
