import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import type { AppLanguage } from '../types';
import { LANGUAGES } from '../utils/i18n';
import { useAppLanguage } from '../utils/appLanguage';

interface LanguageSwitcherButtonProps {
  variant?: 'topbar' | 'compact' | 'dark';
  language?: AppLanguage;
  onChangeLanguage?: (next: AppLanguage) => void;
  className?: string;
  align?: 'left' | 'right';
}

const SWITCHER_TITLE: Record<AppLanguage, string> = {
  'pt-ao': 'Selecionar idioma da aplicação',
  pt: 'Selecionar idioma da aplicação',
  en: 'Select application language',
  fr: "Sélectionner la langue de l'application",
  es: 'Seleccionar idioma de la aplicación',
};

/**
 * Compact language chip/dropdown rendered directly alongside AppRefreshButton ("Actualizar")
 * across every environment (HR Admin, Worker Portal, SuperAdmin Backoffice, Login screens).
 */
export const LanguageSwitcherButton: React.FC<LanguageSwitcherButtonProps> = ({
  variant = 'topbar',
  language: controlledLang,
  onChangeLanguage,
  className = '',
  align = 'right',
}) => {
  const [globalLang, setGlobalLang] = useAppLanguage();
  const activeLang = controlledLang ?? globalLang;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const currentMeta = LANGUAGES.find((l) => l.code === activeLang) || LANGUAGES[0];

  const handlePick = (next: AppLanguage) => {
    setGlobalLang(next);
    if (onChangeLanguage && next !== controlledLang) {
      onChangeLanguage(next);
    }
    setOpen(false);
  };

  const btnClass =
    variant === 'dark'
      ? 'inline-flex items-center justify-center gap-1 sm:gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg text-xs font-medium text-slate-200 bg-white/10 hover:bg-white/20 border border-white/15 transition-colors whitespace-nowrap shrink-0'
      : variant === 'compact'
        ? 'inline-flex items-center justify-center gap-1 sm:gap-1.5 h-8 px-1.5 sm:px-2.5 rounded-lg text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors whitespace-nowrap shrink-0'
        : 'inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 px-2 sm:px-2.5 rounded-lg text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors whitespace-nowrap shrink-0';

  return (
    <div ref={rootRef} className={`relative inline-flex shrink-0 ${className}`} data-no-translate="true">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={SWITCHER_TITLE[activeLang]}
        aria-label={SWITCHER_TITLE[activeLang]}
        className={btnClass}
      >
        <Globe className="w-3.5 h-3.5 shrink-0 opacity-80" />
        <span className="font-mono text-[11px] font-bold tracking-tight">{currentMeta.short}</span>
        <ChevronDown
          className={`hidden sm:block w-3 h-3 shrink-0 opacity-70 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={SWITCHER_TITLE[activeLang]}
          className={`absolute top-full mt-1.5 w-52 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-50 text-left ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="px-3 py-1.5 border-b border-slate-100">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {activeLang === 'en'
                ? 'Language'
                : activeLang === 'fr'
                  ? 'Langue'
                  : activeLang === 'es'
                    ? 'Idioma'
                    : 'Idioma'}
            </p>
          </div>
          {LANGUAGES.map((item) => {
            const selected = item.code === activeLang;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => handlePick(item.code)}
                className={`w-full px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors ${
                  selected
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50 font-medium'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-7 text-center font-mono text-[10px] font-bold py-0.5 rounded border shrink-0 ${
                      selected
                        ? 'bg-blue-900 text-white border-blue-900'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {item.short}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {selected && <Check className="w-3.5 h-3.5 text-blue-900 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
