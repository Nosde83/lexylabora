import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  Lock,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import type { AdminInvoice, PlatformBillingPublicConfig } from '../types';
import {
  formatIsoDatePt,
  formatMoney,
  getPaymentMethodLabel,
} from '../utils/adminApi';
import {
  canClientDownloadInvoice,
  getAdhesionStatusMeta,
  isClientAdhesionOrder,
} from '../utils/clientInvoiceHelper';
import { LEXLABORA_LOGO_URL } from '../utils/notificationEngine';

interface ClientInvoiceSheetModalProps {
  open: boolean;
  onClose: () => void;
  invoice: AdminInvoice | null;
  billingConfig: PlatformBillingPublicConfig;
  allowSupplierOverride?: boolean;
  onRequestUploadProof?: (invoice: AdminInvoice) => void;
}

function getInvoiceStatusLabel(status: AdminInvoice['status']): {
  label: string;
  colorClass: string;
} {
  switch (status) {
    case 'paga':
      return {
        label: 'PAGA / LIQUIDADA',
        colorClass: 'text-emerald-700',
      };
    case 'vencida':
      return {
        label: 'VENCIDA',
        colorClass: 'text-rose-700',
      };
    case 'anulada':
      return {
        label: 'ANULADA',
        colorClass: 'text-slate-500',
      };
    default:
      return {
        label: 'EMITIDA · AGUARDANDO PAGAMENTO',
        colorClass: 'text-amber-700',
      };
  }
}

