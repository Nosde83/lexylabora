import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  EyeOff,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Plus,
  Search,
  Send,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  WORKER_FEEDBACK_CATEGORY_LABELS,
  WORKER_FEEDBACK_KIND_LABELS,
  WORKER_FEEDBACK_STATUS_LABELS,
  type WorkerFeedbackCategory,
  type WorkerFeedbackKind,
  type WorkerFeedbackPriority,
  type WorkerFeedbackRecord,
  type WorkerFeedbackStatus,
  type WorkerPortalProfile,
} from '../types';
import {
  archiveWorkerFeedback,
  deleteWorkerFeedback,
  respondToWorkerFeedback,
  softDeleteWorkerFeedbackByHr,
  submitWorkerFeedback,
} from '../utils/workerPortalService';
import { Modal } from './Modal';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { FloatingActionButton } from './FloatingActionButton';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';

function formatDateTimeShort(iso: string): string {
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

const FEEDBACK_STATUS_COLOR: Record<WorkerFeedbackStatus, string> = {
  recebida: 'text-amber-700',
  em_analise: 'text-blue-800',
  respondida: 'text-emerald-700',
  implementada: 'text-emerald-800',
  arquivada: 'text-slate-500',
};

const FEEDBACK_KIND_COLOR: Record<WorkerFeedbackKind, string> = {
  sugestao: 'text-blue-900',
  reclamacao: 'text-rose-700',
  elogio: 'text-emerald-700',
  denuncia: 'text-amber-800',
};

// ===========================================================================
// 1. HR MANAGER TAB: GESTÃO DE SUGESTÕES E RECLAMAÇÕES
// ===========================================================================

interface WorkerFeedbackHrTabProps {
  feedbacks: WorkerFeedbackRecord[];
  currentUserName: string;
  currentUserEmail: string;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

export function WorkerFeedbackHrTab({
  feedbacks,
  currentUserName,
  currentUserEmail,
  onNotifyToast,
}: WorkerFeedbackHrTabProps) {
  const [search, setSearch] = useState('');
  const [viewScope, setViewScope] = useState<'activas' | 'arquivo' | 'apagadas'>('activas');
  const [kindFilter, setKindFilter] = useState<'todos' | WorkerFeedbackKind>('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | WorkerFeedbackStatus>('todos');
  const [priorityFilter, setPriorityFilter] = useState<'todos' | WorkerFeedbackPriority>('todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkArchiving, setBulkArchiving] = useState(false);
  const [sort, setSort] = useState<
    SortState<'sender' | 'subject' | 'priority' | 'date' | 'status'>
  >({ key: 'date', dir: 'desc' });

  const [activeItem, setActiveItem] = useState<WorkerFeedbackRecord | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<WorkerFeedbackRecord | null>(null);
  const [respStatus, setRespStatus] = useState<Exclude<WorkerFeedbackStatus, 'recebida'>>('respondida');
  const [respText, setRespText] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const isFeedbackArchived = (f: WorkerFeedbackRecord) =>
    Boolean(f.archived) || f.status === 'arquivada';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = feedbacks.filter((f) => {
      const isDeleted = Boolean(f.deletedAtIso);
      const isArchived = isFeedbackArchived(f);
      if (viewScope === 'apagadas') {
        if (!isDeleted) return false;
      } else if (viewScope === 'arquivo') {
        if (isDeleted || !isArchived) return false;
      } else {
        if (isDeleted || isArchived) return false;
      }
      if (kindFilter !== 'todos' && f.kind !== kindFilter) return false;
      if (viewScope === 'activas' && statusFilter !== 'todos' && f.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'todos' && f.priority !== priorityFilter) return false;
      if (!matchesDateRange(f.createdAtIso, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        f.subject.toLowerCase().includes(q) ||
        f.message.toLowerCase().includes(q) ||
        f.employeeName.toLowerCase().includes(q) ||
        f.employeeMec.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, sort, (f, key) => {
      switch (key) {
        case 'sender':
          return f.anonymous ? 'Colaborador Anónimo' : f.employeeName;
        case 'subject':
          return f.subject;
        case 'priority': {
          const rank: Record<string, number> = { baixa: 1, normal: 2, alta: 3, urgente: 4 };
          return rank[f.priority] ?? 0;
        }
        case 'date':
          return f.createdAtIso || '';
        case 'status':
          return f.status;
      }
    });
  }, [feedbacks, viewScope, search, kindFilter, statusFilter, priorityFilter, dateFrom, dateTo, sort]);

  const displayedRows = useMemo(() => {
    if (showAllRows || search.trim()) return filtered;
    return filtered.slice(0, 10);
  }, [filtered, showAllRows, search]);

  const counts = useMemo(
    () => ({
      active: feedbacks.filter((f) => !f.deletedAtIso && !isFeedbackArchived(f)).length,
      open: feedbacks.filter(
        (f) => !f.deletedAtIso && !isFeedbackArchived(f) && (f.status === 'recebida' || f.status === 'em_analise')
      ).length,
      sugestoes: feedbacks.filter((f) => !f.deletedAtIso && !isFeedbackArchived(f) && f.kind === 'sugestao').length,
      reclamacoes: feedbacks.filter(
        (f) => !f.deletedAtIso && !isFeedbackArchived(f) && (f.kind === 'reclamacao' || f.kind === 'denuncia')
      ).length,
      resolved: feedbacks.filter(
        (f) => !f.deletedAtIso && !isFeedbackArchived(f) && (f.status === 'respondida' || f.status === 'implementada')
      ).length,
      archived: feedbacks.filter((f) => !f.deletedAtIso && isFeedbackArchived(f)).length,
      deleted: feedbacks.filter((f) => Boolean(f.deletedAtIso)).length,
    }),
    [feedbacks]
  );

  const archivableResolved = useMemo(
    () =>
      feedbacks.filter(
        (f) =>
          !f.deletedAtIso &&
          !isFeedbackArchived(f) &&
          (f.status === 'respondida' || f.status === 'implementada')
      ),
    [feedbacks]
  );

  const handleToggleArchive = async (item: WorkerFeedbackRecord) => {
    const nextArchived = !isFeedbackArchived(item);
    setBusyId(item.id);
    try {
      await archiveWorkerFeedback(item, nextArchived);
      onNotifyToast?.({
        title: nextArchived ? 'Comunicação arquivada' : 'Comunicação restaurada',
        body: nextArchived
          ? `"${item.subject}" foi movida para o separador Arquivo.`
          : `"${item.subject}" voltou à lista activa.`,
        tone: 'info',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao actualizar arquivo.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkArchiveResolved = async () => {
    if (archivableResolved.length === 0) return;
    setBulkArchiving(true);
    try {
      for (const item of archivableResolved) {
        await archiveWorkerFeedback(item, true);
      }
      onNotifyToast?.({
        title: 'Comunicações arquivadas',
        body: `${archivableResolved.length} comunicação(ões) respondida(s)/implementada(s) enviada(s) para o Arquivo.`,
        tone: 'success',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao arquivar comunicações.');
    } finally {
      setBulkArchiving(false);
    }
  };

  const openRespond = (item: WorkerFeedbackRecord) => {
    setActiveItem(item);
    setRespStatus(item.status === 'recebida' ? 'respondida' : item.status);
    setRespText(item.hrResponse || '');
    setErrMsg('');
  };

  const handleSaveResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    setErrMsg('');
    setSaving(true);
    try {
      await respondToWorkerFeedback({
        record: activeItem,
        status: respStatus,
        hrResponse:
          respText.trim() ||
          (respStatus === 'em_analise'
            ? 'A sua comunicação encontra-se em análise pelos Recursos Humanos.'
            : respStatus === 'implementada'
            ? 'Agradecemos o contributo. A melhoria sugerida foi implementada.'
            : 'Agradecemos a sua comunicação. A resposta foi registada pelos Recursos Humanos.'),
        handledByName: currentUserName,
        handledByEmail: currentUserEmail,
      });
      onNotifyToast?.({
        title: 'Resposta enviada ao trabalhador',
        body: `O estado de "${activeItem.subject}" foi actualizado para ${WORKER_FEEDBACK_STATUS_LABELS[respStatus]}.`,
        tone: 'success',
      });
      setActiveItem(null);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao guardar resposta.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: WorkerFeedbackRecord, reason?: string) => {
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 5) return;
    setSaving(true);
    try {
      await softDeleteWorkerFeedbackByHr({
        record: item,
        deletionReason: cleanReason,
        deletedByName: currentUserName,
        deletedByEmail: currentUserEmail,
      });
      setConfirmDeleteTarget(null);
      setActiveItem(null);
      onNotifyToast?.({
        title: 'Comunicação apagada com registo',
        body: 'O registo foi marcado como apagado com justificação visível para RH e trabalhador.',
        tone: 'info',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao eliminar comunicação.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Mini KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500">Por Tratar</p>
          <p className="font-mono text-xl font-bold text-amber-700 mt-0.5 tabular-nums">
            {counts.open}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500">Sugestões</p>
          <p className="font-mono text-xl font-bold text-blue-900 mt-0.5 tabular-nums">
            {counts.sugestoes}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500">Reclamações / Ética</p>
          <p className="font-mono text-xl font-bold text-rose-700 mt-0.5 tabular-nums">
            {counts.reclamacoes}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500">Respondidas / Implementadas</p>
          <p className="font-mono text-xl font-bold text-emerald-700 mt-0.5 tabular-nums">
            {counts.resolved}
          </p>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-2.5">
          {/* Scope Tabs: Activas / Arquivo / Apagadas */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'activas', label: `Activas (${counts.active})` },
                  { id: 'arquivo', label: `Arquivo (${counts.archived})` },
                  ...(counts.deleted > 0
                    ? [{ id: 'apagadas' as const, label: `Apagadas (${counts.deleted})` }]
                    : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setViewScope(tab.id);
                    setShowAllRows(false);
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                    viewScope === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {viewScope === 'activas' && archivableResolved.length > 0 && (
              <button
                type="button"
                disabled={bulkArchiving}
                onClick={handleBulkArchiveResolved}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                {bulkArchiving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
                Arquivar Respondidas ({archivableResolved.length})
              </button>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar por assunto, conteúdo ou trabalhador..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(['todos', 'sugestao', 'reclamacao', 'elogio', 'denuncia'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKindFilter(k)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      kindFilter === k
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {k === 'todos'
                      ? 'Todos'
                      : k === 'sugestao'
                      ? 'Sugestões'
                      : k === 'reclamacao'
                      ? 'Reclamações'
                      : k === 'elogio'
                      ? 'Elogios'
                      : 'Ética'}
                  </button>
                ))}
              </div>

              {viewScope === 'activas' && (
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'todos' | WorkerFeedbackStatus)
                  }
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
                >
                  <option value="todos">Todos os estados</option>
                  {(['recebida', 'em_analise', 'respondida', 'implementada'] as WorkerFeedbackStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {WORKER_FEEDBACK_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as 'todos' | WorkerFeedbackPriority)
              }
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="todos">Todas as prioridades</option>
              <option value="urgente">Urgente</option>
              <option value="alta">Alta</option>
              <option value="normal">Normal</option>
            </select>
            <DateRangeFilter
              label="Recebido:"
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
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center max-w-md mx-auto">
            <MessageSquareText className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">
              Nenhuma sugestão ou reclamação registada
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              As sugestões de melhoria, reclamações, elogios ou reportes anónimos enviados pelos
              trabalhadores no Portal aparecerão aqui para tratamento e resposta.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <SortableTh
                    label="Remetente"
                    sortKey="sender"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Tipo & Assunto"
                    sortKey="subject"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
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
                    label="Recebido em"
                    sortKey="date"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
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
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acção</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedRows.map((item) => {
                  const isDeleted = Boolean(item.deletedAtIso);
                  const isArchived = isFeedbackArchived(item);
                  const isRowBusy = busyId === item.id;
                  return (
                  <tr key={item.id} className={`hover:bg-slate-50/70 ${isDeleted ? 'bg-rose-50/40 opacity-85' : isArchived ? 'bg-slate-50/50 opacity-85' : ''}`}>
                    <td className="py-3 px-4">
                      {item.anonymous ? (
                        <div className="inline-flex items-center gap-1.5 text-slate-700">
                          <EyeOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <div>
                            <p className="text-xs font-semibold text-slate-800">
                              Colaborador Anónimo
                            </p>
                            <p className="text-[11px] text-slate-400">Identidade protegida</p>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <p className="font-medium text-slate-900">{item.employeeName}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {item.employeeMec} · {item.employeeDepartment || '—'}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className={`font-semibold ${FEEDBACK_KIND_COLOR[item.kind]}`}>
                          {WORKER_FEEDBACK_KIND_LABELS[item.kind]}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500">
                          {WORKER_FEEDBACK_CATEGORY_LABELS[item.category]}
                        </span>
                        {isDeleted && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-bold">
                            Apagada
                          </span>
                        )}
                        {!isDeleted && isArchived && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 text-[10px] font-semibold">
                            Arquivada
                          </span>
                        )}
                      </div>
                      <p className={`font-semibold truncate ${isDeleted ? 'line-through text-slate-500' : 'text-slate-900'}`}>{item.subject}</p>
                      {isDeleted && item.deletionReason ? (
                        <p className="text-[11px] text-rose-700 line-clamp-1 mt-0.5">
                          Justificação: {item.deletionReason}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{item.message}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          item.priority === 'urgente'
                            ? 'font-semibold text-rose-700'
                            : item.priority === 'alta'
                            ? 'font-semibold text-amber-700'
                            : 'text-slate-600'
                        }
                      >
                        {item.priority === 'urgente'
                          ? 'Urgente'
                          : item.priority === 'alta'
                          ? 'Alta'
                          : 'Normal'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTimeShort(item.createdAtIso)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      {isDeleted ? (
                        <span className="text-rose-700">Apagada pelo Superior</span>
                      ) : (
                        <span className={FEEDBACK_STATUS_COLOR[item.status]}>
                          {WORKER_FEEDBACK_STATUS_LABELS[item.status]}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openRespond(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
                        >
                          <MessageSquareText className="w-3.5 h-3.5" />
                          {isDeleted
                            ? 'Ver Registo'
                            : item.status === 'recebida' || item.status === 'em_analise'
                            ? 'Analisar & Responder'
                            : 'Ver / Actualizar'}
                        </button>
                        {!isDeleted && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => void handleToggleArchive(item)}
                            title={isArchived ? 'Restaurar do Arquivo' : 'Enviar para o Arquivo'}
                            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg disabled:opacity-50"
                          >
                            {isRowBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isArchived ? (
                              <ArchiveRestore className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length > 10 && !search.trim() && (
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  A exibir{' '}
                  <strong>{showAllRows ? filtered.length : Math.min(10, filtered.length)}</strong>{' '}
                  de <strong>{filtered.length}</strong> registo(s) (10 mais recentes por padrão)
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllRows((prev) => !prev)}
                  className="px-3 py-1 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  {showAllRows ? 'Mostrar apenas 10 mais recentes' : `Ver todas (${filtered.length})`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL: HR RESPOND TO FEEDBACK */}
      <Modal
        open={Boolean(activeItem)}
        onClose={() => setActiveItem(null)}
        title={activeItem?.subject || 'Sugestão / Reclamação'}
        subtitle={
          activeItem
            ? `${WORKER_FEEDBACK_KIND_LABELS[activeItem.kind]} · ${WORKER_FEEDBACK_CATEGORY_LABELS[activeItem.category]}`
            : ''
        }
        size="lg"
        footer={
          activeItem ? (
            <div className="w-full flex items-center justify-between gap-2">
              {!activeItem.deletedAtIso ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmDeleteTarget(activeItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Eliminar
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveItem(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Fechar
                </button>
                {!activeItem.deletedAtIso && (
                  <button
                    type="submit"
                    form="hr-feedback-response-form"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Enviar Resposta
                  </button>
                )}
              </div>
            </div>
          ) : null
        }
      >
        {activeItem && (
          <form id="hr-feedback-response-form" onSubmit={handleSaveResponse} className="space-y-4">
            {errMsg && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errMsg}</span>
              </div>
            )}

            <DeletionAuditCallout
              deletedAtIso={activeItem.deletedAtIso}
              deletedByName={activeItem.deletedByName}
              deletedByRole={activeItem.deletedByRole}
              deletionReason={activeItem.deletionReason}
              itemLabel="Comunicação"
            />

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  {activeItem.anonymous
                    ? 'Colaborador Anónimo (Identidade Protegida)'
                    : `${activeItem.employeeName} (${activeItem.employeeMec}) · ${activeItem.employeeDepartment || '—'}`}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {formatDateTimeShort(activeItem.createdAtIso)}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-line leading-relaxed pt-1">
                {activeItem.message}
              </p>
            </div>

            {activeItem.anonymous && (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2">
                <Shield className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Esta comunicação foi enviada em modo anónimo. A resposta que escrever abaixo será
                  entregue de forma privada no portal do remetente sem revelar a sua identidade.
                </span>
              </div>
            )}

            {!activeItem.deletedAtIso ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Estado de Tratamento
                  </label>
                  <select
                    value={respStatus}
                    onChange={(e) =>
                      setRespStatus(e.target.value as Exclude<WorkerFeedbackStatus, 'recebida'>)
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                  >
                    <option value="em_analise">Em Análise</option>
                    <option value="respondida">Respondida</option>
                    <option value="implementada">Implementada / Resolvida</option>
                    <option value="arquivada">Arquivada</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Resposta Oficial dos Recursos Humanos
                  </label>
                  <textarea
                    rows={5}
                    maxLength={3000}
                    value={respText}
                    onChange={(e) => setRespText(e.target.value)}
                    placeholder="Escreva a resposta formal, providências tomadas ou retorno dirigido ao trabalhador..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>
              </>
            ) : activeItem.hrResponse ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs">
                <p className="font-semibold text-slate-700">Resposta anterior registada:</p>
                <p className="text-slate-600 whitespace-pre-line">{activeItem.hrResponse}</p>
              </div>
            ) : null}
          </form>
        )}
      </Modal>

      <ConfirmActionModal
        open={Boolean(confirmDeleteTarget)}
        onClose={() => {
          if (!saving) setConfirmDeleteTarget(null);
        }}
        title="Confirmar Eliminação de Comunicação"
        message={
          <span>
            Tem a certeza que pretende apagar a comunicação{' '}
            <strong>{confirmDeleteTarget?.subject}</strong>?
          </span>
        }
        detail="Esta comunicação permanecerá registada nos ambientes RH e do Trabalhador como apagada com a sua justificação."
        confirmLabel="Confirmar Eliminação"
        requireReason
        reasonLabel="Justificação da Eliminação *"
        reasonPlaceholder="Explique o motivo pelo qual esta comunicação está a ser apagada..."
        busy={saving}
        onConfirm={async (reason) => {
          if (!confirmDeleteTarget) return;
          await handleDelete(confirmDeleteTarget, reason);
        }}
      />
    </div>
  );
}

// ===========================================================================
// 2. WORKER PORTAL TAB: CANAL DE SUGESTÕES E RECLAMAÇÕES
// ===========================================================================

interface WorkerFeedbackWorkerTabProps {
  profile: WorkerPortalProfile;
  feedbacks: WorkerFeedbackRecord[];
  onToast: (tone: 'success' | 'error', text: string) => void;
}

export function WorkerFeedbackWorkerTab({
  profile,
  feedbacks,
  onToast,
}: WorkerFeedbackWorkerTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [kind, setKind] = useState<WorkerFeedbackKind>('sugestao');
  const [category, setCategory] = useState<WorkerFeedbackCategory>('ambiente_trabalho');
  const [priority, setPriority] = useState<WorkerFeedbackPriority>('normal');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<WorkerFeedbackRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // History filters & sorting
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'todos' | WorkerFeedbackKind>('todos');
  const [statusFilter, setStatusFilter] = useState<'activas' | 'arquivo' | 'todos' | 'apagadas' | WorkerFeedbackStatus>('activas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAllWorkerRows, setShowAllWorkerRows] = useState(false);
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'subject_asc' | 'status'>(
    'date_desc'
  );

  const isWorkerArchived = (f: WorkerFeedbackRecord) =>
    Boolean(f.archived) || f.status === 'arquivada';

  const deletedCount = useMemo(
    () => feedbacks.filter((f) => Boolean(f.deletedAtIso)).length,
    [feedbacks]
  );

  const archivedWorkerCount = useMemo(
    () => feedbacks.filter((f) => !f.deletedAtIso && isWorkerArchived(f)).length,
    [feedbacks]
  );

  const filteredFeedbacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = feedbacks.filter((f) => {
      if (kindFilter !== 'todos' && f.kind !== kindFilter) return false;
      const archived = isWorkerArchived(f);
      if (statusFilter === 'apagadas') {
        if (!f.deletedAtIso) return false;
      } else if (statusFilter === 'arquivo') {
        if (f.deletedAtIso || !archived) return false;
      } else if (statusFilter === 'activas') {
        if (f.deletedAtIso || archived) return false;
      } else if (statusFilter !== 'todos') {
        if (f.deletedAtIso || f.status !== statusFilter) return false;
      }
      if (!matchesDateRange(f.createdAtIso, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        f.subject.toLowerCase().includes(q) ||
        f.message.toLowerCase().includes(q) ||
        (f.hrResponse || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(
      list,
      {
        key: sortBy === 'date_asc' || sortBy === 'date_desc' ? 'date' : sortBy === 'subject_asc' ? 'subject' : 'status',
        dir: sortBy === 'date_desc' ? 'desc' : 'asc',
      },
      (f, key) => {
        switch (key) {
          case 'date':
            return f.createdAtIso || '';
          case 'subject':
            return f.subject;
          case 'status':
            return f.status;
        }
      }
    );
  }, [feedbacks, search, kindFilter, statusFilter, dateFrom, dateTo, sortBy]);

  const displayedWorkerFeedbacks = useMemo(() => {
    if (showAllWorkerRows || search.trim()) return filteredFeedbacks;
    return filteredFeedbacks.slice(0, 10);
  }, [filteredFeedbacks, showAllWorkerRows, search]);

  const openQuickModal = (presetKind: WorkerFeedbackKind) => {
    setKind(presetKind);
    setCategory(presetKind === 'denuncia' ? 'etica_conduta' : 'ambiente_trabalho');
    setPriority(presetKind === 'reclamacao' || presetKind === 'denuncia' ? 'alta' : 'normal');
    setSubject('');
    setMessage('');
    setAnonymous(presetKind === 'denuncia');
    setErrMsg('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      setErrMsg('Preencha o assunto e descreva a sua sugestão ou reclamação.');
      return;
    }
    setErrMsg('');
    setSaving(true);
    try {
      await submitWorkerFeedback({
        profile,
        kind,
        category,
        subject,
        message,
        anonymous,
        priority,
      });
      setModalOpen(false);
      onToast(
        'success',
        anonymous
          ? 'Comunicação enviada em modo anónimo aos Recursos Humanos.'
          : 'Comunicação enviada aos Recursos Humanos com sucesso.'
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao enviar comunicação.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900">
            Sugestões e Reclamações
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Canal directo e confidencial com os Recursos Humanos para melhorias, reclamações ou
            reconhecimento
          </p>
        </div>
      </div>

      <FloatingActionButton
        label="Nova Comunicação"
        shortLabel="Nova Mensagem"
        onClick={() => openQuickModal('sugestao')}
        environment="worker"
      />

      {/* Quick Type Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            {
              id: 'sugestao' as const,
              title: 'Sugestão de Melhoria',
              hint: 'Ideias para processos, bem-estar ou ambiente de trabalho',
            },
            {
              id: 'reclamacao' as const,
              title: 'Reclamação',
              hint: 'Reportar inconformidades, condições ou ocorrências',
            },
            {
              id: 'elogio' as const,
              title: 'Elogio / Reconhecimento',
              hint: 'Destacar boas práticas, colegas ou equipas',
            },
            {
              id: 'denuncia' as const,
              title: 'Reporte / Ética',
              hint: 'Canal confidencial (com opção de envio anónimo)',
            },
          ] as const
        ).map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => openQuickModal(card.id)}
            className="text-left p-3.5 bg-white border border-slate-200 hover:border-blue-900 rounded-xl transition-colors"
          >
            <p className={`text-xs font-semibold ${FEEDBACK_KIND_COLOR[card.id]}`}>{card.title}</p>
            <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{card.hint}</p>
          </button>
        ))}
      </div>

      {/* Worker Feedback History */}
      {feedbacks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <MessageSquarePlus className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-semibold text-slate-800">
            Ainda não submeteu sugestões ou reclamações
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            A sua opinião ajuda a melhorar a empresa. Pode enviar comunicações identificadas ou em
            modo anónimo e acompanhar aqui a resposta dos Recursos Humanos.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[180px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar comunicações..."
                  className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                />
              </div>
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as 'todos' | WorkerFeedbackKind)}
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="todos">Todos os tipos</option>
                {(Object.keys(WORKER_FEEDBACK_KIND_LABELS) as WorkerFeedbackKind[]).map((k) => (
                  <option key={k} value={k}>
                    {WORKER_FEEDBACK_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'activas' | 'arquivo' | 'todos' | 'apagadas' | WorkerFeedbackStatus);
                  setShowAllWorkerRows(false);
                }}
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="activas">Activas</option>
                <option value="arquivo">Arquivo ({archivedWorkerCount})</option>
                <option value="todos">Todos os estados</option>
                {(Object.keys(WORKER_FEEDBACK_STATUS_LABELS) as WorkerFeedbackStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {WORKER_FEEDBACK_STATUS_LABELS[st]}
                    </option>
                  )
                )}
                {deletedCount > 0 && (
                  <option value="apagadas">Apagadas pelo Superior ({deletedCount})</option>
                )}
              </select>
              <DateRangeFilter
                label="Data:"
                compact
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
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'date_desc' | 'date_asc' | 'subject_asc' | 'status'
                )
              }
              aria-label="Ordenar comunicações"
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="date_desc">Ordenar: Mais recentes</option>
              <option value="date_asc">Ordenar: Mais antigas</option>
              <option value="subject_asc">Ordenar: Assunto (A→Z)</option>
              <option value="status">Ordenar: Estado</option>
            </select>
          </div>

          {filteredFeedbacks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              Nenhuma comunicação corresponde aos filtros seleccionados.
            </div>
          ) : (
            <>
            {displayedWorkerFeedbacks.map((item) => {
            const isDeleted = Boolean(item.deletedAtIso);
            const isArchived = isWorkerArchived(item);
            return (
            <article
              key={item.id}
              className={`bg-white border rounded-xl p-5 space-y-3 ${
                isDeleted ? 'border-rose-200 bg-rose-50/20' : isArchived ? 'border-slate-200 opacity-85' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className={`font-semibold ${FEEDBACK_KIND_COLOR[item.kind]}`}>
                      {WORKER_FEEDBACK_KIND_LABELS[item.kind]}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500">
                      {WORKER_FEEDBACK_CATEGORY_LABELS[item.category]}
                    </span>
                    {isDeleted && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-bold">
                        Apagada pelo Superior
                      </span>
                    )}
                    {!isDeleted && isArchived && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 text-[10px] font-semibold">
                        Arquivada
                      </span>
                    )}
                    {item.anonymous && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                          <EyeOff className="w-3 h-3" />
                          Enviado como Anónimo
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className={`text-sm sm:text-base font-semibold ${isDeleted ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                    {item.subject}
                  </h2>
                </div>

                <div className="flex items-center gap-3 text-xs shrink-0">
                  {isDeleted ? (
                    <span className="font-semibold text-rose-700">Apagada pelo Superior</span>
                  ) : (
                    <span className={`font-semibold ${FEEDBACK_STATUS_COLOR[item.status]}`}>
                      {WORKER_FEEDBACK_STATUS_LABELS[item.status]}
                    </span>
                  )}
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {formatDateTimeShort(item.createdAtIso)}
                  </span>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {item.message}
              </p>

              <DeletionAuditCallout
                deletedAtIso={item.deletedAtIso}
                deletedByName={item.deletedByName}
                deletedByRole={item.deletedByRole}
                deletionReason={item.deletionReason}
                itemLabel="Comunicação"
              />

              {item.hrResponse && (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                  <p className="text-[11px] font-semibold text-emerald-900 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Resposta dos Recursos Humanos
                    {item.handledAtIso ? ` · ${formatDateTimeShort(item.handledAtIso)}` : ''}
                  </p>
                  <p className="text-xs text-emerald-950 whitespace-pre-line leading-relaxed">
                    {item.hrResponse}
                  </p>
                </div>
              )}

              {!isDeleted && item.status === 'recebida' && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTarget(item)}
                    className="text-xs font-medium text-rose-700 hover:underline"
                  >
                    Retirar comunicação
                  </button>
                </div>
              )}
            </article>
            );
            })}
            {filteredFeedbacks.length > 10 && !search.trim() && (
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  A exibir{' '}
                  <strong>
                    {showAllWorkerRows ? filteredFeedbacks.length : Math.min(10, filteredFeedbacks.length)}
                  </strong>{' '}
                  de <strong>{filteredFeedbacks.length}</strong> registo(s)
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllWorkerRows((prev) => !prev)}
                  className="px-3 py-1 text-xs font-semibold text-blue-900 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  {showAllWorkerRows
                    ? 'Mostrar apenas 10 mais recentes'
                    : `Ver todas (${filteredFeedbacks.length})`}
                </button>
              </div>
            )}
            </>
          )}
        </div>
      )}

      {/* MODAL: NEW FEEDBACK */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nova Sugestão ou Reclamação"
        subtitle="Partilhe ideias de melhoria ou reporte situações directamente aos Recursos Humanos"
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-feedback-form"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Submeter Comunicação
            </button>
          </div>
        }
      >
        <form id="worker-feedback-form" onSubmit={handleSubmit} className="space-y-4">
          {errMsg && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tipo *</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as WorkerFeedbackKind)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {(Object.keys(WORKER_FEEDBACK_KIND_LABELS) as WorkerFeedbackKind[]).map((k) => (
                  <option key={k} value={k}>
                    {WORKER_FEEDBACK_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Área / Tema</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as WorkerFeedbackCategory)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {(Object.keys(WORKER_FEEDBACK_CATEGORY_LABELS) as WorkerFeedbackCategory[]).map(
                  (c) => (
                    <option key={c} value={c}>
                      {WORKER_FEEDBACK_CATEGORY_LABELS[c]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prioridade</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as WorkerFeedbackPriority)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                <option value="normal">Normal</option>
                <option value="alta">Alta</option>
                <option value="urgente">Urgente</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Assunto *</label>
            <input
              type="text"
              required
              maxLength={180}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Resumo claro da sua sugestão ou reclamação"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Descrição Detalhada *
            </label>
            <textarea
              rows={5}
              required
              maxLength={4000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Explique os factos, contexto ou proposta de solução de forma clara e construtiva..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
            />
            <div className="text-xs">
              <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-blue-900" />
                Submeter de forma anónima
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                O seu nome, N.º MEC e departamento ficam ocultos para os Recursos Humanos. Ainda
                assim, poderá consultar a resposta oficial directamente neste separador.
              </p>
            </div>
          </label>
        </form>
      </Modal>

      <ConfirmActionModal
        open={Boolean(confirmDeleteTarget)}
        onClose={() => {
          if (!deleting) setConfirmDeleteTarget(null);
        }}
        title="Confirmar Eliminação"
        message={
          <span>
            Tem a certeza que pretende eliminar o registo{' '}
            <strong>{confirmDeleteTarget?.subject}</strong>?
          </span>
        }
        detail="Esta comunicação e eventual resposta registada serão removidas permanentemente."
        busy={deleting}
        onConfirm={async () => {
          if (!confirmDeleteTarget) return;
          setDeleting(true);
          try {
            await deleteWorkerFeedback(confirmDeleteTarget);
            onToast('success', 'Comunicação removida.');
            setConfirmDeleteTarget(null);
          } catch (err) {
            onToast('error', err instanceof Error ? err.message : 'Erro ao remover comunicação.');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
