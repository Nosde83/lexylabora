import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Inbox,
  LifeBuoy,
  Megaphone,
  Minimize2,
  Newspaper,
  ShieldCheck,
  Trophy,
  UserCog,
  X,
} from 'lucide-react';
import { PWA_ENV_CONFIG } from '../utils/pwaIsolation';
import {
  WORKER_MANUAL_CHAPTERS,
  type WorkerManualTargetTab,
} from './WorkerManualPage';

export type WorkerOnboardingStep = 1 | 2 | 3 | 4;

interface WorkerOnboardingGuideProps {
  profileId: string;
  workerName: string;
  mecNumber: string;
  companyName: string;
  companyLogoUrl?: string;
  /** True while the worker is still using a temporary password issued by HR */
  mustChangePassword: boolean;
  /** True when the worker already has phone/email/address or submitted a profile update */
  profileReviewedOrUpdated: boolean;
  /** Controlled reopen trigger from sidebar button */
  forceOpenNonce: number;
  /** Navigate to a specific tab inside WorkerPortalView */
  onNavigateTab: (tab: WorkerManualTargetTab) => void;
  /** Open the dedicated Worker Manual overlay */
  onOpenManual: () => void;
}

const STORAGE_KEY_PREFIX = 'lexlabora_worker_onboarding_v1_';

function readWorkerGuideStorage(profileId: string): 'completed' | 'dismissed' | null {
  if (typeof window === 'undefined' || !profileId) return null;
  try {
    const val = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${profileId}`);
    if (val === 'completed' || val === 'dismissed') return val;
    return null;
  } catch {
    return null;
  }
}

function writeWorkerGuideStorage(profileId: string, state: 'completed' | 'dismissed'): void {
  if (typeof window === 'undefined' || !profileId) return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${profileId}`, state);
  } catch {
    // ignore private browsing quota restrictions
  }
}

