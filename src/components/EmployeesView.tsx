import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { NumericInput } from './NumericInput';
import { FloatingActionButton } from './FloatingActionButton';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Mail,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Target,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  auth,
  db,
  ensureWorkspaceGmailToken,
  OperationType,
  reportFirestoreError,
} from '../firebase';
import {
  CONTRACT_TYPES,
  EMPLOYEE_ATTACHMENT_CATEGORY_LABELS,
  EMPLOYEE_STATUSES,
  MARITAL_STATUSES,
  clampNum,
  clampStr,
  type AppLanguage,
  type CompanySettings,
  type ContractType,
  type DisciplinaryProcess,
  type Employee,
  type EmployeeAttachmentCategory,
  type EmployeeAttachmentRecord,
  type EmployeeStatus,
  type MaritalStatus,
  type TeamMember,
  type WarningRecord,
  type WorkerPortalProfile,
} from '../types';
import {
  isCustomSmtpActive,
  sendCompanyEmail,
  useActiveClientEmailWorkspace,
} from '../utils/clientEmailConfig';
import { I18N, tEnum } from '../utils/i18n';
import { formatCurrencyAOA, formatDatePt, getPhaseLabel } from '../utils/lgtData';
import { isStandalonePwa } from '../utils/pwaIsolation';
import {
  buildWorkerPortalUrl,
  normalizeWorkerMec,
  prepareSafeUploadAttachment,
  triggerDataUrlDownload,
} from '../utils/workerCrypto';
import { computeEmployeeDisciplinaryStanding } from '../utils/workerGamification';
import {
  bulkProvisionWorkerCredentials,
  deleteEmployeeAttachment,
  provisionWorkerCredential,
  syncEmployeeToWorkerPortal,
  syncTeamHierarchyToPortals,
  toggleWorkerPortalActive,
  uploadEmployeeAttachment,
} from '../utils/workerPortalService';
import { ConfirmActionModal } from './ConfirmActionModal';
import {
  EmployeeBulkMergeUpdateModal,
  EmployeeDeleteAllModal,
} from './EmployeesBulkToolsModals';
import { Modal } from './Modal';
import { PdfDocumentPreview } from './PdfDocumentPreview';
import { RichTextTextarea } from './RichTextTextarea';
import { TablePagination } from './TablePagination';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import {
  buildWorkerCredentialEmailContent,
  WorkerCredentialModal,
} from './WorkerCredentialModal';
import type { WorkspaceHierarchyInfo } from '../utils/teamAccess';
import {
  extractSensitiveEmployeeDiff,
  submitSensitiveApprovalRequest,
} from '../utils/approvalWorkflow';

interface EmployeesViewProps {
  workspaceOwnerId: string;
  language: AppLanguage;
  isAdmin: boolean;
  company?: CompanySettings | null;
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  workerPortals?: WorkerPortalProfile[];
  teamMembers?: TeamMember[];
  currentUserEmail?: string;
  currentUserName?: string;
  hierarchy?: WorkspaceHierarchyInfo;
  platformDomain?: string;
  loading: boolean;
  maxEmployeesLimit?: number;
  planName?: string;
  canLoadMore?: boolean;
  onLoadMore?: () => void;
  onOpenUpgradePlan?: () => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
  onStartWarningForEmployee: (employeeId: string) => void;
  onStartProcessForEmployee: (employeeId: string) => void;
  onStartSettlementForEmployee?: (employeeId: string) => void;
  onStartDocumentForEmployee?: (employeeId: string) => void;
}

type EmployeeFormState = Omit<Employee, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

const EMPTY_FORM: EmployeeFormState = {
  mecNumber: '',
  fullName: '',
  birthDate: '',
  admissionDate: '',
  role: '',
  category: '',
  department: '',
  maritalStatus: 'Solteiro(a)',
  phone: '',
  email: '',
  biNumber: '',
  nif: '',
  inssNumber: '',
  contractType: 'Tempo Indeterminado',
  workLocation: 'Sede — Luanda',
  supervisor: '',
  supervisorId: '',
  isTeamManager: false,
  isAdminWorker: false,
  hasSalesTarget: false,
  salesTargetCurrency: 'AOA',
  baseSalary: 0,
  address: '',
  status: 'Ativo',
  notes: '',
  cessationReason: '',
};

const TEMPLATE_HEADERS = [
  'Nº Mecanográfico',
  'Nome Completo',
  'Data de Nascimento (AAAA-MM-DD)',
  'Data de Admissão (AAAA-MM-DD)',
  'Função',
  'Categoria',
  'Departamento',
  'Estado Civil',
  'Contacto',
  'Email',
  'Nº BI',
  'NIF',
  'Nº INSS',
  'Tipo de Contrato',
  'Local de Trabalho',
  'Superior Hierárquico',
  'Salário Base (AOA)',
  'Morada',
  'Estado',
  'Observações',
];

function normalizeMaritalStatus(raw: string): MaritalStatus {
  const s = raw.trim().toLowerCase();
  if (s.includes('casad')) return 'Casado(a)';
  if (s.includes('divorc')) return 'Divorciado(a)';
  if (s.includes('viuv') || s.includes('viúv')) return 'Viúvo(a)';
  if (s.includes('uni')) return 'União de Facto';
  return 'Solteiro(a)';
}

function normalizeContractType(raw: string): ContractType {
  const s = raw.trim().toLowerCase();
  if (s.includes('determinado') && !s.includes('indeterminado')) return 'Tempo Determinado';
  if (s.includes('estág') || s.includes('estag')) return 'Estágio';
  if (s.includes('comiss')) return 'Comissão de Serviço';
  return 'Tempo Indeterminado';
}

function normalizeEmployeeStatus(raw: string): EmployeeStatus {
  const s = raw.trim().toLowerCase();
  if (s.includes('suspen')) return 'Suspenso';
  if (s.includes('cessa') || s.includes('inativ')) return 'Cessado';
  return 'Ativo';
}

function normalizeHeaderText(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeImportedDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000 && raw < 100000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }
  const str = String(raw).trim();
  if (!str) return '';
  // Pure numeric string that looks like an Excel serial date
  if (/^\d{4,5}(\.\d+)?$/.test(str)) {
    const serial = Number(str);
    if (serial > 1000 && serial < 100000) {
      const parsed = XLSX.SSF.parse_date_code(serial);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
      }
    }
  }
  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const ptMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (ptMatch) {
    return `${ptMatch[3]}-${pad2(Number(ptMatch[2]))}-${pad2(Number(ptMatch[1]))}`;
  }
  return str.slice(0, 20);
}

function parseImportedSalary(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
  }
  let s = String(raw ?? '')
    .trim()
    .replace(/[^\d.,]/g, '');
  if (!s) return 0;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    // e.g. "340,000" (thousands) vs "340000,50" (decimal)
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      s = `${parts[0]}.${parts[1]}`;
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasDot) {
    // e.g. "340.000" (thousands) vs "340000.50" (decimal)
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      s = s.replace(/\./g, '');
    }
  }

  const num = Number(s);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
}

