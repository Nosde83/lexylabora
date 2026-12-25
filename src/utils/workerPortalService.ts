import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { triggerWorkspaceBackgroundPush } from './notificationEngine';
import type {
  AttendanceRecord,
  CompanySettings,
  ContractType,
  DisciplinaryProcess,
  Employee,
  EmployeeAttachmentCategory,
  EmployeeAttachmentRecord,
  EmployeeStatus,
  EvaluationResponseStatus,
  MaritalStatus,
  SalesTargetOutcome,
  SalesTargetPeriodType,
  SalesTargetRecord,
  SalesTargetStatus,
  WarningRecord,
  WorkerActivityCategory,
  WorkerActivityKind,
  WorkerActivityRecord,
  WorkerActivityRsvpRecord,
  WorkerActivityRsvpResponse,
  WorkerActivityStatus,
  WorkerDeliveryCategory,
  WorkerDeliveryRecord,
  WorkerFeedbackCategory,
  WorkerFeedbackKind,
  WorkerFeedbackPriority,
  WorkerFeedbackRecord,
  WorkerFeedbackStatus,
  WorkerGamificationProfile,
  WorkerLeaderboardEntry,
  WorkerLexinaTopicId,
  WorkerMuralCategory,
  WorkerMuralComment,
  WorkerMuralMediaItem,
  WorkerMuralPost,
  WorkerMuralReaction,
  WorkerMuralReactionType,
  WorkerPendingProfileUpdate,
  WorkerPersonalDocCategory,
  WorkerPersonalDocRecord,
  WorkerPortalConfig,
  WorkerPortalProfile,
  WorkerRequestRecord,
  WorkerRequestType,
  WorkerTaskCategory,
  WorkerTaskPriority,
  WorkerTaskRecord,
  WorkerTaskStatus,
  WorkerTeamMemberRef,
  WorkerVitrinaCategory,
  WorkerVitrinaNotice,
} from '../types';
import {
  CONTRACT_TYPES,
  EMPLOYEE_STATUSES,
  MARITAL_STATUSES,
  WORKER_REQUEST_TYPE_CATALOG,
} from '../types';
import { formatCurrencyAOA, formatDatePt } from './lgtData';
import { formatSalaryNumericAndWordsKz } from './numberToWordsPt';
import {
  buildChunkedPdfUrl,
  buildMuralChunkedVideoUrl,
  decodeBase64ToBytes,
  deriveWorkerCredentialHash,
  encodeBytesToBase64,
  generatePortalSecretKey,
  generateTemporaryWorkerPassword,
  MAX_MURAL_VIDEO_BYTES,
  MAX_PORTAL_PDF_BYTES,
  MURAL_VIDEO_CHUNK_RAW_BYTES,
  normalizeWorkerMec,
  normalizeWorkerPassword,
  parseChunkedPdfUrl,
  parseMuralChunkedVideoUrl,
} from './workerCrypto';
import { computeWorkspaceGamification } from './workerGamification';

function makeDocId(prefix: string): string {
  const rand = generatePortalSecretKey(18);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.slice(0, 80);
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizeSafeLogoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 150000) return '';
  return SAFE_IMAGE_DATA_URL_RE.test(trimmed) ? trimmed : '';
}

function sanitizeContractType(raw: unknown): ContractType {
  if (typeof raw === 'string' && (CONTRACT_TYPES as readonly string[]).includes(raw)) {
    return raw as ContractType;
  }
  return 'Tempo Indeterminado';
}

function sanitizeMaritalStatus(raw: unknown): MaritalStatus {
  if (typeof raw === 'string' && (MARITAL_STATUSES as readonly string[]).includes(raw)) {
    return raw as MaritalStatus;
  }
  return 'Solteiro(a)';
}

function sanitizeEmployeeStatus(raw: unknown): EmployeeStatus {
  if (typeof raw === 'string' && (EMPLOYEE_STATUSES as readonly string[]).includes(raw)) {
    return raw as EmployeeStatus;
  }
  return 'Ativo';
}

/**
 * Ensures the company has a 48-character random vitrinaKey stored on companySettings/{ownerId}.
 */
