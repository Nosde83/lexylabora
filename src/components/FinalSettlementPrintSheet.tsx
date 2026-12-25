import React, { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Printer, UserCheck, X } from 'lucide-react';
import { useSignatories } from '../hooks/SignatoriesContext';
import type { AppLanguage, CompanySettings, DocumentSignatureEntry } from '../types';
import type { FinalSettlementInput, FinalSettlementResult } from '../utils/finalSettlement';
import { buildCompanyDocumentFooterLine } from '../utils/documentExport';
import { resolveDistinctSignerLines } from '../utils/documentSignatureSanitizer';
import { formatKwanza } from '../utils/finalSettlement';
import { formatDatePt } from '../utils/lgtData';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';
import { DocumentSignatoriesEditor } from './DocumentSignatoriesEditor';

export interface FinalSettlementSignatoryOptions {
  primarySigner?: DocumentSignatureEntry;
  includeSignature?: boolean;
  includeStamp?: boolean;
  blankSignatureSpace?: boolean;
  additionalSignatories?: DocumentSignatureEntry[];
}

export interface FinalSettlementA4Props {
  language: AppLanguage;
  company: CompanySettings;
  form: FinalSettlementInput;
  result: FinalSettlementResult;
  contractTypeLabel: string;
  cessationReasonLabel: string;
  companySizeLabel: string;
  senioritySummaryText: string;
  primarySigner?: DocumentSignatureEntry;
  includeSignature?: boolean;
  includeStamp?: boolean;
  blankSignatureSpace?: boolean;
  additionalSignatories?: DocumentSignatureEntry[];
}

interface A4Copy {
  previewTitle: string;
  previewSubtitle: string;
  btnPrintA4: string;
  btnDownloadPdf: string;
  btnExporting: string;
  btnClose: string;
  refLabel: string;
  issuedLabel: string;
  docTitle: string;
  docSubtitle: string;
  sec1Title: string;
  sec2Title: string;
  sec3Title: string;
  lblWorker: string;
  lblMec: string;
  lblRoleDept: string;
  lblProcess: string;
  lblContract: string;
  lblSize: string;
  lblReason: string;
  lblSeniority: string;
  lblBaseSalary: string;
  lblDailyRate: string;
  lblDates: string;
  colNo: string;
  colRubrica: string;
  colAmount: string;
  totalGrossLabel: string;
  legalNote: string;
  quitacaoDeclaration: string;
  employerSign: string;
  workerSign: string;
  datePlaceLine: string;
  stampFallback: string;
  footerLeft: string;
}

