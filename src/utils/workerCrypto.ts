import { DEFAULT_PLATFORM_DOMAIN } from './adminApi';

const PBKDF2_ITERATIONS = 100_000;
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const PASS_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Normalizes a worker's MEC number for deterministic, case- and whitespace-insensitive login.
 */
export function normalizeWorkerMec(mecNumber: string): string {
  return String(mecNumber || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

/**
 * Normalizes a password input (trims surrounding whitespace only; preserves internal characters).
 */
export function normalizeWorkerPassword(password: string): string {
  return String(password || '').trim();
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Derives a deterministic 64-character lowercase hex credential hash using Web Crypto
 * PBKDF2-SHA256 (100,000 iterations) bound to the normalized MEC number.
 * Never stores plaintext passwords in Firestore.
 */
export async function deriveWorkerCredentialHash(
  mecNumber: string,
  password: string
): Promise<string> {
  const normMec = normalizeWorkerMec(mecNumber);
  const normPass = normalizeWorkerPassword(password);
  if (!normMec || !normPass) {
    throw new Error('Nº MEC e senha são obrigatórios.');
  }

  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(normPass),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const salt = encoder.encode(`lexlabora-worker-v2:${normMec}`);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

/**
 * Generates a cryptographically strong random capability key (default 48 chars, ~280 bits entropy).
 */
export function generatePortalSecretKey(length = 48): string {
  const safeLen = Math.max(32, Math.min(96, length));
  const randomBytes = new Uint8Array(safeLen);
  crypto.getRandomValues(randomBytes);
  let out = '';
  for (let i = 0; i < safeLen; i += 1) {
    out += KEY_ALPHABET[randomBytes[i] % KEY_ALPHABET.length];
  }
  return out;
}

/**
 * Generates a readable, high-entropy temporary worker password (e.g. "K7M4-P9X2-Q8")
 * avoiding visually ambiguous characters (0, O, 1, I).
 */
export function generateTemporaryWorkerPassword(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const chars: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    chars.push(PASS_ALPHABET[bytes[i] % PASS_ALPHABET.length]);
  }
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 10).join('')}`;
}

/**
 * Returns the canonical public URL for the Worker Portal:
 * https://lexlabora.ai.studio/worker (or custom configured platformDomain + /worker).
 */
export function buildWorkerPortalUrl(platformDomain?: string): string {
  const base = (platformDomain || DEFAULT_PLATFORM_DOMAIN || 'https://lexlabora.ai.studio')
    .trim()
    .replace(/\/+$/, '');
  return `${base}/worker/`;
}

/**
 * Returns the Worker Portal URL with mandatory password reset parameters (?reset=1&mec=...)
 * used whenever an admin creates or resets a worker credential.
 */
export function buildWorkerResetPortalUrl(platformDomain?: string, mecNumber?: string): string {
  const base = buildWorkerPortalUrl(platformDomain);
  const normMec = normalizeWorkerMec(mecNumber || '');
  const params = new URLSearchParams();
  params.set('reset', '1');
  if (normMec) params.set('mec', normMec);
  return `${base}?${params.toString()}`;
}

/**
 * Returns a preview-ready local URL pointing to the current running origin's /worker/ route.
 */
export function buildLocalWorkerPortalUrl(): string {
  try {
    return `${window.location.origin.replace(/\/+$/, '')}/worker/`;
  } catch {
    return buildWorkerPortalUrl();
  }
}

export interface ValidatedUploadAttachment {
  fileName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
  dataUrl: string;
  sizeBytes: number;
}

const MAX_ATTACHMENT_DATA_URL_LENGTH = 550_000; // ~400 KB binary, safely under 1 MiB Firestore doc cap

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler o ficheiro seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function compressImageToJpegDataUrl(
  dataUrl: string,
  maxDimension: number,
  quality: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.max(1, Math.round((height * maxDimension) / width));
          width = maxDimension;
        } else {
          width = Math.max(1, Math.round((width * maxDimension) / height));
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Contexto gráfico indisponível para optimizar a imagem.'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Imagem inválida ou corrompida.'));
    img.src = dataUrl;
  });
}

/**
 * Validates and optimizes a worker or HR uploaded file (PDF, PNG, JPG, WebP) so it fits safely
 * inside a Firestore document without ever allowing unsafe MIME types or oversized payloads.
 */
export async function prepareSafeUploadAttachment(
  file: File
): Promise<ValidatedUploadAttachment> {
  const safeName = (file.name || 'documento')
    .replace(/[^\w.\-()\sÀ-ÿ]/g, '_')
    .trim()
    .slice(0, 140);

  const lowerType = (file.type || '').toLowerCase();
  const isPdf = lowerType === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf');
  const isImage =
    lowerType === 'image/png' ||
    lowerType === 'image/jpeg' ||
    lowerType === 'image/jpg' ||
    lowerType === 'image/webp';

  if (!isPdf && !isImage) {
    throw new Error('Formato não suportado. Envie um ficheiro PDF, PNG, JPG ou WebP.');
  }

  if (isPdf) {
    if (file.size > 380 * 1024) {
      throw new Error(
        'O ficheiro PDF excede o limite de 380 KB. Comprima o PDF antes de carregar ou envie uma fotografia nítida do documento.'
      );
    }
    const rawDataUrl = await readFileAsDataUrl(file);
    if (!rawDataUrl.startsWith('data:application/pdf;base64,')) {
      throw new Error('Conteúdo PDF inválido.');
    }
    if (rawDataUrl.length > MAX_ATTACHMENT_DATA_URL_LENGTH) {
      throw new Error('O ficheiro PDF codificado ultrapassa o limite permitido (380 KB).');
    }
    return {
      fileName: safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`,
      mimeType: 'application/pdf',
      dataUrl: rawDataUrl,
      sizeBytes: file.size,
    };
  }

  // Image path: read & compress progressively until safely under MAX_ATTACHMENT_DATA_URL_LENGTH
  const rawImageUrl = await readFileAsDataUrl(file);
  if (
    rawImageUrl.length <= MAX_ATTACHMENT_DATA_URL_LENGTH &&
    /^data:image\/(png|jpeg|jpg|webp);base64,/.test(rawImageUrl)
  ) {
    const mime = lowerType === 'image/png'
      ? 'image/png'
      : lowerType === 'image/webp'
      ? 'image/webp'
      : 'image/jpeg';
    return {
      fileName: safeName,
      mimeType: mime,
      dataUrl: rawImageUrl,
      sizeBytes: file.size,
    };
  }

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1600, quality: 0.82 },
    { maxDim: 1280, quality: 0.72 },
    { maxDim: 1024, quality: 0.62 },
    { maxDim: 820, quality: 0.52 },
  ];

  for (const step of attempts) {
    const compressed = await compressImageToJpegDataUrl(rawImageUrl, step.maxDim, step.quality);
    if (compressed.length <= MAX_ATTACHMENT_DATA_URL_LENGTH) {
      const approxBytes = Math.round((compressed.length * 3) / 4);
      const baseName = safeName.replace(/\.[^.]+$/, '');
      return {
        fileName: `${baseName || 'documento'}.jpg`,
        mimeType: 'image/jpeg',
        dataUrl: compressed,
        sizeBytes: approxBytes,
      };
    }
  }

  throw new Error('Não foi possível comprimir a imagem para menos de 380 KB. Use uma imagem mais pequena.');
}

