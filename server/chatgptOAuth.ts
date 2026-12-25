import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const CHATGPT_STATE_COOKIE = 'oauth_state_nonce';
export const CHATGPT_SESSION_COOKIE = 'chatgpt_oauth_session';

const DEFAULT_AUTH_URL = 'https://auth.openai.com/oauth/authorize';
const DEFAULT_TOKEN_URL = 'https://auth.openai.com/oauth/token';
const DEFAULT_SCOPE = 'openid profile email offline_access';

interface PendingChatGptState {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface ChatGptSessionEntry {
  accessToken: string;
  refreshToken?: string;
  email?: string;
  name?: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __lexxChatGptPendingStates?: Map<string, PendingChatGptState>;
  __lexxChatGptSessions?: Map<string, ChatGptSessionEntry>;
};

const pendingStates = (globalStore.__lexxChatGptPendingStates ??= new Map());
const sessions = (globalStore.__lexxChatGptSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function getChatGptRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

export function isAllowedOAuthOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getChatGptOAuthConfig(): {
  clientId: string;
  clientSecret: string;
  authUrl: string;
  tokenUrl: string;
  scope: string;
  configured: boolean;
} {
  const clientId = (process.env['OPENAI_OAUTH_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['OPENAI_OAUTH_CLIENT_SECRET'] || '').trim();
  const authUrl = (process.env['OPENAI_OAUTH_AUTH_URL'] || '').trim() || DEFAULT_AUTH_URL;
  const tokenUrl = (process.env['OPENAI_OAUTH_TOKEN_URL'] || '').trim() || DEFAULT_TOKEN_URL;
  const scope = (process.env['OPENAI_OAUTH_SCOPE'] || '').trim() || DEFAULT_SCOPE;
  return {
    clientId,
    clientSecret,
    authUrl,
    tokenUrl,
    scope,
    configured: Boolean(clientId && clientSecret),
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function parseCookieValue(rawHeader: string | undefined, cookieName: string): string {
  if (!rawHeader) return '';
  const parts = rawHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === cookieName) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}

export function createChatGptAuthUrl(): {
  url: string;
  state: string;
  nonce: string;
} {
  const cfg = getChatGptOAuthConfig();
  if (!cfg.configured) {
    throw new Error('OPENAI_OAUTH_CLIENT_ID e OPENAI_OAUTH_CLIENT_SECRET não configurados no servidor.');
  }

  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(
    crypto.createHash('sha256').update(codeVerifier, 'ascii').digest()
  );

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: getChatGptRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: cfg.scope,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  return {
    url: `${cfg.authUrl}?${params.toString()}`,
    state,
    nonce,
  };
}

export function consumeChatGptState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: true; codeVerifier: string } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { valid: false };
  }
  return { valid: true, codeVerifier: entry.codeVerifier };
}

function decodeJwtPayloadClaims(token: string | undefined): { email?: string; name?: string } {
  if (!token || typeof token !== 'string') return {};
  const parts = token.split('.');
  if (parts.length !== 3) return {};
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const raw = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf-8');
    const parsed = JSON.parse(raw) as { email?: unknown; name?: unknown; preferred_username?: unknown };
    const email =
      typeof parsed.email === 'string' && parsed.email.includes('@')
        ? parsed.email.trim().slice(0, 160)
        : undefined;
    const name =
      typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim().slice(0, 120)
        : typeof parsed.preferred_username === 'string' && parsed.preferred_username.trim()
          ? parsed.preferred_username.trim().slice(0, 120)
          : undefined;
    return { email, name };
  } catch {
    return {};
  }
}

export async function exchangeChatGptCode(
  code: string,
  codeVerifier: string
): Promise<{
  accessToken: string;
  refreshToken?: string;
  email?: string;
  name?: string;
  expiresInSec: number;
}> {
  const cfg = getChatGptOAuthConfig();
  if (!cfg.configured) {
    throw new Error('Credenciais OAuth da OpenAI não configuradas no servidor.');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code,
    redirect_uri: getChatGptRedirectUri('/auth/callback'),
    code_verifier: codeVerifier,
  });

  const resp = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  const rawText = await resp.text();
  let parsed: {
    access_token?: unknown;
    refresh_token?: unknown;
    id_token?: unknown;
    expires_in?: unknown;
    error_description?: unknown;
    error?: unknown;
  } = {};
  try {
    parsed = JSON.parse(rawText) as typeof parsed;
  } catch {
    throw new Error(`Resposta inválida do servidor OAuth da OpenAI (HTTP ${resp.status}).`);
  }

  if (!resp.ok || typeof parsed.access_token !== 'string' || !parsed.access_token.trim()) {
    const detail =
      typeof parsed.error_description === 'string'
        ? parsed.error_description
        : typeof parsed.error === 'string'
          ? parsed.error
          : `HTTP ${resp.status}`;
    throw new Error(`Falha ao autenticar com ChatGPT: ${detail}`);
  }

  const idClaims = decodeJwtPayloadClaims(
    typeof parsed.id_token === 'string' ? parsed.id_token : undefined
  );
  const accessClaims = decodeJwtPayloadClaims(parsed.access_token);
  const expiresInSec =
    typeof parsed.expires_in === 'number' && Number.isFinite(parsed.expires_in) && parsed.expires_in > 0
      ? Math.min(Math.round(parsed.expires_in), 30 * 24 * 3600)
      : 7 * 24 * 3600;

  return {
    accessToken: parsed.access_token.trim(),
    refreshToken:
      typeof parsed.refresh_token === 'string' && parsed.refresh_token.trim()
        ? parsed.refresh_token.trim()
        : undefined,
    email: idClaims.email || accessClaims.email,
    name: idClaims.name || accessClaims.name,
    expiresInSec,
  };
}

export function createChatGptSession(entry: Omit<ChatGptSessionEntry, 'expiresAt'> & { expiresInSec?: number }): string {
  const now = Date.now();
  for (const [k, s] of sessions.entries()) {
    if (s.expiresAt <= now) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const sessionId = crypto.randomBytes(32).toString('hex');
  const ttlMs = entry.expiresInSec ? Math.min(entry.expiresInSec * 1000, SESSION_TTL_MS) : SESSION_TTL_MS;
  sessions.set(sessionId, {
    accessToken: entry.accessToken,
    refreshToken: entry.refreshToken,
    email: entry.email,
    name: entry.name,
    expiresAt: now + ttlMs,
  });
  return sessionId;
}

export function getChatGptSession(sessionId: string | undefined): ChatGptSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteChatGptSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function buildOAuthCookieHeader(
  name: string,
  value: string,
  options: { path: string; maxAgeSec: number }
): string {
  // Intentionally NO Partitioned attribute so popup callback & iframe share the cookie jar.
  return `${name}=${encodeURIComponent(value)}; Path=${options.path}; HttpOnly; Secure; SameSite=None; Max-Age=${options.maxAgeSec}`;
}

export function renderChatGptCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'openai_chatgpt' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'openai_chatgpt',
        error: (errorMessage || 'Falha na autenticação com ChatGPT.').slice(0, 260),
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Sessão ChatGPT iniciada com sucesso. Esta janela será fechada automaticamente.'
    : 'Não foi possível concluir o login com ChatGPT. Pode fechar esta janela e tentar novamente.';

  return `<!doctype html>
<html lang="pt">
  <head><meta charset="utf-8" /><title>Login com ChatGPT — Lexylabora</title></head>
  <body style="font-family:system-ui,sans-serif;padding:32px;color:#0f172a;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
