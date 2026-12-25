import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Calculator,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  Languages,
  Loader2,
  Mail,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { FloatingActionButton } from './FloatingActionButton';
import { useSignatories } from '../hooks/SignatoriesContext';
import { VerticalTabsLayout } from './VerticalTabsLayout';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import {
  PD_STATUSES,
  clampStr,
  type AppLanguage,
  type CompanySettings,
  type ConvocationSignatureTicket,
  type DisciplinaryProcess,
  type DocumentSignatureEntry,
  type Employee,
  type FollowUpEntryType,
  type FollowUpPriority,
  type FollowUpStatus,
  type PdPhase,
  type PdStatus,
  type ProcessFollowUp,
  type TeamMember,
  type WorkerPortalProfile,
} from '../types';
import {
  sendDisciplinaryActToWorkerPortal,
  type DisciplinaryDeliveryActKind,
} from '../utils/workerPortalService';
import { generatePdDocumentApi, translateDocumentApi, type DocumentEngineChoice } from '../utils/api';
import {
  buildCompanyDocumentFooterLine,
  exportDocumentToDocx,
  exportDocumentToPdf,
  formatSignDateTimeWithSeconds,
  generatePdfBlob,
  pdfBlobToSafeInlineDataUrl,
  type ExportDocumentOptions,
  type WorkerSignatureReceiptInfo,
} from '../utils/documentExport';
import { I18N, tEnum } from '../utils/i18n';
import {
  countCalendarDaysBetween,
  countWorkingDaysBetween,
  FINAL_MEASURES_LGT,
  formatDatePt,
  getPhaseProgress,
  INFRACTION_CATEGORIES,
  PD_PHASES,
  todayIso,
} from '../utils/lgtData';
import { stripTrailingDuplicateSignatureBlock } from '../utils/documentSignatureSanitizer';
import { stripRichFormatting } from '../utils/richTextFormat';
import { AudioRecorderButton } from './AudioRecorderButton';
import { CircularProgressRing, DocumentGenerationProgress } from './CircularProgressRing';
import { ConvocationSignatureModal } from './ConvocationSignatureModal';
import { DocumentPrintModal } from './DocumentPrintModal';
import { DocumentSignatoriesEditor } from './DocumentSignatoriesEditor';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { GenerateEngineMenuButton } from './GenerateEngineMenuButton';
import { GmailNotifyModal, type GmailSuggestedRecipient } from './GmailNotifyModal';
import { Modal } from './Modal';
import { FollowUpFormModal } from './ProcessFollowUpModals';
import { RichLegalText } from './RichLegalText';
import { RichTextTextarea } from './RichTextTextarea';
import type { WorkspaceHierarchyInfo } from '../utils/teamAccess';
import {
  isRecordAwaitingApproval,
  submitSensitiveApprovalRequest,
} from '../utils/approvalWorkflow';

interface DisciplinaryProcessesViewProps {
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  hierarchy?: WorkspaceHierarchyInfo;
  language: AppLanguage;
  company: CompanySettings;
  employees: Employee[];
  teamMembers: TeamMember[];
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  convocationSignatures?: ConvocationSignatureTicket[];
  workerPortals?: WorkerPortalProfile[];
  loading: boolean;
  preselectedEmployeeId?: string | null;
  preselectedProcessId?: string | null;
  onClearPreselections: () => void;
  onIncrementPdCounter: () => Promise<void>;
  onStartSettlementForProcess?: (processId: string) => void;
  onOpenAiSettings?: () => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

type ActivePhaseKey = Exclude<PdPhase, 'concluido'>;

export const DisciplinaryProcessesView = React.memo(function DisciplinaryProcessesView({
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  isAdmin,
  hierarchy,
  language,
  company,
  employees,
  teamMembers,
  processes,
  followUps,
  convocationSignatures = [],
  workerPortals = [],
  loading,
  preselectedEmployeeId,
  preselectedProcessId,
  onClearPreselections,
  onIncrementPdCounter,
  onStartSettlementForProcess,
  onOpenAiSettings,
  onNotifyToast,
}: DisciplinaryProcessesViewProps) {
  const dict = I18N[language];
  const canPermanentlyDelete = hierarchy ? hierarchy.canPermanentlyDelete : isAdmin;
  const requiresApproval = Boolean(hierarchy?.requiresSuperiorApproval);
  const normalizedUserEmail = currentUserEmail.trim().toLowerCase();
  const { activeSignatories, defaultAdditionalSignatories } = useSignatories();

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<'Todos' | PdStatus>('Todos');
  const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'mine' | string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('Todos');
  const [categoryFilter, setCategoryFilter] = useState<string>('Todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<
    SortState<'code' | 'employee' | 'infraction' | 'phase' | 'progress' | 'status'>
  >({ key: 'code', dir: 'desc' });

  // Active PD Workspace
  const [sendingContenciosoPortal, setSendingContenciosoPortal] = useState(false);
  const [activeProcessId, setActiveProcessId] = useState<string | null>(null);
  const [activePhase, setActivePhase] = useState<ActivePhaseKey>('abertura');
  const [draft, setDraft] = useState<DisciplinaryProcess | null>(null);
  const [phaseExtraNotes, setPhaseExtraNotes] = useState('');
  const [docViewMode, setDocViewMode] = useState<'preview' | 'edit'>('preview');
  const [cancelTarget, setCancelTarget] = useState<DisciplinaryProcess | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Available instructors (logged-in user first as default, then active team members)
  const instructorOptions = useMemo(() => {
    const map = new Map<string, { name: string; email: string; roleLabel: string; signatureDataUrl?: string; title?: string }>();
    if (normalizedUserEmail) {
      const selfMember = teamMembers.find(
        (m) => m.email.trim().toLowerCase() === normalizedUserEmail
      );
      const selfRole = selfMember?.role || (isAdmin ? 'admin' : 'instrutor');
      map.set(normalizedUserEmail, {
        name: selfMember?.name || currentUserName || normalizedUserEmail,
        email: normalizedUserEmail,
        roleLabel:
          selfRole === 'admin'
            ? dict.common.adminRole
            : selfRole === 'membro'
            ? dict.common.teamMemberRole
            : dict.common.instructorRole,
        signatureDataUrl: selfMember?.signatureDataUrl || '',
        title: selfMember?.title || '',
      });
    }
    for (const m of teamMembers) {
      if (!m.active) continue;
      const key = m.email.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          name: m.name,
          email: key,
          roleLabel:
            m.role === 'admin'
              ? dict.common.adminRole
              : m.role === 'membro'
              ? dict.common.teamMemberRole
              : dict.common.instructorRole,
          signatureDataUrl: m.signatureDataUrl || '',
          title: m.title || '',
        });
      }
    }
    return Array.from(map.values());
  }, [teamMembers, normalizedUserEmail, currentUserName, isAdmin, dict.common.adminRole, dict.common.instructorRole, dict.common.teamMemberRole]);

  const defaultInstructorName = useMemo(() => {
    const self = instructorOptions.find((o) => o.email === normalizedUserEmail);
    return self?.name || currentUserName || company.instructorDefault || 'Instrutor';
  }, [instructorOptions, normalizedUserEmail, currentUserName, company.instructorDefault]);

