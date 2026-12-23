import { domToCanvas } from 'modern-screenshot';
import type { BackgroundConfig, ProjectFormatId } from '../types.ts';
import { getFormat, getFormatDimensionsLabel } from '../formats.ts';
import { getBackgroundGeometry, type MediaSize } from './backgroundFraming.ts';
import {
  compositeFrostedBackdrops,
  extractFrostedRegions,
  type FrostedRegion,
} from './frostedBackdrop.ts';
import {
  computeBatchWeightedProgress,
  createThrottledProgress,
  estimateFallbackProgress,
  exportFileBase,
  formatBatchZipBase,
  getDefaultVideoExportLabel,
  getPreferredVideoMime,
  getVideoTargetBitrate,
  hasWebCodecsSupport,
  resolveTargetVideoFrameRate,
  resolveVideoExportWindow,
  selectSupportedVideoFormats,
  type VideoExportWindow,
  type VideoMimeCandidate,
} from './videoExportHelpers.ts';

export {
  computeBatchWeightedProgress,
  exportFileBase,
  formatBatchZipBase,
  getDefaultVideoExportLabel,
  getPreferredVideoMime,
};

export interface RenderedExportArtifact {
  blob: Blob;
  extension: 'png' | 'mp4' | 'webm';
  formatLabel: string;
}

export function triggerBlobDownload(blob: Blob, filenameWithExtension: string, revokeDelayMs = 15_000) {
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filenameWithExtension);
  window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
}

function triggerDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function loadImage(src: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(signal?.reason);
    };
    img.onload = () => {
      cleanup();
      resolve(img);
    };
    img.onerror = (err) => {
      cleanup();
      reject(err);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Falha ao gerar arquivo PNG.'));
      }, 'image/png');
      return;
    }
    try {
      const binary = window.atob(canvas.toDataURL('image/png').split(',')[1]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      resolve(new Blob([bytes], { type: 'image/png' }));
    } catch (err) {
      reject(err);
    }
  });
}

