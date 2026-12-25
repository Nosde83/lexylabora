import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  Loader2,
  Mail,
  Paperclip,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  auth,
  authorizeGoogleWorkspace,
  db,
  disconnectGoogleWorkspace,
  ensureWorkspaceGmailToken,
  useGoogleWorkspaceConnected,
} from '../firebase';
import type { CompanySettings, SignatureDocumentKind } from '../types';
import {
  exportDocumentToPdf,
  formatElectronicSignatureDeclaration,
  formatSignDateTimeWithSeconds,
  generatePdfBlob,
  type ExportDocumentOptions,
} from '../utils/documentExport';
import { blobToBase64 } from '../utils/gmail';
import {
  isCustomSmtpActive,
  sendCompanyEmail,
  useActiveClientEmailWorkspace,
} from '../utils/clientEmailConfig';
import { Modal } from './Modal';

export interface SendSignedCopyModalProps {
  open: boolean;
  onClose: () => void;
  documentKind: SignatureDocumentKind;
  collectionName: 'warningSignatures' | 'convocationSignatures';
  ticketId: string;
  referenceCode: string;
  documentTitle: string;
  company: CompanySettings;
  workerName: string;
  workerEmail: string;
  extraCcEmail?: string;
  signedAtIso: string;
  alreadySentAtIso?: string;
  isWitnessedRefusal?: boolean;
  exportOptions: ExportDocumentOptions;
  onSent?: (sentAtIso: string) => void;
}

