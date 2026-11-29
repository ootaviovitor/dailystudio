import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackgroundConfig,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DesignDocument,
  FavoriteLayer,
  Layer,
  SavedTemplate,
  TextStylePreset,
  WidgetType,
  ZoomMode,
} from '../types';
import {
  createId,
  createTextLayer,
  createWidgetLayer,
} from '../data/presets';
import { sameDocument } from './workspaceData';
import { montageDocument } from './workspaceModel';
import type { WorkspaceController } from './useWorkspace';

const MAX_HISTORY = 50;

function cloneDoc(doc: DesignDocument): DesignDocument {
  return JSON.parse(JSON.stringify(doc)) as DesignDocument;
}

export interface HistoryState {
  past: DesignDocument[];
  present: DesignDocument;
  future: DesignDocument[];
}

export function useEditorStore(workspace: WorkspaceController) {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [], present: workspace.data.document, future: [],
  }));
  const currentHistory = useRef(history);
  const pendingSaves = useRef(0);
  const baseRevision = useRef(workspace.data.revision);
  const unsaved = useRef<{ document: DesignDocument; basedOn: DesignDocument; revision: number } | undefined>(undefined);

  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [showSafeArea, setShowSafeArea] = useState<boolean>(false);

  useEffect(() => {
    if (pendingSaves.current || unsaved.current) return;
    baseRevision.current = workspace.data.revision;
    if (sameDocument(currentHistory.current.present, workspace.data.document)) return;
    const next: HistoryState = { past: [], present: workspace.data.document, future: [] };
    currentHistory.current = next;
    setHistory(next);
    setSelectedLayerId(null);
    setEditingLayerId(null);
  }, [workspace.data.document, workspace.data.revision, workspace.localWrites]);

  const saveDocument = workspace.saveDocument;
  const persist = useCallback(async (document: DesignDocument, basedOn: DesignDocument, revision = baseRevision.current) => {
    pendingSaves.current++;
    try {
      const saved = await saveDocument(document, basedOn, revision);
      if (currentHistory.current.present === document) unsaved.current = saved ? undefined : { document, basedOn, revision };
      return saved;
    } finally {
      pendingSaves.current--;
    }
  }, [saveDocument]);

  const changeHistory = useCallback((update: (history: HistoryState) => HistoryState) => {
    const previous = currentHistory.current;
    const next = update(previous);
    if (next === previous) return;
    currentHistory.current = next;
    setHistory(next);
    if (next.present !== previous.present) void persist(next.present, unsaved.current?.basedOn ?? previous.present);
  }, [persist]);

  const doc = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const selectedLayer =
    doc.layers.find((l) => l.id === selectedLayerId) ?? null;

  /** Push a specific pre-change document snapshot onto the undo stack */
  const recordSnapshot = useCallback((snapshot: DesignDocument) => {
    changeHistory((prev) => ({
      past: [...prev.past.slice(-(MAX_HISTORY - 1)), montageDocument(snapshot)],
      present: prev.present,
      future: [],
    }));
  }, [changeHistory]);

  /** Mutate the document, optionally pushing previous present onto history */
  const updateDocument = useCallback(
    (updater: (current: DesignDocument) => DesignDocument, recordHistory = true) => {
      changeHistory((prev) => {
        const next = updater(prev.present);
        if (next === prev.present) return prev;
        if (!recordHistory) {
          return {
            ...prev,
            present: next,
          };
        }
        return {
          past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneDoc(prev.present)],
          present: next,
          future: [],
        };
      });
    },
    [changeHistory]
  );

  const undo = useCallback(() => {
    changeHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      const nextPast = prev.past.slice(0, -1);
      return {
        past: nextPast,
        present: previous,
        future: [cloneDoc(prev.present), ...prev.future.slice(0, MAX_HISTORY - 1)],
      };
    });
    setEditingLayerId(null);
  }, [changeHistory]);

  const redo = useCallback(() => {
    changeHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      const nextFuture = prev.future.slice(1);
      return {
        past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneDoc(prev.present)],
        present: next,
        future: nextFuture,
      };
    });
    setEditingLayerId(null);
  }, [changeHistory]);

  const setProjectName = useCallback(
    (projectName: string) => {
      updateDocument((d) => ({ ...d, projectName }), true);
    },
    [updateDocument]
  );

  const updateBackground = useCallback(
    (patch: Partial<BackgroundConfig>, recordHistory = true) => {
      updateDocument(
        (d) => ({
          ...d,
          background: {
            ...d.background,
            ...(patch.mediaUrl || patch.type === 'solid' || patch.type === 'gradient' ? { localMediaId: undefined } : {}),
            ...patch,
          },
        }),
        recordHistory
      );
    },
    [updateDocument]
  );

  const addTextLayer = useCallback(
    (preset: TextStylePreset = 'clean') => {
      const newLayer = createTextLayer(preset, doc.layers.length % 4);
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
    (widgetType: WidgetType) => {
      const newLayer = createWidgetLayer(widgetType);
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
      setSelectedLayerId((curr) => (curr === id ? null : curr));
      setEditingLayerId((curr) => (curr === id ? null : curr));
    },
    [updateDocument]
  );

  const duplicateLayer = useCallback(
    (id: string) => {
      const source = doc.layers.find((l) => l.id === id);
      if (!source) return;
      const cloned = JSON.parse(JSON.stringify(source)) as Layer;
      cloned.id = createId(cloned.type === 'text' ? 'txt' : 'wdg');
      cloned.name = `${cloned.name} (Cópia)`;
      cloned.x = Math.min(1020, cloned.x + 32);
      cloned.y = Math.min(1860, cloned.y + 32);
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
    (templateDoc: DesignDocument) => {
      const cloned = cloneDoc(templateDoc);
      // Regenerate layer IDs to keep React keys crisp
      cloned.layers = cloned.layers.map((l) => ({
        ...l,
        id: createId(l.type === 'text' ? 'txt' : 'wdg'),
      }));
      updateDocument(() => cloned, true);
      setSelectedLayerId(null);
      setEditingLayerId(null);
    },
    [updateDocument]
  );

  const saveCurrentAsTemplate = useCallback(
    (name: string) => {
      const cleanName = name.trim() || doc.projectName || 'Meu Template';
      const cloned = cloneDoc(doc);
      const newTemplate: SavedTemplate = {
        id: createId('tpl'),
        name: cleanName,
        subtitle: `${cloned.layers.length} camadas`,
        document: cloned,
        createdAt: Date.now(),
      };
      return workspace.saveTemplate(newTemplate);
    },
    [doc, workspace.saveTemplate]
  );

  const saveFavorite = (layer: Layer) => workspace.saveFavorite({
    id: createId('fav'), layer: structuredClone(layer),
  });

  const insertFavorite = (favorite: FavoriteLayer) => {
    const layer = {
      ...structuredClone(favorite.layer),
      id: createId(favorite.layer.type === 'text' ? 'txt' : 'wdg'),
      x: CANVAS_WIDTH / 2,
      y: CANVAS_HEIGHT / 2,
      visible: true,
      locked: false,
    };
    updateDocument((d) => ({ ...d, layers: [...d.layers, layer] }), true);
    setSelectedLayerId(layer.id);
    setEditingLayerId(null);
  };

  return {
    doc,
    canUndo,
    canRedo,
    undo,
    redo,
    recordSnapshot,
    selectedLayerId,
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
      if (failed) void persist(failed.document, failed.basedOn, failed.revision);
    },
  };
}
