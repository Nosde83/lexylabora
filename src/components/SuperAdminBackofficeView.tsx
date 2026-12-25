import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NumericInput } from './NumericInput';
import { FloatingActionButton } from './FloatingActionButton';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Gauge,
  History,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  authorizeGoogleWorkspace,
  db,
  disconnectGoogleWorkspace,
  OperationType,
  reportFirestoreError,
  useGoogleWorkspaceConnected,
} from '../firebase';
import {
  AdminAlertsBell,
  buildAdminAlertsList,
  readAdminReadAlertIds,
  type AdminAlertJumpTarget,
} from './AdminAlertsBell';
import { AdminAuditLogPanel } from './AdminAuditLogPanel';
import { AdminCapacityMonitorPanel } from './AdminCapacityMonitorPanel';
import { AdminFinancialReportsPanel } from './AdminFinancialReportsPanel';
import { AdminInvoicingPanel } from './AdminInvoicingPanel';
import { getAdhesionOrderStatus, isClientAdhesionOrder } from '../utils/clientInvoiceHelper';
import { AdminPWAInstallButton } from './AdminPWAInstallButton';
import { AdminSettingsPanel } from './AdminSettingsPanel';
import { AdminSupportPanel } from './AdminSupportPanel';
import { AppRefreshButton } from './AppRefreshButton';
import { ConfirmActionModal } from './ConfirmActionModal';
import { LanguageSwitcherButton } from './LanguageSwitcherButton';
import { NotificationPermissionPromptBanner } from './NotificationPermissionPromptBanner';
import {
  clearPushInviteDismissal,
  dispatchBrowserPushNotification,
  readNotifiedFingerprints,
  requestBrowserPushPermission,
  updateClientAppBadge,
  writeNotifiedFingerprints,
} from '../utils/notificationEngine';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import { TablePagination } from './TablePagination';
import {
  CLIENT_MENU_CATALOG,
  CLIENT_MENU_IDS,
  PLAN_AI_ENGINE_CATALOG,
  PLAN_AI_ENGINE_IDS,
  clampNum,
  clampStr,
  safeEmailKey,
  type AdminAuditLog,
  type AdminBackofficeTab,
  type AdminEmailLog,
  type AdminExpense,
  type AdminInvoice,
  type BillingCurrency,
  type ClientMenuId,
  type ClientSubscription,
  type ClientSubscriptionStatus,
  type EmailCampaign,
  type EmailCampaignAudience,
  type PaymentMethodKind,
  type PaymentTransaction,
  type PaymentTransactionStatus,
  type PlanAiEngineId,
  type PlatformAdminMember,
  type PlatformAdminRole,
  type PlatformAdminSettings,
  type PlatformBillingPublicConfig,
  type PlatformInfraConfig,
  type SubscriptionPlan,
  type SupportTicket,
} from '../types';
import {
  addDaysToIso,
  buildAdminSettingsDocPayload,
  daysUntilExpiry,
  defaultAdminSettings,
  defaultStarterPlans,
  ensureAdminGmailToken,
  fetchBillingStatus,
  fetchCorrespondenceEmailStatus,
  formatIsoDatePt,
  formatMoney,
  getEffectiveClientAccess,
  getPaymentMethodLabel,
  interpolateClientTemplate,
  resolveOfficialCorrespondenceEmail,
  sendAdminGmail,
  todayLocalIso,
  type BillingServerStatus,
} from '../utils/adminApi';
import {
  ADMIN_ROLE_META,
  exportRowsToCsv,
  isSuperAdminMember,
  logAdminAuditAction,
  resolveAllowedAdminTabs,
} from '../utils/adminBackofficeService';
import { resolvePlatformHierarchy } from '../utils/teamAccess';
import { getPlatformCloudLinks } from '../utils/platformCapacity';

type BackofficeTab = AdminBackofficeTab;

interface SuperAdminBackofficeViewProps {
  currentUserEmail: string;
  currentUserName: string;
  currentAdminMember?: PlatformAdminMember | null;
  isPlatformOwner?: boolean;
  needsActivation: boolean;
  onActivateBackoffice: () => Promise<void>;
  platformAdmins: PlatformAdminMember[];
  clients: ClientSubscription[];
  plans: SubscriptionPlan[];
  transactions: PaymentTransaction[];
  invoices: AdminInvoice[];
  expenses: AdminExpense[];
  campaigns: EmailCampaign[];
  emailLogs: AdminEmailLog[];
  auditLogs?: AdminAuditLog[];
  supportTickets?: SupportTicket[];
  billingConfig: PlatformBillingPublicConfig;
  adminSettings: PlatformAdminSettings;
  infraConfig: PlatformInfraConfig;
  syncErrors?: Array<{ label: string; message: string; isQuota: boolean }>;
  onRetrySync?: () => void;
  onActiveTabChange?: (tab: AdminBackofficeTab) => void;
  canLoadMoreClients?: boolean;
  onLoadMoreClients?: () => void;
  canLoadMoreTransactions?: boolean;
  onLoadMoreTransactions?: () => void;
  canLoadMoreInvoices?: boolean;
  onLoadMoreInvoices?: () => void;
  canLoadMoreExpenses?: boolean;
  onLoadMoreExpenses?: () => void;
  canLoadMoreEmailLogs?: boolean;
  onLoadMoreEmailLogs?: () => void;
  canLoadMoreAuditLogs?: boolean;
  onLoadMoreAuditLogs?: () => void;
  canLoadMoreSupportTickets?: boolean;
  onLoadMoreSupportTickets?: () => void;
  pushPermission: NotificationPermission | 'unsupported';
  pushEnabled: boolean;
  isIOS?: boolean;
  isInstalled?: boolean;
  onRefreshPushPermission?: () => void;
  onNotificationGranted?: () => void;
  onToggleExternalPush: () => void;
  onExternalNotify: (
    title: string,
    body: string,
    dedupKey?: string,
    adminTab?: string,
    itemId?: string | null
  ) => void;
  onExitAdminPortal?: () => void;
  onRequestSignOut: () => void;
  sidebarDateLabel: string;
  sidebarTimeLabel: string;
  onRunAutoExpiryCheck: (interactive?: boolean) => Promise<{
    sent5d: number;
    sentDay0: number;
    failed: number;
    skipped: number;
  }>;
}

const DURATION_PRESETS = [
  { label: '+7 dias', days: 7 },
  { label: '+15 dias', days: 15 },
  { label: '+30 dias', days: 30 },
  { label: '+90 dias', days: 90 },
  { label: '+180 dias', days: 180 },
  { label: '+1 ano', days: 365 },
];

const TEMPLATE_VARS = [
  '{{nome}}',
  '{{empresa}}',
  '{{plano}}',
  '{{expira_em}}',
  '{{dias_restantes}}',
  '{{dominio}}',
];

const MENU_LABEL_MAP = new Map<ClientMenuId, string>(
  CLIENT_MENU_CATALOG.map((item) => [item.id, item.label])
);

const AI_ENGINE_LABEL_MAP = new Map<PlanAiEngineId, string>(
  PLAN_AI_ENGINE_CATALOG.map((item) => [item.id, item.label])
);

const SECTION_META: Record<BackofficeTab, { title: string; subtitle: string }> = {
  clients: {
    title: 'Clientes & Acessos',
    subtitle: 'Controlo de licenças activas, períodos de validade, bloqueio automático e renovações.',
  },
  plans: {
    title: 'Planos & Subscrições',
    subtitle: 'Defina preços, limites de trabalhadores, menus, motores de IA e acesso ao Chatbot Lexxina para cada plano.',
  },
  invoices: {
    title: 'Facturas & Pedidos de Adesão',
    subtitle: 'Valide comprovativos de adesão, aprove acesso a planos pagos, libere o download da factura (PDF) e emita documentos fiscais.',
  },
  payments: {
    title: 'Pagamentos & Renovações',
    subtitle: 'Registo de recebimentos (PayPay AO, Multicaixa Express, IBAN) com extensão automática de licenças.',
  },
  financial_reports: {
    title: 'Relatórios Financeiros',
    subtitle: 'Receita bruta, deduções fiscais, custos operacionais, receita líquida, vendas por plano e DRE simplificado.',
  },
  capacity: {
    title: 'Capacidade & Consumo Real',
    subtitle: 'Monitorização de quotas Firebase/Cloud e consumo efectivo de cada empresa cliente vs. limite do plano.',
  },
  automations: {
    title: 'Avisos Automáticos',
    subtitle: 'Envio externo por Gmail aos clientes 5 dias antes e no dia da expiração do plano.',
  },
  campaigns: {
    title: 'Campanhas Externas',
    subtitle: 'Comunicações segmentadas em massa via Gmail para novidades e promoções.',
  },
  support: {
    title: 'Apoio Técnico',
    subtitle: 'Canal directo de atendimento entre empresas clientes e a equipa do fornecedor.',
  },
  audit: {
    title: 'Auditoria Administrativa',
    subtitle: 'Trilha imutável de todas as acções críticas executadas no Backoffice.',
  },
  settings: {
    title: 'Configurações do Ambiente Admin',
    subtitle: 'Dados fiscais de facturação, notificações externas, políticas de cobrança e equipa por perfis.',
  },
};

