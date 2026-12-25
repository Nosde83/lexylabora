import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MessageSquareText,
  Plug,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import { ConfirmActionModal } from './ConfirmActionModal';
import { isAiEngineAllowed, usePlanAccess } from './PlanAccessContext';
import { I18N } from '../utils/i18n';
import { compressImageToDataUrl } from '../utils/lgtData';
import {
  DEFAULT_LEXINA_AVATAR_URL,
  EXTERNAL_AI_PROVIDERS,
  runLexinaNativeResponse,
  type ExternalAiProvider,
  type GeminiTier,
  type LexinaEngineConfig,
  type LexinaEngineMode,
  type LexinaResponseStyle,
  type ProviderAvailability,
} from '../utils/lexinaConfig';

interface LexinaSettingsPanelProps {
  language: AppLanguage;
  isAdmin: boolean;
  config: LexinaEngineConfig;
  onChange: (next: LexinaEngineConfig) => void;
  lexinaAvatarUrl: string;
  savingAvatar: boolean;
  avatarSaved: boolean;
  onSaveLexinaAvatar: (dataUrl: string) => Promise<void>;
}

const DEFAULT_AVAILABILITY: ProviderAvailability = {
  gemini: false,
  openai: false,
  anthropic: false,
  deepseek: false,
  mistral: false,
  groq: false,
  xai: false,
  openrouter: false,
  perplexity: false,
  custom: false,
};

