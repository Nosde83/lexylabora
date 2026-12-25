import type { Timestamp } from 'firebase/firestore';

export type AppLanguage = 'pt-ao' | 'pt' | 'en' | 'fr' | 'es';

export type NavSection =
  | 'inicio'
  | 'base_dados'
  | 'portal_trabalhador'
  | 'documentos'
  | 'advertencias'
  | 'processos'
  | 'fecho_contas'
  | 'atribuicoes'
  | 'relatorios'
  | 'definicoes'
  | 'suporte'
  | 'backoffice';

export type ClientMenuId = Exclude<NavSection, 'backoffice' | 'suporte'>;

export const CLIENT_MENU_IDS: ClientMenuId[] = [
  'inicio',
  'base_dados',
  'portal_trabalhador',
  'documentos',
  'advertencias',
  'processos',
  'fecho_contas',
  'atribuicoes',
  'relatorios',
  'definicoes',
];

export const CLIENT_MENU_CATALOG: {
  id: ClientMenuId;
  label: string;
  description: string;
}[] = [
  {
    id: 'inicio',
    label: 'Painel Inicial',
    description: 'Visão geral, prazos críticos, dados e indicadores',
  },
  {
    id: 'base_dados',
    label: 'Dados dos Trabalhadores',
    description: 'Registo, importação, credenciais do portal e actualização em massa dos trabalhadores',
  },
  {
    id: 'portal_trabalhador',
    label: 'Portal do Trabalhador',
    description: 'Atendimento de pedidos, envio de documentos, vitrina de comunicados e validação documental',
  },
  {
    id: 'documentos',
    label: 'Emissão de Documentos',
    description: 'Comunicados, declarações, contratos, guias de férias e outros actos de RH',
  },
  {
    id: 'advertencias',
    label: 'Advertências',
    description: 'Emissão e assinatura electrónica de advertências escritas',
  },
  {
    id: 'processos',
    label: 'Processos Disciplinares',
    description: 'Gestão completa das 6 fases do processo disciplinar',
  },
  {
    id: 'fecho_contas',
    label: 'Fecho de Contas',
    description: 'Cálculo legal de indemnizações e acertos finais A4',
  },
  {
    id: 'atribuicoes',
    label: 'Atribuições e Follow-up',
    description: 'Distribuição de processos por instrutores e diligências',
  },
  {
    id: 'relatorios',
    label: 'Relatórios',
    description: 'Análise de compliance, sinistralidade e exportações',
  },
  {
    id: 'definicoes',
    label: 'Definições',
    description: 'Dados da empresa, equipa, legislação e preferências',
  },
];

export type PlanAiEngineId = 'offline' | 'gemini' | 'other_external';

export const PLAN_AI_ENGINE_IDS: PlanAiEngineId[] = ['offline', 'gemini', 'other_external'];

export const PLAN_AI_ENGINE_CATALOG: {
  id: PlanAiEngineId;
  label: string;
  description: string;
}[] = [
  {
    id: 'offline',
    label: 'Lexxina Offline',
    description: 'Motor local instantâneo sem custos de API externa nem dependência de internet',
  },
  {
    id: 'gemini',
    label: 'Gemini Online',
    description: 'Geração jurídica e conversação via Google Gemini na nuvem em tempo real',
  },
  {
    id: 'other_external',
    label: 'IAs Externas (API)',
    description: 'ChatGPT (OpenAI), Claude (Anthropic), DeepSeek, Mistral, Groq, Grok e provedores compatíveis',
  },
];

export type MemberRole = 'admin' | 'instrutor' | 'membro';
export type AdminHierarchyLevel = 'superior' | 'nivel_2';
export type SensitiveApprovalStatus =
  | 'nao_aplicavel'
  | 'pendente_aprovacao'
  | 'aprovado'
  | 'rejeitado';

export type MaritalStatus =
  | 'Solteiro(a)'
  | 'Casado(a)'
  | 'Divorciado(a)'
  | 'Viúvo(a)'
  | 'União de Facto';

export type ContractType =
  | 'Tempo Indeterminado'
  | 'Tempo Determinado'
  | 'Estágio'
  | 'Comissão de Serviço';

export type EmployeeStatus = 'Ativo' | 'Suspenso' | 'Cessado';

export type WarningSeverity = 'Leve' | 'Moderada' | 'Grave';
export type WarningStatus =
  | 'Rascunho'
  | 'Emitida'
  | 'Assinada'
  | 'Arquivada'
  | 'Cancelada'
  | 'Anulada';

export type CancellationType = 'cancelamento' | 'anulacao';

export type PdPhase =
  | 'abertura'
  | 'convocatoria'
  | 'entrevista'
  | 'acta'
  | 'relatorio'
  | 'decisao'
  | 'concluido';

export type PdStatus =
  | 'Em Curso'
  | 'Suspenso'
  | 'Concluído'
  | 'Arquivado'
  | 'Cancelado'
  | 'Anulado';

export type FollowUpEntryType =
  | 'Atribuição'
  | 'Acompanhamento'
  | 'Diligência'
  | 'Cobrança'
  | 'Conclusão';

export type FollowUpPriority = 'Normal' | 'Alta' | 'Urgente';
export type FollowUpStatus = 'Pendente' | 'Em Andamento' | 'Concluído';