export function ClientInvoiceSheetModal({
  open,
  onClose,
  invoice,
  billingConfig,
  allowSupplierOverride = false,
  onRequestUploadProof,
}: ClientInvoiceSheetModalProps) {
  const [exportingPdf, setExportingPdf] = useState(false);

  if (!open || !invoice) return null;

  const isCreditNote = invoice.documentType === 'NC';
  const docLabel = isCreditNote ? 'NOTA DE CRÉDITO' : 'FACTURA';
  const statusMeta = getInvoiceStatusLabel(invoice.status);
  const downloadAllowed = allowSupplierOverride || canClientDownloadInvoice(invoice);
  const adhesionOrder = isClientAdhesionOrder(invoice);
  const adhesionMeta = getAdhesionStatusMeta(invoice);
  const canUploadProof =
    !allowSupplierOverride &&
    !isCreditNote &&
    invoice.status === 'emitida' &&
    adhesionMeta.status !== 'aprovado' &&
    Boolean(onRequestUploadProof);

  const issuerName =
    invoice.issuerName || billingConfig.issuerCompanyName || 'Multimetas, Lda. — Lexylabora';
  const issuerNif = invoice.issuerNif || billingConfig.issuerNif || '—';
  const issuerAddress =
    invoice.issuerAddress || billingConfig.issuerAddress || 'Luanda, República de Angola';
  const issuerCity = billingConfig.issuerCity || 'Luanda';
  const issuerPhone = billingConfig.issuerPhone || billingConfig.supportPhone || '';
  const issuerEmail = billingConfig.issuerEmail || billingConfig.supportEmail || '';
  const issuerIban = invoice.issuerIban || billingConfig.bankIban || '';
  const footerNote =
    billingConfig.invoiceFooterNote ||
    'Processado por sistema informático Lexylabora · Documento válido para efeitos de facturação e controlo de subscrição.';

  const handleDownloadPdf = async () => {
    if (!downloadAllowed) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const margin = 15;
      const contentW = pageW - margin * 2;
      let y = 16;

      // Top dark bar accent
      doc.setFillColor(15, 23, 42);
      doc.rect(margin, y, contentW, 1.4, 'F');
      y += 6;

      // Issuer Header Left + Invoice Box Right
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text(issuerName, margin, y);

      doc.setFontSize(15);
      doc.text(docLabel, pageW - margin, y, { align: 'right' });

      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`NIF: ${issuerNif}`, margin, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(invoice.invoiceNumber, pageW - margin, y, { align: 'right' });

      y += 4.3;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`${issuerAddress}${issuerCity ? ` · ${issuerCity}` : ''}`, margin, y);
      doc.text(
        `${isCreditNote && invoice.originalInvoiceNumber ? `Ref. ${invoice.originalInvoiceNumber} · ` : ''}Série: ${invoice.series || (isCreditNote ? 'NC' : 'FT')} · Moeda: ${invoice.currency}`,
        pageW - margin,
        y,
        {
          align: 'right',
        }
      );

      y += 4.3;
      const contactLine = [issuerPhone ? `Tel: ${issuerPhone}` : '', issuerEmail]
        .filter(Boolean)
        .join(' · ');
      if (contactLine) {
        doc.text(contactLine, margin, y);
      }
      doc.text(
        `Emissão: ${formatIsoDatePt(invoice.issueDate)} · Vencimento: ${formatIsoDatePt(invoice.dueDate)}`,
        pageW - margin,
        y,
        { align: 'right' }
      );

      y += 4.3;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(
        invoice.status === 'paga' ? 4 : invoice.status === 'vencida' ? 190 : 180,
        invoice.status === 'paga' ? 120 : invoice.status === 'vencida' ? 18 : 83,
        invoice.status === 'paga' ? 87 : invoice.status === 'vencida' ? 60 : 9
      );
      doc.text(`Estado: ${statusMeta.label}`, pageW - margin, y, { align: 'right' });
      if (invoice.paidAtIso) {
        y += 4;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(`Liquidada em: ${formatIsoDatePt(invoice.paidAtIso)}`, pageW - margin, y, {
          align: 'right',
        });
      }

      y += 7;
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y, pageW - margin, y);
      y += 6;

      // Client & Payment Metadata 2 columns
      const colMid = margin + contentW * 0.56;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('DADOS DO CLIENTE / ADQUIRENTE', margin, y);
      doc.text('DADOS DE PAGAMENTO', colMid, y);

      y += 4.8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(invoice.companyName || invoice.clientName, margin, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`Método: ${getPaymentMethodLabel(invoice.paymentMethod)}`, colMid, y);

      y += 4.3;
      doc.setTextColor(51, 65, 85);
      doc.text(`Titular: ${invoice.clientName}`, margin, y);
      doc.text(`Referência: ${invoice.paymentReference || invoice.invoiceNumber}`, colMid, y);

      y += 4.3;
      doc.text(`NIF: ${invoice.clientNif || 'Consumidor Final / A indicar'}`, margin, y);
      doc.text(`Plano: ${invoice.planName || 'Subscrição Lexylabora'}`, colMid, y);

      y += 4.3;
      doc.text(`E-mail: ${invoice.clientEmail}`, margin, y);
      if (issuerIban) {
        doc.text(`IBAN: ${issuerIban}`, colMid, y);
      }

      if (invoice.clientAddress) {
        y += 4.3;
        doc.text(`Morada: ${invoice.clientAddress.slice(0, 72)}`, margin, y);
      }

      y += 8;

      // Items Table Header
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentW, 7.5, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, contentW, 7.5, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text('#', margin + 2.5, y + 5);
      doc.text('Descrição do Serviço / Plano', margin + 10, y + 5);
      doc.text('Qtd.', margin + 104, y + 5, { align: 'right' });
      doc.text('Preço Unit.', margin + 132, y + 5, { align: 'right' });
      doc.text('Desc.', margin + 148, y + 5, { align: 'right' });
      doc.text('Total', pageW - margin - 2.5, y + 5, { align: 'right' });
      y += 7.5;

      // Items rows
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      invoice.items.forEach((item, idx) => {
        const lineGross = item.quantity * item.unitPrice;
        const lineNet = lineGross - (lineGross * (item.discountPercent || 0)) / 100;
        const descLines = doc.splitTextToSize(item.description || 'Serviço Lexylabora', 86);
        const rowH = Math.max(7.5, descLines.length * 4.2 + 3.2);
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + rowH, pageW - margin, y + rowH);
        doc.text(String(idx + 1), margin + 2.5, y + 5);
        doc.text(descLines, margin + 10, y + 5);
        doc.text(String(item.quantity), margin + 104, y + 5, { align: 'right' });
        doc.text(formatMoney(item.unitPrice, invoice.currency), margin + 132, y + 5, {
          align: 'right',
        });
        doc.text(`${item.discountPercent || 0}%`, margin + 148, y + 5, { align: 'right' });
        doc.setFont('helvetica', 'bold');
        doc.text(formatMoney(lineNet, invoice.currency), pageW - margin - 2.5, y + 5, {
          align: 'right',
        });
        doc.setFont('helvetica', 'normal');
        y += rowH;
      });

      y += 6;

      // Summary Box Right
      const sumX = margin + contentW * 0.52;
      const sumW = contentW * 0.48;
      const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = [
        { label: 'Subtotal (Incidência)', value: formatMoney(invoice.subtotal, invoice.currency) },
      ];
      if (invoice.discountTotal > 0) {
        summaryRows.push({
          label: 'Desconto Comercial',
          value: `- ${formatMoney(invoice.discountTotal, invoice.currency)}`,
        });
      }
      summaryRows.push({
        label: `IVA (${invoice.taxRate}%)`,
        value: formatMoney(invoice.taxAmount, invoice.currency),
      });
      if (invoice.withholdingRate > 0 && invoice.withholdingAmount > 0) {
        summaryRows.push({
          label: `Retenção na Fonte (${invoice.withholdingRate}%)`,
          value: `- ${formatMoney(invoice.withholdingAmount, invoice.currency)}`,
        });
      }
      summaryRows.push({
        label: 'TOTAL BRUTO A PAGAR',
        value: formatMoney(invoice.totalGross, invoice.currency),
        bold: true,
      });
      if (invoice.withholdingRate > 0 && invoice.withholdingAmount > 0) {
        summaryRows.push({
          label: 'Total Líquido a Receber',
          value: formatMoney(invoice.totalNetReceivable, invoice.currency),
          bold: true,
        });
      }

      summaryRows.forEach((row) => {
        if (row.bold) {
          doc.setFillColor(241, 245, 249);
          doc.rect(sumX, y - 4, sumW, 7, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(15, 23, 42);
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(71, 85, 105);
        }
        doc.text(row.label, sumX + 3, y + 0.5);
        doc.text(row.value, sumX + sumW - 3, y + 0.5, { align: 'right' });
        y += row.bold ? 7.5 : 5.5;
      });

      y += 6;

      // Payment Channels Box
      const payLines: string[] = [];
      if (billingConfig.paypayEnabled && (billingConfig.paypayPhone || billingConfig.paypayMerchantId)) {
        payLines.push(
          `PayPay AO: ${billingConfig.paypayPhone || billingConfig.paypayMerchantId} (${billingConfig.paypayMerchantName || issuerName})`
        );
      }
      if (billingConfig.multicaixaEnabled && billingConfig.multicaixaPhone) {
        payLines.push(`Multicaixa Express: ${billingConfig.multicaixaPhone}`);
      }
      if (billingConfig.bankTransferEnabled && issuerIban) {
        payLines.push(
          `Transferência Bancária (${billingConfig.bankName || 'Banco'}): ${issuerIban} · Titular: ${billingConfig.bankAccountHolder || issuerName}`
        );
      }
      if (payLines.length > 0) {
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        const boxH = 8 + payLines.length * 4.5;
        doc.rect(margin, y, contentW, boxH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(30, 41, 59);
        doc.text('COORDENADAS BANCÁRIAS E CANAIS DE PAGAMENTO', margin + 3.5, y + 5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(51, 65, 85);
        payLines.forEach((line, i) => {
          doc.text(line, margin + 3.5, y + 9.5 + i * 4.5);
        });
        y += boxH + 5;
      }

      if (invoice.notes) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text('Observações:', margin, y);
        y += 4;
        doc.setFont('helvetica', 'normal');
        const noteLines = doc.splitTextToSize(invoice.notes, contentW);
        doc.text(noteLines, margin, y);
        y += noteLines.length * 4 + 4;
      }

      // Footer
      const footerY = 282;
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, footerY - 4, pageW - margin, footerY - 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      const footLines = doc.splitTextToSize(footerNote, contentW);
      doc.text(footLines, margin, footerY);

      const safeFile = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]+/g, '_');
      doc.save(`${isCreditNote ? 'Nota_Credito' : 'Factura'}_${safeFile}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-invoice-sheet-title"
    >
      <div className="bg-white w-full max-w-4xl rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col print:max-h-none print:shadow-none print:border-0 print:rounded-none">
        {/* Toolbar (hidden on print) */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-blue-300 shrink-0" />
            <div className="min-w-0">
              <h2
                id="client-invoice-sheet-title"
                className="font-display font-bold text-sm sm:text-base text-white truncate"
              >
                {isCreditNote ? 'Nota de Crédito' : 'Factura'} {invoice.invoiceNumber}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {invoice.companyName || invoice.clientName} ·{' '}
                {formatMoney(invoice.totalGross, invoice.currency)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {downloadAllowed ? (
              <>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {exportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Baixar PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (downloadAllowed) window.print();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir A4
                </button>
              </>
            ) : (
              <span
                title="O download em PDF só será liberado após o fornecedor validar o comprovativo e aprovar o plano pago."
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30 rounded-lg whitespace-nowrap select-none"
              >
                <Lock className="w-3.5 h-3.5" />
                Download Bloqueado
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Fechar factura"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Download Lock / Adhesion Notice Banner (screen only) */}
        {!downloadAllowed && (
          <div className="px-4 sm:px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 shrink-0 print:hidden">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {adhesionMeta.status === 'rejeitado' ? (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="font-bold">
                  {adhesionOrder
                    ? adhesionMeta.label
                    : 'Download da Factura Aguarda Liberação do Fornecedor'}
                </p>
                <p className="text-amber-900/90 mt-0.5 leading-relaxed">
                  A factura foi gerada automaticamente para consulta das coordenadas de pagamento,
                  mas o download em PDF e a impressão A4 só serão liberados após o fornecedor
                  receber o comprovativo, aprovar o acesso ao plano pago e liberar o documento.
                </p>
              </div>
            </div>
            {canUploadProof && onRequestUploadProof && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequestUploadProof(invoice);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                {invoice.paymentProofFileName ? 'Reenviar Comprovativo' : 'Enviar Comprovativo'}
              </button>
            )}
          </div>
        )}

        {/* Print-only block when download is locked so Ctrl+P cannot bypass lock */}
        {!downloadAllowed && (
          <div className="hidden print:block p-10 text-center space-y-2 text-slate-900">
            <p className="font-bold text-base">
              Impressão e Download Bloqueados — Factura {invoice.invoiceNumber}
            </p>
            <p className="text-sm text-slate-600">
              Este documento só poderá ser impresso ou transferido em PDF após a validação do
              comprovativo de pagamento e aprovação do plano pelo fornecedor.
            </p>
          </div>
        )}

        {/* Printable A4 Sheet */}
        <div
          className={`flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-6 print:bg-white print:p-0 print:overflow-visible ${
            downloadAllowed ? '' : 'print:hidden'
          }`}
        >
          <div className="bg-white border border-slate-200 max-w-[210mm] mx-auto p-6 sm:p-10 space-y-6 text-slate-900 print:border-0 print:p-6 relative">
            {/* Top accent rule */}
            <div className="h-1 bg-slate-900 w-full" />

            {/* Issuer & Document Header */}
            <div className="flex flex-col sm:flex-row justify-between gap-6 border-b border-slate-200 pb-6">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                  <img
                    src={LEXLABORA_LOGO_URL}
                    alt="Lexylabora"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="space-y-0.5 text-xs">
                  <p className="font-display font-bold text-base text-slate-950">{issuerName}</p>
                  <p className="text-slate-600">
                    NIF: <span className="font-mono font-semibold text-slate-900">{issuerNif}</span>
                  </p>
                  <p className="text-slate-600">
                    {issuerAddress}
                    {issuerCity && !issuerAddress.toLowerCase().includes(issuerCity.toLowerCase())
                      ? ` · ${issuerCity}`
                      : ''}
                  </p>
                  {(issuerPhone || issuerEmail) && (
                    <p className="text-slate-600">
                      {[issuerPhone ? `Tel: ${issuerPhone}` : '', issuerEmail]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="sm:text-right space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                  {isCreditNote ? 'Documento Rectificativo AGT' : 'Documento de Facturação'}
                </p>
                <p className="font-display font-bold text-xl text-slate-950">
                  {docLabel}{' '}
                  <span className="font-mono text-lg text-slate-800">{invoice.invoiceNumber}</span>
                </p>
                {isCreditNote && invoice.originalInvoiceNumber && (
                  <p className="text-xs font-semibold text-rose-700 font-mono">
                    Ref. Factura Original: {invoice.originalInvoiceNumber}
                  </p>
                )}
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  Série: {invoice.series || (isCreditNote ? 'NC' : 'FT')} · Moeda: {invoice.currency}
                </p>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  Emissão: {formatIsoDatePt(invoice.issueDate)} · Vencimento:{' '}
                  {formatIsoDatePt(invoice.dueDate)}
                </p>
                <p
                  className={`text-xs font-bold inline-flex items-center gap-1 ${statusMeta.colorClass}`}
                >
                  {invoice.status === 'paga' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  {statusMeta.label}
                  {invoice.paidAtIso ? ` · ${formatIsoDatePt(invoice.paidAtIso)}` : ''}
                </p>
              </div>
            </div>
            {isCreditNote && invoice.creditReason && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-900">
                <strong>Motivo da Nota de Crédito:</strong> {invoice.creditReason}
              </div>
            )}

            {/* Client & Payment Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-slate-200 p-4 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Dados do Cliente (Adquirente)
                </p>
                <p className="font-semibold text-sm text-slate-950">
                  {invoice.companyName || invoice.clientName}
                </p>
                <p className="text-slate-700">Titular: {invoice.clientName}</p>
                <p className="text-slate-700">
                  NIF:{' '}
                  <span className="font-mono font-medium">
                    {invoice.clientNif || 'Consumidor Final / A indicar'}
                  </span>
                </p>
                <p className="text-slate-700">
                  Morada: {invoice.clientAddress || 'Luanda, Angola'}
                </p>
                <p className="text-slate-600">E-mail: {invoice.clientEmail}</p>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Condições e Referência de Pagamento
                </p>
                <p className="text-slate-700">
                  Plano: <span className="font-semibold text-slate-950">{invoice.planName}</span>
                </p>
                <p className="text-slate-700">
                  Método:{' '}
                  <span className="font-semibold text-slate-950">
                    {getPaymentMethodLabel(invoice.paymentMethod)}
                  </span>
                </p>
                <p className="text-slate-700">
                  Referência:{' '}
                  <span className="font-mono font-semibold text-slate-950">
                    {invoice.paymentReference || invoice.invoiceNumber}
                  </span>
                </p>
                {issuerIban && (
                  <p className="text-slate-700 break-all">
                    IBAN: <span className="font-mono">{issuerIban}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 text-left font-semibold w-10">#</th>
                    <th className="py-2.5 px-3 text-left font-semibold">
                      Descrição do Serviço / Plano
                    </th>
                    <th className="py-2.5 px-3 text-right font-semibold w-16">Qtd.</th>
                    <th className="py-2.5 px-3 text-right font-semibold w-32">Preço Unit.</th>
                    <th className="py-2.5 px-3 text-right font-semibold w-16">Desc.</th>
                    <th className="py-2.5 px-3 text-right font-semibold w-32">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoice.items.map((item, idx) => {
                    const lineGross = item.quantity * item.unitPrice;
                    const lineNet = lineGross - (lineGross * (item.discountPercent || 0)) / 100;
                    return (
                      <tr key={item.id || idx}>
                        <td className="py-3 px-3 text-slate-500 font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-900">{item.description}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {item.quantity}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(item.unitPrice, invoice.currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {item.discountPercent || 0}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-950">
                          {formatMoney(lineNet, invoice.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals Breakdown */}
            <div className="flex justify-end">
              <div className="w-full sm:w-80 border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-600">Subtotal (Base Tributável)</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatMoney(invoice.subtotal, invoice.currency)}
                  </span>
                </div>
                {invoice.discountTotal > 0 && (
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-slate-600">Desconto Comercial</span>
                    <span className="font-mono tabular-nums text-rose-700">
                      - {formatMoney(invoice.discountTotal, invoice.currency)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-600">IVA ({invoice.taxRate}%)</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatMoney(invoice.taxAmount, invoice.currency)}
                  </span>
                </div>
                {invoice.withholdingRate > 0 && invoice.withholdingAmount > 0 && (
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-slate-600">
                      Retenção na Fonte ({invoice.withholdingRate}%)
                    </span>
                    <span className="font-mono tabular-nums text-amber-700">
                      - {formatMoney(invoice.withholdingAmount, invoice.currency)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between px-4 py-3 bg-slate-50 font-bold text-sm text-slate-950">
                  <span>TOTAL A PAGAR</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(invoice.totalGross, invoice.currency)}
                  </span>
                </div>
                {invoice.withholdingRate > 0 && invoice.withholdingAmount > 0 && (
                  <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/50 font-semibold text-slate-800">
                    <span>Total Líquido a Receber</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(invoice.totalNetReceivable, invoice.currency)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Payment Instructions */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Coordenadas Bancárias &amp; Canais de Liquidação
              </p>
              {billingConfig.paypayEnabled &&
                (billingConfig.paypayPhone || billingConfig.paypayMerchantId) && (
                  <p className="text-slate-700">
                    <strong>PayPay AO:</strong>{' '}
                    <span className="font-mono">
                      {billingConfig.paypayPhone || billingConfig.paypayMerchantId}
                    </span>{' '}
                    ({billingConfig.paypayMerchantName || issuerName})
                  </p>
                )}
              {billingConfig.multicaixaEnabled && billingConfig.multicaixaPhone && (
                <p className="text-slate-700">
                  <strong>Multicaixa Express:</strong>{' '}
                  <span className="font-mono">{billingConfig.multicaixaPhone}</span>
                </p>
              )}
              {billingConfig.bankTransferEnabled && issuerIban && (
                <p className="text-slate-700 break-all">
                  <strong>Transferência Bancária ({billingConfig.bankName || 'Banco'}):</strong>{' '}
                  <span className="font-mono">{issuerIban}</span>
                  {billingConfig.bankAccountHolder
                    ? ` · Titular: ${billingConfig.bankAccountHolder}`
                    : ''}
                </p>
              )}
              {invoice.notes && (
                <p className="text-slate-600 pt-1 border-t border-slate-200">{invoice.notes}</p>
              )}
            </div>

            {/* Legal Footer */}
            <div className="border-t border-slate-200 pt-4 text-[11px] text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p>{footerNote}</p>
              <p className="font-mono shrink-0">Lexylabora · Gestão Laboral</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
