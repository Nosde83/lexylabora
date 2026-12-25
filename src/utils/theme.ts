export type ThemeMode = 'light' | 'dark';
export type ThemeAccent = 'blue' | 'red' | 'amber' | 'emerald' | 'violet';
export type ThemePresetId = 'light' | 'dark' | 'red' | 'amber' | 'emerald' | 'violet';
export type SeasonalThemeId = 'festive' | 'summer' | 'autumn' | 'winter' | 'spring';

export interface ThemeConfig {
  mode: ThemeMode;
  accent: ThemeAccent;
  seasonalAuto?: boolean;
}

export const DEFAULT_THEME: ThemeConfig = {
  mode: 'light',
  accent: 'blue',
  seasonalAuto: false,
};

export interface SeasonalThemeInfo {
  id: SeasonalThemeId;
  label: string;
  periodLabel: string;
  description: string;
  mode: ThemeMode;
  accent: ThemeAccent;
  swatchPrimary: string;
  swatchSecondary: string;
}

export const SEASONAL_THEMES: SeasonalThemeInfo[] = [
  {
    id: 'festive',
    label: 'Época Festiva (Natal & Ano Novo)',
    periodLabel: '1 Dez – 6 Jan',
    description: 'Paleta Carmim Institucional para a quadra festiva e encerramento de ano.',
    mode: 'light',
    accent: 'red',
    swatchPrimary: '#991b1b',
    swatchSecondary: '#ef4444',
  },
  {
    id: 'summer',
    label: 'Verão & Época Quente',
    periodLabel: '7 Jan – 31 Mar',
    description: 'Paleta Âmbar Dourado luminosa para o primeiro trimestre e época quente.',
    mode: 'light',
    accent: 'amber',
    swatchPrimary: '#a16207',
    swatchSecondary: '#eab308',
  },
  {
    id: 'autumn',
    label: 'Transição & Cacimbo Inicial',
    periodLabel: '1 Abr – 30 Jun',
    description: 'Paleta Esmeralda serena para o segundo trimestre e início do cacimbo.',
    mode: 'light',
    accent: 'emerald',
    swatchPrimary: '#065f46',
    swatchSecondary: '#10b981',
  },
  {
    id: 'winter',
    label: 'Cacimbo & Inverno',
    periodLabel: '1 Jul – 31 Ago',
    description: 'Paleta Azul Nocturno Executiva para os meses mais frescos do cacimbo.',
    mode: 'dark',
    accent: 'blue',
    swatchPrimary: '#1e3a8a',
    swatchSecondary: '#60a5fa',
  },
  {
    id: 'spring',
    label: 'Primavera Corporativa',
    periodLabel: '1 Set – 30 Nov',
    description: 'Paleta Violeta criativa para a primavera e o último trimestre produtivo.',
    mode: 'light',
    accent: 'violet',
    swatchPrimary: '#5b21b6',
    swatchSecondary: '#8b5cf6',
  },
];

export function getSeasonalThemeForDate(date: Date = new Date()): SeasonalThemeInfo {
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate();

  if (month === 12 || (month === 1 && day <= 6)) {
    return SEASONAL_THEMES[0]; // festive
  }
  if ((month === 1 && day >= 7) || month === 2 || month === 3) {
    return SEASONAL_THEMES[1]; // summer
  }
  if (month >= 4 && month <= 6) {
    return SEASONAL_THEMES[2]; // autumn
  }
  if (month === 7 || month === 8) {
    return SEASONAL_THEMES[3]; // winter
  }
  return SEASONAL_THEMES[4]; // spring (9..11)
}

export function resolveEffectiveTheme(
  theme: ThemeConfig,
  date: Date = new Date()
): { mode: ThemeMode; accent: ThemeAccent; activeSeason: SeasonalThemeInfo | null } {
  if (theme.seasonalAuto) {
    const season = getSeasonalThemeForDate(date);
    return {
      mode: season.mode,
      accent: season.accent,
      activeSeason: season,
    };
  }
  return {
    mode: theme.mode === 'dark' ? 'dark' : 'light',
    accent: theme.accent || 'blue',
    activeSeason: null,
  };
}