function downloadCanvasAsPng(canvas: HTMLCanvasElement, filename: string) {
  return canvasToBlob(canvas).then((blob) => {
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `${filename}.png`);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
}

export function getExportSize(formatId: ProjectFormatId) {
  const { width, height } = getFormat(formatId);
  return { width, height };
}

type Canvas2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function renderCompositedFrame(
  ctx: Canvas2DContext,
  drawMedia: ((left: number, top: number, width: number, height: number) => void) | null,
  mediaSize: MediaSize,
  background: BackgroundConfig,
  formatId: ProjectFormatId,
  backdropCanvas: HTMLCanvasElement | OffscreenCanvas | null,
  backdropCtx: Canvas2DContext | null,
  frostedRegions: readonly FrostedRegion[],
  overlaySource: CanvasImageSource | null,
  cachedRect?: ReturnType<typeof getBackgroundGeometry>['rect'],
) {
  const { width, height } = getExportSize(formatId);
  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, width, height);

  if (drawMedia) {
    const rect = cachedRect ?? getBackgroundGeometry(background, mediaSize, formatId).rect;
    drawMedia(rect.left, rect.top, rect.width, rect.height);
  }

  if (background.overlayOpacity > 0) {
    ctx.save();
    ctx.fillStyle = background.overlayColor || '#000000';
    ctx.globalAlpha = background.overlayOpacity;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (backdropCanvas && backdropCtx && frostedRegions.length > 0) {
    backdropCtx.globalCompositeOperation = 'copy';
    backdropCtx.drawImage(ctx.canvas, 0, 0);
    backdropCtx.globalCompositeOperation = 'source-over';
    compositeFrostedBackdrops(ctx, backdropCanvas, frostedRegions, width, height);
  }

  if (overlaySource) {
    ctx.drawImage(overlaySource, 0, 0, width, height);
  }
}

const FONT_MIME_BY_EXT: Record<string, string> = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

const embeddedFontRuleCache = new Map<string, Promise<string>>();

function normalizeFontName(name: string): string {
  return name.trim().replace(/^["']|["']$/g, '');
}

function collectUsedFonts(root: HTMLElement): Set<string> {
  const families = new Set<string>();
  const addFrom = (el: Element) => {
    const raw = getComputedStyle(el).fontFamily;
    if (!raw) return;
    for (const part of raw.split(',')) {
      const normalized = normalizeFontName(part);
      if (normalized) families.add(normalized);
    }
  };
  addFrom(root);
  for (const el of root.querySelectorAll('*')) addFrom(el);
  return families;
}

function unwrapRules(list: CSSRuleList, out: CSSRule[] = []): CSSRule[] {
  for (const rule of Array.from(list)) {
    if ('cssRules' in rule && rule.type !== CSSRule.FONT_FACE_RULE) {
      unwrapRules((rule as CSSGroupingRule).cssRules, out);
    } else {
      out.push(rule);
    }
  }
  return out;
}

async function fetchFontAsDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao carregar fonte (${res.status}): ${url}`);
  const blob = await res.blob();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Erro ao ler fonte.'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : '');
    };
    reader.readAsDataURL(blob);
  });
  const extMatch = /\.([a-z0-9]+)(?:\?|#|$)/i.exec(url);
  const mime = (extMatch && FONT_MIME_BY_EXT[extMatch[1].toLowerCase()]) || blob.type || 'font/woff2';
  return `data:${mime};base64,${base64}`;
}

async function embedFontFaceRule(cssText: string, baseHref: string): Promise<string> {
  const formatEntryRe = /url\((['"]?)([^'")]+)\1\)\s*format\((['"]?)([^'")]+)\3\)/gi;
  const entries = Array.from(cssText.matchAll(formatEntryRe));
  const woff2Entries = entries.filter((m) => m[4].toLowerCase() === 'woff2');

  if (woff2Entries.length > 0) {
    const resolved = await Promise.all(
      woff2Entries.map(async (m) => {
        const rawUrl = m[2];
        const dataUrl = rawUrl.startsWith('data:')
          ? rawUrl
          : await fetchFontAsDataUrl(new URL(rawUrl, baseHref).href);
        return `url("${dataUrl}") format("woff2")`;
      }),
    );
    return cssText.replace(/src:\s*[^;]+;/i, `src: ${resolved.join(', ')};`);
  }

  let output = cssText;
  const urlRe = /url\((['"]?)([^'")]+)\1\)/gi;
  const urls = Array.from(cssText.matchAll(urlRe))
    .map((m) => m[2])
    .filter((u) => !u.startsWith('data:'));

  for (const rawUrl of new Set(urls)) {
    const dataUrl = await fetchFontAsDataUrl(new URL(rawUrl, baseHref).href);
    const escaped = rawUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    output = output.replace(new RegExp(`url\\((['"]?)${escaped}\\1\\)`, 'g'), `url("${dataUrl}")`);
  }
  return output;
}

async function getEmbeddedFontCss(artboardEl: HTMLElement): Promise<string> {
  const usedFonts = collectUsedFonts(artboardEl);
  if (!usedFonts.size) return '';

  const rules: CSSFontFaceRule[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of unwrapRules(sheet.cssRules)) {
        if (rule.type === CSSRule.FONT_FACE_RULE) {
          const ff = rule as CSSFontFaceRule;
          const family = normalizeFontName(ff.style.getPropertyValue('font-family'));
          if (usedFonts.has(family) && /url\(/i.test(ff.style.getPropertyValue('src'))) {
            rules.push(ff);
          }
        }
      }
    } catch {
      // Ignore cross-origin stylesheets without readable cssRules
    }
  }

  const embedded = await Promise.all(
    rules.map((rule) => {
      const key = rule.cssText;
      let pending = embeddedFontRuleCache.get(key);
      if (!pending) {
        const baseHref = rule.parentStyleSheet?.href || window.location.href;
        pending = embedFontFaceRule(key, baseHref).catch((err) => {
          embeddedFontRuleCache.delete(key);
          throw err;
        });
        embeddedFontRuleCache.set(key, pending);
      }
      return pending.catch(() => '');
    }),
  );

  return embedded.filter(Boolean).join('\n');
}

function stripFrostedBackgroundsOnClone(cloned: Node) {
  if (cloned instanceof HTMLElement && cloned.dataset.frostedSurface === 'true') {
    cloned.style.background = 'none';
    cloned.style.backgroundColor = 'transparent';
    cloned.style.backdropFilter = 'none';
    cloned.style.setProperty('-webkit-backdrop-filter', 'none');
  }
}

async function captureOverlayAndBackdrops(
  exportArtboardEl: HTMLElement,
  formatId: ProjectFormatId,
): Promise<{ overlayCanvas: HTMLCanvasElement; frostedRegions: FrostedRegion[] }> {
  const { width, height } = getExportSize(formatId);
  const frostedRegions = extractFrostedRegions(exportArtboardEl);
  const fontCss = await getEmbeddedFontCss(exportArtboardEl);

  const overlayCanvas = await domToCanvas(exportArtboardEl, {
    width,
    height,
    scale: 1,
    backgroundColor: null,
    style: {
      background: 'transparent',
      backgroundColor: 'transparent',
    },
    font: fontCss ? { cssText: fontCss } : undefined,
    filter: (node) => {
      if (node instanceof HTMLElement) {
        if (node.dataset.exportIgnore === 'true') return false;
        if (node.dataset.exportBackground === 'true') return false;
      }
      return true;
    },
    onCloneEachNode: frostedRegions.length ? stripFrostedBackgroundsOnClone : undefined,
  });

  return { overlayCanvas, frostedRegions };
}

function waitForVideoFrame(video: HTMLVideoElement, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();
  const failure = new Error('Não foi possível carregar um quadro do vídeo. Confira o arquivo e tente novamente.');
  if (video.error) return Promise.reject(failure);
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(onError, 10_000);
    function cleanup() {
      window.clearTimeout(timeout);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('canplaythrough', onReady);
      video.removeEventListener('seeked', onReady);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    }
    function onReady() {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        cleanup();
        resolve();
      }
    }
    function onError() {
      cleanup();
      reject(failure);
    }
    function onAbort() {
      cleanup();
      reject(signal?.reason);
    }
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('canplaythrough', onReady);
    video.addEventListener('seeked', onReady);
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function waitForStagePaint(signal?: AbortSignal): Promise<void> {
  await document.fonts.ready;
  signal?.throwIfAborted();

  if (document.visibilityState !== 'visible') {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 32));
    signal?.throwIfAborted();
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    let raf1 = 0;
    let raf2 = 0;
    let fallbackTimer = 0;

    const done = () => {
      if (settled) return;
      settled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      signal?.removeEventListener('abort', done);
      resolve();
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        fallbackTimer = window.setTimeout(done, 32);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    signal?.addEventListener('abort', done, { once: true });
    fallbackTimer = window.setTimeout(done, 120);
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(done);
    });
  });

  signal?.throwIfAborted();
}

