import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileWarning,
  LifeBuoy,
  Send,
} from 'lucide-react';
import type {
  AdminBackofficeTab,
  AdminInvoice,
  ClientSubscription,
  PaymentTransaction,
  SupportTicket,
} from '../types';
import { daysUntilExpiry, formatMoney, todayLocalIso } from '../utils/adminApi';
import {
  canClientDownloadInvoice,
  getAdhesionOrderStatus,
  isClientAdhesionOrder,
} from '../utils/clientInvoiceHelper';
import type { PushPermissionState } from '../utils/notificationEngine';
import { hasUnreadClientReplyForAdmin } from '../utils/workerSupportService';

export interface AdminAlertJumpTarget {
  tab: AdminBackofficeTab;
  clientId?: string;
  invoiceId?: string;
  ticketId?: string;
}

export interface AdminAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'payment' | 'invoice' | 'license' | 'support';
  title: string;
  subtitle: string;
  dedupKey: string;
  target: AdminAlertJumpTarget;
}

const ADMIN_READ_ALERTS_KEY = 'lexlabora_admin_read_alerts_v1';

export function readAdminReadAlertIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(ADMIN_READ_ALERTS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((v) => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function writeAdminReadAlertIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_READ_ALERTS_KEY, JSON.stringify([...ids].slice(-400)));
  } catch {
    // ignore storage limits
  }
}

export function buildAdminAlertsList(params: {
  clients: ClientSubscription[];
  transactions: PaymentTransaction[];
  invoices: AdminInvoice[];
  supportTickets: SupportTicket[];
  allowedTabs: AdminBackofficeTab[];
  today?: string;
}): AdminAlertItem[] {
  const {
    clients,
    transactions,
    invoices,
    supportTickets,
    allowedTabs,
    today = todayLocalIso(),
  } = params;
  const items: AdminAlertItem[] = [];
  const allowedSet = new Set(allowedTabs);

  // 1. Pending payments awaiting supplier approval
  if (allowedSet.has('payments')) {
    for (const tx of transactions) {
      if (tx.status === 'pending') {
        items.push({
          id: `pay_${tx.id}`,
          severity: 'critical',
          category: 'payment',
          title: `Comprovativo pendente · ${tx.companyName || tx.clientName}`,
          subtitle: `${formatMoney(tx.amount, tx.currency)} · ${tx.planName || 'Subscrição'}`,
          dedupKey: `admin-pay:${tx.id}`,
          target: { tab: 'payments' },
        });
      }
    }
  }

  // 2. Client adhesion orders & overdue invoices
  if (allowedSet.has('invoices')) {
    for (const inv of invoices) {
      if (inv.documentType === 'NC') continue;
      if (inv.status === 'anulada') continue;

      if (isClientAdhesionOrder(inv)) {
        const adhesionStatus = getAdhesionOrderStatus(inv);
        if (inv.status === 'emitida' && adhesionStatus === 'comprovativo_enviado') {
          items.push({
            id: `adh_proof_${inv.id}`,
            severity: 'critical',
            category: 'payment',
            title: `Comprovativo de adesão recebido · ${inv.companyName || inv.clientName}`,
            subtitle: `${inv.invoiceNumber} · ${inv.planName || 'Plano'} · ${formatMoney(inv.totalGross, inv.currency)}`,
            dedupKey: `admin-adh-proof:${inv.id}`,
            target: { tab: 'invoices', invoiceId: inv.id },
          });
          continue;
        }
        if (inv.status === 'emitida' && adhesionStatus === 'aguardando_comprovativo') {
          items.push({
            id: `adh_wait_${inv.id}`,
            severity: 'warning',
            category: 'invoice',
            title: `Pedido de adesão pendente · ${inv.companyName || inv.clientName}`,
            subtitle: `${inv.invoiceNumber} · Aguarda comprovativo · ${formatMoney(inv.totalGross, inv.currency)}`,
            dedupKey: `admin-adh-wait:${inv.id}`,
            target: { tab: 'invoices', invoiceId: inv.id },
          });
          continue;
        }
        if (
          (inv.status === 'paga' || adhesionStatus === 'aprovado') &&
          !canClientDownloadInvoice(inv)
        ) {
          items.push({
            id: `adh_lock_${inv.id}`,
            severity: 'warning',
            category: 'invoice',
            title: `Download de factura por liberar · ${inv.invoiceNumber}`,
            subtitle: `${inv.companyName || inv.clientName} · Plano aprovado (PDF ainda bloqueado)`,
            dedupKey: `admin-adh-lock:${inv.id}`,
            target: { tab: 'invoices', invoiceId: inv.id },
          });
          continue;
        }
      }

      const isOverdue =
        inv.status === 'vencida' || (inv.status === 'emitida' && inv.dueDate < today);
      if (isOverdue) {
        items.push({
          id: `inv_${inv.id}`,
          severity: 'critical',
          category: 'invoice',
          title: `Factura vencida · ${inv.invoiceNumber}`,
          subtitle: `${inv.companyName || inv.clientName} · ${formatMoney(inv.totalGross, inv.currency)}`,
          dedupKey: `admin-inv-overdue:${inv.id}:${inv.dueDate}`,
          target: { tab: 'invoices', invoiceId: inv.id },
        });
      }
    }
  }

  // 3. Open / urgent / newly-replied support tickets (including escalated /worker tickets)
  if (allowedSet.has('support')) {
    for (const t of supportTickets) {
      const needsAttention =
        hasUnreadClientReplyForAdmin(t) ||
        (t.status === 'em_analise' && (t.priority === 'urgente' || t.priority === 'alta'));
      if (needsAttention) {
        const originTag =
          t.originEnvironment === 'worker_escalated'
            ? ' · [Escalado /worker]'
            : t.originEnvironment === 'blocked_gate'
              ? ' · [Conta Bloqueada]'
              : '';
        items.push({
          id: `sup_${t.id}`,
          severity:
            t.priority === 'urgente' || t.priority === 'alta' || t.originEnvironment === 'blocked_gate'
              ? 'critical'
              : 'warning',
          category: 'support',
          title: `Ticket ${t.ticketNumber} · ${t.subject}`,
          subtitle: `${t.companyName || t.clientName}${originTag} · ${
            t.status === 'aberto' ? 'Aguarda 1.ª resposta' : 'Nova resposta / em análise'
          }`,
          dedupKey: `admin-ticket:${t.id}:${t.lastMessageAtIso || 'v1'}`,
          target: { tab: 'support', ticketId: t.id },
        });
      }
    }
  }

  // 4. Client licenses expiring within 5 days or already expired (milestone dedup keys — zero daily spam!)
  if (allowedSet.has('clients')) {
    for (const c of clients) {
      if (c.status === 'blocked' || !c.expiresAt) continue;
      const days = daysUntilExpiry(c.expiresAt);
      if (Number.isFinite(days) && days <= 5) {
        const milestone = days < 0 ? 'expired' : days === 0 ? 'due0d' : 'soon5d';
        items.push({
          id: `cli_${c.id}`,
          severity: days <= 0 ? 'critical' : 'warning',
          category: 'license',
          title:
            days < 0
              ? `Licença expirada há ${Math.abs(days)}d · ${c.companyName}`
              : days === 0
                ? `Licença expira hoje · ${c.companyName}`
                : `Licença expira em ${days}d · ${c.companyName}`,
          subtitle: `${c.planName || 'Sem plano'} · ${c.email}`,
          dedupKey: `admin-cli:${c.id}:${c.expiresAt}:${milestone}`,
          target: { tab: 'clients', clientId: c.id },
        });
      }
    }
  }

  items.sort((a, b) => {
    const rank = { critical: 0, warning: 1, info: 2 };
    return rank[a.severity] - rank[b.severity];
  });
  return items;
}

