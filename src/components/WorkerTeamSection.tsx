import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BellRing,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  Eye,
  Loader2,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Star,
  Target,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  EVALUATION_RESPONSE_STATUS_LABELS,
  SALES_TARGET_OUTCOME_LABELS,
  SALES_TARGET_PERIOD_LABELS,
  SALES_TARGET_STATUS_LABELS,
  WORKER_TASK_CATEGORIES,
  WORKER_TASK_PRIORITIES,
  WORKER_TASK_REMINDER_OPTIONS,
  WORKER_TASK_STATUS_LABELS,
  type SalesTargetOutcome,
  type SalesTargetPeriodType,
  type SalesTargetRecord,
  type WorkerPortalProfile,
  type WorkerTaskCategory,
  type WorkerTaskPriority,
  type WorkerTaskRecord,
  type WorkerTaskStatus,
  type WorkerTeamMemberRef,
} from '../types';
import { formatDatePt, todayIso } from '../utils/lgtData';
import { computeTaskDeadlineStatus } from '../utils/workerNotificationEngine';
import {
  computeSalesTargetOutcome,
  createSalesTargetByManager,
  createTeamTaskByManager,
  deleteSalesTargetByManager,
  deleteTeamTaskByManager,
  evaluateSalesTargetByManager,
  evaluateTeamTaskByManager,
  getDefaultReminderThresholdDays,
  recordSalesTargetDisobedienceByManager,
  recordTaskDisobedienceByManager,
  reviewTeamSelfTaskApprovalByManager,
  sendTeamTaskDeadlineReminderByManager,
  updateTeamTaskByManager,
} from '../utils/workerPortalService';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { FloatingActionButton } from './FloatingActionButton';
import { Modal } from './Modal';

interface WorkerTeamSectionProps {
  profile: WorkerPortalProfile;
  teamMembers: WorkerTeamMemberRef[];
  teamTasks: WorkerTaskRecord[];
  salesTargets?: SalesTargetRecord[];
  loading: boolean;
  accentColor?: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type TeamSubTab = 'tarefas' | 'metas' | 'membros';
type TeamTaskStatusFilter =
  | 'todas'
  | 'aguarda_aprovacao'
  | 'aguarda_aceitacao'
  | 'em_curso'
  | 'concluida'
  | 'avaliada'
  | 'recusada'
  | 'atrasadas'
  | 'apagadas';

type TeamTaskSort = 'acao' | 'prazo' | 'recentes' | 'membro';

const STAR_LABELS: Record<number, string> = {
  1: 'Insuficiente',
  2: 'Abaixo do esperado',
  3: 'Satisfatório',
  4: 'Muito Bom',
  5: 'Excelente',
};

const STATUS_ACTION_ORDER: Record<WorkerTaskStatus, number> = {
  aguarda_aprovacao: 1,
  concluida: 2,
  aguarda_aceitacao: 3,
  em_curso: 4,
  recusada: 5,
  avaliada: 6,
  cancelada: 7,
};

function defaultDueDateIso(daysAhead = 5): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

function formatDateTimePt(iso: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-AO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16);
  }
}

