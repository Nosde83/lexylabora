import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  CLIENT_MENU_IDS,
  clampStr,
  type AttendanceRecord,
  type ClientMenuId,
  type CompanySettings,
  type ConvocationSignatureTicket,
  type DisciplinaryProcess,
  type DocumentSignatory,
  type Employee,
  type EmployeeAttachmentRecord,
  type FinalSettlementRecord,
  type HrDocumentRecord,
  type LegislationSource,
  type ProcessFollowUp,
  type SalesTargetRecord,
  type SensitiveApprovalRecord,
  type SupportTicket,
  type TeamMember,
  type UserSecuritySettings,
  type WarningRecord,
  type WarningSignatureTicket,
  type WorkerActivityRecord,
  type WorkerActivityRsvpRecord,
  type WorkerDeliveryRecord,
  type WorkerFeedbackRecord,
  type WorkerMuralComment,
  type WorkerMuralPost,
  type WorkerMuralReaction,
  type WorkerPersonalDocRecord,
  type WorkerPortalConfig,
  type WorkerPortalProfile,
  type WorkerRequestRecord,
  type WorkerSupportTicket,
  type WorkerTaskRecord,
  type WorkerVitrinaNotice,
  type WorkspaceBackupRecord,
  type WorkspaceBackupTriggerMode,
} from '../types';
import { defaultCompanySettings } from './lgtData';
import {
  ensureDriveFolder,
  getRootDriveFolderName,
  uploadBlobToDrive,
  type DriveUploadResult,
} from './googleDrive';
import {
  sanitizeHybridStorageConfig,
  writeLocalHybridStorageConfig,
  type HybridStorageConfig,
} from './hybridStorage';

export const AUTO_BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 horas (predefinido)
const MAX_FIRESTORE_BACKUP_PAYLOAD_BYTES = 580_000;

export type BackupCadenceHours = 3 | 6 | 12 | 24 | 0; // 0 = manual apenas
export type BackupRetentionLimit = 10 | 20 | 30;
export type RestoreCollectionKey =
  | 'companySettings'
  | 'teamMembers'
  | 'documentSignatories'
  | 'legislationSources'
  | 'employees'
  | 'employeeAttachments'
  | 'attendanceRecords'
  | 'warnings'
  | 'processes'
  | 'followUps'
  | 'hrDocuments'
  | 'settlements'
  | 'workerPortals'
  | 'workerTasks'
  | 'salesTargets'
  | 'ephemerides'
  | 'workerDeliveries'
  | 'vitrinaContent';

export interface BackupConfig {
  cadenceHours: BackupCadenceHours;
  maxRetainedBackups: BackupRetentionLimit;
  autoUploadToDrive: boolean;
  updatedAtIso: string;
  hybrid?: HybridStorageConfig;
}

export const DEFAULT_BACKUP_CONFIG: BackupConfig = {
  cadenceHours: 24,
  maxRetainedBackups: 10,
  autoUploadToDrive: false,
  updatedAtIso: '',
};

const BACKUP_CFG_LOCAL_PREFIX = 'lexlabora_backup_cfg_v1_';

export function parseBackupConfigJson(raw?: string | null): BackupConfig {
  if (!raw || typeof raw !== 'string') {
    return { ...DEFAULT_BACKUP_CONFIG };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<BackupConfig>;
    const cadenceHours: BackupCadenceHours =
      parsed.cadenceHours === 0 ||
      parsed.cadenceHours === 3 ||
      parsed.cadenceHours === 6 ||
      parsed.cadenceHours === 12 ||
      parsed.cadenceHours === 24
        ? parsed.cadenceHours
        : 24;
    const maxRetainedBackups: BackupRetentionLimit =
      parsed.maxRetainedBackups === 10 ||
      parsed.maxRetainedBackups === 20 ||
      parsed.maxRetainedBackups === 30
        ? parsed.maxRetainedBackups
        : 10;
    return {
      cadenceHours,
      maxRetainedBackups,
      autoUploadToDrive: Boolean(parsed.autoUploadToDrive),
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : '',
      ...(parsed.hybrid ? { hybrid: sanitizeHybridStorageConfig(parsed.hybrid) } : {}),
    };
  } catch {
    return { ...DEFAULT_BACKUP_CONFIG };
  }
}

export function serializeBackupConfig(cfg: BackupConfig): string {
  const payload = {
    cadenceHours: cfg.cadenceHours,
    maxRetainedBackups: cfg.maxRetainedBackups,
    autoUploadToDrive: cfg.autoUploadToDrive,
    updatedAtIso: cfg.updatedAtIso || new Date().toISOString(),
    ...(cfg.hybrid ? { hybrid: sanitizeHybridStorageConfig(cfg.hybrid) } : {}),
  };
  return JSON.stringify(payload);
}

