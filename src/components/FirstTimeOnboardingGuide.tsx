import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Minimize2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { LEXLABORA_LOGO_URL } from '../utils/notificationEngine';
import { LEXLABORA_MANUAL_CHAPTERS } from './LexLaboraManualPage';

export type OnboardingStepNumber = 1 | 2 | 3 | 4;

interface FirstTimeOnboardingGuideProps {
  workspaceOwnerId: string;
  userName: string;
  companyName: string;
  companyReady: boolean;
  employeesCount: number;
  activePortalsCount: number;
  /** Controlled open/reopen trigger from sidebar or first-time auto-launch */
  forceOpenNonce: number;
  /** True while workspace initial data is still loading */
  dataLoading: boolean;
  isAdmin: boolean;
  onGoToCompanySettings: () => void;
  onGoToEmployees: () => void;
  onGoToWorkerPortalAccesses: () => void;
  onOpenManual: () => void;
}

const STORAGE_KEY_PREFIX = 'lexlabora_onboarding_guide_v1_';

function readGuideStorage(workspaceOwnerId: string): 'completed' | 'dismissed' | null {
  if (typeof window === 'undefined' || !workspaceOwnerId) return null;
  try {
    const val = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${workspaceOwnerId}`);
    if (val === 'completed' || val === 'dismissed') return val;
    return null;
  } catch {
    return null;
  }
}

function writeGuideStorage(workspaceOwnerId: string, state: 'completed' | 'dismissed'): void {
  if (typeof window === 'undefined' || !workspaceOwnerId) return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${workspaceOwnerId}`, state);
  } catch {
    // ignore private browsing quota errors
  }
}

