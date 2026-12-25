export type PwaEnvironment = 'client' | 'admin' | 'worker';

export const PWA_LOCK_STORAGE_KEY = 'lexlabora_pwa_locked_env_v1';

export interface PwaEnvironmentMeta {
  env: PwaEnvironment;
  manifest: string;
  icon192: string;
  icon512: string;
  appleIcon: string;
  shortName: string;
  title: string;
  subtitle: string;
  themeColor: string;
  scopePrefix: string;
  entryUrl: string;
}

export const PWA_ENV_CONFIG: Record<PwaEnvironment, PwaEnvironmentMeta> = {
  client: {
    env: 'client',
    manifest: '/manifest.webmanifest?v=3',
    icon192: '/pwa-192x192.png?v=3',
    icon512: '/pwa-512x512.png?v=3',
    appleIcon: '/apple-touch-icon.png?v=3',
    shortName: 'Lexylabora',
    title: 'Lexylabora — Gestão de RH, Disciplina Laboral & Compliance',
    subtitle: 'Lexylabora · Plataforma Laboral',
    themeColor: '#0f172a',
    scopePrefix: '/app/',
    entryUrl: '/app/?pwa=client',
  },
  admin: {
    env: 'admin',
    manifest: '/admin-manifest.webmanifest?v=3',
    icon192: '/admin-pwa-192x192.png?v=3',
    icon512: '/admin-pwa-512x512.png?v=3',
    appleIcon: '/admin-apple-touch-icon.png?v=3',
    shortName: 'LexxAdmin',
    title: 'Lexylabora Admin — Backoffice SaaS',
    subtitle: 'Lexylabora Admin · Backoffice SaaS',
    themeColor: '#0d1629',
    scopePrefix: '/admin/',
    entryUrl: '/admin/?pwa=admin',
  },
  worker: {
    env: 'worker',
    manifest: '/worker-manifest.webmanifest?v=3',
    icon192: '/worker-pwa-192x192.png?v=3',
    icon512: '/worker-pwa-512x512.png?v=3',
    appleIcon: '/worker-apple-touch-icon.png?v=3',
    shortName: 'LexxWorker',
    title: 'Lexylabora — Portal do Trabalhador',
    subtitle: 'Lexylabora · Portal do Trabalhador',
    themeColor: '#065f46',
    scopePrefix: '/worker/',
    entryUrl: '/worker/?pwa=worker',
  },
};

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const standaloneMatch =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone =
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return standaloneMatch || iosStandalone;
  } catch {
    return false;
  }
}

export function classifyUrlEnvironment(urlString: string): PwaEnvironment {
  try {
    const parsed = new URL(urlString, window.location.origin);
    const pathname = (parsed.pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
    const params = parsed.searchParams;
    const hash = (parsed.hash || '').toLowerCase();
    const pwaParam = (params.get('pwa') || '').toLowerCase();

    if (
      pathname === '/admin' ||
      pathname.startsWith('/admin/') ||
      params.has('admin') ||
      hash === '#admin' ||
      pwaParam === 'admin'
    ) {
      return 'admin';
    }
    if (
      pathname === '/worker' ||
      pathname.startsWith('/worker/') ||
      params.has('worker') ||
      hash === '#worker' ||
      pwaParam === 'worker'
    ) {
      return 'worker';
    }
    return 'client';
  } catch {
    return 'client';
  }
}

export function detectUrlEnvironment(): PwaEnvironment {
  if (typeof window === 'undefined') return 'client';
  return classifyUrlEnvironment(window.location.href);
}

export function isInsideEnvironmentScope(env: PwaEnvironment): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = (window.location.pathname || '/').toLowerCase();
  const prefix = PWA_ENV_CONFIG[env].scopePrefix;
  return pathname === prefix.slice(0, -1) || pathname.startsWith(prefix);
}

/**
 * When running inside an installed standalone PWA, permanently locks the window
 * to the environment whose PWA icon launched it (client, admin, or worker) so one
 * installed PWA can never navigate into or serve as an entry point for another.
 */