export const LexinaSettingsPanel: React.FC<LexinaSettingsPanelProps> = ({
  language,
  isAdmin,
  config,
  onChange,
  lexinaAvatarUrl,
  savingAvatar,
  avatarSaved,
  onSaveLexinaAvatar,
}) => {
  const ls = I18N[language].lexinaSettings;
  const { allowedAiEngines, allowLexinaChatbot, onOpenUpgradePlan } = usePlanAccess();
  const offlineAllowed = isAiEngineAllowed('offline', allowedAiEngines);
  const geminiAllowed = isAiEngineAllowed('gemini', allowedAiEngines);
  const externalAllowed = isAiEngineAllowed('other_external', allowedAiEngines);

  const [availability, setAvailability] = useState<ProviderAvailability>(DEFAULT_AVAILABILITY);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);

  const [chatgptAuth, setChatgptAuth] = useState<{
    loading: boolean;
    configured: boolean;
    connected: boolean;
    email: string | null;
    name: string | null;
    callbackUrl: string;
  }>({
    loading: true,
    configured: false,
    connected: false,
    email: null,
    name: null,
    callbackUrl: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback',
  });
  const [connectingChatGpt, setConnectingChatGpt] = useState(false);
  const [chatGptError, setChatGptError] = useState<string | null>(null);
  const [highlightChatGptCard, setHighlightChatGptCard] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const popupPollRef = useRef<number | null>(null);
  const chatGptCardRef = useRef<HTMLDivElement>(null);

  const clearPopupPoll = useCallback(() => {
    if (popupPollRef.current !== null) {
      window.clearInterval(popupPollRef.current);
      popupPollRef.current = null;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const [provResp, oauthResp] = await Promise.all([
        fetch('/api/ai/providers-status', { credentials: 'include' }),
        fetch('/api/auth/chatgpt/status', { credentials: 'include' }),
      ]);
      if (provResp.ok) {
        const data = (await provResp.json()) as Partial<ProviderAvailability>;
        setAvailability({
          gemini: Boolean(data.gemini),
          openai: Boolean(data.openai),
          anthropic: Boolean(data.anthropic),
          deepseek: Boolean(data.deepseek),
          mistral: Boolean(data.mistral),
          groq: Boolean(data.groq),
          xai: Boolean(data.xai),
          openrouter: Boolean(data.openrouter),
          perplexity: Boolean(data.perplexity),
          custom: Boolean(data.custom),
        });
      }
      if (oauthResp.ok) {
        const oauthData = (await oauthResp.json()) as {
          configured?: boolean;
          connected?: boolean;
          email?: string | null;
          name?: string | null;
          callbackUrl?: string;
        };
        setChatgptAuth({
          loading: false,
          configured: Boolean(oauthData.configured),
          connected: Boolean(oauthData.connected),
          email: oauthData.email || null,
          name: oauthData.name || null,
          callbackUrl:
            oauthData.callbackUrl ||
            (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback'),
        });
      } else {
        setChatgptAuth((prev) => ({ ...prev, loading: false }));
      }
    } catch {
      setChatgptAuth((prev) => ({ ...prev, loading: false }));
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: unknown; provider?: unknown; error?: unknown } | null;
      if (!data || data.provider !== 'openai_chatgpt') return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        clearPopupPoll();
        popupRef.current = null;
        setConnectingChatGpt(false);
        setChatGptError(null);
        void fetchStatus();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        clearPopupPoll();
        popupRef.current = null;
        setConnectingChatGpt(false);
        setChatGptError(
          typeof data.error === 'string' && data.error.trim()
            ? data.error
            : 'Não foi possível concluir o login com ChatGPT.'
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearPopupPoll();
    };
  }, [clearPopupPoll, fetchStatus]);

  const promptChatGptLogin = () => {
    setChatGptError(
      'Para activar a Lexxina Gemini ou outras IAs online, inicie primeiro sessão com a sua conta ChatGPT acima.'
    );
    setHighlightChatGptCard(true);
    chatGptCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => setHighlightChatGptCard(false), 2600);
  };

  const handleChatGptLogin = async () => {
    setChatGptError(null);
    setConnectingChatGpt(true);
    try {
      const resp = await fetch('/api/auth/chatgpt/url', { credentials: 'include' });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(
          data.error ||
            'Não foi possível abrir o login com ChatGPT. Verifique a configuração OAuth no servidor.'
        );
      }
      const popup = window.open(data.url, 'openai_chatgpt_oauth', 'width=600,height=700');
      if (!popup || popup.closed) {
        throw new Error(
          'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.'
        );
      }
      popupRef.current = popup;
      clearPopupPoll();
      popupPollRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          clearPopupPoll();
          popupRef.current = null;
          setConnectingChatGpt(false);
          void fetchStatus();
        }
      }, 600);
    } catch (err: unknown) {
      setConnectingChatGpt(false);
      setChatGptError(
        err instanceof Error ? err.message : 'Erro ao iniciar sessão com ChatGPT.'
      );
    }
  };

  const handleChatGptLogout = async () => {
    setChatGptError(null);
    try {
      const resp = await fetch('/api/auth/chatgpt/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!resp.ok) {
        throw new Error('Não foi possível terminar a sessão ChatGPT.');
      }
      await fetchStatus();
      if (config.mode !== 'app_native') {
        updateConfig({ mode: 'app_native' });
      }
    } catch (err: unknown) {
      setChatGptError(
        err instanceof Error ? err.message : 'Erro ao terminar a sessão ChatGPT.'
      );
    }
  };

  const updateConfig = (patch: Partial<LexinaEngineConfig>) => {
    onChange({ ...config, ...patch });
    setTestResult(null);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2200);
  };

  const handleSelectMode = (mode: LexinaEngineMode) => {
    if ((mode === 'gemini' || mode === 'external') && !chatgptAuth.connected) {
      promptChatGptLogin();
      return;
    }
    const allowed =
      mode === 'app_native'
        ? offlineAllowed
        : mode === 'gemini'
          ? geminiAllowed
          : externalAllowed;
    if (!allowed) {
      onOpenUpgradePlan?.();
      return;
    }
    updateConfig({ mode });
  };

  const handleSelectGeminiTier = (geminiTier: GeminiTier) => {
    if (!chatgptAuth.connected) {
      promptChatGptLogin();
      return;
    }
    if (!geminiAllowed) {
      onOpenUpgradePlan?.();
      return;
    }
    updateConfig({ mode: 'gemini', geminiTier });
  };

  const handleSelectProvider = (externalProvider: ExternalAiProvider) => {
    if (!chatgptAuth.connected) {
      promptChatGptLogin();
      return;
    }
    if (!externalAllowed) {
      onOpenUpgradePlan?.();
      return;
    }
    const meta =
      EXTERNAL_AI_PROVIDERS.find((p) => p.id === externalProvider) || EXTERNAL_AI_PROVIDERS[0];
    updateConfig({
      mode: 'external',
      externalProvider,
      externalModel: meta.defaultModel,
    });
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;
    setAvatarError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 256, 256);
      await onSaveLexinaAvatar(dataUrl);
    } catch (err: unknown) {
      setAvatarError(err instanceof Error ? err.message : 'Erro ao processar foto.');
    }
  };

  const handleRemoveAvatar = async () => {
    if (!isAdmin) return;
    setAvatarError(null);
    await onSaveLexinaAvatar('');
  };

  const selectedProviderMeta =
    EXTERNAL_AI_PROVIDERS.find((p) => p.id === config.externalProvider) || EXTERNAL_AI_PROVIDERS[0];

  const isPresetModel = selectedProviderMeta.models.some((m) => m.id === config.externalModel);

  const activeEngineSummary = (() => {
    if (config.mode === 'app_native') return ls.engineShortNative;
    if (config.mode === 'gemini') {
      return config.geminiTier === 'paid' ? ls.engineShortGeminiPaid : ls.engineShortGeminiFree;
    }
    return `${selectedProviderMeta.name} · ${config.externalModel}`;
  })();

  const handleTestConnection = async () => {
    const modeAllowed =
      config.mode === 'app_native'
        ? offlineAllowed
        : config.mode === 'gemini'
          ? geminiAllowed
          : externalAllowed;
    if (!modeAllowed) {
      setTestResult({
        ok: false,
        detail: 'Este motor de IA não está incluído no seu plano actual.',
      });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      if (config.mode === 'app_native') {
        const res = runLexinaNativeResponse({
          message:
            language === 'en'
              ? 'Hello'
              : language === 'fr'
                ? 'Bonjour'
                : language === 'es'
                  ? 'Hola'
                  : 'Olá',
          language,
          appContext: null,
        });
        setTestResult({
          ok: true,
          detail: res.text.replace(/\*\*/g, '').slice(0, 160),
        });
        return;
      }

      const resp = await fetch('/api/ai/lexina-chat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message:
            language === 'en'
              ? 'Reply in one short sentence confirming you are online.'
              : language === 'fr'
                ? 'Réponds en une phrase courte pour confirmer que tu es en ligne.'
                : language === 'es'
                  ? 'Responde en una frase corta confirmando que estás en línea.'
                  : 'Responda numa frase curta a confirmar que está ligada.',
          language,
          history: [],
          appContext: null,
          engineConfig: config,
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || ls.testFailed);
      }

      setTestResult({
        ok: true,
        detail: String(data.reply || ls.testSuccess).slice(0, 180),
      });
    } catch (err: unknown) {
      setTestResult({
        ok: false,
        detail: err instanceof Error ? err.message : ls.testFailed,
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Master Activation, Active Engine & Admin Photo for Lexina Button */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-full bg-white text-blue-900 font-display font-bold text-sm flex items-center justify-center shrink-0 overflow-hidden ring-2 ring-blue-900/15">
              <img
                src={lexinaAvatarUrl || DEFAULT_LEXINA_AVATAR_URL}
                alt="Lexxina"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{ls.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">{ls.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 sm:shrink-0">
            {justSaved && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                {ls.autoSavedNote}
              </span>
            )}
            <button
              type="button"
              onClick={() => void fetchStatus()}
              disabled={loadingStatus}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
              {ls.refreshStatus}
            </button>
          </div>
        </div>

        {!allowLexinaChatbot && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900">
                <p className="font-semibold">Chatbot Lexxina não incluído no plano actual</p>
                <p className="text-amber-800 mt-0.5">
                  O seu plano de subscrição actual não inclui o assistente flutuante Chatbot Lexxina.
                </p>
              </div>
            </div>
            {onOpenUpgradePlan && (
              <button
                type="button"
                onClick={onOpenUpgradePlan}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg whitespace-nowrap shrink-0"
              >
                Ver Planos
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <label
            className={`flex items-start gap-3 ${
              allowLexinaChatbot ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
            }`}
          >
            <input
              type="checkbox"
              disabled={!allowLexinaChatbot}
              checked={allowLexinaChatbot && config.enabled}
              onChange={(e) => updateConfig({ enabled: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 disabled:opacity-50"
            />
            <div>
              <span className="block text-sm font-semibold text-slate-900">{ls.enableWidget}</span>
              <span className="block text-xs text-slate-500 mt-0.5">{ls.enableWidgetDesc}</span>
            </div>
          </label>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 max-w-full sm:shrink-0">
            <MessageSquareText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
            <span className="text-slate-500">{ls.activeEngineLabel}:</span>
            <span className="font-semibold text-slate-900">{activeEngineSummary}</span>
          </div>
        </div>

        {/* Admin Photo Upload for Lexina Button */}
        <div className="pt-4 border-t border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-16 h-16 rounded-full bg-white text-blue-900 font-display font-bold text-lg flex items-center justify-center shrink-0 overflow-hidden ring-2 ring-white shadow-sm border border-slate-200">
                <img
                  src={lexinaAvatarUrl || DEFAULT_LEXINA_AVATAR_URL}
                  alt="Lexxina"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{ls.avatarSectionTitle}</p>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {ls.avatarSectionDesc}
                </p>
                {!isAdmin && (
                  <p className="text-[11px] text-slate-400 mt-1">{ls.avatarAdminOnly}</p>
                )}
                {avatarError && (
                  <p className="text-xs text-red-700 mt-1 font-medium">{avatarError}</p>
                )}
                {avatarSaved && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 mt-1">
                    <Check className="w-3.5 h-3.5" />
                    {ls.avatarSaved}
                  </span>
                )}
              </div>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap">
                  {savingAvatar ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {ls.avatarUploadBtn}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={savingAvatar}
                    className="hidden"
                    onChange={(e) => void handleAvatarUpload(e)}
                  />
                </label>

                {lexinaAvatarUrl && (
                  <button
                    type="button"
                    disabled={savingAvatar}
                    onClick={() => setConfirmRemoveAvatar(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {ls.avatarRemoveBtn}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Engine Selection — Offline Default + ChatGPT OAuth Gate for Online Engines */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <Cpu className="w-4 h-4 text-blue-900" />
          <h3 className="text-base font-semibold text-slate-900">{ls.chooseEngineTitle}</h3>
        </div>

        {/* ChatGPT OAuth Login Card */}
        <div
          ref={chatGptCardRef}
          className={`p-4 rounded-xl border transition-all ${
            highlightChatGptCard
              ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/30'
              : chatgptAuth.connected
                ? 'border-emerald-200 bg-emerald-50/50'
                : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-bold text-slate-900">Login com ChatGPT (OpenAI)</p>
                {chatgptAuth.loading ? (
                  <span className="text-[11px] text-slate-500">A verificar sessão...</span>
                ) : chatgptAuth.connected ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Sessão activa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Lock className="w-3.5 h-3.5" />
                    Necessário para IAs online
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Por padrão a Lexxina opera em modo <strong>Offline (IA Local)</strong>. Para desbloquear a{' '}
                <strong>Lexxina Gemini</strong> ou ligar a <strong>Outras IAs</strong> (ChatGPT, Claude, DeepSeek, etc.), inicie sessão com ChatGPT.
              </p>
              {chatgptAuth.connected && (chatgptAuth.name || chatgptAuth.email) && (
                <p className="text-xs font-medium text-emerald-800">
                  Conta ligada: {chatgptAuth.name ? `${chatgptAuth.name} · ` : ''}
                  {chatgptAuth.email || 'Sessão autenticada'}
                </p>
              )}
              {!chatgptAuth.loading && !chatgptAuth.configured && !chatgptAuth.connected && (
                <p className="text-[11px] text-amber-800 leading-relaxed pt-1">
                  A configuração OAuth do servidor ainda não está concluída (OPENAI_OAUTH_CLIENT_ID / OPENAI_OAUTH_CLIENT_SECRET). URL de callback:{' '}
                  <span className="font-mono break-all">
                    {typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : chatgptAuth.callbackUrl}
                  </span>
                </p>
              )}
              {chatGptError && (
                <p className="text-xs text-red-700 font-medium pt-1">{chatGptError}</p>
              )}
            </div>

            <div className="shrink-0 flex items-center gap-2">
              {chatgptAuth.connected ? (
                <button
                  type="button"
                  onClick={() => void handleChatGptLogout()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Terminar sessão
                </button>
              ) : (
                <button
                  type="button"
                  disabled={connectingChatGpt || chatgptAuth.loading}
                  onClick={() => void handleChatGptLogin()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  {connectingChatGpt ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  Fazer login com ChatGPT
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Option 1 (Default): Built-In App Lexxina Offline */}
          <button
            type="button"
            onClick={() => handleSelectMode('app_native')}
            className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
              !offlineAllowed
                ? 'border-slate-200 bg-slate-50/70 opacity-65 hover:opacity-90'
                : config.mode === 'app_native'
                  ? 'border-blue-900 bg-blue-50/40 ring-1 ring-blue-900/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-900">
                  Opção 1 · Padrão
                </span>
                {!offlineAllowed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                    <Lock className="w-3.5 h-3.5" />
                    Outro plano
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {ls.nativeStatusReady}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-900 shrink-0" />
                <p className="text-sm font-bold text-slate-900">{ls.modeNativeTitle}</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{ls.modeNativeDesc}</p>
            </div>
            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
              <span className="text-slate-500">Conforme Legislação Laboral Vigente · Tempo real</span>
              {offlineAllowed && config.mode === 'app_native' && (
                <span className="inline-flex items-center gap-1 font-semibold text-blue-900">
                  <Check className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
          </button>

          {/* Option 2: Google Gemini (Unlocked via ChatGPT OAuth) */}
          <button
            type="button"
            onClick={() => handleSelectMode('gemini')}
            className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
              !chatgptAuth.connected || !geminiAllowed
                ? 'border-slate-200 bg-slate-50/70 opacity-75 hover:opacity-95'
                : config.mode === 'gemini'
                  ? 'border-blue-900 bg-blue-50/40 ring-1 ring-blue-900/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-900">
                  Opção 2 · Online
                </span>
                {!chatgptAuth.connected ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Lock className="w-3.5 h-3.5" />
                    Login ChatGPT
                  </span>
                ) : !geminiAllowed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                    <Lock className="w-3.5 h-3.5" />
                    Outro plano
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                      availability.gemini ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {availability.gemini ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5" />
                    )}
                    {availability.gemini ? ls.serverReady : ls.serverNotConfigured}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-900 shrink-0" />
                <p className="text-sm font-bold text-slate-900">{ls.modeGeminiTitle}</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{ls.modeGeminiDesc}</p>
            </div>
            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
              <span className="text-slate-500">
                {config.geminiTier === 'paid' ? ls.tierPaidTitle : ls.tierFreeTitle}
              </span>
              {chatgptAuth.connected && geminiAllowed && config.mode === 'gemini' && (
                <span className="inline-flex items-center gap-1 font-semibold text-blue-900">
                  <Check className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
          </button>

          {/* Option 3: Other AIs (Unlocked via ChatGPT OAuth) */}
          <button
            type="button"
            onClick={() => handleSelectMode('external')}
            className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
              !chatgptAuth.connected || !externalAllowed
                ? 'border-slate-200 bg-slate-50/70 opacity-75 hover:opacity-95'
                : config.mode === 'external'
                  ? 'border-blue-900 bg-blue-50/40 ring-1 ring-blue-900/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-900">
                  Opção 3 · Conectada
                </span>
                {!chatgptAuth.connected ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Lock className="w-3.5 h-3.5" />
                    Login ChatGPT
                  </span>
                ) : !externalAllowed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                    <Lock className="w-3.5 h-3.5" />
                    Outro plano
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                      availability[config.externalProvider] ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {availability[config.externalProvider] ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5" />
                    )}
                    {availability[config.externalProvider] ? ls.serverReady : ls.serverNotConfigured}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-blue-900 shrink-0" />
                <p className="text-sm font-bold text-slate-900">{ls.modeExternalTitle}</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{ls.modeExternalDesc}</p>
            </div>
            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
              <span className="text-slate-500 truncate">{selectedProviderMeta.name}</span>
              {chatgptAuth.connected && externalAllowed && config.mode === 'external' && (
                <span className="inline-flex items-center gap-1 font-semibold text-blue-900">
                  <Check className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
          </button>
        </div>

        {/* Context-Sensitive Configuration Details for Selected Option */}
        {config.mode === 'gemini' && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <p className="text-xs font-semibold text-slate-800">{ls.tierLabel}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleSelectGeminiTier('free')}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  config.geminiTier === 'free'
                    ? 'border-blue-900 bg-white ring-1 ring-blue-900/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{ls.tierFreeTitle}</span>
                  {config.geminiTier === 'free' && <Check className="w-4 h-4 text-blue-900" />}
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{ls.tierFreeDesc}</p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectGeminiTier('paid')}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  config.geminiTier === 'paid'
                    ? 'border-blue-900 bg-white ring-1 ring-blue-900/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{ls.tierPaidTitle}</span>
                  {config.geminiTier === 'paid' && <Check className="w-4 h-4 text-blue-900" />}
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{ls.tierPaidDesc}</p>
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">{ls.geminiSecretsNote}</p>
          </div>
        )}

        {config.mode === 'app_native' && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{ls.nativeStatusReady}</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{ls.nativeFeaturesNote}</p>
          </div>
        )}

        {config.mode === 'external' && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {ls.providerLabel}
                </label>
                <select
                  value={config.externalProvider}
                  onChange={(e) => handleSelectProvider(e.target.value as ExternalAiProvider)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {EXTERNAL_AI_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {availability[p.id] ? '✓' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {ls.modelLabel}
                </label>
                <select
                  value={isPresetModel ? config.externalModel : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      updateConfig({ externalModel: e.target.value });
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {selectedProviderMeta.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  {!isPresetModel && <option value="__custom__">{config.externalModel}</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {ls.customModelLabel}
                </label>
                <input
                  type="text"
                  value={config.externalModel}
                  onChange={(e) => updateConfig({ externalModel: e.target.value })}
                  placeholder={ls.customModelPlaceholder}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>

            {config.externalProvider === 'custom' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {ls.customBaseUrlLabel}
                </label>
                <input
                  type="url"
                  value={config.externalBaseUrl}
                  onChange={(e) => updateConfig({ externalBaseUrl: e.target.value })}
                  placeholder={ls.customBaseUrlPlaceholder}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-xs">
              <p className="text-slate-600 leading-relaxed">
                {ls.externalSecretsNote.replace('{envVar}', selectedProviderMeta.envVar)}
              </p>
              <span
                className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                  availability[config.externalProvider] ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {availability[config.externalProvider] ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5" />
                )}
                {availability[config.externalProvider] ? ls.serverReady : ls.serverNotConfigured}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 3. Privacy, Data Access & Response Style */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
          <Sliders className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">{ls.behaviorTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{ls.behaviorSubtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
            <input
              type="checkbox"
              checked={config.allowAppDataAccess}
              onChange={(e) => updateConfig({ allowAppDataAccess: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-900"
            />
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Database className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                {ls.allowAppData}
              </span>
              <span className="block text-xs text-slate-500 mt-1 leading-relaxed">
                {ls.allowAppDataDesc}
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
            <input
              type="checkbox"
              checked={config.allowWebSearch}
              onChange={(e) => updateConfig({ allowWebSearch: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-900"
            />
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Globe className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                {ls.allowWebSearch}
              </span>
              <span className="block text-xs text-slate-500 mt-1 leading-relaxed">
                {ls.allowWebSearchDesc}
              </span>
            </div>
          </label>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-slate-700">{ls.responseStyleLabel}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { id: 'human', title: ls.styleHuman, desc: ls.styleHumanDesc },
                { id: 'legal', title: ls.styleLegal, desc: ls.styleLegalDesc },
                { id: 'executive', title: ls.styleExecutive, desc: ls.styleExecutiveDesc },
              ] as { id: LexinaResponseStyle; title: string; desc: string }[]
            ).map((opt) => {
              const active = config.responseStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateConfig({ responseStyle: opt.id })}
                  className={`text-left p-3.5 rounded-xl border transition-colors ${
                    active
                      ? 'border-blue-900 bg-blue-50/40 ring-1 ring-blue-900/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{opt.title}</span>
                    {active && <Check className="w-3.5 h-3.5 text-blue-900 shrink-0" />}
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Connection Test Bar */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {testing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <MessageSquareText className="w-4 h-4" />
            )}
            {testing ? ls.testing : ls.testConnection}
          </button>

          {testResult && (
            <div
              className={`flex-1 px-3.5 py-2 rounded-lg border text-xs leading-relaxed ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <p className="font-semibold">
                {testResult.ok ? ls.testSuccess : ls.testFailed}
              </p>
              <p className="mt-0.5 opacity-90">{testResult.detail}</p>
            </div>
          )}
        </div>
      </section>

      <ConfirmActionModal
        open={confirmRemoveAvatar}
        onClose={() => {
          if (!savingAvatar && !removingAvatar) setConfirmRemoveAvatar(false);
        }}
        title="Confirmar Remoção de Avatar"
        message="Tem a certeza que pretende remover a fotografia personalizada da assistente Lexxina?"
        detail="Será restaurada a imagem padrão oficial da assistente."
        busy={savingAvatar || removingAvatar}
        onConfirm={async () => {
          setRemovingAvatar(true);
          try {
            await handleRemoveAvatar();
            setConfirmRemoveAvatar(false);
          } finally {
            setRemovingAvatar(false);
          }
        }}
      />
    </div>
  );
};
