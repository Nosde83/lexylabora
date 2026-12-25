import type {
  CompanySettings,
  CongratsChannel,
  CongratsConfigRecord,
  CongratsKind,
  CongratsLogRecord,
  Employee,
} from '../types';
import {
  diffCalendarDays,
  formatDateLongPt,
  formatIsoDateLocal,
  pad2,
  parseIsoDateLocal,
  resolveClampedDateIso,
} from './ephemeridesEngine';
import { isCustomSmtpActive, sendCompanyEmail } from './clientEmailConfig';
import { isGoogleWorkspaceConnected } from '../firebase';
import {
  createMuralPost,
  ensureCompanyVitrinaKey,
  recordCongratsLog,
} from './workerPortalService';
import { normalizeHtmlToRichMarkdown } from './richTextFormat';

export interface CongratsResolvedConfig {
  id: string;
  hasExistingDoc: boolean;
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
}

export const DEFAULT_CONGRATS_CONFIG: Omit<
  CongratsResolvedConfig,
  'id' | 'hasExistingDoc' | 'ownerId' | 'updatedByName' | 'updatedByEmail'
> = {
  autoSendEnabled: true,
  birthdayEnabled: true,
  birthdayPublishMural: true,
  birthdaySubjectTemplate: 'Feliz Aniversário, {nome}! Votos da {empresa}',
  birthdayBodyTemplate: [
    'Estimado(a) {nome},',
    '',
    'Hoje é um dia muito especial! Em nome de toda a equipa da {empresa}, endereçamos os nossos mais sinceros votos de Feliz Aniversário pelos seus {idade} anos de vida!',
    '',
    'Agradecemos o seu empenho, dedicação e contributo diário em {departamento}. Desejamos-lhe saúde, alegria, paz e muitas conquistas neste novo ciclo.',
    '',
    'Parabéns!',
    'Equipa & Direcção de Recursos Humanos — {empresa}',
  ].join('\n'),
  seniorityEnabled: true,
  seniorityPublishMural: true,
  senioritySubjectTemplate: 'Parabéns pelos {anosLabel} na {empresa}, {nome}!',
  seniorityBodyTemplate: [
    'Estimado(a) {nome},',
    '',
    'Celebramos hoje o seu {anos}.º aniversário profissional na {empresa} ({anosLabel} de casa)!',
    '',
    'Agradecemos profundamente a sua lealdade, profissionalismo e contributo contínuo na função de {cargo}. Pessoas como você tornam a nossa organização mais forte todos os dias.',
    '',
    'Muitos parabéns e sucesso contínuo!',
    'Direcção de Recursos Humanos — {empresa}',
  ].join('\n'),
  companyAnniversaryEnabled: true,
  companyAnniversarySubjectTemplate: 'Feliz {anos}.º Aniversário da {empresa}! Celebramos juntos',
  companyAnniversaryBodyTemplate: [
    'Estimado(a) {nome},',
    '',
    'Hoje assinalamos com grande orgulho o {anos}.º Aniversário da Constituição da {empresa} ({data})!',
    '',
    'Esta caminhada de sucesso só é possível graças à dedicação, talento e espírito de equipa de cada colaborador. Obrigado por fazer parte da nossa história e por ajudar a construir o futuro da {empresa}.',
    '',
    'Parabéns a todos nós!',
    'Administração & Recursos Humanos — {empresa}',
  ].join('\n'),
};