export interface ThemePresetMeta {
  id: ThemePresetId;
  mode: ThemeMode;
  accent: ThemeAccent;
  swatchPrimary: string;
  swatchSecondary: string;
  swatchSurface: string;
  metaThemeColor: string;
}

export const THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: 'light',
    mode: 'light',
    accent: 'blue',
    swatchPrimary: '#1e3a8a',
    swatchSecondary: '#3b82f6',
    swatchSurface: '#f8fafc',
    metaThemeColor: '#0f172a',
  },
  {
    id: 'dark',
    mode: 'dark',
    accent: 'blue',
    swatchPrimary: '#2563eb',
    swatchSecondary: '#60a5fa',
    swatchSurface: '#0f172a',
    metaThemeColor: '#0b1120',
  },
  {
    id: 'red',
    mode: 'light',
    accent: 'red',
    swatchPrimary: '#991b1b',
    swatchSecondary: '#ef4444',
    swatchSurface: '#fef2f2',
    metaThemeColor: '#1c0b0e',
  },
  {
    id: 'amber',
    mode: 'light',
    accent: 'amber',
    swatchPrimary: '#a16207',
    swatchSecondary: '#eab308',
    swatchSurface: '#fefce8',
    metaThemeColor: '#1a1509',
  },
  {
    id: 'emerald',
    mode: 'light',
    accent: 'emerald',
    swatchPrimary: '#065f46',
    swatchSecondary: '#10b981',
    swatchSurface: '#ecfdf5',
    metaThemeColor: '#081c16',
  },
  {
    id: 'violet',
    mode: 'light',
    accent: 'violet',
    swatchPrimary: '#5b21b6',
    swatchSecondary: '#8b5cf6',
    swatchSurface: '#f5f3ff',
    metaThemeColor: '#130e24',
  },
];

const THEME_STORAGE_KEY = 'lexlabora_theme_v1';

const ACCENT_META_COLORS: Record<ThemeAccent, { light: string; dark: string }> = {
  blue: { light: '#0f172a', dark: '#0b1120' },
  red: { light: '#1c0b0e', dark: '#14080a' },
  amber: { light: '#1a1509', dark: '#130f07' },
  emerald: { light: '#081c16', dark: '#06130f' },
  violet: { light: '#130e24', dark: '#0d0919' },
};

export function readStoredTheme(): ThemeConfig {
  if (typeof window === 'undefined') {
    return { mode: 'light', accent: 'blue', seasonalAuto: false };
  }
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { mode: 'light', accent: 'blue', seasonalAuto: false };
    const parsed = JSON.parse(raw) as Partial<ThemeConfig>;
    const mode: ThemeMode = parsed.mode === 'dark' ? 'dark' : 'light';
    const validAccents: ThemeAccent[] = ['blue', 'red', 'amber', 'emerald', 'violet'];
    const accent: ThemeAccent =
      parsed.accent && validAccents.includes(parsed.accent) ? parsed.accent : 'blue';
    const seasonalAuto = Boolean(parsed.seasonalAuto);
    return { mode, accent, seasonalAuto };
  } catch {
    return { mode: 'light', accent: 'blue', seasonalAuto: false };
  }
}

export function saveStoredTheme(theme: ThemeConfig): void {
  try {
    window.localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({
        mode: theme.mode,
        accent: theme.accent,
        seasonalAuto: Boolean(theme.seasonalAuto),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function applyThemeToDocument(theme: ThemeConfig): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveEffectiveTheme(theme);
  const root = document.documentElement;
  root.dataset.mode = resolved.mode;
  root.dataset.accent = resolved.accent;
  root.dataset.seasonal = resolved.activeSeason ? resolved.activeSeason.id : 'manual';
  root.style.colorScheme = resolved.mode;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', ACCENT_META_COLORS[resolved.accent][resolved.mode]);
  }
}

export function getActivePresetId(theme: ThemeConfig): ThemePresetId {
  const resolved = resolveEffectiveTheme(theme);
  if (resolved.mode === 'dark' && resolved.accent === 'blue') return 'dark';
  if (resolved.accent === 'red') return 'red';
  if (resolved.accent === 'amber') return 'amber';
  if (resolved.accent === 'emerald') return 'emerald';
  if (resolved.accent === 'violet') return 'violet';
  return 'light';
}

