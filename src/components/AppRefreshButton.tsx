import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { acceptAppUpdate, getAppUpdateState } from '../utils/appUpdateChannel';

interface AppRefreshButtonProps {
  variant?: 'topbar' | 'compact' | 'dark';
  label?: string;
  title?: string;
  showLabel?: boolean;
  className?: string;
}

/**
 * Universal page & PWA refresh button across all 3 environments
 * (Empresa /, Backoffice Admin /admin, Portal do Trabalhador /worker).
 * Checks for any waiting Service Worker update before reloading cleanly.
 */
export const AppRefreshButton: React.FC<AppRefreshButtonProps> = ({
  variant = 'topbar',
  label = 'Actualizar',
  title = 'Actualizar página da aplicação',
  showLabel = true,
  className = '',
}) => {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);

    try {
      // If a newer Service Worker / build update is already queued, apply it immediately
      if (getAppUpdateState().available) {
        await acceptAppUpdate();
        return;
      }

      // Ask active Service Worker to check for fresh assets (bounded to 1.2s so offline never hangs)
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await Promise.race([
            reg.update().catch(() => undefined),
            new Promise((resolve) => window.setTimeout(resolve, 1200)),
          ]);
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            window.setTimeout(() => window.location.reload(), 350);
            return;
          }
        }
      }
    } catch {
      // Fall through to standard reload
    }

    window.location.reload();
  };

  const baseStyles =
    variant === 'dark'
      ? 'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-200 bg-white/10 hover:bg-white/20 border border-white/15 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0'
      : variant === 'compact'
        ? 'inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0'
        : 'inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0';

  return (
    <button
      type="button"
      onClick={() => void handleRefresh()}
      disabled={refreshing}
      title={title}
      aria-label={title}
      className={`${baseStyles} ${className}`}
    >
      <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
      {showLabel && <span className="hidden sm:inline">{refreshing ? 'A actualizar...' : label}</span>}
    </button>
  );
};
