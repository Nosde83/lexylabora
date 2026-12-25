import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Headphones,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  WORKER_SUPPORT_CATEGORY_LABELS,
  WORKER_SUPPORT_PRIORITY_LABELS,
  WORKER_SUPPORT_STATUS_LABELS,
  type SupportTicket,
  type WorkerPortalProfile,
  type WorkerSupportTicket,
  type WorkerSupportTicketCategory,
  type WorkerSupportTicketPriority,
  type WorkerSupportTicketStatus,
} from '../types';
import {
  archiveWorkerSupportTicket,
  createWorkerSupportTicket,
  deleteWorkerSupportTicket,
  escalateWorkerTicketToSupplier,
  replyWorkerSupportTicketAsHr,
  replyWorkerSupportTicketAsWorker,
  setWorkerSupportTicketClosedByWorker,
  updateWorkerSupportTicketMetaAsHr,
} from '../utils/workerSupportService';
import { SUPPORT_TICKET_STATUS_META } from '../utils/adminBackofficeService';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { Modal } from './Modal';
import { FloatingActionButton } from './FloatingActionButton';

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

const STATUS_BADGE_CLASS: Record<WorkerSupportTicketStatus, string> = {
  aberto: 'bg-amber-50 text-amber-800 border-amber-200',
  em_analise: 'bg-blue-50 text-blue-800 border-blue-200',
  aguarda_trabalhador: 'bg-violet-50 text-violet-800 border-violet-200',
  escalado_fornecedor: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  resolvido: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  fechado: 'bg-slate-100 text-slate-600 border-slate-200',
};

const PRIORITY_BADGE_CLASS: Record<WorkerSupportTicketPriority, string> = {
  baixa: 'bg-slate-100 text-slate-600 border-slate-200',
  media: 'bg-blue-50 text-blue-700 border-blue-200',
  alta: 'bg-amber-50 text-amber-800 border-amber-200',
  urgente: 'bg-rose-50 text-rose-700 border-rose-200',
};

// ===========================================================================
// 1. WORKER PORTAL TAB (/worker) — SUPORTE TÉCNICO DO TRABALHADOR
// ===========================================================================

interface WorkerSupportWorkerTabProps {
  profile: WorkerPortalProfile;
  tickets: WorkerSupportTicket[];
  accentColor: string;
  accentBg: string;
  accentBorder: string;
  initialTicketId?: string | null;
  onConsumeInitialTicket?: () => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

export const WorkerSupportWorkerTab: React.FC<WorkerSupportWorkerTabProps> = ({
  profile,
  tickets,
  accentColor,
  accentBg,
  accentBorder,
  initialTicketId,
  onConsumeInitialTicket,
  onNotifyToast,
}) => {
  const [view, setView] = useState<'list' | 'new' | 'detail'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'todos' | 'abertos' | 'resolvidos' | 'apagados'>('todos');
  const [search, setSearch] = useState('');

  // New ticket form
  const [category, setCategory] = useState<WorkerSupportTicketCategory>('erro_sistema');
  const [priority, setPriority] = useState<WorkerSupportTicketPriority>('media');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  // Reply composer
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  React.useEffect(() => {
    if (initialTicketId) {
      setSelectedId(initialTicketId);
      setView('detail');
      setErrMsg('');
      onConsumeInitialTicket?.();
    }
  }, [initialTicketId, onConsumeInitialTicket]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedId) || null,
    [tickets, selectedId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      const isDeleted = Boolean(t.deletedAtIso);
      if (statusFilter === 'abertos') {
        if (isDeleted || t.status === 'resolvido' || t.status === 'fechado') return false;
      } else if (statusFilter === 'resolvidos') {
        if (isDeleted || (t.status !== 'resolvido' && t.status !== 'fechado')) return false;
      } else if (statusFilter === 'apagados') {
        if (!isDeleted) return false;
      }
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.deletionReason || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, search]);

