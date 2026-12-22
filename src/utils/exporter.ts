import { toPng } from 'html-to-image';
import type { BackgroundConfig, ProjectFormatId } from '../types.ts';
import { getFormat, getFormatDimensionsLabel } from '../formats.ts';
import { getBackgroundGeometry } from './backgroundFraming.ts';

export function exportFileBase(project: string, screen: string, index: number) {
  const slug = (value: string, fallback: string) => value.normalize('NFD')
    .replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')
    .slice(0, 64).replace(/^-+|-+$/g, '') || fallback;
  const position = String(index + 1).padStart(2, '0');
  return `${slug(project, 'projeto')}-${position}-${slug(screen, 'tela')}`;
}

function triggerDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export function getExportSize(formatId: ProjectFormatId) {
  const { width, height } = getFormat(formatId);
  return { width, height };
}

function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  background: BackgroundConfig,
  formatId: ProjectFormatId,
) {
  const { width, height } = getExportSize(formatId);
  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, width, height);

  const { rect } = getBackgroundGeometry(background, {
    width: video.videoWidth || width,
    height: video.videoHeight || height,
  }, formatId);
  ctx.drawImage(video, rect.left, rect.top, rect.width, rect.height);

  if (background.overlayOpacity > 0) {
    ctx.save();
    ctx.fillStyle = background.overlayColor || '#000000';
    ctx.globalAlpha = background.overlayOpacity;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

async function captureTransparentOverlayPng(
  artboardEl: HTMLElement,
  formatId: ProjectFormatId,
): Promise<string> {
  const { width, height } = getExportSize(formatId);
  return toPng(artboardEl, {
    width,
    height,
    pixelRatio: 1,
    backgroundColor: 'transparent',
    style: {
      transform: 'scale(1)',
      transformOrigin: 'top left',
      background: 'transparent',
      backgroundColor: 'transparent',
    },
    filter: (node) => {
      if (node instanceof HTMLElement) {
        if (node.dataset.exportIgnore === 'true') return false;
        if (node.dataset.exportBackground === 'true') return false;
      }
      return true;
    },
  });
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
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    }
    function onReady() {
      cleanup();
      resolve();
    }
    function onError() {
      cleanup();
      reject(failure);
    }
    function onAbort() {
      cleanup();
      reject(signal?.reason);
    }
    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function exportStageAsPng(
  artboardEl: HTMLElement,
  background: BackgroundConfig,
  filename: string,
  formatId: ProjectFormatId,
  videoEl?: HTMLVideoElement | null,
  signal?: AbortSignal
): Promise<void> {
  const { width, height } = getExportSize(formatId);
  await document.fonts.ready;
  if (background.type === 'image') {
    await artboardEl.querySelector<HTMLImageElement>('[data-export-background="true"] img')?.decode();
  }
  // Wait a frame so UI cleanly hides selection handles & safe area
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  if (background.type === 'video' && videoEl) {
    await waitForVideoFrame(videoEl, signal);
    const overlayDataUrl = await captureTransparentOverlayPng(artboardEl, formatId);
    const overlayImg = await loadImage(overlayDataUrl);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao inicializar contexto 2D do canvas.');

    drawVideoFrame(ctx, videoEl, background, formatId);
    ctx.drawImage(overlayImg, 0, 0, width, height);

    const finalDataUrl = canvas.toDataURL('image/png');
    signal?.throwIfAborted();
    triggerDownload(finalDataUrl, filename + '.png');
    return;
  }

  const dataUrl = await toPng(artboardEl, {
    width,
    height,
    pixelRatio: 1,
    style: {
      transform: 'scale(1)',
      transformOrigin: 'top left',
    },
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
        return false;
      }
      return true;
    },
  });

  signal?.throwIfAborted();
  triggerDownload(dataUrl, filename + '.png');
}

type VideoFormat = { mimeType: string; extension: 'mp4' | 'webm'; label: string };

const webmFallback: VideoFormat = {
  mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8)',
};

export function getPreferredVideoMime(): VideoFormat {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', extension: 'webm', label: 'WebM' };
  }

  const candidates: { mime: string; ext: 'mp4' | 'webm'; label: string }[] = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4' },
    { mime: 'video/mp4', ext: 'mp4', label: 'MP4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9)' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8)' },
    { mime: 'video/webm', ext: 'webm', label: 'WebM' },
  ];

  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) {
      return { mimeType: c.mime, extension: c.ext, label: c.label };
    }
  }
  return { mimeType: '', extension: 'webm', label: 'WebM' };
}

export interface VideoExportOptions {
  artboardEl: HTMLElement;
  videoEl: HTMLVideoElement;
  background: BackgroundConfig;
  filename: string;
  formatId: ProjectFormatId;
  signal: AbortSignal;
  onProgress: (percent: number, statusText: string, format?: string) => void;
}

