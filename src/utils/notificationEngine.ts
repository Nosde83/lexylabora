import type {
  AppLanguage,
  CompanySettings,
  CongratsConfigRecord,
  CongratsLogRecord,
  DisciplinaryProcess,
  Employee,
  EphemerisActionRecord,
  EphemerisDefinitionRecord,
  NavSection,
  ProcessFollowUp,
  WorkerTaskRecord,
} from '../types';
import { evaluateCongratulations, resolveCongratsConfig } from './congratsEngine';
import { evaluateEphemerides } from './ephemeridesEngine';
import { I18N } from './i18n';
import { countCalendarDaysBetween, countWorkingDaysBetween, formatDatePt } from './lgtData';
import { computeTaskDeadlineStatus, findLinkedEmployeeForUser } from './workerNotificationHelpers';

export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertCategory =
  | 'prescription'
  | 'convocation'
  | 'interview'
  | 'decision'
  | 'followup'
  | 'assignment'
  | 'ephemeris';

export type NotificationHubTab =
  | 'requests'
  | 'feedback'
  | 'support'
  | 'personalDocs'
  | 'ephemerides'
  | 'congratulations'
  | 'profiles';

export interface ComplianceAlert {
  id: string;
  fingerprint: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  body: string;
  code: string;
  targetSection: NavSection;
  processId: string | null;
  hubTab?: NotificationHubTab | null;
  dateLabel: string;
}

export interface ToastItem {
  id: string;
  severity: AlertSeverity | 'success';
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export type PushPermissionState = NotificationPermission | 'unsupported';
export type PwaEnvironmentKind = 'hr' | 'worker' | 'admin';

export const LEXLABORA_LOGO_URL = '/app-icon.png';
const PUSH_PREF_KEY = 'lexlabora_push_enabled_v1';
const NOTIFIED_ALERTS_KEY = 'lexlabora_notified_alerts_v1';
const READ_ALERTS_KEY = 'lexlabora_read_alerts_v1';
const SEEN_ENTITIES_KEY = 'lexlabora_seen_entities_v1';
const OS_LEDGER_KEY = 'lexlabora_os_dispatch_ledger_v1';
const PUSH_INVITE_PREFIX = 'lexlabora_push_invite_v1_';
const LEDGER_MAX_ENTRIES = 500;
const LEDGER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LATER_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24h before politely asking again if still 'default'
const IOS_TIP_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for iOS Home Screen tip

const memoryOsLedger = new Map<string, number>();
let ledgerChannel: BroadcastChannel | null = null;

function ensureLedgerChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (ledgerChannel) return ledgerChannel;
  try {
    const ch = new BroadcastChannel('lexlabora-os-notif-ledger');
    ch.onmessage = (ev: MessageEvent) => {
      const payload = ev.data as { type?: string; key?: string; ts?: number };
      if (payload?.type === 'OS_CLAIM' && payload.key && typeof payload.ts === 'number') {
        memoryOsLedger.set(payload.key, payload.ts);
      }
    };
    ledgerChannel = ch;
  } catch {
    return null;
  }
  return ledgerChannel;
}

function readOsLedgerMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(OS_LEDGER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && now - v < LEDGER_TTL_MS) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeOsLedgerMap(map: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map)
      .sort((a, b) => a[1] - b[1])
      .slice(-LEDGER_MAX_ENTRIES);
    window.localStorage.setItem(OS_LEDGER_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage limits
  }
}

/**
 * Cross-tab, persistent atomic lock preventing duplicate native OS notifications
 * across browser tabs, standalone PWAs, StrictMode double-effects, and rapid snapshots.
 * @param cooldownMs defaults to Infinity (dispatch once permanently within ledger TTL)
 */
export function claimOsNotificationSlot(
  dedupKey: string,
  cooldownMs: number = Number.POSITIVE_INFINITY
): boolean {
  const cleanKey = (dedupKey || '').trim().slice(0, 180);
  if (!cleanKey) return true;

  const now = Date.now();
  ensureLedgerChannel();

  const memTs = memoryOsLedger.get(cleanKey);
  if (typeof memTs === 'number') {
    if (!Number.isFinite(cooldownMs) || now - memTs < cooldownMs) {
      return false;
    }
  }

  const stored = readOsLedgerMap();
  const storedTs = stored[cleanKey];
  if (typeof storedTs === 'number') {
    memoryOsLedger.set(cleanKey, storedTs);
    if (!Number.isFinite(cooldownMs) || now - storedTs < cooldownMs) {
      return false;
    }
  }

  memoryOsLedger.set(cleanKey, now);
  stored[cleanKey] = now;
  writeOsLedgerMap(stored);

  try {
    ensureLedgerChannel()?.postMessage({ type: 'OS_CLAIM', key: cleanKey, ts: now });
  } catch {
    // ignore channel errors
  }
  return true;
}

