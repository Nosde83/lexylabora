import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Medal,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  EVALUATION_RESPONSE_STATUS_LABELS,
  SALES_TARGET_OUTCOME_LABELS,
  SALES_TARGET_PERIOD_LABELS,
  SALES_TARGET_STATUS_LABELS,
  type Employee,
  type SalesTargetOutcome,
  type SalesTargetPeriodType,
  type SalesTargetRecord,
  type WorkerGamificationBadgeId,
  type WorkerGamificationProfile,
  type WorkerGamificationTier,
  type WorkerLeaderboardEntry,
  type WorkerPortalProfile,
} from '../types';
import { formatDatePt, todayIso } from '../utils/lgtData';
import {
  formatStarsPt,
  GAMIFICATION_BADGE_META,
  GAMIFICATION_TIER_META,
  projectWorkerGamificationWithLiveEngagement,
  type WorkerLiveEngagementCounts,
  type WorkspaceGamificationComputedItem,
} from '../utils/workerGamification';
import {
  computeSalesTargetOutcome,
  createSalesTargetByHr,
  deleteSalesTargetByHr,
  evaluateSalesTargetByHr,
  recordSalesTargetDisobedienceByHr,
  respondToSalesTargetEvaluation,
} from '../utils/workerPortalService';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DeletionAuditCallout } from './DeletionAuditCallout';
import { Modal } from './Modal';
import { SortableTh, sortListBy, toggleSortState, type SortState } from './TableControls';

// ---------------------------------------------------------------------------
// Shared Visual Star Rating Component (1.0 – 5.0 accurate stars)
// ---------------------------------------------------------------------------