async function resolveReadyImage(
  background: BackgroundConfig,
  imageEl?: HTMLImageElement | null,
  signal?: AbortSignal,
): Promise<HTMLImageElement | null> {
  if (!background.mediaUrl) return null;
  if (
    imageEl
    && imageEl.complete
    && imageEl.naturalWidth > 0
    && imageEl.getAttribute('src') === background.mediaUrl
  ) {
    await imageEl.decode().catch(() => {});
    signal?.throwIfAborted();
    return imageEl;
  }
  const img = await loadImage(background.mediaUrl, signal);
  await img.decode().catch(() => {});
  signal?.throwIfAborted();
  return img;
}

export interface PngExportOptions {
  artboardEl: HTMLElement;
  background: BackgroundConfig;
  filename: string;
  formatId: ProjectFormatId;
  videoEl?: HTMLVideoElement | null;
  imageEl?: HTMLImageElement | null;
  videoBlob?: Blob | null;
  loadVideoBlob?: () => Promise<Blob | null>;
  signal?: AbortSignal;
}

async function withOffscreenVideoFrame<T>(
  background: BackgroundConfig,
  videoBlob: Blob | null | undefined,
  loadVideoBlob: (() => Promise<Blob | null>) | undefined,
  signal: AbortSignal | undefined,
  onReady: (video: HTMLVideoElement) => Promise<T>,
): Promise<T | null> {
  const resolvedBlob = await resolveVideoBlobSource({
    videoBlob,
    loadVideoBlob,
    background,
    signal,
  });
  const tempUrl = resolvedBlob ? URL.createObjectURL(resolvedBlob) : null;
  const sourceUrl = tempUrl || background.mediaUrl || '';
  if (!sourceUrl) return null;

  const offscreenVideo = document.createElement('video');
  offscreenVideo.playsInline = true;
  offscreenVideo.preload = 'auto';
  offscreenVideo.crossOrigin = 'anonymous';
  offscreenVideo.muted = true;
  offscreenVideo.setAttribute('aria-hidden', 'true');
  Object.assign(offscreenVideo.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '2px',
    height: '2px',
    opacity: '0.001',
    pointerEvents: 'none',
    zIndex: '-1',
  });
  document.body.appendChild(offscreenVideo);

  try {
    offscreenVideo.src = sourceUrl;
    offscreenVideo.load();
    await waitForVideoFrame(offscreenVideo, signal);
    const { trimStart } = resolveVideoExportWindow(
      background,
      Number.isFinite(offscreenVideo.duration) ? offscreenVideo.duration : null,
    );
    if (trimStart > 0) {
      await seekVideoToTime(offscreenVideo, trimStart, signal);
      await waitForVideoFrame(offscreenVideo, signal);
    }
    return await onReady(offscreenVideo);
  } finally {
    offscreenVideo.pause();
    offscreenVideo.removeAttribute('src');
    offscreenVideo.load();
    offscreenVideo.remove();
    if (tempUrl) URL.revokeObjectURL(tempUrl);
  }
}

export async function renderStageAsPngBlob({
  artboardEl,
  background,
  formatId,
  videoEl,
  imageEl,
  videoBlob,
  loadVideoBlob,
  signal,
}: Omit<PngExportOptions, 'filename'>): Promise<RenderedExportArtifact> {
  const { width, height } = getExportSize(formatId);
  await waitForStagePaint(signal);

  if (background.type === 'image' || background.type === 'video') {
    if (background.type === 'video' && !videoEl) {
      const captured = await withOffscreenVideoFrame(
        background,
        videoBlob,
        loadVideoBlob,
        signal,
        async (offscreenVideo) => {
          return renderStageAsPngBlob({
            artboardEl,
            background,
            formatId,
            videoEl: offscreenVideo,
            signal,
          });
        },
      );
      if (!captured) {
        throw new Error('Não foi possível carregar um quadro do vídeo desta tela.');
      }
      return captured;
    }

    let media: CanvasImageSource | null = null;
    let mediaSize: MediaSize = { width, height };

    if (background.type === 'video' && videoEl) {
      await waitForVideoFrame(videoEl, signal);
      media = videoEl;
      mediaSize = {
        width: videoEl.videoWidth || width,
        height: videoEl.videoHeight || height,
      };
    } else if (background.type === 'image') {
      const img = await resolveReadyImage(background, imageEl, signal);
      if (img) {
        media = img;
        mediaSize = {
          width: img.naturalWidth || width,
          height: img.naturalHeight || height,
        };
      }
    }

    const { overlayCanvas, frostedRegions } = await captureOverlayAndBackdrops(artboardEl, formatId);
    signal?.throwIfAborted();

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao inicializar contexto 2D do canvas.');

    const backdropCanvas = frostedRegions.length > 0 ? document.createElement('canvas') : null;
    if (backdropCanvas) {
      backdropCanvas.width = width;
      backdropCanvas.height = height;
    }
    const backdropCtx = backdropCanvas?.getContext('2d') ?? null;

    try {
      renderCompositedFrame(
        ctx,
        media ? (left, top, drawW, drawH) => ctx.drawImage(media, left, top, drawW, drawH) : null,
        mediaSize,
        background,
        formatId,
        backdropCanvas,
        backdropCtx,
        frostedRegions,
        overlayCanvas,
      );

      signal?.throwIfAborted();
      const blob = await canvasToBlob(canvas);
      signal?.throwIfAborted();
      return { blob, extension: 'png', formatLabel: 'PNG' };
    } finally {
      overlayCanvas.width = 0;
      overlayCanvas.height = 0;
      canvas.width = 0;
      canvas.height = 0;
      if (backdropCanvas) {
        backdropCanvas.width = 0;
        backdropCanvas.height = 0;
      }
    }
  }

  const fontCss = await getEmbeddedFontCss(artboardEl);
  signal?.throwIfAborted();
  const canvas = await domToCanvas(artboardEl, {
    width,
    height,
    scale: 1,
    font: fontCss ? { cssText: fontCss } : undefined,
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
        return false;
      }
      return true;
    },
  });

  try {
    signal?.throwIfAborted();
    const blob = await canvasToBlob(canvas);
    signal?.throwIfAborted();
    return { blob, extension: 'png', formatLabel: 'PNG' };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function exportStageAsPng({
  filename,
  ...options
}: PngExportOptions): Promise<void> {
  const { blob } = await renderStageAsPngBlob(options);
  options.signal?.throwIfAborted();
  triggerBlobDownload(blob, `${filename}.png`, 5000);
}

export interface VideoExportOptions {
  artboardEl: HTMLElement;
  videoEl?: HTMLVideoElement | null;
  videoBlob?: Blob | null;
  loadVideoBlob?: () => Promise<Blob | null>;
  background: BackgroundConfig;
  filename: string;
  formatId: ProjectFormatId;
  signal: AbortSignal;
  onProgress: (percent: number, statusText: string, format?: string) => void;
}

type ThrottledProgress = ReturnType<typeof createThrottledProgress>;

interface VideoProbeMeta {
  checked: boolean;
  hasAudio: boolean;
  duration: number | null;
}

class MediabunnyFallbackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediabunnyFallbackError';
  }
}

