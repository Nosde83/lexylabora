import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {notifySwUpdateReady, startBuildVersionWatcher} from './utils/appUpdateChannel';
import {installStandaloneNavigationGuard} from './utils/pwaIsolation';
import {applyThemeToDocument, readStoredTheme} from './utils/theme';

applyThemeToDocument(readStoredTheme());
installStandaloneNavigationGuard();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        notifySwUpdateReady(() => updateSW(true));
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          const checkUpdate = () => {
            if (navigator.onLine !== false) {
              registration.update().catch(() => {});
            }
          };
          checkUpdate();
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              checkUpdate();
            }
          });
          // Periodically check for newly republished PWA versions every 15 minutes
          setInterval(checkUpdate, 15 * 60 * 1000);
        }
      },
      onRegisterError() {
        // Ignore service worker registration errors in restricted preview iframes
      },
    });
  } catch {
    // Ignore synchronous SW registration errors in restricted environments
  }
}

import {AppLanguageSync} from './components/AppLanguageSync';
import {dismissPwaStartupSplash} from './utils/pwaSplash';

startBuildVersionWatcher();

createRoot(document.getElementById('root')!).render(
  <>
    <AppLanguageSync />
    <App />
  </>
);

dismissPwaStartupSplash();
