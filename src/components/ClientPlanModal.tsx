import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Check,
  Copy,
  CreditCard,
  Crown,
  Download,
  Eye,
  FileText,
  Landmark,
  Loader2,
  Lock,
  Mail,
  Phone,
  Receipt,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  CLIENT_MENU_CATALOG,
  PLAN_AI_ENGINE_CATALOG,
  PLAN_AI_ENGINE_IDS,
  type AdminInvoice,
  type ClientSubscription,
  type CompanySettings,
  type PaymentMethodKind,
  type PlatformBillingPublicConfig,
  type SubscriptionPlan,
} from '../types';
import {
  createPayPayPaymentSession,
  defaultBillingPublicConfig,
  formatIsoDatePt,
  formatMoney,
  getEffectiveClientAccess,
  getPaymentMethodLabel,
} from '../utils/adminApi';
import {
  canClientDownloadInvoice,
  createClientCheckoutInvoice,
  findExistingPendingOrderForPlan,
  generateLocalPaymentReference,
  getAdhesionStatusMeta,
} from '../utils/clientInvoiceHelper';
import { ClientInvoiceSheetModal } from './ClientInvoiceSheetModal';
import { ClientPaymentProofUploader } from './ClientPaymentProofUploader';

interface ClientPlanModalProps {
  open: boolean;
  onClose: () => void;
  userEmail: string;
  userName: string;
  subscription: ClientSubscription | null;
  billingConfig: PlatformBillingPublicConfig | null;
  plans: SubscriptionPlan[];
  company?: CompanySettings | null;
  clientInvoices?: AdminInvoice[];
  isPlatformAdmin?: boolean;
}

