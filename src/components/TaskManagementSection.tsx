import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BellRing,
  CheckCircle2,
  Clock,
  ClipboardList,
  Edit3,
  Loader2,
  Mail,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  User,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  EVALUATION_RESPONSE_STATUS_LABELS,
  WORKER_TASK_CATEGORIES,
  WORKER_TASK_PRIORITIES,
  WORKER_TASK_REMINDER_OPTIONS,
  WORKER_TASK_STATUS_LABELS,
  type CompanySettings,
  type Employee,
  type MemberRole,
  type WorkerPortalProfile,
  type WorkerTaskCategory,
  type WorkerTaskPriority,
  type WorkerTaskRecord,
  type WorkerTaskStatus,
} from '../types';
import { formatDatePt, todayIso } from '../utils/lgtData';
import { FloatingActionButton } from './FloatingActionButton';
import { computeTaskDeadlineStatus } from '../utils/workerNotificationEngine';
import {
  completeWorkerTask,
  createWorkerTask,
  deleteWorkerTask,
  evaluateWorkerTask,
  findLinkedEmployeeForUser,
  generateNextTaskCode,
  getDefaultReminderThresholdDays,
  provisionWorkerCredential,
  recordTaskDisobedienceByHr,
  respondToTaskEvaluation,
  respondToWorkerTask,
  reviewWorkerSelfTaskApproval,
  sendTaskDeadlineReminder,
  updateWorkerTaskDetails,
} from '../utils/workerPortalService';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { Modal } from './Modal';
import { SortableTh, sortListBy, toggleSortState, type SortState } from './TableControls';
import type { GmailSuggestedRecipient } from './GmailNotifyModal';

interface TaskManagementSectionProps {
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin?: boolean;
  currentMemberRole?: MemberRole;
  company: CompanySettings;
  employees: Employee[];
  workerPortals: WorkerPortalProfile[];
  tasks: WorkerTaskRecord[];
  loading: boolean;
  onTriggerGamificationSync?: () => void;
  onOpenGmail?: (config: {
    recipients: GmailSuggestedRecipient[];
    subject: string;
    body: string;
    titleOverride?: string;
    subtitleOverride?: string;
  }) => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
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

function format24hRemaining(deadlineIso: string): { text: string; expired: boolean; urgent: boolean } {
  const ms = new Date(deadlineIso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return { text: 'Prazo 24h', expired: false, urgent: false };
  if (ms <= 0) return { text: 'Prazo 24h expirado', expired: true, urgent: true };
  const hours = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  return {
    text: `Faltam ${hours}h ${String(mins).padStart(2, '0')}m`,
    expired: false,
    urgent: hours < 6,
  };
}

function priorityStyle(priority: WorkerTaskPriority): string {
  switch (priority) {
    case 'Urgente':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'Alta':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function statusStyle(status: WorkerTaskStatus): string {
  switch (status) {
    case 'aguarda_aprovacao':
      return 'bg-violet-50 text-violet-800 border-violet-200';
    case 'aguarda_aceitacao':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'em_curso':
      return 'bg-blue-50 text-blue-900 border-blue-200';
    case 'concluida':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'avaliada':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'recusada':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'cancelada':
      return 'bg-slate-100 text-slate-500 border-slate-200';
  }
}

function defaultDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 5);
  return d.toISOString().slice(0, 10);
}

export const TaskManagementSection: React.FC<TaskManagementSectionProps> = ({
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  isAdmin = true,
  currentMemberRole = 'admin',
  company,
  employees,
  workerPortals,
  tasks,
  loading,
  onTriggerGamificationSync,
  onOpenGmail,
  onNotifyToast,
}) => {
  const today = todayIso();
  const normalizedUserEmail = currentUserEmail.trim().toLowerCase();
  const isCompanyAdmin = Boolean(isAdmin) || currentMemberRole === 'admin';
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status !== 'Cessado'),
    [employees]
  );

  const myLinkedEmployee = useMemo(
    () => findLinkedEmployeeForUser(activeEmployees, currentUserEmail, Boolean(isAdmin)),
    [activeEmployees, currentUserEmail, isAdmin]
  );

  const isTaskAssignedToMe = useMemo(() => {
    return (t: WorkerTaskRecord): boolean => {
      if (
        t.assigneeType === 'self' &&
        normalizedUserEmail &&
        (t.assignedByEmail || '').trim().toLowerCase() === normalizedUserEmail
      ) {
        return true;
      }
      if (myLinkedEmployee && t.employeeId && t.employeeId === myLinkedEmployee.id) {
        return true;
      }
      if (
        normalizedUserEmail &&
        (t.assigneeEmail || '').trim().toLowerCase() === normalizedUserEmail
      ) {
        return true;
      }
      return false;
    };
  }, [myLinkedEmployee, normalizedUserEmail]);

  const portalByEmployeeId = useMemo(() => {
    const map = new Map<string, WorkerPortalProfile>();
    for (const p of workerPortals) {
      const prev = map.get(p.employeeId);
      if (!prev || (!prev.active && p.active)) {
        map.set(p.employeeId, p);
      }
    }
    return map;
  }, [workerPortals]);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<'Todos' | 'apagadas' | WorkerTaskStatus>('Todos');
  const [priorityFilter, setPriorityFilter] = useState<'Todos' | WorkerTaskPriority>('Todos');
  const [categoryFilter, setCategoryFilter] = useState<'Todos' | WorkerTaskCategory>('Todos');
  const [scopeFilter, setScopeFilter] = useState<'todos' | 'mine' | 'workers' | 'worker_self' | 'self'>(
    currentMemberRole === 'membro' ? 'mine' : 'todos'
  );
  const [sort, setSort] = useState<
    SortState<'task' | 'assignee' | 'category' | 'priority' | 'dueDate' | 'status' | 'rating'>
  >({ key: 'dueDate', dir: 'asc' });