export function resolveCongratsConfig(
  ownerId: string,
  record?: CongratsConfigRecord | null
): CongratsResolvedConfig {
  return {
    id: record?.id || 'congrats_config',
    hasExistingDoc: Boolean(record),
    ownerId,
    autoSendEnabled: record ? Boolean(record.autoSendEnabled) : DEFAULT_CONGRATS_CONFIG.autoSendEnabled,
    birthdayEnabled: record ? Boolean(record.birthdayEnabled) : DEFAULT_CONGRATS_CONFIG.birthdayEnabled,
    birthdayPublishMural: record
      ? Boolean(record.birthdayPublishMural)
      : DEFAULT_CONGRATS_CONFIG.birthdayPublishMural,
    birthdaySubjectTemplate:
      record?.birthdaySubjectTemplate || DEFAULT_CONGRATS_CONFIG.birthdaySubjectTemplate,
    birthdayBodyTemplate:
      record?.birthdayBodyTemplate || DEFAULT_CONGRATS_CONFIG.birthdayBodyTemplate,
    seniorityEnabled: record
      ? Boolean(record.seniorityEnabled)
      : DEFAULT_CONGRATS_CONFIG.seniorityEnabled,
    seniorityPublishMural: record
      ? Boolean(record.seniorityPublishMural)
      : DEFAULT_CONGRATS_CONFIG.seniorityPublishMural,
    senioritySubjectTemplate:
      record?.senioritySubjectTemplate || DEFAULT_CONGRATS_CONFIG.senioritySubjectTemplate,
    seniorityBodyTemplate:
      record?.seniorityBodyTemplate || DEFAULT_CONGRATS_CONFIG.seniorityBodyTemplate,
    companyAnniversaryEnabled: record
      ? Boolean(record.companyAnniversaryEnabled)
      : DEFAULT_CONGRATS_CONFIG.companyAnniversaryEnabled,
    companyAnniversarySubjectTemplate:
      record?.companyAnniversarySubjectTemplate ||
      DEFAULT_CONGRATS_CONFIG.companyAnniversarySubjectTemplate,
    companyAnniversaryBodyTemplate:
      record?.companyAnniversaryBodyTemplate ||
      DEFAULT_CONGRATS_CONFIG.companyAnniversaryBodyTemplate,
    updatedByName: record?.updatedByName || '',
    updatedByEmail: record?.updatedByEmail || '',
  };
}

