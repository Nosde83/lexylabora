import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  Paperclip,
  Send,
  Server,
  ShieldAlert,
} from 'lucide-react';
import {
  auth,
  authorizeGoogleWorkspace,
  clearCachedWorkspaceToken,
  disconnectGoogleWorkspace,
  ensureWorkspaceGmailToken,
  useGoogleWorkspaceConnected,
} from '../firebase';
import type { AppLanguage } from '../types';
import {
  isCustomSmtpReady,
  sendClientSmtpEmail,
  useActiveClientEmailWorkspace,
  type ClientEmailChannel,
} from '../utils/clientEmailConfig';
import {
  blobToBase64,
  sendGmailNotification,
  type GmailAttachment,
  type GmailCtaButton,
} from '../utils/gmail';
import { I18N } from '../utils/i18n';
import { Modal } from './Modal';
import { RichTextTextarea } from './RichTextTextarea';

export interface GmailSuggestedRecipient {
  label: string;
  email: string;
  defaultChecked?: boolean;
}

interface GmailNotifyModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
  companyName: string;
  suggestedRecipients: GmailSuggestedRecipient[];
  defaultSubject: string;
  defaultBody: string;
  ctaButtons?: GmailCtaButton[];
  titleOverride?: string;
  subtitleOverride?: string;
  pdfAttachmentGenerator?: () => Promise<{ blob: Blob; filename: string }>;
  pdfAttachmentLabel?: string;
  onSent?: (recipients: string[]) => void | Promise<void>;
}