function getStatusBadgeClasses(status: WorkerTaskStatus): string {
  switch (status) {
    case 'aguarda_aprovacao':
      return 'bg-violet-50 text-violet-800 border-violet-200';
    case 'aguarda_aceitacao':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'em_curso':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'concluida':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'avaliada':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'recusada':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'cancelada':
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function getPriorityBadgeClasses(priority: WorkerTaskPriority): string {
  switch (priority) {
    case 'Urgente':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'Alta':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function formatSalesMoney(value: number, currency = 'AOA'): string {
  const num = Number.isFinite(value) ? value : 0;
  return `${num.toLocaleString('pt-AO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${currency || 'AOA'}`;
}

function getSalesOutcomeBadgeClasses(outcome: SalesTargetOutcome): string {
  switch (outcome) {
    case 'superada':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'atingida':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'parcial':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'nao_atingida':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function getSalesOutcomePointsLabel(outcome: SalesTargetOutcome): string {
  switch (outcome) {
    case 'superada':
      return '+6 pts na gamificação';
    case 'atingida':
      return '+4 pts na gamificação';
    case 'parcial':
      return '+1 pt na gamificação';
    case 'nao_atingida':
      return '-4 pts na gamificação';
    default:
      return 'Por avaliar';
  }
}

export const WorkerTeamSection: React.FC<WorkerTeamSectionProps> = ({
  profile,
  teamMembers,
  teamTasks,
  salesTargets = [],
  loading,
  accentColor,
  onNotice,
  onError,
}) => {
  const today = todayIso();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [subTab, setSubTab] = useState<TeamSubTab>('tarefas');

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [memberFilter, setMemberFilter] = useState<string>('todos');
  const [statusFilter, setStatusFilter] = useState<TeamTaskStatusFilter>('todas');
  const [priorityFilter, setPriorityFilter] = useState<'Todas' | WorkerTaskPriority>('Todas');
  const [sortBy, setSortBy] = useState<TeamTaskSort>('acao');

  // Inline busy state (approve)
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  // Create / Edit Task Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkerTaskRecord | null>(null);
  const [formMemberId, setFormMemberId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState<WorkerTaskCategory>('Operacional');
  const [formPriority, setFormPriority] = useState<WorkerTaskPriority>('Normal');
  const [formDueDate, setFormDueDate] = useState(() => defaultDueDateIso(5));
  const [formThresholdDays, setFormThresholdDays] = useState<number>(1);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Reject self-task approval modal
  const [rejectApprovalTarget, setRejectApprovalTarget] = useState<WorkerTaskRecord | null>(null);
  const [rejectApprovalReason, setRejectApprovalReason] = useState('');
  const [rejectApprovalSaving, setRejectApprovalSaving] = useState(false);
  const [rejectApprovalError, setRejectApprovalError] = useState('');

  // Evaluate concluded task modal
  const [evaluateTarget, setEvaluateTarget] = useState<WorkerTaskRecord | null>(null);
  const [evalStars, setEvalStars] = useState<number>(5);
  const [evalNote, setEvalNote] = useState('');
  const [evalSaving, setEvalSaving] = useState(false);
  const [evalError, setEvalError] = useState('');

  // Manual deadline reminder modal
  const [reminderTarget, setReminderTarget] = useState<WorkerTaskRecord | null>(null);
  const [reminderMessage, setReminderMessage] = useState('');
  const [reminderSaving, setReminderSaving] = useState(false);
  const [reminderError, setReminderError] = useState('');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<WorkerTaskRecord | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  // Details audit modal
  const [detailTarget, setDetailTarget] = useState<WorkerTaskRecord | null>(null);

  // Sales Targets (Metas de Venda Periódicas)
  const [salesMemberFilter, setSalesMemberFilter] = useState<string>('todos');
  const [salesStatusFilter, setSalesStatusFilter] = useState<
    'todas' | 'em_curso' | 'avaliada' | 'apagadas'
  >('todas');
  const [salesModalOpen, setSalesModalOpen] = useState(false);
  const [salesMemberId, setSalesMemberId] = useState('');
  const [salesTitle, setSalesTitle] = useState('');
  const [salesPeriodType, setSalesPeriodType] = useState<SalesTargetPeriodType>('mensal');
  const [salesPeriodLabel, setSalesPeriodLabel] = useState('');
  const [salesStartDate, setSalesStartDate] = useState(() => todayIso());
  const [salesEndDate, setSalesEndDate] = useState(() => defaultDueDateIso(30));
  const [salesTargetAmount, setSalesTargetAmount] = useState('');
  const [salesCurrency, setSalesCurrency] = useState('AOA');
  const [salesNotes, setSalesNotes] = useState('');
  const [salesSaving, setSalesSaving] = useState(false);
  const [salesError, setSalesError] = useState('');

  const [evalSalesTarget, setEvalSalesTarget] = useState<SalesTargetRecord | null>(null);
  const [evalSalesAchieved, setEvalSalesAchieved] = useState('');
  const [evalSalesNote, setEvalSalesNote] = useState('');
  const [evalSalesSaving, setEvalSalesSaving] = useState(false);
  const [evalSalesError, setEvalSalesError] = useState('');

  const [deleteSalesTarget, setDeleteSalesTarget] = useState<SalesTargetRecord | null>(null);
  const [deleteSalesSaving, setDeleteSalesSaving] = useState(false);

  // LGT Disobedience modal (shared for task or sales target)
  const [disobTarget, setDisobTarget] = useState<
    | { kind: 'task'; task: WorkerTaskRecord }
    | { kind: 'sales'; target: SalesTargetRecord }
    | null
  >(null);
  const [disobNote, setDisobNote] = useState('');
  const [disobSaving, setDisobSaving] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const activeMembers = useMemo(
    () =>
      teamMembers
        .filter((m) => m.portalActive && Boolean(m.portalKey))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt')),
    [teamMembers]
  );

  const salesEligibleMembers = useMemo(
    () => activeMembers.filter((m) => Boolean(m.hasSalesTarget)),
    [activeMembers]
  );

  const sortedMembers = useMemo(
    () => [...teamMembers].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt')),
    [teamMembers]
  );

  const deletedSalesTargetsCount = useMemo(
    () => salesTargets.filter((t) => t.status !== 'cancelada' && Boolean(t.deletedAtIso)).length,
    [salesTargets]
  );

  const filteredSalesTargets = useMemo(() => {
    return [...salesTargets]
      .filter((t) => t.status !== 'cancelada')
      .filter((t) => (salesMemberFilter === 'todos' ? true : t.employeeId === salesMemberFilter))
      .filter((t) => {
        const isDeleted = Boolean(t.deletedAtIso);
        if (salesStatusFilter === 'apagadas') return isDeleted;
        if (salesStatusFilter === 'em_curso') {
          return !isDeleted && (t.status === 'em_curso' || t.status === 'aguarda_avaliacao');
        }
        if (salesStatusFilter === 'avaliada') {
          return !isDeleted && t.status === 'avaliada';
        }
        return true;
      })
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [salesTargets, salesMemberFilter, salesStatusFilter]);

  const evalSalesPreview = useMemo(() => {
    if (!evalSalesTarget) return null;
    const val = Number(evalSalesAchieved.replace(',', '.'));
    if (!Number.isFinite(val) || val < 0) return null;
    return computeSalesTargetOutcome(evalSalesTarget.targetAmount, val);
  }, [evalSalesTarget, evalSalesAchieved]);

  // KPI metrics
  const kpis = useMemo(() => {
    const nowDate = new Date(nowMs);
    let pendingApproval = 0;
    let awaitingEvaluation = 0;
    let inExecution = 0;
    let overdueOrNear = 0;
    let evaluatedStarsSum = 0;
    let evaluatedCount = 0;
    let deleted = 0;

    for (const t of teamTasks) {
      if (t.deletedAtIso) {
        deleted += 1;
        continue;
      }
      if (t.status === 'aguarda_aprovacao') pendingApproval += 1;
      if (t.status === 'concluida') awaitingEvaluation += 1;
      if (t.status === 'em_curso' || t.status === 'aguarda_aceitacao') inExecution += 1;
      if (t.status === 'avaliada' && t.evaluationStars > 0) {
        evaluatedStarsSum += t.evaluationStars;
        evaluatedCount += 1;
      }
      const ds = computeTaskDeadlineStatus(t, nowDate);
      if (ds.state === 'overdue' || ds.state === 'due_today' || ds.state === 'within_threshold') {
        overdueOrNear += 1;
      }
    }

    return {
      totalMembers: teamMembers.length,
      activePortals: activeMembers.length,
      pendingApproval,
      awaitingEvaluation,
      needsManagerAction: pendingApproval + awaitingEvaluation,
      inExecution,
      overdueOrNear,
      avgStars:
        evaluatedCount > 0 ? Math.round((evaluatedStarsSum / evaluatedCount) * 10) / 10 : 0,
      evaluatedCount,
      deleted,
    };
  }, [teamMembers.length, activeMembers.length, teamTasks, nowMs]);

  // Per-member analytics
  const memberStatsMap = useMemo(() => {
    const nowDate = new Date(nowMs);
    const map = new Map<
      string,
      {
        total: number;
        active: number;
        pendingApproval: number;
        awaitingEval: number;
        completed: number;
        overdue: number;
        avgStars: number;
        evalCount: number;
      }
    >();
    for (const m of teamMembers) {
      map.set(m.employeeId, {
        total: 0,
        active: 0,
        pendingApproval: 0,
        awaitingEval: 0,
        completed: 0,
        overdue: 0,
        avgStars: 0,
        evalCount: 0,
      });
    }
    const starsSum = new Map<string, number>();
    for (const t of teamTasks) {
      if (t.deletedAtIso) continue;
      const s = map.get(t.employeeId);
      if (!s) continue;
      s.total += 1;
      if (t.status === 'em_curso' || t.status === 'aguarda_aceitacao') s.active += 1;
      if (t.status === 'aguarda_aprovacao') s.pendingApproval += 1;
      if (t.status === 'concluida') s.awaitingEval += 1;
      if (t.status === 'concluida' || t.status === 'avaliada') s.completed += 1;
      if (t.status === 'avaliada' && t.evaluationStars > 0) {
        s.evalCount += 1;
        starsSum.set(t.employeeId, (starsSum.get(t.employeeId) || 0) + t.evaluationStars);
      }
      const ds = computeTaskDeadlineStatus(t, nowDate);
      if (ds.state === 'overdue') s.overdue += 1;
    }
    for (const [empId, s] of map.entries()) {
      if (s.evalCount > 0) {
        s.avgStars = Math.round(((starsSum.get(empId) || 0) / s.evalCount) * 10) / 10;
      }
    }
    return map;
  }, [teamMembers, teamTasks, nowMs]);

  // Filtered & sorted tasks
  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const nowDate = new Date(nowMs);
    const list = teamTasks.filter((t) => {
      const isDeleted = Boolean(t.deletedAtIso);
      if (memberFilter !== 'todos' && t.employeeId !== memberFilter) return false;
      if (priorityFilter !== 'Todas' && t.priority !== priorityFilter) return false;
      if (statusFilter === 'apagadas') {
        if (!isDeleted) return false;
      } else if (statusFilter === 'atrasadas') {
        if (isDeleted) return false;
        const ds = computeTaskDeadlineStatus(t, nowDate);
        if (ds.state !== 'overdue' && ds.state !== 'due_today' && ds.state !== 'within_threshold') {
          return false;
        }
      } else if (statusFilter === 'recusada') {
        if (isDeleted || (t.status !== 'recusada' && t.status !== 'cancelada')) return false;
      } else if (statusFilter !== 'todas') {
        if (isDeleted || t.status !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.assigneeName.toLowerCase().includes(q) ||
        t.assigneeMec.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.deletionReason || '').toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      if (sortBy === 'prazo') {
        return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
      }
      if (sortBy === 'recentes') {
        return (b.assignedAtIso || '').localeCompare(a.assignedAtIso || '');
      }
      if (sortBy === 'membro') {
        const cmp = a.assigneeName.localeCompare(b.assigneeName, 'pt');
        return cmp !== 0 ? cmp : (a.dueDate || '').localeCompare(b.dueDate || '');
      }
      // Default: priority action order first, then nearest dueDate
      const oa = STATUS_ACTION_ORDER[a.status] ?? 9;
      const ob = STATUS_ACTION_ORDER[b.status] ?? 9;
      if (oa !== ob) return oa - ob;
      return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
    });
  }, [teamTasks, memberFilter, priorityFilter, statusFilter, search, sortBy, nowMs]);

  const openCreateModal = (preselectedMemberId?: string) => {
    setEditingTask(null);
    const defaultId =
      preselectedMemberId && activeMembers.some((m) => m.employeeId === preselectedMemberId)
        ? preselectedMemberId
        : activeMembers[0]?.employeeId || '';
    setFormMemberId(defaultId);
    setFormTitle('');
    setFormDescription('');
    setFormCategory('Operacional');
    setFormPriority('Normal');
    setFormDueDate(defaultDueDateIso(5));
    setFormThresholdDays(getDefaultReminderThresholdDays('Normal'));
    setFormError('');
    setEditorOpen(true);
  };

  const openEditModal = (task: WorkerTaskRecord) => {
    setEditingTask(task);
    setFormMemberId(task.employeeId);
    setFormTitle(task.title);
    setFormDescription(task.description);
    setFormCategory(task.category);
    setFormPriority(task.priority);
    setFormDueDate(task.dueDate || defaultDueDateIso(5));
    setFormThresholdDays(task.reminderThresholdDays || getDefaultReminderThresholdDays(task.priority));
    setFormError('');
    setEditorOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setFormError('Indique o título da tarefa.');
      return;
    }
    if (!formDueDate) {
      setFormError('Defina o prazo limite de conclusão.');
      return;
    }

    setFormSaving(true);
    setFormError('');
    try {
      if (editingTask) {
        await updateTeamTaskByManager({
          managerProfile: profile,
          task: editingTask,
          title: formTitle,
          description: formDescription,
          category: formCategory,
          priority: formPriority,
          dueDate: formDueDate,
          reminderThresholdDays: formThresholdDays,
        });
        onNotice(`Tarefa ${editingTask.code} actualizada com sucesso.`);
      } else {
        const targetMember = activeMembers.find((m) => m.employeeId === formMemberId);
        if (!targetMember) {
          setFormError('Seleccione um membro da equipa com acesso activo ao Portal.');
          setFormSaving(false);
          return;
        }
        const created = await createTeamTaskByManager({
          managerProfile: profile,
          member: targetMember,
          existingTasks: teamTasks,
          title: formTitle,
          description: formDescription,
          category: formCategory,
          priority: formPriority,
          dueDate: formDueDate,
          reminderThresholdDays: formThresholdDays,
        });
        onNotice(
          `Tarefa ${created.code} atribuída a ${targetMember.fullName}. O colaborador tem 24h para aceitar ou justificar.`
        );
      }
      setEditorOpen(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível guardar a tarefa. Verifique a ligação e tente novamente.';
      setFormError(msg);
      onError(msg);
    } finally {
      setFormSaving(false);
    }
  };

  const handleApproveSelfTask = async (task: WorkerTaskRecord) => {
    setBusyTaskId(task.id);
    try {
      await reviewTeamSelfTaskApprovalByManager({
        managerProfile: profile,
        task,
        decision: 'approve',
      });
      onNotice(
        `Tarefa ${task.code} de ${task.assigneeName} aprovada! Passou a «Em Curso» e contará para avaliação e gamificação.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao aprovar a tarefa da equipa.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleConfirmRejectApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectApprovalTarget) return;
    if (!rejectApprovalReason.trim()) {
      setRejectApprovalError('Indique o motivo da recusa de aprovação.');
      return;
    }
    setRejectApprovalSaving(true);
    setRejectApprovalError('');
    try {
      await reviewTeamSelfTaskApprovalByManager({
        managerProfile: profile,
        task: rejectApprovalTarget,
        decision: 'reject',
        rejectionReason: rejectApprovalReason,
      });
      onNotice(
        `Pedido de aprovação recusado para ${rejectApprovalTarget.code}. A tarefa mantém-se pessoal sem contagem para gamificação.`
      );
      setRejectApprovalTarget(null);
      setRejectApprovalReason('');
    } catch (err) {
      setRejectApprovalError(
        err instanceof Error ? err.message : 'Erro ao recusar aprovação da tarefa.'
      );
    } finally {
      setRejectApprovalSaving(false);
    }
  };

  const openEvaluateModal = (task: WorkerTaskRecord) => {
    setEvaluateTarget(task);
    setEvalStars(task.completedOnTime ? 5 : 4);
    setEvalNote('');
    setEvalError('');
  };

  const handleConfirmEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evaluateTarget) return;
    setEvalSaving(true);
    setEvalError('');
    try {
      await evaluateTeamTaskByManager({
        managerProfile: profile,
        task: evaluateTarget,
        evaluationStars: evalStars,
        evaluationNote: evalNote,
      });
      onNotice(
        `Avaliação de ${evalStars}★ registada para ${evaluateTarget.assigneeName} (${evaluateTarget.code}).`
      );
      setEvaluateTarget(null);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Erro ao registar a avaliação.');
    } finally {
      setEvalSaving(false);
    }
  };

  const openReminderModal = (task: WorkerTaskRecord) => {
    const ds = computeTaskDeadlineStatus(task, new Date(nowMs));
    const defaultMsg =
      ds.state === 'overdue'
        ? `Atenção: a tarefa "${task.title}" ultrapassou o prazo previsto (${formatDatePt(task.dueDate)}). Por favor, regularize a execução ou reporte o ponto de situação.`
        : ds.state === 'due_today'
        ? `Lembrete: o prazo da tarefa "${task.title}" termina hoje (${formatDatePt(task.dueDate)}). Confirme a conclusão assim que finalizar.`
        : `Lembrete de acompanhamento: a tarefa "${task.title}" tem prazo limite em ${formatDatePt(task.dueDate)}. Por favor, assegure o cumprimento atempado.`;
    setReminderTarget(task);
    setReminderMessage(defaultMsg);
    setReminderError('');
  };

  const handleConfirmReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTarget) return;
    if (!reminderMessage.trim()) {
      setReminderError('Escreva uma mensagem curta para o lembrete.');
      return;
    }
    setReminderSaving(true);
    setReminderError('');
    try {
      await sendTeamTaskDeadlineReminderByManager({
        managerProfile: profile,
        task: reminderTarget,
        message: reminderMessage,
      });
      onNotice(
        `Notificação de prazo enviada a ${reminderTarget.assigneeName} (${reminderTarget.code}).`
      );
      setReminderTarget(null);
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : 'Erro ao enviar notificação de prazo.');
    } finally {
      setReminderSaving(false);
    }
  };

  const handleConfirmDelete = async (reason?: string) => {
    if (!deleteTarget) return;
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 5) return;
    setDeleteSaving(true);
    try {
      await deleteTeamTaskByManager({
        managerProfile: profile,
        task: deleteTarget,
        deletionReason: cleanReason,
      });
      onNotice(
        `Tarefa ${deleteTarget.code} apagada com justificação registada para o colaborador e RH.`
      );
      setDeleteTarget(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao eliminar a tarefa.');
    } finally {
      setDeleteSaving(false);
    }
  };

  const openCreateSalesModal = (preselectedMemberId?: string) => {
    const chosen =
      (preselectedMemberId && salesEligibleMembers.find((m) => m.employeeId === preselectedMemberId)) ||
      salesEligibleMembers[0];
    const d = new Date();
    const monthLabel = d.toLocaleDateString('pt-AO', { month: 'long', year: 'numeric' });
    const capitalizedPeriod = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
    setSalesMemberId(chosen?.employeeId || '');
    setSalesTitle('Meta de Vendas do Período');
    setSalesPeriodType('mensal');
    setSalesPeriodLabel(capitalizedPeriod);
    setSalesStartDate(todayIso());
    setSalesEndDate(defaultDueDateIso(30));
    setSalesTargetAmount('');
    setSalesCurrency(chosen?.salesTargetCurrency || 'AOA');
    setSalesNotes('');
    setSalesError('');
    setSalesModalOpen(true);
  };

  const handleSaveSalesTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = salesEligibleMembers.find((m) => m.employeeId === salesMemberId);
    if (!member) {
      setSalesError('Seleccione um colaborador elegível para metas de venda.');
      return;
    }
    if (!salesTitle.trim() || !salesPeriodLabel.trim()) {
      setSalesError('Indique o título e o rótulo do período.');
      return;
    }
    if (!salesStartDate || !salesEndDate || salesEndDate < salesStartDate) {
      setSalesError('Verifique as datas de início e fim da meta.');
      return;
    }
    const parsedAmount = Number(salesTargetAmount.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setSalesError('Indique um valor objectivo de vendas válido.');
      return;
    }

    setSalesSaving(true);
    setSalesError('');
    try {
      const created = await createSalesTargetByManager({
        managerProfile: profile,
        member,
        existingTargets: salesTargets,
        title: salesTitle,
        periodLabel: salesPeriodLabel,
        periodType: salesPeriodType,
        startDate: salesStartDate,
        endDate: salesEndDate,
        targetAmount: parsedAmount,
        currency: salesCurrency,
        notes: salesNotes,
      });
      onNotice(
        `Meta ${created.code} definida para ${member.fullName} (${formatSalesMoney(created.targetAmount, created.currency)}).`
      );
      setSalesModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao registar a meta de venda.';
      setSalesError(msg);
      onError(msg);
    } finally {
      setSalesSaving(false);
    }
  };

  const openEvaluateSalesModal = (target: SalesTargetRecord) => {
    setEvalSalesTarget(target);
    setEvalSalesAchieved(
      target.status === 'avaliada' ? String(target.achievedAmount) : String(target.targetAmount)
    );
    setEvalSalesNote(target.evaluationNote || '');
    setEvalSalesError('');
  };

  const handleConfirmEvaluateSales = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalSalesTarget) return;
    const parsed = Number(evalSalesAchieved.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setEvalSalesError('Indique o valor de vendas efectivamente alcançado (igual ou superior a 0).');
      return;
    }
    setEvalSalesSaving(true);
    setEvalSalesError('');
    try {
      const res = await evaluateSalesTargetByManager({
        managerProfile: profile,
        target: evalSalesTarget,
        achievedAmount: parsed,
        evaluationNote: evalSalesNote,
      });
      onNotice(
        `Meta ${evalSalesTarget.code} avaliada com ${res.achievementPercent}% (${SALES_TARGET_OUTCOME_LABELS[res.outcome]}).`
      );
      setEvalSalesTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao avaliar a meta de venda.';
      setEvalSalesError(msg);
    } finally {
      setEvalSalesSaving(false);
    }
  };

  const handleConfirmDeleteSalesTarget = async (reason?: string) => {
    if (!deleteSalesTarget) return;
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 5) return;
    setDeleteSalesSaving(true);
    try {
      await deleteSalesTargetByManager({
        managerProfile: profile,
        target: deleteSalesTarget,
        deletionReason: cleanReason,
      });
      onNotice(
        `Meta ${deleteSalesTarget.code} apagada com justificação registada para o colaborador e RH.`
      );
      setDeleteSalesTarget(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao eliminar a meta de venda.');
    } finally {
      setDeleteSalesSaving(false);
    }
  };

  const handleConfirmTeamDisobedience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disobTarget) return;
    setDisobSaving(true);
    try {
      if (disobTarget.kind === 'task') {
        await recordTaskDisobedienceByManager({
          managerProfile: profile,
          task: disobTarget.task,
          note: disobNote,
        });
        onNotice(`Desobediência (LGT) registada na tarefa ${disobTarget.task.code}.`);
      } else {
        await recordSalesTargetDisobedienceByManager({
          managerProfile: profile,
          target: disobTarget.target,
          note: disobNote,
        });
        onNotice(`Desobediência (LGT) registada na meta ${disobTarget.target.code}.`);
      }
      setDisobTarget(null);
      setDisobNote('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao registar desobediência.');
    } finally {
      setDisobSaving(false);
    }
  };

  const anyModalOpen =
    Boolean(disobTarget) ||
    editorOpen ||
    Boolean(rejectApprovalTarget) ||
    Boolean(evaluateTarget) ||
    Boolean(reminderTarget) ||
    Boolean(deleteTarget) ||
    Boolean(detailTarget) ||
    salesModalOpen ||
    Boolean(evalSalesTarget) ||
    Boolean(deleteSalesTarget);

  return (
    <div className="space-y-5 pb-20">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-md">
              <UserCheck className="w-3.5 h-3.5" />
              Gestor de Equipa
            </span>
            {profile.department && (
              <span className="text-xs text-slate-500 truncate">{profile.department}</span>
            )}
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight mt-1.5">
            Gestão da Minha Equipa
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Atribua tarefas, defina metas de venda periódicas, aprove iniciativas e avalie o
            desempenho dos seus colaboradores directos.
          </p>
        </div>

        {/* Sub-tab Switcher */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('tarefas')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'tarefas'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Tarefas ({teamTasks.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('metas')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'metas'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            Metas de Venda ({salesTargets.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('membros')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'membros'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Membros ({teamMembers.length})
          </button>
        </div>
      </div>

      {/* Executive 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Membros da Equipa</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {kpis.totalMembers}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {kpis.activePortals} com portal activo
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSubTab('tarefas');
            setStatusFilter(kpis.pendingApproval > 0 ? 'aguarda_aprovacao' : 'concluida');
          }}
          className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-4 transition-colors"
        >
          <p className="text-[11px] font-medium text-slate-500">Por Aprovar / Avaliar</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              kpis.needsManagerAction > 0 ? 'text-indigo-700' : 'text-slate-900'
            }`}
          >
            {kpis.needsManagerAction}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {kpis.pendingApproval} aprovações · {kpis.awaitingEvaluation} avaliações
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('tarefas');
            setStatusFilter('em_curso');
          }}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-colors"
        >
          <p className="text-[11px] font-medium text-slate-500">Em Execução</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-900 mt-1">
            {kpis.inExecution}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {kpis.evaluatedCount > 0
              ? `Média: ${kpis.avgStars.toFixed(1)}★ (${kpis.evaluatedCount} aval.)`
              : 'Sem tarefas avaliadas ainda'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('tarefas');
            setStatusFilter('atrasadas');
          }}
          className="text-left bg-white border border-slate-200 hover:border-rose-300 rounded-xl p-4 transition-colors"
        >
          <p className="text-[11px] font-medium text-slate-500">Em Atraso / Limiar</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              kpis.overdueOrNear > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {kpis.overdueOrNear}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {kpis.overdueOrNear > 0 ? 'Requer acompanhamento' : 'Todos os prazos regulares'}
          </p>
        </button>
      </div>

      {/* Priority Action Banners */}
      {(kpis.pendingApproval > 0 || kpis.awaitingEvaluation > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {kpis.pendingApproval > 0 && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
                <div className="text-xs text-violet-950">
                  <p className="font-semibold">
                    {kpis.pendingApproval} tarefa(s) remetida(s) para aprovação
                  </p>
                  <p className="text-violet-800 mt-0.5">
                    Colaboradores criaram tarefas próprias e aguardam validação para gamificação.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubTab('tarefas');
                  setStatusFilter('aguarda_aprovacao');
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-violet-700 hover:bg-violet-800 text-white rounded-lg whitespace-nowrap shrink-0"
              >
                Rever agora
              </button>
            </div>
          )}

          {kpis.awaitingEvaluation > 0 && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Award className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <div className="text-xs text-teal-950">
                  <p className="font-semibold">
                    {kpis.awaitingEvaluation} tarefa(s) concluída(s) por avaliar
                  </p>
                  <p className="text-teal-800 mt-0.5">
                    Atribua a classificação em estrelas (1–5★) para actualizar a gamificação.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubTab('tarefas');
                  setStatusFilter('concluida');
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg whitespace-nowrap shrink-0"
              >
                Avaliar agora
              </button>
            </div>
          )}
        </div>
      )}

      {/* Empty Team State */}
      {!loading && teamMembers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center max-w-lg mx-auto">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900">
            Ainda não tem colaboradores vinculados à sua equipa
          </h3>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            O seu perfil está activo como <strong>Gestor de Equipa</strong>. Assim que os Recursos
            Humanos definirem o seu nome no campo «Superior Hierárquico» dos membros da sua equipa,
            eles aparecerão automaticamente aqui em tempo real.
          </p>
        </div>
      ) : subTab === 'membros' ? (
        /* SUB-TAB: MEMBROS DA EQUIPA */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedMembers.map((member) => {
            const st = memberStatsMap.get(member.employeeId) || {
              total: 0,
              active: 0,
              pendingApproval: 0,
              awaitingEval: 0,
              completed: 0,
              overdue: 0,
              avgStars: 0,
              evalCount: 0,
            };
            return (
              <div
                key={member.employeeId}
                className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{member.fullName}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        <span className="font-mono">{member.mecNumber}</span>
                        {member.role ? ` · ${member.role}` : ''}
                      </p>
                      {member.department && (
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {member.department}
                        </p>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border whitespace-nowrap shrink-0 ${
                        member.portalActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {member.portalActive ? 'Portal Activo' : 'Sem Portal Activo'}
                    </span>
                  </div>

                  {/* Member Task Counters */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-500">Activas</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {st.active}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-500">Por Aprovar</p>
                      <p
                        className={`text-sm font-bold font-mono tabular-nums ${
                          st.pendingApproval > 0 ? 'text-violet-700' : 'text-slate-900'
                        }`}
                      >
                        {st.pendingApproval}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-500">Por Avaliar</p>
                      <p
                        className={`text-sm font-bold font-mono tabular-nums ${
                          st.awaitingEval > 0 ? 'text-teal-700' : 'text-slate-900'
                        }`}
                      >
                        {st.awaitingEval}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                      <p className="text-[10px] text-slate-500">Avaliação</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-amber-600">
                        {st.evalCount > 0 ? `${st.avgStars.toFixed(1)}★` : '—'}
                      </p>
                    </div>
                  </div>

                  {st.overdue > 0 && (
                    <p className="text-[11px] font-medium text-rose-700 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {st.overdue} tarefa(s) em atraso
                    </p>
                  )}
                </div>

                    {member.hasSalesTarget && (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded-md">
                          <Target className="w-3 h-3" />
                          Sujeito a Metas de Venda ({member.salesTargetCurrency || 'AOA'})
                        </span>
                      </div>
                    )}

                    {/* Member Card Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={!member.portalActive}
                    onClick={() => openCreateModal(member.employeeId)}
                    title={
                      member.portalActive
                        ? 'Atribuir nova tarefa a este colaborador'
                        : 'O colaborador precisa de ter o Portal do Trabalhador activo pelos RH'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-45 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Atribuir Tarefa
                  </button>
                  {member.hasSalesTarget && (
                    <button
                      type="button"
                      disabled={!member.portalActive}
                      onClick={() => openCreateSalesModal(member.employeeId)}
                      title={
                        member.portalActive
                          ? 'Definir meta de venda periódica para este colaborador'
                          : 'Portal inactivo'
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg disabled:opacity-45 whitespace-nowrap"
                    >
                      <Target className="w-3.5 h-3.5" />
                      Definir Meta
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMemberFilter(member.employeeId);
                      setStatusFilter('todas');
                      setSubTab('tarefas');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    Ver Tarefas ({st.total})
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : subTab === 'metas' ? (
        /* SUB-TAB: METAS DE VENDA PERIÓDICAS */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={salesMemberFilter}
                onChange={(e) => setSalesMemberFilter(e.target.value)}
                aria-label="Filtrar metas por colaborador"
                className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              >
                <option value="todos">Todos os vendedores ({salesEligibleMembers.length})</option>
                {salesEligibleMembers.map((m) => (
                  <option key={m.employeeId} value={m.employeeId}>
                    {m.fullName} ({m.mecNumber})
                  </option>
                ))}
              </select>

              <select
                value={salesStatusFilter}
                onChange={(e) =>
                  setSalesStatusFilter(
                    e.target.value as 'todas' | 'em_curso' | 'avaliada' | 'apagadas'
                  )
                }
                aria-label="Filtrar metas por estado"
                className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              >
                <option value="todas">Todos os estados ({salesTargets.length})</option>
                <option value="em_curso">Em Curso / Por Avaliar</option>
                <option value="avaliada">Já Avaliadas</option>
                <option value="apagadas">Apagadas pelo Superior ({deletedSalesTargetsCount})</option>
              </select>
            </div>

            <button
              type="button"
              disabled={salesEligibleMembers.length === 0}
              onClick={() => openCreateSalesModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Definir Meta de Venda
            </button>
          </div>

          {salesEligibleMembers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <Target className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Nenhum membro da equipa com metas de venda activadas
              </p>
              <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
                Para definir objectivos de vendas periódicos para um colaborador, solicite aos
                Recursos Humanos que activem a opção <strong>«Sujeito a Metas de Venda Periódicas»</strong>{' '}
                na respectiva Ficha do Trabalhador (com portal activo).
              </p>
            </div>
          ) : filteredSalesTargets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <TrendingUp className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Nenhuma meta de venda registada neste filtro
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Defina uma meta periódica para acompanhar resultados comerciais e premiar o mérito
                na gamificação do colaborador.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSalesTargets.map((target) => {
                const isDeleted = Boolean(target.deletedAtIso);
                const pct = Math.max(0, Math.min(200, Math.round(target.achievementPercent || 0)));
                const barWidth = Math.min(100, pct);
                const isEvaluated = target.status === 'avaliada';
                return (
                  <div
                    key={target.id}
                    className={`border rounded-2xl p-4 space-y-3 ${
                      isDeleted ? 'bg-rose-50/25 border-rose-200' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-500">
                            {target.code}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-slate-50 text-slate-700 border-slate-200">
                            {SALES_TARGET_PERIOD_LABELS[target.periodType]} · {target.periodLabel}
                          </span>
                          {isDeleted ? (
                            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-rose-50 text-rose-800 border-rose-200">
                              Apagada pelo Superior
                            </span>
                          ) : (
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                                isEvaluated
                                  ? getSalesOutcomeBadgeClasses(target.outcome)
                                  : 'bg-blue-50 text-blue-800 border-blue-200'
                              }`}
                            >
                              {isEvaluated
                                ? SALES_TARGET_OUTCOME_LABELS[target.outcome]
                                : SALES_TARGET_STATUS_LABELS[target.status]}
                            </span>
                          )}
                        </div>

                        <h3
                          className={`text-sm font-bold ${
                            isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                          }`}
                        >
                          {target.title}
                        </h3>
                        <p className="text-xs text-slate-600">
                          <strong className="text-slate-900">{target.employeeName}</strong>{' '}
                          <span className="font-mono text-[11px] text-slate-500">
                            ({target.employeeMec})
                          </span>{' '}
                          · Período:{' '}
                          <span className="font-mono text-[11px]">
                            {formatDatePt(target.startDate)} a {formatDatePt(target.endDate)}
                          </span>
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-xs text-slate-500">Objectivo</p>
                        <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatSalesMoney(target.targetAmount, target.currency)}
                        </p>
                        {isEvaluated && (
                          <p className="font-mono text-[11px] font-semibold text-blue-800 mt-0.5 tabular-nums">
                            Realizado: {formatSalesMoney(target.achievedAmount, target.currency)} ({pct}%)
                          </p>
                        )}
                      </div>
                    </div>

                    {isEvaluated && (
                      <div className="space-y-1">
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              target.outcome === 'superada' || target.outcome === 'atingida'
                                ? 'bg-emerald-600'
                                : target.outcome === 'parcial'
                                ? 'bg-amber-500'
                                : 'bg-rose-600'
                            }`}
                            style={{ width: `${Math.max(4, barWidth)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Impacto na gamificação: {getSalesOutcomePointsLabel(target.outcome)}</span>
                          <span className="font-mono font-semibold text-slate-700">{pct}%</span>
                        </div>
                      </div>
                    )}

                    {target.notes && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                        {target.notes}
                      </p>
                    )}

                    {target.evaluationNote && (
                      <p className="text-xs text-emerald-950 bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                        <span className="font-semibold">Parecer da avaliação:</span>{' '}
                        {target.evaluationNote}
                      </p>
                    )}

                    {isEvaluated && (() => {
                      const evalResp = target.workerEvalResponseStatus || 'pendente';
                      return (
                        <div
                          className={`rounded-lg border px-3 py-2 text-xs space-y-1 ${
                            evalResp === 'desobediencia_registada'
                              ? 'bg-rose-50 border-rose-200 text-rose-950'
                              : evalResp === 'reavaliacao_pedida'
                              ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                              : evalResp === 'aceite'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                              : 'bg-amber-50 border-amber-200 text-amber-950'
                          }`}
                        >
                          <p className="font-semibold">
                            Resposta do colaborador: {EVALUATION_RESPONSE_STATUS_LABELS[evalResp]}
                          </p>
                          {evalResp === 'reavaliacao_pedida' && target.workerEvalResponseNote && (
                            <p className="whitespace-pre-wrap">
                              <strong>Motivo:</strong> {target.workerEvalResponseNote}
                            </p>
                          )}
                          {evalResp === 'desobediencia_registada' && target.disobedienceNote && (
                            <p className="whitespace-pre-wrap">{target.disobedienceNote}</p>
                          )}
                        </div>
                      );
                    })()}

                    <DeletionAuditCallout
                      deletedAtIso={target.deletedAtIso}
                      deletedByName={target.deletedByName}
                      deletedByRole={target.deletedByRole}
                      deletionReason={target.deletionReason}
                      itemLabel="Meta de Venda"
                    />

                    {!isDeleted && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEvaluateSalesModal(target)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                          >
                            <Award className="w-3.5 h-3.5" />
                            {isEvaluated ? 'Reavaliar Resultado' : 'Registar Resultado & Avaliar'}
                          </button>
                          {isEvaluated && (!target.workerEvalResponseStatus || target.workerEvalResponseStatus === 'pendente') && (
                            <button
                              type="button"
                              onClick={() => {
                                setDisobTarget({ kind: 'sales', target });
                                setDisobNote('');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Registar Desobediência (LGT)
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setDeleteSalesTarget(target)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Eliminar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* SUB-TAB: TAREFAS DA EQUIPA */
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar por código, título, colaborador ou categoria..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={memberFilter}
                  onChange={(e) => setMemberFilter(e.target.value)}
                  aria-label="Filtrar por colaborador"
                  className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                >
                  <option value="todos">Todos os membros ({teamMembers.length})</option>
                  {sortedMembers.map((m) => (
                    <option key={m.employeeId} value={m.employeeId}>
                      {m.fullName} ({m.mecNumber})
                    </option>
                  ))}
                </select>

                <select
                  value={priorityFilter}
                  onChange={(e) =>
                    setPriorityFilter(e.target.value as 'Todas' | WorkerTaskPriority)
                  }
                  aria-label="Filtrar por prioridade"
                  className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                >
                  <option value="Todas">Prioridade: Todas</option>
                  {WORKER_TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as TeamTaskSort)}
                  aria-label="Ordenar tarefas"
                  className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                >
                  <option value="acao">Ordenar: Acções prioritárias</option>
                  <option value="prazo">Ordenar: Prazo mais próximo</option>
                  <option value="recentes">Ordenar: Mais recentes</option>
                  <option value="membro">Ordenar: Por colaborador</option>
                </select>
              </div>
            </div>

            {/* Status filter strip */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              {(
                [
                  { id: 'todas', label: `Todas (${teamTasks.length})` },
                  { id: 'aguarda_aprovacao', label: `Por Aprovar (${kpis.pendingApproval})` },
                  { id: 'concluida', label: `Por Avaliar (${kpis.awaitingEvaluation})` },
                  { id: 'aguarda_aceitacao', label: 'Aguardam Aceitação' },
                  { id: 'em_curso', label: 'Em Curso' },
                  { id: 'atrasadas', label: `Prazo / Atraso (${kpis.overdueOrNear})` },
                  { id: 'avaliada', label: 'Avaliadas' },
                  { id: 'recusada', label: 'Recusadas' },
                  { id: 'apagadas', label: `Apagadas pelo Superior (${kpis.deleted})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    statusFilter === chip.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Task List */}
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              A sincronizar tarefas da equipa...
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <ClipboardList className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                Nenhuma tarefa encontrada com os filtros seleccionados
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {teamTasks.length === 0
                  ? 'Clique no botão «Nova Tarefa para Equipa» no canto inferior direito para atribuir a primeira tarefa à sua equipa.'
                  : 'Limpe os filtros activos ou escolha outro estado para ver as restantes tarefas.'}
              </p>
              {(search || memberFilter !== 'todos' || statusFilter !== 'todas' || priorityFilter !== 'Todas') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setMemberFilter('todos');
                    setStatusFilter('todas');
                    setPriorityFilter('Todas');
                  }}
                  className="mt-2 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((task) => {
                const isDeleted = Boolean(task.deletedAtIso);
                const ds = isDeleted
                  ? { state: 'none' as const, daysLeft: null, thresholdDays: task.reminderThresholdDays || 1 }
                  : computeTaskDeadlineStatus(task, new Date(nowMs));
                const isBusy = busyTaskId === task.id;
                const canRemind =
                  !isDeleted && (task.status === 'aguarda_aceitacao' || task.status === 'em_curso');
                const canEdit =
                  !isDeleted && task.status !== 'avaliada' && task.status !== 'cancelada';

                return (
                  <div
                    key={task.id}
                    className={`border rounded-2xl p-4 space-y-3 transition-colors ${
                      isDeleted
                        ? 'bg-rose-50/25 border-rose-200'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {/* Top Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-500">
                            {task.code}
                          </span>
                          {isDeleted ? (
                            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-rose-50 text-rose-800 border-rose-200">
                              Apagada pelo Superior
                            </span>
                          ) : (
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${getStatusBadgeClasses(
                                task.status
                              )}`}
                            >
                              {WORKER_TASK_STATUS_LABELS[task.status]}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${getPriorityBadgeClasses(
                              task.priority
                            )}`}
                          >
                            {task.priority}
                          </span>
                          {task.origin === 'worker_self' ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-md">
                              Iniciativa do Colaborador
                            </span>
                          ) : task.assignedByRole === 'team_manager' ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                              Atribuída pela Chefia
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                              Atribuída por RH
                            </span>
                          )}
                        </div>

                        <h3
                          className={`text-sm font-bold leading-snug ${
                            isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                          <span className="font-semibold text-slate-800">
                            {task.assigneeName}
                            {task.assigneeMec ? (
                              <span className="font-mono text-[11px] text-slate-500 font-normal">
                                {' '}
                                ({task.assigneeMec})
                              </span>
                            ) : null}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span>{task.category}</span>
                          <span className="text-slate-400">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            Prazo: {formatDatePt(task.dueDate)}
                          </span>
                        </div>
                      </div>

                      {/* Deadline / Evaluation Pill on right */}
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {task.status === 'avaliada' && task.evaluationStars > 0 ? (
                          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                            <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                            {task.evaluationStars}/5 · {STAR_LABELS[task.evaluationStars] || ''}
                          </div>
                        ) : ds.state === 'overdue' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Em atraso ({Math.abs(ds.daysLeft ?? 0)}d)
                          </span>
                        ) : ds.state === 'due_today' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                            <Timer className="w-3.5 h-3.5" />
                            Vence hoje
                          </span>
                        ) : ds.state === 'within_threshold' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                            <Clock className="w-3.5 h-3.5" />
                            Faltam {ds.daysLeft ?? 0}d (limiar)
                          </span>
                        ) : null}

                        {task.managerReminderCount ? (
                          <span className="text-[10px] text-slate-500">
                            {task.managerReminderCount} lembrete(s) enviado(s)
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {task.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {task.description}
                      </p>
                    )}

                    {/* Completion or Rejection notes inline */}
                    {task.completionNote && (
                      <div className="rounded-lg bg-teal-50/70 border border-teal-200/80 px-3 py-2 text-xs text-teal-950">
                        <span className="font-semibold">Nota de conclusão do colaborador:</span>{' '}
                        {task.completionNote}
                      </div>
                    )}

                    {task.status === 'recusada' && task.rejectionReason && (
                      <div className="rounded-lg bg-rose-50/70 border border-rose-200/80 px-3 py-2 text-xs text-rose-950">
                        <span className="font-semibold">Justificação da recusa:</span>{' '}
                        {task.rejectionReason}
                      </div>
                    )}

                    {task.evaluationNote && (
                      <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 text-xs text-emerald-950">
                        <span className="font-semibold">Parecer da avaliação:</span>{' '}
                        {task.evaluationNote}
                      </div>
                    )}

                    {task.status === 'avaliada' && (() => {
                      const evalResp = task.workerEvalResponseStatus || 'pendente';
                      return (
                        <div
                          className={`rounded-lg border px-3 py-2 text-xs space-y-1 ${
                            evalResp === 'desobediencia_registada'
                              ? 'bg-rose-50 border-rose-200 text-rose-950'
                              : evalResp === 'reavaliacao_pedida'
                              ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                              : evalResp === 'aceite'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                              : 'bg-amber-50 border-amber-200 text-amber-950'
                          }`}
                        >
                          <p className="font-semibold">
                            Resposta do colaborador: {EVALUATION_RESPONSE_STATUS_LABELS[evalResp]}
                          </p>
                          {evalResp === 'reavaliacao_pedida' && task.workerEvalResponseNote && (
                            <p className="whitespace-pre-wrap">
                              <strong>Motivo do pedido:</strong> {task.workerEvalResponseNote}
                            </p>
                          )}
                          {evalResp === 'desobediencia_registada' && task.disobedienceNote && (
                            <p className="whitespace-pre-wrap">{task.disobedienceNote}</p>
                          )}
                        </div>
                      );
                    })()}

                    <DeletionAuditCallout
                      deletedAtIso={task.deletedAtIso}
                      deletedByName={task.deletedByName}
                      deletedByRole={task.deletedByRole}
                      deletionReason={task.deletionReason}
                      itemLabel="Tarefa"
                    />

                    {/* Action Bar — Cleanly Fitted, Zero Overflow */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        {!isDeleted && task.status === 'aguarda_aprovacao' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApproveSelfTask(task)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ThumbsUp className="w-3.5 h-3.5" />
                              )}
                              Aprovar para Gamificação
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectApprovalTarget(task);
                                setRejectApprovalReason('');
                                setRejectApprovalError('');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                              Recusar Aprovação
                            </button>
                          </>
                        )}

                        {!isDeleted && task.status === 'concluida' && (
                          <button
                            type="button"
                            onClick={() => openEvaluateModal(task)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                          >
                            <Star className="w-3.5 h-3.5" />
                            Avaliar Tarefa (1–5★)
                          </button>
                        )}

                        {!isDeleted &&
                          task.status === 'avaliada' &&
                          task.workerEvalResponseStatus === 'reavaliacao_pedida' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEvaluateTarget(task);
                              setEvalStars(task.evaluationStars || 4);
                              setEvalNote(task.evaluationNote || '');
                              setEvalError('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg whitespace-nowrap"
                          >
                            <Star className="w-3.5 h-3.5" />
                            Reavaliar Tarefa
                          </button>
                        )}

                        {!isDeleted &&
                          task.status === 'avaliada' &&
                          (!task.workerEvalResponseStatus ||
                            task.workerEvalResponseStatus === 'pendente') && (
                          <button
                            type="button"
                            onClick={() => {
                              setDisobTarget({ kind: 'task', task });
                              setDisobNote('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Registar Desobediência (LGT)
                          </button>
                        )}

                        {canRemind && (
                          <button
                            type="button"
                            onClick={() => openReminderModal(task)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg whitespace-nowrap"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            Notificar Prazo
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(task)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Detalhes
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(task)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>
                        )}
                        {!isDeleted && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(task)}
                            title="Apagar tarefa com justificação"
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Floating Action Button (Bottom-Right directly above Worker Lexina) */}
      <FloatingActionButton
        environment="worker"
        label="Nova Tarefa para Equipa"
        shortLabel="Nova Tarefa"
        accentColor={accentColor}
        disabled={activeMembers.length === 0}
        hidden={anyModalOpen}
        title={
          activeMembers.length === 0
            ? 'Nenhum membro da equipa tem portal activo neste momento'
            : 'Criar e atribuir nova tarefa a um membro da equipa'
        }
        onClick={() => openCreateModal()}
      />

      {/* Modal: Create / Edit Team Task */}
      <Modal
        open={editorOpen}
        onClose={() => !formSaving && setEditorOpen(false)}
        title={editingTask ? `Editar Tarefa — ${editingTask.code}` : 'Nova Tarefa para Equipa'}
        subtitle={
          editingTask
            ? `Colaborador: ${editingTask.assigneeName} (${editingTask.assigneeMec})`
            : 'O colaborador recebe notificação imediata no portal e dispõe de 24 horas para aceitar ou justificar.'
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={formSaving}
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="team-task-form"
              disabled={formSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
            >
              {formSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              {formSaving
                ? 'A guardar...'
                : editingTask
                ? 'Guardar Alterações'
                : 'Atribuir Tarefa'}
            </button>
          </>
        }
      >
        <form id="team-task-form" onSubmit={handleSaveTask} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {!editingTask && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Colaborador da Equipa *
              </label>
              <select
                required
                value={formMemberId}
                onChange={(e) => setFormMemberId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
              >
                <option value="">Seleccione o membro da equipa...</option>
                {activeMembers.map((m) => (
                  <option key={m.employeeId} value={m.employeeId}>
                    {m.fullName} ({m.mecNumber}){m.role ? ` — ${m.role}` : ''}
                  </option>
                ))}
              </select>
              {teamMembers.length > activeMembers.length && (
                <p className="text-[11px] text-amber-700 mt-1">
                  Nota: {teamMembers.length - activeMembers.length} membro(s) ainda não têm acesso
                  activo ao Portal do Trabalhador e não podem receber tarefas digitais.
                </p>
              )}
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Título da Tarefa *</label>
            <input
              type="text"
              required
              maxLength={180}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Ex.: Fecho do inventário semanal da zona sul"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Categoria</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as WorkerTaskCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
              >
                {WORKER_TASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Prioridade</label>
              <select
                value={formPriority}
                onChange={(e) => {
                  const p = e.target.value as WorkerTaskPriority;
                  setFormPriority(p);
                  if (!editingTask) setFormThresholdDays(getDefaultReminderThresholdDays(p));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
              >
                {WORKER_TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Prazo Limite *</label>
              <input
                type="date"
                required
                min={editingTask ? undefined : today}
                value={formDueDate}
                onChange={(e) => setFormDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Limiar de Alerta Automático de Prazo
            </label>
            <select
              value={formThresholdDays}
              onChange={(e) => setFormThresholdDays(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
            >
              {WORKER_TASK_REMINDER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Descrição, Objectivos e Critérios de Entrega
            </label>
            <textarea
              rows={4}
              maxLength={4000}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Detalhe o que deve ser feito, documentos de apoio ou critérios de qualidade esperados..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Reject Self-Task Approval */}
      <Modal
        open={Boolean(rejectApprovalTarget)}
        onClose={() => !rejectApprovalSaving && setRejectApprovalTarget(null)}
        title="Recusar Aprovação para Gamificação"
        subtitle={
          rejectApprovalTarget
            ? `${rejectApprovalTarget.code} — ${rejectApprovalTarget.assigneeName}`
            : ''
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={rejectApprovalSaving}
              onClick={() => setRejectApprovalTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="reject-approval-form"
              disabled={rejectApprovalSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
            >
              {rejectApprovalSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              Confirmar Recusa
            </button>
          </>
        }
      >
        <form id="reject-approval-form" onSubmit={handleConfirmRejectApproval} className="space-y-3 text-xs">
          {rejectApprovalError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              {rejectApprovalError}
            </div>
          )}
          <p className="text-slate-600 leading-relaxed">
            A tarefa continuará visível no portal do colaborador como tarefa pessoal (com lembretes
            de prazo), mas não será contabilizada na avaliação nem na gamificação.
          </p>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Justificação para o colaborador *
            </label>
            <textarea
              rows={3}
              required
              maxLength={1000}
              value={rejectApprovalReason}
              onChange={(e) => setRejectApprovalReason(e.target.value)}
              placeholder="Ex.: Esta actividade não faz parte do plano prioritário deste mês..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-rose-600"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Evaluate Concluded Task */}
      <Modal
        open={Boolean(evaluateTarget)}
        onClose={() => !evalSaving && setEvaluateTarget(null)}
        title="Avaliar Tarefa Concluída"
        subtitle={
          evaluateTarget ? `${evaluateTarget.code} — ${evaluateTarget.assigneeName}` : ''
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={evalSaving}
              onClick={() => setEvaluateTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="eval-team-task-form"
              disabled={evalSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {evalSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Award className="w-3.5 h-3.5" />
              )}
              Guardar Avaliação ({evalStars}★)
            </button>
          </>
        }
      >
        {evaluateTarget && (
          <form id="eval-team-task-form" onSubmit={handleConfirmEvaluate} className="space-y-4 text-xs">
            {evalError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                {evalError}
              </div>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
              <p className="font-semibold text-slate-900">{evaluateTarget.title}</p>
              <p className="text-slate-600">
                Prazo: <span className="font-mono">{formatDatePt(evaluateTarget.dueDate)}</span> ·{' '}
                {evaluateTarget.completedOnTime ? (
                  <span className="text-emerald-700 font-semibold">Concluída dentro do prazo</span>
                ) : (
                  <span className="text-amber-700 font-semibold">Concluída após o prazo</span>
                )}
              </p>
              {evaluateTarget.completionNote && (
                <p className="text-slate-600 pt-1 border-t border-slate-200/80">
                  <strong>Relato do colaborador:</strong> {evaluateTarget.completionNote}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="block font-semibold text-slate-700">
                Classificação de Desempenho *
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setEvalStars(n)}
                    className={`p-2 rounded-xl border transition-colors ${
                      n <= evalStars
                        ? 'bg-amber-50 border-amber-300 text-amber-500'
                        : 'bg-white border-slate-200 text-slate-300 hover:text-amber-400'
                    }`}
                  >
                    <Star
                      className={`w-6 h-6 ${n <= evalStars ? 'fill-amber-400 text-amber-500' : ''}`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-semibold text-slate-800">
                  {evalStars}/5 — {STAR_LABELS[evalStars]}
                </span>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Feedback Construtivo (opcional)
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                value={evalNote}
                onChange={(e) => setEvalNote(e.target.value)}
                placeholder="Destaque pontos positivos ou recomendações de melhoria..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Manual Deadline Reminder */}
      <Modal
        open={Boolean(reminderTarget)}
        onClose={() => !reminderSaving && setReminderTarget(null)}
        title="Notificar Limiar de Prazo"
        subtitle={
          reminderTarget ? `${reminderTarget.code} — ${reminderTarget.assigneeName}` : ''
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={reminderSaving}
              onClick={() => setReminderTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="reminder-team-task-form"
              disabled={reminderSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-50"
            >
              {reminderSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Enviar Alerta ao Colaborador
            </button>
          </>
        }
      >
        <form id="reminder-team-task-form" onSubmit={handleConfirmReminder} className="space-y-3 text-xs">
          {reminderError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              {reminderError}
            </div>
          )}
          <p className="text-slate-600">
            Esta notificação aparece imediatamente no Centro de Notificações e no cartão da tarefa
            no portal de <strong>{reminderTarget?.assigneeName}</strong>.
          </p>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Mensagem de Lembrete *</label>
            <textarea
              rows={4}
              required
              maxLength={1000}
              value={reminderMessage}
              onChange={(e) => setReminderMessage(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-amber-700"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Confirmation */}
      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        onClose={() => !deleteSaving && setDeleteTarget(null)}
        onConfirm={(reason) => void handleConfirmDelete(reason)}
        title="Apagar Tarefa da Equipa"
        message={`Confirma que pretende apagar a tarefa ${deleteTarget?.code || ''} (${deleteTarget?.title || ''}) de ${deleteTarget?.assigneeName || ''}?`}
        detail="O registo e a justificação obrigatória permanecem visíveis tanto no painel de gestão/admin como no Portal do Trabalhador."
        confirmLabel="Confirmar Eliminação"
        busy={deleteSaving}
        requireReason
        reasonLabel="Justificação da Eliminação *"
      />

      {/* Modal: Full Task Audit Details */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `${detailTarget.code} — ${detailTarget.title}` : ''}
        subtitle={
          detailTarget
            ? `${detailTarget.assigneeName} (${detailTarget.assigneeMec}) · ${detailTarget.category}`
            : ''
        }
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setDetailTarget(null)}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Fechar
          </button>
        }
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            <DeletionAuditCallout
              deletedAtIso={detailTarget.deletedAtIso}
              deletedByName={detailTarget.deletedByName}
              deletedByRole={detailTarget.deletedByRole}
              deletionReason={detailTarget.deletionReason}
              itemLabel="Tarefa"
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <p className="text-slate-500">Estado</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {WORKER_TASK_STATUS_LABELS[detailTarget.status]}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Prioridade</p>
                <p className="font-semibold text-slate-900 mt-0.5">{detailTarget.priority}</p>
              </div>
              <div>
                <p className="text-slate-500">Prazo Limite</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">
                  {formatDatePt(detailTarget.dueDate)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Atribuída por</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {detailTarget.assignedByName || '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Data de Criação</p>
                <p className="font-mono text-slate-800 mt-0.5">
                  {formatDateTimePt(detailTarget.assignedAtIso)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Conta p/ Gamificação</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {detailTarget.countsForGamification ? 'Sim' : 'Não'}
                </p>
              </div>
            </div>

            {detailTarget.description && (
              <div>
                <p className="font-semibold text-slate-700 mb-1">Descrição</p>
                <p className="text-slate-600 whitespace-pre-wrap leading-relaxed bg-white border border-slate-200 rounded-xl p-3">
                  {detailTarget.description}
                </p>
              </div>
            )}

            <div className="space-y-2 border-t border-slate-100 pt-3">
              <p className="font-semibold text-slate-800">Cronologia & Auditoria</p>
              <ul className="space-y-1.5 text-slate-600">
                {detailTarget.acceptedAtIso && (
                  <li>
                    • Aceite em <span className="font-mono">{formatDateTimePt(detailTarget.acceptedAtIso)}</span>{' '}
                    ({detailTarget.respondedWithin24h ? 'dentro das 24h' : 'após as 24h'})
                  </li>
                )}
                {detailTarget.approvedAtIso && (
                  <li>
                    • Aprovação ({detailTarget.approvalStatus}) por{' '}
                    <strong>{detailTarget.approvedByName}</strong> em{' '}
                    <span className="font-mono">{formatDateTimePt(detailTarget.approvedAtIso)}</span>
                  </li>
                )}
                {detailTarget.lastManagerReminderAtIso && (
                  <li>
                    • Último alerta de prazo por{' '}
                    <strong>{detailTarget.lastManagerReminderByName}</strong> em{' '}
                    <span className="font-mono">
                      {formatDateTimePt(detailTarget.lastManagerReminderAtIso)}
                    </span>
                    {detailTarget.lastManagerReminderMessage
                      ? `: «${detailTarget.lastManagerReminderMessage}»`
                      : ''}
                  </li>
                )}
                {detailTarget.completedAtIso && (
                  <li>
                    • Concluída em{' '}
                    <span className="font-mono">{formatDateTimePt(detailTarget.completedAtIso)}</span>{' '}
                    ({detailTarget.completedOnTime ? 'dentro do prazo' : 'fora do prazo'})
                  </li>
                )}
                {detailTarget.evaluatedAtIso && (
                  <li>
                    • Avaliada com <strong>{detailTarget.evaluationStars}★</strong> por{' '}
                    <strong>{detailTarget.evaluatedByName}</strong> em{' '}
                    <span className="font-mono">{formatDateTimePt(detailTarget.evaluatedAtIso)}</span>
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Criar Meta de Venda Periódica */}
      <Modal
        open={salesModalOpen}
        onClose={() => !salesSaving && setSalesModalOpen(false)}
        title="Definir Meta de Venda Periódica"
        subtitle="Apenas colaboradores com «Metas de Venda» activadas na Ficha do Trabalhador são elegíveis."
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={salesSaving}
              onClick={() => setSalesModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="team-sales-target-form"
              disabled={salesSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {salesSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Target className="w-3.5 h-3.5" />
              )}
              {salesSaving ? 'A guardar...' : 'Atribuir Meta de Venda'}
            </button>
          </>
        }
      >
        <form id="team-sales-target-form" onSubmit={handleSaveSalesTarget} className="space-y-4 text-xs">
          {salesError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{salesError}</span>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Colaborador *</label>
            <select
              required
              value={salesMemberId}
              onChange={(e) => {
                const id = e.target.value;
                setSalesMemberId(id);
                const m = salesEligibleMembers.find((x) => x.employeeId === id);
                if (m?.salesTargetCurrency) setSalesCurrency(m.salesTargetCurrency);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
            >
              <option value="">Seleccione o vendedor...</option>
              {salesEligibleMembers.map((m) => (
                <option key={m.employeeId} value={m.employeeId}>
                  {m.fullName} ({m.mecNumber}) · {m.salesTargetCurrency || 'AOA'}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Título da Meta *</label>
              <input
                type="text"
                required
                maxLength={180}
                value={salesTitle}
                onChange={(e) => setSalesTitle(e.target.value)}
                placeholder="Ex.: Volume de Facturação Mensal"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Periodicidade *</label>
              <select
                value={salesPeriodType}
                onChange={(e) => setSalesPeriodType(e.target.value as SalesTargetPeriodType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
              >
                {(Object.keys(SALES_TARGET_PERIOD_LABELS) as SalesTargetPeriodType[]).map((k) => (
                  <option key={k} value={k}>
                    {SALES_TARGET_PERIOD_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Período *</label>
              <input
                type="text"
                required
                maxLength={80}
                value={salesPeriodLabel}
                onChange={(e) => setSalesPeriodLabel(e.target.value)}
                placeholder="Ex.: Dezembro 2026"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Início *</label>
              <input
                type="date"
                required
                value={salesStartDate}
                onChange={(e) => setSalesStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fim *</label>
              <input
                type="date"
                required
                min={salesStartDate}
                value={salesEndDate}
                onChange={(e) => setSalesEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Valor Objectivo *</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={salesTargetAmount}
                onChange={(e) => setSalesTargetAmount(e.target.value)}
                placeholder="Ex.: 2500000"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Moeda / Unidade *</label>
              <select
                value={salesCurrency}
                onChange={(e) => setSalesCurrency(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
              >
                <option value="AOA">AOA (Kwanza)</option>
                <option value="USD">USD (Dólar)</option>
                <option value="EUR">EUR (Euro)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Observações (opcional)</label>
            <textarea
              rows={3}
              maxLength={2000}
              value={salesNotes}
              onChange={(e) => setSalesNotes(e.target.value)}
              placeholder="Critérios comerciais, produtos prioritários ou linha de base..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Avaliar Resultado de Meta de Venda */}
      <Modal
        open={Boolean(evalSalesTarget)}
        onClose={() => !evalSalesSaving && setEvalSalesTarget(null)}
        title="Avaliar Resultado de Venda"
        subtitle={
          evalSalesTarget
            ? `${evalSalesTarget.code} — ${evalSalesTarget.employeeName} (${evalSalesTarget.periodLabel})`
            : ''
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={evalSalesSaving}
              onClick={() => setEvalSalesTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="eval-sales-target-form"
              disabled={evalSalesSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {evalSalesSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Award className="w-3.5 h-3.5" />
              )}
              Confirmar Avaliação
            </button>
          </>
        }
      >
        {evalSalesTarget && (
          <form id="eval-sales-target-form" onSubmit={handleConfirmEvaluateSales} className="space-y-4 text-xs">
            {evalSalesError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                {evalSalesError}
              </div>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
              <p className="font-semibold text-slate-900">{evalSalesTarget.title}</p>
              <p className="text-slate-600">
                Meta definida:{' '}
                <strong className="font-mono text-slate-900">
                  {formatSalesMoney(evalSalesTarget.targetAmount, evalSalesTarget.currency)}
                </strong>
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Valor Alcançado ({evalSalesTarget.currency}) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={evalSalesAchieved}
                onChange={(e) => setEvalSalesAchieved(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            {evalSalesPreview && (
              <div className="rounded-xl border border-slate-200 p-3 space-y-1.5 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-medium">Atingimento calculado:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {evalSalesPreview.achievementPercent}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getSalesOutcomeBadgeClasses(
                      evalSalesPreview.outcome
                    )}`}
                  >
                    {SALES_TARGET_OUTCOME_LABELS[evalSalesPreview.outcome]}
                  </span>
                  <span className="text-[11px] font-semibold text-blue-900">
                    {getSalesOutcomePointsLabel(evalSalesPreview.outcome)}
                  </span>
                </div>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Parecer Comercial (opcional)
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                value={evalSalesNote}
                onChange={(e) => setEvalSalesNote(e.target.value)}
                placeholder="Comentário sobre o desempenho no período..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Eliminar Meta de Venda */}
      <ConfirmActionModal
        open={Boolean(deleteSalesTarget)}
        onClose={() => !deleteSalesSaving && setDeleteSalesTarget(null)}
        onConfirm={(reason) => void handleConfirmDeleteSalesTarget(reason)}
        title="Apagar Meta de Venda"
        message={`Confirma a eliminação da meta ${deleteSalesTarget?.code || ''} (${deleteSalesTarget?.title || ''}) de ${deleteSalesTarget?.employeeName || ''}?`}
        detail="A meta e esta justificação obrigatória ficarão registadas no painel administrativo e no Portal do Trabalhador."
        confirmLabel="Confirmar Eliminação"
        busy={deleteSalesSaving}
        requireReason
        reasonLabel="Justificação da Eliminação *"
      />

      {/* Modal: Registar Desobediência LGT */}
      <Modal
        open={Boolean(disobTarget)}
        onClose={() => !disobSaving && setDisobTarget(null)}
        title="Registar Desobediência (LGT Vigente)"
        subtitle={
          disobTarget?.kind === 'task'
            ? `${disobTarget.task.code} — ${disobTarget.task.assigneeName}`
            : disobTarget?.kind === 'sales'
            ? `${disobTarget.target.code} — ${disobTarget.target.employeeName}`
            : ''
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={disobSaving}
              onClick={() => setDisobTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="team-disobedience-form"
              disabled={disobSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
            >
              {disobSaving ? 'A registar...' : 'Confirmar Registo (LGT)'}
            </button>
          </>
        }
      >
        <form id="team-disobedience-form" onSubmit={handleConfirmTeamDisobedience} className="space-y-3 text-xs">
          <p className="text-slate-600 leading-relaxed">
            O colaborador não respondeu obrigatoriamente («Aceitar» ou «Pedir reavaliação») à avaliação emitida, incorrendo em desobediência nos termos da LGT vigente.
          </p>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Nota de Ocorrência (opcional)
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={disobNote}
              onChange={(e) => setDisobNote(e.target.value)}
              placeholder="Falta de resposta obrigatória à avaliação (desobediência nos termos da LGT vigente)."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
