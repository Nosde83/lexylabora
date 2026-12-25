import {
  CURRENT_RELEASE_NOTES,
  normalizeReleaseNotes,
  type AppReleaseNotes,
} from './appReleaseNotes';
import { getEffectiveEnvironment } from './pwaIsolation';

declare const __APP_BUILD_ID__: string | undefined;

export interface AppUpdateState {
  available: boolean;
  versionKey: string;
  builtAt: string;
  source: 'sw' | 'version' | 'release';
  requiresReload: boolean;
  releaseNotes: AppReleaseNotes;
}

type UpdateListener = (state: AppUpdateState) => void;

const REJECTED_KEY_PREFIX = 'lexlabora_rejected_update_version_';
const ACCEPTED_RELEASE_PREFIX = 'lexlabora_ack_release_';

let currentState: AppUpdateState = {
  available: false,
  versionKey: '',
  builtAt: '',
  source: 'release',
  requiresReload: false,
  releaseNotes: CURRENT_RELEASE_NOTES,
};

let applySwUpdateFn: (() => Promise<void>) | null = null;
const listeners = new Set<UpdateListener>();

function getEnvKey(): string {
  try {
    return getEffectiveEnvironment() === 'worker' ? 'worker' : 'admin';
  } catch {
    return 'admin';
  }
}

function readRejectedVersion(): string {
  try {
    return window.sessionStorage.getItem(`${REJECTED_KEY_PREFIX}${getEnvKey()}`) || '';
  } catch {
    return '';
  }
}

function writeRejectedVersion(versionKey: string): void {
  try {
    window.sessionStorage.setItem(`${REJECTED_KEY_PREFIX}${getEnvKey()}`, versionKey);
  } catch {
    // ignore storage errors
  }
}

function clearRejectedVersion(): void {
  try {
    window.sessionStorage.removeItem(`${REJECTED_KEY_PREFIX}${getEnvKey()}`);
  } catch {
    // ignore storage errors
  }
}

function readAcceptedReleaseId(): string {
  try {
    return window.localStorage.getItem(`${ACCEPTED_RELEASE_PREFIX}${getEnvKey()}`) || '';
  } catch {
    return '';
  }
}

function writeAcceptedReleaseId(releaseId: string): void {
  if (!releaseId) return;
  try {
    window.localStorage.setItem(`${ACCEPTED_RELEASE_PREFIX}${getEnvKey()}`, releaseId);
  } catch {
    // ignore storage errors
  }
}

function emit(): void {
  const snapshot: AppUpdateState = {
    ...currentState,
    releaseNotes: {
      ...currentState.releaseNotes,
      adminChanges: [...currentState.releaseNotes.adminChanges],
      workerChanges: [...currentState.releaseNotes.workerChanges],
    },
  };
  listeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // ignore listener error
    }
  });
}

export function getAppUpdateState(): AppUpdateState {
  return {
    ...currentState,
    releaseNotes: {
      ...currentState.releaseNotes,
      adminChanges: [...currentState.releaseNotes.adminChanges],
      workerChanges: [...currentState.releaseNotes.workerChanges],
    },
  };
}

export function subscribeAppUpdate(listener: UpdateListener): () => void {
  listeners.add(listener);
  listener(getAppUpdateState());
  return () => {
    listeners.delete(listener);
  };
}

interface RemoteVersionPayload {
  buildId?: string;
  builtAt?: string;
  releaseId?: string;
  versionLabel?: string;
  releaseDate?: string;
  summary?: string;
  adminChanges?: unknown;
  workerChanges?: unknown;
}