  // New PD Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    employeeId: '',
    infractionCategory: INFRACTION_CATEGORIES[0],
    infractionDate: todayIso(),
    knowledgeDate: todayIso(),
    preventiveSuspension: false,
    factsInput: '',
  });

  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [aiProgress, setAiProgress] = useState<{
    percent: number;
    stage: string;
    charCount: number;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [printDoc, setPrintDoc] = useState<{
    title: string;
    ref: string;
    date: string;
    content: string;
    workerReceipt: boolean;
    signerName?: string;
    signerRole?: string;
    signerSignatureUrl?: string;
    isInstructorSigned?: boolean;
    blankSignatureSpace?: boolean;
    workerSignatureInfo?: WorkerSignatureReceiptInfo;
  } | null>(null);

  const [gmailModal, setGmailModal] = useState<{
    recipients: GmailSuggestedRecipient[];
    subject: string;
    body: string;
    pdfAttachmentGenerator?: () => Promise<{ blob: Blob; filename: string }>;
    pdfAttachmentLabel?: string;
  } | null>(null);

  const [convSignOpen, setConvSignOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DisciplinaryProcess | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [editingFollowUp, setEditingFollowUp] = useState<ProcessFollowUp | null>(null);
  const [docsModalProcessId, setDocsModalProcessId] = useState<string | null>(null);
  const [downloadingDocKey, setDownloadingDocKey] = useState<string | null>(null);
  const [docsModalError, setDocsModalError] = useState<string | null>(null);
  const [docsModalSignatoriesOpen, setDocsModalSignatoriesOpen] = useState(false);
  const [docsModalPrimaryKey, setDocsModalPrimaryKey] = useState<string>('default');
  const [docsModalIncludeSignature, setDocsModalIncludeSignature] = useState<boolean>(true);
  const [docsModalIncludeStamp, setDocsModalIncludeStamp] = useState<boolean>(true);
  const [docsModalAdditionalSignatories, setDocsModalAdditionalSignatories] = useState<
    DocumentSignatureEntry[]
  >([]);
  const [docsModalAdditionalTouched, setDocsModalAdditionalTouched] = useState(false);

  const getConvocationSigSummary = (processId: string, employeeName?: string) => {
    const list = convocationSignatures.filter((t) => t.processId === processId);
    const sortLatest = (role: 'worker' | 'witness1' | 'witness2') =>
      list
        .filter((t) => t.signerRole === role)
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
        })[0] || null;
    const worker = sortLatest('worker');
    const witness1 = sortLatest('witness1');
    const witness2 = sortLatest('witness2');
    const witnessSignedCount =
      (witness1?.status === 'signed' ? 1 : 0) + (witness2?.status === 'signed' ? 1 : 0);

    let workerSignatureInfo: WorkerSignatureReceiptInfo | undefined;
    if (worker?.status === 'signed') {
      workerSignatureInfo = {
        status: 'signed',
        signerName: worker.signerName || employeeName,
        signedAtIso: worker.signedAtIso,
        signatureDataUrl: worker.signatureDataUrl,
        signerNote: worker.signerNote,
        documentKind: 'convocation',
        verificationCode: worker.id.slice(0, 12).toUpperCase(),
      };
    } else if (worker?.status === 'refused' || witness1 || witness2) {
      const witnesses = [
        witness1
          ? {
              roleLabel: 'Testemunha 1',
              name: witness1.signerName,
              email: witness1.signerEmail,
              signedAtIso: witness1.status === 'signed' ? witness1.signedAtIso : undefined,
              signatureDataUrl:
                witness1.status === 'signed' ? witness1.signatureDataUrl : undefined,
            }
          : null,
        witness2
          ? {
              roleLabel: 'Testemunha 2',
              name: witness2.signerName,
              email: witness2.signerEmail,
              signedAtIso: witness2.status === 'signed' ? witness2.signedAtIso : undefined,
              signatureDataUrl:
                witness2.status === 'signed' ? witness2.signatureDataUrl : undefined,
            }
          : null,
      ].filter((x): x is NonNullable<typeof x> => x !== null);
      workerSignatureInfo = {
        status: 'refused',
        signerName: worker?.signerName || employeeName,
        signedAtIso: worker?.signedAtIso || witness1?.signedAtIso || witness2?.signedAtIso,
        signerNote: worker?.signerNote,
        documentKind: 'convocation',
        verificationCode: (worker || witness1 || witness2)?.id.slice(0, 12).toUpperCase(),
        witnesses,
      };
    }
    return { list, worker, witness1, witness2, witnessSignedCount, workerSignatureInfo };
  };

  const openCreatePdModal = (preselectedEmpId?: string) => {
    setNewForm({
      employeeId: preselectedEmpId || employees[0]?.id || '',
      infractionCategory: INFRACTION_CATEGORIES[0],
      infractionDate: todayIso(),
      knowledgeDate: todayIso(),
      preventiveSuspension: false,
      factsInput: '',
    });
    setError(null);
    setCreateOpen(true);
  };

  const activeProcess = useMemo(
    () => processes.find((p) => p.id === activeProcessId) || null,
    [processes, activeProcessId]
  );

  // Sync draft when selecting a process
  useEffect(() => {
    if (activeProcess) {
      setDraft({ ...activeProcess });
      const initialPhase: ActivePhaseKey =
        activeProcess.currentPhase === 'concluido' ? 'decisao' : activeProcess.currentPhase;
      setActivePhase(initialPhase);
      setPhaseExtraNotes('');
      setError(null);
      setSaveMessage(null);
      const initialDoc = activeProcess[PD_PHASES.find((p) => p.key === initialPhase)!.docField];
      setDocViewMode(initialDoc?.trim() ? 'preview' : 'edit');
    } else {
      setDraft(null);
    }
  }, [activeProcessId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle deep-links from Dashboard or Employee Sheet
  useEffect(() => {
    if (preselectedProcessId) {
      setActiveProcessId(preselectedProcessId);
      onClearPreselections();
    } else if (preselectedEmployeeId) {
      openCreatePdModal(preselectedEmployeeId);
      onClearPreselections();
    }
  }, [
    preselectedEmployeeId,
    preselectedProcessId,
    defaultInstructorName,
    normalizedUserEmail,
    onClearPreselections,
  ]);

  const nextPdCode = useMemo(() => {
    const year = new Date().getFullYear();
    const num = String(company.nextPdNumber || 1).padStart(3, '0');
    return `${company.pdPrefix || 'PD'}-${year}-${num}`;
  }, [company.nextPdNumber, company.pdPrefix]);

  const resolveInstructorProfile = (instructorEmail?: string, instructorName?: string) => {
    const emailNorm = (instructorEmail || '').trim().toLowerCase();
    const match =
      (emailNorm &&
        teamMembers.find((m) => m.email.trim().toLowerCase() === emailNorm)) ||
      (instructorName &&
        teamMembers.find(
          (m) => m.name.trim().toLowerCase() === instructorName.trim().toLowerCase()
        )) ||
      null;
    return {
      name: instructorName || match?.name || company.legalRepresentative || 'Instrutor',
      role: match?.title || dict.document.instructorSign,
      signatureDataUrl: match?.signatureDataUrl || company.signatureDataUrl || '',
    };
  };

  const buildPhasePrintData = (proc: DisciplinaryProcess, phaseKey: ActivePhaseKey) => {
    const phaseMeta = PD_PHASES.find((p) => p.key === phaseKey)!;
    const content = proc[phaseMeta.docField] || '';
    const instrProf = resolveInstructorProfile(proc.instructorEmail, proc.instructorName);
    const convSig =
      phaseKey === 'convocatoria'
        ? getConvocationSigSummary(proc.id, proc.employeeName)
        : null;

    const signerNameVal =
      phaseKey === 'abertura'
        ? company.legalRepresentative || 'Representante Legal'
        : phaseKey === 'decisao'
        ? company.legalRepresentative || instrProf.name
        : instrProf.name;

    const signerRoleVal =
      phaseKey === 'abertura'
        ? company.legalRepresentativeRole || 'Representante Legal'
        : phaseKey === 'decisao'
        ? company.legalRepresentativeRole || 'Direção Geral'
        : instrProf.role;

    const signerSigUrl =
      phaseKey === 'abertura'
        ? undefined
        : phaseKey === 'decisao'
        ? company.signatureDataUrl || instrProf.signatureDataUrl
        : instrProf.signatureDataUrl;

    const dateVal =
      phaseKey === 'decisao'
        ? proc.decisionDate || todayIso()
        : phaseKey === 'convocatoria'
        ? proc.convocationDate || todayIso()
        : todayIso();

    return {
      title: `${I18N.pt.processes.phases[phaseKey].short} — ${proc.code}`,
      ref: `${proc.code}/F0${phaseMeta.step}`,
      date: dateVal,
      content,
      workerReceipt:
        phaseKey === 'convocatoria' ||
        phaseKey === 'acta' ||
        phaseKey === 'decisao',
      signerName: signerNameVal,
      signerRole: signerRoleVal,
      signerSignatureUrl: signerSigUrl,
      isInstructorSigned: phaseKey !== 'abertura' && phaseKey !== 'decisao',
      blankSignatureSpace: phaseKey === 'abertura',
      workerSignatureInfo: convSig?.workerSignatureInfo,
      employeeName: proc.employeeName,
      employeeMec: proc.employeeMec,
    };
  };

  const buildPhaseExportOptions = (
    proc: DisciplinaryProcess,
    phaseKey: ActivePhaseKey
  ): ExportDocumentOptions => {
    const p = buildPhasePrintData(proc, phaseKey);
    return {
      documentTitle: p.title,
      referenceCode: p.ref,
      issuedDate: p.date,
      content: p.content,
      company,
      employeeName: p.employeeName,
      employeeMec: p.employeeMec,
      signerName: p.signerName,
      signerRole: p.signerRole,
      signerSignatureUrl: p.blankSignatureSpace ? undefined : p.signerSignatureUrl,
      isInstructorSigned: p.isInstructorSigned,
      includeWorkerReceipt: p.workerReceipt,
      includeSignature: !p.blankSignatureSpace,
      includeStamp: true,
      blankSignatureSpace: p.blankSignatureSpace,
      workerSignatureInfo: p.workerSignatureInfo,
      labels: I18N[language].document,
    };
  };

  const docsModalProcess = useMemo(
    () => processes.find((p) => p.id === docsModalProcessId) || null,
    [processes, docsModalProcessId]
  );

  const docsModalItems = useMemo(() => {
    if (!docsModalProcess) return [];
    return PD_PHASES.flatMap((phase) => {
      const rawContent = docsModalProcess[phase.docField] || '';
      if (!rawContent.trim()) return [];
      const printData = buildPhasePrintData(docsModalProcess, phase.key);
      const previewExcerpt = stripRichFormatting(rawContent)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      return [
        {
          phaseKey: phase.key,
          step: phase.step,
          title: dict.processes.phases[phase.key].title,
          shortTitle: dict.processes.phases[phase.key].short,
          ref: printData.ref,
          date: printData.date,
          excerpt: previewExcerpt,
          printData,
        },
      ];
    });
  }, [docsModalProcess, dict.processes.phases, company, teamMembers, convocationSignatures]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadProcessDoc = async (
    proc: DisciplinaryProcess,
    phaseKey: ActivePhaseKey,
    format: 'pdf' | 'docx' = 'pdf'
  ) => {
    const downloadKey = `${proc.id}:${phaseKey}:${format}`;
    setDownloadingDocKey(downloadKey);
    setDocsModalError(null);
    try {
      const printData = buildPhasePrintData(proc, phaseKey);
      const sanitizedContent = stripTrailingDuplicateSignatureBlock(printData.content, {
        signerName: printData.signerName,
        signerRole: printData.signerRole,
        companyName: company.companyName,
        companyLegalRep: company.legalRepresentative,
        companyLegalRepRole: company.legalRepresentativeRole,
        employeeName: proc.employeeName,
      });
      const effectiveModalAdditional = docsModalAdditionalTouched
        ? docsModalAdditionalSignatories
        : defaultAdditionalSignatories;

      let resolvedPrimaryName = printData.signerName;
      let resolvedPrimaryRole = printData.signerRole;
      let resolvedPrimarySig: string | undefined =
        printData.signerSignatureUrl || company.signatureDataUrl;
      let resolvedIsInstructor = printData.isInstructorSigned;

      if (docsModalPrimaryKey === 'company') {
        resolvedPrimaryName = company.legalRepresentative || 'Representante Legal';
        resolvedPrimaryRole = company.legalRepresentativeRole || 'Direcção Geral';
        resolvedPrimarySig = company.signatureDataUrl;
        resolvedIsInstructor = false;
      } else if (docsModalPrimaryKey.startsWith('sig:')) {
        const found = activeSignatories.find((s) => s.id === docsModalPrimaryKey.slice(4));
        if (found) {
          resolvedPrimaryName = found.name;
          resolvedPrimaryRole = found.role;
          resolvedPrimarySig = found.signatureDataUrl || undefined;
          resolvedIsInstructor = false;
        }
      } else if (docsModalPrimaryKey.startsWith('member:')) {
        const found = teamMembers.find((m) => m.id === docsModalPrimaryKey.slice(7));
        if (found) {
          resolvedPrimaryName = found.name;
          resolvedPrimaryRole =
            found.title || (found.role === 'admin' ? 'Administrador' : 'Instrutor');
          resolvedPrimarySig = found.signatureDataUrl || company.signatureDataUrl;
          resolvedIsInstructor = true;
        }
      }

      const primaryLower = (resolvedPrimaryName || '').trim().toLowerCase();
      const filteredAdditionalSignatories = effectiveModalAdditional.filter(
        (s) => s.name.trim().toLowerCase() !== primaryLower
      );
      const effectiveIncludeSignature =
        docsModalIncludeSignature && !printData.blankSignatureSpace;
      const exportPayload = {
        documentTitle: printData.title,
        referenceCode: printData.ref,
        issuedDate: printData.date,
        content: sanitizedContent,
        company,
        employeeName: proc.employeeName,
        employeeMec: proc.employeeMec,
        signerName: resolvedPrimaryName,
        signerRole: resolvedPrimaryRole,
        signerSignatureUrl: effectiveIncludeSignature ? resolvedPrimarySig : undefined,
        isInstructorSigned: resolvedIsInstructor,
        includeWorkerReceipt: printData.workerReceipt,
        includeSignature: effectiveIncludeSignature,
        includeStamp: docsModalIncludeStamp,
        blankSignatureSpace: !effectiveIncludeSignature,
        workerSignatureInfo: printData.workerSignatureInfo,
        additionalSignatories: filteredAdditionalSignatories,
        labels: I18N.pt.document,
      };
      if (format === 'docx') {
        await exportDocumentToDocx(exportPayload);
      } else {
        await exportDocumentToPdf(exportPayload);
      }
      onNotifyToast?.({
        title: `Download concluído (${printData.ref})`,
        body: `${printData.title} transferido em formato ${format.toUpperCase()}.`,
        tone: 'success',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao transferir o documento.';
      setDocsModalError(msg);
    } finally {
      setDownloadingDocKey(null);
    }
  };

  const handleCreateProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === newForm.employeeId);
    if (!emp) {
      setError('Selecione um trabalhador da base de dados.');
      return;
    }
    if (!newForm.factsInput.trim()) {
      setError('Registe o relato dos factos (escrito ou por gravação/upload de áudio).');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const ref = doc(collection(db, 'disciplinaryProcesses'));
      const payload = {
        ownerId: workspaceOwnerId,
        code: clampStr(nextPdCode, 40),
        employeeId: emp.id,
        employeeName: clampStr(emp.fullName, 160),
        employeeMec: clampStr(emp.mecNumber, 40),
        employeeDepartment: clampStr(emp.department, 100),
        employeeRole: clampStr(emp.role, 120),
        instructorName: '',
        instructorEmail: '',
        infractionCategory: clampStr(newForm.infractionCategory, 120),
        infractionDate: clampStr(newForm.infractionDate, 20),
        knowledgeDate: clampStr(newForm.knowledgeDate || todayIso(), 20),
        factsInput: clampStr(newForm.factsInput, 15000),
        currentPhase: 'abertura' as PdPhase,
        status: 'Em Curso' as PdStatus,
        preventiveSuspension: Boolean(newForm.preventiveSuspension),
        convocationDate: '',
        interviewDate: '',
        interviewTime: '10:00',
        interviewLocation: company.address || 'Sede da Empresa',
        interviewNotes: '',
        workerPresent: true,
        workerAccompaniedBy: '',
        finalMeasure: '',
        decisionDate: '',
        docAbertura: '',
        docConvocatoria: '',
        docEntrevista: '',
        docActa: '',
        docRelatorio: '',
        docDecisao: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      try {
        await onIncrementPdCounter();
      } catch (cntErr) {
        reportFirestoreError(cntErr, OperationType.UPDATE, `companySettings/${workspaceOwnerId}`);
      }
      setCreateOpen(false);
      setNewForm({
        employeeId: employees[0]?.id || '',
        infractionCategory: INFRACTION_CATEGORIES[0],
        infractionDate: todayIso(),
        knowledgeDate: todayIso(),
        preventiveSuspension: false,
        factsInput: '',
      });
      setActiveProcessId(ref.id);
    } catch (err) {
      setError(reportFirestoreError(err, OperationType.CREATE, 'disciplinaryProcesses'));
    } finally {
      setSaving(false);
    }
  };

  const canEditProcess = (proc: DisciplinaryProcess | null): boolean => {
    if (!proc) return false;
    if (
      proc.status === 'Arquivado' ||
      proc.status === 'Cancelado' ||
      proc.status === 'Anulado'
    ) {
      return false;
    }
    if (isAdmin) return true;
    const assigned = (proc.instructorEmail || '').trim().toLowerCase();
    if (!assigned && !proc.docAbertura?.trim()) return true;
    return assigned === normalizedUserEmail;
  };

  const canCancelOrAnnulProcess = (proc: DisciplinaryProcess | null): boolean => {
    if (!proc) return false;
    if (proc.status === 'Cancelado' || proc.status === 'Anulado') return false;
    if (isAdmin) return true;
    return (proc.instructorEmail || '').trim().toLowerCase() === normalizedUserEmail;
  };

  const getProcessCancelMeta = (proc: DisciplinaryProcess) => {
    const isConcluded = proc.status === 'Concluído' || proc.status === 'Arquivado';
    return {
      isConcluded,
      actionLabel: isConcluded ? 'Anular' : 'Cancelar',
      modalTitle: isConcluded
        ? `Anular Processo Concluído — ${proc.code}`
        : `Cancelar Processo em Curso — ${proc.code}`,
      nextStatus: (isConcluded ? 'Anulado' : 'Cancelado') as PdStatus,
      cancellationType: (isConcluded ? 'anulacao' : 'cancelamento') as 'cancelamento' | 'anulacao',
    };
  };

  const openCancelProcessModal = (proc: DisciplinaryProcess) => {
    setCancelTarget(proc);
    setCancelReason('');
    setCancelError(null);
  };

  const handleConfirmCancelProcess = async () => {
    if (!cancelTarget) return;
    const reason = cancelReason.trim();
    if (reason.length < 5) {
      setCancelError('Indique o motivo (mínimo 5 caracteres) para ficar registado no processo.');
      return;
    }
    const meta = getProcessCancelMeta(cancelTarget);
    const nowIso = new Date().toISOString();
    setCancelling(true);
    setCancelError(null);
    try {
      await updateDoc(doc(db, 'disciplinaryProcesses', cancelTarget.id), {
        status: meta.nextStatus,
        cancellationType: meta.cancellationType,
        cancellationReason: clampStr(reason, 1000),
        cancelledAt: nowIso,
        cancelledByName: clampStr(currentUserName, 120),
        cancelledByEmail: clampStr(normalizedUserEmail, 120),
        updatedAt: serverTimestamp(),
      });
      setDraft((prev) =>
        prev && prev.id === cancelTarget.id
          ? {
              ...prev,
              status: meta.nextStatus,
              cancellationType: meta.cancellationType,
              cancellationReason: clampStr(reason, 1000),
              cancelledAt: nowIso,
              cancelledByName: clampStr(currentUserName, 120),
              cancelledByEmail: clampStr(normalizedUserEmail, 120),
            }
          : prev
      );
      onNotifyToast?.({
        title: meta.isConcluded ? 'Processo Disciplinar Anulado' : 'Processo Disciplinar Cancelado',
        body: `${cancelTarget.code} registado como ${meta.nextStatus} com o respectivo motivo.`,
        tone: 'warning',
      });
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setCancelError(
        reportFirestoreError(err, OperationType.UPDATE, `disciplinaryProcesses/${cancelTarget.id}`)
      );
    } finally {
      setCancelling(false);
    }
  };

  const cancelProcessModalNode = cancelTarget ? (() => {
    const meta = getProcessCancelMeta(cancelTarget);
    return (
      <Modal
        open={true}
        onClose={() => {
          if (cancelling) return;
          setCancelTarget(null);
          setCancelError(null);
        }}
        title={meta.modalTitle}
        subtitle={`${cancelTarget.employeeName} (${cancelTarget.employeeMec}) · Estado actual: ${cancelTarget.status}`}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={cancelling}
              onClick={() => {
                setCancelTarget(null);
                setCancelError(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={cancelling || cancelReason.trim().length < 5}
              onClick={handleConfirmCancelProcess}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
            >
              <Ban className="w-4 h-4" />
              {cancelling ? 'A registar...' : `Confirmar ${meta.actionLabel}`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {cancelError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{cancelError}</span>
            </div>
          )}
          <p className="text-xs text-slate-600 leading-relaxed">
            {meta.isConcluded
              ? 'Este processo disciplinar já se encontra concluído. A anulação ficará permanentemente registada com a data, responsável e respectivo motivo.'
              : 'O cancelamento encerra este processo disciplinar em curso e ficará permanentemente registado no histórico com o respectivo motivo.'}
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Motivo de {meta.isConcluded ? 'Anulação' : 'Cancelamento'} *
            </label>
            <textarea
              rows={4}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={
                meta.isConcluded
                  ? 'Indique o fundamento jurídico ou decisão administrativa para anular este processo...'
                  : 'Indique o motivo do cancelamento deste processo disciplinar em curso...'
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-rose-600"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Obrigatório (mínimo 5 caracteres). Após confirmação, o processo fica em modo só de leitura.
            </p>
          </div>
        </div>
      </Modal>
    );
  })() : null;

  const handleSaveDraft = async (overrides?: Partial<DisciplinaryProcess>): Promise<boolean> => {
    if (!draft) return false;
    if (!canEditProcess(activeProcess)) {
      const denyMsg =
        activeProcess?.status === 'Arquivado' ||
        activeProcess?.status === 'Cancelado' ||
        activeProcess?.status === 'Anulado'
          ? `Este processo encontra-se no estado "${activeProcess.status}" (só de leitura).`
          : `Sem permissão de edição neste processo (atribuído a ${activeProcess?.instructorName || 'outro instrutor'}).`;
      setError(denyMsg);
      onNotifyToast?.({
        title: `Processo ${draft.code}`,
        body: denyMsg,
        tone: 'warning',
      });
      return false;
    }
    setSaving(true);
    setError(null);
    setSaveMessage(null);

    const merged = { ...draft, ...overrides };
    try {
      const updatePayload: Record<string, unknown> = {
        infractionCategory: clampStr(
          merged.infractionCategory || INFRACTION_CATEGORIES[0],
          120
        ),
        infractionDate: clampStr(merged.infractionDate, 20),
        knowledgeDate: clampStr(merged.knowledgeDate, 20),
        factsInput: clampStr(merged.factsInput, 15000),
        currentPhase: merged.currentPhase,
        status: merged.status,
        preventiveSuspension: Boolean(merged.preventiveSuspension),
        convocationDate: clampStr(merged.convocationDate, 20),
        interviewDate: clampStr(merged.interviewDate, 20),
        interviewTime: clampStr(merged.interviewTime, 20),
        interviewLocation: clampStr(merged.interviewLocation, 160),
        interviewNotes: clampStr(merged.interviewNotes, 15000),
        workerPresent: Boolean(merged.workerPresent),
        workerAccompaniedBy: clampStr(merged.workerAccompaniedBy, 160),
        finalMeasure: clampStr(merged.finalMeasure, 120),
        decisionDate: clampStr(merged.decisionDate, 20),
        docAbertura: clampStr(merged.docAbertura, 25000),
        docConvocatoria: clampStr(merged.docConvocatoria, 25000),
        docEntrevista: clampStr(merged.docEntrevista, 25000),
        docActa: clampStr(merged.docActa, 25000),
        docRelatorio: clampStr(merged.docRelatorio, 25000),
        docDecisao: clampStr(merged.docDecisao, 25000),
        updatedAt: serverTimestamp(),
      };

      // Instructor designation is allowed here ONLY prior to Despacho Disciplinar generation;
      // subsequent changes must be made in "Atribuições e Follow-Up".
      const unassignedInstructor = !(activeProcess?.instructorEmail || '').trim();
      const canSetInitialInstructor =
        (!activeProcess?.docAbertura?.trim() && (isAdmin || unassignedInstructor)) ||
        (!isAdmin && unassignedInstructor);

      if (canSetInitialInstructor) {
        const effectiveInstructorEmail = (
          merged.instructorEmail ||
          (!isAdmin ? normalizedUserEmail : '')
        )
          .trim()
          .toLowerCase();
        const effectiveInstructorName =
          merged.instructorName || (!isAdmin ? defaultInstructorName : '');
        if (isAdmin || effectiveInstructorEmail === normalizedUserEmail) {
          updatePayload.instructorName = clampStr(effectiveInstructorName, 120);
          updatePayload.instructorEmail = clampStr(effectiveInstructorEmail, 120);
          merged.instructorName = clampStr(effectiveInstructorName, 120);
          merged.instructorEmail = clampStr(effectiveInstructorEmail, 120);
        }
      }

      const hasSensitivePdChange = Boolean(
        overrides?.docConvocatoria ||
          overrides?.docRelatorio ||
          overrides?.docDecisao ||
          (merged.docConvocatoria && merged.docConvocatoria !== (activeProcess?.docConvocatoria || '')) ||
          (merged.docRelatorio && merged.docRelatorio !== (activeProcess?.docRelatorio || '')) ||
          (merged.docDecisao && merged.docDecisao !== (activeProcess?.docDecisao || '')) ||
          (merged.finalMeasure && merged.finalMeasure !== (activeProcess?.finalMeasure || '')) ||
          (merged.status === 'Concluído' && activeProcess?.status !== 'Concluído') ||
          (merged.status === 'Arquivado' && activeProcess?.status !== 'Arquivado')
      );

      const needsSuperiorApproval = requiresApproval && hasSensitivePdChange;
      const nowIso = new Date().toISOString();
      if (needsSuperiorApproval) {
        updatePayload.approvalStatus = 'pendente_aprovacao';
        updatePayload.submittedForApprovalByName = clampStr(currentUserName, 120);
        updatePayload.submittedForApprovalByEmail = clampStr(normalizedUserEmail, 120);
        updatePayload.submittedForApprovalAtIso = nowIso;
        updatePayload.approvedByName = '';
        updatePayload.approvedByEmail = '';
        updatePayload.approvedAtIso = '';
        updatePayload.approvalNote = '';
        merged.approvalStatus = 'pendente_aprovacao';
        merged.submittedForApprovalByName = clampStr(currentUserName, 120);
        merged.submittedForApprovalByEmail = clampStr(normalizedUserEmail, 120);
        merged.submittedForApprovalAtIso = nowIso;
      }

      await updateDoc(doc(db, 'disciplinaryProcesses', merged.id), updatePayload);
      if (needsSuperiorApproval) {
        const pieceLabel = overrides?.docDecisao
          ? 'Decisão Final'
          : overrides?.docRelatorio
          ? 'Relatório Final'
          : overrides?.docConvocatoria
          ? 'Convocatória Disciplinar'
          : merged.status === 'Concluído'
          ? 'Conclusão do Processo Disciplinar'
          : 'Acto Processual Sensível';
        await submitSensitiveApprovalRequest({
          ownerId: workspaceOwnerId,
          entityType: 'disciplinary_process',
          entityId: merged.id,
          entityCode: merged.code,
          entityTitle: `${pieceLabel} — ${merged.employeeName}`,
          targetName: merged.employeeName,
          targetMec: merged.employeeMec,
          actionKind: pieceLabel,
          summary: `${merged.code} · ${pieceLabel}${merged.finalMeasure ? ` · Medida: ${merged.finalMeasure}` : ''}`,
          details: clampStr(
            merged.docDecisao || merged.docRelatorio || merged.docConvocatoria || merged.factsInput || '',
            2500
          ),
          requestedByName: currentUserName,
          requestedByEmail: currentUserEmail,
          requestedByLevel: 'nivel_2',
        });
        onNotifyToast?.({
          title: 'Acto Disciplinar submetido para Aprovação Superior',
          body: `${merged.code} (${pieceLabel}) aguarda validação do Administrador Superior Hierárquico em «Atribuições & Follow-Up» antes da emissão/envio externo.`,
          tone: 'warning',
        });
      }
      setDraft(merged);
      setSaveMessage(dict.common.save + ' ✓');
      window.setTimeout(() => setSaveMessage(null), 2500);
      return true;
    } catch (err) {
      const errMsg = reportFirestoreError(
        err,
        OperationType.UPDATE,
        `disciplinaryProcesses/${merged.id}`
      );
      setError(errMsg);
      onNotifyToast?.({
        title: `Erro ao actualizar ${merged.code}`,
        body: errMsg,
        tone: 'critical',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const cancelActiveGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const handleGeneratePhaseDoc = async (engineChoice: DocumentEngineChoice = 'offline') => {
    if (!draft) return;

    if (activePhase === 'abertura') {
      if (!draft.instructorName.trim() || !draft.instructorEmail?.trim()) {
        setError('Seleccione o instrutor do processo antes de gerar o Despacho Disciplinar.');
        return;
      }
    }

    cancelActiveGeneration();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    setDocViewMode(engineChoice === 'other_manual' ? 'edit' : 'preview');
    setAiProgress({
      percent: 5,
      stage:
        engineChoice === 'gemini'
          ? 'A ligar ao Gemini online para redacção processual...'
          : engineChoice === 'other_external'
          ? 'A ligar ao motor externo configurado...'
          : engineChoice === 'other_manual'
          ? 'A preparar estrutura manual editável...'
          : 'A gerar documento com Lexxina Offline conforme Legislação Laboral Vigente...',
      charCount: 0,
    });
    setError(null);
    const phaseMeta = PD_PHASES.find((p) => p.key === activePhase)!;
    const emp = employees.find((e) => e.id === draft.employeeId);
    const isInitialDespacho = activePhase === 'abertura' && !activeProcess?.docAbertura?.trim();

    try {
      const content = await generatePdDocumentApi(
        {
          phase: activePhase,
          company,
          employee: emp,
          process: draft,
          extraInput: phaseExtraNotes,
          language,
        },
        {
          signal: controller.signal,
          engineOverride: engineChoice,
          onProgress: (u) => {
            setAiProgress({
              percent: u.percent,
              stage: u.stage,
              charCount: u.partialText?.length || 0,
            });
          },
        }
      );
      const saveOverrides: Partial<DisciplinaryProcess> = {
        [phaseMeta.docField]: content,
      };
      if (isInitialDespacho) {
        saveOverrides.instructorName = draft.instructorName;
        saveOverrides.instructorEmail = draft.instructorEmail;
      }

      const updated = { ...draft, ...saveOverrides };
      setDraft(updated);
      setDocViewMode(engineChoice === 'other_manual' ? 'edit' : 'preview');
      const savedOk = await handleSaveDraft(saveOverrides);

      // Record initial instructor assignment when Despacho Disciplinar is generated for the first time
      if (savedOk && isInitialDespacho && draft.instructorName.trim()) {
        try {
          await setDoc(doc(collection(db, 'processFollowUps')), {
            ownerId: workspaceOwnerId,
            processId: draft.id,
            processCode: draft.code,
            employeeName: draft.employeeName,
            entryType: 'Atribuição' as FollowUpEntryType,
            title: clampStr(`Despacho Disciplinar — Instrutor designado: ${draft.instructorName}`, 160),
            notes: clampStr(
              `Instrutor ${draft.instructorName} (${draft.instructorEmail || '—'}) designado no Despacho Disciplinar do processo ${draft.code}.`,
              3000
            ),
            assignedToName: clampStr(draft.instructorName, 120),
            assignedToEmail: clampStr((draft.instructorEmail || '').trim().toLowerCase(), 120),
            authorName: clampStr(currentUserName || normalizedUserEmail, 120),
            authorEmail: clampStr(normalizedUserEmail, 120),
            dueDate: '',
            priority: 'Normal' as FollowUpPriority,
            status: 'Concluído' as FollowUpStatus,
            completedAt: todayIso(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (fuErr) {
          reportFirestoreError(fuErr, OperationType.CREATE, 'processFollowUps');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar documento da fase.';
      if (!msg.toLowerCase().includes('cancelada')) {
        setError(msg);
      }
    } finally {
      abortRef.current = null;
      setGenerating(false);
      setAiProgress(null);
    }
  };

  const handleTranslateActiveDoc = async () => {
    if (!draft) return;
    const phaseMeta = PD_PHASES.find((p) => p.key === activePhase)!;
    const currentText = draft[phaseMeta.docField] || '';
    if (!currentText.trim()) return;

    cancelActiveGeneration();
    const controller = new AbortController();
    abortRef.current = controller;

    setTranslating(true);
    setDocViewMode('preview');
    setAiProgress({
      percent: 5,
      stage: 'A adaptar terminologia jurídica ao idioma selecionado...',
      charCount: 0,
    });
    setError(null);
    try {
      const translated = await translateDocumentApi(
        {
          content: currentText,
          targetLanguage: language,
          documentType: dict.processes.phases[activePhase].title,
        },
        {
          signal: controller.signal,
          onProgress: (u) => {
            setAiProgress({
              percent: u.percent,
              stage: u.stage,
              charCount: u.partialText?.length || 0,
            });
          },
        }
      );
      setDraft({ ...draft, [phaseMeta.docField]: translated });
      setDocViewMode('preview');
      await handleSaveDraft({ [phaseMeta.docField]: translated });
      onNotifyToast?.({
        title: `Idioma adaptado (${draft.code})`,
        body: `${dict.processes.phases[activePhase].short} atualizado e guardado automaticamente.`,
        tone: 'success',
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao adaptar o idioma do documento.';
      if (!msg.toLowerCase().includes('cancelada')) {
        setError(msg);
      }
    } finally {
      abortRef.current = null;
      setTranslating(false);
      setAiProgress(null);
    }
  };

  const handleCompleteProcess = async () => {
    if (!draft) return;
    const effectiveDecisionDate = draft.decisionDate || todayIso();
    const ok = await handleSaveDraft({
      currentPhase: 'concluido',
      status: 'Concluído',
      decisionDate: effectiveDecisionDate,
    });
    if (!ok) return;
    onNotifyToast?.({
      title: `Processo Disciplinar Concluído (${draft.code})`,
      body: `${draft.employeeName}${draft.finalMeasure ? ` · ${draft.finalMeasure}` : ''} — estado actualizado para Concluído.`,
      tone: 'success',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdvancePhase = async () => {
    if (!draft) return;
    const idx = PD_PHASES.findIndex((p) => p.key === activePhase);
    if (idx < PD_PHASES.length - 1) {
      const nextKey = PD_PHASES[idx + 1].key;
      const ok = await handleSaveDraft({ currentPhase: nextKey });
      if (!ok) return;
      setActivePhase(nextKey);
      setPhaseExtraNotes('');
      const nextDoc = draft[PD_PHASES[idx + 1].docField];
      setDocViewMode(nextDoc?.trim() ? 'preview' : 'edit');
    } else {
      await handleCompleteProcess();
    }
  };

  const openPhaseGmailModal = () => {
    if (!draft) return;
    const emp = employees.find((e) => e.id === draft.employeeId);
    const phaseInfo = dict.processes.phases[activePhase];
    const phaseMeta = PD_PHASES.find((p) => p.key === activePhase)!;
    const docText = draft[phaseMeta.docField] || '';

    const recipients: GmailSuggestedRecipient[] = [];
    if (emp?.email) {
      recipients.push({
        label: `${emp.fullName} (Trabalhador)`,
        email: emp.email,
        defaultChecked:
          activePhase === 'convocatoria' || activePhase === 'decisao' || activePhase === 'acta',
      });
    }
    if (draft.instructorEmail) {
      recipients.push({
        label: `${draft.instructorName} (${dict.common.instructorRole})`,
        email: draft.instructorEmail,
        defaultChecked: true,
      });
    }
    if (company.email) {
      recipients.push({
        label: `${company.companyName} (Administração / Compliance)`,
        email: company.email,
        defaultChecked: activePhase === 'abertura' || activePhase === 'relatorio' || activePhase === 'decisao',
      });
    }

    const hasDoc = Boolean(docText.trim());
    const attachmentNotice = hasDoc
      ? '\n\nSegue em anexo o documento oficial em formato PDF com o logótipo, dados institucionais, assinatura e carimbo oficial.'
      : '';

    let subject = `[${draft.code}] ${phaseInfo.short} — ${draft.employeeName}`;
    let body = '';

    if (activePhase === 'abertura') {
      subject = `[${draft.code}] Instauração de Processo Disciplinar & Designação de Instrutor`;
      body = `Exmo(a). Sr(a). ${draft.instructorName},\n\nFoi instaurado o Processo Disciplinar **${draft.code}** referente ao trabalhador **${draft.employeeName}** (${draft.employeeMec}), departamento *${draft.employeeDepartment || 'Geral'}*.\n\n**Categoria:** ${draft.infractionCategory}\n**Data de Conhecimento:** ${formatDatePt(draft.knowledgeDate)}\n**Prazo (Conforme Legislação Laboral Vigente):** Cumprir rigorosamente o limite de ${company.prescriptionDays || 22} dias úteis e os prazos legais de convocatória e decisão.${attachmentNotice}`;
    } else if (activePhase === 'convocatoria' || activePhase === 'entrevista') {
      subject = `[${draft.code}] Convocatória para Entrevista Disciplinar — ${formatDatePt(draft.interviewDate)} às ${draft.interviewTime || '10:00'}`;
      body = `Exmo(a). Sr(a). ${draft.employeeName},\n\nFica formalmente notificado(a) da marcação da entrevista disciplinar no âmbito do Processo **${draft.code}** (*Conforme Legislação Laboral Vigente*).\n\n**Data:** ${formatDatePt(draft.interviewDate)}\n**Hora:** ${draft.interviewTime || '10:00'}\n**Local:** ${draft.interviewLocation || company.address || 'Sede da Empresa'}\n**Instrutor Designado:** ${draft.instructorName}\n\nConforme Legislação Laboral Vigente, tem o direito de se fazer acompanhar por um colega de confiança ou representante sindical.${attachmentNotice}`;
    } else if (activePhase === 'decisao') {
      subject = `[${draft.code}] Comunicação Oficial de Decisão Final — ${draft.employeeName}`;
      body = `Exmo(a). Sr(a). ${draft.employeeName},\n\nComunica-se a decisão final proferida no Processo Disciplinar **${draft.code}**.\n\n**Medida Deliberada:** ${draft.finalMeasure || 'Conforme documento anexo'}\n**Data da Decisão:** ${formatDatePt(draft.decisionDate || todayIso())}${attachmentNotice}`;
    } else {
      body = `Notificação processual referente à fase **${phaseInfo.title}** do Processo Disciplinar **${draft.code}** (${draft.employeeName} — ${draft.employeeMec}).\n\n**Instrutor:** ${draft.instructorName}${attachmentNotice || '\n\nDocumento em preparação na plataforma Lexylabora.'}`;
    }

    const pdfExportOptions = hasDoc ? buildPhaseExportOptions(draft, activePhase) : null;
    setGmailModal({
      recipients,
      subject,
      body,
      pdfAttachmentGenerator: pdfExportOptions
        ? () => generatePdfBlob(pdfExportOptions)
        : undefined,
      pdfAttachmentLabel: pdfExportOptions
        ? `${draft.code} — ${phaseInfo.short}`
        : undefined,
    });
  };

  const handleDeleteProcess = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDoc(doc(db, 'disciplinaryProcesses', deleteTarget.id));
      if (activeProcessId === deleteTarget.id) setActiveProcessId(null);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        reportFirestoreError(err, OperationType.DELETE, `disciplinaryProcesses/${deleteTarget.id}`)
      );
    } finally {
      setDeleting(false);
    }
  };

  const activeProcessFollowUps = useMemo(() => {
    if (!draft) return [];
    return followUps.filter((f) => f.processId === draft.id);
  }, [followUps, draft]);

  const handleQuickFollowUpStatus = async (item: ProcessFollowUp, nextStatus: FollowUpStatus) => {
    const canModify =
      isAdmin ||
      (item.status !== 'Concluído' &&
        ((item.assignedToEmail || '').trim().toLowerCase() === normalizedUserEmail ||
          (item.authorEmail || '').trim().toLowerCase() === normalizedUserEmail));
    if (!canModify) return;
    setError(null);
    try {
      await updateDoc(doc(db, 'processFollowUps', item.id), {
        status: nextStatus,
        completedAt: nextStatus === 'Concluído' ? todayIso() : '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setError(reportFirestoreError(err, OperationType.UPDATE, `processFollowUps/${item.id}`));
    }
  };

  const openFollowUpGmail = (item: ProcessFollowUp) => {
    const recipients: GmailSuggestedRecipient[] = [];
    if (item.assignedToEmail) {
      recipients.push({
        label: `${item.assignedToName} (${dict.common.instructorRole})`,
        email: item.assignedToEmail,
        defaultChecked: true,
      });
    }
    if (company.email && company.email.toLowerCase() !== item.assignedToEmail.toLowerCase()) {
      recipients.push({
        label: `${company.companyName} (Compliance / Admin)`,
        email: company.email,
        defaultChecked: false,
      });
    }
    setGmailModal({
      recipients,
      subject: `[FOLLOW-UP ${item.processCode}] ${item.title}`,
      body: `Exmo(a). Sr(a). ${item.assignedToName},\n\nSegue lembrete de acompanhamento referente ao Processo Disciplinar **${item.processCode}** (*${item.employeeName}*).\n\n**Tipo:** ${item.entryType}\n**Diligência:** ${item.title}\n**Prazo:** ${item.dueDate ? formatDatePt(item.dueDate) : 'Sem prazo definido'}\n${item.notes ? `\n**Observações:**\n${item.notes}\n` : ''}\nPor favor, atualize o estado na plataforma **Lexylabora**.`,
    });
  };

  const processDepartments = useMemo(() => {
    const set = new Set<string>();
    processes.forEach((p) => {
      if (p.employeeDepartment) set.add(p.employeeDepartment);
    });
    return Array.from(set).sort();
  }, [processes]);

  const processCategories = useMemo(() => {
    const set = new Set<string>();
    processes.forEach((p) => {
      if (p.infractionCategory) set.add(p.infractionCategory);
    });
    return Array.from(set).sort();
  }, [processes]);

  const hasActivePdFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'Todos' ||
    assignmentFilter !== 'all' ||
    deptFilter !== 'Todos' ||
    categoryFilter !== 'Todos' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const clearPdFilters = () => {
    setSearch('');
    setStatusFilter('Todos');
    setAssignmentFilter('all');
    setDeptFilter('Todos');
    setCategoryFilter('Todos');
    setDateFrom('');
    setDateTo('');
  };

  const filteredProcesses = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = processes.filter((p) => {
      if (statusFilter !== 'Todos' && p.status !== statusFilter) return false;
      if (deptFilter !== 'Todos' && p.employeeDepartment !== deptFilter) return false;
      if (categoryFilter !== 'Todos' && p.infractionCategory !== categoryFilter) return false;
      if (!matchesDateRange(p.knowledgeDate || p.infractionDate, dateFrom, dateTo)) return false;
      const pEmail = (p.instructorEmail || '').trim().toLowerCase();
      if (assignmentFilter === 'mine') {
        if (pEmail !== normalizedUserEmail) return false;
      } else if (assignmentFilter !== 'all') {
        if (pEmail !== assignmentFilter.toLowerCase()) return false;
      }
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.employeeName.toLowerCase().includes(q) ||
        p.employeeMec.toLowerCase().includes(q) ||
        p.infractionCategory.toLowerCase().includes(q) ||
        p.employeeDepartment.toLowerCase().includes(q) ||
        p.instructorName.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, sort, (p, key) => {
      switch (key) {
        case 'code':
          return p.code;
        case 'employee':
          return p.employeeName;
        case 'infraction':
          return `${p.infractionCategory} ${p.instructorName}`;
        case 'phase':
          return getPhaseProgress(p.currentPhase);
        case 'progress':
          return getPhaseProgress(p.currentPhase);
        case 'status':
          return p.status;
      }
    });
  }, [
    processes,
    deferredSearch,
    statusFilter,
    assignmentFilter,
    deptFilter,
    categoryFilter,
    dateFrom,
    dateTo,
    normalizedUserEmail,
    sort,
  ]);

  // Compliance calculations for active process
  const complianceChecks = useMemo(() => {
    if (!draft) return null;
    const daysSinceKnowledge = countWorkingDaysBetween(draft.knowledgeDate, todayIso());
    const convocationGap = countWorkingDaysBetween(draft.convocationDate, draft.interviewDate);
    const decisionGap = countCalendarDaysBetween(
      draft.interviewDate,
      draft.decisionDate || todayIso()
    );

    const prescriptionLimit = company.prescriptionDays || 22;
    const minConvocation = company.convocationMinDays || 3;
    const maxDecision = company.decisionMaxDays || 30;

    return {
      prescription: {
        days: daysSinceKnowledge,
        limit: prescriptionLimit,
        ok:
          Boolean(draft.docAbertura) ||
          daysSinceKnowledge === null ||
          daysSinceKnowledge <= prescriptionLimit,
      },
      convocation: {
        days: convocationGap,
        limit: minConvocation,
        ok: convocationGap === null || convocationGap >= minConvocation,
      },
      decision: {
        days: decisionGap,
        limit: maxDecision,
        ok: decisionGap === null || decisionGap <= maxDecision,
      },
    };
  }, [draft, company]);

  // ==================== DETAIL WORKSPACE (6-PHASE PD) ====================
  if (draft) {
    const phaseMeta = PD_PHASES.find((p) => p.key === activePhase)!;
    const phaseI18n = dict.processes.phases[activePhase];
    const currentDocContent = draft[phaseMeta.docField] || '';
    const editable = canEditProcess(activeProcess);
    const instructorProfile = resolveInstructorProfile(draft.instructorEmail, draft.instructorName);

    return (
      <div className="space-y-6">
        {/* Top Breadcrumb & Controls */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setActiveProcessId(null)}
              className="mt-0.5 p-2 text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0"
              aria-label={dict.processes.backToList}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-blue-900">{draft.code}</span>
                <span aria-hidden="true">·</span>
                <span>{draft.employeeDepartment || dict.common.department}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    draft.status === 'Concluído'
                      ? 'text-emerald-700 font-medium'
                      : draft.status === 'Suspenso'
                      ? 'text-amber-700 font-medium'
                      : draft.status === 'Cancelado' || draft.status === 'Anulado'
                      ? 'text-rose-700 font-semibold'
                      : 'text-blue-900 font-medium'
                  }
                >
                  {tEnum(language, 'pdStatus', draft.status)}
                </span>
              </div>
              <h1 className="text-xl font-bold text-slate-900 mt-0.5">
                {draft.employeeName}{' '}
                <span className="text-sm font-mono font-normal text-slate-500">
                  ({draft.employeeMec})
                </span>
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                <span>{draft.infractionCategory}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                  <UserCheck className="w-3.5 h-3.5 text-blue-900" />
                  {dict.processes.instructorLabel}:{' '}
                  {draft.instructorName || 'Por designar no Despacho'}
                </span>
                {instructorProfile.signatureDataUrl && draft.instructorName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700">{dict.common.signatureReady}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
            {saveMessage && (
              <span className="text-xs font-medium text-emerald-700">{saveMessage}</span>
            )}
            {canCancelOrAnnulProcess(draft) && (() => {
              const meta = getProcessCancelMeta(draft);
              return (
                <button
                  type="button"
                  onClick={() => openCancelProcessModal(draft)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Ban className="w-3.5 h-3.5" />
                  {meta.actionLabel} Processo
                </button>
              );
            })()}
            {onStartSettlementForProcess &&
              draft.status !== 'Cancelado' &&
              draft.status !== 'Anulado' &&
              ((draft.finalMeasure || '').toLowerCase().includes('despedimento') ||
                draft.status === 'Concluído' ||
                activePhase === 'decisao') && (
                <button
                  type="button"
                  onClick={() => onStartSettlementForProcess(draft.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                  {dict.nav.fecho_contas}
                </button>
              )}
            <button
              type="button"
              disabled={isRecordAwaitingApproval(draft)}
              onClick={openPhaseGmailModal}
              title={
                isRecordAwaitingApproval(draft)
                  ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                  : dict.common.notifyGmail
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-40"
            >
              <Mail className="w-3.5 h-3.5 text-blue-900" />
              {dict.common.notifyGmail}
            </button>
            <select
              disabled={!editable}
              value={draft.status}
              onChange={(e) => handleSaveDraft({ status: e.target.value as PdStatus })}
              aria-label={dict.common.status}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-100"
            >
              {PD_STATUSES.filter(
                (st) => (st !== 'Cancelado' && st !== 'Anulado') || st === draft.status
              ).map((st) => (
                <option key={st} value={st}>
                  {tEnum(language, 'pdStatus', st)}
                </option>
              ))}
            </select>
            {editable && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveDraft()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? dict.common.saving : dict.common.save}
              </button>
            )}
          </div>
        </div>

        {draft.status === 'Concluído' && (
          <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/90 text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Processo Disciplinar Concluído
              </div>
              <p className="text-xs text-emerald-900">
                {draft.finalMeasure ? (
                  <>
                    <strong>Medida deliberada:</strong> {draft.finalMeasure}
                  </>
                ) : (
                  'O processo foi encerrado formalmente.'
                )}
                {draft.decisionDate ? ` · Data da decisão: ${formatDatePt(draft.decisionDate)}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              {onStartSettlementForProcess && (
                <button
                  type="button"
                  onClick={() => onStartSettlementForProcess(draft.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  {dict.nav.fecho_contas}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveProcessId(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100/60 rounded-lg whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {dict.processes.backToList}
              </button>
            </div>
          </div>
        )}

        {(draft.status === 'Cancelado' || draft.status === 'Anulado') && (
          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-950 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-800">
              <Ban className="w-4 h-4 shrink-0" />
              {draft.status === 'Anulado'
                ? 'Processo Disciplinar Concluído Anulado'
                : 'Processo Disciplinar em Curso Cancelado'}
            </div>
            <p className="text-xs text-rose-900 leading-relaxed">
              <strong>Motivo registado:</strong>{' '}
              {draft.cancellationReason || 'Sem motivo detalhado.'}
            </p>
            <p className="text-[11px] text-rose-700 font-mono">
              Registado por {draft.cancelledByName || 'Utilizador'} (
              {draft.cancelledByEmail || '—'})
              {draft.cancelledAt
                ? ` · ${new Date(draft.cancelledAt).toLocaleString('pt-AO')}`
                : ''}
            </p>
          </div>
        )}

        {isRecordAwaitingApproval(draft) && (
          <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 flex items-start gap-2.5 text-xs">
            <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {draft.approvalStatus === 'rejeitado'
                  ? 'Acto rejeitado pelo Administrador Superior Hierárquico — Rever conteúdo'
                  : 'Processo / Acto Sensível a aguardar Aprovação do Administrador Superior Hierárquico'}
              </p>
              <p className="text-amber-900 mt-0.5">
                {draft.approvalStatus === 'rejeitado' && draft.approvalNote
                  ? `Motivo: ${draft.approvalNote}`
                  : 'Enquanto aguardar validação no separador «Aprovações Superiores», a impressão final A4, assinatura electrónica, envio ao Contencioso e notificação por Gmail ficam bloqueados.'}
              </p>
            </div>
          </div>
        )}

        {!editable &&
          activeProcess?.status !== 'Arquivado' &&
          activeProcess?.status !== 'Cancelado' &&
          activeProcess?.status !== 'Anulado' && (
            <div className="p-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
              {dict.processes.readOnlyNotice} ({draft.instructorName})
            </div>
          )}

        {/* Compliance — Conforme Legislação Laboral Vigente Deadlines Strip */}
        {complianceChecks && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4 divide-y md:divide-y-0 md:divide-x divide-slate-100">
            <div className="pt-1 md:pt-0">
              <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {dict.processes.deadlinePrescription}
              </p>
              <p
                className={`text-sm font-semibold mt-1 tabular-nums ${
                  complianceChecks.prescription.ok ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {draft.docAbertura
                  ? dict.processes.prescriptionOpened
                  : complianceChecks.prescription.days !== null
                  ? `${complianceChecks.prescription.days} / ${complianceChecks.prescription.limit} ${dict.processes.workingDays}`
                  : dict.processes.defineKnowledgeDate}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {dict.processes.knowledgeDateLabel}: {formatDatePt(draft.knowledgeDate)}
              </p>
            </div>

            <div className="pt-3 md:pt-0 md:pl-4">
              <p className="text-xs font-medium text-slate-500">
                {dict.processes.deadlineConvocation} ({complianceChecks.convocation.limit}{' '}
                {dict.processes.workingDays})
              </p>
              <p
                className={`text-sm font-semibold mt-1 tabular-nums ${
                  complianceChecks.convocation.days === null
                    ? 'text-slate-600'
                    : complianceChecks.convocation.ok
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {complianceChecks.convocation.days === null
                  ? dict.processes.pendingSchedule
                  : complianceChecks.convocation.ok
                  ? `${dict.processes.compliantDays} (${complianceChecks.convocation.days} ${dict.processes.workingDays})`
                  : `${dict.processes.attentionDays} (${complianceChecks.convocation.days} ${dict.processes.workingDays})`}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {dict.processes.phases.convocatoria.short}: {formatDatePt(draft.convocationDate)} ·{' '}
                {dict.processes.phases.entrevista.short}: {formatDatePt(draft.interviewDate)}
              </p>
            </div>

            <div className="pt-3 md:pt-0 md:pl-4">
              <p className="text-xs font-medium text-slate-500">
                {dict.processes.deadlineDecision} ({complianceChecks.decision.limit}{' '}
                {dict.processes.days})
              </p>
              <p
                className={`text-sm font-semibold mt-1 tabular-nums ${
                  complianceChecks.decision.days === null
                    ? 'text-slate-600'
                    : complianceChecks.decision.ok
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {complianceChecks.decision.days === null
                  ? dict.processes.awaitingInterview
                  : complianceChecks.decision.ok
                  ? `${dict.processes.withinDeadline} (${complianceChecks.decision.days} ${dict.processes.days})`
                  : `${dict.processes.deadlineExceeded} (${complianceChecks.decision.days} ${dict.processes.days})`}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {dict.processes.measureLabel}: {draft.finalMeasure || dict.processes.measurePending}
              </p>
            </div>
          </div>
        )}

        {/* Horizontal 6-Phase Navigation */}
        <VerticalTabsLayout
          orientation="horizontal"
          ariaLabel="Fases do Processo Disciplinar"
          activeTabId={activePhase}
          onSelectTab={(id) => {
            const nextKey = id as ActivePhaseKey;
            const nextPhase = PD_PHASES.find((p) => p.key === nextKey);
            const hasDoc = nextPhase ? Boolean(draft[nextPhase.docField]?.trim()) : false;
            setActivePhase(nextKey);
            setPhaseExtraNotes('');
            setDocViewMode(hasDoc ? 'preview' : 'edit');
          }}
          tabs={PD_PHASES.map((phase) => ({
            id: phase.key,
            stepPrefix: `0${phase.step}`,
            label: dict.processes.phases[phase.key].short,
            completed: Boolean(draft[phase.docField]?.trim()),
          }))}
          completedIcon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
        >

        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* Active Phase Main Panel */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{phaseI18n.title}</h2>
              <p className="text-sm text-slate-600 mt-0.5">{phaseI18n.subtitle}</p>
              <p className="text-xs text-blue-900 font-medium mt-1.5">{phaseI18n.lgtNote}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              {currentDocContent.trim() && editable && (
                <button
                  type="button"
                  disabled={translating || generating}
                  onClick={handleTranslateActiveDoc}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  {translating ? (
                    <CircularProgressRing
                      percent={aiProgress?.percent ?? 10}
                      size={18}
                      strokeWidth={2.5}
                      tone="primary"
                      showPercent={false}
                    />
                  ) : (
                    <Languages className="w-3.5 h-3.5 text-blue-900" />
                  )}
                  <span className="tabular-nums">
                    {translating
                      ? `${dict.common.translating} ${aiProgress?.percent ?? 0}%`
                      : dict.common.translateAi}
                  </span>
                </button>
              )}
              {activePhase === 'convocatoria' && currentDocContent.trim() && (
                <button
                  type="button"
                  disabled={isRecordAwaitingApproval(draft)}
                  onClick={() => setConvSignOpen(true)}
                  title={
                    isRecordAwaitingApproval(draft)
                      ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                      : 'Assinatura Electrónica'
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap disabled:opacity-40"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  Assinatura Electrónica
                </button>
              )}
              {currentDocContent.trim() &&
                draft.status !== 'Cancelado' &&
                draft.status !== 'Anulado' &&
                (activePhase === 'abertura' ||
                  activePhase === 'convocatoria' ||
                  activePhase === 'acta' ||
                  activePhase === 'decisao') && (
                  <button
                    type="button"
                    disabled={sendingContenciosoPortal || isRecordAwaitingApproval(draft)}
                    onClick={async () => {
                      const emp = employees.find((e) => e.id === draft.employeeId);
                      if (!emp) {
                        onNotifyToast?.({
                          title: 'Trabalhador não encontrado',
                          body: 'Não foi possível localizar a ficha do trabalhador para envio ao Portal.',
                          tone: 'warning',
                        });
                        return;
                      }
                      const phaseCategoryMap: Record<
                        'abertura' | 'convocatoria' | 'acta' | 'decisao',
                        { category: DisciplinaryDeliveryActKind; label: string }
                      > = {
                        abertura: {
                          category: 'despacho_abertura',
                          label: 'Despacho de Abertura',
                        },
                        convocatoria: {
                          category: 'convocatoria',
                          label: 'Convocatória Disciplinar',
                        },
                        acta: {
                          category: 'acta_entrevista',
                          label: 'Acta de Entrevista Disciplinar',
                        },
                        decisao: {
                          category: 'decisao_disciplinar',
                          label: 'Comunicado de Decisão Disciplinar',
                        },
                      };
                      const meta = phaseCategoryMap[activePhase];
                      setSendingContenciosoPortal(true);
                      try {
                        const existingPortal =
                          workerPortals.find((p) => p.employeeId === emp.id) || null;
                        let attachmentName: string | undefined;
                        let attachmentMime: string | undefined;
                        let attachmentDataUrl: string | undefined;
                        try {
                          const { blob, filename } = await generatePdfBlob(
                            buildPhaseExportOptions(draft, activePhase)
                          );
                          const safeUrl = await pdfBlobToSafeInlineDataUrl(blob);
                          if (safeUrl) {
                            attachmentName = filename;
                            attachmentMime = 'application/pdf';
                            attachmentDataUrl = safeUrl;
                          }
                        } catch (pdfErr) {
                          console.warn('[DisciplinaryProcessesView] Falha ao anexar PDF oficial ao Contencioso:', pdfErr);
                        }
                        await sendDisciplinaryActToWorkerPortal({
                          ownerId: workspaceOwnerId,
                          company,
                          employee: emp,
                          existingPortal,
                          category: meta.category,
                          title: `${meta.label} — Processo ${draft.code}`,
                          documentCode: draft.code,
                          summary: `Processo Disciplinar ${draft.code} · ${draft.infractionCategory}`,
                          documentContent: currentDocContent.trim(),
                          sourceType: 'disciplinary',
                          sourceId: draft.id,
                          attachmentName,
                          attachmentMime,
                          attachmentDataUrl,
                          sentByName: currentUserName,
                          sentByEmail: currentUserEmail,
                        });
                        onNotifyToast?.({
                          title: 'Enviado em PDF ao Contencioso do Trabalhador',
                          body: `"${meta.label}" (${draft.code}) já está disponível em PDF oficial no menu Contencioso de ${emp.fullName}.`,
                          tone: 'success',
                        });
                      } catch (err) {
                        onNotifyToast?.({
                          title: 'Erro ao enviar para o Portal',
                          body:
                            err instanceof Error
                              ? err.message
                              : 'Não foi possível enviar o acto disciplinar para o Portal.',
                          tone: 'critical',
                        });
                      } finally {
                        setSendingContenciosoPortal(false);
                      }
                    }}
                    title="Enviar esta peça directamente para o menu Contencioso do Portal do Trabalhador"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg whitespace-nowrap disabled:opacity-50"
                  >
                    {sendingContenciosoPortal ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Enviar p/ Contencioso (Portal)
                  </button>
                )}
              {currentDocContent.trim() && (
                <button
                  type="button"
                  disabled={isRecordAwaitingApproval(draft)}
                  title={
                    isRecordAwaitingApproval(draft)
                      ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                      : dict.processes.emitA4
                  }
                  onClick={() => {
                    const phasePrint = buildPhasePrintData(draft, activePhase);
                    setPrintDoc({
                      title: phasePrint.title,
                      ref: phasePrint.ref,
                      date: phasePrint.date,
                      content: phasePrint.content,
                      workerReceipt: phasePrint.workerReceipt,
                      signerName: phasePrint.signerName,
                      signerRole: phasePrint.signerRole,
                      signerSignatureUrl: phasePrint.signerSignatureUrl,
                      isInstructorSigned: phasePrint.isInstructorSigned,
                      blankSignatureSpace: phasePrint.blankSignatureSpace,
                      workerSignatureInfo: phasePrint.workerSignatureInfo,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-40"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {dict.processes.emitA4}
                </button>
              )}
              {editable && (
                <GenerateEngineMenuButton
                  generating={generating}
                  disabled={translating}
                  progressPercent={aiProgress?.percent ?? 0}
                  generatingLabel={dict.processes.generatingPhaseAi}
                  buttonLabel="Gerar"
                  onSelectEngine={(engine) => void handleGeneratePhaseDoc(engine)}
                  onOpenSettings={onOpenAiSettings}
                  size="md"
                />
              )}
            </div>
          </div>

          {/* Convocatória Electronic Signature Reception Status Strip */}
          {activePhase === 'convocatoria' &&
            (() => {
              const summary = getConvocationSigSummary(draft.id, draft.employeeName);
              const { worker, witnessSignedCount } = summary;
              const state = draft.convocationSignatureState;
              if (!worker && !state) return null;
              const isSigned = worker?.status === 'signed' || state === 'signed_worker';
              const isWitnessed = witnessSignedCount === 2 || state === 'witnessed_refusal';
              const isRefused =
                !isSigned &&
                !isWitnessed &&
                (worker?.status === 'refused' || state === 'refused_pending_witnesses');
              return (
                <div
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isSigned
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : isWitnessed
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : isRefused
                      ? 'bg-red-50 border-red-200 text-red-950'
                      : 'bg-blue-50/70 border-blue-200 text-blue-950'
                  }`}
                >
                  <div className="flex items-start gap-2.5 text-xs">
                    {isSigned ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    ) : isRefused ? (
                      <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-4 h-4 text-blue-800 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <p className="font-semibold">
                        {isSigned
                          ? `Convocatória assinada electronicamente por ${worker?.signerName || draft.employeeName}`
                          : isWitnessed
                          ? 'Entrega da Convocatória certificada por 2 testemunhas (recusa do trabalhador)'
                          : isRefused
                          ? `Trabalhador recusou assinar a Convocatória (${witnessSignedCount}/2 testemunhas)`
                          : 'Convocatória enviada por e-mail — aguardando assinatura electrónica do trabalhador'}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] opacity-90">
                        {worker?.signedAtIso && (
                          <span className="font-mono">
                            {formatSignDateTimeWithSeconds(worker.signedAtIso)}
                          </span>
                        )}
                        {worker?.signedCopySentAtIso && (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                            <Paperclip className="w-3 h-3" />
                            Anexo PDF enviado em{' '}
                            {formatSignDateTimeWithSeconds(worker.signedCopySentAtIso)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConvSignOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-lg shrink-0"
                  >
                    <FileSignature className="w-3.5 h-3.5 text-emerald-700" />
                    {isSigned || isWitnessed
                      ? 'Gerir / Enviar Anexo PDF'
                      : isRefused
                      ? 'Acionar Testemunhas'
                      : 'Ver Estado / Reenviar'}
                  </button>
                </div>
              );
            })()}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Structured Inputs + Audio/Written Entry */}
            <div className="lg:col-span-5 space-y-4">
              {activePhase === 'abertura' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblInfractionDate}
                      </label>
                      <input
                        type="date"
                        disabled={!editable}
                        value={draft.infractionDate}
                        onChange={(e) => setDraft({ ...draft, infractionDate: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblKnowledgeDate}
                      </label>
                      <input
                        type="date"
                        disabled={!editable}
                        value={draft.knowledgeDate}
                        onChange={(e) => setDraft({ ...draft, knowledgeDate: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.instructorLabel}
                      {!draft.docAbertura?.trim() ? ' *' : ''}
                    </label>
                    {!draft.docAbertura?.trim() && editable ? (
                      <>
                        {isAdmin ? (
                          <select
                            value={(draft.instructorEmail || '').toLowerCase()}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) {
                                setDraft({
                                  ...draft,
                                  instructorName: '',
                                  instructorEmail: '',
                                });
                                return;
                              }
                              const selected = instructorOptions.find((o) => o.email === val);
                              if (selected) {
                                setDraft({
                                  ...draft,
                                  instructorName: selected.name,
                                  instructorEmail: selected.email,
                                });
                              }
                            }}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                          >
                            <option value="">Seleccionar instrutor para o Despacho...</option>
                            {draft.instructorEmail &&
                              !instructorOptions.some(
                                (o) => o.email === (draft.instructorEmail || '').toLowerCase()
                              ) && (
                                <option value={(draft.instructorEmail || '').toLowerCase()}>
                                  {draft.instructorName}
                                  {draft.instructorEmail ? ` (${draft.instructorEmail})` : ''}
                                </option>
                              )}
                            {instructorOptions.map((opt) => (
                              <option key={opt.email} value={opt.email}>
                                {opt.name} — {opt.roleLabel} ({opt.email})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <select
                            value={(draft.instructorEmail || '').toLowerCase()}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) {
                                setDraft({
                                  ...draft,
                                  instructorName: '',
                                  instructorEmail: '',
                                });
                                return;
                              }
                              setDraft({
                                ...draft,
                                instructorName: defaultInstructorName,
                                instructorEmail: normalizedUserEmail,
                              });
                            }}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                          >
                            <option value="">Seleccionar instrutor para o Despacho...</option>
                            <option value={normalizedUserEmail}>
                              {defaultInstructorName} ({normalizedUserEmail})
                            </option>
                          </select>
                        )}
                      </>
                    ) : (
                      <div className="space-y-1">
                        <input
                          type="text"
                          disabled
                          value={
                            draft.instructorName
                              ? `${draft.instructorName}${draft.instructorEmail ? ` (${draft.instructorEmail})` : ''}`
                              : 'Por designar'
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 rounded-lg text-slate-700"
                        />
                        {draft.docAbertura?.trim() && (
                          <p className="text-[11px] text-slate-500">
                            Para alterar o instrutor, utilize o menu{' '}
                            <span className="font-semibold text-slate-700">
                              Atribuições e Follow-Up
                            </span>
                            .
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!editable}
                      checked={draft.preventiveSuspension}
                      onChange={(e) =>
                        setDraft({ ...draft, preventiveSuspension: e.target.checked })
                      }
                      className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                    />
                    {dict.processes.lblPreventiveSuspension}
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.lblFactsInput}
                    </label>
                    <RichTextTextarea
                      variant="compact"
                      rows={6}
                      language={language}
                      disabled={!editable}
                      value={draft.factsInput}
                      onChange={(nextVal) => setDraft({ ...draft, factsInput: nextVal })}
                    />
                    {editable && (
                      <div className="mt-2">
                        <AudioRecorderButton
                          language={language}
                          context="Factos para Despacho de Abertura do Processo Disciplinar"
                          onTranscribed={(text) =>
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    factsInput: prev.factsInput
                                      ? `${prev.factsInput}\n${text}`
                                      : text,
                                  }
                                : prev
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {activePhase === 'convocatoria' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblConvocationDate}
                      </label>
                      <input
                        type="date"
                        disabled={!editable}
                        value={draft.convocationDate}
                        onChange={(e) => setDraft({ ...draft, convocationDate: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblInterviewDate}
                      </label>
                      <input
                        type="date"
                        disabled={!editable}
                        value={draft.interviewDate}
                        onChange={(e) => setDraft({ ...draft, interviewDate: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblInterviewTime}
                      </label>
                      <input
                        type="time"
                        disabled={!editable}
                        value={draft.interviewTime}
                        onChange={(e) => setDraft({ ...draft, interviewTime: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblInterviewLocation}
                      </label>
                      <input
                        type="text"
                        disabled={!editable}
                        value={draft.interviewLocation}
                        onChange={(e) => setDraft({ ...draft, interviewLocation: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.lblChargeDetails}
                    </label>
                    <RichTextTextarea
                      variant="compact"
                      rows={6}
                      language={language}
                      disabled={!editable}
                      value={draft.factsInput}
                      onChange={(nextVal) => setDraft({ ...draft, factsInput: nextVal })}
                    />
                    {editable && (
                      <div className="mt-2">
                        <AudioRecorderButton
                          language={language}
                          context="Complemento factual para Convocatória e Nota de Culpa"
                          onTranscribed={(text) =>
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    factsInput: prev.factsInput
                                      ? `${prev.factsInput}\n${text}`
                                      : text,
                                  }
                                : prev
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {(activePhase === 'entrevista' || activePhase === 'acta') && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblInterviewDate}
                      </label>
                      <input
                        type="date"
                        disabled={!editable}
                        value={draft.interviewDate}
                        onChange={(e) => setDraft({ ...draft, interviewDate: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {dict.processes.lblInterviewTime}
                      </label>
                      <input
                        type="time"
                        disabled={!editable}
                        value={draft.interviewTime}
                        onChange={(e) => setDraft({ ...draft, interviewTime: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!editable}
                      checked={draft.workerPresent}
                      onChange={(e) => setDraft({ ...draft, workerPresent: e.target.checked })}
                      className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                    />
                    {dict.processes.lblWorkerPresent}
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.lblAccompaniedBy}
                    </label>
                    <input
                      type="text"
                      disabled={!editable}
                      value={draft.workerAccompaniedBy}
                      onChange={(e) => setDraft({ ...draft, workerAccompaniedBy: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.lblInterviewNotes}
                    </label>
                    <RichTextTextarea
                      variant="compact"
                      rows={7}
                      language={language}
                      disabled={!editable}
                      value={draft.interviewNotes}
                      onChange={(nextVal) => setDraft({ ...draft, interviewNotes: nextVal })}
                    />
                    {editable && (
                      <div className="mt-2">
                        <AudioRecorderButton
                          language={language}
                          context="Audição / Entrevista Disciplinar Conforme Legislação Laboral Vigente"
                          onTranscribed={(text) =>
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    interviewNotes: prev.interviewNotes
                                      ? `${prev.interviewNotes}\n${text}`
                                      : text,
                                  }
                                : prev
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {(activePhase === 'relatorio' || activePhase === 'decisao') && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.lblFinalMeasure}
                    </label>
                    <select
                      disabled={!editable}
                      value={draft.finalMeasure}
                      onChange={(e) => setDraft({ ...draft, finalMeasure: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                    >
                      <option value="">{dict.processes.selectMeasure}</option>
                      {FINAL_MEASURES_LGT.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.lblDecisionDate}
                    </label>
                    <input
                      type="date"
                      disabled={!editable}
                      value={draft.decisionDate}
                      onChange={(e) => setDraft({ ...draft, decisionDate: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>

                  {onStartSettlementForProcess &&
                    (draft.finalMeasure || '').toLowerCase().includes('despedimento') && (
                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                        <p className="text-xs font-semibold text-slate-900">
                          {dict.nav.fecho_contas}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {language === 'en'
                            ? 'This process ends in disciplinary dismissal. Open the Conforme Legislação Laboral Vigente Final Settlement calculator pre-filled with this employee and process.'
                            : language === 'fr'
                            ? 'Ce dossier aboutit à un licenciement disciplinaire. Ouvrez le calculateur de Solde de tout compte Conforme Legislação Laboral Vigente pré-rempli avec ce salarié.'
                            : language === 'es'
                            ? 'Este expediente concluye en despido disciplinario. Abra el cálculo de Finiquito Conforme Legislação Laboral Vigente precargado con este trabajador.'
                            : 'Este processo prevê despedimento disciplinar. Abra o cálculo de Fecho de Contas (Conforme Legislação Laboral Vigente) já preenchido com os dados deste trabalhador e processo.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => onStartSettlementForProcess(draft.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          {language === 'en'
                            ? 'Calculate Final Settlement'
                            : language === 'fr'
                            ? 'Calculer le solde final'
                            : language === 'es'
                            ? 'Calcular Finiquito'
                            : 'Calcular Fecho de Contas'}
                        </button>
                      </div>
                    )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {dict.processes.lblAdditionalReasoning}
                    </label>
                    <RichTextTextarea
                      variant="compact"
                      rows={6}
                      language={language}
                      disabled={!editable}
                      value={phaseExtraNotes}
                      onChange={(nextVal) => setPhaseExtraNotes(nextVal)}
                    />
                    {editable && (
                      <div className="mt-2">
                        <AudioRecorderButton
                          language={language}
                          context={`Orientações para ${phaseI18n.short}`}
                          onTranscribed={(text) =>
                            setPhaseExtraNotes((prev) => (prev ? `${prev}\n${text}` : text))
                          }
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Additional phase-specific dictation for phases 1-4 */}
              {activePhase !== 'relatorio' && activePhase !== 'decisao' && editable && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {dict.processes.lblExtraAiNotes}
                  </label>
                  <input
                    type="text"
                    value={phaseExtraNotes}
                    onChange={(e) => setPhaseExtraNotes(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>

            {/* Right Column: Richly Formatted Preview (with Company Logo) / Editor */}
            <div className="lg:col-span-7 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-semibold text-slate-700">
                  {phaseI18n.short} — {draft.code}
                </span>

                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg max-w-full overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setDocViewMode('preview')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      docViewMode === 'preview'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {dict.common.formattedPreview}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocViewMode('edit')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      docViewMode === 'edit'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {dict.common.editText}
                  </button>
                </div>
              </div>

              {docViewMode === 'preview' ? (
                <div className="flex-1 min-h-[460px] bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm overflow-y-auto">
                  {/* Live Corporate Letterhead with Company Logo */}
                  <div className="flex items-start justify-between gap-4 pb-4 mb-5 border-b-2 border-slate-900">
                    <div className="flex items-center gap-3.5">
                      {company.logoDataUrl ? (
                        <img
                          src={company.logoDataUrl}
                          alt={company.companyName}
                          className="h-12 w-auto max-w-[140px] object-contain"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-blue-900 text-white font-bold text-sm flex items-center justify-center shrink-0">
                          {company.companyName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-bold text-slate-900">{company.companyName}</p>
                        <p className="text-[11px] text-slate-500">
                          {company.nif ? `NIF: ${company.nif}` : ''}
                          {company.nif && company.city ? ' · ' : ''}
                          {company.city || ''}
                        </p>
                      </div>
                    </div>
                    <div className="text-right text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                      <p className="font-semibold text-slate-800">
                        {draft.code}/F0{phaseMeta.step}
                      </p>
                      <p>{formatDatePt(todayIso())}</p>
                    </div>
                  </div>

                  {generating || translating ? (
                    <DocumentGenerationProgress
                      percent={aiProgress?.percent ?? 8}
                      title={
                        translating
                          ? `A adaptar idioma — ${phaseI18n.short} (${draft.code})`
                          : `A gerar ${phaseI18n.title}`
                      }
                      stage={
                        aiProgress?.stage || 'A analisar factos e enquadramento conforme Legislação Laboral Vigente...'
                      }
                      charCount={aiProgress?.charCount}
                      onCancel={cancelActiveGeneration}
                      cancelLabel={dict.common.cancel}
                    />
                  ) : currentDocContent.trim() ? (
                    <>
                      <RichLegalText
                        text={stripTrailingDuplicateSignatureBlock(currentDocContent, {
                          signerName:
                            activePhase === 'abertura' || activePhase === 'decisao'
                              ? company.legalRepresentative || instructorProfile.name
                              : instructorProfile.name,
                          signerRole:
                            activePhase === 'abertura' || activePhase === 'decisao'
                              ? company.legalRepresentativeRole
                              : instructorProfile.role,
                          companyName: company.companyName,
                          companyLegalRep: company.legalRepresentative,
                          companyLegalRepRole: company.legalRepresentativeRole,
                          employeeName: activeProcess?.employeeName,
                        })}
                      />

                      {/* Live Signature + Stamp Preview Strip */}
                      <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-end justify-between gap-6">
                        <div className="text-center min-w-[200px]">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                            {activePhase === 'abertura' || activePhase === 'decisao'
                              ? dict.document.employerSign
                              : dict.document.instructorSign}
                          </p>
                          <div className="h-16 flex items-end justify-center">
                            {activePhase === 'abertura' ? (
                              <div className="h-14" aria-label="Espaço em branco para assinatura do Representante Legal" />
                            ) : (activePhase === 'decisao'
                                ? company.signatureDataUrl || instructorProfile.signatureDataUrl
                                : instructorProfile.signatureDataUrl) ? (
                              <img
                                src={
                                  activePhase === 'decisao'
                                    ? company.signatureDataUrl || instructorProfile.signatureDataUrl
                                    : instructorProfile.signatureDataUrl
                                }
                                alt="Assinatura"
                                className="max-h-14 max-w-[160px] object-contain"
                              />
                            ) : (
                              <div className="h-10" />
                            )}
                          </div>
                          <div className="border-t border-slate-400 pt-1">
                            <p className="text-xs font-semibold text-slate-900">
                              {activePhase === 'abertura'
                                ? company.legalRepresentative || 'Representante Legal'
                                : activePhase === 'decisao'
                                ? company.legalRepresentative || instructorProfile.name
                                : instructorProfile.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {activePhase === 'abertura'
                                ? company.legalRepresentativeRole || 'Representante Legal'
                                : activePhase === 'decisao'
                                ? company.legalRepresentativeRole || 'Administração'
                                : instructorProfile.role}
                            </p>
                          </div>
                        </div>

                        {company.stampDataUrl ? (
                          <img
                            src={company.stampDataUrl}
                            alt="Carimbo Oficial"
                            className="max-h-20 max-w-[120px] object-contain opacity-90"
                          />
                        ) : (
                          <div className="px-3 py-2 border-2 border-dashed border-blue-900/40 rounded-lg text-center text-[10px] font-mono text-blue-900/70 uppercase">
                            <p className="font-bold">{company.companyName}</p>
                            <p>{company.stampText || 'RH & Compliance'}</p>
                          </div>
                        )}
                      </div>

                      <div className="mt-5 pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                        <span className="min-w-0">{buildCompanyDocumentFooterLine(company)}</span>
                        {activeProcess?.code && (
                          <span className="font-mono tabular-nums shrink-0">{activeProcess.code}</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="py-16 text-center text-sm text-slate-400">
                      {dict.processes.emptyPreviewHint}
                    </div>
                  )}
                </div>
              ) : (
                <RichTextTextarea
                  variant="full"
                  rows={16}
                  language={language}
                  disabled={!editable}
                  value={currentDocContent}
                  onChange={(nextVal) => setDraft({ ...draft, [phaseMeta.docField]: nextVal })}
                  placeholder={dict.processes.emptyPreviewHint}
                  className="flex-1"
                />
              )}

              {editable && (
                <div className="mt-4 space-y-2.5 pt-3 border-t border-slate-100">
                  {error && (
                    <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveDraft()}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                    >
                      {saving ? dict.common.saving : dict.processes.savePhase}
                    </button>
                    {activePhase === 'decisao' && draft.status === 'Concluído' ? (
                      <div className="inline-flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Processo Concluído
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveProcessId(null)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          {dict.processes.backToList}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={activePhase === 'decisao' ? handleCompleteProcess : handleAdvancePhase}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                      >
                        {activePhase === 'decisao' ? (
                          <>
                            <FileCheck2 className="w-3.5 h-3.5" />
                            {saving ? dict.common.saving : dict.processes.completePd}
                          </>
                        ) : (
                          <>
                            {saving ? dict.common.saving : dict.processes.saveAndAdvance}
                            <ChevronRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        </VerticalTabsLayout>

        {/* Process Assignment & Follow-Up Timeline Section */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-blue-900" />
                {dict.assignments.timelineTitle} ({activeProcessFollowUps.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{dict.assignments.timelineSub}</p>
            </div>
          </div>

          <FloatingActionButton
            label={dict.assignments.newFollowUp}
            shortLabel="Novo Registo"
            onClick={() => {
              setEditingFollowUp(null);
              setFollowUpModalOpen(true);
            }}
            environment="hr"
          />

          {activeProcessFollowUps.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {dict.assignments.timelineEmpty}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeProcessFollowUps.map((item) => {
                const isOverdue =
                  item.status !== 'Concluído' && Boolean(item.dueDate) && item.dueDate < todayIso();
                const canModify =
                  isAdmin ||
                  (item.status !== 'Concluído' &&
                    ((item.assignedToEmail || '').trim().toLowerCase() === normalizedUserEmail ||
                      (item.authorEmail || '').trim().toLowerCase() === normalizedUserEmail));

                return (
                  <div
                    key={item.id}
                    className="px-6 py-4 flex flex-col md:flex-row md:items-start justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">
                          {tEnum(language, 'followUpType', item.entryType)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            item.status === 'Concluído'
                              ? 'text-emerald-700 font-semibold'
                              : item.status === 'Em Andamento'
                              ? 'text-blue-900 font-semibold'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {tEnum(language, 'followUpStatus', item.status)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            item.priority === 'Urgente'
                              ? 'text-red-700 font-semibold'
                              : item.priority === 'Alta'
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-500'
                          }
                        >
                          {tEnum(language, 'followUpPriority', item.priority)}
                        </span>
                      </div>
                      <p
                        className={`text-sm font-semibold ${
                          item.status === 'Concluído'
                            ? 'text-slate-500 line-through'
                            : 'text-slate-900'
                        }`}
                      >
                        {item.title}
                      </p>
                      {item.notes && (
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                          {item.notes}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-0.5">
                        <span>
                          {dict.assignments.lblResponsible}:{' '}
                          <strong className="text-slate-700">{item.assignedToName}</strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {dict.assignments.recordedBy}: {item.authorName}
                        </span>
                        {item.dueDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono tabular-nums ${
                                isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'
                              }`}
                            >
                              {dict.assignments.dueLabel}: {formatDatePt(item.dueDate)}
                              {isOverdue ? ` (${dict.assignments.overdueTag})` : ''}
                            </span>
                          </>
                        )}
                        {item.completedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-mono tabular-nums">
                              {dict.assignments.completedLabel}: {formatDatePt(item.completedAt)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                      {canModify && item.status === 'Pendente' && (
                        <button
                          type="button"
                          onClick={() => handleQuickFollowUpStatus(item, 'Em Andamento')}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                        >
                          {dict.assignments.markInProgress}
                        </button>
                      )}
                      {canModify && item.status !== 'Concluído' && (
                        <button
                          type="button"
                          onClick={() => handleQuickFollowUpStatus(item, 'Concluído')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {dict.assignments.markCompleted}
                        </button>
                      )}
                      {isAdmin && item.status === 'Concluído' && (
                        <button
                          type="button"
                          onClick={() => handleQuickFollowUpStatus(item, 'Pendente')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {dict.assignments.reopenTask}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openFollowUpGmail(item)}
                        title={dict.assignments.remindGmail}
                        className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                      >
                        <Mail className="w-4 h-4" />
                      </button>
                      {canModify && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFollowUp(item);
                            setFollowUpModalOpen(true);
                          }}
                          title={dict.common.edit}
                          className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Create / Edit Follow-Up Modal */}
        <FollowUpFormModal
          open={followUpModalOpen}
          onClose={() => {
            setFollowUpModalOpen(false);
            setEditingFollowUp(null);
          }}
          workspaceOwnerId={workspaceOwnerId}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          isAdmin={isAdmin}
          language={language}
          processes={processes}
          instructorOptions={instructorOptions}
          lockedProcess={draft}
          editingFollowUp={editingFollowUp}
        />

        {/* Printable Document Modal */}
        {printDoc && (
          <DocumentPrintModal
            open={Boolean(printDoc)}
            onClose={() => setPrintDoc(null)}
            language={language}
            documentTitle={printDoc.title}
            referenceCode={printDoc.ref}
            issuedDate={printDoc.date}
            content={printDoc.content}
            company={company}
            employeeName={draft.employeeName}
            employeeMec={draft.employeeMec}
            signerName={printDoc.signerName}
            signerRole={printDoc.signerRole}
            signerSignatureUrl={printDoc.signerSignatureUrl}
            isInstructorSigned={printDoc.isInstructorSigned}
            includeWorkerReceipt={printDoc.workerReceipt}
            blankSignatureSpace={printDoc.blankSignatureSpace}
            workerSignatureInfo={printDoc.workerSignatureInfo}
          />
        )}

        {/* Electronic Signature Modal for Convocatória */}
        <ConvocationSignatureModal
          open={convSignOpen}
          onClose={() => setConvSignOpen(false)}
          workspaceOwnerId={workspaceOwnerId}
          language={language}
          company={company}
          process={draft}
          employee={employees.find((e) => e.id === draft.employeeId)}
          employees={employees}
          teamMembers={teamMembers}
          tickets={convocationSignatures.filter((t) => t.processId === draft.id)}
          instructorProfile={instructorProfile}
        />

        {/* Gmail Notification Modal */}
        {gmailModal && (
          <GmailNotifyModal
            open={Boolean(gmailModal)}
            onClose={() => setGmailModal(null)}
            language={language}
            companyName={company.companyName}
            suggestedRecipients={gmailModal.recipients}
            defaultSubject={gmailModal.subject}
            defaultBody={gmailModal.body}
            pdfAttachmentGenerator={gmailModal.pdfAttachmentGenerator}
            pdfAttachmentLabel={gmailModal.pdfAttachmentLabel}
          />
        )}

        {cancelProcessModalNode}
      </div>
    );
  }

  // ==================== LIST VIEW OF DISCIPLINARY PROCESSES ====================
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            {dict.processes.title}
          </h1>
          {dict.processes.subtitle && (
            <p className="text-sm text-slate-500 mt-1">{dict.processes.subtitle}</p>
          )}
        </div>
      </div>

      <FloatingActionButton
        label={dict.processes.openNewPd}
        shortLabel="Novo Processo"
        disabled={employees.length === 0}
        onClick={() => openCreatePdModal()}
        environment="hr"
      />

      {listError && (
        <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {listError}
          </span>
          <button
            type="button"
            onClick={() => setListError(null)}
            className="text-red-700 hover:underline font-medium shrink-0"
          >
            {dict.common.close}
          </button>
        </div>
      )}

      {/* Filters (Search + Instructor Oversight Filter + Date/Dept/Category + Status) */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.processes.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Admin & Instructor Case Scope Filter */}
            <select
              value={assignmentFilter}
              onChange={(e) => setAssignmentFilter(e.target.value)}
              aria-label={dict.processes.instructorLabel}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="all">{dict.processes.assignedFilterAll}</option>
              <option value="mine">{dict.processes.assignedFilterMine}</option>
              {instructorOptions
                .filter((opt) => opt.email !== normalizedUserEmail)
                .map((opt) => (
                  <option key={opt.email} value={opt.email}>
                    {dict.common.byInstructor}: {opt.name}
                  </option>
                ))}
            </select>

            {processDepartments.length > 0 && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label={dict.common.department}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              >
                <option value="Todos">{dict.common.allDepartments}</option>
                {processDepartments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}

            {processCategories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Categoria da Infraçcão"
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900 max-w-[200px]"
              >
                <option value="Todos">Todas as infracções</option>
                {processCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(['Todos', ...PD_STATUSES] as const).map((st) => (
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
                  {st === 'Todos' ? dict.common.all : tEnum(language, 'pdStatus', st)}
                </button>
              ))}
            </div>

            <DateRangeFilter
              label="Data:"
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

          {hasActivePdFilters && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {filteredProcesses.length} de {processes.length}
              </span>
              <button
                type="button"
                onClick={clearPdFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-md hover:bg-slate-100 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar filtros
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Processes Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredProcesses.length === 0 ? (
          <div className="px-6 py-14 text-center max-w-md mx-auto">
            <Scale className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-900">
              {dict.processes.emptyTitle}
            </h3>
            <p className="text-sm text-slate-500 mt-1 mb-5">
              {employees.length === 0
                ? dict.processes.emptyNoEmpSub
                : dict.processes.emptySub}
            </p>
            {employees.length > 0 && (
              <button
                type="button"
                onClick={() => openCreatePdModal()}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                {dict.processes.openNewPd}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <SortableTh
                    label={dict.processes.colCode}
                    sortKey="code"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.processes.colAccused}
                    sortKey="employee"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 min-w-[260px] whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.processes.colInfractionInstructor}
                    sortKey="infraction"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 min-w-[200px]"
                  />
                  <SortableTh
                    label={dict.processes.colPhase}
                    sortKey="phase"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.processes.colProgress}
                    sortKey="progress"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.processes.colStatus}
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
                {filteredProcesses.map((p) => {
                  const pct = getPhaseProgress(p.currentPhase);
                  const isMine =
                    (p.instructorEmail || '').trim().toLowerCase() === normalizedUserEmail;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-blue-900 tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setActiveProcessId(p.id)}
                          className="hover:underline"
                        >
                          {p.code}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 min-w-[260px]">
                        <button
                          type="button"
                          onClick={() => setActiveProcessId(p.id)}
                          className="font-medium text-slate-900 hover:text-blue-900 text-left whitespace-nowrap"
                        >
                          {p.employeeName}
                        </button>
                        <p className="text-xs text-slate-500 whitespace-nowrap">
                          {p.employeeMec} · {p.employeeDepartment || '—'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 min-w-[200px]">
                        <p className="text-slate-800 text-xs font-medium">{p.infractionCategory}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className={isMine ? 'text-blue-900 font-medium' : 'text-slate-700'}>
                            {p.instructorName || 'Por designar'}
                          </span>
                          {' · '}
                          <span className="font-mono tabular-nums">
                            {formatDatePt(p.knowledgeDate)}
                          </span>
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {p.currentPhase === 'concluido'
                          ? dict.processes.concludedPhase
                          : dict.processes.phases[p.currentPhase].short}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-900 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono text-slate-500 tabular-nums">
                            {pct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium">
                        <div className="flex flex-col gap-0.5">
                          <span
                            className={`whitespace-nowrap ${
                              p.status === 'Concluído'
                                ? 'text-emerald-700'
                                : p.status === 'Em Curso'
                                ? 'text-blue-900'
                                : p.status === 'Suspenso'
                                ? 'text-amber-700'
                                : p.status === 'Cancelado' || p.status === 'Anulado'
                                ? 'text-rose-700 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            {tEnum(language, 'pdStatus', p.status)}
                          </span>
                          {(p.status === 'Cancelado' || p.status === 'Anulado') &&
                            p.cancellationReason && (
                              <span
                                title={p.cancellationReason}
                                className="text-[11px] font-normal text-rose-700/90 line-clamp-2 max-w-[220px]"
                              >
                                Motivo: {p.cancellationReason}
                              </span>
                            )}
                          {p.status !== 'Cancelado' && p.status !== 'Anulado' && (
                            <>
                              {p.convocationSignatureState === 'signed_worker' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 whitespace-nowrap">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Convocatória assinada
                                </span>
                              )}
                              {p.convocationSignatureState === 'pending_worker' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-800 whitespace-nowrap">
                                  <Clock className="w-3 h-3" />
                                  Convoc. por assinar
                                </span>
                              )}
                              {p.convocationSignatureState === 'refused_pending_witnesses' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-red-700 whitespace-nowrap">
                                  <XCircle className="w-3 h-3" />
                                  Convoc. recusada
                                </span>
                              )}
                              {p.convocationSignatureState === 'witnessed_refusal' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 whitespace-nowrap">
                                  <FileSignature className="w-3 h-3" />
                                  Convoc. c/ 2 testemunhas
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {(() => {
                            const emittedDocsCount = PD_PHASES.reduce(
                              (acc, ph) => acc + (p[ph.docField]?.trim() ? 1 : 0),
                              0
                            );
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setDocsModalError(null);
                                  setDocsModalProcessId(p.id);
                                }}
                                title="Visualizar e transferir documentos emitidos deste processo"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-md"
                              >
                                <FileText className="w-3.5 h-3.5 text-blue-900" />
                                <span>Documentos</span>
                                {emittedDocsCount > 0 && (
                                  <span className="px-1.5 py-0.5 text-[10px] leading-none font-mono font-semibold bg-white text-blue-900 border border-slate-200 rounded-full tabular-nums">
                                    {emittedDocsCount}
                                  </span>
                                )}
                              </button>
                            );
                          })()}
                          {canCancelOrAnnulProcess(p) && (() => {
                            const meta = getProcessCancelMeta(p);
                            return (
                              <button
                                type="button"
                                onClick={() => openCancelProcessModal(p)}
                                title={meta.modalTitle}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                {meta.actionLabel}
                              </button>
                            );
                          })()}
                          {onStartSettlementForProcess &&
                            p.status !== 'Cancelado' &&
                            p.status !== 'Anulado' &&
                            ((p.finalMeasure || '').toLowerCase().includes('despedimento') ||
                              p.status === 'Concluído') && (
                              <button
                                type="button"
                                onClick={() => onStartSettlementForProcess(p.id)}
                                title={dict.nav.fecho_contas}
                                aria-label={dict.nav.fecho_contas}
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md"
                              >
                                <Calculator className="w-4 h-4" />
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => setActiveProcessId(p.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md"
                          >
                            {dict.processes.conductPd}
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                          {canPermanentlyDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(p);
                              }}
                              title={dict.common.delete}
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
      </div>

      {/* Modal: Start New Disciplinary Process */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`${dict.processes.openNewPd} (${nextPdCode})`}
        subtitle={dict.processes.modalNewSubtitle}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              form="new-pd-form"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {saving ? dict.common.saving : dict.processes.openNewPd}
            </button>
          </>
        }
      >
        <form id="new-pd-form" onSubmit={handleCreateProcess} className="space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.processes.lblWorkerAccused}
              </label>
              <EmployeeSearchPicker
                employees={employees}
                required
                value={newForm.employeeId}
                onChange={(empId) => setNewForm({ ...newForm, employeeId: empId })}
                placeholder="Pesquisar trabalhador arguido por nome, nº mec., departamento..."
                ariaLabel={dict.processes.lblWorkerAccused}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.processes.lblCategory}
              </label>
              <select
                value={newForm.infractionCategory}
                onChange={(e) => setNewForm({ ...newForm, infractionCategory: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {INFRACTION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.processes.lblInfractionDate}
              </label>
              <input
                type="date"
                value={newForm.infractionDate}
                onChange={(e) => setNewForm({ ...newForm, infractionDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.processes.lblKnowledgeDate}
              </label>
              <input
                type="date"
                value={newForm.knowledgeDate}
                onChange={(e) => setNewForm({ ...newForm, knowledgeDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newForm.preventiveSuspension}
              onChange={(e) =>
                setNewForm({ ...newForm, preventiveSuspension: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
            />
            {dict.processes.lblSuspensionOpening}
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.processes.lblInitialFacts}
            </label>
            <RichTextTextarea
              variant="compact"
              rows={5}
              required
              language={language}
              value={newForm.factsInput}
              onChange={(nextVal) => setNewForm({ ...newForm, factsInput: nextVal })}
            />
            <div className="mt-2">
              <AudioRecorderButton
                language={language}
                context="Relato inicial de factos para abertura de Processo Disciplinar"
                onTranscribed={(text) =>
                  setNewForm((prev) => ({
                    ...prev,
                    factsInput: prev.factsInput ? `${prev.factsInput}\n${text}` : text,
                  }))
                }
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Gmail Modal (from List View) */}
      {gmailModal && (
        <GmailNotifyModal
          open={Boolean(gmailModal)}
          onClose={() => setGmailModal(null)}
          language={language}
          companyName={company.companyName}
          suggestedRecipients={gmailModal.recipients}
          defaultSubject={gmailModal.subject}
          defaultBody={gmailModal.body}
          pdfAttachmentGenerator={gmailModal.pdfAttachmentGenerator}
          pdfAttachmentLabel={gmailModal.pdfAttachmentLabel}
        />
      )}

      {/* Delete Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (deleting) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        title={dict.common.confirmDelete}
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteProcess}
              className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {deleting ? dict.common.saving : dict.common.confirmDelete}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {deleteError}
            </div>
          )}
          <p className="text-sm text-slate-600">
            {dict.processes.deleteConfirmText}{' '}
            <strong className="font-mono text-slate-900">{deleteTarget?.code}</strong> —{' '}
            <strong className="text-slate-900">{deleteTarget?.employeeName}</strong>
          </p>
        </div>
      </Modal>

      {cancelProcessModalNode}

      {/* Modal: Emitted Documents List (click document to download) */}
      <Modal
        open={Boolean(docsModalProcess)}
        onClose={() => {
          if (downloadingDocKey) return;
          setDocsModalProcessId(null);
          setDocsModalError(null);
        }}
        title={
          docsModalProcess
            ? `Documentos Emitidos — ${docsModalProcess.code}`
            : 'Documentos Emitidos'
        }
        subtitle={
          docsModalProcess
            ? `${docsModalProcess.employeeName} (${docsModalProcess.employeeMec}) · ${docsModalProcess.infractionCategory}`
            : undefined
        }
        size="lg"
        footer={
          <div className="flex items-center justify-between w-full gap-3">
            {docsModalProcess ? (
              <button
                type="button"
                onClick={() => {
                  const targetId = docsModalProcess.id;
                  setDocsModalProcessId(null);
                  setActiveProcessId(targetId);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                {dict.processes.conductPd}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={Boolean(downloadingDocKey)}
              onClick={() => {
                setDocsModalProcessId(null);
                setDocsModalError(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              {dict.common.close}
            </button>
          </div>
        }
      >
        {docsModalProcess && (
          <div className="space-y-4">
            {docsModalError && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{docsModalError}</span>
              </div>
            )}

            {docsModalItems.length === 0 ? (
              <div className="py-10 px-6 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                <FileText className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-slate-800">
                  Ainda não foram emitidos documentos neste processo
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  À medida que as fases do processo disciplinar forem instruídas e geradas, os respectivos documentos oficiais ficarão disponíveis aqui para transferência imediata.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setDocsModalIncludeSignature((prev) => !prev)}
                      className={`px-2.5 py-1.5 rounded-lg border font-semibold transition-colors ${
                        docsModalIncludeSignature
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Assinatura: {docsModalIncludeSignature ? 'Sim' : 'Não'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocsModalIncludeStamp((prev) => !prev)}
                      className={`px-2.5 py-1.5 rounded-lg border font-semibold transition-colors ${
                        docsModalIncludeStamp
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Carimbo: {docsModalIncludeStamp ? 'Sim' : 'Não'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDocsModalSignatoriesOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      docsModalSignatoriesOpen
                        ? 'bg-amber-100 text-amber-950 border-amber-300'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 text-blue-900" />
                    Signatários (
                    {1 +
                      (docsModalAdditionalTouched
                        ? docsModalAdditionalSignatories.length
                        : defaultAdditionalSignatories.length)}
                    )
                  </button>
                </div>

                {docsModalSignatoriesOpen && (
                  <div className="rounded-xl overflow-hidden border border-slate-200">
                    <DocumentSignatoriesEditor
                      company={company}
                      defaultPrimaryLabel="Emissor do Documento"
                      defaultPrimaryName={
                        docsModalProcess.instructorName ||
                        company.legalRepresentative ||
                        'Representante Legal'
                      }
                      defaultPrimaryRole={company.legalRepresentativeRole || 'Instrutor / Direcção'}
                      primaryKey={docsModalPrimaryKey}
                      onChangePrimaryKey={setDocsModalPrimaryKey}
                      additionalSignatories={
                        docsModalAdditionalTouched
                          ? docsModalAdditionalSignatories
                          : defaultAdditionalSignatories
                      }
                      onChangeAdditionalSignatories={(next) => {
                        setDocsModalAdditionalTouched(true);
                        setDocsModalAdditionalSignatories(next);
                      }}
                      includeSignature={docsModalIncludeSignature}
                      onChangeIncludeSignature={setDocsModalIncludeSignature}
                      includeStamp={docsModalIncludeStamp}
                      onChangeIncludeStamp={setDocsModalIncludeStamp}
                      onClose={() => setDocsModalSignatoriesOpen(false)}
                    />
                  </div>
                )}

                <p className="text-xs text-slate-500">
                  Clique sobre qualquer documento abaixo para iniciar o download imediato em formato <strong>PDF</strong>, ou utilize os atalhos laterais para <strong>DOCX</strong> ou pré-visualização.
                </p>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                  {docsModalItems.map((docItem) => {
                    const pdfKey = `${docsModalProcess.id}:${docItem.phaseKey}:pdf`;
                    const docxKey = `${docsModalProcess.id}:${docItem.phaseKey}:docx`;
                    const isDownloadingPdf = downloadingDocKey === pdfKey;
                    const isDownloadingDocx = downloadingDocKey === docxKey;
                    const modalAwaitingApproval = isRecordAwaitingApproval(docsModalProcess);
                    const anyDownloading = Boolean(downloadingDocKey) || modalAwaitingApproval;

                    return (
                      <div
                        key={docItem.phaseKey}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 hover:bg-blue-50/40 transition-colors"
                      >
                        <button
                          type="button"
                          disabled={anyDownloading}
                          onClick={() =>
                            void handleDownloadProcessDoc(docsModalProcess, docItem.phaseKey, 'pdf')
                          }
                          className="flex-1 min-w-0 flex items-start justify-between gap-3 text-left group disabled:opacity-60"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="mt-0.5 w-7 h-7 rounded-lg bg-blue-900/10 text-blue-900 font-mono text-xs font-bold flex items-center justify-center shrink-0 group-hover:bg-blue-900 group-hover:text-white transition-colors">
                              0{docItem.step}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-900 transition-colors">
                                  {docItem.shortTitle}
                                </span>
                                <span className="text-[11px] font-mono font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                  {docItem.ref}
                                </span>
                                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                  {formatDatePt(docItem.date)}
                                </span>
                              </div>
                              {docItem.excerpt && (
                                <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                                  {docItem.excerpt}…
                                </p>
                              )}
                            </div>
                          </div>

                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 group-hover:bg-blue-900 group-hover:text-white rounded-lg shrink-0 transition-colors">
                            {isDownloadingPdf ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>A transferir...</span>
                              </>
                            ) : (
                              <>
                                <Download className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </>
                            )}
                          </span>
                        </button>

                        <div className="flex items-center gap-1.5 pl-10 sm:pl-0 shrink-0">
                          <button
                            type="button"
                            disabled={anyDownloading}
                            onClick={() =>
                              void handleDownloadProcessDoc(
                                docsModalProcess,
                                docItem.phaseKey,
                                'docx'
                              )
                            }
                            title="Transferir em formato Word (.docx)"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                          >
                            {isDownloadingDocx ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            <span>DOCX</span>
                          </button>
                          <button
                            type="button"
                            disabled={anyDownloading}
                            onClick={() => {
                              setPrintDoc({
                                title: docItem.printData.title,
                                ref: docItem.printData.ref,
                                date: docItem.printData.date,
                                content: docItem.printData.content,
                                workerReceipt: docItem.printData.workerReceipt,
                                signerName: docItem.printData.signerName,
                                signerRole: docItem.printData.signerRole,
                                signerSignatureUrl: docItem.printData.signerSignatureUrl,
                                isInstructorSigned: docItem.printData.isInstructorSigned,
                                blankSignatureSpace: docItem.printData.blankSignatureSpace,
                                workerSignatureInfo: docItem.printData.workerSignatureInfo,
                              });
                            }}
                            title="Pré-visualizar / Imprimir documento"
                            className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-lg border border-transparent hover:border-slate-200 disabled:opacity-50"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Printable Document Modal (from List View Documents modal) */}
      {printDoc && docsModalProcess && (
        <DocumentPrintModal
          open={Boolean(printDoc)}
          onClose={() => setPrintDoc(null)}
          language={language}
          documentTitle={printDoc.title}
          referenceCode={printDoc.ref}
          issuedDate={printDoc.date}
          content={printDoc.content}
          company={company}
          employeeName={docsModalProcess.employeeName}
          employeeMec={docsModalProcess.employeeMec}
          signerName={printDoc.signerName}
          signerRole={printDoc.signerRole}
          signerSignatureUrl={printDoc.signerSignatureUrl}
          isInstructorSigned={printDoc.isInstructorSigned}
          includeWorkerReceipt={printDoc.workerReceipt}
          blankSignatureSpace={printDoc.blankSignatureSpace || !docsModalIncludeSignature}
          initialIncludeSignature={docsModalIncludeSignature && !printDoc.blankSignatureSpace}
          initialIncludeStamp={docsModalIncludeStamp}
          initialAdditionalSignatories={
            docsModalAdditionalTouched
              ? docsModalAdditionalSignatories
              : defaultAdditionalSignatories
          }
          workerSignatureInfo={printDoc.workerSignatureInfo}
        />
      )}
    </div>
  );
});
