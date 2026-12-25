import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const SIZE_MAP = {
  sm: 'max-w-[400px]',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-6xl',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  children,
  footer,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isSmall = size === 'sm';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6 bg-slate-950/50 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${SIZE_MAP[size]} bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col max-h-[92dvh] sm:max-h-[90vh] overflow-hidden`}
      >
        <div
          className={`flex items-start justify-between gap-3 border-b border-slate-200 shrink-0 ${
            isSmall ? 'px-4 py-3' : 'px-4 py-3 sm:px-6 sm:py-4'
          }`}
        >
          <div className="min-w-0">
            <h2
              className={`${
                isSmall ? 'text-sm' : 'text-sm sm:text-base'
              } font-semibold text-slate-900 line-clamp-2 sm:truncate`}
            >
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 break-words">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 -mr-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`${isSmall ? 'p-4' : 'p-4 sm:p-6'} overflow-y-auto flex-1`}>{children}</div>

        {footer && (
          <div
            className={`${
              isSmall ? 'px-4 py-3' : 'px-4 py-3 sm:px-6 sm:py-4'
            } bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 sm:gap-3 shrink-0 [&>button]:max-w-full [&>button]:justify-center`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