async function resolveVideoBlobSource(
  options: {
    videoBlob?: Blob | null;
    loadVideoBlob?: () => Promise<Blob | null>;
    background: BackgroundConfig;
    signal?: AbortSignal;
  },
): Promise<Blob | null> {
  if (options.videoBlob && options.videoBlob.size > 0) {
    return options.videoBlob;
  }
  if (options.loadVideoBlob) {
    try {
      const loaded = await options.loadVideoBlob();
      options.signal?.throwIfAborted();
      if (loaded && loaded.size > 0) return loaded;
    } catch (error) {
      if (options.signal?.aborted) throw error;
    }
  }
  if (options.background.mediaUrl) {
    try {
      const response = await fetch(options.background.mediaUrl, { signal: options.signal });
      if (response.ok) {
        const fetched = await response.blob();
        options.signal?.throwIfAborted();
        if (fetched.size > 0) return fetched;
      }
    } catch (error) {
      if (options.signal?.aborted) throw error;
    }
  }
  return null;
}

async function probeVideoBlobMeta(
  videoBlob: Blob,
  probeMeta: VideoProbeMeta,
): Promise<void> {
  if (probeMeta.checked) return;
  let input: import('mediabunny').Input | null = null;
  try {
    const mediabunny = await import('mediabunny');
    input = new mediabunny.Input({
      formats: mediabunny.ALL_FORMATS,
      source: new mediabunny.BlobSource(videoBlob),
    });
    const audioTracks = await input.getAudioTracks();
    const rawDuration = await input.computeDuration().catch(() => null);
    probeMeta.checked = true;
    probeMeta.hasAudio = audioTracks.length > 0;
    probeMeta.duration = rawDuration !== null && Number.isFinite(rawDuration) && rawDuration > 0
      ? rawDuration
      : null;
  } catch {
    // Container is unreadable by Mediabunny demuxer; leave probeMeta unchecked.
  } finally {
    input?.dispose();
  }
}

