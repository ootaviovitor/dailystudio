import { useCallback, useEffect, useState } from 'react';
import {
  BackgroundConfig,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DesignDocument,
  FavoriteLayer,
  Layer,
  SavedTemplate,
  SidebarTab,
  TextStylePreset,
  WidgetType,
  ZoomMode,
} from '../types';
import {
  createId,
  createInitialDocument,
  createTextLayer,
  createWidgetLayer,
} from '../data/presets';
import { getEditorStorageKeys } from './editorStorage';

const MAX_HISTORY = 50;

function cloneDoc(doc: DesignDocument): DesignDocument {
  return JSON.parse(JSON.stringify(doc)) as DesignDocument;
}

function loadDocFromStorage(key: string): DesignDocument | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.layers)) {
      return parsed as DesignDocument;
    }
    return null;
  } catch {
    return null;
  }
}

function loadCustomTemplates(key: string): SavedTemplate[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as SavedTemplate[];
    }
    return [];
  } catch {
    return [];
  }
}

function loadFavorites(key: string): FavoriteLayer[] {
  try {
    const raw = window.localStorage.getItem(key);
    const favorites = raw ? JSON.parse(raw) : [];
    return Array.isArray(favorites) ? favorites : [];
  } catch {
    return [];
  }
}

export interface HistoryState {
  past: DesignDocument[];
  present: DesignDocument;
  future: DesignDocument[];
}

export function useEditorStore(userId: string) {
  const [storageKeys] = useState(() => getEditorStorageKeys(userId));
  const [history, setHistory] = useState<HistoryState>(() => {
    const saved = loadDocFromStorage(storageKeys.document);
    return {
      past: [],
      present: saved ?? createInitialDocument(),
      future: [],
    };
  });

  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [showSafeArea, setShowSafeArea] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('media');
  const [customTemplates, setCustomTemplates] = useState<SavedTemplate[]>(() =>
    loadCustomTemplates(storageKeys.templates)
  );
  const [favorites, setFavorites] = useState(() => loadFavorites(storageKeys.favorites));

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKeys.templates, JSON.stringify(customTemplates));
    } catch {
      // Ignore storage quota issues for large data URLs
    }
  }, [customTemplates, storageKeys]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKeys.document, JSON.stringify(history.present));
    } catch {
      // Ignore storage quota issues
    }
  }, [history.present, storageKeys]);

  const doc = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const selectedLayer =
    doc.layers.find((l) => l.id === selectedLayerId) ?? null;

  /** Push a specific pre-change document snapshot onto the undo stack */
  const recordSnapshot = useCallback((snapshot: DesignDocument) => {
    setHistory((prev) => ({
      past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneDoc(snapshot)],
      present: prev.present,
      future: [],
    }));
  }, []);

  /** Mutate the document, optionally pushing previous present onto history */
  const updateDocument = useCallback(
    (updater: (current: DesignDocument) => DesignDocument, recordHistory = true) => {
      setHistory((prev) => {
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
    []
  );

  const undo = useCallback(() => {
    setHistory((prev) => {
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
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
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
  }, []);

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
          background: { ...d.background, ...patch },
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
      // Local blob video URLs do not survive reloads; convert to dark gradient fallback if blob video
      if (cloned.background.type === 'video' && cloned.background.mediaUrl?.startsWith('blob:')) {
        cloned.background.type = 'gradient';
        cloned.background.mediaUrl = null;
        cloned.background.mediaName = null;
      }
      const newTemplate: SavedTemplate = {
        id: createId('tpl'),
        name: cleanName,
        subtitle: `${cloned.layers.length} camadas · Salvo localmente`,
        document: cloned,
        createdAt: Date.now(),
      };
      setCustomTemplates((prev) => [newTemplate, ...prev]);
      return newTemplate;
    },
    [doc]
  );

  const deleteCustomTemplate = useCallback((id: string) => {
    setCustomTemplates((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persistFavorites = (next: FavoriteLayer[]) => {
    try {
      window.localStorage.setItem(storageKeys.favorites, JSON.stringify(next));
      setFavorites(next);
      return true;
    } catch {
      return false;
    }
  };

  const saveFavorite = (layer: Layer) => persistFavorites([
    { id: createId('fav'), layer: structuredClone(layer) },
    ...favorites,
  ]);

  const removeFavorite = (id: string) => persistFavorites(favorites.filter((favorite) => favorite.id !== id));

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
    activeTab,
    setActiveTab,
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
    customTemplates,
    saveCurrentAsTemplate,
    deleteCustomTemplate,
    favorites,
    saveFavorite,
    removeFavorite,
    insertFavorite,
  };
}
