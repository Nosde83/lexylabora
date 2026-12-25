import React, { useEffect, useRef, useState } from 'react';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  Eraser,
  FileSignature,
  Loader2,
  Printer,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { db } from '../firebase';
import {
  clampStr,
  type CompanySettings,
  type ConvocationSignatureTicket,
  type SignatureDocumentKind,
  type WarningSignatureRole,
  type WarningSignatureStatus,
  type WarningSignatureTicket,
} from '../types';
import {
  exportDocumentToPdf,
  formatElectronicSignatureDeclaration,
  formatSignDateTimeWithSeconds,
} from '../utils/documentExport';
import { I18N } from '../utils/i18n';
import { formatDatePt } from '../utils/lgtData';
import { LEXLABORA_LOGO_URL } from '../utils/notificationEngine';
import { RichLegalText } from './RichLegalText';

interface PublicWarningSignViewProps {
  token: string;
  docKind?: SignatureDocumentKind;
}

interface UnifiedPublicTicket {
  id: string;
  docKind: SignatureDocumentKind;
  referenceCode: string;
  documentTitle: string;
  documentContent: string;
  companyName: string;
  companyNif: string;
  companyCity: string;
  employeeName: string;
  employeeMec: string;
  issuedDate: string;
  interviewDate?: string;
  interviewTime?: string;
  interviewLocation?: string;
  signerRole: WarningSignatureRole;
  signerName: string;
  signerEmail: string;
  status: WarningSignatureStatus;
  signatureDataUrl: string;
  signerNote: string;
  signedAtIso: string;
  expiresAtIso: string;
}

