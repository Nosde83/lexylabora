import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  clampNum,
  clampStr,
  safeEmailKey,
  type AdhesionOrderStatus,
  type AdminInvoice,
  type AdminInvoiceItem,
  type PaymentMethodKind,
  type PlatformBillingPublicConfig,
  type SubscriptionPlan,
} from '../types';
import { addDaysToIso, todayLocalIso } from './adminApi';
import { prepareSafeUploadAttachment } from './workerCrypto';

export interface ClientCheckoutInvoiceInput {
  userEmail: string;
  userName: string;
  companyName: string;
  clientNif: string;
  clientAddress: string;
  plan: SubscriptionPlan;
  paymentMethod: PaymentMethodKind;
  paymentReference: string;
  billingConfig: PlatformBillingPublicConfig;
}

export interface SubmitPaymentProofInput {
  invoiceId: string;
  file: File;
  paymentReference?: string;
  note?: string;
}

export interface SubmitPaymentProofResult {
  paymentProofDataUrl: string;
  paymentProofFileName: string;
  paymentProofMime: string;
  paymentProofNote: string;
  paymentProofSubmittedAtIso: string;
  paymentReference: string;
  adhesionStatus: 'comprovativo_enviado';
}

/**
 * Single source of truth determining whether the client is allowed to download/print
 * the PDF of an invoice.
 *
 * For client checkout ("Pagar e Gerar Factura") invoices:
 *   Download is STRICTLY locked until the supplier validates the payment proof,
 *   approves access to the paid plan (`status === 'paga'` & `adhesionStatus === 'aprovado'`),
 *   and explicitly releases the invoice download (`downloadUnlocked === true`).
 */
export function canClientDownloadInvoice(invoice: AdminInvoice | null | undefined): boolean {
  if (!invoice) return false;
  if (invoice.documentType === 'NC') return true;
  if (invoice.origin === 'client_checkout') {
    return (
      invoice.downloadUnlocked === true &&
      invoice.status === 'paga' &&
      invoice.adhesionStatus === 'aprovado'
    );
  }
  if (typeof invoice.downloadUnlocked === 'boolean') {
    return invoice.downloadUnlocked === true;
  }
  return true;
}

export function isClientAdhesionOrder(invoice: AdminInvoice | null | undefined): boolean {
  if (!invoice || invoice.documentType === 'NC') return false;
  return invoice.origin === 'client_checkout' || Boolean(invoice.adhesionStatus);
}

export function getAdhesionOrderStatus(invoice: AdminInvoice): AdhesionOrderStatus {
  if (invoice.adhesionStatus) return invoice.adhesionStatus;
  if (invoice.status === 'paga') return 'aprovado';
  if (invoice.paymentProofDataUrl) return 'comprovativo_enviado';
  return 'aguardando_comprovativo';
}

export function getAdhesionStatusMeta(invoice: AdminInvoice): {
  status: AdhesionOrderStatus;
  label: string;
  shortLabel: string;
  description: string;
  textColorClass: string;
  surfaceClass: string;
  step: 1 | 2 | 3;
} {
  const status = getAdhesionOrderStatus(invoice);
  if (invoice.status === 'anulada') {
    return {
      status,
      label: 'Pedido / Factura Anulado',
      shortLabel: 'Anulada',
      description: 'Este pedido de adesão foi anulado pelo fornecedor.',
      textColorClass: 'text-slate-500',
      surfaceClass: 'bg-slate-100 border-slate-200 text-slate-700',
      step: 1,
    };
  }
  if (status === 'aprovado' || invoice.status === 'paga') {
    const unlocked = canClientDownloadInvoice(invoice);
    return {
      status: 'aprovado',
      label: unlocked
        ? 'Plano Aprovado · Download Liberado'
        : 'Plano Aprovado · Aguarda Liberação do PDF',
      shortLabel: unlocked ? 'Aprovado · PDF Liberado' : 'Plano Aprovado',
      description: unlocked
        ? 'Pagamento validado, acesso ao plano pago activo e factura oficial disponível para download.'
        : 'O acesso ao plano foi aprovado. Assim que o fornecedor liberar o download da factura, o PDF ficará disponível.',
      textColorClass: unlocked ? 'text-emerald-700' : 'text-blue-700',
      surfaceClass: unlocked
        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
        : 'bg-blue-50 border-blue-200 text-blue-900',
      step: 3,
    };
  }
  if (status === 'rejeitado') {
    return {
      status: 'rejeitado',
      label: 'Comprovativo Rejeitado · Reenviar',
      shortLabel: 'Comprovativo Rejeitado',
      description:
        invoice.rejectionReason ||
        'O fornecedor solicitou o reenvio de um comprovativo legível e correspondente ao valor da factura.',
      textColorClass: 'text-rose-700',
      surfaceClass: 'bg-rose-50 border-rose-200 text-rose-900',
      step: 2,
    };
  }
  if (status === 'comprovativo_enviado') {
    return {
      status: 'comprovativo_enviado',
      label: 'Comprovativo Enviado · Em Validação',
      shortLabel: 'Comprovativo Enviado',
      description:
        'Comprovativo recebido. Aguarde a confirmação do fornecedor para activação do plano pago e liberação do download da factura.',
      textColorClass: 'text-blue-700',
      surfaceClass: 'bg-blue-50 border-blue-200 text-blue-900',
      step: 2,
    };
  }
  return {
    status: 'aguardando_comprovativo',
    label: 'Factura Gerada · Aguarda Comprovativo',
    shortLabel: 'Aguarda Comprovativo',
    description:
      'Efectue o pagamento e carregue o comprovativo abaixo. O download da factura será liberado após aprovação do fornecedor.',
    textColorClass: 'text-amber-700',
    surfaceClass: 'bg-amber-50 border-amber-200 text-amber-900',
    step: 1,
  };
}

