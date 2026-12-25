import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Cpu,
  FileEdit,
  Globe,
  Lock,
  Settings,
  SlidersHorizontal,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { CircularProgressRing } from './CircularProgressRing';
import { isAiEngineAllowed, usePlanAccess } from './PlanAccessContext';
import { EXTERNAL_AI_PROVIDERS, readLexinaConfig } from '../utils/lexinaConfig';
import type { DocumentEngineChoice } from '../utils/api';

interface GenerateEngineMenuButtonProps {
  generating: boolean;
  disabled?: boolean;
  progressPercent?: number;
  generatingLabel?: string;
  buttonLabel?: string;
  onSelectEngine: (engine: DocumentEngineChoice) => void;
  onOpenSettings?: () => void;
  size?: 'sm' | 'md';
}

export const GenerateEngineMenuButton: React.FC<GenerateEngineMenuButtonProps> = ({
  generating,
  disabled = false,
  progressPercent = 0,
  generatingLabel = 'A gerar...',
  buttonLabel = 'Gerar',
  onSelectEngine,
  onOpenSettings,
  size = 'sm',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showOtherOptions, setShowOtherOptions] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { allowedAiEngines, onOpenUpgradePlan } = usePlanAccess();
  const offlineAllowed = isAiEngineAllowed('offline', allowedAiEngines);
  const geminiAllowed = isAiEngineAllowed('gemini', allowedAiEngines);
  const externalAllowed = isAiEngineAllowed('other_external', allowedAiEngines);

  const lexinaConfig = readLexinaConfig();
  const configuredExternal =
    EXTERNAL_AI_PROVIDERS.find((p) => p.id === lexinaConfig.externalProvider) ||
    EXTERNAL_AI_PROVIDERS[0];

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setShowOtherOptions(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setShowOtherOptions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const handleChoose = (choice: DocumentEngineChoice, permitted: boolean) => {
    setMenuOpen(false);
    setShowOtherOptions(false);
    if (!permitted) {
      onOpenUpgradePlan?.();
      return;
    }
    onSelectEngine(choice);
  };

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        disabled={disabled || generating}
        onClick={() => {
          setMenuOpen((prev) => !prev);
          setShowOtherOptions(false);
        }}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className={`inline-flex items-center gap-1.5 ${
          size === 'md' ? 'px-4 py-2' : 'px-3.5 py-1.5'
        } text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-75 whitespace-nowrap transition-colors shadow-xs`}
      >
        {generating ? (
          <CircularProgressRing
            percent={progressPercent || 10}
            size={18}
            strokeWidth={2.5}
            tone="inverse"
            showPercent={false}
          />
        ) : (
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="tabular-nums">
          {generating ? `${generatingLabel} (${progressPercent}%)` : buttonLabel}
        </span>
        {!generating && (
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
          />
        )}
      </button>

      {menuOpen && !generating && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 w-72 z-50 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
        >
          {!showOtherOptions ? (
            <>
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Escolher Motor de Geração
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="p-0.5 text-slate-400 hover:text-slate-600 rounded"
                  aria-label="Fechar"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-1.5 space-y-1">
                {/* 1. Lexina Offline */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleChoose('offline', offlineAllowed)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors group ${
                    offlineAllowed
                      ? 'hover:bg-slate-50 active:bg-slate-100'
                      : 'opacity-60 hover:bg-slate-50'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-800 flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-amber-100">
                    {offlineAllowed ? (
                      <WifiOff className="w-4 h-4" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-slate-900">Lexxina Offline</p>
                      {!offlineAllowed && (
                        <span className="text-[10px] font-semibold text-amber-700">
                          Outro plano
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      {offlineAllowed
                        ? 'Geração instantânea local conforme Legislação Laboral Vigente, sem depender de internet.'
                        : 'Não incluído no seu plano actual. Clique para actualizar o plano.'}
                    </p>
                  </div>
                </button>

                {/* 2. Gemini online */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleChoose('gemini', geminiAllowed)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors group ${
                    geminiAllowed
                      ? 'hover:bg-blue-50/70 active:bg-blue-50'
                      : 'opacity-60 hover:bg-slate-50'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-800 flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-blue-100">
                    {geminiAllowed ? (
                      <Globe className="w-4 h-4" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-slate-900">Gemini online</p>
                      {!geminiAllowed && (
                        <span className="text-[10px] font-semibold text-amber-700">
                          Outro plano
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      {geminiAllowed
                        ? 'Redacção jurídica elaborada em tempo real via API Gemini na nuvem.'
                        : 'Não incluído no seu plano actual. Clique para actualizar o plano.'}
                    </p>
                  </div>
                </button>

                {/* 3. Outro */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setShowOtherOptions(true)}
                  className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-50 active:bg-slate-100 flex items-start gap-2.5 transition-colors group"
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-slate-200/80">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">Outro</p>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      Provedor de IA externo, rascunho manual estruturado ou definições de motor.
                    </p>
                  </div>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowOtherOptions(false)}
                  className="text-[11px] font-semibold text-blue-900 hover:underline"
                >
                  ← Voltar
                </button>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Outro Motor
                </span>
              </div>

              <div className="p-1.5 space-y-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleChoose('other_external', externalAllowed)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors ${
                    externalAllowed ? 'hover:bg-slate-50' : 'opacity-60 hover:bg-slate-50'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200/80 text-indigo-800 flex items-center justify-center shrink-0 mt-0.5">
                    {externalAllowed ? (
                      <Cpu className="w-4 h-4" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-slate-900">
                        IA Externa ({configuredExternal.name})
                      </p>
                      {!externalAllowed && (
                        <span className="text-[10px] font-semibold text-amber-700">
                          Outro plano
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      {externalAllowed
                        ? 'Utiliza o provedor externo configurado nas Definições da Lexxina.'
                        : 'Não incluído no seu plano actual. Clique para actualizar o plano.'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleChoose('other_manual', true)}
                  className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-50 flex items-start gap-2.5 transition-colors"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                    <FileEdit className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      Modelo Estruturado (Manual)
                    </p>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      Preenche a estrutura oficial para redacção e personalização livre no editor.
                    </p>
                  </div>
                </button>

                {onOpenSettings && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowOtherOptions(false);
                      onOpenSettings();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 text-xs font-medium text-slate-700 border-t border-slate-100 mt-1 pt-2.5"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Configurar Motores nas Definições</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
