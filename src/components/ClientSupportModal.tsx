import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import {
  SUPPORT_TICKET_ORIGIN_LABELS,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketOrigin,
  type SupportTicketPriority,
} from '../types';
import {
  SUPPORT_TICKET_CATEGORY_LABELS,
  SUPPORT_TICKET_PRIORITY_META,
  SUPPORT_TICKET_STATUS_META,
} from '../utils/adminBackofficeService';
import {
  createClientSupportTicket,
  getDeduplicatedSupplierMessages,
  hasUnreadSupplierReply,
  markClientSupportTicketRead,
  replyClientSupportTicket,
  setClientSupportTicketClosed,
} from '../utils/workerSupportService';

interface ClientSupportModalProps {
  open: boolean;
  onClose: () => void;
  currentUserUid: string;
  workspaceOwnerId?: string;
  currentUserEmail: string;
  currentUserName: string;
  companyName: string;
  planName: string;
  externalTickets?: SupportTicket[];
  initialTicketId?: string | null;
  onConsumeInitialTicket?: () => void;
  defaultOrigin?: SupportTicketOrigin;
  defaultCategory?: SupportTicketCategory;
  onNotifyToast: (toast: {
    severity: 'info' | 'warning' | 'danger' | 'success';
    title: string;
    body: string;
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

export const ClientSupportModal: React.FC<ClientSupportModalProps> = ({
  open,
  onClose,
  currentUserUid,
  workspaceOwnerId,
  currentUserEmail,
  currentUserName,
  companyName,
  planName,
  externalTickets,
  initialTicketId,
  onConsumeInitialTicket,
  defaultOrigin = 'client_hr',
  defaultCategory = 'tecnico',
  onNotifyToast,
}) => {
  const effectiveOwnerId = workspaceOwnerId || currentUserUid;
  const emailLower = (currentUserEmail || '').trim().toLowerCase();
  const [localTickets, setLocalTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'list' | 'new' | 'detail'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'abertos' | 'concluidos'>('todos');

  // New ticket form
  const [category, setCategory] = useState<SupportTicketCategory>(defaultCategory);
  const [priority, setPriority] = useState<SupportTicketPriority>('media');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reply / status composer
  const [replyBody, setReplyBody] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const tickets = externalTickets ?? localTickets;

  useEffect(() => {
    if (open) {
      setCategory(defaultCategory);
      if (!initialTicketId) {
        setView('list');
      }
    }
  }, [open, defaultCategory, initialTicketId]);

  useEffect(() => {
    if (open && initialTicketId) {
      setSelectedId(initialTicketId);
      setView('detail');
      onConsumeInitialTicket?.();
    }
  }, [open, initialTicketId, onConsumeInitialTicket]);

  // Subscribe by BOTH ownerId AND clientEmail so proactive tickets opened before first login also appear
  useEffect(() => {
    if (externalTickets !== undefined) {
      setLoading(false);
      return;
    }
    if (!open || !effectiveOwnerId) return;
    setLoading(true);
    let byOwner: SupportTicket[] = [];
    let byEmail: SupportTicket[] = [];

    const mergeAndSet = () => {
      const map = new Map<string, SupportTicket>();
      for (const t of byOwner) map.set(t.id, t);
      for (const t of byEmail) map.set(t.id, t);
      const list = Array.from(map.values()).sort((a, b) =>
        (b.lastMessageAtIso || '').localeCompare(a.lastMessageAtIso || '')
      );
      setLocalTickets(list);
      setLoading(false);
    };

    const unsubOwner = onSnapshot(
      query(collection(db, 'supportTickets'), where('ownerId', '==', effectiveOwnerId), limit(50)),
      (snap) => {
        byOwner = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }));
        mergeAndSet();
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'supportTickets');
        setLoading(false);
      }
    );

    const unsubEmail = emailLower
      ? onSnapshot(
          query(collection(db, 'supportTickets'), where('clientEmail', '==', emailLower), limit(50)),
          (snap) => {
            byEmail = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SupportTicket, 'id'>),
            }));
            mergeAndSet();
          },
          (err) => {
            reportFirestoreError(err, OperationType.LIST, 'supportTickets');
          }
        )
      : () => {};

    return () => {
      unsubOwner();
      unsubEmail();
    };
  }, [open, effectiveOwnerId, emailLower, externalTickets]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedId) ?? null,
    [tickets, selectedId]
  );

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === 'abertos' && (t.status === 'resolvido' || t.status === 'fechado')) {
        return false;
      }
      if (statusFilter === 'concluidos' && t.status !== 'resolvido' && t.status !== 'fechado') {
        return false;
      }
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter]);

  // Mark supplier replies as read when viewing a ticket
  useEffect(() => {
    if (!open || view !== 'detail' || !selectedTicket) return;
    if (!hasUnreadSupplierReply(selectedTicket)) return;
    void markClientSupportTicketRead(selectedTicket).catch((err) => {
      reportFirestoreError(err, OperationType.UPDATE, `supportTickets/${selectedTicket.id}`);
    });
  }, [open, view, selectedTicket?.id, selectedTicket?.lastMessageAtIso]);

  if (!open) return null;

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    if (!emailLower) return;

    setSubmitting(true);
    try {
      const created = await createClientSupportTicket({
        ownerId: effectiveOwnerId,
        clientEmail: emailLower,
        clientName: currentUserName,
        companyName,
        planName,
        category,
        priority,
        subject,
        description,
        originEnvironment: defaultOrigin,
      });

      setSubject('');
      setDescription('');
      setCategory(defaultCategory);
      setPriority('media');
      setSelectedId(created.id);
      setView('detail');
      onNotifyToast({
        severity: 'success',
        title: `Pedido ${created.ticketNumber} enviado`,
        body: 'A equipa do fornecedor recebeu o seu pedido de suporte e responderá por esta via.',
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.CREATE, 'supportTickets');
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao abrir pedido de suporte',
        body: err instanceof Error ? err.message : 'Verifique a ligação e tente novamente.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendClientReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;

    setBusyAction(true);
    try {
      await replyClientSupportTicket({
        ticket: selectedTicket,
        senderName: currentUserName,
        senderEmail: emailLower,
        body: replyBody,
      });
      setReplyBody('');
    } catch (err) {
      reportFirestoreError(err, OperationType.UPDATE, `supportTickets/${selectedTicket.id}`);
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao enviar mensagem',
        body: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleClosed = async (ticket: SupportTicket, closed: boolean) => {
    setBusyAction(true);
    try {
      await setClientSupportTicketClosed({
        ticket,
        closed,
        senderName: currentUserName,
        senderEmail: emailLower,
      });
      onNotifyToast({
        severity: closed ? 'success' : 'info',
        title: closed
          ? `Ticket ${ticket.ticketNumber} encerrado`
          : `Ticket ${ticket.ticketNumber} reaberto`,
        body: closed
          ? 'Obrigado! Pode reabrir a qualquer momento se precisar de acompanhamento.'
          : 'O ticket foi reaberto e enviado à equipa do fornecedor.',
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticket.id}`);
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao actualizar ticket',
        body: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const visibleMessages = selectedTicket ? getDeduplicatedSupplierMessages(selectedTicket) : [];
  const isProactiveInitial = selectedTicket?.originEnvironment === 'admin_proactive';

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-slate-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                Suporte ao Fornecedor
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                Canal directo com a equipa técnica e comercial · {companyName || currentUserEmail}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
            {view !== 'new' && (
              <button
                type="button"
                onClick={() => setView('new')}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Pedido
              </button>
            )}
            {view !== 'list' && (
              <button
                type="button"
                onClick={() => setView('list')}
                className="h-8 px-2.5 sm:px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                Os Meus Tickets ({tickets.length})
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"
              aria-label="Fechar suporte"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {view === 'new' ? (
          <form onSubmit={handleCreateTicket} className="p-5 space-y-4 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Categoria do Pedido
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-900"
                >
                  {(Object.keys(SUPPORT_TICKET_CATEGORY_LABELS) as SupportTicketCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {SUPPORT_TICKET_CATEGORY_LABELS[cat]}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Prioridade
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-900"
                >
                  {(Object.keys(SUPPORT_TICKET_PRIORITY_META) as SupportTicketPriority[]).map(
                    (p) => (
                      <option key={p} value={p}>
                        {SUPPORT_TICKET_PRIORITY_META[p].label}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Assunto</label>
              <input
                type="text"
                required
                maxLength={180}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex.: Dúvida sobre renovação do plano ou emissão de factura"
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Descrição Detalhada
                </label>
                <span className="text-[10px] text-slate-400 font-mono">
                  {description.length}/3000
                </span>
              </div>
              <textarea
                rows={5}
                required
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descreva o pedido, dúvida ou ocorrência com o máximo de detalhe..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setView('list')}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || !subject.trim() || !description.trim()}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Submeter Pedido
              </button>
            </div>
          </form>
        ) : view === 'detail' && selectedTicket ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-blue-900">
                    {selectedTicket.ticketNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                      SUPPORT_TICKET_STATUS_META[selectedTicket.status].badgeClass
                    }`}
                  >
                    {SUPPORT_TICKET_STATUS_META[selectedTicket.status].label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                      SUPPORT_TICKET_PRIORITY_META[selectedTicket.priority].badgeClass
                    }`}
                  >
                    {SUPPORT_TICKET_PRIORITY_META[selectedTicket.priority].label}
                  </span>
                  {selectedTicket.originEnvironment &&
                    selectedTicket.originEnvironment !== 'client_hr' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold bg-indigo-50 text-indigo-800 border-indigo-200">
                        <ArrowUpRight className="w-3 h-3" />
                        {SUPPORT_TICKET_ORIGIN_LABELS[selectedTicket.originEnvironment]}
                      </span>
                    )}
                </div>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{selectedTicket.subject}</p>
                {selectedTicket.linkedWorkerTicketNumber && (
                  <p className="text-[11px] text-indigo-700 mt-0.5 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Ligado ao ticket do trabalhador{' '}
                    <span className="font-mono font-bold">
                      {selectedTicket.linkedWorkerTicketNumber}
                    </span>
                    {selectedTicket.linkedWorkerName ? ` (${selectedTicket.linkedWorkerName})` : ''}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(selectedTicket.status === 'resolvido' || selectedTicket.status === 'fechado') && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleToggleClosed(selectedTicket, false)}
                    className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reabrir
                  </button>
                )}
                {selectedTicket.status !== 'fechado' && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleToggleClosed(selectedTicket, true)}
                    className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Marcar como Fechado
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/40">
              <div
                className={`border rounded-xl p-4 space-y-1 ${
                  isProactiveInitial
                    ? 'bg-blue-50/70 border-blue-200 mr-6'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`font-bold ${isProactiveInitial ? 'text-blue-900' : 'text-slate-900'}`}
                  >
                    {isProactiveInitial
                      ? `${selectedTicket.assignedAdminName || 'Equipa Lexylabora'} · Abertura proactiva`
                      : `${selectedTicket.clientName} · Pedido inicial`}
                  </span>
                  <span className="text-slate-400">
                    {SUPPORT_TICKET_CATEGORY_LABELS[selectedTicket.category]}
                  </span>
                </div>
                <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {selectedTicket.description}
                </p>
              </div>

              {visibleMessages.map((msg) => {
                const isAdmin = msg.senderType === 'admin';
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3.5 border text-xs space-y-1 ${
                      isAdmin
                        ? 'bg-blue-50/70 border-blue-200 mr-6'
                        : 'bg-white border-slate-200 ml-6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`font-bold ${isAdmin ? 'text-blue-900' : 'text-slate-900'}`}>
                        {msg.senderName}{' '}
                        <span className="font-normal text-slate-500">
                          {isAdmin ? '(Equipa de Suporte)' : '(Empresa)'}
                        </span>
                      </span>
                      <span className="font-mono text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDateTimePt(msg.sentAtIso)}
                      </span>
                    </div>
                    <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                  </div>
                );
              })}

              {selectedTicket.resolvedAtIso && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg py-1.5 px-3">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Concluído em {formatDateTimePt(selectedTicket.resolvedAtIso)}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSendClientReply}
              className="p-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row gap-2"
            >
              {(selectedTicket.messages?.length ?? 0) >= 40 ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 w-full">
                  Este ticket atingiu o limite de 40 mensagens. Abra um novo pedido de suporte.
                </p>
              ) : (
                <>
                  <textarea
                    rows={2}
                    maxLength={2500}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Escreva uma resposta ou adicione mais detalhes..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction || !replyBody.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 self-end sm:self-stretch"
                  >
                    {busyAction ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Enviar
                  </button>
                </>
              )}
            </form>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {tickets.length > 0 && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Pesquisar ticket por número ou assunto..."
                    className="w-full h-8 pl-8 pr-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                  />
                </div>
                <div className="inline-flex items-center gap-1">
                  {(
                    [
                      { id: 'todos', label: 'Todos' },
                      { id: 'abertos', label: 'Em Curso' },
                      { id: 'concluidos', label: 'Concluídos' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`h-8 px-2.5 text-[11px] font-semibold rounded-lg transition-colors ${
                        statusFilter === f.id
                          ? 'bg-blue-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                A carregar os seus pedidos de suporte...
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="py-12 text-center max-w-sm mx-auto space-y-3">
                <LifeBuoy className="w-10 h-10 text-slate-300 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {tickets.length === 0
                      ? 'Ainda não tem pedidos de suporte'
                      : 'Sem tickets para este filtro'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {tickets.length === 0
                      ? 'Precisa de ajuda com licenças, facturação, integrações ou configuração? Abra um ticket e acompanhe a resposta da nossa equipa em tempo real.'
                      : 'Ajuste a pesquisa ou mude o filtro de estado.'}
                  </p>
                </div>
                {tickets.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setView('new')}
                    className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-4 h-4" />
                    Abrir Primeiro Pedido
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTickets.map((t) => {
                  const st =
                    SUPPORT_TICKET_STATUS_META[t.status] || SUPPORT_TICKET_STATUS_META.aberto;
                  const prio =
                    SUPPORT_TICKET_PRIORITY_META[t.priority] || SUPPORT_TICKET_PRIORITY_META.media;
                  const msgCount = getDeduplicatedSupplierMessages(t).length + 1;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(t.id);
                        setView('detail');
                      }}
                      className="w-full text-left p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-blue-900">
                            {t.ticketNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${prio.badgeClass}`}
                          >
                            {prio.label}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {SUPPORT_TICKET_CATEGORY_LABELS[t.category]}
                          </span>
                          {t.originEnvironment === 'worker_escalated' && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                              <ArrowUpRight className="w-2.5 h-2.5" />
                              Escalado /worker
                            </span>
                          )}
                          {t.originEnvironment === 'admin_proactive' && (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                              Fornecedor
                            </span>
                          )}
                          {hasUnreadSupplierReply(t) && (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                              Nova resposta
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900 truncate">{t.subject}</p>
                        <p className="text-xs text-slate-500 line-clamp-1">{t.description}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <MessageSquare className="w-3.5 h-3.5" />
                          {msgCount}
                        </span>
                        <span className="font-mono">{formatDateTimePt(t.lastMessageAtIso)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
