import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Edit3,
  EyeOff,
  Megaphone,
  Newspaper,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  EPHEMERIS_CATEGORY_LABELS,
  WORKER_ACTIVITY_CATEGORY_LABELS,
  WORKER_ACTIVITY_KIND_LABELS,
  WORKER_MURAL_CATEGORY_LABELS,
  type CompanySettings,
  type Employee,
  type EphemerisActionRecord,
  type EphemerisCategory,
  type EphemerisDefinitionRecord,
  type WorkerActivityCategory,
  type WorkerActivityKind,
  type WorkerActivityRecord,
  type WorkerMuralCategory,
  type WorkerMuralPost,
} from '../types';
import {
  BUILTIN_AO_EPHEMERIDES,
  evaluateEphemerides,
  formatDateLongPt,
  formatIsoDateLocal,
  type EvaluatedEphemeris,
} from '../utils/ephemeridesEngine';
import { formatDatePt } from '../utils/lgtData';
import { ConfirmActionModal } from './ConfirmActionModal';
import {
  createMuralPost,
  createWorkerActivity,
  deleteEphemerisDefinition,
  ensureCompanyVitrinaKey,
  recordEphemerisOccurrenceAction,
  saveEphemerisDefinition,
} from '../utils/workerPortalService';
import { Modal } from './Modal';
import { RichTextEditor } from './RichTextEditor';
import { normalizeHtmlToRichMarkdown } from '../utils/richTextFormat';

interface WorkerEphemeridesSectionProps {
  workspaceOwnerId: string;
  vitrinaKey: string;
  onResolveVitrinaKey: (nextKey: string) => void;
  company: CompanySettings | null;
  employees: Employee[];
  ephemerisDefinitions: EphemerisDefinitionRecord[];
  ephemerisActions: EphemerisActionRecord[];
  muralPosts: WorkerMuralPost[];
  activities: WorkerActivityRecord[];
  departments: string[];
  currentUserName: string;
  currentUserEmail: string;
  onNavigateTab?: (tab: 'mural' | 'activities' | 'congratulations') => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

type EphemerisViewMode = 'radar' | 'calendar' | 'seniority';

const MONTH_LABELS_PT = [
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
];

const SHORT_MONTH_LABELS_PT = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
  'DEZ',
];

function getCountdownText(daysUntil: number): { label: string; emphasis: string } {
  if (daysUntil === 0) return { label: 'É hoje', emphasis: 'text-rose-700 font-semibold' };
  if (daysUntil === 1) return { label: 'Amanhã (1 dia)', emphasis: 'text-amber-700 font-semibold' };
  if (daysUntil > 1 && daysUntil <= 14) {
    return { label: `Faltam ${daysUntil} dias`, emphasis: 'text-blue-800 font-semibold' };
  }
  if (daysUntil > 14 && daysUntil <= 30) {
    return { label: `Em ${daysUntil} dias`, emphasis: 'text-slate-700 font-medium' };
  }
  if (daysUntil > 30) {
    return { label: `Em ${daysUntil} dias`, emphasis: 'text-slate-500' };
  }
  const abs = Math.abs(daysUntil);
  return {
    label: abs === 1 ? 'Passou há 1 dia' : `Passou há ${abs} dias`,
    emphasis: 'text-slate-400',
  };
}

