import type {
  AttendanceRecord,
  DisciplinaryProcess,
  Employee,
  SalesTargetRecord,
  WarningRecord,
  WorkerActivityRsvpRecord,
  WorkerDeliveryRecord,
  WorkerFeedbackRecord,
  WorkerGamificationBadgeId,
  WorkerGamificationProfile,
  WorkerGamificationTier,
  WorkerLeaderboardEntry,
  WorkerMuralComment,
  WorkerMuralReaction,
  WorkerPersonalDocRecord,
  WorkerPortalProfile,
  WorkerTaskRecord,
} from '../types';

export interface GamificationTierMeta {
  id: WorkerGamificationTier;
  label: string;
  shortLabel: string;
  minScore: number;
  maxScore: number;
  description: string;
  badgeBgClass: string;
  badgeTextClass: string;
  borderClass: string;
  barClass: string;
}

export const GAMIFICATION_TIER_META: Record<WorkerGamificationTier, GamificationTierMeta> = {
  diamante: {
    id: 'diamante',
    label: 'Diamante · Exemplar',
    shortLabel: 'Diamante',
    minScore: 88,
    maxScore: 100,
    description:
      'Conduta disciplinar irrepreensível (ficha limpa) aliada a elevada interacção positiva com a empresa.',
    badgeBgClass: 'bg-sky-50',
    badgeTextClass: 'text-sky-800',
    borderClass: 'border-sky-200',
    barClass: 'bg-sky-600',
  },
  ouro: {
    id: 'ouro',
    label: 'Ouro · Destaque',
    shortLabel: 'Ouro',
    minScore: 74,
    maxScore: 87,
    description:
      'Registo disciplinar limpo e participação consistente nas iniciativas e comunicações da empresa.',
    badgeBgClass: 'bg-amber-50',
    badgeTextClass: 'text-amber-800',
    borderClass: 'border-amber-200',
    barClass: 'bg-amber-500',
  },
  prata: {
    id: 'prata',
    label: 'Prata · Bom Comportamento',
    shortLabel: 'Prata',
    minScore: 58,
    maxScore: 73,
    description:
      'Comportamento profissional estável, com potencial para elevar a classificação através de maior participação.',
    badgeBgClass: 'bg-slate-100',
    badgeTextClass: 'text-slate-700',
    borderClass: 'border-slate-300',
    barClass: 'bg-slate-500',
  },
  bronze: {
    id: 'bronze',
    label: 'Bronze · Regular',
    shortLabel: 'Bronze',
    minScore: 40,
    maxScore: 57,
    description:
      'Classificação reduzida por ocorrência disciplinar registada ou em curso. Recomenda-se reforço da conformidade interna.',
    badgeBgClass: 'bg-orange-50',
    badgeTextClass: 'text-orange-800',
    borderClass: 'border-orange-200',
    barClass: 'bg-orange-500',
  },
  acompanhamento: {
    id: 'acompanhamento',
    label: 'Em Acompanhamento',
    shortLabel: 'Acompanhamento',
    minScore: 0,
    maxScore: 39,
    description:
      'Classificação severamente impactada por infracção grave, sanção disciplinar ou reincidência que exige acompanhamento.',
    badgeBgClass: 'bg-rose-50',
    badgeTextClass: 'text-rose-800',
    borderClass: 'border-rose-200',
    barClass: 'bg-rose-600',
  },
};

export interface GamificationBadgeMeta {
  id: WorkerGamificationBadgeId;
  label: string;
  description: string;
}

export const GAMIFICATION_BADGE_META: Record<WorkerGamificationBadgeId, GamificationBadgeMeta> = {
  conduta_exemplar: {
    id: 'conduta_exemplar',
    label: 'Conduta Exemplar',
    description: 'Zero advertências, zero processos disciplinares sancionados e pontuação global igual ou superior a 85.',
  },
  ficha_limpa: {
    id: 'ficha_limpa',
    label: 'Registo Disciplinar Limpo',
    description: 'Sem qualquer advertência activa ou processo disciplinar pendente/sancionado.',
  },
  participacao_activa: {
    id: 'participacao_activa',
    label: 'Participação Activa',
    description: 'Interacção consistente no Mural corporativo (mínimo 3 reacções ou comentários).',
  },
  presenca_comprometida: {
    id: 'presenca_comprometida',
    label: 'Presença Comprometida',
    description: 'Confirmação de presença em actividades laborais ou extra-laborais da empresa.',
  },
  voz_construtiva: {
    id: 'voz_construtiva',
    label: 'Voz Construtiva',
    description: 'Partilha de sugestões de melhoria ou reconhecimentos através do canal institucional.',
  },
  documentacao_em_dia: {
    id: 'documentacao_em_dia',
    label: 'Documentação em Dia',
    description: 'Documentos pessoais submetidos e validados pelos Recursos Humanos.',
  },
  comunicacao_diligente: {
    id: 'comunicacao_diligente',
    label: 'Comunicação Diligente',
    description: 'Leitura e confirmação atempada de documentos oficiais recebidos da empresa.',
  },
  executor_exemplar: {
    id: 'executor_exemplar',
    label: 'Executor Exemplar',
    description: 'Média de avaliação igual ou superior a 4,5 estrelas nas tarefas atribuídas.',
  },
  resposta_relampago: {
    id: 'resposta_relampago',
    label: 'Resposta Ágil (< 24h)',
    description: 'Aceitação ou justificação célere das tarefas dentro do prazo regulamentar de 24 horas.',
  },
  pontualidade_tarefas: {
    id: 'pontualidade_tarefas',
    label: 'Cumprimento de Prazos',
    description: 'Tarefas concluídas dentro do prazo definido e zero entregas em atraso.',
  },
  pontualidade_exemplar: {
    id: 'pontualidade_exemplar',
    label: 'Pontualidade Exemplar',
    description: 'Zero atrasos injustificados registados no controlo de assiduidade da empresa.',
  },
  assiduidade_exemplar: {
    id: 'assiduidade_exemplar',
    label: 'Assiduidade Exemplar',
    description: 'Zero faltas injustificadas registadas no controlo de presenças.',
  },
  meta_alcancada: {
    id: 'meta_alcancada',
    label: 'Meta Comercial Atingida',
    description: 'Pelo menos uma meta de venda periódica avaliada como atingida (100%+) ou superada.',
  },
  meta_superada: {
    id: 'meta_superada',
    label: 'Superação de Metas',
    description: 'Desempenho comercial de destaque com meta de venda superada (≥ 110%).',
  },
};

const IGNORED_WARNING_STATUSES = new Set(['rascunho', 'cancelada', 'anulada']);
const IGNORED_PROCESS_STATUSES = new Set(['cancelado', 'anulado']);

