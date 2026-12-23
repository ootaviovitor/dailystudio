import { getFormat } from '../formats.ts';
import type { BackgroundConfig, ProjectFormatId } from '../types.ts';

export const MIN_VIDEO_TRIM_SPAN = 0.2;

export interface VideoExportWindow {
  trimStart: number;
  trimEnd: number | null;
  clipDuration: number | null;
  hasTrim: boolean;
  discardAudio: boolean;
}

function slugifyExportSegment(value: string, fallback: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .slice(0, 64)
    .replace(/^-+|-+$/g, '') || fallback;
}

export function exportFileBase(project: string, screen: string, index: number): string {
  const position = String(index + 1).padStart(2, '0');
  return `${slugifyExportSegment(project, 'projeto')}-${position}-${slugifyExportSegment(screen, 'tela')}`;
}

export function formatBatchZipBase(project: string): string {
  return `${slugifyExportSegment(project, 'projeto')}-telas`;
}

export function computeBatchWeightedProgress(
  screenIndex: number,
  totalScreens: number,
  screenPercent: number,
): number {
  if (totalScreens <= 0) return 0;
  const clampedScreen = Math.min(100, Math.max(0, screenPercent));
  const ratio = (screenIndex + clampedScreen / 100) / totalScreens;
  return Math.min(95, Math.max(2, Math.round(2 + ratio * 93)));
}

export function resolveVideoExportWindow(
  background: Pick<BackgroundConfig, 'videoMuted' | 'videoTrimStart' | 'videoTrimEnd'>,
  sourceDuration: number | null,
): VideoExportWindow {
  const discardAudio = Boolean(background.videoMuted);
  const rawStart =
    typeof background.videoTrimStart === 'number' && Number.isFinite(background.videoTrimStart)
      ? Math.max(0, background.videoTrimStart)
      : 0;
  const rawEnd =
    typeof background.videoTrimEnd === 'number'
    && Number.isFinite(background.videoTrimEnd)
    && background.videoTrimEnd > 0
      ? background.videoTrimEnd
      : null;

  if (sourceDuration !== null && Number.isFinite(sourceDuration) && sourceDuration > 0) {
    const safeMinSpan = Math.min(MIN_VIDEO_TRIM_SPAN, sourceDuration * 0.5);
    const maxStart = Math.max(0, sourceDuration - safeMinSpan);
    const trimStart = Math.min(rawStart, maxStart);
    const minEnd = Math.min(sourceDuration, trimStart + safeMinSpan);
    const clampedEnd = rawEnd !== null ? Math.min(sourceDuration, Math.max(rawEnd, minEnd)) : sourceDuration;
    const trimEnd = clampedEnd < sourceDuration - 0.02 ? clampedEnd : null;
    const effectiveStart = trimStart > 0.02 ? trimStart : 0;
    const effectiveEnd = trimEnd ?? sourceDuration;
    return {
      trimStart: effectiveStart,
      trimEnd,
      clipDuration: Math.max(0.05, effectiveEnd - effectiveStart),
      hasTrim: effectiveStart > 0 || trimEnd !== null,
      discardAudio,
    };
  }

  const effectiveStart = rawStart > 0.02 ? rawStart : 0;
  const trimEnd = rawEnd !== null && rawEnd > effectiveStart + MIN_VIDEO_TRIM_SPAN ? rawEnd : null;
  return {
    trimStart: effectiveStart,
    trimEnd,
    clipDuration: trimEnd !== null ? Math.max(0.05, trimEnd - effectiveStart) : null,
    hasTrim: effectiveStart > 0 || trimEnd !== null,
    discardAudio,
  };
}

function roundTenths(value: number): number {
  return Math.round(value * 10) / 10;
}

export function normalizeVideoTrimStartInput(
  candidateSeconds: number | null,
  resolvedEndSeconds: number | null,
  validDurationSeconds: number | null,
): number | undefined | null {
  if (candidateSeconds === null || !Number.isFinite(candidateSeconds) || candidateSeconds < 0) {
    return null;
  }
  const ceiling = resolvedEndSeconds ?? validDurationSeconds;
  const maxBound = ceiling !== null
    ? Math.max(0, roundTenths(ceiling - Math.min(MIN_VIDEO_TRIM_SPAN, ceiling * 0.5)))
    : roundTenths(candidateSeconds);
  const clamped = Math.min(Math.max(0, roundTenths(candidateSeconds)), maxBound);
  return clamped <= 0.02 ? undefined : clamped;
}

export function normalizeVideoTrimEndInput(
  candidateSeconds: number | null,
  trimStartSeconds: number,
  validDurationSeconds: number | null,
): number | undefined | null {
  if (candidateSeconds === null || !Number.isFinite(candidateSeconds) || candidateSeconds < 0) {
    return null;
  }
  const minSpan = validDurationSeconds !== null
    ? Math.min(MIN_VIDEO_TRIM_SPAN, validDurationSeconds * 0.5)
    : MIN_VIDEO_TRIM_SPAN;
  const minBound = roundTenths(trimStartSeconds + minSpan);
  const rounded = roundTenths(candidateSeconds);
  if (validDurationSeconds === null) {
    return Math.max(rounded, minBound);
  }
  const upperBound = roundTenths(validDurationSeconds);
  const clamped = Math.min(upperBound, Math.max(rounded, Math.min(minBound, upperBound)));
  return clamped >= validDurationSeconds - 0.05 ? undefined : clamped;
}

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
