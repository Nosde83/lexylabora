import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Search, User, X } from 'lucide-react';
import type { Employee } from '../types';
import { formatKwanza } from '../utils/finalSettlement';

interface EmployeeSearchPickerProps {
  employees: Employee[];
  value: string;
  onChange: (employeeId: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  showSalary?: boolean;
  compact?: boolean;
  includeCessated?: boolean;
  ariaLabel?: string;
  emptyLabel?: string;
}

function normalizeSearch(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const MAX_VISIBLE_RESULTS = 45;

export const EmployeeSearchPicker: React.FC<EmployeeSearchPickerProps> = ({
  employees,
  value,
  onChange,
  placeholder = 'Pesquisar trabalhador por nome, nº mec., departamento ou função...',
  disabled = false,
  required = false,
  showSalary = false,
  compact = false,
  includeCessated = false,
  ariaLabel = 'Pesquisar trabalhador',
  emptyLabel = 'Nenhum trabalhador encontrado.',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const availableEmployees = useMemo(
    () =>
      includeCessated
        ? employees
        : employees.filter((e) => e.status !== 'Cessado' || e.id === value),
    [employees, includeCessated, value]
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === value) || null,
    [employees, value]
  );

  // Close dropdown on click outside
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    if (!q) {
      return availableEmployees;
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return availableEmployees.filter((emp) => {
      const haystack = normalizeSearch(
        `${emp.fullName} ${emp.mecNumber} ${emp.department} ${emp.role} ${emp.biNumber || ''} ${emp.nif || ''} ${emp.email || ''}`
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [availableEmployees, query]);

  const visibleItems = useMemo(
    () => filtered.slice(0, MAX_VISIBLE_RESULTS),
    [filtered]
  );

  useEffect(() => {
    setHighlightIndex(0);
  }, [query, open]);

  const handleSelect = (empId: string) => {
    onChange(empId);
    setQuery('');
    setOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    onChange('');
    setQuery('');
    setOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      setHighlightIndex((prev) =>
        visibleItems.length > 0 ? Math.min(prev + 1, visibleItems.length - 1) : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && open && visibleItems.length > 0) {
      e.preventDefault();
      const target = visibleItems[highlightIndex] || visibleItems[0];
      if (target) handleSelect(target.id);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Hidden required input so native HTML form validation works seamlessly */}
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      {/* Search Box */}
      <div
        className={`relative flex items-center rounded-lg border transition-colors ${
          disabled
            ? 'bg-slate-100 border-slate-200 cursor-not-allowed'
            : open
            ? 'bg-white border-blue-800 ring-2 ring-blue-500/20'
            : 'bg-white border-slate-300 hover:border-slate-400'
        }`}
      >
        <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          aria-label={ariaLabel}
          value={open ? query : query || (selectedEmployee ? `${selectedEmployee.mecNumber} — ${selectedEmployee.fullName}` : '')}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            selectedEmployee
              ? `${selectedEmployee.mecNumber} — ${selectedEmployee.fullName} (escreva para pesquisar outro...)`
              : placeholder
          }
          className={`w-full bg-transparent px-2.5 ${
            compact ? 'py-2 text-xs' : 'py-2 text-sm'
          } text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed truncate`}
        />

        {!disabled && (value || query) && (
          <button
            type="button"
            onClick={handleClear}
            title="Limpar selecção"
            aria-label="Limpar selecção"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {!disabled && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setOpen((prev) => {
                const next = !prev;
                if (next) window.setTimeout(() => inputRef.current?.focus(), 10);
                return next;
              });
            }}
            aria-label="Abrir lista de trabalhadores"
            className="pr-2.5 pl-1 py-2 text-slate-400 hover:text-slate-700 shrink-0"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform ${open ? 'rotate-180 text-blue-800' : ''}`}
            />
          </button>
        )}
      </div>

      {/* Selected Employee Mini-Card */}
      {selectedEmployee && !open && !compact && (
        <div className="mt-1.5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/90 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-md bg-blue-900/10 text-blue-900 flex items-center justify-center shrink-0">
              <User className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">
                {selectedEmployee.fullName}
              </p>
              <p className="text-[11px] text-slate-500 truncate flex items-center gap-1.5">
                <span className="font-mono font-medium text-slate-700">
                  {selectedEmployee.mecNumber || 'S/N'}
                </span>
                <span>•</span>
                <span className="truncate">{selectedEmployee.role || 'Sem função'}</span>
                {selectedEmployee.department && (
                  <>
                    <span>•</span>
                    <span className="truncate">{selectedEmployee.department}</span>
                  </>
                )}
              </p>
            </div>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setOpen(true);
                window.setTimeout(() => inputRef.current?.focus(), 15);
              }}
              className="text-[11px] font-semibold text-blue-900 hover:text-blue-700 whitespace-nowrap shrink-0 px-2 py-1 rounded hover:bg-blue-50 transition-colors"
            >
              Alterar
            </button>
          )}
        </div>
      )}

      {/* Search Results Dropdown */}
      {open && !disabled && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
          <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {query.trim()
                ? `${filtered.length} ${filtered.length === 1 ? 'trabalhador encontrado' : 'trabalhadores encontrados'}`
                : `${availableEmployees.length} ${availableEmployees.length === 1 ? 'trabalhador activo na base' : 'trabalhadores activos na base'}`}
            </span>
            {filtered.length > MAX_VISIBLE_RESULTS && (
              <span className="text-amber-700 font-medium">
                A mostrar {MAX_VISIBLE_RESULTS} — escreva para filtrar
              </span>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                {emptyLabel}
              </div>
            ) : (
              visibleItems.map((emp, idx) => {
                const isSelected = emp.id === value;
                const isHighlighted = idx === highlightIndex;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(emp.id);
                    }}
                    className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-blue-50/90'
                        : isHighlighted
                        ? 'bg-slate-50'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                          {emp.mecNumber || '—'}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {emp.fullName}
                        </span>
                        {emp.status && emp.status !== 'Ativo' && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 shrink-0">
                            {emp.status}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500 truncate">
                        <Building2 className="w-3 h-3 shrink-0 text-slate-400" />
                        <span className="truncate">{emp.department || 'Sem departamento'}</span>
                        {emp.role && (
                          <>
                            <span>•</span>
                            <span className="truncate">{emp.role}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {showSalary && (
                        <span className="text-[11px] font-mono font-medium text-slate-600">
                          {formatKwanza(emp.baseSalary)}
                        </span>
                      )}
                      {isSelected && <Check className="w-4 h-4 text-blue-900" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
