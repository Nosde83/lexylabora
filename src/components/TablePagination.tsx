import React from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export interface TablePaginationProps {
  totalItems: number;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  canLoadMoreDb?: boolean;
  onLoadMoreDb?: () => void;
  loadMoreDbLabel?: string;
  loadedDbCount?: number;
}

export const TablePagination: React.FC<TablePaginationProps> = ({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [25, 50, 100, 200],
  itemLabel = 'registos',
  canLoadMoreDb = false,
  onLoadMoreDb,
  loadMoreDbLabel = 'Carregar mais da base de dados',
  loadedDbCount,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);

  const showPaginationBar = totalItems > 0 || canLoadMoreDb;
  if (!showPaginationBar) return null;

  return (
    <div className="no-print px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600">
        {totalItems > 0 && (
          <span className="tabular-nums">
            A mostrar <strong className="text-slate-900">{startItem}–{endItem}</strong> de{' '}
            <strong className="text-slate-900">{totalItems}</strong> {itemLabel}
            {typeof loadedDbCount === 'number' && loadedDbCount !== totalItems && (
              <span className="text-slate-400"> ({loadedDbCount} carregados)</span>
            )}
          </span>
        )}

        {onPageSizeChange && totalItems > Math.min(...pageSizeOptions) && (
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <span>Por página:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label="Registos por página"
              className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-900 tabular-nums"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canLoadMoreDb && onLoadMoreDb && (
          <button
            type="button"
            onClick={onLoadMoreDb}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            {loadMoreDbLabel}
          </button>
        )}

        {totalPages > 1 && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(1)}
              title="Primeira página"
              aria-label="Primeira página"
              className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              title="Página anterior"
              aria-label="Página anterior"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Anterior</span>
            </button>

            <span className="px-2.5 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
              {safePage} / {totalPages}
            </span>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              title="Página seguinte"
              aria-label="Página seguinte"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40 disabled:pointer-events-none"
            >
              <span className="hidden sm:inline">Seguinte</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(totalPages)}
              title="Última página"
              aria-label="Última página"
              className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
