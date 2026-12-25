import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  HelpCircle,
  List,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  WORKER_ACTIVITY_CATEGORY_LABELS,
  WORKER_ACTIVITY_KIND_LABELS,
  WORKER_ACTIVITY_RSVP_LABELS,
  WORKER_ACTIVITY_STATUS_LABELS,
  type WorkerActivityCategory,
  type WorkerActivityKind,
  type WorkerActivityRecord,
  type WorkerActivityRsvpRecord,
  type WorkerActivityRsvpResponse,
  type WorkerActivityStatus,
  type WorkerPortalProfile,
} from '../types';
import { formatDatePt } from '../utils/lgtData';
import { FloatingActionButton } from './FloatingActionButton';
import {
  createWorkerActivity,
  deleteWorkerActivity,
  submitWorkerActivityRsvp,
  updateWorkerActivity,
} from '../utils/workerPortalService';
import { Modal } from './Modal';
import { ConfirmActionModal } from './ConfirmActionModal';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';

export const MONTH_NAMES_PT = [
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

export const WEEKDAYS_SHORT_PT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function buildMonthGrid(year: number, monthIndex: number): Array<{ dateIso: string; day: number; inMonth: boolean }> {
  const firstDay = new Date(year, monthIndex, 1);
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();

  const cells: Array<{ dateIso: string; day: number; inMonth: boolean }> = [];

  // Leading days from previous month
  const prevYear = monthIndex === 0 ? year - 1 : year;
  const prevMonth = monthIndex === 0 ? 11 : monthIndex - 1;
  for (let i = startOffset - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    cells.push({ dateIso: toIsoDate(prevYear, prevMonth, day), day, inMonth: false });
  }

  // Current month days
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ dateIso: toIsoDate(year, monthIndex, day), day, inMonth: true });
  }

  // Trailing days from next month to fill complete weeks (35 or 42 cells)
  const nextYear = monthIndex === 11 ? year + 1 : year;
  const nextMonth = monthIndex === 11 ? 0 : monthIndex + 1;
  const targetLen = cells.length <= 35 ? 35 : 42;
  let nextDay = 1;
  while (cells.length < targetLen) {
    cells.push({ dateIso: toIsoDate(nextYear, nextMonth, nextDay), day: nextDay, inMonth: false });
    nextDay += 1;
  }

  return cells;
}