interface AdminAlertsBellProps {
  clients: ClientSubscription[];
  transactions: PaymentTransaction[];
  invoices: AdminInvoice[];
  supportTickets: SupportTicket[];
  allowedTabs: AdminBackofficeTab[];
  onNavigate: (target: AdminAlertJumpTarget) => void;
  pushPermission?: PushPermissionState;
  pushEnabled?: boolean;
  externalPushEnabled?: boolean;
  isIOS?: boolean;
  isInstalled?: boolean;
  onEnablePush?: () => Promise<void> | void;
  onTogglePushEnabled?: () => void;
  onSendTest?: () => void;
}

export const AdminAlertsBell: React.FC<AdminAlertsBellProps> = ({
  clients,
  transactions,
  invoices,
  supportTickets,
  allowedTabs,
  onNavigate,
  pushPermission = 'default',
  pushEnabled = false,
  externalPushEnabled = true,
  isIOS = false,
  isInstalled = false,
  onEnablePush,
  onTogglePushEnabled,
  onSendTest,
}) => {
  const [open, setOpen] = useState(false);
  const [busyPush, setBusyPush] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => readAdminReadAlertIds());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const today = todayLocalIso();

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const alerts = useMemo<AdminAlertItem[]>(
    () =>
      buildAdminAlertsList({
        clients,
        transactions,
        invoices,
        supportTickets,
        allowedTabs,
        today,
      }),
    [clients, transactions, invoices, supportTickets, allowedTabs, today]
  );

  const unreadAlerts = useMemo(
    () => alerts.filter((a) => !readIds.has(a.dedupKey)),
    [alerts, readIds]
  );
  const unreadCount = unreadAlerts.length;
  const criticalUnreadCount = unreadAlerts.filter((a) => a.severity === 'critical').length;

  const markRead = useCallback((dedupKeys: string[]) => {
    if (dedupKeys.length === 0) return;
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const k of dedupKeys) next.add(k);
      writeAdminReadAlertIds(next);
      return next;
    });
  }, []);

  const handleMarkAllRead = () => {
    markRead(alerts.map((a) => a.dedupKey));
  };

  const handleEnablePushClick = async () => {
    if (!onEnablePush) return;
    setBusyPush(true);
    try {
      await onEnablePush();
    } finally {
      setBusyPush(false);
    }
  };

  const effectivePushActive = pushPermission === 'granted' && pushEnabled && externalPushEnabled;

  const getIcon = (cat: AdminAlertItem['category']) => {
    switch (cat) {
      case 'payment':
        return CreditCard;
      case 'invoice':
        return FileWarning;
      case 'license':
        return Clock;
      case 'support':
        return LifeBuoy;
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Central de Alertas do Fornecedor (${unreadCount} por ler)`}
        title="Central de Alertas do Fornecedor"
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors"
      >
        {unreadCount > 0 ? (
          <BellRing className="w-4 h-4 text-blue-900" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
        {unreadCount > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center font-mono ${
              criticalUnreadCount > 0 ? 'bg-rose-600' : 'bg-amber-500'
            }`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px] bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900">Central de Alertas SaaS</p>
              <p className="text-[11px] text-slate-500">
                {alerts.length === 0
                  ? 'Tudo em dia na operação'
                  : unreadCount > 0
                  ? `${unreadCount} alerta(s) por ler · ${alerts.length} activo(s)`
                  : `Todos os ${alerts.length} alertas vistos`}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 transition-colors"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Ler tudo
                </button>
              )}
              {criticalUnreadCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                  <AlertTriangle className="w-3 h-3" />
                  {criticalUnreadCount}
                </span>
              )}
            </div>
          </div>

          {/* Native Push Control Strip */}
          <div className="px-4 py-2.5 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
            {pushPermission === 'granted' ? (
              <>
                <div className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                  {effectivePushActive ? (
                    <BellRing className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span>
                    Alertas nativos:{' '}
                    <strong className={effectivePushActive ? 'text-emerald-700' : 'text-slate-500'}>
                      {!externalPushEnabled
                        ? 'Desligados nas Definições'
                        : pushEnabled
                        ? 'Activos'
                        : 'Pausados'}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {effectivePushActive && onSendTest && (
                    <button
                      type="button"
                      onClick={onSendTest}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                    >
                      <Send className="w-3 h-3" />
                      Testar
                    </button>
                  )}
                  {onTogglePushEnabled && externalPushEnabled && (
                    <button
                      type="button"
                      onClick={onTogglePushEnabled}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        pushEnabled
                          ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                          : 'text-white bg-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      {pushEnabled ? 'Pausar' : 'Activar'}
                    </button>
                  )}
                </div>
              </>
            ) : pushPermission === 'denied' ? (
              <p className="text-[11px] text-amber-800 leading-snug">
                As notificações estão bloqueadas nas definições do navegador para este domínio.
              </p>
            ) : pushPermission === 'unsupported' ? (
              <p className="text-[11px] text-slate-500 leading-snug">
                {isIOS && !isInstalled
                  ? 'No iPhone/iPad, instale a app no Ecrã Principal para activar alertas nativos.'
                  : 'Navegador sem suporte a notificações nativas; alertas continuam aqui.'}
              </p>
            ) : (
              <div className="w-full flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600">
                  Receba alertas instantâneos de tickets, comprovativos e licenças.
                </span>
                {onEnablePush && (
                  <button
                    type="button"
                    disabled={busyPush}
                    onClick={() => void handleEnablePushClick()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0 disabled:opacity-50"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    Activar
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {alerts.length === 0 ? (
              <div className="py-10 px-6 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-xs font-semibold text-slate-800">
                  Sem pendências críticas de momento
                </p>
                <p className="text-[11px] text-slate-500">
                  Comprovativos por aprovar, facturas vencidas, licenças a expirar (≤5 dias) e
                  tickets abertos surgirão aqui automaticamente.
                </p>
              </div>
            ) : (
              alerts.slice(0, 30).map((item) => {
                const Icon = getIcon(item.category);
                const isUnread = !readIds.has(item.dedupKey);
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-2 px-4 py-3 transition-colors ${
                      isUnread ? 'bg-blue-50/40 hover:bg-blue-50/75' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        markRead([item.dedupKey]);
                        onNavigate(item.target);
                        setOpen(false);
                      }}
                      className="flex-1 min-w-0 text-left flex items-start gap-3"
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                          item.severity === 'critical'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs truncate ${
                            isUnread ? 'font-bold text-slate-900' : 'font-medium text-slate-700'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                    </button>
                    {isUnread && (
                      <button
                        type="button"
                        onClick={() => markRead([item.dedupKey])}
                        title="Marcar alerta como visto"
                        className="p-1 text-blue-700 hover:bg-blue-100 rounded-md shrink-0 mt-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
          {alerts.length > 30 && (
            <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 text-[11px] text-slate-500 text-center">
              A mostrar os 30 alertas mais prioritários de {alerts.length}.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
