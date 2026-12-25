import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  clampNum,
  clampStr,
  type AppLanguage,
  type CompanySettings,
  type ContractType,
  type DisciplinaryProcess,
  type Employee,
  type FollowUpEntryType,
  type FollowUpPriority,
  type HrDocumentType,
  type MaritalStatus,
  type NavSection,
  type TeamMember,
  type WarningSeverity,
} from '../types';
import { readAutomationConfig } from './automationConfig';
import {
  calculateFinalSettlement,
  computeSeniorityFromDates,
  formatKwanza,
  suggestNoticeDays,
  type FinalSettlementInput,
  type SettlementCessationReason,
  type SettlementContractType,
} from './finalSettlement';
import { getHrDocumentMeta } from './hrDocumentsTemplates';
import { INFRACTION_CATEGORIES, todayIso, WARNING_TEMPLATES } from './lgtData';
import {
  generateOfflinePdDocument,
  generateOfflineWarningDocument,
} from './offlineDocumentGenerator';
import { developHrDocumentOffline } from './offlineHrDocumentDeveloper';

export type LexinaWriteKind =
  | 'create_employee'
  | 'create_warning'
  | 'create_process'
  | 'create_settlement'
  | 'create_followup'
  | 'create_hr_document';

export interface LexinaWriteField {
  label: string;
  value: string;
}

export interface LexinaWriteProposal {
  id: string;
  kind: LexinaWriteKind;
  menuLabel: string;
  targetSection: NavSection;
  title: string;
  summaryFields: LexinaWriteField[];
  payload: Record<string, unknown>;
  warningNote?: string;
  blockingError?: string;
  status: 'pending' | 'executing' | 'done' | 'cancelled' | 'error';
  resultMessage?: string;
  createdDocId?: string;
  createdCode?: string;
}

export interface LexinaWriteContext {
  workspaceOwnerId: string;
  userName: string;
  userEmail: string;
  language: AppLanguage;
  company: CompanySettings;
  teamMembers: TeamMember[];
  employees: Employee[];
  processes: DisciplinaryProcess[];
  maxEmployeesLimit?: number | null;
  onIncrementWarningCounter?: () => Promise<void>;
  onIncrementPdCounter?: () => Promise<void>;
}

