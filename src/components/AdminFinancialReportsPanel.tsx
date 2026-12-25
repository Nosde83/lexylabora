import React, { useEffect, useMemo, useState } from 'react';
import { NumericInput } from './NumericInput';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import { TablePagination } from './TablePagination';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Download,
  Loader2,
  Plus,
  Printer,
  Search,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { FloatingActionButton } from './FloatingActionButton';
import {
  clampNum,
  clampStr,
  type AdminExpense,
  type AdminExpenseCategory,
  type AdminInvoice,
  type BillingCurrency,
  type ClientSubscription,
  type PaymentMethodKind,
  type PaymentTransaction,
  type PlatformAdminSettings,
  type PlatformBillingPublicConfig,
  type PlatformInfraConfig,
  type SubscriptionPlan,
} from '../types';
import {
  formatIsoDatePt,
  formatMoney,
  getEffectiveClientAccess,
  getPaymentMethodLabel,
  todayLocalIso,
} from '../utils/adminApi';

interface AdminFinancialReportsPanelProps {
  currentUserEmail: string;
  invoices: AdminInvoice[];
  transactions: PaymentTransaction[];
  expenses: AdminExpense[];
  clients: ClientSubscription[];
  plans: SubscriptionPlan[];
  adminSettings: PlatformAdminSettings;
  billingConfig: PlatformBillingPublicConfig;
  infraConfig: PlatformInfraConfig;
  canLoadMoreExpenses?: boolean;
  onLoadMoreExpenses?: () => void;
  canPermanentlyDelete?: boolean;
  onExternalNotify: (title: string, body: string) => void;
}

type PeriodFilter = 'month' | 'quarter' | 'year' | 'all';
type CurrencyView = 'ALL_AOA' | BillingCurrency;

const EXPENSE_CATEGORY_LABELS: Record<AdminExpenseCategory, string> = {
  infra_firebase: 'Firebase / Cloud & Infraestrutura',
  gateway_fees: 'Comissões de Pagamento / Banco',
  taxes: 'Impostos & Obrigações Fiscais',
  marketing: 'Marketing & Aquisição de Vendas',
  operations: 'Operações & Suporte',
  other: 'Outras Despesas',
};

