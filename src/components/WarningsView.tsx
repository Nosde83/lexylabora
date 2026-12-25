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
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  Languages,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { FloatingActionButton } from './FloatingActionButton';
import {
  WARNING_SEVERITIES,
  WARNING_STATUSES,
  clampStr,
  type AppLanguage,
  type CompanySettings,
  type Employee,
  type TeamMember,
  type WarningRecord,
  type WarningSeverity,
  type WarningSignatureTicket,
  type WarningStatus,
  type WorkerPortalProfile,
} from '../types';
import { sendDisciplinaryActToWorkerPortal } from '../utils/workerPortalService';
import { generateWarningApi, translateDocumentApi, type DocumentEngineChoice } from '../utils/api';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import {
  buildCompanyDocumentFooterLine,
  generatePdfBlob,
  pdfBlobToSafeInlineDataUrl,
  type ExportDocumentOptions,
  type WorkerSignatureReceiptInfo,
} from '../utils/documentExport';
import { I18N, tEnum } from '../utils/i18n';
import { formatDatePt, todayIso, WARNING_TEMPLATES } from '../utils/lgtData';
import { AudioRecorderButton } from './AudioRecorderButton';
import { CircularProgressRing, DocumentGenerationProgress } from './CircularProgressRing';
import { DocumentPrintModal } from './DocumentPrintModal';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { GenerateEngineMenuButton } from './GenerateEngineMenuButton';
import { GmailNotifyModal, type GmailSuggestedRecipient } from './GmailNotifyModal';
import { Modal } from './Modal';
import { RichLegalText } from './RichLegalText';
import { RichTextTextarea } from './RichTextTextarea';
import { WarningSignatureModal } from './WarningSignatureModal';
import type { WorkspaceHierarchyInfo } from '../utils/teamAccess';
import {
  isRecordAwaitingApproval,
  submitSensitiveApprovalRequest,
} from '../utils/approvalWorkflow';