/**
 * Triggers a clean browser file download for a validated data URL (PDF or image).
 */
export function triggerDataUrlDownload(dataUrl: string, fileName: string): void {
  if (
    !/^data:(application\/pdf|image\/(png|jpeg|jpg|webp|gif)|video\/(mp4|webm));base64,[A-Za-z0-9+/=]+$/.test(
      dataUrl
    )
  ) {
    throw new Error('Ficheiro inválido para transferência.');
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName || 'documento-lexlabora';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Converts a base64 data URL (e.g., data:application/pdf;base64,...) into a native Blob
 * without relying on fetch(dataUrl), preventing CSP/iframe blocks on PDF previews.
 */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  try {
    const mime = m[1];
    const bytes = decodeBase64ToBytes(m[2].replace(/\s+/g, ''));
    return new Blob([bytes as BlobPart], { type: mime });
  } catch {
    return null;
  }
}

/**
 * Triggers a clean browser file download for an active Blob URL.
 */
export function triggerBlobUrlDownload(blobUrl: string, fileName: string): void {
  if (!blobUrl || !blobUrl.startsWith('blob:')) return;
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName || 'documento-lexlabora.pdf';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Validates and normalizes an external HTTPS/HTTP URL (blocks javascript:, data:, vbscript:, etc.).
 */
export function sanitizeSafeExternalUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString().slice(0, 2000);
  } catch {
    return '';
  }
}

