import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  History,
  Info,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AdminAuditCategory, AdminAuditLog, AdminAuditSeverity } from '../types';
import {
  ADMIN_AUDIT_ACTION_LABELS,
  ADMIN_AUDIT_CATEGORY_LABELS,
  ADMIN_ROLE_META,
  exportRowsToCsv,
} from '../utils/adminBackofficeService';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import { TablePagination } from './TablePagination';

interface AdminAuditLogPanelProps {
  logs: AdminAuditLog[];
  canLoadMore?: boolean;
  onLoadMore?: () => void;
}

const SEVERITY_META: Record<
  AdminAuditSeverity,
  { label: string; badgeClass: string; icon: typeof Info }
> = {
  info: {
    label: 'Normal',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Info,
  },
  warning: {
    label: 'Atenção',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  critical: {
    label: 'Crítica',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: ShieldAlert,
  },
};

function formatDateTimePt(iso: string): string {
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

export const AdminAuditLogPanel: React.FC<AdminAuditLogPanelProps> = ({
  logs,
  canLoadMore = false,
  onLoadMore,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AdminAuditCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | AdminAuditSeverity>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<
    SortState<'date' | 'category' | 'action' | 'target' | 'actor' | 'severity'>
  >({
    key: 'date',
    dir: 'desc',
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = logs.filter((log) => {
      if (categoryFilter !== 'all' && log.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (!matchesDateRange(log.createdAtIso, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.targetLabel.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        (ADMIN_AUDIT_ACTION_LABELS[log.action] || log.action).toLowerCase().includes(q)
      );
    });
    return sortListBy(list, sort, (log, key) => {
      switch (key) {
        case 'date':
          return log.createdAtIso || '';
        case 'category':
          return ADMIN_AUDIT_CATEGORY_LABELS[log.category] || log.category;
        case 'action':
          return ADMIN_AUDIT_ACTION_LABELS[log.action] || log.action;
        case 'target':
          return log.targetLabel || '';
        case 'actor':
          return log.actorName || log.actorEmail;
        case 'severity':
          return log.severity === 'critical' ? 3 : log.severity === 'warning' ? 2 : 1;
      }
    });
  }, [logs, search, categoryFilter, severityFilter, dateFrom, dateTo, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const criticalCount = useMemo(
    () => logs.filter((l) => l.severity === 'critical').length,
    [logs]
  );
  const warningCount = useMemo(
    () => logs.filter((l) => l.severity === 'warning').length,
    [logs]
  );
  const uniqueActorsCount = useMemo(
    () => new Set(logs.map((l) => l.actorEmail.toLowerCase())).size,
    [logs]
  );

  const handleExportCsv = () => {
    exportRowsToCsv(
      `auditoria-administrativa-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Data / Hora', 'Categoria', 'Acção', 'Gravidade', 'Alvo', 'Resumo', 'Detalhes', 'Autor', 'E-mail', 'Perfil'],
      filtered.map((l) => [
        formatDateTimePt(l.createdAtIso),
        ADMIN_AUDIT_CATEGORY_LABELS[l.category] || l.category,
        ADMIN_AUDIT_ACTION_LABELS[l.action] || l.action,
        SEVERITY_META[l.severity]?.label || l.severity,
        l.targetLabel,
        l.summary,
        l.details,
        l.actorName,
        l.actorEmail,
        l.actorRole,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Registos Imutáveis</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {logs.length}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Trilha de auditoria protegida</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Acções Críticas</p>
          <p className="text-2xl font-bold text-rose-700 font-mono tabular-nums mt-1">
            {criticalCount}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Bloqueios, anulações, remoções</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Alertas de Atenção</p>
          <p className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {warningCount}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Alterações sensíveis</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Operadores Registados</p>
          <p className="text-2xl font-bold text-blue-900 font-mono tabular-nums mt-1">
            {uniqueActorsCount}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Membros com actividade</p>
        </div>
      </div>

      {/* Filters & Export */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Pesquisar por acção, cliente, factura, autor ou detalhe..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg">
                <ShieldCheck className="w-3.5 h-3.5" />
                Registo Somente-Escrita (Imutável)
              </span>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as 'all' | AdminAuditCategory);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Todas as categorias</option>
              {(Object.keys(ADMIN_AUDIT_CATEGORY_LABELS) as AdminAuditCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {ADMIN_AUDIT_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <select
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value as 'all' | AdminAuditSeverity);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Todas as gravidades</option>
              <option value="critical">Crítica</option>
              <option value="warning">Atenção</option>
              <option value="info">Normal</option>
            </select>

            <DateRangeFilter
              label="Período:"
              compact
              from={dateFrom}
              to={dateTo}
              onFromChange={(v) => {
                setDateFrom(v);
                setPage(1);
              }}
              onToChange={(v) => {
                setDateTo(v);
                setPage(1);
              }}
              onClear={() => {
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center max-w-md mx-auto">
            <History className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">
              Sem registos de auditoria para os filtros aplicados
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Todas as acções críticas executadas no Backoffice (clientes, planos, facturação,
              pagamentos, suporte e equipa) são registadas automaticamente aqui.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <SortableTh
                      label="Data / Hora"
                      sortKey="date"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k, 'desc'))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Categoria"
                      sortKey="category"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                    <SortableTh
                      label="Acção & Resumo"
                      sortKey="action"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4"
                    />
                    <SortableTh
                      label="Alvo"
                      sortKey="target"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4"
                    />
                    <SortableTh
                      label="Operador"
                      sortKey="actor"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k))}
                      className="py-3 px-4"
                    />
                    <SortableTh
                      label="Nível"
                      sortKey="severity"
                      sort={sort}
                      onSort={(k) => setSort((p) => toggleSortState(p, k, 'desc'))}
                      className="py-3 px-4 whitespace-nowrap"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {paginated.map((log) => {
                    const sev = SEVERITY_META[log.severity] || SEVERITY_META.info;
                    const SevIcon = sev.icon;
                    const roleLabel =
                      ADMIN_ROLE_META[log.actorRole as keyof typeof ADMIN_ROLE_META]?.shortLabel ||
                      log.actorRole;
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateTimePt(log.createdAtIso)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700">
                            {ADMIN_AUDIT_CATEGORY_LABELS[log.category] || log.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <p className="font-semibold text-slate-900">
                            {ADMIN_AUDIT_ACTION_LABELS[log.action] || log.action}
                          </p>
                          <p className="text-slate-700 mt-0.5">{log.summary}</p>
                          {log.details && (
                            <p className="text-[11px] text-slate-500 mt-0.5 whitespace-pre-line">
                              {log.details}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{log.targetLabel}</p>
                          {log.targetType && (
                            <p className="text-[11px] text-slate-400 font-mono">{log.targetType}</p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{log.actorName}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {log.actorEmail} · {roleLabel}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${sev.badgeClass}`}
                          >
                            <SevIcon className="w-3 h-3" />
                            {sev.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <TablePagination
                totalItems={filtered.length}
                currentPage={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  setPage(1);
                }}
              />
              {canLoadMore && onLoadMore && (
                <button
                  type="button"
                  onClick={onLoadMore}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg self-end sm:self-auto"
                >
                  Carregar mais registos antigos
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