export const WorkerOnboardingGuide: React.FC<WorkerOnboardingGuideProps> = ({
  profileId,
  workerName,
  mecNumber,
  companyName,
  companyLogoUrl,
  mustChangePassword,
  profileReviewedOrUpdated,
  forceOpenNonce,
  onNavigateTab,
  onOpenManual,
}) => {
  const [mode, setMode] = useState<'hidden' | 'modal' | 'docked'>('hidden');
  const [step, setStep] = useState<WorkerOnboardingStep>(1);
  const [justSecuredBanner, setJustSecuredBanner] = useState(false);

  const autoLaunchedForRef = useRef<string | null>(null);
  const lastForceNonceRef = useRef<number>(forceOpenNonce);
  const prevMustChangeRef = useRef<boolean>(mustChangePassword);

  const profileStepDone = !mustChangePassword && profileReviewedOrUpdated;

  const firstName = useMemo(() => {
    const clean = (workerName || '').trim();
    if (!clean) return 'Colaborador(a)';
    return clean.split(/\s+/)[0];
  }, [workerName]);

  // 1. Auto-launch once on first login for this worker profile
  useEffect(() => {
    if (!profileId) return;
    if (autoLaunchedForRef.current === profileId) return;

    const stored = readWorkerGuideStorage(profileId);
    autoLaunchedForRef.current = profileId;

    if (stored === 'completed' || stored === 'dismissed') {
      return;
    }

    setStep(1);
    setMode('modal');
  }, [profileId]);

  // 2. Manual reopen from sidebar "Guia Inicial" button
  useEffect(() => {
    if (forceOpenNonce === lastForceNonceRef.current) return;
    lastForceNonceRef.current = forceOpenNonce;
    setStep(1);
    setMode('modal');
  }, [forceOpenNonce]);

  // 3. Auto-celebrate when the worker updates their temporary password while guide is docked!
  useEffect(() => {
    const wasTemp = prevMustChangeRef.current;
    prevMustChangeRef.current = mustChangePassword;

    if (wasTemp && !mustChangePassword && mode === 'docked' && step === 1) {
      setJustSecuredBanner(true);
      setStep(2);
      setMode('modal');
    }
  }, [mustChangePassword, mode, step]);

  const handleDismiss = () => {
    if (profileId) writeWorkerGuideStorage(profileId, 'dismissed');
    setMode('hidden');
  };

  const handleFinish = () => {
    if (profileId) writeWorkerGuideStorage(profileId, 'completed');
    setMode('hidden');
  };

  const handleGoToProfileSettings = () => {
    onNavigateTab('definicoes');
    setMode('docked');
  };

  const handleJumpAndDock = (tab: WorkerManualTargetTab, nextStep: WorkerOnboardingStep) => {
    onNavigateTab(tab);
    setStep(nextStep);
    setMode('docked');
  };

  if (mode === 'hidden') return null;

  const stepsMeta: Array<{ num: WorkerOnboardingStep; shortLabel: string; done: boolean }> = [
    { num: 1, shortLabel: 'Perfil & Senha', done: profileStepDone },
    { num: 2, shortLabel: 'Mural & Vitrina', done: step > 2 },
    { num: 3, shortLabel: 'Docs & Mérito', done: step > 3 },
    { num: 4, shortLabel: 'Manual', done: false },
  ];

  // =========================================================================
  // DOCKED COMPANION CARD (non-blocking while the worker explores a tab)
  // =========================================================================
  if (mode === 'docked') {
    const dockedMeta =
      step === 1
        ? {
            label: 'Passo 1 de 4 · Perfil & Segurança',
            hint: mustChangePassword
              ? 'Defina a sua senha pessoal em Definições & Perfil ou reveja os seus dados.'
              : 'Reveja os seus contactos em Definições & Perfil e avance quando estiver pronto.',
            nextAction: () => {
              setStep(2);
              setMode('modal');
            },
            nextText: 'Continuar Guia',
          }
        : step === 2
        ? {
            label: 'Passo 2 de 4 · Comunicação Interna',
            hint: 'Explore o Mural e a Vitrina e volte ao guia para ver Documentos, Estrelas e Suporte.',
            nextAction: () => {
              setStep(3);
              setMode('modal');
            },
            nextText: 'Avançar (Passo 3)',
          }
        : step === 3
        ? {
            label: 'Passo 3 de 4 · Documentos & Serviços',
            hint: 'Quando terminar a consulta, avance para abrir o Manual do Trabalhador.',
            nextAction: () => {
              setStep(4);
              setMode('modal');
            },
            nextText: 'Ir ao Manual',
          }
        : {
            label: 'Passo 4 de 4 · Manual do Trabalhador',
            hint: 'Consulte o Manual completo sempre que precisar de ajuda passo a passo.',
            nextAction: () => setMode('modal'),
            nextText: 'Abrir Guia',
          };

    return (
      <div
        className="no-print fixed bottom-5 right-5 z-40 w-[330px] max-w-[calc(100vw-2rem)] bg-white border border-slate-300 rounded-xl shadow-xl p-4 space-y-3"
        role="region"
        aria-label="Acompanhamento do Guia Inicial do Trabalhador"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-emerald-800">{dockedMeta.label}</p>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{dockedMeta.hint}</p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md shrink-0"
            aria-label="Fechar guia"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Minimalist progress bar */}
        <div className="grid grid-cols-4 gap-1.5">
          {stepsMeta.map((s) => (
            <div
              key={s.num}
              className={`h-1.5 rounded-full transition-colors ${
                s.done || s.num < step
                  ? 'bg-emerald-600'
                  : s.num === step
                  ? 'bg-emerald-900'
                  : 'bg-slate-200'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => setMode('modal')}
            className="text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Expandir guia
          </button>
          <button
            type="button"
            onClick={dockedMeta.nextAction}
            className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            {dockedMeta.nextText}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // FULL GUIDED MODAL (4-STEP WORKER ONBOARDING)
  // =========================================================================
  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="worker-onboarding-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Header + Stepper */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200 bg-slate-50/70 space-y-4 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-900 p-1 flex items-center justify-center shrink-0">
                <img
                  src={companyLogoUrl || PWA_ENV_CONFIG.worker.icon192}
                  alt={companyName || 'Portal do Trabalhador'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded"
                />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-slate-900 leading-tight truncate">
                  Guia Inicial do Trabalhador
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {companyName || 'Portal do Trabalhador'} · MEC {mecNumber}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setMode('docked')}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors"
                title="Minimizar para o canto"
                aria-label="Minimizar guia"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors"
                title="Fechar guia (pode reabrir na barra lateral)"
                aria-label="Fechar guia"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 4-Step Progress Bar */}
          <ol className="grid grid-cols-4 gap-2" aria-label="Etapas de boas-vindas">
            {stepsMeta.map((item) => {
              const isCurrent = step === item.num;
              return (
                <li key={item.num}>
                  <button
                    type="button"
                    onClick={() => setStep(item.num)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors ${
                      isCurrent
                        ? 'bg-white border-emerald-800 text-slate-950'
                        : item.done
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900 hover:bg-emerald-50'
                        : 'bg-white/60 border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                          item.done
                            ? 'bg-emerald-600 text-white'
                            : isCurrent
                            ? 'bg-emerald-900 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {item.done ? <Check className="w-2.5 h-2.5" /> : item.num}
                      </span>
                      <span className="text-[11px] font-semibold truncate">{item.shortLabel}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Step Body */}
        <div className="p-6 sm:p-7 overflow-y-auto flex-1">
          {/* =============================================================== */}
          {/* PASSO 1: SAUDAÇÃO + PERSONALIZAÇÃO DO PERFIL E SENHA            */}
          {/* =============================================================== */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-medium text-emerald-800">
                  Passo 1 · Saudação &amp; Personalização do Perfil
                </p>
                <h2
                  id="worker-onboarding-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  Olá, {firstName}. Bem-vindo(a) ao seu Portal do Trabalhador!
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Este é o seu espaço digital exclusivo na <strong>{companyName}</strong>. Em
                  poucos instantes vai conhecer tudo o que tem à disposição — começando por
                  proteger a sua conta e verificar os seus dados pessoais.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                  <UserCog className="w-4 h-4 text-emerald-800 shrink-0" />
                  O que recomendamos verificar em Definições &amp; Perfil:
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                  <li>
                    1. <strong>Senha Pessoal:</strong> ao entrar com o link de redefinição ou com a
                    senha provisória do Cartão Presencial PDF, o Portal encaminha-o directamente para
                    definir a sua nova senha pessoal.
                  </li>
                  <li>
                    2. <strong>Contactos &amp; Morada:</strong> confirme o seu telefone, e-mail,
                    morada e contacto de emergência para que o RH tenha sempre os dados certos.
                  </li>
                  <li>
                    3. <strong>Terminar Sessão Rápido:</strong> sempre que desejar sair, clique no seu
                    nome no canto superior direito ou expanda o cartão do perfil na barra lateral.
                  </li>
                </ul>
              </div>

              {mustChangePassword ? (
                <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Detectámos que ainda utiliza a <strong>senha temporária</strong>. Defina a sua
                    senha pessoal agora para concluir este passo.
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    A sua conta já está protegida com senha pessoal. Pode rever o perfil ou avançar
                    directamente para o Passo 2.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Saltar por agora
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleGoToProfileSettings}
                    className={`inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      mustChangePassword
                        ? 'text-white bg-emerald-900 hover:bg-emerald-800'
                        : 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Personalizar Perfil &amp; Senha
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className={`inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      mustChangePassword
                        ? 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                        : 'text-white bg-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    Avançar
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* PASSO 2: MURAL, VITRINA & ACTIVIDADES                           */}
          {/* =============================================================== */}
          {step === 2 && (
            <div className="space-y-5">
              {justSecuredBanner && (
                <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 leading-relaxed">
                    <p className="font-bold">Parabéns! A sua senha pessoal foi definida com sucesso.</p>
                    <p className="text-emerald-800 mt-0.5">
                      Agora conheça rapidamente os espaços de comunicação da sua empresa.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-emerald-800">
                  Passo 2 · Comunicação Interna &amp; Vida da Empresa
                </p>
                <h2
                  id="worker-onboarding-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  Fique ligado ao Mural, à Vitrina e às Actividades.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Toda a comunicação importante da organização está organizada em três áreas claras
                  para que esteja sempre informado e envolvido:
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-900 text-white flex items-center justify-center">
                    <Newspaper className="w-4 h-4" />
                  </div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Mural da Empresa
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Acompanhe notícias, publicações da equipa, fotos e PDFs, reaja e participe nos
                    comentários.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleJumpAndDock('mural', 2)}
                    className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1 pt-1"
                  >
                    Ver Mural <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
                    <Megaphone className="w-4 h-4" />
                  </div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Vitrina &amp; Comunicados
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Consulte circulares oficiais, avisos prioritários da direcção e normas internas
                    em vigor.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleJumpAndDock('vitrina', 2)}
                    className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1 pt-1"
                  >
                    Ver Vitrina <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-900 text-white flex items-center justify-center">
                    <CalendarDays className="w-4 h-4" />
                  </div>
                  <h3 className="font-display text-sm font-bold text-slate-900">Actividades</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Consulte formações, reuniões e eventos de efemérides da empresa na lista de
                    Próximas Actividades e confirme presença (RSVP).
                  </p>
                  <button
                    type="button"
                    onClick={() => handleJumpAndDock('actividades', 2)}
                    className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1 pt-1"
                  >
                    Ver Agenda <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Seguir para Documentos, Estrelas &amp; Suporte
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* PASSO 3: DOCUMENTOS, SOLICITAÇÕES, ESTRELAS & SUPORTE           */}
          {/* =============================================================== */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-medium text-emerald-800">
                  Passo 3 · Documentos, Pedidos, Mérito &amp; Suporte
                </p>
                <h2
                  id="worker-onboarding-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  Tudo o que precisa no dia-a-dia, sem papelada.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  A partir do menu lateral tem acesso directo aos seus documentos, pedidos aos
                  Recursos Humanos, avaliação de mérito e canal de apoio técnico:
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                      <FileText className="w-4 h-4 text-emerald-800 shrink-0" />
                      Documentos &amp; Recebidos
                    </span>
                    <button
                      type="button"
                      onClick={() => handleJumpAndDock('documentos', 3)}
                      className="text-[11px] font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                    >
                      Abrir
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Descarregue recibos, declarações e contratos enviados pelo RH, confirme leitura
                    e carregue os seus documentos pessoais (BI, NIF, INSS, atestados).
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                      <Inbox className="w-4 h-4 text-emerald-800 shrink-0" />
                      Solicitações &amp; Sugestões
                    </span>
                    <button
                      type="button"
                      onClick={() => handleJumpAndDock('solicitacoes', 3)}
                      className="text-[11px] font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                    >
                      Abrir
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Peça declarações, férias ou esclarecimentos ao RH com estado em tempo real e
                    envie sugestões ou reclamações (inclusive em modo anónimo).
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                      <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                      Estrelas &amp; Mérito
                    </span>
                    <button
                      type="button"
                      onClick={() => handleJumpAndDock('gamificacao', 3)}
                      className="text-[11px] font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                    >
                      Abrir
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Acompanhe a sua classificação de 1,0 a 5,0 estrelas: conduta exemplar, leituras
                    pontuais e participação activa elevam o seu reconhecimento.
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                      <LifeBuoy className="w-4 h-4 text-blue-800 shrink-0" />
                      Apoio Técnico
                    </span>
                    <button
                      type="button"
                      onClick={() => handleJumpAndDock('suporte', 3)}
                      className="text-[11px] font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                    >
                      Abrir
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Precisa de ajuda técnica no Portal? Abra um ticket no menu Apoio Técnico abaixo
                    de Definições &amp; Perfil e acompanhe a resposta passo a passo.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Avançar para o Manual do Trabalhador
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* PASSO 4: MANUAL DO TRABALHADOR + ENCERRAMENTO PROFISSIONAL      */}
          {/* =============================================================== */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-medium text-emerald-800">
                  Passo 4 · Manual do Trabalhador &amp; Conclusão
                </p>
                <h2
                  id="worker-onboarding-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  Tudo pronto para aproveitar o seu Portal ao máximo.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Sempre que tiver dúvidas sobre qualquer funcionalidade, tem à disposição o{' '}
                  <strong>Manual do Trabalhador</strong> com explicações simples e o passo a passo
                  completo de cada área do Portal.
                </p>
              </div>

              {/* Dedicated Worker Manual Card + Direct Link (/worker/manual) */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-emerald-900 text-white flex items-center justify-center shrink-0">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-950">
                        Manual do Trabalhador — Índice &amp; Passo a Passo
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {WORKER_MANUAL_CHAPTERS.length} capítulos práticos · Disponível na barra
                        lateral ou em{' '}
                        <a
                          href="/worker/manual"
                          onClick={(e) => {
                            e.preventDefault();
                            onOpenManual();
                          }}
                          className="font-mono text-emerald-900 underline hover:text-emerald-700"
                        >
                          /worker/manual
                        </a>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      writeWorkerGuideStorage(profileId, 'completed');
                      setMode('hidden');
                      onOpenManual();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Abrir Manual
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pt-3 border-t border-slate-200 text-xs text-slate-600">
                  {WORKER_MANUAL_CHAPTERS.slice(0, 6).map((ch) => (
                    <div key={ch.id} className="truncate">
                      <span className="font-mono text-[11px] font-semibold text-emerald-800 mr-1.5 tabular-nums">
                        {ch.number}.
                      </span>
                      <span>{ch.title}</span>
                    </div>
                  ))}
                  <p className="sm:col-span-2 text-[11px] text-slate-500 pt-1">
                    E mais {WORKER_MANUAL_CHAPTERS.length - 6} capítulos sobre Documentos,
                    Solicitações, Sugestões, Contencioso, Apoio Técnico e Aplicação no Telemóvel.
                  </p>
                </div>
              </div>

              {/* Professional Closing Note */}
              <div className="bg-emerald-950 text-emerald-50 rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Bem-vindo(a) à Sua Experiência Digital de Trabalho</span>
                </div>
                <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
                  Obrigado por concluir este guia inicial, {firstName}. O Portal do Trabalhador foi
                  criado para tornar o seu dia-a-dia mais simples, transparente e ágil — colocando
                  documentos, comunicação, reconhecimento e atendimento a um clique de distância.
                  Sempre que precisar, o Manual, o Apoio Técnico (abaixo de Definições) e a saída
                  rápida pelo seu nome no canto superior direito estarão sempre disponíveis.
                </p>
                <p className="text-[11px] text-emerald-300/80 pt-1">
                  Desejamos-lhe excelente trabalho · Portal do Trabalhador ({companyName})
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={handleFinish}
                  className="inline-flex items-center gap-2 h-10 px-6 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Concluir Guia e Explorar Portal
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
