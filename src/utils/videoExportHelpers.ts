import { getFormat } from '../formats.ts';
import type { ProjectFormatId } from '../types.ts';

export type VideoMimeCandidate = {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
};

export interface FrameRateProbeLike {
  underlyingFrameRate: number | null;
  bestGuessFrameRate: number;
  frameRateIsConstant: boolean;
  probedPacketCount: number;
}

const REFERENCE_VIDEO_PIXELS = 1080 * 1920;
const REFERENCE_VIDEO_BITRATE = 8_000_000;
const MIN_VIDEO_BITRATE = 4_500_000;

export function hasWebCodecsSupport(): boolean {
  return (
    typeof VideoEncoder !== 'undefined'
    && typeof VideoDecoder !== 'undefined'
    && typeof VideoFrame !== 'undefined'
    && typeof OffscreenCanvas !== 'undefined'
  );
}

export function buildVideoMimeCandidates(hasAudio = true): VideoMimeCandidate[] {
  if (hasAudio) {
    return [
      { mimeType: 'video/mp4;codecs=avc1.64002A,mp4a.40.2', extension: 'mp4', label: 'MP4' },
      { mimeType: 'video/mp4;codecs=avc1.4D402A,mp4a.40.2', extension: 'mp4', label: 'MP4' },
      { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4' },
      { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
      { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9)' },
      { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8)' },
      { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
    ];
  }

  return [
    { mimeType: 'video/mp4;codecs=avc1.64002A', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/mp4;codecs=avc1.4D402A', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm', label: 'WebM (VP9)' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm', label: 'WebM (VP8)' },
    { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
  ];
}

export function selectSupportedVideoFormats(
  hasAudio = true,
  isTypeSupported?: (mimeType: string) => boolean,
): VideoMimeCandidate[] {
  const checker = isTypeSupported ?? (
    typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null
  );

  if (!checker) {
    return [{ mimeType: '', extension: 'webm', label: 'WebM' }];
  }

  const supported = buildVideoMimeCandidates(hasAudio).filter((candidate) => {
    try {
      return checker(candidate.mimeType);
    } catch {
      return false;
    }
  });

  if (supported.length > 0) {
    return supported;
  }

  return [{ mimeType: '', extension: 'webm', label: 'WebM' }];
}

export function getPreferredVideoMime(hasAudio = true): VideoMimeCandidate {
  return selectSupportedVideoFormats(hasAudio)[0];
}

export function getDefaultVideoExportLabel(): string {
  return hasWebCodecsSupport() ? 'MP4' : getPreferredVideoMime().label;
}

export function getVideoTargetBitrate(formatId: ProjectFormatId): number {
  const { width, height } = getFormat(formatId);
  const scaled = Math.round((REFERENCE_VIDEO_BITRATE * width * height) / REFERENCE_VIDEO_PIXELS);
  return Math.max(MIN_VIDEO_BITRATE, scaled);
}

/**
 * Picks a constant, encoder-safe output frame rate from Mediabunny metrics:
 * preserves rates up to 60 fps and caps higher or single-frame rates to 30 fps.
 */
export function resolveTargetVideoFrameRate(
  metrics: FrameRateProbeLike | null | undefined,
): number | undefined {
  if (!metrics || metrics.probedPacketCount < 2) {
    return 30;
  }
  const candidate = metrics.underlyingFrameRate ?? metrics.bestGuessFrameRate;
  if (!Number.isFinite(candidate) || candidate <= 0) {
    return 30;
  }
  if (candidate > 60) {
    return 30;
  }
  if (candidate < 1) {
    return metrics.frameRateIsConstant ? undefined : 15;
  }
  return Math.round(candidate * 1000) / 1000;
}

export function estimateFallbackProgress(
  currentTimeSeconds: number,
  durationSeconds: number | null,
): number {
  const safeTime = Math.max(0, Number.isFinite(currentTimeSeconds) ? currentTimeSeconds : 0);
  if (durationSeconds !== null && Number.isFinite(durationSeconds) && durationSeconds > 0) {
    return Math.min(96, Math.max(10, Math.round((safeTime / durationSeconds) * 86) + 10));
  }
  // When WebM lacks duration metadata (Infinity), advance asymptotically without clipping at 10s.
  return Math.min(94, Math.max(10, Math.round(10 + 84 * (1 - Math.exp(-safeTime / 15)))));
}

export function createThrottledProgress(
  onProgress: (percent: number, statusText: string, format?: string) => void,
  intervalMs = 150,
  now: () => number = () => Date.now(),
) {
  let lastEmittedAt = -Infinity;
  let lastFormat: string | undefined;

  return (percent: number, statusText: string, format?: string, immediate = false) => {
    const current = now();
    const formatChanged = format !== undefined && format !== lastFormat;
    if (!immediate && !formatChanged && percent < 98 && current - lastEmittedAt < intervalMs) {
      return;
    }
    lastEmittedAt = current;
    if (format !== undefined) {
      lastFormat = format;
    }
    onProgress(percent, statusText, format);
  };
}
