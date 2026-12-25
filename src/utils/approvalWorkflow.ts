import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import {
  clampStr,
  type Employee,
  type SensitiveApprovalEntityType,
  type SensitiveApprovalRecord,
  type AdminHierarchyLevel,
} from '../types';

export const SENSITIVE_EMPLOYEE_FIELDS = [
  'mecNumber',
  'role',
  'contractType',
  'isAdminWorker',
  'isTeamManager',
  'baseSalary',
  'status',
] as const;

export type SensitiveEmployeeField = (typeof SENSITIVE_EMPLOYEE_FIELDS)[number];

const FIELD_LABELS: Record<SensitiveEmployeeField, string> = {
  mecNumber: 'N.º MEC',
  role: 'Função / Cargo',
  contractType: 'Tipo de Contrato',
  isAdminWorker: 'Trabalhador é Administrador',
  isTeamManager: 'Responsável de Equipa',
  baseSalary: 'Salário Base (AOA)',
  status: 'Estado Contratual',
};

function formatFieldVal(field: SensitiveEmployeeField, value: unknown): string {
  if (field === 'isAdminWorker' || field === 'isTeamManager') {
    return value ? 'Sim' : 'Não';
  }
  if (field === 'baseSalary') {
    const num = Number(value) || 0;
    return `${num.toLocaleString('pt-AO')} AOA`;
  }
  return String(value ?? '—') || '—';
}

export interface SensitiveEmployeeDiffResult {
  hasSensitiveChanges: boolean;
  sensitivePatch: Partial<Record<SensitiveEmployeeField, unknown>>;
  nonSensitivePayload: Record<string, unknown>;
  summaryLines: string[];
}

export function extractSensitiveEmployeeDiff(
  prevEmp: Employee,
  nextPayload: Record<string, unknown>
): SensitiveEmployeeDiffResult {
  const sensitivePatch: Partial<Record<SensitiveEmployeeField, unknown>> = {};
  const nonSensitivePayload: Record<string, unknown> = {};
  const summaryLines: string[] = [];

  for (const [key, val] of Object.entries(nextPayload)) {
    if ((SENSITIVE_EMPLOYEE_FIELDS as readonly string[]).includes(key)) {
      const f = key as SensitiveEmployeeField;
      const prevVal = prevEmp[f as keyof Employee];
      const normPrev = f === 'isAdminWorker' || f === 'isTeamManager' ? Boolean(prevVal) : prevVal;
      const normNext = f === 'isAdminWorker' || f === 'isTeamManager' ? Boolean(val) : val;
      if (normPrev !== normNext) {
        sensitivePatch[f] = normNext;
        summaryLines.push(
          `${FIELD_LABELS[f]}: "${formatFieldVal(f, normPrev)}" → "${formatFieldVal(f, normNext)}"`
        );
      }
    } else {
      nonSensitivePayload[key] = val;
    }
  }

  return {
    hasSensitiveChanges: summaryLines.length > 0,
    sensitivePatch,
    nonSensitivePayload,
    summaryLines,
  };
}

