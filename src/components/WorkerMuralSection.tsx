import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  WorkerActivityRecord,
  WorkerActivityRsvpRecord,
  WorkerActivityRsvpResponse,
  WorkerMuralCategory,
  WorkerMuralComment,
  WorkerMuralMediaItem,
  WorkerMuralMediaKind,
  WorkerMuralPost,
  WorkerMuralReaction,
  WorkerMuralReactionType,
  WorkerPortalProfile,
} from '../types';
import {
  WORKER_ACTIVITY_KIND_LABELS,
  WORKER_ACTIVITY_RSVP_LABELS,
  WORKER_MURAL_CATEGORY_LABELS,
} from '../types';
import { ConfirmActionModal } from './ConfirmActionModal';
import { FloatingActionButton } from './FloatingActionButton';
import {
  activityCoversDate,
  buildMonthGrid,
  getTodayIso,
  MONTH_NAMES_PT,
  WEEKDAYS_SHORT_PT,
} from './WorkerActivitiesSection';
import {
  addMuralComment,
  createMuralPost,
  deleteMuralComment,
  deleteMuralPost,
  getCachedMuralVideoBlobUrl,
  loadChunkedMuralVideoBlobUrl,
  setWorkerMuralReaction,
  submitWorkerActivityRsvp,
  updateMuralPost,
  uploadChunkedMuralVideo,
  uploadChunkedVitrinaPdf,
} from '../utils/workerPortalService';
import {
  isShortVideoRedirectUrl,
  parseChunkedPdfUrl,
  parseEmbeddableVideoUrl,
  parseMuralChunkedVideoUrl,
  prepareSafeMuralMediaFile,
  sanitizeSafeExternalUrl,
  triggerDataUrlDownload,
  type ParsedEmbeddableVideo,
} from '../utils/workerCrypto';
import { Modal } from './Modal';
import { PdfDocumentPreview } from './PdfDocumentPreview';
import { FormattedRichText, RichTextEditor } from './RichTextEditor';
import { DateRangeFilter, compareSortValues, matchesDateRange } from './TableControls';
import {
  normalizeHtmlToRichMarkdown,
  stripFormattingToPlainText,
} from '../utils/richTextFormat';

const CATEGORY_ORDER: WorkerMuralCategory[] = [
  'novidade',
  'comunicado',
  'cultura',
  'reconhecimento',
  'evento',
  'multimedia',
];