export const StarRatingDisplay: React.FC<{
  stars: number;
  size?: 'sm' | 'md' | 'lg';
  showNumeric?: boolean;
}> = ({ stars, size = 'md', showNumeric = true }) => {
  const safeStars = Number.isFinite(stars) ? Math.max(1, Math.min(5, stars)) : 1;
  const iconSize =
    size === 'lg' ? 'w-5 h-5' : size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span className="inline-flex items-center gap-1" aria-label={`${formatStarsPt(safeStars)} de 5 estrelas`}>
      <span className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((index) => {
          const fillRatio = Math.max(0, Math.min(1, safeStars - (index - 1)));
          return (
            <span key={index} className={`relative inline-block ${iconSize}`}>
              <Star className={`${iconSize} text-slate-200 fill-slate-200`} />
              {fillRatio > 0 && (
                <span
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${Math.round(fillRatio * 100)}%` }}
                >
                  <Star className={`${iconSize} text-amber-400 fill-amber-400`} />
                </span>
              )}
            </span>
          );
        })}
      </span>
      {showNumeric && (
        <span
          className={`font-mono font-bold tabular-nums text-slate-900 ${
            size === 'lg' ? 'text-lg ml-1' : size === 'sm' ? 'text-[11px] ml-0.5' : 'text-xs ml-0.5'
          }`}
        >
          {formatStarsPt(safeStars)}
        </span>
      )}
    </span>
  );
};

const ALL_BADGE_IDS: WorkerGamificationBadgeId[] = [
  'conduta_exemplar',
  'ficha_limpa',
  'pontualidade_exemplar',
  'assiduidade_exemplar',
  'meta_alcancada',
  'meta_superada',
  'executor_exemplar',
  'resposta_relampago',
  'pontualidade_tarefas',
  'participacao_activa',
  'presenca_comprometida',
  'voz_construtiva',
  'documentacao_em_dia',
  'comunicacao_diligente',
];

function formatSyncDate(iso: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-AO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16);
  }
}

function formatMoneyAmount(val: number, currency = 'AOA'): string {
  const n = Number.isFinite(val) ? val : 0;
  return `${n.toLocaleString('pt-AO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${currency || 'AOA'}`;
}

function getSalesOutcomeStyle(outcome: SalesTargetOutcome): string {
  switch (outcome) {
    case 'superada':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'atingida':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'parcial':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'nao_atingida':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

// ---------------------------------------------------------------------------
// 1. WORKER PORTAL TAB: Personal Stars, Classification, Badges & Sanitized Ranking
// ---------------------------------------------------------------------------

interface WorkerGamificationWorkerTabProps {
  profile: WorkerGamificationProfile | null;
  leaderboard: WorkerLeaderboardEntry[];
  currentEmployeeId: string;
  showLeaderboard: boolean;
  liveCounts: WorkerLiveEngagementCounts;
  salesTargets?: SalesTargetRecord[];
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
}

export const WorkerGamificationWorkerTab: React.FC<WorkerGamificationWorkerTabProps> = ({
  profile,
  leaderboard,
  currentEmployeeId,
  showLeaderboard,
  liveCounts,
  salesTargets = [],
  onNotice,
  onError,
}) => {
  const [lbSearch, setLbSearch] = useState('');
  const [lbDeptFilter, setLbDeptFilter] = useState('todos');
  const [busySalesRespId, setBusySalesRespId] = useState<string | null>(null);
  const [reevalSalesTarget, setReevalSalesTarget] = useState<SalesTargetRecord | null>(null);
  const [reevalSalesNote, setReevalSalesNote] = useState('');
  const [reevalSalesSaving, setReevalSalesSaving] = useState(false);
  const [reevalSalesError, setReevalSalesError] = useState('');

  const handleAcceptSalesEvaluation = async (target: SalesTargetRecord) => {
    setBusySalesRespId(target.id);
    try {
      await respondToSalesTargetEvaluation({
        target,
        decision: 'aceite',
      });
      onNotice?.(`Avaliação da meta ${target.code} aceite e registada.`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Erro ao aceitar avaliação da meta.');
    } finally {
      setBusySalesRespId(null);
    }
  };

  const handleConfirmSalesReevaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reevalSalesTarget) return;
    if (reevalSalesNote.trim().length < 5) {
      setReevalSalesError('Indique o motivo fundamentado do pedido (mín. 5 caracteres).');
      return;
    }
    setReevalSalesSaving(true);
    setReevalSalesError('');
    try {
      await respondToSalesTargetEvaluation({
        target: reevalSalesTarget,
        decision: 'reavaliacao_pedida',
        note: reevalSalesNote.trim(),
      });
      onNotice?.(`Pedido de reavaliação da meta ${reevalSalesTarget.code} enviado.`);
      setReevalSalesTarget(null);
      setReevalSalesNote('');
    } catch (err) {
      setReevalSalesError(
        err instanceof Error ? err.message : 'Erro ao enviar pedido de reavaliação.'
      );
    } finally {
      setReevalSalesSaving(false);
    }
  };

  const mergedLiveCounts = useMemo<WorkerLiveEngagementCounts>(
    () => ({
      ...liveCounts,
      salesTargets: liveCounts.salesTargets ?? salesTargets,
    }),
    [liveCounts, salesTargets]
  );

  const { projected: activeProfile, hasLiveDelta, interactionCap } = useMemo(
    () => projectWorkerGamificationWithLiveEngagement(profile, mergedLiveCounts),
    [profile, mergedLiveCounts]
  );

  // Align worker's own leaderboard row with their projected live engagement so hero & table match
  const alignedLeaderboard = useMemo(() => {
    if (!activeProfile || !hasLiveDelta) return leaderboard;
    const mapped = leaderboard.map((entry) =>
      entry.employeeId === currentEmployeeId
        ? {
            ...entry,
            totalScore: activeProfile.totalScore,
            stars: activeProfile.stars,
            tier: activeProfile.tier,
            badges: activeProfile.badges,
            interactionScore: activeProfile.interactionScore,
          }
        : entry
    );
    mapped.sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.interactionScore !== a.interactionScore) return b.interactionScore - a.interactionScore;
      return a.employeeName.localeCompare(b.employeeName, 'pt', { sensitivity: 'base' });
    });
    let prevKey = '';
    let curRank = 0;
    return mapped.map((entry, idx) => {
      const k = `${entry.totalScore}|${entry.interactionScore}`;
      if (k !== prevKey) {
        curRank = idx + 1;
        prevKey = k;
      }
      return { ...entry, rankPosition: curRank };
    });
  }, [leaderboard, activeProfile, hasLiveDelta, currentEmployeeId]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    alignedLeaderboard.forEach((e) => {
      if (e.employeeDepartment) set.add(e.employeeDepartment);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [alignedLeaderboard]);

  const filteredLeaderboard = useMemo(() => {
    const q = lbSearch.trim().toLowerCase();
    return [...alignedLeaderboard]
      .filter((entry) => {
        if (lbDeptFilter !== 'todos' && entry.employeeDepartment !== lbDeptFilter) return false;
        if (!q) return true;
        return (
          entry.employeeName.toLowerCase().includes(q) ||
          entry.employeeDepartment.toLowerCase().includes(q) ||
          entry.employeeRole.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.rankPosition - b.rankPosition);
  }, [alignedLeaderboard, lbSearch, lbDeptFilter]);

  const myLeaderboardRank = useMemo(() => {
    const mine = alignedLeaderboard.find((e) => e.employeeId === currentEmployeeId);
    return mine ? mine.rankPosition : activeProfile?.rankPosition || 0;
  }, [alignedLeaderboard, currentEmployeeId, activeProfile?.rankPosition]);

  const totalLeaderboardCount =
    alignedLeaderboard.length > 0
      ? alignedLeaderboard.length
      : activeProfile?.totalRankedWorkers || 0;

  if (!activeProfile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
          <Trophy className="w-6 h-6" />
        </div>
        <h2 className="font-display font-bold text-base text-slate-900">
          Classificação em Actualização pela Empresa
        </h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          A sua classificação oficial de estrelas e mérito profissional é calculada
          automaticamente pelo sistema da empresa com base no seu registo disciplinar e na sua
          interacção no Portal. Assim que os Recursos Humanos concluírem a sincronização, o seu
          painel ficará disponível aqui.
        </p>
        <div className="pt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-xl mx-auto">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
            <p className="text-[10px] text-slate-500">Interacções Mural</p>
            <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {liveCounts.muralReactions + liveCounts.muralComments}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
            <p className="text-[10px] text-slate-500">Actividades</p>
            <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {liveCounts.activitiesConfirmed}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
            <p className="text-[10px] text-slate-500">Sugestões / Elogios</p>
            <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {liveCounts.feedbackSubmitted}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
            <p className="text-[10px] text-slate-500">Docs. Confirmados</p>
            <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {liveCounts.deliveriesConfirmed + liveCounts.personalDocsValidated}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const displayProfile = activeProfile;
  const tierMeta = GAMIFICATION_TIER_META[displayProfile.tier];
  const earnedSet = new Set<WorkerGamificationBadgeId>(displayProfile.badges || []);

  return (
    <div className="space-y-5">
      {/* Hero Classification Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-bold ${tierMeta.badgeBgClass} ${tierMeta.badgeTextClass} ${tierMeta.borderClass}`}
              >
                <Trophy className="w-3.5 h-3.5" />
                {tierMeta.label}
              </span>
              {showLeaderboard && myLeaderboardRank > 0 && totalLeaderboardCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-semibold tabular-nums">
                  Posição #{myLeaderboardRank} de {totalLeaderboardCount}
                </span>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-baseline gap-3">
                <StarRatingDisplay stars={displayProfile.stars} size="lg" />
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  ({displayProfile.totalScore} / 100 pontos)
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed max-w-2xl">
                {displayProfile.statusNote}
              </p>
            </div>

            {/* Overall Progress Bar */}
            <div className="max-w-xl space-y-1">
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${tierMeta.barClass}`}
                  style={{ width: `${Math.max(4, Math.min(100, displayProfile.totalScore))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>1,0 ★ (0 pts)</span>
                <span>3,0 ★ (50 pts)</span>
                <span>5,0 ★ (100 pts)</span>
              </div>
            </div>
          </div>

          {/* Right Summary Metric Box */}
          <div className="grid grid-cols-2 gap-3 lg:w-72 shrink-0">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Conduta Disciplinar</p>
              <p className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {displayProfile.disciplineScore}
                <span className="text-xs font-normal text-slate-400">/65</span>
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {displayProfile.warningsTotalCount === 0 && displayProfile.processesTotalCount === 0
                  ? 'Ficha limpa'
                  : `${displayProfile.warningsTotalCount} adv. · ${displayProfile.processesTotalCount} proc.`}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Interacção Empresa</p>
              <p className="font-mono text-xl font-bold text-blue-900 mt-1 tabular-nums">
                {displayProfile.interactionScore}
                <span className="text-xs font-normal text-slate-400">/{interactionCap}</span>
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {displayProfile.badges.length} distintivo(s)
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-mono">
            Última sincronização oficial do RH: {formatSyncDate(displayProfile.computedAtIso)}
          </span>
          {hasLiveDelta && (
            <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Novas interacções já reflectidas em tempo real — confirmação oficial na próxima sincronização.
            </span>
          )}
        </div>
      </section>

      {/* Coaching & Next Tier Progression Banner */}
      {(displayProfile.nextTierLabel || displayProfile.improvementTip) && (
        <section className="bg-gradient-to-r from-slate-900 to-blue-950 text-white rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                  Plano de Evolução
                </p>
                {displayProfile.nextTierLabel && (
                  <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[11px] font-semibold">
                    {displayProfile.nextTierLabel}
                    {(displayProfile.pointsToNextTier ?? 0) > 0
                      ? ` · faltam ${displayProfile.pointsToNextTier} pt(s)`
                      : ''}
                  </span>
                )}
              </div>
              {displayProfile.improvementTip && (
                <p className="text-xs text-slate-200 leading-relaxed">
                  {displayProfile.improvementTip}
                </p>
              )}
            </div>
          </div>
          {displayProfile.salesTargetEnabled && (
            <div className="shrink-0 rounded-lg bg-white/10 border border-white/15 px-3 py-2 text-xs">
              <p className="text-[10px] text-slate-300">Metas de Venda</p>
              <p className="font-mono font-bold text-amber-300 tabular-nums">
                {displayProfile.salesTargetsAchieved ?? 0}/{displayProfile.salesTargetsTotal ?? 0} atingida(s)
              </p>
            </div>
          )}
        </section>
      )}

      {/* Dual-Pillar Transparent Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pillar 1: Conduta & Registo Disciplinar */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pilar 1 · Conduta &amp; Comportamento
                </h3>
                <p className="text-[11px] text-slate-500">
                  Peso máximo de 65 pontos (advertências e processos disciplinares)
                </p>
              </div>
            </div>
            <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {displayProfile.disciplineScore}/65
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                displayProfile.disciplineScore >= 55
                  ? 'bg-emerald-600'
                  : displayProfile.disciplineScore >= 35
                  ? 'bg-amber-500'
                  : 'bg-rose-600'
              }`}
              style={{ width: `${Math.round((displayProfile.disciplineScore / 65) * 100)}%` }}
            />
          </div>

          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">Pontuação base de conduta íntegra</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                +{displayProfile.disciplineBasePoints} pts
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">Bónus de Registo Disciplinar Limpo</dt>
              <dd
                className={`font-mono font-semibold tabular-nums ${
                  displayProfile.cleanRecordBonus > 0 ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {displayProfile.cleanRecordBonus > 0 ? `+${displayProfile.cleanRecordBonus} pts` : '0 pts'}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">
                Advertências registadas ({displayProfile.warningsTotalCount})
                {displayProfile.warningsTotalCount > 0 && (
                  <span className="block text-[10px] text-slate-400">
                    {displayProfile.warningsLightCount} leve(s) · {displayProfile.warningsModerateCount}{' '}
                    moderada(s) · {displayProfile.warningsGraveCount} grave(s)
                  </span>
                )}
              </dt>
              <dd
                className={`font-mono font-semibold tabular-nums ${
                  displayProfile.warningsPenalty > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {displayProfile.warningsPenalty > 0 ? `-${displayProfile.warningsPenalty} pts` : '0 pts'}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">
                Processos Disciplinares ({displayProfile.processesTotalCount})
                {displayProfile.processesTotalCount > 0 && (
                  <span className="block text-[10px] text-slate-400">
                    {displayProfile.processesActiveCount} em curso · {displayProfile.processesConcludedCount}{' '}
                    sancionado(s)
                  </span>
                )}
              </dt>
              <dd
                className={`font-mono font-semibold tabular-nums ${
                  displayProfile.processesPenalty > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {displayProfile.processesPenalty > 0 ? `-${displayProfile.processesPenalty} pts` : '0 pts'}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">
                Assiduidade &amp; Pontualidade
                <span className="block text-[10px] text-slate-400">
                  {displayProfile.tardinessCount ?? 0} atraso(s) ({displayProfile.tardinessUnjustifiedCount ?? 0}{' '}
                  injust.) · {displayProfile.absencesCount ?? 0} falta(s) (
                  {displayProfile.absencesUnjustifiedCount ?? 0} injust.)
                </span>
              </dt>
              <dd className="font-mono font-semibold tabular-nums text-right">
                {(displayProfile.attendanceBonus ?? 0) > 0 && (
                  <span className="text-emerald-700">+{displayProfile.attendanceBonus} pts</span>
                )}
                {(displayProfile.attendancePenalty ?? 0) > 0 && (
                  <span className="text-rose-700">-{displayProfile.attendancePenalty} pts</span>
                )}
                {(displayProfile.attendanceBonus ?? 0) === 0 &&
                  (displayProfile.attendancePenalty ?? 0) === 0 && (
                    <span className="text-slate-500">0 pts</span>
                  )}
              </dd>
            </div>
          </dl>
        </section>

        {/* Pillar 2: Interacção & Engajamento */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-800 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pilar 2 · Interacção com a Empresa
                </h3>
                <p className="text-[11px] text-slate-500">
                  {interactionCap < 35
                    ? `Limite ajustado a ${interactionCap} pts devido a ocorrência disciplinar`
                    : 'Peso máximo de 35 pontos (participação activa no Portal)'}
                </p>
              </div>
            </div>
            <span className="font-mono text-sm font-bold text-blue-900 tabular-nums">
              {displayProfile.interactionScore}/{interactionCap}
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-700"
              style={{
                width: `${Math.round((displayProfile.interactionScore / Math.max(1, interactionCap)) * 100)}%`,
              }}
            />
          </div>

          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">Acesso activo ao Portal do Trabalhador</dt>
              <dd className="font-mono font-semibold text-blue-900 tabular-nums">
                +{displayProfile.portalActivatedBonus} pts
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">Mural da Empresa (reacções e comentários)</dt>
              <dd className="font-mono text-slate-800 tabular-nums">
                {displayProfile.muralReactionsCount} reacção(ões) · {displayProfile.muralCommentsCount}{' '}
                comentário(s)
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">Actividades corporativas confirmadas</dt>
              <dd className="font-mono text-slate-800 tabular-nums">
                {displayProfile.activitiesConfirmedCount} presença(s)
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">Sugestões de melhoria &amp; reconhecimentos</dt>
              <dd className="font-mono text-slate-800 tabular-nums">
                {displayProfile.feedbackSubmittedCount} enviada(s)
                {displayProfile.feedbackImplementedCount > 0
                  ? ` · ${displayProfile.feedbackImplementedCount} implementada(s)`
                  : ''}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">Documentos pessoais validados &amp; entregas lidas</dt>
              <dd className="font-mono text-slate-800 tabular-nums">
                {displayProfile.personalDocsValidatedCount} doc(s) · {displayProfile.deliveriesConfirmedCount}{' '}
                entrega(s)
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-slate-600">
                Desempenho em Tarefas ({displayProfile.tasksAssignedCount ?? 0} atribuída(s))
                <span className="block text-[10px] text-slate-400">
                  {displayProfile.tasksCompletedOnTimeCount ?? 0} no prazo ·{' '}
                  {displayProfile.tasksAcceptedOnTimeCount ?? 0} resp. &lt;24h
                  {(displayProfile.tasksEvaluatedCount ?? 0) > 0
                    ? ` · Média ${(displayProfile.tasksAvgRating ?? 0).toFixed(1).replace('.', ',')} ★`
                    : ''}
                  {(displayProfile.tasksOverdueCount ?? 0) > 0
                    ? ` · ${displayProfile.tasksOverdueCount} atraso(s)`
                    : ''}
                </span>
              </dt>
              <dd className="font-mono font-semibold tabular-nums text-right">
                <span className="text-emerald-700">+{displayProfile.tasksScore ?? 0}</span>
                {(displayProfile.tasksPenalty ?? 0) > 0 && (
                  <span className="text-rose-700 ml-1">-{displayProfile.tasksPenalty}</span>
                )}{' '}
                <span className="text-slate-400 font-normal">pts</span>
              </dd>
            </div>
            {(displayProfile.salesTargetEnabled || salesTargets.length > 0) && (
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-slate-600">
                  Metas de Venda Periódicas ({displayProfile.salesTargetsTotal ?? salesTargets.length})
                  <span className="block text-[10px] text-slate-400">
                    {displayProfile.salesTargetsAchieved ?? 0} atingida(s) ·{' '}
                    {displayProfile.salesTargetsExceeded ?? 0} superada(s) ·{' '}
                    {displayProfile.salesTargetsMissed ?? 0} não atingida(s)
                  </span>
                </dt>
                <dd className="font-mono font-semibold tabular-nums text-right">
                  <span className="text-emerald-700">+{displayProfile.salesScore ?? 0}</span>
                  {(displayProfile.salesPenalty ?? 0) > 0 && (
                    <span className="text-rose-700 ml-1">-{displayProfile.salesPenalty}</span>
                  )}{' '}
                  <span className="text-slate-400 font-normal">pts</span>
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      {/* Minhas Metas de Venda Periódicas (visível se o trabalhador tiver metas activas ou histórico) */}
      {(displayProfile.salesTargetEnabled || salesTargets.length > 0) && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-blue-800" />
              <h3 className="text-sm font-bold text-slate-900">
                Minhas Metas de Venda Periódicas (
                {salesTargets.filter((t) => !t.deletedAtIso && t.status !== 'cancelada').length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              Superada ≥110% (+6 pts) · Atingida 100% (+4 pts) · Parcial 70–99% (+1 pt) · Não atingida (-4 pts)
            </span>
          </div>

          {salesTargets.filter((t) => t.status !== 'cancelada').length === 0 ? (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-4 text-center">
              Tem o regime de metas comerciais activo na sua ficha. Assim que o seu Superior
              Hierárquico ou os Recursos Humanos definirem a meta do período, poderá acompanhar
              aqui o seu progresso.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {salesTargets
                .filter((t) => t.status !== 'cancelada')
                .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))
                .map((target) => {
                  const isDeleted = Boolean(target.deletedAtIso);
                  const pct = Math.max(0, Math.min(200, Math.round(target.achievementPercent || 0)));
                  const isEval = target.status === 'avaliada';
                  return (
                    <div
                      key={target.id}
                      className={`rounded-xl border p-4 space-y-2.5 ${
                        isDeleted ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200 bg-slate-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] font-semibold text-slate-500">
                              {target.code}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                              {target.periodLabel}
                            </span>
                          </div>
                          <p
                            className={`text-xs font-bold mt-1 ${
                              isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                            }`}
                          >
                            {target.title}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {formatDatePt(target.startDate)} – {formatDatePt(target.endDate)}
                          </p>
                        </div>
                        {isDeleted ? (
                          <span className="px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 bg-rose-50 text-rose-800 border-rose-200">
                            Apagada pelo Superior
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${
                              isEval
                                ? getSalesOutcomeStyle(target.outcome)
                                : 'bg-blue-50 text-blue-800 border-blue-200'
                            }`}
                          >
                            {isEval
                              ? SALES_TARGET_OUTCOME_LABELS[target.outcome]
                              : SALES_TARGET_STATUS_LABELS[target.status]}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-slate-600">
                          Objectivo:{' '}
                          <strong className="font-mono text-slate-900">
                            {formatMoneyAmount(target.targetAmount, target.currency)}
                          </strong>
                        </span>
                        {isEval && (
                          <span className="font-mono font-bold text-blue-900">
                            {formatMoneyAmount(target.achievedAmount, target.currency)} ({pct}%)
                          </span>
                        )}
                      </div>

                      {isEval && (
                        <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              target.outcome === 'superada' || target.outcome === 'atingida'
                                ? 'bg-emerald-600'
                                : target.outcome === 'parcial'
                                ? 'bg-amber-500'
                                : 'bg-rose-600'
                            }`}
                            style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                          />
                        </div>
                      )}

                      {target.evaluationNote && (
                        <p className="text-[11px] text-slate-600 italic border-t border-slate-200/70 pt-2">
                          “{target.evaluationNote}”
                        </p>
                      )}

                      <DeletionAuditCallout
                        compact
                        deletedAtIso={target.deletedAtIso}
                        deletedByName={target.deletedByName}
                        deletedByRole={target.deletedByRole}
                        deletionReason={target.deletionReason}
                        itemLabel="Meta de Venda"
                      />

                      {!isDeleted && isEval && (() => {
                        const evalResp = target.workerEvalResponseStatus || 'pendente';
                        const isPendingResp = evalResp === 'pendente';
                        const isDisob = evalResp === 'desobediencia_registada';
                        return (
                          <div
                            className={`rounded-lg border p-2.5 text-[11px] space-y-2 ${
                              isDisob
                                ? 'bg-rose-50 border-rose-300 text-rose-950'
                                : isPendingResp
                                ? 'bg-amber-50 border-amber-300 text-amber-950'
                                : evalResp === 'reavaliacao_pedida'
                                ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                                : 'bg-white border-emerald-200 text-emerald-900'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 font-semibold">
                              <span>{EVALUATION_RESPONSE_STATUS_LABELS[evalResp]}</span>
                              {target.workerEvalRespondedAtIso && !isPendingResp && !isDisob && (
                                <span className="font-mono text-[10px] opacity-80">
                                  {formatSyncDate(target.workerEvalRespondedAtIso)}
                                </span>
                              )}
                            </div>

                            {isPendingResp && (
                              <>
                                <p className="leading-relaxed">
                                  <strong>Resposta Obrigatória (LGT):</strong> seleccione{' '}
                                  <strong>«Aceitar»</strong> ou <strong>«Pedir reavaliação»</strong>.
                                  Não responder constitui desobediência punível nos termos da LGT vigente.
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busySalesRespId === target.id}
                                    onClick={() => void handleAcceptSalesEvaluation(target)}
                                    className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold disabled:opacity-60"
                                  >
                                    {busySalesRespId === target.id ? 'A guardar...' : 'Aceitar'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busySalesRespId === target.id}
                                    onClick={() => {
                                      setReevalSalesTarget(target);
                                      setReevalSalesNote('');
                                      setReevalSalesError('');
                                    }}
                                    className="px-2.5 py-1 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 font-semibold disabled:opacity-60"
                                  >
                                    Pedir reavaliação
                                  </button>
                                </div>
                              </>
                            )}

                            {evalResp === 'reavaliacao_pedida' && target.workerEvalResponseNote && (
                              <p className="whitespace-pre-wrap">
                                <strong>Pedido:</strong> {target.workerEvalResponseNote}
                              </p>
                            )}

                            {isDisob && (
                              <p className="whitespace-pre-wrap">
                                <strong>Registo LGT:</strong>{' '}
                                {target.disobedienceNote ||
                                  'Falta de resposta obrigatória à avaliação.'}
                              </p>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* Merit Badges */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Distintivos de Mérito ({displayProfile.badges.length}/{ALL_BADGE_IDS.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">Atribuídos automaticamente pelo sistema</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ALL_BADGE_IDS.map((badgeId) => {
            const meta = GAMIFICATION_BADGE_META[badgeId];
            const earned = earnedSet.has(badgeId);
            return (
              <div
                key={badgeId}
                className={`rounded-xl border p-3.5 flex items-start gap-3 transition-colors ${
                  earned
                    ? 'bg-amber-50/50 border-amber-200'
                    : 'bg-slate-50/70 border-slate-200 opacity-65'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    earned
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-slate-200 text-slate-400'
                  }`}
                >
                  <Medal className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-bold text-slate-900 truncate">{meta.label}</p>
                    {earned && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    {meta.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Sanitized Corporate Merit Leaderboard (Only when enabled by HR) */}
      {showLeaderboard && leaderboard.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-900 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Quadro de Classificação da Empresa
                </h3>
                <p className="text-[11px] text-slate-500">
                  Reconhecimento colectivo por estrelas e mérito (dados disciplinares individuais
                  permanecem estritamente confidenciais).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={lbSearch}
                  onChange={(e) => setLbSearch(e.target.value)}
                  placeholder="Procurar colega..."
                  className="pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900 w-44"
                />
              </div>
              {departments.length > 1 && (
                <select
                  value={lbDeptFilter}
                  onChange={(e) => setLbDeptFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                >
                  <option value="todos">Todos os Departamentos</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-4 py-2.5 w-16">#</th>
                  <th className="px-4 py-2.5">Colaborador</th>
                  <th className="px-4 py-2.5">Departamento</th>
                  <th className="px-4 py-2.5">Estrelas</th>
                  <th className="px-4 py-2.5">Nível</th>
                  <th className="px-4 py-2.5 text-right">Pontuação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLeaderboard.map((entry) => {
                  const isMe = entry.employeeId === currentEmployeeId;
                  const tMeta = GAMIFICATION_TIER_META[entry.tier];
                  return (
                    <tr
                      key={entry.employeeId}
                      className={isMe ? 'bg-blue-50/60 font-medium' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-slate-700 tabular-nums">
                        {entry.rankPosition === 1
                          ? '1.º'
                          : entry.rankPosition === 2
                          ? '2.º'
                          : entry.rankPosition === 3
                          ? '3.º'
                          : `${entry.rankPosition}.º`}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {entry.employeeName}
                          </span>
                          {isMe && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-900 text-white text-[10px] font-bold">
                              Você
                            </span>
                          )}
                        </div>
                        {entry.employeeRole && (
                          <p className="text-[11px] text-slate-500">{entry.employeeRole}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {entry.employeeDepartment || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StarRatingDisplay stars={entry.stars} size="sm" />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${tMeta.badgeBgClass} ${tMeta.badgeTextClass} ${tMeta.borderClass}`}
                        >
                          {tMeta.shortLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {entry.totalScore}/100
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal: Pedir Reavaliação de Meta de Venda */}
      <Modal
        open={Boolean(reevalSalesTarget)}
        onClose={() => !reevalSalesSaving && setReevalSalesTarget(null)}
        title={`Pedir Reavaliação — ${reevalSalesTarget?.code || ''}`}
        subtitle={reevalSalesTarget?.title}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={reevalSalesSaving}
              onClick={() => setReevalSalesTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="worker-reeval-sales-form"
              disabled={reevalSalesSaving}
              className="px-4 py-2 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg disabled:opacity-60"
            >
              {reevalSalesSaving ? 'A enviar...' : 'Enviar Pedido de Reavaliação'}
            </button>
          </>
        }
      >
        <form id="worker-reeval-sales-form" onSubmit={handleConfirmSalesReevaluation} className="space-y-3 text-xs">
          {reevalSalesError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              {reevalSalesError}
            </div>
          )}
          <p className="text-slate-600 leading-relaxed">
            O seu pedido de reavaliação será registado junto do Superior Hierárquico e dos Recursos Humanos nos termos da LGT vigente.
          </p>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Fundamento do Pedido *
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={1500}
              value={reevalSalesNote}
              onChange={(e) => setReevalSalesNote(e.target.value)}
              placeholder="Indique os dados de vendas ou justificação para revisão..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. HR ENVIRONMENT TAB: Company Gamification Governance, Audit & Sync
// ---------------------------------------------------------------------------

interface WorkerGamificationHrTabProps {
  items: WorkspaceGamificationComputedItem[];
  gamificationEnabled: boolean;
  showLeaderboard: boolean;
  syncing: boolean;
  lastSyncIso: string;
  onSyncNow: () => Promise<void>;
  onToggleSetting: (patch: {
    gamificationEnabled?: boolean;
    gamificationShowLeaderboard?: boolean;
  }) => Promise<void>;
  salesTargets?: SalesTargetRecord[];
  employees?: Employee[];
  workerPortals?: WorkerPortalProfile[];
  ownerId?: string;
  currentUserName?: string;
  currentUserEmail?: string;
  canPermanentlyDelete?: boolean;
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
}

export const WorkerGamificationHrTab: React.FC<WorkerGamificationHrTabProps> = ({
  items,
  gamificationEnabled,
  showLeaderboard,
  syncing,
  lastSyncIso,
  onSyncNow,
  onToggleSetting,
  salesTargets = [],
  employees = [],
  workerPortals = [],
  ownerId = '',
  currentUserName = 'Recursos Humanos',
  currentUserEmail = '',
  canPermanentlyDelete = false,
  onNotice,
  onError,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('todos');
  const [tierFilter, setTierFilter] = useState<'todos' | WorkerGamificationTier>('todos');
  const [portalFilter, setPortalFilter] = useState<'todos' | 'com_portal' | 'sem_portal'>('todos');
  const [sort, setSort] = useState<
    SortState<'rank' | 'name' | 'dept' | 'discipline' | 'interaction' | 'score' | 'stars'>
  >({ key: 'rank', dir: 'asc' });
  const [selectedItem, setSelectedItem] = useState<WorkspaceGamificationComputedItem | null>(null);
  const [rulesInfoOpen, setRulesInfoOpen] = useState(false);

  // HR Sales Targets management panel & modals
  const [salesPanelOpen, setSalesPanelOpen] = useState(false);
  const [hrSalesModalOpen, setHrSalesModalOpen] = useState(false);
  const [hrSalesEmpId, setHrSalesEmpId] = useState('');
  const [hrSalesTitle, setHrSalesTitle] = useState('Meta de Vendas do Período');
  const [hrSalesPeriodType, setHrSalesPeriodType] = useState<SalesTargetPeriodType>('mensal');
  const [hrSalesPeriodLabel, setHrSalesPeriodLabel] = useState('');
  const [hrSalesStartDate, setHrSalesStartDate] = useState(() => todayIso());
  const [hrSalesEndDate, setHrSalesEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [hrSalesAmount, setHrSalesAmount] = useState('');
  const [hrSalesCurrency, setHrSalesCurrency] = useState('AOA');
  const [hrSalesNotes, setHrSalesNotes] = useState('');
  const [hrSalesSaving, setHrSalesSaving] = useState(false);
  const [hrSalesError, setHrSalesError] = useState('');

  const [evalTarget, setEvalTarget] = useState<SalesTargetRecord | null>(null);
  const [evalAchieved, setEvalAchieved] = useState('');
  const [evalNote, setEvalNote] = useState('');
  const [evalSaving, setEvalSaving] = useState(false);
  const [evalError, setEvalError] = useState('');
  const [deletingTargetId, setDeletingTargetId] = useState<string | null>(null);
  const [confirmDeleteSalesTarget, setConfirmDeleteSalesTarget] = useState<SalesTargetRecord | null>(null);
  const [disobSalesTarget, setDisobSalesTarget] = useState<SalesTargetRecord | null>(null);
  const [disobSalesNote, setDisobSalesNote] = useState('');
  const [disobSalesSaving, setDisobSalesSaving] = useState(false);

  const portalByEmpId = useMemo(() => {
    const map = new Map<string, WorkerPortalProfile>();
    for (const p of workerPortals) {
      map.set(p.employeeId, p);
    }
    return map;
  }, [workerPortals]);

  const salesEligibleEmployees = useMemo(() => {
    return employees
      .filter((e) => {
        if (!e.hasSalesTarget || e.status === 'Cessado') return false;
        const p = portalByEmpId.get(e.id);
        return Boolean(p?.active && p?.portalKey);
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt'));
  }, [employees, portalByEmpId]);

  const hrEvalPreview = useMemo(() => {
    if (!evalTarget) return null;
    const v = Number(evalAchieved.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(v) || v < 0) return null;
    return computeSalesTargetOutcome(evalTarget.targetAmount, v);
  }, [evalTarget, evalAchieved]);

  const openHrCreateSalesModal = () => {
    const first = salesEligibleEmployees[0];
    const d = new Date();
    const monthLabel = d.toLocaleDateString('pt-AO', { month: 'long', year: 'numeric' });
    setHrSalesEmpId(first?.id || '');
    setHrSalesTitle('Meta de Vendas do Período');
    setHrSalesPeriodType('mensal');
    setHrSalesPeriodLabel(monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1));
    setHrSalesStartDate(todayIso());
    const end = new Date();
    end.setDate(end.getDate() + 30);
    setHrSalesEndDate(end.toISOString().slice(0, 10));
    setHrSalesAmount('');
    setHrSalesCurrency(first?.salesTargetCurrency || 'AOA');
    setHrSalesNotes('');
    setHrSalesError('');
    setHrSalesModalOpen(true);
  };

  const handleHrCreateSales = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = salesEligibleEmployees.find((x) => x.id === hrSalesEmpId);
    const portal = emp ? portalByEmpId.get(emp.id) : undefined;
    if (!emp || !portal?.portalKey || !ownerId) {
      setHrSalesError('Seleccione um trabalhador com metas activadas e portal activo.');
      return;
    }
    const amt = Number(hrSalesAmount.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(amt) || amt <= 0) {
      setHrSalesError('Indique um valor objectivo superior a zero.');
      return;
    }
    setHrSalesSaving(true);
    setHrSalesError('');
    try {
      const created = await createSalesTargetByHr({
        ownerId,
        existingTargets: salesTargets,
        employee: emp,
        portalKey: portal.portalKey,
        title: hrSalesTitle,
        periodLabel: hrSalesPeriodLabel,
        periodType: hrSalesPeriodType,
        startDate: hrSalesStartDate,
        endDate: hrSalesEndDate,
        targetAmount: amt,
        currency: hrSalesCurrency,
        assignedByName: currentUserName,
        assignedByEmail: currentUserEmail,
        notes: hrSalesNotes,
      });
      onNotice?.(`Meta ${created.code} definida para ${emp.fullName}.`);
      setHrSalesModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao definir meta de venda.';
      setHrSalesError(msg);
      onError?.(msg);
    } finally {
      setHrSalesSaving(false);
    }
  };

  const handleHrEvalSales = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalTarget) return;
    const amt = Number(evalAchieved.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(amt) || amt < 0) {
      setEvalError('Indique um valor alcançado válido.');
      return;
    }
    setEvalSaving(true);
    setEvalError('');
    try {
      const res = await evaluateSalesTargetByHr({
        target: evalTarget,
        achievedAmount: amt,
        evaluationNote: evalNote,
        evaluatedByName: currentUserName,
        evaluatedByEmail: currentUserEmail,
      });
      onNotice?.(`Meta ${evalTarget.code} avaliada com ${res.achievementPercent}%.`);
      setEvalTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao avaliar meta de venda.';
      setEvalError(msg);
    } finally {
      setEvalSaving(false);
    }
  };

  const handleHrDeleteSales = async (reason?: string) => {
    if (!confirmDeleteSalesTarget) return;
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 5) return;
    setDeletingTargetId(confirmDeleteSalesTarget.id);
    try {
      await deleteSalesTargetByHr({
        target: confirmDeleteSalesTarget,
        deletionReason: cleanReason,
        deletedByName: currentUserName,
        deletedByEmail: currentUserEmail,
      });
      onNotice?.(
        `Meta ${confirmDeleteSalesTarget.code} apagada com justificação registada para o colaborador e RH.`
      );
      setConfirmDeleteSalesTarget(null);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Erro ao remover meta.');
    } finally {
      setDeletingTargetId(null);
    }
  };

  const handleHrRecordSalesDisobedience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disobSalesTarget) return;
    setDisobSalesSaving(true);
    try {
      await recordSalesTargetDisobedienceByHr({
        target: disobSalesTarget,
        actorName: currentUserName,
        actorEmail: currentUserEmail,
        note: disobSalesNote,
      });
      onNotice?.(`Desobediência (LGT) registada na meta ${disobSalesTarget.code}.`);
      setDisobSalesTarget(null);
      setDisobSalesNote('');
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Erro ao registar desobediência.');
    } finally {
      setDisobSalesSaving(false);
    }
  };

  const departments = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.profile.employeeDepartment) set.add(i.profile.employeeDepartment);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [items]);

  const stats = useMemo(() => {
    const total = items.length;
    if (total === 0) {
      return { avgStars: 0, exemplaryCount: 0, cleanPct: 0, attentionCount: 0, portalActive: 0 };
    }
    let starsSum = 0;
    let exemplaryCount = 0;
    let cleanCount = 0;
    let attentionCount = 0;
    let portalActive = 0;

    for (const item of items) {
      starsSum += item.profile.stars;
      if (item.profile.tier === 'diamante' || item.profile.tier === 'ouro') exemplaryCount++;
      if (item.profile.warningsTotalCount === 0 && item.profile.processesTotalCount === 0) {
        cleanCount++;
      }
      if (item.profile.tier === 'acompanhamento') attentionCount++;
      if (item.portal?.active) portalActive++;
    }

    return {
      avgStars: Math.round((starsSum / total) * 10) / 10,
      exemplaryCount,
      cleanPct: Math.round((cleanCount / total) * 100),
      attentionCount,
      portalActive,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      const p = item.profile;
      if (deptFilter !== 'todos' && p.employeeDepartment !== deptFilter) return false;
      if (tierFilter !== 'todos' && p.tier !== tierFilter) return false;
      if (portalFilter === 'com_portal' && !item.portal?.active) return false;
      if (portalFilter === 'sem_portal' && item.portal?.active) return false;
      if (!q) return true;
      return (
        p.employeeName.toLowerCase().includes(q) ||
        p.employeeMec.toLowerCase().includes(q) ||
        p.employeeDepartment.toLowerCase().includes(q) ||
        p.employeeRole.toLowerCase().includes(q)
      );
    });

    return sortListBy(list, sort, (item, key) => {
      const p = item.profile;
      switch (key) {
        case 'rank':
          return item.companyRankPosition;
        case 'name':
          return p.employeeName;
        case 'dept':
          return p.employeeDepartment || '';
        case 'discipline':
          return p.disciplineScore;
        case 'interaction':
          return p.interactionScore;
        case 'score':
          return p.totalScore;
        case 'stars':
          return p.stars;
      }
    });
  }, [items, search, deptFilter, tierFilter, portalFilter, sort]);

  return (
    <div className="space-y-5">
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Média Global de Estrelas</p>
          <div className="mt-1.5">
            {items.length > 0 ? (
              <StarRatingDisplay stars={stats.avgStars} size="md" />
            ) : (
              <span className="font-mono text-lg font-bold text-slate-400">—</span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {items.length} colaborador(es) avaliado(s)
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Diamante &amp; Ouro</p>
          <p className="font-mono text-2xl font-bold text-amber-600 mt-1 tabular-nums">
            {stats.exemplaryCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Excelência disciplinar e engajamento</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registo Disciplinar Limpo</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {stats.cleanPct}%
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Sem advertências nem processos</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Em Acompanhamento</p>
          <p
            className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
              stats.attentionCount > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {stats.attentionCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {stats.portalActive} portal(is) sincronizável(is)
          </p>
        </div>
      </div>

      {/* Control Bar: Sync + Visibility Toggles + Methodology */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Motor de Gamificação Interligado (Conduta Disciplinar + Interacção)
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Calculado automaticamente a partir dos dados reais de Advertências, Processos
            Disciplinares, Mural, Actividades, Sugestões e Documentos.
            {lastSyncIso && (
              <span className="ml-1.5 font-mono text-[11px] text-emerald-700">
                · Sincronizado em {formatSyncDate(lastSyncIso)}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            type="button"
            onClick={() =>
              onToggleSetting({ gamificationEnabled: !gamificationEnabled })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              gamificationEnabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            {gamificationEnabled ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            Portal: {gamificationEnabled ? 'Activo' : 'Oculto'}
          </button>

          <button
            type="button"
            onClick={() =>
              onToggleSetting({ gamificationShowLeaderboard: !showLeaderboard })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              showLeaderboard
                ? 'bg-blue-50 border-blue-200 text-blue-900'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Ranking: {showLeaderboard ? 'Visível' : 'Privado'}
          </button>

          <button
            type="button"
            onClick={() => setSalesPanelOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              salesPanelOpen
                ? 'bg-blue-900 text-white border-blue-900'
                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            Metas de Venda (
            {salesTargets.filter((t) => !t.deletedAtIso && t.status !== 'cancelada').length})
          </button>

          <button
            type="button"
            onClick={() => setRulesInfoOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Critérios
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={() => onSyncNow()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-blue-900 hover:bg-blue-800 text-white disabled:opacity-60 transition-colors"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {syncing ? 'A sincronizar...' : 'Sincronizar com Portais'}
          </button>
        </div>
      </div>

      {/* Collapsible HR Sales Targets Management Panel */}
      {salesPanelOpen && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Target className="w-4 h-4 text-blue-900" />
                Gestão Central de Metas de Venda Periódicas
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {salesEligibleEmployees.length} colaborador(es) com metas activadas e portal activo
                (configurável na Ficha do Trabalhador). O Superior Hierárquico também gere metas no
                portal /worker.
              </p>
            </div>
            <button
              type="button"
              disabled={salesEligibleEmployees.length === 0 || !ownerId}
              onClick={openHrCreateSalesModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Definir Meta de Venda
            </button>
          </div>

          {salesTargets.filter((t) => t.status !== 'cancelada').length === 0 ? (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-4 text-center">
              Sem metas de venda registadas ainda. Active «Sujeito a Metas de Venda Periódicas» na
              ficha do vendedor e defina o primeiro objectivo.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {salesTargets
                .filter((t) => t.status !== 'cancelada')
                .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))
                .map((target) => {
                  const isDeleted = Boolean(target.deletedAtIso);
                  const isEval = target.status === 'avaliada';
                  return (
                    <div
                      key={target.id}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        isDeleted ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-slate-500">
                            {target.code} · {target.periodLabel} ({SALES_TARGET_PERIOD_LABELS[target.periodType]})
                          </p>
                          <p
                            className={`text-xs font-bold truncate ${
                              isDeleted ? 'text-slate-600 line-through' : 'text-slate-900'
                            }`}
                          >
                            {target.employeeName} — {target.title}
                          </p>
                          <p className="text-[11px] text-slate-600 font-mono">
                            Objectivo: {formatMoneyAmount(target.targetAmount, target.currency)}
                            {isEval &&
                              ` · Realizado: ${formatMoneyAmount(target.achievedAmount, target.currency)} (${Math.round(target.achievementPercent)}%)`}
                          </p>
                        </div>
                        {isDeleted ? (
                          <span className="px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0 bg-rose-50 text-rose-800 border-rose-200">
                            Apagada pelo Superior
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${
                              isEval
                                ? getSalesOutcomeStyle(target.outcome)
                                : 'bg-blue-50 text-blue-800 border-blue-200'
                            }`}
                          >
                            {isEval
                              ? SALES_TARGET_OUTCOME_LABELS[target.outcome]
                              : SALES_TARGET_STATUS_LABELS[target.status]}
                          </span>
                        )}
                      </div>

                      <DeletionAuditCallout
                        compact
                        deletedAtIso={target.deletedAtIso}
                        deletedByName={target.deletedByName}
                        deletedByRole={target.deletedByRole}
                        deletionReason={target.deletionReason}
                        itemLabel="Meta de Venda"
                      />

                      {isEval && (() => {
                        const evalResp = target.workerEvalResponseStatus || 'pendente';
                        return (
                          <div
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] space-y-1 ${
                              evalResp === 'desobediencia_registada'
                                ? 'bg-rose-50 border-rose-200 text-rose-900'
                                : evalResp === 'reavaliacao_pedida'
                                ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                                : evalResp === 'aceite'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                          >
                            <p className="font-semibold">
                              Resposta do trabalhador: {EVALUATION_RESPONSE_STATUS_LABELS[evalResp]}
                            </p>
                            {evalResp === 'reavaliacao_pedida' && target.workerEvalResponseNote && (
                              <p className="whitespace-pre-wrap">
                                Motivo: {target.workerEvalResponseNote}
                              </p>
                            )}
                            {evalResp === 'desobediencia_registada' && target.disobedienceNote && (
                              <p className="whitespace-pre-wrap">{target.disobedienceNote}</p>
                            )}
                          </div>
                        );
                      })()}

                      {!isDeleted && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEvalTarget(target);
                                setEvalAchieved(
                                  isEval ? String(target.achievedAmount) : String(target.targetAmount)
                                );
                                setEvalNote(target.evaluationNote || '');
                                setEvalError('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md"
                            >
                              <Award className="w-3 h-3" />
                              {isEval ? 'Reavaliar' : 'Avaliar Resultado'}
                            </button>

                            {isEval && (!target.workerEvalResponseStatus || target.workerEvalResponseStatus === 'pendente') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDisobSalesTarget(target);
                                  setDisobSalesNote('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-md"
                              >
                                <AlertTriangle className="w-3 h-3" />
                                Registar Desobediência (LGT)
                              </button>
                            )}
                          </div>
                          {canPermanentlyDelete && (
                            <button
                              type="button"
                              disabled={deletingTargetId === target.id}
                              onClick={() => setConfirmDeleteSalesTarget(target)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 rounded-md disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              Eliminar
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* Collapsible Methodology Audit Panel */}
      {rulesInfoOpen && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700">
          <div className="space-y-1.5">
            <p className="font-bold text-slate-900">
              Pilar 1 · Conduta, Assiduidade &amp; Disciplina (máx. 65 pts)
            </p>
            <ul className="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
              <li>Base de conduta íntegra: 55 pts + Bónus Ficha Limpa (+6 pts) + Assiduidade Exemplar (+4 pts = 65/65).</li>
              <li>Assiduidade &amp; Pontualidade: −2,5 pts por atraso injustificado · −5 pts por falta injustificada (máx. −22 pts; faltas justificadas não penalizam).</li>
              <li>Advertência Leve: −10 pts · Moderada: −18 pts · Grave: −28 pts · Reincidência (≥3): −5 pts (rascunhos, canceladas e anuladas não penalizam).</li>
              <li>Processo Disciplinar Em Curso: −16 pts (−22 pts c/ suspensão preventiva) · Admoestação Verbal: −12 pts · Admoestação Registada: −20 pts · Redução Salarial: −28 pts · Despedimento: −42 pts.</li>
              <li>Salvaguarda de integridade: advertências, processos activos/sancionados ou excesso de faltas injustificadas limitam o teto de classificação.</li>
            </ul>
          </div>
          <div className="space-y-1.5">
            <p className="font-bold text-slate-900">
              Pilar 2 · Interacção, Tarefas &amp; Metas de Venda (máx. 35 pts)
            </p>
            <ul className="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
              <li>Portal activado e utilizado: +6 pts · Mural: +2 pts/reacção e +3 pts/comentário.</li>
              <li>Actividades confirmadas (+4 cada) · Sugestões/Elogios (+3/+6) · Docs. validados (+2,5) · Entregas lidas (+2).</li>
              <li>Tarefas atribuídas: pontuação por cumprimento no prazo, aceitação &lt;24h e avaliação em estrelas (penalização em atrasos).</li>
              <li>Metas de Venda Periódicas: +6 pts (Superada ≥110%), +4 pts (Atingida 100%), +1 pt (Parcial 70–99%), −4 pts (Não Atingida &lt;70%).</li>
              <li>Níveis: Diamante (88–100) · Ouro (74–87) · Prata (58–73) · Bronze (40–57) · Em Acompanhamento (0–39).</li>
            </ul>
          </div>
        </div>
      )}

      {/* Search, Filters & Sortable Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-4">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar colaborador, MEC ou função..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            >
              <option value="todos">Departamento: Todos</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={tierFilter}
              onChange={(e) =>
                setTierFilter(e.target.value as 'todos' | WorkerGamificationTier)
              }
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            >
              <option value="todos">Classificação: Todas</option>
              <option value="diamante">Diamante (88–100 pts)</option>
              <option value="ouro">Ouro (74–87 pts)</option>
              <option value="prata">Prata (58–73 pts)</option>
              <option value="bronze">Bronze (40–57 pts)</option>
              <option value="acompanhamento">Em Acompanhamento (0–39 pts)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={portalFilter}
              onChange={(e) =>
                setPortalFilter(e.target.value as 'todos' | 'com_portal' | 'sem_portal')
              }
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            >
              <option value="todos">Portal: Todos</option>
              <option value="com_portal">Com Portal Activo</option>
              <option value="sem_portal">Sem Portal Activo</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <SortableTh
                  label="#"
                  sortKey="rank"
                  sort={sort}
                  onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                  className="px-4 py-2.5 w-14"
                />
                <SortableTh
                  label="Colaborador"
                  sortKey="name"
                  sort={sort}
                  onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                  className="px-4 py-2.5"
                />
                <SortableTh
                  label="Departamento"
                  sortKey="dept"
                  sort={sort}
                  onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                  className="px-4 py-2.5"
                />
                <SortableTh
                  label="Disciplina"
                  sortKey="discipline"
                  sort={sort}
                  onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                  className="px-4 py-2.5"
                />
                <SortableTh
                  label="Interacção"
                  sortKey="interaction"
                  sort={sort}
                  onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                  className="px-4 py-2.5"
                />
                <SortableTh
                  label="Estrelas"
                  sortKey="stars"
                  sort={sort}
                  onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                  className="px-4 py-2.5"
                />
                <SortableTh
                  label="Pts"
                  sortKey="score"
                  sort={sort}
                  align="right"
                  onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                  className="px-4 py-2.5"
                />
                <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 text-right">
                  Detalhe
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Nenhum colaborador encontrado para os critérios seleccionados.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const p = item.profile;
                  const tMeta = GAMIFICATION_TIER_META[p.tier];
                  return (
                    <tr
                      key={p.employeeId}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      onClick={() => setSelectedItem(item)}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-slate-700 tabular-nums">
                        {item.companyRankPosition}.º
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{p.employeeName}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          MEC {p.employeeMec}
                          {!item.portal?.active && (
                            <span className="ml-1.5 font-sans text-amber-700">
                              (sem portal activo)
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {p.employeeDepartment || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            p.warningsTotalCount === 0 &&
                            p.processesTotalCount === 0 &&
                            (p.absencesUnjustifiedCount ?? 0) === 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {p.disciplineScore}/65
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {p.warningsTotalCount} adv. · {p.processesTotalCount} PD
                          {(p.tardinessUnjustifiedCount ?? 0) + (p.absencesUnjustifiedCount ?? 0) > 0
                            ? ` · ${p.tardinessUnjustifiedCount ?? 0}at/${p.absencesUnjustifiedCount ?? 0}fl`
                            : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-blue-900 tabular-nums">
                          {p.interactionScore}/{item.interactionCap}
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {p.muralReactionsCount + p.muralCommentsCount} mural ·{' '}
                          {p.activitiesConfirmedCount} act.
                          {p.salesTargetEnabled ? ` · ${p.salesTargetsAchieved ?? 0}/${p.salesTargetsTotal ?? 0} metas` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StarRatingDisplay stars={p.stars} size="sm" />
                        <span
                          className={`mt-1 inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${tMeta.badgeBgClass} ${tMeta.badgeTextClass} ${tMeta.borderClass}`}
                        >
                          {tMeta.shortLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {p.totalScore}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedItem(item);
                          }}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                        >
                          Auditar
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee Gamification Audit Modal */}
      {selectedItem && (
        <Modal
          open={Boolean(selectedItem)}
          onClose={() => setSelectedItem(null)}
          title={`Auditoria de Classificação — ${selectedItem.profile.employeeName}`}
          size="lg"
        >
          {(() => {
            const p = selectedItem.profile;
            const tMeta = GAMIFICATION_TIER_META[p.tier];
            return (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded border text-xs font-bold ${tMeta.badgeBgClass} ${tMeta.badgeTextClass} ${tMeta.borderClass}`}
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        {tMeta.label}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        Posição Empresa #{selectedItem.companyRankPosition}
                        {selectedItem.portal?.active ? ` · Portal #${p.rankPosition}` : ''} · MEC{' '}
                        {p.employeeMec}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5">{p.statusNote}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <StarRatingDisplay stars={p.stars} size="lg" />
                    <p className="font-mono text-xs text-slate-500 mt-0.5 tabular-nums">
                      {p.totalScore} / 100 pontos
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-900 flex items-center justify-between">
                      <span>Conduta &amp; Disciplina</span>
                      <span className="font-mono">{p.disciplineScore}/65 pts</span>
                    </p>
                    <ul className="space-y-1.5 text-slate-600">
                      <li className="flex justify-between">
                        <span>Base + Bónus ficha limpa</span>
                        <span className="font-mono font-semibold text-slate-900">
                          +{p.disciplineBasePoints + p.cleanRecordBonus}
                        </span>
                      </li>
                      <li className="flex justify-between">
                        <span>
                          Advertências ({p.warningsLightCount}L / {p.warningsModerateCount}M /{' '}
                          {p.warningsGraveCount}G)
                        </span>
                        <span className="font-mono font-semibold text-rose-700">
                          -{p.warningsPenalty}
                        </span>
                      </li>
                      <li className="flex justify-between">
                        <span>
                          Processos ({p.processesActiveCount} em curso / {p.processesConcludedCount}{' '}
                          sancionado(s))
                        </span>
                        <span className="font-mono font-semibold text-rose-700">
                          -{p.processesPenalty}
                        </span>
                      </li>
                      <li className="flex justify-between pt-1.5 border-t border-slate-100">
                        <span>
                          Assiduidade ({p.tardinessUnjustifiedCount ?? 0} atrasos ·{' '}
                          {p.absencesUnjustifiedCount ?? 0} faltas injust.)
                        </span>
                        <span className="font-mono font-semibold">
                          {(p.attendanceBonus ?? 0) > 0 && (
                            <span className="text-emerald-700">+{p.attendanceBonus}</span>
                          )}
                          {(p.attendancePenalty ?? 0) > 0 && (
                            <span className="text-rose-700">-{p.attendancePenalty}</span>
                          )}
                          {(p.attendanceBonus ?? 0) === 0 && (p.attendancePenalty ?? 0) === 0 && (
                            <span className="text-slate-500">0</span>
                          )}
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-900 flex items-center justify-between">
                      <span>Interacção, Tarefas &amp; Metas</span>
                      <span className="font-mono text-blue-900">
                        {p.interactionScore}/{selectedItem.interactionCap} pts
                      </span>
                    </p>
                    {selectedItem.rawInteractionScore > selectedItem.interactionCap && (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        Interacção bruta ({selectedItem.rawInteractionScore}/35 pts) limitada ao teto
                        disciplinar de {selectedItem.interactionCap} pts.
                      </p>
                    )}
                    <ul className="space-y-1.5 text-slate-600">
                      <li className="flex justify-between">
                        <span>Portal activado</span>
                        <span className="font-mono font-semibold text-slate-900">
                          +{p.portalActivatedBonus}
                        </span>
                      </li>
                      <li className="flex justify-between">
                        <span>Mural (reacções / comentários)</span>
                        <span className="font-mono text-slate-900">
                          {p.muralReactionsCount} / {p.muralCommentsCount}
                        </span>
                      </li>
                      <li className="flex justify-between">
                        <span>Actividades confirmadas</span>
                        <span className="font-mono text-slate-900">{p.activitiesConfirmedCount}</span>
                      </li>
                      <li className="flex justify-between">
                        <span>Sugestões/Elogios (implementadas)</span>
                        <span className="font-mono text-slate-900">
                          {p.feedbackSubmittedCount} ({p.feedbackImplementedCount})
                        </span>
                      </li>
                      <li className="flex justify-between">
                        <span>Docs. validados / Entregas lidas</span>
                        <span className="font-mono text-slate-900">
                          {p.personalDocsValidatedCount} / {p.deliveriesConfirmedCount}
                        </span>
                      </li>
                      <li className="flex justify-between items-start gap-2 pt-1.5 border-t border-slate-100">
                        <span>
                          Tarefas ({p.tasksAssignedCount ?? 0} · {p.tasksCompletedOnTimeCount ?? 0} no prazo ·{' '}
                          {p.tasksAcceptedOnTimeCount ?? 0} resp. 24h)
                          {(p.tasksEvaluatedCount ?? 0) > 0 && (
                            <span className="block text-[10px] text-amber-700 font-semibold">
                              Avaliação média: {(p.tasksAvgRating ?? 0).toFixed(1).replace('.', ',')} ★ ({p.tasksEvaluatedCount})
                            </span>
                          )}
                        </span>
                        <span className="font-mono font-semibold whitespace-nowrap">
                          <span className="text-emerald-700">+{p.tasksScore ?? 0}</span>
                          {(p.tasksPenalty ?? 0) > 0 && (
                            <span className="text-rose-700 ml-1">-{p.tasksPenalty}</span>
                          )}
                        </span>
                      </li>
                      {p.salesTargetEnabled && (
                        <li className="flex justify-between items-start gap-2 pt-1.5 border-t border-slate-100">
                          <span>
                            Metas de Venda ({p.salesTargetsAchieved ?? 0}/{p.salesTargetsTotal ?? 0} ·{' '}
                            {p.salesTargetsExceeded ?? 0} superadas · {p.salesTargetsMissed ?? 0} falhadas)
                          </span>
                          <span className="font-mono font-semibold whitespace-nowrap">
                            <span className="text-emerald-700">+{p.salesScore ?? 0}</span>
                            {(p.salesPenalty ?? 0) > 0 && (
                              <span className="text-rose-700 ml-1">-{p.salesPenalty}</span>
                            )}
                          </span>
                        </li>
                      )}
                    </ul>
                  </div>
                </div>

                {p.improvementTip && (
                  <div className="rounded-lg bg-blue-50/70 border border-blue-200 px-3 py-2 text-xs text-blue-950">
                    <span className="font-semibold">Orientação de Evolução ({p.nextTierLabel || 'Meta'}):</span>{' '}
                    {p.improvementTip}
                  </div>
                )}

                {p.badges.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-900">Distintivos Atribuídos</p>
                    <div className="flex flex-wrap gap-2">
                      {p.badges.map((bid) => (
                        <span
                          key={bid}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold"
                        >
                          <Medal className="w-3.5 h-3.5 text-amber-600" />
                          {GAMIFICATION_BADGE_META[bid].label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {!selectedItem.portal?.active && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex items-start gap-2 text-[11px] text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Este colaborador ainda não tem um Portal do Trabalhador activo. A
                      classificação está apurada internamente e será publicada no Portal assim que
                      activar as suas credenciais em <strong>Dados &amp; Acessos</strong>.
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Modal HR: Criar Meta de Venda */}
      <Modal
        open={hrSalesModalOpen}
        onClose={() => !hrSalesSaving && setHrSalesModalOpen(false)}
        title="Definir Meta de Venda (RH)"
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={hrSalesSaving}
              onClick={() => setHrSalesModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-sales-target-form"
              disabled={hrSalesSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {hrSalesSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Target className="w-3.5 h-3.5" />}
              Atribuir Meta
            </button>
          </>
        }
      >
        <form id="hr-sales-target-form" onSubmit={handleHrCreateSales} className="space-y-4 text-xs">
          {hrSalesError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{hrSalesError}</span>
            </div>
          )}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Trabalhador *</label>
            <select
              required
              value={hrSalesEmpId}
              onChange={(e) => {
                const id = e.target.value;
                setHrSalesEmpId(id);
                const emp = salesEligibleEmployees.find((x) => x.id === id);
                if (emp?.salesTargetCurrency) setHrSalesCurrency(emp.salesTargetCurrency);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Seleccione...</option>
              {salesEligibleEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.mecNumber}) · {emp.salesTargetCurrency || 'AOA'}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Título *</label>
              <input
                type="text"
                required
                maxLength={180}
                value={hrSalesTitle}
                onChange={(e) => setHrSalesTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Periodicidade *</label>
              <select
                value={hrSalesPeriodType}
                onChange={(e) => setHrSalesPeriodType(e.target.value as SalesTargetPeriodType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(SALES_TARGET_PERIOD_LABELS) as SalesTargetPeriodType[]).map((k) => (
                  <option key={k} value={k}>
                    {SALES_TARGET_PERIOD_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Período *</label>
              <input
                type="text"
                required
                maxLength={80}
                value={hrSalesPeriodLabel}
                onChange={(e) => setHrSalesPeriodLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Início *</label>
              <input
                type="date"
                required
                value={hrSalesStartDate}
                onChange={(e) => setHrSalesStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fim *</label>
              <input
                type="date"
                required
                min={hrSalesStartDate}
                value={hrSalesEndDate}
                onChange={(e) => setHrSalesEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Objectivo *</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={hrSalesAmount}
                onChange={(e) => setHrSalesAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Moeda *</label>
              <select
                value={hrSalesCurrency}
                onChange={(e) => setHrSalesCurrency(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="AOA">AOA</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Observações</label>
            <textarea
              rows={2}
              maxLength={2000}
              value={hrSalesNotes}
              onChange={(e) => setHrSalesNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>

      {/* Modal HR: Avaliar Meta de Venda */}
      <Modal
        open={Boolean(evalTarget)}
        onClose={() => !evalSaving && setEvalTarget(null)}
        title="Avaliar Meta de Venda"
        subtitle={evalTarget ? `${evalTarget.code} — ${evalTarget.employeeName}` : ''}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={evalSaving}
              onClick={() => setEvalTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-eval-sales-form"
              disabled={evalSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {evalSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Award className="w-3.5 h-3.5" />}
              Confirmar Avaliação
            </button>
          </>
        }
      >
        {evalTarget && (
          <form id="hr-eval-sales-form" onSubmit={handleHrEvalSales} className="space-y-3 text-xs">
            {evalError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                {evalError}
              </div>
            )}
            <p className="text-slate-600">
              Objectivo: <strong className="font-mono">{formatMoneyAmount(evalTarget.targetAmount, evalTarget.currency)}</strong>
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Valor Realizado ({evalTarget.currency}) *</label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={evalAchieved}
                onChange={(e) => setEvalAchieved(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            {hrEvalPreview && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex items-center justify-between">
                <span className="font-semibold text-slate-700">{SALES_TARGET_OUTCOME_LABELS[hrEvalPreview.outcome]}</span>
                <span className="font-mono font-bold text-slate-900">{hrEvalPreview.achievementPercent}%</span>
              </div>
            )}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Parecer</label>
              <textarea
                rows={3}
                maxLength={1500}
                value={evalNote}
                onChange={(e) => setEvalNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Modal HR: Registar Desobediência LGT em Meta de Venda */}
      <Modal
        open={Boolean(disobSalesTarget)}
        onClose={() => !disobSalesSaving && setDisobSalesTarget(null)}
        title="Registar Desobediência (LGT Vigente)"
        subtitle={
          disobSalesTarget
            ? `${disobSalesTarget.code} — ${disobSalesTarget.employeeName}`
            : ''
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={disobSalesSaving}
              onClick={() => setDisobSalesTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-disob-sales-form"
              disabled={disobSalesSaving}
              className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
            >
              {disobSalesSaving ? 'A registar...' : 'Confirmar Registo (LGT)'}
            </button>
          </>
        }
      >
        <form id="hr-disob-sales-form" onSubmit={handleHrRecordSalesDisobedience} className="space-y-3 text-xs">
          <p className="text-slate-600 leading-relaxed">
            O trabalhador não respondeu à avaliação da meta com <strong>Aceitar</strong> ou{' '}
            <strong>Pedir reavaliação</strong>, o que constitui infracção disciplinar por desobediência nos termos da LGT vigente.
          </p>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Nota de Ocorrência / Enquadramento (opcional)
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={disobSalesNote}
              onChange={(e) => setDisobSalesNote(e.target.value)}
              placeholder="Falta de resposta obrigatória à avaliação (desobediência nos termos da LGT vigente)."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>

      <ConfirmActionModal
        open={Boolean(confirmDeleteSalesTarget)}
        onClose={() => !deletingTargetId && setConfirmDeleteSalesTarget(null)}
        onConfirm={(reason) => void handleHrDeleteSales(reason)}
        title="Apagar Meta de Venda"
        message={`Confirma que pretende apagar a meta ${confirmDeleteSalesTarget?.code || ''} (${confirmDeleteSalesTarget?.employeeName || ''})?`}
        detail="O registo e a justificação obrigatória ficarão visíveis no painel de RH e no Portal do Trabalhador."
        confirmLabel="Confirmar Eliminação"
        busy={Boolean(deletingTargetId)}
        requireReason
        reasonLabel="Justificação da Eliminação *"
      />
    </div>
  );
};