function normalizeText(value: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function isCountableWarning(warning: WarningRecord): boolean {
  const st = normalizeText(warning.status);
  return !IGNORED_WARNING_STATUSES.has(st);
}

export function isAbsolvedOrArchivedWithoutSanction(proc: DisciplinaryProcess): boolean {
  const decision = normalizeText(proc.finalMeasure);
  if (!decision) return false;
  return (
    decision.includes('arquivamento') ||
    decision.includes('sem sancao') ||
    decision.includes('absolvicao') ||
    decision.includes('improcedente') ||
    decision.includes('inocente')
  );
}

export function isDismissalSanction(proc: DisciplinaryProcess): boolean {
  const decision = normalizeText(proc.finalMeasure);
  return decision.includes('despedimento');
}

function isSalaryReductionOrSuspensionSanction(proc: DisciplinaryProcess): boolean {
  const decision = normalizeText(proc.finalMeasure);
  return (
    decision.includes('reducao') ||
    decision.includes('salario') ||
    decision.includes('remunerac') ||
    decision.includes('suspensao')
  );
}

function isVerbalAdmonitionSanction(proc: DisciplinaryProcess): boolean {
  const decision = normalizeText(proc.finalMeasure);
  return decision.includes('admoestacao verbal') || decision.includes('repreensao verbal');
}

/**
 * Determines whether a disciplinary process should penalize the worker's standing.
 * - Cancelado / Anulado: NEVER counts.
 * - Concluído with Arquivamento / Sem Sanção / Absolvição: NEVER counts.
 * - Arquivado WITHOUT a recorded sanction (empty finalMeasure or absolved): NEVER counts.
 * - Arquivado WITH an explicit sanction or Concluído with sanction: counts as concluded sanction.
 * - Em Curso / Suspenso: counts as active process under investigation.
 */
export function isCountableProcess(proc: DisciplinaryProcess): boolean {
  const st = normalizeText(proc.status);
  if (IGNORED_PROCESS_STATUSES.has(st)) return false;
  if (st === 'concluido') {
    return !isAbsolvedOrArchivedWithoutSanction(proc);
  }
  if (st === 'arquivado') {
    const decision = normalizeText(proc.finalMeasure);
    if (!decision) return false;
    return !isAbsolvedOrArchivedWithoutSanction(proc);
  }
  return true;
}

export function isProcessConcludedSanction(proc: DisciplinaryProcess): boolean {
  const st = normalizeText(proc.status);
  return st === 'concluido' || st === 'arquivado';
}

export function computeProcessPenalty(proc: DisciplinaryProcess): number {
  if (!isCountableProcess(proc)) return 0;
  if (isProcessConcludedSanction(proc)) {
    if (isDismissalSanction(proc)) return 42;
    if (isSalaryReductionOrSuspensionSanction(proc)) return 28;
    if (isVerbalAdmonitionSanction(proc)) return 12;
    // Admoestação Registada / Advertência Escrita or other formal sanction
    return 20;
  }
  // Active process (Em Curso / Suspenso) — presumption of innocence, stronger impact if preventive suspension
  return proc.preventiveSuspension ? 22 : 16;
}

export function isCountableDeliveryAcknowledgement(del: WorkerDeliveryRecord): boolean {
  if (del.requiresAcknowledgement) {
    return del.status === 'confirmado';
  }
  return del.status === 'confirmado' || del.status === 'lido';
}

export interface DisciplinaryCeilingContext {
  warningsLightCount: number;
  warningsModerateCount: number;
  warningsGraveCount: number;
  warningsTotalCount: number;
  warningsPenalty: number;
  processesActiveCount: number;
  processesConcludedCount: number;
  processesTotalCount: number;
  processesPenalty: number;
  hasDismissal?: boolean;
  hasSevereSanction?: boolean;
  isEmployeeSuspended?: boolean;
  tardinessUnjustifiedCount?: number;
  absencesUnjustifiedCount?: number;
  attendancePenalty?: number;
}

/**
 * Returns the maximum interaction points (0..35) allowed given the worker's disciplinary standing.
 * Guarantees that positive portal clicks can reward good workers up to 100/100 (5.0★ Diamante),
 * while preventing serious disciplinary infractions from being masked by portal clicks.
 * Also preserves exact arithmetic consistency: totalScore === disciplineScore + interactionScore.
 */
export function resolveInteractionCapForConduct(ctx: DisciplinaryCeilingContext): number {
  const totalPenalty = ctx.warningsPenalty + ctx.processesPenalty;
  const hasCleanRecord =
    ctx.warningsTotalCount === 0 &&
    ctx.processesTotalCount === 0 &&
    !ctx.isEmployeeSuspended &&
    (ctx.absencesUnjustifiedCount ?? 0) === 0 &&
    (ctx.tardinessUnjustifiedCount ?? 0) <= 1;

  if (hasCleanRecord) return 35;

  // Severe misconduct: dismissal sanction, 2+ grave warnings, or heavy accumulated penalty
  if (ctx.hasDismissal || ctx.warningsGraveCount >= 2 || totalPenalty >= 42) {
    return 10;
  }

  // Serious misconduct: 1 grave warning, active disciplinary process, salary reduction, or penalty >= 26
  if (
    ctx.warningsGraveCount >= 1 ||
    ctx.processesActiveCount >= 1 ||
    ctx.hasSevereSanction ||
    totalPenalty >= 26
  ) {
    return 16;
  }

  // Moderate misconduct: moderate warning, concluded mild/moderate process, or suspended status
  if (
    ctx.warningsModerateCount >= 1 ||
    ctx.processesConcludedCount >= 1 ||
    ctx.isEmployeeSuspended
  ) {
    return 20;
  }

  // Repeated unjustified absences/delays without formal sanction slightly moderate max ceiling
  if (
    ctx.warningsTotalCount === 0 &&
    ctx.processesTotalCount === 0 &&
    !ctx.isEmployeeSuspended
  ) {
    return (ctx.absencesUnjustifiedCount ?? 0) >= 2 || (ctx.tardinessUnjustifiedCount ?? 0) >= 4
      ? 26
      : 31;
  }

  // Light warning only
  return 24;
}

export function resolveGamificationTier(
  score: number,
  conduct?: Partial<DisciplinaryCeilingContext>
): WorkerGamificationTier {
  const warningsTotal = conduct?.warningsTotalCount ?? 0;
  const warningsGrave = conduct?.warningsGraveCount ?? 0;
  const processesActive = conduct?.processesActiveCount ?? 0;
  const processesTotal = conduct?.processesTotalCount ?? 0;
  const totalPenalty = (conduct?.warningsPenalty ?? 0) + (conduct?.processesPenalty ?? 0);
  const isClean = warningsTotal === 0 && processesTotal === 0 && !conduct?.isEmployeeSuspended;

  // Severe disciplinary ceiling: dismissal or severe recidivism always requires acompanhamento
  if (conduct?.hasDismissal || warningsGrave >= 2 || totalPenalty >= 42) {
    return 'acompanhamento';
  }

  // Diamante & Ouro strictly require clean disciplinary standing
  if (score >= 88 && isClean) return 'diamante';
  if (score >= 74 && isClean) return 'ouro';

  // Grave warning, active process, or severe sanction can NEVER exceed Bronze
  const blockedFromPrata =
    warningsGrave >= 1 ||
    processesActive >= 1 ||
    Boolean(conduct?.hasSevereSanction) ||
    totalPenalty >= 26;

  if (score >= 58 && !blockedFromPrata) return 'prata';
  if (score >= 40) return 'bronze';
  return 'acompanhamento';
}

export function computeStarsFromScore(score: number): number {
  const clamped = Math.max(0, Math.min(100, score));
  const raw = 1 + (clamped / 100) * 4;
  return Math.max(1, Math.min(5, Math.round(raw * 10) / 10));
}

export interface WorkerTaskPerformanceMetrics {
  tasksScore: number; // 0..22 positive points
  tasksPenalty: number; // 0..10 deductions for overdue / expired 24h / poor ratings
  tasksAssignedCount: number;
  tasksAcceptedOnTimeCount: number;
  tasksFastResponseCount: number; // responded in <= 6h
  tasksLateResponseCount: number; // responded > 24h or expired pending > 24h
  tasksCompletedCount: number;
  tasksCompletedOnTimeCount: number;
  tasksOverdueCount: number;
  tasksEvaluatedCount: number;
  tasksAvgRating: number; // 0..5
}

/**
 * Determines whether a task counts toward a worker's objective gamification & evaluation score:
 *  - Manager-assigned tasks (or legacy tasks without `origin`) count unless explicitly excluded.
 *  - Worker self-created tasks (`origin === 'worker_self'`) ONLY count when submitted to the
 *    hierarchical superior AND explicitly approved (`requiresManagerApproval && approvalStatus === 'aprovada' && countsForGamification`).
 *  - Personal self-tasks without approval (or declined) never affect gamification.
 */
export function isTaskEligibleForGamification(t: WorkerTaskRecord): boolean {
  if (t.deletedAtIso || t.status === 'cancelada') return false;
  if (t.assigneeType !== 'worker') return false;
  if (t.origin === 'worker_self') {
    return Boolean(
      t.requiresManagerApproval &&
        t.approvalStatus === 'aprovada' &&
        t.countsForGamification
    );
  }
  return t.countsForGamification !== false;
}

/**
 * Computes objective task performance metrics for a single worker from their eligible tasks:
 *  - Evaluations (1–5★): up to +12 pts (4–5★ reward; 1–2★ deduct)
 *  - Deadline compliance: up to +6 pts (on-time completions reward; overdue active/late completions deduct)
 *  - 24h acceptance / timely justification speed (manager-assigned tasks): up to +4 pts (<6h fast response bonus; >24h or expired deduct)
 */
export function computeWorkerTaskMetrics(
  empTasks: WorkerTaskRecord[],
  nowIso?: string
): WorkerTaskPerformanceMetrics {
  const activeTasks = empTasks.filter(isTaskEligibleForGamification);
  if (activeTasks.length === 0) {
    return {
      tasksScore: 0,
      tasksPenalty: 0,
      tasksAssignedCount: 0,
      tasksAcceptedOnTimeCount: 0,
      tasksFastResponseCount: 0,
      tasksLateResponseCount: 0,
      tasksCompletedCount: 0,
      tasksCompletedOnTimeCount: 0,
      tasksOverdueCount: 0,
      tasksEvaluatedCount: 0,
      tasksAvgRating: 0,
    };
  }

  const nowDate = nowIso ? new Date(nowIso) : new Date();
  const nowMs = nowDate.getTime();
  const todayStr = nowDate.toISOString().slice(0, 10);

  let tasksAcceptedOnTimeCount = 0;
  let tasksFastResponseCount = 0;
  let tasksLateResponseCount = 0;
  let tasksCompletedCount = 0;
  let tasksCompletedOnTimeCount = 0;
  let tasksOverdueCount = 0;
  let tasksEvaluatedCount = 0;
  let totalStars = 0;
  let lowRatingsCount = 0;

  for (const t of activeTasks) {
    const isSelfProposed = t.origin === 'worker_self';
    const responded =
      t.status === 'em_curso' ||
      t.status === 'concluida' ||
      t.status === 'avaliada' ||
      t.status === 'recusada';

    if (!isSelfProposed) {
      if (responded) {
        if (t.respondedWithin24h) {
          tasksAcceptedOnTimeCount++;
          if (t.responseHours >= 0 && t.responseHours <= 6) {
            tasksFastResponseCount++;
          }
        } else {
          tasksLateResponseCount++;
        }
      } else if (t.status === 'aguarda_aceitacao') {
        const acceptDeadlineMs = new Date(t.acceptDeadlineIso).getTime();
        if (Number.isFinite(acceptDeadlineMs) && nowMs > acceptDeadlineMs) {
          tasksLateResponseCount++;
        }
      }
    }

    if (t.status === 'concluida' || t.status === 'avaliada') {
      tasksCompletedCount++;
      if (t.completedOnTime) {
        tasksCompletedOnTimeCount++;
      } else {
        tasksOverdueCount++;
      }
    } else if (t.status === 'em_curso' && t.dueDate && todayStr > t.dueDate) {
      tasksOverdueCount++;
    }

    if (t.status === 'avaliada' && t.evaluationStars >= 1) {
      tasksEvaluatedCount++;
      totalStars += t.evaluationStars;
      if (t.evaluationStars <= 2) {
        lowRatingsCount++;
      }
    }
  }

  const tasksAvgRating =
    tasksEvaluatedCount > 0
      ? Math.round((totalStars / tasksEvaluatedCount) * 10) / 10
      : 0;

  // Evaluation points (0..12): scales with avg rating and volume
  let evalPts = 0;
  if (tasksEvaluatedCount > 0) {
    const ratingFactor = Math.max(0, (tasksAvgRating - 2) / 3); // 2★ -> 0, 5★ -> 1
    const volumeFactor = Math.min(1, 0.65 + tasksEvaluatedCount * 0.175); // 1 task -> 0.825, 2+ -> 1.0
    evalPts = Math.round(ratingFactor * volumeFactor * 12);
  }

  // Deadline compliance points (0..6)
  const deadlinePts = Math.min(6, tasksCompletedOnTimeCount * 2.5);

  // Speed in accepting or justifying within 24h (0..4)
  const speedPts = Math.min(
    4,
    tasksAcceptedOnTimeCount * 1.2 + tasksFastResponseCount * 0.8
  );

  const tasksScore = Math.max(0, Math.min(22, Math.round(evalPts + deadlinePts + speedPts)));

  // Penalties (0..10): overdue deadlines, missed 24h response window, poor evaluations (1-2★)
  const tasksPenalty = Math.max(
    0,
    Math.min(10, tasksOverdueCount * 3 + tasksLateResponseCount * 2 + lowRatingsCount * 3)
  );

  return {
    tasksScore,
    tasksPenalty,
    tasksAssignedCount: activeTasks.length,
    tasksAcceptedOnTimeCount,
    tasksFastResponseCount,
    tasksLateResponseCount,
    tasksCompletedCount,
    tasksCompletedOnTimeCount,
    tasksOverdueCount,
    tasksEvaluatedCount,
    tasksAvgRating,
  };
}

export interface WorkerAttendanceMetrics {
  tardinessCount: number;
  tardinessUnjustifiedCount: number;
  absencesCount: number;
  absencesUnjustifiedCount: number;
  attendanceBonus: number; // 0..4
  attendancePenalty: number; // 0..22
}

export function computeWorkerAttendanceMetrics(
  empAttendance: AttendanceRecord[],
  isEmployeeSuspended = false
): WorkerAttendanceMetrics {
  let tardinessCount = 0;
  let tardinessUnjustifiedCount = 0;
  let absencesCount = 0;
  let absencesUnjustifiedCount = 0;

  for (const rec of empAttendance) {
    if (rec.recordType === 'atraso') {
      tardinessCount += 1;
      if (rec.justified === 'Injustificada') {
        tardinessUnjustifiedCount += 1;
      }
    } else if (rec.recordType === 'falta') {
      absencesCount += 1;
      if (rec.justified === 'Injustificada') {
        absencesUnjustifiedCount += 1;
      }
    }
  }

  const attendancePenalty = Math.max(
    0,
    Math.min(22, Math.round(tardinessUnjustifiedCount * 2.5 + absencesUnjustifiedCount * 5))
  );
  const attendanceBonus =
    tardinessUnjustifiedCount === 0 && absencesUnjustifiedCount === 0 && !isEmployeeSuspended
      ? 4
      : 0;

  return {
    tardinessCount,
    tardinessUnjustifiedCount,
    absencesCount,
    absencesUnjustifiedCount,
    attendanceBonus,
    attendancePenalty,
  };
}

export interface WorkerSalesMetrics {
  salesTargetEnabled: boolean;
  salesTargetsTotal: number;
  salesTargetsAchieved: number;
  salesTargetsExceeded: number;
  salesTargetsMissed: number;
  salesScore: number; // 0..16
  salesPenalty: number; // 0..8
}

export function computeWorkerSalesMetrics(
  emp: Pick<Employee, 'hasSalesTarget'>,
  empSalesTargets: SalesTargetRecord[]
): WorkerSalesMetrics {
  const nonCancelled = empSalesTargets.filter((t) => !t.deletedAtIso && t.status !== 'cancelada');
  const salesTargetEnabled = Boolean(emp.hasSalesTarget) || nonCancelled.length > 0;

  if (!salesTargetEnabled && nonCancelled.length === 0) {
    return {
      salesTargetEnabled: false,
      salesTargetsTotal: 0,
      salesTargetsAchieved: 0,
      salesTargetsExceeded: 0,
      salesTargetsMissed: 0,
      salesScore: 0,
      salesPenalty: 0,
    };
  }

  let salesTargetsAchieved = 0;
  let salesTargetsExceeded = 0;
  let salesTargetsMissed = 0;
  let rawScore = 0;
  let rawPenalty = 0;

  for (const target of nonCancelled) {
    if (target.status !== 'avaliada') continue;
    if (target.outcome === 'superada') {
      salesTargetsAchieved += 1;
      salesTargetsExceeded += 1;
      rawScore += 6;
    } else if (target.outcome === 'atingida') {
      salesTargetsAchieved += 1;
      rawScore += 4;
    } else if (target.outcome === 'parcial') {
      rawScore += 1;
    } else if (target.outcome === 'nao_atingida') {
      salesTargetsMissed += 1;
      rawPenalty += 4;
    }
  }

  return {
    salesTargetEnabled,
    salesTargetsTotal: nonCancelled.length,
    salesTargetsAchieved,
    salesTargetsExceeded,
    salesTargetsMissed,
    salesScore: Math.max(0, Math.min(16, Math.round(rawScore))),
    salesPenalty: Math.max(0, Math.min(8, Math.round(rawPenalty))),
  };
}

export function computeRawInteractionScore(counts: {
  portalActivatedBonus: number;
  muralReactionsCount: number;
  muralCommentsCount: number;
  activitiesConfirmedCount: number;
  feedbackSubmittedCount: number;
  feedbackImplementedCount: number;
  personalDocsValidatedCount: number;
  deliveriesConfirmedCount: number;
  tasksScore?: number;
  tasksPenalty?: number;
  salesScore?: number;
  salesPenalty?: number;
}): {
  rawInteractionScore: number;
  muralPts: number;
  activitiesPts: number;
  feedbackPts: number;
  docsPts: number;
  deliveriesPts: number;
  tasksNetPts: number;
  salesNetPts: number;
} {
  const muralPts =
    Math.min(6, counts.muralReactionsCount * 2) + Math.min(9, counts.muralCommentsCount * 3);
  const activitiesPts = Math.min(8, counts.activitiesConfirmedCount * 4);
  const feedbackPts = Math.min(
    8,
    counts.feedbackSubmittedCount * 3 + counts.feedbackImplementedCount * 3
  );
  const docsPts = Math.min(5, counts.personalDocsValidatedCount * 2.5);
  const deliveriesPts = Math.min(5, counts.deliveriesConfirmedCount * 2);
  const tasksNetPts = (counts.tasksScore ?? 0) - (counts.tasksPenalty ?? 0);
  const salesNetPts = (counts.salesScore ?? 0) - (counts.salesPenalty ?? 0);

  const rawInteractionScore = Math.max(
    0,
    Math.min(
      35,
      Math.round(
        counts.portalActivatedBonus +
          muralPts +
          activitiesPts +
          feedbackPts +
          docsPts +
          deliveriesPts +
          tasksNetPts +
          salesNetPts
      )
    )
  );

  return {
    rawInteractionScore,
    muralPts,
    activitiesPts,
    feedbackPts,
    docsPts,
    deliveriesPts,
    tasksNetPts,
    salesNetPts,
  };
}

export function computeBadgesForMetrics(params: {
  totalScore: number;
  warningsTotalCount: number;
  processesTotalCount: number;
  isEmployeeSuspended?: boolean;
  tardinessUnjustifiedCount?: number;
  absencesUnjustifiedCount?: number;
  muralReactionsCount: number;
  muralCommentsCount: number;
  activitiesConfirmedCount: number;
  feedbackSubmittedCount: number;
  personalDocsValidatedCount: number;
  deliveriesConfirmedCount: number;
  tasksEvaluatedCount?: number;
  tasksAvgRating?: number;
  tasksAcceptedOnTimeCount?: number;
  tasksFastResponseCount?: number;
  tasksLateResponseCount?: number;
  tasksCompletedOnTimeCount?: number;
  tasksOverdueCount?: number;
  salesTargetsAchieved?: number;
  salesTargetsExceeded?: number;
}): WorkerGamificationBadgeId[] {
  const badges: WorkerGamificationBadgeId[] = [];
  if (params.warningsTotalCount === 0 && params.processesTotalCount === 0) {
    if (!params.isEmployeeSuspended && params.totalScore >= 85) {
      badges.push('conduta_exemplar');
    }
    badges.push('ficha_limpa');
  }
  if (!params.isEmployeeSuspended && (params.tardinessUnjustifiedCount ?? 0) === 0) {
    badges.push('pontualidade_exemplar');
  }
  if (!params.isEmployeeSuspended && (params.absencesUnjustifiedCount ?? 0) === 0) {
    badges.push('assiduidade_exemplar');
  }
  if (params.muralReactionsCount + params.muralCommentsCount >= 3) {
    badges.push('participacao_activa');
  }
  if (params.activitiesConfirmedCount >= 1) {
    badges.push('presenca_comprometida');
  }
  if (params.feedbackSubmittedCount >= 1) {
    badges.push('voz_construtiva');
  }
  if (params.personalDocsValidatedCount >= 1) {
    badges.push('documentacao_em_dia');
  }
  if (params.deliveriesConfirmedCount >= 1) {
    badges.push('comunicacao_diligente');
  }
  if ((params.tasksEvaluatedCount ?? 0) >= 1 && (params.tasksAvgRating ?? 0) >= 4.5) {
    badges.push('executor_exemplar');
  }
  if (
    ((params.tasksFastResponseCount ?? 0) >= 1 || (params.tasksAcceptedOnTimeCount ?? 0) >= 2) &&
    (params.tasksLateResponseCount ?? 0) === 0
  ) {
    badges.push('resposta_relampago');
  }
  if ((params.tasksCompletedOnTimeCount ?? 0) >= 1 && (params.tasksOverdueCount ?? 0) === 0) {
    badges.push('pontualidade_tarefas');
  }
  if ((params.salesTargetsAchieved ?? 0) >= 1) {
    badges.push('meta_alcancada');
  }
  if ((params.salesTargetsExceeded ?? 0) >= 1) {
    badges.push('meta_superada');
  }
  return badges;
}

export function resolveCoachingProgression(params: {
  totalScore: number;
  tier: WorkerGamificationTier;
  warningsTotal: number;
  processesTotal: number;
  isEmployeeSuspended?: boolean;
  tardinessUnjustified: number;
  absencesUnjustified: number;
  salesTargetEnabled: boolean;
  salesTargetsTotal: number;
  salesTargetsMissed: number;
  salesTargetsAchieved: number;
  tasksOverdue: number;
  muralActivityCount: number;
  activitiesConfirmedCount: number;
  feedbackSubmittedCount: number;
  personalDocsValidatedCount: number;
}): {
  nextTierLabel: string;
  pointsToNextTier: number;
  improvementTip: string;
} {
  const {
    totalScore,
    tier,
    warningsTotal,
    processesTotal,
    isEmployeeSuspended,
    tardinessUnjustified,
    absencesUnjustified,
    salesTargetEnabled,
    salesTargetsTotal,
    salesTargetsMissed,
    salesTargetsAchieved,
    tasksOverdue,
    muralActivityCount,
    activitiesConfirmedCount,
    feedbackSubmittedCount,
    personalDocsValidatedCount,
  } = params;

  const isClean = warningsTotal === 0 && processesTotal === 0 && !isEmployeeSuspended;

  let nextTierLabel = 'Nível Máximo (Diamante)';
  let pointsToNextTier = 0;

  if (!isClean) {
    nextTierLabel = 'Consolidação de Conduta';
    pointsToNextTier = 0;
  } else if (tier === 'acompanhamento') {
    nextTierLabel = 'Bronze';
    pointsToNextTier = Math.max(1, 40 - totalScore);
  } else if (tier === 'bronze') {
    nextTierLabel = 'Prata';
    pointsToNextTier = Math.max(1, 58 - totalScore);
  } else if (tier === 'prata') {
    nextTierLabel = 'Ouro';
    pointsToNextTier = Math.max(1, 74 - totalScore);
  } else if (tier === 'ouro') {
    nextTierLabel = 'Diamante';
    pointsToNextTier = Math.max(1, 88 - totalScore);
  } else {
    nextTierLabel = 'Nível Máximo (Diamante)';
    pointsToNextTier = 0;
  }

  let improvementTip = '';
  if (!isClean) {
    improvementTip =
      'Mantenha assiduidade regular, cumpra prazos de tarefas e metas atribuídas para fortalecer o seu mérito enquanto a conduta regulariza.';
  } else if (absencesUnjustified > 0 || tardinessUnjustified > 0) {
    improvementTip =
      'Evite novos atrasos ou faltas injustificadas: justifique ocorrências no Portal para proteger o bónus de +4 pts de Assiduidade Exemplar.';
  } else if (salesTargetEnabled && salesTargetsMissed > 0) {
    improvementTip =
      'Foque-se em superar a próxima meta de venda (+4 a +6 pts por avaliação) para compensar resultados anteriores e conquistar distintivos comerciais.';
  } else if (tasksOverdue > 0) {
    improvementTip =
      'Regularize tarefas com prazo vencido e responda às atribuições em menos de 24h para recuperar pontos de execução.';
  } else if (salesTargetEnabled && salesTargetsTotal > 0 && salesTargetsAchieved === 0) {
    improvementTip =
      'Alcance ou supere a sua meta de venda em curso (+4 a +6 pts) e partilhe acções no Mural para subir rapidamente de nível.';
  } else if (muralActivityCount < 3) {
    improvementTip =
      'Reaja e comente nas publicações do Mural corporativo (+2/+3 pts) para desbloquear o distintivo Participação Activa.';
  } else if (activitiesConfirmedCount === 0) {
    improvementTip =
      'Confirme presença numa Actividade da empresa (+4 pts) para somar pontos fáceis e obter Presença Comprometida.';
  } else if (feedbackSubmittedCount === 0 || personalDocsValidatedCount === 0) {
    improvementTip =
      'Envie uma sugestão construtiva (+3 pts) ou mantenha documentos pessoais validados (+2,5 pts) para se aproximar do topo do ranking.';
  } else if (tier === 'diamante') {
    improvementTip =
      'Desempenho de excelência! Continue a inspirar a equipa com pontualidade, participação activa e cumprimento de objectivos.';
  } else {
    improvementTip =
      'Continue a responder rapidamente às tarefas e a participar nas iniciativas do Portal para alcançar o próximo nível.';
  }

  return {
    nextTierLabel: nextTierLabel.slice(0, 60),
    pointsToNextTier: Math.max(0, Math.min(100, pointsToNextTier)),
    improvementTip: improvementTip.slice(0, 400),
  };
}

export function buildStatusNote(params: {
  tier: WorkerGamificationTier;
  warningsTotal: number;
  warningsGrave: number;
  processesActive: number;
  processesConcluded: number;
  tardinessUnjustified?: number;
  absencesUnjustified?: number;
  salesTargetsAchieved?: number;
  salesTargetsMissed?: number;
  interactionScore: number;
  interactionWasCapped?: boolean;
  isEmployeeSuspended?: boolean;
}): string {
  const {
    tier,
    warningsTotal,
    warningsGrave,
    processesActive,
    processesConcluded,
    tardinessUnjustified = 0,
    absencesUnjustified = 0,
    salesTargetsAchieved = 0,
    salesTargetsMissed = 0,
    interactionScore,
    interactionWasCapped,
    isEmployeeSuspended,
  } = params;
  const processesTotal = processesActive + processesConcluded;

  if (warningsTotal === 0 && processesTotal === 0 && !isEmployeeSuspended) {
    if (absencesUnjustified > 0 || tardinessUnjustified > 0) {
      return `Registo disciplinar sem sanções, com impacto de assiduidade (${tardinessUnjustified} atraso(s) e ${absencesUnjustified} falta(s) injustificada(s)).`;
    }
    if (tier === 'diamante') {
      return salesTargetsAchieved > 0
        ? 'Desempenho exemplar: conduta e assiduidade irrepreensíveis, metas comerciais alcançadas e elevada interacção positiva.'
        : 'Desempenho exemplar: conduta e assiduidade totalmente limpas aliadas a elevada interacção positiva com a empresa.';
    }
    if (tier === 'ouro') {
      return 'Excelente conduta profissional e assiduidade regular, com participação consistente no portal.';
    }
    if (salesTargetsMissed > 0) {
      return 'Conduta íntegra; a avaliação recente de meta comercial reduziu a pontuação de desempenho. Continue focado nos próximos objectivos.';
    }
    return interactionScore < 9
      ? 'Conduta e assiduidade limpas (65/65). Participe no Mural, Actividades, Tarefas e Metas para alcançar Ouro ou Diamante.'
      : 'Conduta disciplinar e assiduidade limpas com participação regular nas iniciativas da empresa.';
  }

  if (isEmployeeSuspended && warningsTotal === 0 && processesTotal === 0) {
    return 'Classificação temporariamente reduzida devido ao estado de suspensão activa do vínculo laboral.';
  }

  const parts: string[] = [];
  if (processesActive > 0) parts.push(`${processesActive} processo(s) disciplinar(es) em curso`);
  if (processesConcluded > 0) parts.push(`${processesConcluded} processo(s) sancionado(s)`);
  if (warningsTotal > 0) {
    parts.push(
      `${warningsTotal} advertência(s)${warningsGrave > 0 ? ` (${warningsGrave} grave(s))` : ''}`
    );
  }
  if (absencesUnjustified > 0 || tardinessUnjustified > 0) {
    parts.push(`${tardinessUnjustified} atraso(s) / ${absencesUnjustified} falta(s) injust.`);
  }

  const capSuffix = interactionWasCapped
    ? ' O teto de pontos de interacção encontra-se limitado até regularização da conduta disciplinar.'
    : ' A boa conduta futura e participação positiva contribuem para recuperar a classificação.';

  return `Classificação reduzida por ${parts.join(' e ')}.${capSuffix}`;
}

function buildFingerprint(parts: Array<string | number>): string {
  return parts.join('|').slice(0, 128);
}

export interface ComputeWorkspaceGamificationInput {
  ownerId: string;
  vitrinaKey: string;
  employees: Employee[];
  workerPortals: WorkerPortalProfile[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  muralReactions: WorkerMuralReaction[];
  muralComments: WorkerMuralComment[];
  activityRsvps: WorkerActivityRsvpRecord[];
  feedbacks: WorkerFeedbackRecord[];
  personalDocs: WorkerPersonalDocRecord[];
  deliveries: WorkerDeliveryRecord[];
  tasks?: WorkerTaskRecord[];
  attendanceRecords?: AttendanceRecord[];
  salesTargets?: SalesTargetRecord[];
  nowIso?: string;
}

export interface WorkspaceGamificationComputedItem {
  employee: Employee;
  portal: WorkerPortalProfile | null;
  profile: WorkerGamificationProfile;
  leaderboardEntry: WorkerLeaderboardEntry | null;
  /** Global company rank (1..N across all non-terminated employees, tie-aware) for HR views */
  companyRankPosition: number;
  /** Maximum interaction points permitted given current disciplinary standing */
  interactionCap: number;
  /** Uncapped interaction score before disciplinary ceiling */
  rawInteractionScore: number;
}

/**
 * Authoritative, deterministic gamification calculation across all employees of a company.
 * Evaluates strictly real persisted records:
 *  - Pillar 1 (0–65 pts): Disciplinary & attendance integrity (55 base + 6 clean-record + 4 attendance bonus
 *    minus proportional penalties for valid warnings, active/sanctioned disciplinary processes, unjustified tardiness & absences).
 *  - Pillar 2 (0–35 pts): Corporate portal engagement, Task Performance & Periodic Sales Targets
 *    (Portal activation, Mural, Activities RSVP, constructive Suggestions/Praises, validated Personal Docs,
 *    acknowledged Official Deliveries, Tasks, and Sales Target evaluations), subject to disciplinary integrity ceilings.
 */
export function computeWorkspaceGamification(
  input: ComputeWorkspaceGamificationInput
): WorkspaceGamificationComputedItem[] {
  const {
    ownerId,
    vitrinaKey,
    employees,
    workerPortals,
    warnings,
    processes,
    muralReactions,
    muralComments,
    activityRsvps,
    feedbacks,
    personalDocs,
    deliveries,
    tasks = [],
    attendanceRecords = [],
    salesTargets = [],
  } = input;

  const computedAtIso = input.nowIso || new Date().toISOString();

  const portalByEmpId = new Map<string, WorkerPortalProfile>();
  for (const p of workerPortals) {
    // Prefer an active portal if multiple docs ever existed
    const prev = portalByEmpId.get(p.employeeId);
    if (!prev || (!prev.active && p.active)) {
      portalByEmpId.set(p.employeeId, p);
    }
  }

  // Pre-aggregate per employeeId in O(N)
  const warningsByEmp = new Map<string, WarningRecord[]>();
  for (const w of warnings) {
    if (!isCountableWarning(w)) continue;
    const list = warningsByEmp.get(w.employeeId) || [];
    list.push(w);
    warningsByEmp.set(w.employeeId, list);
  }

  const processesByEmp = new Map<string, DisciplinaryProcess[]>();
  for (const proc of processes) {
    if (!isCountableProcess(proc)) continue;
    const list = processesByEmp.get(proc.employeeId) || [];
    list.push(proc);
    processesByEmp.set(proc.employeeId, list);
  }

  const reactionsCountByEmp = new Map<string, number>();
  for (const r of muralReactions) {
    reactionsCountByEmp.set(r.employeeId, (reactionsCountByEmp.get(r.employeeId) || 0) + 1);
  }

  const commentsCountByEmp = new Map<string, number>();
  for (const c of muralComments) {
    if (c.authorType !== 'worker') continue;
    commentsCountByEmp.set(c.authorId, (commentsCountByEmp.get(c.authorId) || 0) + 1);
  }

  const rsvpConfirmedByEmp = new Map<string, number>();
  for (const rsvp of activityRsvps) {
    if (rsvp.response !== 'confirmado') continue;
    rsvpConfirmedByEmp.set(rsvp.employeeId, (rsvpConfirmedByEmp.get(rsvp.employeeId) || 0) + 1);
  }

  const feedbackSubmittedByEmp = new Map<string, number>();
  const feedbackImplementedByEmp = new Map<string, number>();
  for (const fb of feedbacks) {
    if (fb.deletedAtIso) continue;
    if (fb.kind !== 'sugestao' && fb.kind !== 'elogio') continue;
    feedbackSubmittedByEmp.set(fb.employeeId, (feedbackSubmittedByEmp.get(fb.employeeId) || 0) + 1);
    if (fb.status === 'implementada') {
      feedbackImplementedByEmp.set(
        fb.employeeId,
        (feedbackImplementedByEmp.get(fb.employeeId) || 0) + 1
      );
    }
  }

  const validatedDocsByEmp = new Map<string, number>();
  for (const docItem of personalDocs) {
    if (docItem.status !== 'validado') continue;
    validatedDocsByEmp.set(docItem.employeeId, (validatedDocsByEmp.get(docItem.employeeId) || 0) + 1);
  }

  const confirmedDeliveriesByEmp = new Map<string, number>();
  for (const del of deliveries) {
    if (isCountableDeliveryAcknowledgement(del)) {
      confirmedDeliveriesByEmp.set(
        del.employeeId,
        (confirmedDeliveriesByEmp.get(del.employeeId) || 0) + 1
      );
    }
  }

  const tasksByEmp = new Map<string, WorkerTaskRecord[]>();
  for (const t of tasks) {
    if (t.deletedAtIso || t.assigneeType !== 'worker' || !t.employeeId) continue;
    const list = tasksByEmp.get(t.employeeId) || [];
    list.push(t);
    tasksByEmp.set(t.employeeId, list);
  }

  const attendanceByEmp = new Map<string, AttendanceRecord[]>();
  for (const rec of attendanceRecords) {
    if (!rec.employeeId) continue;
    const list = attendanceByEmp.get(rec.employeeId) || [];
    list.push(rec);
    attendanceByEmp.set(rec.employeeId, list);
  }

  const salesTargetsByEmp = new Map<string, SalesTargetRecord[]>();
  for (const st of salesTargets) {
    if (st.deletedAtIso || !st.employeeId) continue;
    const list = salesTargetsByEmp.get(st.employeeId) || [];
    list.push(st);
    salesTargetsByEmp.set(st.employeeId, list);
  }

  // Only include active/suspended employees in corporate merit ranking (exclude terminated)
  const eligibleEmployees = employees.filter((e) => e.status !== 'Cessado');

  interface DraftItem {
    employee: Employee;
    portal: WorkerPortalProfile | null;
    profile: WorkerGamificationProfile;
    interactionCap: number;
    rawInteractionScore: number;
  }

  const drafts: DraftItem[] = eligibleEmployees.map((emp) => {
    const portal = portalByEmpId.get(emp.id) || null;
    const empWarnings = warningsByEmp.get(emp.id) || [];
    const empProcesses = processesByEmp.get(emp.id) || [];
    const isEmployeeSuspended = emp.status === 'Suspenso';

    // Pillar 1: Conduta & Disciplina (0..65)
    let warningsLightCount = 0;
    let warningsModerateCount = 0;
    let warningsGraveCount = 0;
    for (const w of empWarnings) {
      if (w.severity === 'Grave') warningsGraveCount++;
      else if (w.severity === 'Moderada') warningsModerateCount++;
      else warningsLightCount++;
    }
    const warningsTotalCount = empWarnings.length;
    const recidivismPenalty = warningsTotalCount >= 3 ? 5 : 0;
    const warningsPenalty = Math.min(
      65,
      warningsLightCount * 10 + warningsModerateCount * 18 + warningsGraveCount * 28 + recidivismPenalty
    );

    let processesActiveCount = 0;
    let processesConcludedCount = 0;
    let processesPenaltyRaw = 0;
    let hasDismissal = false;
    let hasSevereSanction = false;

    for (const proc of empProcesses) {
      const pen = computeProcessPenalty(proc);
      processesPenaltyRaw += pen;
      if (isProcessConcludedSanction(proc)) {
        processesConcludedCount++;
        if (isDismissalSanction(proc)) hasDismissal = true;
        if (isSalaryReductionOrSuspensionSanction(proc) || isDismissalSanction(proc)) {
          hasSevereSanction = true;
        }
      } else {
        processesActiveCount++;
        if (proc.preventiveSuspension) hasSevereSanction = true;
      }
    }
    const processesTotalCount = empProcesses.length;
    const statusSuspensionPenalty =
      isEmployeeSuspended && warningsTotalCount === 0 && processesTotalCount === 0 ? 15 : 0;
    const processesPenalty = Math.min(65, processesPenaltyRaw + statusSuspensionPenalty);

    const empAttendance = attendanceByEmp.get(emp.id) || [];
    const attendanceMetrics = computeWorkerAttendanceMetrics(empAttendance, isEmployeeSuspended);

    const disciplineBasePoints = 55;
    const cleanRecordBonus =
      warningsTotalCount === 0 && processesTotalCount === 0 && !isEmployeeSuspended ? 6 : 0;
    const disciplineScore = Math.max(
      0,
      Math.min(
        65,
        disciplineBasePoints +
          cleanRecordBonus +
          attendanceMetrics.attendanceBonus -
          warningsPenalty -
          processesPenalty -
          attendanceMetrics.attendancePenalty
      )
    );

    // Pillar 2: Engagement, Tasks & Sales Targets (0..35, capped by disciplinary integrity)
    const muralReactionsCount = reactionsCountByEmp.get(emp.id) || 0;
    const muralCommentsCount = commentsCountByEmp.get(emp.id) || 0;
    const activitiesConfirmedCount = rsvpConfirmedByEmp.get(emp.id) || 0;
    const feedbackSubmittedCount = feedbackSubmittedByEmp.get(emp.id) || 0;
    const feedbackImplementedCount = feedbackImplementedByEmp.get(emp.id) || 0;
    const personalDocsValidatedCount = validatedDocsByEmp.get(emp.id) || 0;
    const deliveriesConfirmedCount = confirmedDeliveriesByEmp.get(emp.id) || 0;
    const empTasks = tasksByEmp.get(emp.id) || [];
    const taskMetrics = computeWorkerTaskMetrics(empTasks, computedAtIso);
    const empSalesTargets = salesTargetsByEmp.get(emp.id) || [];
    const salesMetrics = computeWorkerSalesMetrics(emp, empSalesTargets);

    const hasAnyPortalActivity =
      Boolean(portal?.lastLoginAtIso) ||
      muralReactionsCount > 0 ||
      muralCommentsCount > 0 ||
      activitiesConfirmedCount > 0 ||
      feedbackSubmittedCount > 0 ||
      personalDocsValidatedCount > 0 ||
      deliveriesConfirmedCount > 0 ||
      taskMetrics.tasksAcceptedOnTimeCount > 0 ||
      taskMetrics.tasksCompletedCount > 0 ||
      salesMetrics.salesTargetsAchieved > 0;
    const portalActivatedBonus = portal && portal.active && hasAnyPortalActivity ? 6 : 0;

    const { rawInteractionScore } = computeRawInteractionScore({
      portalActivatedBonus,
      muralReactionsCount,
      muralCommentsCount,
      activitiesConfirmedCount,
      feedbackSubmittedCount,
      feedbackImplementedCount,
      personalDocsValidatedCount,
      deliveriesConfirmedCount,
      tasksScore: taskMetrics.tasksScore,
      tasksPenalty: taskMetrics.tasksPenalty,
      salesScore: salesMetrics.salesScore,
      salesPenalty: salesMetrics.salesPenalty,
    });

    const conductCtx: DisciplinaryCeilingContext = {
      warningsLightCount,
      warningsModerateCount,
      warningsGraveCount,
      warningsTotalCount,
      warningsPenalty,
      processesActiveCount,
      processesConcludedCount,
      processesTotalCount,
      processesPenalty,
      hasDismissal,
      hasSevereSanction,
      isEmployeeSuspended,
      tardinessUnjustifiedCount: attendanceMetrics.tardinessUnjustifiedCount,
      absencesUnjustifiedCount: attendanceMetrics.absencesUnjustifiedCount,
      attendancePenalty: attendanceMetrics.attendancePenalty,
    };

    const interactionCap = resolveInteractionCapForConduct(conductCtx);
    const interactionScore = Math.max(0, Math.min(interactionCap, rawInteractionScore));
    const interactionWasCapped = rawInteractionScore > interactionCap;

    const totalScore = Math.max(0, Math.min(100, Math.round(disciplineScore + interactionScore)));
    const stars = computeStarsFromScore(totalScore);
    const tier = resolveGamificationTier(totalScore, conductCtx);

    const badges = computeBadgesForMetrics({
      totalScore,
      warningsTotalCount,
      processesTotalCount,
      isEmployeeSuspended,
      tardinessUnjustifiedCount: attendanceMetrics.tardinessUnjustifiedCount,
      absencesUnjustifiedCount: attendanceMetrics.absencesUnjustifiedCount,
      muralReactionsCount,
      muralCommentsCount,
      activitiesConfirmedCount,
      feedbackSubmittedCount,
      personalDocsValidatedCount,
      deliveriesConfirmedCount,
      tasksEvaluatedCount: taskMetrics.tasksEvaluatedCount,
      tasksAvgRating: taskMetrics.tasksAvgRating,
      tasksAcceptedOnTimeCount: taskMetrics.tasksAcceptedOnTimeCount,
      tasksFastResponseCount: taskMetrics.tasksFastResponseCount,
      tasksLateResponseCount: taskMetrics.tasksLateResponseCount,
      tasksCompletedOnTimeCount: taskMetrics.tasksCompletedOnTimeCount,
      tasksOverdueCount: taskMetrics.tasksOverdueCount,
      salesTargetsAchieved: salesMetrics.salesTargetsAchieved,
      salesTargetsExceeded: salesMetrics.salesTargetsExceeded,
    });

    const coaching = resolveCoachingProgression({
      totalScore,
      tier,
      warningsTotal: warningsTotalCount,
      processesTotal: processesTotalCount,
      isEmployeeSuspended,
      tardinessUnjustified: attendanceMetrics.tardinessUnjustifiedCount,
      absencesUnjustified: attendanceMetrics.absencesUnjustifiedCount,
      salesTargetEnabled: salesMetrics.salesTargetEnabled,
      salesTargetsTotal: salesMetrics.salesTargetsTotal,
      salesTargetsMissed: salesMetrics.salesTargetsMissed,
      salesTargetsAchieved: salesMetrics.salesTargetsAchieved,
      tasksOverdue: taskMetrics.tasksOverdueCount,
      muralActivityCount: muralReactionsCount + muralCommentsCount,
      activitiesConfirmedCount,
      feedbackSubmittedCount,
      personalDocsValidatedCount,
    });

    const statusNote = buildStatusNote({
      tier,
      warningsTotal: warningsTotalCount,
      warningsGrave: warningsGraveCount,
      processesActive: processesActiveCount,
      processesConcluded: processesConcludedCount,
      tardinessUnjustified: attendanceMetrics.tardinessUnjustifiedCount,
      absencesUnjustified: attendanceMetrics.absencesUnjustifiedCount,
      salesTargetsAchieved: salesMetrics.salesTargetsAchieved,
      salesTargetsMissed: salesMetrics.salesTargetsMissed,
      interactionScore,
      interactionWasCapped,
      isEmployeeSuspended,
    });

    const profile: WorkerGamificationProfile = {
      id: 'current',
      ownerId,
      employeeId: emp.id,
      portalKey: portal?.portalKey || '',
      vitrinaKey,
      employeeName: emp.fullName.slice(0, 160),
      employeeMec: (emp.mecNumber || '—').slice(0, 40),
      employeeDepartment: (emp.department || '').slice(0, 100),
      employeeRole: (emp.role || '').slice(0, 120),
      totalScore,
      stars,
      tier,
      rankPosition: 0,
      totalRankedWorkers: eligibleEmployees.length,
      disciplineScore,
      disciplineBasePoints,
      warningsLightCount,
      warningsModerateCount,
      warningsGraveCount,
      warningsTotalCount,
      warningsPenalty,
      processesActiveCount,
      processesConcludedCount,
      processesTotalCount,
      processesPenalty,
      cleanRecordBonus,
      ...attendanceMetrics,
      interactionScore,
      muralReactionsCount,
      muralCommentsCount,
      activitiesConfirmedCount,
      feedbackSubmittedCount,
      feedbackImplementedCount,
      personalDocsValidatedCount,
      deliveriesConfirmedCount,
      portalActivatedBonus,
      ...taskMetrics,
      ...salesMetrics,
      ...coaching,
      badges,
      statusNote,
      fingerprint: '',
      computedAtIso,
    };

    return { employee: emp, portal, profile, interactionCap, rawInteractionScore };
  });

  // Sort deterministically: highest totalScore → highest disciplineScore → highest interactionScore → name
  drafts.sort((a, b) => {
    if (b.profile.totalScore !== a.profile.totalScore) {
      return b.profile.totalScore - a.profile.totalScore;
    }
    if (b.profile.disciplineScore !== a.profile.disciplineScore) {
      return b.profile.disciplineScore - a.profile.disciplineScore;
    }
    if (b.profile.interactionScore !== a.profile.interactionScore) {
      return b.profile.interactionScore - a.profile.interactionScore;
    }
    return a.profile.employeeName.localeCompare(b.profile.employeeName, 'pt', {
      sensitivity: 'base',
    });
  });

  // Assign tie-aware competition ranks for global HR table (1..N) AND active-portal leaderboard (1..M)
  const activePortalDrafts = drafts.filter((d) => Boolean(d.portal && d.portal.active));
  const totalPortalRanked = activePortalDrafts.length;

  const portalRankByEmpId = new Map<string, number>();
  let prevPortalScoreKey = '';
  let currentPortalRank = 0;
  activePortalDrafts.forEach((d, idx) => {
    const scoreKey = `${d.profile.totalScore}|${d.profile.disciplineScore}|${d.profile.interactionScore}`;
    if (scoreKey !== prevPortalScoreKey) {
      currentPortalRank = idx + 1;
      prevPortalScoreKey = scoreKey;
    }
    portalRankByEmpId.set(d.employee.id, currentPortalRank);
  });

  let prevCompanyScoreKey = '';
  let currentCompanyRank = 0;

  return drafts.map((item, idx) => {
    const p = item.profile;
    const scoreKey = `${p.totalScore}|${p.disciplineScore}|${p.interactionScore}`;
    if (scoreKey !== prevCompanyScoreKey) {
      currentCompanyRank = idx + 1;
      prevCompanyScoreKey = scoreKey;
    }
    const companyRankPosition = currentCompanyRank;

    // For active-portal workers, align rankPosition & totalRankedWorkers with the portal leaderboard
    // so there are NEVER missing rank gaps (#2, #5...) between the hero card and the leaderboard table.
    const hasActivePortal = Boolean(item.portal && item.portal.active);
    const effectivePortalRank = hasActivePortal
      ? portalRankByEmpId.get(item.employee.id) || companyRankPosition
      : companyRankPosition;
    const effectiveTotalRanked = hasActivePortal ? totalPortalRanked : drafts.length;

    p.rankPosition = effectivePortalRank;
    p.totalRankedWorkers = effectiveTotalRanked;
    p.fingerprint = buildFingerprint([
      'v3',
      p.totalScore,
      p.stars,
      p.tier,
      p.rankPosition,
      p.totalRankedWorkers,
      p.disciplineScore,
      p.warningsPenalty,
      p.processesPenalty,
      p.attendancePenalty ?? 0,
      p.attendanceBonus ?? 0,
      p.interactionScore,
      p.muralReactionsCount,
      p.muralCommentsCount,
      p.activitiesConfirmedCount,
      p.feedbackSubmittedCount,
      p.personalDocsValidatedCount,
      p.deliveriesConfirmedCount,
      p.portalActivatedBonus,
      p.tasksScore ?? 0,
      p.tasksPenalty ?? 0,
      p.salesTargetEnabled ? 1 : 0,
      p.salesScore ?? 0,
      p.salesPenalty ?? 0,
      p.salesTargetsTotal ?? 0,
      p.badges.join(','),
      p.employeeName,
      p.employeeDepartment,
    ]);

    // Sanitized leaderboard entry — ZERO disciplinary counts/penalties included!
    const leaderboardEntry: WorkerLeaderboardEntry | null =
      vitrinaKey && hasActivePortal
        ? {
            id: item.employee.id,
            ownerId,
            vitrinaKey,
            employeeId: item.employee.id,
            employeeName: p.employeeName,
            employeeDepartment: p.employeeDepartment,
            employeeRole: p.employeeRole,
            totalScore: p.totalScore,
            stars: p.stars,
            tier: p.tier,
            rankPosition: effectivePortalRank,
            badges: p.badges,
            interactionScore: p.interactionScore,
            computedAtIso,
          }
        : null;

    return {
      employee: item.employee,
      portal: item.portal,
      profile: p,
      leaderboardEntry,
      companyRankPosition,
      interactionCap: item.interactionCap,
      rawInteractionScore: item.rawInteractionScore,
    };
  });
}

export interface WorkerLiveEngagementCounts {
  muralReactions: number;
  muralComments: number;
  activitiesConfirmed: number;
  feedbackSubmitted: number;
  feedbackImplemented: number;
  personalDocsValidated: number;
  deliveriesConfirmed: number;
  tasks?: WorkerTaskRecord[];
  salesTargets?: SalesTargetRecord[];
  portalActive?: boolean;
}

/**
 * Projects a worker's HR-authoritative gamification profile forward using their live persisted
 * portal interactions (Mural, RSVP, Suggestions, Deliveries, Tasks, and Sales Targets) BEFORE the next HR sync.
 *
 * Strictly preserves HR-authoritative disciplineScore, disciplinary & attendance penalties, and disciplinary
 * interaction caps — the worker can NEVER bypass or alter disciplinary deductions.
 */
export function projectWorkerGamificationWithLiveEngagement(
  profile: WorkerGamificationProfile | null,
  liveCounts: WorkerLiveEngagementCounts
): {
  projected: WorkerGamificationProfile | null;
  hasLiveDelta: boolean;
  interactionCap: number;
} {
  if (!profile) {
    return { projected: null, hasLiveDelta: false, interactionCap: 35 };
  }

  const muralReactionsCount = Math.max(profile.muralReactionsCount, liveCounts.muralReactions);
  const muralCommentsCount = Math.max(profile.muralCommentsCount, liveCounts.muralComments);
  const activitiesConfirmedCount = Math.max(
    profile.activitiesConfirmedCount,
    liveCounts.activitiesConfirmed
  );
  const feedbackSubmittedCount = Math.max(
    profile.feedbackSubmittedCount,
    liveCounts.feedbackSubmitted
  );
  const feedbackImplementedCount = Math.max(
    profile.feedbackImplementedCount,
    liveCounts.feedbackImplemented
  );
  const personalDocsValidatedCount = Math.max(
    profile.personalDocsValidatedCount,
    liveCounts.personalDocsValidated
  );
  const deliveriesConfirmedCount = Math.max(
    profile.deliveriesConfirmedCount,
    liveCounts.deliveriesConfirmed
  );

  const liveTaskMetrics = liveCounts.tasks
    ? computeWorkerTaskMetrics(liveCounts.tasks)
    : {
        tasksScore: profile.tasksScore ?? 0,
        tasksPenalty: profile.tasksPenalty ?? 0,
        tasksAssignedCount: profile.tasksAssignedCount ?? 0,
        tasksAcceptedOnTimeCount: profile.tasksAcceptedOnTimeCount ?? 0,
        tasksFastResponseCount: profile.tasksFastResponseCount ?? 0,
        tasksLateResponseCount: profile.tasksLateResponseCount ?? 0,
        tasksCompletedCount: profile.tasksCompletedCount ?? 0,
        tasksCompletedOnTimeCount: profile.tasksCompletedOnTimeCount ?? 0,
        tasksOverdueCount: profile.tasksOverdueCount ?? 0,
        tasksEvaluatedCount: profile.tasksEvaluatedCount ?? 0,
        tasksAvgRating: profile.tasksAvgRating ?? 0,
      };

  const liveSalesMetrics: WorkerSalesMetrics = liveCounts.salesTargets
    ? computeWorkerSalesMetrics(
        { hasSalesTarget: profile.salesTargetEnabled },
        liveCounts.salesTargets
      )
    : {
        salesTargetEnabled: Boolean(profile.salesTargetEnabled),
        salesTargetsTotal: profile.salesTargetsTotal ?? 0,
        salesTargetsAchieved: profile.salesTargetsAchieved ?? 0,
        salesTargetsExceeded: profile.salesTargetsExceeded ?? 0,
        salesTargetsMissed: profile.salesTargetsMissed ?? 0,
        salesScore: profile.salesScore ?? 0,
        salesPenalty: profile.salesPenalty ?? 0,
      };

  const hasAnyActivity =
    muralReactionsCount > 0 ||
    muralCommentsCount > 0 ||
    activitiesConfirmedCount > 0 ||
    feedbackSubmittedCount > 0 ||
    personalDocsValidatedCount > 0 ||
    deliveriesConfirmedCount > 0 ||
    liveTaskMetrics.tasksAcceptedOnTimeCount > 0 ||
    liveTaskMetrics.tasksCompletedCount > 0 ||
    liveSalesMetrics.salesTargetsAchieved > 0;
  const portalActivatedBonus = Math.max(
    profile.portalActivatedBonus,
    liveCounts.portalActive !== false && hasAnyActivity ? 6 : 0
  );

  const conductCtx: DisciplinaryCeilingContext = {
    warningsLightCount: profile.warningsLightCount,
    warningsModerateCount: profile.warningsModerateCount,
    warningsGraveCount: profile.warningsGraveCount,
    warningsTotalCount: profile.warningsTotalCount,
    warningsPenalty: profile.warningsPenalty,
    processesActiveCount: profile.processesActiveCount,
    processesConcludedCount: profile.processesConcludedCount,
    processesTotalCount: profile.processesTotalCount,
    processesPenalty: profile.processesPenalty,
    hasDismissal: profile.processesPenalty >= 40,
    hasSevereSanction: profile.processesPenalty >= 26,
    isEmployeeSuspended:
      profile.warningsTotalCount === 0 &&
      profile.processesTotalCount === 0 &&
      profile.cleanRecordBonus === 0 &&
      profile.disciplineScore < 55,
    tardinessUnjustifiedCount: profile.tardinessUnjustifiedCount ?? 0,
    absencesUnjustifiedCount: profile.absencesUnjustifiedCount ?? 0,
    attendancePenalty: profile.attendancePenalty ?? 0,
  };

  const interactionCap = resolveInteractionCapForConduct(conductCtx);

  const hasCountDelta =
    muralReactionsCount !== profile.muralReactionsCount ||
    muralCommentsCount !== profile.muralCommentsCount ||
    activitiesConfirmedCount !== profile.activitiesConfirmedCount ||
    feedbackSubmittedCount !== profile.feedbackSubmittedCount ||
    feedbackImplementedCount !== profile.feedbackImplementedCount ||
    personalDocsValidatedCount !== profile.personalDocsValidatedCount ||
    deliveriesConfirmedCount !== profile.deliveriesConfirmedCount ||
    portalActivatedBonus !== profile.portalActivatedBonus ||
    liveTaskMetrics.tasksScore !== (profile.tasksScore ?? 0) ||
    liveTaskMetrics.tasksPenalty !== (profile.tasksPenalty ?? 0) ||
    liveTaskMetrics.tasksAssignedCount !== (profile.tasksAssignedCount ?? 0) ||
    liveTaskMetrics.tasksEvaluatedCount !== (profile.tasksEvaluatedCount ?? 0) ||
    liveSalesMetrics.salesScore !== (profile.salesScore ?? 0) ||
    liveSalesMetrics.salesPenalty !== (profile.salesPenalty ?? 0) ||
    liveSalesMetrics.salesTargetsTotal !== (profile.salesTargetsTotal ?? 0);

  if (!hasCountDelta) {
    return { projected: profile, hasLiveDelta: false, interactionCap };
  }

  const { rawInteractionScore } = computeRawInteractionScore({
    portalActivatedBonus,
    muralReactionsCount,
    muralCommentsCount,
    activitiesConfirmedCount,
    feedbackSubmittedCount,
    feedbackImplementedCount,
    personalDocsValidatedCount,
    deliveriesConfirmedCount,
    tasksScore: liveTaskMetrics.tasksScore,
    tasksPenalty: liveTaskMetrics.tasksPenalty,
    salesScore: liveSalesMetrics.salesScore,
    salesPenalty: liveSalesMetrics.salesPenalty,
  });

  const interactionScore = Math.max(0, Math.min(interactionCap, rawInteractionScore));
  const totalScore = Math.max(0, Math.min(100, Math.round(profile.disciplineScore + interactionScore)));
  const stars = computeStarsFromScore(totalScore);
  const tier = resolveGamificationTier(totalScore, conductCtx);
  const badges = computeBadgesForMetrics({
    totalScore,
    warningsTotalCount: profile.warningsTotalCount,
    processesTotalCount: profile.processesTotalCount,
    isEmployeeSuspended: conductCtx.isEmployeeSuspended,
    tardinessUnjustifiedCount: profile.tardinessUnjustifiedCount ?? 0,
    absencesUnjustifiedCount: profile.absencesUnjustifiedCount ?? 0,
    muralReactionsCount,
    muralCommentsCount,
    activitiesConfirmedCount,
    feedbackSubmittedCount,
    personalDocsValidatedCount,
    deliveriesConfirmedCount,
    tasksEvaluatedCount: liveTaskMetrics.tasksEvaluatedCount,
    tasksAvgRating: liveTaskMetrics.tasksAvgRating,
    tasksAcceptedOnTimeCount: liveTaskMetrics.tasksAcceptedOnTimeCount,
    tasksFastResponseCount: liveTaskMetrics.tasksFastResponseCount,
    tasksLateResponseCount: liveTaskMetrics.tasksLateResponseCount,
    tasksCompletedOnTimeCount: liveTaskMetrics.tasksCompletedOnTimeCount,
    tasksOverdueCount: liveTaskMetrics.tasksOverdueCount,
    salesTargetsAchieved: liveSalesMetrics.salesTargetsAchieved,
    salesTargetsExceeded: liveSalesMetrics.salesTargetsExceeded,
  });
  const coaching = resolveCoachingProgression({
    totalScore,
    tier,
    warningsTotal: profile.warningsTotalCount,
    processesTotal: profile.processesTotalCount,
    isEmployeeSuspended: conductCtx.isEmployeeSuspended,
    tardinessUnjustified: profile.tardinessUnjustifiedCount ?? 0,
    absencesUnjustified: profile.absencesUnjustifiedCount ?? 0,
    salesTargetEnabled: liveSalesMetrics.salesTargetEnabled,
    salesTargetsTotal: liveSalesMetrics.salesTargetsTotal,
    salesTargetsMissed: liveSalesMetrics.salesTargetsMissed,
    salesTargetsAchieved: liveSalesMetrics.salesTargetsAchieved,
    tasksOverdue: liveTaskMetrics.tasksOverdueCount,
    muralActivityCount: muralReactionsCount + muralCommentsCount,
    activitiesConfirmedCount,
    feedbackSubmittedCount,
    personalDocsValidatedCount,
  });
  const statusNote = buildStatusNote({
    tier,
    warningsTotal: profile.warningsTotalCount,
    warningsGrave: profile.warningsGraveCount,
    processesActive: profile.processesActiveCount,
    processesConcluded: profile.processesConcludedCount,
    tardinessUnjustified: profile.tardinessUnjustifiedCount ?? 0,
    absencesUnjustified: profile.absencesUnjustifiedCount ?? 0,
    salesTargetsAchieved: liveSalesMetrics.salesTargetsAchieved,
    salesTargetsMissed: liveSalesMetrics.salesTargetsMissed,
    interactionScore,
    interactionWasCapped: rawInteractionScore > interactionCap,
    isEmployeeSuspended: conductCtx.isEmployeeSuspended,
  });

  return {
    projected: {
      ...profile,
      portalActivatedBonus,
      muralReactionsCount,
      muralCommentsCount,
      activitiesConfirmedCount,
      feedbackSubmittedCount,
      feedbackImplementedCount,
      personalDocsValidatedCount,
      deliveriesConfirmedCount,
      ...liveTaskMetrics,
      ...liveSalesMetrics,
      ...coaching,
      interactionScore,
      totalScore,
      stars,
      tier,
      badges,
      statusNote,
    },
    hasLiveDelta: true,
    interactionCap,
  };
}

/**
 * Computes a lightweight HR-side disciplinary standing summary for an employee
 * (used in EmployeesView / Warnings / Processes where full portal engagement arrays aren't loaded).
 */
export function computeEmployeeDisciplinaryStanding(
  employee: Employee,
  warnings: WarningRecord[],
  processes: DisciplinaryProcess[]
): {
  disciplineScore: number;
  warningsCount: number;
  processesCount: number;
  warningsPenalty: number;
  processesPenalty: number;
  interactionCap: number;
  isClean: boolean;
  label: string;
  tone: 'emerald' | 'amber' | 'orange' | 'rose';
} {
  const empWarnings = warnings.filter(
    (w) => w.employeeId === employee.id && isCountableWarning(w)
  );
  const empProcesses = processes.filter(
    (p) => p.employeeId === employee.id && isCountableProcess(p)
  );

  let warningsLightCount = 0;
  let warningsModerateCount = 0;
  let warningsGraveCount = 0;
  for (const w of empWarnings) {
    if (w.severity === 'Grave') warningsGraveCount++;
    else if (w.severity === 'Moderada') warningsModerateCount++;
    else warningsLightCount++;
  }
  const recidivismPenalty = empWarnings.length >= 3 ? 5 : 0;
  const warningsPenalty = Math.min(
    65,
    warningsLightCount * 10 + warningsModerateCount * 18 + warningsGraveCount * 28 + recidivismPenalty
  );

  let processesActiveCount = 0;
  let processesConcludedCount = 0;
  let processesPenaltyRaw = 0;
  let hasDismissal = false;
  let hasSevereSanction = false;
  for (const proc of empProcesses) {
    processesPenaltyRaw += computeProcessPenalty(proc);
    if (isProcessConcludedSanction(proc)) {
      processesConcludedCount++;
      if (isDismissalSanction(proc)) hasDismissal = true;
      if (isSalaryReductionOrSuspensionSanction(proc) || isDismissalSanction(proc)) {
        hasSevereSanction = true;
      }
    } else {
      processesActiveCount++;
      if (proc.preventiveSuspension) hasSevereSanction = true;
    }
  }
  const isEmployeeSuspended = employee.status === 'Suspenso';
  const statusSuspensionPenalty =
    isEmployeeSuspended && empWarnings.length === 0 && empProcesses.length === 0 ? 15 : 0;
  const processesPenalty = Math.min(65, processesPenaltyRaw + statusSuspensionPenalty);
  const cleanRecordBonus =
    empWarnings.length === 0 && empProcesses.length === 0 && !isEmployeeSuspended ? 10 : 0;
  const disciplineScore = Math.max(
    0,
    Math.min(65, 55 + cleanRecordBonus - warningsPenalty - processesPenalty)
  );

  const interactionCap = resolveInteractionCapForConduct({
    warningsLightCount,
    warningsModerateCount,
    warningsGraveCount,
    warningsTotalCount: empWarnings.length,
    warningsPenalty,
    processesActiveCount,
    processesConcludedCount,
    processesTotalCount: empProcesses.length,
    processesPenalty,
    hasDismissal,
    hasSevereSanction,
    isEmployeeSuspended,
  });

  const isClean = empWarnings.length === 0 && empProcesses.length === 0 && !isEmployeeSuspended;
  const tone: 'emerald' | 'amber' | 'orange' | 'rose' = isClean
    ? 'emerald'
    : disciplineScore >= 45
      ? 'amber'
      : disciplineScore >= 30
        ? 'orange'
        : 'rose';
  const label = isClean
    ? 'Ficha Limpa'
    : disciplineScore >= 45
      ? 'Atenção Leve'
      : disciplineScore >= 30
        ? 'Reduzida'
        : 'Em Acompanhamento';

  return {
    disciplineScore,
    warningsCount: empWarnings.length,
    processesCount: empProcesses.length,
    warningsPenalty,
    processesPenalty,
    interactionCap,
    isClean,
    label,
    tone,
  };
}

/**
 * Formats stars cleanly in Portuguese locale (e.g. "4,8").
 */
export function formatStarsPt(stars: number): string {
  const safe = Number.isFinite(stars) ? Math.max(1, Math.min(5, stars)) : 1;
  return safe.toFixed(1).replace('.', ',');
}
