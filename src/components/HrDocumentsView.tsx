import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NumericInput } from './NumericInput';
import { FloatingActionButton } from './FloatingActionButton';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Award,
  BarChart3,
  BookOpen,
  BrainCircuit,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudUpload,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  FolderArchive,
  HardDrive,
  Languages,
  Layers,
  Loader2,
  Mail,
  Megaphone,
  Mic,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { runTwelveStageDocumentPipeline } from '../ai/cognitiveReasoningEngine';
import {
  interpretVoiceForHrDocument,
  parseEvidenceFileLocally,
} from '../ai/documentAndAudioParser';
import { loadLocalAiConfig, transcribeWithLocalWhisper } from '../ai/localInferenceProvider';
import type {
  AiEvidenceDocument,
  TraceableAiResult,
  VoiceDocumentInterpretation,
} from '../ai/types';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { useSignatories } from '../hooks/SignatoriesContext';
import {
  clampStr,
  type AppLanguage,
  type CompanySettings,
  type DisciplinaryProcess,
  type DocumentSignatureEntry,
  type Employee,
  type FinalSettlementRecord,
  type HrDocumentCategory,
  type HrDocumentRecord,
  type HrDocumentStatus,
  type HrDocumentType,
  type LegislationSource,
  type TeamMember,
  type WarningRecord,
} from '../types';
import { formatIsoDatePt, todayLocalIso } from '../utils/adminApi';
import {
  generateHrDocumentApi,
  transcribeAudioApi,
  translateDocumentApi,
  type DocumentEngineChoice,
} from '../utils/api';
import {
  buildHrDocumentDriveJobs,
  getRootDriveFolderName,
  type DriveDocumentJob,
} from '../utils/googleDrive';
import {
  getHrDocumentMeta,
  HR_DOCUMENT_CATALOG,
  HR_DOCUMENT_CATEGORIES,
  type HrDocumentTemplateMeta,
} from '../utils/hrDocumentsTemplates';
import {
  buildCompanyDocumentFooterLine,
  buildServiceDeclarationFooterLine,
  exportDocumentToDocx,
  exportDocumentToPdf,
  generatePdfBlob,
  isServiceDeclarationLayout,
  type ExportDocumentOptions,
} from '../utils/documentExport';
import {
  resolveDistinctSignerLines,
  stripTrailingDuplicateSignatureBlock,
} from '../utils/documentSignatureSanitizer';
import { I18N, LANGUAGES } from '../utils/i18n';
import { developHrDocumentOffline } from '../utils/offlineHrDocumentDeveloper';
import { stripRichFormatting } from '../utils/richTextFormat';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DocumentPrintModal } from './DocumentPrintModal';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { GenerateEngineMenuButton } from './GenerateEngineMenuButton';
import { GmailNotifyModal, type GmailSuggestedRecipient } from './GmailNotifyModal';
import { GoogleDriveSaveModal } from './GoogleDriveSaveModal';
import { Modal } from './Modal';
import { RichLegalText } from './RichLegalText';
import { RichTextTextarea } from './RichTextTextarea';
import { VerticalTabsLayout, type VerticalTabItem } from './VerticalTabsLayout';
import type { WorkspaceHierarchyInfo } from '../utils/teamAccess';
import {
  isRecordAwaitingApproval,
  submitSensitiveApprovalRequest,
} from '../utils/approvalWorkflow';

export type HrDocumentsTab =
  | HrDocumentCategory
  | 'emissao_massa'
  | 'emitidos'
  | 'arquivo'
  | 'resumo';

