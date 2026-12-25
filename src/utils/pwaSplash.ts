declare global {
  interface Window {
    __LL_SPLASH_START_TS__?: number;
  }
}

const MIN_SPLASH_DURATION_MS = 1150;
const REDUCED_SPLASH_DURATION_MS = 140;
const EXIT_TRANSITION_MS = 400;
const HARD_FAILSAFE_MS = 3200;

let dismissed = false;

export function dismissPwaStartupSplash(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || dismissed) return;
  dismissed = true;

  const splashEl = document.getElementById('pwa-startup-splash');
  if (!splashEl) return;

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const startTs =
    typeof window.__LL_SPLASH_START_TS__ === 'number' ? window.__LL_SPLASH_START_TS__ : 0;
  const elapsed = startTs > 0 ? Math.max(0, performance.now() - startTs) : MIN_SPLASH_DURATION_MS;
  const targetMin = prefersReducedMotion ? REDUCED_SPLASH_DURATION_MS : MIN_SPLASH_DURATION_MS;
  const waitMs = Math.max(0, targetMin - elapsed);

  const runExit = () => {
    const el = document.getElementById('pwa-startup-splash');
    if (!el) return;
    el.setAttribute('aria-hidden', 'true');
    el.classList.add('ll-splash-exit');
    window.setTimeout(() => {
      const target = document.getElementById('pwa-startup-splash');
      if (target && target.parentNode) {
        target.parentNode.removeChild(target);
      }
    }, prefersReducedMotion ? 40 : EXIT_TRANSITION_MS);
  };

  window.setTimeout(runExit, waitMs);

  // Absolute failsafe so the splash never blocks interaction even if timers drift
  window.setTimeout(() => {
    const target = document.getElementById('pwa-startup-splash');
    if (target && target.parentNode) {
      target.parentNode.removeChild(target);
    }
  }, HARD_FAILSAFE_MS);
}