export async function ensureCompanyVitrinaKey(
  ownerId: string,
  company: CompanySettings | null
): Promise<string> {
  if (company?.workerVitrinaKey && company.workerVitrinaKey.length >= 32) {
    return company.workerVitrinaKey;
  }

  const settingsRef = doc(db, 'companySettings', ownerId);
  try {
    const existingSnap = await getDoc(settingsRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data() as Partial<CompanySettings>;
      if (typeof data.workerVitrinaKey === 'string' && data.workerVitrinaKey.length >= 32) {
        return data.workerVitrinaKey;
      }
      const nextKey = generatePortalSecretKey(48);
      try {
        await updateDoc(settingsRef, {
          workerVitrinaKey: nextKey,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Fallback cleanly if legacy companySettings doc is incomplete — key will still persist on workerPortals
      }
      return nextKey;
    }
  } catch {
    // Fallback cleanly if settings doc cannot be read
  }

  return generatePortalSecretKey(48);
}

/**
 * Creates or rotates a worker's portal credential atomically:
 * - Writes `workerCredentials/{newHash}`
 * - Writes/updates `workerPortals/{portalKey}`
 * - Deletes the previous `workerCredentials/{oldHash}` if rotating
 */
export async function provisionWorkerCredential(params: {
  ownerId: string;
  company: CompanySettings | null;
  employee: Employee;
  existingPortal?: WorkerPortalProfile | null;
  customPassword?: string;
}): Promise<{
  portal: WorkerPortalProfile;
  plainPassword: string;
  isReset: boolean;
}> {
  const { ownerId, company, employee, existingPortal, customPassword } = params;
  const normMec = normalizeWorkerMec(employee.mecNumber);
  if (!normMec) {
    throw new Error('O trabalhador precisa de ter um Nº MEC válido antes de gerar credenciais.');
  }

  const plainPassword =
    customPassword && normalizeWorkerPassword(customPassword).length >= 6
      ? normalizeWorkerPassword(customPassword)
      : generateTemporaryWorkerPassword();

  const credentialHash = await deriveWorkerCredentialHash(normMec, plainPassword);
  const vitrinaKey =
    existingPortal?.vitrinaKey || (await ensureCompanyVitrinaKey(ownerId, company));
  const portalKey = existingPortal?.portalKey || generatePortalSecretKey(48);
  const isReset = Boolean(existingPortal);

  const batch = writeBatch(db);

  // If resetting or MEC changed, remove old credential lookup document so old password stops working immediately
  if (
    existingPortal?.currentCredentialHash &&
    existingPortal.currentCredentialHash !== credentialHash
  ) {
    batch.delete(doc(db, 'workerCredentials', existingPortal.currentCredentialHash));
  }

  const credRef = doc(db, 'workerCredentials', credentialHash);
  batch.set(credRef, {
    ownerId,
    employeeId: employee.id,
    portalKey,
    vitrinaKey,
    mecNumber: normMec,
    active: employee.status !== 'Cessado',
    mustChangePassword: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const safeCompanyName = (company?.companyName || '').trim().slice(0, 160) || 'Lexylabora';
  const safeFullName = (employee.fullName || '').trim().slice(0, 160) || normMec;
  const safeStatus = sanitizeEmployeeStatus(employee.status);

  const portalPayload = {
    ownerId,
    employeeId: employee.id,
    portalKey,
    vitrinaKey,
    currentCredentialHash: credentialHash,
    companyName: safeCompanyName,
    companyNif: (company?.nif || '').slice(0, 40),
    companyCity: (company?.city || 'Luanda').slice(0, 100),
    companyLogoUrl: sanitizeSafeLogoUrl(company?.logoDataUrl),
    mecNumber: normMec,
    fullName: safeFullName,
    role: (employee.role || '').slice(0, 120),
    department: (employee.department || '').slice(0, 100),
    category: (employee.category || '').slice(0, 100),
    admissionDate: (employee.admissionDate || '').slice(0, 20),
    contractType: sanitizeContractType(employee.contractType),
    workLocation: (employee.workLocation || '').slice(0, 140),
    email: (employee.email || '').slice(0, 120),
    phone: (employee.phone || '').slice(0, 40),
    address: (employee.address || '').slice(0, 240),
    maritalStatus: sanitizeMaritalStatus(employee.maritalStatus),
    emergencyContact: (existingPortal?.emergencyContact || '').slice(0, 160),
    status: safeStatus,
    active: safeStatus !== 'Cessado',
    mustChangePassword: true,
    isTeamManager: Boolean(employee.isTeamManager) && safeStatus !== 'Cessado',
    isAdminWorker: Boolean(employee.isAdminWorker) && safeStatus !== 'Cessado',
    supervisorId: (employee.supervisorId || '').slice(0, 128),
    supervisorName: (employee.supervisor || '').slice(0, 160),
    pendingProfileUpdate: existingPortal?.pendingProfileUpdate ?? null,
    lastLoginAtIso: existingPortal?.lastLoginAtIso || '',
    updatedAt: serverTimestamp(),
  };

  const portalRef = doc(db, 'workerPortals', portalKey);
  if (existingPortal) {
    batch.update(portalRef, portalPayload);
  } else {
    batch.set(portalRef, {
      ...portalPayload,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();

  return {
    portal: {
      id: portalKey,
      ...portalPayload,
      createdAt: existingPortal?.createdAt,
    },
    plainPassword,
    isReset,
  };
}

/**
 * Provisions portal credentials in bulk for all employees who do not yet have one.
 * Uses CHUNK_SIZE = 8 so each Firestore commit stays strictly below the 20 rule-lookup
 * (get/exists) ceiling per batch (1 employee lookup per worker + 1 optional team lookup).
 */
export async function bulkProvisionWorkerCredentials(params: {
  ownerId: string;
  company: CompanySettings | null;
  employees: Employee[];
  existingPortalsByEmployeeId: Map<string, WorkerPortalProfile>;
  onProgress?: (completed: number, total: number) => void;
}): Promise<Array<{ employee: Employee; mecNumber: string; plainPassword: string; portalKey: string }>> {
  const { ownerId, company, employees, existingPortalsByEmployeeId, onProgress } = params;
  const targets = employees.filter(
    (emp) =>
      emp.status !== 'Cessado' &&
      normalizeWorkerMec(emp.mecNumber).length > 0 &&
      !existingPortalsByEmployeeId.has(emp.id)
  );

  if (targets.length === 0) return [];

  const vitrinaKey = await ensureCompanyVitrinaKey(ownerId, company);
  const safeCompanyName = (company?.companyName || '').trim().slice(0, 160) || 'Lexylabora';
  const safeCompanyNif = (company?.nif || '').slice(0, 40);
  const safeCompanyCity = (company?.city || 'Luanda').slice(0, 100);
  const safeCompanyLogo = sanitizeSafeLogoUrl(company?.logoDataUrl);

  const results: Array<{
    employee: Employee;
    mecNumber: string;
    plainPassword: string;
    portalKey: string;
  }> = [];

  // Firestore Security Rules allow at most 20 get()/exists() calls per multi-doc batch commit.
  // Each employee triggers employeeBelongsToWorkspace(empId, ownerId); 8 workers/batch guarantees
  // <= 9 unique rule reads (even for team members) and completes 200 workers in ~2-3 seconds.
  const CHUNK_SIZE = 8;
  for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
    const chunk = targets.slice(i, i + CHUNK_SIZE);
    const prepared = await Promise.all(
      chunk.map(async (emp) => {
        const normMec = normalizeWorkerMec(emp.mecNumber);
        const plainPassword = generateTemporaryWorkerPassword();
        const credentialHash = await deriveWorkerCredentialHash(normMec, plainPassword);
        const portalKey = generatePortalSecretKey(48);
        return { emp, normMec, plainPassword, credentialHash, portalKey };
      })
    );

    const batch = writeBatch(db);
    for (const item of prepared) {
      const safeFullName = (item.emp.fullName || '').trim().slice(0, 160) || item.normMec;
      const safeStatus = sanitizeEmployeeStatus(item.emp.status);

      batch.set(doc(db, 'workerCredentials', item.credentialHash), {
        ownerId,
        employeeId: item.emp.id,
        portalKey: item.portalKey,
        vitrinaKey,
        mecNumber: item.normMec,
        active: true,
        mustChangePassword: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'workerPortals', item.portalKey), {
        ownerId,
        employeeId: item.emp.id,
        portalKey: item.portalKey,
        vitrinaKey,
        currentCredentialHash: item.credentialHash,
        companyName: safeCompanyName,
        companyNif: safeCompanyNif,
        companyCity: safeCompanyCity,
        companyLogoUrl: safeCompanyLogo,
        mecNumber: item.normMec,
        fullName: safeFullName,
        role: (item.emp.role || '').slice(0, 120),
        department: (item.emp.department || '').slice(0, 100),
        category: (item.emp.category || '').slice(0, 100),
        admissionDate: (item.emp.admissionDate || '').slice(0, 20),
        contractType: sanitizeContractType(item.emp.contractType),
        workLocation: (item.emp.workLocation || '').slice(0, 140),
        email: (item.emp.email || '').slice(0, 120),
        phone: (item.emp.phone || '').slice(0, 40),
        address: (item.emp.address || '').slice(0, 240),
        maritalStatus: sanitizeMaritalStatus(item.emp.maritalStatus),
        emergencyContact: '',
        status: safeStatus,
        active: true,
        mustChangePassword: true,
        isTeamManager: Boolean(item.emp.isTeamManager),
        isAdminWorker: Boolean(item.emp.isAdminWorker),
        supervisorId: (item.emp.supervisorId || '').slice(0, 128),
        supervisorName: (item.emp.supervisor || '').slice(0, 160),
        pendingProfileUpdate: null,
        lastLoginAtIso: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      results.push({
        employee: item.emp,
        mecNumber: item.normMec,
        plainPassword: item.plainPassword,
        portalKey: item.portalKey,
      });
    }

    await batch.commit();
    onProgress?.(results.length, targets.length);
  }

  return results;
}

/**
 * Activates or suspends a worker's portal access atomically across portal + credential records.
 */
export async function toggleWorkerPortalActive(
  portal: WorkerPortalProfile,
  nextActive: boolean
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', portal.portalKey), {
    active: nextActive,
    updatedAt: serverTimestamp(),
  });
  if (portal.currentCredentialHash) {
    batch.update(doc(db, 'workerCredentials', portal.currentCredentialHash), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

/**
 * Syncs employee core data edits into an existing WorkerPortalProfile if present.
 */
export async function syncEmployeeToWorkerPortal(
  portal: WorkerPortalProfile,
  employee: Employee,
  company: CompanySettings | null
): Promise<void> {
  await updateDoc(doc(db, 'workerPortals', portal.portalKey), {
    companyName: (company?.companyName || portal.companyName || 'Lexylabora').trim().slice(0, 160) || 'Lexylabora',
    companyNif: (company?.nif || portal.companyNif || '').slice(0, 40),
    companyCity: (company?.city || portal.companyCity || 'Luanda').slice(0, 100),
    companyLogoUrl: sanitizeSafeLogoUrl(company?.logoDataUrl || portal.companyLogoUrl),
    fullName: (employee.fullName || portal.fullName || portal.mecNumber).trim().slice(0, 160),
    role: (employee.role || '').slice(0, 120),
    department: (employee.department || '').slice(0, 100),
    category: (employee.category || '').slice(0, 100),
    admissionDate: (employee.admissionDate || '').slice(0, 20),
    contractType: sanitizeContractType(employee.contractType),
    workLocation: (employee.workLocation || '').slice(0, 140),
    email: (employee.email || '').slice(0, 120),
    phone: (employee.phone || '').slice(0, 40),
    address: (employee.address || '').slice(0, 240),
    maritalStatus: sanitizeMaritalStatus(employee.maritalStatus),
    status: sanitizeEmployeeStatus(employee.status),
    isTeamManager: Boolean(employee.isTeamManager) && employee.status !== 'Cessado',
    isAdminWorker: Boolean(employee.isAdminWorker) && employee.status !== 'Cessado',
    supervisorId: (employee.supervisorId || '').slice(0, 128),
    supervisorName: (employee.supervisor || '').slice(0, 160),
    updatedAt: serverTimestamp(),
  });
}

// ---------------------------------------------------------------------------
// Worker-Side Authentication & Actions (Zero-Trust Capability Isolation)
// ---------------------------------------------------------------------------

export interface ActiveWorkerSession {
  credentialHash: string;
  portalKey: string;
  vitrinaKey: string;
  profile: WorkerPortalProfile;
}

/**
 * Authenticates a worker strictly via PBKDF2-SHA256 hash lookup.
 * Returns in-memory session object (never persisted in localStorage/sessionStorage).
 */
export async function authenticateWorker(
  mecNumber: string,
  password: string
): Promise<ActiveWorkerSession> {
  const normMec = normalizeWorkerMec(mecNumber);
  const normPass = normalizeWorkerPassword(password);
  if (!normMec || !normPass) {
    throw new Error('Introduza o seu Nº MEC e a senha de acesso.');
  }

  const hash = await deriveWorkerCredentialHash(normMec, normPass);
  const credSnap = await getDoc(doc(db, 'workerCredentials', hash));
  if (!credSnap.exists()) {
    throw new Error('Credenciais inválidas. Verifique o Nº MEC e a senha fornecida pelos Recursos Humanos.');
  }

  const credData = credSnap.data() as {
    ownerId: string;
    employeeId: string;
    portalKey: string;
    vitrinaKey: string;
    mecNumber: string;
    active: boolean;
  };

  if (!credData.active) {
    throw new Error('O seu acesso ao Portal do Trabalhador encontra-se temporariamente suspenso. Contacte os Recursos Humanos.');
  }

  const portalSnap = await getDoc(doc(db, 'workerPortals', credData.portalKey));
  if (!portalSnap.exists()) {
    throw new Error('Perfil do trabalhador não encontrado. Contacte os Recursos Humanos.');
  }

  const profile = {
    id: portalSnap.id,
    ...(portalSnap.data() as Omit<WorkerPortalProfile, 'id'>),
  };

  if (!profile.active) {
    throw new Error('A sua conta no Portal do Trabalhador está inactiva. Contacte os Recursos Humanos.');
  }

  // Record last login timestamp (non-blocking)
  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'workerPortals', profile.portalKey), {
      lastLoginAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
    profile.lastLoginAtIso = nowIso;
  } catch {
    // Non-fatal
  }

  return {
    credentialHash: hash,
    portalKey: profile.portalKey,
    vitrinaKey: profile.vitrinaKey,
    profile,
  };
}

/**
 * Restores a remembered worker session after verifying the signed server cookie.
 * Always re-verifies against Firestore that the portal is still active and that
 * the credentialHash matches currentCredentialHash (immediately revoking old sessions
 * if HR rotated or deactivated the worker's access).
 */
export async function restoreWorkerSession(
  portalKey: string,
  credentialHash: string
): Promise<ActiveWorkerSession | null> {
  if (!portalKey || !credentialHash) return null;
  try {
    const portalSnap = await getDoc(doc(db, 'workerPortals', portalKey));
    if (!portalSnap.exists()) return null;

    const profile = {
      id: portalSnap.id,
      ...(portalSnap.data() as Omit<WorkerPortalProfile, 'id'>),
    };

    if (!profile.active) return null;
    if (profile.currentCredentialHash !== credentialHash) return null;

    return {
      credentialHash,
      portalKey: profile.portalKey,
      vitrinaKey: profile.vitrinaKey,
      profile,
    };
  } catch {
    return null;
  }
}

/**
 * Allows the authenticated worker to change their password atomically:
 * verifies current password, creates new credential hash doc, updates workerPortal, deletes old hash doc.
 */
export async function changeWorkerPassword(params: {
  session: ActiveWorkerSession;
  currentPassword: string;
  newPassword: string;
}): Promise<string> {
  const { session, currentPassword, newPassword } = params;
  const cleanNew = normalizeWorkerPassword(newPassword);
  if (cleanNew.length < 6) {
    throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
  }
  if (cleanNew.length > 64) {
    throw new Error('A nova senha não pode exceder 64 caracteres.');
  }

  const currentHash = await deriveWorkerCredentialHash(session.profile.mecNumber, currentPassword);
  if (currentHash !== session.credentialHash) {
    throw new Error('A senha actual está incorrecta.');
  }

  const newHash = await deriveWorkerCredentialHash(session.profile.mecNumber, cleanNew);
  if (newHash === currentHash) {
    throw new Error('A nova senha deve ser diferente da senha actual.');
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerCredentials', newHash), {
    ownerId: session.profile.ownerId,
    employeeId: session.profile.employeeId,
    portalKey: session.portalKey,
    vitrinaKey: session.vitrinaKey,
    mecNumber: session.profile.mecNumber,
    active: true,
    mustChangePassword: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'workerPortals', session.portalKey), {
    currentCredentialHash: newHash,
    mustChangePassword: false,
    updatedAt: serverTimestamp(),
  });

  batch.delete(doc(db, 'workerCredentials', currentHash));
  await batch.commit();

  return newHash;
}

/**
 * Worker submits a new HR request (dual-write to worker's private subcollection + HR inbox atomically).
 */
export async function submitWorkerRequest(params: {
  profile: WorkerPortalProfile;
  requestType: WorkerRequestType;
  subject: string;
  details: string;
  referencePeriod: string;
}): Promise<string> {
  const { profile, requestType, subject, details, referencePeriod } = params;
  const reqId = makeDocId('req');
  const nowIso = new Date().toISOString();

  const payload = {
    ownerId: profile.ownerId,
    employeeId: profile.employeeId,
    portalKey: profile.portalKey,
    employeeName: profile.fullName.slice(0, 160),
    employeeMec: profile.mecNumber.slice(0, 40),
    employeeDepartment: (profile.department || '').slice(0, 100),
    employeeRole: (profile.role || '').slice(0, 120),
    requestType,
    subject: subject.trim().slice(0, 160),
    details: details.trim().slice(0, 3000),
    referencePeriod: referencePeriod.trim().slice(0, 80),
    status: 'pendente' as const,
    hrResponseNote: '',
    handledByName: '',
    handledByEmail: '',
    handledAtIso: '',
    responseDeliveryId: '',
    editedAtIso: '',
    archived: false,
    archivedAtIso: '',
    createdAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerPortals', profile.portalKey, 'requests', reqId), payload);
  batch.set(doc(db, 'hrPortalEvents', profile.ownerId, 'requests', reqId), payload);
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: profile.ownerId,
    portalKey: profile.portalKey,
    title: `Nova Solicitação · ${profile.fullName}`,
    body: `${subject.trim()}${profile.mecNumber ? ` (${profile.mecNumber})` : ''}`,
    tag: `portal-req-${reqId}`,
    section: 'portal_trabalhador',
    hubTab: 'requests',
    targetRoles: ['admin', 'superior'],
  });

  return reqId;
}

/**
 * Worker (while pendente) or HR edits a worker request atomically across both collections.
 */
export async function updateWorkerRequest(params: {
  request: WorkerRequestRecord;
  requestType: WorkerRequestType;
  subject: string;
  details: string;
  referencePeriod: string;
  hrResponseNote?: string;
}): Promise<void> {
  const { request, requestType, subject, details, referencePeriod, hrResponseNote } = params;
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    requestType,
    subject: subject.trim().slice(0, 160),
    details: details.trim().slice(0, 3000),
    referencePeriod: referencePeriod.trim().slice(0, 80),
    editedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };
  if (hrResponseNote !== undefined) {
    patch.hrResponseNote = hrResponseNote.trim().slice(0, 2000);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', request.portalKey, 'requests', request.id), patch);
  batch.update(doc(db, 'hrPortalEvents', request.ownerId, 'requests', request.id), patch);
  await batch.commit();
}

/**
 * Archives or unarchives a worker request atomically across HR inbox & worker portal.
 */
export async function archiveWorkerRequest(
  request: WorkerRequestRecord,
  archived: boolean
): Promise<void> {
  const nowIso = new Date().toISOString();
  const patch = {
    archived,
    archivedAtIso: archived ? nowIso : '',
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', request.portalKey, 'requests', request.id), patch);
  batch.update(doc(db, 'hrPortalEvents', request.ownerId, 'requests', request.id), patch);
  await batch.commit();
}

/**
 * Permanently deletes a still-pending/cancelled worker request initiated by the worker itself.
 */
export async function deleteWorkerRequest(request: WorkerRequestRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'workerPortals', request.portalKey, 'requests', request.id));
  batch.delete(doc(db, 'hrPortalEvents', request.ownerId, 'requests', request.id));
  await batch.commit();
}

/**
 * Soft-deletes a worker request on behalf of HR / Superior Hierárquico with a mandatory justification,
 * keeping the audit trail visible in both Admin and Worker portals.
 */
export async function softDeleteWorkerRequestByHr(params: {
  request: WorkerRequestRecord;
  deletionReason: string;
  deletedByName: string;
  deletedByEmail: string;
}): Promise<void> {
  const cleanReason = params.deletionReason.trim().slice(0, 1500);
  if (cleanReason.length < 5) {
    throw new Error('Indique uma justificação com pelo menos 5 caracteres para apagar a solicitação.');
  }
  const nowIso = new Date().toISOString();
  const patch = {
    deletedAtIso: nowIso,
    deletedByName: params.deletedByName.trim().slice(0, 120) || 'Recursos Humanos',
    deletedByEmail: (params.deletedByEmail || '').trim().toLowerCase().slice(0, 120),
    deletedByRole: 'hr' as const,
    deletionReason: cleanReason,
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', params.request.portalKey, 'requests', params.request.id), patch);
  batch.update(doc(db, 'hrPortalEvents', params.request.ownerId, 'requests', params.request.id), patch);
  await batch.commit();
}

/**
 * Worker cancels a still-pending HR request atomically.
 */
export async function cancelWorkerRequest(request: WorkerRequestRecord): Promise<void> {
  const batch = writeBatch(db);
  const patch = {
    status: 'cancelado' as const,
    updatedAt: serverTimestamp(),
  };
  batch.update(doc(db, 'workerPortals', request.portalKey, 'requests', request.id), patch);
  batch.update(doc(db, 'hrPortalEvents', request.ownerId, 'requests', request.id), patch);
  await batch.commit();
}

/**
 * Worker uploads a personal document (dual-write to worker's subcollection + HR review inbox atomically).
 */
export async function uploadWorkerPersonalDoc(params: {
  profile: WorkerPortalProfile;
  category: WorkerPersonalDocCategory;
  title: string;
  notes: string;
  fileName: string;
  fileMime: string;
  fileDataUrl: string;
  fileSizeBytes: number;
}): Promise<string> {
  const { profile, category, title, notes, fileName, fileMime, fileDataUrl, fileSizeBytes } = params;
  const docId = makeDocId('pdoc');
  const nowIso = new Date().toISOString();

  const payload = {
    ownerId: profile.ownerId,
    employeeId: profile.employeeId,
    portalKey: profile.portalKey,
    employeeName: profile.fullName.slice(0, 160),
    employeeMec: profile.mecNumber.slice(0, 40),
    employeeDepartment: (profile.department || '').slice(0, 100),
    category,
    title: title.trim().slice(0, 160),
    notes: notes.trim().slice(0, 1000),
    fileName: fileName.slice(0, 160),
    fileMime: fileMime.slice(0, 60),
    fileDataUrl,
    fileSizeBytes: Math.max(0, Math.min(500000, Math.round(fileSizeBytes))),
    status: 'pendente' as const,
    reviewNote: '',
    reviewedByName: '',
    reviewedAtIso: '',
    uploadedAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerPortals', profile.portalKey, 'personalDocs', docId), payload);
  batch.set(doc(db, 'hrPortalEvents', profile.ownerId, 'personalDocs', docId), payload);
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: profile.ownerId,
    portalKey: profile.portalKey,
    title: `Novo Documento Pessoal · ${profile.fullName}`,
    body: `${title.trim() || fileName}${profile.mecNumber ? ` (${profile.mecNumber})` : ''}`,
    tag: `portal-pdoc-${docId}`,
    section: 'portal_trabalhador',
    hubTab: 'personalDocs',
    targetRoles: ['admin', 'superior'],
  });

  return docId;
}

/**
 * Worker deletes a personal document that is still pending or rejected.
 */
export async function deleteWorkerPersonalDoc(record: WorkerPersonalDocRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'workerPortals', record.portalKey, 'personalDocs', record.id));
  batch.delete(doc(db, 'hrPortalEvents', record.ownerId, 'personalDocs', record.id));
  await batch.commit();
}

/**
 * Archives or restores a worker personal document across worker portal & HR inbox.
 */
export async function archiveWorkerPersonalDoc(
  record: WorkerPersonalDocRecord,
  archived: boolean
): Promise<void> {
  const nowIso = new Date().toISOString();
  const patch = {
    archived,
    archivedAtIso: archived ? nowIso : '',
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', record.portalKey, 'personalDocs', record.id), patch);
  batch.update(doc(db, 'hrPortalEvents', record.ownerId, 'personalDocs', record.id), patch);
  await batch.commit();
}

/**
 * Worker marks an HR-delivered document as read or formally acknowledged (dual-write atomically).
 */
export async function markWorkerDeliveryReceipt(
  delivery: WorkerDeliveryRecord,
  mode: 'lido' | 'confirmado'
): Promise<void> {
  const nowIso = new Date().toISOString();
  const nextStatus =
    mode === 'confirmado'
      ? 'confirmado'
      : delivery.status === 'confirmado'
      ? 'confirmado'
      : 'lido';

  const patch = {
    status: nextStatus,
    readAtIso: delivery.readAtIso || nowIso,
    acknowledgedAtIso:
      mode === 'confirmado' ? delivery.acknowledgedAtIso || nowIso : delivery.acknowledgedAtIso || '',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', delivery.portalKey, 'deliveries', delivery.id), patch);
  batch.update(doc(db, 'hrPortalEvents', delivery.ownerId, 'deliveries', delivery.id), patch);
  await batch.commit();
}

/**
 * Worker submits an update to their personal contact details for HR validation & sync.
 */
export async function submitWorkerProfileUpdate(
  profile: WorkerPortalProfile,
  update: Omit<WorkerPendingProfileUpdate, 'requestedAtIso'>
): Promise<void> {
  const pending: WorkerPendingProfileUpdate = {
    phone: update.phone.trim().slice(0, 40),
    email: update.email.trim().slice(0, 120),
    address: update.address.trim().slice(0, 240),
    maritalStatus: update.maritalStatus,
    emergencyContact: update.emergencyContact.trim().slice(0, 160),
    note: update.note.trim().slice(0, 600),
    requestedAtIso: new Date().toISOString(),
  };

  await updateDoc(doc(db, 'workerPortals', profile.portalKey), {
    pendingProfileUpdate: pending,
    updatedAt: serverTimestamp(),
  });

  triggerWorkspaceBackgroundPush({
    ownerId: profile.ownerId,
    portalKey: profile.portalKey,
    title: `Actualização de Dados · ${profile.fullName}`,
    body: `Submeteu alteração de contactos/dados pessoais para validação (${profile.mecNumber}).`,
    tag: `portal-prof-${profile.employeeId}-${Date.now()}`,
    section: 'portal_trabalhador',
    hubTab: 'profiles',
    targetRoles: ['admin', 'superior'],
  });
}

// ---------------------------------------------------------------------------
// HR Manager Actions (Service Desk, Direct Document Delivery, Vitrina, Reviews)
// ---------------------------------------------------------------------------

/**
 * HR sends an official document (Warning, PD doc, HR Doc, Settlement, Payslip, or uploaded attachment)
 * directly to the worker's portal. Dual-writes to worker's portal + HR sent history atomically.
 */
export async function sendDocumentToWorkerPortal(params: {
  ownerId: string;
  portal: WorkerPortalProfile;
  category: WorkerDeliveryCategory;
  title: string;
  documentCode?: string;
  summary?: string;
  documentContent?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentDataUrl?: string;
  sourceType: WorkerDeliveryRecord['sourceType'];
  sourceId?: string;
  relatedRequestId?: string;
  requiresAcknowledgement?: boolean;
  sentByName: string;
  sentByEmail: string;
}): Promise<string> {
  const delId = makeDocId('del');
  const nowIso = new Date().toISOString();

  const payload = {
    ownerId: params.ownerId,
    employeeId: params.portal.employeeId,
    portalKey: params.portal.portalKey,
    employeeName: params.portal.fullName.slice(0, 160),
    employeeMec: params.portal.mecNumber.slice(0, 40),
    employeeDepartment: (params.portal.department || '').slice(0, 100),
    category: params.category,
    title: params.title.trim().slice(0, 180),
    documentCode: (params.documentCode || '').trim().slice(0, 60),
    summary: (params.summary || '').trim().slice(0, 1200),
    documentContent: (params.documentContent || '').slice(0, 25000),
    attachmentName: (params.attachmentName || '').slice(0, 160),
    attachmentMime: (params.attachmentMime || '').slice(0, 60),
    attachmentDataUrl: params.attachmentDataUrl || '',
    sourceType: params.sourceType,
    sourceId: (params.sourceId || '').slice(0, 128),
    relatedRequestId: (params.relatedRequestId || '').slice(0, 128),
    requiresAcknowledgement: Boolean(params.requiresAcknowledgement),
    status: 'enviado' as const,
    sentByName: params.sentByName.slice(0, 120),
    sentByEmail: params.sentByEmail.toLowerCase().slice(0, 120),
    sentAtIso: nowIso,
    readAtIso: '',
    acknowledgedAtIso: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerPortals', params.portal.portalKey, 'deliveries', delId), payload);
  batch.set(doc(db, 'hrPortalEvents', params.ownerId, 'deliveries', delId), payload);
  await batch.commit();

  return delId;
}

/**
 * HR responds to a worker request, optionally attaching/emitting a formal document in the same atomic batch.
 */
export async function respondToWorkerRequest(params: {
  request: WorkerRequestRecord;
  status: 'em_tratamento' | 'concluido' | 'recusado';
  hrResponseNote: string;
  handledByName: string;
  handledByEmail: string;
  delivery?: {
    category: WorkerDeliveryCategory;
    title: string;
    documentCode?: string;
    documentContent?: string;
    attachmentName?: string;
    attachmentMime?: string;
    attachmentDataUrl?: string;
    requiresAcknowledgement?: boolean;
  };
}): Promise<string> {
  const { request, status, hrResponseNote, handledByName, handledByEmail, delivery } = params;
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  let deliveryId = request.responseDeliveryId || '';
  if (delivery && (delivery.documentContent?.trim() || delivery.attachmentDataUrl)) {
    deliveryId = makeDocId('del');
    const delPayload = {
      ownerId: request.ownerId,
      employeeId: request.employeeId,
      portalKey: request.portalKey,
      employeeName: request.employeeName.slice(0, 160),
      employeeMec: request.employeeMec.slice(0, 40),
      employeeDepartment: (request.employeeDepartment || '').slice(0, 100),
      category: delivery.category,
      title: delivery.title.trim().slice(0, 180),
      documentCode: (delivery.documentCode || '').trim().slice(0, 60),
      summary: hrResponseNote.trim().slice(0, 1200),
      documentContent: (delivery.documentContent || '').slice(0, 25000),
      attachmentName: (delivery.attachmentName || '').slice(0, 160),
      attachmentMime: (delivery.attachmentMime || '').slice(0, 60),
      attachmentDataUrl: delivery.attachmentDataUrl || '',
      sourceType: 'request_reply' as const,
      sourceId: request.id,
      relatedRequestId: request.id,
      requiresAcknowledgement: Boolean(delivery.requiresAcknowledgement),
      status: 'enviado' as const,
      sentByName: handledByName.slice(0, 120),
      sentByEmail: handledByEmail.toLowerCase().slice(0, 120),
      sentAtIso: nowIso,
      readAtIso: '',
      acknowledgedAtIso: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'workerPortals', request.portalKey, 'deliveries', deliveryId), delPayload);
    batch.set(doc(db, 'hrPortalEvents', request.ownerId, 'deliveries', deliveryId), delPayload);
  }

  const reqPatch = {
    status,
    hrResponseNote: hrResponseNote.trim().slice(0, 2000),
    handledByName: handledByName.slice(0, 120),
    handledByEmail: handledByEmail.toLowerCase().slice(0, 120),
    handledAtIso: nowIso,
    responseDeliveryId: deliveryId,
    updatedAt: serverTimestamp(),
  };

  batch.update(doc(db, 'workerPortals', request.portalKey, 'requests', request.id), reqPatch);
  batch.update(doc(db, 'hrPortalEvents', request.ownerId, 'requests', request.id), reqPatch);
  await batch.commit();

  return deliveryId;
}

/**
 * HR validates or rejects a personal document uploaded by a worker (atomic dual-write).
 */
export async function reviewWorkerPersonalDoc(params: {
  record: WorkerPersonalDocRecord;
  status: 'validado' | 'rejeitado';
  reviewNote: string;
  reviewedByName: string;
}): Promise<void> {
  const { record, status, reviewNote, reviewedByName } = params;
  const patch = {
    status,
    reviewNote: reviewNote.trim().slice(0, 1000),
    reviewedByName: reviewedByName.slice(0, 120),
    reviewedAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', record.portalKey, 'personalDocs', record.id), patch);
  batch.update(doc(db, 'hrPortalEvents', record.ownerId, 'personalDocs', record.id), patch);
  await batch.commit();
}

/**
 * HR approves & applies a worker's submitted personal profile update directly onto employees/{id}
 * and workerPortals/{portalKey} atomically, OR rejects/clears the pending request.
 */
export async function resolveWorkerProfileUpdate(params: {
  portal: WorkerPortalProfile;
  approve: boolean;
}): Promise<void> {
  const { portal, approve } = params;
  const pending = portal.pendingProfileUpdate;
  if (!pending) return;

  const batch = writeBatch(db);
  if (approve) {
    batch.update(doc(db, 'employees', portal.employeeId), {
      phone: pending.phone,
      email: pending.email,
      address: pending.address,
      maritalStatus: pending.maritalStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'workerPortals', portal.portalKey), {
      phone: pending.phone,
      email: pending.email,
      address: pending.address,
      maritalStatus: pending.maritalStatus,
      emergencyContact: pending.emergencyContact,
      pendingProfileUpdate: null,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(doc(db, 'workerPortals', portal.portalKey), {
      pendingProfileUpdate: null,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

function sanitizeNoticePdfAttachment(params: {
  attachmentName?: string;
  attachmentMime?: string;
  attachmentUrl?: string;
}): { attachmentName: string; attachmentMime: string; attachmentUrl: string } {
  const rawUrl = String(params.attachmentUrl || '').trim();
  if (!rawUrl) {
    return { attachmentName: '', attachmentMime: '', attachmentUrl: '' };
  }
  const isChunkedPdf = parseChunkedPdfUrl(rawUrl) !== null;
  const isInlinePdf =
    rawUrl.startsWith('data:application/pdf;base64,') && rawUrl.length >= 40 && rawUrl.length <= 580_000;
  if (!isChunkedPdf && !isInlinePdf) {
    return { attachmentName: '', attachmentMime: '', attachmentUrl: '' };
  }
  const cleanName = String(params.attachmentName || 'comunicado.pdf').trim().slice(0, 140) || 'comunicado.pdf';
  return {
    attachmentName: cleanName,
    attachmentMime: 'application/pdf',
    attachmentUrl: rawUrl,
  };
}

/**
 * Vitrina public notice management (scoped under vitrinaPortals/{vitrinaKey}/notices).
 */
export async function publishVitrinaNotice(params: {
  ownerId: string;
  vitrinaKey: string;
  category: WorkerVitrinaCategory;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  authorName: string;
  authorEmail: string;
  expiresAtIso?: string;
  sourceHrDocId?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentUrl?: string;
}): Promise<string> {
  const noticeId = makeDocId('vit');
  const nowIso = new Date().toISOString();
  const ref = doc(collection(db, 'vitrinaPortals', params.vitrinaKey, 'notices'), noticeId);
  const safeAtt = sanitizeNoticePdfAttachment({
    attachmentName: params.attachmentName,
    attachmentMime: params.attachmentMime,
    attachmentUrl: params.attachmentUrl,
  });

  const batch = writeBatch(db);
  batch.set(ref, {
    ownerId: params.ownerId,
    vitrinaKey: params.vitrinaKey,
    category: params.category,
    title: params.title.trim().slice(0, 180),
    body: params.body.trim().slice(0, 20000),
    pinned: Boolean(params.pinned),
    published: Boolean(params.published),
    authorName: params.authorName.slice(0, 120),
    authorEmail: params.authorEmail.toLowerCase().slice(0, 120),
    publishedAtIso: nowIso,
    expiresAtIso: (params.expiresAtIso || '').slice(0, 20),
    sourceHrDocId: (params.sourceHrDocId || '').slice(0, 128),
    ...(safeAtt.attachmentUrl
      ? {
          attachmentName: safeAtt.attachmentName,
          attachmentMime: safeAtt.attachmentMime,
          attachmentUrl: safeAtt.attachmentUrl,
        }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return noticeId;
}

export async function updateVitrinaNotice(
  notice: WorkerVitrinaNotice,
  patch: Partial<
    Pick<
      WorkerVitrinaNotice,
      | 'category'
      | 'title'
      | 'body'
      | 'pinned'
      | 'published'
      | 'expiresAtIso'
      | 'attachmentName'
      | 'attachmentMime'
      | 'attachmentUrl'
    >
  >
): Promise<void> {
  const ref = doc(db, 'vitrinaPortals', notice.vitrinaKey, 'notices', notice.id);
  const hasAttPatch =
    patch.attachmentUrl !== undefined ||
    patch.attachmentName !== undefined ||
    patch.attachmentMime !== undefined;
  const safeAtt = hasAttPatch
    ? sanitizeNoticePdfAttachment({
        attachmentName: patch.attachmentName,
        attachmentMime: patch.attachmentMime,
        attachmentUrl: patch.attachmentUrl,
      })
    : null;

  await updateDoc(ref, {
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.title !== undefined ? { title: patch.title.trim().slice(0, 180) } : {}),
    ...(patch.body !== undefined ? { body: patch.body.trim().slice(0, 20000) } : {}),
    ...(patch.pinned !== undefined ? { pinned: Boolean(patch.pinned) } : {}),
    ...(patch.published !== undefined ? { published: Boolean(patch.published) } : {}),
    ...(patch.expiresAtIso !== undefined ? { expiresAtIso: patch.expiresAtIso.slice(0, 20) } : {}),
    ...(safeAtt
      ? {
          attachmentName: safeAtt.attachmentName,
          attachmentMime: safeAtt.attachmentMime,
          attachmentUrl: safeAtt.attachmentUrl,
        }
      : {}),
    updatedAt: serverTimestamp(),
  });

  if (safeAtt && notice.attachmentUrl && notice.attachmentUrl !== safeAtt.attachmentUrl) {
    const oldPdf = parseChunkedPdfUrl(notice.attachmentUrl);
    if (oldPdf) {
      void deleteChunkedMuralVideo(notice.vitrinaKey, oldPdf.mediaId);
    }
  }
}

export async function deleteVitrinaNotice(notice: WorkerVitrinaNotice): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'vitrinaPortals', notice.vitrinaKey, 'notices', notice.id));
  await batch.commit();

  if (notice.attachmentUrl) {
    const parsedPdf = parseChunkedPdfUrl(notice.attachmentUrl);
    if (parsedPdf) {
      void deleteChunkedMuralVideo(notice.vitrinaKey, parsedPdf.mediaId);
    }
  }
}

/**
 * Generates an official, legally compliant Portuguese (Pré-AO90) formal document draft
 * for 1-click fulfillment of worker requests.
 */
export function buildAutoRequestDocumentContent(params: {
  request: WorkerRequestRecord;
  employee: Employee | null;
  company: CompanySettings | null;
}): {
  category: WorkerDeliveryCategory;
  title: string;
  content: string;
} {
  const { request, employee, company } = params;
  const companyName = company?.companyName || 'Entidade Empregadora';
  const companyNif = company?.nif || '—';
  const city = company?.city || 'Luanda';
  const todayStr = new Date().toLocaleDateString('pt-AO', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const empName = employee?.fullName || request.employeeName;
  const empMec = employee?.mecNumber || request.employeeMec;
  const empRole = employee?.role || request.employeeRole || 'Trabalhador(a)';
  const empDept = employee?.department || request.employeeDepartment || 'Operações';
  const empBi = employee?.biNumber || '—';
  const empNif = employee?.nif || '—';
  const empAdmission = employee?.admissionDate ? formatDatePt(employee.admissionDate) : '—';
  const empSalary = employee?.baseSalary ? formatCurrencyAOA(employee.baseSalary) : 'conforme registo salarial vigente';
  const period = request.referencePeriod || 'período solicitado';
  const typeMeta = WORKER_REQUEST_TYPE_CATALOG.find((t) => t.id === request.requestType);

  switch (request.requestType) {
    case 'declaracao_trabalho': {
      const companyAddress = (company?.address || city).trim();
      const seatClause = /^(?:no|na|em|nos|nas)\s+/i.test(companyAddress)
        ? `**${companyAddress}**`
        : `em **${companyAddress}**`;
      const salaryInfo = formatSalaryNumericAndWordsKz(employee?.baseSalary);
      return {
        category: 'declaracao',
        title: `Declaração de Serviço — ${empName}`,
        content: [
          '[center]**__DECLARAÇÃO DE SERVIÇO__**[/center]',
          '',
          `A **${companyName.toUpperCase()}**, com sede ${seatClause}, sob o NIF **${companyNif}**, Província de **${city}**,`,
          '',
          `Declara para os devidos e legais efeitos que o(a) Sr.(a) **${empName}**, portador(a) do BI n.º **${empBi}**, é trabalhador(a) nesta empresa exercendo a função de **${empRole}**, com excelente competência profissional, assiduidade, pontualidade e honestidade, trabalhando de segunda-feira à sexta-feira, com descanso nos finais de semana e feriados, auferindo um salário base mensal no valor de **${salaryInfo.combined}**.`,
          ...(request.details?.trim() ? ['', request.details.trim()] : []),
          '',
          'Por ser verdade e ter sido solicitada, passamos a presente declaração que vai assinada e autenticada com o carimbo em uso nesta empresa.',
          '',
          '[left]**DIRECÇÃO DE RECURSOS HUMANOS,**[/left]',
          '',
          `[left]${city}, aos ${todayStr}[/left]`,
        ].join('\n'),
      };
    }

    case 'declaracao_rendimentos':
    case 'declaracao_bancaria':
      return {
        category: 'declaracao',
        title:
          request.requestType === 'declaracao_bancaria'
            ? `Declaração para Efeitos Bancários — ${empName}`
            : `Declaração de Rendimentos — ${empName}`,
        content: `${
          request.requestType === 'declaracao_bancaria'
            ? 'DECLARAÇÃO PARA EFEITOS BANCÁRIOS'
            : 'DECLARAÇÃO DE RENDIMENTOS'
        }\n\nA entidade empregadora ${companyName}, contribuinte fiscal n.º ${companyNif}, declara para os devidos efeitos que o(a) Sr.(a) ${empName}, portador(a) do BI n.º ${empBi}, NIF ${empNif}, n.º mecanográfico ${empMec}, é seu(sua) colaborador(a) desde ${empAdmission}, com contrato de trabalho em vigor (${
          employee?.contractType || 'Tempo Indeterminado'
        }), desempenhando a função de ${empRole} no Departamento de ${empDept}.\n\nDeclara-se igualmente que o(a) trabalhador(a) aufere actualmente um salário base mensal de ${empSalary}, sujeito aos descontos legais aplicáveis (IRT e INSS).\n\nA presente declaração é emitida a pedido do(a) interessado(a) e exclusivamente para os fins indicados (${
          request.details || 'efeitos bancários / comprovação de rendimentos'
        }).\n\n${city}, ${todayStr}.`,
      };

    case 'declaracao_visto':
      return {
        category: 'declaracao',
        title: `Declaração para Visto / Deslocação — ${empName}`,
        content: `DECLARAÇÃO PARA EFEITOS DE VISTO\n\nÀs Autoridades Consulares Competentes,\n\nA empresa ${companyName}, NIF ${companyNif}, com sede em ${
          company?.address || city
        }, declara para efeitos de pedido de visto que o(a) Sr.(a) ${empName}, portador(a) do BI n.º ${empBi}, n.º mecanográfico ${empMec}, é colaborador(a) efectivo(a) desta organização desde ${empAdmission}, desempenhando a função de ${empRole} no Departamento de ${empDept}.\n\nConfirma-se que o(a) trabalhador(a) está autorizado(a) a ausentar-se no período de ${period}, comprometendo-se a retomar normalmente as suas funções laborais imediatamente após o seu regresso.\n\n${city}, ${todayStr}.`,
      };

    case 'guia_ferias':
      return {
        category: 'guia_ferias',
        title: `Guia de Férias — ${empName} (${period})`,
        content: `GUIA DE FÉRIAS ANUAIS\n\nNos termos da Legislação Laboral Vigente, a Direcção de Recursos Humanos da ${companyName} autoriza o(a) trabalhador(a) abaixo identificado(a) a gozar o seu período anual de férias:\n\n• Trabalhador(a): ${empName}\n• N.º Mecanográfico: ${empMec}\n• Função / Departamento: ${empRole} — ${empDept}\n• Período de Férias Autorizado: ${period}\n• Observações: ${request.details || 'Regresso obrigatório ao posto de trabalho no primeiro dia útil subsequente ao termo das férias.'}\n\nDesejamos um excelente período de descanso.\n\n${city}, ${todayStr}.`,
      };

    case 'recibo_vencimento':
      return {
        category: 'recibo',
        title: `Comprovativo / 2.ª Via de Recibo de Vencimento (${period}) — ${empName}`,
        content: `COMPROVATIVO DE VENCIMENTO — ${period.toUpperCase()}\n\nEntidade Empregadora: ${companyName} (NIF: ${companyNif})\nTrabalhador(a): ${empName} · N.º MEC: ${empMec}\nFunção: ${empRole} · Departamento: ${empDept}\nN.º INSS: ${employee?.inssNumber || '—'} · NIF: ${empNif}\n\nPeríodo de Referência: ${period}\nSalário Base Registado: ${empSalary}\n\nNota dos Recursos Humanos: Em caso de emissão de recibo oficial em PDF oriundo da folha salarial, o documento encontra-se anexado a esta entrega.\n\n${city}, ${todayStr}.`,
      };

    case 'certificado_trabalho': {
      const companyAddress = company?.address || city;
      const empLocation = employee?.workLocation || city;
      const todayShort = formatDatePt(new Date().toISOString().slice(0, 10));
      const endDateLabel = request.referencePeriod?.trim() || todayShort;
      const performanceNote =
        request.details?.trim() || 'Exerceu a sua função com zelo e dedicação.';
      return {
        category: 'declaracao',
        title: `Certificado de Trabalho — ${empName}`,
        content: [
          '[center]**CERTIFICADO DE TRABALHO**[/center]',
          '',
          `A **${companyName}**, pessoa colectiva de direito privado, contribuinte fiscal n.º **${companyNif}**, com sede social em **${companyAddress}**, nos termos e para os efeitos previstos na **Legislação Laboral Vigente**,`,
          '',
          `**Certifica** que o(a) Sr.(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, prestou serviço profissional nesta instituição desde **${empAdmission}** até **${endDateLabel}**.`,
          '',
          `Durante a vigência do vínculo jurídico-laboral, desempenhou o cargo de **${empRole}**, integrado(a) no departamento de **${empDept}**, no local de trabalho **${empLocation}**.`,
          '',
          `Apreciando o seu percurso profissional, confirma-se que: ${performanceNote}`,
          '',
          'Por ser verdade e ter sido solicitado pelo(a) trabalhador(a), manda-se passar o presente Certificado de Trabalho, que vai devidamente assinado e autenticado com o carimbo oficial em uso nesta empresa.',
          '',
          `${city}, aos ${todayStr}.`,
        ].join('\n'),
      };
    }

    case 'pedido_transferencia':
      return {
        category: 'comunicado',
        title: `Comunicação de Transferência — ${empName}`,
        content: [
          '[center]**DESPACHO / COMUNICAÇÃO DE TRANSFERÊNCIA**[/center]',
          '',
          `A entidade empregadora **${companyName}**, pessoa colectiva n.º **${companyNif}**, com sede em **${company?.address || city}**, comunica ao(à) trabalhador(a) **${empName}**, portador(a) do BI n.º **${empBi}**, N.º Mecanográfico **${empMec}**, exercendo a função de **${empRole}** no Departamento de **${empDept}**, a apreciação favorável ao seu pedido de transferência.`,
          '',
          `• **Enquadramento / Destino Pretendido:** ${request.details || request.subject}`,
          `• **Data / Período de Efeitos:** ${period}`,
          '• **Condições Contratuais:** Mantêm-se inalterados os direitos, antiguidade e remuneração contratualmente estabelecidos, nos termos da **Legislação Laboral Vigente**.',
          '',
          `${city}, aos ${todayStr}.`,
        ].join('\n'),
      };

    default:
      return {
        category: 'outro',
        title: `${typeMeta?.label || 'Resposta de RH'} — ${empName}`,
        content: `RESPOSTA OFICIAL DOS RECURSOS HUMANOS\n\nExmo.(a) Sr.(a) ${empName} (MEC: ${empMec}),\n\nEm resposta à sua solicitação registada sob o assunto "${
          request.subject
        }", informamos que o seu pedido foi devidamente analisado e atendido pela Direcção de Recursos Humanos da ${companyName}.\n\nDetalhes da solicitação: ${
          request.details || '—'
        }\n\n${city}, ${todayStr}.`,
      };
  }
}

// ---------------------------------------------------------------------------
// Corporate Activities (Laborais & Extra-Laborais) + Worker RSVPs
// ---------------------------------------------------------------------------

export async function createWorkerActivity(params: {
  ownerId: string;
  vitrinaKey: string;
  kind: WorkerActivityKind;
  category: WorkerActivityCategory;
  title: string;
  description: string;
  dateIso: string;
  endDateIso?: string;
  startTime: string;
  endTime?: string;
  location: string;
  organizer: string;
  targetDepartment?: string;
  mandatory: boolean;
  requiresRsvp: boolean;
  maxParticipants?: number;
  published: boolean;
  createdByName: string;
  createdByEmail: string;
}): Promise<string> {
  const actId = makeDocId('act');
  const ref = doc(collection(db, 'vitrinaPortals', params.vitrinaKey, 'activities'), actId);
  const maxPart = Math.max(0, Math.min(100000, Math.round(Number(params.maxParticipants || 0))));

  const batch = writeBatch(db);
  batch.set(ref, {
    ownerId: params.ownerId,
    vitrinaKey: params.vitrinaKey,
    kind: params.kind,
    category: params.category,
    title: params.title.trim().slice(0, 180),
    description: params.description.trim().slice(0, 8000),
    dateIso: params.dateIso.trim().slice(0, 10),
    endDateIso: (params.endDateIso || '').trim().slice(0, 10),
    startTime: (params.startTime || '09:00').trim().slice(0, 10),
    endTime: (params.endTime || '').trim().slice(0, 10),
    location: params.location.trim().slice(0, 180),
    organizer: (params.organizer || params.createdByName).trim().slice(0, 120),
    targetDepartment: (params.targetDepartment || '').trim().slice(0, 100),
    mandatory: Boolean(params.mandatory),
    requiresRsvp: Boolean(params.requiresRsvp),
    maxParticipants: maxPart,
    status: 'agendada' as WorkerActivityStatus,
    published: Boolean(params.published),
    createdByName: params.createdByName.trim().slice(0, 120) || 'Recursos Humanos',
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return actId;
}

export async function updateWorkerActivity(
  activity: WorkerActivityRecord,
  patch: Partial<
    Pick<
      WorkerActivityRecord,
      | 'kind'
      | 'category'
      | 'title'
      | 'description'
      | 'dateIso'
      | 'endDateIso'
      | 'startTime'
      | 'endTime'
      | 'location'
      | 'organizer'
      | 'targetDepartment'
      | 'mandatory'
      | 'requiresRsvp'
      | 'maxParticipants'
      | 'status'
      | 'published'
    >
  >
): Promise<void> {
  const ref = doc(db, 'vitrinaPortals', activity.vitrinaKey, 'activities', activity.id);
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.kind !== undefined) cleanPatch.kind = patch.kind;
  if (patch.category !== undefined) cleanPatch.category = patch.category;
  if (patch.title !== undefined) cleanPatch.title = patch.title.trim().slice(0, 180);
  if (patch.description !== undefined) cleanPatch.description = patch.description.trim().slice(0, 8000);
  if (patch.dateIso !== undefined) cleanPatch.dateIso = patch.dateIso.trim().slice(0, 10);
  if (patch.endDateIso !== undefined) cleanPatch.endDateIso = patch.endDateIso.trim().slice(0, 10);
  if (patch.startTime !== undefined) cleanPatch.startTime = patch.startTime.trim().slice(0, 10);
  if (patch.endTime !== undefined) cleanPatch.endTime = patch.endTime.trim().slice(0, 10);
  if (patch.location !== undefined) cleanPatch.location = patch.location.trim().slice(0, 180);
  if (patch.organizer !== undefined) cleanPatch.organizer = patch.organizer.trim().slice(0, 120);
  if (patch.targetDepartment !== undefined)
    cleanPatch.targetDepartment = patch.targetDepartment.trim().slice(0, 100);
  if (patch.mandatory !== undefined) cleanPatch.mandatory = Boolean(patch.mandatory);
  if (patch.requiresRsvp !== undefined) cleanPatch.requiresRsvp = Boolean(patch.requiresRsvp);
  if (patch.maxParticipants !== undefined)
    cleanPatch.maxParticipants = Math.max(0, Math.min(100000, Math.round(Number(patch.maxParticipants))));
  if (patch.status !== undefined) cleanPatch.status = patch.status;
  if (patch.published !== undefined) cleanPatch.published = Boolean(patch.published);

  await updateDoc(ref, cleanPatch);
}

export async function deleteWorkerActivity(activity: WorkerActivityRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'vitrinaPortals', activity.vitrinaKey, 'activities', activity.id));
  await batch.commit();
}

/**
 * Worker submits or updates their attendance confirmation (RSVP) for an activity atomically.
 * Dual-writes to `workerPortals/{portalKey}/activityRsvps/{activityId}` and
 * `hrPortalEvents/{ownerId}/activityRsvps/{activityId}__{employeeId}` so coworkers never see each other's responses.
 */
export async function submitWorkerActivityRsvp(params: {
  profile: WorkerPortalProfile;
  activity: WorkerActivityRecord;
  response: WorkerActivityRsvpResponse;
  note?: string;
  hasExisting?: boolean;
}): Promise<void> {
  const { profile, activity, response, note = '', hasExisting = false } = params;
  const hrDocId = `${activity.id}__${profile.employeeId}`.slice(0, 128);
  const nowIso = new Date().toISOString();

  const workerRef = doc(db, 'workerPortals', profile.portalKey, 'activityRsvps', activity.id);
  const hrRef = doc(db, 'hrPortalEvents', profile.ownerId, 'activityRsvps', hrDocId);

  const batch = writeBatch(db);
  if (hasExisting) {
    const patch = {
      activityTitle: activity.title.slice(0, 180),
      activityDateIso: activity.dateIso.slice(0, 10),
      response,
      note: note.trim().slice(0, 600),
      respondedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    };
    batch.update(workerRef, patch);
    batch.update(hrRef, patch);
  } else {
    const payload = {
      ownerId: profile.ownerId,
      vitrinaKey: profile.vitrinaKey,
      activityId: activity.id,
      activityTitle: activity.title.slice(0, 180),
      activityDateIso: activity.dateIso.slice(0, 10),
      employeeId: profile.employeeId,
      portalKey: profile.portalKey,
      employeeName: profile.fullName.slice(0, 160),
      employeeMec: profile.mecNumber.slice(0, 40),
      employeeDepartment: (profile.department || '').slice(0, 100),
      response,
      note: note.trim().slice(0, 600),
      respondedAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(workerRef, payload);
    batch.set(hrRef, payload);
  }

  await batch.commit();
}

// ---------------------------------------------------------------------------
// Suggestions & Complaints (Sugestões e Reclamações) — Worker <-> HR
// ---------------------------------------------------------------------------

/**
 * Worker submits a suggestion, complaint, compliment, or ethics report atomically.
 * Supports anonymous mode: masks employeeName/employeeMec while preserving private reply delivery back to the worker.
 */
export async function submitWorkerFeedback(params: {
  profile: WorkerPortalProfile;
  kind: WorkerFeedbackKind;
  category: WorkerFeedbackCategory;
  subject: string;
  message: string;
  anonymous: boolean;
  priority: WorkerFeedbackPriority;
}): Promise<string> {
  const { profile, kind, category, subject, message, anonymous, priority } = params;
  const fbId = makeDocId('fbk');
  const nowIso = new Date().toISOString();

  const payload = {
    ownerId: profile.ownerId,
    employeeId: profile.employeeId,
    portalKey: profile.portalKey,
    employeeName: anonymous ? 'Anónimo' : profile.fullName.slice(0, 160),
    employeeMec: anonymous ? 'ANÓNIMO' : profile.mecNumber.slice(0, 40),
    employeeDepartment: anonymous ? 'Confidencial' : (profile.department || '').slice(0, 100),
    kind,
    category,
    subject: subject.trim().slice(0, 180),
    message: message.trim().slice(0, 4000),
    anonymous: Boolean(anonymous),
    priority,
    status: 'recebida' as WorkerFeedbackStatus,
    hrResponse: '',
    handledByName: '',
    handledByEmail: '',
    handledAtIso: '',
    createdAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerPortals', profile.portalKey, 'feedbacks', fbId), payload);
  batch.set(doc(db, 'hrPortalEvents', profile.ownerId, 'feedbacks', fbId), payload);
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: profile.ownerId,
    portalKey: profile.portalKey,
    title: anonymous
      ? 'Sugestão / Reclamação Confidencial'
      : `Sugestão / Reclamação · ${profile.fullName}`,
    body: subject.trim(),
    tag: `portal-fb-${fbId}`,
    section: 'portal_trabalhador',
    hubTab: 'feedback',
    targetRoles: ['admin', 'superior'],
  });

  return fbId;
}

/**
 * HR updates status and sends an official response to a worker suggestion/complaint atomically.
 */
export async function respondToWorkerFeedback(params: {
  record: WorkerFeedbackRecord;
  status: Exclude<WorkerFeedbackStatus, 'recebida'>;
  hrResponse: string;
  handledByName: string;
  handledByEmail: string;
}): Promise<void> {
  const { record, status, hrResponse, handledByName, handledByEmail } = params;
  const patch = {
    status,
    hrResponse: hrResponse.trim().slice(0, 3000),
    handledByName: handledByName.trim().slice(0, 120) || 'Recursos Humanos',
    handledByEmail: handledByEmail.trim().toLowerCase().slice(0, 120),
    handledAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', record.portalKey, 'feedbacks', record.id), patch);
  batch.update(doc(db, 'hrPortalEvents', record.ownerId, 'feedbacks', record.id), patch);
  await batch.commit();
}

/**
 * Archives or restores a worker feedback/complaint atomically across worker portal & HR inbox.
 */
export async function archiveWorkerFeedback(
  record: WorkerFeedbackRecord,
  archived: boolean
): Promise<void> {
  const nowIso = new Date().toISOString();
  const patch = {
    archived,
    archivedAtIso: archived ? nowIso : '',
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', record.portalKey, 'feedbacks', record.id), patch);
  batch.update(doc(db, 'hrPortalEvents', record.ownerId, 'feedbacks', record.id), patch);
  await batch.commit();
}

/**
 * Worker deletes a still-unopened feedback item atomically.
 */
export async function deleteWorkerFeedback(record: WorkerFeedbackRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'workerPortals', record.portalKey, 'feedbacks', record.id));
  batch.delete(doc(db, 'hrPortalEvents', record.ownerId, 'feedbacks', record.id));
  await batch.commit();
}

/**
 * Soft-deletes a worker feedback record on behalf of HR / Superior Hierárquico with mandatory justification,
 * keeping the audit trail visible in both Admin and Worker portals.
 */
export async function softDeleteWorkerFeedbackByHr(params: {
  record: WorkerFeedbackRecord;
  deletionReason: string;
  deletedByName: string;
  deletedByEmail: string;
}): Promise<void> {
  const cleanReason = params.deletionReason.trim().slice(0, 1500);
  if (cleanReason.length < 5) {
    throw new Error('Indique uma justificação com pelo menos 5 caracteres para apagar este registo.');
  }
  const nowIso = new Date().toISOString();
  const patch = {
    deletedAtIso: nowIso,
    deletedByName: params.deletedByName.trim().slice(0, 120) || 'Recursos Humanos',
    deletedByEmail: (params.deletedByEmail || '').trim().toLowerCase().slice(0, 120),
    deletedByRole: 'hr' as const,
    deletionReason: cleanReason,
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', params.record.portalKey, 'feedbacks', params.record.id), patch);
  batch.update(doc(db, 'hrPortalEvents', params.record.ownerId, 'feedbacks', params.record.id), patch);
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Worker Portal Shared Configuration (Company Theme Sync + Worker Lexina Config)
// Stored at vitrinaPortals/{vitrinaKey}/settings/portalConfig
// ---------------------------------------------------------------------------

export const DEFAULT_WORKER_LEXINA_TOPICS: WorkerLexinaTopicId[] = [
  'portal_ajuda',
  'direitos_lgt',
  'ferias_faltas',
  'recibos_declaracoes',
  'actividades_mural',
  'gamificacao_merito',
  'politicas_internas',
];

export function buildDefaultWorkerPortalConfig(
  ownerId: string,
  vitrinaKey: string
): WorkerPortalConfig {
  return {
    id: 'portalConfig',
    ownerId,
    vitrinaKey,
    themeMode: 'light',
    themeAccent: 'blue',
    themeSeasonalAuto: false,
    lexinaEnabled: true,
    lexinaEngineMode: 'app_native',
    lexinaResponseStyle: 'human',
    lexinaAllowWebSearch: true,
    lexinaAllowWorkerContext: true,
    lexinaWelcomeMessage:
      'Olá! Sou a Lexxina, a assistente inteligente do seu Portal do Trabalhador. Posso esclarecer dúvidas sobre direitos e deveres laborais, férias, faltas, solicitações ao RH, actividades e comunicados da empresa.',
    lexinaCustomInstructions: '',
    lexinaAllowedTopics: [...DEFAULT_WORKER_LEXINA_TOPICS],
    lexinaBlockedTopics: '',
    lexinaAvatarUrl: '',
    gamificationEnabled: true,
    gamificationShowLeaderboard: true,
  };
}

export async function saveWorkerPortalConfig(
  config: Omit<WorkerPortalConfig, 'id' | 'updatedAt'>
): Promise<void> {
  if (!config.vitrinaKey || !config.ownerId) return;
  const validModes: Array<'light' | 'dark'> = ['light', 'dark'];
  const validAccents: Array<'blue' | 'red' | 'amber' | 'emerald' | 'violet'> = [
    'blue',
    'red',
    'amber',
    'emerald',
    'violet',
  ];
  const validEngines: Array<'gemini' | 'app_native'> = ['gemini', 'app_native'];
  const validStyles: Array<'human' | 'legal' | 'executive'> = ['human', 'legal', 'executive'];
  const validTopics = new Set<WorkerLexinaTopicId>(DEFAULT_WORKER_LEXINA_TOPICS);

  const safeTopics = Array.from(
    new Set((config.lexinaAllowedTopics || []).filter((t) => validTopics.has(t)))
  );

  const safeAvatar =
    typeof config.lexinaAvatarUrl === 'string' &&
    config.lexinaAvatarUrl.length <= 200_000 &&
    (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/.test(config.lexinaAvatarUrl) ||
      /^https?:\/\//.test(config.lexinaAvatarUrl))
      ? config.lexinaAvatarUrl
      : '';

  const sanitizeBrandingImage = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (!trimmed) return '';
    if (
      trimmed.length <= 150_000 &&
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    ) {
      return trimmed;
    }
    return '';
  };

  const ref = doc(db, 'vitrinaPortals', config.vitrinaKey, 'settings', 'portalConfig');
  await setDoc(ref, {
    ownerId: config.ownerId,
    vitrinaKey: config.vitrinaKey,
    themeMode: validModes.includes(config.themeMode) ? config.themeMode : 'light',
    themeAccent: validAccents.includes(config.themeAccent) ? config.themeAccent : 'blue',
    themeSeasonalAuto: Boolean(config.themeSeasonalAuto),
    lexinaEnabled: Boolean(config.lexinaEnabled),
    lexinaEngineMode: validEngines.includes(config.lexinaEngineMode)
      ? config.lexinaEngineMode
      : 'app_native',
    lexinaResponseStyle: validStyles.includes(config.lexinaResponseStyle)
      ? config.lexinaResponseStyle
      : 'human',
    lexinaAllowWebSearch: Boolean(config.lexinaAllowWebSearch),
    lexinaAllowWorkerContext: Boolean(config.lexinaAllowWorkerContext),
    lexinaWelcomeMessage: String(config.lexinaWelcomeMessage || '').trim().slice(0, 600),
    lexinaCustomInstructions: String(config.lexinaCustomInstructions || '').trim().slice(0, 4000),
    lexinaAllowedTopics: safeTopics.length > 0 ? safeTopics : [...DEFAULT_WORKER_LEXINA_TOPICS],
    lexinaBlockedTopics: String(config.lexinaBlockedTopics || '').trim().slice(0, 1000),
    lexinaAvatarUrl: safeAvatar,
    gamificationEnabled: config.gamificationEnabled !== false,
    gamificationShowLeaderboard: config.gamificationShowLeaderboard !== false,
    companyName: String(config.companyName || '').trim().slice(0, 160),
    companyNif: String(config.companyNif || '').trim().slice(0, 40),
    companyAddress: String(config.companyAddress || '').trim().slice(0, 300),
    companyCity: String(config.companyCity || '').trim().slice(0, 100),
    companyPhone: String(config.companyPhone || '').trim().slice(0, 40),
    companyEmail: String(config.companyEmail || '').trim().slice(0, 120),
    companyWebsite: String(config.companyWebsite || '').trim().slice(0, 160),
    companyLegalRepresentative: String(config.companyLegalRepresentative || '').trim().slice(0, 120),
    companyLegalRepresentativeRole: String(config.companyLegalRepresentativeRole || '').trim().slice(0, 120),
    companyLogoUrl: sanitizeBrandingImage(config.companyLogoUrl),
    companySignatureUrl: sanitizeBrandingImage(config.companySignatureUrl),
    companyStampUrl: sanitizeBrandingImage(config.companyStampUrl),
    companyStampText: String(config.companyStampText || '').trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Syncs only the company's theme palette & seasonal auto-theming setting to the Worker Portal
 * without overwriting the company's Worker Lexina Chatbot configuration or branding.
 */
export async function syncCompanyThemeToWorkerPortal(params: {
  ownerId: string;
  vitrinaKey: string;
  themeMode: 'light' | 'dark';
  themeAccent: 'blue' | 'red' | 'amber' | 'emerald' | 'violet';
  themeSeasonalAuto: boolean;
  lexinaAvatarUrl?: string;
}): Promise<void> {
  if (!params.ownerId || !params.vitrinaKey) return;
  const ref = doc(db, 'vitrinaPortals', params.vitrinaKey, 'settings', 'portalConfig');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as Partial<WorkerPortalConfig>;
      await saveWorkerPortalConfig({
        ...buildDefaultWorkerPortalConfig(params.ownerId, params.vitrinaKey),
        ...existing,
        ownerId: params.ownerId,
        vitrinaKey: params.vitrinaKey,
        themeMode: params.themeMode,
        themeAccent: params.themeAccent,
        themeSeasonalAuto: Boolean(params.themeSeasonalAuto),
        lexinaAvatarUrl:
          params.lexinaAvatarUrl !== undefined
            ? params.lexinaAvatarUrl
            : existing.lexinaAvatarUrl || '',
      });
    } else {
      await saveWorkerPortalConfig({
        ...buildDefaultWorkerPortalConfig(params.ownerId, params.vitrinaKey),
        themeMode: params.themeMode,
        themeAccent: params.themeAccent,
        themeSeasonalAuto: Boolean(params.themeSeasonalAuto),
        lexinaAvatarUrl: params.lexinaAvatarUrl || '',
      });
    }
  } catch {
    // Non-fatal: theme still applies locally even if vitrinaKey hasn't been provisioned yet
  }
}

/**
 * Syncs live Company Settings (logo, digital signature, official stamp, address, phone,
 * email, website, legal representative, stamp text) into the Worker Portal shared config so
 * all official A4 PDFs downloaded by workers reflect current Definições.
 */
export async function syncCompanyBrandingToWorkerPortal(params: {
  ownerId: string;
  vitrinaKey?: string;
  company: CompanySettings;
}): Promise<void> {
  const { ownerId, company } = params;
  if (!ownerId) return;
  try {
    let vKey = (params.vitrinaKey || company.workerVitrinaKey || '').trim();
    if (!vKey) {
      const portalsSnap = await getDocs(
        query(collection(db, 'workerPortals'), where('ownerId', '==', ownerId), limit(1))
      );
      if (!portalsSnap.empty) {
        const firstData = portalsSnap.docs[0].data() as { vitrinaKey?: string };
        vKey = (firstData.vitrinaKey || '').trim();
      }
    }
    if (!vKey) return;
    const ref = doc(db, 'vitrinaPortals', vKey, 'settings', 'portalConfig');
    const snap = await getDoc(ref);
    const existing = snap.exists() ? (snap.data() as Partial<WorkerPortalConfig>) : {};
    await saveWorkerPortalConfig({
      ...buildDefaultWorkerPortalConfig(ownerId, vKey),
      ...existing,
      ownerId,
      vitrinaKey: vKey,
      companyName: company.companyName || '',
      companyNif: company.nif || '',
      companyAddress: company.address || '',
      companyCity: company.city || '',
      companyPhone: company.phone || '',
      companyEmail: company.email || '',
      companyWebsite: company.website || '',
      companyLegalRepresentative: company.legalRepresentative || '',
      companyLegalRepresentativeRole: company.legalRepresentativeRole || '',
      companyLogoUrl: company.logoDataUrl || '',
      companySignatureUrl: company.signatureDataUrl || '',
      companyStampUrl: company.stampDataUrl || '',
      companyStampText: company.stampText || '',
    });
  } catch {
    // Non-fatal background sync
  }
}

// ---------------------------------------------------------------------------
// Corporate Mural (Posts, Rich Media, Likes/Dislikes & Comments)
// ---------------------------------------------------------------------------

// In-memory cache for reassembled chunked Mural videos (prevents redundant Firestore reads)
const muralVideoBlobCache = new Map<string, string>();
const muralVideoInflightCache = new Map<string, Promise<string>>();

export function getCachedMuralVideoBlobUrl(vitrinaKey: string, url: string): string | null {
  return muralVideoBlobCache.get(`${vitrinaKey}::${url}`) || null;
}

export async function uploadChunkedMuralVideo(params: {
  ownerId: string;
  vitrinaKey: string;
  mediaId: string;
  file: File;
  mimeType: 'video/mp4' | 'video/webm' | 'video/quicktime';
  onProgress?: (pct: number) => void;
}): Promise<string> {
  const { ownerId, vitrinaKey, mediaId, file, mimeType, onProgress } = params;
  if (file.size <= 0 || file.size > MAX_MURAL_VIDEO_BYTES) {
    throw new Error('O vídeo deve ter entre 1 byte e 8 MB.');
  }
  const safeMediaId = mediaId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || makeDocId('vid');
  const buffer = await file.arrayBuffer();
  const fullBytes = new Uint8Array(buffer);
  const chunkCount = Math.ceil(fullBytes.length / MURAL_VIDEO_CHUNK_RAW_BYTES);
  if (chunkCount < 1 || chunkCount > 26) {
    throw new Error('O vídeo excede o número máximo de segmentos permitidos (8 MB).');
  }

  const colRef = collection(db, 'vitrinaPortals', vitrinaKey, 'muralMediaChunks');
  const BATCH_CHUNK_LIMIT = 6; // ~2.88 MB per batch (safely under Firestore 10 MiB request limit)
  onProgress?.(5);

  for (let start = 0; start < chunkCount; start += BATCH_CHUNK_LIMIT) {
    const batch = writeBatch(db);
    const end = Math.min(start + BATCH_CHUNK_LIMIT, chunkCount);
    for (let idx = start; idx < end; idx += 1) {
      const sliceStart = idx * MURAL_VIDEO_CHUNK_RAW_BYTES;
      const sliceEnd = Math.min(sliceStart + MURAL_VIDEO_CHUNK_RAW_BYTES, fullBytes.length);
      const chunkBytes = fullBytes.subarray(sliceStart, sliceEnd);
      const chunkData = encodeBytesToBase64(chunkBytes);
      const chunkDocId = `${safeMediaId}_${String(idx).padStart(3, '0')}`;
      batch.set(doc(colRef, chunkDocId), {
        ownerId,
        vitrinaKey,
        mediaId: safeMediaId,
        chunkIndex: idx,
        chunkCount,
        mimeType,
        chunkData,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    onProgress?.(Math.min(98, Math.round((end / chunkCount) * 100)));
  }

  const muralVideoUrl = buildMuralChunkedVideoUrl({
    mediaId: safeMediaId,
    chunkCount,
    mimeType,
    sizeBytes: file.size,
  });

  // Prime local cache immediately so the publisher can replay without re-reading from Firestore
  const localBlobUrl = URL.createObjectURL(file);
  muralVideoBlobCache.set(`${vitrinaKey}::${muralVideoUrl}`, localBlobUrl);
  onProgress?.(100);
  return muralVideoUrl;
}

export async function loadChunkedMuralVideoBlobUrl(
  vitrinaKey: string,
  url: string
): Promise<string> {
  const cacheKey = `${vitrinaKey}::${url}`;
  const existing = muralVideoBlobCache.get(cacheKey);
  if (existing) return existing;

  const inflight = muralVideoInflightCache.get(cacheKey);
  if (inflight) return inflight;

  const parsed = parseMuralChunkedVideoUrl(url);
  if (!parsed) {
    throw new Error('Referência de vídeo inválida.');
  }

  const task = (async () => {
    const snap = await getDocs(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'muralMediaChunks'),
        where('mediaId', '==', parsed.mediaId),
        limit(30)
      )
    );
    if (snap.empty) {
      throw new Error('Os segmentos deste vídeo já não estão disponíveis.');
    }
    const chunks = snap.docs
      .map((d) => d.data() as { chunkIndex?: number; chunkData?: string })
      .filter((c) => typeof c.chunkIndex === 'number' && typeof c.chunkData === 'string')
      .sort((a, b) => (a.chunkIndex ?? 0) - (b.chunkIndex ?? 0));

    if (chunks.length < parsed.chunkCount) {
      throw new Error('O vídeo está incompleto ou ainda em sincronização. Tente novamente.');
    }

    const byteParts: BlobPart[] = chunks.map(
      (c) => decodeBase64ToBytes(c.chunkData || '') as BlobPart
    );
    const blob = new Blob(byteParts, { type: parsed.mimeType });
    const blobUrl = URL.createObjectURL(blob);
    muralVideoBlobCache.set(cacheKey, blobUrl);
    return blobUrl;
  })();

  muralVideoInflightCache.set(cacheKey, task);
  try {
    return await task;
  } finally {
    muralVideoInflightCache.delete(cacheKey);
  }
}

export async function deleteChunkedMuralVideo(vitrinaKey: string, mediaId: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'muralMediaChunks'),
        where('mediaId', '==', mediaId),
        limit(30)
      )
    );
    if (snap.empty) return;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 20) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 20)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch {
    // Non-fatal orphan cleanup
  }
}

export function getCachedVitrinaFileBlobUrl(vitrinaKey: string, url: string): string | null {
  return muralVideoBlobCache.get(`${vitrinaKey}::${url}`) || null;
}

export async function uploadChunkedVitrinaPdf(params: {
  ownerId: string;
  vitrinaKey: string;
  mediaId: string;
  file: File;
  onProgress?: (pct: number) => void;
}): Promise<string> {
  const { ownerId, vitrinaKey, mediaId, file, onProgress } = params;
  if (file.size <= 0 || file.size > MAX_PORTAL_PDF_BYTES) {
    throw new Error('O documento PDF deve ter entre 1 byte e 8 MB.');
  }
  const safeMediaId = mediaId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || makeDocId('pdf');
  const buffer = await file.arrayBuffer();
  const fullBytes = new Uint8Array(buffer);
  const chunkCount = Math.ceil(fullBytes.length / MURAL_VIDEO_CHUNK_RAW_BYTES);
  if (chunkCount < 1 || chunkCount > 26) {
    throw new Error('O documento PDF excede o limite máximo permitido (8 MB).');
  }

  const colRef = collection(db, 'vitrinaPortals', vitrinaKey, 'muralMediaChunks');
  const BATCH_CHUNK_LIMIT = 6;
  onProgress?.(5);

  for (let start = 0; start < chunkCount; start += BATCH_CHUNK_LIMIT) {
    const batch = writeBatch(db);
    const end = Math.min(start + BATCH_CHUNK_LIMIT, chunkCount);
    for (let idx = start; idx < end; idx += 1) {
      const sliceStart = idx * MURAL_VIDEO_CHUNK_RAW_BYTES;
      const sliceEnd = Math.min(sliceStart + MURAL_VIDEO_CHUNK_RAW_BYTES, fullBytes.length);
      const chunkBytes = fullBytes.subarray(sliceStart, sliceEnd);
      const chunkData = encodeBytesToBase64(chunkBytes);
      const chunkDocId = `${safeMediaId}_${String(idx).padStart(3, '0')}`;
      batch.set(doc(colRef, chunkDocId), {
        ownerId,
        vitrinaKey,
        mediaId: safeMediaId,
        chunkIndex: idx,
        chunkCount,
        mimeType: 'application/pdf',
        chunkData,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    onProgress?.(Math.min(98, Math.round((end / chunkCount) * 100)));
  }

  const pdfRefUrl = buildChunkedPdfUrl({
    mediaId: safeMediaId,
    chunkCount,
    mimeType: 'application/pdf',
    sizeBytes: file.size,
  });

  const localBlobUrl = URL.createObjectURL(file);
  muralVideoBlobCache.set(`${vitrinaKey}::${pdfRefUrl}`, localBlobUrl);
  onProgress?.(100);
  return pdfRefUrl;
}

export async function loadChunkedVitrinaFileBlobUrl(
  vitrinaKey: string,
  url: string
): Promise<string> {
  const cacheKey = `${vitrinaKey}::${url}`;
  const existing = muralVideoBlobCache.get(cacheKey);
  if (existing) return existing;

  const inflight = muralVideoInflightCache.get(cacheKey);
  if (inflight) return inflight;

  const parsed = parseChunkedPdfUrl(url);
  if (!parsed) {
    throw new Error('Referência de documento PDF inválida.');
  }

  const task = (async () => {
    const snap = await getDocs(
      query(
        collection(db, 'vitrinaPortals', vitrinaKey, 'muralMediaChunks'),
        where('mediaId', '==', parsed.mediaId),
        limit(30)
      )
    );
    if (snap.empty) {
      throw new Error('Os segmentos deste documento PDF já não estão disponíveis.');
    }
    const chunks = snap.docs
      .map((d) => d.data() as { chunkIndex?: number; chunkData?: string })
      .filter((c) => typeof c.chunkIndex === 'number' && typeof c.chunkData === 'string')
      .sort((a, b) => (a.chunkIndex ?? 0) - (b.chunkIndex ?? 0));

    if (chunks.length < parsed.chunkCount) {
      throw new Error('O documento PDF está incompleto ou em sincronização. Tente novamente.');
    }

    const byteParts: BlobPart[] = chunks.map(
      (c) => decodeBase64ToBytes(c.chunkData || '') as BlobPart
    );
    const blob = new Blob(byteParts, { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(blob);
    muralVideoBlobCache.set(cacheKey, blobUrl);
    return blobUrl;
  })();

  muralVideoInflightCache.set(cacheKey, task);
  try {
    return await task;
  } finally {
    muralVideoInflightCache.delete(cacheKey);
  }
}

function sanitizeMuralMediaItems(items: WorkerMuralMediaItem[]): WorkerMuralMediaItem[] {
  const validKinds = new Set(['image', 'gif', 'video', 'link', 'file']);
  const out: WorkerMuralMediaItem[] = [];
  let totalDataBytes = 0;

  for (const raw of (items || []).slice(0, 4)) {
    if (!raw || !validKinds.has(raw.kind)) continue;
    const url = String(raw.url || '').trim();
    if (!url) continue;
    const isHttps = /^https?:\/\//i.test(url) && url.length <= 2000;
    const isChunkedVideo = raw.kind === 'video' && parseMuralChunkedVideoUrl(url) !== null;
    const isChunkedPdf = raw.kind === 'file' && parseChunkedPdfUrl(url) !== null;
    const isSafeData =
      /^data:(image\/(png|jpeg|jpg|webp|gif)|video\/(mp4|webm)|application\/pdf);base64,/i.test(
        url
      ) && url.length <= 580_000;
    if (!isHttps && !isChunkedVideo && !isChunkedPdf && !isSafeData) continue;

    if (isSafeData) {
      if (totalDataBytes + url.length > 760_000) continue; // Ensure total doc safely < 1 MiB
      totalDataBytes += url.length;
    }

    out.push({
      id: String(raw.id || makeDocId('med')).slice(0, 64),
      kind: raw.kind,
      url,
      fileName: String(raw.fileName || '').trim().slice(0, 140),
      mimeType: String(raw.mimeType || '').trim().slice(0, 80),
      caption: String(raw.caption || '').trim().slice(0, 240),
    });
  }
  return out;
}

export async function createMuralPost(params: {
  ownerId: string;
  vitrinaKey: string;
  category: WorkerMuralCategory;
  title: string;
  body: string;
  mediaItems: WorkerMuralMediaItem[];
  allowReactions: boolean;
  allowComments: boolean;
  pinned: boolean;
  published: boolean;
  targetDepartment?: string;
  publishedByName: string;
  publishedByEmail: string;
}): Promise<string> {
  const postId = makeDocId('mrl');
  const ref = doc(collection(db, 'vitrinaPortals', params.vitrinaKey, 'muralPosts'), postId);
  const safeMedia = sanitizeMuralMediaItems(params.mediaItems);

  const batch = writeBatch(db);
  batch.set(ref, {
    ownerId: params.ownerId,
    vitrinaKey: params.vitrinaKey,
    category: params.category,
    title: params.title.trim().slice(0, 200),
    body: params.body.trim().slice(0, 12000),
    mediaItems: safeMedia,
    allowReactions: Boolean(params.allowReactions),
    allowComments: Boolean(params.allowComments),
    pinned: Boolean(params.pinned),
    published: Boolean(params.published),
    targetDepartment: (params.targetDepartment || '').trim().slice(0, 100),
    publishedAtIso: new Date().toISOString(),
    publishedByName: params.publishedByName.trim().slice(0, 120) || 'Recursos Humanos',
    publishedByEmail: params.publishedByEmail.trim().toLowerCase().slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return postId;
}

export async function updateMuralPost(
  post: WorkerMuralPost,
  patch: Partial<
    Pick<
      WorkerMuralPost,
      | 'category'
      | 'title'
      | 'body'
      | 'mediaItems'
      | 'allowReactions'
      | 'allowComments'
      | 'pinned'
      | 'published'
      | 'targetDepartment'
    >
  >
): Promise<void> {
  const ref = doc(db, 'vitrinaPortals', post.vitrinaKey, 'muralPosts', post.id);
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.category !== undefined) cleanPatch.category = patch.category;
  if (patch.title !== undefined) cleanPatch.title = patch.title.trim().slice(0, 200);
  if (patch.body !== undefined) cleanPatch.body = patch.body.trim().slice(0, 12000);
  const nextMedia =
    patch.mediaItems !== undefined ? sanitizeMuralMediaItems(patch.mediaItems) : undefined;
  if (nextMedia !== undefined) cleanPatch.mediaItems = nextMedia;
  if (patch.allowReactions !== undefined) cleanPatch.allowReactions = Boolean(patch.allowReactions);
  if (patch.allowComments !== undefined) cleanPatch.allowComments = Boolean(patch.allowComments);
  if (patch.pinned !== undefined) cleanPatch.pinned = Boolean(patch.pinned);
  if (patch.published !== undefined) cleanPatch.published = Boolean(patch.published);
  if (patch.targetDepartment !== undefined)
    cleanPatch.targetDepartment = patch.targetDepartment.trim().slice(0, 100);

  await updateDoc(ref, cleanPatch);

  // Clean up any chunked videos or PDFs removed during edit
  if (nextMedia !== undefined) {
    const keptUrls = new Set(nextMedia.map((m) => m.url));
    for (const oldItem of post.mediaItems || []) {
      if (!keptUrls.has(oldItem.url)) {
        const parsedVid = parseMuralChunkedVideoUrl(oldItem.url);
        if (parsedVid) {
          void deleteChunkedMuralVideo(post.vitrinaKey, parsedVid.mediaId);
        }
        const parsedPdf = parseChunkedPdfUrl(oldItem.url);
        if (parsedPdf) {
          void deleteChunkedMuralVideo(post.vitrinaKey, parsedPdf.mediaId);
        }
      }
    }
  }
}

export async function deleteMuralPost(post: WorkerMuralPost): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'vitrinaPortals', post.vitrinaKey, 'muralPosts', post.id));
  await batch.commit();

  for (const item of post.mediaItems || []) {
    const parsedVid = parseMuralChunkedVideoUrl(item.url);
    if (parsedVid) {
      void deleteChunkedMuralVideo(post.vitrinaKey, parsedVid.mediaId);
    }
    const parsedPdf = parseChunkedPdfUrl(item.url);
    if (parsedPdf) {
      void deleteChunkedMuralVideo(post.vitrinaKey, parsedPdf.mediaId);
    }
  }
}

/**
 * Worker toggles or switches a like/dislike reaction on a Mural post.
 * Clicking the same active reaction removes it; clicking the opposite switches it cleanly.
 */
export async function setWorkerMuralReaction(params: {
  profile: WorkerPortalProfile;
  post: WorkerMuralPost;
  reaction: WorkerMuralReactionType;
  currentReaction: WorkerMuralReactionType | null;
}): Promise<void> {
  const { profile, post, reaction, currentReaction } = params;
  if (!post.allowReactions) {
    throw new Error('As reacções estão desactivadas nesta publicação.');
  }
  const reactionDocId = `${post.id}__${profile.employeeId}`.slice(0, 128);
  const ref = doc(db, 'vitrinaPortals', post.vitrinaKey, 'muralReactions', reactionDocId);

  if (currentReaction === reaction) {
    const batch = writeBatch(db);
    batch.delete(ref);
    await batch.commit();
    return;
  }

  const nowIso = new Date().toISOString();
  if (currentReaction) {
    await updateDoc(ref, {
      reaction,
      reactedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
  } else {
    const batch = writeBatch(db);
    batch.set(ref, {
      ownerId: profile.ownerId,
      vitrinaKey: post.vitrinaKey,
      postId: post.id,
      employeeId: profile.employeeId,
      portalKey: profile.portalKey,
      employeeName: profile.fullName.slice(0, 160),
      employeeMec: profile.mecNumber.slice(0, 40),
      reaction,
      reactedAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  }
}

/**
 * Adds a comment to a Mural post (either from a worker when allowComments is true, or from HR).
 */
export async function addMuralComment(params: {
  post: WorkerMuralPost;
  body: string;
  workerProfile?: WorkerPortalProfile;
  hrAuthor?: { ownerId: string; name: string; role?: string };
}): Promise<string> {
  const cleanBody = params.body.trim().slice(0, 2000);
  if (!cleanBody) {
    throw new Error('Escreva o seu comentário antes de publicar.');
  }

  const commentId = makeDocId('cmt');
  const ref = doc(db, 'vitrinaPortals', params.post.vitrinaKey, 'muralComments', commentId);
  const nowIso = new Date().toISOString();

  const batch = writeBatch(db);
  if (params.workerProfile) {
    if (!params.post.allowComments) {
      throw new Error('Os comentários estão desactivados nesta publicação.');
    }
    const p = params.workerProfile;
    batch.set(ref, {
      ownerId: p.ownerId,
      vitrinaKey: params.post.vitrinaKey,
      postId: params.post.id,
      authorType: 'worker',
      authorId: p.employeeId,
      authorName: p.fullName.slice(0, 160),
      authorRole: (p.role || p.department || 'Colaborador').slice(0, 120),
      employeeMec: p.mecNumber.slice(0, 40),
      portalKey: p.portalKey,
      body: cleanBody,
      createdAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else if (params.hrAuthor) {
    batch.set(ref, {
      ownerId: params.hrAuthor.ownerId,
      vitrinaKey: params.post.vitrinaKey,
      postId: params.post.id,
      authorType: 'hr',
      authorId: params.hrAuthor.ownerId,
      authorName: (params.hrAuthor.name || 'Recursos Humanos').trim().slice(0, 160),
      authorRole: (params.hrAuthor.role || 'Direcção / Recursos Humanos').trim().slice(0, 120),
      employeeMec: '',
      portalKey: '',
      body: cleanBody,
      createdAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    throw new Error('Autor do comentário não identificado.');
  }

  await batch.commit();
  return commentId;
}

export async function deleteMuralComment(comment: WorkerMuralComment): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'vitrinaPortals', comment.vitrinaKey, 'muralComments', comment.id));
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Direct Contencioso Act Delivery (Warnings & Disciplinary Process Phases)
// ---------------------------------------------------------------------------

export type DisciplinaryDeliveryActKind =
  | 'advertencia'
  | 'despacho_abertura'
  | 'convocatoria'
  | 'acta_entrevista'
  | 'decisao_disciplinar';

/**
 * Sends a formal disciplinary act (Advertência, Despacho de Abertura, Convocatória,
 * Acta de Entrevista, or Comunicado de Decisão) directly to the worker's "Contencioso"
 * inbox in the Worker Portal, automatically provisioning the portal if not yet created.
 */
export async function sendDisciplinaryActToWorkerPortal(params: {
  ownerId: string;
  company: CompanySettings | null;
  employee: Employee;
  existingPortal?: WorkerPortalProfile | null;
  category: DisciplinaryDeliveryActKind;
  title: string;
  documentCode: string;
  summary: string;
  documentContent: string;
  sourceType: 'warning' | 'disciplinary';
  sourceId: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentDataUrl?: string;
  sentByName: string;
  sentByEmail: string;
}): Promise<{
  deliveryId: string;
  portal: WorkerPortalProfile;
  provisionedNewPortal: boolean;
  temporaryPassword?: string;
}> {
  let portal = params.existingPortal || null;
  let provisionedNewPortal = false;
  let temporaryPassword: string | undefined;

  if (!portal) {
    const prov = await provisionWorkerCredential({
      ownerId: params.ownerId,
      company: params.company,
      employee: params.employee,
    });
    portal = prov.portal;
    provisionedNewPortal = true;
    temporaryPassword = prov.plainPassword;
  }

  const deliveryId = await sendDocumentToWorkerPortal({
    ownerId: params.ownerId,
    portal,
    category: params.category,
    title: params.title,
    documentCode: params.documentCode,
    summary: params.summary,
    documentContent: params.documentContent,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    attachmentName: params.attachmentName,
    attachmentMime: params.attachmentMime,
    attachmentDataUrl: params.attachmentDataUrl,
    requiresAcknowledgement: true,
    sentByName: params.sentByName,
    sentByEmail: params.sentByEmail,
  });

  return {
    deliveryId,
    portal,
    provisionedNewPortal,
    temporaryPassword,
  };
}

// ---------------------------------------------------------------------------
// Interlinked Worker Gamification Batch Synchronization (HR-Authoritative)
// ---------------------------------------------------------------------------

const GAMIF_FP_STORAGE_PREFIX = 'lexlabora_gamif_fp_v2_';

export function readCachedGamificationFingerprints(
  ownerId: string,
  vitrinaKey: string
): Map<string, string> {
  if (typeof window === 'undefined' || !ownerId || !vitrinaKey) return new Map();
  try {
    const raw = window.sessionStorage.getItem(`${GAMIF_FP_STORAGE_PREFIX}${ownerId}_${vitrinaKey}`);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const map = new Map<string, string>();
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v) map.set(k, v);
    }
    return map;
  } catch {
    return new Map();
  }
}

export function writeCachedGamificationFingerprints(
  ownerId: string,
  vitrinaKey: string,
  map: Map<string, string>
): void {
  if (typeof window === 'undefined' || !ownerId || !vitrinaKey) return;
  try {
    const obj: Record<string, string> = {};
    map.forEach((val, key) => {
      obj[key] = val;
    });
    window.sessionStorage.setItem(
      `${GAMIF_FP_STORAGE_PREFIX}${ownerId}_${vitrinaKey}`,
      JSON.stringify(obj)
    );
  } catch {
    // Ignore storage errors
  }
}

/**
 * Synchronizes computed gamification standings to:
 *  1) workerPortals/{portalKey}/gamification/current (private breakdown — read-only for worker)
 *  2) vitrinaPortals/{vitrinaKey}/leaderboard/{employeeId} (sanitized ranking — zero disciplinary PII)
 *
 * Respects Firestore security rule lookup limits by chunking writes into batches of at most 6 workers
 * (<= 12 writes per batch) and skips writing unchanged items when existingFingerprints match.
 */
export async function syncWorkerGamificationBatch(params: {
  ownerId: string;
  vitrinaKey: string;
  items: Array<{
    portal: WorkerPortalProfile | null;
    profile: WorkerGamificationProfile;
    leaderboardEntry: WorkerLeaderboardEntry | null;
  }>;
  existingLeaderboardEmployeeIds?: string[];
  previousFingerprints?: Map<string, string>;
}): Promise<{ syncedProfiles: number; syncedLeaderboard: number; removedStale: number }> {
  const { ownerId, vitrinaKey, items, existingLeaderboardEmployeeIds = [], previousFingerprints } =
    params;

  if (!ownerId || !vitrinaKey) {
    return { syncedProfiles: 0, syncedLeaderboard: 0, removedStale: 0 };
  }

  const CHUNK_SIZE = 6;
  let syncedProfiles = 0;
  let syncedLeaderboard = 0;

  const activeLeaderboardIds = new Set<string>();
  const toSync = items.filter((item) => {
    if (item.leaderboardEntry) {
      activeLeaderboardIds.add(item.leaderboardEntry.employeeId);
    }
    if (!item.portal || !item.portal.portalKey || !item.portal.active) return false;
    if (
      previousFingerprints &&
      previousFingerprints.get(item.profile.employeeId) === item.profile.fingerprint
    ) {
      return false;
    }
    return true;
  });

  for (let i = 0; i < toSync.length; i += CHUNK_SIZE) {
    const chunk = toSync.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    let ops = 0;

    for (const item of chunk) {
      if (!item.portal?.portalKey || !item.portal.active) continue;
      const p = item.profile;
      const safeName = (p.employeeName.trim() || 'Colaborador').slice(0, 160);
      const safeMec = (p.employeeMec.trim() || '—').slice(0, 40);
      const safeDept = (p.employeeDepartment || '').slice(0, 100);
      const safeRole = (p.employeeRole || '').slice(0, 120);
      const safeFingerprint = (p.fingerprint || 'v2').slice(0, 128);

      const profileRef = doc(db, 'workerPortals', item.portal.portalKey, 'gamification', 'current');
      batch.set(profileRef, {
        ownerId: p.ownerId,
        employeeId: p.employeeId,
        portalKey: item.portal.portalKey,
        vitrinaKey,
        employeeName: safeName,
        employeeMec: safeMec,
        employeeDepartment: safeDept,
        employeeRole: safeRole,
        totalScore: p.totalScore,
        stars: p.stars,
        tier: p.tier,
        rankPosition: p.rankPosition,
        totalRankedWorkers: p.totalRankedWorkers,
        disciplineScore: p.disciplineScore,
        disciplineBasePoints: p.disciplineBasePoints,
        warningsLightCount: p.warningsLightCount,
        warningsModerateCount: p.warningsModerateCount,
        warningsGraveCount: p.warningsGraveCount,
        warningsTotalCount: p.warningsTotalCount,
        warningsPenalty: p.warningsPenalty,
        processesActiveCount: p.processesActiveCount,
        processesConcludedCount: p.processesConcludedCount,
        processesTotalCount: p.processesTotalCount,
        processesPenalty: p.processesPenalty,
        cleanRecordBonus: p.cleanRecordBonus,
        interactionScore: p.interactionScore,
        muralReactionsCount: p.muralReactionsCount,
        muralCommentsCount: p.muralCommentsCount,
        activitiesConfirmedCount: p.activitiesConfirmedCount,
        feedbackSubmittedCount: p.feedbackSubmittedCount,
        feedbackImplementedCount: p.feedbackImplementedCount,
        personalDocsValidatedCount: p.personalDocsValidatedCount,
        deliveriesConfirmedCount: p.deliveriesConfirmedCount,
        portalActivatedBonus: p.portalActivatedBonus,
        tasksScore: p.tasksScore ?? 0,
        tasksPenalty: p.tasksPenalty ?? 0,
        tasksAssignedCount: p.tasksAssignedCount ?? 0,
        tasksAcceptedOnTimeCount: p.tasksAcceptedOnTimeCount ?? 0,
        tasksFastResponseCount: p.tasksFastResponseCount ?? 0,
        tasksLateResponseCount: p.tasksLateResponseCount ?? 0,
        tasksCompletedCount: p.tasksCompletedCount ?? 0,
        tasksCompletedOnTimeCount: p.tasksCompletedOnTimeCount ?? 0,
        tasksOverdueCount: p.tasksOverdueCount ?? 0,
        tasksEvaluatedCount: p.tasksEvaluatedCount ?? 0,
        tasksAvgRating: p.tasksAvgRating ?? 0,
        badges: p.badges.slice(0, 10),
        statusNote: p.statusNote.slice(0, 400),
        fingerprint: safeFingerprint,
        computedAtIso: p.computedAtIso,
        updatedAt: serverTimestamp(),
      });
      ops++;
      syncedProfiles++;

      if (item.leaderboardEntry) {
        const lb = item.leaderboardEntry;
        const lbRef = doc(db, 'vitrinaPortals', vitrinaKey, 'leaderboard', lb.employeeId);
        batch.set(lbRef, {
          ownerId: lb.ownerId,
          vitrinaKey,
          employeeId: lb.employeeId,
          employeeName: safeName,
          employeeDepartment: safeDept,
          employeeRole: safeRole,
          totalScore: lb.totalScore,
          stars: lb.stars,
          tier: lb.tier,
          rankPosition: Math.max(1, lb.rankPosition),
          badges: lb.badges.slice(0, 10),
          interactionScore: lb.interactionScore,
          computedAtIso: lb.computedAtIso,
          updatedAt: serverTimestamp(),
        });
        ops++;
        syncedLeaderboard++;
      }
    }

    if (ops > 0) {
      await batch.commit();
    }
  }

  // Remove stale leaderboard entries for deactivated or terminated employees
  const staleIds = existingLeaderboardEmployeeIds.filter((empId) => !activeLeaderboardIds.has(empId));
  let removedStale = 0;
  for (let i = 0; i < staleIds.length; i += CHUNK_SIZE) {
    const chunk = staleIds.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const empId of chunk) {
      batch.delete(doc(db, 'vitrinaPortals', vitrinaKey, 'leaderboard', empId));
      removedStale++;
    }
    await batch.commit();
  }

  return { syncedProfiles, syncedLeaderboard, removedStale };
}

/**
 * Background cross-environment sync helper triggered from App.tsx whenever HR creates/updates/annuls
 * warnings, disciplinary processes, or employee statuses outside the Portal do Trabalhador hub.
 * Performs bounded one-time reads of engagement collections, recalculates the exact v2 gamification
 * scores, and updates ONLY changed worker portals + leaderboard entries.
 */
export async function syncWorkspaceGamificationFromFirestore(params: {
  ownerId: string;
  vitrinaKey: string;
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  attendanceRecords?: AttendanceRecord[];
  salesTargets?: SalesTargetRecord[];
  workerPortals?: WorkerPortalProfile[];
}): Promise<{ syncedProfiles: number; syncedLeaderboard: number; removedStale: number }> {
  const { ownerId, vitrinaKey, employees, warnings, processes } = params;
  if (!ownerId || !vitrinaKey || employees.length === 0) {
    return { syncedProfiles: 0, syncedLeaderboard: 0, removedStale: 0 };
  }

  const [
    portalsSnap,
    muralReactionsSnap,
    muralCommentsSnap,
    rsvpsSnap,
    feedbacksSnap,
    personalDocsSnap,
    deliveriesSnap,
    tasksSnap,
    leaderboardSnap,
    attendanceSnap,
    salesTargetsSnap,
  ] = await Promise.all([
    params.workerPortals && params.workerPortals.length > 0
      ? Promise.resolve(null)
      : getDocs(query(collection(db, 'workerPortals'), where('ownerId', '==', ownerId), limit(300))),
    getDocs(query(collection(db, 'vitrinaPortals', vitrinaKey, 'muralReactions'), limit(400))),
    getDocs(query(collection(db, 'vitrinaPortals', vitrinaKey, 'muralComments'), limit(250))),
    getDocs(query(collection(db, 'hrPortalEvents', ownerId, 'activityRsvps'), limit(250))),
    getDocs(query(collection(db, 'hrPortalEvents', ownerId, 'feedbacks'), limit(150))),
    getDocs(query(collection(db, 'hrPortalEvents', ownerId, 'personalDocs'), limit(150))),
    getDocs(query(collection(db, 'hrPortalEvents', ownerId, 'deliveries'), limit(150))),
    getDocs(query(collection(db, 'hrPortalEvents', ownerId, 'tasks'), limit(200))),
    getDocs(query(collection(db, 'vitrinaPortals', vitrinaKey, 'leaderboard'), limit(150))),
    params.attendanceRecords !== undefined
      ? Promise.resolve(null)
      : getDocs(query(collection(db, 'attendanceRecords'), where('ownerId', '==', ownerId), limit(250))),
    params.salesTargets !== undefined
      ? Promise.resolve(null)
      : getDocs(query(collection(db, 'hrPortalEvents', ownerId, 'salesTargets'), limit(150))),
  ]);

  const workerPortals: WorkerPortalProfile[] = portalsSnap
    ? portalsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkerPortalProfile, 'id'>) }))
    : params.workerPortals || [];

  const activePortalsCount = workerPortals.filter((p) => p.active && p.portalKey).length;
  const existingLeaderboardIds = leaderboardSnap.docs.map((d) => d.id);
  if (activePortalsCount === 0 && existingLeaderboardIds.length === 0) {
    return { syncedProfiles: 0, syncedLeaderboard: 0, removedStale: 0 };
  }

  const muralReactions = muralReactionsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WorkerMuralReaction, 'id'>),
  }));
  const muralComments = muralCommentsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WorkerMuralComment, 'id'>),
  }));
  const activityRsvps = rsvpsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WorkerActivityRsvpRecord, 'id'>),
  }));
  const feedbacks = feedbacksSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WorkerFeedbackRecord, 'id'>),
  }));
  const personalDocs = personalDocsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WorkerPersonalDocRecord, 'id'>),
  }));
  const deliveries = deliveriesSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WorkerDeliveryRecord, 'id'>),
  }));
  const tasks = tasksSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WorkerTaskRecord, 'id'>),
  }));
  const attendanceRecords: AttendanceRecord[] = attendanceSnap
    ? attendanceSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
    : params.attendanceRecords || [];
  const salesTargets: SalesTargetRecord[] = salesTargetsSnap
    ? salesTargetsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SalesTargetRecord, 'id'>) }))
    : params.salesTargets || [];

  const computed = computeWorkspaceGamification({
    ownerId,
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
    tasks,
    attendanceRecords,
    salesTargets,
  });

  const cachedFp = readCachedGamificationFingerprints(ownerId, vitrinaKey);
  const res = await syncWorkerGamificationBatch({
    ownerId,
    vitrinaKey,
    items: computed,
    existingLeaderboardEmployeeIds: existingLeaderboardIds,
    previousFingerprints: cachedFp,
  });

  const nextFp = new Map(cachedFp);
  for (const item of computed) {
    if (item.portal?.portalKey && item.portal.active) {
      nextFp.set(item.profile.employeeId, item.profile.fingerprint);
    }
  }
  writeCachedGamificationFingerprints(ownerId, vitrinaKey, nextFp);

  return res;
}