export function writeLocalBackupConfig(ownerId: string, cfg: BackupConfig): void {
  if (!ownerId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${BACKUP_CFG_LOCAL_PREFIX}${ownerId}`, serializeBackupConfig(cfg));
    setAutoBackupEnabledPref(ownerId, cfg.cadenceHours !== 0);
    if (cfg.hybrid) {
      writeLocalHybridStorageConfig(ownerId, cfg.hybrid);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function resolveBackupConfig(ownerId: string, settingsJson?: string | null): BackupConfig {
  if (settingsJson && settingsJson.trim()) {
    return parseBackupConfigJson(settingsJson);
  }
  if (ownerId && typeof window !== 'undefined') {
    try {
      const localRaw = window.localStorage.getItem(`${BACKUP_CFG_LOCAL_PREFIX}${ownerId}`);
      if (localRaw) return parseBackupConfigJson(localRaw);
    } catch {
      // ignore storage errors
    }
  }
  const enabledLegacy = isAutoBackupEnabled(ownerId);
  return {
    ...DEFAULT_BACKUP_CONFIG,
    cadenceHours: enabledLegacy ? 24 : 0,
  };
}

export function getBackupCadenceIntervalMs(cadenceHours: BackupCadenceHours): number {
  if (cadenceHours <= 0) return 0;
  return cadenceHours * 60 * 60 * 1000;
}

export function getTriggerModeForCadence(cadenceHours: BackupCadenceHours): WorkspaceBackupTriggerMode {
  if (cadenceHours === 3) return 'automatico_3h';
  if (cadenceHours === 12) return 'automatico_12h';
  if (cadenceHours === 24) return 'automatico_24h';
  if (cadenceHours === 0) return 'manual';
  return 'automatico_6h';
}

export function formatBackupTriggerLabel(mode: WorkspaceBackupTriggerMode): string {
  switch (mode) {
    case 'automatico_3h':
      return 'Automático (3h)';
    case 'automatico_6h':
      return 'Automático (6h)';
    case 'automatico_12h':
      return 'Automático (12h)';
    case 'automatico_24h':
      return 'Automático (24h)';
    case 'importado':
      return 'Importado (.JSON)';
    default:
      return 'Manual';
  }
}

export function getLastBackupStorageKey(ownerId: string): string {
  return `lexlabora_last_backup_at_${ownerId}`;
}

export function getAutoBackupEnabledStorageKey(ownerId: string): string {
  return `lexlabora_auto_backup_enabled_${ownerId}`;
}

export function isAutoBackupEnabled(ownerId: string): boolean {
  if (!ownerId || typeof window === 'undefined') return true;
  const val = window.localStorage.getItem(getAutoBackupEnabledStorageKey(ownerId));
  return val !== 'false';
}

export function setAutoBackupEnabledPref(ownerId: string, enabled: boolean): void {
  if (!ownerId || typeof window === 'undefined') return;
  window.localStorage.setItem(getAutoBackupEnabledStorageKey(ownerId), enabled ? 'true' : 'false');
}

export function getLastBackupTimestampMs(ownerId: string, backups: WorkspaceBackupRecord[]): number {
  let maxFromServer = 0;
  for (const b of backups) {
    const ms = Date.parse(b.createdAtIso || '');
    if (Number.isFinite(ms) && ms > maxFromServer) maxFromServer = ms;
  }
  let fromLocal = 0;
  if (ownerId && typeof window !== 'undefined') {
    const raw = window.localStorage.getItem(getLastBackupStorageKey(ownerId));
    const parsed = Number(raw || 0);
    if (Number.isFinite(parsed)) fromLocal = parsed;
  }
  return Math.max(maxFromServer, fromLocal);
}

/**
 * Lightweight 1-doc lookup so the auto-backup scheduler does NOT need to keep a
 * 30-document (15-27 MB) workspaceBackups onSnapshot listener open on every tab.
 */
export async function fetchLatestBackupTimestampMs(ownerId: string): Promise<number> {
  if (!ownerId) return 0;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'workspaceBackups'),
        where('ownerId', '==', ownerId),
        orderBy('createdAtIso', 'desc'),
        limit(1)
      )
    );
    const first = snap.docs[0];
    if (!first) return 0;
    const ms = Date.parse(String(first.data().createdAtIso || ''));
    if (Number.isFinite(ms) && ms > 0) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(getLastBackupStorageKey(ownerId), String(ms));
        } catch {
          // ignore storage quota errors
        }
      }
      return ms;
    }
    return 0;
  } catch {
    return 0;
  }
}

// ===========================================================================
// Full Application Snapshot Structure (Version 2 — Covers ALL Menus)
// ===========================================================================

export interface WorkspaceBackupSnapshot {
  version: 1 | 2;
  exportedAtIso: string;
  ownerId: string;
  sourceOwnerId?: string;
  companySettings: Partial<CompanySettings>;
  teamMembers: TeamMember[];
  documentSignatories?: DocumentSignatory[];
  legislationSources?: LegislationSource[];
  userSecurity?: Partial<UserSecuritySettings> | null;
  employees: Employee[];
  employeeAttachments?: EmployeeAttachmentRecord[];
  warnings: WarningRecord[];
  warningSignatures?: WarningSignatureTicket[];
  processes: DisciplinaryProcess[];
  convocationSignatures?: ConvocationSignatureTicket[];
  followUps: ProcessFollowUp[];
  hrDocuments: HrDocumentRecord[];
  settlements: FinalSettlementRecord[];
  attendanceRecords: AttendanceRecord[];
  sensitiveApprovals?: SensitiveApprovalRecord[];
  supportTickets?: SupportTicket[];
  workerPortals?: WorkerPortalProfile[];
  workerTasks?: WorkerTaskRecord[];
  salesTargets?: SalesTargetRecord[];
  ephemeridesRaw?: Array<Record<string, unknown>>;
  workerRequests?: WorkerRequestRecord[];
  workerDeliveries?: WorkerDeliveryRecord[];
  workerPersonalDocs?: WorkerPersonalDocRecord[];
  workerFeedbacks?: WorkerFeedbackRecord[];
  workerSupportTickets?: WorkerSupportTicket[];
  workerActivityRsvps?: WorkerActivityRsvpRecord[];
  vitrinaPortalConfig?: WorkerPortalConfig | null;
  vitrinaNotices?: WorkerVitrinaNotice[];
  vitrinaActivities?: WorkerActivityRecord[];
  muralPosts?: WorkerMuralPost[];
  muralComments?: WorkerMuralComment[];
  muralReactions?: WorkerMuralReaction[];
}

export interface FullWorkspaceBackupSource {
  ownerId: string;
  company: CompanySettings;
  teamMembers: TeamMember[];
  documentSignatories: DocumentSignatory[];
  legislationSources: LegislationSource[];
  userSecurity: Partial<UserSecuritySettings> | null;
  employees: Employee[];
  employeeAttachments: EmployeeAttachmentRecord[];
  warnings: WarningRecord[];
  warningSignatures: WarningSignatureTicket[];
  processes: DisciplinaryProcess[];
  convocationSignatures: ConvocationSignatureTicket[];
  followUps: ProcessFollowUp[];
  hrDocuments: HrDocumentRecord[];
  settlements: FinalSettlementRecord[];
  attendanceRecords: AttendanceRecord[];
  sensitiveApprovals: SensitiveApprovalRecord[];
  supportTickets: SupportTicket[];
  workerPortals: WorkerPortalProfile[];
  workerTasks: WorkerTaskRecord[];
  salesTargets: SalesTargetRecord[];
  ephemeridesRaw: Array<Record<string, unknown>>;
  workerRequests: WorkerRequestRecord[];
  workerDeliveries: WorkerDeliveryRecord[];
  workerPersonalDocs: WorkerPersonalDocRecord[];
  workerFeedbacks: WorkerFeedbackRecord[];
  workerSupportTickets: WorkerSupportTicket[];
  workerActivityRsvps: WorkerActivityRsvpRecord[];
  vitrinaPortalConfig: WorkerPortalConfig | null;
  vitrinaNotices: WorkerVitrinaNotice[];
  vitrinaActivities: WorkerActivityRecord[];
  muralPosts: WorkerMuralPost[];
  muralComments: WorkerMuralComment[];
  muralReactions: WorkerMuralReaction[];
}

export interface WorkspaceBackupFallbackState {
  company: CompanySettings;
  teamMembers: TeamMember[];
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  hrDocuments: HrDocumentRecord[];
  settlements: FinalSettlementRecord[];
  attendanceRecords: AttendanceRecord[];
  documentSignatories?: DocumentSignatory[];
  legislationSources?: LegislationSource[];
  warningSignatures?: WarningSignatureTicket[];
  convocationSignatures?: ConvocationSignatureTicket[];
  sensitiveApprovals?: SensitiveApprovalRecord[];
  supportTickets?: SupportTicket[];
  workerPortals?: WorkerPortalProfile[];
  workerTasks?: WorkerTaskRecord[];
  salesTargets?: SalesTargetRecord[];
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_PORTAL_KEY_RE = /^[a-zA-Z0-9_-]{32,96}$/;
const VALID_HEX64_RE = /^[a-f0-9]{64}$/;
const VALID_EMAIL_LOWER_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidFirestoreDocId(id: unknown): id is string {
  return typeof id === 'string' && VALID_ID_RE.test(id);
}

function isValidPortalKeyStr(key: unknown): key is string {
  return typeof key === 'string' && VALID_PORTAL_KEY_RE.test(key);
}

function sanitizeFirestoreForJson<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeFirestoreForJson(item)) as unknown as T;
  }
  const obj = value as Record<string, unknown>;
  if (typeof (obj as { toDate?: unknown }).toDate === 'function') {
    try {
      return (obj as { toDate: () => Date }).toDate().toISOString() as unknown as T;
    } catch {
      return '' as unknown as T;
    }
  }
  if (
    typeof obj.seconds === 'number' &&
    typeof obj.nanoseconds === 'number' &&
    Object.keys(obj).length <= 2
  ) {
    try {
      return new Date(obj.seconds * 1000).toISOString() as unknown as T;
    } catch {
      return '' as unknown as T;
    }
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && typeof v !== 'function') {
      out[k] = sanitizeFirestoreForJson(v);
    }
  }
  return out as T;
}

async function safeGetCollectionDocs<T extends { id: string }>(
  qRef: ReturnType<typeof query> | ReturnType<typeof collection>,
  fallback: T[] = []
): Promise<T[]> {
  try {
    const snap = await getDocs(qRef);
    return snap.docs.map((d) =>
      sanitizeFirestoreForJson({
        ...(d.data() as Omit<T, 'id'>),
        id: d.id,
      } as T)
    );
  } catch {
    return sanitizeFirestoreForJson(fallback);
  }
}

export async function collectFullWorkspaceBackupSource(
  ownerId: string,
  fallback: WorkspaceBackupFallbackState
): Promise<FullWorkspaceBackupSource> {
  const [
    companySnapRes,
    teamRes,
    signatoriesRes,
    legislationRes,
    employeesRes,
    warningsRes,
    warningSigRes,
    processesRes,
    convSigRes,
    followUpsRes,
    hrDocsRes,
    settlementsRes,
    attendanceRes,
    approvalsRes,
    supportTicketsRes,
    workerPortalsRes,
    tasksRes,
    salesTargetsRes,
    ephemeridesRes,
    requestsRes,
    deliveriesRes,
    personalDocsRes,
    feedbacksRes,
    workerSupportRes,
    activityRsvpsRes,
    userSecuritySnapRes,
  ] = await Promise.allSettled([
    getDoc(doc(db, 'companySettings', ownerId)),
    safeGetCollectionDocs<TeamMember>(
      query(collection(db, 'teamMembers'), where('ownerId', '==', ownerId)),
      fallback.teamMembers
    ),
    safeGetCollectionDocs<DocumentSignatory>(
      query(collection(db, 'documentSignatories'), where('ownerId', '==', ownerId)),
      fallback.documentSignatories || []
    ),
    safeGetCollectionDocs<LegislationSource>(
      query(collection(db, 'legislationSources'), where('ownerId', '==', ownerId)),
      fallback.legislationSources || []
    ),
    safeGetCollectionDocs<Employee>(
      query(collection(db, 'employees'), where('ownerId', '==', ownerId)),
      fallback.employees
    ),
    safeGetCollectionDocs<WarningRecord>(
      query(collection(db, 'warnings'), where('ownerId', '==', ownerId)),
      fallback.warnings
    ),
    safeGetCollectionDocs<WarningSignatureTicket>(
      query(collection(db, 'warningSignatures'), where('ownerId', '==', ownerId)),
      fallback.warningSignatures || []
    ),
    safeGetCollectionDocs<DisciplinaryProcess>(
      query(collection(db, 'disciplinaryProcesses'), where('ownerId', '==', ownerId)),
      fallback.processes
    ),
    safeGetCollectionDocs<ConvocationSignatureTicket>(
      query(collection(db, 'convocationSignatures'), where('ownerId', '==', ownerId)),
      fallback.convocationSignatures || []
    ),
    safeGetCollectionDocs<ProcessFollowUp>(
      query(collection(db, 'processFollowUps'), where('ownerId', '==', ownerId)),
      fallback.followUps
    ),
    safeGetCollectionDocs<HrDocumentRecord>(
      query(collection(db, 'hrDocuments'), where('ownerId', '==', ownerId)),
      fallback.hrDocuments
    ),
    safeGetCollectionDocs<FinalSettlementRecord>(
      query(collection(db, 'finalSettlements'), where('ownerId', '==', ownerId)),
      fallback.settlements
    ),
    safeGetCollectionDocs<AttendanceRecord>(
      query(collection(db, 'attendanceRecords'), where('ownerId', '==', ownerId)),
      fallback.attendanceRecords
    ),
    safeGetCollectionDocs<SensitiveApprovalRecord>(
      query(collection(db, 'sensitiveApprovals'), where('ownerId', '==', ownerId)),
      fallback.sensitiveApprovals || []
    ),
    safeGetCollectionDocs<SupportTicket>(
      query(collection(db, 'supportTickets'), where('ownerId', '==', ownerId)),
      fallback.supportTickets || []
    ),
    safeGetCollectionDocs<WorkerPortalProfile>(
      query(collection(db, 'workerPortals'), where('ownerId', '==', ownerId)),
      fallback.workerPortals || []
    ),
    safeGetCollectionDocs<WorkerTaskRecord>(
      collection(db, 'hrPortalEvents', ownerId, 'tasks'),
      fallback.workerTasks || []
    ),
    safeGetCollectionDocs<SalesTargetRecord>(
      collection(db, 'hrPortalEvents', ownerId, 'salesTargets'),
      fallback.salesTargets || []
    ),
    safeGetCollectionDocs<Record<string, unknown> & { id: string }>(
      collection(db, 'hrPortalEvents', ownerId, 'ephemerides'),
      []
    ),
    safeGetCollectionDocs<WorkerRequestRecord>(
      collection(db, 'hrPortalEvents', ownerId, 'requests'),
      []
    ),
    safeGetCollectionDocs<WorkerDeliveryRecord>(
      collection(db, 'hrPortalEvents', ownerId, 'deliveries'),
      []
    ),
    safeGetCollectionDocs<WorkerPersonalDocRecord>(
      collection(db, 'hrPortalEvents', ownerId, 'personalDocs'),
      []
    ),
    safeGetCollectionDocs<WorkerFeedbackRecord>(
      collection(db, 'hrPortalEvents', ownerId, 'feedbacks'),
      []
    ),
    safeGetCollectionDocs<WorkerSupportTicket>(
      collection(db, 'hrPortalEvents', ownerId, 'supportTickets'),
      []
    ),
    safeGetCollectionDocs<WorkerActivityRsvpRecord>(
      collection(db, 'hrPortalEvents', ownerId, 'activityRsvps'),
      []
    ),
    auth.currentUser?.uid
      ? getDoc(doc(db, 'userSecurity', auth.currentUser.uid))
      : Promise.resolve(null),
  ]);

  const company: CompanySettings =
    companySnapRes.status === 'fulfilled' && companySnapRes.value?.exists()
      ? sanitizeFirestoreForJson({
          ...defaultCompanySettings(ownerId),
          ...(companySnapRes.value.data() as Partial<CompanySettings>),
          ownerId,
          id: companySnapRes.value.id,
        })
      : sanitizeFirestoreForJson(fallback.company);

  const employees = employeesRes.status === 'fulfilled' ? employeesRes.value : fallback.employees;
  const workerPortals =
    workerPortalsRes.status === 'fulfilled' ? workerPortalsRes.value : fallback.workerPortals || [];

  const userSecurity: Partial<UserSecuritySettings> | null =
    userSecuritySnapRes.status === 'fulfilled' &&
    userSecuritySnapRes.value &&
    userSecuritySnapRes.value.exists()
      ? sanitizeFirestoreForJson({
          id: userSecuritySnapRes.value.id,
          ...(userSecuritySnapRes.value.data() as Omit<UserSecuritySettings, 'id'>),
        })
      : null;

  // Fetch individual attachments subcollection for all employees
  const employeeAttachments: EmployeeAttachmentRecord[] = [];
  const validEmpIds = employees.map((e) => e.id).filter((id) => isValidFirestoreDocId(id));
  for (let i = 0; i < validEmpIds.length; i += 15) {
    const chunk = validEmpIds.slice(i, i + 15);
    const chunkSnaps = await Promise.allSettled(
      chunk.map(async (empId) =>
        safeGetCollectionDocs<EmployeeAttachmentRecord>(
          collection(db, 'employees', empId, 'attachments'),
          []
        )
      )
    );
    for (const res of chunkSnaps) {
      if (res.status === 'fulfilled') {
        employeeAttachments.push(...res.value);
      }
    }
  }

  // Fetch Vitrina Portal content (config, notices, activities, mural posts/comments/reactions)
  const rawVitrinaKey = (
    company.workerVitrinaKey ||
    workerPortals.find((p) => isValidPortalKeyStr(p.vitrinaKey))?.vitrinaKey ||
    ''
  ).trim();

  let vitrinaPortalConfig: WorkerPortalConfig | null = null;
  let vitrinaNotices: WorkerVitrinaNotice[] = [];
  let vitrinaActivities: WorkerActivityRecord[] = [];
  let muralPosts: WorkerMuralPost[] = [];
  let muralComments: WorkerMuralComment[] = [];
  let muralReactions: WorkerMuralReaction[] = [];

  if (isValidPortalKeyStr(rawVitrinaKey)) {
    const [cfgRes, noticesRes, activitiesRes, postsRes, commentsRes, reactionsRes] =
      await Promise.allSettled([
        getDoc(doc(db, 'vitrinaPortals', rawVitrinaKey, 'settings', 'portalConfig')),
        safeGetCollectionDocs<WorkerVitrinaNotice>(
          collection(db, 'vitrinaPortals', rawVitrinaKey, 'notices'),
          []
        ),
        safeGetCollectionDocs<WorkerActivityRecord>(
          collection(db, 'vitrinaPortals', rawVitrinaKey, 'activities'),
          []
        ),
        safeGetCollectionDocs<WorkerMuralPost>(
          collection(db, 'vitrinaPortals', rawVitrinaKey, 'muralPosts'),
          []
        ),
        safeGetCollectionDocs<WorkerMuralComment>(
          collection(db, 'vitrinaPortals', rawVitrinaKey, 'muralComments'),
          []
        ),
        safeGetCollectionDocs<WorkerMuralReaction>(
          collection(db, 'vitrinaPortals', rawVitrinaKey, 'muralReactions'),
          []
        ),
      ]);

    if (cfgRes.status === 'fulfilled' && cfgRes.value.exists()) {
      vitrinaPortalConfig = sanitizeFirestoreForJson({
        id: cfgRes.value.id,
        ...(cfgRes.value.data() as WorkerPortalConfig),
      });
    }
    if (noticesRes.status === 'fulfilled') vitrinaNotices = noticesRes.value;
    if (activitiesRes.status === 'fulfilled') vitrinaActivities = activitiesRes.value;
    if (postsRes.status === 'fulfilled') muralPosts = postsRes.value;
    if (commentsRes.status === 'fulfilled') muralComments = commentsRes.value;
    if (reactionsRes.status === 'fulfilled') muralReactions = reactionsRes.value;
  }

  return {
    ownerId,
    company,
    teamMembers: teamRes.status === 'fulfilled' ? teamRes.value : fallback.teamMembers,
    documentSignatories:
      signatoriesRes.status === 'fulfilled'
        ? signatoriesRes.value
        : fallback.documentSignatories || [],
    legislationSources:
      legislationRes.status === 'fulfilled'
        ? legislationRes.value
        : fallback.legislationSources || [],
    userSecurity,
    employees,
    employeeAttachments,
    warnings: warningsRes.status === 'fulfilled' ? warningsRes.value : fallback.warnings,
    warningSignatures:
      warningSigRes.status === 'fulfilled'
        ? warningSigRes.value
        : fallback.warningSignatures || [],
    processes: processesRes.status === 'fulfilled' ? processesRes.value : fallback.processes,
    convocationSignatures:
      convSigRes.status === 'fulfilled'
        ? convSigRes.value
        : fallback.convocationSignatures || [],
    followUps: followUpsRes.status === 'fulfilled' ? followUpsRes.value : fallback.followUps,
    hrDocuments: hrDocsRes.status === 'fulfilled' ? hrDocsRes.value : fallback.hrDocuments,
    settlements: settlementsRes.status === 'fulfilled' ? settlementsRes.value : fallback.settlements,
    attendanceRecords:
      attendanceRes.status === 'fulfilled' ? attendanceRes.value : fallback.attendanceRecords,
    sensitiveApprovals:
      approvalsRes.status === 'fulfilled'
        ? approvalsRes.value
        : fallback.sensitiveApprovals || [],
    supportTickets:
      supportTicketsRes.status === 'fulfilled'
        ? supportTicketsRes.value
        : fallback.supportTickets || [],
    workerPortals,
    workerTasks:
      tasksRes.status === 'fulfilled' ? tasksRes.value : fallback.workerTasks || [],
    salesTargets:
      salesTargetsRes.status === 'fulfilled' ? salesTargetsRes.value : fallback.salesTargets || [],
    ephemeridesRaw: ephemeridesRes.status === 'fulfilled' ? ephemeridesRes.value : [],
    workerRequests: requestsRes.status === 'fulfilled' ? requestsRes.value : [],
    workerDeliveries: deliveriesRes.status === 'fulfilled' ? deliveriesRes.value : [],
    workerPersonalDocs: personalDocsRes.status === 'fulfilled' ? personalDocsRes.value : [],
    workerFeedbacks: feedbacksRes.status === 'fulfilled' ? feedbacksRes.value : [],
    workerSupportTickets: workerSupportRes.status === 'fulfilled' ? workerSupportRes.value : [],
    workerActivityRsvps: activityRsvpsRes.status === 'fulfilled' ? activityRsvpsRes.value : [],
    vitrinaPortalConfig,
    vitrinaNotices,
    vitrinaActivities,
    muralPosts,
    muralComments,
    muralReactions,
  };
}

// ===========================================================================
// Compaction & Hashing Helpers
// ===========================================================================

function stripCompanyMedia(company: Partial<CompanySettings>): Partial<CompanySettings> {
  return {
    ...company,
    logoDataUrl: '',
    signatureDataUrl: '',
    stampDataUrl: '',
    lexinaAvatarDataUrl: '',
  };
}

function stripTeamMedia(members: TeamMember[]): TeamMember[] {
  return members.map((m) => ({
    ...m,
    signatureDataUrl: '',
  }));
}

function stripBinaryMediaFromSnapshot(snapshot: WorkspaceBackupSnapshot): WorkspaceBackupSnapshot {
  return {
    ...snapshot,
    companySettings: stripCompanyMedia(snapshot.companySettings || {}),
    teamMembers: stripTeamMedia(snapshot.teamMembers || []),
    documentSignatories: (snapshot.documentSignatories || []).map((s) => ({
      ...s,
      signatureDataUrl: '',
    })),
    employeeAttachments: (snapshot.employeeAttachments || []).map((att) => ({
      ...att,
      fileDataUrl: '',
    })),
    workerPersonalDocs: (snapshot.workerPersonalDocs || []).map((pd) => ({
      ...pd,
      fileDataUrl: '',
    })),
    workerDeliveries: (snapshot.workerDeliveries || []).map((del) => ({
      ...del,
      attachmentDataUrl: '',
    })),
    workerPortals: (snapshot.workerPortals || []).map((wp) => ({
      ...wp,
      companyLogoUrl: '',
    })),
    warningSignatures: (snapshot.warningSignatures || []).map((sig) => ({
      ...sig,
      signatureDataUrl: '',
    })),
    convocationSignatures: (snapshot.convocationSignatures || []).map((sig) => ({
      ...sig,
      signatureDataUrl: '',
    })),
    vitrinaPortalConfig: snapshot.vitrinaPortalConfig
      ? {
          ...snapshot.vitrinaPortalConfig,
          companyLogoUrl: '',
          companySignatureUrl: '',
          companyStampUrl: '',
          lexinaAvatarUrl:
            snapshot.vitrinaPortalConfig.lexinaAvatarUrl?.startsWith('data:')
              ? ''
              : snapshot.vitrinaPortalConfig.lexinaAvatarUrl || '',
        }
      : snapshot.vitrinaPortalConfig,
    vitrinaNotices: (snapshot.vitrinaNotices || []).map((n) => ({
      ...n,
      attachmentUrl: n.attachmentUrl?.startsWith('data:') ? '' : n.attachmentUrl || '',
    })),
    muralPosts: (snapshot.muralPosts || []).map((post) => ({
      ...post,
      mediaItems: (post.mediaItems || []).filter((m) => !m.url?.startsWith('data:')),
    })),
  };
}

function buildRecordCountsFromSnapshot(snapshot: WorkspaceBackupSnapshot): Record<string, number> {
  return {
    employees: snapshot.employees?.length ?? 0,
    employeeAttachments: snapshot.employeeAttachments?.length ?? 0,
    teamMembers: snapshot.teamMembers?.length ?? 0,
    documentSignatories: snapshot.documentSignatories?.length ?? 0,
    legislationSources: snapshot.legislationSources?.length ?? 0,
    warnings: snapshot.warnings?.length ?? 0,
    warningSignatures: snapshot.warningSignatures?.length ?? 0,
    processes: snapshot.processes?.length ?? 0,
    convocationSignatures: snapshot.convocationSignatures?.length ?? 0,
    followUps: snapshot.followUps?.length ?? 0,
    hrDocuments: snapshot.hrDocuments?.length ?? 0,
    settlements: snapshot.settlements?.length ?? 0,
    attendanceRecords: snapshot.attendanceRecords?.length ?? 0,
    sensitiveApprovals: snapshot.sensitiveApprovals?.length ?? 0,
    supportTickets: snapshot.supportTickets?.length ?? 0,
    workerPortals: snapshot.workerPortals?.length ?? 0,
    workerTasks: snapshot.workerTasks?.length ?? 0,
    salesTargets: snapshot.salesTargets?.length ?? 0,
    ephemerides: snapshot.ephemeridesRaw?.length ?? 0,
    workerRequests: snapshot.workerRequests?.length ?? 0,
    workerDeliveries: snapshot.workerDeliveries?.length ?? 0,
    workerPersonalDocs: snapshot.workerPersonalDocs?.length ?? 0,
    workerFeedbacks: snapshot.workerFeedbacks?.length ?? 0,
    workerSupportTickets: snapshot.workerSupportTickets?.length ?? 0,
    workerActivityRsvps: snapshot.workerActivityRsvps?.length ?? 0,
    vitrinaNotices: snapshot.vitrinaNotices?.length ?? 0,
    vitrinaActivities: snapshot.vitrinaActivities?.length ?? 0,
    muralPosts: snapshot.muralPosts?.length ?? 0,
    muralComments: snapshot.muralComments?.length ?? 0,
    muralReactions: snapshot.muralReactions?.length ?? 0,
  };
}

export function getTotalSnapshotRecords(counts: Record<string, number>): number {
  return Object.values(counts).reduce((acc, n) => acc + (Number(n) || 0), 0);
}

export async function computeSha256Hex(text: string): Promise<string> {
  try {
    const encoded = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    let h = 0;
    for (let i = 0; i < text.length; i += 1) {
      h = (h * 31 + text.charCodeAt(i)) | 0;
    }
    return `fallback_${Math.abs(h).toString(16)}_${text.length}`;
  }
}

export async function verifyBackupChecksum(
  backup: Pick<WorkspaceBackupRecord, 'payloadJson' | 'checksum'>
): Promise<boolean> {
  if (!backup.payloadJson || !backup.checksum) return false;
  const computed = await computeSha256Hex(backup.payloadJson);
  return computed === backup.checksum;
}

export type BuildBackupParams = {
  ownerId: string;
  company: CompanySettings;
  teamMembers: TeamMember[];
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  hrDocuments: HrDocumentRecord[];
  settlements: FinalSettlementRecord[];
  attendanceRecords: AttendanceRecord[];
  documentSignatories?: DocumentSignatory[];
  legislationSources?: LegislationSource[];
  userSecurity?: Partial<UserSecuritySettings> | null;
  employeeAttachments?: EmployeeAttachmentRecord[];
  warningSignatures?: WarningSignatureTicket[];
  convocationSignatures?: ConvocationSignatureTicket[];
  sensitiveApprovals?: SensitiveApprovalRecord[];
  supportTickets?: SupportTicket[];
  workerPortals?: WorkerPortalProfile[];
  workerTasks?: WorkerTaskRecord[];
  salesTargets?: SalesTargetRecord[];
  ephemeridesRaw?: Array<Record<string, unknown>>;
  workerRequests?: WorkerRequestRecord[];
  workerDeliveries?: WorkerDeliveryRecord[];
  workerPersonalDocs?: WorkerPersonalDocRecord[];
  workerFeedbacks?: WorkerFeedbackRecord[];
  workerSupportTickets?: WorkerSupportTicket[];
  workerActivityRsvps?: WorkerActivityRsvpRecord[];
  vitrinaPortalConfig?: WorkerPortalConfig | null;
  vitrinaNotices?: WorkerVitrinaNotice[];
  vitrinaActivities?: WorkerActivityRecord[];
  muralPosts?: WorkerMuralPost[];
  muralComments?: WorkerMuralComment[];
  muralReactions?: WorkerMuralReaction[];
};

function compactSnapshotForCloud(fullSnapshot: WorkspaceBackupSnapshot): {
  cloudJson: string;
  cloudBytes: number;
  includesMedia: boolean;
  isCompactedInCloud: boolean;
  exceedsCloudCap: boolean;
} {
  const encoder = new TextEncoder();
  const fullJson = JSON.stringify(fullSnapshot);
  const fullBytes = encoder.encode(fullJson).length;

  if (fullBytes <= MAX_FIRESTORE_BACKUP_PAYLOAD_BYTES) {
    return {
      cloudJson: fullJson,
      cloudBytes: fullBytes,
      includesMedia: true,
      isCompactedInCloud: false,
      exceedsCloudCap: false,
    };
  }

  // Tier 1: Strip binary data: base64 URLs while keeping 100% of records across ALL menus
  const noMedia = stripBinaryMediaFromSnapshot(fullSnapshot);
  let cloudJson = JSON.stringify(noMedia);
  let cloudBytes = encoder.encode(cloudJson).length;
  if (cloudBytes <= 635_000) {
    return {
      cloudJson,
      cloudBytes,
      includesMedia: false,
      isCompactedInCloud: true,
      exceedsCloudCap: false,
    };
  }

  // Tier 2: Progressively trim large verbose text payloads if still over 635 KB
  const compactText: WorkspaceBackupSnapshot = {
    ...noMedia,
    legislationSources: (noMedia.legislationSources || []).map((l) => ({
      ...l,
      contentText: clampStr(l.contentText, 600),
    })),
    ephemeridesRaw: (noMedia.ephemeridesRaw || []).filter((e) => e.docType !== 'congrats_log'),
    warningSignatures: (noMedia.warningSignatures || []).slice(0, 60).map((s) => ({
      ...s,
      warningContent: clampStr(s.warningContent, 400),
    })),
    convocationSignatures: (noMedia.convocationSignatures || []).slice(0, 60).map((s) => ({
      ...s,
      convocationContent: clampStr(s.convocationContent, 400),
    })),
    hrDocuments: (noMedia.hrDocuments || []).slice(0, 120),
    warnings: (noMedia.warnings || []).slice(0, 150),
    processes: (noMedia.processes || []).slice(0, 100),
    muralComments: (noMedia.muralComments || []).slice(0, 150),
    muralReactions: (noMedia.muralReactions || []).slice(0, 200),
  };
  cloudJson = JSON.stringify(compactText);
  cloudBytes = encoder.encode(cloudJson).length;

  if (cloudBytes <= 645_000) {
    return {
      cloudJson,
      cloudBytes,
      includesMedia: false,
      isCompactedInCloud: true,
      exceedsCloudCap: false,
    };
  }

  // Tier 3: Keep core sets compact if extraordinarily large
  const ultraCompact: WorkspaceBackupSnapshot = {
    ...compactText,
    hrDocuments: (noMedia.hrDocuments || []).slice(0, 40),
    warnings: (noMedia.warnings || []).slice(0, 60),
    processes: (noMedia.processes || []).slice(0, 40),
    workerDeliveries: (noMedia.workerDeliveries || []).slice(0, 80),
    workerTasks: (noMedia.workerTasks || []).slice(0, 120),
    attendanceRecords: (noMedia.attendanceRecords || []).slice(0, 200),
  };
  cloudJson = JSON.stringify(ultraCompact);
  cloudBytes = encoder.encode(cloudJson).length;

  return {
    cloudJson,
    cloudBytes,
    includesMedia: false,
    isCompactedInCloud: true,
    exceedsCloudCap: cloudBytes > 645_000,
  };
}

export function buildWorkspaceBackupSnapshot(params: BuildBackupParams): {
  fullSnapshot: WorkspaceBackupSnapshot;
  fullPayloadJson: string;
  fullPayloadSizeBytes: number;
  payloadJson: string;
  payloadSizeBytes: number;
  includesMedia: boolean;
  isCompactedInCloud: boolean;
  recordCounts: Record<string, number>;
} {
  const exportedAtIso = new Date().toISOString();
  const fullSnapshot: WorkspaceBackupSnapshot = sanitizeFirestoreForJson({
    version: 2,
    exportedAtIso,
    ownerId: params.ownerId,
    companySettings: params.company,
    teamMembers: params.teamMembers,
    documentSignatories: params.documentSignatories || [],
    legislationSources: params.legislationSources || [],
    userSecurity: params.userSecurity || null,
    employees: params.employees,
    employeeAttachments: params.employeeAttachments || [],
    warnings: params.warnings,
    warningSignatures: params.warningSignatures || [],
    processes: params.processes,
    convocationSignatures: params.convocationSignatures || [],
    followUps: params.followUps,
    hrDocuments: params.hrDocuments,
    settlements: params.settlements,
    attendanceRecords: params.attendanceRecords,
    sensitiveApprovals: params.sensitiveApprovals || [],
    supportTickets: params.supportTickets || [],
    workerPortals: params.workerPortals || [],
    workerTasks: params.workerTasks || [],
    salesTargets: params.salesTargets || [],
    ephemeridesRaw: params.ephemeridesRaw || [],
    workerRequests: params.workerRequests || [],
    workerDeliveries: params.workerDeliveries || [],
    workerPersonalDocs: params.workerPersonalDocs || [],
    workerFeedbacks: params.workerFeedbacks || [],
    workerSupportTickets: params.workerSupportTickets || [],
    workerActivityRsvps: params.workerActivityRsvps || [],
    vitrinaPortalConfig: params.vitrinaPortalConfig || null,
    vitrinaNotices: params.vitrinaNotices || [],
    vitrinaActivities: params.vitrinaActivities || [],
    muralPosts: params.muralPosts || [],
    muralComments: params.muralComments || [],
    muralReactions: params.muralReactions || [],
  });

  const encoder = new TextEncoder();
  const fullPayloadJson = JSON.stringify(fullSnapshot);
  const fullPayloadSizeBytes = encoder.encode(fullPayloadJson).length;
  const recordCounts = buildRecordCountsFromSnapshot(fullSnapshot);
  const compacted = compactSnapshotForCloud(fullSnapshot);

  return {
    fullSnapshot,
    fullPayloadJson,
    fullPayloadSizeBytes,
    payloadJson: compacted.cloudJson,
    payloadSizeBytes: compacted.cloudBytes,
    includesMedia: compacted.includesMedia,
    isCompactedInCloud: compacted.isCompactedInCloud,
    recordCounts,
  };
}

export interface SaveWorkspaceBackupResult {
  record: WorkspaceBackupRecord;
  fullPayloadJson: string;
  fullPayloadSizeBytes: number;
  isCompactedInCloud: boolean;
}

export async function saveWorkspaceBackup(
  params: BuildBackupParams & {
    triggerMode: WorkspaceBackupTriggerMode;
    actorName: string;
    actorEmail: string;
  }
): Promise<SaveWorkspaceBackupResult> {
  const built = buildWorkspaceBackupSnapshot(params);
  const nowIso = new Date().toISOString();
  const backupId = `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const checksum = await computeSha256Hex(built.payloadJson);
  const normEmail = (auth.currentUser?.email || params.actorEmail || '').trim().toLowerCase();

  const record: WorkspaceBackupRecord = {
    id: backupId,
    ownerId: params.ownerId,
    triggerMode: params.triggerMode,
    createdAtIso: nowIso,
    createdByName: clampStr(params.actorName || 'Sistema Lexylabora', 120),
    createdByEmail: clampStr(normEmail, 120),
    recordCountsJson: JSON.stringify(built.recordCounts),
    payloadJson: built.payloadJson,
    payloadSizeBytes: built.payloadSizeBytes,
    includesMedia: built.includesMedia,
    checksum,
  };

  await setDoc(doc(db, 'workspaceBackups', backupId), {
    ownerId: record.ownerId,
    triggerMode: record.triggerMode,
    createdAtIso: record.createdAtIso,
    createdByName: record.createdByName,
    createdByEmail: record.createdByEmail,
    recordCountsJson: record.recordCountsJson,
    payloadJson: record.payloadJson,
    payloadSizeBytes: record.payloadSizeBytes,
    includesMedia: record.includesMedia,
    checksum: record.checksum,
    createdAt: serverTimestamp(),
  });

  if (typeof window !== 'undefined' && params.ownerId) {
    window.localStorage.setItem(getLastBackupStorageKey(params.ownerId), String(Date.now()));
  }

  return {
    record,
    fullPayloadJson: built.fullPayloadJson,
    fullPayloadSizeBytes: built.fullPayloadSizeBytes,
    isCompactedInCloud: built.isCompactedInCloud,
  };
}

export function downloadWorkspaceBackupJson(
  backup: WorkspaceBackupRecord,
  overridePayloadJson?: string
): void {
  const rawJson = overridePayloadJson || backup.payloadJson;
  const blob = new Blob([rawJson], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const datePart = (backup.createdAtIso || new Date().toISOString())
    .slice(0, 16)
    .replace(/[:T]/g, '-');
  a.href = url;
  a.download = `lexlabora-backup-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadFullWorkspaceJson(fullPayloadJson: string, createdAtIso?: string): void {
  const blob = new Blob([fullPayloadJson], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const datePart = (createdAtIso || new Date().toISOString()).slice(0, 16).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `lexlabora-backup-integral-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export interface ParsedImportedBackupValidation {
  valid: boolean;
  error?: string;
  snapshot?: WorkspaceBackupSnapshot;
  recordCounts?: Record<string, number>;
  checksum?: string;
  payloadJson?: string;
  payloadSizeBytes?: number;
  fullPayloadJson?: string;
  fullPayloadSizeBytes?: number;
  canSaveToCloudHistory?: boolean;
  sourceOwnerId?: string;
  isCrossWorkspaceImport?: boolean;
}

export async function parseAndValidateImportedBackupJson(
  rawText: string,
  expectedOwnerId: string
): Promise<ParsedImportedBackupValidation> {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'O ficheiro JSON seleccionado está vazio.' };
  }
  let parsed: Partial<WorkspaceBackupSnapshot>;
  try {
    parsed = JSON.parse(trimmed) as Partial<WorkspaceBackupSnapshot>;
  } catch {
    return { valid: false, error: 'Ficheiro inválido: formato JSON corrompido ou mal formado.' };
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.ownerId || typeof parsed.ownerId !== 'string') {
    return {
      valid: false,
      error: 'Estrutura inválida: este ficheiro não corresponde a um snapshot Lexylabora.',
    };
  }
  if (!Array.isArray(parsed.employees)) {
    return {
      valid: false,
      error: 'Snapshot incompleto: lista de trabalhadores em falta.',
    };
  }

  const rawSourceOwnerId =
    typeof parsed.sourceOwnerId === 'string' && parsed.sourceOwnerId.trim()
      ? parsed.sourceOwnerId.trim()
      : parsed.ownerId.trim();
  const isCrossWorkspaceImport = Boolean(rawSourceOwnerId && rawSourceOwnerId !== expectedOwnerId);

  const fullSnapshot: WorkspaceBackupSnapshot = {
    version: parsed.version === 2 ? 2 : 1,
    exportedAtIso:
      typeof parsed.exportedAtIso === 'string' && parsed.exportedAtIso
        ? parsed.exportedAtIso
        : new Date().toISOString(),
    ownerId: expectedOwnerId,
    ...(isCrossWorkspaceImport ? { sourceOwnerId: rawSourceOwnerId } : {}),
    companySettings:
      parsed.companySettings && typeof parsed.companySettings === 'object'
        ? parsed.companySettings
        : {},
    teamMembers: Array.isArray(parsed.teamMembers) ? parsed.teamMembers : [],
    documentSignatories: Array.isArray(parsed.documentSignatories) ? parsed.documentSignatories : [],
    legislationSources: Array.isArray(parsed.legislationSources) ? parsed.legislationSources : [],
    userSecurity: parsed.userSecurity || null,
    employees: parsed.employees,
    employeeAttachments: Array.isArray(parsed.employeeAttachments) ? parsed.employeeAttachments : [],
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
    warningSignatures: Array.isArray(parsed.warningSignatures) ? parsed.warningSignatures : [],
    processes: Array.isArray(parsed.processes) ? parsed.processes : [],
    convocationSignatures: Array.isArray(parsed.convocationSignatures)
      ? parsed.convocationSignatures
      : [],
    followUps: Array.isArray(parsed.followUps) ? parsed.followUps : [],
    hrDocuments: Array.isArray(parsed.hrDocuments) ? parsed.hrDocuments : [],
    settlements: Array.isArray(parsed.settlements) ? parsed.settlements : [],
    attendanceRecords: Array.isArray(parsed.attendanceRecords) ? parsed.attendanceRecords : [],
    sensitiveApprovals: Array.isArray(parsed.sensitiveApprovals) ? parsed.sensitiveApprovals : [],
    supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : [],
    workerPortals: Array.isArray(parsed.workerPortals) ? parsed.workerPortals : [],
    workerTasks: Array.isArray(parsed.workerTasks) ? parsed.workerTasks : [],
    salesTargets: Array.isArray(parsed.salesTargets) ? parsed.salesTargets : [],
    ephemeridesRaw: Array.isArray(parsed.ephemeridesRaw) ? parsed.ephemeridesRaw : [],
    workerRequests: Array.isArray(parsed.workerRequests) ? parsed.workerRequests : [],
    workerDeliveries: Array.isArray(parsed.workerDeliveries) ? parsed.workerDeliveries : [],
    workerPersonalDocs: Array.isArray(parsed.workerPersonalDocs) ? parsed.workerPersonalDocs : [],
    workerFeedbacks: Array.isArray(parsed.workerFeedbacks) ? parsed.workerFeedbacks : [],
    workerSupportTickets: Array.isArray(parsed.workerSupportTickets) ? parsed.workerSupportTickets : [],
    workerActivityRsvps: Array.isArray(parsed.workerActivityRsvps) ? parsed.workerActivityRsvps : [],
    vitrinaPortalConfig: parsed.vitrinaPortalConfig || null,
    vitrinaNotices: Array.isArray(parsed.vitrinaNotices) ? parsed.vitrinaNotices : [],
    vitrinaActivities: Array.isArray(parsed.vitrinaActivities) ? parsed.vitrinaActivities : [],
    muralPosts: Array.isArray(parsed.muralPosts) ? parsed.muralPosts : [],
    muralComments: Array.isArray(parsed.muralComments) ? parsed.muralComments : [],
    muralReactions: Array.isArray(parsed.muralReactions) ? parsed.muralReactions : [],
  };

  const encoder = new TextEncoder();
  const fullPayloadJson = JSON.stringify(fullSnapshot);
  const fullPayloadSizeBytes = encoder.encode(fullPayloadJson).length;
  const compacted = compactSnapshotForCloud(fullSnapshot);
  const checksum = await computeSha256Hex(compacted.cloudJson);
  const recordCounts = buildRecordCountsFromSnapshot(fullSnapshot);

  return {
    valid: true,
    snapshot: fullSnapshot,
    recordCounts,
    checksum,
    payloadJson: compacted.cloudJson,
    payloadSizeBytes: compacted.cloudBytes,
    fullPayloadJson,
    fullPayloadSizeBytes,
    canSaveToCloudHistory: !compacted.exceedsCloudCap,
    sourceOwnerId: rawSourceOwnerId,
    isCrossWorkspaceImport,
  };
}

export async function saveImportedWorkspaceBackup(params: {
  ownerId: string;
  actorName: string;
  actorEmail: string;
  payloadJson: string;
  payloadSizeBytes: number;
  checksum: string;
  recordCounts: Record<string, number>;
}): Promise<WorkspaceBackupRecord> {
  const backupId = `bkp_imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();
  const normEmail = (auth.currentUser?.email || params.actorEmail || '').trim().toLowerCase();
  const record: WorkspaceBackupRecord = {
    id: backupId,
    ownerId: params.ownerId,
    triggerMode: 'importado',
    createdAtIso: nowIso,
    createdByName: clampStr(params.actorName || 'Administrador', 120),
    createdByEmail: clampStr(normEmail, 120),
    recordCountsJson: JSON.stringify(params.recordCounts),
    payloadJson: params.payloadJson,
    payloadSizeBytes: params.payloadSizeBytes,
    includesMedia: false,
    checksum: params.checksum,
  };

  await setDoc(doc(db, 'workspaceBackups', backupId), {
    ownerId: record.ownerId,
    triggerMode: record.triggerMode,
    createdAtIso: record.createdAtIso,
    createdByName: record.createdByName,
    createdByEmail: record.createdByEmail,
    recordCountsJson: record.recordCountsJson,
    payloadJson: record.payloadJson,
    payloadSizeBytes: record.payloadSizeBytes,
    includesMedia: record.includesMedia,
    checksum: record.checksum,
    createdAt: serverTimestamp(),
  });

  return record;
}

export async function pruneExcessWorkspaceBackups(
  backups: WorkspaceBackupRecord[],
  maxRetained: BackupRetentionLimit
): Promise<number> {
  if (backups.length <= maxRetained) return 0;
  const sorted = [...backups].sort((a, b) =>
    String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
  );
  const toDelete = sorted.slice(maxRetained);
  let deleted = 0;
  for (const b of toDelete) {
    try {
      await deleteDoc(doc(db, 'workspaceBackups', b.id));
      deleted += 1;
    } catch {
      break;
    }
  }
  return deleted;
}

export async function saveBackupSnapshotToGoogleDrive(
  accessToken: string,
  companyName: string,
  backup: WorkspaceBackupRecord,
  overridePayloadJson?: string
): Promise<DriveUploadResult> {
  const rootName = getRootDriveFolderName(companyName);
  const rootFolder = await ensureDriveFolder(accessToken, rootName);
  const backupFolder = await ensureDriveFolder(accessToken, 'Backups Corporativos', rootFolder.id);
  const datePart = (backup.createdAtIso || new Date().toISOString())
    .slice(0, 16)
    .replace(/[:T]/g, '-');
  const filename = `lexlabora-backup-${datePart}-${backup.triggerMode}.json`;
  const payload = overridePayloadJson || backup.payloadJson;
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  return uploadBlobToDrive(accessToken, {
    blob,
    filename,
    mimeType: 'application/json',
    folderId: backupFolder.id,
    description: `Cópia de segurança integral Lexylabora (${backup.triggerMode}) — SHA-256: ${backup.checksum}`,
  });
}

// ===========================================================================
// Selective & Full Restore Engine (All Menus, Dependency-Ordered, Rule-Safe)
// ===========================================================================

export interface SelectiveRestoreResult {
  restoredEmployees: number;
  restoredEmployeeAttachments: number;
  restoredAttendance: number;
  restoredWarnings: number;
  restoredProcesses: number;
  restoredHrDocuments: number;
  restoredFollowUps: number;
  restoredSettlements: number;
  restoredSettings: number;
  restoredTeamMembers: number;
  restoredSignatories: number;
  restoredLegislation: number;
  restoredWorkerPortals: number;
  restoredWorkerTasks: number;
  restoredSalesTargets: number;
  restoredEphemerides: number;
  restoredWorkerDeliveries: number;
  restoredVitrinaItems: number;
  skippedCount: number;
  totalRestored: number;
}

function shortStableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function remapCrossDocId(targetOwnerId: string, originalId: string): string {
  const cleanOwner = targetOwnerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 12) || 'ws';
  const cleanOld = originalId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const hash = shortStableHash(`${targetOwnerId}:${originalId}`);
  const candidate = `imp_${cleanOwner}_${hash}_${cleanOld}`;
  return candidate.slice(0, 128);
}

function safeEmailKeyLocal(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function sanitizeImageDataUrl(val: unknown, maxLen: number): string {
  if (typeof val !== 'string' || !val) return '';
  if (val.length > maxLen) return '';
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val) ? val : '';
}

function sanitizeUploadDataUrl(val: unknown, maxLen: number): string {
  if (typeof val !== 'string' || !val) return '';
  if (val.length > maxLen) return '';
  return /^data:(application\/pdf|image\/(png|jpeg|jpg|webp));base64,[A-Za-z0-9+/=]+$/.test(val)
    ? val
    : '';
}

function pickAllowedFields(
  source: Record<string, unknown>,
  allowedKeys: readonly string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

interface ExistingDocLookup {
  exists: boolean;
  data: DocumentData | null;
}

function docRefFromSegments(segments: string[]) {
  return (doc as (...args: unknown[]) => ReturnType<typeof doc>)(db, ...segments);
}

async function fetchExistingDocsMapByPaths(
  entries: Array<{ key: string; segments: string[] }>
): Promise<Map<string, ExistingDocLookup>> {
  const map = new Map<string, ExistingDocLookup>();
  const chunkSize = 25;
  for (let i = 0; i < entries.length; i += chunkSize) {
    const chunk = entries.slice(i, i + chunkSize);
    const snaps = await Promise.all(
      chunk.map(async (entry) => {
        try {
          const snap = await getDoc(docRefFromSegments(entry.segments));
          return {
            key: entry.key,
            exists: snap.exists(),
            data: snap.exists() ? snap.data() : null,
          };
        } catch {
          return {
            key: entry.key,
            exists: false,
            data: null,
          };
        }
      })
    );
    for (const s of snaps) {
      map.set(s.key, { exists: s.exists, data: s.data });
    }
  }
  return map;
}

async function fetchExistingDocsMap(
  collectionName: string,
  docIds: string[]
): Promise<Map<string, ExistingDocLookup>> {
  const uniqueIds = Array.from(new Set(docIds.filter((id) => isValidFirestoreDocId(id))));
  return fetchExistingDocsMapByPaths(
    uniqueIds.map((id) => ({ key: id, segments: [collectionName, id] }))
  );
}

interface StagedWriteOp {
  segments: string[];
  mode: 'set' | 'update';
  data: Record<string, unknown>;
}

async function commitWriteOpsInChunks(ops: StagedWriteOp[]): Promise<void> {
  const chunkSize = 350;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const chunk = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = docRefFromSegments(op.segments);
      if (op.mode === 'update') {
        batch.update(ref, op.data);
      } else {
        batch.set(ref, op.data);
      }
    }
    await batch.commit();
  }
}

async function commitWriteOpsResilient(ops: StagedWriteOp[]): Promise<{ committed: number; skipped: number }> {
  if (ops.length === 0) return { committed: 0, skipped: 0 };
  try {
    await commitWriteOpsInChunks(ops);
    return { committed: ops.length, skipped: 0 };
  } catch {
    let committed = 0;
    let skipped = 0;
    for (const op of ops) {
      try {
        const batch = writeBatch(db);
        const ref = docRefFromSegments(op.segments);
        if (op.mode === 'update') batch.update(ref, op.data);
        else batch.set(ref, op.data);
        await batch.commit();
        committed += 1;
      } catch {
        skipped += 1;
      }
    }
    return { committed, skipped };
  }
}

const COMPANY_SETTINGS_FIELDS = [
  'ownerId', 'companyName', 'nif', 'address', 'city', 'phone', 'email',
  'website', 'legalRepresentative', 'legalRepresentativeRole',
  'instructorDefault', 'logoDataUrl', 'signatureDataUrl', 'stampDataUrl',
  'stampText', 'lexinaAvatarDataUrl', 'lexinaAgentConfigJson', 'emailSenderConfigJson',
  'warningPrefix', 'pdPrefix', 'nextWarningNumber',
  'nextPdNumber', 'convocationMinDays', 'decisionMaxDays',
  'prescriptionDays', 'companySize', 'foundingDate', 'workerVitrinaKey',
  'driveArchiveConfigJson', 'backupConfigJson',
] as const;

const TEAM_MEMBER_FIELDS = [
  'ownerId', 'name', 'email', 'role', 'adminLevel', 'title', 'department',
  'signatureDataUrl', 'active', 'allowedMenus',
  'provisionalPasswordHash', 'mustChangePasswordOnFirstLogin',
  'provisionalPasswordSetAt', 'passwordChangedAt',
  'inviteStatus', 'inviteSentAt', 'inviteAcceptedAt',
] as const;

const DOCUMENT_SIGNATORY_FIELDS = [
  'ownerId', 'name', 'role', 'department', 'signatureDataUrl', 'isDefault', 'active',
] as const;

const LEGISLATION_SOURCE_FIELDS = [
  'ownerId', 'title', 'diplomaRef', 'sourceType', 'url', 'fileName',
  'fileMime', 'contentText', 'active', 'uploadedByName', 'uploadedByEmail',
] as const;

const EMPLOYEE_FIELDS = [
  'ownerId', 'mecNumber', 'fullName', 'birthDate', 'admissionDate', 'role', 'category',
  'department', 'maritalStatus', 'phone', 'email', 'biNumber', 'nif',
  'inssNumber', 'contractType', 'workLocation', 'supervisor', 'supervisorId',
  'isTeamManager', 'isAdminWorker', 'hasSalesTarget', 'salesTargetCurrency',
  'baseSalary', 'address', 'status', 'notes',
] as const;

const EMPLOYEE_UPDATE_FIELDS = EMPLOYEE_FIELDS.filter((k) => k !== 'ownerId');

const EMPLOYEE_ATTACHMENT_FIELDS = [
  'ownerId', 'employeeId', 'title', 'category', 'notes', 'fileName', 'fileMime',
  'fileDataUrl', 'fileSizeBytes', 'sourceType', 'sourcePersonalDocId',
  'uploadedByName', 'uploadedByEmail', 'uploadedAtIso',
] as const;

const WARNING_FIELDS = [
  'ownerId', 'code', 'employeeId', 'employeeName', 'employeeMec',
  'employeeDepartment', 'employeeRole', 'issuerName', 'issuerEmail',
  'assignedToName', 'assignedToEmail', 'signatureState',
  'templateType', 'severity', 'infractionDate', 'infractionSummary',
  'legalBasis', 'generatedContent', 'status', 'issuedDate',
  'approvalStatus', 'submittedForApprovalByName', 'submittedForApprovalByEmail',
  'submittedForApprovalAtIso', 'approvedByName', 'approvedByEmail',
  'approvedAtIso', 'approvalNote',
  'cancellationType', 'cancellationReason', 'cancelledAt',
  'cancelledByName', 'cancelledByEmail',
] as const;

const WARNING_UPDATE_IMMUTABLE = new Set([
  'ownerId', 'employeeId', 'code', 'cancellationType',
  'cancellationReason', 'cancelledAt', 'cancelledByName', 'cancelledByEmail',
]);

const PROCESS_FIELDS = [
  'ownerId', 'code', 'employeeId', 'employeeName', 'employeeMec',
  'employeeDepartment', 'employeeRole', 'instructorName', 'instructorEmail',
  'infractionCategory', 'infractionDate', 'knowledgeDate', 'factsInput',
  'currentPhase', 'status', 'preventiveSuspension', 'convocationDate',
  'convocationSignatureState', 'interviewDate', 'interviewTime',
  'interviewLocation', 'interviewNotes', 'workerPresent',
  'workerAccompaniedBy', 'finalMeasure', 'decisionDate', 'docAbertura',
  'docConvocatoria', 'docEntrevista', 'docActa', 'docRelatorio',
  'docDecisao',
  'approvalStatus', 'submittedForApprovalByName', 'submittedForApprovalByEmail',
  'submittedForApprovalAtIso', 'approvedByName', 'approvedByEmail',
  'approvedAtIso', 'approvalNote',
  'cancellationType', 'cancellationReason', 'cancelledAt',
  'cancelledByName', 'cancelledByEmail',
] as const;

const PROCESS_UPDATE_IMMUTABLE = new Set([
  'ownerId', 'employeeId', 'code', 'cancellationType',
  'cancellationReason', 'cancelledAt', 'cancelledByName', 'cancelledByEmail',
]);

const ATTENDANCE_UPDATE_FIELDS = [
  'employeeName', 'employeeMec', 'employeeDepartment', 'employeeRole',
  'date', 'endDate', 'returnDate', 'minutesLate', 'daysCount',
  'justified', 'vacationStatus', 'reason', 'notes',
] as const;

const FOLLOWUP_FIELDS = [
  'ownerId', 'processId', 'processCode', 'employeeName', 'entryType',
  'title', 'notes', 'assignedToName', 'assignedToEmail', 'authorName',
  'authorEmail', 'dueDate', 'priority', 'status', 'completedAt',
] as const;

const FOLLOWUP_UPDATE_FIELDS = [
  'entryType', 'title', 'notes', 'assignedToName', 'assignedToEmail',
  'dueDate', 'priority', 'status', 'completedAt',
] as const;

const SETTLEMENT_FIELDS = [
  'ownerId', 'employeeId', 'processId', 'processCode', 'employeeName',
  'employeeMec', 'employeeRole', 'employeeDepartment', 'baseSalary',
  'contractType', 'cessationReason', 'resignationLetterDate',
  'workerObservedNotice', 'seniorityMode', 'admissionDate',
  'cessationDate', 'seniorityYears', 'seniorityMonths', 'companySize',
  'dailyDivisor', 'daysWorkedCurrentMonth', 'indemnifyNoticePeriod',
  'missingNoticeDays', 'unusedVacationDaysPrevYear',
  'monthsWorkedCurrentYearVacation', 'vacationAllowancePrevYearOwed',
  'vacationAllowancePrevYearMode', 'vacationAllowancePrevYearMonths',
  'vacationAllowancePrevYearPercent', 'vacationAllowanceCurrentYearOwed',
  'vacationAllowanceCurrentYearMode', 'vacationAllowanceCurrentYearMonths',
  'vacationAllowanceCurrentYearPercent', 'christmasAllowanceOwed',
  'christmasAllowanceMode', 'christmasAllowancePercent',
  'monthsWorkedCurrentYearChristmas',
  'manualCompensationEnabled', 'manualCompensationAmount', 'otherCredits',
  'totalGross', 'status',
  'approvalStatus', 'submittedForApprovalByName', 'submittedForApprovalByEmail',
  'submittedForApprovalAtIso', 'approvedByName', 'approvedByEmail',
  'approvedAtIso', 'approvalNote',
  'createdByName', 'createdByEmail',
] as const;

const SETTLEMENT_UPDATE_IMMUTABLE = new Set(['ownerId', 'createdByName', 'createdByEmail']);

const HR_DOC_FIELDS = [
  'ownerId', 'code', 'docType', 'docCategory', 'title', 'employeeId',
  'employeeName', 'employeeMec', 'employeeRole', 'employeeDepartment',
  'issueDate', 'recipientName', 'content', 'status',
  'approvalStatus', 'submittedForApprovalByName', 'submittedForApprovalByEmail',
  'submittedForApprovalAtIso', 'approvedByName', 'approvedByEmail',
  'approvedAtIso', 'approvalNote',
  'createdByName', 'createdByEmail',
] as const;

const HR_DOC_UPDATE_IMMUTABLE = new Set(['ownerId', 'code', 'createdByName', 'createdByEmail']);

const WORKER_PORTAL_FIELDS = [
  'ownerId', 'employeeId', 'portalKey', 'vitrinaKey', 'currentCredentialHash',
  'companyName', 'companyNif', 'companyCity', 'companyLogoUrl',
  'mecNumber', 'fullName', 'role', 'department', 'category',
  'admissionDate', 'contractType', 'workLocation', 'email', 'phone',
  'address', 'maritalStatus', 'emergencyContact', 'status', 'active',
  'mustChangePassword', 'isTeamManager', 'isAdminWorker', 'supervisorId', 'supervisorName',
  'pendingProfileUpdate', 'lastLoginAtIso',
] as const;

const WORKER_TASK_FIELDS = [
  'code', 'ownerId', 'assigneeType', 'employeeId', 'portalKey', 'assigneeName',
  'assigneeMec', 'assigneeDepartment', 'assigneeEmail', 'title', 'description',
  'category', 'priority', 'dueDate', 'status', 'assignedByName', 'assignedByEmail',
  'assignedAtIso', 'acceptDeadlineIso', 'acceptedAtIso', 'rejectedAtIso',
  'rejectionReason', 'respondedWithin24h', 'responseHours', 'completedAtIso',
  'completedOnTime', 'completionNote', 'evaluationStars', 'evaluationNote',
  'evaluatedAtIso', 'evaluatedByName', 'evaluatedByEmail',
  'workerEvalResponseStatus', 'workerEvalResponseNote', 'workerEvalRespondedAtIso',
  'disobedienceRecordedAtIso', 'disobedienceRecordedByName', 'disobedienceRecordedByEmail',
  'disobedienceNote', 'origin', 'requiresManagerApproval', 'approvalStatus',
  'approvedByName', 'approvedByEmail', 'approvedAtIso', 'approvalRejectionReason',
  'countsForGamification', 'reminderThresholdDays', 'lastManagerReminderAtIso',
  'lastManagerReminderByName', 'lastManagerReminderMessage', 'managerReminderCount',
  'assignedByRole', 'assignedByEmployeeId',
  'deletedAtIso', 'deletedByName', 'deletedByEmail', 'deletedByRole', 'deletionReason',
] as const;

const SALES_TARGET_FIELDS = [
  'code', 'ownerId', 'employeeId', 'portalKey', 'employeeName', 'employeeMec',
  'employeeDepartment', 'title', 'periodLabel', 'periodType', 'startDate', 'endDate',
  'targetAmount', 'achievedAmount', 'achievementPercent', 'currency', 'status', 'outcome',
  'assignedByName', 'assignedByEmail', 'assignedByRole', 'assignedAtIso',
  'evaluationNote', 'evaluatedByName', 'evaluatedByEmail', 'evaluatedAtIso',
  'workerEvalResponseStatus', 'workerEvalResponseNote', 'workerEvalRespondedAtIso',
  'disobedienceRecordedAtIso', 'disobedienceRecordedByName', 'disobedienceRecordedByEmail',
  'disobedienceNote',
  'deletedAtIso', 'deletedByName', 'deletedByEmail', 'deletedByRole', 'deletionReason',
  'notes',
] as const;

const WORKER_DELIVERY_FIELDS = [
  'ownerId', 'employeeId', 'portalKey', 'employeeName', 'employeeMec',
  'employeeDepartment', 'category', 'title', 'documentCode', 'summary',
  'documentContent', 'attachmentName', 'attachmentMime', 'attachmentDataUrl',
  'sourceType', 'sourceId', 'relatedRequestId', 'requiresAcknowledgement',
  'status', 'sentByName', 'sentByEmail', 'sentAtIso', 'readAtIso',
  'acknowledgedAtIso',
] as const;

const EPHEMERIS_DEF_FIELDS = [
  'docType', 'ownerId', 'builtinKey', 'title', 'description', 'category', 'recurrence',
  'month', 'day', 'oneTimeYear', 'active', 'suggestMural', 'muralLeadDays',
  'muralCategory', 'muralTitleTemplate', 'muralBodyTemplate', 'suggestActivity',
  'activityLeadDays', 'activityKind', 'activityCategory', 'activityTitleTemplate',
  'activityDescTemplate', 'activityDefaultTime', 'activityDefaultLocation',
  'createdByName', 'createdByEmail',
] as const;

const EPHEMERIS_ACTION_FIELDS = [
  'docType', 'ownerId', 'occurrenceKey', 'ephemerisId', 'ephemerisTitle', 'occurrenceDateIso',
  'muralStatus', 'muralPostId', 'muralActedAtIso', 'muralActedByName',
  'activityStatus', 'activityId', 'activityActedAtIso', 'activityActedByName',
] as const;

const EPHEMERIS_CONGRATS_CFG_FIELDS = [
  'docType', 'ownerId', 'autoSendEnabled',
  'birthdayEnabled', 'birthdayPublishMural', 'birthdaySubjectTemplate', 'birthdayBodyTemplate',
  'seniorityEnabled', 'seniorityPublishMural', 'senioritySubjectTemplate', 'seniorityBodyTemplate',
  'companyAnniversaryEnabled', 'companyAnniversarySubjectTemplate', 'companyAnniversaryBodyTemplate',
  'updatedByName', 'updatedByEmail',
] as const;

const EPHEMERIS_CONGRATS_LOG_FIELDS = [
  'docType', 'ownerId', 'kind', 'occurrenceYear', 'occurrenceDateIso',
  'targetId', 'targetName', 'recipientEmails', 'recipientCount',
  'milestoneNumber', 'subject', 'status', 'channel', 'errorMessage',
  'sentAtIso', 'triggeredByMode', 'triggeredByName',
] as const;

const VITRINA_CONFIG_FIELDS = [
  'ownerId', 'vitrinaKey', 'themeMode', 'themeAccent', 'themeSeasonalAuto',
  'lexinaEnabled', 'lexinaEngineMode', 'lexinaResponseStyle',
  'lexinaAllowWebSearch', 'lexinaAllowWorkerContext', 'lexinaWelcomeMessage',
  'lexinaCustomInstructions', 'lexinaAllowedTopics', 'lexinaBlockedTopics',
  'lexinaAvatarUrl', 'gamificationEnabled', 'gamificationShowLeaderboard',
  'companyName', 'companyNif', 'companyAddress', 'companyCity',
  'companyPhone', 'companyEmail', 'companyWebsite',
  'companyLegalRepresentative', 'companyLegalRepresentativeRole',
  'companyLogoUrl', 'companySignatureUrl', 'companyStampUrl', 'companyStampText',
] as const;

const VITRINA_NOTICE_FIELDS = [
  'ownerId', 'vitrinaKey', 'category', 'title', 'body', 'pinned', 'published',
  'authorName', 'authorEmail', 'publishedAtIso', 'expiresAtIso', 'sourceHrDocId',
  'attachmentName', 'attachmentMime', 'attachmentUrl',
] as const;

const VITRINA_ACTIVITY_FIELDS = [
  'ownerId', 'vitrinaKey', 'kind', 'category', 'title', 'description',
  'dateIso', 'endDateIso', 'startTime', 'endTime', 'location', 'organizer',
  'targetDepartment', 'mandatory', 'requiresRsvp', 'maxParticipants',
  'status', 'published', 'createdByName', 'createdByEmail',
] as const;

const MURAL_POST_FIELDS = [
  'ownerId', 'vitrinaKey', 'category', 'title', 'body', 'mediaItems',
  'allowReactions', 'allowComments', 'pinned', 'published',
  'targetDepartment', 'publishedAtIso', 'publishedByName', 'publishedByEmail',
] as const;

export async function restoreWorkspaceFromBackup(params: {
  ownerId: string;
  actorEmail?: string;
  actorName?: string;
  backup?: WorkspaceBackupRecord;
  snapshot?: WorkspaceBackupSnapshot;
  collections?: RestoreCollectionKey[];
}): Promise<SelectiveRestoreResult> {
  if (!isValidFirestoreDocId(params.ownerId)) {
    throw new Error('Identificador da organização inválido.');
  }

  let parsed: WorkspaceBackupSnapshot;
  if (params.snapshot) {
    parsed = params.snapshot;
  } else if (params.backup) {
    try {
      parsed = JSON.parse(params.backup.payloadJson) as WorkspaceBackupSnapshot;
    } catch {
      throw new Error('O conteúdo do backup está corrompido ou mal formado.');
    }
  } else {
    throw new Error('Nenhum snapshot ou registo de backup fornecido para restauro.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Snapshot de backup inválido.');
  }

  const actorEmailLower =
    (auth.currentUser?.email || params.actorEmail || '').trim().toLowerCase() ||
    'admin@lexlabora.ao';
  const actorDisplayName = clampStr(
    params.actorName || auth.currentUser?.displayName || actorEmailLower,
    120
  );

  const selected = new Set<RestoreCollectionKey>(
    params.collections && params.collections.length > 0
      ? params.collections
      : ['employees', 'attendanceRecords']
  );

  const snapshotSourceOwner = (parsed.sourceOwnerId || parsed.ownerId || '').trim();
  const isCrossSnapshot = Boolean(snapshotSourceOwner && snapshotSourceOwner !== params.ownerId);

  const resolveDocId = (rawId: string, recOwnerId?: unknown): string => {
    const needsRemap =
      isCrossSnapshot ||
      (typeof recOwnerId === 'string' && recOwnerId.trim() !== '' && recOwnerId !== params.ownerId);
    return needsRemap ? remapCrossDocId(params.ownerId, rawId) : rawId;
  };

  const result: SelectiveRestoreResult = {
    restoredEmployees: 0,
    restoredEmployeeAttachments: 0,
    restoredAttendance: 0,
    restoredWarnings: 0,
    restoredProcesses: 0,
    restoredHrDocuments: 0,
    restoredFollowUps: 0,
    restoredSettlements: 0,
    restoredSettings: 0,
    restoredTeamMembers: 0,
    restoredSignatories: 0,
    restoredLegislation: 0,
    restoredWorkerPortals: 0,
    restoredWorkerTasks: 0,
    restoredSalesTargets: 0,
    restoredEphemerides: 0,
    restoredWorkerDeliveries: 0,
    restoredVitrinaItems: 0,
    skippedCount: 0,
    totalRestored: 0,
  };

  // =========================================================================
  // Stage 1: Company Settings, Team Members, Signatories & Legislation Library
  // =========================================================================
  let activeVitrinaKey = '';
  const settingsMap = await fetchExistingDocsMap('companySettings', [params.ownerId]);
  const existingSettingsEntry = settingsMap.get(params.ownerId);
  const existingSettingsData = (existingSettingsEntry?.data || {}) as Record<string, unknown>;
  if (typeof existingSettingsData.workerVitrinaKey === 'string' && isValidPortalKeyStr(existingSettingsData.workerVitrinaKey)) {
    activeVitrinaKey = existingSettingsData.workerVitrinaKey;
  }

  if (selected.has('companySettings') && parsed.companySettings && typeof parsed.companySettings === 'object') {
    const rawSettings = parsed.companySettings as Record<string, unknown>;
    const baseDefaults = defaultCompanySettings(params.ownerId) as unknown as Record<string, unknown>;

    const mergedRaw: Record<string, unknown> = {
      ...(existingSettingsEntry?.exists ? existingSettingsData : baseDefaults),
      ...pickAllowedFields(rawSettings, COMPANY_SETTINGS_FIELDS),
      ownerId: params.ownerId,
    };

    if (params.backup && !params.backup.includesMedia) {
      if (typeof existingSettingsData.logoDataUrl === 'string' && existingSettingsData.logoDataUrl) {
        mergedRaw.logoDataUrl = existingSettingsData.logoDataUrl;
      }
      if (typeof existingSettingsData.signatureDataUrl === 'string' && existingSettingsData.signatureDataUrl) {
        mergedRaw.signatureDataUrl = existingSettingsData.signatureDataUrl;
      }
      if (typeof existingSettingsData.stampDataUrl === 'string' && existingSettingsData.stampDataUrl) {
        mergedRaw.stampDataUrl = existingSettingsData.stampDataUrl;
      }
      if (typeof existingSettingsData.lexinaAvatarDataUrl === 'string' && existingSettingsData.lexinaAvatarDataUrl) {
        mergedRaw.lexinaAvatarDataUrl = existingSettingsData.lexinaAvatarDataUrl;
      }
    }

    if (typeof existingSettingsData.workerVitrinaKey === 'string' && isValidPortalKeyStr(existingSettingsData.workerVitrinaKey)) {
      mergedRaw.workerVitrinaKey = existingSettingsData.workerVitrinaKey;
    } else if (typeof mergedRaw.workerVitrinaKey !== 'string' || !isValidPortalKeyStr(mergedRaw.workerVitrinaKey)) {
      mergedRaw.workerVitrinaKey = '';
    }
    if (!activeVitrinaKey && isValidPortalKeyStr(mergedRaw.workerVitrinaKey)) {
      activeVitrinaKey = mergedRaw.workerVitrinaKey;
    }

    if (
      typeof existingSettingsData.emailSenderConfigJson === 'string' &&
      existingSettingsData.emailSenderConfigJson &&
      !rawSettings.emailSenderConfigJson
    ) {
      mergedRaw.emailSenderConfigJson = existingSettingsData.emailSenderConfigJson;
    }

    mergedRaw.companyName = clampStr(String(mergedRaw.companyName || 'Empresa'), 160) || 'Empresa';
    mergedRaw.warningPrefix = clampStr(String(mergedRaw.warningPrefix || 'ADV'), 20) || 'ADV';
    mergedRaw.pdPrefix = clampStr(String(mergedRaw.pdPrefix || 'PD'), 20) || 'PD';
    mergedRaw.logoDataUrl = sanitizeImageDataUrl(mergedRaw.logoDataUrl, 150000);
    mergedRaw.signatureDataUrl = sanitizeImageDataUrl(mergedRaw.signatureDataUrl, 150000);
    mergedRaw.stampDataUrl = sanitizeImageDataUrl(mergedRaw.stampDataUrl, 150000);
    mergedRaw.lexinaAvatarDataUrl = sanitizeImageDataUrl(mergedRaw.lexinaAvatarDataUrl, 150000);
    mergedRaw.lexinaAgentConfigJson = clampStr(String(mergedRaw.lexinaAgentConfigJson || ''), 24000);
    mergedRaw.emailSenderConfigJson = clampStr(String(mergedRaw.emailSenderConfigJson || ''), 4000);
    mergedRaw.driveArchiveConfigJson = clampStr(String(mergedRaw.driveArchiveConfigJson || ''), 4000);
    mergedRaw.backupConfigJson = clampStr(String(mergedRaw.backupConfigJson || ''), 4000);
    mergedRaw.foundingDate = clampStr(String(mergedRaw.foundingDate || ''), 20);
    mergedRaw.nextWarningNumber = Math.min(999999, Math.max(1, Number(mergedRaw.nextWarningNumber) || 1));
    mergedRaw.nextPdNumber = Math.min(999999, Math.max(1, Number(mergedRaw.nextPdNumber) || 1));
    mergedRaw.convocationMinDays = Math.min(60, Math.max(1, Number(mergedRaw.convocationMinDays) || 3));
    mergedRaw.decisionMaxDays = Math.min(180, Math.max(1, Number(mergedRaw.decisionMaxDays) || 30));
    mergedRaw.prescriptionDays = Math.min(180, Math.max(1, Number(mergedRaw.prescriptionDays) || 20));
    if (!['grande', 'media', 'pequena', 'micro'].includes(String(mergedRaw.companySize))) {
      delete mergedRaw.companySize;
    }

    const cleanSettings = pickAllowedFields(mergedRaw, COMPANY_SETTINGS_FIELDS);
    if (existingSettingsEntry?.exists) {
      const { ownerId: _o, ...updateSettings } = cleanSettings;
      await commitWriteOpsInChunks([
        {
          segments: ['companySettings', params.ownerId],
          mode: 'update',
          data: {
            ...updateSettings,
            updatedAt: serverTimestamp(),
          },
        },
      ]);
    } else {
      await commitWriteOpsInChunks([
        {
          segments: ['companySettings', params.ownerId],
          mode: 'set',
          data: {
            ...cleanSettings,
            ownerId: params.ownerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        },
      ]);
    }
    result.restoredSettings = 1;
  }

  if (selected.has('teamMembers') && Array.isArray(parsed.teamMembers) && parsed.teamMembers.length > 0) {
    const validCandidates = parsed.teamMembers
      .map((m) => {
        const emailLower = clampStr(String(m?.email || '').toLowerCase(), 120);
        if (!VALID_EMAIL_LOWER_RE.test(emailLower)) return null;
        const targetId = `${params.ownerId}__${safeEmailKeyLocal(emailLower)}`;
        if (!isValidFirestoreDocId(targetId)) return null;
        return { m, emailLower, targetId };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const existingMap = await fetchExistingDocsMap(
      'teamMembers',
      validCandidates.map((x) => x.targetId)
    );
    const teamOps: StagedWriteOp[] = [];
    for (const { m, emailLower, targetId } of validCandidates) {
      const existing = existingMap.get(targetId);
      const raw = m as unknown as Record<string, unknown>;
      const validMenus = Array.isArray(raw.allowedMenus)
        ? (raw.allowedMenus.filter((id): id is ClientMenuId =>
            CLIENT_MENU_IDS.includes(id as ClientMenuId)
          ) as ClientMenuId[]).slice(0, 15)
        : undefined;
      const hashStr =
        typeof raw.provisionalPasswordHash === 'string' && VALID_HEX64_RE.test(raw.provisionalPasswordHash)
          ? raw.provisionalPasswordHash
          : '';
      const baseNormalized: Record<string, unknown> = {
        name: clampStr(String(raw.name || emailLower), 120) || emailLower,
        role: ['admin', 'instrutor', 'membro'].includes(String(raw.role)) ? raw.role : 'membro',
        title: clampStr(String(raw.title || ''), 120),
        department: clampStr(String(raw.department || ''), 100),
        signatureDataUrl: sanitizeImageDataUrl(raw.signatureDataUrl, 150000),
        active: typeof raw.active === 'boolean' ? raw.active : true,
        ...(raw.adminLevel === 'superior' || raw.adminLevel === 'nivel_2'
          ? { adminLevel: raw.adminLevel }
          : {}),
        ...(validMenus ? { allowedMenus: validMenus } : {}),
        ...(hashStr ? { provisionalPasswordHash: hashStr } : {}),
        ...(typeof raw.mustChangePasswordOnFirstLogin === 'boolean'
          ? { mustChangePasswordOnFirstLogin: raw.mustChangePasswordOnFirstLogin }
          : {}),
        ...(raw.provisionalPasswordSetAt
          ? { provisionalPasswordSetAt: clampStr(String(raw.provisionalPasswordSetAt), 40) }
          : {}),
        ...(raw.passwordChangedAt
          ? { passwordChangedAt: clampStr(String(raw.passwordChangedAt), 40) }
          : {}),
        ...(raw.inviteStatus === 'Pendente' ||
        raw.inviteStatus === 'Enviado' ||
        raw.inviteStatus === 'Aceite'
          ? { inviteStatus: raw.inviteStatus }
          : {}),
        ...(raw.inviteSentAt ? { inviteSentAt: clampStr(String(raw.inviteSentAt), 40) } : {}),
        ...(raw.inviteAcceptedAt
          ? { inviteAcceptedAt: clampStr(String(raw.inviteAcceptedAt), 40) }
          : {}),
      };
      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        const updatePayload = { ...baseNormalized };
        if (
          !baseNormalized.signatureDataUrl &&
          typeof existing.data?.signatureDataUrl === 'string' &&
          existing.data.signatureDataUrl
        ) {
          updatePayload.signatureDataUrl = existing.data.signatureDataUrl;
        }
        teamOps.push({
          segments: ['teamMembers', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(updatePayload, TEAM_MEMBER_FIELDS.filter((f) => f !== 'ownerId' && f !== 'email')),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        teamOps.push({
          segments: ['teamMembers', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields(baseNormalized, TEAM_MEMBER_FIELDS),
            ownerId: params.ownerId,
            email: emailLower,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }
    const teamRes = await commitWriteOpsResilient(teamOps);
    result.restoredTeamMembers += teamRes.committed;
    result.skippedCount += teamRes.skipped;
  }

  if (
    selected.has('documentSignatories') &&
    Array.isArray(parsed.documentSignatories) &&
    parsed.documentSignatories.length > 0
  ) {
    const candidates = parsed.documentSignatories
      .filter((s) => s && isValidFirestoreDocId(s.id))
      .map((s) => ({ s, targetId: resolveDocId(s.id, s.ownerId) }));
    const existingMap = await fetchExistingDocsMap(
      'documentSignatories',
      candidates.map((x) => x.targetId)
    );
    const sigOps: StagedWriteOp[] = [];
    for (const { s, targetId } of candidates) {
      const existing = existingMap.get(targetId);
      const raw = s as unknown as Record<string, unknown>;
      const sigImg = sanitizeImageDataUrl(raw.signatureDataUrl, 150000);
      const common = {
        name: clampStr(String(raw.name || 'Signatário'), 120) || 'Signatário',
        role: clampStr(String(raw.role || 'Direcção'), 120) || 'Direcção',
        department: clampStr(String(raw.department || ''), 100),
        signatureDataUrl:
          !sigImg && existing?.exists && typeof existing.data?.signatureDataUrl === 'string'
            ? existing.data.signatureDataUrl
            : sigImg,
        isDefault: Boolean(raw.isDefault),
        active: typeof raw.active === 'boolean' ? raw.active : true,
      };
      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        sigOps.push({
          segments: ['documentSignatories', targetId],
          mode: 'update',
          data: { ...common, updatedAt: serverTimestamp() },
        });
      } else {
        sigOps.push({
          segments: ['documentSignatories', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields({ ownerId: params.ownerId, ...common }, DOCUMENT_SIGNATORY_FIELDS),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      result.restoredSignatories += 1;
    }
    if (sigOps.length > 0) await commitWriteOpsInChunks(sigOps);
  }

  if (
    selected.has('legislationSources') &&
    Array.isArray(parsed.legislationSources) &&
    parsed.legislationSources.length > 0
  ) {
    const candidates = parsed.legislationSources
      .filter((l) => l && isValidFirestoreDocId(l.id))
      .map((l) => ({ l, targetId: resolveDocId(l.id, l.ownerId) }));
    const existingMap = await fetchExistingDocsMap(
      'legislationSources',
      candidates.map((x) => x.targetId)
    );
    const legOps: StagedWriteOp[] = [];
    for (const { l, targetId } of candidates) {
      const existing = existingMap.get(targetId);
      const raw = l as unknown as Record<string, unknown>;
      const urlStr = clampStr(String(raw.url || ''), 500);
      const safeUrl = /^https?:\/\//i.test(urlStr) ? urlStr : '';
      const common = {
        title: clampStr(String(raw.title || 'Diploma Legal'), 180) || 'Diploma Legal',
        diplomaRef: clampStr(String(raw.diplomaRef || ''), 120),
        sourceType: ['attachment', 'link', 'text'].includes(String(raw.sourceType))
          ? raw.sourceType
          : 'text',
        url: safeUrl,
        fileName: clampStr(String(raw.fileName || ''), 180),
        fileMime: clampStr(String(raw.fileMime || ''), 100),
        contentText: clampStr(String(raw.contentText || ''), 80000),
        active: typeof raw.active === 'boolean' ? raw.active : true,
        uploadedByName: clampStr(String(raw.uploadedByName || actorDisplayName), 120),
      };
      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        legOps.push({
          segments: ['legislationSources', targetId],
          mode: 'update',
          data: {
            ...common,
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        legOps.push({
          segments: ['legislationSources', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields(
              {
                ownerId: params.ownerId,
                ...common,
                uploadedByEmail: clampStr(String(raw.uploadedByEmail || actorEmailLower), 120),
              },
              LEGISLATION_SOURCE_FIELDS
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }
    const legRes = await commitWriteOpsResilient(legOps);
    result.restoredLegislation += legRes.committed;
    result.skippedCount += legRes.skipped;
  }

  // =========================================================================
  // Stage 2: Employees & Employee Attachments
  // =========================================================================
  const workspaceEmployeeCache = new Map<string, boolean>();
  const ensureEmployeeInWorkspace = async (employeeId: string): Promise<boolean> => {
    if (!isValidFirestoreDocId(employeeId)) return false;
    const cached = workspaceEmployeeCache.get(employeeId);
    if (cached !== undefined) return cached;
    try {
      const snap = await getDoc(doc(db, 'employees', employeeId));
      const ok = snap.exists() && snap.data()?.ownerId === params.ownerId;
      workspaceEmployeeCache.set(employeeId, ok);
      return ok;
    } catch {
      workspaceEmployeeCache.set(employeeId, false);
      return false;
    }
  };

  if (selected.has('employees') && Array.isArray(parsed.employees)) {
    const candidateEmps = parsed.employees
      .filter((emp) => emp && isValidFirestoreDocId(emp.id))
      .map((emp) => ({
        emp,
        targetId: resolveDocId(emp.id, emp.ownerId),
      }));

    const existingMap = await fetchExistingDocsMap(
      'employees',
      candidateEmps.map((x) => x.targetId)
    );
    const stage2Ops: StagedWriteOp[] = [];

    for (const { emp, targetId } of candidateEmps) {
      const existing = existingMap.get(targetId);
      const raw = emp as unknown as Record<string, unknown>;
      const remappedSupervisorId =
        typeof raw.supervisorId === 'string' && raw.supervisorId.trim()
          ? resolveDocId(raw.supervisorId.trim(), emp.ownerId)
          : '';
      const normalizedRaw: Record<string, unknown> = {
        ...raw,
        ownerId: params.ownerId,
        mecNumber: clampStr(String(raw.mecNumber || 'MEC'), 40) || 'MEC',
        fullName: clampStr(String(raw.fullName || 'Trabalhador'), 160) || 'Trabalhador',
        birthDate: clampStr(String(raw.birthDate || ''), 20),
        admissionDate: clampStr(String(raw.admissionDate || ''), 20),
        role: clampStr(String(raw.role || ''), 120),
        category: clampStr(String(raw.category || ''), 100),
        department: clampStr(String(raw.department || ''), 100),
        maritalStatus: ['Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União de Facto'].includes(
          String(raw.maritalStatus)
        )
          ? raw.maritalStatus
          : 'Solteiro(a)',
        phone: clampStr(String(raw.phone || ''), 40),
        email: clampStr(String(raw.email || ''), 120),
        biNumber: clampStr(String(raw.biNumber || ''), 60),
        nif: clampStr(String(raw.nif || ''), 60),
        inssNumber: clampStr(String(raw.inssNumber || ''), 60),
        contractType: [
          'Tempo Indeterminado',
          'Tempo Determinado',
          'Estágio',
          'Comissão de Serviço',
        ].includes(String(raw.contractType))
          ? raw.contractType
          : 'Tempo Indeterminado',
        workLocation: clampStr(String(raw.workLocation || ''), 140),
        supervisor: clampStr(String(raw.supervisor || ''), 120),
        baseSalary: Math.min(999999999, Math.max(0, Number(raw.baseSalary) || 0)),
        address: clampStr(String(raw.address || ''), 240),
        status: ['Ativo', 'Suspenso', 'Cessado'].includes(String(raw.status))
          ? raw.status
          : 'Ativo',
        notes: clampStr(String(raw.notes || ''), 2000),
        isTeamManager: Boolean(raw.isTeamManager),
        isAdminWorker: Boolean(raw.isAdminWorker),
        hasSalesTarget: Boolean(raw.hasSalesTarget),
        salesTargetCurrency: clampStr(String(raw.salesTargetCurrency || 'AOA'), 10) || 'AOA',
        ...(remappedSupervisorId ? { supervisorId: remappedSupervisorId } : {}),
      };

      if (existing?.exists) {
        if (existing.data?.ownerId && existing.data.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        stage2Ops.push({
          segments: ['employees', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(normalizedRaw, EMPLOYEE_UPDATE_FIELDS),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        stage2Ops.push({
          segments: ['employees', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields(normalizedRaw, EMPLOYEE_FIELDS),
            ownerId: params.ownerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      workspaceEmployeeCache.set(targetId, true);
      result.restoredEmployees += 1;
    }

    if (stage2Ops.length > 0) {
      await commitWriteOpsInChunks(stage2Ops);
    }
  }

  // Stage 2B: Employee Attachments
  if (
    selected.has('employeeAttachments') &&
    Array.isArray(parsed.employeeAttachments) &&
    parsed.employeeAttachments.length > 0
  ) {
    const candidates = parsed.employeeAttachments
      .filter((att) => att && isValidFirestoreDocId(att.id) && isValidFirestoreDocId(att.employeeId))
      .map((att) => ({
        att,
        targetId: resolveDocId(att.id, att.ownerId),
        targetEmployeeId: resolveDocId(att.employeeId, att.ownerId),
      }));

    const existingMap = await fetchExistingDocsMapByPaths(
      candidates.map((c) => ({
        key: `${c.targetEmployeeId}__${c.targetId}`,
        segments: ['employees', c.targetEmployeeId, 'attachments', c.targetId],
      }))
    );

    const attOps: StagedWriteOp[] = [];
    for (const { att, targetId, targetEmployeeId } of candidates) {
      const empOk = await ensureEmployeeInWorkspace(targetEmployeeId);
      if (!empOk) {
        result.skippedCount += 1;
        continue;
      }
      const existing = existingMap.get(`${targetEmployeeId}__${targetId}`);
      const raw = att as unknown as Record<string, unknown>;
      const validCategory = [
        'identificacao',
        'contrato',
        'certificado',
        'atestado_medico',
        'justificativo',
        'fiscal_inss',
        'disciplinar',
        'outro',
      ].includes(String(raw.category))
        ? raw.category
        : 'outro';
      const title = clampStr(String(raw.title || raw.fileName || 'Anexo'), 160) || 'Anexo';
      const notes = clampStr(String(raw.notes || ''), 1000);

      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        attOps.push({
          segments: ['employees', targetEmployeeId, 'attachments', targetId],
          mode: 'update',
          data: {
            title,
            category: validCategory,
            notes,
            updatedAt: serverTimestamp(),
          },
        });
        result.restoredEmployeeAttachments += 1;
      } else {
        const cleanDataUrl = sanitizeUploadDataUrl(raw.fileDataUrl, 560000);
        const fileMime = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(
          String(raw.fileMime)
        )
          ? String(raw.fileMime)
          : 'application/pdf';
        if (!cleanDataUrl) {
          // Cannot create attachment doc in Firestore without its binary fileDataUrl
          result.skippedCount += 1;
          continue;
        }
        attOps.push({
          segments: ['employees', targetEmployeeId, 'attachments', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields(
              {
                ownerId: params.ownerId,
                employeeId: targetEmployeeId,
                title,
                category: validCategory,
                notes,
                fileName: clampStr(String(raw.fileName || 'anexo.pdf'), 160) || 'anexo.pdf',
                fileMime,
                fileDataUrl: cleanDataUrl,
                fileSizeBytes: Math.min(500000, Math.max(0, Number(raw.fileSizeBytes) || 0)),
                sourceType:
                  raw.sourceType === 'worker_personal_doc' ? 'worker_personal_doc' : 'manual',
                ...(raw.sourcePersonalDocId
                  ? { sourcePersonalDocId: clampStr(String(raw.sourcePersonalDocId), 128) }
                  : {}),
                uploadedByName: clampStr(String(raw.uploadedByName || actorDisplayName), 120),
                uploadedByEmail: clampStr(String(raw.uploadedByEmail || actorEmailLower), 120),
                uploadedAtIso:
                  clampStr(String(raw.uploadedAtIso || new Date().toISOString()), 40) ||
                  new Date().toISOString(),
              },
              EMPLOYEE_ATTACHMENT_FIELDS
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        result.restoredEmployeeAttachments += 1;
      }
    }
    if (attOps.length > 0) await commitWriteOpsInChunks(attOps);
  }

  // =========================================================================
  // Stage 3: Warnings, Disciplinary Processes & Attendance Records
  // =========================================================================
  const stage3Ops: StagedWriteOp[] = [];
  const workspaceProcessCache = new Map<string, boolean>();
  const ensureProcessInWorkspace = async (processId: string): Promise<boolean> => {
    if (!isValidFirestoreDocId(processId)) return false;
    const cached = workspaceProcessCache.get(processId);
    if (cached !== undefined) return cached;
    try {
      const snap = await getDoc(doc(db, 'disciplinaryProcesses', processId));
      const ok = snap.exists() && snap.data()?.ownerId === params.ownerId;
      workspaceProcessCache.set(processId, ok);
      return ok;
    } catch {
      workspaceProcessCache.set(processId, false);
      return false;
    }
  };

  if (selected.has('warnings') && Array.isArray(parsed.warnings)) {
    const candidates = parsed.warnings
      .filter((w) => w && isValidFirestoreDocId(w.id))
      .map((w) => ({
        w,
        targetId: resolveDocId(w.id, w.ownerId),
        targetEmployeeId: w.employeeId ? resolveDocId(w.employeeId, w.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMap(
      'warnings',
      candidates.map((x) => x.targetId)
    );

    for (const { w, targetId, targetEmployeeId } of candidates) {
      const empOk = await ensureEmployeeInWorkspace(targetEmployeeId);
      if (!empOk) {
        result.skippedCount += 1;
        continue;
      }

      const existing = existingMap.get(targetId);
      const raw = { ...(w as unknown as Record<string, unknown>) };
      if (!['none', 'pending_worker', 'signed_worker', 'refused_pending_witnesses', 'witnessed_refusal'].includes(String(raw.signatureState))) {
        delete raw.signatureState;
      }
      if (!['nao_aplicavel', 'pendente_aprovacao', 'aprovado', 'rejeitado'].includes(String(raw.approvalStatus))) {
        delete raw.approvalStatus;
      }
      if (raw.approvalNote !== undefined) raw.approvalNote = clampStr(String(raw.approvalNote || ''), 1000);
      if (!['cancelamento', 'anulacao'].includes(String(raw.cancellationType))) {
        delete raw.cancellationType;
      }
      const incomingStatus = String(raw.status || 'Emitida');

      if (existing?.exists) {
        const existingStatus = String(existing.data?.status || '');
        if (
          existing.data?.ownerId !== params.ownerId ||
          ['Cancelada', 'Anulada', 'Arquivada'].includes(existingStatus) ||
          ['Cancelada', 'Anulada'].includes(incomingStatus)
        ) {
          result.skippedCount += 1;
          continue;
        }
        const allowedUpdateKeys = WARNING_FIELDS.filter((k) => !WARNING_UPDATE_IMMUTABLE.has(k));
        const normalizedUpdate = pickAllowedFields(
          {
            ...raw,
            infractionSummary: clampStr(String(raw.infractionSummary || ''), 4000),
            generatedContent: clampStr(String(raw.generatedContent || ''), 25000),
            status: ['Rascunho', 'Emitida', 'Assinada', 'Arquivada'].includes(incomingStatus)
              ? incomingStatus
              : existingStatus,
          },
          allowedUpdateKeys
        );
        stage3Ops.push({
          segments: ['warnings', targetId],
          mode: 'update',
          data: {
            ...normalizedUpdate,
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        const cleanCreate = pickAllowedFields(
          {
            ...raw,
            ownerId: params.ownerId,
            employeeId: targetEmployeeId,
            code: clampStr(String(raw.code || `ADV-${targetId.slice(0, 6)}`), 40),
            employeeName: clampStr(String(raw.employeeName || 'Trabalhador'), 160) || 'Trabalhador',
            templateType: clampStr(String(raw.templateType || 'geral'), 80) || 'geral',
            severity: ['Leve', 'Moderada', 'Grave'].includes(String(raw.severity))
              ? raw.severity
              : 'Leve',
            infractionSummary: clampStr(String(raw.infractionSummary || ''), 4000),
            generatedContent: clampStr(String(raw.generatedContent || ''), 25000),
            status: ['Rascunho', 'Emitida', 'Assinada', 'Arquivada', 'Cancelada', 'Anulada'].includes(
              incomingStatus
            )
              ? incomingStatus
              : 'Emitida',
          },
          WARNING_FIELDS
        );
        stage3Ops.push({
          segments: ['warnings', targetId],
          mode: 'set',
          data: {
            ...cleanCreate,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      result.restoredWarnings += 1;
    }
  }

  if (selected.has('processes') && Array.isArray(parsed.processes)) {
    const candidates = parsed.processes
      .filter((p) => p && isValidFirestoreDocId(p.id))
      .map((p) => ({
        p,
        targetId: resolveDocId(p.id, p.ownerId),
        targetEmployeeId: p.employeeId ? resolveDocId(p.employeeId, p.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMap(
      'disciplinaryProcesses',
      candidates.map((x) => x.targetId)
    );

    for (const { p, targetId, targetEmployeeId } of candidates) {
      const empOk = await ensureEmployeeInWorkspace(targetEmployeeId);
      if (!empOk) {
        result.skippedCount += 1;
        continue;
      }

      const existing = existingMap.get(targetId);
      const raw = { ...(p as unknown as Record<string, unknown>) };
      if (!['none', 'pending_worker', 'signed_worker', 'refused_pending_witnesses', 'witnessed_refusal'].includes(String(raw.convocationSignatureState))) {
        delete raw.convocationSignatureState;
      }
      if (!['nao_aplicavel', 'pendente_aprovacao', 'aprovado', 'rejeitado'].includes(String(raw.approvalStatus))) {
        delete raw.approvalStatus;
      }
      if (raw.approvalNote !== undefined) raw.approvalNote = clampStr(String(raw.approvalNote || ''), 1000);
      if (!['cancelamento', 'anulacao'].includes(String(raw.cancellationType))) {
        delete raw.cancellationType;
      }
      const incomingStatus = String(raw.status || 'Em Curso');

      if (existing?.exists) {
        const existingStatus = String(existing.data?.status || '');
        if (
          existing.data?.ownerId !== params.ownerId ||
          ['Cancelado', 'Anulado', 'Arquivado'].includes(existingStatus) ||
          ['Cancelado', 'Anulado'].includes(incomingStatus)
        ) {
          result.skippedCount += 1;
          continue;
        }
        const allowedUpdateKeys = PROCESS_FIELDS.filter((k) => !PROCESS_UPDATE_IMMUTABLE.has(k));
        stage3Ops.push({
          segments: ['disciplinaryProcesses', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(
              {
                ...raw,
                factsInput: clampStr(String(raw.factsInput || ''), 15000),
                preventiveSuspension: Boolean(raw.preventiveSuspension),
                workerPresent: Boolean(raw.workerPresent),
                docAbertura: clampStr(String(raw.docAbertura || ''), 25000),
                docConvocatoria: clampStr(String(raw.docConvocatoria || ''), 25000),
                docEntrevista: clampStr(String(raw.docEntrevista || ''), 25000),
                docActa: clampStr(String(raw.docActa || ''), 25000),
                docRelatorio: clampStr(String(raw.docRelatorio || ''), 25000),
                docDecisao: clampStr(String(raw.docDecisao || ''), 25000),
              },
              allowedUpdateKeys
            ),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        const cleanCreate = pickAllowedFields(
          {
            ...raw,
            ownerId: params.ownerId,
            employeeId: targetEmployeeId,
            code: clampStr(String(raw.code || `PD-${targetId.slice(0, 6)}`), 40),
            employeeName: clampStr(String(raw.employeeName || 'Trabalhador'), 160) || 'Trabalhador',
            infractionCategory:
              clampStr(String(raw.infractionCategory || 'Geral'), 120) || 'Geral',
            factsInput: clampStr(String(raw.factsInput || ''), 15000),
            currentPhase: [
              'abertura',
              'convocatoria',
              'entrevista',
              'acta',
              'relatorio',
              'decisao',
              'concluido',
            ].includes(String(raw.currentPhase))
              ? raw.currentPhase
              : 'abertura',
            status: [
              'Em Curso',
              'Suspenso',
              'Concluído',
              'Arquivado',
              'Cancelado',
              'Anulado',
            ].includes(incomingStatus)
              ? incomingStatus
              : 'Em Curso',
            preventiveSuspension: Boolean(raw.preventiveSuspension),
            workerPresent: Boolean(raw.workerPresent),
            docAbertura: clampStr(String(raw.docAbertura || ''), 25000),
            docConvocatoria: clampStr(String(raw.docConvocatoria || ''), 25000),
            docEntrevista: clampStr(String(raw.docEntrevista || ''), 25000),
            docActa: clampStr(String(raw.docActa || ''), 25000),
            docRelatorio: clampStr(String(raw.docRelatorio || ''), 25000),
            docDecisao: clampStr(String(raw.docDecisao || ''), 25000),
          },
          PROCESS_FIELDS
        );
        stage3Ops.push({
          segments: ['disciplinaryProcesses', targetId],
          mode: 'set',
          data: {
            ...cleanCreate,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      workspaceProcessCache.set(targetId, true);
      result.restoredProcesses += 1;
    }
  }

  if (selected.has('attendanceRecords') && Array.isArray(parsed.attendanceRecords)) {
    const candidates = parsed.attendanceRecords
      .filter((att) => att && isValidFirestoreDocId(att.id))
      .map((att) => ({
        att,
        targetId: resolveDocId(att.id, att.ownerId),
        targetEmployeeId: att.employeeId ? resolveDocId(att.employeeId, att.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMap(
      'attendanceRecords',
      candidates.map((x) => x.targetId)
    );

    for (const { att, targetId, targetEmployeeId } of candidates) {
      const empOk = await ensureEmployeeInWorkspace(targetEmployeeId);
      if (!empOk) {
        result.skippedCount += 1;
        continue;
      }

      const existing = existingMap.get(targetId);
      const raw = att as unknown as Record<string, unknown>;
      const validDate =
        typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date)
          ? raw.date
          : new Date().toISOString().slice(0, 10);

      const normalizedCommon: Record<string, unknown> = {
        employeeName: clampStr(String(raw.employeeName || 'Trabalhador'), 160),
        employeeMec: clampStr(String(raw.employeeMec || ''), 40),
        employeeDepartment: clampStr(String(raw.employeeDepartment || ''), 100),
        employeeRole: clampStr(String(raw.employeeRole || ''), 120),
        date: validDate,
        endDate:
          typeof raw.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate)
            ? raw.endDate
            : '',
        returnDate:
          typeof raw.returnDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.returnDate)
            ? raw.returnDate
            : '',
        minutesLate: Math.min(1440, Math.max(0, Number(raw.minutesLate) || 0)),
        daysCount: Math.min(365, Math.max(0, Number(raw.daysCount) || 0)),
        justified: ['Justificada', 'Injustificada', 'Pendente'].includes(String(raw.justified))
          ? raw.justified
          : 'Pendente',
        vacationStatus: ['Programada', 'Aprovada', 'Em Gozo', 'Concluída', 'Cancelada'].includes(
          String(raw.vacationStatus)
        )
          ? raw.vacationStatus
          : 'Programada',
        reason: clampStr(String(raw.reason || ''), 500),
        notes: clampStr(String(raw.notes || ''), 2000),
      };

      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        stage3Ops.push({
          segments: ['attendanceRecords', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(normalizedCommon, ATTENDANCE_UPDATE_FIELDS),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        stage3Ops.push({
          segments: ['attendanceRecords', targetId],
          mode: 'set',
          data: {
            ownerId: params.ownerId,
            code: clampStr(String(raw.code || `ASS-${targetId.slice(0, 6)}`), 40),
            recordType: ['atraso', 'falta', 'ferias'].includes(String(raw.recordType))
              ? raw.recordType
              : 'falta',
            employeeId: targetEmployeeId,
            ...normalizedCommon,
            createdByName: clampStr(String(raw.createdByName || actorDisplayName), 120),
            createdByEmail: clampStr(
              String(raw.createdByEmail || actorEmailLower).toLowerCase(),
              120
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      result.restoredAttendance += 1;
    }
  }

  if (stage3Ops.length > 0) {
    await commitWriteOpsInChunks(stage3Ops);
  }

  // =========================================================================
  // Stage 4: Process Follow-Ups, Final Settlements & HR Documents
  // =========================================================================
  const stage4Ops: StagedWriteOp[] = [];

  if (selected.has('followUps') && Array.isArray(parsed.followUps)) {
    const candidates = parsed.followUps
      .filter((f) => f && isValidFirestoreDocId(f.id))
      .map((f) => ({
        f,
        targetId: resolveDocId(f.id, f.ownerId),
        targetProcessId: f.processId ? resolveDocId(f.processId, f.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMap(
      'processFollowUps',
      candidates.map((x) => x.targetId)
    );

    for (const { f, targetId, targetProcessId } of candidates) {
      const procOk = await ensureProcessInWorkspace(targetProcessId);
      if (!procOk) {
        result.skippedCount += 1;
        continue;
      }

      const existing = existingMap.get(targetId);
      const raw = f as unknown as Record<string, unknown>;
      const normalizedMutable: Record<string, unknown> = {
        entryType: ['Atribuição', 'Acompanhamento', 'Diligência', 'Cobrança', 'Conclusão'].includes(
          String(raw.entryType)
        )
          ? raw.entryType
          : 'Acompanhamento',
        title: clampStr(String(raw.title || 'Registo'), 160) || 'Registo',
        notes: clampStr(String(raw.notes || ''), 3000),
        assignedToName: clampStr(String(raw.assignedToName || ''), 120),
        assignedToEmail: clampStr(String(raw.assignedToEmail || ''), 120),
        dueDate: clampStr(String(raw.dueDate || ''), 20),
        priority: ['Normal', 'Alta', 'Urgente'].includes(String(raw.priority))
          ? raw.priority
          : 'Normal',
        status: ['Pendente', 'Em Andamento', 'Concluído'].includes(String(raw.status))
          ? raw.status
          : 'Pendente',
        completedAt: clampStr(String(raw.completedAt || ''), 20),
      };

      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        stage4Ops.push({
          segments: ['processFollowUps', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(normalizedMutable, FOLLOWUP_UPDATE_FIELDS),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        stage4Ops.push({
          segments: ['processFollowUps', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields(
              {
                ownerId: params.ownerId,
                processId: targetProcessId,
                processCode: clampStr(String(raw.processCode || 'PD'), 40) || 'PD',
                employeeName: clampStr(String(raw.employeeName || 'Trabalhador'), 160) || 'Trabalhador',
                authorName: clampStr(String(raw.authorName || actorDisplayName), 120) || 'Sistema',
                authorEmail: actorEmailLower,
                ...normalizedMutable,
              },
              FOLLOWUP_FIELDS
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      result.restoredFollowUps += 1;
    }
  }

  if (selected.has('settlements') && Array.isArray(parsed.settlements)) {
    const candidates = parsed.settlements
      .filter((s) => s && isValidFirestoreDocId(s.id))
      .map((s) => ({
        s,
        targetId: resolveDocId(s.id, s.ownerId),
        targetEmployeeId: s.employeeId ? resolveDocId(s.employeeId, s.ownerId) : '',
        targetProcessId: s.processId ? resolveDocId(s.processId, s.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMap(
      'finalSettlements',
      candidates.map((x) => x.targetId)
    );

    for (const { s, targetId, targetEmployeeId, targetProcessId } of candidates) {
      if (targetEmployeeId && !(await ensureEmployeeInWorkspace(targetEmployeeId))) {
        result.skippedCount += 1;
        continue;
      }
      if (targetProcessId && !(await ensureProcessInWorkspace(targetProcessId))) {
        result.skippedCount += 1;
        continue;
      }

      const existing = existingMap.get(targetId);
      const raw = { ...(s as unknown as Record<string, unknown>) };
      const cleanOtherCredits = Array.isArray(raw.otherCredits)
        ? raw.otherCredits.slice(0, 30).map((item: unknown, idx: number) => {
            const c = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            return {
              id: clampStr(String(c.id || `cr_${idx}`), 64),
              description: clampStr(String(c.description || ''), 200),
              amount: Math.min(999999999, Math.max(0, Number(c.amount) || 0)),
            };
          })
        : [];
      const sanitizedSettlement: Record<string, unknown> = {
        ...raw,
        employeeId: targetEmployeeId,
        processId: targetProcessId,
        processCode: clampStr(String(raw.processCode || ''), 40),
        employeeName: clampStr(String(raw.employeeName || 'Trabalhador'), 160) || 'Trabalhador',
        employeeMec: clampStr(String(raw.employeeMec || ''), 40),
        employeeRole: clampStr(String(raw.employeeRole || ''), 120),
        employeeDepartment: clampStr(String(raw.employeeDepartment || ''), 100),
        baseSalary: Math.min(999999999, Math.max(0, Number(raw.baseSalary) || 0)),
        contractType: ['indeterminado', 'determinado', 'experimental'].includes(
          String(raw.contractType)
        )
          ? raw.contractType
          : 'indeterminado',
        cessationReason: [
          'despedimento_disciplinar',
          'causas_objectivas',
          'sem_justa_causa',
          'caducidade_termo',
          'mutuo_acordo',
          'iniciativa_trabalhador',
        ].includes(String(raw.cessationReason))
          ? raw.cessationReason
          : 'mutuo_acordo',
        seniorityMode: raw.seniorityMode === 'manual' ? 'manual' : 'datas',
        admissionDate: clampStr(String(raw.admissionDate || ''), 20),
        cessationDate: clampStr(String(raw.cessationDate || ''), 20),
        seniorityYears: Math.min(80, Math.max(0, Number(raw.seniorityYears) || 0)),
        seniorityMonths: Math.min(11, Math.max(0, Number(raw.seniorityMonths) || 0)),
        companySize: ['grande', 'media', 'pequena', 'micro'].includes(String(raw.companySize))
          ? raw.companySize
          : 'media',
        dailyDivisor: Number(raw.dailyDivisor) === 22 ? 22 : 30,
        daysWorkedCurrentMonth: Math.min(31, Math.max(0, Number(raw.daysWorkedCurrentMonth) || 0)),
        indemnifyNoticePeriod: Boolean(raw.indemnifyNoticePeriod),
        missingNoticeDays: Math.min(365, Math.max(0, Number(raw.missingNoticeDays) || 0)),
        otherCredits: cleanOtherCredits,
        totalGross: Math.min(9999999999, Math.max(0, Number(raw.totalGross) || 0)),
        resignationLetterDate: clampStr(String(raw.resignationLetterDate || ''), 20),
      };
      if (!['draft', 'archived'].includes(String(sanitizedSettlement.status))) {
        delete sanitizedSettlement.status;
      }
      if (!['nao_aplicavel', 'pendente_aprovacao', 'aprovado', 'rejeitado'].includes(String(sanitizedSettlement.approvalStatus))) {
        delete sanitizedSettlement.approvalStatus;
      }
      if (sanitizedSettlement.approvalNote !== undefined) {
        sanitizedSettlement.approvalNote = clampStr(String(sanitizedSettlement.approvalNote || ''), 1000);
      }

      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        const allowedUpdateKeys = SETTLEMENT_FIELDS.filter(
          (k) => !SETTLEMENT_UPDATE_IMMUTABLE.has(k)
        );
        stage4Ops.push({
          segments: ['finalSettlements', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(sanitizedSettlement, allowedUpdateKeys),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        stage4Ops.push({
          segments: ['finalSettlements', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields(
              {
                ...sanitizedSettlement,
                ownerId: params.ownerId,
                createdByName: clampStr(String(raw.createdByName || actorDisplayName), 120),
                createdByEmail: actorEmailLower,
              },
              SETTLEMENT_FIELDS
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      result.restoredSettlements += 1;
    }
  }

  if (selected.has('hrDocuments') && Array.isArray(parsed.hrDocuments)) {
    const candidates = parsed.hrDocuments
      .filter((d) => d && isValidFirestoreDocId(d.id))
      .map((d) => ({
        d,
        targetId: resolveDocId(d.id, d.ownerId),
        targetEmployeeId: d.employeeId ? resolveDocId(d.employeeId, d.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMap(
      'hrDocuments',
      candidates.map((x) => x.targetId)
    );

    for (const { d, targetId, targetEmployeeId } of candidates) {
      if (targetEmployeeId && !(await ensureEmployeeInWorkspace(targetEmployeeId))) {
        result.skippedCount += 1;
        continue;
      }

      const existing = existingMap.get(targetId);
      const raw = { ...(d as unknown as Record<string, unknown>) };
      if (!['nao_aplicavel', 'pendente_aprovacao', 'aprovado', 'rejeitado'].includes(String(raw.approvalStatus))) {
        delete raw.approvalStatus;
      }
      if (raw.approvalNote !== undefined) raw.approvalNote = clampStr(String(raw.approvalNote || ''), 1000);
      const sanitizedDoc = {
        ...raw,
        employeeId: targetEmployeeId,
        code: clampStr(String(raw.code || `DOC-${targetId.slice(0, 6)}`), 40) || 'DOC',
        title: clampStr(String(raw.title || 'Documento RH'), 180) || 'Documento RH',
        content: clampStr(String(raw.content || 'Documento'), 40000) || 'Documento',
        status: ['Rascunho', 'Emitido', 'Assinado', 'Arquivado'].includes(String(raw.status))
          ? raw.status
          : 'Emitido',
      };

      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        const allowedUpdateKeys = HR_DOC_FIELDS.filter((k) => !HR_DOC_UPDATE_IMMUTABLE.has(k));
        stage4Ops.push({
          segments: ['hrDocuments', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(sanitizedDoc, allowedUpdateKeys),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        stage4Ops.push({
          segments: ['hrDocuments', targetId],
          mode: 'set',
          data: {
            ...pickAllowedFields(
              {
                ...sanitizedDoc,
                ownerId: params.ownerId,
                createdByName: clampStr(String(raw.createdByName || actorDisplayName), 120) || 'Sistema',
                createdByEmail: actorEmailLower,
              },
              HR_DOC_FIELDS
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      result.restoredHrDocuments += 1;
    }
  }

  if (stage4Ops.length > 0) {
    await commitWriteOpsInChunks(stage4Ops);
  }

  // =========================================================================
  // Stage 5: Worker Portals, Tasks, Sales Targets, Ephemerides, Deliveries & Vitrina
  // =========================================================================
  const workspacePortalCache = new Map<string, boolean>();
  const ensurePortalInWorkspace = async (portalKey: string): Promise<boolean> => {
    if (!isValidPortalKeyStr(portalKey)) return false;
    const cached = workspacePortalCache.get(portalKey);
    if (cached !== undefined) return cached;
    try {
      const snap = await getDoc(doc(db, 'workerPortals', portalKey));
      const ok = snap.exists() && snap.data()?.ownerId === params.ownerId;
      workspacePortalCache.set(portalKey, ok);
      return ok;
    } catch {
      workspacePortalCache.set(portalKey, false);
      return false;
    }
  };

  if (selected.has('workerPortals') && Array.isArray(parsed.workerPortals) && parsed.workerPortals.length > 0) {
    const candidates = parsed.workerPortals
      .filter(
        (wp) =>
          wp &&
          isValidPortalKeyStr(wp.portalKey || wp.id) &&
          isValidFirestoreDocId(wp.employeeId) &&
          VALID_HEX64_RE.test(String(wp.currentCredentialHash || ''))
      )
      .map((wp) => {
        const portalKey = String(wp.portalKey || wp.id);
        return {
          wp,
          portalKey,
          targetEmployeeId: resolveDocId(wp.employeeId, wp.ownerId),
        };
      });

    const existingMap = await fetchExistingDocsMapByPaths(
      candidates.map((c) => ({ key: c.portalKey, segments: ['workerPortals', c.portalKey] }))
    );

    const credHashes = candidates.map((c) => String(c.wp.currentCredentialHash));
    const existingCredMap = await fetchExistingDocsMapByPaths(
      credHashes.map((h) => ({ key: h, segments: ['workerCredentials', h] }))
    );

    const wpOps: StagedWriteOp[] = [];
    for (const { wp, portalKey, targetEmployeeId } of candidates) {
      const empOk = await ensureEmployeeInWorkspace(targetEmployeeId);
      if (!empOk) {
        result.skippedCount += 1;
        continue;
      }
      const existing = existingMap.get(portalKey);
      const raw = wp as unknown as Record<string, unknown>;
      const targetVitrina =
        activeVitrinaKey ||
        (isValidPortalKeyStr(raw.vitrinaKey) ? String(raw.vitrinaKey) : '');
      if (!targetVitrina) {
        result.skippedCount += 1;
        continue;
      }
      if (!activeVitrinaKey) activeVitrinaKey = targetVitrina;

      const commonMutable = {
        companyName: clampStr(String(raw.companyName || 'Empresa'), 160) || 'Empresa',
        companyNif: clampStr(String(raw.companyNif || ''), 40),
        companyCity: clampStr(String(raw.companyCity || ''), 100),
        companyLogoUrl: sanitizeImageDataUrl(raw.companyLogoUrl, 150000),
        mecNumber: clampStr(String(raw.mecNumber || 'MEC'), 40) || 'MEC',
        fullName: clampStr(String(raw.fullName || 'Trabalhador'), 160) || 'Trabalhador',
        role: clampStr(String(raw.role || ''), 120),
        department: clampStr(String(raw.department || ''), 100),
        category: clampStr(String(raw.category || ''), 100),
        admissionDate: clampStr(String(raw.admissionDate || ''), 20),
        contractType: [
          'Tempo Indeterminado',
          'Tempo Determinado',
          'Estágio',
          'Comissão de Serviço',
        ].includes(String(raw.contractType))
          ? raw.contractType
          : 'Tempo Indeterminado',
        workLocation: clampStr(String(raw.workLocation || ''), 140),
        email: clampStr(String(raw.email || ''), 120),
        phone: clampStr(String(raw.phone || ''), 40),
        address: clampStr(String(raw.address || ''), 240),
        maritalStatus: ['Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União de Facto'].includes(
          String(raw.maritalStatus)
        )
          ? raw.maritalStatus
          : 'Solteiro(a)',
        emergencyContact: clampStr(String(raw.emergencyContact || ''), 160),
        status: ['Ativo', 'Suspenso', 'Cessado'].includes(String(raw.status))
          ? raw.status
          : 'Ativo',
        active: typeof raw.active === 'boolean' ? raw.active : true,
        mustChangePassword: Boolean(raw.mustChangePassword),
        isTeamManager: Boolean(raw.isTeamManager),
        isAdminWorker: Boolean(raw.isAdminWorker),
        supervisorId: raw.supervisorId ? resolveDocId(String(raw.supervisorId), wp.ownerId) : '',
        supervisorName: clampStr(String(raw.supervisorName || ''), 160),
        pendingProfileUpdate: null as null,
        lastLoginAtIso:
          typeof raw.lastLoginAtIso === 'string' && raw.lastLoginAtIso.length >= 19
            ? clampStr(raw.lastLoginAtIso, 40)
            : '',
      };

      if (existing?.exists) {
        if (existing.data?.ownerId !== params.ownerId) {
          result.skippedCount += 1;
          continue;
        }
        wpOps.push({
          segments: ['workerPortals', portalKey],
          mode: 'update',
          data: {
            ...pickAllowedFields(
              {
                ...commonMutable,
                currentCredentialHash: String(wp.currentCredentialHash),
              },
              WORKER_PORTAL_FIELDS.filter(
                (k) =>
                  k !== 'ownerId' &&
                  k !== 'employeeId' &&
                  k !== 'portalKey' &&
                  k !== 'vitrinaKey'
              )
            ),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        wpOps.push({
          segments: ['workerPortals', portalKey],
          mode: 'set',
          data: {
            ...pickAllowedFields(
              {
                ownerId: params.ownerId,
                employeeId: targetEmployeeId,
                portalKey,
                vitrinaKey: targetVitrina,
                currentCredentialHash: String(wp.currentCredentialHash),
                ...commonMutable,
              },
              WORKER_PORTAL_FIELDS
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        const credHash = String(wp.currentCredentialHash);
        const existingCred = existingCredMap.get(credHash);
        if (!existingCred?.exists) {
          wpOps.push({
            segments: ['workerCredentials', credHash],
            mode: 'set',
            data: {
              ownerId: params.ownerId,
              employeeId: targetEmployeeId,
              portalKey,
              vitrinaKey: targetVitrina,
              mecNumber: commonMutable.mecNumber,
              active: commonMutable.active,
              mustChangePassword: commonMutable.mustChangePassword,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }
      }
      workspacePortalCache.set(portalKey, true);
    }

    const wpRes = await commitWriteOpsResilient(wpOps);
    result.restoredWorkerPortals += wpRes.committed;
    result.skippedCount += wpRes.skipped;
  }

  if (selected.has('workerTasks') && Array.isArray(parsed.workerTasks) && parsed.workerTasks.length > 0) {
    const candidates = parsed.workerTasks
      .filter((t) => t && isValidFirestoreDocId(t.id))
      .map((t) => ({
        t,
        targetId: resolveDocId(t.id, t.ownerId),
        targetEmployeeId: t.employeeId ? resolveDocId(t.employeeId, t.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMapByPaths(
      candidates.map((c) => ({
        key: c.targetId,
        segments: ['hrPortalEvents', params.ownerId, 'tasks', c.targetId],
      }))
    );

    const taskOps: StagedWriteOp[] = [];
    for (const { t, targetId, targetEmployeeId } of candidates) {
      const raw = t as unknown as Record<string, unknown>;
      const assigneeType = raw.assigneeType === 'self' ? 'self' : 'worker';
      if (assigneeType === 'worker' && !(await ensureEmployeeInWorkspace(targetEmployeeId))) {
        result.skippedCount += 1;
        continue;
      }
      const rawPortalKey = String(raw.portalKey || '');
      const portalOk = isValidPortalKeyStr(rawPortalKey)
        ? await ensurePortalInWorkspace(rawPortalKey)
        : false;
      const targetPortalKey = portalOk ? rawPortalKey : '';

      const existing = existingMap.get(targetId);
      const validDueDate =
        typeof raw.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate)
          ? raw.dueDate
          : new Date().toISOString().slice(0, 10);
      const sanitizedTask: Record<string, unknown> = {
        ...raw,
        ownerId: params.ownerId,
        assigneeType,
        employeeId: targetEmployeeId,
        portalKey: targetPortalKey,
        title: clampStr(String(raw.title || 'Tarefa'), 180) || 'Tarefa',
        description: clampStr(String(raw.description || ''), 4000),
        priority: ['Normal', 'Alta', 'Urgente'].includes(String(raw.priority))
          ? raw.priority
          : 'Normal',
        dueDate: validDueDate,
        status: [
          'aguarda_aprovacao',
          'aguarda_aceitacao',
          'em_curso',
          'recusada',
          'concluida',
          'avaliada',
          'cancelada',
        ].includes(String(raw.status))
          ? raw.status
          : 'aguarda_aceitacao',
        origin: raw.origin === 'worker_self' ? 'worker_self' : 'manager_assigned',
        requiresManagerApproval: Boolean(raw.requiresManagerApproval),
        approvalStatus: ['nao_aplicavel', 'pendente', 'aprovada', 'rejeitada'].includes(
          String(raw.approvalStatus)
        )
          ? raw.approvalStatus
          : 'nao_aplicavel',
        countsForGamification:
          typeof raw.countsForGamification === 'boolean' ? raw.countsForGamification : true,
        reminderThresholdDays: Math.min(30, Math.max(1, Number(raw.reminderThresholdDays) || 3)),
        managerReminderCount: Math.min(500, Math.max(0, Number(raw.managerReminderCount) || 0)),
        evaluationStars: Math.min(5, Math.max(0, Number(raw.evaluationStars) || 0)),
      };

      if (existing?.exists) {
        const updatePayload = {
          ...pickAllowedFields(
            sanitizedTask,
            WORKER_TASK_FIELDS.filter(
              (k) =>
                !['ownerId', 'employeeId', 'portalKey', 'assigneeType', 'code', 'origin'].includes(k)
            )
          ),
          updatedAt: serverTimestamp(),
        };
        taskOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'tasks', targetId],
          mode: 'update',
          data: updatePayload,
        });
      } else {
        const setPayload = {
          ...pickAllowedFields(sanitizedTask, WORKER_TASK_FIELDS),
          ownerId: params.ownerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        taskOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'tasks', targetId],
          mode: 'set',
          data: setPayload,
        });
        if (targetPortalKey) {
          taskOps.push({
            segments: ['workerPortals', targetPortalKey, 'tasks', targetId],
            mode: 'set',
            data: setPayload,
          });
        }
      }
      result.restoredWorkerTasks += 1;
    }
    const tRes = await commitWriteOpsResilient(taskOps);
    if (tRes.skipped > 0) result.skippedCount += tRes.skipped;
  }

  if (selected.has('salesTargets') && Array.isArray(parsed.salesTargets) && parsed.salesTargets.length > 0) {
    const candidates = parsed.salesTargets
      .filter((st) => st && isValidFirestoreDocId(st.id) && isValidPortalKeyStr(st.portalKey))
      .map((st) => ({
        st,
        targetId: resolveDocId(st.id, st.ownerId),
        targetEmployeeId: st.employeeId ? resolveDocId(st.employeeId, st.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMapByPaths(
      candidates.map((c) => ({
        key: c.targetId,
        segments: ['hrPortalEvents', params.ownerId, 'salesTargets', c.targetId],
      }))
    );

    const stOps: StagedWriteOp[] = [];
    for (const { st, targetId, targetEmployeeId } of candidates) {
      if (!(await ensureEmployeeInWorkspace(targetEmployeeId))) {
        result.skippedCount += 1;
        continue;
      }
      const existing = existingMap.get(targetId);
      const raw = st as unknown as Record<string, unknown>;
      const sanitizedTarget: Record<string, unknown> = {
        ...raw,
        ownerId: params.ownerId,
        employeeId: targetEmployeeId,
        portalKey: String(raw.portalKey),
        code: clampStr(String(raw.code || `MTV-${targetId.slice(0, 6)}`), 40) || 'MTV',
        employeeName: clampStr(String(raw.employeeName || 'Trabalhador'), 160) || 'Trabalhador',
        employeeMec: clampStr(String(raw.employeeMec || ''), 40),
        employeeDepartment: clampStr(String(raw.employeeDepartment || ''), 100),
        title: clampStr(String(raw.title || 'Meta Comercial'), 180) || 'Meta Comercial',
        periodLabel: clampStr(String(raw.periodLabel || 'Mensal'), 80) || 'Mensal',
        periodType: ['mensal', 'trimestral', 'semestral', 'anual', 'personalizado'].includes(
          String(raw.periodType)
        )
          ? raw.periodType
          : 'mensal',
        startDate: clampStr(String(raw.startDate || new Date().toISOString().slice(0, 10)), 20),
        endDate: clampStr(String(raw.endDate || new Date().toISOString().slice(0, 10)), 20),
        targetAmount: Math.max(1, Number(raw.targetAmount) || 1),
        achievedAmount: Math.max(0, Number(raw.achievedAmount) || 0),
        achievementPercent: Math.min(9999, Math.max(0, Number(raw.achievementPercent) || 0)),
        currency: clampStr(String(raw.currency || 'AOA'), 12) || 'AOA',
        status: ['em_curso', 'aguarda_avaliacao', 'avaliada', 'cancelada'].includes(
          String(raw.status)
        )
          ? raw.status
          : 'em_curso',
        outcome: ['pendente', 'superada', 'atingida', 'parcial', 'nao_atingida'].includes(
          String(raw.outcome)
        )
          ? raw.outcome
          : 'pendente',
        assignedByName: clampStr(String(raw.assignedByName || actorDisplayName), 120) || 'RH',
        assignedByEmail: clampStr(String(raw.assignedByEmail || actorEmailLower), 120),
        assignedByRole: raw.assignedByRole === 'team_manager' ? 'team_manager' : 'hr',
        assignedAtIso: clampStr(String(raw.assignedAtIso || new Date().toISOString()), 40),
        evaluationNote: clampStr(String(raw.evaluationNote || ''), 1500),
        evaluatedByName: clampStr(String(raw.evaluatedByName || ''), 120),
        evaluatedByEmail: clampStr(String(raw.evaluatedByEmail || ''), 120),
        evaluatedAtIso: clampStr(String(raw.evaluatedAtIso || ''), 40),
        notes: clampStr(String(raw.notes || ''), 2000),
      };

      if (existing?.exists) {
        stOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'salesTargets', targetId],
          mode: 'update',
          data: {
            ...pickAllowedFields(
              sanitizedTarget,
              SALES_TARGET_FIELDS.filter(
                (k) => !['ownerId', 'employeeId', 'portalKey', 'code'].includes(k)
              )
            ),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        const setPayload = {
          ...pickAllowedFields(sanitizedTarget, SALES_TARGET_FIELDS),
          ownerId: params.ownerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        stOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'salesTargets', targetId],
          mode: 'set',
          data: setPayload,
        });
        if (await ensurePortalInWorkspace(String(raw.portalKey))) {
          stOps.push({
            segments: ['workerPortals', String(raw.portalKey), 'salesTargets', targetId],
            mode: 'set',
            data: setPayload,
          });
        }
      }
      result.restoredSalesTargets += 1;
    }
    const stRes = await commitWriteOpsResilient(stOps);
    if (stRes.skipped > 0) result.skippedCount += stRes.skipped;
  }

  if (selected.has('ephemerides') && Array.isArray(parsed.ephemeridesRaw) && parsed.ephemeridesRaw.length > 0) {
    const candidates = parsed.ephemeridesRaw
      .filter((e) => e && typeof e.id === 'string' && e.id.length > 0)
      .map((e) => ({ e, docId: String(e.id) }));

    const existingMap = await fetchExistingDocsMapByPaths(
      candidates.map((c) => ({
        key: c.docId,
        segments: ['hrPortalEvents', params.ownerId, 'ephemerides', c.docId],
      }))
    );

    const ephOps: StagedWriteOp[] = [];
    for (const { e, docId } of candidates) {
      const existing = existingMap.get(docId);
      const docType = String(e.docType || '');
      let allowedKeys: readonly string[] | null = null;
      if (docType === 'definition') allowedKeys = EPHEMERIS_DEF_FIELDS;
      else if (docType === 'action') allowedKeys = EPHEMERIS_ACTION_FIELDS;
      else if (docType === 'congrats_config') allowedKeys = EPHEMERIS_CONGRATS_CFG_FIELDS;
      else if (docType === 'congrats_log') allowedKeys = EPHEMERIS_CONGRATS_LOG_FIELDS;

      if (!allowedKeys) {
        result.skippedCount += 1;
        continue;
      }

      if (existing?.exists) {
        if (existing.data?.docType && existing.data.docType !== docType) {
          result.skippedCount += 1;
          continue;
        }
        ephOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'ephemerides', docId],
          mode: 'update',
          data: {
            ...pickAllowedFields({ ...e, ownerId: params.ownerId, docType }, allowedKeys),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        ephOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'ephemerides', docId],
          mode: 'set',
          data: {
            ...pickAllowedFields({ ...e, ownerId: params.ownerId, docType }, allowedKeys),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
      result.restoredEphemerides += 1;
    }
    const ephRes = await commitWriteOpsResilient(ephOps);
    if (ephRes.skipped > 0) result.skippedCount += ephRes.skipped;
  }

  if (
    selected.has('workerDeliveries') &&
    Array.isArray(parsed.workerDeliveries) &&
    parsed.workerDeliveries.length > 0
  ) {
    const candidates = parsed.workerDeliveries
      .filter((d) => d && isValidFirestoreDocId(d.id) && isValidPortalKeyStr(d.portalKey))
      .map((d) => ({
        d,
        targetId: resolveDocId(d.id, d.ownerId),
        targetEmployeeId: d.employeeId ? resolveDocId(d.employeeId, d.ownerId) : '',
      }));

    const existingMap = await fetchExistingDocsMapByPaths(
      candidates.map((c) => ({
        key: c.targetId,
        segments: ['hrPortalEvents', params.ownerId, 'deliveries', c.targetId],
      }))
    );

    const delOps: StagedWriteOp[] = [];
    for (const { d, targetId, targetEmployeeId } of candidates) {
      if (!(await ensureEmployeeInWorkspace(targetEmployeeId))) {
        result.skippedCount += 1;
        continue;
      }
      const existing = existingMap.get(targetId);
      const raw = d as unknown as Record<string, unknown>;
      const title = clampStr(String(raw.title || 'Entrega RH'), 180) || 'Entrega RH';
      const summary = clampStr(String(raw.summary || ''), 1200);
      const status = ['enviado', 'lido', 'confirmado'].includes(String(raw.status))
        ? raw.status
        : 'enviado';
      const readAtIso = clampStr(String(raw.readAtIso || ''), 40);
      const acknowledgedAtIso = clampStr(String(raw.acknowledgedAtIso || ''), 40);

      if (existing?.exists) {
        delOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'deliveries', targetId],
          mode: 'update',
          data: {
            title,
            summary,
            status,
            readAtIso,
            acknowledgedAtIso,
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        const sanitizedDel = {
          ...raw,
          ownerId: params.ownerId,
          employeeId: targetEmployeeId,
          portalKey: String(raw.portalKey),
          employeeName: clampStr(String(raw.employeeName || 'Trabalhador'), 160) || 'Trabalhador',
          employeeMec: clampStr(String(raw.employeeMec || 'MEC'), 40) || 'MEC',
          employeeDepartment: clampStr(String(raw.employeeDepartment || ''), 100),
          title,
          documentCode: clampStr(String(raw.documentCode || ''), 60),
          summary,
          documentContent: clampStr(String(raw.documentContent || ''), 25000),
          attachmentName: clampStr(String(raw.attachmentName || ''), 160),
          attachmentMime: clampStr(String(raw.attachmentMime || ''), 60),
          attachmentDataUrl: sanitizeUploadDataUrl(raw.attachmentDataUrl, 560000),
          sourceId: clampStr(String(raw.sourceId || ''), 128),
          relatedRequestId: clampStr(String(raw.relatedRequestId || ''), 128),
          requiresAcknowledgement: Boolean(raw.requiresAcknowledgement),
          status,
          sentByName: clampStr(String(raw.sentByName || actorDisplayName), 120) || 'RH',
          sentByEmail: clampStr(String(raw.sentByEmail || actorEmailLower), 120) || actorEmailLower,
          sentAtIso:
            typeof raw.sentAtIso === 'string' && raw.sentAtIso.length >= 19
              ? clampStr(raw.sentAtIso, 40)
              : new Date().toISOString(),
          readAtIso,
          acknowledgedAtIso,
        };
        const setPayload = {
          ...pickAllowedFields(sanitizedDel, WORKER_DELIVERY_FIELDS),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        delOps.push({
          segments: ['hrPortalEvents', params.ownerId, 'deliveries', targetId],
          mode: 'set',
          data: setPayload,
        });
        if (await ensurePortalInWorkspace(String(raw.portalKey))) {
          delOps.push({
            segments: ['workerPortals', String(raw.portalKey), 'deliveries', targetId],
            mode: 'set',
            data: setPayload,
          });
        }
      }
      result.restoredWorkerDeliveries += 1;
    }
    const delRes = await commitWriteOpsResilient(delOps);
    if (delRes.skipped > 0) result.skippedCount += delRes.skipped;
  }

  if (selected.has('vitrinaContent')) {
    const targetVitrinaKey =
      activeVitrinaKey ||
      (isValidPortalKeyStr(parsed.vitrinaPortalConfig?.vitrinaKey)
        ? String(parsed.vitrinaPortalConfig?.vitrinaKey)
        : '');

    if (isValidPortalKeyStr(targetVitrinaKey)) {
      const vitrinaOps: StagedWriteOp[] = [];

      if (parsed.vitrinaPortalConfig && typeof parsed.vitrinaPortalConfig === 'object') {
        const rawCfg = parsed.vitrinaPortalConfig as unknown as Record<string, unknown>;
        const cleanCfg = {
          ...pickAllowedFields(
            {
              ...rawCfg,
              ownerId: params.ownerId,
              vitrinaKey: targetVitrinaKey,
              themeMode: rawCfg.themeMode === 'dark' ? 'dark' : 'light',
              themeAccent: ['blue', 'red', 'amber', 'emerald', 'violet'].includes(
                String(rawCfg.themeAccent)
              )
                ? rawCfg.themeAccent
                : 'blue',
              themeSeasonalAuto: Boolean(rawCfg.themeSeasonalAuto),
              lexinaEnabled: typeof rawCfg.lexinaEnabled === 'boolean' ? rawCfg.lexinaEnabled : true,
              lexinaEngineMode:
                rawCfg.lexinaEngineMode === 'gemini' ? 'gemini' : 'app_native',
              lexinaResponseStyle: ['human', 'legal', 'executive'].includes(
                String(rawCfg.lexinaResponseStyle)
              )
                ? rawCfg.lexinaResponseStyle
                : 'human',
              lexinaAllowWebSearch: Boolean(rawCfg.lexinaAllowWebSearch),
              lexinaAllowWorkerContext:
                typeof rawCfg.lexinaAllowWorkerContext === 'boolean'
                  ? rawCfg.lexinaAllowWorkerContext
                  : true,
              lexinaWelcomeMessage: clampStr(String(rawCfg.lexinaWelcomeMessage || ''), 600),
              lexinaCustomInstructions: clampStr(String(rawCfg.lexinaCustomInstructions || ''), 4000),
              lexinaAllowedTopics:
                Array.isArray(rawCfg.lexinaAllowedTopics) && rawCfg.lexinaAllowedTopics.length > 0
                  ? rawCfg.lexinaAllowedTopics.slice(0, 10)
                  : ['portal_ajuda'],
              lexinaBlockedTopics: clampStr(String(rawCfg.lexinaBlockedTopics || ''), 1000),
              lexinaAvatarUrl: sanitizeImageDataUrl(rawCfg.lexinaAvatarUrl, 150000),
              companyLogoUrl: sanitizeImageDataUrl(rawCfg.companyLogoUrl, 150000),
              companySignatureUrl: sanitizeImageDataUrl(rawCfg.companySignatureUrl, 150000),
              companyStampUrl: sanitizeImageDataUrl(rawCfg.companyStampUrl, 150000),
            },
            VITRINA_CONFIG_FIELDS
          ),
          updatedAt: serverTimestamp(),
        };
        vitrinaOps.push({
          segments: ['vitrinaPortals', targetVitrinaKey, 'settings', 'portalConfig'],
          mode: 'set',
          data: cleanCfg,
        });
        result.restoredVitrinaItems += 1;
      }

      if (Array.isArray(parsed.vitrinaNotices) && parsed.vitrinaNotices.length > 0) {
        const candidates = parsed.vitrinaNotices
          .filter((n) => n && isValidFirestoreDocId(n.id))
          .map((n) => ({ n, targetId: resolveDocId(n.id, n.ownerId) }));
        const existingMap = await fetchExistingDocsMapByPaths(
          candidates.map((c) => ({
            key: c.targetId,
            segments: ['vitrinaPortals', targetVitrinaKey, 'notices', c.targetId],
          }))
        );
        for (const { n, targetId } of candidates) {
          const existing = existingMap.get(targetId);
          const raw = n as unknown as Record<string, unknown>;
          const bodyStr = clampStr(String(raw.body || 'Comunicado'), 20000) || 'Comunicado';
          if (existing?.exists) {
            vitrinaOps.push({
              segments: ['vitrinaPortals', targetVitrinaKey, 'notices', targetId],
              mode: 'update',
              data: {
                category: ['comunicado', 'circular', 'aviso', 'beneficio', 'evento'].includes(
                  String(raw.category)
                )
                  ? raw.category
                  : 'comunicado',
                title: clampStr(String(raw.title || 'Comunicado'), 180) || 'Comunicado',
                body: bodyStr,
                pinned: Boolean(raw.pinned),
                published: typeof raw.published === 'boolean' ? raw.published : true,
                expiresAtIso:
                  typeof raw.expiresAtIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.expiresAtIso)
                    ? raw.expiresAtIso
                    : '',
                updatedAt: serverTimestamp(),
              },
            });
          } else {
            vitrinaOps.push({
              segments: ['vitrinaPortals', targetVitrinaKey, 'notices', targetId],
              mode: 'set',
              data: {
                ...pickAllowedFields(
                  {
                    ...raw,
                    ownerId: params.ownerId,
                    vitrinaKey: targetVitrinaKey,
                    category: ['comunicado', 'circular', 'aviso', 'beneficio', 'evento'].includes(
                      String(raw.category)
                    )
                      ? raw.category
                      : 'comunicado',
                    title: clampStr(String(raw.title || 'Comunicado'), 180) || 'Comunicado',
                    body: bodyStr,
                    pinned: Boolean(raw.pinned),
                    published: typeof raw.published === 'boolean' ? raw.published : true,
                    authorName: clampStr(String(raw.authorName || actorDisplayName), 120) || 'RH',
                    authorEmail:
                      clampStr(String(raw.authorEmail || actorEmailLower), 120) || actorEmailLower,
                    publishedAtIso:
                      typeof raw.publishedAtIso === 'string' && raw.publishedAtIso.length >= 19
                        ? clampStr(raw.publishedAtIso, 40)
                        : new Date().toISOString(),
                    expiresAtIso:
                      typeof raw.expiresAtIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.expiresAtIso)
                        ? raw.expiresAtIso
                        : '',
                    sourceHrDocId: clampStr(String(raw.sourceHrDocId || ''), 128),
                  },
                  VITRINA_NOTICE_FIELDS.filter(
                    (f) => f !== 'attachmentName' && f !== 'attachmentMime' && f !== 'attachmentUrl'
                  )
                ),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
            });
          }
          result.restoredVitrinaItems += 1;
        }
      }

      if (Array.isArray(parsed.vitrinaActivities) && parsed.vitrinaActivities.length > 0) {
        const candidates = parsed.vitrinaActivities
          .filter((a) => a && isValidFirestoreDocId(a.id))
          .map((a) => ({ a, targetId: resolveDocId(a.id, a.ownerId) }));
        const existingMap = await fetchExistingDocsMapByPaths(
          candidates.map((c) => ({
            key: c.targetId,
            segments: ['vitrinaPortals', targetVitrinaKey, 'activities', c.targetId],
          }))
        );
        for (const { a, targetId } of candidates) {
          const existing = existingMap.get(targetId);
          const raw = a as unknown as Record<string, unknown>;
          const dateIso =
            typeof raw.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateIso)
              ? raw.dateIso
              : new Date().toISOString().slice(0, 10);
          const mutableAct = {
            kind: raw.kind === 'extra_laboral' ? 'extra_laboral' : 'laboral',
            category: [
              'formacao',
              'reuniao',
              'seguranca_hst',
              'integracao',
              'team_building',
              'desporto_saude',
              'convivio',
              'voluntariado',
              'outro',
            ].includes(String(raw.category))
              ? raw.category
              : 'outro',
            title: clampStr(String(raw.title || 'Actividade'), 180) || 'Actividade',
            description: clampStr(String(raw.description || ''), 8000),
            dateIso,
            endDateIso:
              typeof raw.endDateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDateIso)
                ? raw.endDateIso
                : '',
            startTime: clampStr(String(raw.startTime || '09:00'), 10),
            endTime: clampStr(String(raw.endTime || ''), 10),
            location: clampStr(String(raw.location || ''), 180),
            organizer: clampStr(String(raw.organizer || ''), 120),
            targetDepartment: clampStr(String(raw.targetDepartment || ''), 100),
            mandatory: Boolean(raw.mandatory),
            requiresRsvp: Boolean(raw.requiresRsvp),
            maxParticipants: Math.min(100000, Math.max(0, Number(raw.maxParticipants) || 0)),
            status: ['agendada', 'concluida', 'cancelada'].includes(String(raw.status))
              ? raw.status
              : 'agendada',
            published: typeof raw.published === 'boolean' ? raw.published : true,
          };
          if (existing?.exists) {
            vitrinaOps.push({
              segments: ['vitrinaPortals', targetVitrinaKey, 'activities', targetId],
              mode: 'update',
              data: { ...mutableAct, updatedAt: serverTimestamp() },
            });
          } else {
            vitrinaOps.push({
              segments: ['vitrinaPortals', targetVitrinaKey, 'activities', targetId],
              mode: 'set',
              data: {
                ...pickAllowedFields(
                  {
                    ownerId: params.ownerId,
                    vitrinaKey: targetVitrinaKey,
                    ...mutableAct,
                    createdByName: clampStr(String(raw.createdByName || actorDisplayName), 120) || 'RH',
                    createdByEmail:
                      clampStr(String(raw.createdByEmail || actorEmailLower), 120) ||
                      actorEmailLower,
                  },
                  VITRINA_ACTIVITY_FIELDS
                ),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
            });
          }
          result.restoredVitrinaItems += 1;
        }
      }

      if (Array.isArray(parsed.muralPosts) && parsed.muralPosts.length > 0) {
        const candidates = parsed.muralPosts
          .filter((p) => p && isValidFirestoreDocId(p.id))
          .map((p) => ({ p, targetId: resolveDocId(p.id, p.ownerId) }));
        const existingMap = await fetchExistingDocsMapByPaths(
          candidates.map((c) => ({
            key: c.targetId,
            segments: ['vitrinaPortals', targetVitrinaKey, 'muralPosts', c.targetId],
          }))
        );
        for (const { p, targetId } of candidates) {
          const existing = existingMap.get(targetId);
          const raw = p as unknown as Record<string, unknown>;
          const cleanMedia = Array.isArray(raw.mediaItems)
            ? raw.mediaItems
                .slice(0, 4)
                .filter((m: unknown) => {
                  const mi = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
                  return typeof mi.url === 'string' && mi.url.length > 0 && typeof mi.id === 'string' && mi.id.length > 0;
                })
                .map((m: unknown) => {
                  const mi = m as Record<string, unknown>;
                  return {
                    id: clampStr(String(mi.id), 64),
                    kind: ['image', 'gif', 'video', 'link', 'file'].includes(String(mi.kind))
                      ? mi.kind
                      : 'link',
                    url: String(mi.url),
                    fileName: clampStr(String(mi.fileName || ''), 140),
                    mimeType: clampStr(String(mi.mimeType || ''), 80),
                    caption: clampStr(String(mi.caption || ''), 240),
                  };
                })
            : [];
          const title = clampStr(String(raw.title || ''), 200);
          const body = clampStr(String(raw.body || ''), 12000);
          const safeTitle = !title && !body && cleanMedia.length === 0 ? 'Publicação' : title;
          const mutablePost = {
            category: [
              'novidade',
              'comunicado',
              'celebracao',
              'cultura',
              'reconhecimento',
              'campanha',
              'evento',
              'multimedia',
              'outro',
            ].includes(String(raw.category))
              ? raw.category
              : 'novidade',
            title: safeTitle,
            body,
            mediaItems: cleanMedia,
            allowReactions: typeof raw.allowReactions === 'boolean' ? raw.allowReactions : true,
            allowComments: typeof raw.allowComments === 'boolean' ? raw.allowComments : true,
            pinned: Boolean(raw.pinned),
            published: typeof raw.published === 'boolean' ? raw.published : true,
            targetDepartment: clampStr(String(raw.targetDepartment || ''), 100),
          };
          if (existing?.exists) {
            vitrinaOps.push({
              segments: ['vitrinaPortals', targetVitrinaKey, 'muralPosts', targetId],
              mode: 'update',
              data: { ...mutablePost, updatedAt: serverTimestamp() },
            });
          } else {
            vitrinaOps.push({
              segments: ['vitrinaPortals', targetVitrinaKey, 'muralPosts', targetId],
              mode: 'set',
              data: {
                ...pickAllowedFields(
                  {
                    ownerId: params.ownerId,
                    vitrinaKey: targetVitrinaKey,
                    ...mutablePost,
                    publishedAtIso:
                      typeof raw.publishedAtIso === 'string' && raw.publishedAtIso.length >= 19
                        ? clampStr(raw.publishedAtIso, 40)
                        : new Date().toISOString(),
                    publishedByName:
                      clampStr(String(raw.publishedByName || actorDisplayName), 120) || 'RH',
                    publishedByEmail:
                      clampStr(String(raw.publishedByEmail || actorEmailLower), 120) ||
                      actorEmailLower,
                  },
                  MURAL_POST_FIELDS
                ),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
            });
          }
          result.restoredVitrinaItems += 1;
        }
      }

      const vRes = await commitWriteOpsResilient(vitrinaOps);
      if (vRes.skipped > 0) result.skippedCount += vRes.skipped;
    }
  }

  result.totalRestored =
    result.restoredEmployees +
    result.restoredEmployeeAttachments +
    result.restoredAttendance +
    result.restoredWarnings +
    result.restoredProcesses +
    result.restoredHrDocuments +
    result.restoredFollowUps +
    result.restoredSettlements +
    result.restoredSettings +
    result.restoredTeamMembers +
    result.restoredSignatories +
    result.restoredLegislation +
    result.restoredWorkerPortals +
    result.restoredWorkerTasks +
    result.restoredSalesTargets +
    result.restoredEphemerides +
    result.restoredWorkerDeliveries +
    result.restoredVitrinaItems;

  return result;
}