export function SendSignedCopyModal({
  open,
  onClose,
  documentKind,
  collectionName,
  ticketId,
  referenceCode,
  documentTitle,
  company,
  workerName,
  workerEmail,
  extraCcEmail,
  signedAtIso,
  alreadySentAtIso,
  isWitnessedRefusal = false,
  exportOptions,
  onSent,
}: SendSignedCopyModalProps) {
  const emailWorkspace = useActiveClientEmailWorkspace();
  const smtpActive = isCustomSmtpActive(emailWorkspace);
  const hasToken = useGoogleWorkspaceConnected();
  const [connecting, setConnecting] = useState(false);
  const [toEmail, setToEmail] = useState(workerEmail);
  const [includeCompanyCc, setIncludeCompanyCc] = useState<boolean>(
    Boolean(extraCcEmail || company.email)
  );
  const [sending, setSending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<string | null>(alreadySentAtIso || null);

  useEffect(() => {
    if (!open) return;
    setToEmail(workerEmail || '');
    setIncludeCompanyCc(Boolean((extraCcEmail || company.email || '').trim()));
    setError(null);
    setSentAt(alreadySentAtIso || null);
  }, [open, workerEmail, extraCcEmail, company.email, alreadySentAtIso, ticketId]);

  if (!open) return null;

  const docNoun = documentKind === 'convocation' ? 'Convocatória' : 'Advertência Escrita';
  const declarationText = formatElectronicSignatureDeclaration(workerName, signedAtIso);
  const ccCandidate = (extraCcEmail || company.email || '').trim();
  const ccList =
    includeCompanyCc &&
    ccCandidate.includes('@') &&
    ccCandidate.toLowerCase() !== toEmail.trim().toLowerCase()
      ? [ccCandidate]
      : [];

  const handleConnectGmail = async () => {
    setConnecting(true);
    setError(null);
    try {
      const res = await authorizeGoogleWorkspace(auth.currentUser?.email || undefined);
      if (!res.accessToken) {
        setError('Não foi possível obter autorização do Gmail. Tente novamente.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao ligar conta Google / Gmail.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectGmail = () => {
    disconnectGoogleWorkspace();
    setError(null);
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setError(null);
    try {
      await exportDocumentToPdf(exportOptions);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar o anexo PDF.');
    } finally {
      setDownloading(false);
    }
  };

  const handleConfirmSend = async () => {
    const cleanTo = toEmail.trim().toLowerCase();
    if (!cleanTo.includes('@')) {
      setError('Indique um endereço de e-mail válido para o destinatário.');
      return;
    }
    if (!smtpActive) {
      try {
        const token = await ensureWorkspaceGmailToken(auth.currentUser?.email || undefined, true);
        if (!token) {
          setError('Autorize primeiro a sua conta Gmail para enviar o documento assinado em anexo.');
          return;
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Autorize primeiro a sua conta Gmail para enviar o documento assinado em anexo.'
        );
        return;
      }
    }

    setSending(true);
    setError(null);
    try {
      const { blob, filename } = await generatePdfBlob(exportOptions);
      const base64Pdf = await blobToBase64(blob);
      const stampedFilename = filename.replace(/\.pdf$/i, '_Assinado.pdf');

      const bodyLines = isWitnessedRefusal
        ? [
            `Exmo(a). Sr(a). **${workerName}**,`,
            '',
            `Segue em anexo (PDF) a cópia oficial da **${docNoun}** com a referência **${referenceCode}**, emitida por **${company.companyName}**, com registo de entrega e declaração assinada electronicamente por 2 (duas) testemunhas.`,
            '',
            `> Registo de recusa: ${formatSignDateTimeWithSeconds(signedAtIso)}`,
            '',
            'Guarde o documento PDF em anexo para efeitos de arquivo pessoal e consulta.',
          ]
        : [
            `Exmo(a). Sr(a). **${workerName}**,`,
            '',
            `Confirmamos a recepção e assinatura electrónica da **${docNoun}** com a referência **${referenceCode}**, emitida por **${company.companyName}**.`,
            '',
            `> **${declarationText}**`,
            '',
            'Segue em anexo o documento oficial completo em formato **PDF** contendo a certificação da sua assinatura electrónica com data e hora exactas.',
          ];

      await sendCompanyEmail({
        to: [cleanTo],
        cc: ccList,
        subject: `[${company.companyName}] Cópia Assinada (PDF) — ${docNoun} ${referenceCode}`,
        bodyText: bodyLines.join('\n'),
        companyName: company.companyName,
        autoAuthorizeGmail: true,
        attachments: [
          {
            filename: stampedFilename,
            mimeType: 'application/pdf',
            contentBase64: base64Pdf,
          },
        ],
      });

      const nowIso = new Date().toISOString();
      try {
        await updateDoc(doc(db, collectionName, ticketId), {
          signedCopySentAtIso: nowIso,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal: email with PDF attachment was already sent
      }
      setSentAt(nowIso);
      onSent?.(nowIso);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar anexo PDF por e-mail.';
      setError(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Enviar Cópia Assinada (Anexo PDF) — ${referenceCode}`}
      subtitle={`${documentTitle} · ${workerName}`}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            {downloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            Descarregar PDF
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={(!smtpActive && !hasToken) || sending || !toEmail.includes('@')}
              onClick={handleConfirmSend}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {sentAt ? 'Reenviar Anexo PDF por E-mail' : 'Confirmar e Enviar Anexo PDF'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Official Stamp Preview */}
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 uppercase tracking-wide">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Certificação incluída no PDF em anexo
          </div>
          <p className="text-xs font-semibold text-emerald-950 bg-white border border-emerald-200 rounded-lg px-3 py-2">
            {isWitnessedRefusal
              ? `Recusa registada em ${formatSignDateTimeWithSeconds(signedAtIso)} — confirmada por 2 testemunhas`
              : declarationText}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-800">
            <Paperclip className="w-3.5 h-3.5" />
            <span>
              Anexo PDF oficial A4 com timbre da empresa, texto integral, carimbo e certificação com
              data, hora, minuto e segundo.
            </span>
          </div>
        </div>

        {sentAt && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Cópia PDF assinada enviada por e-mail em{' '}
              <strong className="font-mono">{formatSignDateTimeWithSeconds(sentAt)}</strong>.
            </span>
          </div>
        )}

        {!smtpActive &&
          (hasToken ? (
            <div className="px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Gmail conectado</span>
              </div>
              <button
                type="button"
                disabled={sending}
                onClick={handleDisconnectGmail}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md shrink-0 disabled:opacity-50"
              >
                Desconectar
              </button>
            </div>
          ) : (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-slate-700">
                <Mail className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
                <span>
                  Autorize a sua conta Gmail para enviar o documento PDF assinado em anexo ao
                  trabalhador.
                </span>
              </div>
              <button
                type="button"
                disabled={connecting}
                onClick={handleConnectGmail}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shrink-0"
              >
                {connecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Mail className="w-3.5 h-3.5 text-blue-900" />
                )}
                Autorizar Gmail
              </button>
            </div>
          ))}

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-800">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Destinatário principal (Trabalhador) *
            </label>
            <input
              type="email"
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="trabalhador@empresa.co.ao"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          {ccCandidate.includes('@') && (
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCompanyCc}
                onChange={(e) => setIncludeCompanyCc(e.target.checked)}
                className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
              />
              <span>
                Enviar cópia (CC) para arquivo da empresa / instrutor:{' '}
                <strong className="font-mono">{ccCandidate}</strong>
              </span>
            </label>
          )}
        </div>

        <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-start gap-2 text-[11px] text-amber-950">
          <FileCheck2 className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Confirmação de envio: ao confirmar, será enviado 1 e-mail via{' '}
            {smtpActive ? `SMTP Próprio (${emailWorkspace.config.senderEmail})` : 'Gmail'} para{' '}
            <strong className="font-mono">{toEmail || '—'}</strong>
            {ccList.length > 0 ? ` (CC: ${ccList.join(', ')})` : ''} com o ficheiro PDF oficial
            assinado em anexo.
          </span>
        </div>
      </div>
    </Modal>
  );
}