async function fetchRemoteAppVersion(): Promise<{
  buildId: string;
  builtAt: string;
  releaseNotes: AppReleaseNotes;
} | null> {
  if (typeof window === 'undefined') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const res = await fetch(`/app-version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json()) as RemoteVersionPayload;
    return {
      buildId: typeof data.buildId === 'string' ? data.buildId : '',
      builtAt: typeof data.builtAt === 'string' ? data.builtAt : '',
      releaseNotes: normalizeReleaseNotes(data, CURRENT_RELEASE_NOTES),
    };
  } catch {
    return null;
  }
}

/**
 * Called by vite-plugin-pwa when a newly republished Service Worker is waiting to activate.
 */
export function notifySwUpdateReady(applyFn: () => Promise<void>): void {
  applySwUpdateFn = applyFn;

  void (async () => {
    const remote = await fetchRemoteAppVersion();
    const remoteReleaseNotes = remote?.releaseNotes || CURRENT_RELEASE_NOTES;
    const buildToken =
      remote?.buildId ||
      (typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'next');
    const versionKey = `sw_${buildToken}_${remoteReleaseNotes.releaseId}`;

    if (readRejectedVersion() === versionKey) {
      return;
    }

    currentState = {
      available: true,
      versionKey,
      builtAt: remote?.builtAt || '',
      source: 'sw',
      requiresReload: true,
      releaseNotes: remoteReleaseNotes,
    };
    emit();
  })();
}

/**
 * Accepts the republished update notice: saves acknowledgement for the current environment,
 * activates waiting SW / refreshes assets if reload is required, or closes cleanly if already on the latest build.
 */
export async function acceptAppUpdate(): Promise<void> {
  clearRejectedVersion();
  writeAcceptedReleaseId(currentState.releaseNotes.releaseId);

  if (!currentState.requiresReload) {
    currentState = {
      ...currentState,
      available: false,
    };
    emit();
    return;
  }

  if (applySwUpdateFn) {
    try {
      await applySwUpdateFn();
      setTimeout(() => {
        window.location.reload();
      }, 900);
      return;
    } catch {
      // Fall through to hard reload
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {
      // ignore
    }
  }
  window.location.reload();
}

/**
 * Dismisses the update prompt for the current browser session ("Agora não") without marking it accepted.
 */
export function rejectAppUpdate(): void {
  if (currentState.versionKey) {
    writeRejectedVersion(currentState.versionKey);
  }
  currentState = {
    ...currentState,
    available: false,
  };
  emit();
}

let versionWatcherStarted = false;

/**
 * Checks /app-version.json (generated on every production build) and verifies whether the user
 * has already accepted the changelog of the newly republished release in the active environment (Admin or Worker).
 */
export function startBuildVersionWatcher(): void {
  if (versionWatcherStarted || typeof window === 'undefined') return;
  versionWatcherStarted = true;

  const evaluateLocalReleaseNotice = () => {
    if (currentState.available) return;
    const acceptedId = readAcceptedReleaseId();
    if (acceptedId === CURRENT_RELEASE_NOTES.releaseId) return;

    const versionKey = `release_${CURRENT_RELEASE_NOTES.releaseId}`;
    if (readRejectedVersion() === versionKey) return;

    currentState = {
      available: true,
      versionKey,
      builtAt: '',
      source: 'release',
      requiresReload: false,
      releaseNotes: CURRENT_RELEASE_NOTES,
    };
    emit();
  };

  // Show unaccepted changelog shortly after boot when user lands directly on a republished build
  window.setTimeout(() => {
    evaluateLocalReleaseNotice();
  }, 1500);

  if (!import.meta.env.PROD) return;

  const localBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
  if (!localBuildId) return;

  const checkRemoteVersion = async () => {
    const remote = await fetchRemoteAppVersion();
    if (!remote?.buildId) return;

    if (remote.buildId === localBuildId) {
      evaluateLocalReleaseNotice();
      return;
    }

    const versionKey = `build_${remote.buildId}_${remote.releaseNotes.releaseId}`;
    if (readRejectedVersion() === versionKey) return;

    currentState = {
      available: true,
      versionKey,
      builtAt: remote.builtAt,
      source: applySwUpdateFn ? 'sw' : 'version',
      requiresReload: true,
      releaseNotes: remote.releaseNotes,
    };
    emit();
  };

  window.setTimeout(() => {
    void checkRemoteVersion();
  }, 10_000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkRemoteVersion();
    }
  });

  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkRemoteVersion();
    }
  }, 10 * 60 * 1000);
}
