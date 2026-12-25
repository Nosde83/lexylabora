import { useEffect, useRef } from 'react';
import { useAppLanguage } from '../utils/appLanguage';
import { applyDomTranslation } from '../utils/domTranslator';

/**
 * Mounts once at the app root to keep all rendered environments
 * (HR Admin, Worker Portal, SuperAdmin Backoffice, and dialogs)
 * synchronized with the active user language selection.
 */
export function AppLanguageSync() {
  const [language] = useAppLanguage();
  const hasTranslatedRef = useRef(false);

  useEffect(() => {
    document.documentElement.lang = language === 'pt-ao' ? 'pt-AO' : language;
    const rootEl = document.getElementById('root');
    if (!rootEl) return;

    // Avoid DOM scanning overhead while untouched in default Angolan Portuguese
    if (language === 'pt-ao' && !hasTranslatedRef.current) {
      return;
    }
    hasTranslatedRef.current = true;

    let timer: number | null = null;
    let applying = false;

    const runPass = () => {
      if (applying) return;
      applying = true;
      try {
        applyDomTranslation(rootEl, language);
      } finally {
        applying = false;
      }
    };

    runPass();

    if (language === 'pt-ao') {
      // One restore pass back to original pt-ao baseline is sufficient
      hasTranslatedRef.current = false;
      return;
    }

    const observer = new MutationObserver(() => {
      if (applying) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        runPass();
      }, 30);
    });

    observer.observe(rootEl, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [language]);

  return null;
}