export function isValidEmailAddress(email?: string): boolean {
  const clean = (email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function buildDeterministicCongratsLogId(
  kind: CongratsKind,
  targetId: string,
  occurrenceYear: number
): string {
  const safeTarget = (targetId || 'all')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 80);
  return `congrats_${kind}_${safeTarget}_${occurrenceYear}`.slice(0, 128);
}

export function renderCongratsTemplate(
  template: string,
  vars: {
    nome?: string;
    idade?: number;
    anos?: number;
    empresa?: string;
    departamento?: string;
    cargo?: string;
    data?: string;
  }
): string {
  const fullName = (vars.nome || 'Colaborador(a)').trim();
  const firstName = fullName.split(/\s+/)[0] || fullName;
  const years = Math.max(0, Math.round(vars.anos ?? vars.idade ?? 0));
  const yearsLabel = years === 1 ? '1 Ano' : `${years} Anos`;
  const ageVal = Math.max(0, Math.round(vars.idade ?? years));

  return (template || '')
    .replace(/\{primeiroNome\}/gi, firstName)
    .replace(/\{nome\}/gi, fullName)
    .replace(/\{colaborador\}/gi, fullName)
    .replace(/\{idade\}/gi, String(ageVal))
    .replace(/\{anosLabel\}/gi, yearsLabel)
    .replace(/\{anos\}/gi, String(years))
    .replace(/\{empresa\}/gi, (vars.empresa || 'Nossa Empresa').trim())
    .replace(/\{departamento\}/gi, (vars.departamento || 'Equipa Geral').trim())
    .replace(/\{cargo\}/gi, (vars.cargo || 'Colaborador(a)').trim())
    .replace(/\{data\}/gi, (vars.data || '').trim());
}

export function computeMilestoneOccurrenceInYear(
  sourceDateIso: string,
  targetYear: number
): { occurrenceIso: string; years: number } | null {
  const parsed = parseIsoDateLocal(sourceDateIso);
  if (!parsed) return null;
  const srcYear = parsed.getFullYear();
  const srcMonth = parsed.getMonth() + 1;
  const srcDay = parsed.getDate();
  const years = targetYear - srcYear;
  if (years < 1) return null;
  return {
    occurrenceIso: resolveClampedDateIso(targetYear, srcMonth, srcDay),
    years,
  };
}

export type EvaluatedCongratsStatus =
  | 'enviado'
  | 'falhado'
  | 'ignorado'
  | 'pendente_envio'
  | 'sem_email'
  | 'desactivado';

export interface EvaluatedCongratulationItem {
  logId: string;
  kind: CongratsKind;
  targetId: string;
  targetName: string;
  roleOrSubtitle: string;
  department: string;
  occurrenceDateIso: string;
  occurrenceYear: number;
  daysUntil: number;
  milestoneNumber: number;
  milestoneLabel: string;
  recipientEmails: string[];
  recipients: Array<{ id: string; name: string; email: string; role: string; department: string }>;
  enabledForKind: boolean;
  publishMuralForKind: boolean;
  status: EvaluatedCongratsStatus;
  existingLog?: CongratsLogRecord;
  renderedSubject: string;
  renderedBody: string;
  employee?: Employee;
}

export interface CongratsEvaluationResult {
  todayItems: EvaluatedCongratulationItem[];
  upcomingItems: EvaluatedCongratulationItem[];
  pendingTodayCount: number;
  sentTodayCount: number;
  failedTodayCount: number;
  health: {
    activeEmployeesCount: number;
    withEmailCount: number;
    withBirthDateCount: number;
    withBirthDateAndEmailCount: number;
    withAdmissionDateCount: number;
    hasFoundingDate: boolean;
    companyYearsCurrentOrNext: number | null;
    emailChannelReady: boolean;
    emailChannelMode: 'custom_smtp' | 'gmail_ready' | 'gmail_needs_auth';
  };
}

export function evaluateCongratulations(params: {
  todayIso?: string;
  company: CompanySettings | null;
  employees: Employee[];
  config: CongratsResolvedConfig;
  logs: CongratsLogRecord[];
  upcomingWindowDays?: number;
}): CongratsEvaluationResult {
  const todayIso = params.todayIso || formatIsoDateLocal(new Date());
  const currentYear = Number(todayIso.slice(0, 4));
  const upcomingWindowDays = params.upcomingWindowDays ?? 30;
  const companyName = (params.company?.companyName || 'Nossa Empresa').trim() || 'Nossa Empresa';
  const activeEmployees = params.employees.filter((e) => e.status !== 'Cessado');

  const logById = new Map<string, CongratsLogRecord>();
  for (const log of params.logs) {
    if (log.id) logById.set(log.id, log);
  }

  const smtpActive = isCustomSmtpActive();
  const gmailCached = isGoogleWorkspaceConnected();
  const emailChannelMode: CongratsEvaluationResult['health']['emailChannelMode'] = smtpActive
    ? 'custom_smtp'
    : gmailCached
    ? 'gmail_ready'
    : 'gmail_needs_auth';

  const todayItems: EvaluatedCongratulationItem[] = [];
  const upcomingItems: EvaluatedCongratulationItem[] = [];

  const classifyStatus = (
    enabledForKind: boolean,
    recipientEmails: string[],
    existingLog?: CongratsLogRecord
  ): EvaluatedCongratsStatus => {
    if (existingLog) {
      if (existingLog.status === 'enviado') return 'enviado';
      if (existingLog.status === 'ignorado') return 'ignorado';
      if (existingLog.status === 'falhado') return 'falhado';
    }
    if (!enabledForKind) return 'desactivado';
    if (recipientEmails.length === 0) return 'sem_email';
    return 'pendente_envio';
  };

  // 1. Company Founding Anniversary (Aniversário da Empresa — to ALL active employees with valid email)
  const foundingDate = (params.company?.foundingDate || '').trim();
  let companyYearsCurrentOrNext: number | null = null;
  const validCompanyRecipients = activeEmployees
    .filter((e) => isValidEmailAddress(e.email))
    .map((e) => ({
      id: e.id,
      name: e.fullName,
      email: e.email.trim().toLowerCase(),
      role: e.role || 'Colaborador(a)',
      department: e.department || 'Equipa Geral',
    }));

  if (foundingDate) {
    const foundingParsed = parseIsoDateLocal(foundingDate);
    if (foundingParsed) {
      for (const yr of [currentYear, currentYear + 1]) {
        const occ = computeMilestoneOccurrenceInYear(foundingDate, yr);
        if (!occ) continue;
        const daysUntil = diffCalendarDays(todayIso, occ.occurrenceIso);
        if (daysUntil < 0 || daysUntil > upcomingWindowDays) continue;

        if (companyYearsCurrentOrNext === null) companyYearsCurrentOrNext = occ.years;
        const logId = buildDeterministicCongratsLogId('company_anniversary', 'company_all', yr);
        const existingLog = logById.get(logId);
        const recipientEmails = validCompanyRecipients.map((r) => r.email);

        const subject = renderCongratsTemplate(params.config.companyAnniversarySubjectTemplate, {
          nome: 'Equipa',
          anos: occ.years,
          empresa: companyName,
          data: formatDateLongPt(occ.occurrenceIso),
        });
        const body = renderCongratsTemplate(params.config.companyAnniversaryBodyTemplate, {
          nome: validCompanyRecipients[0]?.name || 'Colaborador(a)',
          anos: occ.years,
          empresa: companyName,
          departamento: 'Toda a Organização',
          cargo: 'Equipa',
          data: formatDateLongPt(occ.occurrenceIso),
        });

        const evaluated: EvaluatedCongratulationItem = {
          logId,
          kind: 'company_anniversary',
          targetId: 'company_all',
          targetName: `Toda a Equipa · Aniversário da ${companyName}`,
          roleOrSubtitle: `${validCompanyRecipients.length} colaborador(es) activo(s) com e-mail válido`,
          department: 'Toda a Empresa',
          occurrenceDateIso: occ.occurrenceIso,
          occurrenceYear: yr,
          daysUntil,
          milestoneNumber: occ.years,
          milestoneLabel: occ.years === 1 ? '1 Ano da Empresa' : `${occ.years} Anos da Empresa`,
          recipientEmails,
          recipients: validCompanyRecipients,
          enabledForKind: params.config.companyAnniversaryEnabled,
          publishMuralForKind: false,
          status: classifyStatus(
            params.config.companyAnniversaryEnabled,
            recipientEmails,
            existingLog
          ),
          existingLog,
          renderedSubject: subject,
          renderedBody: body,
        };

        if (daysUntil === 0) todayItems.push(evaluated);
        else upcomingItems.push(evaluated);
        break;
      }

      if (companyYearsCurrentOrNext === null) {
        const nextCheck =
          computeMilestoneOccurrenceInYear(foundingDate, currentYear) ||
          computeMilestoneOccurrenceInYear(foundingDate, currentYear + 1);
        if (nextCheck) companyYearsCurrentOrNext = nextCheck.years;
      }
    }
  }

  // 2. Employee Birthdays (+1 ano de idade) & Seniority (+1 ano de antiguidade)
  for (const emp of activeEmployees) {
    const cleanEmail = isValidEmailAddress(emp.email) ? emp.email.trim().toLowerCase() : '';
    const recipientEmails = cleanEmail ? [cleanEmail] : [];
    const recipientArr = cleanEmail
      ? [
          {
            id: emp.id,
            name: emp.fullName,
            email: cleanEmail,
            role: emp.role || 'Colaborador(a)',
            department: emp.department || 'Equipa Geral',
          },
        ]
      : [];

    // 2a. Birthday (Aniversário de Idade)
    if (emp.birthDate) {
      for (const yr of [currentYear, currentYear + 1]) {
        const occ = computeMilestoneOccurrenceInYear(emp.birthDate, yr);
        if (!occ) continue;
        const daysUntil = diffCalendarDays(todayIso, occ.occurrenceIso);
        if (daysUntil < 0 || daysUntil > upcomingWindowDays) continue;

        const logId = buildDeterministicCongratsLogId('birthday', emp.id, yr);
        const existingLog = logById.get(logId);
        const vars = {
          nome: emp.fullName,
          idade: occ.years,
          anos: occ.years,
          empresa: companyName,
          departamento: emp.department || 'Equipa Geral',
          cargo: emp.role || 'Colaborador(a)',
          data: formatDateLongPt(occ.occurrenceIso),
        };
        const evaluated: EvaluatedCongratulationItem = {
          logId,
          kind: 'birthday',
          targetId: emp.id,
          targetName: emp.fullName,
          roleOrSubtitle: emp.role || 'Colaborador(a)',
          department: emp.department || 'Equipa Geral',
          occurrenceDateIso: occ.occurrenceIso,
          occurrenceYear: yr,
          daysUntil,
          milestoneNumber: occ.years,
          milestoneLabel: `${occ.years} anos de idade`,
          recipientEmails,
          recipients: recipientArr,
          enabledForKind: params.config.birthdayEnabled,
          publishMuralForKind: params.config.birthdayPublishMural,
          status: classifyStatus(params.config.birthdayEnabled, recipientEmails, existingLog),
          existingLog,
          renderedSubject: renderCongratsTemplate(params.config.birthdaySubjectTemplate, vars),
          renderedBody: renderCongratsTemplate(params.config.birthdayBodyTemplate, vars),
          employee: emp,
        };

        if (daysUntil === 0) todayItems.push(evaluated);
        else upcomingItems.push(evaluated);
        break;
      }
    }

    // 2b. Company Seniority (+1 ano de antiguidade)
    if (emp.admissionDate) {
      for (const yr of [currentYear, currentYear + 1]) {
        const occ = computeMilestoneOccurrenceInYear(emp.admissionDate, yr);
        if (!occ) continue;
        const daysUntil = diffCalendarDays(todayIso, occ.occurrenceIso);
        if (daysUntil < 0 || daysUntil > upcomingWindowDays) continue;

        const logId = buildDeterministicCongratsLogId('seniority', emp.id, yr);
        const existingLog = logById.get(logId);
        const vars = {
          nome: emp.fullName,
          anos: occ.years,
          empresa: companyName,
          departamento: emp.department || 'Equipa Geral',
          cargo: emp.role || 'Colaborador(a)',
          data: formatDateLongPt(occ.occurrenceIso),
        };
        const evaluated: EvaluatedCongratulationItem = {
          logId,
          kind: 'seniority',
          targetId: emp.id,
          targetName: emp.fullName,
          roleOrSubtitle: emp.role || 'Colaborador(a)',
          department: emp.department || 'Equipa Geral',
          occurrenceDateIso: occ.occurrenceIso,
          occurrenceYear: yr,
          daysUntil,
          milestoneNumber: occ.years,
          milestoneLabel: occ.years === 1 ? '1 ano de casa' : `${occ.years} anos de casa`,
          recipientEmails,
          recipients: recipientArr,
          enabledForKind: params.config.seniorityEnabled,
          publishMuralForKind: params.config.seniorityPublishMural,
          status: classifyStatus(params.config.seniorityEnabled, recipientEmails, existingLog),
          existingLog,
          renderedSubject: renderCongratsTemplate(params.config.senioritySubjectTemplate, vars),
          renderedBody: renderCongratsTemplate(params.config.seniorityBodyTemplate, vars),
          employee: emp,
        };

        if (daysUntil === 0) todayItems.push(evaluated);
        else upcomingItems.push(evaluated);
        break;
      }
    }
  }

  const kindOrder: Record<CongratsKind, number> = {
    company_anniversary: 0,
    birthday: 1,
    seniority: 2,
  };

  todayItems.sort((a, b) => {
    const ka = kindOrder[a.kind];
    const kb = kindOrder[b.kind];
    if (ka !== kb) return ka - kb;
    return a.targetName.localeCompare(b.targetName, 'pt');
  });

  upcomingItems.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    const ka = kindOrder[a.kind];
    const kb = kindOrder[b.kind];
    if (ka !== kb) return ka - kb;
    return a.targetName.localeCompare(b.targetName, 'pt');
  });

  const pendingTodayCount = todayItems.filter(
    (i) => i.status === 'pendente_envio' || i.status === 'falhado'
  ).length;
  const sentTodayCount = todayItems.filter((i) => i.status === 'enviado').length;
  const failedTodayCount = todayItems.filter((i) => i.status === 'falhado').length;

  return {
    todayItems,
    upcomingItems,
    pendingTodayCount,
    sentTodayCount,
    failedTodayCount,
    health: {
      activeEmployeesCount: activeEmployees.length,
      withEmailCount: validCompanyRecipients.length,
      withBirthDateCount: activeEmployees.filter((e) => Boolean(parseIsoDateLocal(e.birthDate || ''))).length,
      withBirthDateAndEmailCount: activeEmployees.filter(
        (e) => Boolean(parseIsoDateLocal(e.birthDate || '')) && isValidEmailAddress(e.email)
      ).length,
      withAdmissionDateCount: activeEmployees.filter((e) =>
        Boolean(parseIsoDateLocal(e.admissionDate || ''))
      ).length,
      hasFoundingDate: Boolean(parseIsoDateLocal(foundingDate)),
      companyYearsCurrentOrNext,
      emailChannelReady: smtpActive || gmailCached,
      emailChannelMode,
    },
  };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function boldExactPhraseOnce(source: string, phrase: string): string {
  const clean = (phrase || '').trim();
  if (!clean || clean.length < 2) return source;
  const pattern = new RegExp(
    `(^|[^A-Za-zÀ-ÿ0-9_*])(${escapeRegExp(clean)})(?![A-Za-zÀ-ÿ0-9_*])`,
    'g'
  );
  return source.replace(pattern, (_full, prefix: string, matched: string) => `${prefix}**${matched}**`);
}

