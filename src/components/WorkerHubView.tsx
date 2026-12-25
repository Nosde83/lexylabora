import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Bot,
  Cake,
  CalendarDays,
  CalendarHeart,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  Inbox,
  KeyRound,
  LifeBuoy,
  Loader2,
  Megaphone,
  MessageSquareText,
  Newspaper,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { FloatingActionButton } from './FloatingActionButton';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { WorkerDeliverySheetPreview } from './WorkerDeliverySheetPreview';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import {
  WORKER_DELIVERY_CATEGORY_LABELS,
  WORKER_PERSONAL_DOC_CATEGORY_LABELS,
  WORKER_REQUEST_TYPE_CATALOG,
  WORKER_VITRINA_CATEGORY_LABELS,
  EMPLOYEE_ATTACHMENT_CATEGORY_LABELS,
  type EmployeeAttachmentCategory,
  type AttendanceRecord,
  type CompanySettings,
  type CongratsConfigRecord,
  type CongratsLogRecord,
  type DisciplinaryProcess,
  type Employee,
  type EphemerisActionRecord,
  type EphemerisDefinitionRecord,
  type FinalSettlementRecord,
  type HrDocumentRecord,
  type SalesTargetRecord,
  type SupportTicket,
  type WarningRecord,
  type WorkerActivityRecord,
  type WorkerActivityRsvpRecord,
  type WorkerDeliveryCategory,
  type WorkerDeliveryRecord,
  type WorkerFeedbackRecord,
  type WorkerLeaderboardEntry,
  type WorkerMuralComment,
  type WorkerMuralPost,
  type WorkerMuralReaction,
  type WorkerPersonalDocRecord,
  type WorkerPortalConfig,
  type WorkerPortalProfile,
  type WorkerRequestRecord,
  type WorkerSupportTicket,
  type WorkerTaskRecord,
  type WorkerVitrinaCategory,
  type WorkerVitrinaNotice,
} from '../types';
import {
  exportDocumentToPdf,
  generateFinalSettlementPdfBlob,
  generatePdfBlob,
  pdfBlobToSafeInlineDataUrl,
} from '../utils/documentExport';
import { calculateFinalSettlement, formatKwanza } from '../utils/finalSettlement';
import { I18N } from '../utils/i18n';
import { formatCurrencyAOA, formatDatePt } from '../utils/lgtData';
import { DEFAULT_THEME, type ThemeConfig } from '../utils/theme';
import {
  buildWorkerPortalUrl,
  prepareSafePortalPdfFile,
  prepareSafeUploadAttachment,
  triggerDataUrlDownload,
  type ValidatedUploadAttachment,
} from '../utils/workerCrypto';
import { computeWorkspaceGamification } from '../utils/workerGamification';
import {
  archiveWorkerPersonalDoc,
  archiveWorkerRequest,
  buildAutoRequestDocumentContent,
  buildDefaultWorkerPortalConfig,
  deleteVitrinaNotice,
  ensureCompanyVitrinaKey,
  forwardPersonalDocToEmployeeFile,
  mapPersonalDocCategoryToEmployeeAttachment,
  provisionWorkerCredential,
  publishVitrinaNotice,
  readCachedGamificationFingerprints,
  resolveWorkerProfileUpdate,
  respondToWorkerRequest,
  reviewWorkerPersonalDoc,
  saveWorkerPortalConfig,
  sendDocumentToWorkerPortal,
  softDeleteWorkerRequestByHr,
  syncCompanyBrandingToWorkerPortal,
  syncWorkerGamificationBatch,
  updateVitrinaNotice,
  updateWorkerRequest,
  uploadChunkedVitrinaPdf,
  writeCachedGamificationFingerprints,
} from '../utils/workerPortalService';
import { Modal } from './Modal';
import { PdfDocumentPreview } from './PdfDocumentPreview';
import { FormattedRichText, RichTextEditor } from './RichTextEditor';
import { WorkerActivitiesHrTab } from './WorkerActivitiesSection';
import { isStandalonePwa } from '../utils/pwaIsolation';
import { WorkerCredentialModal } from './WorkerCredentialModal';
import { WorkerFeedbackHrTab } from './WorkerFeedbackSection';
import { WorkerSupportHrTab } from './WorkerSupportSection';
import { WorkerGamificationHrTab } from './WorkerGamificationSection';
import { WorkerMuralHrTab } from './WorkerMuralSection';
import { evaluateEphemerides } from '../utils/ephemeridesEngine';
import { evaluateCongratulations, resolveCongratsConfig } from '../utils/congratsEngine';
import { WorkerCongratulationsSection } from './WorkerCongratulationsSection';
import { WorkerEphemeridesSection } from './WorkerEphemeridesSection';
import { WorkerPortalConfigSection } from './WorkerPortalConfigSection';

interface WorkerHubViewProps {
  workspaceOwnerId: string;
  company: CompanySettings | null;
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  hrDocuments: HrDocumentRecord[];
  finalSettlements: FinalSettlementRecord[];
  workerPortals: WorkerPortalProfile[];
  workerTasks?: WorkerTaskRecord[];
  attendanceRecords?: AttendanceRecord[];
  salesTargets?: SalesTargetRecord[];
  ephemerisDefinitions?: EphemerisDefinitionRecord[];
  ephemerisActions?: EphemerisActionRecord[];
  congratsConfig?: CongratsConfigRecord | null;
  congratsLogs?: CongratsLogRecord[];
  currentUserName: string;
  currentUserEmail: string;
  canPermanentlyDelete?: boolean;
  planName?: string;
  clientSupportTickets?: SupportTicket[];
  onOpenSupplierTicket?: (ticketId: string) => void;
  platformDomain?: string;
  companyTheme?: ThemeConfig;
  onChangeCompanyTheme?: (next: ThemeConfig) => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
  initialTab?: HubTab | null;
  onConsumeInitialTab?: () => void;
}

export type HubTab =
  | 'requests'
  | 'deliveries'
  | 'gamificacao'
  | 'mural'
  | 'vitrina'
  | 'activities'
  | 'ephemerides'
  | 'congratulations'
  | 'feedback'
  | 'support'
  | 'personalDocs'
  | 'profiles'
  | 'portalConfig';
type SendSourceTab = 'warning' | 'disciplinary' | 'hr_document' | 'settlement' | 'manual' | 'other';

const REQUEST_STATUS_META: Record<
  WorkerRequestRecord['status'],
  { label: string; colorClass: string }
> = {
  pendente: { label: 'Pendente', colorClass: 'text-amber-700' },
  em_tratamento: { label: 'Em Tratamento', colorClass: 'text-blue-800' },
  concluido: { label: 'Concluído', colorClass: 'text-emerald-700' },
  recusado: { label: 'Recusado', colorClass: 'text-rose-700' },
  cancelado: { label: 'Cancelado', colorClass: 'text-slate-500' },
};

const DELIVERY_STATUS_META: Record<
  WorkerDeliveryRecord['status'],
  { label: string; colorClass: string }
> = {
  enviado: { label: 'Enviado', colorClass: 'text-slate-600' },
  lido: { label: 'Lido', colorClass: 'text-blue-800' },
  confirmado: { label: 'Confirmado', colorClass: 'text-emerald-700' },
};

const PD_PHASE_DOCS: Array<{
  key: keyof Pick<
    DisciplinaryProcess,
    'docAbertura' | 'docConvocatoria' | 'docEntrevista' | 'docActa' | 'docRelatorio' | 'docDecisao'
  >;
  label: string;
}> = [
  { key: 'docAbertura', label: 'Despacho de Abertura / Nota de Culpa' },
  { key: 'docConvocatoria', label: 'Convocatória para Entrevista' },
  { key: 'docEntrevista', label: 'Guião / Registo de Entrevista' },
  { key: 'docActa', label: 'Acta de Entrevista Disciplinar' },
  { key: 'docRelatorio', label: 'Relatório Final de Instrução' },
  { key: 'docDecisao', label: 'Decisão Final / Medida Disciplinar' },
];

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