function getA4Copy(language: AppLanguage): A4Copy {
  if (language === 'en') {
    return {
      previewTitle: 'Official A4 Preview — Final Settlement',
      previewSubtitle: 'Ready for direct A4 printing with company letterhead and stamp',
      btnPrintA4: 'Print A4',
      btnDownloadPdf: 'Download PDF',
      btnExporting: 'Generating…',
      btnClose: 'Close',
      refLabel: 'Reference',
      issuedLabel: 'Issue Date',
      docTitle: 'FINAL SETTLEMENT STATEMENT',
      docSubtitle: 'Contract Termination Account Settlement · Angola General Labour Law (Applicable Labour Legislation)',
      sec1Title: '1. Employee Identification & Contractual Context',
      sec2Title: '2. Itemized Breakdown & Calculation Memory',
      sec3Title: '3. Legal Note, Receipt & Signatures',
      lblWorker: 'Full Name',
      lblMec: 'Employee No.',
      lblRoleDept: 'Role / Department',
      lblProcess: 'Disciplinary Process',
      lblContract: 'Contract Type',
      lblSize: 'Company Dimension',
      lblReason: 'Termination Reason',
      lblSeniority: 'Seniority',
      lblBaseSalary: 'Monthly Base Salary',
      lblDailyRate: 'Daily Rate',
      lblDates: 'Hire / Termination Dates',
      colNo: 'No.',
      colRubrica: 'Item & Calculation Memory',
      colAmount: 'Amount (Kz)',
      totalGrossLabel: 'TOTAL GROSS PAYABLE',
      legalNote:
        'Gross settlement figures calculated under the Applicable Labour Legislation. Statutory IRT and INSS withholdings apply to taxable items in accordance with current tax legislation.',
      quitacaoDeclaration:
        'I hereby declare that I have reviewed the items and calculation memory above and received the corresponding final settlement statement.',
      employerSign: 'Employer (HR / Management)',
      workerSign: 'Employee Signature & Acknowledgement',
      datePlaceLine: 'Date: ____ / ____ / ________',
      stampFallback: 'HR & COMPLIANCE',
      footerLeft: 'Official Human Resources Document · LGT Applicable Labour Legislation (Angola)',
    };
  }

  if (language === 'fr') {
    return {
      previewTitle: 'Aperçu Officiel A4 — Solde de Tout Compte',
      previewSubtitle: 'Prêt pour impression directe A4 avec en-tête officiel et cachet',
      btnPrintA4: 'Imprimer A4',
      btnDownloadPdf: 'Télécharger PDF',
      btnExporting: 'Génération…',
      btnClose: 'Fermer',
      refLabel: 'Référence',
      issuedLabel: 'Date d’émission',
      docTitle: 'REÇU POUR SOLDE DE TOUT COMPTE',
      docSubtitle: 'Décompte Final de Cessation de Contrat · Législation du Travail en Vigueur',
      sec1Title: '1. Identification du Salarié et Cadre Contractuel',
      sec2Title: '2. Détail des Rubriques et Mémoire de Calcul',
      sec3Title: '3. Mention Légale, Quittance et Signatures',
      lblWorker: 'Nom Complet',
      lblMec: 'N.º Matricule',
      lblRoleDept: 'Fonction / Département',
      lblProcess: 'Procédure Disciplinaire',
      lblContract: 'Type de Contrat',
      lblSize: 'Taille de l’Entreprise',
      lblReason: 'Motif de Cessation',
      lblSeniority: 'Ancienneté',
      lblBaseSalary: 'Salaire Mensuel de Base',
      lblDailyRate: 'Valeur Journalière',
      lblDates: 'Dates Embauche / Cessation',
      colNo: 'N.º',
      colRubrica: 'Rubrique et Mémoire de Calcul',
      colAmount: 'Montant (Kz)',
      totalGrossLabel: 'TOTAL GÉNÉRAL BRUT À PAYER',
      legalNote:
        'Montants bruts établis Conforme Legislação Laboral Vigente. Les retenues légales d’IRT et d’INSS s’appliquent sur les rubriques imposables.',
      quitacaoDeclaration:
        'Je déclare avoir pris connaissance du détail et de la mémoire de calcul ci-dessus et reçu le présent reçu de solde de tout compte.',
      employerSign: 'Pour l’Employeur (Direction / RH)',
      workerSign: 'Signature et Quittance du Salarié',
      datePlaceLine: 'Date : ____ / ____ / ________',
      stampFallback: 'RH & CONFORMITÉ',
      footerLeft: 'Document Officiel de Ressources Humaines · Conforme Legislação Laboral Vigente',
    };
  }

  if (language === 'es') {
    return {
      previewTitle: 'Vista Previa Oficial A4 — Finiquito',
      previewSubtitle: 'Optimizado para impresión directa A4 con membrete oficial y sello',
      btnPrintA4: 'Imprimir A4',
      btnDownloadPdf: 'Descargar PDF',
      btnExporting: 'Generando…',
      btnClose: 'Cerrar',
      refLabel: 'Referencia',
      issuedLabel: 'Fecha de Emisión',
      docTitle: 'RECIBO DE FINIQUITO Y LIQUIDACIÓN',
      docSubtitle: 'Liquidación Final por Cesación de Contrato · Legislación Laboral Vigente',
      sec1Title: '1. Identificación del Trabajador y Marco Contractual',
      sec2Title: '2. Desglose de Rubricas y Memoria de Cálculo',
      sec3Title: '3. Nota Legal, Recibí y Firmas',
      lblWorker: 'Nombre Completo',
      lblMec: 'N.º Mecanográfico',
      lblRoleDept: 'Cargo / Departamento',
      lblProcess: 'Expediente Disciplinario',
      lblContract: 'Tipo de Contrato',
      lblSize: 'Dimensión de la Empresa',
      lblReason: 'Motivo de Cesación',
      lblSeniority: 'Antigüedad',
      lblBaseSalary: 'Salario Base Mensual',
      lblDailyRate: 'Valor Diario',
      lblDates: 'Fechas Ingreso / Cesación',
      colNo: 'N.º',
      colRubrica: 'Concepto y Memoria de Cálculo',
      colAmount: 'Importe (Kz)',
      totalGrossLabel: 'TOTAL GENERAL BRUTO A PAGAR',
      legalNote:
        'Importes brutos calculados conforme a la Ley General del Trabajo de Angola (Legislación Laboral Vigente de 27 de diciembre). Las retenciones legales de IRT e INSS se aplican según la legislación fiscal vigente.',
      quitacaoDeclaration:
        'Declaro haber verificado el desglose y la memoria de cálculo detallados anteriormente y recibido el presente recibo de liquidación.',
      employerSign: 'Por la Entidad Empleadora (RH / Dirección)',
      workerSign: 'Firma y Recibí del Trabajador',
      datePlaceLine: 'Fecha: ____ / ____ / ________',
      stampFallback: 'RH & CUMPLIMIENTO',
      footerLeft: 'Documento Oficial de Recursos Humanos · LGT Legislación Laboral Vigente (Angola)',
    };
  }

  const basePt: A4Copy = {
    previewTitle: 'Pré-visualização Oficial A4 — Fecho de Contas',
    previewSubtitle: 'Folha A4 otimizada para impressão direta com cabeçote e carimbo oficial da empresa',
    btnPrintA4: 'Imprimir A4',
    btnDownloadPdf: 'Descarregar PDF',
    btnExporting: 'A gerar…',
    btnClose: 'Fechar',
    refLabel: 'Referência',
    issuedLabel: 'Data de Emissão',
    docTitle: 'RECIBO DE FECHO DE CONTAS',
    docSubtitle:
      'Acerto de Contas Final por Cessação do Contrato de Trabalho · Legislação Laboral Vigente',
    sec1Title: '1. Identificação do Trabalhador e Enquadramento Contratual',
    sec2Title: '2. Discriminação das Rubricas e Memória de Cálculo',
    sec3Title: '3. Nota Legal, Declaração de Quitação e Assinaturas',
    lblWorker: 'Nome Completo',
    lblMec: 'N.º Mecanográfico',
    lblRoleDept: 'Função / Departamento',
    lblProcess: 'Processo Disciplinar',
    lblContract: 'Tipo de Contrato',
    lblSize: 'Dimensão da Empresa',
    lblReason: 'Motivo da Cessação',
    lblSeniority: 'Antiguidade Apurada',
    lblBaseSalary: 'Salário Base Mensal',
    lblDailyRate: 'Valor Dia',
    lblDates: 'Admissão / Cessação',
    colNo: 'N.º',
    colRubrica: 'Rubrica e Memória de Cálculo',
    colAmount: 'Valor (Kz)',
    totalGrossLabel: 'TOTAL GERAL BRUTO A PAGAR',
    legalNote:
      'Valores brutos apurados nos termos da Legislação Laboral Vigente. Sobre as rubricas legalmente sujeitas incidem as retenções obrigatórias de IRT e Segurança Social (INSS) conforme a legislação fiscal vigente.',
    quitacaoDeclaration:
      'Declaro ter tomado conhecimento integral da discriminação das rubricas e respetiva memória de cálculo acima apresentadas, recebendo o presente recibo de fecho de contas.',
    employerSign: 'Pela Entidade Empregadora (RH / Direção)',
    workerSign: 'Assinatura e Quitação do Trabalhador',
    datePlaceLine: 'Data: ____ / ____ / ________',
    stampFallback: 'RH & COMPLIANCE',
    footerLeft: 'Documento Oficial de Recursos Humanos · LGT Legislação Laboral Vigente (Angola)',
  };

  return language === 'pt-ao' ? deepConvertToAngolaPreAO90(basePt) : basePt;
}

