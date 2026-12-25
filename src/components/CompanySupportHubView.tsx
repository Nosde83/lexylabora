import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Headphones,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { OperationType, reportFirestoreError } from '../firebase';
import {
  SUPPORT_TICKET_ORIGIN_LABELS,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
  type WorkerSupportTicket,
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
import { Modal } from './Modal';
import { FloatingActionButton } from './FloatingActionButton';
import { WorkerSupportHrTab } from './WorkerSupportSection';

interface CompanySupportHubViewProps {
  workspaceOwnerId: string;
  currentUserEmail: string;
  currentUserName: string;
  companyName: string;
  planName: string;
  supplierTickets: SupportTicket[];
  workerTickets: WorkerSupportTicket[];
  initialTab?: 'supplier' | 'workers' | null;
  initialSupplierTicketId?: string | null;
  onConsumeInitialParams?: () => void;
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

export const CompanySupportHubView: React.FC<CompanySupportHubViewProps> = ({
  workspaceOwnerId,
  currentUserEmail,
  currentUserName,
  companyName,
  planName,
  supplierTickets,
  workerTickets,
  initialTab,
  initialSupplierTicketId,
  onConsumeInitialParams,
  onNotifyToast,
}) => {
  const [activeTab, setActiveTab] = useState<'supplier' | 'workers'>('supplier');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [newTicketModalOpen, setNewTicketModalOpen] = useState(false);

  // Filters for Supplier tickets
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'activos' | SupportTicketStatus>('todos');
  const [priorityFilter, setPriorityFilter] = useState<'todos' | SupportTicketPriority>('todos');
  const [categoryFilter, setCategoryFilter] = useState<'todos' | SupportTicketCategory>('todos');

  // New ticket composer
  const [category, setCategory] = useState<SupportTicketCategory>('tecnico');
  const [priority, setPriority] = useState<SupportTicketPriority>('media');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reply & status update state
  const [replyBody, setReplyBody] = useState('');
  const [busyTicket, setBusyTicket] = useState(false);

  useEffect(() => {
    if (initialSupplierTicketId) {
      setActiveTab('supplier');
      setSelectedSupplierId(initialSupplierTicketId);
      onConsumeInitialParams?.();
    } else if (initialTab) {
      setActiveTab(initialTab);
      onConsumeInitialParams?.();
    }
  }, [initialTab, initialSupplierTicketId, onConsumeInitialParams]);

  const selectedSupplierTicket = useMemo(
    () => supplierTickets.find((t) => t.id === selectedSupplierId) ?? null,
    [supplierTickets, selectedSupplierId]
  );

  // Automatically mark supplier replies as read when viewing a ticket
  useEffect(() => {
    if (!selectedSupplierTicket) return;
    if (!hasUnreadSupplierReply(selectedSupplierTicket)) return;
    void markClientSupportTicketRead(selectedSupplierTicket).catch((err) => {
      reportFirestoreError(err, OperationType.UPDATE, `supportTickets/${selectedSupplierTicket.id}`);
    });
  }, [selectedSupplierTicket?.id, selectedSupplierTicket?.lastMessageAtIso]);

  const supplierStats = useMemo(() => {
    let open = 0;
    let unread = 0;
    let escalated = 0;
    let resolved = 0;
    for (const t of supplierTickets) {
      if (t.status === 'resolvido' || t.status === 'fechado') {
        resolved += 1;
      } else {
        open += 1;
      }
      if (hasUnreadSupplierReply(t)) unread += 1;
      if (t.originEnvironment === 'worker_escalated') escalated += 1;
    }
    return { open, unread, escalated, resolved };
  }, [supplierTickets]);

  const openWorkerSupportCount = useMemo(
    () =>
      workerTickets.filter((t) => t.status !== 'resolvido' && t.status !== 'fechado').length,
    [workerTickets]
  );

  const filteredSupplierTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return supplierTickets.filter((t) => {
      if (statusFilter === 'activos') {
        if (t.status === 'resolvido' || t.status === 'fechado') return false;
      } else if (statusFilter !== 'todos' && t.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'todos' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'todos' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.linkedWorkerName || '').toLowerCase().includes(q) ||
        (t.linkedWorkerTicketNumber || '').toLowerCase().includes(q)
      );
    });
  }, [supplierTickets, search, statusFilter, priorityFilter, categoryFilter]);

  const handleCreateSupplierTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    setSubmitting(true);
    try {
      const created = await createClientSupportTicket({
        ownerId: workspaceOwnerId,
        clientEmail: currentUserEmail,
        clientName: currentUserName,
        companyName,
        planName,
        category,
        priority,
        subject,
        description,
        originEnvironment: 'client_hr',
      });
      setSubject('');
      setDescription('');
      setCategory('tecnico');
      setPriority('media');
      setNewTicketModalOpen(false);
      setSelectedSupplierId(created.id);
      onNotifyToast({
        severity: 'success',
        title: `Ticket ${created.ticketNumber} criado`,
        body: 'O seu pedido foi encaminhado à equipa do fornecedor Lexylabora.',
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.CREATE, 'supportTickets');
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao criar ticket',
        body: err instanceof Error ? err.message : 'Verifique a ligação e tente novamente.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplierTicket || !replyBody.trim()) return;
    setBusyTicket(true);
    try {
      await replyClientSupportTicket({
        ticket: selectedSupplierTicket,
        senderName: currentUserName,
        senderEmail: currentUserEmail,
        body: replyBody,
      });
      setReplyBody('');
      onNotifyToast({
        severity: 'success',
        title: 'Mensagem enviada',
        body: `A resposta foi registada no ticket ${selectedSupplierTicket.ticketNumber}.`,
      });
    } catch (err) {
      reportFirestoreError(
        err,
        OperationType.UPDATE,
        `supportTickets/${selectedSupplierTicket.id}`
      );
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao enviar resposta',
        body: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setBusyTicket(false);
    }
  };

  const handleToggleClosed = async (ticket: SupportTicket, closed: boolean) => {
    setBusyTicket(true);
    try {
      await setClientSupportTicketClosed({
        ticket,
        closed,
        senderName: currentUserName,
        senderEmail: currentUserEmail,
      });
      onNotifyToast({
        severity: closed ? 'success' : 'info',
        title: closed
          ? `Ticket ${ticket.ticketNumber} encerrado`
          : `Ticket ${ticket.ticketNumber} reaberto`,
        body: closed
          ? 'Obrigado! Pode reabrir este pedido a qualquer momento se precisar.'
          : 'O ticket regressou à fila activa do fornecedor para acompanhamento.',
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticket.id}`);
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao actualizar ticket',
        body: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setBusyTicket(false);
    }
  };

  const visibleMessages = selectedSupplierTicket
    ? getDeduplicatedSupplierMessages(selectedSupplierTicket)
    : [];
  const isProactiveInitial = selectedSupplierTicket?.originEnvironment === 'admin_proactive';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-lg font-bold text-slate-900">
              Central de Apoio Técnico
            </h1>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Gerencie os seus pedidos directos ao fornecedor Lexylabora e atenda em Nível 1 os
              tickets técnicos abertos pelos trabalhadores no Portal (/worker).
            </p>
          </div>
        </div>
      </div>

      {activeTab === 'supplier' && (
        <FloatingActionButton
          label="Abrir Ticket ao Fornecedor"
          shortLabel="Novo Ticket"
          onClick={() => setNewTicketModalOpen(true)}
          environment="hr"
        />
      )}

      {/* Unified Channel Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 inline-flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('supplier')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
            activeTab === 'supplier'
              ? 'bg-blue-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Headphones className="w-4 h-4" />
          <span>Suporte ao Fornecedor (Lexylabora)</span>
          {supplierStats.unread > 0 && (
            <span
              className={`px-1.5 py-0.5 text-[10px] font-bold rounded-md ${
                activeTab === 'supplier'
                  ? 'bg-white/20 text-white'
                  : 'bg-blue-600 text-white'
              }`}
            >
              {supplierStats.unread} novo(s)
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('workers')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
            activeTab === 'workers'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Tickets dos Trabalhadores (Nível 1 · RH)</span>
          {openWorkerSupportCount > 0 && (
            <span
              className={`px-1.5 py-0.5 text-[10px] font-bold rounded-md ${
                activeTab === 'workers'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-amber-100 text-amber-900'
              }`}
            >
              {openWorkerSupportCount} aberto(s)
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: SUPPLIER TICKETS (EMPRESA ↔ FORNECEDOR) */}
      {activeTab === 'supplier' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-800">
                Em Curso
              </p>
              <p className="text-2xl font-bold text-slate-900 font-mono mt-1">
                {supplierStats.open}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Pedidos activos com o fornecedor</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                Novas Respostas
              </p>
              <p className="text-2xl font-bold text-amber-700 font-mono mt-1">
                {supplierStats.unread}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Actualizações por ler</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                Escalados do /worker
              </p>
              <p className="text-2xl font-bold text-indigo-900 font-mono mt-1">
                {supplierStats.escalated}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Interligados a trabalhadores</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Resolvidos / Fechados
              </p>
              <p className="text-2xl font-bold text-emerald-800 font-mono mt-1">
                {supplierStats.resolved}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Histórico concluído</p>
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
                placeholder="Pesquisar por número SUP, assunto, trabalhador ligado ou descrição..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'todos' | 'activos' | SupportTicketStatus)
              }
              className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="todos">Todos os Estados</option>
              <option value="activos">Apenas Em Curso</option>
              {(Object.keys(SUPPORT_TICKET_STATUS_META) as SupportTicketStatus[]).map((st) => (
                <option key={st} value={st}>
                  {SUPPORT_TICKET_STATUS_META[st].label}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'todos' | SupportTicketCategory)
              }
              className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="todos">Todas as Categorias</option>
              {(Object.keys(SUPPORT_TICKET_CATEGORY_LABELS) as SupportTicketCategory[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {SUPPORT_TICKET_CATEGORY_LABELS[cat]}
                  </option>
                )
              )}
            </select>
            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as 'todos' | SupportTicketPriority)
              }
              className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="todos">Todas as Prioridades</option>
              {(Object.keys(SUPPORT_TICKET_PRIORITY_META) as SupportTicketPriority[]).map((p) => (
                <option key={p} value={p}>
                  {SUPPORT_TICKET_PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </div>

          {/* Tickets Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {filteredSupplierTickets.length === 0 ? (
              <div className="p-12 text-center max-w-md mx-auto space-y-3">
                <LifeBuoy className="w-10 h-10 text-slate-300 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {supplierTickets.length === 0
                      ? 'Ainda não abriu nenhum ticket ao fornecedor'
                      : 'Nenhum ticket corresponde aos filtros actuais'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {supplierTickets.length === 0
                      ? 'Precisa de apoio técnico, facturação, alterações de plano ou ajuda operacional? Abra um ticket e acompanhe tudo em tempo real.'
                      : 'Experimente limpar os filtros ou pesquisar por outro termo.'}
                  </p>
                </div>
                {supplierTickets.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setNewTicketModalOpen(true)}
                    className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-4 h-4" />
                    Abrir Primeiro Ticket
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3">Ticket</th>
                      <th className="px-4 py-3">Assunto & Origem</th>
                      <th className="px-4 py-3">Categoria</th>
                      <th className="px-4 py-3">Prioridade</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Acção</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredSupplierTickets.map((t) => {
                      const st =
                        SUPPORT_TICKET_STATUS_META[t.status] || SUPPORT_TICKET_STATUS_META.aberto;
                      const prio =
                        SUPPORT_TICKET_PRIORITY_META[t.priority] ||
                        SUPPORT_TICKET_PRIORITY_META.media;
                      const unread = hasUnreadSupplierReply(t);
                      const msgCount = getDeduplicatedSupplierMessages(t).length + 1;
                      return (
                        <tr
                          key={t.id}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            unread ? 'bg-blue-50/30' : ''
                          }`}
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono font-bold text-blue-900">{t.ticketNumber}</p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateTimePt(t.lastMessageAtIso)}
                            </p>
                          </td>
                          <td className="px-4 py-3 max-w-md">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-semibold text-slate-900">{t.subject}</p>
                              {unread && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                                  Nova resposta
                                </span>
                              )}
                              {t.originEnvironment === 'worker_escalated' && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                                  <ArrowUpRight className="w-2.5 h-2.5" />
                                  Escalado /worker
                                </span>
                              )}
                              {t.originEnvironment === 'admin_proactive' && (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                  Abertura do Fornecedor
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                              {t.linkedWorkerTicketNumber
                                ? `Ligado a ${t.linkedWorkerTicketNumber} (${t.linkedWorkerName || 'Trabalhador'}) · `
                                : ''}
                              {msgCount} msg. · {t.description}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                              {SUPPORT_TICKET_CATEGORY_LABELS[t.category] || t.category}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${prio.badgeClass}`}
                            >
                              {prio.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${st.badgeClass}`}
                            >
                              {st.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedSupplierId(t.id)}
                              className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              Abrir
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: WORKER TICKETS (TRABALHADORES ↔ RH NÍVEL 1) */}
      {activeTab === 'workers' && (
        <WorkerSupportHrTab
          workspaceOwnerId={workspaceOwnerId}
          companyName={companyName}
          planName={planName}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          tickets={workerTickets}
          linkedSupplierTickets={supplierTickets}
          onOpenSupplierTicket={(supplierTicketId) => {
            setActiveTab('supplier');
            setSelectedSupplierId(supplierTicketId);
          }}
          onNotifyToast={(t) =>
            onNotifyToast({
              severity:
                t.tone === 'critical'
                  ? 'danger'
                  : t.tone === 'warning'
                    ? 'warning'
                    : t.tone === 'success'
                      ? 'success'
                      : 'info',
              title: t.title,
              body: t.body,
            })
          }
        />
      )}

      {/* MODAL: NEW SUPPLIER TICKET */}
      <Modal
        open={newTicketModalOpen}
        onClose={() => setNewTicketModalOpen(false)}
        title="Novo Ticket ao Fornecedor Lexylabora"
        size="lg"
      >
        <form onSubmit={handleCreateSupplierTicket} className="space-y-4">
          <p className="text-xs text-slate-600">
            Envie o seu pedido directamente à equipa técnica e comercial do fornecedor. Receberá
            notificações em tempo real assim que houver resposta.
          </p>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Prioridade</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-900"
              >
                {(Object.keys(SUPPORT_TICKET_PRIORITY_META) as SupportTicketPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {SUPPORT_TICKET_PRIORITY_META[p].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Assunto *</label>
            <input
              type="text"
              required
              maxLength={180}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ex.: Dúvida sobre renovação de licença, factura ou configuração"
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Descrição Detalhada *</label>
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
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-900 resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setNewTicketModalOpen(false)}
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
              Submeter Ticket
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: SUPPLIER TICKET CONVERSATION DETAIL */}
      <Modal
        open={Boolean(selectedSupplierTicket)}
        onClose={() => {
          setSelectedSupplierId(null);
          setReplyBody('');
        }}
        title={
          selectedSupplierTicket
            ? `Ticket ${selectedSupplierTicket.ticketNumber} · Suporte ao Fornecedor`
            : 'Detalhes do Ticket'
        }
        size="xl"
      >
        {selectedSupplierTicket && (
          <div className="space-y-4">
            {/* Ticket Meta Header */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-blue-900">
                      {selectedSupplierTicket.ticketNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        SUPPORT_TICKET_STATUS_META[selectedSupplierTicket.status].badgeClass
                      }`}
                    >
                      {SUPPORT_TICKET_STATUS_META[selectedSupplierTicket.status].label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        SUPPORT_TICKET_PRIORITY_META[selectedSupplierTicket.priority].badgeClass
                      }`}
                    >
                      {SUPPORT_TICKET_PRIORITY_META[selectedSupplierTicket.priority].label}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-medium">
                      {SUPPORT_TICKET_CATEGORY_LABELS[selectedSupplierTicket.category]}
                    </span>
                    {selectedSupplierTicket.originEnvironment &&
                      selectedSupplierTicket.originEnvironment !== 'client_hr' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold bg-indigo-50 text-indigo-800 border-indigo-200">
                          <ArrowUpRight className="w-3 h-3" />
                          {SUPPORT_TICKET_ORIGIN_LABELS[selectedSupplierTicket.originEnvironment]}
                        </span>
                      )}
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {selectedSupplierTicket.subject}
                  </h4>
                  {selectedSupplierTicket.assignedAdminName && (
                    <p className="text-[11px] text-slate-500">
                      Em atendimento por:{' '}
                      <strong className="text-slate-700">
                        {selectedSupplierTicket.assignedAdminName}
                      </strong>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                  {(selectedSupplierTicket.status === 'resolvido' ||
                    selectedSupplierTicket.status === 'fechado') && (
                    <button
                      type="button"
                      disabled={busyTicket}
                      onClick={() => void handleToggleClosed(selectedSupplierTicket, false)}
                      className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Reabrir Ticket
                    </button>
                  )}
                  {selectedSupplierTicket.status !== 'fechado' && (
                    <button
                      type="button"
                      disabled={busyTicket}
                      onClick={() => void handleToggleClosed(selectedSupplierTicket, true)}
                      className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Encerrar Ticket
                    </button>
                  )}
                </div>
              </div>

              {selectedSupplierTicket.linkedWorkerTicketNumber && (
                <div className="rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-[11px] text-indigo-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    Escalado a partir do ticket do trabalhador{' '}
                    <strong className="font-mono">
                      {selectedSupplierTicket.linkedWorkerTicketNumber}
                    </strong>
                    {selectedSupplierTicket.linkedWorkerName
                      ? ` (${selectedSupplierTicket.linkedWorkerName})`
                      : ''}
                    . Pode retransmitir a solução ao trabalhador no separador «Tickets dos
                    Trabalhadores».
                  </span>
                </div>
              )}
            </div>

            {/* Thread Messages */}
            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              <div
                className={`border rounded-xl p-4 space-y-1.5 ${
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
                      ? `${selectedSupplierTicket.assignedAdminName || 'Equipa Lexylabora'} · Abertura proactiva`
                      : `${selectedSupplierTicket.clientName} · Pedido inicial`}
                  </span>
                  <span className="text-slate-400">
                    {SUPPORT_TICKET_CATEGORY_LABELS[selectedSupplierTicket.category]}
                  </span>
                </div>
                <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {selectedSupplierTicket.description}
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

              {selectedSupplierTicket.resolvedAtIso && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg py-1.5 px-3">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Concluído em {formatDateTimePt(selectedSupplierTicket.resolvedAtIso)}
                </div>
              )}
            </div>

            {/* Reply Composer */}
            <form onSubmit={handleSendReply} className="pt-3 border-t border-slate-200 space-y-2">
              {(selectedSupplierTicket.messages?.length ?? 0) >= 40 ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Este ticket atingiu o limite de 40 mensagens. Abra um novo ticket para continuar.
                </p>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <textarea
                    rows={2}
                    maxLength={2500}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Escreva a sua resposta ou adicione mais detalhes..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-blue-900 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={busyTicket || !replyBody.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-xl disabled:opacity-50 self-end sm:self-stretch"
                  >
                    {busyTicket ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Enviar
                  </button>
                </div>
              )}
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
};
