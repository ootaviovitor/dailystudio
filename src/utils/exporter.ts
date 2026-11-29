import { toPng } from 'html-to-image';
import { BackgroundConfig, CANVAS_HEIGHT, CANVAS_WIDTH } from '../types';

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

function drawCoverVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  background: BackgroundConfig
) {
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const vw = video.videoWidth || CANVAS_WIDTH;
  const vh = video.videoHeight || CANVAS_HEIGHT;
  const coverScale = Math.max(CANVAS_WIDTH / vw, CANVAS_HEIGHT / vh);
  const drawW = vw * coverScale * background.scale;
  const drawH = vh * coverScale * background.scale;

  const dx = (CANVAS_WIDTH - drawW) / 2 + (background.offsetX / 100) * CANVAS_WIDTH;
  const dy = (CANVAS_HEIGHT - drawH) / 2 + (background.offsetY / 100) * CANVAS_HEIGHT;

  ctx.drawImage(video, dx, dy, drawW, drawH);

  if (background.overlayOpacity > 0) {
    ctx.save();
    ctx.fillStyle = background.overlayColor || '#000000';
    ctx.globalAlpha = background.overlayOpacity;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.restore();
  }
}

async function captureTransparentOverlayPng(artboardEl: HTMLElement): Promise<string> {
  return toPng(artboardEl, {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    pixelRatio: 1,
    cacheBust: true,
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

export async function exportStageAsPng(
  artboardEl: HTMLElement,
  background: BackgroundConfig,
  videoEl?: HTMLVideoElement | null,
  signal?: AbortSignal
): Promise<void> {
  await document.fonts.ready;
  // Wait a frame so UI cleanly hides selection handles & safe area
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  if (background.type === 'video' && videoEl && videoEl.readyState >= 2) {
    const overlayDataUrl = await captureTransparentOverlayPng(artboardEl);
    const overlayImg = await loadImage(overlayDataUrl);

    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao inicializar contexto 2D do canvas.');

    drawCoverVideoFrame(ctx, videoEl, background);
    ctx.drawImage(overlayImg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const finalDataUrl = canvas.toDataURL('image/png');
    signal?.throwIfAborted();
    triggerDownload(finalDataUrl, 'story-design.png');
    return;
  }

  const dataUrl = await toPng(artboardEl, {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    pixelRatio: 1,
    cacheBust: true,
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
  triggerDownload(dataUrl, 'story-design.png');
}

export function getPreferredVideoMime(): { mimeType: string; extension: 'mp4' | 'webm'; label: string } {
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
  signal: AbortSignal;
  onProgress: (percent: number, statusText: string) => void;
}

export async function exportStageAsVideo({
  artboardEl,
  videoEl,
  background,
  signal,
  onProgress,
}: VideoExportOptions): Promise<void> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Seu navegador não suporta MediaRecorder para exportação de vídeo.');
  }

  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  if (signal.aborted) return;

  onProgress(5, 'Capturando textos e widgets em 1080×1920...');
  const overlayDataUrl = await captureTransparentOverlayPng(artboardEl);
  if (signal.aborted) return;

  const overlayImg = await loadImage(overlayDataUrl);
  if (signal.aborted) return;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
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

  videoEl.pause();
  videoEl.loop = false;

  // Seek to start cleanly
  if (videoEl.currentTime > 0.02) {
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        videoEl.removeEventListener('seeked', onSeeked);
        resolve();
      };
      videoEl.addEventListener('seeked', onSeeked, { once: true });
      videoEl.currentTime = 0;
    });
  }

  if (signal.aborted) {
    restoreVideo();
    return;
  }

  // Draw initial frame before starting MediaRecorder
  drawCoverVideoFrame(ctx, videoEl, background);
  ctx.drawImage(overlayImg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const canvasStream = canvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  // Attempt to attach audio track from the background video if unmuted and supported
  try {
    const captureFn =
      (videoEl as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream })
        .captureStream ||
      (videoEl as HTMLVideoElement & { mozCaptureStream?: () => MediaStream }).mozCaptureStream;
    if (captureFn && !prevMuted) {
      const vidStream = captureFn.call(videoEl);
      const audioTracks = vidStream.getAudioTracks();
      if (audioTracks.length > 0) {
        tracks.push(...audioTracks);
      }
    }
  } catch {
    // Proceed cleanly with video-only track if audio capture is restricted
  }

  const combinedStream = new MediaStream(tracks);
  const { mimeType, extension } = getPreferredVideoMime();

  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: 6_000_000,
  };
  if (mimeType) {
    recorderOptions.mimeType = mimeType;
  }

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(combinedStream, recorderOptions);

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  let rafId = 0;
  const duration = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 10;

  onProgress(10, 'Gravando vídeo em 1080×1920...');

  await new Promise<void>((resolve, reject) => {
    let finished = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      videoEl.removeEventListener('ended', handleEnded);
      signal.removeEventListener('abort', handleAbort);
      canvasStream.getTracks().forEach((t) => t.stop());
    };

    const finishRecording = () => {
      if (finished) return;
      finished = true;
      cleanup();
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    const handleEnded = () => {
      drawCoverVideoFrame(ctx, videoEl, background);
      ctx.drawImage(overlayImg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      onProgress(98, 'Finalizando arquivo...');
      finishRecording();
    };

    const handleAbort = () => {
      if (finished) return;
      finished = true;
      cleanup();
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      restoreVideo();
      resolve();
    };

    recorder.onerror = () => {
      cleanup();
      restoreVideo();
      reject(new Error('Erro durante a gravação do vídeo.'));
    };

    recorder.onstop = () => {
      if (signal.aborted) {
        restoreVideo();
        resolve();
        return;
      }
      const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      onProgress(100, 'Download concluído!');
      triggerDownload(url, `story-design.${extension}`);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      restoreVideo();
      resolve();
    };

    signal.addEventListener('abort', handleAbort);
    videoEl.addEventListener('ended', handleEnded);

    const renderLoop = () => {
      if (finished || signal.aborted) return;
      drawCoverVideoFrame(ctx, videoEl, background);
      ctx.drawImage(overlayImg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      const pct = Math.min(96, Math.max(10, Math.round((videoEl.currentTime / duration) * 86) + 10));
      onProgress(pct, `Renderizando ${videoEl.currentTime.toFixed(1)}s / ${duration.toFixed(1)}s`);

      if (videoEl.ended || videoEl.currentTime >= duration - 0.04) {
        handleEnded();
        return;
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    recorder.start(250);
    videoEl
      .play()
      .then(() => {
        rafId = requestAnimationFrame(renderLoop);
      })
      .catch((err) => {
        cleanup();
        restoreVideo();
        reject(err instanceof Error ? err : new Error('Não foi possível reproduzir o vídeo para gravação.'));
      });
  });
}