async function exportVideoWithMediabunny(
  videoBlob: Blob,
  overlayCanvas: HTMLCanvasElement,
  frostedRegions: readonly FrostedRegion[],
  background: BackgroundConfig,
  formatId: ProjectFormatId,
  signal: AbortSignal,
  reportProgress: ThrottledProgress,
  probeMeta: VideoProbeMeta,
): Promise<Blob | null> {
  const mediabunny = await import('mediabunny');
  if (signal.aborted) return null;

  const { width, height } = getExportSize(formatId);
  const dimensionsLabel = getFormatDimensionsLabel(formatId);
  reportProgress(9, 'Decodificando metadados do vídeo…', 'MP4', true);

  let input: import('mediabunny').Input | null = null;
  let conversion: import('mediabunny').Conversion | null = null;
  let overlayBitmap: ImageBitmap | null = null;
  let frameCanvas: OffscreenCanvas | null = null;
  let backdropCanvas: OffscreenCanvas | null = null;

  const onAbort = () => {
    void conversion?.cancel().catch(() => {});
  };
  signal.addEventListener('abort', onAbort, { once: true });

  try {
    input = new mediabunny.Input({
      formats: mediabunny.ALL_FORMATS,
      source: new mediabunny.BlobSource(videoBlob),
    });

    const primaryVideo = await input.getPrimaryVideoTrack();
    if (!primaryVideo) {
      throw new MediabunnyFallbackError('Faixa de vídeo não encontrada pelo demuxer WebCodecs.');
    }

    const audioTracks = await input.getAudioTracks();
    const primaryAudio = await input.getPrimaryAudioTrack();
    const rawDuration = await input.computeDuration().catch(() => null);
    probeMeta.checked = true;
    probeMeta.hasAudio = audioTracks.length > 0;
    probeMeta.duration = rawDuration !== null && Number.isFinite(rawDuration) && rawDuration > 0
      ? rawDuration
      : null;

    if (signal.aborted) return null;

    if (!(await primaryVideo.canDecode())) {
      throw new MediabunnyFallbackError('Codec de entrada não decodificável pelo VideoDecoder.');
    }

    const targetBitrate = getVideoTargetBitrate(formatId);
    let videoQuality = new mediabunny.Quality({ bitrate: targetBitrate });
    if (!(await mediabunny.canEncodeVideo('avc', { width, height, quality: videoQuality }))) {
      const highQuality = new mediabunny.Quality('high');
      if (await mediabunny.canEncodeVideo('avc', { width, height, quality: highQuality })) {
        videoQuality = highQuality;
      } else {
        throw new MediabunnyFallbackError('Encoder H.264 indisponível para esta resolução.');
      }
    }

    const frameRateMetrics = await primaryVideo
      .computeFrameRateMetrics({ targetPacketCount: 120 })
      .catch(() => null);
    const targetFrameRate = resolveTargetVideoFrameRate(frameRateMetrics);

    const exportWindow = resolveVideoExportWindow(background, probeMeta.duration);

    let audioOptions: import('mediabunny').ConversionAudioOptions | undefined;
    if (primaryAudio) {
      if (exportWindow.discardAudio) {
        audioOptions = { discard: true };
      } else {
        const audioCodec = await primaryAudio.getCodec();
        if (audioCodec === 'aac') {
          audioOptions = { codec: 'aac' };
        } else if (await mediabunny.canEncodeAudio('aac')) {
          audioOptions = { codec: 'aac' };
        } else if (await mediabunny.canEncodeAudio('opus')) {
          audioOptions = { codec: 'opus' };
        } else {
          throw new MediabunnyFallbackError('Encoder de áudio indisponível no WebCodecs.');
        }
      }
    }

    const trimOptions: { start?: number; end?: number } | undefined = exportWindow.hasTrim
      ? {
          ...(exportWindow.trimStart > 0 ? { start: exportWindow.trimStart } : {}),
          ...(exportWindow.trimEnd !== null ? { end: exportWindow.trimEnd } : {}),
        }
      : undefined;

    if (signal.aborted) return null;

    frameCanvas = new OffscreenCanvas(width, height);
    const ctx = frameCanvas.getContext('2d');
    if (!ctx) {
      throw new MediabunnyFallbackError('Contexto 2D de OffscreenCanvas indisponível.');
    }

    if (frostedRegions.length > 0) {
      backdropCanvas = new OffscreenCanvas(width, height);
    }
    const backdropCtx = backdropCanvas?.getContext('2d') ?? null;

    const overlaySource: CanvasImageSource = typeof createImageBitmap === 'function'
      ? (overlayBitmap = await createImageBitmap(overlayCanvas))
      : overlayCanvas;

    const geometryCache = new Map<string, ReturnType<typeof getBackgroundGeometry>['rect']>();

    const output = new mediabunny.Output({
      format: new mediabunny.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mediabunny.BufferTarget(),
    });

    conversion = await mediabunny.Conversion.init({
      input,
      output,
      tracks: 'primary',
      showWarnings: false,
      ...(trimOptions ? { trim: trimOptions } : {}),
      video: {
        codec: 'avc',
        quality: videoQuality,
        ...(targetFrameRate !== undefined ? { frameRate: targetFrameRate } : {}),
        processedWidth: width,
        processedHeight: height,
        process: (sample) => {
          if (signal.aborted) return null;
          const displaySize: MediaSize = {
            width: sample.displayWidth || width,
            height: sample.displayHeight || height,
          };
          const sizeKey = `${displaySize.width}x${displaySize.height}`;
          let rect = geometryCache.get(sizeKey);
          if (!rect) {
            rect = getBackgroundGeometry(background, displaySize, formatId).rect;
            geometryCache.set(sizeKey, rect);
          }

          renderCompositedFrame(
            ctx,
            (left, top, drawW, drawH) => sample.draw(ctx, left, top, drawW, drawH),
            displaySize,
            background,
            formatId,
            backdropCanvas,
            backdropCtx,
            frostedRegions,
            overlaySource,
            rect,
          );
          return frameCanvas!;
        },
      },
      ...(audioOptions ? { audio: audioOptions } : {}),
    });

    if (signal.aborted) return null;

    const videoDiscarded = conversion.discardedTracks.some(
      (entry) => entry.track.isVideoTrack() && entry.reason !== 'discarded_by_user',
    );
    const audioUnencodable = conversion.discardedTracks.some(
      (entry) => entry.track.isAudioTrack() && entry.reason === 'no_encodable_target_codec',
    );
    if (!conversion.isValid || videoDiscarded || audioUnencodable) {
      await conversion.cancel().catch(() => {});
      throw new MediabunnyFallbackError('A conversão WebCodecs descartou uma faixa essencial.');
    }

    const totalDuration = exportWindow.clipDuration ?? probeMeta.duration;
    const durationLabel = totalDuration !== null ? totalDuration.toFixed(1) : null;
    conversion.onProgress = (ratio, processedTime) => {
      if (signal.aborted) return;
      const clamped = Math.min(1, Math.max(0, ratio));
      if (clamped >= 0.999) {
        reportProgress(96, 'Finalizando arquivo MP4…', 'MP4', true);
        return;
      }
      const percent = Math.min(95, Math.max(12, Math.round(12 + clamped * 83)));
      const timeLabel = durationLabel
        ? `${Math.min(processedTime, totalDuration!).toFixed(1)}s / ${durationLabel}s`
        : `${Math.round(clamped * 100)}%`;
      reportProgress(percent, `Compondo quadros (${timeLabel})…`, 'MP4');
    };

    reportProgress(12, `Compondo quadros em ${dimensionsLabel}…`, 'MP4', true);
    await conversion.execute();
    if (signal.aborted) return null;

    reportProgress(97, 'Empacotando arquivo MP4…', 'MP4', true);
    const buffer = output.target.buffer;
    if (!buffer || buffer.byteLength <= 128) {
      throw new Error('A exportação MP4 não gerou um arquivo válido.');
    }
    return new Blob([buffer], { type: 'video/mp4' });
  } catch (error) {
    if (signal.aborted || error instanceof mediabunny.ConversionCanceledError) {
      return null;
    }
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
    overlayBitmap?.close();
    input?.dispose();
    if (frameCanvas) {
      frameCanvas.width = 0;
      frameCanvas.height = 0;
    }
    if (backdropCanvas) {
      backdropCanvas.width = 0;
      backdropCanvas.height = 0;
    }
  }
}

