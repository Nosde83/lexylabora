import type {
  CompanySettings,
  DisciplinaryProcess,
  Employee,
  FinalSettlementRecord,
  HrDocumentRecord,
  HrDocumentType,
  LegislationSource,
  WarningRecord,
} from '../types';

export type LocalAiProviderType = 'lexina_native' | 'ollama' | 'llama_cpp';

export interface LocalAiConfig {
  provider: LocalAiProviderType;
  endpointUrl: string;
  modelName: string;
  whisperEndpointUrl: string;
  whisperModel: string;
  blockExternalFallback: boolean;
  strictEvidenceOnly: boolean;
  temperature: number;
}

export interface LocalProviderHealth {
  ok: boolean;
  provider: LocalAiProviderType;
  endpointUrl: string;
  availableModels: string[];
  activeModel: string;
  latencyMs: number;
  message: string;
  checkedAtIso: string;
}

export interface AiEvidenceDocument {
  id: string;
  ownerId: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'xlsx' | 'txt' | 'csv' | 'audio' | 'manual';
  mimeType: string;
  extractedText: string;
  ocrNotice?: string;
  charCount: number;
  entities: ExtractedDocumentEntities;
  employeeId?: string;
  processId?: string;
  category: string;
  uploadedAtIso: string;
}

export interface ExtractedDocumentEntities {
  dates: string[];
  amounts: string[];
  peopleMentioned: string[];
  departmentsMentioned: string[];
  legalReferences: string[];
  documentPurpose: string;
}

export interface AudioStructuredAnalysis {
  sourceLabel: string;
  analyzedAtIso: string;
  literalTranscript: string;
  summary: string;
  interpretation: {
    speakersDetected: string[];
    keyTopics: string[];
    entities: ExtractedDocumentEntities;
    contextAssessment: string;
  };
  inferences: string[];
  unconfirmedInformation: string[];
  divergencesWithWrittenRecords: Array<{
    recordRef: string;
    detail: string;
    severity: 'alta' | 'media' | 'informativa';
  }>;
}

export interface SemanticSearchHit {
  id: string;
  sourceKind:
    | 'legislation'
    | 'employee'
    | 'warning'
    | 'process'
    | 'hr_document'
    | 'settlement'
    | 'uploaded_evidence';
  sourceLabel: string;
  referenceCode: string;
  dateRef: string;
  employeeName?: string;
  score: number;
  excerpt: string;
  matchedTerms: string[];
}

export interface LegalGroundingItem {
  diploma: string;
  articleRef: string;
  excerpt: string;
  status: 'vigente_carregado' | 'referencia_geral_lgt' | 'confirmar_vigencia';
  applicabilityNote: string;
}

export interface PipelineStageRecord {
  stageNumber: number;
  name: string;
  status: 'concluida' | 'atencao' | 'bloqueada';
  detail: string;
}

export interface TraceableAiResult {
  requestId: string;
  engineUsed: LocalAiProviderType;
  modelLabel: string;
  localUnavailableNotice?: string;
  isPreliminaryDraft: boolean;
  preliminaryReason?: string;
  // 6 mandatory visual blocks requested for the Assistente Inteligente de RH
  foundInformation: Array<{
    label: string;
    sourceRef: string;
    dateRef?: string;
    detail: string;
  }>;
  aiAnalysis: {
    executiveSummary: string;
    factsVsAllegations: {
      confirmedFacts: string[];
      allegationsToVerify: string[];
    };
    riskAndComplianceNotes: string[];
    recommendedNextActions: string[];
  };
  legalGrounding: LegalGroundingItem[];
  sourcesConsulted: SemanticSearchHit[];
  identifiedGaps: string[];
  producedDocument: {
    title: string;
    docType?: HrDocumentType;
    content: string;
    wordCount: number;
  };
  pipelineStages: PipelineStageRecord[];
  createdAtIso: string;
}

export interface DisciplinaryCaseAudit {
  processId: string;
  processCode: string;
  employeeName: string;
  presumptionOfInnocenceCheck: string;
  contradictoryGuaranteeStatus: 'assegurado' | 'em_curso' | 'em_falta';
  proceduralTimelineAudit: Array<{
    check: string;
    status: 'conforme' | 'alerta' | 'lacuna';
    detail: string;
  }>;
  confirmedFacts: string[];
  unverifiedAllegations: string[];
  contradictionsDetected: string[];
  mitigatingFactors: string[];
  aggravatingFactors: string[];
  proportionalityAssessment: string;
  probativeGaps: string[];
  canRecommendConclusiveSanction: boolean;
  blockingReasons: string[];
  legalGrounding: LegalGroundingItem[];
  sourcesConsulted: SemanticSearchHit[];
  draftReportText: string;
  createdAtIso: string;
}

export interface VoiceDocumentInterpretation {
  transcript: string;
  detectedDocType: HrDocumentType;
  detectedDocTitle: string;
  matchedEmployee: Employee | null;
  confidence: 'alta' | 'media' | 'baixa';
  extractedFields: Record<string, string>;
  recipientName: string;
  missingFields: string[];
  reasoningNotes: string[];
}

export interface AiAuditLogEntry {
  id: string;
  ownerId: string;
  userEmail: string;
  actionType:
    | 'hr_query'
    | 'document_pipeline'
    | 'disciplinary_audit'
    | 'audio_analysis'
    | 'voice_document';
  provider: LocalAiProviderType;
  modelLabel: string;
  summary: string;
  sourcesCount: number;
  gapsCount: number;
  isPreliminary: boolean;
  timestampIso: string;
}

export interface WorkspaceKnowledgeContext {
  ownerId: string;
  userEmail: string;
  company: CompanySettings;
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  hrDocuments: HrDocumentRecord[];
  settlements: FinalSettlementRecord[];
  legislationSources: LegislationSource[];
  uploadedEvidence: AiEvidenceDocument[];
}