export function PublicWarningSignView({
  token,
  docKind = 'warning',
}: PublicWarningSignViewProps) {
  const [ticket, setTicket] = useState<UnifiedPublicTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [declarationChecked, setDeclarationChecked] = useState(false);
  const [signerNote, setSignerNote] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [showRefusePanel, setShowRefusePanel] = useState(false);
  const [refusalReason, setRefusalReason] = useState('');
  const [submitting, setSubmitting] = useState<'sign' | 'refuse' | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const collectionName =
    docKind === 'convocation' ? 'convocationSignatures' : 'warningSignatures';

  useEffect(() => {
    let active = true;
    const loadTicket = async () => {
      if (!/^[a-zA-Z0-9_-]{24,128}$/.test(token)) {
        if (active) {
          setLoadError('O link de assinatura é inválido ou incompleto.');
          setLoading(false);
        }
        return;
      }
      try {
        const snap = await getDoc(doc(db, collectionName, token));
        if (!active) return;
        if (!snap.exists()) {
          setLoadError(
            'Pedido de assinatura não encontrado. Verifique o link recebido por e-mail ou contacte os Recursos Humanos.'
          );
        } else if (docKind === 'convocation') {
          const data = snap.data() as Omit<ConvocationSignatureTicket, 'id'>;
          setTicket({
            id: snap.id,
            docKind: 'convocation',
            referenceCode: data.processCode,
            documentTitle: data.convocationTitle,
            documentContent: data.convocationContent,
            companyName: data.companyName,
            companyNif: data.companyNif,
            companyCity: data.companyCity,
            employeeName: data.employeeName,
            employeeMec: data.employeeMec,
            issuedDate: data.issuedDate,
            interviewDate: data.interviewDate,
            interviewTime: data.interviewTime,
            interviewLocation: data.interviewLocation,
            signerRole: data.signerRole,
            signerName: data.signerName,
            signerEmail: data.signerEmail,
            status: data.status,
            signatureDataUrl: data.signatureDataUrl,
            signerNote: data.signerNote,
            signedAtIso: data.signedAtIso,
            expiresAtIso: data.expiresAtIso,
          });
        } else {
          const data = snap.data() as Omit<WarningSignatureTicket, 'id'>;
          setTicket({
            id: snap.id,
            docKind: 'warning',
            referenceCode: data.warningCode,
            documentTitle: data.warningTitle,
            documentContent: data.warningContent,
            companyName: data.companyName,
            companyNif: data.companyNif,
            companyCity: data.companyCity,
            employeeName: data.employeeName,
            employeeMec: data.employeeMec,
            issuedDate: data.issuedDate,
            signerRole: data.signerRole,
            signerName: data.signerName,
            signerEmail: data.signerEmail,
            status: data.status,
            signatureDataUrl: data.signatureDataUrl,
            signerNote: data.signerNote,
            signedAtIso: data.signedAtIso,
            expiresAtIso: data.expiresAtIso,
          });
        }
      } catch (err: unknown) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? `Não foi possível carregar o documento: ${err.message}`
            : 'Não foi possível carregar o pedido de assinatura.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadTicket();
    return () => {
      active = false;
    };
  }, [token, collectionName, docKind]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    const png = canvasRef.current.toDataURL('image/png');
    if (png.length <= 95000) {
      setSignatureDataUrl(png);
    } else {
      setSignatureDataUrl(canvasRef.current.toDataURL('image/jpeg', 0.72).slice(0, 95000));
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureDataUrl('');
  };

  const handleConfirmSign = async () => {
    if (!ticket || ticket.status !== 'pending') return;
    if (!declarationChecked) {
      setSubmitError('Marque a caixa de declaração antes de confirmar a assinatura.');
      return;
    }

    setSubmitting('sign');
    setSubmitError(null);
    const signedAtIso = new Date().toISOString();

    try {
      await updateDoc(doc(db, collectionName, token), {
        status: 'signed',
        signatureDataUrl: clampStr(signatureDataUrl, 98000),
        signerNote: clampStr(signerNote, 500),
        signedAtIso,
        updatedAt: serverTimestamp(),
      });
      setTicket((prev) =>
        prev
          ? {
              ...prev,
              status: 'signed',
              signatureDataUrl: clampStr(signatureDataUrl, 98000),
              signerNote: clampStr(signerNote, 500),
              signedAtIso,
            }
          : prev
      );
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? `Não foi possível registar a assinatura: ${err.message}`
          : 'Erro ao confirmar assinatura. Tente novamente.'
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleConfirmRefusal = async () => {
    if (!ticket || ticket.status !== 'pending' || ticket.signerRole !== 'worker') return;
    setSubmitting('refuse');
    setSubmitError(null);
    const signedAtIso = new Date().toISOString();
    const defaultRefusalMsg =
      ticket.docKind === 'convocation'
        ? 'O(A) trabalhador(a) declarou recusa de assinatura da convocatória por e-mail.'
        : 'O(A) trabalhador(a) declarou recusa de assinatura por e-mail.';

    try {
      await updateDoc(doc(db, collectionName, token), {
        status: 'refused',
        signatureDataUrl: '',
        signerNote: clampStr(refusalReason.trim() || defaultRefusalMsg, 500),
        signedAtIso,
        updatedAt: serverTimestamp(),
      });
      setTicket((prev) =>
        prev
          ? {
              ...prev,
              status: 'refused',
              signatureDataUrl: '',
              signerNote: clampStr(refusalReason.trim() || defaultRefusalMsg, 500),
              signedAtIso,
            }
          : prev
      );
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? `Não foi possível registar a recusa: ${err.message}`
          : 'Erro ao registar a recusa de assinatura.'
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleDownloadSignedPdf = async () => {
    if (!ticket) return;
    setDownloadingPdf(true);
    try {
      const minimalCompany: CompanySettings = {
        ownerId: 'public',
        companyName: ticket.companyName,
        nif: ticket.companyNif,
        address: '',
        city: ticket.companyCity,
        phone: '',
        email: '',
        website: '',
        legalRepresentative: ticket.companyName,
        legalRepresentativeRole: 'Entidade Empregadora',
        instructorDefault: '',
        logoDataUrl: '',
        signatureDataUrl: '',
        stampDataUrl: '',
        stampText: 'RECURSOS HUMANOS',
        warningPrefix: 'ADV',
        pdPrefix: 'PD',
        nextWarningNumber: 1,
        nextPdNumber: 1,
        convocationMinDays: 3,
        decisionMaxDays: 30,
        prescriptionDays: 22,
      };
      await exportDocumentToPdf({
        documentTitle: ticket.documentTitle,
        referenceCode: ticket.referenceCode,
        issuedDate: ticket.issuedDate,
        content: ticket.documentContent,
        company: minimalCompany,
        employeeName: ticket.employeeName,
        employeeMec: ticket.employeeMec,
        includeWorkerReceipt: true,
        workerSignatureInfo:
          ticket.status === 'signed'
            ? {
                status: 'signed',
                signedAtIso: ticket.signedAtIso,
                signatureDataUrl: ticket.signatureDataUrl,
                signerNote: ticket.signerNote,
                signerName: ticket.signerName,
                documentKind: ticket.docKind,
                verificationCode: ticket.id.slice(0, 12).toUpperCase(),
              }
            : ticket.status === 'refused'
            ? {
                status: 'refused',
                signedAtIso: ticket.signedAtIso,
                signerNote: ticket.signerNote,
                signerName: ticket.employeeName,
                documentKind: ticket.docKind,
              }
            : undefined,
        labels: I18N.pt.document,
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const isConvocation = docKind === 'convocation';
  const docLabelNoun = isConvocation ? 'Convocatória' : 'Advertência Escrita';
  const isWitness = ticket?.signerRole === 'witness1' || ticket?.signerRole === 'witness2';
  const witnessLabel = ticket?.signerRole === 'witness1' ? 'Testemunha 1' : 'Testemunha 2';
  const isExpired =
    ticket?.status === 'pending' &&
    Boolean(ticket.expiresAtIso) &&
    new Date(ticket.expiresAtIso).getTime() < Date.now();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 py-6 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Top Institutional Bar */}
        <header className="no-print flex items-center justify-between gap-4 bg-slate-900 text-white px-5 py-3.5 rounded-xl shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[22%] bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={LEXLABORA_LOGO_URL}
                alt="Lexylabora"
                className="w-full h-full object-contain scale-[1.04]"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm tracking-tight truncate">
                Lexylabora · Portal de Assinatura Electrónica
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                Compliance Laboral · Conforme Legislação Laboral Vigente (Angola)
              </p>
            </div>
          </div>
          {ticket && (
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              {ticket.status === 'signed' && (
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={handleDownloadSignedPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg"
                >
                  {downloadingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  PDF Assinado
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir
              </button>
            </div>
          )}
        </header>

        {loading && (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-blue-900 mx-auto" />
            <p className="text-sm text-slate-600">
              A carregar documento oficial para assinatura...
            </p>
          </div>
        )}

        {!loading && loadError && (
          <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-3">
            <XCircle className="w-10 h-10 text-red-600 mx-auto" />
            <h1 className="text-lg font-bold text-slate-900">Link de Assinatura Indisponível</h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">{loadError}</p>
          </div>
        )}

        {!loading && ticket && (
          <>
            {/* Status Banner for Completed / Refused / Expired */}
            {ticket.status === 'signed' && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex items-start gap-3.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-2 text-sm flex-1 min-w-0">
                  <h2 className="font-bold text-emerald-950">
                    {isWitness
                      ? `Assinatura de ${witnessLabel} Registada com Sucesso`
                      : `${docLabelNoun} Assinada com Sucesso`}
                  </h2>
                  <p className="text-xs font-semibold text-emerald-950 bg-white border border-emerald-200 rounded-lg px-3 py-2">
                    {formatElectronicSignatureDeclaration(ticket.signerName, ticket.signedAtIso)}
                  </p>
                  <p className="text-xs text-emerald-900 leading-relaxed">
                    A confirmação foi transmitida automaticamente à entidade empregadora (
                    <strong>{ticket.companyName}</strong>).
                  </p>
                  <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-emerald-950">
                    <p>
                      <span className="text-emerald-700">Signatário:</span>{' '}
                      <strong>{ticket.signerName}</strong> ({ticket.signerEmail})
                    </p>
                    <p>
                      <span className="text-emerald-700">Data/Hora:</span>{' '}
                      <strong className="font-mono">
                        {formatSignDateTimeWithSeconds(ticket.signedAtIso)}
                      </strong>
                    </p>
                    <p>
                      <span className="text-emerald-700">Referência:</span>{' '}
                      <strong className="font-mono">{ticket.referenceCode}</strong>
                    </p>
                    <p>
                      <span className="text-emerald-700">Comprovativo:</span>{' '}
                      <strong className="font-mono">{ticket.id.slice(0, 12).toUpperCase()}</strong>
                    </p>
                  </div>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={downloadingPdf}
                      onClick={handleDownloadSignedPdf}
                      className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                    >
                      {downloadingPdf ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      Descarregar Comprovativo Assinado (PDF)
                    </button>
                  </div>
                  {ticket.signatureDataUrl && (
                    <div className="pt-2">
                      <p className="text-[11px] text-emerald-800 mb-1">
                        Assinatura digital registada:
                      </p>
                      <div className="inline-block bg-white border border-emerald-200 rounded-lg p-2">
                        <img
                          src={ticket.signatureDataUrl}
                          alt="Assinatura registada"
                          className="h-14 w-auto object-contain"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {ticket.status === 'refused' && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex items-start gap-3.5">
                <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <h2 className="font-bold text-amber-950">Recusa de Assinatura Registada</h2>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    Foi registado que o(a) trabalhador(a) <strong>{ticket.employeeName}</strong>{' '}
                    tomou conhecimento da {docLabelNoun} <strong>{ticket.referenceCode}</strong> em{' '}
                    <span className="font-mono">
                      {formatSignDateTimeWithSeconds(ticket.signedAtIso)}
                    </span>
                    , mas optou por recusar a assinatura. A entidade empregadora foi notificada para
                    acionar a assinatura de 2 (duas) testemunhas comprovativas da entrega.
                  </p>
                  {ticket.signerNote && (
                    <p className="text-xs text-amber-950 pt-1">
                      <strong>Observação registada:</strong> {ticket.signerNote}
                    </p>
                  )}
                </div>
              </div>
            )}

            {isExpired && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex items-start gap-3">
                <XCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="text-xs text-red-900">
                  <p className="font-semibold">Este pedido de assinatura expirou.</p>
                  <p className="mt-1">
                    Contacte os Recursos Humanos de {ticket.companyName} para solicitar um novo
                    envio.
                  </p>
                </div>
              </div>
            )}

            {/* Official Document Sheet */}
            <article className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              {/* Company Letterhead */}
              <div className="px-6 sm:px-10 py-6 border-b-2 border-slate-900 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-base font-bold text-slate-950 truncate">
                      {ticket.companyName}
                    </h1>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {ticket.companyNif ? `NIF: ${ticket.companyNif}` : 'Entidade Empregadora'}
                      {ticket.companyCity ? ` · ${ticket.companyCity}` : ''}
                    </p>
                  </div>
                </div>
                <div className="sm:text-right shrink-0">
                  <p className="text-[11px] font-medium text-slate-500">Referência</p>
                  <p className="text-sm font-mono font-bold text-slate-900">
                    {ticket.referenceCode}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Data: {formatDatePt(ticket.issuedDate)}
                  </p>
                </div>
              </div>

              {/* Role Context Strip */}
              <div className="px-6 sm:px-10 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-slate-500">Trabalhador(a): </span>
                  <span className="font-semibold text-slate-900">{ticket.employeeName}</span>
                  {ticket.employeeMec && (
                    <span className="text-slate-500 font-mono">
                      {' '}
                      (Nº Mec. {ticket.employeeMec})
                    </span>
                  )}
                </div>
                <div className="font-medium text-blue-900">
                  {isWitness
                    ? `Qualidade: ${witnessLabel} de Recusa`
                    : 'Destinatário: Trabalhador(a)'}
                </div>
              </div>

              {/* Interview Schedule Strip for Convocations */}
              {isConvocation && (ticket.interviewDate || ticket.interviewLocation) && (
                <div className="px-6 sm:px-10 py-3 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center gap-4 text-xs text-blue-950">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Calendar className="w-3.5 h-3.5 text-blue-800" />
                    Entrevista Disciplinar:
                  </span>
                  {ticket.interviewDate && (
                    <span>
                      Data:{' '}
                      <strong className="font-mono">{formatDatePt(ticket.interviewDate)}</strong>
                    </span>
                  )}
                  {ticket.interviewTime && (
                    <span>
                      Hora: <strong className="font-mono">{ticket.interviewTime}</strong>
                    </span>
                  )}
                  {ticket.interviewLocation && (
                    <span>
                      Local: <strong>{ticket.interviewLocation}</strong>
                    </span>
                  )}
                </div>
              )}

              {/* Document Body */}
              <div className="px-6 sm:px-10 py-8">
                <RichLegalText text={ticket.documentContent} />
              </div>
            </article>

            {/* Interactive Signing Panel (only when pending & not expired) */}
            {ticket.status === 'pending' && !isExpired && (
              <section className="no-print bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm space-y-5">
                <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
                  {isWitness ? (
                    <UserCheck className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
                  ) : (
                    <FileSignature className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {isWitness
                        ? `Assinatura de ${witnessLabel} — Comprovação de Entrega e Recusa`
                        : isConvocation
                        ? 'Confirmação e Assinatura Electrónica da Convocatória'
                        : 'Confirmação e Assinatura Electrónica da Advertência'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Signatário identificado: <strong>{ticket.signerName}</strong> (
                      <span className="font-mono">{ticket.signerEmail}</span>)
                    </p>
                  </div>
                </div>

                {submitError && (
                  <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                    {submitError}
                  </div>
                )}

                {/* Legal Declaration Checkbox */}
                <label className="flex items-start gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={declarationChecked}
                    onChange={(e) => {
                      setDeclarationChecked(e.target.checked);
                      setSubmitError(null);
                    }}
                    className="mt-0.5 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                  />
                  <span className="text-xs text-slate-800 leading-relaxed">
                    {isWitness ? (
                      <>
                        Declaro, na qualidade de <strong>{witnessLabel}</strong>, que o(a)
                        trabalhador(a) <strong>{ticket.employeeName}</strong> recebeu e tomou
                        conhecimento da presente {docLabelNoun} (
                        <strong className="font-mono">{ticket.referenceCode}</strong>), tendo-se{' '}
                        <strong>recusado a assiná-la</strong>.
                      </>
                    ) : isConvocation ? (
                      <>
                        Declaro que recebi e tomei conhecimento integral da presente Convocatória
                        para Entrevista Disciplinar (
                        <strong className="font-mono">{ticket.referenceCode}</strong>) emitida por{' '}
                        <strong>{ticket.companyName}</strong>.
                      </>
                    ) : (
                      <>
                        Declaro que recebi e tomei conhecimento integral da presente Advertência
                        Escrita (<strong className="font-mono">{ticket.referenceCode}</strong>)
                        emitida por <strong>{ticket.companyName}</strong>.
                      </>
                    )}
                  </span>
                </label>

                {/* Optional Drawn Signature Canvas */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      Assinatura manuscrita digital (opcional — desenhe com o rato ou dedo)
                    </label>
                    {signatureDataUrl && (
                      <button
                        type="button"
                        onClick={handleClearCanvas}
                        className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        Limpar
                      </button>
                    )}
                  </div>
                  <div className="relative h-32 border border-slate-300 rounded-lg bg-white overflow-hidden">
                    <canvas
                      ref={canvasRef}
                      width={520}
                      height={140}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      className="w-full h-full touch-none cursor-crosshair bg-white"
                    />
                    {!signatureDataUrl && (
                      <span className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-slate-400">
                        Assine aqui (ou avance com confirmação electrónica nominal)
                      </span>
                    )}
                  </div>
                </div>

                {/* Optional Note */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Observações (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={signerNote}
                    onChange={(e) => setSignerNote(e.target.value)}
                    placeholder={
                      isWitness
                        ? 'Ex.: Entrega testemunhada presencialmente nas instalações da empresa.'
                        : isConvocation
                        ? 'Ex.: Recebi a convocatória e confirmo tomada de conhecimento.'
                        : 'Ex.: Ciente do conteúdo da advertência.'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    disabled={submitting !== null}
                    onClick={handleConfirmSign}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                  >
                    {submitting === 'sign' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    {isWitness
                      ? `Confirmar e Assinar como ${witnessLabel}`
                      : isConvocation
                      ? 'Confirmar e Assinar Convocatória'
                      : 'Confirmar e Assinar Advertência'}
                  </button>

                  {!isWitness && (
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => setShowRefusePanel((prev) => !prev)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                    >
                      <XCircle className="w-4 h-4" />
                      Recusar Assinatura
                    </button>
                  )}
                </div>

                {/* Explicit Worker Refusal Sub-panel */}
                {!isWitness && showRefusePanel && (
                  <div className="p-4 bg-red-50/70 border border-red-200 rounded-lg space-y-3">
                    <div className="flex items-start gap-2.5 text-xs text-red-900">
                      <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">
                        <strong>Atenção:</strong> Caso recuse assinar, a sua recusa será comunicada
                        de imediato à entidade empregadora e{' '}
                        <strong>duas testemunhas serão notificadas por e-mail</strong> para assinar
                        confirmando que recebeu a {docLabelNoun.toLowerCase()} mas recusou-se a
                        assiná-la.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-red-900 mb-1">
                        Motivo da recusa (opcional)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={refusalReason}
                        onChange={(e) => setRefusalReason(e.target.value)}
                        placeholder="Indique, se desejar, o motivo pelo qual recusa assinar..."
                        className="w-full px-3 py-2 text-xs bg-white border border-red-200 rounded-lg focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRefusePanel(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                      >
                        Voltar
                      </button>
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={handleConfirmRefusal}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                      >
                        {submitting === 'refuse' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Confirmar Recusa de Assinatura
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