type VendorVideoElement = HTMLVideoElement & {
  mozHasAudio?: boolean;
  audioTracks?: { length: number };
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

async function seekVideoToTime(
  video: HTMLVideoElement,
  targetTime: number,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  if (Math.abs(video.currentTime - targetTime) <= 0.02 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const timeout = window.setTimeout(finish, 2000);
    function finish() {
      if (done) return;
      done = true;
      window.clearTimeout(timeout);
      video.removeEventListener('seeked', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('loadeddata', onReady);
      signal?.removeEventListener('abort', finish);
      resolve();
    }
    function onReady() {
      if (!video.seeking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        finish();
      }
    }
    video.addEventListener('seeked', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('loadeddata', onReady);
    signal?.addEventListener('abort', finish, { once: true });
    try {
      video.currentTime = targetTime;
    } catch {
      finish();
    }
  });
  signal?.throwIfAborted();
}

async function resolveVideoDurationForFallback(
  video: HTMLVideoElement,
  knownDuration: number | null,
  signal: AbortSignal,
): Promise<number | null> {
  if (knownDuration !== null && Number.isFinite(knownDuration) && knownDuration > 0) {
    return knownDuration;
  }
  if (Number.isFinite(video.duration) && video.duration > 0) {
    return video.duration;
  }

  // Some WebM recordings report duration === Infinity until seeking near the end.
  await new Promise<void>((resolve) => {
    let done = false;
    let seekGraceTimer = 0;
    const timeout = window.setTimeout(finish, 1500);
    function finish() {
      if (done) return;
      done = true;
      window.clearTimeout(timeout);
      window.clearTimeout(seekGraceTimer);
      video.removeEventListener('durationchange', check);
      video.removeEventListener('seeked', onSeeked);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    function check() {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish();
      }
    }
    function onSeeked() {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish();
        return;
      }
      seekGraceTimer = window.setTimeout(finish, 60);
    }
    video.addEventListener('durationchange', check);
    video.addEventListener('seeked', onSeeked);
    signal.addEventListener('abort', finish, { once: true });
    try {
      video.currentTime = 1e7;
    } catch {
      finish();
    }
  });

  signal.throwIfAborted();
  const resolved = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
  await seekVideoToTime(video, 0, signal);
  await waitForVideoFrame(video, signal);
  return resolved;
}

function detectFallbackAudioPresence(video: VendorVideoElement, probeMeta: VideoProbeMeta): boolean {
  if (probeMeta.checked) return probeMeta.hasAudio;
  if (video.mozHasAudio === false) return false;
  if (video.audioTracks && video.audioTracks.length === 0) return false;
  return true;
}

async function exportVideoWithMediaRecorder(
  videoBlob: Blob | null,
  videoEl: HTMLVideoElement | null | undefined,
  overlayCanvas: HTMLCanvasElement,
  frostedRegions: readonly FrostedRegion[],
  background: BackgroundConfig,
  formatId: ProjectFormatId,
  signal: AbortSignal,
  reportProgress: ThrottledProgress,
  probeMeta: VideoProbeMeta,
): Promise<{ blob: Blob; format: VideoMimeCandidate } | null> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Seu navegador não suporta exportação de vídeo para este arquivo.');
  }

  const sourceUrl = background.mediaUrl || videoEl?.currentSrc || videoEl?.src || '';
  if (!videoBlob && !sourceUrl) {
    throw new Error('Não foi possível acessar o arquivo de vídeo para exportação.');
  }

  const { width, height } = getExportSize(formatId);
  const dimensionsLabel = getFormatDimensionsLabel(formatId);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível criar o canvas offscreen.');

  const backdropCanvas = frostedRegions.length > 0 ? document.createElement('canvas') : null;
  if (backdropCanvas) {
    backdropCanvas.width = width;
    backdropCanvas.height = height;
  }
  const backdropCtx = backdropCanvas?.getContext('2d') ?? null;

  const offscreenVideo = document.createElement('video') as VendorVideoElement;
  offscreenVideo.playsInline = true;
  offscreenVideo.preload = 'auto';
  offscreenVideo.crossOrigin = 'anonymous';
  offscreenVideo.loop = false;
  offscreenVideo.muted = false;
  offscreenVideo.setAttribute('aria-hidden', 'true');
  Object.assign(offscreenVideo.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '2px',
    height: '2px',
    opacity: '0.001',
    pointerEvents: 'none',
    zIndex: '-1',
  });
  document.body.appendChild(offscreenVideo);

  const tempObjectUrl = videoBlob ? URL.createObjectURL(videoBlob) : null;
  let audioCtx: AudioContext | null = null;
  let mediaSource: MediaElementAudioSourceNode | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  let audioTracks: MediaStreamTrack[] = [];

  try {
    offscreenVideo.src = tempObjectUrl ?? sourceUrl;
    offscreenVideo.load();
    await waitForVideoFrame(offscreenVideo, signal);

    const resolvedDuration = await resolveVideoDurationForFallback(
      offscreenVideo,
      probeMeta.duration,
      signal,
    );
    const exportWindow = resolveVideoExportWindow(background, resolvedDuration);

    const shouldCaptureAudio =
      !exportWindow.discardAudio && detectFallbackAudioPresence(offscreenVideo, probeMeta);
    if (shouldCaptureAudio) {
      offscreenVideo.muted = false;
      try {
        const AudioCtx = window.AudioContext
          ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume().catch(() => {});
          }
          mediaSource = audioCtx.createMediaElementSource(offscreenVideo);
          audioDest = audioCtx.createMediaStreamDestination();
          mediaSource.connect(audioDest);
          // Keep audio disconnected from audioCtx.destination so speakers stay silent.
          audioTracks = audioDest.stream.getAudioTracks();
        }
      } catch {
        audioTracks = [];
      }
      if (audioTracks.length === 0) {
        try {
          const capture = offscreenVideo.captureStream ?? offscreenVideo.mozCaptureStream;
          if (capture) {
            audioTracks = capture.call(offscreenVideo).getAudioTracks();
          }
        } catch {
          audioTracks = [];
        }
      }
    } else {
      offscreenVideo.muted = true;
    }

    const drawFrame = () => {
      renderCompositedFrame(
        ctx,
        (left, top, drawW, drawH) => ctx.drawImage(offscreenVideo, left, top, drawW, drawH),
        {
          width: offscreenVideo.videoWidth || width,
          height: offscreenVideo.videoHeight || height,
        },
        background,
        formatId,
        backdropCanvas,
        backdropCtx,
        frostedRegions,
        overlayCanvas,
      );
    };

    const formats = selectSupportedVideoFormats(audioTracks.length > 0);
    for (const format of formats) {
      try {
        const blob = await recordVideoAttempt(
          canvas,
          offscreenVideo,
          audioTracks,
          drawFrame,
          exportWindow,
          signal,
          reportProgress,
          format,
          dimensionsLabel,
        );
        if (signal.aborted) return null;
        if (!blob || blob.size <= 128) {
          throw new Error('A gravação não produziu um vídeo válido.');
        }
        return { blob, format };
      } catch (error) {
        if (signal.aborted) return null;
        if (format === formats.at(-1)) throw error;
      }
    }
    return null;
  } finally {
    offscreenVideo.pause();
    offscreenVideo.removeAttribute('src');
    offscreenVideo.load();
    offscreenVideo.remove();
    if (tempObjectUrl) URL.revokeObjectURL(tempObjectUrl);
    for (const track of audioTracks) track.stop();
    try {
      mediaSource?.disconnect();
    } catch {
      // Ignore disconnect error
    }
    try {
      audioDest?.disconnect();
    } catch {
      // Ignore disconnect error
    }
    if (audioCtx && audioCtx.state !== 'closed') {
      void audioCtx.close().catch(() => {});
    }
    canvas.width = 0;
    canvas.height = 0;
    if (backdropCanvas) {
      backdropCanvas.width = 0;
      backdropCanvas.height = 0;
    }
  }
}

