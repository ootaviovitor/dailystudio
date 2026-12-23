import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getFormat } from '../formats';
import { isBuiltInMedia } from '../store/workspaceModel';
import { readMedia, type LibraryProject } from '../store/workspaceData';

type MediaState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ready'; url: string; kind: 'image' | 'video' };

const FALLBACK_GRADIENT = 'linear-gradient(160deg, #18181B 0%, #101013 55%, #09090B 100%)';

export function ProjectThumbnail({ project, account }: { project: LibraryProject; account: string }) {
  const format = getFormat(project.formatId);
  const background = project.document?.screens[0]?.background;
  const localMediaId = background?.localMediaId;
  const [media, setMedia] = useState<MediaState>({ status: 'none' });

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | undefined;
    if (!localMediaId) {
      setMedia({ status: 'none' });
      return;
    }
    setMedia({ status: 'loading' });
    void readMedia(account, localMediaId).then((stored) => {
      if (cancelled) return;
      if (!stored) {
        setMedia({ status: 'missing' });
        return;
      }
      objectUrl = URL.createObjectURL(stored.file);
      setMedia({
        status: 'ready',
        url: objectUrl,
        kind: stored.file.type.startsWith('video/') ? 'video' : 'image',
      });
    }).catch(() => {
      if (!cancelled) setMedia({ status: 'missing' });
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [account, localMediaId]);

  const isLocalMedia = Boolean(localMediaId);
  const hasBuiltInMedia = background?.type === 'image' && isBuiltInMedia(background.mediaUrl);
  const missingLocalMedia = isLocalMedia && media.status === 'missing';
  const showFallbackMedia = !background
    || missingLocalMedia
    || (background.type === 'image' && !hasBuiltInMedia && !isLocalMedia);
  const fallbackStyle = showFallbackMedia
    ? { backgroundImage: background?.gradient ? background.gradient : FALLBACK_GRADIENT }
    : background?.type === 'gradient'
      ? { backgroundImage: background.gradient }
      : background?.type === 'solid'
        ? { backgroundColor: background.color }
        : hasBuiltInMedia && background?.mediaUrl
          ? { backgroundImage: `url("${background.mediaUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
          : { backgroundColor: '#101013' };

  const overlayOpacity = showFallbackMedia ? 0 : Math.min(0.75, Math.max(0, background?.overlayOpacity ?? 0));
  const layerCount = project.document?.screens[0]?.layers.length ?? 0;

  return (
    <div className="relative flex h-[216px] w-full items-center justify-center overflow-hidden rounded-xl border border-ds-border-subtle bg-[radial-gradient(circle_at_50%_35%,#1b1b22_0%,#0c0c10_72%)]">
      <div
        className="relative h-full shrink-0 overflow-hidden rounded-lg bg-ds-panel shadow-[0_18px_38px_rgba(0,0,0,0.6)] ring-1 ring-white/20"
        style={{ aspectRatio: `${format.width} / ${format.height}` }}
      >
        <div className="absolute inset-0" style={fallbackStyle} aria-hidden="true" />
        {isLocalMedia && media.status === 'ready' && media.kind === 'image' && (
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url("${media.url}")` }}
            aria-hidden="true"
          />
        )}
        {isLocalMedia && media.status === 'ready' && media.kind === 'video' && (
          <video
            src={media.url}
            muted
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-cover"
            aria-hidden="true"
          />
        )}
        {overlayOpacity > 0 && (
          <div
            className="absolute inset-0"
            style={{ backgroundColor: background?.overlayColor ?? '#000000', opacity: overlayOpacity }}
            aria-hidden="true"
          />
        )}
        {showFallbackMedia && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-ds-text-metadata">
            <ImageOff size={18} strokeWidth={1.6} aria-hidden="true" />
            {missingLocalMedia && (
              <span className="rounded bg-black/80 px-2 py-0.5 text-center text-[10px] font-medium leading-tight text-ds-text-secondary">
                Mídia neste navegador
              </span>
            )}
          </div>
        )}
        {!showFallbackMedia && layerCount > 0 && (
          <div className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 font-ui-mono text-[10px] text-ds-text">
            {layerCount} {layerCount === 1 ? 'camada' : 'camadas'}
          </div>
        )}
      </div>
    </div>
  );
}
