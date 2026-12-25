import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSignature,
  FileText,
  Gavel,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  isContenciosoDeliveryCategory,
  WORKER_DELIVERY_CATEGORY_LABELS,
  type CompanySettings,
  type WorkerDeliveryCategory,
  type WorkerDeliveryRecord,
} from '../types';
import { exportDocumentToPdf } from '../utils/documentExport';
import { I18N } from '../utils/i18n';
import { triggerDataUrlDownload } from '../utils/workerCrypto';
import { DateRangeFilter, matchesDateRange } from './TableControls';

interface WorkerContenciosoSectionProps {
  deliveries: WorkerDeliveryRecord[];
  syntheticCompany: CompanySettings | null;
  onOpenDelivery: (delivery: WorkerDeliveryRecord) => void;
}

type ContenciosoFilterKind =
  | 'todos'
  | 'advertencia'
  | 'despacho_abertura'
  | 'convocatoria'
  | 'acta_entrevista'
  | 'decisao_disciplinar'
  | 'processo_disciplinar';

const CONTENCIOSO_TABS: Array<{ id: ContenciosoFilterKind; label: string }> = [
  { id: 'todos', label: 'Todos os Actos' },
  { id: 'advertencia', label: 'Advertências' },
  { id: 'despacho_abertura', label: 'Despachos' },
  { id: 'convocatoria', label: 'Convocatórias' },
  { id: 'acta_entrevista', label: 'Actas de Entrevista' },
  { id: 'decisao_disciplinar', label: 'Comunicados de Decisão' },
  { id: 'processo_disciplinar', label: 'Outros Actos PD' },
];

const ACT_STYLE_META: Record<
  Exclude<ContenciosoFilterKind, 'todos'>,
  { bgClass: string; textClass: string; borderClass: string; legalNote: string }
> = {
  advertencia: {
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-200',
    legalNote: 'Sanção disciplinar escrita',
  },
  despacho_abertura: {
    bgClass: 'bg-indigo-50',
    textClass: 'text-indigo-800',
    borderClass: 'border-indigo-200',
    legalNote: 'Instauração de Processo Disciplinar',
  },
  convocatoria: {
    bgClass: 'bg-blue-50',
    textClass: 'text-blue-800',
    borderClass: 'border-blue-200',
    legalNote: 'Notificação para Entrevista Disciplinar',
  },
  acta_entrevista: {
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-800',
    borderClass: 'border-slate-300',
    legalNote: 'Registo formal da audiência',
  },
  decisao_disciplinar: {
    bgClass: 'bg-rose-50',
    textClass: 'text-rose-800',
    borderClass: 'border-rose-200',
    legalNote: 'Comunicação de Decisão Final',
  },
  processo_disciplinar: {
    bgClass: 'bg-purple-50',
    textClass: 'text-purple-800',
    borderClass: 'border-purple-200',
    legalNote: 'Peça de Processo Disciplinar',
  },
};