export function GmailNotifyModal({
  open,
  onClose,
  language,
  companyName,
  suggestedRecipients,
  defaultSubject,
  defaultBody,
  ctaButtons,
  titleOverride,
  subtitleOverride,
  pdfAttachmentGenerator,
  pdfAttachmentLabel,
  onSent,
}: GmailNotifyModalProps) {
  const dict = I18N[language];
  const emailWorkspace = useActiveClientEmailWorkspace();
  const smtpReady =
    Boolean(emailWorkspace.workspaceOwnerId) && isCustomSmtpReady(emailWorkspace.config);
  const defaultChannel: ClientEmailChannel =
    smtpReady && emailWorkspace.config.channel === 'custom_smtp' ? 'custom_smtp' : 'gmail_oauth';

  const [sendMode, setSendMode] = useState<ClientEmailChannel>(defaultChannel);
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [extraEmails, setExtraEmails] = useState('');
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState(defaultBody);
  const hasToken = useGoogleWorkspaceConnected();
  const [connecting, setConnecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [sentAttachmentName, setSentAttachmentName] = useState<string | null>(null);
  const [sentViaLabel, setSentViaLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSendMode(defaultChannel);
    setSubject(defaultSubject);
    setBody(defaultBody);
    const valid = suggestedRecipients
      .filter((r) => r.email && r.email.includes('@') && r.defaultChecked !== false)
      .map((r) => r.email.trim().toLowerCase());
    setSelectedEmails(Array.from(new Set(valid)));
    setExtraEmails('');
    setError(null);
    setSent(false);
    setSentAttachmentName(null);
    setSentViaLabel(null);
  }, [open, defaultChannel, defaultSubject, defaultBody, suggestedRecipients]);

  const toggleSuggested = (email: string) => {
    const norm = email.trim().toLowerCase();
    setSelectedEmails((prev) =>
      prev.includes(norm) ? prev.filter((x) => x !== norm) : [...prev, norm]
    );
  };

  const allRecipients = Array.from(
    new Set([
      ...selectedEmails,
      ...extraEmails
        .split(/[,;\s]+/)
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@')),
    ])
  );

  const handleConnectGmail = async () => {
    setConnecting(true);
    setError(null);
    try {
      const res = await authorizeGoogleWorkspace(auth.currentUser?.email || undefined);
      if (!res.accessToken) {
        setError('Não foi possível obter autorização de envio do Gmail. Tente novamente.');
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

  const handlePreviewPdf = async () => {
    if (!pdfAttachmentGenerator) return;
    setDownloadingPdf(true);
    setError(null);
    try {
      const { blob, filename } = await pdfAttachmentGenerator();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Não foi possível gerar o PDF oficial.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleConfirmSend = async () => {
    if (allRecipients.length === 0) {
      setError('Seleccione ou escreva pelo menos um destinatário de e-mail válido.');
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setError('Preencha o assunto e a mensagem antes de enviar.');
      return;
    }

    let gmailToken: string | null = null;
    if (sendMode === 'custom_smtp') {
      if (!smtpReady) {
        setError(
          'O servidor SMTP próprio não está configurado. Verifique em Definições → E-mail & Remetente.'
        );
        return;
      }
    } else {
      try {
        gmailToken = await ensureWorkspaceGmailToken(auth.currentUser?.email || undefined, true);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : dict.gmail.connectNeeded);
        return;
      }
      if (!gmailToken) {
        setError(dict.gmail.connectNeeded);
        return;
      }
    }

    setSending(true);
    setError(null);
    try {
      const attachments: GmailAttachment[] = [];
      let attachedFileName: string | null = null;
      if (pdfAttachmentGenerator) {
        const { blob, filename } = await pdfAttachmentGenerator();
        const contentBase64 = await blobToBase64(blob);
        attachments.push({
          filename,
          mimeType: 'application/pdf',
          contentBase64,
        });
        attachedFileName = filename;
      }

      if (sendMode === 'custom_smtp') {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) {
          throw new Error('Sessão expirada. Inicie sessão novamente antes de enviar.');
        }
        const res = await sendClientSmtpEmail(idToken, {
          workspaceOwnerId: emailWorkspace.workspaceOwnerId,
          to: allRecipients,
          subject: subject.trim(),
          bodyText: body.trim(),
          companyName,
          ctaButtons,
          attachments: attachments.length > 0 ? attachments : undefined,
        });
        setSentViaLabel(`SMTP Próprio (${res.senderEmail})`);
      } else {
        const dispatchGmail = async (token: string) =>
          sendGmailNotification({
            accessToken: token,
            to: allRecipients,
            subject: subject.trim(),
            bodyText: body.trim(),
            companyName,
            ctaButtons,
            attachments: attachments.length > 0 ? attachments : undefined,
          });
        try {
          await dispatchGmail(gmailToken!);
        } catch (sendErr: unknown) {
          const msg = sendErr instanceof Error ? sendErr.message : '';
          const lower = msg.toLowerCase();
          const isAuthErr =
            lower.includes('401') ||
            lower.includes('403') ||
            lower.includes('invalid credentials') ||
            lower.includes('insufficient');
          if (isAuthErr) {
            clearCachedWorkspaceToken();
            const renewed = await authorizeGoogleWorkspace(auth.currentUser?.email || undefined, {
              silentRenewal: true,
            });
            if (renewed.accessToken) {
              await dispatchGmail(renewed.accessToken);
            } else {
              throw sendErr;
            }
          } else {
            throw sendErr;
          }
        }
        setSentViaLabel('Gmail / Google Workspace');
      }

      setSentAttachmentName(attachedFileName);
      setSent(true);
      if (onSent) {
        await onSent(allRecipients);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : sendMode === 'custom_smtp'
            ? 'Erro ao enviar via SMTP próprio.'
            : 'Erro ao enviar via Gmail.';
      setError(msg);
    } finally {
      setSending(false);
    }
  };

  const canSend =
    !sending &&
    allRecipients.length > 0 &&
    (sendMode === 'custom_smtp' ? smtpReady : hasToken);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleOverride || dict.gmail.modalTitle}
      subtitle={
        subtitleOverride ||
        (sendMode === 'custom_smtp' && smtpReady
          ? `Envio oficial através do servidor SMTP da empresa (${emailWorkspace.config.senderEmail}).`
          : dict.gmail.modalSubtitle)
      }
      size="lg"
      footer={
        sent ? (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            {dict.common.close}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={!canSend}
              onClick={handleConfirmSend}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {sending
                ? dict.gmail.sending
                : sendMode === 'custom_smtp'
                  ? 'Confirmar e Enviar (SMTP)'
                  : dict.gmail.confirmSend}
            </button>
          </>
        )
      }
    >
      {sent ? (
        <div className="py-8 text-center space-y-3">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">{dict.gmail.sentSuccess}</h3>
          {sentViaLabel && (
            <p className="text-xs text-slate-600">
              Canal utilizado: <span className="font-semibold text-slate-900">{sentViaLabel}</span>
            </p>
          )}
          <p className="text-xs text-slate-500">
            {dict.gmail.recipientsLabel}:{' '}
            <span className="font-mono text-slate-700">{allRecipients.join(', ')}</span>
          </p>
          {sentAttachmentName && (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
              <Paperclip className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono">{sentAttachmentName}</span>
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active Sender Channel Bar */}
          {sendMode === 'custom_smtp' && smtpReady ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Server className="w-4 h-4 text-blue-900 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    Envio via SMTP Próprio ·{' '}
                    <span className="font-mono text-blue-900">
                      {emailWorkspace.config.senderEmail}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono truncate">
                    {emailWorkspace.config.smtpHost}:{emailWorkspace.config.smtpPort}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSendMode('gmail_oauth');
                  setError(null);
                }}
                className="text-xs font-semibold text-slate-700 hover:text-blue-900 underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Usar Gmail nesta vez
              </button>
            </div>
          ) : smtpReady ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Mail className="w-4 h-4 text-blue-900 shrink-0" />
                <p className="text-xs font-semibold text-slate-900 truncate">
                  Envio via Gmail / Google Workspace
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSendMode('custom_smtp');
                  setError(null);
                }}
                className="text-xs font-semibold text-blue-900 hover:text-blue-700 underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Usar SMTP Próprio ({emailWorkspace.config.senderEmail})
              </button>
            </div>
          ) : null}

          {pdfAttachmentGenerator && (
            <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Paperclip className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-950">
                    Anexo PDF Oficial incluído automaticamente
                  </p>
                  <p className="text-[11px] text-emerald-800 mt-0.5 leading-snug">
                    {pdfAttachmentLabel ? `${pdfAttachmentLabel} — ` : ''}
                    Enviado em formato PDF A4 com logótipo, dados da empresa, formatação oficial,
                    assinatura e carimbo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handlePreviewPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                {downloadingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Ver / Baixar PDF
              </button>
            </div>
          )}

          {sendMode === 'gmail_oauth' &&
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
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  Desconectar
                </button>
              </div>
            ) : (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-slate-700">
                  <Mail className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
                  <p>{dict.gmail.connectNeeded}</p>
                </div>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={handleConnectGmail}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shadow-xs whitespace-nowrap shrink-0"
                >
                  {connecting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  )}
                  {dict.gmail.connectButton}
                </button>
              </div>
            ))}

          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {/* Suggested Recipients Checkboxes */}
          {suggestedRecipients.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">
                {dict.gmail.recipientsLabel}
              </p>
              <div className="space-y-1.5">
                {suggestedRecipients.map((r, i) => {
                  const hasEmail = Boolean(r.email && r.email.includes('@'));
                  const checked =
                    hasEmail && selectedEmails.includes(r.email.trim().toLowerCase());
                  return (
                    <label
                      key={`${r.label}-${i}`}
                      className={`flex items-center justify-between gap-2 px-3 py-2 border rounded-lg text-xs ${
                        hasEmail
                          ? 'border-slate-200 hover:bg-slate-50 cursor-pointer'
                          : 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!hasEmail}
                          checked={checked}
                          onChange={() => hasEmail && toggleSuggested(r.email)}
                          className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                        />
                        <span className="font-medium text-slate-800 truncate">{r.label}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 truncate">
                        {hasEmail ? r.email : dict.common.none}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.gmail.extraRecipientsLabel}
            </label>
            <input
              type="text"
              value={extraEmails}
              onChange={(e) => setExtraEmails(e.target.value)}
              placeholder="ex.: diretor.rh@empresa.co.ao, juridico@empresa.co.ao"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.gmail.subjectLabel}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.gmail.messageLabel}
            </label>
            <RichTextTextarea
              variant="full"
              rows={7}
              language={language}
              value={body}
              onChange={(nextVal) => setBody(nextVal)}
            />
          </div>

          {ctaButtons && ctaButtons.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <p className="text-[11px] font-semibold text-slate-600">
                Botão(ões) de acção incluído(s) no e-mail:
              </p>
              <div className="flex flex-wrap gap-2">
                {ctaButtons.map((btn, idx) => (
                  <span
                    key={`${btn.label}-${idx}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                      btn.variant === 'danger'
                        ? 'bg-red-700 text-white'
                        : btn.variant === 'secondary'
                          ? 'bg-white text-slate-800 border border-slate-300'
                          : 'bg-blue-900 text-white'
                    }`}
                  >
                    <ExternalLink className="w-3 h-3" />
                    {btn.label}
                  </span>
                ))}
              </div>
              <p className="text-[11px] font-mono text-slate-500 break-all">
                {ctaButtons[0].url}
              </p>
            </div>
          )}

          {/* Explicit User Confirmation Banner */}
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">
                {sendMode === 'custom_smtp' && smtpReady
                  ? `Ao confirmar, esta notificação será enviada directamente em nome de ${emailWorkspace.config.senderEmail} através do servidor SMTP da empresa.`
                  : dict.gmail.confirmNotice}
                {pdfAttachmentGenerator
                  ? ' O documento oficial em PDF será anexado automaticamente.'
                  : ''}
              </p>
              {allRecipients.length > 0 && (
                <p className="mt-1 font-mono text-[11px] text-amber-900">
                  ({allRecipients.length}): {allRecipients.join(', ')}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
