import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import {
  CONTRACT_TYPES,
  EMPLOYEE_STATUSES,
  clampNum,
  clampStr,
  type ContractType,
  type Employee,
  type EmployeeStatus,
  type MaritalStatus,
  type WorkerPortalProfile,
} from '../types';
import { Modal } from './Modal';

type UpdatableFieldKey =
  | 'birthDate'
  | 'admissionDate'
  | 'role'
  | 'category'
  | 'department'
  | 'maritalStatus'
  | 'phone'
  | 'email'
  | 'biNumber'
  | 'nif'
  | 'inssNumber'
  | 'contractType'
  | 'workLocation'
  | 'supervisor'
  | 'isTeamManager'
  | 'baseSalary'
  | 'address'
  | 'status'
  | 'notes';

const FIELD_META: Array<{
  key: UpdatableFieldKey;
  label: string;
  maxLen: number;
  exactHeaders: string[];
  partialHeaders: string[];
  excludeHeaders?: string[];
}> = [
  {
    key: 'birthDate',
    label: 'Data de Nascimento',
    maxLen: 20,
    exactHeaders: ['data de nascimento aaaa mm dd', 'data de nascimento', 'data nascimento', 'nascimento', 'aniversario'],
    partialHeaders: ['nascim', 'aniversar'],
  },
  {
    key: 'admissionDate',
    label: 'Data de Admissão',
    maxLen: 20,
    exactHeaders: ['data de admissao aaaa mm dd', 'data de admissao', 'data admissao', 'admissao'],
    partialHeaders: ['admiss', 'entrada'],
  },
  {
    key: 'role',
    label: 'Função / Cargo',
    maxLen: 120,
    exactHeaders: ['funcao', 'cargo'],
    partialHeaders: ['funcao', 'cargo'],
  },
  {
    key: 'category',
    label: 'Categoria',
    maxLen: 100,
    exactHeaders: ['categoria'],
    partialHeaders: ['categoria'],
  },
  {
    key: 'department',
    label: 'Departamento',
    maxLen: 100,
    exactHeaders: ['departamento', 'direcao', 'area'],
    partialHeaders: ['departamento', 'direcao', 'area'],
  },
  {
    key: 'maritalStatus',
    label: 'Estado Civil',
    maxLen: 40,
    exactHeaders: ['estado civil', 'civil'],
    partialHeaders: ['estado civil', 'civil'],
  },
  {
    key: 'phone',
    label: 'Contacto / Telefone',
    maxLen: 40,
    exactHeaders: ['contacto', 'telefone', 'telemovel', 'celular'],
    partialHeaders: ['contacto', 'telefone', 'telemovel', 'celular'],
  },
  {
    key: 'email',
    label: 'E-mail',
    maxLen: 120,
    exactHeaders: ['email', 'e mail', 'correio'],
    partialHeaders: ['email', 'correio'],
  },
  {
    key: 'biNumber',
    label: 'N.º B.I.',
    maxLen: 40,
    exactHeaders: ['n bi', 'no bi', 'bi', 'bilhete de identidade', 'bilhete'],
    partialHeaders: ['bilhete', 'n bi', 'no bi', 'num bi'],
  },
  {
    key: 'nif',
    label: 'NIF',
    maxLen: 40,
    exactHeaders: ['nif', 'contribuinte'],
    partialHeaders: ['nif', 'contribuinte'],
  },
  {
    key: 'inssNumber',
    label: 'N.º INSS',
    maxLen: 40,
    exactHeaders: ['n inss', 'no inss', 'inss', 'seguranca social'],
    partialHeaders: ['inss', 'seguranca social'],
  },
  {
    key: 'contractType',
    label: 'Tipo de Contrato',
    maxLen: 40,
    exactHeaders: ['tipo de contrato', 'contrato'],
    partialHeaders: ['contrato'],
  },
  {
    key: 'workLocation',
    label: 'Local de Trabalho',
    maxLen: 140,
    exactHeaders: ['local de trabalho', 'local', 'unidade', 'filial'],
    partialHeaders: ['local', 'unidade', 'filial'],
  },
  {
    key: 'supervisor',
    label: 'Superior Hierárquico',
    maxLen: 120,
    exactHeaders: ['superior hierarquico', 'superior', 'chefia'],
    partialHeaders: ['superior', 'chefia'],
  },
  {
    key: 'isTeamManager',
    label: 'Gestor de Equipa',
    maxLen: 10,
    exactHeaders: ['gestor de equipa', 'gestor equipa'],
    partialHeaders: ['gestor de equipa'],
  },
  {
    key: 'baseSalary',
    label: 'Salário Base (Kz)',
    maxLen: 20,
    exactHeaders: ['salario base aoa', 'salario base', 'salario', 'remuneracao'],
    partialHeaders: ['salario', 'remunera', 'vencimento'],
  },
  {
    key: 'address',
    label: 'Morada',
    maxLen: 240,
    exactHeaders: ['morada', 'endereco', 'residencia'],
    partialHeaders: ['morada', 'endereco', 'residencia'],
  },
  {
    key: 'status',
    label: 'Estado',
    maxLen: 30,
    exactHeaders: ['estado', 'situacao'],
    partialHeaders: ['estado', 'situacao'],
    excludeHeaders: ['civil'],
  },
  {
    key: 'notes',
    label: 'Observações',
    maxLen: 2000,
    exactHeaders: ['observacoes', 'notas'],
    partialHeaders: ['observa', 'notas'],
  },
];

