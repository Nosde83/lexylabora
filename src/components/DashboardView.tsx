import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileText,
  Mail,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AppLanguage,
  CompanySettings,
  DisciplinaryProcess,
  Employee,
  FinalSettlementRecord,
  HrDocumentRecord,
  NavSection,
  ProcessFollowUp,
  TeamMember,
  WarningRecord,
} from '../types';
import { I18N, tEnum } from '../utils/i18n';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';
import {
  countCalendarDaysBetween,
  countWorkingDaysBetween,
  formatDatePt,
  getPhaseProgress,
  todayIso,
} from '../utils/lgtData';
import { DeadlineControlPanel } from './DeadlineControlPanel';
import { GmailNotifyModal, type GmailSuggestedRecipient } from './GmailNotifyModal';
import { VerticalTabsLayout } from './VerticalTabsLayout';
import { FloatingActionButton, type FloatingActionItem } from './FloatingActionButton';
import { SortableTh, sortListBy, toggleSortState, type SortState } from './TableControls';

type DashboardTab = 'dados' | 'notificacoes' | 'acompanhamento';

interface DashboardViewProps {
  language: AppLanguage;
  currentUserEmail: string;
  isAdmin: boolean;
  company: CompanySettings;
  employees: Employee[];
  teamMembers: TeamMember[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  hrDocuments?: HrDocumentRecord[];
  finalSettlements?: FinalSettlementRecord[];
  allowedNavIds?: NavSection[];
  loading: boolean;
  pushStatus?: 'unsupported' | 'default' | 'granted' | 'denied';
  pushEnabled?: boolean;
  onEnablePush?: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenProcess: (processId: string) => void;
  onOpenWarning?: (warningId: string) => void;
}

const BASE_TAB_COPY: Record<
  Exclude<AppLanguage, 'pt-ao'>,
  {
    tabDados: string;
    tabNotificacoes: string;
    tabAcompanhamento: string;
    deptSummaryTitle: string;
    deptSummarySub: string;
    deptEmpty: string;
    colDept: string;
    colWorkers: string;
    colWarnings: string;
    colActivePds: string;
    noAlertsTitle: string;
    noAlertsSub: string;
    pushChannelTitle: string;
    pushChannelActive: string;
    pushChannelInactive: string;
    pushChannelBlocked: string;
    activatePush: string;
    followUpAll: string;
    followUpOverdue: string;
    followUpHigh: string;
    instructorLoadTitle: string;
    instructorLoadSub: string;
    instructorEmpty: string;
    activePdsTrackTitle: string;
    activePdsTrackSub: string;
    openAlertsBarAction: string;
  }
> = {
  pt: {
    tabDados: 'Dados & Indicadores',
    tabNotificacoes: 'Prazos Conforme Legislação Laboral Vigente',
    tabAcompanhamento: 'Acompanhamento',
    deptSummaryTitle: 'Resumo por Departamento',
    deptSummarySub: 'Exclui advertências e processos cancelados ou anulados',
    deptEmpty: 'Sem departamentos registados.',
    colDept: 'Departamento',
    colWorkers: 'Activos / Total',
    colWarnings: 'Advertências',
    colActivePds: 'PDs em Curso',
    noAlertsTitle: 'Todos os prazos legais estão em conformidade',
    noAlertsSub: 'Sem prazos críticos ou em risco nos processos em curso.',
    pushChannelTitle: 'Alertas',
    pushChannelActive: '',
    pushChannelInactive: '',
    pushChannelBlocked: '',
    activatePush: 'Activar Alertas',
    followUpAll: 'Todos',
    followUpOverdue: 'Em Atraso',
    followUpHigh: 'Urgentes / Altas',
    instructorLoadTitle: 'Carteira por Instrutor',
    instructorLoadSub: '',
    instructorEmpty: 'Sem instrutores atribuídos.',
    activePdsTrackTitle: 'Evolução dos Processos em Curso',
    activePdsTrackSub: '',
    openAlertsBarAction: 'Ver prazos',
  },
  en: {
    tabDados: 'Data & Metrics',
    tabNotificacoes: 'Notifications & Deadlines',
    tabAcompanhamento: 'Tracking & Follow-Up',
    deptSummaryTitle: 'Department Breakdown',
    deptSummarySub: 'Headcount, warnings, and active disciplinary proceedings by department',
    deptEmpty: 'No departments recorded yet.',
    colDept: 'Department',
    colWorkers: 'Staff',
    colWarnings: 'Warnings',
    colActivePds: 'Active PDs',
    noAlertsTitle: 'All statutory deadlines are compliant',
    noAlertsSub: 'No critical or at-risk Conforme Legislação Laboral Vigente deadlines across active proceedings.',
    pushChannelTitle: 'Push & Toast Alert Channel',
    pushChannelActive: 'Browser Push alerts are active for deadlines, assignments, and signatures.',
    pushChannelInactive: 'Enable Push alerts to receive warnings even when this tab is in the background.',
    pushChannelBlocked: 'Browser Push permission is blocked. Enable it in site settings.',
    activatePush: 'Enable Push Alerts',
    followUpAll: 'All',
    followUpOverdue: 'Overdue',
    followUpHigh: 'Urgent / High',
    instructorLoadTitle: 'Workload by Instructor',
    instructorLoadSub: 'Active cases and pending follow-ups per assigned instructor',
    instructorEmpty: 'No instructors assigned to active proceedings.',
    activePdsTrackTitle: 'Active Proceedings Progress',
    activePdsTrackSub: 'Completion across the 6 disciplinary phases',
    openAlertsBarAction: 'View alerts & deadlines',
  },
  fr: {
    tabDados: 'Données & Indicateurs',
    tabNotificacoes: 'Notifications & Délais',
    tabAcompanhamento: 'Suivi & Diligences',
    deptSummaryTitle: 'Synthèse par Département',
    deptSummarySub: 'Effectifs, avertissements et procédures disciplinaires actives',
    deptEmpty: 'Aucun département enregistré pour le moment.',
    colDept: 'Département',
    colWorkers: 'Effectifs',
    colWarnings: 'Avertissements',
    colActivePds: 'PD Actifs',
    noAlertsTitle: 'Tous les délais légaux sont conformes',
    noAlertsSub: 'Aucun délai critique ou à risque sur les procédures en cours.',
    pushChannelTitle: 'Canal d’Alertes Push & Toast',
    pushChannelActive: 'Les notifications Push sont actives pour les délais, attributions et signatures.',
    pushChannelInactive: 'Activez les alertes Push pour être averti même en arrière-plan.',
    pushChannelBlocked: 'Autorisation Push bloquée dans le navigateur.',
    activatePush: 'Activer Alertes Push',
    followUpAll: 'Tous',
    followUpOverdue: 'En Retard',
    followUpHigh: 'Urgentes / Hautes',
    instructorLoadTitle: 'Charge par Instructeur',
    instructorLoadSub: 'Dossiers actifs et diligences en attente par responsable',
    instructorEmpty: 'Aucun instructeur assigné à un dossier actif.',
    activePdsTrackTitle: 'Avancement des Dossiers Actifs',
    activePdsTrackSub: 'Progression sur les 6 phases disciplinaires',
    openAlertsBarAction: 'Voir alertes et délais',
  },
  es: {
    tabDados: 'Datos e Indicadores',
    tabNotificacoes: 'Notificaciones y Plazos',
    tabAcompanhamento: 'Seguimiento',
    deptSummaryTitle: 'Resumen por Departamento',
    deptSummarySub: 'Personal, amonestaciones y expedientes disciplinarios activos',
    deptEmpty: 'Sin departamentos registrados hasta el momento.',
    colDept: 'Departamento',
    colWorkers: 'Personal',
    colWarnings: 'Amonestaciones',
    colActivePds: 'Exp. Activos',
    noAlertsTitle: 'Todos los plazos legales están en conformidad',
    noAlertsSub: 'No existen plazos críticos o en riesgo en los expedientes activos.',
    pushChannelTitle: 'Canal de Alertas Push y Toast',
    pushChannelActive: 'Notificaciones Push activas para plazos, asignaciones y firmas.',
    pushChannelInactive: 'Active las alertas Push para recibir avisos incluso en segundo plano.',
    pushChannelBlocked: 'Permiso Push bloqueado en el navegador.',
    activatePush: 'Activar Alertas Push',
    followUpAll: 'Todos',
    followUpOverdue: 'Vencidos',
    followUpHigh: 'Urgentes / Altas',
    instructorLoadTitle: 'Carga por Instructor',
    instructorLoadSub: 'Expedientes activos y diligencias pendientes por responsable',
    instructorEmpty: 'Sin instructores asignados en expedientes activos.',
    activePdsTrackTitle: 'Avance de Expedientes Activos',
    activePdsTrackSub: 'Progreso en las 6 fases disciplinarias',
    openAlertsBarAction: 'Ver alertas y plazos',
  },
};

const TAB_COPY: Record<AppLanguage, (typeof BASE_TAB_COPY)['pt']> = {
  'pt-ao': deepConvertToAngolaPreAO90(BASE_TAB_COPY.pt),
  ...BASE_TAB_COPY,
};

export const DashboardView = React.memo(function DashboardView({
  language,
  currentUserEmail,
  isAdmin,
  company,
  employees,
  teamMembers,
  warnings,
  processes,
  followUps,
  hrDocuments = [],
  finalSettlements = [],
  allowedNavIds,
  loading,
  pushStatus = 'default',
  pushEnabled = false,
  onEnablePush,
  onNavigate,
  onOpenProcess,
}: DashboardViewProps) {
  const dict = I18N[language];
  const copy = TAB_COPY[language];
  const today = todayIso();

  const [activeTab, setActiveTab] = useState<DashboardTab>('dados');
  const [followUpFilter, setFollowUpFilter] = useState<'all' | 'overdue' | 'high'>('all');
  const [gmailAlert, setGmailAlert] = useState<{
    recipients: GmailSuggestedRecipient[];
    subject: string;
    body: string;
  } | null>(null);

  const nonCessatedEmployees = useMemo(
    () => employees.filter((e) => e.status !== 'Cessado'),
    [employees]
  );

  const cessatedEmployeesCount = employees.length - nonCessatedEmployees.length;

  const activeEmployees = useMemo(
    () => nonCessatedEmployees.filter((e) => e.status === 'Ativo').length,
    [nonCessatedEmployees]
  );

  const activeProcesses = useMemo(
    () => processes.filter((p) => p.status === 'Em Curso' || p.status === 'Suspenso'),
    [processes]
  );

  const completedProcesses = useMemo(
    () => processes.filter((p) => p.status === 'Concluído' || p.status === 'Arquivado'),
    [processes]
  );

  const activeInstructorsCount = useMemo(
    () => teamMembers.filter((m) => m.active).length,
    [teamMembers]
  );

  // Compliance alerts based on Conforme Legislação Laboral Vigente deadlines
  const complianceAlerts = useMemo(() => {
    const alerts: {
      processId: string;
      code: string;
      employeeName: string;
      instructorName: string;
      instructorEmail?: string;
      employeeId: string;
      message: string;
      level: 'critical' | 'warning';
    }[] = [];
    const prescriptionLimit = company.prescriptionDays || 22;
    const minConv = company.convocationMinDays || 3;
    const maxDec = company.decisionMaxDays || 30;

    for (const p of activeProcesses) {
      if (!p.docAbertura && p.knowledgeDate) {
        const wDays = countWorkingDaysBetween(p.knowledgeDate, today);
        if (wDays !== null && wDays >= prescriptionLimit - 4) {
          alerts.push({
            processId: p.id,
            code: p.code,
            employeeName: p.employeeName,
            instructorName: p.instructorName,
            instructorEmail: p.instructorEmail,
            employeeId: p.employeeId,
            message:
              wDays > prescriptionLimit
                ? `Prazo de instauração Conforme Legislação Laboral Vigente excedido (${wDays}/${prescriptionLimit} dias úteis).`
                : `Despacho de abertura pendente (${wDays}/${prescriptionLimit} dias úteis desde conhecimento).`,
            level: wDays > prescriptionLimit ? 'critical' : 'warning',
          });
        }
      }

      if (p.convocationDate && p.interviewDate) {
        const gap = countWorkingDaysBetween(p.convocationDate, p.interviewDate);
        if (gap !== null && gap < minConv) {
          alerts.push({
            processId: p.id,
            code: p.code,
            employeeName: p.employeeName,
            instructorName: p.instructorName,
            instructorEmail: p.instructorEmail,
            employeeId: p.employeeId,
            message: `Convocatória com apenas ${gap} dias úteis antes da entrevista (mínimo legal: ${minConv}).`,
            level: 'critical',
          });
        }
      }

      if (p.interviewDate && !p.decisionDate) {
        const calDays = countCalendarDaysBetween(p.interviewDate, today);
        if (calDays !== null && calDays >= maxDec - 5) {
          alerts.push({
            processId: p.id,
            code: p.code,
            employeeName: p.employeeName,
            instructorName: p.instructorName,
            instructorEmail: p.instructorEmail,
            employeeId: p.employeeId,
            message:
              calDays > maxDec
                ? `Prazo máximo de decisão após entrevista excedido (${calDays}/${maxDec} dias).`
                : `Decisão final a vencer em breve (${calDays}/${maxDec} dias após entrevista).`,
            level: calDays > maxDec ? 'critical' : 'warning',
          });
        }
      }
    }

    return alerts;
  }, [activeProcesses, company, today]);

  const complianceRate = useMemo(() => {
    if (processes.length === 0) return 100;
    const criticalProcessIds = new Set(
      complianceAlerts.filter((a) => a.level === 'critical').map((a) => a.processId)
    );
    return Math.round(((processes.length - criticalProcessIds.size) / processes.length) * 100);
  }, [processes, complianceAlerts]);

  // Exact Department breakdown for "Dados & Indicadores" tab:
  // Resolves live employee department, separates active vs total staff,
  // excludes Cancelled/Annulled warnings & processes, includes concluded PDs & exact incidence %.
  const { departmentSummary, departmentTotals } = useMemo(() => {
    const empDeptMap = new Map<string, string>();
    employees.forEach((e) => {
      empDeptMap.set(e.id, (e.department || '').trim() || 'Sem Departamento');
    });

    const map = new Map<
      string,
      {
        department: string;
        activeWorkers: number;
        totalWorkers: number;
        warnings: number;
        activePds: number;
        completedPds: number;
      }
    >();

    const ensure = (rawDept?: string) => {
      const key = (rawDept || '').trim() || 'Sem Departamento';
      let entry = map.get(key);
      if (!entry) {
        entry = {
          department: key,
          activeWorkers: 0,
          totalWorkers: 0,
          warnings: 0,
          activePds: 0,
          completedPds: 0,
        };
        map.set(key, entry);
      }
      return entry;
    };

    employees.forEach((e) => {
      if (e.status === 'Cessado') return;
      const row = ensure(e.department);
      row.totalWorkers += 1;
      if (e.status === 'Ativo') row.activeWorkers += 1;
    });

    warnings.forEach((w) => {
      if (w.status === 'Cancelada' || w.status === 'Anulada') return;
      const liveDept = empDeptMap.get(w.employeeId) || w.employeeDepartment;
      ensure(liveDept).warnings += 1;
    });

    processes.forEach((p) => {
      if (p.status === 'Cancelado' || p.status === 'Anulado') return;
      const liveDept = empDeptMap.get(p.employeeId) || p.employeeDepartment;
      const row = ensure(liveDept);
      if (p.status === 'Concluído' || p.status === 'Arquivado') {
        row.completedPds += 1;
      } else {
        row.activePds += 1;
      }
    });

    const rows = Array.from(map.values())
      .map((r) => {
        const totalCases = r.warnings + r.activePds + r.completedPds;
        const incidencePct =
          r.totalWorkers > 0 ? Math.round((totalCases / r.totalWorkers) * 1000) / 10 : 0;
        return { ...r, totalCases, incidencePct };
      })
      .sort(
        (a, b) =>
          b.totalCases - a.totalCases ||
          b.activeWorkers - a.activeWorkers ||
          a.department.localeCompare(b.department, 'pt')
      );

    const totals = rows.reduce(
      (acc, r) => ({
        activeWorkers: acc.activeWorkers + r.activeWorkers,
        totalWorkers: acc.totalWorkers + r.totalWorkers,
        warnings: acc.warnings + r.warnings,
        activePds: acc.activePds + r.activePds,
        completedPds: acc.completedPds + r.completedPds,
        totalCases: acc.totalCases + r.totalCases,
      }),
      {
        activeWorkers: 0,
        totalWorkers: 0,
        warnings: 0,
        activePds: 0,
        completedPds: 0,
        totalCases: 0,
      }
    );

    const totalIncidencePct =
      totals.totalWorkers > 0
        ? Math.round((totals.totalCases / totals.totalWorkers) * 1000) / 10
        : 0;

    return {
      departmentSummary: rows,
      departmentTotals: { ...totals, incidencePct: totalIncidencePct },
    };
  }, [employees, warnings, processes]);

  const [deptSummarySort, setDeptSummarySort] = useState<
    SortState<'department' | 'workers' | 'warnings' | 'activePds' | 'completedPds' | 'incidence'>
  >({ key: 'workers', dir: 'desc' });

  const sortedDepartmentSummary = useMemo(
    () =>
      sortListBy(departmentSummary, deptSummarySort, (row, key) => {
        switch (key) {
          case 'department':
            return row.department;
          case 'workers':
            return row.activeWorkers;
          case 'warnings':
            return row.warnings;
          case 'activePds':
            return row.activePds;
          case 'completedPds':
            return row.completedPds;
          case 'incidence':
            return row.incidencePct;
        }
      }),
    [departmentSummary, deptSummarySort]
  );

  const isNavAllowed = (id: NavSection) =>
    !allowedNavIds || allowedNavIds.length === 0 || allowedNavIds.includes(id);

  const allPendingFollowUps = useMemo(() => {
    return followUps
      .filter((f) => f.status !== 'Concluído')
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
  }, [followUps]);

  const overdueFollowUpsCount = useMemo(
    () => allPendingFollowUps.filter((f) => Boolean(f.dueDate) && f.dueDate < today).length,
    [allPendingFollowUps, today]
  );

  const visibleFollowUps = useMemo(() => {
    if (followUpFilter === 'overdue') {
      return allPendingFollowUps.filter((f) => Boolean(f.dueDate) && f.dueDate < today);
    }
    if (followUpFilter === 'high') {
      return allPendingFollowUps.filter(
        (f) => f.priority === 'Urgente' || f.priority === 'Alta'
      );
    }
    return allPendingFollowUps;
  }, [allPendingFollowUps, followUpFilter, today]);

  // Instructor workload breakdown for "Acompanhamento" tab
  const instructorWorkload = useMemo(() => {
    const map = new Map<
      string,
      { name: string; email: string; activePds: number; pendingTasks: number; overdueTasks: number }
    >();
    const ensure = (name: string, email?: string) => {
      const norm = (email || name || 'Sem instrutor').trim().toLowerCase();
      let row = map.get(norm);
      if (!row) {
        row = {
          name: name || email || 'Sem instrutor',
          email: (email || '').trim().toLowerCase(),
          activePds: 0,
          pendingTasks: 0,
          overdueTasks: 0,
        };
        map.set(norm, row);
      }
      return row;
    };
    activeProcesses.forEach((p) => {
      ensure(p.instructorName, p.instructorEmail).activePds += 1;
    });
    allPendingFollowUps.forEach((f) => {
      const row = ensure(f.assignedToName, f.assignedToEmail);
      row.pendingTasks += 1;
      if (f.dueDate && f.dueDate < today) {
        row.overdueTasks += 1;
      }
    });
    return Array.from(map.values()).sort(
      (a, b) => b.overdueTasks - a.overdueTasks || b.activePds + b.pendingTasks - (a.activePds + a.pendingTasks)
    );
  }, [activeProcesses, allPendingFollowUps, today]);

  const criticalAlertsCount = useMemo(
    () => complianceAlerts.filter((a) => a.level === 'critical').length,
    [complianceAlerts]
  );

  const openDeadlineGmail = (al: (typeof complianceAlerts)[number]) => {
    const emp = employees.find((e) => e.id === al.employeeId);
    const recipients: GmailSuggestedRecipient[] = [];
    if (al.instructorEmail) {
      recipients.push({
        label: `${al.instructorName} (${dict.common.instructorRole})`,
        email: al.instructorEmail,
        defaultChecked: true,
      });
    }
    if (company.email) {
      recipients.push({
        label: `${company.companyName} (Compliance / Admin)`,
        email: company.email,
        defaultChecked: true,
      });
    }
    if (
      currentUserEmail &&
      currentUserEmail.toLowerCase() !== (al.instructorEmail || '').toLowerCase()
    ) {
      recipients.push({
        label: `${currentUserEmail} (Utilizador Atual)`,
        email: currentUserEmail,
        defaultChecked: false,
      });
    }
    if (emp?.email) {
      recipients.push({
        label: `${emp.fullName} (Trabalhador)`,
        email: emp.email,
        defaultChecked: false,
      });
    }

    setGmailAlert({
      recipients,
      subject: `[ALERTA PRAZO LEGAL] ${al.code} — ${al.employeeName}`,
      body: `Alerta de Compliance Disciplinar (${company.companyName}):\n\n**Processo:** ${al.code}\n**Trabalhador:** ${al.employeeName}\n**Instrutor Responsável:** ${al.instructorName}\n\n**Ocorrência de Prazo:** ${al.message}\n\nSolicita-se atuação imediata no módulo de Processos Disciplinares da plataforma Lexylabora para garantir total conformidade com a *Legislação Laboral Vigente*.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">
            {company.companyName}
            {isAdmin && activeInstructorsCount > 0
              ? ` · ${activeInstructorsCount} ${dict.dashboard.instructorsCount}`
              : ''}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight mt-0.5">
            {dict.dashboard.title}
          </h1>
        </div>
      </div>

      {(() => {
        const quickCreateActions: FloatingActionItem[] = [];
        if (isNavAllowed('processos')) {
          quickCreateActions.push({
            id: 'dash-new-pd',
            label: dict.dashboard.newPd,
            shortLabel: 'Novo Processo',
            icon: <Scale className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('processos'),
          });
        }
        if (isNavAllowed('advertencias')) {
          quickCreateActions.push({
            id: 'dash-new-warning',
            label: dict.dashboard.emitWarning,
            shortLabel: 'Nova Advertência',
            icon: <FileText className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('advertencias'),
          });
        }
        if (isNavAllowed('documentos')) {
          quickCreateActions.push({
            id: 'dash-new-doc',
            label: 'Emitir Documento',
            shortLabel: 'Documento',
            icon: <FileCheck2 className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('documentos'),
          });
        }
        if (isNavAllowed('fecho_contas')) {
          quickCreateActions.push({
            id: 'dash-new-settlement',
            label: dict.nav.fecho_contas,
            shortLabel: 'Fecho de Contas',
            icon: <Calculator className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('fecho_contas'),
          });
        }
        if (isNavAllowed('base_dados')) {
          quickCreateActions.push({
            id: 'dash-new-emp',
            label: dict.employees.newEmployee,
            shortLabel: 'Trabalhador',
            icon: <Users className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('base_dados'),
          });
        }
        if (quickCreateActions.length === 0) return null;
        if (quickCreateActions.length === 1) {
          const single = quickCreateActions[0];
          return (
            <FloatingActionButton
              label={single.label}
              shortLabel={single.shortLabel}
              onClick={single.onClick}
              environment="hr"
            />
          );
        }
        return (
          <FloatingActionButton
            label="Adicionar Novo"
            shortLabel="Novo"
            actions={quickCreateActions}
            environment="hr"
          />
        );
      })()}

      {/* Horizontal Category Tabs: Dados e Indicadores | Notificações & Prazos | Acompanhamento */}
      <VerticalTabsLayout
        orientation="horizontal"
        ariaLabel="Categorias do painel"
        activeTabId={activeTab}
        onSelectTab={(id) => setActiveTab(id as DashboardTab)}
        tabs={[
          {
            id: 'dados',
            label: copy.tabDados,
            icon: BarChart3,
          },
          {
            id: 'notificacoes',
            label: copy.tabNotificacoes,
            icon: Bell,
            count:
              complianceAlerts.length > 0
                ? complianceAlerts.length
                : activeProcesses.length > 0
                  ? activeProcesses.length
                  : undefined,
            countTone:
              criticalAlertsCount > 0
                ? 'danger'
                : complianceAlerts.length > 0
                  ? 'warning'
                  : 'default',
          },
          {
            id: 'acompanhamento',
            label: copy.tabAcompanhamento,
            icon: ClipboardCheck,
            count: allPendingFollowUps.length,
            countTone: overdueFollowUpsCount > 0 ? 'danger' : 'default',
          },
        ]}
        sidebarFooter={
          activeTab !== 'notificacoes' && complianceAlerts.length > 0 ? (
            <button
              type="button"
              onClick={() => setActiveTab('notificacoes')}
              className="w-full text-left px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100/70 transition-colors flex items-start gap-2 text-xs font-medium text-amber-900"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span className="leading-snug">
                {complianceAlerts.length} {dict.dashboard.deadlineAlertsCount} · {copy.openAlertsBarAction}
              </span>
            </button>
          ) : null
        }
      >

      {/* ==================== TAB 1: DADOS & INDICADORES ==================== */}
      {activeTab === 'dados' && (
        <div className="space-y-6">
          {/* KPI Strip — 6 Balanced Metrics reflecting all core modules */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            <button
              type="button"
              onClick={() => onNavigate('base_dados')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.nav.base_dados}</span>
                <Users className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : nonCessatedEmployees.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {activeEmployees} {dict.dashboard.kpiActiveEmployees}
                {cessatedEmployeesCount > 0 ? ` · ${cessatedEmployeesCount} cessado(s)` : ''}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('documentos')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.nav.documentos}</span>
                <FileCheck2 className="w-4 h-4 text-blue-700" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : hrDocuments.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {hrDocuments.filter((d) => d.status === 'Emitido' || d.status === 'Assinado').length}{' '}
                emitidos / assinados · 32 modelos
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('acompanhamento')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.dashboard.kpiActivePds}</span>
                <Scale className="w-4 h-4 text-blue-900" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : activeProcesses.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {completedProcesses.length} {dict.dashboard.kpiCompletedTotal}: {processes.length}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('advertencias')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.dashboard.kpiWarnings}</span>
                <FileText className="w-4 h-4 text-amber-700" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : warnings.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {warnings.filter((w) => w.status === 'Emitida' || w.status === 'Assinada').length}{' '}
                {dict.dashboard.kpiIssuedSigned}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('fecho_contas')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.nav.fecho_contas}</span>
                <Calculator className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : finalSettlements.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {finalSettlements.filter((s) => s.status === 'archived').length} arquivado(s) ·
                inclui carta de demissão
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notificacoes')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.dashboard.kpiCompliance}</span>
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
              </div>
              <p
                className={`text-2xl font-bold font-mono mt-2 tabular-nums ${
                  complianceRate >= 90
                    ? 'text-emerald-700'
                    : complianceRate >= 70
                    ? 'text-amber-700'
                    : 'text-red-700'
                }`}
              >
                {loading ? '—' : `${complianceRate}%`}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {complianceAlerts.length === 0
                  ? dict.dashboard.allDeadlinesOk
                  : `${complianceAlerts.length} ${dict.dashboard.deadlineAlertsCount}`}
              </p>
            </button>
          </section>

          {/* Department Summary (Full Width) */}
          <section className="w-full bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {copy.deptSummaryTitle}
                </h2>
                <p className="text-xs text-slate-500">{copy.deptSummarySub}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('relatorios')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
              >
                {dict.nav.relatorios}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {departmentSummary.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">{copy.deptEmpty}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/60 text-xs font-semibold text-slate-500">
                      <SortableTh
                        label={copy.colDept}
                        sortKey="department"
                        activeKey={deptSummarySort.key}
                        direction={deptSummarySort.dir}
                        onSort={(k) => setDeptSummarySort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-4"
                      />
                      <SortableTh
                        label={copy.colWorkers}
                        sortKey="workers"
                        activeKey={deptSummarySort.key}
                        direction={deptSummarySort.dir}
                        onSort={(k) =>
                          setDeptSummarySort((prev) => toggleSortState(prev, k, 'desc'))
                        }
                        align="right"
                        className="py-2.5 px-3 whitespace-nowrap"
                      />
                      <SortableTh
                        label={copy.colWarnings}
                        sortKey="warnings"
                        activeKey={deptSummarySort.key}
                        direction={deptSummarySort.dir}
                        onSort={(k) =>
                          setDeptSummarySort((prev) => toggleSortState(prev, k, 'desc'))
                        }
                        align="right"
                        className="py-2.5 px-3 whitespace-nowrap"
                      />
                      <SortableTh
                        label={copy.colActivePds}
                        sortKey="activePds"
                        activeKey={deptSummarySort.key}
                        direction={deptSummarySort.dir}
                        onSort={(k) =>
                          setDeptSummarySort((prev) => toggleSortState(prev, k, 'desc'))
                        }
                        align="right"
                        className="py-2.5 px-3 whitespace-nowrap"
                      />
                      <SortableTh
                        label="PDs Concluídos"
                        sortKey="completedPds"
                        activeKey={deptSummarySort.key}
                        direction={deptSummarySort.dir}
                        onSort={(k) =>
                          setDeptSummarySort((prev) => toggleSortState(prev, k, 'desc'))
                        }
                        align="right"
                        className="py-2.5 px-3 whitespace-nowrap"
                      />
                      <SortableTh
                        label="Incidência"
                        sortKey="incidence"
                        activeKey={deptSummarySort.key}
                        direction={deptSummarySort.dir}
                        onSort={(k) =>
                          setDeptSummarySort((prev) => toggleSortState(prev, k, 'desc'))
                        }
                        align="right"
                        className="py-2.5 px-4 whitespace-nowrap"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {sortedDepartmentSummary.map((row) => (
                      <tr key={row.department} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {row.department}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {row.activeWorkers}
                          <span className="text-slate-400"> / {row.totalWorkers}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-700 font-medium tabular-nums">
                          {row.warnings}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-blue-900 font-semibold tabular-nums">
                          {row.activePds}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-medium tabular-nums">
                          {row.completedPds}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {row.incidencePct.toFixed(1).replace('.', ',')}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50 text-xs font-bold text-slate-900">
                      <td className="py-2.5 px-4">Total ({departmentSummary.length})</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {departmentTotals.activeWorkers}
                        <span className="text-slate-500 font-semibold">
                          {' '}
                          / {departmentTotals.totalWorkers}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-800 tabular-nums">
                        {departmentTotals.warnings}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-blue-950 tabular-nums">
                        {departmentTotals.activePds}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-800 tabular-nums">
                        {departmentTotals.completedPds}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                        {departmentTotals.incidencePct.toFixed(1).replace('.', ',')}%
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 2: PRAZOS Conforme Legislação Laboral Vigente ==================== */}
      {activeTab === 'notificacoes' && (
        <div className="space-y-6">
          {/* Active Statutory Deadline Alerts List */}
          {complianceAlerts.length > 0 ? (
            <section className="bg-amber-50/70 border border-amber-200 rounded-xl p-5">
              <div className="flex items-center gap-2 text-amber-900 mb-3">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <h2 className="text-sm font-semibold">
                  {dict.dashboard.alertsTitle} ({complianceAlerts.length})
                </h2>
              </div>
              <div className="divide-y divide-amber-200/70">
                {complianceAlerts.map((al, i) => (
                  <div
                    key={`${al.processId}-${i}`}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="text-xs">
                      <span className="font-mono font-semibold text-slate-900">{al.code}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="font-medium text-slate-800">{al.employeeName}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-slate-600">
                        {dict.dashboard.assignedTo}: {al.instructorName}
                      </span>
                      <p
                        className={`mt-0.5 ${
                          al.level === 'critical'
                            ? 'text-red-700 font-medium'
                            : 'text-amber-900'
                        }`}
                      >
                        {al.message}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => openDeadlineGmail(al)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-amber-300 hover:bg-amber-50 rounded-md whitespace-nowrap"
                      >
                        <Mail className="w-3.5 h-3.5 text-blue-900" />
                        {dict.common.notifyGmail}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProcess(al.processId)}
                        className="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
                      >
                        {dict.dashboard.openProcess}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <section className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-5 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-emerald-950">{copy.noAlertsTitle}</h2>
                <p className="text-xs text-emerald-800 mt-0.5">{copy.noAlertsSub}</p>
              </div>
            </section>
          )}

          {/* Stage-by-Stage Deadline Control Panel (Conforme Legislação Laboral Vigente) */}
          <DeadlineControlPanel
            language={language}
            company={company}
            processes={processes}
            employees={employees}
            pushStatus={pushStatus}
            pushEnabled={pushEnabled}
            onEnablePush={onEnablePush}
            onOpenProcess={onOpenProcess}
            onNotifyProcess={(proc, summary, level) =>
              openDeadlineGmail({
                processId: proc.id,
                code: proc.code,
                employeeName: proc.employeeName,
                instructorName: proc.instructorName,
                instructorEmail: proc.instructorEmail,
                employeeId: proc.employeeId,
                message: summary,
                level,
              })
            }
          />
        </div>
      )}

      {/* ==================== TAB 3: ACOMPANHAMENTO ==================== */}
      {activeTab === 'acompanhamento' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Pending Follow-Ups Agenda */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">
                  {dict.assignments.dashboardPendingTitle}
                </h2>
                <p className="text-xs text-slate-500">
                  {dict.assignments.dashboardPendingSub}
                </p>
              </div>
              <div className="flex items-center gap-2 max-w-full overflow-x-auto">
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg max-w-full overflow-x-auto">
                  {(
                    [
                      { id: 'all', label: `${copy.followUpAll} (${allPendingFollowUps.length})` },
                      {
                        id: 'overdue',
                        label: `${copy.followUpOverdue} (${overdueFollowUpsCount})`,
                      },
                      { id: 'high', label: copy.followUpHigh },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFollowUpFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                        followUpFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('atribuicoes')}
                  className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                >
                  {dict.dashboard.manage}
                </button>
              </div>
            </div>

            {visibleFollowUps.length === 0 ? (
              <div className="p-10 text-center">
                <ClipboardCheck className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-500">{dict.assignments.emptyAgendaTitle}</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {visibleFollowUps.map((f) => {
                  const isOverdue = Boolean(f.dueDate) && f.dueDate < today;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onOpenProcess(f.processId)}
                      className="w-full text-left px-5 py-3.5 hover:bg-slate-50 flex items-center justify-between gap-4 text-xs transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{f.title}</p>
                        <p className="text-slate-500 truncate mt-0.5">
                          <span className="font-mono font-semibold text-blue-900">
                            {f.processCode}
                          </span>{' '}
                          · {f.employeeName} · {f.assignedToName}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`font-medium ${
                            isOverdue || f.priority === 'Urgente'
                              ? 'text-red-700'
                              : f.priority === 'Alta'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {isOverdue
                            ? dict.assignments.overdueTag
                            : tEnum(language, 'followUpStatus', f.status)}
                        </p>
                        <p className="text-slate-400 font-mono tabular-nums mt-0.5">
                          {f.dueDate
                            ? formatDatePt(f.dueDate)
                            : tEnum(language, 'followUpType', f.entryType)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Instructor Workload + Active Proceedings Progress */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {copy.instructorLoadTitle}
                  </h2>
                  <p className="text-xs text-slate-500">{copy.instructorLoadSub}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('atribuicoes')}
                  className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                >
                  {dict.dashboard.viewAll}
                </button>
              </div>
              {instructorWorkload.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">{copy.instructorEmpty}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {instructorWorkload.map((inst) => (
                    <div
                      key={inst.email || inst.name}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{inst.name}</p>
                        {inst.email && (
                          <p className="text-[11px] font-mono text-slate-400 truncate">
                            {inst.email}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                        <span className="text-blue-900 font-semibold">
                          {inst.activePds} PD
                        </span>
                        <span className="text-slate-600">{inst.pendingTasks} dil.</span>
                        {inst.overdueTasks > 0 && (
                          <span className="text-red-700 font-semibold inline-flex items-center gap-0.5">
                            <Clock className="w-3 h-3" />
                            {inst.overdueTasks}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {copy.activePdsTrackTitle}
                  </h2>
                  <p className="text-xs text-slate-500">{copy.activePdsTrackSub}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('processos')}
                  className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                >
                  {dict.dashboard.viewAll}
                </button>
              </div>
              {activeProcesses.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">{dict.dashboard.emptyPdsTitle}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeProcesses.slice(0, 6).map((p) => {
                    const pct = getPhaseProgress(p.currentPhase);
                    const phaseLabel =
                      p.currentPhase === 'concluido'
                        ? dict.processes.concludedPhase
                        : dict.processes.phases[p.currentPhase].short;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenProcess(p.id)}
                        className="w-full text-left px-5 py-3 hover:bg-slate-50 space-y-1.5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-900 truncate">
                            <span className="font-mono font-semibold text-blue-900 mr-1.5">
                              {p.code}
                            </span>
                            {p.employeeName}
                          </span>
                          <span className="font-mono text-slate-600 tabular-nums shrink-0">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-900 rounded-full transition-[width] duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {phaseLabel} · {p.instructorName}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
      </VerticalTabsLayout>

      {/* Gmail Deadline Alert Modal */}
      {gmailAlert && (
        <GmailNotifyModal
          open={Boolean(gmailAlert)}
          onClose={() => setGmailAlert(null)}
          language={language}
          companyName={company.companyName}
          suggestedRecipients={gmailAlert.recipients}
          defaultSubject={gmailAlert.subject}
          defaultBody={gmailAlert.body}
        />
      )}
    </div>
  );
});
