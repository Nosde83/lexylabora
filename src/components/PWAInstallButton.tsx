import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import type { AppLanguage } from '../types';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { I18N } from '../utils/i18n';
import { getEffectiveEnvironment, isInsideEnvironmentScope } from '../utils/pwaIsolation';

interface PWAInstallButtonProps {
  language: AppLanguage;
  variant?: 'sidebar' | 'light';
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  language,
  variant = 'sidebar',
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const dict = I18N[language];

  if (
    getEffectiveEnvironment() !== 'client' ||
    !isInsideEnvironmentScope('client') ||
    isInstalled ||
    (!isInstallable && !isIOS)
  ) {
    return null;
  }

  const handleClick = async () => {
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    const accepted = await promptInstall();
    if (accepted) {
      onInstalled?.();
    }
  };

  const btnClasses =
    variant === 'sidebar'
      ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap'
      : 'w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={btnClasses}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{dict.pwa.installApp}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-[22%] overflow-hidden bg-white border border-slate-200 shadow-sm shrink-0 p-0.5 flex items-center justify-center">
                  <img
                    src="/pwa-192x192.png?v=2"
                    alt="Lexylabora"
                    className="w-full h-full object-contain scale-[1.04]"
                  />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{dict.pwa.iosModalTitle}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{dict.pwa.iosModalSub}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                aria-label={dict.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-xs text-slate-700">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-900 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                  1
                </span>
                <span className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                  <Share className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  {dict.pwa.iosStep1}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-900 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                  2
                </span>
                <span className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                  <Smartphone className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  {dict.pwa.iosStep2}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-900 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                  3
                </span>
                <span className="pt-0.5">{dict.pwa.iosStep3}</span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              {dict.common.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ language: AppLanguage }> = ({ language }) => {
  const isOnline = useOnlineStatus();
  const dict = I18N[language];

  if (isOnline) return null;

  return (
    <div
      className="no-print bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-medium text-amber-900 flex items-center justify-center gap-2"
      role="status"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
      <span>{dict.pwa.offlineBanner}</span>
    </div>
  );
};
