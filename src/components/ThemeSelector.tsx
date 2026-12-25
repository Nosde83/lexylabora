import React, { useEffect, useRef, useState } from 'react';
import { CalendarRange, Check, Moon, Palette, Sun } from 'lucide-react';
import type { AppLanguage } from '../types';
import { I18N } from '../utils/i18n';
import {
  getActivePresetId,
  getSeasonalThemeForDate,
  resolveEffectiveTheme,
  SEASONAL_THEMES,
  THEME_PRESETS,
  type ThemeConfig,
  type ThemePresetMeta,
} from '../utils/theme';

interface ThemeSelectorProps {
  language: AppLanguage;
  theme: ThemeConfig;
  onChange: (next: ThemeConfig) => void;
}

export const ThemePopoverButton: React.FC<ThemeSelectorProps> = ({
  language,
  theme,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const td = I18N[language].themes;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const effective = resolveEffectiveTheme(theme);
  const activeSeasonNow = getSeasonalThemeForDate();
  const activePresetId = getActivePresetId(theme);
  const activePreset =
    THEME_PRESETS.find((p) => p.id === activePresetId) || THEME_PRESETS[0];

  const handleSelectPreset = (preset: ThemePresetMeta) => {
    onChange({ mode: preset.mode, accent: preset.accent, seasonalAuto: false });
  };

  const handleToggleDarkSurface = () => {
    onChange({
      mode: effective.mode === 'dark' ? 'light' : 'dark',
      accent: effective.accent,
      seasonalAuto: false,
    });
  };

  const handleToggleSeasonal = () => {
    const nextSeasonal = !theme.seasonalAuto;
    if (nextSeasonal) {
      onChange({
        mode: activeSeasonNow.mode,
        accent: activeSeasonNow.accent,
        seasonalAuto: true,
      });
    } else {
      onChange({
        mode: effective.mode,
        accent: effective.accent,
        seasonalAuto: false,
      });
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-2 py-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
        aria-label={td.label}
        title={td.label}
        aria-expanded={open}
      >
        <span
          className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
          style={{
            background: `linear-gradient(135deg, ${activePreset.swatchPrimary} 55%, ${activePreset.swatchSecondary} 100%)`,
          }}
        />
        <Palette className="w-4 h-4 shrink-0" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-76 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-900">{td.popoverTitle}</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">{td.popoverSubtitle}</p>
            </div>
            <button
              type="button"
              onClick={handleToggleDarkSurface}
              title={effective.mode === 'dark' ? td.switchToLight : td.switchToDark}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
            >
              {effective.mode === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-slate-600" />
              )}
            </button>
          </div>

          <div className="p-3 grid grid-cols-2 gap-2">
            {THEME_PRESETS.map((preset) => {
              const isSelected =
                !theme.seasonalAuto &&
                (preset.id === 'dark'
                  ? effective.mode === 'dark' && effective.accent === 'blue'
                  : preset.id === 'light'
                    ? effective.mode === 'light' && effective.accent === 'blue'
                    : effective.accent === preset.accent);

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-all ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 border border-black/15 shadow-xs"
                    style={{
                      background:
                        preset.id === 'dark'
                          ? 'linear-gradient(135deg, #0f172a 50%, #2563eb 100%)'
                          : `linear-gradient(135deg, ${preset.swatchPrimary} 50%, ${preset.swatchSecondary} 100%)`,
                    }}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[2.75]" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {td.presets[preset.id]}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                  <CalendarRange className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  Tema Sazonal (Época do Ano)
                </span>
                {theme.seasonalAuto && (
                  <p className="text-[10px] text-slate-500 truncate mt-0.5">
                    Activo: {activeSeasonNow.label}
                  </p>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(theme.seasonalAuto)}
                onClick={handleToggleSeasonal}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  theme.seasonalAuto ? 'bg-blue-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    theme.seasonalAuto ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
              <span className="text-[11px] font-medium text-slate-600 flex items-center gap-1.5">
                {effective.mode === 'dark' ? (
                  <Moon className="w-3.5 h-3.5 text-blue-500" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-600" />
                )}
                {td.darkSurfaceToggle}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={effective.mode === 'dark'}
                onClick={handleToggleDarkSurface}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  effective.mode === 'dark' ? 'bg-blue-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    effective.mode === 'dark' ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ThemeCompactBar: React.FC<ThemeSelectorProps> = ({
  language,
  theme,
  onChange,
}) => {
  const td = I18N[language].themes;
  const effective = resolveEffectiveTheme(theme);

  return (
    <div className="theme-sidebar-card inline-flex flex-col gap-2 px-4 py-3 rounded-xl border w-full max-w-[248px]">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 tracking-wide">
          <Palette className="w-3.5 h-3.5 text-blue-300 shrink-0" />
          {td.label}
        </span>
        <span className="text-[11px] font-medium text-blue-200/90 truncate">
          {theme.seasonalAuto ? 'Sazonal' : td.presets[getActivePresetId(theme)]}
        </span>
      </div>
      <div className="flex items-center justify-between gap-1.5">
        {THEME_PRESETS.map((preset) => {
          const active =
            preset.id === 'dark'
              ? effective.mode === 'dark' && effective.accent === 'blue'
              : preset.id === 'light'
                ? effective.mode === 'light' && effective.accent === 'blue'
                : effective.accent === preset.accent;
          return (
            <button
              key={preset.id}
              type="button"
              title={td.presets[preset.id]}
              aria-label={td.presets[preset.id]}
              aria-pressed={active}
              onClick={() =>
                onChange({ mode: preset.mode, accent: preset.accent, seasonalAuto: false })
              }
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                active
                  ? 'ring-2 ring-white scale-110 shadow-sm'
                  : 'opacity-80 hover:opacity-100 hover:scale-105'
              }`}
              style={{
                background:
                  preset.id === 'dark'
                    ? 'linear-gradient(135deg, #0f172a 50%, #3b82f6 100%)'
                    : `linear-gradient(135deg, ${preset.swatchPrimary} 50%, ${preset.swatchSecondary} 100%)`,
              }}
            >
              {active && <Check className="w-3.5 h-3.5 text-white stroke-[2.75]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ThemeSettingsCard: React.FC<ThemeSelectorProps> = ({
  language,
  theme,
  onChange,
}) => {
  const td = I18N[language].themes;
  const effective = resolveEffectiveTheme(theme);
  const currentSeason = getSeasonalThemeForDate();

  const handleToggleSeasonal = () => {
    const nextSeasonal = !theme.seasonalAuto;
    if (nextSeasonal) {
      onChange({
        mode: currentSeason.mode,
        accent: currentSeason.accent,
        seasonalAuto: true,
      });
    } else {
      onChange({
        mode: effective.mode,
        accent: effective.accent,
        seasonalAuto: false,
      });
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4 text-blue-900" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{td.settingsTitle}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {td.settingsSubtitle} A paleta escolhida aplica-se automaticamente também ao Portal do
              Trabalhador.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onChange({
              mode: effective.mode === 'dark' ? 'light' : 'dark',
              accent: effective.accent,
              seasonalAuto: false,
            })
          }
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          {effective.mode === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              {td.switchToLight}
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-slate-600" />
              {td.switchToDark}
            </>
          )}
        </button>
      </div>

      {/* Seasonal Auto-Theming Switch & Calendar */}
      <div
        className={`rounded-xl border p-4 space-y-3.5 transition-colors ${
          theme.seasonalAuto
            ? 'border-blue-300 bg-blue-50/50'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <CalendarRange className="w-4 h-4 text-blue-900" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Alterar Tema Automaticamente Conforme a Época do Ano
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                Quando activado, a Lexylabora e o Portal do Trabalhador ajustam automaticamente a
                paleta de cores ao longo do calendário anual. Época actual:{' '}
                <strong className="text-blue-900">
                  {currentSeason.label} ({currentSeason.periodLabel})
                </strong>
                .
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={Boolean(theme.seasonalAuto)}
            onClick={handleToggleSeasonal}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              theme.seasonalAuto ? 'bg-blue-900' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                theme.seasonalAuto ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {SEASONAL_THEMES.map((season) => {
            const isCurrent = season.id === currentSeason.id;
            return (
              <div
                key={season.id}
                className={`p-2.5 rounded-lg border text-left ${
                  isCurrent && theme.seasonalAuto
                    ? 'bg-white border-blue-600 ring-1 ring-blue-500/20'
                    : 'bg-white/80 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${season.swatchPrimary} 50%, ${season.swatchSecondary} 100%)`,
                    }}
                  />
                  <span className="text-[10px] font-mono text-slate-500">{season.periodLabel}</span>
                </div>
                <p className="text-[11px] font-semibold text-slate-900 mt-1.5 leading-snug">
                  {season.label}
                </p>
                {isCurrent && (
                  <p className="text-[10px] font-semibold text-blue-900 mt-0.5">
                    {theme.seasonalAuto ? 'Em vigor agora' : 'Época actual'}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Manual Palette Presets */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {THEME_PRESETS.map((preset) => {
          const isSelected =
            !theme.seasonalAuto &&
            (preset.id === 'dark'
              ? effective.mode === 'dark' && effective.accent === 'blue'
              : preset.id === 'light'
                ? effective.mode === 'light' && effective.accent === 'blue'
                : effective.accent === preset.accent);

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                onChange({ mode: preset.mode, accent: preset.accent, seasonalAuto: false })
              }
              className={`group p-3 rounded-xl border text-left transition-all flex flex-col gap-2.5 ${
                isSelected
                  ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-500/30'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              {/* Mini UI Preview Swatch */}
              <div
                className="h-12 w-full rounded-lg overflow-hidden border border-black/10 flex"
                style={{ backgroundColor: preset.swatchSurface }}
              >
                <div
                  className="w-1/4 h-full"
                  style={{ backgroundColor: preset.metaThemeColor }}
                />
                <div className="flex-1 p-1.5 flex flex-col justify-between">
                  <div
                    className="h-2 w-2/3 rounded-sm"
                    style={{ backgroundColor: preset.swatchPrimary }}
                  />
                  <div className="flex gap-1">
                    <div
                      className="h-2.5 w-1/2 rounded-sm opacity-75"
                      style={{ backgroundColor: preset.swatchSecondary }}
                    />
                    <div className="h-2.5 flex-1 rounded-sm bg-slate-300/60" />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-slate-900 truncate">
                  {td.presets[preset.id]}
                </span>
                {isSelected && (
                  <span className="w-4 h-4 rounded-full bg-blue-900 text-white flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};

