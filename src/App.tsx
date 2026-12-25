import React, { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { subscribeWithIndexFallback } from './utils/firestoreQueryHelper';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Compass,
  CreditCard,
  Crown,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogOut,
  Menu,
  Scale,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  getCachedGmailToken,
  getCachedWorkspaceToken,
  OperationType,
  readRememberSessionPreference,
  reportFirestoreError,
  signOutAndClearToken,
} from './firebase';
import {
  PLAN_AI_ENGINE_IDS,
  safeEmailKey,
  type AdminAuditLog,
  type AdminEmailLog,
  type AdminExpense,
  type AdminInvoice,
  type AppLanguage,
  WORKER_FEEDBACK_KIND_LABELS,
  WORKER_PERSONAL_DOC_CATEGORY_LABELS,
  WORKER_REQUEST_TYPE_CATALOG,
  WORKER_SUPPORT_CATEGORY_LABELS,
  type AttendanceRecord,
  type ClientMenuId,
  type ClientSubscription,
  type CompanySettings,
  type CongratsConfigRecord,
  type CongratsLogRecord,
  type ConvocationSignatureTicket,
  type DisciplinaryProcess,
  type DocumentSignatory,
  type EmailCampaign,
  type Employee,
  type EphemerisActionRecord,
  type EphemerisDefinitionRecord,
  type FinalSettlementRecord,
  type HrDocumentRecord,
  type LegislationSource,
  type NavSection,
  type PaymentTransaction,
  type PlanAiEngineId,
  type PlatformAdminMember,
  type PlatformAdminSettings,
  type PlatformBillingPublicConfig,
  type PlatformInfraConfig,
  type PlatformOwnerDoc,
  type ProcessFollowUp,
  type SalesTargetRecord,
  type SensitiveApprovalRecord,
  type SubscriptionPlan,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketOrigin,
  type TeamMember,
  type WarningRecord,
  type WarningSignatureTicket,
  type WorkerFeedbackRecord,
  type WorkerPersonalDocRecord,
  type WorkerPortalProfile,
  type WorkerRequestRecord,
  type WorkerSupportTicket,
  type WorkerTaskRecord,
  type WorkspaceBackupRecord,
  type WorkspaceIdentityRecord,
  type WorkspaceOwnerRecord,
} from './types';
import {
  hasUnreadClientReplyForAdmin,
  hasUnreadSupplierReply,
} from './utils/workerSupportService';
import { defaultPlatformInfraConfig } from './utils/platformCapacity';
import {
  addDaysToIso,
  daysUntilExpiry,
  defaultAdminSettings,
  defaultBillingPublicConfig,
  ensureAdminGmailToken,
  fetchCorrespondenceEmailStatus,
  formatIsoDatePt,
  formatMoney,
  getEffectiveClientAccess,
  interpolateClientTemplate,
  OFFICIAL_CORRESPONDENCE_EMAIL,
  resolveOfficialCorrespondenceEmail,
  sendAdminGmail,
  todayLocalIso,
} from './utils/adminApi';
import { ActionFeedbackStack, inferFeedbackSeverity } from './components/ActionFeedbackStack';
import { ClientPlanModal } from './components/ClientPlanModal';
import { ClientSupportModal } from './components/ClientSupportModal';
import { AppUpdateModal } from './components/AppUpdateModal';
import { PlanAccessContext } from './components/PlanAccessContext';
import { SubscriptionBlockedGate } from './components/SubscriptionBlockedGate';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { SignatoriesProvider } from './hooks/SignatoriesContext';
import { setEnforcedPlanAiEngines } from './utils/api';
import {
  formatElectronicSignatureDeclaration,
  type ExportDocumentOptions,
} from './utils/documentExport';
import { I18N } from './utils/i18n';
import { defaultCompanySettings, todayIso } from './utils/lgtData';
import {
  clearPushInviteDismissal,
  computeComplianceAlerts,
  dispatchBrowserPushNotification,
  getPushPermissionState,
  LEXLABORA_LOGO_URL,
  readNotifiedFingerprints,
  readPushPreference,
  readReadAlertIds,
  readSeenWorkspaceEntities,
  requestBrowserPushPermission,
  subscribeNotificationPermissionChange,
  subscribeBrowserToWebPush,
  unsubscribeBrowserFromWebPush,
  updateClientAppBadge,
  writeNotifiedFingerprints,
  writePushPreference,
  writeReadAlertIds,
  writeSeenWorkspaceEntities,
  type ComplianceAlert,
  type PushPermissionState,
  type ToastItem,
} from './utils/notificationEngine';
import { setActiveLegislationSources } from './utils/legislationStore';
import { syncLexinaAgentConfigFromWorkspaceJson } from './utils/lexinaAgentConfig';
import { isCustomSmtpActive, setActiveClientEmailWorkspace } from './utils/clientEmailConfig';
import {
  evaluateCongratulations,
  executeCongratulationDispatch,
  resolveCongratsConfig,
} from './utils/congratsEngine';
import {
  applyThemeToDocument,
  readStoredTheme,
  saveStoredTheme,
  type ThemeConfig,
} from './utils/theme';
import {
  readLexinaConfig,
  saveLexinaConfig,
  type LexinaEngineConfig,
} from './utils/lexinaConfig';
import { AuthPanel, EmailVerificationGate } from './components/AuthPanel';
import { AdminPWAInstallButton } from './components/AdminPWAInstallButton';
import { AppRefreshButton } from './components/AppRefreshButton';
import { LanguageSwitcherButton } from './components/LanguageSwitcherButton';
import { useAppLanguage } from './utils/appLanguage';
import { DashboardView } from './components/DashboardView';
import { DevicePermissionsModal } from './components/DevicePermissionsModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InstructorFirstLoginGate } from './components/InstructorFirstLoginGate';
import { NotificationCenter } from './components/NotificationCenter';
import { NotificationPermissionPromptBanner } from './components/NotificationPermissionPromptBanner';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  SendSignedCopyModal,
  type SendSignedCopyModalProps,
} from './components/SendSignedCopyModal';
import type { SettingsTab } from './components/SettingsView';
import type { HubTab } from './components/WorkerHubView';
import { ThemePopoverButton } from './components/ThemeSelector';
import { TwoFactorEmailGate } from './components/TwoFactorEmailGate';
import { hasCompletedPermissionsOnboarding } from './utils/devicePermissions';
import {
  applyEnvironmentHeadMetadata,
  enforceStandaloneEnvironmentUrl,
  getEffectiveEnvironment,
  getLockedStandaloneEnvironment,
  isStandalonePwa,
} from './utils/pwaIsolation';
import { resolveWorkspaceHierarchy, sanitizeAllowedMenus } from './utils/teamAccess';
import {
  collectFullWorkspaceBackupSource,
  computeSha256Hex,
  fetchLatestBackupTimestampMs,
  getBackupCadenceIntervalMs,
  getLastBackupTimestampMs,
  getTriggerModeForCadence,
  pruneExcessWorkspaceBackups,
  resolveBackupConfig,
  saveBackupSnapshotToGoogleDrive,
  saveWorkspaceBackup,
} from './utils/backupService';
import {
  getSavedClientDirectoryName,
  readLocalHybridStorageConfig,
  saveLocalHybridSnapshot,
  syncSnapshotToClientDirectory,
  syncSnapshotToGoogleDriveHybrid,
  writeLocalHybridStorageConfig,
} from './utils/hybridStorage';
import {
  appendDriveSyncHistory,
  computeDriveJobFingerprint,
  filterJobsByArchiveConfig,
  getLastAutoDriveTimestampMs,
  markDriveJobsSynced,
  partitionDriveJobsBySyncStatus,
  resolveDriveArchiveConfig,
  subscribeDriveArchiveUpdates,
  writeLocalDriveArchiveConfig,
} from './utils/driveArchiveConfig';
import { FirstTimeOnboardingGuide } from './components/FirstTimeOnboardingGuide';

// Code-split heavy secondary views (SheetJS, Recharts, jsPDF, docx, Lexina) for instant boot & smooth navigation
const loadEmployeesView = () => import('./components/EmployeesView');
const loadWorkerHubView = () => import('./components/WorkerHubView');
const loadHrDocumentsView = () => import('./components/HrDocumentsView');
const loadWarningsView = () => import('./components/WarningsView');
const loadProcessesView = () => import('./components/DisciplinaryProcessesView');
const loadFinalSettlementView = () => import('./components/FinalSettlementView');
const loadAssignmentsView = () => import('./components/AssignmentsFollowUpView');
const loadReportsView = () => import('./components/ReportsView');
const loadSettingsView = () => import('./components/SettingsView');
const loadCompanySupportHubView = () => import('./components/CompanySupportHubView');
const loadBackofficeView = () => import('./components/SuperAdminBackofficeView');
const loadLexinaChatbot = () => import('./components/LexinaChatbot');

const prefetchedSections = new Set<string>();
function prefetchSectionChunk(target: NavSection | 'lexina') {
  if (prefetchedSections.has(target)) return;
  prefetchedSections.add(target);
  const loaders: Partial<Record<NavSection | 'lexina', () => Promise<unknown>>> = {
    base_dados: loadEmployeesView,
    portal_trabalhador: loadWorkerHubView,
    documentos: loadHrDocumentsView,
    advertencias: loadWarningsView,
    processos: loadProcessesView,
    fecho_contas: loadFinalSettlementView,
    atribuicoes: loadAssignmentsView,
    relatorios: loadReportsView,
    definicoes: loadSettingsView,
    suporte: loadCompanySupportHubView,
    backoffice: loadBackofficeView,
    lexina: loadLexinaChatbot,
  };
  const loader = loaders[target];
  if (loader) {
    loader().catch(() => {
      prefetchedSections.delete(target);
    });
  }
}

const EmployeesView = lazy(() =>
  loadEmployeesView().then((m) => ({ default: m.EmployeesView }))
);
const WorkerHubView = lazy(() =>
  loadWorkerHubView().then((m) => ({ default: m.WorkerHubView }))
);
const WorkerPortalView = lazy(() =>
  import('./components/WorkerPortalView').then((m) => ({
    default: m.WorkerPortalView,
  }))
);
const HrDocumentsView = lazy(() =>
  loadHrDocumentsView().then((m) => ({ default: m.HrDocumentsView }))
);
const WarningsView = lazy(() =>
  loadWarningsView().then((m) => ({ default: m.WarningsView }))
);
const DisciplinaryProcessesView = lazy(() =>
  loadProcessesView().then((m) => ({
    default: m.DisciplinaryProcessesView,
  }))
);
const FinalSettlementView = lazy(() =>
  loadFinalSettlementView().then((m) => ({
    default: m.FinalSettlementView,
  }))
);
const AssignmentsFollowUpView = lazy(() =>
  loadAssignmentsView().then((m) => ({
    default: m.AssignmentsFollowUpView,
  }))
);
const ReportsView = lazy(() =>
  loadReportsView().then((m) => ({ default: m.ReportsView }))
);
const SettingsView = lazy(() =>
  loadSettingsView().then((m) => ({ default: m.SettingsView }))
);
const CompanySupportHubView = lazy(() =>
  loadCompanySupportHubView().then((m) => ({ default: m.CompanySupportHubView }))
);
const SuperAdminBackofficeView = lazy(() =>
  loadBackofficeView().then((m) => ({ default: m.SuperAdminBackofficeView }))
);
const LexinaChatbot = lazy(() =>
  loadLexinaChatbot().then((m) => ({ default: m.LexinaChatbot }))
);
const PublicWarningSignView = lazy(() =>
  import('./components/PublicWarningSignView').then((m) => ({
    default: m.PublicWarningSignView,
  }))
);
const PublicLegalPage = lazy(() =>
  import('./components/PublicLegalPage').then((m) => ({
    default: m.PublicLegalPage,
  }))
);
const LexLaboraManualPage = lazy(() =>
  import('./components/LexLaboraManualPage').then((m) => ({
    default: m.LexLaboraManualPage,
  }))
);

function ViewLoadingFallback() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true">
      <div className="h-7 w-64 bg-slate-200/80 rounded-lg" />
      <div className="h-4 w-96 bg-slate-200/60 rounded-lg" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
        ))}
      </div>
      <div className="h-72 bg-white border border-slate-200 rounded-xl" />
    </div>
  );
}

const NAV_ITEMS: {
  id: NavSection;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'inicio', icon: LayoutDashboard },
  { id: 'base_dados', icon: Users },
  { id: 'portal_trabalhador', icon: UserCheck },
  { id: 'documentos', icon: FileCheck2 },
  { id: 'advertencias', icon: FileText },
  { id: 'processos', icon: Scale },
  { id: 'fecho_contas', icon: Calculator },
  { id: 'atribuicoes', icon: ClipboardCheck },
  { id: 'relatorios', icon: BarChart3 },
  { id: 'definicoes', icon: Settings },
  { id: 'suporte', icon: LifeBuoy },
];

function isAdminPortalLocation(): boolean {
  try {
    const lockedEnv = getLockedStandaloneEnvironment();
    if (lockedEnv === 'admin') return true;
    if (lockedEnv === 'client' || lockedEnv === 'worker') return false;
    const pathname = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash.toLowerCase();
    return (
      pathname === '/admin' ||
      pathname.startsWith('/admin/') ||
      params.has('admin') ||
      hash === '#admin'
    );
  } catch {
    return false;
  }
}


function LexLaboraBrandMark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const boxClass =
    size === 'lg'
      ? 'theme-logo-frame w-16 h-16 rounded-[22%] overflow-hidden bg-white shadow-md ring-1 ring-white/20 shrink-0 p-0.5 flex items-center justify-center'
      : 'theme-logo-frame w-11 h-11 rounded-[22%] overflow-hidden bg-white shadow-sm ring-1 ring-white/15 shrink-0 p-0.5 flex items-center justify-center';

  return (
    <div className={boxClass}>
      <img
        src={LEXLABORA_LOGO_URL}
        alt="Lexylabora"
        className="w-full h-full object-contain scale-[1.04]"
      />
    </div>
  );
}

