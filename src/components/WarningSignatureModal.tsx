import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSignature,
  Loader2,
  Mail,
  Paperclip,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  auth,
  authorizeGoogleWorkspace,
  db,
  disconnectGoogleWorkspace,
  ensureWorkspaceGmailToken,
  OperationType,
  reportFirestoreError,
  useGoogleWorkspaceConnected,
} from '../firebase';
import {
  clampStr,
  generateSecureSignToken,
  type AppLanguage,
  type CompanySettings,
  type Employee,
  type TeamMember,
  type WarningRecord,
  type WarningSignatureTicket,
} from '../types';
import {
  exportDocumentToPdf,
  formatElectronicSignatureDeclaration,
  formatSignDateTimeWithSeconds,
  generatePdfBlob,
  type ExportDocumentOptions,
  type WorkerSignatureReceiptInfo,
} from '../utils/documentExport';
import { blobToBase64 } from '../utils/gmail';
import {
  isCustomSmtpActive,
  sendCompanyEmail,
  useActiveClientEmailWorkspace,
} from '../utils/clientEmailConfig';
import { I18N } from '../utils/i18n';
import { formatDatePt, todayIso } from '../utils/lgtData';
import { Modal } from './Modal';
import { SendSignedCopyModal } from './SendSignedCopyModal';

interface WarningSignatureModalProps {
  open: boolean;
  onClose: () => void;
  workspaceOwnerId: string;
  language: AppLanguage;
  company: CompanySettings;
  warning: WarningRecord | null;
  employee?: Employee;
  employees: Employee[];
  teamMembers: TeamMember[];
  tickets: WarningSignatureTicket[];
}

function formatDateTimePt(iso?: string): string {
  return formatSignDateTimeWithSeconds(iso);
}

function buildSignUrl(token: string): string {
  return `${window.location.origin}/?sign=${encodeURIComponent(token)}`;
}

function getLatestTicketByRole(
  tickets: WarningSignatureTicket[],
  role: 'worker' | 'witness1' | 'witness2'
): WarningSignatureTicket | null {
  const matching = tickets
    .filter((t) => t.signerRole === role)
    .sort((a, b) => {
      const aSec =
        typeof (a.createdAt as { seconds?: number } | undefined)?.seconds === 'number'
          ? (a.createdAt as { seconds: number }).seconds
          : 0;
      const bSec =
        typeof (b.createdAt as { seconds?: number } | undefined)?.seconds === 'number'
          ? (b.createdAt as { seconds: number }).seconds
          : 0;
      return bSec - aSec;
    });
  return matching[0] || null;
}