function normText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeMarital(raw: string): MaritalStatus {
  const s = raw.trim().toLowerCase();
  if (s.includes('casad')) return 'Casado(a)';
  if (s.includes('divorc')) return 'Divorciado(a)';
  if (s.includes('viuv') || s.includes('viúv')) return 'Viúvo(a)';
  if (s.includes('uni')) return 'União de Facto';
  return 'Solteiro(a)';
}

function normalizeContract(raw: string): ContractType {
  const s = raw.trim().toLowerCase();
  if (s.includes('determinad') && !s.includes('indeterminad')) return 'Tempo Determinado';
  if (s.includes('estag') || s.includes('estág')) return 'Estágio';
  if (s.includes('comiss')) return 'Comissão de Serviço';
  return 'Tempo Indeterminado';
}

function normalizeStatus(raw: string): EmployeeStatus {
  const s = raw.trim().toLowerCase();
  if (s.includes('suspens')) return 'Suspenso';
  if (s.includes('cess') || s.includes('inativ') || s.includes('deslig')) return 'Cessado';
  return 'Ativo';
}

function parseSalaryVal(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return clampNum(raw, 0, 999999999, 0);
  }
  const str = String(raw ?? '')
    .replace(/kz|aoa|\s/gi, '')
    .trim();
  if (!str) return 0;
  let normalized = str;
  if (str.includes(',') && str.includes('.')) {
    normalized = str.lastIndexOf(',') > str.lastIndexOf('.')
      ? str.replace(/\./g, '').replace(',', '.')
      : str.replace(/,/g, '');
  } else if (str.includes(',')) {
    const parts = str.split(',');
    normalized = parts[parts.length - 1].length <= 2 ? str.replace(',', '.') : str.replace(/,/g, '');
  }
  const n = Number(normalized.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? clampNum(n, 0, 999999999, 0) : 0;
}

function normalizeDateVal(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && raw > 15000 && raw < 70000) {
    const utc = new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86_400_000);
    if (!Number.isNaN(utc.getTime())) return utc.toISOString().slice(0, 10);
  }
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return clampStr(s, 20);
}

interface ParsedMergeRow {
  rowNum: number;
  mec: string;
  bi: string;
  nif: string;
  email: string;
  fullName: string;
  values: Partial<Record<UpdatableFieldKey, string | number | boolean>>;
}

interface ComputedEmployeePatch {
  employee: Employee;
  patch: Record<string, string | number | boolean>;
  changes: Array<{ field: UpdatableFieldKey; label: string; before: string; after: string }>;
}

interface EmployeeBulkMergeUpdateModalProps {
  open: boolean;
  onClose: () => void;
  employees: Employee[];
  filteredEmployees: Employee[];
  onSuccessMessage: (msg: string) => void;
}