interface HrDocumentsViewProps {
  workspaceOwnerId: string;
  language: AppLanguage;
  company: CompanySettings;
  employees: Employee[];
  teamMembers?: TeamMember[];
  hrDocuments: HrDocumentRecord[];
  warnings?: WarningRecord[];
  processes?: DisciplinaryProcess[];
  settlements?: FinalSettlementRecord[];
  legislationSources?: LegislationSource[];
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  hierarchy?: WorkspaceHierarchyInfo;
  loading?: boolean;
  preselectedEmployeeId?: string | null;
  onClearPreselectedEmployee?: () => void;
  onOpenAiSettings?: () => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

const HR_DOC_STATUSES: HrDocumentStatus[] = ['Rascunho', 'Emitido', 'Assinado', 'Arquivado'];

const CATEGORY_META: Record<
  HrDocumentCategory,
  {
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  declaracoes: {
    label: 'Declarações & Certificados',
    subtitle: 'Declarações de serviço, antiguidade, certificados de trabalho, rendimentos, banco e visto.',
    icon: Award,
  },
  comunicacao: {
    label: 'Comunicação & Gestão',
    subtitle: 'Comunicados, circulares, ofícios, memorandos, informações de serviço, pareceres e despachos.',
    icon: Megaphone,
  },
  carreira: {
    label: 'Férias & Carreira',
    subtitle: 'Guias de férias, transferências, promoções, alterações de horário, avaliações e guias de marcha.',
    icon: CalendarRange,
  },
  contratual: {
    label: 'Contratos & Cadastro',
    subtitle: 'Propostas, requisições, contratos, adendas, fichas individuais, termos de equipamento e sigilo.',
    icon: FileSignature,
  },
  disciplinar_rh: {
    label: 'Cessação & Diligências',
    subtitle: 'Notificações de ausência, pedidos de esclarecimento, arquivamentos, autos de abandono e cessações.',
    icon: UserMinus,
  },
};

function isCategoryTab(tab: HrDocumentsTab): tab is HrDocumentCategory {
  return (
    tab === 'comunicacao' ||
    tab === 'declaracoes' ||
    tab === 'carreira' ||
    tab === 'contratual' ||
    tab === 'disciplinar_rh'
  );
}

function getNextCodeOffset(prefix: string, existingDocs: HrDocumentRecord[]): number {
  const year = new Date().getFullYear();
  const base = `${prefix}-${year}-`;
  let maxNum = 0;
  for (const item of existingDocs) {
    if (item.code.startsWith(base)) {
      const n = Number(item.code.slice(base.length));
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return maxNum;
}

function buildNextCode(prefix: string, existingDocs: HrDocumentRecord[], offset = 1): string {
  const year = new Date().getFullYear();
  const maxNum = getNextCodeOffset(prefix, existingDocs);
  return `${prefix}-${year}-${String(maxNum + offset).padStart(3, '0')}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler ficheiro de áudio.'));
    reader.readAsDataURL(blob);
  });
}

export function HrDocumentsView({
  workspaceOwnerId,
  language,
  company,
  employees,
  teamMembers = [],
  hrDocuments,
  warnings = [],
  processes = [],
  settlements = [],
  legislationSources = [],
  currentUserName,
  currentUserEmail,
  isAdmin,
  hierarchy,
  loading = false,
  preselectedEmployeeId,
  onClearPreselectedEmployee,
  onOpenAiSettings,
  onNotifyToast,
}: HrDocumentsViewProps) {
  const canPermanentlyDelete = hierarchy ? hierarchy.canPermanentlyDelete : isAdmin;
  const requiresApproval = Boolean(hierarchy?.requiresSuperiorApproval);
  const { activeSignatories, defaultAdditionalSignatories } = useSignatories();
  const [activeTab, setActiveTab] = useState<HrDocumentsTab>('declaracoes');
  const [quickSearch, setQuickSearch] = useState('');
  const [templatesCardCollapsed, setTemplatesCardCollapsed] = useState(true);
  const [dataEntryModalOpen, setDataEntryModalOpen] = useState(false);
  const previewSectionRef = useRef<HTMLElement | null>(null);

  // Single Document Editor state
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docType, setDocType] = useState<HrDocumentType>('declaracao_trabalho');
  const [code, setCode] = useState(() => buildNextCode('DTR', hrDocuments));
  const [title, setTitle] = useState('Declaração de Serviço');
  const [employeeId, setEmployeeId] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [issueDate, setIssueDate] = useState(() => todayLocalIso());
  const [status, setStatus] = useState<HrDocumentStatus>('Arquivado');
  const [signerKey, setSignerKey] = useState<string>('company');
  const [includeSignature, setIncludeSignature] = useState<boolean>(true);
  const [includeStamp, setIncludeStamp] = useState<boolean>(true);
  const [extraSignatories, setExtraSignatories] = useState<DocumentSignatureEntry[]>([]);
  const [extraSignatoryPick, setExtraSignatoryPick] = useState<string>('');
  const [extraSignatoriesTouched, setExtraSignatoriesTouched] = useState(false);
  const [extraFields, setExtraFields] = useState<Record<string, string>>({});
  const [customInstructions, setCustomInstructions] = useState('');
  const [content, setContent] = useState('');
  const [previewMode, setPreviewMode] = useState<'formatted' | 'edit'>('formatted');

  // Internal Cognitive AI, Voice-to-Document & Evidence Attachment state
  const [attachedEvidence, setAttachedEvidence] = useState<AiEvidenceDocument[]>([]);
  const [parsingEvidence, setParsingEvidence] = useState(false);
  const [lastTraceableResult, setLastTraceableResult] = useState<TraceableAiResult | null>(null);
  const [showTraceDetails, setShowTraceDetails] = useState(false);
  const [voiceInterpretation, setVoiceInterpretation] =
    useState<VoiceDocumentInterpretation | null>(null);
  const [listeningLiveVoice, setListeningLiveVoice] = useState(false);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  // Generation, Translation & Audio Dictation state
  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState(0);
  const [genStage, setGenStage] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const [translating, setTranslating] = useState(false);
  const [translateTarget, setTranslateTarget] = useState<AppLanguage>('en');
  const [copiedContent, setCopiedContent] = useState(false);

  const [recordingAudio, setRecordingAudio] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribingAudio, setTranscribingAudio] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [directExporting, setDirectExporting] = useState<'pdf' | 'doc' | null>(null);
  const [rowExportingKey, setRowExportingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  const currentEditingDoc = useMemo(
    () => (editingDocId ? hrDocuments.find((d) => d.id === editingDocId) || null : null),
    [editingDocId, hrDocuments]
  );
  const currentAwaitingApproval = isRecordAwaitingApproval(currentEditingDoc);

  useEffect(() => {
    if (!feedback || !onNotifyToast) return;
    onNotifyToast({
      title:
        feedback.kind === 'error'
          ? 'Não foi possível concluir a acção'
          : 'Documento RH · Acção concluída',
      body: feedback.text,
      tone: feedback.kind === 'error' ? 'critical' : 'success',
    });
  }, [feedback, onNotifyToast]);

  // Batch Issuance state ("Emissão em Massa")
  const [batchDocType, setBatchDocType] = useState<HrDocumentType>('declaracao_trabalho');
  const [batchIssueDate, setBatchIssueDate] = useState(() => todayLocalIso());
  const [batchStatus, setBatchStatus] = useState<HrDocumentStatus>('Emitido');
  const [batchDeptFilter, setBatchDeptFilter] = useState<string>('all');
  const [batchEmpSearch, setBatchEmpSearch] = useState('');
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [batchExtraFields, setBatchExtraFields] = useState<Record<string, string>>({});
  const [batchProcessing, setBatchProcessing] = useState(false);
  const [batchDoneDocs, setBatchDoneDocs] = useState<HrDocumentRecord[]>([]);

  // Issued & Archive filters & modals
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategory, setHistoryCategory] = useState<'all' | HrDocumentCategory>('all');
  const [historyStatus, setHistoryStatus] = useState<'all' | HrDocumentStatus>('all');
  const [historyDept, setHistoryDept] = useState<string>('all');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historySort, setHistorySort] = useState<
    SortState<'code' | 'doc' | 'worker' | 'date' | 'status'>
  >({ key: 'date', dir: 'desc' });
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveCategory, setArchiveCategory] = useState<'all' | HrDocumentCategory>('all');
  const [archiveDept, setArchiveDept] = useState<string>('all');
  const [archiveDateFrom, setArchiveDateFrom] = useState('');
  const [archiveDateTo, setArchiveDateTo] = useState('');
  const [archiveSort, setArchiveSort] = useState<
    SortState<'code' | 'doc' | 'worker' | 'date' | 'status'>
  >({ key: 'date', dir: 'desc' });
  const [collapsedArchiveCategories, setCollapsedArchiveCategories] = useState<
    Record<string, boolean>
  >({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewRecord, setPreviewRecord] = useState<HrDocumentRecord | null>(null);

  // Print, Gmail & Google Drive Modals
  const [printPayload, setPrintPayload] = useState<{
    title: string;
    code: string;
    issuedDate: string;
    content: string;
    employeeName?: string;
    employeeMec?: string;
    signerName?: string;
    signerRole?: string;
    signerSignatureUrl?: string;
    isInstructorSigned?: boolean;
    includeWorkerReceipt?: boolean;
    includeSignature?: boolean;
    includeStamp?: boolean;
    additionalSignatories?: DocumentSignatureEntry[];
  } | null>(null);
  const [gmailPayload, setGmailPayload] = useState<{
    subject: string;
    body: string;
    recipients: GmailSuggestedRecipient[];
    pdfAttachmentGenerator: () => Promise<{ blob: Blob; filename: string }>;
    pdfAttachmentLabel: string;
  } | null>(null);
  const [driveModalJobs, setDriveModalJobs] = useState<DriveDocumentJob[] | null>(null);
  const [driveModalMode, setDriveModalMode] = useState<'single' | 'bulk'>('single');

  const selectedMeta = useMemo(() => getHrDocumentMeta(docType), [docType]);
  const batchMeta = useMemo(() => getHrDocumentMeta(batchDocType), [batchDocType]);
  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === employeeId) || null,
    [employees, employeeId]
  );

  // Preselect employee when navigated from "Dados dos Trabalhadores"
  useEffect(() => {
    if (!preselectedEmployeeId) return;
    const emp = employees.find((e) => e.id === preselectedEmployeeId);
    if (emp) {
      setEmployeeId(emp.id);
      setRecipientName(emp.fullName);
      setActiveTab('declaracoes');
      setDocType('declaracao_trabalho');
      const meta = getHrDocumentMeta('declaracao_trabalho');
      const nextCode = buildNextCode(meta.prefix, hrDocuments);
      setCode(nextCode);
      setTitle(meta.title);
      setEditingDocId(null);
      setContent(
        developHrDocumentOffline({
          docType: 'declaracao_trabalho',
          code: nextCode,
          issueDate: todayLocalIso(),
          company,
          employee: emp,
          recipientName: emp.fullName,
          extraFields: {},
          language,
        })
      );
      setFeedback({
        kind: 'success',
        text: `Trabalhador ${emp.fullName} (${emp.mecNumber}) carregado. Escolha o modelo ou emita o documento.`,
      });
    }
    onClearPreselectedEmployee?.();
  }, [preselectedEmployeeId, employees, company, hrDocuments, onClearPreselectedEmployee]);

  // Cleanup recorder & abort on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const activeSigners = useMemo(() => {
    const activeMembers = teamMembers.filter((m) => m.active !== false);
    return activeMembers;
  }, [teamMembers]);

  useEffect(() => {
    if (!extraSignatoriesTouched) {
      setExtraSignatories(defaultAdditionalSignatories);
    }
  }, [defaultAdditionalSignatories, extraSignatoriesTouched]);

  const resolvedSigner = useMemo(() => {
    if (signerKey.startsWith('sig:')) {
      const sigId = signerKey.slice(4);
      const found = activeSignatories.find((s) => s.id === sigId);
      if (found) {
        return {
          name: found.name,
          role: found.role,
          signatureUrl: found.signatureDataUrl || undefined,
          isInstructorSigned: false,
        };
      }
    }
    if (signerKey !== 'company') {
      const m = activeSigners.find((item) => item.id === signerKey);
      if (m) {
        return {
          name: m.name,
          role: m.title || (m.role === 'admin' ? 'Administrador' : 'Instrutor / RH'),
          signatureUrl: m.signatureDataUrl || company.signatureDataUrl,
          isInstructorSigned: true,
        };
      }
    }
    return {
      name: company.legalRepresentative || 'Representante Legal',
      role: company.legalRepresentativeRole || 'Direcção Geral',
      signatureUrl: company.signatureDataUrl,
      isInstructorSigned: false,
    };
  }, [signerKey, activeSigners, activeSignatories, company]);

  const handleAddExtraSignatory = () => {
    if (!extraSignatoryPick) return;
    let entry: DocumentSignatureEntry | null = null;
    if (extraSignatoryPick.startsWith('sig:')) {
      const s = activeSignatories.find((item) => item.id === extraSignatoryPick.slice(4));
      if (s) {
        entry = {
          id: `${extraSignatoryPick}-${Date.now()}`,
          name: s.name,
          role: s.role,
          headerLabel: s.department || 'Signatário',
          signatureDataUrl: s.signatureDataUrl || undefined,
          includeDateLine: false,
        };
      }
    } else if (extraSignatoryPick.startsWith('member:')) {
      const m = activeSigners.find((item) => item.id === extraSignatoryPick.slice(7));
      if (m) {
        entry = {
          id: `${extraSignatoryPick}-${Date.now()}`,
          name: m.name,
          role: m.title || (m.role === 'admin' ? 'Administrador' : 'Instrutor / RH'),
          headerLabel: m.department || 'Signatário',
          signatureDataUrl: m.signatureDataUrl || undefined,
          includeDateLine: false,
        };
      }
    } else if (extraSignatoryPick === 'company' && company.legalRepresentative) {
      entry = {
        id: `company-${Date.now()}`,
        name: company.legalRepresentative,
        role: company.legalRepresentativeRole || 'Direcção Geral',
        headerLabel: 'Pela Administração / Direcção',
        signatureDataUrl: company.signatureDataUrl || undefined,
        includeDateLine: false,
      };
    }
    if (!entry) return;
    const dup = extraSignatories.some(
      (item) => item.name.trim().toLowerCase() === entry!.name.trim().toLowerCase()
    );
    if (!dup) {
      setExtraSignatoriesTouched(true);
      setExtraSignatories((prev) => [...prev, entry!]);
    }
    setExtraSignatoryPick('');
  };

  const templatesByCategory = useMemo(() => {
    const map: Record<HrDocumentCategory, HrDocumentTemplateMeta[]> = {
      comunicacao: [],
      declaracoes: [],
      carreira: [],
      contratual: [],
      disciplinar_rh: [],
    };
    for (const tpl of HR_DOCUMENT_CATALOG) {
      map[tpl.category].push(tpl);
    }
    return map;
  }, []);

  const quickSearchResults = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    return HR_DOCUMENT_CATALOG.filter(
      (tpl) =>
        tpl.title.toLowerCase().includes(q) ||
        tpl.shortDesc.toLowerCase().includes(q) ||
        tpl.prefix.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [quickSearch]);

  const stats = useMemo(() => {
    const total = hrDocuments.length;
    const signed = hrDocuments.filter((d) => d.status === 'Assinado').length;
    const issued = hrDocuments.filter((d) => d.status === 'Emitido').length;
    const drafts = hrDocuments.filter((d) => d.status === 'Rascunho').length;
    const archived = hrDocuments.filter((d) => d.status === 'Arquivado').length;
    const activeIssued = hrDocuments.filter((d) => d.status !== 'Arquivado').length;

    const byCategory = (Object.keys(CATEGORY_META) as HrDocumentCategory[]).map((cat) => ({
      category: cat,
      label: CATEGORY_META[cat].label,
      count: hrDocuments.filter((d) => d.docCategory === cat).length,
      modelsCount: templatesByCategory[cat].length,
    }));

    const typeCounts = new Map<HrDocumentType, number>();
    for (const d of hrDocuments) {
      typeCounts.set(d.docType, (typeCounts.get(d.docType) || 0) + 1);
    }
    const topTypes = Array.from(typeCounts.entries())
      .map(([type, count]) => ({
        type,
        title: getHrDocumentMeta(type).title,
        prefix: getHrDocumentMeta(type).prefix,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return { total, signed, issued, drafts, archived, activeIssued, byCategory, topTypes };
  }, [hrDocuments, templatesByCategory]);

  const allHrDriveJobs = useMemo(
    () =>
      buildHrDocumentDriveJobs({
        company,
        teamMembers,
        hrDocuments,
      }),
    [company, teamMembers, hrDocuments]
  );

  const docDepartments = useMemo(() => {
    const set = new Set<string>();
    for (const d of hrDocuments) {
      if (d.employeeDepartment?.trim()) set.add(d.employeeDepartment.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [hrDocuments]);

  const hasHistoryFilters =
    Boolean(historySearch.trim()) ||
    historyCategory !== 'all' ||
    historyStatus !== 'all' ||
    historyDept !== 'all' ||
    Boolean(historyDateFrom) ||
    Boolean(historyDateTo);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = hrDocuments.filter((item) => {
      if (item.status === 'Arquivado') return false;
      if (historyCategory !== 'all' && item.docCategory !== historyCategory) return false;
      if (historyStatus !== 'all' && item.status !== historyStatus) return false;
      if (historyDept !== 'all' && (item.employeeDepartment || '').trim() !== historyDept) return false;
      if (!matchesDateRange(item.issueDate, historyDateFrom, historyDateTo)) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.employeeName.toLowerCase().includes(q) ||
        item.employeeMec.toLowerCase().includes(q) ||
        item.recipientName.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, historySort, (item, key) => {
      switch (key) {
        case 'code':
          return item.code;
        case 'doc':
          return item.title;
        case 'worker':
          return item.employeeName || item.recipientName || '';
        case 'date':
          return item.issueDate || '';
        case 'status':
          return item.status;
      }
    });
  }, [
    hrDocuments,
    historyCategory,
    historyStatus,
    historyDept,
    historyDateFrom,
    historyDateTo,
    historySearch,
    historySort,
  ]);

  const hasArchiveFilters =
    Boolean(archiveSearch.trim()) ||
    archiveCategory !== 'all' ||
    archiveDept !== 'all' ||
    Boolean(archiveDateFrom) ||
    Boolean(archiveDateTo);

  const filteredArchived = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    const list = hrDocuments.filter((item) => {
      if (item.status !== 'Arquivado') return false;
      if (archiveCategory !== 'all' && item.docCategory !== archiveCategory) return false;
      if (archiveDept !== 'all' && (item.employeeDepartment || '').trim() !== archiveDept) return false;
      if (!matchesDateRange(item.issueDate, archiveDateFrom, archiveDateTo)) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.employeeName.toLowerCase().includes(q) ||
        item.employeeMec.toLowerCase().includes(q) ||
        item.recipientName.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, archiveSort, (item, key) => {
      switch (key) {
        case 'code':
          return item.code;
        case 'doc':
          return item.title;
        case 'worker':
          return item.employeeName || item.recipientName || '';
        case 'date':
          return item.issueDate || '';
        case 'status':
          return item.status;
      }
    });
  }, [
    hrDocuments,
    archiveCategory,
    archiveDept,
    archiveDateFrom,
    archiveDateTo,
    archiveSearch,
    archiveSort,
  ]);

  const archivedCountByCategory = useMemo(() => {
    const counts: Record<HrDocumentCategory, number> = {
      declaracoes: 0,
      comunicacao: 0,
      carreira: 0,
      contratual: 0,
      disciplinar_rh: 0,
    };
    for (const item of hrDocuments) {
      if (item.status !== 'Arquivado') continue;
      if (item.docCategory in counts) {
        counts[item.docCategory] += 1;
      }
    }
    return counts;
  }, [hrDocuments]);

  const groupedArchivedByCategory = useMemo(() => {
    const orderedCategories: HrDocumentCategory[] = [
      'declaracoes',
      'comunicacao',
      'carreira',
      'contratual',
      'disciplinar_rh',
    ];
    const buckets = new Map<HrDocumentCategory, HrDocumentRecord[]>();
    for (const cat of orderedCategories) {
      buckets.set(cat, []);
    }
    for (const item of filteredArchived) {
      const cat: HrDocumentCategory =
        item.docCategory in CATEGORY_META ? item.docCategory : 'declaracoes';
      const list = buckets.get(cat);
      if (list) list.push(item);
    }
    return orderedCategories
      .map((cat) => ({
        category: cat,
        meta: CATEGORY_META[cat],
        items: buckets.get(cat) || [],
      }))
      .filter((group) => group.items.length > 0);
  }, [filteredArchived]);

  const toggleArchiveCategoryGroup = (category: HrDocumentCategory) => {
    setCollapsedArchiveCategories((prev) => ({
      ...prev,
      [category]: !prev[category],
    }));
  };

  // Batch helpers
  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const emp of employees) {
      if (emp.department?.trim()) set.add(emp.department.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  const batchFilteredEmployees = useMemo(() => {
    const q = batchEmpSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (e.status === 'Cessado') return false;
      if (batchDeptFilter !== 'all' && (e.department || '').trim() !== batchDeptFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.mecNumber.toLowerCase().includes(q) ||
        (e.role || '').toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q)
      );
    });
  }, [employees, batchDeptFilter, batchEmpSearch]);

  const batchPreviewText = useMemo(() => {
    const sampleEmp =
      employees.find((e) => e.id === batchSelectedIds[0]) || batchFilteredEmployees[0] || null;
    return developHrDocumentOffline({
      docType: batchDocType,
      code: buildNextCode(batchMeta.prefix, hrDocuments, 1),
      issueDate: batchIssueDate,
      company,
      employee: sampleEmp,
      recipientName: sampleEmp?.fullName || '',
      extraFields: batchExtraFields,
      language,
    });
  }, [
    batchDocType,
    batchMeta.prefix,
    hrDocuments,
    batchIssueDate,
    company,
    employees,
    batchSelectedIds,
    batchFilteredEmployees,
    batchExtraFields,
    language,
  ]);

  const selectTemplateAndSync = (
    type: HrDocumentType,
    switchTab = false,
    openModal = false
  ) => {
    const meta = getHrDocumentMeta(type);
    if (switchTab) {
      setActiveTab(meta.category);
    }
    setDocType(type);
    setEditingDocId(null);
    const nextCode = buildNextCode(meta.prefix, hrDocuments);
    setCode(nextCode);
    setTitle(meta.title);
    setExtraFields({});
    setCustomInstructions('');
    setFeedback(null);
    const emp = employees.find((e) => e.id === employeeId) || null;
    const draft = developHrDocumentOffline({
      docType: type,
      code: nextCode,
      issueDate,
      company,
      employee: emp,
      recipientName,
      extraFields: {},
      language,
    });
    setContent(draft);
    if (openModal) {
      setDataEntryModalOpen(true);
    }
  };

  const handleSelectVerticalTab = (tabId: string) => {
    const nextTab = tabId as HrDocumentsTab;
    setActiveTab(nextTab);
    setDataEntryModalOpen(false);
    setFeedback(null);
    if (isCategoryTab(nextTab)) {
      const catTemplates = templatesByCategory[nextTab];
      const currentBelongsToCat = catTemplates.some((t) => t.type === docType);
      if (!currentBelongsToCat && catTemplates.length > 0 && !editingDocId) {
        selectTemplateAndSync(catTemplates[0].type, false, false);
      }
    }
  };

  const handleResetForm = () => {
    setEditingDocId(null);
    const nextCode = buildNextCode(selectedMeta.prefix, hrDocuments);
    setCode(nextCode);
    setTitle(selectedMeta.title);
    setExtraFields({});
    setCustomInstructions('');
    setIssueDate(todayLocalIso());
    setStatus('Arquivado');
    setContent('');
    setFeedback(null);
  };

  const handleApplyModalDataAndPreview = () => {
    if (!editingDocId) {
      const targetCode = code.trim() || buildNextCode(selectedMeta.prefix, hrDocuments);
      const draft = developHrDocumentOffline({
        docType,
        code: targetCode,
        issueDate,
        company,
        employee: selectedEmployee,
        recipientName,
        extraFields,
        language,
      });
      setContent(draft);
      setPreviewMode('formatted');
    }
    setDataEntryModalOpen(false);
    window.setTimeout(() => {
      previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleGenerateWithEngine = async (engine: DocumentEngineChoice) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    setGenProgress(12);
    setGenStage(
      engine === 'gemini'
        ? 'A ligar ao Gemini online para redacção oficial...'
        : engine === 'other_external'
          ? 'A ligar ao provedor externo configurado...'
          : 'A gerar minuta com Lexxina Offline conforme Legislação Laboral Vigente...'
    );
    setFeedback(null);

    try {
      const targetCode = code.trim() || buildNextCode(selectedMeta.prefix, hrDocuments);
      const generated = await generateHrDocumentApi(
        {
          docType,
          docTitle: title.trim() || selectedMeta.title,
          code: targetCode,
          issueDate,
          company,
          employee: selectedEmployee,
          recipientName,
          extraFields,
          customInstructions,
          language,
        },
        {
          engineOverride: engine,
          signal: controller.signal,
          onProgress: (upd) => {
            setGenProgress(upd.percent);
            setGenStage(upd.stage);
            if (upd.partialText) setContent(upd.partialText);
          },
        }
      );
      setContent(generated);
      const engineLabel =
        engine === 'gemini'
          ? 'Gemini online'
          : engine === 'other_external'
            ? 'IA Externa'
            : engine === 'other_manual'
              ? 'Modelo Estruturado'
              : 'Lexxina Offline';
      setFeedback({
        kind: 'success',
        text: `Documento «${selectedMeta.title}» gerado via ${engineLabel} e pronto para revisão ou impressão.`,
      });
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        setFeedback({ kind: 'error', text: 'Geração cancelada pelo utilizador.' });
      } else {
        setFeedback({
          kind: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Não foi possível gerar o documento. Tente com «Lexxina Offline».',
        });
      }
    } finally {
      setGenerating(false);
      setGenProgress(0);
      setGenStage('');
      abortRef.current = null;
    }
  };

  const handleTranslateContent = async () => {
    if (!content.trim()) {
      setFeedback({ kind: 'error', text: 'Gere ou redija primeiro o documento para traduzir.' });
      return;
    }
    setTranslating(true);
    setFeedback(null);
    try {
      const translated = await translateDocumentApi({
        content,
        targetLanguage: translateTarget,
        documentType: title || selectedMeta.title,
      });
      setContent(translated);
      const langLabel =
        LANGUAGES.find((l) => l.code === translateTarget)?.label || translateTarget.toUpperCase();
      setFeedback({
        kind: 'success',
        text: `Documento traduzido para ${langLabel}.`,
      });
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao traduzir documento.',
      });
    } finally {
      setTranslating(false);
    }
  };

  const handleRunInternalCognitivePipeline = async (overrideParams?: {
    docType?: HrDocumentType;
    code?: string;
    employee?: Employee | null;
    recipientName?: string;
    extra?: Record<string, string>;
    voiceNotes?: string;
  }) => {
    const targetDocType = overrideParams?.docType || docType;
    const targetMeta = getHrDocumentMeta(targetDocType);
    const targetCode =
      overrideParams?.code || code.trim() || buildNextCode(targetMeta.prefix, hrDocuments);
    const targetEmp =
      overrideParams?.employee !== undefined ? overrideParams.employee : selectedEmployee;
    const targetRecipient =
      overrideParams?.recipientName !== undefined ? overrideParams.recipientName : recipientName;
    const targetExtra = overrideParams?.extra || extraFields;
    const targetNotes =
      overrideParams?.voiceNotes !== undefined ? overrideParams.voiceNotes : customInstructions;

    setGenerating(true);
    setGenProgress(25);
    setGenStage('Motor Cognitivo Interno (12 etapas): a pesquisar base documental e legislação...');
    setFeedback(null);

    try {
      const result = await runTwelveStageDocumentPipeline({
        docType: targetDocType,
        code: targetCode,
        issueDate,
        employee: targetEmp,
        recipientName: targetRecipient,
        extra: targetExtra,
        voiceOrPromptNotes: targetNotes,
        context: {
          ownerId: workspaceOwnerId,
          userEmail: currentUserEmail,
          company,
          employees,
          warnings,
          processes,
          hrDocuments,
          settlements,
          legislationSources,
          uploadedEvidence: attachedEvidence,
        },
      });
      setGenProgress(100);
      setContent(result.producedDocument.content);
      setLastTraceableResult(result);
      setPreviewMode('formatted');
      setFeedback({
        kind: result.localUnavailableNotice ? 'error' : 'success',
        text: result.localUnavailableNotice
          ? `${result.localUnavailableNotice} Foi gerada minuta local rastreável (${result.sourcesConsulted.length} fonte(s)).`
          : `Documento «${targetMeta.title}» produzido pelo Motor Cognitivo Interno (${result.modelLabel}) em 12 etapas com ${result.sourcesConsulted.length} fonte(s) consultada(s).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao executar o motor cognitivo interno de 12 etapas.',
      });
    } finally {
      setGenerating(false);
      setGenProgress(0);
      setGenStage('');
    }
  };

  const handleInterpretVoiceAndGenerate = async (spokenTextInput?: string) => {
    const text = (spokenTextInput ?? customInstructions).trim();
    if (!text) {
      setFeedback({
        kind: 'error',
        text: 'Dite por voz, carregue um áudio ou escreva as instruções antes de interpretar e gerar.',
      });
      return;
    }
    const interp = interpretVoiceForHrDocument({
      transcript: text,
      employees,
      fallbackDocType: docType,
    });
    setVoiceInterpretation(interp);
    const meta = getHrDocumentMeta(interp.detectedDocType);
    const nextCode =
      interp.detectedDocType !== docType
        ? buildNextCode(meta.prefix, hrDocuments)
        : code.trim() || buildNextCode(meta.prefix, hrDocuments);

    if (interp.detectedDocType !== docType) {
      setActiveTab(meta.category);
      setDocType(interp.detectedDocType);
      setCode(nextCode);
      setTitle(meta.title);
      setEditingDocId(null);
    }

    const nextEmployee = interp.matchedEmployee || selectedEmployee;
    if (interp.matchedEmployee) {
      setEmployeeId(interp.matchedEmployee.id);
    }
    const nextRecipient = interp.recipientName || nextEmployee?.fullName || recipientName;
    if (nextRecipient) {
      setRecipientName(nextRecipient);
    }
    const mergedExtra = { ...extraFields, ...interp.extractedFields };
    setExtraFields(mergedExtra);

    await handleRunInternalCognitivePipeline({
      docType: interp.detectedDocType,
      code: nextCode,
      employee: nextEmployee,
      recipientName: nextRecipient,
      extra: mergedExtra,
      voiceNotes: text,
    });
    setDataEntryModalOpen(false);
    window.setTimeout(() => {
      previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleToggleLocalLiveVoice = () => {
    if (listeningLiveVoice) {
      speechRecRef.current?.stop();
      setListeningLiveVoice(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      setFeedback({
        kind: 'error',
        text: 'O seu navegador não suporta ditado directo (Web Speech API). Utilize «Gravar Áudio» ou «Carregar Áudio».',
      });
      return;
    }

    setFeedback(null);
    const rec = new SpeechRecCtor();
    rec.lang = language === 'en' ? 'en-US' : language === 'fr' ? 'fr-FR' : language === 'es' ? 'es-ES' : 'pt-PT';
    rec.continuous = true;
    rec.interimResults = false;
    let accumulated = customInstructions.trim();

    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res && res[0]?.transcript) {
          parts.push(res[0].transcript.trim());
        }
      }
      const combined = [accumulated, ...parts].filter(Boolean).join(' ').trim();
      setCustomInstructions(combined);
    };
    rec.onerror = () => {
      setListeningLiveVoice(false);
    };
    rec.onend = () => {
      setListeningLiveVoice(false);
      speechRecRef.current = null;
    };

    try {
      rec.start();
      speechRecRef.current = rec;
      setListeningLiveVoice(true);
    } catch {
      setListeningLiveVoice(false);
      setFeedback({
        kind: 'error',
        text: 'Não foi possível iniciar o microfone local. Verifique as permissões do navegador.',
      });
    }
  };

  const handleAttachEvidenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParsingEvidence(true);
    setFeedback(null);
    try {
      const parsed = await parseEvidenceFileLocally({
        file,
        ownerId: workspaceOwnerId,
        knownEmployees: employees,
        employeeId: selectedEmployee?.id,
      });
      setAttachedEvidence((prev) => [parsed, ...prev].slice(0, 8));
      setFeedback({
        kind: parsed.ocrNotice ? 'error' : 'success',
        text: parsed.ocrNotice
          ? `${parsed.fileName}: ${parsed.ocrNotice}`
          : `Documento «${parsed.fileName}» lido localmente (${parsed.charCount} caracteres) e pronto para fundamentar a geração.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao ler o documento anexado localmente.',
      });
    } finally {
      setParsingEvidence(false);
    }
  };

  // Audio Dictation handlers
  const handleStartAudioRecording = async () => {
    if (recordingAudio) return;
    setFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setRecordingAudio(false);
        setRecordSeconds(0);
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size < 200) return;
        await handleTranscribeBlob(blob, recorder.mimeType || 'audio/webm', true);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingAudio(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setFeedback({
        kind: 'error',
        text: 'Não foi possível aceder ao microfone. Verifique as permissões do navegador ou carregue um ficheiro de áudio.',
      });
    }
  };

  const handleStopAudioRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await handleTranscribeBlob(file, file.type || 'audio/mpeg', true);
  };

  const handleTranscribeBlob = async (blob: Blob, mimeType: string, autoInterpret = false) => {
    setTranscribingAudio(true);
    setFeedback(null);
    try {
      const base64 = await blobToBase64(blob);
      const localCfg = loadLocalAiConfig();
      let transcript = '';

      // Try local Whisper first when privacy lock is active
      if (localCfg.blockExternalFallback && localCfg.whisperEndpointUrl) {
        const localWhisper = await transcribeWithLocalWhisper({
          config: localCfg,
          audioBase64: base64,
          mimeType,
        });
        if (localWhisper.ok && localWhisper.transcript) {
          transcript = localWhisper.transcript;
        }
      }

      if (!transcript) {
        if (localCfg.blockExternalFallback) {
          setFeedback({
            kind: 'error',
            text: 'Servidor local Whisper não detectado e bloqueio de APIs externas activo. Utilize «Ditar por Voz (Local)» para transcrição directa no navegador sem enviar áudio para fora.',
          });
          return;
        }
        transcript = await transcribeAudioApi({
          audioBase64: base64,
          mimeType,
          context: `Instruções para emissão do documento de RH: ${selectedMeta.title}`,
          language,
        });
      }

      if (transcript.trim()) {
        const combined = customInstructions.trim()
          ? `${customInstructions.trim()}\n${transcript.trim()}`
          : transcript.trim();
        setCustomInstructions(combined);
        if (autoInterpret) {
          await handleInterpretVoiceAndGenerate(combined);
        } else {
          setFeedback({
            kind: 'success',
            text: 'Áudio transcrito com sucesso. Clique em «Interpretar Voz e Gerar» para preencher e emitir automaticamente.',
          });
        }
      }
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao transcrever o áudio.',
      });
    } finally {
      setTranscribingAudio(false);
    }
  };

  const handleCopyContent = async () => {
    if (!content.trim()) return;
    try {
      await navigator.clipboard.writeText(stripRichFormatting(content));
      setCopiedContent(true);
      window.setTimeout(() => setCopiedContent(false), 2000);
    } catch {
      setFeedback({ kind: 'error', text: 'Não foi possível copiar o texto automaticamente.' });
    }
  };

  const handleSaveDocument = async (forceArchive = true) => {
    setFeedback(null);
    if (!content.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Gere ou redija o conteúdo do documento antes de guardar.',
      });
      return;
    }
    if (selectedMeta.requiresEmployee && !selectedEmployee && !recipientName.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Seleccione o trabalhador ou indique o destinatário do documento.',
      });
      return;
    }

    setSaving(true);
    try {
      const cleanCode = clampStr(code, 40) || buildNextCode(selectedMeta.prefix, hrDocuments);
      const cleanTitle = clampStr(title, 180) || selectedMeta.title;
      const cleanContent = clampStr(content, 40000);
      const cleanRecipient =
        clampStr(recipientName, 160) ||
        clampStr(
          selectedEmployee?.fullName || extraFields.audience || extraFields.candidateName,
          160
        );
      const effectiveStatus: HrDocumentStatus = forceArchive ? 'Arquivado' : status;
      if (forceArchive && status !== 'Arquivado') {
        setStatus('Arquivado');
      }

      const needsSuperiorApproval = requiresApproval && effectiveStatus !== 'Rascunho';
      const nowIso = new Date().toISOString();
      const baseFields = {
        code: cleanCode,
        docType,
        docCategory: selectedMeta.category,
        title: cleanTitle,
        employeeId: selectedEmployee?.id || '',
        employeeName: clampStr(selectedEmployee?.fullName || '', 160),
        employeeMec: clampStr(selectedEmployee?.mecNumber || '', 40),
        employeeRole: clampStr(selectedEmployee?.role || '', 120),
        employeeDepartment: clampStr(selectedEmployee?.department || '', 100),
        issueDate: /^\d{4}-\d{2}-\d{2}$/.test(issueDate) ? issueDate : todayLocalIso(),
        recipientName: cleanRecipient,
        content: cleanContent,
        status: effectiveStatus,
        ...(needsSuperiorApproval
          ? {
              approvalStatus: 'pendente_aprovacao' as const,
              submittedForApprovalByName: clampStr(currentUserName, 120) || 'Equipa RH',
              submittedForApprovalByEmail: clampStr(currentUserEmail, 120).toLowerCase(),
              submittedForApprovalAtIso: nowIso,
              approvedByName: '',
              approvedByEmail: '',
              approvedAtIso: '',
              approvalNote: '',
            }
          : !editingDocId
            ? { approvalStatus: 'aprovado' as const }
            : {}),
        updatedAt: serverTimestamp(),
      };

      const categoryLabel = CATEGORY_META[selectedMeta.category]?.label || selectedMeta.category;
      let savedRecordId = editingDocId || '';

      if (editingDocId) {
        await updateDoc(doc(db, 'hrDocuments', editingDocId), baseFields);
      } else {
        const docRef = await addDoc(collection(db, 'hrDocuments'), {
          ownerId: workspaceOwnerId,
          ...baseFields,
          createdByName: clampStr(currentUserName, 120) || 'Equipa RH',
          createdByEmail: clampStr(currentUserEmail, 120).toLowerCase(),
          createdAt: serverTimestamp(),
        });
        savedRecordId = docRef.id;
        setEditingDocId(docRef.id);
      }

      if (needsSuperiorApproval && savedRecordId) {
        await submitSensitiveApprovalRequest({
          ownerId: workspaceOwnerId,
          entityType: 'hr_document',
          entityId: savedRecordId,
          entityCode: cleanCode,
          entityTitle: cleanTitle,
          targetName: cleanRecipient || selectedEmployee?.fullName || 'Geral',
          targetMec: selectedEmployee?.mecNumber || '',
          actionKind: `Emissão de Documento (${effectiveStatus})`,
          summary: `${cleanCode} · ${cleanTitle}`,
          details: stripRichFormatting(cleanContent).slice(0, 1800),
          requestedByName: currentUserName || 'Administrador Nível 2',
          requestedByEmail: currentUserEmail,
          requestedByLevel: 'nivel_2',
        });
        setFeedback({
          kind: 'success',
          text: `Documento ${cleanCode} guardado (${effectiveStatus}) e submetido para Aprovação do Administrador Superior Hierárquico antes da exportação/envio final.`,
        });
      } else {
        setFeedback({
          kind: 'success',
          text: editingDocId
            ? effectiveStatus === 'Arquivado'
              ? `Documento ${cleanCode} actualizado no submenu «Arquivos» (${categoryLabel}).`
              : `Documento ${cleanCode} actualizado com sucesso em «Documentos Emitidos».`
            : effectiveStatus === 'Arquivado'
              ? `Documento ${cleanCode} guardado no submenu «Arquivos» na categoria «${categoryLabel}».`
              : `Documento ${cleanCode} guardado em «Documentos Emitidos» (${effectiveStatus}).`,
        });
      }
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'hrDocuments');
      setFeedback({ kind: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  // Batch Emit Handler
  const handleRunBatchIssuance = async () => {
    setFeedback(null);
    const targetEmps = employees.filter((e) => batchSelectedIds.includes(e.id)).slice(0, 50);
    if (targetEmps.length === 0) {
      setFeedback({
        kind: 'error',
        text: 'Seleccione pelo menos 1 trabalhador para emitir documentos em massa.',
      });
      return;
    }
    setBatchProcessing(true);
    setBatchDoneDocs([]);
    try {
      const batch = writeBatch(db);
      const createdPreview: HrDocumentRecord[] = [];
      const cleanIssueDate = /^\d{4}-\d{2}-\d{2}$/.test(batchIssueDate)
        ? batchIssueDate
        : todayLocalIso();
      const batchNeedsApproval = requiresApproval && batchStatus !== 'Rascunho';
      const nowIso = new Date().toISOString();

      targetEmps.forEach((emp, idx) => {
        const seqCode = buildNextCode(batchMeta.prefix, hrDocuments, idx + 1);
        const generated = clampStr(
          developHrDocumentOffline({
            docType: batchDocType,
            code: seqCode,
            issueDate: cleanIssueDate,
            company,
            employee: emp,
            recipientName: emp.fullName,
            extraFields: batchExtraFields,
            language,
          }),
          40000
        );
        const newRef = doc(collection(db, 'hrDocuments'));
        const payload = {
          ownerId: workspaceOwnerId,
          code: clampStr(seqCode, 40),
          docType: batchDocType,
          docCategory: batchMeta.category,
          title: clampStr(batchMeta.title, 180),
          employeeId: emp.id,
          employeeName: clampStr(emp.fullName, 160),
          employeeMec: clampStr(emp.mecNumber, 40),
          employeeRole: clampStr(emp.role, 120),
          employeeDepartment: clampStr(emp.department, 100),
          issueDate: cleanIssueDate,
          recipientName: clampStr(emp.fullName, 160),
          content: generated,
          status: batchStatus,
          approvalStatus: (batchNeedsApproval ? 'pendente_aprovacao' : 'aprovado') as
            | 'pendente_aprovacao'
            | 'aprovado',
          ...(batchNeedsApproval
            ? {
                submittedForApprovalByName: clampStr(currentUserName, 120) || 'Equipa RH',
                submittedForApprovalByEmail: clampStr(currentUserEmail, 120).toLowerCase(),
                submittedForApprovalAtIso: nowIso,
              }
            : {}),
          createdByName: clampStr(currentUserName, 120) || 'Equipa RH',
          createdByEmail: clampStr(currentUserEmail, 120).toLowerCase(),
        };
        batch.set(newRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdPreview.push({ id: newRef.id, ...payload });
      });

      await batch.commit();
      if (batchNeedsApproval) {
        await Promise.allSettled(
          createdPreview.map((created) =>
            submitSensitiveApprovalRequest({
              ownerId: workspaceOwnerId,
              entityType: 'hr_document',
              entityId: created.id,
              entityCode: created.code,
              entityTitle: created.title,
              targetName: created.employeeName || created.recipientName || 'Geral',
              targetMec: created.employeeMec || '',
              actionKind: `Emissão em Massa (${batchStatus})`,
              summary: `${created.code} · ${created.title}`,
              details: stripRichFormatting(created.content).slice(0, 1200),
              requestedByName: currentUserName || 'Administrador Nível 2',
              requestedByEmail: currentUserEmail,
              requestedByLevel: 'nivel_2',
            })
          )
        );
      }
      setBatchDoneDocs(createdPreview);
      setBatchSelectedIds([]);
      setFeedback({
        kind: 'success',
        text: batchNeedsApproval
          ? `${createdPreview.length} documento(s) de «${batchMeta.title}» criados e encaminhados para Aprovação do Administrador Superior Hierárquico.`
          : `${createdPreview.length} documento(s) de «${batchMeta.title}» emitidos e arquivados em massa com numeração sequencial.`,
      });
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'hrDocuments');
      setFeedback({ kind: 'error', text: msg });
    } finally {
      setBatchProcessing(false);
    }
  };

  const handleOpenEdit = (record: HrDocumentRecord) => {
    setEditingDocId(record.id);
    setDocType(record.docType);
    setCode(record.code);
    setTitle(record.title);
    setEmployeeId(record.employeeId);
    setRecipientName(record.recipientName);
    setIssueDate(record.issueDate || todayLocalIso());
    setStatus(record.status);
    setContent(record.content);
    setExtraFields({});
    setCustomInstructions('');
    setFeedback(null);
    setActiveTab(record.docCategory);
    setDataEntryModalOpen(true);
  };

  const handleDuplicateRecord = (record: HrDocumentRecord) => {
    const meta = getHrDocumentMeta(record.docType);
    const nextCode = buildNextCode(meta.prefix, hrDocuments);
    setEditingDocId(null);
    setDocType(record.docType);
    setCode(nextCode);
    setTitle(record.title);
    setEmployeeId(record.employeeId);
    setRecipientName(record.recipientName);
    setIssueDate(todayLocalIso());
    setStatus('Rascunho');
    setContent(record.content.replace(record.code, nextCode));
    setExtraFields({});
    setCustomInstructions('');
    setActiveTab(record.docCategory);
    setDataEntryModalOpen(true);
    setFeedback({
      kind: 'success',
      text: `Cópia criada a partir de ${record.code} com nova referência ${nextCode}.`,
    });
  };

  const handleUpdateRecordStatus = async (
    record: HrDocumentRecord,
    nextStatus: HrDocumentStatus
  ) => {
    try {
      const needsApprovalOnTransition =
        requiresApproval && nextStatus !== 'Rascunho' && record.approvalStatus !== 'aprovado';
      const nowIso = new Date().toISOString();
      await updateDoc(doc(db, 'hrDocuments', record.id), {
        status: nextStatus,
        ...(needsApprovalOnTransition
          ? {
              approvalStatus: 'pendente_aprovacao',
              submittedForApprovalByName: clampStr(currentUserName, 120) || 'Equipa RH',
              submittedForApprovalByEmail: clampStr(currentUserEmail, 120).toLowerCase(),
              submittedForApprovalAtIso: nowIso,
            }
          : {}),
        updatedAt: serverTimestamp(),
      });
      if (needsApprovalOnTransition) {
        await submitSensitiveApprovalRequest({
          ownerId: workspaceOwnerId,
          entityType: 'hr_document',
          entityId: record.id,
          entityCode: record.code,
          entityTitle: record.title,
          targetName: record.employeeName || record.recipientName || 'Geral',
          targetMec: record.employeeMec || '',
          actionKind: `Alteração de Estado (${nextStatus})`,
          summary: `${record.code} · ${record.title}`,
          details: stripRichFormatting(record.content).slice(0, 1500),
          requestedByName: currentUserName || 'Administrador Nível 2',
          requestedByEmail: currentUserEmail,
          requestedByLevel: 'nivel_2',
        });
        setFeedback({
          kind: 'success',
          text: `Documento ${record.code} alterado para ${nextStatus} e encaminhado para Aprovação Superior.`,
        });
      } else if (nextStatus === 'Arquivado' && record.status !== 'Arquivado') {
        setFeedback({
          kind: 'success',
          text: `Documento ${record.code} movido para o submenu «Arquivos» (${CATEGORY_META[record.docCategory]?.label || record.docCategory}).`,
        });
      } else if (record.status === 'Arquivado' && nextStatus !== 'Arquivado') {
        setFeedback({
          kind: 'success',
          text: `Documento ${record.code} restaurado para «Documentos Emitidos» (${nextStatus}).`,
        });
      }
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `hrDocuments/${record.id}`);
      setFeedback({ kind: 'error', text: msg });
    }
  };

  const handleDeleteRecord = async (recordId: string) => {
    setDeletingId(recordId);
    try {
      await deleteDoc(doc(db, 'hrDocuments', recordId));
      if (editingDocId === recordId) {
        handleResetForm();
      }
      setConfirmDeleteId(null);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `hrDocuments/${recordId}`);
      setFeedback({ kind: 'error', text: msg });
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportArchiveExcel = (records: HrDocumentRecord[], filePrefix = 'Documentos_RH') => {
    const rows = records.map((item) => ({
      Código: item.code,
      Título: item.title,
      Modelo: getHrDocumentMeta(item.docType).title,
      Categoria: CATEGORY_META[item.docCategory]?.label || item.docCategory,
      Trabalhador: item.employeeName || '—',
      MEC: item.employeeMec || '—',
      Departamento: item.employeeDepartment || '—',
      Destinatário: item.recipientName || '—',
      'Data de Emissão': formatIsoDatePt(item.issueDate),
      Estado: item.status,
      'Emitido Por': item.createdByName || item.createdByEmail || '—',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Documentos RH');
    XLSX.writeFile(wb, `Lexylabora_${filePrefix}_${todayLocalIso()}.xlsx`);
  };

  const buildDirectExportOptions = (params: {
    docTitle: string;
    docCode: string;
    docDate: string;
    docContent: string;
    empName?: string;
    empMec?: string;
    docTypeVal: HrDocumentType;
    useSelectedSigner?: boolean;
  }): ExportDocumentOptions => {
    const meta = getHrDocumentMeta(params.docTypeVal);
    const useSel = Boolean(params.useSelectedSigner);
    const effIncludeSig = useSel ? includeSignature : true;
    const effIncludeStamp = useSel ? includeStamp : true;
    return {
      documentTitle: params.docTitle || meta.title,
      referenceCode: params.docCode,
      issuedDate: params.docDate || todayLocalIso(),
      content: params.docContent,
      company,
      employeeName: params.empName,
      employeeMec: params.empMec,
      signerName: useSel ? resolvedSigner.name : company.legalRepresentative,
      signerRole: useSel ? resolvedSigner.role : company.legalRepresentativeRole,
      signerSignatureUrl: effIncludeSig
        ? useSel
          ? resolvedSigner.signatureUrl
          : company.signatureDataUrl
        : undefined,
      isInstructorSigned: useSel ? resolvedSigner.isInstructorSigned : false,
      includeWorkerReceipt: meta.includeWorkerReceipt,
      includeSignature: effIncludeSig,
      includeStamp: effIncludeStamp,
      blankSignatureSpace: !effIncludeSig,
      additionalSignatories: useSel ? extraSignatories : defaultAdditionalSignatories,
      labels: I18N[language].document,
    };
  };

  const handleDirectExportCurrent = async (kind: 'pdf' | 'doc') => {
    if (!content.trim() || currentAwaitingApproval) return;
    setDirectExporting(kind);
    try {
      const opts = buildDirectExportOptions({
        docTitle: title || selectedMeta.title,
        docCode: code || buildNextCode(selectedMeta.prefix, hrDocuments),
        docDate: issueDate,
        docContent: content,
        empName: selectedEmployee?.fullName || recipientName,
        empMec: selectedEmployee?.mecNumber,
        docTypeVal: docType,
        useSelectedSigner: true,
      });
      if (kind === 'pdf') {
        await exportDocumentToPdf(opts);
      } else {
        await exportDocumentToDocx(opts);
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao exportar documento.',
      });
    } finally {
      setDirectExporting(null);
    }
  };

  const handleDirectExportRecord = async (rec: HrDocumentRecord, kind: 'pdf' | 'doc') => {
    if (!rec.content.trim() || isRecordAwaitingApproval(rec)) return;
    const key = `${rec.id}:${kind}`;
    setRowExportingKey(key);
    try {
      const opts = buildDirectExportOptions({
        docTitle: rec.title,
        docCode: rec.code,
        docDate: rec.issueDate,
        docContent: rec.content,
        empName: rec.employeeName || rec.recipientName,
        empMec: rec.employeeMec,
        docTypeVal: rec.docType,
      });
      if (kind === 'pdf') {
        await exportDocumentToPdf(opts);
      } else {
        await exportDocumentToDocx(opts);
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao exportar documento.',
      });
    } finally {
      setRowExportingKey(null);
    }
  };

  const openPrintPreview = (params: {
    docTitle: string;
    docCode: string;
    docDate: string;
    docContent: string;
    empName?: string;
    empMec?: string;
    docTypeVal: HrDocumentType;
    useSelectedSigner?: boolean;
  }) => {
    if (!params.docContent.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Gere primeiro a minuta do documento para pré-visualizar ou exportar.',
      });
      return;
    }
    const meta = getHrDocumentMeta(params.docTypeVal);
    setPrintPayload({
      title: params.docTitle || meta.title,
      code: params.docCode,
      issuedDate: params.docDate,
      content: params.docContent,
      employeeName: params.empName,
      employeeMec: params.empMec,
      signerName: params.useSelectedSigner ? resolvedSigner.name : company.legalRepresentative,
      signerRole: params.useSelectedSigner ? resolvedSigner.role : company.legalRepresentativeRole,
      signerSignatureUrl: params.useSelectedSigner
        ? resolvedSigner.signatureUrl
        : company.signatureDataUrl,
      isInstructorSigned: params.useSelectedSigner ? resolvedSigner.isInstructorSigned : false,
      includeWorkerReceipt: meta.includeWorkerReceipt,
      includeSignature: params.useSelectedSigner ? includeSignature : true,
      includeStamp: params.useSelectedSigner ? includeStamp : true,
      additionalSignatories: params.useSelectedSigner
        ? extraSignatories
        : defaultAdditionalSignatories,
    });
  };

  const openDriveForCurrentDocument = () => {
    if (!content.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Gere ou redija o documento antes de guardar no Google Drive.',
      });
      return;
    }
    const cleanCode = code.trim() || buildNextCode(selectedMeta.prefix, hrDocuments);
    const job: DriveDocumentJob = {
      id: `hrdoc-current-${cleanCode}`,
      label: `${cleanCode} — ${title || selectedMeta.title}`,
      subFolderPath: ['Documentos de RH', CATEGORY_META[selectedMeta.category].label],
      exportOptions: {
        documentTitle: title || selectedMeta.title,
        referenceCode: cleanCode,
        issuedDate: issueDate || todayLocalIso(),
        content,
        company,
        employeeName: selectedEmployee?.fullName || recipientName,
        employeeMec: selectedEmployee?.mecNumber,
        signerName: resolvedSigner.name,
        signerRole: resolvedSigner.role,
        signerSignatureUrl: includeSignature ? resolvedSigner.signatureUrl : undefined,
        isInstructorSigned: resolvedSigner.isInstructorSigned,
        includeWorkerReceipt: selectedMeta.includeWorkerReceipt,
        includeSignature,
        includeStamp,
        blankSignatureSpace: !includeSignature,
        additionalSignatories: extraSignatories,
        labels: I18N.pt.document,
      },
    };
    setDriveModalMode('single');
    setDriveModalJobs([job]);
  };

  const openDriveForAllDocuments = (subset?: HrDocumentRecord[]) => {
    const jobs = subset
      ? buildHrDocumentDriveJobs({
          company,
          teamMembers,
          hrDocuments: subset,
        })
      : allHrDriveJobs;
    setDriveModalMode(jobs.length > 1 ? 'bulk' : 'single');
    setDriveModalJobs(jobs);
  };

  const openGmailForDocument = (params: {
    docTitle: string;
    docCode: string;
    docContent: string;
    docDate?: string;
    docTypeVal?: HrDocumentType;
    empId?: string;
    empName?: string;
    empMec?: string;
    useSelectedSigner?: boolean;
  }) => {
    if (!params.docContent.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Gere o documento antes de o enviar por e-mail.',
      });
      return;
    }
    const emp = params.empId ? employees.find((e) => e.id === params.empId) : null;
    const recipients: GmailSuggestedRecipient[] = [];
    if (emp?.email) {
      recipients.push({
        label: `${emp.fullName} (Trabalhador)`,
        email: emp.email,
        defaultChecked: true,
      });
    }
    if (company.email) {
      recipients.push({
        label: `${company.companyName || 'Empresa'} (Arquivo RH)`,
        email: company.email,
        defaultChecked: recipients.length === 0,
      });
    }
    const meta = getHrDocumentMeta(params.docTypeVal || docType);
    const useSel = Boolean(params.useSelectedSigner);
    const effIncludeSig = useSel ? includeSignature : true;
    const effIncludeStamp = useSel ? includeStamp : true;
    const exportOptions: ExportDocumentOptions = {
      documentTitle: params.docTitle || meta.title,
      referenceCode: params.docCode,
      issuedDate: params.docDate || todayLocalIso(),
      content: params.docContent,
      company,
      employeeName: params.empName || emp?.fullName,
      employeeMec: params.empMec || emp?.mecNumber,
      signerName: useSel ? resolvedSigner.name : company.legalRepresentative,
      signerRole: useSel ? resolvedSigner.role : company.legalRepresentativeRole,
      signerSignatureUrl: effIncludeSig
        ? useSel
          ? resolvedSigner.signatureUrl
          : company.signatureDataUrl
        : undefined,
      isInstructorSigned: useSel ? resolvedSigner.isInstructorSigned : false,
      includeWorkerReceipt: meta.includeWorkerReceipt,
      includeSignature: effIncludeSig,
      includeStamp: effIncludeStamp,
      blankSignatureSpace: !effIncludeSig,
      additionalSignatories: useSel ? extraSignatories : defaultAdditionalSignatories,
      labels: I18N.pt.document,
    };
    const recipientGreeting = params.empName || emp?.fullName || 'Colaborador(a)';
    const formalBody = [
      `Exmo.(a) Sr.(a) ${recipientGreeting},`,
      '',
      `Segue em anexo o documento oficial "${exportOptions.documentTitle}" (Ref. ${params.docCode}), emitido em ${formatIsoDatePt(exportOptions.issuedDate || todayLocalIso())}, em formato PDF oficial com o logótipo, dados institucionais, assinatura e carimbo de ${company.companyName || 'Entidade Empregadora'}.`,
      '',
      'Para qualquer esclarecimento adicional, queira contactar o Departamento de Recursos Humanos.',
      '',
      'Com os melhores cumprimentos,',
      company.companyName || 'Recursos Humanos',
    ].join('\n');

    setGmailPayload({
      subject: `${exportOptions.documentTitle} · Ref. ${params.docCode} — ${company.companyName || 'Lexylabora'}`,
      body: formalBody,
      recipients,
      pdfAttachmentGenerator: () => generatePdfBlob(exportOptions),
      pdfAttachmentLabel: `${params.docCode} — ${exportOptions.documentTitle}`,
    });
  };

  // Vertical Sidebar Tabs — Declarações & Certificados first by default, plus dedicated Arquivo submenu
  const verticalTabs: VerticalTabItem[] = useMemo(
    () => [
      {
        id: 'declaracoes',
        label: CATEGORY_META.declaracoes.label,
        icon: Award,
        count: templatesByCategory.declaracoes.length,
      },
      {
        id: 'comunicacao',
        label: CATEGORY_META.comunicacao.label,
        icon: Megaphone,
        count: templatesByCategory.comunicacao.length,
      },
      {
        id: 'carreira',
        label: CATEGORY_META.carreira.label,
        icon: CalendarRange,
        count: templatesByCategory.carreira.length,
      },
      {
        id: 'contratual',
        label: CATEGORY_META.contratual.label,
        icon: FileSignature,
        count: templatesByCategory.contratual.length,
      },
      {
        id: 'disciplinar_rh',
        label: CATEGORY_META.disciplinar_rh.label,
        icon: UserMinus,
        count: templatesByCategory.disciplinar_rh.length,
      },
      {
        id: 'emissao_massa',
        label: 'Emissão em Massa',
        icon: Layers,
      },
      {
        id: 'emitidos',
        label: 'Documentos Emitidos',
        icon: FileCheck2,
        count: stats.activeIssued,
      },
      {
        id: 'arquivo',
        label: 'Arquivos',
        icon: FolderArchive,
        count: stats.archived,
      },
      {
        id: 'resumo',
        label: 'Resumo & Indicadores',
        icon: BarChart3,
      },
    ],
    [templatesByCategory, stats.activeIssued, stats.archived]
  );

  const activeCategoryMeta = isCategoryTab(activeTab) ? CATEGORY_META[activeTab] : null;
  const activeCategoryTemplates = isCategoryTab(activeTab) ? templatesByCategory[activeTab] : [];

  return (
    <div className="space-y-6 pb-20">
      {/* Header — structured identically to SettingsView */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            Emissão de Documentos
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            32 modelos oficiais de Recursos Humanos com papel timbrado A4, entrada por voz
            inteligente, motor cognitivo interno (12 etapas), emissão em massa e arquivo digital.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {isCategoryTab(activeTab) && (
            <>
              <button
                type="button"
                onClick={() => setDataEntryModalOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-blue-900" />
                Dados do Documento
              </button>
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
                  <Check className="w-4 h-4" />
                  Guardado
                </span>
              )}
              <FloatingActionButton
                label="Novo Documento"
                shortLabel="Novo Doc."
                hidden={dataEntryModalOpen}
                onClick={() => {
                  handleResetForm();
                  setDataEntryModalOpen(true);
                }}
                environment="hr"
              />
            </>
          )}

          {activeTab === 'emitidos' && (
            <>
              <button
                type="button"
                onClick={() => handleExportArchiveExcel(filteredHistory, 'Documentos_Emitidos')}
                disabled={filteredHistory.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                Exportar Excel
              </button>
              <button
                type="button"
                onClick={() => openDriveForAllDocuments(filteredHistory)}
                disabled={filteredHistory.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Gravar Todos no Drive
              </button>
            </>
          )}

          {activeTab === 'arquivo' && (
            <>
              <button
                type="button"
                onClick={() => handleExportArchiveExcel(filteredArchived, 'Arquivo_Documentos_RH')}
                disabled={filteredArchived.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                Exportar Excel
              </button>
              <button
                type="button"
                onClick={() => openDriveForAllDocuments(filteredArchived)}
                disabled={filteredArchived.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Gravar Arquivo no Drive
              </button>
            </>
          )}
        </div>
      </div>

      {/* Vertical Tabs Layout — Quick Search Card pinned at the TOP of the sidebar */}
      <VerticalTabsLayout
        ariaLabel="Separadores de emissão de documentos"
        activeTabId={activeTab}
        onSelectTab={handleSelectVerticalTab}
        tabs={verticalTabs}
        sidebarHeader={
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
            <p className="text-[11px] font-semibold text-slate-700">
              Pesquisa Rápida de Modelo
            </p>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Ex.: férias, visto, contrato..."
                className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/15 focus:border-blue-400"
              />
              {quickSearch && (
                <button
                  type="button"
                  onClick={() => setQuickSearch('')}
                  aria-label="Limpar pesquisa"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            {quickSearch.trim().length > 0 && (
              <div className="space-y-1 max-h-56 overflow-y-auto pt-1 border-t border-slate-100">
                {quickSearchResults.length === 0 ? (
                  <p className="text-[11px] text-slate-500 py-1">Nenhum modelo encontrado.</p>
                ) : (
                  quickSearchResults.map((tpl) => (
                    <button
                      key={tpl.type}
                      type="button"
                      onClick={() => {
                        selectTemplateAndSync(tpl.type, true, true);
                        setQuickSearch('');
                      }}
                      className="w-full text-left px-2 py-1.5 rounded-md hover:bg-slate-100 transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="text-[11px] font-medium text-slate-800 truncate">
                        {tpl.title}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {tpl.prefix}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('arquivo')}
              className="w-full pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 hover:text-blue-900 transition-colors"
            >
              <span>Total arquivados</span>
              <span className="font-mono tabular-nums font-semibold text-slate-800">
                {stats.archived}
              </span>
            </button>
          </div>
        }
      >
        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 ${
              feedback.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span className="flex items-start sm:items-center gap-2 min-w-0">
              {feedback.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
              )}
              <span className="break-words">{feedback.text}</span>
            </span>
            <div className="flex flex-wrap items-center gap-3 shrink-0 self-end sm:self-center">
              {feedback.kind === 'success' &&
                feedback.text.includes('«Arquivos»') &&
                activeTab !== 'arquivo' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('arquivo');
                      setFeedback(null);
                    }}
                    className="text-xs font-semibold text-emerald-900 underline underline-offset-2 hover:text-emerald-950 whitespace-nowrap"
                  >
                    Abrir Arquivos
                  </button>
                )}
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-xs font-semibold opacity-70 hover:opacity-100 whitespace-nowrap"
              >
                Fechar
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            TABS 1–5: CATEGORY DOCUMENT ISSUER (Settings-style sections)
           ============================================================ */}
        {isCategoryTab(activeTab) && activeCategoryMeta && (
          <div className="space-y-6">
            {/* Section 1: Category Template Picker (Collapsible) */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
              <div
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  templatesCardCollapsed ? '' : 'pb-3 border-b border-slate-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setTemplatesCardCollapsed((prev) => !prev)}
                  aria-expanded={!templatesCardCollapsed}
                  className="flex items-start gap-3 text-left min-w-0 flex-1 group"
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                      templatesCardCollapsed
                        ? 'bg-blue-900 text-white border-blue-900'
                        : 'bg-blue-50 text-blue-900 border-blue-200'
                    }`}
                  >
                    <activeCategoryMeta.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    {templatesCardCollapsed ? (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-900 border border-blue-200 rounded">
                            Documento Seleccionado
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {activeCategoryMeta.label}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                            {selectedMeta.prefix} · {code}
                          </span>
                        </div>
                        <p className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-900 transition-colors mt-1 truncate">
                          {selectedMeta.title}
                        </p>
                        <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                          {selectedMeta.shortDesc}
                        </p>
                      </>
                    ) : (
                      <>
                        <h2 className="text-base font-semibold text-slate-900 group-hover:text-blue-900 transition-colors">
                          {activeCategoryMeta.label}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {activeCategoryMeta.subtitle} — clique sobre o tipo de documento pretendido
                          para abrir o formulário de entrada de dados.
                        </p>
                      </>
                    )}
                  </div>
                </button>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {editingDocId && (
                    <span className="inline-flex items-center px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800 whitespace-nowrap">
                      A editar registo · {code}
                    </span>
                  )}
                  {templatesCardCollapsed && (
                    <button
                      type="button"
                      onClick={() => setDataEntryModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>Preencher Dados</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTemplatesCardCollapsed((prev) => !prev)}
                    aria-expanded={!templatesCardCollapsed}
                    aria-label={
                      templatesCardCollapsed
                        ? 'Expandir modelos da categoria'
                        : 'Recolher modelos da categoria'
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>
                      {templatesCardCollapsed
                        ? `Trocar Modelo (${activeCategoryTemplates.length})`
                        : 'Recolher'}
                    </span>
                    {templatesCardCollapsed ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {!templatesCardCollapsed && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeCategoryTemplates.map((tpl) => {
                    const active = tpl.type === docType;
                    return (
                      <button
                        key={tpl.type}
                        type="button"
                        onClick={() => {
                          if (tpl.type === docType && !editingDocId) {
                            setDataEntryModalOpen(true);
                          } else {
                            selectTemplateAndSync(tpl.type, false, true);
                          }
                        }}
                        aria-pressed={active}
                        className={`group text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                          active
                            ? 'bg-blue-50/90 border-blue-300 text-blue-950 shadow-xs'
                            : 'bg-slate-50/40 border-slate-200 text-slate-800 hover:bg-white hover:border-blue-300 hover:shadow-xs'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold leading-snug">{tpl.title}</p>
                            <span
                              className={`text-[11px] font-mono tabular-nums shrink-0 ${
                                active ? 'text-blue-800 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {tpl.prefix}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 leading-relaxed line-clamp-2">
                            {tpl.shortDesc}
                          </p>
                        </div>
                        <div className="pt-1.5 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
                          <span
                            className={`font-medium ${
                              active
                                ? 'text-blue-900'
                                : 'text-slate-500 group-hover:text-blue-900 transition-colors'
                            }`}
                          >
                            {active ? 'Seleccionado · Editar dados' : 'Preencher dados e emitir'}
                          </span>
                          <Edit3
                            className={`w-3 h-3 shrink-0 ${
                              active
                                ? 'text-blue-900'
                                : 'text-slate-400 group-hover:text-blue-900 transition-colors'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: Data Entry Modal (opens when clicking on a document type) */}
            <Modal
              open={dataEntryModalOpen}
              onClose={() => setDataEntryModalOpen(false)}
              size="2xl"
              title={`Dados do Documento — ${selectedMeta.title}`}
              subtitle={`Ref. ${code}${editingDocId ? ' · A editar registo existente' : ''} · Preencha os metadados, escolha o trabalhador e configure quem assina o documento em papel timbrado.`}
              footer={
                <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar Campos
                  </button>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDataEntryModalOpen(false)}
                      className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      disabled={generating}
                      onClick={async () => {
                        await handleRunInternalCognitivePipeline();
                        setDataEntryModalOpen(false);
                        window.setTimeout(() => {
                          previewSectionRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                          });
                        }, 60);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                    >
                      {generating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BrainCircuit className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      Gerar com IA Interna (12 Etapas)
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyModalDataAndPreview}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {editingDocId
                        ? 'Guardar Alterações e Ver Documento'
                        : 'Aplicar Dados e Pré-visualizar'}
                    </button>
                  </div>
                </div>
              }
            >
              <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Referência / N.º Documento
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    maxLength={40}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Data de Emissão
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as HrDocumentStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    {HR_DOC_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Trabalhador{' '}
                    {selectedMeta.requiresEmployee ? (
                      <span className="text-rose-600">*</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(opcional)</span>
                    )}
                  </label>
                  <EmployeeSearchPicker
                    employees={employees}
                    value={employeeId}
                    includeCessated={docType === 'certificado_trabalho'}
                    onChange={(id) => {
                      setEmployeeId(id);
                      const emp = employees.find((item) => item.id === id);
                      if (emp) {
                        setRecipientName(emp.fullName);
                      }
                    }}
                    showSalary={
                      docType === 'declaracao_rendimento' || docType === 'declaracao_bancaria'
                    }
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Destinatário / Público-Alvo
                  </label>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder={
                      selectedMeta.requiresEmployee
                        ? selectedEmployee?.fullName || 'Nome do destinatário'
                        : 'Ex.: Todos os Colaboradores'
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                    maxLength={160}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Título Oficial do Documento
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                    maxLength={180}
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Signatário Principal
                  </label>
                  <select
                    value={signerKey}
                    onChange={(e) => setSignerKey(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="company">
                      {company.legalRepresentative || 'Representante Legal'} (Empresa)
                    </option>
                    {activeSignatories.length > 0 && (
                      <optgroup label="Signatários Guardados da Empresa">
                        {activeSignatories.map((s) => (
                          <option key={s.id} value={`sig:${s.id}`}>
                            {s.name} — {s.role}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {activeSigners.length > 0 && (
                      <optgroup label="Equipa & Instrutores">
                        {activeSigners.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} — {m.title || (m.role === 'admin' ? 'Admin' : 'Instrutor')}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {/* Assinatura Digital (Sim / Não) & Carimbo Oficial (Sim / Não) */}
                <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-800 text-xs">Assinatura Digital</p>
                      <p className="text-[11px] text-slate-500">
                        Incluir rubrica digital no documento final
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => setIncludeSignature(true)}
                        aria-pressed={includeSignature}
                        className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                          includeSignature
                            ? 'bg-blue-900 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setIncludeSignature(false)}
                        aria-pressed={!includeSignature}
                        className={`px-3 py-1.5 text-xs font-semibold border-l border-slate-300 transition-colors ${
                          !includeSignature
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Não
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:border-l sm:border-slate-200 sm:pl-3">
                    <div>
                      <p className="font-semibold text-slate-800 text-xs">Carimbo Oficial</p>
                      <p className="text-[11px] text-slate-500">
                        Incluir carimbo institucional da empresa
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => setIncludeStamp(true)}
                        aria-pressed={includeStamp}
                        className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                          includeStamp
                            ? 'bg-blue-900 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setIncludeStamp(false)}
                        aria-pressed={!includeStamp}
                        className={`px-3 py-1.5 text-xs font-semibold border-l border-slate-300 transition-colors ${
                          !includeStamp
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Não
                      </button>
                    </div>
                  </div>
                </div>

                {/* Co-Signatories / Additional Signatories Picker */}
                <div className="md:col-span-3 pt-1">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Signatários Adicionais / Co-Signatários{' '}
                    <span className="text-slate-400 font-normal">
                      (opcional — pode também criar ou ajustar na pré-visualização A4)
                    </span>
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={extraSignatoryPick}
                      onChange={(e) => setExtraSignatoryPick(e.target.value)}
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      <option value="">Seleccionar co-signatário para adicionar...</option>
                      {activeSignatories.length > 0 && (
                        <optgroup label="Signatários Guardados da Empresa">
                          {activeSignatories.map((s) => (
                            <option key={s.id} value={`sig:${s.id}`}>
                              {s.name} — {s.role}
                              {s.department ? ` (${s.department})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {activeSigners.length > 0 && (
                        <optgroup label="Equipa & Instrutores">
                          {activeSigners.map((m) => (
                            <option key={m.id} value={`member:${m.id}`}>
                              {m.name} — {m.title || (m.role === 'admin' ? 'Admin' : 'Instrutor')}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {company.legalRepresentative && (
                        <option value="company">
                          {company.legalRepresentative} —{' '}
                          {company.legalRepresentativeRole || 'Representante Legal'} (Empresa)
                        </option>
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={!extraSignatoryPick}
                      onClick={handleAddExtraSignatory}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar Signatário
                    </button>
                  </div>
                  {extraSignatories.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {extraSignatories.map((sig, idx) => (
                        <span
                          key={sig.id || `${sig.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-slate-100 border border-slate-200 rounded-lg text-slate-800"
                        >
                          <UserCheck className="w-3 h-3 text-blue-900 shrink-0" />
                          <span className="font-semibold">{sig.name}</span>
                          <span className="text-slate-500">({sig.role})</span>
                          <button
                            type="button"
                            onClick={() => {
                              setExtraSignatoriesTouched(true);
                              setExtraSignatories((prev) => prev.filter((_, i) => i !== idx));
                            }}
                            aria-label={`Remover ${sig.name}`}
                            className="ml-0.5 text-slate-400 hover:text-red-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Dynamic Extra Fields for Selected Template */}
              {selectedMeta.extraFields.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-800">
                    Campos Específicos · {selectedMeta.title}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                    {selectedMeta.extraFields.map((field) => (
                      <div
                        key={field.key}
                        className={field.inputType === 'textarea' ? 'md:col-span-2' : ''}
                      >
                        <label className="block font-medium text-slate-700 mb-1">
                          {field.label}
                        </label>
                        {field.inputType === 'textarea' ? (
                          <textarea
                            rows={2}
                            value={extraFields[field.key] || ''}
                            onChange={(e) =>
                              setExtraFields((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                          />
                        ) : field.inputType === 'number' ||
                          field.key === 'grossTotal' ||
                          field.key === 'newSalary' ||
                          field.key === 'compensationAmount' ? (
                          <NumericInput
                            min={0}
                            allowDecimals={field.inputType !== 'number'}
                            value={extraFields[field.key] || ''}
                            onStringChange={(formatted) =>
                              setExtraFields((prev) => ({
                                ...prev,
                                [field.key]: formatted,
                              }))
                            }
                            placeholder={field.placeholder}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-mono tabular-nums"
                          />
                        ) : (
                          <input
                            type={field.inputType || 'text'}
                            value={extraFields[field.key] || ''}
                            onChange={(e) =>
                              setExtraFields((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Additional Context, Smart Voice-to-Document & Local Evidence Attachment */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-800 block">
                      Entrada por Voz Inteligente & Instruções Contextuais
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Dite o pedido (ex.: «Emitir guia de férias para João Silva de 10 a 30 de Janeiro»),
                      a IA interna identifica modelo, trabalhador, datas e gera o documento.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleLocalLiveVoice}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                        listeningLiveVoice
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-blue-900 text-white hover:bg-blue-800'
                      }`}
                    >
                      {listeningLiveVoice ? (
                        <>
                          <Square className="w-3 h-3" />
                          Parar Ditado Local
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          Ditar por Voz (Local)
                        </>
                      )}
                    </button>

                    {recordingAudio ? (
                      <button
                        type="button"
                        onClick={handleStopAudioRecording}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg whitespace-nowrap"
                      >
                        <Square className="w-3 h-3" />
                        Parar ({recordSeconds}s)
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={transcribingAudio}
                        onClick={handleStartAudioRecording}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
                      >
                        <Mic className="w-3.5 h-3.5 text-amber-700" />
                        Gravar Áudio
                      </button>
                    )}

                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap">
                      {transcribingAudio ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-slate-600" />
                      )}
                      {transcribingAudio ? 'A transcrever...' : 'Carregar Áudio'}
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        disabled={transcribingAudio}
                        onChange={handleUploadAudioFile}
                      />
                    </label>

                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap">
                      {parsingEvidence ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
                      ) : (
                        <Paperclip className="w-3.5 h-3.5 text-slate-600" />
                      )}
                      Anexar Evidência (PDF/DOCX/XLSX)
                      <input
                        type="file"
                        accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
                        className="hidden"
                        disabled={parsingEvidence}
                        onChange={handleAttachEvidenceFile}
                      />
                    </label>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  placeholder="Dite por voz ou descreva o documento pretendido (ex.: «Declaração bancária para o Banco BAI para Maria Santos com salário bruto de 450.000 Kz para crédito pessoal»)..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={generating || !customInstructions.trim()}
                      onClick={() => handleInterpretVoiceAndGenerate()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 hover:bg-amber-200/80 rounded-lg disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                      Interpretar Voz / Instruções e Gerar Documento
                    </button>
                  </div>
                  {attachedEvidence.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {attachedEvidence.map((ev) => (
                        <span
                          key={ev.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700"
                        >
                          <FileText className="w-3 h-3 text-blue-900" />
                          <span className="max-w-[140px] truncate">{ev.fileName}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachedEvidence((prev) => prev.filter((item) => item.id !== ev.id))
                            }
                            className="text-slate-400 hover:text-rose-600"
                            aria-label="Remover anexo"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {voiceInterpretation && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-blue-950">
                        Interpretação Automática: {voiceInterpretation.detectedDocTitle}
                      </span>
                      <span className="text-[11px] font-medium text-blue-800">
                        Confiança: {voiceInterpretation.confidence.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-700">
                      {voiceInterpretation.reasoningNotes.join(' ')}
                    </p>
                    {voiceInterpretation.missingFields.length > 0 && (
                      <p className="text-[11px] text-amber-800 font-medium">
                        Campos a confirmar manualmente: {voiceInterpretation.missingFields.join(', ')}.
                      </p>
                    )}
                  </div>
                )}
              </div>
              </div>
            </Modal>

            {/* Section 3: Formatted Letterhead Preview ↔ Rich Editor (Matching WarningsView) */}
            <section
              ref={previewSectionRef}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      Pré-visualização & Redacção Oficial A4
                    </h2>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      · {selectedMeta.title} ({code})
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedEmployee
                      ? `Trabalhador: ${selectedEmployee.fullName} (${selectedEmployee.mecNumber}) · Data: ${formatIsoDatePt(issueDate)}`
                      : recipientName
                        ? `Destinatário: ${recipientName} · Data: ${formatIsoDatePt(issueDate)}`
                        : 'Clique num modelo acima ou em «Editar Dados» para preencher os campos do documento.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDataEntryModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar Dados
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => handleRunInternalCognitivePipeline()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {generating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <BrainCircuit className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    IA Interna (12 Etapas)
                  </button>
                  <GenerateEngineMenuButton
                    generating={generating}
                    progressPercent={genProgress}
                    buttonLabel="Gerar Documento"
                    generatingLabel="A gerar"
                    onSelectEngine={handleGenerateWithEngine}
                    onOpenSettings={onOpenAiSettings}
                    size="md"
                  />
                  {generating && (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancelar
                    </button>
                  )}
                </div>
              </div>

              {generating && genStage && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>{genStage}</span>
                    <span className="font-mono tabular-nums font-semibold">{genProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-900 transition-all duration-200"
                      style={{ width: `${Math.max(8, Math.min(100, genProgress))}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Preview / Edit Toggle + Utility Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('formatted')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        previewMode === 'formatted'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-900" />
                      Pré-visualização Formatada
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('edit')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        previewMode === 'edit'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5 text-slate-700" />
                      Editar Texto
                    </button>
                  </div>

                  <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                    <select
                      aria-label="Idioma de tradução"
                      value={translateTarget}
                      onChange={(e) => setTranslateTarget(e.target.value as AppLanguage)}
                      className="px-2.5 py-1.5 text-xs bg-white text-slate-700 focus:outline-none"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.short} · {l.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={translating || !content.trim()}
                      onClick={handleTranslateContent}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 hover:bg-slate-100 border-l border-slate-300 disabled:opacity-50 whitespace-nowrap"
                    >
                      {translating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Languages className="w-3.5 h-3.5 text-blue-900" />
                      )}
                      Traduzir
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!content.trim()}
                    onClick={handleCopyContent}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {copiedContent ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedContent ? 'Copiado' : 'Copiar'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveDocument(true)}
                    disabled={saving || !content.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    {editingDocId ? 'Actualizar no Arquivo' : 'Guardar no Arquivo'}
                  </button>
                  {savedNotice && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg whitespace-nowrap">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Guardado
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!content.trim() || currentAwaitingApproval || directExporting !== null}
                    onClick={() => void handleDirectExportCurrent('pdf')}
                    title={
                      currentAwaitingApproval
                        ? 'Exportação bloqueada até aprovação do Administrador Superior Hierárquico'
                        : 'Exportar documento oficial em PDF'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {directExporting === 'pdf' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Exportar PDF
                  </button>
                  <button
                    type="button"
                    disabled={!content.trim() || currentAwaitingApproval || directExporting !== null}
                    onClick={() => void handleDirectExportCurrent('doc')}
                    title={
                      currentAwaitingApproval
                        ? 'Exportação bloqueada até aprovação do Administrador Superior Hierárquico'
                        : 'Exportar documento editável em DOC (Word .docx)'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-600 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {directExporting === 'doc' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                    Exportar DOC
                  </button>
                  <button
                    type="button"
                    disabled={!content.trim() || currentAwaitingApproval}
                    title={
                      currentAwaitingApproval
                        ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                        : 'Pré-visualizar A4 / Imprimir / PDF / DOCX'
                    }
                    onClick={() =>
                      openPrintPreview({
                        docTitle: title || selectedMeta.title,
                        docCode: code,
                        docDate: issueDate,
                        docContent: content,
                        empName: selectedEmployee?.fullName || recipientName,
                        empMec: selectedEmployee?.mecNumber,
                        docTypeVal: docType,
                        useSelectedSigner: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Imprimir A4
                  </button>
                  <button
                    type="button"
                    disabled={!content.trim() || currentAwaitingApproval}
                    title={
                      currentAwaitingApproval
                        ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                        : 'Guardar no Google Drive'
                    }
                    onClick={openDriveForCurrentDocument}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    <CloudUpload className="w-3.5 h-3.5 text-blue-900" />
                    Google Drive
                  </button>
                  <button
                    type="button"
                    disabled={!content.trim() || currentAwaitingApproval}
                    title={
                      currentAwaitingApproval
                        ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                        : 'Enviar documento por Gmail'
                    }
                    onClick={() =>
                      openGmailForDocument({
                        docTitle: title || selectedMeta.title,
                        docCode: code,
                        docContent: content,
                        docDate: issueDate || todayLocalIso(),
                        docTypeVal: docType,
                        empId: employeeId,
                        empName: selectedEmployee?.fullName || recipientName,
                        empMec: selectedEmployee?.mecNumber,
                        useSelectedSigner: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Enviar Gmail
                  </button>
                </div>
              </div>

              {currentAwaitingApproval && currentEditingDoc && (
                <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 flex items-start gap-2.5 text-xs">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {currentEditingDoc.approvalStatus === 'rejeitado'
                        ? 'Documento rejeitado pelo Administrador Superior Hierárquico'
                        : 'Documento a aguardar Aprovação do Administrador Superior Hierárquico'}
                    </p>
                    <p className="text-amber-900 mt-0.5">
                      {currentEditingDoc.approvalStatus === 'rejeitado' && currentEditingDoc.approvalNote
                        ? `Motivo: ${currentEditingDoc.approvalNote}`
                        : 'Enquanto aguardar validação no separador «Aprovações Superiores», os botões Exportar PDF, Exportar DOC, Imprimir A4, Google Drive e Enviar Gmail permanecem bloqueados.'}
                    </p>
                  </div>
                </div>
              )}

              {previewMode === 'formatted' ? (
                <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-4 sm:p-6">
                  {(() => {
                    const isServiceDeclarationPreview =
                      docType === 'declaracao_trabalho' ||
                      isServiceDeclarationLayout({
                        referenceCode: code,
                        documentTitle: title,
                      });
                    const isCertificatePreview =
                      !isServiceDeclarationPreview && docType === 'certificado_trabalho';
                    return (
                      <div className="theme-light-paper relative overflow-hidden bg-white border border-slate-200 rounded-lg p-6 sm:p-10 max-w-3xl mx-auto shadow-xs">
                        {isServiceDeclarationPreview && company.logoDataUrl && (
                          <div
                            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
                            aria-hidden="true"
                          >
                            <img
                              src={company.logoDataUrl}
                              alt=""
                              className="w-[300px] sm:w-[400px] max-w-[75%] max-h-[280px] object-contain opacity-[0.14]"
                            />
                          </div>
                        )}

                        <div
                          className={`relative z-10 space-y-5 ${
                            isServiceDeclarationPreview ? 'flex flex-col min-h-[760px]' : ''
                          }`}
                        >
                          {/* Institutional Letterhead Header */}
                          {isServiceDeclarationPreview ? (
                            <div className="pb-2">
                              <div className="flex flex-col items-start gap-2">
                                {company.logoDataUrl ? (
                                  <img
                                    src={company.logoDataUrl}
                                    alt={company.companyName}
                                    className="h-14 w-auto max-w-[160px] object-contain"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                                    {(company.companyName || 'LL').slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <p className="text-xs font-normal text-slate-800">
                                  NIF:<span className="font-mono tabular-nums">{company.nif || '—'}</span>
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`flex items-start justify-between gap-4 ${
                                isCertificatePreview ? 'pb-2' : 'pb-4 border-b border-slate-200'
                              }`}
                            >
                              <div
                                className={
                                  isCertificatePreview
                                    ? 'flex flex-col items-start gap-2 min-w-0'
                                    : 'flex items-center gap-3 min-w-0'
                                }
                              >
                                {company.logoDataUrl ? (
                                  <img
                                    src={company.logoDataUrl}
                                    alt={company.companyName}
                                    className="h-12 w-auto max-w-[140px] object-contain"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                                    {(company.companyName || 'LL').slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 truncate">
                                    {company.companyName || 'Entidade Empregadora'}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    NIF: {company.nif || '—'} · {company.city || 'Luanda'}
                                  </p>
                                  {company.address && (
                                    <p className="text-[11px] text-slate-500 truncate">{company.address}</p>
                                  )}
                                  {isCertificatePreview && (company.phone || company.email) && (
                                    <p className="text-[11px] text-slate-500 truncate">
                                      {[company.phone, company.email].filter(Boolean).join(' · ')}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {isCertificatePreview ? (
                                  <>
                                    <p className="text-[11px] text-slate-500">Referência</p>
                                    <p className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                                      {code}
                                    </p>
                                    <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                      Data: {formatIsoDatePt(issueDate)}
                                    </p>
                                  </>
                                ) : (
                                  <>
                                    <p className="text-xs font-mono font-semibold text-slate-800 tabular-nums">
                                      Ref. {code}
                                    </p>
                                    <p className="text-[11px] text-slate-500 tabular-nums">
                                      {formatIsoDatePt(issueDate)}
                                    </p>
                                  </>
                                )}
                              </div>
                            </div>
                          )}

                          {content.trim() ? (
                            <div
                              className={`text-sm text-slate-800 leading-relaxed ${
                                isServiceDeclarationPreview
                                  ? '[&_h2]:text-base [&_h2]:mb-3'
                                  : isCertificatePreview
                                    ? '[&_h2]:text-base [&_h2]:mb-2'
                                    : ''
                              }`}
                            >
                              <RichLegalText
                                text={stripTrailingDuplicateSignatureBlock(content, {
                                  signerName: resolvedSigner.name,
                                  signerRole: resolvedSigner.role,
                                  companyName: company.companyName,
                                  companyLegalRep: company.legalRepresentative,
                                  companyLegalRepRole: company.legalRepresentativeRole,
                                  employeeName: selectedEmployee?.fullName || recipientName,
                                })}
                              />
                            </div>
                          ) : (
                            <div className="py-10 text-center space-y-2">
                              <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                              <p className="text-sm font-medium text-slate-600">
                                Ainda sem texto gerado para «{selectedMeta.title}»
                              </p>
                              <p className="text-xs text-slate-500">
                                Clique em «IA Interna (12 Etapas)», «Gerar Documento» ou dite por voz
                                acima para redigir automaticamente.
                              </p>
                            </div>
                          )}

                          {/* Official Signature & Stamp Footer Preview */}
                          {content.trim() && isServiceDeclarationPreview && (
                            <>
                              <div className="pt-6 flex flex-col items-center text-center">
                                <p className="text-xs font-bold text-slate-950 uppercase tracking-wide mb-2">
                                  A DIRECÇÃO
                                </p>
                                <div className="min-h-[60px] flex items-center justify-center gap-4 w-full max-w-xs">
                                  {includeSignature && resolvedSigner.signatureUrl && (
                                    <img
                                      src={resolvedSigner.signatureUrl}
                                      alt="Assinatura"
                                      className="h-12 object-contain"
                                    />
                                  )}
                                  {includeStamp && company.stampDataUrl && (
                                    <img
                                      src={company.stampDataUrl}
                                      alt="Carimbo Oficial"
                                      className="h-20 w-20 object-contain opacity-90"
                                    />
                                  )}
                                </div>
                                <div className="w-56 border-t border-slate-800 mt-1" />
                              </div>

                              {extraSignatories.length > 0 && (
                                <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs items-end">
                                  {extraSignatories.map((sig, idx) => {
                                    const distinctExtra = resolveDistinctSignerLines(sig.name, sig.role);
                                    return (
                                    <div key={sig.id || `${sig.name}-${idx}`} className="space-y-2">
                                      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                                        {sig.headerLabel || 'Signatário'}
                                      </p>
                                      {includeSignature && sig.signatureDataUrl ? (
                                        <img
                                          src={sig.signatureDataUrl}
                                          alt={sig.name}
                                          className="h-12 object-contain"
                                        />
                                      ) : (
                                        <div className="h-12" />
                                      )}
                                      <div className="border-t border-slate-300 pt-1.5">
                                        <p className="font-semibold text-slate-900">{distinctExtra.primaryLine}</p>
                                        {distinctExtra.secondaryLine && (
                                          <p className="text-[11px] text-slate-500">{distinctExtra.secondaryLine}</p>
                                        )}
                                      </div>
                                    </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="mt-auto pt-10 text-center text-[11px] text-slate-700">
                                {buildServiceDeclarationFooterLine(company)}
                              </div>
                            </>
                          )}

                          {content.trim() && isCertificatePreview && (
                            <>
                              <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs items-center">
                                <div className="space-y-2 max-w-[250px]">
                                  <p className="text-xs font-semibold text-slate-700">
                                    Pela Entidade Empregadora
                                  </p>
                                  <div className="min-h-[56px] flex flex-col justify-end">
                                    {includeSignature && resolvedSigner.signatureUrl ? (
                                      <img
                                        src={resolvedSigner.signatureUrl}
                                        alt="Assinatura"
                                        className="h-12 object-contain object-left mb-1"
                                      />
                                    ) : (
                                      <div className="h-12" />
                                    )}
                                  </div>
                                  <div className="border-t border-slate-300 pt-1.5">
                                    {(() => {
                                      const d = resolveDistinctSignerLines(resolvedSigner.name, resolvedSigner.role);
                                      return (
                                        <>
                                          <p className="font-semibold text-slate-900">{d.primaryLine}</p>
                                          {d.secondaryLine && (
                                            <p className="text-[11px] text-slate-500">{d.secondaryLine}</p>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>
                                </div>

                                {includeStamp && (
                                  <div className="flex items-center justify-center">
                                    {company.stampDataUrl ? (
                                      <img
                                        src={company.stampDataUrl}
                                        alt="Carimbo Oficial"
                                        className="h-28 w-28 object-contain opacity-95"
                                      />
                                    ) : (
                                      <div className="w-40 border-2 border-blue-900/75 rounded-md px-2.5 py-2 text-center text-blue-900/85 -rotate-2 select-none">
                                        <p className="text-[9px] font-bold tracking-wider uppercase truncate">
                                          {company.companyName || 'ENTIDADE EMPREGADORA'}
                                        </p>
                                        <div className="my-0.5 border-t border-blue-900/40" />
                                        <p className="text-[8px] font-mono tabular-nums">
                                          NIF: {company.nif || '—'}
                                        </p>
                                        <p className="text-[8px] font-semibold truncate">
                                          {company.stampText || 'RECURSOS HUMANOS'}
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              {extraSignatories.length > 0 && (
                                <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs items-end">
                                  {extraSignatories.map((sig, idx) => {
                                    const distinctExtra = resolveDistinctSignerLines(sig.name, sig.role);
                                    return (
                                    <div key={sig.id || `${sig.name}-${idx}`} className="space-y-2">
                                      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                                        {sig.headerLabel || 'Signatário'}
                                      </p>
                                      {includeSignature && sig.signatureDataUrl ? (
                                        <img
                                          src={sig.signatureDataUrl}
                                          alt={sig.name}
                                          className="h-12 object-contain"
                                        />
                                      ) : (
                                        <div className="h-12" />
                                      )}
                                      <div className="border-t border-slate-300 pt-1.5">
                                        <p className="font-semibold text-slate-900">{distinctExtra.primaryLine}</p>
                                        {distinctExtra.secondaryLine && (
                                          <p className="text-[11px] text-slate-500">{distinctExtra.secondaryLine}</p>
                                        )}
                                      </div>
                                    </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="pt-4 border-t border-slate-200 text-[10px] text-slate-500">
                                {buildCompanyDocumentFooterLine(company)}
                                {code ? `   |   ${code}` : ''}
                              </div>
                            </>
                          )}

                          {content.trim() && !isServiceDeclarationPreview && !isCertificatePreview && (
                            <div className="pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs items-end">
                              <div className="space-y-2">
                                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                                  Pela Entidade Empregadora
                                </p>
                                <div className="flex items-end gap-4 min-h-[56px]">
                                  <div className="flex-1 min-w-0">
                                    {includeSignature && resolvedSigner.signatureUrl ? (
                                      <img
                                        src={resolvedSigner.signatureUrl}
                                        alt="Assinatura"
                                        className="h-12 object-contain mb-1"
                                      />
                                    ) : (
                                      <div className="h-12" />
                                    )}
                                    <div className="border-t border-slate-300 pt-1.5">
                                      {(() => {
                                        const d = resolveDistinctSignerLines(resolvedSigner.name, resolvedSigner.role);
                                        return (
                                          <>
                                            <p className="font-semibold text-slate-900">{d.primaryLine}</p>
                                            {d.secondaryLine && (
                                              <p className="text-[11px] text-slate-500">{d.secondaryLine}</p>
                                            )}
                                          </>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                  {includeStamp && (
                                    <div className="shrink-0">
                                      {company.stampDataUrl ? (
                                        <img
                                          src={company.stampDataUrl}
                                          alt="Carimbo Oficial"
                                          className="h-16 w-16 object-contain opacity-90"
                                        />
                                      ) : (
                                        <div className="w-32 border-2 border-blue-900/75 rounded-md px-2 py-1.5 text-center text-blue-900/85 -rotate-2 select-none">
                                          <p className="text-[8px] font-bold tracking-wider uppercase truncate">
                                            {company.companyName || 'ENTIDADE EMPREGADORA'}
                                          </p>
                                          <div className="my-0.5 border-t border-blue-900/40" />
                                          <p className="text-[7.5px] font-mono tabular-nums">
                                            NIF: {company.nif || '—'}
                                          </p>
                                          <p className="text-[7.5px] font-semibold truncate">
                                            {company.stampText || 'RECURSOS HUMANOS'}
                                          </p>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {selectedMeta.includeWorkerReceipt && (
                                <div className="space-y-2">
                                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                                    Tomei Conhecimento / Recepção
                                  </p>
                                  <div className="h-12" />
                                  <div className="border-t border-slate-300 pt-1.5">
                                    <p className="font-semibold text-slate-900">
                                      {selectedEmployee?.fullName || recipientName || 'Trabalhador(a)'}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      Data: ____/____/________
                                    </p>
                                  </div>
                                </div>
                              )}
                              {extraSignatories.map((sig, idx) => {
                                const distinctExtra = resolveDistinctSignerLines(sig.name, sig.role);
                                return (
                                <div key={sig.id || `${sig.name}-${idx}`} className="space-y-2">
                                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                                    {sig.headerLabel || 'Signatário'}
                                  </p>
                                  {includeSignature && sig.signatureDataUrl ? (
                                    <img
                                      src={sig.signatureDataUrl}
                                      alt={sig.name}
                                      className="h-12 object-contain"
                                    />
                                  ) : (
                                    <div className="h-12" />
                                  )}
                                  <div className="border-t border-slate-300 pt-1.5">
                                    <p className="font-semibold text-slate-900">{distinctExtra.primaryLine}</p>
                                    {distinctExtra.secondaryLine && (
                                      <p className="text-[11px] text-slate-500">{distinctExtra.secondaryLine}</p>
                                    )}
                                  </div>
                                </div>
                                );
                              })}
                            </div>
                          )}
                          {content.trim() && !isServiceDeclarationPreview && !isCertificatePreview && (
                            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                              <span className="min-w-0">{buildCompanyDocumentFooterLine(company)}</span>
                              {code && <span className="font-mono tabular-nums shrink-0">{code}</span>}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <RichTextTextarea
                  value={content}
                  onChange={setContent}
                  language={language}
                  variant="full"
                  rows={16}
                  placeholder="Clique em «IA Interna (12 Etapas)» ou «Gerar Documento» para preencher automaticamente com os dados da empresa e do trabalhador, ou redija livremente..."
                />
              )}

              {/* Internal Cognitive AI Traceability Drawer */}
              {lastTraceableResult && (
                <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-blue-900 shrink-0" />
                      <span className="text-xs font-semibold text-slate-900">
                        Rastreabilidade da IA Interna · {lastTraceableResult.modelLabel}
                      </span>
                      {lastTraceableResult.isPreliminaryDraft && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          Versão Preliminar
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTraceDetails((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-900 hover:underline"
                    >
                      {showTraceDetails ? (
                        <>
                          Ocultar Detalhes <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Ver Fontes, Lacunas e 12 Etapas ({lastTraceableResult.sourcesConsulted.length} fontes · {lastTraceableResult.identifiedGaps.length} lacunas){' '}
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>

                  {lastTraceableResult.identifiedGaps.length > 0 && (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-1">
                      <p className="font-semibold">Pontos que requerem confirmação humana:</p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                        {lastTraceableResult.identifiedGaps.map((gap, i) => (
                          <li key={i}>{gap}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {showTraceDetails && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 text-xs">
                      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                        <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-blue-900" />
                          Fontes Consultadas ({lastTraceableResult.sourcesConsulted.length})
                        </p>
                        {lastTraceableResult.sourcesConsulted.length === 0 ? (
                          <p className="text-[11px] text-slate-500">
                            Apenas dados do formulário actual e ficha da empresa.
                          </p>
                        ) : (
                          <ul className="space-y-1 text-[11px] text-slate-700">
                            {lastTraceableResult.sourcesConsulted.slice(0, 6).map((hit) => (
                              <li key={hit.id} className="border-b border-slate-100 pb-1 last:border-0">
                                <span className="font-semibold">{hit.sourceLabel}</span>{' '}
                                <span className="text-slate-400">({hit.referenceCode})</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                        <p className="font-semibold text-slate-800">
                          Pipeline de 12 Etapas Executado
                        </p>
                        <ol className="space-y-1 text-[11px] text-slate-700 max-h-40 overflow-y-auto pr-1">
                          {lastTraceableResult.pipelineStages.map((st) => (
                            <li key={st.stageNumber} className="flex items-start gap-1.5">
                              <span
                                className={`font-mono font-semibold shrink-0 ${
                                  st.status === 'concluida'
                                    ? 'text-emerald-700'
                                    : st.status === 'bloqueada'
                                      ? 'text-rose-700'
                                      : 'text-amber-700'
                                }`}
                              >
                                {String(st.stageNumber).padStart(2, '0')}.
                              </span>
                              <span>
                                <strong>{st.name}:</strong> {st.detail}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ============================================================
            TAB 6: EMISSÃO EM MASSA (Batch Document Generation)
           ============================================================ */}
        {activeTab === 'emissao_massa' && (
          <div className="space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-start gap-2.5">
                  <Layers className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Emissão de Documentos em Massa
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Emita o mesmo modelo (ex.: Declaração de Trabalho, Guia de Férias, Adenda,
                      Ficha do Trabalhador ou Termo de Equipamento) para vários trabalhadores de uma
                      só vez com numeração sequencial automática.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums font-semibold text-blue-900 whitespace-nowrap">
                  {batchSelectedIds.length} seleccionado(s)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Modelo a Emitir em Lote
                  </label>
                  <select
                    value={batchDocType}
                    onChange={(e) => {
                      setBatchDocType(e.target.value as HrDocumentType);
                      setBatchExtraFields({});
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    {(Object.keys(CATEGORY_META) as HrDocumentCategory[]).map((cat) => (
                      <optgroup key={cat} label={CATEGORY_META[cat].label}>
                        {templatesByCategory[cat].map((tpl) => (
                          <option key={tpl.type} value={tpl.type}>
                            {tpl.title} ({tpl.prefix})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Data de Emissão do Lote
                  </label>
                  <input
                    type="date"
                    value={batchIssueDate}
                    onChange={(e) => setBatchIssueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Estado Inicial</label>
                  <select
                    value={batchStatus}
                    onChange={(e) => setBatchStatus(e.target.value as HrDocumentStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    {HR_DOC_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {batchMeta.extraFields.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <p className="text-xs font-semibold text-slate-800">
                    Parâmetros Comuns ao Lote · {batchMeta.title}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {batchMeta.extraFields.map((field) => (
                      <div
                        key={field.key}
                        className={field.inputType === 'textarea' ? 'md:col-span-2' : ''}
                      >
                        <label className="block font-medium text-slate-700 mb-1">
                          {field.label}
                        </label>
                        {field.inputType === 'number' ||
                        field.key === 'grossTotal' ||
                        field.key === 'newSalary' ||
                        field.key === 'compensationAmount' ? (
                          <NumericInput
                            min={0}
                            allowDecimals={field.inputType !== 'number'}
                            value={batchExtraFields[field.key] || ''}
                            onStringChange={(formatted) =>
                              setBatchExtraFields((prev) => ({
                                ...prev,
                                [field.key]: formatted,
                              }))
                            }
                            placeholder={field.placeholder}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                          />
                        ) : (
                          <input
                            type={field.inputType === 'textarea' ? 'text' : field.inputType || 'text'}
                            value={batchExtraFields[field.key] || ''}
                            onChange={(e) =>
                              setBatchExtraFields((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Employee Multi-Picker */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 flex-1">
                    <div className="relative flex-1 min-w-[200px] max-w-xs">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={batchEmpSearch}
                        onChange={(e) => setBatchEmpSearch(e.target.value)}
                        placeholder="Pesquisar trabalhador ou MEC..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <select
                      value={batchDeptFilter}
                      onChange={(e) => setBatchDeptFilter(e.target.value)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="all">Todos os departamentos</option>
                      {departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setBatchSelectedIds(batchFilteredEmployees.slice(0, 50).map((e) => e.id))
                      }
                      className="px-2.5 py-1.5 font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                    >
                      Seleccionar Filtrados (máx. 50)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchSelectedIds([])}
                      className="px-2.5 py-1.5 font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                {batchFilteredEmployees.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl">
                    Nenhum trabalhador disponível com os filtros actuais.
                  </p>
                ) : (
                  <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {batchFilteredEmployees.map((emp) => {
                      const checked = batchSelectedIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setBatchSelectedIds((prev) =>
                                  prev.includes(emp.id)
                                    ? prev.filter((id) => id !== emp.id)
                                    : prev.length >= 50
                                      ? prev
                                      : [...prev, emp.id]
                                );
                              }}
                              className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {emp.fullName}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {[emp.mecNumber, emp.role, emp.department]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            {emp.status || 'Ativo'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Action bar */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Cada trabalhador receberá um documento personalizado e arquivado individualmente
                  com código sequencial ({buildNextCode(batchMeta.prefix, hrDocuments, 1)}…).
                </p>
                <div className="flex items-center gap-2">
                  {batchDoneDocs.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => openDriveForAllDocuments(batchDoneDocs)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        <CloudUpload className="w-3.5 h-3.5 text-blue-900" />
                        Gravar Lote no Drive ({batchDoneDocs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTab(batchStatus === 'Arquivado' ? 'arquivo' : 'emitidos')
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                      >
                        <FolderArchive className="w-3.5 h-3.5" />
                        {batchStatus === 'Arquivado' ? 'Ver no Arquivo' : 'Ver Documentos Emitidos'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={batchProcessing || batchSelectedIds.length === 0}
                    onClick={handleRunBatchIssuance}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {batchProcessing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Layers className="w-3.5 h-3.5" />
                    )}
                    {batchProcessing
                      ? 'A emitir lote...'
                      : `Emitir ${batchSelectedIds.length} Documento(s)`}
                  </button>
                </div>
              </div>
            </section>

            {/* Sample Live Preview for Batch */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">
                  Pré-visualização do 1.º Documento do Lote
                </h3>
                <span className="text-xs font-mono text-slate-500">
                  {buildNextCode(batchMeta.prefix, hrDocuments, 1)}
                </span>
              </div>
              <div className="text-xs text-slate-800 leading-relaxed max-h-72 overflow-y-auto pr-2">
                <RichLegalText text={batchPreviewText} />
              </div>
            </section>
          </div>
        )}

        {/* ============================================================
            TAB 7: DOCUMENTOS EMITIDOS (Active: Rascunho, Emitido, Assinado)
           ============================================================ */}
        {activeTab === 'emitidos' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-start gap-2.5">
                <FileCheck2 className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Documentos Emitidos
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Consulte documentos em curso (Rascunho, Emitido ou Assinado), imprima em A4,
                    envie por Gmail ou arquive para mover para o submenu «Arquivo».
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                {filteredHistory.length} de {stats.activeIssued} registo(s)
              </span>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Pesquisar por código, título, trabalhador ou destinatário..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={historyCategory}
                    onChange={(e) =>
                      setHistoryCategory(e.target.value as 'all' | HrDocumentCategory)
                    }
                    className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {HR_DOCUMENT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={historyStatus}
                    onChange={(e) => setHistoryStatus(e.target.value as 'all' | HrDocumentStatus)}
                    className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="all">Todos os estados activos</option>
                    {HR_DOC_STATUSES.filter((st) => st !== 'Arquivado').map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  {docDepartments.length > 0 && (
                    <select
                      value={historyDept}
                      onChange={(e) => setHistoryDept(e.target.value)}
                      className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="all">Todos os departamentos</option>
                      {docDepartments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DateRangeFilter
                  label="Emissão:"
                  from={historyDateFrom}
                  to={historyDateTo}
                  onFromChange={setHistoryDateFrom}
                  onToChange={setHistoryDateTo}
                  onClear={() => {
                    setHistoryDateFrom('');
                    setHistoryDateTo('');
                  }}
                />
                {hasHistoryFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistorySearch('');
                      setHistoryCategory('all');
                      setHistoryStatus('all');
                      setHistoryDept('all');
                      setHistoryDateFrom('');
                      setHistoryDateTo('');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-md hover:bg-slate-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-500">
                A carregar documentos emitidos...
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-10 text-center space-y-3">
                <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  Nenhum documento em curso nos Documentos Emitidos
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Os documentos guardados como «Rascunho», «Emitido» ou «Assinado» surgem aqui. Os
                  documentos arquivados encontram-se no submenu «Arquivo».
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('declaracoes')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    Emitir Documento
                  </button>
                  {stats.archived > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('arquivo')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <FolderArchive className="w-3.5 h-3.5 text-blue-900" />
                      Ver Arquivo ({stats.archived})
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <SortableTh
                        label="Código"
                        sortKey="code"
                        activeKey={historySort.key}
                        direction={historySort.dir}
                        onSort={(k) => setHistorySort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-2.5 px-3.5 font-semibold whitespace-nowrap"
                      />
                      <SortableTh
                        label="Documento"
                        sortKey="doc"
                        activeKey={historySort.key}
                        direction={historySort.dir}
                        onSort={(k) => setHistorySort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-3.5 font-semibold"
                      />
                      <SortableTh
                        label="Trabalhador / Destinatário"
                        sortKey="worker"
                        activeKey={historySort.key}
                        direction={historySort.dir}
                        onSort={(k) => setHistorySort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-3.5 font-semibold"
                      />
                      <SortableTh
                        label="Data"
                        sortKey="date"
                        activeKey={historySort.key}
                        direction={historySort.dir}
                        onSort={(k) => setHistorySort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-2.5 px-3.5 font-semibold whitespace-nowrap"
                      />
                      <SortableTh
                        label="Estado"
                        sortKey="status"
                        activeKey={historySort.key}
                        direction={historySort.dir}
                        onSort={(k) => setHistorySort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-3.5 font-semibold whitespace-nowrap"
                      />
                      <th className="py-2.5 px-3.5 font-semibold text-right">Acções</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHistory.map((item) => {
                      const canDelete = canPermanentlyDelete;
                      const awaitingApproval = isRecordAwaitingApproval(item);
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                            {item.code}
                          </td>
                          <td className="py-3 px-3.5">
                            <p className="font-semibold text-slate-900">{item.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {CATEGORY_META[item.docCategory]?.label || item.docCategory} ·{' '}
                              {getHrDocumentMeta(item.docType).title}
                            </p>
                          </td>
                          <td className="py-3 px-3.5">
                            <p className="font-medium text-slate-800">
                              {item.employeeName || item.recipientName || '—'}
                            </p>
                            {(item.employeeMec || item.employeeDepartment) && (
                              <p className="text-[11px] text-slate-500">
                                {[item.employeeMec, item.employeeDepartment]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatIsoDatePt(item.issueDate)}
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <select
                              value={item.status}
                              onChange={(e) =>
                                handleUpdateRecordStatus(item, e.target.value as HrDocumentStatus)
                              }
                              className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white font-medium text-slate-800"
                            >
                              {HR_DOC_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            {item.approvalStatus === 'pendente_aprovacao' && (
                              <p className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded mt-1">
                                <Clock className="w-3 h-3" /> Aguarda Superior
                              </p>
                            )}
                            {item.approvalStatus === 'rejeitado' && (
                              <p
                                title={item.approvalNote || 'Rejeitado pelo Superior Hierárquico'}
                                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded mt-1"
                              >
                                Rejeitado
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setPreviewRecord(item)}
                                className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                title="Pré-visualizar"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={awaitingApproval || rowExportingKey === `${item.id}:pdf`}
                                onClick={() => void handleDirectExportRecord(item, 'pdf')}
                                className="px-2 py-1 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md disabled:opacity-40"
                                title={
                                  awaitingApproval
                                    ? 'Bloqueado até aprovação Superior'
                                    : 'Exportar PDF'
                                }
                              >
                                PDF
                              </button>
                              <button
                                type="button"
                                disabled={awaitingApproval || rowExportingKey === `${item.id}:doc`}
                                onClick={() => void handleDirectExportRecord(item, 'doc')}
                                className="px-2 py-1 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-md disabled:opacity-40"
                                title={
                                  awaitingApproval
                                    ? 'Bloqueado até aprovação Superior'
                                    : 'Exportar DOC (.docx)'
                                }
                              >
                                DOC
                              </button>
                              <button
                                type="button"
                                disabled={awaitingApproval}
                                onClick={() =>
                                  openPrintPreview({
                                    docTitle: item.title,
                                    docCode: item.code,
                                    docDate: item.issueDate,
                                    docContent: item.content,
                                    empName: item.employeeName || item.recipientName,
                                    empMec: item.employeeMec,
                                    docTypeVal: item.docType,
                                  })
                                }
                                className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40"
                                title={
                                  awaitingApproval
                                    ? 'Bloqueado até aprovação Superior'
                                    : 'Imprimir A4 / PDF / DOCX'
                                }
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateRecordStatus(item, 'Arquivado')}
                                className="p-1.5 text-blue-900 hover:text-blue-950 bg-blue-50/70 border border-blue-200 hover:bg-blue-100 rounded-md"
                                title="Arquivar (mover para Arquivo)"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicateRecord(item)}
                                className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                title="Duplicar como Novo"
                              >
                                <CopyPlus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                title="Editar"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={awaitingApproval}
                                onClick={() =>
                                  openGmailForDocument({
                                    docTitle: item.title,
                                    docCode: item.code,
                                    docContent: item.content,
                                    docDate: item.issueDate,
                                    docTypeVal: item.docType,
                                    empId: item.employeeId,
                                    empName: item.employeeName || item.recipientName,
                                    empMec: item.employeeMec,
                                  })
                                }
                                className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40"
                                title={
                                  awaitingApproval
                                    ? 'Bloqueado até aprovação Superior'
                                    : 'Enviar por Gmail'
                                }
                              >
                                <Mail className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  className="p-1.5 text-rose-600 hover:text-rose-700 bg-white border border-slate-200 hover:bg-rose-50 rounded-md"
                                  title="Apagar"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
          </section>
        )}

        {/* ============================================================
            TAB 8: ARQUIVOS (Archived HR Documents organized by Category)
           ============================================================ */}
        {activeTab === 'arquivo' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-start gap-2.5">
                <FolderArchive className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Arquivos de Documentos
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Documentos guardados em «Guardar no Arquivo», organizados automaticamente por
                    categoria. Pode consultar, imprimir em A4, restaurar ou exportar.
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                {filteredArchived.length} de {stats.archived} arquivado(s)
              </span>
            </div>

            {/* Search + Date/Dept + Interactive Category Filter Bar */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={archiveSearch}
                    onChange={(e) => setArchiveSearch(e.target.value)}
                    placeholder="Pesquisar nos arquivos por código, título, trabalhador ou destinatário..."
                    className="w-full pl-9 pr-8 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                  {archiveSearch && (
                    <button
                      type="button"
                      onClick={() => setArchiveSearch('')}
                      aria-label="Limpar pesquisa"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {docDepartments.length > 0 && (
                  <select
                    value={archiveDept}
                    onChange={(e) => setArchiveDept(e.target.value)}
                    className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="all">Todos os departamentos</option>
                    {docDepartments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}

                <DateRangeFilter
                  label="Emissão:"
                  from={archiveDateFrom}
                  to={archiveDateTo}
                  onFromChange={setArchiveDateFrom}
                  onToChange={setArchiveDateTo}
                  onClear={() => {
                    setArchiveDateFrom('');
                    setArchiveDateTo('');
                  }}
                />

                {hasArchiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveSearch('');
                      setArchiveCategory('all');
                      setArchiveDept('all');
                      setArchiveDateFrom('');
                      setArchiveDateTo('');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-md hover:bg-slate-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setArchiveCategory('all')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    archiveCategory === 'all'
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>Todas as Categorias</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      archiveCategory === 'all' ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {stats.archived}
                  </span>
                </button>
                {(
                  [
                    'declaracoes',
                    'comunicacao',
                    'carreira',
                    'contratual',
                    'disciplinar_rh',
                  ] as HrDocumentCategory[]
                ).map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const Icon = meta.icon;
                  const count = archivedCountByCategory[cat] || 0;
                  const active = archiveCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setArchiveCategory(cat)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-blue-200' : 'text-slate-400'
                        }`}
                      />
                      <span>{meta.label}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          active ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-500">
                A carregar arquivos de documentos...
              </div>
            ) : groupedArchivedByCategory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-10 text-center space-y-3">
                <FolderArchive className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  {archiveSearch.trim() || archiveCategory !== 'all'
                    ? 'Nenhum documento arquivado corresponde aos filtros aplicados'
                    : 'Nenhum documento encontrado nos Arquivos'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {archiveSearch.trim() || archiveCategory !== 'all'
                    ? 'Limpe a pesquisa ou seleccione «Todas as Categorias» para visualizar todos os documentos arquivados.'
                    : 'Clique no botão flutuante «Guardar no Arquivo» ao emitir um documento ou arquive um registo existente em «Documentos Emitidos».'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {hasArchiveFilters ? (
                    <button
                      type="button"
                      onClick={() => {
                        setArchiveSearch('');
                        setArchiveCategory('all');
                        setArchiveDept('all');
                        setArchiveDateFrom('');
                        setArchiveDateTo('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Limpar Filtros
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveTab('declaracoes')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        Emitir Documento
                      </button>
                      {stats.activeIssued > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('emitidos')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                        >
                          <FileText className="w-3.5 h-3.5 text-blue-900" />
                          Ver Documentos Emitidos ({stats.activeIssued})
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedArchivedByCategory.map((group) => {
                  const GroupIcon = group.meta.icon;
                  const isCollapsed = Boolean(collapsedArchiveCategories[group.category]);
                  return (
                    <div
                      key={group.category}
                      className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                    >
                      {/* Category Section Header */}
                      <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => toggleArchiveCategoryGroup(group.category)}
                          className="flex items-center gap-2.5 text-left min-w-0 flex-1 group"
                        >
                          <GroupIcon className="w-4 h-4 text-blue-900 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h3 className="text-xs sm:text-sm font-semibold text-slate-900 group-hover:text-blue-900 truncate">
                                {group.meta.label}
                              </h3>
                              <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                                · {group.items.length}{' '}
                                {group.items.length === 1 ? 'documento' : 'documentos'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {group.meta.subtitle}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleExportArchiveExcel(
                                group.items,
                                `Arquivo_${group.category}`
                              )
                            }
                            title={`Exportar ${group.meta.label} para Excel`}
                            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap"
                          >
                            <Download className="w-3 h-3 text-emerald-700" />
                            Excel
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleArchiveCategoryGroup(group.category)}
                            aria-label={isCollapsed ? 'Expandir categoria' : 'Recolher categoria'}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition-colors"
                          >
                            {isCollapsed ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronUp className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {!isCollapsed && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left border-collapse">
                            <thead>
                              <tr className="bg-white border-b border-slate-100 text-slate-500 text-[11px]">
                                <SortableTh
                                  label="Código"
                                  sortKey="code"
                                  activeKey={archiveSort.key}
                                  direction={archiveSort.dir}
                                  onSort={(k) =>
                                    setArchiveSort((prev) => toggleSortState(prev, k, 'desc'))
                                  }
                                  className="py-2.5 px-3.5 font-semibold whitespace-nowrap"
                                />
                                <SortableTh
                                  label="Documento"
                                  sortKey="doc"
                                  activeKey={archiveSort.key}
                                  direction={archiveSort.dir}
                                  onSort={(k) => setArchiveSort((prev) => toggleSortState(prev, k))}
                                  className="py-2.5 px-3.5 font-semibold"
                                />
                                <SortableTh
                                  label="Trabalhador / Destinatário"
                                  sortKey="worker"
                                  activeKey={archiveSort.key}
                                  direction={archiveSort.dir}
                                  onSort={(k) => setArchiveSort((prev) => toggleSortState(prev, k))}
                                  className="py-2.5 px-3.5 font-semibold"
                                />
                                <SortableTh
                                  label="Data"
                                  sortKey="date"
                                  activeKey={archiveSort.key}
                                  direction={archiveSort.dir}
                                  onSort={(k) =>
                                    setArchiveSort((prev) => toggleSortState(prev, k, 'desc'))
                                  }
                                  className="py-2.5 px-3.5 font-semibold whitespace-nowrap"
                                />
                                <SortableTh
                                  label="Estado"
                                  sortKey="status"
                                  activeKey={archiveSort.key}
                                  direction={archiveSort.dir}
                                  onSort={(k) => setArchiveSort((prev) => toggleSortState(prev, k))}
                                  className="py-2.5 px-3.5 font-semibold whitespace-nowrap"
                                />
                                <th className="py-2.5 px-3.5 font-semibold text-right whitespace-nowrap">
                                  Acções
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {group.items.map((item) => {
                                const canDelete = canPermanentlyDelete;
                                const awaitingApproval = isRecordAwaitingApproval(item);
                                return (
                                  <tr key={item.id} className="hover:bg-slate-50/70">
                                    <td className="py-3 px-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                                      {item.code}
                                    </td>
                                    <td className="py-3 px-3.5">
                                      <p className="font-semibold text-slate-900">{item.title}</p>
                                      <p className="text-[11px] text-slate-500">
                                        {getHrDocumentMeta(item.docType).title}
                                      </p>
                                    </td>
                                    <td className="py-3 px-3.5">
                                      <p className="font-medium text-slate-800">
                                        {item.employeeName || item.recipientName || '—'}
                                      </p>
                                      {(item.employeeMec || item.employeeDepartment) && (
                                        <p className="text-[11px] text-slate-500">
                                          {[item.employeeMec, item.employeeDepartment]
                                            .filter(Boolean)
                                            .join(' · ')}
                                        </p>
                                      )}
                                    </td>
                                    <td className="py-3 px-3.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                      {formatIsoDatePt(item.issueDate)}
                                    </td>
                                    <td className="py-3 px-3.5 whitespace-nowrap">
                                      <select
                                        value={item.status}
                                        onChange={(e) =>
                                          handleUpdateRecordStatus(
                                            item,
                                            e.target.value as HrDocumentStatus
                                          )
                                        }
                                        className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white font-medium text-slate-800"
                                      >
                                        {HR_DOC_STATUSES.map((st) => (
                                          <option key={st} value={st}>
                                            {st}
                                          </option>
                                        ))}
                                      </select>
                                      {item.approvalStatus === 'pendente_aprovacao' && (
                                        <p className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded mt-1">
                                          <Clock className="w-3 h-3" /> Aguarda Superior
                                        </p>
                                      )}
                                      {item.approvalStatus === 'rejeitado' && (
                                        <p
                                          title={item.approvalNote || 'Rejeitado pelo Superior Hierárquico'}
                                          className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded mt-1"
                                        >
                                          Rejeitado
                                        </p>
                                      )}
                                    </td>
                                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => setPreviewRecord(item)}
                                          className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                          title="Pré-visualizar"
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={awaitingApproval || rowExportingKey === `${item.id}:pdf`}
                                          onClick={() => void handleDirectExportRecord(item, 'pdf')}
                                          className="px-2 py-1 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md disabled:opacity-40"
                                          title={
                                            awaitingApproval
                                              ? 'Bloqueado até aprovação Superior'
                                              : 'Exportar PDF'
                                          }
                                        >
                                          PDF
                                        </button>
                                        <button
                                          type="button"
                                          disabled={awaitingApproval || rowExportingKey === `${item.id}:doc`}
                                          onClick={() => void handleDirectExportRecord(item, 'doc')}
                                          className="px-2 py-1 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-md disabled:opacity-40"
                                          title={
                                            awaitingApproval
                                              ? 'Bloqueado até aprovação Superior'
                                              : 'Exportar DOC (.docx)'
                                          }
                                        >
                                          DOC
                                        </button>
                                        <button
                                          type="button"
                                          disabled={awaitingApproval}
                                          onClick={() =>
                                            openPrintPreview({
                                              docTitle: item.title,
                                              docCode: item.code,
                                              docDate: item.issueDate,
                                              docContent: item.content,
                                              empName: item.employeeName || item.recipientName,
                                              empMec: item.employeeMec,
                                              docTypeVal: item.docType,
                                            })
                                          }
                                          className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40"
                                          title={
                                            awaitingApproval
                                              ? 'Bloqueado até aprovação Superior'
                                              : 'Imprimir A4 / PDF / DOCX'
                                          }
                                        >
                                          <Printer className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleUpdateRecordStatus(item, 'Emitido')}
                                          className="p-1.5 text-amber-800 hover:text-amber-950 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md"
                                          title="Restaurar para Documentos Emitidos"
                                        >
                                          <ArchiveRestore className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDuplicateRecord(item)}
                                          className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                          title="Duplicar como Novo"
                                        >
                                          <CopyPlus className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenEdit(item)}
                                          className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                          title="Editar"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={awaitingApproval}
                                          onClick={() =>
                                            openGmailForDocument({
                                              docTitle: item.title,
                                              docCode: item.code,
                                              docContent: item.content,
                                              docDate: item.issueDate,
                                              docTypeVal: item.docType,
                                              empId: item.employeeId,
                                              empName: item.employeeName || item.recipientName,
                                              empMec: item.employeeMec,
                                            })
                                          }
                                          className="p-1.5 text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40"
                                          title={
                                            awaitingApproval
                                              ? 'Bloqueado até aprovação Superior'
                                              : 'Enviar por Gmail'
                                          }
                                        >
                                          <Mail className="w-3.5 h-3.5" />
                                        </button>
                                        {canDelete && (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteId(item.id)}
                                            className="p-1.5 text-rose-600 hover:text-rose-700 bg-white border border-slate-200 hover:bg-rose-50 rounded-md"
                                            title="Apagar"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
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
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ============================================================
            TAB 8: RESUMO & INDICADORES + GOOGLE DRIVE ARCHIVE
           ============================================================ */}
        {activeTab === 'resumo' && (
          <div className="space-y-6">
            {/* 4-column Metric Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-medium text-slate-500">Modelos Disponíveis</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                  {HR_DOCUMENT_CATALOG.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">5 categorias oficiais de RH</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-medium text-slate-500">Total Emitidos</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                  {stats.total}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">Guardados no arquivo digital</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-medium text-slate-500">Emitidos / Assinados</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1">
                  {stats.issued + stats.signed}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {stats.signed} assinado(s) · {stats.archived} arquivado(s)
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-medium text-slate-500">Em Rascunho</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1">
                  {stats.drafts}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">Pendentes de emissão final</p>
              </div>
            </div>

            {/* Category Distribution & Most Issued */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
                  <BarChart3 className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Distribuição por Categoria
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Volume de documentos emitidos por área funcional.
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {stats.byCategory.map((row) => {
                    const pct =
                      stats.total > 0 ? Math.round((row.count / stats.total) * 100) : 0;
                    return (
                      <button
                        key={row.category}
                        type="button"
                        onClick={() => handleSelectVerticalTab(row.category)}
                        className="w-full text-left space-y-1.5 group"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-800 group-hover:text-blue-900">
                            {row.label}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {row.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-900 rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
                  <UserCheck className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Modelos Mais Emitidos
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Clique num modelo para iniciar uma nova emissão imediata.
                    </p>
                  </div>
                </div>
                {stats.topTypes.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    Ainda sem histórico de documentos emitidos.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {stats.topTypes.map((t) => (
                      <button
                        key={t.type}
                        type="button"
                        onClick={() => selectTemplateAndSync(t.type, true, true)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 px-2 rounded-lg transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {t.title}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">{t.prefix}</p>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-bold text-blue-900 shrink-0">
                          {t.count}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Google Drive Archive Section — mirrors SettingsView's Archive & Drive tab */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-start gap-2.5">
                  <HardDrive className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Arquivo de Documentos de RH no Google Drive
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Organiza e guarda automaticamente todos os documentos emitidos por subpastas
                      de categoria no Google Drive da sua conta.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={allHrDriveJobs.length === 0}
                  onClick={() => openDriveForAllDocuments()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Gravar Todos no Google Drive ({allHrDriveJobs.length})
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-slate-500">Pasta de destino</p>
                  <p className="font-mono font-medium text-slate-800 mt-0.5 truncate">
                    {getRootDriveFolderName(company.companyName)} / Documentos de RH
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Conta Google associada</p>
                  <p className="font-mono font-medium text-slate-800 mt-0.5 truncate">
                    {currentUserEmail}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Equipa com trabalhadores activos</p>
                  <p className="font-mono tabular-nums font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-900" />
                    {employees.length} trabalhador(es)
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}
      </VerticalTabsLayout>

      {/* Quick Preview Modal for Archived Records */}
      <Modal
        open={Boolean(previewRecord)}
        onClose={() => setPreviewRecord(null)}
        title={previewRecord ? `${previewRecord.code} — ${previewRecord.title}` : ''}
        subtitle={
          previewRecord
            ? `${previewRecord.employeeName || previewRecord.recipientName || 'Geral'} · ${formatIsoDatePt(previewRecord.issueDate)} · ${previewRecord.status}`
            : ''
        }
        size="xl"
        footer={
          previewRecord ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    isRecordAwaitingApproval(previewRecord) ||
                    rowExportingKey === `${previewRecord.id}:pdf`
                  }
                  onClick={() => void handleDirectExportRecord(previewRecord, 'pdf')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar PDF
                </button>
                <button
                  type="button"
                  disabled={
                    isRecordAwaitingApproval(previewRecord) ||
                    rowExportingKey === `${previewRecord.id}:doc`
                  }
                  onClick={() => void handleDirectExportRecord(previewRecord, 'doc')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-600 rounded-lg disabled:opacity-40"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Exportar DOC
                </button>
                <button
                  type="button"
                  disabled={isRecordAwaitingApproval(previewRecord)}
                  onClick={() => {
                    const rec = previewRecord;
                    setPreviewRecord(null);
                    openPrintPreview({
                      docTitle: rec.title,
                      docCode: rec.code,
                      docDate: rec.issueDate,
                      docContent: rec.content,
                      empName: rec.employeeName || rec.recipientName,
                      empMec: rec.employeeMec,
                      docTypeVal: rec.docType,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-40"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir A4
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rec = previewRecord;
                    setPreviewRecord(null);
                    handleOpenEdit(rec);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar Documento
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rec = previewRecord;
                    setPreviewRecord(null);
                    handleDuplicateRecord(rec);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  Duplicar
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRecord(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Fechar
              </button>
            </div>
          ) : null
        }
      >
        {previewRecord && (
          <div className="max-h-[65vh] overflow-y-auto text-sm text-slate-800 leading-relaxed pr-2">
            <RichLegalText text={previewRecord.content} />
          </div>
        )}
      </Modal>

      {/* A4 Official Letterhead Print / PDF / DOCX / Drive Modal */}
      {printPayload && (
        <DocumentPrintModal
          open={Boolean(printPayload)}
          onClose={() => setPrintPayload(null)}
          language={language}
          documentTitle={printPayload.title}
          referenceCode={printPayload.code}
          issuedDate={printPayload.issuedDate}
          content={printPayload.content}
          company={company}
          employeeName={printPayload.employeeName}
          employeeMec={printPayload.employeeMec}
          signerName={printPayload.signerName}
          signerRole={printPayload.signerRole}
          signerSignatureUrl={printPayload.signerSignatureUrl}
          isInstructorSigned={printPayload.isInstructorSigned}
          includeWorkerReceipt={printPayload.includeWorkerReceipt}
          initialIncludeSignature={printPayload.includeSignature}
          initialIncludeStamp={printPayload.includeStamp}
          initialAdditionalSignatories={printPayload.additionalSignatories}
        />
      )}

      {/* Gmail Modal */}
      {gmailPayload && (
        <GmailNotifyModal
          open={Boolean(gmailPayload)}
          onClose={() => setGmailPayload(null)}
          language={language}
          companyName={company.companyName || 'Lexylabora'}
          suggestedRecipients={gmailPayload.recipients}
          defaultSubject={gmailPayload.subject}
          defaultBody={gmailPayload.body}
          titleOverride="Enviar Documento de RH por Gmail"
          pdfAttachmentGenerator={gmailPayload.pdfAttachmentGenerator}
          pdfAttachmentLabel={gmailPayload.pdfAttachmentLabel}
        />
      )}

      {/* Inline Save Button moved to Preview Toolbar to avoid floating overlap */}

      {/* Google Drive Save Modal */}
      <GoogleDriveSaveModal
        open={Boolean(driveModalJobs)}
        onClose={() => setDriveModalJobs(null)}
        language={language}
        companyName={company.companyName || 'Lexylabora'}
        userEmail={currentUserEmail}
        jobs={driveModalJobs || []}
        mode={driveModalMode}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteId)}
        onClose={() => {
          if (!deletingId) setConfirmDeleteId(null);
        }}
        onConfirm={() => {
          if (confirmDeleteId) {
            void handleDeleteRecord(confirmDeleteId);
          }
        }}
        title="Apagar Documento de RH"
        message={(() => {
          const target = hrDocuments.find((d) => d.id === confirmDeleteId);
          return target
            ? `Tem a certeza de que pretende apagar permanentemente "${target.title}" (${target.code})?`
            : 'Tem a certeza de que pretende apagar este documento?';
        })()}
        confirmLabel="Confirmar"
        busy={Boolean(deletingId)}
      />
    </div>
  );
}
