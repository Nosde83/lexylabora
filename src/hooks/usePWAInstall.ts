import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __LEXLABORA_DEFERRED_INSTALL_PROMPT__?: BeforeInstallPromptEvent | null;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__ || null;
  });
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standaloneMatch = window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standaloneMatch || iosStandalone) {
      setIsInstalled(true);
    }

    const ua = window.navigator.userAgent;
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream;
    setIsIOS(iosDevice);

    // Pick up any prompt already captured synchronously in index.html before lazy chunks mounted
    if (window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__) {
      setDeferredPrompt(window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const bip = e as BeforeInstallPromptEvent;
      window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__ = bip;
      setDeferredPrompt(bip);
    };

    const handleGlobalInstallable = () => {
      if (window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__) {
        setDeferredPrompt(window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__);
      }
    };

    const handleAppInstalled = () => {
      window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__ = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('lexlabora:pwa-installable', handleGlobalInstallable);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('lexlabora:pwa-installed', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('lexlabora:pwa-installable', handleGlobalInstallable);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('lexlabora:pwa-installed', handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const activePrompt = deferredPrompt || window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__ || null;
    if (!activePrompt) return false;
    await activePrompt.prompt();
    const { outcome } = await activePrompt.userChoice;
    if (outcome === 'accepted') {
      window.__LEXLABORA_DEFERRED_INSTALL_PROMPT__ = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    isIOS: isIOS && !isInstalled,
    promptInstall,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return isOnline;
}
