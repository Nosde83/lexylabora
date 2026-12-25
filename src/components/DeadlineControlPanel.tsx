import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Mail,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import type {
  AppLanguage,
  CompanySettings,
  DisciplinaryProcess,
  Employee,
  PdPhase,
} from '../types';
import { I18N, tEnum } from '../utils/i18n';
import {
  addCalendarDaysIso,
  addWorkingDaysIso,
  countCalendarDaysBetween,
  countWorkingDaysBetween,
  formatDatePt,
  getPhaseProgress,
  PD_PHASES,
  todayIso,
} from '../utils/lgtData';

type StageStatus = 'ok' | 'warning' | 'critical' | 'done' | 'pending';

interface StageAudit {
  step: string;
  phaseKey: Exclude<PdPhase, 'concluido'>;
  label: string;
  metric: string;
  detail: string;
  status: StageStatus;
}

interface ConclusionDeadlineInfo {
  tone: 'critical' | 'warning' | 'ok';
  headline: string;
  dateText: string;
  subnote: string;
}

interface ProcessDeadlineRow {
  process: DisciplinaryProcess;
  overall: 'critical' | 'warning' | 'ok';
  progressPct: number;
  currentPhaseStep: string;
  currentPhaseLabel: string;
  conclusionDeadline: ConclusionDeadlineInfo;
  stages: StageAudit[];
  urgentReason: string;
}

interface DeadlineControlPanelProps {
  language: AppLanguage;
  company: CompanySettings;
  processes: DisciplinaryProcess[];
  employees: Employee[];
  pushStatus?: 'unsupported' | 'default' | 'granted' | 'denied';
  pushEnabled?: boolean;
  onEnablePush?: () => void;
  onOpenProcess: (processId: string) => void;
  onNotifyProcess?: (
    proc: DisciplinaryProcess,
    summary: string,
    level: 'critical' | 'warning'
  ) => void;
}