async function recordVideoAttempt(
  canvas: HTMLCanvasElement,
  video: VendorVideoElement,
  audioTracks: readonly MediaStreamTrack[],
  drawFrame: () => void,
  exportWindow: VideoExportWindow,
  signal: AbortSignal,
  reportProgress: ThrottledProgress,
  format: VideoMimeCandidate,
  dimensionsLabel: string,
): Promise<Blob | null> {
  video.pause();
  await seekVideoToTime(video, exportWindow.trimStart, signal);
  await waitForVideoFrame(video, signal);
  if (signal.aborted) return null;

  drawFrame();
  const canvasStream = canvas.captureStream(30);
  const canvasTrack = canvasStream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  const videoStreamTracks = canvasStream.getTracks();
  const combinedStream = new MediaStream([...videoStreamTracks, ...audioTracks]);

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      videoBitsPerSecond: 6_000_000,
      ...(format.mimeType ? { mimeType: format.mimeType } : {}),
    });
  } catch (error) {
    for (const track of videoStreamTracks) track.stop();
    throw error;
  }

  const chunks: Blob[] = [];
  reportProgress(10, `Gravando vídeo em ${dimensionsLabel}…`, format.label, true);

  return new Promise<Blob | null>((resolve, reject) => {
    let finished = false;
    let frame = 0;
    let endFlushTimer = 0;

    const hasReachedTrimEnd = () =>
      exportWindow.trimEnd !== null && video.currentTime >= exportWindow.trimEnd - 0.015;

    const cleanup = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(endFlushTimer);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      signal.removeEventListener('abort', handleAbort);
      for (const track of videoStreamTracks) track.stop();
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') recorder.stop();
    };
    const handleEnded = () => {
      if (finished || endFlushTimer) return;
      video.pause();
      drawFrame();
      canvasTrack.requestFrame?.();
      reportProgress(98, 'Finalizando arquivo…', format.label, true);
      endFlushTimer = window.setTimeout(finish, exportWindow.trimEnd !== null ? 25 : 60);
    };
    const handleTimeUpdate = () => {
      if (!finished && !signal.aborted && hasReachedTrimEnd()) {
        handleEnded();
      }
    };
    const handleAbort = () => {
      finish();
      cleanup();
      resolve(null);
    };
    const render = () => {
      if (finished || signal.aborted) return;
      drawFrame();
      const elapsed = Math.max(0, video.currentTime - exportWindow.trimStart);
      const percent = estimateFallbackProgress(elapsed, exportWindow.clipDuration);
      const text = exportWindow.clipDuration !== null
        ? `Renderizando ${Math.min(elapsed, exportWindow.clipDuration).toFixed(1)}s / ${exportWindow.clipDuration.toFixed(1)}s`
        : `Renderizando ${elapsed.toFixed(1)}s…`;
      reportProgress(percent, text, format.label);
      if (video.ended || hasReachedTrimEnd()) {
        handleEnded();
      } else {
        frame = requestAnimationFrame(render);
      }
    };

    recorder.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data);
    };
    recorder.onerror = () => {
      finished = true;
      cleanup();
      reject(new Error('Erro durante a gravação do vídeo.'));
    };
    recorder.onstop = () => {
      finished = true;
      cleanup();
      resolve(new Blob(chunks, { type: recorder.mimeType || format.mimeType || 'video/webm' }));
    };

    video.addEventListener('ended', handleEnded);
    video.addEventListener('timeupdate', handleTimeUpdate);
    signal.addEventListener('abort', handleAbort);

    void video.play().then(() => {
      if (signal.aborted) {
        handleAbort();
        return;
      }
      try {
        recorder.start(250);
      } catch (error) {
        cleanup();
        reject(error);
        return;
      }
      canvasTrack.requestFrame?.();
      if (video.ended || hasReachedTrimEnd()) {
        handleEnded();
      } else {
        frame = requestAnimationFrame(render);
      }
    }).catch((error: unknown) => {
      cleanup();
      if (signal.aborted) resolve(null);
      else reject(error);
    });
  });
}