interface WarningsViewProps {
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  hierarchy?: WorkspaceHierarchyInfo;
  language: AppLanguage;
  company: CompanySettings;
  employees: Employee[];
  teamMembers: TeamMember[];
  warnings: WarningRecord[];
  warningSignatures: WarningSignatureTicket[];
  workerPortals?: WorkerPortalProfile[];
  loading: boolean;
  preselectedEmployeeId?: string | null;
  preselectedWarningId?: string | null;
  onClearPreselectedEmployee: () => void;
  onClearPreselectedWarning?: () => void;
  onIncrementWarningCounter: () => Promise<void>;
  onOpenAiSettings?: () => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

interface WarningFormState {
  employeeId: string;
  assignedToName: string;
  assignedToEmail: string;
  templateType: string;
  severity: WarningSeverity;
  infractionDate: string;
  infractionSummary: string;
  legalBasis: string;
  generatedContent: string;
  status: WarningStatus;
  issuedDate: string;
}

export const WarningsView = React.memo(function WarningsView({
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  isAdmin,
  hierarchy,
  language,
  company,
  employees,
  teamMembers,
  warnings,
  warningSignatures,
  workerPortals = [],
  loading,
  preselectedEmployeeId,
  preselectedWarningId,
  onClearPreselectedEmployee,
  onClearPreselectedWarning,
  onIncrementWarningCounter,
  onOpenAiSettings,
  onNotifyToast,
}: WarningsViewProps) {
  const dict = I18N[language];
  const canPermanentlyDelete = hierarchy ? hierarchy.canPermanentlyDelete : isAdmin;
  const requiresApproval = Boolean(hierarchy?.requiresSuperiorApproval);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<'Todos' | WarningStatus>('Todos');
  const [severityFilter, setSeverityFilter] = useState<'Todos' | WarningSeverity>('Todos');
  const [deptFilter, setDeptFilter] = useState<string>('Todos');
  const [monthFilter, setMonthFilter] = useState<'all' | string>('all');
  const [yearFilter, setYearFilter] = useState<'all' | string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<
    SortState<'code' | 'employee' | 'template' | 'instructor' | 'date' | 'severity' | 'status'>
  >({ key: 'date', dir: 'desc' });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingWarning, setEditingWarning] = useState<WarningRecord | null>(null);
  const [docViewMode, setDocViewMode] = useState<'preview' | 'edit'>('preview');
  const [form, setForm] = useState<WarningFormState>({
    employeeId: '',
    assignedToName: currentUserName,
    assignedToEmail: currentUserEmail,
    templateType: WARNING_TEMPLATES[0].title,
    severity: WARNING_TEMPLATES[0].defaultSeverity,
    infractionDate: todayIso(),
    infractionSummary: '',
    legalBasis: WARNING_TEMPLATES[0].legalBasis,
    generatedContent: '',
    status: 'Rascunho',
    issuedDate: todayIso(),
  });

  const [generating, setGenerating] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [sendingPortalWarningId, setSendingPortalWarningId] = useState<string | null>(null);

  const handleSendWarningToWorkerContencioso = async (w: WarningRecord) => {
    const emp = employees.find((e) => e.id === w.employeeId);
    if (!emp) {
      onNotifyToast?.({
        title: 'Trabalhador não encontrado',
        body: 'Não foi possível localizar a ficha do trabalhador para enviar ao Portal.',
        tone: 'warning',
      });
      return;
    }
    const content = (w.generatedContent || w.infractionSummary || '').trim();
    if (!content) {
      onNotifyToast?.({
        title: 'Documento sem conteúdo',
        body: 'Gere ou redija o texto da advertência antes de enviar para o Contencioso do trabalhador.',
        tone: 'warning',
      });
      return;
    }
    setSendingPortalWarningId(w.id);
    try {
      const existingPortal = workerPortals.find((p) => p.employeeId === emp.id) || null;
      let attachmentName: string | undefined;
      let attachmentMime: string | undefined;
      let attachmentDataUrl: string | undefined;
      try {
        const { blob, filename } = await generatePdfBlob(buildWarningExportOptions(w));
        const safeUrl = await pdfBlobToSafeInlineDataUrl(blob);
        if (safeUrl) {
          attachmentName = filename;
          attachmentMime = 'application/pdf';
          attachmentDataUrl = safeUrl;
        }
      } catch (pdfErr) {
        console.warn('[WarningsView] Falha ao anexar PDF oficial ao Contencioso:', pdfErr);
      }
      await sendDisciplinaryActToWorkerPortal({
        ownerId: workspaceOwnerId,
        company,
        employee: emp,
        existingPortal,
        category: 'advertencia',
        title: `Advertência Escrita (${w.code}) — ${w.templateType}`,
        documentCode: w.code,
        summary: `Gravidade: ${w.severity} · Emitida em ${formatDatePt(w.issuedDate || w.infractionDate)}`,
        documentContent: content,
        sourceType: 'warning',
        sourceId: w.id,
        attachmentName,
        attachmentMime,
        attachmentDataUrl,
        sentByName: currentUserName,
        sentByEmail: currentUserEmail,
      });
      onNotifyToast?.({
        title: 'Enviada em PDF ao Contencioso do Trabalhador',
        body: `A advertência oficial ${w.code} foi disponibilizada em PDF no menu Contencioso do Portal de ${emp.fullName}.`,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao enviar para o Portal',
        body: err instanceof Error ? err.message : 'Não foi possível entregar a advertência no Portal.',
        tone: 'critical',
      });
    } finally {
      setSendingPortalWarningId(null);
    }
  };
  const [aiProgress, setAiProgress] = useState<{
    percent: number;
    stage: string;
    charCount: number;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [printTarget, setPrintTarget] = useState<WarningRecord | null>(null);
  const [gmailTarget, setGmailTarget] = useState<WarningRecord | null>(null);
  const [signTarget, setSignTarget] = useState<WarningRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WarningRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<WarningRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openNewWarning = (empId?: string, templateId?: string) => {
    const tpl = WARNING_TEMPLATES.find((t) => t.id === templateId) || WARNING_TEMPLATES[0];
    setEditingWarning(null);
    setDocViewMode('preview');
    setForm({
      employeeId: empId || '',
      assignedToName: currentUserName,
      assignedToEmail: currentUserEmail.toLowerCase(),
      templateType: tpl.title,
      severity: tpl.defaultSeverity,
      infractionDate: todayIso(),
      infractionSummary: tpl.sampleFacts,
      legalBasis: tpl.legalBasis,
      generatedContent: '',
      status: 'Rascunho',
      issuedDate: todayIso(),
    });
    setError(null);
    setModalOpen(true);
  };

  useEffect(() => {
    if (preselectedEmployeeId) {
      openNewWarning(preselectedEmployeeId);
      onClearPreselectedEmployee();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedEmployeeId]);

  useEffect(() => {
    if (preselectedWarningId) {
      const target = warnings.find((w) => w.id === preselectedWarningId);
      if (target) {
        openEditWarning(target);
        onClearPreselectedWarning?.();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedWarningId, warnings]);

  const openEditWarning = (w: WarningRecord) => {
    setEditingWarning(w);
    setDocViewMode(w.generatedContent ? 'preview' : 'edit');
    setForm({
      employeeId: w.employeeId,
      assignedToName: w.assignedToName || w.issuerName || currentUserName,
      assignedToEmail: (w.assignedToEmail || w.issuerEmail || currentUserEmail).toLowerCase(),
      templateType: w.templateType,
      severity: w.severity,
      infractionDate: w.infractionDate,
      infractionSummary: w.infractionSummary,
      legalBasis: w.legalBasis,
      generatedContent: w.generatedContent,
      status: w.status,
      issuedDate: w.issuedDate,
    });
    setError(null);
    setModalOpen(true);
  };

  const applyTemplate = (templateId: string) => {
    const tpl = WARNING_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setForm((prev) => {
      const currentSummary = prev.infractionSummary.trim();
      const isDefaultSample =
        !currentSummary ||
        WARNING_TEMPLATES.some((t) => t.sampleFacts.trim() === currentSummary);
      return {
        ...prev,
        templateType: tpl.title,
        severity: tpl.defaultSeverity,
        legalBasis: tpl.legalBasis,
        infractionSummary: isDefaultSample ? tpl.sampleFacts : prev.infractionSummary,
      };
    });
  };

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === form.employeeId),
    [employees, form.employeeId]
  );

  const previewCode = useMemo(() => {
    if (editingWarning) return editingWarning.code;
    const year = new Date().getFullYear();
    const num = String(company.nextWarningNumber || 1).padStart(3, '0');
    return `${company.warningPrefix || 'ADV'}-${year}-${num}`;
  }, [editingWarning, company.nextWarningNumber, company.warningPrefix]);

  const resolveIssuerSignature = (issuerEmail?: string) => {
    const email = (issuerEmail || currentUserEmail).trim().toLowerCase();
    return teamMembers.find((m) => m.email.toLowerCase() === email);
  };

  const cancelActiveGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const handleGenerateWithAi = async (engineChoice: DocumentEngineChoice = 'offline') => {
    if (!selectedEmployee) {
      setError('Selecione o trabalhador antes de gerar a advertência.');
      return;
    }
    if (!form.infractionSummary.trim() && engineChoice !== 'other_manual') {
      setError('Descreva ou grave os factos da infracção antes de gerar o documento.');
      return;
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
          ? 'A ligar ao Gemini online para redacção jurídica...'
          : engineChoice === 'other_external'
          ? 'A ligar ao motor externo configurado...'
          : engineChoice === 'other_manual'
          ? 'A preparar estrutura manual editável...'
          : 'A gerar documento com Lexxina Offline conforme Legislação Laboral Vigente...',
      charCount: 0,
    });
    setError(null);
    try {
      const content = await generateWarningApi(
        {
          company,
          employee: selectedEmployee,
          templateType: form.templateType,
          severity: form.severity,
          infractionDate: form.infractionDate,
          infractionSummary: form.infractionSummary,
          legalBasis: form.legalBasis,
          code: previewCode,
          language,
          issuerName: currentUserName,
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
      setForm((prev) => ({
        ...prev,
        generatedContent: content,
        status: prev.status === 'Rascunho' ? 'Emitida' : prev.status,
      }));
      setDocViewMode(engineChoice === 'other_manual' ? 'edit' : 'preview');
      const engineTag =
        engineChoice === 'gemini'
          ? 'Gemini online'
          : engineChoice === 'other_external'
          ? 'Motor externo'
          : engineChoice === 'other_manual'
          ? 'Modelo manual'
          : 'Lexxina Offline';
      onNotifyToast?.({
        title: `Advertência ${previewCode} gerada (${engineTag})`,
        body: `Documento formatado pronto para revisão, assinatura ou impressão A4.`,
        tone: 'success',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar advertência.';
      if (!msg.toLowerCase().includes('cancelada')) {
        setError(msg);
      }
    } finally {
      abortRef.current = null;
      setGenerating(false);
      setAiProgress(null);
    }
  };

  const handleTranslateDocument = async () => {
    if (!form.generatedContent.trim()) return;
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
          content: form.generatedContent,
          targetLanguage: language,
          documentType: 'Advertência Escrita (Admoestação Registada)',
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
      setForm((prev) => ({ ...prev, generatedContent: translated }));
      setDocViewMode('preview');
      onNotifyToast?.({
        title: `Idioma adaptado (${previewCode})`,
        body: 'A advertência escrita foi adaptada juridicamente com sucesso.',
        tone: 'success',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao adaptar idioma.';
      if (!msg.toLowerCase().includes('cancelada')) {
        setError(msg);
      }
    } finally {
      abortRef.current = null;
      setTranslating(false);
      setAiProgress(null);
    }
  };

  const handleSave = async (andPrint = false) => {
    if (!selectedEmployee && !editingWarning) {
      setError('Selecione o trabalhador antes de guardar a advertência.');
      return;
    }
    if (!form.infractionSummary.trim()) {
      setError('O resumo dos factos da infração é obrigatório.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const needsSuperiorApproval =
        requiresApproval &&
        form.status !== 'Rascunho' &&
        form.status !== 'Cancelada' &&
        form.status !== 'Anulada';
      const nowIso = new Date().toISOString();

      if (editingWarning) {
        const ref = doc(db, 'warnings', editingWarning.id);
        const approvalFields = needsSuperiorApproval
          ? {
              approvalStatus: 'pendente_aprovacao' as const,
              submittedForApprovalByName: clampStr(currentUserName, 120),
              submittedForApprovalByEmail: clampStr(currentUserEmail.toLowerCase(), 120),
              submittedForApprovalAtIso: nowIso,
              approvedByName: '',
              approvedByEmail: '',
              approvedAtIso: '',
              approvalNote: '',
            }
          : {};
        await updateDoc(ref, {
          issuerName: clampStr(editingWarning.issuerName || currentUserName, 120),
          issuerEmail: clampStr(
            (editingWarning.issuerEmail || currentUserEmail).toLowerCase(),
            120
          ),
          assignedToName: clampStr(form.assignedToName || currentUserName, 120),
          assignedToEmail: clampStr(
            (form.assignedToEmail || currentUserEmail).toLowerCase(),
            120
          ),
          templateType: clampStr(form.templateType, 80),
          severity: form.severity,
          infractionDate: clampStr(form.infractionDate, 20),
          infractionSummary: clampStr(form.infractionSummary, 4000),
          legalBasis: clampStr(form.legalBasis, 1000),
          generatedContent: clampStr(form.generatedContent, 25000),
          status: form.status,
          issuedDate: clampStr(form.issuedDate, 20),
          ...approvalFields,
          updatedAt: serverTimestamp(),
        });
        if (needsSuperiorApproval) {
          await submitSensitiveApprovalRequest({
            ownerId: workspaceOwnerId,
            entityType: 'warning',
            entityId: editingWarning.id,
            entityCode: editingWarning.code,
            entityTitle: `${form.templateType} — ${editingWarning.employeeName}`,
            targetName: editingWarning.employeeName,
            targetMec: editingWarning.employeeMec,
            actionKind: `Emissão/Alteração de Advertência (${form.status})`,
            summary: `${editingWarning.code} · Gravidade: ${form.severity} · ${form.templateType}`,
            details: form.infractionSummary,
            requestedByName: currentUserName,
            requestedByEmail: currentUserEmail,
            requestedByLevel: 'nivel_2',
          });
          onNotifyToast?.({
            title: 'Advertência submetida para Aprovação Superior',
            body: `${editingWarning.code} aguarda validação do Administrador Superior Hierárquico em «Atribuições & Follow-Up» antes de impressão ou envio.`,
            tone: 'warning',
          });
        }
        const updatedRecord: WarningRecord = {
          ...editingWarning,
          ...form,
          ...(needsSuperiorApproval ? { approvalStatus: 'pendente_aprovacao' as const } : {}),
          issuerName: editingWarning.issuerName || currentUserName,
          issuerEmail: (editingWarning.issuerEmail || currentUserEmail).toLowerCase(),
        };
        setModalOpen(false);
        if (andPrint && !needsSuperiorApproval) setPrintTarget(updatedRecord);
      } else {
        const emp = selectedEmployee!;
        const ref = doc(collection(db, 'warnings'));
        const newPayload = {
          ownerId: workspaceOwnerId,
          code: clampStr(previewCode, 40),
          employeeId: emp.id,
          employeeName: clampStr(emp.fullName, 160),
          employeeMec: clampStr(emp.mecNumber, 40),
          employeeDepartment: clampStr(emp.department, 100),
          employeeRole: clampStr(emp.role, 120),
          issuerName: clampStr(currentUserName, 120),
          issuerEmail: clampStr(currentUserEmail.toLowerCase(), 120),
          assignedToName: clampStr(form.assignedToName || currentUserName, 120),
          assignedToEmail: clampStr(
            (form.assignedToEmail || currentUserEmail).toLowerCase(),
            120
          ),
          signatureState: 'none' as const,
          templateType: clampStr(form.templateType, 80),
          severity: form.severity,
          infractionDate: clampStr(form.infractionDate, 20),
          infractionSummary: clampStr(form.infractionSummary, 4000),
          legalBasis: clampStr(form.legalBasis, 1000),
          generatedContent: clampStr(form.generatedContent, 25000),
          status: form.status,
          issuedDate: clampStr(form.issuedDate || todayIso(), 20),
          approvalStatus: (needsSuperiorApproval ? 'pendente_aprovacao' : 'aprovado') as
            | 'pendente_aprovacao'
            | 'aprovado',
          ...(needsSuperiorApproval
            ? {
                submittedForApprovalByName: clampStr(currentUserName, 120),
                submittedForApprovalByEmail: clampStr(currentUserEmail.toLowerCase(), 120),
                submittedForApprovalAtIso: nowIso,
              }
            : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(ref, newPayload);
        try {
          await onIncrementWarningCounter();
        } catch {
          // Non-fatal counter increment; warning was already saved
        }
        if (needsSuperiorApproval) {
          await submitSensitiveApprovalRequest({
            ownerId: workspaceOwnerId,
            entityType: 'warning',
            entityId: ref.id,
            entityCode: newPayload.code,
            entityTitle: `${form.templateType} — ${emp.fullName}`,
            targetName: emp.fullName,
            targetMec: emp.mecNumber,
            actionKind: `Nova Advertência Disciplinar (${form.status})`,
            summary: `${newPayload.code} · Gravidade: ${form.severity} · ${form.templateType}`,
            details: form.infractionSummary,
            requestedByName: currentUserName,
            requestedByEmail: currentUserEmail,
            requestedByLevel: 'nivel_2',
          });
          onNotifyToast?.({
            title: 'Advertência submetida para Aprovação Superior',
            body: `${newPayload.code} aguarda validação do Administrador Superior Hierárquico em «Atribuições & Follow-Up» antes de impressão ou envio.`,
            tone: 'warning',
          });
        }
        setModalOpen(false);
        if (andPrint && !needsSuperiorApproval) {
          setPrintTarget({ ...newPayload, id: ref.id });
        }
      }
    } catch (err) {
      setError(
        reportFirestoreError(
          err,
          editingWarning ? OperationType.UPDATE : OperationType.CREATE,
          editingWarning ? `warnings/${editingWarning.id}` : 'warnings'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDoc(doc(db, 'warnings', deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        reportFirestoreError(err, OperationType.DELETE, `warnings/${deleteTarget.id}`)
      );
    } finally {
      setDeleting(false);
    }
  };

  const monthOptions = useMemo(() => {
    const namesByLang: Record<AppLanguage, string[]> = {
      'pt-ao': [
        'Janeiro',
        'Fevereiro',
        'Março',
        'Abril',
        'Maio',
        'Junho',
        'Julho',
        'Agosto',
        'Setembro',
        'Outubro',
        'Novembro',
        'Dezembro',
      ],
      pt: [
        'Janeiro',
        'Fevereiro',
        'Março',
        'Abril',
        'Maio',
        'Junho',
        'Julho',
        'Agosto',
        'Setembro',
        'Outubro',
        'Novembro',
        'Dezembro',
      ],
      en: [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
      ],
      fr: [
        'Janvier',
        'Février',
        'Mars',
        'Avril',
        'Mai',
        'Juin',
        'Juillet',
        'Août',
        'Septembre',
        'Octobre',
        'Novembre',
        'Décembre',
      ],
      es: [
        'Enero',
        'Febrero',
        'Marzo',
        'Abril',
        'Mayo',
        'Junio',
        'Julio',
        'Agosto',
        'Septiembre',
        'Octubre',
        'Noviembre',
        'Diciembre',
      ],
    };
    const labels = namesByLang[language] || namesByLang['pt-ao'];
    return labels.map((label, idx) => ({
      value: String(idx + 1).padStart(2, '0'),
      label,
    }));
  }, [language]);

  const availableYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    for (const w of warnings) {
      const raw = (w.infractionDate || w.issuedDate || '').trim();
      const match = /^(\d{4})/.exec(raw);
      if (match) years.add(match[1]);
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [warnings]);

  const warningDepartments = useMemo(() => {
    const set = new Set<string>();
    warnings.forEach((w) => {
      if (w.employeeDepartment) set.add(w.employeeDepartment);
    });
    return Array.from(set).sort();
  }, [warnings]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'Todos' ||
    severityFilter !== 'Todos' ||
    deptFilter !== 'Todos' ||
    monthFilter !== 'all' ||
    yearFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const clearWarningFilters = () => {
    setSearch('');
    setStatusFilter('Todos');
    setSeverityFilter('Todos');
    setDeptFilter('Todos');
    setMonthFilter('all');
    setYearFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const filteredWarnings = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = warnings.filter((w) => {
      if (statusFilter !== 'Todos' && w.status !== statusFilter) return false;
      if (severityFilter !== 'Todos' && w.severity !== severityFilter) return false;
      if (deptFilter !== 'Todos' && w.employeeDepartment !== deptFilter) return false;
      const effectiveDate = (w.infractionDate || w.issuedDate || '').trim();
      if (!matchesDateRange(effectiveDate, dateFrom, dateTo)) return false;
      if (yearFilter !== 'all' || monthFilter !== 'all') {
        const match = /^(\d{4})-(\d{2})/.exec(effectiveDate);
        if (!match) return false;
        if (yearFilter !== 'all' && match[1] !== yearFilter) return false;
        if (monthFilter !== 'all' && match[2] !== monthFilter) return false;
      }
      if (!q) return true;
      return (
        w.code.toLowerCase().includes(q) ||
        w.employeeName.toLowerCase().includes(q) ||
        w.employeeMec.toLowerCase().includes(q) ||
        w.templateType.toLowerCase().includes(q) ||
        w.employeeDepartment.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, sort, (w, key) => {
      switch (key) {
        case 'code':
          return w.code;
        case 'employee':
          return w.employeeName;
        case 'template':
          return w.templateType;
        case 'instructor':
          return w.assignedToName || w.issuerName || '';
        case 'date':
          return w.infractionDate || w.issuedDate || '';
        case 'severity': {
          const rank: Record<string, number> = { Leve: 1, Média: 2, Grave: 3 };
          return rank[w.severity] ?? 0;
        }
        case 'status':
          return w.status;
      }
    });
  }, [
    warnings,
    deferredSearch,
    statusFilter,
    severityFilter,
    deptFilter,
    monthFilter,
    yearFilter,
    dateFrom,
    dateTo,
    sort,
  ]);

  const canCancelOrAnnulWarning = (w: WarningRecord): boolean => {
    if (w.status === 'Cancelada' || w.status === 'Anulada') return false;
    if (isAdmin) return true;
    const me = currentUserEmail.trim().toLowerCase();
    const assigned = (w.assignedToEmail || '').trim().toLowerCase();
    const issuer = (w.issuerEmail || '').trim().toLowerCase();
    return !assigned || assigned === me || issuer === me;
  };

  const getWarningCancelMeta = (w: WarningRecord) => {
    const isConcluded = w.status === 'Assinada' || w.status === 'Arquivada';
    return {
      isConcluded,
      actionLabel: isConcluded ? 'Anular' : 'Cancelar',
      modalTitle: isConcluded
        ? `Anular Advertência Concluída — ${w.code}`
        : `Cancelar Advertência em Curso — ${w.code}`,
      nextStatus: (isConcluded ? 'Anulada' : 'Cancelada') as WarningStatus,
      cancellationType: (isConcluded ? 'anulacao' : 'cancelamento') as 'cancelamento' | 'anulacao',
    };
  };

  const openCancelWarningModal = (w: WarningRecord) => {
    setCancelTarget(w);
    setCancelReason('');
    setCancelError(null);
  };

  const handleConfirmCancelWarning = async () => {
    if (!cancelTarget) return;
    const reason = cancelReason.trim();
    if (reason.length < 5) {
      setCancelError('Indique o motivo (mínimo 5 caracteres) para ficar registado no histórico.');
      return;
    }
    const meta = getWarningCancelMeta(cancelTarget);
    const nowIso = new Date().toISOString();
    setCancelling(true);
    setCancelError(null);
    try {
      await updateDoc(doc(db, 'warnings', cancelTarget.id), {
        status: meta.nextStatus,
        cancellationType: meta.cancellationType,
        cancellationReason: clampStr(reason, 1000),
        cancelledAt: nowIso,
        cancelledByName: clampStr(currentUserName, 120),
        cancelledByEmail: clampStr(currentUserEmail.trim().toLowerCase(), 120),
        updatedAt: serverTimestamp(),
      });
      if (editingWarning && editingWarning.id === cancelTarget.id) {
        setEditingWarning({
          ...editingWarning,
          status: meta.nextStatus,
          cancellationType: meta.cancellationType,
          cancellationReason: clampStr(reason, 1000),
          cancelledAt: nowIso,
          cancelledByName: clampStr(currentUserName, 120),
          cancelledByEmail: clampStr(currentUserEmail.trim().toLowerCase(), 120),
        });
        setForm((prev) => ({ ...prev, status: meta.nextStatus }));
      }
      onNotifyToast?.({
        title: meta.isConcluded ? 'Advertência anulada' : 'Advertência cancelada',
        body: `${cancelTarget.code} registada como ${meta.nextStatus} com o respectivo motivo.`,
        tone: 'warning',
      });
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setCancelError(
        reportFirestoreError(err, OperationType.UPDATE, `warnings/${cancelTarget.id}`)
      );
    } finally {
      setCancelling(false);
    }
  };

  const isLocked =
    editingWarning?.status === 'Arquivada' ||
    editingWarning?.status === 'Cancelada' ||
    editingWarning?.status === 'Anulada';

  const gmailRecipients = useMemo((): GmailSuggestedRecipient[] => {
    if (!gmailTarget) return [];
    const emp = employees.find((e) => e.id === gmailTarget.employeeId);
    const list: GmailSuggestedRecipient[] = [
      {
        label: `Trabalhador: ${gmailTarget.employeeName}`,
        email: emp?.email || '',
        defaultChecked: Boolean(emp?.email),
      },
    ];
    if (company.email) {
      list.push({
        label: `RH / Administração (${company.companyName})`,
        email: company.email,
        defaultChecked: false,
      });
    }
    return list;
  }, [gmailTarget, employees, company]);

  const printIssuerMember = printTarget ? resolveIssuerSignature(printTarget.issuerEmail) : undefined;

  const getSignatureSummaryForWarning = (warningId: string) => {
    const list = warningSignatures.filter((t) => t.warningId === warningId);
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
    return { worker, witness1, witness2, witnessSignedCount };
  };

  const resolveWorkerSignatureInfo = (target: WarningRecord): WorkerSignatureReceiptInfo | undefined => {
    const { worker, witness1, witness2 } = getSignatureSummaryForWarning(target.id);
    if (worker?.status === 'signed') {
      return {
        status: 'signed',
        signerName: worker.signerName || target.employeeName,
        signedAtIso: worker.signedAtIso,
        signatureDataUrl: worker.signatureDataUrl,
        signerNote: worker.signerNote,
        documentKind: 'warning',
        verificationCode: worker.id.slice(0, 12).toUpperCase(),
      };
    }
    if (worker?.status === 'refused' || witness1 || witness2) {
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
      return {
        status: 'refused',
        signerName: worker?.signerName || target.employeeName,
        signedAtIso: worker?.signedAtIso || witness1?.signedAtIso || witness2?.signedAtIso,
        signerNote: worker?.signerNote,
        documentKind: 'warning',
        verificationCode: (worker || witness1 || witness2)?.id.slice(0, 12).toUpperCase(),
        witnesses,
      };
    }
    return undefined;
  };

  const buildWarningExportOptions = (target: WarningRecord): ExportDocumentOptions => {
    const issuerMember = resolveIssuerSignature(target.issuerEmail);
    const sigUrl = issuerMember?.signatureDataUrl || company.signatureDataUrl;
    return {
      documentTitle: `Advertência Escrita — ${target.code}`,
      referenceCode: target.code,
      issuedDate: target.issuedDate || target.infractionDate || todayIso(),
      content: (target.generatedContent || target.infractionSummary || '').trim(),
      company,
      employeeName: target.employeeName,
      employeeMec: target.employeeMec,
      signerName: issuerMember?.name || target.issuerName || company.legalRepresentative,
      signerRole: issuerMember?.title || company.legalRepresentativeRole,
      signerSignatureUrl: sigUrl,
      includeSignature: true,
      includeStamp: true,
      includeWorkerReceipt: true,
      workerSignatureInfo: resolveWorkerSignatureInfo(target),
      labels: I18N[language].document,
    };
  };

  const printWorkerSignatureInfo = useMemo(
    (): WorkerSignatureReceiptInfo | undefined =>
      printTarget ? resolveWorkerSignatureInfo(printTarget) : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [printTarget, warningSignatures]
  );

  const activeInstructors = useMemo(
    () => teamMembers.filter((m) => m.active),
    [teamMembers]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            {dict.warnings.title}
          </h1>
          {dict.warnings.subtitle && (
            <p className="text-sm text-slate-500 mt-1">{dict.warnings.subtitle}</p>
          )}
        </div>
      </div>

      <FloatingActionButton
        label={dict.warnings.newWarning}
        shortLabel="Nova Advertência"
        disabled={employees.length === 0}
        onClick={() => openNewWarning()}
        environment="hr"
      />

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.warnings.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>

          {/* Month & Year Period Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 mr-0.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="hidden sm:inline font-medium">Período:</span>
            </div>
            <select
              aria-label="Filtrar por mês"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            >
              <option value="all">
                {language === 'en'
                  ? 'All months'
                  : language === 'fr'
                    ? 'Tous les mois'
                    : language === 'es'
                      ? 'Todos los meses'
                      : 'Todos os meses'}
              </option>
              {monthOptions.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por ano"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="h-9 px-3 text-xs font-medium font-mono tabular-nums text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            >
              <option value="all">
                {language === 'en'
                  ? 'All years'
                  : language === 'fr'
                    ? 'Toutes les années'
                    : language === 'es'
                      ? 'Todos los años'
                      : 'Todos os anos'}
              </option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por gravidade"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'Todos' | WarningSeverity)}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            >
              <option value="Todos">Todas as gravidades</option>
              {WARNING_SEVERITIES.map((sev) => (
                <option key={sev} value={sev}>
                  {sev}
                </option>
              ))}
            </select>
            {warningDepartments.length > 0 && (
              <select
                aria-label="Filtrar por departamento"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
              >
                <option value="Todos">{dict.common.allDepartments}</option>
                {warningDepartments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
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
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearWarningFilters}
                className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {language === 'en'
                  ? 'Clear'
                  : language === 'fr'
                    ? 'Réinitialiser'
                    : language === 'es'
                      ? 'Limpiar'
                      : 'Limpar'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['Todos', ...WARNING_STATUSES] as const).map((st) => (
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
                {st === 'Todos' ? dict.common.all : tEnum(language, 'warningStatus', st)}
              </button>
            ))}
          </div>
          {hasActiveFilters && (
            <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
              {filteredWarnings.length} de {warnings.length}
            </span>
          )}
        </div>
      </div>

      {/* Warnings Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredWarnings.length === 0 ? (
          <div className="px-6 py-14 text-center max-w-md mx-auto">
            <FileText className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-900">
              {hasActiveFilters && warnings.length > 0
                ? 'Nenhuma advertência encontrada para os filtros aplicados'
                : dict.warnings.emptyTitle}
            </h3>
            <p className="text-sm text-slate-500 mt-1 mb-5">
              {hasActiveFilters && warnings.length > 0
                ? 'Ajuste o mês, ano, estado ou pesquisa para visualizar outros registos.'
                : employees.length === 0
                  ? dict.warnings.emptyNoEmpSub
                  : dict.warnings.emptySub}
            </p>
            {hasActiveFilters && warnings.length > 0 ? (
              <button
                type="button"
                onClick={clearWarningFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar filtros
              </button>
            ) : (
              employees.length > 0 && (
                <button
                  type="button"
                  onClick={() => openNewWarning()}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  {dict.warnings.newWarning}
                </button>
              )
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <SortableTh
                    label={dict.warnings.colCode}
                    sortKey="code"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.warnings.colWorker}
                    sortKey="employee"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 min-w-[260px] whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.warnings.colTemplate}
                    sortKey="template"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 min-w-[180px] whitespace-nowrap"
                  />
                  <SortableTh
                    label="Instrutor / Responsável"
                    sortKey="instructor"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.warnings.colDate}
                    sortKey="date"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={dict.warnings.colSeverity}
                    sortKey="severity"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Estado & Assinatura"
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
                {filteredWarnings.map((w) => {
                  const sig = getSignatureSummaryForWarning(w.id);
                  return (
                    <tr key={w.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                        {w.code}
                      </td>
                      <td className="py-3 px-4 min-w-[260px]">
                        <p className="font-medium text-slate-900 whitespace-nowrap">
                          {w.employeeName}
                        </p>
                        <p className="text-xs text-slate-500 whitespace-nowrap">
                          {w.employeeMec} · {w.employeeDepartment || '—'}
                        </p>
                      </td>
                      <td className="py-3 px-4 min-w-[180px]">
                        <p className="text-slate-800 font-medium whitespace-nowrap">
                          {w.templateType}
                        </p>
                        <p className="text-xs text-slate-500 line-clamp-1 max-w-[220px]">
                          {w.infractionSummary}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        <p className="font-medium text-slate-800">
                          {w.assignedToName || w.issuerName || '—'}
                        </p>
                        {(w.assignedToEmail || w.issuerEmail) && (
                          <p className="text-[11px] font-mono text-slate-400">
                            {w.assignedToEmail || w.issuerEmail}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDatePt(w.infractionDate)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            w.severity === 'Grave'
                              ? 'text-red-700'
                              : w.severity === 'Moderada'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }
                        >
                          {tEnum(language, 'warningSeverity', w.severity)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p
                          className={`font-medium whitespace-nowrap ${
                            w.status === 'Assinada' || w.status === 'Emitida'
                              ? 'text-emerald-700'
                              : w.status === 'Rascunho'
                              ? 'text-amber-700'
                              : w.status === 'Cancelada' || w.status === 'Anulada'
                              ? 'text-rose-700 font-semibold'
                              : 'text-slate-500'
                          }`}
                        >
                          {tEnum(language, 'warningStatus', w.status)}
                        </p>
                        {(w.status === 'Cancelada' || w.status === 'Anulada') &&
                          w.cancellationReason && (
                            <p
                              title={w.cancellationReason}
                              className="text-[11px] text-rose-700/90 mt-0.5 line-clamp-2 max-w-[220px]"
                            >
                              Motivo: {w.cancellationReason}
                            </p>
                          )}
                        {w.status !== 'Cancelada' && w.status !== 'Anulada' && (
                          sig.worker?.status === 'signed' ? (
                            <p className="inline-flex items-center gap-1 text-[11px] text-emerald-700 mt-0.5 whitespace-nowrap">
                              <CheckCircle2 className="w-3 h-3" /> Assinada por e-mail
                            </p>
                          ) : sig.worker?.status === 'refused' || sig.witness1 || sig.witness2 ? (
                            <p
                              className={`inline-flex items-center gap-1 text-[11px] mt-0.5 whitespace-nowrap ${
                                sig.witnessSignedCount === 2
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-red-700 font-medium'
                              }`}
                            >
                              <Users className="w-3 h-3" />
                              {sig.witnessSignedCount === 2
                                ? 'Recusa testemunhada (2/2)'
                                : `Recusada · Testemunhas ${sig.witnessSignedCount}/2`}
                            </p>
                          ) : sig.worker?.status === 'pending' ? (
                            <p className="inline-flex items-center gap-1 text-[11px] text-amber-700 mt-0.5 whitespace-nowrap">
                              <Clock className="w-3 h-3" /> Aguardando assinatura
                            </p>
                          ) : null
                        )}
                        {w.approvalStatus === 'pendente_aprovacao' && (
                          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded mt-1 whitespace-nowrap">
                            <Clock className="w-3 h-3" /> Aguarda Aprovação Superior
                          </p>
                        )}
                        {w.approvalStatus === 'rejeitado' && (
                          <p
                            title={w.approvalNote || 'Rejeitada pelo Superior Hierárquico'}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded mt-1 whitespace-nowrap"
                          >
                            Rejeitada pelo Superior
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {(() => {
                          const awaitingApproval = isRecordAwaitingApproval(w);
                          return (
                        <div className="inline-flex items-center gap-1">
                          {w.status !== 'Cancelada' && w.status !== 'Anulada' && (
                            <button
                              type="button"
                              disabled={!w.generatedContent?.trim() || awaitingApproval}
                              onClick={() => setSignTarget(w)}
                              title={
                                awaitingApproval
                                  ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                                  : 'Assinatura Eletrónica por E-mail / Testemunhas'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md disabled:opacity-40 ${
                                sig.worker?.status === 'refused' && sig.witnessSignedCount < 2
                                  ? 'text-red-800 bg-red-50 hover:bg-red-100'
                                  : 'text-emerald-800 hover:bg-emerald-50'
                              }`}
                            >
                              <FileSignature className="w-3.5 h-3.5" />
                              Assinar
                            </button>
                          )}
                          {canCancelOrAnnulWarning(w) && (() => {
                            const meta = getWarningCancelMeta(w);
                            return (
                              <button
                                type="button"
                                onClick={() => openCancelWarningModal(w)}
                                title={meta.modalTitle}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                {meta.actionLabel}
                              </button>
                            );
                          })()}
                          {w.status !== 'Cancelada' && w.status !== 'Anulada' && (
                            <button
                              type="button"
                              disabled={
                                !w.generatedContent?.trim() ||
                                sendingPortalWarningId === w.id ||
                                awaitingApproval
                              }
                              onClick={() => void handleSendWarningToWorkerContencioso(w)}
                              title={
                                awaitingApproval
                                  ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                                  : 'Enviar directamente para o menu Contencioso no Portal do Trabalhador'
                              }
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-50 rounded-md disabled:opacity-40"
                            >
                              {sendingPortalWarningId === w.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              Portal
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={awaitingApproval}
                            onClick={() => setGmailTarget(w)}
                            title={
                              awaitingApproval
                                ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                                : dict.common.notifyGmail
                            }
                            className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-blue-50 rounded-md disabled:opacity-40"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={awaitingApproval}
                            onClick={() => setPrintTarget(w)}
                            title={
                              awaitingApproval
                                ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                                : dict.processes.emitA4
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50 rounded-md disabled:opacity-40"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            PDF / DOCX
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditWarning(w)}
                            title={dict.common.edit}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canPermanentlyDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(w);
                              }}
                              title={dict.common.delete}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Warning Modal with Formatted Preview + Company Logo */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingWarning
            ? `${dict.warnings.title} — ${editingWarning.code}`
            : `${dict.warnings.newWarning} (${previewCode})`
        }
        subtitle={dict.warnings.officialTextSub}
        size="2xl"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {editingWarning && canCancelOrAnnulWarning(editingWarning) && (() => {
                const meta = getWarningCancelMeta(editingWarning);
                return (
                  <button
                    type="button"
                    onClick={() => openCancelWarningModal(editingWarning)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {meta.actionLabel} Advertência
                  </button>
                );
              })()}
              <span className="text-xs text-slate-500">
                {isLocked ? dict.processes.readOnlyNotice : dict.warnings.officialTextSub}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                {dict.common.cancel}
              </button>
              {!isLocked && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                  >
                    {saving ? dict.common.saving : dict.common.save}
                  </button>
                  <button
                    type="button"
                    disabled={saving || !form.generatedContent.trim()}
                    onClick={() => handleSave(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                  >
                    <Printer className="w-4 h-4" />
                    {dict.warnings.saveAndEmit}
                  </button>
                </>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {editingWarning &&
            (editingWarning.status === 'Cancelada' || editingWarning.status === 'Anulada') && (
              <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-950 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-800">
                  <Ban className="w-4 h-4 shrink-0" />
                  {editingWarning.status === 'Anulada'
                    ? 'Advertência Concluída Anulada'
                    : 'Advertência em Curso Cancelada'}
                </div>
                <p className="text-xs text-rose-900 leading-relaxed">
                  <strong>Motivo registado:</strong>{' '}
                  {editingWarning.cancellationReason || 'Sem motivo detalhado.'}
                </p>
                <p className="text-[11px] text-rose-700 font-mono">
                  Registado por {editingWarning.cancelledByName || 'Utilizador'} (
                  {editingWarning.cancelledByEmail || '—'})
                  {editingWarning.cancelledAt
                    ? ` · ${new Date(editingWarning.cancelledAt).toLocaleString('pt-AO')}`
                    : ''}
                </p>
              </div>
            )}

          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Structured Infraction Data */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.warnings.lblWorker}
                </label>
                <EmployeeSearchPicker
                  employees={employees}
                  disabled={Boolean(editingWarning) || isLocked}
                  value={form.employeeId}
                  onChange={(empId) => {
                    setForm({ ...form, employeeId: empId });
                    if (empId && error?.toLowerCase().includes('trabalhador')) {
                      setError(null);
                    }
                  }}
                  placeholder="Pesquisar trabalhador por nome, nº mec., departamento..."
                  ariaLabel={dict.warnings.lblWorker}
                />
                {!form.employeeId && !editingWarning && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>Selecione o trabalhador</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Instrutor / Responsável Atribuído
                </label>
                <select
                  disabled={isLocked}
                  value={form.assignedToEmail}
                  onChange={(e) => {
                    const email = e.target.value;
                    const member = activeInstructors.find(
                      (m) => m.email.toLowerCase() === email.toLowerCase()
                    );
                    setForm({
                      ...form,
                      assignedToEmail: email,
                      assignedToName: member?.name || currentUserName,
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value={currentUserEmail.toLowerCase()}>
                    {currentUserName} ({currentUserEmail})
                  </option>
                  {activeInstructors
                    .filter((m) => m.email.toLowerCase() !== currentUserEmail.toLowerCase())
                    .map((m) => (
                      <option key={m.id} value={m.email.toLowerCase()}>
                        {m.name} — {m.title || 'Instrutor'} ({m.email})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.warnings.lblTemplate}
                </label>
                <select
                  disabled={isLocked}
                  value={
                    WARNING_TEMPLATES.find((t) => t.title === form.templateType)?.id ||
                    'personalizado'
                  }
                  onChange={(e) => applyTemplate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  {WARNING_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {dict.warnings.lblInfractionDate}
                  </label>
                  <input
                    type="date"
                    disabled={isLocked}
                    value={form.infractionDate}
                    onChange={(e) => setForm({ ...form, infractionDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {dict.warnings.lblSeverity}
                  </label>
                  <select
                    disabled={isLocked}
                    value={form.severity}
                    onChange={(e) =>
                      setForm({ ...form, severity: e.target.value as WarningSeverity })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {WARNING_SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {tEnum(language, 'warningSeverity', s)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.warnings.lblSummary}
                </label>
                <RichTextTextarea
                  variant="compact"
                  rows={5}
                  language={language}
                  disabled={isLocked}
                  value={form.infractionSummary}
                  onChange={(nextVal) => setForm({ ...form, infractionSummary: nextVal })}
                  placeholder={dict.warnings.summaryPlaceholder}
                />
                {!isLocked && (
                  <div className="mt-2">
                    <AudioRecorderButton
                      language={language}
                      context="Relato de infração para advertência escrita"
                      onTranscribed={(text) =>
                        setForm((prev) => ({
                          ...prev,
                          infractionSummary: prev.infractionSummary
                            ? `${prev.infractionSummary}\n${text}`
                            : text,
                        }))
                      }
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.warnings.lblLegalBasis}
                </label>
                <RichTextTextarea
                  variant="compact"
                  rows={2}
                  language={language}
                  disabled={isLocked}
                  value={form.legalBasis}
                  onChange={(nextVal) => setForm({ ...form, legalBasis: nextVal })}
                  textareaClassName="text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {dict.warnings.lblIssuedDate}
                  </label>
                  <input
                    type="date"
                    disabled={isLocked}
                    value={form.issuedDate}
                    onChange={(e) => setForm({ ...form, issuedDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {dict.warnings.lblStatus}
                  </label>
                  <select
                    disabled={isLocked}
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as WarningStatus })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {WARNING_STATUSES.filter(
                      (st) => (st !== 'Cancelada' && st !== 'Anulada') || st === form.status
                    ).map((st) => (
                      <option key={st} value={st}>
                        {tEnum(language, 'warningStatus', st)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Right Column: Rich Formatted Preview (with Company Logo) + Editor */}
            <div className="lg:col-span-7 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDocViewMode('preview')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md ${
                      docViewMode === 'preview'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {dict.common.formattedPreview}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocViewMode('edit')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md ${
                      docViewMode === 'edit'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {dict.common.editText}
                  </button>
                </div>

                {!isLocked && (
                  <div className="flex items-center gap-2">
                    {form.generatedContent.trim() && (
                      <button
                        type="button"
                        disabled={translating || generating}
                        onClick={handleTranslateDocument}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 whitespace-nowrap"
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
                          <Languages className="w-3.5 h-3.5" />
                        )}
                        <span className="tabular-nums">
                          {translating
                            ? `${dict.common.translating} ${aiProgress?.percent ?? 0}%`
                            : dict.common.translateAi}
                        </span>
                      </button>
                    )}
                    <GenerateEngineMenuButton
                      generating={generating}
                      disabled={translating}
                      progressPercent={aiProgress?.percent ?? 0}
                      generatingLabel={dict.warnings.generatingAi}
                      buttonLabel="Gerar"
                      onSelectEngine={(engine) => void handleGenerateWithAi(engine)}
                      onOpenSettings={onOpenAiSettings}
                      size="sm"
                    />
                  </div>
                )}
              </div>

              {docViewMode === 'preview' ? (
                <div className="flex-1 min-h-[420px] max-h-[520px] overflow-y-auto border border-slate-200 rounded-xl bg-white p-6">
                  {/* Inline Company Logo Letterhead */}
                  <div className="flex items-center justify-between gap-4 pb-4 mb-5 border-b border-slate-200">
                    <div className="flex items-center gap-3 min-w-0">
                      {company.logoDataUrl ? (
                        <img
                          src={company.logoDataUrl}
                          alt={company.companyName}
                          referrerPolicy="no-referrer"
                          className="h-10 max-w-[110px] object-contain shrink-0"
                        />
                      ) : (
                        <div className="h-9 w-9 rounded bg-slate-900 text-white flex items-center justify-center font-display font-bold text-xs shrink-0">
                          {(company.companyName || 'LL').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {company.companyName}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          NIF: {company.nif || '—'} · {previewCode}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {formatDatePt(form.issuedDate)}
                    </span>
                  </div>

                  {generating || translating ? (
                    <DocumentGenerationProgress
                      percent={aiProgress?.percent ?? 8}
                      title={
                        translating
                          ? `A adaptar idioma — ${previewCode}`
                          : `A gerar Advertência Escrita — ${previewCode}`
                      }
                      stage={
                        aiProgress?.stage || 'A analisar factos e enquadramento conforme Legislação Laboral Vigente...'
                      }
                      charCount={aiProgress?.charCount}
                      onCancel={cancelActiveGeneration}
                      cancelLabel={dict.common.cancel}
                    />
                  ) : form.generatedContent.trim() ? (
                    <>
                      <RichLegalText text={form.generatedContent} />
                      <div className="mt-6 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                        <span className="min-w-0">{buildCompanyDocumentFooterLine(company)}</span>
                        <span className="font-mono tabular-nums shrink-0">{previewCode}</span>
                      </div>
                    </>
                  ) : (
                    <div className="py-16 text-center text-xs text-slate-400">
                      {dict.warnings.emptyPreviewHint}
                    </div>
                  )}
                </div>
              ) : (
                <RichTextTextarea
                  variant="full"
                  rows={16}
                  language={language}
                  disabled={isLocked}
                  value={form.generatedContent}
                  onChange={(nextVal) => setForm({ ...form, generatedContent: nextVal })}
                  placeholder={dict.warnings.emptyPreviewHint}
                  className="flex-1"
                />
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Official Printable A4 Warning Modal */}
      {printTarget && (
        <DocumentPrintModal
          open={Boolean(printTarget)}
          onClose={() => setPrintTarget(null)}
          language={language}
          documentTitle={`Advertência Escrita — ${printTarget.code}`}
          referenceCode={printTarget.code}
          issuedDate={printTarget.issuedDate || printTarget.infractionDate}
          content={printTarget.generatedContent}
          company={company}
          employeeName={printTarget.employeeName}
          employeeMec={printTarget.employeeMec}
          signerName={printIssuerMember?.name || printTarget.issuerName || company.legalRepresentative}
          signerRole={printIssuerMember?.title || company.legalRepresentativeRole}
          signerSignatureUrl={printIssuerMember?.signatureDataUrl || company.signatureDataUrl}
          includeWorkerReceipt={true}
          workerSignatureInfo={printWorkerSignatureInfo}
        />
      )}

      {/* Electronic Signature & 2-Witness Refusal Modal */}
      <WarningSignatureModal
        open={Boolean(signTarget)}
        onClose={() => setSignTarget(null)}
        workspaceOwnerId={workspaceOwnerId}
        language={language}
        company={company}
        warning={signTarget}
        employee={
          signTarget ? employees.find((e) => e.id === signTarget.employeeId) : undefined
        }
        employees={employees}
        teamMembers={teamMembers}
        tickets={warningSignatures}
      />

      {/* Gmail Notification Modal */}
      {gmailTarget && (
        <GmailNotifyModal
          open={Boolean(gmailTarget)}
          onClose={() => setGmailTarget(null)}
          language={language}
          companyName={company.companyName}
          suggestedRecipients={gmailRecipients}
          defaultSubject={`[${gmailTarget.code}] Notificação de Advertência Escrita — ${gmailTarget.employeeName}`}
          defaultBody={`Exmo.(a) Sr.(a) **${gmailTarget.employeeName}**,\n\nInformamos que foi emitida a **Advertência Escrita n.º ${gmailTarget.code}** relativa a *${gmailTarget.templateType}* (ocorrência de ${formatDatePt(gmailTarget.infractionDate)}).\n\nSegue em anexo o documento oficial em formato PDF com o logótipo, dados da empresa, assinatura e carimbo oficial.\n\nSolicitamos que tome conhecimento formal do conteúdo do documento.\n\nCom os melhores cumprimentos,\n**${company.companyName}**`}
          pdfAttachmentGenerator={() => generatePdfBlob(buildWarningExportOptions(gmailTarget))}
          pdfAttachmentLabel={`Advertência Escrita — ${gmailTarget.code}`}
        />
      )}

      {/* Delete Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
        title={dict.warnings.deleteTitle}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setDeleteTarget(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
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
              <span>{deleteError}</span>
            </div>
          )}
          <p className="text-sm text-slate-600">
            {dict.warnings.deleteConfirmText}{' '}
            <strong className="font-mono text-slate-900">{deleteTarget?.code}</strong> —{' '}
            <strong className="text-slate-900">{deleteTarget?.employeeName}</strong>
          </p>
        </div>
      </Modal>

      {/* Cancel (in-progress) / Annul (concluded) Warning Modal */}
      {cancelTarget && (() => {
        const meta = getWarningCancelMeta(cancelTarget);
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
                  onClick={handleConfirmCancelWarning}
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
                  ? 'Esta advertência já se encontra concluída. A anulação ficará permanentemente registada no histórico com a data, autor e respectivo motivo.'
                  : 'O cancelamento encerra esta advertência em curso e ficará permanentemente registado no histórico com o respectivo motivo.'}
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
                      ? 'Descreva o fundamento legal ou administrativo para anular esta advertência...'
                      : 'Descreva o motivo do cancelamento desta advertência em curso...'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-rose-600"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Obrigatório (mínimo 5 caracteres). O registo passará a só de leitura.
                </p>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
});
