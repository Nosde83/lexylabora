import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NumericInput } from './NumericInput';
import { ClientInvoiceSheetModal } from './ClientInvoiceSheetModal';
import { ConfirmActionModal } from './ConfirmActionModal';
import { FloatingActionButton } from './FloatingActionButton';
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
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileMinus2,
  FileText,
  Loader2,
  Lock,
  Mail,
  Plus,
  Printer,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import {
  clampNum,
  clampStr,
  safeEmailKey,
  type AdminInvoice,
  type AdminInvoiceItem,
  type AdminInvoiceStatus,
  type BillingCurrency,
  type ClientSubscription,
  type PaymentMethodKind,
  type PlatformAdminRole,
  type PlatformAdminSettings,
  type PlatformBillingPublicConfig,
  type SubscriptionPlan,
} from '../types';
import {
  addDaysToIso,
  buildAdminSettingsDocPayload,
  formatIsoDatePt,
  formatMoney,
  getPaymentMethodLabel,
  resolveOfficialCorrespondenceEmail,
  sendAdminGmail,
  todayLocalIso,
} from '../utils/adminApi';
import { exportRowsToCsv, logAdminAuditAction } from '../utils/adminBackofficeService';
import {
  canClientDownloadInvoice,
  getAdhesionOrderStatus,
  getAdhesionStatusMeta,
  isClientAdhesionOrder,
} from '../utils/clientInvoiceHelper';
import { generateAdminInvoicePdfBlob } from '../utils/documentExport';
import { blobToBase64 } from '../utils/gmail';

interface AdminInvoicingPanelProps {
  currentUserEmail: string;
  currentUserName?: string;
  currentAdminRole?: PlatformAdminRole;
  canPermanentlyDelete?: boolean;
  invoices: AdminInvoice[];
  clients: ClientSubscription[];
  plans: SubscriptionPlan[];
  adminSettings: PlatformAdminSettings;
  billingConfig: PlatformBillingPublicConfig;
  canLoadMoreInvoices?: boolean;
  onLoadMoreInvoices?: () => void;
  initialInvoiceId?: string | null;
  onConsumeInitialInvoice?: () => void;
  onExternalNotify: (title: string, body: string) => void;
}

