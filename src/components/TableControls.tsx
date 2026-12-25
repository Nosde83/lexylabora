import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Calendar, X } from 'lucide-react';

export type SortDir = 'asc' | 'desc';

export interface SortState<K extends string = string> {
  key: K;
  dir: SortDir;
}

export function toggleSortState<K extends string>(
  prev: SortState<K>,
  key: K,
  defaultDir: SortDir = 'asc'
): SortState<K> {
  if (prev.key === key) {
    return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { key, dir: defaultDir };
}

/**
 * Extracts a normalized YYYY-MM-DD date string from ISO strings, timestamps,
 * Date objects, or Firestore Timestamp-like objects ({ seconds } / toDate()).
 */
export function extractIsoDateOnly(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '';
    // Match leading YYYY-MM-DD
    const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    // Match DD/MM/YYYY
    const pt = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (pt) return `${pt[3]}-${pt[2]}-${pt[1]}`;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return '';
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      const d = maybe.toDate();
      return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    }
    if (typeof maybe.seconds === 'number') {
      const d = new Date(maybe.seconds * 1000);
      return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    }
  }
  return '';
}

/**
 * Returns true if the given date value falls within the inclusive [dateFrom, dateTo] bounds.
 * When both dateFrom and dateTo are empty, always returns true.
 */
export function matchesDateRange(
  value: unknown,
  dateFrom: string,
  dateTo: string
): boolean {
  const from = (dateFrom || '').trim();
  const to = (dateTo || '').trim();
  if (!from && !to) return true;
  const iso = extractIsoDateOnly(value);
  if (!iso) return false;
  if (from && iso < from) return false;
  if (to && iso > to) return false;
  return true;
}

/**
 * Locale-aware, null-safe comparator supporting numbers, dates, booleans, and Portuguese text.
 * Empty/null values are always placed last regardless of direction.
 */
export function compareSortValues(
  a: unknown,
  b: unknown,
  dir: SortDir = 'asc'
): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  const mult = dir === 'asc' ? 1 : -1;

  if (typeof a === 'number' && typeof b === 'number') {
    return (a - b) * mult;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return ((a ? 1 : 0) - (b ? 1 : 0)) * mult;
  }

  const aStr = String(a).trim();
  const bStr = String(b).trim();
  return (
    aStr.localeCompare(bStr, 'pt', {
      numeric: true,
      sensitivity: 'base',
    }) * mult
  );
}

/**
 * Sorts an array without mutating it, using a key extractor function.
 */
export function sortListBy<T, K extends string>(
  items: T[],
  sort: SortState<K>,
  getValue: (item: T, key: K) => unknown
): T[] {
  if (items.length <= 1) return items;
  return [...items].sort((a, b) =>
    compareSortValues(getValue(a, sort.key), getValue(b, sort.key), sort.dir)
  );
}

interface SortableThProps<K extends string> {
  label: React.ReactNode;
  sortKey: NoInfer<K>;
  sort?: SortState<K>;
  activeKey?: K;
  direction?: SortDir;
  onSort: (key: K) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export function SortableTh<K extends string>({
  label,
  sortKey,
  sort,
  activeKey,
  direction,
  onSort,
  align = 'left',
  className = 'py-3 px-4',
}: SortableThProps<K>) {
  const currentKey = sort ? sort.key : activeKey;
  const currentDir: SortDir = sort ? sort.dir : (direction ?? 'asc');
  const active = currentKey === sortKey;
  const justify =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
        ? 'justify-center'
        : 'justify-start';
  const textAlign =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';

  return (
    <th
      aria-sort={active ? (currentDir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`${className} ${textAlign} select-none`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 font-semibold transition-colors cursor-pointer group ${justify} ${
          active ? 'text-blue-900' : 'text-slate-600 hover:text-slate-900'
        }`}
        title={
          active
            ? currentDir === 'asc'
              ? 'Ordenado A→Z / crescente (clique para inverter)'
              : 'Ordenado Z→A / decrescente (clique para inverter)'
            : 'Clique para ordenar por esta coluna'
        }
      >
        <span>{label}</span>
        {active ? (
          currentDir === 'asc' ? (
            <ArrowUp className="w-3.5 h-3.5 text-blue-900 shrink-0" />
          ) : (
            <ArrowDown className="w-3.5 h-3.5 text-blue-900 shrink-0" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-slate-400 group-hover:text-slate-600 shrink-0 opacity-75" />
        )}
      </button>
    </th>
  );
}

interface DateRangeFilterProps {
  dateFrom?: string;
  dateTo?: string;
  onChangeFrom?: (val: string) => void;
  onChangeTo?: (val: string) => void;
  from?: string;
  to?: string;
  onFromChange?: (val: string) => void;
  onToChange?: (val: string) => void;
  onClear?: () => void;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function DateRangeFilter({
  dateFrom,
  dateTo,
  onChangeFrom,
  onChangeTo,
  from,
  to,
  onFromChange,
  onToChange,
  onClear,
  label = 'Data',
  compact = false,
  className = '',
}: DateRangeFilterProps) {
  const fromVal = from ?? dateFrom ?? '';
  const toVal = to ?? dateTo ?? '';
  const handleFrom = onFromChange ?? onChangeFrom ?? (() => {});
  const handleTo = onToChange ?? onChangeTo ?? (() => {});
  const cleanLabel = label.replace(/:+\s*$/, '');
  const hasValue = Boolean(fromVal || toVal);
  const pyClass = compact ? 'py-1.5' : 'py-2';

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-0.5 text-xs ${className}`}
    >
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 whitespace-nowrap">
        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        {cleanLabel}:
      </span>
      <input
        type="date"
        value={fromVal}
        onChange={(e) => handleFrom(e.target.value)}
        aria-label={`${cleanLabel} desde`}
        title={`${cleanLabel} inicial`}
        className={`${pyClass} px-1 text-xs text-slate-700 bg-transparent focus:outline-none w-[124px]`}
      />
      <span className="text-slate-400 text-[11px]">a</span>
      <input
        type="date"
        value={toVal}
        onChange={(e) => handleTo(e.target.value)}
        aria-label={`${cleanLabel} até`}
        title={`${cleanLabel} final`}
        className={`${pyClass} px-1 text-xs text-slate-700 bg-transparent focus:outline-none w-[124px]`}
      />
      {hasValue && (
        <button
          type="button"
          onClick={() => {
            if (onClear) {
              onClear();
            } else {
              handleFrom('');
              handleTo('');
            }
          }}
          aria-label="Limpar filtro de datas"
          title="Limpar filtro de datas"
          className="p-1 text-slate-400 hover:text-rose-600 rounded"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
