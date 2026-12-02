export const UPLOAD_SESSION_MINUTES = 10;
export const UPLOAD_SESSION_MS = UPLOAD_SESSION_MINUTES * 60 * 1000;
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_UPLOAD_FILES = 10;
export const MAX_UPLOAD_SESSION_BYTES = 250 * 1024 * 1024;

export const ALLOWED_UPLOAD_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export type UploadFileType = 'image' | 'video';

export function uploadFileType(mime: string): UploadFileType | null {
  if (!ALLOWED_UPLOAD_TYPES.includes(mime as (typeof ALLOWED_UPLOAD_TYPES)[number])) return null;
  return mime.startsWith('image/') ? 'image' : 'video';
}

export function uploadExtension(mime: string): string {
  switch (mime) {
    case 'image/jpeg': return 'jpg';
    case 'image/png': return 'png';
    case 'image/webp': return 'webp';
    case 'video/mp4': return 'mp4';
    case 'video/webm': return 'webm';
    case 'video/quicktime': return 'mov';
    default: return 'bin';
  }
}
