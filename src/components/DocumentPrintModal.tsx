import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  FileText,
  Loader2,
  Printer,
  UserCheck,
  X,
} from 'lucide-react';
import { useSignatories } from '../hooks/SignatoriesContext';
import type { AppLanguage, CompanySettings, DocumentSignatureEntry } from '../types';
import {
  buildCompanyDocumentFooterLine,
  buildServiceDeclarationFooterLine,
  exportDocumentToDocx,
  exportDocumentToPdf,
  formatElectronicSignatureDeclaration,
  formatSignDateTimeWithSeconds,
  isCertificateDocumentLayout,
  isServiceDeclarationLayout,
  type WorkerSignatureReceiptInfo,
} from '../utils/documentExport';
import type { DriveDocumentJob } from '../utils/googleDrive';
import {
  resolveDistinctSignerLines,
  stripTrailingDuplicateSignatureBlock,
} from '../utils/documentSignatureSanitizer';
import { I18N } from '../utils/i18n';
import { formatDatePt } from '../utils/lgtData';
import { stripRichFormatting } from '../utils/richTextFormat';
import { DocumentSignatoriesEditor } from './DocumentSignatoriesEditor';
import { GoogleDriveSaveModal } from './GoogleDriveSaveModal';
import { RichLegalText } from './RichLegalText';

interface DocumentPrintModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
  documentTitle: string;
  referenceCode?: string;
  issuedDate?: string;
  content: string;
  company: CompanySettings;
  employeeName?: string;
  employeeMec?: string;
  signerName?: string;
  signerRole?: string;
  signerSignatureUrl?: string;
  isInstructorSigned?: boolean;
  includeWorkerReceipt?: boolean;
  blankSignatureSpace?: boolean;
  initialIncludeSignature?: boolean;
  initialIncludeStamp?: boolean;
  issuerEmail?: string;
  workerSignatureInfo?: WorkerSignatureReceiptInfo;
  initialAdditionalSignatories?: DocumentSignatureEntry[];
}

function formatSignTs(iso?: string): string {
  return formatSignDateTimeWithSeconds(iso);
}