export const WorkerHubView = React.memo(function WorkerHubView({
  workspaceOwnerId,
  company,
  employees,
  warnings,
  processes,
  hrDocuments,
  finalSettlements,
  workerPortals,
  workerTasks = [],
  attendanceRecords = [],
  salesTargets = [],
  ephemerisDefinitions = [],
  ephemerisActions = [],
  congratsConfig = null,
  congratsLogs = [],
  currentUserName,
  currentUserEmail,
  canPermanentlyDelete = false,
  planName = '',
  clientSupportTickets = [],
  onOpenSupplierTicket,
  platformDomain,
  companyTheme = DEFAULT_THEME,
  onChangeCompanyTheme,
  onNotifyToast,
  initialTab,
  onConsumeInitialTab,
}: WorkerHubViewProps) {
  const [activeTab, setActiveTab] = useState<HubTab>(() => initialTab || 'requests');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      onConsumeInitialTab?.();
    }
  }, [initialTab, onConsumeInitialTab]);

  // Live HR portal event collections (loaded only while this menu is mounted!)
  const [requests, setRequests] = useState<WorkerRequestRecord[]>([]);
  const [deliveries, setDeliveries] = useState<WorkerDeliveryRecord[]>([]);
  const [personalDocs, setPersonalDocs] = useState<WorkerPersonalDocRecord[]>([]);
  const [notices, setNotices] = useState<WorkerVitrinaNotice[]>([]);
  const [activities, setActivities] = useState<WorkerActivityRecord[]>([]);
  const [activityRsvps, setActivityRsvps] = useState<WorkerActivityRsvpRecord[]>([]);
  const [feedbacks, setFeedbacks] = useState<WorkerFeedbackRecord[]>([]);
  const [workerSupportTickets, setWorkerSupportTickets] = useState<WorkerSupportTicket[]>([]);
  const [muralPosts, setMuralPosts] = useState<WorkerMuralPost[]>([]);
  const [muralReactions, setMuralReactions] = useState<WorkerMuralReaction[]>([]);
  const [muralComments, setMuralComments] = useState<WorkerMuralComment[]>([]);
  const [portalConfig, setPortalConfig] = useState<WorkerPortalConfig | null>(null);
  const [leaderboardDocs, setLeaderboardDocs] = useState<WorkerLeaderboardEntry[]>([]);
  const [gamificationSyncing, setGamificationSyncing] = useState(false);
  const [gamificationLastSyncIso, setGamificationLastSyncIso] = useState('');
  const syncedGamificationFingerprintsRef = useRef<Map<string, string>>(new Map());
  const [vitrinaKey, setVitrinaKey] = useState<string>(company?.workerVitrinaKey || '');
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [vitrinaGamifReady, setVitrinaGamifReady] = useState(false);
  const [pageError, setPageError] = useState('');

  // Filters & Sorting
  const [reqSearch, setReqSearch] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState<
    'activas' | 'todos' | 'arquivadas' | 'apagadas' | WorkerRequestRecord['status']
  >('activas');
  const [reqTypeFilter, setReqTypeFilter] = useState<string>('todos');
  const [reqDateFrom, setReqDateFrom] = useState('');
  const [reqDateTo, setReqDateTo] = useState('');
  const [reqSort, setReqSort] = useState<
    SortState<'worker' | 'subject' | 'period' | 'date' | 'status'>
  >({ key: 'date', dir: 'desc' });
  const [showAllRequests, setShowAllRequests] = useState(false);

  const [delSearch, setDelSearch] = useState('');
  const [delCatFilter, setDelCatFilter] = useState<'todos' | WorkerDeliveryCategory>('todos');
  const [delStatusFilter, setDelStatusFilter] = useState<'todos' | WorkerDeliveryRecord['status']>('todos');
  const [delDateFrom, setDelDateFrom] = useState('');
  const [delDateTo, setDelDateTo] = useState('');
  const [delSort, setDelSort] = useState<
    SortState<'worker' | 'doc' | 'category' | 'date' | 'status'>
  >({ key: 'date', dir: 'desc' });

  const [pdocFilter, setPdocFilter] = useState<'activos' | 'arquivados' | 'todos' | WorkerPersonalDocRecord['status']>('activos');
  const [pdocSearch, setPdocSearch] = useState('');
  const [pdocCatFilter, setPdocCatFilter] = useState<string>('todos');
  const [pdocDateFrom, setPdocDateFrom] = useState('');
  const [pdocDateTo, setPdocDateTo] = useState('');
  const [pdocSort, setPdocSort] = useState<
    SortState<'worker' | 'doc' | 'file' | 'date' | 'status'>
  >({ key: 'date', dir: 'desc' });
  const [showAllPdocs, setShowAllPdocs] = useState(false);
  const [pdocBusyId, setPdocBusyId] = useState<string | null>(null);

  const [profileSearch, setProfileSearch] = useState('');
  const [profileDeptFilter, setProfileDeptFilter] = useState<string>('todos');
  const [profileStatusFilter, setProfileStatusFilter] = useState<'todos' | 'activo' | 'suspenso'>('todos');
  const [profileDateFrom, setProfileDateFrom] = useState('');
  const [profileDateTo, setProfileDateTo] = useState('');
  const [profileSort, setProfileSort] = useState<
    SortState<'mec' | 'name' | 'dept' | 'lastLogin' | 'status'>
  >({ key: 'name', dir: 'asc' });

  const [noticeSearch, setNoticeSearch] = useState('');
  const [noticeCatFilter, setNoticeCatFilter] = useState<'todos' | WorkerVitrinaCategory>('todos');
  const [noticeStatusFilter, setNoticeStatusFilter] = useState<'todos' | 'published' | 'draft'>('todos');
  const [noticeDateFrom, setNoticeDateFrom] = useState('');
  const [noticeDateTo, setNoticeDateTo] = useState('');
  const [noticeSort, setNoticeSort] = useState<'recent' | 'oldest' | 'title'>('recent');

  // Respond to Request Modal
  const [activeRequest, setActiveRequest] = useState<WorkerRequestRecord | null>(null);
  const [respStatus, setRespStatus] = useState<'em_tratamento' | 'concluido' | 'recusado'>('concluido');
  const [respNote, setRespNote] = useState('');
  const [respDocTitle, setRespDocTitle] = useState('');
  const [respDocCategory, setRespDocCategory] = useState<WorkerDeliveryCategory>('declaracao');
  const [respDocContent, setRespDocContent] = useState('');
  const [respRequiresAck, setRespRequiresAck] = useState(false);
  const [respAttachment, setRespAttachment] = useState<ValidatedUploadAttachment | null>(null);
  const [respSaving, setRespSaving] = useState(false);
  const [respError, setRespError] = useState('');
  const respFileRef = useRef<HTMLInputElement | null>(null);

  // Edit / Archive / Delete Request States
  const [editingRequest, setEditingRequest] = useState<WorkerRequestRecord | null>(null);
  const [editReqType, setEditReqType] = useState<WorkerRequestRecord['requestType']>('declaracao_trabalho');
  const [editReqSubject, setEditReqSubject] = useState('');
  const [editReqPeriod, setEditReqPeriod] = useState('');
  const [editReqDetails, setEditReqDetails] = useState('');
  const [editReqHrNote, setEditReqHrNote] = useState('');
  const [editReqSaving, setEditReqSaving] = useState(false);
  const [editReqError, setEditReqError] = useState('');
  const [deleteRequestTarget, setDeleteRequestTarget] = useState<WorkerRequestRecord | null>(null);
  const [deletingRequest, setDeletingRequest] = useState(false);
  const [reqBusyId, setReqBusyId] = useState<string | null>(null);
  const [bulkArchivingReqs, setBulkArchivingReqs] = useState(false);

  // Send Document Modal
  const [sendOpen, setSendOpen] = useState(false);
  const [sendEmployeeId, setSendEmployeeId] = useState('');
  const [sendSource, setSendSource] = useState<SendSourceTab>('manual');
  const [sendCustomOrigin, setSendCustomOrigin] = useState('');
  const [sendSelectedWarningId, setSendSelectedWarningId] = useState('');
  const [sendSelectedProcessId, setSendSelectedProcessId] = useState('');
  const [sendSelectedPdPhase, setSendSelectedPdPhase] = useState<typeof PD_PHASE_DOCS[number]['key']>('docConvocatoria');
  const [sendSelectedHrDocId, setSendSelectedHrDocId] = useState('');
  const [sendSelectedSettlementId, setSendSelectedSettlementId] = useState('');
  const [sendCategory, setSendCategory] = useState<WorkerDeliveryCategory>('recibo');
  const [sendTitle, setSendTitle] = useState('');
  const [sendCode, setSendCode] = useState('');
  const [sendSummary, setSendSummary] = useState('');
  const [sendContent, setSendContent] = useState('');
  const [sendRequiresAck, setSendRequiresAck] = useState(false);
  const [sendAttachment, setSendAttachment] = useState<ValidatedUploadAttachment | null>(null);
  const [sendSaving, setSendSaving] = useState(false);
  const [sendError, setSendError] = useState('');
  const sendFileRef = useRef<HTMLInputElement | null>(null);

  // Preview Delivery Modal
  const [previewDelivery, setPreviewDelivery] = useState<WorkerDeliveryRecord | null>(null);

  // Vitrina Notice Modal
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [deleteNoticeTarget, setDeleteNoticeTarget] = useState<WorkerVitrinaNotice | null>(null);
  const [deletingNotice, setDeletingNotice] = useState(false);
  const [editingNotice, setEditingNotice] = useState<WorkerVitrinaNotice | null>(null);
  const [noticeCategory, setNoticeCategory] = useState<WorkerVitrinaCategory>('comunicado');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticePinned, setNoticePinned] = useState(false);
  const [noticePublished, setNoticePublished] = useState(true);
  const [noticeExpires, setNoticeExpires] = useState('');
  const [noticeSourceHrId, setNoticeSourceHrId] = useState('');
  const [noticeAttachment, setNoticeAttachment] = useState<{
    url: string;
    fileName: string;
    sizeBytes?: number;
    pendingPdfFile?: File;
  } | null>(null);
  const [noticeUploadLabel, setNoticeUploadLabel] = useState('');
  const noticePdfInputRef = useRef<HTMLInputElement | null>(null);
  const [noticeSaving, setNoticeSaving] = useState(false);
  const [noticeError, setNoticeError] = useState('');

  // Personal Doc Review Modal
  const [reviewDoc, setReviewDoc] = useState<WorkerPersonalDocRecord | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);
  const [forwardingDocId, setForwardingDocId] = useState<string | null>(null);
  const [forwardCategory, setForwardCategory] = useState<EmployeeAttachmentCategory>('outro');

  // Credential Modal
  const [credEmployee, setCredEmployee] = useState<Employee | null>(null);
  const [profileBusyId, setProfileBusyId] = useState<string | null>(null);

  const officialPortalUrl = buildWorkerPortalUrl(platformDomain);

  const employeeById = useMemo(() => {
    const map = new Map<string, Employee>();
    employees.forEach((e) => map.set(e.id, e));
    return map;
  }, [employees]);

  const portalByEmployeeId = useMemo(() => {
    const map = new Map<string, WorkerPortalProfile>();
    workerPortals.forEach((p) => map.set(p.employeeId, p));
    return map;
  }, [workerPortals]);

  // Resolve company vitrinaKey (from settings or existing portals)
  useEffect(() => {
    const known = company?.workerVitrinaKey || workerPortals[0]?.vitrinaKey || '';
    if (known) {
      setVitrinaKey(known);
      return;
    }
    let active = true;
    ensureCompanyVitrinaKey(workspaceOwnerId, company)
      .then((key) => {
        if (active && key) setVitrinaKey(key);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [workspaceOwnerId, company, workerPortals]);

  // Subscribe to HR Portal Events (requests, deliveries, personalDocs, activityRsvps, feedbacks)
  useEffect(() => {
    if (!workspaceOwnerId) return;
    setLoadingEvents(true);
    const settledKeys = new Set<string>();
    const markSettled = (key: string) => {
      settledKeys.add(key);
      if (settledKeys.size >= 5) setLoadingEvents(false);
    };

    const unsubReqs = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', workspaceOwnerId, 'requests'),
        orderBy('createdAtIso', 'desc'),
        limit(120)
      ),
      (snap) => {
        setRequests(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerRequestRecord, 'id'>) }))
        );
        markSettled('requests');
      },
      (err) => {
        setPageError(err.message);
        markSettled('requests');
      }
    );

    const unsubDels = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', workspaceOwnerId, 'deliveries'),
        orderBy('sentAtIso', 'desc'),
        limit(120)
      ),
      (snap) => {
        setDeliveries(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerDeliveryRecord, 'id'>) }))
        );
        markSettled('deliveries');
      },
      () => markSettled('deliveries')
    );

    const unsubDocs = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', workspaceOwnerId, 'personalDocs'),
        orderBy('uploadedAtIso', 'desc'),
        limit(120)
      ),
      (snap) => {
        setPersonalDocs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerPersonalDocRecord, 'id'>),
          }))
        );
        markSettled('personalDocs');
      },
      () => markSettled('personalDocs')
    );

    const unsubRsvps = onSnapshot(
      query(collection(db, 'hrPortalEvents', workspaceOwnerId, 'activityRsvps'), limit(250)),
      (snap) => {
        setActivityRsvps(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerActivityRsvpRecord, 'id'>),
          }))
        );
        markSettled('rsvps');
      },
      () => markSettled('rsvps')
    );

    const unsubFeedbacks = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', workspaceOwnerId, 'feedbacks'),
        orderBy('createdAtIso', 'desc'),
        limit(120)
      ),
      (snap) => {
        setFeedbacks(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerFeedbackRecord, 'id'>),
          }))
        );
        markSettled('feedbacks');
      },
      () => markSettled('feedbacks')
    );

    const unsubSupport = onSnapshot(
      query(
        collection(db, 'hrPortalEvents', workspaceOwnerId, 'supportTickets'),
        orderBy('lastMessageAtIso', 'desc'),
        limit(80)
      ),
      (snap) => {
        setWorkerSupportTickets(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerSupportTicket, 'id'>),
          }))
        );
      },
      (err) => {
        setPageError(err.message);
      }
    );

    return () => {
      unsubReqs();
      unsubDels();
      unsubDocs();
      unsubRsvps();
      unsubFeedbacks();
      unsubSupport();
    };
  }, [workspaceOwnerId]);

  // Subscribe to Vitrina Notices, Activities, Mural & Shared Portal Config
  useEffect(() => {
    if (!vitrinaKey) {
      setNotices([]);
      setActivities([]);
      setMuralPosts([]);
      setMuralReactions([]);
      setMuralComments([]);
      setPortalConfig(null);
      setLeaderboardDocs([]);
      setVitrinaGamifReady(false);
      return;
    }
    setVitrinaGamifReady(false);
    syncedGamificationFingerprintsRef.current = readCachedGamificationFingerprints(
      workspaceOwnerId,
      vitrinaKey
    );
    const vitrinaSettledKeys = new Set<string>();
    const markVitrinaSettled = (key: string) => {
      vitrinaSettledKeys.add(key);
      if (vitrinaSettledKeys.size >= 3) setVitrinaGamifReady(true);
    };
    const unsubNotices = onSnapshot(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'notices'),
        orderBy('publishedAtIso', 'desc'),
        limit(100)
      ),
      (snap) => {
        setNotices(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerVitrinaNotice, 'id'>) }))
        );
      },
      () => {}
    );
    const unsubActivities = onSnapshot(
      query(collection(db, 'vitrinaPortals', vitrinaKey, 'activities'), limit(150)),
      (snap) => {
        setActivities(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerActivityRecord, 'id'>) }))
        );
      },
      () => {}
    );
    const unsubMuralPosts = onSnapshot(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'muralPosts'),
        orderBy('publishedAtIso', 'desc'),
        limit(100)
      ),
      (snap) => {
        setMuralPosts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerMuralPost, 'id'>) }))
        );
      },
      () => {}
    );
    const unsubMuralReactions = onSnapshot(
      query(collection(db, 'vitrinaPortals', vitrinaKey, 'muralReactions'), limit(400)),
      (snap) => {
        setMuralReactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerMuralReaction, 'id'>) }))
        );
        markVitrinaSettled('muralReactions');
      },
      () => markVitrinaSettled('muralReactions')
    );
    const unsubMuralComments = onSnapshot(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'muralComments'),
        orderBy('createdAtIso', 'desc'),
        limit(200)
      ),
      (snap) => {
        setMuralComments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerMuralComment, 'id'>) }))
        );
        markVitrinaSettled('muralComments');
      },
      () => markVitrinaSettled('muralComments')
    );
    const unsubPortalConfig = onSnapshot(
      doc(db, 'vitrinaPortals', vitrinaKey, 'settings', 'portalConfig'),
      (snap) => {
        if (snap.exists()) {
          setPortalConfig({
            ...buildDefaultWorkerPortalConfig(workspaceOwnerId, vitrinaKey),
            ...(snap.data() as Partial<WorkerPortalConfig>),
            id: 'portalConfig',
          });
        } else {
          setPortalConfig({
            ...buildDefaultWorkerPortalConfig(workspaceOwnerId, vitrinaKey),
            themeMode: companyTheme.mode,
            themeAccent: companyTheme.accent,
            themeSeasonalAuto: Boolean(companyTheme.seasonalAuto),
            lexinaAvatarUrl: company?.lexinaAvatarDataUrl || '',
          });
        }
      },
      () => {}
    );
    const unsubLeaderboard = onSnapshot(
      query(collection(db, 'vitrinaPortals', vitrinaKey, 'leaderboard'), limit(150)),
      (snap) => {
        setLeaderboardDocs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerLeaderboardEntry, 'id'>),
          }))
        );
        markVitrinaSettled('leaderboard');
      },
      () => markVitrinaSettled('leaderboard')
    );
    return () => {
      unsubNotices();
      unsubActivities();
      unsubMuralPosts();
      unsubMuralReactions();
      unsubMuralComments();
      unsubPortalConfig();
      unsubLeaderboard();
    };
  }, [vitrinaKey, workspaceOwnerId]);

  // Keep Worker Portal shared branding (logo, signature, stamp, Definições contacts) synced automatically
  const syncedBrandingSigRef = useRef<string>('');
  useEffect(() => {
    if (!workspaceOwnerId || !vitrinaKey || !company || !portalConfig) return;
    const desiredSig = [
      company.companyName || '',
      company.nif || '',
      company.address || '',
      company.city || '',
      company.phone || '',
      company.email || '',
      company.website || '',
      company.legalRepresentative || '',
      company.legalRepresentativeRole || '',
      company.logoDataUrl || '',
      company.signatureDataUrl || '',
      company.stampDataUrl || '',
      company.stampText || '',
    ].join('|');
    const remoteSig = [
      portalConfig.companyName || '',
      portalConfig.companyNif || '',
      portalConfig.companyAddress || '',
      portalConfig.companyCity || '',
      portalConfig.companyPhone || '',
      portalConfig.companyEmail || '',
      portalConfig.companyWebsite || '',
      portalConfig.companyLegalRepresentative || '',
      portalConfig.companyLegalRepresentativeRole || '',
      portalConfig.companyLogoUrl || '',
      portalConfig.companySignatureUrl || '',
      portalConfig.companyStampUrl || '',
      portalConfig.companyStampText || '',
    ].join('|');
    if (desiredSig === remoteSig || syncedBrandingSigRef.current === `${vitrinaKey}:${desiredSig}`) {
      return;
    }
    syncedBrandingSigRef.current = `${vitrinaKey}:${desiredSig}`;
    void syncCompanyBrandingToWorkerPortal({
      ownerId: workspaceOwnerId,
      vitrinaKey,
      company,
    });
  }, [workspaceOwnerId, vitrinaKey, company, portalConfig]);

  // Interlinked Gamification Computation (Real Disciplinary, Portal Engagement & Task Performance Data)
  const gamificationItems = useMemo(
    () =>
      computeWorkspaceGamification({
        ownerId: workspaceOwnerId,
        vitrinaKey,
        employees,
        workerPortals,
        warnings,
        processes,
        muralReactions,
        muralComments,
        activityRsvps,
        feedbacks,
        personalDocs,
        deliveries,
        tasks: workerTasks,
        attendanceRecords,
        salesTargets,
      }),
    [
      workspaceOwnerId,
      vitrinaKey,
      employees,
      workerPortals,
      warnings,
      processes,
      muralReactions,
      muralComments,
      activityRsvps,
      feedbacks,
      personalDocs,
      deliveries,
      workerTasks,
      attendanceRecords,
      salesTargets,
    ]
  );

  const runGamificationSync = async (forceAll = false) => {
    if (!workspaceOwnerId) return;
    setGamificationSyncing(true);
    try {
      const key = vitrinaKey || (await ensureCompanyVitrinaKey(workspaceOwnerId, company));
      if (!vitrinaKey && key) setVitrinaKey(key);
      if (!key) return;

      const itemsWithKey =
        key === vitrinaKey
          ? gamificationItems
          : computeWorkspaceGamification({
              ownerId: workspaceOwnerId,
              vitrinaKey: key,
              employees,
              workerPortals,
              warnings,
              processes,
              muralReactions,
              muralComments,
              activityRsvps,
              feedbacks,
              personalDocs,
              deliveries,
              tasks: workerTasks,
              attendanceRecords,
              salesTargets,
            });

      const res = await syncWorkerGamificationBatch({
        ownerId: workspaceOwnerId,
        vitrinaKey: key,
        items: itemsWithKey,
        existingLeaderboardEmployeeIds: leaderboardDocs.map((d) => d.employeeId),
        previousFingerprints: forceAll ? undefined : syncedGamificationFingerprintsRef.current,
      });

      const nextMap = new Map(syncedGamificationFingerprintsRef.current);
      itemsWithKey.forEach((item) => {
        if (item.portal?.portalKey && item.portal.active) {
          nextMap.set(item.profile.employeeId, item.profile.fingerprint);
        }
      });
      syncedGamificationFingerprintsRef.current = nextMap;
      writeCachedGamificationFingerprints(workspaceOwnerId, key, nextMap);

      const nowIso = new Date().toISOString();
      setGamificationLastSyncIso(nowIso);
      if (forceAll) {
        onNotifyToast?.({
          title: 'Classificações Sincronizadas',
          body: `${res.syncedProfiles} perfil(is) e ${res.syncedLeaderboard} entrada(s) no ranking actualizados no Portal do Trabalhador.`,
          tone: 'success',
        });
      }
    } catch (err) {
      if (forceAll) {
        setPageError(
          err instanceof Error ? err.message : 'Erro ao sincronizar classificações.'
        );
      }
    } finally {
      setGamificationSyncing(false);
    }
  };

  // Debounced change-only auto-sync ONLY after ALL event & vitrina listeners have settled
  useEffect(() => {
    if (
      !workspaceOwnerId ||
      !vitrinaKey ||
      loadingEvents ||
      !vitrinaGamifReady ||
      gamificationItems.length === 0
    ) {
      return;
    }

    const activePortalEmpIds = new Set<string>();
    const hasPendingDiff = gamificationItems.some((item) => {
      if (item.portal?.portalKey && item.portal.active) {
        activePortalEmpIds.add(item.profile.employeeId);
        return (
          syncedGamificationFingerprintsRef.current.get(item.profile.employeeId) !==
          item.profile.fingerprint
        );
      }
      return false;
    });

    const hasStaleLeaderboard = leaderboardDocs.some(
      (docEntry) => !activePortalEmpIds.has(docEntry.employeeId)
    );

    if (!hasPendingDiff && !hasStaleLeaderboard) return;

    const timer = window.setTimeout(() => {
      void runGamificationSync(false);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    workspaceOwnerId,
    vitrinaKey,
    loadingEvents,
    vitrinaGamifReady,
    gamificationItems,
    leaderboardDocs,
  ]);

  const handleToggleGamificationConfig = async (patch: {
    gamificationEnabled?: boolean;
    gamificationShowLeaderboard?: boolean;
  }) => {
    try {
      const key = vitrinaKey || (await ensureCompanyVitrinaKey(workspaceOwnerId, company));
      if (!vitrinaKey && key) setVitrinaKey(key);
      const base =
        portalConfig || {
          ...buildDefaultWorkerPortalConfig(workspaceOwnerId, key),
          themeMode: companyTheme.mode,
          themeAccent: companyTheme.accent,
          themeSeasonalAuto: Boolean(companyTheme.seasonalAuto),
          lexinaAvatarUrl: company?.lexinaAvatarDataUrl || '',
        };
      await saveWorkerPortalConfig({
        ...base,
        ownerId: workspaceOwnerId,
        vitrinaKey: key,
        gamificationEnabled:
          patch.gamificationEnabled !== undefined
            ? patch.gamificationEnabled
            : base.gamificationEnabled !== false,
        gamificationShowLeaderboard:
          patch.gamificationShowLeaderboard !== undefined
            ? patch.gamificationShowLeaderboard
            : base.gamificationShowLeaderboard !== false,
      });
      onNotifyToast?.({
        title: 'Configuração de Gamificação',
        body: 'Visibilidade actualizada no Portal do Trabalhador.',
        tone: 'success',
      });
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : 'Não foi possível guardar a configuração.'
      );
    }
  };

  // Metrics
  const pendingRequestsCount = useMemo(
    () =>
      requests.filter(
        (r) => !r.deletedAtIso && (r.status === 'pendente' || r.status === 'em_tratamento')
      ).length,
    [requests]
  );
  const pendingPersonalDocsCount = useMemo(
    () => personalDocs.filter((d) => d.status === 'pendente').length,
    [personalDocs]
  );
  const pendingProfileUpdates = useMemo(
    () => workerPortals.filter((p) => Boolean(p.pendingProfileUpdate)),
    [workerPortals]
  );
  const confirmedDeliveriesCount = useMemo(
    () => deliveries.filter((d) => d.status === 'confirmado' || d.status === 'lido').length,
    [deliveries]
  );
  const upcomingActivitiesCount = useMemo(
    () => activities.filter((a) => a.status === 'agendada').length,
    [activities]
  );
  const openFeedbackCount = useMemo(
    () =>
      feedbacks.filter(
        (f) => !f.deletedAtIso && (f.status === 'recebida' || f.status === 'em_analise')
      ).length,
    [feedbacks]
  );
  const openWorkerSupportCount = useMemo(
    () =>
      workerSupportTickets.filter(
        (t) => !t.deletedAtIso && t.status !== 'resolvido' && t.status !== 'fechado'
      ).length,
    [workerSupportTickets]
  );
  const activeEphemeridesProposalCount = useMemo(
    () =>
      evaluateEphemerides({
        companyName: company?.companyName || 'Nossa Empresa',
        companyFoundingDate: company?.foundingDate || '',
        definitions: ephemerisDefinitions,
        actions: ephemerisActions,
        employees,
        muralPosts,
        activities,
      }).filter((e) => e.hasAnyActiveProposal).length,
    [
      company?.companyName,
      company?.foundingDate,
      ephemerisDefinitions,
      ephemerisActions,
      employees,
      muralPosts,
      activities,
    ]
  );
  const pendingTodayCongratsCount = useMemo(() => {
    const resolved = resolveCongratsConfig(workspaceOwnerId, congratsConfig);
    return evaluateCongratulations({
      company,
      employees,
      config: resolved,
      logs: congratsLogs,
    }).pendingTodayCount;
  }, [workspaceOwnerId, company, employees, congratsConfig, congratsLogs]);
  const uniqueDepartments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      const d = (e.department || '').trim();
      if (d) set.add(d);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  // Filtered & sorted lists
  const archivedRequestsCount = useMemo(
    () => requests.filter((r) => !r.deletedAtIso && Boolean(r.archived)).length,
    [requests]
  );
  const deletedRequestsCount = useMemo(
    () => requests.filter((r) => Boolean(r.deletedAtIso)).length,
    [requests]
  );
  const archivableRequests = useMemo(
    () =>
      requests.filter(
        (r) =>
          !r.deletedAtIso &&
          !r.archived &&
          (r.status === 'concluido' || r.status === 'recusado' || r.status === 'cancelado')
      ),
    [requests]
  );

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    const list = requests.filter((r) => {
      const isDeleted = Boolean(r.deletedAtIso);
      if (reqStatusFilter === 'apagadas') {
        if (!isDeleted) return false;
      } else if (reqStatusFilter === 'activas') {
        if (isDeleted || r.archived) return false;
      } else if (reqStatusFilter === 'arquivadas') {
        if (isDeleted || !r.archived) return false;
      } else if (reqStatusFilter !== 'todos') {
        if (isDeleted || r.archived || r.status !== reqStatusFilter) return false;
      }
      if (reqTypeFilter !== 'todos' && r.requestType !== reqTypeFilter) return false;
      if (!matchesDateRange(r.createdAtIso, reqDateFrom, reqDateTo)) return false;
      if (!q) return true;
      return (
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeMec.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.details.toLowerCase().includes(q) ||
        (r.deletionReason || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, reqSort, (r, key) => {
      switch (key) {
        case 'worker':
          return r.employeeName;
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
  }, [requests, reqSearch, reqStatusFilter, reqTypeFilter, reqDateFrom, reqDateTo, reqSort]);

  const filteredDeliveries = useMemo(() => {
    const q = delSearch.trim().toLowerCase();
    const list = deliveries.filter((d) => {
      if (delCatFilter !== 'todos' && d.category !== delCatFilter) return false;
      if (delStatusFilter !== 'todos' && d.status !== delStatusFilter) return false;
      if (!matchesDateRange(d.sentAtIso, delDateFrom, delDateTo)) return false;
      if (!q) return true;
      return (
        d.employeeName.toLowerCase().includes(q) ||
        d.employeeMec.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.documentCode.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, delSort, (d, key) => {
      switch (key) {
        case 'worker':
          return d.employeeName;
        case 'doc':
          return d.title;
        case 'category':
          return WORKER_DELIVERY_CATEGORY_LABELS[d.category] || d.category;
        case 'date':
          return d.sentAtIso || '';
        case 'status':
          return d.status;
      }
    });
  }, [deliveries, delSearch, delCatFilter, delStatusFilter, delDateFrom, delDateTo, delSort]);

  const displayedRequests = useMemo(() => {
    if (showAllRequests || reqSearch.trim()) return filteredRequests;
    return filteredRequests.slice(0, 10);
  }, [filteredRequests, showAllRequests, reqSearch]);

  const archivedPdocsCount = useMemo(
    () => personalDocs.filter((d) => Boolean(d.archived)).length,
    [personalDocs]
  );

  const filteredPersonalDocs = useMemo(() => {
    const q = pdocSearch.trim().toLowerCase();
    const list = personalDocs.filter((d) => {
      const isArchived = Boolean(d.archived);
      if (pdocFilter === 'arquivados') {
        if (!isArchived) return false;
      } else if (pdocFilter === 'activos') {
        if (isArchived) return false;
      } else if (pdocFilter !== 'todos') {
        if (isArchived || d.status !== pdocFilter) return false;
      }
      if (pdocCatFilter !== 'todos' && d.category !== pdocCatFilter) return false;
      if (!matchesDateRange(d.uploadedAtIso, pdocDateFrom, pdocDateTo)) return false;
      if (!q) return true;
      return (
        d.employeeName.toLowerCase().includes(q) ||
        d.employeeMec.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, pdocSort, (d, key) => {
      switch (key) {
        case 'worker':
          return d.employeeName;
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
  }, [personalDocs, pdocFilter, pdocSearch, pdocCatFilter, pdocDateFrom, pdocDateTo, pdocSort]);

  const displayedPersonalDocs = useMemo(() => {
    if (showAllPdocs || pdocSearch.trim()) return filteredPersonalDocs;
    return filteredPersonalDocs.slice(0, 10);
  }, [filteredPersonalDocs, showAllPdocs, pdocSearch]);

  const filteredPortals = useMemo(() => {
    const q = profileSearch.trim().toLowerCase();
    const list = workerPortals.filter((p) => {
      if (profileDeptFilter !== 'todos' && (p.department || '') !== profileDeptFilter) return false;
      if (profileStatusFilter === 'activo' && !p.active) return false;
      if (profileStatusFilter === 'suspenso' && p.active) return false;
      if (!matchesDateRange(p.lastLoginAtIso, profileDateFrom, profileDateTo)) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.mecNumber.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, profileSort, (p, key) => {
      switch (key) {
        case 'mec':
          return p.mecNumber;
        case 'name':
          return p.fullName;
        case 'dept':
          return p.department || '';
        case 'lastLogin':
          return p.lastLoginAtIso || '';
        case 'status':
          return p.active ? 1 : 0;
      }
    });
  }, [
    workerPortals,
    profileSearch,
    profileDeptFilter,
    profileStatusFilter,
    profileDateFrom,
    profileDateTo,
    profileSort,
  ]);

  const filteredNotices = useMemo(() => {
    const q = noticeSearch.trim().toLowerCase();
    const list = notices.filter((n) => {
      if (noticeCatFilter !== 'todos' && n.category !== noticeCatFilter) return false;
      if (noticeStatusFilter === 'published' && !n.published) return false;
      if (noticeStatusFilter === 'draft' && n.published) return false;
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
  }, [
    notices,
    noticeSearch,
    noticeCatFilter,
    noticeStatusFilter,
    noticeDateFrom,
    noticeDateTo,
    noticeSort,
  ]);

  // Open Respond Request Modal
  const openRespondModal = (req: WorkerRequestRecord) => {
    setActiveRequest(req);
    setRespStatus(req.status === 'recusado' ? 'recusado' : 'concluido');
    setRespNote(req.hrResponseNote || '');
    setRespDocTitle('');
    setRespDocCategory(
      req.requestType === 'recibo_vencimento'
        ? 'recibo'
        : req.requestType === 'guia_ferias'
        ? 'guia_ferias'
        : req.requestType === 'pedido_transferencia'
        ? 'comunicado'
        : 'declaracao'
    );
    setRespDocContent('');
    setRespRequiresAck(false);
    setRespAttachment(null);
    setRespError('');
  };

  const openEditRequestModal = (req: WorkerRequestRecord) => {
    setEditingRequest(req);
    setEditReqType(req.requestType);
    setEditReqSubject(req.subject || '');
    setEditReqPeriod(req.referencePeriod || '');
    setEditReqDetails(req.details || '');
    setEditReqHrNote(req.hrResponseNote || '');
    setEditReqError('');
  };

  const handleSaveRequestEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRequest) return;
    if (!editReqSubject.trim()) {
      setEditReqError('Indique o assunto da solicitação.');
      return;
    }
    setEditReqError('');
    setEditReqSaving(true);
    try {
      await updateWorkerRequest({
        request: editingRequest,
        requestType: editReqType,
        subject: editReqSubject,
        details: editReqDetails,
        referencePeriod: editReqPeriod,
        hrResponseNote: editReqHrNote,
      });
      onNotifyToast?.({
        title: 'Solicitação editada',
        body: `Os dados da solicitação de ${editingRequest.employeeName} foram actualizados.`,
        tone: 'success',
      });
      setEditingRequest(null);
    } catch (err) {
      setEditReqError(err instanceof Error ? err.message : 'Erro ao editar solicitação.');
    } finally {
      setEditReqSaving(false);
    }
  };

  const handleToggleArchiveRequest = async (req: WorkerRequestRecord) => {
    const nextArchived = !Boolean(req.archived);
    setReqBusyId(req.id);
    try {
      await archiveWorkerRequest(req, nextArchived);
      onNotifyToast?.({
        title: nextArchived ? 'Solicitação arquivada' : 'Solicitação restaurada',
        body: nextArchived
          ? `A solicitação de ${req.employeeName} foi movida para Arquivadas.`
          : `A solicitação de ${req.employeeName} voltou à lista activa.`,
        tone: 'info',
      });
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao actualizar arquivo da solicitação.');
    } finally {
      setReqBusyId(null);
    }
  };

  const handleBulkArchiveResolvedRequests = async () => {
    if (archivableRequests.length === 0) return;
    setBulkArchivingReqs(true);
    try {
      for (const req of archivableRequests) {
        await archiveWorkerRequest(req, true);
      }
      onNotifyToast?.({
        title: 'Solicitações arquivadas',
        body: `${archivableRequests.length} solicitação(ões) concluída(s)/encerrada(s) foram arquivadas.`,
        tone: 'success',
      });
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao arquivar solicitações.');
    } finally {
      setBulkArchivingReqs(false);
    }
  };

  const handleAutoDraftRequestDoc = () => {
    if (!activeRequest) return;
    const emp = employeeById.get(activeRequest.employeeId) || null;
    const draft = buildAutoRequestDocumentContent({
      request: activeRequest,
      employee: emp,
      company,
    });
    setRespDocCategory(draft.category);
    setRespDocTitle(draft.title);
    setRespDocContent(draft.content);
    if (!respNote.trim()) {
      setRespNote('Pedido atendido. O documento oficial foi disponibilizado no seu Portal.');
    }
  };

  const handleSaveRequestResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRequest || activeRequest.deletedAtIso) return;
    setRespError('');
    setRespSaving(true);
    try {
      const includeDelivery =
        respStatus === 'concluido' &&
        (respDocContent.trim().length > 0 || Boolean(respAttachment));

      let respPdfName = respAttachment?.fileName || '';
      let respPdfMime = respAttachment?.mimeType || '';
      let respPdfDataUrl = respAttachment?.dataUrl || '';

      if (includeDelivery && !respAttachment && respDocContent.trim() && company) {
        try {
          const { blob, filename } = await generatePdfBlob({
            documentTitle: respDocTitle.trim() || activeRequest.subject,
            referenceCode: `REQ-${activeRequest.employeeMec || activeRequest.id.slice(0, 6).toUpperCase()}`,
            issuedDate: new Date().toISOString().slice(0, 10),
            company,
            employeeName: activeRequest.employeeName,
            employeeMec: activeRequest.employeeMec,
            content: respDocContent.trim(),
            includeSignature: true,
            includeStamp: true,
            includeWorkerReceipt: respRequiresAck,
            labels: I18N['pt-ao'].document,
          });
          const safeUrl = await pdfBlobToSafeInlineDataUrl(blob);
          if (safeUrl) {
            respPdfName = filename;
            respPdfMime = 'application/pdf';
            respPdfDataUrl = safeUrl;
          }
        } catch (pdfErr) {
          console.warn('[WorkerHubView] Falha ao anexar PDF oficial na resposta da solicitação:', pdfErr);
        }
      }

      await respondToWorkerRequest({
        request: activeRequest,
        status: respStatus,
        hrResponseNote:
          respNote.trim() ||
          (respStatus === 'concluido'
            ? 'Solicitação concluída pelos Recursos Humanos.'
            : respStatus === 'em_tratamento'
            ? 'A sua solicitação encontra-se em tratamento.'
            : 'Solicitação recusada pelos Recursos Humanos.'),
        handledByName: currentUserName,
        handledByEmail: currentUserEmail,
        delivery: includeDelivery
          ? {
              category: respDocCategory,
              title: respDocTitle.trim() || activeRequest.subject,
              documentContent: respDocContent.trim(),
              attachmentName: respPdfName,
              attachmentMime: respPdfMime,
              attachmentDataUrl: respPdfDataUrl,
              requiresAcknowledgement: respRequiresAck,
            }
          : undefined,
      });

      onNotifyToast?.({
        title: 'Solicitação actualizada',
        body: includeDelivery
          ? `Resposta e documento oficial em PDF enviados para o portal de ${activeRequest.employeeName}.`
          : `Estado da solicitação de ${activeRequest.employeeName} actualizado.`,
        tone: 'success',
      });
      setActiveRequest(null);
    } catch (err) {
      setRespError(err instanceof Error ? err.message : 'Erro ao responder à solicitação.');
    } finally {
      setRespSaving(false);
    }
  };

  // Send Document Modal helpers
  const workerWarningsForSelected = useMemo(
    () => warnings.filter((w) => w.employeeId === sendEmployeeId),
    [warnings, sendEmployeeId]
  );
  const workerProcessesForSelected = useMemo(
    () => processes.filter((p) => p.employeeId === sendEmployeeId),
    [processes, sendEmployeeId]
  );
  const workerHrDocsForSelected = useMemo(
    () =>
      hrDocuments.filter(
        (d) => d.employeeId === sendEmployeeId || !d.employeeId
      ),
    [hrDocuments, sendEmployeeId]
  );
  const workerSettlementsForSelected = useMemo(
    () => finalSettlements.filter((s) => s.employeeId === sendEmployeeId),
    [finalSettlements, sendEmployeeId]
  );

  const resetSendForm = (defaultEmpId = '') => {
    setSendEmployeeId(defaultEmpId || employees[0]?.id || '');
    setSendSource('manual');
    setSendCustomOrigin('');
    setSendSelectedWarningId('');
    setSendSelectedProcessId('');
    setSendSelectedPdPhase('docConvocatoria');
    setSendSelectedHrDocId('');
    setSendSelectedSettlementId('');
    setSendCategory('recibo');
    setSendTitle('');
    setSendCode('');
    setSendSummary('');
    setSendContent('');
    setSendRequiresAck(false);
    setSendAttachment(null);
    setSendError('');
  };

  const applyWarningSource = (warnId: string) => {
    setSendSelectedWarningId(warnId);
    const w = warnings.find((item) => item.id === warnId);
    if (!w) return;
    setSendCategory('advertencia');
    setSendCode(w.code);
    setSendTitle(`Advertência Escrita (${w.code}) — ${w.templateType}`);
    setSendSummary(`Gravidade: ${w.severity} · Emitida em ${formatDatePt(w.issuedDate)}`);
    setSendContent(w.generatedContent || w.infractionSummary);
    setSendRequiresAck(true);
  };

  const applyProcessPhaseSource = (
    procId: string,
    phaseKey: typeof PD_PHASE_DOCS[number]['key']
  ) => {
    setSendSelectedProcessId(procId);
    setSendSelectedPdPhase(phaseKey);
    const p = processes.find((item) => item.id === procId);
    if (!p) return;
    const phaseMeta = PD_PHASE_DOCS.find((ph) => ph.key === phaseKey);
    const docText = String(p[phaseKey] || '').trim();
    const mappedCategory: WorkerDeliveryCategory =
      phaseKey === 'docAbertura'
        ? 'despacho_abertura'
        : phaseKey === 'docConvocatoria'
        ? 'convocatoria'
        : phaseKey === 'docActa'
        ? 'acta_entrevista'
        : phaseKey === 'docDecisao'
        ? 'decisao_disciplinar'
        : 'processo_disciplinar';
    setSendCategory(mappedCategory);
    setSendCode(p.code);
    setSendTitle(`${phaseMeta?.label || 'Documento Disciplinar'} — Processo ${p.code}`);
    setSendSummary(`Processo Disciplinar ${p.code} · ${p.infractionCategory}`);
    setSendContent(docText);
    setSendRequiresAck(true);
  };

  const applyHrDocSource = (docId: string) => {
    setSendSelectedHrDocId(docId);
    const d = hrDocuments.find((item) => item.id === docId);
    if (!d) return;
    setSendCategory(
      d.docType === 'guia_ferias'
        ? 'guia_ferias'
        : d.docCategory === 'contratual'
        ? 'contrato'
        : d.docCategory === 'comunicacao'
        ? 'comunicado'
        : 'declaracao'
    );
    setSendCode(d.code);
    setSendTitle(d.title);
    setSendSummary(`${d.docType} · Emitido em ${formatDatePt(d.issueDate)}`);
    setSendContent(d.content);
    setSendRequiresAck(false);
  };

  const formatSettlementReason = (reason: FinalSettlementRecord['cessationReason']): string => {
    switch (reason) {
      case 'despedimento_disciplinar':
        return 'Despedimento Disciplinar';
      case 'causas_objectivas':
        return 'Causas Objectivas';
      case 'sem_justa_causa':
        return 'Despedimento Sem Justa Causa';
      case 'caducidade_termo':
        return 'Caducidade do Contrato a Termo';
      case 'mutuo_acordo':
        return 'Revogação por Mútuo Acordo';
      default:
        return 'Iniciativa do Trabalhador';
    }
  };

  const applySettlementSource = (setId: string) => {
    setSendSelectedSettlementId(setId);
    const s = finalSettlements.find((item) => item.id === setId);
    if (!s) return;
    const reasonText = formatSettlementReason(s.cessationReason);
    const extraCreditsSum = (s.otherCredits || []).reduce((acc, item) => acc + (item.amount || 0), 0);
    setSendCategory('fecho_contas');
    setSendCode(s.processCode || `FC-${s.employeeMec}`);
    setSendTitle(`Demonstrativo de Fecho de Contas — ${s.employeeName}`);
    setSendSummary(
      `Cessação em ${formatDatePt(s.cessationDate)} · Total Bruto Apurado: ${formatCurrencyAOA(
        s.totalGross
      )}`
    );
    setSendContent(
      [
        'DEMONSTRATIVO DE FECHO DE CONTAS',
        '',
        `Trabalhador(a): ${s.employeeName} (MEC: ${s.employeeMec})`,
        `Função / Departamento: ${s.employeeRole} — ${s.employeeDepartment}`,
        `Admissão: ${formatDatePt(s.admissionDate)} · Cessação: ${formatDatePt(s.cessationDate)}`,
        `Antiguidade Apurada: ${s.seniorityYears} ano(s) e ${s.seniorityMonths} mês(es)`,
        `Motivo Legal: ${reasonText}`,
        '',
        `Salário Base Mensal: ${formatCurrencyAOA(s.baseSalary)}`,
        extraCreditsSum > 0
          ? `Outros Créditos Adicionais: ${formatCurrencyAOA(extraCreditsSum)}`
          : '',
        `TOTAL BRUTO FINAL A RECEBER: ${formatCurrencyAOA(s.totalGross)}`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    setSendRequiresAck(true);
  };

  const handleSendDirectDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendError('');
    const emp = employeeById.get(sendEmployeeId);
    if (!emp) {
      setSendError('Seleccione o trabalhador destinatário.');
      return;
    }
    if (!sendTitle.trim()) {
      setSendError('Indique o título do documento a enviar.');
      return;
    }
    if (sendSource === 'other' && !sendCustomOrigin.trim()) {
      setSendError('Indique a origem personalizada do documento.');
      return;
    }
    if (!sendContent.trim() && !sendAttachment) {
      setSendError('Escreva o conteúdo do documento ou anexe um ficheiro PDF/imagem.');
      return;
    }

    setSendSaving(true);
    try {
      let targetPortal = portalByEmployeeId.get(emp.id) || null;
      if (!targetPortal) {
        const res = await provisionWorkerCredential({
          ownerId: workspaceOwnerId,
          company,
          employee: emp,
        });
        targetPortal = res.portal;
      }

      const sourceId =
        sendSource === 'warning'
          ? sendSelectedWarningId
          : sendSource === 'disciplinary'
          ? sendSelectedProcessId
          : sendSource === 'hr_document'
          ? sendSelectedHrDocId
          : sendSource === 'settlement'
          ? sendSelectedSettlementId
          : '';

      let finalAttachmentName = sendAttachment?.fileName || '';
      let finalAttachmentMime = sendAttachment?.mimeType || '';
      let finalAttachmentDataUrl = sendAttachment?.dataUrl || '';

      if (!sendAttachment && company) {
        try {
          if (sendSource === 'settlement' && sendSelectedSettlementId) {
            const s = finalSettlements.find((item) => item.id === sendSelectedSettlementId);
            if (s) {
              const calcInput = {
                employeeName: s.employeeName,
                employeeMec: s.employeeMec,
                employeeRole: s.employeeRole,
                employeeDepartment: s.employeeDepartment,
                processCode: s.processCode,
                baseSalary: s.baseSalary,
                contractType: s.contractType,
                cessationReason: s.cessationReason,
                resignationLetterDate: s.resignationLetterDate,
                workerObservedNotice: s.workerObservedNotice,
                seniorityMode: s.seniorityMode,
                admissionDate: s.admissionDate,
                cessationDate: s.cessationDate,
                seniorityYears: s.seniorityYears,
                seniorityMonths: s.seniorityMonths,
                companySize: s.companySize,
                dailyDivisor: s.dailyDivisor,
                daysWorkedCurrentMonth: s.daysWorkedCurrentMonth,
                indemnifyNoticePeriod: s.indemnifyNoticePeriod,
                missingNoticeDays: s.missingNoticeDays,
                unusedVacationDaysPrevYear: s.unusedVacationDaysPrevYear,
                monthsWorkedCurrentYearVacation: s.monthsWorkedCurrentYearVacation,
                vacationAllowancePrevYearOwed: s.vacationAllowancePrevYearOwed,
                vacationAllowancePrevYearMode: s.vacationAllowancePrevYearMode ?? 'integral',
                vacationAllowancePrevYearMonths: s.vacationAllowancePrevYearMonths ?? 12,
                vacationAllowancePrevYearPercent: s.vacationAllowancePrevYearPercent,
                vacationAllowanceCurrentYearOwed: s.vacationAllowanceCurrentYearOwed ?? true,
                vacationAllowanceCurrentYearMode: s.vacationAllowanceCurrentYearMode ?? 'proportional',
                vacationAllowanceCurrentYearMonths:
                  s.vacationAllowanceCurrentYearMonths ?? s.monthsWorkedCurrentYearVacation,
                vacationAllowanceCurrentYearPercent: s.vacationAllowanceCurrentYearPercent,
                christmasAllowanceOwed: s.christmasAllowanceOwed ?? true,
                christmasAllowanceMode: s.christmasAllowanceMode ?? 'proportional',
                christmasAllowancePercent: s.christmasAllowancePercent,
                monthsWorkedCurrentYearChristmas: s.monthsWorkedCurrentYearChristmas,
                manualCompensationEnabled: s.manualCompensationEnabled,
                manualCompensationAmount: s.manualCompensationAmount,
                otherCredits: s.otherCredits || [],
              };
              const calcRes = calculateFinalSettlement(calcInput, 'pt-ao');
              const contractLabels: Record<FinalSettlementRecord['contractType'], string> = {
                indeterminado: 'Contrato por Tempo Indeterminado',
                determinado: 'Contrato a Tempo Determinado',
                experimental: 'Período Experimental',
              };
              const sizeLabels: Record<FinalSettlementRecord['companySize'], string> = {
                grande: 'Grande Empresa',
                media: 'Média Empresa',
                pequena: 'Pequena Empresa',
                micro: 'Micro Empresa',
              };
              const seniorityLabel =
                calcRes.effectiveYears > 0 && calcRes.effectiveMonths > 0
                  ? `${calcRes.effectiveYears} ano(s), ${calcRes.effectiveMonths} mês(es)`
                  : calcRes.effectiveYears > 0
                  ? `${calcRes.effectiveYears} ano(s)`
                  : `${calcRes.effectiveMonths} mês(es)`;
              const { blob, filename } = await generateFinalSettlementPdfBlob({
                language: 'pt-ao',
                company,
                employeeName: s.employeeName,
                employeeMec: s.employeeMec,
                employeeRole: s.employeeRole,
                employeeDepartment: s.employeeDepartment,
                processCode: s.processCode,
                baseSalaryFormatted: formatKwanza(s.baseSalary),
                dailyRateFormatted: formatKwanza(calcRes.dailyRate),
                dailyDivisor: s.dailyDivisor,
                contractTypeLabel: contractLabels[s.contractType],
                cessationReasonLabel: formatSettlementReason(s.cessationReason),
                companySizeLabel: sizeLabels[s.companySize],
                seniorityLabel,
                admissionDate: s.seniorityMode === 'datas' ? s.admissionDate : undefined,
                cessationDate: s.cessationDate || undefined,
                lines: calcRes.lines.map((l) => ({
                  number: l.number,
                  title: l.title,
                  formulaMemory: l.formulaMemory,
                  amountFormatted: formatKwanza(l.amount),
                })),
                totalGrossFormatted: formatKwanza(calcRes.totalGross),
                includeSignature: true,
                includeStamp: true,
              });
              const safeUrl = await pdfBlobToSafeInlineDataUrl(blob);
              if (safeUrl) {
                finalAttachmentName = filename;
                finalAttachmentMime = 'application/pdf';
                finalAttachmentDataUrl = safeUrl;
              }
            }
          } else if (sendContent.trim()) {
            const { blob, filename } = await generatePdfBlob({
              documentTitle: sendTitle.trim(),
              referenceCode: sendCode.trim() || `DOC-${emp.mecNumber || emp.id.slice(0, 6)}`,
              issuedDate: new Date().toISOString().slice(0, 10),
              company,
              employeeName: emp.fullName,
              employeeMec: emp.mecNumber,
              content: sendContent.trim(),
              includeSignature: true,
              includeStamp: true,
              includeWorkerReceipt:
                sendRequiresAck || sendSource === 'warning' || sendSource === 'disciplinary',
              labels: I18N['pt-ao'].document,
            });
            const safeUrl = await pdfBlobToSafeInlineDataUrl(blob);
            if (safeUrl) {
              finalAttachmentName = filename;
              finalAttachmentMime = 'application/pdf';
              finalAttachmentDataUrl = safeUrl;
            }
          }
        } catch (pdfErr) {
          console.warn('[WorkerHubView] Falha ao anexar PDF oficial ao documento directo:', pdfErr);
        }
      }

      const formattedSummary =
        sendSource === 'other' && sendCustomOrigin.trim()
          ? `[Origem: ${sendCustomOrigin.trim()}]${sendSummary.trim() ? ` ${sendSummary.trim()}` : ''}`
          : sendSummary.trim();

      await sendDocumentToWorkerPortal({
        ownerId: workspaceOwnerId,
        portal: targetPortal,
        category: sendCategory,
        title: sendTitle.trim(),
        documentCode: sendCode.trim(),
        summary: formattedSummary,
        documentContent: sendContent.trim(),
        attachmentName: finalAttachmentName,
        attachmentMime: finalAttachmentMime,
        attachmentDataUrl: finalAttachmentDataUrl,
        sourceType: sendSource,
        sourceId,
        requiresAcknowledgement: sendRequiresAck,
        sentByName: currentUserName,
        sentByEmail: currentUserEmail,
      });

      onNotifyToast?.({
        title: 'Documento enviado em PDF ao trabalhador',
        body: `"${sendTitle.trim()}" já está disponível em PDF oficial no Portal de ${emp.fullName}.`,
        tone: 'success',
      });
      setSendOpen(false);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Erro ao enviar documento.');
    } finally {
      setSendSaving(false);
    }
  };

  // Vitrina Notice handlers
  const clearNoticeAttachment = () => {
    if (noticeAttachment?.url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(noticeAttachment.url);
      } catch {
        // ignore
      }
    }
    setNoticeAttachment(null);
  };

  const openNewNoticeModal = () => {
    clearNoticeAttachment();
    setEditingNotice(null);
    setNoticeCategory('comunicado');
    setNoticeTitle('');
    setNoticeBody('');
    setNoticePinned(false);
    setNoticePublished(true);
    setNoticeExpires('');
    setNoticeSourceHrId('');
    setNoticeUploadLabel('');
    setNoticeError('');
    setNoticeModalOpen(true);
  };

  const openEditNoticeModal = (notice: WorkerVitrinaNotice) => {
    clearNoticeAttachment();
    setEditingNotice(notice);
    setNoticeCategory(notice.category);
    setNoticeTitle(notice.title);
    setNoticeBody(notice.body);
    setNoticePinned(notice.pinned);
    setNoticePublished(notice.published);
    setNoticeExpires(notice.expiresAtIso || '');
    setNoticeSourceHrId(notice.sourceHrDocId || '');
    setNoticeAttachment(
      notice.attachmentUrl
        ? {
            url: notice.attachmentUrl,
            fileName: notice.attachmentName || 'comunicado.pdf',
          }
        : null
    );
    setNoticeUploadLabel('');
    setNoticeError('');
    setNoticeModalOpen(true);
  };

  const handlePickNoticePdf = async (file?: File) => {
    if (!file) return;
    setNoticeError('');
    try {
      const prepared = await prepareSafePortalPdfFile(file);
      clearNoticeAttachment();
      setNoticeAttachment({
        url: prepared.url,
        fileName: prepared.fileName,
        sizeBytes: prepared.sizeBytes,
        pendingPdfFile: prepared.pendingPdfFile,
      });
    } catch (err) {
      setNoticeError(err instanceof Error ? err.message : 'Ficheiro PDF inválido.');
    }
  };

  const handleSaveVitrinaNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || (!noticeBody.trim() && !noticeAttachment?.url)) {
      setNoticeError(
        'O título e o conteúdo (ou um comunicado em PDF anexado) são obrigatórios.'
      );
      return;
    }
    setNoticeSaving(true);
    setNoticeError('');
    setNoticeUploadLabel('');
    try {
      const activeKey = vitrinaKey || (await ensureCompanyVitrinaKey(workspaceOwnerId, company));
      setVitrinaKey(activeKey);

      let finalAttachmentUrl = noticeAttachment?.url || '';
      const finalAttachmentName = noticeAttachment?.fileName || '';
      const finalAttachmentMime = finalAttachmentUrl ? 'application/pdf' : '';

      if (noticeAttachment?.pendingPdfFile) {
        const pdfMediaId = `vpdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        setNoticeUploadLabel('A enviar PDF (0%)...');
        finalAttachmentUrl = await uploadChunkedVitrinaPdf({
          ownerId: workspaceOwnerId,
          vitrinaKey: activeKey,
          mediaId: pdfMediaId,
          file: noticeAttachment.pendingPdfFile,
          onProgress: (pct) => setNoticeUploadLabel(`A enviar PDF (${pct}%)...`),
        });
      }
      setNoticeUploadLabel('');

      if (editingNotice) {
        await updateVitrinaNotice(editingNotice, {
          category: noticeCategory,
          title: noticeTitle,
          body: noticeBody,
          pinned: noticePinned,
          published: noticePublished,
          expiresAtIso: noticeExpires,
          attachmentName: finalAttachmentName,
          attachmentMime: finalAttachmentMime,
          attachmentUrl: finalAttachmentUrl,
        });
      } else {
        await publishVitrinaNotice({
          ownerId: workspaceOwnerId,
          vitrinaKey: activeKey,
          category: noticeCategory,
          title: noticeTitle,
          body: noticeBody,
          pinned: noticePinned,
          published: noticePublished,
          authorName: currentUserName,
          authorEmail: currentUserEmail,
          expiresAtIso: noticeExpires,
          sourceHrDocId: noticeSourceHrId,
          attachmentName: finalAttachmentName,
          attachmentMime: finalAttachmentMime,
          attachmentUrl: finalAttachmentUrl,
        });
      }
      onNotifyToast?.({
        title: editingNotice ? 'Comunicado actualizado' : 'Publicado na Vitrina',
        body: 'Todos os trabalhadores com acesso ao portal já visualizam esta publicação.',
        tone: 'success',
      });
      clearNoticeAttachment();
      setNoticeModalOpen(false);
    } catch (err) {
      setNoticeError(err instanceof Error ? err.message : 'Erro ao guardar comunicado na Vitrina.');
    } finally {
      setNoticeSaving(false);
      setNoticeUploadLabel('');
    }
  };

  const handleReviewDocAction = async (status: 'validado' | 'rejeitado') => {
    if (!reviewDoc) return;
    setReviewSaving(true);
    try {
      await reviewWorkerPersonalDoc({
        record: reviewDoc,
        status,
        reviewNote,
        reviewedByName: currentUserName,
      });
      onNotifyToast?.({
        title: status === 'validado' ? 'Documento validado' : 'Documento rejeitado',
        body: `O estado de "${reviewDoc.title}" foi actualizado no portal de ${reviewDoc.employeeName}.`,
        tone: status === 'validado' ? 'success' : 'warning',
      });
      setReviewDoc(null);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao rever documento pessoal.');
    } finally {
      setReviewSaving(false);
    }
  };

  const handleForwardDocToEmployeeFile = async (
    docItem: WorkerPersonalDocRecord,
    categoryOverride?: EmployeeAttachmentCategory
  ) => {
    setForwardingDocId(docItem.id);
    setPageError('');
    try {
      await forwardPersonalDocToEmployeeFile({
        record: docItem,
        forwardedByName: currentUserName,
        forwardedByEmail: currentUserEmail,
        category: categoryOverride,
      });
      const nowIso = new Date().toISOString();
      if (reviewDoc?.id === docItem.id) {
        setReviewDoc((prev) =>
          prev
            ? {
                ...prev,
                forwardedToEmployeeFile: true,
                forwardedAtIso: nowIso,
                forwardedByName: currentUserName,
              }
            : prev
        );
      }
      onNotifyToast?.({
        title: 'Encaminhado para a Ficha do Trabalhador',
        body: `"${docItem.title}" foi arquivado nos anexos da ficha individual de ${docItem.employeeName}.`,
        tone: 'success',
      });
    } catch (err) {
      setPageError(
        err instanceof Error
          ? err.message
          : 'Erro ao encaminhar documento para a ficha do trabalhador.'
      );
    } finally {
      setForwardingDocId(null);
    }
  };

  const handleToggleArchivePersonalDoc = async (docItem: WorkerPersonalDocRecord) => {
    const nextArchived = !Boolean(docItem.archived);
    setPdocBusyId(docItem.id);
    try {
      await archiveWorkerPersonalDoc(docItem, nextArchived);
      onNotifyToast?.({
        title: nextArchived ? 'Documento pessoal arquivado' : 'Documento pessoal restaurado',
        body: nextArchived
          ? `"${docItem.title}" de ${docItem.employeeName} foi enviado para o Arquivo.`
          : `"${docItem.title}" voltou à lista activa de Documentos Pessoais.`,
        tone: 'info',
      });
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao actualizar arquivo do documento.');
    } finally {
      setPdocBusyId(null);
    }
  };

  const handleResolveProfile = async (portal: WorkerPortalProfile, approve: boolean) => {
    setProfileBusyId(portal.id);
    try {
      await resolveWorkerProfileUpdate({ portal, approve });
      onNotifyToast?.({
        title: approve ? 'Ficha do trabalhador actualizada' : 'Pedido de alteração rejeitado',
        body: approve
          ? `Os novos dados de ${portal.fullName} foram aplicados na Base de Dados e no Portal.`
          : `O pedido de actualização de ${portal.fullName} foi descartado.`,
        tone: approve ? 'success' : 'info',
      });
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao processar actualização de dados.');
    } finally {
      setProfileBusyId(null);
    }
  };

  const handleDownloadDeliveryPdf = async (delivery: WorkerDeliveryRecord) => {
    if (!delivery.documentContent?.trim()) {
      if (delivery.attachmentDataUrl) {
        triggerDataUrlDownload(delivery.attachmentDataUrl, delivery.attachmentName || `${delivery.title}.pdf`);
      }
      return;
    }
    const pdfCompany: CompanySettings = company || {
      ownerId: workspaceOwnerId,
      companyName: 'Lexylabora',
      nif: '',
      address: '',
      city: 'Luanda',
      phone: '',
      email: '',
      website: '',
      legalRepresentative: 'Direcção de Recursos Humanos',
      legalRepresentativeRole: '',
      instructorDefault: '',
      logoDataUrl: '',
      signatureDataUrl: '',
      stampDataUrl: '',
      stampText: 'Lexylabora',
      warningPrefix: 'ADV',
      pdPrefix: 'PD',
      nextWarningNumber: 1,
      nextPdNumber: 1,
      convocationMinDays: 3,
      decisionMaxDays: 30,
      prescriptionDays: 22,
    };
    const requiresReceipt =
      Boolean(delivery.requiresAcknowledgement) ||
      [
        'advertencia',
        'convocatoria',
        'acta_entrevista',
        'despacho_abertura',
        'decisao_disciplinar',
        'processo_disciplinar',
      ].includes(delivery.category);
    await exportDocumentToPdf({
      documentTitle: delivery.title,
      referenceCode: delivery.documentCode || `DOC-${delivery.employeeMec}`,
      issuedDate: delivery.sentAtIso.slice(0, 10),
      company: pdfCompany,
      employeeName: delivery.employeeName,
      employeeMec: delivery.employeeMec,
      content: delivery.documentContent,
      includeSignature: true,
      includeStamp: true,
      includeWorkerReceipt: requiresReceipt,
      labels: I18N['pt-ao'].document,
    });
  };

  const handlePickFile = async (
    file: File | undefined,
    onSuccess: (att: ValidatedUploadAttachment) => void,
    onErr: (msg: string) => void
  ) => {
    if (!file) return;
    onErr('');
    try {
      const prepared = await prepareSafeUploadAttachment(file);
      onSuccess(prepared);
    } catch (err) {
      onErr(err instanceof Error ? err.message : 'Ficheiro inválido.');
    }
  };

  const hrComunicadosForVitrina = useMemo(
    () =>
      hrDocuments.filter(
        (d) =>
          d.docCategory === 'comunicacao' ||
          d.docType === 'comunicado' ||
          d.docType === 'circular'
      ),
    [hrDocuments]
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Portal do Trabalhador
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Atendimento de solicitações, envio de documentos oficiais, vitrina de comunicados e
            validação documental em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <div className="inline-flex items-center gap-2 px-3 h-9 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <span className="font-mono text-slate-700 font-medium">{officialPortalUrl}</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(officialPortalUrl);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 2000);
                } catch {
                  // ignore
                }
              }}
              className="text-slate-500 hover:text-blue-900"
              title="Copiar link do portal"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {!isStandalonePwa() && (
            <a
              href="/worker/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-blue-900" />
              Abrir /worker
            </a>
          )}

          <button
            type="button"
            onClick={() => {
              resetSendForm();
              setSendOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            Enviar Documento
          </button>
        </div>
      </div>

      {pageError && (
        <div className="p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pageError}</span>
          </span>
          <button
            type="button"
            onClick={() => setPageError('')}
            className="text-xs font-semibold hover:underline"
          >
            Fechar
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Solicitações por Atender</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {pendingRequestsCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {requests.length} total recebidas
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Documentos Enviados</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {deliveries.length}
          </p>
          <p className="text-[11px] text-emerald-700 mt-1 tabular-nums">
            {confirmedDeliveriesCount} lidos / confirmados
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Docs Pessoais Pendentes</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {pendingPersonalDocsCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {personalDocs.length} carregados pelos trabalhadores
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Portais Activos</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {workerPortals.filter((p) => p.active).length}
          </p>
          <p className="text-[11px] text-amber-700 mt-1 tabular-nums">
            {pendingProfileUpdates.length > 0
              ? `${pendingProfileUpdates.length} actualização(ões) de dados`
              : `${employees.filter((e) => e.status !== 'Cessado').length} trabalhadores activos`}
          </p>
        </div>
      </div>

      {/* Vertical Sidebar Menu + Main Content */}
      {(() => {
        const navGroups: Array<{
          groupLabel: string;
          items: Array<{
            id: HubTab;
            label: string;
            icon: typeof Inbox;
            count: number;
          }>;
        }> = [
          {
            groupLabel: 'Atendimento',
            items: [
              {
                id: 'requests',
                label: 'Solicitações',
                icon: Inbox,
                count: pendingRequestsCount,
              },
              {
                id: 'deliveries',
                label: 'Enviar & Histórico',
                icon: Send,
                count: 0,
              },
              {
                id: 'personalDocs',
                label: 'Documentos Pessoais',
                icon: FolderOpen,
                count: pendingPersonalDocsCount,
              },
              {
                id: 'feedback',
                label: 'Sugestões & Reclamações',
                icon: MessageSquareText,
                count: openFeedbackCount,
              },
              {
                id: 'support',
                label: 'Apoio Técnico',
                icon: LifeBuoy,
                count: openWorkerSupportCount,
              },
            ],
          },
          {
            groupLabel: 'Comunicação & Mérito',
            items: [
              {
                id: 'gamificacao',
                label: 'Gamificação & Estrelas',
                icon: Trophy,
                count: gamificationItems.length,
              },
              {
                id: 'mural',
                label: 'Mural da Empresa',
                icon: Newspaper,
                count: muralPosts.filter((p) => p.published).length,
              },
              {
                id: 'vitrina',
                label: 'Vitrina & Comunicados',
                icon: Megaphone,
                count: notices.filter((n) => n.published).length,
              },
              {
                id: 'activities',
                label: 'Actividades',
                icon: CalendarDays,
                count: upcomingActivitiesCount,
              },
              {
                id: 'ephemerides',
                label: 'Efemérides',
                icon: CalendarHeart,
                count: activeEphemeridesProposalCount,
              },
              {
                id: 'congratulations',
                label: 'Parabéns & Aniversários',
                icon: Cake,
                count: pendingTodayCongratsCount,
              },
            ],
          },
          {
            groupLabel: 'Administração',
            items: [
              {
                id: 'profiles',
                label: 'Dados & Acessos',
                icon: UserCheck,
                count: pendingProfileUpdates.length,
              },
              {
                id: 'portalConfig',
                label: 'Config. Portal & Lexxina',
                icon: Bot,
                count: 0,
              },
            ],
          },
        ];

        const allNavItems = navGroups.flatMap((g) => g.items);
        const currentNavItem =
          allNavItems.find((item) => item.id === activeTab) || allNavItems[0];
        const CurrentNavIcon = currentNavItem.icon;

        return (
          <div className="flex flex-col lg:flex-row items-start gap-5">
            {/* Vertical Menu Sidebar */}
            <aside className="w-full lg:w-64 shrink-0 lg:sticky lg:top-4">
              {/* Mobile Dropdown Toggle */}
              <button
                type="button"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                className="lg:hidden w-full flex items-center justify-between gap-2 px-3.5 py-2.5 theme-tabbar border rounded-xl text-xs font-semibold text-blue-900 shadow-2xs"
                aria-expanded={mobileNavOpen}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <CurrentNavIcon className="w-4 h-4 text-blue-700 shrink-0" />
                  <span className="truncate">{currentNavItem.label}</span>
                  {currentNavItem.count > 0 && (
                    <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-900 tabular-nums">
                      {currentNavItem.count}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-blue-800/70 shrink-0 transition-transform ${
                    mobileNavOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <nav
                aria-label="Secções do Portal"
                className={`${
                  mobileNavOpen ? 'block mt-2' : 'hidden'
                } lg:block theme-tabbar border rounded-xl p-2 space-y-3`}
              >
                {navGroups.map((group) => (
                  <div key={group.groupLabel} className="space-y-0.5">
                    <p className="px-3 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider theme-tab-group-label">
                      {group.groupLabel}
                    </p>
                    {group.items.map((tab) => {
                      const Icon = tab.icon;
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(tab.id);
                            setMobileNavOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors text-left ${
                            active ? 'theme-tab-active' : 'theme-tab-inactive'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0 theme-tab-icon" />
                            <span className="truncate">{tab.label}</span>
                          </span>
                          {tab.count > 0 && (
                            <span className="theme-tab-badge font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                              {tab.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
            </aside>

            {/* Right Active Section Content */}
            <div className="flex-1 min-w-0 w-full space-y-4">
      {/* TAB 1: SOLICITAÇÕES */}
      {activeTab === 'requests' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder="Pesquisar por trabalhador, MEC ou assunto..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(
                  [
                    'activas',
                    'pendente',
                    'em_tratamento',
                    'concluido',
                    'recusado',
                    'cancelado',
                    'arquivadas',
                    'apagadas',
                    'todos',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setReqStatusFilter(st);
                      setShowAllRequests(false);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      reqStatusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'activas'
                      ? 'Activas'
                      : st === 'arquivadas'
                      ? `Arquivadas${archivedRequestsCount > 0 ? ` (${archivedRequestsCount})` : ''}`
                      : st === 'apagadas'
                      ? `Apagadas${deletedRequestsCount > 0 ? ` (${deletedRequestsCount})` : ''}`
                      : st === 'todos'
                      ? 'Todas'
                      : REQUEST_STATUS_META[st].label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reqTypeFilter}
                  onChange={(e) => setReqTypeFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="todos">Todos os tipos de pedido</option>
                  {WORKER_REQUEST_TYPE_CATALOG.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <DateRangeFilter
                  label="Recebido:"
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
              {archivableRequests.length > 0 && reqStatusFilter !== 'arquivadas' && (
                <button
                  type="button"
                  disabled={bulkArchivingReqs}
                  onClick={handleBulkArchiveResolvedRequests}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-50"
                >
                  {bulkArchivingReqs ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                  Arquivar Encerradas ({archivableRequests.length})
                </button>
              )}
            </div>
          </div>

          {loadingEvents ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-10 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="py-14 px-6 text-center max-w-md mx-auto">
              <Inbox className="w-9 h-9 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">
                {reqStatusFilter === 'apagadas'
                  ? 'Nenhuma solicitação apagada'
                  : reqStatusFilter === 'arquivadas'
                  ? 'Nenhuma solicitação arquivada'
                  : 'Nenhuma solicitação registada'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {reqStatusFilter === 'apagadas'
                  ? 'Quando uma solicitação for apagada com justificação, o registo de auditoria aparecerá aqui.'
                  : reqStatusFilter === 'arquivadas'
                  ? 'Quando arquivar pedidos concluídos ou encerrados, eles permanecerão acessíveis aqui.'
                  : (
                    <>
                      Quando os trabalhadores pedirem recibos, declarações, transferências ou guias
                      de férias em <span className="font-mono">{officialPortalUrl}</span>, os pedidos
                      aparecerão aqui instantaneamente.
                    </>
                  )}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] lg:min-w-0 lg:table-fixed text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <SortableTh
                      label="Trabalhador"
                      sortKey="worker"
                      activeKey={reqSort.key}
                      direction={reqSort.dir}
                      onSort={(k) => setReqSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3.5 w-[22%]"
                    />
                    <SortableTh
                      label="Tipo & Assunto"
                      sortKey="subject"
                      activeKey={reqSort.key}
                      direction={reqSort.dir}
                      onSort={(k) => setReqSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3.5 w-[27%]"
                    />
                    <SortableTh
                      label="Período / Local"
                      sortKey="period"
                      activeKey={reqSort.key}
                      direction={reqSort.dir}
                      onSort={(k) => setReqSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3 whitespace-nowrap w-[11%]"
                    />
                    <SortableTh
                      label="Recebido em"
                      sortKey="date"
                      activeKey={reqSort.key}
                      direction={reqSort.dir}
                      onSort={(k) => setReqSort((prev) => toggleSortState(prev, k, 'desc'))}
                      className="py-3 px-3 whitespace-nowrap w-[13%]"
                    />
                    <SortableTh
                      label="Estado"
                      sortKey="status"
                      activeKey={reqSort.key}
                      direction={reqSort.dir}
                      onSort={(k) => setReqSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3 whitespace-nowrap w-[10%]"
                    />
                    <th className="py-3 px-3.5 text-right whitespace-nowrap w-[17%]">Acções</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {displayedRequests.map((req) => {
                    const isDeleted = Boolean(req.deletedAtIso);
                    const typeLabel =
                      WORKER_REQUEST_TYPE_CATALOG.find((t) => t.id === req.requestType)?.label ||
                      req.requestType;
                    const stMeta = REQUEST_STATUS_META[req.status];
                    const cleanSubject = (req.subject || '').trim();
                    const cleanDetails = (req.details || '').trim();
                    const showDetails =
                      Boolean(cleanDetails) &&
                      cleanDetails.toLowerCase() !== cleanSubject.toLowerCase();
                    const isRowBusy = reqBusyId === req.id;
                    return (
                      <tr
                        key={req.id}
                        className={`hover:bg-slate-50/70 align-middle ${
                          isDeleted
                            ? 'bg-rose-50/35'
                            : req.archived
                            ? 'opacity-75 bg-slate-50/40'
                            : ''
                        }`}
                      >
                        <td className="py-3 px-3.5">
                          <p
                            className="font-semibold text-slate-900 leading-snug line-clamp-2"
                            title={req.employeeName}
                          >
                            {req.employeeName}
                          </p>
                          <p
                            className="text-xs font-mono text-slate-500 truncate mt-0.5"
                            title={`${req.employeeMec} · ${req.employeeDepartment || '—'}`}
                          >
                            {req.employeeMec} · {req.employeeDepartment || '—'}
                          </p>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-semibold text-blue-900 truncate">
                              {typeLabel}
                            </p>
                            {isDeleted && (
                              <span className="text-[10px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                                Apagada pelo Superior
                              </span>
                            )}
                            {req.editedAtIso && (
                              <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                Editada
                              </span>
                            )}
                            {req.archived && !isDeleted && (
                              <span className="text-[10px] font-medium text-slate-600 bg-slate-200/70 px-1.5 py-0.5 rounded">
                                Arquivada
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-sm font-medium truncate mt-0.5 ${
                              isDeleted ? 'text-slate-600 line-through' : 'text-slate-800'
                            }`}
                            title={cleanSubject}
                          >
                            {cleanSubject}
                          </p>
                          {showDetails && (
                            <p
                              className="text-xs text-slate-500 truncate mt-0.5"
                              title={cleanDetails}
                            >
                              {cleanDetails}
                            </p>
                          )}
                          {isDeleted && req.deletionReason && (
                            <p
                              className="text-[11px] text-rose-800 truncate mt-0.5"
                              title={req.deletionReason}
                            >
                              <strong>Justificação:</strong> {req.deletionReason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap truncate" title={req.referencePeriod || ''}>
                          {req.referencePeriod || '—'}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateTimeShort(req.deletedAtIso || req.createdAtIso)}
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold whitespace-nowrap">
                          {isDeleted ? (
                            <span className="text-rose-700">Apagada</span>
                          ) : (
                            <span className={stMeta.colorClass}>{stMeta.label}</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openRespondModal(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                            >
                              <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                              {!isDeleted && (req.status === 'pendente' || req.status === 'em_tratamento')
                                ? 'Atender'
                                : 'Ver'}
                            </button>
                            {!isDeleted && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditRequestModal(req)}
                                  title="Editar solicitação"
                                  className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleToggleArchiveRequest(req)}
                                  title={req.archived ? 'Restaurar do arquivo' : 'Arquivar solicitação'}
                                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md disabled:opacity-50"
                                >
                                  {isRowBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : req.archived ? (
                                    <ArchiveRestore className="w-3.5 h-3.5" />
                                  ) : (
                                    <Archive className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteRequestTarget(req)}
                                  title="Apagar solicitação com justificação"
                                  className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md"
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
              {filteredRequests.length > 10 && !reqSearch.trim() && (
                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    A exibir{' '}
                    <strong>
                      {showAllRequests ? filteredRequests.length : Math.min(10, filteredRequests.length)}
                    </strong>{' '}
                    de <strong>{filteredRequests.length}</strong> solicitação(ões) (10 mais recentes por padrão)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllRequests((prev) => !prev)}
                    className="px-3 py-1 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    {showAllRequests
                      ? 'Mostrar apenas 10 mais recentes'
                      : `Ver todas (${filteredRequests.length})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ENVIAR & HISTÓRICO DE DOCUMENTOS */}
      {activeTab === 'deliveries' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={delSearch}
                  onChange={(e) => setDelSearch(e.target.value)}
                  placeholder="Pesquisar envios por trabalhador, título ou código..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  resetSendForm();
                  setSendOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Novo Envio de Documento
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={delCatFilter}
                onChange={(e) =>
                  setDelCatFilter(e.target.value as 'todos' | WorkerDeliveryCategory)
                }
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="todos">Todas as categorias</option>
                {(Object.keys(WORKER_DELIVERY_CATEGORY_LABELS) as WorkerDeliveryCategory[]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {WORKER_DELIVERY_CATEGORY_LABELS[cat]}
                    </option>
                  )
                )}
              </select>
              <select
                value={delStatusFilter}
                onChange={(e) =>
                  setDelStatusFilter(e.target.value as 'todos' | WorkerDeliveryRecord['status'])
                }
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="todos">Todos os estados de recepção</option>
                <option value="enviado">Enviado</option>
                <option value="visualizado">Visualizado</option>
                <option value="confirmado">Confirmado</option>
              </select>
              <DateRangeFilter
                label="Enviado:"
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
          </div>

          {filteredDeliveries.length === 0 ? (
            <div className="py-14 px-6 text-center max-w-md mx-auto">
              <Send className="w-9 h-9 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">
                Nenhum documento enviado pelo portal
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Envie advertências escritas, peças de processos disciplinares, recibos, declarações
                ou contratos directamente para o ambiente pessoal de qualquer trabalhador.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] lg:min-w-0 lg:table-fixed text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <SortableTh
                      label="Trabalhador"
                      sortKey="worker"
                      activeKey={delSort.key}
                      direction={delSort.dir}
                      onSort={(k) => setDelSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3.5 w-[24%]"
                    />
                    <SortableTh
                      label="Documento"
                      sortKey="doc"
                      activeKey={delSort.key}
                      direction={delSort.dir}
                      onSort={(k) => setDelSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3.5 w-[30%]"
                    />
                    <SortableTh
                      label="Categoria"
                      sortKey="category"
                      activeKey={delSort.key}
                      direction={delSort.dir}
                      onSort={(k) => setDelSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3 whitespace-nowrap w-[14%]"
                    />
                    <SortableTh
                      label="Enviado em"
                      sortKey="date"
                      activeKey={delSort.key}
                      direction={delSort.dir}
                      onSort={(k) => setDelSort((prev) => toggleSortState(prev, k, 'desc'))}
                      className="py-3 px-3 whitespace-nowrap w-[13%]"
                    />
                    <SortableTh
                      label="Recepção"
                      sortKey="status"
                      activeKey={delSort.key}
                      direction={delSort.dir}
                      onSort={(k) => setDelSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-3 whitespace-nowrap w-[11%]"
                    />
                    <th className="py-3 px-3.5 text-right whitespace-nowrap w-[8%]">Acções</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredDeliveries.map((del) => {
                    const st = DELIVERY_STATUS_META[del.status];
                    return (
                      <tr key={del.id} className="hover:bg-slate-50/70 align-middle">
                        <td className="py-3 px-3.5">
                          <p
                            className="font-semibold text-slate-900 leading-snug line-clamp-2"
                            title={del.employeeName}
                          >
                            {del.employeeName}
                          </p>
                          <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                            {del.employeeMec}
                          </p>
                        </td>
                        <td className="py-3 px-3.5">
                          <p className="font-medium text-slate-900 truncate" title={del.title}>
                            {del.title}
                          </p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {del.documentCode ? `${del.documentCode} · ` : ''}
                            {del.attachmentName || del.summary || 'Documento oficial'}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap truncate">
                          {WORKER_DELIVERY_CATEGORY_LABELS[del.category]}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateTimeShort(del.sentAtIso)}
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">
                          <p className={`font-semibold ${st.colorClass}`}>{st.label}</p>
                          {del.acknowledgedAtIso ? (
                            <p className="text-[11px] font-mono text-slate-400">
                              {formatDateTimeShort(del.acknowledgedAtIso)}
                            </p>
                          ) : del.readAtIso ? (
                            <p className="text-[11px] font-mono text-slate-400">
                              {formatDateTimeShort(del.readAtIso)}
                            </p>
                          ) : null}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPreviewDelivery(del)}
                              title="Visualizar"
                              className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadDeliveryPdf(del)}
                              title="Descarregar"
                              className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: VITRINA & COMUNICADOS */}
      {activeTab === 'vitrina' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Vitrina Corporativa dos Trabalhadores
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Publicações visíveis a todos os trabalhadores com acesso activo em{' '}
                <span className="font-mono">{officialPortalUrl}</span>.
              </p>
            </div>
          </div>

          <FloatingActionButton
            label="Publicar na Vitrina"
            shortLabel="Publicar"
            onClick={openNewNoticeModal}
            environment="hr"
          />

          {notices.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center">
              <Megaphone className="w-9 h-9 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">
                A Vitrina ainda não tem comunicados
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Publique circulares, avisos de feriados, políticas internas ou importe directamente
                um comunicado já emitido no menu Emissão de Documentos.
              </p>
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative min-w-[180px] flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={noticeSearch}
                      onChange={(e) => setNoticeSearch(e.target.value)}
                      placeholder="Pesquisar comunicados na vitrina..."
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                    />
                  </div>
                  <select
                    value={noticeCatFilter}
                    onChange={(e) =>
                      setNoticeCatFilter(e.target.value as 'todos' | WorkerVitrinaCategory)
                    }
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="todos">Todas as categorias</option>
                    {(Object.keys(WORKER_VITRINA_CATEGORY_LABELS) as WorkerVitrinaCategory[]).map(
                      (cat) => (
                        <option key={cat} value={cat}>
                          {WORKER_VITRINA_CATEGORY_LABELS[cat]}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    value={noticeStatusFilter}
                    onChange={(e) =>
                      setNoticeStatusFilter(e.target.value as 'todos' | 'published' | 'draft')
                    }
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="todos">Todos os estados</option>
                    <option value="published">Publicados</option>
                    <option value="draft">Rascunhos</option>
                  </select>
                  <DateRangeFilter
                    label="Data:"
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
                <select
                  value={noticeSort}
                  onChange={(e) => setNoticeSort(e.target.value as 'recent' | 'oldest' | 'title')}
                  aria-label="Ordenar comunicados"
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="recent">Ordenar: Mais recentes (fixados)</option>
                  <option value="oldest">Ordenar: Mais antigos</option>
                  <option value="title">Ordenar: Título (A→Z)</option>
                </select>
              </div>

              {filteredNotices.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl py-10 px-6 text-center text-xs text-slate-500">
                  Nenhum comunicado corresponde aos filtros aplicados.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredNotices.map((notice) => (
                <div
                  key={notice.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-blue-900">
                        {WORKER_VITRINA_CATEGORY_LABELS[notice.category]}
                        {notice.pinned ? ' · Fixado no topo' : ''}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          notice.published ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {notice.published ? 'Publicado' : 'Rascunho'}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{notice.title}</h3>
                    {notice.body && (
                      <div className="max-h-36 overflow-hidden">
                        <FormattedRichText content={notice.body} compact />
                      </div>
                    )}
                    {notice.attachmentUrl && (
                      <div className="pt-1">
                        <PdfDocumentPreview
                          vitrinaKey={notice.vitrinaKey}
                          url={notice.attachmentUrl}
                          fileName={notice.attachmentName || `${notice.title}.pdf`}
                          defaultExpanded={false}
                          heightClass="h-[380px]"
                        />
                      </div>
                    )}
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono text-[11px] tabular-nums">
                      {formatDateTimeShort(notice.publishedAtIso)} · {notice.authorName}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateVitrinaNotice(notice, { pinned: !notice.pinned })}
                        title={notice.pinned ? 'Desafixar' : 'Fixar no topo'}
                        className={`p-1.5 rounded-md hover:bg-slate-100 ${
                          notice.pinned ? 'text-blue-900' : 'text-slate-400'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditNoticeModal(notice)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteNoticeTarget(notice)}
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                        title="Eliminar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 4: DOCUMENTOS PESSOAIS CARREGADOS */}
      {activeTab === 'personalDocs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Documentos Pessoais Enviados pelos Trabalhadores
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  BI, NIF, INSS, atestados médicos, justificativos de faltas e certificados carregados
                  pelo trabalhador.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(['activos', 'pendente', 'validado', 'rejeitado', 'arquivados', 'todos'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setPdocFilter(st);
                      setShowAllPdocs(false);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      pdocFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'activos'
                      ? 'Activos'
                      : st === 'arquivados'
                      ? `Arquivo${archivedPdocsCount > 0 ? ` (${archivedPdocsCount})` : ''}`
                      : st === 'todos'
                      ? 'Todos'
                      : st === 'pendente'
                      ? 'Pendentes'
                      : st === 'validado'
                      ? 'Validados'
                      : 'Rejeitados'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pdocSearch}
                  onChange={(e) => setPdocSearch(e.target.value)}
                  placeholder="Pesquisar trabalhador, título ou ficheiro..."
                  className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                />
              </div>
              <select
                value={pdocCatFilter}
                onChange={(e) => setPdocCatFilter(e.target.value)}
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="todos">Todas as categorias</option>
                {Object.entries(WORKER_PERSONAL_DOC_CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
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
          </div>

          {filteredPersonalDocs.length === 0 ? (
            <div className="py-14 px-6 text-center max-w-md mx-auto">
              <FolderOpen className="w-9 h-9 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">
                Sem documentos pessoais nesta vista
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Os ficheiros carregados pelos trabalhadores no separador Documentos Pessoais surgem
                aqui para validação do RH.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <SortableTh
                      label="Trabalhador"
                      sortKey="worker"
                      activeKey={pdocSort.key}
                      direction={pdocSort.dir}
                      onSort={(k) => setPdocSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-4"
                    />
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
                      className="py-3 px-4 whitespace-nowrap"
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
                      label="Estado"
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
                  {displayedPersonalDocs.map((docItem) => (
                    <tr key={docItem.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{docItem.employeeName}</p>
                        <p className="text-xs font-mono text-slate-500">{docItem.employeeMec}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-xs font-semibold text-blue-900">
                          {WORKER_PERSONAL_DOC_CATEGORY_LABELS[docItem.category]}
                        </p>
                        <p className="text-sm text-slate-800 font-medium">{docItem.title}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p className="truncate max-w-[180px]">{docItem.fileName}</p>
                        <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {Math.max(1, Math.round(docItem.fileSizeBytes / 1024))} KB
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTimeShort(docItem.uploadedAtIso)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                        <div className="space-y-0.5">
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
                              : 'Pendente'}
                          </span>
                          {docItem.forwardedToEmployeeFile && (
                            <p className="text-[10.5px] font-medium text-blue-800">
                              Na Ficha do Trabalhador
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              triggerDataUrlDownload(docItem.fileDataUrl, docItem.fileName)
                            }
                            title="Descarregar ficheiro"
                            className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={forwardingDocId === docItem.id}
                            onClick={() => void handleForwardDocToEmployeeFile(docItem)}
                            title={
                              docItem.forwardedToEmployeeFile
                                ? 'Actualizar anexo na Ficha do Trabalhador'
                                : 'Encaminhar para a Ficha do Trabalhador'
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-50 ${
                              docItem.forwardedToEmployeeFile
                                ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                                : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {forwardingDocId === docItem.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FileCheck2 className="w-3.5 h-3.5" />
                            )}
                            {docItem.forwardedToEmployeeFile ? 'Na Ficha' : 'Encaminhar p/ Ficha'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewDoc(docItem);
                              setReviewNote(docItem.reviewNote || '');
                              setForwardCategory(
                                mapPersonalDocCategoryToEmployeeAttachment(docItem.category)
                              );
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
                          >
                            Rever
                          </button>
                          <button
                            type="button"
                            disabled={pdocBusyId === docItem.id}
                            onClick={() => void handleToggleArchivePersonalDoc(docItem)}
                            title={docItem.archived ? 'Restaurar do Arquivo' : 'Arquivar documento pessoal'}
                            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md disabled:opacity-50"
                          >
                            {pdocBusyId === docItem.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : docItem.archived ? (
                              <ArchiveRestore className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredPersonalDocs.length > 10 && !pdocSearch.trim() && (
                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    A exibir{' '}
                    <strong>
                      {showAllPdocs ? filteredPersonalDocs.length : Math.min(10, filteredPersonalDocs.length)}
                    </strong>{' '}
                    de <strong>{filteredPersonalDocs.length}</strong> documento(s) (10 mais recentes por padrão)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllPdocs((prev) => !prev)}
                    className="px-3 py-1 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    {showAllPdocs
                      ? 'Mostrar apenas 10 mais recentes'
                      : `Ver todos (${filteredPersonalDocs.length})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4A: ACTIVIDADES LABORAIS & EXTRA-LABORAIS */}
      {activeTab === 'activities' && (
        <WorkerActivitiesHrTab
          workspaceOwnerId={workspaceOwnerId}
          vitrinaKey={vitrinaKey}
          ensureVitrinaKey={async () => {
            const key = vitrinaKey || (await ensureCompanyVitrinaKey(workspaceOwnerId, company));
            setVitrinaKey(key);
            return key;
          }}
          activities={activities}
          rsvps={activityRsvps}
          departments={uniqueDepartments}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          onNotifyToast={onNotifyToast}
        />
      )}

      {/* TAB 4A-BIS: RASTREIO DE EFEMÉRIDES & PROPOSTAS DE MURAL / ACTIVIDADES */}
      {activeTab === 'ephemerides' && (
        <WorkerEphemeridesSection
          workspaceOwnerId={workspaceOwnerId}
          vitrinaKey={vitrinaKey}
          onResolveVitrinaKey={setVitrinaKey}
          company={company}
          employees={employees}
          ephemerisDefinitions={ephemerisDefinitions}
          ephemerisActions={ephemerisActions}
          muralPosts={muralPosts}
          activities={activities}
          departments={uniqueDepartments}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          onNavigateTab={(tab) => setActiveTab(tab)}
          onNotifyToast={onNotifyToast}
        />
      )}

      {/* TAB 4A-TER: PARABÉNS & ANIVERSÁRIOS AUTOMÁTICOS */}
      {activeTab === 'congratulations' && (
        <WorkerCongratulationsSection
          workspaceOwnerId={workspaceOwnerId}
          company={company}
          employees={employees}
          congratsConfig={congratsConfig}
          congratsLogs={congratsLogs}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          onNotifyToast={onNotifyToast}
        />
      )}

      {/* TAB 4B: SUGESTÕES & RECLAMAÇÕES */}
      {activeTab === 'feedback' && (
        <WorkerFeedbackHrTab
          feedbacks={feedbacks}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          onNotifyToast={onNotifyToast}
        />
      )}

      {/* TAB 4B-BIS: SUPORTE TÉCNICO DOS TRABALHADORES (NÍVEL 1 → ESCALÁVEL AO FORNECEDOR) */}
      {activeTab === 'support' && (
        <WorkerSupportHrTab
          workspaceOwnerId={workspaceOwnerId}
          companyName={company?.companyName || 'Empresa'}
          planName={planName}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          tickets={workerSupportTickets}
          linkedSupplierTickets={clientSupportTickets}
          onOpenSupplierTicket={onOpenSupplierTicket}
          onNotifyToast={onNotifyToast}
        />
      )}

      {/* TAB 4C: MURAL CORPORATIVO */}
      {activeTab === 'mural' && vitrinaKey && (
        <WorkerMuralHrTab
          ownerId={workspaceOwnerId}
          vitrinaKey={vitrinaKey}
          companyName={company?.companyName || 'Empresa'}
          authorName={currentUserName}
          authorEmail={currentUserEmail}
          departments={Array.from(
            new Set(employees.map((e) => (e.department || '').trim()).filter(Boolean))
          ).sort()}
          posts={muralPosts}
          reactions={muralReactions}
          comments={muralComments}
          onNotice={(msg) =>
            onNotifyToast?.({ title: 'Mural Corporativo', body: msg, tone: 'success' })
          }
          onError={(msg) => setPageError(msg)}
        />
      )}

      {/* TAB 4C2: GAMIFICAÇÃO & CLASSIFICAÇÃO INTERLIGADA */}
      {activeTab === 'gamificacao' && (
        <WorkerGamificationHrTab
          items={gamificationItems}
          gamificationEnabled={portalConfig?.gamificationEnabled !== false}
          showLeaderboard={portalConfig?.gamificationShowLeaderboard !== false}
          syncing={gamificationSyncing}
          lastSyncIso={gamificationLastSyncIso}
          onSyncNow={() => runGamificationSync(true)}
          onToggleSetting={handleToggleGamificationConfig}
          salesTargets={salesTargets}
          employees={employees}
          workerPortals={workerPortals}
          ownerId={workspaceOwnerId}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          canPermanentlyDelete={canPermanentlyDelete}
          onNotice={(msg) =>
            onNotifyToast?.({ title: 'Gamificação & Metas', body: msg, tone: 'success' })
          }
          onError={(msg) => setPageError(msg)}
        />
      )}

      {/* TAB 4D: CONFIGURAÇÃO DO PORTAL & LEXINA DO TRABALHADOR */}
      {activeTab === 'portalConfig' && vitrinaKey && (
        <WorkerPortalConfigSection
          ownerId={workspaceOwnerId}
          vitrinaKey={vitrinaKey}
          companyName={company?.companyName || 'Empresa'}
          companyTheme={companyTheme}
          onChangeCompanyTheme={onChangeCompanyTheme}
          portalConfig={
            portalConfig || {
              ...buildDefaultWorkerPortalConfig(workspaceOwnerId, vitrinaKey),
              themeMode: companyTheme.mode,
              themeAccent: companyTheme.accent,
              themeSeasonalAuto: Boolean(companyTheme.seasonalAuto),
              lexinaAvatarUrl: company?.lexinaAvatarDataUrl || '',
            }
          }
          companyLexinaAvatarUrl={company?.lexinaAvatarDataUrl || ''}
          onNotice={(msg) =>
            onNotifyToast?.({ title: 'Portal do Trabalhador', body: msg, tone: 'success' })
          }
          onError={(msg) => setPageError(msg)}
        />
      )}

      {/* TAB 5: ACTUALIZAÇÕES DE DADOS & ACESSOS */}
      {activeTab === 'profiles' && (
        <div className="space-y-6">
          {pendingProfileUpdates.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-amber-50/70 border-b border-amber-200">
                <h2 className="text-xs font-semibold text-amber-900">
                  Actualizações de Dados Pessoais Pendentes de Aprovação ({pendingProfileUpdates.length})
                </h2>
              </div>
              <div className="divide-y divide-slate-200">
                {pendingProfileUpdates.map((portal) => {
                  const upd = portal.pendingProfileUpdate!;
                  const isBusy = profileBusyId === portal.id;
                  return (
                    <div
                      key={portal.id}
                      className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-2 flex-1">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {portal.fullName}{' '}
                            <span className="font-mono text-xs text-slate-500">
                              ({portal.mecNumber})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Submetido em {formatDateTimeShort(upd.requestedAtIso)}
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                          <div>
                            <span className="text-slate-500">Telefone:</span>{' '}
                            <strong className="font-mono text-slate-900">{upd.phone || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">E-mail:</span>{' '}
                            <strong className="text-slate-900">{upd.email || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Estado Civil:</span>{' '}
                            <strong className="text-slate-900">{upd.maritalStatus}</strong>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-slate-500">Morada:</span>{' '}
                            <strong className="text-slate-900">{upd.address || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Emergência:</span>{' '}
                            <strong className="text-slate-900">
                              {upd.emergencyContact || '—'}
                            </strong>
                          </div>
                          {upd.note && (
                            <div className="sm:col-span-3 pt-1 border-t border-slate-200 text-slate-600">
                              Nota: {upd.note}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolveProfile(portal, false)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Rejeitar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolveProfile(portal, true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          Aprovar e Actualizar Ficha
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Acessos Emitidos ao Portal do Trabalhador
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Consulte o último acesso de cada trabalhador ou redefina credenciais.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={profileSearch}
                    onChange={(e) => setProfileSearch(e.target.value)}
                    placeholder="Filtrar trabalhador..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {uniqueDepartments.length > 0 && (
                  <select
                    value={profileDeptFilter}
                    onChange={(e) => setProfileDeptFilter(e.target.value)}
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="todos">Todos os departamentos</option>
                    {uniqueDepartments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={profileStatusFilter}
                  onChange={(e) =>
                    setProfileStatusFilter(e.target.value as 'todos' | 'activo' | 'suspenso')
                  }
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="todos">Todos os estados</option>
                  <option value="activo">Activos</option>
                  <option value="suspenso">Suspensos</option>
                </select>
                <DateRangeFilter
                  label="Último acesso:"
                  from={profileDateFrom}
                  to={profileDateTo}
                  onFromChange={setProfileDateFrom}
                  onToChange={setProfileDateTo}
                  onClear={() => {
                    setProfileDateFrom('');
                    setProfileDateTo('');
                  }}
                />
              </div>
            </div>

            {filteredPortals.length === 0 ? (
              <div className="py-12 px-6 text-center text-xs text-slate-500">
                Ainda não foram geradas credenciais. Aceda a <strong>Dados dos Trabalhadores</strong>{' '}
                para gerar credenciais individuais ou em massa.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <SortableTh
                        label="Nº MEC"
                        sortKey="mec"
                        activeKey={profileSort.key}
                        direction={profileSort.dir}
                        onSort={(k) => setProfileSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label="Trabalhador"
                        sortKey="name"
                        activeKey={profileSort.key}
                        direction={profileSort.dir}
                        onSort={(k) => setProfileSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label="Departamento"
                        sortKey="dept"
                        activeKey={profileSort.key}
                        direction={profileSort.dir}
                        onSort={(k) => setProfileSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label="Último Acesso"
                        sortKey="lastLogin"
                        activeKey={profileSort.key}
                        direction={profileSort.dir}
                        onSort={(k) => setProfileSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label="Estado"
                        sortKey="status"
                        activeKey={profileSort.key}
                        direction={profileSort.dir}
                        onSort={(k) => setProfileSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <th className="py-3 px-4 text-right whitespace-nowrap">Credencial</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredPortals.map((portal) => {
                      const emp = employeeById.get(portal.employeeId) || null;
                      return (
                        <tr key={portal.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700">
                            {portal.mecNumber}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{portal.fullName}</p>
                            <p className="text-xs text-slate-500">{portal.email || portal.phone || '—'}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {portal.department || '—'}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                            {portal.lastLoginAtIso ? formatDateTimeShort(portal.lastLoginAtIso) : 'Nunca acedeu'}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                            <span className={portal.active ? 'text-emerald-700' : 'text-amber-700'}>
                              {portal.active ? 'Activo' : 'Suspenso'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {emp && (
                              <button
                                type="button"
                                onClick={() => setCredEmployee(emp)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                Gerir
                              </button>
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
            </div>
          </div>
        );
      })()}

      {/* MODAL: ATENDER SOLICITAÇÃO */}
      <Modal
        open={Boolean(activeRequest)}
        onClose={() => setActiveRequest(null)}
        title={
          activeRequest?.deletedAtIso
            ? 'Registo de Solicitação Apagada'
            : 'Atender Solicitação do Trabalhador'
        }
        subtitle={
          activeRequest ? `${activeRequest.employeeName} · MEC ${activeRequest.employeeMec}` : ''
        }
        size="xl"
        footer={
          activeRequest?.deletedAtIso ? (
            <button
              type="button"
              onClick={() => setActiveRequest(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Fechar
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveRequest(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="respond-request-form"
                disabled={respSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
              >
                {respSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Guardar e Enviar ao Trabalhador
              </button>
            </>
          )
        }
      >
        {activeRequest && (
          <form id="respond-request-form" onSubmit={handleSaveRequestResponse} className="space-y-4">
            {respError && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{respError}</span>
              </div>
            )}

            <DeletionAuditCallout
              deletedAtIso={activeRequest.deletedAtIso}
              deletedByName={activeRequest.deletedByName}
              deletedByRole={activeRequest.deletedByRole}
              deletionReason={activeRequest.deletionReason}
              itemLabel="Solicitação"
            />

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-blue-900">
                  {WORKER_REQUEST_TYPE_CATALOG.find((t) => t.id === activeRequest.requestType)
                    ?.label || activeRequest.requestType}
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  {formatDateTimeShort(activeRequest.createdAtIso)}
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-900">{activeRequest.subject}</p>
              {activeRequest.referencePeriod && (
                <p className="text-xs text-slate-600">
                  Período solicitado: <strong>{activeRequest.referencePeriod}</strong>
                </p>
              )}
              {activeRequest.details && (
                <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed pt-1">
                  {activeRequest.details}
                </p>
              )}
              {activeRequest.hrResponseNote && (
                <p className="text-xs text-slate-700 pt-1 border-t border-slate-200">
                  <strong>Nota anterior de RH:</strong> {activeRequest.hrResponseNote}
                </p>
              )}
            </div>

            {!activeRequest.deletedAtIso && (
              <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Novo Estado do Pedido
                </label>
                <select
                  value={respStatus}
                  onChange={(e) =>
                    setRespStatus(e.target.value as 'em_tratamento' | 'concluido' | 'recusado')
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  <option value="concluido">Concluído (Atendido)</option>
                  <option value="em_tratamento">Em Tratamento</option>
                  <option value="recusado">Recusado</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Categoria do Documento de Resposta
                </label>
                <select
                  value={respDocCategory}
                  onChange={(e) => setRespDocCategory(e.target.value as WorkerDeliveryCategory)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {(Object.keys(WORKER_DELIVERY_CATEGORY_LABELS) as WorkerDeliveryCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {WORKER_DELIVERY_CATEGORY_LABELS[cat]}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mensagem de Resposta dos Recursos Humanos
              </label>
              <textarea
                rows={2}
                value={respNote}
                onChange={(e) => setRespNote(e.target.value)}
                placeholder="Ex.: Declaração emitida e disponível para transferência em PDF A4..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            {respStatus === 'concluido' && (
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Emitir / Anexar Documento Oficial de Resposta
                  </p>
                  <button
                    type="button"
                    onClick={handleAutoDraftRequestDoc}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Gerar Minuta Oficial (1 Clique)
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Título do Documento
                  </label>
                  <input
                    type="text"
                    value={respDocTitle}
                    onChange={(e) => setRespDocTitle(e.target.value)}
                    placeholder="Ex.: Declaração de Trabalho — Nome do Trabalhador"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Texto Oficial (o trabalhador poderá descarregar em PDF A4 timbrado)
                  </label>
                  <textarea
                    rows={7}
                    value={respDocContent}
                    onChange={(e) => setRespDocContent(e.target.value)}
                    placeholder="Clique em 'Gerar Minuta Oficial' ou redija aqui o texto do documento..."
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      ref={respFileRef}
                      type="file"
                      accept=".pdf,image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handlePickFile(e.target.files?.[0], setRespAttachment, setRespError)
                      }
                    />
                    <button
                      type="button"
                      onClick={() => respFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      {respAttachment ? respAttachment.fileName : 'Anexar PDF / Imagem (até 380 KB)'}
                    </button>
                    {respAttachment && (
                      <button
                        type="button"
                        onClick={() => setRespAttachment(null)}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={respRequiresAck}
                      onChange={(e) => setRespRequiresAck(e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Exigir confirmação de recepção
                  </label>
                </div>
              </div>
            )}
              </>
            )}
          </form>
        )}
      </Modal>

      {/* MODAL: ENVIAR DOCUMENTO DIRECTO AO TRABALHADOR */}
      <Modal
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        title="Enviar Documento Oficial ao Trabalhador"
        subtitle="Entregue advertências, peças de processos disciplinares, recibos ou declarações directamente no portal"
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSendOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="send-doc-worker-form"
              disabled={sendSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {sendSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Enviar para o Portal do Trabalhador
            </button>
          </>
        }
      >
        <form id="send-doc-worker-form" onSubmit={handleSendDirectDocument} className="space-y-4">
          {sendError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{sendError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Trabalhador Destinatário
            </label>
            <select
              value={sendEmployeeId}
              onChange={(e) => {
                setSendEmployeeId(e.target.value);
                setSendSelectedWarningId('');
                setSendSelectedProcessId('');
                setSendSelectedHrDocId('');
                setSendSelectedSettlementId('');
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
            >
              <option value="">Seleccione um trabalhador...</option>
              {employees
                .filter((emp) => emp.status !== 'Cessado')
                .map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} — MEC {emp.mecNumber} ({emp.department || 'Sem Dept.'})
                    {portalByEmployeeId.has(emp.id) ? '' : ' [Portal será criado automaticamente]'}
                  </option>
                ))}
            </select>
          </div>

          {/* Source Picker */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">Origem do Documento</label>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
              {(
                [
                  { id: 'warning', label: 'Advertência Escrita' },
                  { id: 'disciplinary', label: 'Processo Disciplinar' },
                  { id: 'hr_document', label: 'Emissão de Documentos' },
                  { id: 'settlement', label: 'Fecho de Contas' },
                  { id: 'manual', label: 'Recibo / Anexo / Livre' },
                  { id: 'other', label: 'Outra' },
                ] as const
              ).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => setSendSource(src.id)}
                  className={`px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded-lg border transition-colors text-center leading-tight whitespace-normal sm:whitespace-nowrap ${
                    sendSource === src.id
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>
          </div>

          {sendSource === 'other' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Especifique a Origem do Documento *
              </label>
              <input
                type="text"
                value={sendCustomOrigin}
                onChange={(e) => setSendCustomOrigin(e.target.value)}
                maxLength={120}
                placeholder="Ex.: Avaliação de Desempenho, Aditamento Contratual, Seguro de Saúde..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              />
            </div>
          )}

          {/* Contextual Source Selector */}
          {sendSource === 'warning' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Seleccionar Advertência do Trabalhador ({workerWarningsForSelected.length})
              </label>
              <select
                value={sendSelectedWarningId}
                onChange={(e) => applyWarningSource(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Escolha uma advertência...</option>
                {workerWarningsForSelected.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.templateType} ({formatDatePt(w.issuedDate)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {sendSource === 'disciplinary' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Processo Disciplinar ({workerProcessesForSelected.length})
                </label>
                <select
                  value={sendSelectedProcessId}
                  onChange={(e) => applyProcessPhaseSource(e.target.value, sendSelectedPdPhase)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Escolha um processo...</option>
                  {workerProcessesForSelected.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.infractionCategory} ({p.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Documento / Peça Processual
                </label>
                <select
                  value={sendSelectedPdPhase}
                  onChange={(e) =>
                    applyProcessPhaseSource(
                      sendSelectedProcessId,
                      e.target.value as typeof PD_PHASE_DOCS[number]['key']
                    )
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {PD_PHASE_DOCS.map((ph) => (
                    <option key={ph.key} value={ph.key}>
                      {ph.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {sendSource === 'hr_document' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Documento Emitido ({workerHrDocsForSelected.length})
              </label>
              <select
                value={sendSelectedHrDocId}
                onChange={(e) => applyHrDocSource(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Escolha um documento de RH...</option>
                {workerHrDocsForSelected.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.title} ({formatDatePt(d.issueDate)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {sendSource === 'settlement' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fecho de Contas ({workerSettlementsForSelected.length})
              </label>
              <select
                value={sendSelectedSettlementId}
                onChange={(e) => applySettlementSource(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Escolha um fecho de contas...</option>
                {workerSettlementsForSelected.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatSettlementReason(s.cessationReason)} ({formatDatePt(s.cessationDate)}) —{' '}
                    {formatCurrencyAOA(s.totalGross)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
              <select
                value={sendCategory}
                onChange={(e) => setSendCategory(e.target.value as WorkerDeliveryCategory)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(WORKER_DELIVERY_CATEGORY_LABELS) as WorkerDeliveryCategory[]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {WORKER_DELIVERY_CATEGORY_LABELS[cat]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título do Documento *
              </label>
              <input
                type="text"
                required
                value={sendTitle}
                onChange={(e) => setSendTitle(e.target.value)}
                placeholder="Ex.: Recibo de Vencimento — Janeiro 2026"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Código / Referência
              </label>
              <input
                type="text"
                value={sendCode}
                onChange={(e) => setSendCode(e.target.value)}
                placeholder="Ex.: ADV-014 / REC-2026-01"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nota / Resumo para o Trabalhador
              </label>
              <input
                type="text"
                value={sendSummary}
                onChange={(e) => setSendSummary(e.target.value)}
                placeholder="Breve descrição ou instrução de leitura..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Conteúdo Oficial do Documento (exportável em PDF A4 pelo trabalhador)
            </label>
            <textarea
              rows={6}
              value={sendContent}
              onChange={(e) => setSendContent(e.target.value)}
              placeholder="Texto completo do documento (opcional se anexar ficheiro PDF/imagem abaixo)..."
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <input
                ref={sendFileRef}
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) =>
                  handlePickFile(e.target.files?.[0], setSendAttachment, setSendError)
                }
              />
              <button
                type="button"
                onClick={() => sendFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                {sendAttachment ? sendAttachment.fileName : 'Anexar PDF / Imagem (até 380 KB)'}
              </button>
              {sendAttachment && (
                <button
                  type="button"
                  onClick={() => setSendAttachment(null)}
                  className="text-xs text-rose-600 hover:underline"
                >
                  Remover anexo
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sendRequiresAck}
                onChange={(e) => setSendRequiresAck(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              Exigir confirmação de recepção pelo trabalhador
            </label>
          </div>
        </form>
      </Modal>

      {/* MODAL: VITRINA NOTICE */}
      <Modal
        open={noticeModalOpen}
        onClose={() => setNoticeModalOpen(false)}
        title={editingNotice ? 'Editar Publicação na Vitrina' : 'Nova Publicação na Vitrina'}
        subtitle="Comunicados e avisos públicos visíveis a toda a equipa no Portal do Trabalhador"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNoticeModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="vitrina-notice-form"
              disabled={noticeSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {noticeSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Megaphone className="w-3.5 h-3.5" />
              )}
              {noticeUploadLabel || (editingNotice ? 'Guardar Alterações' : 'Publicar na Vitrina')}
            </button>
          </>
        }
      >
        <form id="vitrina-notice-form" onSubmit={handleSaveVitrinaNotice} className="space-y-4">
          {noticeError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {noticeError}
            </div>
          )}

          {!editingNotice && hrComunicadosForVitrina.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Importar Comunicado / Circular já emitido (Opcional)
              </label>
              <select
                value={noticeSourceHrId}
                onChange={(e) => {
                  const id = e.target.value;
                  setNoticeSourceHrId(id);
                  const found = hrComunicadosForVitrina.find((d) => d.id === id);
                  if (found) {
                    setNoticeTitle(found.title);
                    setNoticeBody(found.content);
                    setNoticeCategory(
                      found.docType.toLowerCase().includes('circular') ? 'circular' : 'comunicado'
                    );
                  }
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Redigir novo comunicado manualmente...</option>
                {hrComunicadosForVitrina.map((docItem) => (
                  <option key={docItem.id} value={docItem.id}>
                    {docItem.code} — {docItem.title} ({formatDatePt(docItem.issueDate)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
              <select
                value={noticeCategory}
                onChange={(e) => setNoticeCategory(e.target.value as WorkerVitrinaCategory)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(WORKER_VITRINA_CATEGORY_LABELS) as WorkerVitrinaCategory[]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {WORKER_VITRINA_CATEGORY_LABELS[cat]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Título *</label>
              <input
                type="text"
                required
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                placeholder="Ex.: Calendário de Feriados e Horário Especial"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Conteúdo (Formatável e Ajustável) {noticeAttachment ? '(opcional se houver PDF)' : '*'}
            </label>
            <RichTextEditor
              value={noticeBody}
              onChange={setNoticeBody}
              rows={7}
              maxLength={20000}
              placeholder="Escreva e formate o comunicado público para toda a empresa..."
            />
          </div>

          {/* PDF Comunicado Attachment (up to 8 MB, full document preview in Worker Portal) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-700">
                  Anexar Comunicado Oficial em PDF (opcional)
                </p>
                <p className="text-[11px] text-slate-500">
                  Até 8 MB · O trabalhador terá pré-visualização do documento completo no Portal.
                </p>
              </div>
              <input
                ref={noticePdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  e.target.value = '';
                  void handlePickNoticePdf(picked);
                }}
              />
              <button
                type="button"
                onClick={() => noticePdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                {noticeAttachment ? 'Substituir PDF' : 'Anexar Comunicado PDF'}
              </button>
            </div>

            {noticeAttachment && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white border border-slate-200">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {noticeAttachment.fileName}
                    </p>
                    {noticeAttachment.sizeBytes ? (
                      <p className="text-[11px] text-slate-500">
                        {noticeAttachment.sizeBytes >= 1024 * 1024
                          ? `${(noticeAttachment.sizeBytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
                          : `${Math.max(1, Math.round(noticeAttachment.sizeBytes / 1024))} KB`}{' '}
                        · PDF pronto para pré-visualização completa
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500">PDF anexado ao comunicado</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearNoticeAttachment}
                  className="text-xs font-semibold text-rose-600 hover:underline shrink-0"
                >
                  Remover
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noticePinned}
                  onChange={(e) => setNoticePinned(e.target.checked)}
                  className="rounded border-slate-300 text-blue-900"
                />
                Fixar no topo da Vitrina
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noticePublished}
                  onChange={(e) => setNoticePublished(e.target.checked)}
                  className="rounded border-slate-300 text-blue-900"
                />
                Visível aos trabalhadores
              </label>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-500">Válido até (opcional):</label>
              <input
                type="date"
                value={noticeExpires}
                onChange={(e) => setNoticeExpires(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* MODAL: PREVIEW DELIVERY */}
      <Modal
        open={Boolean(previewDelivery)}
        onClose={() => setPreviewDelivery(null)}
        title={previewDelivery?.title || ''}
        subtitle={
          previewDelivery
            ? `${previewDelivery.employeeName} · MEC ${previewDelivery.employeeMec} · ${formatDateTimeShort(
                previewDelivery.sentAtIso
              )}`
            : ''
        }
        size="lg"
        footer={
          previewDelivery ? (
            <div className="w-full flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {previewDelivery.documentContent && (
                  <button
                    type="button"
                    onClick={() => handleDownloadDeliveryPdf(previewDelivery)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Baixar PDF A4
                  </button>
                )}
                {previewDelivery.attachmentDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerDataUrlDownload(
                        previewDelivery.attachmentDataUrl,
                        previewDelivery.attachmentName || 'anexo.pdf'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    Baixar Anexo ({previewDelivery.attachmentName})
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewDelivery(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Fechar
              </button>
            </div>
          ) : null
        }
      >
        {previewDelivery && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <p className="text-slate-500">Categoria</p>
                <p className="font-semibold text-slate-900">
                  {WORKER_DELIVERY_CATEGORY_LABELS[previewDelivery.category]}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Estado de Recepção</p>
                <p className={`font-semibold ${DELIVERY_STATUS_META[previewDelivery.status].colorClass}`}>
                  {DELIVERY_STATUS_META[previewDelivery.status].label}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Enviado por</p>
                <p className="font-medium text-slate-900">{previewDelivery.sentByName}</p>
              </div>
            </div>
            {previewDelivery.documentContent && (
              <WorkerDeliverySheetPreview
                delivery={previewDelivery}
                company={company}
                maxHeightClass="max-h-[56vh]"
              />
            )}
            {previewDelivery.attachmentDataUrl &&
              previewDelivery.attachmentMime.startsWith('image/') && (
                <img
                  src={previewDelivery.attachmentDataUrl}
                  alt={previewDelivery.attachmentName}
                  className="max-h-96 rounded-xl border border-slate-200 mx-auto"
                />
              )}
          </div>
        )}
      </Modal>

      {/* MODAL: REVIEW PERSONAL DOC */}
      <Modal
        open={Boolean(reviewDoc)}
        onClose={() => setReviewDoc(null)}
        title="Validar Documento Pessoal"
        subtitle={reviewDoc ? `${reviewDoc.employeeName} · MEC ${reviewDoc.employeeMec}` : ''}
        size="lg"
        footer={
          reviewDoc ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerDataUrlDownload(reviewDoc.fileDataUrl, reviewDoc.fileName)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descarregar
                </button>
                <button
                  type="button"
                  disabled={forwardingDocId === reviewDoc.id}
                  onClick={() =>
                    void handleForwardDocToEmployeeFile(reviewDoc, forwardCategory)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg disabled:opacity-50"
                >
                  {forwardingDocId === reviewDoc.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileCheck2 className="w-3.5 h-3.5" />
                  )}
                  {reviewDoc.forwardedToEmployeeFile
                    ? 'Reencaminhar para Ficha'
                    : 'Encaminhar para Ficha'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={reviewSaving}
                  onClick={() => handleReviewDocAction('rejeitado')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg"
                >
                  <X className="w-3.5 h-3.5" />
                  Rejeitar
                </button>
                <button
                  type="button"
                  disabled={reviewSaving}
                  onClick={() => handleReviewDocAction('validado')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  {reviewSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Validar Documento
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {reviewDoc && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p className="font-semibold text-blue-900">
                {WORKER_PERSONAL_DOC_CATEGORY_LABELS[reviewDoc.category]}
              </p>
              <p className="text-sm font-semibold text-slate-900">{reviewDoc.title}</p>
              {reviewDoc.notes && <p className="text-slate-600">{reviewDoc.notes}</p>}
              <p className="font-mono text-[11px] text-slate-500">
                {reviewDoc.fileName} · {Math.max(1, Math.round(reviewDoc.fileSizeBytes / 1024))} KB
              </p>
              {reviewDoc.forwardedToEmployeeFile && (
                <p className="text-[11px] font-medium text-emerald-800 pt-1">
                  Encaminhado para a Ficha Individual do Trabalhador
                  {reviewDoc.forwardedAtIso
                    ? ` em ${formatDateTimeShort(reviewDoc.forwardedAtIso)}`
                    : ''}
                  {reviewDoc.forwardedByName ? ` por ${reviewDoc.forwardedByName}` : ''}.
                </p>
              )}
            </div>

            {reviewDoc.fileMime.startsWith('image/') ? (
              <div className="p-2 rounded-xl border border-slate-200 bg-slate-50 flex justify-center">
                <img
                  src={reviewDoc.fileDataUrl}
                  alt={reviewDoc.title}
                  className="max-h-80 rounded-lg object-contain"
                />
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileText className="w-6 h-6 text-blue-900" />
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900">{reviewDoc.fileName}</p>
                    <p className="text-slate-500">Documento PDF carregado pelo trabalhador</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerDataUrlDownload(reviewDoc.fileDataUrl, reviewDoc.fileName)}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 rounded-lg hover:bg-blue-100"
                >
                  Abrir / Baixar PDF
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Categoria ao Encaminhar para Ficha do Trabalhador
                </label>
                <select
                  value={forwardCategory}
                  onChange={(e) => setForwardCategory(e.target.value as EmployeeAttachmentCategory)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {Object.entries(EMPLOYEE_ATTACHMENT_CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observação de Validação (visível para o trabalhador)
                </label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Ex.: Documento validado e arquivado na ficha individual / Foto ilegível..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
            </div>
          </div>
        )}
      </Modal>

      <WorkerCredentialModal
        open={Boolean(credEmployee)}
        onClose={() => setCredEmployee(null)}
        workspaceOwnerId={workspaceOwnerId}
        company={company}
        employee={credEmployee}
        portal={credEmployee ? portalByEmployeeId.get(credEmployee.id) || null : null}
        platformDomain={platformDomain}
        onNotifyToast={onNotifyToast}
      />

      <ConfirmActionModal
        open={Boolean(deleteNoticeTarget)}
        onClose={() => {
          if (!deletingNotice) setDeleteNoticeTarget(null);
        }}
        title="Confirmar Eliminação de Aviso"
        message={
          <span>
            Tem a certeza que pretende eliminar o comunicado{' '}
            <strong>{deleteNoticeTarget?.title}</strong>?
          </span>
        }
        detail="O aviso será removido permanentemente da Vitrina de Avisos dos trabalhadores."
        busy={deletingNotice}
        onConfirm={async () => {
          if (!deleteNoticeTarget) return;
          setDeletingNotice(true);
          try {
            await deleteVitrinaNotice(deleteNoticeTarget);
            onNotifyToast?.({
              title: 'Aviso eliminado',
              body: `"${deleteNoticeTarget.title}" foi removido da Vitrina.`,
              tone: 'info',
            });
            setDeleteNoticeTarget(null);
          } catch (err) {
            onNotifyToast?.({
              title: 'Erro ao eliminar aviso',
              body: err instanceof Error ? err.message : 'Tente novamente.',
              tone: 'critical',
            });
          } finally {
            setDeletingNotice(false);
          }
        }}
      />

      {/* MODAL: EDITAR SOLICITAÇÃO */}
      <Modal
        open={Boolean(editingRequest)}
        onClose={() => {
          if (!editReqSaving) setEditingRequest(null);
        }}
        title="Editar Solicitação do Trabalhador"
        subtitle={
          editingRequest ? `${editingRequest.employeeName} · MEC ${editingRequest.employeeMec}` : ''
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={editReqSaving}
              onClick={() => setEditingRequest(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-edit-request-form"
              disabled={editReqSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {editReqSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Guardar Alterações
            </button>
          </>
        }
      >
        <form id="hr-edit-request-form" onSubmit={handleSaveRequestEdit} className="space-y-4">
          {editReqError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{editReqError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipo de Solicitação
              </label>
              <select
                value={editReqType}
                onChange={(e) => setEditReqType(e.target.value as WorkerRequestRecord['requestType'])}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {WORKER_REQUEST_TYPE_CATALOG.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {editReqType === 'pedido_transferencia'
                  ? 'Local / Departamento Pretendido & Data'
                  : 'Período de Referência'}
              </label>
              <input
                type="text"
                value={editReqPeriod}
                onChange={(e) => setEditReqPeriod(e.target.value)}
                placeholder={
                  editReqType === 'pedido_transferencia'
                    ? 'Ex.: Filial Benguela · A partir de 01/2027'
                    : 'Ex.: Março/2026 ou 15 a 30/08/2026'
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Assunto</label>
            <input
              type="text"
              required
              value={editReqSubject}
              onChange={(e) => setEditReqSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Detalhes / Justificação
            </label>
            <textarea
              rows={4}
              value={editReqDetails}
              onChange={(e) => setEditReqDetails(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Observação dos Recursos Humanos
            </label>
            <textarea
              rows={2}
              value={editReqHrNote}
              onChange={(e) => setEditReqHrNote(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>

      <ConfirmActionModal
        open={Boolean(deleteRequestTarget)}
        onClose={() => {
          if (!deletingRequest) setDeleteRequestTarget(null);
        }}
        title="Apagar Solicitação do Trabalhador"
        message={
          <span>
            Confirma que pretende apagar a solicitação{' '}
            <strong>{deleteRequestTarget?.subject}</strong> de{' '}
            <strong>{deleteRequestTarget?.employeeName}</strong>?
          </span>
        }
        detail="O registo e esta justificação obrigatória ficarão gravados tanto no painel de Recursos Humanos como no Portal do Trabalhador."
        confirmLabel="Confirmar Eliminação"
        busy={deletingRequest}
        requireReason
        reasonLabel="Justificação da Eliminação *"
        onConfirm={async (reason) => {
          if (!deleteRequestTarget) return;
          const cleanReason = (reason || '').trim();
          if (cleanReason.length < 5) return;
          setDeletingRequest(true);
          try {
            await softDeleteWorkerRequestByHr({
              request: deleteRequestTarget,
              deletionReason: cleanReason,
              deletedByName: currentUserName,
              deletedByEmail: currentUserEmail,
            });
            onNotifyToast?.({
              title: 'Solicitação apagada com registo',
              body: `O pedido de ${deleteRequestTarget.employeeName} ficou marcado como apagado com justificação.`,
              tone: 'info',
            });
            setDeleteRequestTarget(null);
          } catch (err) {
            onNotifyToast?.({
              title: 'Erro ao eliminar solicitação',
              body: err instanceof Error ? err.message : 'Tente novamente.',
              tone: 'critical',
            });
          } finally {
            setDeletingRequest(false);
          }
        }}
      />
    </div>
  );
});