function formatDateTimeAo(iso: string): string {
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

function getActBadgeStyle(category: WorkerDeliveryCategory) {
  const key = (
    category in ACT_STYLE_META ? category : 'processo_disciplinar'
  ) as Exclude<ContenciosoFilterKind, 'todos'>;
  return ACT_STYLE_META[key];
}

export const WorkerContenciosoSection: React.FC<WorkerContenciosoSectionProps> = ({
  deliveries,
  syntheticCompany,
  onOpenDelivery,
}) => {
  const [actFilter, setActFilter] = useState<ContenciosoFilterKind>('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | WorkerDeliveryRecord['status']>('todos');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'oldest' | 'code' | 'type'>('recent');

  const contenciosoDocs = useMemo(
    () => deliveries.filter((d) => isContenciosoDeliveryCategory(d.category)),
    [deliveries]
  );

  const counts = useMemo(() => {
    let warningsCount = 0;
    let pdActsCount = 0;
    let pendingAckCount = 0;
    const byType: Record<string, number> = {};

    for (const d of contenciosoDocs) {
      byType[d.category] = (byType[d.category] || 0) + 1;
      if (d.category === 'advertencia') warningsCount++;
      else pdActsCount++;
      if (d.status === 'enviado' || (d.requiresAcknowledgement && d.status !== 'confirmado')) {
        pendingAckCount++;
      }
    }

    return {
      total: contenciosoDocs.length,
      warningsCount,
      pdActsCount,
      pendingAckCount,
      byType,
    };
  }, [contenciosoDocs]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = contenciosoDocs.filter((d) => {
      if (actFilter !== 'todos' && d.category !== actFilter) return false;
      if (statusFilter !== 'todos' && d.status !== statusFilter) return false;
      if (!matchesDateRange(d.sentAtIso, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        (d.documentCode || '').toLowerCase().includes(q) ||
        (d.summary || '').toLowerCase().includes(q) ||
        (WORKER_DELIVERY_CATEGORY_LABELS[d.category] || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return (a.sentAtIso || '').localeCompare(b.sentAtIso || '');
      }
      if (sortBy === 'code') {
        return (a.documentCode || a.title).localeCompare(b.documentCode || b.title, 'pt', {
          sensitivity: 'base',
        });
      }
      if (sortBy === 'type') {
        return (WORKER_DELIVERY_CATEGORY_LABELS[a.category] || '').localeCompare(
          WORKER_DELIVERY_CATEGORY_LABELS[b.category] || '',
          'pt',
          { sensitivity: 'base' }
        );
      }
      return (b.sentAtIso || '').localeCompare(a.sentAtIso || '');
    });
  }, [contenciosoDocs, actFilter, statusFilter, search, dateFrom, dateTo, sortBy]);

  const handleDownloadPdf = async (del: WorkerDeliveryRecord) => {
    if (!del.documentContent?.trim()) {
      if (del.attachmentDataUrl) {
        triggerDataUrlDownload(del.attachmentDataUrl, del.attachmentName || `${del.title}.pdf`);
      }
      return;
    }
    if (!syntheticCompany) return;
    await exportDocumentToPdf({
      documentTitle: del.title,
      referenceCode: del.documentCode || del.id,
      issuedDate: del.sentAtIso.slice(0, 10),
      content: del.documentContent,
      company: syntheticCompany,
      employeeName: del.employeeName,
      employeeMec: del.employeeMec,
      includeSignature: true,
      includeStamp: true,
      includeWorkerReceipt: true,
      labels: I18N['pt-ao'].document,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              Contencioso &amp; Actos Disciplinares
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed max-w-2xl">
              Caixa oficial e confidencial de notificações disciplinares enviadas pela entidade
              empregadora: advertências escritas, despachos de abertura, convocatórias, actas de
              entrevista e comunicados de decisão.
            </p>
          </div>
        </div>
        {counts.pendingAckCount > 0 ? (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {counts.pendingAckCount} acto(s) pendente(s) de leitura ou confirmação
            </span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {counts.total === 0
                ? 'Registo Disciplinar Limpo'
                : 'Todas as notificações tomadas de conhecimento'}
            </span>
          </div>
        )}
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Total de Actos Recebidos</p>
          <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {counts.total}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Notificações oficiais</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Advertências Escritas</p>
          <p className="font-mono text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {counts.warningsCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Registo de advertências</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Peças de Processos</p>
          <p className="font-mono text-2xl font-bold text-blue-900 mt-1 tabular-nums">
            {counts.pdActsCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Despachos, convocatórias, actas e decisões
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Pendentes de Confirmação</p>
          <p
            className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
              counts.pendingAckCount > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {counts.pendingAckCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Tomada de conhecimento</p>
        </div>
      </div>

      {/* Category Filter Strip + Search / Date / Sort */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="border-b border-slate-200 px-4 pt-3 overflow-x-auto">
          <div className="flex items-center gap-1 min-w-max">
            {CONTENCIOSO_TABS.map((tab) => {
              const active = actFilter === tab.id;
              const tabCount =
                tab.id === 'todos' ? counts.total : counts.byType[tab.id] || 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                    active
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tabCount > 0 && (
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 tabular-nums">
                      {tabCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-b border-slate-100 bg-slate-50/70 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="relative md:col-span-5">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar por processo, código, título ou resumo..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'todos' | WorkerDeliveryRecord['status'])
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              >
                <option value="todos">Estado: Todos</option>
                <option value="enviado">Por Ler</option>
                <option value="lido">Lido (Aguarda Confirmação)</option>
                <option value="confirmado">Recepção Confirmada</option>
              </select>
            </div>
            <div className="md:col-span-4">
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'recent' | 'oldest' | 'code' | 'type')
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              >
                <option value="recent">Ordenar: Mais recentes primeiro</option>
                <option value="oldest">Ordenar: Mais antigos primeiro</option>
                <option value="code">Ordenar: Código / Processo (A–Z)</option>
                <option value="type">Ordenar: Tipo de Acto</option>
              </select>
            </div>
          </div>

          <DateRangeFilter
            from={dateFrom}
            to={dateTo}
            onFromChange={setDateFrom}
            onToChange={setDateTo}
            onClear={() => {
              setDateFrom('');
              setDateTo('');
            }}
            label="Data de recepção:"
          />
        </div>

        {/* List of Contencioso Acts */}
        {contenciosoDocs.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              Sem actos disciplinares registados
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Não existem advertências, despachos, convocatórias, actas de entrevista ou
              comunicados de decisão enviados pela empresa. Mantenha o seu registo disciplinar
              limpo para preservar a sua classificação máxima de estrelas.
            </p>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Nenhum documento de contencioso corresponde aos filtros aplicados.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredDocs.map((del) => {
              const style = getActBadgeStyle(del.category);
              const needsAck =
                del.requiresAcknowledgement && del.status !== 'confirmado';
              const isUnread = del.status === 'enviado';

              return (
                <article
                  key={del.id}
                  className={`p-4 sm:p-5 transition-colors hover:bg-slate-50/80 ${
                    isUnread ? 'bg-blue-50/30' : ''
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-2">
                      {/* Top Meta Row */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${style.bgClass} ${style.textClass} ${style.borderClass}`}
                        >
                          <Gavel className="w-3 h-3 shrink-0" />
                          {WORKER_DELIVERY_CATEGORY_LABELS[del.category] || 'Acto Disciplinar'}
                        </span>
                        {del.documentCode && (
                          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            Ref. {del.documentCode}
                          </span>
                        )}
                        {del.status === 'confirmado' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Recepção Confirmada
                          </span>
                        ) : needsAck ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                            <FileSignature className="w-3.5 h-3.5" />
                            Requer Tomada de Conhecimento
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-800">
                            <Clock className="w-3.5 h-3.5" />
                            {del.status === 'lido' ? 'Consultado' : 'Nova Notificação'}
                          </span>
                        )}
                      </div>

                      {/* Document Title & Summary */}
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 leading-snug">
                          {del.title}
                        </h3>
                        {del.summary && (
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                            {del.summary}
                          </p>
                        )}
                      </div>

                      {/* Timestamps & Legal Footer */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        <span>
                          Remetente: <strong className="text-slate-700">{del.sentByName}</strong>
                        </span>
                        <span className="font-mono tabular-nums">
                          Enviado: {formatDateTimeAo(del.sentAtIso)}
                        </span>
                        {del.readAtIso && (
                          <span className="font-mono tabular-nums">
                            Lido: {formatDateTimeAo(del.readAtIso)}
                          </span>
                        )}
                        {del.acknowledgedAtIso && (
                          <span className="font-mono tabular-nums text-emerald-700 font-medium">
                            Confirmado: {formatDateTimeAo(del.acknowledgedAtIso)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                      <button
                        type="button"
                        onClick={() => onOpenDelivery(del)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          needsAck
                            ? 'bg-slate-900 hover:bg-slate-800 text-white'
                            : 'bg-blue-900 hover:bg-blue-800 text-white'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {needsAck ? 'Consultar e Confirmar' : 'Abrir Documento'}
                      </button>
                      {(del.documentContent || del.attachmentDataUrl) && (
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(del)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap"
                          title="Descarregar cópia oficial"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Legal Information Notice */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
        <FileText className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p className="text-[11px] text-slate-600 leading-relaxed">
          <strong>Nota Legal (LGT n.º 12/23):</strong> A confirmação de recepção electrónica
          regista a data e hora exacta em que tomou conhecimento do acto disciplinar, garantindo a
          transparência processual e o exercício atempado do seu direito de defesa e audiência
          prévia.
        </p>
      </div>
    </div>
  );
};