export function EmployeeBulkMergeUpdateModal({
  open,
  onClose,
  employees,
  filteredEmployees,
  onSuccessMessage,
}: EmployeeBulkMergeUpdateModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'file' | 'field'>('file');

  // File merge state
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedMergeRow[]>([]);
  const [detectedFields, setDetectedFields] = useState<UpdatableFieldKey[]>([]);
  const [selectedFields, setSelectedFields] = useState<UpdatableFieldKey[]>([]);
  const [onlyFillEmpty, setOnlyFillEmpty] = useState(true);
  const [parseError, setParseError] = useState<string | null>(null);

  // Specific field fill state
  const [fieldScope, setFieldScope] = useState<'all' | 'filtered'>('all');
  const [targetField, setTargetField] = useState<UpdatableFieldKey>('department');
  const [targetValue, setTargetValue] = useState('');
  const [fieldOnlyEmpty, setFieldOnlyEmpty] = useState(true);

  const [committing, setCommitting] = useState(false);
  const [commitProgress, setCommitProgress] = useState('');
  const [commitError, setCommitError] = useState<string | null>(null);

  const teamManagers = useMemo(
    () =>
      employees
        .filter((e) => Boolean(e.isTeamManager) && e.status !== 'Cessado')
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt')),
    [employees]
  );

  const handleClose = () => {
    if (committing) return;
    setParseError(null);
    setCommitError(null);
    setCommitProgress('');
    onClose();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setCommitError(null);
    setFileName(file.name);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (rawRows.length === 0) {
        setParseError('O ficheiro seleccionado está vazio.');
        setParsedRows([]);
        return;
      }

      const pickVal = (
        row: Record<string, unknown>,
        exact: string[],
        partial: string[],
        exclude: string[] = []
      ): unknown => {
        const entries = Object.keys(row).map((k) => ({ key: k, norm: normText(k) }));
        for (const ex of exact) {
          const hit = entries.find((en) => en.norm === ex);
          if (hit) return row[hit.key];
        }
        for (const p of partial) {
          const hit = entries.find(
            (en) => en.norm.includes(p) && !exclude.some((x) => en.norm.includes(x))
          );
          if (hit) return row[hit.key];
        }
        return '';
      };

      const fieldFoundSet = new Set<UpdatableFieldKey>();
      const rows: ParsedMergeRow[] = [];

      rawRows.slice(0, 2000).forEach((row, idx) => {
        const mec = String(
          pickVal(row, ['n mecanografico', 'no mecanografico', 'mec', 'codigo'], ['mecanogr', 'n mec']) ??
            ''
        ).trim();
        const bi = String(
          pickVal(row, ['n bi', 'no bi', 'bi', 'bilhete de identidade'], ['bilhete', 'n bi']) ?? ''
        ).trim();
        const nif = String(pickVal(row, ['nif', 'contribuinte'], ['nif', 'contribuinte']) ?? '').trim();
        const email = String(pickVal(row, ['email', 'e mail', 'correio'], ['email', 'correio']) ?? '').trim();
        const fullName = String(
          pickVal(
            row,
            ['nome completo', 'nome', 'trabalhador', 'funcionario'],
            ['nome completo', 'nome', 'trabalhador'],
            ['superior', 'chefia']
          ) ?? ''
        ).trim();

        if (!mec && !bi && !nif && !email && !fullName) return;

        const values: Partial<Record<UpdatableFieldKey, string | number | boolean>> = {};
        for (const meta of FIELD_META) {
          const raw = pickVal(row, meta.exactHeaders, meta.partialHeaders, meta.excludeHeaders || []);
          const rawStr = String(raw ?? '').trim();
          if (!rawStr) continue;

          if (meta.key === 'baseSalary') {
            const sal = parseSalaryVal(raw);
            if (sal > 0) {
              values.baseSalary = sal;
              fieldFoundSet.add('baseSalary');
            }
          } else if (meta.key === 'isTeamManager') {
            const lower = rawStr.toLowerCase();
            if (['sim', 'yes', 'true', '1', 's'].includes(lower)) {
              values.isTeamManager = true;
              fieldFoundSet.add('isTeamManager');
            } else if (['nao', 'não', 'no', 'false', '0', 'n'].includes(lower)) {
              values.isTeamManager = false;
              fieldFoundSet.add('isTeamManager');
            }
          } else if (meta.key === 'birthDate' || meta.key === 'admissionDate') {
            const dt = normalizeDateVal(raw);
            if (dt) {
              values[meta.key] = dt;
              fieldFoundSet.add(meta.key);
            }
          } else if (meta.key === 'maritalStatus') {
            values.maritalStatus = normalizeMarital(rawStr);
            fieldFoundSet.add('maritalStatus');
          } else if (meta.key === 'contractType') {
            values.contractType = normalizeContract(rawStr);
            fieldFoundSet.add('contractType');
          } else if (meta.key === 'status') {
            values.status = normalizeStatus(rawStr);
            fieldFoundSet.add('status');
          } else {
            const clean = clampStr(rawStr, meta.maxLen);
            if (clean) {
              values[meta.key] = clean;
              fieldFoundSet.add(meta.key);
            }
          }
        }

        rows.push({
          rowNum: idx + 2,
          mec,
          bi,
          nif,
          email,
          fullName,
          values,
        });
      });

      const detected = Array.from(fieldFoundSet);
      setParsedRows(rows);
      setDetectedFields(detected);
      setSelectedFields(detected);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Não foi possível ler o ficheiro: ${err.message}`
          : 'Não foi possível processar o ficheiro seleccionado.'
      );
      setParsedRows([]);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // Match uploaded rows to existing workers (non-destructive)
  const fileMergePreview = useMemo(() => {
    if (parsedRows.length === 0) {
      return { patches: [] as ComputedEmployeePatch[], unmatchedCount: 0, totalFieldAdditions: 0 };
    }

    const byMec = new Map<string, Employee>();
    const byBi = new Map<string, Employee>();
    const byNif = new Map<string, Employee>();
    const byEmail = new Map<string, Employee>();
    const byName = new Map<string, Employee>();

    for (const emp of employees) {
      if (emp.mecNumber.trim()) byMec.set(emp.mecNumber.trim().toLowerCase(), emp);
      if (emp.biNumber.trim()) byBi.set(emp.biNumber.trim().toLowerCase(), emp);
      if (emp.nif.trim()) byNif.set(emp.nif.trim().toLowerCase(), emp);
      if (emp.email.trim()) byEmail.set(emp.email.trim().toLowerCase(), emp);
      if (emp.fullName.trim()) byName.set(normText(emp.fullName), emp);
    }

    const selectedSet = new Set(selectedFields);
    const patchMap = new Map<string, ComputedEmployeePatch>();
    let unmatchedCount = 0;

    for (const row of parsedRows) {
      const emp =
        (row.mec && byMec.get(row.mec.toLowerCase())) ||
        (row.bi && byBi.get(row.bi.toLowerCase())) ||
        (row.nif && byNif.get(row.nif.toLowerCase())) ||
        (row.email && byEmail.get(row.email.toLowerCase())) ||
        (row.fullName && byName.get(normText(row.fullName))) ||
        null;

      if (!emp) {
        unmatchedCount += 1;
        continue;
      }

      const patch: Record<string, string | number | boolean> = {};
      const changes: ComputedEmployeePatch['changes'] = [];

      for (const meta of FIELD_META) {
        if (!selectedSet.has(meta.key)) continue;
        const incomingVal = row.values[meta.key];
        if (incomingVal === undefined || incomingVal === '' || incomingVal === 0) continue;

        const currentVal = emp[meta.key];
        const isCurrentlyEmpty =
          meta.key === 'baseSalary'
            ? !currentVal || Number(currentVal) === 0
            : meta.key === 'isTeamManager'
            ? currentVal === undefined
            : String(currentVal ?? '').trim() === '';

        if (onlyFillEmpty && !isCurrentlyEmpty) {
          continue;
        }
        if (String(currentVal ?? '').trim() === String(incomingVal).trim()) {
          continue;
        }

        if (meta.key === 'supervisor' && typeof incomingVal === 'string') {
          const matchedMgr = teamManagers.find(
            (m) => m.id !== emp.id && normText(m.fullName) === normText(incomingVal)
          );
          patch.supervisor = matchedMgr ? matchedMgr.fullName : incomingVal;
          if (matchedMgr) {
            patch.supervisorId = matchedMgr.id;
          }
        } else {
          patch[meta.key] = incomingVal;
        }

        changes.push({
          field: meta.key,
          label: meta.label,
          before:
            meta.key === 'isTeamManager'
              ? currentVal
                ? 'Sim'
                : 'Não'
              : isCurrentlyEmpty
              ? '(vazio)'
              : String(currentVal),
          after:
            meta.key === 'isTeamManager'
              ? incomingVal
                ? 'Sim'
                : 'Não'
              : String(incomingVal),
        });
      }

      if (changes.length > 0) {
        patchMap.set(emp.id, { employee: emp, patch, changes });
      }
    }

    const patches = Array.from(patchMap.values());
    const totalFieldAdditions = patches.reduce((acc, p) => acc + p.changes.length, 0);
    return { patches, unmatchedCount, totalFieldAdditions };
  }, [parsedRows, employees, teamManagers, selectedFields, onlyFillEmpty]);

  // Specific field preview
  const fieldBatchPreview = useMemo(() => {
    const scopeList = fieldScope === 'filtered' ? filteredEmployees : employees;
    const rawTrim = targetValue.trim();
    if (!rawTrim) return [] as ComputedEmployeePatch[];

    const meta = FIELD_META.find((m) => m.key === targetField);
    if (!meta) return [] as ComputedEmployeePatch[];

    if (targetField === 'supervisor') {
      const selectedMgr = teamManagers.find((m) => m.id === rawTrim);
      if (!selectedMgr) return [] as ComputedEmployeePatch[];
      const result: ComputedEmployeePatch[] = [];
      for (const emp of scopeList) {
        if (emp.id === selectedMgr.id) continue;
        const isCurrentlyEmpty = !emp.supervisorId && !emp.supervisor.trim();
        if (fieldOnlyEmpty && !isCurrentlyEmpty) continue;
        if (emp.supervisorId === selectedMgr.id && emp.supervisor === selectedMgr.fullName) continue;
        result.push({
          employee: emp,
          patch: { supervisorId: selectedMgr.id, supervisor: selectedMgr.fullName },
          changes: [
            {
              field: 'supervisor',
              label: meta.label,
              before: isCurrentlyEmpty ? '(vazio)' : emp.supervisor || '(vazio)',
              after: selectedMgr.fullName,
            },
          ],
        });
      }
      return result;
    }

    if (targetField === 'isTeamManager') {
      const nextBool = rawTrim === 'true';
      const result: ComputedEmployeePatch[] = [];
      for (const emp of scopeList) {
        if (emp.status === 'Cessado' && nextBool) continue;
        if (Boolean(emp.isTeamManager) === nextBool) continue;
        result.push({
          employee: emp,
          patch: { isTeamManager: nextBool },
          changes: [
            {
              field: 'isTeamManager',
              label: meta.label,
              before: emp.isTeamManager ? 'Sim' : 'Não',
              after: nextBool ? 'Sim' : 'Não',
            },
          ],
        });
      }
      return result;
    }

    let cleanVal: string | number = clampStr(rawTrim, meta.maxLen);
    if (targetField === 'baseSalary') {
      const n = parseSalaryVal(rawTrim);
      if (n <= 0) return [];
      cleanVal = n;
    } else if (targetField === 'birthDate' || targetField === 'admissionDate') {
      const dt = normalizeDateVal(rawTrim);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) return [];
      cleanVal = dt;
    } else if (targetField === 'contractType') {
      cleanVal = normalizeContract(rawTrim);
    } else if (targetField === 'status') {
      cleanVal = normalizeStatus(rawTrim);
    } else if (targetField === 'maritalStatus') {
      cleanVal = normalizeMarital(rawTrim);
    }

    const result: ComputedEmployeePatch[] = [];
    for (const emp of scopeList) {
      const currentVal = emp[targetField];
      const isCurrentlyEmpty =
        targetField === 'baseSalary'
          ? !currentVal || Number(currentVal) === 0
          : String(currentVal ?? '').trim() === '';

      if (fieldOnlyEmpty && !isCurrentlyEmpty) continue;
      if (String(currentVal ?? '').trim() === String(cleanVal).trim()) continue;

      result.push({
        employee: emp,
        patch: { [targetField]: cleanVal },
        changes: [
          {
            field: targetField,
            label: meta.label,
            before: isCurrentlyEmpty ? '(vazio)' : String(currentVal),
            after: String(cleanVal),
          },
        ],
      });
    }
    return result;
  }, [fieldScope, filteredEmployees, employees, teamManagers, targetField, targetValue, fieldOnlyEmpty]);

  const activePatches = mode === 'file' ? fileMergePreview.patches : fieldBatchPreview;

  const handleCommitUpdates = async () => {
    if (activePatches.length === 0) return;
    setCommitting(true);
    setCommitError(null);
    const CHUNK = 400;
    let updatedCount = 0;

    try {
      for (let i = 0; i < activePatches.length; i += CHUNK) {
        const slice = activePatches.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const item of slice) {
          batch.update(doc(db, 'employees', item.employee.id), {
            ...item.patch,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        updatedCount += slice.length;
        setCommitProgress(`Actualizados ${updatedCount} de ${activePatches.length} trabalhadores...`);
      }

      const totalFields = activePatches.reduce((acc, p) => acc + p.changes.length, 0);
      onSuccessMessage(
        `Actualização em massa concluída sem apagar dados existentes: ${updatedCount} trabalhador(es) enriquecido(s) com ${totalFields} campo(s) actualizado(s).`
      );
      setParsedRows([]);
      setFileName('');
      setTargetValue('');
      onClose();
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, 'employees');
      setCommitError(msg);
    } finally {
      setCommitting(false);
      setCommitProgress('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Actualizar Dados em Massa (Não Destrutivo)"
      subtitle="Adiciona ou actualiza dados específicos nos trabalhadores já existentes sem apagar nenhum registo."
      size="xl"
      footer={
        <>
          <button
            type="button"
            disabled={committing}
            onClick={handleClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={committing || activePatches.length === 0}
            onClick={handleCommitUpdates}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-45"
          >
            {committing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {committing
              ? commitProgress || 'A actualizar...'
              : `Aplicar a ${activePatches.length} trabalhador(es)`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Guarantee Banner */}
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>
            <strong>Modo Seguro (Não Destrutivo):</strong> Nenhum trabalhador é apagado e células
            vazias nunca limpam dados já guardados. Apenas são adicionados os dados seleccionados aos
            trabalhadores já existentes.
          </span>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setMode('file')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              mode === 'file'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Via Ficheiro Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => setMode('field')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              mode === 'field'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Preencher Campo Específico
          </button>
        </div>

        {commitError && (
          <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{commitError}</span>
          </div>
        )}

        {mode === 'file' ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-2">
              <Upload className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-800">
                {fileName
                  ? `Ficheiro carregado: ${fileName}`
                  : 'Carregue uma folha Excel (.xlsx, .xls) ou CSV com os novos dados a adicionar'}
              </p>
              <p className="text-[11px] text-slate-500 max-w-lg mx-auto">
                Os trabalhadores existentes são identificados automaticamente por{' '}
                <strong>N.º Mecanográfico, B.I., NIF, E-mail ou Nome Completo</strong>.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                Seleccionar Ficheiro Excel / CSV
              </button>
            </div>

            {parseError && (
              <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                {parseError}
              </div>
            )}

            {parsedRows.length > 0 && (
              <div className="space-y-4">
                {/* Protection Checkbox */}
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-white cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={onlyFillEmpty}
                    onChange={(e) => setOnlyFillEmpty(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    <strong className="text-slate-900">
                      Apenas adicionar em campos actualmente vazios (recomendado)
                    </strong>
                    <span className="block text-slate-500 mt-0.5">
                      Se desmarcar, os campos seleccionados com valor no ficheiro actualizarão
                      também valores já preenchidos (células vazias continuam ignoradas).
                    </span>
                  </span>
                </label>

                {/* Field Selection Checkboxes */}
                {detectedFields.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-800">
                      Seleccione os campos específicos a actualizar:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {detectedFields.map((fk) => {
                        const meta = FIELD_META.find((m) => m.key === fk);
                        const checked = selectedFields.includes(fk);
                        return (
                          <label
                            key={fk}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedFields((prev) =>
                                  prev.includes(fk) ? prev.filter((x) => x !== fk) : [...prev, fk]
                                )
                              }
                              className="sr-only"
                            />
                            <span>{meta?.label || fk}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Summary Stats */}
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Trabalhadores a actualizar</p>
                    <p className="font-mono font-bold text-lg text-slate-900 mt-0.5">
                      {fileMergePreview.patches.length}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Campos novos a gravar</p>
                    <p className="font-mono font-bold text-lg text-emerald-700 mt-0.5">
                      {fileMergePreview.totalFieldAdditions}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Sem correspondência (ignorados)</p>
                    <p className="font-mono font-bold text-lg text-slate-600 mt-0.5">
                      {fileMergePreview.unmatchedCount}
                    </p>
                  </div>
                </div>

                {/* Preview Table */}
                {fileMergePreview.patches.length > 0 && (
                  <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-60">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3 font-semibold">Trabalhador Existente</th>
                          <th className="py-2 px-3 font-semibold">Dados a Adicionar / Actualizar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {fileMergePreview.patches.slice(0, 25).map((item) => (
                          <tr key={item.employee.id}>
                            <td className="py-2 px-3 align-top whitespace-nowrap">
                              <p className="font-semibold text-slate-900">
                                {item.employee.fullName}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {item.employee.mecNumber}
                              </p>
                            </td>
                            <td className="py-2 px-3 space-y-1">
                              {item.changes.map((c) => (
                                <div key={c.field} className="text-[11px]">
                                  <span className="font-semibold text-slate-700">{c.label}:</span>{' '}
                                  <span className="text-slate-400">{c.before}</span>{' '}
                                  <span className="text-slate-500">→</span>{' '}
                                  <span className="font-semibold text-emerald-800">{c.after}</span>
                                </div>
                              ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Mode 2: Specific Field Batch Fill */
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Trabalhadores Abrangidos
                </label>
                <select
                  value={fieldScope}
                  onChange={(e) => setFieldScope(e.target.value as 'all' | 'filtered')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                >
                  <option value="all">Todos os trabalhadores ({employees.length})</option>
                  <option value="filtered">
                    Apenas os filtrados na lista ({filteredEmployees.length})
                  </option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Campo Específico a Preencher
                </label>
                <select
                  value={targetField}
                  onChange={(e) => {
                    setTargetField(e.target.value as UpdatableFieldKey);
                    setTargetValue('');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                >
                  <option value="department">Departamento</option>
                  <option value="workLocation">Local de Trabalho</option>
                  <option value="supervisor">Superior Hierárquico (Gestor de Equipa)</option>
                  <option value="isTeamManager">Perfil de Gestor de Equipa</option>
                  <option value="category">Categoria</option>
                  <option value="role">Função / Cargo</option>
                  <option value="contractType">Tipo de Contrato</option>
                  <option value="status">Estado</option>
                  <option value="baseSalary">Salário Base (Kz)</option>
                  <option value="notes">Observações</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Valor a Adicionar aos Trabalhadores
                </label>
                {targetField === 'supervisor' ? (
                  <select
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="">Seleccione o Gestor de Equipa...</option>
                    {teamManagers.map((mgr) => (
                      <option key={mgr.id} value={mgr.id}>
                        {mgr.fullName} ({mgr.mecNumber}){mgr.department ? ` · ${mgr.department}` : ''}
                      </option>
                    ))}
                  </select>
                ) : targetField === 'isTeamManager' ? (
                  <select
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="">Seleccione...</option>
                    <option value="true">Definir como Gestor de Equipa (Activo)</option>
                    <option value="false">Remover perfil de Gestor de Equipa</option>
                  </select>
                ) : targetField === 'contractType' ? (
                  <select
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="">Seleccione o tipo de contrato...</option>
                    {CONTRACT_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                ) : targetField === 'status' ? (
                  <select
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="">Seleccione o estado...</option>
                    {EMPLOYEE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={targetField === 'baseSalary' ? 'number' : 'text'}
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    placeholder={
                      targetField === 'baseSalary'
                        ? 'Ex.: 250000'
                        : 'Introduza o valor a atribuir...'
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                )}
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-white cursor-pointer">
              <input
                type="checkbox"
                checked={fieldOnlyEmpty}
                onChange={(e) => setFieldOnlyEmpty(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong className="text-slate-900">
                  Apenas preencher onde este campo estiver vazio (não substituir dados existentes)
                </strong>
                <span className="block text-slate-500 mt-0.5">
                  Trabalhadores que já tenham este campo preenchido permanecerão intactos.
                </span>
              </span>
            </label>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              Serão actualizados{' '}
              <strong className="font-mono text-slate-950">{fieldBatchPreview.length}</strong> de{' '}
              <strong className="font-mono text-slate-950">
                {fieldScope === 'filtered' ? filteredEmployees.length : employees.length}
              </strong>{' '}
              trabalhadores no âmbito seleccionado.
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

interface EmployeeDeleteAllModalProps {
  open: boolean;
  onClose: () => void;
  employees: Employee[];
  workerPortals?: WorkerPortalProfile[];
  currentUserName?: string;
  currentUserEmail?: string;
  onSuccessMessage: (msg: string) => void;
}

export function EmployeeDeleteAllModal({
  open,
  onClose,
  employees,
  workerPortals = [],
  currentUserName = '',
  currentUserEmail = '',
  onSuccessMessage,
}: EmployeeDeleteAllModalProps) {
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activeTargets = useMemo(
    () => employees.filter((e) => e.status !== 'Cessado'),
    [employees]
  );

  const canConfirm =
    reason.trim().length >= 5 &&
    ['CESSAR', 'APAGAR'].includes(confirmText.trim().toUpperCase()) &&
    activeTargets.length > 0;

  const handleClose = () => {
    if (deleting) return;
    setReason('');
    setConfirmText('');
    setError(null);
    setProgress('');
    onClose();
  };

  const handleDeleteAll = async () => {
    if (!canConfirm) return;
    setDeleting(true);
    setError(null);
    const CHUNK = 350;
    const total = activeTargets.length;
    let processed = 0;
    const nowIso = new Date().toISOString();
    const safeReason = clampStr(reason, 1000);
    const actorName = clampStr(currentUserName || currentUserEmail || 'Administrador RH', 120);
    const actorEmail = clampStr(currentUserEmail || '', 120);
    const portalByEmpId = new Map<string, WorkerPortalProfile>();
    for (const p of workerPortals) {
      portalByEmpId.set(p.employeeId, p);
    }

    try {
      for (let i = 0; i < total; i += CHUNK) {
        const slice = activeTargets.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const emp of slice) {
          batch.update(doc(db, 'employees', emp.id), {
            status: 'Cessado',
            cessationReason: safeReason,
            cessatedAtIso: nowIso,
            cessatedByName: actorName,
            cessatedByEmail: actorEmail,
            isTeamManager: false,
            isAdminWorker: false,
            hasSalesTarget: false,
            supervisorId: '',
            supervisor: '',
            updatedAt: serverTimestamp(),
          });
          const portal = portalByEmpId.get(emp.id);
          if (portal && portal.active) {
            batch.update(doc(db, 'workerPortals', portal.portalKey), {
              active: false,
              status: 'Cessado',
              isTeamManager: false,
              isAdminWorker: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        processed += slice.length;
        setProgress(`A transferir ${processed} de ${total} para Cessados...`);
      }
      setReason('');
      setConfirmText('');
      onSuccessMessage(
        `${processed} trabalhador(es) foram transferidos para «Cessados» com dados preservados.`
      );
      onClose();
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, 'employees');
      setError(msg);
    } finally {
      setDeleting(false);
      setProgress('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Cessar Trabalhadores Activos"
      subtitle="Os trabalhadores passam para «Cessados» com todos os dados e histórico preservados."
      size="sm"
      footer={
        <>
          <button
            type="button"
            disabled={deleting}
            onClick={handleClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canConfirm || deleting}
            onClick={handleDeleteAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-45"
          >
            {deleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            {deleting ? progress || 'A processar...' : `Confirmar Cessação (${activeTargets.length})`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Vai transferir todos os {activeTargets.length} trabalhadores activos para «Cessados»!
            </p>
            <p className="text-rose-800">
              Os registos, documentos e histórico permanecem guardados no separador «Cessados» com possibilidade de reactivação futura.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            Justificação / Motivo da Cessação *
          </label>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: Reestruturação organizacional / encerramento de unidade..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-600"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            Para confirmar, escreva <span className="font-mono text-rose-700">CESSAR</span> abaixo:
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Escreva CESSAR"
            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-rose-600"
          />
        </div>
      </div>
    </Modal>
  );
}