// ---------------------------------------------------------------------------
// Gestão de Tarefas & Atribuições (Dual-Write HR <-> Portal do Trabalhador)
// ---------------------------------------------------------------------------

export function generateNextTaskCode(existingTasks: WorkerTaskRecord[], prefix = 'TAR'): string {
  const year = new Date().getFullYear();
  let maxSeq = 0;
  for (const t of existingTasks) {
    const match = t.code?.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function getDefaultReminderThresholdDays(priority: WorkerTaskPriority): number {
  return priority === 'Normal' ? 1 : 2;
}

export { findLinkedEmployeeForUser } from './workerNotificationHelpers';

export async function createWorkerTask(params: {
  ownerId: string;
  code: string;
  assigneeType: 'worker' | 'self';
  employee?: Employee | null;
  portalKey?: string;
  syncSelfToWorkerPortal?: boolean;
  selfName?: string;
  selfEmail?: string;
  selfDepartment?: string;
  title: string;
  description: string;
  category: WorkerTaskCategory;
  priority: WorkerTaskPriority;
  dueDate: string;
  reminderThresholdDays?: number;
  assignedByName: string;
  assignedByEmail: string;
}): Promise<WorkerTaskRecord> {
  const taskId = makeDocId('task');
  const now = new Date();
  const assignedAtIso = now.toISOString();
  const acceptDeadlineIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  const isWorker = params.assigneeType === 'worker' && Boolean(params.employee);
  const isSyncedSelf =
    params.assigneeType === 'self' &&
    Boolean(params.syncSelfToWorkerPortal) &&
    Boolean(params.employee) &&
    Boolean((params.portalKey || '').trim());
  const portalKey = isWorker || isSyncedSelf ? (params.portalKey || '').trim() : '';
  const linkedEmp = isWorker || isSyncedSelf ? params.employee! : null;
  const thresholdDays = Math.max(
    1,
    Math.min(30, Math.round(params.reminderThresholdDays || getDefaultReminderThresholdDays(params.priority)))
  );

  const payload = {
    code: params.code.trim().slice(0, 40),
    ownerId: params.ownerId,
    assigneeType: isWorker ? ('worker' as const) : ('self' as const),
    employeeId: linkedEmp ? linkedEmp.id : '',
    portalKey,
    assigneeName: (linkedEmp ? linkedEmp.fullName : params.selfName || params.assignedByName)
      .trim()
      .slice(0, 160),
    assigneeMec: (linkedEmp ? linkedEmp.mecNumber || (isWorker ? '' : 'ADMIN') : 'GESTOR')
      .trim()
      .slice(0, 40),
    assigneeDepartment: (
      linkedEmp ? linkedEmp.department || params.selfDepartment || 'Gestão / RH' : params.selfDepartment || 'Gestão / RH'
    )
      .trim()
      .slice(0, 120),
    assigneeEmail: (
      (linkedEmp?.email || '').trim() || params.selfEmail || params.assignedByEmail
    )
      .trim()
      .toLowerCase()
      .slice(0, 120),
    title: params.title.trim().slice(0, 180),
    description: params.description.trim().slice(0, 4000),
    category: params.category,
    priority: params.priority,
    dueDate: params.dueDate,
    status: (isWorker ? 'aguarda_aceitacao' : 'em_curso') as WorkerTaskStatus,
    assignedByName: params.assignedByName.trim().slice(0, 120),
    assignedByEmail: params.assignedByEmail.trim().toLowerCase().slice(0, 120),
    assignedAtIso,
    acceptDeadlineIso,
    acceptedAtIso: isWorker ? '' : assignedAtIso,
    rejectedAtIso: '',
    rejectionReason: '',
    respondedWithin24h: !isWorker,
    responseHours: isWorker ? -1 : 0,
    completedAtIso: '',
    completedOnTime: false,
    completionNote: '',
    evaluationStars: 0,
    evaluationNote: '',
    evaluatedAtIso: '',
    evaluatedByName: '',
    evaluatedByEmail: '',
    origin: 'manager_assigned' as const,
    requiresManagerApproval: false,
    approvalStatus: 'nao_aplicavel' as const,
    approvedByName: '',
    approvedByEmail: '',
    approvedAtIso: '',
    approvalRejectionReason: '',
    countsForGamification: isWorker,
    reminderThresholdDays: thresholdDays,
    lastManagerReminderAtIso: '',
    lastManagerReminderByName: '',
    lastManagerReminderMessage: '',
    managerReminderCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'hrPortalEvents', params.ownerId, 'tasks', taskId), payload);
  if (portalKey) {
    batch.set(doc(db, 'workerPortals', portalKey, 'tasks', taskId), payload);
  }
  await batch.commit();

  return {
    id: taskId,
    ...payload,
  };
}

export async function createWorkerSelfTask(params: {
  profile: WorkerPortalProfile;
  existingTasks: WorkerTaskRecord[];
  title: string;
  description: string;
  category: WorkerTaskCategory;
  priority: WorkerTaskPriority;
  dueDate: string;
  reminderThresholdDays: number;
  requiresManagerApproval: boolean;
}): Promise<WorkerTaskRecord> {
  const { profile } = params;
  const taskId = makeDocId('task');
  const nowIso = new Date().toISOString();
  const code = generateNextTaskCode(params.existingTasks, 'TP');
  const thresholdDays = Math.max(1, Math.min(30, Math.round(params.reminderThresholdDays || 1)));
  const requiresApproval = Boolean(params.requiresManagerApproval);

  const payload = {
    code,
    ownerId: profile.ownerId,
    assigneeType: 'worker' as const,
    employeeId: profile.employeeId,
    portalKey: profile.portalKey,
    assigneeName: profile.fullName.trim().slice(0, 160),
    assigneeMec: (profile.mecNumber || '').trim().slice(0, 40),
    assigneeDepartment: (profile.department || '').trim().slice(0, 120),
    assigneeEmail: (profile.email || '').trim().toLowerCase().slice(0, 120),
    title: params.title.trim().slice(0, 180),
    description: params.description.trim().slice(0, 4000),
    category: params.category,
    priority: params.priority,
    dueDate: params.dueDate,
    status: (requiresApproval ? 'aguarda_aprovacao' : 'em_curso') as WorkerTaskStatus,
    assignedByName: profile.fullName.trim().slice(0, 120),
    assignedByEmail: (profile.email || '').trim().toLowerCase().slice(0, 120),
    assignedAtIso: nowIso,
    acceptDeadlineIso: nowIso,
    acceptedAtIso: nowIso,
    rejectedAtIso: '',
    rejectionReason: '',
    respondedWithin24h: true,
    responseHours: 0,
    completedAtIso: '',
    completedOnTime: false,
    completionNote: '',
    evaluationStars: 0,
    evaluationNote: '',
    evaluatedAtIso: '',
    evaluatedByName: '',
    evaluatedByEmail: '',
    origin: 'worker_self' as const,
    requiresManagerApproval: requiresApproval,
    approvalStatus: (requiresApproval ? 'pendente' : 'nao_aplicavel') as 'pendente' | 'nao_aplicavel',
    approvedByName: '',
    approvedByEmail: '',
    approvedAtIso: '',
    approvalRejectionReason: '',
    countsForGamification: false,
    reminderThresholdDays: thresholdDays,
    lastManagerReminderAtIso: '',
    lastManagerReminderByName: '',
    lastManagerReminderMessage: '',
    managerReminderCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerPortals', profile.portalKey, 'tasks', taskId), payload);
  if (requiresApproval) {
    batch.set(doc(db, 'hrPortalEvents', profile.ownerId, 'tasks', taskId), payload);
  }
  await batch.commit();

  if (requiresApproval) {
    triggerWorkspaceBackgroundPush({
      ownerId: profile.ownerId,
      portalKey: profile.portalKey,
      title: `Tarefa Aguarda Aprovação · ${profile.fullName}`,
      body: `${code} — ${params.title.trim()}`,
      tag: `task-app-${taskId}`,
      section: 'atribuicoes',
      targetRoles: ['admin', 'superior', 'team_manager'],
    });
  }

  return {
    id: taskId,
    ...payload,
  };
}

export async function updateWorkerSelfTask(params: {
  task: WorkerTaskRecord;
  title?: string;
  description?: string;
  category?: WorkerTaskCategory;
  priority?: WorkerTaskPriority;
  dueDate?: string;
  reminderThresholdDays?: number;
  submitForApproval?: boolean;
}): Promise<void> {
  const { task } = params;
  const nowIso = new Date().toISOString();
  const nextTitle = (params.title !== undefined ? params.title : task.title).trim().slice(0, 180);
  const nextDesc = (params.description !== undefined ? params.description : task.description).trim().slice(0, 4000);
  const nextCategory = params.category ?? task.category;
  const nextPriority = params.priority ?? task.priority;
  const nextDueDate = params.dueDate ?? task.dueDate;
  const nextThreshold = Math.max(
    1,
    Math.min(30, Math.round(params.reminderThresholdDays ?? task.reminderThresholdDays ?? 1))
  );

  const promotingToApproval = Boolean(params.submitForApproval && !task.requiresManagerApproval);
  const batch = writeBatch(db);

  if (promotingToApproval) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), {
      title: nextTitle,
      description: nextDesc,
      category: nextCategory,
      priority: nextPriority,
      dueDate: nextDueDate,
      reminderThresholdDays: nextThreshold,
      requiresManagerApproval: true,
      approvalStatus: 'pendente',
      countsForGamification: false,
      status: 'aguarda_aprovacao',
      updatedAt: serverTimestamp(),
    });
    // Create the corresponding HR inbox document atomically so the superior receives it immediately
    batch.set(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), {
      code: task.code,
      ownerId: task.ownerId,
      assigneeType: 'worker',
      employeeId: task.employeeId,
      portalKey: task.portalKey,
      assigneeName: task.assigneeName,
      assigneeMec: task.assigneeMec,
      assigneeDepartment: task.assigneeDepartment,
      assigneeEmail: task.assigneeEmail,
      title: nextTitle,
      description: nextDesc,
      category: nextCategory,
      priority: nextPriority,
      dueDate: nextDueDate,
      status: 'aguarda_aprovacao',
      assignedByName: task.assignedByName,
      assignedByEmail: task.assignedByEmail,
      assignedAtIso: task.assignedAtIso || nowIso,
      acceptDeadlineIso: task.acceptDeadlineIso || nowIso,
      acceptedAtIso: task.acceptedAtIso || nowIso,
      rejectedAtIso: '',
      rejectionReason: '',
      respondedWithin24h: true,
      responseHours: 0,
      completedAtIso: '',
      completedOnTime: false,
      completionNote: '',
      evaluationStars: 0,
      evaluationNote: '',
      evaluatedAtIso: '',
      evaluatedByName: '',
      evaluatedByEmail: '',
      origin: 'worker_self',
      requiresManagerApproval: true,
      approvalStatus: 'pendente',
      approvedByName: '',
      approvedByEmail: '',
      approvedAtIso: '',
      approvalRejectionReason: '',
      countsForGamification: false,
      reminderThresholdDays: nextThreshold,
      lastManagerReminderAtIso: '',
      lastManagerReminderByName: '',
      lastManagerReminderMessage: '',
      managerReminderCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    const workerUpdates: Record<string, unknown> = {
      title: nextTitle,
      description: nextDesc,
      category: nextCategory,
      priority: nextPriority,
      dueDate: nextDueDate,
      reminderThresholdDays: nextThreshold,
      status: task.status,
      updatedAt: serverTimestamp(),
    };
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), workerUpdates);
    if (task.requiresManagerApproval && task.approvalStatus === 'pendente') {
      batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), workerUpdates);
    }
  }

  await batch.commit();

  if (promotingToApproval) {
    triggerWorkspaceBackgroundPush({
      ownerId: task.ownerId,
      portalKey: task.portalKey,
      title: `Tarefa Submetida para Aprovação · ${task.assigneeName}`,
      body: `${task.code} — ${nextTitle}`,
      tag: `task-app-${task.id}`,
      section: 'atribuicoes',
      targetRoles: ['admin', 'superior', 'team_manager'],
    });
  }
}