function formatDateTimeShort(iso: string): string {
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

export function activityCoversDate(act: WorkerActivityRecord, dateIso: string): boolean {
  if (!act.dateIso) return false;
  if (!act.endDateIso || act.endDateIso < act.dateIso) {
    return act.dateIso === dateIso;
  }
  return dateIso >= act.dateIso && dateIso <= act.endDateIso;
}

// ===========================================================================
// 1. HR MANAGER TAB: AGENDAR & GERIR ACTIVIDADES + PRESENÇAS
// ===========================================================================

interface WorkerActivitiesHrTabProps {
  workspaceOwnerId: string;
  vitrinaKey: string;
  ensureVitrinaKey: () => Promise<string>;
  activities: WorkerActivityRecord[];
  rsvps: WorkerActivityRsvpRecord[];
  departments: string[];
  currentUserName: string;
  currentUserEmail: string;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

export function WorkerActivitiesHrTab({
  workspaceOwnerId,
  vitrinaKey,
  ensureVitrinaKey,
  activities,
  rsvps,
  departments,
  currentUserName,
  currentUserEmail,
  onNotifyToast,
}: WorkerActivitiesHrTabProps) {
  const todayIso = getTodayIso();
  const nowDate = new Date();
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [calYear, setCalYear] = useState(nowDate.getFullYear());
  const [calMonth, setCalMonth] = useState(nowDate.getMonth());
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);

  const [kindFilter, setKindFilter] = useState<'todos' | WorkerActivityKind>('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | WorkerActivityStatus>('todos');
  const [categoryFilter, setCategoryFilter] = useState<'todos' | WorkerActivityCategory>('todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [actSort, setActSort] = useState<
    SortState<'date' | 'title' | 'location' | 'rsvp' | 'status'>
  >({ key: 'date', dir: 'asc' });
  const [rsvpSort, setRsvpSort] = useState<
    SortState<'worker' | 'dept' | 'response' | 'note' | 'date'>
  >({ key: 'date', dir: 'desc' });

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingAct, setEditingAct] = useState<WorkerActivityRecord | null>(null);
  const [fKind, setFKind] = useState<WorkerActivityKind>('laboral');
  const [fCategory, setFCategory] = useState<WorkerActivityCategory>('formacao');
  const [fTitle, setFTitle] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [fDateIso, setFDateIso] = useState(todayIso);
  const [fEndDateIso, setFEndDateIso] = useState('');
  const [fStartTime, setFStartTime] = useState('09:00');
  const [fEndTime, setFEndTime] = useState('11:00');
  const [fLocation, setFLocation] = useState('');
  const [fOrganizer, setFOrganizer] = useState(currentUserName);
  const [fTargetDept, setFTargetDept] = useState('');
  const [fMandatory, setFMandatory] = useState(false);
  const [fRequiresRsvp, setFRequiresRsvp] = useState(true);
  const [fMaxPart, setFMaxPart] = useState<string>('0');
  const [fPublished, setFPublished] = useState(true);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Detail & RSVPs Modal
  const [detailAct, setDetailAct] = useState<WorkerActivityRecord | null>(null);
  const [deleteActivityTarget, setDeleteActivityTarget] = useState<WorkerActivityRecord | null>(null);
  const [rsvpFilter, setRsvpFilter] = useState<'todos' | WorkerActivityRsvpResponse>('todos');
  const [statusBusy, setStatusBusy] = useState(false);

  const rsvpsByActivityId = useMemo(() => {
    const map = new Map<string, WorkerActivityRsvpRecord[]>();
    rsvps.forEach((r) => {
      const list = map.get(r.activityId) || [];
      list.push(r);
      map.set(r.activityId, list);
    });
    return map;
  }, [rsvps]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activities.filter((a) => {
      if (kindFilter !== 'todos' && a.kind !== kindFilter) return false;
      if (statusFilter !== 'todos' && a.status !== statusFilter) return false;
      if (categoryFilter !== 'todos' && a.category !== categoryFilter) return false;
      if (!matchesDateRange(a.dateIso, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.targetDepartment.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, actSort, (a, key) => {
      switch (key) {
        case 'date':
          return `${a.dateIso} ${a.startTime || ''}`;
        case 'title':
          return a.title;
        case 'location':
          return a.location || a.targetDepartment || '';
        case 'rsvp':
          return (rsvpsByActivityId.get(a.id) || []).filter((r) => r.response === 'confirmado').length;
        case 'status':
          return a.status;
      }
    });
  }, [activities, kindFilter, statusFilter, categoryFilter, dateFrom, dateTo, search, actSort, rsvpsByActivityId]);

  const calendarCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);

  const selectedDayActivities = useMemo(
    () => filteredActivities.filter((a) => activityCoversDate(a, selectedDayIso)),
    [filteredActivities, selectedDayIso]
  );

  const openCreateModal = (presetDateIso?: string) => {
    setEditingAct(null);
    setFKind('laboral');
    setFCategory('formacao');
    setFTitle('');
    setFDesc('');
    setFDateIso(presetDateIso || selectedDayIso || todayIso);
    setFEndDateIso('');
    setFStartTime('09:00');
    setFEndTime('11:00');
    setFLocation('');
    setFOrganizer(currentUserName);
    setFTargetDept('');
    setFMandatory(false);
    setFRequiresRsvp(true);
    setFMaxPart('0');
    setFPublished(true);
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (act: WorkerActivityRecord) => {
    setEditingAct(act);
    setFKind(act.kind);
    setFCategory(act.category);
    setFTitle(act.title);
    setFDesc(act.description);
    setFDateIso(act.dateIso);
    setFEndDateIso(act.endDateIso || '');
    setFStartTime(act.startTime || '09:00');
    setFEndTime(act.endTime || '');
    setFLocation(act.location || '');
    setFOrganizer(act.organizer || currentUserName);
    setFTargetDept(act.targetDepartment || '');
    setFMandatory(act.mandatory);
    setFRequiresRsvp(act.requiresRsvp);
    setFMaxPart(String(act.maxParticipants || 0));
    setFPublished(act.published);
    setFormError('');
    setDetailAct(null);
    setFormOpen(true);
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fTitle.trim() || !fDateIso) {
      setFormError('Indique o título e a data da actividade.');
      return;
    }
    if (fEndDateIso && fEndDateIso < fDateIso) {
      setFormError('A data de fim não pode ser anterior à data de início.');
      return;
    }

    setFormSaving(true);
    setFormError('');
    try {
      const activeKey = vitrinaKey || (await ensureVitrinaKey());
      if (editingAct) {
        await updateWorkerActivity(editingAct, {
          kind: fKind,
          category: fCategory,
          title: fTitle,
          description: fDesc,
          dateIso: fDateIso,
          endDateIso: fEndDateIso,
          startTime: fStartTime,
          endTime: fEndTime,
          location: fLocation,
          organizer: fOrganizer,
          targetDepartment: fTargetDept,
          mandatory: fMandatory,
          requiresRsvp: fRequiresRsvp,
          maxParticipants: Number(fMaxPart || 0),
          published: fPublished,
        });
        onNotifyToast?.({
          title: 'Actividade actualizada',
          body: `"${fTitle.trim()}" foi actualizada na agenda dos trabalhadores.`,
          tone: 'success',
        });
      } else {
        await createWorkerActivity({
          ownerId: workspaceOwnerId,
          vitrinaKey: activeKey,
          kind: fKind,
          category: fCategory,
          title: fTitle,
          description: fDesc,
          dateIso: fDateIso,
          endDateIso: fEndDateIso,
          startTime: fStartTime,
          endTime: fEndTime,
          location: fLocation,
          organizer: fOrganizer,
          targetDepartment: fTargetDept,
          mandatory: fMandatory,
          requiresRsvp: fRequiresRsvp,
          maxParticipants: Number(fMaxPart || 0),
          published: fPublished,
          createdByName: currentUserName,
          createdByEmail: currentUserEmail,
        });
        onNotifyToast?.({
          title: 'Actividade agendada',
          body: fPublished
            ? `"${fTitle.trim()}" já está visível no Portal do Trabalhador.`
            : `"${fTitle.trim()}" guardada como rascunho.`,
          tone: 'success',
        });
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao guardar actividade.');
    } finally {
      setFormSaving(false);
    }
  };

  const handleChangeStatus = async (act: WorkerActivityRecord, nextStatus: WorkerActivityStatus) => {
    setStatusBusy(true);
    try {
      await updateWorkerActivity(act, { status: nextStatus });
      setDetailAct((prev) => (prev && prev.id === act.id ? { ...prev, status: nextStatus } : prev));
      onNotifyToast?.({
        title: 'Estado actualizado',
        body: `Actividade marcada como ${WORKER_ACTIVITY_STATUS_LABELS[nextStatus]}.`,
        tone: 'success',
      });
    } catch {
      // ignore
    } finally {
      setStatusBusy(false);
    }
  };

  const handleDeleteActivity = async (act: WorkerActivityRecord) => {
    setStatusBusy(true);
    try {
      await deleteWorkerActivity(act);
      setDeleteActivityTarget(null);
      if (detailAct?.id === act.id) setDetailAct(null);
      onNotifyToast?.({
        title: 'Actividade removida',
        body: `"${act.title}" foi eliminada da agenda.`,
        tone: 'info',
      });
    } catch {
      // ignore
    } finally {
      setStatusBusy(false);
    }
  };

  const handleExportAttendanceExcel = (act: WorkerActivityRecord) => {
    const list = rsvpsByActivityId.get(act.id) || [];
    const rows = list.map((r) => ({
      'Nº MEC': r.employeeMec,
      'Nome do Trabalhador': r.employeeName,
      Departamento: r.employeeDepartment || '—',
      Resposta: WORKER_ACTIVITY_RSVP_LABELS[r.response],
      Observação: r.note || '—',
      'Respondido em': formatDateTimeShort(r.respondedAtIso),
    }));
    const ws = XLSX.utils.json_to_sheet(
      rows.length > 0
        ? rows
        : [{ 'Nº MEC': '', 'Nome do Trabalhador': 'Sem confirmações registadas', Departamento: '', Resposta: '', Observação: '', 'Respondido em': '' }]
    );
    ws['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 22 }, { wch: 22 }, { wch: 32 }, { wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Presenças');
    XLSX.writeFile(wb, `Presencas_${act.dateIso}_${act.title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 28)}.xlsx`);
  };

  const goPrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const activeDetailRsvps = detailAct ? rsvpsByActivityId.get(detailAct.id) || [] : [];
  const filteredDetailRsvps = sortListBy(
    activeDetailRsvps.filter((r) => rsvpFilter === 'todos' || r.response === rsvpFilter),
    rsvpSort,
    (r, key) => {
      switch (key) {
        case 'worker':
          return r.employeeName;
        case 'dept':
          return r.employeeDepartment || '';
        case 'response':
          return r.response;
        case 'note':
          return r.note || '';
        case 'date':
          return r.respondedAtIso || '';
      }
    }
  );

  const countRsvps = (actId: string) => {
    const list = rsvpsByActivityId.get(actId) || [];
    return {
      confirmed: list.filter((r) => r.response === 'confirmado').length,
      maybe: list.filter((r) => r.response === 'talvez').length,
      declined: list.filter((r) => r.response === 'recusado').length,
      total: list.length,
    };
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendário
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Lista
            </button>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(['todos', 'laboral', 'extra_laboral'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  kindFilter === k
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {k === 'todos' ? 'Todas' : k === 'laboral' ? 'Laborais' : 'Extra-Laborais'}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'todos' | WorkerActivityStatus)}
            className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
          >
            <option value="todos">Todos os estados</option>
            <option value="agendada">Agendadas</option>
            <option value="concluida">Concluídas</option>
            <option value="cancelada">Canceladas</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'todos' | WorkerActivityCategory)}
            className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
          >
            <option value="todos">Todas as categorias</option>
            {(Object.keys(WORKER_ACTIVITY_CATEGORY_LABELS) as WorkerActivityCategory[]).map((c) => (
              <option key={c} value={c}>
                {WORKER_ACTIVITY_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>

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
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar actividade ou local..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>
        </div>
      </div>

      <FloatingActionButton
        label="Agendar Actividade"
        shortLabel="Nova Actividade"
        onClick={() => openCreateModal()}
        environment="hr"
      />

      {/* CALENDAR VIEW */}
      {viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Month Header */}
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 min-w-[160px] text-center">
                  {MONTH_NAMES_PT[calMonth]} {calYear}
                </h2>
                <button
                  type="button"
                  onClick={goNextMonth}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-3 text-[11px]">
                <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-900 inline-block" /> Laboral
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> Extra-Laboral
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const n = new Date();
                    setCalYear(n.getFullYear());
                    setCalMonth(n.getMonth());
                    setSelectedDayIso(todayIso);
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Hoje
                </button>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
              {WEEKDAYS_SHORT_PT.map((wd) => (
                <div
                  key={wd}
                  className="py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Days Grid */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarCells.map((cell) => {
                const dayEvents = filteredActivities.filter((a) =>
                  activityCoversDate(a, cell.dateIso)
                );
                const isToday = cell.dateIso === todayIso;
                const isSelected = cell.dateIso === selectedDayIso;

                return (
                  <div
                    key={cell.dateIso}
                    onClick={() => setSelectedDayIso(cell.dateIso)}
                    className={`min-h-[86px] sm:min-h-[104px] p-1.5 cursor-pointer transition-colors ${
                      !cell.inMonth ? 'bg-slate-50/70 text-slate-400' : 'bg-white'
                    } ${isSelected ? 'ring-2 ring-inset ring-blue-900 bg-blue-50/30' : 'hover:bg-slate-50'}`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-xs font-mono tabular-nums inline-flex items-center justify-center w-6 h-6 rounded-md ${
                          isToday
                            ? 'bg-blue-900 text-white font-bold'
                            : cell.inMonth
                            ? 'text-slate-800 font-medium'
                            : 'text-slate-400'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      {dayEvents.slice(0, 2).map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRsvpFilter('todos');
                            setDetailAct(act);
                          }}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-medium truncate block ${
                            act.status === 'cancelada'
                              ? 'bg-slate-100 text-slate-400 line-through'
                              : act.kind === 'laboral'
                              ? 'bg-blue-50 text-blue-900 border-l-2 border-blue-900 hover:bg-blue-100'
                              : 'bg-emerald-50 text-emerald-900 border-l-2 border-emerald-600 hover:bg-emerald-100'
                          }`}
                          title={`${act.startTime} · ${act.title}`}
                        >
                          {act.startTime ? `${act.startTime} ` : ''}
                          {act.title}
                        </button>
                      ))}
                      {dayEvents.length > 2 && (
                        <p className="text-[10px] text-slate-500 pl-1 font-medium">
                          +{dayEvents.length - 2} mais
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Selected Day Agenda */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Agenda do Dia
                </p>
                <p className="font-display text-sm font-bold text-slate-900">
                  {formatDatePt(selectedDayIso)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal(selectedDayIso)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Agendar
              </button>
            </div>

            {selectedDayActivities.length === 0 ? (
              <div className="py-10 text-center flex-1 flex flex-col items-center justify-center">
                <CalendarIcon className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-xs font-semibold text-slate-700">
                  Sem actividades para este dia
                </p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                  Clique em <strong>Agendar</strong> acima para marcar uma formação, reunião ou
                  actividade extra-laboral nesta data.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 mt-2">
                {selectedDayActivities.map((act) => {
                  const counts = countRsvps(act.id);
                  return (
                    <div key={act.id} className="py-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className={`font-semibold ${
                                act.kind === 'laboral' ? 'text-blue-900' : 'text-emerald-700'
                              }`}
                            >
                              {act.kind === 'laboral' ? 'Laboral' : 'Extra-Laboral'}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-500">
                              {WORKER_ACTIVITY_CATEGORY_LABELS[act.category]}
                            </span>
                            {!act.published && (
                              <span className="text-amber-700 font-semibold">· Rascunho</span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                            {act.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRsvpFilter('todos');
                            setDetailAct(act);
                          }}
                          className="text-xs font-semibold text-blue-900 hover:underline shrink-0"
                        >
                          Gerir
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {act.startTime}
                          {act.endTime ? ` – ${act.endTime}` : ''}
                        </span>
                        {act.location && (
                          <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                            <MapPin className="w-3 h-3 shrink-0" />
                            {act.location}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] pt-1">
                        <span className="text-emerald-700 font-medium tabular-nums">
                          {counts.confirmed} confirmado(s)
                          {counts.maybe > 0 ? ` · ${counts.maybe} talvez` : ''}
                          {counts.declined > 0 ? ` · ${counts.declined} recusa(s)` : ''}
                        </span>
                        {act.mandatory && (
                          <span className="font-semibold text-amber-800">Obrigatória</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* LIST VIEW */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredActivities.length === 0 ? (
            <div className="py-14 px-6 text-center max-w-md mx-auto">
              <CalendarIcon className="w-9 h-9 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">
                Nenhuma actividade agendada
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Agende formações, reuniões, acções de HST, team building ou convívios para os
                trabalhadores acompanharem e confirmarem presença no portal.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <SortableTh
                      label="Data & Hora"
                      sortKey="date"
                      activeKey={actSort.key}
                      direction={actSort.dir}
                      onSort={(k) => setActSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Actividade"
                      sortKey="title"
                      activeKey={actSort.key}
                      direction={actSort.dir}
                      onSort={(k) => setActSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-4"
                    />
                    <SortableTh
                      label="Local / Público"
                      sortKey="location"
                      activeKey={actSort.key}
                      direction={actSort.dir}
                      onSort={(k) => setActSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Presenças (RSVP)"
                      sortKey="rsvp"
                      activeKey={actSort.key}
                      direction={actSort.dir}
                      onSort={(k) => setActSort((prev) => toggleSortState(prev, k, 'desc'))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Estado"
                      sortKey="status"
                      activeKey={actSort.key}
                      direction={actSort.dir}
                      onSort={(k) => setActSort((prev) => toggleSortState(prev, k))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <th className="py-3 px-4 text-right whitespace-nowrap">Acções</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredActivities.map((act) => {
                    const counts = countRsvps(act.id);
                    return (
                      <tr key={act.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {formatDatePt(act.dateIso)}
                            {act.endDateIso && act.endDateIso !== act.dateIso
                              ? ` → ${formatDatePt(act.endDateIso)}`
                              : ''}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {act.startTime}
                            {act.endTime ? ` – ${act.endTime}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className={`font-semibold ${
                                act.kind === 'laboral' ? 'text-blue-900' : 'text-emerald-700'
                              }`}
                            >
                              {act.kind === 'laboral' ? 'Laboral' : 'Extra-Laboral'}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-500">
                              {WORKER_ACTIVITY_CATEGORY_LABELS[act.category]}
                            </span>
                            {act.mandatory && (
                              <span className="text-amber-700 font-semibold">· Obrigatória</span>
                            )}
                          </div>
                          <p className="font-semibold text-slate-900 truncate">{act.title}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <p className="truncate max-w-[200px]">{act.location || '—'}</p>
                          <p className="text-[11px] text-slate-400">
                            {act.targetDepartment || 'Toda a Empresa'}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs tabular-nums">
                          <span className="font-semibold text-emerald-700">
                            {counts.confirmed} sim
                          </span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-amber-700">{counts.maybe} talvez</span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-rose-700">{counts.declined} não</span>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              act.status === 'agendada'
                                ? 'text-blue-900'
                                : act.status === 'concluida'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }
                          >
                            {WORKER_ACTIVITY_STATUS_LABELS[act.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRsvpFilter('todos');
                                setDetailAct(act);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
                            >
                              <Users className="w-3.5 h-3.5" />
                              Presenças
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(act)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                              title="Editar"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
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
      )}

      {/* MODAL: CREATE / EDIT ACTIVITY */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingAct ? 'Editar Actividade' : 'Agendar Nova Actividade'}
        subtitle="Publique actividades laborais e extra-laborais directamente no calendário do Portal do Trabalhador"
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-activity-form"
              disabled={formSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {formSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CalendarIcon className="w-3.5 h-3.5" />
              )}
              {editingAct ? 'Guardar Alterações' : 'Agendar Actividade'}
            </button>
          </div>
        }
      >
        <form id="hr-activity-form" onSubmit={handleSaveActivity} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Natureza da Actividade *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['laboral', 'extra_laboral'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setFKind(k);
                      if (k === 'extra_laboral' && ['formacao', 'reuniao', 'seguranca_hst'].includes(fCategory)) {
                        setFCategory('team_building');
                      } else if (k === 'laboral' && ['team_building', 'desporto_saude', 'convivio'].includes(fCategory)) {
                        setFCategory('formacao');
                      }
                    }}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                      fKind === k
                        ? k === 'laboral'
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {k === 'laboral' ? 'Laboral' : 'Extra-Laboral'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
              <select
                value={fCategory}
                onChange={(e) => setFCategory(e.target.value as WorkerActivityCategory)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {(Object.keys(WORKER_ACTIVITY_CATEGORY_LABELS) as WorkerActivityCategory[]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {WORKER_ACTIVITY_CATEGORY_LABELS[cat]}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Título da Actividade *
            </label>
            <input
              type="text"
              required
              maxLength={180}
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Ex.: Formação em Segurança no Trabalho / Torneio de Futsal Interdepartamental"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Data Início *</label>
              <input
                type="date"
                required
                value={fDateIso}
                onChange={(e) => setFDateIso(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data Fim (opcional)
              </label>
              <input
                type="date"
                value={fEndDateIso}
                onChange={(e) => setFEndDateIso(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hora Início</label>
              <input
                type="time"
                value={fStartTime}
                onChange={(e) => setFStartTime(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hora Fim</label>
              <input
                type="time"
                value={fEndTime}
                onChange={(e) => setFEndTime(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Local / Link da Sessão
              </label>
              <input
                type="text"
                maxLength={180}
                value={fLocation}
                onChange={(e) => setFLocation(e.target.value)}
                placeholder="Ex.: Auditório Central / Google Meet"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Departamento / Público
              </label>
              <select
                value={fTargetDept}
                onChange={(e) => setFTargetDept(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                <option value="">Toda a Empresa</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Limite de Vagas (0 = ilimitado)
              </label>
              <input
                type="number"
                min={0}
                max={100000}
                value={fMaxPart}
                onChange={(e) => setFMaxPart(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Organizador / Responsável
            </label>
            <input
              type="text"
              maxLength={120}
              value={fOrganizer}
              onChange={(e) => setFOrganizer(e.target.value)}
              placeholder="Ex.: Direcção de Recursos Humanos"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Descrição, Programa & Instruções
            </label>
            <textarea
              rows={4}
              maxLength={8000}
              value={fDesc}
              onChange={(e) => setFDesc(e.target.value)}
              placeholder="Detalhe os objectivos, agenda, vestuário recomendado ou requisitos de participação..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={fMandatory}
                onChange={(e) => setFMandatory(e.target.checked)}
                className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
              />
              Presença obrigatória
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={fRequiresRsvp}
                onChange={(e) => setFRequiresRsvp(e.target.checked)}
                className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
              />
              Permitir confirmação de presença (RSVP)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={fPublished}
                onChange={(e) => setFPublished(e.target.checked)}
                className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
              />
              Publicar imediatamente no Portal
            </label>
          </div>
        </form>
      </Modal>

      {/* MODAL: ACTIVITY DETAIL & LIVE ATTENDANCE LIST */}
      <Modal
        open={Boolean(detailAct)}
        onClose={() => setDetailAct(null)}
        title={detailAct?.title || 'Detalhes da Actividade'}
        subtitle={
          detailAct
            ? `${WORKER_ACTIVITY_KIND_LABELS[detailAct.kind]} · ${WORKER_ACTIVITY_CATEGORY_LABELS[detailAct.category]}`
            : ''
        }
        size="xl"
        footer={
          detailAct ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(detailAct)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar
                </button>
                {detailAct.status === 'agendada' && (
                  <>
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => handleChangeStatus(detailAct, 'concluida')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Marcar Concluída
                    </button>
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => handleChangeStatus(detailAct, 'cancelada')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancelar Actividade
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={statusBusy}
                  onClick={() => setDeleteActivityTarget(detailAct)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Eliminar
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportAttendanceExcel(detailAct)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Presenças (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => setDetailAct(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Fechar
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {detailAct && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Data & Horário</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {formatDatePt(detailAct.dateIso)}
                  {detailAct.startTime ? ` · ${detailAct.startTime}` : ''}
                  {detailAct.endTime ? `–${detailAct.endTime}` : ''}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Local</p>
                <p className="font-semibold text-slate-900 mt-0.5">{detailAct.location || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Público-Alvo</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {detailAct.targetDepartment || 'Toda a Empresa'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Estado / Regime</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {WORKER_ACTIVITY_STATUS_LABELS[detailAct.status]} ·{' '}
                  {detailAct.mandatory ? 'Obrigatória' : 'Facultativa'}
                </p>
              </div>
            </div>

            {detailAct.description && (
              <div className="text-xs text-slate-700 whitespace-pre-line leading-relaxed bg-white border border-slate-200 rounded-xl p-4">
                {detailAct.description}
              </div>
            )}

            {/* Attendance Summary */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Confirmações de Presença ({activeDetailRsvps.length})
                  {detailAct.maxParticipants > 0
                    ? ` · Vagas: ${
                        activeDetailRsvps.filter((r) => r.response === 'confirmado').length
                      }/${detailAct.maxParticipants}`
                    : ''}
                </h4>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['todos', 'confirmado', 'talvez', 'recusado'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRsvpFilter(st)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                        rsvpFilter === st
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st === 'todos'
                        ? `Todos (${activeDetailRsvps.length})`
                        : st === 'confirmado'
                        ? `Confirmados (${
                            activeDetailRsvps.filter((r) => r.response === 'confirmado').length
                          })`
                        : st === 'talvez'
                        ? `Talvez (${
                            activeDetailRsvps.filter((r) => r.response === 'talvez').length
                          })`
                        : `Não vão (${
                            activeDetailRsvps.filter((r) => r.response === 'recusado').length
                          })`}
                    </button>
                  ))}
                </div>
              </div>

              {filteredDetailRsvps.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl">
                  Ainda não existem respostas registadas neste filtro.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <SortableTh
                          label="Trabalhador"
                          sortKey="worker"
                          activeKey={rsvpSort.key}
                          direction={rsvpSort.dir}
                          onSort={(k) => setRsvpSort((prev) => toggleSortState(prev, k))}
                          className="py-2.5 px-3"
                        />
                        <SortableTh
                          label="Departamento"
                          sortKey="dept"
                          activeKey={rsvpSort.key}
                          direction={rsvpSort.dir}
                          onSort={(k) => setRsvpSort((prev) => toggleSortState(prev, k))}
                          className="py-2.5 px-3"
                        />
                        <SortableTh
                          label="Resposta"
                          sortKey="response"
                          activeKey={rsvpSort.key}
                          direction={rsvpSort.dir}
                          onSort={(k) => setRsvpSort((prev) => toggleSortState(prev, k))}
                          className="py-2.5 px-3"
                        />
                        <SortableTh
                          label="Nota / Justificativa"
                          sortKey="note"
                          activeKey={rsvpSort.key}
                          direction={rsvpSort.dir}
                          onSort={(k) => setRsvpSort((prev) => toggleSortState(prev, k))}
                          className="py-2.5 px-3"
                        />
                        <SortableTh
                          label="Data"
                          sortKey="date"
                          activeKey={rsvpSort.key}
                          direction={rsvpSort.dir}
                          onSort={(k) => setRsvpSort((prev) => toggleSortState(prev, k, 'desc'))}
                          className="py-2.5 px-3 whitespace-nowrap"
                        />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDetailRsvps.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-slate-900">{r.employeeName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{r.employeeMec}</p>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {r.employeeDepartment || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            <span
                              className={
                                r.response === 'confirmado'
                                  ? 'text-emerald-700'
                                  : r.response === 'talvez'
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                              }
                            >
                              {WORKER_ACTIVITY_RSVP_LABELS[r.response]}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 max-w-xs">
                            {r.note || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                            {formatDateTimeShort(r.respondedAtIso)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmActionModal
        open={Boolean(deleteActivityTarget)}
        onClose={() => {
          if (!statusBusy) setDeleteActivityTarget(null);
        }}
        title="Confirmar Eliminação de Actividade"
        message={
          <span>
            Tem a certeza que pretende eliminar a actividade{' '}
            <strong>{deleteActivityTarget?.title}</strong>?
          </span>
        }
        detail="Esta operação remove a actividade agendada da agenda corporativa e do Portal do Trabalhador."
        busy={statusBusy}
        onConfirm={() => {
          if (deleteActivityTarget) return handleDeleteActivity(deleteActivityTarget);
        }}
      />
    </div>
  );
}

// ===========================================================================
// 2. WORKER PORTAL TAB: VISUALIZAR AGENDA & CONFIRMAR PRESENÇA (RSVP)
// ===========================================================================

interface WorkerActivitiesWorkerTabProps {
  profile: WorkerPortalProfile;
  activities: WorkerActivityRecord[];
  myRsvps: WorkerActivityRsvpRecord[];
  onToast: (tone: 'success' | 'error', text: string) => void;
}

export function WorkerActivitiesWorkerTab({
  profile,
  activities,
  myRsvps,
  onToast,
}: WorkerActivitiesWorkerTabProps) {
  const todayIso = getTodayIso();
  const nowDate = new Date();
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [calYear, setCalYear] = useState(nowDate.getFullYear());
  const [calMonth, setCalMonth] = useState(nowDate.getMonth());
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [filterMode, setFilterMode] = useState<'todas' | 'laboral' | 'extra_laboral' | 'confirmadas'>('todas');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todas' | WorkerActivityCategory>('todas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'date_asc' | 'date_desc' | 'title_asc'>('date_asc');

  const [selectedAct, setSelectedAct] = useState<WorkerActivityRecord | null>(null);
  const [rsvpNote, setRsvpNote] = useState('');
  const [rsvpSavingId, setRsvpSavingId] = useState<string | null>(null);

  const myRsvpByActId = useMemo(() => {
    const map = new Map<string, WorkerActivityRsvpRecord>();
    myRsvps.forEach((r) => map.set(r.activityId, r));
    return map;
  }, [myRsvps]);

  const visibleActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    const myDept = (profile.department || '').trim().toLowerCase();
    return activities
      .filter((a) => {
        if (!a.published) return false;
        if (a.targetDepartment && myDept && a.targetDepartment.trim().toLowerCase() !== myDept) {
          return false;
        }
        if (filterMode === 'laboral' && a.kind !== 'laboral') return false;
        if (filterMode === 'extra_laboral' && a.kind !== 'extra_laboral') return false;
        if (filterMode === 'confirmadas' && myRsvpByActId.get(a.id)?.response !== 'confirmado') {
          return false;
        }
        if (categoryFilter !== 'todas' && a.category !== categoryFilter) return false;
        if (!matchesDateRange(a.dateIso, dateFrom, dateTo)) return false;
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          (a.description || '').toLowerCase().includes(q) ||
          (a.location || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'title_asc') {
          return a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
        }
        if (sortBy === 'date_desc') {
          const cmp = b.dateIso.localeCompare(a.dateIso);
          if (cmp !== 0) return cmp;
          return (b.startTime || '').localeCompare(a.startTime || '');
        }
        const cmp = a.dateIso.localeCompare(b.dateIso);
        if (cmp !== 0) return cmp;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
  }, [
    activities,
    profile.department,
    filterMode,
    search,
    categoryFilter,
    dateFrom,
    dateTo,
    sortBy,
    myRsvpByActId,
  ]);

  const calendarCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);

  const selectedDayActivities = useMemo(
    () => visibleActivities.filter((a) => activityCoversDate(a, selectedDayIso)),
    [visibleActivities, selectedDayIso]
  );

  const handleRsvp = async (
    act: WorkerActivityRecord,
    response: WorkerActivityRsvpResponse,
    noteText?: string
  ) => {
    setRsvpSavingId(act.id);
    try {
      const existing = myRsvpByActId.get(act.id);
      await submitWorkerActivityRsvp({
        profile,
        activity: act,
        response,
        note: noteText !== undefined ? noteText : existing?.note || '',
        hasExisting: Boolean(existing),
      });
      onToast(
        'success',
        response === 'confirmado'
          ? `Presença confirmada em "${act.title}".`
          : response === 'talvez'
          ? `Resposta "Talvez" registada para "${act.title}".`
          : `Informação de ausência enviada ao RH para "${act.title}".`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao registar confirmação de presença.');
    } finally {
      setRsvpSavingId(null);
    }
  };

  const openActivityDetail = (act: WorkerActivityRecord) => {
    setSelectedAct(act);
    setRsvpNote(myRsvpByActId.get(act.id)?.note || '');
  };

  const goPrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900">
            Actividades da Empresa
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Consulte formações, reuniões e actividades extra-laborais e confirme a sua presença
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendário
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Lista
            </button>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['todas', 'laboral', 'extra_laboral', 'confirmadas'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFilterMode(m)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  filterMode === m
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'todas'
                  ? 'Todas'
                  : m === 'laboral'
                  ? 'Laborais'
                  : m === 'extra_laboral'
                  ? 'Extra-Laborais'
                  : 'Confirmadas'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filter & Sort Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar actividade ou local..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'todas' | WorkerActivityCategory)
            }
            className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="todas">Todas as categorias</option>
            {(Object.keys(WORKER_ACTIVITY_CATEGORY_LABELS) as WorkerActivityCategory[]).map(
              (cat) => (
                <option key={cat} value={cat}>
                  {WORKER_ACTIVITY_CATEGORY_LABELS[cat]}
                </option>
              )
            )}
          </select>
          <DateRangeFilter
            label="Data:"
            compact
            from={dateFrom}
            to={dateTo}
            onFromChange={setDateFrom}
            onToChange={setDateTo}
            onClear={() => {
              setDateFrom('');
              setDateTo('');
            }}
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'date_asc' | 'date_desc' | 'title_asc')}
          aria-label="Ordenar actividades"
          className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="date_asc">Ordenar: Data (próximas primeiro)</option>
          <option value="date_desc">Ordenar: Data (mais recentes)</option>
          <option value="title_asc">Ordenar: Título (A→Z)</option>
        </select>
      </div>

      {/* CALENDAR VIEW */}
      {viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 min-w-[155px] text-center">
                  {MONTH_NAMES_PT[calMonth]} {calYear}
                </h2>
                <button
                  type="button"
                  onClick={goNextMonth}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const n = new Date();
                  setCalYear(n.getFullYear());
                  setCalMonth(n.getMonth());
                  setSelectedDayIso(todayIso);
                }}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Hoje
              </button>
            </div>

            <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
              {WEEKDAYS_SHORT_PT.map((wd) => (
                <div
                  key={wd}
                  className="py-2 text-center text-[11px] font-semibold uppercase text-slate-500"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarCells.map((cell) => {
                const dayEvents = visibleActivities.filter((a) =>
                  activityCoversDate(a, cell.dateIso)
                );
                const isToday = cell.dateIso === todayIso;
                const isSelected = cell.dateIso === selectedDayIso;

                return (
                  <div
                    key={cell.dateIso}
                    onClick={() => setSelectedDayIso(cell.dateIso)}
                    className={`min-h-[82px] sm:min-h-[98px] p-1.5 cursor-pointer transition-colors ${
                      !cell.inMonth ? 'bg-slate-50/70 text-slate-400' : 'bg-white'
                    } ${isSelected ? 'ring-2 ring-inset ring-blue-900 bg-blue-50/30' : 'hover:bg-slate-50'}`}
                  >
                    <span
                      className={`text-xs font-mono tabular-nums inline-flex items-center justify-center w-6 h-6 rounded-md mb-1 ${
                        isToday
                          ? 'bg-blue-900 text-white font-bold'
                          : cell.inMonth
                          ? 'text-slate-800 font-medium'
                          : 'text-slate-400'
                      }`}
                    >
                      {cell.day}
                    </span>

                    <div className="space-y-1">
                      {dayEvents.slice(0, 2).map((act) => {
                        const rsvp = myRsvpByActId.get(act.id);
                        return (
                          <button
                            key={act.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openActivityDetail(act);
                            }}
                            className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-medium truncate block ${
                              act.status === 'cancelada'
                                ? 'bg-slate-100 text-slate-400 line-through'
                                : act.kind === 'laboral'
                                ? 'bg-blue-50 text-blue-900 border-l-2 border-blue-900'
                                : 'bg-emerald-50 text-emerald-900 border-l-2 border-emerald-600'
                            }`}
                          >
                            {rsvp?.response === 'confirmado' ? '✓ ' : ''}
                            {act.title}
                          </button>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <p className="text-[10px] text-slate-500 pl-1">
                          +{dayEvents.length - 2} mais
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Selected Day Activities + Upcoming Schedule */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="pb-2.5 border-b border-slate-100">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Dia Seleccionado
              </p>
              <p className="font-display text-sm font-bold text-slate-900">
                {formatDatePt(selectedDayIso)}
              </p>
            </div>

            {selectedDayActivities.length === 0 ? (
              <div className="py-5 text-center border-b border-slate-100 pb-5">
                <CalendarIcon className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">
                  Sem actividades agendadas para este dia
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Seleccione outro dia marcado no calendário ou consulte as próximas actividades abaixo.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedDayActivities.map((act) => {
                  const rsvp = myRsvpByActId.get(act.id);
                  const busy = rsvpSavingId === act.id;
                  return (
                    <div
                      key={act.id}
                      className="p-3.5 rounded-xl border border-slate-200 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className={`text-[11px] font-semibold ${
                              act.kind === 'laboral' ? 'text-blue-900' : 'text-emerald-700'
                            }`}
                          >
                            {WORKER_ACTIVITY_KIND_LABELS[act.kind]}
                          </span>
                          <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                            {act.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => openActivityDetail(act)}
                          className="text-xs font-semibold text-blue-900 hover:underline shrink-0"
                        >
                          Detalhes
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {act.startTime}
                          {act.endTime ? `–${act.endTime}` : ''}
                        </span>
                        {act.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {act.location}
                          </span>
                        )}
                      </div>

                      {act.requiresRsvp && act.status === 'agendada' && (
                        <div className="grid grid-cols-3 gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRsvp(act, 'confirmado')}
                            className={`py-1.5 px-2 text-[11px] font-semibold rounded-lg border transition-colors ${
                              rsvp?.response === 'confirmado'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                            }`}
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRsvp(act, 'talvez')}
                            className={`py-1.5 px-2 text-[11px] font-semibold rounded-lg border transition-colors ${
                              rsvp?.response === 'talvez'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                            }`}
                          >
                            Talvez
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRsvp(act, 'recusado')}
                            className={`py-1.5 px-2 text-[11px] font-semibold rounded-lg border transition-colors ${
                              rsvp?.response === 'recusado'
                                ? 'bg-rose-700 text-white border-rose-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
                            }`}
                          >
                            Não vou
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Upcoming scheduled activities across current & upcoming months */}
            {(() => {
              const upcoming = visibleActivities
                .filter((a) => a.status === 'agendada' && (a.endDateIso || a.dateIso) >= todayIso)
                .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
                .slice(0, 5);
              if (upcoming.length === 0) return null;
              return (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Próximas Actividades ({upcoming.length})
                  </p>
                  <div className="space-y-1.5">
                    {upcoming.map((act) => {
                      const rsvp = myRsvpByActId.get(act.id);
                      return (
                        <button
                          key={`up_${act.id}`}
                          type="button"
                          onClick={() => {
                            const d = new Date(`${act.dateIso}T00:00:00`);
                            if (!Number.isNaN(d.getTime())) {
                              setCalYear(d.getFullYear());
                              setCalMonth(d.getMonth());
                            }
                            setSelectedDayIso(act.dateIso);
                            openActivityDetail(act);
                          }}
                          className="w-full text-left p-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {act.title}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              {formatDatePt(act.dateIso)} · {act.startTime}
                            </p>
                          </div>
                          {rsvp?.response === 'confirmado' && (
                            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                              ✓ Confirmado
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      ) : (
        /* LIST VIEW */
        <div className="space-y-3">
          {visibleActivities.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <CalendarIcon className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-800">
                Sem actividades disponíveis neste filtro
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Quando os Recursos Humanos agendarem formações, reuniões ou convívios, poderá
                confirmar a sua presença aqui.
              </p>
            </div>
          ) : (
            visibleActivities.map((act) => {
              const rsvp = myRsvpByActId.get(act.id);
              const busy = rsvpSavingId === act.id;
              return (
                <article
                  key={act.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`font-semibold ${
                          act.kind === 'laboral' ? 'text-blue-900' : 'text-emerald-700'
                        }`}
                      >
                        {WORKER_ACTIVITY_KIND_LABELS[act.kind]}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500">
                        {WORKER_ACTIVITY_CATEGORY_LABELS[act.category]}
                      </span>
                      {act.mandatory && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-semibold text-amber-800">Presença Obrigatória</span>
                        </>
                      )}
                      {act.status !== 'agendada' && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-semibold text-slate-500">
                            {WORKER_ACTIVITY_STATUS_LABELS[act.status]}
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="text-base font-semibold text-slate-900">{act.title}</h2>
                    {act.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {act.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
                        {formatDatePt(act.dateIso)}
                        {act.endDateIso && act.endDateIso !== act.dateIso
                          ? ` → ${formatDatePt(act.endDateIso)}`
                          : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {act.startTime}
                        {act.endTime ? ` – ${act.endTime}` : ''}
                      </span>
                      {act.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {act.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end gap-2 shrink-0">
                    {act.requiresRsvp && act.status === 'agendada' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRsvp(act, 'confirmado')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            rsvp?.response === 'confirmado'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRsvp(act, 'talvez')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            rsvp?.response === 'talvez'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                          }`}
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          Talvez
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRsvp(act, 'recusado')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            rsvp?.response === 'recusado'
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
                          }`}
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Recusar
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => openActivityDetail(act)}
                      className="text-xs font-semibold text-blue-900 hover:underline text-left md:text-right"
                    >
                      Ver detalhes & observação →
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* MODAL: WORKER ACTIVITY DETAIL & RSVP WITH NOTE */}
      <Modal
        open={Boolean(selectedAct)}
        onClose={() => setSelectedAct(null)}
        title={selectedAct?.title || 'Actividade'}
        subtitle={
          selectedAct
            ? `${WORKER_ACTIVITY_KIND_LABELS[selectedAct.kind]} · ${WORKER_ACTIVITY_CATEGORY_LABELS[selectedAct.category]}`
            : ''
        }
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSelectedAct(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Fechar
            </button>
          </div>
        }
      >
        {selectedAct && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Data & Hora</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {formatDatePt(selectedAct.dateIso)} · {selectedAct.startTime}
                  {selectedAct.endTime ? `–${selectedAct.endTime}` : ''}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Local</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedAct.location || 'A definir'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Organizador</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedAct.organizer || 'Recursos Humanos'}
                </p>
              </div>
            </div>

            {selectedAct.description && (
              <div className="p-4 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {selectedAct.description}
              </div>
            )}

            {selectedAct.requiresRsvp && selectedAct.status === 'agendada' && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    A sua Confirmação de Presença
                  </p>
                  {myRsvpByActId.get(selectedAct.id) && (
                    <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                      Estado actual:{' '}
                      {WORKER_ACTIVITY_RSVP_LABELS[myRsvpByActId.get(selectedAct.id)!.response]}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Observação ou Justificativa (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={600}
                    value={rsvpNote}
                    onChange={(e) => setRsvpNote(e.target.value)}
                    placeholder="Ex.: Confirmo presença / Necessito transporte / Estarei em serviço externo..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={rsvpSavingId === selectedAct.id}
                    onClick={() => handleRsvp(selectedAct, 'confirmado', rsvpNote)}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg border ${
                      myRsvpByActId.get(selectedAct.id)?.response === 'confirmado'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-emerald-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirmar Presença
                  </button>
                  <button
                    type="button"
                    disabled={rsvpSavingId === selectedAct.id}
                    onClick={() => handleRsvp(selectedAct, 'talvez', rsvpNote)}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg border ${
                      myRsvpByActId.get(selectedAct.id)?.response === 'talvez'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-amber-50'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    Talvez
                  </button>
                  <button
                    type="button"
                    disabled={rsvpSavingId === selectedAct.id}
                    onClick={() => handleRsvp(selectedAct, 'recusado', rsvpNote)}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg border ${
                      myRsvpByActId.get(selectedAct.id)?.response === 'recusado'
                        ? 'bg-rose-700 text-white border-rose-700'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-rose-50'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Não Poderei Ir
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