export async function renderStageAsVideoBlob({
  artboardEl,
  videoEl,
  videoBlob,
  loadVideoBlob,
  background,
  formatId,
  signal,
  onProgress,
}: Omit<VideoExportOptions, 'filename'>): Promise<RenderedExportArtifact | null> {
  if (signal.aborted) return null;

  const dimensionsLabel = getFormatDimensionsLabel(formatId);
  const reportProgress = createThrottledProgress(onProgress, 150);
  const fallbackLabel = getPreferredVideoMime(!background.videoMuted).label;
  reportProgress(
    4,
    `Preparando camada visual em ${dimensionsLabel}…`,
    hasWebCodecsSupport() ? getDefaultVideoExportLabel() : fallbackLabel,
    true,
  );

  await waitForStagePaint(signal);
  const { overlayCanvas, frostedRegions } = await captureOverlayAndBackdrops(artboardEl, formatId);

  try {
    if (signal.aborted) return null;

    reportProgress(7, 'Carregando vídeo original…', undefined, true);
    const resolvedBlob = await resolveVideoBlobSource({
      videoBlob,
      loadVideoBlob,
      background,
      signal,
    });
    if (signal.aborted) return null;

    const probeMeta: VideoProbeMeta = {
      checked: false,
      hasAudio: true,
      duration: null,
    };

    if (resolvedBlob && hasWebCodecsSupport()) {
      try {
        const mp4Blob = await exportVideoWithMediabunny(
          resolvedBlob,
          overlayCanvas,
          frostedRegions,
          background,
          formatId,
          signal,
          reportProgress,
          probeMeta,
        );
        if (signal.aborted) return null;
        if (mp4Blob && mp4Blob.size > 128) {
          return { blob: mp4Blob, extension: 'mp4', formatLabel: 'MP4' };
        }
      } catch (error) {
        if (signal.aborted) return null;
        console.warn('WebCodecs/Mediabunny indisponível para este vídeo, acionando fallback:', error);
      }
    }

    if (signal.aborted) return null;
    if (resolvedBlob && !probeMeta.checked) {
      await probeVideoBlobMeta(resolvedBlob, probeMeta);
      if (signal.aborted) return null;
    }
    const resolvedFallbackAudio = !background.videoMuted && probeMeta.hasAudio;
    reportProgress(
      8,
      'Alternando para modo de compatibilidade…',
      getPreferredVideoMime(resolvedFallbackAudio).label,
      true,
    );

    const fallback = await exportVideoWithMediaRecorder(
      resolvedBlob,
      videoEl,
      overlayCanvas,
      frostedRegions,
      background,
      formatId,
      signal,
      reportProgress,
      probeMeta,
    );
    if (signal.aborted || !fallback) return null;

    const extension = fallback.blob.type.startsWith('video/mp4') ? 'mp4' : fallback.format.extension;
    return {
      blob: fallback.blob,
      extension,
      formatLabel: fallback.format.label,
    };
  } finally {
    overlayCanvas.width = 0;
    overlayCanvas.height = 0;
  }
}

export async function exportStageAsVideo({
  filename,
  onProgress,
  signal,
  ...options
}: VideoExportOptions): Promise<void> {
  const artifact = await renderStageAsVideoBlob({
    ...options,
    signal,
    onProgress,
  });
  if (signal.aborted || !artifact) return;
  onProgress(100, 'Download concluído!', artifact.formatLabel);
  triggerBlobDownload(artifact.blob, `${filename}.${artifact.extension}`, 30_000);
}