export async function exportStageAsVideo({
  artboardEl,
  videoEl,
  background,
  filename,
  formatId,
  signal,
  onProgress,
}: VideoExportOptions): Promise<void> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Seu navegador não suporta MediaRecorder para exportação de vídeo.');
  }

  const { width, height } = getExportSize(formatId);
  const dimensionsLabel = getFormatDimensionsLabel(formatId);
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  if (signal.aborted) return;
  await waitForVideoFrame(videoEl, signal);

  onProgress(5, `Capturando textos e widgets em ${dimensionsLabel}...`);
  const overlayDataUrl = await captureTransparentOverlayPng(artboardEl, formatId);
  if (signal.aborted) return;

  const overlayImg = await loadImage(overlayDataUrl);
  if (signal.aborted) return;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível criar o canvas offscreen.');

  // Save current video state so we can restore after export
  const prevLoop = videoEl.loop;
  const prevMuted = videoEl.muted;
  const prevTime = videoEl.currentTime;
  const wasPlaying = !videoEl.paused;

  const restoreVideo = () => {
    videoEl.pause();
    videoEl.loop = prevLoop;
    videoEl.muted = prevMuted;
    try {
      videoEl.currentTime = prevTime;
    } catch {
      // Ignore seek error
    }
    if (wasPlaying) {
      videoEl.play().catch(() => {});
    }
  };

  const drawFrame = () => {
    drawVideoFrame(ctx, videoEl, background, formatId);
    ctx.drawImage(overlayImg, 0, 0, width, height);
  };
  const preferred = getPreferredVideoMime();
  const formats = [preferred];
  if (preferred.mimeType !== webmFallback.mimeType && MediaRecorder.isTypeSupported(webmFallback.mimeType)) {
    formats.push(webmFallback);
  }

  videoEl.pause();
  videoEl.loop = false;
  try {
    for (const format of formats) {
      try {
        const blob = await recordVideo(canvas, videoEl, drawFrame, signal, onProgress, format, dimensionsLabel);
        if (signal.aborted) return;
        // An encoder can report success and emit only the container header.
        if (!blob || blob.size <= 128) throw new Error('A gravação não produziu um vídeo válido.');
        const url = URL.createObjectURL(blob);
        onProgress(100, 'Download concluído!', format.label);
        const extension = blob.type.startsWith('video/mp4') ? 'mp4' : format.extension;
        triggerDownload(url, filename + '.' + extension);
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        return;
      } catch (error) {
        if (signal.aborted) return;
        if (format === formats.at(-1)) throw error;
      }
    }
  } finally {
    restoreVideo();
  }
}

async function recordVideo(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  drawFrame: () => void,
  signal: AbortSignal,
  onProgress: VideoExportOptions['onProgress'],
  format: VideoFormat,
  dimensionsLabel: string,
): Promise<Blob | null> {
  video.pause();
  if (video.currentTime > 0.02) {
    await new Promise<void>((resolve) => {
      const finishSeek = () => {
        video.removeEventListener('seeked', finishSeek);
        signal.removeEventListener('abort', finishSeek);
        resolve();
      };
      video.addEventListener('seeked', finishSeek);
      signal.addEventListener('abort', finishSeek);
      video.currentTime = 0;
      if (signal.aborted) finishSeek();
    });
  }
  if (signal.aborted) return null;

  drawFrame();
  const canvasStream = canvas.captureStream(30);
  const canvasTrack = canvasStream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  const tracks: MediaStreamTrack[] = [canvasTrack];
  try {
    const source = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const capture = source.captureStream ?? source.mozCaptureStream;
    if (capture && !video.muted) {
      tracks.push(...capture.call(video).getAudioTracks());
    }
  } catch {
    // Audio capture is optional. Keep recording the canvas if it is unavailable.
  }
  const combinedStream = new MediaStream(tracks);
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      videoBitsPerSecond: 6_000_000,
      ...(format.mimeType ? { mimeType: format.mimeType } : {}),
    });
  } catch (error) {
    for (const track of tracks) track.stop();
    throw error;
  }

  const chunks: Blob[] = [];
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
  onProgress(10, `Gravando vídeo em ${dimensionsLabel}...`, format.label);

  return new Promise<Blob | null>((resolve, reject) => {
    let finished = false;
    let frame = 0;
    const cleanup = () => {
      cancelAnimationFrame(frame);
      video.removeEventListener('ended', handleEnded);
      signal.removeEventListener('abort', handleAbort);
      for (const track of tracks) track.stop();
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') recorder.stop();
    };
    const handleEnded = () => {
      drawFrame();
      canvasTrack.requestFrame?.();
      onProgress(98, 'Finalizando arquivo...');
      finish();
    };
    const handleAbort = () => {
      finish();
      cleanup();
      resolve(null);
    };
    const render = () => {
      if (finished) return;
      drawFrame();
      const percent = Math.min(96, Math.max(10, Math.round((video.currentTime / duration) * 86) + 10));
      onProgress(percent, 'Renderizando ' + video.currentTime.toFixed(1) + 's / ' + duration.toFixed(1) + 's');
      if (video.ended || video.currentTime >= duration - 0.04) {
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

    try {
      recorder.start(250);
    } catch (error) {
      cleanup();
      reject(error);
      return;
    }

    // Keep the canvas track alive until the recorder delivers its final chunk.
    video.addEventListener('ended', handleEnded);
    signal.addEventListener('abort', handleAbort);
    drawFrame();
    canvasTrack.requestFrame?.();
    void video.play().then(render).catch((error: unknown) => {
      finish();
      cleanup();
      reject(error);
    });
  });
}