export const DeadlineControlPanel = React.memo(function DeadlineControlPanel({
  language,
  company,
  processes,
  pushStatus = 'default',
  pushEnabled = false,
  onEnablePush,
  onOpenProcess,
  onNotifyProcess,
}: DeadlineControlPanelProps) {
  const dict = I18N[language];
  const [filter, setFilter] = useState<'all' | 'critical' | 'warning' | 'ok'>('all');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<SortState<'code' | 'employee' | 'phase' | 'deadline'>>({
    key: 'deadline',
    dir: 'asc',
  });

  const activeProcesses = useMemo(
    () => processes.filter((p) => p.status === 'Em Curso' || p.status === 'Suspenso'),
    [processes]
  );

  const rows = useMemo<ProcessDeadlineRow[]>(() => {
    const today = todayIso();
    const prescriptionLimit = company.prescriptionDays || 22;
    const minConvDays = company.convocationMinDays || 3;
    const maxDecisionDays = company.decisionMaxDays || 30;

    return activeProcesses
      .map((p): ProcessDeadlineRow => {
        const stages: StageAudit[] = [];
        let hasCritical = false;
        let hasWarning = false;
        let urgentReason = 'Todos os prazos da Legislação Laboral Vigente dentro do limite.';

        // Resolve Current Phase number & label
        const phaseMeta = PD_PHASES.find((ph) => ph.key === p.currentPhase);
        const currentPhaseStep =
          p.currentPhase === 'concluido'
            ? '06/06'
            : phaseMeta
              ? `0${phaseMeta.step}/06`
              : '01/06';
        const currentPhaseLabel =
          p.currentPhase === 'concluido'
            ? dict.processes.concludedPhase
            : dict.processes.phases[p.currentPhase]?.short || phaseMeta?.shortLabel || p.currentPhase;

        // 01. Despacho de Abertura (22 dias úteis desde conhecimento)
        const wDaysKnowledge = p.knowledgeDate
          ? countWorkingDaysBetween(p.knowledgeDate, today)
          : null;
        if (p.docAbertura?.trim()) {
          stages.push({
            step: '01',
            phaseKey: 'abertura',
            label: 'Abertura',
            metric: 'Emitido',
            detail: p.knowledgeDate
              ? `Conhec.: ${formatDatePt(p.knowledgeDate)}`
              : 'Despacho registado',
            status: 'done',
          });
        } else if (wDaysKnowledge !== null) {
          const remaining = prescriptionLimit - wDaysKnowledge;
          const st: StageStatus =
            remaining < 0 ? 'critical' : remaining <= 5 ? 'warning' : 'ok';
          if (st === 'critical') {
            hasCritical = true;
            urgentReason = `Abertura excedida (${wDaysKnowledge}/${prescriptionLimit}d úteis).`;
          } else if (st === 'warning') {
            hasWarning = true;
            urgentReason = `Abertura: restam ${remaining}d úteis de ${prescriptionLimit}.`;
          }
          stages.push({
            step: '01',
            phaseKey: 'abertura',
            label: 'Abertura',
            metric:
              remaining < 0
                ? `+${Math.abs(remaining)}d atraso`
                : `${wDaysKnowledge}/${prescriptionLimit}d úteis`,
            detail:
              remaining < 0 ? 'Prescrição excedida' : `Restam ${remaining}d úteis`,
            status: st,
          });
        } else {
          stages.push({
            step: '01',
            phaseKey: 'abertura',
            label: 'Abertura',
            metric: 'Pendente',
            detail: `Limite ${prescriptionLimit}d úteis`,
            status: 'pending',
          });
        }

        // 02. Convocatória e Nota de Culpa (mín. 3 dias úteis antes da entrevista)
        if (p.convocationDate && p.interviewDate) {
          const lead = countWorkingDaysBetween(p.convocationDate, p.interviewDate);
          if (lead !== null && lead < minConvDays) {
            hasCritical = true;
            urgentReason = `Convocatória com apenas ${lead}d úteis (mínimo ${minConvDays}d).`;
            stages.push({
              step: '02',
              phaseKey: 'convocatoria',
              label: 'Convocatória',
              metric: `${lead}d úteis`,
              detail: `Mín. legal: ${minConvDays}d`,
              status: 'critical',
            });
          } else {
            stages.push({
              step: '02',
              phaseKey: 'convocatoria',
              label: 'Convocatória',
              metric: `${lead ?? minConvDays}d úteis`,
              detail: p.docConvocatoria?.trim() ? 'Emitida · Conforme' : 'Datas conformes',
              status: p.docConvocatoria?.trim() ? 'done' : 'ok',
            });
          }
        } else if (p.docConvocatoria?.trim()) {
          stages.push({
            step: '02',
            phaseKey: 'convocatoria',
            label: 'Convocatória',
            metric: 'Emitida',
            detail: p.convocationDate ? formatDatePt(p.convocationDate) : 'Sem data entrevista',
            status: 'done',
          });
        } else {
          const needsAttention = Boolean(p.docAbertura?.trim());
          if (needsAttention && wDaysKnowledge !== null && wDaysKnowledge >= prescriptionLimit - 6) {
            hasWarning = true;
          }
          stages.push({
            step: '02',
            phaseKey: 'convocatoria',
            label: 'Convocatória',
            metric: 'Pendente',
            detail: `Anteced. ≥ ${minConvDays}d úteis`,
            status: needsAttention ? 'ok' : 'pending',
          });
        }

        // 03. Entrevista Disciplinar
        if (p.interviewDate) {
          const daysUntil = countCalendarDaysBetween(today, p.interviewDate);
          const hasOutcome = Boolean(p.docActa?.trim() || p.interviewNotes?.trim());
          if (daysUntil !== null && daysUntil < 0) {
            if (hasOutcome) {
              stages.push({
                step: '03',
                phaseKey: 'entrevista',
                label: 'Entrevista',
                metric: 'Realizada',
                detail: formatDatePt(p.interviewDate),
                status: 'done',
              });
            } else {
              hasWarning = true;
              if (!hasCritical) {
                urgentReason = `Entrevista de ${formatDatePt(p.interviewDate)} sem notas/acta registadas.`;
              }
              stages.push({
                step: '03',
                phaseKey: 'entrevista',
                label: 'Entrevista',
                metric: `${Math.abs(daysUntil)}d atrás`,
                detail: 'Registar notas',
                status: 'warning',
              });
            }
          } else if (daysUntil !== null && daysUntil <= 2) {
            hasWarning = true;
            if (!hasCritical) {
              urgentReason =
                daysUntil === 0
                  ? `Entrevista agendada para HOJE (${p.interviewTime || 'hora a confirmar'}).`
                  : `Entrevista em ${daysUntil} dia(s) (${formatDatePt(p.interviewDate)}).`;
            }
            stages.push({
              step: '03',
              phaseKey: 'entrevista',
              label: 'Entrevista',
              metric: daysUntil === 0 ? 'Hoje' : `Em ${daysUntil}d`,
              detail: formatDatePt(p.interviewDate),
              status: 'warning',
            });
          } else {
            stages.push({
              step: '03',
              phaseKey: 'entrevista',
              label: 'Entrevista',
              metric: daysUntil !== null ? `Em ${daysUntil}d` : 'Agendada',
              detail: formatDatePt(p.interviewDate),
              status: 'ok',
            });
          }
        } else {
          stages.push({
            step: '03',
            phaseKey: 'entrevista',
            label: 'Entrevista',
            metric: 'Por agendar',
            detail: 'Sem data definida',
            status: 'pending',
          });
        }

        // 04. Acta de Entrevista
        if (p.docActa?.trim()) {
          stages.push({
            step: '04',
            phaseKey: 'acta',
            label: 'Acta',
            metric: 'Emitida',
            detail: 'Audição documentada',
            status: 'done',
          });
        } else if (p.interviewDate && p.interviewDate <= today) {
          hasWarning = true;
          stages.push({
            step: '04',
            phaseKey: 'acta',
            label: 'Acta',
            metric: 'Pendente',
            detail: 'Emitir após audição',
            status: 'warning',
          });
        } else {
          stages.push({
            step: '04',
            phaseKey: 'acta',
            label: 'Acta',
            metric: 'Aguarda',
            detail: 'Após entrevista',
            status: 'pending',
          });
        }

        // 05. Relatório do Instrutor
        if (p.docRelatorio?.trim()) {
          stages.push({
            step: '05',
            phaseKey: 'relatorio',
            label: 'Relatório',
            metric: 'Emitido',
            detail: 'Proposta concluída',
            status: 'done',
          });
        } else if (p.docActa?.trim()) {
          stages.push({
            step: '05',
            phaseKey: 'relatorio',
            label: 'Relatório',
            metric: 'Em curso',
            detail: 'Pronto a redigir',
            status: 'ok',
          });
        } else {
          stages.push({
            step: '05',
            phaseKey: 'relatorio',
            label: 'Relatório',
            metric: 'Pendente',
            detail: 'Após acta',
            status: 'pending',
          });
        }

        // 06. Decisão Final (máx. 30 dias corridos após entrevista)
        if (p.docDecisao?.trim() && p.decisionDate) {
          const used = p.interviewDate
            ? countCalendarDaysBetween(p.interviewDate, p.decisionDate)
            : null;
          const over = used !== null && used > maxDecisionDays;
          if (over) {
            hasCritical = true;
            urgentReason = `Decisão emitida fora do prazo (${used}/${maxDecisionDays}d corridos).`;
          }
          stages.push({
            step: '06',
            phaseKey: 'decisao',
            label: 'Decisão Final',
            metric: used !== null ? `${used}/${maxDecisionDays}d` : 'Emitida',
            detail: over ? 'Acima dos 30 dias' : formatDatePt(p.decisionDate),
            status: over ? 'critical' : 'done',
          });
        } else if (p.interviewDate && p.interviewDate <= today) {
          const elapsed = countCalendarDaysBetween(p.interviewDate, today) ?? 0;
          const remaining = maxDecisionDays - elapsed;
          const st: StageStatus =
            remaining < 0 ? 'critical' : remaining <= 7 ? 'warning' : 'ok';
          if (st === 'critical') {
            hasCritical = true;
            urgentReason = `Prazo de Decisão Final excedido (${elapsed}/${maxDecisionDays}d corridos).`;
          } else if (st === 'warning') {
            hasWarning = true;
            urgentReason = `Decisão Final: restam ${remaining} dia(s) corridos.`;
          }
          stages.push({
            step: '06',
            phaseKey: 'decisao',
            label: 'Decisão Final',
            metric:
              remaining < 0
                ? `+${Math.abs(remaining)}d atraso`
                : `Restam ${remaining}d`,
            detail: `${elapsed}/${maxDecisionDays}d corridos`,
            status: st,
          });
        } else {
          stages.push({
            step: '06',
            phaseKey: 'decisao',
            label: 'Decisão Final',
            metric: `Máx. ${maxDecisionDays}d`,
            detail: 'Conta após entrevista',
            status: 'pending',
          });
        }

        // Dedicated statutory deadline to conclude the disciplinary process
        let conclusionDeadline: ConclusionDeadlineInfo;
        if (p.interviewDate) {
          const conclusionIso = addCalendarDaysIso(p.interviewDate, maxDecisionDays);
          const daysRemaining = conclusionIso
            ? countCalendarDaysBetween(today, conclusionIso)
            : null;
          const interviewPastOrToday = p.interviewDate <= today;
          if (daysRemaining !== null && daysRemaining < 0) {
            conclusionDeadline = {
              tone: 'critical',
              headline: `Prazo excedido (+${Math.abs(daysRemaining)} dia${Math.abs(daysRemaining) === 1 ? '' : 's'})`,
              dateText: conclusionIso ? `Limite era ${formatDatePt(conclusionIso)}` : 'Prazo vencido',
              subnote: `Máx. ${maxDecisionDays} dias corridos após entrevista (${formatDatePt(p.interviewDate)})`,
            };
          } else if (daysRemaining === 0) {
            conclusionDeadline = {
              tone: 'critical',
              headline: 'Vence HOJE',
              dateText: conclusionIso ? `Concluir até ${formatDatePt(conclusionIso)}` : 'Hoje',
              subnote: `Último dia dos ${maxDecisionDays} dias corridos após entrevista`,
            };
          } else if (daysRemaining !== null && daysRemaining <= 7) {
            conclusionDeadline = {
              tone: 'warning',
              headline: `Restam ${daysRemaining} dia${daysRemaining === 1 ? '' : 's'} corrido${daysRemaining === 1 ? '' : 's'}`,
              dateText: conclusionIso ? `Concluir até ${formatDatePt(conclusionIso)}` : 'Prazo próximo',
              subnote: `${maxDecisionDays}d após entrevista (${formatDatePt(p.interviewDate)})`,
            };
          } else {
            conclusionDeadline = {
              tone: 'ok',
              headline:
                daysRemaining !== null
                  ? `Restam ${daysRemaining} dias corridos`
                  : `Máx. ${maxDecisionDays} dias após entrevista`,
              dateText: conclusionIso ? `Concluir até ${formatDatePt(conclusionIso)}` : 'Em prazo',
              subnote: interviewPastOrToday
                ? `${maxDecisionDays}d após entrevista (${formatDatePt(p.interviewDate)})`
                : `Entrevista agendada: ${formatDatePt(p.interviewDate)} (+${maxDecisionDays}d)`,
            };
          }
        } else if (!p.docAbertura?.trim() && p.knowledgeDate) {
          const openDeadlineIso = addWorkingDaysIso(p.knowledgeDate, prescriptionLimit);
          const wRemaining =
            wDaysKnowledge !== null ? prescriptionLimit - wDaysKnowledge : null;
          if (wRemaining !== null && wRemaining < 0) {
            conclusionDeadline = {
              tone: 'critical',
              headline: `Abertura excedida (+${Math.abs(wRemaining)}d úteis)`,
              dateText: openDeadlineIso ? `Instaurar até ${formatDatePt(openDeadlineIso)}` : 'Prescrição',
              subnote: `Após entrevista: máx. ${maxDecisionDays} dias corridos para concluir`,
            };
          } else if (wRemaining !== null && wRemaining <= 5) {
            conclusionDeadline = {
              tone: 'warning',
              headline: `${wRemaining}d úteis p/ instaurar`,
              dateText: openDeadlineIso ? `Abertura até ${formatDatePt(openDeadlineIso)}` : 'Prazo próximo',
              subnote: `Depois +${maxDecisionDays}d corridos após entrevista para concluir`,
            };
          } else {
            conclusionDeadline = {
              tone: 'ok',
              headline:
                wRemaining !== null
                  ? `${wRemaining}d úteis p/ instaurar`
                  : `Até ${prescriptionLimit}d úteis p/ abrir`,
              dateText: openDeadlineIso ? `Abertura até ${formatDatePt(openDeadlineIso)}` : 'Em prazo',
              subnote: `Conclusão: até ${maxDecisionDays} dias corridos após entrevista`,
            };
          }
        } else {
          conclusionDeadline = {
            tone: 'ok',
            headline: `Máx. ${maxDecisionDays} dias após entrevista`,
            dateText: 'Agendar entrevista',
            subnote: `Convocatória com mín. ${minConvDays}d úteis de antecedência`,
          };
        }

        const overall: 'critical' | 'warning' | 'ok' = hasCritical
          ? 'critical'
          : hasWarning
            ? 'warning'
            : 'ok';

        return {
          process: p,
          overall,
          progressPct: getPhaseProgress(p.currentPhase),
          currentPhaseStep,
          currentPhaseLabel,
          conclusionDeadline,
          stages,
          urgentReason,
        };
      })
      .sort((a, b) => {
        const rank = { critical: 0, warning: 1, ok: 2 };
        return rank[a.overall] - rank[b.overall];
      });
  }, [
    activeProcesses,
    company.prescriptionDays,
    company.convocationMinDays,
    company.decisionMaxDays,
    dict.processes.concludedPhase,
    dict.processes.phases,
  ]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      critical: rows.filter((r) => r.overall === 'critical').length,
      warning: rows.filter((r) => r.overall === 'warning').length,
      ok: rows.filter((r) => r.overall === 'ok').length,
    }),
    [rows]
  );

  const deadlineDepartments = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.process.employeeDepartment?.trim()) set.add(r.process.employeeDepartment.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [rows]);

  const hasExtraFilters =
    Boolean(search.trim()) || deptFilter !== 'all' || Boolean(dateFrom) || Boolean(dateTo);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (filter !== 'all' && r.overall !== filter) return false;
      if (deptFilter !== 'all' && (r.process.employeeDepartment || '').trim() !== deptFilter) {
        return false;
      }
      if (!matchesDateRange(r.process.knowledgeDate || r.process.infractionDate, dateFrom, dateTo)) {
        return false;
      }
      if (!q) return true;
      return (
        r.process.code.toLowerCase().includes(q) ||
        r.process.employeeName.toLowerCase().includes(q) ||
        (r.process.instructorName || '').toLowerCase().includes(q) ||
        r.currentPhaseLabel.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, sort, (r, key) => {
      switch (key) {
        case 'code':
          return r.process.code;
        case 'employee':
          return r.process.employeeName;
        case 'phase':
          return r.progressPct;
        case 'deadline': {
          const rank: Record<string, number> = { critical: 0, warning: 1, ok: 2 };
          return `${rank[r.overall] ?? 9}-${r.conclusionDeadline.dateText || ''}`;
        }
      }
    });
  }, [rows, filter, search, deptFilter, dateFrom, dateTo, sort]);

  const stageToneStyles: Record<StageStatus, { border: string; metric: string; dot: string }> = {
    critical: {
      border: 'border-red-200 bg-red-50/60 hover:border-red-300',
      metric: 'text-red-700',
      dot: 'text-red-600',
    },
    warning: {
      border: 'border-amber-200 bg-amber-50/50 hover:border-amber-300',
      metric: 'text-amber-800',
      dot: 'text-amber-600',
    },
    done: {
      border: 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-300',
      metric: 'text-emerald-700',
      dot: 'text-emerald-600',
    },
    ok: {
      border: 'border-slate-200 bg-white hover:border-blue-300',
      metric: 'text-blue-900',
      dot: 'text-blue-700',
    },
    pending: {
      border: 'border-slate-200/80 bg-slate-50/50 hover:border-slate-300',
      metric: 'text-slate-500',
      dot: 'text-slate-400',
    },
  };

  const titleText =
    language === 'en'
      ? 'Active Disciplinary Proceedings, Current Phase & Conclusion Deadlines'
      : language === 'fr'
        ? 'Procédures Disciplinaires en Cours, Phase Actuelle et Délai de Clôture'
        : language === 'es'
          ? 'Expedientes Disciplinarios en Curso, Fase Actual y Plazo de Conclusión'
          : 'Processos Disciplinares em Curso, Fase Actual e Prazo para Conclusão';

  const subText =
    language === 'en'
      ? 'Live tracking of active proceedings, current phase, statutory conclusion deadline, and all 6 stages'
      : language === 'fr'
        ? 'Suivi en temps réel des dossiers actifs, de la phase actuelle, du délai de clôture et des 6 étapes légales'
        : language === 'es'
          ? 'Seguimiento en tiempo real de expedientes activos, fase actual, plazo de conclusión y las 6 etapas legales'
          : 'Acompanhamento dos processos em curso, fase actual e prazo legal para conclusão conforme Legislação Laboral Vigente';

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-900 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">{titleText}</h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{subText}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {/* Quick Push Alert Control */}
          {pushStatus !== 'unsupported' && (
            <div className="inline-flex items-center gap-1.5">
              {pushEnabled && pushStatus === 'granted' ? (
                <button
                  type="button"
                  onClick={onEnablePush}
                  title="Clique para pausar alertas Push"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  <BellRing className="w-3.5 h-3.5 text-emerald-700" />
                  Alertas Push Activos
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onEnablePush}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Activar Alertas Push
                </button>
              )}
            </div>
          )}

          {/* Filter Tabs */}
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg max-w-full overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Todos', count: counts.all },
                { id: 'critical', label: 'Críticos', count: counts.critical },
                { id: 'warning', label: 'Atenção', count: counts.warning },
                { id: 'ok', label: 'Em Dia', count: counts.ok },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Extra Search, Department & Date Filters */}
      {rows.length > 0 && (
        <div className="px-5 py-2.5 bg-slate-50/60 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar processo, arguido ou instrutor..."
                className="w-full h-8 pl-8 pr-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            {deadlineDepartments.length > 0 && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-900"
              >
                <option value="all">Todos os departamentos</option>
                {deadlineDepartments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
            <DateRangeFilter
              label="Conhecimento:"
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
          {hasExtraFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDeptFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-200/60"
            >
              <RotateCcw className="w-3 h-3" />
              Limpar
            </button>
          )}
        </div>
      )}

      {/* Body */}
      {rows.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <ShieldCheck className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-900">
            Sem processos disciplinares em curso neste momento
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Assim que instaurar um processo disciplinar, a fase actual, o prazo para conclusão e todas as 6 etapas da Legislação Laboral Vigente aparecerão aqui.
          </p>
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="px-6 py-8 text-center text-xs text-slate-500">
          Nenhum processo disciplinar neste estado de prazo.
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {/* Executive Summary Table: Active Processes, Current Phase & Conclusion Deadline */}
          <div className="overflow-x-auto bg-slate-50/40">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <SortableTh
                    label="Processo"
                    sortKey="code"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-2.5 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Trabalhador Arguido"
                    sortKey="employee"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-4 min-w-[240px] whitespace-nowrap"
                  />
                  <SortableTh
                    label="Fase Actual"
                    sortKey="phase"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-2.5 px-4 min-w-[190px] whitespace-nowrap"
                  />
                  <SortableTh
                    label="Prazo para Concluir o Processo"
                    sortKey="deadline"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-4 min-w-[240px] whitespace-nowrap"
                  />
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Acções</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-xs bg-white">
                {visibleRows.map(
                  ({
                    process: proc,
                    overall,
                    progressPct,
                    currentPhaseStep,
                    currentPhaseLabel,
                    conclusionDeadline,
                    urgentReason,
                  }) => (
                    <tr
                      key={`summary-${proc.id}`}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <p className="font-mono font-bold text-blue-900 tabular-nums">{proc.code}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {tEnum(language, 'pdStatus', proc.status)}
                        </p>
                      </td>
                      <td className="py-3 px-4 align-top min-w-[240px]">
                        <p className="font-semibold text-slate-900 text-sm whitespace-nowrap">
                          {proc.employeeName}
                        </p>
                        <p className="text-[11px] text-slate-500 whitespace-nowrap mt-0.5">
                          {proc.employeeDepartment || 'Sem departamento'} · Instrutor:{' '}
                          <span className="font-medium text-slate-700">{proc.instructorName}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 align-top min-w-[190px]">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-blue-900 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded tabular-nums shrink-0">
                            {currentPhaseStep}
                          </span>
                          <span className="font-semibold text-slate-900 whitespace-nowrap">
                            {currentPhaseLabel}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1.5 w-24 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-900 rounded-full"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {progressPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top min-w-[240px]">
                        <div
                          className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${
                            conclusionDeadline.tone === 'critical'
                              ? 'text-red-700'
                              : conclusionDeadline.tone === 'warning'
                                ? 'text-amber-800'
                                : 'text-emerald-700'
                          }`}
                        >
                          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                          <span>{conclusionDeadline.dateText}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono tabular-nums">
                            {conclusionDeadline.headline}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {conclusionDeadline.subnote}
                        </p>
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onNotifyProcess && (
                            <button
                              type="button"
                              onClick={() =>
                                onNotifyProcess(
                                  proc,
                                  `${currentPhaseStep} ${currentPhaseLabel} — ${conclusionDeadline.dateText} (${conclusionDeadline.headline}). ${urgentReason}`,
                                  overall === 'critical' ? 'critical' : 'warning'
                                )
                              }
                              title="Enviar lembrete por Gmail"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                            >
                              <Mail className="w-3.5 h-3.5 text-slate-500" />
                              Notificar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenProcess(proc.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                          >
                            Abrir PD
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>

          {/* Detailed 6-Stage Statutory Track per Active Process */}
          {visibleRows.map(
            ({
              process: proc,
              overall,
              progressPct,
              currentPhaseStep,
              currentPhaseLabel,
              conclusionDeadline,
              stages,
              urgentReason,
            }) => (
              <div key={proc.id} className="p-4 sm:p-5 space-y-3">
                {/* Row Top Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-xs font-bold text-blue-900 tabular-nums">
                        {proc.code}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {proc.employeeName}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-md">
                        Fase {currentPhaseStep} · {currentPhaseLabel}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                          conclusionDeadline.tone === 'critical'
                            ? 'text-red-800 bg-red-50 border-red-200'
                            : conclusionDeadline.tone === 'warning'
                              ? 'text-amber-900 bg-amber-50 border-amber-200'
                              : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                        }`}
                      >
                        <CalendarClock className="w-3 h-3 shrink-0" />
                        {conclusionDeadline.dateText} ({conclusionDeadline.headline})
                      </span>
                    </div>
                    <p
                      className={`text-xs mt-1 flex items-center gap-1.5 ${
                        overall === 'critical'
                          ? 'text-red-700 font-medium'
                          : overall === 'warning'
                            ? 'text-amber-800 font-medium'
                            : 'text-emerald-700'
                      }`}
                    >
                      {overall === 'critical' ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      ) : overall === 'warning' ? (
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{urgentReason}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {progressPct}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenProcess(proc.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
                    >
                      Abrir PD
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 6-Stage Deadline Track */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {stages.map((st) => {
                    const tone = stageToneStyles[st.status];
                    const isCurrentPhase = proc.currentPhase === st.phaseKey;
                    return (
                      <button
                        key={st.step}
                        type="button"
                        onClick={() => onOpenProcess(proc.id)}
                        className={`text-left px-3 py-2 rounded-lg border transition-colors ${tone.border} ${
                          isCurrentPhase ? 'ring-2 ring-blue-900/30 border-blue-900/50' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px] font-mono text-slate-500 tabular-nums">
                          <span>
                            {st.step}
                            {isCurrentPhase ? ' · Actual' : ''}
                          </span>
                          {st.status === 'done' ? (
                            <CheckCircle2 className={`w-3.5 h-3.5 ${tone.dot}`} />
                          ) : st.status === 'critical' ? (
                            <AlertTriangle className={`w-3.5 h-3.5 ${tone.dot}`} />
                          ) : st.status === 'warning' ? (
                            <Clock className={`w-3.5 h-3.5 ${tone.dot}`} />
                          ) : null}
                        </div>
                        <p className="text-xs font-semibold text-slate-800 mt-0.5 truncate">
                          {st.label}
                        </p>
                        <p className={`text-xs font-mono font-bold mt-1 tabular-nums ${tone.metric}`}>
                          {st.metric}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{st.detail}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
});