export async function submitSensitiveApprovalRequest(params: {
  ownerId: string;
  entityType: SensitiveApprovalEntityType;
  entityId: string;
  entityCode: string;
  entityTitle: string;
  targetName: string;
  targetMec: string;
  actionKind: string;
  summary: string;
  details: string;
  proposedPatch?: Record<string, unknown>;
  requestedByName: string;
  requestedByEmail: string;
  requestedByLevel: AdminHierarchyLevel;
}): Promise<string> {
  const approvalId = `apr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const patchJson = params.proposedPatch ? JSON.stringify(params.proposedPatch) : '{}';

  await setDoc(doc(db, 'sensitiveApprovals', approvalId), {
    ownerId: clampStr(params.ownerId, 128),
    entityType: params.entityType,
    entityId: clampStr(params.entityId, 128),
    entityCode: clampStr(params.entityCode, 60),
    entityTitle: clampStr(params.entityTitle, 200),
    targetName: clampStr(params.targetName, 160),
    targetMec: clampStr(params.targetMec, 40),
    actionKind: clampStr(params.actionKind, 120),
    status: 'pendente',
    summary: clampStr(params.summary, 600),
    details: clampStr(params.details, 4000),
    proposedPatchJson: clampStr(patchJson, 40000),
    requestedByName: clampStr(params.requestedByName || 'Administrador', 120),
    requestedByEmail: clampStr(params.requestedByEmail.trim().toLowerCase(), 120),
    requestedByLevel: params.requestedByLevel,
    requestedAtIso: nowIso,
    reviewedByName: '',
    reviewedByEmail: '',
    reviewedAtIso: '',
    reviewNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return approvalId;
}

function getCollectionNameForApprovalEntity(
  entityType: SensitiveApprovalEntityType
): string | null {
  switch (entityType) {
    case 'employee_edit':
      return 'employees';
    case 'hr_document':
      return 'hrDocuments';
    case 'warning':
      return 'warnings';
    case 'disciplinary_process':
      return 'disciplinaryProcesses';
    case 'final_settlement':
      return 'finalSettlements';
    default:
      return null;
  }
}

export async function approveSensitiveApprovalRequest(params: {
  approval: SensitiveApprovalRecord;
  reviewerName: string;
  reviewerEmail: string;
  note?: string;
}): Promise<void> {
  const { approval, reviewerName, reviewerEmail, note = '' } = params;
  const nowIso = new Date().toISOString();
  const normEmail = reviewerEmail.trim().toLowerCase();
  const safeName = clampStr(reviewerName || 'Administrador Superior', 120);
  const safeNote = clampStr(note, 1000);

  const batch = writeBatch(db);
  batch.update(doc(db, 'sensitiveApprovals', approval.id), {
    status: 'aprovado',
    reviewedByName: safeName,
    reviewedByEmail: normEmail,
    reviewedAtIso: nowIso,
    reviewNote: clampStr(note, 1200),
    updatedAt: serverTimestamp(),
  });

  const targetCollection = getCollectionNameForApprovalEntity(approval.entityType);
  if (targetCollection && approval.entityId) {
    if (approval.entityType === 'employee_edit') {
      let parsedPatch: Record<string, unknown> = {};
      try {
        parsedPatch = JSON.parse(approval.proposedPatchJson || '{}') as Record<string, unknown>;
      } catch {
        parsedPatch = {};
      }
      const allowedPatch: Record<string, unknown> = {};
      for (const field of SENSITIVE_EMPLOYEE_FIELDS) {
        if (field in parsedPatch) {
          allowedPatch[field] = parsedPatch[field];
        }
      }
      if (Object.keys(allowedPatch).length > 0) {
        batch.update(doc(db, 'employees', approval.entityId), {
          ...allowedPatch,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.update(doc(db, targetCollection, approval.entityId), {
        approvalStatus: 'aprovado',
        approvedByName: safeName,
        approvedByEmail: normEmail,
        approvedAtIso: nowIso,
        approvalNote: safeNote,
        updatedAt: serverTimestamp(),
      });
    }
  }

  await batch.commit();
}

export async function rejectSensitiveApprovalRequest(params: {
  approval: SensitiveApprovalRecord;
  reviewerName: string;
  reviewerEmail: string;
  note: string;
}): Promise<void> {
  const { approval, reviewerName, reviewerEmail, note } = params;
  const nowIso = new Date().toISOString();
  const normEmail = reviewerEmail.trim().toLowerCase();
  const safeName = clampStr(reviewerName || 'Administrador Superior', 120);
  const safeNote = clampStr(note || 'Rejeitado pelo Administrador Superior Hierárquico.', 1000);

  const batch = writeBatch(db);
  batch.update(doc(db, 'sensitiveApprovals', approval.id), {
    status: 'rejeitado',
    reviewedByName: safeName,
    reviewedByEmail: normEmail,
    reviewedAtIso: nowIso,
    reviewNote: clampStr(safeNote, 1200),
    updatedAt: serverTimestamp(),
  });

  const targetCollection = getCollectionNameForApprovalEntity(approval.entityType);
  if (targetCollection && approval.entityId && approval.entityType !== 'employee_edit') {
    batch.update(doc(db, targetCollection, approval.entityId), {
      approvalStatus: 'rejeitado',
      approvedByName: safeName,
      approvedByEmail: normEmail,
      approvedAtIso: nowIso,
      approvalNote: safeNote,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export function isRecordAwaitingApproval(record?: { approvalStatus?: string } | null): boolean {
  return record?.approvalStatus === 'pendente_aprovacao' || record?.approvalStatus === 'rejeitado';
}