function norm(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseFlexibleDate(text: string): string | null {
  if (!text) return null;
  // ISO YYYY-MM-DD
  const iso = text.match(/\b(20\d{2}|19\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (iso) return iso[0];
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = text.match(/\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2}|19\d{2})\b/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  if (/\b(hoje|today|aujourd'hui|hoy)\b/i.test(text)) {
    return todayIso();
  }
  return null;
}

function parseKwanzaNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/kz|aoa|kwanzas?/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return null;
  // Handle 250.000,00 vs 250000.00 vs 250.000
  let normalized = cleaned;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+(,\d{1,2})$/.test(normalized)) {
    normalized = normalized.replace(',', '.');
  } else {
    normalized = normalized.replace(/,/g, '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function findMatchingEmployee(queryText: string, employees: Employee[]): Employee | null {
  if (!employees.length || !queryText.trim()) return null;
  const qNorm = norm(queryText);

  // 1. Exact MEC number match in text
  for (const emp of employees) {
    const mec = norm(emp.mecNumber);
    if (mec && mec.length >= 3 && qNorm.includes(mec)) {
      return emp;
    }
  }

  // 2. Full name match contained in text
  let best: { emp: Employee; score: number } | null = null;
  for (const emp of employees) {
    const full = norm(emp.fullName);
    if (!full) continue;
    if (qNorm.includes(full)) {
      return emp;
    }
    const nameTokens = full.split(/\s+/).filter((t) => t.length >= 3);
    if (!nameTokens.length) continue;
    let hits = 0;
    for (const tok of nameTokens) {
      if (qNorm.includes(tok)) hits++;
    }
    if (hits >= 2 || (nameTokens.length === 1 && hits === 1)) {
      const score = hits / nameTokens.length + hits * 0.15;
      if (!best || score > best.score) {
        best = { emp, score };
      }
    }
  }
  return best ? best.emp : null;
}

function findMatchingProcess(
  queryText: string,
  processes: DisciplinaryProcess[]
): DisciplinaryProcess | null {
  if (!processes.length || !queryText.trim()) return null;
  const qNorm = norm(queryText);

  // 1. Exact process code match (e.g. PD-2026-001)
  for (const p of processes) {
    const code = norm(p.code);
    if (code && qNorm.includes(code)) return p;
  }

  // 2. Employee name inside active processes first
  const sorted = [...processes].sort((a, b) =>
    a.status === 'Em Curso' && b.status !== 'Em Curso' ? -1 : 1
  );
  for (const p of sorted) {
    const full = norm(p.employeeName);
    if (!full) continue;
    if (qNorm.includes(full)) return p;
    const tokens = full.split(/\s+/).filter((t) => t.length >= 3);
    const hits = tokens.filter((t) => qNorm.includes(t)).length;
    if (hits >= 2) return p;
  }
  return null;
}

function extractLabeledField(text: string, labels: string[]): string {
  for (const lbl of labels) {
    const regex = new RegExp(
      `(?:${lbl})\\s*(?::|=|de|do|da)?\\s*([^,;\\n.]+)`,
      'i'
    );
    const m = text.match(regex);
    if (m && m[1]?.trim()) {
      return m[1].trim();
    }
  }
  return '';
}

function matchWarningTemplate(text: string) {
  const t = norm(text);
  for (const tpl of WARNING_TEMPLATES) {
    if (t.includes(norm(tpl.title))) return tpl;
  }
  if (/falta|aus[eê]ncia/i.test(t)) return WARNING_TEMPLATES[0];
  if (/atraso|pontualidade/i.test(t)) return WARNING_TEMPLATES[1];
  if (/desobedi[eê]ncia|insubordina|ordem/i.test(t)) return WARNING_TEMPLATES[2];
  if (/neglig[eê]ncia|descuido|avaria|dano/i.test(t)) return WARNING_TEMPLATES[3];
  if (/seguran[çc]a|epi|higiene/i.test(t)) return WARNING_TEMPLATES[4];
  if (/conduta|desrespeito|ofensa|agress/i.test(t)) return WARNING_TEMPLATES[5];
  return WARNING_TEMPLATES[WARNING_TEMPLATES.length - 1] || WARNING_TEMPLATES[0];
}

function matchInfractionCategory(text: string): string {
  const t = norm(text);
  for (const cat of INFRACTION_CATEGORIES) {
    if (t.includes(norm(cat))) return cat;
  }
  if (/falta|aus[eê]ncia/i.test(t)) return INFRACTION_CATEGORIES[0];
  if (/desobedi[eê]ncia|insubordina/i.test(t)) return INFRACTION_CATEGORIES[1];
  if (/furto|desvio|roubo|apropria|fraude/i.test(t)) {
    return INFRACTION_CATEGORIES.find((c) => /furto|desvio|fraude|les/i.test(norm(c))) || INFRACTION_CATEGORIES[0];
  }
  if (/embriaguez|[aá]lcool|droga/i.test(t)) {
    return INFRACTION_CATEGORIES.find((c) => /embriaguez|alcool/i.test(norm(c))) || INFRACTION_CATEGORIES[0];
  }
  if (/agress|ofensa|inj[uú]ria|ass[eé]dio/i.test(t)) {
    return INFRACTION_CATEGORIES.find((c) => /ofensa|agress|desrespeito/i.test(norm(c))) || INFRACTION_CATEGORIES[0];
  }
  return INFRACTION_CATEGORIES[0];
}

function detectSeverity(text: string, fallback: WarningSeverity = 'Moderada'): WarningSeverity {
  const t = norm(text);
  if (/\bgrave\b/i.test(t)) return 'Grave';
  if (/\bleve\b/i.test(t)) return 'Leve';
  if (/\bmoderada\b/i.test(t)) return 'Moderada';
  return fallback;
}

function detectCessationReason(text: string): SettlementCessationReason {
  const t = norm(text);
  if (/carta de demissao|demissao|iniciativa do trabalhador|pedido de demissao|denuncia do contrato|rescindiu|pediu demissao/i.test(t)) {
    return 'iniciativa_trabalhador';
  }
  if (/mutuo acordo|acordo mutuo|revogacao|acordo/i.test(t)) return 'mutuo_acordo';
  if (/causas? objectivas?|economica|estrutural|reestruturacao/i.test(t)) return 'causas_objectivas';
  if (/sem justa causa|improcedente|injusta/i.test(t)) return 'sem_justa_causa';
  if (/caducidade|termo|fim de contrato|expiracao/i.test(t)) return 'caducidade_termo';
  return 'despedimento_disciplinar';
}

const CESSATION_LABELS: Record<SettlementCessationReason, string> = {
  despedimento_disciplinar: 'Despedimento Disciplinar com Justa Causa',
  causas_objectivas: 'Despedimento por Causas Objectivas',
  sem_justa_causa: 'Despedimento sem Justa Causa',
  caducidade_termo: 'Caducidade / Termo de Contrato',
  mutuo_acordo: 'Cessação por Mútuo Acordo',
  iniciativa_trabalhador: 'Iniciativa do Trabalhador (Carta de Demissão)',
};

function matchHrDocumentType(text: string): HrDocumentType | null {
  const t = norm(text);
  if (/auto de abandono|abandono de trabalho/i.test(t)) return 'auto_abandono';
  if (/aceitacao de demissao|carta de aceitacao/i.test(t)) return 'aceitacao_demissao';
  if (/acordo de cessacao|mutuo acordo/i.test(t) && /documento|acordo|carta/i.test(t)) {
    return 'acordo_mutuo_cessacao';
  }
  if (/circular/i.test(t)) return 'circular';
  if (/comunicado/i.test(t)) return 'comunicado';
  if (/certificado de trabalho/i.test(t)) return 'certificado_trabalho';
  if (/declaracao de rendimento|rendimentos/i.test(t)) return 'declaracao_rendimento';
  if (/declaracao bancaria|efeitos bancarios|banco|credito/i.test(t)) return 'declaracao_bancaria';
  if (/visto|embaixada|consulado/i.test(t)) return 'declaracao_visto';
  if (/declaracao de trabalho|declaracao de servico|declaracao/i.test(t)) {
    return 'declaracao_trabalho';
  }
  if (/guia de ferias|ferias/i.test(t)) return 'guia_ferias';
  if (/transferencia/i.test(t)) return 'transferencia';
  if (/promocao/i.test(t)) return 'promocao';
  if (/guia de marcha|deslocacao em servico/i.test(t)) return 'guia_marcha';
  if (/proposta de trabalho|oferta de emprego/i.test(t)) return 'proposta_trabalho';
  if (/adenda/i.test(t)) return 'adenda_contrato';
  if (/contrato de trabalho|contrato individual/i.test(t)) return 'contrato_trabalho';
  if (/ficha individual|ficha do trabalhador|ficha de trabalhador/i.test(t)) {
    return 'ficha_trabalhador';
  }
  if (/termo de entrega|termo de equipamento|equipamento/i.test(t)) return 'termo_equipamento';
  if (/confidencialidade|sigilo|nda/i.test(t)) return 'acordo_confidencialidade';
  return null;
}

function makeProposalId(): string {
  return `prop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Extracts structured [[LEXINA_WRITE:{...}]] block if Gemini / External AI emitted one.
 */
export function extractStructuredWriteFromReply(
  replyText: string,
  ctx: LexinaWriteContext
): { cleanReply: string; proposal: LexinaWriteProposal | null } {
  const regex = /\[\[LEXINA_WRITE:(\{[\s\S]*?\})\]\]/;
  const match = replyText.match(regex);
  if (!match) {
    return { cleanReply: replyText, proposal: null };
  }
  const cleanReply = replyText.replace(regex, '').trim();
  try {
    const raw = JSON.parse(match[1]) as Record<string, unknown>;
    const kind = String(raw.kind || '') as LexinaWriteKind;
    const proposal = buildProposalFromStructuredData(kind, raw, ctx);
    return { cleanReply, proposal };
  } catch {
    return { cleanReply, proposal: null };
  }
}

/**
 * Builds a validated, ready-to-confirm LexinaWriteProposal from structured fields
 * (used both by Gemini JSON tags and by the offline NLP parser).
 */
export function buildProposalFromStructuredData(
  kind: LexinaWriteKind,
  raw: Record<string, unknown>,
  ctx: LexinaWriteContext
): LexinaWriteProposal | null {
  const year = new Date().getFullYear();

  if (kind === 'create_employee') {
    const fullName = clampStr(String(raw.fullName || raw.name || '').trim(), 160);
    if (!fullName) return null;

    const autoMec = `MEC-${String(ctx.employees.length + 1).padStart(4, '0')}`;
    const mecNumber = clampStr(String(raw.mecNumber || autoMec).trim().toUpperCase(), 40);
    const department = clampStr(String(raw.department || 'Geral').trim(), 100);
    const role = clampStr(String(raw.role || 'Colaborador').trim(), 120);
    const category = clampStr(String(raw.category || '').trim(), 100);
    const admissionDate = clampStr(String(raw.admissionDate || todayIso()), 20);
    const baseSalary = clampNum(
      typeof raw.baseSalary === 'number'
        ? raw.baseSalary
        : parseKwanzaNumber(String(raw.baseSalary || '0')) ?? 0,
      0,
      999999999,
      0
    );
    const validContracts: ContractType[] = [
      'Tempo Indeterminado',
      'Tempo Determinado',
      'Estágio',
      'Comissão de Serviço',
    ];
    const contractType = validContracts.includes(raw.contractType as ContractType)
      ? (raw.contractType as ContractType)
      : 'Tempo Indeterminado';
    const validMarital: MaritalStatus[] = [
      'Solteiro(a)',
      'Casado(a)',
      'Divorciado(a)',
      'Viúvo(a)',
      'União de Facto',
    ];
    const maritalStatus = validMarital.includes(raw.maritalStatus as MaritalStatus)
      ? (raw.maritalStatus as MaritalStatus)
      : 'Solteiro(a)';

    const overLimit =
      typeof ctx.maxEmployeesLimit === 'number' &&
      ctx.maxEmployeesLimit > 0 &&
      ctx.employees.length >= ctx.maxEmployeesLimit;

    return {
      id: makeProposalId(),
      kind: 'create_employee',
      menuLabel: 'Base de Dados',
      targetSection: 'base_dados',
      title: `Registar Trabalhador — ${fullName}`,
      summaryFields: [
        { label: 'Nome Completo', value: fullName },
        { label: 'Nº Mecanográfico', value: mecNumber },
        { label: 'Departamento', value: department },
        { label: 'Função', value: role },
        { label: 'Salário Base', value: baseSalary > 0 ? formatKwanza(baseSalary) : '0,00 Kz (a completar)' },
        { label: 'Data de Admissão', value: admissionDate },
        { label: 'Contrato', value: contractType },
      ],
      payload: {
        mecNumber,
        fullName,
        admissionDate,
        role,
        category,
        department,
        maritalStatus,
        phone: clampStr(String(raw.phone || ''), 40),
        email: clampStr(String(raw.email || ''), 120),
        biNumber: clampStr(String(raw.biNumber || ''), 50),
        nif: clampStr(String(raw.nif || ''), 50),
        inssNumber: clampStr(String(raw.inssNumber || ''), 50),
        contractType,
        workLocation: clampStr(String(raw.workLocation || ctx.company.city || 'Luanda'), 120),
        supervisor: clampStr(String(raw.supervisor || ''), 120),
        baseSalary,
        address: clampStr(String(raw.address || ''), 200),
        status: 'Ativo',
        notes: clampStr(String(raw.notes || 'Registado via assistente Lexxina.'), 1500),
      },
      blockingError: overLimit
        ? `Atingiu o limite máximo de ${ctx.maxEmployeesLimit} trabalhadores do seu plano actual. Actualize o plano antes de adicionar novos trabalhadores.`
        : undefined,
      status: 'pending',
    };
  }

  if (kind === 'create_warning') {
    const queryHint = `${String(raw.employeeName || '')} ${String(raw.employeeMec || '')}`;
    const empById =
      typeof raw.employeeId === 'string' && raw.employeeId
        ? ctx.employees.find((e) => e.id === raw.employeeId) ?? null
        : null;
    const emp: Employee | null = empById ?? findMatchingEmployee(queryHint, ctx.employees);

    const tpl = matchWarningTemplate(
      `${String(raw.templateType || '')} ${String(raw.infractionSummary || '')}`
    );
    const severity = detectSeverity(String(raw.severity || ''), tpl.defaultSeverity);
    const infractionDate = clampStr(String(raw.infractionDate || todayIso()), 20);
    const infractionSummary = clampStr(
      String(raw.infractionSummary || tpl.sampleFacts || tpl.description).trim(),
      6000
    );
    const legalBasis = clampStr(
      String(raw.legalBasis || tpl.legalBasis).trim(),
      1500
    );
    const code = `${ctx.company.warningPrefix || 'ADV'}-${year}-${String(
      ctx.company.nextWarningNumber || 1
    ).padStart(3, '0')}`;

    return {
      id: makeProposalId(),
      kind: 'create_warning',
      menuLabel: 'Advertências',
      targetSection: 'advertencias',
      title: `Emitir Advertência Escrita (${code})`,
      summaryFields: [
        {
          label: 'Trabalhador',
          value: emp
            ? `${emp.mecNumber} — ${emp.fullName}`
            : `${String(raw.employeeName || 'Não identificado')} (não encontrado na Base de Dados)`,
        },
        { label: 'Tipologia', value: tpl.title },
        { label: 'Gravidade', value: severity },
        { label: 'Data da Infracção', value: infractionDate },
        { label: 'Resumo dos Factos', value: infractionSummary.slice(0, 140) },
      ],
      payload: {
        employeeId: emp?.id || '',
        templateType: tpl.title,
        severity,
        infractionDate,
        infractionSummary,
        legalBasis,
        code,
      },
      blockingError: !emp
        ? 'Não encontrei esse trabalhador na Base de Dados. Indique o nome exacto ou nº mecanográfico (ou peça-me primeiro para registar o trabalhador na Base de Dados).'
        : undefined,
      status: 'pending',
    };
  }

  if (kind === 'create_process') {
    const queryHint = `${String(raw.employeeName || '')} ${String(raw.employeeMec || '')}`;
    const empById =
      typeof raw.employeeId === 'string' && raw.employeeId
        ? ctx.employees.find((e) => e.id === raw.employeeId) ?? null
        : null;
    const emp: Employee | null = empById ?? findMatchingEmployee(queryHint, ctx.employees);

    const infractionCategory = clampStr(
      matchInfractionCategory(
        `${String(raw.infractionCategory || '')} ${String(raw.factsInput || '')}`
      ),
      120
    );
    const infractionDate = clampStr(String(raw.infractionDate || todayIso()), 20);
    const knowledgeDate = clampStr(String(raw.knowledgeDate || todayIso()), 20);
    const factsInput = clampStr(
      String(
        raw.factsInput ||
          `Factos comunicados via Lexxina relativamente à categoria "${infractionCategory}" ocorridos em ${infractionDate}.`
      ).trim(),
      12000
    );
    const instructorName = clampStr(
      String(raw.instructorName || ctx.company.instructorDefault || ctx.userName || 'Instrutor'),
      120
    );
    const matchedInstructor = ctx.teamMembers.find(
      (m) => norm(m.name) === norm(instructorName)
    );
    const instructorEmail = clampStr(
      String(raw.instructorEmail || matchedInstructor?.email || ctx.userEmail || '').toLowerCase(),
      120
    );
    const preventiveSuspension = Boolean(raw.preventiveSuspension);
    const code = `${ctx.company.pdPrefix || 'PD'}-${year}-${String(
      ctx.company.nextPdNumber || 1
    ).padStart(3, '0')}`;

    return {
      id: makeProposalId(),
      kind: 'create_process',
      menuLabel: 'Processos Disciplinares',
      targetSection: 'processos',
      title: `Instaurar Processo Disciplinar (${code})`,
      summaryFields: [
        {
          label: 'Trabalhador Arguido',
          value: emp
            ? `${emp.mecNumber} — ${emp.fullName}`
            : `${String(raw.employeeName || 'Não identificado')} (não encontrado na Base de Dados)`,
        },
        { label: 'Categoria', value: infractionCategory },
        { label: 'Instrutor Designado', value: instructorName },
        { label: 'Data da Infracção', value: infractionDate },
        { label: 'Factos', value: factsInput.slice(0, 140) },
      ],
      payload: {
        employeeId: emp?.id || '',
        infractionCategory,
        infractionDate,
        knowledgeDate,
        factsInput,
        instructorName,
        instructorEmail,
        preventiveSuspension,
        code,
      },
      blockingError: !emp
        ? 'Não encontrei esse trabalhador na Base de Dados. Indique o nome exacto ou nº mecanográfico para poder instaurar o processo disciplinar.'
        : undefined,
      status: 'pending',
    };
  }

  if (kind === 'create_settlement') {
    const queryHint = `${String(raw.employeeName || '')} ${String(raw.employeeMec || '')}`;
    const empById =
      typeof raw.employeeId === 'string' && raw.employeeId
        ? ctx.employees.find((e) => e.id === raw.employeeId) ?? null
        : null;
    const emp: Employee | null = empById ?? findMatchingEmployee(queryHint, ctx.employees);

    const employeeName = clampStr(
      emp?.fullName || String(raw.employeeName || '').trim(),
      160
    );
    if (!employeeName) return null;

    const baseSalary = clampNum(
      typeof raw.baseSalary === 'number' && raw.baseSalary > 0
        ? raw.baseSalary
        : emp?.baseSalary || parseKwanzaNumber(String(raw.baseSalary || '0')) || 0,
      0,
      999999999,
      0
    );

    const admissionDate = clampStr(
      String(raw.admissionDate || emp?.admissionDate || todayIso()),
      20
    );
    const cessationDate = clampStr(String(raw.cessationDate || todayIso()), 20);
    const cessationReason = detectCessationReason(String(raw.cessationReason || ''));

    const contractType: SettlementContractType =
      emp?.contractType === 'Tempo Determinado'
        ? 'determinado'
        : emp?.contractType === 'Estágio'
        ? 'experimental'
        : 'indeterminado';

    const seniority = computeSeniorityFromDates(admissionDate, cessationDate);
    const cessationParts = cessationDate.split('-').map(Number);
    const defaultDaysMonth = Math.min(30, Math.max(0, cessationParts[2] || 30));
    const defaultMonthsCurrYear = Math.min(12, Math.max(0, cessationParts[1] || 1));

    const input: FinalSettlementInput = {
      employeeName,
      employeeMec: emp?.mecNumber || clampStr(String(raw.employeeMec || ''), 40),
      employeeRole: emp?.role || clampStr(String(raw.employeeRole || ''), 120),
      employeeDepartment: emp?.department || clampStr(String(raw.employeeDepartment || ''), 100),
      processCode: clampStr(String(raw.processCode || ''), 40),
      baseSalary,
      contractType,
      cessationReason,
      seniorityMode: 'datas',
      admissionDate,
      cessationDate,
      seniorityYears: seniority.years,
      seniorityMonths: seniority.months,
      companySize: ctx.company?.companySize || 'media',
      dailyDivisor: 30,
      daysWorkedCurrentMonth: clampNum(
        Number(raw.daysWorkedCurrentMonth ?? defaultDaysMonth),
        0,
        30,
        defaultDaysMonth
      ),
      indemnifyNoticePeriod: Boolean(raw.indemnifyNoticePeriod),
      missingNoticeDays: suggestNoticeDays(contractType, cessationReason, seniority.years),
      unusedVacationDaysPrevYear: clampNum(Number(raw.unusedVacationDaysPrevYear ?? 0), 0, 60, 0),
      monthsWorkedCurrentYearVacation: defaultMonthsCurrYear,
      vacationAllowancePrevYearOwed: false,
      vacationAllowancePrevYearMode: 'integral',
      vacationAllowancePrevYearMonths: 12,
      vacationAllowancePrevYearPercent: 50,
      vacationAllowanceCurrentYearOwed: true,
      vacationAllowanceCurrentYearMode: 'proportional',
      vacationAllowanceCurrentYearMonths: defaultMonthsCurrYear,
      vacationAllowanceCurrentYearPercent: 50,
      christmasAllowanceOwed: true,
      christmasAllowanceMode: 'proportional',
      christmasAllowancePercent: 50,
      monthsWorkedCurrentYearChristmas: defaultMonthsCurrYear,
      manualCompensationEnabled: false,
      manualCompensationAmount: 0,
      otherCredits: [],
    };

    const calc = calculateFinalSettlement(input, ctx.language);

    return {
      id: makeProposalId(),
      kind: 'create_settlement',
      menuLabel: 'Fecho de Contas',
      targetSection: 'fecho_contas',
      title: `Registar Fecho de Contas — ${employeeName}`,
      summaryFields: [
        { label: 'Trabalhador', value: emp ? `${emp.mecNumber} — ${employeeName}` : employeeName },
        { label: 'Motivo da Cessação', value: CESSATION_LABELS[cessationReason] },
        { label: 'Salário Base', value: formatKwanza(baseSalary) },
        { label: 'Período', value: `${admissionDate} → ${cessationDate}` },
        { label: 'Total Bruto Calculado', value: formatKwanza(calc.totalGross) },
      ],
      payload: {
        employeeId: emp?.id || '',
        input,
        totalGross: calc.totalGross,
      },
      warningNote:
        baseSalary <= 0
          ? 'O salário base está a 0,00 Kz — poderá ajustá-lo depois no menu Fecho de Contas.'
          : undefined,
      status: 'pending',
    };
  }

  if (kind === 'create_followup') {
    const queryHint = `${String(raw.processCode || '')} ${String(raw.employeeName || '')}`;
    const procById =
      typeof raw.processId === 'string' && raw.processId
        ? ctx.processes.find((p) => p.id === raw.processId) ?? null
        : null;
    const proc: DisciplinaryProcess | null = procById ?? findMatchingProcess(queryHint, ctx.processes);

    const validTypes: FollowUpEntryType[] = [
      'Atribuição',
      'Acompanhamento',
      'Diligência',
      'Cobrança',
      'Conclusão',
    ];
    const entryType = validTypes.includes(raw.entryType as FollowUpEntryType)
      ? (raw.entryType as FollowUpEntryType)
      : 'Diligência';

    const validPriorities: FollowUpPriority[] = ['Normal', 'Alta', 'Urgente'];
    const priority = validPriorities.includes(raw.priority as FollowUpPriority)
      ? (raw.priority as FollowUpPriority)
      : 'Normal';

    const title = clampStr(
      String(raw.title || `${entryType} registada via Lexxina`).trim(),
      160
    );
    const notes = clampStr(String(raw.notes || title).trim(), 3000);
    const dueDate = clampStr(String(raw.dueDate || ''), 20);

    return {
      id: makeProposalId(),
      kind: 'create_followup',
      menuLabel: 'Atribuições & Follow-Up',
      targetSection: 'atribuicoes',
      title: `Registar ${entryType} ${proc ? `(${proc.code})` : ''}`,
      summaryFields: [
        {
          label: 'Processo',
          value: proc
            ? `${proc.code} — ${proc.employeeName}`
            : 'Não encontrado nos Processos Disciplinares',
        },
        { label: 'Tipo', value: entryType },
        { label: 'Título', value: title },
        { label: 'Prioridade', value: priority },
        { label: 'Prazo', value: dueDate || 'Sem prazo definido' },
      ],
      payload: {
        processId: proc?.id || '',
        processCode: proc?.code || '',
        employeeName: proc?.employeeName || '',
        entryType,
        title,
        notes,
        dueDate,
        priority,
        assignedToName: clampStr(
          String(raw.assignedToName || proc?.instructorName || ctx.userName),
          120
        ),
        assignedToEmail: clampStr(
          String(raw.assignedToEmail || proc?.instructorEmail || ctx.userEmail).toLowerCase(),
          120
        ),
      },
      blockingError: !proc
        ? 'Não encontrei esse processo disciplinar. Indique o código do processo (ex: PD-2026-001) ou o nome do trabalhador com processo activo.'
        : undefined,
      status: 'pending',
    };
  }

  if (kind === 'create_hr_document') {
    const docType = (raw.docType as HrDocumentType) || 'declaracao_trabalho';
    const meta = getHrDocumentMeta(docType);
    const empById =
      typeof raw.employeeId === 'string' && raw.employeeId
        ? ctx.employees.find((e) => e.id === raw.employeeId) ?? null
        : null;
    const emp: Employee | null =
      empById ?? findMatchingEmployee(String(raw.employeeName || ''), ctx.employees);
    const issueDate = clampStr(String(raw.issueDate || todayIso()), 20);
    const code = clampStr(
      String(raw.code || `${meta.prefix}-${year}-${String(Math.floor(100 + Math.random() * 899))}`),
      40
    );
    const title = clampStr(String(raw.title || meta.title), 180);
    const recipientName = clampStr(
      String(raw.recipientName || emp?.fullName || (meta.requiresEmployee ? '' : 'Todos os Colaboradores')),
      160
    );
    const details = clampStr(String(raw.details || ''), 3000);

    return {
      id: makeProposalId(),
      kind: 'create_hr_document',
      menuLabel: 'Emissão de Documentos',
      targetSection: 'documentos',
      title: `Emitir ${meta.title} (${code})`,
      summaryFields: [
        { label: 'Referência', value: code },
        { label: 'Tipo de Documento', value: meta.title },
        {
          label: 'Trabalhador / Destinatário',
          value: emp ? `${emp.mecNumber} — ${emp.fullName}` : recipientName || 'Geral',
        },
        { label: 'Data de Emissão', value: issueDate },
      ],
      payload: {
        code,
        docType,
        docCategory: meta.category,
        title,
        employeeId: emp?.id || '',
        employeeName: emp?.fullName || '',
        employeeMec: emp?.mecNumber || '',
        employeeRole: emp?.role || '',
        employeeDepartment: emp?.department || '',
        recipientName,
        issueDate,
        details,
      },
      blockingError:
        meta.requiresEmployee && !emp && !recipientName
          ? 'Indique o nome do trabalhador (registado em Dados dos Trabalhadores) ou o destinatário para emitir este documento.'
          : undefined,
      status: 'pending',
    };
  }

  return null;
}

/**
 * Natural-language intent detector for written chat requests (works 100% offline AND as fallback for online AI).
 */
export function detectWriteProposalFromUserText(
  message: string,
  ctx: LexinaWriteContext
): { replyText: string; proposal: LexinaWriteProposal } | null {
  const m = message.trim();
  const q = norm(m);

  // Must express an actionable creation/registration verb
  const hasActionVerb =
    /\b(regist[ae]r?|cadastr[ae]r?|adicion[ae]r?|cri[ae]r?|inser[ie]r?|lan[cç][ae]r?|emit[ie]r?|ger[ae]r?|instaur[ae]r?|abr[ie]r?|fa[zç][ae]r?|calcul[ae]r? e (regist|guard|salv)|da[r]? entrada|coloc[ae]r?|inclu[ie]r?|nov[oa])\b/i.test(
      q
    );
  if (!hasActionVerb) return null;

  // 1. ADVERTÊNCIA
  if (/\b(advert[eê]ncia|admoesta[cç][aã]o)\b/i.test(q)) {
    const emp = findMatchingEmployee(m, ctx.employees);
    const date = parseFlexibleDate(m) || todayIso();
    const severity = detectSeverity(m);
    const tpl = matchWarningTemplate(m);
    const reasonMatch = m.match(/(?:por|motivo|factos?|devido a|:)\s+(.+)$/i);
    const infractionSummary = reasonMatch?.[1]?.trim() || tpl.sampleFacts || tpl.description;

    const proposal = buildProposalFromStructuredData(
      'create_warning',
      {
        employeeId: emp?.id,
        employeeName: emp?.fullName || extractLabeledField(m, ['contra', 'para', 'ao trabalhador', 'trabalhador']),
        templateType: tpl.title,
        severity,
        infractionDate: date,
        infractionSummary,
      },
      ctx
    );
    if (!proposal) return null;

    const replyText = proposal.blockingError
      ? `Entendi o pedido para emitir uma **Advertência Escrita**, mas ${proposal.blockingError}`
      : `Preparei a entrada de **Advertência Escrita (${String(proposal.payload.code)})** para **${emp?.fullName}** com texto jurídico completo conforme Legislação Laboral Vigente. Verifique os dados abaixo e clique em **Confirmar e Registar**.`;
    return { replyText, proposal };
  }

  // 2. PROCESSO DISCIPLINAR
  if (/\b(processo disciplinar|pd\b|instaure|instaurar)\b/i.test(q) && !/\b(dilig[eê]ncia|acompanhamento|follow|cobran[cç]a)\b/i.test(q)) {
    const emp = findMatchingEmployee(m, ctx.employees);
    const date = parseFlexibleDate(m) || todayIso();
    const category = matchInfractionCategory(m);
    const factsMatch = m.match(/(?:por|motivo|factos?|relato|:)\s+(.+)$/i);
    const factsInput =
      factsMatch?.[1]?.trim() ||
      `Instauração de processo disciplinar por ${category}, conforme solicitação registada via Lexxina.`;
    const preventiveSuspension = /suspens[aã]o preventiva/i.test(q);

    const proposal = buildProposalFromStructuredData(
      'create_process',
      {
        employeeId: emp?.id,
        employeeName: emp?.fullName || extractLabeledField(m, ['contra', 'para', 'ao trabalhador', 'trabalhador']),
        infractionCategory: category,
        infractionDate: date,
        knowledgeDate: todayIso(),
        factsInput,
        preventiveSuspension,
      },
      ctx
    );
    if (!proposal) return null;

    const replyText = proposal.blockingError
      ? `Entendi o pedido para instaurar um **Processo Disciplinar**, mas ${proposal.blockingError}`
      : `Preparei a instauração do **Processo Disciplinar ${String(proposal.payload.code)}** contra **${emp?.fullName}**, incluindo o Despacho de Abertura conforme Legislação Laboral Vigente. Confirme os dados abaixo para registar imediatamente.`;
    return { replyText, proposal };
  }

  // 3. FECHO DE CONTAS
  if (/\b(fecho de contas|rescis[aã]o|liquida[cç][aã]o final|indemniza[cç][aã]o final)\b/i.test(q)) {
    const emp = findMatchingEmployee(m, ctx.employees);
    const cessationDate = parseFlexibleDate(m) || todayIso();
    const cessationReason = detectCessationReason(m);
    const salaryMatch = m.match(/sal[aá]rio(?:\s+base)?\s*(?:de|:)?\s*([\d.,\s]+(?:kz|aoa)?)/i);
    const parsedSalary = salaryMatch ? parseKwanzaNumber(salaryMatch[1]) : null;
    const extractedName =
      emp?.fullName ||
      extractLabeledField(m, ['do trabalhador', 'da trabalhadora', 'trabalhador', 'para', 'de']);

    const proposal = buildProposalFromStructuredData(
      'create_settlement',
      {
        employeeId: emp?.id,
        employeeName: extractedName,
        baseSalary: parsedSalary ?? emp?.baseSalary ?? 0,
        cessationDate,
        cessationReason,
        indemnifyNoticePeriod: /indemnizar av[ií]so|sem av[ií]so pr[eé]vio/i.test(q),
      },
      ctx
    );
    if (!proposal) return null;

    const replyText = `Preparei o cálculo e registo de **Fecho de Contas** para **${extractedName}** (${CESSATION_LABELS[cessationReason]}), com valor bruto estimado de **${formatKwanza(Number(proposal.payload.totalGross || 0))}**. Reveja o resumo abaixo e confirme para guardar no menu Fecho de Contas.`;
    return { replyText, proposal };
  }

  // 4. ATRIBUIÇÃO / DILIGÊNCIA / FOLLOW-UP
  if (/\b(dilig[eê]ncia|follow[\s-]?up|acompanhamento|atribui[cç][aã]o|cobran[cç]a)\b/i.test(q)) {
    const proc = findMatchingProcess(m, ctx.processes);
    const dueDate = parseFlexibleDate(m) || '';
    const priority: FollowUpPriority = /\burgente\b/i.test(q)
      ? 'Urgente'
      : /\balta\b/i.test(q)
      ? 'Alta'
      : 'Normal';
    const entryType: FollowUpEntryType = /\batribui[cç][aã]o\b/i.test(q)
      ? 'Atribuição'
      : /\bcobran[cç]a\b/i.test(q)
      ? 'Cobrança'
      : /\bacompanhamento\b/i.test(q)
      ? 'Acompanhamento'
      : 'Diligência';
    const detailMatch = m.match(/(?::|para|sobre|t[ií]tulo)\s+(.+)$/i);
    const title = detailMatch?.[1]?.trim().slice(0, 140) || `${entryType} solicitada via chat`;

    const proposal = buildProposalFromStructuredData(
      'create_followup',
      {
        processId: proc?.id,
        processCode: proc?.code,
        entryType,
        title,
        notes: m,
        dueDate,
        priority,
      },
      ctx
    );
    if (!proposal) return null;

    const replyText = proposal.blockingError
      ? `Entendi o pedido para registar uma **${entryType}**, mas ${proposal.blockingError}`
      : `Preparei o registo de **${entryType}** no processo **${proc?.code} (${proc?.employeeName})**. Confirme abaixo para lançar no menu Atribuições & Follow-Up.`;
    return { replyText, proposal };
  }

  // 4b. EMISSÃO DE DOCUMENTOS DE RH (Declarações, Certificados, Comunicados, Contratos, Férias, etc.)
  const matchedHrDoc = matchHrDocumentType(m);
  if (matchedHrDoc) {
    const emp = findMatchingEmployee(m, ctx.employees);
    const issueDate = parseFlexibleDate(m) || todayIso();
    const meta = getHrDocumentMeta(matchedHrDoc);
    const detailsMatch = m.match(/(?:sobre|assunto|motivo|para efeitos de|detalhes|:)\s+(.+)$/i);
    const details = detailsMatch?.[1]?.trim() || '';

    const proposal = buildProposalFromStructuredData(
      'create_hr_document',
      {
        docType: matchedHrDoc,
        employeeId: emp?.id,
        employeeName:
          emp?.fullName || extractLabeledField(m, ['para o trabalhador', 'para a trabalhadora', 'para', 'de']),
        issueDate,
        details,
      },
      ctx
    );
    if (!proposal) return null;

    const replyText = proposal.blockingError
      ? `Entendi o pedido para emitir **${meta.title}**, mas ${proposal.blockingError}`
      : `Preparei o documento oficial **${meta.title} (${String(proposal.payload.code)})**${emp ? ` para **${emp.fullName}**` : ''}. Reveja os dados abaixo e clique em **Confirmar e Registar** para guardar no arquivo de **Emissão de Documentos**.`;
    return { replyText, proposal };
  }

  // 5. DADOS DOS TRABALHADORES (NOVO TRABALHADOR)
  if (/\b(trabalhador[a]?|funcion[aá]ri[oa]|colaborador[a]?|dados dos trabalhadores|base de dados|empregad[oa])\b/i.test(q)) {
    // Extract worker name after keywords like "trabalhador", "funcionário", "colaborador", "nome"
    let fullName = extractLabeledField(m, ['nome completo', 'nome']);
    if (!fullName) {
      const nameMatch = m.match(
        /(?:trabalhador[a]?|funcion[aá]ri[oa]|colaborador[a]?|empregad[oa])\s+(?:chamado|chamada|de nome)?\s*([A-ZÀ-Ý][a-zà-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+){1,4})/
      );
      if (nameMatch?.[1]) {
        fullName = nameMatch[1]
          .replace(/\b(com|no|na|do|da|de|n[º°]|mec|departamento|fun[cç][aã]o|cargo|sal[aá]rio|admitid[oa]|contrato)\b.*$/i, '')
          .trim();
      }
    }
    if (!fullName) {
      return null;
    }

    const mecMatch = m.match(/(?:n[º°.]?\s*mec(?:anogr[aá]fico)?\.?|mec\.?)\s*(?::|=)?\s*([A-Z0-9\-\/]+)/i);
    const department = extractLabeledField(m, ['departamento', 'dept\\.', 'direc[cç][aã]o', '[aá]rea']);
    const role = extractLabeledField(m, ['fun[cç][aã]o', 'cargo', 'posto']);
    const salaryMatch = m.match(/sal[aá]rio(?:\s+base)?\s*(?:de|:|=)?\s*([\d.,\s]+(?:kz|aoa)?)/i);
    const baseSalary = salaryMatch ? parseKwanzaNumber(salaryMatch[1]) ?? 0 : 0;
    const emailMatch = m.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const phoneMatch = m.match(/(?:telefone|telem[oó]vel|contacto|tel\.?)\s*(?::|=)?\s*([+\d\s\-]{7,20})/i);
    const biMatch = m.match(/\bBI\s*(?::|=|n[º°.]?)?\s*([0-9A-Z]{6,20})/i);
    const nifMatch = m.match(/\bNIF\s*(?::|=|n[º°.]?)?\s*([0-9A-Z]{6,20})/i);
    const admissionDate = parseFlexibleDate(m) || todayIso();

    let contractType: ContractType = 'Tempo Indeterminado';
    if (/determinado/i.test(q)) contractType = 'Tempo Determinado';
    else if (/est[aá]gio/i.test(q)) contractType = 'Estágio';
    else if (/comiss[aã]o de servi[cç]o/i.test(q)) contractType = 'Comissão de Serviço';

    const proposal = buildProposalFromStructuredData(
      'create_employee',
      {
        fullName,
        mecNumber: mecMatch?.[1] || '',
        department: department || 'Geral',
        role: role || 'Colaborador',
        baseSalary,
        admissionDate,
        contractType,
        email: emailMatch?.[0] || '',
        phone: phoneMatch?.[1]?.trim() || '',
        biNumber: biMatch?.[1]?.trim() || '',
        nif: nifMatch?.[1]?.trim() || '',
      },
      ctx
    );
    if (!proposal) return null;

    const replyText = proposal.blockingError
      ? proposal.blockingError
      : `Preparei a ficha de registo de **${fullName}** para **Dados dos Trabalhadores**. Reveja os dados abaixo e clique em **Confirmar e Registar** para gravar.`;
    return { replyText, proposal };
  }

  return null;
}

/**
 * Executes the confirmed LexinaWriteProposal against Firestore, strictly matching firestore.rules.
 */
export async function executeLexinaWriteProposal(
  proposal: LexinaWriteProposal,
  ctx: LexinaWriteContext
): Promise<{ docId: string; code?: string; message: string }> {
  if (proposal.blockingError) {
    throw new Error(proposal.blockingError);
  }

  const p = proposal.payload;
  const ownerId = ctx.workspaceOwnerId;
  const normalizedUserEmail = ctx.userEmail.trim().toLowerCase();

  if (proposal.kind === 'create_employee') {
    if (
      typeof ctx.maxEmployeesLimit === 'number' &&
      ctx.maxEmployeesLimit > 0 &&
      ctx.employees.length >= ctx.maxEmployeesLimit
    ) {
      throw new Error(`Limite de ${ctx.maxEmployeesLimit} trabalhadores do plano atingido.`);
    }
    const newRef = doc(collection(db, 'employees'));
    await setDoc(newRef, {
      ownerId,
      mecNumber: clampStr(String(p.mecNumber || ''), 40),
      fullName: clampStr(String(p.fullName || ''), 160),
      admissionDate: clampStr(String(p.admissionDate || todayIso()), 20),
      role: clampStr(String(p.role || 'Colaborador'), 120),
      category: clampStr(String(p.category || ''), 100),
      department: clampStr(String(p.department || 'Geral'), 100),
      maritalStatus: p.maritalStatus || 'Solteiro(a)',
      phone: clampStr(String(p.phone || ''), 40),
      email: clampStr(String(p.email || ''), 120),
      biNumber: clampStr(String(p.biNumber || ''), 50),
      nif: clampStr(String(p.nif || ''), 50),
      inssNumber: clampStr(String(p.inssNumber || ''), 50),
      contractType: p.contractType || 'Tempo Indeterminado',
      workLocation: clampStr(String(p.workLocation || ctx.company.city || 'Luanda'), 120),
      supervisor: clampStr(String(p.supervisor || ''), 120),
      baseSalary: clampNum(Number(p.baseSalary || 0), 0, 999999999, 0),
      address: clampStr(String(p.address || ''), 200),
      status: 'Ativo',
      notes: clampStr(String(p.notes || ''), 1500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      docId: newRef.id,
      code: String(p.mecNumber || ''),
      message: `Trabalhador ${String(p.fullName)} registado na Base de Dados (${String(p.mecNumber)}).`,
    };
  }

  if (proposal.kind === 'create_warning') {
    const emp = ctx.employees.find((e) => e.id === p.employeeId);
    if (!emp) throw new Error('Trabalhador seleccionado não foi encontrado na Base de Dados.');
    const code = clampStr(String(p.code || 'ADV'), 40);
    const automationCfg = readAutomationConfig();
    const generatedContent = clampStr(
      generateOfflineWarningDocument(
        {
          company: ctx.company,
          employee: emp,
          templateType: String(p.templateType || 'Advertência Escrita'),
          severity: String(p.severity || 'Moderada'),
          infractionDate: String(p.infractionDate || todayIso()),
          infractionSummary: String(p.infractionSummary || ''),
          legalBasis: String(p.legalBasis || ''),
          code,
          language: ctx.language,
          issuerName: ctx.userName,
        },
        automationCfg
      ),
      30000
    );

    const newRef = doc(collection(db, 'warnings'));
    await setDoc(newRef, {
      ownerId,
      code,
      employeeId: emp.id,
      employeeName: clampStr(emp.fullName, 160),
      employeeMec: clampStr(emp.mecNumber, 40),
      employeeDepartment: clampStr(emp.department, 100),
      employeeRole: clampStr(emp.role, 120),
      templateType: clampStr(String(p.templateType || 'Personalizado'), 120),
      severity: (p.severity as WarningSeverity) || 'Moderada',
      infractionDate: clampStr(String(p.infractionDate || todayIso()), 20),
      infractionSummary: clampStr(String(p.infractionSummary || ''), 6000),
      legalBasis: clampStr(String(p.legalBasis || ''), 1500),
      generatedContent,
      status: 'Emitida',
      issuedDate: todayIso(),
      issuerName: clampStr(ctx.userName || normalizedUserEmail, 120),
      issuerEmail: clampStr(normalizedUserEmail, 120),
      assignedToName: clampStr(ctx.userName || normalizedUserEmail, 120),
      assignedToEmail: clampStr(normalizedUserEmail, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await ctx.onIncrementWarningCounter?.();
    return {
      docId: newRef.id,
      code,
      message: `Advertência ${code} emitida e guardada para ${emp.fullName}.`,
    };
  }

  if (proposal.kind === 'create_process') {
    const emp = ctx.employees.find((e) => e.id === p.employeeId);
    if (!emp) throw new Error('Trabalhador seleccionado não foi encontrado na Base de Dados.');
    const code = clampStr(String(p.code || 'PD'), 40);
    const automationCfg = readAutomationConfig();

    const partialProc: Partial<DisciplinaryProcess> = {
      code,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeMec: emp.mecNumber,
      employeeDepartment: emp.department,
      employeeRole: emp.role,
      instructorName: clampStr(String(p.instructorName || ctx.userName), 120),
      instructorEmail: clampStr(String(p.instructorEmail || normalizedUserEmail), 120),
      infractionCategory: clampStr(String(p.infractionCategory || INFRACTION_CATEGORIES[0]), 120),
      infractionDate: clampStr(String(p.infractionDate || todayIso()), 20),
      knowledgeDate: clampStr(String(p.knowledgeDate || todayIso()), 20),
      factsInput: clampStr(String(p.factsInput || ''), 12000),
      preventiveSuspension: Boolean(p.preventiveSuspension),
    };

    const docAbertura = clampStr(
      generateOfflinePdDocument(
        {
          phase: 'abertura',
          company: ctx.company,
          employee: emp,
          process: partialProc,
          language: ctx.language,
        },
        automationCfg
      ),
      35000
    );

    const newRef = doc(collection(db, 'disciplinaryProcesses'));
    await setDoc(newRef, {
      ownerId,
      code,
      employeeId: emp.id,
      employeeName: clampStr(emp.fullName, 160),
      employeeMec: clampStr(emp.mecNumber, 40),
      employeeDepartment: clampStr(emp.department, 100),
      employeeRole: clampStr(emp.role, 120),
      instructorName: clampStr(String(p.instructorName || ctx.userName), 120),
      instructorEmail: clampStr(String(p.instructorEmail || normalizedUserEmail), 120),
      infractionCategory: clampStr(String(p.infractionCategory || INFRACTION_CATEGORIES[0]), 120),
      infractionDate: clampStr(String(p.infractionDate || todayIso()), 20),
      knowledgeDate: clampStr(String(p.knowledgeDate || todayIso()), 20),
      factsInput: clampStr(String(p.factsInput || ''), 12000),
      currentPhase: 'abertura',
      status: 'Em Curso',
      preventiveSuspension: Boolean(p.preventiveSuspension),
      convocationDate: '',
      interviewDate: '',
      interviewTime: '',
      interviewLocation: '',
      interviewNotes: '',
      workerPresent: false,
      workerAccompaniedBy: '',
      finalMeasure: '',
      decisionDate: '',
      docAbertura,
      docConvocatoria: '',
      docEntrevista: '',
      docActa: '',
      docRelatorio: '',
      docDecisao: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await ctx.onIncrementPdCounter?.();
    return {
      docId: newRef.id,
      code,
      message: `Processo Disciplinar ${code} instaurado contra ${emp.fullName} com Despacho de Abertura pronto.`,
    };
  }

  if (proposal.kind === 'create_settlement') {
    const input = p.input as FinalSettlementInput;
    const totalGross = clampNum(Number(p.totalGross || 0), 0, 9999999999, 0);
    const newRef = doc(collection(db, 'finalSettlements'));
    await setDoc(newRef, {
      ownerId,
      employeeId: clampStr(String(p.employeeId || ''), 80),
      processId: '',
      processCode: clampStr(input.processCode || '', 40),
      employeeName: clampStr(input.employeeName, 160),
      employeeMec: clampStr(input.employeeMec || '', 40),
      employeeRole: clampStr(input.employeeRole || '', 120),
      employeeDepartment: clampStr(input.employeeDepartment || '', 100),
      baseSalary: clampNum(input.baseSalary, 0, 999999999, 0),
      contractType: input.contractType,
      cessationReason: input.cessationReason,
      seniorityMode: input.seniorityMode,
      admissionDate: clampStr(input.admissionDate, 20),
      cessationDate: clampStr(input.cessationDate, 20),
      seniorityYears: clampNum(input.seniorityYears, 0, 80, 0),
      seniorityMonths: clampNum(input.seniorityMonths, 0, 11, 0),
      companySize: input.companySize,
      dailyDivisor: input.dailyDivisor === 22 ? 22 : 30,
      daysWorkedCurrentMonth: clampNum(input.daysWorkedCurrentMonth, 0, 31, 0),
      indemnifyNoticePeriod: Boolean(input.indemnifyNoticePeriod),
      missingNoticeDays: clampNum(input.missingNoticeDays, 0, 365, 0),
      unusedVacationDaysPrevYear: clampNum(input.unusedVacationDaysPrevYear, 0, 120, 0),
      monthsWorkedCurrentYearVacation: clampNum(input.monthsWorkedCurrentYearVacation, 0, 12, 0),
      vacationAllowancePrevYearOwed: Boolean(input.vacationAllowancePrevYearOwed),
      vacationAllowancePrevYearMode: input.vacationAllowancePrevYearMode,
      vacationAllowancePrevYearMonths: clampNum(input.vacationAllowancePrevYearMonths, 0, 12, 12),
      vacationAllowancePrevYearPercent: clampNum(input.vacationAllowancePrevYearPercent, 0, 300, 50),
      vacationAllowanceCurrentYearOwed: Boolean(input.vacationAllowanceCurrentYearOwed),
      vacationAllowanceCurrentYearMode: input.vacationAllowanceCurrentYearMode,
      vacationAllowanceCurrentYearMonths: clampNum(input.vacationAllowanceCurrentYearMonths, 0, 12, 0),
      vacationAllowanceCurrentYearPercent: clampNum(input.vacationAllowanceCurrentYearPercent, 0, 300, 50),
      christmasAllowanceOwed: Boolean(input.christmasAllowanceOwed),
      christmasAllowanceMode: input.christmasAllowanceMode,
      christmasAllowancePercent: clampNum(input.christmasAllowancePercent, 0, 300, 50),
      monthsWorkedCurrentYearChristmas: clampNum(input.monthsWorkedCurrentYearChristmas, 0, 12, 0),
      manualCompensationEnabled: Boolean(input.manualCompensationEnabled),
      manualCompensationAmount: clampNum(input.manualCompensationAmount, 0, 999999999, 0),
      otherCredits: [],
      totalGross,
      status: 'draft',
      createdByName: clampStr(ctx.userName || normalizedUserEmail, 120),
      createdByEmail: clampStr(normalizedUserEmail, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      docId: newRef.id,
      message: `Fecho de Contas de ${input.employeeName} (${formatKwanza(totalGross)}) guardado com sucesso.`,
    };
  }

  if (proposal.kind === 'create_followup') {
    const proc = ctx.processes.find((x) => x.id === p.processId);
    if (!proc) throw new Error('Processo disciplinar não encontrado.');
    const newRef = doc(collection(db, 'processFollowUps'));
    await setDoc(newRef, {
      ownerId,
      processId: proc.id,
      processCode: clampStr(proc.code, 40),
      employeeName: clampStr(proc.employeeName, 160),
      entryType: p.entryType || 'Diligência',
      title: clampStr(String(p.title || 'Diligência'), 160),
      notes: clampStr(String(p.notes || ''), 3000),
      assignedToName: clampStr(String(p.assignedToName || ctx.userName), 120),
      assignedToEmail: clampStr(String(p.assignedToEmail || normalizedUserEmail), 120),
      authorName: clampStr(ctx.userName || normalizedUserEmail, 120),
      authorEmail: clampStr(normalizedUserEmail, 120),
      dueDate: clampStr(String(p.dueDate || ''), 20),
      priority: p.priority || 'Normal',
      status: 'Pendente',
      completedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      docId: newRef.id,
      code: proc.code,
      message: `${String(p.entryType || 'Diligência')} registada no processo ${proc.code}.`,
    };
  }

  if (proposal.kind === 'create_hr_document') {
    const docType = (p.docType as HrDocumentType) || 'declaracao_trabalho';
    const meta = getHrDocumentMeta(docType);
    const emp = p.employeeId ? ctx.employees.find((e) => e.id === p.employeeId) || null : null;
    const code = clampStr(String(p.code || `${meta.prefix}-${new Date().getFullYear()}-001`), 40);
    const issueDate = clampStr(String(p.issueDate || todayIso()), 20);
    const recipientName = clampStr(
      String(p.recipientName || emp?.fullName || 'Todos os Colaboradores'),
      160
    );
    const content = clampStr(
      developHrDocumentOffline({
        docType,
        code,
        issueDate,
        company: ctx.company,
        employee: emp,
        recipientName,
        extraFields: p.details ? { details: String(p.details) } : {},
        language: 'pt-ao',
      }),
      40000
    );
    const newRef = doc(collection(db, 'hrDocuments'));
    await setDoc(newRef, {
      ownerId,
      code,
      docType,
      docCategory: meta.category,
      title: clampStr(String(p.title || meta.title), 180),
      employeeId: emp?.id || '',
      employeeName: clampStr(emp?.fullName || '', 160),
      employeeMec: clampStr(emp?.mecNumber || '', 40),
      employeeRole: clampStr(emp?.role || '', 120),
      employeeDepartment: clampStr(emp?.department || '', 100),
      issueDate,
      recipientName,
      content,
      status: 'Emitido',
      createdByName: clampStr(ctx.userName || normalizedUserEmail, 120),
      createdByEmail: clampStr(normalizedUserEmail, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      docId: newRef.id,
      code,
      message: `Documento ${code} (${meta.title}) emitido e arquivado em Emissão de Documentos.`,
    };
  }

  throw new Error('Tipo de acção não suportado.');
}
