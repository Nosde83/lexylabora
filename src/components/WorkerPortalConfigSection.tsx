import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CalendarRange,
  Check,
  Globe,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { WorkerLexinaTopicId, WorkerPortalConfig } from '../types';
import { WORKER_LEXINA_TOPIC_LABELS } from '../types';
import {
  buildDefaultWorkerPortalConfig,
  DEFAULT_WORKER_LEXINA_TOPICS,
  saveWorkerPortalConfig,
} from '../utils/workerPortalService';
import { DEFAULT_LEXINA_AVATAR_URL } from '../utils/lexinaConfig';
import {
  getSeasonalThemeForDate,
  resolveEffectiveTheme,
  THEME_PRESETS,
  type ThemeConfig,
} from '../utils/theme';

export interface WorkerPortalConfigSectionProps {
  ownerId: string;
  vitrinaKey: string;
  companyName: string;
  companyTheme: ThemeConfig;
  onChangeCompanyTheme?: (next: ThemeConfig) => void;
  portalConfig: WorkerPortalConfig;
  companyLexinaAvatarUrl?: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const ALL_TOPIC_IDS: WorkerLexinaTopicId[] = [
  'portal_ajuda',
  'direitos_lgt',
  'ferias_faltas',
  'recibos_declaracoes',
  'actividades_mural',
  'gamificacao_merito',
  'politicas_internas',
];

async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Seleccione uma imagem válida (PNG, JPG ou WEBP).');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível processar a imagem.'));
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/webp', 0.85));
      };
      img.onerror = () => reject(new Error('Falha ao ler a imagem seleccionada.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Erro ao abrir o ficheiro.'));
    reader.readAsDataURL(file);
  });
}

