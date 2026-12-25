import React from 'react';
import type { CompanySettings, WorkerDeliveryRecord } from '../types';
import {
  buildCompanyDocumentFooterLine,
  buildServiceDeclarationFooterLine,
  isServiceDeclarationLayout,
} from '../utils/documentExport';
import {
  resolveDistinctSignerLines,
  stripTrailingDuplicateSignatureBlock,
} from '../utils/documentSignatureSanitizer';
import { formatDatePt } from '../utils/lgtData';
import { RichLegalText } from './RichLegalText';

interface WorkerDeliverySheetPreviewProps {
  delivery: WorkerDeliveryRecord;
  company: CompanySettings | null;
  maxHeightClass?: string;
}

export const WorkerDeliverySheetPreview: React.FC<WorkerDeliverySheetPreviewProps> = ({
  delivery,
  company,
  maxHeightClass = 'max-h-[60vh]',
}) => {
  const effectiveCompany: CompanySettings = company || {
    ownerId: delivery.ownerId,
    companyName: 'Entidade Empregadora',
    nif: '',
    address: '',
    city: 'Luanda',
    phone: '',
    email: '',
    website: '',
    legalRepresentative: 'Direcção de Recursos Humanos',
    legalRepresentativeRole: '',
    instructorDefault: '',
    logoDataUrl: '',
    signatureDataUrl: '',
    stampDataUrl: '',
    stampText: '',
    warningPrefix: 'ADV',
    pdPrefix: 'PD',
    nextWarningNumber: 1,
    nextPdNumber: 1,
    convocationMinDays: 3,
    decisionMaxDays: 30,
    prescriptionDays: 22,
  };

  const isServiceDecl = isServiceDeclarationLayout({
    referenceCode: delivery.documentCode,
    documentTitle: delivery.title,
  });

  const isContenciosoOrReceipt =
    Boolean(delivery.requiresAcknowledgement) ||
    [
      'advertencia',
      'convocatoria',
      'acta_entrevista',
      'despacho_abertura',
      'decisao_disciplinar',
      'processo_disciplinar',
    ].includes(delivery.category);

  const repName = effectiveCompany.legalRepresentative || 'Direcção de Recursos Humanos';
  const repRole = effectiveCompany.legalRepresentativeRole || 'Direcção Geral';
  const { primaryLine: distinctRepName, secondaryLine: distinctRepRole } =
    resolveDistinctSignerLines(repName, repRole);

  const cleanContent = stripTrailingDuplicateSignatureBlock(delivery.documentContent || '', {
    signerName: repName,
    signerRole: repRole,
    companyName: effectiveCompany.companyName,
    companyLegalRep: effectiveCompany.legalRepresentative,
    companyLegalRepRole: effectiveCompany.legalRepresentativeRole,
    employeeName: delivery.employeeName,
  });

  const issuedIso = (delivery.sentAtIso || '').slice(0, 10);
  const formattedIssued = issuedIso ? formatDatePt(issuedIso) : '—';
  const refCode = delivery.documentCode || `DOC-${delivery.employeeMec}`;

  return (
    <div
      className={`theme-light-paper rounded-xl border border-slate-200 bg-slate-100/70 p-2.5 sm:p-4 overflow-y-auto ${maxHeightClass}`}
    >
      <div className="relative overflow-hidden bg-white border border-slate-200 rounded-lg p-5 sm:p-8 shadow-xs max-w-2xl mx-auto flex flex-col">
        {/* Watermark for Declaração de Serviço */}
        {isServiceDecl && effectiveCompany.logoDataUrl && (
          <div
            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
            aria-hidden="true"
          >
            <img
              src={effectiveCompany.logoDataUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="w-[260px] sm:w-[340px] max-w-[75%] max-h-[240px] object-contain opacity-[0.14]"
            />
          </div>
        )}

        <div className="relative z-10 flex-1 flex flex-col space-y-5">
          {isServiceDecl ? (
            <div className="flex flex-col items-start gap-2 pb-1">
              {effectiveCompany.logoDataUrl ? (
                <img
                  src={effectiveCompany.logoDataUrl}
                  alt={effectiveCompany.companyName}
                  referrerPolicy="no-referrer"
                  className="h-14 sm:h-16 max-w-[200px] object-contain"
                />
              ) : (
                <div className="h-11 px-3 rounded bg-blue-900 text-white flex items-center justify-center font-bold text-xs tracking-wider uppercase">
                  {effectiveCompany.companyName || 'EMPRESA'}
                </div>
              )}
              {effectiveCompany.nif && (
                <p className="text-xs font-medium text-slate-900">
                  NIF:{effectiveCompany.nif}
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Standard Corporate Letterhead */}
              <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-blue-900">
                <div className="flex items-start gap-3 min-w-0">
                  {effectiveCompany.logoDataUrl ? (
                    <img
                      src={effectiveCompany.logoDataUrl}
                      alt={effectiveCompany.companyName}
                      referrerPolicy="no-referrer"
                      className="h-12 max-w-[110px] object-contain shrink-0"
                    />
                  ) : (
                    <div className="h-11 w-11 rounded bg-blue-900 text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
                      {(effectiveCompany.companyName || 'LL').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 text-xs">
                    <p className="font-bold text-slate-900 text-sm truncate">
                      {effectiveCompany.companyName || 'Entidade Empregadora'}
                    </p>
                    {(effectiveCompany.nif || effectiveCompany.city) && (
                      <p className="text-slate-600 mt-0.5">
                        {[
                          effectiveCompany.nif ? `NIF: ${effectiveCompany.nif}` : '',
                          effectiveCompany.city,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    {(effectiveCompany.phone || effectiveCompany.email) && (
                      <p className="text-slate-500 text-[11px] truncate">
                        {[effectiveCompany.phone, effectiveCompany.email]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0 text-[11px]">
                  <p className="font-mono font-semibold text-blue-900">{refCode}</p>
                  <p className="text-slate-500 mt-0.5">{formattedIssued}</p>
                </div>
              </div>

              {/* Document Title & Worker Meta */}
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-bold text-slate-950 uppercase tracking-tight">
                  {delivery.title}
                </h3>
                <p className="text-[11px] text-slate-600">
                  Trabalhador(a): <strong className="text-slate-800">{delivery.employeeName}</strong>{' '}
                  · MEC: <span className="font-mono">{delivery.employeeMec}</span>
                </p>
              </div>
            </>
          )}

          {/* Formatted Body */}
          <div className="text-xs sm:text-[13px] text-slate-800 leading-relaxed">
            <RichLegalText text={cleanContent} />
          </div>

          {/* Signature & Stamp Block */}
          {isServiceDecl ? (
            <div className="pt-5 flex flex-col items-center text-center">
              <p className="text-xs font-bold text-slate-950 uppercase tracking-wide mb-2">
                A DIRECÇÃO
              </p>
              <div className="min-h-[56px] flex items-center justify-center gap-4 w-full max-w-xs">
                {effectiveCompany.signatureDataUrl && (
                  <img
                    src={effectiveCompany.signatureDataUrl}
                    alt="Assinatura"
                    referrerPolicy="no-referrer"
                    className="h-12 object-contain"
                  />
                )}
                {effectiveCompany.stampDataUrl ? (
                  <img
                    src={effectiveCompany.stampDataUrl}
                    alt="Carimbo Oficial"
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 object-contain opacity-90"
                  />
                ) : (
                  <div className="w-28 border-2 border-blue-900/75 rounded-md px-2 py-1 text-center text-blue-900/85 -rotate-2 select-none">
                    <p className="text-[7.5px] font-bold tracking-wider uppercase truncate">
                      {effectiveCompany.companyName || 'ENTIDADE EMPREGADORA'}
                    </p>
                    <p className="text-[7px] font-mono tabular-nums">
                      NIF: {effectiveCompany.nif || '—'}
                    </p>
                    <p className="text-[7px] font-semibold truncate">
                      {effectiveCompany.stampText || 'RECURSOS HUMANOS'}
                    </p>
                  </div>
                )}
              </div>
              <div className="w-52 border-t border-slate-800 mt-1" />
            </div>
          ) : (
            <div className="pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs items-end">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Pela Entidade Empregadora
                </p>
                <div className="flex items-end gap-4 min-h-[54px]">
                  <div className="flex-1 min-w-0">
                    {effectiveCompany.signatureDataUrl ? (
                      <img
                        src={effectiveCompany.signatureDataUrl}
                        alt="Assinatura"
                        referrerPolicy="no-referrer"
                        className="h-12 object-contain object-left mb-1"
                      />
                    ) : (
                      <div className="h-10" />
                    )}
                    <div className="border-t border-slate-300 pt-1.5">
                      <p className="font-semibold text-slate-900 truncate">{distinctRepName}</p>
                      {distinctRepRole && (
                        <p className="text-[11px] text-slate-500 truncate">{distinctRepRole}</p>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {effectiveCompany.stampDataUrl ? (
                      <img
                        src={effectiveCompany.stampDataUrl}
                        alt="Carimbo Oficial"
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 object-contain opacity-90"
                      />
                    ) : (
                      <div className="w-28 border-2 border-blue-900/75 rounded-md px-2 py-1 text-center text-blue-900/85 -rotate-2 select-none">
                        <p className="text-[7.5px] font-bold tracking-wider uppercase truncate">
                          {effectiveCompany.companyName || 'ENTIDADE EMPREGADORA'}
                        </p>
                        <div className="my-0.5 border-t border-blue-900/40" />
                        <p className="text-[7px] font-mono tabular-nums">
                          NIF: {effectiveCompany.nif || '—'}
                        </p>
                        <p className="text-[7px] font-semibold truncate">
                          {effectiveCompany.stampText || 'RECURSOS HUMANOS'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {isContenciosoOrReceipt && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    Tomei Conhecimento / Recepção
                  </p>
                  <div className="h-10 flex items-end">
                    {delivery.status === 'confirmado' && (
                      <span className="text-[11px] font-medium text-emerald-700">
                        Recepção confirmada electronicamente
                      </span>
                    )}
                  </div>
                  <div className="border-t border-slate-300 pt-1.5">
                    <p className="font-semibold text-slate-900 truncate">
                      {delivery.employeeName || 'Trabalhador(a)'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {delivery.acknowledgedAtIso
                        ? `Confirmado em ${formatDatePt(delivery.acknowledgedAtIso.slice(0, 10))}`
                        : 'Data: ____/____/________'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Institutional Footer driven by Definições */}
          {isServiceDecl ? (
            <div className="mt-auto pt-8 text-center text-[10.5px] text-slate-700">
              {buildServiceDeclarationFooterLine(effectiveCompany)}
            </div>
          ) : (
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
              <span className="min-w-0">
                {buildCompanyDocumentFooterLine(effectiveCompany)}
              </span>
              <span className="font-mono tabular-nums shrink-0">{refCode}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