/**
 * Finds an existing active (unapproved, non-annulled) checkout order for the same plan
 * to prevent accidental duplicate invoices when the client clicks "Pagar e Gerar Factura" repeatedly.
 */
export function findExistingPendingOrderForPlan(
  invoices: AdminInvoice[],
  planId: string
): AdminInvoice | null {
  if (!planId) return null;
  return (
    invoices.find(
      (inv) =>
        inv.documentType !== 'NC' &&
        inv.origin === 'client_checkout' &&
        inv.planId === planId &&
        inv.status === 'emitida' &&
        inv.adhesionStatus !== 'aprovado'
    ) || null
  );
}

export function generateClientInvoiceNumber(seriesRaw: string): {
  series: string;
  invoiceNumber: string;
} {
  const year = new Date().getFullYear();
  const series = clampStr(seriesRaw, 24) || `FT ${year}`;
  const now = new Date();
  const suffix = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(
    2,
    '0'
  )}${String(Math.floor(100 + Math.random() * 900))}`;
  const invoiceNumber = clampStr(`${series}/${suffix}`, 40);
  return { series, invoiceNumber };
}

export function generateLocalPaymentReference(
  method: PaymentMethodKind,
  planName: string
): string {
  const prefix =
    method === 'paypay'
      ? 'PP'
      : method === 'multicaixa_express'
        ? 'MCX'
        : method === 'transferencia_iban'
          ? 'IBAN'
          : 'REF';
  const slug = planName
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  return clampStr(`${prefix}-${slug || 'LEX'}-${stamp}`, 120);
}

/**
 * Persists a complete client-issued checkout invoice + adhesion order in `adminInvoices`
 * with `downloadUnlocked: false` (strictly matching `isValidAdminInvoice` and client create rules).
 */
export async function createClientCheckoutInvoice(
  input: ClientCheckoutInvoiceInput
): Promise<AdminInvoice> {
  const cleanEmail = clampStr(input.userEmail, 120).toLowerCase();
  const clientKey = safeEmailKey(cleanEmail);
  const issueDate = todayLocalIso();
  const dueDate = addDaysToIso(issueDate, 5);
  const { series, invoiceNumber } = generateClientInvoiceNumber(
    input.billingConfig.invoiceSeries || `FT ${new Date().getFullYear()}`
  );

  const unitPrice = clampNum(input.plan.priceAmount, 0, 999999999, 0);
  const taxRate = clampNum(input.billingConfig.defaultVatRate ?? 14, 0, 50, 14);
  const subtotal = Math.round(unitPrice * 100) / 100;
  const discountTotal = 0;
  const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100;
  const withholdingRate = 0;
  const withholdingAmount = 0;
  const totalGross = Math.round((subtotal + taxAmount) * 100) / 100;
  const totalNetReceivable = totalGross;
  const planDurationDays = Math.max(1, Math.min(3650, Math.round(input.plan.durationDays || 30)));

  const item: AdminInvoiceItem = {
    id: 'item_1',
    description: clampStr(
      `Subscrição Lexylabora — ${input.plan.name} (${planDurationDays} dia(s))`,
      200
    ),
    quantity: 1,
    unitPrice,
    discountPercent: 0,
  };

  const issuerName =
    clampStr(input.billingConfig.issuerCompanyName, 160) || 'Multimetas, Lda. — Lexylabora';
  const issuerNif = clampStr(input.billingConfig.issuerNif, 40) || '5000000000';
  const issuerAddress =
    clampStr(input.billingConfig.issuerAddress, 240) || 'Luanda, República de Angola';
  const issuerIban = clampStr(input.billingConfig.bankIban, 60);

  const clientName = clampStr(input.userName, 160) || cleanEmail;
  const companyName = clampStr(input.companyName, 160) || clientName;
  const clientNif = clampStr(input.clientNif, 40);
  const clientAddress = clampStr(input.clientAddress, 240);
  const paymentReference =
    clampStr(input.paymentReference, 120) ||
    generateLocalPaymentReference(input.paymentMethod, input.plan.name);

  const payload = {
    invoiceNumber,
    series,
    documentType: 'FT' as const,
    clientKey,
    clientEmail: cleanEmail,
    clientName,
    companyName,
    clientNif,
    clientAddress,
    planId: clampStr(input.plan.id, 128),
    planName: clampStr(input.plan.name, 120) || 'Subscrição Lexylabora',
    planDurationDays,
    issueDate,
    dueDate,
    currency: input.plan.currency,
    items: [item],
    subtotal,
    discountTotal,
    taxRate,
    taxAmount,
    withholdingRate,
    withholdingAmount,
    totalGross,
    totalNetReceivable,
    paymentMethod: input.paymentMethod,
    status: 'emitida' as const,
    paidAtIso: '',
    paymentReference,
    linkedTransactionId: '',
    notes: clampStr(
      `Factura gerada automaticamente no pedido de adesão ao plano ${input.plan.name} (${planDurationDays} dias). Referência: ${paymentReference}. O download oficial será liberado após validação do comprovativo e aprovação do plano pelo fornecedor.`,
      1000
    ),
    issuerName,
    issuerNif,
    issuerAddress,
    issuerIban,
    origin: 'client_checkout' as const,
    adhesionStatus: 'aguardando_comprovativo' as const,
    paymentProofDataUrl: '',
    paymentProofFileName: '',
    paymentProofMime: '',
    paymentProofNote: '',
    paymentProofSubmittedAtIso: '',
    downloadUnlocked: false,
    downloadUnlockedAtIso: '',
    downloadUnlockedByEmail: '',
    planApprovedAtIso: '',
    planApprovedByEmail: '',
    rejectionReason: '',
    createdByEmail: cleanEmail,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, 'adminInvoices'), payload);

  return {
    id: docRef.id,
    ...payload,
  };
}

/**
 * Validates and uploads a client's payment proof (PDF/PNG/JPG/WebP) directly onto their
 * pending adhesion invoice so the supplier can inspect it in the Backoffice and approve the plan.
 */
export async function submitClientInvoicePaymentProof(
  input: SubmitPaymentProofInput
): Promise<SubmitPaymentProofResult> {
  const prepared = await prepareSafeUploadAttachment(input.file);
  const nowIso = new Date().toISOString();
  const cleanNote = clampStr(input.note || '', 500);
  const cleanRef = clampStr(input.paymentReference || '', 120);

  const patch: Record<string, unknown> = {
    paymentProofDataUrl: prepared.dataUrl,
    paymentProofFileName: clampStr(prepared.fileName, 160),
    paymentProofMime: prepared.mimeType,
    paymentProofNote: cleanNote,
    paymentProofSubmittedAtIso: nowIso,
    adhesionStatus: 'comprovativo_enviado',
    rejectionReason: '',
    updatedAt: serverTimestamp(),
  };

  if (cleanRef) {
    patch.paymentReference = cleanRef;
  }

  await updateDoc(doc(db, 'adminInvoices', input.invoiceId), patch);

  return {
    paymentProofDataUrl: prepared.dataUrl,
    paymentProofFileName: clampStr(prepared.fileName, 160),
    paymentProofMime: prepared.mimeType,
    paymentProofNote: cleanNote,
    paymentProofSubmittedAtIso: nowIso,
    paymentReference: cleanRef,
    adhesionStatus: 'comprovativo_enviado',
  };
}