function createLineItem(
  description = 'Subscrição Plataforma Lexylabora',
  unitPrice = 35000,
  quantity = 1
): AdminInvoiceItem {
  return {
    id: `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    description,
    quantity,
    unitPrice,
    discountPercent: 0,
  };
}

function computeInvoiceTotals(
  items: AdminInvoiceItem[],
  taxRate: number,
  withholdingRate: number
) {
  let rawSubtotal = 0;
  let discountTotal = 0;
  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    const discPct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
    const lineRaw = qty * price;
    const lineDisc = lineRaw * (discPct / 100);
    rawSubtotal += lineRaw;
    discountTotal += lineDisc;
  }
  const taxableBase = Math.max(0, rawSubtotal - discountTotal);
  const safeTaxRate = Math.min(50, Math.max(0, Number(taxRate) || 0));
  const safeWithholdingRate = Math.min(50, Math.max(0, Number(withholdingRate) || 0));
  const taxAmount = taxableBase * (safeTaxRate / 100);
  const withholdingAmount = taxableBase * (safeWithholdingRate / 100);
  const totalGross = taxableBase + taxAmount;
  const totalNetReceivable = Math.max(0, totalGross - withholdingAmount);
  return {
    subtotal: Number(rawSubtotal.toFixed(2)),
    discountTotal: Number(discountTotal.toFixed(2)),
    taxableBase: Number(taxableBase.toFixed(2)),
    taxAmount: Number(taxAmount.toFixed(2)),
    withholdingAmount: Number(withholdingAmount.toFixed(2)),
    totalGross: Number(totalGross.toFixed(2)),
    totalNetReceivable: Number(totalNetReceivable.toFixed(2)),
  };
}

function formatInvoiceNumber(series: string, num: number): string {
  const cleanSeries = series.trim() || `FT ${new Date().getFullYear()}`;
  const padded = String(Math.max(1, Math.floor(num))).padStart(4, '0');
  return `${cleanSeries}/${padded}`;
}

export const AdminInvoicingPanel: React.FC<AdminInvoicingPanelProps> = ({
  currentUserEmail,
  currentUserName,
  currentAdminRole = 'admin',
  canPermanentlyDelete = true,
  invoices,
  clients,
  plans,
  adminSettings,
  billingConfig,
  canLoadMoreInvoices = false,
  onLoadMoreInvoices,
  initialInvoiceId,
  onConsumeInitialInvoice,
  onExternalNotify,
}) => {
  const [activeView, setActiveView] = useState<'adhesions' | 'invoices'>('invoices');
  const userToggledViewRef = useRef(false);
  const [adhesionSearch, setAdhesionSearch] = useState('');
  const [adhesionFilter, setAdhesionFilter] = useState<
    'all' | 'pending' | 'proof_sent' | 'approved' | 'rejected'
  >('all');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminInvoiceStatus>('all');
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | 'FT' | 'NC'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethodKind>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | BillingCurrency>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [invSort, setInvSort] = useState<
    SortState<'number' | 'client' | 'date' | 'base' | 'total' | 'status'>
  >({ key: 'date', dir: 'desc' });
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(50);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<AdminInvoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null);
  const [pdfSheetInvoiceId, setPdfSheetInvoiceId] = useState<string | null>(null);
  const [sendingInvoiceId, setSendingInvoiceId] = useState<string | null>(null);
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);
  const [togglingDownloadId, setTogglingDownloadId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [removeItemTargetIdx, setRemoveItemTargetIdx] = useState<number | null>(null);
  const [formError, setFormError] = useState('');
  const [actionBanner, setActionBanner] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Adhesion Order modals (Proof Viewer, Approval Confirmation, Rejection Reason)
  const [viewingProofInvoiceId, setViewingProofInvoiceId] = useState<string | null>(null);
  const [approvingOrderId, setApprovingOrderId] = useState<string | null>(null);
  const [approveUnlockDownload, setApproveUnlockDownload] = useState(true);
  const [approvingBusy, setApprovingBusy] = useState(false);
  const [approveError, setApproveError] = useState('');
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectingBusy, setRejectingBusy] = useState(false);
  const [rejectError, setRejectError] = useState('');

  // Credit Note (Nota de Crédito - NC) modal state
  const [creditTarget, setCreditTarget] = useState<AdminInvoice | null>(null);
  const [creditReason, setCreditReason] = useState('');
  const [creditMode, setCreditMode] = useState<'full' | 'partial'>('full');
  const [creditPartialBase, setCreditPartialBase] = useState<number>(0);
  const [annulOriginalOnCredit, setAnnulOriginalOnCredit] = useState(true);
  const [issuingCredit, setIssuingCredit] = useState(false);
  const [creditError, setCreditError] = useState('');

  const previewInvoice = useMemo(
    () => (previewInvoiceId ? invoices.find((i) => i.id === previewInvoiceId) || null : null),
    [invoices, previewInvoiceId]
  );
  const pdfSheetInvoice = useMemo(
    () => (pdfSheetInvoiceId ? invoices.find((i) => i.id === pdfSheetInvoiceId) || null : null),
    [invoices, pdfSheetInvoiceId]
  );
  const viewingProofInvoice = useMemo(
    () =>
      viewingProofInvoiceId ? invoices.find((i) => i.id === viewingProofInvoiceId) || null : null,
    [invoices, viewingProofInvoiceId]
  );
  const approvingOrder = useMemo(
    () => (approvingOrderId ? invoices.find((i) => i.id === approvingOrderId) || null : null),
    [invoices, approvingOrderId]
  );
  const rejectingOrder = useMemo(
    () => (rejectingOrderId ? invoices.find((i) => i.id === rejectingOrderId) || null : null),
    [invoices, rejectingOrderId]
  );

  useEffect(() => {
    if (!initialInvoiceId) return;
    const found = invoices.find((i) => i.id === initialInvoiceId);
    if (found) {
      if (isClientAdhesionOrder(found)) {
        userToggledViewRef.current = true;
        setActiveView('adhesions');
        if (found.paymentProofDataUrl && found.status === 'emitida') {
          setViewingProofInvoiceId(found.id);
        } else {
          setPreviewInvoiceId(found.id);
        }
      } else {
        setPreviewInvoiceId(found.id);
      }
      onConsumeInitialInvoice?.();
    }
  }, [initialInvoiceId, invoices, onConsumeInitialInvoice]);

  const defaultSeries = adminSettings.invoiceSeries || `FT ${new Date().getFullYear()}`;
  const nextSeqNumber = Math.max(1, adminSettings.nextInvoiceNumber || invoices.length + 1);

  const [form, setForm] = useState({
    series: defaultSeries,
    invoiceNumber: formatInvoiceNumber(defaultSeries, nextSeqNumber),
    clientKey: '',
    clientEmail: '',
    clientName: '',
    companyName: '',
    clientNif: '',
    clientAddress: '',
    planId: '',
    planName: '',
    issueDate: todayLocalIso(),
    dueDate: addDaysToIso(todayLocalIso(), 15),
    currency: 'AOA' as BillingCurrency,
    items: [createLineItem()],
    taxRate: adminSettings.defaultVatRate ?? 14,
    withholdingRate: adminSettings.defaultWithholdingRate ?? 0,
    paymentMethod: 'transferencia_iban' as PaymentMethodKind,
    status: 'emitida' as AdminInvoiceStatus,
    paymentReference: '',
    notes: '',
    createLinkedPaymentIfPaid: true,
    extendClientIfPaid: true,
  });

  const liveTotals = useMemo(
    () => computeInvoiceTotals(form.items, form.taxRate, form.withholdingRate),
    [form.items, form.taxRate, form.withholdingRate]
  );

  const today = todayLocalIso();

  const enrichedInvoices = useMemo(() => {
    return invoices.map((inv) => {
      const effectiveStatus: AdminInvoiceStatus =
        inv.status === 'emitida' && inv.dueDate < today ? 'vencida' : inv.status;
      return { inv, effectiveStatus };
    });
  }, [invoices, today]);

  const adhesionOrders = useMemo(() => {
    const list = invoices.filter((inv) => isClientAdhesionOrder(inv));
    const priorityOf = (inv: AdminInvoice): number => {
      if (inv.status === 'anulada') return 5;
      const st = getAdhesionOrderStatus(inv);
      if (inv.status === 'emitida' && st === 'comprovativo_enviado') return 0;
      if (inv.status === 'emitida' && st === 'aguardando_comprovativo') return 1;
      if (inv.status === 'emitida' && st === 'rejeitado') return 2;
      if ((inv.status === 'paga' || st === 'aprovado') && !canClientDownloadInvoice(inv)) return 3;
      return 4;
    };
    return [...list].sort((a, b) => {
      const pa = priorityOf(a);
      const pb = priorityOf(b);
      if (pa !== pb) return pa - pb;
      const da = a.paymentProofSubmittedAtIso || a.issueDate || '';
      const dbStr = b.paymentProofSubmittedAtIso || b.issueDate || '';
      return dbStr.localeCompare(da);
    });
  }, [invoices]);

  const adhesionStats = useMemo(() => {
    let pendingCount = 0;
    let proofSentCount = 0;
    let approvedCount = 0;
    let approvedLockedCount = 0;
    let rejectedCount = 0;
    for (const inv of adhesionOrders) {
      if (inv.status === 'anulada') continue;
      const st = getAdhesionOrderStatus(inv);
      if (inv.status === 'paga' || st === 'aprovado') {
        approvedCount += 1;
        if (!canClientDownloadInvoice(inv)) approvedLockedCount += 1;
      } else {
        pendingCount += 1;
        if (st === 'comprovativo_enviado') proofSentCount += 1;
        if (st === 'rejeitado') rejectedCount += 1;
      }
    }
    return {
      total: adhesionOrders.length,
      pendingCount,
      proofSentCount,
      approvedCount,
      approvedLockedCount,
      rejectedCount,
    };
  }, [adhesionOrders]);

  // Automatically bring supplier to "Pedidos de Adesão" on initial load if there are proofs/orders awaiting action
  useEffect(() => {
    if (userToggledViewRef.current) return;
    if (adhesionStats.pendingCount > 0 || adhesionStats.approvedLockedCount > 0) {
      setActiveView('adhesions');
    }
  }, [adhesionStats.pendingCount, adhesionStats.approvedLockedCount]);

  const filteredAdhesionOrders = useMemo(() => {
    const q = adhesionSearch.trim().toLowerCase();
    return adhesionOrders.filter((inv) => {
      const st = getAdhesionOrderStatus(inv);
      const isApproved = inv.status === 'paga' || st === 'aprovado';
      if (adhesionFilter === 'pending') {
        if (inv.status === 'anulada' || isApproved) return false;
      } else if (adhesionFilter === 'proof_sent') {
        if (inv.status !== 'emitida' || st !== 'comprovativo_enviado') return false;
      } else if (adhesionFilter === 'approved') {
        if (inv.status === 'anulada' || !isApproved) return false;
      } else if (adhesionFilter === 'rejected') {
        if (inv.status !== 'emitida' || st !== 'rejeitado') return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        inv.companyName.toLowerCase().includes(q) ||
        inv.clientEmail.toLowerCase().includes(q) ||
        inv.planName.toLowerCase().includes(q) ||
        (inv.paymentReference || '').toLowerCase().includes(q)
      );
    });
  }, [adhesionOrders, adhesionFilter, adhesionSearch]);

  const summary = useMemo(() => {
    let paidAoa = 0;
    let pendingAoa = 0;
    let vatAoa = 0;
    let paidCount = 0;
    let overdueCount = 0;
    let creditNotesCount = 0;
    const usdRate = adminSettings.usdToAoaRate || 920;
    const eurRate = adminSettings.eurToAoaRate || 1000;
    const toAoa = (amt: number, curr: BillingCurrency) =>
      curr === 'USD' ? amt * usdRate : curr === 'EUR' ? amt * eurRate : amt;

    for (const { inv, effectiveStatus } of enrichedInvoices) {
      if (effectiveStatus === 'anulada') continue;
      if (inv.documentType === 'NC') {
        creditNotesCount += 1;
        paidAoa = Math.max(0, paidAoa - toAoa(inv.totalGross, inv.currency));
        vatAoa = Math.max(0, vatAoa - toAoa(inv.taxAmount, inv.currency));
        continue;
      }
      if (effectiveStatus === 'paga') {
        paidCount += 1;
        paidAoa += toAoa(inv.totalGross, inv.currency);
        vatAoa += toAoa(inv.taxAmount, inv.currency);
      } else {
        pendingAoa += toAoa(inv.totalGross, inv.currency);
        if (effectiveStatus === 'vencida') overdueCount += 1;
      }
    }
    return {
      totalCount: invoices.length,
      paidCount,
      overdueCount,
      creditNotesCount,
      paidAoa,
      pendingAoa,
      vatAoa,
    };
  }, [enrichedInvoices, invoices.length, adminSettings.usdToAoaRate, adminSettings.eurToAoaRate]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enrichedInvoices.filter(({ inv, effectiveStatus }) => {
      const docType = inv.documentType === 'NC' ? 'NC' : 'FT';
      if (docTypeFilter !== 'all' && docType !== docTypeFilter) return false;
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      if (methodFilter !== 'all' && inv.paymentMethod !== methodFilter) return false;
      if (currencyFilter !== 'all' && inv.currency !== currencyFilter) return false;
      if (!matchesDateRange(inv.issueDate, dateFrom, dateTo)) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        inv.companyName.toLowerCase().includes(q) ||
        inv.clientEmail.toLowerCase().includes(q) ||
        inv.planName.toLowerCase().includes(q) ||
        (inv.originalInvoiceNumber || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, invSort, ({ inv, effectiveStatus }, key) => {
      switch (key) {
        case 'number':
          return inv.invoiceNumber;
        case 'client':
          return inv.companyName || inv.clientName;
        case 'date':
          return inv.issueDate;
        case 'base':
          return inv.subtotal - inv.discountTotal;
        case 'total':
          return inv.totalGross;
        case 'status':
          return effectiveStatus;
      }
    });
  }, [
    enrichedInvoices,
    search,
    docTypeFilter,
    statusFilter,
    methodFilter,
    currencyFilter,
    dateFrom,
    dateTo,
    invSort,
  ]);

  useEffect(() => {
    setInvPage(1);
  }, [
    search,
    docTypeFilter,
    statusFilter,
    methodFilter,
    currencyFilter,
    dateFrom,
    dateTo,
    invSort,
    invPageSize,
  ]);

  const handleExportInvoicesCsv = () => {
    exportRowsToCsv(
      `facturas-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Tipo',
        'N.º Documento',
        'Doc. Original (NC)',
        'Empresa',
        'Cliente',
        'E-mail',
        'NIF Cliente',
        'Plano',
        'Emissão',
        'Vencimento',
        'Moeda',
        'Base Tributável',
        'IVA (%)',
        'IVA (Valor)',
        'Retenção',
        'Total Bruto',
        'Líquido a Receber',
        'Meio Pagamento',
        'Estado',
        'Motivo / Notas',
      ],
      filteredInvoices.map(({ inv, effectiveStatus }) => [
        inv.documentType === 'NC' ? 'Nota de Crédito (NC)' : 'Factura (FT)',
        inv.invoiceNumber,
        inv.originalInvoiceNumber || '',
        inv.companyName || inv.clientName,
        inv.clientName,
        inv.clientEmail,
        inv.clientNif || '',
        inv.planName || '',
        inv.issueDate,
        inv.dueDate,
        inv.currency,
        (inv.subtotal - inv.discountTotal).toFixed(2),
        inv.taxRate,
        inv.taxAmount.toFixed(2),
        inv.withholdingAmount.toFixed(2),
        inv.totalGross.toFixed(2),
        inv.totalNetReceivable.toFixed(2),
        getPaymentMethodLabel(inv.paymentMethod),
        effectiveStatus,
        inv.creditReason || inv.notes || '',
      ])
    );
  };

  const invTotalPages = Math.max(1, Math.ceil(filteredInvoices.length / invPageSize));
  const safeInvPage = Math.min(invPage, invTotalPages);
  const paginatedInvoices = useMemo(() => {
    const start = (safeInvPage - 1) * invPageSize;
    return filteredInvoices.slice(start, start + invPageSize);
  }, [filteredInvoices, safeInvPage, invPageSize]);

  const openNewInvoiceModal = () => {
    const firstClient = clients[0] || null;
    const matchedPlan =
      (firstClient?.planId && plans.find((p) => p.id === firstClient.planId)) ||
      plans.find((p) => p.active) ||
      null;
    const series = adminSettings.invoiceSeries || `FT ${new Date().getFullYear()}`;
    const seq = Math.max(1, adminSettings.nextInvoiceNumber || invoices.length + 1);
    const issueDate = todayLocalIso();
    const unitPrice = matchedPlan?.priceAmount ?? firstClient?.priceAmount ?? 35000;
    const currency = matchedPlan?.currency || firstClient?.currency || 'AOA';
    const desc = matchedPlan
      ? `Subscrição ${matchedPlan.name} (${matchedPlan.durationDays} dias)`
      : 'Subscrição Plataforma Lexylabora';

    setEditingInvoice(null);
    setFormError('');
    setForm({
      series,
      invoiceNumber: formatInvoiceNumber(series, seq),
      clientKey: firstClient?.id || '',
      clientEmail: firstClient?.email || '',
      clientName: firstClient?.clientName || '',
      companyName: firstClient?.companyName || '',
      clientNif: '',
      clientAddress: '',
      planId: matchedPlan?.id || '',
      planName: matchedPlan?.name || firstClient?.planName || '',
      issueDate,
      dueDate: addDaysToIso(issueDate, 15),
      currency,
      items: [createLineItem(desc, unitPrice, 1)],
      taxRate: adminSettings.defaultVatRate ?? 14,
      withholdingRate: adminSettings.defaultWithholdingRate ?? 0,
      paymentMethod: firstClient?.paymentMethod || 'transferencia_iban',
      status: 'emitida',
      paymentReference: '',
      notes: '',
      createLinkedPaymentIfPaid: true,
      extendClientIfPaid: true,
    });
    setModalOpen(true);
  };

  const openEditInvoiceModal = (inv: AdminInvoice) => {
    setEditingInvoice(inv);
    setFormError('');
    setForm({
      series: inv.series,
      invoiceNumber: inv.invoiceNumber,
      clientKey: inv.clientKey,
      clientEmail: inv.clientEmail,
      clientName: inv.clientName,
      companyName: inv.companyName,
      clientNif: inv.clientNif,
      clientAddress: inv.clientAddress,
      planId: inv.planId,
      planName: inv.planName,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      currency: inv.currency,
      items: inv.items.length > 0 ? inv.items.map((i) => ({ ...i })) : [createLineItem()],
      taxRate: inv.taxRate,
      withholdingRate: inv.withholdingRate,
      paymentMethod: inv.paymentMethod,
      status: inv.status,
      paymentReference: inv.paymentReference,
      notes: inv.notes,
      createLinkedPaymentIfPaid: !inv.linkedTransactionId,
      extendClientIfPaid: false,
    });
    setModalOpen(true);
  };

  const handleSelectClient = (clientKey: string) => {
    const client = clients.find((c) => c.id === clientKey);
    if (!client) {
      setForm((p) => ({ ...p, clientKey: '' }));
      return;
    }
    const matchedPlan = plans.find((pl) => pl.id === client.planId);
    setForm((p) => ({
      ...p,
      clientKey: client.id,
      clientEmail: client.email,
      clientName: client.clientName,
      companyName: client.companyName,
      planId: matchedPlan?.id || client.planId || p.planId,
      planName: matchedPlan?.name || client.planName || p.planName,
      currency: matchedPlan?.currency || client.currency || p.currency,
      paymentMethod: client.paymentMethod || p.paymentMethod,
      items:
        p.items.length === 1 && matchedPlan
          ? [
              {
                ...p.items[0],
                description: `Subscrição ${matchedPlan.name} (${matchedPlan.durationDays} dias)`,
                unitPrice: matchedPlan.priceAmount,
              },
            ]
          : p.items,
    }));
  };

  const handleSelectPlan = (planId: string) => {
    const plan = plans.find((pl) => pl.id === planId);
    if (!plan) {
      setForm((p) => ({ ...p, planId: '' }));
      return;
    }
    setForm((p) => ({
      ...p,
      planId: plan.id,
      planName: plan.name,
      currency: plan.currency,
      items: [
        createLineItem(`Subscrição ${plan.name} (${plan.durationDays} dias)`, plan.priceAmount, 1),
      ],
    }));
  };

  const handleUpdateItem = (
    idx: number,
    patch: Partial<Pick<AdminInvoiceItem, 'description' | 'quantity' | 'unitPrice' | 'discountPercent'>>
  ) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const handleAddItem = () => {
    if (form.items.length >= 20) return;
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, createLineItem('Serviço adicional Lexylabora', 0, 1)],
    }));
  };

  const handleRemoveItem = (idx: number) => {
    if (form.items.length <= 1) return;
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanEmail = clampStr(form.clientEmail, 120).toLowerCase();
    const cleanName = clampStr(form.clientName, 160);
    const cleanNumber = clampStr(form.invoiceNumber, 40);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Indique um e-mail válido para o cliente.');
      return;
    }
    if (!cleanName || !cleanNumber) {
      setFormError('Preencha o número da factura e o nome do cliente.');
      return;
    }

    const sanitizedItems: AdminInvoiceItem[] = form.items
      .filter((i) => i.description.trim().length > 0)
      .slice(0, 20)
      .map((i, idx) => ({
        id: clampStr(i.id || `item_${idx + 1}`, 64),
        description: clampStr(i.description, 240),
        quantity: clampNum(i.quantity, 0.01, 10000, 1),
        unitPrice: clampNum(i.unitPrice, 0, 999999999, 0),
        discountPercent: clampNum(i.discountPercent, 0, 100, 0),
      }));

    if (sanitizedItems.length === 0) {
      setFormError('Adicione pelo menos uma linha de serviço válida.');
      return;
    }

    const totals = computeInvoiceTotals(sanitizedItems, form.taxRate, form.withholdingRate);
    const nowIso = new Date().toISOString();

    setSaving(true);
    try {
      const batch = writeBatch(db);
      let linkedTransactionId = editingInvoice?.linkedTransactionId || '';
      const hasClientSub = Boolean(form.clientKey && clients.some((c) => c.id === form.clientKey));

      if (
        form.status === 'paga' &&
        form.createLinkedPaymentIfPaid &&
        !linkedTransactionId &&
        form.clientKey
      ) {
        const matchedPlan = plans.find((p) => p.id === form.planId);
        const periodStart = form.issueDate || todayLocalIso();
        const periodEnd = addDaysToIso(periodStart, matchedPlan?.durationDays || 30);
        const txRef = doc(collection(db, 'paymentTransactions'));
        batch.set(txRef, {
          clientKey: form.clientKey,
          clientEmail: cleanEmail,
          clientName: cleanName,
          companyName: clampStr(form.companyName, 160),
          planId: clampStr(form.planId, 128),
          planName: clampStr(form.planName, 120) || 'Subscrição Lexylabora',
          amount: totals.totalGross,
          currency: form.currency,
          paymentMethod: form.paymentMethod,
          status: 'paid',
          reference: clampStr(form.paymentReference || cleanNumber, 120),
          periodStart,
          periodEnd,
          paidAtIso: nowIso,
          notes: clampStr(`Liquidação da factura ${cleanNumber}`, 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        linkedTransactionId = txRef.id;

        if (form.extendClientIfPaid && hasClientSub) {
          batch.update(doc(db, 'clientSubscriptions', form.clientKey), {
            planId: clampStr(form.planId, 128),
            planName: clampStr(form.planName, 120) || 'Subscrição Lexylabora',
            priceAmount: totals.totalGross,
            currency: form.currency,
            paymentMethod: form.paymentMethod,
            startsAt: periodStart,
            expiresAt: periodEnd,
            expiresAtTs: Timestamp.fromDate(new Date(`${periodEnd}T23:59:59.000Z`)),
            status: 'active',
            blockReason: '',
            updatedAt: serverTimestamp(),
          });
        }
      }

      const issuerName =
        clampStr(adminSettings.issuerCompanyName || billingConfig.bankAccountHolder || 'Multimetas, Lda — Lexylabora', 160);
      const issuerNif = clampStr(adminSettings.issuerNif || '', 40);
      const issuerAddress = clampStr(
        [adminSettings.issuerAddress, adminSettings.issuerCity].filter(Boolean).join(' · ') ||
          'Luanda, Angola',
        240
      );
      const issuerIban = clampStr(billingConfig.bankIban || '', 60);

      const basePayload: Record<string, unknown> = {
        invoiceNumber: cleanNumber,
        series: clampStr(form.series, 24) || defaultSeries,
        clientKey: clampStr(form.clientKey, 128),
        clientEmail: cleanEmail,
        clientName: cleanName,
        companyName: clampStr(form.companyName, 160),
        clientNif: clampStr(form.clientNif, 40),
        clientAddress: clampStr(form.clientAddress, 240),
        planId: clampStr(form.planId, 128),
        planName: clampStr(form.planName, 120),
        issueDate: /^\d{4}-\d{2}-\d{2}$/.test(form.issueDate) ? form.issueDate : todayLocalIso(),
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(form.dueDate)
          ? form.dueDate
          : addDaysToIso(todayLocalIso(), 15),
        currency: form.currency,
        items: sanitizedItems,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxRate: clampNum(form.taxRate, 0, 50, 14),
        taxAmount: totals.taxAmount,
        withholdingRate: clampNum(form.withholdingRate, 0, 50, 0),
        withholdingAmount: totals.withholdingAmount,
        totalGross: totals.totalGross,
        totalNetReceivable: totals.totalNetReceivable,
        paymentMethod: form.paymentMethod,
        status: form.status,
        paidAtIso: form.status === 'paga' ? editingInvoice?.paidAtIso || nowIso : '',
        paymentReference: clampStr(form.paymentReference, 120),
        linkedTransactionId: clampStr(linkedTransactionId, 128),
        notes: clampStr(form.notes, 1000),
        issuerName,
        issuerNif,
        issuerAddress,
        issuerIban,
        updatedAt: serverTimestamp(),
      };

      if (editingInvoice && isClientAdhesionOrder(editingInvoice) && form.status === 'paga') {
        basePayload.adhesionStatus = 'aprovado';
        basePayload.planApprovedAtIso = editingInvoice.planApprovedAtIso || nowIso;
        basePayload.planApprovedByEmail =
          editingInvoice.planApprovedByEmail || currentUserEmail.toLowerCase();
        basePayload.rejectionReason = '';
      }

      if (editingInvoice) {
        batch.update(doc(db, 'adminInvoices', editingInvoice.id), basePayload);
        await batch.commit();
        onExternalNotify(
          `Factura ${cleanNumber} actualizada`,
          `${cleanName} · ${formatMoney(totals.totalGross, form.currency)}`
        );
      } else {
        batch.set(doc(collection(db, 'adminInvoices')), {
          ...basePayload,
          documentType: 'FT',
          originalInvoiceId: '',
          originalInvoiceNumber: '',
          creditReason: '',
          createdByEmail: currentUserEmail.toLowerCase(),
          createdAt: serverTimestamp(),
        });

        // Advance sequential invoice counter atomically in platformConfig/admin_settings
        batch.set(
          doc(db, 'platformConfig', 'admin_settings'),
          buildAdminSettingsDocPayload(
            {
              ...adminSettings,
              issuerCompanyName: issuerName,
              issuerNif,
              invoiceSeries: clampStr(form.series, 24) || defaultSeries,
              nextInvoiceNumber: nextSeqNumber + 1,
            },
            serverTimestamp()
          ),
          { merge: true }
        );

        await batch.commit();

        void logAdminAuditAction({
          action: 'invoice_created',
          category: 'facturacao',
          severity: 'info',
          targetType: 'adminInvoice',
          targetId: cleanNumber,
          targetLabel: `${cleanNumber} · ${clampStr(form.companyName, 160) || cleanName}`,
          summary: `Factura ${cleanNumber} emitida (${formatMoney(totals.totalGross, form.currency)})`,
          details: `Estado: ${form.status} · Cliente: ${cleanEmail} · IVA: ${form.taxRate}%`,
          actorName: currentUserName || currentUserEmail,
          actorEmail: currentUserEmail,
          actorRole: currentAdminRole,
        });

        onExternalNotify(
          `Factura ${cleanNumber} emitida`,
          `${cleanName} · ${formatMoney(totals.totalGross, form.currency)}`
        );
      }

      setModalOpen(false);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'adminInvoices');
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  const computeOrderActivationWindow = (inv: AdminInvoice) => {
    const cleanEmail = (inv.clientEmail || '').trim().toLowerCase();
    const fallbackKey = cleanEmail ? safeEmailKey(cleanEmail) : '';
    const existingClient =
      clients.find(
        (c) =>
          (inv.clientKey && c.id === inv.clientKey) ||
          (fallbackKey && c.id === fallbackKey) ||
          (cleanEmail && c.email.toLowerCase() === cleanEmail)
      ) || null;
    const targetClientKey = existingClient?.id || inv.clientKey || fallbackKey;
    const matchedPlan = plans.find((p) => p.id === inv.planId) || null;
    const durationDays = clampNum(
      inv.planDurationDays || matchedPlan?.durationDays || 30,
      1,
      3650,
      30
    );
    const todayIso = todayLocalIso();
    const isSameActivePlan =
      Boolean(existingClient) &&
      existingClient!.status === 'active' &&
      Boolean(existingClient!.expiresAt) &&
      existingClient!.expiresAt > todayIso &&
      Boolean(inv.planId) &&
      existingClient!.planId === inv.planId;

    const periodStart =
      isSameActivePlan && existingClient?.startsAt && /^\d{4}-\d{2}-\d{2}$/.test(existingClient.startsAt)
        ? existingClient.startsAt
        : todayIso;
    const periodEnd = isSameActivePlan
      ? addDaysToIso(existingClient!.expiresAt, durationDays)
      : addDaysToIso(todayIso, durationDays);

    return {
      targetClientKey,
      existingClient,
      matchedPlan,
      durationDays,
      periodStart,
      periodEnd,
      isExtension: isSameActivePlan,
    };
  };

  /**
   * Single atomic approval & liquidation workflow for both client adhesion orders
   * and standard invoices. Updates `paymentTransactions`, `clientSubscriptions`
   * (plan + validity + `expiresAtTs` + `status: 'active'`), and `adminInvoices`
   * in one Firestore writeBatch so there is never an inconsistent state.
   */
  const executeApproveAndSettleInvoice = async (
    inv: AdminInvoice,
    options: { unlockDownload: boolean; isAdhesionFlow?: boolean }
  ): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    const adminEmailLower = currentUserEmail.trim().toLowerCase();
    const {
      targetClientKey,
      existingClient,
      matchedPlan,
      periodStart,
      periodEnd,
    } = computeOrderActivationWindow(inv);

    const batch = writeBatch(db);
    let linkedTransactionId = inv.linkedTransactionId || '';
    const effectivePlanId = clampStr(inv.planId || matchedPlan?.id || existingClient?.planId || '', 128);
    const effectivePlanName =
      clampStr(inv.planName || matchedPlan?.name || existingClient?.planName || '', 120) ||
      'Subscrição Lexylabora';
    const effectivePriceAmount = clampNum(
      matchedPlan?.priceAmount ?? inv.subtotal ?? inv.totalGross,
      0,
      999999999,
      inv.totalGross
    );
    const expiresAtTs = Timestamp.fromDate(new Date(`${periodEnd}T23:59:59.000Z`));
    const cleanClientEmail = (inv.clientEmail || '').trim().toLowerCase();

    if (!linkedTransactionId && targetClientKey) {
      const txRef = doc(collection(db, 'paymentTransactions'));
      batch.set(txRef, {
        clientKey: clampStr(targetClientKey, 128),
        clientEmail: cleanClientEmail,
        clientName: clampStr(inv.clientName, 160) || cleanClientEmail,
        companyName: clampStr(inv.companyName, 160),
        planId: effectivePlanId,
        planName: effectivePlanName,
        amount: clampNum(inv.totalGross, 0, 999999999, 0),
        currency: inv.currency,
        paymentMethod: inv.paymentMethod,
        status: 'paid',
        reference: clampStr(inv.paymentReference || inv.invoiceNumber, 120),
        periodStart,
        periodEnd,
        paidAtIso: nowIso,
        notes: clampStr(`Aprovação e liquidação da factura ${inv.invoiceNumber}`, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      linkedTransactionId = txRef.id;
    }

    if (existingClient) {
      batch.update(doc(db, 'clientSubscriptions', existingClient.id), {
        planId: effectivePlanId,
        planName: effectivePlanName,
        priceAmount: effectivePriceAmount,
        currency: inv.currency,
        paymentMethod: inv.paymentMethod,
        startsAt: periodStart,
        expiresAt: periodEnd,
        expiresAtTs,
        status: 'active',
        blockReason: '',
        updatedAt: serverTimestamp(),
      });
    } else if (
      targetClientKey &&
      /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanClientEmail) &&
      targetClientKey === safeEmailKey(cleanClientEmail)
    ) {
      batch.set(doc(db, 'clientSubscriptions', targetClientKey), {
        uid: '',
        email: cleanClientEmail,
        clientName: clampStr(inv.clientName, 160) || cleanClientEmail,
        companyName: clampStr(inv.companyName, 160),
        phone: '',
        planId: effectivePlanId,
        planName: effectivePlanName,
        status: 'active',
        startsAt: periodStart,
        expiresAt: periodEnd,
        expiresAtTs,
        priceAmount: effectivePriceAmount,
        currency: inv.currency,
        autoRenew: false,
        paymentMethod: inv.paymentMethod,
        selfRegistered: false,
        blockReason: '',
        notes: clampStr(`Activado automaticamente via factura ${inv.invoiceNumber}`, 2000),
        notified5DaysForExpiryDate: '',
        notifiedExpiryDayForExpiryDate: '',
        lastNotifiedAtIso: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'adminInvoices', inv.id), {
      status: 'paga',
      paidAtIso: inv.paidAtIso || nowIso,
      linkedTransactionId: clampStr(linkedTransactionId, 128),
      adhesionStatus: 'aprovado',
      planApprovedAtIso: inv.planApprovedAtIso || nowIso,
      planApprovedByEmail: inv.planApprovedByEmail || adminEmailLower,
      downloadUnlocked: options.unlockDownload,
      downloadUnlockedAtIso: options.unlockDownload ? nowIso : '',
      downloadUnlockedByEmail: options.unlockDownload ? adminEmailLower : '',
      rejectionReason: '',
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const isAdhesion = options.isAdhesionFlow || isClientAdhesionOrder(inv);
    void logAdminAuditAction({
      action: isAdhesion ? 'adhesion_approved' : 'invoice_paid',
      category: 'facturacao',
      severity: 'info',
      targetType: 'adminInvoice',
      targetId: inv.id,
      targetLabel: `${inv.invoiceNumber} · ${inv.companyName || inv.clientName}`,
      summary: isAdhesion
        ? `Adesão aprovada (${effectivePlanName} até ${formatIsoDatePt(periodEnd)}) · Download PDF ${
            options.unlockDownload ? 'liberado' : 'pendente de liberação'
          }`
        : `Factura ${inv.invoiceNumber} liquidada (${formatMoney(inv.totalGross, inv.currency)})`,
      details: `Cliente: ${inv.clientEmail} · Plano: ${effectivePlanName} · Validade: ${periodStart} a ${periodEnd} · Meio: ${getPaymentMethodLabel(inv.paymentMethod)}`,
      actorName: currentUserName || currentUserEmail,
      actorEmail: currentUserEmail,
      actorRole: currentAdminRole,
    });

    onExternalNotify(
      isAdhesion
        ? `Adesão aprovada · ${inv.companyName || inv.clientName}`
        : `Factura ${inv.invoiceNumber} liquidada`,
      `${effectivePlanName} activo até ${formatIsoDatePt(periodEnd)}. ${
        options.unlockDownload
          ? 'Download da factura (PDF) liberado para o cliente.'
          : 'Download da factura mantido bloqueado até liberação manual.'
      }`
    );

    setActionBanner({
      kind: 'success',
      text: `Plano "${effectivePlanName}" activado para ${
        inv.companyName || inv.clientName
      } até ${formatIsoDatePt(periodEnd)}. ${
        options.unlockDownload
          ? 'O cliente já pode baixar a factura oficial em PDF.'
          : 'O download da factura permanece bloqueado até clicar em "Liberar Download".'
      }`,
    });
    return true;
  };

  const openApproveOrderModal = (inv: AdminInvoice, defaultUnlock = true) => {
    setApproveError('');
    setApproveUnlockDownload(defaultUnlock);
    setApprovingOrderId(inv.id);
  };

  const handleConfirmApproveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingOrder) return;
    setApprovingBusy(true);
    setApproveError('');
    try {
      await executeApproveAndSettleInvoice(approvingOrder, {
        unlockDownload: approveUnlockDownload,
        isAdhesionFlow: true,
      });
      setApprovingOrderId(null);
      setViewingProofInvoiceId(null);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `adminInvoices/${approvingOrder.id}`);
      setApproveError(msg);
    } finally {
      setApprovingBusy(false);
    }
  };

  const handleToggleInvoiceDownload = async (inv: AdminInvoice, unlock: boolean) => {
    setActionBanner(null);
    const isApproved = inv.status === 'paga' && getAdhesionOrderStatus(inv) === 'aprovado';
    if (unlock && isClientAdhesionOrder(inv) && !isApproved) {
      openApproveOrderModal(inv, true);
      return;
    }

    setTogglingDownloadId(inv.id);
    const nowIso = new Date().toISOString();
    const adminEmailLower = currentUserEmail.trim().toLowerCase();
    try {
      await updateDoc(doc(db, 'adminInvoices', inv.id), {
        downloadUnlocked: unlock,
        downloadUnlockedAtIso: unlock ? nowIso : '',
        downloadUnlockedByEmail: unlock ? adminEmailLower : '',
        updatedAt: serverTimestamp(),
      });

      void logAdminAuditAction({
        action: unlock ? 'invoice_download_released' : 'invoice_download_locked',
        category: 'facturacao',
        severity: unlock ? 'info' : 'warning',
        targetType: 'adminInvoice',
        targetId: inv.id,
        targetLabel: `${inv.invoiceNumber} · ${inv.companyName || inv.clientName}`,
        summary: unlock
          ? `Download da factura ${inv.invoiceNumber} liberado para o cliente`
          : `Download da factura ${inv.invoiceNumber} bloqueado pelo fornecedor`,
        details: `Cliente: ${inv.clientEmail}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      onExternalNotify(
        unlock
          ? `Download liberado · ${inv.invoiceNumber}`
          : `Download bloqueado · ${inv.invoiceNumber}`,
        unlock
          ? `${inv.companyName || inv.clientName} já pode baixar a factura oficial em PDF.`
          : `Download da factura ${inv.invoiceNumber} suspenso no ambiente do cliente.`
      );
      setActionBanner({
        kind: 'success',
        text: unlock
          ? `Download da factura ${inv.invoiceNumber} liberado com sucesso para ${inv.companyName || inv.clientName}.`
          : `Download da factura ${inv.invoiceNumber} bloqueado novamente para ${inv.companyName || inv.clientName}.`,
      });
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `adminInvoices/${inv.id}`);
      setActionBanner({ kind: 'error', text: msg });
    } finally {
      setTogglingDownloadId(null);
    }
  };

  const openRejectOrderModal = (inv: AdminInvoice) => {
    setRejectError('');
    setRejectReason(inv.rejectionReason || '');
    setRejectingOrderId(inv.id);
  };

  const handleConfirmRejectProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingOrder) return;
    const cleanReason = clampStr(rejectReason.trim(), 500);
    if (!cleanReason) {
      setRejectError('Indique o motivo da rejeição para orientar o cliente no reenvio do comprovativo.');
      return;
    }

    setRejectingBusy(true);
    setRejectError('');
    try {
      await updateDoc(doc(db, 'adminInvoices', rejectingOrder.id), {
        adhesionStatus: 'rejeitado',
        rejectionReason: cleanReason,
        downloadUnlocked: false,
        downloadUnlockedAtIso: '',
        downloadUnlockedByEmail: '',
        updatedAt: serverTimestamp(),
      });

      void logAdminAuditAction({
        action: 'adhesion_rejected',
        category: 'facturacao',
        severity: 'warning',
        targetType: 'adminInvoice',
        targetId: rejectingOrder.id,
        targetLabel: `${rejectingOrder.invoiceNumber} · ${rejectingOrder.companyName || rejectingOrder.clientName}`,
        summary: `Comprovativo do pedido ${rejectingOrder.invoiceNumber} rejeitado`,
        details: `Motivo: ${cleanReason} · Cliente: ${rejectingOrder.clientEmail}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      onExternalNotify(
        `Comprovativo rejeitado · ${rejectingOrder.invoiceNumber}`,
        `${rejectingOrder.companyName || rejectingOrder.clientName} foi notificado no portal para reenviar.`
      );
      setActionBanner({
        kind: 'success',
        text: `Comprovativo do pedido ${rejectingOrder.invoiceNumber} marcado como rejeitado. O cliente poderá submeter um novo ficheiro na mesma factura.`,
      });
      setRejectingOrderId(null);
      setViewingProofInvoiceId(null);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `adminInvoices/${rejectingOrder.id}`);
      setRejectError(msg);
    } finally {
      setRejectingBusy(false);
    }
  };

  const handleMarkAsPaid = async (inv: AdminInvoice) => {
    if (isClientAdhesionOrder(inv)) {
      openApproveOrderModal(inv, true);
      return;
    }
    setMarkingPaidId(inv.id);
    setActionBanner(null);
    try {
      await executeApproveAndSettleInvoice(inv, {
        unlockDownload: true,
        isAdhesionFlow: false,
      });
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `adminInvoices/${inv.id}`);
      setActionBanner({ kind: 'error', text: msg });
    } finally {
      setMarkingPaidId(null);
    }
  };

  const handleCancelInvoice = async (inv: AdminInvoice) => {
    try {
      await updateDoc(doc(db, 'adminInvoices', inv.id), {
        status: 'anulada',
        downloadUnlocked: false,
        downloadUnlockedAtIso: '',
        downloadUnlockedByEmail: '',
        updatedAt: serverTimestamp(),
      });
      void logAdminAuditAction({
        action: 'invoice_annulled',
        category: 'facturacao',
        severity: 'critical',
        targetType: 'adminInvoice',
        targetId: inv.id,
        targetLabel: `${inv.invoiceNumber} · ${inv.companyName || inv.clientName}`,
        summary: `Factura ${inv.invoiceNumber} marcada como Anulada`,
        details: `Valor original: ${formatMoney(inv.totalGross, inv.currency)} · Cliente: ${inv.clientEmail}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      onExternalNotify(`Factura ${inv.invoiceNumber} anulada`, `${inv.companyName || inv.clientName}`);
      setActionBanner({
        kind: 'success',
        text: `Documento ${inv.invoiceNumber} marcado como anulado.`,
      });
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `adminInvoices/${inv.id}`);
      setActionBanner({ kind: 'error', text: msg });
    }
  };

  const openCreditNoteModal = (inv: AdminInvoice) => {
    setCreditTarget(inv);
    setCreditReason('');
    setCreditMode('full');
    setCreditPartialBase(Math.max(0, Number((inv.subtotal - inv.discountTotal).toFixed(2))));
    setAnnulOriginalOnCredit(inv.status !== 'anulada');
    setCreditError('');
  };

  const handleIssueCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    const cleanReason = clampStr(creditReason.trim(), 500);
    if (!cleanReason) {
      setCreditError('Indique o motivo fiscal da Nota de Crédito.');
      return;
    }

    const originalBase = Math.max(0, creditTarget.subtotal - creditTarget.discountTotal);
    const creditItems: AdminInvoiceItem[] =
      creditMode === 'full'
        ? creditTarget.items.map((it, idx) => ({
            id: clampStr(`nc_${idx + 1}_${it.id}`, 64),
            description: clampStr(`Crédito referente a ${creditTarget.invoiceNumber}: ${it.description}`, 240),
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            discountPercent: it.discountPercent,
          }))
        : [
            {
              id: `nc_partial_${Date.now().toString(36)}`,
              description: clampStr(
                `Rectificação parcial da factura ${creditTarget.invoiceNumber} — ${cleanReason}`,
                240
              ),
              quantity: 1,
              unitPrice: clampNum(creditPartialBase, 0.01, Math.max(originalBase, 999999999), originalBase),
              discountPercent: 0,
            },
          ];

    const totals = computeInvoiceTotals(
      creditItems,
      creditTarget.taxRate,
      creditTarget.withholdingRate
    );
    const ncSeries = `NC ${new Date().getFullYear()}`;
    const existingNcCount = invoices.filter((i) => i.documentType === 'NC').length;
    const ncNumber = formatInvoiceNumber(ncSeries, existingNcCount + 1);
    const todayIso = todayLocalIso();

    setIssuingCredit(true);
    setCreditError('');
    try {
      const batch = writeBatch(db);
      const ncRef = doc(collection(db, 'adminInvoices'));
      batch.set(ncRef, {
        invoiceNumber: ncNumber,
        series: ncSeries,
        documentType: 'NC',
        originalInvoiceId: creditTarget.id,
        originalInvoiceNumber: creditTarget.invoiceNumber,
        creditReason: cleanReason,
        clientKey: creditTarget.clientKey,
        clientEmail: creditTarget.clientEmail,
        clientName: creditTarget.clientName,
        companyName: creditTarget.companyName,
        clientNif: creditTarget.clientNif,
        clientAddress: creditTarget.clientAddress,
        planId: creditTarget.planId,
        planName: creditTarget.planName,
        issueDate: todayIso,
        dueDate: todayIso,
        currency: creditTarget.currency,
        items: creditItems,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxRate: creditTarget.taxRate,
        taxAmount: totals.taxAmount,
        withholdingRate: creditTarget.withholdingRate,
        withholdingAmount: totals.withholdingAmount,
        totalGross: totals.totalGross,
        totalNetReceivable: totals.totalNetReceivable,
        paymentMethod: creditTarget.paymentMethod,
        status: 'emitida',
        paidAtIso: '',
        paymentReference: creditTarget.invoiceNumber,
        linkedTransactionId: '',
        notes: clampStr(
          `Nota de Crédito vinculada à factura ${creditTarget.invoiceNumber}. Motivo: ${cleanReason}`,
          1000
        ),
        issuerName: creditTarget.issuerName,
        issuerNif: creditTarget.issuerNif,
        issuerAddress: creditTarget.issuerAddress,
        issuerIban: creditTarget.issuerIban,
        createdByEmail: currentUserEmail.toLowerCase(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (annulOriginalOnCredit && creditTarget.status !== 'anulada') {
        batch.update(doc(db, 'adminInvoices', creditTarget.id), {
          status: 'anulada',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      void logAdminAuditAction({
        action: 'credit_note_issued',
        category: 'facturacao',
        severity: 'warning',
        targetType: 'adminInvoice',
        targetId: ncRef.id,
        targetLabel: `${ncNumber} (Ref. ${creditTarget.invoiceNumber})`,
        summary: `Nota de Crédito ${ncNumber} emitida sobre ${creditTarget.invoiceNumber} (${formatMoney(totals.totalGross, creditTarget.currency)})`,
        details: `Motivo: ${cleanReason}${annulOriginalOnCredit ? ' · Factura original anulada' : ''}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      onExternalNotify(
        `Nota de Crédito ${ncNumber} emitida`,
        `Vinculada à factura ${creditTarget.invoiceNumber} (${formatMoney(totals.totalGross, creditTarget.currency)}).`
      );
      setCreditTarget(null);
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.CREATE, 'adminInvoices');
      setCreditError(msg);
    } finally {
      setIssuingCredit(false);
    }
  };

  const handleDeleteInvoice = async (inv: AdminInvoice) => {
    if (!canPermanentlyDelete) return;
    try {
      await deleteDoc(doc(db, 'adminInvoices', inv.id));
      void logAdminAuditAction({
        action: 'invoice_annulled',
        category: 'facturacao',
        severity: 'critical',
        targetType: 'adminInvoice',
        targetId: inv.id,
        targetLabel: `${inv.invoiceNumber} · ${inv.companyName || inv.clientName}`,
        summary: `Documento ${inv.invoiceNumber} eliminado da base de dados`,
        details: `Valor: ${formatMoney(inv.totalGross, inv.currency)}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      setConfirmDeleteId(null);
    } catch (err) {
      reportFirestoreError(err, OperationType.DELETE, `adminInvoices/${inv.id}`);
    }
  };

  const handleSendInvoiceByEmail = async (inv: AdminInvoice) => {
    setSendingInvoiceId(inv.id);
    const itemsList = inv.items
      .map(
        (it) =>
          `- ${it.description} (${it.quantity} × ${formatMoney(it.unitPrice, inv.currency)}${
            it.discountPercent > 0 ? ` - ${it.discountPercent}%` : ''
          })`
      )
      .join('\n');

    const bodyText = [
      `Exmo.(a) Sr.(a) ${inv.clientName},`,
      '',
      `Segue o resumo da factura n.º ${inv.invoiceNumber} emitida por ${inv.issuerName}:`,
      '',
      `Cliente: ${inv.companyName || inv.clientName}`,
      inv.clientNif ? `NIF do Cliente: ${inv.clientNif}` : '',
      `Data de Emissão: ${formatIsoDatePt(inv.issueDate)}`,
      `Data de Vencimento: ${formatIsoDatePt(inv.dueDate)}`,
      `Estado: ${inv.status.toUpperCase()}`,
      '',
      'Serviços Facturados:',
      itemsList,
      '',
      `Subtotal: ${formatMoney(inv.subtotal - inv.discountTotal, inv.currency)}`,
      `IVA (${inv.taxRate}%): ${formatMoney(inv.taxAmount, inv.currency)}`,
      inv.withholdingAmount > 0
        ? `Retenção na Fonte (${inv.withholdingRate}%): -${formatMoney(inv.withholdingAmount, inv.currency)}`
        : '',
      `Total a Pagar: ${formatMoney(inv.totalNetReceivable, inv.currency)}`,
      '',
      inv.issuerIban ? `IBAN para liquidação: ${inv.issuerIban}` : '',
      billingConfig.multicaixaPhone ? `Multicaixa Express: ${billingConfig.multicaixaPhone}` : '',
      billingConfig.paypayPhone ? `PayPay AO: ${billingConfig.paypayPhone}` : '',
      '',
      billingConfig.paymentInstructions || '',
      '',
      'Com os melhores cumprimentos,',
      inv.issuerName,
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    try {
      const officialSenderEmail = resolveOfficialCorrespondenceEmail(adminSettings);
      const { blob, filename } = await generateAdminInvoicePdfBlob(inv, billingConfig);
      const contentBase64 = await blobToBase64(blob);
      const sent = await sendAdminGmail({
        to: inv.clientEmail,
        subject: `Factura ${inv.invoiceNumber} — ${inv.issuerName}`,
        bodyText: `${bodyText}\n\nEm anexo segue a factura oficial em formato PDF (${filename}).`,
        senderName: adminSettings.senderName || inv.issuerName,
        senderEmail: officialSenderEmail,
        ctaLabel: 'Aceder à Lexylabora',
        ctaUrl: billingConfig.platformDomain,
        adminEmail: currentUserEmail,
        interactive: true,
        attachments: [
          {
            filename,
            mimeType: 'application/pdf',
            contentBase64,
          },
        ],
      });

      await addDoc(collection(db, 'adminEmailLogs'), {
        kind: 'manual_notice',
        recipientEmail: inv.clientEmail,
        recipientName: inv.clientName,
        senderEmail: sent.senderEmail,
        subject: `Factura ${inv.invoiceNumber} — ${inv.issuerName}`,
        status: 'sent',
        provider: sent.provider,
        errorMessage: '',
        relatedClientKey: inv.clientKey,
        relatedCampaignId: '',
        sentAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });

      onExternalNotify(
        `Factura ${inv.invoiceNumber} enviada em PDF`,
        `Correspondência expedida para ${inv.clientEmail} com o PDF oficial (${filename}) a partir de ${sent.senderEmail}.`
      );
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Falha ao enviar factura por e-mail.';
      onExternalNotify('Falha no envio da factura', errMsg);
    } finally {
      setSendingInvoiceId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 tracking-tight">
            Facturas & Pedidos de Adesão
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Valide comprovativos de adesão, aprove acesso a planos pagos, libere o download da factura (PDF) e emita documentos ({defaultSeries}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            type="button"
            onClick={handleExportInvoicesCsv}
            disabled={filteredInvoices.length === 0}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      <FloatingActionButton
        label="Emitir Nova Factura"
        shortLabel="Nova Factura"
        onClick={openNewInvoiceModal}
        tone="slate"
        environment="admin"
      />

      {/* Action Feedback Banner */}
      {actionBanner && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            actionBanner.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {actionBanner.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <p className="font-medium leading-relaxed">{actionBanner.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="p-1 rounded-md hover:bg-black/5 shrink-0"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Pedidos de Adesão</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {adhesionStats.pendingCount}
            <span className="text-xs font-sans font-medium text-slate-400 ml-1.5">
              pendente(s)
            </span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {adhesionStats.proofSentCount > 0 ? (
              <span className="font-semibold text-amber-700">
                {adhesionStats.proofSentCount} comprovativo(s) por validar
              </span>
            ) : (
              `${adhesionStats.approvedCount} aprovado(s) · ${adhesionStats.total} total`
            )}
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Liquidado (Eq. AOA)</p>
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1 truncate">
            {formatMoney(summary.paidAoa, 'AOA')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {summary.paidCount} pagas · {summary.creditNotesCount} NC
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Por Receber (Eq. AOA)</p>
          <p className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1 truncate">
            {formatMoney(summary.pendingAoa, 'AOA')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {summary.overdueCount} vencida(s) · {summary.totalCount} documentos
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">IVA Liquidado (Eq. AOA)</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1 truncate">
            {formatMoney(summary.vatAoa, 'AOA')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Taxa padrão {adminSettings.defaultVatRate ?? 14}%
          </p>
        </div>
      </div>

      {/* Primary View Switcher: Pedidos de Adesão vs Todas as Facturas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => {
              userToggledViewRef.current = true;
              setActiveView('adhesions');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
              activeView === 'adhesions'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Pedidos de Adesão
            <span
              className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                adhesionStats.proofSentCount > 0
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-slate-200/80 text-slate-700'
              }`}
            >
              {adhesionStats.pendingCount > 0 ? adhesionStats.pendingCount : adhesionStats.total}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              userToggledViewRef.current = true;
              setActiveView('invoices');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
              activeView === 'invoices'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            Todas as Facturas & NC
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-slate-200/80 text-slate-700 tabular-nums">
              {invoices.length}
            </span>
          </button>
        </div>

        {activeView === 'invoices' &&
          (adhesionStats.proofSentCount > 0 || adhesionStats.approvedLockedCount > 0) && (
            <div className="flex items-center gap-2.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 rounded-lg">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                {adhesionStats.proofSentCount > 0
                  ? `${adhesionStats.proofSentCount} comprovativo(s) por validar`
                  : `${adhesionStats.approvedLockedCount} factura(s) aprovada(s) com PDF bloqueado`}
              </span>
              <button
                type="button"
                onClick={() => {
                  userToggledViewRef.current = true;
                  setActiveView('adhesions');
                }}
                className="font-semibold underline hover:text-amber-950 whitespace-nowrap"
              >
                Gerir agora
              </button>
            </div>
          )}
      </div>

      {/* ================================================================= */}
      {/* VIEW 1: PEDIDOS DE ADESÃO (CLIENT CHECKOUT ORDERS)                */}
      {/* ================================================================= */}
      {activeView === 'adhesions' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={adhesionSearch}
                onChange={(e) => setAdhesionSearch(e.target.value)}
                placeholder="Pesquisar pedido por empresa, cliente, plano, factura ou ref..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: `Todos (${adhesionStats.total})` },
                  { id: 'proof_sent', label: `Comprovativo (${adhesionStats.proofSentCount})` },
                  { id: 'pending', label: `Pendentes (${adhesionStats.pendingCount})` },
                  { id: 'approved', label: `Aprovados (${adhesionStats.approvedCount})` },
                  { id: 'rejected', label: `Rejeitados (${adhesionStats.rejectedCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAdhesionFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    adhesionFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAdhesionOrders.length === 0 ? (
            <div className="bg-white border border-slate-200/90 rounded-xl p-10 text-center space-y-2.5">
              <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                Nenhum pedido de adesão encontrado neste filtro
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Sempre que uma empresa cliente clicar em &ldquo;Pagar &amp; Gerar Factura&rdquo;, o pedido surgirá aqui automaticamente para validação do comprovativo, activação do plano e liberação do download da factura.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAdhesionOrders.map((inv) => {
                const statusMeta = getAdhesionStatusMeta(inv);
                const st = getAdhesionOrderStatus(inv);
                const isAnnulled = inv.status === 'anulada';
                const isApproved = !isAnnulled && (inv.status === 'paga' || st === 'aprovado');
                const downloadUnlocked = canClientDownloadInvoice(inv);
                const hasProof = Boolean(inv.paymentProofDataUrl);
                const activationPreview = computeOrderActivationWindow(inv);

                return (
                  <div
                    key={inv.id}
                    className={`bg-white border rounded-xl p-4 sm:p-5 space-y-4 transition-colors ${
                      !isAnnulled && !isApproved && st === 'comprovativo_enviado'
                        ? 'border-amber-300 ring-1 ring-amber-200/60'
                        : 'border-slate-200/90'
                    }`}
                  >
                    {/* Row 1: Order Identity & Amount */}
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                            {inv.invoiceNumber}
                          </span>
                          <span className={`text-xs font-semibold ${statusMeta.textColorClass}`}>
                            · {statusMeta.label}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          {inv.companyName || inv.clientName}
                          {inv.companyName && inv.clientName ? (
                            <span className="text-slate-500 font-normal"> · {inv.clientName}</span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">
                          {inv.clientEmail}
                          {inv.clientNif ? ` · NIF ${inv.clientNif}` : ''}
                          {' · '}Emitida em {formatIsoDatePt(inv.issueDate)}
                        </p>
                      </div>

                      <div className="flex flex-row lg:flex-col items-baseline lg:items-end justify-between gap-1 shrink-0">
                        <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                          {formatMoney(inv.totalGross, inv.currency)}
                        </p>
                        <p className="text-xs font-medium text-slate-600">
                          {inv.planName || 'Plano Lexylabora'} · {activationPreview.durationDays} dias
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {getPaymentMethodLabel(inv.paymentMethod)}
                          {inv.paymentReference ? ` · Ref. ${inv.paymentReference}` : ''}
                        </p>
                      </div>
                    </div>

                    {/* Row 2: Proof Status & Invoice Download Lock Status */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                            {hasProof ? (
                              <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 text-amber-600" />
                            )}
                            Comprovativo de Pagamento
                          </span>
                          {hasProof && (
                            <button
                              type="button"
                              onClick={() => setViewingProofInvoiceId(inv.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 hover:underline"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Abrir anexo
                            </button>
                          )}
                        </div>
                        {hasProof ? (
                          <>
                            <p className="font-mono text-[11px] text-slate-700 truncate">
                              {inv.paymentProofFileName || 'comprovativo'}
                            </p>
                            {inv.paymentProofSubmittedAtIso && (
                              <p className="text-[11px] text-slate-500">
                                Enviado em{' '}
                                {new Date(inv.paymentProofSubmittedAtIso).toLocaleString('pt-AO')}
                              </p>
                            )}
                            {inv.paymentProofNote && (
                              <p className="text-[11px] text-slate-600 italic">
                                &ldquo;{inv.paymentProofNote}&rdquo;
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            O cliente ainda não anexou o comprovativo na plataforma. Pode aguardar o envio ou aprovar manualmente se recebeu por outro canal.
                          </p>
                        )}
                        {st === 'rejeitado' && inv.rejectionReason && (
                          <p className="text-[11px] text-rose-700 font-medium pt-1 border-t border-slate-200">
                            Motivo da rejeição anterior: {inv.rejectionReason}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                            {downloadUnlocked ? (
                              <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-amber-600" />
                            )}
                            Download da Factura pelo Cliente
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              downloadUnlocked ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {downloadUnlocked ? 'Liberado' : 'Bloqueado'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          {isAnnulled
                            ? 'Factura anulada — download permanentemente bloqueado.'
                            : downloadUnlocked
                            ? `O cliente já consegue baixar e imprimir o PDF oficial${
                                inv.downloadUnlockedAtIso
                                  ? ` (liberado em ${new Date(inv.downloadUnlockedAtIso).toLocaleString('pt-AO')})`
                                  : ''
                              }.`
                            : isApproved
                            ? 'O acesso ao plano já está activo, mas o download da factura (PDF) continua bloqueado até clicar em "Liberar Download da Factura".'
                            : 'Factura gerada automaticamente mas bloqueada para download até validar o pagamento e aprovar o acesso ao plano pago.'}
                        </p>
                        {isApproved && inv.planApprovedAtIso && (
                          <p className="text-[11px] text-emerald-700 font-medium">
                            Plano aprovado em {new Date(inv.planApprovedAtIso).toLocaleString('pt-AO')}
                            {inv.planApprovedByEmail ? ` por ${inv.planApprovedByEmail}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Row 3: Supplier Management Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {hasProof && (
                          <button
                            type="button"
                            onClick={() => setViewingProofInvoiceId(inv.id)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Ver Comprovativo
                          </button>
                        )}

                        {!isAnnulled && !isApproved && (
                          <button
                            type="button"
                            onClick={() => openApproveOrderModal(inv, true)}
                            className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Aprovar Plano &amp; Liberar Factura
                          </button>
                        )}

                        {!isAnnulled && !isApproved && hasProof && (
                          <button
                            type="button"
                            onClick={() => openRejectOrderModal(inv)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Rejeitar Comprovativo
                          </button>
                        )}

                        {isApproved && !downloadUnlocked && (
                          <button
                            type="button"
                            disabled={togglingDownloadId === inv.id}
                            onClick={() => void handleToggleInvoiceDownload(inv, true)}
                            className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-50"
                          >
                            {togglingDownloadId === inv.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Unlock className="w-3.5 h-3.5" />
                            )}
                            Liberar Download da Factura
                          </button>
                        )}

                        {isApproved && downloadUnlocked && (
                          <button
                            type="button"
                            disabled={togglingDownloadId === inv.id}
                            onClick={() => void handleToggleInvoiceDownload(inv, false)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors disabled:opacity-50"
                          >
                            {togglingDownloadId === inv.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                            Bloquear Download
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPdfSheetInvoiceId(inv.id)}
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                          title="Pré-visualizar e baixar PDF oficial (visão fornecedor)"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Factura PDF
                        </button>
                        <button
                          type="button"
                          disabled={sendingInvoiceId === inv.id}
                          onClick={() => void handleSendInvoiceByEmail(inv)}
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50"
                          title="Enviar resumo por Gmail externo"
                        >
                          {sendingInvoiceId === inv.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5" />
                          )}
                          Gmail
                        </button>
                        {!isAnnulled && !isApproved && (
                          <button
                            type="button"
                            onClick={() => void handleCancelInvoice(inv)}
                            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 rounded-lg transition-colors"
                            title="Anular este pedido e factura"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Anular
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: TODAS AS FACTURAS & NOTAS DE CRÉDITO                      */}
      {/* ================================================================= */}
      {activeView === 'invoices' && (
        <>
          {/* Filters */}
          <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por n.º factura, empresa, cliente ou plano..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'emitida', label: 'Emitidas' },
                { id: 'paga', label: 'Pagas' },
                { id: 'vencida', label: 'Vencidas' },
                { id: 'anulada', label: 'Anuladas' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFilter
            label="Emissão:"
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
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethodKind)}
            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="all">Todos os meios</option>
            <option value="paypay">PayPay AO</option>
            <option value="multicaixa_express">Multicaixa Express</option>
            <option value="transferencia_iban">Transferência IBAN</option>
            <option value="manual">Manual / Numerário</option>
          </select>
          <select
            value={docTypeFilter}
            onChange={(e) => setDocTypeFilter(e.target.value as 'all' | 'FT' | 'NC')}
            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="all">Todos os documentos (FT + NC)</option>
            <option value="FT">Apenas Facturas (FT)</option>
            <option value="NC">Apenas Notas de Crédito (NC)</option>
          </select>
          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value as 'all' | BillingCurrency)}
            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="all">Todas as moedas</option>
            <option value="AOA">AOA</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
          </select>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">Nenhuma factura encontrada</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Emita a primeira factura comercial associada a um cliente e plano de subscrição para iniciar o registo fiscal e alimentar os relatórios financeiros.
            </p>
            <button
              type="button"
              onClick={openNewInvoiceModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Emitir Primeira Factura
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <SortableTh
                    label="N.º Factura"
                    sortKey="number"
                    sort={invSort}
                    onSort={(k) => setInvSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Cliente / Empresa"
                    sortKey="client"
                    sort={invSort}
                    onSort={(k) => setInvSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Emissão / Vencimento"
                    sortKey="date"
                    sort={invSort}
                    onSort={(k) => setInvSort((prev) => toggleSortState(prev, k, 'desc'))}
                    className="py-3 px-4 whitespace-nowrap"
                  />
                  <SortableTh
                    label="Base + IVA"
                    sortKey="base"
                    sort={invSort}
                    onSort={(k) => setInvSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Total"
                    sortKey="total"
                    sort={invSort}
                    onSort={(k) => setInvSort((prev) => toggleSortState(prev, k, 'desc'))}
                    align="right"
                    className="py-3 px-4"
                  />
                  <SortableTh
                    label="Estado"
                    sortKey="status"
                    sort={invSort}
                    onSort={(k) => setInvSort((prev) => toggleSortState(prev, k))}
                    className="py-3 px-4"
                  />
                  <th className="py-3 px-4 text-right">Acções</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedInvoices.map(({ inv, effectiveStatus }) => (
                  <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <p className="font-mono font-semibold text-slate-900 tabular-nums">
                          {inv.invoiceNumber}
                        </p>
                        {inv.documentType === 'NC' && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-rose-50 text-rose-700 border border-rose-200">
                            NC
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                        {inv.documentType === 'NC' && inv.originalInvoiceNumber
                          ? `Ref. ${inv.originalInvoiceNumber}`
                          : inv.planName || getPaymentMethodLabel(inv.paymentMethod)}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">
                        {inv.companyName || inv.clientName}
                      </p>
                      <p className="text-slate-500">
                        {inv.clientName} · {inv.clientEmail}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      <p>{formatIsoDatePt(inv.issueDate)}</p>
                      <p className="text-[11px] text-slate-400">
                        Venc.: {formatIsoDatePt(inv.dueDate)}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      <p>{formatMoney(inv.subtotal - inv.discountTotal, inv.currency)}</p>
                      <p className="text-[11px] text-slate-400">
                        IVA {inv.taxRate}%: {formatMoney(inv.taxAmount, inv.currency)}
                      </p>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                        inv.documentType === 'NC' ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {inv.documentType === 'NC' ? '-' : ''}
                      {formatMoney(inv.totalGross, inv.currency)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          inv.documentType === 'NC'
                            ? 'text-rose-700'
                            : effectiveStatus === 'paga'
                            ? 'text-emerald-700'
                            : effectiveStatus === 'vencida'
                            ? 'text-rose-700'
                            : effectiveStatus === 'anulada'
                            ? 'text-slate-400 line-through'
                            : 'text-amber-700'
                        }`}
                      >
                        {inv.documentType === 'NC'
                          ? 'Nota de Crédito'
                          : effectiveStatus === 'paga'
                          ? 'Paga'
                          : effectiveStatus === 'vencida'
                          ? 'Vencida'
                          : effectiveStatus === 'anulada'
                          ? 'Anulada'
                          : 'Emitida'}
                      </span>
                      {isClientAdhesionOrder(inv) && effectiveStatus !== 'anulada' && (
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {getAdhesionStatusMeta(inv).shortLabel}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        {inv.paymentProofDataUrl && (
                          <button
                            type="button"
                            onClick={() => setViewingProofInvoiceId(inv.id)}
                            title="Ver comprovativo enviado pelo cliente"
                            className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-md"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPdfSheetInvoiceId(inv.id)}
                          title="Ver e baixar PDF oficial (fornecedor)"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewInvoiceId(inv.id)}
                          title="Pré-visualizar e imprimir A4"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={sendingInvoiceId === inv.id}
                          onClick={() => void handleSendInvoiceByEmail(inv)}
                          title="Enviar documento por Gmail externo"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md disabled:opacity-50"
                        >
                          {sendingInvoiceId === inv.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {inv.documentType !== 'NC' &&
                          (effectiveStatus === 'emitida' || effectiveStatus === 'vencida') && (
                            <button
                              type="button"
                              disabled={markingPaidId === inv.id}
                              onClick={() => void handleMarkAsPaid(inv)}
                              title={
                                isClientAdhesionOrder(inv)
                                  ? 'Aprovar plano e liberar download da factura'
                                  : 'Confirmar pagamento e renovar cliente'
                              }
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-200 rounded-md transition-colors disabled:opacity-50"
                            >
                              {markingPaidId === inv.id
                                ? '...'
                                : isClientAdhesionOrder(inv)
                                ? 'Aprovar'
                                : 'Liquidar'}
                            </button>
                          )}
                        {inv.documentType !== 'NC' && effectiveStatus === 'paga' && (
                          <button
                            type="button"
                            disabled={togglingDownloadId === inv.id}
                            onClick={() =>
                              void handleToggleInvoiceDownload(inv, !canClientDownloadInvoice(inv))
                            }
                            title={
                              canClientDownloadInvoice(inv)
                                ? 'Download liberado ao cliente — clique para bloquear'
                                : 'Download bloqueado — clique para liberar ao cliente'
                            }
                            className={`p-1.5 rounded-md transition-colors disabled:opacity-50 ${
                              canClientDownloadInvoice(inv)
                                ? 'text-emerald-700 hover:bg-emerald-50'
                                : 'text-amber-700 hover:bg-amber-50'
                            }`}
                          >
                            {canClientDownloadInvoice(inv) ? (
                              <Unlock className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {inv.documentType !== 'NC' && (
                          <button
                            type="button"
                            onClick={() => openCreditNoteModal(inv)}
                            title="Emitir Nota de Crédito (NC) vinculada a esta factura"
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                          >
                            <FileMinus2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditInvoiceModal(inv)}
                          title="Editar documento"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {inv.documentType !== 'NC' && effectiveStatus !== 'anulada' && (
                          <button
                            type="button"
                            onClick={() => void handleCancelInvoice(inv)}
                            title="Anular factura"
                            className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-md"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canPermanentlyDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(inv.id)}
                            title="Apagar factura"
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination
          totalItems={filteredInvoices.length}
          currentPage={safeInvPage}
          pageSize={invPageSize}
          onPageChange={setInvPage}
          onPageSizeChange={setInvPageSize}
          pageSizeOptions={[25, 50, 100, 200]}
          itemLabel="facturas"
          loadedDbCount={invoices.length}
          canLoadMoreDb={Boolean(canLoadMoreInvoices && onLoadMoreInvoices)}
          onLoadMoreDb={onLoadMoreInvoices}
          loadMoreDbLabel="Carregar mais facturas (+500)"
        />
      </div>
        </>
      )}

      {/* CREATE / EDIT INVOICE MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveInvoice}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-slate-900 text-lg">
                  {editingInvoice ? `Editar Factura ${editingInvoice.invoiceNumber}` : 'Emitir Nova Factura'}
                </h3>
                <p className="text-xs text-slate-500">
                  Os valores líquidos e impostos são integrados directamente nos Relatórios Financeiros.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  {formError}
                </div>
              )}

              {/* Header & Client Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">N.º Factura *</label>
                  <input
                    type="text"
                    required
                    value={form.invoiceNumber}
                    onChange={(e) => setForm((p) => ({ ...p, invoiceNumber: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cliente Registado</label>
                  <select
                    value={form.clientKey}
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Outro / Preencher manualmente</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName ? `${c.companyName} (${c.clientName})` : c.clientName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Plano Associado</label>
                  <select
                    value={form.planId}
                    onChange={(e) => handleSelectPlan(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Personalizado</option>
                    {plans.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name} · {formatMoney(pl.priceAmount, pl.currency)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Empresa / Entidade Cliente</label>
                  <input
                    type="text"
                    value={form.companyName}
                    onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
                    placeholder="Ex.: Grupo Atlântico, Lda."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">NIF do Cliente</label>
                  <input
                    type="text"
                    value={form.clientNif}
                    onChange={(e) => setForm((p) => ({ ...p, clientNif: e.target.value }))}
                    placeholder="5000..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nome do Contacto *</label>
                  <input
                    type="text"
                    required
                    value={form.clientName}
                    onChange={(e) => setForm((p) => ({ ...p, clientName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">E-mail do Cliente *</label>
                  <input
                    type="email"
                    required
                    value={form.clientEmail}
                    onChange={(e) => setForm((p) => ({ ...p, clientEmail: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Dates, Currency, Status */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data de Emissão</label>
                  <input
                    type="date"
                    required
                    value={form.issueDate}
                    onChange={(e) => setForm((p) => ({ ...p, issueDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vencimento</label>
                  <input
                    type="date"
                    required
                    value={form.dueDate}
                    onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Moeda</label>
                  <select
                    value={form.currency}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, currency: e.target.value as BillingCurrency }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="AOA">AOA (Kwanzas)</option>
                    <option value="USD">USD (Dólares)</option>
                    <option value="EUR">EUR (Euros)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, status: e.target.value as AdminInvoiceStatus }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="emitida">Emitida (Por pagar)</option>
                    <option value="paga">Paga (Liquidada)</option>
                    <option value="vencida">Vencida</option>
                    <option value="anulada">Anulada</option>
                  </select>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Linhas da Factura</span>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-950"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar Linha
                  </button>
                </div>
                <div className="space-y-2">
                  {form.items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50/80 p-2.5 rounded-lg border border-slate-200"
                    >
                      <div className="col-span-12 sm:col-span-5">
                        <input
                          type="text"
                          required
                          value={item.description}
                          onChange={(e) => handleUpdateItem(idx, { description: e.target.value })}
                          placeholder="Descrição do serviço / plano"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <NumericInput
                          min={1}
                          allowDecimals
                          value={item.quantity}
                          onValueChange={(next) =>
                            handleUpdateItem(idx, { quantity: Math.max(1, next) })
                          }
                          title="Quantidade"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono tabular-nums"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <NumericInput
                          min={0}
                          allowDecimals
                          value={item.unitPrice}
                          onValueChange={(next) =>
                            handleUpdateItem(idx, { unitPrice: Math.max(0, next) })
                          }
                          title="Preço Unitário"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono tabular-nums"
                        />
                      </div>
                      <div className="col-span-3 sm:col-span-2">
                        <NumericInput
                          min={0}
                          max={100}
                          allowDecimals
                          value={item.discountPercent}
                          onValueChange={(next) =>
                            handleUpdateItem(idx, { discountPercent: Math.max(0, Math.min(100, next)) })
                          }
                          title="Desconto (%)"
                          placeholder="Desc. %"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono tabular-nums"
                        />
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={form.items.length <= 1}
                          onClick={() => setRemoveItemTargetIdx(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Taxes & Totals Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">IVA (%)</label>
                      <NumericInput
                        min={0}
                        max={50}
                        allowDecimals
                        value={form.taxRate}
                        onValueChange={(next) =>
                          setForm((p) => ({ ...p, taxRate: Math.max(0, Math.min(50, next)) }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Retenção na Fonte (%)
                      </label>
                      <NumericInput
                        min={0}
                        max={50}
                        allowDecimals
                        value={form.withholdingRate}
                        onValueChange={(next) =>
                          setForm((p) => ({ ...p, withholdingRate: Math.max(0, Math.min(50, next)) }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Método Pagamento</label>
                      <select
                        value={form.paymentMethod}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            paymentMethod: e.target.value as PaymentMethodKind,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="transferencia_iban">Transferência IBAN</option>
                        <option value="multicaixa_express">Multicaixa Express</option>
                        <option value="paypay">PayPay AO</option>
                        <option value="referencia_bancaria">Referência Bancária</option>
                        <option value="manual">Manual</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Ref. Pagamento</label>
                      <input
                        type="text"
                        value={form.paymentReference}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, paymentReference: e.target.value }))
                        }
                        placeholder="Opcional"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 font-mono tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span>{formatMoney(liveTotals.subtotal, form.currency)}</span>
                  </div>
                  {liveTotals.discountTotal > 0 && (
                    <div className="flex justify-between text-amber-700">
                      <span>Descontos</span>
                      <span>-{formatMoney(liveTotals.discountTotal, form.currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>IVA ({form.taxRate}%)</span>
                    <span>{formatMoney(liveTotals.taxAmount, form.currency)}</span>
                  </div>
                  {liveTotals.withholdingAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Retenção ({form.withholdingRate}%)</span>
                      <span>-{formatMoney(liveTotals.withholdingAmount, form.currency)}</span>
                    </div>
                  )}
                  <div className="pt-2 mt-2 border-t border-slate-200 flex justify-between text-sm font-bold text-slate-900">
                    <span>Total Factura</span>
                    <span>{formatMoney(liveTotals.totalGross, form.currency)}</span>
                  </div>
                  {liveTotals.withholdingAmount > 0 && (
                    <div className="flex justify-between text-xs font-semibold text-emerald-700">
                      <span>Líquido a Receber</span>
                      <span>{formatMoney(liveTotals.totalNetReceivable, form.currency)}</span>
                    </div>
                  )}
                </div>
              </div>

              {form.status === 'paga' && form.clientKey && !editingInvoice?.linkedTransactionId && (
                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-emerald-950 font-medium">
                    <input
                      type="checkbox"
                      checked={form.createLinkedPaymentIfPaid}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, createLinkedPaymentIfPaid: e.target.checked }))
                      }
                      className="rounded border-emerald-400 text-emerald-700"
                    />
                    Registar automaticamente o pagamento correspondente na conta do cliente
                  </label>
                  {form.createLinkedPaymentIfPaid && (
                    <label className="flex items-center gap-2 cursor-pointer text-emerald-950 font-medium">
                      <input
                        type="checkbox"
                        checked={form.extendClientIfPaid}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, extendClientIfPaid: e.target.checked }))
                        }
                        className="rounded border-emerald-400 text-emerald-700"
                      />
                      Renovar e activar automaticamente a subscrição do cliente
                    </label>
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações na Factura</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Ex.: Pagamento referente à renovação trimestral."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {editingInvoice ? 'Guardar Factura' : 'Emitir Factura'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PRINTABLE A4 INVOICE PREVIEW MODAL */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-6">
            <div className="no-print px-6 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <FileText className="w-4 h-4 text-slate-700" />
                <span>
                  {previewInvoice.documentType === 'NC' ? 'Nota de Crédito' : 'Factura'}{' '}
                  {previewInvoice.invoiceNumber}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSendInvoiceByEmail(previewInvoice)}
                  disabled={sendingInvoiceId === previewInvoice.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Enviar por Gmail
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = previewInvoice.id;
                    setPreviewInvoiceId(null);
                    setPdfSheetInvoiceId(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Baixar PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir A4
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceId(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                  aria-label="Fechar pré-visualização"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 text-xs text-slate-800 bg-white">
              <div className="flex items-start justify-between gap-6 border-b border-slate-200 pb-5">
                <div>
                  <p className="font-display text-lg font-bold text-slate-900">
                    {previewInvoice.issuerName}
                  </p>
                  {previewInvoice.issuerNif && (
                    <p className="font-mono text-slate-600 mt-1">NIF: {previewInvoice.issuerNif}</p>
                  )}
                  <p className="text-slate-500 mt-0.5">{previewInvoice.issuerAddress}</p>
                  {adminSettings.issuerPhone && (
                    <p className="text-slate-500">{adminSettings.issuerPhone}</p>
                  )}
                </div>
                <div className="text-right">
                  <p
                    className={`text-[11px] font-semibold uppercase tracking-wider ${
                      previewInvoice.documentType === 'NC' ? 'text-rose-700' : 'text-slate-500'
                    }`}
                  >
                    {previewInvoice.documentType === 'NC' ? 'Nota de Crédito' : 'Factura'}
                  </p>
                  <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {previewInvoice.invoiceNumber}
                  </p>
                  {previewInvoice.documentType === 'NC' && previewInvoice.originalInvoiceNumber && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-0.5">
                      Rectifica Factura: {previewInvoice.originalInvoiceNumber}
                    </p>
                  )}
                  <p className="text-slate-500 font-mono tabular-nums mt-1">
                    Emissão: {formatIsoDatePt(previewInvoice.issueDate)}
                  </p>
                  <p className="text-slate-500 font-mono tabular-nums">
                    Vencimento: {formatIsoDatePt(previewInvoice.dueDate)}
                  </p>
                  <p className="mt-1 font-semibold uppercase text-slate-900">
                    Estado: {previewInvoice.status}
                  </p>
                </div>
              </div>
              {previewInvoice.documentType === 'NC' && previewInvoice.creditReason && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-900">
                  <strong>Motivo da Nota de Crédito:</strong> {previewInvoice.creditReason}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Facturado a
                  </p>
                  <p className="font-semibold text-sm text-slate-900 mt-1">
                    {previewInvoice.companyName || previewInvoice.clientName}
                  </p>
                  <p className="text-slate-600">{previewInvoice.clientName}</p>
                  <p className="text-slate-500">{previewInvoice.clientEmail}</p>
                  {previewInvoice.clientNif && (
                    <p className="font-mono text-slate-600 mt-0.5">NIF: {previewInvoice.clientNif}</p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Condições de Liquidação
                  </p>
                  <p className="font-semibold text-slate-900 mt-1">
                    {getPaymentMethodLabel(previewInvoice.paymentMethod)}
                  </p>
                  {previewInvoice.issuerIban && (
                    <p className="font-mono text-slate-600 mt-0.5">IBAN: {previewInvoice.issuerIban}</p>
                  )}
                  {previewInvoice.paymentReference && (
                    <p className="font-mono text-slate-500">Ref.: {previewInvoice.paymentReference}</p>
                  )}
                </div>
              </div>

              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-slate-900 text-[11px] font-semibold text-slate-600">
                    <th className="py-2 pr-3">Descrição</th>
                    <th className="py-2 px-2 text-right">Qtd</th>
                    <th className="py-2 px-2 text-right">Preço Unit.</th>
                    <th className="py-2 px-2 text-right">Desc.</th>
                    <th className="py-2 pl-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewInvoice.items.map((it) => {
                    const lineTotal =
                      it.quantity * it.unitPrice * (1 - (it.discountPercent || 0) / 100);
                    return (
                      <tr key={it.id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">{it.description}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {it.quantity}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {formatMoney(it.unitPrice, previewInvoice.currency)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {it.discountPercent > 0 ? `${it.discountPercent}%` : '—'}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums">
                          {formatMoney(lineTotal, previewInvoice.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-full max-w-xs space-y-1.5 font-mono tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Base Tributável</span>
                    <span>
                      {formatMoney(
                        previewInvoice.subtotal - previewInvoice.discountTotal,
                        previewInvoice.currency
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>IVA ({previewInvoice.taxRate}%)</span>
                    <span>{formatMoney(previewInvoice.taxAmount, previewInvoice.currency)}</span>
                  </div>
                  {previewInvoice.withholdingAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Retenção ({previewInvoice.withholdingRate}%)</span>
                      <span>
                        -{formatMoney(previewInvoice.withholdingAmount, previewInvoice.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-300">
                    <span>Total Geral</span>
                    <span>{formatMoney(previewInvoice.totalGross, previewInvoice.currency)}</span>
                  </div>
                  {previewInvoice.withholdingAmount > 0 && (
                    <div className="flex justify-between text-xs font-semibold text-emerald-700">
                      <span>Valor Líquido a Pagar</span>
                      <span>
                        {formatMoney(previewInvoice.totalNetReceivable, previewInvoice.currency)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {previewInvoice.notes && (
                <div className="pt-3 border-t border-slate-200 text-slate-600">
                  <p className="font-semibold text-slate-800 mb-0.5">Observações:</p>
                  <p>{previewInvoice.notes}</p>
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
                <span>
                  {adminSettings.invoiceFooterNote ||
                    'Processado por sistema informático Lexylabora.'}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                  <Check className="w-3 h-3 text-emerald-600" />
                  Documento Emitido
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREDIT NOTE (NOTA DE CRÉDITO) MODAL */}
      {creditTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleIssueCreditNote}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-8"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/60">
              <div>
                <h3 className="font-display font-bold text-slate-900 text-base flex items-center gap-2">
                  <FileMinus2 className="w-4 h-4 text-rose-700" />
                  Emitir Nota de Crédito (NC)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Vinculada à factura <strong className="font-mono">{creditTarget.invoiceNumber}</strong>{' '}
                  · {creditTarget.companyName || creditTarget.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {creditError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  {creditError}
                </div>
              )}

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-center justify-between">
                <span className="text-slate-600">Valor total da factura original:</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatMoney(creditTarget.totalGross, creditTarget.currency)}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Tipo de Rectificação
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCreditMode('full');
                      setAnnulOriginalOnCredit(true);
                    }}
                    className={`h-9 rounded-lg font-semibold border transition-colors ${
                      creditMode === 'full'
                        ? 'bg-rose-700 text-white border-rose-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Total (100%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreditMode('partial');
                      setAnnulOriginalOnCredit(false);
                    }}
                    className={`h-9 rounded-lg font-semibold border transition-colors ${
                      creditMode === 'partial'
                        ? 'bg-rose-700 text-white border-rose-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Parcial (Valor Base)
                  </button>
                </div>
              </div>

              {creditMode === 'partial' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Valor Base a Creditar ({creditTarget.currency}, antes de IVA {creditTarget.taxRate}%)
                  </label>
                  <NumericInput
                    min={0.01}
                    max={Math.max(1, creditTarget.subtotal - creditTarget.discountTotal)}
                    allowDecimals
                    value={creditPartialBase}
                    onValueChange={(v) => setCreditPartialBase(v)}
                    className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Motivo Fiscal da Nota de Crédito *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={creditReason}
                  onChange={(e) => setCreditReason(e.target.value)}
                  placeholder="Ex.: Erro de facturação no NIF / alteração de plano contratado / anulação do serviço."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-700"
                />
              </div>

              {creditTarget.status !== 'anulada' && (
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={annulOriginalOnCredit}
                    onChange={(e) => setAnnulOriginalOnCredit(e.target.checked)}
                    className="rounded border-slate-300 text-rose-700"
                  />
                  Marcar automaticamente a factura original ({creditTarget.invoiceNumber}) como Anulada
                </label>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={issuingCredit}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-60"
              >
                {issuingCredit ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileMinus2 className="w-3.5 h-3.5" />
                )}
                Emitir Nota de Crédito
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PAYMENT PROOF VIEWER MODAL (NO BACKDROP CLOSE) */}
      {viewingProofInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-slate-900 text-base flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  Comprovativo · {viewingProofInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {viewingProofInvoice.companyName || viewingProofInvoice.clientName} ·{' '}
                  {viewingProofInvoice.planName || 'Plano'} ·{' '}
                  {formatMoney(viewingProofInvoice.totalGross, viewingProofInvoice.currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingProofInvoiceId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
                aria-label="Fechar comprovativo"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <div>
                  <p className="text-[11px] text-slate-500">Ficheiro submetido</p>
                  <p className="font-mono font-semibold text-slate-900 truncate mt-0.5">
                    {viewingProofInvoice.paymentProofFileName || 'comprovativo'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Meio &amp; Referência</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {getPaymentMethodLabel(viewingProofInvoice.paymentMethod)}
                  </p>
                  {viewingProofInvoice.paymentReference && (
                    <p className="font-mono text-[11px] text-slate-600">
                      Ref.: {viewingProofInvoice.paymentReference}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Data de envio</p>
                  <p className="font-mono text-slate-900 mt-0.5">
                    {viewingProofInvoice.paymentProofSubmittedAtIso
                      ? new Date(viewingProofInvoice.paymentProofSubmittedAtIso).toLocaleString('pt-AO')
                      : formatIsoDatePt(viewingProofInvoice.issueDate)}
                  </p>
                </div>
              </div>

              {viewingProofInvoice.paymentProofNote && (
                <div className="rounded-lg bg-amber-50/70 border border-amber-200 px-3.5 py-2.5 text-amber-950">
                  <span className="font-semibold">Nota do cliente:</span>{' '}
                  {viewingProofInvoice.paymentProofNote}
                </div>
              )}

              {viewingProofInvoice.paymentProofDataUrl ? (
                <div className="rounded-xl border border-slate-200 bg-slate-900/5 overflow-hidden">
                  {viewingProofInvoice.paymentProofMime === 'application/pdf' ||
                  viewingProofInvoice.paymentProofDataUrl.startsWith('data:application/pdf') ? (
                    <iframe
                      title={`Comprovativo ${viewingProofInvoice.invoiceNumber}`}
                      src={viewingProofInvoice.paymentProofDataUrl}
                      className="w-full h-[460px] bg-white"
                    />
                  ) : (
                    <div className="p-4 flex items-center justify-center bg-slate-100">
                      <img
                        src={viewingProofInvoice.paymentProofDataUrl}
                        alt={`Comprovativo de pagamento ${viewingProofInvoice.invoiceNumber}`}
                        className="max-h-[460px] w-auto object-contain rounded-lg shadow-xs"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-8 text-center text-slate-500 border border-dashed border-slate-300 rounded-xl">
                  Nenhum anexo disponível neste pedido.
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {viewingProofInvoice.paymentProofDataUrl && (
                  <a
                    href={viewingProofInvoice.paymentProofDataUrl}
                    download={
                      viewingProofInvoice.paymentProofFileName ||
                      `comprovativo-${viewingProofInvoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}`
                    }
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descarregar Anexo
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {viewingProofInvoice.status === 'emitida' &&
                  getAdhesionOrderStatus(viewingProofInvoice) !== 'aprovado' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openRejectOrderModal(viewingProofInvoice)}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Rejeitar Comprovativo
                      </button>
                      <button
                        type="button"
                        onClick={() => openApproveOrderModal(viewingProofInvoice, true)}
                        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aprovar Plano &amp; Liberar Factura
                      </button>
                    </>
                  )}
                <button
                  type="button"
                  onClick={() => setViewingProofInvoiceId(null)}
                  className="h-9 px-3.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* APPROVAL CONFIRMATION MODAL (NO BACKDROP CLOSE) */}
      {approvingOrder &&
        (() => {
          const win = computeOrderActivationWindow(approvingOrder);
          const hasProof = Boolean(approvingOrder.paymentProofDataUrl);
          return (
            <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
              <form
                onSubmit={handleConfirmApproveOrder}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-6"
              >
                <div className="px-6 py-4 border-b border-slate-200 bg-emerald-50/70 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-slate-900 text-base flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      Aprovar Pedido de Adesão
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Factura <strong className="font-mono">{approvingOrder.invoiceNumber}</strong> ·{' '}
                      {approvingOrder.companyName || approvingOrder.clientName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setApprovingOrderId(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                    aria-label="Fechar confirmação"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-6 space-y-4 text-xs">
                  {approveError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                      {approveError}
                    </div>
                  )}

                  {!hasProof && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        O cliente ainda não carregou o comprovativo na plataforma. Confirme apenas se já validou o pagamento por via bancária ou WhatsApp.
                      </span>
                    </div>
                  )}

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Plano a activar</span>
                      <span className="font-semibold text-slate-900">
                        {approvingOrder.planName || win.matchedPlan?.name || 'Subscrição Lexylabora'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Valor liquidado</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatMoney(approvingOrder.totalGross, approvingOrder.currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        {win.isExtension ? 'Nova validade (extensão)' : 'Período de validade'}
                      </span>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatIsoDatePt(win.periodStart)} → {formatIsoDatePt(win.periodEnd)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Duração aplicada</span>
                      <span className="font-mono text-slate-700">{win.durationDays} dias</span>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={approveUnlockDownload}
                      onChange={(e) => setApproveUnlockDownload(e.target.checked)}
                      className="mt-0.5 rounded border-emerald-400 text-emerald-700"
                    />
                    <span className="text-slate-800 leading-relaxed">
                      <strong className="block text-emerald-950">
                        Liberar imediatamente o download da factura (PDF) para o cliente
                      </strong>
                      Se desmarcar, o plano pago será activado mas o cliente continuará sem poder baixar o PDF até clicar manualmente em &ldquo;Liberar Download da Factura&rdquo;.
                    </span>
                  </label>
                </div>

                <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setApprovingOrderId(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-600"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={approvingBusy}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                  >
                    {approvingBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    {approveUnlockDownload
                      ? 'Confirmar Plano & Liberar PDF'
                      : 'Confirmar Apenas o Plano'}
                  </button>
                </div>
              </form>
            </div>
          );
        })()}

      {/* REJECTION REASON MODAL (NO BACKDROP CLOSE) */}
      {rejectingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmRejectProof}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-6"
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-rose-50/70 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-slate-900 text-base flex items-center gap-2">
                  <XCircle className="w-4 h-4 text-rose-700" />
                  Rejeitar Comprovativo de Pagamento
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Factura <strong className="font-mono">{rejectingOrder.invoiceNumber}</strong> ·{' '}
                  {rejectingOrder.companyName || rejectingOrder.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectingOrderId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Fechar rejeição"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {rejectError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  {rejectError}
                </div>
              )}

              <p className="text-slate-600 leading-relaxed">
                A factura permanecerá emitida com o download bloqueado e o cliente verá este motivo no seu ambiente para poder carregar um novo comprovativo corrigido sem gerar facturas duplicadas.
              </p>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Motivo da rejeição *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Ex.: Comprovativo ilegível / valor transferido inferior ao total da factura / IBAN de destino incorrecto."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-700"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingOrderId(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={rejectingBusy}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-60"
              >
                {rejectingBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                Rejeitar &amp; Solicitar Novo Comprovativo
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SUPPLIER OFFICIAL PDF SHEET MODAL (ALWAYS UNLOCKED FOR SUPPLIER) */}
      <ClientInvoiceSheetModal
        open={Boolean(pdfSheetInvoice)}
        onClose={() => setPdfSheetInvoiceId(null)}
        invoice={pdfSheetInvoice}
        billingConfig={billingConfig}
        allowSupplierOverride
      />

      <ConfirmActionModal
        open={removeItemTargetIdx !== null}
        title="Remover Linha da Factura"
        message="Tem a certeza de que pretende remover esta linha de serviço da factura?"
        confirmLabel="Confirmar"
        onCancel={() => setRemoveItemTargetIdx(null)}
        onConfirm={() => {
          if (removeItemTargetIdx !== null) {
            handleRemoveItem(removeItemTargetIdx);
          }
          setRemoveItemTargetIdx(null);
        }}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteId)}
        title="Apagar Factura"
        message={(() => {
          const target = invoices.find((i) => i.id === confirmDeleteId);
          return target
            ? `Tem a certeza de que pretende apagar permanentemente o documento ${target.invoiceNumber} (${target.companyName || target.clientName})?`
            : 'Tem a certeza de que pretende apagar esta factura?';
        })()}
        confirmLabel="Confirmar"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          const target = invoices.find((i) => i.id === confirmDeleteId);
          if (target) {
            void handleDeleteInvoice(target);
          }
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
};
