import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  Clock,
  CloudUpload,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  Lock,
  Palmtree,
  Pencil,
  Printer,
  Sparkles,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useSignatories } from '../hooks/SignatoriesContext';
import type {
  AppLanguage,
  AttendanceRecord,
  CompanySettings,
  DisciplinaryProcess,
  DocumentSignatureEntry,
  Employee,
  FinalSettlementRecord,
  HrDocumentRecord,
  TeamMember,
  WarningRecord,
} from '../types';
import { generateExecutiveReportApi } from '../utils/api';
import { useAutomationConfig } from '../utils/automationConfig';
import { exportConsolidatedComplianceReportPdf } from '../utils/documentExport';
import { formatKwanza } from '../utils/finalSettlement';
import { buildAllDriveDocumentJobs } from '../utils/googleDrive';
import { I18N } from '../utils/i18n';
import { formatDatePt, getPhaseLabel, todayIso } from '../utils/lgtData';
import { CircularProgressRing, DocumentGenerationProgress } from './CircularProgressRing';
import { DocumentPrintModal } from './DocumentPrintModal';
import { DocumentSignatoriesEditor } from './DocumentSignatoriesEditor';
import { GoogleDriveSaveModal } from './GoogleDriveSaveModal';
import { isAiEngineAllowed, usePlanAccess } from './PlanAccessContext';
import { ReportsAttendanceTabs } from './ReportsAttendanceTabs';
import { RichLegalText } from './RichLegalText';
import { RichTextTextarea } from './RichTextTextarea';
import { VerticalTabsLayout } from './VerticalTabsLayout';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';

type ReportsTab = 'compliance' | 'atrasos' | 'faltas' | 'ferias';