export async function deleteWorkerSelfTask(task: WorkerTaskRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id));
  if (task.requiresManagerApproval) {
    batch.delete(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id));
  }
  await batch.commit();
}

export async function reviewWorkerSelfTaskApproval(params: {
  task: WorkerTaskRecord;
  decision: 'approve' | 'reject';
  reviewerName: string;
  reviewerEmail: string;
  rejectionReason?: string;
}): Promise<void> {
  const { task, decision } = params;
  const nowIso = new Date().toISOString();
  const updates =
    decision === 'approve'
      ? {
          status: 'em_curso' as WorkerTaskStatus,
          approvalStatus: 'aprovada' as const,
          countsForGamification: true,
          approvedByName: params.reviewerName.trim().slice(0, 120),
          approvedByEmail: params.reviewerEmail.trim().toLowerCase().slice(0, 120),
          approvedAtIso: nowIso,
          approvalRejectionReason: '',
          updatedAt: serverTimestamp(),
        }
      : {
          // Remains em_curso as a personal task so the worker keeps tracking it without gamification
          status: 'em_curso' as WorkerTaskStatus,
          approvalStatus: 'rejeitada' as const,
          countsForGamification: false,
          approvedByName: params.reviewerName.trim().slice(0, 120),
          approvedByEmail: params.reviewerEmail.trim().toLowerCase().slice(0, 120),
          approvedAtIso: nowIso,
          approvalRejectionReason: (params.rejectionReason || '').trim().slice(0, 1000),
          updatedAt: serverTimestamp(),
        };

  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();
}