export type EmbeddableVideoPlatform =
  | 'youtube'
  | 'tiktok'
  | 'facebook'
  | 'instagram'
  | 'twitter'
  | 'reddit'
  | 'vimeo'
  | 'dailymotion'
  | 'loom'
  | 'gdrive'
  | 'streamable'
  | 'linkedin'
  | 'direct'
  | 'link';

export interface ParsedEmbeddableVideo {
  type: EmbeddableVideoPlatform;
  platformLabel: string;
  embedUrl: string;
  originalUrl: string;
  orientation: 'landscape' | 'vertical';
  creatorHandle: string;
  isEmbeddable: boolean;
  needsShortUrlResolution?: boolean;
  supportsNativeStreamResolution?: boolean;
}

/**
 * Unwraps Facebook login redirect URLs (facebook.com/login/?next=...) and strips
 * tracking query parameters so canonical embeds and stream extractors work reliably.
 */
function normalizeSocialVideoInputUrl(rawUrl: string): string {
  try {
    let u = new URL(rawUrl);
    let host = u.hostname.toLowerCase().replace(/^www\./, '');

    if (
      (host === 'facebook.com' ||
        host === 'm.facebook.com' ||
        host === 'web.facebook.com' ||
        host === 'mbasic.facebook.com') &&
      (u.pathname.startsWith('/login') || u.pathname.startsWith('/reg'))
    ) {
      const next = u.searchParams.get('next');
      if (next && /^https?:\/\//i.test(next)) {
        u = new URL(next);
        host = u.hostname.toLowerCase().replace(/^www\./, '');
      }
    }

    if (
      (host === 'facebook.com' || host === 'web.facebook.com') &&
      u.pathname.startsWith('/plugins/video.php')
    ) {
      const innerHref = u.searchParams.get('href');
      if (innerHref && /^https?:\/\//i.test(innerHref)) {
        return normalizeSocialVideoInputUrl(innerHref);
      }
    }

    if (
      host === 'm.facebook.com' ||
      host === 'web.facebook.com' ||
      host === 'mbasic.facebook.com' ||
      host === 'facebook.com'
    ) {
      u.hostname = 'www.facebook.com';
      u.protocol = 'https:';
    }

    const trackingParams = [
      'mibextid',
      'rdid',
      'share_url',
      'sfnsn',
      'fbclid',
      'ref',
      'notif_id',
      'notif_t',
      'ref_notif_type',
      'idorvanity',
      '_r',
      '_t',
      'is_from_webapp',
      'sender_device',
      'igsh',
      'igshid',
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_content',
      'utm_term',
      'si',
    ];
    for (const p of trackingParams) {
      u.searchParams.delete(p);
    }

    return u.toString().slice(0, 2000);
  } catch {
    return rawUrl;
  }
}

/**
 * Returns true if the URL is a known social video short/share link (e.g. vm.tiktok.com, fb.watch,
 * facebook.com/share, instagr.am, t.co, dai.ly, redd.it) that benefits from server-side canonical resolution.
 */