export const FirstTimeOnboardingGuide: React.FC<FirstTimeOnboardingGuideProps> = ({
  workspaceOwnerId,
  userName,
  companyName,
  companyReady,
  employeesCount,
  activePortalsCount,
  forceOpenNonce,
  dataLoading,
  isAdmin,
  onGoToCompanySettings,
  onGoToEmployees,
  onGoToWorkerPortalAccesses,
  onOpenManual,
}) => {
  const employeeReady = employeesCount >= 1;
  const portalAccessReady = activePortalsCount >= 1;
  const allSetupDone = companyReady && employeeReady && portalAccessReady;

  const [mode, setMode] = useState<'hidden' | 'modal' | 'docked'>('hidden');
  const [step, setStep] = useState<OnboardingStepNumber>(1);
  const autoCheckedRef = useRef<string | null>(null);
  const prevFlagsRef = useRef<{ company: boolean; emp: boolean; portal: boolean } | null>(null);
  const prevForceNonceRef = useRef<number>(forceOpenNonce);

  const firstName = useMemo(() => {
    const clean = (userName || '').trim();
    if (!clean) return 'Gestor(a)';
    return clean.split(/\s+/)[0];
  }, [userName]);

  const recommendedStep = useMemo<OnboardingStepNumber>(() => {
    if (!companyReady) return 1;
    if (!employeeReady) return 2;
    if (!portalAccessReady) return 3;
    return 4;
  }, [companyReady, employeeReady, portalAccessReady]);

  // First-time auto-launch once initial workspace data settles
  useEffect(() => {
    if (dataLoading || !workspaceOwnerId || !isAdmin) return;
    if (autoCheckedRef.current === workspaceOwnerId) return;
    autoCheckedRef.current = workspaceOwnerId;
    prevFlagsRef.current = {
      company: companyReady,
      emp: employeeReady,
      portal: portalAccessReady,
    };

    const stored = readGuideStorage(workspaceOwnerId);
    if (stored === 'completed' || stored === 'dismissed') return;
    // Existing mature workspaces already configured do not auto-popup
    if (allSetupDone) {
      writeGuideStorage(workspaceOwnerId, 'completed');
      return;
    }

    setStep(recommendedStep);
    setMode('modal');
  }, [
    dataLoading,
    workspaceOwnerId,
    isAdmin,
    companyReady,
    employeeReady,
    portalAccessReady,
    allSetupDone,
    recommendedStep,
  ]);

  // Live celebratory progression when user completes a milestone while guide is active/docked
  useEffect(() => {
    if (dataLoading || !workspaceOwnerId || !prevFlagsRef.current) return;
    const prev = prevFlagsRef.current;
    prevFlagsRef.current = {
      company: companyReady,
      emp: employeeReady,
      portal: portalAccessReady,
    };

    if (mode === 'hidden') return;

    if (!prev.company && companyReady && step === 1) {
      setStep(employeeReady ? (portalAccessReady ? 4 : 3) : 2);
      setMode('modal');
      return;
    }
    if (!prev.emp && employeeReady && step <= 2) {
      setStep(portalAccessReady ? 4 : 3);
      setMode('modal');
      return;
    }
    if (!prev.portal && portalAccessReady && step <= 3) {
      setStep(4);
      setMode('modal');
    }
  }, [companyReady, employeeReady, portalAccessReady, dataLoading, workspaceOwnerId, mode, step]);

  // Manual reopen trigger from sidebar ("Guia Inicial")
  useEffect(() => {
    if (forceOpenNonce > prevForceNonceRef.current) {
      prevForceNonceRef.current = forceOpenNonce;
      setStep(recommendedStep);
      setMode('modal');
    }
  }, [forceOpenNonce, recommendedStep]);

  if (mode === 'hidden') return null;

  const stepsMeta: Array<{
    num: OnboardingStepNumber;
    shortTitle: string;
    done: boolean;
  }> = [
    { num: 1, shortTitle: 'Dados da Empresa', done: companyReady },
    { num: 2, shortTitle: 'Trabalhadores', done: employeeReady },
    { num: 3, shortTitle: 'Acessos ao Portal', done: portalAccessReady },
    { num: 4, shortTitle: 'Manual & Conclusão', done: allSetupDone },
  ];

  const handleDismiss = () => {
    writeGuideStorage(workspaceOwnerId, allSetupDone ? 'completed' : 'dismissed');
    setMode('hidden');
  };

  const handleFinish = () => {
    writeGuideStorage(workspaceOwnerId, 'completed');
    setMode('hidden');
  };

  const handleActionStep1 = () => {
    onGoToCompanySettings();
    setMode('docked');
  };

  const handleActionStep2 = () => {
    onGoToEmployees();
    setMode('docked');
  };

  const handleActionStep3 = () => {
    onGoToWorkerPortalAccesses();
    setMode('docked');
  };

  // Compact Non-Blocking Docked Companion while user completes a step in the workspace
  if (mode === 'docked') {
    const activeLabel =
      step === 1
        ? 'Passo 1 de 4 · Carregue e guarde os dados da empresa'
        : step === 2
          ? 'Passo 2 de 4 · Cadastre pelo menos um trabalhador'
          : step === 3
            ? 'Passo 3 de 4 · Gere os acessos no separador Dados & Acessos'
            : 'Passo 4 de 4 · Consulte o Manual Lexylabora e conclua o guia';

    return (
      <div
        role="region"
        aria-label="Guia Inicial Lexylabora minimizado"
        className="no-print fixed bottom-4 right-4 z-40 max-w-sm w-[calc(100vw-2rem)] bg-slate-900 text-white border border-slate-700 rounded-xl shadow-xl p-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-blue-300">Guia de Configuração Inicial</p>
            <p className="text-xs font-semibold text-white mt-0.5 leading-snug">{activeLabel}</p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fechar guia"
            className="p-1 text-slate-400 hover:text-white rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {stepsMeta.map((s) => (
              <span
                key={s.num}
                className={`h-1.5 w-7 rounded-full transition-colors ${
                  s.done
                    ? 'bg-emerald-400'
                    : s.num === step
                      ? 'bg-blue-400'
                      : 'bg-slate-700'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMode('modal')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Expandir Guia
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-guide-title"
      className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
        {/* Header + Horizontal Stepper */}
        <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg overflow-hidden bg-slate-900 p-1 flex items-center justify-center shrink-0">
                <img
                  src={LEXLABORA_LOGO_URL}
                  alt="Lexylabora"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Guia de Arranque Profissional · Passo {step} de 4
                </p>
                <p className="font-display text-sm font-bold text-slate-900 truncate">
                  Lexylabora — Gestão Laboral &amp; Recursos Humanos
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setMode('docked')}
                title="Minimizar para o canto inferior"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                title="Fechar guia"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive 4-Step Progress Bar */}
          <div className="mt-5 grid grid-cols-4 gap-2">
            {stepsMeta.map((item) => {
              const isCurrent = item.num === step;
              return (
                <button
                  key={item.num}
                  type="button"
                  onClick={() => setStep(item.num)}
                  className={`text-left p-2.5 rounded-lg border transition-colors ${
                    isCurrent
                      ? 'bg-white border-blue-900 text-slate-950'
                      : item.done
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900 hover:bg-emerald-50'
                        : 'bg-white/60 border-slate-200 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[11px] font-bold tabular-nums">
                      0{item.num}
                    </span>
                    {item.done && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  </div>
                  <p className="text-[11px] font-semibold mt-1 truncate">{item.shortTitle}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step Body */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* =============================================================== */}
          {/* PASSO 1: SAUDAÇÃO & DADOS DA EMPRESA                            */}
          {/* =============================================================== */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-medium text-blue-900">
                  Passo 1 · Identidade Institucional
                </p>
                <h2
                  id="onboarding-guide-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  Bem-vindo(a) ao Lexylabora, {firstName}.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  É uma satisfação recebê-lo(a). Para que cada documento oficial, advertência,
                  processo disciplinar e o Portal do Trabalhador reflictam a identidade rigorosa da
                  sua organização, vamos começar por carregar os <strong>dados da sua empresa</strong>.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-900 shrink-0" />
                  O que irá configurar em menos de 2 minutos:
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                  <li>1. Denominação social, NIF, data de constituição da empresa, morada sede e contactos oficiais de RH.</li>
                  <li>2. Logótipo da empresa, carimbo institucional, hierarquia de equipa (Nível 1 / Nível 2) e cópias de segurança automáticas de 6 em 6 horas.</li>
                  <li>3. Assim que clicar em «Guardar Alterações», o guia avança automaticamente para o passo seguinte.</li>
                </ul>
              </div>

              {companyReady && (
                <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Os dados de <strong>{companyName}</strong> já se encontram guardados. Pode avançar para o Passo 2.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
                >
                  Saltar guia por agora
                </button>
                <div className="flex items-center gap-2.5">
                  {companyReady ? (
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Avançar para Passo 2
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleActionStep1}
                      className="inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Carregar Dados da Empresa
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* PASSO 2: PARABÉNS + CADASTRAR PELO MENOS UM TRABALHADOR         */}
          {/* =============================================================== */}
          {step === 2 && (
            <div className="space-y-5">
              {companyReady && (
                <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 leading-relaxed">
                    <p className="font-bold">Parabéns pelo sucesso do primeiro passo!</p>
                    <p className="text-emerald-800 mt-0.5">
                      Os dados institucionais de <strong>{companyName}</strong> estão activos e prontos
                      a figurar em toda a documentação oficial da plataforma.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-blue-900">
                  Passo 2 · Base de Efectivo Laboral
                </p>
                <h2
                  id="onboarding-guide-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  Agora, cadastre pelo menos um trabalhador.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  O registo de trabalhadores é o núcleo operacional do Lexylabora. A partir da ficha
                  de cada colaborador poderá emitir documentos de RH, gerir o Portal do Trabalhador,
                  controlar prazos e calcular fechos de contas com total rigor legal.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-900 shrink-0" />
                  Como fazer rapidamente:
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                  <li>1. Clique no botão abaixo para abrir o módulo Trabalhadores.</li>
                  <li>2. Seleccione «Novo Trabalhador» (ou «Importar Excel/CSV» para vários colaboradores em simultâneo).</li>
                  <li>3. Preencha nome, número mecanográfico (MEC), cargo, departamento e guarde — voltaremos de imediato ao Passo 3.</li>
                </ul>
              </div>

              {employeeReady && (
                <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Já possui <strong className="font-mono tabular-nums">{employeesCount}</strong>{' '}
                    trabalhador(es) cadastrado(s). Pode prosseguir para a geração de acessos.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Anterior
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleActionStep2}
                    className={`inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      employeeReady
                        ? 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                        : 'text-white bg-blue-900 hover:bg-blue-800'
                    }`}
                  >
                    {employeeReady ? 'Ver Trabalhadores' : 'Cadastrar Primeiro Trabalhador'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {employeeReady && (
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Seguir para Passo 3
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* PASSO 3: GERAR ACESSOS PARA OS TRABALHADORES CADASTRADOS        */}
          {/* =============================================================== */}
          {step === 3 && (
            <div className="space-y-5">
              {employeeReady && (
                <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 leading-relaxed">
                    <p className="font-bold">
                      Excelente progresso! {employeesCount} trabalhador(es) já cadastrado(s).
                    </p>
                    <p className="text-emerald-800 mt-0.5">
                      O próximo passo liga a sua equipa directamente à plataforma através do Portal do Trabalhador.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-blue-900">
                  Passo 3 · Activação Digital da Equipa
                </p>
                <h2
                  id="onboarding-guide-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  Gere os acessos para os trabalhadores cadastrados.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Ao gerar as credenciais de acesso (MEC e senha provisória), cada colaborador passa
                  a poder consultar documentos oficiais, comunicados da Vitrina, mural, actividades,
                  estrelas de mérito e abrir pedidos de RH ou suporte técnico no Portal <strong>/worker</strong>.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-900 shrink-0" />
                  No separador Dados &amp; Acessos poderá:
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                  <li>1. Gerar ou redefinir o acesso de um colaborador com encaminhamento directo para redefinição de senha (?reset=1).</li>
                  <li>2. Imprimir o Cartão Presencial em PDF contendo a senha provisória activa e instruções de primeiro acesso.</li>
                  <li>3. Assim que o primeiro acesso for gerado, o guia conduzirá ao passo final com o Manual completo.</li>
                </ul>
              </div>

              {portalAccessReady && (
                <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Já activou <strong className="font-mono tabular-nums">{activePortalsCount}</strong>{' '}
                    acesso(s) ao Portal do Trabalhador. Tudo pronto para o passo final.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Anterior
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleActionStep3}
                    className={`inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      portalAccessReady
                        ? 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                        : 'text-white bg-blue-900 hover:bg-blue-800'
                    }`}
                  >
                    {portalAccessReady ? 'Gerir Acessos' : 'Gerar Acessos dos Trabalhadores'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {portalAccessReady ? 'Avançar para Passo 4' : 'Ver Manual Lexylabora'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* PASSO 4: MANUAL LEXYLABORA + MENSAGEM PROFISSIONAL DE FECHO      */}
          {/* =============================================================== */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-medium text-emerald-700">
                  Passo 4 · Referência Completa &amp; Conclusão
                </p>
                <h2
                  id="onboarding-guide-title"
                  className="font-display text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance]"
                >
                  A sua organização está pronta para operar no Lexylabora.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Para dominar cada recurso da plataforma ao seu ritmo, preparámos a página oficial{' '}
                  <strong>Manual Lexylabora</strong> com o índice completo de tudo o que a aplicação
                  faz e o procedimento passo a passo de cada funcionalidade.
                </p>
              </div>

              {/* Manual Lexylabora Dedicated Card + Direct Link */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-950">
                        Manual Lexylabora — Índice &amp; Passo a Passo
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {LEXLABORA_MANUAL_CHAPTERS.length} capítulos práticos · Acesso permanente na barra lateral ou em{' '}
                        <a
                          href="/manual"
                          onClick={(e) => {
                            e.preventDefault();
                            onOpenManual();
                          }}
                          className="font-mono text-blue-900 underline hover:text-blue-700"
                        >
                          /manual
                        </a>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      writeGuideStorage(workspaceOwnerId, 'completed');
                      setMode('hidden');
                      onOpenManual();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Abrir Manual Lexylabora
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Compact preview of chapters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pt-3 border-t border-slate-200 text-xs text-slate-600">
                  {LEXLABORA_MANUAL_CHAPTERS.slice(0, 6).map((ch) => (
                    <div key={ch.id} className="truncate">
                      <span className="font-mono text-[11px] font-semibold text-blue-900 mr-1.5 tabular-nums">
                        {ch.number}.
                      </span>
                      <span>{ch.title}</span>
                    </div>
                  ))}
                  <p className="sm:col-span-2 text-[11px] text-slate-500 pt-1">
                    E mais {LEXLABORA_MANUAL_CHAPTERS.length - 6} capítulos detalhados sobre Documentos (exportação PDF/DOC), Aprovações Superiores, Backups (6h), Efemérides, Lexxina e Apoio Técnico.
                  </p>
                </div>
              </div>

              {/* Professional Executive Closing Message */}
              <div className="bg-slate-900 text-slate-100 rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Compromisso de Excelência Operacional</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  Parabéns por concluir a configuração inicial com rigor e método. A partir deste
                  momento, a sua equipa dispõe de backups automáticos a cada 6 horas, aprovações
                  hierárquicas e controlo laboral completo. Sempre que precisar, aceda ao Manual,
                  ao <strong>Apoio Técnico</strong> abaixo de Definições, ou termine sessão rapidamente
                  clicando no seu nome no canto superior direito.
                </p>
                <p className="text-[11px] text-slate-400 pt-1">
                  Bom trabalho e votos de excelente gestão · Equipa Lexylabora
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
                  Concluir Guia e Começar a Trabalhar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
