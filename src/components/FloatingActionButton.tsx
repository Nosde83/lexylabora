import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X } from 'lucide-react';

export type FloatingActionEnvironment = 'hr' | 'worker' | 'admin';

export interface FloatingActionItem {
  id?: string;
  label: string;
  shortLabel?: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}

export interface FloatingActionButtonProps {
  /** Full button label shown on tablet/desktop (and mobile unless shortLabel is provided) */
  label: string;
  /** Optional concise label for narrow mobile viewports (<640px) */
  shortLabel?: string;
  /** Optional leading icon (defaults to Plus) */
  icon?: React.ReactNode;
  /** Primary action click handler (ignored when `actions` speed-dial array is provided) */
  onClick?: () => void;
  disabled?: boolean;
  /** Hide the FAB (e.g. while an inline creation form or modal is already active) */
  hidden?: boolean;
  title?: string;
  /**
   * Environment positioning preset:
   * - 'hr': anchored bottom-right directly above HR Lexina (bottom-4 right-4)
   * - 'worker': anchored bottom-right directly above Worker Lexina (bottom-5 right-5)
   * - 'admin': anchored bottom-right in SuperAdmin backoffice (no Lexina)
   */
  environment?: FloatingActionEnvironment;
  /** Optional speed-dial list for screens that have 2+ peer creation actions */
  actions?: FloatingActionItem[];
  /** Visual tone — 'primary' inherits the active company color theme */
  tone?: 'primary' | 'slate';
  /** Optional explicit background color override (e.g., Worker Portal custom accentColor) */
  accentColor?: string;
}

const LEXINA_EVENT = 'lexlabora:lexina-open-change';

declare global {
  interface Window {
    __lexlaboraLexinaOpen?: boolean;
  }
}

export function notifyLexinaOpenState(open: boolean): void {
  if (typeof window === 'undefined') return;
  window.__lexlaboraLexinaOpen = open;
  window.dispatchEvent(new CustomEvent(LEXINA_EVENT, { detail: { open } }));
}

export const FloatingActionButton: React.FC<FloatingActionButtonProps> = ({
  label,
  shortLabel,
  icon,
  onClick,
  disabled = false,
  hidden = false,
  title,
  environment = 'hr',
  actions,
  tone = 'primary',
  accentColor,
}) => {
  const [lexinaOpen, setLexinaOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(window.__lexlaboraLexinaOpen) : false
  );
  const [dialOpen, setDialOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const hasDial = Boolean(actions && actions.length > 0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onLexinaChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ open?: boolean }>).detail;
      const isOpen = Boolean(detail?.open);
      setLexinaOpen(isOpen);
      if (isOpen) setDialOpen(false);
    };
    window.addEventListener(LEXINA_EVENT, onLexinaChange);
    return () => window.removeEventListener(LEXINA_EVENT, onLexinaChange);
  }, []);

  useEffect(() => {
    if (!dialOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setDialOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDialOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [dialOpen]);

  useEffect(() => {
    if (hidden) setDialOpen(false);
  }, [hidden]);

  if (hidden || typeof document === 'undefined') return null;

  // Precision bottom-right offset directly above Lexina chatbot with exact 12px breathing gap
  // HR Lexina: bottom-4 right-4 (~44px tall -> top at 60px) => FAB at bottom-[72px] right-4
  // Worker Lexina: bottom-5 right-5 (~56px tall -> top at 76px) => FAB at bottom-[88px] right-5
  // Admin Backoffice: no Lexina => FAB at bottom-5 right-5
  const positionClass =
    environment === 'worker'
      ? 'bottom-[88px] right-5'
      : environment === 'admin'
        ? 'bottom-5 right-5'
        : 'bottom-[72px] right-4';

  const toneClass = accentColor
    ? 'text-white hover:brightness-110'
    : tone === 'slate'
      ? 'bg-slate-900 hover:bg-slate-800 text-white'
      : 'bg-blue-900 hover:bg-blue-800 text-white';

  const isSuppressed = lexinaOpen && environment !== 'admin';

  const handleMainClick = () => {
    if (disabled) return;
    if (hasDial) {
      setDialOpen((prev) => !prev);
      return;
    }
    onClick?.();
  };

  const content = (
    <div
      ref={rootRef}
      style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
      className={`no-print print:hidden fixed ${positionClass} z-40 flex flex-col items-end gap-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
        isSuppressed ? 'opacity-0 pointer-events-none scale-95' : 'opacity-100 scale-100'
      }`}
    >
      {/* Speed-Dial Menu (only when multiple peer creation actions exist on the same view) */}
      {hasDial && dialOpen && (
        <div
          role="menu"
          aria-label={label}
          className="flex flex-col items-end gap-2 mb-1 animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          {actions!.map((item, idx) => (
            <button
              key={item.id || `${item.label}-${idx}`}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              title={item.title || item.label}
              onClick={() => {
                setDialOpen(false);
                item.onClick();
              }}
              className="group inline-flex items-center gap-2.5 h-10 pl-3 pr-4 rounded-full bg-white text-slate-900 hover:bg-slate-50 border border-slate-200/95 shadow-[0_10px_26px_-6px_rgba(15,23,42,0.24)] disabled:opacity-45 disabled:cursor-not-allowed transition-[transform,box-shadow,background-color] duration-150 hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 whitespace-nowrap max-w-[calc(100vw-2rem)]"
            >
              <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-900 flex items-center justify-center shrink-0">
                {item.icon || <Plus className="w-3.5 h-3.5" />}
              </span>
              <span className="text-xs font-semibold tracking-tight truncate">
                <span className="sm:hidden">{item.shortLabel || item.label}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Primary Floating Action Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={handleMainClick}
        title={title || label}
        aria-label={label}
        aria-expanded={hasDial ? dialOpen : undefined}
        aria-haspopup={hasDial ? 'menu' : undefined}
        style={accentColor ? { backgroundColor: accentColor } : undefined}
        className={`group inline-flex items-center gap-2.5 min-h-[44px] h-11 sm:h-[46px] pl-2 pr-4 sm:pl-2.5 sm:pr-5 rounded-full ${toneClass} border border-white/20 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.34)] hover:shadow-[0_14px_34px_-6px_rgba(15,23,42,0.44)] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:translate-y-0 transition-[transform,box-shadow,background-color,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 select-none whitespace-nowrap max-w-[calc(100vw-2rem)]`}
      >
        <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/15 group-hover:bg-white/22 flex items-center justify-center shrink-0 transition-transform duration-200">
          {hasDial && dialOpen ? (
            <X className="w-4 h-4 shrink-0" />
          ) : (
            icon || <Plus className="w-4 h-4 shrink-0 stroke-[2.4]" />
          )}
        </span>
        <span className="text-xs sm:text-[13px] font-semibold tracking-tight truncate">
          <span className="sm:hidden">{shortLabel || label}</span>
          <span className="hidden sm:inline">{label}</span>
        </span>
      </button>
    </div>
  );

  return createPortal(content, document.body);
};