export function ClientPlanModal({
  open,
  onClose,
  userEmail,
  userName,
  subscription,
  billingConfig,
  plans,
  company,
  clientInvoices = [],
  isPlatformAdmin = false,
}: ClientPlanModalProps) {
  const cfg = billingConfig || defaultBillingPublicConfig();
  const activePlans = plans.filter((p) => p.active);
  const trialDays = Math.max(1, cfg.defaultTrialDays || 15);

  const [activeTab, setActiveTab] = useState<'planos' | 'facturas'>('planos');
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKind>(
    cfg.paypayEnabled
      ? 'paypay'
      : cfg.multicaixaEnabled
        ? 'multicaixa_express'
        : 'transferencia_iban'
  );
  const [payingPlanId, setPayingPlanId] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Client fiscal details for invoice generation
  const [billingCompanyName, setBillingCompanyName] = useState(
    company?.companyName || subscription?.companyName || userName
  );
  const [billingNif, setBillingNif] = useState(company?.nif || '');
  const [billingAddress, setBillingAddress] = useState(
    [company?.address, company?.city].filter(Boolean).join(', ')
  );
  const [showFiscalEditor, setShowFiscalEditor] = useState(false);

  const [activeOrder, setActiveOrder] = useState<{
    plan: SubscriptionPlan;
    orderNo: string;
    method: PaymentMethodKind;
    invoice: AdminInvoice | null;
    reusedExisting?: boolean;
  } | null>(null);

  const [viewingInvoice, setViewingInvoice] = useState<AdminInvoice | null>(null);
  const [proofExpandedInvoiceId, setProofExpandedInvoiceId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBillingCompanyName((prev) =>
        prev.trim() ? prev : company?.companyName || subscription?.companyName || userName
      );
      setBillingNif((prev) => (prev.trim() ? prev : company?.nif || ''));
      setBillingAddress((prev) =>
        prev.trim() ? prev : [company?.address, company?.city].filter(Boolean).join(', ')
      );
    }
  }, [open, company, subscription, userName]);

  if (!open) return null;

  const evalSub = subscription ? getEffectiveClientAccess(subscription, cfg) : null;
  const matchedPlan =
    (subscription?.planId && plans.find((p) => p.id === subscription.planId)) ||
    (subscription?.planName &&
      plans.find(
        (p) => p.name.trim().toLowerCase() === subscription.planName.trim().toLowerCase()
      )) ||
    null;
  const rawPlanName =
    matchedPlan?.name ||
    (subscription?.planName || '').trim() ||
    `Grátis (${trialDays} dias)`;
  const currentPlanLabel = `Plano: ${rawPlanName
    .replace(/^plano\s+/i, '')
    .replace(/\(\s*(\d+)\s+Dias\s*\)/g, '($1 dias)')
    .trim()}`;
  const isOnFreeTrialPlan =
    !matchedPlan &&
    (!subscription ||
      subscription.status === 'trial' ||
      subscription.priceAmount === 0 ||
      rawPlanName.toLowerCase().includes('grátis'));
  const daysLeft = evalSub ? evalSub.daysLeft : trialDays;
  const expiryCountdownLabel =
    daysLeft > 1
      ? `Expira em ${daysLeft} dias`
      : daysLeft === 1
        ? 'Expira em 1 dia'
        : daysLeft === 0
          ? 'Expira hoje'
          : Math.abs(daysLeft) === 1
            ? 'Expirado há 1 dia'
            : `Expirado há ${Math.abs(daysLeft)} dias`;

  const selectedPlan =
    activePlans.find((p) => p.id === selectedPlanId) ||
    activePlans.find((p) => p.highlight) ||
    activePlans[0] ||
    null;

  const handleCopy = (label: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(label);
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const handlePayAndGenerateInvoice = async (plan: SubscriptionPlan) => {
    setPayingPlanId(plan.id);
    setSelectedPlanId(plan.id);
    setCheckoutError(null);
    try {
      // Prevent duplicate pending adhesion orders for the same plan
      const existingPending = findExistingPendingOrderForPlan(clientInvoices, plan.id);
      if (existingPending) {
        setActiveOrder({
          plan,
          orderNo: existingPending.paymentReference || existingPending.invoiceNumber,
          method: existingPending.paymentMethod,
          invoice: existingPending,
          reusedExisting: true,
        });
        return;
      }

      let paymentRef = generateLocalPaymentReference(paymentMethod, plan.name);
      let gatewayUrl: string | undefined;

      if (paymentMethod === 'paypay' && cfg.paypayEnabled) {
        try {
          const session = await createPayPayPaymentSession({
            planName: plan.name,
            amount: plan.priceAmount,
            currency: plan.currency,
            paypayProductCode: plan.paypayProductCode || undefined,
          });
          if (session.orderNo) paymentRef = session.orderNo;
          if (
            session.mode === 'gateway' &&
            session.paymentUrl &&
            session.paymentUrl.startsWith('https://')
          ) {
            gatewayUrl = session.paymentUrl;
          }
        } catch {
          // Fallback cleanly to direct PayPay reference while still generating official invoice
        }
      }

      let generatedInvoice: AdminInvoice | null = null;
      try {
        generatedInvoice = await createClientCheckoutInvoice({
          userEmail,
          userName,
          companyName: billingCompanyName || company?.companyName || subscription?.companyName || userName,
          clientNif: billingNif || company?.nif || '',
          clientAddress: billingAddress || [company?.address, company?.city].filter(Boolean).join(', '),
          plan,
          paymentMethod,
          paymentReference: paymentRef,
          billingConfig: cfg,
        });
      } catch (invErr: unknown) {
        setCheckoutError(
          invErr instanceof Error
            ? `Pedido registado (${paymentRef}), mas não foi possível guardar a factura automaticamente: ${invErr.message}`
            : `Pedido registado (${paymentRef}), mas ocorreu um erro ao guardar a factura.`
        );
      }

      if (gatewayUrl) {
        window.location.assign(gatewayUrl);
        return;
      }

      setActiveOrder({
        plan,
        orderNo: paymentRef,
        method: paymentMethod,
        invoice: generatedInvoice,
        reusedExisting: false,
      });
    } catch (err: unknown) {
      setCheckoutError(
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar o pagamento neste momento. Utilize os dados PayPay, Multicaixa Express ou IBAN abaixo.'
      );
    } finally {
      setPayingPlanId(null);
    }
  };

  const sortedInvoices = [...clientInvoices].sort((a, b) =>
    (b.issueDate || '').localeCompare(a.issueDate || '')
  );

  // Always resolve the live Firestore invoice so real-time supplier approvals unlock download immediately
  const liveActiveOrderInvoice = activeOrder?.invoice
    ? clientInvoices.find((i) => i.id === activeOrder.invoice?.id) || activeOrder.invoice
    : null;
  const liveViewingInvoice = viewingInvoice
    ? clientInvoices.find((i) => i.id === viewingInvoice.id) || viewingInvoice
    : null;

  const openInvoiceForProofUpload = (inv: AdminInvoice) => {
    setActiveTab('facturas');
    setProofExpandedInvoiceId(inv.id);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="client-plan-modal-title"
      >
        <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-400/30 flex items-center justify-center shrink-0">
                <Crown className="w-4 h-4 text-blue-300" />
              </div>
              <div className="min-w-0">
                <h2
                  id="client-plan-modal-title"
                  className="font-display font-bold text-base sm:text-lg text-white truncate"
                >
                  O Meu Plano, Pagamentos &amp; Facturas
                </h2>
                <p className="text-xs text-slate-400 truncate">
                  Renove ou mude de plano com emissão automática de factura oficial em A4 e PDF.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Tabs */}
          <div className="px-4 sm:px-6 border-b border-slate-200 bg-slate-50 flex items-center gap-4 sm:gap-6 shrink-0 overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('planos')}
              className={`py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-2 ${
                activeTab === 'planos'
                  ? 'border-slate-900 text-slate-950'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              Planos &amp; Pagamento
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('facturas')}
              className={`py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-2 ${
                activeTab === 'facturas'
                  ? 'border-slate-900 text-slate-950'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Receipt className="w-4 h-4" />
              Minhas Facturas ({sortedInvoices.length})
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {activeTab === 'facturas' ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">
                      Histórico de Facturas Emitidas
                    </h3>
                    <p className="text-xs text-slate-500">
                      Todas as facturas geradas na adesão ou renovação dos seus planos Lexylabora.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('planos')}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg self-start sm:self-center whitespace-nowrap"
                  >
                    + Renovar / Mudar de Plano
                  </button>
                </div>

                {sortedInvoices.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-2">
                    <FileText className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      Ainda não existem facturas emitidas na sua conta
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Ao seleccionar um plano e clicar em «Pagar e Gerar Factura», a factura oficial
                      completa (com NIF, IVA, coordenadas bancárias e referência) é emitida
                      automaticamente e arquivada aqui.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-3.5 font-semibold">Factura</th>
                          <th className="py-2.5 px-3.5 font-semibold">Plano</th>
                          <th className="py-2.5 px-3.5 font-semibold">Emissão / Venc.</th>
                          <th className="py-2.5 px-3.5 font-semibold">Método</th>
                          <th className="py-2.5 px-3.5 font-semibold text-right">Total Bruto</th>
                          <th className="py-2.5 px-3.5 font-semibold">Estado</th>
                          <th className="py-2.5 px-3.5 font-semibold text-right">Acção</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {sortedInvoices.map((inv) => {
                          const canDownload = canClientDownloadInvoice(inv);
                          const adhMeta = getAdhesionStatusMeta(inv);
                          const needsProof =
                            inv.documentType !== 'NC' &&
                            inv.status === 'emitida' &&
                            adhMeta.status !== 'aprovado';
                          const isProofExpanded = proofExpandedInvoiceId === inv.id;

                          return (
                            <React.Fragment key={inv.id}>
                              <tr className="hover:bg-slate-50/70">
                                <td className="py-3 px-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                  {inv.invoiceNumber}
                                </td>
                                <td className="py-3 px-3.5 text-slate-800">
                                  <p className="font-medium">{inv.planName}</p>
                                  {inv.paymentReference && (
                                    <p className="text-[11px] font-mono text-slate-500">
                                      Ref: {inv.paymentReference}
                                    </p>
                                  )}
                                </td>
                                <td className="py-3 px-3.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                  {formatIsoDatePt(inv.issueDate)} · {formatIsoDatePt(inv.dueDate)}
                                </td>
                                <td className="py-3 px-3.5 text-slate-700 whitespace-nowrap">
                                  {getPaymentMethodLabel(inv.paymentMethod)}
                                </td>
                                <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                  {formatMoney(inv.totalGross, inv.currency)}
                                </td>
                                <td className="py-3 px-3.5">
                                  <p
                                    className={`font-semibold whitespace-nowrap ${
                                      inv.status === 'anulada'
                                        ? 'text-slate-500'
                                        : inv.status === 'vencida'
                                          ? 'text-rose-700'
                                          : adhMeta.textColorClass
                                    }`}
                                  >
                                    {inv.status === 'anulada'
                                      ? 'Anulada'
                                      : inv.status === 'vencida'
                                        ? 'Vencida'
                                        : adhMeta.shortLabel}
                                  </p>
                                  <p className="text-[11px] text-slate-500 whitespace-nowrap">
                                    {canDownload ? 'PDF liberado' : 'Download bloqueado'}
                                  </p>
                                </td>
                                <td className="py-3 px-3.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    {needsProof && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setProofExpandedInvoiceId((prev) =>
                                            prev === inv.id ? null : inv.id
                                          )
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                                      >
                                        <Upload className="w-3.5 h-3.5" />
                                        {inv.paymentProofFileName ? 'Comprovativo' : 'Enviar Comprovativo'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setViewingInvoice(inv)}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                                        canDownload
                                          ? 'bg-slate-900 hover:bg-slate-800 text-white'
                                          : 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-100'
                                      }`}
                                    >
                                      {canDownload ? (
                                        <Download className="w-3.5 h-3.5" />
                                      ) : (
                                        <Lock className="w-3.5 h-3.5 text-amber-600" />
                                      )}
                                      {canDownload ? 'Baixar PDF' : 'Consultar'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {isProofExpanded && (
                                <tr className="bg-slate-50/90">
                                  <td colSpan={7} className="p-3.5">
                                    <ClientPaymentProofUploader
                                      invoice={inv}
                                      theme="light"
                                      onOpenInvoice={(target) => setViewingInvoice(target)}
                                    />
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Current Subscription Summary */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Plano Actual
                    </p>
                    <p className="font-display font-bold text-slate-900 text-base mt-1">
                      {currentPlanLabel}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{userEmail}</p>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Validade da Licença
                    </p>
                    <p className="font-mono font-semibold text-slate-900 text-sm mt-1">
                      {subscription?.expiresAt
                        ? `Até ${formatIsoDatePt(subscription.expiresAt)}`
                        : `${trialDays} dias de avaliação`}
                    </p>
                    <p
                      className={`text-xs font-medium mt-0.5 flex items-center gap-1 ${
                        daysLeft <= 0
                          ? 'text-rose-700'
                          : daysLeft <= 5
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      {expiryCountdownLabel}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Titular / Organização
                    </p>
                    <p className="font-semibold text-slate-900 text-sm mt-1 truncate">
                      {billingCompanyName || subscription?.companyName || userName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {subscription?.status === 'trial' || !subscription
                        ? `Período Grátis (${trialDays} dias)`
                        : subscription.status === 'active'
                          ? 'Subscrição Activa'
                          : isPlatformAdmin
                            ? 'Conta de Gestão'
                            : 'Aguarda Renovação'}
                    </p>
                  </div>
                </div>

                {/* Client Fiscal Billing Details & Payment Method Selector */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Dados Fiscais para Factura &amp; Método de Pagamento
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {billingCompanyName || userName} · NIF: {billingNif || 'A preencher'} · IVA
                        aplicável: {cfg.defaultVatRate ?? 14}%
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFiscalEditor((v) => !v)}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-800 self-start sm:self-center whitespace-nowrap"
                    >
                      {showFiscalEditor ? 'Ocultar dados fiscais' : 'Editar dados fiscais da factura'}
                    </button>
                  </div>

                  {showFiscalEditor && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Entidade / Empresa (Factura)
                        </label>
                        <input
                          type="text"
                          value={billingCompanyName}
                          onChange={(e) => setBillingCompanyName(e.target.value)}
                          placeholder="Nome legal da empresa"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          NIF do Cliente
                        </label>
                        <input
                          type="text"
                          value={billingNif}
                          onChange={(e) => setBillingNif(e.target.value)}
                          placeholder="Ex.: 5000123456"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Morada Fiscal
                        </label>
                        <input
                          type="text"
                          value={billingAddress}
                          onChange={(e) => setBillingAddress(e.target.value)}
                          placeholder="Rua, Município, Província"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs font-medium text-slate-600 mr-1">
                      Método pretendido:
                    </span>
                    {cfg.paypayEnabled && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('paypay')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          paymentMethod === 'paypay'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        PayPay AO
                      </button>
                    )}
                    {cfg.multicaixaEnabled && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('multicaixa_express')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          paymentMethod === 'multicaixa_express'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        Multicaixa Express
                      </button>
                    )}
                    {cfg.bankTransferEnabled && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('transferencia_iban')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          paymentMethod === 'transferencia_iban'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Landmark className="w-3.5 h-3.5" />
                        Transferência IBAN
                      </button>
                    )}
                  </div>
                </div>

                {checkoutError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{checkoutError}</span>
                  </div>
                )}

                {/* Active Order & Generated Invoice Box */}
                {activeOrder && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          {activeOrder.reusedExisting
                            ? `Pedido em Aberto Retomado (${getPaymentMethodLabel(activeOrder.method)})`
                            : `Pedido de Adesão & Factura Gerados (${getPaymentMethodLabel(activeOrder.method)})`}
                        </p>
                        <h3 className="font-display font-bold text-slate-900 text-base mt-0.5">
                          {activeOrder.plan.name} ·{' '}
                          {formatMoney(
                            liveActiveOrderInvoice?.totalGross ?? activeOrder.plan.priceAmount,
                            activeOrder.plan.currency
                          )}
                          {liveActiveOrderInvoice
                            ? ` (c/ IVA ${liveActiveOrderInvoice.taxRate}%)`
                            : ''}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2 self-start sm:self-center">
                        {liveActiveOrderInvoice && (
                          <button
                            type="button"
                            onClick={() => setViewingInvoice(liveActiveOrderInvoice)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                              canClientDownloadInvoice(liveActiveOrderInvoice)
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-slate-900 hover:bg-slate-800 text-white'
                            }`}
                          >
                            {canClientDownloadInvoice(liveActiveOrderInvoice) ? (
                              <Download className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                            {canClientDownloadInvoice(liveActiveOrderInvoice)
                              ? 'Baixar Factura (PDF)'
                              : 'Pré-visualizar Factura'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveOrder(null)}
                          className="text-xs font-medium text-slate-500 hover:text-slate-900"
                        >
                          Fechar
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="rounded-lg bg-white border border-emerald-200 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-slate-500">Referência de Pagamento</p>
                          <p className="font-mono font-bold text-emerald-700 mt-0.5 truncate">
                            {liveActiveOrderInvoice?.paymentReference || activeOrder.orderNo}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              'orderNo',
                              liveActiveOrderInvoice?.paymentReference || activeOrder.orderNo
                            )
                          }
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md shrink-0"
                          title="Copiar referência"
                        >
                          {copiedKey === 'orderNo' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {liveActiveOrderInvoice && (
                        <div className="rounded-lg bg-white border border-emerald-200 p-3">
                          <p className="text-slate-500">N.º da Factura</p>
                          <p className="font-mono font-bold text-slate-900 mt-0.5 truncate">
                            {liveActiveOrderInvoice.invoiceNumber}
                          </p>
                        </div>
                      )}

                      <div className="rounded-lg bg-white border border-emerald-200 p-3">
                        <p className="text-slate-500">Entidade Emitente</p>
                        <p className="font-semibold text-slate-900 mt-0.5 truncate">
                          {cfg.issuerCompanyName || cfg.paypayMerchantName || 'Lexylabora'}
                        </p>
                      </div>
                    </div>

                    {liveActiveOrderInvoice && (
                      <ClientPaymentProofUploader
                        invoice={liveActiveOrderInvoice}
                        theme="light"
                        onUploaded={(updatedFields) => {
                          setActiveOrder((prev) =>
                            prev && prev.invoice
                              ? {
                                  ...prev,
                                  orderNo: updatedFields.paymentReference || prev.orderNo,
                                  invoice: { ...prev.invoice, ...updatedFields },
                                }
                              : prev
                          );
                        }}
                        onOpenInvoice={(inv) => setViewingInvoice(inv)}
                      />
                    )}
                  </div>
                )}

                {/* Available Plans Grid */}
                <div className="space-y-3">
                  <div>
                    <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">
                      Planos Disponíveis para Mudança ou Renovação
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ao pagar qualquer plano, a factura oficial é gerada automaticamente com todos
                      os dados fiscais.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Standard Default Free Trial Plan */}
                    <div
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                        isOnFreeTrialPlan
                          ? 'border-emerald-500 bg-emerald-50/40'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-semibold text-slate-900 text-sm">
                              Plano Grátis ({trialDays} Dias)
                            </h4>
                            <p className="text-xs text-slate-500">Validade: {trialDays} dias</p>
                          </div>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                            {isOnFreeTrialPlan ? 'Actual' : 'Padrão'}
                          </span>
                        </div>
                        <div>
                          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                            0 Kz
                          </p>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                            Plano padrão inicial com acesso completo durante {trialDays} dias.
                          </p>
                        </div>
                      </div>
                      {isOnFreeTrialPlan && (
                        <p className="text-xs font-semibold text-emerald-700">
                          {expiryCountdownLabel}
                        </p>
                      )}
                    </div>

                    {activePlans.length === 0 ? (
                      <div className="md:col-span-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 flex flex-col items-center justify-center text-center space-y-1.5">
                        <Sparkles className="w-5 h-5 text-slate-400" />
                        <p className="text-sm font-semibold text-slate-800">
                          Sem planos pagos adicionais configurados
                        </p>
                        <p className="text-xs text-slate-500 max-w-md">
                          Os planos comerciais criados na consola de administração aparecerão aqui
                          para renovação ou mudança de plano.
                        </p>
                      </div>
                    ) : (
                      activePlans.map((plan) => {
                        const isCurrent =
                          Boolean(subscription?.planId && subscription.planId === plan.id) ||
                          (subscription?.planName || '').trim().toLowerCase() ===
                            plan.name.trim().toLowerCase();
                        const isSelected = selectedPlan?.id === plan.id;
                        return (
                          <div
                            key={plan.id}
                            onClick={() => setSelectedPlanId(plan.id)}
                            className={`rounded-xl border p-4 flex flex-col justify-between gap-4 cursor-pointer transition-all ${
                              plan.highlight || isSelected
                                ? 'border-blue-500 bg-blue-50/30'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div className="space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h4 className="font-semibold text-slate-900 text-sm">
                                    {plan.name}
                                  </h4>
                                  <p className="text-xs text-slate-500">
                                    Validade: {plan.durationDays} dia(s)
                                  </p>
                                </div>
                                {isCurrent ? (
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                                    Actual
                                  </span>
                                ) : plan.highlight ? (
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                                    Recomendado
                                  </span>
                                ) : null}
                              </div>

                              <div>
                                <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                                  {formatMoney(plan.priceAmount, plan.currency)}
                                </p>
                                {(cfg.defaultVatRate ?? 14) > 0 && (
                                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                    + IVA ({cfg.defaultVatRate ?? 14}%) na factura
                                  </p>
                                )}
                                {plan.description && (
                                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                    {plan.description}
                                  </p>
                                )}
                              </div>

                              {Array.isArray(plan.allowedMenus) &&
                                plan.allowedMenus.length > 0 && (
                                  <div className="pt-2.5 border-t border-slate-200 space-y-1">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                      Menus incluídos ({plan.allowedMenus.length})
                                    </p>
                                    <p className="text-xs text-slate-600 leading-relaxed">
                                      {plan.allowedMenus
                                        .map(
                                          (id) =>
                                            CLIENT_MENU_CATALOG.find((m) => m.id === id)?.label ||
                                            id
                                        )
                                        .join(', ')}
                                    </p>
                                  </div>
                                )}

                              <div className="pt-2.5 border-t border-slate-200 space-y-1">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                  IAs &amp; Assistente Lexxina
                                </p>
                                <p className="text-xs text-slate-600 leading-relaxed">
                                  {(() => {
                                    const engines = Array.isArray(plan.allowedAiEngines)
                                      ? plan.allowedAiEngines
                                      : PLAN_AI_ENGINE_IDS;
                                    const enginesText =
                                      engines.length > 0
                                        ? engines
                                            .map(
                                              (id) =>
                                                PLAN_AI_ENGINE_CATALOG.find((e) => e.id === id)
                                                  ?.label || id
                                            )
                                            .join(', ')
                                        : 'Modelo Manual (sem IA)';
                                    const lexinaOn =
                                      typeof plan.allowLexinaChatbot === 'boolean'
                                        ? plan.allowLexinaChatbot
                                        : true;
                                    return `${enginesText} · Chatbot Lexxina: ${
                                      lexinaOn ? 'Incluído' : 'Não incluído'
                                    }`;
                                  })()}
                                </p>
                              </div>

                              {plan.features.length > 0 && (
                                <ul className="space-y-1.5 pt-2.5 border-t border-slate-200 text-xs text-slate-700">
                                  {plan.features.map((feat, idx) => (
                                    <li key={idx} className="flex items-start gap-2">
                                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                      <span>{feat}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <div className="space-y-2">
                              <button
                                type="button"
                                disabled={payingPlanId !== null}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePayAndGenerateInvoice(plan);
                                }}
                                className={`w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                                  plan.highlight
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                                } disabled:opacity-50`}
                              >
                                {payingPlanId === plan.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Receipt className="w-3.5 h-3.5" />
                                )}
                                {isCurrent
                                  ? 'Renovar & Gerar Factura'
                                  : 'Pagar & Gerar Factura'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Direct Payment Methods & Support */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <h4 className="font-semibold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-blue-600" />
                      Dados de Pagamento Directo
                    </h4>

                    {cfg.paypayEnabled && (cfg.paypayPhone || cfg.paypayMerchantId) && (
                      <div className="rounded-lg bg-white border border-slate-200 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                            <Smartphone className="w-3.5 h-3.5" />
                            PayPay AO ({cfg.paypayMerchantName || 'Comerciante'})
                          </p>
                          <p className="text-xs sm:text-sm font-mono font-semibold text-slate-900 mt-0.5 truncate">
                            {cfg.paypayPhone || cfg.paypayMerchantId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('paypay', cfg.paypayPhone || cfg.paypayMerchantId)}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded inline-flex items-center gap-1 shrink-0"
                        >
                          {copiedKey === 'paypay' ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedKey === 'paypay' ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    )}

                    {cfg.multicaixaEnabled && cfg.multicaixaPhone && (
                      <div className="rounded-lg bg-white border border-slate-200 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] text-slate-500">Multicaixa Express</p>
                          <p className="text-xs sm:text-sm font-mono font-semibold text-slate-900 mt-0.5">
                            {cfg.multicaixaPhone}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('mcx', cfg.multicaixaPhone)}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded inline-flex items-center gap-1 shrink-0"
                        >
                          {copiedKey === 'mcx' ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedKey === 'mcx' ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    )}

                    {cfg.bankTransferEnabled && cfg.bankIban && (
                      <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] text-slate-500">
                            IBAN · {cfg.bankName || 'Transferência'}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleCopy('iban', cfg.bankIban)}
                            className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded inline-flex items-center gap-1"
                          >
                            {copiedKey === 'iban' ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedKey === 'iban' ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                        <p className="text-xs font-mono font-semibold text-slate-900 break-all">
                          {cfg.bankIban}
                        </p>
                        {cfg.bankAccountHolder && (
                          <p className="text-[11px] text-slate-500">
                            Titular: {cfg.bankAccountHolder}
                          </p>
                        )}
                      </div>
                    )}

                    {cfg.paymentInstructions && (
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {cfg.paymentInstructions}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-2.5">
                      <h4 className="font-semibold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-2">
                        <Mail className="w-4 h-4 text-blue-600" />
                        Activação &amp; Comprovativo
                      </h4>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Após efectuar o pagamento via PayPay AO, Multicaixa Express ou Transferência
                        Bancária, envie o comprovativo juntamente com o número da factura gerada.
                      </p>
                      {cfg.supportPhone && (
                        <div className="flex items-center gap-2 text-xs text-slate-700 font-mono bg-white border border-slate-200 rounded-lg px-3 py-2">
                          <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{cfg.supportPhone}</span>
                        </div>
                      )}
                    </div>

                    {cfg.supportEmail && (
                      <a
                        href={`mailto:${cfg.supportEmail}?subject=${encodeURIComponent(
                          `Comprovativo de Plano Lexylabora — ${selectedPlan ? selectedPlan.name : currentPlanLabel} — ${userEmail}`
                        )}&body=${encodeURIComponent(
                          `Olá equipa Lexylabora,\n\nSegue comprovativo de pagamento para actualização/renovação do meu plano.\n\nConta: ${userEmail}\nNome/Empresa: ${billingCompanyName || userName}\nNIF: ${billingNif || 'N/A'}\nPlano pretendido: ${
                            selectedPlan
                              ? `${selectedPlan.name} (${formatMoney(selectedPlan.priceAmount, selectedPlan.currency)})`
                              : currentPlanLabel
                          }\n\nCom os melhores cumprimentos.`
                        )}`}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Enviar Comprovativo ({cfg.supportEmail})
                      </a>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <ClientInvoiceSheetModal
        open={Boolean(liveViewingInvoice)}
        onClose={() => setViewingInvoice(null)}
        invoice={liveViewingInvoice}
        billingConfig={cfg}
        onRequestUploadProof={openInvoiceForProofUpload}
      />
    </>
  );
}
