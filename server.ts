import 'dotenv/config';
import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import express from 'express';
import http from 'http';
import net from 'net';
import nodemailer from 'nodemailer';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import * as webpush from 'web-push';
import {
  buildOAuthCookieHeader,
  CHATGPT_SESSION_COOKIE,
  CHATGPT_STATE_COOKIE,
  consumeChatGptState,
  createChatGptAuthUrl,
  createChatGptSession,
  deleteChatGptSession,
  exchangeChatGptCode,
  getChatGptOAuthConfig,
  getChatGptRedirectUri,
  getChatGptSession,
  isAllowedOAuthOrigin,
  parseCookieValue,
  renderChatGptCallbackHtml,
} from './server/chatgptOAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

let cachedAudioAi: GoogleGenAI | null = null;
let hydrogenQuotaBlockedUntil = 0;

function getAudioAiClient(): GoogleGenAI {
  if (cachedAudioAi) return cachedAudioAi;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  // gemini-3.5-transcribe requires v1beta (SDK 3.0+ defaults to v1).
  cachedAudioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedAudioAi;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cleanText(value: unknown, maxLen = 20000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

const LANGUAGE_GUIDES: Record<string, string> = {
  'pt-ao':
    'Redige em Português formal jurídico e corporativo de Angola, RIGOROSAMENTE na norma anterior ao Acordo Ortográfico de 1990 (Pré-AO90 / fora do Acordo Ortográfico), conservando todas as consoantes mudas clássicas (ex.: acção, actual, activo, adoptar, correcto, detectar, directo, direcção, director, efectivo, electrónico, exacto, excepção, facto, infracção, inspecção, objectivo, objecto, óptimo, protecção, recepção, redacção, respectivo, sector, selecção, susceptível) e meses com inicial maiúscula em datas oficiais (ex.: 27 de Dezembro), conforme o Diário da República e a Legislação Laboral Vigente.',
  pt: 'Redige em Português formal jurídico e corporativo de Angola (conforme a prática forense e laboral da Legislação Laboral Vigente).',
  en: 'Draft in authentic, formal corporate Employment Law English (natural Anglo-Saxon legal/HR drafting register — never literal word-for-word translation from Portuguese — using terms like "Disciplinary Proceeding", "Statement of Charges", "Written Warning", "Hearing Minutes", "Statutory Deadline", while faithfully referencing Applicable Labour Legislation).',
  fr: 'Rédige en français juridique et institutionnel authentique du Droit du Travail (registre professionnel RH et juridique francophone — jamais de traduction littérale mot à mot — en utilisant des termes tels que « Procédure disciplinaire », « Exposé des griefs », « Entretien préalable », « Procès-verbal d’audition », « Avertissement écrit », tout en citant exactement la Législation du Travail en Vigueur).',
  es: 'Redacta en español jurídico-laboral y corporativo auténtico (registro legal y de Recursos Humanos hispanohablante — nunca traducción literal palabra por palabra — empleando términos como «Expediente Disciplinario», «Pliego de Cargos», «Citación a Audiencia», «Acta de Audiencia», «Amonestación Escrita», citando con exactitud la Legislación Laboral Vigente).',
};

function buildSystemPrompt(lang: string): string {
  const langGuide = LANGUAGE_GUIDES[lang] || LANGUAGE_GUIDES['pt-ao'];
  return [
    'Atuas como jurista laboral, civil e penal sénior especialista em Compliance e Recursos Humanos em Angola, dominando a Legislação Laboral Vigente, o Código Civil, o Código Penal e os diplomas complementares carregados pela organização.',
    langGuide,
    'ENQUADRAMENTO NORMATIVO MULTI-DISCIPLINAR:',
    '- Sempre que for fornecido contexto de Legislação Complementar / Normas Internas (Regulamento Interno, Código Penal, Código Civil, Decretos ou Acordos), consulta-o prioritariamente e cita com rigor as normas, artigos e deveres aí previstos que se apliquem aos factos.',
    '- Quando os factos reportados indiciem condutas tipificáveis simultaneamente como infracção disciplinar e eventual ilícito criminal ou civil (ex.: furto, roubo, burla, abuso de confiança, peculato, desvio de valores ou mercadorias, falsificação ou adulteração documental, corrupção/suborno, ofensas corporais, ameaças graves, sabotagem/dano patrimonial ou violação grave de sigilo), identifica e fundamenta de forma técnica e cautelosa tanto a **responsabilidade disciplinar** como a **eventual responsabilidade civil (obrigação de indemnização e restituição de danos) e responsabilidade criminal (participação criminal autónoma às autoridades competentes)**, respeitando o princípio da presunção de inocência e a autonomia do processo disciplinar.',
    'FORMATAÇÃO OBRIGATÓRIA PARA IMPRESSÃO OFICIAL A4:',
    '- Usa **negrito** (com asteriscos duplos **texto**) nos locais corretos: título principal do documento, títulos das secções numeradas (ex.: **1. IDENTIFICAÇÃO**, **2. FACTOS IMPUTADOS**, **3. ENQUADRAMENTO JURÍDICO**, **4. DECISÃO / MEDIDA**), nome completo do trabalhador, código de referência, artigos/leis citados, datas cruciais e a medida disciplinar.',
    '- Usa *itálico* (com asterisco simples *texto*) em expressões jurídicas ou latinas (ex.: *in casu*, *audi alteram partem*, *justa causa*), citações literais de deveres legais, observações formais de direito de defesa e advertências de reincidência.',
    '- Não uses hashtags (#), blocos de código nem incluas secções de assinaturas, linhas de assinatura em ASCII, nem o nome/cargo do signatário no final do texto (ex.: nunca escrevas "Direcção Geral", "Director Geral", "Pela Entidade Empregadora", "O(A) Instrutor(a)" ou nomes de signatários após o local e data) — o sistema já insere automaticamente o logotipo, cabeçalho timbrado, bloco oficial de signatários, carimbo da empresa e recibo do trabalhador abaixo do documento.',
    '- Mantém rigor absoluto sobre os factos fornecidos; não inventes datas, nomes ou testemunhas.',
  ].join('\n');
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // =========================================================================
  // Social Video Resolver & Native In-Platform Stream Proxy (Mural Corporativo)
  // Enables playback of Facebook, TikTok, Instagram, X/Twitter, YouTube, Reddit,
  // Vimeo, Dailymotion, Loom, LinkedIn, etc. inside Lexylabora without focus loss.
  // =========================================================================
  const ALLOWED_SOCIAL_PAGE_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be',
    'youtube-nocookie.com',
    'www.youtube-nocookie.com',
    'facebook.com',
    'www.facebook.com',
    'm.facebook.com',
    'web.facebook.com',
    'mbasic.facebook.com',
    'fb.watch',
    'fb.com',
    'www.fb.com',
    'l.facebook.com',
    'lm.facebook.com',
    'tiktok.com',
    'www.tiktok.com',
    'm.tiktok.com',
    'vm.tiktok.com',
    'vt.tiktok.com',
    'instagram.com',
    'www.instagram.com',
    'm.instagram.com',
    'instagr.am',
    'x.com',
    'www.x.com',
    'mobile.x.com',
    'twitter.com',
    'www.twitter.com',
    'mobile.twitter.com',
    't.co',
    'fxtwitter.com',
    'vxtwitter.com',
    'api.fxtwitter.com',
    'vimeo.com',
    'www.vimeo.com',
    'player.vimeo.com',
    'dailymotion.com',
    'www.dailymotion.com',
    'dai.ly',
    'loom.com',
    'www.loom.com',
    'streamable.com',
    'www.streamable.com',
    'reddit.com',
    'www.reddit.com',
    'old.reddit.com',
    'redd.it',
    'v.redd.it',
    'linkedin.com',
    'www.linkedin.com',
    'kwai.com',
    'www.kwai.com',
    'm.kwai.com',
    'k.kwai.com',
    's.kw.ai',
  ]);

  const ALLOWED_MEDIA_CDN_SUFFIXES = [
    '.fbcdn.net',
    '.fbsbx.com',
    '.cdninstagram.com',
    '.tiktokcdn.com',
    '.tiktokcdn-us.com',
    '.tiktokcdn-eu.com',
    '.tiktokv.com',
    '.tiktok.com',
    '.akamaized.net',
    '.twimg.com',
    '.redd.it',
    '.streamable.com',
    '.kwai.net',
    '.kwimgs.com',
  ];

  const ALLOWED_MEDIA_CDN_EXACT = new Set([
    'video.twimg.com',
    'pbs.twimg.com',
    'v.redd.it',
    'packaged-media.redd.it',
  ]);

  const SOCIAL_DESKTOP_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

  interface SocialStreamRecord {
    mediaUrl: string;
    referer: string;
    cookie: string;
    userAgent: string;
    expiresAt: number;
  }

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
    cachedAt?: number;
  }

  const socialStreamStore = new Map<string, SocialStreamRecord>();
  const socialInfoCache = new Map<string, ResolvedSocialVideoInfo>();
  const SOCIAL_STREAM_TTL_MS = 30 * 60 * 1000;
  const SOCIAL_INFO_CACHE_TTL_MS = 10 * 60 * 1000;

  function pruneSocialCaches(): void {
    const now = Date.now();
    for (const [key, rec] of socialStreamStore.entries()) {
      if (rec.expiresAt <= now) socialStreamStore.delete(key);
    }
    while (socialStreamStore.size > 300) {
      const oldestKey = socialStreamStore.keys().next().value;
      if (!oldestKey) break;
      socialStreamStore.delete(oldestKey);
    }
    for (const [key, info] of socialInfoCache.entries()) {
      if ((info.cachedAt || 0) + SOCIAL_INFO_CACHE_TTL_MS <= now) {
        socialInfoCache.delete(key);
      }
    }
    while (socialInfoCache.size > 200) {
      const oldestKey = socialInfoCache.keys().next().value;
      if (!oldestKey) break;
      socialInfoCache.delete(oldestKey);
    }
  }

  function isAllowedSocialPageHost(hostname: string): boolean {
    return ALLOWED_SOCIAL_PAGE_HOSTS.has(hostname.toLowerCase());
  }

  function isAllowedMediaCdnHost(hostname: string): boolean {
    const h = hostname.toLowerCase();
    if (ALLOWED_MEDIA_CDN_EXACT.has(h)) return true;
    return ALLOWED_MEDIA_CDN_SUFFIXES.some((suffix) => h.endsWith(suffix) && h.length > suffix.length);
  }

  async function assertAllowedPublicUrl(
    rawUrl: string,
    hostChecker: (host: string) => boolean,
    httpsOnly = false
  ): Promise<URL> {
    const parsed = new URL(rawUrl);
    if (httpsOnly) {
      if (parsed.protocol !== 'https:') {
        throw new Error('Apenas ligações HTTPS são permitidas para transmissão de vídeo.');
      }
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Esquema de URL não permitido.');
    }
    if (parsed.username || parsed.password) {
      throw new Error('Credenciais incorporadas no URL não são permitidas.');
    }
    if (parsed.port && parsed.port !== '443' && parsed.port !== '80') {
      throw new Error('Porta de rede não permitida.');
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      throw new Error('Domínio local não permitido.');
    }
    if (!hostChecker(host)) {
      throw new Error('Domínio não autorizado para resolução de vídeo.');
    }
    if (net.isIP(host)) {
      if (isPrivateOrBlockedIp(host)) {
        throw new Error('Endereço IP reservado não permitido.');
      }
      return parsed;
    }
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error('Domínio sem resolução DNS válida.');
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('Domínio resolve para endereço de rede privada bloqueado.');
      }
    }
    return parsed;
  }

  function unwrapFacebookLoginUrl(candidateUrl: string): string {
    try {
      const u = new URL(candidateUrl);
      const host = u.hostname.toLowerCase();
      if (
        (host === 'facebook.com' ||
          host === 'www.facebook.com' ||
          host === 'm.facebook.com' ||
          host === 'web.facebook.com' ||
          host === 'mbasic.facebook.com') &&
        (u.pathname.startsWith('/login') || u.pathname.startsWith('/reg'))
      ) {
        const nextParam = u.searchParams.get('next');
        if (nextParam && /^https?:\/\//i.test(nextParam)) {
          const nextUrl = new URL(nextParam);
          if (isAllowedSocialPageHost(nextUrl.hostname)) {
            return nextUrl.toString();
          }
        }
      }
      if (
        (host === 'l.facebook.com' || host === 'lm.facebook.com') &&
        u.searchParams.get('u')
      ) {
        const target = u.searchParams.get('u') || '';
        if (/^https?:\/\//i.test(target)) {
          const targetUrl = new URL(target);
          if (isAllowedSocialPageHost(targetUrl.hostname)) {
            return targetUrl.toString();
          }
        }
      }
    } catch {
      // ignore malformed URL
    }
    return candidateUrl;
  }

  function cleanSocialTrackingParams(rawUrl: string): string {
    try {
      const u = new URL(rawUrl);
      const host = u.hostname.toLowerCase();
      // Unwrap Facebook plugin href if already wrapped
      if (
        (host === 'facebook.com' || host === 'www.facebook.com' || host === 'web.facebook.com') &&
        u.pathname.startsWith('/plugins/video.php')
      ) {
        const innerHref = u.searchParams.get('href');
        if (innerHref && /^https?:\/\//i.test(innerHref)) {
          return cleanSocialTrackingParams(innerHref);
        }
      }

      // Normalize mobile/web Facebook hostnames to canonical www.facebook.com
      if (
        host === 'm.facebook.com' ||
        host === 'web.facebook.com' ||
        host === 'mbasic.facebook.com' ||
        host === 'facebook.com'
      ) {
        u.hostname = 'www.facebook.com';
        u.protocol = 'https:';
      }

      const junkParams = [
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
        'feature',
      ];
      for (const p of junkParams) {
        u.searchParams.delete(p);
      }
      return u.toString().slice(0, 2000);
    } catch {
      return rawUrl.slice(0, 2000);
    }
  }

  async function readBoundedText(resp: Response, maxBytes = 1_500_000): Promise<string> {
    if (!resp.body) return '';
    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          chunks.push(value);
          if (total >= maxBytes) {
            await reader.cancel();
            break;
          }
        }
      }
    } catch {
      // ignore truncated read
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  }

  async function fetchSocialPageSafely(
    rawUrl: string,
    extraHeaders: Record<string, string> = {},
    readBody = true,
    maxHops = 6
  ): Promise<{ finalUrl: string; status: number; html: string; cookies: string }> {
    let currentUrl = unwrapFacebookLoginUrl(rawUrl);
    const cookieJar: string[] = [];

    for (let hop = 0; hop <= maxHops; hop += 1) {
      const safeUrl = await assertAllowedPublicUrl(currentUrl, isAllowedSocialPageHost, false);
      const resp = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': SOCIAL_DESKTOP_UA,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Upgrade-Insecure-Requests': '1',
          ...(cookieJar.length > 0 ? { Cookie: cookieJar.join('; ') } : {}),
          ...extraHeaders,
        },
        signal: AbortSignal.timeout(7500),
      });

      const setCookies =
        typeof resp.headers.getSetCookie === 'function' ? resp.headers.getSetCookie() : [];
      for (const sc of setCookies) {
        const pair = sc.split(';')[0]?.trim();
        if (pair) cookieJar.push(pair);
      }

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        try {
          await resp.body?.cancel();
        } catch {
          // ignore
        }
        if (!loc) {
          return { finalUrl: currentUrl, status: resp.status, html: '', cookies: cookieJar.join('; ') };
        }
        const resolvedNext = new URL(loc, safeUrl).toString();
        const unwrappedNext = unwrapFacebookLoginUrl(resolvedNext);
        if (unwrappedNext !== resolvedNext) {
          // Unwrapped a Facebook login wall straight to the actual video URL
          currentUrl = unwrappedNext;
          continue;
        }
        // Check if redirect goes outside allowlisted social domains — stop cleanly if so
        try {
          const nextParsed = new URL(unwrappedNext);
          if (!isAllowedSocialPageHost(nextParsed.hostname)) {
            return { finalUrl: currentUrl, status: resp.status, html: '', cookies: cookieJar.join('; ') };
          }
        } catch {
          return { finalUrl: currentUrl, status: resp.status, html: '', cookies: cookieJar.join('; ') };
        }
        currentUrl = unwrappedNext;
        continue;
      }

      const html = readBody ? await readBoundedText(resp, 1_500_000) : '';
      if (!readBody) {
        try {
          await resp.body?.cancel();
        } catch {
          // ignore
        }
      }
      return {
        finalUrl: unwrapFacebookLoginUrl(resp.url || currentUrl),
        status: resp.status,
        html,
        cookies: cookieJar.join('; '),
      };
    }

    return { finalUrl: currentUrl, status: 200, html: '', cookies: cookieJar.join('; ') };
  }

  function decodeHtmlEntities(str: string): string {
    return str
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;|&#x27;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#x2F;/gi, '/');
  }

  function unescapeJsonUrl(raw: string): string {
    if (!raw) return '';
    try {
      const parsed = JSON.parse(`"${raw.replace(/(?<!\\)"/g, '\\"')}"`);
      return decodeHtmlEntities(String(parsed || '')).trim();
    } catch {
      return decodeHtmlEntities(
        raw
          .replace(/\\\//g, '/')
          .replace(/\\u0026/gi, '&')
          .replace(/\\u002F/gi, '/')
          .replace(/\\u003D/gi, '=')
          .replace(/\\u003F/gi, '?')
      ).trim();
    }
  }

  function extractMetaTag(html: string, attrName: string, attrValue: string): string {
    const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+${attrName}=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${escaped}["']`,
      'i'
    );
    const match = html.match(re1) || html.match(re2);
    return match?.[1] ? decodeHtmlEntities(match[1]).trim() : '';
  }

  function extractCanonicalLink(html: string): string {
    const m =
      html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
      html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i);
    return m?.[1] ? decodeHtmlEntities(m[1]).trim() : '';
  }

  async function registerSocialStream(
    mediaUrl: string,
    referer: string,
    cookie = ''
  ): Promise<string> {
    if (!mediaUrl || !mediaUrl.startsWith('https://')) return '';
    try {
      await assertAllowedPublicUrl(mediaUrl, isAllowedMediaCdnHost, true);
    } catch {
      return '';
    }
    pruneSocialCaches();
    const streamId = crypto.randomBytes(24).toString('hex');
    socialStreamStore.set(streamId, {
      mediaUrl,
      referer,
      cookie,
      userAgent: SOCIAL_DESKTOP_UA,
      expiresAt: Date.now() + SOCIAL_STREAM_TTL_MS,
    });
    return `/api/mural/video-stream/${streamId}`;
  }

  function extractFacebookDirectVideoFromHtml(html: string): {
    mediaUrl: string;
    posterUrl: string;
    creatorHandle: string;
    title: string;
    canonicalUrl: string;
    videoId: string;
    isVertical: boolean;
  } {
    const candidates: string[] = [];
    const fieldPatterns = [
      /"browser_native_hd_url"\s*:\s*"([^"]+)"/g,
      /"playable_url_quality_hd"\s*:\s*"([^"]+)"/g,
      /"hd_src_no_ratelimit"\s*:\s*"([^"]+)"/g,
      /"hd_src"\s*:\s*"([^"]+)"/g,
      /"browser_native_sd_url"\s*:\s*"([^"]+)"/g,
      /"playable_url"\s*:\s*"([^"]+)"/g,
      /"sd_src_no_ratelimit"\s*:\s*"([^"]+)"/g,
      /"sd_src"\s*:\s*"([^"]+)"/g,
      /"progressive_url"\s*:\s*"([^"]+)"/g,
    ];

    for (const re of fieldPatterns) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(html)) !== null) {
        const decoded = unescapeJsonUrl(m[1]);
        if (decoded.startsWith('https://')) {
          candidates.push(decoded);
          break;
        }
      }
      if (candidates.length > 0) break;
    }

    if (candidates.length === 0) {
      const ogVideo =
        extractMetaTag(html, 'property', 'og:video:secure_url') ||
        extractMetaTag(html, 'property', 'og:video') ||
        extractMetaTag(html, 'name', 'twitter:player:stream');
      if (ogVideo.startsWith('https://')) {
        candidates.push(ogVideo);
      }
    }

    const posterRaw =
      extractMetaTag(html, 'property', 'og:image') ||
      unescapeJsonUrl(
        html.match(/"preferred_thumbnail"\s*:\s*\{\s*"image"\s*:\s*\{\s*"uri"\s*:\s*"([^"]+)"/)?.[1] ||
          ''
      );
    const titleRaw = extractMetaTag(html, 'property', 'og:title');
    const canonicalRaw =
      extractCanonicalLink(html) ||
      extractMetaTag(html, 'property', 'og:url') ||
      unescapeJsonUrl(html.match(/"permalink_url"\s*:\s*"([^"]+)"/)?.[1] || '');

    const ownerMatch =
      html.match(/"ownerName"\s*:\s*"([^"]{2,80})"/) ||
      html.match(/"actorName"\s*:\s*"([^"]{2,80})"/) ||
      html.match(/"owning_profile"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]{2,80})"/);
    const creatorHandle = ownerMatch?.[1] ? unescapeJsonUrl(ownerMatch[1]) : '';

    const videoIdMatch =
      canonicalRaw.match(/\/(?:reel|reels|videos?)\/(\d{6,25})/i) ||
      canonicalRaw.match(/[?&]v=(\d{6,25})/i) ||
      html.match(/"video_id"\s*:\s*"(\d{6,25})"/);
    const videoId = videoIdMatch?.[1] || '';

    const widthMatch = html.match(/"original_width"\s*:\s*(\d{2,4})/) || html.match(/"width"\s*:\s*(\d{2,4})/);
    const heightMatch = html.match(/"original_height"\s*:\s*(\d{2,4})/) || html.match(/"height"\s*:\s*(\d{2,4})/);
    const w = widthMatch ? Number(widthMatch[1]) : 0;
    const h = heightMatch ? Number(heightMatch[1]) : 0;
    const isVertical =
      /\/(?:reel|reels)\//i.test(canonicalRaw) || (w > 0 && h > 0 && h > w);

    return {
      mediaUrl: candidates[0] || '',
      posterUrl: posterRaw.startsWith('https://') ? posterRaw : '',
      creatorHandle,
      title: titleRaw && !/^facebook$/i.test(titleRaw) ? titleRaw.slice(0, 140) : '',
      canonicalUrl: canonicalRaw.startsWith('https://') ? cleanSocialTrackingParams(canonicalRaw) : '',
      videoId,
      isVertical,
    };
  }

  async function resolveSocialVideoInfo(rawUrl: string): Promise<ResolvedSocialVideoInfo> {
    const cleanedInput = cleanSocialTrackingParams(unwrapFacebookLoginUrl(rawUrl));
    pruneSocialCaches();
    const cached = socialInfoCache.get(cleanedInput);
    if (cached && (cached.cachedAt || 0) + SOCIAL_INFO_CACHE_TTL_MS > Date.now()) {
      // Ensure cached streamId is still valid in store
      if (!cached.streamUrl || socialStreamStore.has(cached.streamUrl.split('/').pop() || '')) {
        return cached;
      }
    }

    const parsedInitial = await assertAllowedPublicUrl(cleanedInput, isAllowedSocialPageHost, false);
    const initialHost = parsedInitial.hostname.toLowerCase().replace(/^www\./, '');

    // 1. YouTube / YouTube Shorts
    if (
      initialHost === 'youtube.com' ||
      initialHost === 'm.youtube.com' ||
      initialHost === 'music.youtube.com' ||
      initialHost === 'youtu.be' ||
      initialHost === 'youtube-nocookie.com'
    ) {
      let videoId = '';
      let isShort = false;
      if (initialHost === 'youtu.be') {
        videoId = parsedInitial.pathname.replace(/^\/+/, '').split('/')[0] || '';
      } else if (parsedInitial.pathname.startsWith('/watch')) {
        videoId = parsedInitial.searchParams.get('v') || '';
      } else if (parsedInitial.pathname.startsWith('/shorts/')) {
        videoId = parsedInitial.pathname.split('/')[2] || '';
        isShort = true;
      } else if (
        parsedInitial.pathname.startsWith('/embed/') ||
        parsedInitial.pathname.startsWith('/live/')
      ) {
        videoId = parsedInitial.pathname.split('/')[2] || '';
      }

      let creatorHandle = '';
      let title = '';
      let posterUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        try {
          const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${videoId}`
          )}&format=json`;
          const oResp = await fetch(oembedUrl, {
            headers: { 'User-Agent': SOCIAL_DESKTOP_UA },
            signal: AbortSignal.timeout(4000),
          });
          if (oResp.ok) {
            const oData = (await oResp.json()) as {
              author_name?: string;
              title?: string;
              thumbnail_url?: string;
            };
            creatorHandle = cleanText(oData.author_name, 80);
            title = cleanText(oData.title, 140);
            if (oData.thumbnail_url && oData.thumbnail_url.startsWith('https://')) {
              posterUrl = oData.thumbnail_url;
            }
          }
        } catch {
          // ignore oEmbed failure
        }
      }

      const canonicalUrl = /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)
        ? isShort
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`
        : cleanedInput;
      const result: ResolvedSocialVideoInfo = {
        platform: 'youtube',
        platformLabel: isShort ? 'YouTube Shorts' : 'YouTube',
        canonicalUrl,
        embedUrl: /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)
          ? `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`
          : '',
        streamUrl: '',
        posterUrl,
        title,
        creatorHandle,
        orientation: isShort ? 'vertical' : 'landscape',
        hasNativeStream: false,
        restrictedNotice: '',
        cachedAt: Date.now(),
      };
      socialInfoCache.set(cleanedInput, result);
      return result;
    }

    // 2. Facebook (watch, /videos/, /reel/, /reels/, fb.watch, /share/r, /share/v, plugins/video.php)
    if (
      initialHost === 'facebook.com' ||
      initialHost === 'm.facebook.com' ||
      initialHost === 'web.facebook.com' ||
      initialHost === 'mbasic.facebook.com' ||
      initialHost === 'fb.watch' ||
      initialHost === 'fb.com' ||
      initialHost === 'l.facebook.com' ||
      initialHost === 'lm.facebook.com'
    ) {
      const page1 = await fetchSocialPageSafely(cleanedInput, {}, true);
      let canonicalUrl = cleanSocialTrackingParams(page1.finalUrl || cleanedInput);
      let extracted = extractFacebookDirectVideoFromHtml(page1.html);

      if (extracted.canonicalUrl && !/\/login/i.test(extracted.canonicalUrl)) {
        canonicalUrl = extracted.canonicalUrl;
      }

      // If we discovered a numeric video ID, build the clean canonical Reel/Watch URL
      const urlIdMatch =
        canonicalUrl.match(/\/(?:reel|reels|videos?)\/(\d{6,25})/i) ||
        canonicalUrl.match(/[?&]v=(\d{6,25})/i);
      const videoId = urlIdMatch?.[1] || extracted.videoId || '';
      const isReel = /\/(?:reel|reels|share\/r)\//i.test(canonicalUrl) || extracted.isVertical;

      if (videoId && (/\/share\//i.test(canonicalUrl) || /fb\.watch/i.test(canonicalUrl))) {
        canonicalUrl = isReel
          ? `https://www.facebook.com/reel/${videoId}/`
          : `https://www.facebook.com/watch/?v=${videoId}`;
      }

      // Second attempt on canonical /reel/<id>/ or /watch/?v=<id> if first fetch didn't contain direct stream
      if (!extracted.mediaUrl && videoId) {
        const retryTargets = isReel
          ? [`https://www.facebook.com/reel/${videoId}/`, `https://www.facebook.com/watch/?v=${videoId}`]
          : [`https://www.facebook.com/watch/?v=${videoId}`, `https://www.facebook.com/reel/${videoId}/`];
        for (const target of retryTargets) {
          if (target === page1.finalUrl) continue;
          try {
            const page2 = await fetchSocialPageSafely(target, {}, true);
            const ext2 = extractFacebookDirectVideoFromHtml(page2.html);
            if (ext2.mediaUrl) {
              extracted = {
                ...extracted,
                ...ext2,
                creatorHandle: ext2.creatorHandle || extracted.creatorHandle,
                title: ext2.title || extracted.title,
                posterUrl: ext2.posterUrl || extracted.posterUrl,
              };
              if (ext2.canonicalUrl && !/\/login/i.test(ext2.canonicalUrl)) {
                canonicalUrl = ext2.canonicalUrl;
              }
              break;
            }
          } catch {
            // continue to fallback
          }
        }
      }

      const streamUrl = extracted.mediaUrl
        ? await registerSocialStream(extracted.mediaUrl, 'https://www.facebook.com/')
        : '';

      const embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        canonicalUrl
      )}&show_text=false&t=0`;

      const pagePathCreator =
        canonicalUrl.match(/facebook\.com\/([a-zA-Z0-9._-]{2,60})\/videos\//i)?.[1] || '';
      const creatorHandle =
        extracted.creatorHandle ||
        (pagePathCreator &&
        !['watch', 'reel', 'reels', 'share', 'plugins'].includes(pagePathCreator.toLowerCase())
          ? pagePathCreator
          : '');

      const result: ResolvedSocialVideoInfo = {
        platform: 'facebook',
        platformLabel: isReel ? 'Facebook Reels' : 'Facebook',
        canonicalUrl,
        embedUrl,
        streamUrl,
        posterUrl: extracted.posterUrl,
        title: extracted.title,
        creatorHandle,
        orientation: isReel ? 'vertical' : 'landscape',
        hasNativeStream: Boolean(streamUrl),
        restrictedNotice: streamUrl
          ? ''
          : 'Se o Facebook apresentar "Vídeo indisponível", a publicação original tem restrição de privacidade ou incorporação definida pelo autor no Facebook.',
        cachedAt: Date.now(),
      };
      socialInfoCache.set(cleanedInput, result);
      return result;
    }

    // 3. TikTok (full URL, shortlinks vm.tiktok.com / vt.tiktok.com / /t/)
    if (
      initialHost === 'tiktok.com' ||
      initialHost === 'm.tiktok.com' ||
      initialHost === 'vm.tiktok.com' ||
      initialHost === 'vt.tiktok.com'
    ) {
      const page = await fetchSocialPageSafely(cleanedInput, {}, true);
      const canonicalUrl = cleanSocialTrackingParams(page.finalUrl || cleanedInput);
      const idMatch =
        canonicalUrl.match(/\/(?:video|photo)\/(\d{8,25})/) ||
        canonicalUrl.match(/\/(?:embed\/v2|player\/v1|v)\/(\d{8,25})/) ||
        page.html.match(/"itemId"\s*:\s*"(\d{8,25})"/);
      const videoId = idMatch?.[1] || '';

      const playMatch =
        page.html.match(/"playAddr"\s*:\s*"([^"]+)"/) ||
        page.html.match(/"downloadAddr"\s*:\s*"([^"]+)"/);
      const rawMediaUrl = playMatch?.[1] ? unescapeJsonUrl(playMatch[1]) : '';
      const streamUrl = rawMediaUrl
        ? await registerSocialStream(rawMediaUrl, 'https://www.tiktok.com/', page.cookies)
        : '';

      const coverMatch =
        page.html.match(/"originCover"\s*:\s*"([^"]+)"/) ||
        page.html.match(/"cover"\s*:\s*"([^"]+)"/);
      const posterUrl = coverMatch?.[1] ? unescapeJsonUrl(coverMatch[1]) : '';

      const authorMatch =
        canonicalUrl.match(/\/(@[a-zA-Z0-9._-]{1,40})\//) ||
        page.html.match(/"uniqueId"\s*:\s*"([a-zA-Z0-9._-]{1,40})"/);
      const creatorHandle = authorMatch?.[1]
        ? authorMatch[1].startsWith('@')
          ? authorMatch[1]
          : `@${authorMatch[1]}`
        : '';

      const descMatch = page.html.match(/"desc"\s*:\s*"([^"]{2,160})"/);
      const title = descMatch?.[1] ? unescapeJsonUrl(descMatch[1]).slice(0, 140) : '';

      const embedUrl = videoId
        ? `https://www.tiktok.com/player/v1/${videoId}?music_info=0&description=0&rel=0&native_context_menu=0&closed_caption=0`
        : '';

      const result: ResolvedSocialVideoInfo = {
        platform: 'tiktok',
        platformLabel: 'TikTok',
        canonicalUrl,
        embedUrl,
        streamUrl,
        posterUrl: posterUrl.startsWith('https://') ? posterUrl : '',
        title,
        creatorHandle,
        orientation: 'vertical',
        hasNativeStream: Boolean(streamUrl),
        restrictedNotice: '',
        cachedAt: Date.now(),
      };
      socialInfoCache.set(cleanedInput, result);
      return result;
    }

    // 4. Instagram (Reels, Posts, TV, instagr.am)
    if (
      initialHost === 'instagram.com' ||
      initialHost === 'm.instagram.com' ||
      initialHost === 'instagr.am'
    ) {
      const page = await fetchSocialPageSafely(cleanedInput, {}, true);
      const canonicalUrl = cleanSocialTrackingParams(page.finalUrl || cleanedInput);
      const igMatch = canonicalUrl.match(
        /\/(?:[a-zA-Z0-9._-]+\/)?(reel|reels|p|tv)\/([a-zA-Z0-9_-]{5,30})/
      );
      const kind = igMatch?.[1] === 'reels' ? 'reel' : igMatch?.[1] || 'reel';
      const code = igMatch?.[2] || '';

      const videoMatch =
        page.html.match(/"video_url"\s*:\s*"([^"]+)"/) ||
        page.html.match(/"video_versions"\s*:\s*\[\s*\{[^}]*"url"\s*:\s*"([^"]+)"/);
      const rawMediaUrl =
        (videoMatch?.[1] ? unescapeJsonUrl(videoMatch[1]) : '') ||
        extractMetaTag(page.html, 'property', 'og:video:secure_url') ||
        extractMetaTag(page.html, 'property', 'og:video');

      const streamUrl = rawMediaUrl
        ? await registerSocialStream(rawMediaUrl, 'https://www.instagram.com/')
        : '';
      const posterUrl = extractMetaTag(page.html, 'property', 'og:image');
      const creatorMatch = canonicalUrl.match(/^https?:\/\/[^/]+\/([a-zA-Z0-9._-]{2,40})\/(?:reel|reels|p|tv)\//);
      const creatorHandle = creatorMatch?.[1] ? `@${creatorMatch[1]}` : '';
      const title = extractMetaTag(page.html, 'property', 'og:title').slice(0, 140);

      const result: ResolvedSocialVideoInfo = {
        platform: 'instagram',
        platformLabel: kind === 'reel' ? 'Instagram Reels' : 'Instagram',
        canonicalUrl,
        embedUrl: code ? `https://www.instagram.com/${kind}/${code}/embed/` : '',
        streamUrl,
        posterUrl: posterUrl.startsWith('https://') ? posterUrl : '',
        title,
        creatorHandle,
        orientation: 'vertical',
        hasNativeStream: Boolean(streamUrl),
        restrictedNotice: streamUrl
          ? ''
          : 'Alguns vídeos do Instagram exigem que a publicação esteja em conta pública para reprodução integrada.',
        cachedAt: Date.now(),
      };
      socialInfoCache.set(cleanedInput, result);
      return result;
    }

    // 5. X / Twitter (x.com, twitter.com, t.co, fxtwitter.com, vxtwitter.com)
    if (
      initialHost === 'x.com' ||
      initialHost === 'mobile.x.com' ||
      initialHost === 'twitter.com' ||
      initialHost === 'mobile.twitter.com' ||
      initialHost === 't.co' ||
      initialHost === 'fxtwitter.com' ||
      initialHost === 'vxtwitter.com'
    ) {
      let canonicalUrl = cleanedInput;
      if (initialHost === 't.co') {
        const hop = await fetchSocialPageSafely(cleanedInput, {}, false);
        canonicalUrl = cleanSocialTrackingParams(hop.finalUrl || cleanedInput);
      }
      const statusMatch = canonicalUrl.match(/\/status\/(\d{5,25})/);
      const statusId = statusMatch?.[1] || '';
      let streamUrl = '';
      let posterUrl = '';
      let creatorHandle = '';
      let title = '';
      let isVertical = false;

      if (statusId) {
        try {
          const fxUrl = `https://api.fxtwitter.com/status/${statusId}`;
          await assertAllowedPublicUrl(fxUrl, isAllowedSocialPageHost, true);
          const fxResp = await fetch(fxUrl, {
            headers: {
              'User-Agent': 'LexylaboraPlayer/1.0 (+https://lexlabora.ai.studio)',
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(6000),
          });
          if (fxResp.ok) {
            const fxJson = (await fxResp.json()) as {
              tweet?: {
                text?: string;
                author?: { screen_name?: string; name?: string };
                media?: {
                  videos?: Array<{
                    url?: string;
                    thumbnail_url?: string;
                    width?: number;
                    height?: number;
                    variants?: Array<{ url?: string; content_type?: string; bitrate?: number }>;
                  }>;
                };
              };
            };
            const tw = fxJson.tweet;
            if (tw) {
              if (tw.author?.screen_name) creatorHandle = `@${tw.author.screen_name}`;
              title = cleanText(tw.text, 140);
              const vid = tw.media?.videos?.[0];
              if (vid) {
                const mp4Variants = (vid.variants || [])
                  .filter((v) => v.content_type === 'video/mp4' && v.url)
                  .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
                const bestUrl = mp4Variants[0]?.url || vid.url || '';
                if (bestUrl) {
                  streamUrl = await registerSocialStream(bestUrl, 'https://x.com/');
                }
                if (vid.thumbnail_url && vid.thumbnail_url.startsWith('https://')) {
                  posterUrl = vid.thumbnail_url;
                }
                if (vid.width && vid.height && vid.height > vid.width) {
                  isVertical = true;
                }
              }
            }
          }
        } catch {
          // fallback cleanly
        }
      }

      const result: ResolvedSocialVideoInfo = {
        platform: 'twitter',
        platformLabel: 'X (Twitter)',
        canonicalUrl,
        embedUrl: '',
        streamUrl,
        posterUrl,
        title,
        creatorHandle,
        orientation: isVertical ? 'vertical' : 'landscape',
        hasNativeStream: Boolean(streamUrl),
        restrictedNotice: streamUrl
          ? ''
          : 'Não foi possível extrair o fluxo de vídeo público desta publicação do X (Twitter). Verifique se a publicação contém vídeo público.',
        cachedAt: Date.now(),
      };
      socialInfoCache.set(cleanedInput, result);
      return result;
    }

    // 6. Reddit (reddit.com, redd.it, v.redd.it)
    if (
      initialHost === 'reddit.com' ||
      initialHost === 'old.reddit.com' ||
      initialHost === 'redd.it' ||
      initialHost === 'v.redd.it'
    ) {
      let canonicalUrl = cleanedInput;
      if (initialHost === 'redd.it' || /\/s\//.test(parsedInitial.pathname)) {
        const hop = await fetchSocialPageSafely(cleanedInput, {}, false);
        canonicalUrl = cleanSocialTrackingParams(hop.finalUrl || cleanedInput);
      }
      const postMatch = canonicalUrl.match(/\/comments\/([a-z0-9]{5,12})/i);
      const postId = postMatch?.[1] || '';
      let streamUrl = '';
      let title = '';
      let creatorHandle = '';
      let isVertical = false;

      if (postId) {
        try {
          const jsonUrl = `https://www.reddit.com/comments/${postId}.json?raw_json=1`;
          await assertAllowedPublicUrl(jsonUrl, isAllowedSocialPageHost, true);
          const rResp = await fetch(jsonUrl, {
            headers: { 'User-Agent': 'LexylaboraPlayer/1.0' },
            signal: AbortSignal.timeout(6000),
          });
          if (rResp.ok) {
            const data = (await rResp.json()) as Array<{
              data?: {
                children?: Array<{
                  data?: {
                    title?: string;
                    author?: string;
                    secure_media?: {
                      reddit_video?: { fallback_url?: string; width?: number; height?: number };
                    };
                  };
                }>;
              };
            }>;
            const post = data?.[0]?.data?.children?.[0]?.data;
            if (post) {
              title = cleanText(post.title, 140);
              creatorHandle = post.author ? `u/${post.author}` : '';
              const rv = post.secure_media?.reddit_video;
              if (rv?.fallback_url) {
                streamUrl = await registerSocialStream(rv.fallback_url, 'https://www.reddit.com/');
                if (rv.width && rv.height && rv.height > rv.width) isVertical = true;
              }
            }
          }
        } catch {
          // ignore
        }
      }

      const result: ResolvedSocialVideoInfo = {
        platform: 'reddit',
        platformLabel: 'Reddit',
        canonicalUrl,
        embedUrl: '',
        streamUrl,
        posterUrl: '',
        title,
        creatorHandle,
        orientation: isVertical ? 'vertical' : 'landscape',
        hasNativeStream: Boolean(streamUrl),
        restrictedNotice: '',
        cachedAt: Date.now(),
      };
      socialInfoCache.set(cleanedInput, result);
      return result;
    }

    // 7. Generic allowlisted social shortlink fallback (dai.ly, kwai, etc.)
    const hop = await fetchSocialPageSafely(cleanedInput, {}, false);
    const resolvedFinal = cleanSocialTrackingParams(hop.finalUrl || cleanedInput);
    const fallbackResult: ResolvedSocialVideoInfo = {
      platform: 'other',
      platformLabel: initialHost,
      canonicalUrl: resolvedFinal,
      embedUrl: '',
      streamUrl: '',
      posterUrl: '',
      title: '',
      creatorHandle: '',
      orientation: 'landscape',
      hasNativeStream: false,
      restrictedNotice: '',
      cachedAt: Date.now(),
    };
    socialInfoCache.set(cleanedInput, fallbackResult);
    return fallbackResult;
  }

  app.post('/api/mural/resolve-video-url', async (req, res) => {
    try {
      const rawUrl = cleanText(req.body?.url, 2000);
      if (!rawUrl) {
        res.status(400).json({ error: 'URL em falta.' });
        return;
      }
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'URL inválido.' });
        return;
      }
      const host = parsed.hostname.toLowerCase();
      if (
        (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
        !isAllowedSocialPageHost(host)
      ) {
        res.json({ resolvedUrl: rawUrl });
        return;
      }

      const info = await resolveSocialVideoInfo(rawUrl);
      res.json({
        resolvedUrl: info.canonicalUrl || rawUrl,
        platform: info.platform,
        platformLabel: info.platformLabel,
        creatorHandle: info.creatorHandle,
        title: info.title,
        hasNativeStream: info.hasNativeStream,
      });
    } catch {
      const fallback = cleanText(req.body?.url, 2000);
      res.json({ resolvedUrl: fallback });
    }
  });

  app.post('/api/mural/social-video-info', async (req, res) => {
    try {
      const rawUrl = cleanText(req.body?.url, 2000);
      if (!rawUrl) {
        res.status(400).json({ error: 'URL de vídeo em falta.' });
        return;
      }
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'URL de vídeo inválido.' });
        return;
      }
      if (
        (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
        !isAllowedSocialPageHost(parsed.hostname.toLowerCase())
      ) {
        res.status(400).json({ error: 'Plataforma de vídeo não suportada para resolução automática.' });
        return;
      }

      const info = await resolveSocialVideoInfo(rawUrl);
      res.json({
        platform: info.platform,
        platformLabel: info.platformLabel,
        canonicalUrl: info.canonicalUrl,
        embedUrl: info.embedUrl,
        streamUrl: info.streamUrl,
        posterUrl: info.posterUrl,
        title: info.title,
        creatorHandle: info.creatorHandle,
        orientation: info.orientation,
        hasNativeStream: info.hasNativeStream,
        restrictedNotice: info.restrictedNotice,
      });
    } catch (err: unknown) {
      res.status(422).json({
        error:
          err instanceof Error
            ? err.message
            : 'Não foi possível preparar a reprodução interna deste vídeo.',
      });
    }
  });

  app.get('/api/mural/video-stream/:streamId', async (req, res) => {
    const streamId = cleanText(req.params.streamId, 80);
    if (!/^[a-f0-9]{48}$/.test(streamId)) {
      res.status(403).json({ error: 'Identificador de transmissão inválido.' });
      return;
    }
    pruneSocialCaches();
    const record = socialStreamStore.get(streamId);
    if (!record || record.expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Sessão de vídeo expirada. Recarregue o vídeo.' });
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => {
      abortController.abort();
    });

    try {
      const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
      const safeRange = /^bytes=\d*-\d*$/.test(rawRange) ? rawRange : '';

      let targetUrl = record.mediaUrl;
      let upstreamResp: Response | null = null;

      for (let hop = 0; hop <= 4; hop += 1) {
        const safeUrl = await assertAllowedPublicUrl(targetUrl, isAllowedMediaCdnHost, true);
        const headers: Record<string, string> = {
          'User-Agent': record.userAgent,
          Referer: record.referer,
          Accept: '*/*',
        };
        if (record.cookie) headers.Cookie = record.cookie;
        if (safeRange) headers.Range = safeRange;

        const resp = await fetch(safeUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers,
          signal: abortController.signal,
        });

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          try {
            await resp.body?.cancel();
          } catch {
            // ignore
          }
          if (!loc) {
            res.status(502).end();
            return;
          }
          targetUrl = new URL(loc, safeUrl).toString();
          continue;
        }
        upstreamResp = resp;
        break;
      }

      if (!upstreamResp || (!upstreamResp.ok && upstreamResp.status !== 206)) {
        res.status(upstreamResp?.status === 403 || upstreamResp?.status === 410 ? 410 : 502).end();
        return;
      }

      const contentType = (upstreamResp.headers.get('content-type') || 'video/mp4')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (
        !contentType.startsWith('video/') &&
        contentType !== 'application/octet-stream' &&
        contentType !== 'binary/octet-stream'
      ) {
        try {
          await upstreamResp.body?.cancel();
        } catch {
          // ignore
        }
        res.status(415).end();
        return;
      }

      const contentLength = upstreamResp.headers.get('content-length');
      const contentRange = upstreamResp.headers.get('content-range');
      res.status(upstreamResp.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', contentType.startsWith('video/') ? contentType : 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!upstreamResp.body) {
        res.end();
        return;
      }

      const reader = upstreamResp.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (res.writableEnded || abortController.signal.aborted) {
            await reader.cancel();
            break;
          }
          if (value) {
            const ok = res.write(Buffer.from(value));
            if (!ok) {
              await new Promise<void>((resolve) => res.once('drain', resolve));
            }
          }
        }
      } finally {
        if (!res.writableEnded) res.end();
      }
    } catch {
      if (!res.headersSent) {
        res.status(502).end();
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/ai/transcribe', async (req, res) => {
    try {
      const audioBase64 = cleanText(req.body?.audioBase64, 20_000_000);
      const rawMimeType = cleanText(req.body?.mimeType, 100) || 'audio/webm';
      const mimeType = rawMimeType.split(';')[0].trim().toLowerCase() || 'audio/webm';
      const context = cleanText(req.body?.context, 400);
      const language = cleanText(req.body?.language, 10) || 'pt-ao';

      if (!audioBase64) {
        res.status(400).json({ error: 'Áudio em falta para transcrição.' });
        return;
      }

      const langNames: Record<string, string> = {
        'pt-ao': 'Português de Angola (norma anterior ao Acordo Ortográfico de 1990 / Pré-AO90)',
        pt: 'Português (AO90)',
        en: 'English',
        fr: 'Français',
        es: 'Español',
      };
      const audioAi = getAudioAiClient();
      const instruction = context
        ? `Transcreve com precisão este áudio no idioma falado (preferência de pontuação e registo em ${langNames[language] || 'Português'}) referente a um procedimento disciplinar (${context}), preservando datas, nomes e factos.`
        : `Transcreve com precisão este áudio no idioma falado (${langNames[language] || 'Português'}), preservando datas, nomes e factos.`;

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: instruction,
          },
        ],
        store: false,
      });

      const transcript = (interaction.output_text ?? '').trim();
      if (!transcript) {
        res.status(502).json({ error: 'Não foi possível transcrever o áudio enviado.' });
        return;
      }

      res.json({ transcript });
    } catch (err: unknown) {
      const msg = formatAiErrorMessage(err);
      console.error('[/api/ai/transcribe]', err instanceof Error ? err.message : err);
      const status = isQuotaOrRateLimitError(err) ? 429 : 500;
      res.status(status).json({ error: msg });
    }
  });

  function getDocumentStageLabels(language: string, isTranslation = false) {
    if (language === 'en') {
      return {
        analyzing: isTranslation
          ? 'Analyzing legal structure and terminology...'
          : 'Analyzing facts and Applicable Labour Legislation...',
        drafting: isTranslation
          ? 'Adapting legal document to authentic English...'
          : 'Drafting formal legal document...',
        finalizing: 'Finalizing official A4 structure...',
        done: 'Document ready',
      };
    }
    if (language === 'fr') {
      return {
        analyzing: isTranslation
          ? 'Analyse de la terminologie juridique...'
          : 'Analyse des faits et de la Conformément à la Législation du Travail en Vigueur...',
        drafting: isTranslation
          ? 'Adaptation juridique en français professionnel...'
          : 'Rédaction du document juridique officiel...',
        finalizing: 'Finalisation de la mise en forme A4...',
        done: 'Document prêt',
      };
    }
    if (language === 'es') {
      return {
        analyzing: isTranslation
          ? 'Analizando estructura y terminología jurídica...'
          : 'Analizando hechos y Conforme a la Legislación Laboral Vigente...',
        drafting: isTranslation
          ? 'Adaptando documento al español jurídico...'
          : 'Redactando documento jurídico oficial...',
        finalizing: 'Finalizando formato oficial A4...',
        done: 'Documento listo',
      };
    }
    if (language === 'pt-ao') {
      return {
        analyzing: isTranslation
          ? 'A analisar terminologia e estrutura jurídica...'
          : 'A analisar factos e enquadramento conforme Legislação Laboral Vigente...',
        drafting: isTranslation
          ? 'A adaptar redacção jurídica ao idioma seleccionado...'
          : 'A redigir documento jurídico oficial (norma Pré-AO90)...',
        finalizing: 'A finalizar formatação oficial A4...',
        done: 'Documento concluído',
      };
    }
    return {
      analyzing: isTranslation
        ? 'A analisar terminologia e estrutura jurídica...'
        : 'A analisar factos e enquadramento conforme Legislação Laboral Vigente...',
      drafting: isTranslation
        ? 'A adaptar redação jurídica ao idioma selecionado...'
        : 'A redigir documento jurídico oficial...',
      finalizing: 'A finalizar formatação oficial A4...',
      done: 'Documento concluído',
    };
  }

  async function streamGeminiDocument(
    req: express.Request,
    res: express.Response,
    opts: {
      systemInstruction: string;
      prompt: string;
      expectedChars: number;
      language: string;
      isTranslation?: boolean;
      emptyErrorMessage: string;
    }
  ): Promise<void> {
    const wantsSse = (req.headers.accept || '').includes('text/event-stream');
    const stages = getDocumentStageLabels(opts.language, opts.isTranslation);
    let clientClosed = false;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    const sendSse = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    if (wantsSse) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
        }
      });
    }

    let currentPercent = 8;
    let receivedFirstToken = false;

    if (wantsSse) {
      sendSse({ type: 'progress', percent: currentPercent, stage: stages.analyzing });
      heartbeatTimer = setInterval(() => {
        if (clientClosed || res.writableEnded) return;
        if (!receivedFirstToken && currentPercent < 24) {
          currentPercent = Math.min(24, currentPercent + 3);
          sendSse({ type: 'progress', percent: currentPercent, stage: stages.analyzing });
        } else {
          res.write(': keepalive\n\n');
        }
      }, 2500);
    }

    const ai = getAiClient();
    const expected = Math.max(800, opts.expectedChars);

    const runAttempt = async (modelName: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'): Promise<string> => {
      let accumulated = '';
      const emitChunk = (chunkText: string) => {
        if (!chunkText) return;
        receivedFirstToken = true;
        accumulated += chunkText;
        if (wantsSse) {
          const ratio = 1 - Math.exp(-accumulated.length / (expected * 0.55));
          const computed = Math.min(96, Math.max(currentPercent, Math.round(22 + ratio * 74)));
          currentPercent = computed;
          const stage = computed >= 84 ? stages.finalizing : stages.drafting;
          sendSse({ type: 'delta', text: chunkText, percent: computed, stage });
        }
      };

      const attemptAbort = new AbortController();
      const attemptTimeout = setTimeout(() => attemptAbort.abort(), 90_000);
      try {
        const stream = await ai.models.generateContentStream({
          model: modelName,
          contents: opts.prompt,
          config: {
            systemInstruction: opts.systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            abortSignal: attemptAbort.signal,
          },
        });
        for await (const chunk of stream) {
          if (clientClosed) break;
          if (typeof chunk.text === 'string' && chunk.text) {
            emitChunk(chunk.text);
          }
        }
      } finally {
        clearTimeout(attemptTimeout);
      }

      return accumulated.trim();
    };

    try {
      let content = '';
      let lastErr: unknown = null;
      const modelCandidates: Array<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'> =
        Date.now() < hydrogenQuotaBlockedUntil
          ? ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']
          : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite'];

      for (let attempt = 0; attempt < modelCandidates.length; attempt++) {
        if (clientClosed) return;
        const modelName = modelCandidates[attempt];
        try {
          content = await runAttempt(modelName);
          if (content) break;
          lastErr = new Error(opts.emptyErrorMessage);
        } catch (err) {
          lastErr = err;
          if (modelName === 'gemini-4-hydrogen' && isQuotaOrRateLimitError(err)) {
            // Pause gemini-4-hydrogen for 10 min and seamlessly continue with gemini-3.5-flash-lite
            hydrogenQuotaBlockedUntil = Date.now() + 10 * 60 * 1000;
            if (wantsSse && !receivedFirstToken) {
              currentPercent = Math.max(currentPercent, 14);
              sendSse({ type: 'progress', percent: currentPercent, stage: stages.analyzing });
            }
            continue;
          }
          if (receivedFirstToken || isQuotaOrRateLimitError(err)) {
            break;
          }
          if (attempt < modelCandidates.length - 1) {
            if (wantsSse) {
              currentPercent = Math.max(currentPercent, 16);
              sendSse({ type: 'progress', percent: currentPercent, stage: stages.analyzing });
            }
            await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
          }
        }
      }

      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      if (clientClosed || res.writableEnded) return;

      if (!content) {
        const msg = lastErr ? formatAiErrorMessage(lastErr) : opts.emptyErrorMessage;
        if (wantsSse) {
          sendSse({ type: 'error', error: msg });
          res.end();
        } else {
          res.status(isQuotaOrRateLimitError(lastErr) ? 429 : 502).json({ error: msg });
        }
        return;
      }

      if (wantsSse) {
        sendSse({ type: 'done', content, percent: 100, stage: stages.done });
        res.end();
      } else {
        res.json({ content });
      }
    } catch (err: unknown) {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      const msg = formatAiErrorMessage(err);
      if (wantsSse) {
        if (!res.writableEnded) {
          sendSse({ type: 'error', error: msg });
          res.end();
        }
      } else if (!res.headersSent) {
        res.status(isQuotaOrRateLimitError(err) ? 429 : 500).json({ error: msg });
      }
    }
  }

  app.post('/api/ai/generate-warning', async (req, res) => {
    try {
      const company = req.body?.company ?? {};
      const employee = req.body?.employee ?? {};
      const templateType = cleanText(req.body?.templateType, 120);
      const severity = cleanText(req.body?.severity, 40);
      const infractionDate = cleanText(req.body?.infractionDate, 30);
      const infractionSummary = cleanText(req.body?.infractionSummary, 6000);
      const legalBasis = cleanText(req.body?.legalBasis, 1500);
      const code = cleanText(req.body?.code, 60);
      const language = cleanText(req.body?.language, 10) || 'pt-ao';
      const issuerName = cleanText(req.body?.issuerName, 120);
      const legislationContext = cleanText(req.body?.legislationContext, 14_000);

      if (!infractionSummary) {
        res.status(400).json({ error: 'Indique o resumo dos factos da infração.' });
        return;
      }

      const prompt = `Redige uma ADVERTÊNCIA ESCRITA (Admoestação Registada) formal e rigorosamente formatada com **negritos** e *itálicos* nos lugares certos, Conforme Legislação Laboral Vigente e a legislação complementar/interna carregada pela organização.
Empresa: ${cleanText(company.companyName, 160) || 'Entidade Empregadora'} (${cleanText(company.city, 100) || 'Luanda'})
Emissor / Responsável: ${issuerName || cleanText(company.legalRepresentative, 120) || 'Direção de Recursos Humanos'}
Trabalhador: ${cleanText(employee.fullName, 160)} | Nº Mec.: ${cleanText(employee.mecNumber, 40)} | Função: ${cleanText(employee.role, 120)} | Dept.: ${cleanText(employee.department, 100)} | Admissão: ${cleanText(employee.admissionDate, 20) || 'N/D'}
Ref.: ${code || 'ADV'} | Tipologia: ${templateType} | Gravidade: ${severity} | Data da Ocorrência: ${infractionDate || 'N/D'}
Enquadramento indicado: ${legalBasis || 'Legislação Laboral Vigente'}
Factos:
${infractionSummary}
${legislationContext ? `\nLEGISLAÇÃO CARREGADA E NORMAS INTERNAS A CONSULTAR OBRIGATORIAMENTE:\n${legislationContext}\n` : ''}
Inclui de forma elegante e estruturada:
1. Título principal em **negrito** e referência.
2. Bloco de identificação do destinatário com rótulos em **negrito**.
3. Assunto destacado em **negrito**.
4. Secções numeradas (**1. EXPOSIÇÃO DOS FACTOS**, **2. ENQUADRAMENTO LEGAL E NORMAS APLICÁVEIS**, **3. MEDIDA DISCIPLINAR E ADVERTÊNCIA**, **4. DIREITO DE RESPOSTA / RECLAMAÇÃO**) usando **negrito** nos factos-chave/leis/datas e *itálico* em expressões jurídicas e advertências formais sobre reincidência.
   - Se os factos envolverem danos materiais/patrimoniais, desvio de valores/bens, falsificação documental, agressão, ameaça ou conduta prevista nos diplomas carregados (ex.: Regulamento Interno, Código Penal, Código Civil), inclui em **2. ENQUADRAMENTO LEGAL E NORMAS APLICÁVEIS** a ressalva fundamentada quanto a eventual **responsabilidade civil (indemnização ou restituição de prejuízos)** e **eventual responsabilidade criminal** autónoma perante as autoridades competentes.
5. Fecho formal com local e data.`;

      await streamGeminiDocument(req, res, {
        systemInstruction: buildSystemPrompt(language),
        prompt,
        expectedChars: 2400,
        language,
        emptyErrorMessage: 'Sem conteúdo gerado pela IA para a advertência escrita.',
      });
    } catch (err: unknown) {
      const msg = formatAiErrorMessage(err);
      console.error('[/api/ai/generate-warning]', msg);
      if (!res.headersSent) res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/generate-pd-document', async (req, res) => {
    try {
      const phase = cleanText(req.body?.phase, 40);
      const company = req.body?.company ?? {};
      const employee = req.body?.employee ?? {};
      const proc = req.body?.process ?? {};
      const extraInput = cleanText(req.body?.extraInput, 15000);
      const language = cleanText(req.body?.language, 10) || 'pt-ao';
      const legislationContext = cleanText(req.body?.legislationContext, 14_000);

      const phaseMap: Record<string, string> = {
        abertura:
          'Redige o DESPACHO DE ABERTURA DE PROCESSO DISCIPLINAR E NOMEAÇÃO DE INSTRUTOR emitido pelo Representante Legal da Entidade Empregadora (quem abre o processo e nomeia o instrutor — não o instrutor) Conforme Legislação Laboral Vigente, com **negritos** nos títulos, nomes, datas, prazos legais (22 dias úteis) e decisão de nomeação do instrutor, e *itálicos* em fórmulas jurídicas e ressalvas sobre suspensão preventiva. Não incluas linhas de assinatura no texto, pois o documento reserva espaço em branco próprio para a assinatura do Representante Legal.',
        convocatoria:
          'Redige a CONVOCATÓRIA PARA ENTREVISTA DISCIPLINAR COM DESCRIÇÃO CIRCUNSTANCIADA DOS FACTOS (NOTA DE CULPA) Conforme Legislação Laboral Vigente, destacando em **negrito** data, hora, local da entrevista, factos numerados e artigos legais, e em *itálico* os direitos de defesa e acompanhamento do trabalhador.',
        entrevista:
          'Elabora o GUIÃO ESTRUTURADO DE ENTREVISTA DISCIPLINAR Conforme Legislação Laboral Vigente, com secções e perguntas numeradas em **negrito** e notas procedimentais do instrutor em *itálico*.',
        acta:
          'Redige a ACTA DE ENTREVISTA DISCIPLINAR Conforme Legislação Laboral Vigente, com cabeçalho de presença/acompanhante em **negrito**, síntese fiel das declarações do arguido e do instrutor, e termos formais de encerramento e leitura em *itálico*.',
        relatorio:
          'Redige o RELATÓRIO FINAL DO INSTRUTOR DO PROCESSO DISCIPLINAR Conforme Legislação Laboral Vigente: **1. ENQUADRAMENTO E AUDITORIA DE PRAZOS**, **2. FACTOS PROVADOS E NÃO PROVADOS**, **3. ANÁLISE DA DEFESA**, **4. QUALIFICAÇÃO JURÍDICA**, **5. PROPORCIONALIDADE**, e **6. PROPOSTA FUNDAMENTADA DE MEDIDA DISCIPLINAR**, com **negritos** e *itálicos* bem posicionados.',
        decisao:
          'Redige a COMUNICAÇÃO DA DECISÃO FINAL DO PROCESSO DISCIPLINAR Conforme Legislação Laboral Vigente, destacando em **negrito** a medida disciplinar deliberada, data de efeitos e fundamentos principais, e em *itálico* a menção legal ao direito de reclamação e impugnação.',
      };

      const guide = phaseMap[phase];
      if (!guide) {
        res.status(400).json({ error: 'Fase disciplinar inválida.' });
        return;
      }

      const expectedCharsMap: Record<string, number> = {
        abertura: 2200,
        convocatoria: 2800,
        entrevista: 2600,
        acta: 2600,
        relatorio: 3400,
        decisao: 2600,
      };
      const prompt = `${guide}

ENTIDADE EMPREGADORA:
Empresa: ${cleanText(company.companyName, 160) || 'Entidade Empregadora'} | NIF: ${cleanText(company.nif, 40) || 'N/D'} | Cidade: ${cleanText(company.city, 100) || 'Luanda'}
Representante: ${cleanText(company.legalRepresentative, 120) || 'Administração'} (${cleanText(company.legalRepresentativeRole, 120) || 'Direção'})

TRABALHADOR ARGUIDO:
Nome: ${cleanText(employee.fullName, 160) || cleanText(proc.employeeName, 160)} | Nº Mec.: ${cleanText(employee.mecNumber, 40) || cleanText(proc.employeeMec, 40)}
Função: ${cleanText(employee.role, 120) || cleanText(proc.employeeRole, 120)} | Dept.: ${cleanText(employee.department, 100) || cleanText(proc.employeeDepartment, 100)}
Admissão: ${cleanText(employee.admissionDate, 20) || 'N/D'} | Contrato: ${cleanText(employee.contractType, 60) || 'N/D'}

ELEMENTOS DO PROCESSO:
Código: ${cleanText(proc.code, 40)} | Instrutor Designado: ${cleanText(proc.instructorName, 120)} (${cleanText(proc.instructorEmail, 120) || 'N/D'})
Categoria da Infração: ${cleanText(proc.infractionCategory, 120)}
Data da Infração: ${cleanText(proc.infractionDate, 20)} | Data de Conhecimento: ${cleanText(proc.knowledgeDate, 20)}
Suspensão Preventiva: ${proc.preventiveSuspension ? 'Sim' : 'Não'}
Data Convocatória: ${cleanText(proc.convocationDate, 20) || 'N/D'}
Entrevista: ${cleanText(proc.interviewDate, 20) || '[a definir]'} às ${cleanText(proc.interviewTime, 20) || '[a definir]'} em ${cleanText(proc.interviewLocation, 160) || 'Instalações da Empresa'}
Presença do Trabalhador: ${proc.workerPresent ? 'Presente' : 'Ausente'} | Acompanhante: ${cleanText(proc.workerAccompaniedBy, 160) || 'Nenhum'}
Medida Disciplinar: ${cleanText(proc.finalMeasure, 120) || 'Em apreciação'} | Data Decisão: ${cleanText(proc.decisionDate, 20) || 'N/D'}

RELATO DOS FACTOS:
${cleanText(proc.factsInput, 12000) || 'Não fornecido.'}

NOTAS / DECLARAÇÕES DA ENTREVISTA:
${cleanText(proc.interviewNotes, 12000) || 'Não fornecidas.'}
${extraInput ? `\nINSTRUÇÕES / TRANSCRIÇÃO ADICIONAL:\n${extraInput}` : ''}
${legislationContext ? `\nLEGISLAÇÃO CARREGADA E NORMAS INTERNAS A CONSULTAR PRIORITARIAMENTE:\n${legislationContext}` : ''}

DIRECTRIZ DE ENQUADRAMENTO INTEGRADO:
- Cruza os factos com a Legislação Laboral Vigente e com todos os excertos pertinentes da legislação carregada acima (Regulamento Interno, Código Penal, Código Civil ou outros diplomas).
- Quando os factos indiciem possível ilícito criminal (ex.: furto, roubo, burla, abuso de confiança, peculato, falsificação, corrupção, ofensa à integridade física, ameaça grave, dano qualificado) ou prejuízo patrimonial indemnizável, inclui fundamentação expressa de **Eventual Responsabilidade Civil (reparação/indemnização de danos e restituição)** e **Eventual Responsabilidade Criminal (autónoma da instância disciplinar, com possibilidade de participação às autoridades competentes)**.` ;

      await streamGeminiDocument(req, res, {
        systemInstruction: buildSystemPrompt(language),
        prompt,
        expectedChars: expectedCharsMap[phase] || 2600,
        language,
        emptyErrorMessage: 'Sem conteúdo gerado para esta fase do processo disciplinar.',
      });
    } catch (err: unknown) {
      const msg = formatAiErrorMessage(err);
      console.error('[/api/ai/generate-pd-document]', msg);
      if (!res.headersSent) res.status(500).json({ error: msg });
    }
  });

  // Generate official HR Document (Comunicado, Circular, Declaração, Certificado, Contrato, Guia de Férias, etc.)
  app.post('/api/ai/generate-hr-document', async (req, res) => {
    try {
      const company = req.body?.company ?? {};
      const employee = req.body?.employee ?? {};
      const docType = cleanText(req.body?.docType, 60);
      const docTitle = cleanText(req.body?.docTitle, 180) || 'Documento Oficial de Recursos Humanos';
      const code = cleanText(req.body?.code, 60);
      const issueDate = cleanText(req.body?.issueDate, 30);
      const recipientName = cleanText(req.body?.recipientName, 160);
      const extraFields = (req.body?.extraFields ?? {}) as Record<string, unknown>;
      const customInstructions = cleanText(req.body?.customInstructions, 4000);
      const baseDraft = cleanText(req.body?.baseDraft, 12000);
      const language = cleanText(req.body?.language, 10) || 'pt-ao';
      const legislationContext = cleanText(req.body?.legislationContext, 4000);

      const extraSummary = Object.entries(extraFields)
        .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
        .map(([k, v]) => `- ${k}: ${cleanText(v, 1000)}`)
        .join('\n');

      const prompt = `Redige um documento oficial de Recursos Humanos em Angola do tipo "${docTitle}" (código de tipologia: ${docType || 'geral'}), em formato formal e juridicamente rigoroso conforme a Legislação Laboral Vigente (nunca cites números de leis revogadas; usa "Legislação Laboral Vigente").

ARQUITECTURA TEXTUAL INSTITUCIONAL OBRIGATÓRIA (organiza o texto em parágrafos autónomos, claros e bem respirados, seguindo rigorosamente a tradição documental angolana):
1. **Título Oficial Centrado:** Inicia com o título oficial centrado usando exactamente \`[center]**TÍTULO OFICIAL N.º ${code || 'DOC'}**[/center]\` (sem linhas redundantes de cabeçalho da empresa, pois o papel timbrado já é renderizado automaticamente).
2. **Bloco de Destinatário / Assunto (quando aplicável à tipologia, ex.: Comunicado, Circular, Ofício, Memorando, Despacho, Parecer, Informação, Notificação):** Em linhas curtas e limpas logo abaixo do título.
3. **Parágrafo de Identificação da Entidade Empregadora (parágrafo próprio):** Identifica plenamente a empresa num parágrafo autónomo terminado por vírgula (ex.: *«A **Nome da Empresa**, pessoa colectiva de direito privado, contribuinte fiscal n.º **NIF**, com sede social em **Morada**,»*).
4. **Parágrafo do Acto Principal (parágrafo próprio):** Abre com o verbo operativo em negrito adequado à tipologia (ex.: **Declara**, **Certifica**, **Autoriza**, **Credencia e Autoriza**, **Comunica**, **Determina**, **Solicita**, **Notifica formalmente**, **Lavra**) seguido da identificação completa do trabalhador ou do objecto central.
5. **Parágrafo(s) de Enquadramento / Condições / Detalhes:** Desenvolve os dados profissionais, contratuais, remuneratórios, operacionais ou cláusulas em parágrafo(s) distinto(s) e bem estruturados.
6. **Parágrafo de Finalidade / Efeitos (quando aplicável):** Indica claramente para que efeitos o documento é emitido (ex.: *«A presente declaração é emitida a pedido do(a) interessado(a), para efeitos de ...»*).
7. **Parágrafo de Fecho Solene Clássico:** Encerra com fórmula institucional adequada em parágrafo autónomo (ex.: *«Por ser verdade e ter sido requerida pelo(a) interessado(a), manda-se passar a presente declaração que vai devidamente assinada e autenticada com o carimbo a óleo em uso nesta instituição.»*, *«Registe-se, notifique-se e cumpra-se.»*, *«Sem outro assunto de momento, apresentamos os nossos cordiais cumprimentos.»*, ou fecho contratual *«Lido, achado conforme e assinado em duplicado...»*).
8. **Linha Final de Local e Data:** Termina exclusivamente com \`${cleanText(company.city, 100) || 'Luanda'}, aos DD de Mês de AAAA.\` — **NUNCA** escrevas bloco de assinatura, linhas de assinatura nem o nome/cargo do signatário no final do texto (o rodapé oficial de assinaturas já é inserido automaticamente uma única vez). **NUNCA** incluas secções de "Referências Jurídicas e Doutrinais Contextuais Consultadas".

Usa Markdown limpo (**negritos** para títulos, verbos operativos, cláusulas e rótulos; *itálicos* para notas legais; listas estruturadas apenas quando apropriado). Não incluas blocos \`\`\`markdown nem comentários fora do documento. Mantém fidelidade absoluta aos dados fornecidos sem inventar datas, valores ou números.

DADOS DA EMPRESA:
Nome: ${cleanText(company.companyName, 160) || 'Entidade Empregadora'}
NIF: ${cleanText(company.nif, 40) || 'N/D'}
Morada: ${cleanText(company.address, 250) || 'N/D'} | Cidade: ${cleanText(company.city, 100) || 'Luanda'}
Representante Legal: ${cleanText(company.legalRepresentative, 120) || 'Direcção Geral'} (${cleanText(company.legalRepresentativeRole, 120) || 'Representante Legal'})

DADOS DO DOCUMENTO:
Referência: ${code || 'DOC'}
Título Oficial: ${docTitle}
Data de Emissão: ${issueDate || new Date().toISOString().slice(0, 10)}
Destinatário / Público-Alvo: ${recipientName || cleanText(employee.fullName, 160) || 'Todos os Colaboradores'}

DADOS DO TRABALHADOR (se aplicável):
Nome: ${cleanText(employee.fullName, 160) || 'N/A'}
Nº Mecanográfico: ${cleanText(employee.mecNumber, 40) || 'N/A'}
B.I.: ${cleanText(employee.biNumber, 50) || 'N/A'} | NIF: ${cleanText(employee.nif, 50) || 'N/A'} | INSS: ${cleanText(employee.inssNumber, 50) || 'N/A'}
Função: ${cleanText(employee.role, 120) || 'N/A'} | Categoria: ${cleanText(employee.category, 100) || 'N/A'} | Departamento: ${cleanText(employee.department, 100) || 'N/A'}
Admissão: ${cleanText(employee.admissionDate, 30) || 'N/A'} | Contrato: ${cleanText(employee.contractType, 80) || 'N/A'}
Salário Base Mensal: ${employee.baseSalary ? `${Number(employee.baseSalary).toLocaleString('pt-PT')} Kz` : 'N/A'}
Local de Trabalho: ${cleanText(employee.workLocation, 120) || cleanText(company.city, 100) || 'Luanda'}

DADOS ESPECÍFICOS DO MODELO:
${extraSummary || 'Nenhum campo específico adicional.'}
${
  docType === 'declaracao_trabalho'
    ? `\nREGRA ESPECIAL PARA DECLARAÇÃO DE SERVIÇO (docType="declaracao_trabalho"): Preserva rigorosamente a estrutura oficial do modelo base: título [center]**__DECLARAÇÃO DE SERVIÇO__**[/center], parágrafo da empresa (A EMPRESA, com sede ..., sob o NIF ..., Província de ...), parágrafo único declarando BI, função, competência profissional, assiduidade, pontualidade e honestidade, horário de segunda-feira à sexta-feira com descanso nos finais de semana e feriados e salário base mensal em valor numérico e por extenso, parágrafo de fecho «Por ser verdade e ter sido solicitada, passamos a presente declaração que vai assinada e autenticada com o carimbo em uso nesta empresa.», [left]**DIRECÇÃO DE RECURSOS HUMANOS,**[/left] e [left]Cidade, aos data[/left]. NÃO escrevas «A DIRECÇÃO» nem linha de assinatura pois o papel timbrado já os insere automaticamente.`
    : ''
}
${customInstructions ? `\nINSTRUÇÕES ADICIONAIS DO UTILIZADOR:\n${customInstructions}` : ''}
${baseDraft ? `\nESTRUTURA BASE DE REFERÊNCIA (preserva a arquitectura por parágrafos autónomos e enriquece a redacção mantendo rigorosamente todos os factos e dados):\n${baseDraft}` : ''}
${legislationContext ? `\n${legislationContext}` : ''}`;

      await streamGeminiDocument(req, res, {
        systemInstruction: buildSystemPrompt(language),
        prompt,
        expectedChars: 2400,
        language,
        emptyErrorMessage: 'Sem conteúdo gerado para este documento de Recursos Humanos.',
      });
    } catch (err: unknown) {
      const msg = formatAiErrorMessage(err);
      console.error('[/api/ai/generate-hr-document]', msg);
      if (!res.headersSent) res.status(500).json({ error: msg });
    }
  });

  // External AI provider document generation endpoint ("Outro -> IA Externa")
  app.post('/api/ai/generate-external-document', async (req, res) => {
    try {
      const targetEndpoint = cleanText(req.body?.targetEndpoint, 100);
      const payload = (req.body?.payload ?? {}) as Record<string, unknown>;
      const language = cleanText(req.body?.language, 10) || 'pt-ao';
      const externalProvider = cleanText(req.body?.externalProvider, 30) || 'openai';
      const externalModel = cleanText(req.body?.externalModel, 100);
      const externalBaseUrl = cleanText(req.body?.externalBaseUrl, 300);

      const company = (payload.company ?? {}) as Record<string, unknown>;
      const employee = (payload.employee ?? {}) as Record<string, unknown>;
      const proc = (payload.process ?? {}) as Record<string, unknown>;

      let docPrompt = '';
      if (targetEndpoint.includes('generate-warning')) {
        docPrompt = `Redige uma ADVERTÊNCIA ESCRITA formal em Markdown (**negritos** e *itálicos*) Conforme Legislação Laboral Vigente.
Empresa: ${cleanText(company.companyName, 160) || 'Entidade Empregadora'}
Trabalhador: ${cleanText(employee.fullName, 160)} | Nº Mec.: ${cleanText(employee.mecNumber, 40)} | Função: ${cleanText(employee.role, 120)}
Ref.: ${cleanText(payload.code, 60)} | Tipologia: ${cleanText(payload.templateType, 120)} | Gravidade: ${cleanText(payload.severity, 40)} | Data: ${cleanText(payload.infractionDate, 30)}
Enquadramento: ${cleanText(payload.legalBasis, 1000) || 'Legislação Laboral Vigente'}
Factos: ${cleanText(payload.infractionSummary, 5000)}`;
      } else if (targetEndpoint.includes('generate-hr-document')) {
        const isServiceDecl = cleanText(payload.docType, 60) === 'declaracao_trabalho';
        docPrompt = `Redige um documento oficial de Recursos Humanos do tipo "${cleanText(payload.docTitle, 180)}" em Markdown (**negritos** e *itálicos*) conforme a Legislação Laboral Vigente, estruturado em parágrafos institucionais autónomos: título oficial centrado com [center]**TÍTULO N.º ...**[/center], parágrafo de identificação plena da empresa (nome, pessoa colectiva, NIF e sede), parágrafo do acto principal iniciado por verbo operativo em negrito (**Declara**, **Certifica**, **Autoriza**, **Comunica**, **Determina**, etc.), parágrafo(s) de enquadramento/detalhes e finalidade, parágrafo de fecho solene clássico (ex.: «Por ser verdade e ter sido requerida...») e linha final de local e data. Nunca repitas bloco ou nome/cargo do signatário no final nem incluas secção de referências bibliográficas.${
          isServiceDecl
            ? ' Para Declaração de Serviço, preserva fielmente a Estrutura Base ([center]**__DECLARAÇÃO DE SERVIÇO__**[/center], sede/NIF/Província, BI/função/competência/horário/salário numérico e por extenso, fecho padrão, [left]**DIRECÇÃO DE RECURSOS HUMANOS,**[/left] e [left]Cidade, aos data[/left]) sem acrescentar A DIRECÇÃO.'
            : ''
        }
Empresa: ${cleanText(company.companyName, 160) || 'Entidade Empregadora'} | NIF: ${cleanText(company.nif, 40) || 'N/D'} | Morada: ${cleanText(company.address, 250) || 'N/D'} | Cidade: ${cleanText(company.city, 100) || 'Luanda'}
Ref.: ${cleanText(payload.code, 60)} | Data: ${cleanText(payload.issueDate, 30)} | Destinatário: ${cleanText(payload.recipientName, 160) || cleanText(employee.fullName, 160)}
Trabalhador: ${cleanText(employee.fullName, 160)} | MEC: ${cleanText(employee.mecNumber, 40)} | Função: ${cleanText(employee.role, 120)} | Departamento: ${cleanText(employee.department, 100)}
Instruções adicionais: ${cleanText(payload.customInstructions, 3000)}
Estrutura base: ${cleanText(payload.baseDraft, 8000)}`;
      } else {
        docPrompt = `Redige o documento da fase "${cleanText(payload.phase, 40)}" de Processo Disciplinar em Markdown (**negritos** e *itálicos*) Conforme Legislação Laboral Vigente.
Empresa: ${cleanText(company.companyName, 160) || 'Entidade Empregadora'}
Trabalhador Arguido: ${cleanText(employee.fullName, 160) || cleanText(proc.employeeName, 160)} | Nº Mec.: ${cleanText(employee.mecNumber, 40) || cleanText(proc.employeeMec, 40)}
Processo: ${cleanText(proc.code, 40)} | Instrutor: ${cleanText(proc.instructorName, 120)} | Categoria: ${cleanText(proc.infractionCategory, 120)}
Factos: ${cleanText(proc.factsInput, 8000)}
Notas adicionais: ${cleanText(payload.extraInput, 4000)}`;
      }

      const systemPrompt = buildSystemPrompt(language);

      if (externalProvider === 'anthropic') {
        const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
        if (!apiKey) {
          res.status(400).json({
            error:
              'Provedor Anthropic (Claude) não configurado no servidor (ANTHROPIC_API_KEY em falta). Escolha "Lexxina Offline", "Gemini online" ou "Modelo Estruturado (Manual)".',
          });
          return;
        }
        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: externalModel || 'claude-3-5-sonnet-latest',
            max_tokens: 3072,
            system: systemPrompt,
            messages: [{ role: 'user', content: docPrompt }],
          }),
          signal: AbortSignal.timeout(45_000),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          content?: Array<{ type?: string; text?: string }>;
          error?: { message?: string };
        };
        if (!resp.ok) {
          res.status(502).json({
            error: data.error?.message || `Erro do provedor externo Anthropic (${resp.status}).`,
          });
          return;
        }
        const content = (data.content || [])
          .filter((b) => b.type === 'text' && b.text)
          .map((b) => b.text)
          .join('\n')
          .trim();
        res.json({ content });
        return;
      }

      const endpoints: Record<string, { url: string; keyEnv: string; defaultModel: string }> = {
        openai: {
          url: 'https://api.openai.com/v1/chat/completions',
          keyEnv: 'OPENAI_API_KEY',
          defaultModel: 'gpt-4o-mini',
        },
        deepseek: {
          url: 'https://api.deepseek.com/v1/chat/completions',
          keyEnv: 'DEEPSEEK_API_KEY',
          defaultModel: 'deepseek-chat',
        },
        mistral: {
          url: 'https://api.mistral.ai/v1/chat/completions',
          keyEnv: 'MISTRAL_API_KEY',
          defaultModel: 'mistral-large-latest',
        },
        groq: {
          url: 'https://api.groq.com/openai/v1/chat/completions',
          keyEnv: 'GROQ_API_KEY',
          defaultModel: 'llama-3.3-70b-versatile',
        },
        xai: {
          url: 'https://api.x.ai/v1/chat/completions',
          keyEnv: 'XAI_API_KEY',
          defaultModel: 'grok-2-latest',
        },
        openrouter: {
          url: 'https://openrouter.ai/api/v1/chat/completions',
          keyEnv: 'OPENROUTER_API_KEY',
          defaultModel: 'openai/gpt-4o-mini',
        },
        perplexity: {
          url: 'https://api.perplexity.ai/chat/completions',
          keyEnv: 'PERPLEXITY_API_KEY',
          defaultModel: 'sonar-pro',
        },
        custom: {
          url: (() => {
            const candidate = externalBaseUrl || process.env.CUSTOM_AI_BASE_URL?.trim() || '';
            if (!candidate) return '';
            try {
              const parsed = new URL(candidate);
              const host = parsed.hostname.toLowerCase();
              const isPrivate =
                host === 'localhost' ||
                host.endsWith('.local') ||
                host.startsWith('127.') ||
                host.startsWith('10.') ||
                host.startsWith('192.168.') ||
                host === '169.254.169.254' ||
                host === '::1';
              if (parsed.protocol !== 'https:' || isPrivate) return '';
              return `${candidate.replace(/\/$/, '')}/chat/completions`;
            } catch {
              return '';
            }
          })(),
          keyEnv: 'CUSTOM_AI_API_KEY',
          defaultModel: 'llama-3.3-70b-versatile',
        },
      };

      const target = endpoints[externalProvider] || endpoints.openai;
      const apiKey = process.env[target.keyEnv]?.trim();
      if (!target.url || !apiKey) {
        res.status(400).json({
          error: `Provedor externo (${externalProvider}) não configurado (${target.keyEnv} em falta). Escolha "Lexxina Offline", "Gemini online" ou "Modelo Estruturado (Manual)".`,
        });
        return;
      }

      const resp = await fetch(target.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: externalModel || target.defaultModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: docPrompt },
          ],
        }),
        signal: AbortSignal.timeout(45_000),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };
      if (!resp.ok) {
        res.status(502).json({
          error: data.error?.message || `Erro do provedor externo (${resp.status}).`,
        });
        return;
      }
      const content = (data.choices?.[0]?.message?.content || '').trim();
      res.json({ content });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar documento com provedor externo.';
      if (!res.headersSent) res.status(500).json({ error: msg });
    }
  });

  // Legal/corporate contextual translation endpoint (never literal word-for-word transliteration)
  app.post('/api/ai/translate-document', async (req, res) => {
    try {
      const content = cleanText(req.body?.content, 25000);
      const targetLanguage = cleanText(req.body?.targetLanguage, 10) || 'pt-ao';
      const documentType = cleanText(req.body?.documentType, 120) || 'Documento Disciplinar Laboral';

      if (!content) {
        res.status(400).json({ error: 'Sem texto para traduzir.' });
        return;
      }

      const prompt = `Faz uma tradução e adaptação jurídica rigorosa do seguinte documento (${documentType}) para o idioma alvo indicado nas instruções do sistema.
REGRAS ESTRITAS:
- NÃO faças tradução literal ou transliterada; utiliza a terminologia legislativa, processual e corporativa autêntica do idioma alvo (mantendo a exatidão jurídica da Legislação Laboral Vigente de Angola).
- Preserva integralmente datas, nomes próprios, números mecanográficos, códigos de processo e valores.
- Mantém e aprimora a formatação com **negritos** (títulos, secções, nomes, artigos, sanções) e *itálicos* (termos jurídicos e advertências formais).

DOCUMENTO ORIGINAL:
${content}`;

      await streamGeminiDocument(req, res, {
        systemInstruction: buildSystemPrompt(targetLanguage),
        prompt,
        expectedChars: Math.max(1200, content.length),
        language: targetLanguage,
        isTranslation: true,
        emptyErrorMessage: 'Não foi possível traduzir o documento.',
      });
    } catch (err: unknown) {
      const msg = formatAiErrorMessage(err);
      console.error('[/api/ai/translate-document]', msg);
      if (!res.headersSent) res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/generate-report', async (req, res) => {
    try {
      const company = req.body?.company ?? {};
      const periodLabel = cleanText(req.body?.periodLabel, 120) || 'Período Atual';
      const stats = req.body?.stats ?? {};
      const language = cleanText(req.body?.language, 10) || 'pt-ao';

      const prompt = `Elabora um RELATÓRIO EXECUTIVO DE COMPLIANCE E GESTÃO DISCIPLINAR (Conforme Legislação Laboral Vigente) para a empresa ${cleanText(company.companyName, 160) || 'Organização'} referente ao período: ${periodLabel}.

DADOS CONSOLIDADOS:
${JSON.stringify(stats, null, 2)}

Estrutura em 4 secções numeradas em **negrito** (com indicadores-chave em **negrito** e observações jurídicas em *itálico*):
**1. SUMÁRIO EXECUTIVO E CONFORMIDADE COM A LEGISLAÇÃO LABORAL VIGENTE**
**2. DISTRIBUIÇÃO POR DEPARTAMENTO E TIPOLOGIA**
**3. CONTROLO DE PRAZOS LEGAIS E RISCOS DE PASSIVO LABORAL**
**4. RECOMENDAÇÕES PRÁTICAS PARA DIREÇÃO E RH**`;

      await streamGeminiDocument(req, res, {
        systemInstruction: buildSystemPrompt(language),
        prompt,
        expectedChars: 3200,
        language,
        emptyErrorMessage: 'Não foi possível gerar o relatório executivo.',
      });
    } catch (err: unknown) {
      const msg = formatAiErrorMessage(err);
      console.error('[/api/ai/generate-report]', msg);
      if (!res.headersSent) res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // OpenAI / ChatGPT OAuth 2.0 + PKCE (S256) Login for Lexxina Online Engines
  // =========================================================================
  app.get('/api/auth/chatgpt/status', (req, res) => {
    const cfg = getChatGptOAuthConfig();
    const sessionId = parseCookieValue(req.headers.cookie, CHATGPT_SESSION_COOKIE);
    const session = getChatGptSession(sessionId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: cfg.configured,
      connected: Boolean(session),
      email: session?.email || null,
      name: session?.name || null,
      expiresAt: session?.expiresAt || null,
      callbackUrl: getChatGptRedirectUri('/auth/callback'),
    });
  });

  app.get('/api/auth/chatgpt/url', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getChatGptOAuthConfig();
    if (!cfg.configured) {
      res.status(503).json({
        error:
          'O login com ChatGPT ainda não está configurado no servidor (defina OPENAI_OAUTH_CLIENT_ID e OPENAI_OAUTH_CLIENT_SECRET).',
        callbackUrl: getChatGptRedirectUri('/auth/callback'),
      });
      return;
    }
    try {
      const { url, nonce } = createChatGptAuthUrl();
      res.setHeader(
        'Set-Cookie',
        buildOAuthCookieHeader(CHATGPT_STATE_COOKIE, nonce, {
          path: '/auth/callback',
          maxAgeSec: 600,
        })
      );
      res.json({ url });
    } catch (err: unknown) {
      console.error('[/api/auth/chatgpt/url]', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Não foi possível iniciar a autenticação com ChatGPT.' });
    }
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const clearStateCookie = buildOAuthCookieHeader(CHATGPT_STATE_COOKIE, '', {
      path: '/auth/callback',
      maxAgeSec: 0,
    });

    const oauthErr = cleanText(req.query?.error, 120);
    if (oauthErr) {
      const desc = cleanText(req.query?.error_description, 220) || oauthErr;
      res.setHeader('Set-Cookie', clearStateCookie);
      res.status(400).send(renderChatGptCallbackHtml(false, desc));
      return;
    }

    const code = cleanText(req.query?.code, 1024);
    const state = cleanText(req.query?.state, 256);
    const cookieNonce = parseCookieValue(req.headers.cookie, CHATGPT_STATE_COOKIE);
    const consumed = consumeChatGptState(state, cookieNonce);

    if (!code || !consumed.valid) {
      res.setHeader('Set-Cookie', clearStateCookie);
      res
        .status(400)
        .send(
          renderChatGptCallbackHtml(
            false,
            'Sessão de autorização expirada ou inválida. Por favor, inicie novamente o login com ChatGPT.'
          )
        );
      return;
    }

    try {
      const tokenResult = await exchangeChatGptCode(code, consumed.codeVerifier);
      const sessionId = createChatGptSession(tokenResult);
      res.setHeader('Set-Cookie', [
        clearStateCookie,
        buildOAuthCookieHeader(CHATGPT_SESSION_COOKIE, sessionId, {
          path: '/',
          maxAgeSec: Math.min(tokenResult.expiresInSec, 7 * 24 * 3600),
        }),
      ]);
      res.status(200).send(renderChatGptCallbackHtml(true));
    } catch (err: unknown) {
      const detail =
        err instanceof Error ? err.message : 'Erro ao concluir a autenticação com ChatGPT.';
      console.error('[/auth/callback]', detail);
      res.setHeader('Set-Cookie', clearStateCookie);
      res.status(500).send(renderChatGptCallbackHtml(false, detail));
    }
  });

  app.post('/api/auth/chatgpt/logout', (req, res) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!isAllowedOAuthOrigin(originHeader)) {
      res.status(403).json({ error: 'Origem não autorizada.' });
      return;
    }
    const sessionId = parseCookieValue(req.headers.cookie, CHATGPT_SESSION_COOKIE);
    deleteChatGptSession(sessionId);
    res.setHeader(
      'Set-Cookie',
      buildOAuthCookieHeader(CHATGPT_SESSION_COOKIE, '', {
        path: '/',
        maxAgeSec: 0,
      })
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ connected: false });
  });

  // Safe boolean-only availability check for server-configured AI secrets
  app.get('/api/ai/providers-status', (req, res) => {
    const cfg = getChatGptOAuthConfig();
    const activeChatGptSession = getChatGptSession(
      parseCookieValue(req.headers.cookie, CHATGPT_SESSION_COOKIE)
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      openai: Boolean(process.env.OPENAI_API_KEY?.trim() || activeChatGptSession),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      deepseek: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
      mistral: Boolean(process.env.MISTRAL_API_KEY?.trim()),
      groq: Boolean(process.env.GROQ_API_KEY?.trim()),
      xai: Boolean(process.env.XAI_API_KEY?.trim()),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      perplexity: Boolean(process.env.PERPLEXITY_API_KEY?.trim()),
      custom: Boolean(process.env.CUSTOM_AI_API_KEY?.trim()),
      chatgptOAuthConfigured: cfg.configured,
      chatgptOAuthConnected: Boolean(activeChatGptSession),
    });
  });

  async function fetchPublicWebSnippets(
    queryText: string,
    language: string
  ): Promise<Array<{ title: string; snippet: string; uri: string }>> {
    if (!queryText) return [];
    const wikiLang =
      language === 'pt-ao' ? 'pt' : ['pt', 'en', 'fr', 'es'].includes(language) ? language : 'pt';
    const cleanQuery = queryText.slice(0, 180);
    const searchUrl = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      cleanQuery
    )}&srlimit=3&format=json&utf8=1`;

    try {
      const wikiResp = await fetch(searchUrl, {
        headers: { 'User-Agent': 'Lexylabora/1.0 (Legal Compliance Assistant)' },
        signal: AbortSignal.timeout(1800),
      });
      if (!wikiResp.ok) return [];
      const data = (await wikiResp.json()) as {
        query?: { search?: Array<{ title?: string; snippet?: string; pageid?: number }> };
      };
      return (data.query?.search ?? []).slice(0, 3).map((item) => ({
        title: String(item.title || 'Referência Web'),
        snippet: String(item.snippet || '')
          .replace(/<[^>]+>/g, '')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .trim(),
        uri: `https://${wikiLang}.wikipedia.org/?curid=${item.pageid ?? ''}`,
      }));
    } catch {
      return [];
    }
  }

  function isQuotaOrRateLimitError(err: unknown): boolean {
    const raw = err instanceof Error ? err.message : String(err || '');
    return raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.toLowerCase().includes('quota');
  }

  function formatAiErrorMessage(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err || 'Erro ao comunicar com a IA.');
    if (isQuotaOrRateLimitError(err)) {
      return 'Limite temporário da quota gratuita da API Gemini atingido (erro 429). Aguarde cerca de 1 minuto ou associe uma chave Gemini com faturação ativa em Settings > Secrets para quota alargada.';
    }
    if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.toLowerCase().includes('high demand')) {
      return 'O serviço de IA está temporariamente com elevada procura. Por favor, tente novamente dentro de alguns segundos.';
    }
    try {
      const jsonStart = raw.indexOf('{');
      const candidate = jsonStart >= 0 ? raw.slice(jsonStart) : raw;
      const parsed = JSON.parse(candidate) as { error?: { message?: string } };
      if (parsed?.error?.message) return parsed.error.message;
    } catch {
      // not JSON
    }
    return raw;
  }

  // Lightweight public web legal lookup (no API key) for Lexina Native mode
  app.post('/api/ai/lexina-web-lookup', async (req, res) => {
    try {
      const queryText = cleanText(req.body?.query, 300);
      const language = cleanText(req.body?.language, 10) || 'pt-ao';
      const results = await fetchPublicWebSnippets(`${queryText} Angola lei trabalho`, language);
      res.json({ results });
    } catch {
      res.json({ results: [] });
    }
  });

  const LEXINA_BUSY_MESSAGE =
    'Encontro-me presentemente a desenvolver diligências processuais inadiáveis, razão pela qual a minha disponibilidade se encontra temporariamente condicionada. Queira consultar-me mais tarde por gentileza!';
  let paidGroundingBlockedUntil = 0;

  app.post('/api/ai/lexina-chat', async (req, res) => {
    try {
      const message = cleanText(req.body?.message, 6000);
      const language = cleanText(req.body?.language, 10) || 'pt-ao';
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const appContext = req.body?.appContext ?? null;
      const engineConfig = req.body?.engineConfig ?? {};

      const engineMode = cleanText(engineConfig?.mode, 30) || 'app_native';
      const geminiTier = engineConfig?.geminiTier === 'paid' ? 'paid' : 'free';
      const externalProvider = cleanText(engineConfig?.externalProvider, 30) || 'openai';
      const externalModel = cleanText(engineConfig?.externalModel, 100);
      const externalBaseUrl = cleanText(engineConfig?.externalBaseUrl, 300);
      const allowWebSearch = engineConfig?.allowWebSearch !== false;
      const responseStyle = cleanText(engineConfig?.responseStyle, 30) || 'human';

      if (!message) {
        res.status(400).json({ error: LEXINA_BUSY_MESSAGE });
        return;
      }

      if (engineMode === 'app_native') {
        res.status(400).json({
          error: 'O modo Offline (IA Local) é executado directamente no navegador.',
        });
        return;
      }

      const chatGptSession =
        engineMode === 'gemini' || engineMode === 'external'
          ? getChatGptSession(parseCookieValue(req.headers.cookie, CHATGPT_SESSION_COOKIE))
          : null;
      if ((engineMode === 'gemini' || engineMode === 'external') && !chatGptSession) {
        res.status(403).json({
          error:
            'Para usar a Lexxina Gemini ou outras IAs online, inicie sessão em «Fazer login com ChatGPT» nas Definições da Lexxina.',
        });
        return;
      }

      const langReplyRule: Record<string, string> = {
        'pt-ao':
          'Responde por padrão em Português natural, fluente e humano de Angola, RIGOROSAMENTE na norma anterior ao Acordo Ortográfico de 1990 (Pré-AO90 / fora do Acordo Ortográfico — usando acção, actual, activo, directo, direcção, efectivo, infracção, objectivo, protecção, redacção, respectivo, selecção, detectar, adoptar, etc.), ou acompanha o idioma em que o utilizador escrever.',
        pt: 'Responde por padrão em Português natural, fluente e humano (registo profissional de Angola, claro e próximo), ou acompanha o idioma em que o utilizador escrever.',
        en: 'Respond by default in natural, warm, human English (clear HR & legal advisory register), or match the language the user writes in.',
        fr: 'Réponds par défaut en français naturel, chaleureux et professionnel, ou dans la langue utilisée par l’utilisateur.',
        es: 'Responde por defecto en español natural, cercano y profesional, o en el idioma en que escriba el usuario.',
      };

      const styleGuideMap: Record<string, string> = {
        human:
          'Personalidade: conversas como uma colega sénior de Recursos Humanos e Direito do Trabalho experiente — calorosa, clara, direta, prática e natural.',
        legal:
          'Personalidade: adota um registo jurídico-laboral rigoroso e técnico, fundamentando sempre com artigos da Legislação Laboral Vigente e boas práticas processuais.',
        executive:
          'Personalidade: sê executiva, concisa e orientada à decisão, usando pontos objetivos e recomendações imediatas para direção e RH.',
      };

      const todayStr = new Date().toISOString().slice(0, 10);
      const contextJson = appContext ? JSON.stringify(appContext).slice(0, 28000) : '';

      const systemInstruction = [
        'Chamas-te Lexxina e és a assistente virtual inteligente e especialista sénior da plataforma Lexylabora.',
        styleGuideMap[responseStyle] || styleGuideMap.human,
        langReplyRule[language] || langReplyRule['pt-ao'],
        `Data atual do sistema: ${todayStr}.`,
        'PROTOCOLO COGNITIVO OBRIGATÓRIO (LEITURA, INTERPRETAÇÃO, DISTINÇÃO E RACIOCÍNIO LÓGICO):',
        '- **Leitura Rigorosa:** lê cuidadosamente cada detalhe da mensagem e do histórico (datas, prazos, valores, sujeitos, condições e excepções). Distingue factos confirmados de pressupostos ou dados em falta.',
        '- **Interpretação Contextual:** capta a intenção real do utilizador (mesmo em perguntas curtas, ambíguas ou coloquiais) e interpreta-a à luz da Lei Geral do Trabalho de Angola (LGT n.º 12/23) e dos dados reais do espaço de trabalho.',
        '- **Distinção e Comparação Precisa:** quando a pergunta envolver dois conceitos, situações ou opções (ex.: advertência vs. processo disciplinar, justa causa vs. causas objectivas, falta justificada vs. injustificada, suspensão preventiva vs. sanção, contrato determinado vs. indeterminado, cancelamento vs. anulação, caducidade vs. prescrição), apresenta uma distinção estruturada por critérios objectivos (natureza, requisitos, prazos e efeitos práticos) antes de concluir.',
        '- **Raciocínio Lógico Verificado:** constrói respostas com encadeamento lógico claro (Premissa Factual → Norma Aplicável → Análise / Cálculos verificados → Conclusão e Acção Recomendada). Verifica contas em Kwanzas e prazos (dias úteis vs. dias seguidos) passo a passo antes de responder.',
        'CAPACIDADES QUE POSSUIS:',
        appContext
          ? '1. ACESSO TOTAL À APP LEXYLABORA: tens acesso em tempo real ao retrato completo de todos os menus e dados do espaço de trabalho do utilizador fornecido abaixo.'
          : '1. O acesso aos dados privados da empresa foi desativado nas definições da Lexxina; responde apenas sobre legislação e guia geral das funcionalidades da app.',
        allowWebSearch
          ? '2. ACESSO À INTERNET EM TEMPO REAL: quando o utilizador perguntar sobre legislação laboral atualizada de Angola (Legislação Laboral Vigente, decretos presidenciais, salário mínimo, INSS, IRT, feriados, licenças, indemnizações ou leis de outro país), consulta informação atualizada e cita artigos/diplomas com precisão.'
          : '2. Pesquisa web em tempo real está desativada nas definições; responde com base no teu conhecimento jurídico e nos dados da app.',
        '3. NUNCA inventes trabalhadores, códigos de processo ou datas que não existam no contexto fornecido. Se faltar um dado crítico para um cálculo ou prazo, indica-o claramente.',
        '4. ATALHOS CLICÁVEIS NA APP (OPCIONAL): quando for útil levar o utilizador a um menu ou processo específico, inclui no FINAL até 2 marcadores exatos: [[NAV:inicio|Abrir Painel]], [[NAV:base_dados|Dados dos Trabalhadores]], [[NAV:portal_trabalhador|Portal do Trabalhador]], [[NAV:documentos|Emissão de Documentos]], [[NAV:advertencias|Advertências]], [[NAV:processos|Processos]], [[NAV:fecho_contas|Fecho de Contas]], [[NAV:atribuicoes|Atribuições & Follow-Up]], [[NAV:relatorios|Relatórios]], [[NAV:definicoes|Definições]], ou [[PD:<id_exato>|Abrir <codigo>]].',
        appContext
          ? '5. ENTRADA DE DADOS DIRECTA NA APP (ACÇÕES DE ESCRITA): tens permissão para preparar e dar entrada de dados nos menus Base de Dados, Advertências, Processos Disciplinares, Fecho de Contas e Atribuições & Follow-Up quando o utilizador pedir explicitamente por escrito para registar/criar/emitir/instaurar/lançar algo. Quando isso acontecer, redige uma resposta bem construída explicando os dados preparados e inclui NO FINAL uma ÚNICA tag JSON válida sem quebras de linha no formato exato [[LEXINA_WRITE:{...}]], usando um destes 5 tipos:\n' +
            '  - Base de Dados: {"kind":"create_employee","fullName":"...","mecNumber":"...","department":"...","role":"...","baseSalary":250000,"admissionDate":"YYYY-MM-DD","contractType":"Tempo Indeterminado","email":"","phone":"","biNumber":"","nif":""}\n' +
            '  - Advertência: {"kind":"create_warning","employeeName":"...","employeeMec":"...","templateType":"Faltas Injustificadas","severity":"Leve|Moderada|Grave","infractionDate":"YYYY-MM-DD","infractionSummary":"Texto jurídico bem elaborado descrevendo os factos..."}\n' +
            '  - Processo Disciplinar: {"kind":"create_process","employeeName":"...","employeeMec":"...","infractionCategory":"...","infractionDate":"YYYY-MM-DD","knowledgeDate":"YYYY-MM-DD","factsInput":"Descrição circunstanciada e bem construída dos factos...","instructorName":"...","preventiveSuspension":false}\n' +
            '  - Fecho de Contas: {"kind":"create_settlement","employeeName":"...","employeeMec":"...","baseSalary":250000,"cessationDate":"YYYY-MM-DD","cessationReason":"despedimento_disciplinar|causas_objectivas|sem_justa_causa|caducidade_termo|mutuo_acordo","indemnifyNoticePeriod":false}\n' +
            '  - Atribuição / Follow-Up: {"kind":"create_followup","processCode":"PD-...","employeeName":"...","entryType":"Atribuição|Acompanhamento|Diligência|Cobrança|Conclusão","title":"...","notes":"...","dueDate":"YYYY-MM-DD","priority":"Normal|Alta|Urgente"}'
          : '',
        'FORMATAÇÃO: usa Markdown limpo (**negrito**, *itálico*, listas curtas e claras).',
        '',
        'POLÍTICA E PROCESSO OFICIAL DE GAMIFICAÇÃO, ESTRELAS & MÉRITO (LEXYLABORA):',
        '- Escala Global: 0 a 100 pontos convertidos em 1,0★ a 5,0★ pela fórmula 1 + (pontuação / 100) × 4 (arredondado a 1 casa decimal), divididos em 2 pilares: Conduta Disciplinar (até 65 pts) + Interacção & Engajamento no Portal do Trabalhador (até 35 pts).',
        '- Pilar 1 — Conduta Disciplinar (base 65/65 com ficha limpa): Advertências válidas deduzem Leve (-6 pts), Moderada (-12 pts) e Grave (-22 pts). Processos Disciplinares em curso deduzem -16 pts (-22 pts se houver suspensão preventiva). Processos concluídos/arquivados com sanção deduzem: Admoestação Verbal (-12 pts), Admoestação Registada/Advertência Escrita (-20 pts), Redução Salarial ou Suspensão (-28 pts) e Despedimento (-42 pts). Rascunhos, advertências/processos cancelados ou anulados e processos arquivados sem sanção ou com absolvição NUNCA penalizam.',
        '- Pilar 2 — Interacção Positiva no Portal (até 35 pts): activação do Portal (/worker), reacções no Mural (+2 pts, máx. 6), comentários no Mural (+3 pts, máx. 9), confirmações de presença em Actividades (+4 pts, máx. 8), sugestões submetidas (+3 pts) e implementadas (+3 pts, máx. 8), documentos pessoais validados pelo RH (+2,5 pts, máx. 5) e leitura/confirmação atempada de documentos oficiais recebidos (+2 pts, máx. 5).',
        '- Regra de Tecto Disciplinar (Integridade): cliques no portal nunca mascaram infracções disciplinares. O tecto de interacção é 35/35 com ficha limpa; 24 com advertência leve; 20 com advertência moderada/processo sancionado leve/suspensão; 16 com advertência grave/processo activo/sanção severa/penalização ≥26; e 10 com despedimento/2+ advertências graves/penalização ≥42.',
        '- Níveis (Tiers): Diamante · Exemplar (88–100 pts, exige ficha limpa); Ouro · Destaque (74–87 pts, exige ficha limpa); Prata · Bom Comportamento (58–73 pts, bloqueado em advertência grave/processo activo/penalização ≥26); Bronze · Regular (40–57 pts); Em Acompanhamento (0–39 pts ou despedimento/2+ advertências graves/penalização ≥42).',
        '- 7 Insígnias Automáticas: Conduta Exemplar, Registo Disciplinar Limpo, Participação Activa (≥3 interacções no Mural), Presença Comprometida (≥1 actividade confirmada), Voz Construtiva (≥1 sugestão), Documentação em Dia (≥1 documento pessoal validado) e Comunicação Diligente (≥1 documento oficial confirmado).',
        '- Privacidade & Processo: o RH consulta e sincroniza a matriz em Portal do Trabalhador → Gamificação & Estrelas. O ranking corporativo (activável em Config. Portal & Lexxina) exibe apenas classificações positivas e nunca expõe dados disciplinares privados a outros trabalhadores.',
        '',
        'MENUS DA APP LEXYLABORA: Início (Painel por separadores), Dados dos Trabalhadores (Importação/Exportação Excel + Credenciais Portal + Cessados), Portal do Trabalhador (Mural Corporativo com multimédia/likes/comentários, Vitrina, Actividades, Gamificação & Estrelas, Solicitações, Entregas Oficiais, Documentos Pessoais, Sugestões & Reclamações, Suporte Técnico Interligado, Configuração do Portal & Lexxina do Trabalhador), Emissão de Documentos (32 modelos + voz), Advertência Escrita, Processo Disciplinar (6 fases LGT 12/23), Fecho de Contas (LGT 12/23 em Kwanzas), Atribuição & Follow-Up, Relatórios, Definições (Temas + Tema Sazonal Automático, Equipa, Assinaturas, Prazos, Gestão da Lexxina), Manual Lexylabora (/manual) e Guia Inicial.',
        ...(contextJson
          ? ['', 'DADOS EM TEMPO REAL DO ESPAÇO DE TRABALHO ATUAL (JSON):', contextJson]
          : []),
      ].filter(Boolean).join('\n');

      // Normalize conversation history into strict alternating user -> model pairs
      // so Gemini / Anthropic / OpenAI never reject a turn due to consecutive same-role entries
      const normalizedHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
      for (const rawItem of rawHistory.slice(-14)) {
        if (
          !rawItem ||
          typeof rawItem !== 'object' ||
          typeof (rawItem as { text?: unknown }).text !== 'string'
        ) {
          continue;
        }
        const rawRole = (rawItem as { role?: unknown }).role;
        if (rawRole !== 'user' && rawRole !== 'model') continue;
        const cleanItemText = cleanText((rawItem as { text: string }).text, 3500);
        if (!cleanItemText) continue;

        if (normalizedHistory.length === 0 && rawRole === 'model') {
          continue;
        }
        const prev = normalizedHistory[normalizedHistory.length - 1];
        if (prev && prev.role === rawRole) {
          prev.text = `${prev.text}\n\n${cleanItemText}`.slice(0, 4000);
        } else {
          normalizedHistory.push({ role: rawRole, text: cleanItemText });
        }
      }
      // Ensure history ends on 'model' before appending the current 'user' message
      if (
        normalizedHistory.length > 0 &&
        normalizedHistory[normalizedHistory.length - 1].role === 'user'
      ) {
        normalizedHistory.pop();
      }
      const cleanHistory = normalizedHistory;

      // ROUTE A: External AI Providers (ChatGPT / OpenAI, Claude / Anthropic, DeepSeek, Mistral, Custom)
      if (engineMode === 'external') {
        if (externalProvider === 'anthropic') {
          const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
          if (!apiKey) {
            console.error('[/api/ai/lexina-chat] Missing ANTHROPIC_API_KEY');
            res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
            return;
          }
          const model = externalModel || 'claude-3-5-sonnet-latest';
          const anthropicMessages = [
            ...cleanHistory.map((h) => ({
              role: h.role === 'model' ? 'assistant' : 'user',
              content: h.text,
            })),
            { role: 'user', content: message },
          ];
          const resp = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model,
              max_tokens: 2048,
              system: systemInstruction,
              messages: anthropicMessages,
            }),
            signal: AbortSignal.timeout(30_000),
          });
          const data = (await resp.json().catch(() => ({}))) as {
            content?: Array<{ type?: string; text?: string }>;
            error?: { message?: string };
          };
          if (!resp.ok) {
            console.error('[/api/ai/lexina-chat] Anthropic error:', resp.status, data.error?.message);
            res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
            return;
          }
          const reply = (data.content || [])
            .filter((b) => b.type === 'text' && b.text)
            .map((b) => b.text)
            .join('\n')
            .trim();
          if (!reply) {
            res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
            return;
          }
          res.json({ reply, sources: [] });
          return;
        }

        // OpenAI-compatible providers: OpenAI (ChatGPT), DeepSeek, Mistral, Custom
        const providerEndpoints: Record<
          string,
          { url: string; keyEnv: string; defaultModel: string }
        > = {
          openai: {
            url: 'https://api.openai.com/v1/chat/completions',
            keyEnv: 'OPENAI_API_KEY',
            defaultModel: 'gpt-4o-mini',
          },
          deepseek: {
            url: 'https://api.deepseek.com/v1/chat/completions',
            keyEnv: 'DEEPSEEK_API_KEY',
            defaultModel: 'deepseek-chat',
          },
          mistral: {
            url: 'https://api.mistral.ai/v1/chat/completions',
            keyEnv: 'MISTRAL_API_KEY',
            defaultModel: 'mistral-large-latest',
          },
          groq: {
            url: 'https://api.groq.com/openai/v1/chat/completions',
            keyEnv: 'GROQ_API_KEY',
            defaultModel: 'llama-3.3-70b-versatile',
          },
          xai: {
            url: 'https://api.x.ai/v1/chat/completions',
            keyEnv: 'XAI_API_KEY',
            defaultModel: 'grok-2-latest',
          },
          openrouter: {
            url: 'https://openrouter.ai/api/v1/chat/completions',
            keyEnv: 'OPENROUTER_API_KEY',
            defaultModel: 'openai/gpt-4o-mini',
          },
          perplexity: {
            url: 'https://api.perplexity.ai/chat/completions',
            keyEnv: 'PERPLEXITY_API_KEY',
            defaultModel: 'sonar-pro',
          },
          custom: {
            url: (() => {
              const candidate = externalBaseUrl || process.env.CUSTOM_AI_BASE_URL?.trim() || '';
              if (!candidate) return '';
              try {
                const parsed = new URL(candidate);
                const host = parsed.hostname.toLowerCase();
                const isPrivate =
                  host === 'localhost' ||
                  host.endsWith('.local') ||
                  host.startsWith('127.') ||
                  host.startsWith('10.') ||
                  host.startsWith('192.168.') ||
                  host === '169.254.169.254' ||
                  host === '::1';
                if (parsed.protocol !== 'https:' || isPrivate) return '';
                return `${candidate.replace(/\/$/, '')}/chat/completions`;
              } catch {
                return '';
              }
            })(),
            keyEnv: 'CUSTOM_AI_API_KEY',
            defaultModel: 'llama-3.3-70b-versatile',
          },
        };

        const target = providerEndpoints[externalProvider] || providerEndpoints.openai;
        const apiKey =
          process.env[target.keyEnv]?.trim() ||
          (externalProvider === 'openai' ? chatGptSession?.accessToken : undefined);
        if (!target.url || !apiKey) {
          console.error(
            '[/api/ai/lexina-chat] External provider misconfigured:',
            externalProvider,
            target.keyEnv
          );
          res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
          return;
        }

        const model = externalModel || target.defaultModel;
        const openAiMessages = [
          { role: 'system', content: systemInstruction },
          ...cleanHistory.map((h) => ({
            role: h.role === 'model' ? 'assistant' : 'user',
            content: h.text,
          })),
          { role: 'user', content: message },
        ];

        const resp = await fetch(target.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: openAiMessages,
          }),
          signal: AbortSignal.timeout(30_000),
        });

        const data = (await resp.json().catch(() => ({}))) as {
          choices?: Array<{ message?: { content?: string } }>;
          error?: { message?: string };
        };

        if (!resp.ok) {
          console.error(
            '[/api/ai/lexina-chat] External provider HTTP error:',
            resp.status,
            data.error?.message
          );
          res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
          return;
        }

        const reply = (data.choices?.[0]?.message?.content || '').trim();
        if (!reply) {
          res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
          return;
        }
        res.json({ reply, sources: [] });
        return;
      }

      // ROUTE B: Gemini Interactions API (Free-tier high-reasoning gemini-helium + fallback to gemini-3.5-flash-lite)
      const ai = getAiClient();
      const statelessInput =
        cleanHistory.length > 0
          ? `HISTÓRICO RECENTE DA CONVERSA:\n${cleanHistory
              .map((h) => `${h.role === 'user' ? 'Utilizador' : 'Lexxina'}: ${h.text}`)
              .join('\n\n')}\n\nNOVA MENSAGEM DO UTILIZADOR:\n${message}`
          : message;

      const wantsExternalWebLookup =
        allowWebSearch &&
        /(lei|lgt|12\/23|decreto|di[aá]rio|angola|trabalho|despedimento|f[eé]rias|sal[aá]rio|inss|irt|c[oó]digo|artigo|prazo|labour|law|droit|ley|estatuto|atualiz|not[ií]cia)/i.test(
          message
        );

      const runGeminiInteractions = async () => {
        let publicSnippets: Array<{ title: string; snippet: string; uri: string }> = [];
        if (wantsExternalWebLookup) {
          publicSnippets = await fetchPublicWebSnippets(message, language);
        }

        const enrichedSystemInstruction =
          publicSnippets.length > 0
            ? `${systemInstruction}\n\nREFERÊNCIAS PÚBLICAS CONSULTADAS NA WEB AGORA (USA SE RELEVANTES):\n${publicSnippets
                .map((s) => `- ${s.title} (${s.uri}): ${s.snippet}`)
                .join('\n')}`
            : systemInstruction;

        let lastErr: unknown = null;
        const chatAttempts: Array<{
          model: 'gemini-helium' | 'gemini-3.5-flash-lite';
          thinkingLevel: 'high' | 'medium';
        }> =
          Date.now() < hydrogenQuotaBlockedUntil
            ? [{ model: 'gemini-3.5-flash-lite', thinkingLevel: 'medium' }]
            : [
                { model: 'gemini-helium', thinkingLevel: 'high' },
                { model: 'gemini-3.5-flash-lite', thinkingLevel: 'medium' },
              ];

        for (let attempt = 0; attempt < chatAttempts.length; attempt++) {
          const { model, thinkingLevel } = chatAttempts[attempt];
          try {
            const interaction = await ai.interactions.create({
              model,
              input: statelessInput,
              system_instruction: enrichedSystemInstruction,
              generation_config: { thinking_level: thinkingLevel },
              store: false,
            });
            const text = (interaction.output_text ?? '').trim();
            if (text) {
              return {
                reply: text,
                sources: publicSnippets.map((s) => ({ title: s.title, uri: s.uri })),
              };
            }
          } catch (attemptErr) {
            lastErr = attemptErr;
            if (model === 'gemini-helium' && isQuotaOrRateLimitError(attemptErr)) {
              hydrogenQuotaBlockedUntil = Date.now() + 10 * 60 * 1000;
              continue;
            }
            if (attempt < chatAttempts.length - 1) {
              await new Promise((r) => setTimeout(r, 400));
            }
          }
        }
        throw lastErr || new Error('Empty Gemini reply');
      };

      let reply = '';
      let sources: { title: string; uri: string }[] = [];

      if (geminiTier === 'paid' && allowWebSearch && Date.now() >= paidGroundingBlockedUntil) {
        try {
          const interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: statelessInput,
            system_instruction: systemInstruction,
            tools: [{ type: 'google_search' }],
            generation_config: { thinking_level: 'high' },
            store: false,
          });
          reply = (interaction.output_text ?? '').trim();
          const seenUris = new Set<string>();
          const rawSteps = (interaction as unknown as { steps?: Array<{ content?: Array<{ annotations?: Array<{ url?: string; title?: string }> }> }> }).steps ?? [];
          for (const step of rawSteps) {
            for (const block of step.content ?? []) {
              for (const ann of block.annotations ?? []) {
                if (ann.url && ann.url.startsWith('http') && !seenUris.has(ann.url)) {
                  seenUris.add(ann.url);
                  sources.push({ title: ann.title?.trim() || ann.url, uri: ann.url });
                }
              }
            }
          }
        } catch {
          paidGroundingBlockedUntil = Date.now() + 30 * 60 * 1000;
          const fallback = await runGeminiInteractions();
          reply = fallback.reply;
          sources = fallback.sources;
        }
      } else {
        const result = await runGeminiInteractions();
        reply = result.reply;
        sources = result.sources;
      }

      if (!reply) {
        res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
        return;
      }

      res.json({ reply, sources: sources.slice(0, 6) });
    } catch (err: unknown) {
      console.error('[/api/ai/lexina-chat]', err instanceof Error ? err.message : err);
      res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
    }
  });

  // =========================================================================
  // Worker Portal Lexina Chat Endpoint (Strictly Scoped & Company-Governed)
  // =========================================================================
  app.post('/api/ai/worker-lexina-chat', async (req, res) => {
    try {
      const message = cleanText(req.body?.message, 4000);
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const workerContext = req.body?.workerContext ?? null;
      const portalConfig = req.body?.portalConfig ?? {};

      if (!message) {
        res.status(400).json({ error: 'Escreva a sua pergunta para a Lexxina.' });
        return;
      }

      if (portalConfig?.lexinaEnabled === false) {
        res.status(403).json({
          error: 'O assistente Lexxina está actualmente desactivado pela empresa para o Portal do Trabalhador.',
        });
        return;
      }

      const companyName = cleanText(workerContext?.companyName, 160) || 'a sua empresa';
      const blockedTopicsRaw = cleanText(portalConfig?.lexinaBlockedTopics, 1000);
      const normalizedMsg = message
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      // Enforce company blocked topics server-side
      if (blockedTopicsRaw) {
        const blockedList = blockedTopicsRaw
          .split(/[,;\n]+/)
          .map((t) =>
            t
              .trim()
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
          )
          .filter((t) => t.length >= 3);

        if (blockedList.some((term) => normalizedMsg.includes(term))) {
          res.json({
            reply:
              `Por definição das políticas internas de **${companyName}**, não estou autorizada a tratar deste tema no chat automático.\n\n` +
              `Por favor, utilize o menu **Solicitações** ou **Sugestões & Reclamações** para contactar directamente a equipa de Recursos Humanos.\n\n` +
              `[[WNAV:solicitacoes|Abrir Solicitações]] [[WNAV:feedback|Contactar RH]]`,
            sources: [],
          });
          return;
        }
      }

      const allowedTopicLabels: Record<string, string> = {
        portal_ajuda: 'Ajuda de navegação no Portal do Trabalhador',
        direitos_lgt: 'Direitos, deveres e regras gerais da Lei Geral do Trabalho (LGT 12/23)',
        ferias_faltas: 'Férias, subsídios, faltas justificadas e atestados',
        recibos_declaracoes: 'Pedidos de recibos, declarações e guias ao RH',
        actividades_mural: 'Mural da empresa e agenda de actividades',
        gamificacao_merito: 'Política e processo de gamificação, estrelas e classificação de mérito',
        politicas_internas: 'Regulamento interno e orientações definidas pela empresa',
      };

      const rawAllowed = Array.isArray(portalConfig?.lexinaAllowedTopics)
        ? (portalConfig.lexinaAllowedTopics as string[]).filter((t) => t in allowedTopicLabels)
        : Object.keys(allowedTopicLabels);

      const allowedListText = (rawAllowed.length > 0 ? rawAllowed : Object.keys(allowedTopicLabels))
        .map((id) => `- ${allowedTopicLabels[id]}`)
        .join('\n');

      const responseStyle = cleanText(portalConfig?.lexinaResponseStyle, 30) || 'human';
      const styleMap: Record<string, string> = {
        human: 'Tom acolhedor, claro, respeitoso, próximo e prático para colaboradores.',
        legal: 'Tom rigoroso e fundamentado na LGT n.º 12/23 de Angola, sempre acessível e educado.',
        executive: 'Tom objectivo, conciso e directo ao ponto, organizado em tópicos curtos.',
      };

      const customInstructions = cleanText(portalConfig?.lexinaCustomInstructions, 4000);
      const allowWebSearch = portalConfig?.lexinaAllowWebSearch !== false;
      const allowWorkerContext = portalConfig?.lexinaAllowWorkerContext !== false;
      const todayStr = new Date().toISOString().slice(0, 10);

      const safeGamification =
        workerContext?.gamification && typeof workerContext.gamification === 'object'
          ? {
              stars: Number(workerContext.gamification.stars || 0),
              totalScore: Number(workerContext.gamification.totalScore || 0),
              disciplineScore: Number(workerContext.gamification.disciplineScore || 0),
              interactionScore: Number(workerContext.gamification.interactionScore || 0),
              tier: cleanText(workerContext.gamification.tier, 40),
              badgesCount: Number(workerContext.gamification.badgesCount || 0),
              statusNote: cleanText(workerContext.gamification.statusNote, 300),
            }
          : null;

      const safeWorkerContextJson =
        allowWorkerContext && workerContext
          ? JSON.stringify({
              companyName,
              workerName: cleanText(workerContext?.workerName, 160),
              workerMec: cleanText(workerContext?.workerMec, 40),
              department: cleanText(workerContext?.department, 100),
              role: cleanText(workerContext?.role, 120),
              admissionDate: cleanText(workerContext?.admissionDate, 20),
              contractType: cleanText(workerContext?.contractType, 60),
              pendingRequestsCount: Number(workerContext?.pendingRequestsCount || 0),
              unreadDeliveriesCount: Number(workerContext?.unreadDeliveriesCount || 0),
              gamification: safeGamification,
              upcomingActivities: Array.isArray(workerContext?.upcomingActivities)
                ? workerContext.upcomingActivities.slice(0, 8)
                : [],
              recentMuralTitles: Array.isArray(workerContext?.recentMuralTitles)
                ? workerContext.recentMuralTitles.slice(0, 6)
                : [],
              recentVitrinaTitles: Array.isArray(workerContext?.recentVitrinaTitles)
                ? workerContext.recentVitrinaTitles.slice(0, 6)
                : [],
            })
          : '';

      const systemInstruction = [
        `Chamas-te Lexxina e és a assistente virtual oficial do Portal do Trabalhador da empresa "${companyName}".`,
        styleMap[responseStyle] || styleMap.human,
        'Responde em Português natural de Angola (norma Pré-AO90: acção, actual, activo, correcto, directo, direcção, efectivo, facto, infracção, objectivo, protecção, recepção, respectivo).',
        `Data actual: ${todayStr}.`,
        'PROTOCOLO COGNITIVO (LEITURA, INTERPRETAÇÃO, DISTINÇÃO E RACIOCÍNIO LÓGICO):',
        '- Lê com rigor a pergunta do trabalhador, distingue nuances e conceitos (ex.: falta justificada vs. injustificada, férias vs. subsídio de férias, demissão vs. mútuo acordo) e raciocina de forma clara, lógica e transparente.',
        'POLÍTICA E PROCESSO OFICIAL DE GAMIFICAÇÃO, ESTRELAS & MÉRITO DO PORTAL:',
        '- Escala: 0 a 100 pontos convertidos em 1,0★ a 5,0★ (fórmula 1 + pontuação/100 × 4), composta por Conduta Disciplinar (até 65 pts) + Participação Positiva no Portal (até 35 pts).',
        '- Como ganhar pontos de Participação (até 35 pts): activar o Portal, reagir (+2 pts, máx. 6) e comentar (+3 pts, máx. 9) no Mural, confirmar presença em Actividades (+4 pts, máx. 8), submeter sugestões (+3 pts; +3 se implementada, máx. 8), validar documentos pessoais (+2,5 pts, máx. 5) e confirmar leitura atempada de documentos recebidos (+2 pts, máx. 5).',
        '- Impacto da Conduta Disciplinar (base 65/65 com ficha limpa): advertências válidas (Leve -6, Moderada -12, Grave -22) ou processos disciplinares activos (-16; -22 com suspensão preventiva) ou sancionados (Verbal -12, Escrita -20, Redução/Suspensão -28, Despedimento -42) reduzem a nota e aplicam tecto de interacção. Processos arquivados sem sanção, absolvições ou registos anulados nunca penalizam.',
        '- Níveis: Diamante · Exemplar (88–100, exige ficha limpa), Ouro · Destaque (74–87, exige ficha limpa), Prata (58–73), Bronze (40–57) e Em Acompanhamento (0–39). 7 insígnias automáticas (Conduta Exemplar, Registo Disciplinar Limpo, Participação Activa, Presença Comprometida, Voz Construtiva, Documentação em Dia, Comunicação Diligente). O ranking nunca expõe dados disciplinares privados a outros colegas.',
        'REGRAS DE GOVERNANÇA DEFINIDAS PELA EMPRESA (OBRIGATÓRIAS):',
        '1. Tópicos autorizados pela empresa:\n' + allowedListText,
        '   Se a pergunta sair claramente dos tópicos autorizados, explica com educação que o assunto deve ser tratado directamente com os Recursos Humanos.',
        blockedTopicsRaw
          ? `2. Tópicos EXPRESSAMENTE RESTRITOS pela empresa (NUNCA aprofundar nem opinar; reencaminhar ao RH): ${blockedTopicsRaw}.`
          : '2. Mantém sempre confidencialidade e ética corporativa.',
        customInstructions
          ? `3. DIRECTRIZES E POLÍTICAS INTERNAS DA EMPRESA (CUMPRIR PRIORITARIAMENTE):\n${customInstructions}`
          : '',
        '4. PRIVACIDADE E SEGURANÇA: nunca inventes dados salariais, nunca fales sobre outros trabalhadores, e nunca emitirás tags de escrita administrativa.',
        '5. ATALHOS DO PORTAL DO TRABALHADOR (OPCIONAL — até 2 no final): [[WNAV:mural|Mural da Empresa]], [[WNAV:vitrina|Vitrina & Documentos]], [[WNAV:gamificacao|Estrelas & Mérito]], [[WNAV:actividades|Actividades]], [[WNAV:solicitacoes|Solicitações]], [[WNAV:feedback|Sugestões & Reclamações]], [[WNAV:documentos|Documentos Pessoais]], [[WNAV:definicoes|Definições]].',
        ...(safeWorkerContextJson
          ? ['', 'CONTEXTO PESSOAL DO TRABALHADOR AUTENTICADO (JSON):', safeWorkerContextJson]
          : []),
      ]
        .filter(Boolean)
        .join('\n');

      const cleanHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
      for (const item of rawHistory.slice(-10)) {
        if (!item || typeof item !== 'object' || typeof (item as { text?: unknown }).text !== 'string') {
          continue;
        }
        const role = (item as { role?: unknown }).role;
        if (role !== 'user' && role !== 'model') continue;
        const text = cleanText((item as { text: string }).text, 2500);
        if (!text) continue;
        cleanHistory.push({ role, text });
      }

      const statelessInput =
        cleanHistory.length > 0
          ? `HISTÓRICO RECENTE:\n${cleanHistory
              .map((h) => `${h.role === 'user' ? 'Trabalhador' : 'Lexxina'}: ${h.text}`)
              .join('\n\n')}\n\nPERGUNTA ACTUAL DO TRABALHADOR:\n${message}`
          : message;

      let publicSnippets: Array<{ title: string; snippet: string; uri: string }> = [];
      if (
        allowWebSearch &&
        /(lei|lgt|12\/23|ferias|subsidio|inss|irt|licenca|maternidade|direito|dever|angola|trabalho)/i.test(
          message
        )
      ) {
        publicSnippets = await fetchPublicWebSnippets(message, 'pt-ao');
      }

      const finalInstruction =
        publicSnippets.length > 0
          ? `${systemInstruction}\n\nREFERÊNCIAS PÚBLICAS CONSULTADAS:\n${publicSnippets
              .map((s) => `- ${s.title} (${s.uri}): ${s.snippet}`)
              .join('\n')}`
          : systemInstruction;

      const ai = getAiClient();
      const attempts: Array<{ model: 'gemini-helium' | 'gemini-3.5-flash-lite'; thinking: 'high' | 'medium' }> =
        Date.now() < hydrogenQuotaBlockedUntil
          ? [{ model: 'gemini-3.5-flash-lite', thinking: 'medium' }]
          : [
              { model: 'gemini-helium', thinking: 'high' },
              { model: 'gemini-3.5-flash-lite', thinking: 'medium' },
            ];

      let reply = '';
      let lastErr: unknown = null;
      for (const { model, thinking } of attempts) {
        try {
          const interaction = await ai.interactions.create({
            model,
            input: statelessInput,
            system_instruction: finalInstruction,
            generation_config: { thinking_level: thinking },
            store: false,
          });
          const text = (interaction.output_text ?? '').trim();
          if (text) {
            reply = text;
            break;
          }
        } catch (attemptErr) {
          lastErr = attemptErr;
          if (model === 'gemini-helium' && isQuotaOrRateLimitError(attemptErr)) {
            hydrogenQuotaBlockedUntil = Date.now() + 10 * 60 * 1000;
          }
        }
      }

      if (!reply) {
        console.error('[/api/ai/worker-lexina-chat] Empty reply:', lastErr);
        res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
        return;
      }

      res.json({
        reply,
        sources: publicSnippets.slice(0, 4).map((s) => ({ title: s.title, uri: s.uri })),
      });
    } catch (err: unknown) {
      console.error('[/api/ai/worker-lexina-chat]', err instanceof Error ? err.message : err);
      res.status(503).json({ error: LEXINA_BUSY_MESSAGE });
    }
  });

  // =========================================================================
  // SECURE HTTPONLY COOKIE SESSION FOR WORKER PORTAL ("Manter Sessão Iniciada")
  // =========================================================================
  const WORKER_SESSION_COOKIE = 'lexlabora_worker_sess';
  const WORKER_SESSION_SECRET =
    process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
  const WORKER_SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

  function signWorkerSessionPayload(
    portalKey: string,
    credentialHash: string,
    expUnix: number
  ): string {
    const payload = Buffer.from(
      JSON.stringify({ p: portalKey, h: credentialHash, e: expUnix }),
      'utf8'
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', WORKER_SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyWorkerSessionToken(
    token: string
  ): { portalKey: string; credentialHash: string } | null {
    if (!token || !token.includes('.')) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', WORKER_SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    try {
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        p?: unknown;
        h?: unknown;
        e?: unknown;
      };
      if (
        typeof decoded.p !== 'string' ||
        typeof decoded.h !== 'string' ||
        typeof decoded.e !== 'number'
      ) {
        return null;
      }
      if (decoded.e < Math.floor(Date.now() / 1000)) return null;
      if (decoded.p.length < 16 || decoded.p.length > 128) return null;
      if (decoded.h.length < 32 || decoded.h.length > 128) return null;
      return { portalKey: decoded.p, credentialHash: decoded.h };
    } catch {
      return null;
    }
  }

  function parseCookieHeader(raw: string | undefined, name: string): string {
    if (!raw) return '';
    const parts = raw.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      if (key === name) {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return '';
        }
      }
    }
    return '';
  }

  function isTrustedSameOriginRequest(req: express.Request): boolean {
    const xrw = String(req.headers['x-requested-with'] || '').trim();
    if (xrw === 'XMLHttpRequest') return true;
    const origin = String(req.headers.origin || '').trim();
    if (!origin) return false;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost = String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const host = String(req.headers.host || '').trim().toLowerCase();
      return Boolean(originHost && (originHost === forwardedHost || originHost === host));
    } catch {
      return false;
    }
  }

  function buildWorkerCookieAttributes(maxAgeSec: number): string {
    return [
      'Path=/',
      'HttpOnly',
      'Secure',
      'SameSite=None',
      'Partitioned',
      `Max-Age=${maxAgeSec}`,
    ].join('; ');
  }

  app.get('/api/worker-session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = parseCookieHeader(req.headers.cookie, WORKER_SESSION_COOKIE);
    const verified = verifyWorkerSessionToken(token);
    if (!verified) {
      res.json({ session: null });
      return;
    }
    res.json({ session: verified });
  });

  app.post('/api/worker-session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isTrustedSameOriginRequest(req)) {
      res.status(403).json({ error: 'Origem não autorizada.' });
      return;
    }
    const rememberMe = Boolean(req.body?.rememberMe);
    if (!rememberMe) {
      res.setHeader(
        'Set-Cookie',
        `${WORKER_SESSION_COOKIE}=; ${buildWorkerCookieAttributes(0)}`
      );
      res.json({ persisted: false });
      return;
    }
    const portalKey = cleanText(req.body?.portalKey, 128);
    const credentialHash = cleanText(req.body?.credentialHash, 128);
    if (
      portalKey.length < 16 ||
      credentialHash.length < 32 ||
      !/^[a-zA-Z0-9_-]+$/.test(portalKey) ||
      !/^[a-fA-F0-9]+$/.test(credentialHash)
    ) {
      res.status(400).json({ error: 'Sessão inválida.' });
      return;
    }
    const expUnix = Math.floor(Date.now() / 1000) + WORKER_SESSION_TTL_SEC;
    const token = signWorkerSessionPayload(portalKey, credentialHash, expUnix);
    res.setHeader(
      'Set-Cookie',
      `${WORKER_SESSION_COOKIE}=${encodeURIComponent(token)}; ${buildWorkerCookieAttributes(
        WORKER_SESSION_TTL_SEC
      )}`
    );
    res.json({ persisted: true });
  });

  app.delete('/api/worker-session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isTrustedSameOriginRequest(req)) {
      res.status(403).json({ error: 'Origem não autorizada.' });
      return;
    }
    res.setHeader(
      'Set-Cookie',
      `${WORKER_SESSION_COOKIE}=; ${buildWorkerCookieAttributes(0)}`
    );
    res.json({ cleared: true });
  });

  // =========================================================================
  // SaaS Billing Backend API (https://lexlabora.ai.studio)
  // Cryptographic Firebase ID token verification + Stripe Checkout.
  // Admin e-mails are sent directly via the authenticated admin's Gmail account.
  // =========================================================================

  let cachedFirebaseProjectId = '';
  let cachedFirebaseDatabaseId = '';
  function getFirebaseProjectId(): string {
    if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
    if (process.env.FIREBASE_PROJECT_ID) {
      cachedFirebaseProjectId = process.env.FIREBASE_PROJECT_ID.trim();
      return cachedFirebaseProjectId;
    }
    try {
      const raw = fs.readFileSync(
        path.resolve(__dirname, 'firebase-applet-config.json'),
        'utf-8'
      );
      const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
      cachedFirebaseProjectId = (parsed.projectId || 'gen-lang-client-0658141944').trim();
      if (parsed.firestoreDatabaseId) {
        cachedFirebaseDatabaseId = parsed.firestoreDatabaseId.trim();
      }
    } catch {
      cachedFirebaseProjectId = 'gen-lang-client-0658141944';
    }
    return cachedFirebaseProjectId;
  }

  function getFirebaseDatabaseId(): string {
    if (cachedFirebaseDatabaseId) return cachedFirebaseDatabaseId;
    getFirebaseProjectId();
    if (cachedFirebaseDatabaseId) return cachedFirebaseDatabaseId;
    try {
      const raw = fs.readFileSync(
        path.resolve(__dirname, 'firebase-applet-config.json'),
        'utf-8'
      );
      const parsed = JSON.parse(raw) as { firestoreDatabaseId?: string };
      cachedFirebaseDatabaseId = (parsed.firestoreDatabaseId || '(default)').trim();
    } catch {
      cachedFirebaseDatabaseId = '(default)';
    }
    return cachedFirebaseDatabaseId;
  }

  let cachedCerts: Record<string, string> = {};
  let certsExpiresAt = 0;

  async function getFirebasePublicCerts(): Promise<Record<string, string>> {
    if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
      return cachedCerts;
    }
    const resp = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!resp.ok) {
      throw new Error(`Falha ao obter certificados públicos Firebase (HTTP ${resp.status}).`);
    }
    const cacheControl = resp.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(300, Number(maxAgeMatch[1]))) : 3600;
    const certs = (await resp.json()) as Record<string, string>;
    cachedCerts = certs;
    certsExpiresAt = Date.now() + maxAgeSec * 1000;
    return certs;
  }

  function decodeBase64UrlToBuffer(input: string): Buffer {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    return Buffer.from(padded + '='.repeat(padLen), 'base64');
  }

  interface VerifiedAuthUser {
    uid: string;
    email: string;
    name: string;
  }

  async function verifyFirebaseIdToken(token: string): Promise<VerifiedAuthUser> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Token de autenticação inválido.');
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(decodeBase64UrlToBuffer(headerB64).toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) {
      throw new Error('Algoritmo ou identificador de chave JWT inválido.');
    }

    let certs = await getFirebasePublicCerts();
    let cert = certs[header.kid];
    if (!cert) {
      certsExpiresAt = 0;
      certs = await getFirebasePublicCerts();
      cert = certs[header.kid];
    }
    if (!cert) {
      throw new Error('Chave pública do token não reconhecida.');
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureValid = verifier.verify(cert, decodeBase64UrlToBuffer(sigB64));
    if (!signatureValid) {
      throw new Error('Assinatura do token Firebase inválida.');
    }

    const payload = JSON.parse(decodeBase64UrlToBuffer(payloadB64).toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const projectId = getFirebaseProjectId();
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) {
      throw new Error('Audiência do token inválida.');
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      throw new Error('Emissor do token inválido.');
    }
    if (!payload.sub || typeof payload.sub !== 'string') {
      throw new Error('Identificador de utilizador ausente no token.');
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      throw new Error('Sessão expirada. Actualize a página.');
    }
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
      throw new Error('Data de emissão do token inválida.');
    }
    if (!payload.email || payload.email_verified !== true) {
      throw new Error('Endereço de e-mail não verificado.');
    }

    return {
      uid: payload.sub,
      email: payload.email.trim().toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name.trim() : payload.email,
    };
  }

  async function authenticateRequest(
    req: express.Request
  ): Promise<VerifiedAuthUser | null> {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token || token.length > 8192) return null;
    return verifyFirebaseIdToken(token);
  }

  function isSafeHttpsGatewayUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === '0.0.0.0' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  const INTEGRATION_SECRET_KEYS = [
    'PAYPAY_API_URL',
    'PAYPAY_PARTNER_ID',
    'PAYPAY_SALE_PRODUCT_CODE',
    'PAYPAY_PRIVATE_KEY',
    'GMAIL_USER',
    'GMAIL_APP_PASSWORD',
  ] as const;

  type IntegrationSecretKey = (typeof INTEGRATION_SECRET_KEYS)[number];

  // Server-only in-memory runtime overrides configured by verified Platform Admins.
  // Never written to disk, never exposed in plaintext back to any browser client.
  const runtimeIntegrationSecrets = new Map<IntegrationSecretKey, string>();

  function getIntegrationConfig(key: IntegrationSecretKey): string {
    if (runtimeIntegrationSecrets.has(key)) {
      return (runtimeIntegrationSecrets.get(key) || '').trim();
    }
    return (process.env[key] || '').trim();
  }

  function getIntegrationSecretSource(key: IntegrationSecretKey): 'admin' | 'env' | 'none' {
    if (runtimeIntegrationSecrets.has(key)) {
      return (runtimeIntegrationSecrets.get(key) || '').trim() ? 'admin' : 'none';
    }
    return (process.env[key] || '').trim() ? 'env' : 'none';
  }

  function maskSecretPreview(key: IntegrationSecretKey, value: string): string {
    if (!value) return '';
    if (key === 'PAYPAY_API_URL') {
      try {
        const u = new URL(value);
        return `${u.protocol}//${u.host}${u.pathname.length > 14 ? `${u.pathname.slice(0, 14)}…` : u.pathname}`;
      } catch {
        return '••••••••';
      }
    }
    if (key === 'GMAIL_USER') {
      return value.replace(/(^.{1,2}).*(@.*$)/, '$1***$2');
    }
    if (value.length <= 4) return '••••';
    return `••••••${value.slice(-4)}`;
  }

  async function authenticatePlatformAdmin(
    req: express.Request
  ): Promise<VerifiedAuthUser | null> {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const rawToken = authHeader.slice(7).trim();
    if (!rawToken || rawToken.length > 8192) return null;
    const authUser = await verifyFirebaseIdToken(rawToken);

    // Delegate role verification directly to Firestore Rules (`allow list: if isPlatformAdmin()` on platformConfig)
    const projectId = encodeURIComponent(getFirebaseProjectId());
    const databaseId = encodeURIComponent(getFirebaseDatabaseId());
    const checkUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/platformConfig?pageSize=1`;
    const checkResp = await fetch(checkUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${rawToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!checkResp.ok) {
      return null;
    }
    return authUser;
  }

  const OFFICIAL_SUPPLIER_CORRESPONDENCE_EMAIL = 'lexlabora.ao@gmail.com';

  function getCorrespondenceSmtpConfig(): {
    user: string;
    pass: string;
    configured: boolean;
    explicitUser: boolean;
  } {
    const rawUser = getIntegrationConfig('GMAIL_USER').toLowerCase();
    const rawPass = getIntegrationConfig('GMAIL_APP_PASSWORD').replace(/\s+/g, '');
    const user = rawUser || OFFICIAL_SUPPLIER_CORRESPONDENCE_EMAIL;
    return {
      user,
      pass: rawPass,
      configured: Boolean(user && rawPass),
      explicitUser: Boolean(rawUser),
    };
  }

  function escapeEmailHtmlServer(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sanitizeHttpActionUrl(rawUrl?: string): string | null {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  function renderSupplierCorrespondenceHtml(params: {
    senderName: string;
    senderEmail: string;
    bodyText: string;
    ctaLabel?: string;
    ctaUrl?: string;
  }): string {
    const paragraphsHtml = params.bodyText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => {
        if (!line.trim()) return '<div style="height:8px;"></div>';
        const escaped = escapeEmailHtmlServer(line).replace(
          /\*\*([^*]+)\*\*/g,
          '<strong>$1</strong>'
        );
        return `<p style="margin:0 0 10px;line-height:1.65;">${escaped}</p>`;
      })
      .join('');

    const safeCtaUrl = sanitizeHttpActionUrl(params.ctaUrl);
    const safeCtaLabel = (params.ctaLabel || '').trim().slice(0, 80);
    const ctaHtml =
      safeCtaUrl && safeCtaLabel
        ? `<div style="margin:22px 0 12px;padding:18px 20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
            <a href="${escapeEmailHtmlServer(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;background-color:#0f172a;color:#ffffff;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">${escapeEmailHtmlServer(safeCtaLabel)}</a>
            <div style="margin-top:8px;font-size:11px;color:#64748b;word-break:break-all;">${escapeEmailHtmlServer(safeCtaLabel)}: <a href="${escapeEmailHtmlServer(safeCtaUrl)}" style="color:#1e3a8a;text-decoration:underline;">${escapeEmailHtmlServer(safeCtaUrl)}</a></div>
          </div>`
        : '';

    return `<!doctype html>
<html lang="pt-AO">
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      <div style="background:#0f172a;color:#ffffff;padding:18px 24px;">
        <div style="font-size:16px;font-weight:700;letter-spacing:-0.01em;">${escapeEmailHtmlServer(params.senderName || 'Lexylabora')}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Correspondência Oficial ao Cliente · ${escapeEmailHtmlServer(params.senderEmail)}</div>
      </div>
      <div style="padding:24px;font-size:14px;color:#1e293b;">
        ${paragraphsHtml}
        ${ctaHtml}
      </div>
      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Enviado pelo ambiente oficial do fornecedor Lexylabora (${escapeEmailHtmlServer(params.senderEmail)}) · Confidencial
      </div>
    </div>
  </body>
</html>`;
  }

  function buildIntegrationSecretsSummary() {
    const paypayApiUrl = getIntegrationConfig('PAYPAY_API_URL');
    const paypayPartnerId = getIntegrationConfig('PAYPAY_PARTNER_ID');
    const paypayPrivateKey = getIntegrationConfig('PAYPAY_PRIVATE_KEY');
    const smtp = getCorrespondenceSmtpConfig();

    return {
      items: INTEGRATION_SECRET_KEYS.map((key) => {
        const val = getIntegrationConfig(key);
        return {
          key,
          configured: Boolean(val),
          source: getIntegrationSecretSource(key),
          maskedPreview: maskSecretPreview(key, val),
        };
      }),
      paypayGatewayConfigured: Boolean(
        paypayApiUrl &&
          isSafeHttpsGatewayUrl(paypayApiUrl) &&
          paypayPartnerId &&
          paypayPrivateKey
      ),
      gmailSmtpConfigured: smtp.configured,
      officialCorrespondenceEmail: OFFICIAL_SUPPLIER_CORRESPONDENCE_EMAIL,
      effectiveGmailUser: smtp.user,
    };
  }

  app.get('/api/admin/integrations/secrets', async (req, res) => {
    try {
      const adminUser = await authenticatePlatformAdmin(req);
      if (!adminUser) {
        res.status(403).json({ error: 'Acesso restrito a administradores da plataforma.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(buildIntegrationSecretsSummary());
    } catch (err: unknown) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Falha de autenticação administrativa.',
      });
    }
  });

  app.post('/api/admin/integrations/secrets', async (req, res) => {
    try {
      const adminUser = await authenticatePlatformAdmin(req);
      if (!adminUser) {
        res.status(403).json({ error: 'Acesso restrito a administradores da plataforma.' });
        return;
      }

      const rawValues =
        req.body && typeof req.body.values === 'object' && req.body.values !== null
          ? (req.body.values as Record<string, unknown>)
          : {};
      const clearKeys = Array.isArray(req.body?.clearKeys)
        ? (req.body.clearKeys as unknown[]).filter((k): k is string => typeof k === 'string')
        : [];

      const allowedSet = new Set<string>(INTEGRATION_SECRET_KEYS);
      const pendingUpdates = new Map<IntegrationSecretKey, string>();

      for (const [key, rawVal] of Object.entries(rawValues)) {
        if (!allowedSet.has(key)) continue;
        if (typeof rawVal !== 'string') continue;
        const maxLen = key === 'PAYPAY_PRIVATE_KEY' ? 8192 : 512;
        const rawTrimmed = rawVal.trim().slice(0, maxLen);
        const trimmed =
          key === 'GMAIL_APP_PASSWORD'
            ? rawTrimmed.replace(/\s+/g, '')
            : key === 'GMAIL_USER'
            ? rawTrimmed.toLowerCase()
            : rawTrimmed;
        if (!trimmed) continue;

        if (key === 'PAYPAY_API_URL' && !isSafeHttpsGatewayUrl(trimmed)) {
          res.status(400).json({
            error:
              'PAYPAY_API_URL deve ser um endereço HTTPS público válido (não é permitido HTTP nem endereços privados).',
          });
          return;
        }
        if (key === 'GMAIL_USER' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
          res.status(400).json({
            error: 'GMAIL_USER deve ser um endereço de e-mail válido.',
          });
          return;
        }
        pendingUpdates.set(key as IntegrationSecretKey, trimmed);
      }

      for (const key of clearKeys) {
        if (allowedSet.has(key)) {
          runtimeIntegrationSecrets.delete(key as IntegrationSecretKey);
        }
      }
      for (const [key, val] of pendingUpdates.entries()) {
        runtimeIntegrationSecrets.set(key, val);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        appliedCount: pendingUpdates.size,
        clearedCount: clearKeys.filter((k) => allowedSet.has(k)).length,
        ...buildIntegrationSecretsSummary(),
      });
    } catch (err: unknown) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Erro ao aplicar variáveis de integração.',
      });
    }
  });

  app.get('/api/admin/correspondence/status', async (req, res) => {
    try {
      const adminUser = await authenticatePlatformAdmin(req);
      if (!adminUser) {
        res.status(403).json({ error: 'Acesso restrito a administradores da plataforma.' });
        return;
      }
      const smtp = getCorrespondenceSmtpConfig();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        officialSenderEmail: OFFICIAL_SUPPLIER_CORRESPONDENCE_EMAIL,
        configuredGmailUser: smtp.user,
        gmailSmtpConfigured: smtp.configured,
        matchesOfficialEmail: smtp.user.toLowerCase() === OFFICIAL_SUPPLIER_CORRESPONDENCE_EMAIL,
      });
    } catch (err: unknown) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Falha de autenticação administrativa.',
      });
    }
  });

  app.post('/api/admin/correspondence/validate', async (req, res) => {
    try {
      const adminUser = await authenticatePlatformAdmin(req);
      if (!adminUser) {
        res.status(403).json({ error: 'Acesso restrito a administradores da plataforma.' });
        return;
      }

      const rawSender =
        typeof req.body?.senderEmail === 'string' && req.body.senderEmail.trim()
          ? req.body.senderEmail.replace(/[\r\n]/g, '').trim().toLowerCase().slice(0, 120)
          : OFFICIAL_SUPPLIER_CORRESPONDENCE_EMAIL;
      const sendTestTo =
        typeof req.body?.sendTestTo === 'string'
          ? req.body.sendTestTo.replace(/[\r\n]/g, '').trim().toLowerCase().slice(0, 120)
          : '';
      const senderName =
        typeof req.body?.senderName === 'string' && req.body.senderName.trim()
          ? req.body.senderName.replace(/[\r\n]/g, '').trim().slice(0, 120)
          : 'Lexylabora — Correspondência Oficial';

      const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
      if (!emailRegex.test(rawSender)) {
        res.status(400).json({ error: 'Indique um endereço de e-mail válido para validação.' });
        return;
      }
      if (sendTestTo && !emailRegex.test(sendTestTo)) {
        res.status(400).json({ error: 'O endereço de destino do e-mail de teste não é válido.' });
        return;
      }

      const domain = rawSender.split('@')[1] || '';
      let mxVerified = false;
      let mxHosts: string[] = [];
      try {
        const records = await dns.resolveMx(domain);
        mxHosts = records
          .sort((a, b) => a.priority - b.priority)
          .slice(0, 3)
          .map((r) => r.exchange);
        mxVerified = mxHosts.length > 0;
      } catch {
        mxVerified = false;
      }

      if (!mxVerified) {
        res.status(422).json({
          valid: false,
          senderEmail: rawSender,
          mxVerified: false,
          smtpVerified: false,
          oauthVerified: false,
          error: `O domínio ${domain} não possui registos MX válidos para envio e recepção de correio.`,
        });
        return;
      }

      const smtp = getCorrespondenceSmtpConfig();
      let smtpVerified = false;
      let smtpError = '';
      let testEmailSent = false;
      let testMessageId = '';
      let oauthVerified = false;
      let oauthAccountEmail = '';

      if (smtp.configured && smtp.user.toLowerCase() === rawSender) {
        try {
          const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
              user: smtp.user,
              pass: smtp.pass,
            },
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 15_000,
          });
          await transporter.verify();
          smtpVerified = true;

          if (sendTestTo) {
            const safeFromName = senderName.replace(/"/g, "'");
            const nowPt = new Date().toLocaleString('pt-AO', { timeZone: 'Africa/Luanda' });
            const testBody = [
              'Exmo.(a) Administrador(a),',
              '',
              `Este e-mail confirma que o endereço oficial **${rawSender}** foi validado com sucesso no servidor SMTP da plataforma **Lexylabora** para envio de correspondência aos clientes (avisos de expiração, facturas, campanhas e notificações oficiais).`,
              '',
              `Data/Hora da validação (Luanda): **${nowPt}**`,
              `Validado por: **${adminUser.email}**`,
              '',
              'Com os melhores cumprimentos,',
              senderName,
            ].join('\n');

            const info = await transporter.sendMail({
              from: `"${safeFromName}" <${rawSender}>`,
              replyTo: rawSender,
              to: sendTestTo,
              subject: `Lexylabora · Validação de Correspondência Oficial (${rawSender})`,
              text: testBody.replace(/\*\*/g, ''),
              html: renderSupplierCorrespondenceHtml({
                senderName,
                senderEmail: rawSender,
                bodyText: testBody,
              }),
            });
            testEmailSent = true;
            testMessageId = info.messageId || 'sent';
          }
        } catch (err: unknown) {
          smtpError =
            err instanceof Error
              ? err.message
              : 'Falha na autenticação SMTP do Gmail. Verifique a Palavra-passe de aplicação.';
        }
      }

      const gmailTokenHeader = String(req.headers['x-gmail-token'] || '').trim();
      if (!smtpVerified && gmailTokenHeader && gmailTokenHeader.length < 4096) {
        try {
          const profileResp = await fetch(
            'https://gmail.googleapis.com/gmail/v1/users/me/profile',
            {
              method: 'GET',
              headers: { Authorization: `Bearer ${gmailTokenHeader}` },
              signal: AbortSignal.timeout(8_000),
            }
          );
          if (profileResp.ok) {
            const profileData = (await profileResp.json().catch(() => ({}))) as {
              emailAddress?: string;
            };
            oauthAccountEmail = (profileData.emailAddress || '').trim().toLowerCase();
            if (oauthAccountEmail === rawSender) {
              oauthVerified = true;
            }
          }
        } catch {
          // Ignore non-fatal OAuth profile check failure
        }
      }

      const validatedAtIso = new Date().toISOString();
      const channel: 'gmail_smtp' | 'gmail_oauth' | 'dns_mx' = smtpVerified
        ? 'gmail_smtp'
        : oauthVerified
        ? 'gmail_oauth'
        : 'dns_mx';

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        valid: true,
        fullyAuthenticated: smtpVerified || oauthVerified,
        senderEmail: rawSender,
        mxVerified,
        mxHosts,
        smtpVerified,
        smtpError,
        oauthVerified,
        oauthAccountEmail,
        needsAppPassword: !smtpVerified && !oauthVerified,
        channel,
        testEmailSent,
        testRecipient: testEmailSent ? sendTestTo : '',
        messageId: testMessageId,
        validatedAtIso,
        validatedBy: adminUser.email,
        message: smtpVerified
          ? testEmailSent
            ? `${rawSender} validado via Gmail SMTP e e-mail de teste expedido para ${sendTestTo}.`
            : `${rawSender} validado e autenticado via Gmail SMTP para envio directo aos clientes.`
          : oauthVerified
          ? `${rawSender} validado via sessão Gmail OAuth activa.`
          : smtpError
          ? `Formato e MX de ${rawSender} válidos, mas o Gmail SMTP recusou as credenciais: ${smtpError}`
          : `${rawSender} validado (formato RFC + registos MX activos) como remetente oficial e Reply-To. Para expedição directa a partir de ${rawSender} no servidor, configure GMAIL_APP_PASSWORD nas variáveis de integração.`,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao validar o endereço de correspondência.',
      });
    }
  });

  app.post('/api/admin/correspondence/send', async (req, res) => {
    try {
      const adminUser = await authenticatePlatformAdmin(req);
      if (!adminUser) {
        res.status(403).json({ error: 'Acesso restrito a administradores da plataforma.' });
        return;
      }

      const to =
        typeof req.body?.to === 'string'
          ? req.body.to.replace(/[\r\n]/g, '').trim().toLowerCase().slice(0, 120)
          : '';
      const subject =
        typeof req.body?.subject === 'string'
          ? req.body.subject.replace(/[\r\n]/g, ' ').trim().slice(0, 200)
          : '';
      const bodyText =
        typeof req.body?.bodyText === 'string' ? req.body.bodyText.trim().slice(0, 25000) : '';
      const senderName =
        typeof req.body?.senderName === 'string' && req.body.senderName.trim()
          ? req.body.senderName.replace(/[\r\n]/g, '').trim().slice(0, 120)
          : 'Lexylabora — Gestão de Subscrições';
      const replyToRaw =
        typeof req.body?.replyTo === 'string'
          ? req.body.replyTo.replace(/[\r\n]/g, '').trim().toLowerCase().slice(0, 120)
          : '';
      const ctaLabel =
        typeof req.body?.ctaLabel === 'string' ? req.body.ctaLabel.trim().slice(0, 80) : undefined;
      const ctaUrl =
        typeof req.body?.ctaUrl === 'string' ? req.body.ctaUrl.trim().slice(0, 500) : undefined;

      const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
      if (!emailRegex.test(to)) {
        res.status(400).json({ error: 'Endereço de destinatário inválido.' });
        return;
      }
      if (!subject || !bodyText) {
        res.status(400).json({ error: 'Assunto e mensagem são obrigatórios.' });
        return;
      }

      const smtp = getCorrespondenceSmtpConfig();
      if (!smtp.configured) {
        res.status(428).json({
          needsSmtpConfig: true,
          senderEmail: smtp.user,
          error: `Configure GMAIL_APP_PASSWORD para ${smtp.user} para expedir correspondência directamente pelo servidor SMTP.`,
        });
        return;
      }

      const safeReplyTo = emailRegex.test(replyToRaw) ? replyToRaw : smtp.user;
      const safeFromName = senderName.replace(/"/g, "'");
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });

      const rawAttachments: unknown[] = Array.isArray(req.body?.attachments)
        ? req.body.attachments
        : [];
      const safeAttachments = rawAttachments
        .slice(0, 4)
        .filter(
          (a: unknown): a is { filename: string; mimeType?: string; contentBase64: string } =>
            Boolean(
              a &&
                typeof a === 'object' &&
                typeof (a as { filename?: unknown }).filename === 'string' &&
                typeof (a as { contentBase64?: unknown }).contentBase64 === 'string' &&
                (a as { contentBase64: string }).contentBase64.length > 0 &&
                (a as { contentBase64: string }).contentBase64.length <= 7_000_000
            )
        )
        .map((a: { filename: string; mimeType?: string; contentBase64: string }) => ({
          filename: a.filename.replace(/[\r\n"\\/]/g, '_').trim().slice(0, 140) || 'documento.pdf',
          content: Buffer.from(a.contentBase64, 'base64'),
          contentType:
            typeof a.mimeType === 'string' && a.mimeType.trim()
              ? a.mimeType.replace(/[\r\n]/g, '').trim().slice(0, 80)
              : 'application/pdf',
        }));

      const info = await transporter.sendMail({
        from: `"${safeFromName}" <${smtp.user}>`,
        replyTo: safeReplyTo,
        to,
        subject,
        text: bodyText.replace(/\*\*/g, ''),
        html: renderSupplierCorrespondenceHtml({
          senderName,
          senderEmail: smtp.user,
          bodyText,
          ctaLabel,
          ctaUrl,
        }),
        ...(safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        sent: true,
        provider: 'gmail_smtp',
        senderEmail: smtp.user,
        messageId: info.messageId || 'sent',
      });
    } catch (err: unknown) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Falha ao expedir correspondência via servidor Gmail SMTP.',
      });
    }
  });

  app.get('/api/billing/status', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Autenticação obrigatória.' });
        return;
      }
      const paypayApiUrl = getIntegrationConfig('PAYPAY_API_URL');
      const paypayPartnerId = getIntegrationConfig('PAYPAY_PARTNER_ID');
      const paypayPrivateKey = getIntegrationConfig('PAYPAY_PRIVATE_KEY');
      const paypayGatewayConfigured = Boolean(
        paypayApiUrl &&
          isSafeHttpsGatewayUrl(paypayApiUrl) &&
          paypayPartnerId &&
          paypayPrivateKey
      );
      const smtp = getCorrespondenceSmtpConfig();
      res.json({
        paypayGatewayConfigured,
        gmailSmtpConfigured: smtp.configured,
        officialCorrespondenceEmail: OFFICIAL_SUPPLIER_CORRESPONDENCE_EMAIL,
        effectiveGmailUser: smtp.user,
        appUrl: (process.env.APP_URL || 'https://lexlabora.ai.studio').trim(),
      });
    } catch (err: unknown) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Falha de autenticação.',
      });
    }
  });

  app.post('/api/billing/paypay/create-payment', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Autenticação obrigatória para iniciar pagamento PayPay.' });
        return;
      }

      const planName = cleanText(req.body?.planName, 120);
      const paypayProductCode = cleanText(req.body?.paypayProductCode, 120);
      const amount = Number(req.body?.amount);
      const rawCurrency = cleanText(req.body?.currency, 10).toUpperCase();
      const currency = ['AOA', 'USD', 'EUR'].includes(rawCurrency) ? rawCurrency : 'AOA';

      if (!planName || !Number.isFinite(amount) || amount <= 0 || amount > 999_999_999) {
        res.status(400).json({ error: 'Dados do plano inválidos para pagamento PayPay.' });
        return;
      }

      const orderNo = `LL-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      const paypayApiUrl = getIntegrationConfig('PAYPAY_API_URL');
      const paypayPartnerId = getIntegrationConfig('PAYPAY_PARTNER_ID');
      const paypayPrivateKey = getIntegrationConfig('PAYPAY_PRIVATE_KEY');
      const saleProductCode =
        paypayProductCode || getIntegrationConfig('PAYPAY_SALE_PRODUCT_CODE');

      // If PayPay Business Gateway API credentials aren't configured yet, return direct PayPay order reference
      if (!paypayApiUrl || !paypayPartnerId || !paypayPrivateKey) {
        res.json({
          mode: 'direct',
          orderNo,
          paymentUrl: '',
        });
        return;
      }

      if (!isSafeHttpsGatewayUrl(paypayApiUrl)) {
        res.status(500).json({
          error: 'Configuração PAYPAY_API_URL inválida no servidor.',
        });
        return;
      }

      const baseAppUrl = (
        process.env.APP_URL ||
        `${req.protocol}://${req.get('host') || 'lexlabora.ai.studio'}`
      ).replace(/\/+$/, '');

      const timestamp = new Date().toISOString();
      const bizContent = {
        out_trade_no: orderNo,
        subject: `Lexylabora · ${planName}`,
        amount: amount.toFixed(2),
        currency,
        sale_product_code: saleProductCode || undefined,
        buyer_email: authUser.email,
        return_url: `${baseAppUrl}/?billing=paypay_return&order=${encodeURIComponent(orderNo)}`,
      };

      const signPayload = `${paypayPartnerId}|${orderNo}|${bizContent.amount}|${currency}|${timestamp}`;
      let signature = '';
      if (paypayPrivateKey.includes('BEGIN') && paypayPrivateKey.includes('PRIVATE KEY')) {
        const signer = crypto.createSign('RSA-SHA256');
        signer.update(signPayload);
        signer.end();
        signature = signer.sign(paypayPrivateKey.replace(/\\n/g, '\n'), 'base64');
      } else {
        signature = crypto
          .createHmac('sha256', paypayPrivateKey)
          .update(signPayload)
          .digest('base64');
      }

      const paypayResp = await fetch(paypayApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          partner_id: paypayPartnerId,
          service: 'instant_trade',
          timestamp,
          sign_type: paypayPrivateKey.includes('BEGIN') ? 'RSA2' : 'HMAC-SHA256',
          sign: signature,
          biz_content: bizContent,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      const paypayData = (await paypayResp.json().catch(() => ({}))) as {
        payment_url?: string;
        pay_url?: string;
        dynamic_link?: string;
        qr_code?: string;
        msg?: string;
        sub_msg?: string;
        error?: string;
      };

      const resolvedUrl = (
        paypayData.payment_url ||
        paypayData.pay_url ||
        paypayData.dynamic_link ||
        ''
      ).trim();

      if (!paypayResp.ok || !resolvedUrl || !resolvedUrl.startsWith('https://')) {
        res.status(502).json({
          error:
            paypayData.sub_msg ||
            paypayData.msg ||
            paypayData.error ||
            'Não foi possível iniciar o checkout automático PayPay AO.',
        });
        return;
      }

      res.json({
        mode: 'gateway',
        orderNo,
        paymentUrl: resolvedUrl,
        qrCode: typeof paypayData.qr_code === 'string' ? paypayData.qr_code : '',
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro interno ao iniciar pagamento PayPay.',
      });
    }
  });

  // =========================================================================
  // Email 2FA (Server-Authoritative 6-Digit OTP via Gmail OAuth or Gmail SMTP)
  // =========================================================================
  const otpHmacSecret = crypto.randomBytes(32);
  const activeOtpStore = new Map<
    string,
    {
      codeHash: string;
      expiresAt: number;
      lastSentAt: number;
      attempts: number;
    }
  >();

  function hashOtpCode(uid: string, code: string): string {
    return crypto.createHmac('sha256', otpHmacSecret).update(`${uid}:${code}`).digest('hex');
  }

  function buildTwoFactorRawMime(toEmail: string, code: string, userName: string): string {
    const subjectEncoded = `=?UTF-8?B?${Buffer.from(
      `Lexylabora · Código de verificação: ${code}`,
      'utf8'
    ).toString('base64')}?=`;
    const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#0f172a;color:#ffffff;padding:18px 24px;">
        <div style="font-size:16px;font-weight:700;">Lexylabora · Segurança</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Autenticação de Dois Factores (2FA)</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;color:#1e293b;">
        <p style="margin:0 0 12px;">Olá <strong>${userName.replace(/[<>&"]/g, '')}</strong>,</p>
        <p style="margin:0 0 16px;">Utilize o código abaixo para confirmar o acesso à sua conta Lexylabora:</p>
        <div style="text-align:center;margin:20px 0;padding:16px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;font-family:monospace;font-size:30px;font-weight:700;letter-spacing:0.3em;color:#1e3a8a;">
          ${code}
        </div>
        <p style="margin:0;font-size:12px;color:#64748b;">Este código expira em 10 minutos. Se não iniciou sessão, altere a sua palavra-passe imediatamente.</p>
      </div>
    </div>
  </body>
</html>`;
    const mime = [
      `To: ${toEmail}`,
      `Subject: ${subjectEncoded}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(html, 'utf8').toString('base64'),
    ].join('\r\n');
    return Buffer.from(mime, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  app.post('/api/auth/2fa/send', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Sessão inválida. Inicie sessão novamente.' });
        return;
      }

      const now = Date.now();
      const existing = activeOtpStore.get(authUser.uid);
      if (existing && now - existing.lastSentAt < 25_000) {
        const waitSec = Math.ceil((25_000 - (now - existing.lastSentAt)) / 1000);
        res.status(429).json({
          error: `Aguarde ${waitSec}s antes de pedir um novo código.`,
        });
        return;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const gmailTokenHeader = String(req.headers['x-gmail-token'] || '').trim();
      const smtpCfg = getCorrespondenceSmtpConfig();
      const gmailSmtpUser = smtpCfg.user;
      const gmailSmtpPass = smtpCfg.pass;

      let sentVia: 'gmail_oauth' | 'gmail_smtp' | null = null;
      let deliveryError = '';

      if (gmailTokenHeader && gmailTokenHeader.length < 4096) {
        try {
          const raw = buildTwoFactorRawMime(authUser.email, code, authUser.name || authUser.email);
          const gResp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${gmailTokenHeader}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ raw }),
            signal: AbortSignal.timeout(12_000),
          });
          if (gResp.ok) {
            sentVia = 'gmail_oauth';
          } else {
            const errJson = (await gResp.json().catch(() => ({}))) as {
              error?: { message?: string };
            };
            deliveryError = errJson?.error?.message || `Gmail API (${gResp.status})`;
          }
        } catch (err) {
          deliveryError = err instanceof Error ? err.message : 'Falha na ligação Gmail.';
        }
      }

      if (!sentVia && smtpCfg.configured) {
        try {
          const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
              user: gmailSmtpUser,
              pass: gmailSmtpPass,
            },
          });
          await transporter.sendMail({
            from: `"Lexylabora Segurança" <${gmailSmtpUser}>`,
            replyTo: gmailSmtpUser,
            to: authUser.email,
            subject: `Lexylabora · Código de verificação: ${code}`,
            text: `O seu código de verificação Lexylabora é: ${code}. Válido durante 10 minutos.`,
            html: `<p>O seu código de verificação Lexylabora é: <strong style="font-size:22px;letter-spacing:4px;">${code}</strong></p><p>Válido durante 10 minutos.</p>`,
          });
          sentVia = 'gmail_smtp';
        } catch (err) {
          deliveryError = err instanceof Error ? err.message : 'Falha no envio Gmail SMTP.';
        }
      }

      if (!sentVia) {
        res.status(428).json({
          needsGmailConnect: true,
          error:
            deliveryError ||
            'Autorize o envio via Gmail ou configure GMAIL_USER / GMAIL_APP_PASSWORD para receber o código por e-mail.',
        });
        return;
      }

      activeOtpStore.set(authUser.uid, {
        codeHash: hashOtpCode(authUser.uid, code),
        expiresAt: now + 10 * 60 * 1000,
        lastSentAt: now,
        attempts: 0,
      });

      res.json({
        sent: true,
        sentVia,
        maskedEmail: authUser.email.replace(/(^.).*(@.*$)/, '$1***$2'),
        expiresInSeconds: 600,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao enviar código de verificação.',
      });
    }
  });

  app.post('/api/auth/2fa/verify', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Sessão inválida.' });
        return;
      }

      const rawCode = String(req.body?.code || '').replace(/\D/g, '');
      if (rawCode.length !== 6) {
        res.status(400).json({ error: 'Introduza o código de 6 dígitos enviado para o seu e-mail.' });
        return;
      }

      const record = activeOtpStore.get(authUser.uid);
      if (!record || Date.now() > record.expiresAt) {
        activeOtpStore.delete(authUser.uid);
        res.status(400).json({ error: 'Código expirado ou inexistente. Solicite um novo código.' });
        return;
      }

      if (record.attempts >= 5) {
        activeOtpStore.delete(authUser.uid);
        res.status(429).json({
          error: 'Limite de tentativas excedido. Solicite um novo código de verificação.',
        });
        return;
      }

      const expectedBuf = Buffer.from(record.codeHash, 'hex');
      const providedBuf = Buffer.from(hashOtpCode(authUser.uid, rawCode), 'hex');
      const matched =
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf);

      if (!matched) {
        record.attempts += 1;
        res.status(400).json({
          error: `Código incorrecto. Restam ${Math.max(0, 5 - record.attempts)} tentativa(s).`,
        });
        return;
      }

      activeOtpStore.delete(authUser.uid);
      res.json({ verified: true });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao validar o código 2FA.',
      });
    }
  });

  // =========================================================================
  // Legislation Library Extraction (SSRF-Hardened URL Fetch + DOCX/PDF/TXT)
  // =========================================================================
  function isPrivateOrBlockedIp(ip: string): boolean {
    const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
    const version = net.isIP(clean);
    if (version === 4) {
      const parts = clean.split('.').map(Number);
      if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }
    if (version === 6) {
      if (clean === '::1' || clean === '::') return true;
      if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
      if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
        return true; // Link-local
      }
      if (clean.startsWith('ff')) return true; // Multicast
      return false;
    }
    return true;
  }

  // =========================================================================
  // Hybrid Storage Proxy: Customer-Defined HTTPS / WebDAV / Webhook Endpoint
  // Strictly HTTPS-only + DNS SSRF-hardened. Auth headers are NEVER persisted.
  // =========================================================================
  async function validateCustomStorageUrl(rawUrl: unknown): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
    const candidate = cleanText(rawUrl, 400);
    if (!candidate) {
      return { ok: false, error: 'Indique um endereço HTTPS válido para o armazenamento remoto.' };
    }
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      return { ok: false, error: 'Formato de URL inválido.' };
    }
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Apenas endereços seguros HTTPS:// são permitidos.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return { ok: false, error: 'Endereços locais/internos não são permitidos por segurança.' };
    }
    if (isPrivateOrBlockedIp(host)) {
      return { ok: false, error: 'O endereço IP indicado não é público.' };
    }
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records.length) {
        return { ok: false, error: 'Não foi possível resolver o domínio do endpoint.' };
      }
      for (const rec of records) {
        if (isPrivateOrBlockedIp(rec.address)) {
          return { ok: false, error: 'O domínio resolve para uma rede privada/reservada (bloqueado).' };
        }
      }
    } catch {
      return { ok: false, error: 'Falha ao resolver DNS do servidor remoto.' };
    }
    return { ok: true, url: parsed };
  }

  function sanitizeOptionalAuthHeader(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 1024 || /[\r\n]/.test(trimmed)) return null;
    return trimmed;
  }

  app.post('/api/storage/custom-sync/test', async (req, res) => {
    const validated = await validateCustomStorageUrl(req.body?.endpointUrl);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }
    const authHeader = sanitizeOptionalAuthHeader(req.body?.authHeader);
    try {
      const headers: Record<string, string> = { Accept: 'application/json, */*' };
      if (authHeader) headers.Authorization = authHeader;
      const resp = await fetch(validated.url.toString(), {
        method: 'HEAD',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (resp.status === 405) {
        // Fallback to lightweight GET if server rejects HEAD
        const getResp = await fetch(validated.url.toString(), {
          method: 'GET',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
        res.json({
          ok: getResp.status < 500,
          status: getResp.status,
          message:
            getResp.status < 400
              ? `Ligação confirmada (HTTP ${getResp.status}).`
              : `Servidor acessível (HTTP ${getResp.status}). Verifique permissões/autenticação se necessário.`,
        });
        return;
      }
      res.json({
        ok: resp.status < 500,
        status: resp.status,
        message:
          resp.status < 400
            ? `Ligação confirmada (HTTP ${resp.status}).`
            : `Servidor acessível (HTTP ${resp.status}). Verifique permissões/autenticação se necessário.`,
      });
    } catch (err: unknown) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Não foi possível contactar o servidor remoto.',
      });
    }
  });

  app.post('/api/storage/custom-sync/push', async (req, res) => {
    const validated = await validateCustomStorageUrl(req.body?.endpointUrl);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }
    const payloadJson = typeof req.body?.payloadJson === 'string' ? req.body.payloadJson : '';
    if (!payloadJson || payloadJson.length > 18 * 1024 * 1024) {
      res.status(400).json({ ok: false, error: 'Snapshot inválido ou superior ao limite de 18 MB.' });
      return;
    }
    const method = req.body?.method === 'POST' ? 'POST' : 'PUT';
    const checksum = cleanText(req.body?.checksum, 128);
    const ownerId = cleanText(req.body?.ownerId, 128);
    const authHeader = sanitizeOptionalAuthHeader(req.body?.authHeader);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'X-LexxLabora-Checksum': checksum,
      'X-LexxLabora-Workspace': ownerId,
    };
    if (authHeader) headers.Authorization = authHeader;

    try {
      const resp = await fetch(validated.url.toString(), {
        method,
        headers,
        body: payloadJson,
        redirect: 'error',
        signal: AbortSignal.timeout(25_000),
      });
      if (!resp.ok) {
        res.status(502).json({
          ok: false,
          status: resp.status,
          error: `O servidor remoto recusou a gravação (HTTP ${resp.status}).`,
        });
        return;
      }
      res.json({
        ok: true,
        status: resp.status,
        message: `Snapshot sincronizado com sucesso no servidor remoto (HTTP ${resp.status}).`,
      });
    } catch (err: unknown) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao enviar snapshot para o servidor remoto.',
      });
    }
  });

  app.post('/api/storage/custom-sync/pull', async (req, res) => {
    const validated = await validateCustomStorageUrl(req.body?.endpointUrl);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }
    const authHeader = sanitizeOptionalAuthHeader(req.body?.authHeader);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (authHeader) headers.Authorization = authHeader;

    try {
      const resp = await fetch(validated.url.toString(), {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(25_000),
      });
      if (!resp.ok) {
        res.status(502).json({
          ok: false,
          status: resp.status,
          error: `Não foi possível ler dados do endpoint (HTTP ${resp.status}).`,
        });
        return;
      }
      const text = await resp.text();
      if (text.length > 20 * 1024 * 1024) {
        res.status(413).json({ ok: false, error: 'Ficheiro remoto excede o limite máximo de 20 MB.' });
        return;
      }
      JSON.parse(text);
      res.json({ ok: true, payloadJson: text });
    } catch (err: unknown) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Conteúdo remoto inválido ou inacessível.',
      });
    }
  });

  // =========================================================================
  // Client Custom SMTP Engine (AES-256-GCM Encrypted + SSRF-Hardened)
  // =========================================================================
  const SMTP_EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);
  const ALLOWED_CLIENT_SMTP_PORTS = new Set([25, 26, 465, 587, 2525, 2587]);
  const ALLOWED_CLIENT_ATTACHMENT_MIMES = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
  ]);

  function getSmtpEncryptionKey(): { key: Buffer; persistent: boolean } {
    const envSecret = (
      process.env.SMTP_ENCRYPTION_KEY ||
      process.env.SESSION_SECRET ||
      ''
    ).trim();
    if (envSecret) {
      return {
        key: crypto.createHash('sha256').update(envSecret, 'utf8').digest(),
        persistent: true,
      };
    }
    return {
      key: SMTP_EPHEMERAL_FALLBACK_KEY,
      persistent: false,
    };
  }

  function encryptSmtpPassword(plainText: string): string {
    const { key } = getSmtpEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  function decryptSmtpPassword(encoded: string): string {
    const parts = encoded.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new Error('Formato de credencial SMTP cifrada inválido.');
    }
    const [, ivHex, tagHex, ctHex] = parts;
    if (
      !/^[a-f0-9]{24}$/i.test(ivHex) ||
      !/^[a-f0-9]{32}$/i.test(tagHex) ||
      !/^[a-f0-9]+$/i.test(ctHex)
    ) {
      throw new Error('Estrutura da credencial SMTP cifrada inválida.');
    }
    const { key } = getSmtpEncryptionKey();
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(ctHex, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      throw new Error(
        'Não foi possível desencriptar a palavra-passe SMTP guardada. Reintroduza a palavra-passe nas Definições → E-mail & Remetente e guarde novamente.'
      );
    }
  }

  async function assertSafePublicSmtpHost(rawHost: string): Promise<string> {
    const host = rawHost.trim().toLowerCase();
    if (!host || host.length > 160) {
      throw new Error('Indique um servidor SMTP válido (ex.: smtp.office365.com ou mail.empresa.co.ao).');
    }
    if (net.isIP(host) !== 0) {
      throw new Error('Utilize o nome de domínio do servidor SMTP (endereços IP directos não são permitidos).');
    }
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.lan') ||
      host.endsWith('.home')
    ) {
      throw new Error('Servidores SMTP locais ou de rede privada não são permitidos.');
    }
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(host)) {
      throw new Error('Formato do servidor SMTP inválido. Verifique o nome de domínio.');
    }
    let resolved: Array<{ address: string; family: number }>;
    try {
      resolved = await dns.lookup(host, { all: true });
    } catch {
      throw new Error(`Não foi possível resolver o servidor SMTP «${host}». Verifique o endereço do servidor.`);
    }
    if (!resolved.length) {
      throw new Error(`Servidor SMTP «${host}» sem registos DNS válidos.`);
    }
    for (const addr of resolved) {
      if (isPrivateOrBlockedIp(addr.address)) {
        throw new Error('O servidor SMTP indicado aponta para um endereço de rede privada ou reservada.');
      }
    }
    return host;
  }

  interface StoredClientSmtpConfig {
    channel: 'gmail_oauth' | 'custom_smtp';
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    senderEmail: string;
    senderName: string;
    replyTo: string;
    encryptedPass: string;
    hasPassword: boolean;
    verifiedAt: string;
    updatedAtIso: string;
  }

  function toPublicClientEmailConfig(stored: StoredClientSmtpConfig) {
    return {
      channel: stored.channel,
      smtpHost: stored.smtpHost,
      smtpPort: stored.smtpPort,
      smtpSecure: stored.smtpSecure,
      smtpUser: stored.smtpUser,
      senderEmail: stored.senderEmail,
      senderName: stored.senderName,
      replyTo: stored.replyTo,
      hasPassword: Boolean(stored.encryptedPass),
      verifiedAt: stored.verifiedAt,
      updatedAtIso: stored.updatedAtIso,
    };
  }

  async function fetchWorkspaceEmailConfigFromFirestore(
    workspaceOwnerId: string,
    rawBearerToken: string
  ): Promise<StoredClientSmtpConfig | null> {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(workspaceOwnerId)) {
      throw new Error('Identificador de organização inválido.');
    }
    const projectId = encodeURIComponent(getFirebaseProjectId());
    const databaseId = encodeURIComponent(getFirebaseDatabaseId());
    const docUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/companySettings/${encodeURIComponent(workspaceOwnerId)}`;
    const resp = await fetch(docUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${rawBearerToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (resp.status === 404) {
      return null;
    }
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('Sem permissão para aceder à configuração de e-mail desta organização.');
    }
    if (!resp.ok) {
      throw new Error(`Falha ao ler configuração da empresa (HTTP ${resp.status}).`);
    }
    const docJson = (await resp.json().catch(() => ({}))) as {
      fields?: {
        emailSenderConfigJson?: { stringValue?: string };
      };
    };
    const rawJson = docJson.fields?.emailSenderConfigJson?.stringValue || '';
    if (!rawJson) return null;
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const rawPort = Number(parsed.smtpPort);
      const smtpPort = ALLOWED_CLIENT_SMTP_PORTS.has(rawPort) ? rawPort : 587;
      const encryptedPass = typeof parsed.encryptedPass === 'string' ? parsed.encryptedPass : '';
      return {
        channel: parsed.channel === 'custom_smtp' ? 'custom_smtp' : 'gmail_oauth',
        smtpHost: typeof parsed.smtpHost === 'string' ? parsed.smtpHost.trim().toLowerCase() : '',
        smtpPort,
        smtpSecure: typeof parsed.smtpSecure === 'boolean' ? parsed.smtpSecure : smtpPort === 465,
        smtpUser: typeof parsed.smtpUser === 'string' ? parsed.smtpUser.trim() : '',
        senderEmail: typeof parsed.senderEmail === 'string' ? parsed.senderEmail.trim().toLowerCase() : '',
        senderName: typeof parsed.senderName === 'string' ? parsed.senderName.trim() : '',
        replyTo: typeof parsed.replyTo === 'string' ? parsed.replyTo.trim().toLowerCase() : '',
        encryptedPass,
        hasPassword: Boolean(encryptedPass),
        verifiedAt: typeof parsed.verifiedAt === 'string' ? parsed.verifiedAt : '',
        updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : '',
      };
    } catch {
      return null;
    }
  }

  async function isAuthorizedWorkspaceEmailAdmin(
    workspaceOwnerId: string,
    authUser: VerifiedAuthUser,
    rawBearerToken: string
  ): Promise<boolean> {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(workspaceOwnerId)) return false;
    if (workspaceOwnerId === authUser.uid) return true;

    const cleanEmail = (authUser.email || '').trim().toLowerCase();
    if (!cleanEmail) return false;
    const emailKey = cleanEmail.replace(/[^a-z0-9]/g, '_');

    const projectId = encodeURIComponent(getFirebaseProjectId());
    const databaseId = encodeURIComponent(getFirebaseDatabaseId());
    const baseDocs = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents`;

    const fetchDocFields = async (docPath: string) => {
      try {
        const resp = await fetch(`${baseDocs}/${docPath}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${rawBearerToken}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(6_000),
        });
        if (!resp.ok) return null;
        const json = (await resp.json().catch(() => ({}))) as {
          fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
        };
        return json.fields || null;
      } catch {
        return null;
      }
    };

    const ownerFields = await fetchDocFields(
      `workspaceOwners/${encodeURIComponent(workspaceOwnerId)}`
    );
    if (ownerFields?.ownerEmail?.stringValue?.trim().toLowerCase() === cleanEmail) {
      return true;
    }

    const subFields = await fetchDocFields(
      `clientSubscriptions/${encodeURIComponent(emailKey)}`
    );
    if (subFields?.uid?.stringValue === workspaceOwnerId) {
      return true;
    }

    const memberFields = await fetchDocFields(
      `teamMembers/${encodeURIComponent(`${workspaceOwnerId}__${emailKey}`)}`
    );
    if (
      memberFields?.active?.booleanValue === true &&
      memberFields?.role?.stringValue === 'admin' &&
      memberFields?.adminLevel?.stringValue === 'superior'
    ) {
      return true;
    }

    return false;
  }

  function renderClientOutboundEmailHtml(params: {
    bodyText: string;
    companyName: string;
    senderEmail: string;
    ctaButtons?: Array<{ label: string; url: string; variant?: 'primary' | 'secondary' | 'danger' }>;
  }): string {
    const paragraphsHtml = params.bodyText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((rawLine) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return '<div style="height:8px;"></div>';
        if (/^-{3,}$/.test(line.trim())) {
          return '<hr style="border:none;border-top:1px solid #cbd5e1;margin:12px 0;" />';
        }
        const escaped = escapeEmailHtmlServer(line)
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/\*([^*]+)\*/g, '<em>$1</em>')
          .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 5px;border-radius:4px;font-family:monospace;font-size:13px;">$1</code>');
        return `<p style="margin:0 0 10px;line-height:1.65;">${escaped}</p>`;
      })
      .join('');

    const validButtons = (params.ctaButtons || [])
      .slice(0, 4)
      .map((btn) => {
        const safeUrl = sanitizeHttpActionUrl(btn?.url);
        const safeLabel = typeof btn?.label === 'string' ? btn.label.trim().slice(0, 80) : '';
        if (!safeUrl || !safeLabel) return null;
        return {
          label: safeLabel,
          url: safeUrl,
          variant: btn.variant || 'primary',
        };
      })
      .filter((b): b is { label: string; url: string; variant: 'primary' | 'secondary' | 'danger' } => b !== null);

    const ctaHtml =
      validButtons.length > 0
        ? `<div style="margin:22px 0 12px;padding:18px 20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
            <div style="margin-bottom:4px;">${validButtons
              .map((btn) => {
                const bg =
                  btn.variant === 'danger'
                    ? '#b91c1c'
                    : btn.variant === 'secondary'
                    ? '#ffffff'
                    : '#1e3a8a';
                const color = btn.variant === 'secondary' ? '#0f172a' : '#ffffff';
                const border =
                  btn.variant === 'secondary' ? '1px solid #cbd5e1' : `1px solid ${bg}`;
                return `<a href="${escapeEmailHtmlServer(btn.url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:6px 8px 6px 0;padding:12px 22px;background-color:${bg};color:${color};border:${border};border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">${escapeEmailHtmlServer(btn.label)}</a>`;
              })
              .join('')}</div>
            ${validButtons
              .map(
                (btn) =>
                  `<div style="margin-top:6px;font-size:11px;color:#64748b;word-break:break-all;">${escapeEmailHtmlServer(btn.label)}: <a href="${escapeEmailHtmlServer(btn.url)}" style="color:#1e3a8a;text-decoration:underline;">${escapeEmailHtmlServer(btn.url)}</a></div>`
              )
              .join('')}
          </div>`
        : '';

    return `<!doctype html>
<html lang="pt-AO">
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      <div style="background:#0f172a;color:#ffffff;padding:18px 24px;">
        <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;">${escapeEmailHtmlServer(params.companyName || 'Lexylabora')}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Notificação Oficial de Recursos Humanos · ${escapeEmailHtmlServer(params.senderEmail)}</div>
      </div>
      <div style="padding:24px;font-size:14px;color:#1e293b;">
        ${paragraphsHtml}
        ${ctaHtml}
      </div>
      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Enviado directamente por ${escapeEmailHtmlServer(params.companyName || 'Entidade Empregadora')} (${escapeEmailHtmlServer(params.senderEmail)}) via Lexylabora · Confidencial
      </div>
    </div>
  </body>
</html>`;
  }

  function sanitizeClientAttachmentName(name: string): string {
    const cleaned = name.replace(/[\r\n"/\\<>:*?|]/g, '_').trim();
    return (cleaned || 'documento.pdf').slice(0, 140);
  }

  function formatSmtpClientError(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err || '');
    const lower = raw.toLowerCase();
    if (lower.includes('535') || lower.includes('invalid login') || lower.includes('authentication')) {
      return 'Autenticação SMTP recusada pelo servidor. Verifique o utilizador e a palavra-passe (ou palavra-passe de aplicação).';
    }
    if (lower.includes('econnrefused') || lower.includes('etimedout') || lower.includes('timeout')) {
      return 'Não foi possível ligar ao servidor SMTP na porta indicada. Verifique o servidor, a porta e a opção SSL/TLS.';
    }
    if (lower.includes('wrong version number') || lower.includes('ssl') || lower.includes('tls')) {
      return 'Erro de negociação SSL/TLS. Experimente alternar SSL/TLS (porta 465 usa SSL/TLS activo; porta 587 usa STARTTLS com SSL directo desactivado).';
    }
    return raw || 'Falha na comunicação com o servidor SMTP.';
  }

  app.post('/api/client-email/prepare-config', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const rawBearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const authUser = await authenticateRequest(req);
      if (!authUser || !rawBearerToken) {
        res.status(401).json({ error: 'Sessão inválida. Inicie sessão novamente.' });
        return;
      }

      const workspaceOwnerId = cleanText(req.body?.workspaceOwnerId, 128);
      if (
        !workspaceOwnerId ||
        !(await isAuthorizedWorkspaceEmailAdmin(workspaceOwnerId, authUser, rawBearerToken))
      ) {
        res.status(403).json({
          error: 'Apenas o administrador titular ou superior da empresa pode alterar a configuração de e-mail remetente.',
        });
        return;
      }

      const channel: 'gmail_oauth' | 'custom_smtp' =
        req.body?.channel === 'custom_smtp' ? 'custom_smtp' : 'gmail_oauth';
      const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

      const existing = await fetchWorkspaceEmailConfigFromFirestore(
        workspaceOwnerId,
        rawBearerToken
      );

      const rawHost = cleanText(req.body?.smtpHost, 160).toLowerCase();
      const rawPort = Number(req.body?.smtpPort ?? existing?.smtpPort ?? 587);
      const smtpPort = ALLOWED_CLIENT_SMTP_PORTS.has(rawPort) ? rawPort : 587;
      const smtpSecure =
        typeof req.body?.smtpSecure === 'boolean' ? req.body.smtpSecure : smtpPort === 465;
      const smtpUser = cleanText(req.body?.smtpUser, 140).replace(/[\r\n]/g, '');
      const senderEmail = cleanText(req.body?.senderEmail, 140)
        .replace(/[\r\n]/g, '')
        .toLowerCase();
      const senderName = cleanText(req.body?.senderName, 120).replace(/[\r\n]/g, '');
      const replyTo = cleanText(req.body?.replyTo, 140).replace(/[\r\n]/g, '').toLowerCase();
      const newPassword =
        typeof req.body?.smtpPassword === 'string'
          ? req.body.smtpPassword.replace(/[\r\n]/g, '').slice(0, 240)
          : '';
      const clearPassword = Boolean(req.body?.clearPassword);
      const verifiedAt = cleanText(req.body?.verifiedAt, 40) || existing?.verifiedAt || '';

      if (replyTo && !emailRegex.test(replyTo)) {
        res.status(400).json({ error: 'O endereço de resposta (Reply-To) não é válido.' });
        return;
      }

      let safeHost = rawHost || existing?.smtpHost || '';
      if (channel === 'custom_smtp') {
        if (!ALLOWED_CLIENT_SMTP_PORTS.has(rawPort)) {
          res.status(400).json({
            error: 'Porta SMTP não suportada. Utilize 587, 465, 2525, 2587, 25 ou 26.',
          });
          return;
        }
        safeHost = await assertSafePublicSmtpHost(rawHost);
        if (!smtpUser) {
          res.status(400).json({ error: 'Indique o utilizador SMTP (normalmente o seu e-mail).' });
          return;
        }
        if (!senderEmail || !emailRegex.test(senderEmail)) {
          res.status(400).json({ error: 'Indique um endereço de e-mail remetente válido.' });
          return;
        }
      } else if (rawHost) {
        safeHost = await assertSafePublicSmtpHost(rawHost);
      }

      let encryptedPass = clearPassword ? '' : existing?.encryptedPass || '';
      if (newPassword) {
        encryptedPass = encryptSmtpPassword(newPassword);
      }

      if (channel === 'custom_smtp' && !encryptedPass) {
        res.status(400).json({
          error: 'Introduza a palavra-passe SMTP (ou palavra-passe de aplicação) para activar o envio via SMTP próprio.',
        });
        return;
      }

      const reqVerifiedAt = cleanText(req.body?.verifiedAt, 40);
      const effectiveVerifiedAt = clearPassword
        ? ''
        : reqVerifiedAt
          ? reqVerifiedAt
          : newPassword
            ? ''
            : existing?.verifiedAt || '';

      const stored: StoredClientSmtpConfig = {
        channel,
        smtpHost: safeHost,
        smtpPort,
        smtpSecure,
        smtpUser: smtpUser || existing?.smtpUser || '',
        senderEmail: senderEmail || existing?.senderEmail || '',
        senderName: senderName || existing?.senderName || '',
        replyTo,
        encryptedPass,
        hasPassword: Boolean(encryptedPass),
        verifiedAt: effectiveVerifiedAt,
        updatedAtIso: new Date().toISOString(),
      };

      const emailSenderConfigJson = JSON.stringify(stored);
      if (emailSenderConfigJson.length > 4000) {
        res.status(400).json({ error: 'Configuração de e-mail excede o limite de tamanho permitido.' });
        return;
      }

      const { persistent } = getSmtpEncryptionKey();
      res.json({
        emailSenderConfigJson,
        config: toPublicClientEmailConfig(stored),
        encryptionKeyPersistent: persistent,
      });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao preparar a configuração SMTP.',
      });
    }
  });

  app.post('/api/client-email/test', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const rawBearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const authUser = await authenticateRequest(req);
      if (!authUser || !rawBearerToken) {
        res.status(401).json({ error: 'Sessão inválida. Inicie sessão novamente.' });
        return;
      }

      const workspaceOwnerId = cleanText(req.body?.workspaceOwnerId, 128);
      if (
        !workspaceOwnerId ||
        !(await isAuthorizedWorkspaceEmailAdmin(workspaceOwnerId, authUser, rawBearerToken))
      ) {
        res.status(403).json({
          error: 'Apenas o administrador titular ou superior da empresa pode testar a ligação SMTP.',
        });
        return;
      }

      const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
      const rawHost = cleanText(req.body?.smtpHost, 160).toLowerCase();
      const rawPort = Number(req.body?.smtpPort ?? 587);
      if (!ALLOWED_CLIENT_SMTP_PORTS.has(rawPort)) {
        res.status(400).json({
          error: 'Porta SMTP não suportada. Utilize 587, 465, 2525, 2587, 25 ou 26.',
        });
        return;
      }
      const safeHost = await assertSafePublicSmtpHost(rawHost);
      const smtpSecure =
        typeof req.body?.smtpSecure === 'boolean' ? req.body.smtpSecure : rawPort === 465;
      const smtpUser = cleanText(req.body?.smtpUser, 140).replace(/[\r\n]/g, '');
      const senderEmail = cleanText(req.body?.senderEmail, 140)
        .replace(/[\r\n]/g, '')
        .toLowerCase();
      const senderName =
        cleanText(req.body?.senderName, 120).replace(/[\r\n"]/g, '') || 'Recursos Humanos';
      const replyTo = cleanText(req.body?.replyTo, 140).replace(/[\r\n]/g, '').toLowerCase();
      const sendTestTo = cleanText(req.body?.sendTestTo, 140).replace(/[\r\n]/g, '').toLowerCase();

      if (!smtpUser || !senderEmail || !emailRegex.test(senderEmail)) {
        res.status(400).json({
          error: 'Preencha um e-mail remetente e utilizador SMTP válidos antes de testar.',
        });
        return;
      }
      if (sendTestTo && !emailRegex.test(sendTestTo)) {
        res.status(400).json({ error: 'O endereço de destino do e-mail de teste não é válido.' });
        return;
      }

      let plainPass =
        typeof req.body?.smtpPassword === 'string'
          ? req.body.smtpPassword.replace(/[\r\n]/g, '').slice(0, 240)
          : '';
      if (!plainPass) {
        const existing = await fetchWorkspaceEmailConfigFromFirestore(
          workspaceOwnerId,
          rawBearerToken
        );
        if (!existing?.encryptedPass) {
          res.status(400).json({
            error: 'Introduza a palavra-passe SMTP para testar a ligação.',
          });
          return;
        }
        plainPass = decryptSmtpPassword(existing.encryptedPass);
      }

      const transporter = nodemailer.createTransport({
        host: safeHost,
        port: rawPort,
        secure: smtpSecure,
        auth: {
          user: smtpUser,
          pass: plainPass,
        },
        connectionTimeout: 12_000,
        greetingTimeout: 12_000,
        socketTimeout: 20_000,
      });

      await transporter.verify();
      const verifiedAt = new Date().toISOString();
      let testEmailSent = false;

      if (sendTestTo) {
        const testBody = [
          'Exmo(a). Administrador(a),',
          '',
          `Este e-mail confirma que a ligação **SMTP Próprio** da sua empresa foi autenticada com sucesso na plataforma **Lexylabora**.`,
          '',
          `**Remetente configurado:** ${senderName} <${senderEmail}>`,
          `**Servidor SMTP:** ${safeHost}:${rawPort} (${smtpSecure ? 'SSL/TLS' : 'STARTTLS'})`,
          '',
          'A partir deste momento, todos os documentos oficiais em PDF e notificações enviadas aos trabalhadores poderão sair directamente a partir deste endereço.',
        ].join('\n');

        await transporter.sendMail({
          from: `"${senderName}" <${senderEmail}>`,
          replyTo: replyTo && emailRegex.test(replyTo) ? replyTo : senderEmail,
          to: sendTestTo,
          subject: `[Teste SMTP Lexylabora] Ligação confirmada — ${senderEmail}`,
          text: testBody.replace(/\*\*/g, ''),
          html: renderClientOutboundEmailHtml({
            bodyText: testBody,
            companyName: senderName,
            senderEmail,
          }),
        });
        testEmailSent = true;
      }

      res.json({
        ok: true,
        verifiedAt,
        testEmailSent,
        message: testEmailSent
          ? `Ligação SMTP autenticada em ${safeHost}:${rawPort} e e-mail de teste enviado para ${sendTestTo}.`
          : `Ligação SMTP autenticada com sucesso em ${safeHost}:${rawPort} como ${senderEmail}.`,
      });
    } catch (err: unknown) {
      res.status(400).json({
        error: formatSmtpClientError(err),
      });
    }
  });

  app.post('/api/client-email/send', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const rawBearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const authUser = await authenticateRequest(req);
      if (!authUser || !rawBearerToken) {
        res.status(401).json({ error: 'Sessão inválida. Inicie sessão novamente.' });
        return;
      }

      const workspaceOwnerId = cleanText(req.body?.workspaceOwnerId, 128);
      if (!workspaceOwnerId) {
        res.status(400).json({ error: 'Organização não identificada para envio SMTP.' });
        return;
      }

      // Firestore Rules automatically enforce isOwnerOrMember(workspaceOwnerId) on this GET
      const stored = await fetchWorkspaceEmailConfigFromFirestore(workspaceOwnerId, rawBearerToken);
      if (!stored || !stored.smtpHost || !stored.smtpUser || !stored.senderEmail || !stored.encryptedPass) {
        res.status(400).json({
          error:
            'O SMTP próprio ainda não está configurado. Configure-o em Definições → E-mail & Remetente ou utilize o canal Gmail.',
        });
        return;
      }

      const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
      const toList = Array.isArray(req.body?.to)
        ? Array.from(
            new Set(
              req.body.to
                .map((e: unknown) =>
                  typeof e === 'string' ? e.replace(/[\r\n]/g, '').trim().toLowerCase() : ''
                )
                .filter((e: string) => emailRegex.test(e))
            )
          ).slice(0, 20)
        : [];

      if (toList.length === 0) {
        res.status(400).json({ error: 'Indique pelo menos um destinatário de e-mail válido.' });
        return;
      }

      const ccList = Array.isArray(req.body?.cc)
        ? Array.from(
            new Set(
              req.body.cc
                .map((e: unknown) =>
                  typeof e === 'string' ? e.replace(/[\r\n]/g, '').trim().toLowerCase() : ''
                )
                .filter((e: string) => emailRegex.test(e) && !toList.includes(e))
            )
          ).slice(0, 10)
        : [];

      const subject = cleanText(req.body?.subject, 240).replace(/[\r\n]/g, ' ');
      const bodyText = cleanText(req.body?.bodyText, 50_000);
      const companyName =
        cleanText(req.body?.companyName, 140).replace(/[\r\n"]/g, '') ||
        stored.senderName ||
        'Entidade Empregadora';
      const reqReplyTo = cleanText(req.body?.replyTo, 140).replace(/[\r\n]/g, '').toLowerCase();
      const effectiveReplyTo =
        reqReplyTo && emailRegex.test(reqReplyTo)
          ? reqReplyTo
          : stored.replyTo && emailRegex.test(stored.replyTo)
          ? stored.replyTo
          : stored.senderEmail;

      if (!subject || !bodyText) {
        res.status(400).json({ error: 'Preencha o assunto e a mensagem antes de enviar.' });
        return;
      }

      const safeHost = await assertSafePublicSmtpHost(stored.smtpHost);
      const plainPass = decryptSmtpPassword(stored.encryptedPass);

      const rawAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 5) : [];
      const mailAttachments: Array<{
        filename: string;
        content: Buffer;
        contentType: string;
      }> = [];
      for (const att of rawAttachments) {
        if (!att || typeof att !== 'object') continue;
        const filename = sanitizeClientAttachmentName(String(att.filename || 'documento.pdf'));
        const mimeType = ALLOWED_CLIENT_ATTACHMENT_MIMES.has(String(att.mimeType || ''))
          ? String(att.mimeType)
          : 'application/pdf';
        const contentBase64 = typeof att.contentBase64 === 'string' ? att.contentBase64.trim() : '';
        if (!contentBase64 || contentBase64.length > 14_000_000) continue;
        mailAttachments.push({
          filename,
          content: Buffer.from(contentBase64, 'base64'),
          contentType: mimeType,
        });
      }

      const ctaButtons = Array.isArray(req.body?.ctaButtons) ? req.body.ctaButtons : undefined;
      const fromName = (stored.senderName || companyName).replace(/[\r\n"]/g, '');

      const transporter = nodemailer.createTransport({
        host: safeHost,
        port: stored.smtpPort,
        secure: stored.smtpSecure,
        auth: {
          user: stored.smtpUser,
          pass: plainPass,
        },
        connectionTimeout: 12_000,
        greetingTimeout: 12_000,
        socketTimeout: 25_000,
      });

      const info = await transporter.sendMail({
        from: `"${fromName}" <${stored.senderEmail}>`,
        replyTo: effectiveReplyTo,
        to: toList.join(', '),
        ...(ccList.length > 0 ? { cc: ccList.join(', ') } : {}),
        subject,
        text: bodyText.replace(/\*\*/g, ''),
        html: renderClientOutboundEmailHtml({
          bodyText,
          companyName,
          senderEmail: stored.senderEmail,
          ctaButtons,
        }),
        attachments: mailAttachments.length > 0 ? mailAttachments : undefined,
      });

      res.json({
        id: info.messageId || 'sent',
        senderEmail: stored.senderEmail,
        channel: 'custom_smtp',
      });
    } catch (err: unknown) {
      res.status(400).json({
        error: formatSmtpClientError(err),
      });
    }
  });

  async function validatePublicLegislationUrl(rawUrl: string): Promise<URL> {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Apenas endereços http:// ou https:// são permitidos.');
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      throw new Error('Endereço de rede privada ou local não permitido.');
    }
    if (net.isIP(host)) {
      if (isPrivateOrBlockedIp(host)) {
        throw new Error('Endereço IP privado ou reservado não permitido.');
      }
      return parsed;
    }
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error('Não foi possível resolver o domínio indicado.');
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('O endereço resolve para uma rede privada bloqueada por segurança.');
      }
    }
    return parsed;
  }

  function stripHtmlToLegalText(html: string): { title: string; text: string } {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch
      ? titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 160)
      : '';
    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<\/(p|div|li|h1|h2|h3|h4|h5|h6|tr|section|article|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { title, text: cleaned.slice(0, 75_000) };
  }

  function decodeXmlEntities(xml: string): string {
    return xml
      .replace(/<\/w:p>/gi, '\n')
      .replace(/<w:br\s*\/?>/gi, '\n')
      .replace(/<w:tab\/>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractDocxXmlText(zipBuffer: Buffer): string {
    // Parse ZIP central directory to extract word/document.xml, headers, footers, footnotes & endnotes
    let eocdOffset = -1;
    for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65557); i--) {
      if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) return '';
    const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
    const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
    let pos = cdOffset;
    const end = Math.min(zipBuffer.length, cdOffset + cdSize);

    const mainParts: string[] = [];
    const auxiliaryParts: string[] = [];

    while (pos + 46 <= end) {
      if (zipBuffer.readUInt32LE(pos) !== 0x02014b50) break;
      const compressionMethod = zipBuffer.readUInt16LE(pos + 10);
      const compSize = zipBuffer.readUInt32LE(pos + 20);
      const nameLen = zipBuffer.readUInt16LE(pos + 28);
      const extraLen = zipBuffer.readUInt16LE(pos + 30);
      const commentLen = zipBuffer.readUInt16LE(pos + 32);
      const localHeaderOffset = zipBuffer.readUInt32LE(pos + 42);
      const entryName = zipBuffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

      const isMainDoc = entryName === 'word/document.xml';
      const isAuxiliary =
        /^word\/(header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(entryName);

      if ((isMainDoc || isAuxiliary) && localHeaderOffset + 30 <= zipBuffer.length) {
        try {
          const lhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
          const lhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
          const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
          const compressed = zipBuffer.subarray(dataStart, dataStart + compSize);
          const rawXml =
            compressionMethod === 0
              ? compressed.toString('utf8')
              : compressionMethod === 8
                ? zlib.inflateRawSync(compressed).toString('utf8')
                : '';
          const decoded = decodeXmlEntities(rawXml);
          if (decoded) {
            if (isMainDoc) mainParts.push(decoded);
            else auxiliaryParts.push(decoded);
          }
        } catch {
          // Ignore corrupted XML sub-entry and continue
        }
      }

      pos += 46 + nameLen + extraLen + commentLen;
    }

    return [...mainParts, ...auxiliaryParts]
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 75_000);
  }

  function stripRtfToLegalText(rtf: string): string {
    return rtf
      .replace(/\{\\\*\\[^}]+\}/g, ' ')
      .replace(/\\par\b|\\line\b/gi, '\n')
      .replace(/\\tab\b/gi, ' ')
      .replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) =>
        Buffer.from([parseInt(hex, 16)]).toString('latin1')
      )
      .replace(/\\u(-?\d+)\??/g, (_m, code) => {
        const num = parseInt(code, 10);
        return num >= 0 ? String.fromCharCode(num) : '';
      })
      .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
      .replace(/[{}]/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 75_000);
  }

  function extractLegacyDocText(buf: Buffer): { text: string; noisy: boolean } {
    const head = buf.subarray(0, Math.min(buf.length, 512)).toString('latin1').trimStart();

    // Case 1: Disguised HTML saved with .doc extension
    if (/^<(?:!doctype|html|head|body|meta|\?xml)/i.test(head)) {
      const parsed = stripHtmlToLegalText(buf.toString('utf8'));
      return { text: parsed.text.slice(0, 75_000), noisy: false };
    }

    // Case 2: RTF saved with .doc extension
    if (head.startsWith('{\\rtf')) {
      return { text: stripRtfToLegalText(buf.toString('latin1')), noisy: false };
    }

    // Case 3: Word 2007+ ZIP accidentally named .doc
    if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
      const docxText = extractDocxXmlText(buf);
      if (docxText) return { text: docxText, noisy: false };
    }

    // Case 4: Classic OLE2 binary Microsoft Word (.doc)
    // Extract UTF-16LE runs and Windows-1252 printable legal sequences
    const utf16Chunks: string[] = [];
    const extractUtf16Runs = (startOffset: number) => {
      let current = '';
      for (let i = startOffset; i + 1 < buf.length; i += 2) {
        const code = buf.readUInt16LE(i);
        const isValidChar =
          (code >= 0x20 && code <= 0x7e) ||
          (code >= 0x00a0 && code <= 0x024f) ||
          code === 0x2013 ||
          code === 0x2014 ||
          code === 0x201c ||
          code === 0x201d ||
          code === 0x2022 ||
          code === 0x000d ||
          code === 0x000a ||
          code === 0x0009;
        if (isValidChar) {
          current += code === 0x000d ? '\n' : String.fromCharCode(code);
        } else {
          if (current.trim().length >= 24 && /[a-zA-ZÀ-ÿ]{3,}/.test(current)) {
            utf16Chunks.push(current.trim());
          }
          current = '';
        }
      }
      if (current.trim().length >= 24 && /[a-zA-ZÀ-ÿ]{3,}/.test(current)) {
        utf16Chunks.push(current.trim());
      }
    };
    extractUtf16Runs(0);
    extractUtf16Runs(1);

    const latin1Raw = buf.toString('latin1');
    const latinMatches =
      latin1Raw.match(/[A-Za-zÀ-ÿ0-9ºª°.,;:()\-/«»"' \r\n\t]{32,}/g) || [];
    const cleanChunk = (s: string) =>
      s
        .replace(
          /\b(?:HYPERLINK|MERGEFORMAT|PAGEREF|TOC|Word\.Document|Microsoft Word|Normal\.dotm?|Times New Roman|Calibri|Arial|Cambria)\b/gi,
          ' '
        )
        .replace(/[\r\x0b\x0c]+/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    const filteredCandidates = [...utf16Chunks, ...latinMatches]
      .map(cleanChunk)
      .filter((c) => {
        if (c.length < 28) return false;
        const words = c.split(/\s+/).filter((w) => /[a-zA-ZÀ-ÿ]{2,}/.test(w));
        return words.length >= 4;
      });

    const seen = new Set<string>();
    const uniqueLines: string[] = [];
    for (const chunk of filteredCandidates) {
      const key = chunk.toLowerCase().slice(0, 120);
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueLines.push(chunk);
    }

    const joined = uniqueLines.join('\n\n').slice(0, 75_000);
    return { text: joined, noisy: true };
  }

  app.post('/api/legislation/extract', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Autenticação obrigatória.' });
        return;
      }

      const mode = cleanText(req.body?.mode, 20);
      if (mode === 'url') {
        const rawUrl = cleanText(req.body?.url, 500);
        if (!rawUrl) {
          res.status(400).json({ error: 'Indique um link válido (https://...).' });
          return;
        }
        const safeUrl = await validatePublicLegislationUrl(rawUrl);
        const resp = await fetch(safeUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'Lexylabora/1.0 (Legislation Indexer)',
            Accept: 'text/html, text/plain, application/pdf;q=0.8',
          },
          signal: AbortSignal.timeout(10_000),
        });

        if (resp.status >= 300 && resp.status < 400) {
          res.status(400).json({
            error: 'O link redirecciona para outro endereço. Cole o link directo final do diploma.',
          });
          return;
        }
        if (!resp.ok) {
          res.status(400).json({ error: `Não foi possível aceder ao link (HTTP ${resp.status}).` });
          return;
        }

        const cType = (resp.headers.get('content-type') || '').toLowerCase();
        const arrayBuf = await resp.arrayBuffer();
        if (arrayBuf.byteLength > 2_000_000) {
          res.status(413).json({ error: 'Conteúdo do link demasiado grande (máx. 2 MB).' });
          return;
        }

        const rawBuf = Buffer.from(arrayBuf);
        if (cType.includes('text/html')) {
          const parsed = stripHtmlToLegalText(rawBuf.toString('utf8'));
          res.json({ title: parsed.title, text: parsed.text });
          return;
        }
        if (cType.includes('text/plain') || cType.includes('text/markdown')) {
          res.json({ title: '', text: rawBuf.toString('utf8').trim().slice(0, 75_000) });
          return;
        }
        res.json({
          title: '',
          text: '',
          note: 'Link guardado. Para ficheiros binários/PDF remotos, descarregue e carregue como anexo ou cole os artigos principais.',
        });
        return;
      }

      if (mode === 'file') {
        const fileName = cleanText(req.body?.fileName, 180);
        const mimeType = cleanText(req.body?.mimeType, 100).toLowerCase();
        const fileBase64 = cleanText(req.body?.fileBase64, 9_000_000);
        if (!fileBase64) {
          res.status(400).json({ error: 'Ficheiro vazio.' });
          return;
        }
        const buf = Buffer.from(fileBase64, 'base64');
        if (buf.length > 6_000_000) {
          res.status(413).json({ error: 'Ficheiro excede o limite de 6 MB.' });
          return;
        }

        const lowerName = fileName.toLowerCase();
        if (
          lowerName.endsWith('.txt') ||
          lowerName.endsWith('.md') ||
          lowerName.endsWith('.csv') ||
          lowerName.endsWith('.json') ||
          mimeType.startsWith('text/plain')
        ) {
          res.json({ text: buf.toString('utf8').trim().slice(0, 75_000) });
          return;
        }
        if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || mimeType.includes('html')) {
          const parsed = stripHtmlToLegalText(buf.toString('utf8'));
          res.json({ title: parsed.title, text: parsed.text });
          return;
        }
        if (
          lowerName.endsWith('.docx') ||
          mimeType.includes('wordprocessingml.document')
        ) {
          const extracted = extractDocxXmlText(buf);
          res.json({ text: extracted });
          return;
        }
        if (
          lowerName.endsWith('.doc') ||
          mimeType === 'application/msword' ||
          mimeType.includes('msword')
        ) {
          const { text: roughDocText, noisy } = extractLegacyDocText(buf);
          if (noisy && roughDocText && process.env.GEMINI_API_KEY) {
            try {
              const ai = getAiClient();
              const aiResp = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `O texto abaixo foi extraído de um ficheiro Microsoft Word (.doc) contendo legislação ou normas internas. Remove resíduos binários ou códigos de campo mantendo integralmente todos os capítulos, artigos, números e texto legal fielmente organizados:\n\n${roughDocText.slice(0, 65_000)}`,
                      },
                    ],
                  },
                ],
              });
              const cleanedDoc = (aiResp.text || '').trim().slice(0, 75_000);
              if (cleanedDoc) {
                res.json({ text: cleanedDoc });
                return;
              }
            } catch {
              // Fall back to direct heuristic extraction
            }
          }
          res.json({ text: roughDocText });
          return;
        }
        if (lowerName.endsWith('.pdf') || mimeType.includes('pdf')) {
          if (process.env.GEMINI_API_KEY) {
            try {
              const ai = getAiClient();
              const aiResp = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        inlineData: {
                          mimeType: 'application/pdf',
                          data: buf.toString('base64'),
                        },
                      },
                      {
                        text: 'Extrai integralmente o texto legal deste documento PDF de forma fiel e organizada, preservando títulos, capítulos, secções, alíneas e números de artigos (ex.: Artigo 85.º, Art. 282.º). Devolve apenas o texto extraído, sem comentários adicionais.',
                      },
                    ],
                  },
                ],
              });
              const extracted = (aiResp.text || '').trim().slice(0, 75_000);
              if (extracted) {
                res.json({ text: extracted });
                return;
              }
            } catch {
              // Fall through to best-effort ASCII/Latin1 stream extraction
            }
          }
          // Best-effort offline PDF text fallback
          const latin = buf.toString('latin1');
          const matches = latin.match(/\(([^()]{4,240})\)/g) || [];
          const rough = matches
            .map((m) => m.slice(1, -1).replace(/\\[nrt]/g, ' '))
            .filter((s) => /[a-zA-ZÀ-ÿ]{3,}/.test(s))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 75_000);
          res.json({ text: rough });
          return;
        }

        res.status(400).json({
          error: 'Formato não suportado. Utilize PDF, DOC, DOCX, TXT, MD ou HTML.',
        });
        return;
      }

      res.status(400).json({ error: 'Modo de extracção inválido.' });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao processar fonte de legislação.',
      });
    }
  });

  // =========================================================================
  // LOCAL-FIRST PRIVATE AI PROXY (Ollama / llama.cpp / Local Whisper ASR)
  // Strictly local/private network endpoints — ZERO external cloud LLM calls.
  // =========================================================================
  function validateLocalInferenceUrl(rawUrl: string): { ok: boolean; url?: URL; error?: string } {
    try {
      const parsed = new URL((rawUrl || '').trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: 'Apenas protocolos HTTP ou HTTPS são permitidos.' };
      }
      const host = parsed.hostname.toLowerCase();
      // Block cloud metadata & link-local addresses
      if (host.startsWith('169.254.') || host === 'metadata.google.internal') {
        return { ok: false, error: 'Endereço de metadados bloqueado por segurança.' };
      }
      // Explicitly block external cloud AI APIs to guarantee technological independence
      if (
        host.includes('googleapis.com') ||
        host.includes('openai.com') ||
        host.includes('anthropic.com') ||
        host.includes('groq.com') ||
        host.includes('openrouter.ai') ||
        host.includes('mistral.ai')
      ) {
        return {
          ok: false,
          error:
            'Bloqueado pela política de independência tecnológica: o motor local não pode encaminhar documentos para APIs externas.',
        };
      }
      const isLocalOrPrivate =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === 'host.docker.internal' ||
        host.endsWith('.local') ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host);

      const allowedHostsEnv = (process.env.LOCAL_AI_ALLOWED_HOSTS || '')
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean);

      if (!isLocalOrPrivate && !allowedHostsEnv.includes(host)) {
        return {
          ok: false,
          error:
            'Apenas servidores locais (localhost / 127.0.0.1 / rede privada LAN ou host em LOCAL_AI_ALLOWED_HOSTS) são autorizados para inferência privada.',
        };
      }
      return { ok: true, url: parsed };
    } catch {
      return { ok: false, error: 'URL do servidor local inválida.' };
    }
  }

  app.post('/api/local-ai/health', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
        return;
      }

      const provider = cleanText(req.body?.provider, 30);
      const endpointUrl = cleanText(req.body?.endpointUrl, 300) || 'http://127.0.0.1:11434';
      const modelName = cleanText(req.body?.modelName, 120);

      const check = validateLocalInferenceUrl(endpointUrl);
      if (!check.ok || !check.url) {
        res.status(400).json({ ok: false, error: check.error });
        return;
      }

      const base = check.url.origin;
      const targetPath = provider === 'llama_cpp' ? '/v1/models' : '/api/tags';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);

      try {
        const upstream = await fetch(`${base}${targetPath}`, {
          method: 'GET',
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!upstream.ok) {
          res.status(502).json({
            ok: false,
            error: `Servidor local ${provider} respondeu com HTTP ${upstream.status}. Nenhum dado foi enviado externamente.`,
          });
          return;
        }

        const payload = (await upstream.json().catch(() => ({}))) as {
          models?: Array<{ name?: string }>;
          data?: Array<{ id?: string }>;
        };
        const availableModels =
          provider === 'llama_cpp'
            ? (payload.data || []).map((m) => String(m.id || '')).filter(Boolean)
            : (payload.models || []).map((m) => String(m.name || '')).filter(Boolean);

        res.json({
          ok: true,
          provider,
          availableModels,
          activeModel: modelName || availableModels[0] || '',
          message: `Servidor local ${provider} activo em ${base} (${availableModels.length} modelo(s) detectado(s)).`,
        });
      } catch {
        clearTimeout(timer);
        res.status(503).json({
          ok: false,
          error: `Nenhum serviço ${provider} a escutar em ${base}. Inicie o daemon local (ex.: "ollama serve") na máquina/servidor privado. Nenhum documento foi enviado externamente.`,
        });
      }
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao verificar o servidor local de IA.',
      });
    }
  });

  app.post('/api/local-ai/generate', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Sessão não autenticada.' });
        return;
      }

      const provider = cleanText(req.body?.provider, 30);
      const endpointUrl = cleanText(req.body?.endpointUrl, 300) || 'http://127.0.0.1:11434';
      const modelName = cleanText(req.body?.modelName, 120) || 'qwen2.5:7b-instruct';
      const systemPrompt = cleanText(req.body?.systemPrompt, 8000);
      const userPrompt = cleanText(req.body?.userPrompt, 35000);
      const temperature = Math.min(0.6, Math.max(0, Number(req.body?.temperature) || 0.15));
      const maxTokens = Math.min(4096, Math.max(256, Number(req.body?.maxTokens) || 2200));

      if (!userPrompt) {
        res.status(400).json({ error: 'Prompt vazio para inferência local.' });
        return;
      }

      const check = validateLocalInferenceUrl(endpointUrl);
      if (!check.ok || !check.url) {
        res.status(400).json({ error: check.error });
        return;
      }

      const base = check.url.origin;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60_000);

      try {
        if (provider === 'llama_cpp') {
          const upstream = await fetch(`${base}/v1/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              model: modelName,
              temperature,
              max_tokens: maxTokens,
              stream: false,
              messages: [
                ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
                { role: 'user', content: userPrompt },
              ],
            }),
          });
          clearTimeout(timer);
          if (!upstream.ok) {
            res.status(502).json({
              error: `Servidor llama.cpp retornou HTTP ${upstream.status}. Nenhum dado foi enviado para serviços externos.`,
            });
            return;
          }
          const data = (await upstream.json().catch(() => ({}))) as {
            choices?: Array<{ message?: { content?: string } }>;
            model?: string;
          };
          const text = String(data?.choices?.[0]?.message?.content || '').trim();
          if (!text) {
            res.status(502).json({ error: 'Resposta vazia do servidor llama.cpp.' });
            return;
          }
          res.json({ text, model: data.model || modelName });
          return;
        }

        // Default: Ollama native /api/chat
        const upstream = await fetch(`${base}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: modelName,
            stream: false,
            options: { temperature, num_predict: maxTokens },
            messages: [
              ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        clearTimeout(timer);
        if (!upstream.ok) {
          res.status(502).json({
            error: `Servidor Ollama retornou HTTP ${upstream.status}. Verifique se o modelo "${modelName}" está instalado ("ollama pull ${modelName}").`,
          });
          return;
        }
        const data = (await upstream.json().catch(() => ({}))) as {
          message?: { content?: string };
          model?: string;
        };
        const text = String(data?.message?.content || '').trim();
        if (!text) {
          res.status(502).json({ error: 'Resposta vazia do servidor Ollama.' });
          return;
        }
        res.json({ text, model: data.model || modelName });
      } catch {
        clearTimeout(timer);
        res.status(503).json({
          error: `Servidor local ${provider} indisponível em ${base}. Por segurança, a aplicação NÃO recorreu a APIs externas.`,
        });
      }
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro interno no proxy de IA local.',
      });
    }
  });

  app.post('/api/local-ai/transcribe-whisper', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Sessão não autenticada.' });
        return;
      }

      const whisperEndpointUrl =
        cleanText(req.body?.whisperEndpointUrl, 300) || 'http://127.0.0.1:9000/asr';
      const whisperModel = cleanText(req.body?.whisperModel, 80) || 'whisper-medium';
      const audioBase64 = cleanText(req.body?.audioBase64, 15_000_000);
      const mimeType = cleanText(req.body?.mimeType, 80) || 'audio/webm';
      const fileName = cleanText(req.body?.fileName, 120) || 'audio.webm';

      if (!audioBase64) {
        res.status(400).json({ error: 'Ficheiro de áudio em falta.' });
        return;
      }

      const check = validateLocalInferenceUrl(whisperEndpointUrl);
      if (!check.ok || !check.url) {
        res.status(400).json({ error: check.error });
        return;
      }

      const audioBuffer = Buffer.from(audioBase64, 'base64');
      const formData = new FormData();
      const blob = new Blob([audioBuffer], { type: mimeType });
      // Support both whisper-asr-webservice (audio_file) and OpenAI-compatible local faster-whisper (file)
      const isOpenAiCompat = check.url.pathname.includes('/transcriptions');
      formData.append(isOpenAiCompat ? 'file' : 'audio_file', blob, fileName);
      if (isOpenAiCompat) {
        formData.append('model', whisperModel);
        formData.append('language', 'pt');
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45_000);

      try {
        const upstream = await fetch(check.url.toString(), {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!upstream.ok) {
          res.status(502).json({
            error: `Servidor local Whisper respondeu HTTP ${upstream.status}. Nenhum áudio foi enviado externamente.`,
          });
          return;
        }
        const contentType = upstream.headers.get('content-type') || '';
        let transcript = '';
        if (contentType.includes('application/json')) {
          const j = (await upstream.json().catch(() => ({}))) as { text?: string };
          transcript = String(j.text || '').trim();
        } else {
          transcript = (await upstream.text()).trim();
        }
        res.json({ transcript });
      } catch {
        clearTimeout(timer);
        res.status(503).json({
          error: `Servidor local Whisper inacessível em ${check.url.toString()}. Nenhum áudio foi enviado para APIs externas.`,
        });
      }
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro na transcrição local Whisper.',
      });
    }
  });

  // Authenticated, SSRF-hardened contextual public web research endpoint for the Offline System
  // Only queries strictly allowlisted public reference APIs (Wikipedia MediaWiki & DuckDuckGo Instant Answer).
  // Never forwards user documents or sensitive personal data to external LLM providers.
  app.post('/api/offline-engine/web-research', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authUser = await authenticateRequest(req);
      if (!authUser) {
        res.status(401).json({ error: 'Sessão não autenticada.' });
        return;
      }

      const rawQuery = cleanText(req.body?.query, 240)
        .replace(/[\r\n\t]+/g, ' ')
        .trim();
      const rawLang = cleanText(req.body?.language, 10) || 'pt-ao';
      const wikiLang =
        rawLang === 'pt-ao'
          ? 'pt'
          : ['pt', 'en', 'fr', 'es'].includes(rawLang)
            ? rawLang
            : 'pt';

      if (!rawQuery || rawQuery.length < 3) {
        res.json({ online: true, query: rawQuery, findings: [] });
        return;
      }

      const stripHtml = (input: string) =>
        String(input || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&#039;|&apos;/g, "'")
          .replace(/\s+/g, ' ')
          .trim();

      const findings: Array<{ title: string; source: string; url: string; excerpt: string }> = [];

      // 1. Wikipedia MediaWiki Search API (allowlisted host)
      const wikiUrl = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        rawQuery
      )}&srlimit=3&format=json&utf8=1`;

      // 2. DuckDuckGo Instant Answer JSON API (allowlisted host)
      const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(
        rawQuery
      )}&format=json&no_html=1&skip_disambig=1`;

      const [wikiOutcome, ddgOutcome] = await Promise.allSettled([
        fetch(wikiUrl, {
          headers: { 'User-Agent': 'Lexylabora/1.0 (Offline Legal Research Grounding)' },
          signal: AbortSignal.timeout(4000),
        }).then(async (r) => (r.ok ? r.json() : null)),
        fetch(ddgUrl, {
          headers: { 'User-Agent': 'Lexylabora/1.0 (Offline Legal Research Grounding)' },
          signal: AbortSignal.timeout(4000),
        }).then(async (r) => (r.ok ? r.json() : null)),
      ]);

      if (wikiOutcome.status === 'fulfilled' && wikiOutcome.value) {
        const wikiData = wikiOutcome.value as {
          query?: { search?: Array<{ title?: string; snippet?: string; pageid?: number }> };
        };
        for (const item of (wikiData.query?.search ?? []).slice(0, 3)) {
          const title = stripHtml(item.title || '');
          const excerpt = stripHtml(item.snippet || '').slice(0, 340);
          if (title && excerpt) {
            findings.push({
              title,
              source: `Wikipedia (${wikiLang.toUpperCase()})`,
              url: item.pageid
                ? `https://${wikiLang}.wikipedia.org/?curid=${encodeURIComponent(String(item.pageid))}`
                : `https://${wikiLang}.wikipedia.org/`,
              excerpt,
            });
          }
        }
      }

      if (ddgOutcome.status === 'fulfilled' && ddgOutcome.value) {
        const ddgData = ddgOutcome.value as {
          Heading?: string;
          AbstractText?: string;
          AbstractURL?: string;
          AbstractSource?: string;
          RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
        };
        const absText = stripHtml(ddgData.AbstractText || '').slice(0, 360);
        if (absText) {
          findings.push({
            title: stripHtml(ddgData.Heading || rawQuery),
            source: stripHtml(ddgData.AbstractSource || 'Referência Web Pública'),
            url:
              typeof ddgData.AbstractURL === 'string' && /^https:\/\//i.test(ddgData.AbstractURL)
                ? ddgData.AbstractURL
                : '',
            excerpt: absText,
          });
        } else if (Array.isArray(ddgData.RelatedTopics)) {
          for (const topic of ddgData.RelatedTopics.slice(0, 2)) {
            const text = stripHtml(topic?.Text || '').slice(0, 300);
            if (text && findings.length < 4) {
              findings.push({
                title: text.split(' - ')[0]?.slice(0, 90) || 'Referência Contextual',
                source: 'Referência Web Pública',
                url:
                  typeof topic?.FirstURL === 'string' && /^https:\/\//i.test(topic.FirstURL)
                    ? topic.FirstURL
                    : '',
                excerpt: text,
              });
            }
          }
        }
      }

      res.json({
        online: true,
        query: rawQuery,
        findings: findings.slice(0, 4),
      });
    } catch {
      res.json({ online: false, query: '', findings: [] });
    }
  });

  // =========================================================================
  // Background Web Push Notifications (Chrome / Edge / Safari / PWA)
  // Enables OS-level native push alerts for Admins & Hierarchical Superiors
  // even when Lexylabora is minimized or completely closed.
  // =========================================================================
  const WEB_PUSH_STORE_PATH = path.resolve(__dirname, '.data', 'web-push-store.json');

  interface StoredWebPushSubscription {
    id: string;
    ownerId: string;
    email: string;
    role: 'admin' | 'superior' | 'team_manager';
    portal: 'hr' | 'worker';
    portalKey: string;
    endpoint: string;
    subscription: {
      endpoint: string;
      expirationTime?: number | null;
      keys: {
        p256dh: string;
        auth: string;
      };
    };
    updatedAtIso: string;
  }

  interface WebPushStoreFile {
    vapidKeys?: {
      publicKey: string;
      privateKey: string;
    };
    subscriptions: StoredWebPushSubscription[];
  }

  function readWebPushStore(): WebPushStoreFile {
    try {
      if (!fs.existsSync(WEB_PUSH_STORE_PATH)) {
        return { subscriptions: [] };
      }
      const raw = fs.readFileSync(WEB_PUSH_STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<WebPushStoreFile>;
      return {
        vapidKeys:
          parsed.vapidKeys?.publicKey && parsed.vapidKeys?.privateKey
            ? {
                publicKey: String(parsed.vapidKeys.publicKey),
                privateKey: String(parsed.vapidKeys.privateKey),
              }
            : undefined,
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      };
    } catch {
      return { subscriptions: [] };
    }
  }

  function writeWebPushStore(store: WebPushStoreFile): void {
    try {
      const dir = path.dirname(WEB_PUSH_STORE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const trimmed: WebPushStoreFile = {
        vapidKeys: store.vapidKeys,
        subscriptions: (store.subscriptions || []).slice(-600),
      };
      fs.writeFileSync(WEB_PUSH_STORE_PATH, JSON.stringify(trimmed, null, 2), 'utf-8');
    } catch (err) {
      console.error('[web-push] Failed to persist store:', err instanceof Error ? err.message : err);
    }
  }

  function resolveServerVapidConfig(): { publicKey: string; privateKey: string; subject: string } {
    const envPublic = cleanText(process.env.VAPID_PUBLIC_KEY, 256);
    const envPrivate = cleanText(process.env.VAPID_PRIVATE_KEY, 256);
    const envSubject = cleanText(process.env.VAPID_SUBJECT, 160);
    const subject =
      envSubject && (envSubject.startsWith('mailto:') || envSubject.startsWith('https://'))
        ? envSubject
        : 'mailto:lexlabora.ao@gmail.com';

    if (envPublic && envPrivate) {
      return { publicKey: envPublic, privateKey: envPrivate, subject };
    }

    const store = readWebPushStore();
    if (store.vapidKeys?.publicKey && store.vapidKeys?.privateKey) {
      return {
        publicKey: store.vapidKeys.publicKey,
        privateKey: store.vapidKeys.privateKey,
        subject,
      };
    }

    const generated = webpush.generateVAPIDKeys();
    writeWebPushStore({
      vapidKeys: generated,
      subscriptions: store.subscriptions || [],
    });
    return {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
    };
  }

  let vapidReady = false;
  let cachedPublicVapidKey = '';
  try {
    const vapidCfg = resolveServerVapidConfig();
    webpush.setVapidDetails(vapidCfg.subject, vapidCfg.publicKey, vapidCfg.privateKey);
    cachedPublicVapidKey = vapidCfg.publicKey;
    vapidReady = Boolean(vapidCfg.publicKey && vapidCfg.privateKey);
  } catch (err) {
    console.warn('[web-push] Disabled due to VAPID init error:', err instanceof Error ? err.message : err);
  }

  const pushBurstCache = new Map<string, number>();

  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      enabled: vapidReady,
      publicKey: cachedPublicVapidKey,
    });
  });

  app.post('/api/push/subscribe', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isTrustedSameOriginRequest(req)) {
      res.status(403).json({ error: 'Origem não autorizada.' });
      return;
    }
    if (!vapidReady) {
      res.status(503).json({ error: 'Serviço Web Push indisponível.' });
      return;
    }

    const ownerId = cleanText(req.body?.ownerId, 128);
    const rawRole = cleanText(req.body?.role, 32);
    const rawPortal = cleanText(req.body?.portal, 16);
    const portalKey = cleanText(req.body?.portalKey, 128);
    let subscriberEmail = cleanText(req.body?.email, 160).toLowerCase();

    if (!ownerId || !/^[a-zA-Z0-9_-]{3,128}$/.test(ownerId)) {
      res.status(400).json({ error: 'Identificador de organização inválido.' });
      return;
    }

    const role: StoredWebPushSubscription['role'] =
      rawRole === 'team_manager'
        ? 'team_manager'
        : rawRole === 'superior'
          ? 'superior'
          : 'admin';
    const portal: StoredWebPushSubscription['portal'] = rawPortal === 'worker' ? 'worker' : 'hr';

    if (portal === 'hr') {
      try {
        const authUser = await authenticateRequest(req);
        if (!authUser) {
          res.status(401).json({ error: 'Autenticação necessária para subscrever alertas.' });
          return;
        }
        subscriberEmail = authUser.email;
      } catch (err) {
        res.status(401).json({
          error: err instanceof Error ? err.message : 'Sessão inválida.',
        });
        return;
      }
    } else if (!portalKey || !/^[a-zA-Z0-9_-]{12,128}$/.test(portalKey)) {
      res.status(400).json({ error: 'Portal de trabalhador inválido.' });
      return;
    }

    const rawSub = req.body?.subscription as
      | {
          endpoint?: unknown;
          expirationTime?: unknown;
          keys?: { p256dh?: unknown; auth?: unknown };
        }
      | undefined;
    const endpoint = cleanText(rawSub?.endpoint, 1024);
    const p256dh = cleanText(rawSub?.keys?.p256dh, 300);
    const authKey = cleanText(rawSub?.keys?.auth, 200);

    if (
      !endpoint ||
      !isSafeHttpsGatewayUrl(endpoint) ||
      !/^[A-Za-z0-9_=-]{16,300}$/.test(p256dh) ||
      !/^[A-Za-z0-9_=-]{10,200}$/.test(authKey)
    ) {
      res.status(400).json({ error: 'Subscrição Web Push inválida.' });
      return;
    }

    const expirationTime =
      typeof rawSub?.expirationTime === 'number' && Number.isFinite(rawSub.expirationTime)
        ? rawSub.expirationTime
        : null;

    const store = readWebPushStore();
    const nextEntry: StoredWebPushSubscription = {
      id: crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24),
      ownerId,
      email: subscriberEmail,
      role,
      portal,
      portalKey,
      endpoint,
      subscription: {
        endpoint,
        expirationTime,
        keys: { p256dh, auth: authKey },
      },
      updatedAtIso: new Date().toISOString(),
    };

    const filtered = store.subscriptions.filter((s) => s.endpoint !== endpoint);
    filtered.push(nextEntry);
    writeWebPushStore({
      vapidKeys: store.vapidKeys,
      subscriptions: filtered,
    });

    res.json({ subscribed: true });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isTrustedSameOriginRequest(req)) {
      res.status(403).json({ error: 'Origem não autorizada.' });
      return;
    }
    const endpoint = cleanText(req.body?.endpoint, 1024);
    if (!endpoint) {
      res.json({ removed: 0 });
      return;
    }
    const store = readWebPushStore();
    const next = store.subscriptions.filter((s) => s.endpoint !== endpoint);
    if (next.length !== store.subscriptions.length) {
      writeWebPushStore({
        vapidKeys: store.vapidKeys,
        subscriptions: next,
      });
    }
    res.json({ removed: store.subscriptions.length - next.length });
  });

  app.post('/api/push/notify-workspace', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isTrustedSameOriginRequest(req)) {
      res.status(403).json({ error: 'Origem não autorizada.' });
      return;
    }
    if (!vapidReady) {
      res.json({ sent: 0, matched: 0, removed: 0 });
      return;
    }

    const ownerId = cleanText(req.body?.ownerId, 128);
    const title = cleanText(req.body?.title, 160);
    const body = cleanText(req.body?.body, 400);
    const tag = cleanText(req.body?.tag, 96) || `lexlabora-bg-${Date.now()}`;
    const rawSection = cleanText(req.body?.section, 40);
    const section = /^[a-zA-Z0-9_]{1,40}$/.test(rawSection) ? rawSection : 'portal_trabalhador';
    const rawHubTab = cleanText(req.body?.hubTab, 40);
    const hubTab = /^[a-zA-Z0-9_]{1,40}$/.test(rawHubTab) ? rawHubTab : null;
    const rawPd = cleanText(req.body?.pd, 64);
    const processId = /^[a-zA-Z0-9_-]{1,64}$/.test(rawPd) ? rawPd : null;

    if (!ownerId || !/^[a-zA-Z0-9_-]{3,128}$/.test(ownerId) || !title || !body) {
      res.status(400).json({ error: 'Dados insuficientes para notificação push.' });
      return;
    }

    const burstKey = `${ownerId}::${tag}`;
    const now = Date.now();
    const lastSent = pushBurstCache.get(burstKey);
    if (lastSent && now - lastSent < 5000) {
      res.json({ sent: 0, deduplicated: true });
      return;
    }
    pushBurstCache.set(burstKey, now);
    if (pushBurstCache.size > 400) {
      for (const [k, ts] of pushBurstCache.entries()) {
        if (now - ts > 60_000) pushBurstCache.delete(k);
      }
    }

    const requestedRoles = Array.isArray(req.body?.targetRoles)
      ? (req.body.targetRoles as unknown[])
          .filter(
            (r): r is StoredWebPushSubscription['role'] =>
              r === 'admin' || r === 'superior' || r === 'team_manager'
          )
      : [];
    const allowedRoles = new Set<StoredWebPushSubscription['role']>(
      requestedRoles.length > 0 ? requestedRoles : ['admin', 'superior']
    );

    const store = readWebPushStore();
    const targets = store.subscriptions.filter(
      (sub) => sub.ownerId === ownerId && allowedRoles.has(sub.role)
    );

    if (targets.length === 0) {
      res.json({ sent: 0, matched: 0, removed: 0 });
      return;
    }

    const expiredEndpoints = new Set<string>();
    let sent = 0;

    await Promise.all(
      targets.map(async (sub) => {
        const payload = JSON.stringify({
          title,
          body,
          tag,
          renotify: true,
          data: {
            portal: sub.portal,
            section,
            hubTab,
            processId,
            workerTab: sub.portal === 'worker' ? 'equipa' : undefined,
          },
        });
        try {
          await webpush.sendNotification(sub.subscription, payload, {
            TTL: 86400,
            urgency: 'high',
          });
          sent += 1;
        } catch (err: unknown) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            expiredEndpoints.add(sub.endpoint);
          }
        }
      })
    );

    if (expiredEndpoints.size > 0) {
      writeWebPushStore({
        vapidKeys: store.vapidKeys,
        subscriptions: store.subscriptions.filter((s) => !expiredEndpoints.has(s.endpoint)),
      });
    }

    res.json({
      sent,
      matched: targets.length,
      removed: expiredEndpoints.size,
    });
  });

  const httpServer = http.createServer(app);

  const getCanonicalPwaRedirect = (req: express.Request): string | null => {
    if (req.method !== 'GET') return null;
    const rawPath = req.path || '/';
    const lowerPath = rawPath.toLowerCase();
    const originalUrl = req.originalUrl || rawPath;
    const qIdx = originalUrl.indexOf('?');
    const querySuffix = qIdx >= 0 ? originalUrl.slice(qIdx) : '';

    if (lowerPath === '/admin') {
      return `/admin/${querySuffix}`;
    }
    if (lowerPath === '/worker') {
      return `/worker/${querySuffix}`;
    }
    if (lowerPath === '/app') {
      return `/app/${querySuffix}`;
    }
    if (lowerPath === '/') {
      const q = req.query as Record<string, unknown>;
      if (q.admin !== undefined) {
        return `/admin/?pwa=admin`;
      }
      if (q.worker !== undefined) {
        return `/worker/?pwa=worker`;
      }
      // Keep public non-PWA direct links (document signature, legal, manual) working on root without PWA capture
      if (
        q.sign !== undefined ||
        q.signConvocation !== undefined ||
        q.legal !== undefined ||
        q.manual !== undefined
      ) {
        return null;
      }
      return `/app/${querySuffix}`;
    }
    return null;
  };

  const applyPwaHtmlForRoute = (rawHtml: string, reqPath: string): string => {
    const lowerPath = (reqPath || '/').toLowerCase();
    const isAdmin = lowerPath === '/admin' || lowerPath.startsWith('/admin/');
    const isWorker = lowerPath === '/worker' || lowerPath.startsWith('/worker/');
    const isClientApp = lowerPath === '/app' || lowerPath.startsWith('/app/');

    if (!isAdmin && !isWorker && !isClientApp) {
      // Non-PWA public pages (/, /privacy, /terms, /manual, /?sign=...) must NEVER expose a root manifest
      return rawHtml.replace(/<link[^>]+rel="manifest"[^>]*>/gi, '');
    }

    if (isClientApp) {
      return rawHtml;
    }

    const cfg = isAdmin
      ? {
          title: 'Lexylabora Admin — Backoffice SaaS',
          siteName: 'LexxAdmin',
          appleTitle: 'LexxAdmin',
          themeColor: '#0d1629',
          manifest: '/admin-manifest.webmanifest?v=3',
          icon: '/admin-pwa-192x192.png?v=3',
          appleIcon: '/admin-apple-touch-icon.png?v=3',
          ogImage: '/admin-pwa-512x512.png?v=3',
        }
      : {
          title: 'Lexylabora — Portal do Trabalhador',
          siteName: 'LexxWorker',
          appleTitle: 'LexxWorker',
          themeColor: '#065f46',
          manifest: '/worker-manifest.webmanifest?v=3',
          icon: '/worker-pwa-192x192.png?v=3',
          appleIcon: '/worker-apple-touch-icon.png?v=3',
          ogImage: '/worker-pwa-512x512.png?v=3',
        };

    return rawHtml
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${cfg.title}</title>`)
      .replace(
        /(<meta\s+property="og:site_name"\s+content=")[^"]*(")/i,
        `$1${cfg.siteName}$2`
      )
      .replace(
        /(<meta\s+property="og:title"\s+content=")[^"]*(")/i,
        `$1${cfg.title}$2`
      )
      .replace(
        /(<meta\s+name="twitter:title"\s+content=")[^"]*(")/i,
        `$1${cfg.title}$2`
      )
      .replace(/href="\/manifest\.webmanifest(?:\?v=\d+)?"/gi, `href="${cfg.manifest}"`)
      .replace(/href="\/pwa-192x192\.png(?:\?v=\d+)?"/gi, `href="${cfg.icon}"`)
      .replace(/href="\/favicon\.ico"/gi, `href="${cfg.icon}"`)
      .replace(/href="\/apple-touch-icon\.png(?:\?v=\d+)?"/gi, `href="${cfg.appleIcon}"`)
      .replace(/content="\/pwa-512x512\.png(?:\?v=\d+)?"/gi, `content="${cfg.ogImage}"`)
      .replace(
        /(<meta\s+name="apple-mobile-web-app-title"\s+content=")[^"]*(")/i,
        `$1${cfg.appleTitle}$2`
      )
      .replace(/(<meta\s+name="theme-color"\s+content=")[^"]*(")/i, `$1${cfg.themeColor}$2`);
  };

  if (!isProd) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(async (req, res, next) => {
      if (
        req.path === '/' ||
        req.path === '/index.html' ||
        req.path.endsWith('.webmanifest')
      ) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      if (req.path.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
      if (req.path === '/@vite/client') {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
        return;
      }

      const redirectTarget = getCanonicalPwaRedirect(req);
      if (redirectTarget && (req.headers.accept || '').includes('text/html')) {
        res.redirect(302, redirectTarget);
        return;
      }

      const lowerPath = req.path.toLowerCase();
      const isHtmlNav =
        req.method === 'GET' &&
        (req.headers.accept || '').includes('text/html') &&
        !lowerPath.startsWith('/api/') &&
        !lowerPath.startsWith('/src/') &&
        !lowerPath.startsWith('/@') &&
        !lowerPath.startsWith('/node_modules/') &&
        !/\.[a-z0-9]{2,6}$/i.test(lowerPath);

      if (isHtmlNav) {
        try {
          const templatePath = path.resolve(__dirname, 'index.html');
          const rawTemplate = fs.readFileSync(templatePath, 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
          const html = applyPwaHtmlForRoute(transformed, req.path);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.status(200).send(html);
          return;
        } catch (err) {
          vite.ssrFixStacktrace(err as Error);
          next(err);
          return;
        }
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const distIndexHtml = fs.existsSync(distIndexPath)
      ? fs.readFileSync(distIndexPath, 'utf-8')
      : '';
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('app-version.json') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('index.html') ||
            filePath.endsWith('.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      const redirectTarget = getCanonicalPwaRedirect(req);
      if (redirectTarget) {
        res.redirect(302, redirectTarget);
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      const rawHtml =
        distIndexHtml ||
        (fs.existsSync(distIndexPath) ? fs.readFileSync(distIndexPath, 'utf-8') : '');
      res.status(200).send(applyPwaHtmlForRoute(rawHtml, req.path));
    });
  }

  httpServer.requestTimeout = 300_000;
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Lexylabora server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