export function WorkerEphemeridesSection({
  workspaceOwnerId,
  vitrinaKey,
  onResolveVitrinaKey,
  company,
  employees,
  ephemerisDefinitions,
  ephemerisActions,
  muralPosts,
  activities,
  departments,
  currentUserName,
  currentUserEmail,
  onNavigateTab,
  onNotifyToast,
}: WorkerEphemeridesSectionProps) {
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);
  const currentYear = Number(todayIso.slice(0, 4));

  const [viewMode, setViewMode] = useState<EphemerisViewMode>('radar');
  const [calendarYear, setCalendarYear] = useState<number>(currentYear);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todas' | EphemerisCategory>('todas');
  const [onlyPendingProposals, setOnlyPendingProposals] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [sectionError, setSectionError] = useState('');

  // Modal 1: Mural Post Composer (pre-filled from Ephemeris)
  const [muralModalItem, setMuralModalItem] = useState<EvaluatedEphemeris | null>(null);
  const [muralTitle, setMuralTitle] = useState('');
  const [muralBody, setMuralBody] = useState('');
  const [muralCategory, setMuralCategory] = useState<WorkerMuralCategory>('cultura');
  const [muralTargetDept, setMuralTargetDept] = useState('');
  const [muralAllowReactions, setMuralAllowReactions] = useState(true);
  const [muralAllowComments, setMuralAllowComments] = useState(true);
  const [muralPinned, setMuralPinned] = useState(false);
  const [muralPublished, setMuralPublished] = useState(true);
  const [muralSaving, setMuralSaving] = useState(false);
  const [muralError, setMuralError] = useState('');

  // Modal 2: Activity Scheduler (pre-filled from Ephemeris — 2 weeks lead window)
  const [actModalItem, setActModalItem] = useState<EvaluatedEphemeris | null>(null);
  const [actKind, setActKind] = useState<WorkerActivityKind>('extra_laboral');
  const [actCategory, setActCategory] = useState<WorkerActivityCategory>('convivio');
  const [actTitle, setActTitle] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actDateIso, setActDateIso] = useState('');
  const [actStartTime, setActStartTime] = useState('10:00');
  const [actEndTime, setActEndTime] = useState('');
  const [actLocation, setActLocation] = useState('');
  const [actOrganizer, setActOrganizer] = useState('');
  const [actTargetDept, setActTargetDept] = useState('');
  const [actRequiresRsvp, setActRequiresRsvp] = useState(true);
  const [actMandatory, setActMandatory] = useState(false);
  const [actPublished, setActPublished] = useState(true);
  const [actSaving, setActSaving] = useState(false);
  const [actError, setActError] = useState('');

  // Modal 3: Create / Edit Ephemeris Definition
  const [defModalOpen, setDefModalOpen] = useState(false);
  const [editingDefTarget, setEditingDefTarget] = useState<EvaluatedEphemeris | null>(null);
  const [defTitle, setDefTitle] = useState('');
  const [defDesc, setDefDesc] = useState('');
  const [defCategory, setDefCategory] = useState<EphemerisCategory>('personalizada');
  const [defRecurrence, setDefRecurrence] = useState<'annual' | 'one_time'>('annual');
  const [defMonth, setDefMonth] = useState<number>(Number(todayIso.slice(5, 7)));
  const [defDay, setDefDay] = useState<number>(Number(todayIso.slice(8, 10)));
  const [defOneTimeYear, setDefOneTimeYear] = useState<number>(currentYear);
  const [defActive, setDefActive] = useState(true);
  const [defSuggestMural, setDefSuggestMural] = useState(true);
  const [defMuralLeadDays, setDefMuralLeadDays] = useState(3);
  const [defMuralCategory, setDefMuralCategory] = useState<WorkerMuralCategory>('cultura');
  const [defMuralTitleTpl, setDefMuralTitleTpl] = useState('');
  const [defMuralBodyTpl, setDefMuralBodyTpl] = useState('');
  const [defSuggestActivity, setDefSuggestActivity] = useState(true);
  const [defActivityLeadDays, setDefActivityLeadDays] = useState(14);
  const [defActivityKind, setDefActivityKind] = useState<WorkerActivityKind>('extra_laboral');
  const [defActivityCategory, setDefActivityCategory] = useState<WorkerActivityCategory>('convivio');
  const [defActivityTitleTpl, setDefActivityTitleTpl] = useState('');
  const [defActivityDescTpl, setDefActivityDescTpl] = useState('');
  const [defActivityTime, setDefActivityTime] = useState('15:00');
  const [defActivityLocation, setDefActivityLocation] = useState('Sede da Empresa');
  const [defSaving, setDefSaving] = useState(false);
  const [defError, setDefError] = useState('');
  const [confirmDeleteDefOpen, setConfirmDeleteDefOpen] = useState(false);

  const companyName = company?.companyName || 'Nossa Empresa';

  const actionByOccurrenceKey = useMemo(() => {
    const map = new Map<string, EphemerisActionRecord>();
    ephemerisActions.forEach((a) => {
      if (a.occurrenceKey) map.set(a.occurrenceKey, a);
    });
    return map;
  }, [ephemerisActions]);

  // Rolling upcoming evaluation (used in Radar, Seniority & KPIs)
  const rollingEvaluated = useMemo(
    () =>
      evaluateEphemerides({
        companyName,
        companyFoundingDate: company?.foundingDate || '',
        definitions: ephemerisDefinitions,
        actions: ephemerisActions,
        employees,
        muralPosts,
        activities,
        todayIso,
        includeSeniority: true,
      }),
    [
      companyName,
      company?.foundingDate,
      ephemerisDefinitions,
      ephemerisActions,
      employees,
      muralPosts,
      activities,
      todayIso,
    ]
  );

  // Explicit year evaluation (used in Calendário Anual view)
  const yearlyEvaluated = useMemo(
    () =>
      evaluateEphemerides({
        companyName,
        companyFoundingDate: company?.foundingDate || '',
        definitions: ephemerisDefinitions,
        actions: ephemerisActions,
        employees,
        muralPosts,
        activities,
        todayIso,
        calendarYear,
        includeSeniority: true,
      }),
    [
      companyName,
      company?.foundingDate,
      ephemerisDefinitions,
      ephemerisActions,
      employees,
      muralPosts,
      activities,
      todayIso,
      calendarYear,
    ]
  );

  // KPIs
  const kpis = useMemo(() => {
    let activeTotal = 0;
    let activeActivity = 0;
    let activeMural = 0;
    let upcoming30 = 0;
    for (const item of rollingEvaluated) {
      if (!item.active) continue;
      if (item.hasAnyActiveProposal) activeTotal += 1;
      if (item.isActivityProposalActive) activeActivity += 1;
      if (item.isMuralProposalActive) activeMural += 1;
      if (item.daysUntil >= 0 && item.daysUntil <= 30) upcoming30 += 1;
    }
    return { activeTotal, activeActivity, activeMural, upcoming30 };
  }, [rollingEvaluated]);

  const activeList = useMemo(() => {
    const source = viewMode === 'calendar' ? yearlyEvaluated : rollingEvaluated;
    const q = search.trim().toLowerCase();
    return source.filter((item) => {
      if (viewMode === 'seniority' && item.source !== 'seniority') return false;
      if (categoryFilter !== 'todas' && item.category !== categoryFilter) return false;
      if (onlyPendingProposals && !item.hasAnyActiveProposal) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.employee?.fullName || '').toLowerCase().includes(q) ||
        (item.employee?.department || '').toLowerCase().includes(q)
      );
    });
  }, [viewMode, yearlyEvaluated, rollingEvaluated, search, categoryFilter, onlyPendingProposals]);

  // Split Radar items into Active Proposals vs Upcoming Horizon
  const activeProposalItems = useMemo(
    () => activeList.filter((item) => item.hasAnyActiveProposal),
    [activeList]
  );
  const horizonItems = useMemo(
    () => activeList.filter((item) => !item.hasAnyActiveProposal),
    [activeList]
  );

  const ensureVitrina = async (): Promise<string> => {
    if (vitrinaKey) return vitrinaKey;
    const resolved = await ensureCompanyVitrinaKey(workspaceOwnerId, company);
    if (resolved) onResolveVitrinaKey(resolved);
    return resolved;
  };

  // Open Mural Composer modal pre-populated with the ephemeris template
  const openMuralProposalModal = (item: EvaluatedEphemeris) => {
    setMuralError('');
    setMuralTitle(item.muralTitle);
    setMuralBody(normalizeHtmlToRichMarkdown(item.muralBody));
    setMuralCategory(item.muralCategory);
    setMuralTargetDept(item.employee?.department || '');
    setMuralAllowReactions(true);
    setMuralAllowComments(true);
    setMuralPinned(item.daysUntil <= 1);
    setMuralPublished(true);
    setMuralModalItem(item);
  };

  const handlePublishMuralFromEphemeris = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!muralModalItem) return;
    if (!muralTitle.trim() && !muralBody.trim()) {
      setMuralError('Introduza o título ou a mensagem comemorativa para publicar no Mural.');
      return;
    }
    setMuralSaving(true);
    setMuralError('');
    try {
      const key = await ensureVitrina();
      const postId = await createMuralPost({
        ownerId: workspaceOwnerId,
        vitrinaKey: key,
        category: muralCategory,
        title: muralTitle.trim(),
        body: normalizeHtmlToRichMarkdown(muralBody).trim(),
        mediaItems: [],
        allowReactions: muralAllowReactions,
        allowComments: muralAllowComments,
        pinned: muralPinned,
        published: muralPublished,
        targetDepartment: muralTargetDept,
        publishedByName: currentUserName || 'Recursos Humanos',
        publishedByEmail: currentUserEmail || '',
      });

      await recordEphemerisOccurrenceAction({
        ownerId: workspaceOwnerId,
        occurrenceKey: muralModalItem.occurrenceKey,
        ephemerisId: muralModalItem.id,
        ephemerisTitle: muralModalItem.title,
        occurrenceDateIso: muralModalItem.occurrenceDateIso,
        existingAction: actionByOccurrenceKey.get(muralModalItem.occurrenceKey),
        muralPatch: {
          status: 'publicado',
          postId,
          actedByName: currentUserName || 'Recursos Humanos',
        },
      });

      onNotifyToast?.({
        title: 'Publicado no Mural da Empresa',
        body: `A mensagem alusiva a "${muralModalItem.title}" foi publicada no Portal do Trabalhador.`,
        tone: 'success',
      });
      setMuralModalItem(null);
    } catch (err) {
      setMuralError(err instanceof Error ? err.message : 'Erro ao publicar no Mural.');
    } finally {
      setMuralSaving(false);
    }
  };

  // Open Activity Scheduler pre-populated (defaulting to suggested working date if weekend)
  const openActivityProposalModal = (item: EvaluatedEphemeris) => {
    setActError('');
    setActKind(item.activityKind);
    setActCategory(item.activityCategory);
    setActTitle(item.activityTitle);
    setActDesc(item.activityDesc);
    setActDateIso(
      item.isWeekend ? item.suggestedActivityDateIso : item.occurrenceDateIso
    );
    setActStartTime(item.activityDefaultTime || '15:00');
    setActEndTime('');
    setActLocation(item.activityDefaultLocation || 'Sede da Empresa');
    setActOrganizer('Recursos Humanos');
    setActTargetDept('');
    setActRequiresRsvp(true);
    setActMandatory(false);
    setActPublished(true);
    setActModalItem(item);
  };

  const handleCreateActivityFromEphemeris = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actModalItem) return;
    if (!actTitle.trim() || !actDateIso.trim() || !actLocation.trim()) {
      setActError('Título, data prevista e local são obrigatórios para criar a actividade.');
      return;
    }
    setActSaving(true);
    setActError('');
    try {
      const key = await ensureVitrina();
      const activityId = await createWorkerActivity({
        ownerId: workspaceOwnerId,
        vitrinaKey: key,
        kind: actKind,
        category: actCategory,
        title: actTitle.trim(),
        description: actDesc.trim(),
        dateIso: actDateIso.trim(),
        endDateIso: '',
        startTime: actStartTime.trim() || '10:00',
        endTime: actEndTime.trim(),
        location: actLocation.trim(),
        organizer: actOrganizer.trim() || currentUserName || 'Recursos Humanos',
        targetDepartment: actTargetDept.trim(),
        mandatory: actMandatory,
        requiresRsvp: actRequiresRsvp,
        maxParticipants: 0,
        published: actPublished,
        createdByName: currentUserName || 'Recursos Humanos',
        createdByEmail: currentUserEmail || '',
      });

      await recordEphemerisOccurrenceAction({
        ownerId: workspaceOwnerId,
        occurrenceKey: actModalItem.occurrenceKey,
        ephemerisId: actModalItem.id,
        ephemerisTitle: actModalItem.title,
        occurrenceDateIso: actModalItem.occurrenceDateIso,
        existingAction: actionByOccurrenceKey.get(actModalItem.occurrenceKey),
        activityPatch: {
          status: 'criada',
          activityId,
          actedByName: currentUserName || 'Recursos Humanos',
        },
      });

      onNotifyToast?.({
        title: 'Actividade Agendada',
        body: `"${actTitle.trim()}" criada na agenda dos trabalhadores para ${formatDatePt(actDateIso)}.`,
        tone: 'success',
      });
      setActModalItem(null);
    } catch (err) {
      setActError(err instanceof Error ? err.message : 'Erro ao criar actividade.');
    } finally {
      setActSaving(false);
    }
  };

  const handleToggleChannelStatus = async (
    item: EvaluatedEphemeris,
    channel: 'mural' | 'activity',
    nextStatus: 'ignorado' | 'pendente'
  ) => {
    const key = `${item.occurrenceKey}_${channel}`;
    setBusyKey(key);
    setSectionError('');
    try {
      await recordEphemerisOccurrenceAction({
        ownerId: workspaceOwnerId,
        occurrenceKey: item.occurrenceKey,
        ephemerisId: item.id,
        ephemerisTitle: item.title,
        occurrenceDateIso: item.occurrenceDateIso,
        existingAction: actionByOccurrenceKey.get(item.occurrenceKey),
        ...(channel === 'mural'
          ? {
              muralPatch: {
                status: nextStatus,
                postId: nextStatus === 'pendente' ? '' : item.muralPostId,
                actedByName: currentUserName || 'Recursos Humanos',
              },
            }
          : {
              activityPatch: {
                status: nextStatus,
                activityId: nextStatus === 'pendente' ? '' : item.activityId,
                actedByName: currentUserName || 'Recursos Humanos',
              },
            }),
      });
      onNotifyToast?.({
        title: nextStatus === 'ignorado' ? 'Proposta ignorada neste ciclo' : 'Proposta reactivada',
        body:
          nextStatus === 'ignorado'
            ? `"${item.title}" não voltará a notificar para ${channel === 'mural' ? 'o Mural' : 'Actividade'} em ${formatDatePt(item.occurrenceDateIso)}.`
            : `Sugestão para "${item.title}" novamente disponível.`,
        tone: 'info',
      });
    } catch (err) {
      setSectionError(err instanceof Error ? err.message : 'Erro ao actualizar estado da proposta.');
    } finally {
      setBusyKey(null);
    }
  };

  const openNewEphemerisModal = () => {
    setEditingDefTarget(null);
    setDefTitle('');
    setDefDesc('');
    setDefCategory('personalizada');
    setDefRecurrence('annual');
    setDefMonth(Number(todayIso.slice(5, 7)));
    setDefDay(Number(todayIso.slice(8, 10)));
    setDefOneTimeYear(currentYear);
    setDefActive(true);
    setDefSuggestMural(true);
    setDefMuralLeadDays(3);
    setDefMuralCategory('cultura');
    setDefMuralTitleTpl('{efemeride} · Mensagem da {empresa}');
    setDefMuralBodyTpl(
      'Estimados colaboradores,\n\nAssinalamos em **{data}** a efeméride **{efemeride}**. Agradecemos o compromisso de toda a equipa da **{empresa}**!'
    );
    setDefSuggestActivity(true);
    setDefActivityLeadDays(14);
    setDefActivityKind('extra_laboral');
    setDefActivityCategory('convivio');
    setDefActivityTitleTpl('Actividade Comemorativa · {efemeride}');
    setDefActivityDescTpl('Acção comemorativa alusiva a {efemeride} na {empresa}.');
    setDefActivityTime('15:00');
    setDefActivityLocation('Sede da Empresa');
    setDefError('');
    setDefModalOpen(true);
  };

  const openEditEphemerisModal = (item: EvaluatedEphemeris) => {
    const cr = item.customRecord;
    setEditingDefTarget(item);
    setDefTitle(item.title);
    setDefDesc(item.description);
    setDefCategory(item.category);
    setDefRecurrence(cr?.recurrence || 'annual');
    setDefMonth(cr?.month || item.month);
    setDefDay(cr?.day || item.day);
    setDefOneTimeYear(cr?.oneTimeYear || currentYear);
    setDefActive(item.active);
    setDefSuggestMural(item.suggestMural);
    setDefMuralLeadDays(item.muralLeadDays);
    setDefMuralCategory(item.muralCategory);
    setDefMuralTitleTpl(item.muralTitleTemplate);
    setDefMuralBodyTpl(normalizeHtmlToRichMarkdown(item.muralBodyTemplate));
    setDefSuggestActivity(item.suggestActivity);
    setDefActivityLeadDays(item.activityLeadDays);
    setDefActivityKind(item.activityKind);
    setDefActivityCategory(item.activityCategory);
    setDefActivityTitleTpl(item.activityTitleTemplate);
    setDefActivityDescTpl(item.activityDescTemplate);
    setDefActivityTime(item.activityDefaultTime);
    setDefActivityLocation(item.activityDefaultLocation);
    setDefError('');
    setDefModalOpen(true);
  };

  const handleSaveDefinition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!defTitle.trim()) {
      setDefError('O título da efeméride é obrigatório.');
      return;
    }
    setDefSaving(true);
    setDefError('');
    try {
      const existingRec = editingDefTarget?.customRecord;
      await saveEphemerisDefinition({
        ownerId: workspaceOwnerId,
        existingId: existingRec?.id,
        builtinKey: editingDefTarget?.builtinKey || '',
        title: defTitle.trim(),
        description: defDesc.trim(),
        category: defCategory,
        recurrence: defRecurrence,
        month: defMonth,
        day: defDay,
        oneTimeYear: defRecurrence === 'one_time' ? defOneTimeYear : 0,
        active: defActive,
        suggestMural: defSuggestMural,
        muralLeadDays: defMuralLeadDays,
        muralCategory: defMuralCategory,
        muralTitleTemplate: defMuralTitleTpl,
        muralBodyTemplate: defMuralBodyTpl,
        suggestActivity: defSuggestActivity,
        activityLeadDays: defActivityLeadDays,
        activityKind: defActivityKind,
        activityCategory: defActivityCategory,
        activityTitleTemplate: defActivityTitleTpl,
        activityDescTemplate: defActivityDescTpl,
        activityDefaultTime: defActivityTime,
        activityDefaultLocation: defActivityLocation,
        createdByName: currentUserName || 'Recursos Humanos',
        createdByEmail: currentUserEmail || '',
        hasExistingDoc: Boolean(existingRec),
      });
      onNotifyToast?.({
        title: existingRec ? 'Efeméride actualizada' : 'Efeméride registada',
        body: `"${defTitle.trim()}" guardada no calendário comemorativo.`,
        tone: 'success',
      });
      setDefModalOpen(false);
    } catch (err) {
      setDefError(err instanceof Error ? err.message : 'Erro ao guardar efeméride.');
    } finally {
      setDefSaving(false);
    }
  };

  const handleDeleteOrResetDefinition = async () => {
    if (!editingDefTarget?.customRecord) return;
    setDefSaving(true);
    setDefError('');
    try {
      await deleteEphemerisDefinition(workspaceOwnerId, editingDefTarget.customRecord.id);
      onNotifyToast?.({
        title: editingDefTarget.builtinKey ? 'Padrão restaurado' : 'Efeméride eliminada',
        body: editingDefTarget.builtinKey
          ? `A efeméride "${editingDefTarget.title}" voltou às definições originais de Angola.`
          : `"${editingDefTarget.title}" foi removida do rastreio.`,
        tone: 'info',
      });
      setConfirmDeleteDefOpen(false);
      setDefModalOpen(false);
    } catch (err) {
      setDefError(err instanceof Error ? err.message : 'Erro ao remover registo.');
      setConfirmDeleteDefOpen(false);
    } finally {
      setDefSaving(false);
    }
  };

  const renderEphemerisRow = (item: EvaluatedEphemeris) => {
    const countdown = getCountdownText(item.daysUntil);
    const muralDone = item.muralStatus === 'publicado';
    const muralIgnored = item.muralStatus === 'ignorado';
    const actDone = item.activityStatus === 'criada';
    const actIgnored = item.activityStatus === 'ignorado';
    const isMovableBuiltin =
      item.source === 'builtin' &&
      !item.customRecord &&
      BUILTIN_AO_EPHEMERIDES.some(
        (s) => s.builtinKey === item.builtinKey && s.rule.type !== 'fixed'
      );

    return (
      <div
        key={`${item.occurrenceKey}_${item.source}`}
        className={`bg-white border rounded-xl p-4 transition-colors ${
          item.hasAnyActiveProposal ? 'border-blue-300 bg-blue-50/15' : 'border-slate-200'
        } ${!item.active ? 'opacity-65' : ''}`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          {/* Date Column + Main Copy */}
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-14 shrink-0 rounded-lg border border-slate-200 bg-slate-50 py-2 text-center">
              <div className="text-[10px] font-bold tracking-wider text-slate-500">
                {SHORT_MONTH_LABELS_PT[item.month - 1]}
              </div>
              <div className="font-mono text-xl font-bold text-slate-900 leading-tight tabular-nums">
                {String(item.day).padStart(2, '0')}
              </div>
              <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                {item.occurrenceDateIso.slice(0, 4)}
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                <span className="font-semibold text-slate-700">
                  {EPHEMERIS_CATEGORY_LABELS[item.category]}
                </span>
                <span>·</span>
                <span>{item.weekdayLabel}</span>
                <span>·</span>
                <span className={countdown.emphasis}>{countdown.label}</span>
                {isMovableBuiltin && (
                  <>
                    <span>·</span>
                    <span className="text-slate-500">Data móvel automática</span>
                  </>
                )}
                {!item.active && (
                  <>
                    <span>·</span>
                    <span className="text-rose-600 font-medium">Desactivada</span>
                  </>
                )}
              </div>

              <h4 className="text-sm font-bold text-slate-900 leading-snug">{item.title}</h4>
              <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
            </div>
          </div>

          {/* Configure / Edit & Quick Congratulations Action */}
          <div className="flex items-center gap-2 shrink-0 self-start">
            {item.builtinKey === 'empresa_aniversario' && onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('congratulations')}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                title="Gerir o envio automático de parabéns por e-mail a toda a equipa"
              >
                <Users className="w-3.5 h-3.5" />
                Parabéns por E-mail
              </button>
            )}
            {item.source !== 'seniority' && (
              <button
                type="button"
                onClick={() => openEditEphemerisModal(item)}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                title="Configurar antecedência, modelo de texto ou activar/desactivar"
              >
                <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                Configurar
              </button>
            )}
          </div>
        </div>

        {/* Proposal Action Bar (Activity 2 weeks ahead & Mural post) */}
        <div className="mt-3.5 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Channel A: Actividade (2 semanas de antecedência) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <CalendarPlus className="w-3.5 h-3.5 text-blue-800 shrink-0" />
                <span>Actividade Alusiva</span>
                <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                  ({item.activityLeadDays}d antes)
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {actDone ? (
                  <span className="text-emerald-700 font-medium">
                    Agendada{item.activityActedByName ? ` por ${item.activityActedByName}` : ''}
                    {!item.activityExists && ' (removida da agenda)'}
                  </span>
                ) : actIgnored ? (
                  <span>Ignorada para {formatDatePt(item.occurrenceDateIso)}</span>
                ) : !item.suggestActivity ? (
                  <span>Sugestão automática desligada (disponível manualmente)</span>
                ) : item.isActivityProposalActive ? (
                  <span className="text-blue-800 font-medium">
                    Proposta activa (dentro da janela de {item.activityLeadDays} dias)
                  </span>
                ) : item.daysUntil > item.activityLeadDays ? (
                  <span>
                    Proposta abre em {item.daysUntil - item.activityLeadDays} dia(s)
                  </span>
                ) : (
                  <span>Data do ciclo já decorreu</span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {actDone ? (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('activities')}
                    className="inline-flex items-center gap-1 h-8 px-2.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Ver na Agenda
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleChannelStatus(item, 'activity', 'pendente')}
                    disabled={busyKey === `${item.occurrenceKey}_activity`}
                    className="inline-flex items-center justify-center w-8 h-8 text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-md"
                    title="Repor sugestão"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : actIgnored ? (
                <button
                  type="button"
                  onClick={() => handleToggleChannelStatus(item, 'activity', 'pendente')}
                  disabled={busyKey === `${item.occurrenceKey}_activity`}
                  className="inline-flex items-center gap-1 h-8 px-2.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Repor
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openActivityProposalModal(item)}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                      item.isActivityProposalActive
                        ? 'text-white bg-blue-900 hover:bg-blue-800'
                        : 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <CalendarCheck2 className="w-3.5 h-3.5" />
                    Planear Actividade
                  </button>
                  {item.isActivityProposalActive && (
                    <button
                      type="button"
                      onClick={() => handleToggleChannelStatus(item, 'activity', 'ignorado')}
                      disabled={busyKey === `${item.occurrenceKey}_activity`}
                      className="inline-flex items-center justify-center w-8 h-8 text-slate-400 hover:text-slate-700 bg-white border border-slate-200 rounded-md"
                      title="Ignorar sugestão neste ciclo"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Channel B: Mural Post */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Megaphone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Postagem no Mural</span>
                <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                  ({item.muralLeadDays === 0 ? 'no próprio dia' : `${item.muralLeadDays}d antes`})
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {muralDone ? (
                  <span className="text-emerald-700 font-medium">
                    Publicada{item.muralActedByName ? ` por ${item.muralActedByName}` : ''}
                    {!item.muralPostExists && ' (removida do Mural)'}
                  </span>
                ) : muralIgnored ? (
                  <span>Ignorada para {formatDatePt(item.occurrenceDateIso)}</span>
                ) : !item.suggestMural ? (
                  <span>Sugestão automática desligada (disponível manualmente)</span>
                ) : item.isMuralProposalActive ? (
                  <span className="text-emerald-800 font-medium">
                    Proposta pronta para publicação no Mural
                  </span>
                ) : item.daysUntil > item.muralLeadDays ? (
                  <span>
                    Proposta abre em {item.daysUntil - item.muralLeadDays} dia(s)
                  </span>
                ) : (
                  <span>Data do ciclo já decorreu</span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {muralDone ? (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('mural')}
                    className="inline-flex items-center gap-1 h-8 px-2.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md whitespace-nowrap"
                  >
                    <Newspaper className="w-3.5 h-3.5" />
                    Ver no Mural
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleChannelStatus(item, 'mural', 'pendente')}
                    disabled={busyKey === `${item.occurrenceKey}_mural`}
                    className="inline-flex items-center justify-center w-8 h-8 text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-md"
                    title="Repor sugestão"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : muralIgnored ? (
                <button
                  type="button"
                  onClick={() => handleToggleChannelStatus(item, 'mural', 'pendente')}
                  disabled={busyKey === `${item.occurrenceKey}_mural`}
                  className="inline-flex items-center gap-1 h-8 px-2.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Repor
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openMuralProposalModal(item)}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                      item.isMuralProposalActive
                        ? 'text-white bg-emerald-700 hover:bg-emerald-600'
                        : 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Publicar no Mural
                  </button>
                  {item.isMuralProposalActive && (
                    <button
                      type="button"
                      onClick={() => handleToggleChannelStatus(item, 'mural', 'ignorado')}
                      disabled={busyKey === `${item.occurrenceKey}_mural`}
                      className="inline-flex items-center justify-center w-8 h-8 text-slate-400 hover:text-slate-700 bg-white border border-slate-200 rounded-md"
                      title="Ignorar sugestão neste ciclo"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {sectionError && (
        <div className="p-3.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{sectionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setSectionError('')}
            className="text-xs font-semibold hover:underline"
          >
            Fechar
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Propostas Activas Agora</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {kpis.activeTotal}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Datas dentro da janela de acção
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Actividades (2 Semanas)</p>
          <p className="font-mono text-2xl font-bold text-blue-900 mt-1 tabular-nums">
            {kpis.activeActivity}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Sugestões com 14d de antecedência
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Posts Mural Sugeridos</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {kpis.activeMural}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Mensagens prontas a publicar
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Próximos 30 Dias</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {kpis.upcoming30}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Efemérides & aniversários no radar
          </p>
        </div>
      </div>

      {/* Main Container & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-900" />
              Rastreio de Efemérides & Datas Comemorativas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              O sistema monitoriza feriados nacionais, marcos de saúde/cultura e antiguidade da equipa, propondo publicações no Mural e actividades com 2 semanas de antecedência.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'radar', label: 'Propostas & Radar' },
                  { id: 'calendar', label: 'Calendário Anual' },
                  { id: 'seniority', label: 'Antiguidade' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    viewMode === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openNewEphemerisModal}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Efeméride
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar efeméride ou colaborador..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'todas' | EphemerisCategory)}
              className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="todas">Todas as categorias</option>
              {(Object.keys(EPHEMERIS_CATEGORY_LABELS) as EphemerisCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {EPHEMERIS_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            {viewMode === 'calendar' && (
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                {[currentYear, currentYear + 1].map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setCalendarYear(yr)}
                    className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md tabular-nums ${
                      calendarYear === yr
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyPendingProposals}
              onChange={(e) => setOnlyPendingProposals(e.target.checked)}
              className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
            />
            <span>Mostrar apenas propostas activas</span>
          </label>
        </div>
      </div>

      {/* Content Area by View Mode */}
      {activeList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center">
          <CalendarIcon className="w-9 h-9 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-900">
            Nenhuma efeméride encontrada
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {viewMode === 'seniority'
              ? 'Adicione a data de admissão nos registos dos trabalhadores para acompanhar automaticamente os aniversários de antiguidade.'
              : 'Ajuste os filtros de pesquisa ou crie uma efeméride personalizada da empresa.'}
          </p>
        </div>
      ) : viewMode === 'radar' ? (
        <div className="space-y-5">
          {activeProposalItems.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Propostas Activas no Momento ({activeProposalItems.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Actividades sugeridas com 14 dias de antecedência · Posts no Mural perto da data
                </span>
              </div>
              <div className="space-y-2.5">{activeProposalItems.map(renderEphemerisRow)}</div>
            </div>
          )}

          {horizonItems.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Próximo Horizonte & Histórico Tratado ({horizonItems.length})
                </h3>
              </div>
              <div className="space-y-2.5">{horizonItems.map(renderEphemerisRow)}</div>
            </div>
          )}
        </div>
      ) : viewMode === 'calendar' ? (
        <div className="space-y-5">
          {Array.from({ length: 12 }, (_, idx) => idx + 1).map((monthNum) => {
            const monthItems = activeList
              .filter((it) => it.month === monthNum)
              .sort((a, b) => a.day - b.day);
            if (monthItems.length === 0) return null;
            return (
              <div key={monthNum} className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 px-1">
                  {MONTH_LABELS_PT[monthNum - 1]} {calendarYear} ({monthItems.length})
                </h3>
                <div className="space-y-2.5">{monthItems.map(renderEphemerisRow)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Aniversários de Admissão da Equipa ({activeList.length})
            </h3>
            <span className="text-[11px] text-slate-500">
              Marcos iguais ou superiores a 5 anos também propõem actividade com 14 dias de antecedência
            </span>
          </div>
          <div className="space-y-2.5">{activeList.map(renderEphemerisRow)}</div>
        </div>
      )}

      {/* MODAL 1: Publicar Postagem Alusiva no Mural */}
      <Modal
        open={Boolean(muralModalItem)}
        onClose={() => {
          if (!muralSaving) setMuralModalItem(null);
        }}
        title="Publicar Mensagem Alusiva no Mural"
        subtitle={
          muralModalItem
            ? `${muralModalItem.title} · ${formatDateLongPt(muralModalItem.occurrenceDateIso)}`
            : ''
        }
        size="lg"
      >
        <form onSubmit={handlePublishMuralFromEphemeris} className="space-y-4">
          {muralError && (
            <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {muralError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Categoria no Mural
              </label>
              <select
                value={muralCategory}
                onChange={(e) => setMuralCategory(e.target.value as WorkerMuralCategory)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(WORKER_MURAL_CATEGORY_LABELS) as WorkerMuralCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {WORKER_MURAL_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Departamento Destino
              </label>
              <select
                value={muralTargetDept}
                onChange={(e) => setMuralTargetDept(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Toda a Empresa</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Título da Publicação
            </label>
            <input
              type="text"
              value={muralTitle}
              onChange={(e) => setMuralTitle(e.target.value)}
              maxLength={200}
              required
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mensagem Comemorativa (editável)
            </label>
            <RichTextEditor
              value={muralBody}
              onChange={setMuralBody}
              placeholder="Escreva a mensagem alusiva à efeméride..."
              minHeightClass="min-h-[160px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={muralPublished}
                onChange={(e) => setMuralPublished(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Publicar imediatamente</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={muralPinned}
                onChange={(e) => setMuralPinned(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Fixar no topo do Mural</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={muralAllowReactions}
                onChange={(e) => setMuralAllowReactions(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Permitir reacções</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={muralAllowComments}
                onChange={(e) => setMuralAllowComments(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Permitir comentários</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setMuralModalItem(null)}
              disabled={muralSaving}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={muralSaving}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {muralSaving ? 'A publicar...' : 'Publicar no Mural'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: Planear e Agendar Actividade Alusiva */}
      <Modal
        open={Boolean(actModalItem)}
        onClose={() => {
          if (!actSaving) setActModalItem(null);
        }}
        title="Planear Actividade Alusiva à Efeméride"
        subtitle={
          actModalItem
            ? `${actModalItem.title} · Data comemorativa: ${formatDatePt(actModalItem.occurrenceDateIso)}`
            : ''
        }
        size="lg"
      >
        <form onSubmit={handleCreateActivityFromEphemeris} className="space-y-4">
          {actError && (
            <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {actError}
            </div>
          )}

          {actModalItem?.isWeekend && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                Esta efeméride calha a um fim-de-semana ({actModalItem.weekdayLabel}). Sugerimos antecipar a actividade para a sexta-feira útil ({formatDatePt(actModalItem.suggestedActivityDateIso)}).
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setActDateIso(actModalItem.suggestedActivityDateIso)}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 rounded-md hover:bg-amber-100 whitespace-nowrap"
                >
                  Usar Sexta ({formatDatePt(actModalItem.suggestedActivityDateIso)})
                </button>
                <button
                  type="button"
                  onClick={() => setActDateIso(actModalItem.occurrenceDateIso)}
                  className="px-2.5 py-1 text-[11px] font-medium bg-white border border-amber-200 rounded-md hover:bg-amber-100 whitespace-nowrap"
                >
                  Data exacta
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Natureza da Actividade
              </label>
              <select
                value={actKind}
                onChange={(e) => setActKind(e.target.value as WorkerActivityKind)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(WORKER_ACTIVITY_KIND_LABELS) as WorkerActivityKind[]).map((k) => (
                  <option key={k} value={k}>
                    {WORKER_ACTIVITY_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Categoria
              </label>
              <select
                value={actCategory}
                onChange={(e) => setActCategory(e.target.value as WorkerActivityCategory)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(WORKER_ACTIVITY_CATEGORY_LABELS) as WorkerActivityCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {WORKER_ACTIVITY_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Título da Actividade
            </label>
            <input
              type="text"
              value={actTitle}
              onChange={(e) => setActTitle(e.target.value)}
              maxLength={180}
              required
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Data da Actividade
              </label>
              <input
                type="date"
                value={actDateIso}
                onChange={(e) => setActDateIso(e.target.value)}
                required
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Hora de Início
              </label>
              <input
                type="time"
                value={actStartTime}
                onChange={(e) => setActStartTime(e.target.value)}
                required
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Hora de Fim (opcional)
              </label>
              <input
                type="time"
                value={actEndTime}
                onChange={(e) => setActEndTime(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Local / Sala
              </label>
              <input
                type="text"
                value={actLocation}
                onChange={(e) => setActLocation(e.target.value)}
                maxLength={180}
                required
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Público-Alvo
              </label>
              <select
                value={actTargetDept}
                onChange={(e) => setActTargetDept(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Toda a Empresa</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Descrição / Programa da Actividade
            </label>
            <textarea
              rows={3}
              value={actDesc}
              onChange={(e) => setActDesc(e.target.value)}
              maxLength={8000}
              className="w-full p-3 text-xs border border-slate-300 rounded-lg resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={actPublished}
                onChange={(e) => setActPublished(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Publicar já na agenda dos trabalhadores</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={actRequiresRsvp}
                onChange={(e) => setActRequiresRsvp(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Solicitar confirmação de presença (RSVP)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={actMandatory}
                onChange={(e) => setActMandatory(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Presença obrigatória</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setActModalItem(null)}
              disabled={actSaving}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={actSaving}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              <CalendarCheck2 className="w-3.5 h-3.5" />
              {actSaving ? 'A agendar...' : 'Criar Actividade'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: Criar / Editar Definição de Efeméride */}
      <Modal
        open={defModalOpen}
        onClose={() => {
          if (!defSaving) setDefModalOpen(false);
        }}
        title={
          editingDefTarget
            ? `Configurar Efeméride · ${editingDefTarget.title}`
            : 'Nova Efeméride Corporativa'
        }
        subtitle="Personalize a data, o prazo de antecedência das sugestões e os textos modelo (pode usar {empresa}, {efemeride} e {data})."
        size="lg"
      >
        <form onSubmit={handleSaveDefinition} className="space-y-4">
          {defError && (
            <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {defError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome da Efeméride
              </label>
              <input
                type="text"
                value={defTitle}
                onChange={(e) => setDefTitle(e.target.value)}
                maxLength={180}
                required
                placeholder="Ex: Aniversário da Fundação da Empresa"
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Categoria
              </label>
              <select
                value={defCategory}
                onChange={(e) => setDefCategory(e.target.value as EphemerisCategory)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(EPHEMERIS_CATEGORY_LABELS) as EphemerisCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EPHEMERIS_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Descrição / Contexto
            </label>
            <input
              type="text"
              value={defDesc}
              onChange={(e) => setDefDesc(e.target.value)}
              maxLength={1200}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Dia</label>
              <input
                type="number"
                min={1}
                max={31}
                value={defDay}
                onChange={(e) => setDefDay(Number(e.target.value) || 1)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mês</label>
              <select
                value={defMonth}
                onChange={(e) => setDefMonth(Number(e.target.value))}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {MONTH_LABELS_PT.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Recorrência
              </label>
              <select
                value={defRecurrence}
                onChange={(e) => setDefRecurrence(e.target.value as 'annual' | 'one_time')}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="annual">Anual</option>
                <option value="one_time">Data Única</option>
              </select>
            </div>
            {defRecurrence === 'one_time' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ano</label>
                <input
                  type="number"
                  min={2024}
                  max={2100}
                  value={defOneTimeYear}
                  onChange={(e) => setDefOneTimeYear(Number(e.target.value) || currentYear)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            ) : (
              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defActive}
                    onChange={(e) => setDefActive(e.target.checked)}
                    className="rounded border-slate-300 text-blue-900"
                  />
                  <span>Rastreio activo</span>
                </label>
              </div>
            )}
          </div>

          {defRecurrence === 'one_time' && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={defActive}
                onChange={(e) => setDefActive(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Rastreio activo</span>
            </label>
          )}

          {/* Mural Settings */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={defSuggestMural}
                  onChange={(e) => setDefSuggestMural(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Propor Postagem no Mural</span>
              </label>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600">Antecedência (dias):</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={defMuralLeadDays}
                  onChange={(e) => setDefMuralLeadDays(Number(e.target.value) || 0)}
                  className="w-16 h-8 px-2 text-xs border border-slate-300 rounded-md font-mono bg-white"
                />
              </div>
            </div>
            {defSuggestMural && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={defMuralCategory}
                    onChange={(e) => setDefMuralCategory(e.target.value as WorkerMuralCategory)}
                    className="h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(WORKER_MURAL_CATEGORY_LABELS) as WorkerMuralCategory[]).map(
                      (c) => (
                        <option key={c} value={c}>
                          {WORKER_MURAL_CATEGORY_LABELS[c]}
                        </option>
                      )
                    )}
                  </select>
                  <input
                    type="text"
                    value={defMuralTitleTpl}
                    onChange={(e) => setDefMuralTitleTpl(e.target.value)}
                    placeholder="Modelo de título do Mural..."
                    maxLength={200}
                    className="sm:col-span-2 h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <textarea
                  rows={2}
                  value={defMuralBodyTpl}
                  onChange={(e) => setDefMuralBodyTpl(e.target.value)}
                  placeholder="Modelo de mensagem..."
                  maxLength={4000}
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          {/* Activity Settings (2 weeks default) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={defSuggestActivity}
                  onChange={(e) => setDefSuggestActivity(e.target.checked)}
                  className="rounded border-slate-300 text-blue-900"
                />
                <span>Propor Actividade Alusiva</span>
              </label>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600">Antecedência (padrão 14d):</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={defActivityLeadDays}
                  onChange={(e) =>
                    setDefActivityLeadDays(Math.max(1, Number(e.target.value) || 14))
                  }
                  className="w-16 h-8 px-2 text-xs border border-slate-300 rounded-md font-mono bg-white"
                />
              </div>
            </div>
            {defSuggestActivity && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={defActivityKind}
                    onChange={(e) => setDefActivityKind(e.target.value as WorkerActivityKind)}
                    className="h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(WORKER_ACTIVITY_KIND_LABELS) as WorkerActivityKind[]).map((k) => (
                      <option key={k} value={k}>
                        {WORKER_ACTIVITY_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={defActivityCategory}
                    onChange={(e) =>
                      setDefActivityCategory(e.target.value as WorkerActivityCategory)
                    }
                    className="h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(WORKER_ACTIVITY_CATEGORY_LABELS) as WorkerActivityCategory[]).map(
                      (c) => (
                        <option key={c} value={c}>
                          {WORKER_ACTIVITY_CATEGORY_LABELS[c]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={defActivityTitleTpl}
                    onChange={(e) => setDefActivityTitleTpl(e.target.value)}
                    placeholder="Modelo de título da actividade..."
                    maxLength={180}
                    className="sm:col-span-2 h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="time"
                    value={defActivityTime}
                    onChange={(e) => setDefActivityTime(e.target.value)}
                    className="h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <input
                  type="text"
                  value={defActivityLocation}
                  onChange={(e) => setDefActivityLocation(e.target.value)}
                  placeholder="Local habitual..."
                  maxLength={180}
                  className="w-full h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <textarea
                  rows={2}
                  value={defActivityDescTpl}
                  onChange={(e) => setDefActivityDescTpl(e.target.value)}
                  placeholder="Descrição sugerida da actividade..."
                  maxLength={3000}
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <div>
              {editingDefTarget?.customRecord && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteDefOpen(true)}
                  disabled={defSaving}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {editingDefTarget.builtinKey ? 'Repor padrão original' : 'Eliminar'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDefModalOpen(false)}
                disabled={defSaving}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={defSaving}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
              >
                <Edit3 className="w-3.5 h-3.5" />
                {defSaving ? 'A guardar...' : 'Guardar Efeméride'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmActionModal
        open={confirmDeleteDefOpen}
        onClose={() => {
          if (!defSaving) setConfirmDeleteDefOpen(false);
        }}
        title={
          editingDefTarget?.builtinKey
            ? 'Confirmar Reposição de Efeméride'
            : 'Confirmar Eliminação de Efeméride'
        }
        message={
          editingDefTarget?.builtinKey ? (
            <span>
              Tem a certeza que pretende repor os valores originais da efeméride{' '}
              <strong>{editingDefTarget?.title}</strong>?
            </span>
          ) : (
            <span>
              Tem a certeza que pretende eliminar a efeméride{' '}
              <strong>{editingDefTarget?.title}</strong>?
            </span>
          )
        }
        busy={defSaving}
        tone={editingDefTarget?.builtinKey ? 'warning' : 'danger'}
        onConfirm={handleDeleteOrResetDefinition}
      />
    </div>
  );
}
