import React from 'react';
import { AlertTriangle, BellRing, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastItem } from '../utils/notificationEngine';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed bottom-[136px] right-4 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      role="region"
      aria-live="polite"
      aria-label="Notificações"
    >
      {toasts.map((toast) => {
        const iconStyle =
          toast.severity === 'critical'
            ? 'bg-red-50 text-red-700 border-red-200'
            : toast.severity === 'warning'
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : toast.severity === 'success'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-blue-50 text-blue-800 border-blue-200';

        const Icon =
          toast.severity === 'critical'
            ? AlertTriangle
            : toast.severity === 'warning'
              ? BellRing
              : toast.severity === 'success'
                ? CheckCircle2
                : Info;

        return (
          <div
            key={toast.id}
            className="pointer-events-auto bg-white border border-slate-200 rounded-xl shadow-lg p-3.5 flex items-start gap-3 transition-all duration-200"
          >
            <div
              className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${iconStyle}`}
            >
              <Icon className="w-4 h-4" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900 leading-snug">{toast.title}</p>
                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  className="p-0.5 text-slate-400 hover:text-slate-700 rounded transition-colors shrink-0"
                  aria-label="Fechar notificação"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{toast.body}</p>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                  className="mt-2 inline-flex items-center text-xs font-semibold text-blue-900 hover:text-blue-700 underline underline-offset-2"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