function formatCongratsTextForMural(
  rawText: string,
  item: EvaluatedCongratulationItem,
  companyName: string
): string {
  const normalized = normalizeHtmlToRichMarkdown(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!normalized) return '';

  let formatted = normalized;
  formatted = boldExactPhraseOnce(formatted, item.targetName);
  formatted = boldExactPhraseOnce(formatted, companyName);
  if (item.milestoneLabel) {
    formatted = boldExactPhraseOnce(formatted, item.milestoneLabel);
  }
  if (item.milestoneNumber > 0) {
    const agePhrase = `${item.milestoneNumber} anos de vida`;
    formatted = boldExactPhraseOnce(formatted, agePhrase);
  }
  return formatted;
}

export async function executeCongratulationDispatch(params: {
  ownerId: string;
  item: EvaluatedCongratulationItem;
  company: CompanySettings | null;
  config: CongratsResolvedConfig;
  mode: 'automatico' | 'manual';
  actorName: string;
  actorEmail: string;
  customSubject?: string;
  customBody?: string;
  publishToMural?: boolean;
}): Promise<{
  status: 'enviado' | 'falhado';
  sentCount: number;
  failedCount: number;
  channelUsed: CongratsChannel;
  errorMessage: string;
}> {
  const { ownerId, item, company, config, mode, actorName, actorEmail } = params;
  const companyName = (company?.companyName || 'Nossa Empresa').trim() || 'Nossa Empresa';
  const autoAuthorizeGmail = mode === 'manual';
  const activeChannel: CongratsChannel = isCustomSmtpActive() ? 'custom_smtp' : 'gmail_oauth';

  const finalSubject = (params.customSubject ?? item.renderedSubject).trim();
  let finalBodyPreview = (params.customBody ?? item.renderedBody).trim();

  if (item.recipients.length === 0) {
    const errMsg = 'Nenhum destinatário activo com endereço de e-mail válido.';
    await recordCongratsLog({
      ownerId,
      logId: item.logId,
      kind: item.kind,
      occurrenceYear: item.occurrenceYear,
      occurrenceDateIso: item.occurrenceDateIso,
      targetId: item.targetId,
      targetName: item.targetName,
      recipientEmails: [],
      recipientCount: 0,
      milestoneNumber: item.milestoneNumber,
      subject: finalSubject,
      status: 'falhado',
      channel: activeChannel,
      errorMessage: errMsg,
      triggeredByMode: mode,
      triggeredByName: actorName,
    });
    return {
      status: 'falhado',
      sentCount: 0,
      failedCount: 1,
      channelUsed: activeChannel,
      errorMessage: errMsg,
    };
  }

  let sentCount = 0;
  let failedCount = 0;
  let lastError = '';
  let resolvedChannel: CongratsChannel = activeChannel;

  if (item.kind === 'company_anniversary') {
    // Individualized batch sends (concurrency=3) so ALL active staff receive personal email (>20 cap safe + zero recipient email exposure)
    const queue = [...item.recipients];
    const bodyTemplateToUse = params.customBody ?? config.companyAnniversaryBodyTemplate;
    const subjectTemplateToUse = params.customSubject ?? config.companyAnniversarySubjectTemplate;

    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length > 0) {
        const rec = queue.shift();
        if (!rec) break;
        const perVars = {
          nome: rec.name,
          anos: item.milestoneNumber,
          empresa: companyName,
          departamento: rec.department,
          cargo: rec.role,
          data: formatDateLongPt(item.occurrenceDateIso),
        };
        const perSubj = renderCongratsTemplate(subjectTemplateToUse, perVars);
        const perBody = renderCongratsTemplate(bodyTemplateToUse, perVars);
        try {
          const res = await sendCompanyEmail({
            to: [rec.email],
            subject: perSubj,
            bodyText: perBody,
            companyName,
            autoAuthorizeGmail: mode === 'manual' && sentCount === 0,
          });
          resolvedChannel = res.channel;
          sentCount += 1;
        } catch (err) {
          failedCount += 1;
          lastError = err instanceof Error ? err.message : 'Falha ao enviar e-mail.';
        }
      }
    });
    await Promise.all(workers);
    finalBodyPreview = renderCongratsTemplate(bodyTemplateToUse, {
      nome: item.recipients[0]?.name || 'Colaborador(a)',
      anos: item.milestoneNumber,
      empresa: companyName,
      departamento: 'Toda a Equipa',
      cargo: 'Colaborador(a)',
      data: formatDateLongPt(item.occurrenceDateIso),
    });
  } else {
    try {
      const res = await sendCompanyEmail({
        to: item.recipientEmails,
        subject: finalSubject,
        bodyText: finalBodyPreview,
        companyName,
        autoAuthorizeGmail,
      });
      resolvedChannel = res.channel;
      sentCount = item.recipientEmails.length;
    } catch (err) {
      failedCount = item.recipientEmails.length;
      lastError = err instanceof Error ? err.message : 'Falha ao enviar e-mail.';
    }
  }

  const finalStatus: 'enviado' | 'falhado' = sentCount > 0 ? 'enviado' : 'falhado';

  // Optional Mural notice for Birthday or Seniority
  const shouldPublishMural =
    finalStatus === 'enviado' &&
    item.kind !== 'company_anniversary' &&
    (params.publishToMural ?? item.publishMuralForKind);

  if (shouldPublishMural) {
    try {
      const resolvedVitrina = await ensureCompanyVitrinaKey(ownerId, company);
      if (resolvedVitrina) {
        const muralTitle =
          item.kind === 'birthday'
            ? `Parabéns, ${item.targetName}!`
            : `Reconhecimento: ${item.targetName} (${item.milestoneLabel})`;
        await createMuralPost({
          ownerId,
          vitrinaKey: resolvedVitrina,
          category: 'reconhecimento',
          title: muralTitle,
          body: formatCongratsTextForMural(finalBodyPreview, item, companyName),
          mediaItems: [],
          allowReactions: true,
          allowComments: true,
          pinned: false,
          published: true,
          targetDepartment: '',
          publishedByName: actorName || 'Recursos Humanos',
          publishedByEmail: actorEmail || '',
        });
      }
    } catch {
      // Non-fatal: email log must still be persisted even if Mural fails
    }
  }

  const summaryErr =
    sentCount > 0 && failedCount > 0
      ? `Entregue a ${sentCount} destinatário(s); falhou em ${failedCount}: ${lastError}`
      : lastError;

  await recordCongratsLog({
    ownerId,
    logId: item.logId,
    kind: item.kind,
    occurrenceYear: item.occurrenceYear,
    occurrenceDateIso: item.occurrenceDateIso,
    targetId: item.targetId,
    targetName: item.targetName,
    recipientEmails: item.recipientEmails,
    recipientCount: sentCount,
    milestoneNumber: item.milestoneNumber,
    subject: finalSubject,
    status: finalStatus,
    channel: resolvedChannel,
    errorMessage: summaryErr,
    triggeredByMode: mode,
    triggeredByName: actorName,
  });

  return {
    status: finalStatus,
    sentCount,
    failedCount,
    channelUsed: resolvedChannel,
    errorMessage: summaryErr,
  };
}

export async function ignoreCongratulationItem(params: {
  ownerId: string;
  item: EvaluatedCongratulationItem;
  actorName: string;
}): Promise<void> {
  await recordCongratsLog({
    ownerId: params.ownerId,
    logId: params.item.logId,
    kind: params.item.kind,
    occurrenceYear: params.item.occurrenceYear,
    occurrenceDateIso: params.item.occurrenceDateIso,
    targetId: params.item.targetId,
    targetName: params.item.targetName,
    recipientEmails: params.item.recipientEmails,
    recipientCount: 0,
    milestoneNumber: params.item.milestoneNumber,
    subject: params.item.renderedSubject,
    status: 'ignorado',
    channel: 'manual',
    errorMessage: '',
    triggeredByMode: 'manual',
    triggeredByName: params.actorName,
  });
}

export function formatShortDatePt(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return iso || '—';
  return `${pad2(Number(m[3]))}/${pad2(Number(m[2]))}/${m[1]}`;
}
