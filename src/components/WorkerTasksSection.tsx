import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  Loader2,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  EVALUATION_RESPONSE_STATUS_LABELS,
  WORKER_TASK_CATEGORIES,
  WORKER_TASK_PRIORITIES,
  WORKER_TASK_REMINDER_OPTIONS,
  WORKER_TASK_STATUS_LABELS,
  type WorkerPortalProfile,
  type WorkerTaskCategory,
  type WorkerTaskPriority,
  type WorkerTaskRecord,
} from '../types';
import { formatDatePt, todayIso } from '../utils/lgtData';
import { computeTaskDeadlineStatus } from '../utils/workerNotificationEngine';
import {
  completeWorkerTask,
  createWorkerSelfTask,
  deleteWorkerSelfTask,
  getDefaultReminderThresholdDays,
  respondToTaskEvaluation,
  respondToWorkerTask,
  updateWorkerSelfTask,
} from '../utils/workerPortalService';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { Modal } from './Modal';
import { FloatingActionButton } from './FloatingActionButton';

interface WorkerTasksSectionProps {
  profile: WorkerPortalProfile;
  tasks: WorkerTaskRecord[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type TaskFilterTab =
  | 'todas'
  | 'aguarda_aceitacao'
  | 'aguarda_aprovacao'
  | 'em_curso'
  | 'minhas'
  | 'concluidas'
  | 'recusadas'
  | 'apagadas';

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

function formatRemaining24h(deadlineIso: string, nowMs: number): {
  expired: boolean;
  urgent: boolean;
  label: string;
} {
  const endMs = new Date(deadlineIso).getTime();
  if (!Number.isFinite(endMs)) {
    return { expired: false, urgent: false, label: 'Prazo 24h' };
  }
  const diffMs = endMs - nowMs;
  if (diffMs <= 0) {
    const overdueH = Math.max(1, Math.floor(Math.abs(diffMs) / 3600000));
    return {
      expired: true,
      urgent: true,
      label: `Prazo de 24h expirado há ${overdueH}h`,
    };
  }
  const totalMin = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return {
    expired: false,
    urgent: hours < 6,
    label: hours > 0 ? `Faltam ${hours}h ${mins}m para responder` : `Faltam ${mins}m para responder`,
  };
}

function defaultDueDateIso(daysAhead = 5): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

const STATUS_SORT_ORDER: Record<WorkerTaskRecord['status'], number> = {
  aguarda_aceitacao: 1,
  aguarda_aprovacao: 2,
  em_curso: 3,
  concluida: 4,
  avaliada: 5,
  recusada: 6,
  cancelada: 7,
};

export const WorkerTasksSection: React.FC<WorkerTasksSectionProps> = ({
  profile,
  tasks,
  onNotice,
  onError,
}) => {
  const today = todayIso();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filterTab, setFilterTab] = useState<TaskFilterTab>('todas');
  const [search, setSearch] = useState('');

  // Busy task ID for inline accept / submit-for-approval
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  // Create / Edit Self-Task Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkerTaskRecord | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState<WorkerTaskCategory>('Operacional');
  const [formPriority, setFormPriority] = useState<WorkerTaskPriority>('Normal');
  const [formDueDate, setFormDueDate] = useState(() => defaultDueDateIso(5));
  const [formThresholdDays, setFormThresholdDays] = useState<number>(1);
  const [formRequiresApproval, setFormRequiresApproval] = useState<boolean>(false);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete Self-Task Modal
  const [deleteTarget, setDeleteTarget] = useState<WorkerTaskRecord | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  // Reject Modal
  const [rejectTarget, setRejectTarget] = useState<WorkerTaskRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectSaving, setRejectSaving] = useState(false);
  const [rejectError, setRejectError] = useState('');

  // Complete Modal
  const [completeTarget, setCompleteTarget] = useState<WorkerTaskRecord | null>(null);
  const [completionNote, setCompletionNote] = useState('');
  const [completeSaving, setCompleteSaving] = useState(false);
  const [completeError, setCompleteError] = useState('');