function formatMuralDateTime(iso: string): string {
  if (!iso) return 'Agora';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleString('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getCategoryStyle(category: WorkerMuralCategory): string {
  switch (category) {
    case 'novidade':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'comunicado':
      return 'bg-slate-100 text-slate-700 border-slate-300';
    case 'cultura':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'reconhecimento':
      return 'bg-violet-50 text-violet-800 border-violet-200';
    case 'evento':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'multimedia':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-50 text-slate-600 border-slate-200';
  }
}

function makeTempMediaId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// Shared Media Gallery Renderer (Images, Animated GIFs, Videos, PDFs, Links)
// ---------------------------------------------------------------------------

function formatVideoSizeMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const MuralChunkedVideoPlayer: React.FC<{
  vitrinaKey: string;
  item: WorkerMuralMediaItem;
}> = ({ vitrinaKey, item }) => {
  const parsed = useMemo(() => parseMuralChunkedVideoUrl(item.url), [item.url]);
  const [blobUrl, setBlobUrl] = useState<string | null>(() =>
    vitrinaKey ? getCachedMuralVideoBlobUrl(vitrinaKey, item.url) : null
  );
  const [userTriggeredPlay, setUserTriggeredPlay] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const handleLoadAndPlay = async () => {
    if (!vitrinaKey || loading) return;
    setLoading(true);
    setLoadError('');
    try {
      const url = await loadChunkedMuralVideoBlobUrl(vitrinaKey, item.url);
      setUserTriggeredPlay(true);
      setBlobUrl(url);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : 'Não foi possível carregar o vídeo. Tente novamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  if (blobUrl) {
    return (
      <video
        src={blobUrl}
        controls
        autoPlay={userTriggeredPlay}
        playsInline
        preload="metadata"
        className="w-full max-h-[420px] bg-black"
      />
    );
  }

  return (
    <div className="relative w-full aspect-video max-h-[360px] bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 flex flex-col items-center justify-center p-6 text-center text-white gap-3">
      <button
        type="button"
        disabled={loading}
        onClick={handleLoadAndPlay}
        className="group inline-flex flex-col items-center gap-3 focus:outline-none disabled:opacity-60"
        aria-label={`Reproduzir vídeo ${item.fileName || ''}`}
      >
        <span className="w-16 h-16 rounded-full bg-blue-600 group-hover:bg-blue-500 text-white shadow-lg flex items-center justify-center transition-transform group-hover:scale-105">
          {loading ? (
            <Loader2 className="w-7 h-7 animate-spin" />
          ) : (
            <Play className="w-7 h-7 fill-current ml-0.5" />
          )}
        </span>
        <div className="space-y-1 max-w-md">
          <p className="text-sm font-semibold text-white truncate">
            {item.caption || item.fileName || 'Vídeo Corporativo'}
          </p>
          <p className="text-xs text-slate-300">
            {loading
              ? `A carregar vídeo${parsed ? ` (${formatVideoSizeMb(parsed.sizeBytes)})` : ''}...`
              : `Clique para carregar e reproduzir${parsed ? ` · ${formatVideoSizeMb(parsed.sizeBytes)}` : ''}`}
          </p>
        </div>
      </button>
      {loadError && (
        <p className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800/60 px-3 py-1.5 rounded-lg max-w-md">
          {loadError}
        </p>
      )}
    </div>
  );
};

interface ResolvedSocialVideoInfo {
  platform: string;
  platformLabel: string;
  canonicalUrl: string;
  embedUrl: string;
  streamUrl: string;
  posterUrl: string;
  title: string;
  creatorHandle: string;
  orientation: 'landscape' | 'vertical';
  hasNativeStream: boolean;
  restrictedNotice: string;
}

const socialVideoInfoCache = new Map<string, ResolvedSocialVideoInfo>();

interface MuralSocialVideoPlayerProps {
  item: WorkerMuralMediaItem;
  parsed: ParsedEmbeddableVideo;
}

const MuralSocialVideoPlayer: React.FC<MuralSocialVideoPlayerProps> = ({ item, parsed }) => {
  const shouldResolveOnMount = Boolean(
    parsed.supportsNativeStreamResolution || parsed.needsShortUrlResolution
  );
  const shouldFetchMetadataQuietly = parsed.type === 'youtube' && !parsed.creatorHandle;

  const [resolved, setResolved] = useState<ResolvedSocialVideoInfo | null>(() => {
    return socialVideoInfoCache.get(item.url) || null;
  });
  const [resolving, setResolving] = useState<boolean>(
    () => shouldResolveOnMount && !socialVideoInfoCache.has(item.url)
  );
  const [playerMode, setPlayerMode] = useState<'native' | 'embed'>(() => {
    const cached = socialVideoInfoCache.get(item.url);
    return cached?.streamUrl ? 'native' : 'embed';
  });
  const [nativeStreamError, setNativeStreamError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!shouldResolveOnMount && !shouldFetchMetadataQuietly) return;

    const cached = socialVideoInfoCache.get(item.url);
    if (cached && reloadNonce === 0) {
      setResolved(cached);
      if (cached.streamUrl) setPlayerMode('native');
      setResolving(false);
      return;
    }

    let cancelled = false;
    if (shouldResolveOnMount) setResolving(true);

    (async () => {
      try {
        const resp = await fetch('/api/mural/social-video-info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: item.url }),
        });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as ResolvedSocialVideoInfo;
        if (cancelled) return;
        socialVideoInfoCache.set(item.url, data);
        setResolved(data);
        setNativeStreamError(false);
        if (data.streamUrl) {
          setPlayerMode('native');
        } else {
          setPlayerMode('embed');
        }
      } catch {
        // Keep clean local embed fallback silently
      } finally {
        if (!cancelled) setResolving(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [item.url, shouldResolveOnMount, shouldFetchMetadataQuietly, reloadNonce]);

  const effectiveStreamUrl =
    resolved?.streamUrl && resolved.streamUrl.startsWith('/api/mural/video-stream/')
      ? resolved.streamUrl
      : '';
  const effectiveEmbedUrl = sanitizeSafeExternalUrl(resolved?.embedUrl || parsed.embedUrl || '');
  const effectiveOriginalUrl =
    sanitizeSafeExternalUrl(resolved?.canonicalUrl || parsed.originalUrl || item.url) || '#';
  const effectivePlatformLabel = resolved?.platformLabel || parsed.platformLabel;
  const effectiveCreator = resolved?.creatorHandle || parsed.creatorHandle;
  const effectiveOrientation = resolved?.orientation || parsed.orientation;
  const effectivePoster = sanitizeSafeExternalUrl(resolved?.posterUrl || '');

  const showNativePlayer = Boolean(effectiveStreamUrl) && !nativeStreamError && playerMode === 'native';
  const showEmbedPlayer = !showNativePlayer && Boolean(effectiveEmbedUrl);

  const handleNativeVideoError = () => {
    // Retry once with a fresh stream session in case the 30-min token expired
    if (retryCount < 1) {
      socialVideoInfoCache.delete(item.url);
      setRetryCount((c) => c + 1);
      setReloadNonce((n) => n + 1);
      return;
    }
    setNativeStreamError(true);
    if (effectiveEmbedUrl) {
      setPlayerMode('embed');
    }
  };

  const handleManualReload = () => {
    socialVideoInfoCache.delete(item.url);
    setNativeStreamError(false);
    setRetryCount(0);
    setReloadNonce((n) => n + 1);
  };

  const renderVideoStage = () => {
    if (resolving) {
      return (
        <div
          className={
            effectiveOrientation === 'vertical'
              ? 'w-full bg-slate-950 flex justify-center py-2.5 px-2'
              : 'w-full bg-slate-950'
          }
        >
          <div
            className={
              effectiveOrientation === 'vertical'
                ? 'w-full max-w-[360px] aspect-[9/16] bg-slate-900 rounded-lg flex flex-col items-center justify-center gap-2.5 text-slate-300 px-6 text-center'
                : 'w-full aspect-video bg-slate-900 flex flex-col items-center justify-center gap-2.5 text-slate-300 px-6 text-center'
            }
          >
            <Loader2 className="w-7 h-7 animate-spin text-blue-400" />
            <p className="text-xs font-medium text-slate-200">
              A preparar reprodução interna ({effectivePlatformLabel})...
            </p>
          </div>
        </div>
      );
    }

    if (showNativePlayer) {
      if (effectiveOrientation === 'vertical') {
        return (
          <div className="w-full bg-slate-950 flex justify-center py-2.5 px-2">
            <div className="relative w-full max-w-[360px] aspect-[9/16] bg-black rounded-lg overflow-hidden">
              <video
                key={effectiveStreamUrl}
                src={effectiveStreamUrl}
                poster={effectivePoster || undefined}
                controls
                playsInline
                preload="metadata"
                onError={handleNativeVideoError}
                className="w-full h-full object-contain bg-black block"
              />
            </div>
          </div>
        );
      }

      return (
        <div className="w-full bg-black">
          <video
            key={effectiveStreamUrl}
            src={effectiveStreamUrl}
            poster={effectivePoster || undefined}
            controls
            playsInline
            preload="metadata"
            onError={handleNativeVideoError}
            className="w-full max-h-[520px] bg-black block"
          />
        </div>
      );
    }

    if (showEmbedPlayer) {
      if (effectiveOrientation === 'vertical') {
        return (
          <div className="w-full bg-slate-950 flex justify-center py-2.5 px-2">
            <div
              className={
                parsed.type === 'instagram'
                  ? 'relative w-full max-w-[400px] h-[560px] bg-black rounded-lg overflow-hidden'
                  : 'relative w-full max-w-[360px] aspect-[9/16] bg-black rounded-lg overflow-hidden'
              }
            >
              <iframe
                key={`${effectiveEmbedUrl}-${reloadNonce}`}
                src={effectiveEmbedUrl}
                title={item.caption || item.fileName || `Vídeo ${effectivePlatformLabel}`}
                className="absolute inset-0 w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
          </div>
        );
      }

      return (
        <div className="relative w-full aspect-video bg-black">
          <iframe
            key={`${effectiveEmbedUrl}-${reloadNonce}`}
            src={effectiveEmbedUrl}
            title={item.caption || item.fileName || `Vídeo ${effectivePlatformLabel}`}
            className="absolute inset-0 w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      );
    }

    // Fallback when a network restricts both direct stream & iframe (e.g. private post)
    return (
      <div className="w-full aspect-video bg-slate-900 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
        <AlertCircle className="w-8 h-8 text-amber-400" />
        <div className="space-y-1 max-w-md">
          <p className="text-sm font-semibold text-white">
            Reprodução restrita na rede original ({effectivePlatformLabel})
          </p>
          <p className="text-xs text-slate-300 leading-relaxed">
            {resolved?.restrictedNotice ||
              'Este vídeo não expõe fluxo público para reprodução interna. Confirme se a publicação está definida como pública na rede social de origem.'}
          </p>
        </div>
        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleManualReload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Tentar novamente
          </button>
          <a
            href={effectiveOriginalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white"
          >
            Ver na fonte original
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Unobstructed video playback stage — zero overlays blocking the video */}
      <div className="bg-slate-950">{renderVideoStage()}</div>

      {/* Dedicated creator credits & in-platform playback controls strictly BELOW the video */}
      <div className="px-3.5 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-slate-600">
          <Film className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="font-semibold text-slate-800">{effectivePlatformLabel}</span>
          {effectiveCreator && (
            <span className="text-slate-500 truncate">
              · Criador:{' '}
              <span className="font-medium text-slate-700">{effectiveCreator}</span>
            </span>
          )}
          {showNativePlayer && (
            <span className="text-emerald-700 font-medium">· Leitor interno</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
          {effectiveStreamUrl && effectiveEmbedUrl && !nativeStreamError && (
            <button
              type="button"
              onClick={() => setPlayerMode((m) => (m === 'native' ? 'embed' : 'native'))}
              className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline decoration-slate-300 underline-offset-2"
            >
              {playerMode === 'native' ? 'Usar leitor oficial' : 'Usar leitor interno'}
            </button>
          )}
          {shouldResolveOnMount && !resolving && (
            <button
              type="button"
              onClick={handleManualReload}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
              title="Recarregar vídeo dentro da plataforma"
            >
              <RefreshCw className="w-3 h-3" />
              Recarregar
            </button>
          )}
          <a
            href={effectiveOriginalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-blue-700 hover:underline"
            title={`Referência original (${effectivePlatformLabel})`}
          >
            Fonte original
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {!resolving && !showNativePlayer && resolved?.restrictedNotice && showEmbedPlayer && (
        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500">
          {resolved.restrictedNotice}
        </div>
      )}

      {item.caption && (
        <p className="px-3.5 py-2 text-xs text-slate-600 bg-white border-t border-slate-100">
          {item.caption}
        </p>
      )}
    </div>
  );
};

interface MuralMediaGalleryProps {
  vitrinaKey?: string;
  items: WorkerMuralMediaItem[];
  onOpenLightbox: (item: WorkerMuralMediaItem) => void;
}

const MuralMediaGallery: React.FC<MuralMediaGalleryProps> = ({
  vitrinaKey = '',
  items,
  onOpenLightbox,
}) => {
  if (!items || items.length === 0) return null;

  const visualItems = items.filter((m) => m.kind === 'image' || m.kind === 'gif');
  const videoItems = items.filter((m) => m.kind === 'video');
  const docOrLinkItems = items.filter((m) => m.kind === 'file' || m.kind === 'link');

  return (
    <div className="space-y-3 mt-3">
      {visualItems.length > 0 && (
        <div
          className={`grid gap-2.5 ${
            visualItems.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {visualItems.map((item) => (
            <div
              key={item.id}
              className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950/5"
            >
              <button
                type="button"
                onClick={() => onOpenLightbox(item)}
                className="block w-full text-left focus:outline-none"
                title="Ampliar imagem"
              >
                <img
                  src={item.url}
                  alt={item.caption || item.fileName || 'Publicação do Mural'}
                  loading="lazy"
                  className={`w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] ${
                    visualItems.length === 1 ? 'max-h-[420px]' : 'h-60'
                  }`}
                />
              </button>
              {item.kind === 'gif' && (
                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider bg-slate-900/80 text-white uppercase">
                  GIF
                </span>
              )}
              {item.caption && (
                <p className="px-3 py-2 text-xs text-slate-600 bg-white/95 border-t border-slate-100">
                  {item.caption}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {videoItems.map((item) => {
        const isChunkedVideo = parseMuralChunkedVideoUrl(item.url) !== null;
        const isDataVideo = item.url.startsWith('data:video/') || item.url.startsWith('blob:');
        const parsed = !isDataVideo && !isChunkedVideo ? parseEmbeddableVideoUrl(item.url) : null;

        if (isChunkedVideo) {
          return (
            <div
              key={item.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <div className="bg-slate-950">
                <MuralChunkedVideoPlayer vitrinaKey={vitrinaKey} item={item} />
              </div>
              {item.caption && (
                <p className="px-3.5 py-2 text-xs text-slate-600 bg-white border-t border-slate-100">
                  {item.caption}
                </p>
              )}
            </div>
          );
        }

        if (isDataVideo || parsed?.type === 'direct') {
          return (
            <div
              key={item.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <div className="bg-slate-950">
                <video
                  src={isDataVideo ? item.url : parsed!.embedUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full max-h-[480px] bg-black block"
                />
              </div>
              {parsed?.type === 'direct' && (
                <div className="px-3.5 py-2 bg-white border-t border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-semibold text-slate-800">{parsed.platformLabel}</span>
                    <span className="text-slate-400">· Reprodução interna</span>
                  </div>
                </div>
              )}
              {item.caption && (
                <p className="px-3.5 py-2 text-xs text-slate-600 bg-white border-t border-slate-100">
                  {item.caption}
                </p>
              )}
            </div>
          );
        }

        if (parsed && parsed.isEmbeddable) {
          return <MuralSocialVideoPlayer key={item.id} item={item} parsed={parsed} />;
        }

        const externalHref =
          parsed?.originalUrl || sanitizeSafeExternalUrl(item.url) || '#';
        return (
          <div
            key={item.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white"
          >
            <a
              href={externalHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 p-4 bg-slate-900 text-white hover:bg-slate-800 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Film className="w-5 h-5 text-blue-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {item.caption ||
                      item.fileName ||
                      `Ver Vídeo (${parsed?.platformLabel || 'Link Externo'})`}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {parsed?.creatorHandle
                      ? `${parsed.platformLabel} · Criador: ${parsed.creatorHandle}`
                      : item.url}
                  </p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-300 shrink-0" />
            </a>
            {item.caption && (
              <p className="px-3.5 py-2 text-xs text-slate-600 bg-white border-t border-slate-100">
                {item.caption}
              </p>
            )}
          </div>
        );
      })}

      {docOrLinkItems.length > 0 && (() => {
        const pdfItems = docOrLinkItems.filter(
          (item) =>
            item.kind === 'file' &&
            (item.url.startsWith('data:application/pdf') ||
              item.url.startsWith('blob:') ||
              parseChunkedPdfUrl(item.url) !== null ||
              item.mimeType === 'application/pdf' ||
              (item.fileName || '').toLowerCase().endsWith('.pdf'))
        );
        const otherItems = docOrLinkItems.filter((item) => !pdfItems.includes(item));

        return (
          <div className="space-y-3">
            {pdfItems.map((item) => (
              <PdfDocumentPreview
                key={item.id}
                vitrinaKey={vitrinaKey}
                url={item.url}
                fileName={item.fileName || 'Comunicado.pdf'}
                caption={item.caption}
                defaultExpanded
              />
            ))}

            {otherItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {otherItems.map((item) => {
                  const isDataFile = item.url.startsWith('data:');
                  const safeExternal = !isDataFile ? sanitizeSafeExternalUrl(item.url) : '';

                  if (isDataFile) {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => triggerDataUrlDownload(item.url, item.fileName || 'documento.pdf')}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50/60 hover:border-blue-300 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 truncate">
                              {item.fileName || 'Documento Anexo'}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {item.caption || 'Clique para descarregar'}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-blue-700 shrink-0">Baixar</span>
                      </button>
                    );
                  }

                  return (
                    <a
                      key={item.id}
                      href={safeExternal || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50/60 hover:border-blue-300 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
                          <Link2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate">
                            {item.caption || item.fileName || 'Link Externo'}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{item.url}</p>
                        </div>
                      </div>
                      <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Shared Lightbox Modal
// ---------------------------------------------------------------------------

const MuralLightboxModal: React.FC<{
  item: WorkerMuralMediaItem | null;
  onClose: () => void;
}> = ({ item, onClose }) => {
  if (!item) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        className="relative max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 z-10 w-9 h-9 rounded-lg bg-slate-950/70 text-white hover:bg-slate-800 flex items-center justify-center"
          aria-label="Fechar imagem"
        >
          <X className="w-5 h-5" />
        </button>
        <img
          src={item.url}
          alt={item.caption || item.fileName || 'Imagem ampliada'}
          className="w-full max-h-[80vh] object-contain bg-black"
        />
        {(item.caption || item.fileName) && (
          <div className="px-4 py-3 bg-slate-900 text-slate-200 text-xs flex items-center justify-between gap-4 border-t border-slate-800">
            <span>{item.caption || item.fileName}</span>
            {item.url.startsWith('data:') && (
              <button
                type="button"
                onClick={() => triggerDataUrlDownload(item.url, item.fileName || 'imagem')}
                className="text-blue-400 hover:text-blue-300 font-semibold shrink-0"
              >
                Descarregar
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ===========================================================================
// 1. HR MANAGEMENT VIEW — WorkerMuralHrTab
// ===========================================================================

export interface WorkerMuralHrTabProps {
  ownerId: string;
  vitrinaKey: string;
  companyName: string;
  authorName: string;
  authorEmail: string;
  departments: string[];
  posts: WorkerMuralPost[];
  reactions: WorkerMuralReaction[];
  comments: WorkerMuralComment[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const WorkerMuralHrTab: React.FC<WorkerMuralHrTabProps> = ({
  ownerId,
  vitrinaKey,
  companyName,
  authorName,
  authorEmail,
  departments,
  posts,
  reactions,
  comments,
  onNotice,
  onError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingVideoFilesRef = useRef<Map<string, File>>(new Map());
  const pendingPdfFilesRef = useRef<Map<string, File>>(new Map());

  // Composer modal state
  const [composerModalOpen, setComposerModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<WorkerMuralPost | null>(null);
  const [category, setCategory] = useState<WorkerMuralCategory>('novidade');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetDepartment, setTargetDepartment] = useState('');
  const [allowReactions, setAllowReactions] = useState(true);
  const [allowComments, setAllowComments] = useState(true);
  const [pinned, setPinned] = useState(false);
  const [published, setPublished] = useState(true);
  const [mediaItems, setMediaItems] = useState<WorkerMuralMediaItem[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState('');

  // URL media sub-form
  const [urlKind, setUrlKind] = useState<WorkerMuralMediaKind>('video');
  const [urlValue, setUrlValue] = useState('');
  const [urlCaption, setUrlCaption] = useState('');
  const [showUrlAdder, setShowUrlAdder] = useState(false);
  const [resolvingUrl, setResolvingUrl] = useState(false);

  // Feed filters & moderation state
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<WorkerMuralCategory | 'all'>('all');
  const [filterDepartment, setFilterDepartment] = useState<string>('all');
  const [filterPublished, setFilterPublished] = useState<'all' | 'published' | 'draft'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'oldest' | 'likes' | 'comments' | 'title'>('recent');
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});
  const [hrReplyByPost, setHrReplyByPost] = useState<Record<string, string>>({});
  const [replyBusyPostId, setReplyBusyPostId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [deleteCommentTarget, setDeleteCommentTarget] = useState<WorkerMuralComment | null>(null);
  const [lightboxItem, setLightboxItem] = useState<WorkerMuralMediaItem | null>(null);

  const liveUrlPreview = useMemo(() => {
    const clean = sanitizeSafeExternalUrl(urlValue);
    if (!clean) return null;
    return {
      parsed: parseEmbeddableVideoUrl(clean),
      isShort: isShortVideoRedirectUrl(clean),
    };
  }, [urlValue]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count += 1;
    if (filterCategory !== 'all') count += 1;
    if (filterDepartment !== 'all') count += 1;
    if (filterPublished !== 'all') count += 1;
    if (dateFrom || dateTo) count += 1;
    if (sortBy !== 'recent') count += 1;
    return count;
  }, [search, filterCategory, filterDepartment, filterPublished, dateFrom, dateTo, sortBy]);

  const clearHrFilters = () => {
    setSearch('');
    setFilterCategory('all');
    setFilterDepartment('all');
    setFilterPublished('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('recent');
  };

  const reactionsByPost = useMemo(() => {
    const map: Record<string, WorkerMuralReaction[]> = {};
    for (const r of reactions) {
      if (!map[r.postId]) map[r.postId] = [];
      map[r.postId].push(r);
    }
    return map;
  }, [reactions]);

  const commentsByPost = useMemo(() => {
    const map: Record<string, WorkerMuralComment[]> = {};
    for (const c of comments) {
      if (!map[c.postId]) map[c.postId] = [];
      map[c.postId].push(c);
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
    }
    return map;
  }, [comments]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...posts]
      .filter((p) => {
        if (filterCategory !== 'all' && p.category !== filterCategory) return false;
        if (filterDepartment === '__all_company__' && p.targetDepartment) return false;
        if (
          filterDepartment !== 'all' &&
          filterDepartment !== '__all_company__' &&
          (p.targetDepartment || '') !== filterDepartment
        ) {
          return false;
        }
        if (filterPublished === 'published' && !p.published) return false;
        if (filterPublished === 'draft' && p.published) return false;
        if (!matchesDateRange(p.publishedAtIso, dateFrom, dateTo)) return false;
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          stripFormattingToPlainText(p.body).toLowerCase().includes(q) ||
          p.targetDepartment.toLowerCase().includes(q) ||
          p.publishedByName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'likes') {
          const aLikes = (reactionsByPost[a.id] || []).filter((r) => r.reaction === 'like').length;
          const bLikes = (reactionsByPost[b.id] || []).filter((r) => r.reaction === 'like').length;
          if (bLikes !== aLikes) return bLikes - aLikes;
          return b.publishedAtIso.localeCompare(a.publishedAtIso);
        }
        if (sortBy === 'comments') {
          const aCom = (commentsByPost[a.id] || []).length;
          const bCom = (commentsByPost[b.id] || []).length;
          if (bCom !== aCom) return bCom - aCom;
          return b.publishedAtIso.localeCompare(a.publishedAtIso);
        }
        if (sortBy === 'title') {
          return compareSortValues(
            a.title || stripFormattingToPlainText(a.body),
            b.title || stripFormattingToPlainText(b.body),
            'asc'
          );
        }
        if (sortBy === 'oldest') {
          return a.publishedAtIso.localeCompare(b.publishedAtIso);
        }
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.publishedAtIso.localeCompare(a.publishedAtIso);
      });
  }, [
    posts,
    search,
    filterCategory,
    filterDepartment,
    filterPublished,
    dateFrom,
    dateTo,
    sortBy,
    reactionsByPost,
    commentsByPost,
  ]);

  const totals = useMemo(() => {
    const totalLikes = reactions.filter((r) => r.reaction === 'like').length;
    const totalDislikes = reactions.filter((r) => r.reaction === 'dislike').length;
    return {
      totalPosts: posts.length,
      publishedPosts: posts.filter((p) => p.published).length,
      totalLikes,
      totalDislikes,
      totalComments: comments.length,
    };
  }, [posts, reactions, comments]);

  const resetComposer = () => {
    mediaItems.forEach((m) => {
      if (m.url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(m.url);
        } catch {
          // ignore
        }
      }
    });
    pendingVideoFilesRef.current.clear();
    pendingPdfFilesRef.current.clear();
    setEditingPost(null);
    setCategory('novidade');
    setTitle('');
    setBody('');
    setTargetDepartment('');
    setAllowReactions(true);
    setAllowComments(true);
    setPinned(false);
    setPublished(true);
    setMediaItems([]);
    setUploadProgressLabel('');
    setUrlValue('');
    setUrlCaption('');
    setShowUrlAdder(false);
    setComposerModalOpen(false);
  };

  const openNewPostModal = () => {
    resetComposer();
    setComposerModalOpen(true);
  };

  const startEditPost = (post: WorkerMuralPost) => {
    pendingVideoFilesRef.current.clear();
    pendingPdfFilesRef.current.clear();
    setEditingPost(post);
    setCategory(post.category);
    setTitle(post.title);
    setBody(normalizeHtmlToRichMarkdown(post.body));
    setTargetDepartment(post.targetDepartment || '');
    setAllowReactions(post.allowReactions);
    setAllowComments(post.allowComments);
    setPinned(post.pinned);
    setPublished(post.published);
    setMediaItems(post.mediaItems || []);
    setUploadProgressLabel('');
    setShowUrlAdder(false);
    setComposerModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (mediaItems.length >= 4) {
      onError('Cada publicação suporta até 4 anexos multimédia.');
      return;
    }

    setUploadingMedia(true);
    try {
      const slotsLeft = 4 - mediaItems.length;
      const added: WorkerMuralMediaItem[] = [];
      for (const file of files.slice(0, slotsLeft)) {
        const prepared = await prepareSafeMuralMediaFile(file);
        const id = makeTempMediaId();
        if (prepared.pendingVideoFile) {
          pendingVideoFilesRef.current.set(id, prepared.pendingVideoFile);
        }
        if (prepared.pendingPdfFile) {
          pendingPdfFilesRef.current.set(id, prepared.pendingPdfFile);
        }
        added.push({
          id,
          kind: prepared.kind,
          url: prepared.url,
          fileName: prepared.fileName,
          mimeType: prepared.mimeType,
          caption: '',
        });
      }
      setMediaItems((prev) => [...prev, ...added].slice(0, 4));
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Falha ao carregar ficheiro multimédia.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddMediaByUrl = async () => {
    if (resolvingUrl) return;
    if (mediaItems.length >= 4) {
      onError('Cada publicação suporta no máximo 4 anexos multimédia.');
      return;
    }
    const clean = sanitizeSafeExternalUrl(urlValue);
    if (!clean) {
      onError('Indique um link válido começado por https:// ou http://.');
      return;
    }

    let finalUrl = clean;
    let resolvedCreatorHandle = '';
    const initialParsed = parseEmbeddableVideoUrl(clean);
    if (
      isShortVideoRedirectUrl(clean) ||
      initialParsed.needsShortUrlResolution ||
      initialParsed.supportsNativeStreamResolution
    ) {
      setResolvingUrl(true);
      try {
        const resp = await fetch('/api/mural/resolve-video-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: clean }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            resolvedUrl?: string;
            creatorHandle?: string;
          };
          const resolvedSafe = sanitizeSafeExternalUrl(data.resolvedUrl || '');
          if (resolvedSafe) {
            finalUrl = resolvedSafe;
          }
          if (data.creatorHandle) {
            resolvedCreatorHandle = data.creatorHandle;
          }
        }
      } catch {
        // Fallback smoothly to the original link if the shortlink resolver is unreachable
      } finally {
        setResolvingUrl(false);
      }
    }

    const parsedVideo = parseEmbeddableVideoUrl(finalUrl);
    const effectiveCreator = resolvedCreatorHandle || parsedVideo.creatorHandle;
    let resolvedKind: WorkerMuralMediaKind = urlKind;
    if (urlKind === 'gif' || /\.gif(\?|$)/i.test(finalUrl)) {
      resolvedKind = 'gif';
    } else if (urlKind === 'video' || parsedVideo.type !== 'link') {
      resolvedKind = 'video';
    }

    const defaultFileName =
      urlCaption.trim() ||
      (resolvedKind === 'video' && parsedVideo.type !== 'link'
        ? `${parsedVideo.platformLabel}${effectiveCreator ? ` (${effectiveCreator})` : ''}`
        : finalUrl.split('/').pop()?.slice(0, 60) || resolvedKind);

    setMediaItems((prev) => [
      ...prev,
      {
        id: makeTempMediaId(),
        kind: resolvedKind,
        url: finalUrl,
        fileName: defaultFileName.slice(0, 120),
        mimeType: '',
        caption: urlCaption.trim().slice(0, 240),
      },
    ]);
    setUrlValue('');
    setUrlCaption('');
    setShowUrlAdder(false);
  };

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !body.trim() && mediaItems.length === 0) {
      onError('Adicione um título, texto ou conteúdo multimédia antes de publicar no Mural.');
      return;
    }
    setSaving(true);
    setUploadProgressLabel('');
    try {
      // Upload any pending large videos or PDFs (> 420 KB up to 8 MB) as Firestore chunks before committing the post
      const resolvedMediaItems: WorkerMuralMediaItem[] = [];
      const pendingItems = mediaItems.filter(
        (item) => pendingVideoFilesRef.current.has(item.id) || pendingPdfFilesRef.current.has(item.id)
      );
      let uploadedCount = 0;

      for (const item of mediaItems) {
        const pendingVideo = pendingVideoFilesRef.current.get(item.id);
        const pendingPdf = pendingPdfFilesRef.current.get(item.id);
        if (pendingVideo) {
          uploadedCount += 1;
          const mimeType: 'video/mp4' | 'video/webm' | 'video/quicktime' =
            item.mimeType === 'video/webm'
              ? 'video/webm'
              : item.mimeType === 'video/quicktime'
                ? 'video/quicktime'
                : 'video/mp4';
          const videoPrefix =
            pendingItems.length > 1 ? `vídeo ${uploadedCount}/${pendingItems.length}` : 'vídeo';
          setUploadProgressLabel(`A enviar ${videoPrefix} (0%)...`);
          const chunkedUrl = await uploadChunkedMuralVideo({
            ownerId,
            vitrinaKey,
            mediaId: item.id,
            file: pendingVideo,
            mimeType,
            onProgress: (pct) => {
              setUploadProgressLabel(`A enviar ${videoPrefix} (${pct}%)...`);
            },
          });
          resolvedMediaItems.push({ ...item, url: chunkedUrl });
        } else if (pendingPdf) {
          uploadedCount += 1;
          const pdfPrefix =
            pendingItems.length > 1 ? `PDF ${uploadedCount}/${pendingItems.length}` : 'PDF';
          setUploadProgressLabel(`A enviar ${pdfPrefix} (0%)...`);
          const chunkedPdfUrl = await uploadChunkedVitrinaPdf({
            ownerId,
            vitrinaKey,
            mediaId: item.id,
            file: pendingPdf,
            onProgress: (pct) => {
              setUploadProgressLabel(`A enviar ${pdfPrefix} (${pct}%)...`);
            },
          });
          resolvedMediaItems.push({ ...item, url: chunkedPdfUrl });
        } else {
          resolvedMediaItems.push(item);
        }
      }

      setUploadProgressLabel('');
      const normalizedBody = normalizeHtmlToRichMarkdown(body).trim();
      if (editingPost) {
        await updateMuralPost(editingPost, {
          category,
          title,
          body: normalizedBody,
          mediaItems: resolvedMediaItems,
          allowReactions,
          allowComments,
          pinned,
          published,
          targetDepartment,
        });
        onNotice('Publicação do Mural actualizada com sucesso.');
      } else {
        await createMuralPost({
          ownerId,
          vitrinaKey,
          category,
          title,
          body: normalizedBody,
          mediaItems: resolvedMediaItems,
          allowReactions,
          allowComments,
          pinned,
          published,
          targetDepartment,
          publishedByName: authorName || companyName,
          publishedByEmail: authorEmail,
        });
        onNotice(
          published
            ? 'Publicação lançada no Mural do Portal do Trabalhador.'
            : 'Rascunho guardado no Mural.'
        );
      }
      resetComposer();
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Não foi possível guardar a publicação.');
    } finally {
      setSaving(false);
      setUploadProgressLabel('');
    }
  };

  const handleQuickToggle = async (
    post: WorkerMuralPost,
    field: 'allowReactions' | 'allowComments' | 'pinned' | 'published'
  ) => {
    try {
      await updateMuralPost(post, { [field]: !post[field] });
      const labels: Record<typeof field, string> = {
        allowReactions: !post.allowReactions
          ? 'Reacções (Likes/Dislikes) activadas nesta publicação.'
          : 'Reacções desactivadas nesta publicação.',
        allowComments: !post.allowComments
          ? 'Comentários activados nesta publicação.'
          : 'Comentários desactivados nesta publicação.',
        pinned: !post.pinned ? 'Publicação fixada no topo do Mural.' : 'Publicação desfixada.',
        published: !post.published ? 'Publicação visível no Mural.' : 'Publicação ocultada (rascunho).',
      };
      onNotice(labels[field]);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Erro ao actualizar definição da publicação.');
    }
  };

  const handleDeletePost = async (post: WorkerMuralPost) => {
    try {
      await deleteMuralPost(post);
      setConfirmDeletePostId(null);
      if (editingPost?.id === post.id) resetComposer();
      onNotice('Publicação removida do Mural.');
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Erro ao eliminar publicação.');
    }
  };

  const handleHrReply = async (post: WorkerMuralPost) => {
    const text = (hrReplyByPost[post.id] || '').trim();
    if (!text) return;
    setReplyBusyPostId(post.id);
    try {
      await addMuralComment({
        post,
        body: text,
        hrAuthor: {
          ownerId,
          name: authorName || companyName || 'Recursos Humanos',
          role: 'Comunicação Interna / RH',
        },
      });
      setHrReplyByPost((prev) => ({ ...prev, [post.id]: '' }));
      onNotice('Resposta oficial publicada nos comentários.');
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Falha ao publicar resposta.');
    } finally {
      setReplyBusyPostId(null);
    }
  };

  const handleDeleteComment = async (comment: WorkerMuralComment) => {
    try {
      await deleteMuralComment(comment);
      onNotice('Comentário removido.');
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Falha ao remover comentário.');
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">Publicações Activas</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {totals.publishedPosts}
            <span className="text-xs font-normal text-slate-400 ml-1.5">/ {totals.totalPosts}</span>
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">Total de Gostos (Likes)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 flex items-center gap-1.5">
            <ThumbsUp className="w-5 h-5" /> {totals.totalLikes}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">Não Gostos (Dislikes)</p>
          <p className="text-2xl font-bold text-rose-700 mt-1 flex items-center gap-1.5">
            <ThumbsDown className="w-5 h-5" /> {totals.totalDislikes}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">Comentários no Mural</p>
          <p className="text-2xl font-bold text-blue-700 mt-1 flex items-center gap-1.5">
            <MessageSquare className="w-5 h-5" /> {totals.totalComments}
          </p>
        </div>
      </div>

      {/* Mural Header & Primary CTA Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Mural Corporativo</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Partilhe comunicados em PDF com pré-visualização integral, texto formatado, fotografias, GIFs e vídeos com a equipa.
          </p>
        </div>
      </div>

      <FloatingActionButton
        label="Nova Publicação"
        shortLabel="Publicar"
        onClick={openNewPostModal}
        environment="hr"
      />

      {/* Composer Modal (explicit X close button, never closes on backdrop click) */}
      <Modal
        open={composerModalOpen}
        onClose={resetComposer}
        title={editingPost ? 'Editar Publicação do Mural' : 'Nova Publicação no Mural Corporativo'}
        subtitle="Partilhe texto formatado, comunicados em PDF (pré-visualização completa), imagens, GIFs ou vídeos."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={resetComposer}
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="mural-composer-form"
              disabled={saving || uploadingMedia}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {uploadProgressLabel || (editingPost ? 'Guardar Alterações' : 'Publicar no Mural')}
            </button>
          </>
        }
      >
        <form id="mural-composer-form" onSubmit={handleSubmitPost} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as WorkerMuralCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {WORKER_MURAL_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Destinatários (Departamento)
              </label>
              <select
                value={targetDepartment}
                onChange={(e) => setTargetDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="">Todos os Trabalhadores</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Título da Publicação
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Ex.: Parabéns à equipa pelo recorde deste mês!"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Texto / Mensagem do Mural (Formatável e Ajustável)
            </label>
            <RichTextEditor
              value={body}
              onChange={setBody}
              rows={6}
              maxLength={12000}
              placeholder="Escreva a mensagem completa para os colaboradores..."
            />
          </div>

          {/* Media Upload & URL Bar */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Multimédia & Comunicados PDF ({mediaItems.length}/4)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,application/pdf,.pdf"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingMedia || mediaItems.length >= 4}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {uploadingMedia ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  Carregar PDF / Imagem / GIF / Vídeo
                </button>
                <button
                  type="button"
                  disabled={mediaItems.length >= 4}
                  onClick={() => setShowUrlAdder((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar Vídeo / GIF / Link por URL
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Suporta <strong>comunicados em PDF até 8 MB</strong> (com pré-visualização integral), imagens, GIFs (até 420 KB), vídeos MP4/WebM/MOV até <strong>8 MB</strong>, ou links de <strong>YouTube, Facebook, TikTok, Instagram, X (Twitter), LinkedIn, Vimeo, Dailymotion, Loom, Reddit e Google Drive</strong> — reproduzidos directamente dentro da plataforma.
            </p>

            {showUrlAdder && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  <div className="md:col-span-3">
                    <select
                      value={urlKind}
                      onChange={(e) => setUrlKind(e.target.value as WorkerMuralMediaKind)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                    >
                      <option value="video">Vídeo Social (YouTube, Facebook, TikTok, IG, X...)</option>
                      <option value="gif">GIF Animado (URL)</option>
                      <option value="image">Imagem (URL)</option>
                      <option value="link">Link Externo</option>
                    </select>
                  </div>
                  <div className="md:col-span-5">
                    <input
                      type="url"
                      value={urlValue}
                      onChange={(e) => setUrlValue(e.target.value)}
                      placeholder="Cole link do YouTube, Facebook, TikTok, Instagram, X, LinkedIn, Vimeo ou MP4..."
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <input
                      type="text"
                      value={urlCaption}
                      onChange={(e) => setUrlCaption(e.target.value)}
                      placeholder="Legenda (opcional)"
                      maxLength={240}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <button
                      type="button"
                      disabled={resolvingUrl}
                      onClick={() => void handleAddMediaByUrl()}
                      className="w-full h-full px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 inline-flex items-center justify-center gap-1"
                    >
                      {resolvingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Juntar'}
                    </button>
                  </div>
                </div>
                {liveUrlPreview && (liveUrlPreview.parsed.type !== 'link' || liveUrlPreview.isShort) && (
                  <p className="text-[11px] text-slate-600">
                    {liveUrlPreview.isShort || liveUrlPreview.parsed.needsShortUrlResolution ? (
                      <>
                        Link curto detectado ({liveUrlPreview.parsed.platformLabel}) — será resolvido automaticamente para reprodução interna ao juntar.
                      </>
                    ) : (
                      <>
                        Detectado: <span className="font-semibold text-slate-800">{liveUrlPreview.parsed.platformLabel}</span>
                        {liveUrlPreview.parsed.creatorHandle ? ` · Criador ${liveUrlPreview.parsed.creatorHandle}` : ''}
                        {' · '}Reprodução interna na plataforma sem sobreposição de créditos.
                      </>
                    )}
                  </p>
                )}
              </div>
            )}

            {mediaItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {mediaItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200"
                  >
                    {item.kind === 'image' || item.kind === 'gif' ? (
                      <img
                        src={item.url}
                        alt={item.fileName}
                        className="w-14 h-14 rounded-md object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        {item.kind === 'video' ? (
                          <Film className="w-5 h-5" />
                        ) : item.kind === 'file' ? (
                          <FileText className="w-5 h-5 text-rose-600" />
                        ) : (
                          <Link2 className="w-5 h-5" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase text-blue-700">
                          {item.kind === 'file' ? 'PDF' : item.kind}
                          {pendingVideoFilesRef.current.has(item.id)
                            ? ` · ${formatVideoSizeMb(pendingVideoFilesRef.current.get(item.id)!.size)}`
                            : pendingPdfFilesRef.current.has(item.id)
                              ? ` · ${formatVideoSizeMb(pendingPdfFilesRef.current.get(item.id)!.size)}`
                              : parseMuralChunkedVideoUrl(item.url)
                                ? ` · ${formatVideoSizeMb(parseMuralChunkedVideoUrl(item.url)!.sizeBytes)}`
                                : parseChunkedPdfUrl(item.url)
                                  ? ` · ${formatVideoSizeMb(parseChunkedPdfUrl(item.url)!.sizeBytes)}`
                                  : item.kind === 'video' && !item.url.startsWith('data:') && !item.url.startsWith('blob:')
                                    ? (() => {
                                        const p = parseEmbeddableVideoUrl(item.url);
                                        return p.type !== 'link' ? ` · ${p.platformLabel}` : '';
                                      })()
                                    : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (item.url.startsWith('blob:')) {
                              try {
                                URL.revokeObjectURL(item.url);
                              } catch {
                                // ignore
                              }
                            }
                            pendingVideoFilesRef.current.delete(item.id);
                            pendingPdfFilesRef.current.delete(item.id);
                            setMediaItems((prev) => prev.filter((m) => m.id !== item.id));
                          }}
                          className="text-slate-400 hover:text-rose-600"
                          title="Remover anexo"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 truncate">{item.fileName || item.url}</p>
                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) =>
                          setMediaItems((prev) =>
                            prev.map((m) =>
                              m.id === item.id ? { ...m, caption: e.target.value.slice(0, 240) } : m
                            )
                          )
                        }
                        placeholder="Legenda opcional..."
                        className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded bg-slate-50 text-slate-800"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Per-Post Governance Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
            <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-blue-300">
              <div>
                <p className="text-xs font-semibold text-slate-800">Permitir Reacções</p>
                <p className="text-[11px] text-slate-500">Likes e Dislikes</p>
              </div>
              <input
                type="checkbox"
                checked={allowReactions}
                onChange={(e) => setAllowReactions(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-blue-300">
              <div>
                <p className="text-xs font-semibold text-slate-800">Permitir Comentários</p>
                <p className="text-[11px] text-slate-500">Interacção dos trabalhadores</p>
              </div>
              <input
                type="checkbox"
                checked={allowComments}
                onChange={(e) => setAllowComments(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-blue-300">
              <div>
                <p className="text-xs font-semibold text-slate-800">Fixar no Topo</p>
                <p className="text-[11px] text-slate-500">Destaque permanente</p>
              </div>
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-blue-300">
              <div>
                <p className="text-xs font-semibold text-slate-800">Visível no Portal</p>
                <p className="text-[11px] text-slate-500">
                  {published ? 'Publicado agora' : 'Guardar como rascunho'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
            </label>
          </div>
        </form>
      </Modal>

      {/* Collapsible Filter Card */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="text-xs font-bold text-slate-800">Filtros do Mural</span>
            <span className="text-xs text-slate-500">
              · {filteredPosts.length} de {posts.length} publicações
            </span>
            {activeFilterCount > 0 && (
              <span className="text-xs font-semibold text-blue-700">
                · {activeFilterCount} filtro{activeFilterCount > 1 ? 's' : ''} activo
                {activeFilterCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearHrFilters}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1"
              >
                Limpar filtros
              </button>
            )}
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
            >
              {filtersOpen ? 'Recolher filtros' : 'Mostrar filtros'}
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                  filtersOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {filtersOpen && (
          <div className="px-4 pb-3.5 pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar publicações do Mural..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value as WorkerMuralCategory | 'all')}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-800"
                >
                  <option value="all">Todas as categorias</option>
                  {CATEGORY_ORDER.map((cat) => (
                    <option key={cat} value={cat}>
                      {WORKER_MURAL_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
                <select
                  value={filterDepartment}
                  onChange={(e) => setFilterDepartment(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-800"
                >
                  <option value="all">Todos os públicos</option>
                  <option value="__all_company__">Toda a Empresa</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={filterPublished}
                  onChange={(e) =>
                    setFilterPublished(e.target.value as 'all' | 'published' | 'draft')
                  }
                  className="px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-800"
                >
                  <option value="all">Todos os estados</option>
                  <option value="published">Publicadas</option>
                  <option value="draft">Rascunhos</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DateRangeFilter
                label="Publicação:"
                compact
                from={dateFrom}
                to={dateTo}
                onFromChange={setDateFrom}
                onToChange={setDateTo}
                onClear={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
              />
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'recent' | 'oldest' | 'likes' | 'comments' | 'title')
                }
                aria-label="Ordenar publicações"
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="recent">Ordenar: Mais recentes (fixadas primeiro)</option>
                <option value="oldest">Ordenar: Mais antigas</option>
                <option value="likes">Ordenar: Mais gostos</option>
                <option value="comments">Ordenar: Mais comentários</option>
                <option value="title">Ordenar: Título (A→Z)</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Posts Feed */}
      {filteredPosts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
          <ImageIcon className="w-9 h-9 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">Nenhuma publicação no Mural</p>
          <p className="text-xs text-slate-500 mt-1">
            Crie acima a primeira publicação com texto, imagens, GIFs ou vídeos para envolver a equipa.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const postReactions = reactionsByPost[post.id] || [];
            const likes = postReactions.filter((r) => r.reaction === 'like');
            const dislikes = postReactions.filter((r) => r.reaction === 'dislike');
            const postComments = commentsByPost[post.id] || [];
            const isExpanded = Boolean(expandedPostIds[post.id]);

            return (
              <article
                key={post.id}
                className={`bg-white rounded-2xl border shadow-xs overflow-hidden ${
                  post.published ? 'border-slate-200' : 'border-amber-300 bg-amber-50/20'
                }`}
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${getCategoryStyle(
                            post.category
                          )}`}
                        >
                          {WORKER_MURAL_CATEGORY_LABELS[post.category]}
                        </span>
                        {post.pinned && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 text-amber-800">
                            <Pin className="w-3 h-3" /> Fixado
                          </span>
                        )}
                        {!post.published && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-200 text-slate-700">
                            Rascunho (Oculto)
                          </span>
                        )}
                        {post.targetDepartment && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
                            Depto.: {post.targetDepartment}
                          </span>
                        )}
                      </div>
                      {post.title && (
                        <h4 className="text-base font-bold text-slate-900">{post.title}</h4>
                      )}
                      <p className="text-xs text-slate-500">
                        Por <span className="font-medium text-slate-700">{post.publishedByName}</span> ·{' '}
                        {formatMuralDateTime(post.publishedAtIso)}
                      </p>
                    </div>

                    {/* HR Quick Governance Actions */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleQuickToggle(post, 'allowReactions')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          post.allowReactions
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                        title="Activar ou desactivar Likes/Dislikes"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        {post.allowReactions ? 'Reacções ON' : 'Reacções OFF'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickToggle(post, 'allowComments')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          post.allowComments
                            ? 'bg-blue-50 border-blue-200 text-blue-800'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                        title="Activar ou desactivar Comentários"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {post.allowComments ? 'Comentários ON' : 'Comentários OFF'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickToggle(post, 'pinned')}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title={post.pinned ? 'Desfixar' : 'Fixar no topo'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickToggle(post, 'published')}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title={post.published ? 'Ocultar do portal' : 'Publicar no portal'}
                      >
                        {post.published ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => startEditPost(post)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title="Editar publicação"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDeletePostId(post.id)}
                        className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                        title="Eliminar publicação"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {post.body && (
                    <div className="mt-3">
                      <FormattedRichText content={post.body} />
                    </div>
                  )}

                  <MuralMediaGallery
                    vitrinaKey={post.vitrinaKey}
                    items={post.mediaItems}
                    onOpenLightbox={setLightboxItem}
                  />

                  {/* Engagement summary bar */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700">
                        <ThumbsUp className="w-4 h-4" /> {likes.length} Gostos
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-rose-700">
                        <ThumbsDown className="w-4 h-4" /> {dislikes.length} Não Gostos
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-blue-700">
                        <MessageSquare className="w-4 h-4" /> {postComments.length} Comentários
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPostIds((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                      }
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      {isExpanded
                        ? 'Ocultar interacções'
                        : 'Ver reacções e gerir comentários'}
                    </button>
                  </div>
                </div>

                {/* Expanded Engagement & Comment Moderation Drawer */}
                {isExpanded && (
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 space-y-4">
                    {postReactions.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-3 rounded-xl bg-white border border-slate-200">
                          <p className="text-xs font-bold text-emerald-700 mb-1.5">
                            Quem gostou ({likes.length})
                          </p>
                          {likes.length === 0 ? (
                            <p className="text-xs text-slate-400">Sem gostos registados.</p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {likes.map((r) => (
                                <span
                                  key={r.id}
                                  className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[11px] font-medium"
                                >
                                  {r.employeeName} ({r.employeeMec})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-slate-200">
                          <p className="text-xs font-bold text-rose-700 mb-1.5">
                            Não gostaram ({dislikes.length})
                          </p>
                          {dislikes.length === 0 ? (
                            <p className="text-xs text-slate-400">Sem dislikes registados.</p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {dislikes.map((r) => (
                                <span
                                  key={r.id}
                                  className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 text-[11px] font-medium"
                                >
                                  {r.employeeName} ({r.employeeMec})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Comments Moderation */}
                    <div className="space-y-2.5">
                      <p className="text-xs font-bold text-slate-700">
                        Comentários ({postComments.length})
                      </p>
                      {postComments.length === 0 ? (
                        <p className="text-xs text-slate-400">Ainda sem comentários nesta publicação.</p>
                      ) : (
                        <div className="space-y-2">
                          {postComments.map((c) => (
                            <div
                              key={c.id}
                              className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                                c.authorType === 'hr'
                                  ? 'bg-blue-50/70 border-blue-200'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900">{c.authorName}</span>
                                  {c.authorType === 'hr' ? (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold">
                                      Empresa / RH
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">
                                      {c.employeeMec ? `MEC ${c.employeeMec}` : c.authorRole}
                                    </span>
                                  )}
                                  <span className="text-slate-400">
                                    · {formatMuralDateTime(c.createdAtIso)}
                                  </span>
                                </div>
                                <p className="text-slate-700 whitespace-pre-wrap">{c.body}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setDeleteCommentTarget(c)}
                                className="text-slate-400 hover:text-rose-600 shrink-0"
                                title="Eliminar comentário"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Official HR Reply Box */}
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={hrReplyByPost[post.id] || ''}
                          onChange={(e) =>
                            setHrReplyByPost((prev) => ({ ...prev, [post.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleHrReply(post);
                            }
                          }}
                          maxLength={2000}
                          placeholder="Escrever resposta oficial da empresa..."
                          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={replyBusyPostId === post.id || !(hrReplyByPost[post.id] || '').trim()}
                          onClick={() => handleHrReply(post)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          {replyBusyPostId === post.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          Responder
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <MuralLightboxModal item={lightboxItem} onClose={() => setLightboxItem(null)} />

      <ConfirmActionModal
        open={Boolean(deleteCommentTarget)}
        title="Eliminar Comentário"
        message={
          deleteCommentTarget
            ? `Tem a certeza de que pretende eliminar o comentário de «${deleteCommentTarget.authorName}»?`
            : ''
        }
        confirmLabel="Confirmar"
        onCancel={() => setDeleteCommentTarget(null)}
        onConfirm={() => {
          if (deleteCommentTarget) {
            void handleDeleteComment(deleteCommentTarget);
          }
          setDeleteCommentTarget(null);
        }}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeletePostId)}
        title="Eliminar Publicação do Mural"
        message={(() => {
          const target = posts.find((p) => p.id === confirmDeletePostId);
          return target
            ? `Tem a certeza de que pretende eliminar a publicação "${target.title}"?`
            : 'Tem a certeza de que pretende eliminar esta publicação?';
        })()}
        confirmLabel="Confirmar"
        onCancel={() => setConfirmDeletePostId(null)}
        onConfirm={() => {
          const target = posts.find((p) => p.id === confirmDeletePostId);
          if (target) {
            void handleDeletePost(target);
          }
          setConfirmDeletePostId(null);
        }}
      />
    </div>
  );
};

// ===========================================================================
// 2. WORKER PORTAL VIEW — WorkerMuralWorkerTab
// ===========================================================================

export interface WorkerMuralWorkerTabProps {
  profile: WorkerPortalProfile;
  posts: WorkerMuralPost[];
  reactions: WorkerMuralReaction[];
  comments: WorkerMuralComment[];
  activities?: WorkerActivityRecord[];
  myRsvps?: WorkerActivityRsvpRecord[];
  onOpenActivitiesTab?: () => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const WorkerMuralWorkerTab: React.FC<WorkerMuralWorkerTabProps> = ({
  profile,
  posts,
  reactions,
  comments,
  activities = [],
  myRsvps = [],
  onOpenActivitiesTab,
  onNotice,
  onError,
}) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<WorkerMuralCategory | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'oldest' | 'likes' | 'comments' | 'title'>('recent');
  const [openCommentsByPost, setOpenCommentsByPost] = useState<Record<string, boolean>>({});
  const [commentDraftByPost, setCommentDraftByPost] = useState<Record<string, string>>({});
  const [reactingPostId, setReactingPostId] = useState<string | null>(null);
  const [commentingPostId, setCommentingPostId] = useState<string | null>(null);
  const [deleteOwnCommentTarget, setDeleteOwnCommentTarget] = useState<WorkerMuralComment | null>(null);
  const [lightboxItem, setLightboxItem] = useState<WorkerMuralMediaItem | null>(null);

  // Top-right Activities Calendar & RSVP widget state
  const todayIso = useMemo(() => getTodayIso(), []);
  const nowDate = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState<number>(nowDate.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(nowDate.getMonth());
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [scheduleScope, setScheduleScope] = useState<'upcoming' | 'day'>('upcoming');
  const [rsvpSavingId, setRsvpSavingId] = useState<string | null>(null);

  const myRsvpByActId = useMemo(() => {
    const map = new Map<string, WorkerActivityRsvpRecord>();
    for (const r of myRsvps) {
      map.set(r.activityId, r);
    }
    return map;
  }, [myRsvps]);

  const visibleActivities = useMemo(() => {
    const myDept = (profile.department || '').trim().toLowerCase();
    return activities
      .filter((a) => {
        if (!a.published || a.status === 'cancelada') return false;
        if (a.targetDepartment && myDept && a.targetDepartment.trim().toLowerCase() !== myDept) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = a.dateIso.localeCompare(b.dateIso);
        if (cmp !== 0) return cmp;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
  }, [activities, profile.department]);

  const calendarCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);

  const selectedDayActivities = useMemo(
    () => visibleActivities.filter((a) => activityCoversDate(a, selectedDayIso)),
    [visibleActivities, selectedDayIso]
  );

  const upcomingActivities = useMemo(
    () => visibleActivities.filter((a) => (a.endDateIso || a.dateIso) >= todayIso),
    [visibleActivities, todayIso]
  );

  const displayedActivities = useMemo(() => {
    if (scheduleScope === 'day') return selectedDayActivities;
    if (upcomingActivities.length > 0) return upcomingActivities;
    return visibleActivities.slice(0, 6);
  }, [scheduleScope, selectedDayActivities, upcomingActivities, visibleActivities]);

  const goPrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleMuralActivityRsvp = async (
    act: WorkerActivityRecord,
    response: WorkerActivityRsvpResponse
  ) => {
    setRsvpSavingId(act.id);
    try {
      const existing = myRsvpByActId.get(act.id);
      await submitWorkerActivityRsvp({
        profile,
        activity: act,
        response,
        note: existing?.note || '',
        hasExisting: Boolean(existing),
      });
      onNotice(
        response === 'confirmado'
          ? `Presença confirmada em "${act.title}".`
          : response === 'talvez'
          ? `Resposta "Talvez" registada para "${act.title}".`
          : `Resposta "Não vou" registada para "${act.title}".`
      );
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Erro ao registar resposta à convocatória.');
    } finally {
      setRsvpSavingId(null);
    }
  };

  const activeWorkerFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count += 1;
    if (filterCategory !== 'all') count += 1;
    if (dateFrom || dateTo) count += 1;
    if (sortBy !== 'recent') count += 1;
    return count;
  }, [search, filterCategory, dateFrom, dateTo, sortBy]);

  const clearWorkerFilters = () => {
    setSearch('');
    setFilterCategory('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('recent');
  };

  const reactionsByPost = useMemo(() => {
    const map: Record<string, WorkerMuralReaction[]> = {};
    for (const r of reactions) {
      if (!map[r.postId]) map[r.postId] = [];
      map[r.postId].push(r);
    }
    return map;
  }, [reactions]);

  const commentsByPost = useMemo(() => {
    const map: Record<string, WorkerMuralComment[]> = {};
    for (const c of comments) {
      if (!map[c.postId]) map[c.postId] = [];
      map[c.postId].push(c);
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
    }
    return map;
  }, [comments]);

  const visiblePosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const myDept = (profile.department || '').trim().toLowerCase();

    return [...posts]
      .filter((p) => {
        if (!p.published) return false;
        if (p.targetDepartment && p.targetDepartment.trim().toLowerCase() !== myDept) {
          return false;
        }
        if (filterCategory !== 'all' && p.category !== filterCategory) return false;
        if (!matchesDateRange(p.publishedAtIso, dateFrom, dateTo)) return false;
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          stripFormattingToPlainText(p.body).toLowerCase().includes(q) ||
          p.publishedByName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'likes') {
          const aLikes = (reactionsByPost[a.id] || []).filter((r) => r.reaction === 'like').length;
          const bLikes = (reactionsByPost[b.id] || []).filter((r) => r.reaction === 'like').length;
          if (bLikes !== aLikes) return bLikes - aLikes;
          return b.publishedAtIso.localeCompare(a.publishedAtIso);
        }
        if (sortBy === 'comments') {
          const aCom = (commentsByPost[a.id] || []).length;
          const bCom = (commentsByPost[b.id] || []).length;
          if (bCom !== aCom) return bCom - aCom;
          return b.publishedAtIso.localeCompare(a.publishedAtIso);
        }
        if (sortBy === 'title') {
          return compareSortValues(
            a.title || stripFormattingToPlainText(a.body),
            b.title || stripFormattingToPlainText(b.body),
            'asc'
          );
        }
        if (sortBy === 'oldest') {
          return a.publishedAtIso.localeCompare(b.publishedAtIso);
        }
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.publishedAtIso.localeCompare(a.publishedAtIso);
      });
  }, [
    posts,
    profile.department,
    search,
    filterCategory,
    dateFrom,
    dateTo,
    sortBy,
    reactionsByPost,
    commentsByPost,
  ]);

  const handleReact = async (post: WorkerMuralPost, reaction: WorkerMuralReactionType) => {
    if (!post.allowReactions) return;
    const postReactions = reactionsByPost[post.id] || [];
    const mine = postReactions.find((r) => r.employeeId === profile.employeeId);
    setReactingPostId(post.id);
    try {
      await setWorkerMuralReaction({
        profile,
        post,
        reaction,
        currentReaction: mine ? mine.reaction : null,
      });
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Não foi possível registar a sua reacção.');
    } finally {
      setReactingPostId(null);
    }
  };

  const handleAddComment = async (post: WorkerMuralPost) => {
    const text = (commentDraftByPost[post.id] || '').trim();
    if (!text) return;
    setCommentingPostId(post.id);
    try {
      await addMuralComment({
        post,
        body: text,
        workerProfile: profile,
      });
      setCommentDraftByPost((prev) => ({ ...prev, [post.id]: '' }));
      setOpenCommentsByPost((prev) => ({ ...prev, [post.id]: true }));
      onNotice('Comentário publicado.');
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Não foi possível publicar o comentário.');
    } finally {
      setCommentingPostId(null);
    }
  };

  const handleDeleteOwnComment = async (comment: WorkerMuralComment) => {
    try {
      await deleteMuralComment(comment);
      onNotice('Comentário eliminado.');
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Não foi possível eliminar o comentário.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-8 space-y-5 min-w-0 order-2 lg:order-1">
      {/* Header Banner & Collapsible Filter Card */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Mural da Empresa</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhe as novidades, comunicados multimédia, celebrações e cultura da{' '}
              <span className="font-semibold text-slate-700">{profile.companyName}</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {activeWorkerFilterCount > 0 && (
              <>
                <span className="text-xs font-semibold text-blue-700">
                  {activeWorkerFilterCount} filtro{activeWorkerFilterCount > 1 ? 's' : ''} activo
                  {activeWorkerFilterCount > 1 ? 's' : ''}
                </span>
                <button
                  type="button"
                  onClick={clearWorkerFilters}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1"
                >
                  Limpar
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              {filtersOpen ? 'Recolher filtros' : 'Mostrar filtros'}
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                  filtersOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {filtersOpen && (
          <div className="px-5 pb-4 pt-3.5 border-t border-slate-100 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar no mural..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900"
                />
              </div>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value as WorkerMuralCategory | 'all')}
                className="px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-800"
              >
                <option value="all">Todas as categorias</option>
                {CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {WORKER_MURAL_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <DateRangeFilter
                label="Publicação:"
                compact
                from={dateFrom}
                to={dateTo}
                onFromChange={setDateFrom}
                onToChange={setDateTo}
                onClear={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
              />
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'recent' | 'oldest' | 'likes' | 'comments' | 'title')
                }
                aria-label="Ordenar publicações do mural"
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="recent">Ordenar: Mais recentes</option>
                <option value="oldest">Ordenar: Mais antigas</option>
                <option value="likes">Ordenar: Mais gostos</option>
                <option value="comments">Ordenar: Mais comentários</option>
                <option value="title">Ordenar: Título (A→Z)</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Feed */}
      {visiblePosts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
          <Sparkles className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-700">Ainda sem publicações no Mural</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Assim que a empresa partilhar novidades, fotografias, vídeos ou comunicados, eles aparecerão aqui em tempo real.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => {
            const postReactions = reactionsByPost[post.id] || [];
            const likeCount = postReactions.filter((r) => r.reaction === 'like').length;
            const dislikeCount = postReactions.filter((r) => r.reaction === 'dislike').length;
            const myReaction =
              postReactions.find((r) => r.employeeId === profile.employeeId)?.reaction || null;
            const postComments = commentsByPost[post.id] || [];
            const commentsOpen = Boolean(openCommentsByPost[post.id]);

            return (
              <article
                key={post.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {(profile.companyName || 'EM').slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {post.publishedByName || profile.companyName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getCategoryStyle(
                              post.category
                            )}`}
                          >
                            {WORKER_MURAL_CATEGORY_LABELS[post.category]}
                          </span>
                          {post.pinned && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-100 text-amber-800">
                              <Pin className="w-3 h-3" /> Destaque
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {formatMuralDateTime(post.publishedAtIso)}
                          {post.targetDepartment ? ` · Exclusivo ${post.targetDepartment}` : ''}
                        </p>
                      </div>
                    </div>
                  </div>

                  {post.title && (
                    <h3 className="mt-3.5 text-base font-bold text-slate-900 leading-snug">
                      {post.title}
                    </h3>
                  )}

                  {post.body && (
                    <div className="mt-2">
                      <FormattedRichText content={post.body} />
                    </div>
                  )}

                  <MuralMediaGallery
                    vitrinaKey={post.vitrinaKey}
                    items={post.mediaItems}
                    onOpenLightbox={setLightboxItem}
                  />

                  {/* Interactive Reactions & Comments Bar */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {post.allowReactions ? (
                        <>
                          <button
                            type="button"
                            disabled={reactingPostId === post.id}
                            onClick={() => handleReact(post, 'like')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                              myReaction === 'like'
                                ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-300'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            Gosto
                            <span
                              className={`ml-0.5 px-1.5 py-0.2 rounded-md text-[11px] ${
                                myReaction === 'like'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-200/70 text-slate-700'
                              }`}
                            >
                              {likeCount}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={reactingPostId === post.id}
                            onClick={() => handleReact(post, 'dislike')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                              myReaction === 'dislike'
                                ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-rose-50 hover:border-rose-300'
                            }`}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                            Não Gosto
                            <span
                              className={`ml-0.5 px-1.5 py-0.2 rounded-md text-[11px] ${
                                myReaction === 'dislike'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-200/70 text-slate-700'
                              }`}
                            >
                              {dislikeCount}
                            </span>
                          </button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                          <Lock className="w-3.5 h-3.5" /> Reacções desactivadas pela empresa
                        </span>
                      )}
                    </div>

                    {post.allowComments || postComments.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCommentsByPost((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Comentários ({postComments.length})
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <Lock className="w-3 h-3" /> Comentários desactivados
                      </span>
                    )}
                  </div>
                </div>

                {/* Comments Thread */}
                {commentsOpen && (
                  <div className="px-5 py-4 bg-slate-50/90 border-t border-slate-200 space-y-3">
                    {postComments.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Seja o primeiro a comentar esta publicação.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {postComments.map((c) => {
                          const isMine =
                            c.authorType === 'worker' && c.authorId === profile.employeeId;
                          return (
                            <div
                              key={c.id}
                              className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2.5 ${
                                c.authorType === 'hr'
                                  ? 'bg-blue-50/80 border-blue-200'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900">{c.authorName}</span>
                                  {c.authorType === 'hr' ? (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold">
                                      Empresa / RH
                                    </span>
                                  ) : (
                                    c.authorRole && (
                                      <span className="text-slate-500">· {c.authorRole}</span>
                                    )
                                  )}
                                  <span className="text-slate-400">
                                    · {formatMuralDateTime(c.createdAtIso)}
                                  </span>
                                </div>
                                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                                  {c.body}
                                </p>
                              </div>
                              {isMine && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteOwnCommentTarget(c)}
                                  className="text-slate-400 hover:text-rose-600 shrink-0"
                                  title="Eliminar o meu comentário"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {post.allowComments ? (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={commentDraftByPost[post.id] || ''}
                          onChange={(e) =>
                            setCommentDraftByPost((prev) => ({
                              ...prev,
                              [post.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleAddComment(post);
                            }
                          }}
                          maxLength={2000}
                          placeholder="Escreva um comentário construtivo..."
                          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={
                            commentingPostId === post.id ||
                            !(commentDraftByPost[post.id] || '').trim()
                          }
                          onClick={() => handleAddComment(post)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          {commentingPostId === post.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          Comentar
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" /> A empresa desactivou novos comentários nesta publicação.
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      </div>

      {/* Top-Right Sidebar: Activities Calendar & Scheduled Activities RSVP */}
      <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-4 self-start order-1 lg:order-2">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          {/* Calendar Header */}
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarIcon className="w-4 h-4 text-blue-900 shrink-0" />
              <h3 className="text-xs font-bold text-slate-900 truncate">
                {MONTH_NAMES_PT[calMonth]} {calYear}
              </h3>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={goPrevMonth}
                className="p-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                aria-label="Mês anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalYear(now.getFullYear());
                  setCalMonth(now.getMonth());
                  setSelectedDayIso(todayIso);
                  setScheduleScope('day');
                }}
                className="px-2 py-0.5 text-[11px] font-semibold rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={goNextMonth}
                className="p-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                aria-label="Mês seguinte"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-slate-100 bg-white px-2 pt-2 pb-1">
            {WEEKDAYS_SHORT_PT.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Compact Calendar Grid */}
          <div className="grid grid-cols-7 gap-0.5 p-2">
            {calendarCells.map((cell) => {
              const dayActs = visibleActivities.filter((a) => activityCoversDate(a, cell.dateIso));
              const isSelected = cell.dateIso === selectedDayIso;
              const isToday = cell.dateIso === todayIso;
              const hasConfirmed = dayActs.some(
                (a) => myRsvpByActId.get(a.id)?.response === 'confirmado'
              );
              const hasPending = dayActs.some(
                (a) => a.requiresRsvp && !myRsvpByActId.get(a.id)
              );

              return (
                <button
                  key={cell.dateIso}
                  type="button"
                  onClick={() => {
                    setSelectedDayIso(cell.dateIso);
                    setScheduleScope('day');
                  }}
                  className={`h-9 rounded-lg flex flex-col items-center justify-center relative transition-colors ${
                    isSelected
                      ? 'bg-blue-900 text-white font-bold shadow-xs'
                      : isToday
                      ? 'bg-blue-50 text-blue-900 font-bold border border-blue-200'
                      : cell.inMonth
                      ? 'text-slate-700 hover:bg-slate-100'
                      : 'text-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className="text-[11px] leading-none font-mono tabular-nums">
                    {cell.day}
                  </span>
                  {dayActs.length > 0 && (
                    <span className="flex items-center gap-0.5 mt-1">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected
                            ? 'bg-white'
                            : hasConfirmed
                            ? 'bg-emerald-600'
                            : hasPending
                            ? 'bg-amber-500'
                            : 'bg-blue-600'
                        }`}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Scope Toggle & Activities Header */}
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
            <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setScheduleScope('upcoming')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                  scheduleScope === 'upcoming'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Agendadas ({upcomingActivities.length})
              </button>
              <button
                type="button"
                onClick={() => setScheduleScope('day')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                  scheduleScope === 'day'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dia ({selectedDayActivities.length})
              </button>
            </div>
            {onOpenActivitiesTab && (
              <button
                type="button"
                onClick={onOpenActivitiesTab}
                className="text-[11px] font-semibold text-blue-800 hover:underline whitespace-nowrap"
              >
                Ver todas
              </button>
            )}
          </div>

          {/* Scheduled Activities List + Direct RSVP Buttons */}
          <div className="p-3.5 space-y-2.5 max-h-[460px] overflow-y-auto">
            {displayedActivities.length === 0 ? (
              <div className="py-5 text-center">
                <CalendarIcon className="w-7 h-7 text-slate-300 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-600">
                  {scheduleScope === 'day'
                    ? 'Sem actividades neste dia'
                    : 'Sem actividades agendadas'}
                </p>
                {scheduleScope === 'day' && upcomingActivities.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setScheduleScope('upcoming')}
                    className="mt-1.5 text-[11px] font-semibold text-blue-800 hover:underline"
                  >
                    Ver {upcomingActivities.length} actividade(s) agendada(s)
                  </button>
                )}
              </div>
            ) : (
              displayedActivities.map((act) => {
                const rsvp = myRsvpByActId.get(act.id);
                const busy = rsvpSavingId === act.id;
                const dateLabel = act.dateIso ? act.dateIso.split('-').reverse().join('/') : '—';
                const rsvpBadgeClass =
                  rsvp?.response === 'confirmado'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : rsvp?.response === 'talvez'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200';

                return (
                  <div
                    key={act.id}
                    className="p-3 rounded-xl border border-slate-200 bg-white space-y-2 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wide ${
                              act.kind === 'laboral' ? 'text-blue-900' : 'text-emerald-700'
                            }`}
                          >
                            {WORKER_ACTIVITY_KIND_LABELS[act.kind]}
                          </span>
                          {act.mandatory && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                              Obrigatória
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-900 mt-0.5 leading-snug">
                          {act.title}
                        </p>
                      </div>

                      {rsvp && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${rsvpBadgeClass}`}
                        >
                          <Check className="w-3 h-3" />
                          {WORKER_ACTIVITY_RSVP_LABELS[rsvp.response]}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3 h-3 shrink-0" />
                        {dateLabel}
                        {act.startTime ? ` · ${act.startTime}` : ''}
                        {act.endTime ? `–${act.endTime}` : ''}
                      </span>
                      {act.location && (
                        <span className="inline-flex items-center gap-1 truncate max-w-full">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{act.location}</span>
                        </span>
                      )}
                    </div>

                    {act.status === 'agendada' && (act.requiresRsvp || rsvp) && (
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMuralActivityRsvp(act, 'confirmado')}
                          aria-pressed={rsvp?.response === 'confirmado'}
                          className={`py-1 px-1.5 text-[11px] font-semibold rounded-lg border inline-flex items-center justify-center gap-1 transition-colors ${
                            rsvp?.response === 'confirmado'
                              ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                          }`}
                        >
                          {rsvp?.response === 'confirmado' && <Check className="w-3 h-3 shrink-0" />}
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMuralActivityRsvp(act, 'talvez')}
                          aria-pressed={rsvp?.response === 'talvez'}
                          className={`py-1 px-1.5 text-[11px] font-semibold rounded-lg border inline-flex items-center justify-center gap-1 transition-colors ${
                            rsvp?.response === 'talvez'
                              ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                          }`}
                        >
                          {rsvp?.response === 'talvez' && <Check className="w-3 h-3 shrink-0" />}
                          Talvez
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMuralActivityRsvp(act, 'recusado')}
                          aria-pressed={rsvp?.response === 'recusado'}
                          className={`py-1 px-1.5 text-[11px] font-semibold rounded-lg border inline-flex items-center justify-center gap-1 transition-colors ${
                            rsvp?.response === 'recusado'
                              ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
                          }`}
                        >
                          {rsvp?.response === 'recusado' && <Check className="w-3 h-3 shrink-0" />}
                          Não vou
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      <MuralLightboxModal item={lightboxItem} onClose={() => setLightboxItem(null)} />

      <ConfirmActionModal
        open={Boolean(deleteOwnCommentTarget)}
        title="Eliminar Comentário"
        message="Tem a certeza de que pretende eliminar o seu comentário?"
        confirmLabel="Confirmar"
        onCancel={() => setDeleteOwnCommentTarget(null)}
        onConfirm={() => {
          if (deleteOwnCommentTarget) {
            void handleDeleteOwnComment(deleteOwnCommentTarget);
          }
          setDeleteOwnCommentTarget(null);
        }}
      />
    </div>
  );
};