export async function sendTaskDeadlineReminder(params: {
  task: WorkerTaskRecord;
  senderName: string;
  message: string;
}): Promise<void> {
  const { task } = params;
  const nowIso = new Date().toISOString();
  const nextCount = Math.min(500, (task.managerReminderCount || 0) + 1);
  const updates = {
    lastManagerReminderAtIso: nowIso,
    lastManagerReminderByName: params.senderName.trim().slice(0, 120),
    lastManagerReminderMessage: params.message.trim().slice(0, 1000),
    managerReminderCount: nextCount,
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();
}

export async function respondToWorkerTask(params: {
  task: WorkerTaskRecord;
  decision: 'accept' | 'reject';
  rejectionReason?: string;
}): Promise<{ respondedWithin24h: boolean; responseHours: number }> {
  const { task, decision } = params;
  const now = new Date();
  const nowIso = now.toISOString();
  const assignedMs = new Date(task.assignedAtIso).getTime();
  const deadlineMs = new Date(task.acceptDeadlineIso).getTime();
  const responseHours = Number.isFinite(assignedMs)
    ? Math.max(0, Math.round(((now.getTime() - assignedMs) / 3600000) * 10) / 10)
    : 0;
  const respondedWithin24h = Number.isFinite(deadlineMs)
    ? now.getTime() <= deadlineMs
    : responseHours <= 24;

  const updates =
    decision === 'accept'
      ? {
          status: 'em_curso' as WorkerTaskStatus,
          acceptedAtIso: nowIso,
          rejectedAtIso: '',
          rejectionReason: '',
          respondedWithin24h,
          responseHours,
          updatedAt: serverTimestamp(),
        }
      : {
          status: 'recusada' as WorkerTaskStatus,
          acceptedAtIso: '',
          rejectedAtIso: nowIso,
          rejectionReason: (params.rejectionReason || '').trim().slice(0, 1500),
          respondedWithin24h,
          responseHours,
          updatedAt: serverTimestamp(),
        };

  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: task.ownerId,
    portalKey: task.portalKey,
    title:
      decision === 'accept'
        ? `Tarefa Aceite · ${task.assigneeName}`
        : `Tarefa Recusada · ${task.assigneeName}`,
    body: `${task.code} — ${task.title}`,
    tag: `task-resp-${task.id}-${decision}`,
    section: 'atribuicoes',
    targetRoles: ['admin', 'superior', 'team_manager'],
  });

  return { respondedWithin24h, responseHours };
}

