import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  BellOff,
  BellRing,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Compass,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  FolderOpen,
  Inbox,
  KeyRound,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  Newspaper,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Scale,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { FloatingActionButton } from './FloatingActionButton';
import {
  isContenciosoDeliveryCategory,
  MARITAL_STATUSES,
  WORKER_DELIVERY_CATEGORY_LABELS,
  WORKER_PERSONAL_DOC_CATEGORY_LABELS,
  WORKER_REQUEST_TYPE_CATALOG,
  WORKER_VITRINA_CATEGORY_LABELS,
  type CompanySettings,
  type MaritalStatus,
  type SalesTargetRecord,
  type WorkerActivityRecord,
  type WorkerActivityRsvpRecord,
  type WorkerDeliveryRecord,
  type WorkerFeedbackRecord,
  type WorkerGamificationProfile,
  type WorkerLeaderboardEntry,
  type WorkerMuralComment,
  type WorkerMuralPost,
  type WorkerMuralReaction,
  type WorkerPersonalDocCategory,
  type WorkerPersonalDocRecord,
  type WorkerPortalConfig,
  type WorkerPortalProfile,
  type WorkerRequestRecord,
  type WorkerRequestType,
  type WorkerSupportTicket,
  type WorkerTaskRecord,
  type WorkerTeamMemberRef,
  type WorkerVitrinaNotice,
} from '../types';
import { exportDocumentToPdf } from '../utils/documentExport';
import { I18N } from '../utils/i18n';
import { formatDatePt } from '../utils/lgtData';
import { applyThemeToDocument } from '../utils/theme';
import {
  normalizeWorkerMec,
  prepareSafeUploadAttachment,
  triggerDataUrlDownload,
  type ValidatedUploadAttachment,
} from '../utils/workerCrypto';
import {
  archiveWorkerRequest,
  authenticateWorker,
  buildDefaultWorkerPortalConfig,
  cancelWorkerRequest,
  changeWorkerPassword,
  deleteWorkerPersonalDoc,
  deleteWorkerRequest,
  markWorkerDeliveryReceipt,
  restoreWorkerSession,
  submitWorkerProfileUpdate,
  submitWorkerRequest,
  updateWorkerRequest,
  uploadWorkerPersonalDoc,
  type ActiveWorkerSession,
} from '../utils/workerPortalService';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  clearPushInviteDismissal,
  subscribeBrowserToWebPush,
  subscribeNotificationPermissionChange,
  type PushPermissionState,
  type ToastItem,
} from '../utils/notificationEngine';
import { ActionFeedbackStack } from './ActionFeedbackStack';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { PdfDocumentPreview } from './PdfDocumentPreview';
import { FormattedRichText } from './RichTextEditor';
import { WorkerDeliverySheetPreview } from './WorkerDeliverySheetPreview';
import {
  buildDefaultWorkerNotificationState,
  buildWorkerNotifications,
  computeTaskDeadlineStatus,
  dispatchWorkerOsNotification,
  getWorkerPushPermission,
  isWorkerNotificationUnread,
  mergeWorkerNotificationStates,
  readLocalWorkerNotificationState,
  requestWorkerPushPermission,
  saveWorkerNotificationStateToFirestore,
  statesEqual,
  updateWorkerAppBadge,
  writeLocalWorkerNotificationState,
  type WorkerNotificationItem,
  type WorkerPersistedNotificationState,
} from '../utils/workerNotificationEngine';
import {
  formatStarsPt,
  isCountableDeliveryAcknowledgement,
  projectWorkerGamificationWithLiveEngagement,
} from '../utils/workerGamification';
import { Modal } from './Modal';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import { WorkerActivitiesWorkerTab } from './WorkerActivitiesSection';
import { WorkerContenciosoSection } from './WorkerContenciosoSection';
import { WorkerFeedbackWorkerTab } from './WorkerFeedbackSection';
import { WorkerSupportWorkerTab } from './WorkerSupportSection';
import { StarRatingDisplay, WorkerGamificationWorkerTab } from './WorkerGamificationSection';
import { WorkerLexinaChatbot, type WorkerPortalNavTab } from './WorkerLexinaChatbot';
import { WorkerMuralWorkerTab } from './WorkerMuralSection';
import { NotificationPermissionPromptBanner } from './NotificationPermissionPromptBanner';
import { WorkerNotificationCenter } from './WorkerNotificationCenter';
import { WorkerOfflineIndicator, WorkerPWAInstallButton } from './WorkerPWAInstallButton';
import { WorkerManualPage } from './WorkerManualPage';
import { WorkerOnboardingGuide } from './WorkerOnboardingGuide';
import { WorkerTasksSection } from './WorkerTasksSection';
import { WorkerTeamSection } from './WorkerTeamSection';
import { AppRefreshButton } from './AppRefreshButton';
import { ConfirmActionModal } from './ConfirmActionModal';
import { LanguageSwitcherButton } from './LanguageSwitcherButton';
import { applyEnvironmentHeadMetadata, isStandalonePwa, PWA_ENV_CONFIG } from '../utils/pwaIsolation';

type WorkerTab =
  | 'mural'
  | 'tarefas'
  | 'equipa'
  | 'vitrina'
  | 'contencioso'
  | 'gamificacao'
  | 'actividades'
  | 'solicitacoes'
  | 'sugestoes'
  | 'suporte'
  | 'documentos'
  | 'definicoes';

const REQUEST_STATUS_LABELS: Record<
  WorkerRequestRecord['status'],
  { label: string; colorClass: string }
> = {
  pendente: { label: 'Pendente', colorClass: 'text-amber-700' },
  em_tratamento: { label: 'Em Tratamento', colorClass: 'text-blue-800' },
  concluido: { label: 'Concluído', colorClass: 'text-emerald-700' },
  recusado: { label: 'Recusado', colorClass: 'text-rose-700' },
  cancelado: { label: 'Cancelado', colorClass: 'text-slate-500' },
};