  // Create / Edit Task Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkerTaskRecord | null>(null);
  const [assigneeType, setAssigneeType] = useState<'worker' | 'self'>('worker');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [syncSelfToPortal, setSyncSelfToPortal] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<WorkerTaskCategory>('Operacional');
  const [priority, setPriority] = useState<WorkerTaskPriority>('Normal');
  const [dueDate, setDueDate] = useState(defaultDueDate());
  const [reminderThresholdDays, setReminderThresholdDays] = useState<number>(1);
  const [notifyByEmail, setNotifyByEmail] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail & Evaluation Modal
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || null,
    [tasks, selectedTaskId]
  );
  const [evalStars, setEvalStars] = useState<number>(5);
  const [evalNote, setEvalNote] = useState('');
  const [savingEval, setSavingEval] = useState(false);
  const [selfCompleteNote, setSelfCompleteNote] = useState('');
  const [completingSelf, setCompletingSelf] = useState(false);
  const [assigneeRespondBusy, setAssigneeRespondBusy] = useState<string | null>(null);
  const [showAssigneeRejectBox, setShowAssigneeRejectBox] = useState(false);
  const [assigneeRejectReason, setAssigneeRejectReason] = useState('');
  const [detailError, setDetailError] = useState<string | null>(null);

  // Worker Self-Task Approval state
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [approvalRejectReason, setApprovalRejectReason] = useState('');
  const [showApprovalRejectInput, setShowApprovalRejectInput] = useState(false);

  // Manual Deadline Reminder Modal
  const [reminderTarget, setReminderTarget] = useState<WorkerTaskRecord | null>(null);
  const [reminderMessage, setReminderMessage] = useState('');
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderError, setReminderError] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<WorkerTaskRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Worker evaluation response & LGT disobedience state
  const [evalRespBusy, setEvalRespBusy] = useState(false);
  const [showHrReevalBox, setShowHrReevalBox] = useState(false);
  const [hrReevalNote, setHrReevalNote] = useState('');
  const [disobTarget, setDisobTarget] = useState<WorkerTaskRecord | null>(null);
  const [disobNote, setDisobNote] = useState('');
  const [disobSaving, setDisobSaving] = useState(false);

  const selectedEmployee = useMemo(
    () => activeEmployees.find((e) => e.id === selectedEmployeeId) || null,
    [activeEmployees, selectedEmployeeId]
  );

  // KPIs
  const kpis = useMemo(() => {
    const active = tasks.filter((t) => !t.deletedAtIso && t.status !== 'cancelada');
    const deletedCount = tasks.filter((t) => Boolean(t.deletedAtIso)).length;
    const awaitingApproval = active.filter((t) => t.status === 'aguarda_aprovacao').length;
    const awaitingAccept = active.filter((t) => t.status === 'aguarda_aceitacao').length;
    const inProgress = active.filter((t) => t.status === 'em_curso').length;
    const awaitingEval = active.filter((t) => t.status === 'concluida').length;
    const evaluated = active.filter((t) => t.status === 'avaliada');
    const overdue = active.filter(
      (t) =>
        (t.status === 'em_curso' ||
          t.status === 'aguarda_aceitacao' ||
          t.status === 'aguarda_aprovacao') &&
        Boolean(t.dueDate) &&
        t.dueDate < today
    ).length;
    const avgStars =
      evaluated.length > 0
        ? (
            evaluated.reduce((acc, t) => acc + (t.evaluationStars || 0), 0) / evaluated.length
          ).toFixed(1)
        : '—';
    return {
      total: active.length,
      deletedCount,
      awaitingApproval,
      awaitingAccept,
      inProgress,
      awaitingEval,
      overdue,
      evaluatedCount: evaluated.length,
      avgStars,
    };
  }, [tasks, today]);

  const myTasksSummary = useMemo(() => {
    const mine = tasks.filter((t) => !t.deletedAtIso && t.status !== 'cancelada' && isTaskAssignedToMe(t));
    const pendingAccept = mine.filter((t) => t.status === 'aguarda_aceitacao').length;
    const inProgress = mine.filter((t) => t.status === 'em_curso').length;
    return {
      total: mine.length,
      pendingAccept,
      inProgress,
      actionable: pendingAccept + inProgress,
    };
  }, [tasks, isTaskAssignedToMe]);

  const filteredTasks = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (statusFilter === 'apagadas') {
        if (!t.deletedAtIso) return false;
      } else if (statusFilter !== 'Todos') {
        if (t.deletedAtIso || t.status !== statusFilter) return false;
      }
      if (priorityFilter !== 'Todos' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'Todos' && t.category !== categoryFilter) return false;
      if (scopeFilter === 'mine' && !isTaskAssignedToMe(t)) return false;
      if (scopeFilter === 'workers' && t.assigneeType !== 'worker') return false;
      if (scopeFilter === 'worker_self' && t.origin !== 'worker_self') return false;
      if (scopeFilter === 'self' && t.assigneeType !== 'self') return false;
      if (!q) return true;
      return (
        t.code.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.assigneeName.toLowerCase().includes(q) ||
        t.assigneeMec.toLowerCase().includes(q) ||
        t.assigneeDepartment.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });

    const priorityRank: Record<WorkerTaskPriority, number> = {
      Normal: 1,
      Alta: 2,
      Urgente: 3,
    };
    const statusRank: Record<WorkerTaskStatus, number> = {
      aguarda_aprovacao: 0,
      aguarda_aceitacao: 1,
      em_curso: 2,
      concluida: 3,
      recusada: 4,
      avaliada: 5,
      cancelada: 6,
    };

    return sortListBy(list, sort, (t, key) => {
      switch (key) {
        case 'task':
          return `${t.code} ${t.title}`;
        case 'assignee':
          return t.assigneeName;
        case 'category':
          return t.category;
        case 'priority':
          return priorityRank[t.priority] ?? 0;
        case 'dueDate':
          return t.dueDate || '9999-99-99';
        case 'status':
          return statusRank[t.status] ?? 9;
        case 'rating':
          return t.evaluationStars || 0;
      }
    });
  }, [
    tasks,
    deferredSearch,
    statusFilter,
    priorityFilter,
    categoryFilter,
    scopeFilter,
    sort,
  ]);

  const openCreateModal = () => {
    setEditingTask(null);
    setAssigneeType(currentMemberRole === 'membro' ? 'self' : 'worker');
    setSelectedEmployeeId('');
    setSyncSelfToPortal(Boolean(myLinkedEmployee));
    setTitle('');
    setDescription('');
    setCategory('Operacional');
    setPriority('Normal');
    setDueDate(defaultDueDate());
    setReminderThresholdDays(1);
    setNotifyByEmail(false);
    setFormError(null);
    setCreateOpen(true);
  };

  const openEditModal = (task: WorkerTaskRecord) => {
    setEditingTask(task);
    setAssigneeType(task.assigneeType);
    setSelectedEmployeeId(task.employeeId);
    setTitle(task.title);
    setDescription(task.description);
    setCategory(task.category);
    setPriority(task.priority);
    setDueDate(task.dueDate);
    setReminderThresholdDays(
      task.reminderThresholdDays || getDefaultReminderThresholdDays(task.priority)
    );
    setNotifyByEmail(false);
    setFormError(null);
    setCreateOpen(true);
  };

  const openDetailModal = (task: WorkerTaskRecord) => {
    setSelectedTaskId(task.id);
    setEvalStars(task.evaluationStars >= 1 ? task.evaluationStars : 5);
    setEvalNote(task.evaluationNote || '');
    setSelfCompleteNote(task.completionNote || '');
    setShowAssigneeRejectBox(false);
    setAssigneeRejectReason('');
    setApprovalRejectReason('');
    setShowApprovalRejectInput(false);
    setDetailError(null);
  };

  const openReminderModal = (task: WorkerTaskRecord) => {
    const ds = computeTaskDeadlineStatus(task);
    const defaultMsg =
      ds.state === 'overdue' && ds.daysLeft !== null
        ? `Atenção: o prazo da tarefa ${task.code} (${task.title}) expirou em ${formatDatePt(task.dueDate)} (${Math.abs(ds.daysLeft)} dia(s) em atraso). Por favor actualize e conclua com urgência.`
        : ds.state === 'due_today'
        ? `Lembrete urgente: o prazo da tarefa ${task.code} (${task.title}) termina hoje (${formatDatePt(task.dueDate)}). Por favor assegure a sua entrega atempada.`
        : `Lembrete de limiar de prazo: a tarefa ${task.code} (${task.title}) vence em ${formatDatePt(task.dueDate)}. Por favor acompanhe o cumprimento dentro do prazo estabelecido.`;
    setReminderTarget(task);
    setReminderMessage(defaultMsg);
    setReminderError(null);
  };

  const handleReviewApproval = async (
    task: WorkerTaskRecord,
    decision: 'approve' | 'reject',
    reason = ''
  ) => {
    setApprovalBusyId(task.id);
    setDetailError(null);
    try {
      await reviewWorkerSelfTaskApproval({
        task,
        decision,
        reviewerName: currentUserName,
        reviewerEmail: currentUserEmail,
        rejectionReason: reason,
      });
      setShowApprovalRejectInput(false);
      setApprovalRejectReason('');
      onTriggerGamificationSync?.();
      onNotifyToast?.({
        title: decision === 'approve' ? 'Tarefa aprovada' : 'Aprovação recusada',
        body:
          decision === 'approve'
            ? `${task.code} aprovada! ${task.assigneeName} foi notificado(a) e a tarefa passa a contar para avaliação e gamificação.`
            : `${task.code} não foi aprovada para gamificação. Mantém-se como tarefa pessoal do trabalhador.`,
        tone: decision === 'approve' ? 'success' : 'info',
      });
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Não foi possível registar a decisão de aprovação.'
      );
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleSendDeadlineReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTarget) return;
    const cleanMsg = reminderMessage.trim();
    if (cleanMsg.length < 5) {
      setReminderError('Escreva uma mensagem de aviso com pelo menos 5 caracteres.');
      return;
    }
    setSendingReminder(true);
    setReminderError(null);
    try {
      await sendTaskDeadlineReminder({
        task: reminderTarget,
        senderName: currentUserName,
        message: cleanMsg,
      });
      onNotifyToast?.({
        title: 'Notificação de prazo enviada',
        body: `Alerta imediato enviado a ${reminderTarget.assigneeName} no Portal do Trabalhador (${reminderTarget.code}).`,
        tone: 'success',
      });
      setReminderTarget(null);
      setReminderMessage('');
    } catch (err) {
      setReminderError(
        err instanceof Error ? err.message : 'Não foi possível enviar a notificação de prazo.'
      );
    } finally {
      setSendingReminder(false);
    }
  };

  const handleSubmitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Indique o título da tarefa.');
      return;
    }
    if (!dueDate) {
      setFormError('Defina o prazo limite de conclusão.');
      return;
    }
    if (!editingTask && assigneeType === 'worker' && !selectedEmployee) {
      setFormError('Seleccione o trabalhador a quem pretende atribuir a tarefa.');
      return;
    }

    setSavingTask(true);
    try {
      if (editingTask) {
        await updateWorkerTaskDetails({
          task: editingTask,
          title,
          description,
          category,
          priority,
          dueDate,
          reminderThresholdDays,
        });
        setCreateOpen(false);
        setEditingTask(null);
        onNotifyToast?.({
          title: 'Tarefa actualizada',
          body: `${editingTask.code} — «${title.trim()}» foi guardada com sucesso.`,
          tone: 'success',
        });
      } else {
        let resolvedPortalKey = '';
        let autoProvisionedNote = '';
        const targetEmployee =
          assigneeType === 'worker'
            ? selectedEmployee
            : syncSelfToPortal
            ? myLinkedEmployee
            : null;

        if (targetEmployee) {
          const existingPortal = portalByEmployeeId.get(targetEmployee.id);
          if (existingPortal?.active && existingPortal.portalKey) {
            resolvedPortalKey = existingPortal.portalKey;
          } else if (targetEmployee.mecNumber?.trim()) {
            const provisioned = await provisionWorkerCredential({
              ownerId: workspaceOwnerId,
              company,
              employee: targetEmployee,
              existingPortal: existingPortal || null,
            });
            resolvedPortalKey = provisioned.portal.portalKey;
            autoProvisionedNote = ' (Portal do Trabalhador activado automaticamente)';
          }
        }

        const nextCode = generateNextTaskCode(tasks);
        const created = await createWorkerTask({
          ownerId: workspaceOwnerId,
          code: nextCode,
          assigneeType,
          employee: targetEmployee,
          portalKey: resolvedPortalKey,
          syncSelfToWorkerPortal: assigneeType === 'self' && Boolean(targetEmployee) && Boolean(resolvedPortalKey),
          selfName: currentUserName,
          selfEmail: currentUserEmail,
          selfDepartment: myLinkedEmployee?.department || 'Gestão / RH',
          title,
          description,
          category,
          priority,
          dueDate,
          reminderThresholdDays,
          assignedByName: currentUserName,
          assignedByEmail: currentUserEmail,
        });

        setCreateOpen(false);
        onTriggerGamificationSync?.();
        onNotifyToast?.({
          title: 'Tarefa criada e atribuída',
          body:
            assigneeType === 'worker'
              ? `${created.code} atribuída a ${created.assigneeName}. Notificação enviada para o Portal (prazo de 24h para aceitação)${autoProvisionedNote}.`
              : resolvedPortalKey
              ? `${created.code} criada e sincronizada entre o Ambiente Admin e o seu Portal (/worker)${autoProvisionedNote}.`
              : `${created.code} criada e atribuída a si próprio com prazo até ${formatDatePt(dueDate)}.`,
          tone: 'success',
        });

        if (notifyByEmail && created.assigneeEmail && onOpenGmail) {
          onOpenGmail({
            titleOverride: `Notificar Tarefa — ${created.code}`,
            subtitleOverride: 'Envio opcional por e-mail em complemento à notificação no Portal do Trabalhador.',
            recipients: [
              {
                label: `${created.assigneeName}${created.assigneeMec ? ` (${created.assigneeMec})` : ''}`,
                email: created.assigneeEmail,
                defaultChecked: true,
              },
            ],
            subject: `[NOVA TAREFA ${created.code}] ${created.title} — Prazo ${formatDatePt(created.dueDate)}`,
            body: [
              `Exmo(a). Sr(a). **${created.assigneeName}**,`,
              '',
              `Foi-lhe atribuída uma nova tarefa por **${currentUserName}** na organização **${company.companyName}**.`,
              '',
              `**Código:** ${created.code}`,
              `**Tarefa:** ${created.title}`,
              `**Categoria:** ${created.category}`,
              `**Prioridade:** ${created.priority}`,
              `**Prazo de Conclusão:** ${formatDatePt(created.dueDate)}`,
              created.description ? `\n**Descrição / Instruções:**\n${created.description}` : '',
              '',
              'Aceda ao **Portal do Trabalhador** no prazo máximo de **24 horas** para aceitar a tarefa ou apresentar a devida justificação.',
            ]
              .filter(Boolean)
              .join('\n'),
          });
        }
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível guardar a tarefa.'
      );
    } finally {
      setSavingTask(false);
    }
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask) return;
    setSavingEval(true);
    setDetailError(null);
    try {
      await evaluateWorkerTask({
        task: selectedTask,
        evaluationStars: evalStars,
        evaluationNote: evalNote,
        evaluatedByName: currentUserName,
        evaluatedByEmail: currentUserEmail,
      });
      onTriggerGamificationSync?.();
      onNotifyToast?.({
        title: 'Avaliação registada',
        body: `${selectedTask.code} avaliada com ${evalStars} estrela(s). Classificação de gamificação actualizada.`,
        tone: 'success',
      });
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Não foi possível guardar a avaliação.'
      );
    } finally {
      setSavingEval(false);
    }
  };

  const handleSelfComplete = async () => {
    if (!selectedTask) return;
    setCompletingSelf(true);
    setDetailError(null);
    try {
      await completeWorkerTask({
        task: selectedTask,
        completionNote: selfCompleteNote,
      });
      onTriggerGamificationSync?.();
      onNotifyToast?.({
        title: 'Tarefa marcada como concluída',
        body: selectedTask.portalKey
          ? `${selectedTask.code} concluída e sincronizada com o Portal do Trabalhador.`
          : `${selectedTask.code} concluída com sucesso.`,
        tone: 'success',
      });
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Não foi possível concluir a tarefa.'
      );
    } finally {
      setCompletingSelf(false);
    }
  };

  const handleAssigneeRespond = async (
    task: WorkerTaskRecord,
    decision: 'accept' | 'reject',
    reason = ''
  ) => {
    if (decision === 'reject' && reason.trim().length < 5) {
      setDetailError('Indique uma justificação clara com pelo menos 5 caracteres para recusar.');
      return;
    }
    setAssigneeRespondBusy(task.id);
    setDetailError(null);
    try {
      const res = await respondToWorkerTask({
        task,
        decision,
        rejectionReason: reason.trim(),
      });
      setShowAssigneeRejectBox(false);
      setAssigneeRejectReason('');
      onTriggerGamificationSync?.();
      onNotifyToast?.({
        title: decision === 'accept' ? 'Tarefa aceite' : 'Recusa registada',
        body:
          decision === 'accept'
            ? `${task.code} aceite (${res.responseHours}h) e sincronizada entre o Ambiente Admin e o Portal (/worker).`
            : `${task.code} recusada com justificação registada e sincronizada.`,
        tone: decision === 'accept' ? 'success' : 'info',
      });
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Não foi possível registar a sua resposta.'
      );
    } finally {
      setAssigneeRespondBusy(null);
    }
  };

  const handleCancelOrReopen = async (task: WorkerTaskRecord, nextStatus: WorkerTaskStatus) => {
    setDetailError(null);
    try {
      await updateWorkerTaskDetails({ task, status: nextStatus });
      onTriggerGamificationSync?.();
      onNotifyToast?.({
        title: nextStatus === 'cancelada' ? 'Tarefa cancelada' : 'Tarefa reaberta',
        body: `${task.code} passou para o estado «${WORKER_TASK_STATUS_LABELS[nextStatus]}».`,
        tone: 'success',
      });
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Não foi possível actualizar o estado.'
      );
    }
  };

  const handleConfirmDelete = async (reason?: string) => {
    if (!deleteTarget) return;
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 5) return;
    setDeleting(true);
    try {
      const code = deleteTarget.code;
      await deleteWorkerTask({
        task: deleteTarget,
        deletionReason: cleanReason,
        deletedByName: currentUserName,
        deletedByEmail: currentUserEmail,
      });
      setDeleteTarget(null);
      onTriggerGamificationSync?.();
      onNotifyToast?.({
        title: 'Tarefa apagada com registo',
        body: `A tarefa ${code} foi marcada como apagada com justificação visível para RH e trabalhador.`,
        tone: 'info',
      });
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Não foi possível eliminar a tarefa.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleHrSelfRespondEval = async (
    task: WorkerTaskRecord,
    decision: 'aceite' | 'reavaliacao_pedida'
  ) => {
    if (decision === 'reavaliacao_pedida' && hrReevalNote.trim().length < 5) {
      setDetailError('Indique o motivo do pedido de reavaliação (mín. 5 caracteres).');
      return;
    }
    setEvalRespBusy(true);
    setDetailError(null);
    try {
      await respondToTaskEvaluation({
        task,
        decision,
        note: decision === 'reavaliacao_pedida' ? hrReevalNote.trim() : '',
      });
      setShowHrReevalBox(false);
      setHrReevalNote('');
      onNotifyToast?.({
        title: decision === 'aceite' ? 'Avaliação aceite' : 'Reavaliação solicitada',
        body: `${task.code} actualizada com sucesso.`,
        tone: 'success',
      });
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Não foi possível registar a resposta.'
      );
    } finally {
      setEvalRespBusy(false);
    }
  };

  const handleConfirmHrDisobedience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disobTarget) return;
    setDisobSaving(true);
    try {
      await recordTaskDisobedienceByHr({
        task: disobTarget,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        note: disobNote,
      });
      onNotifyToast?.({
        title: 'Desobediência registada (LGT)',
        body: `Registo LGT aplicado à tarefa ${disobTarget.code} por falta de resposta à avaliação.`,
        tone: 'warning',
      });
      setDisobTarget(null);
      setDisobNote('');
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Erro ao registar desobediência.'
      );
    } finally {
      setDisobSaving(false);
    }
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'Todos' ||
    priorityFilter !== 'Todos' ||
    categoryFilter !== 'Todos' ||
    scopeFilter !== 'todos';

  return (
    <div className="space-y-5">
      {/* Section Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">
            Gestão &amp; Atribuição de Tarefas
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Crie tarefas para qualquer trabalhador ou para si próprio. Os trabalhadores têm 24 horas no Portal para aceitar ou justificar e o desempenho alimenta directamente a gamificação.
          </p>
        </div>
      </div>

      <FloatingActionButton
        label="Nova Tarefa"
        shortLabel="Nova Tarefa"
        onClick={openCreateModal}
        environment="hr"
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Activas</span>
            <ClipboardList className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {loading ? '—' : kpis.total}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{kpis.inProgress} em curso</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Aguardam 24h</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="font-mono text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {loading ? '—' : kpis.awaitingAccept}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Resposta do trabalhador</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Por Avaliar</span>
            <Award className="w-4 h-4 text-indigo-700" />
          </div>
          <p className="font-mono text-2xl font-bold text-indigo-700 mt-1.5 tabular-nums">
            {loading ? '—' : kpis.awaitingEval}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Concluídas aguardam nota</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Em Atraso</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p
            className={`font-mono text-2xl font-bold mt-1.5 tabular-nums ${
              kpis.overdue > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {loading ? '—' : kpis.overdue}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Prazo ultrapassado</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Média Avaliada</span>
            <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {loading ? '—' : kpis.avgStars === '—' ? '—' : `${kpis.avgStars} ★`}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{kpis.evaluatedCount} avaliada(s)</p>
        </div>
      </div>

      {/* Pending Worker Self-Task Approvals Alert Banner */}
      {kpis.awaitingApproval > 0 && (
        <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-violet-950">
            <ShieldCheck className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Aprovação Hierárquica Pendente:</strong> existem{' '}
              <strong>{kpis.awaitingApproval} tarefa(s) proposta(s) por trabalhadores</strong> a
              aguardar a sua aprovação para contar na avaliação e gamificação.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('aguarda_aprovacao')}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg shrink-0 whitespace-nowrap"
          >
            Rever Aprovações ({kpis.awaitingApproval})
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        {(myTasksSummary.total > 0 || Boolean(myLinkedEmployee)) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setScopeFilter('todos')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  scopeFilter !== 'mine'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Visão da Empresa ({kpis.total})
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('mine')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  scopeFilter === 'mine'
                    ? 'bg-blue-900 text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                As Minhas Tarefas ({myTasksSummary.total})
                {myTasksSummary.pendingAccept > 0 && (
                  <span
                    className={`px-1.5 py-0.2 text-[10px] font-bold rounded ${
                      scopeFilter === 'mine'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {myTasksSummary.pendingAccept} p/ aceitar
                  </span>
                )}
              </button>
            </div>
            {myLinkedEmployee && (
              <span className="text-[11px] text-slate-500">
                Sincronizado com Portal (/worker):{' '}
                <strong className="text-slate-700">{myLinkedEmployee.fullName}</strong>
                {myLinkedEmployee.mecNumber ? ` · ${myLinkedEmployee.mecNumber}` : ''}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar tarefa, código, trabalhador ou departamento..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scopeFilter}
              onChange={(e) =>
                setScopeFilter(e.target.value as 'todos' | 'mine' | 'workers' | 'worker_self' | 'self')
              }
              className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="todos">Todos os responsáveis</option>
              <option value="mine">As Minhas Tarefas ({myTasksSummary.total})</option>
              <option value="workers">Trabalhadores (Todas)</option>
              <option value="worker_self">Auto-propostas por Trabalhadores</option>
              <option value="self">Criadas para Mim Mesmo</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Todos' | 'apagadas' | WorkerTaskStatus)}
              className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">Todos os estados</option>
              {(Object.keys(WORKER_TASK_STATUS_LABELS) as WorkerTaskStatus[]).map((st) => (
                <option key={st} value={st}>
                  {WORKER_TASK_STATUS_LABELS[st]}
                </option>
              ))}
              <option value="apagadas">Apagadas pelo Superior ({kpis.deletedCount})</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'Todos' | WorkerTaskPriority)}
              className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">Todas prioridades</option>
              {WORKER_TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'Todos' | WorkerTaskCategory)}
              className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">Todas categorias</option>
              {WORKER_TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('Todos');
                  setPriorityFilter('Todos');
                  setCategoryFilter('Todos');
                  setScopeFilter('todos');
                }}
                className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tasks Table (Sortable by every header column) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="px-6 py-14 text-center max-w-md mx-auto">
            <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-900">
              {hasActiveFilters
                ? 'Nenhuma tarefa corresponde aos filtros aplicados'
                : 'Ainda não existem tarefas criadas'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {hasActiveFilters
                ? 'Ajuste os critérios de pesquisa ou limpe os filtros.'
                : 'Clique em «Nova Tarefa» para atribuir tarefas a qualquer trabalhador da empresa ou a si próprio.'}
            </p>
            {!hasActiveFilters && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Criar Primeira Tarefa
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <SortableTh
                    label="Código & Tarefa"
                    sortKey="task"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Responsável"
                    sortKey="assignee"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Categoria"
                    sortKey="category"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Prioridade"
                    sortKey="priority"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Prazo"
                    sortKey="dueDate"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Estado"
                    sortKey="status"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Avaliação"
                    sortKey="rating"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acções</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTasks.map((task) => {
                  const isDeleted = Boolean(task.deletedAtIso);
                  const deadlineInfo = computeTaskDeadlineStatus(task);
                  const isOverdue = !isDeleted && deadlineInfo.state === 'overdue';
                  const isDueToday = !isDeleted && deadlineInfo.state === 'due_today';
                  const isWithinThreshold = !isDeleted && deadlineInfo.state === 'within_threshold';
                  const isWorkerSelf = task.origin === 'worker_self';
                  const assignedToMe = isTaskAssignedToMe(task);
                  const canManageRow =
                    !isDeleted &&
                    (isCompanyAdmin ||
                      (currentMemberRole === 'instrutor' && !assignedToMe) ||
                      (normalizedUserEmail !== '' &&
                        (task.assignedByEmail || '').trim().toLowerCase() === normalizedUserEmail));
                  const canApproveOrEvalRow =
                    !isDeleted &&
                    (isCompanyAdmin || currentMemberRole === 'instrutor') &&
                    (!assignedToMe || Boolean(isAdmin));
                  const canNotifyDeadline =
                    canManageRow &&
                    task.assigneeType === 'worker' &&
                    Boolean(task.portalKey) &&
                    (task.status === 'aguarda_aceitacao' ||
                      task.status === 'aguarda_aprovacao' ||
                      task.status === 'em_curso');
                  const acceptCountdown =
                    !isDeleted && task.status === 'aguarda_aceitacao'
                      ? format24hRemaining(task.acceptDeadlineIso)
                      : null;

                  return (
                    <tr
                      key={task.id}
                      onClick={() => openDetailModal(task)}
                      className={`hover:bg-slate-50/90 transition-colors cursor-pointer ${
                        isDeleted ? 'bg-rose-50/40 opacity-85' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 max-w-[260px]">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-blue-900 font-semibold">
                          <span>{task.code}</span>
                          {isDeleted && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-300 text-rose-800 font-sans text-[10px] font-bold">
                              Apagada
                            </span>
                          )}
                          {assignedToMe && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 font-sans text-[10px] font-semibold">
                              Minha
                            </span>
                          )}
                          {task.assigneeType === 'self' && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-sans text-[10px] font-semibold">
                              Própria
                            </span>
                          )}
                          {isWorkerSelf && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-800 font-sans text-[10px] font-semibold">
                              Auto-proposta
                            </span>
                          )}
                        </div>
                        <p className={`font-semibold truncate mt-0.5 ${isDeleted ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                          {task.title}
                        </p>
                        {isDeleted && task.deletionReason ? (
                          <p className="text-[11px] text-rose-700 truncate mt-0.5">
                            Justificação: {task.deletionReason}
                          </p>
                        ) : task.description ? (
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {task.description}
                          </p>
                        ) : null}
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="text-xs font-semibold text-slate-900">
                          {task.assigneeName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {task.assigneeMec ? `${task.assigneeMec} · ` : ''}
                          {task.assigneeDepartment || '—'}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {task.category}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${priorityStyle(
                            task.priority
                          )}`}
                        >
                          {task.priority}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p
                          className={`font-mono text-xs tabular-nums ${
                            isOverdue
                              ? 'text-rose-700 font-bold'
                              : isDueToday || isWithinThreshold
                              ? 'text-amber-800 font-semibold'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatDatePt(task.dueDate)}
                        </p>
                        {isOverdue && deadlineInfo.daysLeft !== null && (
                          <p className="text-[10px] font-semibold text-rose-600">
                            Atraso ({Math.abs(deadlineInfo.daysLeft)}d)
                          </p>
                        )}
                        {isDueToday && (
                          <p className="text-[10px] font-semibold text-amber-700">Vence hoje</p>
                        )}
                        {isWithinThreshold && deadlineInfo.daysLeft !== null && (
                          <p className="text-[10px] font-semibold text-amber-700">
                            Limiar ({deadlineInfo.daysLeft}d)
                          </p>
                        )}
                        {(task.managerReminderCount || 0) > 0 && (
                          <p className="text-[10px] text-slate-500 font-mono">
                            Aviso enviado ({task.managerReminderCount}×)
                          </p>
                        )}
                        {task.status === 'concluida' || task.status === 'avaliada' ? (
                          <p
                            className={`text-[10px] font-medium ${
                              task.completedOnTime ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {task.completedOnTime ? 'Entregue no prazo' : 'Entregue fora do prazo'}
                          </p>
                        ) : null}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isDeleted ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold bg-rose-50 text-rose-800 border-rose-200">
                            Apagada pelo Superior
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${statusStyle(
                              task.status
                            )}`}
                          >
                            {WORKER_TASK_STATUS_LABELS[task.status]}
                          </span>
                        )}
                        {acceptCountdown && (
                          <p
                            className={`text-[10px] font-mono mt-0.5 ${
                              acceptCountdown.expired
                                ? 'text-rose-700 font-semibold'
                                : acceptCountdown.urgent
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            {acceptCountdown.text}
                          </p>
                        )}
                        {isWorkerSelf && task.approvalStatus === 'rejeitada' && (
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            Sem gamificação (recusada)
                          </p>
                        )}
                        {task.status === 'recusada' && task.rejectionReason && (
                          <p className="text-[10px] text-rose-700 truncate max-w-[160px] mt-0.5">
                            Justificação registada
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {task.evaluationStars > 0 ? (
                          <div className="space-y-1">
                            <div className="inline-flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={`w-3.5 h-3.5 ${
                                    s <= task.evaluationStars
                                      ? 'text-amber-400 fill-amber-400'
                                      : 'text-slate-200 fill-slate-200'
                                  }`}
                                />
                              ))}
                              <span className="ml-1 font-mono text-xs font-bold text-slate-800">
                                {task.evaluationStars}/5
                              </span>
                            </div>
                            {task.status === 'avaliada' && (() => {
                              const evalResp = task.workerEvalResponseStatus || 'pendente';
                              return (
                                <p
                                  className={`text-[10px] font-semibold ${
                                    evalResp === 'desobediencia_registada'
                                      ? 'text-rose-700'
                                      : evalResp === 'reavaliacao_pedida'
                                      ? 'text-indigo-700'
                                      : evalResp === 'aceite'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {EVALUATION_RESPONSE_STATUS_LABELS[evalResp]}
                                </p>
                              );
                            })()}
                          </div>
                        ) : task.status === 'concluida' &&
                          !(isWorkerSelf && !task.countsForGamification) ? (
                          <span className="text-[11px] font-semibold text-indigo-700">
                            Por avaliar
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {!isDeleted && assignedToMe && task.status === 'aguarda_aceitacao' && (
                            <button
                              type="button"
                              disabled={assigneeRespondBusy === task.id}
                              onClick={() => handleAssigneeRespond(task, 'accept')}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap disabled:opacity-60"
                            >
                              {assigneeRespondBusy === task.id ? '...' : 'Aceitar'}
                            </button>
                          )}
                          {canApproveOrEvalRow && task.status === 'aguarda_aprovacao' && (
                            <button
                              type="button"
                              disabled={approvalBusyId === task.id}
                              onClick={() => handleReviewApproval(task, 'approve')}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap disabled:opacity-60"
                            >
                              {approvalBusyId === task.id ? '...' : 'Aprovar'}
                            </button>
                          )}
                          {canApproveOrEvalRow &&
                            task.status === 'concluida' &&
                            !(isWorkerSelf && !task.countsForGamification) && (
                              <button
                                type="button"
                                onClick={() => openDetailModal(task)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-md whitespace-nowrap"
                              >
                                Avaliar
                              </button>
                            )}
                          {canNotifyDeadline && (
                            <button
                              type="button"
                              onClick={() => openReminderModal(task)}
                              title="Notificar trabalhador sobre o limiar do prazo"
                              className={`p-1.5 rounded-md transition-colors ${
                                isOverdue || isDueToday || isWithinThreshold
                                  ? 'text-amber-700 bg-amber-50 hover:bg-amber-100'
                                  : 'text-slate-500 hover:text-amber-700 hover:bg-amber-50'
                              }`}
                            >
                              <BellRing className="w-4 h-4" />
                            </button>
                          )}
                          {canManageRow && (
                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              title="Editar tarefa"
                              className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canManageRow && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(task)}
                              title="Eliminar tarefa"
                              className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ==================== MODAL: NOVA / EDITAR TAREFA (Estilo Nova Advertência) ==================== */}
      <Modal
        open={createOpen}
        onClose={() => {
          if (savingTask) return;
          setCreateOpen(false);
          setEditingTask(null);
        }}
        title={editingTask ? `Editar Tarefa — ${editingTask.code}` : 'Nova Tarefa & Atribuição'}
        subtitle={
          editingTask
            ? `Responsável: ${editingTask.assigneeName}`
            : 'Defina os detalhes da tarefa, prazo e prioridade. O trabalhador será notificado de imediato no Portal com 24 horas para aceitar ou justificar.'
        }
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={savingTask}
              onClick={() => {
                setCreateOpen(false);
                setEditingTask(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-task-form"
              disabled={savingTask}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {savingTask ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  A guardar...
                </>
              ) : editingTask ? (
                'Guardar Alterações'
              ) : (
                'Criar e Atribuir Tarefa'
              )}
            </button>
          </>
        }
      >
        <form id="worker-task-form" onSubmit={handleSubmitTask} className="space-y-5">
          {formError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          {/* Destinatário (only when creating) */}
          {!editingTask && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide">
                1. Atribuir Tarefa A *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setAssigneeType('worker')}
                  className={`text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                    assigneeType === 'worker'
                      ? 'bg-blue-50/70 border-blue-900 ring-1 ring-blue-900/20'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      assigneeType === 'worker'
                        ? 'bg-blue-900 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Trabalhador da Empresa
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Recebe notificação no Portal (/worker) com 24h para aceitar ou justificar.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setAssigneeType('self')}
                  className={`text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                    assigneeType === 'self'
                      ? 'bg-blue-50/70 border-blue-900 ring-1 ring-blue-900/20'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      assigneeType === 'self'
                        ? 'bg-blue-900 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <User className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Atribuir a Mim Mesmo
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Fica na sua lista pessoal de tarefas em curso ({currentUserName}).
                    </p>
                  </div>
                </button>
              </div>

              {assigneeType === 'worker' && (
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Seleccionar Trabalhador *
                  </label>
                  <EmployeeSearchPicker
                    employees={activeEmployees}
                    value={selectedEmployeeId}
                    onChange={setSelectedEmployeeId}
                    required
                  />
                  {selectedEmployee && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <span className="text-slate-700">
                        <strong>{selectedEmployee.fullName}</strong> · MEC{' '}
                        {selectedEmployee.mecNumber || '—'} · {selectedEmployee.department || '—'}
                      </span>
                      {portalByEmployeeId.get(selectedEmployee.id)?.active ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Portal do Trabalhador activo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-blue-900 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          Portal será activado automaticamente ao atribuir
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {assigneeType === 'self' && (
                <div className="pt-1">
                  {myLinkedEmployee ? (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-blue-950 font-semibold">
                          Perfil de trabalhador associado: {myLinkedEmployee.fullName} (MEC{' '}
                          {myLinkedEmployee.mecNumber || '—'})
                        </span>
                        {myLinkedEmployee.isAdminWorker && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-blue-200 text-[11px] font-semibold text-blue-900">
                            <ShieldCheck className="w-3 h-3" />
                            Admin-Trabalhador
                          </span>
                        )}
                      </div>
                      <label className="flex items-start gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={syncSelfToPortal}
                          onChange={(e) => setSyncSelfToPortal(e.target.checked)}
                          className="mt-0.5 rounded border-blue-300 text-blue-900 focus:ring-blue-900"
                        />
                        <span>
                          Sincronizar também no meu <strong>Portal do Trabalhador (/worker)</strong>{' '}
                          para acompanhar e concluir em ambos os ambientes.
                        </span>
                      </label>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                      Esta tarefa ficará apenas no Ambiente Admin. Para sincronizar também com o
                      Portal do Trabalhador (/worker), associe o seu e-mail ou active{' '}
                      <strong>«Definir como Administrador»</strong> na sua ficha em Dados dos Trabalhadores.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Task Details */}
          <div className="space-y-4">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
              {editingTask ? 'Dados da Tarefa' : '2. Definição, Prazo & Prioridade'}
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título da Tarefa *
              </label>
              <input
                type="text"
                required
                maxLength={180}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Inventário físico do armazém central / Relatório mensal de vendas"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Categoria *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WorkerTaskCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {WORKER_TASK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Prioridade *
                </label>
                <select
                  value={priority}
                  onChange={(e) => {
                    const p = e.target.value as WorkerTaskPriority;
                    setPriority(p);
                    if (!editingTask) {
                      setReminderThresholdDays(getDefaultReminderThresholdDays(p));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {WORKER_TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Prazo de Conclusão *
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Limiar Alerta Automático
                </label>
                <select
                  value={reminderThresholdDays}
                  onChange={(e) => setReminderThresholdDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {WORKER_TASK_REMINDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descrição, Objectivos e Critérios de Entrega
              </label>
              <textarea
                rows={4}
                maxLength={4000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descreva claramente o que deve ser executado, entregáveis esperados e recomendações..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            {!editingTask && assigneeType === 'worker' && selectedEmployee?.email && onOpenGmail && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={notifyByEmail}
                  onChange={(e) => setNotifyByEmail(e.target.checked)}
                  className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                />
                Enviar também notificação complementar por e-mail ({selectedEmployee.email})
              </label>
            )}
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: DETALHE & AVALIAÇÃO DA TAREFA ==================== */}
      {selectedTask && (
        <Modal
          open={Boolean(selectedTask)}
          onClose={() => {
            setSelectedTaskId(null);
            setDetailError(null);
          }}
          title={`${selectedTask.code} — ${selectedTask.title}`}
          subtitle={`Responsável: ${selectedTask.assigneeName}${
            selectedTask.assigneeMec ? ` (${selectedTask.assigneeMec})` : ''
          } · Atribuída por ${selectedTask.assignedByName}`}
          size="xl"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                {!selectedTask.deletedAtIso &&
                  (isCompanyAdmin ||
                    (normalizedUserEmail !== '' &&
                      (selectedTask.assignedByEmail || '').trim().toLowerCase() === normalizedUserEmail)) &&
                  selectedTask.status !== 'cancelada' &&
                  selectedTask.status !== 'avaliada' && (
                    <button
                      type="button"
                      onClick={() => handleCancelOrReopen(selectedTask, 'cancelada')}
                      className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                    >
                      Cancelar Tarefa
                    </button>
                  )}
                {!selectedTask.deletedAtIso &&
                  isCompanyAdmin &&
                  (selectedTask.status === 'recusada' || selectedTask.status === 'cancelada') && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCancelOrReopen(
                          selectedTask,
                          selectedTask.assigneeType === 'worker' ? 'aguarda_aceitacao' : 'em_curso'
                        )
                      }
                      className="px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
                    >
                      Reabrir Tarefa
                    </button>
                  )}
                {!selectedTask.deletedAtIso &&
                  isCompanyAdmin &&
                  selectedTask.assigneeType === 'worker' &&
                  Boolean(selectedTask.portalKey) &&
                  (selectedTask.status === 'aguarda_aceitacao' ||
                    selectedTask.status === 'aguarda_aprovacao' ||
                    selectedTask.status === 'em_curso') && (
                    <button
                      type="button"
                      onClick={() => openReminderModal(selectedTask)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      Notificar Prazo
                    </button>
                  )}
                {!selectedTask.deletedAtIso && isCompanyAdmin && selectedTask.assigneeEmail && onOpenGmail && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenGmail({
                        titleOverride: `Notificar — ${selectedTask.code}`,
                        recipients: [
                          {
                            label: selectedTask.assigneeName,
                            email: selectedTask.assigneeEmail,
                            defaultChecked: true,
                          },
                        ],
                        subject: `[TAREFA ${selectedTask.code}] ${selectedTask.title}`,
                        body: `Exmo(a). Sr(a). **${selectedTask.assigneeName}**,\n\nSolicita-se ponto de situação relativamente à tarefa **${selectedTask.code} — ${selectedTask.title}** (Prazo: ${formatDatePt(selectedTask.dueDate)}).\n\nEstado actual: **${WORKER_TASK_STATUS_LABELS[selectedTask.status]}**.`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Enviar E-mail
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskId(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Fechar
              </button>
            </div>
          }
        >
          <div className="space-y-5">
            {detailError && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {detailError}
              </div>
            )}

            <DeletionAuditCallout
              deletedAtIso={selectedTask.deletedAtIso}
              deletedByName={selectedTask.deletedByName}
              deletedByRole={selectedTask.deletedByRole}
              deletionReason={selectedTask.deletionReason}
              itemLabel="Tarefa"
            />

            {/* Status, Priority, Deadline Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Estado Actual</p>
                <span
                  className={`inline-flex items-center mt-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${statusStyle(
                    selectedTask.status
                  )}`}
                >
                  {WORKER_TASK_STATUS_LABELS[selectedTask.status]}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Prioridade · Categoria</p>
                <p className="font-semibold text-slate-900 mt-1">
                  {selectedTask.priority} · {selectedTask.category}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Prazo de Conclusão</p>
                <p className="font-mono font-bold text-slate-900 mt-1">
                  {formatDatePt(selectedTask.dueDate)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Resposta 24h</p>
                <p className="font-semibold text-slate-900 mt-1">
                  {selectedTask.responseHours >= 0
                    ? `${selectedTask.responseHours}h (${
                        selectedTask.respondedWithin24h ? 'Dentro das 24h' : 'Fora das 24h'
                      })`
                    : format24hRemaining(selectedTask.acceptDeadlineIso).text}
                </p>
              </div>
            </div>

            {/* Description */}
            {selectedTask.description && (
              <div className="rounded-xl border border-slate-200 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  Descrição &amp; Instruções
                </p>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {selectedTask.description}
                </p>
              </div>
            )}

            {/* Worker Self-Task Hierarchical Approval Review Panel */}
            {!selectedTask.deletedAtIso &&
              selectedTask.origin === 'worker_self' &&
              selectedTask.status === 'aguarda_aprovacao' &&
              (isCompanyAdmin || currentMemberRole === 'instrutor') &&
              (!isTaskAssignedToMe(selectedTask) || Boolean(isAdmin)) && (
              <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-violet-950 space-y-1">
                    <p className="font-bold">
                      Pedido de Aprovação Hierárquica (Auto-proposta do Trabalhador)
                    </p>
                    <p className="leading-relaxed">
                      <strong>{selectedTask.assigneeName}</strong> criou esta tarefa e remeteu-a à
                      sua aprovação para poder ser posteriormente avaliada (1–5 estrelas) e
                      contabilizada na gamificação.
                    </p>
                  </div>
                </div>

                {showApprovalRejectInput && (
                  <div className="space-y-2 pt-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Motivo da não aprovação (opcional, visível para o trabalhador)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={approvalRejectReason}
                      onChange={(e) => setApprovalRejectReason(e.target.value)}
                      placeholder="Ex.: Actividade rotineira fora do âmbito de avaliação por objectivos..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={approvalBusyId === selectedTask.id}
                    onClick={() => handleReviewApproval(selectedTask, 'approve')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                  >
                    {approvalBusyId === selectedTask.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ThumbsUp className="w-3.5 h-3.5" />
                    )}
                    Aprovar p/ Avaliação &amp; Gamificação
                  </button>

                  {!showApprovalRejectInput ? (
                    <button
                      type="button"
                      disabled={approvalBusyId === selectedTask.id}
                      onClick={() => setShowApprovalRejectInput(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-800 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                      Não Aprovar
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={approvalBusyId === selectedTask.id}
                      onClick={() =>
                        handleReviewApproval(selectedTask, 'reject', approvalRejectReason)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-60"
                    >
                      Confirmar Não Aprovação (Manter Pessoal)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Rejection Justification Banner */}
            {selectedTask.status === 'recusada' && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-rose-800 text-xs font-bold">
                  <XCircle className="w-4 h-4 shrink-0" />
                  Tarefa Recusada pelo Trabalhador ({formatDateTimePt(selectedTask.rejectedAtIso)})
                </div>
                <p className="text-sm text-rose-950 whitespace-pre-wrap">
                  {selectedTask.rejectionReason || 'Sem justificação registada.'}
                </p>
                <p className="text-[11px] text-rose-700">
                  {selectedTask.respondedWithin24h
                    ? `Justificação enviada dentro das 24h regulamentares (${selectedTask.responseHours}h após atribuição).`
                    : `Justificação enviada fora do prazo de 24h (${selectedTask.responseHours}h após atribuição).`}
                </p>
              </div>
            )}

            {/* Completion Report Banner */}
            {(selectedTask.status === 'concluida' || selectedTask.status === 'avaliada') && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    Concluída em {formatDateTimePt(selectedTask.completedAtIso)}
                  </span>
                  <span
                    className={`font-semibold px-2 py-0.5 rounded ${
                      selectedTask.completedOnTime
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {selectedTask.completedOnTime ? 'Cumprido dentro do prazo' : 'Entregue após o prazo'}
                  </span>
                </div>
                {selectedTask.completionNote && (
                  <p className="text-sm text-slate-800 whitespace-pre-wrap pt-1">
                    {selectedTask.completionNote}
                  </p>
                )}
              </div>
            )}

            {/* Assignee Acceptance / Rejection Panel in Admin Environment */}
            {!selectedTask.deletedAtIso &&
              isTaskAssignedToMe(selectedTask) &&
              selectedTask.status === 'aguarda_aceitacao' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-950 space-y-1">
                    <p className="font-bold">
                      Esta tarefa foi atribuída a si — Resposta em 24h
                    </p>
                    <p className="leading-relaxed">
                      Pode aceitar ou recusar com justificação directamente aqui no Ambiente Admin ou
                      no seu Portal do Trabalhador (/worker). A acção é sincronizada de imediato.
                    </p>
                  </div>
                </div>

                {showAssigneeRejectBox && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Justificação da recusa *
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1500}
                      value={assigneeRejectReason}
                      onChange={(e) => setAssigneeRejectReason(e.target.value)}
                      placeholder="Explique o motivo pelo qual não pode executar esta tarefa..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={assigneeRespondBusy === selectedTask.id}
                    onClick={() => handleAssigneeRespond(selectedTask, 'accept')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                  >
                    {assigneeRespondBusy === selectedTask.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ThumbsUp className="w-3.5 h-3.5" />
                    )}
                    Aceitar Tarefa
                  </button>
                  {!showAssigneeRejectBox ? (
                    <button
                      type="button"
                      disabled={assigneeRespondBusy === selectedTask.id}
                      onClick={() => setShowAssigneeRejectBox(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-800 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                      Recusar c/ Justificação
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={assigneeRespondBusy === selectedTask.id}
                      onClick={() =>
                        handleAssigneeRespond(selectedTask, 'reject', assigneeRejectReason)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-60"
                    >
                      Confirmar Recusa
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Quick Complete for Self-Assigned OR Assigned-to-Me Tasks */}
            {!selectedTask.deletedAtIso &&
              isTaskAssignedToMe(selectedTask) &&
              selectedTask.status === 'em_curso' && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-blue-950">
                    Concluir a Minha Tarefa
                  </p>
                  {selectedTask.portalKey && (
                    <span className="text-[11px] text-blue-900 font-medium">
                      Sincronizado com /worker
                    </span>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={selfCompleteNote}
                  onChange={(e) => setSelfCompleteNote(e.target.value)}
                  placeholder="Nota opcional de conclusão / resultados obtidos..."
                  className="w-full px-3 py-2 text-xs bg-white border border-blue-200 rounded-lg focus:outline-none focus:border-blue-900"
                />
                <button
                  type="button"
                  disabled={completingSelf}
                  onClick={handleSelfComplete}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                >
                  {completingSelf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Marcar como Concluída
                </button>
              </div>
            )}

            {/* Worker Mandatory Evaluation Response & LGT Disobedience Panel */}
            {selectedTask.status === 'avaliada' && (() => {
              const evalResp = selectedTask.workerEvalResponseStatus || 'pendente';
              const isPendingResp = evalResp === 'pendente';
              const isDisob = evalResp === 'desobediencia_registada';
              const canManageEvalDisob =
                (isCompanyAdmin || currentMemberRole === 'instrutor') &&
                (!isTaskAssignedToMe(selectedTask) || Boolean(isAdmin));
              return (
                <div
                  className={`rounded-xl border p-4 space-y-2.5 text-xs ${
                    isDisob
                      ? 'bg-rose-50 border-rose-300 text-rose-950'
                      : isPendingResp
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : evalResp === 'reavaliacao_pedida'
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                      : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold flex items-center gap-1.5">
                      {isDisob ? (
                        <AlertTriangle className="w-4 h-4 text-rose-700" />
                      ) : isPendingResp ? (
                        <AlertCircle className="w-4 h-4 text-amber-700" />
                      ) : evalResp === 'reavaliacao_pedida' ? (
                        <Clock className="w-4 h-4 text-indigo-700" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      )}
                      Resposta do Trabalhador à Avaliação: {EVALUATION_RESPONSE_STATUS_LABELS[evalResp]}
                    </span>
                    {selectedTask.workerEvalRespondedAtIso && !isPendingResp && !isDisob && (
                      <span className="font-mono text-[11px] opacity-80">
                        {formatDateTimePt(selectedTask.workerEvalRespondedAtIso)}
                      </span>
                    )}
                  </div>

                  {isPendingResp && (
                    <p className="leading-relaxed">
                      O trabalhador deve responder obrigatoriamente <strong>«Aceitar»</strong> ou{' '}
                      <strong>«Pedir reavaliação»</strong>. A omissão constitui{' '}
                      <strong>desobediência nos termos da LGT vigente</strong>.
                    </p>
                  )}

                  {evalResp === 'reavaliacao_pedida' && selectedTask.workerEvalResponseNote && (
                    <p className="whitespace-pre-wrap">
                      <strong>Motivo apresentado:</strong> {selectedTask.workerEvalResponseNote}
                    </p>
                  )}

                  {isDisob && (
                    <p className="whitespace-pre-wrap">
                      <strong>Registo LGT:</strong>{' '}
                      {selectedTask.disobedienceNote ||
                        'Falta de resposta obrigatória à avaliação.'}{' '}
                      {selectedTask.disobedienceRecordedByName
                        ? `· Registado por ${selectedTask.disobedienceRecordedByName} em ${formatDateTimePt(selectedTask.disobedienceRecordedAtIso || '')}`
                        : ''}
                    </p>
                  )}

                  {!selectedTask.deletedAtIso && isTaskAssignedToMe(selectedTask) && isPendingResp && (
                    <div className="space-y-2 pt-1">
                      {showHrReevalBox && (
                        <textarea
                          rows={2}
                          maxLength={1500}
                          value={hrReevalNote}
                          onChange={(e) => setHrReevalNote(e.target.value)}
                          placeholder="Fundamente o pedido de reavaliação..."
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={evalRespBusy}
                          onClick={() => void handleHrSelfRespondEval(selectedTask, 'aceite')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          Aceitar Avaliação
                        </button>
                        {!showHrReevalBox ? (
                          <button
                            type="button"
                            disabled={evalRespBusy}
                            onClick={() => setShowHrReevalBox(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg"
                          >
                            Pedir reavaliação
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={evalRespBusy}
                            onClick={() =>
                              void handleHrSelfRespondEval(selectedTask, 'reavaliacao_pedida')
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg disabled:opacity-50"
                          >
                            Confirmar Pedido de Reavaliação
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!selectedTask.deletedAtIso && canManageEvalDisob && isPendingResp && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDisobTarget(selectedTask);
                          setDisobNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Registar Desobediência (LGT)
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Evaluation Form (when completed or already evaluated AND eligible for gamification) */}
            {!selectedTask.deletedAtIso &&
              (selectedTask.status === 'concluida' || selectedTask.status === 'avaliada') &&
              !(selectedTask.origin === 'worker_self' && !selectedTask.countsForGamification) &&
              (isCompanyAdmin || currentMemberRole === 'instrutor') &&
              (!isTaskAssignedToMe(selectedTask) || Boolean(isAdmin)) && (
                <form
                  onSubmit={handleSaveEvaluation}
                  className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3"
                >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {selectedTask.status === 'avaliada'
                        ? 'Avaliação do Desempenho (Editável)'
                        : 'Avaliar Execução da Tarefa'}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Esta classificação em estrelas é contabilizada directamente na pontuação de Gamificação do trabalhador.
                    </p>
                  </div>
                  {selectedTask.evaluatedAtIso && (
                    <span className="text-[11px] font-mono text-slate-500">
                      Avaliada por {selectedTask.evaluatedByName} em{' '}
                      {formatDateTimePt(selectedTask.evaluatedAtIso)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700 mr-1">Nota:</span>
                  {[1, 2, 3, 4, 5].map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setEvalStars(starVal)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                        starVal <= evalStars
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      <Star
                        className={`w-4 h-4 ${
                          starVal <= evalStars
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                      {starVal}
                    </button>
                  ))}
                  <span className="text-xs font-semibold text-slate-700 ml-1">
                    {evalStars === 5
                      ? 'Excelente'
                      : evalStars === 4
                      ? 'Muito Bom'
                      : evalStars === 3
                      ? 'Satisfatório'
                      : evalStars === 2
                      ? 'Abaixo do Esperado'
                      : 'Insatisfatório'}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Parecer / Observações da Avaliação
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1500}
                    value={evalNote}
                    onChange={(e) => setEvalNote(e.target.value)}
                    placeholder="Comente a qualidade da execução, iniciativa, cumprimento do prazo ou pontos de melhoria..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingEval}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg disabled:opacity-50"
                  >
                    {savingEval ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Award className="w-3.5 h-3.5" />
                    )}
                    {selectedTask.status === 'avaliada'
                      ? 'Actualizar Avaliação'
                      : 'Confirmar Avaliação'}
                  </button>
                </div>
              </form>
            )}

            {/* Audit Timeline */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
              <p className="font-semibold text-slate-700 uppercase tracking-wide text-[11px]">
                Cronologia da Tarefa
              </p>
              <ul className="space-y-1.5 text-slate-600">
                <li>
                  • <strong>Atribuída:</strong> {formatDateTimePt(selectedTask.assignedAtIso)} por{' '}
                  {selectedTask.assignedByName}
                </li>
                <li>
                  • <strong>Limite para Aceitação (24h):</strong>{' '}
                  {formatDateTimePt(selectedTask.acceptDeadlineIso)}
                </li>
                {selectedTask.acceptedAtIso && (
                  <li>
                    • <strong>Aceite:</strong> {formatDateTimePt(selectedTask.acceptedAtIso)} (em{' '}
                    {selectedTask.responseHours}h)
                  </li>
                )}
                {selectedTask.rejectedAtIso && (
                  <li>
                    • <strong>Recusada c/ Justificação:</strong>{' '}
                    {formatDateTimePt(selectedTask.rejectedAtIso)} (em {selectedTask.responseHours}h)
                  </li>
                )}
                {selectedTask.completedAtIso && (
                  <li>
                    • <strong>Concluída:</strong> {formatDateTimePt(selectedTask.completedAtIso)}
                  </li>
                )}
                {selectedTask.approvedAtIso && (
                  <li>
                    • <strong>Decisão de Aprovação:</strong>{' '}
                    {selectedTask.approvalStatus === 'aprovada'
                      ? 'Aprovada p/ Gamificação'
                      : 'Não aprovada (mantida pessoal)'}{' '}
                    por {selectedTask.approvedByName || 'Superior'} em{' '}
                    {formatDateTimePt(selectedTask.approvedAtIso)}
                  </li>
                )}
                <li>
                  • <strong>Limiar de Alerta Automático:</strong>{' '}
                  {selectedTask.reminderThresholdDays ||
                    getDefaultReminderThresholdDays(selectedTask.priority)}{' '}
                  dia(s) antes do prazo
                </li>
                {selectedTask.lastManagerReminderAtIso && (
                  <li>
                    • <strong>Último Aviso de Prazo do Gestor:</strong>{' '}
                    {formatDateTimePt(selectedTask.lastManagerReminderAtIso)} por{' '}
                    {selectedTask.lastManagerReminderByName || 'Gestor'} (
                    {selectedTask.managerReminderCount || 1} envio(s))
                  </li>
                )}
                {selectedTask.evaluatedAtIso && (
                  <li>
                    • <strong>Avaliada:</strong> {formatDateTimePt(selectedTask.evaluatedAtIso)} com{' '}
                    {selectedTask.evaluationStars}/5 estrelas
                  </li>
                )}
              </ul>
            </div>
          </div>
        </Modal>
      )}

      {/* Manual Deadline Threshold Reminder Modal */}
      <Modal
        open={Boolean(reminderTarget)}
        onClose={() => !sendingReminder && setReminderTarget(null)}
        title={`Notificar Limiar de Prazo — ${reminderTarget?.code || ''}`}
        subtitle={
          reminderTarget
            ? `Destinatário: ${reminderTarget.assigneeName} · Prazo: ${formatDatePt(reminderTarget.dueDate)}`
            : undefined
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={sendingReminder}
              onClick={() => setReminderTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="manager-deadline-reminder-form"
              disabled={sendingReminder}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg disabled:opacity-60"
            >
              {sendingReminder ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Enviar Notificação ao Trabalhador
            </button>
          </>
        }
      >
        <form
          id="manager-deadline-reminder-form"
          onSubmit={handleSendDeadlineReminder}
          className="space-y-4"
        >
          {reminderError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {reminderError}
            </div>
          )}

          {reminderTarget && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
                Notificação em Tempo Real no Portal do Trabalhador (/worker)
              </p>
              <p className="text-amber-900 leading-relaxed">
                O trabalhador receberá imediatamente este aviso no Centro de Notificações, em
                destaque no cartão da tarefa e via alerta Push do dispositivo (se activo).
              </p>
              {(reminderTarget.managerReminderCount || 0) > 0 && (
                <p className="text-[11px] font-mono text-amber-800 pt-0.5">
                  Avisos anteriores enviados: {reminderTarget.managerReminderCount} · Último em{' '}
                  {formatDateTimePt(reminderTarget.lastManagerReminderAtIso || '')}
                </p>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mensagem de Aviso de Prazo *
            </label>
            <textarea
              rows={4}
              required
              minLength={5}
              maxLength={1000}
              value={reminderMessage}
              onChange={(e) => setReminderMessage(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal with Mandatory Justification */}
      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Eliminar Tarefa"
        message={
          <span>
            Tem a certeza que pretende eliminar a tarefa{' '}
            <strong className="text-slate-900">
              {deleteTarget?.code} — {deleteTarget?.title}
            </strong>
            ?
          </span>
        }
        detail="Esta tarefa ficará registada como apagada tanto no Ambiente Admin como no Portal do Trabalhador com a justificação indicada."
        confirmLabel="Confirmar Eliminação"
        requireReason
        reasonLabel="Justificação da Eliminação *"
        reasonPlaceholder="Indique objectivamente o motivo pelo qual esta tarefa está a ser apagada..."
        busy={deleting}
        onConfirm={handleConfirmDelete}
      />

      {/* LGT Disobedience Recording Modal */}
      <Modal
        open={Boolean(disobTarget)}
        onClose={() => !disobSaving && setDisobTarget(null)}
        title={`Registar Desobediência (LGT) — ${disobTarget?.code || ''}`}
        subtitle={disobTarget?.assigneeName}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={disobSaving}
              onClick={() => setDisobTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-task-disobedience-form"
              disabled={disobSaving}
              className="px-4 py-2 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
            >
              {disobSaving ? 'A registar...' : 'Confirmar Registo (LGT)'}
            </button>
          </>
        }
      >
        <form id="hr-task-disobedience-form" onSubmit={handleConfirmHrDisobedience} className="space-y-3 text-xs">
          <p className="text-slate-600 leading-relaxed">
            O trabalhador tem resposta obrigatória à avaliação («Aceitar» ou «Pedir reavaliação»). A falta de resposta constitui desobediência punível nos termos da LGT vigente.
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