function parseDelimitedCsvRows(text: string): Record<string, unknown>[] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (ch === '"') {
      if (inQuotes && cleanText[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && cleanText[i + 1] === '\n') i++;
      if (current.trim().length > 0) lines.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) lines.push(current);
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const delimiter = semicolonCount >= commaCount ? ';' : ',';

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (ch === delimiter && !quoted) {
        cells.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    cells.push(cell.trim());
    return cells;
  };

  const headers = splitRow(headerLine);
  const rows: Record<string, unknown>[] = [];
  for (let r = 1; r < lines.length; r++) {
    const values = splitRow(lines[r]);
    if (values.every((v) => !v)) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = values[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

export const EmployeesView = React.memo(function EmployeesView({
  workspaceOwnerId,
  language,
  isAdmin,
  company = null,
  employees,
  warnings,
  processes,
  workerPortals = [],
  teamMembers = [],
  currentUserEmail = '',
  currentUserName = '',
  hierarchy,
  platformDomain,
  loading,
  maxEmployeesLimit = 0,
  planName,
  canLoadMore = false,
  onLoadMore,
  onOpenUpgradePlan,
  onNotifyToast,
  onStartWarningForEmployee,
  onStartProcessForEmployee,
  onStartSettlementForEmployee,
  onStartDocumentForEmployee,
}: EmployeesViewProps) {
  const dict = I18N[language];
  const canPermanentlyDelete = hierarchy ? hierarchy.canPermanentlyDelete : isAdmin;
  const requiresApproval = Boolean(hierarchy?.requiresSuperiorApproval);
  const emailWorkspace = useActiveClientEmailWorkspace();
  const smtpActive = isCustomSmtpActive(emailWorkspace);
  const smtpSenderLabel = emailWorkspace?.config.senderEmail || 'SMTP Próprio';
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<'Todos' | EmployeeStatus>('Todos');
  const [deptFilter, setDeptFilter] = useState<string>('Todos');
  const [contractFilter, setContractFilter] = useState<'Todos' | ContractType>('Todos');
  const [portalFilter, setPortalFilter] = useState<'Todos' | 'activo' | 'suspenso' | 'sem_acesso'>('Todos');
  const [teamRoleFilter, setTeamRoleFilter] = useState<
    'Todos' | 'admins' | 'gestores' | 'com_superior' | 'sem_superior'
  >('Todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<
    SortState<'mec' | 'name' | 'dept' | 'admission' | 'contact' | 'history' | 'portal' | 'status'>
  >({ key: 'name', dir: 'asc' });
  const [empPage, setEmpPage] = useState(1);
  const [empPageSize, setEmpPageSize] = useState(50);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(EMPTY_FORM);
  const [autoGenerateCredential, setAutoGenerateCredential] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [employeeAttachments, setEmployeeAttachments] = useState<EmployeeAttachmentRecord[]>([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [attFormOpen, setAttFormOpen] = useState(false);
  const [attTitle, setAttTitle] = useState('');
  const [attCategory, setAttCategory] = useState<EmployeeAttachmentCategory>('outro');
  const [attNotes, setAttNotes] = useState('');
  const [attPreparedFile, setAttPreparedFile] = useState<{
    fileName: string;
    mimeType: string;
    dataUrl: string;
    sizeBytes: number;
  } | null>(null);
  const [attUploading, setAttUploading] = useState(false);
  const [attError, setAttError] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState<EmployeeAttachmentRecord | null>(null);
  const [deleteAttachmentTarget, setDeleteAttachmentTarget] =
    useState<EmployeeAttachmentRecord | null>(null);
  const [deletingAttachment, setDeletingAttachment] = useState(false);
  const attFileInputRef = useRef<HTMLInputElement | null>(null);

  const [rosterTab, setRosterTab] = useState<'active' | 'cessados'>('active');
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [cessationReasonInput, setCessationReasonInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<Employee | null>(null);
  const [reactivatePortal, setReactivatePortal] = useState(true);
  const [reactivating, setReactivating] = useState(false);
  const [reactivateError, setReactivateError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [pageSuccess, setPageSuccess] = useState<string | null>(null);

  useEffect(() => {
    const empId = selectedEmployee?.id;
    if (!empId) {
      setEmployeeAttachments([]);
      setAttFormOpen(false);
      setAttPreparedFile(null);
      setAttTitle('');
      setAttNotes('');
      setAttError('');
      return;
    }
    setAttachmentsLoading(true);
    const unsub = onSnapshot(
      collection(db, 'employees', empId, 'attachments'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EmployeeAttachmentRecord, 'id'>),
          }))
          .sort((a, b) => (b.uploadedAtIso || '').localeCompare(a.uploadedAtIso || ''));
        setEmployeeAttachments(list);
        setAttachmentsLoading(false);
      },
      (err) => {
        setAttachmentsLoading(false);
        setAttError(reportFirestoreError(err, OperationType.GET, `employees/${empId}/attachments`));
      }
    );
    return () => unsub();
  }, [selectedEmployee?.id]);

  const handleSelectAttachmentFile = async (file: File | null | undefined) => {
    if (!file) return;
    setAttError('');
    try {
      const ext = file.name.toLowerCase();
      const mime = (file.type || '').toLowerCase();
      const valid =
        mime === 'application/pdf' ||
        mime === 'image/jpeg' ||
        mime === 'image/jpg' ||
        mime === 'image/png' ||
        ext.endsWith('.pdf') ||
        ext.endsWith('.jpg') ||
        ext.endsWith('.jpeg') ||
        ext.endsWith('.png');
      if (!valid) {
        throw new Error('Formato não suportado. Carregue apenas ficheiros JPG, PNG ou PDF.');
      }
      const prepared = await prepareSafeUploadAttachment(file);
      setAttPreparedFile(prepared);
      if (!attTitle.trim()) {
        setAttTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 120));
      }
    } catch (err) {
      setAttPreparedFile(null);
      setAttError(err instanceof Error ? err.message : 'Erro ao processar o anexo.');
    }
  };

  const handleSaveAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee || !attPreparedFile) {
      setAttError('Seleccione primeiro um ficheiro JPG, PNG ou PDF.');
      return;
    }
    setAttUploading(true);
    setAttError('');
    try {
      await uploadEmployeeAttachment({
        ownerId: workspaceOwnerId,
        employeeId: selectedEmployee.id,
        title: attTitle.trim() || attPreparedFile.fileName,
        category: attCategory,
        notes: attNotes,
        fileName: attPreparedFile.fileName,
        fileMime: attPreparedFile.mimeType,
        fileDataUrl: attPreparedFile.dataUrl,
        fileSizeBytes: attPreparedFile.sizeBytes,
        uploadedByName: currentUserName || 'Recursos Humanos',
        uploadedByEmail: currentUserEmail || '',
      });
      setAttPreparedFile(null);
      setAttTitle('');
      setAttNotes('');
      setAttFormOpen(false);
      onNotifyToast?.({
        title: 'Anexo carregado na ficha',
        body: `O ficheiro foi arquivado na ficha de ${selectedEmployee.fullName}.`,
        tone: 'success',
      });
    } catch (err) {
      setAttError(err instanceof Error ? err.message : 'Não foi possível guardar o anexo.');
    } finally {
      setAttUploading(false);
    }
  };

  const handleConfirmDeleteAttachment = async () => {
    if (!selectedEmployee || !deleteAttachmentTarget) return;
    setDeletingAttachment(true);
    try {
      await deleteEmployeeAttachment({
        employeeId: selectedEmployee.id,
        attachmentId: deleteAttachmentTarget.id,
      });
      setDeleteAttachmentTarget(null);
      onNotifyToast?.({
        title: 'Anexo eliminado',
        body: 'O ficheiro foi removido da ficha do trabalhador.',
        tone: 'info',
      });
    } catch (err) {
      setAttError(err instanceof Error ? err.message : 'Não foi possível eliminar o anexo.');
    } finally {
      setDeletingAttachment(false);
    }
  };

  // Worker Portal Credential state
  const [credentialTarget, setCredentialTarget] = useState<{
    employee: Employee;
    plainPassword?: string;
  } | null>(null);
  const [localPortalsMap, setLocalPortalsMap] = useState<Record<string, WorkerPortalProfile>>({});
  const [bulkCredOpen, setBulkCredOpen] = useState(false);
  const [bulkCredRunning, setBulkCredRunning] = useState(false);
  const [bulkCredProgress, setBulkCredProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkCredError, setBulkCredError] = useState<string | null>(null);
  const [bulkCredResults, setBulkCredResults] = useState<
    Array<{ employee: Employee; mecNumber: string; plainPassword: string; portalKey: string }>
  >([]);
  const [bulkGmailConfirmOpen, setBulkGmailConfirmOpen] = useState(false);
  const [bulkGmailSending, setBulkGmailSending] = useState(false);
  const [bulkGmailProgress, setBulkGmailProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [bulkGmailSummary, setBulkGmailSummary] = useState<{ sent: number; failed: number } | null>(
    null
  );
  const [copiedWorkerUrl, setCopiedWorkerUrl] = useState(false);

  const officialWorkerUrl = buildWorkerPortalUrl(platformDomain);

  const portalByEmployeeId = useMemo(() => {
    const map = new Map<string, WorkerPortalProfile>();
    for (const p of workerPortals) {
      map.set(p.employeeId, p);
    }
    for (const p of Object.values(localPortalsMap)) {
      map.set(p.employeeId, p);
    }
    return map;
  }, [workerPortals, localPortalsMap]);

  const employeesWithoutPortalCount = useMemo(
    () =>
      employees.filter(
        (emp) =>
          emp.status !== 'Cessado' &&
          normalizeWorkerMec(emp.mecNumber).length > 0 &&
          !portalByEmployeeId.has(emp.id)
      ).length,
    [employees, portalByEmployeeId]
  );

  // Bulk Upload, Merge-Update & Delete All state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkUpdateOpen, setBulkUpdateOpen] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState<EmployeeFormState[]>([]);
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkDragging, setBulkDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const nonCessatedEmployees = useMemo(
    () => employees.filter((e) => e.status !== 'Cessado'),
    [employees]
  );

  const cessatedEmployees = useMemo(
    () => employees.filter((e) => e.status === 'Cessado'),
    [employees]
  );

  const rosterEmployees = rosterTab === 'cessados' ? cessatedEmployees : nonCessatedEmployees;

  const departments = useMemo(() => {
    const set = new Set<string>();
    rosterEmployees.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return Array.from(set).sort();
  }, [rosterEmployees]);

  const warningCountByEmployee = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of warnings) {
      map.set(w.employeeId, (map.get(w.employeeId) || 0) + 1);
    }
    return map;
  }, [warnings]);

  const processCountByEmployee = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of processes) {
      map.set(p.employeeId, (map.get(p.employeeId) || 0) + 1);
    }
    return map;
  }, [processes]);

  const teamManagers = useMemo(
    () =>
      employees
        .filter((e) => Boolean(e.isTeamManager) && e.status !== 'Cessado')
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt')),
    [employees]
  );

  const adminWorkers = useMemo(
    () =>
      employees
        .filter((e) => Boolean(e.isAdminWorker) && e.status !== 'Cessado')
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt')),
    [employees]
  );

  const directReportsByManagerId = useMemo(() => {
    const map = new Map<string, Employee[]>();
    for (const e of employees) {
      if (e.supervisorId && e.status !== 'Cessado') {
        const list = map.get(e.supervisorId) || [];
        list.push(e);
        map.set(e.supervisorId, list);
      }
    }
    return map;
  }, [employees]);

  const selectableSupervisors = useMemo(
    () => teamManagers.filter((m) => m.id !== editingId),
    [teamManagers, editingId]
  );

  const editingEmployeeDirectReports = useMemo(
    () => (editingId ? directReportsByManagerId.get(editingId) || [] : []),
    [editingId, directReportsByManagerId]
  );

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'Todos' ||
    deptFilter !== 'Todos' ||
    contractFilter !== 'Todos' ||
    portalFilter !== 'Todos' ||
    teamRoleFilter !== 'Todos' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const clearEmployeeFilters = () => {
    setSearch('');
    setStatusFilter('Todos');
    setDeptFilter('Todos');
    setContractFilter('Todos');
    setPortalFilter('Todos');
    setTeamRoleFilter('Todos');
    setDateFrom('');
    setDateTo('');
  };

  const filteredEmployees = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = rosterEmployees.filter((e) => {
      if (rosterTab === 'active' && statusFilter !== 'Todos' && e.status !== statusFilter) return false;
      if (deptFilter !== 'Todos' && e.department !== deptFilter) return false;
      if (contractFilter !== 'Todos' && e.contractType !== contractFilter) return false;
      if (!matchesDateRange(e.admissionDate, dateFrom, dateTo)) return false;
      if (portalFilter !== 'Todos') {
        const portal = portalByEmployeeId.get(e.id);
        if (portalFilter === 'activo' && (!portal || !portal.active)) return false;
        if (portalFilter === 'suspenso' && (!portal || portal.active)) return false;
        if (portalFilter === 'sem_acesso' && Boolean(portal)) return false;
      }
      if (teamRoleFilter === 'admins' && !e.isAdminWorker) return false;
      if (teamRoleFilter === 'gestores' && !e.isTeamManager) return false;
      if (teamRoleFilter === 'com_superior' && !e.supervisorId) return false;
      if (teamRoleFilter === 'sem_superior' && Boolean(e.supervisorId)) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.mecNumber.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        e.biNumber.toLowerCase().includes(q) ||
        (e.supervisor || '').toLowerCase().includes(q) ||
        (e.cessationReason || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, sort, (e, key) => {
      switch (key) {
        case 'mec':
          return e.mecNumber;
        case 'name':
          return e.fullName;
        case 'dept':
          return `${e.department} ${e.role}`;
        case 'admission':
          return e.admissionDate || '';
        case 'contact':
          return e.phone || e.email || '';
        case 'history':
          return (warningCountByEmployee.get(e.id) || 0) + (processCountByEmployee.get(e.id) || 0) * 10;
        case 'portal': {
          const p = portalByEmployeeId.get(e.id);
          return p ? (p.active ? 2 : 1) : 0;
        }
        case 'status':
          return e.status;
      }
    });
  }, [
    rosterEmployees,
    rosterTab,
    deferredSearch,
    statusFilter,
    deptFilter,
    contractFilter,
    portalFilter,
    teamRoleFilter,
    dateFrom,
    dateTo,
    portalByEmployeeId,
    warningCountByEmployee,
    processCountByEmployee,
    sort,
  ]);

  useEffect(() => {
    setEmpPage(1);
  }, [rosterTab, deferredSearch, statusFilter, deptFilter, contractFilter, portalFilter, teamRoleFilter, dateFrom, dateTo, empPageSize]);

  const empTotalPages = Math.max(1, Math.ceil(filteredEmployees.length / empPageSize));
  const safeEmpPage = Math.min(empPage, empTotalPages);

  const paginatedEmployees = useMemo(() => {
    const start = (safeEmpPage - 1) * empPageSize;
    return filteredEmployees.slice(start, start + empPageSize);
  }, [filteredEmployees, safeEmpPage, empPageSize]);

  const hasEmployeeLimit = maxEmployeesLimit > 0;
  const remainingEmployeeSlots = hasEmployeeLimit
    ? Math.max(0, maxEmployeesLimit - nonCessatedEmployees.length)
    : Infinity;
  const isAtEmployeeLimit = hasEmployeeLimit && nonCessatedEmployees.length >= maxEmployeesLimit;

  const openCreateModal = () => {
    if (isAtEmployeeLimit) {
      setPageError(
        `Atingiu o limite de ${maxEmployeesLimit} trabalhadores do plano ${planName || 'actual'}. Faça upgrade do plano para registar mais trabalhadores.`
      );
      return;
    }
    setPageError(null);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingId(emp.id);
    setForm({
      mecNumber: emp.mecNumber,
      fullName: emp.fullName,
      birthDate: emp.birthDate || '',
      admissionDate: emp.admissionDate,
      role: emp.role,
      category: emp.category,
      department: emp.department,
      maritalStatus: emp.maritalStatus,
      phone: emp.phone,
      email: emp.email,
      biNumber: emp.biNumber,
      nif: emp.nif,
      inssNumber: emp.inssNumber,
      contractType: emp.contractType,
      workLocation: emp.workLocation,
      supervisor: emp.supervisor,
      supervisorId: emp.supervisorId || '',
      isTeamManager: Boolean(emp.isTeamManager),
      isAdminWorker: Boolean(emp.isAdminWorker),
      hasSalesTarget: Boolean(emp.hasSalesTarget),
      salesTargetCurrency: emp.salesTargetCurrency || 'AOA',
      baseSalary: emp.baseSalary,
      address: emp.address,
      status: emp.status,
      notes: emp.notes,
      cessationReason: emp.cessationReason || '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const buildPayload = (data: EmployeeFormState) => {
    const safeStatus = EMPLOYEE_STATUSES.includes(data.status) ? data.status : 'Ativo';
    const rawSupId = clampStr(data.supervisorId || '', 128);
    const matchedSupervisor = rawSupId
      ? employees.find((e) => e.id === rawSupId && Boolean(e.isTeamManager) && e.status !== 'Cessado')
      : undefined;
    const supervisorId = safeStatus === 'Cessado' ? '' : matchedSupervisor ? matchedSupervisor.id : '';
    const supervisorName =
      safeStatus === 'Cessado'
        ? ''
        : matchedSupervisor
          ? matchedSupervisor.fullName
          : clampStr(data.supervisor, 120);

    return {
      ownerId: workspaceOwnerId,
      mecNumber: clampStr(data.mecNumber, 40),
      fullName: clampStr(data.fullName, 160),
      birthDate: clampStr(data.birthDate || '', 20),
      admissionDate: clampStr(data.admissionDate, 20),
      role: clampStr(data.role, 120),
      category: clampStr(data.category, 100),
      department: clampStr(data.department, 100),
      maritalStatus: MARITAL_STATUSES.includes(data.maritalStatus)
        ? data.maritalStatus
        : 'Solteiro(a)',
      phone: clampStr(data.phone, 40),
      email: clampStr(data.email, 120),
      biNumber: clampStr(data.biNumber, 40),
      nif: clampStr(data.nif, 40),
      inssNumber: clampStr(data.inssNumber, 40),
      contractType: CONTRACT_TYPES.includes(data.contractType)
        ? data.contractType
        : 'Tempo Indeterminado',
      workLocation: clampStr(data.workLocation, 140),
      supervisor: clampStr(supervisorName, 120),
      supervisorId,
      isTeamManager: Boolean(data.isTeamManager) && safeStatus !== 'Cessado',
      isAdminWorker: Boolean(data.isAdminWorker) && safeStatus !== 'Cessado',
      hasSalesTarget: Boolean(data.hasSalesTarget) && safeStatus !== 'Cessado',
      salesTargetCurrency: ['AOA', 'USD', 'EUR'].includes(String(data.salesTargetCurrency || ''))
        ? String(data.salesTargetCurrency)
        : 'AOA',
      baseSalary: clampNum(data.baseSalary, 0, 999999999, 0),
      address: clampStr(data.address, 240),
      status: safeStatus,
      notes: clampStr(data.notes, 2000),
      ...(safeStatus === 'Cessado' && (data.cessationReason || '').trim()
        ? { cessationReason: clampStr(data.cessationReason || '', 1000) }
        : {}),
    };
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId && isAtEmployeeLimit) {
      setFormError(
        `Limite do plano atingido (${maxEmployeesLimit} trabalhadores activos). Actualize o seu plano para adicionar mais registos.`
      );
      return;
    }
    if (!form.mecNumber.trim() || !form.fullName.trim()) {
      setFormError('O Nº Mecanográfico e o Nome Completo são obrigatórios.');
      return;
    }
    const prevEmpForValidation = editingId
      ? employees.find((emp) => emp.id === editingId) || null
      : null;
    if (form.status === 'Cessado' && clampStr(form.cessationReason || '', 1000).length < 5) {
      setFormError('Indique a justificação/motivo da cessação (mínimo 5 caracteres).');
      return;
    }
    if (
      prevEmpForValidation?.status === 'Cessado' &&
      form.status !== 'Cessado' &&
      isAtEmployeeLimit
    ) {
      setFormError(
        `Limite do plano atingido (${maxEmployeesLimit} trabalhadores activos). Não é possível readmitir sem vaga ou upgrade do plano.`
      );
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = buildPayload(form);

    try {
      if (editingId) {
        const prevEmp = prevEmpForValidation;
        if (payload.supervisorId === editingId) {
          payload.supervisorId = '';
          payload.supervisor = '';
        }
        const nowIso = new Date().toISOString();
        const actorName = clampStr(currentUserName || currentUserEmail || 'Administrador RH', 120);
        const actorEmail = clampStr(currentUserEmail || '', 120);
        const transitionAudit: Record<string, string> = {};
        if (payload.status === 'Cessado' && prevEmp?.status !== 'Cessado') {
          transitionAudit.cessatedAtIso = nowIso;
          transitionAudit.cessatedByName = actorName;
          transitionAudit.cessatedByEmail = actorEmail;
        } else if (prevEmp?.status === 'Cessado' && payload.status !== 'Cessado') {
          transitionAudit.reactivatedAtIso = nowIso;
          transitionAudit.reactivatedByName = actorName;
          transitionAudit.reactivatedByEmail = actorEmail;
        }
        const { ownerId: _ignoredOwner, ...mutablePayload } = payload;
        void _ignoredOwner;

        const sensitiveDiff =
          requiresApproval && prevEmp
            ? extractSensitiveEmployeeDiff(prevEmp, mutablePayload as Record<string, unknown>)
            : null;

        if (sensitiveDiff && sensitiveDiff.hasSensitiveChanges && prevEmp) {
          if (Object.keys(sensitiveDiff.nonSensitivePayload).length > 0) {
            await updateDoc(doc(db, 'employees', editingId), {
              ...sensitiveDiff.nonSensitivePayload,
              updatedAt: serverTimestamp(),
            });
          }

          await submitSensitiveApprovalRequest({
            ownerId: workspaceOwnerId,
            entityType: 'employee_edit',
            entityId: editingId,
            entityCode: prevEmp.mecNumber,
            entityTitle: `Alteração de Ficha — ${prevEmp.fullName}`,
            targetName: String(mutablePayload.fullName || prevEmp.fullName),
            targetMec: prevEmp.mecNumber,
            actionKind: 'Alteração salarial, contratual, MEC ou nível de acesso',
            summary: sensitiveDiff.summaryLines.join(' · '),
            details: sensitiveDiff.summaryLines.join('\n'),
            proposedPatch: sensitiveDiff.sensitivePatch as Record<string, unknown>,
            requestedByName: currentUserName || currentUserEmail || 'Administrador Nível 2',
            requestedByEmail: currentUserEmail,
            requestedByLevel: 'nivel_2',
          });

          const existingPortal = portalByEmployeeId.get(editingId);
          if (existingPortal && Object.keys(sensitiveDiff.nonSensitivePayload).length > 0) {
            const safeMergedEmp: Employee = {
              ...prevEmp,
              ...(sensitiveDiff.nonSensitivePayload as Partial<Employee>),
            };
            await syncEmployeeToWorkerPortal(existingPortal, safeMergedEmp, company).catch(() => {});
          }

          onNotifyToast?.({
            title: 'Alteração sensível enviada para Aprovação Superior',
            body: `Os campos sensíveis de ${prevEmp.fullName} (salário, contrato, cargo, estado ou privilégios) aguardam aprovação do Administrador Superior Hierárquico no separador «Aprovações Superiores».`,
            tone: 'warning',
          });
          setFormOpen(false);
        } else {
          await updateDoc(doc(db, 'employees', editingId), {
            ...mutablePayload,
            ...transitionAudit,
            updatedAt: serverTimestamp(),
          });

          const updatedEmployee: Employee = { id: editingId, ...payload, ...transitionAudit };
          const affectedIds = new Set<string>([editingId]);
          if (prevEmp?.supervisorId) affectedIds.add(prevEmp.supervisorId);
          if (payload.supervisorId) affectedIds.add(payload.supervisorId);

          // Cascade updates to direct reports if this manager was revoked, cessated, or renamed
          const subordinates = employees.filter((emp) => emp.supervisorId === editingId);
          let nextEmployees = employees.map((emp) => (emp.id === editingId ? updatedEmployee : emp));

          if (subordinates.length > 0) {
            const managerRevoked =
              (Boolean(prevEmp?.isTeamManager) && !payload.isTeamManager) ||
              payload.status === 'Cessado';
            const managerRenamed =
              payload.isTeamManager &&
              payload.status !== 'Cessado' &&
              prevEmp?.fullName !== payload.fullName;

            if (managerRevoked || managerRenamed) {
              const batch = writeBatch(db);
              for (const sub of subordinates) {
                affectedIds.add(sub.id);
                batch.update(doc(db, 'employees', sub.id), {
                  supervisorId: managerRevoked ? '' : editingId,
                  supervisor: managerRevoked ? '' : payload.fullName,
                  updatedAt: serverTimestamp(),
                });
              }
              await batch.commit();
              nextEmployees = nextEmployees.map((emp) =>
                emp.supervisorId === editingId
                  ? {
                      ...emp,
                      supervisorId: managerRevoked ? '' : editingId,
                      supervisor: managerRevoked ? '' : payload.fullName,
                    }
                  : emp
              );
            }
          }

          const existingPortal = portalByEmployeeId.get(editingId);
          if (existingPortal) {
            if (payload.status === 'Cessado' && existingPortal.active) {
              await toggleWorkerPortalActive(existingPortal, false).catch(() => {});
            }
            await syncEmployeeToWorkerPortal(existingPortal, updatedEmployee, company).catch(() => {});
          }

          syncTeamHierarchyToPortals({
            ownerId: workspaceOwnerId,
            employees: nextEmployees,
            workerPortals: Array.from(portalByEmployeeId.values()),
            forceEmployeeIds: Array.from(affectedIds),
          }).catch(() => {});

          onNotifyToast?.({
            title: payload.status === 'Cessado' ? 'Trabalhador transferido para Cessados' : 'Ficha actualizada',
            body:
              payload.status === 'Cessado'
                ? `${payload.fullName} passou para o separador «Cessados» com justificação registada.`
                : payload.isAdminWorker && payload.isTeamManager
                  ? `${payload.fullName} guardado como Administrador e Gestor de Equipa.`
                  : payload.isAdminWorker
                    ? `${payload.fullName} definido como Administrador da empresa com sincronização de tarefas Admin ↔ Portal.`
                    : payload.isTeamManager
                      ? `${payload.fullName} guardado como Gestor de Equipa. O menu «Equipa» está activo no Portal do Trabalhador.`
                      : `Alterações de ${payload.fullName} guardadas com sucesso.`,
            tone: payload.status === 'Cessado' ? 'info' : 'success',
          });
          setFormOpen(false);
        }
      } else {
        const newRef = doc(collection(db, 'employees'));
        await setDoc(newRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const createdEmp: Employee = { id: newRef.id, ...payload };
        const nextPortalsList = Array.from(portalByEmployeeId.values());
        setFormOpen(false);
        if (autoGenerateCredential && createdEmp.status !== 'Cessado') {
          try {
            const res = await provisionWorkerCredential({
              ownerId: workspaceOwnerId,
              company,
              employee: createdEmp,
            });
            setLocalPortalsMap((prev) => ({ ...prev, [createdEmp.id]: res.portal }));
            nextPortalsList.push(res.portal);
            setCredentialTarget({ employee: createdEmp, plainPassword: res.plainPassword });
          } catch (credErr) {
            setPageError(
              credErr instanceof Error
                ? `Trabalhador registado, mas não foi possível gerar a credencial automática: ${credErr.message}`
                : 'Trabalhador registado; gere a credencial do portal na linha do trabalhador.'
            );
          }
        }

        const forceIds = [createdEmp.id];
        if (createdEmp.supervisorId) forceIds.push(createdEmp.supervisorId);
        syncTeamHierarchyToPortals({
          ownerId: workspaceOwnerId,
          employees: [...employees, createdEmp],
          workerPortals: nextPortalsList,
          forceEmployeeIds: forceIds,
        }).catch(() => {});

        onNotifyToast?.({
          title: 'Trabalhador registado',
          body: createdEmp.isAdminWorker
            ? `${createdEmp.fullName} registado como Administrador da empresa.`
            : createdEmp.isTeamManager
            ? `${createdEmp.fullName} registado como Gestor de Equipa.`
            : `${createdEmp.fullName} adicionado à base de dados.`,
          tone: 'success',
        });
      }
    } catch (err) {
      const msg = reportFirestoreError(
        err,
        editingId ? OperationType.UPDATE : OperationType.CREATE,
        editingId ? `employees/${editingId}` : 'employees'
      );
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkProvisionCredentials = async () => {
    setBulkCredError(null);
    setBulkCredRunning(true);
    setBulkCredProgress({ done: 0, total: employeesWithoutPortalCount });
    try {
      const created = await bulkProvisionWorkerCredentials({
        ownerId: workspaceOwnerId,
        company,
        employees,
        existingPortalsByEmployeeId: portalByEmployeeId,
        onProgress: (done, total) => setBulkCredProgress({ done, total }),
      });
      setBulkCredResults(created);
      if (created.length > 0) {
        onNotifyToast?.({
          title: 'Credenciais geradas em massa',
          body: `${created.length} trabalhador(es) receberam acesso ao Portal do Trabalhador.`,
          tone: 'success',
        });
      }
    } catch (err) {
      setBulkCredError(
        err instanceof Error ? err.message : 'Erro ao gerar credenciais em massa.'
      );
    } finally {
      setBulkCredRunning(false);
      setBulkCredProgress(null);
    }
  };

  const handleExportBulkCredentialsExcel = () => {
    if (bulkCredResults.length === 0) return;
    const rows = bulkCredResults.map((item) => ({
      'Nº MEC': item.mecNumber,
      'Nome Completo': item.employee.fullName,
      Departamento: item.employee.department || '—',
      Função: item.employee.role || '—',
      Email: item.employee.email || '—',
      Telefone: item.employee.phone || '—',
      'Link do Portal': officialWorkerUrl,
      'Senha Temporária': item.plainPassword,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 30 },
      { wch: 22 },
      { wch: 24 },
      { wch: 28 },
      { wch: 18 },
      { wch: 36 },
      { wch: 18 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Credenciais Portal');
    XLSX.writeFile(wb, `Lexylabora_Credenciais_Portal_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const bulkResultsWithEmail = useMemo(
    () =>
      bulkCredResults.filter(
        (item) => typeof item.employee.email === 'string' && item.employee.email.trim().includes('@')
      ),
    [bulkCredResults]
  );

  const handleBulkSendCredentialsByGmail = async () => {
    if (bulkResultsWithEmail.length === 0) return;
    setBulkCredError(null);
    setBulkGmailSummary(null);
    setBulkGmailSending(true);
    setBulkGmailProgress({ done: 0, total: bulkResultsWithEmail.length });

    try {
      if (!smtpActive) {
        const token = await ensureWorkspaceGmailToken(auth.currentUser?.email || undefined, true);
        if (!token) {
          throw new Error('Autorize a ligação ao Gmail com a sua conta Google para enviar em massa.');
        }
      }

      const companyName = company?.companyName || 'Lexylabora';
      const channelName = smtpActive ? `SMTP Próprio (${smtpSenderLabel})` : 'Gmail';
      let sent = 0;
      let failed = 0;

      for (let i = 0; i < bulkResultsWithEmail.length; i += 1) {
        const item = bulkResultsWithEmail[i];
        const recipient = item.employee.email.trim();
        const { subject, bodyText } = buildWorkerCredentialEmailContent({
          employeeName: item.employee.fullName,
          companyName,
          officialPortalUrl: officialWorkerUrl,
          mecNumber: item.mecNumber,
          plainPassword: item.plainPassword,
        });

        try {
          await sendCompanyEmail({
            to: [recipient],
            subject,
            bodyText,
            companyName,
            autoAuthorizeGmail: true,
            ctaButtons: [
              {
                label: 'Aceder ao Portal do Trabalhador',
                url: officialWorkerUrl,
                variant: 'primary',
              },
            ],
          });
          sent += 1;
        } catch {
          failed += 1;
        }
        setBulkGmailProgress({ done: i + 1, total: bulkResultsWithEmail.length });
      }

      setBulkGmailConfirmOpen(false);
      setBulkGmailSummary({ sent, failed });
      onNotifyToast?.({
        title: `Envio por ${smtpActive ? 'SMTP Próprio' : 'Gmail'} concluído`,
        body:
          failed === 0
            ? `Credenciais enviadas via ${channelName} para ${sent} trabalhador(es).`
            : `${sent} enviado(s) e ${failed} falha(s) no envio via ${channelName}.`,
        tone: failed === 0 ? 'success' : 'warning',
      });
    } catch (err) {
      setBulkCredError(
        err instanceof Error
          ? err.message
          : `Falha ao enviar credenciais em massa via ${smtpActive ? 'SMTP Próprio' : 'Gmail'}.`
      );
    } finally {
      setBulkGmailSending(false);
      setBulkGmailProgress(null);
    }
  };

  const handleCessateEmployee = async () => {
    if (!deleteTarget) return;
    const reason = clampStr(cessationReasonInput, 1000);
    if (reason.length < 5) {
      setDeleteError('Indique o motivo da eliminação / cessação (mínimo 5 caracteres).');
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      const nowIso = new Date().toISOString();
      const actorName = clampStr(currentUserName || currentUserEmail || 'Administrador RH', 120);
      const actorEmail = clampStr(currentUserEmail || '', 120);
      const patch = {
        status: 'Cessado' as const,
        cessationReason: reason,
        cessatedAtIso: nowIso,
        cessatedByName: actorName,
        cessatedByEmail: actorEmail,
        isTeamManager: false,
        isAdminWorker: false,
        hasSalesTarget: false,
        supervisorId: '',
        supervisor: '',
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'employees', deleteTarget.id), patch);

      const subordinates = employees.filter((emp) => emp.supervisorId === deleteTarget.id);
      if (subordinates.length > 0) {
        const batch = writeBatch(db);
        for (const sub of subordinates) {
          batch.update(doc(db, 'employees', sub.id), {
            supervisorId: '',
            supervisor: '',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }

      const existingPortal = portalByEmployeeId.get(deleteTarget.id);
      if (existingPortal) {
        if (existingPortal.active) {
          await toggleWorkerPortalActive(existingPortal, false).catch(() => {});
        }
        await syncEmployeeToWorkerPortal(
          existingPortal,
          { ...deleteTarget, ...patch, updatedAt: undefined },
          company
        ).catch(() => {});
      }

      if (selectedEmployee?.id === deleteTarget.id) {
        setSelectedEmployee((prev) => (prev ? { ...prev, ...patch, updatedAt: prev.updatedAt } : null));
      }
      onNotifyToast?.({
        title: 'Trabalhador transferido para Cessados',
        body: `${deleteTarget.fullName} foi removido do quadro activo com registo do motivo e pode ser reactivado a qualquer momento.`,
        tone: 'info',
      });
      setCessationReasonInput('');
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        reportFirestoreError(err, OperationType.UPDATE, `employees/${deleteTarget.id}`)
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleReactivateEmployee = async () => {
    if (!reactivateTarget) return;
    if (isAtEmployeeLimit) {
      setReactivateError(
        `Limite do plano atingido (${maxEmployeesLimit} trabalhadores activos). Faça upgrade do plano para readmitir ${reactivateTarget.fullName}.`
      );
      return;
    }
    setReactivating(true);
    setReactivateError(null);
    try {
      const nowIso = new Date().toISOString();
      const actorName = clampStr(currentUserName || currentUserEmail || 'Administrador RH', 120);
      const actorEmail = clampStr(currentUserEmail || '', 120);
      const patch = {
        status: 'Ativo' as const,
        reactivatedAtIso: nowIso,
        reactivatedByName: actorName,
        reactivatedByEmail: actorEmail,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'employees', reactivateTarget.id), patch);

      const existingPortal = portalByEmployeeId.get(reactivateTarget.id);
      if (existingPortal) {
        if (reactivatePortal && !existingPortal.active) {
          await toggleWorkerPortalActive(existingPortal, true).catch(() => {});
        }
        await syncEmployeeToWorkerPortal(
          existingPortal,
          { ...reactivateTarget, status: 'Ativo', updatedAt: undefined },
          company
        ).catch(() => {});
      }

      if (selectedEmployee?.id === reactivateTarget.id) {
        setSelectedEmployee((prev) =>
          prev
            ? {
                ...prev,
                status: 'Ativo',
                reactivatedAtIso: nowIso,
                reactivatedByName: actorName,
                reactivatedByEmail: actorEmail,
              }
            : null
        );
      }
      onNotifyToast?.({
        title: 'Trabalhador reactivado / readmitido',
        body: `${reactivateTarget.fullName} regressou ao Quadro Activo.`,
        tone: 'success',
      });
      setReactivateTarget(null);
    } catch (err) {
      setReactivateError(
        reportFirestoreError(err, OperationType.UPDATE, `employees/${reactivateTarget.id}`)
      );
    } finally {
      setReactivating(false);
    }
  };

  // Download built-in Excel (.xlsx) template
  const downloadExcelTemplate = () => {
    const sampleRows = [
      [
        'MEC-001',
        'Manuel António Mateus',
        '1991-06-14',
        '2021-03-15',
        'Técnico de Logística',
        'Técnico Médio',
        'Logística e Operações',
        'Casado(a)',
        '+244 923 410 120',
        'manuel.mateus@empresa.co.ao',
        '004512389LA042',
        '004512389LA042',
        'INSS-884120',
        'Tempo Indeterminado',
        'Armazém Central — Viana',
        'Carlos Domingos',
        320000,
        'Bairro Benfica, Luanda',
        'Ativo',
        'Sem ocorrências anteriores',
      ],
      [
        'MEC-002',
        'Helena Fernanda Baptista',
        '1996-11-22',
        '2023-07-01',
        'Assistente Comercial',
        'Administrativo',
        'Comercial',
        'Solteiro(a)',
        '+244 931 205 884',
        'helena.baptista@empresa.co.ao',
        '006789112LA045',
        '006789112LA045',
        'INSS-912044',
        'Tempo Determinado',
        'Sede — Ingombota',
        'Ana Paula Neto',
        265000,
        'Maianga, Luanda',
        'Ativo',
        '',
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...sampleRows]);
    ws['!cols'] = TEMPLATE_HEADERS.map(() => ({ wch: 22 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Trabalhadores');
    XLSX.writeFile(wb, 'Modelo_Base_Trabalhadores_Lexylabora.xlsx');
  };

  const downloadCsvTemplate = () => {
    const sampleRows = [
      [
        'MEC-001',
        'Manuel António Mateus',
        '1991-06-14',
        '2021-03-15',
        'Técnico de Logística',
        'Técnico Médio',
        'Logística e Operações',
        'Casado(a)',
        '+244 923 410 120',
        'manuel.mateus@empresa.co.ao',
        '004512389LA042',
        '004512389LA042',
        'INSS-884120',
        'Tempo Indeterminado',
        'Armazém Central — Viana',
        'Carlos Domingos',
        '320000',
        'Bairro Benfica, Luanda',
        'Ativo',
        '',
      ],
    ];
    const csv = [TEMPLATE_HEADERS, ...sampleRows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Modelo_Base_Trabalhadores_Lexylabora.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const processBulkFile = async (file: File) => {
    setBulkErrors([]);
    setBulkRows([]);

    try {
      let rawRows: Record<string, unknown>[] = [];
      const lowerName = file.name.toLowerCase();

      if (lowerName.endsWith('.csv')) {
        const text = await file.text();
        rawRows = parseDelimitedCsvRows(text);
        if (rawRows.length === 0) {
          const wb = XLSX.read(text, { type: 'string' });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          rawRows = sheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }) : [];
        }
      } else {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
        const sheetName = wb.SheetNames[0];
        const sheet = wb.Sheets[sheetName];
        rawRows = sheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }) : [];
      }

      if (rawRows.length === 0) {
        setBulkErrors(['O ficheiro não contém linhas de dados.']);
        return;
      }

      const pickRaw = (
        row: Record<string, unknown>,
        exactMatches: string[],
        partialMatches: string[],
        excludeSubstrings: string[] = []
      ): unknown => {
        const entries = Object.keys(row).map((key) => ({
          key,
          norm: normalizeHeaderText(key),
        }));
        // 1. Exact normalized header match first
        for (const exact of exactMatches) {
          const found = entries.find((entry) => entry.norm === exact);
          if (found) return row[found.key];
        }
        // 2. Safe partial match respecting exclusions
        for (const partial of partialMatches) {
          const found = entries.find(
            (entry) =>
              entry.norm.includes(partial) &&
              !excludeSubstrings.some((ex) => entry.norm.includes(ex))
          );
          if (found) return row[found.key];
        }
        return '';
      };

      const pickStr = (
        row: Record<string, unknown>,
        exactMatches: string[],
        partialMatches: string[],
        excludeSubstrings: string[] = []
      ): string => String(pickRaw(row, exactMatches, partialMatches, excludeSubstrings) ?? '').trim();

      const parsed: EmployeeFormState[] = [];
      const errs: string[] = [];
      const existingMecs = new Set(employees.map((emp) => emp.mecNumber.trim().toLowerCase()));
      const batchMecs = new Set<string>();

      const MAX_IMPORT_ROWS = 2000;
      if (rawRows.length > MAX_IMPORT_ROWS) {
        errs.push(
          `O ficheiro tem ${rawRows.length} linhas. Serão processadas as primeiras ${MAX_IMPORT_ROWS} linhas nesta importação.`
        );
      }

      rawRows.slice(0, MAX_IMPORT_ROWS).forEach((row, idx) => {
        const mec = pickStr(
          row,
          ['n mecanografico', 'no mecanografico', 'mec', 'codigo', 'id'],
          ['mecanogr', 'n mec', 'codigo']
        );
        const name = pickStr(
          row,
          ['nome completo', 'nome', 'trabalhador', 'funcionario'],
          ['nome completo', 'nome', 'trabalhador', 'funcionario'],
          ['superior', 'chefia']
        );
        if (!mec || !name) {
          errs.push(`Linha ${idx + 2}: Nº Mecanográfico ou Nome Completo em falta (ignorada).`);
          return;
        }
        const mecNorm = mec.toLowerCase();
        if (batchMecs.has(mecNorm)) {
          errs.push(`Linha ${idx + 2}: Nº Mecanográfico "${mec}" repetido no ficheiro (ignorada).`);
          return;
        }
        if (existingMecs.has(mecNorm)) {
          errs.push(
            `Linha ${idx + 2}: Aviso — Nº Mecanográfico "${mec}" (${name}) já existe na base de dados.`
          );
        }
        batchMecs.add(mecNorm);

        const rawBirthDate = pickRaw(
          row,
          ['data de nascimento aaaa mm dd', 'data de nascimento', 'data nascimento', 'nascimento', 'aniversario'],
          ['nascim', 'aniversar']
        );
        const rawAdmission = pickRaw(
          row,
          ['data de admissao aaaa mm dd', 'data de admissao', 'data admissao', 'admissao'],
          ['admiss', 'entrada']
        );
        const rawSalary = pickRaw(
          row,
          ['salario base aoa', 'salario base', 'salario', 'remuneracao'],
          ['salario', 'remunera', 'vencimento']
        );
        const rawStatus = pickStr(
          row,
          ['estado', 'situacao'],
          ['estado', 'situacao'],
          ['civil']
        );

        parsed.push({
          mecNumber: mec,
          fullName: name,
          birthDate: normalizeImportedDate(rawBirthDate),
          admissionDate: normalizeImportedDate(rawAdmission),
          role: pickStr(row, ['funcao', 'cargo'], ['funcao', 'cargo']),
          category: pickStr(row, ['categoria'], ['categoria']),
          department: pickStr(
            row,
            ['departamento', 'direcao', 'area'],
            ['departamento', 'direcao', 'area']
          ),
          maritalStatus: normalizeMaritalStatus(
            pickStr(row, ['estado civil', 'civil'], ['estado civil', 'civil'])
          ),
          phone: pickStr(
            row,
            ['contacto', 'telefone', 'telemovel', 'celular'],
            ['contacto', 'telefone', 'telemovel', 'celular']
          ),
          email: pickStr(row, ['email', 'e mail', 'correio'], ['email', 'correio']),
          biNumber: pickStr(
            row,
            ['n bi', 'no bi', 'bi', 'bilhete de identidade', 'bilhete'],
            ['bilhete', 'n bi', 'no bi', 'num bi']
          ),
          nif: pickStr(row, ['nif', 'contribuinte'], ['nif', 'contribuinte']),
          inssNumber: pickStr(
            row,
            ['n inss', 'no inss', 'inss', 'seguranca social'],
            ['inss', 'seguranca social']
          ),
          contractType: normalizeContractType(
            pickStr(row, ['tipo de contrato', 'contrato'], ['contrato'])
          ),
          workLocation: pickStr(
            row,
            ['local de trabalho', 'local', 'unidade', 'filial'],
            ['local', 'unidade', 'filial']
          ),
          supervisor: pickStr(
            row,
            ['superior hierarquico', 'superior', 'chefia', 'supervisor'],
            ['superior', 'chefia', 'supervisor']
          ),
          baseSalary: parseImportedSalary(rawSalary),
          address: pickStr(
            row,
            ['morada', 'endereco', 'residencia'],
            ['morada', 'endereco', 'residencia']
          ),
          status: normalizeEmployeeStatus(rawStatus || 'Ativo'),
          notes: pickStr(row, ['observacoes', 'observacao', 'notas', 'nota'], ['observa', 'nota']),
        });
      });

      if (parsed.length === 0 && errs.length === 0) {
        errs.push('Nenhum trabalhador válido encontrado. Verifique os cabeçalhos do modelo.');
      }

      setBulkRows(parsed);
      setBulkErrors(errs);
    } catch {
      setBulkErrors([
        'Não foi possível ler o ficheiro. Utilize o modelo .xlsx ou .csv disponibilizado.',
      ]);
    }
  };

  const handleBulkFileParse = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processBulkFile(file);
  };

  const handleConfirmBulkImport = async () => {
    if (bulkRows.length === 0) return;
    if (hasEmployeeLimit && bulkRows.length > remainingEmployeeSlots) {
      setBulkErrors((prev) => [
        `O seu plano permite até ${maxEmployeesLimit} trabalhadores (restam ${remainingEmployeeSlots} vagas). Reduza o ficheiro ou faça upgrade do plano.`,
        ...prev,
      ]);
      return;
    }
    setBulkImporting(true);
    try {
      // Firestore writeBatch supports max 500 operations per commit; chunk cleanly in batches of 400
      const CHUNK_SIZE = 400;
      for (let i = 0; i < bulkRows.length; i += CHUNK_SIZE) {
        const slice = bulkRows.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const item of slice) {
          const ref = doc(collection(db, 'employees'));
          batch.set(ref, {
            ...buildPayload(item),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      setBulkRows([]);
      setBulkErrors([]);
      setBulkOpen(false);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'employees');
      setBulkErrors((prev) => [msg, ...prev]);
    } finally {
      setBulkImporting(false);
    }
  };

  const handleSeedDemoEmployees = async () => {
    setSaving(true);
    const demo: EmployeeFormState[] = [
      {
        mecNumber: 'MEC-1042',
        fullName: 'João Paulo Francisco',
        admissionDate: '2020-05-12',
        role: 'Operador de Armazém Sénior',
        category: 'Operacional II',
        department: 'Logística',
        maritalStatus: 'Casado(a)',
        phone: '+244 923 511 204',
        email: 'joao.francisco@empresa.co.ao',
        biNumber: '003812456LA041',
        nif: '003812456LA041',
        inssNumber: 'INSS-402188',
        contractType: 'Tempo Indeterminado',
        workLocation: 'Polo Industrial de Viana',
        supervisor: 'Eng. Ricardo Tavares',
        baseSalary: 340000,
        address: 'Kilamba, Bloco J, Luanda',
        status: 'Ativo',
        notes: 'Equipa de turno diurno.',
      },
      {
        mecNumber: 'MEC-1089',
        fullName: 'Teresa Margarida Silva',
        admissionDate: '2022-02-01',
        role: 'Técnica Administrativa',
        category: 'Técnica I',
        department: 'Finanças e Contabilidade',
        maritalStatus: 'Solteiro(a)',
        phone: '+244 934 880 119',
        email: 'teresa.silva@empresa.co.ao',
        biNumber: '005921004LA047',
        nif: '005921004LA047',
        inssNumber: 'INSS-519032',
        contractType: 'Tempo Indeterminado',
        workLocation: 'Sede — Ingombota',
        supervisor: 'Dra. Carla Mendes',
        baseSalary: 410000,
        address: 'Alvalade, Luanda',
        status: 'Ativo',
        notes: '',
      },
      {
        mecNumber: 'MEC-1115',
        fullName: 'Mateus Sebastião Quiala',
        admissionDate: '2023-09-18',
        role: 'Motorista de Distribuição',
        category: 'Serviços Gerais II',
        department: 'Operações e Frota',
        maritalStatus: 'União de Facto',
        phone: '+244 921 774 390',
        email: 'mateus.quiala@empresa.co.ao',
        biNumber: '006104998LA043',
        nif: '006104998LA043',
        inssNumber: 'INSS-663210',
        contractType: 'Tempo Determinado',
        workLocation: 'Base Logística — Cacuaco',
        supervisor: 'Eng. Ricardo Tavares',
        baseSalary: 255000,
        address: 'Cacuaco, Luanda',
        status: 'Ativo',
        notes: 'Carta profissional pesada.',
      },
      {
        mecNumber: 'MEC-1150',
        fullName: 'Cláudia Isabel Domingos',
        admissionDate: '2021-11-08',
        role: 'Gestora de Atendimento',
        category: 'Comercial II',
        department: 'Comercial',
        maritalStatus: 'Casado(a)',
        phone: '+244 924 609 512',
        email: 'claudia.domingos@empresa.co.ao',
        biNumber: '004998231LA049',
        nif: '004998231LA049',
        inssNumber: 'INSS-501887',
        contractType: 'Tempo Indeterminado',
        workLocation: 'Agência Talatona',
        supervisor: 'Dr. Mário Lopes',
        baseSalary: 480000,
        address: 'Talatona, Luanda',
        status: 'Ativo',
        notes: '',
      },
    ];
    setPageError(null);
    try {
      const batch = writeBatch(db);
      for (const item of demo) {
        const ref = doc(collection(db, 'employees'));
        batch.set(ref, {
          ...buildPayload(item),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      setPageError(reportFirestoreError(err, OperationType.WRITE, 'employees'));
    } finally {
      setSaving(false);
    }
  };

  const selectedWarnings = useMemo(
    () => (selectedEmployee ? warnings.filter((w) => w.employeeId === selectedEmployee.id) : []),
    [selectedEmployee, warnings]
  );
  const selectedProcesses = useMemo(
    () => (selectedEmployee ? processes.filter((p) => p.employeeId === selectedEmployee.id) : []),
    [selectedEmployee, processes]
  );

  const handleExportEmployeesExcel = () => {
    const source = filteredEmployees.length > 0 ? filteredEmployees : employees;
    if (source.length === 0) return;
    const rows = source.map((emp) => [
      emp.mecNumber,
      emp.fullName,
      emp.birthDate || '',
      emp.admissionDate,
      emp.role,
      emp.category,
      emp.department,
      emp.maritalStatus,
      emp.phone,
      emp.email,
      emp.biNumber,
      emp.nif,
      emp.inssNumber,
      emp.contractType,
      emp.workLocation,
      emp.supervisor,
      emp.baseSalary,
      emp.address,
      emp.status,
      emp.notes,
    ]);
    const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...rows]);
    ws['!cols'] = TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(16, h.length + 4) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Trabalhadores');
    const dateStamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Lexylabora_BaseDados_Trabalhadores_${dateStamp}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            {dict.employees.title}
          </h1>
          {dict.employees.subtitle && (
            <p className="text-sm text-slate-500 mt-1">{dict.employees.subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            type="button"
            disabled={nonCessatedEmployees.length === 0}
            onClick={() => {
              setBulkCredError(null);
              setBulkCredResults([]);
              setBulkCredOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-45"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Credenciais Portal
            {employeesWithoutPortalCount > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-blue-800">
                ({employeesWithoutPortalCount})
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={filteredEmployees.length === 0}
            onClick={handleExportEmployeesExcel}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" />
            {dict.reports.exportExcel}
          </button>
          <button
            type="button"
            disabled={nonCessatedEmployees.length === 0}
            onClick={() => {
              setPageSuccess(null);
              setBulkUpdateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-45"
          >
            <Layers className="w-3.5 h-3.5 text-blue-700" />
            Actualizar em Massa
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkRows([]);
              setBulkErrors([]);
              setBulkOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500" />
            {dict.employees.bulkImport}
          </button>
          {canPermanentlyDelete && nonCessatedEmployees.length > 0 && rosterTab === 'active' && (
            <button
              type="button"
              onClick={() => {
                setPageSuccess(null);
                setDeleteAllOpen(true);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-rose-700 bg-white border border-rose-300 hover:bg-rose-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <UserMinus className="w-3.5 h-3.5" />
              Cessar em Massa
            </button>
          )}
        </div>
      </div>

      {/* Separador Quadro Activo vs Cessados */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => {
              setRosterTab('active');
              setStatusFilter('Todos');
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              rosterTab === 'active'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-blue-900" />
            Quadro Activo
            <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
              {nonCessatedEmployees.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRosterTab('cessados');
              setStatusFilter('Todos');
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              rosterTab === 'cessados'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserMinus className="w-3.5 h-3.5 text-rose-700" />
            Cessados
            <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-rose-50 text-rose-800">
              {cessatedEmployees.length}
            </span>
          </button>
        </div>
        {rosterTab === 'cessados' && (
          <p className="text-xs text-slate-500">
            Trabalhadores cessados mantêm todo o histórico e anexos preservados, não contam como activos e podem ser reactivados a qualquer momento.
          </p>
        )}
      </div>

      <FloatingActionButton
        label={dict.employees.newEmployee}
        shortLabel="Novo"
        onClick={openCreateModal}
        environment="hr"
      />

      {pageSuccess && (
        <div className="p-3.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
          <span>{pageSuccess}</span>
          <button
            type="button"
            onClick={() => setPageSuccess(null)}
            className="text-xs font-semibold text-emerald-800 hover:underline whitespace-nowrap"
          >
            Fechar
          </button>
        </div>
      )}

      {pageError && (
        <div className="p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pageError}</span>
          </span>
          {isAtEmployeeLimit && onOpenUpgradePlan && (
            <button
              type="button"
              onClick={onOpenUpgradePlan}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
            >
              Mudar / Upgrade de Plano
            </button>
          )}
        </div>
      )}

      {hasEmployeeLimit && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Capacidade do Plano{planName ? ` (${planName})` : ''}:
            </span>
            <span
              className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${
                isAtEmployeeLimit
                  ? 'text-red-700'
                  : nonCessatedEmployees.length >= maxEmployeesLimit * 0.85
                    ? 'text-amber-700'
                    : 'text-slate-900'
              }`}
            >
              {nonCessatedEmployees.length} / {maxEmployeesLimit} trabalhadores activos
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="w-24 sm:w-32 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  isAtEmployeeLimit
                    ? 'bg-red-600'
                    : nonCessatedEmployees.length >= maxEmployeesLimit * 0.85
                      ? 'bg-amber-500'
                      : 'bg-blue-900'
                }`}
                style={{
                  width: `${Math.min(100, Math.round((nonCessatedEmployees.length / maxEmployeesLimit) * 100))}%`,
                }}
              />
            </div>
            {onOpenUpgradePlan && (
              <button
                type="button"
                onClick={onOpenUpgradePlan}
                className="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
              >
                Aumentar limite
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filters Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.employees.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label={dict.common.department}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">{dict.common.allDepartments}</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={contractFilter}
              onChange={(e) => setContractFilter(e.target.value as 'Todos' | ContractType)}
              aria-label="Tipo de Contrato"
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">Todos os contratos</option>
              {CONTRACT_TYPES.map((ct) => (
                <option key={ct} value={ct}>
                  {ct}
                </option>
              ))}
            </select>

            <select
              value={portalFilter}
              onChange={(e) =>
                setPortalFilter(e.target.value as 'Todos' | 'activo' | 'suspenso' | 'sem_acesso')
              }
              aria-label="Acesso ao Portal"
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">Portal: Todos</option>
              <option value="activo">Portal: Activo</option>
              <option value="suspenso">Portal: Suspenso</option>
              <option value="sem_acesso">Portal: Sem acesso</option>
            </select>

            <select
              value={teamRoleFilter}
              onChange={(e) =>
                setTeamRoleFilter(
                  e.target.value as 'Todos' | 'admins' | 'gestores' | 'com_superior' | 'sem_superior'
                )
              }
              aria-label="Gestão de Equipa"
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">Equipa: Todos</option>
              <option value="admins">Administradores ({adminWorkers.length})</option>
              <option value="gestores">Gestores de Equipa ({teamManagers.length})</option>
              <option value="com_superior">Com Superior Hierárquico</option>
              <option value="sem_superior">Sem Superior Hierárquico</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2.5">
            {rosterTab === 'active' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['Todos', 'Ativo', 'Suspenso'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'Todos' ? dict.common.all : tEnum(language, 'employeeStatus', st)}
                  </button>
                ))}
              </div>
            )}

            <DateRangeFilter
              label="Admissão:"
              from={dateFrom}
              to={dateTo}
              onFromChange={setDateFrom}
              onToChange={setDateTo}
              onClear={() => {
                setDateFrom('');
                setDateTo('');
              }}
            />
          </div>

          {hasActiveFilters && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {filteredEmployees.length} de {rosterEmployees.length}
              </span>
              <button
                type="button"
                onClick={clearEmployeeFilters}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-md hover:bg-slate-100 transition-colors"
              >
                Limpar filtros
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="px-6 py-14 text-center max-w-md mx-auto">
            <Users className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-900">
              {rosterTab === 'cessados'
                ? 'Sem trabalhadores cessados'
                : rosterEmployees.length === 0
                  ? dict.employees.emptyTitle
                  : dict.employees.emptyFilteredTitle}
            </h3>
            <p className="text-sm text-slate-500 mt-1 mb-5">
              {rosterTab === 'cessados'
                ? 'Quando um trabalhador for eliminado ou cessado com justificação, permanecerá neste separador com todo o histórico intacto.'
                : rosterEmployees.length === 0
                  ? dict.employees.emptySub
                  : dict.employees.emptyFilteredSub}
            </p>
            {rosterTab === 'active' && employees.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  {dict.employees.addEmployee}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkOpen(true)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  {dict.employees.importExcelCsv}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSeedDemoEmployees}
                  className="px-4 py-2 text-sm font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  {dict.employees.loadDemo}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <SortableTh
                    label={dict.employees.colMec}
                    sortKey="mec"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.employees.colWorker}
                    sortKey="name"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label={dict.employees.colRoleDept}
                    sortKey="dept"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label={dict.employees.colAdmission}
                    sortKey="admission"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.employees.colContact}
                    sortKey="contact"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.employees.colHistory}
                    sortKey="history"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Portal"
                    sortKey="portal"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.common.status}
                    sortKey="status"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <th className="py-3 px-4 text-right whitespace-nowrap">{dict.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginatedEmployees.map((emp) => {
                  const empWarnCount = warningCountByEmployee.get(emp.id) || 0;
                  const empPdCount = processCountByEmployee.get(emp.id) || 0;
                  const empPortal = portalByEmployeeId.get(emp.id) || null;
                  const empDirectReports = directReportsByManagerId.get(emp.id) || [];
                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                        {emp.mecNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedEmployee(emp)}
                            className="font-medium text-slate-900 hover:text-blue-900 text-left"
                          >
                            {emp.fullName}
                          </button>
                          {emp.isAdminWorker && (
                            <span
                              title="Administrador da empresa (tarefas sincronizadas Admin ↔ Portal)"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-900 border border-blue-200 rounded-md whitespace-nowrap"
                            >
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                              Admin
                            </span>
                          )}
                          {emp.isTeamManager && (
                            <span
                              title={`Gestor de Equipa com ${empDirectReports.length} subordinado(s)`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-md whitespace-nowrap"
                            >
                              <UserCheck className="w-3 h-3 shrink-0" />
                              Gestor{empDirectReports.length > 0 ? ` · ${empDirectReports.length}` : ''}
                            </span>
                          )}
                          {emp.hasSalesTarget && emp.status !== 'Cessado' && (
                            <span
                              title={`Sujeito a Metas de Venda (${emp.salesTargetCurrency || 'AOA'})`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md whitespace-nowrap"
                            >
                              <Target className="w-3 h-3 shrink-0" />
                              Metas ({emp.salesTargetCurrency || 'AOA'})
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {tEnum(language, 'maritalStatus', emp.maritalStatus)} ·{' '}
                          {tEnum(language, 'contractType', emp.contractType)}
                          {emp.supervisor ? ` · Sup.: ${emp.supervisor}` : ''}
                        </p>
                        {emp.status === 'Cessado' && (
                          <div className="mt-1.5 px-2 py-1 rounded-md bg-rose-50/80 border border-rose-200/80 text-[11px] text-rose-900">
                            <span className="font-semibold">Motivo da Cessação:</span>{' '}
                            {emp.cessationReason || 'Cessação registada sem observação adicional'}
                            {emp.cessatedAtIso && (
                              <span className="text-rose-700">
                                {' '}
                                · {formatDatePt(emp.cessatedAtIso.slice(0, 10))}
                                {emp.cessatedByName ? ` (${emp.cessatedByName})` : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-800">{emp.role || '—'}</p>
                        <p className="text-xs text-slate-500">{emp.department || '—'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDatePt(emp.admissionDate)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        <p className="font-mono tabular-nums">{emp.phone || '—'}</p>
                        {emp.email && <p className="text-slate-400 truncate max-w-[160px]">{emp.email}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {empWarnCount === 0 && empPdCount === 0 ? (
                          <span className="text-slate-400">{dict.employees.noRecords}</span>
                        ) : (
                          <span>
                            {empWarnCount} Adv · {empPdCount} PD
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setCredentialTarget({ employee: emp })}
                          className={`inline-flex items-center gap-1 font-medium hover:underline ${
                            empPortal
                              ? empPortal.active
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                              : 'text-blue-900'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {empPortal
                            ? empPortal.active
                              ? 'Activo'
                              : 'Suspenso'
                            : 'Gerar'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            emp.status === 'Ativo'
                              ? 'text-emerald-700'
                              : emp.status === 'Suspenso'
                              ? 'text-amber-700'
                              : 'text-rose-700 font-semibold'
                          }
                        >
                          {tEnum(language, 'employeeStatus', emp.status)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {emp.status === 'Cessado' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReactivateError(null);
                                setReactivatePortal(true);
                                setReactivateTarget(emp);
                              }}
                              title="Reactivar / Readmitir Trabalhador"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reactivar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCredentialTarget({ employee: emp })}
                              title="Credencial do Portal do Trabalhador"
                              className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                            >
                              <KeyRound className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedEmployee(emp)}
                            title={dict.common.view}
                            className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(emp)}
                            title={dict.common.edit}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canPermanentlyDelete && emp.status !== 'Cessado' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setCessationReasonInput(emp.cessationReason || '');
                                setDeleteTarget(emp);
                              }}
                              title="Cessar / Eliminar do Quadro Activo"
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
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
          totalItems={filteredEmployees.length}
          currentPage={safeEmpPage}
          pageSize={empPageSize}
          onPageChange={setEmpPage}
          onPageSizeChange={setEmpPageSize}
          pageSizeOptions={[25, 50, 100, 200]}
          itemLabel="trabalhadores"
          loadedDbCount={employees.length}
          canLoadMoreDb={Boolean(canLoadMore && onLoadMore)}
          onLoadMoreDb={onLoadMore}
          loadMoreDbLabel="Carregar mais trabalhadores (+500)"
        />
      </div>

      {/* Modal: Create / Edit Employee */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? dict.employees.modalEditTitle : dict.employees.modalCreateTitle}
        subtitle={dict.employees.modalSubtitle}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              form="employee-form"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {saving
                ? dict.common.saving
                : editingId
                ? dict.employees.saveChanges
                : dict.employees.registerEmployee}
            </button>
          </>
        }
      >
        <form id="employee-form" onSubmit={handleSaveEmployee} className="space-y-6">
          {formError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div>
            <h3 className="text-xs font-semibold text-slate-500 mb-3 pb-1.5 border-b border-slate-100">
              {dict.employees.secIdentification}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblMec}
                </label>
                <input
                  type="text"
                  required
                  value={form.mecNumber}
                  onChange={(e) => setForm({ ...form, mecNumber: e.target.value })}
                  placeholder="MEC-1042"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblFullName}
                </label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblAdmission}
                </label>
                <input
                  type="date"
                  value={form.admissionDate}
                  onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblRole}
                </label>
                <input
                  type="text"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblCategory}
                </label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblDepartment}
                </label>
                <input
                  type="text"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblContractType}
                </label>
                <select
                  value={form.contractType}
                  onChange={(e) =>
                    setForm({ ...form, contractType: e.target.value as ContractType })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {CONTRACT_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {tEnum(language, 'contractType', ct)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblStatus}
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {EMPLOYEE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {tEnum(language, 'employeeStatus', st)}
                    </option>
                  ))}
                </select>
              </div>
              {form.status === 'Cessado' && (
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-rose-800 mb-1">
                    Motivo da Cessação / Justificação *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={1000}
                    value={form.cessationReason || ''}
                    onChange={(e) => setForm({ ...form, cessationReason: e.target.value })}
                    placeholder="Ex.: Despedimento disciplinar, rescisão por mútuo acordo, termo de contrato..."
                    className="w-full px-3 py-2 text-sm border border-rose-300 bg-rose-50/40 rounded-lg focus:outline-none focus:border-rose-700"
                  />
                </div>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-500 mb-3 pb-1.5 border-b border-slate-100">
              {dict.employees.secPersonal}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Data de Nascimento
                </label>
                <input
                  type="date"
                  value={form.birthDate || ''}
                  onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblMaritalStatus}
                </label>
                <select
                  value={form.maritalStatus}
                  onChange={(e) =>
                    setForm({ ...form, maritalStatus: e.target.value as MaritalStatus })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {MARITAL_STATUSES.map((ms) => (
                    <option key={ms} value={ms}>
                      {tEnum(language, 'maritalStatus', ms)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblPhone}
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+244 923 000 000"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblEmail}
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblBi}
                </label>
                <input
                  type="text"
                  value={form.biNumber}
                  onChange={(e) => setForm({ ...form, biNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblNif}
                </label>
                <input
                  type="text"
                  value={form.nif}
                  onChange={(e) => setForm({ ...form, nif: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblInss}
                </label>
                <input
                  type="text"
                  value={form.inssNumber}
                  onChange={(e) => setForm({ ...form, inssNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblWorkLocation}
                </label>
                <input
                  type="text"
                  value={form.workLocation}
                  onChange={(e) => setForm({ ...form, workLocation: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblSupervisor}
                </label>
                <select
                  value={form.supervisorId || ''}
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    if (!selectedId) {
                      setForm({ ...form, supervisorId: '', supervisor: '' });
                      return;
                    }
                    const mgr = selectableSupervisors.find((m) => m.id === selectedId);
                    setForm({
                      ...form,
                      supervisorId: selectedId,
                      supervisor: mgr ? mgr.fullName : '',
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  <option value="">— Sem Superior Hierárquico —</option>
                  {selectableSupervisors.map((mgr) => (
                    <option key={mgr.id} value={mgr.id}>
                      {mgr.fullName} ({mgr.mecNumber}){mgr.department ? ` · ${mgr.department}` : ''}
                    </option>
                  ))}
                </select>
                {selectableSupervisors.length === 0 && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Nenhum trabalhador está definido como Gestor de Equipa. Active a opção abaixo na
                    ficha do respectivo líder.
                  </p>
                )}
                {!form.supervisorId && form.supervisor.trim() !== '' && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Registo anterior em texto livre: «{form.supervisor}». Seleccione um Gestor de
                    Equipa da lista para vincular à gestão de equipa.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblBaseSalary}
                </label>
                <NumericInput
                  min={0}
                  allowDecimals
                  emptyWhenZero
                  value={form.baseSalary}
                  onValueChange={(next) => setForm({ ...form, baseSalary: Math.max(0, next) })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblAddress}
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>

              {/* Perfis de Acesso & Responsabilidade (Admin & Gestor de Equipa) */}
              <div className="sm:col-span-3 space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Perfis de Acesso &amp; Responsabilidade
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Admin Worker Option */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                      form.isAdminWorker && form.status !== 'Cessado'
                        ? 'border-blue-900/40 bg-blue-50/50'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.isAdminWorker)}
                        disabled={form.status === 'Cessado'}
                        onChange={(e) => setForm({ ...form, isAdminWorker: e.target.checked })}
                        className="mt-0.5 rounded border-blue-300 text-blue-900 focus:ring-blue-900 disabled:opacity-50"
                      />
                      <span className="text-xs text-slate-700 leading-relaxed">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-900" />
                          Definir como Administrador
                        </span>
                        <span className="block text-slate-600 mt-0.5">
                          Assinala este trabalhador como Administrador da empresa. As suas tarefas e
                          estado ficam sincronizados entre o <strong>Ambiente Admin</strong> e o seu{' '}
                          <strong>Portal do Trabalhador</strong>.
                        </span>
                      </span>
                    </label>
                    {form.isAdminWorker && form.status !== 'Cessado' && (() => {
                      const fEmail = (form.email || '').trim().toLowerCase();
                      const uEmail = (currentUserEmail || '').trim().toLowerCase();
                      const matchedTeam = fEmail
                        ? teamMembers.find((m) => m.email.trim().toLowerCase() === fEmail && m.active !== false)
                        : undefined;
                      if (fEmail && uEmail && fEmail === uEmail && isAdmin) {
                        return (
                          <div className="rounded-lg px-3 py-1.5 text-[11px] bg-white border border-blue-200 text-blue-950">
                            Vinculado à sua conta titular <strong>({uEmail})</strong>.
                          </div>
                        );
                      }
                      if (matchedTeam) {
                        return (
                          <div className="rounded-lg px-3 py-1.5 text-[11px] bg-white border border-blue-200 text-blue-950">
                            Acesso ao Ambiente Admin activo na equipa ({matchedTeam.role === 'admin' ? 'Administrador' : matchedTeam.role === 'membro' ? 'Membro de Equipa' : 'Instrutor'}).
                          </div>
                        );
                      }
                      return (
                        <div className="rounded-lg px-3 py-1.5 text-[11px] bg-white border border-slate-200 text-slate-600">
                          Para outro colaborador aceder também com conta própria ao Ambiente Admin,
                          adicione-o em <strong>Atribuição &amp; Follow-Up → Equipa &amp; Instrutores</strong>.
                        </div>
                      );
                    })()}
                  </div>

                  {/* Team Manager Option */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                      form.isTeamManager && form.status !== 'Cessado'
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.isTeamManager)}
                        disabled={form.status === 'Cessado'}
                        onChange={(e) => setForm({ ...form, isTeamManager: e.target.checked })}
                        className="mt-0.5 rounded border-indigo-300 text-indigo-700 focus:ring-indigo-700 disabled:opacity-50"
                      />
                      <span className="text-xs text-slate-700 leading-relaxed">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                          <UserCheck className="w-3.5 h-3.5 text-indigo-700" />
                          Definir como Gestor de Equipa
                        </span>
                        <span className="block text-slate-600 mt-0.5">
                          Disponibiliza na lista «Superior Hierárquico» dos colegas e activa o menu{' '}
                          <strong>«Equipa»</strong> no Portal do Trabalhador para gerir e avaliar
                          subordinados.
                        </span>
                      </span>
                    </label>

                    {editingId && editingEmployeeDirectReports.length > 0 && (
                      <div
                        className={`rounded-lg px-3 py-2 text-[11px] border ${
                          form.isTeamManager && form.status !== 'Cessado'
                            ? 'bg-white border-indigo-200 text-indigo-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {form.isTeamManager && form.status !== 'Cessado' ? (
                          <span>
                            Este gestor lidera actualmente{' '}
                            <strong>{editingEmployeeDirectReports.length} membro(s)</strong> directo(s).
                          </span>
                        ) : (
                          <span>
                            <strong>Atenção:</strong> Este trabalhador lidera{' '}
                            <strong>{editingEmployeeDirectReports.length} membro(s)</strong>. Ao
                            guardar sem Gestor de Equipa, o vínculo hierárquico será removido.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Sales Target Option */}
                <div
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                    form.hasSalesTarget && form.status !== 'Cessado'
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="flex items-start gap-2.5 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={Boolean(form.hasSalesTarget)}
                        disabled={form.status === 'Cessado'}
                        onChange={(e) => setForm({ ...form, hasSalesTarget: e.target.checked })}
                        className="mt-0.5 rounded border-emerald-300 text-emerald-700 focus:ring-emerald-700 disabled:opacity-50"
                      />
                      <span className="text-xs text-slate-700 leading-relaxed">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                          <Target className="w-3.5 h-3.5 text-emerald-700" />
                          Sujeito a Metas de Venda Periódicas
                        </span>
                        <span className="block text-slate-600 mt-0.5">
                          Habilita o seu Superior Hierárquico e os RH a definirem metas comerciais
                          periódicas e a avaliarem os resultados obtidos com impacto directo na{' '}
                          <strong>Gamificação</strong>.
                        </span>
                      </span>
                    </label>

                    {form.hasSalesTarget && form.status !== 'Cessado' && (
                      <div className="shrink-0 sm:w-44">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Moeda das Metas
                        </label>
                        <select
                          value={form.salesTargetCurrency || 'AOA'}
                          onChange={(e) =>
                            setForm({ ...form, salesTargetCurrency: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-medium border border-emerald-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                        >
                          <option value="AOA">AOA — Kwanza</option>
                          <option value="USD">USD — Dólar</option>
                          <option value="EUR">EUR — Euro</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.employees.lblNotes}
                </label>
                <RichTextTextarea
                  variant="compact"
                  rows={3}
                  language={language}
                  value={form.notes}
                  onChange={(nextVal) => setForm({ ...form, notes: nextVal })}
                />
              </div>
              {!editingId && (
                <div className="sm:col-span-3 pt-2 border-t border-slate-100">
                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoGenerateCredential}
                      onChange={(e) => setAutoGenerateCredential(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      <strong className="text-slate-900">
                        Gerar automaticamente credencial do Portal do Trabalhador (Nº MEC + Senha)
                      </strong>
                      <br />
                      Após registar o trabalhador, será exibido o cartão com a senha temporária e o
                      link <span className="font-mono">{officialWorkerUrl}</span> pronto para enviar
                      por Gmail ou imprimir para entrega presencial.
                    </span>
                  </label>
                </div>
              )}
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal: Employee Sheet ("Ficha do Trabalhador") */}
      <Modal
        open={Boolean(selectedEmployee)}
        onClose={() => setSelectedEmployee(null)}
        title={
          selectedEmployee
            ? `${dict.employees.sheetTitlePrefix} — ${selectedEmployee.fullName}`
            : ''
        }
        subtitle={
          selectedEmployee
            ? `${selectedEmployee.mecNumber} · ${selectedEmployee.role || '—'} · ${selectedEmployee.department || '—'}`
            : ''
        }
        size="xl"
        footer={
          selectedEmployee ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedEmployee.id;
                    setSelectedEmployee(null);
                    onStartWarningForEmployee(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-700" />
                  {dict.employees.newWarningAction}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedEmployee.id;
                    setSelectedEmployee(null);
                    onStartProcessForEmployee(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Scale className="w-3.5 h-3.5" />
                  {dict.employees.startPdAction}
                </button>
                {onStartSettlementForEmployee && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedEmployee.id;
                      setSelectedEmployee(null);
                      onStartSettlementForEmployee(id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                    {dict.nav.fecho_contas}
                  </button>
                )}
                {onStartDocumentForEmployee && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedEmployee.id;
                      setSelectedEmployee(null);
                      onStartDocumentForEmployee(id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-900" />
                    {dict.nav.documentos}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedEmployee;
                    setSelectedEmployee(null);
                    setCredentialTarget({ employee: target });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Credencial Portal
                </button>
                {selectedEmployee.status === 'Cessado' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedEmployee;
                      setReactivateError(null);
                      setReactivatePortal(true);
                      setReactivateTarget(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reactivar / Readmitir
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {dict.common.close}
              </button>
            </div>
          ) : null
        }
      >
        {selectedEmployee && (
          <div className="space-y-6">
            {selectedEmployee.status === 'Cessado' && (
              <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-900 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <UserMinus className="w-4 h-4 text-rose-700 shrink-0" />
                  Trabalhador Cessado (Dados e Histórico Preservados)
                </p>
                <p>
                  <strong>Motivo:</strong>{' '}
                  {selectedEmployee.cessationReason || 'Não especificado'}
                </p>
                {selectedEmployee.cessatedAtIso && (
                  <p className="text-[11px] text-rose-700">
                    Registado em {formatDatePt(selectedEmployee.cessatedAtIso.slice(0, 10))}
                    {selectedEmployee.cessatedByName ? ` por ${selectedEmployee.cessatedByName}` : ''}
                  </p>
                )}
              </div>
            )}
            {selectedEmployee.status !== 'Cessado' && selectedEmployee.reactivatedAtIso && (
              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
                <strong>Reactivado / Readmitido em:</strong>{' '}
                {formatDatePt(selectedEmployee.reactivatedAtIso.slice(0, 10))}
                {selectedEmployee.reactivatedByName ? ` por ${selectedEmployee.reactivatedByName}` : ''}
                {selectedEmployee.cessationReason ? ` (Cessação anterior: ${selectedEmployee.cessationReason})` : ''}
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-200 text-sm">
              <div>
                <p className="text-xs text-slate-500">{dict.employees.colMec}</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {selectedEmployee.mecNumber}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.employees.lblAdmission}</p>
                <p className="font-mono text-slate-900 mt-0.5 tabular-nums">
                  {formatDatePt(selectedEmployee.admissionDate)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Data de Nascimento</p>
                <p className="font-mono text-slate-900 mt-0.5 tabular-nums">
                  {selectedEmployee.birthDate ? formatDatePt(selectedEmployee.birthDate) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.employees.lblBaseSalary}</p>
                <p className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
                  {formatCurrencyAOA(selectedEmployee.baseSalary)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.common.status}</p>
                <p
                  className={`font-medium mt-0.5 ${
                    selectedEmployee.status === 'Ativo'
                      ? 'text-emerald-700'
                      : selectedEmployee.status === 'Suspenso'
                      ? 'text-amber-700'
                      : 'text-slate-600'
                  }`}
                >
                  {tEnum(language, 'employeeStatus', selectedEmployee.status)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.employees.lblMaritalStatus}</p>
                <p className="text-slate-800 mt-0.5">
                  {tEnum(language, 'maritalStatus', selectedEmployee.maritalStatus)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.employees.lblContractType}</p>
                <p className="text-slate-800 mt-0.5">
                  {tEnum(language, 'contractType', selectedEmployee.contractType)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.common.phone}</p>
                <p className="font-mono text-slate-800 mt-0.5 tabular-nums">
                  {selectedEmployee.phone || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.common.email}</p>
                <p className="text-slate-800 mt-0.5 truncate">{selectedEmployee.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">
                  {dict.employees.lblBi} / {dict.employees.lblNif}
                </p>
                <p className="font-mono text-xs text-slate-800 mt-0.5 tabular-nums">
                  {selectedEmployee.biNumber || '—'} / {selectedEmployee.nif || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.employees.lblInss}</p>
                <p className="font-mono text-xs text-slate-800 mt-0.5 tabular-nums">
                  {selectedEmployee.inssNumber || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.employees.lblWorkLocation}</p>
                <p className="text-slate-800 mt-0.5">{selectedEmployee.workLocation || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{dict.employees.lblSupervisor}</p>
                <p className="text-slate-800 mt-0.5">{selectedEmployee.supervisor || '—'}</p>
              </div>
              <div className="col-span-2 sm:col-span-4">
                <p className="text-xs text-slate-500">Perfis na Empresa</p>
                {selectedEmployee.isAdminWorker ||
                selectedEmployee.isTeamManager ||
                (selectedEmployee.hasSalesTarget && selectedEmployee.status !== 'Cessado') ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {selectedEmployee.isAdminWorker && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-blue-50 text-blue-900 border border-blue-200 rounded-lg">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Administrador da Empresa
                      </span>
                    )}
                    {selectedEmployee.isTeamManager && (
                      <>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-lg">
                          <UserCheck className="w-3.5 h-3.5" />
                          Gestor de Equipa Activo
                        </span>
                        <span className="text-xs text-slate-600">
                          {(directReportsByManagerId.get(selectedEmployee.id) || []).length === 0
                            ? 'Sem subordinados vinculados ainda.'
                            : `${(directReportsByManagerId.get(selectedEmployee.id) || []).length} membro(s) na equipa: ${(
                                directReportsByManagerId.get(selectedEmployee.id) || []
                              )
                                .slice(0, 5)
                                .map((m) => m.fullName)
                                .join(', ')}${
                                (directReportsByManagerId.get(selectedEmployee.id) || []).length > 5
                                  ? ` +${(directReportsByManagerId.get(selectedEmployee.id) || []).length - 5}`
                                  : ''
                              }`}
                        </span>
                      </>
                    )}
                    {selectedEmployee.hasSalesTarget && selectedEmployee.status !== 'Cessado' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg">
                        <Target className="w-3.5 h-3.5" />
                        Sujeito a Metas de Venda ({selectedEmployee.salesTargetCurrency || 'AOA'})
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-600 text-xs mt-0.5">Colaborador (sem perfil administrativo ou de gestão)</p>
                )}
              </div>
              <div className="col-span-2 sm:col-span-4">
                <p className="text-xs text-slate-500">{dict.employees.lblAddress}</p>
                <p className="text-slate-800 mt-0.5">{selectedEmployee.address || '—'}</p>
              </div>
              {selectedEmployee.notes && (
                <div className="col-span-2 sm:col-span-4">
                  <p className="text-xs text-slate-500">{dict.employees.lblNotes}</p>
                  <p className="text-slate-700 mt-0.5 text-xs">{selectedEmployee.notes}</p>
                </div>
              )}
            </div>

            {/* Gamification Disciplinary Standing Strip (Aligned with Portal Gamification Engine) */}
            {(() => {
              const standing = computeEmployeeDisciplinaryStanding(
                selectedEmployee,
                selectedWarnings,
                selectedProcesses
              );
              const badgeCls =
                standing.tone === 'emerald'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : standing.tone === 'amber'
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : standing.tone === 'orange'
                      ? 'bg-orange-50 border-orange-200 text-orange-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800';
              return (
                <div
                  className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${badgeCls}`}
                >
                  <div>
                    <p className="font-semibold">
                      Índice Disciplinar (Gamificação): {standing.label}
                    </p>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      {standing.isClean
                        ? 'Sem advertências válidas nem processos sancionados — elegível para Ouro e Diamante.'
                        : `${standing.warningsCount} advertência(s) válida(s) (−${standing.warningsPenalty} pts) · ${standing.processesCount} processo(s) activo(s)/sancionado(s) (−${standing.processesPenalty} pts) · Teto interacção: ${standing.interactionCap}/35 pts.`}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-sm tabular-nums">
                    {standing.disciplineScore}/65 pts
                  </span>
                </div>
              );
            })()}

            {/* Disciplinary History */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 mb-3">
                  {dict.warnings.title} ({selectedWarnings.length})
                </h4>
                {selectedWarnings.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 border-t border-slate-100">
                    {dict.employees.noRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border-t border-slate-100">
                    {selectedWarnings.map((w) => (
                      <div key={w.id} className="py-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-slate-800">{w.code}</span>
                          <span className="text-slate-500 tabular-nums">
                            {formatDatePt(w.issuedDate || w.infractionDate)}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-900 mt-0.5">{w.templateType}</p>
                        <p className="text-xs text-slate-500">
                          {tEnum(language, 'warningSeverity', w.severity)} ·{' '}
                          {tEnum(language, 'warningStatus', w.status)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-sm font-semibold text-slate-900 mb-3">
                  {dict.processes.title} ({selectedProcesses.length})
                </h4>
                {selectedProcesses.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 border-t border-slate-100">
                    {dict.employees.noRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border-t border-slate-100">
                    {selectedProcesses.map((p) => (
                      <div key={p.id} className="py-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-slate-800">{p.code}</span>
                          <span className="text-slate-500 tabular-nums">
                            {formatDatePt(p.infractionDate)}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-900 mt-0.5">
                          {p.infractionCategory}
                        </p>
                        <p className="text-xs text-slate-500">
                          {p.currentPhase === 'concluido'
                            ? dict.processes.concludedPhase
                            : dict.processes.phases[p.currentPhase].short}{' '}
                          · {tEnum(language, 'pdStatus', p.status)}
                          {p.finalMeasure ? ` · ${p.finalMeasure}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Anexar Documento / Anexos da Ficha do Trabalhador (JPG, PNG, PDF) */}
            <div className="border-t border-slate-200 pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Paperclip className="w-4 h-4 text-blue-900" />
                    Anexar Documento / Anexos da Ficha ({employeeAttachments.length})
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Carregue ficheiros JPG, PNG ou PDF ou encaminhe documentos recebidos em «Documentos Pessoais» directamente para esta área.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttError('');
                    setAttFormOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {attFormOpen ? 'Fechar Carregamento' : 'Anexar Documento'}
                </button>
              </div>

              {attError && (
                <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{attError}</span>
                </div>
              )}

              {attFormOpen && (
                <form
                  onSubmit={handleSaveAttachment}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Título do Documento *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={160}
                        value={attTitle}
                        onChange={(e) => setAttTitle(e.target.value)}
                        placeholder="Ex.: Cópia do BI / Contrato Assinado / Certificado"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Categoria
                      </label>
                      <select
                        value={attCategory}
                        onChange={(e) => setAttCategory(e.target.value as EmployeeAttachmentCategory)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                      >
                        {Object.entries(EMPLOYEE_ATTACHMENT_CATEGORY_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Ficheiro (JPG, PNG ou PDF) *
                      </label>
                      <input
                        ref={attFileInputRef}
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                        onChange={(e) => {
                          void handleSelectAttachmentFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => attFileInputRef.current?.click()}
                        className="w-full px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-dashed border-slate-300 hover:border-blue-900 rounded-lg flex items-center justify-center gap-2 transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5 text-blue-900" />
                        {attPreparedFile
                          ? `${attPreparedFile.fileName} (${Math.max(1, Math.round(attPreparedFile.sizeBytes / 1024))} KB)`
                          : 'Seleccionar JPG, PNG ou PDF'}
                      </button>
                      <p className="text-[11px] text-slate-500 mt-1">
                        PDF até 380 KB; imagens JPG/PNG optimizadas automaticamente.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Notas / Referência (opcional)
                      </label>
                      <input
                        type="text"
                        maxLength={500}
                        value={attNotes}
                        onChange={(e) => setAttNotes(e.target.value)}
                        placeholder="Ex.: Validade, observações internas ou resumo..."
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={attUploading}
                      onClick={() => {
                        setAttFormOpen(false);
                        setAttPreparedFile(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={attUploading || !attPreparedFile}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                    >
                      {attUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      {attUploading ? 'A guardar...' : 'Guardar na Ficha'}
                    </button>
                  </div>
                </form>
              )}

              {attachmentsLoading ? (
                <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  A carregar anexos da ficha...
                </div>
              ) : employeeAttachments.length === 0 ? (
                <div className="py-6 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60">
                  <p className="text-xs text-slate-500">
                    Ainda não existem anexos arquivados nesta ficha. Carregue JPG, PNG ou PDF acima ou encaminhe documentos pessoais do portal.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white overflow-hidden">
                  {employeeAttachments.map((att) => {
                    const isPdf = att.fileMime === 'application/pdf';
                    return (
                      <div
                        key={att.id}
                        className="p-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {isPdf ? (
                            <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 overflow-hidden flex items-center justify-center shrink-0">
                              {att.fileDataUrl ? (
                                <img
                                  src={att.fileDataUrl}
                                  alt={att.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <FileImage className="w-4 h-4 text-blue-800" />
                              )}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {att.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {EMPLOYEE_ATTACHMENT_CATEGORY_LABELS[att.category] || 'Anexo'} ·{' '}
                              <span className="font-mono">{att.fileName}</span> ·{' '}
                              <span className="font-mono tabular-nums">
                                {Math.max(1, Math.round((att.fileSizeBytes || 0) / 1024))} KB
                              </span>
                            </p>
                            <p className="text-[10.5px] text-slate-400">
                              {att.sourceType === 'worker_personal_doc'
                                ? 'Encaminhado dos Doc. Pessoais'
                                : 'Carregado na Ficha'}{' '}
                              · {formatDatePt(att.uploadedAtIso.slice(0, 10))} · {att.uploadedByName}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewAttachment(att)}
                            title="Pré-visualizar"
                            className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-slate-100 rounded-md border border-slate-200 bg-white"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerDataUrlDownload(att.fileDataUrl, att.fileName)}
                            title="Descarregar"
                            className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-slate-100 rounded-md border border-slate-200 bg-white"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteAttachmentTarget(att)}
                            title="Apagar anexo"
                            className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-md border border-slate-200 bg-white"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Preview Employee Attachment */}
      <Modal
        open={Boolean(previewAttachment)}
        onClose={() => setPreviewAttachment(null)}
        title={previewAttachment?.title || 'Anexo da Ficha'}
        subtitle={
          previewAttachment
            ? `${EMPLOYEE_ATTACHMENT_CATEGORY_LABELS[previewAttachment.category]} · ${previewAttachment.fileName}`
            : ''
        }
        size="xl"
        footer={
          previewAttachment ? (
            <>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDataUrlDownload(previewAttachment.fileDataUrl, previewAttachment.fileName)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Descarregar
              </button>
            </>
          ) : null
        }
      >
        {previewAttachment && (
          <div className="space-y-3">
            {previewAttachment.notes && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {previewAttachment.notes}
              </p>
            )}
            {previewAttachment.fileMime === 'application/pdf' ? (
              <PdfDocumentPreview
                url={previewAttachment.fileDataUrl}
                fileName={previewAttachment.fileName}
                defaultExpanded
                heightClass="h-[520px]"
              />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex justify-center">
                <img
                  src={previewAttachment.fileDataUrl}
                  alt={previewAttachment.title}
                  className="max-h-[65vh] rounded-lg object-contain"
                />
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmActionModal
        open={Boolean(deleteAttachmentTarget)}
        onClose={() => {
          if (!deletingAttachment) setDeleteAttachmentTarget(null);
        }}
        onConfirm={() => void handleConfirmDeleteAttachment()}
        title="Apagar Anexo da Ficha"
        message={`Confirma a eliminação de "${deleteAttachmentTarget?.title || ''}"?`}
        detail={deleteAttachmentTarget?.fileName}
        confirmLabel="Confirmar"
        busy={deletingAttachment}
      />

      {/* Modal: Bulk Upload with Built-In Template Download */}
      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title={dict.employees.bulkTitle}
        subtitle={dict.employees.bulkSubtitle}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={bulkRows.length === 0 || bulkImporting}
              onClick={handleConfirmBulkImport}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {bulkImporting
                ? dict.employees.importing
                : `${dict.employees.confirmImport} (${bulkRows.length})`}
            </button>
          </>
        }
      >
        <div className="space-y-6">
          {/* Step 1: Download Built-in Template */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  {dict.employees.bulkStep1}
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">{dict.employees.bulkSubtitle}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={downloadExcelTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {dict.employees.downloadExcelTemplate}
              </button>
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {dict.employees.downloadCsvTemplate}
              </button>
            </div>
          </div>

          {/* Step 2: Upload Filled File */}
          <div>
            <h4 className="text-sm font-semibold text-slate-900 mb-2">
              {dict.employees.bulkStep2}
            </h4>
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setBulkDragging(true);
              }}
              onDragLeave={() => setBulkDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setBulkDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void processBulkFile(dropped);
              }}
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                bulkDragging
                  ? 'border-blue-900 bg-blue-50/50'
                  : 'border-slate-300 hover:border-blue-900 bg-white'
              }`}
            >
              <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">{dict.employees.selectFile}</p>
              <p className="text-xs text-slate-500 mt-1">.xlsx · .xls · .csv (max 200)</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleBulkFileParse}
              />
            </div>
          </div>

          {bulkErrors.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
              {bulkErrors.slice(0, 6).map((err, i) => (
                <p key={i}>{err}</p>
              ))}
              {bulkErrors.length > 6 && (
                <p className="font-medium">+{bulkErrors.length - 6} avisos adicionais.</p>
              )}
            </div>
          )}

          {bulkRows.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-emerald-800 mb-2">
                {dict.employees.confirmImport} ({bulkRows.length})
              </p>
              <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-60">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 px-3">{dict.employees.colMec}</th>
                      <th className="py-2 px-3">{dict.employees.colWorker}</th>
                      <th className="py-2 px-3">{dict.common.role}</th>
                      <th className="py-2 px-3">{dict.common.department}</th>
                      <th className="py-2 px-3">{dict.employees.colAdmission}</th>
                      <th className="py-2 px-3">{dict.common.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkRows.slice(0, 20).map((r, i) => (
                      <tr key={i}>
                        <td className="py-2 px-3 font-mono">{r.mecNumber}</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{r.fullName}</td>
                        <td className="py-2 px-3">{r.role || '—'}</td>
                        <td className="py-2 px-3">{r.department || '—'}</td>
                        <td className="py-2 px-3 font-mono">{r.admissionDate || '—'}</td>
                        <td className="py-2 px-3">{tEnum(language, 'employeeStatus', r.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Justified Cessation Modal (Never hard-delete employee history) */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (deleting) return;
          setDeleteError(null);
          setCessationReasonInput('');
          setDeleteTarget(null);
        }}
        title="Eliminar / Cessar Trabalhador"
        subtitle="O trabalhador sai do quadro activo e passa para «Cessados» com dados e histórico preservados."
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => {
                setDeleteError(null);
                setCessationReasonInput('');
                setDeleteTarget(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deleting || cessationReasonInput.trim().length < 5}
              onClick={handleCessateEmployee}
              className="px-4 py-2 text-sm font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
            >
              {deleting ? dict.common.saving : 'Confirmar Cessação'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{deleteError}</span>
            </div>
          )}
          <p className="text-sm text-slate-600">
            Pretende retirar{' '}
            <strong className="text-slate-900">{deleteTarget?.fullName}</strong> (
            <span className="font-mono">{deleteTarget?.mecNumber}</span>) dos trabalhadores activos?
            O acesso ao Portal do Trabalhador será suspenso e todo o histórico permanecerá em{' '}
            <strong>«Cessados»</strong>.
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Justificação / Motivo da Cessação *
            </label>
            <textarea
              rows={3}
              required
              maxLength={1000}
              value={cessationReasonInput}
              onChange={(e) => setCessationReasonInput(e.target.value)}
              placeholder="Indique obrigatoriamente o motivo (ex.: rescisão por acordo, despedimento, caducidade de contrato, reforma)..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-700"
            />
          </div>
        </div>
      </Modal>

      {/* Reactivation / Readmission Modal */}
      <Modal
        open={Boolean(reactivateTarget)}
        onClose={() => {
          if (reactivating) return;
          setReactivateError(null);
          setReactivateTarget(null);
        }}
        title="Reactivar / Readmitir Trabalhador"
        subtitle="O trabalhador regressará ao Quadro Activo com todos os documentos e registos preservados."
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={reactivating}
              onClick={() => {
                setReactivateError(null);
                setReactivateTarget(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={reactivating}
              onClick={handleReactivateEmployee}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
            >
              {reactivating ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
              {reactivating ? 'A reactivar...' : 'Confirmar Reactivação'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {reactivateError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{reactivateError}</span>
            </div>
          )}
          <p className="text-sm text-slate-600">
            Confirma a reactivação/readmissão de{' '}
            <strong className="text-slate-900">{reactivateTarget?.fullName}</strong> (
            <span className="font-mono">{reactivateTarget?.mecNumber}</span>)?
          </p>
          {reactivateTarget?.cessationReason && (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <span className="font-semibold">Motivo da cessação anterior:</span>{' '}
              {reactivateTarget.cessationReason}
            </div>
          )}
          {reactivateTarget && portalByEmployeeId.has(reactivateTarget.id) && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={reactivatePortal}
                onChange={(e) => setReactivatePortal(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              Reactivar também o acesso ao Portal do Trabalhador
            </label>
          )}
        </div>
      </Modal>

      <EmployeeBulkMergeUpdateModal
        open={bulkUpdateOpen}
        onClose={() => setBulkUpdateOpen(false)}
        employees={nonCessatedEmployees}
        filteredEmployees={filteredEmployees}
        onSuccessMessage={(msg) => setPageSuccess(msg)}
      />

      <EmployeeDeleteAllModal
        open={deleteAllOpen}
        onClose={() => setDeleteAllOpen(false)}
        employees={nonCessatedEmployees}
        workerPortals={workerPortals}
        currentUserName={currentUserName}
        currentUserEmail={currentUserEmail}
        onSuccessMessage={(msg) => setPageSuccess(msg)}
      />

      <WorkerCredentialModal
        open={Boolean(credentialTarget)}
        onClose={() => setCredentialTarget(null)}
        workspaceOwnerId={workspaceOwnerId}
        company={company}
        employee={credentialTarget?.employee || null}
        portal={
          credentialTarget ? portalByEmployeeId.get(credentialTarget.employee.id) || null : null
        }
        initialPlainPassword={credentialTarget?.plainPassword || ''}
        platformDomain={platformDomain}
        onPortalUpdated={(updated) =>
          setLocalPortalsMap((prev) => ({ ...prev, [updated.employeeId]: updated }))
        }
        onNotifyToast={onNotifyToast}
      />

      {/* Modal: Bulk Provision Worker Portal Credentials */}
      <Modal
        open={bulkCredOpen}
        onClose={() => {
          if (bulkGmailSending) return;
          setBulkGmailConfirmOpen(false);
          setBulkGmailSummary(null);
          setBulkCredOpen(false);
        }}
        title="Credenciais do Portal do Trabalhador"
        subtitle="Gere em massa Nº MEC + senha segura para todos os trabalhadores sem acesso"
        size="lg"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {bulkCredResults.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={bulkGmailSending}
                    onClick={handleExportBulkCredentialsExcel}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descarregar Lista Excel ({bulkCredResults.length})
                  </button>
                  {bulkResultsWithEmail.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkGmailSending}
                      onClick={() => {
                        setBulkCredError(null);
                        setBulkGmailConfirmOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                    >
                      {bulkGmailSending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Mail className="w-3.5 h-3.5" />
                      )}
                      {bulkGmailSending && bulkGmailProgress
                        ? `A enviar... ${bulkGmailProgress.done} / ${bulkGmailProgress.total}`
                        : `Enviar por ${smtpActive ? 'SMTP Próprio' : 'Gmail'} (${bulkResultsWithEmail.length})`}
                    </button>
                  )}
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={bulkGmailSending}
                onClick={() => {
                  setBulkGmailConfirmOpen(false);
                  setBulkGmailSummary(null);
                  setBulkCredOpen(false);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
              >
                Fechar
              </button>
              {employeesWithoutPortalCount > 0 && bulkCredResults.length === 0 && (
                <button
                  type="button"
                  disabled={bulkCredRunning}
                  onClick={handleBulkProvisionCredentials}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {bulkCredRunning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  {bulkCredRunning && bulkCredProgress
                    ? `A gerar... ${bulkCredProgress.done} / ${bulkCredProgress.total}`
                    : `Gerar para ${employeesWithoutPortalCount} Trabalhador(es)`}
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500">Link Oficial do Portal do Trabalhador</p>
              <p className="font-mono text-xs sm:text-sm font-semibold text-blue-900 truncate mt-0.5">
                {officialWorkerUrl}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(officialWorkerUrl);
                    setCopiedWorkerUrl(true);
                    window.setTimeout(() => setCopiedWorkerUrl(false), 2000);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                {copiedWorkerUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedWorkerUrl ? 'Copiado' : 'Copiar Link'}
              </button>
              {!isStandalonePwa() && (
                <a
                  href="/worker/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir /worker
                </a>
              )}
            </div>
          </div>

          {bulkCredError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{bulkCredError}</span>
            </div>
          )}

          {bulkCredResults.length === 0 ? (
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs text-slate-600 leading-relaxed">
              <p>
                Trabalhadores já com acesso activo:{' '}
                <strong className="font-mono text-slate-900 tabular-nums">
                  {portalByEmployeeId.size}
                </strong>
              </p>
              <p>
                Trabalhadores elegíveis ainda sem credencial:{' '}
                <strong className="font-mono text-blue-900 tabular-nums">
                  {employeesWithoutPortalCount}
                </strong>
              </p>
              {employeesWithoutPortalCount === 0 ? (
                <p className="text-emerald-700 font-medium pt-1">
                  Todos os trabalhadores activos com N.º MEC já possuem credencial emitida. Pode
                  clicar no ícone da chave em qualquer trabalhador para redefinir a senha, enviar
                  por e-mail ou imprimir o cartão presencial.
                </p>
              ) : (
                <p className="pt-1">
                  Ao gerar em massa, cada trabalhador receberá uma senha aleatória única (guardada
                  apenas sob encriptação PBKDF2-SHA256) e poderá descarregar imediatamente a folha
                  Excel completa para entrega presencial ou envio por e-mail.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {bulkGmailSummary && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>
                    Envio concluído: <strong>{bulkGmailSummary.sent}</strong> e-mail(s) entregue(s)
                    {bulkGmailSummary.failed > 0
                      ? ` e ${bulkGmailSummary.failed} não entregue(s).`
                      : ` com sucesso via ${smtpActive ? `SMTP Próprio (${smtpSenderLabel})` : 'Gmail'}.`}
                  </span>
                </div>
              )}

              {bulkGmailConfirmOpen && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-blue-200 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-900">
                    Confirmar envio em massa por {smtpActive ? 'SMTP Próprio' : 'Gmail'} (
                    {bulkResultsWithEmail.length} trabalhador(es) com e-mail)
                  </p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Cada um dos <strong>{bulkResultsWithEmail.length}</strong> trabalhadores com
                    e-mail registado receberá individualmente o link oficial ({officialWorkerUrl}),
                    o respectivo N.º MEC e a sua senha temporária através{' '}
                    {smtpActive
                      ? `do remetente SMTP configurado (${smtpSenderLabel}).`
                      : 'da sua conta Gmail.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={bulkGmailSending}
                      onClick={() => setBulkGmailConfirmOpen(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={bulkGmailSending}
                      onClick={handleBulkSendCredentialsByGmail}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                    >
                      {bulkGmailSending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {bulkGmailSending && bulkGmailProgress
                        ? `A enviar... ${bulkGmailProgress.done} / ${bulkGmailProgress.total}`
                        : `Confirmar e Enviar (${bulkResultsWithEmail.length})`}
                    </button>
                  </div>
                </div>
              )}

              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                <strong>Descarregue agora o ficheiro Excel ou envie por e-mail:</strong> Por
                segurança, as senhas temporárias não são guardadas em texto simples na base de
                dados e só estão visíveis nesta janela antes de fechar.
              </div>
              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Nº MEC</th>
                      <th className="py-2 px-3">Trabalhador</th>
                      <th className="py-2 px-3">Senha Temporária</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkCredResults.map((item) => (
                      <tr key={item.employee.id}>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                          {item.mecNumber}
                        </td>
                        <td className="py-2 px-3 text-slate-800">{item.employee.fullName}</td>
                        <td className="py-2 px-3 font-mono font-bold text-blue-900">
                          {item.plainPassword}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
});