export const WorkerPortalConfigSection: React.FC<WorkerPortalConfigSectionProps> = ({
  ownerId,
  vitrinaKey,
  companyName,
  companyTheme,
  onChangeCompanyTheme,
  portalConfig,
  companyLexinaAvatarUrl,
  onNotice,
  onError,
}) => {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<WorkerPortalConfig>(portalConfig);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(portalConfig);
  }, [portalConfig]);

  const activeSeason = getSeasonalThemeForDate();
  const effectiveTheme = resolveEffectiveTheme({
    mode: draft.themeMode,
    accent: draft.themeAccent,
    seasonalAuto: draft.themeSeasonalAuto,
  });

  const toggleTopic = (topicId: WorkerLexinaTopicId) => {
    setDraft((prev) => {
      const has = prev.lexinaAllowedTopics.includes(topicId);
      if (has && prev.lexinaAllowedTopics.length <= 1) {
        onError('Mantenha pelo menos 1 tópico autorizado activo para a Lexxina.');
        return prev;
      }
      return {
        ...prev,
        lexinaAllowedTopics: has
          ? prev.lexinaAllowedTopics.filter((t) => t !== topicId)
          : [...prev.lexinaAllowedTopics, topicId],
      };
    });
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressAvatarFile(file);
      setDraft((prev) => ({ ...prev, lexinaAvatarUrl: dataUrl }));
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Erro ao carregar avatar.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveWorkerPortalConfig({
        ...draft,
        ownerId,
        vitrinaKey,
        themeMode: draft.themeMode,
        themeAccent: draft.themeAccent,
        themeSeasonalAuto: draft.themeSeasonalAuto,
        lexinaEnabled: draft.lexinaEnabled,
        lexinaEngineMode: draft.lexinaEngineMode,
        lexinaResponseStyle: draft.lexinaResponseStyle,
        lexinaAllowWebSearch: draft.lexinaAllowWebSearch,
        lexinaAllowWorkerContext: draft.lexinaAllowWorkerContext,
        lexinaWelcomeMessage: draft.lexinaWelcomeMessage,
        lexinaCustomInstructions: draft.lexinaCustomInstructions,
        lexinaAllowedTopics: draft.lexinaAllowedTopics,
        lexinaBlockedTopics: draft.lexinaBlockedTopics,
        lexinaAvatarUrl: draft.lexinaAvatarUrl,
      });

      if (onChangeCompanyTheme) {
        onChangeCompanyTheme({
          mode: draft.themeMode,
          accent: draft.themeAccent,
          seasonalAuto: draft.themeSeasonalAuto,
        });
      }
      onNotice(
        'Configurações do Portal do Trabalhador (Paleta & Chatbot Lexxina) guardadas e aplicadas em tempo real.'
      );
    } catch (err: unknown) {
      onError(
        err instanceof Error ? err.message : 'Não foi possível guardar as configurações do portal.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSyncFromCurrentAppTheme = () => {
    setDraft((prev) => ({
      ...prev,
      themeMode: companyTheme.mode,
      themeAccent: companyTheme.accent,
      themeSeasonalAuto: Boolean(companyTheme.seasonalAuto),
    }));
  };

  const handleResetDefaults = () => {
    const base = buildDefaultWorkerPortalConfig(ownerId, vitrinaKey);
    setDraft((prev) => ({
      ...base,
      companyName: prev.companyName || portalConfig.companyName || '',
      companyNif: prev.companyNif || portalConfig.companyNif || '',
      companyAddress: prev.companyAddress || portalConfig.companyAddress || '',
      companyCity: prev.companyCity || portalConfig.companyCity || '',
      companyPhone: prev.companyPhone || portalConfig.companyPhone || '',
      companyEmail: prev.companyEmail || portalConfig.companyEmail || '',
      companyWebsite: prev.companyWebsite || portalConfig.companyWebsite || '',
      companyLegalRepresentative:
        prev.companyLegalRepresentative || portalConfig.companyLegalRepresentative || '',
      companyLegalRepresentativeRole:
        prev.companyLegalRepresentativeRole || portalConfig.companyLegalRepresentativeRole || '',
      companyLogoUrl: prev.companyLogoUrl || portalConfig.companyLogoUrl || '',
      companySignatureUrl: prev.companySignatureUrl || portalConfig.companySignatureUrl || '',
      companyStampUrl: prev.companyStampUrl || portalConfig.companyStampUrl || '',
      companyStampText: prev.companyStampText || portalConfig.companyStampText || '',
      themeMode: companyTheme.mode,
      themeAccent: companyTheme.accent,
      themeSeasonalAuto: Boolean(companyTheme.seasonalAuto),
      lexinaAvatarUrl: companyLexinaAvatarUrl || '',
    }));
  };

  const previewAvatar = draft.lexinaAvatarUrl || companyLexinaAvatarUrl || DEFAULT_LEXINA_AVATAR_URL;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Section 1: Worker Portal Palette & Seasonal Auto-Theme */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Palette className="w-4 h-4 text-blue-600" />
              Paleta de Cores & Tema Sazonal do Portal do Trabalhador
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              O ambiente do trabalhador (<strong>/worker</strong>) adopta automaticamente a paleta institucional seleccionada pela <strong>{companyName}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSyncFromCurrentAppTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 text-slate-700 bg-white hover:bg-slate-100"
          >
            Sincronizar com Tema Actual da App
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-blue-200 bg-blue-50/60">
            <div className="flex items-start gap-3">
              <CalendarRange className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Alteração Automática conforme a Época do Ano (Tema Sazonal)
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Quando activo, a app e o Portal do Trabalhador ajustam automaticamente a paleta para a época vigente:{' '}
                  <strong>{activeSeason.label}</strong> ({activeSeason.periodLabel}).
                </p>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={draft.themeSeasonalAuto}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, themeSeasonalAuto: e.target.checked }))
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 rounded-full peer peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
            </label>
          </div>

          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 ${
              draft.themeSeasonalAuto ? 'opacity-60' : ''
            }`}
          >
            {THEME_PRESETS.map((preset) => {
              const presetCopy: Record<
                typeof preset.id,
                { name: string; description: string }
              > = {
                light: { name: 'Azul Executivo', description: 'Modo claro institucional' },
                dark: { name: 'Azul Nocturno', description: 'Modo escuro de alto contraste' },
                red: { name: 'Carmim Institucional', description: 'Paleta bordô corporativa' },
                amber: { name: 'Âmbar Dourado', description: 'Paleta dourada luminosa' },
                emerald: { name: 'Esmeralda', description: 'Paleta verde serena' },
                violet: { name: 'Violeta', description: 'Paleta púrpura moderna' },
              };
              const copy = presetCopy[preset.id];
              const selected =
                !draft.themeSeasonalAuto &&
                draft.themeMode === preset.mode &&
                draft.themeAccent === preset.accent;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      themeSeasonalAuto: false,
                      themeMode: preset.mode,
                      themeAccent: preset.accent,
                    }))
                  }
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-all ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/30'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex items-center -space-x-1 shrink-0">
                      <span
                        className="w-5 h-5 rounded-full border border-white shadow-xs"
                        style={{ backgroundColor: preset.swatchPrimary }}
                      />
                      <span
                        className="w-5 h-5 rounded-full border border-white shadow-xs"
                        style={{ backgroundColor: preset.swatchSecondary }}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{copy.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{copy.description}</p>
                    </div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500">
            Paleta efectiva neste momento no Portal do Trabalhador:{' '}
            <strong className="text-slate-700">
              {effectiveTheme.mode === 'dark' ? 'Modo Escuro' : 'Modo Claro'} · Destaque{' '}
              {effectiveTheme.accent.toUpperCase()}
              {draft.themeSeasonalAuto ? ` (Sazonal: ${activeSeason.label})` : ''}
            </strong>
          </p>
        </div>
      </div>

      {/* Section 2: Worker Portal Lexina Chatbot Full Governance */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Bot className="w-4 h-4 text-blue-600" />
              Controlo da Empresa sobre o Chatbot Lexxina (Ambiente do Trabalhador)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Domínio total sobre activação, motor de inteligência, estilo, tópicos autorizados, assuntos bloqueados e directrizes internas da Lexxina no portal <strong>/worker</strong>.
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white cursor-pointer">
            <span className="text-xs font-bold text-slate-800">
              {draft.lexinaEnabled ? 'Lexxina Activa no Portal' : 'Lexxina Desactivada'}
            </span>
            <input
              type="checkbox"
              checked={draft.lexinaEnabled}
              onChange={(e) => setDraft((prev) => ({ ...prev, lexinaEnabled: e.target.checked }))}
              className="w-4 h-4 accent-blue-600"
            />
          </label>
        </div>

        <div className={`p-5 space-y-5 ${!draft.lexinaEnabled ? 'opacity-60' : ''}`}>
          {/* Engine & Style */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Motor de Inteligência da Lexxina do Trabalhador
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, lexinaEngineMode: 'app_native' }))}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    draft.lexinaEngineMode === 'app_native'
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Motor Nativo (Offline · Padrão)
                    </span>
                    {draft.lexinaEngineMode === 'app_native' && (
                      <Check className="w-4 h-4 text-blue-600" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Respostas determinísticas locais sem chamadas externas à IA.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, lexinaEngineMode: 'gemini' }))}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    draft.lexinaEngineMode === 'gemini'
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" /> Gemini Online (Grátis)
                    </span>
                    {draft.lexinaEngineMode === 'gemini' && (
                      <Check className="w-4 h-4 text-blue-600" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Raciocínio lógico profundo, distinção de conceitos e interpretação natural.
                  </p>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Estilo de Comunicação da Lexxina
              </label>
              <select
                value={draft.lexinaResponseStyle}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    lexinaResponseStyle: e.target.value as 'human' | 'legal' | 'executive',
                  }))
                }
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
              >
                <option value="human">Humano e Acolhedor (Recomendado para colaboradores)</option>
                <option value="legal">Jurídico-Laboral Rigoroso (Baseado na LGT 12/23)</option>
                <option value="executive">Executivo e Directo (Respostas curtas por tópicos)</option>
              </select>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                  <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-slate-500" /> Consulta Web Legal
                  </span>
                  <input
                    type="checkbox"
                    checked={draft.lexinaAllowWebSearch}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, lexinaAllowWebSearch: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                  <span className="text-xs font-medium text-slate-700">
                    Ler Contexto Próprio do Trabalhador
                  </span>
                  <input
                    type="checkbox"
                    checked={draft.lexinaAllowWorkerContext}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        lexinaAllowWorkerContext: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Allowed Topics Checklist */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Tópicos Autorizados pela Empresa (o que a Lexxina pode responder)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ALL_TOPIC_IDS.map((topicId) => {
                const active = draft.lexinaAllowedTopics.includes(topicId);
                return (
                  <label
                    key={topicId}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      active
                        ? 'border-blue-300 bg-blue-50/50 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleTopic(topicId)}
                      className="w-4 h-4 accent-blue-600 shrink-0"
                    />
                    <span className="text-xs font-semibold">
                      {WORKER_LEXINA_TOPIC_LABELS[topicId]}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Blocked Topics */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
              Assuntos Restritos / Bloqueados pela Empresa (separados por vírgula)
            </label>
            <input
              type="text"
              value={draft.lexinaBlockedTopics}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, lexinaBlockedTopics: e.target.value }))
              }
              maxLength={1000}
              placeholder="Ex.: aumento salarial, prémios de direcção, processos de colegas, negociação sindical"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Sempre que um trabalhador perguntar sobre qualquer destes temas, a Lexxina recusa automaticamente com cortesia e encaminha para os Recursos Humanos.
            </p>
          </div>

          {/* Welcome Message & Internal Policies */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mensagem de Boas-Vindas da Lexxina
              </label>
              <textarea
                value={draft.lexinaWelcomeMessage}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, lexinaWelcomeMessage: e.target.value }))
                }
                rows={4}
                maxLength={600}
                placeholder="Ex.: Olá! Sou a Lexxina da nossa empresa..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Regras Internas, Benefícios e Instruções Personalizadas da Empresa
              </label>
              <textarea
                value={draft.lexinaCustomInstructions}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, lexinaCustomInstructions: e.target.value }))
                }
                rows={4}
                maxLength={4000}
                placeholder="Ex.: Horário normal 08h00-17h00; pedidos de férias devem ser feitos com 30 dias de antecedência; seguro de saúde cobre cônjuge e filhos; contacto de urgência RH: rh@empresa.co.ao..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                A Lexxina cumpre prioritariamente estas normas internas ao responder aos seus trabalhadores.
              </p>
            </div>
          </div>

          {/* Avatar Customization */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-3">
              <img
                src={previewAvatar}
                alt="Avatar Lexxina"
                className="w-12 h-12 rounded-full object-cover border-2 border-blue-500 bg-white"
              />
              <div>
                <p className="text-xs font-bold text-slate-800">Imagem / Avatar da Lexxina no Portal</p>
                <p className="text-[11px] text-slate-500">
                  Personalize o rosto do assistente exibido aos colaboradores.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
              >
                <Upload className="w-3.5 h-3.5" /> Alterar Foto
              </button>
              {draft.lexinaAvatarUrl && (
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, lexinaAvatarUrl: '' }))}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  Usar Padrão
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer Save Bar */}
        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 text-slate-700 bg-white hover:bg-slate-100"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Repor Predefinições
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Guardar Configurações do Portal & Lexxina
          </button>
        </div>
      </div>
    </form>
  );
};

export { DEFAULT_WORKER_LEXINA_TOPICS };
