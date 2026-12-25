import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Building2,
  Cake,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  History,
  Loader2,
  Mail,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  CONGRATS_KIND_LABELS,
  type CompanySettings,
  type CongratsConfigRecord,
  type CongratsKind,
  type CongratsLogRecord,
  type Employee,
} from '../types';
import {
  disconnectGoogleWorkspace,
  ensureWorkspaceGmailToken,
  useGoogleWorkspaceConnected,
} from '../firebase';
import { isCustomSmtpActive } from '../utils/clientEmailConfig';
import {
  DEFAULT_CONGRATS_CONFIG,
  evaluateCongratulations,
  executeCongratulationDispatch,
  formatShortDatePt,
  ignoreCongratulationItem,
  resolveCongratsConfig,
  type EvaluatedCongratulationItem,
} from '../utils/congratsEngine';
import { formatIsoDateLocal } from '../utils/ephemeridesEngine';
import { saveCongratsConfig } from '../utils/workerPortalService';
import { Modal } from './Modal';

interface WorkerCongratulationsSectionProps {
  workspaceOwnerId: string;
  company: CompanySettings | null;
  employees: Employee[];
  congratsConfig: CongratsConfigRecord | null;
  congratsLogs: CongratsLogRecord[];
  currentUserName: string;
  currentUserEmail: string;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

type CongratsSubTab = 'radar' | 'config' | 'history';

const KIND_ICON: Record<CongratsKind, typeof Cake> = {
  birthday: Cake,
  seniority: Award,
  company_anniversary: Building2,
};

const TEMPLATE_TOKENS_HELP = [
  '{nome}',
  '{primeiroNome}',
  '{idade}',
  '{anos}',
  '{anosLabel}',
  '{empresa}',
  '{departamento}',
  '{cargo}',
  '{data}',
];

export function WorkerCongratulationsSection({
  workspaceOwnerId,
  company,
  employees,
  congratsConfig,
  congratsLogs,
  currentUserName,
  currentUserEmail,
  onNotifyToast,
}: WorkerCongratulationsSectionProps) {
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);
  const currentYear = Number(todayIso.slice(0, 4));
  const resolvedConfig = useMemo(
    () => resolveCongratsConfig(workspaceOwnerId, congratsConfig),
    [workspaceOwnerId, congratsConfig]
  );

  const [subTab, setSubTab] = useState<CongratsSubTab>('radar');
  const [kindFilter, setKindFilter] = useState<'todos' | CongratsKind>('todos');
  const [search, setSearch] = useState('');
  const [sectionError, setSectionError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);

  // Editable config state synced with Firestore resolvedConfig
  const [autoSendEnabled, setAutoSendEnabled] = useState(resolvedConfig.autoSendEnabled);
  const [birthdayEnabled, setBirthdayEnabled] = useState(resolvedConfig.birthdayEnabled);
  const [birthdayPublishMural, setBirthdayPublishMural] = useState(
    resolvedConfig.birthdayPublishMural
  );
  const [birthdaySubject, setBirthdaySubject] = useState(resolvedConfig.birthdaySubjectTemplate);
  const [birthdayBody, setBirthdayBody] = useState(resolvedConfig.birthdayBodyTemplate);

  const [seniorityEnabled, setSeniorityEnabled] = useState(resolvedConfig.seniorityEnabled);
  const [seniorityPublishMural, setSeniorityPublishMural] = useState(
    resolvedConfig.seniorityPublishMural
  );
  const [senioritySubject, setSenioritySubject] = useState(resolvedConfig.senioritySubjectTemplate);
  const [seniorityBody, setSeniorityBody] = useState(resolvedConfig.seniorityBodyTemplate);

