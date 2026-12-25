import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  CreditCard,
  Download,
  FileText,
  Landmark,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Phone,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Upload,
} from 'lucide-react';
import type {
  AdminInvoice,
  ClientSubscription,
  CompanySettings,
  PaymentMethodKind,
  PlatformBillingPublicConfig,
  SubscriptionPlan,
} from '../types';
import {
  createPayPayPaymentSession,
  defaultBillingPublicConfig,
  formatIsoDatePt,
  formatMoney,
  getPaymentMethodLabel,
} from '../utils/adminApi';
import {
  canClientDownloadInvoice,
  createClientCheckoutInvoice,
  findExistingPendingOrderForPlan,
  generateLocalPaymentReference,
  getAdhesionStatusMeta,
} from '../utils/clientInvoiceHelper';
import { LEXLABORA_LOGO_URL } from '../utils/notificationEngine';
import { ClientInvoiceSheetModal } from './ClientInvoiceSheetModal';
import { ClientPaymentProofUploader } from './ClientPaymentProofUploader';

interface SubscriptionBlockedGateProps {
  userEmail: string;
  userName: string;
  subscription: ClientSubscription;
  billingConfig: PlatformBillingPublicConfig | null;
  plans: SubscriptionPlan[];
  company?: CompanySettings | null;
  clientInvoices?: AdminInvoice[];
  reason: string;
  onSignOut: () => void;
  onRefresh: () => void;
  onOpenSupport?: () => void;
  unreadSupportCount?: number;
}