export function SuperAdminBackofficeView({
  currentUserEmail,
  currentUserName,
  currentAdminMember = null,
  isPlatformOwner = false,
  needsActivation,
  onActivateBackoffice,
  platformAdmins,
  clients,
  plans,
  transactions,
  invoices,
  expenses,
  campaigns,
  emailLogs,
  auditLogs = [],
  supportTickets = [],
  billingConfig,
  adminSettings,
  infraConfig,
  syncErrors = [],
  onRetrySync,
  onActiveTabChange,
  canLoadMoreClients = false,
  onLoadMoreClients,
  canLoadMoreTransactions = false,
  onLoadMoreTransactions,
  canLoadMoreInvoices = false,
  onLoadMoreInvoices,
  canLoadMoreExpenses = false,
  onLoadMoreExpenses,
  canLoadMoreEmailLogs = false,
  onLoadMoreEmailLogs,
  canLoadMoreAuditLogs = false,
  onLoadMoreAuditLogs,
  canLoadMoreSupportTickets = false,
  onLoadMoreSupportTickets,
  pushPermission,
  pushEnabled,
  isIOS = false,
  isInstalled = false,
  onRefreshPushPermission,
  onNotificationGranted,
  onToggleExternalPush,
  onExternalNotify,
  onExitAdminPortal,
  onRequestSignOut,
  sidebarDateLabel,
  sidebarTimeLabel,
  onRunAutoExpiryCheck,
}: SuperAdminBackofficeViewProps) {
  const allowedTabs = useMemo(
    () => resolveAllowedAdminTabs(currentAdminMember, isPlatformOwner),
    [currentAdminMember, isPlatformOwner]
  );
  const platformHierarchy = useMemo(
    () => resolvePlatformHierarchy({ isPlatformOwner, currentAdminMember }),
    [isPlatformOwner, currentAdminMember]
  );
  const canPermanentlyDelete = platformHierarchy.canPermanentlyDelete;
  const isSuperAdmin = useMemo(
    () => isSuperAdminMember(currentAdminMember, isPlatformOwner),
    [currentAdminMember, isPlatformOwner]
  );
  const currentAdminRole: PlatformAdminRole = isPlatformOwner
    ? 'owner'
    : currentAdminMember?.role || 'admin';

  const [activeTab, setActiveTab] = useState<BackofficeTab>(() => allowedTabs[0] || 'clients');
  const [sidebarFooterOpen, setSidebarFooterOpen] = useState(false);
  const [headerUserMenuOpen, setHeaderUserMenuOpen] = useState(false);
  const headerUserMenuRef = useRef<HTMLDivElement | null>(null);
  const [jumpInvoiceId, setJumpInvoiceId] = useState<string | null>(null);
  const [jumpTicketId, setJumpTicketId] = useState<string | null>(null);

  useEffect(() => {
    if (!headerUserMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (headerUserMenuRef.current && !headerUserMenuRef.current.contains(event.target as Node)) {
        setHeaderUserMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHeaderUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [headerUserMenuOpen]);

  useEffect(() => {
    if (!allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0] || 'clients');
    }
  }, [allowedTabs, activeTab]);

  useEffect(() => {
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  // Refresh permission state when returning to browser tab or window
  useEffect(() => {
    if (!onRefreshPushPermission || typeof window === 'undefined') return;
    const sync = () => onRefreshPushPermission();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync();
    };
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [onRefreshPushPermission]);

  const adminFpScope = useMemo(
    () => `admin:${(currentUserEmail || 'platform').trim().toLowerCase()}`,
    [currentUserEmail]
  );
  const adminFingerprintsRef = useRef<Set<string> | null>(null);

  const handleEnableAdminPush = useCallback(async () => {
    const result = await requestBrowserPushPermission();
    onRefreshPushPermission?.();
    if (result === 'granted') {
      clearPushInviteDismissal('admin');
      onNotificationGranted?.();
      void dispatchBrowserPushNotification({
        title: 'Alertas Activos · LexxAdmin',
        body: 'Receberá avisos instantâneos e únicos de tickets, comprovativos e licenças a expirar.',
        tag: 'lex-welcome-admin',
        dedupKey: 'welcome:admin',
        cooldownMs: 60 * 60 * 1000,
        portal: 'admin',
        adminTab: activeTab,
      });
      onExternalNotify(
        'Notificações Activas',
        'Alertas nativos da Consola Administrativa activados neste dispositivo.'
      );
    } else if (result === 'denied') {
      onExternalNotify(
        'Permissão Bloqueada',
        'Active as notificações nas definições do navegador para receber alertas do Backoffice.'
      );
    }
  }, [activeTab, onExternalNotify, onNotificationGranted, onRefreshPushPermission]);

  const handleSendTestAdminPush = useCallback(() => {
    if (pushPermission !== 'granted') {
      onExternalNotify(
        'Notificações por activar',
        'Autorize primeiro as notificações no navegador.'
      );
      return;
    }
    void dispatchBrowserPushNotification({
      title: 'Teste de Alerta · LexxAdmin',
      body: 'Os alertas nativos da Consola Administrativa estão activos e sem repetições.',
      tag: 'admin-manual-test',
      dedupKey: 'admin-manual-test',
      cooldownMs: 3000,
      renotify: true,
      portal: 'admin',
      adminTab: activeTab,
    });
    onExternalNotify('Teste Enviado', 'Notificação nativa de teste enviada para este dispositivo.');
  }, [activeTab, onExternalNotify, pushPermission]);

  // Monitor operational alerts for OS Push (deduplicated + batch-consolidated) & PWA badge
  useEffect(() => {
    const alerts = buildAdminAlertsList({
      clients,
      transactions,
      invoices,
      supportTickets,
      allowedTabs,
    });
    const readIds = readAdminReadAlertIds();
    const unreadAlerts = alerts.filter((a) => !readIds.has(a.dedupKey));
    updateClientAppBadge(unreadAlerts.length);

    if (
      pushPermission !== 'granted' ||
      !pushEnabled ||
      adminSettings.externalPushEnabled === false
    ) {
      return;
    }

    if (adminFingerprintsRef.current === null) {
      adminFingerprintsRef.current = readNotifiedFingerprints(adminFpScope);
    }
    const fps = adminFingerprintsRef.current;

    // Respect admin expiry notification toggles while always honoring critical payment proofs/tickets
    const eligible = unreadAlerts.filter((a) => {
      if (a.category === 'license') {
        const isTodayOrExpired = a.severity === 'critical';
        if (isTodayOrExpired && adminSettings.autoNotifyExpiryDay === false) return false;
        if (!isTodayOrExpired && adminSettings.autoNotify5Days === false) return false;
      }
      return !fps.has(a.dedupKey);
    });

    if (eligible.length === 0) return;

    for (const item of eligible) {
      fps.add(item.dedupKey);
    }
    writeNotifiedFingerprints(fps, adminFpScope);

    if (eligible.length > 2) {
      const lead = eligible[0];
      void dispatchBrowserPushNotification({
        title: `${eligible.length} alertas operacionais · LexxAdmin`,
        body: `Prioritário: ${lead.title} — ${lead.subtitle}`,
        tag: `admin-batch:${lead.dedupKey}:${eligible.length}`,
        dedupKey: `admin-batch:${eligible.map((e) => e.dedupKey).slice(0, 4).join('|')}`,
        cooldownMs: 30 * 60 * 1000,
        portal: 'admin',
        adminTab: lead.target.tab,
        itemId: lead.target.ticketId || lead.target.invoiceId || lead.target.clientId || null,
      });
      return;
    }

    for (const item of eligible) {
      void dispatchBrowserPushNotification({
        title: item.title,
        body: item.subtitle,
        tag: item.dedupKey,
        dedupKey: item.dedupKey,
        cooldownMs: Number.POSITIVE_INFINITY,
        portal: 'admin',
        adminTab: item.target.tab,
        itemId: item.target.ticketId || item.target.invoiceId || item.target.clientId || null,
      });
    }
  }, [
    adminFpScope,
    adminSettings.autoNotify5Days,
    adminSettings.autoNotifyExpiryDay,
    adminSettings.externalPushEnabled,
    allowedTabs,
    clients,
    invoices,
    pushEnabled,
    pushPermission,
    supportTickets,
    transactions,
  ]);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [billingStatus, setBillingStatus] = useState<BillingServerStatus | null>(null);
  const [checkingBillingStatus, setCheckingBillingStatus] = useState(false);
  const gmailConnected = useGoogleWorkspaceConnected();
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [activatingBackoffice, setActivatingBackoffice] = useState(false);

  const planCapById = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of plans) {
      map.set(p.id, p.maxEmployees ?? 0);
    }
    return map;
  }, [plans]);

  const planCapByName = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of plans) {
      map.set(p.name.trim().toLowerCase(), p.maxEmployees ?? 0);
    }
    return map;
  }, [plans]);

  const getClientMaxEmployees = useCallback(
    (client: ClientSubscription): number => {
      if (client.planId && planCapById.has(client.planId)) {
        return planCapById.get(client.planId) ?? 0;
      }
      const byName = planCapByName.get((client.planName || '').trim().toLowerCase());
      return byName ?? 0;
    },
    [planCapById, planCapByName]
  );

  // --- Clients Tab state ---
  const [clientSearch, setClientSearch] = useState('');
  const [clientFilter, setClientFilter] = useState<'all' | 'active' | 'expiring' | 'blocked'>('all');
  const [clientPlanFilter, setClientPlanFilter] = useState<string>('all');
  const [clientDateFrom, setClientDateFrom] = useState('');
  const [clientDateTo, setClientDateTo] = useState('');
  const [clientSort, setClientSort] = useState<
    SortState<'client' | 'plan' | 'expires' | 'status' | 'notices'>
  >({ key: 'expires', dir: 'asc' });
  const [clientsPage, setClientsPage] = useState(1);
  const [clientsPageSize, setClientsPageSize] = useState(50);

  // --- Plans filters & sorting ---
  const [planSearch, setPlanSearch] = useState('');
  const [planStatusFilter, setPlanStatusFilter] = useState<'all' | 'active' | 'hidden'>('all');
  const [planSortBy, setPlanSortBy] = useState<'price_asc' | 'price_desc' | 'name' | 'duration'>('price_asc');

  // --- Payments filters & sorting ---
  const [txSearch, setTxSearch] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | PaymentTransactionStatus>('all');
  const [txMethodFilter, setTxMethodFilter] = useState<'all' | PaymentMethodKind>('all');
  const [txDateFrom, setTxDateFrom] = useState('');
  const [txDateTo, setTxDateTo] = useState('');
  const [txSort, setTxSort] = useState<
    SortState<'client' | 'plan' | 'amount' | 'method' | 'status'>
  >({ key: 'plan', dir: 'desc' });
  const [txPage, setTxPage] = useState(1);
  const [txPageSize, setTxPageSize] = useState(50);

  // --- Email logs filters & sorting ---
  const [logsSearch, setLogsSearch] = useState('');
  const [logsKindFilter, setLogsKindFilter] = useState<'all' | AdminEmailLog['kind']>('all');
  const [logsStatusFilter, setLogsStatusFilter] = useState<'all' | 'sent' | 'failed'>('all');
  const [logsDateFrom, setLogsDateFrom] = useState('');
  const [logsDateTo, setLogsDateTo] = useState('');
  const [logsSort, setLogsSort] = useState<
    SortState<'kind' | 'recipient' | 'subject' | 'status' | 'sentAt'>
  >({ key: 'sentAt', dir: 'desc' });
  const [logsPage, setLogsPage] = useState(1);
  const [logsPageSize, setLogsPageSize] = useState(25);

  // --- Campaigns filters & sorting ---
  const [campSearch, setCampSearch] = useState('');
  const [campStatusFilter, setCampStatusFilter] = useState<'all' | EmailCampaign['status']>('all');
  const [campDateFrom, setCampDateFrom] = useState('');
  const [campDateTo, setCampDateTo] = useState('');
  const [campSortBy, setCampSortBy] = useState<'recent' | 'oldest' | 'title'>('recent');
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientSubscription | null>(null);
  const [clientFormError, setClientFormError] = useState('');
  const [clientForm, setClientForm] = useState({
    email: '',
    clientName: '',
    companyName: '',
    phone: '',
    planId: '',
    planName: 'Profissional Mensal',
    status: 'active' as ClientSubscriptionStatus,
    startsAt: todayLocalIso(),
    expiresAt: addDaysToIso(todayLocalIso(), 30),
    priceAmount: 35000,
    currency: 'AOA' as BillingCurrency,
    autoRenew: false,
    paymentMethod: 'multicaixa_express' as PaymentMethodKind,
    blockReason: '',
    notes: '',
  });
  const [savingClient, setSavingClient] = useState(false);
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null);
  const [sendingNoticeClientId, setSendingNoticeClientId] = useState<string | null>(null);

  // --- Automations Tab state ---
  const [runningAutoCheck, setRunningAutoCheck] = useState(false);
  const [adminSettingsForm, setAdminSettingsForm] = useState<PlatformAdminSettings>(adminSettings);
  const [savingAdminSettings, setSavingAdminSettings] = useState(false);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);

  // --- Campaigns Tab state ---
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<EmailCampaign | null>(null);
  const [campaignFormError, setCampaignFormError] = useState('');
  const [campaignForm, setCampaignForm] = useState({
    title: '',
    subject: '',
    bodyText: '',
    audience: 'all' as EmailCampaignAudience,
    selectedClientEmails: [] as string[],
    extraEmailsRaw: '',
  });
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [sendingCampaignId, setSendingCampaignId] = useState<string | null>(null);
  const [confirmDeleteCampaignId, setConfirmDeleteCampaignId] = useState<string | null>(null);

  // --- Plans CRUD state ---
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [planFormError, setPlanFormError] = useState('');
  const [planForm, setPlanForm] = useState({
    name: '',
    description: '',
    priceAmount: 35000,
    currency: 'AOA' as BillingCurrency,
    durationDays: 30,
    maxEmployees: 150,
    paypayProductCode: '',
    featuresText: '',
    allowedMenus: [...CLIENT_MENU_IDS] as ClientMenuId[],
    allowedAiEngines: [...PLAN_AI_ENGINE_IDS] as PlanAiEngineId[],
    allowLexinaChatbot: true,
    active: true,
    highlight: false,
  });
  const [savingPlan, setSavingPlan] = useState(false);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [seedingPlans, setSeedingPlans] = useState(false);

  // --- Payment Transactions CRUD state ---
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<PaymentTransaction | null>(null);
  const [txFormError, setTxFormError] = useState('');
  const [txForm, setTxForm] = useState({
    clientKey: '',
    planId: '',
    planName: 'Profissional Mensal',
    amount: 35000,
    currency: 'AOA' as BillingCurrency,
    paymentMethod: 'multicaixa_express' as PaymentMethodKind,
    status: 'paid' as PaymentTransactionStatus,
    reference: '',
    periodStart: todayLocalIso(),
    periodEnd: addDaysToIso(todayLocalIso(), 30),
    notes: '',
    autoExtendClient: true,
  });
  const [savingTx, setSavingTx] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);

  useEffect(() => {
    setAdminSettingsForm(adminSettings);
  }, [adminSettings]);

  const loadBillingStatus = useCallback(async () => {
    setCheckingBillingStatus(true);
    try {
      const status = await fetchBillingStatus();
      setBillingStatus(status);
    } catch {
      setBillingStatus(null);
    } finally {
      setCheckingBillingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (!needsActivation) {
      void loadBillingStatus();
    }
  }, [loadBillingStatus, needsActivation]);

  const handleConnectGmail = async () => {
    setConnectingGmail(true);
    try {
      const res = await authorizeGoogleWorkspace(currentUserEmail || undefined);
      if (res.accessToken) {
        onExternalNotify(
          'Gmail conectado',
          `Os e-mails externos serão enviados a partir de ${currentUserEmail}.`
        );
      }
    } catch (err: unknown) {
      onExternalNotify(
        'Falha ao autorizar Gmail',
        err instanceof Error ? err.message : 'Não foi possível autorizar a conta Gmail.'
      );
    } finally {
      setConnectingGmail(false);
    }
  };

  const handleDisconnectGmail = () => {
    disconnectGoogleWorkspace();
    onExternalNotify(
      'Gmail desconectado',
      'A ligação ao Gmail foi desligada neste navegador.'
    );
  };

  const handleActivateClick = async () => {
    setActivatingBackoffice(true);
    try {
      await onActivateBackoffice();
    } finally {
      setActivatingBackoffice(false);
    }
  };

  // --- Computed Metrics ---
  const enrichedClients = useMemo(() => {
    return clients.map((c) => {
      const access = getEffectiveClientAccess(c, billingConfig);
      return { client: c, access };
    });
  }, [clients, billingConfig]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let expiringSoonCount = 0;
    let blockedOrExpiredCount = 0;
    for (const { access } of enrichedClients) {
      if (access.blocked || access.expired) {
        blockedOrExpiredCount += 1;
      } else {
        activeCount += 1;
        if (access.daysLeft <= 5 && access.daysLeft >= 0) {
          expiringSoonCount += 1;
        }
      }
    }
    const revenueAoa = transactions
      .filter((t) => t.status === 'paid' && t.currency === 'AOA')
      .reduce((acc, t) => acc + (t.amount || 0), 0);
    const revenueUsd = transactions
      .filter((t) => t.status === 'paid' && t.currency === 'USD')
      .reduce((acc, t) => acc + (t.amount || 0), 0);

    return {
      totalClients: clients.length,
      activeCount,
      expiringSoonCount,
      blockedOrExpiredCount,
      revenueAoa,
      revenueUsd,
    };
  }, [enrichedClients, clients.length, transactions]);

  const uniqueClientPlanNames = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => {
      if (c.planName) set.add(c.planName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt', { sensitivity: 'base' }));
  }, [clients]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const list = enrichedClients.filter(({ client, access }) => {
      if (clientFilter === 'active' && (access.blocked || access.expired)) return false;
      if (
        clientFilter === 'expiring' &&
        (access.blocked || access.daysLeft < 0 || access.daysLeft > 5)
      ) {
        return false;
      }
      if (clientFilter === 'blocked' && !access.blocked && !access.expired) return false;
      if (clientPlanFilter !== 'all' && client.planName !== clientPlanFilter) return false;
      if (!matchesDateRange(client.expiresAt, clientDateFrom, clientDateTo)) return false;
      if (!q) return true;
      return (
        client.clientName.toLowerCase().includes(q) ||
        client.companyName.toLowerCase().includes(q) ||
        client.email.toLowerCase().includes(q) ||
        client.planName.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, clientSort, ({ client, access }, key) => {
      switch (key) {
        case 'client':
          return client.clientName || client.companyName;
        case 'plan':
          return client.priceAmount;
        case 'expires':
          return client.expiresAt || '';
        case 'status': {
          if (client.status === 'blocked') return '4_blocked';
          if (access.expired) return '3_expired';
          if (client.status === 'trial') return '2_trial';
          return '1_active';
        }
        case 'notices': {
          const n5 = client.notified5DaysForExpiryDate === client.expiresAt ? 1 : 0;
          const n0 = client.notifiedExpiryDayForExpiryDate === client.expiresAt ? 1 : 0;
          return n5 + n0;
        }
      }
    });
  }, [
    enrichedClients,
    clientFilter,
    clientPlanFilter,
    clientDateFrom,
    clientDateTo,
    clientSearch,
    clientSort,
  ]);

  useEffect(() => {
    setClientsPage(1);
  }, [
    clientFilter,
    clientPlanFilter,
    clientDateFrom,
    clientDateTo,
    clientSearch,
    clientSort,
    clientsPageSize,
  ]);

  const clientsTotalPages = Math.max(1, Math.ceil(filteredClients.length / clientsPageSize));
  const safeClientsPage = Math.min(clientsPage, clientsTotalPages);
  const paginatedClients = useMemo(() => {
    const start = (safeClientsPage - 1) * clientsPageSize;
    return filteredClients.slice(start, start + clientsPageSize);
  }, [filteredClients, safeClientsPage, clientsPageSize]);

  const filteredPlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    const list = plans.filter((p) => {
      if (planStatusFilter === 'active' && !p.active) return false;
      if (planStatusFilter === 'hidden' && p.active) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (planSortBy === 'name') {
        return a.name.localeCompare(b.name, 'pt', { sensitivity: 'base' });
      }
      if (planSortBy === 'price_desc') return b.priceAmount - a.priceAmount;
      if (planSortBy === 'duration') return a.durationDays - b.durationDays;
      return a.priceAmount - b.priceAmount;
    });
  }, [plans, planSearch, planStatusFilter, planSortBy]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    const list = transactions.filter((tx) => {
      if (txStatusFilter !== 'all' && tx.status !== txStatusFilter) return false;
      if (txMethodFilter !== 'all' && tx.paymentMethod !== txMethodFilter) return false;
      if (!matchesDateRange(tx.paidAtIso || tx.periodStart, txDateFrom, txDateTo)) return false;
      if (!q) return true;
      return (
        tx.clientName.toLowerCase().includes(q) ||
        tx.clientEmail.toLowerCase().includes(q) ||
        tx.planName.toLowerCase().includes(q) ||
        (tx.reference || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, txSort, (tx, key) => {
      switch (key) {
        case 'client':
          return tx.clientName || tx.clientEmail;
        case 'plan':
          return tx.paidAtIso || tx.periodStart || '';
        case 'amount':
          return tx.amount;
        case 'method':
          return getPaymentMethodLabel(tx.paymentMethod);
        case 'status':
          return tx.status;
      }
    });
  }, [
    transactions,
    txSearch,
    txStatusFilter,
    txMethodFilter,
    txDateFrom,
    txDateTo,
    txSort,
  ]);

  useEffect(() => {
    setTxPage(1);
  }, [txSearch, txStatusFilter, txMethodFilter, txDateFrom, txDateTo, txSort, txPageSize]);

  const txTotalPages = Math.max(1, Math.ceil(filteredTransactions.length / txPageSize));
  const safeTxPage = Math.min(txPage, txTotalPages);
  const paginatedTransactions = useMemo(() => {
    const start = (safeTxPage - 1) * txPageSize;
    return filteredTransactions.slice(start, start + txPageSize);
  }, [filteredTransactions, safeTxPage, txPageSize]);

  const filteredEmailLogs = useMemo(() => {
    const q = logsSearch.trim().toLowerCase();
    const list = emailLogs.filter((log) => {
      if (logsKindFilter !== 'all' && log.kind !== logsKindFilter) return false;
      if (logsStatusFilter !== 'all' && log.status !== logsStatusFilter) return false;
      if (!matchesDateRange(log.sentAtIso, logsDateFrom, logsDateTo)) return false;
      if (!q) return true;
      return (
        (log.recipientName || '').toLowerCase().includes(q) ||
        log.recipientEmail.toLowerCase().includes(q) ||
        log.subject.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, logsSort, (log, key) => {
      switch (key) {
        case 'kind':
          return log.kind;
        case 'recipient':
          return log.recipientName || log.recipientEmail;
        case 'subject':
          return log.subject;
        case 'status':
          return `${log.status}_${log.provider}`;
        case 'sentAt':
          return log.sentAtIso || '';
      }
    });
  }, [
    emailLogs,
    logsSearch,
    logsKindFilter,
    logsStatusFilter,
    logsDateFrom,
    logsDateTo,
    logsSort,
  ]);

  useEffect(() => {
    setLogsPage(1);
  }, [logsSearch, logsKindFilter, logsStatusFilter, logsDateFrom, logsDateTo, logsSort, logsPageSize]);

  const logsTotalPages = Math.max(1, Math.ceil(filteredEmailLogs.length / logsPageSize));
  const safeLogsPage = Math.min(logsPage, logsTotalPages);
  const paginatedEmailLogs = useMemo(() => {
    const start = (safeLogsPage - 1) * logsPageSize;
    return filteredEmailLogs.slice(start, start + logsPageSize);
  }, [filteredEmailLogs, safeLogsPage, logsPageSize]);

  const filteredCampaigns = useMemo(() => {
    const q = campSearch.trim().toLowerCase();
    const list = campaigns.filter((c) => {
      if (campStatusFilter !== 'all' && c.status !== campStatusFilter) return false;
      if (!matchesDateRange(c.lastSentAtIso || '', campDateFrom, campDateTo)) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.bodyText.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (campSortBy === 'title') {
        return a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
      }
      if (campSortBy === 'oldest') {
        return (a.lastSentAtIso || '').localeCompare(b.lastSentAtIso || '');
      }
      return (b.lastSentAtIso || '').localeCompare(a.lastSentAtIso || '');
    });
  }, [campaigns, campSearch, campStatusFilter, campDateFrom, campDateTo, campSortBy]);

  const pendingAutoNotifications = useMemo(() => {
    const due5d: ClientSubscription[] = [];
    const dueDay0: ClientSubscription[] = [];
    for (const { client, access } of enrichedClients) {
      if (client.status === 'blocked') continue;
      if (
        access.daysLeft >= 1 &&
        access.daysLeft <= 5 &&
        client.notified5DaysForExpiryDate !== client.expiresAt
      ) {
        due5d.push(client);
      } else if (
        access.daysLeft === 0 &&
        client.notifiedExpiryDayForExpiryDate !== client.expiresAt
      ) {
        dueDay0.push(client);
      }
    }
    return { due5d, dueDay0 };
  }, [enrichedClients]);

  // --- Client CRUD ---
  const openNewClientModal = () => {
    const defaultPlan = plans.find((p) => p.active) || null;
    const today = todayLocalIso();
    const days = defaultPlan?.durationDays || 30;
    setEditingClient(null);
    setClientFormError('');
    setClientForm({
      email: '',
      clientName: '',
      companyName: '',
      phone: '',
      planId: defaultPlan?.id || '',
      planName: defaultPlan?.name || 'Profissional Mensal',
      status: 'active',
      startsAt: today,
      expiresAt: addDaysToIso(today, days),
      priceAmount: defaultPlan?.priceAmount ?? 35000,
      currency: defaultPlan?.currency || 'AOA',
      autoRenew: false,
      paymentMethod: 'multicaixa_express',
      blockReason: '',
      notes: '',
    });
    setClientModalOpen(true);
  };

  const openEditClientModal = (c: ClientSubscription) => {
    setEditingClient(c);
    setClientFormError('');
    setClientForm({
      email: c.email,
      clientName: c.clientName,
      companyName: c.companyName,
      phone: c.phone,
      planId: c.planId,
      planName: c.planName,
      status: c.status,
      startsAt: c.startsAt,
      expiresAt: c.expiresAt,
      priceAmount: c.priceAmount,
      currency: c.currency,
      autoRenew: c.autoRenew,
      paymentMethod: c.paymentMethod,
      blockReason: c.blockReason,
      notes: c.notes,
    });
    setClientModalOpen(true);
  };

  const handleSelectPlanInClientForm = (planId: string) => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan) {
      setClientForm((prev) => ({ ...prev, planId: '' }));
      return;
    }
    const baseStart = clientForm.startsAt || todayLocalIso();
    setClientForm((prev) => ({
      ...prev,
      planId: plan.id,
      planName: plan.name,
      priceAmount: plan.priceAmount,
      currency: plan.currency,
      expiresAt: addDaysToIso(baseStart, plan.durationDays),
    }));
  };

  const handleApplyDurationPreset = (days: number) => {
    const today = todayLocalIso();
    const base =
      clientForm.expiresAt && clientForm.expiresAt >= today ? clientForm.expiresAt : today;
    setClientForm((prev) => ({
      ...prev,
      expiresAt: addDaysToIso(base, days),
      status: prev.status === 'expired' || prev.status === 'blocked' ? 'active' : prev.status,
    }));
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientFormError('');
    const cleanEmail = clampStr(clientForm.email, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setClientFormError('Introduza um endereço de e-mail válido para o cliente.');
      return;
    }
    const cleanName = clampStr(clientForm.clientName, 160) || cleanEmail;
    const key = editingClient ? editingClient.id : safeEmailKey(cleanEmail);

    setSavingClient(true);
    try {
      const ref = doc(db, 'clientSubscriptions', key);
      const basePayload = {
        uid: editingClient?.uid || '',
        email: cleanEmail,
        clientName: cleanName,
        companyName: clampStr(clientForm.companyName, 160),
        phone: clampStr(clientForm.phone, 40),
        planId: clampStr(clientForm.planId, 128),
        planName: clampStr(clientForm.planName, 120) || 'Subscrição Lexylabora',
        status: clientForm.status,
        startsAt: /^\d{4}-\d{2}-\d{2}$/.test(clientForm.startsAt)
          ? clientForm.startsAt
          : todayLocalIso(),
        expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(clientForm.expiresAt)
          ? clientForm.expiresAt
          : addDaysToIso(todayLocalIso(), 30),
        priceAmount: clampNum(clientForm.priceAmount, 0, 999999999, 0),
        currency: clientForm.currency,
        autoRenew: Boolean(clientForm.autoRenew),
        paymentMethod: clientForm.paymentMethod,
        selfRegistered: editingClient ? editingClient.selfRegistered : false,
        blockReason: clampStr(clientForm.blockReason, 400),
        notes: clampStr(clientForm.notes, 2000),
        notified5DaysForExpiryDate: editingClient?.notified5DaysForExpiryDate || '',
        notifiedExpiryDayForExpiryDate: editingClient?.notifiedExpiryDayForExpiryDate || '',
        lastNotifiedAtIso: editingClient?.lastNotifiedAtIso || '',
        updatedAt: serverTimestamp(),
      };

      const existingMatch = editingClient || clients.find((c) => c.id === key) || null;
      if (existingMatch) {
        const { email: _immutableEmail, ...updatePayload } = basePayload;
        await updateDoc(ref, updatePayload);
        void logAdminAuditAction({
          action: 'client_updated',
          category: 'clientes',
          severity: 'info',
          targetType: 'clientSubscription',
          targetId: key,
          targetLabel: `${basePayload.companyName || cleanName} (${cleanEmail})`,
          summary: `Subscrição actualizada: plano ${basePayload.planName} até ${formatIsoDatePt(basePayload.expiresAt)}`,
          details: `Estado: ${basePayload.status} · Valor: ${formatMoney(basePayload.priceAmount, basePayload.currency)}`,
          actorName: currentUserName,
          actorEmail: currentUserEmail,
          actorRole: currentAdminRole,
        });
        onExternalNotify(
          'Cliente actualizado',
          `Acesso de ${cleanName} actualizado até ${formatIsoDatePt(basePayload.expiresAt)}.`
        );
      } else {
        await setDoc(ref, {
          ...basePayload,
          createdAt: serverTimestamp(),
        });
        void logAdminAuditAction({
          action: 'client_created',
          category: 'clientes',
          severity: 'info',
          targetType: 'clientSubscription',
          targetId: key,
          targetLabel: `${basePayload.companyName || cleanName} (${cleanEmail})`,
          summary: `Novo cliente criado: plano ${basePayload.planName} válido até ${formatIsoDatePt(basePayload.expiresAt)}`,
          details: `Estado: ${basePayload.status} · Valor: ${formatMoney(basePayload.priceAmount, basePayload.currency)}`,
          actorName: currentUserName,
          actorEmail: currentUserEmail,
          actorRole: currentAdminRole,
        });
        onExternalNotify(
          'Cliente criado',
          `Acesso concedido a ${cleanName} até ${formatIsoDatePt(basePayload.expiresAt)}.`
        );
      }
      setClientModalOpen(false);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, `clientSubscriptions/${key}`);
      setClientFormError(msg);
    } finally {
      setSavingClient(false);
    }
  };

  const handleQuickExtendClient = async (c: ClientSubscription, days = 30) => {
    const today = todayLocalIso();
    const baseDate = c.expiresAt >= today ? c.expiresAt : today;
    const nextExpiry = addDaysToIso(baseDate, days);
    try {
      await updateDoc(doc(db, 'clientSubscriptions', c.id), {
        expiresAt: nextExpiry,
        status: 'active',
        blockReason: '',
        updatedAt: serverTimestamp(),
      });
      void logAdminAuditAction({
        action: 'client_updated',
        category: 'clientes',
        severity: 'info',
        targetType: 'clientSubscription',
        targetId: c.id,
        targetLabel: `${c.companyName || c.clientName} (${c.email})`,
        summary: `Validade estendida em +${days} dias até ${formatIsoDatePt(nextExpiry)}`,
        details: `Validade anterior: ${formatIsoDatePt(c.expiresAt)}`,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      onExternalNotify(
        `Acesso estendido (+${days} dias)`,
        `${c.clientName} agora activo até ${formatIsoDatePt(nextExpiry)}.`
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `clientSubscriptions/${c.id}`);
      onExternalNotify('Erro ao estender acesso', msg);
    }
  };

  const handleToggleBlockClient = async (c: ClientSubscription) => {
    const willBlock = c.status !== 'blocked';
    const today = todayLocalIso();
    const nextStatus: ClientSubscriptionStatus = willBlock
      ? 'blocked'
      : c.expiresAt < today
      ? 'expired'
      : 'active';
    try {
      await updateDoc(doc(db, 'clientSubscriptions', c.id), {
        status: nextStatus,
        blockReason: willBlock
          ? c.blockReason || 'Acesso bloqueado manualmente pela administração.'
          : '',
        updatedAt: serverTimestamp(),
      });
      void logAdminAuditAction({
        action: willBlock ? 'client_blocked' : 'client_unblocked',
        category: 'clientes',
        severity: willBlock ? 'critical' : 'warning',
        targetType: 'clientSubscription',
        targetId: c.id,
        targetLabel: `${c.companyName || c.clientName} (${c.email})`,
        summary: willBlock
          ? `Acesso bloqueado manualmente para ${c.companyName || c.clientName}`
          : `Acesso desbloqueado para ${c.companyName || c.clientName} (estado: ${nextStatus})`,
        details: willBlock
          ? c.blockReason || 'Acesso bloqueado manualmente pela administração.'
          : `Validade actual: ${formatIsoDatePt(c.expiresAt)}`,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      onExternalNotify(
        willBlock ? 'Cliente bloqueado' : 'Cliente desbloqueado',
        willBlock
          ? `${c.clientName} não poderá aceder à plataforma até reactivação.`
          : `O acesso de ${c.clientName} foi restaurado.`
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `clientSubscriptions/${c.id}`);
      onExternalNotify('Erro ao alterar estado', msg);
    }
  };

  const handleDeleteClient = async (c: ClientSubscription) => {
    if (!canPermanentlyDelete) return;
    try {
      await deleteDoc(doc(db, 'clientSubscriptions', c.id));
      void logAdminAuditAction({
        action: 'client_deleted',
        category: 'clientes',
        severity: 'critical',
        targetType: 'clientSubscription',
        targetId: c.id,
        targetLabel: `${c.companyName || c.clientName} (${c.email})`,
        summary: `Registo de cliente ${c.companyName || c.clientName} eliminado`,
        details: `Plano anterior: ${c.planName} · Validade: ${c.expiresAt}`,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      setConfirmDeleteClientId(null);
      onExternalNotify('Cliente removido', `O registo de subscrição de ${c.clientName} foi apagado.`);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `clientSubscriptions/${c.id}`);
      onExternalNotify('Erro ao apagar cliente', msg);
    }
  };

  const handleSendManualClientNotice = async (c: ClientSubscription) => {
    setSendingNoticeClientId(c.id);
    const daysLeft = daysUntilExpiry(c.expiresAt);
    const useDay0Template = daysLeft <= 0;
    const rawSubj = useDay0Template
      ? adminSettingsForm.expiryDaySubject
      : adminSettingsForm.expiry5DaysSubject;
    const rawBody = useDay0Template
      ? adminSettingsForm.expiryDayBody
      : adminSettingsForm.expiry5DaysBody;
    const subject = interpolateClientTemplate(rawSubj, c, billingConfig.platformDomain);
    const bodyText = interpolateClientTemplate(rawBody, c, billingConfig.platformDomain);
    const officialSender = resolveOfficialCorrespondenceEmail(adminSettings);

    try {
      const sent = await sendAdminGmail({
        to: c.email,
        subject,
        bodyText,
        senderName: adminSettingsForm.senderName,
        senderEmail: officialSender,
        ctaLabel: 'Aceder à Lexylabora',
        ctaUrl: billingConfig.platformDomain,
        adminEmail: currentUserEmail,
        interactive: true,
      });

      const nowIso = new Date().toISOString();
      await addDoc(collection(db, 'adminEmailLogs'), {
        kind: 'manual_notice',
        senderEmail: sent.senderEmail || officialSender,
        recipientEmail: c.email,
        recipientName: c.clientName,
        subject,
        status: 'sent',
        provider: sent.provider,
        errorMessage: '',
        relatedClientKey: c.id,
        relatedCampaignId: '',
        sentAtIso: nowIso,
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'clientSubscriptions', c.id), {
        lastNotifiedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });

      onExternalNotify(
        'E-mail externo enviado',
        `Aviso enviado para ${c.email} via ${sent.senderEmail || officialSender} (${sent.provider === 'gmail_smtp' ? 'Gmail SMTP' : 'Gmail OAuth'}).`
      );
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Erro ao enviar e-mail via Gmail.';
      onExternalNotify('Falha no envio Gmail', errMsg);
    } finally {
      setSendingNoticeClientId(null);
    }
  };

  // --- Automations & Templates (preserve fiscal & correspondence settings on save!) ---
  const handleSaveAdminSettings = async () => {
    setSavingAdminSettings(true);
    try {
      await setDoc(
        doc(db, 'platformConfig', 'admin_settings'),
        buildAdminSettingsDocPayload(
          {
            ...adminSettings,
            autoNotify5Days: Boolean(adminSettingsForm.autoNotify5Days),
            autoNotifyExpiryDay: Boolean(adminSettingsForm.autoNotifyExpiryDay),
            senderName: adminSettingsForm.senderName,
            expiry5DaysSubject: adminSettingsForm.expiry5DaysSubject,
            expiry5DaysBody: adminSettingsForm.expiry5DaysBody,
            expiryDaySubject: adminSettingsForm.expiryDaySubject,
            expiryDayBody: adminSettingsForm.expiryDayBody,
          },
          serverTimestamp()
        )
      );
      onExternalNotify(
        'Automação guardada',
        'Regras e modelos de e-mail externo actualizados.'
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'platformConfig/admin_settings');
      onExternalNotify('Erro ao guardar modelos', msg);
    } finally {
      setSavingAdminSettings(false);
    }
  };

  const handleRunManualAutoCheck = async () => {
    setRunningAutoCheck(true);
    try {
      const res = await onRunAutoExpiryCheck(true);
      const totalSent = res.sent5d + res.sentDay0;
      if (totalSent === 0 && res.failed === 0) {
        onExternalNotify(
          'Sem avisos pendentes',
          'Todos os clientes elegíveis (D-5 e dia da expiração) já foram notificados.'
        );
      } else {
        onExternalNotify(
          'Verificação automática concluída',
          `Enviados: ${res.sent5d} (D-5) + ${res.sentDay0} (Dia 0). Falhas: ${res.failed}.`
        );
      }
    } finally {
      setRunningAutoCheck(false);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (!canPermanentlyDelete) return;
    try {
      await deleteDoc(doc(db, 'adminEmailLogs', logId));
      setConfirmDeleteLogId(null);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `adminEmailLogs/${logId}`);
      onExternalNotify('Erro ao apagar registo', msg);
    }
  };

  // --- Mass Campaigns CRUD & Dispatch ---
  const resolveCampaignRecipients = useCallback(
    (audience: EmailCampaignAudience, selectedEmails: string[], extraRaw: string) => {
      const map = new Map<
        string,
        { email: string; clientName: string; companyName: string; planName: string; expiresAt: string }
      >();

      const addClient = (c: ClientSubscription) => {
        map.set(c.email.toLowerCase(), {
          email: c.email.toLowerCase(),
          clientName: c.clientName,
          companyName: c.companyName,
          planName: c.planName,
          expiresAt: c.expiresAt,
        });
      };

      if (audience === 'all') {
        clients.forEach(addClient);
      } else if (audience === 'active') {
        enrichedClients
          .filter(({ access }) => !access.blocked && !access.expired)
          .forEach(({ client }) => addClient(client));
      } else if (audience === 'expiring_5d') {
        enrichedClients
          .filter(({ access }) => !access.blocked && access.daysLeft >= 0 && access.daysLeft <= 5)
          .forEach(({ client }) => addClient(client));
      } else if (audience === 'expired_blocked') {
        enrichedClients
          .filter(({ access }) => access.blocked || access.expired)
          .forEach(({ client }) => addClient(client));
      } else if (audience === 'custom') {
        const setSel = new Set(selectedEmails.map((e) => e.toLowerCase()));
        clients.filter((c) => setSel.has(c.email.toLowerCase())).forEach(addClient);
        extraRaw
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
          .forEach((email) => {
            if (!map.has(email)) {
              map.set(email, {
                email,
                clientName: email.split('@')[0],
                companyName: 'Cliente Lexylabora',
                planName: 'Lexylabora',
                expiresAt: todayLocalIso(),
              });
            }
          });
      }

      return Array.from(map.values());
    },
    [clients, enrichedClients]
  );

  const openNewCampaignModal = () => {
    setEditingCampaign(null);
    setCampaignFormError('');
    setCampaignForm({
      title: '',
      subject: 'Novidades Lexylabora — Actualizações da Plataforma',
      bodyText: [
        'Exmo.(a) Sr.(a) {{nome}},',
        '',
        'Temos o prazer de partilhar as mais recentes novidades e melhorias na plataforma Lexylabora para a sua equipa ({{empresa}}):',
        '',
        '- Novo cálculo de fecho de contas com rascunhos automáticos e impressão A4 oficial;',
        '- Assinatura electrónica com comprovativo PDF automático para advertências e convocatórias;',
        '- Condições promocionais especiais para renovação antecipada do plano {{plano}}.',
        '',
        'Aceda já em: {{dominio}}',
        '',
        'Com os melhores cumprimentos,',
        'Equipa Lexylabora',
      ].join('\n'),
      audience: 'all',
      selectedClientEmails: [],
      extraEmailsRaw: '',
    });
    setCampaignModalOpen(true);
  };

  const openEditCampaignModal = (camp: EmailCampaign) => {
    setEditingCampaign(camp);
    setCampaignFormError('');
    const clientEmailSet = new Set(clients.map((c) => c.email.toLowerCase()));
    const selected = camp.customRecipientEmails.filter((e) => clientEmailSet.has(e.toLowerCase()));
    const extra = camp.customRecipientEmails.filter((e) => !clientEmailSet.has(e.toLowerCase()));
    setCampaignForm({
      title: camp.title,
      subject: camp.subject,
      bodyText: camp.bodyText,
      audience: camp.audience,
      selectedClientEmails: selected,
      extraEmailsRaw: extra.join(', '),
    });
    setCampaignModalOpen(true);
  };

  const handleDuplicateCampaign = async (camp: EmailCampaign) => {
    try {
      await addDoc(collection(db, 'emailCampaigns'), {
        title: clampStr(`${camp.title} (Cópia)`, 160),
        subject: camp.subject,
        bodyText: camp.bodyText,
        audience: camp.audience,
        customRecipientEmails: camp.customRecipientEmails,
        status: 'draft',
        sentCount: 0,
        failedCount: 0,
        lastSentAtIso: '',
        createdByEmail: currentUserEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onExternalNotify('Campanha duplicada', 'Foi criado um novo rascunho pronto para edição.');
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.CREATE, 'emailCampaigns');
      onExternalNotify('Erro ao duplicar campanha', msg);
    }
  };

  const saveCampaignRecord = async (): Promise<string | null> => {
    setCampaignFormError('');
    const cleanTitle = clampStr(campaignForm.title, 160);
    const cleanSubject = clampStr(campaignForm.subject, 200);
    const cleanBody = clampStr(campaignForm.bodyText, 25000);
    if (!cleanTitle || !cleanSubject || !cleanBody) {
      setCampaignFormError('Preencha o título, o assunto e o conteúdo da campanha.');
      return null;
    }

    const customList =
      campaignForm.audience === 'custom'
        ? Array.from(
            new Set([
              ...campaignForm.selectedClientEmails.map((e) => e.toLowerCase()),
              ...campaignForm.extraEmailsRaw
                .split(/[\s,;]+/)
                .map((e) => e.trim().toLowerCase())
                .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
            ])
          ).slice(0, 500)
        : [];

    setSavingCampaign(true);
    try {
      if (editingCampaign) {
        await updateDoc(doc(db, 'emailCampaigns', editingCampaign.id), {
          title: cleanTitle,
          subject: cleanSubject,
          bodyText: cleanBody,
          audience: campaignForm.audience,
          customRecipientEmails: customList,
          updatedAt: serverTimestamp(),
        });
        return editingCampaign.id;
      } else {
        const created = await addDoc(collection(db, 'emailCampaigns'), {
          title: cleanTitle,
          subject: cleanSubject,
          bodyText: cleanBody,
          audience: campaignForm.audience,
          customRecipientEmails: customList,
          status: 'draft',
          sentCount: 0,
          failedCount: 0,
          lastSentAtIso: '',
          createdByEmail: currentUserEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return created.id;
      }
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'emailCampaigns');
      setCampaignFormError(msg);
      return null;
    } finally {
      setSavingCampaign(false);
    }
  };

  const executeSendCampaign = async (
    campaignId: string,
    subjectTemplate: string,
    bodyTemplate: string,
    recipients: {
      email: string;
      clientName: string;
      companyName: string;
      planName: string;
      expiresAt: string;
    }[]
  ) => {
    if (recipients.length === 0) {
      setCampaignFormError('Nenhum destinatário corresponde ao segmento escolhido.');
      return;
    }

    setSendingCampaignId(campaignId);
    let sentCount = 0;
    let failedCount = 0;
    const nowIso = new Date().toISOString();

    try {
      const personalized = recipients.map((r) => ({
        email: r.email,
        name: r.clientName,
        subject: interpolateClientTemplate(subjectTemplate, r, billingConfig.platformDomain),
        bodyText: interpolateClientTemplate(bodyTemplate, r, billingConfig.platformDomain),
      }));

      const officialSender = resolveOfficialCorrespondenceEmail(adminSettings);
      let smtpReady = Boolean(billingStatus?.gmailSmtpConfigured);
      if (!smtpReady) {
        try {
          const corrStatus = await fetchCorrespondenceEmailStatus();
          smtpReady = Boolean(corrStatus.gmailSmtpConfigured);
        } catch {
          smtpReady = false;
        }
      }

      let gmailToken: string | null = null;
      if (!smtpReady) {
        gmailToken = await ensureAdminGmailToken(currentUserEmail, true);
        if (!gmailToken) {
          throw new Error(
            `Configure GMAIL_APP_PASSWORD para ${officialSender} ou autorize a conta Gmail (${currentUserEmail}) para enviar a campanha.`
          );
        }
      }

      for (const item of personalized) {
        try {
          const sent = await sendAdminGmail({
            to: item.email,
            subject: item.subject,
            bodyText: item.bodyText,
            senderName: adminSettingsForm.senderName || 'Lexylabora',
            senderEmail: officialSender,
            ctaLabel: 'Abrir Lexylabora',
            ctaUrl: billingConfig.platformDomain,
            adminEmail: currentUserEmail,
            accessToken: gmailToken || undefined,
            interactive: false,
          });
          sentCount += 1;
          await addDoc(collection(db, 'adminEmailLogs'), {
            kind: 'campaign',
            senderEmail: sent.senderEmail || officialSender,
            recipientEmail: item.email,
            recipientName: item.name,
            subject: item.subject,
            status: 'sent',
            provider: sent.provider,
            errorMessage: '',
            relatedClientKey: safeEmailKey(item.email),
            relatedCampaignId: campaignId,
            sentAtIso: nowIso,
            createdAt: serverTimestamp(),
          });
        } catch (sendErr: unknown) {
          failedCount += 1;
          await addDoc(collection(db, 'adminEmailLogs'), {
            kind: 'campaign',
            senderEmail: officialSender,
            recipientEmail: item.email,
            recipientName: item.name,
            subject: item.subject,
            status: 'failed',
            provider: smtpReady ? 'gmail_smtp' : 'gmail',
            errorMessage: clampStr(
              sendErr instanceof Error ? sendErr.message : 'Erro Gmail',
              500
            ),
            relatedClientKey: safeEmailKey(item.email),
            relatedCampaignId: campaignId,
            sentAtIso: nowIso,
            createdAt: serverTimestamp(),
          });
        }
        await new Promise((r) => setTimeout(r, 150));
      }

      await updateDoc(doc(db, 'emailCampaigns', campaignId), {
        status: failedCount === 0 ? 'sent' : sentCount > 0 ? 'partial' : 'draft',
        sentCount,
        failedCount,
        lastSentAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });

      onExternalNotify(
        'Campanha externa processada',
        `Enviados: ${sentCount} · Falhas: ${failedCount}.`
      );
      setCampaignModalOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao enviar campanha.';
      setCampaignFormError(msg);
      onExternalNotify('Erro no envio em massa', msg);
    } finally {
      setSendingCampaignId(null);
    }
  };

  const handleSaveAndSendCampaign = async (sendNow: boolean) => {
    const campId = await saveCampaignRecord();
    if (!campId) return;
    if (!sendNow) {
      onExternalNotify('Rascunho guardado', 'A campanha foi guardada.');
      setCampaignModalOpen(false);
      return;
    }
    const recipients = resolveCampaignRecipients(
      campaignForm.audience,
      campaignForm.selectedClientEmails,
      campaignForm.extraEmailsRaw
    );
    await executeSendCampaign(campId, campaignForm.subject, campaignForm.bodyText, recipients);
  };

  const handleDeleteCampaign = async (campId: string) => {
    if (!canPermanentlyDelete) return;
    try {
      await deleteDoc(doc(db, 'emailCampaigns', campId));
      setConfirmDeleteCampaignId(null);
      onExternalNotify('Campanha apagada', 'A campanha foi removida permanentemente.');
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `emailCampaigns/${campId}`);
      onExternalNotify('Erro ao apagar campanha', msg);
    }
  };

  // --- Plans CRUD (with allowedMenus assignment) ---
  const handleSeedStarterPlans = async () => {
    setSeedingPlans(true);
    try {
      const seedBatch = writeBatch(db);
      for (const p of defaultStarterPlans()) {
        seedBatch.set(doc(collection(db, 'subscriptionPlans')), {
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await seedBatch.commit();
      onExternalNotify(
        'Planos iniciais criados',
        'Os planos padrão com menus atribuídos estão prontos para edição.'
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.CREATE, 'subscriptionPlans');
      onExternalNotify('Erro ao criar planos', msg);
    } finally {
      setSeedingPlans(false);
    }
  };

  const openNewPlanModal = () => {
    setEditingPlan(null);
    setPlanFormError('');
    setPlanForm({
      name: '',
      description: '',
      priceAmount: 35000,
      currency: 'AOA',
      durationDays: 30,
      maxEmployees: 150,
      paypayProductCode: '',
      featuresText:
        'Acesso completo Conforme Legislação Laboral Vigente\nAssinatura electrónica\nFecho de contas A4',
      allowedMenus: [...CLIENT_MENU_IDS],
      allowedAiEngines: [...PLAN_AI_ENGINE_IDS],
      allowLexinaChatbot: true,
      active: true,
      highlight: false,
    });
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (p: SubscriptionPlan) => {
    setEditingPlan(p);
    setPlanFormError('');
    const currentMenus =
      Array.isArray(p.allowedMenus) && p.allowedMenus.length > 0
        ? p.allowedMenus.filter((m): m is ClientMenuId => CLIENT_MENU_IDS.includes(m))
        : [...CLIENT_MENU_IDS];
    const currentAiEngines = Array.isArray(p.allowedAiEngines)
      ? p.allowedAiEngines.filter((engineId): engineId is PlanAiEngineId =>
          PLAN_AI_ENGINE_IDS.includes(engineId)
        )
      : [...PLAN_AI_ENGINE_IDS];
    setPlanForm({
      name: p.name,
      description: p.description,
      priceAmount: p.priceAmount,
      currency: p.currency,
      durationDays: p.durationDays,
      maxEmployees: p.maxEmployees,
      paypayProductCode: p.paypayProductCode || '',
      featuresText: p.features.join('\n'),
      allowedMenus: currentMenus,
      allowedAiEngines: currentAiEngines,
      allowLexinaChatbot:
        typeof p.allowLexinaChatbot === 'boolean' ? p.allowLexinaChatbot : true,
      active: p.active,
      highlight: p.highlight,
    });
    setPlanModalOpen(true);
  };

  const togglePlanAllowedMenu = (menuId: ClientMenuId) => {
    setPlanForm((prev) => {
      const exists = prev.allowedMenus.includes(menuId);
      const next = exists
        ? prev.allowedMenus.filter((id) => id !== menuId)
        : [...prev.allowedMenus, menuId];
      // Keep canonical catalog order
      const ordered = CLIENT_MENU_IDS.filter((id) => next.includes(id));
      return { ...prev, allowedMenus: ordered };
    });
  };

  const togglePlanAllowedAiEngine = (engineId: PlanAiEngineId) => {
    setPlanForm((prev) => {
      const exists = prev.allowedAiEngines.includes(engineId);
      const next = exists
        ? prev.allowedAiEngines.filter((id) => id !== engineId)
        : [...prev.allowedAiEngines, engineId];
      const ordered = PLAN_AI_ENGINE_IDS.filter((id) => next.includes(id));
      return { ...prev, allowedAiEngines: ordered };
    });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanFormError('');
    const cleanName = clampStr(planForm.name, 120);
    if (!cleanName) {
      setPlanFormError('Indique o nome do plano.');
      return;
    }
    if (planForm.allowedMenus.length === 0) {
      setPlanFormError('Seleccione pelo menos 1 menu acessível para este plano.');
      return;
    }
    setSavingPlan(true);
    try {
      const features = planForm.featuresText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 20);
      const payload = {
        name: cleanName,
        description: clampStr(planForm.description, 600),
        priceAmount: clampNum(planForm.priceAmount, 0, 999999999, 0),
        currency: planForm.currency,
        durationDays: clampNum(planForm.durationDays, 1, 3650, 30),
        maxEmployees: clampNum(planForm.maxEmployees, 0, 1000000, 0),
        paypayProductCode: clampStr(planForm.paypayProductCode, 120),
        features,
        allowedMenus: CLIENT_MENU_IDS.filter((id) => planForm.allowedMenus.includes(id)),
        allowedAiEngines: PLAN_AI_ENGINE_IDS.filter((id) =>
          planForm.allowedAiEngines.includes(id)
        ),
        allowLexinaChatbot: Boolean(planForm.allowLexinaChatbot),
        active: Boolean(planForm.active),
        highlight: Boolean(planForm.highlight),
        updatedAt: serverTimestamp(),
      };
      if (editingPlan) {
        await updateDoc(doc(db, 'subscriptionPlans', editingPlan.id), payload);
      } else {
        await addDoc(collection(db, 'subscriptionPlans'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      void logAdminAuditAction({
        action: 'plan_saved',
        category: 'planos',
        severity: 'warning',
        targetType: 'subscriptionPlan',
        targetId: editingPlan?.id || cleanName,
        targetLabel: cleanName,
        summary: editingPlan
          ? `Plano "${cleanName}" actualizado (${formatMoney(payload.priceAmount, payload.currency)})`
          : `Novo plano "${cleanName}" criado (${formatMoney(payload.priceAmount, payload.currency)})`,
        details: `Duração: ${payload.durationDays}d · Limite trab.: ${payload.maxEmployees || 'Ilimitado'} · Menus: ${payload.allowedMenus.length}`,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      setPlanModalOpen(false);
      onExternalNotify(
        editingPlan ? 'Plano actualizado' : 'Plano criado',
        `Plano "${cleanName}" guardado com ${payload.allowedMenus.length} menu(s), ${payload.allowedAiEngines.length} motor(es) de IA e Chatbot Lexina ${payload.allowLexinaChatbot ? 'activo' : 'desactivado'}.`
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'subscriptionPlans');
      setPlanFormError(msg);
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    if (!canPermanentlyDelete) return;
    const plan = plans.find((p) => p.id === planId);
    try {
      await deleteDoc(doc(db, 'subscriptionPlans', planId));
      void logAdminAuditAction({
        action: 'plan_deleted',
        category: 'planos',
        severity: 'critical',
        targetType: 'subscriptionPlan',
        targetId: planId,
        targetLabel: plan?.name || planId,
        summary: `Plano "${plan?.name || planId}" eliminado do catálogo`,
        details: plan ? `Preço: ${formatMoney(plan.priceAmount, plan.currency)}` : '',
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      setConfirmDeletePlanId(null);
      onExternalNotify('Plano apagado', 'O plano foi removido do catálogo.');
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `subscriptionPlans/${planId}`);
      onExternalNotify('Erro ao apagar plano', msg);
    }
  };

  // --- Payment Transactions CRUD ---
  const openNewTxModal = () => {
    const firstClient = clients[0] || null;
    const firstPlan = plans.find((p) => p.active) || null;
    const today = todayLocalIso();
    setEditingTx(null);
    setTxFormError('');
    setTxForm({
      clientKey: firstClient?.id || '',
      planId: firstPlan?.id || '',
      planName: firstPlan?.name || firstClient?.planName || 'Profissional Mensal',
      amount: firstPlan?.priceAmount ?? firstClient?.priceAmount ?? 35000,
      currency: firstPlan?.currency || firstClient?.currency || 'AOA',
      paymentMethod: firstClient?.paymentMethod || 'multicaixa_express',
      status: 'paid',
      reference: `PAY-${Date.now().toString(36).toUpperCase()}`,
      periodStart: today,
      periodEnd: addDaysToIso(today, firstPlan?.durationDays || 30),
      notes: '',
      autoExtendClient: true,
    });
    setTxModalOpen(true);
  };

  const openEditTxModal = (tx: PaymentTransaction) => {
    setEditingTx(tx);
    setTxFormError('');
    setTxForm({
      clientKey: tx.clientKey,
      planId: tx.planId,
      planName: tx.planName,
      amount: tx.amount,
      currency: tx.currency,
      paymentMethod: tx.paymentMethod,
      status: tx.status,
      reference: tx.reference,
      periodStart: tx.periodStart || todayLocalIso(),
      periodEnd: tx.periodEnd || addDaysToIso(todayLocalIso(), 30),
      notes: tx.notes,
      autoExtendClient: false,
    });
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxFormError('');
    const client = clients.find((c) => c.id === txForm.clientKey);
    if (!client) {
      setTxFormError('Seleccione um cliente antes de registar um pagamento.');
      return;
    }

    setSavingTx(true);
    try {
      const nowIso = new Date().toISOString();
      const payload = {
        clientKey: client.id,
        clientEmail: client.email,
        clientName: client.clientName,
        companyName: client.companyName,
        planId: clampStr(txForm.planId, 128),
        planName: clampStr(txForm.planName, 120) || 'Subscrição Lexylabora',
        amount: clampNum(txForm.amount, 0, 999999999, 0),
        currency: txForm.currency,
        paymentMethod: txForm.paymentMethod,
        status: txForm.status,
        reference: clampStr(txForm.reference, 120),
        periodStart: /^\d{4}-\d{2}-\d{2}$/.test(txForm.periodStart) ? txForm.periodStart : '',
        periodEnd: /^\d{4}-\d{2}-\d{2}$/.test(txForm.periodEnd) ? txForm.periodEnd : '',
        paidAtIso: txForm.status === 'paid' ? editingTx?.paidAtIso || nowIso : '',
        notes: clampStr(txForm.notes, 1000),
        updatedAt: serverTimestamp(),
      };

      const txBatch = writeBatch(db);
      let createdTxId = editingTx?.id || '';
      if (editingTx) {
        txBatch.update(doc(db, 'paymentTransactions', editingTx.id), payload);
      } else {
        const txRef = doc(collection(db, 'paymentTransactions'));
        txBatch.set(txRef, {
          ...payload,
          createdAt: serverTimestamp(),
        });
        createdTxId = txRef.id;
      }

      if (!editingTx && txForm.status === 'paid' && payload.amount > 0) {
        const issueDate = todayLocalIso();
        const series = clampStr(adminSettings.invoiceSeries, 24) || `FT ${new Date().getFullYear()}`;
        const nextNum = Math.max(1, adminSettings.nextInvoiceNumber || invoices.length + 1);
        const invoiceNumber = clampStr(`${series}/${String(nextNum).padStart(4, '0')}`, 40);
        const taxRate = clampNum(adminSettings.defaultVatRate ?? 14, 0, 50, 14);
        const subtotal = Math.round((payload.amount / (1 + taxRate / 100)) * 100) / 100;
        const taxAmount = Math.round((payload.amount - subtotal) * 100) / 100;
        const periodInfo =
          payload.periodStart && payload.periodEnd
            ? ` (${formatIsoDatePt(payload.periodStart)} a ${formatIsoDatePt(payload.periodEnd)})`
            : '';

        txBatch.set(doc(collection(db, 'adminInvoices')), {
          invoiceNumber,
          series,
          clientKey: client.id,
          clientEmail: client.email.trim().toLowerCase(),
          clientName: clampStr(client.clientName, 160) || client.email,
          companyName: clampStr(client.companyName, 160) || clampStr(client.clientName, 160),
          clientNif: '',
          clientAddress: '',
          planId: payload.planId,
          planName: payload.planName,
          issueDate,
          dueDate: issueDate,
          currency: payload.currency,
          items: [
            {
              id: 'item_1',
              description: clampStr(`Subscrição Lexylabora — ${payload.planName}${periodInfo}`, 200),
              quantity: 1,
              unitPrice: subtotal,
              discountPercent: 0,
            },
          ],
          subtotal,
          discountTotal: 0,
          taxRate,
          taxAmount,
          withholdingRate: 0,
          withholdingAmount: 0,
          totalGross: payload.amount,
          totalNetReceivable: payload.amount,
          paymentMethod: payload.paymentMethod,
          status: 'paga',
          paidAtIso: payload.paidAtIso || nowIso,
          paymentReference: payload.reference || invoiceNumber,
          linkedTransactionId: createdTxId,
          notes: clampStr(
            payload.notes || `Factura gerada automaticamente após confirmação de pagamento.`,
            1000
          ),
          issuerName:
            clampStr(adminSettings.issuerCompanyName, 160) ||
            clampStr(billingConfig.issuerCompanyName, 160) ||
            'Multimetas, Lda. — Lexylabora',
          issuerNif:
            clampStr(adminSettings.issuerNif, 40) ||
            clampStr(billingConfig.issuerNif, 40) ||
            '5000000000',
          issuerAddress:
            clampStr(adminSettings.issuerAddress, 240) ||
            clampStr(billingConfig.issuerAddress, 240) ||
            'Luanda, República de Angola',
          issuerIban: clampStr(billingConfig.bankIban, 60),
          createdByEmail: currentUserEmail.trim().toLowerCase(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (txForm.autoExtendClient && txForm.status === 'paid' && payload.periodEnd) {
        txBatch.update(doc(db, 'clientSubscriptions', client.id), {
          planId: payload.planId,
          planName: payload.planName,
          priceAmount: payload.amount,
          currency: payload.currency,
          paymentMethod: payload.paymentMethod,
          expiresAt: payload.periodEnd,
          status: 'active',
          blockReason: '',
          updatedAt: serverTimestamp(),
        });
      }

      await txBatch.commit();

      const auditAction =
        payload.status === 'refunded'
          ? 'payment_refunded'
          : editingTx && editingTx.status === 'pending' && payload.status === 'paid'
            ? 'payment_approved'
            : 'payment_recorded';
      void logAdminAuditAction({
        action: auditAction,
        category: 'pagamentos',
        severity: payload.status === 'refunded' ? 'warning' : 'info',
        targetType: 'paymentTransaction',
        targetId: createdTxId,
        targetLabel: `${client.companyName || client.clientName} · ${payload.reference || payload.planName}`,
        summary:
          auditAction === 'payment_approved'
            ? `Pagamento pendente aprovado (${formatMoney(payload.amount, payload.currency)})`
            : auditAction === 'payment_refunded'
              ? `Pagamento marcado como reembolsado (${formatMoney(payload.amount, payload.currency)})`
              : `Pagamento registado (${formatMoney(payload.amount, payload.currency)} · ${payload.status})`,
        details: `Cliente: ${client.email} · Meio: ${getPaymentMethodLabel(payload.paymentMethod)}`,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      setTxModalOpen(false);
      onExternalNotify(
        editingTx ? 'Pagamento actualizado' : 'Pagamento e factura registados',
        txForm.autoExtendClient && txForm.status === 'paid' && payload.periodEnd
          ? `Pagamento confirmado, factura emitida e acesso de ${client.clientName} renovado até ${formatIsoDatePt(
              payload.periodEnd
            )}.`
          : 'Registo de pagamento guardado.'
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'paymentTransactions');
      setTxFormError(msg);
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTx = async (txId: string) => {
    if (!canPermanentlyDelete) return;
    const tx = transactions.find((t) => t.id === txId);
    try {
      await deleteDoc(doc(db, 'paymentTransactions', txId));
      void logAdminAuditAction({
        action: 'payment_refunded',
        category: 'pagamentos',
        severity: 'critical',
        targetType: 'paymentTransaction',
        targetId: txId,
        targetLabel: tx ? `${tx.companyName || tx.clientName} · ${tx.reference || tx.planName}` : txId,
        summary: `Registo de pagamento eliminado`,
        details: tx ? `Valor: ${formatMoney(tx.amount, tx.currency)} · Estado: ${tx.status}` : '',
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      setConfirmDeleteTxId(null);
      onExternalNotify('Pagamento apagado', 'Registo removido do livro de pagamentos.');
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `paymentTransactions/${txId}`);
      onExternalNotify('Erro ao apagar pagamento', msg);
    }
  };

  const previewCampaignRecipients = useMemo(
    () =>
      resolveCampaignRecipients(
        campaignForm.audience,
        campaignForm.selectedClientEmails,
        campaignForm.extraEmailsRaw
      ),
    [
      resolveCampaignRecipients,
      campaignForm.audience,
      campaignForm.selectedClientEmails,
      campaignForm.extraEmailsRaw,
    ]
  );

  const sampleRecipient = previewCampaignRecipients[0] || {
    email: 'cliente@empresa.ao',
    clientName: 'Carlos Mendes',
    companyName: 'Empresa Exemplo, Lda.',
    planName: 'Profissional Mensal',
    expiresAt: addDaysToIso(todayLocalIso(), 5),
  };

  const pendingAutoCount =
    pendingAutoNotifications.due5d.length + pendingAutoNotifications.dueDay0.length;

  const openSupportCount = useMemo(
    () =>
      supportTickets.filter((t) => t.status !== 'resolvido' && t.status !== 'fechado').length,
    [supportTickets]
  );

  const handleAlertJump = useCallback(
    (target: AdminAlertJumpTarget) => {
      if (!allowedTabs.includes(target.tab)) return;
      setActiveTab(target.tab);
      if (target.tab === 'clients' && target.clientId) {
        const found = clients.find((c) => c.id === target.clientId);
        if (found) openEditClientModal(found);
      } else if (target.tab === 'invoices' && target.invoiceId) {
        setJumpInvoiceId(target.invoiceId);
      } else if (target.tab === 'support' && target.ticketId) {
        setJumpTicketId(target.ticketId);
      } else if (target.tab === 'payments') {
        setTxStatusFilter('pending');
      }
    },
    [allowedTabs, clients]
  );

  // Route clicks from Admin OS / Service Worker push notifications & ?tab=&item= deep links
  useEffect(() => {
    const applyAdminNotificationRoute = (adminTab?: string | null, itemId?: string | null) => {
      const targetTab =
        adminTab && allowedTabs.includes(adminTab as BackofficeTab)
          ? (adminTab as BackofficeTab)
          : allowedTabs[0] || 'clients';
      handleAlertJump({
        tab: targetTab,
        clientId: targetTab === 'clients' && itemId ? itemId : undefined,
        invoiceId: targetTab === 'invoices' && itemId ? itemId : undefined,
        ticketId: targetTab === 'support' && itemId ? itemId : undefined,
      });
      setMobileNavOpen(false);
    };

    try {
      const params = new URLSearchParams(window.location.search);
      const qTab = params.get('tab');
      const qItem = params.get('item');
      if (qTab && allowedTabs.includes(qTab as BackofficeTab)) {
        applyAdminNotificationRoute(qTab, qItem);
        params.delete('tab');
        params.delete('item');
        const nextQuery = params.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`
        );
      }
    } catch {
      // ignore URL restrictions
    }

    const onCustomAdminOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ adminTab?: string; itemId?: string | null }>).detail;
      if (detail) applyAdminNotificationRoute(detail.adminTab, detail.itemId);
    };
    const onSwAdminOpen = (ev: MessageEvent) => {
      const data = ev.data as {
        type?: string;
        adminTab?: string;
        itemId?: string | null;
      };
      if (data?.type === 'LEXLABORA_ADMIN_OPEN_NOTIFICATION') {
        applyAdminNotificationRoute(data.adminTab, data.itemId);
      }
    };

    window.addEventListener('lexlabora-admin-open-notification', onCustomAdminOpen);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwAdminOpen);
    }
    return () => {
      window.removeEventListener('lexlabora-admin-open-notification', onCustomAdminOpen);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwAdminOpen);
      }
    };
  }, [allowedTabs, handleAlertJump]);

  const handleExportClientsCsv = () => {
    exportRowsToCsv(
      `clientes-lexlabora-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Empresa',
        'Titular',
        'E-mail',
        'Telefone',
        'Plano',
        'Valor',
        'Moeda',
        'Início',
        'Validade',
        'Estado',
        'Trab. Reais',
        'Limite Plano',
        'Portais Activos',
        'Processos',
        'Docs RH',
      ],
      filteredClients.map(({ client, access }) => {
        const cap = getClientMaxEmployees(client);
        return [
          client.companyName || client.clientName,
          client.clientName,
          client.email,
          client.phone || '',
          client.planName || '',
          client.priceAmount,
          client.currency,
          client.startsAt,
          client.expiresAt,
          client.status === 'blocked'
            ? 'Bloqueado'
            : access.expired
              ? 'Expirado'
              : client.status === 'trial'
                ? 'Experimental'
                : 'Activo',
          client.usageEmployees ?? 0,
          cap > 0 ? cap : 'Ilimitado',
          client.usageWorkerPortals ?? 0,
          client.usageProcesses ?? 0,
          client.usageHrDocuments ?? 0,
        ];
      })
    );
  };

  const handleExportTransactionsCsv = () => {
    exportRowsToCsv(
      `pagamentos-lexlabora-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Empresa',
        'Cliente',
        'E-mail',
        'Plano',
        'Início Período',
        'Fim Período',
        'Valor',
        'Moeda',
        'Método',
        'Referência',
        'Estado',
        'Liquidado Em',
        'Notas',
      ],
      filteredTransactions.map((tx) => [
        tx.companyName || tx.clientName,
        tx.clientName,
        tx.clientEmail,
        tx.planName,
        tx.periodStart || '',
        tx.periodEnd || '',
        tx.amount,
        tx.currency,
        getPaymentMethodLabel(tx.paymentMethod),
        tx.reference || '',
        tx.status,
        tx.paidAtIso ? tx.paidAtIso.slice(0, 16).replace('T', ' ') : '',
        tx.notes || '',
      ])
    );
  };

  const navGroups = useMemo(() => {
    const allowedSet = new Set(allowedTabs);
    const rawGroups: {
      groupLabel: string;
      items: {
        id: BackofficeTab;
        label: string;
        icon: React.ComponentType<{ className?: string }>;
        count?: number;
      }[];
    }[] = [
      {
        groupLabel: 'Gestão Comercial',
        items: [
          { id: 'clients', label: 'Clientes & Acessos', icon: Users, count: clients.length },
          { id: 'plans', label: 'Planos & Subscrições', icon: Layers, count: plans.length },
          {
            id: 'invoices',
            label: 'Facturas & Adesões',
            icon: Receipt,
            count: (() => {
              const pendingAdhesions = invoices.filter(
                (i) =>
                  isClientAdhesionOrder(i) &&
                  i.status === 'emitida' &&
                  getAdhesionOrderStatus(i) !== 'aprovado'
              ).length;
              return pendingAdhesions > 0 ? pendingAdhesions : invoices.length;
            })(),
          },
          { id: 'payments', label: 'Pagamentos', icon: CreditCard, count: transactions.length },
        ],
      },
      {
        groupLabel: 'Financeiro & Escala',
        items: [
          { id: 'financial_reports', label: 'Relatórios Financeiros', icon: BarChart3 },
          { id: 'capacity', label: 'Capacidade & Consumo', icon: Gauge },
        ],
      },
      {
        groupLabel: 'Atendimento & Comunicação',
        items: [
          {
            id: 'support',
            label: 'Apoio Técnico',
            icon: LifeBuoy,
            count: openSupportCount > 0 ? openSupportCount : undefined,
          },
          {
            id: 'automations',
            label: 'Avisos Automáticos',
            icon: BellRing,
            count: pendingAutoCount > 0 ? pendingAutoCount : undefined,
          },
          { id: 'campaigns', label: 'Campanhas Externas', icon: Megaphone, count: campaigns.length },
        ],
      },
      {
        groupLabel: 'Governança & Sistema',
        items: [
          {
            id: 'audit',
            label: 'Auditoria',
            icon: History,
            count: auditLogs.length > 0 ? auditLogs.length : undefined,
          },
          { id: 'settings', label: 'Configurações Admin', icon: Settings2 },
        ],
      },
    ];
    return rawGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => allowedSet.has(it.id)),
      }))
      .filter((g) => g.items.length > 0);
  }, [
    allowedTabs,
    clients.length,
    plans.length,
    invoices,
    transactions.length,
    openSupportCount,
    pendingAutoCount,
    campaigns.length,
    auditLogs.length,
  ]);

  // --- First-time Backoffice Activation Gate ---
  if (needsActivation) {
    return (
      <div className="min-h-screen theme-sidebar flex items-start justify-center pt-8 sm:pt-14 pb-10 px-4 sm:px-6">
        <div className="max-w-xl w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-2xl space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-blue-200" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                Activar Consola Administrativa · Lexylabora
              </h1>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Ainda não existe nenhuma conta administradora associada a esta plataforma. Active o
                ambiente administrativo com a sua conta actual para gerir planos, facturação,
                relatórios financeiros e clientes.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1 text-xs">
            <p className="text-slate-500 font-medium uppercase tracking-wider text-[11px]">
              Conta Administradora e Remetente Gmail
            </p>
            <p className="text-sm font-semibold text-slate-900">{currentUserName}</p>
            <p className="font-mono text-slate-700 font-medium">{currentUserEmail}</p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={activatingBackoffice}
              onClick={handleActivateClick}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-xl transition-colors disabled:opacity-60"
            >
              {activatingBackoffice ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-blue-200" />
              )}
              Activar Backoffice
            </button>
            <button
              type="button"
              onClick={onRequestSignOut}
              className="px-4 py-3 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentRoleLabel = ADMIN_ROLE_META[currentAdminRole]?.shortLabel || 'Admin';

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full theme-sidebar text-slate-300 select-none">
      {/* Brand Lockup */}
      <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg overflow-hidden border border-white/15 bg-white/10 shrink-0">
            <img
              src="/admin-pwa-192x192.png?v=2"
              alt="Lexylabora Admin"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-white tracking-tight truncate">
              Lexylabora
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-300 truncate">
              Fornecedor · {currentRoleLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-lg"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Grouped Vertical Navigation */}
      <nav
        aria-label="Menu principal administrativo"
        className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-5"
      >
        {navGroups.map((group) => (
          <div key={group.groupLabel} className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45 mb-1.5">
              {group.groupLabel}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors ${
                    isActive
                      ? 'bg-white/15 text-white font-semibold shadow-xs'
                      : 'text-white/70 hover:text-white hover:bg-white/[0.06] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-blue-300' : 'text-white/45'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 px-1.5 py-0.5 rounded ${
                        isActive ? 'bg-white/15 text-white' : 'text-white/50'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sidebar Account & Actions Footer (Collapsible, retracted by default) */}
      <div className="p-3 border-t border-white/10 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => setSidebarFooterOpen((prev) => !prev)}
          aria-expanded={sidebarFooterOpen}
          className="w-full px-2.5 py-2 min-w-0 rounded-lg theme-sidebar-card border flex items-center justify-between gap-2 text-left hover:bg-white/[0.08] transition-colors"
          title={sidebarFooterOpen ? 'Recolher conta' : 'Expandir conta e sessão'}
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{currentUserName}</p>
            <p className="text-[11px] text-white/60 truncate">{currentRoleLabel}</p>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-white/70 shrink-0 transition-transform duration-200 ${
              sidebarFooterOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {sidebarFooterOpen && (
          <div className="space-y-2">
            <p className="px-1 text-[11px] text-white/65 font-mono truncate">{currentUserEmail}</p>
            <button
              type="button"
              onClick={onRequestSignOut}
              className="w-full inline-flex items-center justify-center gap-2 h-8 px-3 text-xs font-semibold text-white bg-red-600/90 hover:bg-red-600 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Terminar Sessão
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const currentMeta = SECTION_META[activeTab];

  return (
    <div className="min-h-screen bg-[var(--page-bg)] flex text-slate-900">
      {/* Desktop Fixed Executive Vertical Sidebar */}
      <aside className="no-print hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:z-30 border-r theme-sidebar">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col min-h-screen">
        {/* Crisp Executive Theme-Harmonized Top Bar */}
        <header className="no-print sticky top-0 z-20 h-16 theme-topbar border-b px-3 sm:px-7 flex items-center justify-between gap-2 sm:gap-4 backdrop-blur-sm">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg shrink-0"
              aria-label="Abrir menu administrativo"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-sm sm:text-lg text-slate-900 tracking-tight truncate">
                {currentMeta.title}
              </h1>
              <p className="hidden md:block text-xs text-slate-500 truncate">
                {currentMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden xl:flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{sidebarDateLabel}</span>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <Clock className="w-3.5 h-3.5 text-blue-700" />
                <span>{sidebarTimeLabel}</span>
              </span>
            </div>

            <span className="hidden xl:block h-4 w-px bg-slate-200" aria-hidden="true" />

            {/* Dedicated Supplier Real-Time Alert Center */}
            <AdminAlertsBell
              clients={clients}
              transactions={transactions}
              invoices={invoices}
              supportTickets={supportTickets}
              allowedTabs={allowedTabs}
              onNavigate={handleAlertJump}
              pushPermission={pushPermission}
              pushEnabled={pushEnabled}
              externalPushEnabled={adminSettings.externalPushEnabled !== false}
              isIOS={isIOS}
              isInstalled={isInstalled}
              onEnablePush={handleEnableAdminPush}
              onTogglePushEnabled={onToggleExternalPush}
              onSendTest={handleSendTestAdminPush}
            />

            <div className="inline-flex items-center gap-1.5 shrink-0">
              <AppRefreshButton variant="topbar" />
              <LanguageSwitcherButton variant="topbar" />
            </div>

            {billingStatus?.gmailSmtpConfigured ? (
              <span
                title={`Correspondência oficial: ${resolveOfficialCorrespondenceEmail(adminSettings)}`}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5 text-emerald-600" />
                <span>SMTP Activo</span>
              </span>
            ) : gmailConnected ? (
              <div
                title={`Correspondência oficial: ${resolveOfficialCorrespondenceEmail(adminSettings)}`}
                className="hidden sm:inline-flex items-center h-9 rounded-lg border border-emerald-200 bg-emerald-50 overflow-hidden whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-1.5 px-2.5 text-xs font-semibold text-emerald-800">
                  <Mail className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Gmail Activo</span>
                </span>
                <button
                  type="button"
                  onClick={handleDisconnectGmail}
                  className="h-full px-2.5 text-[11px] font-semibold text-slate-700 bg-white border-l border-emerald-200 hover:bg-slate-100 transition-colors"
                >
                  Desconectar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleConnectGmail}
                disabled={connectingGmail}
                title={`Correspondência oficial: ${resolveOfficialCorrespondenceEmail(adminSettings)}`}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg border bg-white text-slate-700 border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {connectingGmail ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Mail className="w-3.5 h-3.5 text-slate-600" />
                )}
                <span>Autorizar Gmail</span>
              </button>
            )}

            <span className="hidden sm:inline-flex">
              <AdminPWAInstallButton
                variant="light"
                onInstalled={() =>
                  onExternalNotify(
                    'Lexylabora Admin (PWA)',
                    'A aplicação administrativa LexxAdmin foi instalada separadamente neste dispositivo.'
                  )
                }
              />
            </span>

            {/* Clickable Top-Right User Account Dropdown (2nd Sign-Out Option) */}
            <div ref={headerUserMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setHeaderUserMenuOpen((prev) => !prev)}
                aria-expanded={headerUserMenuOpen}
                aria-haspopup="menu"
                title={`Conta activa: ${currentUserName || currentUserEmail} · ${platformHierarchy.levelLabel}`}
                className="inline-flex items-center gap-1 sm:gap-1.5 h-9 px-1.5 sm:px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors max-w-[180px]"
              >
                <span className="w-6 h-6 rounded-md bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {(currentUserName || currentUserEmail || 'A').charAt(0).toUpperCase()}
                </span>
                <span className="hidden md:inline truncate">
                  {currentUserName || currentUserEmail}
                </span>
                <ChevronDown
                  className={`hidden sm:block w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                    headerUserMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {headerUserMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white border border-slate-200 shadow-xl py-2 z-50"
                >
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {currentUserName || currentUserEmail}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                      {currentUserEmail}
                    </p>
                    <span className="inline-block mt-1.5 px-2 py-0.5 rounded border border-blue-200 bg-blue-50 text-[10px] font-semibold text-blue-900">
                      {platformHierarchy.levelLabel}
                    </span>
                  </div>
                  {allowedTabs.includes('settings') && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderUserMenuOpen(false);
                        setActiveTab('settings');
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                      Definições &amp; Equipa
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderUserMenuOpen(false);
                      onRequestSignOut();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 border-t border-slate-100 mt-1 pt-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Terminar Sessão
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {activeTab === 'clients' && (
          <FloatingActionButton
            label="Novo Cliente"
            shortLabel="Novo Cliente"
            onClick={openNewClientModal}
            environment="admin"
          />
        )}

        {/* Main Workspace Canvas */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-7 pt-4 sm:pt-6 pb-24 space-y-5 sm:space-y-6">
          <NotificationPermissionPromptBanner
            environment="admin"
            pushPermission={pushPermission}
            isIOS={isIOS}
            isInstalled={isInstalled}
            onPermissionGranted={() => {
              onNotificationGranted?.();
              onRefreshPushPermission?.();
            }}
            onPermissionDenied={() => {
              onRefreshPushPermission?.();
              onExternalNotify(
                'Permissão Bloqueada',
                'Active as notificações nas definições do navegador para receber alertas do Backoffice.'
              );
            }}
          />
          {syncErrors.length > 0 && (() => {
            const hasQuotaError = syncErrors.some((e) => e.isQuota);
            const cloudLinks = getPlatformCloudLinks();
            return (
              <div
                role="alert"
                className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  hasQuotaError
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {hasQuotaError
                      ? 'Limite diário da quota gratuita do Firestore atingido'
                      : `Aviso de sincronização em ${syncErrors.length} módulo(s) do Backoffice`}
                  </p>
                  <p className="text-xs opacity-90 leading-relaxed">
                    {hasQuotaError
                      ? 'A quota gratuita diária do Firebase Spark (50k leituras / 40k escritas) foi excedida e reinicia à meia-noite (hora do Pacífico). Active o plano Blaze na Consola Firebase para operação contínua.'
                      : syncErrors.map((e) => `${e.label}: ${e.message}`).join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                  {hasQuotaError && cloudLinks.firebaseUpgradeUrl && (
                    <a
                      href={cloudLinks.firebaseUpgradeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold transition-colors"
                    >
                      Actualizar para Blaze
                    </a>
                  )}
                  {onRetrySync && (
                    <button
                      type="button"
                      onClick={onRetrySync}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Tentar Novamente
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ================================================================= */}
          {/* MENU 1: CLIENTES & ACESSOS                                        */}
          {/* ================================================================= */}
          {activeTab === 'clients' && (
            <div className="space-y-5">
              {/* Executive KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Total Clientes</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                    {metrics.totalClients}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Contas registadas</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Acessos Activos</p>
                  <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
                    {metrics.activeCount}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Dentro da validade</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">A Expirar (≤ 5 dias)</p>
                  <p className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
                    {metrics.expiringSoonCount}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    {pendingAutoCount} aviso(s) pendente(s)
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Expirados / Bloqueados</p>
                  <p className="text-2xl font-bold text-rose-700 font-mono tabular-nums mt-1">
                    {metrics.blockedOrExpiredCount}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Acesso restringido</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
                  <p className="text-xs font-medium text-slate-500">Receita Confirmada</p>
                  <p className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1 truncate">
                    {formatMoney(metrics.revenueAoa, 'AOA')}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                    {metrics.revenueUsd > 0
                      ? `+ ${formatMoney(metrics.revenueUsd, 'USD')}`
                      : `${transactions.filter((t) => t.status === 'paid').length} pagamento(s)`}
                  </p>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Pesquisar por cliente, empresa, e-mail ou plano..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        { id: 'all', label: 'Todos' },
                        { id: 'active', label: 'Activos' },
                        { id: 'expiring', label: 'A Expirar (≤ 5d)' },
                        { id: 'blocked', label: 'Expirados / Bloqueados' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setClientFilter(f.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          clientFilter === f.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <DateRangeFilter
                    label="Validade:"
                    compact
                    from={clientDateFrom}
                    to={clientDateTo}
                    onFromChange={setClientDateFrom}
                    onToChange={setClientDateTo}
                    onClear={() => {
                      setClientDateFrom('');
                      setClientDateTo('');
                    }}
                  />
                  {uniqueClientPlanNames.length > 0 && (
                    <select
                      value={clientPlanFilter}
                      onChange={(e) => setClientPlanFilter(e.target.value)}
                      className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                    >
                      <option value="all">Todos os planos</option>
                      {uniqueClientPlanNames.map((pn) => (
                        <option key={pn} value={pn}>
                          {pn}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={handleExportClientsCsv}
                    disabled={filteredClients.length === 0}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg ml-auto disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>
                </div>
              </div>

              {/* Clients Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {filteredClients.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Users className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      Nenhum cliente encontrado neste filtro
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Novos clientes registam-se automaticamente com o período experimental
                      configurado, ou pode conceder acesso manual clicando em «Novo Cliente».
                    </p>
                    <button
                      type="button"
                      onClick={openNewClientModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar Cliente
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <SortableTh
                            label="Cliente / Organização"
                            sortKey="client"
                            sort={clientSort}
                            onSort={(k) => setClientSort((prev) => toggleSortState(prev, k))}
                            className="py-3 px-4"
                          />
                          <SortableTh
                            label="Plano & Valor"
                            sortKey="plan"
                            sort={clientSort}
                            onSort={(k) => setClientSort((prev) => toggleSortState(prev, k, 'desc'))}
                            className="py-3 px-4"
                          />
                          <th className="py-3 px-4">Consumo Real</th>
                          <SortableTh
                            label="Validade do Acesso"
                            sortKey="expires"
                            sort={clientSort}
                            onSort={(k) => setClientSort((prev) => toggleSortState(prev, k))}
                            className="py-3 px-4"
                          />
                          <SortableTh
                            label="Estado"
                            sortKey="status"
                            sort={clientSort}
                            onSort={(k) => setClientSort((prev) => toggleSortState(prev, k))}
                            className="py-3 px-4"
                          />
                          <SortableTh
                            label="Avisos"
                            sortKey="notices"
                            sort={clientSort}
                            onSort={(k) => setClientSort((prev) => toggleSortState(prev, k, 'desc'))}
                            className="py-3 px-4"
                          />
                          <th className="py-3 px-4 text-right">Acções</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {paginatedClients.map(({ client, access }) => {
                          const isBlocked = access.blocked;
                          const isExpiring = !isBlocked && access.daysLeft >= 0 && access.daysLeft <= 5;
                          const notified5d = client.notified5DaysForExpiryDate === client.expiresAt;
                          const notified0d = client.notifiedExpiryDayForExpiryDate === client.expiresAt;
                          const maxEmp = getClientMaxEmployees(client);
                          const usedEmp = client.usageEmployees ?? 0;
                          const usagePct = maxEmp > 0 ? Math.round((usedEmp / maxEmp) * 100) : 0;

                          return (
                            <tr key={client.id} className="hover:bg-slate-50/60 transition-colors">
                              <td className="py-3.5 px-4">
                                <p className="font-semibold text-slate-900">{client.clientName}</p>
                                <p className="text-xs text-slate-500">
                                  {client.companyName ? `${client.companyName} · ` : ''}
                                  {client.email}
                                </p>
                                {client.phone && (
                                  <p className="text-[11px] text-slate-400 font-mono">
                                    {client.phone}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-slate-800">{client.planName}</p>
                                <p className="text-xs text-slate-500 font-mono tabular-nums">
                                  {formatMoney(client.priceAmount, client.currency)}
                                  {client.autoRenew ? ' · Auto-renov.' : ''}
                                </p>
                              </td>
                              <td className="py-3.5 px-4 min-w-[140px]">
                                <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                                  <span
                                    className={`font-semibold ${
                                      maxEmp > 0 && usedEmp > maxEmp
                                        ? 'text-rose-700'
                                        : maxEmp > 0 && usagePct >= 80
                                          ? 'text-amber-700'
                                          : 'text-slate-800'
                                    }`}
                                  >
                                    {usedEmp}
                                    {maxEmp > 0 ? ` / ${maxEmp}` : ' trab.'}
                                  </span>
                                  {maxEmp > 0 && (
                                    <span className="text-[10px] text-slate-400">{usagePct}%</span>
                                  )}
                                </div>
                                {maxEmp > 0 && (
                                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                                    <div
                                      className={`h-full rounded-full ${
                                        usedEmp > maxEmp
                                          ? 'bg-rose-600'
                                          : usagePct >= 80
                                            ? 'bg-amber-500'
                                            : 'bg-emerald-600'
                                      }`}
                                      style={{ width: `${Math.min(100, usagePct)}%` }}
                                    />
                                  </div>
                                )}
                                <p className="text-[10px] text-slate-400 mt-1 whitespace-nowrap">
                                  {client.usageWorkerPortals ?? 0} portais · {client.usageProcesses ?? 0} proc.
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                                  {formatIsoDatePt(client.startsAt)} →{' '}
                                  {formatIsoDatePt(client.expiresAt)}
                                </p>
                                <p
                                  className={`text-xs mt-0.5 font-medium ${
                                    access.daysLeft < 0
                                      ? 'text-rose-600'
                                      : access.daysLeft === 0
                                      ? 'text-rose-600 font-semibold'
                                      : access.daysLeft <= 5
                                      ? 'text-amber-600'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {access.daysLeft < 0
                                    ? `Expirado há ${Math.abs(access.daysLeft)} dia(s)`
                                    : access.daysLeft === 0
                                    ? 'Expira hoje'
                                    : `Faltam ${access.daysLeft} dia(s)`}
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`inline-flex items-center text-xs font-semibold ${
                                    client.status === 'blocked' || isBlocked || access.expired
                                      ? 'text-rose-700'
                                      : isExpiring
                                      ? 'text-amber-700'
                                      : client.status === 'trial'
                                      ? 'text-blue-800'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {client.status === 'blocked'
                                    ? 'Bloqueado'
                                    : access.expired
                                    ? 'Expirado'
                                    : client.status === 'trial'
                                    ? 'Experimental'
                                    : 'Activo'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-xs text-slate-500">
                                <div className="flex items-center gap-2 font-mono">
                                  <span
                                    title="Aviso 5 dias antes"
                                    className={
                                      notified5d
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-slate-400'
                                    }
                                  >
                                    D-5 {notified5d ? '✓' : '—'}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span
                                    title="Aviso dia da expiração"
                                    className={
                                      notified0d
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-slate-400'
                                    }
                                  >
                                    D-0 {notified0d ? '✓' : '—'}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickExtendClient(client, 30)}
                                    title="Estender acesso em +30 dias e activar"
                                    className="px-2 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors"
                                  >
                                    +30d
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditClientModal(client)}
                                    title="Editar cliente e datas"
                                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleBlockClient(client)}
                                    title={
                                      client.status === 'blocked'
                                        ? 'Desbloquear cliente'
                                        : 'Bloquear acesso imediatamente'
                                    }
                                    className={`p-1.5 rounded-md transition-colors ${
                                      client.status === 'blocked'
                                        ? 'text-emerald-700 hover:bg-emerald-50'
                                        : 'text-amber-700 hover:bg-amber-50'
                                    }`}
                                  >
                                    {client.status === 'blocked' ? (
                                      <Unlock className="w-4 h-4" />
                                    ) : (
                                      <Lock className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={sendingNoticeClientId === client.id}
                                    onClick={() => handleSendManualClientNotice(client)}
                                    title="Enviar aviso por e-mail externo agora"
                                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-50"
                                  >
                                    {sendingNoticeClientId === client.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <Mail className="w-4 h-4" />
                                    )}
                                  </button>
                                  {canPermanentlyDelete && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteClientId(client.id)}
                                      title="Apagar cliente"
                                      className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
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
                <TablePagination
                  totalItems={filteredClients.length}
                  currentPage={safeClientsPage}
                  pageSize={clientsPageSize}
                  onPageChange={setClientsPage}
                  onPageSizeChange={setClientsPageSize}
                  pageSizeOptions={[25, 50, 100, 200]}
                  itemLabel="clientes"
                  loadedDbCount={clients.length}
                  canLoadMoreDb={Boolean(canLoadMoreClients && onLoadMoreClients)}
                  onLoadMoreDb={onLoadMoreClients}
                  loadMoreDbLabel="Carregar mais clientes (+500)"
                />
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MENU 2: PLANOS & SUBSCRIÇÕES (COM SELECÇÃO DE MENUS)              */}
          {/* ================================================================= */}
          {activeTab === 'plans' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Os menus seleccionados em cada plano são aplicados automaticamente na barra de
                  navegação dos clientes que subscrevem esse plano.
                </p>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {plans.length === 0 && (
                    <button
                      type="button"
                      disabled={seedingPlans}
                      onClick={handleSeedStarterPlans}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
                    >
                      {seedingPlans ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      Carregar Planos Padrão
                    </button>
                  )}
                </div>
              </div>

              <FloatingActionButton
                label="Novo Plano"
                shortLabel="Novo Plano"
                onClick={openNewPlanModal}
                tone="slate"
                environment="admin"
              />

              {plans.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">
                    Nenhum plano configurado ainda
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Crie planos personalizados escolhendo exactamente quais os menus que cada empresa
                    terá disponíveis na plataforma.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <div className="relative min-w-[180px] flex-1 max-w-xs">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={planSearch}
                          onChange={(e) => setPlanSearch(e.target.value)}
                          placeholder="Pesquisar plano..."
                          className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
                        />
                      </div>
                      <select
                        value={planStatusFilter}
                        onChange={(e) =>
                          setPlanStatusFilter(e.target.value as 'all' | 'active' | 'hidden')
                        }
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="all">Todos os planos</option>
                        <option value="active">Activos</option>
                        <option value="hidden">Ocultos</option>
                      </select>
                    </div>
                    <select
                      value={planSortBy}
                      onChange={(e) =>
                        setPlanSortBy(
                          e.target.value as 'price_asc' | 'price_desc' | 'name' | 'duration'
                        )
                      }
                      aria-label="Ordenar planos"
                      className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                    >
                      <option value="price_asc">Ordenar: Preço (menor→maior)</option>
                      <option value="price_desc">Ordenar: Preço (maior→menor)</option>
                      <option value="name">Ordenar: Nome (A→Z)</option>
                      <option value="duration">Ordenar: Duração</option>
                    </select>
                  </div>

                  {filteredPlans.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                      Nenhum plano corresponde aos filtros aplicados.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {filteredPlans.map((p) => {
                    const effectiveMenus =
                      Array.isArray(p.allowedMenus) && p.allowedMenus.length > 0
                        ? p.allowedMenus
                        : CLIENT_MENU_IDS;
                    const menuNames = effectiveMenus
                      .map((id) => MENU_LABEL_MAP.get(id) || id)
                      .join(', ');
                    const effectiveAiEngines = Array.isArray(p.allowedAiEngines)
                      ? p.allowedAiEngines
                      : PLAN_AI_ENGINE_IDS;
                    const aiEngineNames =
                      effectiveAiEngines.length > 0
                        ? effectiveAiEngines
                            .map((id) => AI_ENGINE_LABEL_MAP.get(id) || id)
                            .join(', ')
                        : 'Apenas Modelo Manual (sem IA)';
                    const lexinaEnabled =
                      typeof p.allowLexinaChatbot === 'boolean' ? p.allowLexinaChatbot : true;

                    return (
                      <div
                        key={p.id}
                        className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                          p.highlight ? 'border-slate-900' : 'border-slate-200'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="font-semibold text-slate-900 text-sm">{p.name}</h3>
                                {p.highlight && (
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                                    Recomendado
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                {p.durationDays} dia(s) ·{' '}
                                {p.maxEmployees > 0
                                  ? `até ${p.maxEmployees} trabalhadores`
                                  : 'Trabalhadores ilimitados'}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-semibold ${
                                p.active ? 'text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {p.active ? 'Activo' : 'Oculto'}
                            </span>
                          </div>

                          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                            {formatMoney(p.priceAmount, p.currency)}
                          </p>

                          {p.description && (
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {p.description}
                            </p>
                          )}

                          {/* Included Menus Summary (Clean Unboxed Metadata) */}
                          <div className="pt-2.5 border-t border-slate-100 space-y-1">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              Menus Acessíveis ({effectiveMenus.length}/{CLIENT_MENU_IDS.length})
                            </p>
                            <p className="text-xs text-slate-700 leading-relaxed">{menuNames}</p>
                          </div>

                          {/* Included AI Engines & Lexina Chatbot Summary */}
                          <div className="pt-2.5 border-t border-slate-100 space-y-1">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              IAs ({effectiveAiEngines.length}/{PLAN_AI_ENGINE_IDS.length}) &amp; Chatbot Lexxina
                            </p>
                            <p className="text-xs text-slate-700 leading-relaxed">
                              {aiEngineNames} ·{' '}
                              <span
                                className={
                                  lexinaEnabled
                                    ? 'font-semibold text-emerald-700'
                                    : 'font-medium text-slate-400'
                                }
                              >
                                Chatbot Lexxina: {lexinaEnabled ? 'Incluído' : 'Desactivado'}
                              </span>
                            </p>
                          </div>

                          {p.paypayProductCode && (
                            <p className="text-[11px] font-mono text-slate-400 truncate">
                              Ref. PayPay: {p.paypayProductCode}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => openEditPlanModal(p)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar Permissões
                          </button>

                          {canPermanentlyDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePlanId(p.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md"
                              title="Apagar plano"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* MENU 3: EMISSÃO DE FACTURAS                                       */}
          {/* ================================================================= */}
          {activeTab === 'invoices' && (
            <AdminInvoicingPanel
              currentUserEmail={currentUserEmail}
              currentUserName={currentUserName}
              currentAdminRole={currentAdminRole}
              canPermanentlyDelete={canPermanentlyDelete}
              invoices={invoices}
              clients={clients}
              plans={plans}
              adminSettings={adminSettings}
              billingConfig={billingConfig}
              canLoadMoreInvoices={canLoadMoreInvoices}
              onLoadMoreInvoices={onLoadMoreInvoices}
              initialInvoiceId={jumpInvoiceId}
              onConsumeInitialInvoice={() => setJumpInvoiceId(null)}
              onExternalNotify={onExternalNotify}
            />
          )}

          {/* ================================================================= */}
          {/* MENU 4: PAGAMENTOS & RENOVAÇÕES                                   */}
          {/* ================================================================= */}
          {activeTab === 'payments' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={txSearch}
                        onChange={(e) => setTxSearch(e.target.value)}
                        placeholder="Pesquisar cliente, plano ou referência..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                      />
                    </div>
                    <p className="text-xs text-slate-500 whitespace-nowrap">
                      Total: <strong className="font-mono text-slate-800">{transactions.length}</strong> ·
                      Confirmados:{' '}
                      <strong className="font-mono text-emerald-700">
                        {transactions.filter((t) => t.status === 'paid').length}
                      </strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <button
                      type="button"
                      onClick={handleExportTransactionsCsv}
                      disabled={filteredTransactions.length === 0}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-40"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Exportar CSV
                    </button>
                  </div>
                </div>

                <FloatingActionButton
                  label="Registar Pagamento"
                  shortLabel="Pagamento"
                  onClick={openNewTxModal}
                  environment="admin"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <DateRangeFilter
                    label="Data / Período:"
                    compact
                    from={txDateFrom}
                    to={txDateTo}
                    onFromChange={setTxDateFrom}
                    onToChange={setTxDateTo}
                    onClear={() => {
                      setTxDateFrom('');
                      setTxDateTo('');
                    }}
                  />
                  <select
                    value={txStatusFilter}
                    onChange={(e) =>
                      setTxStatusFilter(e.target.value as 'all' | PaymentTransactionStatus)
                    }
                    className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    <option value="all">Todos os estados</option>
                    <option value="paid">Pago</option>
                    <option value="pending">Pendente</option>
                    <option value="refunded">Reembolsado</option>
                    <option value="failed">Falhado</option>
                  </select>
                  <select
                    value={txMethodFilter}
                    onChange={(e) =>
                      setTxMethodFilter(e.target.value as 'all' | PaymentMethodKind)
                    }
                    className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    <option value="all">Todos os métodos</option>
                    <option value="paypay">PayPay AO</option>
                    <option value="multicaixa_express">Multicaixa Express</option>
                    <option value="transferencia_iban">Transferência IBAN</option>
                    <option value="manual">Manual / Numerário</option>
                  </select>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {filteredTransactions.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <CreditCard className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      {transactions.length === 0
                        ? 'Ainda não existem pagamentos registados'
                        : 'Nenhum pagamento encontrado nesta pesquisa'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Registe recebimentos manuais ou liquide facturas emitidas para actualizar a receita.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                          <SortableTh
                            label="Cliente"
                            sortKey="client"
                            sort={txSort}
                            onSort={(k) => setTxSort((prev) => toggleSortState(prev, k))}
                            className="py-3 px-4"
                          />
                          <SortableTh
                            label="Plano & Período"
                            sortKey="plan"
                            sort={txSort}
                            onSort={(k) => setTxSort((prev) => toggleSortState(prev, k, 'desc'))}
                            className="py-3 px-4"
                          />
                          <SortableTh
                            label="Valor"
                            sortKey="amount"
                            sort={txSort}
                            onSort={(k) => setTxSort((prev) => toggleSortState(prev, k, 'desc'))}
                            className="py-3 px-4"
                          />
                          <SortableTh
                            label="Método / Ref."
                            sortKey="method"
                            sort={txSort}
                            onSort={(k) => setTxSort((prev) => toggleSortState(prev, k))}
                            className="py-3 px-4"
                          />
                          <SortableTh
                            label="Estado"
                            sortKey="status"
                            sort={txSort}
                            onSort={(k) => setTxSort((prev) => toggleSortState(prev, k))}
                            className="py-3 px-4"
                          />
                          <th className="py-3 px-4 text-right">Acções</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {paginatedTransactions.map((tx) => (
                          <tr key={tx.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900">{tx.clientName}</p>
                              <p className="text-slate-500">{tx.clientEmail}</p>
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-medium text-slate-800">{tx.planName}</p>
                              {tx.periodStart && tx.periodEnd && (
                                <p className="text-slate-500 font-mono tabular-nums">
                                  {formatIsoDatePt(tx.periodStart)} →{' '}
                                  {formatIsoDatePt(tx.periodEnd)}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums">
                              {formatMoney(tx.amount, tx.currency)}
                            </td>
                            <td className="py-3 px-4">
                              <p className="text-slate-700">
                                {getPaymentMethodLabel(tx.paymentMethod)}
                              </p>
                              {tx.reference && (
                                <p className="text-[11px] font-mono text-slate-400">
                                  {tx.reference}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`font-semibold ${
                                  tx.status === 'paid'
                                    ? 'text-emerald-700'
                                    : tx.status === 'pending'
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {tx.status === 'paid'
                                  ? 'Pago'
                                  : tx.status === 'pending'
                                  ? 'Pendente'
                                  : tx.status === 'refunded'
                                  ? 'Reembolsado'
                                  : 'Falhado'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditTxModal(tx)}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                                  title="Editar pagamento"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {canPermanentlyDelete && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTxId(tx.id)}
                                    className="p-1.5 text-slate-400 hover:text-rose-700 rounded"
                                    title="Apagar pagamento"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <TablePagination
                  totalItems={filteredTransactions.length}
                  currentPage={safeTxPage}
                  pageSize={txPageSize}
                  onPageChange={setTxPage}
                  onPageSizeChange={setTxPageSize}
                  pageSizeOptions={[25, 50, 100, 200]}
                  itemLabel="pagamentos"
                  loadedDbCount={transactions.length}
                  canLoadMoreDb={Boolean(canLoadMoreTransactions && onLoadMoreTransactions)}
                  onLoadMoreDb={onLoadMoreTransactions}
                  loadMoreDbLabel="Carregar mais pagamentos (+500)"
                />
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MENU 5: RELATÓRIOS FINANCEIROS                                    */}
          {/* ================================================================= */}
          {activeTab === 'financial_reports' && (
            <AdminFinancialReportsPanel
              currentUserEmail={currentUserEmail}
              canPermanentlyDelete={canPermanentlyDelete}
              invoices={invoices}
              transactions={transactions}
              expenses={expenses}
              clients={clients}
              plans={plans}
              adminSettings={adminSettings}
              billingConfig={billingConfig}
              infraConfig={infraConfig}
              canLoadMoreExpenses={canLoadMoreExpenses}
              onLoadMoreExpenses={onLoadMoreExpenses}
              onExternalNotify={onExternalNotify}
            />
          )}

          {/* ================================================================= */}
          {/* MENU 6: CAPACIDADE & FIREBASE                                     */}
          {/* ================================================================= */}
          {activeTab === 'capacity' && (
            <AdminCapacityMonitorPanel
              currentUserEmail={currentUserEmail}
              clients={clients}
              plans={plans}
              infraConfig={infraConfig}
              billingStatus={billingStatus}
              onSelectClient={(client) => {
                if (allowedTabs.includes('clients')) {
                  setActiveTab('clients');
                  openEditClientModal(client);
                }
              }}
              onAuditInfraChange={(summary, details) => {
                void logAdminAuditAction({
                  action: 'settings_updated',
                  category: 'configuracoes',
                  severity: 'warning',
                  targetType: 'platformConfig',
                  targetId: 'infra_plan',
                  targetLabel: 'Infraestrutura & Capacidade',
                  summary,
                  details,
                  actorName: currentUserName,
                  actorEmail: currentUserEmail,
                  actorRole: currentAdminRole,
                });
              }}
              onNotifyToast={(t) => onExternalNotify(t.title, t.body)}
            />
          )}

          {/* ================================================================= */}
          {/* MENU 7: AVISOS AUTOMÁTICOS EXTERNOS (D-5 / D-0)                   */}
          {/* ================================================================= */}
          {activeTab === 'automations' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-slate-900 text-base">
                        Motor de Avisos Externos de Expiração (Gmail)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Detecta automaticamente clientes com 5 dias restantes e clientes cujo plano
                        expira hoje, evitando envios duplicados no mesmo ciclo.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={runningAutoCheck}
                      onClick={handleRunManualAutoCheck}
                      className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0 disabled:opacity-60"
                    >
                      {runningAutoCheck ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Executar &amp; Enviar Agora
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adminSettingsForm.autoNotify5Days}
                        onChange={(e) =>
                          setAdminSettingsForm((prev) => ({
                            ...prev,
                            autoNotify5Days: e.target.checked,
                          }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-slate-900"
                      />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Aviso automático 5 dias antes (D-5)
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Envia lembrete externo por e-mail quando faltam 5 dias ou menos para o fim
                          do período pago.
                        </p>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adminSettingsForm.autoNotifyExpiryDay}
                        onChange={(e) =>
                          setAdminSettingsForm((prev) => ({
                            ...prev,
                            autoNotifyExpiryDay: e.target.checked,
                          }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-slate-900"
                      />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Aviso no dia da expiração (D-0)
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Notifica o cliente por e-mail no dia exacto da expiração antes do bloqueio
                          automático.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Fila Pendente Hoje</h3>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-slate-700 font-medium">Pendentes D-5 (≤ 5 dias)</span>
                      <span className="font-mono font-bold text-amber-700 tabular-nums">
                        {pendingAutoNotifications.due5d.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-slate-700 font-medium">Pendentes Dia 0</span>
                      <span className="font-mono font-bold text-rose-700 tabular-nums">
                        {pendingAutoNotifications.dueDay0.length}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Remetente Oficial:{' '}
                    <strong className="text-slate-800 font-mono">
                      {resolveOfficialCorrespondenceEmail(adminSettings)}
                    </strong>{' '}
                    <span
                      className={
                        billingStatus?.gmailSmtpConfigured || gmailConnected
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700'
                      }
                    >
                      (
                      {billingStatus?.gmailSmtpConfigured
                        ? 'SMTP Directo Activo'
                        : gmailConnected
                        ? 'Gmail OAuth · Reply-To'
                        : 'Configurar SMTP ou Autorizar'}
                      )
                    </span>
                  </p>
                </div>
              </div>

              {/* Editable Email Templates */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-slate-900 text-base">
                      Modelos de E-mail Externo (Editáveis)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Variáveis:{' '}
                      {TEMPLATE_VARS.map((v) => (
                        <code
                          key={v}
                          className="mx-0.5 px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px]"
                        >
                          {v}
                        </code>
                      ))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const def = defaultAdminSettings();
                        setAdminSettingsForm((prev) => ({
                          ...prev,
                          senderName: def.senderName,
                          expiry5DaysSubject: def.expiry5DaysSubject,
                          expiry5DaysBody: def.expiry5DaysBody,
                          expiryDaySubject: def.expiryDaySubject,
                          expiryDayBody: def.expiryDayBody,
                        }));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Repor Padrão
                    </button>
                    <button
                      type="button"
                      disabled={savingAdminSettings}
                      onClick={handleSaveAdminSettings}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
                    >
                      {savingAdminSettings ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Guardar Modelos
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do Remetente nos E-mails
                  </label>
                  <input
                    type="text"
                    value={adminSettingsForm.senderName}
                    onChange={(e) =>
                      setAdminSettingsForm((prev) => ({ ...prev, senderName: e.target.value }))
                    }
                    className="w-full max-w-md px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="space-y-3 p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      1. Aviso com 5 Dias de Antecedência
                    </p>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Assunto
                      </label>
                      <input
                        type="text"
                        value={adminSettingsForm.expiry5DaysSubject}
                        onChange={(e) =>
                          setAdminSettingsForm((prev) => ({
                            ...prev,
                            expiry5DaysSubject: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Mensagem
                      </label>
                      <textarea
                        rows={8}
                        value={adminSettingsForm.expiry5DaysBody}
                        onChange={(e) =>
                          setAdminSettingsForm((prev) => ({
                            ...prev,
                            expiry5DaysBody: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      2. Aviso no Dia da Expiração (Dia 0)
                    </p>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Assunto
                      </label>
                      <input
                        type="text"
                        value={adminSettingsForm.expiryDaySubject}
                        onChange={(e) =>
                          setAdminSettingsForm((prev) => ({
                            ...prev,
                            expiryDaySubject: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Mensagem
                      </label>
                      <textarea
                        rows={8}
                        value={adminSettingsForm.expiryDayBody}
                        onChange={(e) =>
                          setAdminSettingsForm((prev) => ({
                            ...prev,
                            expiryDayBody: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Email Logs */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Histórico de E-mails Externos ({filteredEmailLogs.length})
                    </h3>
                  </div>
                  {emailLogs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px] max-w-xs">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={logsSearch}
                          onChange={(e) => setLogsSearch(e.target.value)}
                          placeholder="Pesquisar destinatário ou assunto..."
                          className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
                        />
                      </div>
                      <select
                        value={logsKindFilter}
                        onChange={(e) =>
                          setLogsKindFilter(e.target.value as 'all' | AdminEmailLog['kind'])
                        }
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="all">Todos os tipos</option>
                        <option value="expiry_5d">Aviso 5 Dias</option>
                        <option value="expiry_day">Dia Expiração</option>
                        <option value="campaign">Campanha</option>
                        <option value="manual_notice">Aviso Manual</option>
                        <option value="validation_test">Teste Validação</option>
                      </select>
                      <select
                        value={logsStatusFilter}
                        onChange={(e) =>
                          setLogsStatusFilter(e.target.value as 'all' | 'sent' | 'failed')
                        }
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="all">Todos os estados</option>
                        <option value="sent">Enviado</option>
                        <option value="failed">Falhou</option>
                      </select>
                      <DateRangeFilter
                        label="Envio:"
                        compact
                        from={logsDateFrom}
                        to={logsDateTo}
                        onFromChange={setLogsDateFrom}
                        onToChange={setLogsDateTo}
                        onClear={() => {
                          setLogsDateFrom('');
                          setLogsDateTo('');
                        }}
                      />
                    </div>
                  )}
                </div>
                {filteredEmailLogs.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-500">
                    {emailLogs.length === 0
                      ? 'Ainda não existem envios registados.'
                      : 'Nenhum envio corresponde aos filtros aplicados.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                          <SortableTh
                            label="Tipo"
                            sortKey="kind"
                            sort={logsSort}
                            onSort={(k) => setLogsSort((prev) => toggleSortState(prev, k))}
                            className="py-2.5 px-4"
                          />
                          <SortableTh
                            label="Destinatário"
                            sortKey="recipient"
                            sort={logsSort}
                            onSort={(k) => setLogsSort((prev) => toggleSortState(prev, k))}
                            className="py-2.5 px-4"
                          />
                          <SortableTh
                            label="Assunto"
                            sortKey="subject"
                            sort={logsSort}
                            onSort={(k) => setLogsSort((prev) => toggleSortState(prev, k))}
                            className="py-2.5 px-4"
                          />
                          <SortableTh
                            label="Canal / Estado"
                            sortKey="status"
                            sort={logsSort}
                            onSort={(k) => setLogsSort((prev) => toggleSortState(prev, k))}
                            className="py-2.5 px-4"
                          />
                          <SortableTh
                            label="Data / Hora"
                            sortKey="sentAt"
                            sort={logsSort}
                            onSort={(k) => setLogsSort((prev) => toggleSortState(prev, k, 'desc'))}
                            className="py-2.5 px-4"
                          />
                          <th className="py-2.5 px-4 text-right">Apagar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {paginatedEmailLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-4 font-medium text-slate-700">
                              {log.kind === 'expiry_5d'
                                ? 'Aviso 5 Dias'
                                : log.kind === 'expiry_day'
                                ? 'Dia Expiração'
                                : log.kind === 'campaign'
                                ? 'Campanha'
                                : log.kind === 'validation_test'
                                ? 'Teste Validação'
                                : 'Aviso Manual'}
                            </td>
                            <td className="py-2.5 px-4">
                              <p className="font-medium text-slate-800">
                                {log.recipientName || '—'}
                              </p>
                              <p className="text-slate-500">{log.recipientEmail}</p>
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 max-w-xs truncate">
                              {log.subject}
                              {log.errorMessage && (
                                <p className="text-[11px] text-rose-600 truncate">
                                  {log.errorMessage}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`font-semibold ${
                                  log.status === 'sent' ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {log.status === 'sent' ? 'Enviado' : 'Falhou'} ·{' '}
                                {log.provider === 'gmail_smtp' ? 'GMAIL SMTP' : 'GMAIL'}
                              </span>
                              {log.senderEmail && (
                                <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                                  De: {log.senderEmail}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">
                              {log.sentAtIso
                                ? new Date(log.sentAtIso).toLocaleString('pt-AO', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })
                                : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              {canPermanentlyDelete ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLogId(log.id)}
                                  className="p-1 text-slate-400 hover:text-rose-700 rounded"
                                  title="Apagar registo"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-300">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <TablePagination
                  totalItems={filteredEmailLogs.length}
                  currentPage={safeLogsPage}
                  pageSize={logsPageSize}
                  onPageChange={setLogsPage}
                  onPageSizeChange={setLogsPageSize}
                  pageSizeOptions={[25, 50, 100]}
                  itemLabel="envios"
                  loadedDbCount={emailLogs.length}
                  canLoadMoreDb={Boolean(canLoadMoreEmailLogs && onLoadMoreEmailLogs)}
                  onLoadMoreDb={onLoadMoreEmailLogs}
                  loadMoreDbLabel="Carregar mais registos (+300)"
                />
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MENU 8: CAMPANHAS EXTERNAS EM MASSA                               */}
          {/* ================================================================= */}
          {activeTab === 'campaigns' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Crie comunicados personalizados por segmento de clientes e envie directamente via
                  Gmail externo.
                </p>
              </div>

              <FloatingActionButton
                label="Nova Campanha"
                shortLabel="Campanha"
                onClick={openNewCampaignModal}
                tone="slate"
                environment="admin"
              />

              {campaigns.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <Megaphone className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">
                    Nenhuma campanha criada ainda
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Envie novidades sobre a plataforma ou condições de renovação para todos os
                    clientes ou segmentos específicos.
                  </p>
                  <button
                    type="button"
                    onClick={openNewCampaignModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Criar Primeira Campanha
                  </button>
                </div>
              ) : (
                <>
                  <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <div className="relative min-w-[180px] flex-1 max-w-xs">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={campSearch}
                          onChange={(e) => setCampSearch(e.target.value)}
                          placeholder="Pesquisar campanha..."
                          className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
                        />
                      </div>
                      <select
                        value={campStatusFilter}
                        onChange={(e) =>
                          setCampStatusFilter(e.target.value as 'all' | EmailCampaign['status'])
                        }
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="all">Todos os estados</option>
                        <option value="sent">Enviada</option>
                        <option value="partial">Envio Parcial</option>
                        <option value="draft">Rascunho</option>
                      </select>
                      <DateRangeFilter
                        label="Envio:"
                        compact
                        from={campDateFrom}
                        to={campDateTo}
                        onFromChange={setCampDateFrom}
                        onToChange={setCampDateTo}
                        onClear={() => {
                          setCampDateFrom('');
                          setCampDateTo('');
                        }}
                      />
                    </div>
                    <select
                      value={campSortBy}
                      onChange={(e) =>
                        setCampSortBy(e.target.value as 'recent' | 'oldest' | 'title')
                      }
                      aria-label="Ordenar campanhas"
                      className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                    >
                      <option value="recent">Ordenar: Mais recentes</option>
                      <option value="oldest">Ordenar: Mais antigas</option>
                      <option value="title">Ordenar: Título (A→Z)</option>
                    </select>
                  </div>

                  {filteredCampaigns.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                      Nenhuma campanha corresponde aos filtros aplicados.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredCampaigns.map((camp) => {
                    const audienceLabel =
                      camp.audience === 'all'
                        ? 'Todos os Clientes'
                        : camp.audience === 'active'
                        ? 'Apenas Activos'
                        : camp.audience === 'expiring_5d'
                        ? 'A Expirar (≤ 5d)'
                        : camp.audience === 'expired_blocked'
                        ? 'Expirados / Bloqueados'
                        : `Manual (${camp.customRecipientEmails.length})`;
                    return (
                      <div
                        key={camp.id}
                        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-semibold text-slate-900 text-sm">{camp.title}</h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Segmento:{' '}
                                <strong className="text-slate-700">{audienceLabel}</strong>
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-semibold ${
                                camp.status === 'sent'
                                  ? 'text-emerald-700'
                                  : camp.status === 'partial'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {camp.status === 'sent'
                                ? 'Enviada'
                                : camp.status === 'partial'
                                ? 'Envio Parcial'
                                : 'Rascunho'}
                            </span>
                          </div>

                          <p className="text-xs font-medium text-slate-800">
                            Assunto: {camp.subject}
                          </p>
                          <p className="text-xs text-slate-500 line-clamp-3 whitespace-pre-line">
                            {camp.bodyText}
                          </p>

                          {camp.lastSentAtIso && (
                            <p className="text-[11px] text-slate-400 font-mono">
                              Último envio:{' '}
                              {new Date(camp.lastSentAtIso).toLocaleString('pt-AO', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}{' '}
                              · {camp.sentCount} enviado(s)
                              {camp.failedCount > 0 ? `, ${camp.failedCount} falha(s)` : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditCampaignModal(camp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateCampaign(camp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Duplicar
                            </button>
                            <button
                              type="button"
                              disabled={sendingCampaignId === camp.id}
                              onClick={() => {
                                const recipients = resolveCampaignRecipients(
                                  camp.audience,
                                  camp.customRecipientEmails,
                                  ''
                                );
                                void executeSendCampaign(
                                  camp.id,
                                  camp.subject,
                                  camp.bodyText,
                                  recipients
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-50"
                            >
                              {sendingCampaignId === camp.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              Enviar
                            </button>
                          </div>

                          {canPermanentlyDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCampaignId(camp.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md"
                              title="Apagar campanha"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* MENU 9: SUPORTE & TICKETS (FORNECEDOR ↔ CLIENTES)                 */}
          {/* ================================================================= */}
          {activeTab === 'support' && (
            <AdminSupportPanel
              tickets={supportTickets}
              platformAdmins={platformAdmins}
              clients={clients}
              currentUserEmail={currentUserEmail}
              currentUserName={currentUserName}
              currentAdminRole={currentAdminRole}
              isSuperAdmin={isSuperAdmin}
              canPermanentlyDelete={canPermanentlyDelete}
              canLoadMore={canLoadMoreSupportTickets}
              onLoadMore={onLoadMoreSupportTickets}
              initialTicketId={jumpTicketId}
              onConsumeInitialTicket={() => setJumpTicketId(null)}
              onOpenClientByKey={(clientId) => handleAlertJump({ tab: 'clients', clientId })}
              onNotifyToast={(t) => onExternalNotify(t.title, t.body)}
            />
          )}

          {/* ================================================================= */}
          {/* MENU 10: AUDITORIA ADMINISTRATIVA IMUTÁVEL                        */}
          {/* ================================================================= */}
          {activeTab === 'audit' && (
            <AdminAuditLogPanel
              logs={auditLogs}
              canLoadMore={canLoadMoreAuditLogs}
              onLoadMore={onLoadMoreAuditLogs}
            />
          )}

          {/* ================================================================= */}
          {/* MENU 11: CONFIGURAÇÕES DO AMBIENTE ADMIN                          */}
          {/* ================================================================= */}
          {activeTab === 'settings' && (
            <AdminSettingsPanel
              currentUserEmail={currentUserEmail}
              currentUserName={currentUserName}
              currentAdminRole={currentAdminRole}
              isSuperAdmin={isSuperAdmin}
              isPlatformOwner={platformHierarchy.isPlatformOwner}
              canPermanentlyDelete={canPermanentlyDelete}
              platformAdmins={platformAdmins}
              adminSettings={adminSettings}
              billingConfig={billingConfig}
              billingStatus={billingStatus}
              checkingBillingStatus={checkingBillingStatus}
              gmailConnected={gmailConnected}
              connectingGmail={connectingGmail}
              pushPermission={pushPermission}
              pushEnabled={pushEnabled}
              onRefreshBillingStatus={() => void loadBillingStatus()}
              onConnectGmail={() => void handleConnectGmail()}
              onDisconnectGmail={handleDisconnectGmail}
              onToggleExternalPush={onToggleExternalPush}
              onExternalNotify={onExternalNotify}
            />
          )}
        </main>

        <footer className="no-print border-t border-slate-200/80 bg-white px-4 sm:px-7 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-700">
            Lexylabora · Consola Administrativa
          </span>
          <span>Multimetas, Lda · 2026</span>
        </footer>
      </div>

      {/* ===================================================================== */}
      {/* MODAL: CREATE / EDIT CLIENT SUBSCRIPTION                              */}
      {/* ===================================================================== */}
      {clientModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveClient}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-slate-900 text-lg">
                  {editingClient ? 'Editar Subscrição do Cliente' : 'Conceder Acesso a Novo Cliente'}
                </h2>
                <p className="text-xs text-slate-500">
                  Defina o plano (e respectivos menus) e o período de validade do acesso.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              {clientFormError && (
                <p className="text-xs font-medium text-rose-700">{clientFormError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    E-mail do Cliente *
                  </label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingClient)}
                    value={clientForm.email}
                    onChange={(e) => setClientForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="cliente@empresa.ao"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nome do Responsável *
                  </label>
                  <input
                    type="text"
                    required
                    value={clientForm.clientName}
                    onChange={(e) => setClientForm((p) => ({ ...p, clientName: e.target.value }))}
                    placeholder="Ex.: Ana Paula"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Empresa</label>
                  <input
                    type="text"
                    value={clientForm.companyName}
                    onChange={(e) => setClientForm((p) => ({ ...p, companyName: e.target.value }))}
                    placeholder="Ex.: Grupo Horizonte, Lda."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={clientForm.phone}
                    onChange={(e) => setClientForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+244 923 ..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Plano Pré-definido
                  </label>
                  <select
                    value={clientForm.planId}
                    onChange={(e) => handleSelectPlanInClientForm(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Personalizado</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.durationDays}d)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nome do Plano</label>
                  <input
                    type="text"
                    required
                    value={clientForm.planName}
                    onChange={(e) => setClientForm((p) => ({ ...p, planName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={clientForm.status}
                    onChange={(e) =>
                      setClientForm((p) => ({
                        ...p,
                        status: e.target.value as ClientSubscriptionStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="active">Activo (Pago)</option>
                    <option value="trial">Experimental (Teste)</option>
                    <option value="expired">Expirado</option>
                    <option value="blocked">Bloqueado</option>
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <CalendarClock className="w-4 h-4 text-slate-700" />
                    Período de Acesso Limitado
                  </span>
                  <span className="text-[11px] text-slate-500">Extensão rápida:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => handleApplyDurationPreset(preset.days)}
                      className="px-2.5 py-1 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-md"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Data de Início</label>
                    <input
                      type="date"
                      required
                      value={clientForm.startsAt}
                      onChange={(e) => setClientForm((p) => ({ ...p, startsAt: e.target.value }))}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Data de Expiração
                    </label>
                    <input
                      type="date"
                      required
                      value={clientForm.expiresAt}
                      onChange={(e) => setClientForm((p) => ({ ...p, expiresAt: e.target.value }))}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Valor</label>
                  <NumericInput
                    min={0}
                    allowDecimals
                    value={clientForm.priceAmount}
                    onValueChange={(next) =>
                      setClientForm((p) => ({ ...p, priceAmount: Math.max(0, next) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Moeda</label>
                  <select
                    value={clientForm.currency}
                    onChange={(e) =>
                      setClientForm((p) => ({ ...p, currency: e.target.value as BillingCurrency }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="AOA">AOA (Kwanzas)</option>
                    <option value="USD">USD (Dólares)</option>
                    <option value="EUR">EUR (Euros)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Método de Pagamento
                  </label>
                  <select
                    value={clientForm.paymentMethod}
                    onChange={(e) =>
                      setClientForm((p) => ({
                        ...p,
                        paymentMethod: e.target.value as PaymentMethodKind,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="paypay">PayPay AO</option>
                    <option value="multicaixa_express">Multicaixa Express</option>
                    <option value="transferencia_iban">Transferência IBAN</option>
                    <option value="referencia_bancaria">Referência Bancária</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clientForm.autoRenew}
                  onChange={(e) => setClientForm((p) => ({ ...p, autoRenew: e.target.checked }))}
                  className="rounded border-slate-300 text-slate-900"
                />
                <span className="font-medium text-slate-700">
                  Subscrição com renovação automática activa
                </span>
              </label>

              {clientForm.status === 'blocked' && (
                <div>
                  <label className="block font-semibold text-rose-700 mb-1">
                    Motivo do Bloqueio (mostrado ao cliente)
                  </label>
                  <input
                    type="text"
                    value={clientForm.blockReason}
                    onChange={(e) => setClientForm((p) => ({ ...p, blockReason: e.target.value }))}
                    placeholder="Ex.: Falta de regularização da factura mensal."
                    className="w-full px-3 py-2 text-sm border border-rose-200 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notas Internas</label>
                <textarea
                  rows={2}
                  value={clientForm.notes}
                  onChange={(e) => setClientForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingClient}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
              >
                {savingClient ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                {editingClient ? 'Guardar Alterações' : 'Conceder Acesso'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CREATE / EDIT PLAN (WITH ALLOWED MENUS PICKER)                 */}
      {/* ===================================================================== */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePlan}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-slate-900 text-lg">
                  {editingPlan ? 'Editar Plano de Subscrição' : 'Novo Plano de Subscrição'}
                </h2>
                <p className="text-xs text-slate-500">
                  Configure os limites e seleccione os menus acessíveis para os clientes deste plano.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {planFormError && (
                <p className="text-xs font-medium text-rose-700">{planFormError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nome do Plano *
                  </label>
                  <input
                    type="text"
                    required
                    value={planForm.name}
                    onChange={(e) => setPlanForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Ex.: Profissional Mensal"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Descrição</label>
                  <input
                    type="text"
                    value={planForm.description}
                    onChange={(e) => setPlanForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Ideal para PMEs e departamentos de RH"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Preço</label>
                  <NumericInput
                    min={0}
                    allowDecimals
                    value={planForm.priceAmount}
                    onValueChange={(next) =>
                      setPlanForm((p) => ({ ...p, priceAmount: Math.max(0, next) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Moeda</label>
                  <select
                    value={planForm.currency}
                    onChange={(e) =>
                      setPlanForm((p) => ({ ...p, currency: e.target.value as BillingCurrency }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="AOA">AOA</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Duração (dias)</label>
                  <NumericInput
                    min={1}
                    max={3650}
                    allowDecimals={false}
                    value={planForm.durationDays}
                    onValueChange={(next) =>
                      setPlanForm((p) => ({ ...p, durationDays: Math.max(1, Math.min(3650, Math.floor(next))) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Limite Trabalhadores (0 = ilimitado)
                  </label>
                  <NumericInput
                    min={0}
                    allowDecimals={false}
                    value={planForm.maxEmployees}
                    onValueChange={(next) =>
                      setPlanForm((p) => ({ ...p, maxEmployees: Math.max(0, Math.floor(next)) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Código Produto PayPay (opcional)
                  </label>
                  <input
                    type="text"
                    value={planForm.paypayProductCode}
                    onChange={(e) =>
                      setPlanForm((p) => ({ ...p, paypayProductCode: e.target.value }))
                    }
                    placeholder="Ex.: LEX_PRO_30D"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              {/* Allowed Menus Picker */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 text-xs">
                      Menus Acessíveis neste Plano ({planForm.allowedMenus.length}/
                      {CLIENT_MENU_IDS.length})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Apenas os menus marcados abaixo ficarão disponíveis na aplicação dos clientes
                      com este plano.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPlanForm((p) => ({ ...p, allowedMenus: [...CLIENT_MENU_IDS] }))
                      }
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPlanForm((p) => ({
                          ...p,
                          allowedMenus: ['inicio', 'base_dados', 'advertencias', 'definicoes'],
                        }))
                      }
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                    >
                      Essencial RH
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPlanForm((p) => ({
                          ...p,
                          allowedMenus: [
                            'inicio',
                            'base_dados',
                            'advertencias',
                            'processos',
                            'fecho_contas',
                            'definicoes',
                          ],
                        }))
                      }
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                    >
                      Disciplinar
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlanForm((p) => ({ ...p, allowedMenus: [] }))}
                      className="px-2 py-1 text-[11px] font-medium text-slate-500 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CLIENT_MENU_CATALOG.map((menu) => {
                    const checked = planForm.allowedMenus.includes(menu.id);
                    return (
                      <label
                        key={menu.id}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-white border-slate-900'
                            : 'bg-white/60 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePlanAllowedMenu(menu.id)}
                          className="mt-0.5 rounded border-slate-300 text-slate-900"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">{menu.label}</p>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            {menu.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Allowed AI Engines & Lexina Chatbot Picker */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 text-xs">
                      Motores de IA &amp; Chatbot Lexxina ({planForm.allowedAiEngines.length}/
                      {PLAN_AI_ENGINE_IDS.length})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Seleccione quais os motores de IA e se o assistente flutuante Chatbot Lexxina
                      ficará disponível neste plano. O modelo manual estruturado mantém-se sempre acessível.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPlanForm((p) => ({
                          ...p,
                          allowedAiEngines: [...PLAN_AI_ENGINE_IDS],
                          allowLexinaChatbot: true,
                        }))
                      }
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                    >
                      Todas + Lexxina
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPlanForm((p) => ({
                          ...p,
                          allowedAiEngines: ['offline'],
                        }))
                      }
                      className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                    >
                      Apenas Offline
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPlanForm((p) => ({
                          ...p,
                          allowedAiEngines: [],
                          allowLexinaChatbot: false,
                        }))
                      }
                      className="px-2 py-1 text-[11px] font-medium text-slate-500 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                    >
                      Sem IA
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {PLAN_AI_ENGINE_CATALOG.map((engine) => {
                    const checked = planForm.allowedAiEngines.includes(engine.id);
                    return (
                      <label
                        key={engine.id}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-white border-slate-900'
                            : 'bg-white/60 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePlanAllowedAiEngine(engine.id)}
                          className="mt-0.5 rounded border-slate-300 text-slate-900"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">{engine.label}</p>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            {engine.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                    planForm.allowLexinaChatbot
                      ? 'bg-white border-blue-900'
                      : 'bg-white/60 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={planForm.allowLexinaChatbot}
                    onChange={(e) =>
                      setPlanForm((p) => ({ ...p, allowLexinaChatbot: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-slate-300 text-blue-900"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      Permitir Chatbot Lexxina (Assistente Jurídico Flutuante)
                    </p>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Activa o botão flutuante da Lexxina e as definições do assistente para o
                      cliente (utilizando apenas os motores de IA autorizados acima).
                    </p>
                  </div>
                </label>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Funcionalidades Incluídas (uma por linha)
                </label>
                <textarea
                  rows={3}
                  value={planForm.featuresText}
                  onChange={(e) => setPlanForm((p) => ({ ...p, featuresText: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex items-center gap-5">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={planForm.active}
                    onChange={(e) => setPlanForm((p) => ({ ...p, active: e.target.checked }))}
                    className="rounded border-slate-300 text-slate-900"
                  />
                  <span className="font-medium text-slate-700">Plano activo e visível</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={planForm.highlight}
                    onChange={(e) => setPlanForm((p) => ({ ...p, highlight: e.target.checked }))}
                    className="rounded border-slate-300 text-slate-900"
                  />
                  <span className="font-medium text-slate-700">Destacar como Recomendado</span>
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPlan}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
              >
                {savingPlan ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                Guardar Plano
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CREATE / EDIT / SEND MASS CAMPAIGN                             */}
      {/* ===================================================================== */}
      {campaignModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-slate-900 text-lg">
                  {editingCampaign ? 'Editar Campanha Externa' : 'Nova Campanha Externa'}
                </h2>
                <p className="text-xs text-slate-500">
                  Destinatários seleccionados neste segmento:{' '}
                  <strong className="text-slate-900 font-mono">
                    {previewCampaignRecipients.length}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCampaignModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              {campaignFormError && (
                <p className="text-xs font-medium text-rose-700">{campaignFormError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Título Interno *
                  </label>
                  <input
                    type="text"
                    value={campaignForm.title}
                    onChange={(e) => setCampaignForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Ex.: Promoção Trimestral"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Segmento de Destinatários
                  </label>
                  <select
                    value={campaignForm.audience}
                    onChange={(e) =>
                      setCampaignForm((p) => ({
                        ...p,
                        audience: e.target.value as EmailCampaignAudience,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">Todos os Clientes ({clients.length})</option>
                    <option value="active">Apenas Activos / Em Teste ({metrics.activeCount})</option>
                    <option value="expiring_5d">
                      A Expirar em ≤ 5 dias ({metrics.expiringSoonCount})
                    </option>
                    <option value="expired_blocked">
                      Expirados ou Bloqueados ({metrics.blockedOrExpiredCount})
                    </option>
                    <option value="custom">Selecção Manual</option>
                  </select>
                </div>
              </div>

              {campaignForm.audience === 'custom' && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <p className="font-semibold text-slate-800">Escolher clientes manualmente:</p>
                  <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {clients.map((c) => {
                      const checked = campaignForm.selectedClientEmails.includes(c.email);
                      return (
                        <label
                          key={c.id}
                          className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setCampaignForm((prev) => ({
                                ...prev,
                                selectedClientEmails: e.target.checked
                                  ? [...prev.selectedClientEmails, c.email]
                                  : prev.selectedClientEmails.filter((em) => em !== c.email),
                              }))
                            }
                            className="rounded border-slate-300 text-slate-900"
                          />
                          <span className="truncate">
                            {c.clientName} ({c.email})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">
                      E-mails adicionais (separados por vírgula ou espaço)
                    </label>
                    <input
                      type="text"
                      value={campaignForm.extraEmailsRaw}
                      onChange={(e) =>
                        setCampaignForm((p) => ({ ...p, extraEmailsRaw: e.target.value }))
                      }
                      placeholder="lead1@empresa.ao, lead2@empresa.ao"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Assunto do E-mail *
                </label>
                <input
                  type="text"
                  value={campaignForm.subject}
                  onChange={(e) => setCampaignForm((p) => ({ ...p, subject: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="font-semibold text-slate-700">Conteúdo da Mensagem *</label>
                  <div className="flex flex-wrap gap-1">
                    {TEMPLATE_VARS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          setCampaignForm((p) => ({ ...p, bodyText: `${p.bodyText} ${v}` }))
                        }
                        className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={8}
                  value={campaignForm.bodyText}
                  onChange={(e) => setCampaignForm((p) => ({ ...p, bodyText: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Pré-visualização ({sampleRecipient.clientName} · {sampleRecipient.email})
                </p>
                <p className="text-xs font-bold text-slate-900">
                  {interpolateClientTemplate(
                    campaignForm.subject,
                    sampleRecipient,
                    billingConfig.platformDomain
                  )}
                </p>
                <p className="text-xs text-slate-600 whitespace-pre-line">
                  {interpolateClientTemplate(
                    campaignForm.bodyText,
                    sampleRecipient,
                    billingConfig.platformDomain
                  )}
                </p>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCampaignModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingCampaign || sendingCampaignId !== null}
                onClick={() => void handleSaveAndSendCampaign(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                Guardar Rascunho
              </button>
              <button
                type="button"
                disabled={
                  savingCampaign ||
                  sendingCampaignId !== null ||
                  previewCampaignRecipients.length === 0
                }
                onClick={() => void handleSaveAndSendCampaign(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
              >
                {sendingCampaignId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Enviar para {previewCampaignRecipients.length} Destinatário(s)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CREATE / EDIT PAYMENT TRANSACTION                              */}
      {/* ===================================================================== */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveTx}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-8"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display font-bold text-slate-900 text-lg">
                {editingTx ? 'Editar Pagamento' : 'Registar Pagamento de Subscrição'}
              </h2>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {txFormError && <p className="text-xs font-medium text-rose-700">{txFormError}</p>}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                <select
                  required
                  value={txForm.clientKey}
                  onChange={(e) => {
                    const c = clients.find((item) => item.id === e.target.value);
                    setTxForm((p) => ({
                      ...p,
                      clientKey: e.target.value,
                      planName: c?.planName || p.planName,
                      amount: c?.priceAmount || p.amount,
                      currency: c?.currency || p.currency,
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Seleccione o cliente...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.clientName} ({c.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Plano</label>
                  <select
                    value={txForm.planId}
                    onChange={(e) => {
                      const pl = plans.find((item) => item.id === e.target.value);
                      if (!pl) {
                        setTxForm((p) => ({ ...p, planId: '' }));
                        return;
                      }
                      setTxForm((p) => ({
                        ...p,
                        planId: pl.id,
                        planName: pl.name,
                        amount: pl.priceAmount,
                        currency: pl.currency,
                        periodEnd: addDaysToIso(p.periodStart || todayLocalIso(), pl.durationDays),
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Personalizado</option>
                    {plans.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name} ({pl.durationDays}d)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={txForm.status}
                    onChange={(e) =>
                      setTxForm((p) => ({
                        ...p,
                        status: e.target.value as PaymentTransactionStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="paid">Pago (Confirmado)</option>
                    <option value="pending">Pendente</option>
                    <option value="failed">Falhado</option>
                    <option value="refunded">Reembolsado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Valor</label>
                  <NumericInput
                    min={0}
                    allowDecimals
                    value={txForm.amount}
                    onValueChange={(next) =>
                      setTxForm((p) => ({ ...p, amount: Math.max(0, next) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Moeda</label>
                  <select
                    value={txForm.currency}
                    onChange={(e) =>
                      setTxForm((p) => ({ ...p, currency: e.target.value as BillingCurrency }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="AOA">AOA</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Método</label>
                  <select
                    value={txForm.paymentMethod}
                    onChange={(e) =>
                      setTxForm((p) => ({
                        ...p,
                        paymentMethod: e.target.value as PaymentMethodKind,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="paypay">PayPay AO</option>
                    <option value="multicaixa_express">Multicaixa Express</option>
                    <option value="transferencia_iban">IBAN</option>
                    <option value="referencia_bancaria">Referência</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Início do Período
                  </label>
                  <input
                    type="date"
                    value={txForm.periodStart}
                    onChange={(e) => setTxForm((p) => ({ ...p, periodStart: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nova Data de Expiração
                  </label>
                  <input
                    type="date"
                    value={txForm.periodEnd}
                    onChange={(e) => setTxForm((p) => ({ ...p, periodEnd: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Referência / Comprovativo
                </label>
                <input
                  type="text"
                  value={txForm.reference}
                  onChange={(e) => setTxForm((p) => ({ ...p, reference: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>

              {txForm.status === 'paid' && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={txForm.autoExtendClient}
                    onChange={(e) =>
                      setTxForm((p) => ({ ...p, autoExtendClient: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-emerald-400 text-emerald-700"
                  />
                  <span className="text-emerald-950 font-medium">
                    Renovar e desbloquear automaticamente o acesso do cliente até{' '}
                    <strong className="font-mono">{formatIsoDatePt(txForm.periodEnd)}</strong>
                  </span>
                </label>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notas</label>
                <textarea
                  rows={2}
                  value={txForm.notes}
                  onChange={(e) => setTxForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingTx}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
              >
                {savingTx ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                Guardar Pagamento
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(
          confirmDeleteClientId ||
            confirmDeletePlanId ||
            confirmDeleteTxId ||
            confirmDeleteLogId ||
            confirmDeleteCampaignId
        )}
        title="Confirmar Eliminação"
        message={(() => {
          if (confirmDeleteClientId) {
            const c = clients.find((item) => item.id === confirmDeleteClientId);
            return `Tem a certeza de que pretende apagar permanentemente a empresa "${c?.companyName || c?.clientName || ''}"?`;
          }
          if (confirmDeletePlanId) {
            const p = plans.find((item) => item.id === confirmDeletePlanId);
            return `Tem a certeza de que pretende apagar o plano "${p?.name || ''}"?`;
          }
          if (confirmDeleteTxId) {
            return 'Tem a certeza de que pretende apagar este registo de pagamento?';
          }
          if (confirmDeleteLogId) {
            return 'Tem a certeza de que pretende apagar este registo de envio de e-mail?';
          }
          const camp = campaigns.find((item) => item.id === confirmDeleteCampaignId);
          return `Tem a certeza de que pretende apagar a campanha "${camp?.title || ''}"?`;
        })()}
        confirmLabel="Confirmar"
        onCancel={() => {
          setConfirmDeleteClientId(null);
          setConfirmDeletePlanId(null);
          setConfirmDeleteTxId(null);
          setConfirmDeleteLogId(null);
          setConfirmDeleteCampaignId(null);
        }}
        onConfirm={() => {
          if (confirmDeleteClientId) {
            const c = clients.find((item) => item.id === confirmDeleteClientId);
            if (c) void handleDeleteClient(c);
            setConfirmDeleteClientId(null);
            return;
          }
          if (confirmDeletePlanId) {
            void handleDeletePlan(confirmDeletePlanId);
            setConfirmDeletePlanId(null);
            return;
          }
          if (confirmDeleteTxId) {
            void handleDeleteTx(confirmDeleteTxId);
            setConfirmDeleteTxId(null);
            return;
          }
          if (confirmDeleteLogId) {
            void handleDeleteLog(confirmDeleteLogId);
            setConfirmDeleteLogId(null);
            return;
          }
          if (confirmDeleteCampaignId) {
            void handleDeleteCampaign(confirmDeleteCampaignId);
            setConfirmDeleteCampaignId(null);
          }
        }}
      />
    </div>
  );
}
