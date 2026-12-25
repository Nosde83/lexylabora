import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { FloatingActionButton } from './FloatingActionButton';
import {
  SUPPORT_TICKET_ORIGIN_LABELS,
  clampStr,
  safeEmailKey,
  type ClientSubscription,
  type PlatformAdminMember,
  type PlatformAdminRole,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketMessage,
  type SupportTicketOrigin,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '../types';
import {
  SUPPORT_TICKET_CATEGORY_LABELS,
  SUPPORT_TICKET_PRIORITY_META,
  SUPPORT_TICKET_STATUS_META,
  exportRowsToCsv,
  logAdminAuditAction,
} from '../utils/adminBackofficeService';
import {
  generateSupplierTicketNumber,
  getDeduplicatedSupplierMessages,
  hasUnreadClientReplyForAdmin,
} from '../utils/workerSupportService';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import { TablePagination } from './TablePagination';

interface AdminSupportPanelProps {
  tickets: SupportTicket[];
  platformAdmins?: PlatformAdminMember[];
  clients?: ClientSubscription[];
  currentUserEmail: string;
  currentUserName: string;
  currentAdminRole: PlatformAdminRole;
  isSuperAdmin: boolean;
  canPermanentlyDelete?: boolean;
  canLoadMore?: boolean;
  onLoadMore?: () => void;
  initialTicketId?: string | null;
  onConsumeInitialTicket?: () => void;
  onOpenClientByKey?: (clientId: string) => void;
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

function formatElapsedSla(iso: string): string {
  if (!iso) return '—';
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return 'agora';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

export const AdminSupportPanel: React.FC<AdminSupportPanelProps> = ({
  tickets,
  platformAdmins = [],
  clients = [],
  currentUserEmail,
  currentUserName,
  currentAdminRole,
  isSuperAdmin,
  canPermanentlyDelete = true,
  canLoadMore = false,
  onLoadMore,
  initialTicketId,
  onConsumeInitialTicket,
  onOpenClientByKey,
  onNotifyToast,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | SupportTicketStatus>('active');
  const [priorityFilter, setPriorityFilter] = useState<'all' | SupportTicketPriority>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | SupportTicketCategory>('all');
  const [originFilter, setOriginFilter] = useState<'all' | SupportTicketOrigin>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<
    SortState<'number' | 'company' | 'category' | 'priority' | 'status' | 'updated'>
  >({
    key: 'updated',
    dir: 'desc',
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId ?? null);
  const [replyBody, setReplyBody] = useState('');
  const [replyStatus, setReplyStatus] = useState<SupportTicketStatus>('aguarda_cliente');
  const [savingReply, setSavingReply] = useState(false);
  const [updatingMeta, setUpdatingMeta] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Proactive Ticket Composer (Supplier → Client)
  const [proactiveOpen, setProactiveOpen] = useState(false);
  const [proactiveClientId, setProactiveClientId] = useState('');
  const [proactiveCategory, setProactiveCategory] = useState<SupportTicketCategory>('tecnico');
  const [proactivePriority, setProactivePriority] = useState<SupportTicketPriority>('media');
  const [proactiveSubject, setProactiveSubject] = useState('');
  const [proactiveDescription, setProactiveDescription] = useState('');
  const [creatingProactive, setCreatingProactive] = useState(false);

  const activeAdmins = useMemo(
    () => platformAdmins.filter((a) => a.active),
    [platformAdmins]
  );

  React.useEffect(() => {
    if (initialTicketId) {
      setSelectedTicketId(initialTicketId);
      setStatusFilter('all');
      onConsumeInitialTicket?.();
    }
  }, [initialTicketId, onConsumeInitialTicket]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) ?? null,
    [tickets, selectedTicketId]
  );

  const matchedClientForSelected = useMemo(() => {
    if (!selectedTicket || clients.length === 0) return null;
    const emailLower = (selectedTicket.clientEmail || '').trim().toLowerCase();
    return (
      clients.find(
        (c) =>
          (selectedTicket.clientKey && c.id === selectedTicket.clientKey) ||
          (selectedTicket.ownerId && c.uid === selectedTicket.ownerId) ||
          (emailLower && (c.email || '').trim().toLowerCase() === emailLower)
      ) || null
    );
  }, [selectedTicket, clients]);

  // Mark adminLastReadAtIso when opening a ticket with unread client activity
  React.useEffect(() => {
    if (!selectedTicket) return;
    if (!hasUnreadClientReplyForAdmin(selectedTicket)) return;
    const nowIso = new Date().toISOString();
    if (
      selectedTicket.adminLastReadAtIso &&
      selectedTicket.adminLastReadAtIso >= (selectedTicket.lastMessageAtIso || '')
    ) {
      return;
    }
    void updateDoc(doc(db, 'supportTickets', selectedTicket.id), {
      adminLastReadAtIso: nowIso,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }, [selectedTicket?.id, selectedTicket?.lastMessageAtIso]);

  const kpis = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let urgent = 0;
    let resolved = 0;
    for (const t of tickets) {
      if (t.status === 'aberto') open += 1;
      if (t.status === 'em_analise' || t.status === 'aguarda_cliente') inProgress += 1;
      if (
        (t.priority === 'urgente' || t.priority === 'alta') &&
        t.status !== 'resolvido' &&
        t.status !== 'fechado'
      ) {
        urgent += 1;
      }
      if (t.status === 'resolvido' || t.status === 'fechado') resolved += 1;
    }
    return { open, inProgress, urgent, resolved };
  }, [tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tickets.filter((t) => {
      if (statusFilter === 'active') {
        if (t.status === 'resolvido' || t.status === 'fechado') return false;
      } else if (statusFilter !== 'all' && t.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (originFilter !== 'all' && (t.originEnvironment || 'client_hr') !== originFilter) return false;
      if (!matchesDateRange(t.lastMessageAtIso, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.companyName.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.clientEmail.toLowerCase().includes(q) ||
        (t.linkedWorkerName || '').toLowerCase().includes(q) ||
        (t.linkedWorkerTicketNumber || '').toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, sort, (t, key) => {
      switch (key) {
        case 'number':
          return t.ticketNumber;
        case 'company':
          return t.companyName || t.clientName;
        case 'category':
          return SUPPORT_TICKET_CATEGORY_LABELS[t.category] || t.category;
        case 'priority':
          return t.priority === 'urgente' ? 4 : t.priority === 'alta' ? 3 : t.priority === 'media' ? 2 : 1;
        case 'status':
          return t.status;
        case 'updated':
          return t.lastMessageAtIso || '';
      }
    });
  }, [tickets, search, statusFilter, priorityFilter, categoryFilter, originFilter, dateFrom, dateTo, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const handleExportCsv = () => {
    exportRowsToCsv(
      `tickets-suporte-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'N.º Ticket',
        'Empresa',
        'Contacto',
        'E-mail',
        'Plano',
        'Categoria',
        'Prioridade',
        'Estado',
        'Assunto',
        'Responsável',
        'Última Actividade',
        'Resolvido Em',
      ],
      filtered.map((t) => [
        t.ticketNumber,
        t.companyName,
        t.clientName,
        t.clientEmail,
        t.planName,
        SUPPORT_TICKET_CATEGORY_LABELS[t.category] || t.category,
        SUPPORT_TICKET_PRIORITY_META[t.priority]?.label || t.priority,
        SUPPORT_TICKET_STATUS_META[t.status]?.label || t.status,
        t.subject,
        t.assignedAdminName || t.assignedAdminEmail || 'Por atribuir',
        formatDateTimePt(t.lastMessageAtIso),
        t.resolvedAtIso ? formatDateTimePt(t.resolvedAtIso) : '—',
      ])
    );
  };

  const handleUpdateTicketMeta = async (
    ticket: SupportTicket,
    patch: {
      status?: SupportTicketStatus;
      priority?: SupportTicketPriority;
      category?: SupportTicketCategory;
      assignToMe?: boolean;
      assignTo?: { email: string; name: string };
    }
  ) => {
    setUpdatingMeta(true);
    try {
      const nowIso = new Date().toISOString();
      const nextStatus = patch.status ?? ticket.status;
      const nextPriority = patch.priority ?? ticket.priority;
      const nextCategory = patch.category ?? ticket.category;
      const nextAssignedEmail = patch.assignTo
        ? patch.assignTo.email.trim().toLowerCase()
        : patch.assignToMe
          ? currentUserEmail.trim().toLowerCase()
          : ticket.assignedAdminEmail || '';
      const nextAssignedName = patch.assignTo
        ? clampStr(patch.assignTo.name || patch.assignTo.email, 160)
        : patch.assignToMe
          ? clampStr(currentUserName || currentUserEmail, 160)
          : ticket.assignedAdminName || '';
      const isClosing = nextStatus === 'resolvido' || nextStatus === 'fechado';

      await updateDoc(doc(db, 'supportTickets', ticket.id), {
        status: nextStatus,
        priority: nextPriority,
        category: nextCategory,
        assignedAdminEmail: nextAssignedEmail,
        assignedAdminName: nextAssignedName,
        resolvedAtIso: isClosing ? ticket.resolvedAtIso || nowIso : '',
        adminLastReadAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });

      await logAdminAuditAction({
        action: isClosing ? 'support_closed' : 'support_replied',
        category: 'suporte',
        severity: 'info',
        targetType: 'supportTicket',
        targetId: ticket.id,
        targetLabel: `${ticket.ticketNumber} · ${ticket.companyName || ticket.clientEmail}`,
        summary:
          patch.assignTo || patch.assignToMe
            ? `Ticket ${ticket.ticketNumber} atribuído a ${nextAssignedName || 'Por atribuir'}`
            : `Ticket ${ticket.ticketNumber} actualizado para ${SUPPORT_TICKET_STATUS_META[nextStatus].label}`,
        details: `Prioridade: ${SUPPORT_TICKET_PRIORITY_META[nextPriority].label} · Estado: ${SUPPORT_TICKET_STATUS_META[nextStatus].label}`,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      onNotifyToast({
        severity: 'success',
        title: `Ticket ${ticket.ticketNumber} actualizado`,
        body: `Estado actual: ${SUPPORT_TICKET_STATUS_META[nextStatus].label}.`,
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticket.id}`);
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao actualizar ticket',
        body: err instanceof Error ? err.message : 'Verifique as permissões de suporte.',
      });
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    if ((selectedTicket.messages?.length ?? 0) >= 40) {
      onNotifyToast({
        severity: 'warning',
        title: 'Limite de mensagens atingido',
        body: 'Este ticket já atingiu o limite de 40 mensagens. Encerre-o e abra um novo se necessário.',
      });
      return;
    }

    setSavingReply(true);
    try {
      const nowIso = new Date().toISOString();
      const newMessage: SupportTicketMessage = {
        id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        senderType: 'admin',
        senderName: clampStr(currentUserName || currentUserEmail, 160),
        senderEmail: clampStr(currentUserEmail.trim().toLowerCase(), 120),
        body: clampStr(replyBody.trim(), 2500),
        sentAtIso: nowIso,
      };
      const nextMessages = [...(selectedTicket.messages || []), newMessage].slice(-40);
      const isClosing = replyStatus === 'resolvido' || replyStatus === 'fechado';

      await updateDoc(doc(db, 'supportTickets', selectedTicket.id), {
        messages: nextMessages,
        status: replyStatus,
        assignedAdminEmail:
          selectedTicket.assignedAdminEmail || currentUserEmail.trim().toLowerCase(),
        assignedAdminName:
          selectedTicket.assignedAdminName || clampStr(currentUserName || currentUserEmail, 160),
        lastMessageAtIso: nowIso,
        firstResponseAtIso: selectedTicket.firstResponseAtIso || nowIso,
        adminLastReadAtIso: nowIso,
        resolvedAtIso: isClosing ? selectedTicket.resolvedAtIso || nowIso : '',
        updatedAt: serverTimestamp(),
      });

      await logAdminAuditAction({
        action: isClosing ? 'support_closed' : 'support_replied',
        category: 'suporte',
        severity: 'info',
        targetType: 'supportTicket',
        targetId: selectedTicket.id,
        targetLabel: `${selectedTicket.ticketNumber} · ${selectedTicket.companyName || selectedTicket.clientEmail}`,
        summary: `Resposta enviada no ticket ${selectedTicket.ticketNumber} (${SUPPORT_TICKET_STATUS_META[replyStatus].label})`,
        details: clampStr(replyBody.trim(), 400),
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      setReplyBody('');
      onNotifyToast({
        severity: 'success',
        title: 'Resposta enviada ao cliente',
        body: `O ticket ${selectedTicket.ticketNumber} foi actualizado e a resposta já está visível para a empresa.`,
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.UPDATE, `supportTickets/${selectedTicket.id}`);
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao responder ao ticket',
        body: err instanceof Error ? err.message : 'Tente novamente.',
      });
    } finally {
      setSavingReply(false);
    }
  };

  const handleDeleteTicket = async (ticket: SupportTicket) => {
    if (!canPermanentlyDelete) return;
    try {
      await deleteDoc(doc(db, 'supportTickets', ticket.id));
      await logAdminAuditAction({
        action: 'support_closed',
        category: 'suporte',
        severity: 'warning',
        targetType: 'supportTicket',
        targetId: ticket.id,
        targetLabel: `${ticket.ticketNumber} · ${ticket.companyName || ticket.clientEmail}`,
        summary: `Ticket ${ticket.ticketNumber} eliminado permanentemente`,
        details: `Assunto: ${ticket.subject}`,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      setConfirmDeleteId(null);
      if (selectedTicketId === ticket.id) setSelectedTicketId(null);
      onNotifyToast({
        severity: 'info',
        title: 'Ticket eliminado',
        body: `O pedido ${ticket.ticketNumber} foi removido.`,
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.DELETE, `supportTickets/${ticket.id}`);
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao eliminar ticket',
        body: err instanceof Error ? err.message : 'Apenas Super Admins podem eliminar tickets.',
      });
    }
  };

  const handleCreateProactiveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClient = clients.find((c) => c.id === proactiveClientId);
    if (!targetClient || !proactiveSubject.trim() || !proactiveDescription.trim()) return;
    const emailLower = (targetClient.email || '').trim().toLowerCase();
    const ownerId = targetClient.uid || targetClient.id;
    if (!emailLower || !ownerId) return;

    setCreatingProactive(true);
    try {
      const nowIso = new Date().toISOString();
      const ticketNumber = generateSupplierTicketNumber();
      const ref = await addDoc(collection(db, 'supportTickets'), {
        ticketNumber,
        clientKey: safeEmailKey(emailLower),
        ownerId,
        clientEmail: emailLower,
        clientName: clampStr(targetClient.clientName || targetClient.companyName || emailLower, 160),
        companyName: clampStr(targetClient.companyName || targetClient.clientName || '', 160),
        planName: clampStr(targetClient.planName || '', 120),
        category: proactiveCategory,
        priority: proactivePriority,
        status: 'aguarda_cliente',
        subject: clampStr(proactiveSubject.trim(), 180),
        description: clampStr(proactiveDescription.trim(), 3000),
        messages: [],
        assignedAdminEmail: currentUserEmail.trim().toLowerCase(),
        assignedAdminName: clampStr(currentUserName || currentUserEmail, 160),
        lastMessageAtIso: nowIso,
        resolvedAtIso: '',
        originEnvironment: 'admin_proactive',
        originContext: 'Backoffice Fornecedor (/admin)',
        firstResponseAtIso: nowIso,
        clientLastReadAtIso: '',
        adminLastReadAtIso: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await logAdminAuditAction({
        action: 'support_replied',
        category: 'suporte',
        severity: 'info',
        targetType: 'supportTicket',
        targetId: ref.id,
        targetLabel: `${ticketNumber} · ${targetClient.companyName || emailLower}`,
        summary: `Ticket proactivo ${ticketNumber} aberto para ${targetClient.companyName || emailLower}`,
        details: proactiveSubject.trim(),
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      setProactiveOpen(false);
      setProactiveClientId('');
      setProactiveSubject('');
      setProactiveDescription('');
      setSelectedTicketId(ref.id);
      onNotifyToast({
        severity: 'success',
        title: `Ticket proactivo ${ticketNumber} criado`,
        body: `A empresa ${targetClient.companyName || emailLower} será notificada em tempo real na sua app.`,
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.CREATE, 'supportTickets');
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao abrir ticket para cliente',
        body: err instanceof Error ? err.message : 'Verifique os dados do cliente.',
      });
    } finally {
      setCreatingProactive(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Novos / Abertos</p>
          <p className="text-2xl font-bold text-blue-900 font-mono tabular-nums mt-1">{kpis.open}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">A aguardar primeira resposta</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Em Tratamento</p>
          <p className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {kpis.inProgress}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Em análise ou aguarda cliente</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Prioridade Alta / Urgente</p>
          <p className="text-2xl font-bold text-rose-700 font-mono tabular-nums mt-1">
            {kpis.urgent}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Pedidos críticos em aberto</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Resolvidos / Fechados</p>
          <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {kpis.resolved}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Histórico concluído</p>
        </div>
      </div>

      {/* Main Ticket List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Pesquisar por n.º ticket, empresa, assunto ou e-mail..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
              />
            </div>

            <div className="flex items-center gap-2 self-start md:self-auto">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
            </div>
          </div>

          {clients.length > 0 && (
            <FloatingActionButton
              label="Abrir Ticket para Cliente"
              shortLabel="Novo Ticket"
              onClick={() => setProactiveOpen(true)}
              environment="admin"
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'active' | SupportTicketStatus);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="active">Pendentes / Em curso</option>
              <option value="all">Todos os estados</option>
              {(Object.keys(SUPPORT_TICKET_STATUS_META) as SupportTicketStatus[]).map((st) => (
                <option key={st} value={st}>
                  {SUPPORT_TICKET_STATUS_META[st].label}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as 'all' | SupportTicketPriority);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Todas as prioridades</option>
              {(Object.keys(SUPPORT_TICKET_PRIORITY_META) as SupportTicketPriority[]).map((p) => (
                <option key={p} value={p}>
                  {SUPPORT_TICKET_PRIORITY_META[p].label}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as 'all' | SupportTicketCategory);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Todas as categorias</option>
              {(Object.keys(SUPPORT_TICKET_CATEGORY_LABELS) as SupportTicketCategory[]).map((c) => (
                <option key={c} value={c}>
                  {SUPPORT_TICKET_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>

            <select
              value={originFilter}
              onChange={(e) => {
                setOriginFilter(e.target.value as 'all' | SupportTicketOrigin);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Todas as origens</option>
              {(Object.keys(SUPPORT_TICKET_ORIGIN_LABELS) as SupportTicketOrigin[]).map((orig) => (
                <option key={orig} value={orig}>
                  {SUPPORT_TICKET_ORIGIN_LABELS[orig]}
                </option>
              ))}
            </select>

            <DateRangeFilter
              label="Actividade:"
              compact
              from={dateFrom}
              to={dateTo}
              onFromChange={(v) => {
                setDateFrom(v);
                setPage(1);
              }}
              onToChange={(v) => {
                setDateTo(v);
                setPage(1);
              }}
              onClear={() => {
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center max-w-md mx-auto">
            <LifeBuoy className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">
              Sem pedidos de suporte para os filtros actuais
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Quando uma empresa cliente abrir um ticket através do botão «Suporte» na aplicação, o
              pedido aparecerá aqui em tempo real.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <SortableTh
                      label="Ticket"
                      sortKey="number"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Empresa / Assunto"
                      sortKey="company"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4"
                    />
                    <SortableTh
                      label="Categoria"
                      sortKey="category"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Prioridade"
                      sortKey="priority"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k, 'desc'))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Estado"
                      sortKey="status"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Última Actividade"
                      sortKey="updated"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k, 'desc'))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <th className="py-3 px-4 text-right">Acção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {paginated.map((t) => {
                    const prio = SUPPORT_TICKET_PRIORITY_META[t.priority] || SUPPORT_TICKET_PRIORITY_META.media;
                    const st = SUPPORT_TICKET_STATUS_META[t.status] || SUPPORT_TICKET_STATUS_META.aberto;
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3 px-4 font-mono font-bold text-blue-900 whitespace-nowrap">
                          {t.ticketNumber}
                          <p className="text-[10px] font-normal text-slate-400 mt-0.5">
                            {getDeduplicatedSupplierMessages(t).length + 1} msg.
                          </p>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-slate-900">{t.subject}</p>
                            {t.originEnvironment === 'worker_escalated' && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                                <ArrowUpRight className="w-2.5 h-2.5" />
                                Escalado /worker
                              </span>
                            )}
                            {t.originEnvironment === 'blocked_gate' && (
                              <span className="inline-flex px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                Conta Bloqueada
                              </span>
                            )}
                            {hasUnreadClientReplyForAdmin(t) && (
                              <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                Pendente
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {t.companyName || t.clientName} ·{' '}
                            <span className="font-mono text-slate-500">{t.clientEmail}</span>
                            {t.linkedWorkerName ? ` · Trab.: ${t.linkedWorkerName}` : ''}
                          </p>
                          {t.assignedAdminName && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Atribuído a: {t.assignedAdminName}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                            {SUPPORT_TICKET_CATEGORY_LABELS[t.category] || t.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${prio.badgeClass}`}
                          >
                            {prio.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                          <p>{formatDateTimePt(t.lastMessageAtIso)}</p>
                          {t.status !== 'resolvido' && t.status !== 'fechado' && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              SLA espera: {formatElapsedSla(t.lastMessageAtIso)}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTicketId(t.id);
                              setReplyStatus(
                                t.status === 'aberto' ? 'aguarda_cliente' : t.status
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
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

            <TablePagination
              totalItems={filtered.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              itemLabel="tickets"
              canLoadMoreDb={canLoadMore}
              onLoadMoreDb={onLoadMore}
              loadMoreDbLabel="Carregar mais tickets"
            />
          </>
        )}
      </div>

      {/* Ticket Detail & Conversation Modal */}
      {selectedTicket && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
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
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 mt-1.5">
                  {selectedTicket.subject}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedTicket.companyName || selectedTicket.clientName} ·{' '}
                  <span className="font-mono">{selectedTicket.clientEmail}</span>
                  {selectedTicket.planName ? ` · Plano ${selectedTicket.planName}` : ''}
                  {selectedTicket.originEnvironment
                    ? ` · Origem: ${SUPPORT_TICKET_ORIGIN_LABELS[selectedTicket.originEnvironment]}`
                    : ''}
                </p>
                {selectedTicket.linkedWorkerTicketNumber && (
                  <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-900">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>
                      Escalado do Portal /worker · Ticket{' '}
                      <strong className="font-mono">{selectedTicket.linkedWorkerTicketNumber}</strong>
                      {selectedTicket.linkedWorkerName ? ` · ${selectedTicket.linkedWorkerName}` : ''}
                      {selectedTicket.linkedWorkerMec ? ` (MEC ${selectedTicket.linkedWorkerMec})` : ''}
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedTicketId(null);
                  setConfirmDeleteId(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"
                aria-label="Fechar ticket"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Management Bar */}
            <div className="px-5 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedTicket.status}
                  disabled={updatingMeta}
                  onChange={(e) =>
                    void handleUpdateTicketMeta(selectedTicket, {
                      status: e.target.value as SupportTicketStatus,
                    })
                  }
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-700"
                >
                  {(Object.keys(SUPPORT_TICKET_STATUS_META) as SupportTicketStatus[]).map((st) => (
                    <option key={st} value={st}>
                      Estado: {SUPPORT_TICKET_STATUS_META[st].label}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedTicket.priority}
                  disabled={updatingMeta}
                  onChange={(e) =>
                    void handleUpdateTicketMeta(selectedTicket, {
                      priority: e.target.value as SupportTicketPriority,
                    })
                  }
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-700"
                >
                  {(Object.keys(SUPPORT_TICKET_PRIORITY_META) as SupportTicketPriority[]).map(
                    (p) => (
                      <option key={p} value={p}>
                        Prioridade: {SUPPORT_TICKET_PRIORITY_META[p].label}
                      </option>
                    )
                  )}
                </select>

                <select
                  value={selectedTicket.category}
                  disabled={updatingMeta}
                  onChange={(e) =>
                    void handleUpdateTicketMeta(selectedTicket, {
                      category: e.target.value as SupportTicketCategory,
                    })
                  }
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-700"
                >
                  {(Object.keys(SUPPORT_TICKET_CATEGORY_LABELS) as SupportTicketCategory[]).map(
                    (c) => (
                      <option key={c} value={c}>
                        Categoria: {SUPPORT_TICKET_CATEGORY_LABELS[c]}
                      </option>
                    )
                  )}
                </select>

                {activeAdmins.length > 0 ? (
                  <select
                    value={selectedTicket.assignedAdminEmail || ''}
                    disabled={updatingMeta}
                    onChange={(e) => {
                      const chosenEmail = e.target.value;
                      const found = activeAdmins.find(
                        (a) => a.email.trim().toLowerCase() === chosenEmail
                      );
                      void handleUpdateTicketMeta(selectedTicket, {
                        assignTo: found
                          ? { email: found.email, name: found.name || found.email }
                          : { email: '', name: '' },
                      });
                    }}
                    className="h-8 px-2.5 text-xs bg-blue-50 border border-blue-200 rounded-lg font-medium text-blue-900"
                  >
                    <option value="">Responsável: Por atribuir</option>
                    {activeAdmins.map((a) => (
                      <option key={a.id} value={a.email.trim().toLowerCase()}>
                        Resp.: {a.name || a.email}
                      </option>
                    ))}
                  </select>
                ) : (
                  <button
                    type="button"
                    disabled={updatingMeta}
                    onClick={() =>
                      void handleUpdateTicketMeta(selectedTicket, { assignToMe: true })
                    }
                    className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {selectedTicket.assignedAdminEmail === currentUserEmail.trim().toLowerCase()
                      ? 'Atribuído a mim'
                      : 'Assumir ticket'}
                  </button>
                )}

                {matchedClientForSelected && onOpenClientByKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTicketId(null);
                      onOpenClientByKey(matchedClientForSelected.id);
                    }}
                    className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Ficha do Cliente
                  </button>
                )}
              </div>

              {isSuperAdmin && canPermanentlyDelete && (
                <div>
                  {confirmDeleteId === selectedTicket.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-[11px] text-rose-700 font-semibold">Confirmar?</span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTicket(selectedTicket)}
                        className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedTicket.id)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Thread Messages */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/40">
              {/* Initial Description (with accurate attribution for proactive vs client tickets) */}
              {(() => {
                const isProactive = selectedTicket.originEnvironment === 'admin_proactive';
                return (
                  <div
                    className={`border rounded-xl p-4 space-y-1.5 ${
                      isProactive
                        ? 'bg-blue-50/70 border-blue-200 ml-6'
                        : 'bg-white border-slate-200 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`font-bold ${isProactive ? 'text-blue-900' : 'text-slate-900'}`}
                      >
                        {isProactive ? (
                          <>
                            {selectedTicket.assignedAdminName || 'Equipa Lexylabora'}{' '}
                            <span className="font-normal text-slate-500">
                              (Equipa de Suporte) · Abertura proactiva
                            </span>
                          </>
                        ) : (
                          <>
                            {selectedTicket.clientName}{' '}
                            <span className="font-normal text-slate-500">
                              ({selectedTicket.companyName || 'Cliente'}) · Pedido inicial
                            </span>
                          </>
                        )}
                      </span>
                      <span className="font-mono text-slate-400">
                        {SUPPORT_TICKET_CATEGORY_LABELS[selectedTicket.category]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {selectedTicket.description}
                    </p>
                  </div>
                );
              })()}

              {getDeduplicatedSupplierMessages(selectedTicket).map((msg) => {
                const isAdmin = msg.senderType === 'admin';
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3.5 border text-xs space-y-1 ${
                      isAdmin
                        ? 'bg-blue-50/70 border-blue-200 ml-6'
                        : 'bg-white border-slate-200 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`font-bold ${isAdmin ? 'text-blue-900' : 'text-slate-900'}`}>
                        {msg.senderName}{' '}
                        <span className="font-normal text-slate-500">
                          {isAdmin ? '(Equipa de Suporte)' : '(Cliente)'}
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
                  Marcado como concluído em {formatDateTimePt(selectedTicket.resolvedAtIso)}
                </div>
              )}
            </div>

            {/* Reply Composer */}
            <form
              onSubmit={handleSendReply}
              className="p-4 border-t border-slate-200 bg-white space-y-2.5"
            >
              <textarea
                rows={3}
                maxLength={2500}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Escreva a resposta oficial para a empresa cliente..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 resize-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                  <span>Estado após resposta:</span>
                  <select
                    value={replyStatus}
                    onChange={(e) => setReplyStatus(e.target.value as SupportTicketStatus)}
                    className="h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800"
                  >
                    <option value="em_analise">Em Análise</option>
                    <option value="aguarda_cliente">Aguarda Cliente</option>
                    <option value="resolvido">Resolvido</option>
                    <option value="fechado">Fechado</option>
                  </select>
                </label>

                <button
                  type="submit"
                  disabled={savingReply || !replyBody.trim()}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {savingReply ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Enviar Resposta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Proactive Support Ticket Modal (Supplier → Client) */}
      {proactiveOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Abrir Ticket Proactivo para Cliente
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Inicie um acompanhamento técnico ou comercial directamente no canal da empresa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProactiveOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateProactiveTicket} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Empresa Cliente *</label>
                <select
                  required
                  value={proactiveClientId}
                  onChange={(e) => setProactiveClientId(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Seleccione uma empresa...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName || c.clientName} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={proactiveCategory}
                    onChange={(e) => setProactiveCategory(e.target.value as SupportTicketCategory)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(SUPPORT_TICKET_CATEGORY_LABELS) as SupportTicketCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {SUPPORT_TICKET_CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prioridade</label>
                  <select
                    value={proactivePriority}
                    onChange={(e) => setProactivePriority(e.target.value as SupportTicketPriority)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg bg-white"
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
                <label className="block font-semibold text-slate-700 mb-1">Assunto *</label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={proactiveSubject}
                  onChange={(e) => setProactiveSubject(e.target.value)}
                  placeholder="Ex.: Acompanhamento técnico de configuração do Portal"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mensagem Inicial *</label>
                <textarea
                  rows={4}
                  required
                  maxLength={2500}
                  value={proactiveDescription}
                  onChange={(e) => setProactiveDescription(e.target.value)}
                  placeholder="Escreva a comunicação técnica que ficará visível no canal de suporte do cliente..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg resize-y"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setProactiveOpen(false)}
                  className="h-9 px-4 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingProactive || !proactiveClientId || !proactiveSubject.trim() || !proactiveDescription.trim()}
                  className="inline-flex items-center gap-1.5 h-9 px-4 font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {creatingProactive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Criar e Notificar Cliente
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