export function SubscriptionBlockedGate({
  userEmail,
  userName,
  subscription,
  billingConfig,
  plans,
  company,
  clientInvoices = [],
  reason,
  onSignOut,
  onRefresh,
  onOpenSupport,
  unreadSupportCount = 0,
}: SubscriptionBlockedGateProps) {
  const cfg = billingConfig || defaultBillingPublicConfig();
  const activePlans = plans.filter((p) => p.active);
  const [payingPlanId, setPayingPlanId] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKind>(
    cfg.paypayEnabled
      ? 'paypay'
      : cfg.multicaixaEnabled
        ? 'multicaixa_express'
        : 'transferencia_iban'
  );
  const [clientNif, setClientNif] = useState(company?.nif || '');
  const [activeOrder, setActiveOrder] = useState<{
    plan: SubscriptionPlan;
    orderNo: string;
    method: PaymentMethodKind;
    invoice: AdminInvoice | null;
    reusedExisting?: boolean;
  } | null>(null);
  const [viewingInvoice, setViewingInvoice] = useState<AdminInvoice | null>(null);
  const [expandedProofId, setExpandedProofId] = useState<string | null>(null);

  const handleCopy = (label: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(label);
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleStartPayment = async (plan: SubscriptionPlan) => {
    setPayingPlanId(plan.id);
    setCheckoutError(null);
    try {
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
          // Proceed cleanly with local payment reference & invoice creation
        }
      }

      let generatedInvoice: AdminInvoice | null = null;
      try {
        generatedInvoice = await createClientCheckoutInvoice({
          userEmail,
          userName,
          companyName: company?.companyName || subscription.companyName || userName,
          clientNif: clientNif || company?.nif || '',
          clientAddress: [company?.address, company?.city].filter(Boolean).join(', '),
          plan,
          paymentMethod,
          paymentReference: paymentRef,
          billingConfig: cfg,
        });
      } catch (invErr: unknown) {
        setCheckoutError(
          invErr instanceof Error
            ? `Pedido gerado (${paymentRef}), mas não foi possível emitir a factura automaticamente: ${invErr.message}`
            : `Pedido gerado (${paymentRef}), mas ocorreu um erro ao emitir a factura.`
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

  const isManuallyBlocked = subscription.status === 'blocked';
  const sortedInvoices = [...clientInvoices].sort((a, b) =>
    (b.issueDate || '').localeCompare(a.issueDate || '')
  );
  const liveActiveOrderInvoice = activeOrder?.invoice
    ? clientInvoices.find((i) => i.id === activeOrder.invoice?.id) || activeOrder.invoice
    : null;
  const liveViewingInvoice = viewingInvoice
    ? clientInvoices.find((i) => i.id === viewingInvoice.id) || viewingInvoice
    : null;

  return (
    <>
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
        {/* Top Bar */}
        <header className="border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-sm">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl overflow-hidden bg-white p-0.5 flex items-center justify-center shrink-0">
                <img
                  src={LEXLABORA_LOGO_URL}
                  alt="Lexylabora"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <p className="font-display font-bold text-white text-sm tracking-tight">
                  Lexylabora
                </p>
                <p className="text-[11px] text-slate-400">Gestão de Subscrição e Acesso</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Verificar Estado
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Terminar Sessão
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
          {/* Status Banner */}
          <section className="rounded-2xl border border-rose-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950/30 p-6 sm:p-8 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-start gap-5">
              <div className="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                {isManuallyBlocked ? (
                  <ShieldAlert className="w-6 h-6 text-rose-400" />
                ) : (
                  <Lock className="w-6 h-6 text-rose-400" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-400">
                  {isManuallyBlocked ? 'Acesso Suspenso' : 'Período de Subscrição Expirado'}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {isManuallyBlocked
                    ? 'A sua conta encontra-se temporariamente bloqueada'
                    : 'Renove o seu plano para continuar a utilizar a Lexylabora'}
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                  {reason} Todos os seus trabalhadores, documentos, advertências, processos
                  disciplinares e cálculos de fecho de contas permanecem guardados em total
                  segurança e ficarão disponíveis assim que o acesso for renovado.
                </p>

                <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 px-3.5 py-2.5">
                    <p className="text-slate-400">Conta</p>
                    <p className="font-semibold text-white truncate mt-0.5">{userName}</p>
                    <p className="text-slate-400 truncate">{userEmail}</p>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 px-3.5 py-2.5">
                    <p className="text-slate-400">Último Plano</p>
                    <p className="font-semibold text-white truncate mt-0.5">
                      {subscription.planName || 'Experimental'}
                    </p>
                    <p className="text-slate-400">
                      {subscription.companyName || 'Organização registada'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 px-3.5 py-2.5">
                    <p className="text-slate-400">Data de Expiração</p>
                    <p className="font-semibold text-rose-300 font-mono tabular-nums mt-0.5">
                      {formatIsoDatePt(subscription.expiresAt)}
                    </p>
                    <p className="text-slate-400">
                      Estado: {isManuallyBlocked ? 'Bloqueado' : 'Expirado'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {checkoutError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

          {activeOrder && (
            <section className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    {activeOrder.reusedExisting
                      ? `Pedido em Aberto Retomado (${getPaymentMethodLabel(activeOrder.method)})`
                      : `Pedido de Adesão & Factura Emitidos (${getPaymentMethodLabel(activeOrder.method)})`}
                  </p>
                  <h2 className="font-display text-lg font-bold text-white mt-0.5">
                    {activeOrder.plan.name} ·{' '}
                    {formatMoney(
                      liveActiveOrderInvoice?.totalGross ?? activeOrder.plan.priceAmount,
                      activeOrder.plan.currency
                    )}
                  </h2>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-center">
                  {liveActiveOrderInvoice && (
                    <button
                      type="button"
                      onClick={() => setViewingInvoice(liveActiveOrderInvoice)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                        canClientDownloadInvoice(liveActiveOrderInvoice)
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                      }`}
                    >
                      {canClientDownloadInvoice(liveActiveOrderInvoice) ? (
                        <Download className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {canClientDownloadInvoice(liveActiveOrderInvoice)
                        ? 'Baixar Factura (PDF)'
                        : 'Pré-visualizar Factura'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveOrder(null)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Fechar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-slate-400">Referência de Pagamento</p>
                    <p className="font-mono font-bold text-emerald-300 mt-0.5 truncate">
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
                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === 'orderNo' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {liveActiveOrderInvoice && (
                  <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
                    <p className="text-slate-400">Factura N.º</p>
                    <p className="font-mono font-bold text-white mt-0.5 truncate">
                      {liveActiveOrderInvoice.invoiceNumber}
                    </p>
                  </div>
                )}

                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
                  <p className="text-slate-400">Emitente</p>
                  <p className="font-semibold text-white mt-0.5 truncate">
                    {cfg.issuerCompanyName || cfg.paypayMerchantName || 'Lexylabora'}
                  </p>
                </div>
              </div>

              {liveActiveOrderInvoice && (
                <ClientPaymentProofUploader
                  invoice={liveActiveOrderInvoice}
                  theme="dark"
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
            </section>
          )}

          {/* Available Subscription Plans */}
          {activePlans.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Planos de Renovação Disponíveis
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Escolha o método e o plano pretendido — a factura oficial completa é emitida na
                    hora.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={clientNif}
                    onChange={(e) => setClientNif(e.target.value)}
                    placeholder="NIF para factura (opcional)"
                    className="px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 w-44"
                  />
                  {cfg.paypayEnabled && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('paypay')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                        paymentMethod === 'paypay'
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      PayPay
                    </button>
                  )}
                  {cfg.multicaixaEnabled && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('multicaixa_express')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                        paymentMethod === 'multicaixa_express'
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      MCX
                    </button>
                  )}
                  {cfg.bankTransferEnabled && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('transferencia_iban')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                        paymentMethod === 'transferencia_iban'
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      <Landmark className="w-3.5 h-3.5" />
                      IBAN
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {activePlans.map((plan) => (
                  <div
                    key={plan.id}
                    className={`rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                      plan.highlight
                        ? 'border-blue-500/60 bg-slate-900 shadow-lg shadow-blue-950/40'
                        : 'border-slate-800 bg-slate-900/70'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-white text-base">{plan.name}</h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Validade: {plan.durationDays} dia(s)
                          </p>
                        </div>
                        {plan.highlight && (
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-300">
                            Recomendado
                          </span>
                        )}
                      </div>

                      <div className="pt-1">
                        <p className="text-2xl font-bold text-white font-mono tabular-nums">
                          {formatMoney(plan.priceAmount, plan.currency)}
                        </p>
                        {plan.description && (
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            {plan.description}
                          </p>
                        )}
                      </div>

                      {plan.features.length > 0 && (
                        <ul className="space-y-1.5 pt-2 border-t border-slate-800 text-xs text-slate-300">
                          {plan.features.map((feat, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={payingPlanId !== null}
                      onClick={() => handleStartPayment(plan)}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        plan.highlight
                          ? 'bg-blue-600 hover:bg-blue-500 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                      } disabled:opacity-50`}
                    >
                      {payingPlanId === plan.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Receipt className="w-4 h-4" />
                      )}
                      Pagar &amp; Gerar Factura
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Client Recent Invoices */}
          {sortedInvoices.length > 0 && (
            <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
              <h3 className="font-semibold text-white text-sm flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-400" />
                Minhas Facturas ({sortedInvoices.length})
              </h3>
              <div className="divide-y divide-slate-800">
                {sortedInvoices.slice(0, 6).map((inv) => {
                  const canDownload = canClientDownloadInvoice(inv);
                  const adhMeta = getAdhesionStatusMeta(inv);
                  const needsProof =
                    inv.documentType !== 'NC' &&
                    inv.status === 'emitida' &&
                    adhMeta.status !== 'aprovado';
                  const isExpanded = expandedProofId === inv.id;

                  return (
                    <div key={inv.id} className="py-3 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <span className="font-mono font-semibold text-white">
                            {inv.invoiceNumber}
                          </span>{' '}
                          <span className="text-slate-400">
                            · {inv.planName} · {formatIsoDatePt(inv.issueDate)}
                          </span>
                          <p className="text-[11px] text-slate-400 mt-0.5">{adhMeta.shortLabel}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums font-semibold text-white mr-1">
                            {formatMoney(inv.totalGross, inv.currency)}
                          </span>
                          {needsProof && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedProofId((prev) => (prev === inv.id ? null : inv.id))
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-md whitespace-nowrap"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              {inv.paymentProofFileName ? 'Comprovativo' : 'Enviar Comprovativo'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingInvoice(inv)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md whitespace-nowrap font-semibold ${
                              canDownload
                                ? 'bg-blue-600 hover:bg-blue-500 text-white'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {canDownload ? (
                              <Download className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-amber-400" />
                            )}
                            {canDownload ? 'Baixar PDF' : 'Consultar'}
                          </button>
                        </div>
                      </div>
                      {isExpanded && (
                        <ClientPaymentProofUploader
                          invoice={inv}
                          theme="dark"
                          onOpenInvoice={(target) => setViewingInvoice(target)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Local Payment Methods & Support */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3.5">
              <h3 className="font-semibold text-white text-sm flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-400" />
                Pagamento por PayPay AO, Multicaixa Express ou IBAN
              </h3>

              {cfg.paypayEnabled && (cfg.paypayPhone || cfg.paypayMerchantId) && (
                <div className="rounded-lg bg-slate-950/70 border border-emerald-500/30 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                      PayPay AO ({cfg.paypayMerchantName || 'Comerciante'})
                    </p>
                    <p className="text-sm font-mono font-semibold text-white mt-0.5">
                      {cfg.paypayPhone || cfg.paypayMerchantId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('paypay', cfg.paypayPhone || cfg.paypayMerchantId)}
                    className="px-2.5 py-1.5 text-xs text-slate-300 hover:text-white bg-slate-800 rounded-md inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === 'paypay' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'paypay' ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              )}

              {cfg.multicaixaEnabled && cfg.multicaixaPhone && (
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                      Multicaixa Express (Telefone)
                    </p>
                    <p className="text-sm font-mono font-semibold text-white mt-0.5">
                      {cfg.multicaixaPhone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('mcx', cfg.multicaixaPhone)}
                    className="px-2.5 py-1.5 text-xs text-slate-300 hover:text-white bg-slate-800 rounded-md inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === 'mcx' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'mcx' ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              )}

              {cfg.bankTransferEnabled && cfg.bankIban && (
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-400">
                      Transferência Bancária · {cfg.bankName || 'Banco'}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopy('iban', cfg.bankIban)}
                      className="px-2 py-1 text-[11px] text-slate-300 hover:text-white bg-slate-800 rounded inline-flex items-center gap-1"
                    >
                      {copiedKey === 'iban' ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedKey === 'iban' ? 'Copiado' : 'Copiar IBAN'}
                    </button>
                  </div>
                  <p className="text-xs sm:text-sm font-mono font-semibold text-white break-all">
                    {cfg.bankIban}
                  </p>
                  {cfg.bankAccountHolder && (
                    <p className="text-[11px] text-slate-400">Titular: {cfg.bankAccountHolder}</p>
                  )}
                </div>
              )}

              {cfg.paymentInstructions && (
                <p className="text-xs text-slate-400 leading-relaxed">{cfg.paymentInstructions}</p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3.5">
              <h3 className="font-semibold text-white text-sm flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-400" />
                Suporte &amp; Activação Rápida
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Envie o comprovativo de pagamento ou solicite extensão do período da sua licença à
                equipa comercial da Lexylabora.
              </p>
              <div className="space-y-2 text-xs">
                {onOpenSupport && (
                  <button
                    type="button"
                    onClick={onOpenSupport}
                    className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <LifeBuoy className="w-4 h-4 shrink-0" />
                      Abrir / Acompanhar Ticket de Suporte
                    </span>
                    {unreadSupportCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-white text-blue-700 rounded-md">
                        {unreadSupportCount}
                      </span>
                    )}
                  </button>
                )}
                {cfg.supportEmail && (
                  <a
                    href={`mailto:${cfg.supportEmail}?subject=${encodeURIComponent(
                      `Renovação Lexylabora — ${userEmail}`
                    )}`}
                    className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-slate-950/70 border border-slate-800 hover:border-blue-500/50 text-slate-200 transition-colors"
                  >
                    <Mail className="w-4 h-4 text-blue-400 shrink-0" />
                    <span className="truncate">{cfg.supportEmail}</span>
                  </a>
                )}
                {cfg.supportPhone && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-200">
                    <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="font-mono">{cfg.supportPhone}</span>
                  </div>
                )}
              </div>
            </div>
          </section>
        </main>
      </div>

      <ClientInvoiceSheetModal
        open={Boolean(liveViewingInvoice)}
        onClose={() => setViewingInvoice(null)}
        invoice={liveViewingInvoice}
        billingConfig={cfg}
        onRequestUploadProof={(inv) => setExpandedProofId(inv.id)}
      />
    </>
  );
}