export function isShortVideoRedirectUrl(rawUrl: string): boolean {
  const safe = sanitizeSafeExternalUrl(rawUrl);
  if (!safe) return false;
  try {
    const u = new URL(safe);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com' ||
      host === 'fb.watch' ||
      host === 'instagr.am' ||
      host === 't.co' ||
      host === 'dai.ly' ||
      host === 'redd.it' ||
      host === 'k.kwai.com' ||
      host === 's.kw.ai'
    ) {
      return true;
    }
    if ((host === 'tiktok.com' || host === 'm.tiktok.com') && /^\/t\/[a-zA-Z0-9_-]+/.test(u.pathname)) {
      return true;
    }
    if (
      (host === 'facebook.com' ||
        host === 'm.facebook.com' ||
        host === 'web.facebook.com' ||
        host === 'mbasic.facebook.com') &&
      (/^\/share\/(r|v|p)\//.test(u.pathname) || u.pathname.startsWith('/login'))
    ) {
      return true;
    }
    if ((host === 'instagram.com' || host === 'm.instagram.com') && /^\/share\//.test(u.pathname)) {
      return true;
    }
    if ((host === 'reddit.com' || host === 'old.reddit.com') && /\/s\/[a-zA-Z0-9]+/.test(u.pathname)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Extracts a safe, clean embeddable player URL and creator metadata for YouTube, TikTok, Facebook,
 * Instagram, X (Twitter), Reddit, Vimeo, Dailymotion, Loom, Google Drive, Streamable, LinkedIn,
 * and direct MP4/WebM/MOV links.
 * Embed parameters explicitly suppress platform overlays/captions so creator credits never block the video.
 */
export function parseEmbeddableVideoUrl(rawUrl: string): ParsedEmbeddableVideo {
  const rawSafe = sanitizeSafeExternalUrl(rawUrl);
  if (!rawSafe) {
    return {
      type: 'link',
      platformLabel: 'Link Externo',
      embedUrl: '',
      originalUrl: '',
      orientation: 'landscape',
      creatorHandle: '',
      isEmbeddable: false,
    };
  }
  const safe = normalizeSocialVideoInputUrl(rawSafe);

  try {
    const u = new URL(safe);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname;

    // 1. YouTube (watch, youtu.be, shorts, embed, live)
    if (host === 'youtu.be') {
      const id = path.replace(/^\/+/, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          type: 'youtube',
          platformLabel: 'YouTube',
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      if (path.startsWith('/watch')) {
        const id = u.searchParams.get('v') || '';
        if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
          return {
            type: 'youtube',
            platformLabel: 'YouTube',
            embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`,
            originalUrl: safe,
            orientation: 'landscape',
            creatorHandle: '',
            isEmbeddable: true,
          };
        }
      }
      if (path.startsWith('/shorts/')) {
        const id = path.split('/')[2] || '';
        if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
          return {
            type: 'youtube',
            platformLabel: 'YouTube Shorts',
            embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`,
            originalUrl: safe,
            orientation: 'vertical',
            creatorHandle: '',
            isEmbeddable: true,
          };
        }
      }
      if (path.startsWith('/embed/') || path.startsWith('/live/')) {
        const id = path.split('/')[2] || '';
        if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
          return {
            type: 'youtube',
            platformLabel: 'YouTube',
            embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`,
            originalUrl: safe,
            orientation: 'landscape',
            creatorHandle: '',
            isEmbeddable: true,
          };
        }
      }
    }

    // 2. TikTok (full video URL, embed, player, mobile /v/<id>, or shortlink)
    if (
      host === 'tiktok.com' ||
      host === 'm.tiktok.com' ||
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com'
    ) {
      const handleMatch = path.match(/\/(@[a-zA-Z0-9._-]{1,40})\//);
      const creatorHandle = handleMatch?.[1] || '';
      const idMatch =
        path.match(/\/(?:video|photo)\/(\d{8,25})/) ||
        path.match(/\/embed\/v2\/(\d{8,25})/) ||
        path.match(/\/player\/v1\/(\d{8,25})/) ||
        path.match(/\/v\/(\d{8,25})/);
      if (idMatch?.[1]) {
        const videoId = idMatch[1];
        return {
          type: 'tiktok',
          platformLabel: 'TikTok',
          embedUrl: `https://www.tiktok.com/player/v1/${videoId}?music_info=0&description=0&rel=0&native_context_menu=0&closed_caption=0`,
          originalUrl: safe,
          orientation: 'vertical',
          creatorHandle,
          isEmbeddable: true,
          supportsNativeStreamResolution: true,
        };
      }
      return {
        type: 'tiktok',
        platformLabel: 'TikTok',
        embedUrl: '',
        originalUrl: safe,
        orientation: 'vertical',
        creatorHandle,
        isEmbeddable: true,
        needsShortUrlResolution: true,
        supportsNativeStreamResolution: true,
      };
    }

    // 3. Facebook (watch, /videos/, /reel/, /reels/, fb.watch, /share/v, /share/r, plugins/video.php)
    if (
      host === 'facebook.com' ||
      host === 'm.facebook.com' ||
      host === 'web.facebook.com' ||
      host === 'mbasic.facebook.com' ||
      host === 'fb.watch' ||
      host === 'fb.com'
    ) {
      const isReel = /\/(?:reel|reels|share\/r)\//i.test(path);
      const isShare = /^\/share\/(r|v|p)\//i.test(path);
      const isVideoPath =
        host === 'fb.watch' ||
        isReel ||
        isShare ||
        /\/videos?\//i.test(path) ||
        path.startsWith('/watch') ||
        path.startsWith('/video.php') ||
        Boolean(u.searchParams.get('v'));

      if (isVideoPath) {
        let creatorHandle = '';
        const pageMatch = path.match(/^\/([a-zA-Z0-9._-]{2,60})\/videos\//);
        if (
          pageMatch?.[1] &&
          !['watch', 'reel', 'reels', 'share', 'plugins'].includes(pageMatch[1].toLowerCase())
        ) {
          creatorHandle = pageMatch[1];
        }
        return {
          type: 'facebook',
          platformLabel: isReel ? 'Facebook Reels' : 'Facebook',
          embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(safe)}&show_text=false&t=0`,
          originalUrl: safe,
          orientation: isReel ? 'vertical' : 'landscape',
          creatorHandle,
          isEmbeddable: true,
          needsShortUrlResolution: isShare || host === 'fb.watch',
          supportsNativeStreamResolution: true,
        };
      }
    }

    // 4. Instagram (Reels, Posts, IGTV, share links)
    if (host === 'instagram.com' || host === 'm.instagram.com' || host === 'instagr.am') {
      const igMatch = path.match(/\/(?:[a-zA-Z0-9._-]+\/)?(reel|reels|p|tv)\/([a-zA-Z0-9_-]{5,30})/);
      if (igMatch?.[2]) {
        const kind = igMatch[1] === 'reels' ? 'reel' : igMatch[1];
        const code = igMatch[2];
        const creatorMatch = path.match(/^\/([a-zA-Z0-9._-]{2,40})\/(?:reel|reels|p|tv)\//);
        const creatorHandle = creatorMatch?.[1] ? `@${creatorMatch[1]}` : '';
        return {
          type: 'instagram',
          platformLabel: kind === 'reel' ? 'Instagram Reels' : 'Instagram',
          embedUrl: `https://www.instagram.com/${kind}/${code}/embed/`,
          originalUrl: safe,
          orientation: 'vertical',
          creatorHandle,
          isEmbeddable: true,
          supportsNativeStreamResolution: true,
        };
      }
      if (/^\/share\//.test(path) || host === 'instagr.am') {
        return {
          type: 'instagram',
          platformLabel: 'Instagram',
          embedUrl: '',
          originalUrl: safe,
          orientation: 'vertical',
          creatorHandle: '',
          isEmbeddable: true,
          needsShortUrlResolution: true,
          supportsNativeStreamResolution: true,
        };
      }
    }

    // 5. X / Twitter (x.com, twitter.com, fxtwitter.com, vxtwitter.com, t.co)
    if (
      host === 'x.com' ||
      host === 'mobile.x.com' ||
      host === 'twitter.com' ||
      host === 'mobile.twitter.com' ||
      host === 'fxtwitter.com' ||
      host === 'vxtwitter.com' ||
      host === 't.co'
    ) {
      const statusMatch = path.match(/^\/(?:([a-zA-Z0-9_]{1,20})\/)?status\/(\d{5,25})/);
      if (statusMatch?.[2] || host === 't.co') {
        const handle =
          statusMatch?.[1] && statusMatch[1].toLowerCase() !== 'i' ? `@${statusMatch[1]}` : '';
        return {
          type: 'twitter',
          platformLabel: 'X (Twitter)',
          embedUrl: '',
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: handle,
          isEmbeddable: true,
          needsShortUrlResolution: host === 't.co',
          supportsNativeStreamResolution: true,
        };
      }
    }

    // 6. Reddit (reddit.com/r/.../comments/..., redd.it, v.redd.it)
    if (
      host === 'reddit.com' ||
      host === 'old.reddit.com' ||
      host === 'redd.it' ||
      host === 'v.redd.it'
    ) {
      if (
        /\/comments\/[a-z0-9]{5,12}/i.test(path) ||
        /\/s\/[a-zA-Z0-9]+/.test(path) ||
        host === 'redd.it' ||
        host === 'v.redd.it'
      ) {
        return {
          type: 'reddit',
          platformLabel: 'Reddit',
          embedUrl: '',
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
          needsShortUrlResolution: host === 'redd.it' || /\/s\//.test(path),
          supportsNativeStreamResolution: true,
        };
      }
    }

    // 7. Vimeo (suppresses title, byline, portrait overlays over the video)
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = path.match(/\/(?:video\/)?(\d{5,15})/);
      if (match?.[1]) {
        return {
          type: 'vimeo',
          platformLabel: 'Vimeo',
          embedUrl: `https://player.vimeo.com/video/${match[1]}?title=0&byline=0&portrait=0&badge=0`,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
    }

    // 8. Dailymotion
    if (host === 'dailymotion.com' || host === 'dai.ly' || host === 'geo.dailymotion.com') {
      const dmMatch =
        host === 'dai.ly'
          ? path.match(/^\/([a-zA-Z0-9]{5,16})/)
          : path.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]{5,16})/);
      const videoId = dmMatch?.[1] || u.searchParams.get('video') || '';
      if (/^[a-zA-Z0-9]{5,16}$/.test(videoId)) {
        return {
          type: 'dailymotion',
          platformLabel: 'Dailymotion',
          embedUrl: `https://www.dailymotion.com/embed/video/${videoId}?ui-start-screen-info=false&sharing-enable=false`,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
    }

    // 9. Loom (suppresses owner/title top overlay bar)
    if (host === 'loom.com') {
      const loomMatch = path.match(/\/(?:share|embed)\/([a-zA-Z0-9]{16,40})/);
      if (loomMatch?.[1]) {
        return {
          type: 'loom',
          platformLabel: 'Loom',
          embedUrl: `https://www.loom.com/embed/${loomMatch[1]}?hide_owner=true&hide_share=true&hide_title=true&hideEmbedTopBar=true`,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
    }

    // 10. Google Drive video preview
    if (host === 'drive.google.com') {
      const driveMatch = path.match(/\/file\/d\/([a-zA-Z0-9_-]{10,80})/);
      const fileId = driveMatch?.[1] || u.searchParams.get('id') || '';
      if (/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
        return {
          type: 'gdrive',
          platformLabel: 'Google Drive',
          embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
    }

    // 11. Streamable
    if (host === 'streamable.com') {
      const stMatch = path.match(/^\/(?:e\/)?([a-zA-Z0-9]{4,16})/);
      if (stMatch?.[1]) {
        return {
          type: 'streamable',
          platformLabel: 'Streamable',
          embedUrl: `https://streamable.com/e/${stMatch[1]}`,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
    }

    // 12. LinkedIn (Embed URL, feed update URN, or post URL containing activity ID)
    if (host === 'linkedin.com') {
      if (path.startsWith('/embed/feed/update/')) {
        return {
          type: 'linkedin',
          platformLabel: 'LinkedIn',
          embedUrl: safe,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
      const urnMatch = safe.match(/(urn:li:(?:activity|ugcPost|share):\d{10,25})/);
      const activityMatch = path.match(/activity-(\d{10,25})/);
      const embedUrn = urnMatch?.[1] || (activityMatch?.[1] ? `urn:li:activity:${activityMatch[1]}` : '');
      if (embedUrn) {
        return {
          type: 'linkedin',
          platformLabel: 'LinkedIn',
          embedUrl: `https://www.linkedin.com/embed/feed/update/${embedUrn}?collapsed=1`,
          originalUrl: safe,
          orientation: 'landscape',
          creatorHandle: '',
          isEmbeddable: true,
        };
      }
    }

    // 13. Direct Video File (.mp4, .webm, .mov, .m4v, .ogg)
    if (/\.(mp4|webm|mov|m4v|ogg)(\?.*)?$/i.test(path)) {
      return {
        type: 'direct',
        platformLabel: 'Vídeo Directo',
        embedUrl: safe,
        originalUrl: safe,
        orientation: 'landscape',
        creatorHandle: '',
        isEmbeddable: true,
      };
    }

    return {
      type: 'link',
      platformLabel: host.replace(/^m\./, ''),
      embedUrl: safe,
      originalUrl: safe,
      orientation: 'landscape',
      creatorHandle: '',
      isEmbeddable: false,
    };
  } catch {
    return {
      type: 'link',
      platformLabel: 'Link Externo',
      embedUrl: safe,
      originalUrl: safe,
      orientation: 'landscape',
      creatorHandle: '',
      isEmbeddable: false,
    };
  }
}

export interface ValidatedMuralMediaUpload {
  kind: 'image' | 'gif' | 'video' | 'file';
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
  pendingVideoFile?: File;
  pendingPdfFile?: File;
}

const MAX_MURAL_DATA_URL_LEN = 580_000; // Safe inside multi-item Firestore document (< 1 MiB)
export const MAX_MURAL_VIDEO_BYTES = 8 * 1024 * 1024; // 8 MB maximum direct video size
export const MAX_PORTAL_PDF_BYTES = 8 * 1024 * 1024; // 8 MB maximum PDF size (chunked above 420 KB)
export const MURAL_VIDEO_INLINE_THRESHOLD_BYTES = 420 * 1024; // <= 420 KB stays inline; > 420 KB uses chunked storage
export const PORTAL_PDF_INLINE_THRESHOLD_BYTES = 420 * 1024;
export const MURAL_VIDEO_CHUNK_RAW_BYTES = 360 * 1024; // 360 KB raw -> ~480 KB Base64 (< 1 MiB Firestore doc limit)

export interface ParsedChunkedVideoRef {
  mediaId: string;
  chunkCount: number;
  mimeType: 'video/mp4' | 'video/webm' | 'video/quicktime';
  sizeBytes: number;
}

export interface ParsedChunkedPdfRef {
  mediaId: string;
  chunkCount: number;
  mimeType: 'application/pdf';
  sizeBytes: number;
}

export function buildMuralChunkedVideoUrl(params: ParsedChunkedVideoRef): string {
  return `mural-video://${params.mediaId}?chunks=${params.chunkCount}&mime=${encodeURIComponent(
    params.mimeType
  )}&size=${params.sizeBytes}`;
}

export function parseMuralChunkedVideoUrl(url: string): ParsedChunkedVideoRef | null {
  const trimmed = String(url || '').trim();
  if (!trimmed.startsWith('mural-video://') || trimmed.length > 180) return null;
  const m = trimmed.match(
    /^mural-video:\/\/([a-zA-Z0-9_-]{4,64})\?chunks=([0-9]{1,2})&mime=video%2F(mp4|webm|quicktime)&size=([0-9]{1,8})$/
  );
  if (!m) return null;
  const mediaId = m[1];
  const chunkCount = Number(m[2]);
  const mimeType = `video/${m[3]}` as 'video/mp4' | 'video/webm' | 'video/quicktime';
  const sizeBytes = Number(m[4]);
  if (chunkCount < 1 || chunkCount > 26 || sizeBytes < 1 || sizeBytes > MAX_MURAL_VIDEO_BYTES) {
    return null;
  }
  return { mediaId, chunkCount, mimeType, sizeBytes };
}

export function buildChunkedPdfUrl(params: ParsedChunkedPdfRef): string {
  return `mural-file://${params.mediaId}?chunks=${params.chunkCount}&mime=application%2Fpdf&size=${params.sizeBytes}`;
}

export function parseChunkedPdfUrl(url: string): ParsedChunkedPdfRef | null {
  const trimmed = String(url || '').trim();
  if (!trimmed.startsWith('mural-file://') || trimmed.length > 180) return null;
  const m = trimmed.match(
    /^mural-file:\/\/([a-zA-Z0-9_-]{4,64})\?chunks=([0-9]{1,2})&mime=application%2Fpdf&size=([0-9]{1,8})$/
  );
  if (!m) return null;
  const mediaId = m[1];
  const chunkCount = Number(m[2]);
  const sizeBytes = Number(m[3]);
  if (chunkCount < 1 || chunkCount > 26 || sizeBytes < 1 || sizeBytes > MAX_PORTAL_PDF_BYTES) {
    return null;
  }
  return { mediaId, chunkCount, mimeType: 'application/pdf', sizeBytes };
}

/**
 * Prepares a PDF comunicado/document (up to 8 MB) for Vitrina or Mural.
 * PDFs <= 420 KB stay inline as data URLs; PDFs > 420 KB up to 8 MB use local Blob preview + chunked Firestore persistence on publish.
 */
export async function prepareSafePortalPdfFile(file: File): Promise<ValidatedMuralMediaUpload> {
  const safeName = (file.name || 'comunicado.pdf')
    .replace(/[^\w.\-()\sÀ-ÿ]/g, '_')
    .trim()
    .slice(0, 140);
  const lowerType = (file.type || '').toLowerCase();
  const lowerName = safeName.toLowerCase();
  const isPdf = lowerType === 'application/pdf' || lowerName.endsWith('.pdf');
  if (!isPdf) {
    throw new Error('Seleccione um ficheiro em formato PDF (.pdf).');
  }
  if (file.size <= 0) {
    throw new Error('O ficheiro PDF seleccionado está vazio.');
  }
  if (file.size > MAX_PORTAL_PDF_BYTES) {
    throw new Error('O ficheiro PDF excede o limite máximo de 8 MB.');
  }

  if (file.size <= PORTAL_PDF_INLINE_THRESHOLD_BYTES) {
    const dataUrl = await readFileAsDataUrl(file);
    if (dataUrl.startsWith('data:application/pdf;base64,') && dataUrl.length <= MAX_MURAL_DATA_URL_LEN) {
      return {
        kind: 'file',
        url: dataUrl,
        fileName: safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: file.size,
      };
    }
  }

  const previewUrl = URL.createObjectURL(file);
  return {
    kind: 'file',
    url: previewUrl,
    fileName: safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: file.size,
    pendingPdfFile: file,
  };
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    let chunk = '';
    for (let j = 0; j < slice.length; j += 1) {
      chunk += String.fromCharCode(slice[j]);
    }
    parts.push(chunk);
  }
  return btoa(parts.join(''));
}

export function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Prepares an uploaded Mural media file (Image, Animated GIF, MP4/WebM/MOV video up to 8 MB, or PDF).
 * Preserves GIF animation intact while auto-compressing large static images.
 */
export async function prepareSafeMuralMediaFile(
  file: File
): Promise<ValidatedMuralMediaUpload> {
  const safeName = (file.name || 'ficheiro')
    .replace(/[^\w.\-()\sÀ-ÿ]/g, '_')
    .trim()
    .slice(0, 140);
  const lowerType = (file.type || '').toLowerCase();
  const lowerName = safeName.toLowerCase();

  // Animated GIF (never flatten to JPEG!)
  if (lowerType === 'image/gif' || lowerName.endsWith('.gif')) {
    if (file.size > 420 * 1024) {
      throw new Error(
        'O GIF excede 420 KB. Para GIFs maiores, cole o link directo (URL) do GIF na opção "Por Link / URL".'
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl.startsWith('data:image/gif;base64,') || dataUrl.length > MAX_MURAL_DATA_URL_LEN) {
      throw new Error('GIF inválido ou acima do tamanho máximo permitido (420 KB).');
    }
    return {
      kind: 'gif',
      url: dataUrl,
      fileName: safeName,
      mimeType: 'image/gif',
      sizeBytes: file.size,
    };
  }

  // Video Clip (MP4 / WebM / MOV) — up to 8 MB
  if (
    lowerType === 'video/mp4' ||
    lowerType === 'video/webm' ||
    lowerType === 'video/quicktime' ||
    lowerName.endsWith('.mp4') ||
    lowerName.endsWith('.webm') ||
    lowerName.endsWith('.mov')
  ) {
    if (file.size > MAX_MURAL_VIDEO_BYTES) {
      throw new Error(
        'O vídeo excede o limite máximo de 8 MB. Reduza o tamanho do ficheiro ou use a opção "Adicionar Vídeo / GIF / Link por URL" (YouTube, Vimeo ou MP4).'
      );
    }
    const resolvedMime: 'video/mp4' | 'video/webm' | 'video/quicktime' =
      lowerType === 'video/webm' || lowerName.endsWith('.webm')
        ? 'video/webm'
        : lowerType === 'video/quicktime' || lowerName.endsWith('.mov')
          ? 'video/quicktime'
          : 'video/mp4';

    // Small clips (<= 420 KB, MP4/WebM) stay inline for instant zero-extra-read playback
    if (file.size <= MURAL_VIDEO_INLINE_THRESHOLD_BYTES && resolvedMime !== 'video/quicktime') {
      const dataUrl = await readFileAsDataUrl(file);
      if (
        /^data:video\/(mp4|webm);base64,/.test(dataUrl) &&
        dataUrl.length <= MAX_MURAL_DATA_URL_LEN
      ) {
        return {
          kind: 'video',
          url: dataUrl,
          fileName: safeName,
          mimeType: resolvedMime,
          sizeBytes: file.size,
        };
      }
    }

    // Videos > 420 KB up to 8 MB: preview locally via Blob URL and persist via chunked Firestore subcollection on publish
    const previewUrl = URL.createObjectURL(file);
    return {
      kind: 'video',
      url: previewUrl,
      fileName: safeName,
      mimeType: resolvedMime,
      sizeBytes: file.size,
      pendingVideoFile: file,
    };
  }

  // PDF (up to 8 MB — inline <= 420 KB or chunked Firestore > 420 KB)
  if (lowerType === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return prepareSafePortalPdfFile(file);
  }

  // Static Image (PNG/JPG/WebP) — reuse hardened optimizer
  const base = await prepareSafeUploadAttachment(file);
  return {
    kind: base.mimeType === 'application/pdf' ? 'file' : 'image',
    url: base.dataUrl,
    fileName: base.fileName,
    mimeType: base.mimeType,
    sizeBytes: base.sizeBytes,
  };
}