function LexLaboraApp() {
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [language, handleLanguageChange] = useAppLanguage();
  const [section, setSection] = useState<NavSection>('inicio');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [adminPortalOpen, setAdminPortalOpen] = useState<boolean>(isAdminPortalLocation);

  // Multi-workspace membership & canonical email ownership discovery
  const [myMemberships, setMyMemberships] = useState<TeamMember[]>([]);
  const [selectedWorkspaceOwnerId, setSelectedWorkspaceOwnerId] = useState<string | null>(null);
  const [workspaceIdentity, setWorkspaceIdentity] = useState<WorkspaceIdentityRecord | null>(null);
  const [workspaceIdentityLoaded, setWorkspaceIdentityLoaded] = useState(false);
  const [ownedWorkspaceAnchors, setOwnedWorkspaceAnchors] = useState<WorkspaceOwnerRecord[]>([]);
  const [ownedAnchorsLoaded, setOwnedAnchorsLoaded] = useState(false);
  const [failedBootstrapOwnerIds, setFailedBootstrapOwnerIds] = useState<string[]>([]);
  const [employeesLoaded, setEmployeesLoaded] = useState(false);
  const [backupsLoaded, setBackupsLoaded] = useState(false);
  const bootstrappedOwnerIdsRef = useRef<Set<string>>(new Set());
  const syncedIdentityKeyRef = useRef<string>('');
  const syncedOwnerCompanyNameRef = useRef<string>('');

  const inviteWorkspaceParam = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('invite')?.trim() || '';
    } catch {
      return '';
    }
  }, []);

  // Firestore synced collections for active workspace
  const [company, setCompany] = useState<CompanySettings>(() => defaultCompanySettings(''));
  const [hasSettingsDoc, setHasSettingsDoc] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [warnings, setWarnings] = useState<WarningRecord[]>([]);
  const [warningSignatures, setWarningSignatures] = useState<WarningSignatureTicket[]>([]);
  const [convocationSignatures, setConvocationSignatures] = useState<ConvocationSignatureTicket[]>(
    []
  );
  const [processes, setProcesses] = useState<DisciplinaryProcess[]>([]);
  const [followUps, setFollowUps] = useState<ProcessFollowUp[]>([]);
  const [finalSettlements, setFinalSettlements] = useState<FinalSettlementRecord[]>([]);
  const [hrDocuments, setHrDocuments] = useState<HrDocumentRecord[]>([]);
  const [legislationSources, setLegislationSources] = useState<LegislationSource[]>([]);
  const [documentSignatories, setDocumentSignatories] = useState<DocumentSignatory[]>([]);
  const [workerPortals, setWorkerPortals] = useState<WorkerPortalProfile[]>([]);
  const [workerTasks, setWorkerTasks] = useState<WorkerTaskRecord[]>([]);
  const [ephemerisDefinitions, setEphemerisDefinitions] = useState<EphemerisDefinitionRecord[]>([]);
  const [ephemerisActions, setEphemerisActions] = useState<EphemerisActionRecord[]>([]);
  const [congratsConfig, setCongratsConfig] = useState<CongratsConfigRecord | null>(null);
  const [congratsLogs, setCongratsLogs] = useState<CongratsLogRecord[]>([]);
  const [ephemeridesLoaded, setEphemeridesLoaded] = useState(false);
  const dispatchingCongratsIdsRef = useRef<Set<string>>(new Set());
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [salesTargets, setSalesTargets] = useState<SalesTargetRecord[]>([]);
  const [sensitiveApprovals, setSensitiveApprovals] = useState<SensitiveApprovalRecord[]>([]);
  const [workspaceBackups, setWorkspaceBackups] = useState<WorkspaceBackupRecord[]>([]);
  const autoBackupRunningRef = useRef<boolean>(false);
  const autoBackupFailedCooldownRef = useRef<number>(0);
  const lastBackupServerCheckedOwnerRef = useRef<string>('');
  const lastGamificationAutoSyncRef = useRef<number>(0);
  const autoDriveRunningRef = useRef<boolean>(false);
  const autoDriveFailedCooldownRef = useRef<number>(0);
  const [driveCfgVersion, setDriveCfgVersion] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  // Per-user Email 2FA State
  const [twoFactorEmailEnabled, setTwoFactorEmailEnabled] = useState(false);
  const [userSecurityLoaded, setUserSecurityLoaded] = useState(false);
  const [twoFactorVerifiedUid, setTwoFactorVerifiedUid] = useState<string | null>(() => {
    try {
      const sessUid = window.sessionStorage.getItem('lexlabora_2fa_verified_uid');
      if (sessUid) return sessUid;
      if (readRememberSessionPreference()) {
        const raw = window.localStorage.getItem('lexlabora_2fa_verified_persisted_v1');
        if (raw) {
          const parsed = JSON.parse(raw) as { uid?: string; exp?: number };
          if (parsed?.uid && typeof parsed.exp === 'number' && parsed.exp > Date.now()) {
            return parsed.uid;
          }
          window.localStorage.removeItem('lexlabora_2fa_verified_persisted_v1');
        }
      }
      return null;
    } catch {
      return null;
    }
  });

  // SaaS Backoffice & Client Subscription Enforcement State
  const [platformOwnerDoc, setPlatformOwnerDoc] = useState<PlatformOwnerDoc | null>(null);
  const [platformOwnerLoaded, setPlatformOwnerLoaded] = useState(false);
  const [platformOwnerError, setPlatformOwnerError] = useState<{
    message: string;
    isQuota: boolean;
  } | null>(null);
  const [myPlatformAdminDoc, setMyPlatformAdminDoc] = useState<PlatformAdminMember | null>(null);
  const [platformAdmins, setPlatformAdmins] = useState<PlatformAdminMember[]>([]);
  const [billingPublicConfig, setBillingPublicConfig] = useState<PlatformBillingPublicConfig>(
    defaultBillingPublicConfig
  );
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>([]);
  const [mySubscription, setMySubscription] = useState<ClientSubscription | null>(null);
  const [myClientInvoices, setMyClientInvoices] = useState<AdminInvoice[]>([]);
  const [subscriptionLoaded, setSubscriptionLoaded] = useState(false);
  const [adminClients, setAdminClients] = useState<ClientSubscription[]>([]);
  const [adminTransactions, setAdminTransactions] = useState<PaymentTransaction[]>([]);
  const [adminInvoices, setAdminInvoices] = useState<AdminInvoice[]>([]);
  const [adminExpenses, setAdminExpenses] = useState<AdminExpense[]>([]);
  const [adminCampaigns, setAdminCampaigns] = useState<EmailCampaign[]>([]);
  const [adminEmailLogs, setAdminEmailLogs] = useState<AdminEmailLog[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditLog[]>([]);
  const [adminSupportTickets, setAdminSupportTickets] = useState<SupportTicket[]>([]);
  const [adminClientsQueryLimit, setAdminClientsQueryLimit] = useState(100);
  const [adminTransactionsQueryLimit, setAdminTransactionsQueryLimit] = useState(120);
  const [adminInvoicesQueryLimit, setAdminInvoicesQueryLimit] = useState(120);
  const [adminExpensesQueryLimit, setAdminExpensesQueryLimit] = useState(100);
  const [adminEmailLogsQueryLimit, setAdminEmailLogsQueryLimit] = useState(80);
  const [adminAuditLogsQueryLimit, setAdminAuditLogsQueryLimit] = useState(80);
  const [adminSupportTicketsQueryLimit, setAdminSupportTicketsQueryLimit] = useState(100);
  const [adminVisitedTabs, setAdminVisitedTabs] = useState<Record<string, boolean>>({
    clients: true,
  });
  const [adminSyncErrors, setAdminSyncErrors] = useState<
    Record<string, { label: string; message: string; isQuota: boolean }>
  >({});
  const [adminSyncNonce, setAdminSyncNonce] = useState(0);
  const [employeesQueryLimit, setEmployeesQueryLimit] = useState(200);
  const [adminSettings, setAdminSettings] = useState<PlatformAdminSettings>(defaultAdminSettings);
  const [platformInfraConfig, setPlatformInfraConfig] = useState<PlatformInfraConfig>(
    defaultPlatformInfraConfig
  );
  const lastInfraClientsPageSizeRef = useRef<number>(100);
  const autoTrialCreatedRef = useRef<string | null>(null);
  const autoExpiryCheckedSessionRef = useRef<string | null>(null);

  const [signedCopyPrompt, setSignedCopyPrompt] = useState<Omit<
    SendSignedCopyModalProps,
    'open' | 'onClose'
  > | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  // Cross-module navigation context
  const [preselectedWarningEmpId, setPreselectedWarningEmpId] = useState<string | null>(null);
  const [preselectedWarningId, setPreselectedWarningId] = useState<string | null>(null);
  const [preselectedPdEmpId, setPreselectedPdEmpId] = useState<string | null>(null);
  const [preselectedPdId, setPreselectedPdId] = useState<string | null>(null);
  const [preselectedSettlementEmpId, setPreselectedSettlementEmpId] = useState<string | null>(null);
  const [preselectedSettlementProcessId, setPreselectedSettlementProcessId] = useState<string | null>(null);
  const [preselectedDocEmpId, setPreselectedDocEmpId] = useState<string | null>(null);

  // PWA connectivity & OS Push state (no floating internal notification boxes)
  const isOnline = useOnlineStatus();
  const { isIOS: isIOSDevice, isInstalled: isPwaInstalled } = usePWAInstall();
  const prevOnlineRef = useRef(isOnline);
  const [pushPermission, setPushPermission] = useState<PushPermissionState>(getPushPermissionState);
  const [pushEnabled, setPushEnabled] = useState<boolean>(readPushPreference);
  const [readAlertIds, setReadAlertIds] = useState<Set<string>>(() => readReadAlertIds());
  const [permissionsModalOpen, setPermissionsModalOpen] = useState<boolean>(
    () => !hasCompletedPermissionsOnboarding()
  );
  const initializedWorkspaceRef = useRef<string | null>(null);
  const seenProcessIdsRef = useRef<Set<string>>(new Set());
  const seenFollowUpIdsRef = useRef<Set<string>>(new Set());
  const seenTaskIdsRef = useRef<Set<string>>(new Set());
  const seenSigStatusRef = useRef<Map<string, string>>(new Map());
  const seenConvSigStatusRef = useRef<Map<string, string>>(new Map());
  const acceptedInviteIdsRef = useRef<Set<string>>(new Set());
  const syncedWarningStateRef = useRef<Set<string>>(new Set());
  const syncedConvStateRef = useRef<Set<string>>(new Set());
  const portalReqsSettledRef = useRef(false);
  const seenPortalReqIdsRef = useRef<Set<string>>(new Set());
  const portalFeedbacksSettledRef = useRef(false);
  const seenPortalFeedbackIdsRef = useRef<Set<string>>(new Set());
  const portalDocsSettledRef = useRef(false);
  const seenPortalDocIdsRef = useRef<Set<string>>(new Set());
  const workerSupportAlertedRef = useRef<Set<string> | null>(null);

  const dict = I18N[language];

  const [actionToasts, setActionToasts] = useState<ToastItem[]>([]);
  const lastToastRef = useRef<{ sig: string; at: number } | null>(null);

  const dismissToast = useCallback((id: string) => {
    setActionToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: {
      title?: string;
      body?: string;
      severity?: string;
      actionLabel?: string;
      onAction?: () => void;
      durationMs?: number;
    }) => {
      const title = (toast.title || '').trim();
      const body = (toast.body || '').trim();
      if (!title && !body) return;

      const normalizedSeverity: ToastItem['severity'] =
        toast.severity === 'critical' || toast.severity === 'error'
          ? 'critical'
          : toast.severity === 'warning'
          ? 'warning'
          : toast.severity === 'info'
          ? 'info'
          : toast.severity === 'success'
          ? 'success'
          : inferFeedbackSeverity(title, body);

      const sig = `${normalizedSeverity}:${title}:${body}`;
      const now = Date.now();
      if (lastToastRef.current && lastToastRef.current.sig === sig && now - lastToastRef.current.at < 1400) {
        return;
      }
      lastToastRef.current = { sig, at: now };

      const id = `toast_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const item: ToastItem = {
        id,
        severity: normalizedSeverity,
        title: title || 'Acção executada com sucesso',
        body,
        actionLabel: toast.actionLabel,
        onAction: toast.onAction,
        durationMs: toast.durationMs,
      };
      setActionToasts((prev) => [...prev.slice(-2), item]);
    },
    []
  );

  useEffect(() => {
    prevOnlineRef.current = isOnline;
  }, [isOnline]);

  const [theme, setTheme] = useState<ThemeConfig>(readStoredTheme);
  const [lexinaConfig, setLexinaConfig] = useState<LexinaEngineConfig>(readLexinaConfig);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('company');
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [clientPlanModalOpen, setClientPlanModalOpen] = useState(false);
  const [clientSupportOpen, setClientSupportOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [sidebarFooterOpen, setSidebarFooterOpen] = useState(false);
  const [onboardingOpenNonce, setOnboardingOpenNonce] = useState(0);
  const [workerHubInitialTab, setWorkerHubInitialTab] = useState<HubTab | null>(null);
  const [clientSupportInitialTicketId, setClientSupportInitialTicketId] = useState<string | null>(null);
  const [clientSupportOrigin, setClientSupportOrigin] = useState<SupportTicketOrigin>('client_hr');
  const [clientSupportDefaultCategory, setClientSupportDefaultCategory] =
    useState<SupportTicketCategory>('tecnico');
  const [mySupportTickets, setMySupportTickets] = useState<SupportTicket[]>([]);
  const [myWorkerSupportTickets, setMyWorkerSupportTickets] = useState<WorkerSupportTicket[]>([]);
  const [supportHubInitialTab, setSupportHubInitialTab] = useState<'supplier' | 'workers' | null>(null);
  const [supportHubInitialTicketId, setSupportHubInitialTicketId] = useState<string | null>(null);
  const adminTicketAlertedRef = useRef<Set<string> | null>(null);
  const [authDefaultMode, setAuthDefaultMode] = useState<'signin' | 'register'>('signin');
  const [authPanelKey, setAuthPanelKey] = useState(0);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowDate(new Date());
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const sidebarDateLabel = useMemo(() => {
    try {
      const locale = language === 'en' ? 'en-GB' : language === 'fr' ? 'fr-FR' : language === 'es' ? 'es-ES' : 'pt-AO';
      return new Intl.DateTimeFormat(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(nowDate);
    } catch {
      return todayIso();
    }
  }, [nowDate, language]);

  const sidebarTimeLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('pt-AO', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(nowDate);
    } catch {
      return nowDate.toTimeString().slice(0, 5);
    }
  }, [nowDate]);

  const handleLexinaConfigChange = useCallback((next: LexinaEngineConfig) => {
    setLexinaConfig(next);
    saveLexinaConfig(next);
  }, []);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language === 'pt-ao' ? 'pt-AO' : language;
  }, [language]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setEmailVerified(Boolean(u?.emailVerified));
      setAuthReady(true);
      if (!u) {
        setMyMemberships([]);
        setSelectedWorkspaceOwnerId(null);
        setWorkspaceIdentity(null);
        setWorkspaceIdentityLoaded(false);
        setOwnedWorkspaceAnchors([]);
        setOwnedAnchorsLoaded(false);
        setFailedBootstrapOwnerIds([]);
        setEmployeesLoaded(false);
        setBackupsLoaded(false);
        bootstrappedOwnerIdsRef.current.clear();
        syncedIdentityKeyRef.current = '';
        syncedOwnerCompanyNameRef.current = '';
        setTeamMembers([]);
        setEmployees([]);
        setWarnings([]);
        setWarningSignatures([]);
        setProcesses([]);
        setFollowUps([]);
        setFinalSettlements([]);
        setLegislationSources([]);
        setDocumentSignatories([]);
        setSensitiveApprovals([]);
        setWorkspaceBackups([]);
        setActiveLegislationSources([]);
        setTwoFactorEmailEnabled(false);
        setUserSecurityLoaded(false);
        setTwoFactorVerifiedUid(null);
        try {
          window.sessionStorage.removeItem('lexlabora_2fa_verified_uid');
          window.localStorage.removeItem('lexlabora_2fa_verified_persisted_v1');
        } catch {
          // ignore
        }
        setMySubscription(null);
        setSubscriptionLoaded(false);
        setPlatformOwnerDoc(null);
        setPlatformOwnerLoaded(false);
        setMyPlatformAdminDoc(null);
        setPlatformAdmins([]);
        setAdminClients([]);
        setAdminTransactions([]);
        setAdminInvoices([]);
        setAdminExpenses([]);
        setAdminCampaigns([]);
        setAdminEmailLogs([]);
        setAdminAuditLogs([]);
        setAdminSupportTickets([]);
        autoTrialCreatedRef.current = null;
        autoExpiryCheckedSessionRef.current = null;
        setHasSettingsDoc(false);
        setDataLoading(false);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;
  const userEmail = (user?.email || '').trim().toLowerCase();
  const userName = user?.displayName || user?.email || 'Utilizador';
  const isPlatformOwner = Boolean(
    emailVerified && uid && platformOwnerDoc && platformOwnerDoc.ownerUid === uid
  );
  const isPlatformAdmin = Boolean(
    emailVerified && (isPlatformOwner || myPlatformAdminDoc?.active === true)
  );
  const canActivateBackoffice = Boolean(
    emailVerified && uid && userEmail && platformOwnerLoaded && !platformOwnerDoc && !platformOwnerError
  );
  const isBackofficePrivileged = isPlatformAdmin || canActivateBackoffice;

  const isFirestoreQuotaErr = useCallback((err: unknown): boolean => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const combined = `${code} ${raw}`.toLowerCase();
    return combined.includes('resource-exhausted') || combined.includes('quota');
  }, []);

  const recordAdminSyncError = useCallback(
    (key: string, label: string, err: unknown, path: string) => {
      const msg = reportFirestoreError(err, OperationType.LIST, path);
      const isQuota = isFirestoreQuotaErr(err);
      setAdminSyncErrors((prev) => ({
        ...prev,
        [key]: { label, message: msg, isQuota },
      }));
    },
    [isFirestoreQuotaErr]
  );

  const clearAdminSyncError = useCallback((key: string) => {
    setAdminSyncErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const handleAdminTabVisited = useCallback((tabId: string) => {
    setAdminVisitedTabs((prev) => (prev[tabId] ? prev : { ...prev, [tabId]: true }));
  }, []);

  const handleRetryAdminSync = useCallback(() => {
    setAdminSyncErrors({});
    setPlatformOwnerError(null);
    setAdminSyncNonce((n) => n + 1);
  }, []);

  // Discover Platform Owner & whether signed-in user is a Platform Admin (zero hardcoded email)
  useEffect(() => {
    if (!authReady || !uid || !userEmail || !emailVerified) return;

    const unsubOwner = onSnapshot(
      doc(db, 'platformConfig', 'platform_owner'),
      (snap) => {
        if (snap.exists()) {
          setPlatformOwnerDoc({
            ...(snap.data() as Omit<PlatformOwnerDoc, 'id'>),
            id: snap.id,
          });
        } else {
          setPlatformOwnerDoc(null);
        }
        setPlatformOwnerError(null);
        setPlatformOwnerLoaded(true);
      },
      (err) => {
        const msg = reportFirestoreError(err, OperationType.GET, 'platformConfig/platform_owner');
        setPlatformOwnerError({ message: msg, isQuota: isFirestoreQuotaErr(err) });
        setPlatformOwnerLoaded(true);
      }
    );

    const adminKey = safeEmailKey(userEmail);
    const unsubMyAdmin = onSnapshot(
      doc(db, 'platformAdmins', adminKey),
      (snap) => {
        if (snap.exists()) {
          setMyPlatformAdminDoc({
            ...(snap.data() as Omit<PlatformAdminMember, 'id'>),
            id: snap.id,
          });
        } else {
          setMyPlatformAdminDoc(null);
        }
      },
      (err) => {
        reportFirestoreError(err, OperationType.GET, `platformAdmins/${adminKey}`);
      }
    );

    return () => {
      unsubOwner();
      unsubMyAdmin();
    };
  }, [authReady, uid, userEmail, emailVerified, adminSyncNonce, isFirestoreQuotaErr]);

  // Subscribe to per-user 2FA security preference (userSecurity/{uid})
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;
    const unsubSec = onSnapshot(
      doc(db, 'userSecurity', uid),
      (snap) => {
        setTwoFactorEmailEnabled(
          Boolean(snap.exists() && snap.data()?.twoFactorEmailEnabled === true)
        );
        setUserSecurityLoaded(true);
      },
      () => {
        setTwoFactorEmailEnabled(false);
        setUserSecurityLoaded(true);
      }
    );
    return unsubSec;
  }, [authReady, uid, emailVerified]);

  const handleActivateBackoffice = useCallback(async () => {
    if (!uid || !userEmail || !emailVerified) return;
    try {
      // 1. Claim platform_owner FIRST so isPlatformOwner() rules unlock subsequent writes
      await setDoc(doc(db, 'platformConfig', 'platform_owner'), {
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 2. Register signed-in account in platformAdmins list
      const adminKey = safeEmailKey(userEmail);
      await setDoc(doc(db, 'platformAdmins', adminKey), {
        email: userEmail,
        name: userName.slice(0, 160),
        role: 'owner',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 3. Seed billing_public with official correspondence email (lexlabora.ao@gmail.com) if not yet set
      const billingRef = doc(db, 'platformConfig', 'billing_public');
      const existingBilling = await getDoc(billingRef);
      if (!existingBilling.exists()) {
        const def = defaultBillingPublicConfig(OFFICIAL_CORRESPONDENCE_EMAIL);
        await setDoc(billingRef, {
          platformDomain: def.platformDomain,
          supportEmail: OFFICIAL_CORRESPONDENCE_EMAIL,
          supportPhone: def.supportPhone,
          supportWhatsApp: def.supportWhatsApp,
          defaultTrialDays: def.defaultTrialDays,
          gracePeriodDays: def.gracePeriodDays,
          autoBlockExpired: def.autoBlockExpired,
          paypayEnabled: def.paypayEnabled,
          paypayPhone: def.paypayPhone,
          paypayMerchantName: def.paypayMerchantName,
          paypayMerchantId: def.paypayMerchantId,
          multicaixaEnabled: def.multicaixaEnabled,
          bankTransferEnabled: def.bankTransferEnabled,
          multicaixaPhone: def.multicaixaPhone,
          bankName: def.bankName,
          bankIban: def.bankIban,
          bankAccountHolder: def.bankAccountHolder,
          paymentInstructions: def.paymentInstructions,
          issuerEmail: OFFICIAL_CORRESPONDENCE_EMAIL,
          updatedAt: serverTimestamp(),
        });
      }

      addToast({
        severity: 'success',
        title: 'Backoffice activado',
        body: `${userEmail} é agora administrador da Lexylabora. Correspondência oficial configurada para ${OFFICIAL_CORRESPONDENCE_EMAIL}.`,
      });
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'platformConfig/platform_owner');
      addToast({
        severity: 'critical',
        title: 'Erro ao activar Backoffice',
        body: msg,
      });
    }
  }, [uid, userEmail, emailVerified, userName, addToast]);

  // Subscribe to public platform billing config & active plans (presentation page, client plan modal & backoffice)
  useEffect(() => {
    if (!authReady) return;
    const unsubBilling = onSnapshot(
      doc(db, 'platformConfig', 'billing_public'),
      (snap) => {
        if (snap.exists()) {
          setBillingPublicConfig({
            ...defaultBillingPublicConfig(),
            ...(snap.data() as Omit<PlatformBillingPublicConfig, 'id'>),
            id: snap.id,
          });
        } else {
          setBillingPublicConfig(defaultBillingPublicConfig());
        }
      },
      () => {
        setBillingPublicConfig(defaultBillingPublicConfig());
      }
    );

    const plansQuery = isPlatformAdmin
      ? query(collection(db, 'subscriptionPlans'), limit(50))
      : query(collection(db, 'subscriptionPlans'), where('active', '==', true), limit(50));

    const unsubPlans = onSnapshot(
      plansQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<SubscriptionPlan, 'id'>), id: d.id }))
          .sort((a, b) => a.priceAmount - b.priceAmount);
        setSubscriptionPlans(list);
      },
      () => {
        setSubscriptionPlans([]);
      }
    );

    return () => {
      unsubBilling();
      unsubPlans();
    };
  }, [authReady, isPlatformAdmin]);

  // Client subscription listener & initial 15-day free trial registration
  useEffect(() => {
    if (!authReady || !uid || !userEmail || !emailVerified || !platformOwnerLoaded) return;

    const clientKey = safeEmailKey(userEmail);
    const subRef = doc(db, 'clientSubscriptions', clientKey);
    const unsubSub = onSnapshot(
      subRef,
      (snap) => {
        if (snap.exists()) {
          setMySubscription({
            ...(snap.data() as Omit<ClientSubscription, 'id'>),
            id: snap.id,
          });
          setSubscriptionLoaded(true);
        } else {
          setMySubscription(null);
          setSubscriptionLoaded(true);
          if (autoTrialCreatedRef.current !== clientKey) {
            autoTrialCreatedRef.current = clientKey;
            const trialDays = Math.min(
              30,
              Math.max(1, billingPublicConfig.defaultTrialDays || 15)
            );
            const today = todayLocalIso();
            const expiresIso = addDaysToIso(today, trialDays);
            const expiresDate = new Date(Date.now() + trialDays * 86_400_000);
            void setDoc(subRef, {
              uid,
              email: userEmail,
              clientName: (user?.displayName || userEmail.split('@')[0] || 'Cliente').slice(0, 160),
              companyName: '',
              phone: '',
              planId: '',
              planName: `Plano Grátis (${trialDays} Dias)`,
              status: 'trial',
              startsAt: today,
              expiresAt: expiresIso,
              expiresAtTs: Timestamp.fromDate(expiresDate),
              priceAmount: 0,
              currency: 'AOA',
              autoRenew: false,
              paymentMethod: 'manual',
              selfRegistered: true,
              blockReason: '',
              notes: `Conta registada automaticamente no Plano Grátis de ${trialDays} dias.`,
              notified5DaysForExpiryDate: '',
              notifiedExpiryDayForExpiryDate: '',
              lastNotifiedAtIso: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {
              // Non-fatal if doc was created concurrently
            });
          }
        }
      },
      () => {
        setSubscriptionLoaded(true);
      }
    );

    return unsubSub;
  }, [
    authReady,
    uid,
    userEmail,
    emailVerified,
    platformOwnerLoaded,
    isBackofficePrivileged,
    billingPublicConfig.defaultTrialDays,
    user?.displayName,
  ]);

  // Platform Admin backoffice collections — strictly gated on adminPortalOpen, tab-lazy for secondary logs, with resilient error reporting & fallback
  const needAdminExpenses = Boolean(adminVisitedTabs.financial_reports);
  const needAdminEmailLogs = Boolean(adminVisitedTabs.automations || adminVisitedTabs.campaigns);
  const needAdminAuditLogs = Boolean(adminVisitedTabs.audit);
  const needAdminCampaigns = Boolean(adminVisitedTabs.campaigns);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen) return;

    const primaryQ = query(
      collection(db, 'clientSubscriptions'),
      orderBy('expiresAt', 'asc'),
      limit(adminClientsQueryLimit)
    );
    const fallbackQ = query(collection(db, 'clientSubscriptions'), limit(adminClientsQueryLimit));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('clientSubscriptions');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<ClientSubscription, 'id'>), id: d.id }))
        .sort((a, b) => (a.expiresAt || '').localeCompare(b.expiresAt || ''));
      setAdminClients(list);
    };

    const unsubClients = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('clientSubscriptions', 'Clientes & Acessos', fbErr, 'clientSubscriptions');
        });
      } else {
        recordAdminSyncError('clientSubscriptions', 'Clientes & Acessos', err, 'clientSubscriptions');
      }
    });

    return () => {
      unsubClients();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    adminClientsQueryLimit,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen) return;

    const primaryQ = query(
      collection(db, 'paymentTransactions'),
      orderBy('paidAtIso', 'desc'),
      limit(adminTransactionsQueryLimit)
    );
    const fallbackQ = query(collection(db, 'paymentTransactions'), limit(adminTransactionsQueryLimit));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('paymentTransactions');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<PaymentTransaction, 'id'>), id: d.id }))
        .sort((a, b) => (b.paidAtIso || b.periodStart || '').localeCompare(a.paidAtIso || a.periodStart || ''));
      setAdminTransactions(list);
    };

    const unsubTx = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('paymentTransactions', 'Pagamentos', fbErr, 'paymentTransactions');
        });
      } else {
        recordAdminSyncError('paymentTransactions', 'Pagamentos', err, 'paymentTransactions');
      }
    });

    return () => {
      unsubTx();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    adminTransactionsQueryLimit,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen) return;

    const primaryQ = query(
      collection(db, 'adminInvoices'),
      orderBy('issueDate', 'desc'),
      limit(adminInvoicesQueryLimit)
    );
    const fallbackQ = query(collection(db, 'adminInvoices'), limit(adminInvoicesQueryLimit));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('adminInvoices');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<AdminInvoice, 'id'>), id: d.id }))
        .sort(
          (a, b) =>
            (b.issueDate || '').localeCompare(a.issueDate || '') ||
            (b.invoiceNumber || '').localeCompare(a.invoiceNumber || '')
        );
      setAdminInvoices(list);
    };

    const unsubInvoices = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('adminInvoices', 'Facturação', fbErr, 'adminInvoices');
        });
      } else {
        recordAdminSyncError('adminInvoices', 'Facturação', err, 'adminInvoices');
      }
    });

    return () => {
      unsubInvoices();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    adminInvoicesQueryLimit,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen || !needAdminExpenses) return;

    const primaryQ = query(
      collection(db, 'adminExpenses'),
      orderBy('expenseDate', 'desc'),
      limit(adminExpensesQueryLimit)
    );
    const fallbackQ = query(collection(db, 'adminExpenses'), limit(adminExpensesQueryLimit));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('adminExpenses');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<AdminExpense, 'id'>), id: d.id }))
        .sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || ''));
      setAdminExpenses(list);
    };

    const unsubExpenses = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('adminExpenses', 'Custos Operacionais', fbErr, 'adminExpenses');
        });
      } else {
        recordAdminSyncError('adminExpenses', 'Custos Operacionais', err, 'adminExpenses');
      }
    });

    return () => {
      unsubExpenses();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    needAdminExpenses,
    adminExpensesQueryLimit,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen || !needAdminEmailLogs) return;

    const primaryQ = query(
      collection(db, 'adminEmailLogs'),
      orderBy('sentAtIso', 'desc'),
      limit(adminEmailLogsQueryLimit)
    );
    const fallbackQ = query(collection(db, 'adminEmailLogs'), limit(adminEmailLogsQueryLimit));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('adminEmailLogs');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<AdminEmailLog, 'id'>), id: d.id }))
        .sort((a, b) => (b.sentAtIso || '').localeCompare(a.sentAtIso || ''));
      setAdminEmailLogs(list);
    };

    const unsubLogs = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('adminEmailLogs', 'Registo de E-mails', fbErr, 'adminEmailLogs');
        });
      } else {
        recordAdminSyncError('adminEmailLogs', 'Registo de E-mails', err, 'adminEmailLogs');
      }
    });

    return () => {
      unsubLogs();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    needAdminEmailLogs,
    adminEmailLogsQueryLimit,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen || !needAdminAuditLogs) return;

    const primaryQ = query(
      collection(db, 'adminAuditLogs'),
      orderBy('createdAt', 'desc'),
      limit(adminAuditLogsQueryLimit)
    );
    const fallbackQ = query(collection(db, 'adminAuditLogs'), limit(adminAuditLogsQueryLimit));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('adminAuditLogs');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<AdminAuditLog, 'id'>), id: d.id }))
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
      setAdminAuditLogs(list);
    };

    const unsubAudit = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('adminAuditLogs', 'Auditoria', fbErr, 'adminAuditLogs');
        });
      } else {
        recordAdminSyncError('adminAuditLogs', 'Auditoria', err, 'adminAuditLogs');
      }
    });

    return () => {
      unsubAudit();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    needAdminAuditLogs,
    adminAuditLogsQueryLimit,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen) return;

    const primaryQ = query(
      collection(db, 'supportTickets'),
      orderBy('updatedAt', 'desc'),
      limit(adminSupportTicketsQueryLimit)
    );
    const fallbackQ = query(collection(db, 'supportTickets'), limit(adminSupportTicketsQueryLimit));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('supportTickets');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<SupportTicket, 'id'>), id: d.id }))
        .sort((a, b) => (b.lastMessageAtIso || '').localeCompare(a.lastMessageAtIso || ''));
      setAdminSupportTickets(list);
    };

    const unsubTickets = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('supportTickets', 'Apoio Técnico', fbErr, 'supportTickets');
        });
      } else {
        recordAdminSyncError('supportTickets', 'Apoio Técnico', err, 'supportTickets');
      }
    });

    return () => {
      unsubTickets();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    adminSupportTicketsQueryLimit,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen || !needAdminCampaigns) return;

    const primaryQ = query(collection(db, 'emailCampaigns'), orderBy('lastSentAtIso', 'desc'), limit(80));
    const fallbackQ = query(collection(db, 'emailCampaigns'), limit(80));
    let unsubFallback: (() => void) | null = null;

    const handleSnap = (snap: { docs: Array<{ id: string; data: () => unknown }> }) => {
      clearAdminSyncError('emailCampaigns');
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<EmailCampaign, 'id'>), id: d.id }))
        .sort((a, b) => (b.lastSentAtIso || '').localeCompare(a.lastSentAtIso || ''));
      setAdminCampaigns(list);
    };

    const unsubCampaigns = onSnapshot(primaryQ, handleSnap, (err) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'failed-precondition') {
        unsubFallback = onSnapshot(fallbackQ, handleSnap, (fbErr) => {
          recordAdminSyncError('emailCampaigns', 'Campanhas', fbErr, 'emailCampaigns');
        });
      } else {
        recordAdminSyncError('emailCampaigns', 'Campanhas', err, 'emailCampaigns');
      }
    });

    return () => {
      unsubCampaigns();
      unsubFallback?.();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    needAdminCampaigns,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  useEffect(() => {
    if (!authReady || !isPlatformAdmin || !adminPortalOpen) return;

    const unsubAdmins = onSnapshot(
      query(collection(db, 'platformAdmins'), limit(100)),
      (snap) => {
        clearAdminSyncError('platformAdmins');
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<PlatformAdminMember, 'id'>), id: d.id }))
          .sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : a.email.localeCompare(b.email)));
        setPlatformAdmins(list);
      },
      (err) => {
        recordAdminSyncError('platformAdmins', 'Equipa Admin', err, 'platformAdmins');
      }
    );

    const unsubAdminSettings = onSnapshot(
      doc(db, 'platformConfig', 'admin_settings'),
      (snap) => {
        clearAdminSyncError('admin_settings');
        if (snap.exists()) {
          setAdminSettings({
            ...defaultAdminSettings(),
            ...(snap.data() as Omit<PlatformAdminSettings, 'id'>),
            id: snap.id,
          });
        } else {
          setAdminSettings(defaultAdminSettings());
        }
      },
      (err) => {
        recordAdminSyncError('admin_settings', 'Configurações Admin', err, 'platformConfig/admin_settings');
      }
    );

    const unsubInfraConfig = onSnapshot(
      doc(db, 'platformConfig', 'infra_plan'),
      (snap) => {
        clearAdminSyncError('infra_plan');
        if (snap.exists()) {
          const next = {
            ...defaultPlatformInfraConfig(),
            ...(snap.data() as Omit<PlatformInfraConfig, 'id'>),
            id: snap.id,
          };
          setPlatformInfraConfig(next);
          if (
            typeof next.clientsPageSize === 'number' &&
            next.clientsPageSize >= 25 &&
            next.clientsPageSize !== lastInfraClientsPageSizeRef.current
          ) {
            lastInfraClientsPageSizeRef.current = next.clientsPageSize;
            setAdminClientsQueryLimit(next.clientsPageSize);
          }
        } else {
          setPlatformInfraConfig(defaultPlatformInfraConfig());
        }
      },
      (err) => {
        recordAdminSyncError('infra_plan', 'Infraestrutura', err, 'platformConfig/infra_plan');
      }
    );

    return () => {
      unsubAdmins();
      unsubAdminSettings();
      unsubInfraConfig();
    };
  }, [
    authReady,
    isPlatformAdmin,
    adminPortalOpen,
    adminSyncNonce,
    clearAdminSyncError,
    recordAdminSyncError,
  ]);

  // Automatic Expiry Notification Engine (5 days before & expiry day — Gmail-only from signed-in admin)
  const runAutoExpiryNotifications = useCallback(
    async (interactive = false) => {
      if (!isPlatformAdmin || adminClients.length === 0) {
        return { sent5d: 0, sentDay0: 0, failed: 0, skipped: 0 };
      }

      const dueItems: { client: ClientSubscription; kind: 'expiry_5d' | 'expiry_day' }[] = [];
      let skipped = 0;

      for (const client of adminClients) {
        if (client.status === 'blocked') {
          skipped += 1;
          continue;
        }
        const daysLeft = daysUntilExpiry(client.expiresAt);
        if (
          adminSettings.autoNotifyExpiryDay &&
          daysLeft === 0 &&
          client.notifiedExpiryDayForExpiryDate !== client.expiresAt
        ) {
          dueItems.push({ client, kind: 'expiry_day' });
        } else if (
          adminSettings.autoNotify5Days &&
          daysLeft >= 1 &&
          daysLeft <= 5 &&
          client.notified5DaysForExpiryDate !== client.expiresAt
        ) {
          dueItems.push({ client, kind: 'expiry_5d' });
        } else {
          skipped += 1;
        }
      }

      if (dueItems.length === 0) {
        return { sent5d: 0, sentDay0: 0, failed: 0, skipped };
      }

      const officialSenderEmail = resolveOfficialCorrespondenceEmail(adminSettings);
      let smtpReady = false;
      try {
        const status = await fetchCorrespondenceEmailStatus();
        smtpReady = Boolean(status.gmailSmtpConfigured);
      } catch {
        smtpReady = false;
      }

      const gmailToken = smtpReady
        ? null
        : await ensureAdminGmailToken(userEmail, interactive);
      if (!smtpReady && !gmailToken) {
        if (!interactive) {
          addToast({
            severity: 'warning',
            title: `${dueItems.length} aviso(s) de expiração pronto(s) a enviar`,
            body: `Abra a aplicação dedicada LexxAdmin (/admin) e clique em «Verificar Avisos (D-5 / D-0)» para enviar correspondência por ${officialSenderEmail}.`,
            durationMs: 9000,
          });
        } else {
          addToast({
            severity: 'warning',
            title: 'Autorização de correspondência necessária',
            body: `Configure a Palavra-passe de aplicação SMTP de ${officialSenderEmail} ou autorize o Gmail para disparar os avisos automáticos.`,
          });
        }
        return { sent5d: 0, sentDay0: 0, failed: 0, skipped: adminClients.length };
      }

      let sent5d = 0;
      let sentDay0 = 0;
      let failed = 0;

      for (const { client, kind } of dueItems) {
        const rawSubject =
          kind === 'expiry_day'
            ? adminSettings.expiryDaySubject
            : adminSettings.expiry5DaysSubject;
        const rawBody =
          kind === 'expiry_day' ? adminSettings.expiryDayBody : adminSettings.expiry5DaysBody;
        const subject = interpolateClientTemplate(
          rawSubject,
          client,
          billingPublicConfig.platformDomain
        );
        const bodyText = interpolateClientTemplate(
          rawBody,
          client,
          billingPublicConfig.platformDomain
        );
        const nowIso = new Date().toISOString();

        try {
          const sent = await sendAdminGmail({
            to: client.email,
            subject,
            bodyText,
            senderName: adminSettings.senderName,
            senderEmail: officialSenderEmail,
            ctaLabel: 'Renovar Acesso Lexylabora',
            ctaUrl: billingPublicConfig.platformDomain,
            adminEmail: userEmail,
            accessToken: gmailToken || undefined,
            interactive: false,
          });

          const notifyBatch = writeBatch(db);
          notifyBatch.update(doc(db, 'clientSubscriptions', client.id), {
            ...(kind === 'expiry_day'
              ? { notifiedExpiryDayForExpiryDate: client.expiresAt }
              : { notified5DaysForExpiryDate: client.expiresAt }),
            lastNotifiedAtIso: nowIso,
            updatedAt: serverTimestamp(),
          });
          notifyBatch.set(doc(collection(db, 'adminEmailLogs')), {
            kind,
            recipientEmail: client.email,
            recipientName: client.clientName,
            senderEmail: sent.senderEmail,
            subject,
            status: 'sent',
            provider: sent.provider,
            errorMessage: '',
            relatedClientKey: client.id,
            relatedCampaignId: '',
            sentAtIso: nowIso,
            createdAt: serverTimestamp(),
          });
          await notifyBatch.commit();

          if (kind === 'expiry_day') sentDay0 += 1;
          else sent5d += 1;
        } catch (err: unknown) {
          failed += 1;
          await addDoc(collection(db, 'adminEmailLogs'), {
            kind,
            recipientEmail: client.email,
            recipientName: client.clientName,
            senderEmail: officialSenderEmail,
            subject,
            status: 'failed',
            provider: smtpReady ? 'gmail_smtp' : 'gmail',
            errorMessage: (err instanceof Error ? err.message : 'Erro de envio Gmail').slice(0, 500),
            relatedClientKey: client.id,
            relatedCampaignId: '',
            sentAtIso: nowIso,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
      }

      return { sent5d, sentDay0, failed, skipped };
    },
    [isPlatformAdmin, adminClients, adminSettings, billingPublicConfig.platformDomain, userEmail, addToast]
  );

  // Run silent automated expiry notification check once per session when Platform Admin loads clients
  useEffect(() => {
    if (!adminPortalOpen || !isPlatformAdmin || adminClients.length === 0) return;
    const sessionKey = `${todayLocalIso()}_${adminClients.length}`;
    if (autoExpiryCheckedSessionRef.current === sessionKey) return;
    autoExpiryCheckedSessionRef.current = sessionKey;
    void runAutoExpiryNotifications(false).then((res) => {
      const total = res.sent5d + res.sentDay0;
      if (total > 0) {
        addToast({
          severity: 'info',
          title: 'Avisos Automáticos Enviados via Gmail',
          body: `${res.sent5d} aviso(s) de 5 dias e ${res.sentDay0} aviso(s) do dia de expiração enviados por ${userEmail}.`,
        });
      }
    });
  }, [adminPortalOpen, isPlatformAdmin, adminClients.length, runAutoExpiryNotifications, addToast, userEmail]);

  const clientAccessState = useMemo(() => {
    if (!mySubscription) {
      const trialDays = Math.max(1, billingPublicConfig.defaultTrialDays || 15);
      return {
        blocked: false,
        expired: false,
        daysLeft: trialDays,
        effectiveStatus: 'trial' as const,
        reason: '',
      };
    }
    const evaluated = getEffectiveClientAccess(mySubscription, billingPublicConfig);
    if (isBackofficePrivileged) {
      return {
        ...evaluated,
        blocked: false,
      };
    }
    return evaluated;
  }, [isBackofficePrivileged, mySubscription, billingPublicConfig]);

  // Client's own invoices subscription — only active when billing modal or blocked gate is open
  useEffect(() => {
    const needMyInvoices = clientPlanModalOpen || clientAccessState.blocked;
    if (!authReady || !uid || !userEmail || !emailVerified || !needMyInvoices) {
      if (!needMyInvoices) setMyClientInvoices([]);
      return;
    }
    const cleanEmail = userEmail.trim().toLowerCase();
    const primaryQ = query(
      collection(db, 'adminInvoices'),
      where('clientEmail', '==', cleanEmail),
      orderBy('issueDate', 'desc'),
      limit(50)
    );
    const fallbackQ = query(
      collection(db, 'adminInvoices'),
      where('clientEmail', '==', cleanEmail),
      limit(50)
    );
    const unsubMyInv = subscribeWithIndexFallback(
      primaryQ,
      fallbackQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<AdminInvoice, 'id'>), id: d.id }))
          .sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
        setMyClientInvoices(list);
      },
      () => {
        setMyClientInvoices([]);
      }
    );
    return unsubMyInv;
  }, [authReady, uid, userEmail, emailVerified, clientPlanModalOpen, clientAccessState.blocked]);

  // Strictly lock standalone /admin and / Client HR routes so one PWA can never switch into another
  useEffect(() => {
    const syncRoute = () => {
      const effectiveEnv = enforceStandaloneEnvironmentUrl();
      setAdminPortalOpen(effectiveEnv === 'admin');
    };
    syncRoute();
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Keep Admin and Client HR PWA manifest, icons, and title strictly isolated (both before and after sign-in)
  useEffect(() => {
    applyEnvironmentHeadMetadata(adminPortalOpen ? 'admin' : 'client');
  }, [adminPortalOpen]);

  const handleExitAdminPortal = useCallback(() => {
    // Strictly prevent exiting Admin PWA into Client HR workspace
    if (getLockedStandaloneEnvironment() === 'admin' || isStandalonePwa()) {
      return;
    }
    try {
      window.history.pushState({}, '', '/app/');
    } catch {
      // ignore history restrictions
    }
    setAdminPortalOpen(false);
  }, []);

  // Discover canonical verified-email workspace identity & ownership anchors across domains / UIDs
  useEffect(() => {
    if (!authReady || !uid || !userEmail || !emailVerified) {
      setWorkspaceIdentity(null);
      setWorkspaceIdentityLoaded(false);
      setOwnedWorkspaceAnchors([]);
      setOwnedAnchorsLoaded(false);
      return;
    }

    const emailKey = safeEmailKey(userEmail);
    const unsubIdentity = onSnapshot(
      doc(db, 'workspaceIdentities', emailKey),
      (snap) => {
        if (snap.exists()) {
          setWorkspaceIdentity({
            ...(snap.data() as Omit<WorkspaceIdentityRecord, 'id'>),
            id: snap.id,
          });
        } else {
          setWorkspaceIdentity(null);
        }
        setWorkspaceIdentityLoaded(true);
      },
      () => {
        setWorkspaceIdentity(null);
        setWorkspaceIdentityLoaded(true);
      }
    );

    const anchorsQ = query(
      collection(db, 'workspaceOwners'),
      where('ownerEmail', '==', userEmail),
      limit(10)
    );
    const unsubAnchors = onSnapshot(
      anchorsQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            ...(d.data() as Omit<WorkspaceOwnerRecord, 'id'>),
            id: d.id,
          }))
          .sort((a, b) => {
            const aSec =
              typeof (a.createdAt as { seconds?: number } | undefined)?.seconds === 'number'
                ? (a.createdAt as { seconds: number }).seconds
                : Number.MAX_SAFE_INTEGER;
            const bSec =
              typeof (b.createdAt as { seconds?: number } | undefined)?.seconds === 'number'
                ? (b.createdAt as { seconds: number }).seconds
                : Number.MAX_SAFE_INTEGER;
            return aSec - bSec || a.ownerId.localeCompare(b.ownerId);
          });
        setOwnedWorkspaceAnchors(list);
        setOwnedAnchorsLoaded(true);
      },
      () => {
        setOwnedWorkspaceAnchors([]);
        setOwnedAnchorsLoaded(true);
      }
    );

    return () => {
      unsubIdentity();
      unsubAnchors();
    };
  }, [authReady, uid, userEmail, emailVerified]);

  const canonicalOwnOwnerId = useMemo(() => {
    if (!uid) return null;
    const anchorIds = new Set(ownedWorkspaceAnchors.map((a) => a.ownerId));
    const failedIds = new Set(failedBootstrapOwnerIds);
    const isUsableAnchor = (candidate: string) =>
      Boolean(candidate) &&
      (candidate === uid || anchorIds.has(candidate) || !failedIds.has(candidate));

    const identityCanonical = (workspaceIdentity?.canonicalOwnerId || '').trim();
    const subUid = (mySubscription?.uid || '').trim();

    if (
      identityCanonical &&
      isUsableAnchor(identityCanonical) &&
      (identityCanonical === uid ||
        (subUid && identityCanonical === subUid) ||
        anchorIds.has(identityCanonical))
    ) {
      return identityCanonical;
    }

    if (
      subUid &&
      isUsableAnchor(subUid) &&
      (subUid === uid || anchorIds.has(subUid) || !identityCanonical)
    ) {
      return subUid;
    }

    if (ownedWorkspaceAnchors.length > 0) {
      const withCompany = ownedWorkspaceAnchors.find((a) => Boolean(a.companyName?.trim()));
      return (withCompany || ownedWorkspaceAnchors[0]).ownerId;
    }

    return uid;
  }, [
    uid,
    workspaceIdentity?.canonicalOwnerId,
    mySubscription?.uid,
    ownedWorkspaceAnchors,
    failedBootstrapOwnerIds,
  ]);

  // Bootstrap ownership anchors (for current UID & existing subscription UID) and sync canonical pointer
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !userEmail ||
      !emailVerified ||
      !workspaceIdentityLoaded ||
      !ownedAnchorsLoaded ||
      !subscriptionLoaded ||
      !canonicalOwnOwnerId
    ) {
      return;
    }

    const emailKey = safeEmailKey(userEmail);
    const subUid = (mySubscription?.uid || '').trim();
    const existingAnchorIds = new Set(ownedWorkspaceAnchors.map((a) => a.ownerId));
    const candidateAnchorIds = Array.from(
      new Set([uid, ...(subUid && /^[a-zA-Z0-9_-]{1,128}$/.test(subUid) ? [subUid] : [])])
    );
    const missingAnchorIds = candidateAnchorIds.filter(
      (id) => !existingAnchorIds.has(id) && !bootstrappedOwnerIdsRef.current.has(id)
    );

    const nextLinkedUids = Array.from(
      new Set([
        canonicalOwnOwnerId,
        uid,
        ...(subUid ? [subUid] : []),
        ...ownedWorkspaceAnchors.map((a) => a.ownerId),
        ...(workspaceIdentity?.linkedUids || []),
      ])
    )
      .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
      .slice(0, 20);

    const prevLinked = (workspaceIdentity?.linkedUids || []).join(',');
    const nextLinkedKey = nextLinkedUids.join(',');
    const identitySignature = `${canonicalOwnOwnerId}::${nextLinkedKey}`;
    const needsIdentitySync =
      (!workspaceIdentity ||
        workspaceIdentity.canonicalOwnerId !== canonicalOwnOwnerId ||
        prevLinked !== nextLinkedKey) &&
      syncedIdentityKeyRef.current !== identitySignature;

    const needsSubUidBackfill = Boolean(mySubscription && !mySubscription.uid);

    if (missingAnchorIds.length === 0 && !needsIdentitySync && !needsSubUidBackfill) {
      return;
    }

    let cancelled = false;
    void (async () => {
      for (const anchorId of missingAnchorIds) {
        if (cancelled) return;
        bootstrappedOwnerIdsRef.current.add(anchorId);
        try {
          const anchorRef = doc(db, 'workspaceOwners', anchorId);
          const snap = await getDoc(anchorRef);
          if (!snap.exists()) {
            const initialCompany =
              anchorId === subUid && mySubscription?.companyName
                ? mySubscription.companyName
                : '';
            await setDoc(anchorRef, {
              ownerId: anchorId,
              ownerEmail: userEmail,
              companyName: initialCompany.trim().slice(0, 160),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          bootstrappedOwnerIdsRef.current.delete(anchorId);
          setFailedBootstrapOwnerIds((prev) =>
            prev.includes(anchorId) ? prev : [...prev, anchorId]
          );
        }
      }

      if (!cancelled && needsSubUidBackfill && mySubscription) {
        try {
          await updateDoc(doc(db, 'clientSubscriptions', mySubscription.id), {
            uid,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if rule/network rejects
        }
      }

      if (!cancelled && needsIdentitySync) {
        syncedIdentityKeyRef.current = identitySignature;
        try {
          const identityRef = doc(db, 'workspaceIdentities', emailKey);
          const existingSnap = await getDoc(identityRef);
          if (!existingSnap.exists()) {
            await setDoc(identityRef, {
              email: userEmail,
              canonicalOwnerId: canonicalOwnOwnerId,
              linkedUids: nextLinkedUids,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(identityRef, {
              canonicalOwnerId: canonicalOwnOwnerId,
              linkedUids: nextLinkedUids,
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          syncedIdentityKeyRef.current = '';
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    uid,
    userEmail,
    emailVerified,
    workspaceIdentityLoaded,
    ownedAnchorsLoaded,
    subscriptionLoaded,
    canonicalOwnOwnerId,
    mySubscription,
    ownedWorkspaceAnchors,
    workspaceIdentity,
  ]);

  // Discover workspaces where this user was added as an active team member / instructor
  useEffect(() => {
    if (!authReady || !uid || !userEmail || !emailVerified) return;
    const memQuery = query(
      collection(db, 'teamMembers'),
      where('email', '==', userEmail),
      where('active', '==', true),
      limit(10)
    );
    const unsub = onSnapshot(
      memQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<TeamMember, 'id'>), id: d.id }))
          .filter((m) => m.active);
        setMyMemberships(list);
      },
      () => {
        // Silently ignore if user has no team memberships yet
        setMyMemberships([]);
      }
    );
    return unsub;
  }, [authReady, uid, userEmail, emailVerified]);

  const ownOwnerIdSet = useMemo(() => {
    const ids = new Set<string>();
    if (uid) ids.add(uid);
    if (canonicalOwnOwnerId) ids.add(canonicalOwnOwnerId);
    if (mySubscription?.uid) ids.add(mySubscription.uid);
    for (const anchor of ownedWorkspaceAnchors) {
      if (anchor.ownerId) ids.add(anchor.ownerId);
    }
    return ids;
  }, [uid, canonicalOwnOwnerId, mySubscription?.uid, ownedWorkspaceAnchors]);

  // Invited workspaces belonging to another Admin (exclude workspaces already owned by this verified email)
  const invitedWorkspaces = useMemo(
    () => myMemberships.filter((m) => uid && !ownOwnerIdSet.has(m.ownerId)),
    [myMemberships, uid, ownOwnerIdSet]
  );

  // Additional owned workspace anchors with persisted company profile (in case user migrated from multiple legacy UIDs)
  const extraOwnedWorkspaceAnchors = useMemo(() => {
    const primary = canonicalOwnOwnerId || uid || '';
    return ownedWorkspaceAnchors.filter(
      (a) => a.ownerId && a.ownerId !== primary && Boolean(a.companyName?.trim())
    );
  }, [ownedWorkspaceAnchors, canonicalOwnOwnerId, uid]);

  // Auto-select invited workspace from ?invite=<ownerId> and mark instructor invitation as Accepted
  useEffect(() => {
    if (!uid || invitedWorkspaces.length === 0) return;
    if (
      inviteWorkspaceParam &&
      !selectedWorkspaceOwnerId &&
      invitedWorkspaces.some((m) => m.ownerId === inviteWorkspaceParam)
    ) {
      setSelectedWorkspaceOwnerId(inviteWorkspaceParam);
    }
    for (const m of invitedWorkspaces) {
      // Do not auto-accept before the instructor validates their first-login provisional password
      if (m.mustChangePasswordOnFirstLogin && m.provisionalPasswordHash) {
        continue;
      }
      if (m.inviteStatus !== 'Aceite' && !acceptedInviteIdsRef.current.has(m.id)) {
        acceptedInviteIdsRef.current.add(m.id);
        void updateDoc(doc(db, 'teamMembers', m.id), {
          inviteStatus: 'Aceite',
          inviteAcceptedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }).catch(() => {
          // Non-fatal if rules/network delay
        });
      }
    }
  }, [uid, invitedWorkspaces, inviteWorkspaceParam, selectedWorkspaceOwnerId]);

  const activeWorkspaceOwnerId = useMemo(() => {
    if (!uid) return null;
    if (!adminPortalOpen && (!workspaceIdentityLoaded || !ownedAnchorsLoaded || !subscriptionLoaded)) {
      return null;
    }
    const resolvedId =
      selectedWorkspaceOwnerId &&
      (ownOwnerIdSet.has(selectedWorkspaceOwnerId) ||
        invitedWorkspaces.some((m) => m.ownerId === selectedWorkspaceOwnerId))
        ? selectedWorkspaceOwnerId
        : canonicalOwnOwnerId || uid;

    if (!adminPortalOpen && resolvedId !== uid) {
      const hasAnchorDoc = ownedWorkspaceAnchors.some((a) => a.ownerId === resolvedId);
      const isInvitedMember = invitedWorkspaces.some((m) => m.ownerId === resolvedId);
      if (!hasAnchorDoc && !isInvitedMember) {
        return null;
      }
    }

    return resolvedId;
  }, [
    uid,
    adminPortalOpen,
    workspaceIdentityLoaded,
    ownedAnchorsLoaded,
    subscriptionLoaded,
    selectedWorkspaceOwnerId,
    ownOwnerIdSet,
    invitedWorkspaces,
    ownedWorkspaceAnchors,
    canonicalOwnOwnerId,
  ]);

  const currentMember = useMemo(() => {
    if (!userEmail) return null;
    return (
      teamMembers.find((m) => m.email.trim().toLowerCase() === userEmail) ||
      myMemberships.find((m) => m.ownerId === activeWorkspaceOwnerId) ||
      null
    );
  }, [teamMembers, myMemberships, activeWorkspaceOwnerId, userEmail]);

  const isEmailCanonicalOwner = Boolean(
    uid && activeWorkspaceOwnerId && ownOwnerIdSet.has(activeWorkspaceOwnerId)
  );

  const workspaceHierarchy = useMemo(
    () =>
      resolveWorkspaceHierarchy({
        uid,
        activeWorkspaceOwnerId,
        currentMember,
        isEmailCanonicalOwner,
      }),
    [uid, activeWorkspaceOwnerId, currentMember, isEmailCanonicalOwner]
  );

  const isAdmin = workspaceHierarchy.isAdmin;

  // Keep workspaceOwners/{activeWorkspaceOwnerId}.companyName synced with active company settings
  useEffect(() => {
    if (
      !authReady ||
      !emailVerified ||
      !activeWorkspaceOwnerId ||
      !workspaceHierarchy.isOwner ||
      !hasSettingsDoc
    ) {
      return;
    }
    const cleanName = (company.companyName || '').trim().slice(0, 160);
    if (!cleanName) return;
    const anchor = ownedWorkspaceAnchors.find((a) => a.ownerId === activeWorkspaceOwnerId);
    if (!anchor || anchor.companyName === cleanName) return;
    const syncKey = `${activeWorkspaceOwnerId}::${cleanName}`;
    if (syncedOwnerCompanyNameRef.current === syncKey) return;
    syncedOwnerCompanyNameRef.current = syncKey;
    void updateDoc(doc(db, 'workspaceOwners', activeWorkspaceOwnerId), {
      companyName: cleanName,
      updatedAt: serverTimestamp(),
    }).catch(() => {
      syncedOwnerCompanyNameRef.current = '';
    });
  }, [
    authReady,
    emailVerified,
    activeWorkspaceOwnerId,
    workspaceHierarchy.isOwner,
    hasSettingsDoc,
    company.companyName,
    ownedWorkspaceAnchors,
  ]);

  // Real-time subscription to Client ↔ Supplier support tickets (by ownerId AND clientEmail so
  // proactive tickets opened before first login also appear live) + Worker technical tickets Nível 1
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !activeWorkspaceOwnerId || adminPortalOpen) {
      setMySupportTickets([]);
      setMyWorkerSupportTickets([]);
      return;
    }
    const targetOwnerId = activeWorkspaceOwnerId;

    let ownerTickets: SupportTicket[] = [];
    let emailTickets: SupportTicket[] = [];
    const mergeClientTickets = () => {
      const map = new Map<string, SupportTicket>();
      for (const t of ownerTickets) map.set(t.id, t);
      for (const t of emailTickets) map.set(t.id, t);
      const merged = Array.from(map.values()).sort((a, b) =>
        (b.lastMessageAtIso || '').localeCompare(a.lastMessageAtIso || '')
      );
      setMySupportTickets(merged);
    };

    const unsubByOwner = onSnapshot(
      query(
        collection(db, 'supportTickets'),
        where('ownerId', '==', targetOwnerId),
        limit(50)
      ),
      (snap) => {
        ownerTickets = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SupportTicket, 'id'>),
        }));
        mergeClientTickets();
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'supportTickets');
        ownerTickets = [];
        mergeClientTickets();
      }
    );

    const unsubByEmail = userEmail
      ? onSnapshot(
          query(
            collection(db, 'supportTickets'),
            where('clientEmail', '==', userEmail),
            limit(50)
          ),
          (snap) => {
            emailTickets = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SupportTicket, 'id'>),
            }));
            mergeClientTickets();
          },
          (err) => {
            reportFirestoreError(err, OperationType.LIST, 'supportTickets');
          }
        )
      : () => {};

    const unsubWorkerTickets = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', targetOwnerId, 'supportTickets'),
        orderBy('lastMessageAtIso', 'desc'),
        limit(120)
      ),
      (snap) => {
        setMyWorkerSupportTickets(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerSupportTicket, 'id'>),
          }))
        );
      },
      (err) => {
        reportFirestoreError(
          err,
          OperationType.LIST,
          `hrPortalEvents/${targetOwnerId}/supportTickets`
        );
        setMyWorkerSupportTickets([]);
      }
    );

    return () => {
      unsubByOwner();
      unsubByEmail();
      unsubWorkerTickets();
    };
  }, [authReady, user, userEmail, activeWorkspaceOwnerId, uid, adminPortalOpen]);

  const unreadClientSupportCount = useMemo(
    () => mySupportTickets.filter(hasUnreadSupplierReply).length,
    [mySupportTickets]
  );

  const openWorkerSupportTicketsCount = useMemo(
    () =>
      myWorkerSupportTickets.filter(
        (t) => !t.deletedAtIso && t.status !== 'resolvido' && t.status !== 'fechado'
      ).length,
    [myWorkerSupportTickets]
  );

  const totalSupportBadgeCount = unreadClientSupportCount + openWorkerSupportTicketsCount;

  const handleThemeChange = useCallback(
    (next: ThemeConfig) => {
      setTheme(next);
      saveStoredTheme(next);
      applyThemeToDocument(next);
      const vKey = company?.workerVitrinaKey || workerPortals[0]?.vitrinaKey || '';
      if (activeWorkspaceOwnerId && vKey) {
        void import('./utils/workerPortalService').then(({ syncCompanyThemeToWorkerPortal }) =>
          syncCompanyThemeToWorkerPortal({
            ownerId: activeWorkspaceOwnerId,
            vitrinaKey: vKey,
            themeMode: next.mode,
            themeAccent: next.accent,
            themeSeasonalAuto: Boolean(next.seasonalAuto),
            lexinaAvatarUrl: company?.lexinaAvatarDataUrl || undefined,
          })
        );
      }
    },
    [activeWorkspaceOwnerId, company?.workerVitrinaKey, company?.lexinaAvatarDataUrl, workerPortals]
  );

  // Isolated workspace subscriptions (never re-read unrelated collections on pagination, and skip when in /admin)
  // Group A: Company Settings, Team Members, Warnings, Disciplinary Processes, Follow-Ups & Live Signature Tickets
  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen) {
      if (!activeWorkspaceOwnerId) {
        setActiveClientEmailWorkspace({ workspaceOwnerId: '', configJson: '' });
      }
      return;
    }
    setDataLoading(true);
    setCompany(defaultCompanySettings(activeWorkspaceOwnerId));

    let settingsSettled = false;
    let warnSettled = false;
    let pdSettled = false;
    const maybeClearLoading = () => {
      if (settingsSettled && warnSettled && pdSettled) {
        setDataLoading(false);
      }
    };

    const onSnapshotError =
      (op: OperationType, path: string, slot?: 'settings' | 'warn' | 'pd') => (err: unknown) => {
        if (slot === 'settings') settingsSettled = true;
        if (slot === 'warn') warnSettled = true;
        if (slot === 'pd') pdSettled = true;
        maybeClearLoading();
        if (!auth.currentUser) return;
        console.warn(`Firestore listener (${op} ${path}):`, err instanceof Error ? err.message : err);
      };

    // 1. Company Settings (single doc)
    const settingsRef = doc(db, 'companySettings', activeWorkspaceOwnerId);
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          const loaded = { ...(snap.data() as CompanySettings), id: snap.id };
          setCompany(loaded);
          syncLexinaAgentConfigFromWorkspaceJson(loaded.lexinaAgentConfigJson);
          setActiveClientEmailWorkspace({
            workspaceOwnerId: activeWorkspaceOwnerId,
            configJson: loaded.emailSenderConfigJson,
          });
          setHasSettingsDoc(true);
        } else {
          setCompany(defaultCompanySettings(activeWorkspaceOwnerId));
          syncLexinaAgentConfigFromWorkspaceJson(undefined);
          setActiveClientEmailWorkspace({
            workspaceOwnerId: activeWorkspaceOwnerId,
            configJson: '',
          });
          setHasSettingsDoc(false);
        }
        settingsSettled = true;
        maybeClearLoading();
      },
      onSnapshotError(OperationType.GET, `companySettings/${activeWorkspaceOwnerId}`, 'settings')
    );

    // 2. Team Members / Instructors
    const unsubTeam = subscribeWithIndexFallback(
      query(
        collection(db, 'teamMembers'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('name', 'asc'),
        limit(100)
      ),
      query(
        collection(db, 'teamMembers'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<TeamMember, 'id'>), id: d.id }))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
        setTeamMembers(list);
      },
      onSnapshotError(OperationType.LIST, 'teamMembers')
    );

    // 3. Warnings (ordered newest-first)
    const unsubWarn = subscribeWithIndexFallback(
      query(
        collection(db, 'warnings'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('issuedDate', 'desc'),
        limit(250)
      ),
      query(
        collection(db, 'warnings'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(250)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<WarningRecord, 'id'>), id: d.id }))
          .sort((a, b) =>
            (b.issuedDate || b.infractionDate || '').localeCompare(
              a.issuedDate || a.infractionDate || ''
            )
          );
        setWarnings(list);
        warnSettled = true;
        maybeClearLoading();
      },
      onSnapshotError(OperationType.LIST, 'warnings', 'warn')
    );

    // 4. Disciplinary Processes (ordered newest-first)
    const unsubPd = subscribeWithIndexFallback(
      query(
        collection(db, 'disciplinaryProcesses'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('knowledgeDate', 'desc'),
        limit(250)
      ),
      query(
        collection(db, 'disciplinaryProcesses'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(250)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<DisciplinaryProcess, 'id'>), id: d.id }))
          .sort((a, b) =>
            (b.knowledgeDate || b.infractionDate || '').localeCompare(
              a.knowledgeDate || a.infractionDate || ''
            )
          );
        setProcesses(list);
        pdSettled = true;
        maybeClearLoading();
      },
      onSnapshotError(OperationType.LIST, 'disciplinaryProcesses', 'pd')
    );

    // 5. Process Follow-Ups & Assignment Audit Trail
    const unsubFollowUps = subscribeWithIndexFallback(
      query(
        collection(db, 'processFollowUps'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('createdAt', 'desc'),
        limit(250)
      ),
      query(
        collection(db, 'processFollowUps'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(250)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<ProcessFollowUp, 'id'>), id: d.id }))
          .sort((a, b) => {
            const aSec =
              typeof (a.createdAt as { seconds?: number } | undefined)?.seconds === 'number'
                ? (a.createdAt as { seconds: number }).seconds
                : 0;
            const bSec =
              typeof (b.createdAt as { seconds?: number } | undefined)?.seconds === 'number'
                ? (b.createdAt as { seconds: number }).seconds
                : 0;
            return bSec - aSec;
          });
        setFollowUps(list);
      },
      onSnapshotError(OperationType.LIST, 'processFollowUps')
    );

    // 6. Warning Electronic Signatures (bounded newest-first to avoid loading huge signature docs)
    const unsubWarningSigs = subscribeWithIndexFallback(
      query(
        collection(db, 'warningSignatures'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('updatedAt', 'desc'),
        limit(100)
      ),
      query(
        collection(db, 'warningSignatures'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as Omit<WarningSignatureTicket, 'id'>),
          id: d.id,
        }));
        setWarningSignatures(list);
      },
      onSnapshotError(OperationType.LIST, 'warningSignatures')
    );

    // 7. Convocation Electronic Signatures (bounded newest-first)
    const unsubConvSigs = subscribeWithIndexFallback(
      query(
        collection(db, 'convocationSignatures'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('updatedAt', 'desc'),
        limit(100)
      ),
      query(
        collection(db, 'convocationSignatures'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as Omit<ConvocationSignatureTicket, 'id'>),
          id: d.id,
        }));
        setConvocationSignatures(list);
      },
      onSnapshotError(OperationType.LIST, 'convocationSignatures')
    );

    return () => {
      unsubSettings();
      unsubTeam();
      unsubWarn();
      unsubPd();
      unsubFollowUps();
      unsubWarningSigs();
      unsubConvSigs();
    };
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen]);

  // Group B: Employees (isolated hook so loading more employees never re-subscribes other collections)
  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen) {
      setEmployeesLoaded(false);
      return;
    }
    setEmployeesLoaded(false);

    const unsubEmp = subscribeWithIndexFallback(
      query(
        collection(db, 'employees'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('fullName', 'asc'),
        limit(employeesQueryLimit)
      ),
      query(
        collection(db, 'employees'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(employeesQueryLimit)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<Employee, 'id'>), id: d.id }))
          .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt'));
        setEmployees(list);
        setEmployeesLoaded(true);
      },
      (err) => {
        setEmployeesLoaded(true);
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list employees):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubEmp();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, employeesQueryLimit]);

  // Group C: Final Settlements (only subscribed in sections that display/use settlements)
  const needFinalSettlements =
    section === 'inicio' ||
    section === 'fecho_contas' ||
    section === 'relatorios' ||
    section === 'documentos' ||
    section === 'portal_trabalhador' ||
    section === 'definicoes';

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen || !needFinalSettlements) {
      return;
    }

    const unsubSettlements = subscribeWithIndexFallback(
      query(
        collection(db, 'finalSettlements'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('cessationDate', 'desc'),
        limit(100)
      ),
      query(
        collection(db, 'finalSettlements'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<FinalSettlementRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.cessationDate || '').localeCompare(a.cessationDate || ''));
        setFinalSettlements(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list finalSettlements):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubSettlements();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needFinalSettlements]);

  const autoDriveNeedsHrDocs = useMemo(() => {
    if (!activeWorkspaceOwnerId || !isAdmin) return false;
    const cfg = resolveDriveArchiveConfig(activeWorkspaceOwnerId, company.driveArchiveConfigJson);
    return Boolean(cfg.autoArchiveEnabled && cfg.includeHrDocuments && getCachedWorkspaceToken());
  }, [activeWorkspaceOwnerId, company.driveArchiveConfigJson, driveCfgVersion]);

  // Group D: HR Documents (heavy 40 KB/doc collection — only subscribed in sections that need it or when auto-Drive needs them)
  const needHrDocuments =
    section === 'inicio' ||
    section === 'documentos' ||
    section === 'portal_trabalhador' ||
    section === 'relatorios' ||
    section === 'definicoes' ||
    autoDriveNeedsHrDocs;

  // Group D2: Worker Portals (subscribed where worker portals or task/disciplinary assignment need them)
  const needWorkerPortals =
    section === 'base_dados' ||
    section === 'portal_trabalhador' ||
    section === 'atribuicoes' ||
    section === 'advertencias' ||
    section === 'processos';

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen) {
      setWorkerPortals([]);
      return;
    }
    if (!needWorkerPortals) return;

    const unsubPortals = onSnapshot(
      query(
        collection(db, 'workerPortals'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(Math.max(250, employeesQueryLimit))
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkerPortalProfile, 'id'>),
        }));
        setWorkerPortals(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list workerPortals):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubPortals();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needWorkerPortals, employeesQueryLimit]);

  // Group D3: Worker Tasks (Atribuições & Gamification)
  const needWorkerTasks =
    section === 'atribuicoes' ||
    section === 'portal_trabalhador' ||
    section === 'inicio' ||
    section === 'relatorios';

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen) {
      setWorkerTasks([]);
      return;
    }
    if (!needWorkerTasks) return;

    const unsubTasks = subscribeWithIndexFallback(
      query(
        collection(db, 'hrPortalEvents', activeWorkspaceOwnerId, 'tasks'),
        orderBy('assignedAtIso', 'desc'),
        limit(150)
      ),
      query(
        collection(db, 'hrPortalEvents', activeWorkspaceOwnerId, 'tasks'),
        limit(150)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerTaskRecord, 'id'>) }))
          .sort((a, b) => (b.assignedAtIso || '').localeCompare(a.assignedAtIso || ''));
        setWorkerTasks(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list workerTasks):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubTasks();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needWorkerTasks]);

  // Group D3b: Ephemerides Definitions, Actions & Congratulations Config/Logs (Portal do Trabalhador)
  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen) {
      setEphemerisDefinitions([]);
      setEphemerisActions([]);
      setCongratsConfig(null);
      setCongratsLogs([]);
      setEphemeridesLoaded(false);
      return;
    }

    const unsubEphemerides = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', activeWorkspaceOwnerId, 'ephemerides'),
        limit(120)
      ),
      (snap) => {
        const defs: EphemerisDefinitionRecord[] = [];
        const acts: EphemerisActionRecord[] = [];
        let cfg: CongratsConfigRecord | null = null;
        const logs: CongratsLogRecord[] = [];
        snap.docs.forEach((d) => {
          const raw = d.data() as Record<string, unknown>;
          if (raw.docType === 'congrats_config' || d.id === 'congrats_config') {
            cfg = { id: d.id, ...(raw as Omit<CongratsConfigRecord, 'id'>) };
          } else if (raw.docType === 'congrats_log') {
            logs.push({ id: d.id, ...(raw as Omit<CongratsLogRecord, 'id'>) });
          } else if (
            raw.docType === 'action' ||
            (!raw.docType && typeof raw.occurrenceKey === 'string')
          ) {
            acts.push({ id: d.id, ...(raw as Omit<EphemerisActionRecord, 'id'>) });
          } else {
            defs.push({ id: d.id, ...(raw as Omit<EphemerisDefinitionRecord, 'id'>) });
          }
        });
        setEphemerisDefinitions(defs);
        setEphemerisActions(acts);
        setCongratsConfig(cfg);
        setCongratsLogs(logs);
        setEphemeridesLoaded(true);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list ephemerides):', err instanceof Error ? err.message : err);
        setEphemeridesLoaded(true);
      }
    );

    return () => unsubEphemerides();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen]);

  // Idempotent Auto-Dispatch Engine for Birthday, Seniority & Company Anniversary Congratulations
  useEffect(() => {
    if (
      dataLoading ||
      !ephemeridesLoaded ||
      !authReady ||
      !emailVerified ||
      !activeWorkspaceOwnerId ||
      adminPortalOpen
    ) {
      return;
    }

    const canDispatchWorkspace =
      isAdmin || currentMember?.role === 'admin' || currentMember?.role === 'instrutor';
    if (!canDispatchWorkspace) return;

    const resolved = resolveCongratsConfig(activeWorkspaceOwnerId, congratsConfig);
    if (!resolved.autoSendEnabled) return;

    // Never force an unsolicited browser popup in background; silent auto-send requires SMTP or cached Gmail token
    const silentChannelAvailable = isCustomSmtpActive() || Boolean(getCachedGmailToken());
    if (!silentChannelAvailable) return;

    const evaluation = evaluateCongratulations({
      company,
      employees,
      config: resolved,
      logs: congratsLogs,
    });

    const pendingItems = evaluation.todayItems.filter(
      (item) =>
        item.status === 'pendente_envio' &&
        item.recipients.length > 0 &&
        !dispatchingCongratsIdsRef.current.has(`${activeWorkspaceOwnerId}:${item.logId}`)
    );

    if (pendingItems.length === 0) return;

    void (async () => {
      let sentSuccess = 0;
      for (const item of pendingItems) {
        const lockKey = `${activeWorkspaceOwnerId}:${item.logId}`;
        if (dispatchingCongratsIdsRef.current.has(lockKey)) continue;
        dispatchingCongratsIdsRef.current.add(lockKey);

        try {
          const res = await executeCongratulationDispatch({
            ownerId: activeWorkspaceOwnerId,
            item,
            company,
            config: resolved,
            mode: 'automatico',
            actorName: userName || 'Sistema Automático',
            actorEmail: userEmail || '',
          });
          if (res.status === 'enviado') sentSuccess += 1;
        } catch (err) {
          console.warn(
            'Auto-congrats dispatch error:',
            err instanceof Error ? err.message : err
          );
        }
      }

      if (sentSuccess > 0) {
        addToast({
          severity: 'success',
          title: 'Parabéns automáticos enviados',
          body: `${sentSuccess} e-mail(s) comemorativo(s) do dia enviado(s) com sucesso.`,
          actionLabel: 'Ver no Portal',
          onAction: () => {
            setWorkerHubInitialTab('congratulations');
            setSection('portal_trabalhador');
          },
        });
      }
    })();
  }, [
    dataLoading,
    ephemeridesLoaded,
    authReady,
    emailVerified,
    activeWorkspaceOwnerId,
    adminPortalOpen,
    isAdmin,
    currentMember?.role,
    congratsConfig,
    congratsLogs,
    company,
    employees,
    userName,
    userEmail,
    addToast,
  ]);

  // Group D4: Attendance Records (Atrasos, Faltas, Férias reports, Gamification & Backups)
  const needAttendanceRecords =
    section === 'relatorios' ||
    section === 'inicio' ||
    section === 'definicoes' ||
    section === 'portal_trabalhador' ||
    section === 'atribuicoes';

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen) {
      setAttendanceRecords([]);
      return;
    }
    if (!needAttendanceRecords) return;

    const unsubAttendance = subscribeWithIndexFallback(
      query(
        collection(db, 'attendanceRecords'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('date', 'desc'),
        limit(250)
      ),
      query(
        collection(db, 'attendanceRecords'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(250)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setAttendanceRecords(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list attendanceRecords):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubAttendance();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needAttendanceRecords]);

  // Group D5: Periodic Sales Targets (Gamification & Team Manager Targets)
  const needSalesTargets =
    section === 'portal_trabalhador' ||
    section === 'atribuicoes' ||
    section === 'inicio' ||
    section === 'relatorios';

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen) {
      setSalesTargets([]);
      return;
    }
    if (!needSalesTargets) return;

    const unsubSalesTargets = subscribeWithIndexFallback(
      query(
        collection(db, 'hrPortalEvents', activeWorkspaceOwnerId, 'salesTargets'),
        orderBy('assignedAtIso', 'desc'),
        limit(150)
      ),
      query(
        collection(db, 'hrPortalEvents', activeWorkspaceOwnerId, 'salesTargets'),
        limit(150)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SalesTargetRecord, 'id'>) }))
          .sort((a, b) => (b.assignedAtIso || '').localeCompare(a.assignedAtIso || ''));
        setSalesTargets(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list salesTargets):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubSalesTargets();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needSalesTargets]);

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen || !needHrDocuments) {
      return;
    }

    const unsubHrDocs = subscribeWithIndexFallback(
      query(
        collection(db, 'hrDocuments'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('issueDate', 'desc'),
        limit(100)
      ),
      query(
        collection(db, 'hrDocuments'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<HrDocumentRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
        setHrDocuments(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list hrDocuments):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubHrDocs();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needHrDocuments]);

  // Group E: Legislation Sources (heavy 40 KB/doc collection — only subscribed in document/AI/settings sections)
  const needLegislationSources =
    section === 'documentos' ||
    section === 'advertencias' ||
    section === 'processos' ||
    section === 'relatorios' ||
    section === 'definicoes';

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen || !needLegislationSources) {
      return;
    }

    const unsubLegislation = subscribeWithIndexFallback(
      query(
        collection(db, 'legislationSources'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('title', 'asc'),
        limit(150)
      ),
      query(
        collection(db, 'legislationSources'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(150)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<LegislationSource, 'id'>), id: d.id }))
          .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt'));
        setLegislationSources(list);
        setActiveLegislationSources(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list legislationSources):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubLegislation();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needLegislationSources]);

  // Group F: Document Signatories (heavy 150 KB image/doc collection — only subscribed where documents are signed/configured)
  const needDocumentSignatories =
    section === 'documentos' ||
    section === 'advertencias' ||
    section === 'processos' ||
    section === 'fecho_contas' ||
    section === 'definicoes';

  useEffect(() => {
    if (!authReady || !activeWorkspaceOwnerId || !emailVerified || adminPortalOpen || !needDocumentSignatories) {
      return;
    }

    const unsubDocumentSignatories = subscribeWithIndexFallback(
      query(
        collection(db, 'documentSignatories'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('name', 'asc'),
        limit(100)
      ),
      query(
        collection(db, 'documentSignatories'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<DocumentSignatory, 'id'>), id: d.id }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt'));
        setDocumentSignatories(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list documentSignatories):', err instanceof Error ? err.message : err);
      }
    );

    return () => unsubDocumentSignatories();
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, needDocumentSignatories]);

  // Group G: Sensitive Approvals Queue & Automated Backups
  // STRICTLY lazy: workspaceBackups stores large snapshot JSON docs (up to ~900 KiB each);
  // keeping 30 of them in a live onSnapshot on every tab drains thousands of read units per session.
  const needSettingsBackupsAndApprovals = section === 'definicoes';

  useEffect(() => {
    if (
      !authReady ||
      !activeWorkspaceOwnerId ||
      !emailVerified ||
      adminPortalOpen ||
      !isAdmin ||
      !needSettingsBackupsAndApprovals
    ) {
      if (!activeWorkspaceOwnerId || !isAdmin || adminPortalOpen) {
        setSensitiveApprovals([]);
        setWorkspaceBackups([]);
        setBackupsLoaded(false);
      }
      return;
    }
    setBackupsLoaded(false);

    const unsubApprovals = subscribeWithIndexFallback(
      query(
        collection(db, 'sensitiveApprovals'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('requestedAtIso', 'desc'),
        limit(100)
      ),
      query(
        collection(db, 'sensitiveApprovals'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<SensitiveApprovalRecord, 'id'>), id: d.id }))
          .sort((a, b) => String(b.requestedAtIso || '').localeCompare(String(a.requestedAtIso || '')));
        setSensitiveApprovals(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list sensitiveApprovals):', err instanceof Error ? err.message : err);
      }
    );

    const unsubBackups = subscribeWithIndexFallback(
      query(
        collection(db, 'workspaceBackups'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        orderBy('createdAtIso', 'desc'),
        limit(15)
      ),
      query(
        collection(db, 'workspaceBackups'),
        where('ownerId', '==', activeWorkspaceOwnerId),
        limit(15)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<WorkspaceBackupRecord, 'id'>), id: d.id }))
          .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
        setWorkspaceBackups(list);
        setBackupsLoaded(true);
      },
      (err) => {
        setBackupsLoaded(true);
        if (!auth.currentUser) return;
        console.warn('Firestore listener (list workspaceBackups):', err instanceof Error ? err.message : err);
      }
    );

    return () => {
      unsubApprovals();
      unsubBackups();
    };
  }, [authReady, activeWorkspaceOwnerId, emailVerified, adminPortalOpen, isAdmin, needSettingsBackupsAndApprovals]);

  // Keep latest workspace state in a ref so the auto-backup scheduler does NOT re-trigger
  // 6 seconds after every single edit or snapshot update (major Firestore quota protection).
  const autoBackupStateRef = useRef({
    hasSettingsDoc,
    workspaceBackups,
    company,
    teamMembers,
    employees,
    warnings,
    processes,
    followUps,
    hrDocuments,
    finalSettlements,
    attendanceRecords,
    userName,
    userEmail,
    canPermanentlyDelete: workspaceHierarchy.canPermanentlyDelete,
  });
  autoBackupStateRef.current = {
    hasSettingsDoc,
    workspaceBackups,
    company,
    teamMembers,
    employees,
    warnings,
    processes,
    followUps,
    hrDocuments,
    finalSettlements,
    attendanceRecords,
    userName,
    userEmail,
    canPermanentlyDelete: workspaceHierarchy.canPermanentlyDelete,
  };

  // Configurable Automatic Backup Scheduler (default 24h, multi-tab locked, cooldown-protected)
  useEffect(() => {
    if (
      !authReady ||
      !emailVerified ||
      adminPortalOpen ||
      dataLoading ||
      !employeesLoaded ||
      !activeWorkspaceOwnerId ||
      !isAdmin
    ) {
      return;
    }

    const LOCK_KEY = `lexlabora_auto_backup_lock_${activeWorkspaceOwnerId}`;
    const LOCK_TTL_MS = 10 * 60 * 1000;

    const maybeRunAutoBackup = async () => {
      if (autoBackupRunningRef.current) return;
      if (Date.now() < autoBackupFailedCooldownRef.current) return;

      const s = autoBackupStateRef.current;
      const cfg = resolveBackupConfig(activeWorkspaceOwnerId, s.company.backupConfigJson);
      const intervalMs = getBackupCadenceIntervalMs(cfg.cadenceHours);
      if (intervalMs <= 0) return;

      // Check local timestamp first (zero Firestore reads)
      let lastMs = getLastBackupTimestampMs(activeWorkspaceOwnerId, s.workspaceBackups);
      if (lastMs > 0 && Date.now() - lastMs < intervalMs) return;

      // One-time 1-doc server lookup per session before assuming a backup is overdue
      if (lastBackupServerCheckedOwnerRef.current !== activeWorkspaceOwnerId) {
        lastBackupServerCheckedOwnerRef.current = activeWorkspaceOwnerId;
        const serverLastMs = await fetchLatestBackupTimestampMs(activeWorkspaceOwnerId);
        if (serverLastMs > lastMs) lastMs = serverLastMs;
        if (lastMs > 0 && Date.now() - lastMs < intervalMs) return;
      }

      // Cross-tab leader lock so multiple open tabs never scan the DB simultaneously
      try {
        const rawLock = window.localStorage.getItem(LOCK_KEY);
        if (rawLock) {
          const lockMs = Number(rawLock);
          if (Number.isFinite(lockMs) && Date.now() - lockMs < LOCK_TTL_MS) return;
        }
        window.localStorage.setItem(LOCK_KEY, String(Date.now()));
      } catch {
        // ignore storage errors
      }

      autoBackupRunningRef.current = true;
      try {
        const fullSource = await collectFullWorkspaceBackupSource(activeWorkspaceOwnerId, {
          company: s.company,
          teamMembers: s.teamMembers,
          employees: s.employees,
          warnings: s.warnings,
          processes: s.processes,
          followUps: s.followUps,
          hrDocuments: s.hrDocuments,
          settlements: s.finalSettlements,
          attendanceRecords: s.attendanceRecords,
        });

        const hasCollectedData =
          s.hasSettingsDoc ||
          fullSource.employees.length > 0 ||
          fullSource.warnings.length > 0 ||
          fullSource.processes.length > 0 ||
          fullSource.followUps.length > 0 ||
          fullSource.hrDocuments.length > 0 ||
          fullSource.settlements.length > 0 ||
          fullSource.attendanceRecords.length > 0 ||
          fullSource.workerPortals.length > 0 ||
          fullSource.workerTasks.length > 0 ||
          fullSource.ephemeridesRaw.length > 0 ||
          fullSource.vitrinaNotices.length > 0 ||
          fullSource.muralPosts.length > 0;
        if (!hasCollectedData) return;

        const { record: savedBackup, fullPayloadJson } = await saveWorkspaceBackup({
          ...fullSource,
          triggerMode: getTriggerModeForCadence(cfg.cadenceHours),
          actorName: s.userName,
          actorEmail: s.userEmail,
        });

        if (cfg.autoUploadToDrive) {
          const cachedToken = getCachedWorkspaceToken();
          if (cachedToken) {
            await saveBackupSnapshotToGoogleDrive(
              cachedToken,
              fullSource.company.companyName || s.company.companyName || 'Empresa',
              savedBackup,
              fullPayloadJson
            ).catch(() => {});
          }
        }

        // Hybrid storage automatic mirroring (IndexedDB + Google Drive + Local Client Folder)
        const hybridCfg = cfg.hybrid || readLocalHybridStorageConfig(activeWorkspaceOwnerId);
        if (hybridCfg.autoMirrorOnBackup) {
          const nowIso = new Date().toISOString();
          const fullChecksum = await computeSha256Hex(fullPayloadJson).catch(() => savedBackup.checksum);
          await saveLocalHybridSnapshot(
            activeWorkspaceOwnerId,
            fullPayloadJson,
            fullChecksum,
            `Backup automático (${hybridCfg.mode})`
          ).catch(() => {});
          const nextHybrid = { ...hybridCfg, lastLocalCacheIso: nowIso, lastCloudSyncIso: nowIso };
          if (hybridCfg.mode === 'hybrid_drive' || hybridCfg.mode === 'client_only') {
            const cachedToken = getCachedWorkspaceToken();
            if (cachedToken) {
              const mirrored = await syncSnapshotToGoogleDriveHybrid({
                accessToken: cachedToken,
                companyName: fullSource.company.companyName || s.company.companyName || 'Empresa',
                folderName: hybridCfg.driveFolderName || 'Dados Híbridos',
                payloadJson: fullPayloadJson,
                checksum: fullChecksum,
                keepTimestampedCopy: hybridCfg.keepTimestampedCopies,
              }).catch(() => null);
              if (mirrored) nextHybrid.lastDriveSyncIso = nowIso;
            }
          }
          if (
            (hybridCfg.mode === 'hybrid_custom' || hybridCfg.mode === 'client_only') &&
            hybridCfg.customKind === 'local_folder'
          ) {
            const dirName = await getSavedClientDirectoryName(activeWorkspaceOwnerId);
            if (dirName) {
              const written = await syncSnapshotToClientDirectory({
                ownerId: activeWorkspaceOwnerId,
                payloadJson: fullPayloadJson,
                keepTimestampedCopy: hybridCfg.keepTimestampedCopies,
              }).catch(() => null);
              if (written) nextHybrid.lastCustomSyncIso = nowIso;
            }
          }
          writeLocalHybridStorageConfig(activeWorkspaceOwnerId, nextHybrid);
        }

        if (s.canPermanentlyDelete && cfg.maxRetainedBackups > 0 && s.workspaceBackups.length > 0) {
          await pruneExcessWorkspaceBackups(
            [savedBackup, ...s.workspaceBackups],
            cfg.maxRetainedBackups
          ).catch(() => {});
        }
      } catch (err) {
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        const isQuota = msg.includes('quota') || msg.includes('resource-exhausted');
        autoBackupFailedCooldownRef.current =
          Date.now() + (isQuota ? 6 * 60 * 60 * 1000 : 60 * 60 * 1000);
        console.warn('Auto-backup non-fatal error:', err instanceof Error ? err.message : err);
      } finally {
        autoBackupRunningRef.current = false;
        try {
          window.localStorage.removeItem(LOCK_KEY);
        } catch {
          // ignore storage errors
        }
      }
    };

    const initialTimer = window.setTimeout(() => {
      void maybeRunAutoBackup();
    }, 25_000);
    const interval = window.setInterval(() => {
      void maybeRunAutoBackup();
    }, 30 * 60 * 1000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [authReady, emailVerified, adminPortalOpen, dataLoading, employeesLoaded, activeWorkspaceOwnerId, isAdmin]);

  // Listen for local Google Drive Archive configuration updates
  useEffect(() => {
    if (!activeWorkspaceOwnerId) return;
    return subscribeDriveArchiveUpdates(activeWorkspaceOwnerId, () => {
      setDriveCfgVersion((v) => v + 1);
    });
  }, [activeWorkspaceOwnerId]);

  // Background Automatic Google Drive Document Archive Worker (non-interactive token only)
  useEffect(() => {
    if (
      !authReady ||
      !emailVerified ||
      adminPortalOpen ||
      dataLoading ||
      !activeWorkspaceOwnerId ||
      !isAdmin
    ) {
      return;
    }

    const cfg = resolveDriveArchiveConfig(activeWorkspaceOwnerId, company.driveArchiveConfigJson);
    if (!cfg.autoArchiveEnabled) return;

    const runAutoDriveArchive = async () => {
      if (autoDriveRunningRef.current) return;
      if (Date.now() < autoDriveFailedCooldownRef.current) return;

      const accessToken = getCachedWorkspaceToken();
      if (!accessToken) return;

      const latestCfg = resolveDriveArchiveConfig(
        activeWorkspaceOwnerId,
        company.driveArchiveConfigJson
      );
      if (!latestCfg.autoArchiveEnabled) return;

      if (latestCfg.syncMode === 'periodic') {
        const lastAutoMs = getLastAutoDriveTimestampMs(activeWorkspaceOwnerId, latestCfg);
        const cadenceMs = latestCfg.cadenceHours * 60 * 60 * 1000;
        if (lastAutoMs > 0 && Date.now() - lastAutoMs < cadenceMs) return;
      }

      autoDriveRunningRef.current = true;
      try {
        const { buildAllDriveDocumentJobs, saveDocumentsToDrive } = await import(
          './utils/googleDrive'
        );
        const allJobs = buildAllDriveDocumentJobs({
          company,
          teamMembers,
          warnings,
          processes,
          hrDocuments: needHrDocuments ? hrDocuments : [],
        });
        const scopedJobs = filterJobsByArchiveConfig(allJobs, latestCfg);
        const { pending } = partitionDriveJobsBySyncStatus(
          activeWorkspaceOwnerId,
          scopedJobs,
          latestCfg.format
        );
        if (pending.length === 0) return;

        const batchJobs = pending.slice(0, 25);
        const summary = await saveDocumentsToDrive({
          accessToken,
          companyName: company.companyName || 'Empresa',
          jobs: batchJobs,
          format: latestCfg.format,
        });

        const failedSet = new Set(summary.failedItems.map((f) => f.label));
        const succeededJobs = batchJobs.filter((j) => !failedSet.has(j.label));
        const nowIso = new Date().toISOString();

        if (succeededJobs.length > 0) {
          markDriveJobsSynced(
            activeWorkspaceOwnerId,
            succeededJobs.map((job) => ({
              jobId: job.id,
              fingerprint: computeDriveJobFingerprint(job, latestCfg.format),
              archivedAtIso: nowIso,
              fileNames: [],
              webViewLink: summary.rootFolder.webViewLink,
            }))
          );
          writeLocalDriveArchiveConfig(activeWorkspaceOwnerId, {
            ...latestCfg,
            lastAutoArchiveAtIso: nowIso,
          });
        }

        appendDriveSyncHistory(activeWorkspaceOwnerId, {
          timestampIso: nowIso,
          mode: 'auto',
          uploadedCount: summary.uploadedFiles.length,
          failedCount: summary.failedItems.length,
          folderLink: summary.rootFolder.webViewLink,
          note:
            summary.failedItems.length > 0
              ? `Sincronização automática (${summary.uploadedFiles.length} ficheiro(s), ${summary.failedItems.length} falha(s)).`
              : `Sincronização automática concluída (${summary.uploadedFiles.length} ficheiro(s)).`,
        });

        if (summary.uploadedFiles.length > 0) {
          addToast({
            severity: 'success',
            title: 'Arquivo Automático no Google Drive',
            body: `${summary.uploadedFiles.length} ficheiro(s) gravado(s) automaticamente na pasta da empresa.`,
          });
        }
      } catch (err) {
        autoDriveFailedCooldownRef.current = Date.now() + 15 * 60 * 1000;
        console.warn(
          'Auto Google Drive archive non-fatal error:',
          err instanceof Error ? err.message : err
        );
      } finally {
        autoDriveRunningRef.current = false;
      }
    };

    const debounceTimer = window.setTimeout(() => {
      void runAutoDriveArchive();
    }, 4500);
    const periodicTimer = window.setInterval(() => {
      void runAutoDriveArchive();
    }, 30 * 60 * 1000);

    return () => {
      window.clearTimeout(debounceTimer);
      window.clearInterval(periodicTimer);
    };
  }, [
    authReady,
    emailVerified,
    adminPortalOpen,
    dataLoading,
    activeWorkspaceOwnerId,
    isAdmin,
    driveCfgVersion,
    company,
    teamMembers,
    warnings,
    processes,
    hrDocuments,
    needHrDocuments,
    addToast,
  ]);

  // Close top-right user menu on outside click
  useEffect(() => {
    if (!userMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [userMenuOpen]);

  // Sync real workspace consumption metrics into own clientSubscription doc (debounced, change-only)
  useEffect(() => {
    if (
      !authReady ||
      !emailVerified ||
      adminPortalOpen ||
      dataLoading ||
      !workspaceHierarchy.isOwner ||
      !userEmail ||
      !mySubscription ||
      mySubscription.id !== safeEmailKey(userEmail)
    ) {
      return;
    }

    const nextEmployees = employees.filter((e) => e.status !== 'Cessado').length;
    const nextWorkerPortals = needWorkerPortals
      ? workerPortals.filter((p) => p.active).length
      : (mySubscription.usageWorkerPortals ?? 0);
    const nextProcesses = processes.length;
    const nextWarnings = warnings.length;
    const nextHrDocuments = needHrDocuments
      ? hrDocuments.length
      : (mySubscription.usageHrDocuments ?? 0);

    const unchanged =
      (mySubscription.usageEmployees ?? -1) === nextEmployees &&
      (mySubscription.usageWorkerPortals ?? -1) === nextWorkerPortals &&
      (mySubscription.usageProcesses ?? -1) === nextProcesses &&
      (mySubscription.usageWarnings ?? -1) === nextWarnings &&
      (mySubscription.usageHrDocuments ?? -1) === nextHrDocuments;

    if (unchanged) return;

    const timer = window.setTimeout(() => {
      void updateDoc(doc(db, 'clientSubscriptions', mySubscription.id), {
        usageEmployees: nextEmployees,
        usageWorkerPortals: nextWorkerPortals,
        usageProcesses: nextProcesses,
        usageWarnings: nextWarnings,
        usageHrDocuments: nextHrDocuments,
        usageUpdatedAtIso: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // Non-blocking telemetry sync
      });
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    emailVerified,
    adminPortalOpen,
    dataLoading,
    isAdmin,
    userEmail,
    mySubscription,
    employees,
    workerPortals,
    needWorkerPortals,
    processes.length,
    warnings.length,
    hrDocuments.length,
    needHrDocuments,
  ]);

  // Cross-environment automatic gamification sync whenever HR modifies warnings, processes, or employees
  // outside the Portal do Trabalhador hub (so worker stars & leaderboard stay aligned in real time)
  const gamificationDisciplinarySigRef = useRef<{ workspaceKey: string; sig: string }>({
    workspaceKey: '',
    sig: '',
  });
  const gamificationDisciplinarySig = useMemo(() => {
    const empSig = employees
      .map(
        (e) =>
          `${e.id}:${e.status}:${e.fullName}:${e.department}:${e.role}:${e.hasSalesTarget ? 1 : 0}`
      )
      .sort()
      .join(';');
    const warnSig = warnings
      .map((w) => `${w.id}:${w.employeeId}:${w.status}:${w.severity}`)
      .sort()
      .join(';');
    const procSig = processes
      .map(
        (p) =>
          `${p.id}:${p.employeeId}:${p.status}:${p.finalMeasure || ''}:${p.preventiveSuspension ? 1 : 0}`
      )
      .sort()
      .join(';');
    const taskSig = workerTasks
      .filter((t) => t.assigneeType === 'worker')
      .map(
        (t) =>
          `${t.id}:${t.employeeId}:${t.status}:${t.approvalStatus || ''}:${t.countsForGamification ? 1 : 0}:${t.evaluationStars || 0}:${t.respondedWithin24h ? 1 : 0}:${t.completedOnTime ? 1 : 0}`
      )
      .sort()
      .join(';');
    const attSig = attendanceRecords
      .map((a) => `${a.id}:${a.employeeId}:${a.recordType}:${a.justified}:${a.minutesLate || 0}`)
      .sort()
      .join(';');
    const salesSig = salesTargets
      .map(
        (s) =>
          `${s.id}:${s.employeeId}:${s.status}:${s.outcome || ''}:${s.achievedAmount ?? ''}:${s.evaluatedAtIso || ''}`
      )
      .sort()
      .join(';');
    return `${empSig}||${warnSig}||${procSig}||${taskSig}||${attSig}||${salesSig}`;
  }, [employees, warnings, processes, workerTasks, attendanceRecords, salesTargets]);

  const handleTriggerGamificationSync = useCallback(() => {
    const vKey = company?.workerVitrinaKey || '';
    if (!activeWorkspaceOwnerId || !vKey || employees.length === 0) return;
    void import('./utils/workerPortalService')
      .then(({ syncWorkspaceGamificationFromFirestore }) =>
        syncWorkspaceGamificationFromFirestore({
          ownerId: activeWorkspaceOwnerId,
          vitrinaKey: vKey,
          employees,
          warnings,
          processes,
          workerPortals: needWorkerPortals ? workerPortals : undefined,
          attendanceRecords: needAttendanceRecords ? attendanceRecords : undefined,
          salesTargets: needSalesTargets ? salesTargets : undefined,
        })
      )
      .catch(() => {
        // Non-blocking background gamification alignment
      });
  }, [
    activeWorkspaceOwnerId,
    company?.workerVitrinaKey,
    employees,
    warnings,
    processes,
    workerPortals,
    needWorkerPortals,
    attendanceRecords,
    needAttendanceRecords,
    salesTargets,
    needSalesTargets,
  ]);

  useEffect(() => {
    const vKey = company?.workerVitrinaKey || '';
    if (
      !authReady ||
      !emailVerified ||
      adminPortalOpen ||
      dataLoading ||
      !activeWorkspaceOwnerId ||
      !vKey ||
      employees.length === 0
    ) {
      return;
    }

    const wsKey = `${activeWorkspaceOwnerId}:${vKey}`;
    const prev = gamificationDisciplinarySigRef.current;

    // On first load for a workspace, record the baseline signature without firing an unsolicited burst
    if (prev.workspaceKey !== wsKey) {
      gamificationDisciplinarySigRef.current = {
        workspaceKey: wsKey,
        sig: gamificationDisciplinarySig,
      };
      return;
    }

    if (prev.sig === gamificationDisciplinarySig) return;
    gamificationDisciplinarySigRef.current = {
      workspaceKey: wsKey,
      sig: gamificationDisciplinarySig,
    };

    // WorkerHubView already runs live auto-sync when section === 'portal_trabalhador'
    if (section === 'portal_trabalhador') return;

    const nowMs = Date.now();
    if (nowMs - lastGamificationAutoSyncRef.current < 5 * 60 * 1000) return;

    const timer = window.setTimeout(() => {
      lastGamificationAutoSyncRef.current = Date.now();
      void import('./utils/workerPortalService')
        .then(({ syncWorkspaceGamificationFromFirestore }) =>
          syncWorkspaceGamificationFromFirestore({
            ownerId: activeWorkspaceOwnerId,
            vitrinaKey: vKey,
            employees,
            warnings,
            processes,
            workerPortals: needWorkerPortals ? workerPortals : undefined,
            attendanceRecords: needAttendanceRecords ? attendanceRecords : undefined,
            salesTargets: needSalesTargets ? salesTargets : undefined,
          })
        )
        .catch(() => {
          // Non-blocking background gamification alignment
        });
    }, 15_000);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    emailVerified,
    adminPortalOpen,
    dataLoading,
    activeWorkspaceOwnerId,
    company?.workerVitrinaKey,
    section,
    gamificationDisciplinarySig,
    employees,
    warnings,
    processes,
    workerPortals,
    needWorkerPortals,
    attendanceRecords,
    needAttendanceRecords,
    salesTargets,
    needSalesTargets,
  ]);

  // Automatic, fingerprint-gated alignment of Team Manager flags, teamMembers rosters,
  // and Zero-Trust teamManagerLinks whenever HR employee hierarchy or portals change.
  const teamHierarchySigRef = useRef<string>('');
  useEffect(() => {
    if (
      !authReady ||
      !emailVerified ||
      adminPortalOpen ||
      dataLoading ||
      !activeWorkspaceOwnerId ||
      !needWorkerPortals ||
      workerPortals.length === 0 ||
      employees.length === 0
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void import('./utils/workerPortalService')
        .then(async ({ computeTeamHierarchyFingerprint, syncTeamHierarchyToPortals }) => {
          if (cancelled) return;
          const fp = computeTeamHierarchyFingerprint(employees, workerPortals);
          const storageKey = `lexlabora_team_sync_fp_v1_${activeWorkspaceOwnerId}`;
          const lastSaved =
            teamHierarchySigRef.current ||
            (() => {
              try {
                return window.localStorage.getItem(storageKey) || '';
              } catch {
                return '';
              }
            })();

          if (lastSaved === fp) {
            teamHierarchySigRef.current = fp;
            return;
          }

          await syncTeamHierarchyToPortals({
            ownerId: activeWorkspaceOwnerId,
            employees,
            workerPortals,
          });
          if (!cancelled) {
            teamHierarchySigRef.current = fp;
            try {
              window.localStorage.setItem(storageKey, fp);
            } catch {
              // ignore storage quota errors
            }
          }
        })
        .catch(() => {
          // Non-blocking background team hierarchy alignment
        });
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    authReady,
    emailVerified,
    adminPortalOpen,
    dataLoading,
    activeWorkspaceOwnerId,
    needWorkerPortals,
    employees,
    workerPortals,
  ]);

  const requestSignOut = useCallback(() => {
    setSignOutConfirmOpen(true);
  }, []);

  const handleConfirmSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      setSignOutConfirmOpen(false);
      setMobileNavOpen(false);
      setClientPlanModalOpen(false);
      setClientSupportOpen(false);
      setEmailVerified(false);
      setTwoFactorVerifiedUid(null);
      try {
        window.sessionStorage.removeItem('lexlabora_2fa_verified_uid');
        window.localStorage.removeItem('lexlabora_2fa_verified_persisted_v1');
      } catch {
        // ignore
      }
      await signOutAndClearToken();
    } finally {
      setSigningOut(false);
    }
  }, []);

  const incrementCounter = async (field: 'nextWarningNumber' | 'nextPdNumber') => {
    if (!activeWorkspaceOwnerId) return;
    const ref = doc(db, 'companySettings', activeWorkspaceOwnerId);
    const nextVal = (company[field] || 1) + 1;
    try {
      if (hasSettingsDoc) {
        await updateDoc(ref, {
          [field]: nextVal,
          updatedAt: serverTimestamp(),
        });
      } else if (isAdmin) {
        const base = defaultCompanySettings(activeWorkspaceOwnerId);
        await setDoc(ref, {
          ...base,
          [field]: nextVal,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      reportFirestoreError(err, OperationType.WRITE, `companySettings/${activeWorkspaceOwnerId}`);
    }
  };

  const handleSaveCompanySize = useCallback(
    async (nextSize: 'grande' | 'media' | 'pequena' | 'micro') => {
      if (!activeWorkspaceOwnerId) return;
      if (company.companySize === nextSize) return;
      setCompany((prev) => ({ ...prev, companySize: nextSize }));
      const ref = doc(db, 'companySettings', activeWorkspaceOwnerId);
      try {
        if (hasSettingsDoc) {
          await updateDoc(ref, {
            companySize: nextSize,
            updatedAt: serverTimestamp(),
          });
        } else if (isAdmin) {
          const base = defaultCompanySettings(activeWorkspaceOwnerId);
          await setDoc(ref, {
            ...base,
            companySize: nextSize,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `companySettings/${activeWorkspaceOwnerId}`);
      }
    },
    [activeWorkspaceOwnerId, company.companySize, hasSettingsDoc, isAdmin]
  );

  // Live statutory deadline, follow-up & synchronized task alerts
  const complianceAlerts = useMemo(
    () =>
      computeComplianceAlerts({
        company,
        processes,
        followUps,
        language,
        workerTasks,
        employees,
        ephemerisDefinitions,
        ephemerisActions,
        congratsConfig,
        congratsLogs,
        currentUserEmail: userEmail,
        isAdmin,
        currentMemberRole: currentMember?.role,
      }),
    [
      company,
      processes,
      followUps,
      language,
      workerTasks,
      employees,
      ephemerisDefinitions,
      ephemerisActions,
      congratsConfig,
      congratsLogs,
      userEmail,
      isAdmin,
      currentMember?.role,
    ]
  );

  // Sync per-workspace read alert IDs & keep OS permission state fresh on tab visibility
  useEffect(() => {
    if (!activeWorkspaceOwnerId) {
      setReadAlertIds(new Set());
      return;
    }
    setReadAlertIds(readReadAlertIds(activeWorkspaceOwnerId));
    const onStorage = (ev: StorageEvent) => {
      if (ev.key && ev.key.includes('lexlabora_read_alerts_v1')) {
        setReadAlertIds(readReadAlertIds(activeWorkspaceOwnerId));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [activeWorkspaceOwnerId]);

  useEffect(() => {
    const syncPerm = () => setPushPermission(getPushPermissionState());
    document.addEventListener('visibilitychange', syncPerm);
    window.addEventListener('focus', syncPerm);
    const unsubPerm = subscribeNotificationPermissionChange((next) => {
      setPushPermission(next);
    });
    return () => {
      document.removeEventListener('visibilitychange', syncPerm);
      window.removeEventListener('focus', syncPerm);
      unsubPerm();
    };
  }, []);

  const webPushSyncKeyRef = useRef<string>('');
  useEffect(() => {
    if (
      adminPortalOpen ||
      !authReady ||
      !emailVerified ||
      !user ||
      !activeWorkspaceOwnerId ||
      pushPermission !== 'granted' ||
      !pushEnabled ||
      (!workspaceHierarchy.isAdmin && !workspaceHierarchy.isSuperiorAdmin)
    ) {
      return;
    }

    const pushRole = workspaceHierarchy.isSuperiorAdmin ? 'superior' : 'admin';
    const syncKey = `${activeWorkspaceOwnerId}::${user.uid}::${pushRole}`;
    if (webPushSyncKeyRef.current === syncKey) return;

    let cancelled = false;
    void user
      .getIdToken()
      .then((token) => {
        if (cancelled) return false;
        return subscribeBrowserToWebPush({
          ownerId: activeWorkspaceOwnerId,
          email: userEmail,
          role: pushRole,
          portal: 'hr',
          authToken: token,
        });
      })
      .then((ok) => {
        if (!cancelled && ok) {
          webPushSyncKeyRef.current = syncKey;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    adminPortalOpen,
    authReady,
    emailVerified,
    user,
    userEmail,
    activeWorkspaceOwnerId,
    workspaceHierarchy.isAdmin,
    workspaceHierarchy.isSuperiorAdmin,
    pushPermission,
    pushEnabled,
  ]);

  const unreadComplianceCount = useMemo(
    () => complianceAlerts.filter((a) => !readAlertIds.has(a.id)).length,
    [complianceAlerts, readAlertIds]
  );

  useEffect(() => {
    if (adminPortalOpen || !user || !emailVerified) return;
    updateClientAppBadge(unreadComplianceCount);
  }, [adminPortalOpen, user, emailVerified, unreadComplianceCount]);

  const markAlertsAsRead = useCallback(
    (alertsToMark: Array<Pick<ComplianceAlert, 'id' | 'fingerprint'>>) => {
      if (alertsToMark.length === 0) return;
      const scope = activeWorkspaceOwnerId || undefined;
      setReadAlertIds((prev) => {
        const next = new Set(prev);
        alertsToMark.forEach((a) => next.add(a.id));
        writeReadAlertIds(next, scope);
        return next;
      });
      const notified = readNotifiedFingerprints(scope);
      let fpChanged = false;
      alertsToMark.forEach((a) => {
        if (a.fingerprint && !notified.has(a.fingerprint)) {
          notified.add(a.fingerprint);
          fpChanged = true;
        }
      });
      if (fpChanged) {
        writeNotifiedFingerprints(notified, scope);
      }
    },
    [activeWorkspaceOwnerId]
  );

  const navigateToAlertTarget = useCallback(
    (targetSection: NavSection, processId: string | null, hubTab?: HubTab | null) => {
      if (targetSection === 'processos' && processId) {
        setPreselectedPdId(processId);
      }
      if (targetSection === 'portal_trabalhador' && hubTab) {
        setWorkerHubInitialTab(hubTab);
      }
      setSection(targetSection);
    },
    []
  );

  const handleOpenComplianceAlert = useCallback(
    (alert: ComplianceAlert) => {
      markAlertsAsRead([alert]);
      navigateToAlertTarget(alert.targetSection, alert.processId, alert.hubTab ?? null);
    },
    [markAlertsAsRead, navigateToAlertTarget]
  );

  const handleMarkOneComplianceAlertRead = useCallback(
    (alertId: string) => {
      const target = complianceAlerts.find((a) => a.id === alertId);
      if (target) {
        markAlertsAsRead([target]);
      } else {
        markAlertsAsRead([{ id: alertId, fingerprint: '' }]);
      }
    },
    [complianceAlerts, markAlertsAsRead]
  );

  const handleMarkAllComplianceAlertsRead = useCallback(() => {
    if (complianceAlerts.length === 0) return;
    markAlertsAsRead(complianceAlerts);
  }, [complianceAlerts, markAlertsAsRead]);

  const handleSendTestPush = useCallback(async () => {
    const nd = I18N[language].notifications;
    const sent = await dispatchBrowserPushNotification({
      title: nd.testSentTitle,
      body: nd.testSentBody,
      tag: 'lexlabora-manual-test',
      cooldownMs: 3000,
      renotify: true,
      section: 'inicio',
    });
    if (sent) {
      addToast({
        severity: 'success',
        title: nd.testSentTitle,
        body: nd.testSentBody,
      });
    } else {
      addToast({
        severity: 'warning',
        title: nd.pushDeniedToastTitle,
        body: nd.pushDeniedToastBody,
      });
    }
  }, [language, addToast]);

  const handleTogglePush = useCallback(async () => {
    const nd = I18N[language].notifications;
    const currentPerm = getPushPermissionState();
    setPushPermission(currentPerm);

    if (currentPerm === 'unsupported') return;

    if (currentPerm === 'denied') {
      addToast({
        severity: 'warning',
        title: nd.pushDeniedToastTitle,
        body: nd.pushDeniedToastBody,
      });
      return;
    }

    if (currentPerm === 'granted') {
      const nextVal = !pushEnabled;
      setPushEnabled(nextVal);
      writePushPreference(nextVal);
      if (!nextVal) {
        webPushSyncKeyRef.current = '';
        void unsubscribeBrowserFromWebPush();
      }
      addToast({
        severity: nextVal ? 'success' : 'info',
        title: nextVal ? nd.pushEnabledToastTitle : nd.pushTitle,
        body: nextVal ? nd.pushEnabledToastBody : nd.pushDisabled,
      });
      return;
    }

    const result = await requestBrowserPushPermission();
    setPushPermission(result);
    if (result === 'granted') {
      clearPushInviteDismissal(adminPortalOpen ? 'admin' : 'hr');
      setPushEnabled(true);
      writePushPreference(true);
      addToast({
        severity: 'success',
        title: nd.pushEnabledToastTitle,
        body: nd.pushEnabledToastBody,
      });
      void dispatchBrowserPushNotification({
        title: nd.testSentTitle,
        body: nd.testSentBody,
        tag: adminPortalOpen ? 'lexadmin-push-enabled' : 'lexlabora-push-enabled',
        dedupKey: `push-enabled:${adminPortalOpen ? 'admin' : 'hr'}`,
        cooldownMs: 60 * 60 * 1000,
        portal: adminPortalOpen ? 'admin' : 'hr',
        section: 'inicio',
        adminTab: 'clients',
      });
    } else if (result === 'denied') {
      addToast({
        severity: 'warning',
        title: nd.pushDeniedToastTitle,
        body: nd.pushDeniedToastBody,
      });
    }
  }, [language, pushEnabled, adminPortalOpen, addToast]);

  // Listen for Service Worker notification click messages & direct Notification clicks
  useEffect(() => {
    const handleCustomOpen = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          section?: NavSection;
          processId?: string | null;
          hubTab?: HubTab | null;
        }>
      ).detail;
      if (detail?.section) {
        navigateToAlertTarget(detail.section, detail.processId ?? null, detail.hubTab ?? null);
      }
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'LEXLABORA_OPEN_ALERT' && event.data?.section) {
        navigateToAlertTarget(
          event.data.section as NavSection,
          event.data.processId ?? null,
          (event.data.hubTab as HubTab | null | undefined) ?? null
        );
      }
    };

    window.addEventListener('lexlabora-open-alert', handleCustomOpen);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.removeEventListener('lexlabora-open-alert', handleCustomOpen);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [navigateToAlertTarget]);

  // Apply deep-link query params when opened from a background Web Push notification click
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const qSection = url.searchParams.get('section') as NavSection | null;
      const qHubTab = url.searchParams.get('hubTab') as HubTab | null;
      const qPd = url.searchParams.get('pd');
      if (!qSection && !qHubTab && !qPd) return;

      const validSections = new Set<NavSection>([
        'inicio',
        'base_dados',
        'portal_trabalhador',
        'documentos',
        'advertencias',
        'processos',
        'fecho_contas',
        'atribuicoes',
        'relatorios',
        'definicoes',
        'suporte',
      ]);
      const targetSection = qSection && validSections.has(qSection) ? qSection : 'inicio';
      navigateToAlertTarget(targetSection, qPd || null, qHubTab || null);

      url.searchParams.delete('section');
      url.searchParams.delete('hubTab');
      url.searchParams.delete('pd');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch {
      // Ignore invalid URL state
    }
  }, [navigateToAlertTarget]);

  // Reset workspace notification trackers on workspace switch or sign-out
  useEffect(() => {
    initializedWorkspaceRef.current = null;
    seenProcessIdsRef.current = new Set();
    seenFollowUpIdsRef.current = new Set();
    seenTaskIdsRef.current = new Set();
    seenSigStatusRef.current = new Map();
    seenConvSigStatusRef.current = new Map();
    syncedWarningStateRef.current = new Set();
    syncedConvStateRef.current = new Set();
    portalReqsSettledRef.current = false;
    seenPortalReqIdsRef.current = new Set();
    portalFeedbacksSettledRef.current = false;
    seenPortalFeedbackIdsRef.current = new Set();
    portalDocsSettledRef.current = false;
    seenPortalDocIdsRef.current = new Set();
    workerSupportAlertedRef.current = null;
    setSignedCopyPrompt(null);
  }, [activeWorkspaceOwnerId]);

  const buildSignedCopyPromptForWarning = useCallback(
    (ticket: WarningSignatureTicket): Omit<SendSignedCopyModalProps, 'open' | 'onClose'> => {
      const matchedWarning = warnings.find((w) => w.id === ticket.warningId);
      const issuerMember = matchedWarning?.issuerEmail
        ? teamMembers.find(
            (m) => m.email.trim().toLowerCase() === matchedWarning.issuerEmail!.trim().toLowerCase()
          )
        : undefined;
      const signerName = ticket.signerName || ticket.employeeName;
      const signedAtIso = ticket.signedAtIso || new Date().toISOString();
      const docTitle = ticket.warningTitle || `Advertência Escrita — ${ticket.warningCode}`;
      const exportOptions: ExportDocumentOptions = {
        company,
        documentTitle: docTitle,
        referenceCode: matchedWarning?.code || ticket.warningCode,
        issuedDate: matchedWarning?.issuedDate || ticket.issuedDate || todayIso(),
        content: matchedWarning?.generatedContent || ticket.warningContent,
        employeeName: ticket.employeeName,
        employeeMec: ticket.employeeMec,
        signerName: issuerMember?.name || matchedWarning?.issuerName || company.legalRepresentative,
        signerRole:
          issuerMember?.title ||
          (issuerMember?.role === 'admin' ? 'Administrador / RH' : 'Instrutor / Recursos Humanos'),
        signerSignatureUrl: issuerMember?.signatureDataUrl || company.signatureDataUrl,
        isInstructorSigned: Boolean(issuerMember?.signatureDataUrl),
        includeWorkerReceipt: true,
        labels: I18N[language].document,
        workerSignatureInfo: {
          status: 'signed',
          signerName,
          signedAtIso,
          signatureDataUrl: ticket.signatureDataUrl,
          signerNote: ticket.signerNote,
          documentKind: 'warning',
          verificationCode: ticket.id.slice(0, 12).toUpperCase(),
        },
      };
      return {
        documentKind: 'warning',
        collectionName: 'warningSignatures',
        ticketId: ticket.id,
        referenceCode: ticket.warningCode,
        documentTitle: docTitle,
        company,
        workerName: signerName,
        workerEmail: ticket.signerEmail,
        extraCcEmail: matchedWarning?.issuerEmail || company.email,
        signedAtIso,
        alreadySentAtIso: ticket.signedCopySentAtIso,
        exportOptions,
      };
    },
    [company, language, teamMembers, warnings]
  );

  const buildSignedCopyPromptForConvocation = useCallback(
    (ticket: ConvocationSignatureTicket): Omit<SendSignedCopyModalProps, 'open' | 'onClose'> => {
      const matchedProc = processes.find((p) => p.id === ticket.processId);
      const instrMember = matchedProc?.instructorEmail
        ? teamMembers.find(
            (m) => m.email.trim().toLowerCase() === matchedProc.instructorEmail!.trim().toLowerCase()
          )
        : undefined;
      const signerName = ticket.signerName || ticket.employeeName;
      const signedAtIso = ticket.signedAtIso || new Date().toISOString();
      const docTitle = ticket.convocationTitle || `Convocatória — ${ticket.processCode}`;
      const exportOptions: ExportDocumentOptions = {
        company,
        documentTitle: docTitle,
        referenceCode: `${ticket.processCode}/F02`,
        issuedDate: matchedProc?.convocationDate || ticket.issuedDate || todayIso(),
        content: matchedProc?.docConvocatoria || ticket.convocationContent,
        employeeName: ticket.employeeName,
        employeeMec: ticket.employeeMec,
        signerName: instrMember?.name || matchedProc?.instructorName || company.legalRepresentative,
        signerRole: instrMember?.title || 'Instrutor do Processo Disciplinar',
        signerSignatureUrl: instrMember?.signatureDataUrl || company.signatureDataUrl,
        isInstructorSigned: Boolean(instrMember?.signatureDataUrl),
        includeWorkerReceipt: true,
        labels: I18N[language].document,
        workerSignatureInfo: {
          status: 'signed',
          signerName,
          signedAtIso,
          signatureDataUrl: ticket.signatureDataUrl,
          signerNote: ticket.signerNote,
          documentKind: 'convocation',
          verificationCode: ticket.id.slice(0, 12).toUpperCase(),
        },
      };
      return {
        documentKind: 'convocation',
        collectionName: 'convocationSignatures',
        ticketId: ticket.id,
        referenceCode: ticket.processCode,
        documentTitle: docTitle,
        company,
        workerName: signerName,
        workerEmail: ticket.signerEmail,
        extraCcEmail: matchedProc?.instructorEmail || company.email,
        signedAtIso,
        alreadySentAtIso: ticket.signedCopySentAtIso,
        exportOptions,
      };
    },
    [company, language, processes, teamMembers]
  );

  // Live electronic signature confirmation & auto-reconciliation for Written Warnings
  useEffect(() => {
    if (!user || !activeWorkspaceOwnerId || dataLoading) return;

    // Seed initial statuses without firing toasts on page load
    if (seenSigStatusRef.current.size === 0 && warningSignatures.length > 0) {
      for (const s of warningSignatures) {
        seenSigStatusRef.current.set(s.id, s.status);
      }
    } else {
      for (const s of warningSignatures) {
        const prevStatus = seenSigStatusRef.current.get(s.id);
        if (prevStatus && prevStatus !== s.status) {
          const canPushNow = pushPermission === 'granted' && pushEnabled;
          if (s.signerRole === 'worker' && s.status === 'signed') {
            const title = `Advertência Assinada (${s.warningCode})`;
            const body = formatElectronicSignatureDeclaration(
              s.signerName || s.employeeName,
              s.signedAtIso
            );
            const copyPrompt = buildSignedCopyPromptForWarning(s);
            addToast({
              severity: 'success',
              title,
              body,
              actionLabel: 'Enviar Anexo PDF',
              onAction: () => {
                setSignedCopyPrompt(copyPrompt);
              },
              durationMs: 12000,
            });
            setSignedCopyPrompt((prev) => prev ?? copyPrompt);
            if (canPushNow) {
              void dispatchBrowserPushNotification({
                title,
                body,
                tag: `warn-signed-${s.id}`,
                section: 'advertencias',
              });
            }
          } else if (s.signerRole === 'worker' && s.status === 'refused') {
            const title = `Recusa de Assinatura (${s.warningCode})`;
            const body = `${s.employeeName} recusou assinar. Acione 2 testemunhas por e-mail em Advertências.`;
            addToast({
              severity: 'warning',
              title,
              body,
              actionLabel: 'Abrir',
              onAction: () => {
                setPreselectedWarningId(s.warningId);
                startTransition(() => setSection('advertencias'));
              },
              durationMs: 10000,
            });
            if (canPushNow) {
              void dispatchBrowserPushNotification({
                title,
                body,
                tag: `warn-refused-${s.id}`,
                section: 'advertencias',
              });
            }
          } else if (
            (s.signerRole === 'witness1' || s.signerRole === 'witness2') &&
            s.status === 'signed'
          ) {
            const label = s.signerRole === 'witness1' ? 'Testemunha 1' : 'Testemunha 2';
            const title = `${label} Assinou (${s.warningCode})`;
            const body = `${s.signerName} assinou confirmando a entrega e recusa de ${s.employeeName}.`;
            addToast({
              severity: 'success',
              title,
              body,
              actionLabel: 'Abrir',
              onAction: () => {
                setPreselectedWarningId(s.warningId);
                startTransition(() => setSection('advertencias'));
              },
              durationMs: 9000,
            });
            if (canPushNow) {
              void dispatchBrowserPushNotification({
                title,
                body,
                tag: `warn-witness-${s.id}`,
                section: 'advertencias',
              });
            }
          }
        }
        seenSigStatusRef.current.set(s.id, s.status);
      }
    }

    // Reconcile Warning status & signatureState atomically in a single batch (guarded against repeat writes)
    const warningReconcileBatch = writeBatch(db);
    let warningReconcileCount = 0;

    for (const w of warnings) {
      if (w.status === 'Arquivada' || warningReconcileCount >= 400) continue;
      const tickets = warningSignatures.filter((t) => t.warningId === w.id);
      if (tickets.length === 0) continue;

      const workerSigned = tickets.some((t) => t.signerRole === 'worker' && t.status === 'signed');
      const workerRefused = tickets.some((t) => t.signerRole === 'worker' && t.status === 'refused');
      const w1Signed = tickets.some((t) => t.signerRole === 'witness1' && t.status === 'signed');
      const w2Signed = tickets.some((t) => t.signerRole === 'witness2' && t.status === 'signed');

      if (workerSigned && (w.status !== 'Assinada' || w.signatureState !== 'signed_worker')) {
        const key = `${w.id}:signed_worker`;
        if (!syncedWarningStateRef.current.has(key)) {
          syncedWarningStateRef.current.add(key);
          warningReconcileBatch.update(doc(db, 'warnings', w.id), {
            status: 'Assinada',
            signatureState: 'signed_worker',
            issuedDate: w.issuedDate || new Date().toISOString().slice(0, 10),
            updatedAt: serverTimestamp(),
          });
          warningReconcileCount += 1;
        }
      } else if (w1Signed && w2Signed && w.signatureState !== 'witnessed_refusal') {
        const key = `${w.id}:witnessed_refusal`;
        if (!syncedWarningStateRef.current.has(key)) {
          syncedWarningStateRef.current.add(key);
          warningReconcileBatch.update(doc(db, 'warnings', w.id), {
            signatureState: 'witnessed_refusal',
            updatedAt: serverTimestamp(),
          });
          warningReconcileCount += 1;
        }
      } else if (
        workerRefused &&
        !(w1Signed && w2Signed) &&
        w.signatureState !== 'refused_pending_witnesses'
      ) {
        const key = `${w.id}:refused_pending_witnesses`;
        if (!syncedWarningStateRef.current.has(key)) {
          syncedWarningStateRef.current.add(key);
          warningReconcileBatch.update(doc(db, 'warnings', w.id), {
            signatureState: 'refused_pending_witnesses',
            updatedAt: serverTimestamp(),
          });
          warningReconcileCount += 1;
        }
      }
    }

    if (warningReconcileCount > 0) {
      void warningReconcileBatch.commit().catch(() => {});
    }
  }, [
    user,
    activeWorkspaceOwnerId,
    dataLoading,
    warningSignatures,
    warnings,
    addToast,
    pushPermission,
    pushEnabled,
    buildSignedCopyPromptForWarning,
  ]);

  // Live electronic signature confirmation & auto-reconciliation for Disciplinary Convocations
  useEffect(() => {
    if (!user || !activeWorkspaceOwnerId || dataLoading) return;

    if (seenConvSigStatusRef.current.size === 0 && convocationSignatures.length > 0) {
      for (const s of convocationSignatures) {
        seenConvSigStatusRef.current.set(s.id, s.status);
      }
    } else {
      for (const s of convocationSignatures) {
        const prevStatus = seenConvSigStatusRef.current.get(s.id);
        if (prevStatus && prevStatus !== s.status) {
          const canPushNow = pushPermission === 'granted' && pushEnabled;
          if (s.signerRole === 'worker' && s.status === 'signed') {
            const title = `Convocatória Assinada (${s.processCode})`;
            const body = formatElectronicSignatureDeclaration(
              s.signerName || s.employeeName,
              s.signedAtIso
            );
            const copyPrompt = buildSignedCopyPromptForConvocation(s);
            addToast({
              severity: 'success',
              title,
              body,
              actionLabel: 'Enviar Anexo PDF',
              onAction: () => {
                setSignedCopyPrompt(copyPrompt);
              },
              durationMs: 12000,
            });
            setSignedCopyPrompt((prev) => prev ?? copyPrompt);
            if (canPushNow) {
              void dispatchBrowserPushNotification({
                title,
                body,
                tag: `conv-signed-${s.id}`,
                section: 'processos',
                processId: s.processId,
              });
            }
          } else if (s.signerRole === 'worker' && s.status === 'refused') {
            const title = `Recusa na Convocatória (${s.processCode})`;
            const body = `${s.employeeName} recusou assinar a Convocatória. Acione 2 testemunhas por e-mail no processo.`;
            addToast({
              severity: 'warning',
              title,
              body,
              actionLabel: 'Abrir Processo',
              onAction: () => {
                setPreselectedPdId(s.processId);
                startTransition(() => setSection('processos'));
              },
              durationMs: 10000,
            });
            if (canPushNow) {
              void dispatchBrowserPushNotification({
                title,
                body,
                tag: `conv-refused-${s.id}`,
                section: 'processos',
                processId: s.processId,
              });
            }
          } else if (
            (s.signerRole === 'witness1' || s.signerRole === 'witness2') &&
            s.status === 'signed'
          ) {
            const label = s.signerRole === 'witness1' ? 'Testemunha 1' : 'Testemunha 2';
            const title = `${label} Assinou Convocatória (${s.processCode})`;
            const body = `${s.signerName} assinou confirmando a entrega e recusa de ${s.employeeName}.`;
            addToast({
              severity: 'success',
              title,
              body,
              actionLabel: 'Abrir Processo',
              onAction: () => {
                setPreselectedPdId(s.processId);
                startTransition(() => setSection('processos'));
              },
              durationMs: 9000,
            });
            if (canPushNow) {
              void dispatchBrowserPushNotification({
                title,
                body,
                tag: `conv-witness-${s.id}`,
                section: 'processos',
                processId: s.processId,
              });
            }
          }
        }
        seenConvSigStatusRef.current.set(s.id, s.status);
      }
    }

    // Reconcile DisciplinaryProcess convocationSignatureState atomically in a single batch
    const convReconcileBatch = writeBatch(db);
    let convReconcileCount = 0;

    for (const p of processes) {
      if (p.status === 'Arquivado' || convReconcileCount >= 400) continue;
      const tickets = convocationSignatures.filter((t) => t.processId === p.id);
      if (tickets.length === 0) continue;

      const workerSigned = tickets.some((t) => t.signerRole === 'worker' && t.status === 'signed');
      const workerRefused = tickets.some((t) => t.signerRole === 'worker' && t.status === 'refused');
      const w1Signed = tickets.some((t) => t.signerRole === 'witness1' && t.status === 'signed');
      const w2Signed = tickets.some((t) => t.signerRole === 'witness2' && t.status === 'signed');

      if (workerSigned && p.convocationSignatureState !== 'signed_worker') {
        const key = `${p.id}:signed_worker`;
        if (!syncedConvStateRef.current.has(key)) {
          syncedConvStateRef.current.add(key);
          convReconcileBatch.update(doc(db, 'disciplinaryProcesses', p.id), {
            convocationSignatureState: 'signed_worker',
            updatedAt: serverTimestamp(),
          });
          convReconcileCount += 1;
        }
      } else if (w1Signed && w2Signed && p.convocationSignatureState !== 'witnessed_refusal') {
        const key = `${p.id}:witnessed_refusal`;
        if (!syncedConvStateRef.current.has(key)) {
          syncedConvStateRef.current.add(key);
          convReconcileBatch.update(doc(db, 'disciplinaryProcesses', p.id), {
            convocationSignatureState: 'witnessed_refusal',
            updatedAt: serverTimestamp(),
          });
          convReconcileCount += 1;
        }
      } else if (
        workerRefused &&
        !(w1Signed && w2Signed) &&
        p.convocationSignatureState !== 'refused_pending_witnesses'
      ) {
        const key = `${p.id}:refused_pending_witnesses`;
        if (!syncedConvStateRef.current.has(key)) {
          syncedConvStateRef.current.add(key);
          convReconcileBatch.update(doc(db, 'disciplinaryProcesses', p.id), {
            convocationSignatureState: 'refused_pending_witnesses',
            updatedAt: serverTimestamp(),
          });
          convReconcileCount += 1;
        }
      }
    }

    if (convReconcileCount > 0) {
      void convReconcileBatch.commit().catch(() => {});
    }
  }, [
    user,
    activeWorkspaceOwnerId,
    dataLoading,
    convocationSignatures,
    processes,
    addToast,
    pushPermission,
    pushEnabled,
    buildSignedCopyPromptForConvocation,
  ]);

  // Zero-repetition OS Push Notification monitoring for deadlines, new cases, follow-ups, and synchronized tasks
  useEffect(() => {
    if (!user || !activeWorkspaceOwnerId || dataLoading || adminPortalOpen) return;
    const nd = I18N[language].notifications;
    const canPush = pushPermission === 'granted' && pushEnabled;
    const scope = activeWorkspaceOwnerId;

    if (initializedWorkspaceRef.current !== scope) {
      initializedWorkspaceRef.current = scope;
      const persisted = readSeenWorkspaceEntities(scope);
      const currentProcIds = processes.map((p) => p.id);
      const currentFollowUpIds = followUps.map((f) => f.id);
      const currentTaskIds = workerTasks.map((t) => t.id);

      if (!persisted) {
        // First-ever load in this browser for this workspace: seed seen IDs silently so historical data never floods
        seenProcessIdsRef.current = new Set(currentProcIds);
        seenFollowUpIdsRef.current = new Set(currentFollowUpIds);
        seenTaskIdsRef.current = new Set(currentTaskIds);
        writeSeenWorkspaceEntities(scope, {
          processes: currentProcIds,
          followUps: currentFollowUpIds,
          tasks: currentTaskIds,
        });
      } else {
        seenProcessIdsRef.current = new Set([...persisted.processes, ...currentProcIds]);
        seenFollowUpIdsRef.current = new Set([...persisted.followUps, ...currentFollowUpIds]);
        seenTaskIdsRef.current = new Set([...persisted.tasks, ...currentTaskIds]);
        writeSeenWorkspaceEntities(scope, {
          processes: Array.from(seenProcessIdsRef.current),
          followUps: Array.from(seenFollowUpIdsRef.current),
          tasks: Array.from(seenTaskIdsRef.current),
        });
      }

      if (complianceAlerts.length > 0 && canPush) {
        const notified = readNotifiedFingerprints(scope);
        const freshAlerts = complianceAlerts.filter(
          (a) => !readAlertIds.has(a.id) && !notified.has(a.fingerprint)
        );
        if (freshAlerts.length > 0) {
          freshAlerts.forEach((a) => notified.add(a.fingerprint));
          writeNotifiedFingerprints(notified, scope);

          if (freshAlerts.length > 2) {
            const top = freshAlerts[0];
            void dispatchBrowserPushNotification({
              title: `${freshAlerts.length} alertas prioritários · Lexylabora`,
              body: `Mais urgente: ${top.title} — ${top.body}`,
              tag: `hr-batch-${scope}`,
              dedupKey: `hr-batch:${scope}:${top.fingerprint}:${freshAlerts.length}`,
              section: top.targetSection,
              processId: top.processId,
              hubTab: top.hubTab ?? null,
            });
          } else {
            freshAlerts.forEach((alert) => {
              void dispatchBrowserPushNotification({
                title: alert.title,
                body: alert.body,
                tag: alert.fingerprint,
                dedupKey: `hr-alert:${scope}:${alert.fingerprint}`,
                section: alert.targetSection,
                processId: alert.processId,
                hubTab: alert.hubTab ?? null,
              });
            });
          }
        }
      }
      return;
    }

    let seenUpdated = false;

    for (const p of processes) {
      if (!seenProcessIdsRef.current.has(p.id)) {
        seenProcessIdsRef.current.add(p.id);
        seenUpdated = true;
        if (canPush) {
          void dispatchBrowserPushNotification({
            title: nd.newAssignmentTitle,
            body: `${p.code} · ${p.employeeName}`,
            tag: `pd-new-${p.id}`,
            dedupKey: `hr-pd-new:${scope}:${p.id}`,
            section: 'processos',
            processId: p.id,
          });
        }
      }
    }

    for (const fu of followUps) {
      if (!seenFollowUpIdsRef.current.has(fu.id)) {
        seenFollowUpIdsRef.current.add(fu.id);
        seenUpdated = true;
        if (canPush) {
          void dispatchBrowserPushNotification({
            title: nd.newFollowUpTitle,
            body: `${fu.processCode} · ${fu.title}`,
            tag: `fu-new-${fu.id}`,
            dedupKey: `hr-fu-new:${scope}:${fu.id}`,
            section: 'atribuicoes',
            processId: fu.processId || null,
          });
        }
      }
    }

    for (const t of workerTasks) {
      if (!seenTaskIdsRef.current.has(t.id)) {
        seenTaskIdsRef.current.add(t.id);
        seenUpdated = true;
      }
    }

    if (seenUpdated) {
      writeSeenWorkspaceEntities(scope, {
        processes: Array.from(seenProcessIdsRef.current),
        followUps: Array.from(seenFollowUpIdsRef.current),
        tasks: Array.from(seenTaskIdsRef.current),
      });
    }

    if (canPush) {
      const notified = readNotifiedFingerprints(scope);
      const freshAlerts = complianceAlerts.filter(
        (a) => !readAlertIds.has(a.id) && !notified.has(a.fingerprint)
      );
      if (freshAlerts.length > 0) {
        freshAlerts.forEach((a) => notified.add(a.fingerprint));
        writeNotifiedFingerprints(notified, scope);

        if (freshAlerts.length > 2) {
          const top = freshAlerts[0];
          void dispatchBrowserPushNotification({
            title: `${freshAlerts.length} novos lembretes · Lexylabora`,
            body: `Mais urgente: ${top.title} — ${top.body}`,
            tag: `hr-batch-${scope}`,
            dedupKey: `hr-batch:${scope}:${top.fingerprint}:${freshAlerts.length}`,
            section: top.targetSection,
            processId: top.processId,
            hubTab: top.hubTab ?? null,
          });
        } else {
          freshAlerts.forEach((alert) => {
            void dispatchBrowserPushNotification({
              title: alert.title,
              body: alert.body,
              tag: alert.fingerprint,
              dedupKey: `hr-alert:${scope}:${alert.fingerprint}`,
              section: alert.targetSection,
              processId: alert.processId,
              hubTab: alert.hubTab ?? null,
            });
          });
        }
      }
    }
  }, [
    user,
    activeWorkspaceOwnerId,
    dataLoading,
    adminPortalOpen,
    processes,
    followUps,
    workerTasks,
    complianceAlerts,
    readAlertIds,
    language,
    pushPermission,
    pushEnabled,
  ]);

  const matchedAdheredPlan = useMemo(() => {
    if (!mySubscription) return null;
    if (mySubscription.planId) {
      const byId = subscriptionPlans.find((p) => p.id === mySubscription.planId);
      if (byId) return byId;
    }
    const subNameNorm = (mySubscription.planName || '').trim().toLowerCase();
    if (subNameNorm) {
      const byName = subscriptionPlans.find(
        (p) => p.name.trim().toLowerCase() === subNameNorm
      );
      if (byName) return byName;
    }
    return null;
  }, [mySubscription, subscriptionPlans]);

  const allowedClientMenusSet = useMemo(() => {
    let planMenusSet: Set<ClientMenuId> | null = null;
    if (
      !isBackofficePrivileged &&
      matchedAdheredPlan &&
      Array.isArray(matchedAdheredPlan.allowedMenus) &&
      matchedAdheredPlan.allowedMenus.length > 0
    ) {
      planMenusSet = new Set<ClientMenuId>(matchedAdheredPlan.allowedMenus);
    }

    // Enforce granular menus assigned by the workspace Admin to invited instructors/admins/team members
    if (!workspaceHierarchy.isOwner && currentMember) {
      const memberMenus = sanitizeAllowedMenus(currentMember.allowedMenus);
      if (memberMenus.length > 0) {
        if (planMenusSet) {
          const intersection = memberMenus.filter((id) => planMenusSet!.has(id));
          return new Set<ClientMenuId>(intersection.length > 0 ? intersection : memberMenus);
        }
        return new Set<ClientMenuId>(memberMenus);
      }
    }

    return planMenusSet;
  }, [isBackofficePrivileged, matchedAdheredPlan, workspaceHierarchy.isOwner, currentMember]);

  const allowedAiEngines = useMemo<PlanAiEngineId[]>(() => {
    if (isBackofficePrivileged) return [...PLAN_AI_ENGINE_IDS];
    if (matchedAdheredPlan && Array.isArray(matchedAdheredPlan.allowedAiEngines)) {
      return matchedAdheredPlan.allowedAiEngines.filter((id): id is PlanAiEngineId =>
        PLAN_AI_ENGINE_IDS.includes(id)
      );
    }
    return [...PLAN_AI_ENGINE_IDS];
  }, [isBackofficePrivileged, matchedAdheredPlan]);

  const allowLexinaChatbot = useMemo<boolean>(() => {
    if (isBackofficePrivileged) return true;
    if (matchedAdheredPlan && typeof matchedAdheredPlan.allowLexinaChatbot === 'boolean') {
      return matchedAdheredPlan.allowLexinaChatbot;
    }
    return true;
  }, [isBackofficePrivileged, matchedAdheredPlan]);

  useEffect(() => {
    setEnforcedPlanAiEngines(isBackofficePrivileged ? null : allowedAiEngines);
    return () => {
      setEnforcedPlanAiEngines(null);
    };
  }, [isBackofficePrivileged, allowedAiEngines]);

  const planAccessValue = useMemo(
    () => ({
      allowedAiEngines,
      allowLexinaChatbot,
      onOpenUpgradePlan: () => setClientPlanModalOpen(true),
    }),
    [allowedAiEngines, allowLexinaChatbot]
  );

  const visibleNavItems = useMemo(() => {
    if (!allowedClientMenusSet) return NAV_ITEMS;
    const filtered = NAV_ITEMS.filter(
      (item) => item.id === 'suporte' || allowedClientMenusSet.has(item.id as ClientMenuId)
    );
    return filtered.length > 0 ? filtered : NAV_ITEMS;
  }, [allowedClientMenusSet]);

  useEffect(() => {
    if (!allowedClientMenusSet) return;
    if (
      section !== 'suporte' &&
      !allowedClientMenusSet.has(section as ClientMenuId) &&
      visibleNavItems.length > 0
    ) {
      setSection(visibleNavItems[0].id);
    }
  }, [allowedClientMenusSet, section, visibleNavItems]);

  const canMonitorWorkerPortalQueues =
    Boolean(user) &&
    Boolean(activeWorkspaceOwnerId) &&
    emailVerified &&
    !dataLoading &&
    !adminPortalOpen &&
    (!allowedClientMenusSet || allowedClientMenusSet.has('portal_trabalhador'));

  // Global real-time listeners for Solicitações, Sugestões & Reclamações, and Documentos Pessoais
  useEffect(() => {
    if (!canMonitorWorkerPortalQueues || !activeWorkspaceOwnerId) {
      portalReqsSettledRef.current = false;
      seenPortalReqIdsRef.current = new Set();
      portalFeedbacksSettledRef.current = false;
      seenPortalFeedbackIdsRef.current = new Set();
      portalDocsSettledRef.current = false;
      seenPortalDocIdsRef.current = new Set();
      return;
    }

    const scope = activeWorkspaceOwnerId;
    const canPushNow = pushPermission === 'granted' && pushEnabled;
    const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
    const isRecentIso = (iso?: string) => {
      if (!iso) return false;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) && Date.now() - ms <= RECENT_WINDOW_MS;
    };

    const unsubReqs = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', scope, 'requests'),
        orderBy('createdAtIso', 'desc'),
        limit(40)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkerRequestRecord, 'id'>),
        }));

        if (!portalReqsSettledRef.current) {
          portalReqsSettledRef.current = true;
          list.forEach((r) => seenPortalReqIdsRef.current.add(r.id));
          const recentPending = list.filter(
            (r) => !r.deletedAtIso && r.status === 'pendente' && !r.archived && isRecentIso(r.createdAtIso)
          );
          if (canPushNow && recentPending.length > 0) {
            if (recentPending.length <= 2) {
              recentPending.forEach((r) => {
                const typeLabel =
                  WORKER_REQUEST_TYPE_CATALOG.find((c) => c.id === r.requestType)?.label ||
                  'Solicitação';
                void dispatchBrowserPushNotification({
                  title: `Nova Solicitação · ${typeLabel}`,
                  body: `${r.employeeName}${r.employeeMec ? ` (${r.employeeMec})` : ''} — ${r.subject}`,
                  tag: `portal-req-${r.id}`,
                  dedupKey: `hr-portal-req:${scope}:${r.id}`,
                  section: 'portal_trabalhador',
                  hubTab: 'requests',
                });
              });
            } else {
              const latest = recentPending[0];
              void dispatchBrowserPushNotification({
                title: `${recentPending.length} novas Solicitações no Portal`,
                body: `Mais recente: ${latest.employeeName} — ${latest.subject}`,
                tag: `portal-req-batch-${scope}`,
                dedupKey: `hr-portal-req-batch:${scope}:${latest.id}`,
                section: 'portal_trabalhador',
                hubTab: 'requests',
              });
            }
          }
          return;
        }

        for (const r of list) {
          if (seenPortalReqIdsRef.current.has(r.id)) continue;
          seenPortalReqIdsRef.current.add(r.id);
          if (r.deletedAtIso || r.status === 'cancelado' || r.archived) continue;

          const typeLabel =
            WORKER_REQUEST_TYPE_CATALOG.find((c) => c.id === r.requestType)?.label ||
            'Solicitação';
          const title = `Nova Solicitação · ${typeLabel}`;
          const body = `${r.employeeName}${r.employeeMec ? ` (${r.employeeMec})` : ''} — ${r.subject}`;

          addToast({
            severity: 'info',
            title,
            body,
            actionLabel: 'Abrir',
            onAction: () => navigateToAlertTarget('portal_trabalhador', null, 'requests'),
            durationMs: 9000,
          });
          if (canPushNow) {
            void dispatchBrowserPushNotification({
              title,
              body,
              tag: `portal-req-${r.id}`,
              dedupKey: `hr-portal-req:${scope}:${r.id}`,
              section: 'portal_trabalhador',
              hubTab: 'requests',
            });
          }
        }
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (portal requests push):', err instanceof Error ? err.message : err);
      }
    );

    const unsubFeedbacks = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', scope, 'feedbacks'),
        orderBy('createdAtIso', 'desc'),
        limit(40)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkerFeedbackRecord, 'id'>),
        }));

        if (!portalFeedbacksSettledRef.current) {
          portalFeedbacksSettledRef.current = true;
          list.forEach((f) => seenPortalFeedbackIdsRef.current.add(f.id));
          const recentPending = list.filter(
            (f) => !f.deletedAtIso && f.status === 'recebida' && isRecentIso(f.createdAtIso)
          );
          if (canPushNow && recentPending.length > 0) {
            if (recentPending.length <= 2) {
              recentPending.forEach((f) => {
                const kindLabel =
                  WORKER_FEEDBACK_KIND_LABELS[f.kind] || 'Sugestão / Reclamação';
                const sender = f.anonymous
                  ? 'Anónimo'
                  : `${f.employeeName}${f.employeeMec ? ` (${f.employeeMec})` : ''}`;
                void dispatchBrowserPushNotification({
                  title: `${kindLabel} · Portal do Trabalhador`,
                  body: `${sender} — ${f.subject}`,
                  tag: `portal-fb-${f.id}`,
                  dedupKey: `hr-portal-fb:${scope}:${f.id}`,
                  section: 'portal_trabalhador',
                  hubTab: 'feedback',
                });
              });
            } else {
              const latest = recentPending[0];
              void dispatchBrowserPushNotification({
                title: `${recentPending.length} novas Sugestões & Reclamações`,
                body: `Mais recente: ${latest.subject}`,
                tag: `portal-fb-batch-${scope}`,
                dedupKey: `hr-portal-fb-batch:${scope}:${latest.id}`,
                section: 'portal_trabalhador',
                hubTab: 'feedback',
              });
            }
          }
          return;
        }

        for (const f of list) {
          if (seenPortalFeedbackIdsRef.current.has(f.id)) continue;
          seenPortalFeedbackIdsRef.current.add(f.id);
          if (f.deletedAtIso || f.status === 'arquivada') continue;

          const kindLabel = WORKER_FEEDBACK_KIND_LABELS[f.kind] || 'Sugestão / Reclamação';
          const sender = f.anonymous
            ? 'Anónimo'
            : `${f.employeeName}${f.employeeMec ? ` (${f.employeeMec})` : ''}`;
          const title = `${kindLabel} · Portal do Trabalhador`;
          const body = `${sender} — ${f.subject}`;
          const severity =
            f.kind === 'reclamacao' ||
            f.kind === 'denuncia' ||
            f.priority === 'urgente' ||
            f.priority === 'alta'
              ? 'warning'
              : 'info';

          addToast({
            severity,
            title,
            body,
            actionLabel: 'Abrir',
            onAction: () => navigateToAlertTarget('portal_trabalhador', null, 'feedback'),
            durationMs: 9000,
          });
          if (canPushNow) {
            void dispatchBrowserPushNotification({
              title,
              body,
              tag: `portal-fb-${f.id}`,
              dedupKey: `hr-portal-fb:${scope}:${f.id}`,
              section: 'portal_trabalhador',
              hubTab: 'feedback',
            });
          }
        }
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (portal feedbacks push):', err instanceof Error ? err.message : err);
      }
    );

    const unsubDocs = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', scope, 'personalDocs'),
        orderBy('uploadedAtIso', 'desc'),
        limit(40)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkerPersonalDocRecord, 'id'>),
        }));

        if (!portalDocsSettledRef.current) {
          portalDocsSettledRef.current = true;
          list.forEach((p) => seenPortalDocIdsRef.current.add(p.id));
          const recentPending = list.filter(
            (p) => p.status === 'pendente' && isRecentIso(p.uploadedAtIso)
          );
          if (canPushNow && recentPending.length > 0) {
            if (recentPending.length <= 2) {
              recentPending.forEach((p) => {
                const catLabel =
                  WORKER_PERSONAL_DOC_CATEGORY_LABELS[p.category] || 'Documento Pessoal';
                void dispatchBrowserPushNotification({
                  title: `Novo Documento Pessoal · ${catLabel}`,
                  body: `${p.employeeName}${p.employeeMec ? ` (${p.employeeMec})` : ''} — ${
                    p.title || p.fileName
                  }`,
                  tag: `portal-pdoc-${p.id}`,
                  dedupKey: `hr-portal-pdoc:${scope}:${p.id}`,
                  section: 'portal_trabalhador',
                  hubTab: 'personalDocs',
                });
              });
            } else {
              const latest = recentPending[0];
              void dispatchBrowserPushNotification({
                title: `${recentPending.length} novos Documentos Pessoais`,
                body: `Mais recente: ${latest.employeeName} — ${latest.title || latest.fileName}`,
                tag: `portal-pdoc-batch-${scope}`,
                dedupKey: `hr-portal-pdoc-batch:${scope}:${latest.id}`,
                section: 'portal_trabalhador',
                hubTab: 'personalDocs',
              });
            }
          }
          return;
        }

        for (const p of list) {
          if (seenPortalDocIdsRef.current.has(p.id)) continue;
          seenPortalDocIdsRef.current.add(p.id);
          if (p.status !== 'pendente') continue;

          const catLabel =
            WORKER_PERSONAL_DOC_CATEGORY_LABELS[p.category] || 'Documento Pessoal';
          const title = `Novo Documento Pessoal · ${catLabel}`;
          const body = `${p.employeeName}${p.employeeMec ? ` (${p.employeeMec})` : ''} — ${
            p.title || p.fileName
          }`;

          addToast({
            severity: 'info',
            title,
            body,
            actionLabel: 'Abrir',
            onAction: () => navigateToAlertTarget('portal_trabalhador', null, 'personalDocs'),
            durationMs: 9000,
          });
          if (canPushNow) {
            void dispatchBrowserPushNotification({
              title,
              body,
              tag: `portal-pdoc-${p.id}`,
              dedupKey: `hr-portal-pdoc:${scope}:${p.id}`,
              section: 'portal_trabalhador',
              hubTab: 'personalDocs',
            });
          }
        }
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('Firestore listener (portal personalDocs push):', err instanceof Error ? err.message : err);
      }
    );

    return () => {
      unsubReqs();
      unsubFeedbacks();
      unsubDocs();
    };
  }, [
    canMonitorWorkerPortalQueues,
    activeWorkspaceOwnerId,
    pushPermission,
    pushEnabled,
    addToast,
    navigateToAlertTarget,
  ]);

  // Global real-time OS browser notifications for Worker Technical Support (Apoio Técnico)
  useEffect(() => {
    if (!canMonitorWorkerPortalQueues || !activeWorkspaceOwnerId) {
      workerSupportAlertedRef.current = null;
      return;
    }

    const scope = activeWorkspaceOwnerId;
    const canPushNow = pushPermission === 'granted' && pushEnabled;

    if (workerSupportAlertedRef.current === null) {
      if (myWorkerSupportTickets.length > 0) {
        workerSupportAlertedRef.current = new Set(
          myWorkerSupportTickets.map((t) => `${t.id}:${t.lastMessageAtIso || t.createdAtIso || ''}`)
        );
        const recentOpen = myWorkerSupportTickets.filter((t) => {
          if (t.deletedAtIso || t.status === 'resolvido' || t.status === 'fechado') return false;
          const lastMsg = t.messages?.[t.messages.length - 1];
          const fromWorker = !lastMsg || lastMsg.senderType === 'worker';
          if (!fromWorker) return false;
          const ms = Date.parse(t.lastMessageAtIso || t.createdAtIso || '');
          return Number.isFinite(ms) && Date.now() - ms <= 24 * 60 * 60 * 1000;
        });
        if (canPushNow && recentOpen.length > 0) {
          if (recentOpen.length <= 2) {
            recentOpen.forEach((t) => {
              const catLabel = WORKER_SUPPORT_CATEGORY_LABELS[t.category] || 'Apoio Técnico';
              void dispatchBrowserPushNotification({
                title: `Apoio Técnico (${t.ticketNumber || 'Ticket'}) · ${catLabel}`,
                body: `${t.employeeName}${t.employeeMec ? ` (${t.employeeMec})` : ''} — ${t.subject}`,
                tag: `portal-sup-${t.id}`,
                dedupKey: `hr-portal-sup:${scope}:${t.id}:${t.lastMessageAtIso || t.createdAtIso || 'init'}`,
                section: 'portal_trabalhador',
                hubTab: 'support',
              });
            });
          } else {
            const latest = recentOpen[0];
            void dispatchBrowserPushNotification({
              title: `${recentOpen.length} pedidos de Apoio Técnico abertos`,
              body: `Mais recente: ${latest.employeeName} — ${latest.subject}`,
              tag: `portal-sup-batch-${scope}`,
              dedupKey: `hr-portal-sup-batch:${scope}:${latest.id}:${latest.lastMessageAtIso || 'init'}`,
              section: 'portal_trabalhador',
              hubTab: 'support',
            });
          }
        }
      }
      return;
    }

    for (const t of myWorkerSupportTickets) {
      const tsKey = t.lastMessageAtIso || t.createdAtIso || '';
      const sig = `${t.id}:${tsKey}`;
      if (workerSupportAlertedRef.current.has(sig)) continue;
      workerSupportAlertedRef.current.add(sig);

      if (t.deletedAtIso || t.status === 'resolvido' || t.status === 'fechado') continue;
      const lastMsg = t.messages?.[t.messages.length - 1];
      const isWorkerEvent = !lastMsg || lastMsg.senderType === 'worker';
      if (!isWorkerEvent) continue;

      const catLabel = WORKER_SUPPORT_CATEGORY_LABELS[t.category] || 'Apoio Técnico';
      const title = `Apoio Técnico (${t.ticketNumber || 'Ticket'}) · ${catLabel}`;
      const body = `${t.employeeName}${t.employeeMec ? ` (${t.employeeMec})` : ''} — ${t.subject}`;
      const severity = t.priority === 'urgente' || t.priority === 'alta' ? 'warning' : 'info';

      addToast({
        severity,
        title,
        body,
        actionLabel: 'Abrir',
        onAction: () => navigateToAlertTarget('portal_trabalhador', null, 'support'),
        durationMs: 9000,
      });
      if (canPushNow) {
        void dispatchBrowserPushNotification({
          title,
          body,
          tag: `portal-sup-${t.id}`,
          dedupKey: `hr-portal-sup:${scope}:${t.id}:${tsKey || 'new'}`,
          section: 'portal_trabalhador',
          hubTab: 'support',
        });
      }
    }
  }, [
    canMonitorWorkerPortalQueues,
    activeWorkspaceOwnerId,
    myWorkerSupportTickets,
    pushPermission,
    pushEnabled,
    addToast,
    navigateToAlertTarget,
  ]);

  const handleAdminExternalNotify = useCallback(
    (title: string, body: string, dedupKey?: string, adminTab?: string, itemId?: string | null) => {
      addToast({
        severity: inferFeedbackSeverity(title, body),
        title,
        body,
      });
      if (
        adminSettings.externalPushEnabled !== false &&
        pushPermission === 'granted' &&
        pushEnabled
      ) {
        const cleanDedup = dedupKey || `admin-evt:${title}:${body}`;
        void dispatchBrowserPushNotification({
          title,
          body,
          tag: cleanDedup,
          dedupKey: cleanDedup,
          cooldownMs: dedupKey ? Number.POSITIVE_INFINITY : 12_000,
          portal: 'admin',
          adminTab,
          itemId,
        });
      }
    },
    [addToast, adminSettings.externalPushEnabled, pushPermission, pushEnabled]
  );

  // Notify online Supplier Admin via OS push when a brand-new client ticket or reply arrives
  useEffect(() => {
    if (!adminPortalOpen) {
      adminTicketAlertedRef.current = null;
      return;
    }
    if (adminTicketAlertedRef.current === null) {
      if (adminSupportTickets.length > 0) {
        adminTicketAlertedRef.current = new Set(
          adminSupportTickets.map((t) => `${t.id}:${t.lastMessageAtIso || ''}`)
        );
      }
      return;
    }
    for (const t of adminSupportTickets) {
      const sig = `${t.id}:${t.lastMessageAtIso || ''}`;
      if (!adminTicketAlertedRef.current.has(sig)) {
        adminTicketAlertedRef.current.add(sig);
        if (hasUnreadClientReplyForAdmin(t)) {
          const originSuffix =
            t.originEnvironment === 'worker_escalated'
              ? ' [Escalado /worker]'
              : t.originEnvironment === 'blocked_gate'
                ? ' [Conta Bloqueada]'
                : '';
          handleAdminExternalNotify(
            `Novo Suporte · ${t.ticketNumber}${originSuffix}`,
            `${t.companyName || t.clientName}: ${t.subject}`,
            `admin-ticket:${t.id}:${t.lastMessageAtIso || 'v1'}`,
            'support',
            t.id
          );
        }
      }
    }
  }, [adminPortalOpen, adminSupportTickets, handleAdminExternalNotify]);

  const handleNavigateSection = useCallback(
    (sec: NavSection) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has(sec as ClientMenuId)) {
        return;
      }
      startTransition(() => {
        setSection(sec);
      });
    },
    [allowedClientMenusSet]
  );

  const handleOpenProcess = useCallback(
    (processId: string) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has('processos')) return;
      setPreselectedPdId(processId);
      startTransition(() => setSection('processos'));
    },
    [allowedClientMenusSet]
  );

  const handleOpenWarning = useCallback(
    (warningId: string) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has('advertencias')) return;
      setPreselectedWarningId(warningId);
      startTransition(() => setSection('advertencias'));
    },
    [allowedClientMenusSet]
  );

  const handleStartWarningForEmployee = useCallback(
    (empId: string) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has('advertencias')) return;
      setPreselectedWarningEmpId(empId);
      startTransition(() => setSection('advertencias'));
    },
    [allowedClientMenusSet]
  );

  const handleStartProcessForEmployee = useCallback(
    (empId: string) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has('processos')) return;
      setPreselectedPdEmpId(empId);
      startTransition(() => setSection('processos'));
    },
    [allowedClientMenusSet]
  );

  const handleStartSettlementForEmployee = useCallback(
    (empId: string) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has('fecho_contas')) return;
      setPreselectedSettlementProcessId(null);
      setPreselectedSettlementEmpId(empId);
      startTransition(() => setSection('fecho_contas'));
    },
    [allowedClientMenusSet]
  );

  const handleStartDocumentForEmployee = useCallback(
    (empId: string) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has('documentos')) return;
      setPreselectedDocEmpId(empId);
      startTransition(() => setSection('documentos'));
    },
    [allowedClientMenusSet]
  );

  const handleClearPreselectedDocEmp = useCallback(() => {
    setPreselectedDocEmpId(null);
  }, []);

  const handleStartSettlementForProcess = useCallback(
    (procId: string) => {
      if (allowedClientMenusSet && !allowedClientMenusSet.has('fecho_contas')) return;
      setPreselectedSettlementEmpId(null);
      setPreselectedSettlementProcessId(procId);
      startTransition(() => setSection('fecho_contas'));
    },
    [allowedClientMenusSet]
  );

  const handleClearSettlementPreselections = useCallback(() => {
    setPreselectedSettlementEmpId(null);
    setPreselectedSettlementProcessId(null);
  }, []);

  const handleClearPreselectedWarningEmp = useCallback(
    () => setPreselectedWarningEmpId(null),
    []
  );

  const handleClearPreselectedWarningId = useCallback(
    () => setPreselectedWarningId(null),
    []
  );

  const handleClearPdPreselections = useCallback(() => {
    setPreselectedPdEmpId(null);
    setPreselectedPdId(null);
  }, []);

  const handleIncrementWarningCounter = useCallback(
    () => incrementCounter('nextWarningNumber'),
    [incrementCounter]
  );

  const handleIncrementPdCounter = useCallback(
    () => incrementCounter('nextPdNumber'),
    [incrementCounter]
  );

  const handleOpenLexinaSettings = useCallback(() => {
    if (allowedClientMenusSet && !allowedClientMenusSet.has('definicoes')) return;
    setSettingsTab('lexina');
    startTransition(() => setSection('definicoes'));
  }, [allowedClientMenusSet]);

  const handleNotifyToast = useCallback(
    (toast: {
      title: string;
      body: string;
      tone?: 'info' | 'warning' | 'critical' | 'success';
    }) => {
      addToast({
        severity: toast.tone || 'success',
        title: toast.title,
        body: toast.body,
      });
    },
    [addToast]
  );

  // Gently warm up lazy menu chunks on browser idle after sign-in so every menu click feels instantaneous
  useEffect(() => {
    if (!user) return;
    const queue: Array<NavSection | 'lexina'> = [
      'base_dados',
      'advertencias',
      'processos',
      'fecho_contas',
      'definicoes',
      'atribuicoes',
      'relatorios',
      'lexina',
    ];
    let cancelled = false;
    const timers: number[] = [];

    const startWarmup = () => {
      if (cancelled) return;
      queue.forEach((item, idx) => {
        const t = window.setTimeout(() => {
          if (!cancelled) prefetchSectionChunk(item);
        }, idx * 280);
        timers.push(t);
      });
    };

    const ric = (
      window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      }
    ).requestIdleCallback;

    let idleId: number | null = null;
    if (typeof ric === 'function') {
      idleId = ric(startWarmup, { timeout: 1500 });
    } else {
      timers.push(window.setTimeout(startWarmup, 900));
    }

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      const cancelRic = (
        window as Window & { cancelIdleCallback?: (id: number) => void }
      ).cancelIdleCallback;
      if (idleId !== null && typeof cancelRic === 'function') {
        cancelRic(idleId);
      }
    };
  }, [user]);

  const defaultTrialDays = Math.max(1, billingPublicConfig.defaultTrialDays || 15);
  const publicActivePlans = useMemo(
    () => subscriptionPlans.filter((p) => p.active),
    [subscriptionPlans]
  );

  const sidebarPlanShortName = useMemo(() => {
    const raw =
      matchedAdheredPlan?.name ||
      (mySubscription?.planName || '').trim() ||
      `Grátis (${defaultTrialDays} dias)`;
    return raw
      .replace(/^plano\s+/i, '')
      .replace(/\(\s*(\d+)\s+Dias\s*\)/g, '($1 dias)')
      .trim();
  }, [matchedAdheredPlan, mySubscription, defaultTrialDays]);

  const sidebarPlanExpiryLabel = useMemo(() => {
    const days = clientAccessState.daysLeft;
    if (days > 1) return `Expira em ${days} dias`;
    if (days === 1) return 'Expira em 1 dia';
    if (days === 0) return 'Expira hoje';
    const overdue = Math.abs(days);
    return overdue === 1 ? 'Expirado há 1 dia' : `Expirado há ${overdue} dias`;
  }, [clientAccessState.daysLeft]);

  const activePlanMaxEmployees = useMemo(() => {
    if (isBackofficePrivileged) return 0;
    if (!mySubscription?.planId) return 0;
    const matched = subscriptionPlans.find((p) => p.id === mySubscription.planId);
    return matched && matched.maxEmployees > 0 ? matched.maxEmployees : 0;
  }, [isBackofficePrivileged, mySubscription?.planId, subscriptionPlans]);

  const handleLoadMoreEmployees = useCallback(() => {
    setEmployeesQueryLimit((prev) => prev + 200);
  }, []);

  const handleLoadMoreAdminClients = useCallback(() => {
    const step = Math.max(25, platformInfraConfig.clientsPageSize || 100);
    setAdminClientsQueryLimit((prev) => prev + step);
  }, [platformInfraConfig.clientsPageSize]);

  const handleLoadMoreAdminTransactions = useCallback(() => {
    setAdminTransactionsQueryLimit((prev) => prev + 200);
  }, []);

  const handleLoadMoreAdminInvoices = useCallback(() => {
    setAdminInvoicesQueryLimit((prev) => prev + 200);
  }, []);

  const handleLoadMoreAdminExpenses = useCallback(() => {
    setAdminExpensesQueryLimit((prev) => prev + 200);
  }, []);

  const handleLoadMoreAdminEmailLogs = useCallback(() => {
    setAdminEmailLogsQueryLimit((prev) => prev + 150);
  }, []);

  const handleLoadMoreAdminAuditLogs = useCallback(() => {
    setAdminAuditLogsQueryLimit((prev) => prev + 150);
  }, []);

  const handleLoadMoreAdminSupportTickets = useCallback(() => {
    setAdminSupportTicketsQueryLimit((prev) => prev + 150);
  }, []);

  const renderSidebarHeaderInfo = (isMobileDrawer = false) => (
    <div className="px-3 py-3 border-b border-white/10 bg-white/[0.02] shrink-0">
      <button
        type="button"
        onClick={() => {
          if (isMobileDrawer) setMobileNavOpen(false);
          setClientPlanModalOpen(true);
        }}
        className="w-full text-left px-3 py-2.5 rounded-xl bg-blue-950/60 hover:bg-blue-900/60 border border-blue-500/25 hover:border-blue-400/40 transition-colors group"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-white truncate min-w-0">
            <Crown className="w-3.5 h-3.5 text-blue-300 shrink-0" />
            <span className="truncate">Plano: {sidebarPlanShortName}</span>
          </p>
          <span className="text-[10px] font-medium text-blue-200 group-hover:text-white shrink-0">
            Gerir
          </span>
        </div>
        <p
          className={`text-[11px] font-mono tabular-nums truncate mt-1 ${
            clientAccessState.daysLeft <= 0
              ? 'text-rose-300 font-semibold'
              : clientAccessState.daysLeft <= 5
                ? 'text-amber-300 font-medium'
                : 'text-slate-300'
          }`}
        >
          {sidebarPlanExpiryLabel}
        </p>
      </button>
    </div>
  );

  const confirmSignOutModal = signOutConfirmOpen ? (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-signout-title"
    >
      <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4 relative">
        <button
          type="button"
          disabled={signingOut}
          onClick={() => setSignOutConfirmOpen(false)}
          className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          aria-label="Fechar"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-start gap-3 pr-7">
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
            <LogOut className="w-5 h-5 text-rose-600" />
          </div>
          <div className="min-w-0">
            <h3
              id="confirm-signout-title"
              className="font-display font-bold text-slate-900 text-base"
            >
              Confirmar Terminar Sessão
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Tem a certeza que pretende terminar a sessão
              {adminPortalOpen ? ' na consola de gestão' : ' na Lexylabora'}?
            </p>
            {userEmail && (
              <p className="text-[11px] font-mono text-slate-500 mt-1.5 truncate">{userEmail}</p>
            )}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={signingOut}
            onClick={() => setSignOutConfirmOpen(false)}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={handleConfirmSignOut}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors disabled:opacity-60"
          >
            {signingOut ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            Confirmar e Sair
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Loading auth state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
      </div>
    );
  }

  // Unauthenticated Presentation & Sign-In Gate
  if (!user) {
    // Strictly isolated Admin Backoffice (/admin) login shell — never displays Client HR or Worker links/installers
    if (adminPortalOpen) {
      const adminCapabilities = [
        {
          num: '01',
          title: 'Subscrições & Planos',
          desc: 'Activação, renovação, períodos de teste e controlo automático do acesso das empresas clientes.',
        },
        {
          num: '02',
          title: 'Facturação AGT & Recibos',
          desc: 'Emissão de faturas e notas de crédito com validação de comprovativos de pagamento.',
        },
        {
          num: '03',
          title: 'Relatórios Financeiros',
          desc: 'Receitas recorrentes, despesas operacionais e balanço financeiro consolidado.',
        },
        {
          num: '04',
          title: 'Suporte & Auditoria',
          desc: 'Atendimento técnico por tickets, comunicados e registo integral de acções administrativas.',
        },
      ];

      return (
        <div className="min-h-screen bg-slate-50 flex flex-col">
          <OfflineIndicator language={language} />
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
            {/* Left Supplier Backoffice Showcase */}
            <div className="lg:col-span-7 bg-[#0d1629] text-white px-6 py-6 sm:px-10 sm:py-7 lg:px-12 lg:py-8 flex flex-col justify-between gap-7">
              <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-amber-400/15">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl overflow-hidden border border-amber-400/40 bg-[#0d1629] shadow-sm shrink-0">
                    <img
                      src="/admin-pwa-192x192.png?v=2"
                      alt="LexxAdmin"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display font-bold text-base tracking-tight text-white truncate">
                      Lexylabora Admin
                    </p>
                    <p className="text-[11px] font-mono text-amber-300 truncate">
                      Consola Exclusiva · LexxAdmin
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <AppRefreshButton variant="dark" />
                  <LanguageSwitcherButton
                    variant="dark"
                    language={language}
                    onChangeLanguage={handleLanguageChange}
                  />
                </div>
              </header>

              <div className="max-w-2xl space-y-6">
                <section className="space-y-3.5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-300">
                    Ambiente Reservado ao Fornecedor
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.12] text-white [text-wrap:balance]">
                    Gestão de clientes, subscrições e facturação num só painel executivo.
                  </h1>
                  <p className="text-sm sm:text-[15px] text-slate-300 leading-relaxed max-w-xl">
                    Inicie sessão com uma conta autorizada da equipa do fornecedor para operar a rede
                    Lexylabora com isolamento total face às aplicações das empresas e ao Portal do
                    Trabalhador.
                  </p>
                </section>

                <section className="pt-5 border-t border-white/10 space-y-3.5">
                  <h2 className="font-display text-sm font-semibold text-white">
                    Módulos da Consola Administrativa
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                    {adminCapabilities.map((cap) => (
                      <div key={cap.num} className="space-y-1">
                        <p className="text-xs font-semibold text-white leading-snug">
                          <span className="font-mono text-amber-300 mr-1.5 tabular-nums">
                            {cap.num}.
                          </span>
                          {cap.title}
                        </p>
                        <p className="text-xs text-slate-400 leading-relaxed">{cap.desc}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              <footer className="pt-4 border-t border-white/10 text-xs text-slate-400 leading-relaxed">
                <span className="font-medium text-slate-200">Lexylabora Admin</span>
                <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                <span>Multimetas, Lda — Acesso Restrito ao Fornecedor</span>
              </footer>
            </div>

            {/* Right Top-Aligned Login Card */}
            <div className="lg:col-span-5 bg-slate-50 flex items-start justify-center px-5 pt-6 pb-8 sm:px-8 sm:pt-7 lg:px-10 lg:pt-8 lg:pb-10 lg:sticky lg:top-0 lg:self-start">
              <div className="w-full max-w-[26rem] bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl overflow-hidden border border-amber-400/40 bg-[#0d1629] shadow-xs shrink-0">
                      <img
                        src="/admin-pwa-192x192.png?v=2"
                        alt="LexxAdmin"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-base tracking-tight text-slate-900 truncate">
                        Lexylabora Admin
                      </p>
                      <p className="text-[11px] font-mono text-amber-700 truncate">
                        Consola do Fornecedor (LexxAdmin)
                      </p>
                    </div>
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      Aceder ao Backoffice
                    </h2>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Autentique-se com a conta autorizada do fornecedor para gerir clientes,
                      facturação e suporte.
                    </p>
                  </div>
                </div>

                <AuthPanel
                  key={authPanelKey}
                  language={language}
                  defaultMode="signin"
                  dividerBgClass="bg-white"
                />

                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <AdminPWAInstallButton variant="light" />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Esta consola é estritamente independente da aplicação das empresas e do Portal
                    do Trabalhador.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const handleSelectPresentationPlan = () => {
      setAuthDefaultMode('register');
      setAuthPanelKey((k) => k + 1);
      document.getElementById('lexlabora-auth-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    const capabilitiesByLang: Record<
      AppLanguage,
      Array<{ num: string; title: string; desc: string }>
    > = {
      'pt-ao': [
        {
          num: '01',
          title: 'Processos Disciplinares em 6 Fases',
          desc: 'Despacho, Convocatória, Entrevista, Acta, Relatório e Decisão Final com controlo automático de prazos legais.',
        },
        {
          num: '02',
          title: '32 Documentos Oficiais de RH & Voz',
          desc: 'Contratos, declarações, certificados, férias e circulares em papel timbrado A4 com entrada por voz em directo.',
        },
        {
          num: '03',
          title: 'Sistema Offline Inteligente & Legislação',
          desc: 'Lê textos e ficheiros (PDF/DOCX/XLSX), ouve e interpreta áudios, cruza a biblioteca de Legislação e redige peças com lógica e naturalidade.',
        },
        {
          num: '04',
          title: 'Advertências & Assinatura Electrónica',
          desc: 'Emissão formal, registo de reincidências, recolha remota de assinatura por e-mail e arquivo em PDF ou DOCX.',
        },
        {
          num: '05',
          title: 'Fecho de Contas & Cessação A4',
          desc: 'Cálculo legal em Kwanzas (Kz) por despedimento, acordo ou iniciativa do trabalhador com exportação Excel e PDF.',
        },
        {
          num: '06',
          title: 'Dados dos Trabalhadores & Equipas',
          desc: 'Cadastro completo, actualização em massa sem sobrescrever registos, delegação a instrutores e alertas Gmail.',
        },
      ],
      pt: [
        {
          num: '01',
          title: 'Processos Disciplinares em 6 Fases',
          desc: 'Despacho, Convocatória, Entrevista, Ata, Relatório e Decisão Final com controlo automático de prazos legais.',
        },
        {
          num: '02',
          title: '32 Documentos Oficiais de RH & Voz',
          desc: 'Contratos, declarações, certificados, férias e circulares em papel timbrado A4 com entrada por voz em direto.',
        },
        {
          num: '03',
          title: 'Sistema Offline Inteligente & Legislação',
          desc: 'Lê textos e ficheiros, ouve e interpreta áudios, cruza a biblioteca de Legislação e pesquisa na internet para redigir com rigor e naturalidade.',
        },
        {
          num: '04',
          title: 'Advertências & Assinatura Eletrónica',
          desc: 'Emissão formal, registo de reincidências, recolha remota de assinatura por e-mail e arquivo em PDF ou DOCX.',
        },
        {
          num: '05',
          title: 'Fecho de Contas & Cessação A4',
          desc: 'Cálculo legal em Kwanzas (Kz) por despedimento, acordo ou iniciativa do trabalhador com exportação Excel e PDF.',
        },
        {
          num: '06',
          title: 'Dados dos Trabalhadores & Equipas',
          desc: 'Cadastro completo, atualização em massa sem sobrescrever registos, delegação a instrutores e alertas Gmail.',
        },
      ],
      en: [
        {
          num: '01',
          title: '6-Phase Disciplinary Proceedings',
          desc: 'Initiation Order, Hearing Notice, Interview, Minutes, Final Report & Decision with statutory deadline tracking.',
        },
        {
          num: '02',
          title: '32 Official HR Documents & Voice',
          desc: 'Contracts, certificates, statements, leave guides, and memos on A4 letterhead with live voice dictation.',
        },
        {
          num: '03',
          title: 'Smart Offline Engine & Legislation Lookup',
          desc: 'Reads files, listens and interprets audio, cross-checks your Legislation library and web context for natural legal drafting.',
        },
        {
          num: '04',
          title: 'Written Warnings & E-Signatures',
          desc: 'Formal warning drafting, recurrence history, remote email signature capture, and PDF/DOCX archiving.',
        },
        {
          num: '05',
          title: 'Final Settlement Calculator (A4)',
          desc: 'Statutory payouts for dismissal, mutual agreement, or employee resignation with Excel and PDF exports.',
        },
        {
          num: '06',
          title: 'Employee Registry & Investigator Teams',
          desc: 'Centralized records, non-destructive bulk updates, investigator delegation, and automated Gmail alerts.',
        },
      ],
      fr: [
        {
          num: '01',
          title: 'Procédures Disciplinaires en 6 Phases',
          desc: 'Ouverture, Convocation, Entretien, Procès-verbal, Rapport et Sanction avec suivi automatique des délais.',
        },
        {
          num: '02',
          title: '32 Documents Officiels RH & Voix',
          desc: 'Contrats, attestations, certificats, congés et notes sur papier à en-tête A4 avec dictée vocale.',
        },
        {
          num: '03',
          title: 'Système Hors Ligne Intelligent & Législation',
          desc: 'Lit vos documents, écoute et interprète l’audio, croise votre bibliothèque Législation et le web pour rédiger naturellement.',
        },
        {
          num: '04',
          title: 'Avertissements & Signature Électronique',
          desc: 'Rédaction formelle, suivi des récidives, signature à distance par e-mail et archivage PDF/DOCX.',
        },
        {
          num: '05',
          title: 'Solde de Tout Compte A4',
          desc: 'Calcul légal de fin de contrat par licenciement, accord ou démission avec export Excel et PDF.',
        },
        {
          num: '06',
          title: 'Base Salariés & Équipes d’Instructeurs',
          desc: 'Registre complet, mises à jour en masse non destructives, délégation et notifications Gmail.',
        },
      ],
      es: [
        {
          num: '01',
          title: 'Expedientes Disciplinarios en 6 Fases',
          desc: 'Apertura, Citación, Audiencia, Acta, Informe Final y Resolución con control automático de plazos.',
        },
        {
          num: '02',
          title: '32 Documentos Oficiales de RR. HH. y Voz',
          desc: 'Contratos, constancias, certificados, vacaciones y circulares en formato A4 con dictado por voz.',
        },
        {
          num: '03',
          title: 'Sistema Offline Inteligente y Legislación',
          desc: 'Lee documentos, escucha e interpreta audios, consulta su biblioteca de Legislación e internet para redactar con rigor y naturalidad.',
        },
        {
          num: '04',
          title: 'Amonestaciones y Firma Electrónica',
          desc: 'Emisión formal, historial de reincidencias, firma remota por correo y archivo en PDF o DOCX.',
        },
        {
          num: '05',
          title: 'Finiquito y Liquidación A4',
          desc: 'Cálculo legal por despido, acuerdo o renuncia del trabajador con exportación en Excel y PDF.',
        },
        {
          num: '06',
          title: 'Base de Trabajadores y Equipos',
          desc: 'Registro centralizado, actualización masiva sin sobrescribir datos, delegación y avisos por Gmail.',
        },
      ],
    };

    const capabilities = capabilitiesByLang[language] || capabilitiesByLang['pt-ao'];
    const isPortuguese = language === 'pt-ao' || language === 'pt';

    return (
      <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Institutional Showcase */}
        <div className="theme-sidebar lg:col-span-7 bg-slate-900 text-white px-6 py-6 sm:px-10 sm:py-7 lg:px-12 lg:py-8 flex flex-col justify-between gap-7">
          {/* Top Brand & Language Bar */}
          <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
            <div className="flex items-center gap-3 shrink-0">
              <LexLaboraBrandMark size="md" />
              <span className="font-display font-bold text-lg tracking-tight text-white whitespace-nowrap">
                Lexylabora
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <AppRefreshButton
                variant="dark"
                label={language === 'en' ? 'Refresh' : 'Actualizar'}
                title={language === 'en' ? 'Refresh application page' : 'Actualizar página da aplicação'}
              />
              <LanguageSwitcherButton
                variant="dark"
                language={language}
                onChangeLanguage={handleLanguageChange}
              />
            </div>
          </header>

          {/* Main Presentation Content */}
          <div className="max-w-3xl space-y-7">
            {/* Hero Proposition */}
            <section className="space-y-3.5">
              <p className="text-xs font-medium text-blue-300 tracking-wide">
                {dict.login.kicker}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.45rem] font-bold tracking-tight leading-[1.12] text-white [text-wrap:balance]">
                {dict.login.headline}
              </h1>
              <p className="text-sm sm:text-[15px] text-slate-300 leading-relaxed max-w-2xl">
                {dict.login.subtitle}
              </p>

              {/* Proof Strip: Concrete Platform Scope */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/10">
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">6</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isPortuguese ? 'Fases disciplinares legais' : 'Statutory phases'}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">32</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isPortuguese ? 'Modelos oficiais de RH' : 'Official HR templates'}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">100%</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isPortuguese ? 'IA interna local e privada' : 'Private local-first AI'}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">A4</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isPortuguese ? 'PDF, DOCX e Excel oficiais' : 'Official PDF, DOCX & Excel'}
                  </p>
                </div>
              </div>
            </section>

            {/* Core Platform Capabilities (01–06) */}
            <section className="pt-5 border-t border-white/10 space-y-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-white">
                  {isPortuguese ? 'Capacidades Integradas na Plataforma' : 'Integrated Platform Capabilities'}
                </h2>
                <span className="text-xs text-slate-400">
                  {isPortuguese ? 'Pronta a operar online, offline e como PWA instalável' : 'Online, offline-ready & installable PWA'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                {capabilities.map((cap) => (
                  <div key={cap.num} className="space-y-1">
                    <p className="text-xs font-semibold text-white leading-snug">
                      <span className="font-mono text-blue-300 mr-1.5 tabular-nums">{cap.num}.</span>
                      {cap.title}
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">{cap.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Available Plans Section (15-Day Free Trial Default + Live Admin-Created Plans) */}
            <section className="pt-5 border-t border-white/10 space-y-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    {isPortuguese ? 'Planos e Subscrição' : 'Plans & Subscription'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isPortuguese
                      ? `Comece gratuitamente por ${defaultTrialDays} dias com acesso completo e mude de plano quando precisar.`
                      : `Start free for ${defaultTrialDays} days with full access and upgrade anytime after signing in.`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {/* Standard Default Free Trial Plan */}
                <button
                  type="button"
                  onClick={handleSelectPresentationPlan}
                  className="text-left rounded-xl border border-emerald-500/40 bg-emerald-950/25 hover:bg-emerald-950/40 p-4 flex flex-col justify-between gap-3 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-sm text-white">
                        {isPortuguese ? 'Plano Grátis' : 'Free Trial'}
                      </span>
                      <span className="text-[11px] font-medium text-emerald-300 shrink-0">
                        {isPortuguese ? 'Padrão' : 'Default'}
                      </span>
                    </div>
                    <p className="text-lg font-bold text-white font-mono tabular-nums">
                      0 Kz{' '}
                      <span className="text-[11px] font-normal text-slate-300">
                        / {defaultTrialDays} {isPortuguese ? 'dias' : 'days'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {isPortuguese
                        ? 'Activado automaticamente ao criar conta, com acesso completo à plataforma.'
                        : 'Activated automatically upon sign-up with full platform access.'}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-300 inline-flex items-center gap-1 whitespace-nowrap">
                    <Check className="w-3.5 h-3.5" />
                    {isPortuguese ? 'Criar conta grátis' : 'Create free account'}
                  </span>
                </button>

                {/* Active Admin-Created Subscription Plans */}
                {publicActivePlans.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={handleSelectPresentationPlan}
                    className={`text-left rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                      plan.highlight
                        ? 'border-blue-400/60 bg-blue-950/35 hover:bg-blue-950/50'
                        : 'border-slate-700/80 bg-slate-800/45 hover:bg-slate-800/75'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-sm text-white truncate">
                          {plan.name}
                        </span>
                        {plan.highlight && (
                          <span className="text-[11px] font-medium text-blue-300 shrink-0">
                            {isPortuguese ? 'Recomendado' : 'Featured'}
                          </span>
                        )}
                      </div>
                      <p className="text-lg font-bold text-white font-mono tabular-nums">
                        {formatMoney(plan.priceAmount, plan.currency)}{' '}
                        <span className="text-[11px] font-normal text-slate-400">
                          / {plan.durationDays} {isPortuguese ? 'dias' : 'days'}
                        </span>
                      </p>
                      {plan.description && (
                        <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                          {plan.description}
                        </p>
                      )}
                      {plan.features.length > 0 && (
                        <ul className="space-y-1 pt-1 text-[11px] text-slate-300">
                          {plan.features.slice(0, 3).map((feat, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <Check className="w-3 h-3 text-blue-300 shrink-0 mt-0.5" />
                              <span className="line-clamp-1">{feat}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-blue-300 inline-flex items-center gap-1 whitespace-nowrap">
                      <CreditCard className="w-3.5 h-3.5" />
                      {isPortuguese ? 'Subscrever após login' : 'Subscribe after sign-in'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <footer className="pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 leading-relaxed">
            <div>
              <span className="font-medium text-slate-200">Lexylabora</span>
              <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
              <span>Multimetas, Lda — 2026 · Todos os Direitos Reservados</span>
            </div>
            <div className="flex items-center gap-3">
              <a href="/privacy" className="hover:text-white transition-colors whitespace-nowrap">
                Política de Privacidade
              </a>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <a href="/terms" className="hover:text-white transition-colors whitespace-nowrap">
                Termos de Serviço
              </a>
            </div>
          </footer>
        </div>

        {/* Right Login Form — Top-aligned & Sticky on Desktop */}
        <div
          id="lexlabora-auth-panel"
          className="lg:col-span-5 bg-slate-50 flex items-start justify-center px-5 pt-6 pb-8 sm:px-8 sm:pt-7 lg:px-10 lg:pt-8 lg:pb-10 lg:sticky lg:top-0 lg:self-start"
        >
          <div className="w-full max-w-[26rem] bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <LexLaboraBrandMark size="md" />
                <span className="font-display font-bold text-xl tracking-tight text-slate-900">
                  Lexylabora
                </span>
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {dict.login.panelTitle}
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {dict.login.panelSubtitle}
                </p>
              </div>
            </div>

            {inviteWorkspaceParam && (
              <div className="p-3 text-xs text-blue-950 bg-blue-50 border border-blue-200 rounded-lg space-y-1">
                <p className="font-semibold">Convite para Equipa de Instrutores</p>
                <p className="text-blue-900/90 leading-relaxed">
                  Inicie sessão ou crie conta com o endereço de e-mail onde recebeu o convite para
                  aceder de imediato aos processos disciplinares e advertências atribuídos.
                </p>
              </div>
            )}

            <AuthPanel
              key={authPanelKey}
              language={language}
              defaultMode={authDefaultMode}
              dividerBgClass="bg-white"
            />

            <PWAInstallButton
              language={language}
              variant="light"
              onInstalled={() =>
                addToast({
                  severity: 'success',
                  title: 'Lexylabora',
                  body: dict.pwa.installedLabel,
                })
              }
            />

            {dict.login.footerNote && (
              <p className="text-[11px] text-slate-500 leading-relaxed">{dict.login.footerNote}</p>
            )}

            {!isStandalonePwa() && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800">É trabalhador?</p>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    O Portal do Trabalhador possui aplicação própria (LexxWorker)
                  </p>
                </div>
                <a
                  href="/worker/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0 transition-colors"
                >
                  Abrir /worker ↗
                </a>
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-0.5 text-[11px] text-slate-500">
              <a href="/privacy" className="hover:text-slate-800 underline-offset-2 hover:underline">
                Política de Privacidade
              </a>
              <span aria-hidden="true">·</span>
              <a href="/terms" className="hover:text-slate-800 underline-offset-2 hover:underline">
                Termos de Serviço
              </a>
            </div>

            <footer className="lg:hidden pt-3 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
              <p className="font-medium text-slate-700">Lexylabora — Todos os Direitos Reservados</p>
              <p>Multimetas, Lda — 2026</p>
            </footer>
          </div>
        </div>
      </div>
    );
  }

  // Email verification gate for newly registered Email/Password accounts (matches hardened Firestore rules)
  if (!emailVerified) {
    return (
      <>
        <EmailVerificationGate
          user={user}
          language={language}
          onVerified={(verifiedUser) => {
            setUser(verifiedUser);
            setEmailVerified(true);
          }}
          onSignOut={async () => {
            requestSignOut();
          }}
        />
        {confirmSignOutModal}
      </>
    );
  }

  // Wait for per-user 2FA security settings before rendering workspace
  if (!userSecurityLoaded) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
      </div>
    );
  }

  // Email 2FA Verification Gate (when user enabled 2FA in Settings -> Segurança)
  if (twoFactorEmailEnabled && uid && twoFactorVerifiedUid !== uid) {
    return (
      <>
        <TwoFactorEmailGate
          user={user}
          onVerified={() => {
            setTwoFactorVerifiedUid(uid);
            try {
              window.sessionStorage.setItem('lexlabora_2fa_verified_uid', uid);
              if (readRememberSessionPreference()) {
                window.localStorage.setItem(
                  'lexlabora_2fa_verified_persisted_v1',
                  JSON.stringify({ uid, exp: Date.now() + 30 * 24 * 60 * 60 * 1000 })
                );
              }
            } catch {
              // ignore
            }
          }}
          onSignOut={requestSignOut}
        />
        {confirmSignOutModal}
      </>
    );
  }

  // Standalone Backoffice Console (/admin) — strictly isolated executive vertical-sidebar shell
  if (adminPortalOpen) {
    if (!platformOwnerLoaded) {
      return (
        <div className="min-h-screen bg-[#0B1120] flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
        </div>
      );
    }
    if (platformOwnerError && !isPlatformAdmin) {
      return (
        <>
          <div className="min-h-screen bg-[#0d1629] flex items-start justify-center pt-8 sm:pt-14 pb-10 px-4 sm:px-6">
            <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 text-slate-900">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                  {platformOwnerError.isQuota
                    ? 'Limite Diário da Base de Dados Atingido'
                    : 'Falha ao Carregar Permissões · LexxAdmin'}
                </p>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  {platformOwnerError.isQuota
                    ? 'Quota diária do Firestore excedida'
                    : 'Não foi possível validar o acesso administrativo'}
                </h1>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {platformOwnerError.isQuota
                  ? 'A base de dados atingiu o limite diário gratuito do Firebase Spark (reinicia à meia-noite hora do Pacífico). Para continuar imediatamente sem interrupções, active o plano Blaze na Consola Firebase.'
                  : platformOwnerError.message}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRetryAdminSync}
                  className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-xl transition-colors"
                >
                  Tentar Novamente
                </button>
                <button
                  type="button"
                  onClick={requestSignOut}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sair
                </button>
              </div>
            </div>
          </div>
          {confirmSignOutModal}
        </>
      );
    }
    if (isBackofficePrivileged) {
      return (
        <>
          <Suspense fallback={<ViewLoadingFallback />}>
            <SuperAdminBackofficeView
              currentUserEmail={userEmail}
              currentUserName={userName}
              currentAdminMember={myPlatformAdminDoc}
              isPlatformOwner={isPlatformOwner}
              needsActivation={canActivateBackoffice}
              onActivateBackoffice={handleActivateBackoffice}
              platformAdmins={platformAdmins}
              clients={adminClients}
              plans={subscriptionPlans}
              transactions={adminTransactions}
              invoices={adminInvoices}
              expenses={adminExpenses}
              campaigns={adminCampaigns}
              emailLogs={adminEmailLogs}
              auditLogs={adminAuditLogs}
              supportTickets={adminSupportTickets}
              billingConfig={billingPublicConfig}
              adminSettings={adminSettings}
              infraConfig={platformInfraConfig}
              syncErrors={Object.values(adminSyncErrors)}
              onRetrySync={handleRetryAdminSync}
              onActiveTabChange={handleAdminTabVisited}
              canLoadMoreClients={adminClients.length >= adminClientsQueryLimit}
              onLoadMoreClients={handleLoadMoreAdminClients}
              canLoadMoreTransactions={adminTransactions.length >= adminTransactionsQueryLimit}
              onLoadMoreTransactions={handleLoadMoreAdminTransactions}
              canLoadMoreInvoices={adminInvoices.length >= adminInvoicesQueryLimit}
              onLoadMoreInvoices={handleLoadMoreAdminInvoices}
              canLoadMoreExpenses={adminExpenses.length >= adminExpensesQueryLimit}
              onLoadMoreExpenses={handleLoadMoreAdminExpenses}
              canLoadMoreEmailLogs={adminEmailLogs.length >= adminEmailLogsQueryLimit}
              onLoadMoreEmailLogs={handleLoadMoreAdminEmailLogs}
              canLoadMoreAuditLogs={adminAuditLogs.length >= adminAuditLogsQueryLimit}
              onLoadMoreAuditLogs={handleLoadMoreAdminAuditLogs}
              canLoadMoreSupportTickets={adminSupportTickets.length >= adminSupportTicketsQueryLimit}
              onLoadMoreSupportTickets={handleLoadMoreAdminSupportTickets}
              pushPermission={pushPermission}
              pushEnabled={pushEnabled}
              isIOS={isIOSDevice}
              isInstalled={isPwaInstalled}
              onRefreshPushPermission={() => setPushPermission(getPushPermissionState())}
              onNotificationGranted={() => {
                setPushPermission('granted');
                setPushEnabled(true);
                writePushPreference(true);
              }}
              onToggleExternalPush={() => void handleTogglePush()}
              onExternalNotify={handleAdminExternalNotify}
              onExitAdminPortal={handleExitAdminPortal}
              onRequestSignOut={requestSignOut}
              sidebarDateLabel={sidebarDateLabel}
              sidebarTimeLabel={sidebarTimeLabel}
              onRunAutoExpiryCheck={runAutoExpiryNotifications}
            />
          </Suspense>
          {confirmSignOutModal}
          <ActionFeedbackStack items={actionToasts} onDismiss={dismissToast} />
        </>
      );
    }

    // Strict isolation barrier: never fall through from /admin (or LexAdmin PWA) into Client HR workspace
    return (
      <>
        <div className="min-h-screen bg-[#0d1629] flex items-start justify-center pt-8 sm:pt-14 pb-10 px-4 sm:px-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-5 text-slate-900">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl overflow-hidden border border-amber-400/40 bg-[#0d1629] shrink-0">
                <img
                  src="/admin-pwa-192x192.png?v=2"
                  alt="LexxAdmin"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                  Acesso Restrito · LexxAdmin
                </p>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Conta sem Permissão de Fornecedor
                </h1>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              A conta <strong className="font-mono text-slate-900">{userEmail}</strong> não tem
              perfil administrativo autorizado na Consola do Fornecedor. Esta aplicação dedicada é
              exclusiva do Backoffice Admin e não pode ser utilizada para aceder à aplicação das
              empresas nem ao Portal do Trabalhador.
            </p>

            <button
              type="button"
              onClick={requestSignOut}
              className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Terminar Sessão e Trocar de Conta
            </button>
          </div>
        </div>
        {confirmSignOutModal}
      </>
    );
  }

  // Subscription Access Gate: automatically block expired or manually suspended client accounts
  if (!isBackofficePrivileged && subscriptionLoaded && mySubscription && clientAccessState.blocked) {
    return (
      <>
        <SubscriptionBlockedGate
          userEmail={userEmail}
          userName={userName}
          subscription={mySubscription}
          billingConfig={billingPublicConfig}
          plans={subscriptionPlans}
          company={company}
          clientInvoices={myClientInvoices}
          reason={clientAccessState.reason}
          onSignOut={requestSignOut}
          onRefresh={() => window.location.reload()}
          unreadSupportCount={unreadClientSupportCount}
          onOpenSupport={() => {
            setClientSupportOrigin('blocked_gate');
            setClientSupportDefaultCategory('plano_acesso');
            setClientSupportOpen(true);
          }}
        />
        {uid && (
          <ClientSupportModal
            open={clientSupportOpen}
            onClose={() => setClientSupportOpen(false)}
            currentUserUid={uid}
            workspaceOwnerId={activeWorkspaceOwnerId || uid}
            currentUserEmail={userEmail}
            currentUserName={userName}
            companyName={company.companyName || mySubscription?.companyName || ''}
            planName={mySubscription?.planName || sidebarPlanShortName}
            externalTickets={mySupportTickets}
            initialTicketId={clientSupportInitialTicketId}
            onConsumeInitialTicket={() => setClientSupportInitialTicketId(null)}
            defaultOrigin="blocked_gate"
            defaultCategory="plano_acesso"
            onNotifyToast={addToast}
          />
        )}
        {confirmSignOutModal}
      </>
    );
  }

  // First-Login Provisional Password Gate for Invited Team Members / Instructors / Invited Admins
  if (
    !workspaceHierarchy.isOwner &&
    currentMember &&
    currentMember.mustChangePasswordOnFirstLogin &&
    Boolean(currentMember.provisionalPasswordHash)
  ) {
    return (
      <>
        <InstructorFirstLoginGate
          user={user}
          member={currentMember}
          companyName={company.companyName}
          onCompleted={() => {
            addToast({
              severity: 'success',
              title: 'Acesso activado com sucesso',
              body: 'A sua senha pessoal foi definida e os menus autorizados estão disponíveis.',
            });
          }}
          onSwitchToOwnWorkspace={
            canonicalOwnOwnerId || uid
              ? () => setSelectedWorkspaceOwnerId(canonicalOwnOwnerId || uid)
              : undefined
          }
          onSignOut={requestSignOut}
        />
        {confirmSignOutModal}
      </>
    );
  }

  return (
    <PlanAccessContext.Provider value={planAccessValue}>
    <SignatoriesProvider
      workspaceOwnerId={activeWorkspaceOwnerId || ''}
      signatories={documentSignatories}
      teamMembers={teamMembers}
      company={company}
    >
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Left Sidebar */}
      <aside className="theme-sidebar no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-900 text-slate-300 border-r border-slate-800">
        {/* Brand */}
        <div className="h-16 px-4 flex items-center gap-3 border-b border-white/10 shrink-0">
          <LexLaboraBrandMark size="md" />
          <span className="font-display font-bold text-base text-white tracking-tight truncate">
            Lexylabora
          </span>
        </div>

        {/* Date, Time & Active Plan Strip */}
        {renderSidebarHeaderInfo(false)}

        {/* Navigation Links */}
        <nav className="flex-1 min-h-0 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Menu principal">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => prefetchSectionChunk(item.id)}
                onFocus={() => prefetchSectionChunk(item.id)}
                onPointerDown={() => prefetchSectionChunk(item.id)}
                onClick={() => handleNavigateSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-blue-200' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{dict.nav[item.id]}</span>
                {item.id === 'suporte' && totalSupportBadgeCount > 0 && (
                  <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold bg-blue-500 text-white rounded-md">
                    {totalSupportBadgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Organization, Workspace Switcher & User Footer (Collapsible, retracted by default) */}
        <div className="p-3 border-t border-slate-800 space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarFooterOpen((prev) => !prev)}
            aria-expanded={sidebarFooterOpen}
            className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-left transition-colors"
            title={sidebarFooterOpen ? 'Recolher painel da conta' : 'Expandir conta, manual e sessão'}
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate" title={company.companyName}>
                {company.companyName || dict.common.myCompany}
              </p>
              <p className="text-[11px] font-medium text-slate-300 truncate">
                (
                {isAdmin
                  ? dict.common.adminRole
                  : currentMember?.role === 'membro'
                  ? dict.common.teamMemberRole
                  : dict.common.instructorRole}
                )
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-300 shrink-0 transition-transform duration-200 ${
                sidebarFooterOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {sidebarFooterOpen && (
            <div className="space-y-3 pt-1">
              {(invitedWorkspaces.length > 0 || extraOwnedWorkspaceAnchors.length > 0) && (canonicalOwnOwnerId || uid) && (
                <div className="space-y-1">
                  <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <Building2 className="w-3 h-3 text-blue-300" />
                    {dict.common.workspace}
                  </label>
                  <select
                    value={activeWorkspaceOwnerId || canonicalOwnOwnerId || uid || ''}
                    onChange={(e) => setSelectedWorkspaceOwnerId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-800 text-white border border-slate-700 rounded-md focus:outline-none focus:border-blue-500"
                  >
                    <option value={canonicalOwnOwnerId || uid || ''}>
                      {dict.common.adminRole} ({dict.common.myCompany})
                    </option>
                    {extraOwnedWorkspaceAnchors.map((anchor) => (
                      <option key={anchor.ownerId} value={anchor.ownerId}>
                        {dict.common.adminRole} · {anchor.companyName || anchor.ownerId.slice(0, 8)}
                      </option>
                    ))}
                    {invitedWorkspaces.map((m) => (
                      <option key={m.id} value={m.ownerId}>
                        {m.role === 'admin'
                          ? dict.common.adminRole
                          : m.role === 'membro'
                          ? dict.common.teamMemberRole
                          : dict.common.instructorRole}{' '}
                        · {m.department || m.title || dict.common.invitedTeam}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <p className="px-1 text-[11px] text-slate-400 truncate" title={user.email || ''}>
                {user.email}
              </p>

              <div className={isAdmin ? 'grid grid-cols-2 gap-1.5' : ''}>
                <button
                  type="button"
                  onClick={() => setManualOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-colors whitespace-nowrap"
                  title="Abrir Manual Lexylabora"
                >
                  <BookOpen className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="truncate">{isAdmin ? 'Manual' : 'Manual Lexylabora'}</span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setOnboardingOpenNonce((n) => n + 1)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-colors whitespace-nowrap"
                    title="Reabrir Guia Inicial"
                  >
                    <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">Guia Inicial</span>
                  </button>
                )}
              </div>

              <PWAInstallButton
                language={language}
                variant="sidebar"
                onInstalled={() =>
                  addToast({
                    severity: 'success',
                    title: 'Lexylabora',
                    body: dict.pwa.installedLabel,
                  })
                }
              />

              <button
                type="button"
                onClick={requestSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                {dict.common.signOut}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileNavOpen(false)} />
          <aside className="theme-sidebar relative z-10 w-64 max-w-[82vw] bg-slate-900 text-slate-200 flex flex-col h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5">
                <LexLaboraBrandMark size="md" />
                <span className="font-display font-bold text-base text-white">Lexylabora</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label={dict.common.closeMenu}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderSidebarHeaderInfo(true)}

            <nav className="flex-1 min-h-0 px-3 py-4 space-y-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onPointerDown={() => prefetchSectionChunk(item.id)}
                    onClick={() => {
                      handleNavigateSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-blue-900 text-white' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{dict.nav[item.id]}</span>
                    {item.id === 'suporte' && totalSupportBadgeCount > 0 && (
                      <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold bg-blue-500 text-white rounded-md">
                        {totalSupportBadgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-800 space-y-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarFooterOpen((prev) => !prev)}
                aria-expanded={sidebarFooterOpen}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-left transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate" title={company.companyName}>
                    {company.companyName || dict.common.myCompany}
                  </p>
                  <p className="text-[11px] font-medium text-slate-300 truncate">
                    (
                    {isAdmin
                      ? dict.common.adminRole
                      : currentMember?.role === 'membro'
                      ? dict.common.teamMemberRole
                      : dict.common.instructorRole}
                    )
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-300 shrink-0 transition-transform duration-200 ${
                    sidebarFooterOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {sidebarFooterOpen && (
                <div className="space-y-2.5 pt-1">
                  {(invitedWorkspaces.length > 0 || extraOwnedWorkspaceAnchors.length > 0) && (canonicalOwnOwnerId || uid) && (
                    <select
                      value={activeWorkspaceOwnerId || canonicalOwnOwnerId || uid || ''}
                      onChange={(e) => setSelectedWorkspaceOwnerId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-800 text-white border border-slate-700 rounded-md"
                    >
                      <option value={canonicalOwnOwnerId || uid || ''}>
                        {dict.common.adminRole} ({dict.common.myCompany})
                      </option>
                      {extraOwnedWorkspaceAnchors.map((anchor) => (
                        <option key={anchor.ownerId} value={anchor.ownerId}>
                          {dict.common.adminRole} · {anchor.companyName || anchor.ownerId.slice(0, 8)}
                        </option>
                      ))}
                      {invitedWorkspaces.map((m) => (
                        <option key={m.id} value={m.ownerId}>
                          {m.role === 'admin'
                            ? dict.common.adminRole
                            : m.role === 'membro'
                            ? dict.common.teamMemberRole
                            : dict.common.instructorRole}{' '}
                          · {m.department || m.title || dict.common.invitedTeam}
                        </option>
                      ))}
                    </select>
                  )}

                  <p className="px-1 text-[11px] text-slate-400 truncate" title={user.email || ''}>
                    {user.email}
                  </p>

                  <div className={isAdmin ? 'grid grid-cols-2 gap-1.5' : ''}>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileNavOpen(false);
                        setManualOpen(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span className="truncate">{isAdmin ? 'Manual' : 'Manual Lexylabora'}</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileNavOpen(false);
                          setOnboardingOpenNonce((n) => n + 1);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span className="truncate">Guia Inicial</span>
                      </button>
                    )}
                  </div>

                  <PWAInstallButton
                    language={language}
                    variant="sidebar"
                    onInstalled={() =>
                      addToast({
                        severity: 'success',
                        title: 'Lexylabora',
                        body: dict.pwa.installedLabel,
                      })
                    }
                  />

                  <button
                    type="button"
                    onClick={requestSignOut}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {dict.common.signOut}
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col lg:pl-64 print:pl-0 min-w-0">
        {/* Top Bar */}
        <header className="theme-topbar no-print sticky top-0 z-30 h-16 backdrop-blur-sm border-b px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label={dict.common.openMenu}
              className="lg:hidden p-2 -ml-1.5 text-slate-600 hover:bg-slate-100 rounded-lg shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">Lexylabora</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{dict.nav[section]}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 text-xs">
            <div className="hidden sm:flex items-center gap-2.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span>{sidebarDateLabel}</span>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <Clock className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span>{sidebarTimeLabel}</span>
              </span>
            </div>
            <span className="h-4 w-px bg-slate-300/80 hidden sm:block" aria-hidden="true" />
            <div className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
              <AppRefreshButton
                variant="topbar"
                label={language === 'en' ? 'Refresh' : 'Actualizar'}
                title={language === 'en' ? 'Refresh application page' : 'Actualizar página da aplicação'}
              />
              <LanguageSwitcherButton
                variant="topbar"
                language={language}
                onChangeLanguage={handleLanguageChange}
              />
            </div>
            <ThemePopoverButton
              language={language}
              theme={theme}
              onChange={handleThemeChange}
            />
            <NotificationCenter
              language={language}
              alerts={complianceAlerts}
              readAlertIds={readAlertIds}
              pushPermission={pushPermission}
              pushEnabled={pushEnabled}
              onTogglePush={() => void handleTogglePush()}
              onSendTest={() => void handleSendTestPush()}
              onMarkOneRead={handleMarkOneComplianceAlertRead}
              onMarkAllRead={handleMarkAllComplianceAlertsRead}
              onOpenAlert={handleOpenComplianceAlert}
            />
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                title="Abrir menu do utilizador e opção Terminar Sessão"
                className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg border border-slate-200/80 bg-white/80 hover:bg-slate-100 text-slate-800 transition-colors max-w-[240px]"
              >
                <span className="w-6 h-6 rounded-full bg-blue-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {(userName || 'U').trim().charAt(0).toUpperCase()}
                </span>
                <span className="font-medium truncate hidden md:inline">
                  {userName} ·{' '}
                  {isAdmin
                    ? workspaceHierarchy.isSuperiorAdmin
                      ? 'Admin Superior'
                      : 'Admin Nível 2'
                    : currentMember?.role === 'membro'
                    ? dict.common.teamMemberRole
                    : dict.common.instructorRole}
                </span>
                <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50 text-left"
                >
                  <div className="px-3.5 py-2 border-b border-slate-100 space-y-0.5">
                    <p className="text-xs font-bold text-slate-900 truncate">{userName}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">{userEmail}</p>
                    <p className="text-[11px] font-semibold text-blue-900 pt-0.5">
                      {workspaceHierarchy.levelLabel}
                    </p>
                  </div>
                  <div className="px-2 pt-2">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        requestSignOut();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {dict.common.signOut}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <OfflineIndicator language={language} />

        {/* Main Viewport */}
        <main className="flex-1 px-3 sm:px-8 pt-4 sm:pt-6 pb-36 max-w-7xl w-full mx-auto print:p-0 print:max-w-none">
          <NotificationPermissionPromptBanner
            className="mb-5"
            environment="hr"
            pushPermission={pushPermission}
            isIOS={isIOSDevice}
            isInstalled={isPwaInstalled}
            language={language}
            onPermissionGranted={() => {
              setPushPermission('granted');
              setPushEnabled(true);
              writePushPreference(true);
            }}
            onPermissionDenied={() => {
              setPushPermission('denied');
              addToast({
                severity: 'warning',
                title: dict.notifications.pushDeniedToastTitle,
                body: dict.notifications.pushDeniedToastBody,
              });
            }}
            onOpenDevicePermissions={() => setPermissionsModalOpen(true)}
          />
          {!isBackofficePrivileged &&
            mySubscription &&
            !clientAccessState.blocked &&
            clientAccessState.daysLeft >= 0 &&
            clientAccessState.daysLeft <= 5 && (
              <div className="no-print mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
                <div className="flex items-start sm:items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    <strong>
                      {clientAccessState.daysLeft === 0
                        ? 'O seu plano expira hoje!'
                        : `Faltam ${clientAccessState.daysLeft} dia(s) para o fim do seu período (${mySubscription.planName}).`}
                    </strong>{' '}
                    Validade até{' '}
                    <span className="font-mono font-semibold">
                      {formatIsoDatePt(mySubscription.expiresAt)}
                    </span>
                    . Renove para evitar bloqueio automático.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setClientPlanModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-900 text-white hover:bg-amber-800 rounded-lg shrink-0"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Renovar / Mudar Plano
                </button>
              </div>
            )}

          {section === 'inicio' && (!allowedClientMenusSet || allowedClientMenusSet.has('inicio')) && (
            <DashboardView
              language={language}
              currentUserEmail={userEmail}
              isAdmin={isAdmin}
              company={company}
              employees={employees}
              teamMembers={teamMembers}
              warnings={warnings}
              processes={processes}
              followUps={followUps}
              hrDocuments={hrDocuments}
              finalSettlements={finalSettlements}
              allowedNavIds={visibleNavItems.map((item) => item.id)}
              loading={dataLoading}
              pushStatus={pushPermission}
              pushEnabled={pushEnabled}
              onEnablePush={handleTogglePush}
              onNavigate={handleNavigateSection}
              onOpenProcess={handleOpenProcess}
              onOpenWarning={handleOpenWarning}
            />
          )}

          <Suspense fallback={<ViewLoadingFallback />}>
            {section === 'base_dados' && activeWorkspaceOwnerId && (
              <EmployeesView
                workspaceOwnerId={activeWorkspaceOwnerId}
                language={language}
                isAdmin={isAdmin}
                hierarchy={workspaceHierarchy}
                company={company}
                employees={employees}
                warnings={warnings}
                processes={processes}
                workerPortals={workerPortals}
                teamMembers={teamMembers}
                currentUserName={userName}
                currentUserEmail={userEmail}
                platformDomain={billingPublicConfig.platformDomain}
                loading={dataLoading}
                maxEmployeesLimit={activePlanMaxEmployees}
                planName={sidebarPlanShortName}
                canLoadMore={employees.length >= employeesQueryLimit}
                onLoadMore={handleLoadMoreEmployees}
                onOpenUpgradePlan={() => setClientPlanModalOpen(true)}
                onNotifyToast={handleNotifyToast}
                onStartWarningForEmployee={handleStartWarningForEmployee}
                onStartProcessForEmployee={handleStartProcessForEmployee}
                onStartSettlementForEmployee={handleStartSettlementForEmployee}
                onStartDocumentForEmployee={handleStartDocumentForEmployee}
              />
            )}

            {section === 'portal_trabalhador' && activeWorkspaceOwnerId && (
              <WorkerHubView
                workspaceOwnerId={activeWorkspaceOwnerId}
                company={company}
                employees={employees}
                warnings={warnings}
                processes={processes}
                hrDocuments={hrDocuments}
                finalSettlements={finalSettlements}
                workerPortals={workerPortals}
                workerTasks={workerTasks}
                attendanceRecords={attendanceRecords}
                salesTargets={salesTargets}
                ephemerisDefinitions={ephemerisDefinitions}
                ephemerisActions={ephemerisActions}
                congratsConfig={congratsConfig}
                congratsLogs={congratsLogs}
                currentUserName={userName}
                currentUserEmail={userEmail}
                canPermanentlyDelete={workspaceHierarchy.canPermanentlyDelete}
                planName={mySubscription?.planName || sidebarPlanShortName}
                clientSupportTickets={mySupportTickets}
                onOpenSupplierTicket={(ticketId) => {
                  setClientSupportOrigin('client_hr');
                  setClientSupportInitialTicketId(ticketId);
                  setClientSupportOpen(true);
                }}
                platformDomain={billingPublicConfig.platformDomain}
                companyTheme={theme}
                onChangeCompanyTheme={handleThemeChange}
                onNotifyToast={handleNotifyToast}
                initialTab={workerHubInitialTab}
                onConsumeInitialTab={() => setWorkerHubInitialTab(null)}
              />
            )}

            {section === 'documentos' && activeWorkspaceOwnerId && (
              <HrDocumentsView
                workspaceOwnerId={activeWorkspaceOwnerId}
                language={language}
                company={company}
                employees={employees}
                teamMembers={teamMembers}
                hrDocuments={hrDocuments}
                warnings={warnings}
                processes={processes}
                settlements={finalSettlements}
                legislationSources={legislationSources}
                currentUserName={userName}
                currentUserEmail={userEmail}
                isAdmin={isAdmin}
                hierarchy={workspaceHierarchy}
                loading={dataLoading}
                preselectedEmployeeId={preselectedDocEmpId}
                onClearPreselectedEmployee={handleClearPreselectedDocEmp}
                onOpenAiSettings={handleOpenLexinaSettings}
                onNotifyToast={handleNotifyToast}
              />
            )}

            {section === 'advertencias' && activeWorkspaceOwnerId && (
              <WarningsView
                workspaceOwnerId={activeWorkspaceOwnerId}
                currentUserName={userName}
                currentUserEmail={userEmail}
                isAdmin={isAdmin}
                hierarchy={workspaceHierarchy}
                language={language}
                company={company}
                employees={employees}
                teamMembers={teamMembers}
                warnings={warnings}
                warningSignatures={warningSignatures}
                workerPortals={workerPortals}
                loading={dataLoading}
                preselectedEmployeeId={preselectedWarningEmpId}
                preselectedWarningId={preselectedWarningId}
                onClearPreselectedEmployee={handleClearPreselectedWarningEmp}
                onClearPreselectedWarning={handleClearPreselectedWarningId}
                onIncrementWarningCounter={handleIncrementWarningCounter}
                onOpenAiSettings={handleOpenLexinaSettings}
                onNotifyToast={handleNotifyToast}
              />
            )}

            {section === 'processos' && activeWorkspaceOwnerId && (
              <DisciplinaryProcessesView
                workspaceOwnerId={activeWorkspaceOwnerId}
                currentUserName={userName}
                currentUserEmail={userEmail}
                isAdmin={isAdmin}
                hierarchy={workspaceHierarchy}
                language={language}
                company={company}
                employees={employees}
                teamMembers={teamMembers}
                processes={processes}
                followUps={followUps}
                convocationSignatures={convocationSignatures}
                workerPortals={workerPortals}
                loading={dataLoading}
                preselectedEmployeeId={preselectedPdEmpId}
                preselectedProcessId={preselectedPdId}
                onClearPreselections={handleClearPdPreselections}
                onIncrementPdCounter={handleIncrementPdCounter}
                onStartSettlementForProcess={handleStartSettlementForProcess}
                onOpenAiSettings={handleOpenLexinaSettings}
                onNotifyToast={handleNotifyToast}
              />
            )}

            {section === 'fecho_contas' && activeWorkspaceOwnerId && (
              <FinalSettlementView
                workspaceOwnerId={activeWorkspaceOwnerId}
                currentUserName={userName}
                currentUserEmail={userEmail}
                isAdmin={isAdmin}
                hierarchy={workspaceHierarchy}
                language={language}
                company={company}
                employees={employees}
                processes={processes}
                savedSettlements={finalSettlements}
                preselectedProcessId={preselectedSettlementProcessId}
                preselectedEmployeeId={preselectedSettlementEmpId}
                onClearPreselections={handleClearSettlementPreselections}
                onSaveDefaultCompanySize={handleSaveCompanySize}
                onNotifyToast={handleNotifyToast}
              />
            )}

            {section === 'atribuicoes' && activeWorkspaceOwnerId && (
              <AssignmentsFollowUpView
                workspaceOwnerId={activeWorkspaceOwnerId}
                currentUserName={userName}
                currentUserEmail={userEmail}
                isAdmin={isAdmin}
                hierarchy={workspaceHierarchy}
                currentMemberRole={isAdmin ? 'admin' : currentMember?.role || 'instrutor'}
                language={language}
                company={company}
                employees={employees}
                workerPortals={workerPortals}
                tasks={workerTasks}
                teamMembers={teamMembers}
                processes={processes}
                warnings={warnings}
                followUps={followUps}
                sensitiveApprovals={sensitiveApprovals}
                loading={dataLoading}
                onOpenProcess={handleOpenProcess}
                onOpenWarning={handleOpenWarning}
                onTriggerGamificationSync={handleTriggerGamificationSync}
                onNotifyToast={handleNotifyToast}
              />
            )}

            {section === 'relatorios' && activeWorkspaceOwnerId && (
              <ReportsView
                workspaceOwnerId={activeWorkspaceOwnerId}
                currentUserName={userName}
                language={language}
                company={company}
                employees={employees}
                warnings={warnings}
                processes={processes}
                settlements={finalSettlements}
                hrDocuments={hrDocuments}
                attendanceRecords={attendanceRecords}
                currentUserEmail={userEmail}
                teamMembers={teamMembers}
                canPermanentlyDelete={workspaceHierarchy.canPermanentlyDelete}
                onNotifyToast={handleNotifyToast}
              />
            )}

            {section === 'definicoes' && activeWorkspaceOwnerId && (
              <SettingsView
                workspaceOwnerId={activeWorkspaceOwnerId}
                currentUserId={uid || ''}
                currentUserEmail={userEmail}
                currentUserName={userName}
                isAdmin={isAdmin}
                hierarchy={workspaceHierarchy}
                language={language}
                onChangeLanguage={handleLanguageChange}
                theme={theme}
                onChangeTheme={handleThemeChange}
                lexinaConfig={lexinaConfig}
                onChangeLexinaConfig={handleLexinaConfigChange}
                initialTab={settingsTab}
                onTabChange={setSettingsTab}
                settings={company}
                hasExistingDoc={hasSettingsDoc}
                teamMembers={teamMembers}
                currentMember={currentMember}
                warnings={warnings}
                processes={processes}
                hrDocuments={hrDocuments}
                employees={employees}
                followUps={followUps}
                settlements={finalSettlements}
                attendanceRecords={attendanceRecords}
                backups={workspaceBackups}
                legislationSources={legislationSources}
                twoFactorEmailEnabled={twoFactorEmailEnabled}
                onOpenDevicePermissions={() => setPermissionsModalOpen(true)}
                onNotifyToast={handleNotifyToast}
              />
            )}

            {section === 'suporte' && activeWorkspaceOwnerId && (
              <CompanySupportHubView
                workspaceOwnerId={activeWorkspaceOwnerId}
                currentUserEmail={userEmail}
                currentUserName={userName}
                companyName={company.companyName || mySubscription?.companyName || ''}
                planName={mySubscription?.planName || sidebarPlanShortName}
                supplierTickets={mySupportTickets}
                workerTickets={myWorkerSupportTickets}
                initialTab={supportHubInitialTab}
                initialSupplierTicketId={supportHubInitialTicketId}
                onConsumeInitialParams={() => {
                  setSupportHubInitialTab(null);
                  setSupportHubInitialTicketId(null);
                }}
                onNotifyToast={addToast}
              />
            )}

          </Suspense>
        </main>
        <footer className="no-print border-t border-slate-200/80 bg-white/70 px-4 sm:px-8 py-4 text-center text-xs text-slate-500 leading-relaxed">
          <p className="font-medium text-slate-700">Lexylabora - Todos os Direitos Reservados</p>
          <p>Multimetas, Lda - 2026</p>
        </footer>
      </div>

      {activeWorkspaceOwnerId && allowLexinaChatbot && lexinaConfig.enabled && (
        <Suspense fallback={null}>
          <LexinaChatbot
            workspaceOwnerId={activeWorkspaceOwnerId}
            userName={userName}
            userEmail={userEmail}
            isAdmin={isAdmin}
            activeSection={section}
            language={language}
            config={lexinaConfig}
            avatarUrl={company.lexinaAvatarDataUrl}
            company={company}
            teamMembers={teamMembers}
            employees={employees}
            warnings={warnings}
            processes={processes}
            followUps={followUps}
            settlements={finalSettlements}
            alerts={complianceAlerts}
            maxEmployeesLimit={activePlanMaxEmployees}
            onNavigateSection={handleNavigateSection}
            onOpenProcess={handleOpenProcess}
            onOpenWarning={handleOpenWarning}
            onOpenLexinaSettings={handleOpenLexinaSettings}
            onIncrementWarningCounter={handleIncrementWarningCounter}
            onIncrementPdCounter={handleIncrementPdCounter}
            onNotifyToast={handleNotifyToast}
          />
        </Suspense>
      )}

      <DevicePermissionsModal
        open={permissionsModalOpen}
        language={language}
        onClose={() => setPermissionsModalOpen(false)}
        onNotificationGranted={() => {
          setPushPermission('granted');
          setPushEnabled(true);
          writePushPreference(true);
        }}
      />

      {signedCopyPrompt && (
        <SendSignedCopyModal
          open={true}
          onClose={() => setSignedCopyPrompt(null)}
          {...signedCopyPrompt}
        />
      )}

      <ClientPlanModal
        open={clientPlanModalOpen}
        onClose={() => setClientPlanModalOpen(false)}
        userEmail={userEmail}
        userName={userName}
        subscription={mySubscription}
        billingConfig={billingPublicConfig}
        plans={subscriptionPlans}
        company={company}
        clientInvoices={myClientInvoices}
        isPlatformAdmin={isBackofficePrivileged}
      />

      {uid && (
        <ClientSupportModal
          open={clientSupportOpen}
          onClose={() => setClientSupportOpen(false)}
          currentUserUid={uid}
          workspaceOwnerId={activeWorkspaceOwnerId || uid}
          currentUserEmail={userEmail}
          currentUserName={userName}
          companyName={company.companyName || mySubscription?.companyName || ''}
          planName={mySubscription?.planName || sidebarPlanShortName}
          externalTickets={mySupportTickets}
          initialTicketId={clientSupportInitialTicketId}
          onConsumeInitialTicket={() => setClientSupportInitialTicketId(null)}
          defaultOrigin={clientSupportOrigin}
          defaultCategory={clientSupportDefaultCategory}
          onNotifyToast={addToast}
        />
      )}

      {activeWorkspaceOwnerId && isAdmin && subscriptionLoaded && (
        <FirstTimeOnboardingGuide
          workspaceOwnerId={activeWorkspaceOwnerId}
          userName={userName}
          companyName={company.companyName}
          companyReady={
            hasSettingsDoc &&
            Boolean((company.companyName || '').trim()) &&
            company.companyName.trim() !== 'Minha Organização, Lda.'
          }
          employeesCount={employees.filter((e) => e.status !== 'Cessado').length}
          activePortalsCount={workerPortals.filter((p) => p.active).length}
          forceOpenNonce={onboardingOpenNonce}
          dataLoading={dataLoading || permissionsModalOpen}
          isAdmin={isAdmin}
          onGoToCompanySettings={() => {
            setSettingsTab('company');
            handleNavigateSection('definicoes');
          }}
          onGoToEmployees={() => handleNavigateSection('base_dados')}
          onGoToWorkerPortalAccesses={() => {
            setWorkerHubInitialTab('profiles');
            handleNavigateSection('portal_trabalhador');
          }}
          onOpenManual={() => setManualOpen(true)}
        />
      )}

      {manualOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-50"
          role="dialog"
          aria-modal="true"
          aria-label="Manual Lexylabora"
        >
          <Suspense
            fallback={
              <div className="min-h-screen bg-slate-50 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
              </div>
            }
          >
            <LexLaboraManualPage
              onClose={() => setManualOpen(false)}
              onNavigateSection={(sec) => {
                handleNavigateSection(sec);
                setManualOpen(false);
              }}
            />
          </Suspense>
        </div>
      )}

      {confirmSignOutModal}
      <ActionFeedbackStack items={actionToasts} onDismiss={dismissToast} />
    </div>
    </SignatoriesProvider>
    </PlanAccessContext.Provider>
  );
}

export default function App() {
  const { signToken, signConvocationToken, legalPage, isManualPage, isWorkerPortal } = useMemo(() => {
    try {
      const effectiveEnv = enforceStandaloneEnvironmentUrl();
      const lockedStandaloneEnv = getLockedStandaloneEnvironment();
      const params = new URLSearchParams(window.location.search);
      const token = lockedStandaloneEnv ? '' : params.get('sign')?.trim() || '';
      const convToken = lockedStandaloneEnv ? '' : params.get('signConvocation')?.trim() || '';
      const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      const legalParam = params.get('legal')?.trim().toLowerCase();
      let legal: 'privacy' | 'terms' | null = null;
      if (!lockedStandaloneEnv) {
        if (pathname === '/privacy' || pathname === '/privacidade' || legalParam === 'privacy') {
          legal = 'privacy';
        } else if (pathname === '/terms' || pathname === '/termos' || legalParam === 'terms') {
          legal = 'terms';
        }
      }
      const manual =
        !lockedStandaloneEnv &&
        (pathname === '/manual' ||
          pathname === '/manual-lexlabora' ||
          params.get('manual')?.trim() === '1');
      const worker = effectiveEnv === 'worker';
      return {
        signToken: token,
        signConvocationToken: convToken,
        legalPage: legal,
        isManualPage: manual,
        isWorkerPortal: worker,
      };
    } catch {
      return {
        signToken: '',
        signConvocationToken: '',
        legalPage: null as 'privacy' | 'terms' | null,
        isManualPage: false,
        isWorkerPortal: false,
      };
    }
  }, []);

  return (
    <ErrorBoundary>
      {isWorkerPortal ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
            </div>
          }
        >
          <WorkerPortalView />
        </Suspense>
      ) : signConvocationToken ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
            </div>
          }
        >
          <PublicWarningSignView token={signConvocationToken} docKind="convocation" />
        </Suspense>
      ) : signToken ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
            </div>
          }
        >
          <PublicWarningSignView token={signToken} docKind="warning" />
        </Suspense>
      ) : legalPage ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
            </div>
          }
        >
          <PublicLegalPage page={legalPage} />
        </Suspense>
      ) : isManualPage ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
            </div>
          }
        >
          <LexLaboraManualPage standalone />
        </Suspense>
      ) : (
        <LexLaboraApp />
      )}
      <AppUpdateModal />
    </ErrorBoundary>
  );
}