/**
 * Local calendar YYYY-MM-DD (avoids UTC midnight day-shift issues in Angola UTC+1).
 */
export function getTodayIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getPushPermissionState(): PushPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function subscribeNotificationPermissionChange(
  onChange: (state: PushPermissionState) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  let active = true;
  let permStatus: PermissionStatus | null = null;

  const emit = () => {
    if (!active) return;
    onChange(getPushPermissionState());
  };

  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    void navigator.permissions
      .query({ name: 'notifications' as PermissionName })
      .then((status) => {
        if (!active) return;
        permStatus = status;
        status.onchange = emit;
      })
      .catch(() => {
        // Browser may reject permissions.query for notifications
      });
  }

  window.addEventListener('focus', emit);
  document.addEventListener('visibilitychange', emit);

  return () => {
    active = false;
    if (permStatus) {
      permStatus.onchange = null;
    }
    window.removeEventListener('focus', emit);
    document.removeEventListener('visibilitychange', emit);
  };
}

export function readPushPreference(): boolean {
  try {
    const val = window.localStorage.getItem(PUSH_PREF_KEY);
    if (val === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function writePushPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(PUSH_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage limits
  }
}

function scopedKey(baseKey: string, scopeKey?: string): string {
  const clean = (scopeKey || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return clean ? `${baseKey}_${clean}` : baseKey;
}

export function readReadAlertIds(scopeKey?: string): Set<string> {
  try {
    const raw =
      window.localStorage.getItem(scopedKey(READ_ALERTS_KEY, scopeKey)) ||
      (scopeKey ? null : window.localStorage.getItem(READ_ALERTS_KEY));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function writeReadAlertIds(ids: Set<string>, scopeKey?: string): void {
  try {
    const arr = Array.from(ids).slice(-350);
    window.localStorage.setItem(scopedKey(READ_ALERTS_KEY, scopeKey), JSON.stringify(arr));
  } catch {
    // ignore storage limits
  }
}

export function readNotifiedFingerprints(scopeKey?: string): Set<string> {
  try {
    const raw =
      window.localStorage.getItem(scopedKey(NOTIFIED_ALERTS_KEY, scopeKey)) ||
      (scopeKey ? null : window.localStorage.getItem(NOTIFIED_ALERTS_KEY));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function writeNotifiedFingerprints(fps: Set<string>, scopeKey?: string): void {
  try {
    const arr = Array.from(fps).slice(-350);
    window.localStorage.setItem(scopedKey(NOTIFIED_ALERTS_KEY, scopeKey), JSON.stringify(arr));
  } catch {
    // ignore storage limits
  }
}

export interface SeenWorkspaceEntities {
  processes: string[];
  followUps: string[];
  tasks: string[];
}

export function readSeenWorkspaceEntities(scopeKey: string): SeenWorkspaceEntities | null {
  if (!scopeKey || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(scopedKey(SEEN_ENTITIES_KEY, scopeKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SeenWorkspaceEntities>;
    return {
      processes: Array.isArray(parsed.processes) ? parsed.processes.slice(-400) : [],
      followUps: Array.isArray(parsed.followUps) ? parsed.followUps.slice(-400) : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(-400) : [],
    };
  } catch {
    return null;
  }
}

export function writeSeenWorkspaceEntities(
  scopeKey: string,
  entities: SeenWorkspaceEntities
): void {
  if (!scopeKey || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      scopedKey(SEEN_ENTITIES_KEY, scopeKey),
      JSON.stringify({
        processes: entities.processes.slice(-400),
        followUps: entities.followUps.slice(-400),
        tasks: entities.tasks.slice(-400),
      })
    );
  } catch {
    // ignore storage limits
  }
}

interface PushInviteRecord {
  dismissedAt: number;
  neverAsk?: boolean;
}

export function readPushInviteRecord(env: PwaEnvironmentKind): PushInviteRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PUSH_INVITE_PREFIX}${env}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PushInviteRecord>;
    if (typeof parsed.dismissedAt !== 'number') return null;
    return {
      dismissedAt: parsed.dismissedAt,
      neverAsk: Boolean(parsed.neverAsk),
    };
  } catch {
    return null;
  }
}

export function dismissPushInvite(
  env: PwaEnvironmentKind,
  mode: 'later' | 'never'
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PushInviteRecord = {
      dismissedAt: Date.now(),
      neverAsk: mode === 'never',
    };
    window.localStorage.setItem(`${PUSH_INVITE_PREFIX}${env}`, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function clearPushInviteDismissal(env: PwaEnvironmentKind): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${PUSH_INVITE_PREFIX}${env}`);
  } catch {
    // ignore
  }
}

export type PushPromptKind = 'request_permission' | 'ios_install' | null;

export function getAccessPushPromptKind(params: {
  env: PwaEnvironmentKind;
  pushPermission: PushPermissionState;
  isIOS: boolean;
  isInstalled: boolean;
}): PushPromptKind {
  const { env, pushPermission, isIOS, isInstalled } = params;
  const record = readPushInviteRecord(env);
  if (record?.neverAsk) return null;

  if (pushPermission === 'default') {
    if (record && Date.now() - record.dismissedAt < LATER_COOLDOWN_MS) {
      return null;
    }
    return 'request_permission';
  }

  if (pushPermission === 'unsupported' && isIOS && !isInstalled) {
    if (record && Date.now() - record.dismissedAt < IOS_TIP_COOLDOWN_MS) {
      return null;
    }
    return 'ios_install';
  }

  return null;
}

export async function requestBrowserPushPermission(): Promise<PushPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    // Handle both Promise-based (modern browsers) and callback-based (legacy Safari) APIs
    const result = await new Promise<NotificationPermission>((resolve) => {
      let settled = false;
      const done = (perm: NotificationPermission) => {
        if (!settled) {
          settled = true;
          resolve(perm);
        }
      };
      try {
        const maybePromise = Notification.requestPermission((cbResult) => done(cbResult));
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(done).catch(() => done(Notification.permission));
        }
      } catch {
        done(Notification.permission);
      }
    });
    return result || Notification.permission;
  } catch {
    return Notification.permission;
  }
}

export async function dispatchTestBrowserNotification(
  portal: 'hr' | 'admin' | 'worker' = 'hr',
  companyName?: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  const title =
    portal === 'worker'
      ? `Notificações Activas · ${companyName || 'Portal do Trabalhador'}`
      : portal === 'admin'
        ? 'Alertas Activos · LexxAdmin'
        : `Notificações Activas · ${companyName || 'Lexylabora'}`;
  const body =
    'As notificações nativas deste dispositivo estão operacionais para prazos legais, tarefas e assinaturas.';
  const icon =
    portal === 'admin' ? '/admin-pwa-192x192.png?v=2' : '/pwa-192x192.png?v=2';
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon,
          badge: icon,
          tag: `lex-test-${Date.now()}`,
        });
        return true;
      }
    }
    const n = new Notification(title, {
      body,
      icon,
      badge: icon,
      tag: `lex-test-${Date.now()}`,
    });
    n.onclick = () => window.focus();
    return true;
  } catch {
    return false;
  }
}

export async function dispatchBrowserPushNotification(payload: {
  title: string;
  body: string;
  tag?: string;
  dedupKey?: string;
  cooldownMs?: number;
  renotify?: boolean;
  requireInteraction?: boolean;
  section?: NavSection;
  processId?: string | null;
  hubTab?: NotificationHubTab | null;
  portal?: 'hr' | 'admin';
  adminTab?: string;
  itemId?: string | null;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const portal = payload.portal === 'admin' ? 'admin' : 'hr';
  const stableTag = payload.tag
    ? payload.tag.replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 96)
    : undefined;
  const dedupKey = payload.dedupKey || (stableTag ? `${portal}:${stableTag}` : undefined);

  if (dedupKey) {
    const claimed = claimOsNotificationSlot(dedupKey, payload.cooldownMs);
    if (!claimed) return false;
  }

  const iconUrl =
    portal === 'admin' ? '/admin-pwa-192x192.png?v=2' : '/pwa-192x192.png?v=2';

  const notifData = {
    portal,
    section: payload.section || 'inicio',
    processId: payload.processId || null,
    hubTab: payload.hubTab || null,
    adminTab: payload.adminTab || null,
    itemId: payload.itemId || null,
  };

  const options: NotificationOptions = {
    body: payload.body,
    icon: iconUrl,
    badge: iconUrl,
    tag: stableTag || (portal === 'admin' ? 'lexadmin-general' : 'lexlabora-general'),
    requireInteraction: Boolean(payload.requireInteraction),
    data: notifData,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, {
          ...options,
          ...({ renotify: Boolean(payload.renotify) } as Record<string, unknown>),
        });
        return true;
      }
    }
  } catch {
    // Fallback to direct Notification constructor below
  }

  try {
    const n = new Notification(payload.title, options);
    n.onclick = () => {
      window.focus();
      if (portal === 'admin') {
        window.dispatchEvent(
          new CustomEvent('lexlabora-admin-open-notification', {
            detail: {
              adminTab: payload.adminTab || null,
              itemId: payload.itemId || null,
            },
          })
        );
      } else {
        window.dispatchEvent(
          new CustomEvent('lexlabora-open-alert', {
            detail: {
              section: payload.section || 'inicio',
              processId: payload.processId || null,
              hubTab: payload.hubTab || null,
            },
          })
        );
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function updateClientAppBadge(unreadCount: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (unreadCount > 0 && typeof nav.setAppBadge === 'function') {
      nav.setAppBadge(unreadCount).catch(() => {});
    } else if (unreadCount <= 0 && typeof nav.clearAppBadge === 'function') {
      nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported Badging API errors
  }
}

export type WebPushSubscriberRole = 'admin' | 'superior' | 'team_manager';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;
    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
    return (await Promise.race([readyPromise, timeoutPromise])) ?? existing ?? null;
  } catch {
    return null;
  }
}

export async function subscribeBrowserToWebPush(params: {
  ownerId: string;
  email?: string;
  role: WebPushSubscriberRole;
  portal: 'hr' | 'worker';
  portalKey?: string;
  authToken?: string;
}): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;
  const ownerId = (params.ownerId || '').trim();
  if (!ownerId) return false;

  try {
    const reg = await getReadyServiceWorkerRegistration();
    if (!reg || !reg.pushManager) return false;

    const keyResp = await fetch('/api/push/vapid-public-key', {
      cache: 'no-store',
    });
    if (!keyResp.ok) return false;
    const keyJson = (await keyResp.json()) as { enabled?: boolean; publicKey?: string };
    const publicKey = typeof keyJson.publicKey === 'string' ? keyJson.publicKey.trim() : '';
    if (!publicKey) return false;

    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    const subJson = subscription.toJSON();
    if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
      return false;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (params.authToken) {
      headers.Authorization = `Bearer ${params.authToken}`;
    }

    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ownerId,
        email: (params.email || '').trim().toLowerCase(),
        role: params.role,
        portal: params.portal,
        portalKey: (params.portalKey || '').trim(),
        subscription: subJson,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function unsubscribeBrowserFromWebPush(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await getReadyServiceWorkerRegistration();
    const subscription = await reg?.pushManager?.getSubscription();
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});
  } catch {
    // Ignore push unsubscribe errors
  }
}

export function triggerWorkspaceBackgroundPush(params: {
  ownerId: string;
  portalKey?: string;
  title: string;
  body: string;
  tag?: string;
  section?: NavSection;
  hubTab?: NotificationHubTab | null;
  pd?: string | null;
  targetRoles?: WebPushSubscriberRole[];
}): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const ownerId = (params.ownerId || '').trim();
  if (!ownerId) return;
  void fetch('/api/push/notify-workspace', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      ownerId,
      portalKey: (params.portalKey || '').trim(),
      title: params.title.slice(0, 160),
      body: params.body.slice(0, 400),
      tag: (params.tag || '').slice(0, 96),
      section: params.section || 'portal_trabalhador',
      hubTab: params.hubTab || null,
      pd: params.pd || null,
      targetRoles:
        params.targetRoles && params.targetRoles.length > 0
          ? params.targetRoles
          : ['admin', 'superior'],
    }),
  }).catch(() => {});
}

function fillTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

export function computeComplianceAlerts(params: {
  company: CompanySettings;
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  language: AppLanguage;
  workerTasks?: WorkerTaskRecord[];
  employees?: Employee[];
  ephemerisDefinitions?: EphemerisDefinitionRecord[];
  ephemerisActions?: EphemerisActionRecord[];
  congratsConfig?: CongratsConfigRecord | null;
  congratsLogs?: CongratsLogRecord[];
  currentUserEmail?: string;
  isAdmin?: boolean;
  currentMemberRole?: 'admin' | 'instrutor' | 'membro';
}): ComplianceAlert[] {
  const {
    company,
    processes,
    followUps,
    language,
    workerTasks = [],
    employees = [],
    ephemerisDefinitions = [],
    ephemerisActions = [],
    congratsConfig = null,
    congratsLogs = [],
    currentUserEmail = '',
    isAdmin = true,
    currentMemberRole,
  } = params;
  const dict = I18N[language].notifications;
  const today = getTodayIso();
  const prescriptionLimit = company.prescriptionDays || 22;
  const convocationMin = company.convocationMinDays || 3;
  const decisionLimit = company.decisionMaxDays || 30;

  const alerts: ComplianceAlert[] = [];

  for (const p of processes) {
    if (p.status === 'Concluído' || p.status === 'Arquivado') continue;

    // 1. Prescription deadline (non-repetitive tier fingerprints: soon5d -> crit2d -> expired)
    if (p.knowledgeDate && !p.docAbertura) {
      const elapsed = countWorkingDaysBetween(p.knowledgeDate, today);
      if (elapsed !== null) {
        const remaining = prescriptionLimit - elapsed;
        if (remaining <= 0) {
          alerts.push({
            id: `prescription-${p.id}`,
            fingerprint: `prescription-${p.id}-expired`,
            category: 'prescription',
            severity: 'critical',
            title: `${dict.catPrescription} · ${p.code}`,
            body: fillTemplate(dict.prescriptionExpiredBody, {
              employee: p.employeeName,
              elapsed,
              limit: prescriptionLimit,
            }),
            code: p.code,
            targetSection: 'processos',
            processId: p.id,
            dateLabel: p.knowledgeDate,
          });
        } else if (remaining <= 5) {
          const tier = remaining <= 2 ? 'crit2d' : 'soon5d';
          alerts.push({
            id: `prescription-${p.id}`,
            fingerprint: `prescription-${p.id}-${tier}`,
            category: 'prescription',
            severity: remaining <= 2 ? 'critical' : 'warning',
            title: `${dict.catPrescription} · ${p.code}`,
            body: fillTemplate(dict.prescriptionSoonBody, {
              employee: p.employeeName,
              remaining,
            }),
            code: p.code,
            targetSection: 'processos',
            processId: p.id,
            dateLabel: p.knowledgeDate,
          });
        }
      }
    }

    // 2. Convocation minimum lead time
    if (p.convocationDate && p.interviewDate) {
      const gap = countWorkingDaysBetween(p.convocationDate, p.interviewDate);
      if (gap !== null && gap < convocationMin) {
        alerts.push({
          id: `convocation-${p.id}`,
          fingerprint: `convocation-${p.id}-${p.convocationDate}-${p.interviewDate}`,
          category: 'convocation',
          severity: 'critical',
          title: `${dict.catConvocation} · ${p.code}`,
          body: fillTemplate(dict.convocationShortBody, {
            employee: p.employeeName,
            gap,
            min: convocationMin,
          }),
          code: p.code,
          targetSection: 'processos',
          processId: p.id,
          dateLabel: p.interviewDate,
        });
      }
    }

    // 3. Upcoming scheduled disciplinary interview
    if (p.interviewDate && !p.docActa) {
      const daysUntil = countCalendarDaysBetween(today, p.interviewDate);
      if (daysUntil === 0) {
        alerts.push({
          id: `interview-${p.id}`,
          fingerprint: `interview-${p.id}-today-${p.interviewDate}`,
          category: 'interview',
          severity: 'warning',
          title: `${dict.catInterview} · ${p.code}`,
          body: fillTemplate(dict.interviewTodayBody, {
            employee: p.employeeName,
            time: p.interviewTime || '09:00',
          }),
          code: p.code,
          targetSection: 'processos',
          processId: p.id,
          dateLabel: p.interviewDate,
        });
      } else if (daysUntil !== null && daysUntil > 0 && daysUntil <= 2) {
        alerts.push({
          id: `interview-${p.id}`,
          fingerprint: `interview-${p.id}-soon-${p.interviewDate}`,
          category: 'interview',
          severity: 'info',
          title: `${dict.catInterview} · ${p.code}`,
          body: fillTemplate(dict.interviewSoonBody, {
            employee: p.employeeName,
            days: daysUntil,
            date: p.interviewDate,
          }),
          code: p.code,
          targetSection: 'processos',
          processId: p.id,
          dateLabel: p.interviewDate,
        });
      }
    }

    // 4. Final decision deadline after interview (non-repetitive tier fingerprints: soon7d -> crit3d -> expired)
    if (p.interviewDate && !p.decisionDate) {
      const sinceInterview = countCalendarDaysBetween(p.interviewDate, today);
      if (sinceInterview !== null && sinceInterview >= 0) {
        const remaining = decisionLimit - sinceInterview;
        if (remaining <= 0) {
          alerts.push({
            id: `decision-${p.id}`,
            fingerprint: `decision-${p.id}-expired`,
            category: 'decision',
            severity: 'critical',
            title: `${dict.catDecision} · ${p.code}`,
            body: fillTemplate(dict.decisionExpiredBody, {
              employee: p.employeeName,
              elapsed: sinceInterview,
              limit: decisionLimit,
            }),
            code: p.code,
            targetSection: 'processos',
            processId: p.id,
            dateLabel: p.interviewDate,
          });
        } else if (remaining <= 7) {
          const tier = remaining <= 3 ? 'crit3d' : 'soon7d';
          alerts.push({
            id: `decision-${p.id}`,
            fingerprint: `decision-${p.id}-${tier}`,
            category: 'decision',
            severity: remaining <= 3 ? 'critical' : 'warning',
            title: `${dict.catDecision} · ${p.code}`,
            body: fillTemplate(dict.decisionSoonBody, {
              employee: p.employeeName,
              remaining,
            }),
            code: p.code,
            targetSection: 'processos',
            processId: p.id,
            dateLabel: p.interviewDate,
          });
        }
      }
    }
  }

  // 5. Overdue or due-today Follow-Ups / Diligences (stable fingerprint keyed to dueDate)
  for (const fu of followUps) {
    if (fu.status === 'Concluído' || !fu.dueDate) continue;
    if (fu.dueDate < today) {
      alerts.push({
        id: `followup-${fu.id}`,
        fingerprint: `followup-${fu.id}-overdue-${fu.dueDate}`,
        category: 'followup',
        severity: 'critical',
        title: `${dict.catFollowUp} · ${fu.processCode}`,
        body: fillTemplate(dict.followUpOverdueBody, {
          title: fu.title,
          assignee: fu.assignedToName,
          date: fu.dueDate,
        }),
        code: fu.processCode,
        targetSection: 'atribuicoes',
        processId: fu.processId || null,
        dateLabel: fu.dueDate,
      });
    } else if (fu.dueDate === today) {
      alerts.push({
        id: `followup-${fu.id}`,
        fingerprint: `followup-${fu.id}-today-${fu.dueDate}`,
        category: 'followup',
        severity: 'warning',
        title: `${dict.catFollowUp} · ${fu.processCode}`,
        body: fillTemplate(dict.followUpTodayBody, {
          title: fu.title,
          assignee: fu.assignedToName,
        }),
        code: fu.processCode,
        targetSection: 'atribuicoes',
        processId: fu.processId || null,
        dateLabel: fu.dueDate,
      });
    }
  }

  // 6. Synchronized Tasks & Deadlines for logged-in User / Team Managers
  if (workerTasks.length > 0) {
    const cleanEmail = currentUserEmail.trim().toLowerCase();
    const myLinkedEmployee = findLinkedEmployeeForUser(employees, cleanEmail, isAdmin);
    const canManageTeamTasks =
      isAdmin || currentMemberRole === 'admin' || currentMemberRole === 'instrutor';
    const nowLocal = new Date();

    for (const t of workerTasks) {
      if (t.status === 'cancelada') continue;
      const isMine =
        (Boolean(myLinkedEmployee) && t.employeeId === myLinkedEmployee!.id) ||
        (t.assigneeType === 'self' &&
          (!cleanEmail ||
            (t.assignedByEmail || '').trim().toLowerCase() === cleanEmail ||
            isAdmin));

      if (isMine) {
        if (t.status === 'aguarda_aceitacao') {
          alerts.push({
            id: `task-accept-${t.id}`,
            fingerprint: `task-accept-${t.id}`,
            category: 'assignment',
            severity: t.priority === 'Urgente' ? 'critical' : 'warning',
            title: `Nova Tarefa (${t.code}) · Responder em 24h`,
            body: `${t.title} — Prazo: ${formatDatePt(t.dueDate)} · Atribuída por ${t.assignedByName}`,
            code: t.code,
            targetSection: 'atribuicoes',
            processId: null,
            dateLabel: t.dueDate || today,
          });
        }

        if (t.lastManagerReminderAtIso) {
          alerts.push({
            id: `task-rem-${t.id}`,
            fingerprint: `task-rem-${t.id}-${t.lastManagerReminderAtIso}`,
            category: 'assignment',
            severity: 'critical',
            title: `Lembrete de Prazo (${t.code})`,
            body: `${t.lastManagerReminderByName || 'Gestor'}: ${
              t.lastManagerReminderMessage || t.title
            }`,
            code: t.code,
            targetSection: 'atribuicoes',
            processId: null,
            dateLabel: t.dueDate || today,
          });
        }

        const dl = computeTaskDeadlineStatus(t, nowLocal);
        if (dl.state === 'overdue' && dl.daysLeft !== null) {
          const overdueDays = Math.abs(dl.daysLeft);
          const milestone =
            overdueDays <= 1 ? 'd1' : overdueDays <= 3 ? 'd3' : overdueDays <= 7 ? 'w1' : 'late';
          alerts.push({
            id: `task-dl-${t.id}`,
            fingerprint: `task-dl-overdue-${t.id}-${t.dueDate}-${milestone}`,
            category: 'assignment',
            severity: 'critical',
            title: `Tarefa em Atraso (${t.code}) · ${overdueDays}d`,
            body: `"${t.title}" ultrapassou o prazo de ${formatDatePt(t.dueDate)}.`,
            code: t.code,
            targetSection: 'atribuicoes',
            processId: null,
            dateLabel: t.dueDate || today,
          });
        } else if (dl.state === 'due_today') {
          alerts.push({
            id: `task-dl-${t.id}`,
            fingerprint: `task-dl-today-${t.id}-${t.dueDate}`,
            category: 'assignment',
            severity: 'critical',
            title: `Tarefa Vence Hoje (${t.code})`,
            body: `"${t.title}" deve ser concluída hoje (${formatDatePt(t.dueDate)}).`,
            code: t.code,
            targetSection: 'atribuicoes',
            processId: null,
            dateLabel: t.dueDate || today,
          });
        } else if (dl.state === 'within_threshold' && dl.daysLeft !== null) {
          alerts.push({
            id: `task-dl-${t.id}`,
            fingerprint: `task-dl-soon-${t.id}-${t.dueDate}`,
            category: 'assignment',
            severity: dl.daysLeft <= 1 || t.priority === 'Urgente' ? 'warning' : 'info',
            title: `Prazo Próximo (${t.code}) · ${dl.daysLeft}d`,
            body: `"${t.title}" vence em ${formatDatePt(t.dueDate)}.`,
            code: t.code,
            targetSection: 'atribuicoes',
            processId: null,
            dateLabel: t.dueDate || today,
          });
        }
      } else if (canManageTeamTasks) {
        if (t.status === 'aguarda_aprovacao') {
          alerts.push({
            id: `task-mgr-app-${t.id}`,
            fingerprint: `task-mgr-app-${t.id}-${t.assignedAtIso || 'v1'}`,
            category: 'assignment',
            severity: 'warning',
            title: `Tarefa Aguarda Aprovação (${t.code})`,
            body: `${t.assigneeName} submeteu "${t.title}" para aprovação.`,
            code: t.code,
            targetSection: 'atribuicoes',
            processId: null,
            dateLabel: t.dueDate || today,
          });
        } else if (t.status === 'concluida') {
          alerts.push({
            id: `task-mgr-eval-${t.id}`,
            fingerprint: `task-mgr-eval-${t.id}-${t.completedAtIso || 'v1'}`,
            category: 'assignment',
            severity: 'info',
            title: `Tarefa Concluída para Avaliar (${t.code})`,
            body: `${t.assigneeName} concluiu "${t.title}".`,
            code: t.code,
            targetSection: 'atribuicoes',
            processId: null,
            dateLabel: t.dueDate || today,
          });
        }
      }
    }
  }

  // 7. Ephemerides Radar: propose Mural posts & 2-week advance Activities in Portal do Trabalhador
  const evaluatedEphemerides = evaluateEphemerides({
    companyName: company.companyName,
    companyFoundingDate: company.foundingDate || '',
    definitions: ephemerisDefinitions,
    actions: ephemerisActions,
    employees,
    includeSeniority: true,
  });

  for (const ef of evaluatedEphemerides) {
    if (!ef.hasAnyActiveProposal) continue;
    const daysLabel =
      ef.daysUntil === 0
        ? 'hoje'
        : ef.daysUntil === 1
          ? 'amanhã'
          : `em ${ef.daysUntil} dias`;

    if (ef.isActivityProposalActive) {
      alerts.push({
        id: `efem-act-${ef.occurrenceKey}`,
        fingerprint: `efem-act-${ef.occurrenceKey}`,
        category: 'ephemeris',
        severity: ef.daysUntil <= 3 ? 'warning' : 'info',
        title: `Efeméride · Planear Actividade (${daysLabel})`,
        body: `${ef.title} (${formatDatePt(ef.occurrenceDateIso)}) — Janela de 2 semanas activa para programar actividade alusiva.`,
        code: ef.occurrenceDateIso,
        targetSection: 'portal_trabalhador',
        processId: null,
        hubTab: 'ephemerides',
        dateLabel: ef.occurrenceDateIso,
      });
    }

    if (ef.isMuralProposalActive) {
      alerts.push({
        id: `efem-mural-${ef.occurrenceKey}`,
        fingerprint: `efem-mural-${ef.occurrenceKey}`,
        category: 'ephemeris',
        severity: ef.daysUntil === 0 ? 'warning' : 'info',
        title: `Efeméride · Publicar no Mural (${daysLabel})`,
        body: `${ef.title} (${formatDatePt(ef.occurrenceDateIso)}) — Proposta pronta para publicação comemorativa no Mural da Empresa.`,
        code: ef.occurrenceDateIso,
        targetSection: 'portal_trabalhador',
        processId: null,
        hubTab: 'ephemerides',
        dateLabel: ef.occurrenceDateIso,
      });
    }
  }

  // 8. Congratulations & Anniversaries pending or failed today
  const resolvedCongrats = resolveCongratsConfig(company.ownerId || '', congratsConfig);
  const congratsEval = evaluateCongratulations({
    todayIso: today,
    company,
    employees,
    config: resolvedCongrats,
    logs: congratsLogs,
  });

  if (congratsEval.pendingTodayCount > 0) {
    const actionableToday = congratsEval.todayItems.filter(
      (i) => i.status === 'pendente_envio' || i.status === 'falhado'
    );
    const hasFailed = actionableToday.some((i) => i.status === 'falhado');
    const summaryNames = actionableToday
      .slice(0, 3)
      .map((i) => i.targetName)
      .join(', ');
    const extraCount = actionableToday.length > 3 ? ` +${actionableToday.length - 3}` : '';
    const needsGmailAuth = congratsEval.health.emailChannelMode === 'gmail_needs_auth';

    alerts.push({
      id: `congrats-today-${today}`,
      fingerprint: `congrats-today-${today}-${actionableToday.length}-${hasFailed ? 'err' : needsGmailAuth ? 'auth' : 'ok'}`,
      category: 'ephemeris',
      severity: hasFailed ? 'warning' : 'info',
      title: hasFailed
        ? `Parabéns por E-mail · ${actionableToday.length} falha(s) por resolver`
        : needsGmailAuth
        ? `Parabéns por E-mail (${actionableToday.length}) · Autorizar Gmail`
        : `Parabéns Hoje · ${actionableToday.length} envio(s) pendente(s)`,
      body: needsGmailAuth
        ? `${summaryNames}${extraCount} aguardam autorização Gmail no separador Parabéns & Aniversários para disparar os e-mails comemorativos.`
        : `${summaryNames}${extraCount} (${formatDatePt(today)}) no Portal do Trabalhador → Parabéns & Aniversários.`,
      code: today,
      targetSection: 'portal_trabalhador',
      processId: null,
      hubTab: 'congratulations',
      dateLabel: today,
    });
  }

  const severityRank: Record<AlertSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  return alerts.sort((a, b) => {
    const diff = severityRank[a.severity] - severityRank[b.severity];
    if (diff !== 0) return diff;
    return b.dateLabel.localeCompare(a.dateLabel);
  });
}