  // Evaluation Re-evaluation Request Modal
  const [reevalTarget, setReevalTarget] = useState<WorkerTaskRecord | null>(null);
  const [reevalNote, setReevalNote] = useState('');
  const [reevalSaving, setReevalSaving] = useState(false);
  const [reevalError, setReevalError] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const kpis = useMemo(() => {
    const activeTasks = tasks.filter((t) => !t.deletedAtIso);
    const deletedCount = tasks.length - activeTasks.length;
    const pendingAccept = activeTasks.filter((t) => t.status === 'aguarda_aceitacao').length;
    const pendingApproval = activeTasks.filter((t) => t.status === 'aguarda_aprovacao').length;
    const inProgress = activeTasks.filter((t) => t.status === 'em_curso').length;
    const mySelfCount = activeTasks.filter(
      (t) => t.origin === 'worker_self' || t.assigneeType === 'self'
    ).length;
    const completedOrEval = activeTasks.filter(
      (t) => t.status === 'concluida' || t.status === 'avaliada'
    ).length;
    const evaluated = activeTasks.filter(
      (t) => t.status === 'avaliada' && typeof t.evaluationStars === 'number' && t.evaluationStars > 0
    );
    const avgRating =
      evaluated.length > 0
        ? Math.round(
            (evaluated.reduce((sum, t) => sum + (t.evaluationStars || 0), 0) / evaluated.length) * 10
          ) / 10
        : 0;

    let overdueCount = 0;
    let dueSoonCount = 0;
    const nowDate = new Date(nowMs);
    for (const t of activeTasks) {
      const ds = computeTaskDeadlineStatus(t, nowDate);
      if (ds.state === 'overdue') overdueCount++;
      else if (ds.state === 'due_today' || ds.state === 'within_threshold') dueSoonCount++;
    }

    return {
      pendingAccept,
      pendingApproval,
      inProgress,
      mySelfCount,
      completedOrEval,
      evaluatedCount: evaluated.length,
      avgRating,
      overdueCount,
      dueSoonCount,
      deletedCount,
    };
  }, [tasks, nowMs]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        const isDeleted = Boolean(t.deletedAtIso);
        if (filterTab === 'apagadas') {
          if (!isDeleted) return false;
        } else if (filterTab !== 'todas') {
          if (isDeleted) return false;
          if (filterTab === 'aguarda_aceitacao' && t.status !== 'aguarda_aceitacao') return false;
          if (filterTab === 'aguarda_aprovacao' && t.status !== 'aguarda_aprovacao') return false;
          if (filterTab === 'em_curso' && t.status !== 'em_curso') return false;
          if (filterTab === 'minhas' && t.origin !== 'worker_self' && t.assigneeType !== 'self')
            return false;
          if (filterTab === 'concluidas' && t.status !== 'concluida' && t.status !== 'avaliada')
            return false;
          if (filterTab === 'recusadas' && t.status !== 'recusada' && t.status !== 'cancelada')
            return false;
        }
        if (!q) return true;
        return (
          t.code.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.assignedByName.toLowerCase().includes(q) ||
          (t.deletionReason || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const orderDiff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
        if (orderDiff !== 0) return orderDiff;
        if (
          a.status === 'aguarda_aceitacao' ||
          a.status === 'aguarda_aprovacao' ||
          a.status === 'em_curso'
        ) {
          return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
        }
        return (b.assignedAtIso || '').localeCompare(a.assignedAtIso || '');
      });
  }, [tasks, filterTab, search]);

  const openCreateModal = () => {
    setEditingTask(null);
    setFormTitle('');
    setFormDescription('');
    setFormCategory('Operacional');
    setFormPriority('Normal');
    setFormDueDate(defaultDueDateIso(5));
    setFormThresholdDays(1);
    setFormRequiresApproval(false);
    setFormError('');
    setEditorOpen(true);
  };

  const openEditModal = (task: WorkerTaskRecord) => {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDescription(task.description || '');
    setFormCategory(task.category);
    setFormPriority(task.priority);
    setFormDueDate(task.dueDate || defaultDueDateIso(5));
    setFormThresholdDays(
      task.reminderThresholdDays || getDefaultReminderThresholdDays(task.priority)
    );
    setFormRequiresApproval(Boolean(task.requiresManagerApproval));
    setFormError('');
    setEditorOpen(true);
  };

  const handleSaveSelfTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formTitle.trim();
    if (cleanTitle.length < 3) {
      setFormError('Indique um título claro com pelo menos 3 caracteres.');
      return;
    }
    if (!formDueDate || !/^\d{4}-\d{2}-\d{2}$/.test(formDueDate)) {
      setFormError('Seleccione uma data limite válida.');
      return;
    }

    setFormSaving(true);
    setFormError('');
    try {
      if (editingTask) {
        const promoteNow = !editingTask.requiresManagerApproval && formRequiresApproval;
        await updateWorkerSelfTask({
          task: editingTask,
          title: cleanTitle,
          description: formDescription.trim(),
          category: formCategory,
          priority: formPriority,
          dueDate: formDueDate,
          reminderThresholdDays: formThresholdDays,
          submitForApproval: promoteNow,
        });
        onNotice(
          promoteNow
            ? `Tarefa ${editingTask.code} actualizada e remetida ao seu superior hierárquico para aprovação.`
            : `Tarefa ${editingTask.code} actualizada com sucesso.`
        );
      } else {
        const created = await createWorkerSelfTask({
          profile,
          existingTasks: tasks,
          title: cleanTitle,
          description: formDescription.trim(),
          category: formCategory,
          priority: formPriority,
          dueDate: formDueDate,
          reminderThresholdDays: formThresholdDays,
          requiresManagerApproval: formRequiresApproval,
        });
        onNotice(
          formRequiresApproval
            ? `Tarefa ${created.code} criada e remetida para aprovação do seu superior hierárquico.`
            : `Tarefa pessoal ${created.code} criada com alertas automáticos de prazo activos.`
        );
      }
      setEditorOpen(false);
      setEditingTask(null);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível guardar a tarefa. Tente novamente.'
      );
    } finally {
      setFormSaving(false);
    }
  };

  const handleQuickSubmitApproval = async (task: WorkerTaskRecord) => {
    if (busyTaskId) return;
    setBusyTaskId(task.id);
    try {
      await updateWorkerSelfTask({
        task,
        submitForApproval: true,
      });
      onNotice(
        `Tarefa ${task.code} remetida ao superior hierárquico para aprovação e posterior avaliação.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Não foi possível remeter a tarefa à aprovação.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteSaving(true);
    try {
      await deleteWorkerSelfTask(deleteTarget);
      onNotice(`Tarefa ${deleteTarget.code} eliminada.`);
      setDeleteTarget(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Não foi possível eliminar a tarefa.');
    } finally {
      setDeleteSaving(false);
    }
  };

  const handleAcceptTask = async (task: WorkerTaskRecord) => {
    if (busyTaskId) return;
    setBusyTaskId(task.id);
    try {
      const res = await respondToWorkerTask({ task, decision: 'accept' });
      onNotice(
        res.respondedWithin24h
          ? `Tarefa ${task.code} aceite dentro do prazo de 24h (${res.responseHours}h). Bom trabalho!`
          : `Tarefa ${task.code} aceite e colocada em curso.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Não foi possível aceitar a tarefa.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) {
      setRejectError('Indique uma justificação clara com pelo menos 5 caracteres.');
      return;
    }
    setRejectSaving(true);
    setRejectError('');
    try {
      const res = await respondToWorkerTask({
        task: rejectTarget,
        decision: 'reject',
        rejectionReason: trimmed,
      });
      onNotice(
        res.respondedWithin24h
          ? `Recusa da tarefa ${rejectTarget.code} registada com justificação dentro do prazo de 24h.`
          : `Recusa da tarefa ${rejectTarget.code} registada com justificação.`
      );
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      setRejectError(err instanceof Error ? err.message : 'Não foi possível registar a recusa.');
    } finally {
      setRejectSaving(false);
    }
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    setCompleteSaving(true);
    setCompleteError('');
    try {
      const res = await completeWorkerTask({
        task: completeTarget,
        completionNote: completionNote.trim(),
      });
      const isPersonalNonGamified =
        completeTarget.origin === 'worker_self' && !completeTarget.countsForGamification;
      onNotice(
        isPersonalNonGamified
          ? `Tarefa pessoal ${completeTarget.code} concluída com sucesso.`
          : res.completedOnTime
          ? `Tarefa ${completeTarget.code} concluída dentro do prazo! Aguarda avaliação do superior.`
          : `Tarefa ${completeTarget.code} marcada como concluída. Aguarda avaliação do superior.`
      );
      setCompleteTarget(null);
      setCompletionNote('');
    } catch (err) {
      setCompleteError(err instanceof Error ? err.message : 'Não foi possível concluir a tarefa.');
    } finally {
      setCompleteSaving(false);
    }
  };

  const handleAcceptEvaluation = async (task: WorkerTaskRecord) => {
    setBusyTaskId(task.id);
    try {
      await respondToTaskEvaluation({
        task,
        decision: 'aceite',
      });
      onNotice(`Avaliação da tarefa ${task.code} aceite e registada.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao aceitar a avaliação.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleConfirmReevaluationRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reevalTarget) return;
    if (reevalNote.trim().length < 5) {
      setReevalError('Explique os fundamentos do pedido de reavaliação (mín. 5 caracteres).');
      return;
    }
    setReevalSaving(true);
    setReevalError('');
    try {
      await respondToTaskEvaluation({
        task: reevalTarget,
        decision: 'reavaliacao_pedida',
        note: reevalNote.trim(),
      });
      onNotice(`Pedido de reavaliação da tarefa ${reevalTarget.code} enviado ao seu superior.`);
      setReevalTarget(null);
      setReevalNote('');
    } catch (err) {
      setReevalError(err instanceof Error ? err.message : 'Erro ao enviar pedido de reavaliação.');
    } finally {
      setReevalSaving(false);
    }
  };

  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold text-slate-900">
            Minhas Tarefas & Gestão Pessoal
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Gira tarefas atribuídas pela chefia e crie as suas próprias tarefas com alertas
            automáticos de limiar de prazo.
          </p>
        </div>
      </div>

      <FloatingActionButton
        label="Nova Tarefa Pessoal"
        shortLabel="Nova Tarefa"
        onClick={openCreateModal}
        environment="worker"
      />

      {/* Automatic Deadline Threshold Summary Alert */}
      {(kpis.overdueCount > 0 || kpis.dueSoonCount > 0) && (
        <div
          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
            kpis.overdueCount > 0
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {kpis.overdueCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            ) : (
              <BellRing className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            )}
            <p className="leading-relaxed">
              <strong>Alerta Automático de Prazo:</strong>{' '}
              {kpis.overdueCount > 0 && (
                <span>
                  tem <strong>{kpis.overdueCount} tarefa(s) em atraso</strong>
                  {kpis.dueSoonCount > 0 ? ' e ' : '.'}
                </span>
              )}
              {kpis.dueSoonCount > 0 && (
                <span>
                  {kpis.overdueCount === 0 ? 'tem ' : ''}
                  <strong>{kpis.dueSoonCount} tarefa(s) no limiar do prazo</strong> (vence hoje ou
                  dentro dos dias de aviso configurados).
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFilterTab('em_curso')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 whitespace-nowrap ${
              kpis.overdueCount > 0
                ? 'bg-rose-700 hover:bg-rose-800 text-white'
                : 'bg-amber-800 hover:bg-amber-900 text-white'
            }`}
          >
            Rever Activas
          </button>
        </div>
      )}

      {/* Gamification & Approval Rule Info Strip */}
      <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 flex items-start gap-2.5 text-xs text-blue-950">
        <Award className="w-4 h-4 text-blue-800 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Avaliação & Gamificação:</strong> Tarefas atribuídas pelo gestor contam
          automaticamente. Ao criar uma tarefa própria, active{' '}
          <strong>“Remeter à Aprovação”</strong> para que o seu superior hierárquico a aprove e
          avalie (1–5 estrelas). Tarefas pessoais sem aprovação mantêm alertas automáticos de prazo,
          sem afectar a gamificação.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() =>
            setFilterTab(kpis.pendingAccept > 0 ? 'aguarda_aceitacao' : 'aguarda_aprovacao')
          }
          className={`text-left bg-white border rounded-xl p-4 transition-colors ${
            kpis.pendingAccept + kpis.pendingApproval > 0
              ? 'border-amber-300 bg-amber-50/40'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pendentes de Acção</span>
            <Timer
              className={`w-4 h-4 ${
                kpis.pendingAccept + kpis.pendingApproval > 0 ? 'text-amber-700' : 'text-slate-400'
              }`}
            />
          </div>
          <p className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
            {kpis.pendingAccept + kpis.pendingApproval}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {kpis.pendingAccept} p/ aceitar · {kpis.pendingApproval} p/ aprovação
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('em_curso')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Em Execução</span>
            <Clock className="w-4 h-4 text-blue-800" />
          </div>
          <p className="text-2xl font-bold font-mono text-blue-900 mt-1.5 tabular-nums">
            {kpis.inProgress}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {kpis.mySelfCount} criada(s) por si
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('concluidas')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Concluídas & Avaliadas</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-bold font-mono text-emerald-700 mt-1.5 tabular-nums">
            {kpis.completedOrEval}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {kpis.evaluatedCount} avaliada(s) pelo gestor
          </p>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Média de Avaliação</span>
            <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
            {kpis.evaluatedCount > 0 ? `${kpis.avgRating.toFixed(1)}/5` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Apenas tarefas elegíveis
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'todas', label: `Todas (${tasks.length})` },
              { id: 'aguarda_aceitacao', label: `Por Responder (${kpis.pendingAccept})` },
              { id: 'aguarda_aprovacao', label: `Aguarda Aprovação (${kpis.pendingApproval})` },
              { id: 'em_curso', label: `Em Curso (${kpis.inProgress})` },
              { id: 'minhas', label: `Minhas (${kpis.mySelfCount})` },
              { id: 'concluidas', label: `Concluídas (${kpis.completedOrEval})` },
              { id: 'recusadas', label: 'Recusadas' },
              ...(kpis.deletedCount > 0
                ? [{ id: 'apagadas' as const, label: `Apagadas (${kpis.deletedCount})` }]
                : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterTab(t.id)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                filterTab === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar tarefa, código ou autor..."
            className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
          />
        </div>
      </div>

      {/* Task Cards List */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <ClipboardList className="w-9 h-9 text-slate-300 mx-auto" />
          <div>
            <p className="text-sm font-semibold text-slate-800">
              {tasks.length === 0
                ? 'Ainda não tem tarefas registadas'
                : 'Nenhuma tarefa corresponde ao filtro seleccionado'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Crie uma tarefa pessoal agora ou aguarde novas atribuições do seu superior.
            </p>
          </div>
          {tasks.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Criar Primeira Tarefa
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredTasks.map((task) => {
            const isDeleted = Boolean(task.deletedAtIso);
            const isSelfTask = task.origin === 'worker_self';
            const isGamificationEligible = isSelfTask
              ? Boolean(
                  task.requiresManagerApproval &&
                    task.approvalStatus === 'aprovada' &&
                    task.countsForGamification
                )
              : task.countsForGamification !== false;

            const countdown =
              !isDeleted && !isSelfTask && task.status === 'aguarda_aceitacao'
                ? formatRemaining24h(task.acceptDeadlineIso, nowMs)
                : null;
            const deadlineInfo = isDeleted
              ? { state: 'none' as const, daysLeft: null, thresholdDays: task.reminderThresholdDays || 1 }
              : computeTaskDeadlineStatus(task, nowDate);
            const isOverdue = !isDeleted && deadlineInfo.state === 'overdue';
            const isDueToday = !isDeleted && deadlineInfo.state === 'due_today';
            const isWithinThreshold = !isDeleted && deadlineInfo.state === 'within_threshold';

            const canEditSelfTask =
              !isDeleted &&
              isSelfTask &&
              task.approvalStatus !== 'aprovada' &&
              task.status !== 'avaliada';
            const canPromoteToApproval =
              !isDeleted &&
              isSelfTask &&
              !task.requiresManagerApproval &&
              task.status === 'em_curso';

            const priorityStyle =
              task.priority === 'Urgente'
                ? 'text-red-800 bg-red-50 border-red-200'
                : task.priority === 'Alta'
                ? 'text-amber-800 bg-amber-50 border-amber-200'
                : 'text-slate-700 bg-slate-50 border-slate-200';

            const statusStyle = isDeleted
              ? 'text-rose-800 bg-rose-50 border-rose-200'
              : task.status === 'aguarda_aprovacao'
              ? 'text-violet-800 bg-violet-50 border-violet-200'
              : task.status === 'aguarda_aceitacao'
              ? 'text-amber-800 bg-amber-50 border-amber-200'
              : task.status === 'em_curso'
              ? 'text-blue-900 bg-blue-50 border-blue-200'
              : task.status === 'concluida'
              ? 'text-teal-800 bg-teal-50 border-teal-200'
              : task.status === 'avaliada'
              ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
              : task.status === 'recusada'
              ? 'text-rose-800 bg-rose-50 border-rose-200'
              : 'text-slate-600 bg-slate-100 border-slate-200';

            return (
              <article
                key={task.id}
                className={`bg-white border rounded-xl p-5 space-y-3.5 transition-colors ${
                  isDeleted
                    ? 'border-rose-200 bg-rose-50/20'
                    : task.status === 'aguarda_aceitacao'
                    ? 'border-amber-300/90'
                    : task.status === 'aguarda_aprovacao'
                    ? 'border-violet-300/80'
                    : isOverdue
                    ? 'border-rose-300'
                    : isDueToday || isWithinThreshold
                    ? 'border-amber-300/80'
                    : 'border-slate-200'
                }`}
              >
                {/* Top Meta Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-blue-900 tabular-nums">
                      {task.code}
                    </span>
                    <span className={`px-2 py-0.5 text-[11px] font-semibold border rounded-md ${statusStyle}`}>
                      {isDeleted
                        ? 'Apagada pelo Superior'
                        : isSelfTask && !isGamificationEligible && task.status === 'concluida'
                        ? 'Concluída (Pessoal)'
                        : WORKER_TASK_STATUS_LABELS[task.status]}
                    </span>
                    <span className={`px-2 py-0.5 text-[11px] font-semibold border rounded-md ${priorityStyle}`}>
                      {task.priority}
                    </span>
                    <span className="text-slate-500">{task.category}</span>
                    {isSelfTask ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border rounded-md ${
                          isGamificationEligible
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            : task.approvalStatus === 'pendente'
                            ? 'text-violet-800 bg-violet-50 border-violet-200'
                            : 'text-slate-600 bg-slate-100 border-slate-200'
                        }`}
                      >
                        {isGamificationEligible ? (
                          <>
                            <ShieldCheck className="w-3 h-3" />
                            Auto-proposta · Conta p/ Gamificação
                          </>
                        ) : task.approvalStatus === 'pendente' ? (
                          <>
                            <UserCheck className="w-3 h-3" />
                            Auto-proposta · Em Aprovação
                          </>
                        ) : (
                          <>Tarefa Pessoal · Sem Gamificação</>
                        )}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-blue-900 bg-blue-50/70 border border-blue-200 rounded-md">
                        <Award className="w-3 h-3" />
                        Atribuída · Gamificação
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {countdown && (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border tabular-nums ${
                          countdown.expired
                            ? 'text-red-800 bg-red-50 border-red-200'
                            : countdown.urgent
                            ? 'text-amber-900 bg-amber-100 border-amber-300'
                            : 'text-blue-900 bg-blue-50 border-blue-200'
                        }`}
                      >
                        <Timer className="w-3.5 h-3.5 shrink-0" />
                        {countdown.label}
                      </span>
                    )}

                    {deadlineInfo.state !== 'none' && deadlineInfo.daysLeft !== null && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border tabular-nums ${
                          isOverdue
                            ? 'text-rose-800 bg-rose-50 border-rose-200'
                            : isDueToday
                            ? 'text-amber-950 bg-amber-100 border-amber-300'
                            : 'text-amber-800 bg-amber-50 border-amber-200'
                        }`}
                      >
                        <BellRing className="w-3 h-3 shrink-0" />
                        {isOverdue
                          ? `Em atraso há ${Math.abs(deadlineInfo.daysLeft)} dia(s)`
                          : isDueToday
                          ? 'Prazo termina hoje'
                          : `Limiar: falta(m) ${deadlineInfo.daysLeft} dia(s)`}
                      </span>
                    )}
                  </div>
                </div>

                {/* Title & Description */}
                <div>
                  <h3
                    className={`text-base font-bold leading-snug ${
                      isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                    }`}
                  >
                    {task.title}
                  </h3>
                  {task.description && (
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed whitespace-pre-wrap">
                      {task.description}
                    </p>
                  )}
                </div>

                <DeletionAuditCallout
                  deletedAtIso={task.deletedAtIso}
                  deletedByName={task.deletedByName}
                  deletedByRole={task.deletedByRole}
                  deletionReason={task.deletionReason}
                  itemLabel="Tarefa"
                />

                {/* Dates & Origin Meta */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span>
                    {isSelfTask ? 'Criada por si' : 'Atribuída por:'}{' '}
                    {!isSelfTask && <strong className="text-slate-800">{task.assignedByName}</strong>}
                  </span>
                  <span className="font-mono tabular-nums">
                    {isSelfTask ? 'Criada:' : 'Recebida:'} {formatDateTimePt(task.assignedAtIso)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                      isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-700 font-medium'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Prazo: {formatDatePt(task.dueDate)}
                    {isOverdue ? ' (Em atraso)' : ''}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Limiar de alerta: {deadlineInfo.thresholdDays}d antes
                  </span>
                </div>

                {/* Manager Manual Deadline Reminder Callout */}
                {task.lastManagerReminderAtIso && (
                  <div className="p-3 rounded-lg bg-rose-50/80 border border-rose-200 text-xs text-rose-950 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-rose-900">
                        <BellRing className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                        Aviso de Prazo do Gestor ({task.lastManagerReminderByName || 'Superior'})
                      </span>
                      <span className="text-[11px] text-rose-700 font-mono tabular-nums">
                        {formatDateTimePt(task.lastManagerReminderAtIso)}
                      </span>
                    </div>
                    {task.lastManagerReminderMessage && (
                      <p className="text-rose-900 leading-relaxed whitespace-pre-wrap">
                        “{task.lastManagerReminderMessage}”
                      </p>
                    )}
                  </div>
                )}

                {/* Self-Task Approval Status Callouts */}
                {isSelfTask && task.approvalStatus === 'pendente' && (
                  <div className="p-3 rounded-lg bg-violet-50/70 border border-violet-200 text-xs text-violet-950 flex items-start gap-2">
                    <UserCheck className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
                    <span>
                      Aguardando aprovação do seu superior hierárquico para activar a contagem na
                      avaliação e gamificação.
                    </span>
                  </div>
                )}

                {isSelfTask && task.approvalStatus === 'aprovada' && task.status === 'em_curso' && (
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                      Aprovada por <strong>{task.approvedByName || 'Superior'}</strong> — contará
                      para avaliação e gamificação ao concluir.
                    </span>
                    {task.approvedAtIso && (
                      <span className="text-[11px] text-emerald-800 font-mono tabular-nums">
                        {formatDateTimePt(task.approvedAtIso)}
                      </span>
                    )}
                  </div>
                )}

                {isSelfTask && task.approvalStatus === 'rejeitada' && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 space-y-1">
                    <p className="font-semibold text-slate-900">
                      Pedido de aprovação não aceite por {task.approvedByName || 'Superior'} —
                      mantém-se como tarefa pessoal (não conta para gamificação).
                    </p>
                    {task.approvalRejectionReason && (
                      <p className="text-slate-600 whitespace-pre-wrap">
                        Observação: {task.approvalRejectionReason}
                      </p>
                    )}
                  </div>
                )}

                {/* Evaluation Result & Mandatory LGT Response Block */}
                {task.status === 'avaliada' &&
                  typeof task.evaluationStars === 'number' &&
                  task.evaluationStars > 0 && (() => {
                    const evalResp = task.workerEvalResponseStatus || 'pendente';
                    const isPendingResp = evalResp === 'pendente';
                    const isDisobedience = evalResp === 'desobediencia_registada';
                    return (
                      <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-emerald-900">
                              Avaliação Recebida:
                            </span>
                            <span className="inline-flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-4 h-4 ${
                                    n <= (task.evaluationStars || 0)
                                      ? 'text-amber-500 fill-amber-400'
                                      : 'text-slate-300'
                                  }`}
                                />
                              ))}
                            </span>
                            <span className="font-mono text-xs font-bold text-emerald-900 tabular-nums">
                              {task.evaluationStars}/5
                            </span>
                          </div>
                          <span className="text-[11px] text-emerald-800">
                            Avaliada por {task.evaluatedByName || task.assignedByName} em{' '}
                            {formatDateTimePt(task.evaluatedAtIso || '')}
                          </span>
                        </div>
                        {task.evaluationNote && (
                          <p className="text-xs text-emerald-950 leading-relaxed whitespace-pre-wrap">
                            “{task.evaluationNote}”
                          </p>
                        )}

                        {/* Mandatory Worker Response under LGT */}
                        <div
                          className={`rounded-lg border p-3 text-xs space-y-2 ${
                            isDisobedience
                              ? 'bg-rose-50 border-rose-300 text-rose-950'
                              : isPendingResp
                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                              : evalResp === 'reavaliacao_pedida'
                              ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                              : 'bg-white border-emerald-200 text-emerald-900'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold flex items-center gap-1.5">
                              {isDisobedience ? (
                                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                              ) : isPendingResp ? (
                                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                              ) : evalResp === 'reavaliacao_pedida' ? (
                                <Clock className="w-4 h-4 text-indigo-700 shrink-0" />
                              ) : (
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                              )}
                              {EVALUATION_RESPONSE_STATUS_LABELS[evalResp]}
                            </span>
                            {task.workerEvalRespondedAtIso && !isPendingResp && !isDisobedience && (
                              <span className="text-[11px] font-mono opacity-80">
                                {formatDateTimePt(task.workerEvalRespondedAtIso)}
                              </span>
                            )}
                            {isDisobedience && task.disobedienceRecordedAtIso && (
                              <span className="text-[11px] font-mono text-rose-800">
                                {formatDateTimePt(task.disobedienceRecordedAtIso)}
                              </span>
                            )}
                          </div>

                          {!isDeleted && isPendingResp && (
                            <>
                              <p className="leading-relaxed text-[11px]">
                                <strong>Resposta Obrigatória:</strong> deve escolher{' '}
                                <strong>«Aceitar»</strong> ou <strong>«Pedir reavaliação»</strong>.
                                Não responder à avaliação é punível como{' '}
                                <strong>desobediência nos termos da LGT vigente</strong>.
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  disabled={busyTaskId === task.id}
                                  onClick={() => void handleAcceptEvaluation(task)}
                                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
                                >
                                  {busyTaskId === task.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ThumbsUp className="w-3.5 h-3.5" />
                                  )}
                                  Aceitar
                                </button>
                                <button
                                  type="button"
                                  disabled={busyTaskId === task.id}
                                  onClick={() => {
                                    setReevalTarget(task);
                                    setReevalNote('');
                                    setReevalError('');
                                  }}
                                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg disabled:opacity-60 whitespace-nowrap"
                                >
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  Pedir reavaliação
                                </button>
                              </div>
                            </>
                          )}

                          {evalResp === 'reavaliacao_pedida' && task.workerEvalResponseNote && (
                            <p className="text-[11px] whitespace-pre-wrap">
                              <strong>Fundamento apresentado:</strong> {task.workerEvalResponseNote}
                            </p>
                          )}

                          {isDisobedience && (
                            <p className="text-[11px] whitespace-pre-wrap">
                              <strong>Registo LGT:</strong>{' '}
                              {task.disobedienceNote ||
                                'Falta de resposta obrigatória à avaliação.'}{' '}
                              {task.disobedienceRecordedByName
                                ? `(Registado por ${task.disobedienceRecordedByName})`
                                : ''}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                {/* Concluded Block */}
                {task.status === 'concluida' && (
                  <div className="p-3 rounded-lg bg-teal-50/60 border border-teal-200 text-xs text-teal-900 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        Concluída em {formatDateTimePt(task.completedAtIso || '')}{' '}
                        {task.completedOnTime ? '· Dentro do prazo' : '· Após o prazo'}
                      </span>
                      <span className="text-teal-700 font-medium">
                        {isGamificationEligible
                          ? `Aguarda avaliação de ${task.approvedByName || task.assignedByName}`
                          : 'Tarefa pessoal concluída (sem avaliação)'}
                      </span>
                    </div>
                    {task.completionNote && (
                      <p className="text-teal-800 whitespace-pre-wrap">
                        Nota de entrega: {task.completionNote}
                      </p>
                    )}
                  </div>
                )}

                {/* Rejected Justification Block */}
                {task.status === 'recusada' && (
                  <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 text-xs text-rose-900 space-y-1">
                    <p className="font-semibold">
                      Recusada em {formatDateTimePt(task.rejectedAtIso || '')}{' '}
                      {task.respondedWithin24h ? '· Justificada dentro das 24h' : '· Após as 24h'}
                    </p>
                    {task.rejectionReason && (
                      <p className="text-rose-800 whitespace-pre-wrap">
                        Justificação: {task.rejectionReason}
                      </p>
                    )}
                  </div>
                )}

                {/* Action Buttons */}
                {!isDeleted &&
                  (task.status === 'aguarda_aceitacao' ||
                    task.status === 'em_curso' ||
                    canEditSelfTask) && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 min-w-0 max-w-full">
                    {!isSelfTask && task.status === 'aguarda_aceitacao' && (
                      <>
                        <button
                          type="button"
                          disabled={busyTaskId === task.id}
                          onClick={() => handleAcceptTask(task)}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
                        >
                          {busyTaskId === task.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ThumbsUp className="w-3.5 h-3.5" />
                          )}
                          Aceitar Tarefa
                        </button>
                        <button
                          type="button"
                          disabled={busyTaskId === task.id}
                          onClick={() => {
                            setRejectTarget(task);
                            setRejectReason('');
                            setRejectError('');
                          }}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg disabled:opacity-60 whitespace-nowrap"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                          Não Aceitar (Justificar)
                        </button>
                      </>
                    )}

                    {task.status === 'em_curso' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompleteTarget(task);
                          setCompletionNote('');
                          setCompleteError('');
                        }}
                        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Marcar como Concluída
                      </button>
                    )}

                    {canPromoteToApproval && (
                      <button
                        type="button"
                        disabled={busyTaskId === task.id}
                        onClick={() => handleQuickSubmitApproval(task)}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-violet-900 bg-violet-50 border border-violet-200 hover:bg-violet-100 rounded-lg disabled:opacity-60 whitespace-nowrap"
                      >
                        {busyTaskId === task.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        Remeter à Aprovação
                      </button>
                    )}

                    {canEditSelfTask && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(task)}
                          className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Eliminar
                        </button>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Worker Self-Task */}
      <Modal
        open={editorOpen}
        onClose={() => {
          if (formSaving) return;
          setEditorOpen(false);
          setEditingTask(null);
        }}
        title={editingTask ? `Editar Tarefa — ${editingTask.code}` : 'Nova Tarefa Pessoal'}
        subtitle={
          editingTask
            ? 'Actualize os detalhes e o limiar de alerta automático desta tarefa.'
            : 'Organize o seu trabalho com prazos, prioridades e opção de aprovação pelo superior.'
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={formSaving}
              onClick={() => {
                setEditorOpen(false);
                setEditingTask(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-self-task-form"
              disabled={formSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              {formSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : formRequiresApproval && (!editingTask || !editingTask.requiresManagerApproval) ? (
                <Send className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {editingTask
                ? 'Guardar Alterações'
                : formRequiresApproval
                ? 'Criar e Remeter à Aprovação'
                : 'Criar Tarefa Pessoal'}
            </button>
          </>
        }
      >
        <form id="worker-self-task-form" onSubmit={handleSaveSelfTask} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Título da Tarefa *
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={180}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Ex.: Preparar relatório mensal de reconciliação de stock"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Descrição, Objectivo e Entregáveis
            </label>
            <textarea
              rows={3}
              maxLength={4000}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Detalhe os passos principais, documentos envolvidos ou critérios de conclusão..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Categoria</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as WorkerTaskCategory)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              >
                {WORKER_TASK_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Prioridade
              </label>
              <select
                value={formPriority}
                onChange={(e) => {
                  const p = e.target.value as WorkerTaskPriority;
                  setFormPriority(p);
                  if (!editingTask) {
                    setFormThresholdDays(getDefaultReminderThresholdDays(p));
                  }
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              >
                {WORKER_TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Data Limite (Prazo) *
              </label>
              <input
                type="date"
                required
                min={today}
                value={formDueDate}
                onChange={(e) => setFormDueDate(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Limiar de Alerta Automático
              </label>
              <select
                value={formThresholdDays}
                onChange={(e) => setFormThresholdDays(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              >
                {WORKER_TASK_REMINDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Remeter à Aprovação Toggle Card */}
          {(!editingTask || !editingTask.requiresManagerApproval) && (
            <label
              className={`block p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                formRequiresApproval
                  ? 'border-blue-900 bg-blue-50/70'
                  : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={formRequiresApproval}
                  onChange={(e) => setFormRequiresApproval(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      Remeter à Aprovação do Superior Hierárquico
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded-md border ${
                        formRequiresApproval
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {formRequiresApproval
                        ? 'Elegível p/ Avaliação & Gamificação'
                        : 'Apenas Gestão Pessoal'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {formRequiresApproval ? (
                      <>
                        A tarefa será enviada ao seu superior para aprovação. Após aprovada, poderá
                        concluí-la para receber <strong>avaliação (1–5 estrelas)</strong> e somar
                        pontos na <strong>gamificação</strong>.
                      </>
                    ) : (
                      <>
                        Sem esta opção, a tarefa fica apenas na sua gestão pessoal e{' '}
                        <strong>não conta para avaliação nem gamificação</strong>, mas continua a
                        disparar <strong>notificações automáticas de limiar de prazo</strong>.
                      </>
                    )}
                  </p>
                </div>
              </div>
            </label>
          )}
        </form>
      </Modal>

      {/* Modal: Confirm Delete Self-Task */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (deleteSaving) return;
          setDeleteTarget(null);
        }}
        title={`Eliminar Tarefa — ${deleteTarget?.code || ''}`}
        subtitle={deleteTarget?.title}
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deleteSaving}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleteSaving}
              onClick={handleConfirmDelete}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-60"
            >
              {deleteSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              Eliminar
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600 leading-relaxed">
          Tem a certeza que pretende eliminar esta tarefa pessoal? Esta acção é permanente.
        </p>
      </Modal>

      {/* Modal: Reject Task with Justification */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => {
          if (rejectSaving) return;
          setRejectTarget(null);
        }}
        title={`Não Aceitar Tarefa — ${rejectTarget?.code || ''}`}
        subtitle={rejectTarget?.title}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={rejectSaving}
              onClick={() => setRejectTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-reject-task-form"
              disabled={rejectSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-60"
            >
              {rejectSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <XCircle className="w-4 h-4" />
              )}
              Confirmar Recusa
            </button>
          </>
        }
      >
        <form id="worker-reject-task-form" onSubmit={handleConfirmReject} className="space-y-4">
          {rejectError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {rejectError}
            </div>
          )}
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Indique objectivamente o motivo pelo qual não pode assumir esta tarefa. Justificar
              dentro do prazo de 24 horas protege a sua pontuação de prontidão.
            </span>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Justificação Obrigatória *
            </label>
            <textarea
              rows={4}
              required
              minLength={5}
              maxLength={1500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ex.: Encontro-me em período de licença médica / deslocação externa já autorizada até à data limite..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Mark Task as Concluded */}
      <Modal
        open={Boolean(completeTarget)}
        onClose={() => {
          if (completeSaving) return;
          setCompleteTarget(null);
        }}
        title={`Concluir Tarefa — ${completeTarget?.code || ''}`}
        subtitle={completeTarget?.title}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={completeSaving}
              onClick={() => setCompleteTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-complete-task-form"
              disabled={completeSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              {completeSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              Confirmar Conclusão
            </button>
          </>
        }
      >
        <form id="worker-complete-task-form" onSubmit={handleConfirmComplete} className="space-y-4">
          {completeError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {completeError}
            </div>
          )}
          <p className="text-xs text-slate-600 leading-relaxed">
            {completeTarget?.origin === 'worker_self' && !completeTarget?.countsForGamification ? (
              <>
                Esta é uma tarefa pessoal (não remetida/aprovada para avaliação). Ao concluir, será
                arquivada no seu histórico pessoal sem impacto na gamificação.
              </>
            ) : (
              <>
                Ao marcar esta tarefa como concluída,{' '}
                <strong>
                  {completeTarget?.approvedByName || completeTarget?.assignedByName || 'o seu superior'}
                </strong>{' '}
                será notificado(a) para proceder à avaliação do resultado (1 a 5 estrelas).
              </>
            )}
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nota de Conclusão / Resumo da Entrega (opcional)
            </label>
            <textarea
              rows={4}
              maxLength={1500}
              value={completionNote}
              onChange={(e) => setCompletionNote(e.target.value)}
              placeholder="Descreva brevemente o trabalho realizado ou indique onde o resultado foi entregue..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Request Evaluation Re-evaluation */}
      <Modal
        open={Boolean(reevalTarget)}
        onClose={() => {
          if (reevalSaving) return;
          setReevalTarget(null);
        }}
        title={`Pedir Reavaliação — ${reevalTarget?.code || ''}`}
        subtitle={reevalTarget?.title}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={reevalSaving}
              onClick={() => setReevalTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-reeval-task-form"
              disabled={reevalSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg disabled:opacity-60"
            >
              {reevalSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Enviar Pedido de Reavaliação
            </button>
          </>
        }
      >
        <form
          id="worker-reeval-task-form"
          onSubmit={handleConfirmReevaluationRequest}
          className="space-y-4"
        >
          {reevalError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {reevalError}
            </div>
          )}
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
            O pedido de reavaliação será remetido ao superior avaliador ({reevalTarget?.evaluatedByName || 'Chefia'}) e aos Recursos Humanos, cumprindo a resposta obrigatória prevista na LGT vigente.
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Motivo / Fundamento do Pedido de Reavaliação *
            </label>
            <textarea
              rows={4}
              required
              minLength={5}
              maxLength={1500}
              value={reevalNote}
              onChange={(e) => setReevalNote(e.target.value)}
              placeholder="Indique objectivamente os elementos ou evidências que justificam a revisão da nota atribuída..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