  const [companyEnabled, setCompanyEnabled] = useState(resolvedConfig.companyAnniversaryEnabled);
  const [companySubject, setCompanySubject] = useState(
    resolvedConfig.companyAnniversarySubjectTemplate
  );
  const [companyBody, setCompanyBody] = useState(resolvedConfig.companyAnniversaryBodyTemplate);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setAutoSendEnabled(resolvedConfig.autoSendEnabled);
    setBirthdayEnabled(resolvedConfig.birthdayEnabled);
    setBirthdayPublishMural(resolvedConfig.birthdayPublishMural);
    setBirthdaySubject(resolvedConfig.birthdaySubjectTemplate);
    setBirthdayBody(resolvedConfig.birthdayBodyTemplate);
    setSeniorityEnabled(resolvedConfig.seniorityEnabled);
    setSeniorityPublishMural(resolvedConfig.seniorityPublishMural);
    setSenioritySubject(resolvedConfig.senioritySubjectTemplate);
    setSeniorityBody(resolvedConfig.seniorityBodyTemplate);
    setCompanyEnabled(resolvedConfig.companyAnniversaryEnabled);
    setCompanySubject(resolvedConfig.companyAnniversarySubjectTemplate);
    setCompanyBody(resolvedConfig.companyAnniversaryBodyTemplate);
  }, [resolvedConfig]);

  // Preview & Custom Dispatch Modal
  const [previewItem, setPreviewItem] = useState<EvaluatedCongratulationItem | null>(null);
  const [previewSubject, setPreviewSubject] = useState('');
  const [previewBody, setPreviewBody] = useState('');
  const [previewPublishMural, setPreviewPublishMural] = useState(false);
  const [previewSending, setPreviewSending] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const gmailConnected = useGoogleWorkspaceConnected();

  const evaluation = useMemo(
    () =>
      evaluateCongratulations({
        todayIso,
        company,
        employees,
        config: resolvedConfig,
        logs: congratsLogs,
        upcomingWindowDays: 30,
      }),
    [todayIso, company, employees, resolvedConfig, congratsLogs, gmailConnected]
  );

  const sentThisYearCount = useMemo(
    () =>
      congratsLogs.filter(
        (l) => l.occurrenceYear === currentYear && l.status === 'enviado'
      ).length,
    [congratsLogs, currentYear]
  );

  const filterItem = (item: EvaluatedCongratulationItem): boolean => {
    if (kindFilter !== 'todos' && item.kind !== kindFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.targetName.toLowerCase().includes(q) ||
      item.department.toLowerCase().includes(q) ||
      item.milestoneLabel.toLowerCase().includes(q) ||
      item.recipientEmails.some((em) => em.includes(q))
    );
  };

  const filteredToday = useMemo(
    () => evaluation.todayItems.filter(filterItem),
    [evaluation.todayItems, kindFilter, search]
  );

  const filteredUpcoming = useMemo(
    () => evaluation.upcomingItems.filter(filterItem),
    [evaluation.upcomingItems, kindFilter, search]
  );

  const sortedHistoryLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...congratsLogs]
      .filter((log) => {
        if (kindFilter !== 'todos' && log.kind !== kindFilter) return false;
        if (!q) return true;
        return (
          log.targetName.toLowerCase().includes(q) ||
          log.subject.toLowerCase().includes(q) ||
          (Array.isArray(log.recipientEmails) &&
            log.recipientEmails.some((em) => em.toLowerCase().includes(q)))
        );
      })
      .sort((a, b) => (b.sentAtIso || b.occurrenceDateIso).localeCompare(a.sentAtIso || a.occurrenceDateIso));
  }, [congratsLogs, kindFilter, search]);

  const openPreviewModal = (item: EvaluatedCongratulationItem) => {
    setPreviewError('');
    setPreviewItem(item);
    setPreviewSubject(item.renderedSubject);
    if (item.kind === 'company_anniversary') {
      setPreviewBody(resolvedConfig.companyAnniversaryBodyTemplate);
    } else {
      setPreviewBody(item.renderedBody);
    }
    setPreviewPublishMural(item.publishMuralForKind);
  };

  const handleDispatchSingle = async (item: EvaluatedCongratulationItem) => {
    setBusyId(item.logId);
    setSectionError('');
    try {
      const res = await executeCongratulationDispatch({
        ownerId: workspaceOwnerId,
        item,
        company,
        config: resolvedConfig,
        mode: 'manual',
        actorName: currentUserName || 'Recursos Humanos',
        actorEmail: currentUserEmail || '',
      });

      if (res.status === 'enviado') {
        onNotifyToast?.({
          title: 'Parabéns enviados com sucesso',
          body: `${item.targetName} (${res.sentCount} destinatário(s) via ${
            res.channelUsed === 'custom_smtp' ? 'SMTP Próprio' : 'Gmail'
          }).`,
          tone: 'success',
        });
      } else {
        setSectionError(res.errorMessage || 'Não foi possível enviar os parabéns.');
      }
    } catch (err) {
      setSectionError(err instanceof Error ? err.message : 'Erro ao enviar parabéns.');
    } finally {
      setBusyId(null);
    }
  };

  const handleIgnoreSingle = async (item: EvaluatedCongratulationItem) => {
    setBusyId(item.logId);
    setSectionError('');
    try {
      await ignoreCongratulationItem({
        ownerId: workspaceOwnerId,
        item,
        actorName: currentUserName || 'Recursos Humanos',
      });
      onNotifyToast?.({
        title: 'Registo marcado como ignorado',
        body: `${item.targetName} não será disparado automaticamente neste ciclo (${item.occurrenceYear}).`,
        tone: 'info',
      });
    } catch (err) {
      setSectionError(err instanceof Error ? err.message : 'Erro ao actualizar registo.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDispatchAllPendingToday = async () => {
    const actionable = evaluation.todayItems.filter(
      (i) => i.status === 'pendente_envio' || i.status === 'falhado'
    );
    if (actionable.length === 0) return;

    setBatchRunning(true);
    setSectionError('');
    try {
      if (!isCustomSmtpActive()) {
        await ensureWorkspaceGmailToken(currentUserEmail || undefined, true);
      }
      let ok = 0;
      let fail = 0;
      for (const item of actionable) {
        const res = await executeCongratulationDispatch({
          ownerId: workspaceOwnerId,
          item,
          company,
          config: resolvedConfig,
          mode: 'manual',
          actorName: currentUserName || 'Recursos Humanos',
          actorEmail: currentUserEmail || '',
        });
        if (res.status === 'enviado') ok += 1;
        else fail += 1;
      }

      onNotifyToast?.({
        title: 'Disparo de parabéns concluído',
        body:
          fail === 0
            ? `${ok} registo(s) de parabéns enviado(s) com sucesso.`
            : `${ok} enviado(s); ${fail} registaram falha (consulte o Histórico).`,
        tone: fail === 0 ? 'success' : 'warning',
      });
    } catch (err) {
      setSectionError(
        err instanceof Error ? err.message : 'Erro ao processar disparos pendentes.'
      );
    } finally {
      setBatchRunning(false);
    }
  };

  const handleConfirmPreviewSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewItem) return;
    setPreviewSending(true);
    setPreviewError('');
    try {
      const res = await executeCongratulationDispatch({
        ownerId: workspaceOwnerId,
        item: previewItem,
        company,
        config: resolvedConfig,
        mode: 'manual',
        actorName: currentUserName || 'Recursos Humanos',
        actorEmail: currentUserEmail || '',
        customSubject: previewSubject,
        customBody: previewBody,
        publishToMural: previewPublishMural,
      });
      if (res.status === 'enviado') {
        setPreviewItem(null);
        onNotifyToast?.({
          title: 'Parabéns enviados',
          body: `${previewItem.targetName} (${res.sentCount} e-mail(s) entregues).`,
          tone: 'success',
        });
      } else {
        setPreviewError(res.errorMessage || 'Falha ao enviar os parabéns.');
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Erro ao enviar os parabéns.');
    } finally {
      setPreviewSending(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setSectionError('');
    try {
      await saveCongratsConfig({
        ownerId: workspaceOwnerId,
        hasExistingDoc: resolvedConfig.hasExistingDoc,
        autoSendEnabled,
        birthdayEnabled,
        birthdayPublishMural,
        birthdaySubjectTemplate: birthdaySubject,
        birthdayBodyTemplate: birthdayBody,
        seniorityEnabled,
        seniorityPublishMural,
        senioritySubjectTemplate: senioritySubject,
        seniorityBodyTemplate: seniorityBody,
        companyAnniversaryEnabled: companyEnabled,
        companyAnniversarySubjectTemplate: companySubject,
        companyAnniversaryBodyTemplate: companyBody,
        updatedByName: currentUserName || 'Recursos Humanos',
        updatedByEmail: currentUserEmail || '',
      });
      onNotifyToast?.({
        title: 'Automação de Parabéns guardada',
        body: 'Os modelos e regras de envio automático foram actualizados.',
        tone: 'success',
      });
    } catch (err) {
      setSectionError(
        err instanceof Error ? err.message : 'Não foi possível guardar as definições.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRestoreDefaults = () => {
    setAutoSendEnabled(DEFAULT_CONGRATS_CONFIG.autoSendEnabled);
    setBirthdayEnabled(DEFAULT_CONGRATS_CONFIG.birthdayEnabled);
    setBirthdayPublishMural(DEFAULT_CONGRATS_CONFIG.birthdayPublishMural);
    setBirthdaySubject(DEFAULT_CONGRATS_CONFIG.birthdaySubjectTemplate);
    setBirthdayBody(DEFAULT_CONGRATS_CONFIG.birthdayBodyTemplate);
    setSeniorityEnabled(DEFAULT_CONGRATS_CONFIG.seniorityEnabled);
    setSeniorityPublishMural(DEFAULT_CONGRATS_CONFIG.seniorityPublishMural);
    setSenioritySubject(DEFAULT_CONGRATS_CONFIG.senioritySubjectTemplate);
    setSeniorityBody(DEFAULT_CONGRATS_CONFIG.seniorityBodyTemplate);
    setCompanyEnabled(DEFAULT_CONGRATS_CONFIG.companyAnniversaryEnabled);
    setCompanySubject(DEFAULT_CONGRATS_CONFIG.companyAnniversarySubjectTemplate);
    setCompanyBody(DEFAULT_CONGRATS_CONFIG.companyAnniversaryBodyTemplate);
  };

  const renderStatusText = (status: EvaluatedCongratulationItem['status']) => {
    switch (status) {
      case 'enviado':
        return { label: 'Enviado', cls: 'text-emerald-700 font-semibold' };
      case 'falhado':
        return { label: 'Falhou (re-enviar)', cls: 'text-rose-700 font-semibold' };
      case 'ignorado':
        return { label: 'Ignorado neste ciclo', cls: 'text-slate-500' };
      case 'sem_email':
        return { label: 'Sem e-mail válido na ficha', cls: 'text-amber-700 font-medium' };
      case 'desactivado':
        return { label: 'Categoria desactivada', cls: 'text-slate-400' };
      default:
        return { label: 'Pronto a enviar', cls: 'text-blue-900 font-semibold' };
    }
  };

  return (
    <div className="space-y-4">
      {sectionError && (
        <div className="p-3.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{sectionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setSectionError('')}
            className="text-xs font-semibold hover:underline"
          >
            Fechar
          </button>
        </div>
      )}

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Celebrações Hoje</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {evaluation.todayItems.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {evaluation.pendingTodayCount > 0
              ? `${evaluation.pendingTodayCount} pendente(s) de envio`
              : `${evaluation.sentTodayCount} enviado(s) hoje`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Próximos 30 Dias</p>
          <p className="font-mono text-2xl font-bold text-blue-900 mt-1 tabular-nums">
            {evaluation.upcomingItems.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Idades, antiguidade & empresa
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Enviados em {currentYear}</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {sentThisYearCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Registos confirmados sem duplicação
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Motor Automático</p>
          <p
            className={`text-base font-bold mt-1.5 ${
              resolvedConfig.autoSendEnabled ? 'text-emerald-700' : 'text-slate-600'
            }`}
          >
            {resolvedConfig.autoSendEnabled ? 'Activo' : 'Modo Manual'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            {evaluation.health.emailChannelMode === 'custom_smtp'
              ? 'Canal: SMTP Próprio (silencioso)'
              : evaluation.health.emailChannelMode === 'gmail_ready'
              ? 'Canal: Gmail autorizado'
              : 'Canal: Gmail aguarda autorização'}
          </p>
        </div>
      </div>

      {/* Data & Channel Readiness Diagnostic Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-slate-500" />
            Prontidão da Base:
          </span>
          <span className="tabular-nums">
            {evaluation.health.withBirthDateCount}/{evaluation.health.activeEmployeesCount} com Data de Nascimento
          </span>
          <span className="text-slate-300">·</span>
          <span className="tabular-nums">
            {evaluation.health.withEmailCount}/{evaluation.health.activeEmployeesCount} com E-mail
          </span>
          <span className="text-slate-300">·</span>
          <span
            className={
              evaluation.health.hasFoundingDate ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'
            }
          >
            {evaluation.health.hasFoundingDate
              ? `Constituição da Empresa: ${formatShortDatePt(company?.foundingDate || '')}`
              : 'Defina a Data de Constituição em Definições → Empresa'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isCustomSmtpActive() && gmailConnected && (
            <button
              type="button"
              disabled={batchRunning}
              onClick={() => disconnectGoogleWorkspace()}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              Desconectar Gmail
            </button>
          )}
          {evaluation.pendingTodayCount > 0 && (
            <button
              type="button"
              disabled={batchRunning}
              onClick={handleDispatchAllPendingToday}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap disabled:opacity-60"
            >
              {batchRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {evaluation.health.emailChannelMode === 'gmail_needs_auth'
                ? `Autorizar Gmail & Enviar (${evaluation.pendingTodayCount})`
                : `Enviar Pendentes de Hoje (${evaluation.pendingTodayCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Main Content Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-900" />
              Gestão Automática de Parabéns & Aniversários
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dispara e-mails comemorativos personalizados quando o colaborador faz mais um ano de idade, completa anos de antiguidade na empresa ou no aniversário de constituição da empresa.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0 self-start">
            {(
              [
                { id: 'radar', label: 'Hoje & Próximos 30 Dias', icon: Cake },
                { id: 'config', label: 'Modelos & Automação', icon: Settings2 },
                { id: 'history', label: 'Histórico de Envios', icon: History },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    subTab === t.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter Bar (for Radar & History) */}
        {subTab !== 'config' && (
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar colaborador, departamento ou e-mail..."
                className="w-full h-9 pl-8 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as 'todos' | CongratsKind)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="todos">Todos os tipos de celebração</option>
              <option value="birthday">{CONGRATS_KIND_LABELS.birthday}</option>
              <option value="seniority">{CONGRATS_KIND_LABELS.seniority}</option>
              <option value="company_anniversary">
                {CONGRATS_KIND_LABELS.company_anniversary}
              </option>
            </select>
          </div>
        )}

        {/* SUBTAB 1: RADAR */}
        {subTab === 'radar' && (
          <div className="space-y-6">
            {/* TODAY SECTION */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wide text-slate-700">
                  CELEBRAÇÕES DE HOJE ({formatShortDatePt(todayIso)})
                </h3>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {filteredToday.length} registo(s)
                </span>
              </div>

              {filteredToday.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-6 text-center text-xs text-slate-500">
                  Não existem aniversários ou marcos comemorativos agendados para a data de hoje com os filtros aplicados.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredToday.map((item) => {
                    const KindIcon = KIND_ICON[item.kind];
                    const st = renderStatusText(item.status);
                    const isBusy = busyId === item.logId;
                    const canSend =
                      item.recipients.length > 0 &&
                      item.status !== 'enviado' &&
                      item.status !== 'desactivado';

                    return (
                      <div
                        key={item.logId}
                        className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                            <KindIcon className="w-4 h-4 text-blue-900" />
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                              <span className="font-semibold text-slate-700">
                                {CONGRATS_KIND_LABELS[item.kind]}
                              </span>
                              <span>·</span>
                              <span className="font-medium text-blue-900 tabular-nums">
                                {item.milestoneLabel}
                              </span>
                              <span>·</span>
                              <span className={st.cls}>{st.label}</span>
                            </div>
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {item.targetName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {item.roleOrSubtitle} ·{' '}
                              {item.recipients.length > 0
                                ? item.kind === 'company_anniversary'
                                  ? `Envio individualizado para ${item.recipients.length} e-mail(s) activos`
                                  : item.recipientEmails[0]
                                : 'Sem endereço de e-mail configurado'}
                            </p>
                            {item.existingLog?.errorMessage && (
                              <p className="text-[11px] text-rose-700 mt-1">
                                Última tentativa: {item.existingLog.errorMessage}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openPreviewModal(item)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {item.status === 'enviado' ? 'Ver / Re-enviar' : 'Pré-visualizar'}
                          </button>

                          {canSend && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDispatchSingle(item)}
                              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap disabled:opacity-60"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              Enviar Agora
                            </button>
                          )}

                          {item.status === 'pendente_envio' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleIgnoreSingle(item)}
                              className="inline-flex items-center justify-center w-8 h-8 text-slate-400 hover:text-slate-700 bg-white border border-slate-200 rounded-lg"
                              title="Ignorar neste ano"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* UPCOMING 30 DAYS SECTION */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wide text-slate-700">
                  RADAR DOS PRÓXIMOS 30 DIAS
                </h3>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {filteredUpcoming.length} previsto(s)
                </span>
              </div>

              {filteredUpcoming.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-6 text-center text-xs text-slate-500">
                  Nenhuma celebração prevista nos próximos 30 dias. Certifique-se de preencher a Data de Nascimento na ficha dos trabalhadores e a Data de Constituição em Definições.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                  {filteredUpcoming.map((item) => {
                    const KindIcon = KIND_ICON[item.kind];
                    return (
                      <div
                        key={item.logId}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/60"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 text-center shrink-0">
                            <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                              {formatShortDatePt(item.occurrenceDateIso).slice(0, 5)}
                            </p>
                            <p className="text-[10px] text-blue-800 font-medium tabular-nums">
                              em {item.daysUntil}d
                            </p>
                          </div>
                          <KindIcon className="w-4 h-4 text-slate-500 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {item.targetName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {CONGRATS_KIND_LABELS[item.kind]} · {item.milestoneLabel} ·{' '}
                              {item.recipients.length > 0
                                ? item.kind === 'company_anniversary'
                                  ? `${item.recipients.length} destinatário(s)`
                                  : item.recipientEmails[0]
                                : 'Sem e-mail na ficha'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          {item.recipients.length === 0 && (
                            <span className="text-[11px] text-amber-700 font-medium">
                              Adicionar e-mail
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openPreviewModal(item)}
                            className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap"
                          >
                            <Eye className="w-3 h-3" />
                            Pré-visualizar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBTAB 2: TEMPLATES & AUTOMATION CONFIG */}
        {subTab === 'config' && (
          <form onSubmit={handleSaveConfig} className="space-y-5 pt-2 border-t border-slate-100">
            {/* Master Automation Switch */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Envio Automático ao Abrir o Sistema
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Quando activo, o sistema envia automaticamente uma única vez por ano os parabéns do próprio dia (sem duplicar). Funciona 100% silencioso com SMTP Próprio ou quando o Gmail já estiver autorizado.
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 cursor-pointer shrink-0 select-none">
                <input
                  type="checkbox"
                  checked={autoSendEnabled}
                  onChange={(e) => setAutoSendEnabled(e.target.checked)}
                  className="w-4 h-4 accent-blue-900 rounded"
                />
                <span className="text-xs font-semibold text-slate-900">
                  {autoSendEnabled ? 'Envio Automático Activo' : 'Apenas Envio Manual'}
                </span>
              </label>
            </div>

            <div className="rounded-lg bg-blue-50/60 border border-blue-200/80 px-3.5 py-2.5 text-[11px] text-blue-950 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold">Variáveis disponíveis nos modelos:</span>
              {TEMPLATE_TOKENS_HELP.map((tok) => (
                <code
                  key={tok}
                  className="font-mono px-1.5 py-0.5 bg-white border border-blue-200 rounded text-[11px]"
                >
                  {tok}
                </code>
              ))}
            </div>

            {/* Block 1: Employee Birthday */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Cake className="w-4 h-4 text-blue-900" />
                  <h3 className="text-sm font-bold text-slate-900">
                    1. Aniversário do Trabalhador (+1 Ano de Idade)
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={birthdayPublishMural}
                      onChange={(e) => setBirthdayPublishMural(e.target.checked)}
                      className="accent-blue-900"
                    />
                    <span>Publicar também no Mural</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={birthdayEnabled}
                      onChange={(e) => setBirthdayEnabled(e.target.checked)}
                      className="accent-blue-900"
                    />
                    <span>Activo</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assunto do E-mail
                </label>
                <input
                  type="text"
                  required
                  value={birthdaySubject}
                  onChange={(e) => setBirthdaySubject(e.target.value)}
                  maxLength={240}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Corpo da Mensagem
                </label>
                <textarea
                  rows={5}
                  value={birthdayBody}
                  onChange={(e) => setBirthdayBody(e.target.value)}
                  maxLength={4000}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 font-sans"
                />
              </div>
            </div>

            {/* Block 2: Employee Seniority */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-blue-900" />
                  <h3 className="text-sm font-bold text-slate-900">
                    2. Antiguidade na Empresa (+1 Ano de Casa)
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={seniorityPublishMural}
                      onChange={(e) => setSeniorityPublishMural(e.target.checked)}
                      className="accent-blue-900"
                    />
                    <span>Publicar também no Mural</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={seniorityEnabled}
                      onChange={(e) => setSeniorityEnabled(e.target.checked)}
                      className="accent-blue-900"
                    />
                    <span>Activo</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assunto do E-mail
                </label>
                <input
                  type="text"
                  required
                  value={senioritySubject}
                  onChange={(e) => setSenioritySubject(e.target.value)}
                  maxLength={240}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Corpo da Mensagem
                </label>
                <textarea
                  rows={5}
                  value={seniorityBody}
                  onChange={(e) => setSeniorityBody(e.target.value)}
                  maxLength={4000}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 font-sans"
                />
              </div>
            </div>

            {/* Block 3: Company Anniversary */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-900" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      3. Aniversário da Empresa (Envio para Todos os Trabalhadores)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Envia um e-mail personalizado individual para cada colaborador activo na data da constituição da empresa.
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={companyEnabled}
                    onChange={(e) => setCompanyEnabled(e.target.checked)}
                    className="accent-blue-900"
                  />
                  <span>Activo</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assunto do E-mail
                </label>
                <input
                  type="text"
                  required
                  value={companySubject}
                  onChange={(e) => setCompanySubject(e.target.value)}
                  maxLength={240}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Corpo da Mensagem
                </label>
                <textarea
                  rows={5}
                  value={companyBody}
                  onChange={(e) => setCompanyBody(e.target.value)}
                  maxLength={4000}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 font-sans"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Repor Modelos Padrão
              </button>

              <button
                type="submit"
                disabled={savingConfig}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
              >
                {savingConfig ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Guardar Definições de Parabéns
              </button>
            </div>
          </form>
        )}

        {/* SUBTAB 3: HISTORY */}
        {subTab === 'history' && (
          <div className="space-y-3">
            {sortedHistoryLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-8 text-center text-xs text-slate-500">
                Ainda não existem envios de parabéns registados. Todos os disparos automáticos ou manuais ficam auditados aqui.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 font-semibold">Data / Hora</th>
                      <th className="py-2.5 px-3 font-semibold">Tipo & Marco</th>
                      <th className="py-2.5 px-3 font-semibold">Destinatário</th>
                      <th className="py-2.5 px-3 font-semibold">Canal / Modo</th>
                      <th className="py-2.5 px-3 font-semibold">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedHistoryLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                          {formatShortDatePt(log.occurrenceDateIso)}
                          <div className="text-[10px] text-slate-400">
                            {log.sentAtIso ? new Date(log.sentAtIso).toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' }) : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900">
                            {CONGRATS_KIND_LABELS[log.kind]}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            Marco: {log.milestoneNumber} {log.milestoneNumber === 1 ? 'ano' : 'anos'}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 max-w-[260px]">
                          <p className="font-semibold text-slate-900 truncate">{log.targetName}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {log.recipientCount > 1
                              ? `${log.recipientCount} e-mail(s) entregues`
                              : log.recipientEmails?.[0] || '—'}
                          </p>
                          {log.errorMessage && (
                            <p className="text-[10px] text-rose-700 mt-0.5 truncate" title={log.errorMessage}>
                              {log.errorMessage}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                          <div>
                            {log.channel === 'custom_smtp'
                              ? 'SMTP Próprio'
                              : log.channel === 'gmail_oauth'
                              ? 'Gmail'
                              : 'Manual'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {log.triggeredByMode === 'automatico'
                              ? 'Automático'
                              : `Manual · ${log.triggeredByName}`}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {log.status === 'enviado' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Enviado
                            </span>
                          ) : log.status === 'ignorado' ? (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Clock className="w-3.5 h-3.5" />
                              Ignorado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Falhou
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview & Personalized Send Modal */}
      <Modal
        open={Boolean(previewItem)}
        onClose={() => {
          if (!previewSending) setPreviewItem(null);
        }}
        title={previewItem ? `Enviar Parabéns — ${previewItem.targetName}` : 'Enviar Parabéns'}
        subtitle={
          previewItem
            ? `${CONGRATS_KIND_LABELS[previewItem.kind]} · ${previewItem.milestoneLabel}`
            : undefined
        }
        size="lg"
      >
        {previewItem && (
          <form onSubmit={handleConfirmPreviewSend} className="space-y-4">
            {previewError && (
              <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                {previewError}
              </div>
            )}

            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 flex items-center gap-2">
              <Mail className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                <strong>Destinatário(s):</strong>{' '}
                {previewItem.kind === 'company_anniversary'
                  ? `${previewItem.recipients.length} colaborador(es) activo(s) receberão um e-mail individualizado`
                  : previewItem.recipientEmails[0] || 'Nenhum e-mail válido na ficha'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assunto</label>
              <input
                type="text"
                required
                value={previewSubject}
                onChange={(e) => setPreviewSubject(e.target.value)}
                maxLength={240}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mensagem {previewItem.kind === 'company_anniversary' ? '(aceita {nome}, {departamento}, {cargo})' : ''}
              </label>
              <textarea
                rows={7}
                required
                value={previewBody}
                onChange={(e) => setPreviewBody(e.target.value)}
                maxLength={4000}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            {previewItem.kind !== 'company_anniversary' && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={previewPublishMural}
                  onChange={(e) => setPreviewPublishMural(e.target.checked)}
                  className="accent-blue-900"
                />
                <span>Publicar também nota de felicitação no Mural da Empresa</span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={previewSending}
                onClick={() => setPreviewItem(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={previewSending || previewItem.recipients.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
              >
                {previewSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Confirmar & Enviar Agora
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