export async function completeWorkerTask(params: {
  task: WorkerTaskRecord;
  completionNote?: string;
}): Promise<{ completedOnTime: boolean }> {
  const { task } = params;
  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = nowIso.slice(0, 10);
  const completedOnTime = !task.dueDate || todayStr <= task.dueDate;

  const updates = {
    status: 'concluida' as WorkerTaskStatus,
    completedAtIso: nowIso,
    completedOnTime,
    completionNote: (params.completionNote || '').trim().slice(0, 1500),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  const isPersonalOnly = task.origin === 'worker_self' && !task.requiresManagerApproval;
  if (!isPersonalOnly) {
    batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  }
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();

  if (!isPersonalOnly) {
    triggerWorkspaceBackgroundPush({
      ownerId: task.ownerId,
      portalKey: task.portalKey,
      title: `Tarefa Concluída para Avaliar · ${task.assigneeName}`,
      body: `${task.code} — ${task.title}`,
      tag: `task-done-${task.id}`,
      section: 'atribuicoes',
      targetRoles: ['admin', 'superior', 'team_manager'],
    });
  }

  return { completedOnTime };
}

export async function evaluateWorkerTask(params: {
  task: WorkerTaskRecord;
  evaluationStars: number;
  evaluationNote: string;
  evaluatedByName: string;
  evaluatedByEmail: string;
}): Promise<void> {
  const { task } = params;
  const clampedStars = Math.max(1, Math.min(5, Math.round(params.evaluationStars)));
  const updates = {
    status: 'avaliada' as WorkerTaskStatus,
    evaluationStars: clampedStars,
    evaluationNote: params.evaluationNote.trim().slice(0, 1500),
    evaluatedAtIso: new Date().toISOString(),
    evaluatedByName: params.evaluatedByName.trim().slice(0, 120),
    evaluatedByEmail: params.evaluatedByEmail.trim().toLowerCase().slice(0, 120),
    workerEvalResponseStatus: 'pendente' as EvaluationResponseStatus,
    workerEvalResponseNote: '',
    workerEvalRespondedAtIso: '',
    disobedienceRecordedAtIso: '',
    disobedienceRecordedByName: '',
    disobedienceRecordedByEmail: '',
    disobedienceNote: '',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();
}

export async function respondToTaskEvaluation(params: {
  task: WorkerTaskRecord;
  decision: 'aceite' | 'reavaliacao_pedida';
  note?: string;
}): Promise<void> {
  const { task, decision } = params;
  if (task.status !== 'avaliada') {
    throw new Error('Só é possível responder após a tarefa ser avaliada.');
  }
  const cleanNote = (params.note || '').trim().slice(0, 1500);
  if (decision === 'reavaliacao_pedida' && cleanNote.length < 5) {
    throw new Error('Indique o motivo fundamentado do pedido de reavaliação (mín. 5 caracteres).');
  }
  const updates = {
    workerEvalResponseStatus: decision as EvaluationResponseStatus,
    workerEvalResponseNote: cleanNote,
    workerEvalRespondedAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: task.ownerId,
    portalKey: task.portalKey,
    title:
      decision === 'aceite'
        ? `Avaliação Aceite · ${task.assigneeName}`
        : `Pedido de Reavaliação · ${task.assigneeName}`,
    body: `${task.code} — ${task.title}`,
    tag: `task-eval-resp-${task.id}-${decision}`,
    section: 'atribuicoes',
    targetRoles: ['admin', 'superior', 'team_manager'],
  });
}

export async function recordTaskDisobedienceByHr(params: {
  task: WorkerTaskRecord;
  actorName: string;
  actorEmail: string;
  note?: string;
}): Promise<void> {
  const { task } = params;
  if (task.status !== 'avaliada') {
    throw new Error('Só é possível registar desobediência em avaliações já emitidas.');
  }
  const updates = {
    workerEvalResponseStatus: 'desobediencia_registada' as EvaluationResponseStatus,
    disobedienceRecordedAtIso: new Date().toISOString(),
    disobedienceRecordedByName: params.actorName.trim().slice(0, 120) || 'Recursos Humanos',
    disobedienceRecordedByEmail: (params.actorEmail || '').trim().toLowerCase().slice(0, 120),
    disobedienceNote:
      (params.note || '').trim().slice(0, 1500) ||
      'Falta de resposta obrigatória à avaliação (desobediência nos termos da LGT vigente).',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();
}

export async function updateWorkerTaskDetails(params: {
  task: WorkerTaskRecord;
  title?: string;
  description?: string;
  category?: WorkerTaskCategory;
  priority?: WorkerTaskPriority;
  dueDate?: string;
  reminderThresholdDays?: number;
  status?: WorkerTaskStatus;
}): Promise<void> {
  const { task } = params;
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.title !== undefined) updates.title = params.title.trim().slice(0, 180);
  if (params.description !== undefined) updates.description = params.description.trim().slice(0, 4000);
  if (params.category !== undefined) updates.category = params.category;
  if (params.priority !== undefined) updates.priority = params.priority;
  if (params.dueDate !== undefined) updates.dueDate = params.dueDate;
  if (params.reminderThresholdDays !== undefined) {
    updates.reminderThresholdDays = Math.max(1, Math.min(30, Math.round(params.reminderThresholdDays)));
  }
  if (params.status !== undefined) updates.status = params.status;

  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();
}

export async function deleteWorkerTask(params: {
  task: WorkerTaskRecord;
  deletionReason: string;
  deletedByName: string;
  deletedByEmail: string;
}): Promise<void> {
  const { task } = params;
  const cleanReason = params.deletionReason.trim().slice(0, 1500);
  if (cleanReason.length < 5) {
    throw new Error('Indique uma justificação com pelo menos 5 caracteres para apagar a tarefa.');
  }
  const nowIso = new Date().toISOString();
  const updates = {
    deletedAtIso: nowIso,
    deletedByName: params.deletedByName.trim().slice(0, 120) || 'Recursos Humanos',
    deletedByEmail: (params.deletedByEmail || '').trim().toLowerCase().slice(0, 120),
    deletedByRole: 'hr' as const,
    deletionReason: cleanReason,
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  if (task.portalKey) {
    batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  }
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Gestão de Equipas — Sincronização Hierárquica & Acções do Gestor de Equipa
// ---------------------------------------------------------------------------

const TEAM_SYNC_CACHE_PREFIX = 'lexlabora_team_sync_v1_';

function readTeamSyncCache(ownerId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(`${TEAM_SYNC_CACHE_PREFIX}${ownerId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeTeamSyncCache(ownerId: string, cache: Record<string, string>): void {
  try {
    localStorage.setItem(`${TEAM_SYNC_CACHE_PREFIX}${ownerId}`, JSON.stringify(cache));
  } catch {
    // Non-fatal
  }
}

export function computeTeamHierarchyFingerprint(
  employees: Employee[],
  workerPortals: WorkerPortalProfile[]
): string {
  const empPart = employees
    .map((e) =>
      [
        e.id,
        e.fullName,
        e.mecNumber,
        e.role,
        e.department,
        e.email,
        e.status,
        e.isTeamManager ? '1' : '0',
        e.isAdminWorker ? '1' : '0',
        e.hasSalesTarget ? '1' : '0',
        e.salesTargetCurrency || 'AOA',
        e.supervisorId || '',
        e.supervisor || '',
      ].join('|')
    )
    .sort()
    .join(';');
  const portalPart = workerPortals
    .map((p) =>
      [
        p.employeeId,
        p.portalKey,
        p.active ? '1' : '0',
        p.isTeamManager ? '1' : '0',
        p.isAdminWorker ? '1' : '0',
        p.supervisorId || '',
        p.supervisorName || '',
      ].join('|')
    )
    .sort()
    .join(';');
  return `${empPart}##${portalPart}`;
}

/**
 * Synchronizes Team Manager hierarchy across:
 * 1. `workerPortals/{portalKey}` (`isTeamManager`, `supervisorId`, `supervisorName`)
 * 2. `workerPortals/{managerPortalKey}/teamMembers/{memberEmpId}` (manager's direct-report roster)
 * 3. `teamManagerLinks/{memberEmpId}` (Zero-Trust server-rules mapping, client-unreadable)
 */
export async function syncTeamHierarchyToPortals(params: {
  ownerId: string;
  employees: Employee[];
  workerPortals: WorkerPortalProfile[];
  forceEmployeeIds?: string[];
}): Promise<{ updatedPortals: number; updatedRosterDocs: number; updatedLinks: number }> {
  const { ownerId, employees, workerPortals, forceEmployeeIds = [] } = params;
  if (!ownerId) return { updatedPortals: 0, updatedRosterDocs: 0, updatedLinks: 0 };

  const empById = new Map<string, Employee>();
  for (const e of employees) {
    empById.set(e.id, e);
  }

  const portalByEmpId = new Map<string, WorkerPortalProfile>();
  for (const p of workerPortals) {
    portalByEmpId.set(p.employeeId, p);
  }

  const forceSet = new Set(forceEmployeeIds.filter(Boolean));
  const linkCache = readTeamSyncCache(ownerId);
  const nextLinkCache: Record<string, string> = { ...linkCache };

  type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
  const ops: BatchOp[] = [];
  let updatedPortals = 0;
  let updatedRosterDocs = 0;
  let updatedLinks = 0;

  // 1. Keep workerPortals/{portalKey} flags in sync with Employee master record
  for (const portal of workerPortals) {
    const emp = empById.get(portal.employeeId);
    if (!emp) continue;

    const validManager =
      emp.supervisorId && emp.supervisorId !== emp.id
        ? empById.get(emp.supervisorId)
        : undefined;
    const effectiveSupervisorId =
      validManager && validManager.isTeamManager ? validManager.id : '';
    const effectiveSupervisorName =
      validManager && validManager.isTeamManager
        ? validManager.fullName.slice(0, 160)
        : (emp.supervisor || '').slice(0, 160);
    const effectiveIsManager = Boolean(emp.isTeamManager) && emp.status !== 'Cessado';
    const effectiveIsAdminWorker = Boolean(emp.isAdminWorker) && emp.status !== 'Cessado';

    if (
      Boolean(portal.isTeamManager) !== effectiveIsManager ||
      Boolean(portal.isAdminWorker) !== effectiveIsAdminWorker ||
      (portal.supervisorId || '') !== effectiveSupervisorId ||
      (portal.supervisorName || '') !== effectiveSupervisorName
    ) {
      updatedPortals += 1;
      ops.push((batch) => {
        batch.update(doc(db, 'workerPortals', portal.portalKey), {
          isTeamManager: effectiveIsManager,
          isAdminWorker: effectiveIsAdminWorker,
          supervisorId: effectiveSupervisorId,
          supervisorName: effectiveSupervisorName,
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  // 2. Build expected direct reports per active Team Manager portal
  const expectedRosterByManagerPortal = new Map<string, Map<string, Omit<WorkerTeamMemberRef, 'id' | 'updatedAt'>>>();
  const managerPortalsToAudit = new Set<string>();

  for (const portal of workerPortals) {
    const emp = empById.get(portal.employeeId);
    const isOrWasManager = Boolean(portal.isTeamManager) || Boolean(emp?.isTeamManager) || forceSet.has(portal.employeeId);
    if (isOrWasManager) {
      managerPortalsToAudit.add(portal.portalKey);
    }
    if (emp && emp.isTeamManager && emp.status !== 'Cessado' && portal.active) {
      expectedRosterByManagerPortal.set(portal.portalKey, new Map());
    }
  }

  for (const emp of employees) {
    const manager =
      emp.supervisorId && emp.supervisorId !== emp.id
        ? empById.get(emp.supervisorId)
        : undefined;
    const managerPortal = manager ? portalByEmpId.get(manager.id) : undefined;
    const memberPortal = portalByEmpId.get(emp.id);

    const managerCanLead =
      Boolean(manager) &&
      Boolean(manager?.isTeamManager) &&
      manager?.status !== 'Cessado' &&
      Boolean(managerPortal?.active) &&
      emp.status !== 'Cessado';

    if (managerCanLead && manager && managerPortal) {
      const rosterMap = expectedRosterByManagerPortal.get(managerPortal.portalKey);
      if (rosterMap) {
        rosterMap.set(emp.id, {
          ownerId,
          managerEmployeeId: manager.id,
          managerPortalKey: managerPortal.portalKey,
          employeeId: emp.id,
          portalKey: memberPortal?.portalKey || '',
          fullName: (emp.fullName || '').slice(0, 160),
          mecNumber: (emp.mecNumber || '').slice(0, 40),
          role: (emp.role || '').slice(0, 120),
          department: (emp.department || '').slice(0, 100),
          email: (emp.email || '').slice(0, 120),
          status: emp.status,
          portalActive: Boolean(memberPortal?.active),
          hasSalesTarget: Boolean(emp.hasSalesTarget) && emp.status !== 'Cessado',
          salesTargetCurrency: (emp.salesTargetCurrency || 'AOA').slice(0, 12),
        });
      }
    }

    // 3. Zero-Trust hidden link doc `teamManagerLinks/{emp.id}`
    const linkActive = Boolean(managerCanLead && memberPortal?.active && managerPortal?.portalKey);
    const linkSig = linkActive && manager && managerPortal && memberPortal
      ? `1|${manager.id}|${managerPortal.portalKey}|${memberPortal.portalKey}`
      : '0';

    const prevSig = linkCache[emp.id];
    const shouldWriteLink =
      forceSet.has(emp.id) ||
      (linkActive && prevSig !== linkSig) ||
      (!linkActive && prevSig && prevSig !== '0');

    if (shouldWriteLink) {
      updatedLinks += 1;
      nextLinkCache[emp.id] = linkSig;
      ops.push((batch) => {
        batch.set(doc(db, 'teamManagerLinks', emp.id), {
          ownerId,
          memberEmployeeId: emp.id,
          memberPortalKey: memberPortal?.portalKey || '',
          managerEmployeeId: linkActive && manager ? manager.id : '',
          managerPortalKey: linkActive && managerPortal ? managerPortal.portalKey : '',
          active: linkActive,
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  // Diff existing `teamMembers` subcollections for every current/former manager portal
  await Promise.all(
    Array.from(managerPortalsToAudit).map(async (managerPortalKey) => {
      try {
        const snap = await getDocs(collection(db, 'workerPortals', managerPortalKey, 'teamMembers'));
        const existingByEmpId = new Map<string, WorkerTeamMemberRef>();
        snap.docs.forEach((d) => {
          existingByEmpId.set(d.id, { id: d.id, ...(d.data() as Omit<WorkerTeamMemberRef, 'id'>) });
        });

        const expectedMap = expectedRosterByManagerPortal.get(managerPortalKey) || new Map();

        // Upsert new or changed direct reports
        for (const [memberEmpId, expected] of expectedMap.entries()) {
          const cur = existingByEmpId.get(memberEmpId);
          const changed =
            !cur ||
            cur.portalKey !== expected.portalKey ||
            cur.fullName !== expected.fullName ||
            cur.mecNumber !== expected.mecNumber ||
            cur.role !== expected.role ||
            cur.department !== expected.department ||
            cur.email !== expected.email ||
            cur.status !== expected.status ||
            Boolean(cur.portalActive) !== Boolean(expected.portalActive) ||
            Boolean(cur.hasSalesTarget) !== Boolean(expected.hasSalesTarget) ||
            (cur.salesTargetCurrency || 'AOA') !== (expected.salesTargetCurrency || 'AOA') ||
            cur.managerEmployeeId !== expected.managerEmployeeId;

          if (changed) {
            updatedRosterDocs += 1;
            ops.push((batch) => {
              batch.set(doc(db, 'workerPortals', managerPortalKey, 'teamMembers', memberEmpId), {
                ...expected,
                updatedAt: serverTimestamp(),
              });
            });
          }
        }

        // Remove stale direct reports (or all if manager was revoked)
        for (const existingEmpId of existingByEmpId.keys()) {
          if (!expectedMap.has(existingEmpId)) {
            updatedRosterDocs += 1;
            ops.push((batch) => {
              batch.delete(doc(db, 'workerPortals', managerPortalKey, 'teamMembers', existingEmpId));
            });
          }
        }
      } catch (err) {
        console.warn('[TeamSync] Falha ao ler teamMembers:', managerPortalKey, err);
      }
    })
  );

  // Commit all operations in safe chunks
  const CHUNK = 40;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      op(batch);
    }
    await batch.commit();
  }

  writeTeamSyncCache(ownerId, nextLinkCache);
  return { updatedPortals, updatedRosterDocs, updatedLinks };
}

function writeTeamManagerActionLock(
  batch: ReturnType<typeof writeBatch>,
  managerProfile: WorkerPortalProfile,
  memberEmployeeId: string,
  memberPortalKey: string,
  taskId: string
): void {
  batch.set(doc(db, 'workerPortals', managerProfile.portalKey, 'teamActionLock', taskId), {
    ownerId: managerProfile.ownerId,
    memberEmployeeId,
    memberPortalKey,
    taskId,
    updatedAt: serverTimestamp(),
  });
}

export async function createTeamTaskByManager(params: {
  managerProfile: WorkerPortalProfile;
  member: WorkerTeamMemberRef;
  existingTasks: WorkerTaskRecord[];
  title: string;
  description: string;
  category: WorkerTaskCategory;
  priority: WorkerTaskPriority;
  dueDate: string;
  reminderThresholdDays?: number;
}): Promise<WorkerTaskRecord> {
  const { managerProfile, member } = params;
  if (!member.portalKey || !member.portalActive) {
    throw new Error('Este membro ainda não tem acesso activo ao Portal do Trabalhador.');
  }

  const taskId = makeDocId('task');
  const now = new Date();
  const assignedAtIso = now.toISOString();
  const acceptDeadlineIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const code = generateNextTaskCode(params.existingTasks, 'EQP');
  const thresholdDays = Math.max(
    1,
    Math.min(30, Math.round(params.reminderThresholdDays || getDefaultReminderThresholdDays(params.priority)))
  );

  const payload = {
    code: code.slice(0, 40),
    ownerId: managerProfile.ownerId,
    assigneeType: 'worker' as const,
    employeeId: member.employeeId,
    portalKey: member.portalKey,
    assigneeName: member.fullName.trim().slice(0, 160),
    assigneeMec: (member.mecNumber || '').trim().slice(0, 40),
    assigneeDepartment: (member.department || '').trim().slice(0, 120),
    assigneeEmail: (member.email || '').trim().toLowerCase().slice(0, 120),
    title: params.title.trim().slice(0, 180),
    description: params.description.trim().slice(0, 4000),
    category: params.category,
    priority: params.priority,
    dueDate: params.dueDate,
    status: 'aguarda_aceitacao' as WorkerTaskStatus,
    assignedByName: managerProfile.fullName.trim().slice(0, 120),
    assignedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    assignedByRole: 'team_manager' as const,
    assignedByEmployeeId: managerProfile.employeeId,
    assignedAtIso,
    acceptDeadlineIso,
    acceptedAtIso: '',
    rejectedAtIso: '',
    rejectionReason: '',
    respondedWithin24h: false,
    responseHours: -1,
    completedAtIso: '',
    completedOnTime: false,
    completionNote: '',
    evaluationStars: 0,
    evaluationNote: '',
    evaluatedAtIso: '',
    evaluatedByName: '',
    evaluatedByEmail: '',
    origin: 'manager_assigned' as const,
    requiresManagerApproval: false,
    approvalStatus: 'nao_aplicavel' as const,
    approvedByName: '',
    approvedByEmail: '',
    approvedAtIso: '',
    approvalRejectionReason: '',
    countsForGamification: true,
    reminderThresholdDays: thresholdDays,
    lastManagerReminderAtIso: '',
    lastManagerReminderByName: '',
    lastManagerReminderMessage: '',
    managerReminderCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, member.employeeId, member.portalKey, taskId);
  batch.set(doc(db, 'workerPortals', member.portalKey, 'tasks', taskId), payload);
  batch.set(doc(db, 'hrPortalEvents', managerProfile.ownerId, 'tasks', taskId), payload);
  await batch.commit();

  return {
    id: taskId,
    ...payload,
  };
}

export async function updateTeamTaskByManager(params: {
  managerProfile: WorkerPortalProfile;
  task: WorkerTaskRecord;
  title?: string;
  description?: string;
  category?: WorkerTaskCategory;
  priority?: WorkerTaskPriority;
  dueDate?: string;
  reminderThresholdDays?: number;
  status?: WorkerTaskStatus;
}): Promise<void> {
  const { managerProfile, task } = params;
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.title !== undefined) updates.title = params.title.trim().slice(0, 180);
  if (params.description !== undefined) updates.description = params.description.trim().slice(0, 4000);
  if (params.category !== undefined) updates.category = params.category;
  if (params.priority !== undefined) updates.priority = params.priority;
  if (params.dueDate !== undefined) updates.dueDate = params.dueDate;
  if (params.reminderThresholdDays !== undefined) {
    updates.reminderThresholdDays = Math.max(1, Math.min(30, Math.round(params.reminderThresholdDays)));
  }
  if (params.status !== undefined) updates.status = params.status;

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, task.employeeId, task.portalKey, task.id);
  batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  await batch.commit();
}

export async function reviewTeamSelfTaskApprovalByManager(params: {
  managerProfile: WorkerPortalProfile;
  task: WorkerTaskRecord;
  decision: 'approve' | 'reject';
  rejectionReason?: string;
}): Promise<void> {
  const { managerProfile, task, decision } = params;
  const nowIso = new Date().toISOString();
  const updates =
    decision === 'approve'
      ? {
          status: 'em_curso' as WorkerTaskStatus,
          approvalStatus: 'aprovada' as const,
          countsForGamification: true,
          approvedByName: managerProfile.fullName.trim().slice(0, 120),
          approvedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
          approvedAtIso: nowIso,
          approvalRejectionReason: '',
          updatedAt: serverTimestamp(),
        }
      : {
          status: 'em_curso' as WorkerTaskStatus,
          approvalStatus: 'rejeitada' as const,
          countsForGamification: false,
          approvedByName: managerProfile.fullName.trim().slice(0, 120),
          approvedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
          approvedAtIso: nowIso,
          approvalRejectionReason: (params.rejectionReason || '').trim().slice(0, 1000),
          updatedAt: serverTimestamp(),
        };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, task.employeeId, task.portalKey, task.id);
  batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  await batch.commit();
}

export async function evaluateTeamTaskByManager(params: {
  managerProfile: WorkerPortalProfile;
  task: WorkerTaskRecord;
  evaluationStars: number;
  evaluationNote: string;
}): Promise<void> {
  const { managerProfile, task } = params;
  const clampedStars = Math.max(1, Math.min(5, Math.round(params.evaluationStars)));
  const updates = {
    status: 'avaliada' as WorkerTaskStatus,
    evaluationStars: clampedStars,
    evaluationNote: params.evaluationNote.trim().slice(0, 1500),
    evaluatedAtIso: new Date().toISOString(),
    evaluatedByName: managerProfile.fullName.trim().slice(0, 120),
    evaluatedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    workerEvalResponseStatus: 'pendente' as EvaluationResponseStatus,
    workerEvalResponseNote: '',
    workerEvalRespondedAtIso: '',
    disobedienceRecordedAtIso: '',
    disobedienceRecordedByName: '',
    disobedienceRecordedByEmail: '',
    disobedienceNote: '',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, task.employeeId, task.portalKey, task.id);
  batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  await batch.commit();
}

export async function recordTaskDisobedienceByManager(params: {
  managerProfile: WorkerPortalProfile;
  task: WorkerTaskRecord;
  note?: string;
}): Promise<void> {
  const { managerProfile, task } = params;
  if (task.status !== 'avaliada') {
    throw new Error('Só é possível registar desobediência em avaliações já emitidas.');
  }
  const updates = {
    workerEvalResponseStatus: 'desobediencia_registada' as EvaluationResponseStatus,
    disobedienceRecordedAtIso: new Date().toISOString(),
    disobedienceRecordedByName: managerProfile.fullName.trim().slice(0, 120),
    disobedienceRecordedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    disobedienceNote:
      (params.note || '').trim().slice(0, 1500) ||
      'Falta de resposta obrigatória à avaliação (desobediência nos termos da LGT vigente).',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, task.employeeId, task.portalKey, task.id);
  batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  await batch.commit();
}

export async function sendTeamTaskDeadlineReminderByManager(params: {
  managerProfile: WorkerPortalProfile;
  task: WorkerTaskRecord;
  message: string;
}): Promise<void> {
  const { managerProfile, task } = params;
  const nowIso = new Date().toISOString();
  const nextCount = Math.min(500, (task.managerReminderCount || 0) + 1);
  const updates = {
    lastManagerReminderAtIso: nowIso,
    lastManagerReminderByName: managerProfile.fullName.trim().slice(0, 120),
    lastManagerReminderMessage: params.message.trim().slice(0, 1000),
    managerReminderCount: nextCount,
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, task.employeeId, task.portalKey, task.id);
  batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  await batch.commit();
}

export async function deleteTeamTaskByManager(params: {
  managerProfile: WorkerPortalProfile;
  task: WorkerTaskRecord;
  deletionReason: string;
}): Promise<void> {
  const { managerProfile, task } = params;
  const cleanReason = params.deletionReason.trim().slice(0, 1500);
  if (cleanReason.length < 5) {
    throw new Error('Indique uma justificação com pelo menos 5 caracteres para apagar a tarefa.');
  }
  const nowIso = new Date().toISOString();
  const updates = {
    deletedAtIso: nowIso,
    deletedByName: (managerProfile.fullName || 'Superior Hierárquico').trim().slice(0, 120),
    deletedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    deletedByRole: 'team_manager' as const,
    deletionReason: cleanReason,
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, task.employeeId, task.portalKey, task.id);
  batch.update(doc(db, 'workerPortals', task.portalKey, 'tasks', task.id), updates);
  batch.update(doc(db, 'hrPortalEvents', task.ownerId, 'tasks', task.id), updates);
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Rastreio de Efemérides & Datas Comemorativas (Portal do Trabalhador)
// ---------------------------------------------------------------------------

export async function saveEphemerisDefinition(params: {
  ownerId: string;
  existingId?: string;
  builtinKey?: string;
  title: string;
  description: string;
  category: import('../types').EphemerisCategory;
  recurrence: 'annual' | 'one_time';
  month: number;
  day: number;
  oneTimeYear?: number;
  active: boolean;
  suggestMural: boolean;
  muralLeadDays: number;
  muralCategory: import('../types').WorkerMuralCategory;
  muralTitleTemplate: string;
  muralBodyTemplate: string;
  suggestActivity: boolean;
  activityLeadDays: number;
  activityKind: import('../types').WorkerActivityKind;
  activityCategory: import('../types').WorkerActivityCategory;
  activityTitleTemplate: string;
  activityDescTemplate: string;
  activityDefaultTime: string;
  activityDefaultLocation: string;
  createdByName: string;
  createdByEmail: string;
  hasExistingDoc?: boolean;
}): Promise<string> {
  const cleanBuiltin = (params.builtinKey || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const docId =
    params.existingId ||
    (cleanBuiltin ? `ovr_${cleanBuiltin}` : makeDocId('efem'));
  const ref = doc(db, 'hrPortalEvents', params.ownerId, 'ephemerides', docId);
  const existsSnap = params.hasExistingDoc ? null : await getDoc(ref);
  const alreadyExists = Boolean(params.hasExistingDoc || existsSnap?.exists());

  const basePayload = {
    docType: 'definition' as const,
    ownerId: params.ownerId,
    builtinKey: cleanBuiltin,
    title: params.title.trim().slice(0, 180) || 'Efeméride',
    description: params.description.trim().slice(0, 1200),
    category: params.category,
    recurrence: params.recurrence,
    month: Math.max(1, Math.min(12, Math.round(params.month))),
    day: Math.max(1, Math.min(31, Math.round(params.day))),
    oneTimeYear:
      params.recurrence === 'one_time'
        ? Math.max(2020, Math.min(2100, Math.round(params.oneTimeYear || new Date().getFullYear())))
        : 0,
    active: Boolean(params.active),
    suggestMural: Boolean(params.suggestMural),
    muralLeadDays: Math.max(0, Math.min(30, Math.round(params.muralLeadDays))),
    muralCategory: params.muralCategory,
    muralTitleTemplate: params.muralTitleTemplate.trim().slice(0, 200),
    muralBodyTemplate: params.muralBodyTemplate.trim().slice(0, 4000),
    suggestActivity: Boolean(params.suggestActivity),
    activityLeadDays: Math.max(1, Math.min(60, Math.round(params.activityLeadDays || 14))),
    activityKind: params.activityKind,
    activityCategory: params.activityCategory,
    activityTitleTemplate: params.activityTitleTemplate.trim().slice(0, 180),
    activityDescTemplate: params.activityDescTemplate.trim().slice(0, 3000),
    activityDefaultTime: (params.activityDefaultTime || '10:00').trim().slice(0, 10),
    activityDefaultLocation: params.activityDefaultLocation.trim().slice(0, 180),
    createdByName: params.createdByName.trim().slice(0, 120) || 'Recursos Humanos',
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  if (alreadyExists) {
    await updateDoc(ref, basePayload);
  } else {
    await setDoc(ref, {
      ...basePayload,
      createdAt: serverTimestamp(),
    });
  }
  return docId;
}

export async function deleteEphemerisDefinition(
  ownerId: string,
  docId: string
): Promise<void> {
  await deleteDoc(doc(db, 'hrPortalEvents', ownerId, 'ephemerides', docId));
}

export async function recordEphemerisOccurrenceAction(params: {
  ownerId: string;
  occurrenceKey: string;
  ephemerisId: string;
  ephemerisTitle: string;
  occurrenceDateIso: string;
  existingAction?: import('../types').EphemerisActionRecord;
  muralPatch?: {
    status: import('../types').EphemerisMuralActionStatus;
    postId?: string;
    actedByName?: string;
  };
  activityPatch?: {
    status: import('../types').EphemerisActivityActionStatus;
    activityId?: string;
    actedByName?: string;
  };
}): Promise<void> {
  const cleanOccKey = params.occurrenceKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const ref = doc(db, 'hrPortalEvents', params.ownerId, 'ephemerides', cleanOccKey);
  const prev = params.existingAction || (await getDoc(ref)).data() as import('../types').EphemerisActionRecord | undefined;
  const nowIso = new Date().toISOString();

  const nextMuralStatus = params.muralPatch?.status ?? prev?.muralStatus ?? 'pendente';
  const nextMuralPostId =
    params.muralPatch !== undefined
      ? params.muralPatch.postId ?? (nextMuralStatus === 'pendente' ? '' : prev?.muralPostId || '')
      : prev?.muralPostId || '';
  const nextMuralActedAt =
    params.muralPatch !== undefined
      ? nextMuralStatus === 'pendente'
        ? ''
        : nowIso
      : prev?.muralActedAtIso || '';
  const nextMuralActedBy =
    params.muralPatch !== undefined
      ? nextMuralStatus === 'pendente'
        ? ''
        : (params.muralPatch.actedByName || 'RH').trim().slice(0, 120)
      : prev?.muralActedByName || '';

  const nextActStatus = params.activityPatch?.status ?? prev?.activityStatus ?? 'pendente';
  const nextActId =
    params.activityPatch !== undefined
      ? params.activityPatch.activityId ?? (nextActStatus === 'pendente' ? '' : prev?.activityId || '')
      : prev?.activityId || '';
  const nextActActedAt =
    params.activityPatch !== undefined
      ? nextActStatus === 'pendente'
        ? ''
        : nowIso
      : prev?.activityActedAtIso || '';
  const nextActActedBy =
    params.activityPatch !== undefined
      ? nextActStatus === 'pendente'
        ? ''
        : (params.activityPatch.actedByName || 'RH').trim().slice(0, 120)
      : prev?.activityActedByName || '';

  const payload = {
    docType: 'action' as const,
    ownerId: params.ownerId,
    occurrenceKey: cleanOccKey,
    ephemerisId: params.ephemerisId.trim().slice(0, 128),
    ephemerisTitle: params.ephemerisTitle.trim().slice(0, 180) || 'Efeméride',
    occurrenceDateIso: params.occurrenceDateIso.trim().slice(0, 10),
    muralStatus: nextMuralStatus,
    muralPostId: nextMuralPostId.slice(0, 128),
    muralActedAtIso: nextMuralActedAt.slice(0, 40),
    muralActedByName: nextMuralActedBy,
    activityStatus: nextActStatus,
    activityId: nextActId.slice(0, 128),
    activityActedAtIso: nextActActedAt.slice(0, 40),
    activityActedByName: nextActActedBy,
    updatedAt: serverTimestamp(),
  };

  if (prev) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
}

export async function saveCongratsConfig(params: {
  ownerId: string;
  hasExistingDoc?: boolean;
  autoSendEnabled: boolean;
  birthdayEnabled: boolean;
  birthdayPublishMural: boolean;
  birthdaySubjectTemplate: string;
  birthdayBodyTemplate: string;
  seniorityEnabled: boolean;
  seniorityPublishMural: boolean;
  senioritySubjectTemplate: string;
  seniorityBodyTemplate: string;
  companyAnniversaryEnabled: boolean;
  companyAnniversarySubjectTemplate: string;
  companyAnniversaryBodyTemplate: string;
  updatedByName: string;
  updatedByEmail: string;
}): Promise<string> {
  const docId = 'congrats_config';
  const ref = doc(db, 'hrPortalEvents', params.ownerId, 'ephemerides', docId);
  const existsSnap = params.hasExistingDoc ? null : await getDoc(ref);
  const alreadyExists = Boolean(params.hasExistingDoc || existsSnap?.exists());

  const payload = {
    docType: 'congrats_config' as const,
    ownerId: params.ownerId,
    autoSendEnabled: Boolean(params.autoSendEnabled),
    birthdayEnabled: Boolean(params.birthdayEnabled),
    birthdayPublishMural: Boolean(params.birthdayPublishMural),
    birthdaySubjectTemplate:
      params.birthdaySubjectTemplate.trim().slice(0, 240) || 'Feliz Aniversário, {nome}!',
    birthdayBodyTemplate: params.birthdayBodyTemplate.trim().slice(0, 4000),
    seniorityEnabled: Boolean(params.seniorityEnabled),
    seniorityPublishMural: Boolean(params.seniorityPublishMural),
    senioritySubjectTemplate:
      params.senioritySubjectTemplate.trim().slice(0, 240) ||
      'Parabéns pelos {anosLabel} na {empresa}, {nome}!',
    seniorityBodyTemplate: params.seniorityBodyTemplate.trim().slice(0, 4000),
    companyAnniversaryEnabled: Boolean(params.companyAnniversaryEnabled),
    companyAnniversarySubjectTemplate:
      params.companyAnniversarySubjectTemplate.trim().slice(0, 240) ||
      'Feliz {anos}.º Aniversário da {empresa}!',
    companyAnniversaryBodyTemplate: params.companyAnniversaryBodyTemplate.trim().slice(0, 4000),
    updatedByName: params.updatedByName.trim().slice(0, 120) || 'Recursos Humanos',
    updatedByEmail: params.updatedByEmail.trim().toLowerCase().slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  if (alreadyExists) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
  return docId;
}

export async function recordCongratsLog(params: {
  ownerId: string;
  logId: string;
  kind: import('../types').CongratsKind;
  occurrenceYear: number;
  occurrenceDateIso: string;
  targetId: string;
  targetName: string;
  recipientEmails: string[];
  recipientCount: number;
  milestoneNumber: number;
  subject: string;
  status: import('../types').CongratsLogStatus;
  channel: import('../types').CongratsChannel;
  errorMessage: string;
  sentAtIso?: string;
  triggeredByMode: 'automatico' | 'manual';
  triggeredByName: string;
}): Promise<string> {
  const safeDocId = params.logId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const ref = doc(db, 'hrPortalEvents', params.ownerId, 'ephemerides', safeDocId);
  const existingSnap = await getDoc(ref);

  const payload = {
    docType: 'congrats_log' as const,
    ownerId: params.ownerId,
    kind: params.kind,
    occurrenceYear: Math.max(1900, Math.min(2200, Math.round(params.occurrenceYear))),
    occurrenceDateIso: params.occurrenceDateIso.trim().slice(0, 10),
    targetId: params.targetId.trim().slice(0, 128),
    targetName: params.targetName.trim().slice(0, 180) || 'Destinatário',
    recipientEmails: params.recipientEmails
      .map((e) => e.trim().toLowerCase().slice(0, 120))
      .filter(Boolean)
      .slice(0, 100),
    recipientCount: Math.max(0, Math.round(params.recipientCount)),
    milestoneNumber: Math.max(0, Math.round(params.milestoneNumber)),
    subject: params.subject.trim().slice(0, 240),
    status: params.status,
    channel: params.channel,
    errorMessage: params.errorMessage.trim().slice(0, 500),
    sentAtIso: (params.sentAtIso || new Date().toISOString()).trim().slice(0, 40),
    triggeredByMode: params.triggeredByMode,
    triggeredByName: params.triggeredByName.trim().slice(0, 120) || 'Sistema Automático',
    updatedAt: serverTimestamp(),
  };

  if (existingSnap.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
  return safeDocId;
}

// ---------------------------------------------------------------------------
// Metas de Venda Periódicas (Dual-Write RH / Superior Hierárquico <-> Trabalhador)
// ---------------------------------------------------------------------------

export function generateNextSalesTargetCode(existing: SalesTargetRecord[]): string {
  const year = new Date().getFullYear();
  let maxSeq = 0;
  for (const item of existing) {
    const match = item.code?.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `MTV-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function computeSalesTargetOutcome(
  targetAmount: number,
  achievedAmount: number
): { achievementPercent: number; outcome: SalesTargetOutcome } {
  const safeTarget = Math.max(0.01, Number(targetAmount) || 0);
  const safeAchieved = Math.max(0, Number(achievedAmount) || 0);
  const rawPct = (safeAchieved / safeTarget) * 100;
  const achievementPercent = Math.min(9999, Math.max(0, Math.round(rawPct * 10) / 10));
  let outcome: SalesTargetOutcome = 'nao_atingida';
  if (achievementPercent >= 110) {
    outcome = 'superada';
  } else if (achievementPercent >= 100) {
    outcome = 'atingida';
  } else if (achievementPercent >= 70) {
    outcome = 'parcial';
  }
  return { achievementPercent, outcome };
}

export async function createSalesTargetByManager(params: {
  managerProfile: WorkerPortalProfile;
  member: WorkerTeamMemberRef;
  existingTargets: SalesTargetRecord[];
  title: string;
  periodLabel: string;
  periodType: SalesTargetPeriodType;
  startDate: string;
  endDate: string;
  targetAmount: number;
  currency?: string;
  notes?: string;
}): Promise<SalesTargetRecord> {
  const { managerProfile, member } = params;
  if (!member.hasSalesTarget) {
    throw new Error('Este trabalhador não tem metas de venda activadas na ficha.');
  }
  if (!member.portalKey || !member.portalActive) {
    throw new Error('Este trabalhador precisa de ter acesso activo ao Portal do Trabalhador.');
  }
  const cleanTarget = Number(params.targetAmount);
  if (!Number.isFinite(cleanTarget) || cleanTarget <= 0 || cleanTarget > 999999999999) {
    throw new Error('Indique um valor objectivo de vendas válido superior a zero.');
  }

  const targetId = makeDocId('meta');
  const code = generateNextSalesTargetCode(params.existingTargets);
  const nowIso = new Date().toISOString();
  const payload = {
    code: code.slice(0, 40),
    ownerId: managerProfile.ownerId,
    employeeId: member.employeeId,
    portalKey: member.portalKey,
    employeeName: (member.fullName || '').trim().slice(0, 160),
    employeeMec: (member.mecNumber || '').trim().slice(0, 40),
    employeeDepartment: (member.department || '').trim().slice(0, 120),
    title: params.title.trim().slice(0, 180),
    periodLabel: params.periodLabel.trim().slice(0, 80),
    periodType: params.periodType,
    startDate: params.startDate.trim().slice(0, 10),
    endDate: params.endDate.trim().slice(0, 10),
    targetAmount: Math.round(cleanTarget * 100) / 100,
    achievedAmount: 0,
    achievementPercent: 0,
    currency: (params.currency || member.salesTargetCurrency || 'AOA').trim().slice(0, 12) || 'AOA',
    status: 'em_curso' as SalesTargetStatus,
    outcome: 'pendente' as SalesTargetOutcome,
    assignedByName: managerProfile.fullName.trim().slice(0, 120),
    assignedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    assignedByRole: 'team_manager' as const,
    assignedAtIso: nowIso,
    evaluationNote: '',
    evaluatedByName: '',
    evaluatedByEmail: '',
    evaluatedAtIso: '',
    notes: (params.notes || '').trim().slice(0, 2000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, member.employeeId, member.portalKey, targetId);
  batch.set(doc(db, 'workerPortals', member.portalKey, 'salesTargets', targetId), payload);
  batch.set(doc(db, 'hrPortalEvents', managerProfile.ownerId, 'salesTargets', targetId), payload);
  await batch.commit();

  return {
    id: targetId,
    ...payload,
  };
}

export async function evaluateSalesTargetByManager(params: {
  managerProfile: WorkerPortalProfile;
  target: SalesTargetRecord;
  achievedAmount: number;
  evaluationNote: string;
}): Promise<{ achievementPercent: number; outcome: SalesTargetOutcome }> {
  const { managerProfile, target } = params;
  const cleanAchieved = Math.max(0, Math.min(999999999999, Number(params.achievedAmount) || 0));
  const { achievementPercent, outcome } = computeSalesTargetOutcome(target.targetAmount, cleanAchieved);
  const updates = {
    title: target.title.slice(0, 180),
    periodLabel: target.periodLabel.slice(0, 80),
    periodType: target.periodType,
    startDate: target.startDate,
    endDate: target.endDate,
    targetAmount: target.targetAmount,
    achievedAmount: Math.round(cleanAchieved * 100) / 100,
    achievementPercent,
    currency: target.currency || 'AOA',
    status: 'avaliada' as SalesTargetStatus,
    outcome,
    evaluationNote: params.evaluationNote.trim().slice(0, 1500),
    evaluatedByName: managerProfile.fullName.trim().slice(0, 120),
    evaluatedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    evaluatedAtIso: new Date().toISOString(),
    workerEvalResponseStatus: 'pendente' as EvaluationResponseStatus,
    workerEvalResponseNote: '',
    workerEvalRespondedAtIso: '',
    disobedienceRecordedAtIso: '',
    disobedienceRecordedByName: '',
    disobedienceRecordedByEmail: '',
    disobedienceNote: '',
    notes: (target.notes || '').slice(0, 2000),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, target.employeeId, target.portalKey, target.id);
  batch.update(doc(db, 'workerPortals', target.portalKey, 'salesTargets', target.id), updates);
  batch.update(doc(db, 'hrPortalEvents', target.ownerId, 'salesTargets', target.id), updates);
  await batch.commit();

  return { achievementPercent, outcome };
}

export async function recordSalesTargetDisobedienceByManager(params: {
  managerProfile: WorkerPortalProfile;
  target: SalesTargetRecord;
  note?: string;
}): Promise<void> {
  const { managerProfile, target } = params;
  if (target.status !== 'avaliada') {
    throw new Error('Só é possível registar desobediência em metas já avaliadas.');
  }
  const updates = {
    workerEvalResponseStatus: 'desobediencia_registada' as EvaluationResponseStatus,
    disobedienceRecordedAtIso: new Date().toISOString(),
    disobedienceRecordedByName: managerProfile.fullName.trim().slice(0, 120),
    disobedienceRecordedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    disobedienceNote:
      (params.note || '').trim().slice(0, 1500) ||
      'Falta de resposta obrigatória à avaliação de meta (desobediência nos termos da LGT vigente).',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, target.employeeId, target.portalKey, target.id);
  batch.update(doc(db, 'workerPortals', target.portalKey, 'salesTargets', target.id), updates);
  batch.update(doc(db, 'hrPortalEvents', target.ownerId, 'salesTargets', target.id), updates);
  await batch.commit();
}

export async function deleteSalesTargetByManager(params: {
  managerProfile: WorkerPortalProfile;
  target: SalesTargetRecord;
  deletionReason: string;
}): Promise<void> {
  const { managerProfile, target } = params;
  const cleanReason = params.deletionReason.trim().slice(0, 1500);
  if (cleanReason.length < 5) {
    throw new Error('Indique uma justificação com pelo menos 5 caracteres para apagar a meta de venda.');
  }
  const nowIso = new Date().toISOString();
  const updates = {
    deletedAtIso: nowIso,
    deletedByName: (managerProfile.fullName || 'Superior Hierárquico').trim().slice(0, 120),
    deletedByEmail: (managerProfile.email || '').trim().toLowerCase().slice(0, 120),
    deletedByRole: 'team_manager' as const,
    deletionReason: cleanReason,
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  writeTeamManagerActionLock(batch, managerProfile, target.employeeId, target.portalKey, target.id);
  batch.update(doc(db, 'workerPortals', target.portalKey, 'salesTargets', target.id), updates);
  batch.update(doc(db, 'hrPortalEvents', target.ownerId, 'salesTargets', target.id), updates);
  await batch.commit();
}

export async function createSalesTargetByHr(params: {
  ownerId: string;
  existingTargets: SalesTargetRecord[];
  employee: Employee;
  portalKey: string;
  title: string;
  periodLabel: string;
  periodType: SalesTargetPeriodType;
  startDate: string;
  endDate: string;
  targetAmount: number;
  currency?: string;
  assignedByName: string;
  assignedByEmail: string;
  notes?: string;
}): Promise<SalesTargetRecord> {
  const { ownerId, employee, portalKey } = params;
  if (!employee.hasSalesTarget) {
    throw new Error('Active primeiro a opção de Metas de Venda na ficha do trabalhador.');
  }
  if (!portalKey || portalKey.length < 32) {
    throw new Error('Este trabalhador precisa de ter acesso activo ao Portal do Trabalhador.');
  }
  const cleanTarget = Number(params.targetAmount);
  if (!Number.isFinite(cleanTarget) || cleanTarget <= 0 || cleanTarget > 999999999999) {
    throw new Error('Indique um valor objectivo de vendas válido superior a zero.');
  }

  const targetId = makeDocId('meta');
  const code = generateNextSalesTargetCode(params.existingTargets);
  const nowIso = new Date().toISOString();
  const payload = {
    code: code.slice(0, 40),
    ownerId,
    employeeId: employee.id,
    portalKey,
    employeeName: (employee.fullName || '').trim().slice(0, 160),
    employeeMec: (employee.mecNumber || '').trim().slice(0, 40),
    employeeDepartment: (employee.department || '').trim().slice(0, 120),
    title: params.title.trim().slice(0, 180),
    periodLabel: params.periodLabel.trim().slice(0, 80),
    periodType: params.periodType,
    startDate: params.startDate.trim().slice(0, 10),
    endDate: params.endDate.trim().slice(0, 10),
    targetAmount: Math.round(cleanTarget * 100) / 100,
    achievedAmount: 0,
    achievementPercent: 0,
    currency: (params.currency || employee.salesTargetCurrency || 'AOA').trim().slice(0, 12) || 'AOA',
    status: 'em_curso' as SalesTargetStatus,
    outcome: 'pendente' as SalesTargetOutcome,
    assignedByName: params.assignedByName.trim().slice(0, 120) || 'Recursos Humanos',
    assignedByEmail: (params.assignedByEmail || '').trim().toLowerCase().slice(0, 120),
    assignedByRole: 'hr' as const,
    assignedAtIso: nowIso,
    evaluationNote: '',
    evaluatedByName: '',
    evaluatedByEmail: '',
    evaluatedAtIso: '',
    notes: (params.notes || '').trim().slice(0, 2000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerPortals', portalKey, 'salesTargets', targetId), payload);
  batch.set(doc(db, 'hrPortalEvents', ownerId, 'salesTargets', targetId), payload);
  await batch.commit();

  return {
    id: targetId,
    ...payload,
  };
}

export async function evaluateSalesTargetByHr(params: {
  target: SalesTargetRecord;
  achievedAmount: number;
  evaluationNote: string;
  evaluatedByName: string;
  evaluatedByEmail: string;
}): Promise<{ achievementPercent: number; outcome: SalesTargetOutcome }> {
  const { target } = params;
  const cleanAchieved = Math.max(0, Math.min(999999999999, Number(params.achievedAmount) || 0));
  const { achievementPercent, outcome } = computeSalesTargetOutcome(target.targetAmount, cleanAchieved);
  const updates = {
    title: target.title.slice(0, 180),
    periodLabel: target.periodLabel.slice(0, 80),
    periodType: target.periodType,
    startDate: target.startDate,
    endDate: target.endDate,
    targetAmount: target.targetAmount,
    achievedAmount: Math.round(cleanAchieved * 100) / 100,
    achievementPercent,
    currency: target.currency || 'AOA',
    status: 'avaliada' as SalesTargetStatus,
    outcome,
    evaluationNote: params.evaluationNote.trim().slice(0, 1500),
    evaluatedByName: params.evaluatedByName.trim().slice(0, 120) || 'Recursos Humanos',
    evaluatedByEmail: (params.evaluatedByEmail || '').trim().toLowerCase().slice(0, 120),
    evaluatedAtIso: new Date().toISOString(),
    workerEvalResponseStatus: 'pendente' as EvaluationResponseStatus,
    workerEvalResponseNote: '',
    workerEvalRespondedAtIso: '',
    disobedienceRecordedAtIso: '',
    disobedienceRecordedByName: '',
    disobedienceRecordedByEmail: '',
    disobedienceNote: '',
    notes: (target.notes || '').slice(0, 2000),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', target.portalKey, 'salesTargets', target.id), updates);
  batch.update(doc(db, 'hrPortalEvents', target.ownerId, 'salesTargets', target.id), updates);
  await batch.commit();

  return { achievementPercent, outcome };
}

export async function respondToSalesTargetEvaluation(params: {
  target: SalesTargetRecord;
  decision: 'aceite' | 'reavaliacao_pedida';
  note?: string;
}): Promise<void> {
  const { target, decision } = params;
  if (target.status !== 'avaliada') {
    throw new Error('Só é possível responder após a meta de venda ser avaliada.');
  }
  const cleanNote = (params.note || '').trim().slice(0, 1500);
  if (decision === 'reavaliacao_pedida' && cleanNote.length < 5) {
    throw new Error('Indique o motivo fundamentado do pedido de reavaliação (mín. 5 caracteres).');
  }
  const updates = {
    workerEvalResponseStatus: decision as EvaluationResponseStatus,
    workerEvalResponseNote: cleanNote,
    workerEvalRespondedAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', target.portalKey, 'salesTargets', target.id), updates);
  batch.update(doc(db, 'hrPortalEvents', target.ownerId, 'salesTargets', target.id), updates);
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: target.ownerId,
    portalKey: target.portalKey,
    title:
      decision === 'aceite'
        ? `Meta Avaliada Aceite · ${target.employeeName}`
        : `Reavaliação de Meta · ${target.employeeName}`,
    body: `${target.code} — ${target.title}`,
    tag: `sales-eval-resp-${target.id}-${decision}`,
    section: 'atribuicoes',
    targetRoles: ['admin', 'superior', 'team_manager'],
  });
}

export async function recordSalesTargetDisobedienceByHr(params: {
  target: SalesTargetRecord;
  actorName: string;
  actorEmail: string;
  note?: string;
}): Promise<void> {
  const { target } = params;
  if (target.status !== 'avaliada') {
    throw new Error('Só é possível registar desobediência em metas já avaliadas.');
  }
  const updates = {
    workerEvalResponseStatus: 'desobediencia_registada' as EvaluationResponseStatus,
    disobedienceRecordedAtIso: new Date().toISOString(),
    disobedienceRecordedByName: params.actorName.trim().slice(0, 120) || 'Recursos Humanos',
    disobedienceRecordedByEmail: (params.actorEmail || '').trim().toLowerCase().slice(0, 120),
    disobedienceNote:
      (params.note || '').trim().slice(0, 1500) ||
      'Falta de resposta obrigatória à avaliação de meta (desobediência nos termos da LGT vigente).',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', target.portalKey, 'salesTargets', target.id), updates);
  batch.update(doc(db, 'hrPortalEvents', target.ownerId, 'salesTargets', target.id), updates);
  await batch.commit();
}

export async function deleteSalesTargetByHr(params: {
  target: SalesTargetRecord;
  deletionReason: string;
  deletedByName: string;
  deletedByEmail: string;
}): Promise<void> {
  const { target } = params;
  const cleanReason = params.deletionReason.trim().slice(0, 1500);
  if (cleanReason.length < 5) {
    throw new Error('Indique uma justificação com pelo menos 5 caracteres para apagar a meta de venda.');
  }
  const nowIso = new Date().toISOString();
  const updates = {
    deletedAtIso: nowIso,
    deletedByName: params.deletedByName.trim().slice(0, 120) || 'Recursos Humanos',
    deletedByEmail: (params.deletedByEmail || '').trim().toLowerCase().slice(0, 120),
    deletedByRole: 'hr' as const,
    deletionReason: cleanReason,
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', target.portalKey, 'salesTargets', target.id), updates);
  batch.update(doc(db, 'hrPortalEvents', target.ownerId, 'salesTargets', target.id), updates);
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Anexos Individuais da Ficha do Trabalhador & Encaminhamento de Doc. Pessoais
// ---------------------------------------------------------------------------

export function mapPersonalDocCategoryToEmployeeAttachment(
  category: WorkerPersonalDocCategory
): EmployeeAttachmentCategory {
  switch (category) {
    case 'bi':
      return 'identificacao';
    case 'nif':
    case 'inss':
    case 'iban':
      return 'fiscal_inss';
    case 'atestado_medico':
      return 'atestado_medico';
    case 'justificativo':
      return 'justificativo';
    case 'habilitacoes':
      return 'certificado';
    default:
      return 'outro';
  }
}

export async function uploadEmployeeAttachment(params: {
  ownerId: string;
  employeeId: string;
  title: string;
  category: EmployeeAttachmentCategory;
  notes?: string;
  fileName: string;
  fileMime: string;
  fileDataUrl: string;
  fileSizeBytes: number;
  uploadedByName: string;
  uploadedByEmail: string;
}): Promise<string> {
  const attId = makeDocId('anx');
  const nowIso = new Date().toISOString();
  const payload: Omit<EmployeeAttachmentRecord, 'id'> = {
    ownerId: params.ownerId,
    employeeId: params.employeeId,
    title: params.title.trim().slice(0, 160) || params.fileName.slice(0, 160) || 'Anexo Documental',
    category: params.category,
    notes: (params.notes || '').trim().slice(0, 1000),
    fileName: params.fileName.trim().slice(0, 160) || 'anexo',
    fileMime: params.fileMime,
    fileDataUrl: params.fileDataUrl,
    fileSizeBytes: Math.max(0, Math.min(500000, Math.round(params.fileSizeBytes))),
    sourceType: 'manual',
    sourcePersonalDocId: '',
    uploadedByName: params.uploadedByName.trim().slice(0, 120) || 'Recursos Humanos',
    uploadedByEmail: params.uploadedByEmail.trim().toLowerCase().slice(0, 120),
    uploadedAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'employees', params.employeeId, 'attachments', attId), payload);
  return attId;
}

export async function deleteEmployeeAttachment(params: {
  employeeId: string;
  attachmentId: string;
}): Promise<void> {
  await deleteDoc(doc(db, 'employees', params.employeeId, 'attachments', params.attachmentId));
}

export async function forwardPersonalDocToEmployeeFile(params: {
  record: WorkerPersonalDocRecord;
  forwardedByName: string;
  forwardedByEmail: string;
  category?: EmployeeAttachmentCategory;
  title?: string;
  notes?: string;
}): Promise<string> {
  const { record } = params;
  const attId = record.forwardedAttachmentId || makeDocId('anx');
  const nowIso = new Date().toISOString();
  const actorName = params.forwardedByName.trim().slice(0, 120) || 'Recursos Humanos';
  const actorEmail = params.forwardedByEmail.trim().toLowerCase().slice(0, 120);
  const resolvedCategory =
    params.category || mapPersonalDocCategoryToEmployeeAttachment(record.category);
  const resolvedTitle =
    (params.title || record.title || record.fileName || 'Documento Pessoal')
      .trim()
      .slice(0, 160);
  const resolvedNotes = (
    params.notes ??
    (record.notes || `Encaminhado dos Documentos Pessoais do Portal (${record.fileName}).`)
  )
    .trim()
    .slice(0, 1000);

  const attPayload: Omit<EmployeeAttachmentRecord, 'id'> = {
    ownerId: record.ownerId,
    employeeId: record.employeeId,
    title: resolvedTitle,
    category: resolvedCategory,
    notes: resolvedNotes,
    fileName: record.fileName.trim().slice(0, 160) || 'documento',
    fileMime: record.fileMime,
    fileDataUrl: record.fileDataUrl,
    fileSizeBytes: Math.max(0, Math.min(500000, Math.round(record.fileSizeBytes || 0))),
    sourceType: 'worker_personal_doc',
    sourcePersonalDocId: record.id,
    uploadedByName: actorName,
    uploadedByEmail: actorEmail,
    uploadedAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const docPatch = {
    forwardedToEmployeeFile: true,
    forwardedAttachmentId: attId,
    forwardedAtIso: nowIso,
    forwardedByName: actorName,
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'employees', record.employeeId, 'attachments', attId), attPayload);
  batch.update(doc(db, 'workerPortals', record.portalKey, 'personalDocs', record.id), docPatch);
  batch.update(doc(db, 'hrPortalEvents', record.ownerId, 'personalDocs', record.id), docPatch);
  await batch.commit();

  return attId;
}

/**
 * Automatically creates or updates the company founding anniversary ephemeris whenever
 * foundingDate is saved or updated in Company Settings (or deactivates it if cleared).
 */
export async function syncCompanyFoundingEphemeris(params: {
  ownerId: string;
  companyName: string;
  foundingDate: string;
  actorName: string;
  actorEmail: string;
}): Promise<void> {
  const cleanOwnerId = (params.ownerId || '').trim();
  if (!cleanOwnerId) return;
  const cleanDate = (params.foundingDate || '').trim();
  const ref = doc(db, 'hrPortalEvents', cleanOwnerId, 'ephemerides', 'ovr_empresa_aniversario');
  const existingSnap = await getDoc(ref).catch(() => null);

  const m = cleanDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    if (existingSnap?.exists()) {
      await updateDoc(ref, {
        active: false,
        updatedAt: serverTimestamp(),
      });
    }
    return;
  }

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return;

  const cleanCompany = (params.companyName || '').trim() || 'Empresa';
  const datePt = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
  const existingData = existingSnap?.exists() ? existingSnap.data() : null;

  await saveEphemerisDefinition({
    ownerId: cleanOwnerId,
    existingId: 'ovr_empresa_aniversario',
    builtinKey: 'empresa_aniversario',
    title: `Aniversário da Constituição da ${cleanCompany}`.slice(0, 180),
    description:
      `Marco institucional da constituição da ${cleanCompany} em ${datePt}. Actualizado automaticamente a partir das Definições da Empresa.`,
    category: 'corporativa',
    recurrence: 'annual',
    month,
    day,
    oneTimeYear: 0,
    active: true,
    suggestMural: existingData ? Boolean(existingData.suggestMural ?? true) : true,
    muralLeadDays:
      typeof existingData?.muralLeadDays === 'number' ? existingData.muralLeadDays : 3,
    muralCategory:
      (existingData?.muralCategory as WorkerMuralCategory) || 'reconhecimento',
    muralTitleTemplate:
      typeof existingData?.muralTitleTemplate === 'string' && existingData.muralTitleTemplate.trim()
        ? existingData.muralTitleTemplate
        : 'Parabéns pelos {anos} Ano(s) da {empresa}!',
    muralBodyTemplate:
      typeof existingData?.muralBodyTemplate === 'string' && existingData.muralBodyTemplate.trim()
        ? existingData.muralBodyTemplate
        : 'Hoje assinalamos com orgulho **{anos} ano(s)** da constituição da **{empresa}** (**{data}**).\n\nO nosso profundo reconhecimento a todos os colaboradores que constróem diariamente o sucesso, a qualidade e a história da nossa casa.',
    suggestActivity: existingData ? Boolean(existingData.suggestActivity ?? true) : true,
    activityLeadDays:
      typeof existingData?.activityLeadDays === 'number' ? existingData.activityLeadDays : 14,
    activityKind:
      (existingData?.activityKind as WorkerActivityKind) || 'extra_laboral',
    activityCategory:
      (existingData?.activityCategory as WorkerActivityCategory) || 'convivio',
    activityTitleTemplate:
      typeof existingData?.activityTitleTemplate === 'string' &&
      existingData.activityTitleTemplate.trim()
        ? existingData.activityTitleTemplate
        : 'Celebração do {anos}.º Aniversário da {empresa}',
    activityDescTemplate:
      typeof existingData?.activityDescTemplate === 'string' &&
      existingData.activityDescTemplate.trim()
        ? existingData.activityDescTemplate
        : 'Evento comemorativo do aniversário da constituição da {empresa} ({anos} anos de existência), com agradecimento à equipa e confraternização.',
    activityDefaultTime:
      typeof existingData?.activityDefaultTime === 'string' &&
      existingData.activityDefaultTime.trim()
        ? existingData.activityDefaultTime
        : '16:00',
    activityDefaultLocation:
      typeof existingData?.activityDefaultLocation === 'string' &&
      existingData.activityDefaultLocation.trim()
        ? existingData.activityDefaultLocation
        : 'Sede da Empresa',
    createdByName: params.actorName || 'Recursos Humanos',
    createdByEmail: params.actorEmail || '',
    hasExistingDoc: Boolean(existingSnap?.exists()),
  });
}










