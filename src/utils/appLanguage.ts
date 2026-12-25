import { useEffect, useState } from 'react';
import type { AppLanguage } from '../types';

export const LANG_STORAGE_KEY = 'lexlabora_lang';
export const LANG_DEFAULT_V2_KEY = 'lexlabora_lang_default_pt_ao_v1';
export const LANG_CHANGE_EVENT = 'lexlabora-language-change';

const VALID_LANGS: AppLanguage[] = ['pt-ao', 'pt', 'en', 'fr', 'es'];

export function isValidAppLanguage(val: unknown): val is AppLanguage {
  return typeof val === 'string' && (VALID_LANGS as string[]).includes(val);
}

export function readAppLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'pt-ao';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    const migrated = window.localStorage.getItem(LANG_DEFAULT_V2_KEY);
    if (!migrated) {
      window.localStorage.setItem(LANG_DEFAULT_V2_KEY, '1');
      if (!saved || saved === 'pt') {
        window.localStorage.setItem(LANG_STORAGE_KEY, 'pt-ao');
        return 'pt-ao';
      }
    }
    if (isValidAppLanguage(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'pt-ao';
}

export function setAppLanguage(next: AppLanguage): void {
  if (!isValidAppLanguage(next) || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANG_DEFAULT_V2_KEY, '1');
    window.localStorage.setItem(LANG_STORAGE_KEY, next);
  } catch {
    // Ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'pt-ao' ? 'pt-AO' : next;
  }
  window.dispatchEvent(new CustomEvent<AppLanguage>(LANG_CHANGE_EVENT, { detail: next }));
}

export function useAppLanguage(): [AppLanguage, (next: AppLanguage) => void] {
  const [lang, setLang] = useState<AppLanguage>(readAppLanguage);

  useEffect(() => {
    const handleEvent = (e: Event) => {
      const detail = (e as CustomEvent<AppLanguage>).detail;
      if (isValidAppLanguage(detail)) {
        setLang(detail);
      } else {
        setLang(readAppLanguage());
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LANG_STORAGE_KEY && isValidAppLanguage(e.newValue)) {
        setLang(e.newValue);
      }
    };

    window.addEventListener(LANG_CHANGE_EVENT, handleEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(LANG_CHANGE_EVENT, handleEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  return [lang, setAppLanguage];
}
