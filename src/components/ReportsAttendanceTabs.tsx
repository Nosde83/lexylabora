import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  Clock,
  Download,
  FileText,
  Loader2,
  Palmtree,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserX,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { FloatingActionButton } from './FloatingActionButton';
import {
  clampStr,
  type AttendanceJustifiedStatus,
  type AttendanceRecord,
  type AttendanceRecordType,
  type CompanySettings,
  type DisciplinaryProcess,
  type DocumentSignatureEntry,
  type Employee,
  type HrDocumentRecord,
  type VacationPlanStatus,
  type WarningRecord,
} from '../types';
import { exportDocumentToPdf } from '../utils/documentExport';
import { formatDatePt, todayIso } from '../utils/lgtData';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { Modal } from './Modal';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';

export type AttendanceReportMode = 'atrasos' | 'faltas' | 'ferias';

interface ReportsAttendanceTabsProps {
  mode: AttendanceReportMode;
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  company: CompanySettings;
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  hrDocuments: HrDocumentRecord[];
  attendanceRecords: AttendanceRecord[];
  includeSignature?: boolean;
  includeStamp?: boolean;
  primarySigner?: DocumentSignatureEntry;
  additionalSignatories?: DocumentSignatureEntry[];
  canPermanentlyDelete?: boolean;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

const JUSTIFIED_OPTIONS: AttendanceJustifiedStatus[] = [
  'Injustificada',
  'Justificada',
  'Pendente',
];

const VACATION_STATUS_OPTIONS: VacationPlanStatus[] = [
  'Programada',
  'Aprovada',
  'Em Gozo',
  'Concluída',
  'Cancelada',
];

const PIE_COLORS: Record<string, string> = {
  Injustificada: '#B91C1C',
  Justificada: '#0F766E',
  Pendente: '#D97706',
  Programada: '#1E3A8A',
  Aprovada: '#0369A1',
  'Em Gozo': '#0F766E',
  Concluída: '#475569',
  Cancelada: '#94A3B8',
};

function modeToRecordType(mode: AttendanceReportMode): AttendanceRecordType {
  if (mode === 'atrasos') return 'atraso';
  if (mode === 'faltas') return 'falta';
  return 'ferias';
}

function generateNextAttendanceCode(
  recordType: AttendanceRecordType,
  existing: AttendanceRecord[]
): string {
  const year = new Date().getFullYear();
  const prefix =
    recordType === 'atraso'
      ? `ATR-${year}-`
      : recordType === 'falta'
      ? `FLT-${year}-`
      : `FER-${year}-`;
  let maxNum = 0;
  for (const r of existing) {
    if (r.code && r.code.startsWith(prefix)) {
      const n = parseInt(r.code.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

function computeCalendarDaysInclusive(startIso: string, endIso: string): number {
  if (!startIso) return 1;
  if (!endIso || endIso < startIso) return 1;
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.min(365, Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1));
}

function computeWorkingDaysInclusive(startIso: string, endIso: string): number {
  if (!startIso) return 1;
  if (!endIso || endIso < startIso) return 1;
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  let count = 0;
  const cur = new Date(start.getTime());
  let guard = 0;
  while (cur.getTime() <= end.getTime() && guard < 400) {
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard += 1;
  }
  return Math.max(1, Math.min(365, count));
}

function computeNextWorkingDay(endIso: string): string {
  if (!endIso) return '';
  const d = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

interface UnifiedRow {
  id: string;
  source: 'attendance' | 'hr_doc';
  code: string;
  employeeId: string;
  employeeName: string;
  employeeMec: string;
  employeeDepartment: string;
  employeeRole: string;
  date: string;
  endDate: string;
  returnDate: string;
  minutesLate: number;
  daysCount: number;
  justified: AttendanceJustifiedStatus;
  vacationStatus: VacationPlanStatus;
  reason: string;
  notes: string;
  createdByName: string;
  rawRecord?: AttendanceRecord;
}

export const ReportsAttendanceTabs: React.FC<ReportsAttendanceTabsProps> = ({
  mode,
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  company,
  employees,
  warnings,
  processes,
  hrDocuments,
  attendanceRecords,
  includeSignature = true,
  includeStamp = true,
  primarySigner,
  additionalSignatories = [],
  canPermanentlyDelete = true,
  onNotifyToast,
}) => {
  const recordType = modeToRecordType(mode);
  const today = todayIso();

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('Todos');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<
    SortState<'code' | 'worker' | 'dept' | 'date' | 'metric' | 'status'>
  >({ key: 'date', dir: 'desc' });

  // Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [formEmployeeId, setFormEmployeeId] = useState('');
  const [formDate, setFormDate] = useState(today);
  const [formEndDate, setFormEndDate] = useState(today);
  const [formReturnDate, setFormReturnDate] = useState('');
  const [formMinutesLate, setFormMinutesLate] = useState('15');
  const [formDaysCount, setFormDaysCount] = useState('1');
  const [formJustified, setFormJustified] = useState<AttendanceJustifiedStatus>('Injustificada');
  const [formVacationStatus, setFormVacationStatus] = useState<VacationPlanStatus>('Programada');
  const [formReason, setFormReason] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete Modal
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Export state
  const [exportingPdf, setExportingPdf] = useState(false);

  const modeMeta = useMemo(() => {
    if (mode === 'atrasos') {
      return {
        title: 'Relatório de Atrasos',
        subtitle:
          'Controlo de pontualidade, minutos de atraso, reincidências e enquadramento disciplinar.',
        addButton: 'Registar Atraso',
        icon: Clock,
        metricLabel: 'Atraso (min)',
        statusLabel: 'Enquadramento',
      };
    }
    if (mode === 'faltas') {
      return {
        title: 'Relatório de Faltas',
        subtitle:
          'Controlo de assiduidade, faltas justificadas e injustificadas por departamento e período.',
        addButton: 'Registar Falta',
        icon: UserX,
        metricLabel: 'Dias',
        statusLabel: 'Enquadramento',
      };
    }
    return {
      title: 'Relatório de Férias',
      subtitle:
        'Mapa de férias programadas, em gozo, concluídas e guias de férias emitidas pela organização.',
      addButton: 'Registar Férias',
      icon: Palmtree,
      metricLabel: 'Dias Úteis',
      statusLabel: 'Estado',
    };
  }, [mode]);

  // Unified rows for this mode
  const allModeRows = useMemo<UnifiedRow[]>(() => {
    const fromAttendance: UnifiedRow[] = attendanceRecords
      .filter((r) => r.recordType === recordType)
      .map((r) => ({
        id: r.id,
        source: 'attendance',
        code: r.code,
        employeeId: r.employeeId,
        employeeName: r.employeeName,
        employeeMec: r.employeeMec,
        employeeDepartment: r.employeeDepartment,
        employeeRole: r.employeeRole,
        date: r.date,
        endDate: r.endDate || '',
        returnDate: r.returnDate || '',
        minutesLate: Number(r.minutesLate) || 0,
        daysCount: Number(r.daysCount) || 0,
        justified: r.justified,
        vacationStatus: r.vacationStatus,
        reason: r.reason || '',
        notes: r.notes || '',
        createdByName: r.createdByName || '',
        rawRecord: r,
      }));

    if (mode !== 'ferias') {
      return fromAttendance;
    }

    // For Férias, also include issued Guias de Férias from hrDocuments
    const existingCodes = new Set(fromAttendance.map((r) => r.code));
    const fromGuides: UnifiedRow[] = hrDocuments
      .filter((d) => d.docType === 'guia_ferias' && !existingCodes.has(d.code))
      .map((d) => ({
        id: `hrdoc-${d.id}`,
        source: 'hr_doc',
        code: d.code,
        employeeId: d.employeeId,
        employeeName: d.employeeName,
        employeeMec: d.employeeMec,
        employeeDepartment: d.employeeDepartment || '',
        employeeRole: d.employeeRole || '',
        date: d.issueDate || today,
        endDate: '',
        returnDate: '',
        minutesLate: 0,
        daysCount: 22,
        justified: 'Justificada',
        vacationStatus: d.status === 'Emitido' || d.status === 'Assinado' ? 'Aprovada' : 'Programada',
        reason: d.title || 'Guia de Férias Emitida',
        notes: 'Importado automaticamente do módulo Emissão de Documentos (Guia de Férias).',
        createdByName: d.createdByName || '',
      }));

    return [...fromAttendance, ...fromGuides];
  }, [attendanceRecords, hrDocuments, mode, recordType, today]);

  const departments = useMemo(() => {
    const s = new Set<string>();
    employees.forEach((e) => e.department && s.add(e.department));
    allModeRows.forEach((r) => r.employeeDepartment && s.add(r.employeeDepartment));
    return Array.from(s).sort();
  }, [employees, allModeRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allModeRows.filter((r) => {
      if (deptFilter !== 'Todos' && r.employeeDepartment !== deptFilter) return false;
      if (statusFilter !== 'Todos') {
        if (mode === 'ferias') {
          if (r.vacationStatus !== statusFilter) return false;
        } else if (r.justified !== statusFilter) {
          return false;
        }
      }
      if (!matchesDateRange(r.date, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeMec.toLowerCase().includes(q) ||
        r.employeeDepartment.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });

    return sortListBy(list, sort, (r, key) => {
      switch (key) {
        case 'code':
          return r.code;
        case 'worker':
          return r.employeeName;
        case 'dept':
          return r.employeeDepartment || '';
        case 'date':
          return r.date || '';
        case 'metric':
          return mode === 'atrasos' ? r.minutesLate : r.daysCount;
        case 'status':
          return mode === 'ferias' ? r.vacationStatus : r.justified;
      }
    });
  }, [allModeRows, deptFilter, statusFilter, dateFrom, dateTo, search, sort, mode]);

  // Cross-referenced disciplinary occurrences (warnings + PDs) matching Atrasos / Faltas
  const relatedDisciplinary = useMemo(() => {
    if (mode === 'ferias') return { warningsCount: 0, processesCount: 0 };
    const keywords =
      mode === 'atrasos'
        ? ['atraso', 'pontualidade', 'horário', 'horario']
        : ['falta', 'assiduidade', 'abandono', 'ausência', 'ausencia'];

    const matchText = (txt: string) => {
      const low = (txt || '').toLowerCase();
      return keywords.some((k) => low.includes(k));
    };

    const wCount = warnings.filter((w) => {
      if (deptFilter !== 'Todos' && w.employeeDepartment !== deptFilter) return false;
      if (!matchesDateRange(w.infractionDate || w.issuedDate, dateFrom, dateTo)) return false;
      return matchText(w.templateType) || matchText(w.infractionSummary);
    }).length;

    const pCount = processes.filter((p) => {
      if (deptFilter !== 'Todos' && p.employeeDepartment !== deptFilter) return false;
      if (!matchesDateRange(p.infractionDate || p.knowledgeDate, dateFrom, dateTo)) return false;
      return matchText(p.infractionCategory) || matchText(p.factsInput);
    }).length;

    return { warningsCount: wCount, processesCount: pCount };
  }, [mode, warnings, processes, deptFilter, dateFrom, dateTo]);

  // KPIs
  const kpis = useMemo(() => {
    if (mode === 'atrasos') {
      const total = filteredRows.length;
      const totalMinutes = filteredRows.reduce((s, r) => s + r.minutesLate, 0);
      const avgMinutes = total > 0 ? Math.round(totalMinutes / total) : 0;
      const byEmp = new Map<string, number>();
      filteredRows.forEach((r) => byEmp.set(r.employeeId, (byEmp.get(r.employeeId) || 0) + 1));
      const recidivists = Array.from(byEmp.values()).filter((c) => c >= 2).length;
      const unjustified = filteredRows.filter((r) => r.justified === 'Injustificada').length;
      return { total, totalMinutes, avgMinutes, recidivists, unjustified };
    }
    if (mode === 'faltas') {
      const total = filteredRows.length;
      const totalDays = filteredRows.reduce((s, r) => s + (r.daysCount || 1), 0);
      const justifiedDays = filteredRows
        .filter((r) => r.justified === 'Justificada')
        .reduce((s, r) => s + (r.daysCount || 1), 0);
      const unjustifiedDays = filteredRows
        .filter((r) => r.justified === 'Injustificada')
        .reduce((s, r) => s + (r.daysCount || 1), 0);
      const unjustifiedCount = filteredRows.filter((r) => r.justified === 'Injustificada').length;
      return { total, totalDays, justifiedDays, unjustifiedDays, unjustifiedCount };
    }
    // Férias
    const total = filteredRows.length;
    const activeOrApproved = filteredRows.filter(
      (r) => r.vacationStatus === 'Em Gozo' || r.vacationStatus === 'Aprovada'
    ).length;
    const inProgressCount = filteredRows.filter((r) => r.vacationStatus === 'Em Gozo').length;
    const totalDays = filteredRows
      .filter((r) => r.vacationStatus !== 'Cancelada')
      .reduce((s, r) => s + (r.daysCount || 0), 0);
    const uniqueEmployees = new Set(filteredRows.map((r) => r.employeeId)).size;
    return { total, activeOrApproved, inProgressCount, totalDays, uniqueEmployees };
  }, [filteredRows, mode]);

  // Chart 1: By Department
  const byDepartment = useMemo(() => {
    const map = new Map<string, { departamento: string; registos: number; totalMetrica: number }>();
    for (const r of filteredRows) {
      const dept = r.employeeDepartment || 'Sem Dept.';
      const cur = map.get(dept) || { departamento: dept, registos: 0, totalMetrica: 0 };
      cur.registos += 1;
      cur.totalMetrica += mode === 'atrasos' ? r.minutesLate : r.daysCount || 1;
      map.set(dept, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.registos - a.registos)
      .slice(0, 10);
  }, [filteredRows, mode]);

  // Chart 2: By Status / Justification
  const byStatus = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filteredRows) {
      const key = mode === 'ferias' ? r.vacationStatus : r.justified;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredRows, mode]);

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormEmployeeId('');
    setFormDate(today);
    if (mode === 'ferias') {
      const defaultEnd = new Date(Date.now() + 29 * 86400000).toISOString().slice(0, 10);
      setFormEndDate(defaultEnd);
      setFormReturnDate(computeNextWorkingDay(defaultEnd));
      setFormDaysCount(String(computeWorkingDaysInclusive(today, defaultEnd)));
      setFormVacationStatus('Programada');
      setFormJustified('Justificada');
      setFormReason('Gozo de Férias Anuais');
    } else if (mode === 'faltas') {
      setFormEndDate(today);
      setFormReturnDate('');
      setFormDaysCount('1');
      setFormJustified('Injustificada');
      setFormVacationStatus('Programada');
      setFormReason('');
    } else {
      setFormEndDate('');
      setFormReturnDate('');
      setFormMinutesLate('15');
      setFormDaysCount('0');
      setFormJustified('Injustificada');
      setFormVacationStatus('Programada');
      setFormReason('');
    }
    setFormNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setFormEmployeeId(rec.employeeId);
    setFormDate(rec.date || today);
    setFormEndDate(rec.endDate || '');
    setFormReturnDate(rec.returnDate || '');
    setFormMinutesLate(String(rec.minutesLate || 0));
    setFormDaysCount(String(rec.daysCount || 0));
    setFormJustified(rec.justified || 'Injustificada');
    setFormVacationStatus(rec.vacationStatus || 'Programada');
    setFormReason(rec.reason || '');
    setFormNotes(rec.notes || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleStartDateChange = (nextDate: string) => {
    setFormDate(nextDate);
    if (mode === 'faltas') {
      const nextEnd = formEndDate && formEndDate >= nextDate ? formEndDate : nextDate;
      setFormEndDate(nextEnd);
      setFormDaysCount(String(computeCalendarDaysInclusive(nextDate, nextEnd)));
    } else if (mode === 'ferias') {
      const nextEnd = formEndDate && formEndDate >= nextDate ? formEndDate : nextDate;
      setFormEndDate(nextEnd);
      setFormDaysCount(String(computeWorkingDaysInclusive(nextDate, nextEnd)));
      setFormReturnDate(computeNextWorkingDay(nextEnd));
    }
  };

  const handleEndDateChange = (nextEnd: string) => {
    setFormEndDate(nextEnd);
    if (mode === 'faltas') {
      setFormDaysCount(String(computeCalendarDaysInclusive(formDate, nextEnd)));
    } else if (mode === 'ferias') {
      setFormDaysCount(String(computeWorkingDaysInclusive(formDate, nextEnd)));
      setFormReturnDate(computeNextWorkingDay(nextEnd));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === formEmployeeId);
    if (!emp) {
      setFormError('Seleccione o trabalhador.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formDate)) {
      setFormError('Indique uma data válida.');
      return;
    }

    const minutesNum =
      mode === 'atrasos' ? Math.max(1, Math.min(1440, parseInt(formMinutesLate, 10) || 0)) : 0;
    const daysNum =
      mode === 'atrasos' ? 0 : Math.max(1, Math.min(365, parseInt(formDaysCount, 10) || 1));

    if (mode === 'atrasos' && minutesNum <= 0) {
      setFormError('Indique a duração do atraso em minutos (mínimo 1 minuto).');
      return;
    }
    if ((mode === 'faltas' || mode === 'ferias') && formEndDate && formEndDate < formDate) {
      setFormError('A data de fim não pode ser anterior à data de início.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const baseFields = {
        employeeId: emp.id,
        employeeName: clampStr(emp.fullName, 140),
        employeeMec: clampStr(emp.mecNumber || '', 60),
        employeeDepartment: clampStr(emp.department || '', 100),
        employeeRole: clampStr(emp.role || '', 120),
        date: formDate,
        endDate: mode === 'atrasos' ? '' : formEndDate || formDate,
        returnDate: mode === 'ferias' ? formReturnDate || '' : '',
        minutesLate: minutesNum,
        daysCount: daysNum,
        justified: mode === 'ferias' ? ('Justificada' as AttendanceJustifiedStatus) : formJustified,
        vacationStatus: mode === 'ferias' ? formVacationStatus : ('Programada' as VacationPlanStatus),
        reason: clampStr(formReason, 240),
        notes: clampStr(formNotes, 1500),
      };

      if (editingRecord) {
        await updateDoc(doc(db, 'attendanceRecords', editingRecord.id), {
          ...baseFields,
          updatedAt: serverTimestamp(),
        });
        onNotifyToast?.({
          title: 'Registo actualizado',
          body: `${editingRecord.code} (${emp.fullName}) guardado com sucesso.`,
          tone: 'success',
        });
      } else {
        const code = generateNextAttendanceCode(recordType, attendanceRecords);
        await addDoc(collection(db, 'attendanceRecords'), {
          ownerId: workspaceOwnerId,
          code,
          recordType,
          ...baseFields,
          createdByName: clampStr(currentUserName || currentUserEmail, 120),
          createdByEmail: clampStr(currentUserEmail.toLowerCase(), 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotifyToast?.({
          title: `${modeMeta.addButton} concluído`,
          body: `Registo ${code} criado para ${emp.fullName}.`,
          tone: 'success',
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        reportFirestoreError(
          err,
          editingRecord ? OperationType.UPDATE : OperationType.CREATE,
          editingRecord ? `attendanceRecords/${editingRecord.id}` : 'attendanceRecords'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const code = deleteTarget.code;
      await deleteDoc(doc(db, 'attendanceRecords', deleteTarget.id));
      setDeleteTarget(null);
      onNotifyToast?.({
        title: 'Registo eliminado',
        body: `O registo ${code} foi removido permanentemente.`,
        tone: 'success',
      });
    } catch (err) {
      setDeleteError(
        reportFirestoreError(err, OperationType.DELETE, `attendanceRecords/${deleteTarget.id}`)
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const rows = filteredRows.map((r) => {
      if (mode === 'atrasos') {
        return {
          Código: r.code,
          'N.º MEC': r.employeeMec,
          Trabalhador: r.employeeName,
          Departamento: r.employeeDepartment || '—',
          Data: formatDatePt(r.date),
          'Atraso (min)': r.minutesLate,
          Enquadramento: r.justified,
          Motivo: r.reason || '—',
          Observações: r.notes || '—',
        };
      }
      if (mode === 'faltas') {
        return {
          Código: r.code,
          'N.º MEC': r.employeeMec,
          Trabalhador: r.employeeName,
          Departamento: r.employeeDepartment || '—',
          'Início': formatDatePt(r.date),
          'Fim': r.endDate ? formatDatePt(r.endDate) : formatDatePt(r.date),
          'Dias de Falta': r.daysCount,
          Enquadramento: r.justified,
          Motivo: r.reason || '—',
          Observações: r.notes || '—',
        };
      }
      return {
        Código: r.code,
        Origem: r.source === 'hr_doc' ? 'Guia Emitida' : 'Mapa de Férias',
        'N.º MEC': r.employeeMec,
        Trabalhador: r.employeeName,
        Departamento: r.employeeDepartment || '—',
        Início: formatDatePt(r.date),
        Fim: r.endDate ? formatDatePt(r.endDate) : '—',
        Regresso: r.returnDate ? formatDatePt(r.returnDate) : '—',
        'Dias Úteis': r.daysCount,
        Estado: r.vacationStatus,
        Notas: r.notes || r.reason || '—',
      };
    });

    const sheetName =
      mode === 'atrasos' ? 'Atrasos' : mode === 'faltas' ? 'Faltas' : 'Férias';
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheetName);
    XLSX.writeFile(wb, `Relatorio_${sheetName}_${today}.xlsx`);
    onNotifyToast?.({
      title: 'Excel exportado',
      body: `Ficheiro Relatorio_${sheetName}_${today}.xlsx transferido.`,
      tone: 'success',
    });
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const refPrefix = mode === 'atrasos' ? 'REL-ATR' : mode === 'faltas' ? 'REL-FLT' : 'REL-FER';
      const refCode = `${refPrefix}-${today.replace(/-/g, '')}`;
      const periodDesc =
        dateFrom || dateTo
          ? `${dateFrom ? formatDatePt(dateFrom) : 'Início'} a ${dateTo ? formatDatePt(dateTo) : 'Hoje'}`
          : 'Todo o histórico';

      const summaryLines: string[] = [
        `**Empresa:** ${company.companyName} (NIF: ${company.nif || '—'})`,
        `**Período analisado:** ${periodDesc}`,
        `**Departamento:** ${deptFilter}`,
        `**Data de emissão:** ${formatDatePt(today)}`,
        '',
        '### 1. Indicadores Consolidados',
      ];

      if (mode === 'atrasos') {
        const k = kpis as {
          total: number;
          totalMinutes: number;
          avgMinutes: number;
          recidivists: number;
          unjustified: number;
        };
        summaryLines.push(
          `- **Total de atrasos registados:** ${k.total}`,
          `- **Tempo acumulado de atrasos:** ${k.totalMinutes} minutos (${(k.totalMinutes / 60).toFixed(1)} horas)`,
          `- **Média por ocorrência:** ${k.avgMinutes} minutos`,
          `- **Atrasos injustificados:** ${k.unjustified}`,
          `- **Trabalhadores com reincidência (≥2 atrasos):** ${k.recidivists}`
        );
      } else if (mode === 'faltas') {
        const k = kpis as {
          total: number;
          totalDays: number;
          justifiedDays: number;
          unjustifiedDays: number;
          unjustifiedCount: number;
        };
        summaryLines.push(
          `- **Total de registos de faltas:** ${k.total}`,
          `- **Total de dias de ausência:** ${k.totalDays} dia(s)`,
          `- **Dias de faltas justificadas:** ${k.justifiedDays} dia(s)`,
          `- **Dias de faltas injustificadas:** ${k.unjustifiedDays} dia(s) (${k.unjustifiedCount} registo(s))`
        );
      } else {
        const k = kpis as {
          total: number;
          activeOrApproved: number;
          inProgressCount: number;
          totalDays: number;
          uniqueEmployees: number;
        };
        summaryLines.push(
          `- **Total de planos e guias de férias:** ${k.total}`,
          `- **Férias em gozo / aprovadas:** ${k.activeOrApproved} (${k.inProgressCount} em gozo actual)`,
          `- **Total de dias úteis programados:** ${k.totalDays} dia(s)`,
          `- **Trabalhadores abrangidos:** ${k.uniqueEmployees}`
        );
      }

      summaryLines.push('', '### 2. Listagem Detalhada de Registos');
      if (filteredRows.length === 0) {
        summaryLines.push('Não existem registos para os filtros seleccionados.');
      } else {
        for (const r of filteredRows.slice(0, 120)) {
          if (mode === 'atrasos') {
            summaryLines.push(
              `- **${r.code}** · ${formatDatePt(r.date)} · **${r.employeeName}** (${r.employeeMec || '—'}, ${r.employeeDepartment || '—'}) — **${r.minutesLate} min** (${r.justified})${r.reason ? ` · Motivo: ${r.reason}` : ''}`
            );
          } else if (mode === 'faltas') {
            summaryLines.push(
              `- **${r.code}** · ${formatDatePt(r.date)}${r.endDate && r.endDate !== r.date ? ` a ${formatDatePt(r.endDate)}` : ''} · **${r.employeeName}** (${r.employeeMec || '—'}, ${r.employeeDepartment || '—'}) — **${r.daysCount} dia(s)** (${r.justified})${r.reason ? ` · Motivo: ${r.reason}` : ''}`
            );
          } else {
            summaryLines.push(
              `- **${r.code}** · ${formatDatePt(r.date)}${r.endDate ? ` a ${formatDatePt(r.endDate)}` : ''} · **${r.employeeName}** (${r.employeeMec || '—'}, ${r.employeeDepartment || '—'}) — **${r.daysCount} dias úteis** · Estado: **${r.vacationStatus}**${r.returnDate ? ` · Regresso: ${formatDatePt(r.returnDate)}` : ''}`
            );
          }
        }
      }

      await exportDocumentToPdf({
        documentTitle: modeMeta.title,
        referenceCode: refCode,
        issuedDate: today,
        content: summaryLines.join('\n'),
        company,
        signerName: primarySigner?.name,
        signerRole: primarySigner?.role,
        signerSignatureUrl: primarySigner?.signatureDataUrl,
        includeWorkerReceipt: false,
        includeSignature,
        includeStamp,
        additionalSignatories,
        labels: {
          reference: 'Referência',
          date: 'Data',
          employerSign: 'Pela Entidade Empregadora',
          instructorSign: 'Recursos Humanos',
          workerReceipt: 'Recibo do Trabalhador',
          receivedCopyOn: 'Recebido em',
          legalFooter: 'Documento emitido em conformidade com a Legislação Laboral Vigente.',
        },
      });
      onNotifyToast?.({
        title: 'Relatório PDF exportado',
        body: `${modeMeta.title} transferido em PDF oficial com logótipo, assinatura e carimbo.`,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao exportar PDF',
        body: err instanceof Error ? err.message : 'Não foi possível gerar o PDF.',
        tone: 'critical',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const HeaderIcon = modeMeta.icon;

  return (
    <div className="space-y-6">
      {/* Section Header + Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            <HeaderIcon className="w-5 h-5 text-blue-900" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">{modeMeta.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{modeMeta.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg disabled:opacity-60 whitespace-nowrap"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            Exportar PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Exportar Excel
          </button>
        </div>
      </div>

      <FloatingActionButton
        label={modeMeta.addButton}
        shortLabel={mode === 'atrasos' ? 'Novo Atraso' : mode === 'faltas' ? 'Nova Falta' : 'Novas Férias'}
        onClick={openCreateModal}
        environment="hr"
      />

      {/* Cross-Reference Banner with Disciplinary Records (Atrasos & Faltas) */}
      {mode !== 'ferias' &&
        (relatedDisciplinary.warningsCount > 0 || relatedDisciplinary.processesCount > 0) && (
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Cruzamento Disciplinar ({mode === 'atrasos' ? 'Atrasos' : 'Faltas'}):</strong>{' '}
              Existem{' '}
              <strong className="font-mono tabular-nums">{relatedDisciplinary.warningsCount}</strong>{' '}
              advertência(s) escrita(s) e{' '}
              <strong className="font-mono tabular-nums">{relatedDisciplinary.processesCount}</strong>{' '}
              processo(s) disciplinar(es) relacionados com{' '}
              {mode === 'atrasos' ? 'pontualidade / atrasos' : 'assiduidade / faltas'} no filtro
              actual.
            </span>
          </div>
        )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {mode === 'atrasos' && (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Total de Atrasos</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {(kpis as { total: number }).total}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Minutos Acumulados</p>
              <p className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
                {(kpis as { totalMinutes: number }).totalMinutes} min
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                ≈ {(((kpis as { totalMinutes: number }).totalMinutes || 0) / 60).toFixed(1)} horas
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Média por Atraso</p>
              <p className="text-2xl font-bold font-mono text-blue-900 mt-1 tabular-nums">
                {(kpis as { avgMinutes: number }).avgMinutes} min
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Trabalhadores Reincidentes</p>
              <p className="text-2xl font-bold font-mono text-red-700 mt-1 tabular-nums">
                {(kpis as { recidivists: number }).recidivists}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Com ≥ 2 atrasos no período</p>
            </div>
          </>
        )}

        {mode === 'faltas' && (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Total de Registos</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {(kpis as { total: number }).total}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Dias de Falta (Total)</p>
              <p className="text-2xl font-bold font-mono text-blue-900 mt-1 tabular-nums">
                {(kpis as { totalDays: number }).totalDays}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Dias Justificados</p>
              <p className="text-2xl font-bold font-mono text-emerald-700 mt-1 tabular-nums">
                {(kpis as { justifiedDays: number }).justifiedDays}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Dias Injustificados</p>
              <p className="text-2xl font-bold font-mono text-red-700 mt-1 tabular-nums">
                {(kpis as { unjustifiedDays: number }).unjustifiedDays}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {(kpis as { unjustifiedCount: number }).unjustifiedCount} registo(s)
              </p>
            </div>
          </>
        )}

        {mode === 'ferias' && (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Planos & Guias de Férias</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {(kpis as { total: number }).total}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Em Gozo / Aprovadas</p>
              <p className="text-2xl font-bold font-mono text-emerald-700 mt-1 tabular-nums">
                {(kpis as { activeOrApproved: number }).activeOrApproved}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {(kpis as { inProgressCount: number }).inProgressCount} em gozo actual
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Dias Úteis Programados</p>
              <p className="text-2xl font-bold font-mono text-blue-900 mt-1 tabular-nums">
                {(kpis as { totalDays: number }).totalDays}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Trabalhadores Abrangidos</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {(kpis as { uniqueEmployees: number }).uniqueEmployees}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por trabalhador, N.º MEC, código ou motivo..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Departamento"
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">Todos os departamentos</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={modeMeta.statusLabel}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="Todos">
                {mode === 'ferias' ? 'Todos os estados' : 'Todos os enquadramentos'}
              </option>
              {(mode === 'ferias' ? VACATION_STATUS_OPTIONS : JUSTIFIED_OPTIONS).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <DateRangeFilter
            label="Período:"
            from={dateFrom}
            to={dateTo}
            onFromChange={setDateFrom}
            onToChange={setDateTo}
            onClear={() => {
              setDateFrom('');
              setDateTo('');
            }}
          />
          {(search.trim() || deptFilter !== 'Todos' || statusFilter !== 'Todos' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDeptFilter('Todos');
                setStatusFilter('Todos');
                setDateFrom('');
                setDateTo('');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-100"
            >
              <RotateCcw className="w-3 h-3" />
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Distribuição por Departamento
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Número de registos por unidade orgânica no filtro seleccionado
          </p>
          {byDepartment.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              Sem dados para apresentar no gráfico.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byDepartment} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="departamento" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar
                    dataKey="registos"
                    name="Registos"
                    fill={mode === 'atrasos' ? '#D97706' : mode === 'faltas' ? '#B91C1C' : '#0F766E'}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            {mode === 'ferias' ? 'Estado dos Planos de Férias' : 'Enquadramento das Ocorrências'}
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Proporção por {mode === 'ferias' ? 'estado' : 'justificação'}
          </p>
          {byStatus.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              Sem dados para apresentar no gráfico.
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={byStatus}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={66}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {byStatus.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={PIE_COLORS[entry.name] || '#1E3A8A'}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full space-y-1.5 mt-2">
                {byStatus.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 truncate pr-2">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-sm mr-2 align-middle"
                        style={{ backgroundColor: PIE_COLORS[item.name] || '#1E3A8A' }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="px-6 py-14 text-center max-w-md mx-auto">
            <CalendarDays className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-900">
              Sem registos em {modeMeta.title}
            </h3>
            <p className="text-sm text-slate-500 mt-1 mb-5">
              Registe novas ocorrências para consolidar os indicadores e relatórios oficiais da
              empresa.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              {modeMeta.addButton}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <SortableTh
                    label="Código"
                    sortKey="code"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Trabalhador"
                    sortKey="worker"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Departamento"
                    sortKey="dept"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label={mode === 'atrasos' ? 'Data' : 'Período'}
                    sortKey="date"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={modeMeta.metricLabel}
                    sortKey="metric"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label={modeMeta.statusLabel}
                    sortKey="status"
                    activeKey={sort.key}
                    direction={sort.dir}
                    onSort={(k) => setSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <th className="py-3 px-4">Motivo / Notas</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acções</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRows.map((row) => {
                  const statusText = mode === 'ferias' ? row.vacationStatus : row.justified;
                  const statusClass =
                    statusText === 'Injustificada' || statusText === 'Cancelada'
                      ? 'text-red-700 font-semibold'
                      : statusText === 'Justificada' ||
                        statusText === 'Em Gozo' ||
                        statusText === 'Aprovada'
                      ? 'text-emerald-700 font-semibold'
                      : statusText === 'Pendente'
                      ? 'text-amber-700 font-semibold'
                      : 'text-blue-900 font-medium';

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-900 whitespace-nowrap tabular-nums">
                        {row.code}
                        {row.source === 'hr_doc' && (
                          <span className="block text-[10px] font-sans font-medium text-emerald-700">
                            Guia Emitida
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{row.employeeName}</p>
                        <p className="text-xs text-slate-500">
                          {row.employeeMec || '—'}
                          {row.employeeRole ? ` · ${row.employeeRole}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {row.employeeDepartment || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatDatePt(row.date)}
                        {mode !== 'atrasos' && row.endDate && row.endDate !== row.date && (
                          <span className="text-slate-500"> → {formatDatePt(row.endDate)}</span>
                        )}
                        {mode === 'ferias' && row.returnDate && (
                          <span className="block text-[11px] text-slate-400">
                            Regresso: {formatDatePt(row.returnDate)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                        {mode === 'atrasos' ? `${row.minutesLate} min` : `${row.daysCount} d`}
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${statusClass}`}>
                        {statusText}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[240px]">
                        <p className="truncate font-medium text-slate-800">
                          {row.reason || '—'}
                        </p>
                        {row.notes && (
                          <p className="truncate text-[11px] text-slate-500">{row.notes}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {row.rawRecord ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(row.rawRecord!)}
                              title="Editar"
                              aria-label="Editar"
                              className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {canPermanentlyDelete && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(row.rawRecord!);
                                }}
                                title="Eliminar"
                                aria-label="Eliminar"
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Emissão RH</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          if (saving) return;
          setModalOpen(false);
        }}
        title={
          editingRecord
            ? `Editar Registo — ${editingRecord.code}`
            : modeMeta.addButton
        }
        subtitle={modeMeta.subtitle}
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="attendance-record-form"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingRecord ? 'Guardar Alterações' : 'Guardar Registo'}
            </button>
          </>
        }
      >
        <form id="attendance-record-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Trabalhador *
            </label>
            <EmployeeSearchPicker
              employees={employees}
              value={formEmployeeId}
              onChange={setFormEmployeeId}
              required
              placeholder="Pesquisar trabalhador por nome ou N.º MEC..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {mode === 'atrasos' ? 'Data do Atraso *' : 'Data de Início *'}
              </label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            {mode === 'atrasos' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Duração do Atraso (minutos) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={1440}
                  value={formMinutesLate}
                  onChange={(e) => setFormMinutesLate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Data de Fim *
                </label>
                <input
                  type="date"
                  required
                  min={formDate}
                  value={formEndDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
            )}

            {mode === 'atrasos' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Enquadramento *
                </label>
                <select
                  value={formJustified}
                  onChange={(e) =>
                    setFormJustified(e.target.value as AttendanceJustifiedStatus)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {JUSTIFIED_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {mode === 'ferias' ? 'Dias Úteis de Férias *' : 'Número de Dias *'}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={365}
                  value={formDaysCount}
                  onChange={(e) => setFormDaysCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
            )}
          </div>

          {mode === 'faltas' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Enquadramento da Falta *
              </label>
              <select
                value={formJustified}
                onChange={(e) => setFormJustified(e.target.value as AttendanceJustifiedStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {JUSTIFIED_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'ferias' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Data Prevista de Regresso
                </label>
                <input
                  type="date"
                  value={formReturnDate}
                  onChange={(e) => setFormReturnDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Estado do Plano de Férias *
                </label>
                <select
                  value={formVacationStatus}
                  onChange={(e) => setFormVacationStatus(e.target.value as VacationPlanStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
                >
                  {VACATION_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {mode === 'ferias' ? 'Referência / Período Aquisitivo' : 'Motivo / Descrição Curta'}
            </label>
            <input
              type="text"
              maxLength={240}
              value={formReason}
              onChange={(e) => setFormReason(e.target.value)}
              placeholder={
                mode === 'atrasos'
                  ? 'Ex.: Chegada após tolerância regulamentar (sem aviso prévio)'
                  : mode === 'faltas'
                  ? 'Ex.: Ausência sem justificação documental / Atestado médico'
                  : 'Ex.: Férias anuais referentes ao exercício de 2026'
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Observações Complementares
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Detalhes adicionais, comprovativos entregues ou notas de enquadramento..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (deleting) return;
          setDeleteTarget(null);
        }}
        title="Eliminar Registo"
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60"
            >
              {deleting ? 'A eliminar...' : 'Confirmar Eliminação'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {deleteError}
            </div>
          )}
          <p className="text-sm text-slate-600">
            Tem a certeza de que pretende eliminar permanentemente o registo{' '}
            <strong className="font-mono text-slate-900">{deleteTarget?.code}</strong> referente a{' '}
            <strong className="text-slate-900">{deleteTarget?.employeeName}</strong>?
          </p>
        </div>
      </Modal>
    </div>
  );
};