function getPeriodStartIso(period: PeriodFilter): string {
  if (period === 'all') return '1970-01-01';
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (period === 'month') {
    return `${y}-${String(m + 1).padStart(2, '0')}-01`;
  }
  if (period === 'quarter') {
    const start = new Date(y, m - 2, 1);
    return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`;
  }
  return `${y}-01-01`;
}

function monthKeyFromIso(iso: string): string {
  return /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : todayLocalIso().slice(0, 7);
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${names[idx]}/${y.slice(-2)}` : ym;
}

export const AdminFinancialReportsPanel: React.FC<AdminFinancialReportsPanelProps> = ({
  currentUserEmail,
  invoices,
  transactions,
  expenses,
  clients,
  plans,
  adminSettings,
  billingConfig,
  canLoadMoreExpenses = false,
  onLoadMoreExpenses,
  canPermanentlyDelete = true,
  onExternalNotify,
}) => {
  const [period, setPeriod] = useState<PeriodFilter>('year');
  const [currencyView, setCurrencyView] = useState<CurrencyView>('ALL_AOA');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [expSearch, setExpSearch] = useState('');
  const [expCategoryFilter, setExpCategoryFilter] = useState<'all' | AdminExpenseCategory>('all');
  const [planSort, setPlanSort] = useState<
    SortState<'planName' | 'salesCount' | 'gross' | 'share'>
  >({ key: 'gross', dir: 'desc' });
  const [methodSort, setMethodSort] = useState<
    SortState<'method' | 'count' | 'gross' | 'share'>
  >({ key: 'gross', dir: 'desc' });
  const [expSort, setExpSort] = useState<
    SortState<'date' | 'title' | 'category' | 'amount'>
  >({ key: 'date', dir: 'desc' });
  const [expPage, setExpPage] = useState(1);
  const [expPageSize, setExpPageSize] = useState(25);

  useEffect(() => {
    setExpPage(1);
  }, [
    period,
    currencyView,
    customDateFrom,
    customDateTo,
    expSearch,
    expCategoryFilter,
    expSort,
    expPageSize,
  ]);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    category: 'infra_firebase' as AdminExpenseCategory,
    expenseDate: todayLocalIso(),
    amount: 0,
    currency: 'AOA' as BillingCurrency,
    vendor: '',
    reference: '',
    notes: '',
  });

  const usdRate = Math.max(1, adminSettings.usdToAoaRate || 920);
  const eurRate = Math.max(1, adminSettings.eurToAoaRate || 1000);
  const gatewayFeePct = Math.max(0, adminSettings.gatewayFeePercent ?? 2.5);
  const displayCurrency: BillingCurrency = currencyView === 'ALL_AOA' ? 'AOA' : currencyView;

  const convertAmount = (amount: number, currency: BillingCurrency): number | null => {
    if (currencyView !== 'ALL_AOA') {
      return currency === currencyView ? amount : null;
    }
    if (currency === 'USD') return amount * usdRate;
    if (currency === 'EUR') return amount * eurRate;
    return amount;
  };

  const periodStartIso = getPeriodStartIso(period);

  // Unified Sales Ledger (paid invoices + standalone paid transactions not linked to a paid invoice to avoid double-counting)
  const financialData = useMemo(() => {
    const linkedTxIds = new Set(
      invoices
        .filter((inv) => inv.status === 'paga' && inv.linkedTransactionId)
        .map((inv) => inv.linkedTransactionId)
    );

    interface SaleRecord {
      id: string;
      source: 'factura' | 'pagamento';
      date: string;
      planName: string;
      paymentMethod: PaymentMethodKind;
      gross: number;
      vat: number;
      withholding: number;
      gatewayFee: number;
    }

    const sales: SaleRecord[] = [];
    let refundedTotal = 0;
    let pendingReceivables = 0;
    const hasCustomRange = Boolean(customDateFrom || customDateTo);
    const matchesSelectedPeriod = (isoDate: string) =>
      hasCustomRange
        ? matchesDateRange(isoDate, customDateFrom, customDateTo)
        : isoDate >= periodStartIso;

    for (const inv of invoices) {
      const invDate = (inv.paidAtIso ? inv.paidAtIso.slice(0, 10) : inv.issueDate) || todayLocalIso();
      const grossConverted = convertAmount(inv.totalGross, inv.currency);
      if (grossConverted === null) continue;

      if (inv.status === 'emitida' || inv.status === 'vencida') {
        pendingReceivables += grossConverted;
        continue;
      }
      if (inv.status === 'anulada') continue;
      if (!matchesSelectedPeriod(invDate)) continue;

      const vatConverted = convertAmount(inv.taxAmount, inv.currency) ?? 0;
      const whConverted = convertAmount(inv.withholdingAmount, inv.currency) ?? 0;
      const feeRate =
        inv.paymentMethod === 'paypay' || inv.paymentMethod === 'multicaixa_express'
          ? gatewayFeePct
          : 0;
      sales.push({
        id: `inv_${inv.id}`,
        source: 'factura',
        date: invDate,
        planName: inv.planName || 'Factura Personalizada',
        paymentMethod: inv.paymentMethod,
        gross: grossConverted,
        vat: vatConverted,
        withholding: whConverted,
        gatewayFee: grossConverted * (feeRate / 100),
      });
    }

    for (const tx of transactions) {
      if (linkedTxIds.has(tx.id)) continue;
      const txDate = (tx.paidAtIso ? tx.paidAtIso.slice(0, 10) : tx.periodStart) || todayLocalIso();
      if (!matchesSelectedPeriod(txDate)) continue;
      const amtConverted = convertAmount(tx.amount, tx.currency);
      if (amtConverted === null) continue;

      if (tx.status === 'refunded') {
        refundedTotal += amtConverted;
        continue;
      }
      if (tx.status === 'pending') {
        pendingReceivables += amtConverted;
        continue;
      }
      if (tx.status !== 'paid') continue;

      const feeRate =
        tx.paymentMethod === 'paypay' || tx.paymentMethod === 'multicaixa_express'
          ? gatewayFeePct
          : 0;
      sales.push({
        id: `tx_${tx.id}`,
        source: 'pagamento',
        date: txDate,
        planName: tx.planName || 'Subscrição Lexylabora',
        paymentMethod: tx.paymentMethod,
        gross: amtConverted,
        vat: 0,
        withholding: 0,
        gatewayFee: amtConverted * (feeRate / 100),
      });
    }

    let operatingExpenses = 0;
    const filteredExpenses: (AdminExpense & { convertedAmount: number })[] = [];
    for (const exp of expenses) {
      if (!matchesSelectedPeriod(exp.expenseDate)) continue;
      const converted = convertAmount(exp.amount, exp.currency);
      if (converted === null) continue;
      operatingExpenses += converted;
      filteredExpenses.push({ ...exp, convertedAmount: converted });
    }

    const grossRevenue = sales.reduce((acc, s) => acc + s.gross, 0);
    const totalVat = sales.reduce((acc, s) => acc + s.vat, 0);
    const totalWithholding = sales.reduce((acc, s) => acc + s.withholding, 0);
    const totalGatewayFees = sales.reduce((acc, s) => acc + s.gatewayFee, 0);
    const totalDeductions =
      refundedTotal + totalVat + totalWithholding + totalGatewayFees + operatingExpenses;
    const netRevenue = grossRevenue - totalDeductions;
    const netMarginPct = grossRevenue > 0 ? (netRevenue / grossRevenue) * 100 : 0;
    const avgTicket = sales.length > 0 ? grossRevenue / sales.length : 0;

    // Active MRR estimate from active paying clients
    let activeMrr = 0;
    let activePayingClients = 0;
    for (const c of clients) {
      const access = getEffectiveClientAccess(c, billingConfig);
      if (access.blocked || access.expired || c.status === 'trial' || c.priceAmount <= 0) continue;
      const amt = convertAmount(c.priceAmount, c.currency);
      if (amt === null) continue;
      const matchedPlan = plans.find((p) => p.id === c.planId);
      const days = matchedPlan?.durationDays || 30;
      activeMrr += (amt / days) * 30;
      activePayingClients += 1;
    }

    // Monthly series (last 6 months minimum or all active months)
    const monthBuckets = new Map<
      string,
      { month: string; label: string; receitaBruta: number; deducoes: number; receitaLiquida: number }
    >();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets.set(ym, {
        month: ym,
        label: formatMonthLabel(ym),
        receitaBruta: 0,
        deducoes: 0,
        receitaLiquida: 0,
      });
    }

    for (const s of sales) {
      const ym = monthKeyFromIso(s.date);
      const bucket = monthBuckets.get(ym) || {
        month: ym,
        label: formatMonthLabel(ym),
        receitaBruta: 0,
        deducoes: 0,
        receitaLiquida: 0,
      };
      bucket.receitaBruta += s.gross;
      bucket.deducoes += s.vat + s.withholding + s.gatewayFee;
      monthBuckets.set(ym, bucket);
    }

    for (const exp of filteredExpenses) {
      const ym = monthKeyFromIso(exp.expenseDate);
      const bucket = monthBuckets.get(ym) || {
        month: ym,
        label: formatMonthLabel(ym),
        receitaBruta: 0,
        deducoes: 0,
        receitaLiquida: 0,
      };
      bucket.deducoes += exp.convertedAmount;
      monthBuckets.set(ym, bucket);
    }

    const monthlySeries = Array.from(monthBuckets.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12)
      .map((b) => ({
        ...b,
        receitaBruta: Math.round(b.receitaBruta),
        deducoes: Math.round(b.deducoes),
        receitaLiquida: Math.round(b.receitaBruta - b.deducoes),
      }));

    // Sales by Plan
    const planMap = new Map<string, { planName: string; salesCount: number; gross: number }>();
    for (const s of sales) {
      const existing = planMap.get(s.planName) || {
        planName: s.planName,
        salesCount: 0,
        gross: 0,
      };
      existing.salesCount += 1;
      existing.gross += s.gross;
      planMap.set(s.planName, existing);
    }
    const salesByPlan = Array.from(planMap.values()).sort((a, b) => b.gross - a.gross);

    // Sales by Payment Method
    const methodMap = new Map<PaymentMethodKind, { method: PaymentMethodKind; count: number; gross: number }>();
    for (const s of sales) {
      const existing = methodMap.get(s.paymentMethod) || {
        method: s.paymentMethod,
        count: 0,
        gross: 0,
      };
      existing.count += 1;
      existing.gross += s.gross;
      methodMap.set(s.paymentMethod, existing);
    }
    const salesByMethod = Array.from(methodMap.values()).sort((a, b) => b.gross - a.gross);

    return {
      salesCount: sales.length,
      grossRevenue,
      refundedTotal,
      totalVat,
      totalWithholding,
      totalGatewayFees,
      operatingExpenses,
      totalDeductions,
      netRevenue,
      netMarginPct,
      avgTicket,
      activeMrr,
      activePayingClients,
      pendingReceivables,
      monthlySeries,
      salesByPlan,
      salesByMethod,
      filteredExpenses: filteredExpenses.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
    };
  }, [
    invoices,
    transactions,
    expenses,
    clients,
    plans,
    billingConfig,
    periodStartIso,
    customDateFrom,
    customDateTo,
    currencyView,
    usdRate,
    eurRate,
    gatewayFeePct,
  ]);

  const sortedSalesByPlan = useMemo(() => {
    return sortListBy(financialData.salesByPlan, planSort, (row, key) => {
      switch (key) {
        case 'planName':
          return row.planName;
        case 'salesCount':
          return row.salesCount;
        case 'gross':
        case 'share':
          return row.gross;
      }
    });
  }, [financialData.salesByPlan, planSort]);

  const sortedSalesByMethod = useMemo(() => {
    return sortListBy(financialData.salesByMethod, methodSort, (row, key) => {
      switch (key) {
        case 'method':
          return getPaymentMethodLabel(row.method);
        case 'count':
          return row.count;
        case 'gross':
        case 'share':
          return row.gross;
      }
    });
  }, [financialData.salesByMethod, methodSort]);

  const filteredAndSortedExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    const list = financialData.filteredExpenses.filter((exp) => {
      if (expCategoryFilter !== 'all' && exp.category !== expCategoryFilter) return false;
      if (!q) return true;
      return (
        exp.title.toLowerCase().includes(q) ||
        (exp.vendor || '').toLowerCase().includes(q) ||
        (exp.reference || '').toLowerCase().includes(q) ||
        EXPENSE_CATEGORY_LABELS[exp.category].toLowerCase().includes(q)
      );
    });
    return sortListBy(list, expSort, (exp, key) => {
      switch (key) {
        case 'date':
          return exp.expenseDate;
        case 'title':
          return exp.title;
        case 'category':
          return EXPENSE_CATEGORY_LABELS[exp.category];
        case 'amount':
          return exp.convertedAmount;
      }
    });
  }, [financialData.filteredExpenses, expSearch, expCategoryFilter, expSort]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = clampStr(expenseForm.title, 160);
    if (!cleanTitle) return;
    setSavingExpense(true);
    try {
      await addDoc(collection(db, 'adminExpenses'), {
        title: cleanTitle,
        category: expenseForm.category,
        expenseDate: /^\d{4}-\d{2}-\d{2}$/.test(expenseForm.expenseDate)
          ? expenseForm.expenseDate
          : todayLocalIso(),
        amount: clampNum(expenseForm.amount, 0, 999999999, 0),
        currency: expenseForm.currency,
        vendor: clampStr(expenseForm.vendor, 120),
        reference: clampStr(expenseForm.reference, 120),
        notes: clampStr(expenseForm.notes, 1000),
        createdByEmail: currentUserEmail.toLowerCase(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setExpenseModalOpen(false);
      setExpenseForm({
        title: '',
        category: 'infra_firebase',
        expenseDate: todayLocalIso(),
        amount: 0,
        currency: 'AOA',
        vendor: '',
        reference: '',
        notes: '',
      });
      onExternalNotify('Custo operacional registado', cleanTitle);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.CREATE, 'adminExpenses');
      onExternalNotify('Erro ao registar custo operacional', msg);
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!canPermanentlyDelete) return;
    try {
      await deleteDoc(doc(db, 'adminExpenses', id));
      setConfirmDeleteExpenseId(null);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `adminExpenses/${id}`);
      onExternalNotify('Erro ao eliminar custo operacional', msg);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Indicador', 'Valor', 'Moeda'],
      ['Receita Bruta', financialData.grossRevenue.toFixed(2), displayCurrency],
      ['Reembolsos / Devolucoes', financialData.refundedTotal.toFixed(2), displayCurrency],
      ['IVA Liquidado', financialData.totalVat.toFixed(2), displayCurrency],
      ['Retencoes na Fonte', financialData.totalWithholding.toFixed(2), displayCurrency],
      ['Comissoes Gateways', financialData.totalGatewayFees.toFixed(2), displayCurrency],
      ['Despesas Operacionais & Firebase', financialData.operatingExpenses.toFixed(2), displayCurrency],
      ['Receita Liquida', financialData.netRevenue.toFixed(2), displayCurrency],
      ['Margem Liquida (%)', financialData.netMarginPct.toFixed(1), '%'],
      ['MRR Activo Estimado', financialData.activeMrr.toFixed(2), displayCurrency],
      ['Total de Vendas', String(financialData.salesCount), 'Qtd'],
      ['Ticket Medio', financialData.avgTicket.toFixed(2), displayCurrency],
      [''],
      ['Mes', 'Receita Bruta', 'Deducoes & Custos', 'Receita Liquida'],
      ...financialData.monthlySeries.map((m) => [
        m.month,
        String(m.receitaBruta),
        String(m.deducoes),
        String(m.receitaLiquida),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-financeiro-lexlabora-${todayLocalIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 tracking-tight">
            Relatórios Financeiros &amp; Desempenho de Vendas
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Apuramento em tempo real da Receita Bruta, Deduções (IVA, retenções, gateways e custos Firebase) e Receita Líquida.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'month', label: 'Mês' },
                { id: 'quarter', label: 'Trimestre' },
                { id: 'year', label: 'Ano' },
                { id: 'all', label: 'Tudo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setCustomDateFrom('');
                  setCustomDateTo('');
                  setPeriod(opt.id);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  !customDateFrom && !customDateTo && period === opt.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <DateRangeFilter
            label="Intervalo:"
            compact
            from={customDateFrom}
            to={customDateTo}
            onFromChange={setCustomDateFrom}
            onToChange={setCustomDateTo}
            onClear={() => {
              setCustomDateFrom('');
              setCustomDateTo('');
            }}
          />

          <select
            value={currencyView}
            onChange={(e) => setCurrencyView(e.target.value as CurrencyView)}
            className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL_AOA">Consolidado (AOA)</option>
            <option value="AOA">Apenas AOA</option>
            <option value="USD">Apenas USD</option>
            <option value="EUR">Apenas EUR</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Receita Bruta</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1 truncate">
            {formatMoney(financialData.grossRevenue, displayCurrency)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {financialData.salesCount} venda(s) · Ticket médio {formatMoney(financialData.avgTicket, displayCurrency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Impostos, Taxas &amp; Custos</p>
          <p className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1 truncate">
            {formatMoney(financialData.totalDeductions, displayCurrency)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            IVA + Gateways + Despesas operacionais
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Receita Líquida</p>
          <p
            className={`text-xl font-bold font-mono tabular-nums mt-1 truncate ${
              financialData.netRevenue >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(financialData.netRevenue, displayCurrency)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            Margem líquida: {financialData.netMarginPct.toFixed(1)}%
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">MRR Activo &amp; Por Receber</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1 truncate">
            {formatMoney(financialData.activeMrr, displayCurrency)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {financialData.activePayingClients} subscritores · Em aberto: {formatMoney(financialData.pendingReceivables, displayCurrency)}
          </p>
        </div>
      </div>

      {/* Main Chart + DRE Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 bg-white border border-slate-200/90 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-slate-700" />
                Evolução Mensal: Receita Bruta vs. Receita Líquida
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Valores expressos em {displayCurrency}
                {currencyView === 'ALL_AOA' ? ` (1 USD = ${usdRate} Kz · 1 EUR = ${eurRate} Kz)` : ''}
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={financialData.monthlySeries}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  formatter={(value: unknown) =>
                    formatMoney(Number(value) || 0, displayCurrency)
                  }
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="receitaBruta"
                  name="Receita Bruta"
                  fill="#0F172A"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="deducoes"
                  name="Impostos & Custos"
                  fill="#D97706"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="receitaLiquida"
                  name="Receita Líquida"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* DRE Simplificado */}
        <div className="xl:col-span-4 bg-white border border-slate-200/90 rounded-xl p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Demonstrativo de Resultados (DRE)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Estrutura de apuramento do período seleccionado
            </p>
          </div>
          <div className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
            <div className="py-2.5 flex items-center justify-between font-semibold text-slate-900">
              <span className="font-sans">Receita Bruta de Vendas</span>
              <span>{formatMoney(financialData.grossRevenue, displayCurrency)}</span>
            </div>
            <div className="py-2 flex items-center justify-between text-slate-600">
              <span className="font-sans">(−) Reembolsos</span>
              <span>-{formatMoney(financialData.refundedTotal, displayCurrency)}</span>
            </div>
            <div className="py-2 flex items-center justify-between text-slate-600">
              <span className="font-sans">(−) IVA Liquidado em Facturas</span>
              <span>-{formatMoney(financialData.totalVat, displayCurrency)}</span>
            </div>
            <div className="py-2 flex items-center justify-between text-slate-600">
              <span className="font-sans">(−) Retenções na Fonte</span>
              <span>-{formatMoney(financialData.totalWithholding, displayCurrency)}</span>
            </div>
            <div className="py-2 flex items-center justify-between text-slate-600">
              <span className="font-sans">(−) Comissões Gateways ({gatewayFeePct}%)</span>
              <span>-{formatMoney(financialData.totalGatewayFees, displayCurrency)}</span>
            </div>
            <div className="py-2 flex items-center justify-between text-slate-600">
              <span className="font-sans">(−) Custos Operacionais / Firebase</span>
              <span>-{formatMoney(financialData.operatingExpenses, displayCurrency)}</span>
            </div>
            <div className="pt-3 flex items-center justify-between text-sm font-bold text-emerald-700">
              <span className="font-sans">(=) Receita Líquida</span>
              <span>{formatMoney(financialData.netRevenue, displayCurrency)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Breakdown Tables: Sales by Plan & Payment Method */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Vendas por Plano</h3>
          </div>
          {financialData.salesByPlan.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Sem vendas confirmadas no período seleccionado.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 font-semibold">
                  <SortableTh
                    label="Plano"
                    sortKey="planName"
                    sort={planSort}
                    onSort={(k) => setPlanSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Vendas"
                    sortKey="salesCount"
                    sort={planSort}
                    onSort={(k) => setPlanSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Receita Bruta"
                    sortKey="gross"
                    sort={planSort}
                    onSort={(k) => setPlanSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Quota"
                    sortKey="share"
                    sort={planSort}
                    onSort={(k) => setPlanSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-4"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedSalesByPlan.map((row) => {
                  const share =
                    financialData.grossRevenue > 0
                      ? (row.gross / financialData.grossRevenue) * 100
                      : 0;
                  return (
                    <tr key={row.planName}>
                      <td className="py-2.5 px-4 font-medium text-slate-800">{row.planName}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.salesCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatMoney(row.gross, displayCurrency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {share.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Vendas por Meio de Pagamento</h3>
          </div>
          {financialData.salesByMethod.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Sem receitas registadas no período seleccionado.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 font-semibold">
                  <SortableTh
                    label="Meio de Pagamento"
                    sortKey="method"
                    sort={methodSort}
                    onSort={(k) => setMethodSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Transacções"
                    sortKey="count"
                    sort={methodSort}
                    onSort={(k) => setMethodSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Receita Bruta"
                    sortKey="gross"
                    sort={methodSort}
                    onSort={(k) => setMethodSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Quota"
                    sortKey="share"
                    sort={methodSort}
                    onSort={(k) => setMethodSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-4"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedSalesByMethod.map((row) => {
                  const share =
                    financialData.grossRevenue > 0
                      ? (row.gross / financialData.grossRevenue) * 100
                      : 0;
                  return (
                    <tr key={row.method}>
                      <td className="py-2.5 px-4 font-medium text-slate-800">
                        {getPaymentMethodLabel(row.method)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatMoney(row.gross, displayCurrency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {share.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Operating Expenses Ledger */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Custos Operacionais &amp; Infraestrutura ({filteredAndSortedExpenses.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Registe despesas de Firebase, domínio, gateways ou marketing para apurar a receita líquida real.
              </p>
            </div>
          </div>

          <FloatingActionButton
            label="Registar Custo"
            shortLabel="Novo Custo"
            onClick={() => setExpenseModalOpen(true)}
            tone="slate"
            environment="admin"
          />
          {financialData.filteredExpenses.length > 0 && (
            <div className="no-print flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={expSearch}
                  onChange={(e) => setExpSearch(e.target.value)}
                  placeholder="Pesquisar descrição, fornecedor ou ref...."
                  className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>
              <select
                value={expCategoryFilter}
                onChange={(e) =>
                  setExpCategoryFilter(e.target.value as 'all' | AdminExpenseCategory)
                }
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="all">Todas as categorias</option>
                {(Object.keys(EXPENSE_CATEGORY_LABELS) as AdminExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {filteredAndSortedExpenses.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            Sem custos operacionais registados neste filtro.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 font-semibold">
                  <SortableTh
                    label="Data"
                    sortKey="date"
                    sort={expSort}
                    onSort={(k) => setExpSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Descrição / Fornecedor"
                    sortKey="title"
                    sort={expSort}
                    onSort={(k) => setExpSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Categoria"
                    sortKey="category"
                    sort={expSort}
                    onSort={(k) => setExpSort((prev) => toggleSortState(prev, k))}
                    className="py-2.5 px-4"
                  />
                  <SortableTh
                    label="Valor Original"
                    sortKey="amount"
                    sort={expSort}
                    onSort={(k) => setExpSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-2.5 px-4"
                  />
                  <th className="py-2.5 px-4 text-right">Apagar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(() => {
                  const totalExpPages = Math.max(
                    1,
                    Math.ceil(filteredAndSortedExpenses.length / expPageSize)
                  );
                  const safeExpPage = Math.min(expPage, totalExpPages);
                  const start = (safeExpPage - 1) * expPageSize;
                  return filteredAndSortedExpenses.slice(start, start + expPageSize);
                })().map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                      {formatIsoDatePt(exp.expenseDate)}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-slate-900">{exp.title}</p>
                      {(exp.vendor || exp.reference) && (
                        <p className="text-[11px] text-slate-500">
                          {[exp.vendor, exp.reference].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {EXPENSE_CATEGORY_LABELS[exp.category]}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-rose-700 tabular-nums">
                      -{formatMoney(exp.amount, exp.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {canPermanentlyDelete ? (
                        confirmDeleteExpenseId === exp.id ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteExpense(exp.id)}
                              className="font-semibold text-rose-700 hover:underline"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExpenseId(null)}
                              className="text-slate-500"
                            >
                              Cancelar
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExpenseId(exp.id)}
                            className="p-1 text-slate-400 hover:text-rose-700 rounded"
                            title="Apagar custo operacional"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination
          totalItems={filteredAndSortedExpenses.length}
          currentPage={Math.min(
            expPage,
            Math.max(1, Math.ceil(filteredAndSortedExpenses.length / expPageSize))
          )}
          pageSize={expPageSize}
          onPageChange={setExpPage}
          onPageSizeChange={(nextSize) => {
            setExpPageSize(nextSize);
            setExpPage(1);
          }}
          pageSizeOptions={[25, 50, 100]}
          itemLabel="custos"
          loadedDbCount={expenses.length}
          canLoadMoreDb={Boolean(canLoadMoreExpenses && onLoadMoreExpenses)}
          onLoadMoreDb={onLoadMoreExpenses}
          loadMoreDbLabel="Carregar mais custos (+500)"
        />
      </div>

      {/* ADD EXPENSE MODAL */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveExpense}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-8"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display font-bold text-slate-900 text-base">
                Registar Custo / Despesa Operacional
              </h3>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Descrição *</label>
                <input
                  type="text"
                  required
                  value={expenseForm.title}
                  onChange={(e) => setExpenseForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex.: Factura Firebase Blaze — Dezembro"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((p) => ({
                        ...p,
                        category: e.target.value as AdminExpenseCategory,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    required
                    value={expenseForm.expenseDate}
                    onChange={(e) => setExpenseForm((p) => ({ ...p, expenseDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Valor *</label>
                  <NumericInput
                    required
                    min={0}
                    allowDecimals
                    emptyWhenZero
                    value={expenseForm.amount}
                    onValueChange={(next) =>
                      setExpenseForm((p) => ({ ...p, amount: Math.max(0, next) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Moeda</label>
                  <select
                    value={expenseForm.currency}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, currency: e.target.value as BillingCurrency }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="AOA">AOA</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fornecedor</label>
                  <input
                    type="text"
                    value={expenseForm.vendor}
                    onChange={(e) => setExpenseForm((p) => ({ ...p, vendor: e.target.value }))}
                    placeholder="Ex.: Google Cloud / Firebase"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Referência</label>
                  <input
                    type="text"
                    value={expenseForm.reference}
                    onChange={(e) => setExpenseForm((p) => ({ ...p, reference: e.target.value }))}
                    placeholder="N.º recibo"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingExpense}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
              >
                {savingExpense && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Guardar Custo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