export interface ProcessFollowUp {
  id: string;
  ownerId: string;
  processId: string;
  processCode: string;
  employeeName: string;
  entryType: FollowUpEntryType;
  title: string;
  notes: string;
  assignedToName: string;
  assignedToEmail: string;
  authorName: string;
  authorEmail: string;
  dueDate: string;
  priority: FollowUpPriority;
  status: FollowUpStatus;
  completedAt: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type InviteStatus = 'Pendente' | 'Enviado' | 'Aceite';

export type WarningSignatureState =
  | 'none'
  | 'pending_worker'
  | 'signed_worker'
  | 'refused_pending_witnesses'
  | 'witnessed_refusal';

export type WarningSignatureRole = 'worker' | 'witness1' | 'witness2';
export type WarningSignatureStatus = 'pending' | 'signed' | 'refused';

export type SignatureDocumentKind = 'warning' | 'convocation';

export interface WarningSignatureTicket {
  id: string;
  ownerId: string;
  warningId: string;
  warningCode: string;
  companyName: string;
  companyNif: string;
  companyCity: string;
  employeeName: string;
  employeeMec: string;
  warningTitle: string;
  warningContent: string;
  issuedDate: string;
  signerRole: WarningSignatureRole;
  signerName: string;
  signerEmail: string;
  status: WarningSignatureStatus;
  signatureDataUrl: string;
  signerNote: string;
  signedAtIso: string;
  signedCopySentAtIso?: string;
  expiresAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface ConvocationSignatureTicket {
  id: string;
  ownerId: string;
  processId: string;
  processCode: string;
  companyName: string;
  companyNif: string;
  companyCity: string;
  employeeName: string;
  employeeMec: string;
  convocationTitle: string;
  convocationContent: string;
  issuedDate: string;
  interviewDate: string;
  interviewTime: string;
  interviewLocation: string;
  signerRole: WarningSignatureRole;
  signerName: string;
  signerEmail: string;
  status: WarningSignatureStatus;
  signatureDataUrl: string;
  signerNote: string;
  signedAtIso: string;
  signedCopySentAtIso?: string;
  expiresAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const DEFAULT_INSTRUCTOR_MENUS: ClientMenuId[] = [
  'inicio',
  'base_dados',
  'advertencias',
  'processos',
  'atribuicoes',
  'relatorios',
];

export interface TeamMember {
  id: string;
  ownerId: string;
  name: string;
  email: string;
  role: MemberRole;
  adminLevel?: AdminHierarchyLevel;
  title: string;
  department: string;
  signatureDataUrl: string;
  active: boolean;
  allowedMenus?: ClientMenuId[];
  provisionalPasswordHash?: string;
  mustChangePasswordOnFirstLogin?: boolean;
  provisionalPasswordSetAt?: string;
  passwordChangedAt?: string;
  inviteStatus?: InviteStatus;
  inviteSentAt?: string;
  inviteAcceptedAt?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface DocumentSignatory {
  id: string;
  ownerId: string;
  name: string;
  role: string;
  department: string;
  signatureDataUrl: string;
  isDefault: boolean;
  active: boolean;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface DocumentSignatureEntry {
  id?: string;
  name: string;
  role: string;
  headerLabel?: string;
  signatureDataUrl?: string;
  includeDateLine?: boolean;
}

export interface CompanySettings {
  id?: string;
  ownerId: string;
  companyName: string;
  nif: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  legalRepresentative: string;
  legalRepresentativeRole: string;
  instructorDefault: string;
  logoDataUrl: string;
  signatureDataUrl: string;
  stampDataUrl: string;
  stampText: string;
  lexinaAvatarDataUrl?: string;
  lexinaAgentConfigJson?: string;
  emailSenderConfigJson?: string;
  warningPrefix: string;
  pdPrefix: string;
  nextWarningNumber: number;
  nextPdNumber: number;
  convocationMinDays: number;
  decisionMaxDays: number;
  prescriptionDays: number;
  companySize?: 'grande' | 'media' | 'pequena' | 'micro';
  foundingDate?: string;
  workerVitrinaKey?: string;
  driveArchiveConfigJson?: string;
  backupConfigJson?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface Employee {
  id: string;
  ownerId: string;
  mecNumber: string;
  fullName: string;
  birthDate?: string;
  admissionDate: string;
  role: string;
  category: string;
  department: string;
  maritalStatus: MaritalStatus;
  phone: string;
  email: string;
  biNumber: string;
  nif: string;
  inssNumber: string;
  contractType: ContractType;
  workLocation: string;
  supervisor: string;
  supervisorId?: string;
  isTeamManager?: boolean;
  isAdminWorker?: boolean;
  hasSalesTarget?: boolean;
  salesTargetCurrency?: string;
  baseSalary: number;
  address: string;
  status: EmployeeStatus;
  notes: string;
  cessationReason?: string;
  cessatedAtIso?: string;
  cessatedByName?: string;
  cessatedByEmail?: string;
  reactivatedAtIso?: string;
  reactivatedByName?: string;
  reactivatedByEmail?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WarningRecord {
  id: string;
  ownerId: string;
  code: string;
  employeeId: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  employeeRole: string;
  issuerName?: string;
  issuerEmail?: string;
  assignedToName?: string;
  assignedToEmail?: string;
  signatureState?: WarningSignatureState;
  templateType: string;
  severity: WarningSeverity;
  infractionDate: string;
  infractionSummary: string;
  legalBasis: string;
  generatedContent: string;
  status: WarningStatus;
  issuedDate: string;
  approvalStatus?: SensitiveApprovalStatus;
  submittedForApprovalByName?: string;
  submittedForApprovalByEmail?: string;
  submittedForApprovalAtIso?: string;
  approvedByName?: string;
  approvedByEmail?: string;
  approvedAtIso?: string;
  approvalNote?: string;
  cancellationType?: CancellationType;
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledByName?: string;
  cancelledByEmail?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface DisciplinaryProcess {
  id: string;
  ownerId: string;
  code: string;
  employeeId: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  employeeRole: string;
  instructorName: string;
  instructorEmail?: string;
  infractionCategory: string;
  infractionDate: string;
  knowledgeDate: string;
  factsInput: string;
  currentPhase: PdPhase;
  status: PdStatus;
  preventiveSuspension: boolean;
  convocationDate: string;
  convocationSignatureState?: WarningSignatureState;
  interviewDate: string;
  interviewTime: string;
  interviewLocation: string;
  interviewNotes: string;
  workerPresent: boolean;
  workerAccompaniedBy: string;
  finalMeasure: string;
  decisionDate: string;
  docAbertura: string;
  docConvocatoria: string;
  docEntrevista: string;
  docActa: string;
  docRelatorio: string;
  docDecisao: string;
  approvalStatus?: SensitiveApprovalStatus;
  submittedForApprovalByName?: string;
  submittedForApprovalByEmail?: string;
  submittedForApprovalAtIso?: string;
  approvedByName?: string;
  approvedByEmail?: string;
  approvedAtIso?: string;
  approvalNote?: string;
  cancellationType?: CancellationType;
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledByName?: string;
  cancelledByEmail?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface FinalSettlementCreditItem {
  id: string;
  description: string;
  amount: number;
}

export interface FinalSettlementRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  processId: string;
  processCode: string;
  employeeName: string;
  employeeMec: string;
  employeeRole: string;
  employeeDepartment: string;
  baseSalary: number;
  contractType: 'indeterminado' | 'determinado' | 'experimental';
  cessationReason:
    | 'despedimento_disciplinar'
    | 'causas_objectivas'
    | 'sem_justa_causa'
    | 'caducidade_termo'
    | 'mutuo_acordo'
    | 'iniciativa_trabalhador';
  resignationLetterDate?: string;
  workerObservedNotice?: boolean;
  seniorityMode: 'datas' | 'manual';
  admissionDate: string;
  cessationDate: string;
  seniorityYears: number;
  seniorityMonths: number;
  companySize: 'grande' | 'media' | 'pequena' | 'micro';
  dailyDivisor: 30 | 22;
  daysWorkedCurrentMonth: number;
  indemnifyNoticePeriod: boolean;
  missingNoticeDays: number;
  unusedVacationDaysPrevYear: number;
  monthsWorkedCurrentYearVacation: number;
  vacationAllowancePrevYearOwed: boolean;
  vacationAllowancePrevYearMode?: 'integral' | 'proportional';
  vacationAllowancePrevYearMonths?: number;
  vacationAllowancePrevYearPercent: number;
  vacationAllowanceCurrentYearOwed?: boolean;
  vacationAllowanceCurrentYearMode?: 'integral' | 'proportional';
  vacationAllowanceCurrentYearMonths?: number;
  vacationAllowanceCurrentYearPercent: number;
  christmasAllowanceOwed?: boolean;
  christmasAllowanceMode?: 'integral' | 'proportional';
  christmasAllowancePercent: number;
  monthsWorkedCurrentYearChristmas: number;
  manualCompensationEnabled: boolean;
  manualCompensationAmount: number;
  otherCredits: FinalSettlementCreditItem[];
  totalGross: number;
  status?: 'draft' | 'archived';
  approvalStatus?: SensitiveApprovalStatus;
  submittedForApprovalByName?: string;
  submittedForApprovalByEmail?: string;
  submittedForApprovalAtIso?: string;
  approvedByName?: string;
  approvedByEmail?: string;
  approvedAtIso?: string;
  approvalNote?: string;
  createdByName: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type HrDocumentCategory =
  | 'comunicacao'
  | 'declaracoes'
  | 'contratual'
  | 'carreira'
  | 'disciplinar_rh';

export type HrDocumentType =
  | 'comunicado'
  | 'circular'
  | 'declaracao_trabalho'
  | 'certificado_trabalho'
  | 'declaracao_rendimento'
  | 'guia_ferias'
  | 'transferencia'
  | 'promocao'
  | 'adenda_contrato'
  | 'contrato_trabalho'
  | 'proposta_trabalho'
  | 'ficha_trabalhador'
  | 'auto_abandono'
  | 'declaracao_bancaria'
  | 'declaracao_visto'
  | 'aceitacao_demissao'
  | 'termo_equipamento'
  | 'acordo_confidencialidade'
  | 'acordo_mutuo_cessacao'
  | 'guia_marcha'
  | 'oficio'
  | 'memorando'
  | 'informacao_servico'
  | 'declaracao_antiguidade'
  | 'alteracao_horario'
  | 'notificacao_ausencia'
  | 'relatorio_avaliacao'
  | 'parecer_rh'
  | 'requisicao'
  | 'despacho_administrativo'
  | 'pedido_esclarecimento'
  | 'comunicacao_arquivamento';

export type HrDocumentStatus = 'Rascunho' | 'Emitido' | 'Assinado' | 'Arquivado';

export interface HrDocumentRecord {
  id: string;
  ownerId: string;
  code: string;
  docType: HrDocumentType;
  docCategory: HrDocumentCategory;
  title: string;
  employeeId: string;
  employeeName: string;
  employeeMec: string;
  employeeRole: string;
  employeeDepartment: string;
  issueDate: string;
  recipientName: string;
  content: string;
  status: HrDocumentStatus;
  approvalStatus?: SensitiveApprovalStatus;
  submittedForApprovalByName?: string;
  submittedForApprovalByEmail?: string;
  submittedForApprovalAtIso?: string;
  approvedByName?: string;
  approvedByEmail?: string;
  approvedAtIso?: string;
  approvalNote?: string;
  createdByName: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkspaceOwnerRecord {
  id: string; // ownerId
  ownerId: string;
  ownerEmail: string;
  companyName: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkspaceIdentityRecord {
  id: string; // safeEmailKey(email)
  email: string;
  canonicalOwnerId: string;
  linkedUids: string[];
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface PlatformOwnerDoc {
  id: string; // 'platform_owner'
  ownerUid: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type PlatformAdminRole = 'owner' | 'admin' | 'financeiro' | 'comercial' | 'suporte';

export type AdminBackofficeTab =
  | 'clients'
  | 'plans'
  | 'invoices'
  | 'payments'
  | 'financial_reports'
  | 'capacity'
  | 'automations'
  | 'campaigns'
  | 'support'
  | 'audit'
  | 'settings';

export interface PlatformAdminMember {
  id: string; // safeEmailKey(email)
  email: string;
  name: string;
  role: PlatformAdminRole;
  adminLevel?: AdminHierarchyLevel;
  allowedAdminTabs?: AdminBackofficeTab[];
  active: boolean;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type ClientSubscriptionStatus = 'trial' | 'active' | 'expired' | 'blocked';
export type BillingCurrency = 'AOA' | 'USD' | 'EUR';
export type PaymentMethodKind =
  | 'paypay'
  | 'multicaixa_express'
  | 'referencia_bancaria'
  | 'transferencia_iban'
  | 'manual';
export type PaymentTransactionStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type EmailCampaignAudience = 'all' | 'active' | 'expiring_5d' | 'expired_blocked' | 'custom';
export type EmailCampaignStatus = 'draft' | 'sent' | 'partial';

export interface ClientSubscription {
  id: string; // deterministic safeEmailKey(email)
  uid: string;
  email: string;
  clientName: string;
  companyName: string;
  phone: string;
  planId: string;
  planName: string;
  status: ClientSubscriptionStatus;
  startsAt: string; // YYYY-MM-DD
  expiresAt: string; // YYYY-MM-DD
  expiresAtTs?: Timestamp | unknown;
  priceAmount: number;
  currency: BillingCurrency;
  autoRenew: boolean;
  paymentMethod: PaymentMethodKind;
  selfRegistered: boolean;
  blockReason: string;
  notes: string;
  notified5DaysForExpiryDate: string; // YYYY-MM-DD of expiry date already notified at D-5
  notifiedExpiryDayForExpiryDate: string; // YYYY-MM-DD of expiry date already notified at D-0
  lastNotifiedAtIso: string;
  usageEmployees?: number;
  usageWorkerPortals?: number;
  usageProcesses?: number;
  usageWarnings?: number;
  usageHrDocuments?: number;
  usageUpdatedAtIso?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  priceAmount: number;
  currency: BillingCurrency;
  durationDays: number;
  maxEmployees: number;
  paypayProductCode: string;
  features: string[];
  allowedMenus?: ClientMenuId[];
  allowedAiEngines?: PlanAiEngineId[];
  allowLexinaChatbot?: boolean;
  active: boolean;
  highlight: boolean;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface PaymentTransaction {
  id: string;
  clientKey: string;
  clientEmail: string;
  clientName: string;
  companyName: string;
  planId: string;
  planName: string;
  amount: number;
  currency: BillingCurrency;
  paymentMethod: PaymentMethodKind;
  status: PaymentTransactionStatus;
  reference: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  paidAtIso: string;
  notes: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface EmailCampaign {
  id: string;
  title: string;
  subject: string;
  bodyText: string;
  audience: EmailCampaignAudience;
  customRecipientEmails: string[];
  status: EmailCampaignStatus;
  sentCount: number;
  failedCount: number;
  lastSentAtIso: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface AdminEmailLog {
  id: string;
  kind: 'expiry_5d' | 'expiry_day' | 'campaign' | 'manual_notice' | 'validation_test';
  recipientEmail: string;
  recipientName: string;
  senderEmail?: string;
  subject: string;
  status: 'sent' | 'failed';
  provider: 'gmail' | 'gmail_smtp';
  errorMessage: string;
  relatedClientKey: string;
  relatedCampaignId: string;
  sentAtIso: string;
  createdAt?: Timestamp | unknown;
}

export interface PlatformBillingPublicConfig {
  id: string; // 'billing_public'
  platformDomain: string;
  supportEmail: string;
  supportPhone: string;
  supportWhatsApp: string;
  defaultTrialDays: number;
  gracePeriodDays: number;
  autoBlockExpired: boolean;
  paypayEnabled: boolean;
  paypayPhone: string;
  paypayMerchantName: string;
  paypayMerchantId: string;
  multicaixaEnabled: boolean;
  bankTransferEnabled: boolean;
  multicaixaPhone: string;
  bankName: string;
  bankIban: string;
  bankAccountHolder: string;
  paymentInstructions: string;
  issuerCompanyName?: string;
  issuerNif?: string;
  issuerAddress?: string;
  issuerCity?: string;
  issuerPhone?: string;
  issuerEmail?: string;
  invoiceSeries?: string;
  defaultVatRate?: number;
  invoiceFooterNote?: string;
  updatedAt?: Timestamp | unknown;
}

export interface PlatformAdminSettings {
  id: string; // 'admin_settings'
  autoNotify5Days: boolean;
  autoNotifyExpiryDay: boolean;
  senderName: string;
  correspondenceEmail?: string;
  correspondenceEmailValidated?: boolean;
  correspondenceEmailValidatedAtIso?: string;
  correspondenceEmailValidationChannel?: 'gmail_smtp' | 'gmail_oauth' | 'dns_mx' | '';
  correspondenceEmailValidatedBy?: string;
  expiry5DaysSubject: string;
  expiry5DaysBody: string;
  expiryDaySubject: string;
  expiryDayBody: string;
  issuerCompanyName?: string;
  issuerNif?: string;
  issuerAddress?: string;
  issuerCity?: string;
  issuerPhone?: string;
  issuerEmail?: string;
  invoiceSeries?: string;
  nextInvoiceNumber?: number;
  defaultVatRate?: number;
  defaultWithholdingRate?: number;
  gatewayFeePercent?: number;
  usdToAoaRate?: number;
  eurToAoaRate?: number;
  invoiceFooterNote?: string;
  externalPushEnabled?: boolean;
  updatedAt?: Timestamp | unknown;
}

export type AdminInvoiceStatus = 'emitida' | 'paga' | 'vencida' | 'anulada';

export type AdhesionOrderStatus =
  | 'aguardando_comprovativo'
  | 'comprovativo_enviado'
  | 'aprovado'
  | 'rejeitado';

export interface AdminInvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
}

export interface AdminInvoice {
  id: string;
  invoiceNumber: string;
  series: string;
  clientKey: string;
  clientEmail: string;
  clientName: string;
  companyName: string;
  clientNif: string;
  clientAddress: string;
  planId: string;
  planName: string;
  planDurationDays?: number;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  currency: BillingCurrency;
  items: AdminInvoiceItem[];
  subtotal: number;
  discountTotal: number;
  taxRate: number;
  taxAmount: number;
  withholdingRate: number;
  withholdingAmount: number;
  totalGross: number;
  totalNetReceivable: number;
  paymentMethod: PaymentMethodKind;
  status: AdminInvoiceStatus;
  paidAtIso: string;
  paymentReference: string;
  linkedTransactionId: string;
  notes: string;
  issuerName: string;
  issuerNif: string;
  issuerAddress: string;
  issuerIban: string;
  documentType?: 'FT' | 'NC'; // FT = Factura, NC = Nota de Crédito
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  creditReason?: string;
  origin?: 'admin' | 'client_checkout';
  adhesionStatus?: AdhesionOrderStatus;
  paymentProofDataUrl?: string;
  paymentProofFileName?: string;
  paymentProofMime?: string;
  paymentProofNote?: string;
  paymentProofSubmittedAtIso?: string;
  downloadUnlocked?: boolean;
  downloadUnlockedAtIso?: string;
  downloadUnlockedByEmail?: string;
  planApprovedAtIso?: string;
  planApprovedByEmail?: string;
  rejectionReason?: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type AdminExpenseCategory =
  | 'infra_firebase'
  | 'gateway_fees'
  | 'taxes'
  | 'marketing'
  | 'operations'
  | 'other';

export interface AdminExpense {
  id: string;
  title: string;
  category: AdminExpenseCategory;
  expenseDate: string; // YYYY-MM-DD
  amount: number;
  currency: BillingCurrency;
  vendor: string;
  reference: string;
  notes: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type PlatformInfraTierId =
  | 'spark_pilot'
  | 'blaze_growth'
  | 'blaze_scale'
  | 'enterprise_national';

export type PlatformAiBillingPolicy =
  | 'native_or_client_key'
  | 'shared_pro_only'
  | 'shared_all';

export interface PlatformInfraConfig {
  id: string; // 'infra_plan'
  activeTier: PlatformInfraTierId;
  aiBillingPolicy: PlatformAiBillingPolicy;
  monthlyBudgetAlertUsd: number;
  clientsPageSize: number;
  employeesBatchSize: number;
  targetMaxClients: number;
  targetMaxEmployeesPerClient: number;
  notes: string;
  updatedByEmail: string;
  updatedAt?: Timestamp | unknown;
}

export type LegislationSourceType = 'attachment' | 'link' | 'text';

export interface LegislationSource {
  id: string;
  ownerId: string;
  title: string;
  diplomaRef: string;
  sourceType: LegislationSourceType;
  url: string;
  fileName: string;
  fileMime: string;
  contentText: string;
  active: boolean;
  uploadedByName: string;
  uploadedByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface UserSecuritySettings {
  id: string;
  ownerId: string;
  email: string;
  twoFactorEmailEnabled: boolean;
  updatedAt?: Timestamp | unknown;
}

export function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function safeEmailKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function generateSecureSignToken(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const bytes = new Uint8Array(36);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let token = '';
  for (let i = 0; i < bytes.length; i++) {
    token += alphabet[bytes[i] % alphabet.length];
  }
  return token;
}

export const MARITAL_STATUSES: MaritalStatus[] = [
  'Solteiro(a)',
  'Casado(a)',
  'Divorciado(a)',
  'Viúvo(a)',
  'União de Facto',
];

export const CONTRACT_TYPES: ContractType[] = [
  'Tempo Indeterminado',
  'Tempo Determinado',
  'Estágio',
  'Comissão de Serviço',
];

export const EMPLOYEE_STATUSES: EmployeeStatus[] = ['Ativo', 'Suspenso', 'Cessado'];
export const WARNING_SEVERITIES: WarningSeverity[] = ['Leve', 'Moderada', 'Grave'];
export const WARNING_STATUSES: WarningStatus[] = [
  'Rascunho',
  'Emitida',
  'Assinada',
  'Arquivada',
  'Cancelada',
  'Anulada',
];
export const PD_STATUSES: PdStatus[] = [
  'Em Curso',
  'Suspenso',
  'Concluído',
  'Arquivado',
  'Cancelado',
  'Anulado',
];
export const FOLLOWUP_ENTRY_TYPES: FollowUpEntryType[] = [
  'Atribuição',
  'Acompanhamento',
  'Diligência',
  'Cobrança',
  'Conclusão',
];
export const FOLLOWUP_PRIORITIES: FollowUpPriority[] = ['Normal', 'Alta', 'Urgente'];
export const FOLLOWUP_STATUSES: FollowUpStatus[] = ['Pendente', 'Em Andamento', 'Concluído'];

// ---------------------------------------------------------------------------
// Worker Portal & HR Service Desk Types
// ---------------------------------------------------------------------------

export type WorkerRequestType =
  | 'recibo_vencimento'
  | 'declaracao_trabalho'
  | 'declaracao_rendimentos'
  | 'declaracao_bancaria'
  | 'declaracao_visto'
  | 'guia_ferias'
  | 'certificado_trabalho'
  | 'justificacao_falta'
  | 'actualizacao_dados'
  | 'pedido_transferencia'
  | 'outro';

export type WorkerRequestStatus =
  | 'pendente'
  | 'em_tratamento'
  | 'concluido'
  | 'recusado'
  | 'cancelado';

export type WorkerDeliveryCategory =
  | 'advertencia'
  | 'despacho_abertura'
  | 'convocatoria'
  | 'acta_entrevista'
  | 'decisao_disciplinar'
  | 'processo_disciplinar'
  | 'declaracao'
  | 'recibo'
  | 'guia_ferias'
  | 'contrato'
  | 'fecho_contas'
  | 'comunicado'
  | 'outro';

export const CONTENCIOSO_DELIVERY_CATEGORIES: readonly WorkerDeliveryCategory[] = [
  'advertencia',
  'despacho_abertura',
  'convocatoria',
  'acta_entrevista',
  'decisao_disciplinar',
  'processo_disciplinar',
] as const;

export function isContenciosoDeliveryCategory(category: WorkerDeliveryCategory): boolean {
  return CONTENCIOSO_DELIVERY_CATEGORIES.includes(category);
}

export type WorkerDeliveryStatus = 'enviado' | 'lido' | 'confirmado';

export type WorkerPersonalDocCategory =
  | 'bi'
  | 'nif'
  | 'inss'
  | 'atestado_medico'
  | 'justificativo'
  | 'habilitacoes'
  | 'comprovativo_morada'
  | 'iban'
  | 'outro';

export type WorkerPersonalDocStatus = 'pendente' | 'validado' | 'rejeitado';

export type WorkerVitrinaCategory =
  | 'comunicado'
  | 'circular'
  | 'aviso'
  | 'beneficio'
  | 'evento';

export interface WorkerPendingProfileUpdate {
  phone: string;
  email: string;
  address: string;
  maritalStatus: MaritalStatus;
  emergencyContact: string;
  note: string;
  requestedAtIso: string;
}

export interface WorkerCredentialRecord {
  id: string; // 64-char hex PBKDF2-SHA256 hash
  ownerId: string;
  employeeId: string;
  portalKey: string;
  vitrinaKey: string;
  mecNumber: string;
  active: boolean;
  mustChangePassword: boolean;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerPortalProfile {
  id: string; // == portalKey (48-char random capability key)
  ownerId: string;
  employeeId: string;
  portalKey: string;
  vitrinaKey: string;
  currentCredentialHash: string;
  companyName: string;
  companyNif: string;
  companyCity: string;
  companyLogoUrl: string;
  mecNumber: string;
  fullName: string;
  role: string;
  department: string;
  category: string;
  admissionDate: string;
  contractType: ContractType;
  workLocation: string;
  email: string;
  phone: string;
  address: string;
  maritalStatus: MaritalStatus;
  emergencyContact: string;
  status: EmployeeStatus;
  active: boolean;
  mustChangePassword: boolean;
  isTeamManager?: boolean;
  isAdminWorker?: boolean;
  supervisorId?: string;
  supervisorName?: string;
  pendingProfileUpdate: WorkerPendingProfileUpdate | null;
  lastLoginAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerTeamMemberRef {
  id: string; // == employeeId
  ownerId: string;
  managerEmployeeId: string;
  managerPortalKey: string;
  employeeId: string;
  portalKey: string; // '' when portal is not provisioned yet
  fullName: string;
  mecNumber: string;
  role: string;
  department: string;
  email: string;
  status: EmployeeStatus;
  portalActive: boolean;
  hasSalesTarget?: boolean;
  salesTargetCurrency?: string;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerRequestRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  portalKey: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  employeeRole: string;
  requestType: WorkerRequestType;
  subject: string;
  details: string;
  referencePeriod: string;
  status: WorkerRequestStatus;
  hrResponseNote: string;
  handledByName: string;
  handledByEmail: string;
  handledAtIso: string;
  responseDeliveryId: string;
  editedAtIso?: string;
  archived?: boolean;
  archivedAtIso?: string;
  deletedAtIso?: string;
  deletedByName?: string;
  deletedByEmail?: string;
  deletedByRole?: 'hr' | 'team_manager';
  deletionReason?: string;
  createdAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerDeliveryRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  portalKey: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  category: WorkerDeliveryCategory;
  title: string;
  documentCode: string;
  summary: string;
  documentContent: string;
  attachmentName: string;
  attachmentMime: string;
  attachmentDataUrl: string;
  sourceType: 'manual' | 'warning' | 'disciplinary' | 'hr_document' | 'settlement' | 'request_reply' | 'other';
  sourceId: string;
  relatedRequestId: string;
  requiresAcknowledgement: boolean;
  status: WorkerDeliveryStatus;
  sentByName: string;
  sentByEmail: string;
  sentAtIso: string;
  readAtIso: string;
  acknowledgedAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerPersonalDocRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  portalKey: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  category: WorkerPersonalDocCategory;
  title: string;
  notes: string;
  fileName: string;
  fileMime: string;
  fileDataUrl: string;
  fileSizeBytes: number;
  status: WorkerPersonalDocStatus;
  reviewNote: string;
  reviewedByName: string;
  reviewedAtIso: string;
  uploadedAtIso: string;
  archived?: boolean;
  archivedAtIso?: string;
  forwardedToEmployeeFile?: boolean;
  forwardedAttachmentId?: string;
  forwardedAtIso?: string;
  forwardedByName?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerVitrinaNotice {
  id: string;
  ownerId: string;
  vitrinaKey: string;
  category: WorkerVitrinaCategory;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  authorName: string;
  authorEmail: string;
  publishedAtIso: string;
  expiresAtIso: string;
  sourceHrDocId: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentUrl?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const WORKER_REQUEST_TYPE_CATALOG: Array<{
  id: WorkerRequestType;
  label: string;
  hint: string;
  needsPeriod?: boolean;
}> = [
  {
    id: 'recibo_vencimento',
    label: 'Recibo de Vencimento',
    hint: 'Solicitar 2.ª via ou recibo salarial de um ou mais meses',
    needsPeriod: true,
  },
  {
    id: 'declaracao_trabalho',
    label: 'Declaração de Trabalho',
    hint: 'Comprovativo oficial de vínculo laboral activo',
  },
  {
    id: 'declaracao_rendimentos',
    label: 'Declaração de Rendimentos',
    hint: 'Comprovativo salarial para crédito, renda ou entidades públicas',
  },
  {
    id: 'declaracao_bancaria',
    label: 'Declaração Bancária',
    hint: 'Declaração dirigida a banco para abertura de conta ou crédito',
  },
  {
    id: 'declaracao_visto',
    label: 'Declaração para Visto / Viagem',
    hint: 'Comprovativo para pedido de visto ou deslocação internacional',
    needsPeriod: true,
  },
  {
    id: 'guia_ferias',
    label: 'Guia de Férias',
    hint: 'Pedido formal de gozo de férias anuais e respectiva guia',
    needsPeriod: true,
  },
  {
    id: 'certificado_trabalho',
    label: 'Certificado de Trabalho',
    hint: 'Certificado formal de antiguidade e funções desempenhadas',
  },
  {
    id: 'justificacao_falta',
    label: 'Justificação de Falta / Licença',
    hint: 'Comunicação de ausência justificada, licença ou dispensa',
    needsPeriod: true,
  },
  {
    id: 'actualizacao_dados',
    label: 'Actualização de Dados',
    hint: 'Pedido de correcção de dados contratuais ou fiscais',
  },
  {
    id: 'pedido_transferencia',
    label: 'Pedido de Transferência',
    hint: 'Solicitar transferência de departamento, unidade ou local de trabalho',
    needsPeriod: true,
  },
  {
    id: 'outro',
    label: 'Outra Solicitação',
    hint: 'Qualquer outro pedido dirigido aos Recursos Humanos',
  },
];

export const WORKER_DELIVERY_CATEGORY_LABELS: Record<WorkerDeliveryCategory, string> = {
  advertencia: 'Advertência Escrita',
  despacho_abertura: 'Despacho de Abertura',
  convocatoria: 'Convocatória Disciplinar',
  acta_entrevista: 'Acta de Entrevista',
  decisao_disciplinar: 'Comunicado de Decisão',
  processo_disciplinar: 'Processo Disciplinar',
  declaracao: 'Declaração Oficial',
  recibo: 'Recibo de Vencimento',
  guia_ferias: 'Guia de Férias',
  contrato: 'Contrato / Adenda',
  fecho_contas: 'Fecho de Contas',
  comunicado: 'Comunicado Individual',
  outro: 'Outro Documento',
};

export const WORKER_PERSONAL_DOC_CATEGORY_LABELS: Record<WorkerPersonalDocCategory, string> = {
  bi: 'Bilhete de Identidade (BI)',
  nif: 'Cartão de Contribuinte (NIF)',
  inss: 'Cartão de Segurança Social (INSS)',
  atestado_medico: 'Atestado Médico / Baixa',
  justificativo: 'Comprovativo / Justificativo',
  habilitacoes: 'Certificado de Habilitações',
  comprovativo_morada: 'Comprovativo de Morada',
  iban: 'Comprovativo de IBAN',
  outro: 'Outro Documento Pessoal',
};

export const WORKER_VITRINA_CATEGORY_LABELS: Record<WorkerVitrinaCategory, string> = {
  comunicado: 'Comunicado Oficial',
  circular: 'Circular Interna',
  aviso: 'Aviso Geral',
  beneficio: 'Benefício / Bem-Estar',
  evento: 'Evento / Formação',
};

// ---------------------------------------------------------------------------
// Worker Portal Activities (Laborais & Extra-Laborais) + RSVPs
// ---------------------------------------------------------------------------

export type WorkerActivityKind = 'laboral' | 'extra_laboral';

export type WorkerActivityCategory =
  | 'formacao'
  | 'reuniao'
  | 'seguranca_hst'
  | 'integracao'
  | 'team_building'
  | 'desporto_saude'
  | 'convivio'
  | 'voluntariado'
  | 'outro';

export type WorkerActivityStatus = 'agendada' | 'concluida' | 'cancelada';

export type WorkerActivityRsvpResponse = 'confirmado' | 'talvez' | 'recusado';

export interface WorkerActivityRecord {
  id: string;
  ownerId: string;
  vitrinaKey: string;
  kind: WorkerActivityKind;
  category: WorkerActivityCategory;
  title: string;
  description: string;
  dateIso: string; // YYYY-MM-DD
  endDateIso: string; // '' or YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // '' or HH:MM
  location: string;
  organizer: string;
  targetDepartment: string; // '' = Toda a Empresa
  mandatory: boolean;
  requiresRsvp: boolean;
  maxParticipants: number; // 0 = ilimitado
  status: WorkerActivityStatus;
  published: boolean;
  createdByName: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerActivityRsvpRecord {
  id: string; // activityId in workerPortals; `${activityId}__${employeeId}` in hrPortalEvents
  ownerId: string;
  vitrinaKey: string;
  activityId: string;
  activityTitle: string;
  activityDateIso: string;
  employeeId: string;
  portalKey: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  response: WorkerActivityRsvpResponse;
  note: string;
  respondedAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const WORKER_ACTIVITY_KIND_LABELS: Record<WorkerActivityKind, string> = {
  laboral: 'Actividade Laboral',
  extra_laboral: 'Actividade Extra-Laboral',
};

export const WORKER_ACTIVITY_CATEGORY_LABELS: Record<WorkerActivityCategory, string> = {
  formacao: 'Formação / Workshop',
  reuniao: 'Reunião / Assembleia',
  seguranca_hst: 'Segurança e Saúde (HST)',
  integracao: 'Integração / Onboarding',
  team_building: 'Team Building',
  desporto_saude: 'Desporto & Bem-Estar',
  convivio: 'Convívio / Celebração',
  voluntariado: 'Acção Social / Voluntariado',
  outro: 'Outra Actividade',
};

export const WORKER_ACTIVITY_STATUS_LABELS: Record<WorkerActivityStatus, string> = {
  agendada: 'Agendada',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

export const WORKER_ACTIVITY_RSVP_LABELS: Record<WorkerActivityRsvpResponse, string> = {
  confirmado: 'Presença Confirmada',
  talvez: 'Talvez / A Confirmar',
  recusado: 'Não Poderei Ir',
};

// ---------------------------------------------------------------------------
// Worker Portal Suggestions & Complaints (Sugestões e Reclamações)
// ---------------------------------------------------------------------------

export type WorkerFeedbackKind = 'sugestao' | 'reclamacao' | 'elogio' | 'denuncia';

export type WorkerFeedbackCategory =
  | 'ambiente_trabalho'
  | 'condicoes_seguranca'
  | 'lideranca_gestao'
  | 'remuneracao_beneficios'
  | 'processos_ferramentas'
  | 'formacao_carreira'
  | 'etica_conduta'
  | 'outro';

export type WorkerFeedbackPriority = 'normal' | 'alta' | 'urgente';

export type WorkerFeedbackStatus =
  | 'recebida'
  | 'em_analise'
  | 'respondida'
  | 'implementada'
  | 'arquivada';

export interface WorkerFeedbackRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  portalKey: string;
  employeeName: string; // 'Anónimo' when anonymous === true
  employeeMec: string; // 'ANÓNIMO' when anonymous === true
  employeeDepartment: string;
  kind: WorkerFeedbackKind;
  category: WorkerFeedbackCategory;
  subject: string;
  message: string;
  anonymous: boolean;
  priority: WorkerFeedbackPriority;
  status: WorkerFeedbackStatus;
  hrResponse: string;
  handledByName: string;
  handledByEmail: string;
  handledAtIso: string;
  archived?: boolean;
  archivedAtIso?: string;
  deletedAtIso?: string;
  deletedByName?: string;
  deletedByEmail?: string;
  deletedByRole?: 'hr' | 'team_manager';
  deletionReason?: string;
  createdAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const WORKER_FEEDBACK_KIND_LABELS: Record<WorkerFeedbackKind, string> = {
  sugestao: 'Sugestão de Melhoria',
  reclamacao: 'Reclamação',
  elogio: 'Elogio / Reconhecimento',
  denuncia: 'Reporte / Ética',
};

export const WORKER_FEEDBACK_CATEGORY_LABELS: Record<WorkerFeedbackCategory, string> = {
  ambiente_trabalho: 'Ambiente de Trabalho',
  condicoes_seguranca: 'Condições & Segurança (HST)',
  lideranca_gestao: 'Liderança & Gestão',
  remuneracao_beneficios: 'Remuneração & Benefícios',
  processos_ferramentas: 'Processos & Ferramentas',
  formacao_carreira: 'Formação & Carreira',
  etica_conduta: 'Ética & Conduta',
  outro: 'Outro Assunto',
};

export const WORKER_FEEDBACK_STATUS_LABELS: Record<WorkerFeedbackStatus, string> = {
  recebida: 'Recebida',
  em_analise: 'Em Análise',
  respondida: 'Respondida',
  implementada: 'Implementada',
  arquivada: 'Arquivada',
};

// ---------------------------------------------------------------------------
// Worker Portal Corporate Mural (Posts, Rich Media, Reactions & Comments)
// ---------------------------------------------------------------------------

export type WorkerMuralCategory =
  | 'novidade'
  | 'cultura'
  | 'reconhecimento'
  | 'evento'
  | 'multimedia'
  | 'comunicado';

export type WorkerMuralMediaKind = 'image' | 'gif' | 'video' | 'link' | 'file';

export interface WorkerMuralMediaItem {
  id: string;
  kind: WorkerMuralMediaKind;
  url: string; // Safe https:// URL or validated data: URL (image/gif/video/pdf)
  fileName: string;
  mimeType: string;
  caption: string;
}

export interface WorkerMuralPost {
  id: string;
  ownerId: string;
  vitrinaKey: string;
  category: WorkerMuralCategory;
  title: string;
  body: string;
  mediaItems: WorkerMuralMediaItem[];
  allowReactions: boolean; // Company decides per-post whether Likes/Dislikes are active
  allowComments: boolean; // Company decides per-post whether comments are active
  pinned: boolean;
  published: boolean;
  targetDepartment: string; // '' = all departments
  publishedAtIso: string;
  publishedByName: string;
  publishedByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type WorkerMuralReactionType = 'like' | 'dislike';

export interface WorkerMuralReaction {
  id: string; // `${postId}__${employeeId}`
  ownerId: string;
  vitrinaKey: string;
  postId: string;
  employeeId: string;
  portalKey: string;
  employeeName: string;
  employeeMec: string;
  reaction: WorkerMuralReactionType;
  reactedAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerMuralComment {
  id: string;
  ownerId: string;
  vitrinaKey: string;
  postId: string;
  authorType: 'worker' | 'hr';
  authorId: string; // employeeId for worker, ownerId/uid for HR
  authorName: string;
  authorRole: string;
  employeeMec: string;
  portalKey: string; // '' for HR
  body: string;
  createdAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const WORKER_MURAL_CATEGORY_LABELS: Record<WorkerMuralCategory, string> = {
  novidade: 'Novidades',
  cultura: 'Cultura & Equipa',
  reconhecimento: 'Reconhecimento',
  evento: 'Eventos & Destaques',
  multimedia: 'Multimédia',
  comunicado: 'Comunicado Geral',
};

// ---------------------------------------------------------------------------
// Worker Portal Shared Settings (Theme Sync + Worker Lexina Chatbot Config)
// Stored at vitrinaPortals/{vitrinaKey}/settings/portalConfig
// ---------------------------------------------------------------------------

export type WorkerLexinaTopicId =
  | 'portal_ajuda'
  | 'direitos_lgt'
  | 'ferias_faltas'
  | 'recibos_declaracoes'
  | 'actividades_mural'
  | 'gamificacao_merito'
  | 'politicas_internas';

export const WORKER_LEXINA_TOPIC_LABELS: Record<WorkerLexinaTopicId, string> = {
  portal_ajuda: 'Guia de utilização do Portal do Trabalhador',
  direitos_lgt: 'Direitos e deveres gerais (Legislação Laboral)',
  ferias_faltas: 'Férias, faltas e justificativos',
  recibos_declaracoes: 'Solicitações de recibos, declarações e documentos',
  actividades_mural: 'Actividades da empresa e Mural corporativo',
  gamificacao_merito: 'Política e processo de gamificação, estrelas e mérito',
  politicas_internas: 'Regras e políticas internas definidas pela empresa',
};

export interface WorkerPortalConfig {
  id?: string; // 'portalConfig'
  ownerId: string;
  vitrinaKey: string;
  // Company Palette & Seasonal Theme synced to Worker Portal
  themeMode: 'light' | 'dark';
  themeAccent: 'blue' | 'red' | 'amber' | 'emerald' | 'violet';
  themeSeasonalAuto: boolean;
  // Worker Lexina Chatbot Controls (100% owned by Company)
  lexinaEnabled: boolean;
  lexinaEngineMode: 'gemini' | 'app_native';
  lexinaResponseStyle: 'human' | 'legal' | 'executive';
  lexinaAllowWebSearch: boolean;
  lexinaAllowWorkerContext: boolean;
  lexinaWelcomeMessage: string;
  lexinaCustomInstructions: string;
  lexinaAllowedTopics: WorkerLexinaTopicId[];
  lexinaBlockedTopics: string;
  lexinaAvatarUrl: string;
  // Gamification & Merit Ranking Visibility Controls (Company-owned)
  gamificationEnabled?: boolean;
  gamificationShowLeaderboard?: boolean;
  // Synchronized Company Branding from Definições (used for A4 PDF export & preview in Worker Portal)
  companyName?: string;
  companyNif?: string;
  companyAddress?: string;
  companyCity?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  companyLegalRepresentative?: string;
  companyLegalRepresentativeRole?: string;
  companyLogoUrl?: string;
  companySignatureUrl?: string;
  companyStampUrl?: string;
  companyStampText?: string;
  updatedAt?: Timestamp | unknown;
}

// ---------------------------------------------------------------------------
// Interlinked Worker Gamification & Disciplinary Merit System
// - Private full breakdown: workerPortals/{portalKey}/gamification/current
// - Public sanitized merit leaderboard: vitrinaPortals/{vitrinaKey}/leaderboard/{employeeId}
// ---------------------------------------------------------------------------

export type WorkerGamificationTier =
  | 'diamante'
  | 'ouro'
  | 'prata'
  | 'bronze'
  | 'acompanhamento';

export type WorkerGamificationBadgeId =
  | 'conduta_exemplar'
  | 'ficha_limpa'
  | 'participacao_activa'
  | 'voz_construtiva'
  | 'presenca_comprometida'
  | 'documentacao_em_dia'
  | 'comunicacao_diligente'
  | 'executor_exemplar'
  | 'resposta_relampago'
  | 'pontualidade_tarefas'
  | 'pontualidade_exemplar'
  | 'assiduidade_exemplar'
  | 'meta_alcancada'
  | 'meta_superada';

export interface WorkerGamificationProfile {
  id?: string; // 'current'
  ownerId: string;
  employeeId: string;
  portalKey: string;
  vitrinaKey: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  employeeRole: string;
  totalScore: number; // 0..100
  stars: number; // 1.0..5.0 (1 decimal place)
  tier: WorkerGamificationTier;
  rankPosition: number; // 1..N (0 when not ranked)
  totalRankedWorkers: number;
  // Pillar 1: Conduta, Assiduidade & Registo Disciplinar (0..65)
  disciplineScore: number;
  disciplineBasePoints: number;
  warningsLightCount: number;
  warningsModerateCount: number;
  warningsGraveCount: number;
  warningsTotalCount: number;
  warningsPenalty: number;
  processesActiveCount: number;
  processesConcludedCount: number;
  processesTotalCount: number;
  processesPenalty: number;
  cleanRecordBonus: number;
  // Assiduidade & Pontualidade (impacto em conduta laboral)
  tardinessCount?: number;
  tardinessUnjustifiedCount?: number;
  absencesCount?: number;
  absencesUnjustifiedCount?: number;
  attendanceBonus?: number;
  attendancePenalty?: number;
  // Pillar 2: Interacção, Tarefas & Metas de Venda (0..35)
  interactionScore: number;
  muralReactionsCount: number;
  muralCommentsCount: number;
  activitiesConfirmedCount: number;
  feedbackSubmittedCount: number;
  feedbackImplementedCount: number;
  personalDocsValidatedCount: number;
  deliveriesConfirmedCount: number;
  portalActivatedBonus: number;
  // Task Execution & Evaluation Performance (optional for backward compatibility)
  tasksScore?: number; // 0..22
  tasksPenalty?: number; // 0..10
  tasksAssignedCount?: number;
  tasksAcceptedOnTimeCount?: number;
  tasksFastResponseCount?: number;
  tasksLateResponseCount?: number;
  tasksCompletedCount?: number;
  tasksCompletedOnTimeCount?: number;
  tasksOverdueCount?: number;
  tasksEvaluatedCount?: number;
  tasksAvgRating?: number; // 0..5
  // Sales Targets & Periodic Evaluation
  salesTargetEnabled?: boolean;
  salesTargetsTotal?: number;
  salesTargetsAchieved?: number;
  salesTargetsExceeded?: number;
  salesTargetsMissed?: number;
  salesScore?: number; // 0..16
  salesPenalty?: number; // 0..8
  // Guidance for motivation & next tier progression
  nextTierLabel?: string;
  pointsToNextTier?: number;
  improvementTip?: string;
  // Merit Badges & Qualitative Classification Note
  badges: WorkerGamificationBadgeId[];
  statusNote: string;
  fingerprint: string;
  computedAtIso: string;
  updatedAt?: Timestamp | unknown;
}

export interface WorkerLeaderboardEntry {
  id?: string; // employeeId
  ownerId: string;
  vitrinaKey: string;
  employeeId: string;
  employeeName: string;
  employeeDepartment: string;
  employeeRole: string;
  totalScore: number;
  stars: number;
  tier: WorkerGamificationTier;
  rankPosition: number;
  badges: WorkerGamificationBadgeId[];
  interactionScore: number;
  computedAtIso: string;
  updatedAt?: Timestamp | unknown;
}

// ---------------------------------------------------------------------------
// SaaS Supplier Backoffice: Immutable Audit Logs & Client Support Tickets
// ---------------------------------------------------------------------------

export type AdminAuditCategory =
  | 'clientes'
  | 'planos'
  | 'facturacao'
  | 'pagamentos'
  | 'suporte'
  | 'equipa'
  | 'configuracoes'
  | 'comunicacao';

export type AdminAuditSeverity = 'info' | 'warning' | 'critical';

export type AdminAuditAction =
  | 'client_created'
  | 'client_updated'
  | 'client_blocked'
  | 'client_unblocked'
  | 'client_deleted'
  | 'plan_saved'
  | 'plan_deleted'
  | 'payment_recorded'
  | 'payment_approved'
  | 'payment_refunded'
  | 'invoice_created'
  | 'invoice_paid'
  | 'invoice_annulled'
  | 'credit_note_issued'
  | 'adhesion_approved'
  | 'adhesion_rejected'
  | 'invoice_download_released'
  | 'invoice_download_locked'
  | 'expense_saved'
  | 'support_replied'
  | 'support_closed'
  | 'admin_member_saved'
  | 'admin_member_removed'
  | 'settings_updated'
  | 'campaign_sent';

export interface AdminAuditLog {
  id: string;
  action: AdminAuditAction;
  category: AdminAuditCategory;
  severity: AdminAuditSeverity;
  targetType: string;
  targetId: string;
  targetLabel: string;
  summary: string;
  details: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  createdAtIso: string;
  createdAt?: Timestamp | unknown;
}

export type SupportTicketCategory =
  | 'tecnico'
  | 'facturacao'
  | 'plano_acesso'
  | 'duvida_legal'
  | 'melhoria'
  | 'outro';

export type SupportTicketPriority = 'baixa' | 'media' | 'alta' | 'urgente';

export type SupportTicketStatus =
  | 'aberto'
  | 'em_analise'
  | 'aguarda_cliente'
  | 'resolvido'
  | 'fechado';

export interface SupportTicketMessage {
  id: string;
  senderType: 'client' | 'admin';
  senderName: string;
  senderEmail: string;
  body: string;
  sentAtIso: string;
}

export type SupportTicketOrigin =
  | 'client_hr'
  | 'worker_escalated'
  | 'blocked_gate'
  | 'admin_proactive';

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  clientKey: string;
  ownerId: string;
  clientEmail: string;
  clientName: string;
  companyName: string;
  planName: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  description: string;
  messages: SupportTicketMessage[];
  assignedAdminEmail: string;
  assignedAdminName: string;
  lastMessageAtIso: string;
  resolvedAtIso: string;
  originEnvironment?: SupportTicketOrigin;
  originContext?: string;
  linkedWorkerTicketId?: string;
  linkedWorkerTicketNumber?: string;
  linkedWorkerName?: string;
  linkedWorkerMec?: string;
  linkedWorkerPortalKey?: string;
  firstResponseAtIso?: string;
  clientLastReadAtIso?: string;
  adminLastReadAtIso?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type WorkerSupportTicketCategory =
  | 'acesso_senha'
  | 'app_pwa'
  | 'documentos'
  | 'notificacoes'
  | 'dados_perfil'
  | 'erro_sistema'
  | 'outro';

export type WorkerSupportTicketPriority = 'baixa' | 'media' | 'alta' | 'urgente';

export type WorkerSupportTicketStatus =
  | 'aberto'
  | 'em_analise'
  | 'aguarda_trabalhador'
  | 'escalado_fornecedor'
  | 'resolvido'
  | 'fechado';

export interface WorkerSupportTicketMessage {
  id: string;
  senderType: 'worker' | 'hr' | 'supplier_sync';
  senderName: string;
  body: string;
  sentAtIso: string;
}

export interface WorkerSupportTicket {
  id: string;
  ticketNumber: string;
  ownerId: string;
  employeeId: string;
  portalKey: string;
  employeeName: string;
  employeeMec: string;
  department: string;
  category: WorkerSupportTicketCategory;
  priority: WorkerSupportTicketPriority;
  status: WorkerSupportTicketStatus;
  subject: string;
  description: string;
  deviceContext: string;
  messages: WorkerSupportTicketMessage[];
  assignedHrName: string;
  assignedHrEmail: string;
  escalatedTicketId: string;
  escalatedTicketNumber: string;
  escalatedAtIso: string;
  lastMessageAtIso: string;
  resolvedAtIso: string;
  archived?: boolean;
  archivedAtIso?: string;
  deletedAtIso?: string;
  deletedByName?: string;
  deletedByEmail?: string;
  deletedByRole?: 'hr' | 'team_manager';
  deletionReason?: string;
  createdAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const WORKER_SUPPORT_CATEGORY_LABELS: Record<WorkerSupportTicketCategory, string> = {
  acesso_senha: 'Acesso & Senha do Portal',
  app_pwa: 'Aplicação / Instalação PWA',
  documentos: 'Documentos & Recibos',
  notificacoes: 'Notificações & Alertas',
  dados_perfil: 'Dados Pessoais & Perfil',
  erro_sistema: 'Erro Técnico / Falha',
  outro: 'Outro Assunto Técnico',
};

export const WORKER_SUPPORT_PRIORITY_LABELS: Record<WorkerSupportTicketPriority, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  urgente: 'Urgente',
};

export const WORKER_SUPPORT_STATUS_LABELS: Record<WorkerSupportTicketStatus, string> = {
  aberto: 'Aberto',
  em_analise: 'Em Análise (RH)',
  aguarda_trabalhador: 'Aguarda Trabalhador',
  escalado_fornecedor: 'Escalado ao Suporte Técnico',
  resolvido: 'Resolvido',
  fechado: 'Fechado',
};

export const SUPPORT_TICKET_ORIGIN_LABELS: Record<SupportTicketOrigin, string> = {
  client_hr: 'App Empresa / RH',
  worker_escalated: 'Escalado do Portal /worker',
  blocked_gate: 'Conta Suspensa / Expirada',
  admin_proactive: 'Proactivo (Fornecedor)',
};

// ---------------------------------------------------------------------------
// Gestão de Tarefas & Atribuições a Trabalhadores (Dual-Write HR <-> /worker)
// ---------------------------------------------------------------------------

export type WorkerTaskPriority = 'Normal' | 'Alta' | 'Urgente';

export type WorkerTaskCategory =
  | 'Operacional'
  | 'Administrativa'
  | 'Comercial'
  | 'Técnica'
  | 'Conformidade & RH'
  | 'Projecto'
  | 'Outro';

export type WorkerTaskStatus =
  | 'aguarda_aprovacao'
  | 'aguarda_aceitacao'
  | 'em_curso'
  | 'recusada'
  | 'concluida'
  | 'avaliada'
  | 'cancelada';

export type WorkerTaskOrigin = 'manager_assigned' | 'worker_self';

export type WorkerTaskApprovalStatus = 'nao_aplicavel' | 'pendente' | 'aprovada' | 'rejeitada';

export type EvaluationResponseStatus =
  | 'pendente'
  | 'aceite'
  | 'reavaliacao_pedida'
  | 'desobediencia_registada';

export const EVALUATION_RESPONSE_STATUS_LABELS: Record<EvaluationResponseStatus, string> = {
  pendente: 'Aguarda Resposta Obrigatória',
  aceite: 'Avaliação Aceite',
  reavaliacao_pedida: 'Reavaliação Solicitada',
  desobediencia_registada: 'Desobediência Registada (LGT)',
};

export interface WorkerTaskRecord {
  id: string;
  code: string; // e.g. TAR-2026-001 or TP-2026-001
  ownerId: string;
  assigneeType: 'worker' | 'self';
  employeeId: string; // '' when assigneeType === 'self'
  portalKey: string; // '' when assigneeType === 'self'
  assigneeName: string;
  assigneeMec: string;
  assigneeDepartment: string;
  assigneeEmail: string;
  title: string;
  description: string;
  category: WorkerTaskCategory;
  priority: WorkerTaskPriority;
  dueDate: string; // YYYY-MM-DD
  status: WorkerTaskStatus;
  assignedByName: string;
  assignedByEmail: string;
  assignedAtIso: string;
  acceptDeadlineIso: string; // assignedAtIso + 24h
  acceptedAtIso: string;
  rejectedAtIso: string;
  rejectionReason: string;
  respondedWithin24h: boolean;
  responseHours: number; // -1 if not yet responded
  completedAtIso: string;
  completedOnTime: boolean;
  completionNote: string;
  evaluationStars: number; // 0 when not evaluated; 1..5 when evaluated
  evaluationNote: string;
  evaluatedAtIso: string;
  evaluatedByName: string;
  evaluatedByEmail: string;
  workerEvalResponseStatus?: EvaluationResponseStatus;
  workerEvalResponseNote?: string;
  workerEvalRespondedAtIso?: string;
  disobedienceRecordedAtIso?: string;
  disobedienceRecordedByName?: string;
  disobedienceRecordedByEmail?: string;
  disobedienceNote?: string;
  // Auto-criação no portal do trabalhador, aprovação hierárquica e alertas de limiar de prazo
  origin?: WorkerTaskOrigin;
  requiresManagerApproval?: boolean;
  approvalStatus?: WorkerTaskApprovalStatus;
  approvedByName?: string;
  approvedByEmail?: string;
  approvedAtIso?: string;
  approvalRejectionReason?: string;
  countsForGamification?: boolean;
  reminderThresholdDays?: number; // 1..30 dias antes do prazo
  lastManagerReminderAtIso?: string;
  lastManagerReminderByName?: string;
  lastManagerReminderMessage?: string;
  managerReminderCount?: number;
  assignedByRole?: 'hr' | 'team_manager' | 'worker_self';
  assignedByEmployeeId?: string;
  deletedAtIso?: string;
  deletedByName?: string;
  deletedByEmail?: string;
  deletedByRole?: 'hr' | 'team_manager';
  deletionReason?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const WORKER_TASK_CATEGORIES: WorkerTaskCategory[] = [
  'Operacional',
  'Administrativa',
  'Comercial',
  'Técnica',
  'Conformidade & RH',
  'Projecto',
  'Outro',
];

export const WORKER_TASK_PRIORITIES: WorkerTaskPriority[] = ['Normal', 'Alta', 'Urgente'];

export const WORKER_TASK_REMINDER_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: '1 dia antes do prazo' },
  { value: 2, label: '2 dias antes do prazo' },
  { value: 3, label: '3 dias antes do prazo' },
  { value: 5, label: '5 dias antes do prazo' },
  { value: 7, label: '7 dias antes do prazo' },
];

export const WORKER_TASK_STATUS_LABELS: Record<WorkerTaskStatus, string> = {
  aguarda_aprovacao: 'Aguarda Aprovação',
  aguarda_aceitacao: 'Aguarda Aceitação (24h)',
  em_curso: 'Em Curso',
  recusada: 'Recusada c/ Justificação',
  concluida: 'Concluída (Por Avaliar)',
  avaliada: 'Concluída & Avaliada',
  cancelada: 'Cancelada',
};

// ---------------------------------------------------------------------------
// Registo de Assiduidade & Férias (Atrasos, Faltas e Férias — Relatórios)
// ---------------------------------------------------------------------------

export type AttendanceRecordType = 'atraso' | 'falta' | 'ferias';

export type AttendanceJustifiedStatus = 'Justificada' | 'Injustificada' | 'Pendente';

export type VacationPlanStatus =
  | 'Programada'
  | 'Aprovada'
  | 'Em Gozo'
  | 'Concluída'
  | 'Cancelada';

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  code: string; // e.g. ATR-2026-001 | FLT-2026-001 | FER-2026-001
  recordType: AttendanceRecordType;
  employeeId: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  employeeRole: string;
  date: string; // YYYY-MM-DD (data do atraso / início da falta / início das férias)
  endDate: string; // YYYY-MM-DD (opcional para atraso; fim para falta/férias)
  returnDate: string; // YYYY-MM-DD (opcional, regresso de férias)
  minutesLate: number; // > 0 para atraso; 0 para falta/férias
  daysCount: number; // dias de falta ou dias úteis de férias
  justified: AttendanceJustifiedStatus; // usado em atraso e falta
  vacationStatus: VacationPlanStatus; // usado em férias
  reason: string;
  notes: string;
  createdByName: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

// ---------------------------------------------------------------------------
// Sistema de Rastreio de Efemérides & Datas Comemorativas (Portal do Trabalhador)
// ---------------------------------------------------------------------------

export type EphemerisCategory =
  | 'nacional'
  | 'corporativa'
  | 'saude_hst'
  | 'reconhecimento'
  | 'cultura'
  | 'personalizada';

export type EphemerisRecurrence =
  | 'annual'
  | 'one_time'
  | 'easter_offset'
  | 'nth_weekday'
  | 'seniority';

export const EPHEMERIS_CATEGORY_LABELS: Record<EphemerisCategory, string> = {
  nacional: 'Feriado / Efeméride Nacional',
  corporativa: 'Data Corporativa',
  saude_hst: 'Saúde, Segurança & Bem-Estar',
  reconhecimento: 'Reconhecimento & Antiguidade',
  cultura: 'Cultura & Integração',
  personalizada: 'Personalizada da Empresa',
};

export interface EphemerisDefinitionRecord {
  id: string;
  docType?: 'definition';
  ownerId: string;
  builtinKey: string;
  title: string;
  description: string;
  category: EphemerisCategory;
  recurrence: 'annual' | 'one_time';
  month: number;
  day: number;
  oneTimeYear: number;
  active: boolean;
  suggestMural: boolean;
  muralLeadDays: number;
  muralCategory: WorkerMuralCategory;
  muralTitleTemplate: string;
  muralBodyTemplate: string;
  suggestActivity: boolean;
  activityLeadDays: number;
  activityKind: WorkerActivityKind;
  activityCategory: WorkerActivityCategory;
  activityTitleTemplate: string;
  activityDescTemplate: string;
  activityDefaultTime: string;
  activityDefaultLocation: string;
  createdByName: string;
  createdByEmail: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type EphemerisMuralActionStatus = 'pendente' | 'publicado' | 'ignorado';
export type EphemerisActivityActionStatus = 'pendente' | 'criada' | 'ignorado';

export interface EphemerisActionRecord {
  id: string;
  docType?: 'action';
  ownerId: string;
  occurrenceKey: string;
  ephemerisId: string;
  ephemerisTitle: string;
  occurrenceDateIso: string;
  muralStatus: EphemerisMuralActionStatus;
  muralPostId: string;
  muralActedAtIso: string;
  muralActedByName: string;
  activityStatus: EphemerisActivityActionStatus;
  activityId: string;
  activityActedAtIso: string;
  activityActedByName: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type CongratsKind = 'birthday' | 'seniority' | 'company_anniversary';
export type CongratsLogStatus = 'enviado' | 'falhado' | 'ignorado';
export type CongratsChannel = 'custom_smtp' | 'gmail_oauth' | 'manual';

export const CONGRATS_KIND_LABELS: Record<CongratsKind, string> = {
  birthday: 'Aniversário de Idade',
  seniority: 'Aniversário de Antiguidade',
  company_anniversary: 'Aniversário da Empresa',
};

export interface CongratsConfigRecord {
  id: string;
  docType?: 'congrats_config';
  ownerId: string;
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
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface CongratsLogRecord {
  id: string;
  docType?: 'congrats_log';
  ownerId: string;
  kind: CongratsKind;
  occurrenceYear: number;
  occurrenceDateIso: string;
  targetId: string;
  targetName: string;
  recipientEmails: string[];
  recipientCount: number;
  milestoneNumber: number;
  subject: string;
  status: CongratsLogStatus;
  channel: CongratsChannel;
  errorMessage: string;
  sentAtIso: string;
  triggeredByMode: 'automatico' | 'manual';
  triggeredByName: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

// ---------------------------------------------------------------------------
// Hierarquia Administrativa: Aprovações Superiores & Backups Automáticos (6h)
// ---------------------------------------------------------------------------

export type SensitiveApprovalEntityType =
  | 'employee_edit'
  | 'hr_document'
  | 'warning'
  | 'disciplinary_process'
  | 'final_settlement';

export type SensitiveApprovalQueueStatus = 'pendente' | 'aprovado' | 'rejeitado';

export interface SensitiveApprovalRecord {
  id: string;
  ownerId: string;
  entityType: SensitiveApprovalEntityType;
  entityId: string;
  entityCode: string;
  entityTitle: string;
  targetName: string;
  targetMec: string;
  actionKind: string;
  status: SensitiveApprovalQueueStatus;
  summary: string;
  details: string;
  proposedPatchJson: string;
  requestedByName: string;
  requestedByEmail: string;
  requestedByLevel: AdminHierarchyLevel;
  requestedAtIso: string;
  reviewedByName: string;
  reviewedByEmail: string;
  reviewedAtIso: string;
  reviewNote: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type WorkspaceBackupTriggerMode =
  | 'automatico_3h'
  | 'automatico_6h'
  | 'automatico_12h'
  | 'automatico_24h'
  | 'manual'
  | 'importado';

export interface WorkspaceBackupRecord {
  id: string;
  ownerId: string;
  triggerMode: WorkspaceBackupTriggerMode;
  createdAtIso: string;
  createdByName: string;
  createdByEmail: string;
  recordCountsJson: string;
  payloadJson: string;
  payloadSizeBytes: number;
  includesMedia: boolean;
  checksum: string;
  createdAt?: Timestamp | unknown;
}

// ---------------------------------------------------------------------------
// Metas de Vendas & Avaliação Periódica (Hierarquia -> Portal /worker <-> RH)
// ---------------------------------------------------------------------------

export type SalesTargetPeriodType =
  | 'mensal'
  | 'trimestral'
  | 'semestral'
  | 'anual'
  | 'personalizado';

export type SalesTargetStatus =
  | 'em_curso'
  | 'aguarda_avaliacao'
  | 'avaliada'
  | 'cancelada';

export type SalesTargetOutcome =
  | 'pendente'
  | 'superada'
  | 'atingida'
  | 'parcial'
  | 'nao_atingida';

export interface SalesTargetRecord {
  id: string;
  code: string; // e.g. MTV-2026-001
  ownerId: string;
  employeeId: string;
  portalKey: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  title: string;
  periodLabel: string; // e.g. 'Dezembro 2026' or 'Q4 2026'
  periodType: SalesTargetPeriodType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  targetAmount: number;
  achievedAmount: number;
  achievementPercent: number;
  currency: string; // 'AOA' | 'USD' | 'EUR' | unit label
  status: SalesTargetStatus;
  outcome: SalesTargetOutcome;
  assignedByName: string;
  assignedByEmail: string;
  assignedByRole: 'hr' | 'team_manager';
  assignedAtIso: string;
  evaluationNote: string;
  evaluatedByName: string;
  evaluatedByEmail: string;
  evaluatedAtIso: string;
  workerEvalResponseStatus?: EvaluationResponseStatus;
  workerEvalResponseNote?: string;
  workerEvalRespondedAtIso?: string;
  disobedienceRecordedAtIso?: string;
  disobedienceRecordedByName?: string;
  disobedienceRecordedByEmail?: string;
  disobedienceNote?: string;
  deletedAtIso?: string;
  deletedByName?: string;
  deletedByEmail?: string;
  deletedByRole?: 'hr' | 'team_manager';
  deletionReason?: string;
  notes: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export const SALES_TARGET_PERIOD_LABELS: Record<SalesTargetPeriodType, string> = {
  mensal: 'Mensal',
  trimestral: 'Trimestral',
  semestral: 'Semestral',
  anual: 'Anual',
  personalizado: 'Período Personalizado',
};

export const SALES_TARGET_STATUS_LABELS: Record<SalesTargetStatus, string> = {
  em_curso: 'Em Curso',
  aguarda_avaliacao: 'Aguarda Avaliação',
  avaliada: 'Avaliada',
  cancelada: 'Cancelada',
};

export const SALES_TARGET_OUTCOME_LABELS: Record<SalesTargetOutcome, string> = {
  pendente: 'Por Avaliar',
  superada: 'Meta Superada (>=110%)',
  atingida: 'Meta Atingida (100%)',
  parcial: 'Atingimento Parcial (70–99%)',
  nao_atingida: 'Não Atingida (<70%)',
};

// ---------------------------------------------------------------------------
// Anexos Individuais da Ficha do Trabalhador (JPG, PNG, PDF)
// ---------------------------------------------------------------------------

export type EmployeeAttachmentCategory =
  | 'identificacao'
  | 'contrato'
  | 'certificado'
  | 'atestado_medico'
  | 'justificativo'
  | 'fiscal_inss'
  | 'disciplinar'
  | 'outro';

export const EMPLOYEE_ATTACHMENT_CATEGORY_LABELS: Record<EmployeeAttachmentCategory, string> = {
  identificacao: 'Identificação (BI / Passaporte)',
  contrato: 'Contrato de Trabalho / Adenda',
  certificado: 'Certificado / Habilitações Académicas',
  atestado_medico: 'Atestado Médico / Saúde',
  justificativo: 'Justificativo de Falta / Ausência',
  fiscal_inss: 'NIF / INSS / Dados Bancários',
  disciplinar: 'Registo / Peça Disciplinar',
  outro: 'Outro Anexo Documental',
};

export interface EmployeeAttachmentRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  title: string;
  category: EmployeeAttachmentCategory;
  notes: string;
  fileName: string;
  fileMime: string;
  fileDataUrl: string;
  fileSizeBytes: number;
  sourceType: 'manual' | 'worker_personal_doc';
  sourcePersonalDocId?: string;
  uploadedByName: string;
  uploadedByEmail: string;
  uploadedAtIso: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}