function formatDateTime(iso: string): string {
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

export function WorkerPortalView() {
  // Strictly in-memory session (never stored in localStorage/sessionStorage)
  const [session, setSession] = useState<ActiveWorkerSession | null>(null);
  const [activeTab, setActiveTab] = useState<WorkerTab>('mural');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarFooterOpen, setSidebarFooterOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      const params = new URLSearchParams(window.location.search);
      return path === '/worker/manual' || params.get('manual')?.trim() === '1';
    } catch {
      return false;
    }
  });
  const [guideOpenNonce, setGuideOpenNonce] = useState(0);

  // Login Form State
  const [loginMec, setLoginMec] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [restoringSession, setRestoringSession] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isResetLinkFlow, setIsResetLinkFlow] = useState(false);
  const [forceResetScreen, setForceResetScreen] = useState(false);
  const verifiedLoginPasswordRef = useRef<string>('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  // Live Portal Data
  const [notices, setNotices] = useState<WorkerVitrinaNotice[]>([]);
  const [activities, setActivities] = useState<WorkerActivityRecord[]>([]);
  const [myRsvps, setMyRsvps] = useState<WorkerActivityRsvpRecord[]>([]);
  const [feedbacks, setFeedbacks] = useState<WorkerFeedbackRecord[]>([]);
  const [supportTickets, setSupportTickets] = useState<WorkerSupportTicket[]>([]);
  const [jumpSupportTicketId, setJumpSupportTicketId] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<WorkerDeliveryRecord[]>([]);
  const [requests, setRequests] = useState<WorkerRequestRecord[]>([]);
  const [workerTasks, setWorkerTasks] = useState<WorkerTaskRecord[]>([]);
  const [workerSalesTargets, setWorkerSalesTargets] = useState<SalesTargetRecord[]>([]);
  const [teamMembers, setTeamMembers] = useState<WorkerTeamMemberRef[]>([]);
  const [teamTasks, setTeamTasks] = useState<WorkerTaskRecord[]>([]);
  const [teamSalesTargets, setTeamSalesTargets] = useState<SalesTargetRecord[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [personalDocs, setPersonalDocs] = useState<WorkerPersonalDocRecord[]>([]);
  const [muralPosts, setMuralPosts] = useState<WorkerMuralPost[]>([]);
  const [muralReactions, setMuralReactions] = useState<WorkerMuralReaction[]>([]);
  const [muralComments, setMuralComments] = useState<WorkerMuralComment[]>([]);
  const [portalConfig, setPortalConfig] = useState<WorkerPortalConfig | null>(null);
  const [gamificationProfile, setGamificationProfile] = useState<WorkerGamificationProfile | null>(null);
  const [leaderboard, setLeaderboard] = useState<WorkerLeaderboardEntry[]>([]);
  const [workerToasts, setWorkerToasts] = useState<ToastItem[]>([]);

  // Worker PWA & Zero-Repetition Notification State
  const { isIOS: isIOSDevice, isInstalled: isPwaInstalled } = usePWAInstall();
  const [pushPermission, setPushPermission] = useState<PushPermissionState>(() =>
    getWorkerPushPermission()
  );
  const [notifState, setNotifState] = useState<WorkerPersistedNotificationState>(() =>
    buildDefaultWorkerNotificationState()
  );
  const notifStateRef = useRef<WorkerPersistedNotificationState>(notifState);
  const [syncSettled, setSyncSettled] = useState(false);
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible'
  );
  const activePortalKeyRef = useRef<string>('');
  const activeProfileRef = useRef<WorkerPortalProfile | null>(null);
  const deliveriesRef = useRef<WorkerDeliveryRecord[]>([]);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const pendingDeepLinkRef = useRef<{
    tab: WorkerTab | null;
    itemId: string | null;
    notificationId: string | null;
  }>({ tab: null, itemId: null, notificationId: null });

  // Vitrina & Delivery Preview Modal
  const [openDelivery, setOpenDelivery] = useState<WorkerDeliveryRecord | null>(null);
  const [ackBusy, setAckBusy] = useState(false);

  // New / Edit Request Modal
  const [newReqOpen, setNewReqOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<WorkerRequestRecord | null>(null);
  const [reqType, setReqType] = useState<WorkerRequestType>('declaracao_trabalho');
  const [reqSubject, setReqSubject] = useState('');
  const [reqPeriod, setReqPeriod] = useState('');
  const [reqDetails, setReqDetails] = useState('');
  const [reqSaving, setReqSaving] = useState(false);
  const [reqError, setReqError] = useState('');
  const [deleteRequestTarget, setDeleteRequestTarget] = useState<WorkerRequestRecord | null>(null);
  const [deletingRequest, setDeletingRequest] = useState(false);

  // Upload Personal Doc Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [docCategory, setDocCategory] = useState<WorkerPersonalDocCategory>('bi');
  const [docTitle, setDocTitle] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [docFile, setDocFile] = useState<ValidatedUploadAttachment | null>(null);
  const [docUploading, setDocUploading] = useState(false);
  const [docError, setDocError] = useState('');
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const [deletePersonalDocTarget, setDeletePersonalDocTarget] = useState<WorkerPersonalDocRecord | null>(null);
  const [deletingPersonalDoc, setDeletingPersonalDoc] = useState(false);

  // Settings: Profile Update & Password Change
  const [profPhone, setProfPhone] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profMarital, setProfMarital] = useState<MaritalStatus>('Solteiro(a)');
  const [profEmergency, setProfEmergency] = useState('');
  const [profNote, setProfNote] = useState('');
  const [profSaving, setProfSaving] = useState(false);

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showCurPass, setShowCurPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [passSaving, setPassSaving] = useState(false);
  const [passError, setPassError] = useState('');

  const clearWorkerServerSession = useCallback(() => {
    void fetch('/api/worker-session', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    }).catch(() => {});
  }, []);

  const persistWorkerServerSession = useCallback(
    (portalKey: string, credentialHash: string, keepSignedIn: boolean) => {
      void fetch('/api/worker-session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ portalKey, credentialHash, rememberMe: keepSignedIn }),
      }).catch(() => {});
    },
    []
  );

  const handleWorkerSignOut = useCallback(() => {
    clearWorkerServerSession();
    verifiedLoginPasswordRef.current = '';
    setForceResetScreen(false);
    setUserMenuOpen(false);
    setSession(null);
  }, [clearWorkerServerSession]);

  // Restore persisted HttpOnly Worker Session on mount (if "Manter Sessão Iniciada" was enabled)
  useEffect(() => {
    let active = true;
    const restore = async () => {
      try {
        const res = await fetch('/api/worker-session', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          session?: { portalKey?: string; credentialHash?: string } | null;
        };
        const pKey = data?.session?.portalKey;
        const cHash = data?.session?.credentialHash;
        if (!pKey || !cHash) return;
        const restored = await restoreWorkerSession(pKey, cHash);
        if (!active) return;
        if (restored) {
          setSession(restored);
          setActiveTab(pendingDeepLinkRef.current.tab || 'mural');
        } else {
          clearWorkerServerSession();
        }
      } catch {
        // Ignore network/offline errors on session check
      } finally {
        if (active) setRestoringSession(false);
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, [clearWorkerServerSession]);

  const dismissWorkerToast = useCallback((id: string) => {
    setWorkerToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback((tone: 'success' | 'error', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const item: ToastItem = {
      id: `worker_toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      severity: tone === 'error' ? 'critical' : 'success',
      title: tone === 'error' ? 'Não foi possível concluir a acção' : 'Acção executada com sucesso',
      body: clean,
      durationMs: tone === 'error' ? 5500 : 4200,
    };
    setWorkerToasts((prev) => [...prev.slice(-2), item]);
  }, []);

  // Sync profile form fields whenever session profile changes
  useEffect(() => {
    if (!session) return;
    const p = session.profile;
    const src = p.pendingProfileUpdate || p;
    setProfPhone(src.phone || '');
    setProfEmail(src.email || '');
    setProfAddress(src.address || '');
    setProfMarital(src.maritalStatus || 'Solteiro(a)');
    setProfEmergency(src.emergencyContact || '');
    setProfNote(p.pendingProfileUpdate?.note || '');
  }, [session?.profile.id, session?.profile.updatedAt]);

  // Keep synchronous refs fresh for SW notification clicks & zero-duplicate persistence
  useEffect(() => {
    activePortalKeyRef.current = session?.portalKey || '';
    activeProfileRef.current = session?.profile || null;
  }, [session?.portalKey, session?.profile]);

  useEffect(() => {
    deliveriesRef.current = deliveries;
  }, [deliveries]);

  // Capture ?tab=&item=&nid= deep links and ?reset=1&mec=... password reset redirect params on load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const resetParam = params.get('reset')?.trim();
      const mecParam = params.get('mec')?.trim();
      if (mecParam) {
        setLoginMec(normalizeWorkerMec(mecParam));
      }
      if (resetParam === '1' || resetParam === 'true') {
        setIsResetLinkFlow(true);
        setForceResetScreen(true);
      }

      const rawTab = params.get('tab') as WorkerTab | null;
      const validTabs: WorkerTab[] = [
        'mural',
        'tarefas',
        'equipa',
        'vitrina',
        'contencioso',
        'gamificacao',
        'actividades',
        'solicitacoes',
        'sugestoes',
        'suporte',
        'documentos',
        'definicoes',
      ];
      const tab = rawTab && validTabs.includes(rawTab) ? rawTab : null;
      const itemId = params.get('item')?.trim() || null;
      const notificationId = params.get('nid')?.trim() || null;
      if (tab || itemId || notificationId) {
        pendingDeepLinkRef.current = { tab, itemId, notificationId };
      }
    } catch {
      // Ignore malformed query string
    }
  }, []);

  // Close top-right worker menu on outside click or Escape
  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [userMenuOpen]);

  // Ensure dedicated Worker Portal PWA manifest, icons, and title remain locked on /worker
  useEffect(() => {
    const companyTitle = session?.profile.companyName
      ? `${session.profile.companyName} — Portal do Trabalhador`
      : 'Lexylabora — Portal do Trabalhador';

    const accentThemeColors: Record<string, string> = {
      blue: '#065f46',
      red: '#450a0a',
      amber: '#451a03',
      emerald: '#065f46',
      violet: '#2e1065',
    };
    const targetColor = portalConfig?.themeAccent
      ? accentThemeColors[portalConfig.themeAccent] || '#065f46'
      : '#065f46';

    applyEnvironmentHeadMetadata('worker', {
      title: companyTitle,
      themeColor: targetColor,
    });
  }, [session?.profile.companyName, portalConfig?.themeAccent]);

  // Track visibility state + reactively observe OS notification permission changes
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const syncPermAndVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setPageVisible(visible);
      if (visible) {
        setPushPermission(getWorkerPushPermission());
      }
    };
    const onWindowFocus = () => {
      setPushPermission(getWorkerPushPermission());
    };
    document.addEventListener('visibilitychange', syncPermAndVisibility);
    window.addEventListener('focus', onWindowFocus);
    const unsubPerm = subscribeNotificationPermissionChange((next) => {
      setPushPermission(next);
    });
    return () => {
      document.removeEventListener('visibilitychange', syncPermAndVisibility);
      window.removeEventListener('focus', onWindowFocus);
      unsubPerm();
    };
  }, []);

  const workerManagerPushSyncedRef = useRef<string>('');
  useEffect(() => {
    if (
      !session?.profile?.isTeamManager ||
      !session.profile.ownerId ||
      !session.portalKey ||
      pushPermission !== 'granted'
    ) {
      return;
    }
    const syncKey = `${session.profile.ownerId}::${session.portalKey}`;
    if (workerManagerPushSyncedRef.current === syncKey) return;
    let cancelled = false;
    void subscribeBrowserToWebPush({
      ownerId: session.profile.ownerId,
      email: session.profile.email || '',
      role: 'team_manager',
      portal: 'worker',
      portalKey: session.portalKey,
    }).then((ok) => {
      if (!cancelled && ok) {
        workerManagerPushSyncedRef.current = syncKey;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [session?.profile?.isTeamManager, session?.profile?.ownerId, session?.profile?.email, session?.portalKey, pushPermission]);

  // Atomic notification state updater: syncs memory ref + localStorage + BroadcastChannel + debounced Firestore
  const applyNotifStateUpdate = useCallback(
    (
      updater: (prev: WorkerPersistedNotificationState) => WorkerPersistedNotificationState,
      options?: { syncCloud?: boolean; broadcast?: boolean }
    ) => {
      const portalKey = activePortalKeyRef.current;
      if (!portalKey) return;
      const prev = notifStateRef.current;
      const next = updater(prev);
      if (statesEqual(prev, next)) return;

      notifStateRef.current = next;
      writeLocalWorkerNotificationState(portalKey, next);
      setNotifState(next);

      if (options?.broadcast !== false && broadcastChannelRef.current) {
        try {
          broadcastChannelRef.current.postMessage({ type: 'STATE_SYNC', state: next });
        } catch {
          // Ignore closed channel
        }
      }

      if (options?.syncCloud !== false) {
        if (cloudSyncTimerRef.current !== null) {
          window.clearTimeout(cloudSyncTimerRef.current);
        }
        cloudSyncTimerRef.current = window.setTimeout(() => {
          cloudSyncTimerRef.current = null;
          const profile = activeProfileRef.current;
          if (profile && profile.portalKey === portalKey) {
            void saveWorkerNotificationStateToFirestore(profile, notifStateRef.current);
          }
        }, 900);
      }
    },
    []
  );

  const markNotificationsRead = useCallback(
    (ids: string[]) => {
      if (!ids.length) return;
      applyNotifStateUpdate((prev) =>
        mergeWorkerNotificationStates(prev, {
          readIds: ids,
          dispatchedIds: ids,
        })
      );
    },
    [applyNotifStateUpdate]
  );

  // Real-time listeners scoped strictly to the authenticated worker's 48-char capability keys
  useEffect(() => {
    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
      cloudSyncTimerRef.current = null;
    }
    if (broadcastChannelRef.current) {
      try {
        broadcastChannelRef.current.close();
      } catch {
        // ignore
      }
      broadcastChannelRef.current = null;
    }

    if (!session) {
      setNotices([]);
      setActivities([]);
      setMyRsvps([]);
      setFeedbacks([]);
      setDeliveries([]);
      setRequests([]);
      setWorkerTasks([]);
      setWorkerSalesTargets([]);
      setPersonalDocs([]);
      setMuralPosts([]);
      setMuralReactions([]);
      setMuralComments([]);
      setPortalConfig(null);
      const emptyNotif = buildDefaultWorkerNotificationState();
      notifStateRef.current = emptyNotif;
      setNotifState(emptyNotif);
      setSyncSettled(false);
      updateWorkerAppBadge(0);
      return;
    }

    const { portalKey, vitrinaKey } = session;

    // Immediately hydrate read/dispatched state from localStorage so zero duplicates occur even before Firestore replies
    const localInitial = readLocalWorkerNotificationState(portalKey);
    notifStateRef.current = localInitial;
    setNotifState(localInitial);
    setSyncSettled(false);

    // Cross-tab synchronization via BroadcastChannel + storage events
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(`lexlabora-worker-notif-${portalKey}`);
        ch.onmessage = (ev: MessageEvent) => {
          const payload = ev.data as {
            type?: string;
            state?: Partial<WorkerPersistedNotificationState>;
          };
          if (payload?.type === 'STATE_SYNC' && payload.state) {
            const merged = mergeWorkerNotificationStates(
              notifStateRef.current,
              payload.state,
              true
            );
            if (!statesEqual(notifStateRef.current, merged)) {
              notifStateRef.current = merged;
              setNotifState(merged);
            }
          }
        };
        broadcastChannelRef.current = ch;
      } catch {
        // BroadcastChannel unsupported
      }
    }

    const onStorageSync = (ev: StorageEvent) => {
      if (ev.key !== `lexlabora_worker_notif_state_v1_${portalKey}` || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as Partial<WorkerPersistedNotificationState>;
        const merged = mergeWorkerNotificationStates(notifStateRef.current, parsed, true);
        if (!statesEqual(notifStateRef.current, merged)) {
          notifStateRef.current = merged;
          setNotifState(merged);
        }
      } catch {
        // ignore malformed storage value
      }
    };
    window.addEventListener('storage', onStorageSync);

    // Track initial snapshot readiness across all worker collections before enabling live OS push
    const settledKeys = new Set<string>();
    const expectedKeys = [
      'notices',
      'deliveries',
      'requests',
      'tasks',
      'personalDocs',
      'activities',
      'feedbacks',
      'supportTickets',
      'muralPosts',
      'muralComments',
      'readState',
    ];
    let settledDone = false;
    const markStreamReady = (key: string) => {
      if (settledDone) return;
      settledKeys.add(key);
      if (settledKeys.size >= expectedKeys.length) {
        settledDone = true;
        setSyncSettled(true);
      }
    };
    const settleFallbackTimer = window.setTimeout(() => {
      if (!settledDone) {
        settledDone = true;
        setSyncSettled(true);
      }
    }, 1800);

    const unsubProfile = onSnapshot(
      doc(db, 'workerPortals', portalKey),
      (snap) => {
        if (!snap.exists()) {
          clearWorkerServerSession();
          setSession(null);
          return;
        }
        const nextProfile = {
          id: snap.id,
          ...(snap.data() as Omit<WorkerPortalProfile, 'id'>),
        };
        if (!nextProfile.active) {
          clearWorkerServerSession();
          setSession(null);
          setLoginError('O seu acesso foi suspenso pelos Recursos Humanos.');
          return;
        }
        setSession((prev) => (prev ? { ...prev, profile: nextProfile } : null));
      },
      () => {}
    );

    const unsubNotificationState = onSnapshot(
      doc(db, 'workerPortals', portalKey, 'notificationState', 'readState'),
      (snap) => {
        if (snap.exists()) {
          const remote = snap.data() as Partial<WorkerPersistedNotificationState>;
          const merged = mergeWorkerNotificationStates(notifStateRef.current, remote, true);
          if (!statesEqual(notifStateRef.current, merged)) {
            notifStateRef.current = merged;
            writeLocalWorkerNotificationState(portalKey, merged);
            setNotifState(merged);
          }
        }
        markStreamReady('readState');
      },
      () => {
        markStreamReady('readState');
      }
    );

    const unsubNotices = onSnapshot(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'notices'),
        orderBy('publishedAtIso', 'desc'),
        limit(60)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerVitrinaNotice, 'id'>) }))
          .filter((n) => n.published)
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return b.publishedAtIso.localeCompare(a.publishedAtIso);
          });
        setNotices(list);
        markStreamReady('notices');
      },
      () => markStreamReady('notices')
    );

    const unsubDeliveries = onSnapshot(
      query(
        collection(db, 'workerPortals', portalKey, 'deliveries'),
        orderBy('sentAtIso', 'desc'),
        limit(80)
      ),
      (snap) => {
        setDeliveries(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerDeliveryRecord, 'id'>) }))
        );
        markStreamReady('deliveries');
      },
      () => markStreamReady('deliveries')
    );

    const unsubRequests = onSnapshot(
      query(
        collection(db, 'workerPortals', portalKey, 'requests'),
        orderBy('createdAtIso', 'desc'),
        limit(80)
      ),
      (snap) => {
        setRequests(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerRequestRecord, 'id'>) }))
        );
        markStreamReady('requests');
      },
      () => markStreamReady('requests')
    );

    const unsubTasks = onSnapshot(
      query(
        collection(db, 'workerPortals', portalKey, 'tasks'),
        orderBy('assignedAtIso', 'desc'),
        limit(80)
      ),
      (snap) => {
        setWorkerTasks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerTaskRecord, 'id'>) }))
        );
        markStreamReady('tasks');
      },
      () => markStreamReady('tasks')
    );

    const unsubSalesTargets = onSnapshot(
      query(
        collection(db, 'workerPortals', portalKey, 'salesTargets'),
        orderBy('assignedAtIso', 'desc'),
        limit(40)
      ),
      (snap) => {
        setWorkerSalesTargets(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SalesTargetRecord, 'id'>) }))
        );
      },
      () => {}
    );

    const unsubPersonal = onSnapshot(
      query(
        collection(db, 'workerPortals', portalKey, 'personalDocs'),
        orderBy('uploadedAtIso', 'desc'),
        limit(60)
      ),
      (snap) => {
        setPersonalDocs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerPersonalDocRecord, 'id'>),
          }))
        );
        markStreamReady('personalDocs');
      },
      () => markStreamReady('personalDocs')
    );

    const unsubActivities = onSnapshot(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'activities'),
        orderBy('dateIso', 'desc'),
        limit(120)
      ),
      (snap) => {
        setActivities(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerActivityRecord, 'id'>),
          }))
        );
        markStreamReady('activities');
      },
      () => markStreamReady('activities')
    );

    const unsubRsvps = onSnapshot(
      query(collection(db, 'workerPortals', portalKey, 'activityRsvps'), limit(80)),
      (snap) => {
        setMyRsvps(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerActivityRsvpRecord, 'id'>),
          }))
        );
      },
      () => {}
    );

    const unsubFeedbacks = onSnapshot(
      query(
        collection(db, 'workerPortals', portalKey, 'feedbacks'),
        orderBy('createdAtIso', 'desc'),
        limit(60)
      ),
      (snap) => {
        setFeedbacks(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerFeedbackRecord, 'id'>),
          }))
        );
        markStreamReady('feedbacks');
      },
      () => markStreamReady('feedbacks')
    );

    const unsubSupportTickets = onSnapshot(
      query(
        collection(db, 'workerPortals', portalKey, 'supportTickets'),
        orderBy('lastMessageAtIso', 'desc'),
        limit(30)
      ),
      (snap) => {
        setSupportTickets(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerSupportTicket, 'id'>),
          }))
        );
        markStreamReady('supportTickets');
      },
      (err) => {
        console.warn('[WorkerPortal] Erro ao carregar tickets de suporte:', err);
        markStreamReady('supportTickets');
      }
    );

    const unsubMuralPosts = onSnapshot(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'muralPosts'),
        orderBy('publishedAtIso', 'desc'),
        limit(60)
      ),
      (snap) => {
        setMuralPosts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerMuralPost, 'id'>),
          }))
        );
        markStreamReady('muralPosts');
      },
      () => markStreamReady('muralPosts')
    );

    const unsubMuralReactions = onSnapshot(
      query(collection(db, 'vitrinaPortals', vitrinaKey, 'muralReactions'), limit(300)),
      (snap) => {
        setMuralReactions(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerMuralReaction, 'id'>),
          }))
        );
      },
      () => {}
    );

    const unsubMuralComments = onSnapshot(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'muralComments'),
        orderBy('createdAtIso', 'desc'),
        limit(150)
      ),
      (snap) => {
        setMuralComments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerMuralComment, 'id'>),
          }))
        );
        markStreamReady('muralComments');
      },
      () => markStreamReady('muralComments')
    );

    const unsubPortalConfig = onSnapshot(
      doc(db, 'vitrinaPortals', vitrinaKey, 'settings', 'portalConfig'),
      (snap) => {
        if (snap.exists()) {
          setPortalConfig({
            ...buildDefaultWorkerPortalConfig(session.profile.ownerId, vitrinaKey),
            ...(snap.data() as Partial<WorkerPortalConfig>),
            id: 'portalConfig',
          });
        } else {
          setPortalConfig(buildDefaultWorkerPortalConfig(session.profile.ownerId, vitrinaKey));
        }
      },
      () => {}
    );

    const unsubGamification = onSnapshot(
      doc(db, 'workerPortals', portalKey, 'gamification', 'current'),
      (snap) => {
        if (snap.exists()) {
          setGamificationProfile({
            id: snap.id,
            ...(snap.data() as Omit<WorkerGamificationProfile, 'id'>),
          });
        } else {
          setGamificationProfile(null);
        }
      },
      () => {}
    );

    const unsubLeaderboard = onSnapshot(
      query(collection(db, 'vitrinaPortals', vitrinaKey, 'leaderboard'), limit(100)),
      (snap) => {
        setLeaderboard(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerLeaderboardEntry, 'id'>),
          }))
        );
      },
      () => {}
    );

    return () => {
      window.clearTimeout(settleFallbackTimer);
      window.removeEventListener('storage', onStorageSync);
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      if (broadcastChannelRef.current) {
        try {
          broadcastChannelRef.current.close();
        } catch {
          // ignore
        }
        broadcastChannelRef.current = null;
      }
      unsubProfile();
      unsubNotificationState();
      unsubNotices();
      unsubDeliveries();
      unsubRequests();
      unsubTasks();
      unsubSalesTargets();
      unsubPersonal();
      unsubActivities();
      unsubRsvps();
      unsubFeedbacks();
      unsubSupportTickets();
      unsubMuralPosts();
      unsubMuralReactions();
      unsubMuralComments();
      unsubPortalConfig();
      unsubGamification();
      unsubLeaderboard();
    };
  }, [session?.portalKey, session?.vitrinaKey]);

  // Exclusive Team Manager subscription: ONLY workers with isTeamManager === true subscribe to teamMembers
  useEffect(() => {
    const portalKey = session?.portalKey;
    const isManager = Boolean(session?.profile.isTeamManager);
    if (!portalKey || !isManager) {
      setTeamMembers([]);
      setTeamTasks([]);
      setTeamSalesTargets([]);
      setTeamLoading(false);
      setActiveTab((prev) => (prev === 'equipa' ? 'mural' : prev));
      return;
    }

    setTeamLoading(true);
    const unsubMembers = onSnapshot(
      query(collection(db, 'workerPortals', portalKey, 'teamMembers'), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerTeamMemberRef, 'id'>),
          }))
          .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || '', 'pt'));
        setTeamMembers(list);
        setTeamLoading(false);
      },
      () => {
        setTeamLoading(false);
      }
    );

    return () => {
      unsubMembers();
    };
  }, [session?.portalKey, session?.profile.isTeamManager]);

  // Real-time tasks subscription across all active direct reports (strictly excludes private personal tasks)
  const activeTeamPortalKeysSig = useMemo(
    () =>
      teamMembers
        .filter((m) => m.portalActive && m.portalKey)
        .map((m) => m.portalKey)
        .sort()
        .join('|'),
    [teamMembers]
  );

  useEffect(() => {
    const isManager = Boolean(session?.portalKey && session?.profile.isTeamManager);
    if (!isManager || !activeTeamPortalKeysSig) {
      setTeamTasks([]);
      return;
    }

    const portalKeys = activeTeamPortalKeysSig.split('|').filter(Boolean);
    const tasksByPortal = new Map<string, WorkerTaskRecord[]>();

    const flushMerged = () => {
      const merged: WorkerTaskRecord[] = [];
      tasksByPortal.forEach((arr) => {
        for (const t of arr) {
          // Strict privacy boundary: personal self-tasks NOT submitted for approval stay private to the worker
          if (t.origin === 'worker_self' && !t.requiresManagerApproval) continue;
          merged.push(t);
        }
      });
      merged.sort((a, b) => (b.assignedAtIso || '').localeCompare(a.assignedAtIso || ''));
      setTeamTasks(merged);
    };

    const unsubs = portalKeys.map((memberPortalKey) =>
      onSnapshot(
        query(
          collection(db, 'workerPortals', memberPortalKey, 'tasks'),
          orderBy('assignedAtIso', 'desc'),
          limit(40)
        ),
        (snap) => {
          tasksByPortal.set(
            memberPortalKey,
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<WorkerTaskRecord, 'id'>),
            }))
          );
          flushMerged();
        },
        () => {
          tasksByPortal.delete(memberPortalKey);
          flushMerged();
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [session?.portalKey, session?.profile.isTeamManager, activeTeamPortalKeysSig]);

  // Real-time sales targets subscription across active direct reports (for Team Managers)
  useEffect(() => {
    const isManager = Boolean(session?.portalKey && session?.profile.isTeamManager);
    if (!isManager || !activeTeamPortalKeysSig) {
      setTeamSalesTargets([]);
      return;
    }

    const portalKeys = activeTeamPortalKeysSig.split('|').filter(Boolean);
    const targetsByPortal = new Map<string, SalesTargetRecord[]>();

    const flushMerged = () => {
      const merged: SalesTargetRecord[] = [];
      targetsByPortal.forEach((arr) => {
        for (const t of arr) merged.push(t);
      });
      merged.sort((a, b) => (b.assignedAtIso || '').localeCompare(a.assignedAtIso || ''));
      setTeamSalesTargets(merged);
    };

    const unsubs = portalKeys.map((memberPortalKey) =>
      onSnapshot(
        query(
          collection(db, 'workerPortals', memberPortalKey, 'salesTargets'),
          orderBy('assignedAtIso', 'desc'),
          limit(30)
        ),
        (snap) => {
          targetsByPortal.set(
            memberPortalKey,
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SalesTargetRecord, 'id'>),
            }))
          );
          flushMerged();
        },
        () => {
          targetsByPortal.delete(memberPortalKey);
          flushMerged();
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [session?.portalKey, session?.profile.isTeamManager, activeTeamPortalKeysSig]);

  // Apply the company's selected color palette (and seasonal auto-theme) to the Worker Portal in real time
  useEffect(() => {
    if (!portalConfig) return;
    applyThemeToDocument({
      mode: portalConfig.themeMode,
      accent: portalConfig.themeAccent,
      seasonalAuto: Boolean(portalConfig.themeSeasonalAuto),
    });
  }, [portalConfig?.themeMode, portalConfig?.themeAccent, portalConfig?.themeSeasonalAuto]);

  const unreadDeliveriesCount = useMemo(
    () =>
      deliveries.filter(
        (d) =>
          d.status === 'enviado' ||
          (d.requiresAcknowledgement && d.status !== 'confirmado')
      ).length,
    [deliveries]
  );

  const deliveryById = useMemo(() => {
    const map = new Map<string, WorkerDeliveryRecord>();
    deliveries.forEach((d) => map.set(d.id, d));
    return map;
  }, [deliveries]);

  // Live worker-side engagement counts using the exact same counting rules as HR
  const workerLiveEngagementCounts = useMemo(() => {
    const empId = session?.profile?.employeeId || '';
    return {
      muralReactions: empId
        ? muralReactions.filter((r) => r.employeeId === empId).length
        : 0,
      muralComments: empId
        ? muralComments.filter((c) => c.authorType === 'worker' && c.authorId === empId).length
        : 0,
      activitiesConfirmed: myRsvps.filter((r) => r.response === 'confirmado').length,
      feedbackSubmitted: feedbacks.filter(
        (f) => f.kind === 'sugestao' || f.kind === 'elogio'
      ).length,
      feedbackImplemented: feedbacks.filter(
        (f) => (f.kind === 'sugestao' || f.kind === 'elogio') && f.status === 'implementada'
      ).length,
      personalDocsValidated: personalDocs.filter((d) => d.status === 'validado').length,
      deliveriesConfirmed: deliveries.filter((d) => isCountableDeliveryAcknowledgement(d)).length,
      portalActive: session?.profile?.active !== false,
      tasks: workerTasks,
      salesTargets: workerSalesTargets,
    };
  }, [
    session?.profile?.employeeId,
    session?.profile?.active,
    muralReactions,
    muralComments,
    myRsvps,
    feedbacks,
    personalDocs,
    deliveries,
    workerTasks,
    workerSalesTargets,
  ]);

  const effectiveGamificationProfile = useMemo(
    () =>
      projectWorkerGamificationWithLiveEngagement(
        gamificationProfile,
        workerLiveEngagementCounts
      ).projected,
    [gamificationProfile, workerLiveEngagementCounts]
  );

  // Unified real-time notification feed across ALL Worker Portal menus
  const allNotifications = useMemo(() => {
    if (!session) return [];
    return buildWorkerNotifications({
      profile: session.profile,
      muralPosts,
      muralComments,
      tasks: workerTasks,
      teamTasks: session.profile.isTeamManager ? teamTasks : [],
      notices,
      deliveries,
      activities,
      requests,
      feedbacks,
      supportTickets,
      personalDocs,
      gamificationProfile:
        portalConfig?.gamificationEnabled !== false ? gamificationProfile : null,
      salesTargets: workerSalesTargets,
    });
  }, [
    session?.profile,
    muralPosts,
    muralComments,
    workerTasks,
    teamTasks,
    notices,
    deliveries,
    activities,
    requests,
    feedbacks,
    supportTickets,
    personalDocs,
    gamificationProfile,
    portalConfig?.gamificationEnabled,
    workerSalesTargets,
  ]);

  const readNotifIdSet = useMemo(() => new Set(notifState.readIds), [notifState.readIds]);

  const unreadNotifications = useMemo(
    () =>
      allNotifications.filter((item) =>
        isWorkerNotificationUnread(item, readNotifIdSet, notifState.baselineIso)
      ),
    [allNotifications, readNotifIdSet, notifState.baselineIso]
  );

  const unreadNotifIdSet = useMemo(
    () => new Set(unreadNotifications.map((n) => n.id)),
    [unreadNotifications]
  );

  const unreadCountByTab = useMemo(() => {
    const counts: Record<WorkerTab, number> = {
      mural: 0,
      tarefas: 0,
      equipa: 0,
      vitrina: 0,
      contencioso: 0,
      gamificacao: 0,
      actividades: 0,
      solicitacoes: 0,
      sugestoes: 0,
      suporte: 0,
      documentos: 0,
      definicoes: 0,
    };
    for (const item of unreadNotifications) {
      counts[item.tab] = (counts[item.tab] || 0) + 1;
    }
    return counts;
  }, [unreadNotifications]);

  // Keep PWA home screen app icon badge in sync with unread count
  useEffect(() => {
    updateWorkerAppBadge(session ? unreadNotifications.length : 0);
  }, [session, unreadNotifications.length]);

  // Zero-repetition OS Push Notification dispatcher + First-time baseline guard
  useEffect(() => {
    if (!session || !syncSettled) return;

    const currentState = notifStateRef.current;

    // First-ever initialization for this worker: set baseline & suppress historical OS popup storm
    // (recent unread items still appear cleanly inside the Notification Center & menu badges)
    if (!currentState.baselineIso) {
      const nowIso = new Date().toISOString();
      const existingIds = allNotifications.map((n) => n.id);
      applyNotifStateUpdate((prev) => ({
        ...mergeWorkerNotificationStates(prev, {
          dispatchedIds: existingIds,
          baselineIso: nowIso,
        }),
        baselineIso: prev.baselineIso || nowIso,
      }));
      return;
    }

    if (!currentState.pushEnabled || pushPermission !== 'granted') return;

    const dispatchedSet = new Set(currentState.dispatchedIds);
    const readSet = new Set(currentState.readIds);

    const toDispatch = unreadNotifications.filter((item) => {
      if (readSet.has(item.id) || dispatchedSet.has(item.id)) return false;
      // If worker is actively viewing this exact tab in the foreground, don't fire redundant OS popup
      // (official deliveries still alert if not yet opened)
      if (pageVisible && activeTab === item.tab && !item.requiresExplicitOpen) {
        return false;
      }
      return true;
    });

    if (toDispatch.length === 0) return;

    // Atomic mark-before-dispatch: guarantees zero duplicates across StrictMode, rapid snapshots & tabs
    const dispatchIds = toDispatch.map((n) => n.id);
    applyNotifStateUpdate((prev) =>
      mergeWorkerNotificationStates(prev, {
        dispatchedIds: dispatchIds,
      })
    );

    const companyName = session.profile.companyName;

    // If > 3 unseen items accumulated while offline/away, send 1 clean consolidated OS notification
    if (toDispatch.length > 3) {
      const latest = toDispatch[0];
      void dispatchWorkerOsNotification({
        notificationId: `batch:${latest.id}:${toDispatch.length}`,
        title: `${toDispatch.length} novidades no Portal do Trabalhador`,
        body: `Mais recente: ${latest.title} — ${latest.body}`,
        tab: latest.tab,
        itemId: latest.itemId,
        companyName,
      });
      return;
    }

    for (const item of toDispatch) {
      void dispatchWorkerOsNotification({
        notificationId: item.id,
        title: item.title,
        body: item.body,
        tab: item.tab,
        itemId: item.itemId,
        companyName,
      });
    }
  }, [
    session?.portalKey,
    session?.profile.companyName,
    syncSettled,
    allNotifications,
    unreadNotifications,
    pushPermission,
    activeTab,
    pageVisible,
    applyNotifStateUpdate,
  ]);

  // Auto-mark viewed notifications of the currently visible tab as read (zero repetition!)
  // Official deliveries requiring explicit open remain unread until opened or marked read.
  useEffect(() => {
    if (!session || !syncSettled || !pageVisible) return;
    const autoReadIds = unreadNotifications
      .filter((item) => item.tab === activeTab && !item.requiresExplicitOpen)
      .map((item) => item.id);

    if (autoReadIds.length === 0) return;

    const timer = window.setTimeout(() => {
      markNotificationsRead(autoReadIds);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [session?.portalKey, syncSettled, pageVisible, activeTab, unreadNotifications, markNotificationsRead]);

  // Apply pending ?tab=&item=&nid= deep link once authenticated & deliveries loaded
  useEffect(() => {
    if (!session) return;
    const pending = pendingDeepLinkRef.current;
    if (!pending.tab && !pending.itemId && !pending.notificationId) return;

    if (pending.notificationId) {
      markNotificationsRead([pending.notificationId]);
    }
    if (pending.tab) {
      if (pending.tab === 'equipa' && !session.profile.isTeamManager) {
        setActiveTab('mural');
      } else {
        setActiveTab(pending.tab);
      }
    }
    if (pending.itemId && deliveries.length > 0) {
      const matchDel = deliveries.find((d) => d.id === pending.itemId);
      if (matchDel) {
        setOpenDelivery(matchDel);
        markNotificationsRead([`delivery:${matchDel.id}`]);
        if (matchDel.status === 'enviado') {
          markWorkerDeliveryReceipt(matchDel, 'lido').catch(() => {});
        }
      }
      pendingDeepLinkRef.current = { tab: null, itemId: null, notificationId: null };
      try {
        window.history.replaceState(
          {},
          '',
          isStandalonePwa() ? PWA_ENV_CONFIG.worker.entryUrl : '/worker/'
        );
      } catch {
        // ignore history restrictions
      }
    } else if (!pending.itemId) {
      pendingDeepLinkRef.current = { tab: null, itemId: null, notificationId: null };
      try {
        window.history.replaceState(
          {},
          '',
          isStandalonePwa() ? PWA_ENV_CONFIG.worker.entryUrl : '/worker/'
        );
      } catch {
        // ignore history restrictions
      }
    }
  }, [session?.portalKey, session?.profile.isTeamManager, deliveries, markNotificationsRead]);

  // Listen for Service Worker notification clicks & direct OS Notification clicks
  useEffect(() => {
    const handleOpenPayload = (payload: {
      tab?: string;
      itemId?: string | null;
      notificationId?: string | null;
    }) => {
      const validTabs: WorkerTab[] = [
        'mural',
        'tarefas',
        'equipa',
        'vitrina',
        'contencioso',
        'gamificacao',
        'actividades',
        'solicitacoes',
        'sugestoes',
        'suporte',
        'documentos',
        'definicoes',
      ];
      const nextTab =
        payload.tab && validTabs.includes(payload.tab as WorkerTab)
          ? (payload.tab as WorkerTab)
          : null;

      if (!activePortalKeyRef.current) {
        pendingDeepLinkRef.current = {
          tab: nextTab,
          itemId: payload.itemId || null,
          notificationId: payload.notificationId || null,
        };
        return;
      }

      if (payload.notificationId) {
        markNotificationsRead([payload.notificationId]);
      }
      if (nextTab) {
        if (nextTab === 'equipa' && !activeProfileRef.current?.isTeamManager) {
          setActiveTab('mural');
        } else {
          setActiveTab(nextTab);
        }
        setMobileDrawerOpen(false);
      }
      if (payload.itemId) {
        const matchDel = deliveriesRef.current.find((d) => d.id === payload.itemId);
        if (matchDel) {
          setOpenDelivery(matchDel);
          markNotificationsRead([`delivery:${matchDel.id}`]);
          if (matchDel.status === 'enviado') {
            markWorkerDeliveryReceipt(matchDel, 'lido').catch(() => {});
          }
        }
      }
    };

    const handleSwMessage = (ev: MessageEvent) => {
      const data = ev.data as {
        type?: string;
        tab?: string;
        itemId?: string | null;
        notificationId?: string | null;
      };
      if (data?.type === 'LEXLABORA_WORKER_OPEN_NOTIFICATION') {
        handleOpenPayload(data);
      }
    };

    const handleCustomEvent = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          tab?: string;
          itemId?: string | null;
          notificationId?: string | null;
        }>
      ).detail;
      if (detail) handleOpenPayload(detail);
    };

    window.addEventListener('lexlabora-worker-open-notification', handleCustomEvent);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      window.removeEventListener('lexlabora-worker-open-notification', handleCustomEvent);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [markNotificationsRead]);

  // Worker table filters & sorting (Requests & Personal Docs)
  const [reqSearch, setReqSearch] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState<
    'activas' | 'todos' | 'arquivadas' | 'apagadas' | WorkerRequestRecord['status']
  >('activas');
  const [reqDateFrom, setReqDateFrom] = useState('');
  const [reqDateTo, setReqDateTo] = useState('');
  const [reqSort, setReqSort] = useState<SortState<'subject' | 'period' | 'date' | 'status'>>({
    key: 'date',
    dir: 'desc',
  });

  const [pdocSearch, setPdocSearch] = useState('');
  const [pdocStatusFilter, setPdocStatusFilter] = useState<'todos' | WorkerPersonalDocRecord['status']>('todos');
  const [pdocDateFrom, setPdocDateFrom] = useState('');
  const [pdocDateTo, setPdocDateTo] = useState('');
  const [pdocSort, setPdocSort] = useState<SortState<'doc' | 'file' | 'date' | 'status'>>({
    key: 'date',
    dir: 'desc',
  });

  const deletedRequestsCount = useMemo(
    () => requests.filter((r) => Boolean(r.deletedAtIso)).length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    const list = requests.filter((r) => {
      const isDeleted = Boolean(r.deletedAtIso);
      const isArchived = Boolean(r.archived);
      if (reqStatusFilter === 'apagadas') {
        if (!isDeleted) return false;
      } else if (reqStatusFilter === 'activas') {
        if (isDeleted || isArchived) return false;
      } else if (reqStatusFilter === 'arquivadas') {
        if (isDeleted || !isArchived) return false;
      } else if (reqStatusFilter !== 'todos') {
        if (isDeleted || isArchived || r.status !== reqStatusFilter) return false;
      }
      if (!matchesDateRange(r.createdAtIso, reqDateFrom, reqDateTo)) return false;
      if (!q) return true;
      return (
        r.subject.toLowerCase().includes(q) ||
        (r.details || '').toLowerCase().includes(q) ||
        (r.referencePeriod || '').toLowerCase().includes(q) ||
        (r.hrResponseNote || '').toLowerCase().includes(q) ||
        (r.deletionReason || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, reqSort, (r, key) => {
      switch (key) {
        case 'subject':
          return r.subject;
        case 'period':
          return r.referencePeriod || '';
        case 'date':
          return r.createdAtIso || '';
        case 'status':
          return r.status;
      }
    });
  }, [requests, reqSearch, reqStatusFilter, reqDateFrom, reqDateTo, reqSort]);

  const filteredPersonalDocs = useMemo(() => {
    const q = pdocSearch.trim().toLowerCase();
    const list = personalDocs.filter((d) => {
      if (pdocStatusFilter !== 'todos' && d.status !== pdocStatusFilter) return false;
      if (!matchesDateRange(d.uploadedAtIso, pdocDateFrom, pdocDateTo)) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        (WORKER_PERSONAL_DOC_CATEGORY_LABELS[d.category] || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, pdocSort, (d, key) => {
      switch (key) {
        case 'doc':
          return d.title;
        case 'file':
          return d.fileName;
        case 'date':
          return d.uploadedAtIso || '';
        case 'status':
          return d.status;
      }
    });
  }, [personalDocs, pdocSearch, pdocStatusFilter, pdocDateFrom, pdocDateTo, pdocSort]);

  // Vitrina & Received Deliveries filters + sorting
  const [noticeSearch, setNoticeSearch] = useState('');
  const [noticeCatFilter, setNoticeCatFilter] = useState<'todos' | WorkerVitrinaNotice['category']>('todos');
  const [noticeDateFrom, setNoticeDateFrom] = useState('');
  const [noticeDateTo, setNoticeDateTo] = useState('');
  const [noticeSort, setNoticeSort] = useState<'recent' | 'oldest' | 'title'>('recent');

  const [delSearch, setDelSearch] = useState('');
  const [delCatFilter, setDelCatFilter] = useState<'todos' | WorkerDeliveryRecord['category']>('todos');
  const [delStatusFilter, setDelStatusFilter] = useState<'todos' | WorkerDeliveryRecord['status']>('todos');
  const [delDateFrom, setDelDateFrom] = useState('');
  const [delDateTo, setDelDateTo] = useState('');
  const [delSort, setDelSort] = useState<'recent' | 'oldest' | 'title'>('recent');

  const filteredNotices = useMemo(() => {
    const q = noticeSearch.trim().toLowerCase();
    const list = notices.filter((n) => {
      if (noticeCatFilter !== 'todos' && n.category !== noticeCatFilter) return false;
      if (!matchesDateRange(n.publishedAtIso, noticeDateFrom, noticeDateTo)) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q) ||
        n.authorName.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (noticeSort === 'title') {
        return a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
      }
      if (noticeSort === 'oldest') {
        return (a.publishedAtIso || '').localeCompare(b.publishedAtIso || '');
      }
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.publishedAtIso || '').localeCompare(a.publishedAtIso || '');
    });
  }, [notices, noticeSearch, noticeCatFilter, noticeDateFrom, noticeDateTo, noticeSort]);

  // Regular HR documents in Vitrina exclude Contencioso acts (which have their own dedicated menu)
  const regularDeliveries = useMemo(
    () => deliveries.filter((d) => !isContenciosoDeliveryCategory(d.category)),
    [deliveries]
  );

  const filteredDeliveries = useMemo(() => {
    const q = delSearch.trim().toLowerCase();
    const list = regularDeliveries.filter((d) => {
      if (delCatFilter !== 'todos' && d.category !== delCatFilter) return false;
      if (delStatusFilter !== 'todos' && d.status !== delStatusFilter) return false;
      if (!matchesDateRange(d.sentAtIso, delDateFrom, delDateTo)) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        (d.documentCode || '').toLowerCase().includes(q) ||
        (WORKER_DELIVERY_CATEGORY_LABELS[d.category] || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (delSort === 'title') {
        return a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
      }
      if (delSort === 'oldest') {
        return (a.sentAtIso || '').localeCompare(b.sentAtIso || '');
      }
      return (b.sentAtIso || '').localeCompare(a.sentAtIso || '');
    });
  }, [regularDeliveries, delSearch, delCatFilter, delStatusFilter, delDateFrom, delDateTo, delSort]);

  // Build synthetic CompanySettings for branded A4 PDF export (merging live Definições synced into portalConfig)
  const syntheticCompany: CompanySettings | null = useMemo(() => {
    if (!session) return null;
    const p = session.profile;
    const cfg = portalConfig;
    const resolvedName = cfg?.companyName || p.companyName || 'Lexylabora';
    return {
      ownerId: p.ownerId,
      companyName: resolvedName,
      nif: cfg?.companyNif || p.companyNif || '',
      address: cfg?.companyAddress || '',
      city: cfg?.companyCity || p.companyCity || 'Luanda',
      phone: cfg?.companyPhone || '',
      email: cfg?.companyEmail || '',
      website: cfg?.companyWebsite || '',
      legalRepresentative: cfg?.companyLegalRepresentative || 'Direcção de Recursos Humanos',
      legalRepresentativeRole: cfg?.companyLegalRepresentativeRole || '',
      instructorDefault: '',
      logoDataUrl: cfg?.companyLogoUrl || p.companyLogoUrl || '',
      signatureDataUrl: cfg?.companySignatureUrl || '',
      stampDataUrl: cfg?.companyStampUrl || '',
      stampText: cfg?.companyStampText || resolvedName,
      warningPrefix: 'ADV',
      pdPrefix: 'PD',
      nextWarningNumber: 1,
      nextPdNumber: 1,
      convocationMinDays: 3,
      decisionMaxDays: 30,
      prescriptionDays: 22,
    };
  }, [session?.profile, portalConfig]);

  // Login Handler
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const nextSession = await authenticateWorker(loginMec, loginPassword);
      verifiedLoginPasswordRef.current = loginPassword;
      if (nextSession.profile.mustChangePassword || isResetLinkFlow) {
        setForceResetScreen(true);
        setPassError('');
        setNewPass('');
        setConfirmPass('');
        setCurPass('');
      }
      persistWorkerServerSession(nextSession.portalKey, nextSession.credentialHash, rememberMe);
      setSession(nextSession);
      setLoginPassword('');
      setActiveTab(pendingDeepLinkRef.current.tab || 'mural');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Não foi possível iniciar sessão no Portal.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  // Open Delivery & Auto-Mark Read (both in Firestore deliveries and notification readState)
  const handleOpenDelivery = async (del: WorkerDeliveryRecord) => {
    setOpenDelivery(del);
    markNotificationsRead([`delivery:${del.id}`]);
    if (del.status === 'enviado') {
      markWorkerDeliveryReceipt(del, 'lido').catch(() => {});
    }
  };

  // Notification Center & Push Controls Handlers
  const handleEnableWorkerPush = async () => {
    const result = await requestWorkerPushPermission();
    setPushPermission(result);
    if (result === 'granted') {
      clearPushInviteDismissal('worker');
      applyNotifStateUpdate((prev) => ({ ...prev, pushEnabled: true }));
      void dispatchWorkerOsNotification({
        notificationId: 'welcome-push-enabled',
        title: 'Notificações Activas · Portal do Trabalhador',
        body: 'Receberá lembretes únicos e atempados sobre tarefas, documentos oficiais e comunicados.',
        tab: activeTab,
        companyName: session?.profile.companyName,
        cooldownMs: 60 * 60 * 1000,
      });
      showToast(
        'success',
        'Notificações activadas. Receberá alertas de todas as novidades da empresa.'
      );
    } else if (result === 'denied') {
      showToast(
        'error',
        'Permissão de notificações bloqueada. Active-a nas definições do navegador.'
      );
    }
  };

  const handleSendTestWorkerPush = () => {
    if (pushPermission !== 'granted') {
      showToast('error', 'Active primeiro a permissão de notificações no navegador.');
      return;
    }
    void dispatchWorkerOsNotification({
      notificationId: 'worker-manual-test',
      title: 'Teste de Notificação · Portal do Trabalhador',
      body: 'Os alertas nativos do dispositivo estão configurados e a funcionar sem repetições.',
      tab: activeTab,
      companyName: session?.profile.companyName,
      cooldownMs: 3000,
      renotify: true,
    });
    showToast('success', 'Notificação de teste enviada para este dispositivo.');
  };

  const handleToggleWorkerPushEnabled = (enabled: boolean) => {
    applyNotifStateUpdate((prev) => ({ ...prev, pushEnabled: enabled }));
    showToast(
      'success',
      enabled
        ? 'Alertas no dispositivo activados.'
        : 'Alertas no dispositivo pausados (as novidades continuam no sino).'
    );
  };

  const handleOpenNotificationItem = (item: WorkerNotificationItem) => {
    markNotificationsRead([item.id]);
    setActiveTab(item.tab as WorkerTab);
    setMobileDrawerOpen(false);
    if (item.tab === 'suporte' && item.itemId) {
      setJumpSupportTicketId(item.itemId);
    } else if (item.category === 'official_delivery' || item.category === 'contencioso_act') {
      const del = deliveryById.get(item.itemId);
      if (del) {
        void handleOpenDelivery(del);
      }
    }
  };

  const handleMarkAllNotificationsRead = () => {
    const allUnreadIds = unreadNotifications.map((n) => n.id);
    if (allUnreadIds.length === 0) return;
    markNotificationsRead(allUnreadIds);
    showToast('success', 'Todas as notificações foram marcadas como lidas.');
  };

  const handleConfirmDeliveryReceipt = async () => {
    if (!openDelivery) return;
    setAckBusy(true);
    try {
      await markWorkerDeliveryReceipt(openDelivery, 'confirmado');
      setOpenDelivery((prev) =>
        prev
          ? {
              ...prev,
              status: 'confirmado',
              acknowledgedAtIso: new Date().toISOString(),
            }
          : null
      );
      showToast('success', 'Recepção e tomada de conhecimento confirmada.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao confirmar recepção.');
    } finally {
      setAckBusy(false);
    }
  };

  const handleDownloadDeliveryPdf = async (del: WorkerDeliveryRecord) => {
    if (!del.documentContent?.trim()) {
      if (del.attachmentDataUrl) {
        triggerDataUrlDownload(del.attachmentDataUrl, del.attachmentName || `${del.title}.pdf`);
      }
      return;
    }
    if (!syntheticCompany) return;
    const requiresReceipt =
      Boolean(del.requiresAcknowledgement) ||
      [
        'advertencia',
        'convocatoria',
        'acta_entrevista',
        'despacho_abertura',
        'decisao_disciplinar',
        'processo_disciplinar',
      ].includes(del.category);
    await exportDocumentToPdf({
      documentTitle: del.title,
      referenceCode: del.documentCode || `DOC-${del.employeeMec}`,
      issuedDate: del.sentAtIso.slice(0, 10),
      company: syntheticCompany,
      employeeName: del.employeeName,
      employeeMec: del.employeeMec,
      content: del.documentContent,
      includeSignature: true,
      includeStamp: true,
      includeWorkerReceipt: requiresReceipt,
      labels: I18N['pt-ao'].document,
    });
  };

  // Submit or Edit Worker Request
  const openEditRequestModal = (req: WorkerRequestRecord) => {
    setEditingRequest(req);
    setReqType(req.requestType);
    setReqSubject(req.subject);
    setReqPeriod(req.referencePeriod || '');
    setReqDetails(req.details || '');
    setReqError('');
    setNewReqOpen(true);
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const typeMeta = WORKER_REQUEST_TYPE_CATALOG.find((t) => t.id === reqType);
    const finalSubject = reqSubject.trim() || typeMeta?.label || 'Solicitação aos Recursos Humanos';
    setReqError('');
    setReqSaving(true);
    try {
      if (editingRequest) {
        await updateWorkerRequest({
          request: editingRequest,
          requestType: reqType,
          subject: finalSubject,
          details: reqDetails,
          referencePeriod: reqPeriod,
        });
        showToast('success', 'Solicitação actualizada com sucesso.');
      } else {
        await submitWorkerRequest({
          profile: session.profile,
          requestType: reqType,
          subject: finalSubject,
          details: reqDetails,
          referencePeriod: reqPeriod,
        });
        showToast('success', 'Solicitação enviada aos Recursos Humanos com sucesso.');
      }
      setNewReqOpen(false);
      setEditingRequest(null);
      setReqSubject('');
      setReqPeriod('');
      setReqDetails('');
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Erro ao guardar solicitação.');
    } finally {
      setReqSaving(false);
    }
  };

  // Upload Personal Document
  const handlePickPersonalFile = async (file: File | undefined) => {
    if (!file) return;
    setDocError('');
    try {
      const prepared = await prepareSafeUploadAttachment(file);
      setDocFile(prepared);
      if (!docTitle.trim()) {
        setDocTitle(WORKER_PERSONAL_DOC_CATEGORY_LABELS[docCategory]);
      }
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Ficheiro inválido.');
    }
  };

  const handleUploadPersonalDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    if (!docFile) {
      setDocError('Seleccione um ficheiro PDF ou imagem (PNG/JPG/WebP) para carregar.');
      return;
    }
    setDocError('');
    setDocUploading(true);
    try {
      await uploadWorkerPersonalDoc({
        profile: session.profile,
        category: docCategory,
        title: docTitle.trim() || WORKER_PERSONAL_DOC_CATEGORY_LABELS[docCategory],
        notes: docNotes,
        fileName: docFile.fileName,
        fileMime: docFile.mimeType,
        fileDataUrl: docFile.dataUrl,
        fileSizeBytes: docFile.sizeBytes,
      });
      setUploadOpen(false);
      setDocTitle('');
      setDocNotes('');
      setDocFile(null);
      showToast('success', 'Documento pessoal enviado para validação dos Recursos Humanos.');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Erro ao carregar documento.');
    } finally {
      setDocUploading(false);
    }
  };

  // Submit Profile Update
  const handleSaveProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setProfSaving(true);
    try {
      await submitWorkerProfileUpdate(session.profile, {
        phone: profPhone,
        email: profEmail,
        address: profAddress,
        maritalStatus: profMarital,
        emergencyContact: profEmergency,
        note: profNote,
      });
      showToast('success', 'Pedido de actualização enviado aos Recursos Humanos para aprovação.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao submeter actualização.');
    } finally {
      setProfSaving(false);
    }
  };

  // Change Password (supports both Settings form & mandatory reset redirect screen)
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setPassError('');
    const effectiveCurrentPassword = curPass.trim()
      ? curPass
      : verifiedLoginPasswordRef.current;
    if (!effectiveCurrentPassword) {
      setPassError('Introduza a senha provisória actual recebida dos Recursos Humanos.');
      return;
    }
    if (newPass.trim().length < 6) {
      setPassError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPass.trim() !== confirmPass.trim()) {
      setPassError('A confirmação da nova senha não coincide.');
      return;
    }
    setPassSaving(true);
    try {
      const nextHash = await changeWorkerPassword({
        session,
        currentPassword: effectiveCurrentPassword,
        newPassword: newPass,
      });
      if (rememberMe) {
        persistWorkerServerSession(session.portalKey, nextHash, true);
      }
      verifiedLoginPasswordRef.current = '';
      setIsResetLinkFlow(false);
      setForceResetScreen(false);
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('reset') || url.searchParams.has('mec')) {
          url.searchParams.delete('reset');
          url.searchParams.delete('mec');
          window.history.replaceState({}, '', `${url.pathname}${url.search}`);
        }
      } catch {
        // Ignore history restrictions
      }
      setSession((prev) =>
        prev
          ? {
              ...prev,
              credentialHash: nextHash,
              profile: {
                ...prev.profile,
                currentCredentialHash: nextHash,
                mustChangePassword: false,
              },
            }
          : null
      );
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      showToast('success', 'Nova senha definida com sucesso.');
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Não foi possível alterar a senha.');
    } finally {
      setPassSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // UNAUTHENTICATED VIEW: WORKER MANUAL (/worker/manual) OR WORKER LOGIN
  // -------------------------------------------------------------------------
  if (!session) {
    if (manualOpen) {
      return (
        <WorkerManualPage
          standalone
          onClose={() => {
            setManualOpen(false);
            try {
              const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
              const params = new URLSearchParams(window.location.search);
              if (path === '/worker/manual' || params.has('manual')) {
                window.history.replaceState(
                  {},
                  '',
                  isStandalonePwa() ? PWA_ENV_CONFIG.worker.entryUrl : '/worker/'
                );
              }
            } catch {
              // ignore history restrictions
            }
          }}
        />
      );
    }

    if (restoringSession) {
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-6">
          <div className="w-12 h-12 rounded-2xl overflow-hidden border border-emerald-200 bg-emerald-900 shadow-sm">
            <img
              src="/worker-pwa-192x192.png?v=2"
              alt="Lexylabora"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
            <span>A verificar sessão iniciada...</span>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <WorkerOfflineIndicator />
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
          {/* Left Brand Panel */}
          <div className="lg:col-span-7 bg-[#06382b] text-white px-6 py-6 sm:px-10 sm:py-7 lg:px-12 lg:py-8 flex flex-col justify-between gap-7">
            <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-emerald-400/40 bg-emerald-900 shadow-sm shrink-0">
                  <img
                    src="/worker-pwa-192x192.png?v=2"
                    alt="Lexylabora"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-base tracking-tight text-white truncate">
                    Lexylabora
                  </p>
                  <p className="text-[11px] font-mono text-emerald-300 truncate">
                    Portal do Trabalhador · LexxWorker
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <AppRefreshButton variant="dark" />
                <LanguageSwitcherButton variant="dark" />
              </div>
            </header>

            <div className="max-w-2xl space-y-6">
              <section className="space-y-3.5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">
                  Ambiente Exclusivo do Trabalhador
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.12] text-white [text-wrap:balance]">
                  Os seus documentos, solicitações e comunicados da empresa num só lugar.
                </h1>
                <p className="text-sm sm:text-[15px] text-slate-300 leading-relaxed max-w-xl">
                  Aceda directamente à Vitrina da sua empresa, solicite recibos, declarações e guias
                  de férias, envie os seus documentos pessoais e acompanhe notificações oficiais dos
                  Recursos Humanos com total privacidade.
                </p>
              </section>

              <section className="pt-5 border-t border-white/10 space-y-3.5">
                <h2 className="font-display text-sm font-semibold text-white">
                  Funcionalidades do Portal do Trabalhador
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-white leading-snug">
                      <span className="font-mono text-emerald-300 mr-1.5 tabular-nums">01.</span>
                      Vitrina & Documentos
                    </p>
                    <p className="text-slate-400 leading-relaxed">
                      Comunicados corporativos e documentos oficiais prontos a descarregar em PDF A4.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-white leading-snug">
                      <span className="font-mono text-emerald-300 mr-1.5 tabular-nums">02.</span>
                      Solicitações em Linha
                    </p>
                    <p className="text-slate-400 leading-relaxed">
                      Peça recibos, declarações, transferências e guias de férias com acompanhamento em tempo real.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-white leading-snug">
                      <span className="font-mono text-emerald-300 mr-1.5 tabular-nums">03.</span>
                      Documentos Pessoais
                    </p>
                    <p className="text-slate-400 leading-relaxed">
                      Envie BI, NIF, INSS, atestados médicos e justificativos com validação do RH.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-white leading-snug">
                      <span className="font-mono text-emerald-300 mr-1.5 tabular-nums">04.</span>
                      Definições & Segurança
                    </p>
                    <p className="text-slate-400 leading-relaxed">
                      Actualize os seus contactos e gira a sua senha pessoal com encriptação PBKDF2.
                    </p>
                  </div>
                </div>
              </section>
            </div>

            <footer className="pt-4 border-t border-white/10 text-xs text-slate-400 leading-relaxed">
              <span className="font-medium text-slate-200">LexxWorker</span>
              <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
              <span>Lexylabora — Acesso seguro e isolado por trabalhador</span>
            </footer>
          </div>

          {/* Right Top-Aligned Login Card */}
          <div className="lg:col-span-5 bg-slate-50 flex items-start justify-center px-5 pt-6 pb-8 sm:px-8 sm:pt-7 lg:px-10 lg:pt-8 lg:pb-10 lg:sticky lg:top-0 lg:self-start">
            <div className="w-full max-w-[26rem] bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl overflow-hidden border border-emerald-400/40 bg-emerald-900 shadow-xs shrink-0">
                    <img
                      src="/worker-pwa-192x192.png?v=2"
                      alt="LexxWorker"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display font-bold text-base tracking-tight text-slate-900 truncate">
                      Lexylabora
                    </p>
                    <p className="text-[11px] font-mono text-emerald-700 truncate">
                      Portal do Trabalhador (LexxWorker)
                    </p>
                  </div>
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Entrar no Portal do Trabalhador
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Introduza o <strong>N.º MEC</strong> e a <strong>Senha</strong> recebidos por
                    e-mail ou entregues presencialmente pelos Recursos Humanos.
                  </p>
                </div>
              </div>

              {isResetLinkFlow && (
                <div className="p-3 text-xs text-blue-950 bg-blue-50 border border-blue-200 rounded-xl flex items-start gap-2.5 leading-relaxed">
                  <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-blue-800" />
                  <span>
                    <strong>Redefinição de Acesso:</strong> Introduza o seu N.º MEC e a{' '}
                    <strong>senha provisória</strong> recebida para ser reencaminhado directamente
                    para a página de criação da sua nova senha pessoal.
                  </span>
                </div>
              )}

              {loginError && (
                <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    N.º Mecanográfico (N.º MEC)
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={loginMec}
                    onChange={(e) => setLoginMec(e.target.value)}
                    placeholder="Ex.: MEC-001"
                    className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Senha de Acesso
                  </label>
                  <div className="relative">
                    <input
                      type={showLoginPass ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Introduza a sua senha..."
                      className="w-full pl-3.5 pr-10 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      aria-label="Mostrar ou ocultar senha"
                    >
                      {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 cursor-pointer"
                  />
                  <span>Manter sessão iniciada neste dispositivo</span>
                </label>

                <button
                  type="submit"
                  disabled={loginLoading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg shadow-xs transition-colors disabled:opacity-50"
                >
                  {loginLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  {loginLoading ? 'A validar credenciais...' : 'Aceder ao Meu Portal'}
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <WorkerPWAInstallButton variant="login" />
                <button
                  type="button"
                  onClick={() => setManualOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  Ler Manual do Trabalhador
                </button>
                <div className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Esqueceu a senha ou ainda não recebeu as suas credenciais? Solicite uma
                    redefinição aos Recursos Humanos da sua empresa.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // MANDATORY PASSWORD REDEFINITION VIEW (?reset=1 or profile.mustChangePassword)
  // -------------------------------------------------------------------------
  if (session.profile.mustChangePassword || forceResetScreen) {
    const p = session.profile;
    const needsCurrentInput = !verifiedLoginPasswordRef.current;

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-start pt-8 sm:pt-14 pb-10 px-4 sm:px-6">
        <ActionFeedbackStack items={workerToasts} onDismiss={dismissWorkerToast} />
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xs p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              {p.companyLogoUrl ? (
                <img
                  src={p.companyLogoUrl}
                  alt={p.companyName}
                  className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-blue-900 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {(p.companyName || 'LL').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{p.companyName}</p>
                <p className="text-[11px] font-mono text-slate-500 truncate">
                  {p.fullName} · MEC {p.mecNumber}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleWorkerSignOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg shrink-0"
              title="Terminar sessão"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900">
              <Lock className="w-4 h-4" />
              Redefinição de Senha Obrigatória
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Defina a Sua Nova Senha
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              A sua credencial de acesso foi criada ou redefinida pelos Recursos Humanos. Introduza
              uma nova senha pessoal abaixo para aceder ao Portal do Trabalhador.
            </p>
          </div>

          {passError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{passError}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            {needsCurrentInput && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Senha Provisória Actual
                </label>
                <div className="relative">
                  <input
                    type={showCurPass ? 'text' : 'password'}
                    required
                    value={curPass}
                    onChange={(e) => setCurPass(e.target.value)}
                    placeholder="Introduza a senha provisória..."
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                    aria-label={showCurPass ? 'Ocultar senha actual' : 'Mostrar senha actual'}
                  >
                    {showCurPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nova Senha (mínimo 6 caracteres)
              </label>
              <div className="relative">
                <input
                  type={showNewPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="Crie a sua nova senha pessoal..."
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  aria-label={showNewPass ? 'Ocultar nova senha' : 'Mostrar nova senha'}
                >
                  {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Confirmar Nova Senha
              </label>
              <div className="relative">
                <input
                  type={showConfirmPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="Repita exactamente a nova senha..."
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  aria-label={
                    showConfirmPass ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'
                  }
                >
                  {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={passSaving}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50"
            >
              {passSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {passSaving ? 'A guardar nova senha...' : 'Guardar Nova Senha e Aceder ao Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // AUTHENTICATED VIEW: WORKER PORTAL SHELL (VERTICAL SIDEBAR + COMPANY PALETTE)
  // -------------------------------------------------------------------------
  const { profile } = session;
  const effectivePortalConfig: WorkerPortalConfig =
    portalConfig || buildDefaultWorkerPortalConfig(profile.ownerId, session.vitrinaKey);

  const navItems: Array<{
    id: WorkerTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'mural',
      label: 'Mural da Empresa',
      mobileLabel: 'Mural',
      icon: Newspaper,
      badge: unreadCountByTab.mural,
    },
    {
      id: 'tarefas',
      label: 'Minhas Tarefas',
      mobileLabel: 'Tarefas',
      icon: ClipboardList,
      badge:
        unreadCountByTab.tarefas ||
        workerTasks.filter((t) => !t.deletedAtIso && t.status === 'aguarda_aceitacao').length,
    },
    ...(profile.isTeamManager
      ? [
          {
            id: 'equipa' as const,
            label: 'Equipa',
            mobileLabel: 'Equipa',
            icon: Users,
            badge:
              teamTasks.filter(
                (t) =>
                  !t.deletedAtIso &&
                  (t.status === 'aguarda_aprovacao' || t.status === 'concluida')
              ).length || unreadCountByTab.equipa,
          },
        ]
      : []),
    {
      id: 'vitrina',
      label: 'Vitrina & Documentos',
      mobileLabel: 'Vitrina',
      icon: Megaphone,
      badge: unreadCountByTab.vitrina,
    },
    {
      id: 'contencioso',
      label: 'Contencioso',
      mobileLabel: 'Contencioso',
      icon: Scale,
      badge: unreadCountByTab.contencioso,
    },
    ...(effectivePortalConfig.gamificationEnabled !== false
      ? [
          {
            id: 'gamificacao' as const,
            label: 'Classificação & Estrelas',
            mobileLabel: 'Estrelas',
            icon: Trophy,
            badge: unreadCountByTab.gamificacao,
          },
        ]
      : []),
    {
      id: 'actividades',
      label: 'Actividades',
      mobileLabel: 'Actividades',
      icon: CalendarDays,
      badge: unreadCountByTab.actividades,
    },
    {
      id: 'solicitacoes',
      label: 'Solicitações',
      mobileLabel: 'Pedidos',
      icon: Inbox,
      badge: unreadCountByTab.solicitacoes,
    },
    {
      id: 'sugestoes',
      label: 'Sugestões & Reclamações',
      mobileLabel: 'Sugestões',
      icon: MessageSquareText,
      badge: unreadCountByTab.sugestoes,
    },
    {
      id: 'suporte',
      label: 'Apoio Técnico',
      mobileLabel: 'Apoio Técnico',
      icon: LifeBuoy,
      badge: unreadCountByTab.suporte,
    },
    {
      id: 'documentos',
      label: 'Documentos Pessoais',
      mobileLabel: 'Documentos',
      icon: FolderOpen,
      badge: unreadCountByTab.documentos,
    },
    { id: 'definicoes', label: 'Definições', mobileLabel: 'Definições', icon: Settings },
  ];

  const activeNavMeta = navItems.find((i) => i.id === activeTab) || navItems[0];

  const handleChatbotNavigate = (target: WorkerPortalNavTab) => {
    const mapped: WorkerTab = target === 'feedback' ? 'sugestoes' : target;
    setActiveTab(mapped);
    setMobileDrawerOpen(false);
  };

  const renderVerticalNavLinks = (closeOnPick = false) => (
    <nav className="flex-1 min-h-0 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Menu Vertical do Trabalhador">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveTab(item.id);
              if (closeOnPick) setMobileDrawerOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all text-left ${
              active
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge && item.badge > 0 ? (
              <span
                className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold tabular-nums shrink-0 ${
                  active ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-200'
                }`}
              >
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Vertical Sidebar Menu (Styled with Company Color Palette) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 theme-sidebar text-white sticky top-0 h-screen border-r border-white/10">
        {/* Company Brand Header */}
        <div className="px-4 py-5 border-b border-white/10 flex items-center gap-3">
          {profile.companyLogoUrl ? (
            <img
              src={profile.companyLogoUrl}
              alt={profile.companyName}
              className="w-10 h-10 rounded-xl object-contain bg-white p-1 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
              {(profile.companyName || 'LL').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-white truncate">
              {profile.companyName}
            </p>
            <p className="text-[11px] text-slate-300 truncate">
              Portal do Trabalhador
            </p>
          </div>
        </div>

        {/* Vertical Menu Items */}
        {renderVerticalNavLinks(false)}

        {/* Worker Profile Card + PWA Install + Logout (Collapsible, retracted by default) */}
        <div className="p-3 border-t border-white/10 space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarFooterOpen((prev) => !prev)}
            aria-expanded={sidebarFooterOpen}
            className="w-full theme-sidebar-card rounded-xl px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-white/10 transition-colors"
            title={sidebarFooterOpen ? 'Recolher ficha e opções' : 'Expandir perfil, manual, instalação e sessão'}
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{profile.fullName}</p>
              <div className="flex items-center gap-2 mt-0.5 min-w-0">
                <span className="text-[11px] text-slate-300 truncate">
                  {profile.role || profile.department || 'Colaborador'}
                </span>
                {effectivePortalConfig.gamificationEnabled !== false && effectiveGamificationProfile && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                    ★ {formatStarsPt(effectiveGamificationProfile.stars)}
                  </span>
                )}
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-300 shrink-0 transition-transform duration-200 ${
                sidebarFooterOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {sidebarFooterOpen && (
            <div className="space-y-2.5">
              <div className="theme-sidebar-card rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                <p className="text-[10px] font-mono text-slate-300">MEC: {profile.mecNumber}</p>
                {effectivePortalConfig.gamificationEnabled !== false && effectiveGamificationProfile && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('gamificacao')}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 hover:bg-amber-400/30 transition-colors"
                    title="Ver a minha classificação e estrelas"
                  >
                    <StarRatingDisplay stars={effectiveGamificationProfile.stars} size="sm" showNumeric={false} />
                    <span className="font-mono text-[10px] font-bold">
                      {formatStarsPt(effectiveGamificationProfile.stars)}
                    </span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setManualOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/15 border border-white/10 text-white transition-colors whitespace-nowrap"
                  title="Abrir Manual do Trabalhador"
                >
                  <BookOpen className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="truncate">Manual</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGuideOpenNonce((n) => n + 1)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/15 border border-white/10 text-white transition-colors whitespace-nowrap"
                  title="Reabrir Guia Inicial do Trabalhador"
                >
                  <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">Guia Inicial</span>
                </button>
              </div>
              <WorkerPWAInstallButton
                variant="sidebar"
                companyName={profile.companyName}
                onInstalled={() =>
                  showToast('success', 'Portal do Trabalhador instalado com sucesso como aplicação PWA.')
                }
              />
              <button
                type="button"
                onClick={handleWorkerSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Terminar Sessão
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile & Tablet Vertical Slide-Over Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" />
          <aside
            className="relative w-72 max-w-[85vw] theme-sidebar text-white flex flex-col h-full shadow-2xl z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {profile.companyLogoUrl ? (
                  <img
                    src={profile.companyLogoUrl}
                    alt={profile.companyName}
                    className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {(profile.companyName || 'LL').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm truncate">{profile.companyName}</p>
                  <p className="text-[11px] text-slate-300 truncate">MEC {profile.mecNumber}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderVerticalNavLinks(true)}

            <div className="p-3 border-t border-white/10 space-y-2 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarFooterOpen((prev) => !prev)}
                aria-expanded={sidebarFooterOpen}
                className="w-full theme-sidebar-card rounded-xl px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-white/10 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate">{profile.fullName}</p>
                  <div className="flex items-center gap-2 mt-0.5 min-w-0">
                    <span className="text-[11px] text-slate-300 truncate">
                      {profile.role || profile.department || 'Colaborador'}
                    </span>
                    {effectivePortalConfig.gamificationEnabled !== false && effectiveGamificationProfile && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                        ★ {formatStarsPt(effectiveGamificationProfile.stars)}
                      </span>
                    )}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-300 shrink-0 transition-transform duration-200 ${
                    sidebarFooterOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {sidebarFooterOpen && (
                <div className="space-y-2">
                  <div className="theme-sidebar-card rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                    <p className="text-[10px] font-mono text-slate-300">MEC: {profile.mecNumber}</p>
                    {effectivePortalConfig.gamificationEnabled !== false && effectiveGamificationProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('gamificacao');
                          setMobileDrawerOpen(false);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 hover:bg-amber-400/30 transition-colors"
                      >
                        <StarRatingDisplay
                          stars={effectiveGamificationProfile.stars}
                          size="sm"
                          showNumeric={false}
                        />
                        <span className="font-mono text-[10px] font-bold">
                          {formatStarsPt(effectiveGamificationProfile.stars)}
                        </span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        setManualOpen(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/15 border border-white/10 text-white transition-colors whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span className="truncate">Manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        setGuideOpenNonce((n) => n + 1);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/15 border border-white/10 text-white transition-colors whitespace-nowrap"
                    >
                      <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="truncate">Guia Inicial</span>
                    </button>
                  </div>
                  <WorkerPWAInstallButton
                    variant="sidebar"
                    companyName={profile.companyName}
                    onInstalled={() => {
                      setMobileDrawerOpen(false);
                      showToast('success', 'Portal do Trabalhador instalado com sucesso.');
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      handleWorkerSignOut();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Terminar Sessão
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Right Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <WorkerOfflineIndicator />
        {/* Top Context Bar */}
        <header className="theme-topbar bg-white border-b border-slate-200 sticky top-0 z-30">
          <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="lg:hidden p-2 -ml-1.5 rounded-lg text-slate-700 hover:bg-slate-100 shrink-0"
                aria-label="Abrir menu vertical"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
                  {activeNavMeta.label}
                </h1>
                <p className="text-[11px] text-slate-500 truncate lg:hidden">
                  {profile.companyName} · {profile.mecNumber}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {profile.isAdminWorker && (
                <span
                  title="Administrador da empresa · Tarefas sincronizadas com Ambiente Admin"
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-900 text-white text-[11px] font-semibold"
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  Administrador
                </span>
              )}
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 text-[11px] font-semibold">
                {profile.department || 'Colaborador'}
              </span>
              <span className="hidden sm:inline-flex">
                <WorkerPWAInstallButton
                  variant="topbar"
                  companyName={profile.companyName}
                  onInstalled={() =>
                    showToast('success', 'Portal do Trabalhador instalado com sucesso.')
                  }
                />
              </span>
              <div className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
                <AppRefreshButton variant="compact" />
                <LanguageSwitcherButton variant="compact" />
              </div>
              <WorkerNotificationCenter
                items={allNotifications}
                unreadIds={unreadNotifIdSet}
                pushPermission={pushPermission}
                pushEnabled={notifState.pushEnabled}
                isIOS={isIOSDevice}
                isInstalled={isPwaInstalled}
                onEnablePush={handleEnableWorkerPush}
                onTogglePushEnabled={handleToggleWorkerPushEnabled}
                onSendTest={handleSendTestWorkerPush}
                onOpenNotification={handleOpenNotificationItem}
                onMarkOneRead={(id) => markNotificationsRead([id])}
                onMarkAllRead={handleMarkAllNotificationsRead}
              />

              {/* Top-Right Clickable Worker Name Dropdown (Second Terminar Sessão option) */}
              <div ref={userMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  title="Opções da conta e terminar sessão"
                  className="inline-flex items-center gap-1.5 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 transition-colors max-w-[210px]"
                >
                  <span className="sm:hidden w-6 h-6 rounded-full bg-blue-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {(profile.fullName || 'T').trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden sm:inline truncate">{profile.fullName}</span>
                  <ChevronDown
                    className={`hidden sm:block w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${
                      userMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white border border-slate-200 shadow-lg py-1.5 z-50 text-left"
                  >
                    <div className="px-3 py-2 border-b border-slate-100">
                      <p className="text-xs font-bold text-slate-900 truncate">{profile.fullName}</p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        MEC {profile.mecNumber} · {profile.department || 'Colaborador'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setActiveTab('definicoes');
                      }}
                      className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      Definições & Segurança
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleWorkerSignOut}
                      className="w-full px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 border-t border-slate-100 mt-1"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      Terminar Sessão
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-40 space-y-5 sm:space-y-6">
        <ActionFeedbackStack items={workerToasts} onDismiss={dismissWorkerToast} />

        <NotificationPermissionPromptBanner
          environment="worker"
          pushPermission={pushPermission}
          isIOS={isIOSDevice}
          isInstalled={isPwaInstalled}
          companyName={profile.companyName}
          onPermissionGranted={() => {
            setPushPermission('granted');
            applyNotifStateUpdate((prev) => ({ ...prev, pushEnabled: true }));
          }}
          onPermissionDenied={() => {
            setPushPermission('denied');
            showToast(
              'error',
              'Permissão de notificações bloqueada. Active-a nas definições do navegador.'
            );
          }}
        />

        {profile.mustChangePassword && activeTab !== 'definicoes' && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
            <span className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-amber-700" />
              <span>
                Está a utilizar uma senha temporária emitida pelos Recursos Humanos. Recomendamos
                que defina a sua senha pessoal agora.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('definicoes')}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-900 hover:bg-amber-800 rounded-lg shrink-0"
            >
              Alterar Senha
            </button>
          </div>
        )}

        {workerTasks.some((t) => !t.deletedAtIso && t.status === 'aguarda_aceitacao') &&
          activeTab !== 'tarefas' && (
          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-blue-950">
            <span className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 shrink-0 text-blue-800" />
              <span>
                Tem{' '}
                <strong>
                  {workerTasks.filter((t) => !t.deletedAtIso && t.status === 'aguarda_aceitacao').length}{' '}
                  tarefa(s) atribuída(s)
                </strong>{' '}
                a aguardar a sua aceitação ou justificação dentro do prazo de 24 horas.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('tarefas')}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg shrink-0"
            >
              Ver Minhas Tarefas
            </button>
          </div>
        )}

        {(() => {
          const pendingEvalTasksCount = workerTasks.filter(
            (t) =>
              !t.deletedAtIso &&
              t.status === 'avaliada' &&
              (!t.workerEvalResponseStatus || t.workerEvalResponseStatus === 'pendente')
          ).length;
          const pendingEvalSalesCount = workerSalesTargets.filter(
            (s) =>
              !s.deletedAtIso &&
              s.status === 'avaliada' &&
              (!s.workerEvalResponseStatus || s.workerEvalResponseStatus === 'pendente')
          ).length;
          if (pendingEvalTasksCount === 0 && pendingEvalSalesCount === 0) return null;
          return (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-950">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
                <span>
                  <strong>Resposta Obrigatória a Avaliação (LGT vigente):</strong> tem{' '}
                  {pendingEvalTasksCount > 0 && (
                    <strong>{pendingEvalTasksCount} tarefa(s) avaliada(s)</strong>
                  )}
                  {pendingEvalTasksCount > 0 && pendingEvalSalesCount > 0 && ' e '}
                  {pendingEvalSalesCount > 0 && (
                    <strong>{pendingEvalSalesCount} meta(s) avaliada(s)</strong>
                  )}{' '}
                  a aguardar que seleccione «Aceitar» ou «Pedir reavaliação». Não responder é punível como desobediência.
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {pendingEvalTasksCount > 0 && activeTab !== 'tarefas' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('tarefas')}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                  >
                    Responder Tarefas
                  </button>
                )}
                {pendingEvalSalesCount > 0 && activeTab !== 'gamificacao' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('gamificacao')}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                  >
                    Responder Metas
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {activeTab !== 'tarefas' &&
          workerTasks.some((t) => computeTaskDeadlineStatus(t).state !== 'none') && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
              <span className="flex items-center gap-2">
                <BellRing className="w-4 h-4 shrink-0 text-amber-700" />
                <span>
                  <strong>Alerta de Limiar de Prazo:</strong> tem{' '}
                  <strong>
                    {workerTasks.filter((t) => computeTaskDeadlineStatus(t).state !== 'none').length}{' '}
                    tarefa(s)
                  </strong>{' '}
                  próxima(s) do prazo ou em atraso.
                </span>
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('tarefas')}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg shrink-0"
              >
                Ver Tarefas
              </button>
            </div>
          )}

        {profile.isTeamManager &&
          activeTab !== 'equipa' &&
          teamTasks.some(
            (t) => t.status === 'aguarda_aprovacao' || t.status === 'concluida'
          ) && (
            <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-indigo-950">
              <span className="flex items-center gap-2">
                <Users className="w-4 h-4 shrink-0 text-indigo-700" />
                <span>
                  <strong>Gestão da Equipa:</strong> existem{' '}
                  <strong>
                    {
                      teamTasks.filter(
                        (t) => t.status === 'aguarda_aprovacao' || t.status === 'concluida'
                      ).length
                    }{' '}
                    tarefa(s) da sua equipa
                  </strong>{' '}
                  a aguardar a sua aprovação ou avaliação.
                </span>
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('equipa')}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-900 hover:bg-indigo-800 rounded-lg shrink-0"
              >
                Abrir Equipa
              </button>
            </div>
          )}

        {/* ============================================================= */}
        {/* TAB 0: MURAL DA EMPRESA (FEED SOCIAL + REACÇÕES + COMENTÁRIOS) */}
        {/* ============================================================= */}
        {activeTab === 'mural' && (
          <WorkerMuralWorkerTab
            profile={profile}
            posts={muralPosts}
            reactions={muralReactions}
            comments={muralComments}
            activities={activities}
            myRsvps={myRsvps}
            onOpenActivitiesTab={() => setActiveTab('actividades')}
            onNotice={(msg) => showToast('success', msg)}
            onError={(msg) => showToast('error', msg)}
          />
        )}

        {/* ============================================================= */}
        {/* TAB 0A: MINHAS TAREFAS & ATRIBUIÇÕES (ACEITAÇÃO 24H + ENTREGA) */}
        {/* ============================================================= */}
        {activeTab === 'tarefas' && (
          <WorkerTasksSection
            profile={profile}
            tasks={workerTasks}
            onNotice={(msg) => showToast('success', msg)}
            onError={(msg) => showToast('error', msg)}
          />
        )}

        {/* ============================================================= */}
        {/* TAB 0A2: EQUIPA (EXCLUSIVO PARA GESTORES DE EQUIPA)            */}
        {/* ============================================================= */}
        {activeTab === 'equipa' && profile.isTeamManager && (
          <WorkerTeamSection
            profile={profile}
            teamMembers={teamMembers}
            teamTasks={teamTasks}
            salesTargets={teamSalesTargets}
            loading={teamLoading}
            onNotice={(msg) => showToast('success', msg)}
            onError={(msg) => showToast('error', msg)}
          />
        )}

        {/* ============================================================= */}
        {/* TAB 0B: CONTENCIOSO (ADVERTÊNCIAS E ACTOS DISCIPLINARES)      */}
        {/* ============================================================= */}
        {activeTab === 'contencioso' && (
          <WorkerContenciosoSection
            deliveries={deliveries}
            syntheticCompany={syntheticCompany}
            onOpenDelivery={handleOpenDelivery}
          />
        )}

        {/* ============================================================= */}
        {/* TAB 0C: GAMIFICAÇÃO (ESTRELAS, CLASSIFICAÇÃO E RANKING)       */}
        {/* ============================================================= */}
        {activeTab === 'gamificacao' && effectivePortalConfig.gamificationEnabled !== false && (
          <WorkerGamificationWorkerTab
            profile={gamificationProfile}
            leaderboard={leaderboard}
            currentEmployeeId={profile.employeeId}
            showLeaderboard={effectivePortalConfig.gamificationShowLeaderboard !== false}
            liveCounts={workerLiveEngagementCounts}
            salesTargets={workerSalesTargets}
            onNotice={(msg) => showToast('success', msg)}
            onError={(msg) => showToast('error', msg)}
          />
        )}

        {/* ============================================================= */}
        {/* TAB 1: VITRINA (COMUNICADOS + DOCUMENTOS RECEBIDOS DO RH)      */}
        {/* ============================================================= */}
        {activeTab === 'vitrina' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 7 Cols: Public Company Vitrina */}
            <section className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h1 className="font-display text-lg font-bold text-slate-900">
                    Vitrina da Empresa
                  </h1>
                  <p className="text-xs text-slate-500">
                    Comunicados públicos, circulares e avisos oficiais de {profile.companyName}
                  </p>
                </div>
              </div>

              {notices.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                  <Megaphone className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-800">
                    Sem comunicados publicados na Vitrina
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Os avisos gerais e circulares da sua empresa aparecerão aqui assim que forem
                    publicados pelos Recursos Humanos.
                  </p>
                </div>
              ) : (
                <>
                  <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[160px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={noticeSearch}
                          onChange={(e) => setNoticeSearch(e.target.value)}
                          placeholder="Pesquisar comunicados..."
                          className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                        />
                      </div>
                      <select
                        value={noticeCatFilter}
                        onChange={(e) =>
                          setNoticeCatFilter(
                            e.target.value as 'todos' | WorkerVitrinaNotice['category']
                          )
                        }
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="todos">Todas as categorias</option>
                        {(
                          Object.keys(WORKER_VITRINA_CATEGORY_LABELS) as Array<
                            WorkerVitrinaNotice['category']
                          >
                        ).map((cat) => (
                          <option key={cat} value={cat}>
                            {WORKER_VITRINA_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={noticeSort}
                        onChange={(e) =>
                          setNoticeSort(e.target.value as 'recent' | 'oldest' | 'title')
                        }
                        aria-label="Ordenar comunicados"
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="recent">Mais recentes</option>
                        <option value="oldest">Mais antigos</option>
                        <option value="title">Título (A→Z)</option>
                      </select>
                    </div>
                    <DateRangeFilter
                      label="Publicação:"
                      compact
                      from={noticeDateFrom}
                      to={noticeDateTo}
                      onFromChange={setNoticeDateFrom}
                      onToChange={setNoticeDateTo}
                      onClear={() => {
                        setNoticeDateFrom('');
                        setNoticeDateTo('');
                      }}
                    />
                  </div>

                  {filteredNotices.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                      Nenhum comunicado corresponde aos filtros aplicados.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredNotices.map((notice) => (
                        <article
                          key={notice.id}
                          className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-blue-900 inline-flex items-center gap-1.5">
                              {notice.pinned && <Pin className="w-3 h-3" />}
                              {WORKER_VITRINA_CATEGORY_LABELS[notice.category]}
                            </span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {formatDateTime(notice.publishedAtIso)}
                            </span>
                          </div>
                          <h2 className="text-base font-semibold text-slate-900">{notice.title}</h2>
                          {notice.body && <FormattedRichText content={notice.body} />}
                          {notice.attachmentUrl && (
                            <div className="pt-1">
                              <PdfDocumentPreview
                                vitrinaKey={notice.vitrinaKey}
                                url={notice.attachmentUrl}
                                fileName={notice.attachmentName || `${notice.title}.pdf`}
                                defaultExpanded
                              />
                            </div>
                          )}
                          <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                            Publicado por {notice.authorName}
                          </p>
                        </article>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Right 5 Cols: Official Documents Delivered by HR */}
            <section className="lg:col-span-5 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Documentos Recebidos do RH
                </h2>
                <p className="text-xs text-slate-500">
                  Recibos, declarações, guias de férias e contratos dirigidos a si (actos
                  disciplinares disponíveis no menu Contencioso)
                </p>
              </div>

              {regularDeliveries.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                  <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-800">
                    Nenhum documento recebido ainda
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Os documentos emitidos ou enviados pelos Recursos Humanos ficam disponíveis aqui
                    para leitura e transferência.
                  </p>
                </div>
              ) : (
                <>
                  <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[140px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={delSearch}
                          onChange={(e) => setDelSearch(e.target.value)}
                          placeholder="Pesquisar documento..."
                          className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                        />
                      </div>
                      <select
                        value={delCatFilter}
                        onChange={(e) =>
                          setDelCatFilter(
                            e.target.value as 'todos' | WorkerDeliveryRecord['category']
                          )
                        }
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="todos">Todas categorias</option>
                        {(
                          Object.keys(WORKER_DELIVERY_CATEGORY_LABELS) as Array<
                            WorkerDeliveryRecord['category']
                          >
                        )
                          .filter((cat) => !isContenciosoDeliveryCategory(cat))
                          .map((cat) => (
                            <option key={cat} value={cat}>
                              {WORKER_DELIVERY_CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={delStatusFilter}
                        onChange={(e) =>
                          setDelStatusFilter(
                            e.target.value as 'todos' | WorkerDeliveryRecord['status']
                          )
                        }
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="todos">Todos os estados</option>
                        <option value="enviado">Por abrir</option>
                        <option value="lido">Lido</option>
                        <option value="confirmado">Confirmado</option>
                      </select>
                      <select
                        value={delSort}
                        onChange={(e) =>
                          setDelSort(e.target.value as 'recent' | 'oldest' | 'title')
                        }
                        aria-label="Ordenar documentos recebidos"
                        className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <option value="recent">Mais recentes</option>
                        <option value="oldest">Mais antigos</option>
                        <option value="title">Título (A→Z)</option>
                      </select>
                    </div>
                    <DateRangeFilter
                      label="Recebido:"
                      compact
                      from={delDateFrom}
                      to={delDateTo}
                      onFromChange={setDelDateFrom}
                      onToChange={setDelDateTo}
                      onClear={() => {
                        setDelDateFrom('');
                        setDelDateTo('');
                      }}
                    />
                  </div>

                  {filteredDeliveries.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                      Nenhum documento corresponde aos filtros aplicados.
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                      {filteredDeliveries.map((del) => {
                        const needsAction =
                          del.status === 'enviado' ||
                          (del.requiresAcknowledgement && del.status !== 'confirmado');
                        return (
                          <button
                            key={del.id}
                            type="button"
                            onClick={() => handleOpenDelivery(del)}
                            className="w-full text-left p-4 hover:bg-slate-50 transition-colors flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 text-[11px]">
                                <span className="font-semibold text-blue-900">
                                  {WORKER_DELIVERY_CATEGORY_LABELS[del.category]}
                                </span>
                                {needsAction && (
                                  <span className="font-semibold text-amber-700">· Novo</span>
                                )}
                              </div>
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {del.title}
                              </p>
                              <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                                {formatDateTime(del.sentAtIso)}
                                {del.status === 'confirmado'
                                  ? ' · Recepção confirmada'
                                  : del.status === 'lido'
                                  ? ' · Lido'
                                  : ''}
                              </p>
                            </div>
                            <Eye className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}

        {/* ============================================================= */}
        {/* TAB 2: SOLICITAÇÕES                                            */}
        {/* ============================================================= */}
        {activeTab === 'solicitacoes' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Minhas Solicitações aos Recursos Humanos
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Peça guias de férias, declarações, recibos de vencimento e acompanhe o atendimento
                </p>
              </div>
            </div>

            <FloatingActionButton
              label="Nova Solicitação"
              shortLabel="Solicitação"
              onClick={() => {
                setEditingRequest(null);
                setReqType('declaracao_trabalho');
                setReqSubject('Declaração de Trabalho');
                setReqPeriod('');
                setReqDetails('');
                setReqError('');
                setNewReqOpen(true);
              }}
              environment="worker"
            />

            {/* Quick Request Shortcuts */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {(
                [
                  'recibo_vencimento',
                  'declaracao_trabalho',
                  'guia_ferias',
                  'pedido_transferencia',
                  'declaracao_rendimentos',
                ] as WorkerRequestType[]
              ).map((typeId) => {
                const meta = WORKER_REQUEST_TYPE_CATALOG.find((t) => t.id === typeId)!;
                return (
                  <button
                    key={typeId}
                    type="button"
                    onClick={() => {
                      setEditingRequest(null);
                      setReqType(typeId);
                      setReqSubject(meta.label);
                      setReqPeriod('');
                      setReqDetails('');
                      setReqError('');
                      setNewReqOpen(true);
                    }}
                    className="text-left p-3.5 bg-white border border-slate-200 hover:border-blue-900 rounded-xl transition-colors"
                  >
                    <p className="text-xs font-semibold text-slate-900">{meta.label}</p>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{meta.hint}</p>
                  </button>
                );
              })}
            </div>

            {/* Requests Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {requests.length > 0 && (
                <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={reqSearch}
                      onChange={(e) => setReqSearch(e.target.value)}
                      placeholder="Pesquisar solicitação..."
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                    />
                  </div>
                  <select
                    value={reqStatusFilter}
                    onChange={(e) =>
                      setReqStatusFilter(
                        e.target.value as
                          | 'activas'
                          | 'todos'
                          | 'arquivadas'
                          | 'apagadas'
                          | WorkerRequestRecord['status']
                      )
                    }
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="activas">Activas (Não arquivadas)</option>
                    <option value="pendente">Pendente</option>
                    <option value="em_tratamento">Em Tratamento</option>
                    <option value="concluido">Concluído</option>
                    <option value="recusado">Recusado</option>
                    <option value="cancelado">Cancelado</option>
                    <option value="arquivadas">Arquivadas</option>
                    {deletedRequestsCount > 0 && (
                      <option value="apagadas">
                        Apagadas pelo Superior ({deletedRequestsCount})
                      </option>
                    )}
                    <option value="todos">Todas</option>
                  </select>
                  <DateRangeFilter
                    label="Data:"
                    from={reqDateFrom}
                    to={reqDateTo}
                    onFromChange={setReqDateFrom}
                    onToChange={setReqDateTo}
                    onClear={() => {
                      setReqDateFrom('');
                      setReqDateTo('');
                    }}
                  />
                </div>
              )}
              {deletedRequestsCount > 0 && reqStatusFilter === 'activas' && (
                <div className="px-3.5 py-2.5 bg-rose-50/70 border-b border-rose-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
                  <span className="inline-flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                    Tem <strong>{deletedRequestsCount}</strong> solicitação(ões) apagada(s) pelos Recursos Humanos com justificação registada.
                  </span>
                  <button
                    type="button"
                    onClick={() => setReqStatusFilter('apagadas')}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 rounded-md"
                  >
                    Ver solicitações apagadas ({deletedRequestsCount})
                  </button>
                </div>
              )}
              {filteredRequests.length === 0 ? (
                <div className="py-12 px-6 text-center">
                  <Inbox className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-800">
                    {requests.length === 0
                      ? 'Ainda não submeteu nenhuma solicitação'
                      : 'Nenhuma solicitação corresponde aos filtros aplicados'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {requests.length === 0 ? (
                      <>
                        Clique em <strong>Nova Solicitação</strong> acima para pedir um documento ou
                        transferência aos Recursos Humanos.
                      </>
                    ) : (
                      'Ajuste a pesquisa, estado ou intervalo de datas.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <SortableTh
                          label="Solicitação"
                          sortKey="subject"
                          activeKey={reqSort.key}
                          direction={reqSort.dir}
                          onSort={(k) => setReqSort((prev) => toggleSortState(prev, k))}
                          className="py-3 px-4"
                        />
                        <SortableTh
                          label="Período / Referência"
                          sortKey="period"
                          activeKey={reqSort.key}
                          direction={reqSort.dir}
                          onSort={(k) => setReqSort((prev) => toggleSortState(prev, k))}
                          className="py-3 px-4 whitespace-nowrap"
                        />
                        <SortableTh
                          label="Data"
                          sortKey="date"
                          activeKey={reqSort.key}
                          direction={reqSort.dir}
                          onSort={(k) => setReqSort((prev) => toggleSortState(prev, k, 'desc'))}
                          className="py-3 px-4 whitespace-nowrap"
                        />
                        <SortableTh
                          label="Estado"
                          sortKey="status"
                          activeKey={reqSort.key}
                          direction={reqSort.dir}
                          onSort={(k) => setReqSort((prev) => toggleSortState(prev, k))}
                          className="py-3 px-4 whitespace-nowrap"
                        />
                        <th className="py-3 px-4 text-right whitespace-nowrap">Acção</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredRequests.map((req) => {
                        const isDeleted = Boolean(req.deletedAtIso);
                        const st = REQUEST_STATUS_LABELS[req.status];
                        const linkedDelivery = req.responseDeliveryId
                          ? deliveryById.get(req.responseDeliveryId)
                          : null;
                        const typeLabel =
                          WORKER_REQUEST_TYPE_CATALOG.find((t) => t.id === req.requestType)?.label ||
                          req.requestType;
                        return (
                          <tr
                            key={req.id}
                            className={isDeleted ? 'bg-rose-50/35' : 'hover:bg-slate-50/70'}
                          >
                            <td className="py-3 px-4 max-w-md">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-medium text-blue-900">
                                  {typeLabel}
                                </span>
                                {isDeleted && (
                                  <span className="text-[10px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                                    Apagada pelo Superior
                                  </span>
                                )}
                                {req.editedAtIso && (
                                  <span className="text-[10px] text-slate-400">(editada)</span>
                                )}
                                {req.archived && !isDeleted && (
                                  <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                    Arquivada
                                  </span>
                                )}
                              </div>
                              <p
                                className={`font-semibold ${
                                  isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                                }`}
                              >
                                {req.subject}
                              </p>
                              {req.details && req.details.toLowerCase() !== req.subject.toLowerCase() && (
                                <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                                  {req.details}
                                </p>
                              )}
                              {req.hrResponseNote && (
                                <p className="text-xs text-slate-700 mt-1">
                                  <strong>RH:</strong> {req.hrResponseNote}
                                </p>
                              )}
                              <DeletionAuditCallout
                                compact
                                deletedAtIso={req.deletedAtIso}
                                deletedByName={req.deletedByName}
                                deletedByRole={req.deletedByRole}
                                deletionReason={req.deletionReason}
                                itemLabel="Solicitação"
                              />
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {req.referencePeriod || '—'}
                            </td>
                            <td className="py-3 px-4 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                              {formatDateTime(req.deletedAtIso || req.createdAtIso)}
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                              {isDeleted ? (
                                <span className="text-rose-700">Apagada pelo Superior</span>
                              ) : (
                                <span className={st.colorClass}>{st.label}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {isDeleted ? (
                                <span className="text-[11px] font-medium text-rose-700">
                                  Registo auditado
                                </span>
                              ) : (
                                <div className="inline-flex items-center justify-end gap-2">
                                  {linkedDelivery && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenDelivery(linkedDelivery)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      Abrir Documento
                                    </button>
                                  )}
                                  {req.status === 'pendente' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openEditRequestModal(req)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                                        title="Editar solicitação"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                        Editar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          cancelWorkerRequest(req)
                                            .then(() => showToast('success', 'Solicitação cancelada.'))
                                            .catch(() => {})
                                        }
                                        className="px-2 py-1.5 text-xs font-medium text-amber-800 hover:underline"
                                      >
                                        Cancelar
                                      </button>
                                    </>
                                  )}
                                  {req.status !== 'pendente' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        archiveWorkerRequest(req, !req.archived)
                                          .then(() =>
                                            showToast(
                                              'success',
                                              req.archived
                                                ? 'Solicitação restaurada do arquivo.'
                                                : 'Solicitação arquivada.'
                                            )
                                          )
                                          .catch(() =>
                                            showToast(
                                              'error',
                                              'Não foi possível actualizar o arquivo da solicitação.'
                                            )
                                          )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                                      title={req.archived ? 'Desarquivar' : 'Arquivar solicitação'}
                                    >
                                      {req.archived ? (
                                        <>
                                          <ArchiveRestore className="w-3.5 h-3.5" />
                                          Desarquivar
                                        </>
                                      ) : (
                                        <>
                                          <Archive className="w-3.5 h-3.5" />
                                          Arquivar
                                        </>
                                      )}
                                    </button>
                                  )}
                                  {(req.status === 'pendente' || req.status === 'cancelado') && (
                                    <button
                                      type="button"
                                      onClick={() => setDeleteRequestTarget(req)}
                                      className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-lg border border-transparent hover:border-rose-200"
                                      title="Eliminar solicitação"
                                      aria-label="Eliminar solicitação"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              )}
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

        {/* ============================================================= */}
        {/* TAB 3: DOCUMENTOS PESSOAIS                                     */}
        {/* ============================================================= */}
        {activeTab === 'documentos' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Documentos Pessoais
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Carregue BI, NIF, INSS, atestados médicos, justificativos ou certificados para o
                  seu processo individual
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDocError('');
                  setDocFile(null);
                  setDocTitle('');
                  setDocNotes('');
                  setUploadOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg self-start sm:self-auto"
              >
                <Upload className="w-4 h-4" />
                Carregar Documento
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {personalDocs.length > 0 && (
                <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pdocSearch}
                      onChange={(e) => setPdocSearch(e.target.value)}
                      placeholder="Pesquisar documento ou ficheiro..."
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                    />
                  </div>
                  <select
                    value={pdocStatusFilter}
                    onChange={(e) =>
                      setPdocStatusFilter(e.target.value as 'todos' | WorkerPersonalDocRecord['status'])
                    }
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="todos">Todos os estados</option>
                    <option value="pendente">Pendente</option>
                    <option value="validado">Validado</option>
                    <option value="rejeitado">Rejeitado</option>
                  </select>
                  <DateRangeFilter
                    label="Enviado:"
                    from={pdocDateFrom}
                    to={pdocDateTo}
                    onFromChange={setPdocDateFrom}
                    onToChange={setPdocDateTo}
                    onClear={() => {
                      setPdocDateFrom('');
                      setPdocDateTo('');
                    }}
                  />
                </div>
              )}
              {filteredPersonalDocs.length === 0 ? (
                <div className="py-12 px-6 text-center">
                  <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-800">
                    {personalDocs.length === 0
                      ? 'Ainda não carregou documentos pessoais'
                      : 'Nenhum documento corresponde aos filtros aplicados'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {personalDocs.length === 0
                      ? 'Pode enviar ficheiros PDF ou fotografias nítidas (PNG/JPG) até 380 KB.'
                      : 'Ajuste a pesquisa, estado ou intervalo de datas.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <SortableTh
                          label="Documento"
                          sortKey="doc"
                          activeKey={pdocSort.key}
                          direction={pdocSort.dir}
                          onSort={(k) => setPdocSort((prev) => toggleSortState(prev, k))}
                          className="py-3 px-4"
                        />
                        <SortableTh
                          label="Ficheiro"
                          sortKey="file"
                          activeKey={pdocSort.key}
                          direction={pdocSort.dir}
                          onSort={(k) => setPdocSort((prev) => toggleSortState(prev, k))}
                          className="py-3 px-4"
                        />
                        <SortableTh
                          label="Enviado em"
                          sortKey="date"
                          activeKey={pdocSort.key}
                          direction={pdocSort.dir}
                          onSort={(k) => setPdocSort((prev) => toggleSortState(prev, k, 'desc'))}
                          className="py-3 px-4 whitespace-nowrap"
                        />
                        <SortableTh
                          label="Validação RH"
                          sortKey="status"
                          activeKey={pdocSort.key}
                          direction={pdocSort.dir}
                          onSort={(k) => setPdocSort((prev) => toggleSortState(prev, k))}
                          className="py-3 px-4 whitespace-nowrap"
                        />
                        <th className="py-3 px-4 text-right whitespace-nowrap">Acções</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredPersonalDocs.map((docItem) => (
                        <tr key={docItem.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <p className="text-xs font-semibold text-blue-900">
                              {WORKER_PERSONAL_DOC_CATEGORY_LABELS[docItem.category]}
                            </p>
                            <p className="font-medium text-slate-900">{docItem.title}</p>
                            {docItem.reviewNote && (
                              <p className="text-xs text-slate-500 mt-0.5">
                                RH: {docItem.reviewNote}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            <p className="truncate max-w-[180px]">{docItem.fileName}</p>
                            <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {Math.max(1, Math.round(docItem.fileSizeBytes / 1024))} KB
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                            {formatDateTime(docItem.uploadedAtIso)}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                            <span
                              className={
                                docItem.status === 'validado'
                                  ? 'text-emerald-700'
                                  : docItem.status === 'rejeitado'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                              }
                            >
                              {docItem.status === 'validado'
                                ? 'Validado'
                                : docItem.status === 'rejeitado'
                                ? 'Rejeitado'
                                : 'Em Análise'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDataUrlDownload(docItem.fileDataUrl, docItem.fileName)
                                }
                                title="Descarregar"
                                className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                              {docItem.status !== 'validado' && (
                                <button
                                  type="button"
                                  onClick={() => setDeletePersonalDocTarget(docItem)}
                                  title="Eliminar"
                                  className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                                >
                                  <Trash2 className="w-4 h-4" />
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
            </div>
          </div>
        )}

        {/* ============================================================= */}
        {/* TAB 1B: ACTIVIDADES (CALENDÁRIO / LISTA + CONFIRMAR PRESENÇA)  */}
        {/* ============================================================= */}
        {activeTab === 'actividades' && (
          <WorkerActivitiesWorkerTab
            profile={profile}
            activities={activities}
            myRsvps={myRsvps}
            onToast={showToast}
          />
        )}

        {/* ============================================================= */}
        {/* TAB 2B: SUGESTÕES E RECLAMAÇÕES                                */}
        {/* ============================================================= */}
        {activeTab === 'sugestoes' && (
          <WorkerFeedbackWorkerTab
            profile={profile}
            feedbacks={feedbacks}
            onToast={showToast}
          />
        )}

        {/* ============================================================= */}
        {/* TAB 2C: SUPORTE TÉCNICO (TICKETS DO TRABALHADOR)               */}
        {/* ============================================================= */}
        {activeTab === 'suporte' && (
          <WorkerSupportWorkerTab
            profile={profile}
            tickets={supportTickets}
            accentColor="#065f46"
            accentBg="#ecfdf5"
            accentBorder="#a7f3d0"
            initialTicketId={jumpSupportTicketId}
            onConsumeInitialTicket={() => setJumpSupportTicketId(null)}
            onNotifyToast={(t) =>
              showToast(t.tone === 'critical' ? 'error' : 'success', `${t.title}: ${t.body}`)
            }
          />
        )}

        {/* ============================================================= */}
        {/* TAB 4: DEFINIÇÕES (DADOS PESSOAIS + ALTERAÇÃO DE SENHA)        */}
        {/* ============================================================= */}
        {activeTab === 'definicoes' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Contractual Read-only + Editable Personal Data */}
            <div className="lg:col-span-7 space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Dados Contratuais Oficiais
                  </h2>
                  <p className="text-xs text-slate-500">
                    Informação sincronizada directamente com a ficha da empresa
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-slate-500">N.º MEC</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5">{profile.mecNumber}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Admissão</p>
                    <p className="font-mono text-slate-900 mt-0.5">
                      {formatDatePt(profile.admissionDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Contrato</p>
                    <p className="font-medium text-slate-900 mt-0.5">{profile.contractType}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Função</p>
                    <p className="font-medium text-slate-900 mt-0.5">{profile.role || '—'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Departamento</p>
                    <p className="font-medium text-slate-900 mt-0.5">{profile.department || '—'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Local de Trabalho</p>
                    <p className="font-medium text-slate-900 mt-0.5">
                      {profile.workLocation || '—'}
                    </p>
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleSaveProfileUpdate}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Actualizar Os Meus Dados Pessoais
                    </h2>
                    <p className="text-xs text-slate-500">
                      As alterações são enviadas aos Recursos Humanos para validação e actualização
                      da ficha
                    </p>
                  </div>
                  {profile.pendingProfileUpdate && (
                    <span className="text-[11px] font-semibold text-amber-700">
                      Alteração pendente de aprovação
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Telefone / Telemóvel
                    </label>
                    <input
                      type="text"
                      value={profPhone}
                      onChange={(e) => setProfPhone(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      E-mail Pessoal / Corporativo
                    </label>
                    <input
                      type="email"
                      value={profEmail}
                      onChange={(e) => setProfEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Estado Civil
                    </label>
                    <select
                      value={profMarital}
                      onChange={(e) => setProfMarital(e.target.value as MaritalStatus)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                    >
                      {MARITAL_STATUSES.map((ms) => (
                        <option key={ms} value={ms}>
                          {ms}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Contacto de Emergência
                    </label>
                    <input
                      type="text"
                      value={profEmergency}
                      onChange={(e) => setProfEmergency(e.target.value)}
                      placeholder="Nome e número de telefone"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Morada Completa
                    </label>
                    <input
                      type="text"
                      value={profAddress}
                      onChange={(e) => setProfAddress(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nota para os Recursos Humanos (opcional)
                    </label>
                    <input
                      type="text"
                      value={profNote}
                      onChange={(e) => setProfNote(e.target.value)}
                      placeholder="Ex.: Mudança de residência recente..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={profSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                  >
                    {profSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Enviar Actualização ao RH
                  </button>
                </div>
              </form>
            </div>

            {/* Right 5 Cols: PWA, Notifications & Password Security */}
            <div className="lg:col-span-5 space-y-5">
              {/* PWA Install & OS Notifications Preferences */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Aplicação PWA & Notificações
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Receba alertas sem repetições sempre que a empresa publicar novidades no Mural,
                    Vitrina, Documentos, Actividades ou responder aos seus pedidos
                  </p>
                </div>

                <WorkerPWAInstallButton
                  variant="card"
                  companyName={profile.companyName}
                  onInstalled={() =>
                    showToast('success', 'Portal do Trabalhador instalado com sucesso.')
                  }
                />

                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      {pushPermission === 'granted' && notifState.pushEnabled ? (
                        <BellRing className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <BellOff className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>Notificações no Dispositivo</span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        pushPermission === 'granted' && notifState.pushEnabled
                          ? 'text-emerald-700'
                          : pushPermission === 'denied'
                          ? 'text-rose-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {pushPermission === 'granted'
                        ? notifState.pushEnabled
                          ? 'Activas'
                          : 'Pausadas'
                        : pushPermission === 'denied'
                        ? 'Bloqueadas'
                        : pushPermission === 'unsupported'
                        ? 'Indisponível'
                        : 'Por activar'}
                    </span>
                  </div>

                  {pushPermission === 'granted' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleWorkerPushEnabled(!notifState.pushEnabled)}
                        className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors ${
                          notifState.pushEnabled
                            ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                            : 'bg-blue-900 text-white hover:bg-blue-800'
                        }`}
                      >
                        {notifState.pushEnabled ? 'Pausar Alertas' : 'Activar Alertas'}
                      </button>
                    </div>
                  ) : pushPermission === 'denied' ? (
                    <p className="text-[11px] text-amber-800 leading-relaxed">
                      As notificações foram bloqueadas neste navegador. Abra as definições do site
                      (ícone de cadeado na barra de endereços) e permita Notificações.
                    </p>
                  ) : pushPermission === 'unsupported' ? (
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {isIOSDevice && !isPwaInstalled
                        ? 'No iPhone/iPad, adicione o Portal ao Ecrã Principal para activar notificações do sistema.'
                        : 'Este navegador não suporta notificações do sistema; as novidades continuam visíveis na Central de Notificações.'}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleEnableWorkerPush()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      Activar Notificações de Novidades
                    </button>
                  )}

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    As notificações lidas ou visualizadas ficam sincronizadas na sua conta e nunca
                    voltam a repetir-se.
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleChangePassword}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Segurança & Alterar Senha
                  </h2>
                  <p className="text-xs text-slate-500">
                    Substitua a senha temporária ou actualize a sua senha pessoal de acesso
                  </p>
                </div>

                {passError && (
                  <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                    {passError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Senha Actual
                  </label>
                  <div className="relative">
                    <input
                      type={showCurPass ? 'text' : 'password'}
                      required
                      value={curPass}
                      onChange={(e) => setCurPass(e.target.value)}
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      aria-label={showCurPass ? 'Ocultar senha actual' : 'Mostrar senha actual'}
                    >
                      {showCurPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nova Senha (mínimo 6 caracteres)
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      aria-label={showNewPass ? 'Ocultar nova senha' : 'Mostrar nova senha'}
                    >
                      {showNewPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Confirmar Nova Senha
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      aria-label={
                        showConfirmPass ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'
                      }
                    >
                      {showConfirmPass ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={passSaving}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {passSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  Actualizar Senha de Acesso
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* MODAL: VIEW OFFICIAL HR DOCUMENT */}
      <Modal
        open={Boolean(openDelivery)}
        onClose={() => setOpenDelivery(null)}
        title={openDelivery?.title || ''}
        subtitle={
          openDelivery
            ? `${WORKER_DELIVERY_CATEGORY_LABELS[openDelivery.category]} · Enviado em ${formatDateTime(
                openDelivery.sentAtIso
              )}`
            : ''
        }
        size="lg"
        footer={
          openDelivery ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {openDelivery.documentContent && (
                  <button
                    type="button"
                    onClick={() => handleDownloadDeliveryPdf(openDelivery)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Baixar PDF A4
                  </button>
                )}
                {openDelivery.attachmentDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerDataUrlDownload(
                        openDelivery.attachmentDataUrl,
                        openDelivery.attachmentName || 'documento.pdf'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    Baixar Anexo
                  </button>
                )}
                {openDelivery.status !== 'confirmado' && (
                  <button
                    type="button"
                    disabled={ackBusy}
                    onClick={handleConfirmDeliveryReceipt}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    {ackBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileCheck2 className="w-3.5 h-3.5" />
                    )}
                    Confirmar Recepção
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpenDelivery(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Fechar
              </button>
            </div>
          ) : null
        }
      >
        {openDelivery && (
          <div className="space-y-4">
            {openDelivery.summary && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                {openDelivery.summary}
              </div>
            )}
            {openDelivery.status === 'confirmado' && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  Recepção confirmada em {formatDateTime(openDelivery.acknowledgedAtIso)}
                </span>
              </div>
            )}
            {openDelivery.documentContent && (
              <WorkerDeliverySheetPreview
                delivery={openDelivery}
                company={syntheticCompany}
                maxHeightClass="max-h-[56vh]"
              />
            )}
            {openDelivery.attachmentDataUrl &&
              openDelivery.attachmentMime.startsWith('image/') && (
                <img
                  src={openDelivery.attachmentDataUrl}
                  alt={openDelivery.attachmentName}
                  className="max-h-96 rounded-xl border border-slate-200 mx-auto"
                />
              )}
          </div>
        )}
      </Modal>

      {/* MODAL: NEW / EDIT REQUEST */}
      <Modal
        open={newReqOpen}
        onClose={() => {
          setNewReqOpen(false);
          setEditingRequest(null);
        }}
        title={
          editingRequest
            ? 'Editar Solicitação aos Recursos Humanos'
            : 'Nova Solicitação aos Recursos Humanos'
        }
        subtitle={
          editingRequest
            ? 'Actualize os detalhes do pedido enquanto aguarda atendimento do RH'
            : 'O seu pedido será recebido imediatamente pela equipa de RH'
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setNewReqOpen(false);
                setEditingRequest(null);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-new-request-form"
              disabled={reqSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {reqSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {editingRequest ? 'Guardar Alterações' : 'Submeter Solicitação'}
            </button>
          </>
        }
      >
        <form id="worker-new-request-form" onSubmit={handleCreateRequest} className="space-y-4">
          {reqError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {reqError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tipo de Solicitação
            </label>
            <select
              value={reqType}
              onChange={(e) => {
                const nextType = e.target.value as WorkerRequestType;
                setReqType(nextType);
                const meta = WORKER_REQUEST_TYPE_CATALOG.find((t) => t.id === nextType);
                if (meta && !editingRequest) setReqSubject(meta.label);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
            >
              {WORKER_REQUEST_TYPE_CATALOG.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assunto *</label>
              <input
                type="text"
                required
                value={reqSubject}
                onChange={(e) => setReqSubject(e.target.value)}
                placeholder={
                  reqType === 'pedido_transferencia'
                    ? 'Ex.: Transferência para Departamento Comercial / Filial Sul'
                    : 'Ex.: Declaração de Trabalho para Banco'
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {reqType === 'pedido_transferencia'
                  ? 'Data Pretendida / Prazo (opcional)'
                  : 'Período / Mês de Referência (opcional)'}
              </label>
              <input
                type="text"
                value={reqPeriod}
                onChange={(e) => setReqPeriod(e.target.value)}
                placeholder={
                  reqType === 'pedido_transferencia'
                    ? 'Ex.: A partir de 01/02/2027'
                    : 'Ex.: 01/08/2026 a 22/08/2026 ou Março 2026'
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {reqType === 'pedido_transferencia'
                ? 'Unidade / Departamento de Destino & Justificação'
                : 'Detalhes / Finalidade do Pedido'}
            </label>
            <textarea
              rows={4}
              value={reqDetails}
              onChange={(e) => setReqDetails(e.target.value)}
              placeholder={
                reqType === 'pedido_transferencia'
                  ? 'Indique o departamento, unidade ou local de trabalho pretendido e os motivos do pedido de transferência...'
                  : 'Indique a finalidade, entidade destinatária ou observações relevantes...'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>

      {/* MODAL: UPLOAD PERSONAL DOCUMENT */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Carregar Documento Pessoal"
        subtitle="Aceita PDF, PNG, JPG ou WebP (optimizado automaticamente até 380 KB)"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-upload-doc-form"
              disabled={docUploading || !docFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {docUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              Enviar aos Recursos Humanos
            </button>
          </>
        }
      >
        <form id="worker-upload-doc-form" onSubmit={handleUploadPersonalDoc} className="space-y-4">
          {docError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {docError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipo de Documento
              </label>
              <select
                value={docCategory}
                onChange={(e) => {
                  const cat = e.target.value as WorkerPersonalDocCategory;
                  setDocCategory(cat);
                  setDocTitle(WORKER_PERSONAL_DOC_CATEGORY_LABELS[cat]);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {(
                  Object.keys(WORKER_PERSONAL_DOC_CATEGORY_LABELS) as WorkerPersonalDocCategory[]
                ).map((cat) => (
                  <option key={cat} value={cat}>
                    {WORKER_PERSONAL_DOC_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título / Descrição *
              </label>
              <input
                type="text"
                required
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Ex.: Bilhete de Identidade (Frente e Verso)"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div>
            <input
              ref={docFileInputRef}
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handlePickPersonalFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => docFileInputRef.current?.click()}
              className="w-full p-6 border-2 border-dashed border-slate-300 hover:border-blue-900 rounded-xl text-center transition-colors bg-slate-50/70"
            >
              <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-800">
                {docFile ? docFile.fileName : 'Clique para seleccionar o ficheiro (PDF ou Imagem)'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {docFile
                  ? `${Math.max(1, Math.round(docFile.sizeBytes / 1024))} KB · Pronto a enviar`
                  : 'Imagens são optimizadas automaticamente; PDFs até 380 KB.'}
              </p>
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Observações (opcional)
            </label>
            <textarea
              rows={2}
              value={docNotes}
              onChange={(e) => setDocNotes(e.target.value)}
              placeholder="Ex.: Renovação do BI válido até 2031..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>

      {/* Worker Portal Lexina Chatbot (Strictly Controlled by Company Config) */}
      <WorkerLexinaChatbot
        profile={profile}
        portalConfig={effectivePortalConfig}
        workerContext={{
          companyName: profile.companyName,
          workerName: profile.fullName,
          workerMec: profile.mecNumber,
          department: profile.department,
          role: profile.role,
          admissionDate: profile.admissionDate,
          contractType: profile.contractType,
          pendingRequestsCount: requests.filter(
            (r) => r.status === 'pendente' || r.status === 'em_tratamento'
          ).length,
          unreadDeliveriesCount,
          upcomingActivities: activities
            .filter((a) => a.published && a.status === 'agendada')
            .slice(0, 6)
            .map((a) => ({
              title: a.title,
              dateIso: a.dateIso,
              location: a.location,
              mandatory: a.mandatory,
            })),
          recentMuralTitles: muralPosts
            .filter((p) => p.published)
            .slice(0, 5)
            .map((p) => p.title || p.body.slice(0, 80)),
          recentVitrinaTitles: notices.slice(0, 5).map((n) => n.title),
          gamification:
            effectivePortalConfig.gamificationEnabled !== false && effectiveGamificationProfile
              ? {
                  stars: effectiveGamificationProfile.stars,
                  totalScore: effectiveGamificationProfile.totalScore,
                  disciplineScore: effectiveGamificationProfile.disciplineScore,
                  interactionScore: effectiveGamificationProfile.interactionScore,
                  tier: effectiveGamificationProfile.tier,
                  badgesCount: effectiveGamificationProfile.badges.length,
                  statusNote: effectiveGamificationProfile.statusNote,
                }
              : null,
        }}
        onNavigateTab={handleChatbotNavigate}
      />

      <WorkerOnboardingGuide
        profileId={profile.id}
        workerName={profile.fullName}
        mecNumber={profile.mecNumber}
        companyName={profile.companyName}
        companyLogoUrl={profile.companyLogoUrl}
        mustChangePassword={Boolean(profile.mustChangePassword)}
        profileReviewedOrUpdated={Boolean(
          profile.phone || profile.email || profile.address || profile.pendingProfileUpdate
        )}
        forceOpenNonce={guideOpenNonce}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onOpenManual={() => setManualOpen(true)}
      />

      {manualOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-50"
          role="dialog"
          aria-modal="true"
          aria-label="Manual do Trabalhador"
        >
          <WorkerManualPage
            companyName={profile.companyName}
            companyLogoUrl={profile.companyLogoUrl}
            onClose={() => setManualOpen(false)}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              setManualOpen(false);
            }}
          />
        </div>
      )}
      <ConfirmActionModal
        open={Boolean(deletePersonalDocTarget)}
        onClose={() => {
          if (!deletingPersonalDoc) setDeletePersonalDocTarget(null);
        }}
        title="Confirmar Eliminação de Documento"
        message={
          <span>
            Tem a certeza que pretende eliminar o documento{' '}
            <strong>{deletePersonalDocTarget?.title || deletePersonalDocTarget?.fileName}</strong>?
          </span>
        }
        detail="Esta acção remove permanentemente o ficheiro enviado do seu processo no Portal."
        busy={deletingPersonalDoc}
        onConfirm={async () => {
          if (!deletePersonalDocTarget) return;
          setDeletingPersonalDoc(true);
          try {
            await deleteWorkerPersonalDoc(deletePersonalDocTarget);
            showToast('success', 'Documento eliminado.');
            setDeletePersonalDocTarget(null);
          } catch (err: unknown) {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Não foi possível eliminar o documento.'
            );
          } finally {
            setDeletingPersonalDoc(false);
          }
        }}
      />
      <ConfirmActionModal
        open={Boolean(deleteRequestTarget)}
        onClose={() => {
          if (!deletingRequest) setDeleteRequestTarget(null);
        }}
        title="Confirmar Eliminação de Solicitação"
        message={
          <span>
            Tem a certeza que pretende eliminar permanentemente a solicitação{' '}
            <strong>{deleteRequestTarget?.subject}</strong>?
          </span>
        }
        detail="Esta acção remove o pedido do seu histórico e da caixa de entrada dos Recursos Humanos."
        busy={deletingRequest}
        onConfirm={async () => {
          if (!deleteRequestTarget) return;
          setDeletingRequest(true);
          try {
            await deleteWorkerRequest(deleteRequestTarget);
            showToast('success', 'Solicitação eliminada.');
            setDeleteRequestTarget(null);
          } catch (err: unknown) {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Não foi possível eliminar a solicitação.'
            );
          } finally {
            setDeletingRequest(false);
          }
        }}
      />
      </div>
    </div>
  );
}