/**
 * Institutional A4 Sheet for Final Settlement (Fecho de Contas).
 * Designed for direct crisp A4 printing (Ctrl+P / window.print) and on-screen A4 preview.
 */
export function FinalSettlementA4Sheet({
  language,
  company,
  form,
  result,
  contractTypeLabel,
  cessationReasonLabel,
  companySizeLabel,
  senioritySummaryText,
  primarySigner,
  includeSignature,
  includeStamp = true,
  blankSignatureSpace = false,
  additionalSignatories = [],
}: FinalSettlementA4Props) {
  const copy = getA4Copy(language);
  const effectiveIncludeSignature =
    includeSignature !== undefined ? includeSignature : !blankSignatureSpace;
  const effectiveIncludeStamp = includeStamp !== false;
  const resolvedEmployerName =
    primarySigner?.name || company.legalRepresentative || 'Representante Legal';
  const resolvedEmployerRole =
    primarySigner?.role || company.legalRepresentativeRole || 'Direcção / Recursos Humanos';
  const { primaryLine: distinctEmployerName, secondaryLine: distinctEmployerRole } =
    resolveDistinctSignerLines(resolvedEmployerName, resolvedEmployerRole);
  const resolvedEmployerSig = effectiveIncludeSignature
    ? primarySigner?.signatureDataUrl ?? company.signatureDataUrl
    : undefined;
  const todayIso = new Date().toISOString().slice(0, 10);
  const formattedToday = formatDatePt(todayIso);
  const refCode = form.processCode
    ? `FC-${form.processCode}`
    : `FC-${todayIso.slice(0, 7).replace('-', '')}`;

  const roleDept = [form.employeeRole, form.employeeDepartment].filter(Boolean).join(' · ') || '—';
  const datesValue =
    form.admissionDate || form.cessationDate
      ? `${form.admissionDate ? formatDatePt(form.admissionDate) : '—'} → ${
          form.cessationDate ? formatDatePt(form.cessationDate) : '—'
        }`
      : '—';

  const contactLine = [company.phone, company.email, company.website].filter(Boolean).join(' · ');

  return (
    <article className="theme-light-paper bg-white text-slate-900 w-full leading-normal">
      {/* ==================== OFFICIAL COMPANY LETTERHEAD ==================== */}
      <header className="flex items-start justify-between gap-6 pb-4 border-b-2 border-slate-900">
        <div className="flex items-center gap-4 min-w-0">
          {company.logoDataUrl ? (
            <img
              src={company.logoDataUrl}
              alt={`Logótipo ${company.companyName}`}
              referrerPolicy="no-referrer"
              className="h-14 w-auto max-w-[140px] object-contain shrink-0"
            />
          ) : (
            <div className="h-12 w-12 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-base shrink-0">
              {(company.companyName || 'LL').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-[17px] font-bold text-slate-950 tracking-tight leading-snug">
              {company.companyName || 'Entidade Empregadora'}
            </h1>
            <p className="text-[11px] text-slate-600 mt-0.5">
              NIF: <span className="font-mono tabular-nums">{company.nif || '—'}</span>
              {company.city ? ` · ${company.city}` : ''}
            </p>
            {company.address && (
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{company.address}</p>
            )}
            {contactLine && (
              <p className="text-[10.5px] text-slate-500 leading-snug">{contactLine}</p>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {copy.refLabel}
          </p>
          <p className="text-[13px] font-mono font-bold text-slate-950 tabular-nums mt-0.5">
            {refCode}
          </p>
          <p className="text-[11px] text-slate-600 mt-1 tabular-nums">
            {copy.issuedLabel}: <span className="font-mono">{formattedToday}</span>
          </p>
          <p className="text-[10px] font-mono text-slate-400 mt-0.5">AOA / Kz · Conforme Legislação Laboral Vigente</p>
        </div>
      </header>

      {/* ==================== DOCUMENT TITLE STRIP ==================== */}
      <div className="py-3.5 border-b border-slate-200 flex items-baseline justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-slate-950 uppercase">
            {copy.docTitle}
          </h2>
          <p className="text-[11px] text-slate-600 mt-0.5">{copy.docSubtitle}</p>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
            {copy.totalGrossLabel}
          </span>
          <span className="text-[15px] font-bold font-mono tabular-nums text-blue-950">
            {formatKwanza(result.totalGross)}
          </span>
        </div>
      </div>

      {/* ==================== SECTION 1: WORKER & CONTRACT METADATA ==================== */}
      <section className="mt-4 print-avoid-break">
        <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-700 bg-slate-100 px-3 py-1.5 border border-slate-200 border-b-0">
          {copy.sec1Title}
        </h3>
        <div className="border border-slate-200 grid grid-cols-2 divide-y divide-slate-200 text-[11px]">
          <div className="px-3 py-2 border-r border-slate-200">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblWorker}
            </span>
            <span className="font-semibold text-slate-950 block mt-0.5">
              {form.employeeName || '—'}
            </span>
          </div>
          <div className="px-3 py-2">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblMec}
            </span>
            <span className="font-mono font-semibold text-slate-950 tabular-nums block mt-0.5">
              {form.employeeMec || '—'}
            </span>
          </div>

          <div className="px-3 py-2 border-r border-slate-200 bg-slate-50/60">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblRoleDept}
            </span>
            <span className="text-slate-900 block mt-0.5">{roleDept}</span>
          </div>
          <div className="px-3 py-2 bg-slate-50/60">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblProcess}
            </span>
            <span className="font-mono text-slate-900 tabular-nums block mt-0.5">
              {form.processCode || '—'}
            </span>
          </div>

          <div className="px-3 py-2 border-r border-slate-200">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblContract}
            </span>
            <span className="text-slate-900 block mt-0.5">{contractTypeLabel}</span>
          </div>
          <div className="px-3 py-2">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblSize}
            </span>
            <span className="text-slate-900 block mt-0.5">{companySizeLabel}</span>
          </div>

          <div className="px-3 py-2 border-r border-slate-200 bg-slate-50/60">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblReason}
            </span>
            <span className="font-medium text-slate-950 block mt-0.5">{cessationReasonLabel}</span>
            {form.cessationReason === 'iniciativa_trabalhador' && (
              <span className="text-[10px] text-slate-600 block mt-0.5 font-mono">
                {form.resignationLetterDate
                  ? `Carta: ${formatDatePt(form.resignationLetterDate)} · `
                  : ''}
                Aviso Prévio: {(form.workerObservedNotice ?? true) ? 'Cumprido' : 'Não cumprido'}
              </span>
            )}
          </div>
          <div className="px-3 py-2 bg-slate-50/60">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblSeniority}
            </span>
            <span className="font-mono text-slate-900 tabular-nums block mt-0.5">
              {senioritySummaryText}
            </span>
          </div>

          <div className="px-3 py-2 border-r border-slate-200">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblBaseSalary}
            </span>
            <span className="font-mono font-semibold text-slate-950 tabular-nums block mt-0.5">
              {formatKwanza(form.baseSalary)}
            </span>
          </div>
          <div className="px-3 py-2">
            <span className="text-[9.5px] uppercase tracking-wider text-slate-500 block">
              {copy.lblDailyRate} (÷{form.dailyDivisor}) · {copy.lblDates}
            </span>
            <span className="font-mono text-slate-900 tabular-nums block mt-0.5">
              {formatKwanza(result.dailyRate)} · {datesValue}
            </span>
          </div>
        </div>
      </section>

      {/* ==================== SECTION 2: ITEMIZED BREAKDOWN TABLE ==================== */}
      <section className="mt-4">
        <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-700 bg-slate-100 px-3 py-1.5 border border-slate-200 border-b-0">
          {copy.sec2Title}
        </h3>
        <table className="w-full border-collapse border border-slate-200 text-[11px]">
          <thead>
            <tr className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
              <th className="py-2 px-2.5 text-left font-semibold w-10">{copy.colNo}</th>
              <th className="py-2 px-2.5 text-left font-semibold">{copy.colRubrica}</th>
              <th className="py-2 px-3 text-right font-semibold whitespace-nowrap w-36">
                {copy.colAmount}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {result.lines.map((line, idx) => (
              <tr
                key={line.id}
                className={`print-avoid-break ${idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}`}
              >
                <td className="py-2 px-2.5 align-top font-mono text-[10.5px] font-semibold text-slate-500 tabular-nums">
                  {line.number}
                </td>
                <td className="py-2 px-2.5 align-top">
                  <div className="font-semibold text-slate-950 leading-snug">{line.title}</div>
                  <div className="text-[10px] font-mono tabular-nums text-slate-600 mt-0.5 leading-snug break-words">
                    {line.formulaMemory}
                  </div>
                </td>
                <td
                  className={`py-2 px-3 align-top text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                    line.amount > 0 ? 'text-slate-950' : 'text-slate-400'
                  }`}
                >
                  {formatKwanza(line.amount)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="print-avoid-break bg-blue-50/90 border-t-2 border-slate-900">
              <td
                colSpan={2}
                className="py-2.5 px-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-950"
              >
                {copy.totalGrossLabel}
              </td>
              <td className="py-2.5 px-3 text-right text-[13.5px] font-bold font-mono tabular-nums text-blue-950 whitespace-nowrap">
                {formatKwanza(result.totalGross)}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      {/* ==================== SECTION 3: LEGAL NOTE, QUITAÇÃO & SIGNATURES ==================== */}
      <section className="mt-4 print-avoid-break">
        <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-700 bg-slate-100 px-3 py-1.5 border border-slate-200">
          {copy.sec3Title}
        </h3>
        <div className="border border-t-0 border-slate-200 px-3.5 py-2.5 space-y-1.5 text-[10px] leading-relaxed text-slate-600">
          <p>{copy.legalNote}</p>
          <p className="italic text-slate-800">{copy.quitacaoDeclaration}</p>
        </div>

        {/* Dual Signatures + Corporate Stamp */}
        <div className="mt-5 grid grid-cols-2 gap-8 items-end">
          {/* Left: Employer Signature & Corporate Stamp */}
          <div>
            <p className="text-[10.5px] font-semibold text-slate-700 mb-2">
              {primarySigner?.headerLabel || copy.employerSign}
            </p>
            <div className="flex items-end gap-4 min-h-[68px]">
              <div className="flex-1 min-w-0">
                {resolvedEmployerSig ? (
                  <img
                    src={resolvedEmployerSig}
                    alt={resolvedEmployerName}
                    referrerPolicy="no-referrer"
                    className="h-12 max-w-[160px] object-contain object-left mb-1"
                  />
                ) : (
                  <div className="h-12" />
                )}
                <div className="border-t border-slate-400 pt-1">
                  <p className="text-[11px] font-semibold text-slate-950 truncate">
                    {distinctEmployerName}
                  </p>
                  {distinctEmployerRole && (
                    <p className="text-[10px] text-slate-500 truncate">
                      {distinctEmployerRole}
                    </p>
                  )}
                </div>
              </div>

              {effectiveIncludeStamp && (
                <div className="shrink-0">
                  {company.stampDataUrl ? (
                    <img
                      src={company.stampDataUrl}
                      alt="Carimbo Oficial da Empresa"
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 object-contain opacity-90"
                    />
                  ) : (
                    <div
                      className="w-32 border-2 border-blue-900/80 rounded px-2 py-1.5 text-center text-blue-900/90 -rotate-2 select-none"
                      aria-label="Carimbo Institucional"
                    >
                      <p className="text-[8px] font-bold tracking-wider uppercase truncate">
                        {company.companyName || 'ENTIDADE EMPREGADORA'}
                      </p>
                      <p className="text-[7.5px] font-mono tabular-nums mt-0.5">
                        NIF: {company.nif || '—'}
                      </p>
                      <p className="text-[7.5px] font-semibold uppercase mt-0.5 truncate">
                        {company.stampText || copy.stampFallback}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: Worker Signature & Date */}
          <div>
            <p className="text-[10.5px] font-semibold text-slate-700 mb-2">{copy.workerSign}</p>
            <div className="min-h-[68px] flex flex-col justify-end">
              <div className="h-12" />
              <div className="border-t border-slate-400 pt-1">
                <p className="text-[11px] font-semibold text-slate-950 truncate">
                  {form.employeeName || 'Trabalhador(a)'}
                </p>
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span className="font-mono tabular-nums">
                    {form.employeeMec ? `N.º Mec.: ${form.employeeMec}` : 'N.º Mec.: ______________'}
                  </span>
                  <span className="font-mono">{copy.datePlaceLine}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Additional Signatories / Co-Signatories */}
        {additionalSignatories.length > 0 && (
          <div className="mt-6 pt-4 border-t border-slate-200 grid grid-cols-2 gap-8 items-end print-avoid-break">
            {additionalSignatories.map((sig, idx) => {
              const { primaryLine: extraName, secondaryLine: extraRole } =
                resolveDistinctSignerLines(sig.name, sig.role);
              return (
              <div key={sig.id || `${sig.name}-${idx}`} className="flex flex-col justify-end">
                <p className="text-[10.5px] font-semibold text-slate-700 mb-2">
                  {sig.headerLabel || 'Signatário'}
                </p>
                <div className="min-h-[64px] flex flex-col justify-end">
                  {effectiveIncludeSignature && sig.signatureDataUrl ? (
                    <img
                      src={sig.signatureDataUrl}
                      alt={sig.name}
                      referrerPolicy="no-referrer"
                      className="h-11 max-w-[155px] object-contain object-left mb-1"
                    />
                  ) : (
                    <div className="h-11" />
                  )}
                  <div className="border-t border-slate-400 pt-1">
                    <p className="text-[11px] font-semibold text-slate-950 truncate">{extraName}</p>
                    {extraRole && (
                      <p className="text-[10px] text-slate-500 truncate">{extraRole}</p>
                    )}
                    {sig.includeDateLine && (
                      <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                        {copy.datePlaceLine}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ==================== INSTITUTIONAL FOOTER ==================== */}
      <footer className="mt-6 pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-[9.5px] text-slate-500">
        <span>{buildCompanyDocumentFooterLine(company) || copy.footerLeft}</span>
        <span className="font-mono tabular-nums">
          {[company.city, formattedToday, refCode].filter(Boolean).join(' · ')}
        </span>
      </footer>
    </article>
  );
}

interface FinalSettlementPrintPreviewModalProps extends FinalSettlementA4Props {
  open: boolean;
  onClose: () => void;
  onExportPdf: (signatoryOpts?: FinalSettlementSignatoryOptions) => void;
  exportingPdf: boolean;
}

export function FinalSettlementPrintPreviewModal({
  open,
  onClose,
  onExportPdf,
  exportingPdf,
  ...sheetProps
}: FinalSettlementPrintPreviewModalProps) {
  const { activeSignatories, defaultAdditionalSignatories, teamMembers } = useSignatories();
  const [signatoriesOpen, setSignatoriesOpen] = useState(false);
  const [primaryKey, setPrimaryKey] = useState<string>('default');
  const [includeSignature, setIncludeSignature] = useState<boolean>(
    sheetProps.includeSignature !== undefined ? sheetProps.includeSignature : !sheetProps.blankSignatureSpace
  );
  const [includeStamp, setIncludeStamp] = useState<boolean>(sheetProps.includeStamp !== false);
  const [additionalSignatories, setAdditionalSignatories] = useState<DocumentSignatureEntry[]>([]);

  const defaultPrimaryName = sheetProps.company.legalRepresentative || 'Representante Legal';
  const defaultPrimaryRole =
    sheetProps.company.legalRepresentativeRole || 'Direcção / Recursos Humanos';

  useEffect(() => {
    if (!open) return;
    setPrimaryKey('default');
    setIncludeSignature(
      sheetProps.includeSignature !== undefined
        ? sheetProps.includeSignature
        : !sheetProps.blankSignatureSpace
    );
    setIncludeStamp(sheetProps.includeStamp !== false);
    setSignatoriesOpen(false);
    const primaryLower = defaultPrimaryName.trim().toLowerCase();
    setAdditionalSignatories(
      (sheetProps.additionalSignatories ?? defaultAdditionalSignatories).filter(
        (s) => s.name.trim().toLowerCase() !== primaryLower
      )
    );
  }, [
    open,
    defaultAdditionalSignatories,
    defaultPrimaryName,
    sheetProps.includeSignature,
    sheetProps.includeStamp,
    sheetProps.blankSignatureSpace,
    sheetProps.additionalSignatories,
  ]);

  const resolvedPrimarySigner = useMemo<DocumentSignatureEntry | undefined>(() => {
    if (primaryKey === 'default' || primaryKey === 'company') {
      return undefined;
    }
    if (primaryKey.startsWith('sig:')) {
      const id = primaryKey.slice(4);
      const found = activeSignatories.find((s) => s.id === id);
      if (found) {
        return {
          id: found.id,
          name: found.name,
          role: found.role,
          headerLabel: found.department || undefined,
          signatureDataUrl: found.signatureDataUrl || undefined,
        };
      }
    }
    if (primaryKey.startsWith('member:')) {
      const id = primaryKey.slice(7);
      const found = teamMembers.find((m) => m.id === id);
      if (found) {
        return {
          id: `member:${found.id}`,
          name: found.name,
          role: found.title || (found.role === 'admin' ? 'Administrador' : 'Recursos Humanos'),
          signatureDataUrl: found.signatureDataUrl || sheetProps.company.signatureDataUrl,
        };
      }
    }
    return undefined;
  }, [primaryKey, activeSignatories, teamMembers, sheetProps.company.signatureDataUrl]);

  if (!open) return null;
  const copy = getA4Copy(sheetProps.language);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 overflow-y-auto p-2 sm:p-6 flex flex-col items-center print:static print:inset-auto print:bg-white print:p-0 print:overflow-visible">
      {/* Toolbar (hidden on print) */}
      <div className="no-print w-full max-w-[210mm] shrink-0 bg-slate-900 text-white px-4 sm:px-5 py-3.5 rounded-t-xl border border-slate-800 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{copy.previewTitle}</p>
            <p className="text-xs text-slate-400 truncate">{copy.previewSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.btnClose}
            className="p-1.5 -mr-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full min-w-0 flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-800/90">
          <button
            type="button"
            onClick={() => setIncludeSignature((prev) => !prev)}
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
            onClick={() => setSignatoriesOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
              signatoriesOpen
                ? 'bg-amber-400 text-slate-950 font-semibold'
                : 'text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Signatários ({1 + additionalSignatories.length})
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() =>
              onExportPdf({
                primarySigner: resolvedPrimarySigner,
                includeSignature,
                includeStamp,
                blankSignatureSpace: !includeSignature,
                additionalSignatories,
              })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-600 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {exportingPdf ? copy.btnExporting : copy.btnDownloadPdf}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-white hover:bg-slate-100 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {copy.btnPrintA4}
          </button>
        </div>
      </div>

      {signatoriesOpen && (
        <DocumentSignatoriesEditor
          company={sheetProps.company}
          defaultPrimaryLabel="Representante Legal"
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
          onClose={() => setSignatoriesOpen(false)}
        />
      )}

      {/* A4 Paper Sheet Preview & Direct Print Surface */}
      <div className="print-only-container w-full max-w-[210mm] shrink-0 bg-white text-slate-900 px-8 sm:px-12 py-9 sm:py-10 rounded-b-xl shadow-2xl border border-t-0 border-slate-200">
        <FinalSettlementA4Sheet
          {...sheetProps}
          primarySigner={resolvedPrimarySigner}
          includeSignature={includeSignature}
          includeStamp={includeStamp}
          blankSignatureSpace={!includeSignature}
          additionalSignatories={additionalSignatories}
        />
      </div>
    </div>
  );
}