export function getLockedStandaloneEnvironment(): PwaEnvironment | null {
  if (typeof window === 'undefined' || !isStandalonePwa()) return null;

  try {
    const stored = window.sessionStorage.getItem(PWA_LOCK_STORAGE_KEY);
    if (stored === 'client' || stored === 'admin' || stored === 'worker') {
      return stored;
    }
  } catch {
    // ignore storage restrictions
  }

  let initialEnv: PwaEnvironment = detectUrlEnvironment();
  try {
    const pwaParam = (new URLSearchParams(window.location.search).get('pwa') || '').toLowerCase();
    if (pwaParam === 'client' || pwaParam === 'admin' || pwaParam === 'worker') {
      initialEnv = pwaParam;
    }
    window.sessionStorage.setItem(PWA_LOCK_STORAGE_KEY, initialEnv);
  } catch {
    // ignore storage restrictions
  }
  return initialEnv;
}

export function getEffectiveEnvironment(): PwaEnvironment {
  return getLockedStandaloneEnvironment() ?? detectUrlEnvironment();
}

export function enforceStandaloneEnvironmentUrl(): PwaEnvironment {
  const locked = getLockedStandaloneEnvironment();
  if (!locked || typeof window === 'undefined') {
    return detectUrlEnvironment();
  }
  const current = detectUrlEnvironment();
  const expectedPrefix = PWA_ENV_CONFIG[locked].scopePrefix;
  const pathname = (window.location.pathname || '/').toLowerCase();
  if (current !== locked || !pathname.startsWith(expectedPrefix)) {
    try {
      window.history.replaceState({}, '', PWA_ENV_CONFIG[locked].entryUrl);
    } catch {
      // ignore history restrictions
    }
  }
  return locked;
}

let navGuardInstalled = false;

/**
 * Installs a capture-phase document click guard when running inside a standalone PWA
 * so clicking any same-origin anchor pointing to a different portal environment
 * (/admin/, /worker/, /app/) is strictly blocked.
 */
export function installStandaloneNavigationGuard(): void {
  if (navGuardInstalled || typeof window === 'undefined' || typeof document === 'undefined') return;
  const locked = getLockedStandaloneEnvironment();
  if (!locked) return;
  navGuardInstalled = true;

  document.addEventListener(
    'click',
    (event) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }
      try {
        const dest = new URL(rawHref, window.location.origin);
        if (dest.origin !== window.location.origin) return;
        const destEnv = classifyUrlEnvironment(dest.href);
        if (destEnv !== locked) {
          event.preventDefault();
          event.stopPropagation();
        }
      } catch {
        // ignore invalid href
      }
    },
    true
  );
}

export function applyEnvironmentHeadMetadata(
  env: PwaEnvironment,
  overrides?: { title?: string; themeColor?: string }
): void {
  if (typeof document === 'undefined') return;
  const cfg = PWA_ENV_CONFIG[env];

  document.title = overrides?.title || cfg.title;

  const insideScopedPath = isInsideEnvironmentScope(env) || isStandalonePwa();
  const manifests = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="manifest"]'));
  if (!insideScopedPath) {
    manifests.forEach((m) => m.remove());
  } else if (manifests.length === 0) {
    const link = document.createElement('link');
    link.id = 'pwa-manifest-link';
    link.rel = 'manifest';
    link.href = cfg.manifest;
    document.head.appendChild(link);
  } else {
    if (manifests[0].getAttribute('href') !== cfg.manifest) {
      manifests[0].setAttribute('href', cfg.manifest);
    }
    for (let i = 1; i < manifests.length; i++) {
      manifests[i].remove();
    }
  }

  const iconLinks = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="icon"], link[rel="shortcut icon"]'
  );
  iconLinks.forEach((link) => {
    if (link.getAttribute('href') !== cfg.icon192) {
      link.setAttribute('href', cfg.icon192);
    }
  });

  const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (appleIcon && appleIcon.getAttribute('href') !== cfg.appleIcon) {
    appleIcon.setAttribute('href', cfg.appleIcon);
  }

  const appleTitle = document.querySelector<HTMLMetaElement>(
    'meta[name="apple-mobile-web-app-title"]'
  );
  if (appleTitle && appleTitle.getAttribute('content') !== cfg.shortName) {
    appleTitle.setAttribute('content', cfg.shortName);
  }

  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const nextTheme = overrides?.themeColor || cfg.themeColor;
  if (themeMeta && themeMeta.getAttribute('content') !== nextTheme) {
    themeMeta.setAttribute('content', nextTheme);
  }
}