export function WarningSignatureModal({
  open,
  onClose,
  workspaceOwnerId,
  company,
  warning,
  employee,
  employees,
  teamMembers,
  tickets,
}: WarningSignatureModalProps) {
  const emailWorkspace = useActiveClientEmailWorkspace();
  const smtpActive = isCustomSmtpActive(emailWorkspace);
  const hasToken = useGoogleWorkspaceConnected();
  const [connecting, setConnecting] = useState(false);

  // Worker email flow
  const [workerEmail, setWorkerEmail] = useState('');
  const [sendingWorker, setSendingWorker] = useState(false);
  const [workerSentMsg, setWorkerSentMsg] = useState<string | null>(null);

  // Refusal & 2 witnesses flow
  const [showWitnessForm, setShowWitnessForm] = useState(false);
  const [witness1Name, setWitness1Name] = useState('');
  const [witness1Email, setWitness1Email] = useState('');
  const [witness2Name, setWitness2Name] = useState('');
  const [witness2Email, setWitness2Email] = useState('');
  const [refusalContext, setRefusalContext] = useState('');
  const [sendingWitnesses, setSendingWitnesses] = useState(false);
  const [witnessSentMsg, setWitnessSentMsg] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendCopyOpen, setSendCopyOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const warningTickets = useMemo(
    () => (warning ? tickets.filter((t) => t.warningId === warning.id) : []),
    [tickets, warning]
  );

  const workerTicket = useMemo(
    () => getLatestTicketByRole(warningTickets, 'worker'),
    [warningTickets]
  );
  const witness1Ticket = useMemo(
    () => getLatestTicketByRole(warningTickets, 'witness1'),
    [warningTickets]
  );
  const witness2Ticket = useMemo(
    () => getLatestTicketByRole(warningTickets, 'witness2'),
    [warningTickets]
  );

  const candidateWitnesses = useMemo(() => {
    const map = new Map<string, { name: string; email: string; tag: string }>();
    const workerNorm = (employee?.email || workerEmail || '').trim().toLowerCase();
    for (const m of teamMembers) {
      const em = (m.email || '').trim().toLowerCase();
      if (em && em.includes('@') && em !== workerNorm) {
        map.set(em, { name: m.name, email: em, tag: m.title || 'Equipa / Instrutor' });
      }
    }
    for (const e of employees) {
      const em = (e.email || '').trim().toLowerCase();
      if (em && em.includes('@') && em !== workerNorm && !map.has(em)) {
        map.set(em, { name: e.fullName, email: em, tag: e.role || e.department || 'Trabalhador' });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  }, [teamMembers, employees, employee?.email, workerEmail]);

  useEffect(() => {
    if (!open || !warning) return;
    setWorkerEmail(employee?.email || workerTicket?.signerEmail || '');
    setError(null);
    setWorkerSentMsg(null);
    setWitnessSentMsg(null);
    setRefusalContext(
      workerTicket?.status === 'refused' && workerTicket.signerNote
        ? workerTicket.signerNote
        : ''
    );
    setShowWitnessForm(
      workerTicket?.status === 'refused' ||
        warning.signatureState === 'refused_pending_witnesses' ||
        warning.signatureState === 'witnessed_refusal'
    );
    if (witness1Ticket) {
      setWitness1Name(witness1Ticket.signerName);
      setWitness1Email(witness1Ticket.signerEmail);
    } else {
      setWitness1Name('');
      setWitness1Email('');
    }
    if (witness2Ticket) {
      setWitness2Name(witness2Ticket.signerName);
      setWitness2Email(witness2Ticket.signerEmail);
    } else {
      setWitness2Name('');
      setWitness2Email('');
    }
  }, [open, warning?.id]);

  if (!warning) return null;

  const isArchived = warning.status === 'Arquivada';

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

  const handleCopyLink = async (token: string) => {
    try {
      await navigator.clipboard.writeText(buildSignUrl(token));
      setCopiedId(token);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const handleSendWorkerSignatureEmail = async () => {
    if (isArchived) {
      setError('Esta advertência está arquivada e não permite novos pedidos de assinatura.');
      return;
    }
    const emailNorm = workerEmail.trim().toLowerCase();
    if (!emailNorm.includes('@')) {
      setError('Indique um endereço de e-mail válido para o(a) trabalhador(a).');
      return;
    }
    if (!smtpActive) {
      try {
        const token = await ensureWorkspaceGmailToken(auth.currentUser?.email || undefined, true);
        if (!token) {
          setError('Autorize a sua conta Google/Gmail antes de enviar o pedido de assinatura.');
          return;
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Autorize a sua conta Google/Gmail antes de enviar o pedido de assinatura.'
        );
        return;
      }
    }
    if (!warning.generatedContent?.trim()) {
      setError('Gere primeiro o texto formal da advertência antes de enviar para assinatura.');
      return;
    }

    setSendingWorker(true);
    setError(null);
    setWorkerSentMsg(null);

    const signToken = generateSecureSignToken();
    const expiresAtIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const signUrl = buildSignUrl(signToken);
    const issued = warning.issuedDate || todayIso();
    let ticketCreated = false;

    try {
      await setDoc(doc(db, 'warningSignatures', signToken), {
        ownerId: workspaceOwnerId,
        warningId: warning.id,
        warningCode: clampStr(warning.code, 40),
        companyName: clampStr(company.companyName || 'Entidade Empregadora', 160),
        companyNif: clampStr(company.nif, 40),
        companyCity: clampStr(company.city, 100),
        employeeName: clampStr(warning.employeeName, 160),
        employeeMec: clampStr(warning.employeeMec, 40),
        warningTitle: clampStr(`Advertência Escrita (${warning.templateType})`, 160),
        warningContent: clampStr(warning.generatedContent, 25000),
        issuedDate: clampStr(issued, 20),
        signerRole: 'worker',
        signerName: clampStr(warning.employeeName, 160),
        signerEmail: clampStr(emailNorm, 120),
        status: 'pending',
        signatureDataUrl: '',
        signerNote: '',
        signedAtIso: '',
        expiresAtIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ticketCreated = true;

      const { blob: pdfBlob, filename: pdfFilename } = await generatePdfBlob(
        buildSignedExportOptions()
      );
      const pdfBase64 = await blobToBase64(pdfBlob);

      const emailBody = [
        `Exmo(a). Sr(a). **${warning.employeeName}**,`,
        '',
        `Comunicamos que foi emitida uma **Advertência Escrita** com a referência **${warning.code}** (${warning.templateType} · Gravidade: ${warning.severity}), datada de **${formatDatePt(issued)}**, pela entidade empregadora **${company.companyName}**.`,
        '',
        `Segue em anexo o documento oficial em formato PDF (${pdfFilename}) com o logótipo, dados da empresa, assinatura e carimbo oficial.`,
        '',
        'Clique no botão **"Assinar Advertência"** abaixo para confirmar electronicamente a sua recepção e assinatura.',
        '',
        'Assim que confirmar, a plataforma registará automaticamente a data e hora da sua assinatura no seu registo disciplinar.',
      ].join('\n');

      await sendCompanyEmail({
        to: [emailNorm],
        subject: `[${company.companyName}] Advertência Escrita ${warning.code} — Assinatura Eletrónica`,
        bodyText: emailBody,
        companyName: company.companyName,
        autoAuthorizeGmail: true,
        ctaButtons: [
          {
            label: 'Assinar Advertência',
            url: signUrl,
            variant: 'primary',
          },
        ],
        attachments: [
          {
            filename: pdfFilename,
            mimeType: 'application/pdf',
            contentBase64: pdfBase64,
          },
        ],
      });

      await updateDoc(doc(db, 'warnings', warning.id), {
        status: warning.status === 'Rascunho' ? 'Emitida' : warning.status,
        issuedDate: issued,
        signatureState: 'pending_worker',
        updatedAt: serverTimestamp(),
      });

      setWorkerSentMsg(
        `E-mail com PDF oficial anexado e botão "Assinar Advertência" enviado com sucesso para ${emailNorm}.`
      );
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : 'Erro ao enviar pedido de assinatura.';
      if (!ticketCreated) {
        setError(reportFirestoreError(err, OperationType.CREATE, `warningSignatures/${signToken}`));
      } else {
        setError(
          `${rawMsg} (O link seguro de assinatura foi criado — pode copiá-lo no cartão acima.)`
        );
      }
    } finally {
      setSendingWorker(false);
    }
  };

  const handleSendWitnessEmails = async () => {
    if (isArchived) {
      setError('Esta advertência está arquivada e não permite novos envios para testemunhas.');
      return;
    }
    const w1Name = witness1Name.trim();
    const w1Email = witness1Email.trim().toLowerCase();
    const w2Name = witness2Name.trim();
    const w2Email = witness2Email.trim().toLowerCase();
    const workerNorm = (employee?.email || workerEmail || '').trim().toLowerCase();

    if (!w1Name || !w1Email.includes('@') || !w2Name || !w2Email.includes('@')) {
      setError('Indique o nome completo e um e-mail válido para ambas as testemunhas (1 e 2).');
      return;
    }
    if (w1Email === w2Email) {
      setError('As duas testemunhas devem ter endereços de e-mail distintos.');
      return;
    }
    if (workerNorm && (w1Email === workerNorm || w2Email === workerNorm)) {
      setError('O(A) próprio(a) trabalhador(a) advertido(a) não pode figurar como testemunha.');
      return;
    }
    if (!warning.generatedContent?.trim()) {
      setError('Gere primeiro o texto formal da advertência antes de notificar as testemunhas.');
      return;
    }
    if (!smtpActive) {
      try {
        const token = await ensureWorkspaceGmailToken(auth.currentUser?.email || undefined, true);
        if (!token) {
          setError('Autorize a sua conta Google/Gmail antes de notificar as testemunhas.');
          return;
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Autorize a sua conta Google/Gmail antes de notificar as testemunhas.'
        );
        return;
      }
    }

    setSendingWitnesses(true);
    setError(null);
    setWitnessSentMsg(null);

    const token1 = generateSecureSignToken();
    const token2 = generateSecureSignToken();
    const expiresAtIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const issued = warning.issuedDate || todayIso();
    const refusalNoteClean = clampStr(
      refusalContext.trim() ||
        'O(A) trabalhador(a) recebeu a advertência mas recusou-se a assiná-la.',
      500
    );
    let ticketsCreated = false;

    try {
      const basePayload = {
        ownerId: workspaceOwnerId,
        warningId: warning.id,
        warningCode: clampStr(warning.code, 40),
        companyName: clampStr(company.companyName || 'Entidade Empregadora', 160),
        companyNif: clampStr(company.nif, 40),
        companyCity: clampStr(company.city, 100),
        employeeName: clampStr(warning.employeeName, 160),
        employeeMec: clampStr(warning.employeeMec, 40),
        warningTitle: clampStr(`Advertência Escrita (${warning.templateType})`, 160),
        warningContent: clampStr(warning.generatedContent, 25000),
        issuedDate: clampStr(issued, 20),
        status: 'pending' as const,
        signatureDataUrl: '',
        signerNote: '',
        signedAtIso: '',
        expiresAtIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const witnessBatch = writeBatch(db);
      // If an open pending worker ticket exists, mark it refused atomically alongside witness ticket creation
      if (workerTicket && workerTicket.status === 'pending') {
        witnessBatch.update(doc(db, 'warningSignatures', workerTicket.id), {
          status: 'refused',
          signatureDataUrl: '',
          signerNote: refusalNoteClean,
          signedAtIso: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
      }
      witnessBatch.set(doc(db, 'warningSignatures', token1), {
        ...basePayload,
        signerRole: 'witness1',
        signerName: clampStr(w1Name, 160),
        signerEmail: clampStr(w1Email, 120),
      });
      witnessBatch.set(doc(db, 'warningSignatures', token2), {
        ...basePayload,
        signerRole: 'witness2',
        signerName: clampStr(w2Name, 160),
        signerEmail: clampStr(w2Email, 120),
      });
      await witnessBatch.commit();
      ticketsCreated = true;

      const { blob: witnessPdfBlob, filename: witnessPdfFilename } = await generatePdfBlob(
        buildSignedExportOptions()
      );
      const witnessPdfBase64 = await blobToBase64(witnessPdfBlob);
      const witnessAttachment = [
        {
          filename: witnessPdfFilename,
          mimeType: 'application/pdf',
          contentBase64: witnessPdfBase64,
        },
      ];

      const buildWitnessBody = (witnessLabel: string, witnessName: string) =>
        [
          `Exmo(a). Sr(a). **${witnessName}**,`,
          '',
          `Foi designado(a) como **${witnessLabel}** relativamente à entrega da Advertência Escrita **${warning.code}** ao(à) trabalhador(a) **${warning.employeeName}**${warning.employeeMec ? ` (Nº Mec. ${warning.employeeMec})` : ''}.`,
          '',
          `> ${refusalNoteClean}`,
          '',
          `Segue em anexo o documento oficial em formato PDF (${witnessPdfFilename}) para consulta.`,
          '',
          'Por favor, clique no botão abaixo para **assinar electronicamente na qualidade de testemunha**, atestando que o(a) trabalhador(a) recebeu a advertência mas recusou-se a assiná-la.',
        ].join('\n');

      await sendCompanyEmail({
        to: [w1Email],
        subject: `[${company.companyName}] Assinatura de Testemunha 1 — Recusa de Advertência ${warning.code}`,
        bodyText: buildWitnessBody('Testemunha 1', w1Name),
        companyName: company.companyName,
        ctaButtons: [
          {
            label: 'Assinar como Testemunha 1',
            url: buildSignUrl(token1),
            variant: 'primary',
          },
        ],
        attachments: witnessAttachment,
      });

      await sendCompanyEmail({
        to: [w2Email],
        subject: `[${company.companyName}] Assinatura de Testemunha 2 — Recusa de Advertência ${warning.code}`,
        bodyText: buildWitnessBody('Testemunha 2', w2Name),
        companyName: company.companyName,
        autoAuthorizeGmail: true,
        ctaButtons: [
          {
            label: 'Assinar como Testemunha 2',
            url: buildSignUrl(token2),
            variant: 'primary',
          },
        ],
        attachments: witnessAttachment,
      });

      await updateDoc(doc(db, 'warnings', warning.id), {
        status: warning.status === 'Rascunho' ? 'Emitida' : warning.status,
        issuedDate: issued,
        signatureState: 'refused_pending_witnesses',
        updatedAt: serverTimestamp(),
      });

      setWitnessSentMsg(
        `Notificações com PDF oficial anexado e botão de assinatura enviadas com sucesso às 2 testemunhas (${w1Email} e ${w2Email}).`
      );
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : 'Erro ao notificar as testemunhas.';
      if (!ticketsCreated) {
        setError(reportFirestoreError(err, OperationType.CREATE, 'warningSignatures'));
      } else {
        setError(
          `${rawMsg} (Os links das testemunhas foram criados — pode copiá-los nos cartões acima.)`
        );
      }
    } finally {
      setSendingWitnesses(false);
    }
  };

  const witnessesSignedCount =
    (witness1Ticket?.status === 'signed' ? 1 : 0) + (witness2Ticket?.status === 'signed' ? 1 : 0);

  const canSendSignedCopy =
    workerTicket?.status === 'signed' ||
    (workerTicket?.status === 'refused' && witnessesSignedCount === 2);

  const buildWorkerSignatureInfo = (): WorkerSignatureReceiptInfo | undefined => {
    if (workerTicket?.status === 'signed') {
      return {
        status: 'signed',
        signedAtIso: workerTicket.signedAtIso,
        signatureDataUrl: workerTicket.signatureDataUrl,
        signerNote: workerTicket.signerNote,
        signerName: workerTicket.signerName || warning.employeeName,
        documentKind: 'warning',
        verificationCode: workerTicket.id.slice(0, 12).toUpperCase(),
      };
    }
    if (workerTicket?.status === 'refused' || witness1Ticket || witness2Ticket) {
      return {
        status: 'refused',
        signedAtIso: workerTicket?.signedAtIso,
        signerNote: workerTicket?.signerNote,
        signerName: warning.employeeName,
        documentKind: 'warning',
        witnesses: [
          ...(witness1Ticket
            ? [
                {
                  roleLabel: 'Testemunha 1',
                  name: witness1Ticket.signerName,
                  email: witness1Ticket.signerEmail,
                  signedAtIso: witness1Ticket.signedAtIso,
                  signatureDataUrl: witness1Ticket.signatureDataUrl,
                },
              ]
            : []),
          ...(witness2Ticket
            ? [
                {
                  roleLabel: 'Testemunha 2',
                  name: witness2Ticket.signerName,
                  email: witness2Ticket.signerEmail,
                  signedAtIso: witness2Ticket.signedAtIso,
                  signatureDataUrl: witness2Ticket.signatureDataUrl,
                },
              ]
            : []),
        ],
      };
    }
    return undefined;
  };

  const buildSignedExportOptions = (): ExportDocumentOptions => {
    const issuerMember = teamMembers.find(
      (m) => m.email.toLowerCase() === (warning.issuerEmail || '').toLowerCase()
    );
    return {
      documentTitle: `Advertência Escrita — ${warning.code}`,
      referenceCode: warning.code,
      issuedDate: warning.issuedDate || todayIso(),
      content: warning.generatedContent,
      company,
      employeeName: warning.employeeName,
      employeeMec: warning.employeeMec,
      signerName: issuerMember?.name || warning.issuerName || company.legalRepresentative,
      signerRole: issuerMember?.title || company.legalRepresentativeRole,
      signerSignatureUrl: issuerMember?.signatureDataUrl || company.signatureDataUrl,
      includeWorkerReceipt: true,
      workerSignatureInfo: buildWorkerSignatureInfo(),
      labels: I18N.pt.document,
    };
  };

  const handleDownloadSignedPdf = async () => {
    setDownloadingPdf(true);
    setError(null);
    try {
      await exportDocumentToPdf(buildSignedExportOptions());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar PDF assinado.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      title={`Assinatura Eletrónica — ${warning.code}`}
      subtitle={`${warning.employeeName}${warning.employeeMec ? ` (Nº Mec. ${warning.employeeMec})` : ''} · ${warning.templateType}`}
      size="xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
        >
          Fechar
        </button>
      }
    >
      <div className="space-y-6">
        {isArchived && (
          <div className="p-3.5 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-700 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              Esta advertência encontra-se <strong>Arquivada</strong> (apenas leitura). Os registos
              de assinatura abaixo são mantidos para auditoria.
            </span>
          </div>
        )}

        {/* Gmail Authorization Notice */}
        {!isArchived && !smtpActive &&
          (hasToken ? (
            <div className="px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Gmail conectado</span>
              </div>
              <button
                type="button"
                disabled={sendingWorker || sendingWitnesses}
                onClick={handleDisconnectGmail}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md shrink-0 disabled:opacity-50"
              >
                Desconectar
              </button>
            </div>
          ) : (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-slate-700">
                <Mail className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
                <p>
                  Ligue a sua conta Google (Gmail) para enviar o botão de assinatura diretamente para
                  o trabalhador ou para as 2 testemunhas.
                </p>
              </div>
              <button
                type="button"
                disabled={connecting}
                onClick={handleConnectGmail}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shrink-0"
              >
                {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5 text-blue-900" />}
                Autorizar Gmail
              </button>
            </div>
          ))}

        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* Live Signature Status Timeline */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Worker Card */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <FileSignature className="w-3.5 h-3.5 text-blue-900" />
                Trabalhador(a)
              </span>
              {workerTicket?.status === 'signed' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Assinou
                </span>
              ) : workerTicket?.status === 'refused' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                  <XCircle className="w-3.5 h-3.5" /> Recusou
                </span>
              ) : workerTicket?.status === 'pending' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                  <Clock className="w-3.5 h-3.5" /> Aguardando
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">Não enviado</span>
              )}
            </div>
            <p className="text-xs font-medium text-slate-900 truncate">{warning.employeeName}</p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {workerTicket?.signerEmail || employee?.email || 'Sem e-mail'}
            </p>
            {workerTicket?.signedAtIso && (
              <p className="text-[11px] text-slate-500">
                Registo: <span className="font-mono">{formatDateTimePt(workerTicket.signedAtIso)}</span>
              </p>
            )}
            {workerTicket?.signatureDataUrl && (
              <div className="pt-1">
                <img
                  src={workerTicket.signatureDataUrl}
                  alt="Assinatura do trabalhador"
                  className="h-10 bg-white border border-slate-200 rounded px-1.5 py-0.5 object-contain"
                />
              </div>
            )}
            {workerTicket?.status === 'pending' && (
              <button
                type="button"
                onClick={() => handleCopyLink(workerTicket.id)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-900 hover:underline pt-1"
              >
                {copiedId === workerTicket.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === workerTicket.id ? 'Link copiado' : 'Copiar link de assinatura'}
              </button>
            )}
          </div>

          {/* Witness 1 Card */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-slate-600" />
                Testemunha 1
              </span>
              {witness1Ticket?.status === 'signed' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Assinou
                </span>
              ) : witness1Ticket?.status === 'pending' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                  <Clock className="w-3.5 h-3.5" /> Aguardando
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">Opcional (recusa)</span>
              )}
            </div>
            <p className="text-xs font-medium text-slate-900 truncate">
              {witness1Ticket?.signerName || 'Não acionada'}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {witness1Ticket?.signerEmail || '—'}
            </p>
            {witness1Ticket?.signedAtIso && (
              <p className="text-[11px] text-slate-500">
                Assinado: <span className="font-mono">{formatDateTimePt(witness1Ticket.signedAtIso)}</span>
              </p>
            )}
            {witness1Ticket?.status === 'pending' && (
              <button
                type="button"
                onClick={() => handleCopyLink(witness1Ticket.id)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-900 hover:underline pt-1"
              >
                {copiedId === witness1Ticket.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === witness1Ticket.id ? 'Link copiado' : 'Copiar link Testemunha 1'}
              </button>
            )}
          </div>

          {/* Witness 2 Card */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-slate-600" />
                Testemunha 2
              </span>
              {witness2Ticket?.status === 'signed' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Assinou
                </span>
              ) : witness2Ticket?.status === 'pending' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                  <Clock className="w-3.5 h-3.5" /> Aguardando
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">Opcional (recusa)</span>
              )}
            </div>
            <p className="text-xs font-medium text-slate-900 truncate">
              {witness2Ticket?.signerName || 'Não acionada'}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {witness2Ticket?.signerEmail || '—'}
            </p>
            {witness2Ticket?.signedAtIso && (
              <p className="text-[11px] text-slate-500">
                Assinado: <span className="font-mono">{formatDateTimePt(witness2Ticket.signedAtIso)}</span>
              </p>
            )}
            {witness2Ticket?.status === 'pending' && (
              <button
                type="button"
                onClick={() => handleCopyLink(witness2Ticket.id)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-900 hover:underline pt-1"
              >
                {copiedId === witness2Ticket.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === witness2Ticket.id ? 'Link copiado' : 'Copiar link Testemunha 2'}
              </button>
            )}
          </div>
        </div>

        {/* SECTION 3 (Shown prominently once signed or witnessed): Send Certified PDF Attachment */}
        {canSendSignedCopy && workerTicket && (
          <section className="border border-emerald-300 bg-emerald-50/50 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-emerald-950 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Advertência Certificada — Enviar Anexo PDF Assinado
                </h3>
                <p className="text-xs font-medium text-emerald-900">
                  {workerTicket.status === 'signed'
                    ? formatElectronicSignatureDeclaration(
                        workerTicket.signerName || warning.employeeName,
                        workerTicket.signedAtIso
                      )
                    : `Recusa registada em ${formatSignDateTimeWithSeconds(workerTicket.signedAtIso)} e atestada por 2 testemunhas.`}
                </p>
                {workerTicket.signedCopySentAtIso && (
                  <p className="text-[11px] text-emerald-800">
                    Anexo PDF enviado por e-mail em{' '}
                    <strong className="font-mono">
                      {formatSignDateTimeWithSeconds(workerTicket.signedCopySentAtIso)}
                    </strong>
                    .
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={handleDownloadSignedPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg"
                >
                  {downloadingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Descarregar PDF
                </button>
                <button
                  type="button"
                  onClick={() => setSendCopyOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  {workerTicket.signedCopySentAtIso
                    ? 'Reenviar Anexo PDF por E-mail'
                    : 'Enviar Anexo PDF por E-mail'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 1: Send Warning for Worker E-Signature */}
        {!isArchived && workerTicket?.status !== 'signed' && (
          <section className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Enviar Advertência ao Trabalhador por E-mail (Botão “Assinar”)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  O trabalhador recebe o e-mail oficial com o botão “Assinar Advertência”. Ao clicar
                  e confirmar, a app recebe a confirmação em tempo real.
                </p>
              </div>
            </div>

            {workerSentMsg && (
              <div className="p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                {workerSentMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-7">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  E-mail do(a) Trabalhador(a) *
                </label>
                <input
                  type="email"
                  value={workerEmail}
                  onChange={(e) => setWorkerEmail(e.target.value)}
                  placeholder="trabalhador@empresa.co.ao"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div className="sm:col-span-5">
                <button
                  type="button"
                  disabled={(!smtpActive && !hasToken) || sendingWorker || !workerEmail.includes('@')}
                  onClick={handleSendWorkerSignatureEmail}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {sendingWorker ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {workerTicket ? 'Reenviar E-mail de Assinatura' : 'Confirmar e Enviar p/ Assinatura'}
                </button>
              </div>
            </div>

            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-start gap-2 text-[11px] text-amber-950">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Confirmação de envio: ao clicar no botão acima, será enviado 1 e-mail via Gmail para{' '}
                <strong className="font-mono">{workerEmail || '—'}</strong> contendo um link único
                e seguro para assinatura eletrónica da advertência <strong>{warning.code}</strong>.
              </span>
            </div>
          </section>
        )}

        {/* SECTION 2: Worker Refusal -> Trigger 2 Witnesses */}
        {!isArchived && workerTicket?.status !== 'signed' && (
          <section
            className={`border rounded-xl p-5 space-y-4 ${
              workerTicket?.status === 'refused'
                ? 'border-red-300 bg-red-50/30'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-red-700" />
                  2. Recusa de Assinatura — Notificação de 2 Testemunhas por E-mail
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {workerTicket?.status === 'refused'
                    ? 'O(A) trabalhador(a) recusou assinar a advertência. Selecione 2 testemunhas para receberem e-mail e assinarem comprovando a entrega e a recusa.'
                    : 'Caso o(a) trabalhador(a) se negue a assinar (presencialmente ou por e-mail), acione 2 testemunhas para atestar a entrega e recusa.'}
                </p>
              </div>
              {!showWitnessForm && (
                <button
                  type="button"
                  onClick={() => setShowWitnessForm(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-800 bg-white border border-red-300 hover:bg-red-50 rounded-lg shrink-0"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Acionar 2 Testemunhas
                </button>
              )}
            </div>

            {witnessesSignedCount === 2 && (
              <div className="p-3.5 text-xs text-emerald-950 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>Comprovação completa (2/2):</strong> Ambas as testemunhas assinaram
                  atestando que o(a) trabalhador(a) recebeu a advertência e recusou-se a assiná-la.
                  O documento A4/PDF/DOCX já inclui automaticamente o bloco das 2 testemunhas.
                </span>
              </div>
            )}

            {witnessSentMsg && (
              <div className="p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                {witnessSentMsg}
              </div>
            )}

            {showWitnessForm && witnessesSignedCount < 2 && (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Witness 1 */}
                  <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2.5">
                    <p className="text-xs font-semibold text-slate-800">Testemunha 1 *</p>
                    {candidateWitnesses.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const found = candidateWitnesses.find((c) => c.email === e.target.value);
                          if (found) {
                            setWitness1Name(found.name);
                            setWitness1Email(found.email);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                      >
                        <option value="">Selecionar rapidamente da equipa / trabalhadores...</option>
                        {candidateWitnesses.map((c) => (
                          <option key={`w1-${c.email}`} value={c.email}>
                            {c.name} ({c.tag}) — {c.email}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={witness1Name}
                      onChange={(e) => setWitness1Name(e.target.value)}
                      placeholder="Nome completo da Testemunha 1"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="email"
                      value={witness1Email}
                      onChange={(e) => setWitness1Email(e.target.value)}
                      placeholder="email.testemunha1@empresa.co.ao"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>

                  {/* Witness 2 */}
                  <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2.5">
                    <p className="text-xs font-semibold text-slate-800">Testemunha 2 *</p>
                    {candidateWitnesses.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const found = candidateWitnesses.find((c) => c.email === e.target.value);
                          if (found) {
                            setWitness2Name(found.name);
                            setWitness2Email(found.email);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                      >
                        <option value="">Selecionar rapidamente da equipa / trabalhadores...</option>
                        {candidateWitnesses.map((c) => (
                          <option key={`w2-${c.email}`} value={c.email}>
                            {c.name} ({c.tag}) — {c.email}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={witness2Name}
                      onChange={(e) => setWitness2Name(e.target.value)}
                      placeholder="Nome completo da Testemunha 2"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="email"
                      value={witness2Email}
                      onChange={(e) => setWitness2Email(e.target.value)}
                      placeholder="email.testemunha2@empresa.co.ao"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nota sobre a entrega e recusa (incluída no e-mail das testemunhas)
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={refusalContext}
                    onChange={(e) => setRefusalContext(e.target.value)}
                    placeholder="Ex.: O(A) trabalhador(a) recebeu a advertência na presença das testemunhas mas recusou-se a assiná-la."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-start gap-2 text-[11px] text-amber-950">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Confirmação de envio: serão enviados 2 e-mails individuais via Gmail — um para{' '}
                    <strong className="font-mono">{witness1Email || 'Testemunha 1'}</strong> e outro
                    para <strong className="font-mono">{witness2Email || 'Testemunha 2'}</strong> —
                    cada um com botão próprio para assinar como testemunha da recusa.
                  </span>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={
                      (!smtpActive && !hasToken) ||
                      sendingWitnesses ||
                      !witness1Name.trim() ||
                      !witness1Email.includes('@') ||
                      !witness2Name.trim() ||
                      !witness2Email.includes('@')
                    }
                    onClick={handleSendWitnessEmails}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                  >
                    {sendingWitnesses ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Confirmar e Notificar 2 Testemunhas por E-mail
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </Modal>

    {canSendSignedCopy && workerTicket && (
      <SendSignedCopyModal
        open={sendCopyOpen}
        onClose={() => setSendCopyOpen(false)}
        documentKind="warning"
        collectionName="warningSignatures"
        ticketId={workerTicket.id}
        referenceCode={warning.code}
        documentTitle={`Advertência Escrita — ${warning.code}`}
        company={company}
        workerName={workerTicket.signerName || warning.employeeName}
        workerEmail={workerTicket.signerEmail || employee?.email || ''}
        extraCcEmail={warning.issuerEmail || company.email}
        signedAtIso={workerTicket.signedAtIso}
        alreadySentAtIso={workerTicket.signedCopySentAtIso}
        isWitnessedRefusal={workerTicket.status === 'refused'}
        exportOptions={buildSignedExportOptions()}
      />
    )}
    </>
  );
}
