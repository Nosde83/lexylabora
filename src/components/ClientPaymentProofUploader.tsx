import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  Loader2,
  Lock,
  Paperclip,
  Upload,
} from 'lucide-react';
import type { AdminInvoice } from '../types';
import {
  canClientDownloadInvoice,
  getAdhesionStatusMeta,
  submitClientInvoicePaymentProof,
} from '../utils/clientInvoiceHelper';

interface ClientPaymentProofUploaderProps {
  invoice: AdminInvoice;
  theme?: 'light' | 'dark';
  onUploaded?: (updatedFields: {
    paymentProofDataUrl: string;
    paymentProofFileName: string;
    paymentProofMime: string;
    paymentProofNote: string;
    paymentProofSubmittedAtIso: string;
    paymentReference: string;
    adhesionStatus: 'comprovativo_enviado';
  }) => void;
  onOpenInvoice?: (invoice: AdminInvoice) => void;
}

export function ClientPaymentProofUploader({
  invoice,
  theme = 'light',
  onUploaded,
  onOpenInvoice,
}: ClientPaymentProofUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [referenceInput, setReferenceInput] = useState(invoice.paymentReference || '');
  const [noteInput, setNoteInput] = useState(invoice.paymentProofNote || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const meta = getAdhesionStatusMeta(invoice);
  const downloadAllowed = canClientDownloadInvoice(invoice);
  const isDark = theme === 'dark';
  const canUpload =
    invoice.status === 'emitida' &&
    invoice.documentType !== 'NC' &&
    meta.status !== 'aprovado';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const f = e.target.files?.[0] || null;
    setSelectedFile(f);
  };

  const handleSubmit = async () => {
    if (!selectedFile) {
      setErrorMsg('Seleccione o ficheiro do comprovativo (PDF, PNG, JPG ou WebP) antes de enviar.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const result = await submitClientInvoicePaymentProof({
        invoiceId: invoice.id,
        file: selectedFile,
        paymentReference: referenceInput.trim() || invoice.paymentReference,
        note: noteInput.trim(),
      });
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSuccessMsg(
        'Comprovativo enviado directamente ao fornecedor. Assim que for validado e o plano aprovado, o download da factura será liberado automaticamente.'
      );
      onUploaded?.(result);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar o comprovativo. Verifique o formato e tamanho do ficheiro.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const stepItems = [
    { num: 1, label: 'Factura Gerada', done: true },
    {
      num: 2,
      label:
        meta.status === 'rejeitado'
          ? 'Reenviar Comprovativo'
          : meta.status === 'comprovativo_enviado' || meta.status === 'aprovado'
            ? 'Comprovativo Enviado'
            : 'Enviar Comprovativo',
      done: meta.status === 'comprovativo_enviado' || meta.status === 'aprovado',
    },
    {
      num: 3,
      label: downloadAllowed ? 'Plano Activo & PDF Liberado' : 'Aprovação & Download',
      done: downloadAllowed,
    },
  ];

  return (
    <div
      className={`rounded-xl border p-4 space-y-3.5 ${
        isDark
          ? 'border-slate-700 bg-slate-950/75 text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      {/* 3-Step Progression Bar */}
      <div className="grid grid-cols-3 gap-2 text-[11px]">
        {stepItems.map((s) => (
          <div
            key={s.num}
            className={`rounded-lg border px-2.5 py-2 flex items-center gap-2 ${
              s.done
                ? isDark
                  ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : isDark
                  ? 'border-slate-800 bg-slate-900/70 text-slate-400'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                s.done
                  ? 'bg-emerald-600 text-white'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-200 text-slate-700'
              }`}
            >
              {s.done ? '✓' : s.num}
            </span>
            <span className="font-semibold truncate">{s.label}</span>
          </div>
        ))}
      </div>

      {/* Status Notice */}
      <div
        className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
          meta.status === 'rejeitado'
            ? isDark
              ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
              : 'border-rose-200 bg-rose-50 text-rose-900'
            : downloadAllowed
              ? isDark
                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : isDark
                ? 'border-amber-500/35 bg-amber-950/30 text-amber-200'
                : 'border-amber-200 bg-amber-50 text-amber-900'
        }`}
      >
        {meta.status === 'rejeitado' ? (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
        ) : downloadAllowed ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
        ) : (
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-semibold">{meta.label}</p>
          <p className="opacity-90 leading-relaxed">{meta.description}</p>
        </div>
      </div>

      {/* Already Submitted Proof Summary */}
      {invoice.paymentProofFileName && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
            isDark
              ? 'border-slate-800 bg-slate-900 text-slate-200'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold truncate">{invoice.paymentProofFileName}</p>
              {invoice.paymentProofSubmittedAtIso && (
                <p className="text-[11px] opacity-75 font-mono">
                  Enviado em {invoice.paymentProofSubmittedAtIso.slice(0, 16).replace('T', ' ')}
                </p>
              )}
            </div>
          </div>
          {meta.status === 'comprovativo_enviado' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600">
              <Clock className="w-3.5 h-3.5" />
              Em análise pelo fornecedor
            </span>
          )}
        </div>
      )}

      {/* Upload Form (when not yet approved/annulled) */}
      {canUpload && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label
                className={`block font-medium mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}
              >
                Referência / N.º Transacção (opcional)
              </label>
              <input
                type="text"
                value={referenceInput}
                onChange={(e) => setReferenceInput(e.target.value)}
                placeholder="Ex.: MCX-98412 ou ref. bancária"
                className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                    : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>
            <div>
              <label
                className={`block font-medium mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}
              >
                Observação para o Fornecedor (opcional)
              </label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Ex.: Transferência feita pelo BAI hoje"
                className={`w-full px-3 py-2 rounded-lg border text-xs ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                    : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-dashed transition-colors ${
                isDark
                  ? 'border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-200'
                  : 'border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Paperclip className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {selectedFile
                  ? selectedFile.name
                  : invoice.paymentProofFileName
                    ? 'Substituir comprovativo (PDF, PNG ou JPG)'
                    : 'Anexar comprovativo (PDF ≤ 380 KB, PNG ou JPG)'}
              </span>
            </button>

            <button
              type="button"
              disabled={!selectedFile || submitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {invoice.paymentProofFileName ? 'Reenviar Comprovativo' : 'Enviar Comprovativo'}
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            isDark
              ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            isDark
              ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {successMsg}
        </div>
      )}

      {/* Footer Invoice Action */}
      {onOpenInvoice && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/20">
          <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {downloadAllowed
              ? 'A sua factura oficial está liberada para download em PDF e impressão A4.'
              : 'Pode consultar os dados de pagamento da factura, mas o download em PDF só será liberado após aprovação do fornecedor.'}
          </p>
          <button
            type="button"
            onClick={() => onOpenInvoice(invoice)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              downloadAllowed
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : isDark
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200'
            }`}
          >
            {downloadAllowed ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            {downloadAllowed ? 'Abrir & Baixar Factura (PDF)' : 'Pré-visualizar (Download Bloqueado)'}
          </button>
        </div>
      )}
    </div>
  );
}