interface ReportsViewProps {
  workspaceOwnerId: string;
  currentUserName: string;
  language: AppLanguage;
  company: CompanySettings;
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  settlements?: FinalSettlementRecord[];
  hrDocuments?: HrDocumentRecord[];
  attendanceRecords?: AttendanceRecord[];
  currentUserEmail?: string;
  teamMembers?: TeamMember[];
  canPermanentlyDelete?: boolean;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

const CHART_COLORS = ['#1E3A8A', '#0F766E', '#B45309', '#B91C1C', '#475569', '#64748B'];

export const ReportsView = React.memo(function ReportsView({
  workspaceOwnerId,
  currentUserName,
  language,
  company,
  employees,
  warnings,
  processes,
  settlements = [],
  hrDocuments = [],
  attendanceRecords = [],
  currentUserEmail,
  teamMembers = [],
  canPermanentlyDelete = true,
  onNotifyToast,
}: ReportsViewProps) {
  const dict = I18N[language];
  const [activeTab, setActiveTab] = useState<ReportsTab>('compliance');
  const { activeSignatories, defaultAdditionalSignatories } = useSignatories();
  const [reportSignatoriesOpen, setReportSignatoriesOpen] = useState(false);
  const [reportPrimaryKey, setReportPrimaryKey] = useState<string>('default');
  const [reportIncludeSignature, setReportIncludeSignature] = useState<boolean>(true);
  const [reportIncludeStamp, setReportIncludeStamp] = useState<boolean>(true);
  const [reportAdditionalSignatories, setReportAdditionalSignatories] = useState<
    DocumentSignatureEntry[]
  >([]);
  const [reportAdditionalTouched, setReportAdditionalTouched] = useState(false);

  const effectiveReportAdditionalSignatories = reportAdditionalTouched
    ? reportAdditionalSignatories
    : defaultAdditionalSignatories;

  const resolvedReportPrimarySigner = useMemo<DocumentSignatureEntry | undefined>(() => {
    if (reportPrimaryKey === 'default' || reportPrimaryKey === 'company') {
      return undefined;
    }
    if (reportPrimaryKey.startsWith('sig:')) {
      const id = reportPrimaryKey.slice(4);
      const found = activeSignatories.find((s) => s.id === id);
      if (found) {
        return {
          id: found.id,
          name: found.name,
          role: found.role,
          headerLabel: found.department || undefined,
          signatureDataUrl: found.signatureDataUrl || undefined,
        };
      }
    }
    if (reportPrimaryKey.startsWith('member:')) {
      const id = reportPrimaryKey.slice(7);
      const found = teamMembers.find((m) => m.id === id);
      if (found) {
        return {
          id: `member:${found.id}`,
          name: found.name,
          role: found.title || (found.role === 'admin' ? 'Administrador' : 'Recursos Humanos'),
          signatureDataUrl: found.signatureDataUrl || company.signatureDataUrl,
        };
      }
    }
    return undefined;
  }, [reportPrimaryKey, activeSignatories, teamMembers, company.signatureDataUrl]);

  const automationConfig = useAutomationConfig();
  const { allowedAiEngines, onOpenUpgradePlan } = usePlanAccess();
  const offlineAllowed = isAiEngineAllowed('offline', allowedAiEngines);
  const geminiAllowed = isAiEngineAllowed('gemini', allowedAiEngines);
  const externalAllowed = isAiEngineAllowed('other_external', allowedAiEngines);
  const hasAnyReportEngine = offlineAllowed || geminiAllowed || externalAllowed;

  const effectiveReportEngine = useMemo<'offline' | 'gemini' | 'other_external' | null>(() => {
    if (automationConfig.documentEngine === 'offline' && offlineAllowed) return 'offline';
    if (automationConfig.documentEngine === 'gemini_api' && geminiAllowed) return 'gemini';
    if (offlineAllowed) return 'offline';
    if (geminiAllowed) return 'gemini';
    if (externalAllowed) return 'other_external';
    return null;
  }, [automationConfig.documentEngine, offlineAllowed, geminiAllowed, externalAllowed]);

  const isOfflineEngine = effectiveReportEngine === 'offline';
  const generateExecBtnLabel = !hasAnyReportEngine
    ? 'Relatório IA (Outro plano)'
    : isOfflineEngine
      ? language === 'en'
        ? 'Generate Executive Report (Offline)'
        : language === 'fr'
          ? 'Générer Rapport Exécutif (Hors ligne)'
          : language === 'es'
            ? 'Generar Informe Ejecutivo (Offline)'
            : 'Gerar Relatório Executivo (Offline)'
      : dict.reports.generateAiReport;
  const [deptFilter, setDeptFilter] = useState('Todos');
  const [periodFilter, setPeriodFilter] = useState<'all' | '30d' | '90d' | 'year'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [settlementSort, setSettlementSort] = useState<
    SortState<'worker' | 'dept' | 'date' | 'total'>
  >({ key: 'date', dir: 'desc' });

  const [aiReport, setAiReport] = useState('');
  const [reportViewMode, setReportViewMode] = useState<'preview' | 'edit'>('preview');
  const [generating, setGenerating] = useState(false);
  const [aiProgress, setAiProgress] = useState<{
    percent: number;
    stage: string;
    charCount: number;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [driveBackupOpen, setDriveBackupOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const nonCessatedEmployees = useMemo(
    () => employees.filter((e) => e.status !== 'Cessado'),
    [employees]
  );

  const departments = useMemo(() => {
    const s = new Set<string>();
    nonCessatedEmployees.forEach((e) => e.department && s.add(e.department));
    warnings.forEach((w) => w.employeeDepartment && s.add(w.employeeDepartment));
    processes.forEach((p) => p.employeeDepartment && s.add(p.employeeDepartment));
    return Array.from(s).sort();
  }, [nonCessatedEmployees, warnings, processes]);

  const cutoffDate = useMemo(() => {
    const now = new Date();
    if (periodFilter === '30d') {
      now.setDate(now.getDate() - 30);
      return now.toISOString().slice(0, 10);
    }
    if (periodFilter === '90d') {
      now.setDate(now.getDate() - 90);
      return now.toISOString().slice(0, 10);
    }
    if (periodFilter === 'year') {
      return `${now.getFullYear()}-01-01`;
    }
    return '';
  }, [periodFilter]);

  const filteredWarnings = useMemo(() => {
    return warnings.filter((w) => {
      if (deptFilter !== 'Todos' && w.employeeDepartment !== deptFilter) return false;
      const d = w.infractionDate || w.issuedDate;
      if (cutoffDate && d < cutoffDate) return false;
      if (!matchesDateRange(d, dateFrom, dateTo)) return false;
      return true;
    });
  }, [warnings, deptFilter, cutoffDate, dateFrom, dateTo]);

  const filteredProcesses = useMemo(() => {
    return processes.filter((p) => {
      if (deptFilter !== 'Todos' && p.employeeDepartment !== deptFilter) return false;
      const d = p.infractionDate || p.knowledgeDate;
      if (cutoffDate && d < cutoffDate) return false;
      if (!matchesDateRange(d, dateFrom, dateTo)) return false;
      return true;
    });
  }, [processes, deptFilter, cutoffDate, dateFrom, dateTo]);

  const filteredSettlements = useMemo(() => {
    const list = settlements.filter((s) => {
      if (deptFilter !== 'Todos' && s.employeeDepartment !== deptFilter) return false;
      if (cutoffDate && s.cessationDate && s.cessationDate < cutoffDate) return false;
      if (!matchesDateRange(s.cessationDate, dateFrom, dateTo)) return false;
      return true;
    });
    return sortListBy(list, settlementSort, (s, key) => {
      switch (key) {
        case 'worker':
          return s.employeeName;
        case 'dept':
          return s.employeeDepartment || '';
        case 'date':
          return s.cessationDate || '';
        case 'total':
          return s.totalGross || 0;
      }
    });
  }, [settlements, deptFilter, cutoffDate, dateFrom, dateTo, settlementSort]);

  const totalSettlementsGross = useMemo(
    () => filteredSettlements.reduce((acc, s) => acc + (s.totalGross || 0), 0),
    [filteredSettlements]
  );

  // Chart 1: By Department
  const byDepartment = useMemo(() => {
    const map = new Map<string, { departamento: string; advertencias: number; processos: number }>();
    filteredWarnings.forEach((w) => {
      const k = w.employeeDepartment || 'Sem Dept.';
      const cur = map.get(k) || { departamento: k, advertencias: 0, processos: 0 };
      cur.advertencias += 1;
      map.set(k, cur);
    });
    filteredProcesses.forEach((p) => {
      const k = p.employeeDepartment || 'Sem Dept.';
      const cur = map.get(k) || { departamento: k, advertencias: 0, processos: 0 };
      cur.processos += 1;
      map.set(k, cur);
    });
    return Array.from(map.values()).sort(
      (a, b) => b.advertencias + b.processos - (a.advertencias + a.processos)
    );
  }, [filteredWarnings, filteredProcesses]);

  // Chart 2: Measures applied in PDs
  const byMeasure = useMemo(() => {
    const counts = new Map<string, number>();
    filteredProcesses.forEach((p) => {
      const label = p.finalMeasure || dict.reports.noDecisionYet;
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredProcesses, dict.reports.noDecisionYet]);

  // Top infraction categories
  const byCategory = useMemo(() => {
    const counts = new Map<string, number>();
    filteredWarnings.forEach((w) => {
      counts.set(w.templateType, (counts.get(w.templateType) || 0) + 1);
    });
    filteredProcesses.forEach((p) => {
      counts.set(p.infractionCategory, (counts.get(p.infractionCategory) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([categoria, total]) => ({ categoria, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [filteredWarnings, filteredProcesses]);

  const periodLabel =
    periodFilter === '30d'
      ? dict.reports.period30d
      : periodFilter === '90d'
      ? dict.reports.period90d
      : periodFilter === 'year'
      ? `${dict.reports.periodYear} (${new Date().getFullYear()})`
      : dict.reports.periodAll;

  const allDriveJobs = useMemo(
    () =>
      buildAllDriveDocumentJobs({
        company,
        teamMembers,
        warnings,
        processes,
        hrDocuments,
        executiveReport: aiReport.trim()
          ? {
              title: `Relatório Executivo de Compliance — ${periodLabel}`,
              content: aiReport,
              referenceCode: `REL-COMP-${todayIso().replace(/-/g, '')}`,
            }
          : null,
      }),
    [company, teamMembers, warnings, processes, hrDocuments, aiReport, periodLabel]
  );

  const driveBackupLabel =
    language === 'en'
      ? 'Save All to Drive'
      : language === 'fr'
      ? 'Tout Sauvegarder (Drive)'
      : language === 'es'
      ? 'Guardar Todo en Drive'
      : 'Gravar Todos no Drive';

  const exportPdfLabel =
    language === 'en'
      ? 'Export PDF'
      : language === 'fr'
      ? 'Exporter PDF'
      : language === 'es'
      ? 'Exportar PDF'
      : 'Exportar PDF';

  const cancelActiveGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const handleGenerateAiReport = async () => {
    if (!effectiveReportEngine) {
      onOpenUpgradePlan?.();
      return;
    }
    cancelActiveGeneration();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    setReportViewMode('preview');
    setAiProgress({
      percent: 5,
      stage: 'A consolidar indicadores e conformidade Conforme Legislação Laboral Vigente...',
      charCount: 0,
    });
    setError(null);
    try {
      const stats = {
        totalTrabalhadores: nonCessatedEmployees.length,
        departamentoFiltrado: deptFilter,
        periodo: periodLabel,
        totalAdvertencias: filteredWarnings.length,
        advertenciasGraves: filteredWarnings.filter((w) => w.severity === 'Grave').length,
        totalProcessosDisciplinares: filteredProcesses.length,
        processosEmCurso: filteredProcesses.filter((p) => p.status === 'Em Curso').length,
        processosConcluidos: filteredProcesses.filter((p) => p.status === 'Concluído').length,
        fechosDeContasGuardados: filteredSettlements.length,
        valorTotalFechosDeContasKz: Number(totalSettlementsGross.toFixed(2)),
        suspensoesPreventivas: filteredProcesses.filter((p) => p.preventiveSuspension).length,
        ocorrenciasPorDepartamento: byDepartment,
        medidasAplicadas: byMeasure,
        principaisTipologias: byCategory,
      };
      const content = await generateExecutiveReportApi(
        {
          company,
          periodLabel: `${periodLabel}${deptFilter !== 'Todos' ? ` · ${deptFilter}` : ''}`,
          stats,
          language,
        },
        {
          engineOverride: effectiveReportEngine,
          signal: controller.signal,
          onProgress: (u) => {
            setAiProgress({
              percent: u.percent,
              stage: u.stage,
              charCount: u.partialText?.length || 0,
            });
          },
        }
      );
      setAiReport(content);
      setReportViewMode('preview');
      onNotifyToast?.({
        title: 'Relatório Executivo gerado',
        body: `Relatório de compliance (${periodLabel}) pronto para impressão ou arquivo no Drive.`,
        tone: 'success',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar relatório executivo.';
      if (!msg.toLowerCase().includes('cancelada')) {
        setError(msg);
      }
    } finally {
      abortRef.current = null;
      setGenerating(false);
      setAiProgress(null);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      ['Empresa', company.companyName],
      ['NIF', company.nif],
      ['Período', periodLabel],
      ['Departamento', deptFilter],
      ['Data de Exportação', formatDatePt(todayIso())],
      ['Total Trabalhadores Activos', nonCessatedEmployees.length],
      ['Total Advertências Escritas', filteredWarnings.length],
      ['Total Processos Disciplinares', filteredProcesses.length],
      ['Processos Concluídos', filteredProcesses.filter((p) => p.status === 'Concluído').length],
      ['Fechos de Contas Guardados', filteredSettlements.length],
      ['Total Bruto Fechos de Contas (Kz)', Number(totalSettlementsGross.toFixed(2))],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Resumo Compliance');

    const pdRows = filteredProcesses.map((p) => ({
      Código: p.code,
      'Nº Mecanográfico': p.employeeMec,
      Trabalhador: p.employeeName,
      Departamento: p.employeeDepartment,
      Categoria: p.infractionCategory,
      Instrutor: p.instructorName,
      'Data Infração': p.infractionDate,
      'Data Conhecimento': p.knowledgeDate,
      'Fase Atual': getPhaseLabel(p.currentPhase),
      Estado: p.status,
      'Medida Final': p.finalMeasure || '—',
      'Data Decisão': p.decisionDate || '—',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pdRows), 'Processos Disciplinares');

    const warnRows = filteredWarnings.map((w) => ({
      Código: w.code,
      'Nº Mecanográfico': w.employeeMec,
      Trabalhador: w.employeeName,
      Departamento: w.employeeDepartment,
      Modelo: w.templateType,
      Gravidade: w.severity,
      'Data Infração': w.infractionDate,
      'Data Emissão': w.issuedDate,
      Estado: w.status,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(warnRows), 'Advertências Escritas');

    const settlementRows = filteredSettlements.map((s) => ({
      Trabalhador: s.employeeName,
      'Nº Mecanográfico': s.employeeMec || '—',
      Departamento: s.employeeDepartment || '—',
      'Processo Ref.': s.processCode || '—',
      Motivo: s.cessationReason,
      'Data Cessação': s.cessationDate || '—',
      'Salário Base (Kz)': s.baseSalary,
      'Total Bruto (Kz)': s.totalGross,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(settlementRows),
      'Fechos de Contas'
    );

    XLSX.writeFile(wb, `Relatorio_Compliance_LGT_${todayIso()}.xlsx`);
  };

  const handleExportConsolidatedPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setError(null);
    try {
      const filename = await exportConsolidatedComplianceReportPdf({
        language,
        company,
        periodLabel,
        deptFilter,
        totalEmployees: nonCessatedEmployees.length,
        activeEmployees: nonCessatedEmployees.filter((e) => e.status === 'Ativo').length,
        warnings: filteredWarnings.map((w) => ({
          code: w.code,
          employeeName: w.employeeName,
          employeeMec: w.employeeMec,
          employeeDepartment: w.employeeDepartment,
          templateType: w.templateType,
          severity: w.severity,
          infractionDate: w.infractionDate,
          issuedDate: w.issuedDate,
          status: w.status,
        })),
        processes: filteredProcesses.map((p) => ({
          code: p.code,
          employeeName: p.employeeName,
          employeeMec: p.employeeMec,
          employeeDepartment: p.employeeDepartment,
          infractionCategory: p.infractionCategory,
          instructorName: p.instructorName,
          infractionDate: p.infractionDate,
          knowledgeDate: p.knowledgeDate,
          phaseLabel: getPhaseLabel(p.currentPhase),
          status: p.status,
          finalMeasure: p.finalMeasure || '',
          decisionDate: p.decisionDate || '',
          preventiveSuspension: Boolean(p.preventiveSuspension),
        })),
        byDepartment,
        byMeasure,
        byCategory,
        aiExecutiveSummary: aiReport.trim() || undefined,
        includeSignature: reportIncludeSignature,
        includeStamp: reportIncludeStamp,
        primarySigner: resolvedReportPrimarySigner,
        additionalSignatories: effectiveReportAdditionalSignatories,
      });
      onNotifyToast?.({
        title: 'Relatório PDF exportado',
        body: `${filename} transferido com os dados consolidados atuais (${periodLabel}).`,
        tone: 'success',
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível exportar o relatório consolidado em PDF.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            {dict.reports.title}
          </h1>
          {dict.reports.subtitle && (
            <p className="text-sm text-slate-500 mt-1">{dict.reports.subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {activeTab === 'compliance' && (
            <>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportConsolidatedPdf}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                {exportPdfLabel}
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                {dict.reports.exportExcel}
              </button>
              <button
                type="button"
                onClick={() => setDriveBackupOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {driveBackupLabel}
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerateAiReport}
                className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold rounded-lg disabled:opacity-75 whitespace-nowrap shrink-0 ${
                  hasAnyReportEngine
                    ? 'text-white bg-blue-900 hover:bg-blue-800'
                    : 'text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300'
                }`}
              >
                {generating ? (
                  <CircularProgressRing
                    percent={aiProgress?.percent ?? 10}
                    size={18}
                    strokeWidth={2.5}
                    tone="inverse"
                    showPercent={false}
                  />
                ) : !hasAnyReportEngine ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : isOfflineEngine ? (
                  <FileCheck2 className="w-3.5 h-3.5" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span className="tabular-nums">
                  {generating
                    ? `${dict.reports.generatingReport} (${aiProgress?.percent ?? 0}%)`
                    : generateExecBtnLabel}
                </span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setReportSignatoriesOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
              reportSignatoriesOpen
                ? 'bg-amber-100 text-amber-950 border-amber-300'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-blue-900" />
            Assinatura, Carimbo & Signatários ({1 + effectiveReportAdditionalSignatories.length})
          </button>
        </div>
      </div>

      {reportSignatoriesOpen && (
        <div className="rounded-xl overflow-hidden border border-slate-200 shadow-xs">
          <DocumentSignatoriesEditor
            company={company}
            defaultPrimaryLabel="Representante Legal"
            defaultPrimaryName={company.legalRepresentative || 'Representante Legal'}
            defaultPrimaryRole={company.legalRepresentativeRole || 'Direcção / Recursos Humanos'}
            primaryKey={reportPrimaryKey}
            onChangePrimaryKey={setReportPrimaryKey}
            additionalSignatories={effectiveReportAdditionalSignatories}
            onChangeAdditionalSignatories={(next) => {
              setReportAdditionalTouched(true);
              setReportAdditionalSignatories(next);
            }}
            includeSignature={reportIncludeSignature}
            onChangeIncludeSignature={setReportIncludeSignature}
            includeStamp={reportIncludeStamp}
            onChangeIncludeStamp={setReportIncludeStamp}
            onClose={() => setReportSignatoriesOpen(false)}
          />
        </div>
      )}

      {/* Report Category Tabs */}
      <VerticalTabsLayout
        orientation="horizontal"
        ariaLabel="Separadores de relatórios"
        activeTabId={activeTab}
        onSelectTab={(id) => setActiveTab(id as ReportsTab)}
        tabs={[
          {
            id: 'compliance',
            label: 'Resumo & Compliance',
            icon: BarChart3,
          },
          {
            id: 'atrasos',
            label: 'Atrasos',
            icon: Clock,
            count: attendanceRecords.filter((r) => r.recordType === 'atraso').length,
          },
          {
            id: 'faltas',
            label: 'Faltas',
            icon: UserX,
            count: attendanceRecords.filter((r) => r.recordType === 'falta').length,
          },
          {
            id: 'ferias',
            label: 'Férias',
            icon: Palmtree,
            count:
              attendanceRecords.filter((r) => r.recordType === 'ferias').length +
              hrDocuments.filter((d) => d.docType === 'guia_ferias').length,
          },
        ]}
      >

      {activeTab !== 'compliance' ? (
        <ReportsAttendanceTabs
          mode={activeTab}
          workspaceOwnerId={workspaceOwnerId}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail || ''}
          company={company}
          employees={employees}
          warnings={warnings}
          processes={processes}
          hrDocuments={hrDocuments}
          attendanceRecords={attendanceRecords}
          includeSignature={reportIncludeSignature}
          includeStamp={reportIncludeStamp}
          primarySigner={resolvedReportPrimarySigner}
          additionalSignatories={effectiveReportAdditionalSignatories}
          canPermanentlyDelete={canPermanentlyDelete}
          onNotifyToast={onNotifyToast}
        />
      ) : (
        <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'all', label: dict.reports.periodAll },
              { id: '30d', label: dict.reports.period30d },
              { id: '90d', label: dict.reports.period90d },
              { id: 'year', label: dict.reports.periodYear },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodFilter(tab.id as 'all' | '30d' | '90d' | 'year')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  periodFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <DateRangeFilter
            label="Intervalo:"
            from={dateFrom}
            to={dateTo}
            onFromChange={setDateFrom}
            onToChange={setDateTo}
            onClear={() => {
              setDateFrom('');
              setDateTo('');
            }}
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          aria-label={dict.common.department}
          className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
        >
          <option value="Todos">{dict.common.allDepartments}</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      {/* Summary Numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{dict.reports.kpiTotalOccurrences}</p>
          <p className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {filteredWarnings.length + filteredProcesses.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{dict.reports.kpiWarningsPeriod}</p>
          <p className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
            {filteredWarnings.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{dict.reports.kpiPdsPeriod}</p>
          <p className="text-2xl font-bold font-mono text-blue-900 mt-1 tabular-nums">
            {filteredProcesses.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{dict.reports.kpiDismissals}</p>
          <p className="text-2xl font-bold font-mono text-red-700 mt-1 tabular-nums">
            {
              filteredProcesses.filter((p) =>
                p.finalMeasure.toLowerCase().includes('despedimento')
              ).length
            }
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            {dict.reports.chartDeptTitle}
          </h2>
          <p className="text-xs text-slate-500 mb-4">{dict.reports.chartDeptSub}</p>
          {byDepartment.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              {dict.reports.chartDeptEmpty}
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byDepartment} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="departamento" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar
                    dataKey="advertencias"
                    name={dict.reports.seriesWarnings}
                    fill="#D97706"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="processos"
                    name={dict.reports.seriesProcesses}
                    fill="#1E3A8A"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            {dict.reports.chartMeasuresTitle}
          </h2>
          <p className="text-xs text-slate-500 mb-4">{dict.reports.chartMeasuresSub}</p>
          {byMeasure.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              {dict.reports.chartMeasuresEmpty}
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={byMeasure}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={72}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {byMeasure.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full space-y-1.5 mt-2">
                {byMeasure.map((m, idx) => (
                  <div key={m.name} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 truncate pr-2">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-sm mr-2 align-middle"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      {m.name}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {m.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Top Infraction Categories Table */}
      {byCategory.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              {dict.reports.topCategoriesTitle}
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {byCategory.map((item) => (
              <div
                key={item.categoria}
                className="px-5 py-3 flex items-center justify-between gap-4 text-sm"
              >
                <span className="text-slate-800">{item.categoria}</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {item.total}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Automated AI Executive Compliance Report */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {dict.reports.aiReportTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{dict.reports.aiReportSub}</p>
          </div>
          {aiReport && (
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg max-w-full overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setReportViewMode('preview')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md ${
                    reportViewMode === 'preview'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {dict.common.formattedPreview}
                </button>
                <button
                  type="button"
                  onClick={() => setReportViewMode('edit')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md ${
                    reportViewMode === 'edit'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {dict.common.editText}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPrintOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                {dict.processes.emitA4}
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {generating ? (
          <div className="bg-white border border-slate-200 rounded-xl">
            <DocumentGenerationProgress
              percent={aiProgress?.percent ?? 8}
              title={`A gerar Relatório Executivo — ${periodLabel}`}
              stage={aiProgress?.stage || 'A consolidar indicadores e conformidade Conforme Legislação Laboral Vigente...'}
              charCount={aiProgress?.charCount}
              onCancel={cancelActiveGeneration}
              cancelLabel={dict.common.cancel}
            />
          </div>
        ) : aiReport ? (
          reportViewMode === 'preview' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              <div className="flex items-center gap-3 pb-4 mb-5 border-b border-slate-200">
                {company.logoDataUrl && (
                  <img
                    src={company.logoDataUrl}
                    alt={company.companyName}
                    className="h-10 w-auto max-w-[120px] object-contain"
                  />
                )}
                <div>
                  <p className="text-sm font-bold text-slate-900">{company.companyName}</p>
                  <p className="text-xs text-slate-500">
                    {periodLabel} · {formatDatePt(todayIso())}
                  </p>
                </div>
              </div>
              <RichLegalText text={aiReport} />
            </div>
          ) : (
            <RichTextTextarea
              variant="full"
              rows={14}
              language={language}
              value={aiReport}
              onChange={(nextVal) => setAiReport(nextVal)}
            />
          )
        ) : (
          <div className="py-10 text-center">
            <p className="text-sm text-slate-600">{dict.reports.aiReportEmptyHint}</p>
          </div>
        )}
      </section>

      {filteredSettlements.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{dict.nav.fecho_contas}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {filteredSettlements.length}{' '}
                {language === 'en'
                  ? 'saved calculations in period'
                  : language === 'fr'
                  ? 'calculs enregistrés sur la période'
                  : language === 'es'
                  ? 'cálculos guardados en el período'
                  : 'cálculos guardados no período'}
              </p>
            </div>
            <span className="text-sm font-mono tabular-nums font-bold text-slate-900">
              {formatKwanza(totalSettlementsGross)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <SortableTh
                    label={dict.employees.colWorker}
                    sortKey="worker"
                    activeKey={settlementSort.key}
                    direction={settlementSort.dir}
                    onSort={(k) => setSettlementSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-5"
                  />
                  <SortableTh
                    label={dict.common.department}
                    sortKey="dept"
                    activeKey={settlementSort.key}
                    direction={settlementSort.dir}
                    onSort={(k) => setSettlementSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label={dict.common.date}
                    sortKey="date"
                    activeKey={settlementSort.key}
                    direction={settlementSort.dir}
                    onSort={(k) => setSettlementSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-2.5 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Total (Kz)"
                    sortKey="total"
                    activeKey={settlementSort.key}
                    direction={settlementSort.dir}
                    onSort={(k) => setSettlementSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-5 whitespace-nowrap"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSettlements.slice(0, 15).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 font-medium text-slate-900">
                      {s.employeeName}
                      {s.processCode ? (
                        <span className="text-slate-400 font-mono ml-2">{s.processCode}</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{s.employeeDepartment || '—'}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDatePt(s.cessationDate)}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatKwanza(s.totalGross)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
        </div>
      )}
      </VerticalTabsLayout>

      <DocumentPrintModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        language={language}
        documentTitle={`Relatório Executivo de Compliance — ${periodLabel}`}
        referenceCode={`REL-COMP-${todayIso().replace(/-/g, '')}`}
        issuedDate={todayIso()}
        content={aiReport}
        company={company}
        signerName={resolvedReportPrimarySigner?.name}
        signerRole={resolvedReportPrimarySigner?.role}
        signerSignatureUrl={resolvedReportPrimarySigner?.signatureDataUrl}
        includeWorkerReceipt={false}
        initialIncludeSignature={reportIncludeSignature}
        initialIncludeStamp={reportIncludeStamp}
        initialAdditionalSignatories={effectiveReportAdditionalSignatories}
      />

      <GoogleDriveSaveModal
        open={driveBackupOpen}
        onClose={() => setDriveBackupOpen(false)}
        language={language}
        companyName={company.companyName}
        userEmail={currentUserEmail}
        jobs={allDriveJobs}
        mode="bulk"
      />
    </div>
  );
});