export function DocumentPrintModal({
  open,
  onClose,
  language,
  documentTitle,
  referenceCode,
  issuedDate,
  content,
  company,
  employeeName,
  employeeMec,
  signerName,
  signerRole,
  signerSignatureUrl,
  isInstructorSigned = false,
  includeWorkerReceipt = true,
  blankSignatureSpace = false,
  initialIncludeSignature,
  initialIncludeStamp = true,
  workerSignatureInfo,
  initialAdditionalSignatories,
}: DocumentPrintModalProps) {
  const { activeSignatories, defaultAdditionalSignatories, teamMembers } = useSignatories();
  const [copied, setCopied] = useState(false);
  const [exportingType, setExportingType] = useState<'pdf' | 'docx' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [signatoriesPanelOpen, setSignatoriesPanelOpen] = useState(false);
  const [primaryKey, setPrimaryKey] = useState<string>('default');
  const [includeSignature, setIncludeSignature] = useState<boolean>(
    initialIncludeSignature !== undefined ? initialIncludeSignature : !blankSignatureSpace
  );
  const [includeStamp, setIncludeStamp] = useState<boolean>(initialIncludeStamp !== false);
  const [additionalSignatories, setAdditionalSignatories] = useState<DocumentSignatureEntry[]>([]);

  // App UI controls follow selected app language; emitted document content remains untranslated verbatim
  const ui = I18N[language];
  const docLabels = I18N.pt.document;
  const isServiceDeclLayout = isServiceDeclarationLayout({
    referenceCode,
    documentTitle,
  });
  const effectiveIncludeWorkerReceipt = isServiceDeclLayout ? false : includeWorkerReceipt;
  const isCertificateLayout =
    !isServiceDeclLayout &&
    isCertificateDocumentLayout({
      includeWorkerReceipt: effectiveIncludeWorkerReceipt,
      referenceCode,
      documentTitle,
    });

  const defaultPrimaryName =
    signerName || company.legalRepresentative || 'Representante Legal';
  const defaultPrimaryRole =
    signerRole ||
    (isInstructorSigned
      ? docLabels.instructorSign
      : company.legalRepresentativeRole || 'Representante Legal');

  useEffect(() => {
    if (!open) return;
    setPrimaryKey('default');
    setIncludeSignature(
      initialIncludeSignature !== undefined ? initialIncludeSignature : !blankSignatureSpace
    );
    setIncludeStamp(initialIncludeStamp !== false);
    setSignatoriesPanelOpen(false);
    const seed = initialAdditionalSignatories ?? defaultAdditionalSignatories;
    const primaryLower = defaultPrimaryName.trim().toLowerCase();
    setAdditionalSignatories(
      seed.filter((s) => s.name.trim().toLowerCase() !== primaryLower)
    );
  }, [
    open,
    blankSignatureSpace,
    initialIncludeSignature,
    initialIncludeStamp,
    initialAdditionalSignatories,
    defaultAdditionalSignatories,
    defaultPrimaryName,
  ]);

  const resolvedPrimary = useMemo(() => {
    if (primaryKey === 'company') {
      return {
        name: company.legalRepresentative || 'Representante Legal',
        role: company.legalRepresentativeRole || 'Representante Legal',
        signatureUrl: company.signatureDataUrl,
        isInstructor: false,
      };
    }
    if (primaryKey.startsWith('sig:')) {
      const id = primaryKey.slice(4);
      const found = activeSignatories.find((s) => s.id === id);
      if (found) {
        return {
          name: found.name,
          role: found.role,
          signatureUrl: found.signatureDataUrl || undefined,
          isInstructor: false,
        };
      }
    }
    if (primaryKey.startsWith('member:')) {
      const id = primaryKey.slice(7);
      const found = teamMembers.find((m) => m.id === id);
      if (found) {
        return {
          name: found.name,
          role: found.title || (found.role === 'admin' ? 'Administrador' : docLabels.instructorSign),
          signatureUrl: found.signatureDataUrl || company.signatureDataUrl,
          isInstructor: true,
        };
      }
    }
    return {
      name: defaultPrimaryName,
      role: defaultPrimaryRole,
      signatureUrl: signerSignatureUrl || company.signatureDataUrl,
      isInstructor: isInstructorSigned,
    };
  }, [
    primaryKey,
    company,
    activeSignatories,
    teamMembers,
    defaultPrimaryName,
    defaultPrimaryRole,
    signerSignatureUrl,
    isInstructorSigned,
    docLabels.instructorSign,
  ]);

  if (!open) return null;

  const effectiveSignature = includeSignature ? resolvedPrimary.signatureUrl : undefined;
  const effectiveSignerName = resolvedPrimary.name;
  const effectiveSignerRole = resolvedPrimary.role;
  const effectiveIsInstructorSigned = resolvedPrimary.isInstructor;
  const { primaryLine: distinctSignerName, secondaryLine: distinctSignerRole } =
    resolveDistinctSignerLines(effectiveSignerName, effectiveSignerRole);

  const sanitizedContent = stripTrailingDuplicateSignatureBlock(content, {
    signerName: effectiveSignerName,
    signerRole: effectiveSignerRole,
    companyName: company.companyName,
    companyLegalRep: company.legalRepresentative,
    companyLegalRepRole: company.legalRepresentativeRole,
    employeeName,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(stripRichFormatting(sanitizedContent));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const buildExportPayload = () => ({
    documentTitle,
    referenceCode,
    issuedDate,
    content: sanitizedContent,
    company,
    employeeName,
    employeeMec,
    signerName: effectiveSignerName,
    signerRole: effectiveSignerRole,
    signerSignatureUrl: effectiveSignature,
    isInstructorSigned: effectiveIsInstructorSigned,
    includeWorkerReceipt: effectiveIncludeWorkerReceipt,
    includeSignature,
    includeStamp,
    blankSignatureSpace: !includeSignature,
    workerSignatureInfo,
    additionalSignatories,
    labels: docLabels,
  });

  const handleDownloadPdf = async () => {
    setExportingType('pdf');
    setExportError(null);
    try {
      await exportDocumentToPdf(buildExportPayload());
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'PDF export error');
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadDocx = async () => {
    setExportingType('docx');
    setExportError(null);
    try {
      await exportDocumentToDocx(buildExportPayload());
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'DOCX export error');
    } finally {
      setExportingType(null);
    }
  };

  const resolveDriveSubFolder = (): string[] => {
    const refUpper = (referenceCode || '').toUpperCase();
    const titleLower = (documentTitle || '').toLowerCase();
    if (refUpper.startsWith('ADV') || titleLower.includes('advertência') || titleLower.includes('advertencia')) {
      return ['Advertências Escritas'];
    }
    if (refUpper.startsWith('REL') || titleLower.includes('relatório executivo') || titleLower.includes('compliance')) {
      return ['Relatórios Executivos'];
    }
    const baseCode = (referenceCode || 'PD').split('/')[0].trim() || 'PD';
    return [
      'Processos Disciplinares',
      employeeName ? `${baseCode} — ${employeeName}` : baseCode,
    ];
  };

  const singleDriveJob: DriveDocumentJob = {
    id: `single-${referenceCode || 'doc'}`,
    label: referenceCode ? `${referenceCode} — ${documentTitle}` : documentTitle,
    subFolderPath: resolveDriveSubFolder(),
    exportOptions: buildExportPayload(),
  };

  const driveButtonLabel =
    language === 'en'
      ? 'Google Drive'
      : language === 'fr'
      ? 'Google Drive'
      : language === 'es'
      ? 'Google Drive'
      : 'Google Drive';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 overflow-y-auto p-2 sm:p-6 flex flex-col items-center">
      {/* Toolbar (translated to app language; hidden when printing) */}
      <div className="no-print w-full max-w-[210mm] shrink-0 bg-slate-900 text-white px-4 sm:px-5 py-3.5 rounded-t-xl border border-slate-800 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{documentTitle}</p>
            <p className="text-xs text-slate-400 truncate">{ui.document.previewSub}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ui.common.close}
            className="p-1.5 -mr-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full min-w-0 flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-800/90">
          <button
            type="button"
            onClick={() => setIncludeSignature((prev) => !prev)}
            title="Alternar inclusão de assinatura digital (Sim / Não)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap border transition-colors ${
              includeSignature
                ? 'bg-emerald-950/60 text-emerald-200 border-emerald-700/80 hover:bg-emerald-900/70'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            Assinatura: <span className="font-bold">{includeSignature ? 'Sim' : 'Não'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIncludeStamp((prev) => !prev)}
            title="Alternar inclusão do carimbo oficial da empresa (Sim / Não)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap border transition-colors ${
              includeStamp
                ? 'bg-emerald-950/60 text-emerald-200 border-emerald-700/80 hover:bg-emerald-900/70'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            Carimbo: <span className="font-bold">{includeStamp ? 'Sim' : 'Não'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSignatoriesPanelOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
              signatoriesPanelOpen
                ? 'bg-amber-400 text-slate-950 font-semibold'
                : 'text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Signatários ({1 + additionalSignatories.length})
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={handleDownloadDocx}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-600 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {exportingType === 'docx' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            {exportingType === 'docx' ? ui.common.exporting : ui.common.downloadDocx}
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-600 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {exportingType === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {exportingType === 'pdf' ? ui.common.exporting : ui.common.downloadPdf}
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => setDriveModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {driveButtonLabel}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? ui.common.copied : ui.common.copyText}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {ui.common.printA4}
          </button>
        </div>
      </div>

      {signatoriesPanelOpen && (
        <DocumentSignatoriesEditor
          company={company}
          defaultPrimaryLabel={isInstructorSigned ? 'Instrutor / Emissor' : 'Emissor Predefinido'}
          defaultPrimaryName={defaultPrimaryName}
          defaultPrimaryRole={defaultPrimaryRole}
          primaryKey={primaryKey}
          onChangePrimaryKey={setPrimaryKey}
          additionalSignatories={additionalSignatories}
          onChangeAdditionalSignatories={setAdditionalSignatories}
          includeSignature={includeSignature}
          onChangeIncludeSignature={setIncludeSignature}
          includeStamp={includeStamp}
          onChangeIncludeStamp={setIncludeStamp}
          blankSignatureSpace={!includeSignature}
          onChangeBlankSignatureSpace={(blank) => setIncludeSignature(!blank)}
          onClose={() => setSignatoriesPanelOpen(false)}
        />
      )}

      {exportError && (
        <div className="no-print w-full max-w-[210mm] px-5 py-2 bg-red-50 border-x border-red-200 text-xs text-red-700">
          {exportError}
        </div>
      )}

      {/* Printable A4 Sheet (emitted document stays verbatim, not auto-translated by UI switch) */}
      <div className="print-only-container relative overflow-hidden w-full max-w-[210mm] shrink-0 bg-white text-slate-900 px-8 sm:px-14 py-10 sm:py-12 rounded-b-xl shadow-2xl border border-t-0 border-slate-200">
        {isServiceDeclLayout && company.logoDataUrl && (
          <div
            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
            aria-hidden="true"
          >
            <img
              src={company.logoDataUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="w-[340px] sm:w-[440px] max-w-[78%] max-h-[320px] object-contain opacity-[0.14]"
            />
          </div>
        )}

        <div className={`relative z-10 ${isServiceDeclLayout ? 'flex flex-col min-h-[245mm]' : ''}`}>
          {/* Official Company Letterhead with Logo */}
          {isServiceDeclLayout ? (
            <header className="pb-4">
              <div className="flex flex-col items-start gap-2">
                {company.logoDataUrl ? (
                  <img
                    src={company.logoDataUrl}
                    alt={`Logo ${company.companyName}`}
                    referrerPolicy="no-referrer"
                    className="h-16 w-auto max-w-[165px] object-contain shrink-0"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-lg shrink-0">
                    {(company.companyName || 'LL').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <p className="text-xs font-normal text-slate-800">
                  NIF:<span className="font-mono tabular-nums">{company.nif || '—'}</span>
                </p>
              </div>
            </header>
          ) : (
            <header
              className={`flex items-start justify-between gap-6 ${
                isCertificateLayout ? 'pb-5' : 'pb-6 border-b-2 border-slate-900'
              }`}
            >
              <div
                className={
                  isCertificateLayout
                    ? 'flex flex-col items-start gap-2 min-w-0'
                    : 'flex items-center gap-4 min-w-0'
                }
              >
                {company.logoDataUrl ? (
                  <img
                    src={company.logoDataUrl}
                    alt={`Logo ${company.companyName}`}
                    referrerPolicy="no-referrer"
                    className="h-14 w-auto max-w-[150px] object-contain shrink-0"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-lg shrink-0">
                    {(company.companyName || 'LL').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-slate-950 tracking-tight leading-snug">
                    {company.companyName || 'Entidade Empregadora'}
                  </h1>
                  <p className="text-xs text-slate-600 mt-0.5">
                    NIF: <span className="font-mono tabular-nums">{company.nif || '—'}</span>
                    {company.city ? ` · ${company.city}` : ''}
                  </p>
                  {company.address && (
                    <p className="text-xs text-slate-500 mt-0.5">{company.address}</p>
                  )}
                  {(company.phone || company.email) && (
                    <p className="text-xs text-slate-500">
                      {[company.phone, company.email].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-xs font-medium text-slate-500">{docLabels.reference}</p>
                <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                  {referenceCode || 'DOC-OFICIAL'}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {docLabels.date}:{' '}
                  {formatDatePt(issuedDate || new Date().toISOString().slice(0, 10))}
                </p>
              </div>
            </header>
          )}

          {/* Richly Formatted Legal Document Body (Verbatim Emitted Content) */}
          <article
            className={
              isServiceDeclLayout
                ? 'py-5 [&_h2]:text-lg [&_h2]:mb-4'
                : isCertificateLayout
                  ? 'py-6 [&_h2]:text-lg [&_h2]:mb-2'
                  : 'py-8'
            }
          >
            <RichLegalText text={sanitizedContent} />
          </article>

          {/* Signature (Instructor / Employer) + Official Stamp Block */}
          {isServiceDeclLayout ? (
            <section className="mt-8 pt-2 flex flex-col items-center text-center">
              <p className="text-sm font-bold text-slate-950 uppercase tracking-wide mb-2">
                A DIRECÇÃO
              </p>
              <div className="relative min-h-[68px] flex items-center justify-center gap-4 w-full max-w-sm">
                {effectiveSignature && (
                  <img
                    src={effectiveSignature}
                    alt={effectiveSignerName}
                    referrerPolicy="no-referrer"
                    className="h-14 max-w-[180px] object-contain"
                  />
                )}
                {includeStamp && company.stampDataUrl && (
                  <img
                    src={company.stampDataUrl}
                    alt="Carimbo Oficial da Empresa"
                    referrerPolicy="no-referrer"
                    className="h-24 w-24 object-contain opacity-90"
                  />
                )}
              </div>
              <div className="w-64 border-t border-slate-800 mt-1" />
            </section>
          ) : isCertificateLayout ? (
          <section className="mt-8 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-8 items-center">
            <div className="flex flex-col max-w-[270px]">
              <p className="text-sm font-semibold text-slate-800 mb-3">
                {effectiveIsInstructorSigned ? docLabels.instructorSign : docLabels.employerSign}
              </p>
              <div className="min-h-[68px] flex flex-col justify-end">
                {effectiveSignature ? (
                  <img
                    src={effectiveSignature}
                    alt={effectiveSignerName}
                    referrerPolicy="no-referrer"
                    className="h-14 max-w-[190px] object-contain object-left mb-1"
                  />
                ) : (
                  <div className="h-14" aria-label="Espaço em branco para assinatura" />
                )}
              </div>
              <div className="border-t border-slate-400 pt-2">
                <p className="text-sm font-bold text-slate-900">{distinctSignerName}</p>
                {distinctSignerRole && (
                  <p className="text-xs text-slate-500">{distinctSignerRole}</p>
                )}
              </div>
            </div>

            {includeStamp && (
              <div className="flex items-center justify-center sm:justify-center">
                {company.stampDataUrl ? (
                  <img
                    src={company.stampDataUrl}
                    alt="Carimbo Oficial da Empresa"
                    referrerPolicy="no-referrer"
                    className="h-32 w-32 object-contain opacity-95"
                  />
                ) : (
                  <div
                    className="w-44 border-2 border-blue-900/75 rounded-md px-3 py-2.5 text-center text-blue-900/85 -rotate-2 select-none"
                    aria-label="Carimbo Institucional"
                  >
                    <p className="text-[10px] font-bold tracking-wider uppercase truncate">
                      {company.companyName || 'ENTIDADE EMPREGADORA'}
                    </p>
                    <div className="my-1 border-t border-blue-900/40" />
                    <p className="text-[9px] font-mono tabular-nums">
                      NIF: {company.nif || '0000000000'}
                    </p>
                    <p className="text-[9px] font-semibold mt-0.5 truncate">
                      {company.stampText || 'RECURSOS HUMANOS'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
        ) : (
          <section className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-8 items-end">
            <div className="flex flex-col">
              <p className="text-xs font-semibold text-slate-700 mb-3">
                {effectiveIsInstructorSigned ? docLabels.instructorSign : docLabels.employerSign}
              </p>
              <div className="flex items-end gap-5 min-h-[84px]">
                <div className="flex flex-col justify-end min-w-[200px]">
                  {effectiveSignature ? (
                    <img
                      src={effectiveSignature}
                      alt={effectiveSignerName}
                      referrerPolicy="no-referrer"
                      className="h-14 max-w-[180px] object-contain object-left mb-1"
                    />
                  ) : (
                    <div className="h-16" aria-label="Espaço em branco para assinatura" />
                  )}
                  <div className="border-t border-slate-400 pt-1.5">
                    <p className="text-xs font-semibold text-slate-900">{distinctSignerName}</p>
                    {distinctSignerRole && (
                      <p className="text-[11px] text-slate-500">{distinctSignerRole}</p>
                    )}
                  </div>
                </div>

                {/* Official Corporate Stamp */}
                {includeStamp && (
                  <div className="shrink-0">
                    {company.stampDataUrl ? (
                      <img
                        src={company.stampDataUrl}
                        alt="Carimbo Oficial da Empresa"
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 object-contain opacity-90"
                      />
                    ) : (
                      <div
                        className="w-36 border-2 border-blue-900/75 rounded-md px-2.5 py-2 text-center text-blue-900/85 -rotate-2 select-none"
                        aria-label="Carimbo Institucional"
                      >
                        <p className="text-[9px] font-bold tracking-wider uppercase truncate">
                          {company.companyName || 'ENTIDADE EMPREGADORA'}
                        </p>
                        <div className="my-1 border-t border-blue-900/40" />
                        <p className="text-[8px] font-mono tabular-nums">
                          NIF: {company.nif || '0000000000'}
                        </p>
                        <p className="text-[8px] font-semibold mt-0.5 truncate">
                          {company.stampText || 'RECURSOS HUMANOS'}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Worker Receipt / Acknowledgment */}
            {includeWorkerReceipt && (
              <div className="flex flex-col justify-end">
                <p className="text-xs font-semibold text-slate-700 mb-3">
                  {docLabels.workerReceipt}
                </p>
                <div className="min-h-[84px] flex flex-col justify-end">
                  {workerSignatureInfo?.status === 'signed' && workerSignatureInfo.signatureDataUrl ? (
                    <img
                      src={workerSignatureInfo.signatureDataUrl}
                      alt="Assinatura eletrónica do trabalhador"
                      referrerPolicy="no-referrer"
                      className="h-14 max-w-[180px] object-contain object-left mb-1"
                    />
                  ) : workerSignatureInfo?.status === 'refused' ? (
                    <p className="text-xs font-bold text-red-700 mb-3 tracking-wide">
                      RECUSOU-SE A ASSINAR
                    </p>
                  ) : (
                    <div className="h-12" />
                  )}
                  <div className="border-t border-slate-400 pt-1.5">
                    <p className="text-xs font-semibold text-slate-900">
                      {employeeName || 'Trabalhador'}
                      {employeeMec ? ` (Nº Mec. ${employeeMec})` : ''}
                    </p>
                    {workerSignatureInfo?.status === 'signed' ? (
                      <p className="text-[11px] font-medium text-emerald-700 leading-snug">
                        {formatElectronicSignatureDeclaration(
                          workerSignatureInfo.signerName || employeeName || 'Trabalhador',
                          workerSignatureInfo.signedAtIso
                        )}
                      </p>
                    ) : workerSignatureInfo?.status === 'refused' ? (
                      <p className="text-[11px] font-medium text-red-700">
                        Recusa registada em {formatSignTs(workerSignatureInfo.signedAtIso)}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500">{docLabels.receivedCopyOn}</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Additional Signatories / Co-Signatories Grid */}
        {additionalSignatories.length > 0 && (
          <section className="mt-7 pt-5 border-t border-slate-200 print-avoid-break">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 items-end">
              {additionalSignatories.map((sig, idx) => {
                const { primaryLine: extraName, secondaryLine: extraRole } =
                  resolveDistinctSignerLines(sig.name, sig.role);
                return (
                <div key={sig.id || `${sig.name}-${idx}`} className="flex flex-col justify-end">
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    {sig.headerLabel || 'Signatário'}
                  </p>
                  <div className="min-h-[68px] flex flex-col justify-end">
                    {includeSignature && sig.signatureDataUrl ? (
                      <img
                        src={sig.signatureDataUrl}
                        alt={sig.name}
                        referrerPolicy="no-referrer"
                        className="h-12 max-w-[165px] object-contain object-left mb-1"
                      />
                    ) : (
                      <div className="h-12" aria-label="Espaço para assinatura" />
                    )}
                    <div className="border-t border-slate-400 pt-1.5">
                      <p className="text-xs font-semibold text-slate-900">{extraName}</p>
                      {extraRole && (
                        <p className="text-[11px] text-slate-500">{extraRole}</p>
                      )}
                      {sig.includeDateLine && (
                        <p className="text-[10.5px] font-mono text-slate-500 mt-0.5">
                          Data: ____ / ____ / ________
                        </p>
                      )}
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Official Electronic Signature Verification Seal */}
        {workerSignatureInfo?.status === 'signed' && (
          <section className="mt-5 p-3.5 bg-emerald-50 border border-emerald-300 rounded-lg text-xs text-emerald-950 space-y-1">
            <p className="text-[10px] font-bold tracking-wider uppercase text-emerald-800">
              Certificação de Assinatura Electrónica · Lexylabora
            </p>
            <p className="font-semibold text-emerald-900">
              {formatElectronicSignatureDeclaration(
                workerSignatureInfo.signerName || employeeName || 'Trabalhador',
                workerSignatureInfo.signedAtIso
              )}
            </p>
            {workerSignatureInfo.verificationCode && (
              <p className="text-[10px] font-mono text-emerald-800">
                Comprovativo: {workerSignatureInfo.verificationCode}
              </p>
            )}
          </section>
        )}

        {/* Two-Witness Refusal Attestation Block */}
        {workerSignatureInfo?.status === 'refused' &&
          workerSignatureInfo.witnesses &&
          workerSignatureInfo.witnesses.length > 0 && (
            <section className="mt-6 pt-5 border-t border-slate-200 space-y-4">
              <div>
                <p className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  Declaração de Testemunhas — Recusa de Assinatura
                </p>
                <p className="text-xs text-slate-600 italic mt-1">
                  As testemunhas abaixo assinadas declaram que o(a) trabalhador(a){' '}
                  <strong>{employeeName || 'Trabalhador'}</strong> recebeu a presente{' '}
                  {workerSignatureInfo.documentKind === 'convocation'
                    ? 'Convocatória'
                    : 'Advertência Escrita'}
                  , tendo-se recusado a assiná-la.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                {workerSignatureInfo.witnesses.slice(0, 2).map((w, idx) => (
                  <div key={`${w.email}-${idx}`} className="flex flex-col justify-end">
                    <p className="text-xs font-semibold text-slate-700 mb-2">{w.roleLabel}</p>
                    {w.signatureDataUrl ? (
                      <img
                        src={w.signatureDataUrl}
                        alt={w.name}
                        referrerPolicy="no-referrer"
                        className="h-12 max-w-[160px] object-contain object-left mb-1"
                      />
                    ) : (
                      <div className="h-10" />
                    )}
                    <div className="border-t border-slate-400 pt-1.5">
                      <p className="text-xs font-semibold text-slate-900">{w.name}</p>
                      <p className="text-[10px] font-mono text-slate-500">{w.email}</p>
                      <p
                        className={`text-[11px] mt-0.5 leading-snug ${
                          w.signedAtIso ? 'text-emerald-700 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {w.signedAtIso
                          ? formatElectronicSignatureDeclaration(w.name, w.signedAtIso)
                          : 'Aguardando assinatura electrónica'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

        {/* Compliance Footer (strictly driven by Company Settings / Definições) */}
        {isServiceDeclLayout ? (
          <footer className="mt-auto pt-12 text-center text-[11px] text-slate-700">
            {buildServiceDeclarationFooterLine(company)}
          </footer>
        ) : (
          <footer className="mt-10 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
            {isCertificateLayout ? (
              <span>
                {buildCompanyDocumentFooterLine(company)}
                {referenceCode ? `   |   ${referenceCode}` : ''}
              </span>
            ) : (
              <>
                <span className="min-w-0">{buildCompanyDocumentFooterLine(company)}</span>
                <span className="font-mono tabular-nums shrink-0">{referenceCode || ''}</span>
              </>
            )}
          </footer>
        )}
        </div>
      </div>

      <div className="no-print">
        <GoogleDriveSaveModal
          open={driveModalOpen}
          onClose={() => setDriveModalOpen(false)}
          language={language}
          companyName={company.companyName}
          jobs={[singleDriveJob]}
          mode="single"
        />
      </div>
    </div>
  );
}