  const counts = useMemo(
    () => ({
      open: tickets.filter(
        (t) => !t.deletedAtIso && t.status !== 'resolvido' && t.status !== 'fechado'
      ).length,
      escalated: tickets.filter((t) => !t.deletedAtIso && t.status === 'escalado_fornecedor')
        .length,
      resolved: tickets.filter(
        (t) => !t.deletedAtIso && (t.status === 'resolvido' || t.status === 'fechado')
      ).length,
      deleted: tickets.filter((t) => Boolean(t.deletedAtIso)).length,
    }),
    [tickets]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    if (!subject.trim() || !description.trim()) {
      setErrMsg('Preencha o assunto e descreva o problema técnico.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createWorkerSupportTicket({
        profile,
        category,
        priority,
        subject,
        description,
      });
      setSubject('');
      setDescription('');
      setCategory('erro_sistema');
      setPriority('media');
      setSelectedId(created.id);
      setView('detail');
      onNotifyToast?.({
        title: `Ticket ${created.ticketNumber} aberto`,
        body: 'O seu pedido técnico foi encaminhado para os Recursos Humanos.',
        tone: 'success',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Não foi possível abrir o ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    setSendingReply(true);
    setErrMsg('');
    try {
      await replyWorkerSupportTicketAsWorker({
        ticket: selectedTicket,
        body: replyBody,
      });
      setReplyBody('');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao enviar resposta.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleToggleClosed = async (closed: boolean) => {
    if (!selectedTicket) return;
    setSendingReply(true);
    setErrMsg('');
    try {
      await setWorkerSupportTicketClosedByWorker({
        ticket: selectedTicket,
        closed,
      });
      onNotifyToast?.({
        title: closed ? 'Ticket encerrado' : 'Ticket reaberto',
        body: closed
          ? `O ticket ${selectedTicket.ticketNumber} foi fechado com confirmação de resolução.`
          : `O ticket ${selectedTicket.ticketNumber} foi reaberto para nova análise.`,
        tone: closed ? 'success' : 'info',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao actualizar estado do ticket.');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: accentBg, color: accentColor, border: `1px solid ${accentBorder}` }}
          >
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Suporte Técnico do Portal</h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Reporte problemas de acesso, documentos, notificações ou falhas técnicas da aplicação.
              O atendimento inicial é assegurado pelo RH e, se necessário, escalado à equipa técnica especializada.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {view !== 'list' && (
            <button
              type="button"
              onClick={() => {
                setView('list');
                setErrMsg('');
              }}
              className="h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors"
            >
              Ver Todos ({tickets.length})
            </button>
          )}
        </div>
      </div>

      <FloatingActionButton
        label="Abrir Ticket Técnico"
        shortLabel="Novo Ticket"
        hidden={view === 'new'}
        accentColor={accentColor}
        onClick={() => {
          setView('new');
          setErrMsg('');
        }}
        environment="worker"
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Em Curso</p>
          <p className="text-xl font-bold text-slate-900 mt-1">{counts.open}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">Escalados</p>
          <p className="text-xl font-bold text-indigo-900 mt-1">{counts.escalated}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600">Resolvidos</p>
          <p className="text-xl font-bold text-emerald-800 mt-1">{counts.resolved}</p>
        </div>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errMsg}</span>
        </div>
      )}

      {/* NEW TICKET FORM */}
      {view === 'new' && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Novo Pedido de Suporte Técnico</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Descreva o ocorrido com clareza para agilizar a resolução.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Categoria do Problema
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as WorkerSupportTicketCategory)}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                {(Object.keys(WORKER_SUPPORT_CATEGORY_LABELS) as WorkerSupportTicketCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {WORKER_SUPPORT_CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Urgência
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as WorkerSupportTicketPriority)}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                {(Object.keys(WORKER_SUPPORT_PRIORITY_LABELS) as WorkerSupportTicketPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {WORKER_SUPPORT_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Assunto *
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={180}
              required
              placeholder="Ex.: Não consigo descarregar o recibo de vencimento no telemóvel"
              className="w-full h-10 px-3.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Descrição Detalhada *
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={2500}
              required
              placeholder="Indique o que tentou fazer, a mensagem de erro apresentada (se houver) e em que momento aconteceu."
              className="w-full p-3.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setView('list')}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{ backgroundColor: accentColor }}
              className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Enviar Ticket Técnico
            </button>
          </div>
        </form>
      )}

      {/* LIST VIEW */}
      {view === 'list' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'todos', label: `Todos (${tickets.length})` },
                  { id: 'abertos', label: `Em Curso (${counts.open})` },
                  { id: 'resolvidos', label: `Resolvidos (${counts.resolved})` },
                  ...(counts.deleted > 0
                    ? [{ id: 'apagados' as const, label: `Apagados (${counts.deleted})` }]
                    : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {tickets.length > 0 && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar ticket..."
                  className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-200"
                />
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 text-center">
              <LifeBuoy className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-700">Sem tickets técnicos nesta vista</p>
              <p className="text-xs text-slate-500 mt-1">
                Caso encontre qualquer dificuldade no Portal, abra um ticket técnico acima.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((t) => {
                const lastMsg = t.messages?.[t.messages.length - 1];
                const isDeleted = Boolean(t.deletedAtIso);
                const awaitingReply = !isDeleted && t.status === 'aguarda_trabalhador';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(t.id);
                      setView('detail');
                      setErrMsg('');
                    }}
                    className={`w-full text-left px-4 py-3.5 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      isDeleted ? 'bg-rose-50/40' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-slate-700">
                          {t.ticketNumber}
                        </span>
                        {isDeleted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md border bg-rose-50 text-rose-800 border-rose-200">
                            <Trash2 className="w-3 h-3" />
                            Apagado pelo Superior
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[10px] font-semibold rounded-md border ${STATUS_BADGE_CLASS[t.status]}`}
                          >
                            {WORKER_SUPPORT_STATUS_LABELS[t.status]}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[10px] font-semibold rounded-md border ${PRIORITY_BADGE_CLASS[t.priority]}`}
                        >
                          {WORKER_SUPPORT_PRIORITY_LABELS[t.priority]}
                        </span>
                        {t.escalatedTicketNumber && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <ArrowUpRight className="w-3 h-3" />
                            Nível 2 · {t.escalatedTicketNumber}
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-sm font-semibold truncate ${
                          isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                        }`}
                      >
                        {t.subject}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {WORKER_SUPPORT_CATEGORY_LABELS[t.category]}
                        {lastMsg ? ` · Última mensagem: ${lastMsg.senderName}` : ''}
                      </p>
                      {isDeleted && t.deletionReason && (
                        <p className="text-[11px] text-rose-800 truncate">
                          <strong>Justificação:</strong> {t.deletionReason}
                        </p>
                      )}
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                      <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDateTimePt(t.deletedAtIso || t.lastMessageAtIso)}
                      </span>
                      {awaitingReply && (
                        <span className="text-[10px] font-bold text-violet-700">
                          Resposta do RH disponível
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DETAIL / THREAD VIEW */}
      {view === 'detail' && selectedTicket && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-slate-800">
                  {selectedTicket.ticketNumber}
                </span>
                {selectedTicket.deletedAtIso ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-rose-50 text-rose-800 border-rose-200">
                    <Trash2 className="w-3 h-3" />
                    Apagado pelo Superior
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border ${STATUS_BADGE_CLASS[selectedTicket.status]}`}
                  >
                    {WORKER_SUPPORT_STATUS_LABELS[selectedTicket.status]}
                  </span>
                )}
                <span
                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border ${PRIORITY_BADGE_CLASS[selectedTicket.priority]}`}
                >
                  {WORKER_SUPPORT_PRIORITY_LABELS[selectedTicket.priority]}
                </span>
              </div>
              {!selectedTicket.deletedAtIso && (
                <div className="flex flex-wrap items-center gap-2">
                  {(selectedTicket.status === 'resolvido' || selectedTicket.status === 'fechado') && (
                    <button
                      type="button"
                      disabled={sendingReply}
                      onClick={() => void handleToggleClosed(false)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Reabrir Ticket
                    </button>
                  )}
                  {selectedTicket.status !== 'fechado' && (
                    <button
                      type="button"
                      disabled={sendingReply}
                      onClick={() => void handleToggleClosed(true)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirmar Resolvido
                    </button>
                  )}
                </div>
              )}
            </div>

            <h3 className="text-base font-bold text-slate-900">{selectedTicket.subject}</h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span>Categoria: {WORKER_SUPPORT_CATEGORY_LABELS[selectedTicket.category]}</span>
              <span>Aberto em: {formatDateTimePt(selectedTicket.createdAtIso)}</span>
              {selectedTicket.assignedHrName && <span>Atendido por: {selectedTicket.assignedHrName}</span>}
            </div>

            <DeletionAuditCallout
              deletedAtIso={selectedTicket.deletedAtIso}
              deletedByName={selectedTicket.deletedByName}
              deletedByRole={selectedTicket.deletedByRole}
              deletionReason={selectedTicket.deletionReason}
              itemLabel="Ticket"
            />

            {selectedTicket.escalatedTicketNumber && (
              <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 text-xs text-indigo-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  Este ticket foi escalado pelo RH para o <strong>Suporte Técnico Especializado</strong>{' '}
                  (Referência <span className="font-mono font-bold">{selectedTicket.escalatedTicketNumber}</span>).
                </span>
              </div>
            )}
          </div>

          {/* Conversation thread */}
          <div className="p-4 sm:p-5 space-y-3 max-h-[420px] overflow-y-auto bg-white">
            {(selectedTicket.messages || []).map((m) => {
              const isWorker = m.senderType === 'worker';
              const isSupplierSync = m.senderType === 'supplier_sync';
              return (
                <div
                  key={m.id}
                  className={`flex ${isWorker ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed border ${
                      isWorker
                        ? 'bg-slate-900 text-white border-slate-900'
                        : isSupplierSync
                          ? 'bg-indigo-50 text-indigo-950 border-indigo-200'
                          : 'bg-slate-50 text-slate-800 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <span className={`font-bold text-[11px] ${isWorker ? 'text-slate-200' : isSupplierSync ? 'text-indigo-800' : 'text-slate-900'}`}>
                        {m.senderName}
                      </span>
                      <span className={`text-[10px] ${isWorker ? 'text-slate-400' : 'text-slate-400'}`}>
                        {formatDateTimePt(m.sentAtIso)}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Reply composer */}
          {!selectedTicket.deletedAtIso && (
            <form onSubmit={handleSendReply} className="p-4 border-t border-slate-200 bg-slate-50/70">
              {(selectedTicket.messages?.length ?? 0) >= 40 ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                  Este ticket atingiu o limite de 40 mensagens. Abra um novo ticket técnico se precisar
                  de apoio adicional.
                </p>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <textarea
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    rows={2}
                    maxLength={2500}
                    placeholder="Escreva mais detalhes ou responda ao RH..."
                    className="flex-1 px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyBody.trim()}
                    style={{ backgroundColor: accentColor }}
                    className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-auto px-4 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 shrink-0"
                  >
                    {sendingReply ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    Enviar
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
};

// ===========================================================================
// 2. HR MANAGER TAB (App da Empresa / WorkerHubView) — NÍVEL 1 + ESCALAMENTO
// ===========================================================================

interface WorkerSupportHrTabProps {
  workspaceOwnerId: string;
  companyName: string;
  planName: string;
  currentUserName: string;
  currentUserEmail: string;
  tickets: WorkerSupportTicket[];
  linkedSupplierTickets: SupportTicket[];
  onOpenSupplierTicket?: (supplierTicketId: string) => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

export const WorkerSupportHrTab: React.FC<WorkerSupportHrTabProps> = ({
  workspaceOwnerId,
  companyName,
  planName,
  currentUserName,
  currentUserEmail,
  tickets,
  linkedSupplierTickets,
  onOpenSupplierTicket,
  onNotifyToast,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'activos' | 'arquivados' | 'todos' | 'apagados' | WorkerSupportTicketStatus>('activos');
  const [priorityFilter, setPriorityFilter] = useState<'todos' | WorkerSupportTicketPriority>('todos');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showAllTickets, setShowAllTickets] = useState(false);

  // Reply & escalation modal states
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState<WorkerSupportTicketStatus>('aguarda_trabalhador');
  const [escalateNote, setEscalateNote] = useState('');
  const [showEscalateBox, setShowEscalateBox] = useState(false);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<WorkerSupportTicket | null>(null);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const supplierTicketMap = useMemo(() => {
    const map = new Map<string, SupportTicket>();
    for (const st of linkedSupplierTickets) {
      map.set(st.id, st);
    }
    return map;
  }, [linkedSupplierTickets]);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === activeId) || null,
    [tickets, activeId]
  );

  const activeLinkedSupplier = activeTicket?.escalatedTicketId
    ? supplierTicketMap.get(activeTicket.escalatedTicketId) || null
    : null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      const isDeleted = Boolean(t.deletedAtIso);
      const isArchived = Boolean(t.archived);
      if (statusFilter === 'apagados') {
        if (!isDeleted) return false;
      } else if (statusFilter === 'arquivados') {
        if (isDeleted || !isArchived) return false;
      } else if (statusFilter === 'activos') {
        if (isDeleted || isArchived) return false;
      } else if (statusFilter !== 'todos') {
        if (isDeleted || isArchived || t.status !== statusFilter) return false;
      }
      if (priorityFilter !== 'todos' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.employeeName.toLowerCase().includes(q) ||
        t.employeeMec.toLowerCase().includes(q) ||
        t.escalatedTicketNumber.toLowerCase().includes(q) ||
        (t.deletionReason || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter, priorityFilter]);

  const displayedTickets = useMemo(() => {
    if (showAllTickets || search.trim()) return filtered;
    return filtered.slice(0, 10);
  }, [filtered, showAllTickets, search]);

  const stats = useMemo(() => {
    let open = 0;
    let escalated = 0;
    let supplierReplied = 0;
    let resolved = 0;
    let archived = 0;
    let deleted = 0;
    for (const t of tickets) {
      if (t.deletedAtIso) {
        deleted++;
        continue;
      }
      if (t.archived) {
        archived++;
        continue;
      }
      if (t.status === 'aberto' || t.status === 'em_analise' || t.status === 'aguarda_trabalhador') {
        open++;
      } else if (t.status === 'escalado_fornecedor') {
        escalated++;
        const st = t.escalatedTicketId ? supplierTicketMap.get(t.escalatedTicketId) : null;
        if (st && (st.status === 'resolvido' || st.status === 'aguarda_cliente')) {
          supplierReplied++;
        }
      } else {
        resolved++;
      }
    }
    return { open, escalated, supplierReplied, resolved, archived, deleted };
  }, [tickets, supplierTicketMap]);

  const handleToggleArchive = async (t: WorkerSupportTicket) => {
    const nextArchived = !Boolean(t.archived);
    setBusy(true);
    try {
      await archiveWorkerSupportTicket(t, nextArchived);
      onNotifyToast?.({
        title: nextArchived ? 'Ticket arquivado' : 'Ticket restaurado',
        body: nextArchived
          ? `O ticket ${t.ticketNumber} foi movido para o Arquivo.`
          : `O ticket ${t.ticketNumber} voltou aos tickets activos.`,
        tone: 'info',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao actualizar arquivo do ticket.');
    } finally {
      setBusy(false);
    }
  };

  const openDetail = (t: WorkerSupportTicket) => {
    setActiveId(t.id);
    setReplyText('');
    setReplyStatus(t.status === 'aberto' ? 'em_analise' : 'aguarda_trabalhador');
    setEscalateNote('');
    setShowEscalateBox(false);
    setErrMsg('');
  };

  const handleHrReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    setBusy(true);
    setErrMsg('');
    try {
      await replyWorkerSupportTicketAsHr({
        ticket: activeTicket,
        body: replyText,
        nextStatus: replyStatus,
        hrName: currentUserName,
        hrEmail: currentUserEmail,
      });
      setReplyText('');
      onNotifyToast?.({
        title: `Resposta enviada (${activeTicket.ticketNumber})`,
        body: `${activeTicket.employeeName} receberá a actualização no Portal do Trabalhador.`,
        tone: 'success',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao enviar resposta.');
    } finally {
      setBusy(false);
    }
  };

  const handleMetaChange = async (
    next: Partial<{
      status: WorkerSupportTicketStatus;
      priority: WorkerSupportTicketPriority;
      category: WorkerSupportTicketCategory;
    }>
  ) => {
    if (!activeTicket) return;
    setBusy(true);
    setErrMsg('');
    try {
      await updateWorkerSupportTicketMetaAsHr({
        ticket: activeTicket,
        status: next.status,
        priority: next.priority,
        category: next.category,
        hrName: currentUserName,
        hrEmail: currentUserEmail,
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao actualizar ticket.');
    } finally {
      setBusy(false);
    }
  };

  const handleEscalateToSupplier = async () => {
    if (!activeTicket) return;
    setBusy(true);
    setErrMsg('');
    try {
      const res = await escalateWorkerTicketToSupplier({
        workerTicket: activeTicket,
        workspaceOwnerId,
        hrName: currentUserName,
        hrEmail: currentUserEmail,
        companyName,
        planName,
        hrNote: escalateNote,
      });
      setShowEscalateBox(false);
      setEscalateNote('');
      onNotifyToast?.({
        title: `Escalado ao Fornecedor (${res.supplierTicketNumber})`,
        body: 'O ticket foi enviado à equipa técnica do fornecedor e ligado ao ticket do trabalhador.',
        tone: 'success',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Não foi possível escalar para o fornecedor.');
    } finally {
      setBusy(false);
    }
  };

  const handleRelayLatestSupplierMessage = async (markResolved: boolean) => {
    if (!activeTicket || !activeLinkedSupplier) return;
    const adminMsgs = (activeLinkedSupplier.messages || []).filter((m) => m.senderType === 'admin');
    const latestAdmin = adminMsgs.length > 0 ? adminMsgs[adminMsgs.length - 1] : null;
    if (!latestAdmin) return;
    setBusy(true);
    setErrMsg('');
    try {
      await replyWorkerSupportTicketAsHr({
        ticket: activeTicket,
        body: `Retorno do Suporte Técnico Especializado (${activeLinkedSupplier.ticketNumber}):\n\n${latestAdmin.body}`,
        nextStatus: markResolved ? 'resolvido' : 'aguarda_trabalhador',
        hrName: currentUserName,
        hrEmail: currentUserEmail,
        senderType: 'supplier_sync',
      });
      onNotifyToast?.({
        title: 'Solução retransmitida ao trabalhador',
        body: `A resposta do fornecedor foi publicada no ticket ${activeTicket.ticketNumber}.`,
        tone: 'success',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao retransmitir resposta.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (t: WorkerSupportTicket, reason?: string) => {
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 5) return;
    setBusy(true);
    setErrMsg('');
    try {
      await deleteWorkerSupportTicket({
        ticket: t,
        deletionReason: cleanReason,
        deletedByName: currentUserName,
        deletedByEmail: currentUserEmail,
      });
      setConfirmDeleteTarget(null);
      if (activeId === t.id) setActiveId(null);
      onNotifyToast?.({
        title: 'Ticket apagado com registo',
        body: `O registo ${t.ticketNumber} ficou marcado como apagado com justificação visível para RH e trabalhador.`,
        tone: 'info',
      });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao eliminar ticket.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
            Atendimento Nível 1 (RH)
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.open}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Tickets em curso com o RH</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
            Escalados ao Fornecedor
          </p>
          <p className="text-2xl font-bold text-indigo-900 mt-1">{stats.escalated}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Interligados ao Backoffice Nível 2</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-700">
            Retorno do Fornecedor
          </p>
          <p className="text-2xl font-bold text-violet-900 mt-1">{stats.supplierReplied}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Prontos a retransmitir ao trabalhador</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Resolvidos / Fechados
          </p>
          <p className="text-2xl font-bold text-emerald-800 mt-1">{stats.resolved}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Incidentes encerrados</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar por número TRB/SUP, assunto, trabalhador ou MEC..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'activos' | 'arquivados' | 'todos' | 'apagados' | WorkerSupportTicketStatus);
            setShowAllTickets(false);
          }}
          className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="activos">Activos</option>
          <option value="arquivados">Arquivo ({stats.archived})</option>
          <option value="todos">Todos os Estados</option>
          {(Object.keys(WORKER_SUPPORT_STATUS_LABELS) as WorkerSupportTicketStatus[]).map((s) => (
            <option key={s} value={s}>
              {WORKER_SUPPORT_STATUS_LABELS[s]}
            </option>
          ))}
          <option value="apagados">Apagados pelo Superior ({stats.deleted})</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'todos' | WorkerSupportTicketPriority)}
          className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="todos">Todas as Prioridades</option>
          {(Object.keys(WORKER_SUPPORT_PRIORITY_LABELS) as WorkerSupportTicketPriority[]).map((p) => (
            <option key={p} value={p}>
              {WORKER_SUPPORT_PRIORITY_LABELS[p]}
            </option>
          ))}
        </select>
      </div>

      {/* Tickets Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Headphones className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-slate-700">Sem tickets de suporte técnico</p>
            <p className="text-xs text-slate-500 mt-1">
              Quando os trabalhadores reportarem problemas técnicos no Portal (/worker), os tickets aparecem aqui em tempo real.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Ticket</th>
                  <th className="px-4 py-3">Trabalhador</th>
                  <th className="px-4 py-3">Assunto & Categoria</th>
                  <th className="px-4 py-3">Prioridade</th>
                  <th className="px-4 py-3">Estado / Escalamento</th>
                  <th className="px-4 py-3 text-right">Acções</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {displayedTickets.map((t) => {
                  const isDeleted = Boolean(t.deletedAtIso);
                  const linkedSup = t.escalatedTicketId
                    ? supplierTicketMap.get(t.escalatedTicketId)
                    : null;
                  const supMeta = linkedSup ? SUPPORT_TICKET_STATUS_META[linkedSup.status] : null;
                  return (
                    <tr
                      key={t.id}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        isDeleted ? 'bg-rose-50/35' : ''
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-bold text-slate-900">{t.ticketNumber}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateTimePt(t.deletedAtIso || t.lastMessageAtIso)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{t.employeeName}</p>
                        <p className="text-[11px] text-slate-500">
                          {t.employeeMec ? `MEC ${t.employeeMec}` : '—'}
                          {t.department ? ` · ${t.department}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <p
                          className={`font-semibold truncate ${
                            isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                          }`}
                        >
                          {t.subject}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {WORKER_SUPPORT_CATEGORY_LABELS[t.category]} · {(t.messages || []).length} msg
                        </p>
                        {isDeleted && t.deletionReason && (
                          <p className="text-[11px] text-rose-800 truncate mt-0.5">
                            <strong>Justificação:</strong> {t.deletionReason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-md border ${PRIORITY_BADGE_CLASS[t.priority]}`}
                        >
                          {WORKER_SUPPORT_PRIORITY_LABELS[t.priority]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          {isDeleted ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-rose-50 text-rose-800 border-rose-200">
                              <Trash2 className="w-3 h-3" />
                              Apagado
                            </span>
                          ) : (
                            <span
                              className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-md border ${STATUS_BADGE_CLASS[t.status]}`}
                            >
                              {WORKER_SUPPORT_STATUS_LABELS[t.status]}
                            </span>
                          )}
                          {t.escalatedTicketNumber && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700">
                              <ArrowUpRight className="w-3 h-3" />
                              {t.escalatedTicketNumber}
                              {supMeta ? ` (${supMeta.label})` : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetail(t)}
                            className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {isDeleted ? 'Ver Registo' : 'Gerir'}
                          </button>
                          {!isDeleted && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleArchive(t)}
                                title={t.archived ? 'Restaurar do Arquivo' : 'Arquivar ticket'}
                                className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                              >
                                {t.archived ? (
                                  <ArchiveRestore className="w-3.5 h-3.5" />
                                ) : (
                                  <Archive className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteTarget(t)}
                                title="Eliminar ticket com justificação"
                                className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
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
                  <strong>
                    {showAllTickets ? filtered.length : Math.min(10, filtered.length)}
                  </strong>{' '}
                  de <strong>{filtered.length}</strong> ticket(s) (10 mais recentes por padrão)
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllTickets((prev) => !prev)}
                  className="px-3 py-1 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  {showAllTickets ? 'Mostrar apenas 10 mais recentes' : `Ver todos (${filtered.length})`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* HR DETAIL & ESCALATION MODAL */}
      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveId(null)}
        title={
          activeTicket
            ? `Ticket ${activeTicket.ticketNumber} · ${activeTicket.employeeName}`
            : 'Detalhes do Ticket'
        }
        size="xl"
      >
        {activeTicket && (
          <div className="space-y-4">
            {errMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {errMsg}
              </div>
            )}

            <DeletionAuditCallout
              deletedAtIso={activeTicket.deletedAtIso}
              deletedByName={activeTicket.deletedByName}
              deletedByRole={activeTicket.deletedByRole}
              deletionReason={activeTicket.deletionReason}
              itemLabel="Ticket"
            />

            {/* Meta Bar */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{activeTicket.subject}</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {WORKER_SUPPORT_CATEGORY_LABELS[activeTicket.category]} · Aberto em{' '}
                    {formatDateTimePt(activeTicket.createdAtIso)}
                    {activeTicket.deviceContext ? ` · ${activeTicket.deviceContext}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeTicket.category}
                    disabled={busy || Boolean(activeTicket.deletedAtIso)}
                    onChange={(e) =>
                      void handleMetaChange({ category: e.target.value as WorkerSupportTicketCategory })
                    }
                    className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg disabled:opacity-60"
                  >
                    {(Object.keys(WORKER_SUPPORT_CATEGORY_LABELS) as WorkerSupportTicketCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {WORKER_SUPPORT_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={activeTicket.status}
                    disabled={busy || Boolean(activeTicket.deletedAtIso)}
                    onChange={(e) =>
                      void handleMetaChange({ status: e.target.value as WorkerSupportTicketStatus })
                    }
                    className="h-8 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg disabled:opacity-60"
                  >
                    {(Object.keys(WORKER_SUPPORT_STATUS_LABELS) as WorkerSupportTicketStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {WORKER_SUPPORT_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={activeTicket.priority}
                    disabled={busy || Boolean(activeTicket.deletedAtIso)}
                    onChange={(e) =>
                      void handleMetaChange({ priority: e.target.value as WorkerSupportTicketPriority })
                    }
                    className="h-8 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg disabled:opacity-60"
                  >
                    {(Object.keys(WORKER_SUPPORT_PRIORITY_LABELS) as WorkerSupportTicketPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {WORKER_SUPPORT_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Escalation Bridge Card (Interligação Nível 1 RH ↔ Nível 2 Fornecedor) */}
              {activeTicket.escalatedTicketId ? (
                <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-indigo-950">
                      <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>
                        Escalado ao Fornecedor:{' '}
                        <strong className="font-mono">{activeTicket.escalatedTicketNumber}</strong>
                        {activeLinkedSupplier && (
                          <>
                            {' '}
                            · Estado no Fornecedor:{' '}
                            <strong>{SUPPORT_TICKET_STATUS_META[activeLinkedSupplier.status].label}</strong>
                          </>
                        )}
                      </span>
                    </div>
                    {onOpenSupplierTicket && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetSupId = activeTicket.escalatedTicketId;
                          setActiveId(null);
                          onOpenSupplierTicket(targetSupId);
                        }}
                        className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-indigo-800 bg-white border border-indigo-300 hover:bg-indigo-100 rounded-lg"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Abrir Conversa com Fornecedor
                      </button>
                    )}
                  </div>

                  {activeLinkedSupplier &&
                    (() => {
                      const adminMsgs = (activeLinkedSupplier.messages || []).filter(
                        (m) => m.senderType === 'admin'
                      );
                      const latestAdmin =
                        adminMsgs.length > 0 ? adminMsgs[adminMsgs.length - 1] : null;
                      if (!latestAdmin) return null;
                      const alreadyRelayed = (activeTicket.messages || []).some(
                        (m) =>
                          m.senderType === 'supplier_sync' &&
                          m.body.includes(latestAdmin.body.trim())
                      );
                      return (
                        <div className="bg-white rounded-lg border border-indigo-200/80 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold text-indigo-900">
                              Última resposta do Suporte Técnico do Fornecedor:
                            </p>
                            {alreadyRelayed && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Já retransmitida
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-700 whitespace-pre-wrap line-clamp-4">
                            {latestAdmin.body}
                          </p>
                          {!alreadyRelayed && !activeTicket.deletedAtIso && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRelayLatestSupplierMessage(true)}
                                className="inline-flex items-center gap-1.5 h-7 px-3 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Retransmitir e Marcar Resolvido
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRelayLatestSupplierMessage(false)}
                                className="inline-flex items-center gap-1.5 h-7 px-3 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg disabled:opacity-50"
                              >
                                <Send className="w-3 h-3" />
                                Retransmitir ao Trabalhador
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </div>
              ) : activeTicket.deletedAtIso ? null : (
                <div className="pt-1">
                  {!showEscalateBox ? (
                    <button
                      type="button"
                      onClick={() => setShowEscalateBox(true)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      Escalar ao Suporte do Fornecedor (Nível 2)
                    </button>
                  ) : (
                    <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-3 space-y-2.5">
                      <p className="text-xs font-semibold text-indigo-950">
                        Escalar incidente de {activeTicket.employeeName} para o Fornecedor
                      </p>
                      <textarea
                        value={escalateNote}
                        onChange={(e) => setEscalateNote(e.target.value)}
                        rows={2}
                        maxLength={800}
                        placeholder="Nota técnica opcional do RH para o fornecedor (ex.: testes já realizados)..."
                        className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg resize-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowEscalateBox(false)}
                          className="h-8 px-3 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleEscalateToSupplier()}
                          className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          Confirmar Escalamento
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Thread */}
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {(activeTicket.messages || []).map((m) => {
                const isWorker = m.senderType === 'worker';
                const isSync = m.senderType === 'supplier_sync';
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                      isWorker
                        ? 'bg-white border-slate-200 text-slate-800'
                        : isSync
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                          : 'bg-slate-900 border-slate-900 text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-bold text-[11px]">{m.senderName}</span>
                      <span className="text-[10px] opacity-75">{formatDateTimePt(m.sentAtIso)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                  </div>
                );
              })}
            </div>

            {/* HR Reply Form */}
            {!activeTicket.deletedAtIso && (
              <form onSubmit={handleHrReply} className="space-y-2.5 border-t border-slate-200 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Responder ao Trabalhador
                  </label>
                  <select
                    value={replyStatus}
                    onChange={(e) => setReplyStatus(e.target.value as WorkerSupportTicketStatus)}
                    className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="em_analise">Manter Em Análise (RH)</option>
                    <option value="aguarda_trabalhador">Aguarda Trabalhador</option>
                    <option value="resolvido">Marcar como Resolvido</option>
                    <option value="fechado">Encerrar Ticket</option>
                  </select>
                </div>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={3}
                  maxLength={2500}
                  placeholder="Escreva a orientação técnica ou confirmação para o trabalhador..."
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 resize-y"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl"
                  >
                    Fechar
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    Enviar Resposta
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>

      <ConfirmActionModal
        open={Boolean(confirmDeleteTarget)}
        onClose={() => !busy && setConfirmDeleteTarget(null)}
        onConfirm={(reason) => {
          if (confirmDeleteTarget) void handleDelete(confirmDeleteTarget, reason);
        }}
        title="Apagar Ticket de Suporte Técnico"
        message={`Confirma que pretende apagar o ticket ${confirmDeleteTarget?.ticketNumber || ''} (${confirmDeleteTarget?.employeeName || ''})?`}
        detail="O registo e a sua justificação ficarão visíveis no histórico dos Recursos Humanos e no Portal do Trabalhador."
        confirmLabel="Confirmar Eliminação"
        busy={busy}
        requireReason
        reasonLabel="Justificação da Eliminação *"
      />
    </div>
  );
};
