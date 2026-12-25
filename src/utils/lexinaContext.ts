import type {
  AppLanguage,
  CompanySettings,
  DisciplinaryProcess,
  Employee,
  FinalSettlementRecord,
  NavSection,
  ProcessFollowUp,
  TeamMember,
  WarningRecord,
} from '../types';
import { getActiveLegislationSources } from './legislationStore';
import type { ComplianceAlert } from './notificationEngine';
import type { LexinaWriteProposal } from './lexinaActionEngine';

export interface LexinaAction {
  type: 'nav' | 'pd';
  target: string;
  label: string;
}

export interface LexinaSource {
  title: string;
  uri: string;
}

export interface LexinaMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  sources?: LexinaSource[];
  actions?: LexinaAction[];
  writeProposal?: LexinaWriteProposal;
  timestamp: string;
  isError?: boolean;
}

export function buildLexinaAppContext(params: {
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  activeSection: NavSection;
  language: AppLanguage;
  company: CompanySettings;
  teamMembers: TeamMember[];
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  settlements?: FinalSettlementRecord[];
  alerts: ComplianceAlert[];
}) {
  const {
    userName,
    userEmail,
    isAdmin,
    activeSection,
    language,
    company,
    teamMembers,
    employees,
    warnings,
    processes,
    followUps,
    settlements = [],
    alerts,
  } = params;

  const nonCessatedEmployees = employees.filter((e) => e.status !== 'Cessado');
  const cessatedEmployeesList = employees.filter((e) => e.status === 'Cessado');
  const activeEmployees = nonCessatedEmployees.filter((e) => e.status === 'Ativo').length;
  const activeProcesses = processes.filter(
    (p) => p.status !== 'Concluído' && p.status !== 'Arquivado'
  ).length;
  const pendingFollowUps = followUps.filter((f) => f.status !== 'Concluído').length;
  const activePayrollAOA = nonCessatedEmployees.reduce(
    (acc, e) => acc + (Number(e.baseSalary) || 0),
    0
  );
  const salaryEntriesCount = nonCessatedEmployees.filter((e) => (Number(e.baseSalary) || 0) > 0).length;

  return {
    user: {
      name: userName,
      email: userEmail,
      role: isAdmin ? 'Administrador' : 'Instrutor',
      activeSection,
      language,
    },
    summary: {
      totalEmployees: nonCessatedEmployees.length,
      activeEmployees,
      cessatedEmployees: cessatedEmployeesList.length,
      activePayrollAOA,
      avgSalaryAOA: salaryEntriesCount > 0 ? Math.round(activePayrollAOA / salaryEntriesCount) : 0,
      totalWarnings: warnings.length,
      totalProcesses: processes.length,
      activeProcesses,
      completedProcesses: processes.filter((p) => p.status === 'Concluído').length,
      totalFollowUps: followUps.length,
      pendingFollowUps,
      savedSettlements: settlements.length,
      activeComplianceAlerts: alerts.length,
      teamInstructorsCount: teamMembers.filter((m) => m.active).length,
    },
    company: {
      companyName: company.companyName,
      nif: company.nif,
      city: company.city,
      address: company.address,
      phone: company.phone,
      email: company.email,
      legalRepresentative: company.legalRepresentative,
      legalRepresentativeRole: company.legalRepresentativeRole,
      instructorDefault: company.instructorDefault,
      hasLogo: Boolean(company.logoDataUrl),
      hasStamp: Boolean(company.stampDataUrl),
      hasCorpSignature: Boolean(company.signatureDataUrl),
      deadlinesConfig: {
        prescriptionWorkingDays: company.prescriptionDays,
        convocationMinWorkingDays: company.convocationMinDays,
        decisionMaxCalendarDays: company.decisionMaxDays,
      },
    },
    teamMembers: teamMembers.slice(0, 40).map((m) => ({
      name: m.name,
      email: m.email,
      role: m.role,
      title: m.title,
      department: m.department,
      active: m.active,
      hasSignature: Boolean(m.signatureDataUrl),
    })),
    employees: employees.slice(0, 140).map((e) => ({
      mec: e.mecNumber,
      name: e.fullName,
      dept: e.department,
      role: e.role,
      admissionDate: e.admissionDate,
      contractType: e.contractType,
      status: e.status,
      cessationReason: e.cessationReason || '',
      cessatedAtIso: e.cessatedAtIso || '',
      maritalStatus: e.maritalStatus,
      phone: e.phone,
      email: e.email,
      workLocation: e.workLocation,
      supervisor: e.supervisor,
      baseSalaryAOA: e.baseSalary,
    })),
    warnings: warnings.slice(0, 80).map((w) => ({
      code: w.code,
      employeeName: w.employeeName,
      mec: w.employeeMec,
      dept: w.employeeDepartment,
      template: w.templateType,
      severity: w.severity,
      infractionDate: w.infractionDate,
      issuedDate: w.issuedDate,
      status: w.status,
      issuer: w.issuerName || '',
      legalBasis: w.legalBasis,
      summary: (w.infractionSummary || '').slice(0, 220),
    })),
    processes: processes.slice(0, 80).map((p) => ({
      id: p.id,
      code: p.code,
      employeeName: p.employeeName,
      mec: p.employeeMec,
      dept: p.employeeDepartment,
      instructor: p.instructorName,
      instructorEmail: p.instructorEmail || '',
      category: p.infractionCategory,
      infractionDate: p.infractionDate,
      knowledgeDate: p.knowledgeDate,
      phase: p.currentPhase,
      status: p.status,
      preventiveSuspension: p.preventiveSuspension,
      convocationDate: p.convocationDate,
      interviewDate: p.interviewDate,
      interviewTime: p.interviewTime,
      interviewLocation: p.interviewLocation,
      workerPresent: p.workerPresent,
      finalMeasure: p.finalMeasure,
      decisionDate: p.decisionDate,
      factsPreview: (p.factsInput || '').slice(0, 220),
      completedDocs: {
        abertura: Boolean(p.docAbertura),
        convocatoria: Boolean(p.docConvocatoria),
        entrevista: Boolean(p.docEntrevista),
        acta: Boolean(p.docActa),
        relatorio: Boolean(p.docRelatorio),
        decisao: Boolean(p.docDecisao),
      },
    })),
    followUps: followUps.slice(0, 80).map((f) => ({
      processId: f.processId,
      processCode: f.processCode,
      employeeName: f.employeeName,
      type: f.entryType,
      title: f.title,
      assignedTo: f.assignedToName,
      dueDate: f.dueDate,
      priority: f.priority,
      status: f.status,
      completedAt: f.completedAt,
      notes: (f.notes || '').slice(0, 180),
    })),
    settlements: settlements.slice(0, 40).map((s) => ({
      employeeName: s.employeeName,
      mec: s.employeeMec,
      dept: s.employeeDepartment,
      processCode: s.processCode,
      reason: s.cessationReason,
      cessationDate: s.cessationDate,
      totalGrossKz: s.totalGross,
    })),
    activeAlerts: alerts.slice(0, 30).map((a) => ({
      severity: a.severity,
      category: a.category,
      title: a.title,
      body: a.body,
      date: a.dateLabel,
      processId: a.processId,
    })),
    legislationLibrary: getActiveLegislationSources()
      .slice(0, 12)
      .map((s) => ({
        title: s.title,
        diplomaRef: s.diplomaRef || '',
        sourceType: s.sourceType,
        url: s.url || '',
        excerpt: (s.contentText || '').slice(0, 800),
      })),
  };
}

const VALID_NAV_SECTIONS: Set<string> = new Set([
  'inicio',
  'base_dados',
  'advertencias',
  'processos',
  'fecho_contas',
  'atribuicoes',
  'relatorios',
  'definicoes',
]);

export function parseLexinaReply(rawText: string): {
  cleanText: string;
  actions: LexinaAction[];
} {
  const actions: LexinaAction[] = [];
  const seen = new Set<string>();

  const cleanText = rawText
    .replace(/\[\[(NAV|PD):([^|\]]+)\|([^\]]+)\]\]/g, (_match, kind, target, label) => {
      const cleanTarget = String(target).trim();
      const cleanLabel = String(label).trim();
      const key = `${kind}:${cleanTarget}`;
      if (!seen.has(key) && cleanLabel) {
        if (kind === 'NAV' && VALID_NAV_SECTIONS.has(cleanTarget)) {
          seen.add(key);
          actions.push({ type: 'nav', target: cleanTarget, label: cleanLabel });
        } else if (kind === 'PD' && cleanTarget) {
          seen.add(key);
          actions.push({ type: 'pd', target: cleanTarget, label: cleanLabel });
        }
      }
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanText, actions: actions.slice(0, 3) };
}
