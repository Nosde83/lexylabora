import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Archive,
  Calculator,
  Check,
  Clock,
  Download,
  Eye,
  FileDown,
  FileEdit,
  FileSpreadsheet,
  Info,
  Link2,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  Unlink2,
  UserCheck,
  X,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { VerticalTabsLayout } from './VerticalTabsLayout';
import { ConfirmActionModal } from './ConfirmActionModal';
import { FloatingActionButton } from './FloatingActionButton';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import {
  clampNum,
  clampStr,
  type AppLanguage,
  type CompanySettings,
  type DisciplinaryProcess,
  type Employee,
  type FinalSettlementRecord,
} from '../types';
import {
  calculateFinalSettlement,
  computeSeniorityFromDates,
  formatKwanza,
  suggestNoticeDays,
  type AllowancePaymentMode,
  type CompanySizeLgt,
  type DailyRateDivisor,
  type FinalSettlementInput,
  type OtherCreditEntry,
  type SeniorityInputMode,
  type SettlementCessationReason,
  type SettlementContractType,
} from '../utils/finalSettlement';
import {
  buildWorkerDocumentFilenameBase,
  exportFinalSettlementPdf,
  generateFinalSettlementPdfBlob,
  type FinalSettlementPdfOptions,
} from '../utils/documentExport';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';
import { useSignatories } from '../hooks/SignatoriesContext';
import {
  FinalSettlementA4Sheet,
  FinalSettlementPrintPreviewModal,
  type FinalSettlementSignatoryOptions,
} from './FinalSettlementPrintSheet';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { GmailNotifyModal, type GmailSuggestedRecipient } from './GmailNotifyModal';
import { NumericInput, parseFormattedNumberString } from './NumericInput';
import type { WorkspaceHierarchyInfo } from '../utils/teamAccess';
import {
  isRecordAwaitingApproval,
  submitSensitiveApprovalRequest,
} from '../utils/approvalWorkflow';

interface FinalSettlementViewProps {
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  hierarchy?: WorkspaceHierarchyInfo;
  language: AppLanguage;
  company: CompanySettings;
  employees: Employee[];
  processes: DisciplinaryProcess[];
  savedSettlements: FinalSettlementRecord[];
  preselectedProcessId?: string | null;
  preselectedEmployeeId?: string | null;
  onClearPreselections?: () => void;
  onSaveDefaultCompanySize?: (size: CompanySizeLgt) => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

interface CopyBundle {
  pageTitle: string;
  pageSubtitle: string;
  prefillTitle: string;
  prefillProcessPlaceholder: string;
  prefillEmployeePlaceholder: string;
  prefillDismissalTag: string;
  prefillLoadedToast: string;
  btnReset: string;
  btnPrint: string;
  btnExportPdf: string;
  btnExporting: string;
  pdfSuccessTitle: string;
  pdfSuccessBody: string;
  pdfErrorTitle: string;
  secATitle: string;
  secASubtitle: string;
  secBTitle: string;
  secBSubtitle: string;
  workerDetailsToggle: string;
  lblWorkerName: string;
  phWorkerName: string;
  lblWorkerMec: string;
  phWorkerMec: string;
  lblWorkerRole: string;
  phWorkerRole: string;
  lblWorkerDept: string;
  phWorkerDept: string;
  lblBaseSalary: string;
  tipBaseSalary: string;
  lblContractType: string;
  tipContractType: string;
  contracts: Record<SettlementContractType, string>;
  lblReason: string;
  tipReason: string;
  reasons: Record<SettlementCessationReason, { label: string; hint: string }>;
  lblSeniority: string;
  tipSeniority: string;
  modeDates: string;
  modeManual: string;
  lblAdmissionDate: string;
  lblCessationDate: string;
  lblYears: string;
  lblMonths: string;
  calculatedSeniority: string;
  invalidDatesWarn: string;
  lblCompanySize: string;
  tipCompanySize: string;
  sizes: Record<CompanySizeLgt, { label: string; rule: string }>;
  lblDailyBasis: string;
  tipDailyBasis: string;
  dailyRateLabel: string;
  r1Title: string;
  r1DaysLabel: string;
  r1Tip: string;
  r2Title: string;
  r2ToggleLabel: string;
  r2ObservedHint: string;
  r2DaysLabel: string;
  r2SuggestedBtn: string;
  r2Tip: string;
  r3PrevTitle: string;
  r3PrevDaysLabel: string;
  r3FullMonthBtn: string;
  r3PrevTip: string;
  r3CurrTitle: string;
  r3CurrMonthsLabel: string;
  r3CurrTip: string;
  r4PrevTitle: string;
  r4PctLabel: string;
  r4PrevTip: string;
  r4CurrTitle: string;
  r4CurrTip: string;
  r5Title: string;
  r5PctLabel: string;
  r5MonthsLabel: string;
  r5SyncedLabel: string;
  r5ResyncBtn: string;
  r5Tip: string;
  allowanceStatusLabel: string;
  allowancePaidBtn: string;
  allowanceUnpaidBtn: string;
  allowancePayModeLabel: string;
  allowanceModeProportional: string;
  allowanceModeIntegral: string;
  allowanceProportionalMonthsLabel: string;
  allowanceIntegralNote: string;
  r6Title: string;
  r6AutoLabel: string;
  r6ManualToggle: string;
  r6ManualAmountLabel: string;
  r6Tip: string;
  r7Title: string;
  r7AmountLabel: string;
  r7DescLabel: string;
  r7DescPlaceholder: string;
  r7AddBtn: string;
  r7RemoveLabel: string;
  r7Tip: string;
  modalCreditTitle: string;
  modalCreditSubtitle: string;
  modalCancelBtn: string;
  modalSaveBtn: string;
  modalValidationError: string;
  summaryTitle: string;
  totalGrossLabel: string;
  colRubrica: string;
  colAmount: string;
  totalRowLabel: string;
  legalDisclaimer: string;
  printDocTitle: string;
  printEmployerSign: string;
  printWorkerSign: string;
  yearSingle: string;
  yearPlural: string;
  monthSingle: string;
  monthPlural: string;
}

function getCopy(language: AppLanguage): CopyBundle {
  if (language === 'en') {
    return {
      pageTitle: 'Final Settlement',
      pageSubtitle:
        'Automatic calculation of final contract termination credits under the Applicable Labour Legislation.',
      prefillTitle: 'Quick Pre-fill (optional)',
      prefillProcessPlaceholder: 'Load from Disciplinary Process…',
      prefillEmployeePlaceholder: 'Load from Employee Registry…',
      prefillDismissalTag: 'Dismissal',
      prefillLoadedToast: 'Employee and contract data loaded into the settlement calculator.',
      btnReset: 'Clear Data',
      btnPrint: 'Print',
      btnExportPdf: 'Generate PDF',
      btnExporting: 'Generating…',
      pdfSuccessTitle: 'Final Settlement PDF generated',
      pdfSuccessBody: 'Official HR settlement statement downloaded.',
      pdfErrorTitle: 'Failed to generate PDF',
      secATitle: 'A. Employee & Contract Base Data',
      secASubtitle: 'Core contractual parameters used to determine statutory entitlements.',
      secBTitle: 'B. Calculation Parameters by Item',
      secBSubtitle: 'Configure days, editable percentages, and credits for each settlement line.',
      workerDetailsToggle: 'Receipt Identification (for official PDF)',
      lblWorkerName: 'Employee Full Name',
      phWorkerName: 'e.g., João Manuel António',
      lblWorkerMec: 'Employee No.',
      phWorkerMec: 'e.g., MEC-0142',
      lblWorkerRole: 'Position / Role',
      phWorkerRole: 'e.g., Operations Technician',
      lblWorkerDept: 'Department',
      phWorkerDept: 'e.g., Logistics',
      lblBaseSalary: 'Monthly Base Salary (Kz)',
      tipBaseSalary:
        'Contractual monthly base salary in Angolan Kwanzas (AOA). Used as the legal reference for daily rate, vacation salary, allowances, and severance under LGT Applicable Labour Legislation.',
      lblContractType: 'Contract Type',
      tipContractType:
        'Indefinite-term, fixed-term, or probationary period contract (Conforme Legislação Laboral Vigente). Probationary termination carries no statutory severance compensation.',
      contracts: {
        indeterminado: 'Indefinite Term',
        determinado: 'Fixed Term',
        experimental: 'Probationary Period',
      },
      lblReason: 'Termination Reason',
      tipReason:
        'Determines statutory notice period and severance entitlement under Conforme Legislação Laboral Vigente. Disciplinary dismissal for just cause pays only accrued & proportional credits.',
      reasons: {
        despedimento_disciplinar: {
          label: 'Disciplinary dismissal (just cause)',
          hint: 'Disciplinary process ending in dismissal — no severance, accrued credits payable',
        },
        causas_objectivas: {
          label: 'Dismissal for objective causes',
          hint: 'Position elimination / restructuring — full statutory Conforme Legislação Laboral Vigente compensation',
        },
        sem_justa_causa: {
          label: 'Dismissal without just cause / unfair',
          hint: 'Statutory compensation with minimum months floor by company size',
        },
        caducidade_termo: {
          label: 'Expiry of fixed-term contract',
          hint: 'End of agreed term — proportional compensation on contract duration',
        },
        mutuo_acordo: {
          label: 'Mutual agreement',
          hint: 'Base LGT calculation shown; use Manual Adjustment if a specific sum was agreed',
        },
        iniciativa_trabalhador: {
          label: 'Employee resignation (resignation letter)',
          hint: 'Voluntary resignation by worker — 0,00 Kz severance; accrued salary, vacation & allowances remain payable',
        },
      },
      lblSeniority: 'Company Seniority',
      tipSeniority:
        'Total service duration (completed years plus additional months). Under Conforme Legislação Laboral Vigente, any fraction of 3 or more months counts as 1 full year for compensation (e.g., 3 years and 3 months = 4 years).',
      modeDates: 'By Dates',
      modeManual: 'Manual',
      lblAdmissionDate: 'Hire Date',
      lblCessationDate: 'Termination Date',
      lblYears: 'Completed Years',
      lblMonths: 'Additional Months (0–11)',
      calculatedSeniority: 'Calculated seniority',
      invalidDatesWarn: 'Termination date must be on or after the hire date.',
      lblCompanySize: 'Company Dimension (Conforme Legislação Laboral Vigente)',
      tipCompanySize:
        'Under Conforme Legislação Laboral Vigente, base severance is 100% for the first 5 years and 50% for remaining years (≥3 months = +1 year), while company dimension sets statutory minimum floors for unfair dismissal.',
      sizes: {
        grande: { label: 'Large Enterprise', rule: '100% (5 yrs) · 50% · min 3m' },
        media: { label: 'Medium Enterprise', rule: '100% (5 yrs) · 50% · min 2m' },
        pequena: { label: 'Small Enterprise', rule: '100% (5 yrs) · 50% · min 2m' },
        micro: { label: 'Microenterprise', rule: '100% (5 yrs) · 50% · min 1m' },
      },
      lblDailyBasis: 'Daily Rate Basis',
      tipDailyBasis:
        'Statutory legal divisor is 30 calendar days per month (Base Salary ÷ 30). Optionally switch to 22 working days if applicable to company policy.',
      dailyRateLabel: 'Daily rate',
      r1Title: '1. Current Month Salary',
      r1DaysLabel: 'Days worked in termination month (0–30)',
      r1Tip: 'Proportional salary for days actually worked in the termination month: (Base Salary ÷ 30) × Days.',
      r2Title: '2. Indemnity for Missing Notice Period',
      r2ToggleLabel: 'Employer will indemnify missing notice period',
      r2ObservedHint: 'Notice observed or waived by law (0,00 Kz)',
      r2DaysLabel: 'Missing notice days',
      r2SuggestedBtn: 'Apply LGT suggestion',
      r2Tip:
        'If the employer does not observe the statutory prior notice (commonly 30 or 60 days depending on seniority and cause under Conforme Legislação Laboral Vigente), equivalent remuneration must be paid.',
      r3PrevTitle: '3. Vacation Month Salary — Prior Year',
      r3PrevDaysLabel: 'Accrued untaken vacation days from prior year (22 days = 1 full month)',
      r3FullMonthBtn: '22d (1 month)',
      r3PrevTip:
        'Salary corresponding to the untaken vacation period accrued in the prior year (22 working days = 1 base monthly salary under Conforme Legislação Laboral Vigente).',
      r3CurrTitle: '4. Vacation Month Salary — Current Year (Proportional)',
      r3CurrMonthsLabel: 'Months worked in current year (0–12)',
      r3CurrTip:
        'Proportional vacation-month salary accrued in the termination year: (Base Salary ÷ 12) × Months worked.',
      r4PrevTitle: '5. Vacation Allowance — Prior Year',
      r4PctLabel: 'Allowance percentage (%)',
      r4PrevTip:
        'Vacation allowance for the previous year (Conforme Legislação Laboral Vigente default 50% of base salary, editable). Mark whether it was already paid or still owed, and choose full or proportional payment.',
      r4CurrTitle: '6. Vacation Allowance — Current Year',
      r4CurrTip:
        'Vacation allowance for the termination year (Conforme Legislação Laboral Vigente default 50% of base salary, editable). Mark whether it was already paid or still owed, and choose proportional or full payment.',
      r5Title: '7. Christmas Allowance (Subsídio de Natal)',
      r5PctLabel: 'Allowance percentage (%)',
      r5MonthsLabel: 'Months worked in current year (0–12)',
      r5SyncedLabel: 'Synced with vacation',
      r5ResyncBtn: 'Re-sync',
      r5Tip:
        'Under Conforme Legislação Laboral Vigente, minimum mandatory Christmas allowance is 50% of base salary (editable). Mark whether already paid or still owed, and choose proportional or full payment.',
      allowanceStatusLabel: 'Payment status',
      allowancePaidBtn: 'Already paid',
      allowanceUnpaidBtn: 'Not yet paid',
      allowancePayModeLabel: 'Payment method',
      allowanceModeProportional: 'Proportional',
      allowanceModeIntegral: 'Full (12 months)',
      allowanceProportionalMonthsLabel: 'Proportional months (0–12)',
      allowanceIntegralNote: 'Full annual allowance',
      r6Title: '8. Termination Compensation (Conforme Legislação Laboral Vigente)',
      r6AutoLabel: 'Automatic Conforme Legislação Laboral Vigente calculation',
      r6ManualToggle: 'Manual Adjustment (specific agreement)',
      r6ManualAmountLabel: 'Custom compensation amount (Kz)',
      r6Tip:
        'Calculated under Applicable Labour Legislation: 100% of base salary for the first 5 years and 50% for remaining years, where 3 or more months count as 1 full year (e.g., 3y 3m = 4y). Enable Manual Adjustment for custom agreements.',
      r7Title: '9. Other Compensations / Labour Credits',
      r7AmountLabel: 'Amount (Kz)',
      r7DescLabel: 'Description',
      r7DescPlaceholder: 'e.g., Unpaid overtime, meal/transport allowance, bonus',
      r7AddBtn: 'Add compensation / credit',
      r7RemoveLabel: 'Remove entry',
      r7Tip: 'Add one or more additional labour credits due on termination (overtime, proportional allowances, bonuses, etc.).',
      modalCreditTitle: 'New Compensation / Labour Credit',
      modalCreditSubtitle: 'Enter the credit description and amount in Kwanzas (Kz) to include in the final settlement.',
      modalCancelBtn: 'Cancel',
      modalSaveBtn: 'Add Credit',
      modalValidationError: 'Please provide a description or an amount greater than 0 Kz.',
      summaryTitle: 'Real-Time Financial Summary',
      totalGrossLabel: 'Total Gross Payable',
      colRubrica: 'Item & Calculation Memory',
      colAmount: 'Amount (Kz)',
      totalRowLabel: 'Total Gross Settlement',
      legalDisclaimer:
        'Gross settlement figures under Angola General Labour Law (Applicable Labour Legislation). Statutory IRT and INSS withholdings apply to taxable items per current tax legislation.',
      printDocTitle: 'FINAL SETTLEMENT STATEMENT — Conforme Legislação Laboral Vigente',
      printEmployerSign: 'Employer (HR / Management)',
      printWorkerSign: 'Employee Signature & Acknowledgement',
      yearSingle: 'year',
      yearPlural: 'years',
      monthSingle: 'month',
      monthPlural: 'months',
    };
  }

  if (language === 'fr') {
    return {
      pageTitle: 'Solde de Tout Compte',
      pageSubtitle:
        'Calcul automatique du décompte final de cessation de contrat selon la Législation du Travail en Vigueur.',
      prefillTitle: 'Pré-remplissage rapide (facultatif)',
      prefillProcessPlaceholder: 'Charger depuis une Procédure Disciplinaire…',
      prefillEmployeePlaceholder: 'Charger depuis la Base du Personnel…',
      prefillDismissalTag: 'Licenciement',
      prefillLoadedToast: 'Données du salarié et du contrat chargées dans le calculateur.',
      btnReset: 'Effacer',
      btnPrint: 'Imprimer',
      btnExportPdf: 'Générer PDF',
      btnExporting: 'Génération…',
      pdfSuccessTitle: 'PDF Solde de Tout Compte généré',
      pdfSuccessBody: 'Reçu officiel RH téléchargé avec succès.',
      pdfErrorTitle: 'Erreur de génération PDF',
      secATitle: 'A. Données de Base du Salarié et du Contrat',
      secASubtitle: 'Paramètres contractuels déterminant les droits légaux.',
      secBTitle: 'B. Paramètres de Calcul par Rubrique',
      secBSubtitle: 'Configurez jours, pourcentages modifiables et crédits additionnels.',
      workerDetailsToggle: 'Identification sur le Reçu (PDF officiel)',
      lblWorkerName: 'Nom du Salarié',
      phWorkerName: 'ex. : João Manuel António',
      lblWorkerMec: 'N.º Matricule',
      phWorkerMec: 'ex. : MEC-0142',
      lblWorkerRole: 'Fonction',
      phWorkerRole: 'ex. : Technicien Opérations',
      lblWorkerDept: 'Département',
      phWorkerDept: 'ex. : Logistique',
      lblBaseSalary: 'Salaire Mensuel de Base (Kz)',
      tipBaseSalary:
        'Salaire mensuel de base contractuel en Kwanzas (AOA), base légale du calcul selon la Legislação Laboral Vigente.',
      lblContractType: 'Type de Contrat',
      tipContractType:
        'Contrat à durée indéterminée, déterminée ou période d’essai (Conforme Legislação Laboral Vigente). Aucune indemnité de cessation en période d’essai.',
      contracts: {
        indeterminado: 'Durée Indéterminée',
        determinado: 'Durée Déterminée',
        experimental: 'Période d’Essai',
      },
      lblReason: 'Motif de la Cessation',
      tipReason:
        'Détermine le préavis et l’indemnité de cessation selon la Legislação Laboral Vigente. Le licenciement disciplinaire pour juste motif n’ouvre pas droit à compensation de cessation.',
      reasons: {
        despedimento_disciplinar: {
          label: 'Licenciement disciplinaire (juste motif)',
          hint: 'Procédure disciplinaire — pas de compensation, crédits acquis dus',
        },
        causas_objectivas: {
          label: 'Licenciement pour causes objectives',
          hint: 'Suppression de poste / restructuration — compensation intégrale Conforme Legislação Laboral Vigente',
        },
        sem_justa_causa: {
          label: 'Licenciement sans juste motif / abusif',
          hint: 'Compensation avec plancher légal selon la taille de l’entreprise',
        },
        caducidade_termo: {
          label: 'Échéance du contrat à terme',
          hint: 'Fin du terme convenu — compensation proportionnelle',
        },
        mutuo_acordo: {
          label: 'Accord mutuel',
          hint: 'Base LGT calculée ; activez l’Ajustement Manuel si un montant spécifique est convenu',
        },
        iniciativa_trabalhador: {
          label: 'Initiative du travailleur (lettre de démission)',
          hint: 'Démission volontaire — pas de compensation de cessation ; salaires, congés et primes acquis dus',
        },
      },
      lblSeniority: 'Ancienneté dans l’Entreprise',
      tipSeniority:
        'Durée totale de service. Selon la Legislação Laboral Vigente, toute fraction de 3 mois ou plus compte comme 1 année complète pour la compensation (ex. : 3 ans et 3 mois = 4 ans).',
      modeDates: 'Par Dates',
      modeManual: 'Manuel',
      lblAdmissionDate: 'Date d’Embauche',
      lblCessationDate: 'Date de Cessation',
      lblYears: 'Années Complètes',
      lblMonths: 'Mois Additionnels (0–11)',
      calculatedSeniority: 'Ancienneté calculée',
      invalidDatesWarn: 'La date de cessation doit être postérieure ou égale à la date d’embauche.',
      lblCompanySize: 'Taille de l’Entreprise (Conforme Legislação Laboral Vigente)',
      tipCompanySize:
        'Selon la Legislação Laboral Vigente, la compensation est de 100% pour les 5 premières années et 50% pour les suivantes (≥3 mois = +1 an), la taille définissant les planchers légaux.',
      sizes: {
        grande: { label: 'Grande Entreprise', rule: '100% (5 ans) · 50% · min 3m' },
        media: { label: 'Moyenne Entreprise', rule: '100% (5 ans) · 50% · min 2m' },
        pequena: { label: 'Petite Entreprise', rule: '100% (5 ans) · 50% · min 2m' },
        micro: { label: 'Microentreprise', rule: '100% (5 ans) · 50% · min 1m' },
      },
      lblDailyBasis: 'Base du Taux Journalier',
      tipDailyBasis:
        'Diviseur légal standard de 30 jours calendaires (Salaire ÷ 30), ou 22 jours ouvrés si applicable.',
      dailyRateLabel: 'Valeur jour',
      r1Title: '1. Salaire du mois en cours',
      r1DaysLabel: 'Jours travaillés dans le mois (0–30)',
      r1Tip: 'Rémunération proportionnelle aux jours travaillés du mois de cessation : (Salaire ÷ 30) × Jours.',
      r2Title: '2. Indemnité pour défaut de préavis',
      r2ToggleLabel: 'L’employeur indemnise le préavis non effectué',
      r2ObservedHint: 'Préavis respecté ou non applicable (0,00 Kz)',
      r2DaysLabel: 'Jours de préavis manquants',
      r2SuggestedBtn: 'Suggestion LGT',
      r2Tip:
        'Due lorsque l’employeur ne respecte pas le délai légal de préavis (30 ou 60 jours selon ancienneté et motif, Conforme Legislação Laboral Vigente).',
      r3PrevTitle: '3. Mois de congés — Année précédente',
      r3PrevDaysLabel: 'Jours acquis non pris (année préc., 22j = 1 mois)',
      r3FullMonthBtn: '22j (1 mois)',
      r3PrevTip:
        'Salaire correspondant au mois de congés acquis et non pris de l’année précédente (base 22 jours ouvrés, Conforme Legislação Laboral Vigente).',
      r3CurrTitle: '4. Mois de congés — Année en cours (Prorata)',
      r3CurrMonthsLabel: 'Mois travaillés cette année (0–12)',
      r3CurrTip:
        'Salaire proportionnel du mois de congés pour l’année de cessation : (Salaire de base ÷ 12) × Mois travaillés.',
      r4PrevTitle: '5. Prime de congés — Année précédente',
      r4PctLabel: 'Pourcentage (%)',
      r4PrevTip:
        'Prime de congés de l’année précédente (minimum légal Conforme Legislação Laboral Vigente : 50%, modifiable). Indiquez si déjà payée ou due, en mode intégral ou proportionnel.',
      r4CurrTitle: '6. Prime de congés — Année en cours',
      r4CurrTip:
        'Prime de congés de l’année en cours (minimum Conforme Legislação Laboral Vigente : 50%, modifiable). Indiquez si déjà payée ou due, en mode proportionnel ou intégral.',
      r5Title: '7. Prime de Noël (Subsídio de Natal)',
      r5PctLabel: 'Pourcentage (%)',
      r5MonthsLabel: 'Mois travaillés cette année (0–12)',
      r5SyncedLabel: 'Synchronisé avec congés',
      r5ResyncBtn: 'Resynchroniser',
      r5Tip:
        'Minimum légal Conforme Legislação Laboral Vigente : 50% du salaire de base (modifiable). Indiquez si déjà payée ou due, au prorata ou intégralement.',
      allowanceStatusLabel: 'Statut de paiement',
      allowancePaidBtn: 'Déjà payé',
      allowanceUnpaidBtn: 'Pas encore payé',
      allowancePayModeLabel: 'Mode de paiement',
      allowanceModeProportional: 'Proportionnel',
      allowanceModeIntegral: 'Intégral (12 mois)',
      allowanceProportionalMonthsLabel: 'Mois proportionnels (0–12)',
      allowanceIntegralNote: 'Prime annuelle intégrale',
      r6Title: '8. Compensation de cessation (Conforme Legislação Laboral Vigente)',
      r6AutoLabel: 'Calcul automatique Conforme Legislação Laboral Vigente',
      r6ManualToggle: 'Ajustement Manuel (accord spécifique)',
      r6ManualAmountLabel: 'Montant personnalisé (Kz)',
      r6Tip:
        'Calculée selon la Legislação Laboral Vigente : 100% du salaire de base pour les 5 premières années et 50% pour les suivantes, avec ≥ 3 mois comptant comme 1 an complet (ex. : 3a 3m = 4a).',
      r7Title: '9. Autres compensations / Crédits laboraux',
      r7AmountLabel: 'Montant (Kz)',
      r7DescLabel: 'Description',
      r7DescPlaceholder: 'ex. : Heures supplémentaires, prime transport, bonus',
      r7AddBtn: 'Ajouter une compensation / crédit',
      r7RemoveLabel: 'Supprimer la ligne',
      r7Tip: 'Ajoutez autant de crédits salariaux complémentaires que nécessaire (heures sup., primes, indemnités).',
      modalCreditTitle: 'Nouvelle Compensation / Crédit Laboral',
      modalCreditSubtitle: 'Renseignez la description et le montant en Kwanzas (Kz) à ajouter au solde de tout compte.',
      modalCancelBtn: 'Annuler',
      modalSaveBtn: 'Ajouter le crédit',
      modalValidationError: 'Veuillez saisir une description ou un montant supérieur à 0 Kz.',
      summaryTitle: 'Résumé Financier en Temps Réel',
      totalGrossLabel: 'Total Brut à Payer',
      colRubrica: 'Rubrique & Mémoire de Calcul',
      colAmount: 'Montant (Kz)',
      totalRowLabel: 'Total Général Brut',
      legalDisclaimer:
        'Montants bruts établis selon la Législation du Travail en Vigueur. Les retenues IRT et INSS s’appliquent selon la loi.',
      printDocTitle: 'REÇU POUR SOLDE DE TOUT COMPTE — Conforme Legislação Laboral Vigente',
      printEmployerSign: 'Employeur (Direction / RH)',
      printWorkerSign: 'Signature du Salarié',
      yearSingle: 'an',
      yearPlural: 'ans',
      monthSingle: 'mois',
      monthPlural: 'mois',
    };
  }

  if (language === 'es') {
    return {
      pageTitle: 'Finiquito y Liquidación',
      pageSubtitle:
        'Cálculo automático del finiquito por cesación de contrato según la Legislación Laboral Vigente.',
      prefillTitle: 'Carga rápida (opcional)',
      prefillProcessPlaceholder: 'Cargar desde Expediente Disciplinario…',
      prefillEmployeePlaceholder: 'Cargar desde Base de Datos…',
      prefillDismissalTag: 'Despido',
      prefillLoadedToast: 'Datos del trabajador y contrato cargados en la calculadora.',
      btnReset: 'Limpiar Datos',
      btnPrint: 'Imprimir',
      btnExportPdf: 'Generar PDF',
      btnExporting: 'Generando…',
      pdfSuccessTitle: 'PDF de Finiquito generado',
      pdfSuccessBody: 'Recibo oficial de RH descargado correctamente.',
      pdfErrorTitle: 'Error al generar PDF',
      secATitle: 'A. Datos Base del Trabajador y Contrato',
      secASubtitle: 'Parámetros contractuales para determinar derechos legales.',
      secBTitle: 'B. Parámetros de Cálculo por Rubrica',
      secBSubtitle: 'Configure días, porcentajes editables y créditos laborales adicionales.',
      workerDetailsToggle: 'Identificación del Recibo (PDF oficial)',
      lblWorkerName: 'Nombre del Trabajador',
      phWorkerName: 'ej.: João Manuel António',
      lblWorkerMec: 'N.º Mecanográfico',
      phWorkerMec: 'ej.: MEC-0142',
      lblWorkerRole: 'Cargo / Función',
      phWorkerRole: 'ej.: Técnico de Operaciones',
      lblWorkerDept: 'Departamento',
      phWorkerDept: 'ej.: Logística',
      lblBaseSalary: 'Salario Base Mensual (Kz)',
      tipBaseSalary:
        'Salario base mensual en Kwanzas (AOA), referencia legal para valor diario, vacaciones, subsidios e indemnizaciones (Conforme Legislação Laboral Vigente).',
      lblContractType: 'Tipo de Contrato',
      tipContractType:
        'Tiempo indeterminado, determinado o período de prueba (Conforme Legislação Laboral Vigente). Sin indemnización en período de prueba.',
      contracts: {
        indeterminado: 'Tiempo Indeterminado',
        determinado: 'Tiempo Determinado',
        experimental: 'Período de Prueba',
      },
      lblReason: 'Motivo de la Cesación',
      tipReason:
        'Define el preaviso y la compensación según la Legislação Laboral Vigente. El despido disciplinario con justa causa liquida únicamente créditos devengados.',
      reasons: {
        despedimento_disciplinar: {
          label: 'Despido disciplinario (justa causa)',
          hint: 'Expediente disciplinario — sin compensación, solo créditos devengados',
        },
        causas_objectivas: {
          label: 'Despido por causas objetivas',
          hint: 'Extinción de puesto / reestructuración — compensación íntegra Conforme Legislação Laboral Vigente',
        },
        sem_justa_causa: {
          label: 'Despido sin justa causa / improcedente',
          hint: 'Compensación con mínimo legal según dimensión de la empresa',
        },
        caducidade_termo: {
          label: 'Caducidad de contrato a plazo',
          hint: 'Fin del término pactado — compensación proporcional',
        },
        mutuo_acordo: {
          label: 'Mutuo acuerdo',
          hint: 'Base LGT calculada; use Ajuste Manual si pactaron una cuantía específica',
        },
        iniciativa_trabalhador: {
          label: 'Iniciativa del trabajador (carta de dimisión)',
          hint: 'Renuncia voluntaria — sin compensación por cesación; salarios, vacaciones y subsidios devengados debidos',
        },
      },
      lblSeniority: 'Antigüedad en la Empresa',
      tipSeniority:
        'Años completos y meses adicionales. Según la Legislação Laboral Vigente, 3 o más meses cuentan como 1 año completo para la compensación (ej.: 3 años y 3 meses = 4 años).',
      modeDates: 'Por Fechas',
      modeManual: 'Manual',
      lblAdmissionDate: 'Fecha de Ingreso',
      lblCessationDate: 'Fecha de Cesación',
      lblYears: 'Años Completos',
      lblMonths: 'Meses Adicionales (0–11)',
      calculatedSeniority: 'Antigüedad calculada',
      invalidDatesWarn: 'La fecha de cesación debe ser igual o posterior a la fecha de ingreso.',
      lblCompanySize: 'Dimensión de la Empresa (Conforme Legislação Laboral Vigente)',
      tipCompanySize:
        'Según la Legislação Laboral Vigente, la compensación es del 100% los primeros 5 años y 50% los restantes (≥3 meses = +1 año), fijando la dimensión los mínimos legales.',
      sizes: {
        grande: { label: 'Gran Empresa', rule: '100% (5 años) · 50% · mín 3m' },
        media: { label: 'Mediana Empresa', rule: '100% (5 años) · 50% · mín 2m' },
        pequena: { label: 'Pequeña Empresa', rule: '100% (5 años) · 50% · mín 2m' },
        micro: { label: 'Microempresa', rule: '100% (5 años) · 50% · mín 1m' },
      },
      lblDailyBasis: 'Base Valor Diario',
      tipDailyBasis:
        'Divisor legal estándar de 30 días naturales (Salario ÷ 30), con opción a 22 días hábiles.',
      dailyRateLabel: 'Valor día',
      r1Title: '1. Salario del mes en curso',
      r1DaysLabel: 'Días trabajados en el mes (0–30)',
      r1Tip: 'Salario proporcional a los días trabajados en el mes de cese: (Salario Base ÷ 30) × Días.',
      r2Title: '2. Indemnización por falta de preaviso',
      r2ToggleLabel: 'El empleador indemnizará el preaviso faltante',
      r2ObservedHint: 'Preaviso cumplido o no aplicable (0,00 Kz)',
      r2DaysLabel: 'Días de preaviso en falta',
      r2SuggestedBtn: 'Aplicar sugerencia LGT',
      r2Tip:
        'Cuando el empleador no concede el preaviso legal (30 o 60 días según antigüedad y causa, Conforme Legislação Laboral Vigente), debe indemnizar los días faltantes.',
      r3PrevTitle: '3. Mes de vacaciones — Año anterior',
      r3PrevDaysLabel: 'Días vencidos no disfrutados (22 días = 1 mes)',
      r3FullMonthBtn: '22d (1 mes)',
      r3PrevTip:
        'Salario del mes de vacaciones vencidas y no disfrutadas del año anterior (base 22 días hábiles, Conforme Legislação Laboral Vigente).',
      r3CurrTitle: '4. Mes de vacaciones — Año en curso (Proporcional)',
      r3CurrMonthsLabel: 'Meses trabajados año en curso (0–12)',
      r3CurrTip:
        'Salario proporcional del mes de vacaciones del año en curso: (Salario Base ÷ 12) × Meses trabajados.',
      r4PrevTitle: '5. Subsidio de vacaciones — Año anterior',
      r4PctLabel: 'Porcentaje (%)',
      r4PrevTip:
        'Subsidio de vacaciones del año anterior (mínimo Conforme Legislação Laboral Vigente: 50%, editable). Indique si ya fue pagado o sigue pendiente, en modalidad íntegra o proporcional.',
      r4CurrTitle: '6. Subsidio de vacaciones — Año en curso',
      r4CurrTip:
        'Subsidio de vacaciones del año actual (mínimo Conforme Legislação Laboral Vigente: 50%, editable). Indique si ya fue pagado o sigue pendiente, en modalidad proporcional o íntegra.',
      r5Title: '7. Subsidio de Navidad',
      r5PctLabel: 'Porcentaje (%)',
      r5MonthsLabel: 'Meses trabajados año en curso (0–12)',
      r5SyncedLabel: 'Sincronizado con vacaciones',
      r5ResyncBtn: 'Resincronizar',
      r5Tip:
        'Mínimo legal Conforme Legislação Laboral Vigente: 50% del salario base (editable). Indique si ya fue pagado o sigue pendiente, en modalidad proporcional o íntegra.',
      allowanceStatusLabel: 'Estado de pago',
      allowancePaidBtn: 'Ya fue pagado',
      allowanceUnpaidBtn: 'Aún no ha sido pagado',
      allowancePayModeLabel: 'Modalidad de pago',
      allowanceModeProportional: 'Proporcional',
      allowanceModeIntegral: 'Íntegro (12 meses)',
      allowanceProportionalMonthsLabel: 'Meses proporcionales (0–12)',
      allowanceIntegralNote: 'Subsidio anual íntegro',
      r6Title: '8. Compensación por cesación (Conforme Legislação Laboral Vigente)',
      r6AutoLabel: 'cálculo automático conforme Legislação Laboral Vigente',
      r6ManualToggle: 'Ajuste Manual (acuerdo específico)',
      r6ManualAmountLabel: 'Importe manual (Kz)',
      r6Tip:
        'Calculada conforme a la Legislación Laboral Vigente: 100% del salario base los primeros 5 años y 50% los restantes, contando 3 o más meses como 1 año completo (ej.: 3a 3m = 4a).',
      r7Title: '9. Otras compensaciones / Créditos laborales',
      r7AmountLabel: 'Importe (Kz)',
      r7DescLabel: 'Descripción',
      r7DescPlaceholder: 'ej.: Horas extras pendientes, subsidio alimentación, bono',
      r7AddBtn: 'Añadir compensación / crédito',
      r7RemoveLabel: 'Eliminar entrada',
      r7Tip: 'Añada tantas entradas de créditos laborales pendientes como necesite (horas extras, subsidios, bonos).',
      modalCreditTitle: 'Nueva Compensación / Crédito Laboral',
      modalCreditSubtitle: 'Indique la descripción del crédito y el importe en Kwanzas (Kz) para añadirlo al finiquito.',
      modalCancelBtn: 'Cancelar',
      modalSaveBtn: 'Añadir Crédito',
      modalValidationError: 'Indique una descripción o un importe superior a 0 Kz.',
      summaryTitle: 'Resumen Financiero en Tiempo Real',
      totalGrossLabel: 'Total Bruto a Pagar',
      colRubrica: 'Concepto y Memoria de Cálculo',
      colAmount: 'Importe (Kz)',
      totalRowLabel: 'Total General Bruto',
      legalDisclaimer:
        'Importes brutos conforme a la Legislación Laboral Vigente. Retenciones de IRT e INSS aplicables según ley.',
      printDocTitle: 'RECIBO DE FINIQUITO Y LIQUIDACIÓN — Conforme Legislação Laboral Vigente',
      printEmployerSign: 'Entidad Empleadora (RH / Dirección)',
      printWorkerSign: 'Firma y Recibí del Trabajador',
      yearSingle: 'año',
      yearPlural: 'años',
      monthSingle: 'mes',
      monthPlural: 'meses',
    };
  }

  // Base PT (automatically converted to Pre-AO90 when language === 'pt-ao')
  const basePt: CopyBundle = {
    pageTitle: 'Fecho de Contas',
    pageSubtitle:
      'Cálculo automático do acerto de contas final na cessação do contrato de trabalho em Angola (Legislação Laboral Vigente).',
    prefillTitle: 'Carregamento rápido (opcional)',
    prefillProcessPlaceholder: 'Importar de Processo Disciplinar…',
    prefillEmployeePlaceholder: 'Importar de Dados dos Trabalhadores…',
    prefillDismissalTag: 'Despedimento',
    prefillLoadedToast: 'Dados do trabalhador e do contrato carregados no simulador.',
    btnReset: 'Limpar Dados',
    btnPrint: 'Imprimir',
    btnExportPdf: 'Gerar PDF',
    btnExporting: 'A gerar…',
    pdfSuccessTitle: 'Recibo de Fecho de Contas gerado',
    pdfSuccessBody: 'Documento oficial de RH descarregado em PDF.',
    pdfErrorTitle: 'Erro ao gerar PDF',
    secATitle: 'A. Dados Base do Trabalhador e Contrato',
    secASubtitle: 'Parâmetros contratuais essenciais para apuramento das rubricas legais.',
    secBTitle: 'B. Parâmetros de Cálculo por Rubrica',
    secBSubtitle: 'Defina dias, percentuais editáveis e créditos adicionais para cada rubrica.',
    workerDetailsToggle: 'Identificação para o Recibo Oficial (PDF / Impressão)',
    lblWorkerName: 'Nome do Trabalhador',
    phWorkerName: 'Ex.: João Manuel António',
    lblWorkerMec: 'N.º Mecanográfico',
    phWorkerMec: 'Ex.: MEC-0142',
    lblWorkerRole: 'Função / Categoria',
    phWorkerRole: 'Ex.: Técnico de Operações',
    lblWorkerDept: 'Departamento',
    phWorkerDept: 'Ex.: Logística',
    lblBaseSalary: 'Salário Base Mensal (Kz)',
    tipBaseSalary:
      'Retribuição base mensal contratual em Kwanzas (AOA). Serve de referência legal para valor dia, mês de férias, subsídios e compensações na Legislação Laboral Vigente.',
    lblContractType: 'Tipo de Contrato',
    tipContractType:
      'Contrato por Tempo Indeterminado, Tempo Determinado ou Período Experimental (Legislação Laboral Vigente). No período experimental não há lugar a compensação de cessação.',
    contracts: {
      indeterminado: 'Tempo Indeterminado',
      determinado: 'Tempo Determinado',
      experimental: 'Período Experimental',
    },
    lblReason: 'Motivo da Cessação',
    tipReason:
      'Determina o aviso prévio e o direito a compensação Conforme Legislação Laboral Vigente. No despedimento disciplinar com justa causa são devidos apenas os créditos vencidos e proporcionais.',
    reasons: {
      despedimento_disciplinar: {
        label: 'Despedimento disciplinar (com justa causa)',
        hint: 'Processo disciplinar concluído — sem compensação, apenas créditos vencidos e proporcionais',
      },
      causas_objectivas: {
        label: 'Despedimento por causas objetivas',
        hint: 'Extinção de posto / reestruturação — compensação por escalões da Legislação Laboral Vigente',
      },
      sem_justa_causa: {
        label: 'Despedimento sem justa causa / improcedente',
        hint: 'Compensação com mínimo legal garantido por dimensão da empresa',
      },
      caducidade_termo: {
        label: 'Caducidade do contrato a termo',
        hint: 'Termo do prazo acordado — compensação proporcional à duração',
      },
      mutuo_acordo: {
        label: 'Mútuo acordo',
        hint: 'Referência LGT calculada; ative o Ajuste Manual caso exista valor negociado',
      },
      iniciativa_trabalhador: {
        label: 'Iniciativa do Trabalhador (Carta de Demissão)',
        hint: 'Demissão voluntária apresentada pelo trabalhador — sem compensação; apenas salários, férias e subsídios devidos',
      },
    },
    lblSeniority: 'Antiguidade na Empresa',
    tipSeniority:
      'Anos completos e meses adicionais de serviço. na Legislação Laboral Vigente, frações de 3 ou mais meses contam como 1 ano completo para o cálculo da compensação (ex.: 3 anos e 3 meses = 4 anos).',
    modeDates: 'Por Datas',
    modeManual: 'Manual',
    lblAdmissionDate: 'Data de Admissão',
    lblCessationDate: 'Data de Cessação',
    lblYears: 'Anos Completos',
    lblMonths: 'Meses Adicionais (0–11)',
    calculatedSeniority: 'Antiguidade apurada',
    invalidDatesWarn: 'A data de cessação deve ser igual ou posterior à data de admissão.',
    lblCompanySize: 'Dimensão da Empresa (Conforme Legislação Laboral Vigente)',
    tipCompanySize:
      'na Legislação Laboral Vigente, a compensação base é de 100% para os primeiros 5 anos e 50% para os restantes (≥ 3 meses = +1 ano), definindo a dimensão os mínimos legais em caso de despedimento improcedente.',
    sizes: {
      grande: { label: 'Grande Empresa', rule: '100% (5 anos) · 50% · mín 3m' },
      media: { label: 'Média Empresa', rule: '100% (5 anos) · 50% · mín 2m' },
      pequena: { label: 'Pequena Empresa', rule: '100% (5 anos) · 50% · mín 2m' },
      micro: { label: 'Microempresa', rule: '100% (5 anos) · 50% · mín 1m' },
    },
    lblDailyBasis: 'Divisor do Valor Dia',
    tipDailyBasis:
      'Padrão legal da LGT: Salário Base ÷ 30 dias de calendário. Pode alternar para ÷ 22 dias úteis se aplicável à política da empresa.',
    dailyRateLabel: 'Valor dia',
    r1Title: '1. Salário do mês corrente',
    r1DaysLabel: 'Dias trabalhados no mês da rescisão (0 a 30)',
    r1Tip:
      'Remuneração correspondente aos dias efetivamente trabalhados no mês da cessação: (Salário Base ÷ 30) × Dias Trabalhados.',
    r2Title: '2. Indemnização por falta de aviso prévio',
    r2ToggleLabel: 'Empregador vai indemnizar falta de aviso prévio',
    r2ObservedHint: 'Aviso prévio cumprido ou dispensado por lei (0,00 Kz)',
    r2DaysLabel: 'Dias de aviso prévio em falta',
    r2SuggestedBtn: 'Aplicar sugestão LGT',
    r2Tip:
      'Quando o empregador não observa o aviso prévio legal (regra geral 30 ou 60 dias consoante a antiguidade e o fundamento na Legislação Laboral Vigente), deve indemnizar os dias em falta.',
    r3PrevTitle: '3. Mês de férias — Ano anterior',
    r3PrevDaysLabel: 'Dias de férias vencidos não gozados (22 dias = 1 salário base)',
    r3FullMonthBtn: '22d (1 mês)',
    r3PrevTip:
      'Salário do mês de férias vencidas e não gozadas referentes ao ano anterior (22 dias úteis correspondem a 1 mês completo de salário base na Legislação Laboral Vigente).',
    r3CurrTitle: '4. Mês de férias — Ano corrente (Proporcional)',
    r3CurrMonthsLabel: 'Meses trabalhados no ano corrente (0 a 12)',
    r3CurrTip:
      'Salário proporcional do mês de férias referente ao ano da cessação: (Salário Base ÷ 12) × Meses Trabalhados.',
    r4PrevTitle: '5. Subsídio de férias — Ano anterior',
    r4PctLabel: 'Percentual (%)',
    r4PrevTip:
      'Subsídio de férias referente ao ano anterior (mínimo Conforme Legislação Laboral Vigente: 50% do salário base, editável). Indique se já foi pago ou ainda não foi pago e escolha pagamento integral ou proporcional.',
    r4CurrTitle: '6. Subsídio de férias — Ano corrente',
    r4CurrTip:
      'Subsídio de férias referente ao ano da cessação (mínimo Conforme Legislação Laboral Vigente: 50% do salário base, editável). Indique se já foi pago ou ainda não foi pago e escolha pagamento proporcional ou integral.',
    r5Title: '7. Subsídio de Natal',
    r5PctLabel: 'Percentual (%)',
    r5MonthsLabel: 'Meses trabalhados no ano corrente (0 a 12)',
    r5SyncedLabel: 'Sincronizado com férias',
    r5ResyncBtn: 'Sincronizar',
    r5Tip:
      'Conforme Legislação Laboral Vigente, o subsídio de Natal mínimo obrigatório é de 50% do salário base (editável). Indique se já foi pago ou ainda não foi pago e escolha pagamento proporcional ou integral.',
    allowanceStatusLabel: 'Situação do pagamento',
    allowancePaidBtn: 'Já foi pago',
    allowanceUnpaidBtn: 'Ainda não foi pago',
    allowancePayModeLabel: 'Forma de pagamento',
    allowanceModeProportional: 'Proporcional',
    allowanceModeIntegral: 'Integral (12 meses)',
    allowanceProportionalMonthsLabel: 'Meses proporcionais (0 a 12)',
    allowanceIntegralNote: 'Pagamento integral do subsídio',
    r6Title: '8. Compensação por cessação de contrato (Conforme Legislação Laboral Vigente)',
    r6AutoLabel: 'cálculo automático conforme Legislação Laboral Vigente',
    r6ManualToggle: 'Ajuste Manual (acordo específico)',
    r6ManualAmountLabel: 'Valor manual da compensação (Kz)',
    r6Tip:
      'Calculada segundo a Legislação Laboral Vigente: 100% do salário base por cada ano nos primeiros 5 anos e 50% nos anos restantes, contando 3 ou mais meses como 1 ano completo (ex.: 3 anos e 3 meses = 4 anos).',
    r7Title: '9. Outras compensações / Créditos laborais',
    r7AmountLabel: 'Valor (Kz)',
    r7DescLabel: 'Descrição do crédito / compensação',
    r7DescPlaceholder: 'Ex.: Horas extraordinárias, subsídio de alimentação/transporte, bónus',
    r7AddBtn: 'Adicionar compensação / crédito',
    r7RemoveLabel: 'Remover entrada',
    r7Tip:
      'Adicione uma ou mais entradas de créditos laborais em dívida na data da cessação (horas extraordinárias, subsídios proporcionais, bónus ou prémios devidos).',
    modalCreditTitle: 'Nova Compensação / Crédito Laboral',
    modalCreditSubtitle:
      'Indique primeiro a descrição do crédito laboral e em seguida o respetivo valor em Kwanzas (Kz).',
    modalCancelBtn: 'Cancelar',
    modalSaveBtn: 'Adicionar Crédito',
    modalValidationError: 'Indique uma descrição ou um valor superior a 0 Kz.',
    summaryTitle: 'Resumo Financeiro em Tempo Real',
    totalGrossLabel: 'Total Geral Bruto a Pagar',
    colRubrica: 'Rubrica e Memória de Cálculo',
    colAmount: 'Valor (Kz)',
    totalRowLabel: 'Total Geral Bruto',
    legalDisclaimer:
      'Valores brutos apurados nos termos da Legislação Laboral Vigente. Eventuais retenções de IRT e INSS sobre rubricas tributáveis seguem a legislação fiscal vigente.',
    printDocTitle: 'RECIBO DE FECHO DE CONTAS — Conforme Legislação Laboral Vigente',
    printEmployerSign: 'Pela Entidade Empregadora (RH / Direção)',
    printWorkerSign: 'Assinatura e Quitação do Trabalhador',
    yearSingle: 'ano',
    yearPlural: 'anos',
    monthSingle: 'mês',
    monthPlural: 'meses',
  };

  return language === 'pt-ao' ? deepConvertToAngolaPreAO90(basePt) : basePt;
}

function LegalTooltip({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <span
      ref={containerRef}
      className="relative inline-flex items-center align-middle ml-1.5"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          setOpen((v) => !v);
        }}
        aria-label={label}
        aria-expanded={open}
        className="w-4 h-4 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-blue-700 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-colors"
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute z-40 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 sm:w-72 p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[11px] leading-relaxed font-normal shadow-lg pointer-events-none"
        >
          {text}
        </span>
      )}
    </span>
  );
}

function PercentageInputRow({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="relative w-28">
        <NumericInput
          min={0}
          max={200}
          allowDecimals
          disabled={disabled}
          value={value}
          onValueChange={(next) => onChange(Math.max(0, Math.min(200, next)))}
          className="w-full pl-3 pr-7 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
        />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
          %
        </span>
      </div>
      {[50, 100].map((pct) => (
        <button
          key={pct}
          type="button"
          disabled={disabled}
          onClick={() => onChange(pct)}
          className={`px-2.5 py-2 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap disabled:opacity-45 ${
            value === pct
              ? 'bg-blue-50 border-blue-600 text-blue-800 font-semibold'
              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          {pct}%
        </button>
      ))}
    </div>
  );
}

function AllowanceControlCard({
  title,
  tooltip,
  amount,
  baseSalary,
  owed,
  onOwedChange,
  mode,
  onModeChange,
  percent,
  onPercentChange,
  months,
  onMonthsChange,
  copy,
  syncControl,
}: {
  title: string;
  tooltip: string;
  amount: number;
  baseSalary: number;
  owed: boolean;
  onOwedChange: (nextOwed: boolean) => void;
  mode: AllowancePaymentMode;
  onModeChange: (nextMode: AllowancePaymentMode) => void;
  percent: number;
  onPercentChange: (nextPct: number) => void;
  months: number;
  onMonthsChange: (nextMonths: number) => void;
  copy: CopyBundle;
  syncControl?: {
    synced: boolean;
    onResync: () => void;
  };
}) {
  return (
    <div className="p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center">
          {title}
          <LegalTooltip text={tooltip} label={title} />
        </h3>
        <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
          {formatKwanza(amount)}
        </span>
      </div>

      {/* Row 1: Payment status + Editable percentage */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-600 mb-1">
            {copy.allowanceStatusLabel}
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onOwedChange(false)}
              className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                !owed
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {copy.allowancePaidBtn}
            </button>
            <button
              type="button"
              onClick={() => onOwedChange(true)}
              className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                owed
                  ? 'bg-blue-700 border-blue-700 text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {copy.allowanceUnpaidBtn}
            </button>
          </div>
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">
            {copy.r4PctLabel}
          </label>
          <PercentageInputRow
            value={percent}
            onChange={onPercentChange}
            disabled={!owed}
          />
        </div>
      </div>

      {/* Row 2: Proportional vs Full payment mode (only when Ainda não foi pago) */}
      {owed && (
        <div className="bg-slate-50/80 border border-slate-200/80 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-600 mb-1">
              {copy.allowancePayModeLabel}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onModeChange('proportional')}
                className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  mode === 'proportional'
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {copy.allowanceModeProportional}
              </button>
              <button
                type="button"
                onClick={() => onModeChange('integral')}
                className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  mode === 'integral'
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {copy.allowanceModeIntegral}
              </button>
            </div>
          </div>

          {mode === 'proportional' ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs text-slate-600">
                  {copy.allowanceProportionalMonthsLabel}
                </label>
                {syncControl &&
                  (syncControl.synced ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap">
                      <Link2 className="w-3 h-3" />
                      {copy.r5SyncedLabel}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={syncControl.onResync}
                      className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline font-medium whitespace-nowrap"
                    >
                      <Unlink2 className="w-3 h-3" />
                      {copy.r5ResyncBtn}
                    </button>
                  ))}
              </div>
              <NumericInput
                min={0}
                max={12}
                allowDecimals={false}
                value={months}
                onValueChange={(next) => onMonthsChange(Math.max(0, Math.min(12, Math.floor(next))))}
                className="w-full px-3 py-2 text-sm border border-slate-200 bg-white rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              />
            </div>
          ) : (
            <div className="text-xs text-slate-600 pb-1.5 space-y-0.5">
              <div className="font-medium text-slate-700">
                {copy.allowanceIntegralNote}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-slate-500">
                {formatKwanza(baseSalary)} × {percent}%
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function makeCreditId(): string {
  return `cred-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface SettlementUserDefaults {
  companySize?: CompanySizeLgt;
  dailyDivisor?: DailyRateDivisor;
  vacationAllowancePrevYearPercent?: number;
  vacationAllowanceCurrentYearPercent?: number;
  christmasAllowancePercent?: number;
}

const VALID_COMPANY_SIZES: CompanySizeLgt[] = ['grande', 'media', 'pequena', 'micro'];
const VALID_CONTRACT_TYPES: SettlementContractType[] = ['indeterminado', 'determinado', 'experimental'];
const VALID_CESSATION_REASONS: SettlementCessationReason[] = [
  'despedimento_disciplinar',
  'causas_objectivas',
  'sem_justa_causa',
  'caducidade_termo',
  'mutuo_acordo',
  'iniciativa_trabalhador',
];
const VALID_SENIORITY_MODES: SeniorityInputMode[] = ['datas', 'manual'];

function isValidCompanySize(val: unknown): val is CompanySizeLgt {
  return typeof val === 'string' && VALID_COMPANY_SIZES.includes(val as CompanySizeLgt);
}

function sanitizeContractType(val: unknown): SettlementContractType {
  return typeof val === 'string' && VALID_CONTRACT_TYPES.includes(val as SettlementContractType)
    ? (val as SettlementContractType)
    : 'indeterminado';
}

function sanitizeCessationReason(val: unknown): SettlementCessationReason {
  return typeof val === 'string' && VALID_CESSATION_REASONS.includes(val as SettlementCessationReason)
    ? (val as SettlementCessationReason)
    : 'despedimento_disciplinar';
}

function sanitizeSeniorityMode(val: unknown): SeniorityInputMode {
  return typeof val === 'string' && VALID_SENIORITY_MODES.includes(val as SeniorityInputMode)
    ? (val as SeniorityInputMode)
    : 'manual';
}

function sanitizeCompanySize(val: unknown): CompanySizeLgt {
  return isValidCompanySize(val) ? val : 'media';
}

function getSettlementPrefsStorageKey(workspaceOwnerId: string): string {
  return `lexlabora_settlement_defaults_${workspaceOwnerId || 'default'}`;
}

function readSettlementDefaults(workspaceOwnerId: string): SettlementUserDefaults {
  try {
    const raw = window.localStorage.getItem(getSettlementPrefsStorageKey(workspaceOwnerId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: SettlementUserDefaults = {};
    if (isValidCompanySize(parsed.companySize)) out.companySize = parsed.companySize;
    if (parsed.dailyDivisor === 22 || parsed.dailyDivisor === 30) {
      out.dailyDivisor = parsed.dailyDivisor;
    }
    if (
      typeof parsed.vacationAllowancePrevYearPercent === 'number' &&
      Number.isFinite(parsed.vacationAllowancePrevYearPercent)
    ) {
      out.vacationAllowancePrevYearPercent = clampNum(
        parsed.vacationAllowancePrevYearPercent,
        0,
        300,
        50
      );
    }
    if (
      typeof parsed.vacationAllowanceCurrentYearPercent === 'number' &&
      Number.isFinite(parsed.vacationAllowanceCurrentYearPercent)
    ) {
      out.vacationAllowanceCurrentYearPercent = clampNum(
        parsed.vacationAllowanceCurrentYearPercent,
        0,
        300,
        50
      );
    }
    if (
      typeof parsed.christmasAllowancePercent === 'number' &&
      Number.isFinite(parsed.christmasAllowancePercent)
    ) {
      out.christmasAllowancePercent = clampNum(parsed.christmasAllowancePercent, 0, 300, 50);
    }
    return out;
  } catch {
    return {};
  }
}

function saveSettlementDefaults(
  workspaceOwnerId: string,
  patch: Partial<SettlementUserDefaults>
): void {
  try {
    const current = readSettlementDefaults(workspaceOwnerId);
    const next: SettlementUserDefaults = { ...current, ...patch };
    window.localStorage.setItem(
      getSettlementPrefsStorageKey(workspaceOwnerId),
      JSON.stringify(next)
    );
  } catch {
    // ignore storage quota / private mode errors
  }
}

function createInitialInput(defaults?: SettlementUserDefaults): FinalSettlementInput {
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = new Date().getMonth() + 1;
  const currentDay = Math.min(30, new Date().getDate());

  return {
    employeeName: '',
    employeeMec: '',
    employeeRole: '',
    employeeDepartment: '',
    processCode: '',
    baseSalary: 250000,
    contractType: 'indeterminado',
    cessationReason: 'despedimento_disciplinar',
    resignationLetterDate: '',
    workerObservedNotice: true,
    seniorityMode: 'manual',
    admissionDate: '',
    cessationDate: today,
    seniorityYears: 3,
    seniorityMonths: 0,
    companySize: defaults?.companySize || 'media',
    dailyDivisor: defaults?.dailyDivisor || 30,
    daysWorkedCurrentMonth: currentDay,
    indemnifyNoticePeriod: false,
    missingNoticeDays: 30,
    unusedVacationDaysPrevYear: 0,
    monthsWorkedCurrentYearVacation: currentMonth,
    vacationAllowancePrevYearOwed: false,
    vacationAllowancePrevYearMode: 'integral',
    vacationAllowancePrevYearMonths: 12,
    vacationAllowancePrevYearPercent: defaults?.vacationAllowancePrevYearPercent ?? 50,
    vacationAllowanceCurrentYearOwed: true,
    vacationAllowanceCurrentYearMode: 'proportional',
    vacationAllowanceCurrentYearMonths: currentMonth,
    vacationAllowanceCurrentYearPercent: defaults?.vacationAllowanceCurrentYearPercent ?? 50,
    christmasAllowanceOwed: true,
    christmasAllowanceMode: 'proportional',
    christmasAllowancePercent: defaults?.christmasAllowancePercent ?? 50,
    monthsWorkedCurrentYearChristmas: currentMonth,
    manualCompensationEnabled: false,
    manualCompensationAmount: 0,
    otherCredits: [],
  };
}

function mapEmployeeContractType(raw?: string): SettlementContractType {
  if (!raw) return 'indeterminado';
  const norm = raw.toLowerCase();
  if (norm.includes('determinado')) return 'determinado';
  if (norm.includes('estágio') || norm.includes('estagio') || norm.includes('experi')) {
    return 'experimental';
  }
  return 'indeterminado';
}

type SettlementViewTab = 'archive' | 'drafts';

function recordToSettlementInput(rec: FinalSettlementRecord): FinalSettlementInput {
  return {
    employeeName: rec.employeeName,
    employeeMec: rec.employeeMec,
    employeeRole: rec.employeeRole,
    employeeDepartment: rec.employeeDepartment,
    processCode: rec.processCode,
    baseSalary: rec.baseSalary,
    contractType: sanitizeContractType(rec.contractType),
    cessationReason: sanitizeCessationReason(rec.cessationReason),
    resignationLetterDate: rec.resignationLetterDate ?? '',
    workerObservedNotice: rec.workerObservedNotice ?? true,
    seniorityMode: sanitizeSeniorityMode(rec.seniorityMode),
    admissionDate: rec.admissionDate || '',
    cessationDate: rec.cessationDate || '',
    seniorityYears: clampNum(rec.seniorityYears, 0, 80, 0),
    seniorityMonths: clampNum(rec.seniorityMonths, 0, 11, 0),
    companySize: sanitizeCompanySize(rec.companySize),
    dailyDivisor: rec.dailyDivisor === 22 ? 22 : 30,
    daysWorkedCurrentMonth: rec.daysWorkedCurrentMonth,
    indemnifyNoticePeriod: rec.indemnifyNoticePeriod,
    missingNoticeDays: rec.missingNoticeDays,
    unusedVacationDaysPrevYear: rec.unusedVacationDaysPrevYear,
    monthsWorkedCurrentYearVacation: rec.monthsWorkedCurrentYearVacation,
    vacationAllowancePrevYearOwed: rec.vacationAllowancePrevYearOwed,
    vacationAllowancePrevYearMode: rec.vacationAllowancePrevYearMode ?? 'integral',
    vacationAllowancePrevYearMonths: rec.vacationAllowancePrevYearMonths ?? 12,
    vacationAllowancePrevYearPercent: rec.vacationAllowancePrevYearPercent,
    vacationAllowanceCurrentYearOwed: rec.vacationAllowanceCurrentYearOwed ?? true,
    vacationAllowanceCurrentYearMode: rec.vacationAllowanceCurrentYearMode ?? 'proportional',
    vacationAllowanceCurrentYearMonths:
      rec.vacationAllowanceCurrentYearMonths ?? rec.monthsWorkedCurrentYearVacation,
    vacationAllowanceCurrentYearPercent: rec.vacationAllowanceCurrentYearPercent,
    christmasAllowanceOwed: rec.christmasAllowanceOwed ?? true,
    christmasAllowanceMode: rec.christmasAllowanceMode ?? 'proportional',
    christmasAllowancePercent: rec.christmasAllowancePercent,
    monthsWorkedCurrentYearChristmas: rec.monthsWorkedCurrentYearChristmas,
    manualCompensationEnabled: rec.manualCompensationEnabled,
    manualCompensationAmount: rec.manualCompensationAmount,
    otherCredits: Array.isArray(rec.otherCredits) ? rec.otherCredits : [],
  };
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null) {
    if ('toMillis' in ts && typeof (ts as { toMillis: unknown }).toMillis === 'function') {
      return (ts as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in ts && typeof (ts as { seconds: unknown }).seconds === 'number') {
      return (ts as { seconds: number }).seconds * 1000;
    }
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function formatUpdatedAt(ts: unknown, language: AppLanguage): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return '';
  const locale =
    language === 'en' ? 'en-GB' : language === 'fr' ? 'fr-FR' : language === 'es' ? 'es-ES' : 'pt-PT';
  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function FinalSettlementView({
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  isAdmin,
  hierarchy,
  language,
  company,
  employees,
  processes,
  savedSettlements,
  preselectedProcessId,
  preselectedEmployeeId,
  onClearPreselections,
  onSaveDefaultCompanySize,
  onNotifyToast,
}: FinalSettlementViewProps) {
  const canPermanentlyDelete = hierarchy ? hierarchy.canPermanentlyDelete : isAdmin;
  const requiresApproval = Boolean(hierarchy?.requiresSuperiorApproval);
  const copy = useMemo(() => getCopy(language), [language]);
  const getResolvedDefaults = (): SettlementUserDefaults => {
    const stored = readSettlementDefaults(workspaceOwnerId);
    return {
      ...stored,
      companySize: isValidCompanySize(company.companySize)
        ? company.companySize
        : stored.companySize || 'media',
    };
  };
  const [activeTab, setActiveTab] = useState<SettlementViewTab>('archive');
  const [calculatorModalOpen, setCalculatorModalOpen] = useState(false);
  const [draftSyncState, setDraftSyncState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [listSearch, setListSearch] = useState('');
  const [listReasonFilter, setListReasonFilter] = useState<'all' | SettlementCessationReason>('all');
  const [listDeptFilter, setListDeptFilter] = useState<string>('all');
  const [listDateFrom, setListDateFrom] = useState('');
  const [listDateTo, setListDateTo] = useState('');
  const [listSort, setListSort] = useState<SortState<'worker' | 'reason' | 'date' | 'total'>>({
    key: 'date',
    dir: 'desc',
  });
  const [form, setForm] = useState<FinalSettlementInput>(() =>
    createInitialInput(getResolvedDefaults())
  );
  const [vacAllowCurrSynced, setVacAllowCurrSynced] = useState(true);
  const [christmasSynced, setChristmasSynced] = useState(true);
  const [selectedProcessId, setSelectedProcessId] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [activeSettlementId, setActiveSettlementId] = useState<string | null>(null);
  const [activeSettlementStatus, setActiveSettlementStatus] = useState<'new' | 'draft' | 'archived'>('new');
  const [savingSettlement, setSavingSettlement] = useState(false);
  const [archivingRecordId, setArchivingRecordId] = useState<string | null>(null);
  const [deletingSettlementId, setDeletingSettlementId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingRecordPdfId, setExportingRecordPdfId] = useState<string | null>(null);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [gmailTargetRecord, setGmailTargetRecord] = useState<FinalSettlementRecord | null>(null);

  const activeSettlementRecord = useMemo(
    () => (activeSettlementId ? savedSettlements.find((s) => s.id === activeSettlementId) || null : null),
    [activeSettlementId, savedSettlements]
  );
  const activeAwaitingApproval =
    activeSettlementStatus === 'archived' && isRecordAwaitingApproval(activeSettlementRecord);

  // Refs for race-free, quota-efficient debounced auto-save & unmount flush
  const activeDocIdRef = useRef<string | null>(null);
  const createdDocIdsRef = useRef<Set<string>>(new Set());
  const archivedDocIdsRef = useRef<Set<string>>(new Set());
  const savedSettlementsRef = useRef<FinalSettlementRecord[]>(savedSettlements);
  savedSettlementsRef.current = savedSettlements;
  const hasUserEditedRef = useRef<boolean>(false);
  const lastPersistedHashRef = useRef<string>('');
  const draftTimerRef = useRef<number | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingDraftRef = useRef<{
    docId: string;
    comparablePayload: Record<string, unknown>;
    signature: string;
  } | null>(null);

  // Keep createdDocIdsRef and archivedDocIdsRef synchronized with live Firestore records
  useEffect(() => {
    const liveIds = new Set(savedSettlements.map((rec) => rec.id));
    for (const id of Array.from(createdDocIdsRef.current)) {
      if (!liveIds.has(id)) {
        createdDocIdsRef.current.delete(id);
      }
    }
    for (const rec of savedSettlements) {
      createdDocIdsRef.current.add(rec.id);
      if (rec.status !== 'draft') {
        archivedDocIdsRef.current.add(rec.id);
      } else {
        archivedDocIdsRef.current.delete(rec.id);
      }
    }
  }, [savedSettlements]);

  // Synchronize persisted companySize from Firestore into local cache & pristine calculator form
  useEffect(() => {
    if (!isValidCompanySize(company.companySize)) return;
    saveSettlementDefaults(workspaceOwnerId, { companySize: company.companySize });
    if (!hasUserEditedRef.current && !activeSettlementId) {
      setForm((prev) =>
        prev.companySize === company.companySize
          ? prev
          : { ...prev, companySize: company.companySize as CompanySizeLgt }
      );
    }
  }, [company.companySize, workspaceOwnerId, activeSettlementId]);

  const extraCopy = useMemo(() => {
    const raw =
      language === 'en'
        ? {
            tabCalculator: 'Calculator',
            tabDrafts: 'Drafts',
            tabArchive: 'Issued Settlements',
            btnSave: 'Save to Archive',
            btnUpdate: 'Update Archive',
            btnSaving: 'Saving…',
            btnExcel: 'Excel (.xlsx)',
            btnGmail: 'Send via Gmail',
            saveNameRequired: 'Enter the employee full name before saving the settlement.',
            saveSuccessTitle: 'Saved to Archive',
            saveSuccessBody: 'Calculation moved to the Issued Settlements list.',
            updateSuccessTitle: 'Issued settlement updated',
            archivedFromDraftTitle: 'Moved to Issued Settlements',
            deleteSuccessTitle: 'Record deleted',
            excelSuccessTitle: 'Excel exported',
            excelSuccessBody: 'Itemized settlement spreadsheet downloaded.',
            draftsTitle: 'Settlement Drafts',
            draftsSubtitle:
              'Created automatically as soon as an employee is selected, and saved continuously with every change.',
            draftsEmpty:
              'No drafts yet. Click "New Calculation" and select an employee — a draft is created automatically.',
            archiveTitle: 'Issued Final Settlements',
            archiveSubtitle:
              'Completed and issued final settlement calculations ready for editing, sending, or PDF export.',
            archiveEmpty:
              'No issued calculations yet. Click "New Calculation" to calculate and issue a final settlement.',
            searchPlaceholder: 'Search by employee name, ID, department, or process…',
            colWorker: 'Employee',
            colReason: 'Termination Reason',
            colDate: 'Cessation Date',
            colTotal: 'Gross Total',
            colActions: 'Actions',
            btnEdit: 'Edit',
            btnSend: 'Send',
            btnArchiveRow: 'Issue / Archive',
            btnDelete: 'Delete',
            btnConfirmDelete: 'Confirm?',
            editingArchiveBanner: 'Editing issued settlement',
            editingDraftBanner: 'Auto-saved draft in progress',
            draftSavingLabel: 'Saving draft…',
            draftSavedLabel: 'Draft saved automatically',
            draftSelectWorkerHint: 'Select an employee to start the automatic draft',
            newCalcBtn: 'New Calculation',
            modalTitleNew: 'New Final Settlement Calculation',
            modalTitleDraft: 'Final Settlement Draft',
            modalTitleArchive: 'Edit Issued Final Settlement',
            btnCloseModal: 'Close',
          }
        : language === 'fr'
        ? {
            tabCalculator: 'Calculateur',
            tabDrafts: 'Brouillons',
            tabArchive: 'Soldes Émis',
            btnSave: 'Enregistrer dans Archives',
            btnUpdate: 'Mettre à jour',
            btnSaving: 'Enregistrement…',
            btnExcel: 'Excel (.xlsx)',
            btnGmail: 'Envoyer via Gmail',
            saveNameRequired: 'Indiquez le nom complet du travailleur avant d’enregistrer.',
            saveSuccessTitle: 'Enregistré dans les Soldes Émis',
            saveSuccessBody: 'Le calcul a été transféré dans la liste des soldes émis.',
            updateSuccessTitle: 'Calcul mis à jour',
            archivedFromDraftTitle: 'Transféré aux Soldes Émis',
            deleteSuccessTitle: 'Enregistrement supprimé',
            excelSuccessTitle: 'Excel exporté',
            excelSuccessBody: 'Feuille détaillée téléchargée avec succès.',
            draftsTitle: 'Brouillons de Solde de Tout Compte',
            draftsSubtitle:
              'Créés automatiquement dès la sélection d’un salarié et enregistrés en continu à chaque modification.',
            draftsEmpty:
              'Aucun brouillon. Cliquez sur « Nouveau Calcul » et sélectionnez un salarié pour créer un brouillon automatique.',
            archiveTitle: 'Soldes de Tout Compte Émis',
            archiveSubtitle:
              'Calculs enregistrés et finalisés, prêts à être modifiés, envoyés ou exportés en PDF.',
            archiveEmpty:
              'Aucun calcul émis pour le moment. Cliquez sur « Nouveau Calcul » pour commencer.',
            searchPlaceholder: 'Rechercher par salarié, matricule, département ou dossier…',
            colWorker: 'Travailleur',
            colReason: 'Motif de rupture',
            colDate: 'Date de cessation',
            colTotal: 'Total brut',
            colActions: 'Actions',
            btnEdit: 'Modifier',
            btnSend: 'Envoyer',
            btnArchiveRow: 'Archiver',
            btnDelete: 'Supprimer',
            btnConfirmDelete: 'Confirmer ?',
            editingArchiveBanner: 'Modification d’un calcul émis',
            editingDraftBanner: 'Brouillon enregistré automatiquement',
            draftSavingLabel: 'Enregistrement du brouillon…',
            draftSavedLabel: 'Brouillon enregistré automatiquement',
            draftSelectWorkerHint: 'Sélectionnez un salarié pour créer automatiquement le brouillon',
            newCalcBtn: 'Nouveau Calcul',
            modalTitleNew: 'Nouveau Calcul de Solde de Tout Compte',
            modalTitleDraft: 'Brouillon de Solde de Tout Compte',
            modalTitleArchive: 'Modifier le Solde de Tout Compte',
            btnCloseModal: 'Fermer',
          }
        : language === 'es'
        ? {
            tabCalculator: 'Calculadora',
            tabDrafts: 'Borradores',
            tabArchive: 'Finiquitos Emitidos',
            btnSave: 'Guardar en Archivo',
            btnUpdate: 'Actualizar Archivo',
            btnSaving: 'Guardando…',
            btnExcel: 'Excel (.xlsx)',
            btnGmail: 'Enviar vía Gmail',
            saveNameRequired: 'Indique el nombre completo del trabajador antes de guardar.',
            saveSuccessTitle: 'Guardado en Finiquitos Emitidos',
            saveSuccessBody: 'El cálculo se movió a la lista de finiquitos emitidos.',
            updateSuccessTitle: 'Registro actualizado',
            archivedFromDraftTitle: 'Movido a Finiquitos Emitidos',
            deleteSuccessTitle: 'Registro eliminado',
            excelSuccessTitle: 'Excel exportado',
            excelSuccessBody: 'Hoja de cálculo detallada descargada.',
            draftsTitle: 'Borradores de Finiquito',
            draftsSubtitle:
              'Se crean automáticamente al seleccionar un trabajador y se guardan al instante con cada modificación.',
            draftsEmpty:
              'No hay borradores. Pulse «Nuevo Cálculo» y seleccione un trabajador para generar un borrador automático.',
            archiveTitle: 'Finiquitos Emitidos',
            archiveSubtitle:
              'Cálculos guardados listos para editar, enviar por correo o descargar en PDF.',
            archiveEmpty:
              'Aún no hay cálculos emitidos. Pulse «Nuevo Cálculo» para iniciar un cálculo.',
            searchPlaceholder: 'Buscar por trabajador, código, departamento o expediente…',
            colWorker: 'Trabajador',
            colReason: 'Motivo de cese',
            colDate: 'Fecha de cese',
            colTotal: 'Total bruto',
            colActions: 'Acciones',
            btnEdit: 'Editar',
            btnSend: 'Enviar',
            btnArchiveRow: 'Archivar',
            btnDelete: 'Eliminar',
            btnConfirmDelete: '¿Confirmar?',
            editingArchiveBanner: 'Editando finiquito emitido',
            editingDraftBanner: 'Borrador guardado automáticamente',
            draftSavingLabel: 'Guardando borrador…',
            draftSavedLabel: 'Borrador guardado automáticamente',
            draftSelectWorkerHint: 'Seleccione un trabajador para iniciar el borrador automático',
            newCalcBtn: 'Nuevo Cálculo',
            modalTitleNew: 'Nuevo Cálculo de Finiquito',
            modalTitleDraft: 'Borrador de Finiquito',
            modalTitleArchive: 'Editar Finiquito Emitido',
            btnCloseModal: 'Cerrar',
          }
        : {
            tabCalculator: 'Cálculo',
            tabDrafts: 'Rascunhos',
            tabArchive: 'Fechos Emitidos',
            btnSave: 'Guardar no Arquivo',
            btnUpdate: 'Actualizar Arquivo',
            btnSaving: 'A guardar…',
            btnExcel: 'Excel (.xlsx)',
            btnGmail: 'Enviar via Gmail',
            saveNameRequired: 'Indique o nome completo do trabalhador antes de guardar o fecho de contas.',
            saveSuccessTitle: 'Guardado em Fechos Emitidos',
            saveSuccessBody: 'O cálculo foi gravado na lista de fechos de contas emitidos.',
            updateSuccessTitle: 'Fecho de contas actualizado',
            archivedFromDraftTitle: 'Movido para Fechos Emitidos',
            deleteSuccessTitle: 'Registo eliminado',
            excelSuccessTitle: 'Excel exportado',
            excelSuccessBody: 'Mapa discriminado do fecho de contas descarregado em formato .xlsx.',
            draftsTitle: 'Rascunhos de Fecho de Contas',
            draftsSubtitle:
              'Criados automaticamente assim que selecciona um trabalhador e gravados continuamente a cada alteração.',
            draftsEmpty:
              'Não existem rascunhos. Clique em «Novo Cálculo» e seleccione um trabalhador para criar um rascunho automático.',
            archiveTitle: 'Fechos de Contas Emitidos',
            archiveSubtitle:
              'Lista de fechos de contas já emitidos e arquivados, prontos para editar, enviar ou descarregar em PDF.',
            archiveEmpty:
              'Ainda não existem fechos de contas emitidos. Clique em «Novo Cálculo» para iniciar um cálculo.',
            searchPlaceholder: 'Pesquisar por nome do trabalhador, n.º mecanográfico ou processo…',
            colWorker: 'Trabalhador',
            colReason: 'Motivo da Cessação',
            colDate: 'Data de Cessação',
            colTotal: 'Total Bruto',
            colActions: 'Acções',
            btnEdit: 'Editar',
            btnSend: 'Enviar',
            btnArchiveRow: 'Emitir / Arquivar',
            btnDelete: 'Apagar',
            btnConfirmDelete: 'Confirmar',
            editingArchiveBanner: 'A editar fecho de contas emitido',
            editingDraftBanner: 'Rascunho gravado automaticamente',
            draftSavingLabel: 'A gravar rascunho…',
            draftSavedLabel: 'Rascunho gravado automaticamente',
            draftSelectWorkerHint: 'Seleccione um trabalhador para criar o rascunho automaticamente',
            newCalcBtn: 'Novo Cálculo',
            modalTitleNew: 'Novo Cálculo de Fecho de Contas',
            modalTitleDraft: 'Rascunho de Fecho de Contas',
            modalTitleArchive: 'Editar Fecho de Contas Emitido',
            btnCloseModal: 'Fechar',
          };
    return language === 'pt-ao' ? deepConvertToAngolaPreAO90(raw) : raw;
  }, [language]);

  // Modal state for creating a new compensation / labour credit entry
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [draftCreditDesc, setDraftCreditDesc] = useState('');
  const [draftCreditAmount, setDraftCreditAmount] = useState('');
  const [creditModalError, setCreditModalError] = useState('');

  const previewA4Label =
    language === 'en'
      ? 'Preview A4'
      : language === 'fr'
      ? 'Aperçu A4'
      : language === 'es'
      ? 'Vista A4'
      : 'Pré-visualizar A4';

  useEffect(() => {
    if (!creditModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreditModalOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [creditModalOpen]);

  useEffect(() => {
    if (!calculatorModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !creditModalOpen && !printPreviewOpen && !gmailOpen) {
        flushPendingDraft();
        setCalculatorModalOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calculatorModalOpen, creditModalOpen, printPreviewOpen, gmailOpen]);

  const dateSeniority = useMemo(
    () =>
      form.seniorityMode === 'datas'
        ? computeSeniorityFromDates(form.admissionDate, form.cessationDate)
        : null,
    [form.seniorityMode, form.admissionDate, form.cessationDate]
  );

  const result = useMemo(
    () => calculateFinalSettlement(form, language),
    [form, language]
  );

  const suggestedNotice = useMemo(
    () =>
      suggestNoticeDays(
        form.contractType,
        form.cessationReason,
        result.effectiveYears
      ),
    [form.contractType, form.cessationReason, result.effectiveYears]
  );

  const senioritySummaryText = useMemo(() => {
    const y = result.effectiveYears;
    const m = result.effectiveMonths;
    const yLabel = y === 1 ? copy.yearSingle : copy.yearPlural;
    const mLabel = m === 1 ? copy.monthSingle : copy.monthPlural;
    if (y > 0 && m > 0) return `${y} ${yLabel}, ${m} ${mLabel}`;
    if (y > 0) return `${y} ${yLabel}`;
    return `${m} ${mLabel}`;
  }, [result.effectiveYears, result.effectiveMonths, copy]);

  const dismissalFirstProcesses = useMemo(() => {
    return [...processes].sort((a, b) => {
      const aD = (a.finalMeasure || '').toLowerCase().includes('despedimento') ? 0 : 1;
      const bD = (b.finalMeasure || '').toLowerCase().includes('despedimento') ? 0 : 1;
      if (aD !== bD) return aD - bD;
      return (b.decisionDate || b.knowledgeDate || '').localeCompare(
        a.decisionDate || a.knowledgeDate || ''
      );
    });
  }, [processes]);

  const normalizeMatchKey = (val: string | undefined | null): string =>
    String(val || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

  const isSameSettlementIdentity = (
    draft: Pick<FinalSettlementRecord, 'processId' | 'employeeId' | 'employeeName' | 'employeeMec'>,
    target: {
      processId?: string;
      employeeId?: string;
      employeeName?: string;
      employeeMec?: string;
    }
  ): boolean => {
    const dProc = (draft.processId || '').trim();
    const tProc = (target.processId || '').trim();
    if (dProc && tProc && dProc === tProc) return true;

    const dEmp = (draft.employeeId || '').trim();
    const tEmp = (target.employeeId || '').trim();
    if (dEmp && tEmp && dEmp === tEmp) return true;

    const dName = normalizeMatchKey(draft.employeeName);
    const tName = normalizeMatchKey(target.employeeName);
    if (!dName || !tName || dName !== tName) return false;

    const dMec = normalizeMatchKey(draft.employeeMec);
    const tMec = normalizeMatchKey(target.employeeMec);
    if (dMec && tMec) return dMec === tMec;
    return !dEmp || !tEmp;
  };

  const archivedSettlements = useMemo(
    () =>
      savedSettlements
        .filter((rec) => rec.status !== 'draft')
        .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)),
    [savedSettlements]
  );

  const draftSettlements = useMemo(
    () =>
      savedSettlements
        .filter((rec) => {
          if (rec.status !== 'draft') return false;
          const draftTime =
            getTimestampMillis(rec.updatedAt) || getTimestampMillis(rec.createdAt);
          if (draftTime === 0) return false;
          // Never display stale/orphaned drafts for a settlement that has already been archived
          const supersededByArchive = archivedSettlements.some((arch) => {
            if (!isSameSettlementIdentity(rec, arch)) return false;
            const archTime =
              getTimestampMillis(arch.updatedAt) || getTimestampMillis(arch.createdAt);
            return archTime === 0 || archTime >= draftTime;
          });
          return !supersededByArchive;
        })
        .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)),
    [savedSettlements, archivedSettlements]
  );

  const buildComparablePayload = (
    targetStatus: 'draft' | 'archived',
    override?: {
      form?: FinalSettlementInput;
      employeeId?: string;
      processId?: string;
    }
  ): { comparablePayload: Record<string, unknown>; cleanName: string; signature: string } => {
    const srcForm = override?.form ?? form;
    const srcEmployeeId = override?.employeeId !== undefined ? override.employeeId : selectedEmployeeId;
    const srcProcessId = override?.processId !== undefined ? override.processId : selectedProcessId;
    const srcResult = override?.form ? calculateFinalSettlement(srcForm, language) : result;

    const cleanName = clampStr(srcForm.employeeName, 160);
    const matchedEmp = srcEmployeeId
      ? employees.find((e) => e.id === srcEmployeeId)
      : srcProcessId
      ? employees.find(
          (e) => e.id === processes.find((p) => p.id === srcProcessId)?.employeeId
        )
      : undefined;
    const matchedProc = srcProcessId
      ? processes.find((p) => p.id === srcProcessId)
      : undefined;

    const sanitizedCredits = srcForm.otherCredits.slice(0, 30).map((c) => ({
      id: clampStr(c.id || makeCreditId(), 64),
      description: clampStr(c.description, 200),
      amount: clampNum(c.amount, 0, 999999999, 0),
    }));

    const comparablePayload: Record<string, unknown> = {
      employeeId: matchedEmp?.id || '',
      processId: matchedProc?.id || '',
      processCode: clampStr(srcForm.processCode, 40),
      employeeName: cleanName,
      employeeMec: clampStr(srcForm.employeeMec, 40),
      employeeRole: clampStr(srcForm.employeeRole, 120),
      employeeDepartment: clampStr(srcForm.employeeDepartment, 100),
      baseSalary: clampNum(srcForm.baseSalary, 0, 999999999, 0),
      contractType: sanitizeContractType(srcForm.contractType),
      cessationReason: sanitizeCessationReason(srcForm.cessationReason),
      resignationLetterDate: clampStr(srcForm.resignationLetterDate || '', 20),
      workerObservedNotice: Boolean(srcForm.workerObservedNotice ?? true),
      seniorityMode: sanitizeSeniorityMode(srcForm.seniorityMode),
      admissionDate: clampStr(srcForm.admissionDate, 20),
      cessationDate: clampStr(srcForm.cessationDate, 20),
      seniorityYears: clampNum(srcForm.seniorityYears, 0, 80, 0),
      seniorityMonths: clampNum(srcForm.seniorityMonths, 0, 11, 0),
      companySize: sanitizeCompanySize(srcForm.companySize),
      dailyDivisor: srcForm.dailyDivisor === 22 ? (22 as const) : (30 as const),
      daysWorkedCurrentMonth: clampNum(srcForm.daysWorkedCurrentMonth, 0, 31, 0),
      indemnifyNoticePeriod: Boolean(srcForm.indemnifyNoticePeriod),
      missingNoticeDays: clampNum(srcForm.missingNoticeDays, 0, 365, 0),
      unusedVacationDaysPrevYear: clampNum(srcForm.unusedVacationDaysPrevYear, 0, 120, 0),
      monthsWorkedCurrentYearVacation: clampNum(srcForm.monthsWorkedCurrentYearVacation, 0, 12, 0),
      vacationAllowancePrevYearOwed: Boolean(srcForm.vacationAllowancePrevYearOwed),
      vacationAllowancePrevYearMode:
        srcForm.vacationAllowancePrevYearMode === 'proportional'
          ? ('proportional' as const)
          : ('integral' as const),
      vacationAllowancePrevYearMonths: clampNum(
        srcForm.vacationAllowancePrevYearMonths,
        0,
        12,
        12
      ),
      vacationAllowancePrevYearPercent: clampNum(srcForm.vacationAllowancePrevYearPercent, 0, 300, 50),
      vacationAllowanceCurrentYearOwed: Boolean(srcForm.vacationAllowanceCurrentYearOwed),
      vacationAllowanceCurrentYearMode:
        srcForm.vacationAllowanceCurrentYearMode === 'integral'
          ? ('integral' as const)
          : ('proportional' as const),
      vacationAllowanceCurrentYearMonths: clampNum(
        srcForm.vacationAllowanceCurrentYearMonths,
        0,
        12,
        0
      ),
      vacationAllowanceCurrentYearPercent: clampNum(
        srcForm.vacationAllowanceCurrentYearPercent,
        0,
        300,
        50
      ),
      christmasAllowanceOwed: Boolean(srcForm.christmasAllowanceOwed),
      christmasAllowanceMode:
        srcForm.christmasAllowanceMode === 'integral'
          ? ('integral' as const)
          : ('proportional' as const),
      christmasAllowancePercent: clampNum(srcForm.christmasAllowancePercent, 0, 300, 50),
      monthsWorkedCurrentYearChristmas: clampNum(srcForm.monthsWorkedCurrentYearChristmas, 0, 12, 0),
      manualCompensationEnabled: Boolean(srcForm.manualCompensationEnabled),
      manualCompensationAmount: clampNum(srcForm.manualCompensationAmount, 0, 999999999, 0),
      otherCredits: sanitizedCredits,
      totalGross: clampNum(Number(srcResult.totalGross.toFixed(2)), 0, 9999999999, 0),
      status: targetStatus,
    };

    return {
      comparablePayload,
      cleanName,
      signature: JSON.stringify(comparablePayload),
    };
  };

  const enqueueDraftWrite = (snapshot: {
    docId: string;
    comparablePayload: Record<string, unknown>;
    signature: string;
  }) => {
    const owner = workspaceOwnerId;
    const creatorName =
      clampStr(currentUserName, 120) ||
      clampStr(company.legalRepresentative, 120) ||
      'RH';
    const creatorEmail = clampStr(currentUserEmail.trim().toLowerCase(), 120);

    if (activeDocIdRef.current === snapshot.docId) {
      setDraftSyncState('saving');
    }

    writeQueueRef.current = writeQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        if (!owner || !creatorEmail) return;
        // Never downgrade an already-archived settlement back to draft
        if (archivedDocIdsRef.current.has(snapshot.docId)) return;
        const alreadyCreated =
          createdDocIdsRef.current.has(snapshot.docId) ||
          savedSettlementsRef.current.some((s) => s.id === snapshot.docId);
        try {
          if (alreadyCreated) {
            try {
              await updateDoc(doc(db, 'finalSettlements', snapshot.docId), {
                ...snapshot.comparablePayload,
                updatedAt: serverTimestamp(),
              });
              createdDocIdsRef.current.add(snapshot.docId);
            } catch (updateErr) {
              const errMsg = updateErr instanceof Error ? updateErr.message.toLowerCase() : '';
              if (errMsg.includes('not-found') || errMsg.includes('no document to update')) {
                await setDoc(doc(db, 'finalSettlements', snapshot.docId), {
                  ownerId: owner,
                  ...snapshot.comparablePayload,
                  createdByName: creatorName,
                  createdByEmail: creatorEmail,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                createdDocIdsRef.current.add(snapshot.docId);
              } else {
                throw updateErr;
              }
            }
          } else {
            await setDoc(doc(db, 'finalSettlements', snapshot.docId), {
              ownerId: owner,
              ...snapshot.comparablePayload,
              createdByName: creatorName,
              createdByEmail: creatorEmail,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            createdDocIdsRef.current.add(snapshot.docId);
          }
          if (activeDocIdRef.current === snapshot.docId) {
            lastPersistedHashRef.current = snapshot.signature;
            setActiveSettlementId(snapshot.docId);
            setActiveSettlementStatus((prev) => (prev === 'archived' ? prev : 'draft'));
            setDraftSyncState('saved');
          }
        } catch (err) {
          if (activeDocIdRef.current === snapshot.docId) {
            setDraftSyncState('idle');
          }
          reportFirestoreError(
            err,
            alreadyCreated ? OperationType.UPDATE : OperationType.CREATE,
            'finalSettlements'
          );
        }
      });
  };

  const flushPendingDraft = () => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (!pending) return;
    pendingDraftRef.current = null;
    if (pending.signature === lastPersistedHashRef.current) return;
    enqueueDraftWrite(pending);
  };

  // Continuous auto-save for drafts (500ms after any change once worker is selected/named)
  useEffect(() => {
    if (!calculatorModalOpen) return;
    if (!hasUserEditedRef.current) return;
    if (savingSettlement) return;
    if (activeSettlementStatus === 'archived') return;
    if (activeDocIdRef.current && archivedDocIdsRef.current.has(activeDocIdRef.current)) return;
    const { comparablePayload, cleanName, signature } = buildComparablePayload('draft');
    if (!cleanName) return;
    if (signature === lastPersistedHashRef.current) return;

    const docId = activeDocIdRef.current || doc(collection(db, 'finalSettlements')).id;
    activeDocIdRef.current = docId;

    const snapshot = { docId, comparablePayload, signature };
    pendingDraftRef.current = snapshot;
    setDraftSyncState('saving');

    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      const latest = pendingDraftRef.current;
      pendingDraftRef.current = null;
      if (latest && latest.signature !== lastPersistedHashRef.current) {
        enqueueDraftWrite(latest);
      }
    }, 500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    calculatorModalOpen,
    savingSettlement,
    form,
    result.totalGross,
    selectedEmployeeId,
    selectedProcessId,
    activeSettlementStatus,
  ]);

  // Flush any pending draft if the user navigates away to another menu before debounce fires
  useEffect(() => {
    return () => {
      flushPendingDraft();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateField = <K extends keyof FinalSettlementInput>(
    key: K,
    value: FinalSettlementInput[K]
  ) => {
    hasUserEditedRef.current = true;

    if (key === 'companySize' && isValidCompanySize(value)) {
      saveSettlementDefaults(workspaceOwnerId, { companySize: value });
      onSaveDefaultCompanySize?.(value);
    } else if (key === 'dailyDivisor' && (value === 22 || value === 30)) {
      saveSettlementDefaults(workspaceOwnerId, { dailyDivisor: value });
    } else if (
      key === 'vacationAllowancePrevYearPercent' ||
      key === 'vacationAllowanceCurrentYearPercent' ||
      key === 'christmasAllowancePercent'
    ) {
      saveSettlementDefaults(workspaceOwnerId, { [key]: Number(value) || 0 });
    }

    setForm((prev) => {
      const next = { ...prev, [key]: value };

      if (key === 'monthsWorkedCurrentYearVacation') {
        if (vacAllowCurrSynced) {
          next.vacationAllowanceCurrentYearMonths = value as number;
        }
        if (christmasSynced) {
          next.monthsWorkedCurrentYearChristmas = value as number;
        }
      }

      if (
        (key === 'admissionDate' || key === 'cessationDate') &&
        next.seniorityMode === 'datas'
      ) {
        const calc = computeSeniorityFromDates(next.admissionDate, next.cessationDate);
        if (calc.valid) {
          next.seniorityYears = calc.years;
          next.seniorityMonths = calc.months;
          next.daysWorkedCurrentMonth = calc.daysWorkedInCessationMonth;
          next.monthsWorkedCurrentYearVacation = calc.monthsInCessationYear;
          if (vacAllowCurrSynced) {
            next.vacationAllowanceCurrentYearMonths = calc.monthsInCessationYear;
          }
          if (christmasSynced) {
            next.monthsWorkedCurrentYearChristmas = calc.monthsInCessationYear;
          }
        }
      }

      if (key === 'cessationReason' || key === 'contractType') {
        const sug = suggestNoticeDays(
          next.contractType,
          next.cessationReason,
          next.seniorityYears
        );
        if (sug === 0) {
          next.indemnifyNoticePeriod = false;
          next.missingNoticeDays = 0;
        } else {
          next.missingNoticeDays = sug;
        }
      }

      return next;
    });
  };

  const handleOpenCreditModal = () => {
    setDraftCreditDesc('');
    setDraftCreditAmount('');
    setCreditModalError('');
    setCreditModalOpen(true);
  };

  const handleConfirmAddCredit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDesc = draftCreditDesc.trim();
    const numericAmount = Math.max(0, parseFormattedNumberString(draftCreditAmount) ?? 0);
    if (!cleanDesc && numericAmount <= 0) {
      setCreditModalError(copy.modalValidationError);
      return;
    }
    const newEntry: OtherCreditEntry = {
      id: makeCreditId(),
      description: cleanDesc,
      amount: numericAmount,
    };
    hasUserEditedRef.current = true;
    setForm((prev) => ({
      ...prev,
      otherCredits: [...prev.otherCredits, newEntry],
    }));
    setCreditModalOpen(false);
  };

  const [removeOtherCreditTarget, setRemoveOtherCreditTarget] = useState<{
    id: string;
    description: string;
  } | null>(null);

  const handleRemoveOtherCredit = (id: string) => {
    hasUserEditedRef.current = true;
    setForm((prev) => ({
      ...prev,
      otherCredits: prev.otherCredits.filter((item) => item.id !== id),
    }));
  };

  const startFreshSessionForNewWorker = (): string => {
    flushPendingDraft();
    const newDraftId = doc(collection(db, 'finalSettlements')).id;
    activeDocIdRef.current = newDraftId;
    lastPersistedHashRef.current = '';
    setActiveSettlementId(newDraftId);
    setActiveSettlementStatus('draft');
    hasUserEditedRef.current = true;
    return newDraftId;
  };

  const persistNewDraftImmediately = (
    docId: string,
    nextForm: FinalSettlementInput,
    empId: string,
    procId: string
  ) => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    pendingDraftRef.current = null;
    const { comparablePayload, cleanName, signature } = buildComparablePayload('draft', {
      form: nextForm,
      employeeId: empId,
      processId: procId,
    });
    if (!cleanName) return;
    lastPersistedHashRef.current = signature;
    enqueueDraftWrite({ docId, comparablePayload, signature });
  };

  const applyEmployeeRecord = (
    emp: Employee,
    opts?: {
      processId?: string;
      processCode?: string;
      cessationDate?: string;
      reason?: SettlementCessationReason;
    }
  ) => {
    const newDraftId = startFreshSessionForNewWorker();
    const cessation = opts?.cessationDate || new Date().toISOString().slice(0, 10);
    const hasDates = Boolean(emp.admissionDate && cessation);
    const calc = hasDates ? computeSeniorityFromDates(emp.admissionDate, cessation) : null;
    const contractType = mapEmployeeContractType(emp.contractType);
    const reason = opts?.reason || 'despedimento_disciplinar';
    const sug = suggestNoticeDays(contractType, reason, calc?.valid ? calc.years : 0);

    const resolvedDefaults = getResolvedDefaults();
    const baseInput = createInitialInput(resolvedDefaults);
    const nextForm: FinalSettlementInput = {
      ...baseInput,
      companySize: resolvedDefaults.companySize || form.companySize,
      employeeName: emp.fullName,
      employeeMec: emp.mecNumber,
      employeeRole: emp.role,
      employeeDepartment: emp.department,
      processCode: opts?.processCode || '',
      baseSalary: emp.baseSalary > 0 ? emp.baseSalary : baseInput.baseSalary,
      contractType,
      cessationReason: reason,
      seniorityMode: calc?.valid ? 'datas' : 'manual',
      admissionDate: emp.admissionDate || '',
      cessationDate: cessation,
      seniorityYears: calc?.valid ? calc.years : baseInput.seniorityYears,
      seniorityMonths: calc?.valid ? calc.months : baseInput.seniorityMonths,
      daysWorkedCurrentMonth: calc?.valid
        ? calc.daysWorkedInCessationMonth
        : baseInput.daysWorkedCurrentMonth,
      monthsWorkedCurrentYearVacation: calc?.valid
        ? calc.monthsInCessationYear
        : baseInput.monthsWorkedCurrentYearVacation,
      vacationAllowanceCurrentYearMonths: calc?.valid
        ? calc.monthsInCessationYear
        : baseInput.vacationAllowanceCurrentYearMonths,
      monthsWorkedCurrentYearChristmas: calc?.valid
        ? calc.monthsInCessationYear
        : baseInput.monthsWorkedCurrentYearChristmas,
      indemnifyNoticePeriod: false,
      missingNoticeDays: sug,
      manualCompensationEnabled: false,
    };

    setForm(nextForm);
    setVacAllowCurrSynced(true);
    setChristmasSynced(true);
    setCalculatorModalOpen(true);

    // Immediately create the new draft in Firestore so it appears right away in Rascunhos
    persistNewDraftImmediately(newDraftId, nextForm, emp.id, opts?.processId || '');

    onNotifyToast?.({
      title: emp.fullName,
      body: copy.prefillLoadedToast,
      tone: 'info',
    });
  };

  const handleLoadFromProcess = (procId: string) => {
    setSelectedProcessId(procId);
    setSelectedEmployeeId('');
    if (!procId) return;
    const proc = processes.find((p) => p.id === procId);
    if (!proc) return;
    const emp = employees.find((e) => e.id === proc.employeeId);
    const cessationDate = proc.decisionDate || new Date().toISOString().slice(0, 10);

    if (emp) {
      applyEmployeeRecord(emp, {
        processId: proc.id,
        processCode: proc.code,
        cessationDate,
        reason: 'despedimento_disciplinar',
      });
    } else {
      const newDraftId = startFreshSessionForNewWorker();
      const baseInput = createInitialInput(getResolvedDefaults());
      const nextForm: FinalSettlementInput = {
        ...baseInput,
        employeeName: proc.employeeName,
        employeeMec: proc.employeeMec,
        employeeRole: proc.employeeRole,
        employeeDepartment: proc.employeeDepartment,
        processCode: proc.code,
        cessationDate,
        cessationReason: 'despedimento_disciplinar',
        indemnifyNoticePeriod: false,
        missingNoticeDays: 0,
      };
      setForm(nextForm);
      setVacAllowCurrSynced(true);
      setChristmasSynced(true);
      setCalculatorModalOpen(true);
      persistNewDraftImmediately(newDraftId, nextForm, '', proc.id);
      onNotifyToast?.({
        title: `${proc.code} · ${proc.employeeName}`,
        body: copy.prefillLoadedToast,
        tone: 'info',
      });
    }
  };

  const handleLoadFromEmployee = (empId: string) => {
    setSelectedEmployeeId(empId);
    setSelectedProcessId('');
    if (!empId) return;
    const emp = employees.find((e) => e.id === empId);
    if (!emp) return;
    applyEmployeeRecord(emp, { reason: form.cessationReason });
  };

  const handleReset = () => {
    flushPendingDraft();
    activeDocIdRef.current = null;
    hasUserEditedRef.current = false;
    lastPersistedHashRef.current = '';
    setForm(createInitialInput(getResolvedDefaults()));
    setVacAllowCurrSynced(true);
    setChristmasSynced(true);
    setSelectedProcessId('');
    setSelectedEmployeeId('');
    setActiveSettlementId(null);
    setActiveSettlementStatus('new');
    setDraftSyncState('idle');
  };

  const handleOpenNewCalculation = () => {
    handleReset();
    setCalculatorModalOpen(true);
  };

  const handleCloseCalculatorModal = () => {
    flushPendingDraft();
    setCalculatorModalOpen(false);
  };

  useEffect(() => {
    if (preselectedProcessId) {
      handleLoadFromProcess(preselectedProcessId);
      onClearPreselections?.();
    } else if (preselectedEmployeeId) {
      handleLoadFromEmployee(preselectedEmployeeId);
      onClearPreselections?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedProcessId, preselectedEmployeeId]);

  const handleSwitchTab = (nextTab: SettlementViewTab) => {
    flushPendingDraft();
    setConfirmDeleteId(null);
    setActiveTab(nextTab);
  };

  const cleanupRedundantDraftsForArchived = async (
    archivedId: string,
    target: {
      processId?: string;
      employeeId?: string;
      employeeName?: string;
      employeeMec?: string;
    },
    extraOrphanDocId?: string
  ) => {
    const draftsToRemove = savedSettlementsRef.current.filter(
      (s) =>
        s.id !== archivedId &&
        s.status === 'draft' &&
        isSameSettlementIdentity(s, target) &&
        canDeleteRecord(s)
    );
    const idsToDelete = new Set<string>(draftsToRemove.map((d) => d.id));
    if (extraOrphanDocId && extraOrphanDocId !== archivedId) {
      idsToDelete.add(extraOrphanDocId);
    }
    if (idsToDelete.size === 0) return;

    for (const id of idsToDelete) {
      archivedDocIdsRef.current.add(id);
    }
    await Promise.allSettled(
      Array.from(idsToDelete).map(async (id) => {
        try {
          await deleteDoc(doc(db, 'finalSettlements', id));
          createdDocIdsRef.current.delete(id);
        } catch {
          // Ignore if already deleted or created by another user without delete permission
        }
      })
    );
  };

  const handleSaveSettlement = async () => {
    const { comparablePayload, cleanName, signature } = buildComparablePayload('archived');
    if (!cleanName) {
      onNotifyToast?.({
        title: copy.pageTitle,
        body: extraCopy.saveNameRequired,
        tone: 'warning',
      });
      return;
    }

    const creatorEmail = clampStr(currentUserEmail.trim().toLowerCase(), 120);
    if (!workspaceOwnerId || !creatorEmail) {
      onNotifyToast?.({
        title: copy.pageTitle,
        body: 'Sessão de utilizador indisponível para guardar no Arquivo. Recarregue a página e tente novamente.',
        tone: 'critical',
      });
      return;
    }

    // Cancel any pending draft write so archive takes precedence cleanly
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    pendingDraftRef.current = null;

    setSavingSettlement(true);
    const wasAlreadyArchived = activeSettlementStatus === 'archived';
    const originalDocId =
      activeDocIdRef.current || activeSettlementId || doc(collection(db, 'finalSettlements')).id;
    let docId = originalDocId;
    activeDocIdRef.current = docId;
    // Mark synchronously BEFORE async writes so no queued or debounced draft write can downgrade it
    archivedDocIdsRef.current.add(docId);

    const creatorName =
      clampStr(currentUserName, 120) ||
      clampStr(company.legalRepresentative, 120) ||
      'RH';
    let usedUpdate = false;
    let usedFallbackDoc = false;

    try {
      const nowIso = new Date().toISOString();
      const approvalFields = requiresApproval
        ? {
            approvalStatus: 'pendente_aprovacao' as const,
            submittedForApprovalByName: creatorName,
            submittedForApprovalByEmail: creatorEmail,
            submittedForApprovalAtIso: nowIso,
            approvedByName: '',
            approvedByEmail: '',
            approvedAtIso: '',
            approvalNote: '',
          }
        : {
            approvalStatus: 'aprovado' as const,
          };

      const savePromise = writeQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          archivedDocIdsRef.current.add(docId);
          const existsInDb =
            createdDocIdsRef.current.has(docId) ||
            savedSettlementsRef.current.some((s) => s.id === docId);
          if (existsInDb) {
            usedUpdate = true;
            try {
              await updateDoc(doc(db, 'finalSettlements', docId), {
                ...comparablePayload,
                ...approvalFields,
                status: 'archived',
                updatedAt: serverTimestamp(),
              });
              createdDocIdsRef.current.add(docId);
            } catch (updateErr) {
              // If the optimistic/uncommitted draft doc didn't exist on the server yet
              // or failed due to a stale/removed record, create a clean archived doc instead.
              const errMsg = updateErr instanceof Error ? updateErr.message.toLowerCase() : '';
              if (
                errMsg.includes('not-found') ||
                errMsg.includes('no document to update') ||
                errMsg.includes('permission')
              ) {
                usedUpdate = false;
                usedFallbackDoc = true;
                const fallbackId = doc(collection(db, 'finalSettlements')).id;
                await setDoc(doc(db, 'finalSettlements', fallbackId), {
                  ownerId: workspaceOwnerId,
                  ...comparablePayload,
                  ...approvalFields,
                  status: 'archived',
                  createdByName: creatorName,
                  createdByEmail: creatorEmail,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                docId = fallbackId;
                activeDocIdRef.current = fallbackId;
                archivedDocIdsRef.current.add(fallbackId);
                createdDocIdsRef.current.add(fallbackId);
              } else {
                throw updateErr;
              }
            }
          } else {
            usedUpdate = false;
            await setDoc(doc(db, 'finalSettlements', docId), {
              ownerId: workspaceOwnerId,
              ...comparablePayload,
              ...approvalFields,
              status: 'archived',
              createdByName: creatorName,
              createdByEmail: creatorEmail,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            createdDocIdsRef.current.add(docId);
          }

          // Remove any redundant sibling drafts (or the previous draft doc if fallback was used)
          await cleanupRedundantDraftsForArchived(
            docId,
            {
              processId: String(comparablePayload.processId || ''),
              employeeId: String(comparablePayload.employeeId || ''),
              employeeName: cleanName,
              employeeMec: String(comparablePayload.employeeMec || ''),
            },
            usedFallbackDoc ? originalDocId : undefined
          );
        });
      writeQueueRef.current = savePromise;
      await savePromise;

      if (requiresApproval) {
        await submitSensitiveApprovalRequest({
          ownerId: workspaceOwnerId,
          entityType: 'final_settlement',
          entityId: docId,
          entityCode: String(comparablePayload.processCode || comparablePayload.employeeMec || 'FC'),
          entityTitle: `Fecho de Contas — ${cleanName}`,
          targetName: cleanName,
          targetMec: String(comparablePayload.employeeMec || ''),
          actionKind: wasAlreadyArchived ? 'Alteração de Fecho de Contas' : 'Emissão de Fecho de Contas',
          summary: `${cleanName} · Total Bruto: ${formatKwanza(result.totalGross)}`,
          details: `Motivo: ${copy.reasons[form.cessationReason]?.label || form.cessationReason} · Data de cessação: ${form.cessationDate || '—'} · Total Bruto: ${formatKwanza(result.totalGross)}`,
          requestedByName: creatorName,
          requestedByEmail: creatorEmail,
          requestedByLevel: 'nivel_2',
        });
      }

      hasUserEditedRef.current = false;
      lastPersistedHashRef.current = signature;
      setActiveSettlementId(docId);
      setActiveSettlementStatus('archived');
      setDraftSyncState('saved');
      setListSearch('');
      setActiveTab('archive');
      setCalculatorModalOpen(false);
      onNotifyToast?.({
        title: requiresApproval
          ? 'Fecho de Contas enviado para Aprovação Superior'
          : wasAlreadyArchived
            ? extraCopy.updateSuccessTitle
            : extraCopy.saveSuccessTitle,
        body: requiresApproval
          ? `${cleanName} · ${formatKwanza(result.totalGross)} aguarda aprovação do Administrador Superior Hierárquico antes da emissão de PDF/Gmail.`
          : wasAlreadyArchived
            ? `${cleanName} · ${formatKwanza(result.totalGross)}`
            : `${cleanName} · ${extraCopy.saveSuccessBody}`,
        tone: requiresApproval ? 'warning' : 'success',
      });
    } catch (err) {
      if (!wasAlreadyArchived) {
        archivedDocIdsRef.current.delete(docId);
      }
      const friendlyMsg = reportFirestoreError(
        err,
        usedUpdate ? OperationType.UPDATE : OperationType.CREATE,
        `finalSettlements/${docId}`
      );
      onNotifyToast?.({
        title: copy.pageTitle,
        body: friendlyMsg || (err instanceof Error ? err.message : 'Erro ao guardar fecho de contas.'),
        tone: 'critical',
      });
    } finally {
      setSavingSettlement(false);
    }
  };

  const handleArchiveDraftRow = async (rec: FinalSettlementRecord) => {
    if (activeDocIdRef.current === rec.id) {
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      pendingDraftRef.current = null;
    }
    setArchivingRecordId(rec.id);
    archivedDocIdsRef.current.add(rec.id);
    try {
      const normalizedInput = recordToSettlementInput(rec);
      const recalculated = calculateFinalSettlement(normalizedInput, language);
      const validEmpId =
        rec.employeeId && employees.some((e) => e.id === rec.employeeId) ? rec.employeeId : '';
      const validProcId =
        rec.processId && processes.some((p) => p.id === rec.processId) ? rec.processId : '';
      const sanitizedCredits = (normalizedInput.otherCredits || []).slice(0, 30).map((c) => ({
        id: clampStr(c.id || makeCreditId(), 64),
        description: clampStr(c.description, 200),
        amount: clampNum(c.amount, 0, 999999999, 0),
      }));

      await updateDoc(doc(db, 'finalSettlements', rec.id), {
        employeeId: validEmpId,
        processId: validProcId,
        processCode: clampStr(normalizedInput.processCode, 40),
        employeeName: clampStr(normalizedInput.employeeName || rec.employeeName || 'Trabalhador', 160),
        employeeMec: clampStr(normalizedInput.employeeMec, 40),
        employeeRole: clampStr(normalizedInput.employeeRole, 120),
        employeeDepartment: clampStr(normalizedInput.employeeDepartment, 100),
        baseSalary: clampNum(normalizedInput.baseSalary, 0, 999999999, 0),
        contractType: sanitizeContractType(normalizedInput.contractType),
        cessationReason: sanitizeCessationReason(normalizedInput.cessationReason),
        resignationLetterDate: clampStr(normalizedInput.resignationLetterDate || '', 20),
        workerObservedNotice: Boolean(normalizedInput.workerObservedNotice ?? true),
        seniorityMode: sanitizeSeniorityMode(normalizedInput.seniorityMode),
        admissionDate: clampStr(normalizedInput.admissionDate, 20),
        cessationDate: clampStr(normalizedInput.cessationDate, 20),
        seniorityYears: clampNum(normalizedInput.seniorityYears, 0, 80, 0),
        seniorityMonths: clampNum(normalizedInput.seniorityMonths, 0, 11, 0),
        companySize: sanitizeCompanySize(normalizedInput.companySize),
        dailyDivisor: normalizedInput.dailyDivisor === 22 ? 22 : 30,
        daysWorkedCurrentMonth: clampNum(normalizedInput.daysWorkedCurrentMonth, 0, 31, 0),
        indemnifyNoticePeriod: Boolean(normalizedInput.indemnifyNoticePeriod),
        missingNoticeDays: clampNum(normalizedInput.missingNoticeDays, 0, 365, 0),
        unusedVacationDaysPrevYear: clampNum(normalizedInput.unusedVacationDaysPrevYear, 0, 120, 0),
        monthsWorkedCurrentYearVacation: clampNum(normalizedInput.monthsWorkedCurrentYearVacation, 0, 12, 0),
        vacationAllowancePrevYearOwed: Boolean(normalizedInput.vacationAllowancePrevYearOwed),
        vacationAllowancePrevYearMode:
          normalizedInput.vacationAllowancePrevYearMode === 'proportional' ? 'proportional' : 'integral',
        vacationAllowancePrevYearMonths: clampNum(normalizedInput.vacationAllowancePrevYearMonths, 0, 12, 12),
        vacationAllowancePrevYearPercent: clampNum(normalizedInput.vacationAllowancePrevYearPercent, 0, 300, 50),
        vacationAllowanceCurrentYearOwed: Boolean(normalizedInput.vacationAllowanceCurrentYearOwed),
        vacationAllowanceCurrentYearMode:
          normalizedInput.vacationAllowanceCurrentYearMode === 'integral' ? 'integral' : 'proportional',
        vacationAllowanceCurrentYearMonths: clampNum(normalizedInput.vacationAllowanceCurrentYearMonths, 0, 12, 0),
        vacationAllowanceCurrentYearPercent: clampNum(normalizedInput.vacationAllowanceCurrentYearPercent, 0, 300, 50),
        christmasAllowanceOwed: Boolean(normalizedInput.christmasAllowanceOwed),
        christmasAllowanceMode:
          normalizedInput.christmasAllowanceMode === 'integral' ? 'integral' : 'proportional',
        christmasAllowancePercent: clampNum(normalizedInput.christmasAllowancePercent, 0, 300, 50),
        monthsWorkedCurrentYearChristmas: clampNum(normalizedInput.monthsWorkedCurrentYearChristmas, 0, 12, 0),
        manualCompensationEnabled: Boolean(normalizedInput.manualCompensationEnabled),
        manualCompensationAmount: clampNum(normalizedInput.manualCompensationAmount, 0, 999999999, 0),
        otherCredits: sanitizedCredits,
        totalGross: clampNum(Number(recalculated.totalGross.toFixed(2)), 0, 9999999999, 0),
        status: 'archived',
        ...(requiresApproval
          ? {
              approvalStatus: 'pendente_aprovacao',
              submittedForApprovalByName: clampStr(currentUserName, 120) || 'RH',
              submittedForApprovalByEmail: clampStr(currentUserEmail.trim().toLowerCase(), 120),
              submittedForApprovalAtIso: new Date().toISOString(),
            }
          : { approvalStatus: 'aprovado' }),
        updatedAt: serverTimestamp(),
      });

      if (requiresApproval) {
        await submitSensitiveApprovalRequest({
          ownerId: workspaceOwnerId,
          entityType: 'final_settlement',
          entityId: rec.id,
          entityCode: String(normalizedInput.processCode || normalizedInput.employeeMec || 'FC'),
          entityTitle: `Fecho de Contas — ${normalizedInput.employeeName || rec.employeeName}`,
          targetName: normalizedInput.employeeName || rec.employeeName || 'Trabalhador',
          targetMec: normalizedInput.employeeMec || rec.employeeMec || '',
          actionKind: 'Arquivo de Fecho de Contas',
          summary: `${rec.employeeName} · Total Bruto: ${formatKwanza(recalculated.totalGross)}`,
          details: `Rascunho arquivado · Total Bruto: ${formatKwanza(recalculated.totalGross)}`,
          requestedByName: currentUserName || 'Administrador Nível 2',
          requestedByEmail: currentUserEmail,
          requestedByLevel: 'nivel_2',
        });
      }

      // Remove any other sibling drafts for the same employee/process
      await cleanupRedundantDraftsForArchived(rec.id, {
        processId: validProcId,
        employeeId: validEmpId,
        employeeName: normalizedInput.employeeName || rec.employeeName,
        employeeMec: normalizedInput.employeeMec || rec.employeeMec,
      });

      if (activeSettlementId === rec.id) {
        hasUserEditedRef.current = false;
        setActiveSettlementStatus('archived');
      }
      setListSearch('');
      setActiveTab('archive');
      onNotifyToast?.({
        title: requiresApproval
          ? 'Fecho enviado para Aprovação Superior'
          : extraCopy.archivedFromDraftTitle,
        body: requiresApproval
          ? `${rec.employeeName} · ${formatKwanza(recalculated.totalGross)} aguarda validação Superior.`
          : `${rec.employeeName} · ${formatKwanza(recalculated.totalGross)}`,
        tone: requiresApproval ? 'warning' : 'success',
      });
    } catch (err) {
      archivedDocIdsRef.current.delete(rec.id);
      const friendlyMsg = reportFirestoreError(err, OperationType.UPDATE, `finalSettlements/${rec.id}`);
      onNotifyToast?.({
        title: copy.pageTitle,
        body: friendlyMsg || (err instanceof Error ? err.message : 'Erro ao arquivar rascunho.'),
        tone: 'critical',
      });
    } finally {
      setArchivingRecordId(null);
    }
  };

  const handleLoadSavedSettlement = (rec: FinalSettlementRecord) => {
    flushPendingDraft();
    const nextInput = recordToSettlementInput(rec);
    const nextStatus: 'draft' | 'archived' = rec.status === 'draft' ? 'draft' : 'archived';

    activeDocIdRef.current = rec.id;
    createdDocIdsRef.current.add(rec.id);
    hasUserEditedRef.current = false;
    lastPersistedHashRef.current = buildComparablePayload(nextStatus, {
      form: nextInput,
      employeeId: rec.employeeId || '',
      processId: rec.processId || '',
    }).signature;

    setForm(nextInput);
    setSelectedEmployeeId(rec.employeeId || '');
    setSelectedProcessId(rec.processId || '');
    setActiveSettlementId(rec.id);
    setActiveSettlementStatus(nextStatus);
    setDraftSyncState(nextStatus === 'draft' ? 'saved' : 'idle');
    setVacAllowCurrSynced(
      rec.monthsWorkedCurrentYearVacation ===
        (rec.vacationAllowanceCurrentYearMonths ?? rec.monthsWorkedCurrentYearVacation)
    );
    setChristmasSynced(
      rec.monthsWorkedCurrentYearVacation === rec.monthsWorkedCurrentYearChristmas
    );
    setCalculatorModalOpen(true);
    onNotifyToast?.({
      title: rec.employeeName,
      body: copy.prefillLoadedToast,
      tone: 'info',
    });
  };

  const canDeleteRecord = (_rec: FinalSettlementRecord): boolean => {
    return canPermanentlyDelete;
  };

  const handleDeleteSavedSettlement = async (rec: FinalSettlementRecord) => {
    if (!canDeleteRecord(rec)) return;
    setDeletingSettlementId(rec.id);
    setConfirmDeleteId(null);
    try {
      await deleteDoc(doc(db, 'finalSettlements', rec.id));
      createdDocIdsRef.current.delete(rec.id);
      if (activeSettlementId === rec.id || activeDocIdRef.current === rec.id) {
        if (draftTimerRef.current !== null) {
          window.clearTimeout(draftTimerRef.current);
          draftTimerRef.current = null;
        }
        pendingDraftRef.current = null;
        activeDocIdRef.current = null;
        hasUserEditedRef.current = false;
        lastPersistedHashRef.current = '';
        setActiveSettlementId(null);
        setActiveSettlementStatus('new');
      }
      onNotifyToast?.({
        title: extraCopy.deleteSuccessTitle,
        body: rec.employeeName,
        tone: 'info',
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.DELETE, `finalSettlements/${rec.id}`);
      onNotifyToast?.({
        title: copy.pageTitle,
        body: err instanceof Error ? err.message : 'Erro ao eliminar registo.',
        tone: 'critical',
      });
    } finally {
      setDeletingSettlementId(null);
    }
  };

  const handleExportExcel = () => {
    const metaRows: (string | number)[][] = [
      [copy.printDocTitle],
      [company.companyName, company.nif ? `NIF: ${company.nif}` : ''],
      [],
      [copy.lblWorkerName, form.employeeName || '—', copy.lblWorkerMec, form.employeeMec || '—'],
      [copy.lblWorkerRole, form.employeeRole || '—', copy.lblWorkerDept, form.employeeDepartment || '—'],
      [copy.lblContractType, copy.contracts[form.contractType], copy.lblReason, copy.reasons[form.cessationReason].label],
      [copy.lblBaseSalary, form.baseSalary, copy.lblSeniority, senioritySummaryText],
      [copy.lblCompanySize, copy.sizes[form.companySize].label, copy.lblCessationDate, form.cessationDate || '—'],
      [],
      ['Nº', copy.colRubrica, 'Memória de Cálculo', 'Valor (Kz)'],
      ...result.lines.map((l) => [l.number, l.title, l.formulaMemory, Number(l.amount.toFixed(2))]),
      [],
      ['', copy.totalRowLabel, '', Number(result.totalGross.toFixed(2))],
    ];
    const ws = XLSX.utils.aoa_to_sheet(metaRows);
    ws['!cols'] = [{ wch: 8 }, { wch: 42 }, { wch: 46 }, { wch: 22 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Fecho de Contas');
    const dateStamp = form.cessationDate || new Date().toISOString().slice(0, 10);
    const excelBase = buildWorkerDocumentFilenameBase(
      `Fecho_de_Contas_${dateStamp}`,
      form.employeeName
    );
    XLSX.writeFile(wb, `${excelBase}.xlsx`);
    onNotifyToast?.({
      title: extraCopy.excelSuccessTitle,
      body: extraCopy.excelSuccessBody,
      tone: 'success',
    });
  };

  const formatSeniorityText = (y: number, m: number): string => {
    const yLabel = y === 1 ? copy.yearSingle : copy.yearPlural;
    const mLabel = m === 1 ? copy.monthSingle : copy.monthPlural;
    if (y > 0 && m > 0) return `${y} ${yLabel}, ${m} ${mLabel}`;
    if (y > 0) return `${y} ${yLabel}`;
    return `${m} ${mLabel}`;
  };

  const { defaultAdditionalSignatories } = useSignatories();

  const buildSettlementPdfOptions = (
    targetInput: FinalSettlementInput,
    targetRes: ReturnType<typeof calculateFinalSettlement>,
    signatoryOpts?: FinalSettlementSignatoryOptions
  ): FinalSettlementPdfOptions => {
    const effectiveAdditional =
      signatoryOpts?.additionalSignatories ?? defaultAdditionalSignatories;
    return {
      language,
      company,
      employeeName: targetInput.employeeName,
      employeeMec: targetInput.employeeMec,
      employeeRole: targetInput.employeeRole,
      employeeDepartment: targetInput.employeeDepartment,
      processCode: targetInput.processCode,
      baseSalaryFormatted: formatKwanza(targetInput.baseSalary),
      dailyRateFormatted: formatKwanza(targetRes.dailyRate),
      dailyDivisor: targetInput.dailyDivisor,
      contractTypeLabel: copy.contracts[targetInput.contractType],
      cessationReasonLabel: copy.reasons[targetInput.cessationReason].label,
      companySizeLabel: copy.sizes[targetInput.companySize].label,
      seniorityLabel: formatSeniorityText(
        targetRes.effectiveYears,
        targetRes.effectiveMonths
      ),
      admissionDate:
        targetInput.seniorityMode === 'datas' ? targetInput.admissionDate : undefined,
      cessationDate: targetInput.cessationDate || undefined,
      lines: targetRes.lines.map((l) => ({
        number: l.number,
        title: l.title,
        formulaMemory: l.formulaMemory,
        amountFormatted: formatKwanza(l.amount),
      })),
      totalGrossFormatted: formatKwanza(targetRes.totalGross),
      primarySigner: signatoryOpts?.primarySigner,
      includeSignature: signatoryOpts?.includeSignature,
      includeStamp: signatoryOpts?.includeStamp,
      blankSignatureSpace: signatoryOpts?.blankSignatureSpace,
      additionalSignatories: effectiveAdditional,
    };
  };

  const gmailContext = useMemo(() => {
    const targetInput = gmailTargetRecord ? recordToSettlementInput(gmailTargetRecord) : form;
    const targetRes = gmailTargetRecord
      ? calculateFinalSettlement(targetInput, language)
      : result;
    const targetSeniority = formatSeniorityText(
      targetRes.effectiveYears,
      targetRes.effectiveMonths
    );
    const targetEmpId = gmailTargetRecord ? gmailTargetRecord.employeeId : selectedEmployeeId;

    const recipients: GmailSuggestedRecipient[] = [];
    const emp =
      employees.find((e) => e.id === targetEmpId) ||
      employees.find(
        (e) =>
          (targetInput.employeeMec && e.mecNumber === targetInput.employeeMec) ||
          (targetInput.employeeName &&
            e.fullName.toLowerCase() === targetInput.employeeName.toLowerCase())
      );
    if (emp?.email) {
      recipients.push({
        label: `${emp.fullName} (${copy.lblWorkerName})`,
        email: emp.email,
        defaultChecked: true,
      });
    }
    if (company.email) {
      recipients.push({
        label: `${company.companyName} (RH)`,
        email: company.email,
        defaultChecked: !emp?.email,
      });
    }

    const worker = targetInput.employeeName || 'Trabalhador';
    const ref = targetInput.processCode ? ` (${targetInput.processCode})` : '';
    const subject = `${copy.printDocTitle} — ${worker}${ref}`;

    const body = [
      `Exmo.(a) Sr.(a) ${worker},`,
      '',
      `Segue em anexo o documento oficial de ${copy.printDocTitle} em formato PDF, devidamente formatado com os dados da entidade empregadora, assinatura e carimbo oficial.`,
      '',
      `${copy.lblWorkerName}: ${targetInput.employeeName || '—'}${targetInput.employeeMec ? ` (${targetInput.employeeMec})` : ''}`,
      `${copy.lblReason}: ${copy.reasons[targetInput.cessationReason].label}`,
      `${copy.lblSeniority}: ${targetSeniority}`,
      `${copy.totalGrossLabel}: ${formatKwanza(targetRes.totalGross)}`,
      '',
      copy.legalDisclaimer,
      '',
      'Com os melhores cumprimentos,',
      company.companyName,
    ].join('\n');

    const pdfAttachmentGenerator = () =>
      generateFinalSettlementPdfBlob(buildSettlementPdfOptions(targetInput, targetRes));
    const pdfAttachmentLabel = `${copy.printDocTitle} — ${worker}`;

    return { recipients, subject, body, pdfAttachmentGenerator, pdfAttachmentLabel };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gmailTargetRecord,
    form,
    result,
    language,
    employees,
    selectedEmployeeId,
    company,
    copy,
    defaultAdditionalSignatories,
  ]);

  const handleOpenGmailForCurrent = () => {
    setGmailTargetRecord(null);
    setGmailOpen(true);
  };

  const handleOpenGmailForRecord = (rec: FinalSettlementRecord) => {
    setGmailTargetRecord(rec);
    setGmailOpen(true);
  };

  const exportPdfFromData = async (
    targetInput: FinalSettlementInput,
    targetRes: ReturnType<typeof calculateFinalSettlement>,
    signatoryOpts?: FinalSettlementSignatoryOptions
  ) => {
    await exportFinalSettlementPdf(
      buildSettlementPdfOptions(targetInput, targetRes, signatoryOpts)
    );
  };

  const handleExportPdf = async (signatoryOpts?: FinalSettlementSignatoryOptions) => {
    setExportingPdf(true);
    try {
      await exportPdfFromData(form, result, signatoryOpts);
      onNotifyToast?.({
        title: copy.pdfSuccessTitle,
        body: copy.pdfSuccessBody,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: copy.pdfErrorTitle,
        body: err instanceof Error ? err.message : 'PDF export error',
        tone: 'critical',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportRecordPdf = async (rec: FinalSettlementRecord) => {
    setExportingRecordPdfId(rec.id);
    try {
      const targetInput = recordToSettlementInput(rec);
      const targetRes = calculateFinalSettlement(targetInput, language);
      await exportPdfFromData(targetInput, targetRes);
      onNotifyToast?.({
        title: copy.pdfSuccessTitle,
        body: `${rec.employeeName} · ${copy.pdfSuccessBody}`,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: copy.pdfErrorTitle,
        body: err instanceof Error ? err.message : 'PDF export error',
        tone: 'critical',
      });
    } finally {
      setExportingRecordPdfId(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Primary "Novo Cálculo" Action */}
      <div className="no-print pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 leading-tight">
            {copy.pageTitle}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{copy.pageSubtitle}</p>
        </div>
      </div>

      <FloatingActionButton
        label={extraCopy.newCalcBtn}
        shortLabel="Novo Cálculo"
        onClick={handleOpenNewCalculation}
        hidden={calculatorModalOpen}
        environment="hr"
      />

      {/* Horizontal Navigation Tabs: Fechos Emitidos (Default First) | Rascunhos */}
      <VerticalTabsLayout
        orientation="horizontal"
        ariaLabel={copy.pageTitle}
        activeTabId={activeTab}
        onSelectTab={(id) => handleSwitchTab(id as SettlementViewTab)}
        tabs={[
          {
            id: 'archive',
            label: extraCopy.tabArchive,
            icon: Archive,
            count: archivedSettlements.length,
          },
          {
            id: 'drafts',
            label: extraCopy.tabDrafts,
            icon: FileEdit,
            count: draftSettlements.length,
          },
        ]}
      >
      {/* Dedicated List Views for Fechos Emitidos (Archive) and Rascunhos (Drafts) */}
      {(() => {
        const isDraftTab = activeTab === 'drafts';
        const baseList = isDraftTab ? draftSettlements : archivedSettlements;
        const listDepartments = Array.from(
          new Set(baseList.map((r) => (r.employeeDepartment || '').trim()).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b, 'pt'));
        const needle = listSearch.trim().toLowerCase();
        const filteredRaw = baseList.filter((rec) => {
          if (listReasonFilter !== 'all' && rec.cessationReason !== listReasonFilter) return false;
          if (listDeptFilter !== 'all' && (rec.employeeDepartment || '').trim() !== listDeptFilter) {
            return false;
          }
          if (!matchesDateRange(rec.cessationDate, listDateFrom, listDateTo)) return false;
          if (!needle) return true;
          return [
            rec.employeeName,
            rec.employeeMec,
            rec.employeeDepartment,
            rec.processCode,
            copy.reasons[rec.cessationReason]?.label || '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(needle);
        });
        const filteredList = sortListBy(filteredRaw, listSort, (rec, key) => {
          switch (key) {
            case 'worker':
              return rec.employeeName;
            case 'reason':
              return copy.reasons[rec.cessationReason]?.label || rec.cessationReason;
            case 'date':
              return rec.cessationDate || '';
            case 'total':
              return rec.totalGross ?? 0;
          }
        });
        const hasListFilters =
          Boolean(listSearch.trim()) ||
          listReasonFilter !== 'all' ||
          listDeptFilter !== 'all' ||
          Boolean(listDateFrom) ||
          Boolean(listDateTo);

        return (
          <section className="no-print bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {isDraftTab ? extraCopy.draftsTitle : extraCopy.archiveTitle}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isDraftTab ? extraCopy.draftsSubtitle : extraCopy.archiveSubtitle}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      placeholder={extraCopy.searchPlaceholder}
                      className="w-full sm:w-64 pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={listReasonFilter}
                    onChange={(e) =>
                      setListReasonFilter(e.target.value as 'all' | SettlementCessationReason)
                    }
                    aria-label="Filtrar por motivo de cessação"
                    className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
                  >
                    <option value="all">Todos os motivos</option>
                    {VALID_CESSATION_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {copy.reasons[reason]?.label || reason}
                      </option>
                    ))}
                  </select>

                  {listDepartments.length > 0 && (
                    <select
                      value={listDeptFilter}
                      onChange={(e) => setListDeptFilter(e.target.value)}
                      aria-label="Filtrar por departamento"
                      className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
                    >
                      <option value="all">Todos os departamentos</option>
                      {listDepartments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  )}

                  <DateRangeFilter
                    label="Cessação:"
                    from={listDateFrom}
                    to={listDateTo}
                    onFromChange={setListDateFrom}
                    onToChange={setListDateTo}
                    onClear={() => {
                      setListDateFrom('');
                      setListDateTo('');
                    }}
                  />
                </div>

                {hasListFilters && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {filteredList.length} de {baseList.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setListSearch('');
                        setListReasonFilter('all');
                        setListDeptFilter('all');
                        setListDateFrom('');
                        setListDateTo('');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-100"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Limpar
                    </button>
                  </div>
                )}
              </div>
            </div>

            {filteredList.length === 0 ? (
              <div className="px-5 py-14 text-center space-y-3">
                <Calculator className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {isDraftTab ? extraCopy.draftsEmpty : extraCopy.archiveEmpty}
                </p>
                <button
                  type="button"
                  onClick={handleOpenNewCalculation}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {extraCopy.newCalcBtn}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <SortableTh
                        label={extraCopy.colWorker}
                        sortKey="worker"
                        activeKey={listSort.key}
                        direction={listSort.dir}
                        onSort={(k) => setListSort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-5"
                      />
                      <SortableTh
                        label={extraCopy.colReason}
                        sortKey="reason"
                        activeKey={listSort.key}
                        direction={listSort.dir}
                        onSort={(k) => setListSort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-4"
                      />
                      <SortableTh
                        label={extraCopy.colDate}
                        sortKey="date"
                        activeKey={listSort.key}
                        direction={listSort.dir}
                        onSort={(k) => setListSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-2.5 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label={extraCopy.colTotal}
                        sortKey="total"
                        activeKey={listSort.key}
                        direction={listSort.dir}
                        onSort={(k) => setListSort((prev) => toggleSortState(prev, k, 'desc'))}
                        align="right"
                        className="py-2.5 px-4 whitespace-nowrap"
                      />
                      <th className="py-2.5 px-5 text-right whitespace-nowrap">
                        {extraCopy.colActions}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredList.map((rec) => {
                      const isActive = activeSettlementId === rec.id && calculatorModalOpen;
                      const updatedLabel = formatUpdatedAt(rec.updatedAt, language);
                      const allowDelete = canDeleteRecord(rec);
                      const awaitingApproval = isRecordAwaitingApproval(rec);
                      return (
                        <tr
                          key={rec.id}
                          className={
                            isActive
                              ? 'bg-blue-50/40'
                              : 'hover:bg-slate-50/70 transition-colors'
                          }
                        >
                          <td className="py-3.5 px-5">
                            <div className="font-semibold text-slate-900">
                              {rec.employeeName}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {[rec.employeeMec, rec.employeeDepartment, rec.processCode]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </div>
                            {rec.approvalStatus === 'pendente_aprovacao' && (
                              <div className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded mt-1">
                                <Clock className="w-3 h-3" /> Aguarda Aprovação Superior
                              </div>
                            )}
                            {rec.approvalStatus === 'rejeitado' && (
                              <div
                                title={rec.approvalNote || 'Rejeitado pelo Superior Hierárquico'}
                                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded mt-1"
                              >
                                Rejeitado pelo Superior
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-slate-700">
                            {copy.reasons[rec.cessationReason]?.label || rec.cessationReason}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-mono tabular-nums text-slate-700">
                              {rec.cessationDate || '—'}
                            </div>
                            {updatedLabel && (
                              <div className="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">
                                {updatedLabel}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatKwanza(rec.totalGross)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleLoadSavedSettlement(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                {extraCopy.btnEdit}
                              </button>
                              <button
                                type="button"
                                disabled={awaitingApproval}
                                onClick={() => handleOpenGmailForRecord(rec)}
                                title={
                                  awaitingApproval
                                    ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                                    : extraCopy.btnSend
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap disabled:opacity-40"
                              >
                                <Send className="w-3.5 h-3.5 text-blue-700" />
                                {extraCopy.btnSend}
                              </button>
                              <button
                                type="button"
                                disabled={exportingRecordPdfId === rec.id || awaitingApproval}
                                onClick={() => handleExportRecordPdf(rec)}
                                title={
                                  awaitingApproval
                                    ? 'Bloqueado até aprovação do Administrador Superior Hierárquico'
                                    : copy.btnExportPdf
                                }
                                aria-label={copy.btnExportPdf}
                                className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 border border-transparent hover:border-blue-100 rounded-md transition-colors disabled:opacity-40"
                              >
                                {exportingRecordPdfId === rec.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <FileDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {isDraftTab && (
                                <button
                                  type="button"
                                  disabled={archivingRecordId === rec.id}
                                  onClick={() => handleArchiveDraftRow(rec)}
                                  title={extraCopy.btnArchiveRow}
                                  aria-label={extraCopy.btnArchiveRow}
                                  className="p-1.5 text-emerald-700 hover:bg-emerald-50 border border-transparent hover:border-emerald-200 rounded-md transition-colors disabled:opacity-50"
                                >
                                  {archivingRecordId === rec.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Archive className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              {allowDelete && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(rec.id)}
                                  title={extraCopy.btnDelete}
                                  aria-label={extraCopy.btnDelete}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}
      </VerticalTabsLayout>

      {/* ========================================================================
          CALCULATOR MODAL: Inputs (Left) + Real-Time Financial Summary (Right)
         ======================================================================== */}
      {calculatorModalOpen && (
        <div
          className="no-print fixed inset-0 z-40 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={
            activeSettlementStatus === 'archived'
              ? extraCopy.modalTitleArchive
              : activeSettlementStatus === 'draft'
                ? extraCopy.modalTitleDraft
                : extraCopy.modalTitleNew
          }
        >
          <div className="w-full max-w-[1440px] h-[94vh] bg-slate-50 border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Top Header Bar */}
            <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <h2 className="text-base font-bold text-slate-900 tracking-tight truncate">
                    {activeSettlementStatus === 'archived'
                      ? extraCopy.modalTitleArchive
                      : activeSettlementStatus === 'draft'
                        ? extraCopy.modalTitleDraft
                        : extraCopy.modalTitleNew}
                  </h2>
                  {form.employeeName.trim() && (
                    <span className="text-xs font-medium text-blue-900 truncate">
                      · {form.employeeName}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeSettlementStatus === 'archived'
                    ? extraCopy.editingArchiveBanner
                    : draftSyncState === 'saving'
                      ? extraCopy.draftSavingLabel
                      : draftSyncState === 'saved' && activeSettlementId
                        ? extraCopy.draftSavedLabel
                        : extraCopy.draftSelectWorkerHint}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{copy.btnReset}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettlement}
                  disabled={savingSettlement}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {savingSettlement ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {savingSettlement
                    ? extraCopy.btnSaving
                    : activeSettlementStatus === 'archived'
                      ? extraCopy.btnUpdate
                      : extraCopy.btnSave}
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  title={extraCopy.btnExcel}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="hidden xl:inline">{extraCopy.btnExcel}</span>
                </button>
                <button
                  type="button"
                  disabled={activeAwaitingApproval}
                  onClick={handleOpenGmailForCurrent}
                  title={
                    activeAwaitingApproval
                      ? 'Bloqueado até aprovação Superior'
                      : extraCopy.btnGmail
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
                >
                  <Mail className="w-3.5 h-3.5 text-blue-700" />
                  <span className="hidden xl:inline">{extraCopy.btnGmail}</span>
                </button>
                <button
                  type="button"
                  disabled={activeAwaitingApproval}
                  onClick={() => setPrintPreviewOpen(true)}
                  title={
                    activeAwaitingApproval
                      ? 'Bloqueado até aprovação Superior'
                      : previewA4Label
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
                >
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden lg:inline">{previewA4Label}</span>
                </button>
                <button
                  type="button"
                  disabled={activeAwaitingApproval}
                  onClick={handlePrint}
                  title={
                    activeAwaitingApproval
                      ? 'Bloqueado até aprovação Superior'
                      : `${copy.btnPrint} A4`
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">{copy.btnPrint} A4</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPdf()}
                  disabled={exportingPdf || activeAwaitingApproval}
                  title={
                    activeAwaitingApproval
                      ? 'Bloqueado até aprovação Superior'
                      : copy.btnExportPdf
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {exportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileDown className="w-3.5 h-3.5" />
                  )}
                  {exportingPdf ? copy.btnExporting : copy.btnExportPdf}
                </button>
                <button
                  type="button"
                  onClick={handleCloseCalculatorModal}
                  aria-label={extraCopy.btnCloseModal}
                  title={extraCopy.btnCloseModal}
                  className="ml-1 p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Side-by-Side Split Body: Left = Calculations | Right = Real-Time Summary */}
            <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-12 lg:h-full">
                {/* LEFT COLUMN: Worker Selector + Structured Data Input Form */}
                <div className="lg:col-span-7 lg:h-full lg:overflow-y-auto p-4 sm:p-5 space-y-5">
                  {/* Worker / Disciplinary Process Quick Selector */}
                  {(processes.length > 0 || employees.length > 0) && (
                    <div className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                          <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
                          <span>{copy.prefillTitle}</span>
                        </div>
                        {activeSettlementStatus === 'draft' && activeSettlementId && (
                          <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap">
                            {draftSyncState === 'saving'
                              ? extraCopy.draftSavingLabel
                              : extraCopy.draftSavedLabel}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {employees.length > 0 && (
                          <EmployeeSearchPicker
                            employees={employees}
                            value={selectedEmployeeId}
                            onChange={(empId) => handleLoadFromEmployee(empId)}
                            placeholder={copy.prefillEmployeePlaceholder}
                            ariaLabel={copy.prefillEmployeePlaceholder}
                            showSalary
                            compact
                          />
                        )}
                        {processes.length > 0 && (
                          <select
                            value={selectedProcessId}
                            onChange={(e) => handleLoadFromProcess(e.target.value)}
                            aria-label={copy.prefillProcessPlaceholder}
                            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                          >
                            <option value="">{copy.prefillProcessPlaceholder}</option>
                            {dismissalFirstProcesses.map((p) => {
                              const isDismissal = (p.finalMeasure || '')
                                .toLowerCase()
                                .includes('despedimento');
                              return (
                                <option key={p.id} value={p.id}>
                                  {p.code} — {p.employeeName}
                                  {isDismissal ? ` [${copy.prefillDismissalTag}]` : ''}
                                </option>
                              );
                            })}
                          </select>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SECTION A: Base Worker & Contract Data */}
                  <section className="bg-white border border-slate-200/90 rounded-xl overflow-visible">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">{copy.secATitle}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{copy.secASubtitle}</p>
            </div>

            <div className="p-5 space-y-5">
              {/* Optional Worker Identity for Official Receipt */}
              <div className="pb-4 border-b border-slate-100 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {copy.workerDetailsToggle}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {copy.lblWorkerName}
                    </label>
                    <input
                      type="text"
                      value={form.employeeName}
                      onChange={(e) => updateField('employeeName', e.target.value)}
                      placeholder={copy.phWorkerName}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {copy.lblWorkerMec}
                    </label>
                    <input
                      type="text"
                      value={form.employeeMec}
                      onChange={(e) => updateField('employeeMec', e.target.value)}
                      placeholder={copy.phWorkerMec}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {copy.lblWorkerRole}
                    </label>
                    <input
                      type="text"
                      value={form.employeeRole}
                      onChange={(e) => updateField('employeeRole', e.target.value)}
                      placeholder={copy.phWorkerRole}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {copy.lblWorkerDept}
                    </label>
                    <input
                      type="text"
                      value={form.employeeDepartment}
                      onChange={(e) => updateField('employeeDepartment', e.target.value)}
                      placeholder={copy.phWorkerDept}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              {/* A1. Base Salary */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-800 inline-flex items-center">
                    {copy.lblBaseSalary}
                    <LegalTooltip text={copy.tipBaseSalary} label={copy.lblBaseSalary} />
                  </label>
                  <span className="text-xs font-mono tabular-nums text-blue-700 font-medium">
                    {formatKwanza(form.baseSalary)}
                  </span>
                </div>
                <div className="relative">
                  <NumericInput
                    min={0}
                    allowDecimals
                    emptyWhenZero
                    value={form.baseSalary}
                    onValueChange={(next) => updateField('baseSalary', Math.max(0, next))}
                    className="w-full pl-3.5 pr-16 py-2.5 text-base font-mono tabular-nums font-semibold text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                    Kz / AOA
                  </span>
                </div>
              </div>

              {/* A2. Contract Type */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-2">
                  {copy.lblContractType}
                  <LegalTooltip text={copy.tipContractType} label={copy.lblContractType} />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['indeterminado', 'determinado', 'experimental'] as SettlementContractType[]).map(
                    (ct) => {
                      const active = form.contractType === ct;
                      return (
                        <button
                          key={ct}
                          type="button"
                          onClick={() => updateField('contractType', ct)}
                          className={`px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-blue-50/80 border-blue-600 text-blue-900'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="leading-snug">{copy.contracts[ct]}</span>
                          {active && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {/* A3. Cessation Reason (Selectable Ficha) */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-2">
                  {copy.lblReason}
                  <LegalTooltip text={copy.tipReason} label={copy.lblReason} />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      'despedimento_disciplinar',
                      'iniciativa_trabalhador',
                      'causas_objectivas',
                      'sem_justa_causa',
                      'caducidade_termo',
                      'mutuo_acordo',
                    ] as SettlementCessationReason[]
                  ).map((reason) => {
                    const active = form.cessationReason === reason;
                    const item = copy.reasons[reason];
                    return (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => updateField('cessationReason', reason)}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-blue-50/70 border-blue-600'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`text-xs font-semibold leading-snug ${
                              active ? 'text-blue-950' : 'text-slate-900'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                              active
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {active && <Check className="w-2.5 h-2.5" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          {item.hint}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {form.cessationReason === 'iniciativa_trabalhador' && (
                  <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-blue-900">
                      Dados da Carta de Demissão (Iniciativa do Trabalhador)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Data da Carta de Demissão
                        </label>
                        <input
                          type="date"
                          value={form.resignationLetterDate || ''}
                          onChange={(e) => updateField('resignationLetterDate', e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Aviso Prévio Cumprido pelo Trabalhador?
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => updateField('workerObservedNotice', true)}
                            className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                              (form.workerObservedNotice ?? true)
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            Sim · Cumprido
                          </button>
                          <button
                            type="button"
                            onClick={() => updateField('workerObservedNotice', false)}
                            className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                              !(form.workerObservedNotice ?? true)
                                ? 'bg-amber-700 text-white border-amber-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            Não Cumprido
                          </button>
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Conforme a Legislação Laboral Vigente, a demissão voluntária por iniciativa
                      do trabalhador não confere compensação de cessação (0,00 Kz), mantendo-se
                      integralmente devidos o salário proporcional, férias vencidas/proporcionais e
                      subsídios em dívida.
                    </p>
                  </div>
                )}
              </div>

              {/* A4. Seniority (Dates or Manual) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-800 inline-flex items-center">
                    {copy.lblSeniority}
                    <LegalTooltip text={copy.tipSeniority} label={copy.lblSeniority} />
                  </label>
                  <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                    {(['datas', 'manual'] as SeniorityInputMode[]).map((mode) => {
                      const active = form.seniorityMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => updateField('seniorityMode', mode)}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {mode === 'datas' ? copy.modeDates : copy.modeManual}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {form.seniorityMode === 'datas' ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          {copy.lblAdmissionDate}
                        </label>
                        <input
                          type="date"
                          value={form.admissionDate}
                          onChange={(e) => updateField('admissionDate', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          {copy.lblCessationDate}
                        </label>
                        <input
                          type="date"
                          value={form.cessationDate}
                          onChange={(e) => updateField('cessationDate', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                        />
                      </div>
                    </div>
                    {form.admissionDate && form.cessationDate && dateSeniority && !dateSeniority.valid ? (
                      <p className="text-xs text-red-600">{copy.invalidDatesWarn}</p>
                    ) : (
                      <p className="text-xs text-slate-500">
                        {copy.calculatedSeniority}:{' '}
                        <span className="font-semibold text-slate-800">{senioritySummaryText}</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">{copy.lblYears}</label>
                      <NumericInput
                        min={0}
                        max={60}
                        allowDecimals={false}
                        value={form.seniorityYears}
                        onValueChange={(next) =>
                          updateField('seniorityYears', Math.max(0, Math.min(60, Math.floor(next))))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">{copy.lblMonths}</label>
                      <NumericInput
                        min={0}
                        max={11}
                        allowDecimals={false}
                        value={form.seniorityMonths}
                        onValueChange={(next) =>
                          updateField('seniorityMonths', Math.max(0, Math.min(11, Math.floor(next))))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* A5. Company Size (Conforme Legislação Laboral Vigente) */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-2">
                  {copy.lblCompanySize}
                  <LegalTooltip text={copy.tipCompanySize} label={copy.lblCompanySize} />
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['grande', 'media', 'pequena', 'micro'] as CompanySizeLgt[]).map((sz) => {
                    const active = form.companySize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updateField('companySize', sz)}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-blue-50/80 border-blue-600'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className={`text-xs font-semibold ${
                            active ? 'text-blue-950' : 'text-slate-900'
                          }`}
                        >
                          {copy.sizes[sz].label}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5 leading-tight">
                          {copy.sizes[sz].rule}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* SECTION B: Per-Rubrica Calculation Inputs */}
          <section className="bg-white border border-slate-200/90 rounded-xl overflow-visible">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{copy.secBTitle}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{copy.secBSubtitle}</p>
              </div>
              {/* Daily Rate Divisor Switch */}
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <span className="text-xs text-slate-500 inline-flex items-center">
                  {copy.lblDailyBasis}
                  <LegalTooltip text={copy.tipDailyBasis} label={copy.lblDailyBasis} />
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-[11px]">
                  {([30, 22] as DailyRateDivisor[]).map((div) => {
                    const active = form.dailyDivisor === div;
                    return (
                      <button
                        key={div}
                        type="button"
                        onClick={() => updateField('dailyDivisor', div)}
                        className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        ÷ {div}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {/* 1. Current Month Salary */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center">
                    {copy.r1Title}
                    <LegalTooltip text={copy.r1Tip} label={copy.r1Title} />
                  </h3>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {formatKwanza(result.amounts.currentMonthSalary)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      {copy.r1DaysLabel}
                    </label>
                    <NumericInput
                      min={0}
                      max={30}
                      allowDecimals={false}
                      value={form.daysWorkedCurrentMonth}
                      onValueChange={(next) =>
                        updateField('daysWorkedCurrentMonth', Math.max(0, Math.min(30, Math.floor(next))))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums pb-2">
                    {copy.dailyRateLabel}:{' '}
                    <span className="font-semibold text-slate-800">
                      {formatKwanza(result.dailyRate)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Missing Notice Period */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center">
                    {copy.r2Title}
                    <LegalTooltip text={copy.r2Tip} label={copy.r2Title} />
                  </h3>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {formatKwanza(result.amounts.noticeIndemnity)}
                  </span>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.indemnifyNoticePeriod}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      hasUserEditedRef.current = true;
                      setForm((prev) => ({
                        ...prev,
                        indemnifyNoticePeriod: checked,
                        missingNoticeDays:
                          checked && prev.missingNoticeDays === 0
                            ? suggestedNotice || 30
                            : prev.missingNoticeDays,
                      }));
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span className="text-xs font-medium text-slate-700">
                    {copy.r2ToggleLabel}
                  </span>
                </label>

                {form.indemnifyNoticePeriod ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end pt-1">
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">
                        {copy.r2DaysLabel}
                      </label>
                      <NumericInput
                        min={0}
                        max={120}
                        allowDecimals={false}
                        value={form.missingNoticeDays}
                        onValueChange={(next) =>
                          updateField('missingNoticeDays', Math.max(0, Math.min(120, Math.floor(next))))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pb-1">
                      {[30, 60].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => updateField('missingNoticeDays', d)}
                          className={`px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors ${
                            form.missingNoticeDays === d
                              ? 'bg-blue-50 border-blue-600 text-blue-800 font-semibold'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {d}d
                        </button>
                      ))}
                      {suggestedNotice > 0 && suggestedNotice !== form.missingNoticeDays && (
                        <button
                          type="button"
                          onClick={() => updateField('missingNoticeDays', suggestedNotice)}
                          className="text-xs text-blue-700 hover:underline font-medium ml-1 whitespace-nowrap"
                        >
                          {copy.r2SuggestedBtn} ({suggestedNotice}d)
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">{copy.r2ObservedHint}</p>
                )}
              </div>

              {/* 3. Mês de Férias — Ano Anterior (Separado) */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center">
                    {copy.r3PrevTitle}
                    <LegalTooltip text={copy.r3PrevTip} label={copy.r3PrevTitle} />
                  </h3>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {formatKwanza(result.amounts.vacationMonthPrevYear)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      {copy.r3PrevDaysLabel}
                    </label>
                    <NumericInput
                      min={0}
                      max={44}
                      allowDecimals={false}
                      value={form.unusedVacationDaysPrevYear}
                      onValueChange={(next) =>
                        updateField('unusedVacationDaysPrevYear', Math.max(0, Math.min(44, Math.floor(next))))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 pb-0.5">
                    <button
                      type="button"
                      onClick={() => updateField('unusedVacationDaysPrevYear', 0)}
                      className={`px-2.5 py-2 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap ${
                        form.unusedVacationDaysPrevYear === 0
                          ? 'bg-slate-900 border-slate-900 text-white font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      0d
                    </button>
                    <button
                      type="button"
                      onClick={() => updateField('unusedVacationDaysPrevYear', 22)}
                      className={`px-2.5 py-2 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap ${
                        form.unusedVacationDaysPrevYear === 22
                          ? 'bg-blue-50 border-blue-600 text-blue-800 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {copy.r3FullMonthBtn}
                    </button>
                  </div>
                </div>
              </div>

              {/* 4. Mês de Férias — Ano Corrente (Proporcional, Separado) */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center">
                    {copy.r3CurrTitle}
                    <LegalTooltip text={copy.r3CurrTip} label={copy.r3CurrTitle} />
                  </h3>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {formatKwanza(result.amounts.vacationMonthCurrentYear)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      {copy.r3CurrMonthsLabel}
                    </label>
                    <NumericInput
                      min={0}
                      max={12}
                      allowDecimals={false}
                      value={form.monthsWorkedCurrentYearVacation}
                      onValueChange={(next) =>
                        updateField(
                          'monthsWorkedCurrentYearVacation',
                          Math.max(0, Math.min(12, Math.floor(next)))
                        )
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    />
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums pb-2">
                    ({formatKwanza(form.baseSalary)} ÷ 12) × {form.monthsWorkedCurrentYearVacation}
                  </div>
                </div>
              </div>

              {/* 5. Subsídio de Férias — Ano Anterior */}
              <AllowanceControlCard
                title={copy.r4PrevTitle}
                tooltip={copy.r4PrevTip}
                amount={result.amounts.vacationAllowancePrevYear}
                baseSalary={form.baseSalary}
                owed={form.vacationAllowancePrevYearOwed}
                onOwedChange={(nextOwed) =>
                  updateField('vacationAllowancePrevYearOwed', nextOwed)
                }
                mode={form.vacationAllowancePrevYearMode}
                onModeChange={(nextMode) =>
                  updateField('vacationAllowancePrevYearMode', nextMode)
                }
                percent={form.vacationAllowancePrevYearPercent}
                onPercentChange={(pct) =>
                  updateField('vacationAllowancePrevYearPercent', pct)
                }
                months={form.vacationAllowancePrevYearMonths}
                onMonthsChange={(m) =>
                  updateField('vacationAllowancePrevYearMonths', m)
                }
                copy={copy}
              />

              {/* 6. Subsídio de Férias — Ano Corrente */}
              <AllowanceControlCard
                title={copy.r4CurrTitle}
                tooltip={copy.r4CurrTip}
                amount={result.amounts.vacationAllowanceCurrentYear}
                baseSalary={form.baseSalary}
                owed={form.vacationAllowanceCurrentYearOwed}
                onOwedChange={(nextOwed) =>
                  updateField('vacationAllowanceCurrentYearOwed', nextOwed)
                }
                mode={form.vacationAllowanceCurrentYearMode}
                onModeChange={(nextMode) =>
                  updateField('vacationAllowanceCurrentYearMode', nextMode)
                }
                percent={form.vacationAllowanceCurrentYearPercent}
                onPercentChange={(pct) =>
                  updateField('vacationAllowanceCurrentYearPercent', pct)
                }
                months={form.vacationAllowanceCurrentYearMonths}
                onMonthsChange={(m) => {
                  setVacAllowCurrSynced(false);
                  updateField('vacationAllowanceCurrentYearMonths', m);
                }}
                copy={copy}
                syncControl={{
                  synced: vacAllowCurrSynced,
                  onResync: () => {
                    setVacAllowCurrSynced(true);
                    updateField(
                      'vacationAllowanceCurrentYearMonths',
                      form.monthsWorkedCurrentYearVacation
                    );
                  },
                }}
              />

              {/* 7. Subsídio de Natal */}
              <AllowanceControlCard
                title={copy.r5Title}
                tooltip={copy.r5Tip}
                amount={result.amounts.christmasAllowance}
                baseSalary={form.baseSalary}
                owed={form.christmasAllowanceOwed}
                onOwedChange={(nextOwed) =>
                  updateField('christmasAllowanceOwed', nextOwed)
                }
                mode={form.christmasAllowanceMode}
                onModeChange={(nextMode) =>
                  updateField('christmasAllowanceMode', nextMode)
                }
                percent={form.christmasAllowancePercent}
                onPercentChange={(pct) =>
                  updateField('christmasAllowancePercent', pct)
                }
                months={form.monthsWorkedCurrentYearChristmas}
                onMonthsChange={(m) => {
                  setChristmasSynced(false);
                  updateField('monthsWorkedCurrentYearChristmas', m);
                }}
                copy={copy}
                syncControl={{
                  synced: christmasSynced,
                  onResync: () => {
                    setChristmasSynced(true);
                    updateField(
                      'monthsWorkedCurrentYearChristmas',
                      form.monthsWorkedCurrentYearVacation
                    );
                  },
                }}
              />

              {/* 8. Conforme Legislação Laboral Vigente Termination Compensation */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center">
                    {copy.r6Title}
                    <LegalTooltip text={copy.r6Tip} label={copy.r6Title} />
                  </h3>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {formatKwanza(result.amounts.lgtCompensation)}
                  </span>
                </div>

                <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-medium">{copy.r6AutoLabel}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      {formatKwanza(result.autoCompensationAmount)}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 leading-relaxed">
                    {result.autoCompensationFormula}
                  </p>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={form.manualCompensationEnabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      hasUserEditedRef.current = true;
                      setForm((prev) => ({
                        ...prev,
                        manualCompensationEnabled: enabled,
                        manualCompensationAmount:
                          enabled && prev.manualCompensationAmount === 0
                            ? Math.round(result.autoCompensationAmount)
                            : prev.manualCompensationAmount,
                      }));
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span className="text-xs font-medium text-slate-700">
                    {copy.r6ManualToggle}
                  </span>
                </label>

                {form.manualCompensationEnabled && (
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      {copy.r6ManualAmountLabel}
                    </label>
                    <div className="relative">
                      <NumericInput
                        min={0}
                        allowDecimals
                        emptyWhenZero
                        value={form.manualCompensationAmount}
                        onValueChange={(next) =>
                          updateField('manualCompensationAmount', Math.max(0, next))
                        }
                        className="w-full pl-3.5 pr-12 py-2 text-sm font-mono tabular-nums border border-blue-300 bg-blue-50/30 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                        Kz
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 9. Other Compensations / Labour Credits (Multiple Dynamic Entries) */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center">
                    {copy.r7Title}
                    <LegalTooltip text={copy.r7Tip} label={copy.r7Title} />
                  </h3>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {formatKwanza(result.amounts.otherCreditsTotal)}
                  </span>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={handleOpenCreditModal}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-100/70 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {copy.r7AddBtn}
                  </button>
                </div>

                {form.otherCredits.length > 0 && (
                  <ul className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg bg-slate-50/50">
                    {form.otherCredits.map((entry, idx) => (
                      <li
                        key={entry.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <span className="text-xs font-medium text-slate-800 truncate">
                          {entry.description || `${copy.r7DescLabel} #${idx + 1}`}
                        </span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatKwanza(entry.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRemoveOtherCreditTarget({
                                id: entry.id,
                                description: entry.description || `${copy.r7DescLabel} #${idx + 1}`,
                              })
                            }
                            aria-label={copy.r7RemoveLabel}
                            title={copy.r7RemoveLabel}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Side-by-Side Real-Time Financial Summary */}
        <aside className="lg:col-span-5 lg:h-full lg:overflow-y-auto p-4 sm:p-5 bg-slate-100/70 border-t lg:border-t-0 lg:border-l border-slate-200">
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            {/* Panel Header + Primary Total Hero */}
            <div className="bg-slate-900 text-white p-5">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                  <Calculator className="w-3.5 h-3.5 text-blue-400" />
                  {copy.summaryTitle}
                </span>
                <span className="font-mono text-[11px] text-slate-400">AOA / Kz</span>
              </div>

              <div className="mt-4">
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                  {copy.totalGrossLabel}
                </p>
                <p className="text-3xl font-bold font-mono tabular-nums tracking-tight text-white mt-1">
                  {formatKwanza(result.totalGross)}
                </p>
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300 font-mono tabular-nums">
                <span>Base: {formatKwanza(form.baseSalary)}</span>
                <span className="text-slate-600">·</span>
                <span>
                  {copy.dailyRateLabel} (÷{form.dailyDivisor}): {formatKwanza(result.dailyRate)}
                </span>
                <span className="text-slate-600">·</span>
                <span>{senioritySummaryText}</span>
              </div>
            </div>

            {/* Unboxed Legal Context Strip */}
            <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-200/80 text-xs text-slate-600 leading-relaxed">
              <span className="font-medium text-slate-800">
                {copy.contracts[form.contractType]}
              </span>
              <span className="mx-1.5 text-slate-300">·</span>
              <span>{copy.reasons[form.cessationReason].label}</span>
              <span className="mx-1.5 text-slate-300">·</span>
              <span>{copy.sizes[form.companySize].label}</span>
            </div>

            {/* Itemized Breakdown Table with Calculation Memory */}
            <div className="px-5 py-3">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 pb-2 border-b border-slate-100">
                <span>{copy.colRubrica}</span>
                <span>{copy.colAmount}</span>
              </div>

              <div className="divide-y divide-slate-100">
                {result.lines.map((line) => (
                  <div key={line.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {line.number}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 leading-snug">
                          {line.title}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1 pl-5 break-words leading-relaxed">
                        {line.formulaMemory}
                      </p>
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 pt-0.5 ${
                        line.amount > 0 ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {formatKwanza(line.amount)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Total Footer Row */}
              <div className="mt-2 pt-3 border-t-2 border-slate-900 flex items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-900">
                  {copy.totalRowLabel}
                </span>
                <span className="text-base font-bold font-mono tabular-nums text-blue-900 whitespace-nowrap">
                  {formatKwanza(result.totalGross)}
                </span>
              </div>

              <p className="text-[11px] text-slate-500 mt-3 leading-relaxed">
                {copy.legalDisclaimer}
              </p>
            </div>

            {/* Summary Action Buttons (Hidden on Print) */}
            <div className="no-print px-5 py-4 bg-slate-50 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportPdf()}
                disabled={exportingPdf || activeAwaitingApproval}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {exportingPdf ? copy.btnExporting : copy.btnExportPdf}
              </button>
              <button
                type="button"
                onClick={handleSaveSettlement}
                disabled={savingSettlement}
                title={
                  activeSettlementStatus === 'archived'
                    ? extraCopy.btnUpdate
                    : extraCopy.btnSave
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {savingSettlement ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {activeSettlementStatus === 'archived'
                  ? extraCopy.btnUpdate
                  : extraCopy.btnSave}
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                title={extraCopy.btnExcel}
                aria-label={extraCopy.btnExcel}
                className="inline-flex items-center justify-center p-2.5 text-emerald-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activeAwaitingApproval}
                onClick={handleOpenGmailForCurrent}
                title={extraCopy.btnGmail}
                aria-label={extraCopy.btnGmail}
                className="inline-flex items-center justify-center p-2.5 text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activeAwaitingApproval}
                onClick={() => setPrintPreviewOpen(true)}
                title={previewA4Label}
                aria-label={previewA4Label}
                className="inline-flex items-center justify-center p-2.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activeAwaitingApproval}
                onClick={handlePrint}
                title={`${copy.btnPrint} A4`}
                aria-label={`${copy.btnPrint} A4`}
                className="inline-flex items-center justify-center p-2.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </aside>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Official A4 Direct-Print Sheet (prints cleanly on Ctrl+P or "Imprimir A4") */}
      {!printPreviewOpen && (
        <div className="hidden print:block print-only-container">
          <FinalSettlementA4Sheet
            language={language}
            company={company}
            form={form}
            result={result}
            contractTypeLabel={copy.contracts[form.contractType]}
            cessationReasonLabel={copy.reasons[form.cessationReason].label}
            companySizeLabel={copy.sizes[form.companySize].label}
            senioritySummaryText={senioritySummaryText}
            additionalSignatories={defaultAdditionalSignatories}
          />
        </div>
      )}

      {/* Official A4 Print Preview Modal */}
      <FinalSettlementPrintPreviewModal
        open={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        onExportPdf={handleExportPdf}
        exportingPdf={exportingPdf}
        language={language}
        company={company}
        form={form}
        result={result}
        contractTypeLabel={copy.contracts[form.contractType]}
        cessationReasonLabel={copy.reasons[form.cessationReason].label}
        companySizeLabel={copy.sizes[form.companySize].label}
        senioritySummaryText={senioritySummaryText}
      />

      {/* Gmail Notification Modal */}
      <GmailNotifyModal
        open={gmailOpen}
        onClose={() => {
          setGmailOpen(false);
          setGmailTargetRecord(null);
        }}
        language={language}
        companyName={company.companyName}
        suggestedRecipients={gmailContext.recipients}
        defaultSubject={gmailContext.subject}
        defaultBody={gmailContext.body}
        pdfAttachmentGenerator={gmailContext.pdfAttachmentGenerator}
        pdfAttachmentLabel={gmailContext.pdfAttachmentLabel}
      />

      {/* Modal: Create New Compensation / Labour Credit */}
      {creditModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-new-credit-title"
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="modal-new-credit-title"
                  className="text-sm font-semibold text-slate-900"
                >
                  {copy.modalCreditTitle}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {copy.modalCreditSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreditModalOpen(false)}
                aria-label={copy.modalCancelBtn}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAddCredit} className="p-5 space-y-4">
              {/* 1st: Descrição do crédito / compensação */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  {copy.r7DescLabel}
                </label>
                <input
                  type="text"
                  autoFocus
                  value={draftCreditDesc}
                  onChange={(e) => {
                    setDraftCreditDesc(e.target.value);
                    if (creditModalError) setCreditModalError('');
                  }}
                  placeholder={copy.r7DescPlaceholder}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                />
              </div>

              {/* 2nd: Valor (Kz) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-800">
                    {copy.r7AmountLabel}
                  </label>
                  <span className="text-xs font-mono tabular-nums text-blue-700 font-medium">
                    {formatKwanza(Math.max(0, parseFormattedNumberString(draftCreditAmount) ?? 0))}
                  </span>
                </div>
                <div className="relative">
                  <NumericInput
                    min={0}
                    allowDecimals
                    value={draftCreditAmount}
                    onStringChange={(formatted) => {
                      setDraftCreditAmount(formatted);
                      if (creditModalError) setCreditModalError('');
                    }}
                    placeholder="0"
                    className="w-full pl-3.5 pr-14 py-2.5 text-sm font-mono tabular-nums font-semibold border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                    Kz
                  </span>
                </div>
              </div>

              {creditModalError && (
                <p className="text-xs text-red-600">{creditModalError}</p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreditModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {copy.modalCancelBtn}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {copy.modalSaveBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(removeOtherCreditTarget)}
        title="Remover Crédito Adicional"
        message={
          removeOtherCreditTarget
            ? `Tem a certeza de que pretende remover o crédito «${removeOtherCreditTarget.description}» deste cálculo?`
            : ''
        }
        confirmLabel="Confirmar"
        onCancel={() => setRemoveOtherCreditTarget(null)}
        onConfirm={() => {
          if (removeOtherCreditTarget) {
            handleRemoveOtherCredit(removeOtherCreditTarget.id);
          }
          setRemoveOtherCreditTarget(null);
        }}
      />
      <ConfirmActionModal
        open={Boolean(confirmDeleteId)}
        title="Apagar Fecho de Contas"
        message={(() => {
          const target = savedSettlements.find((s) => s.id === confirmDeleteId);
          return target
            ? `Tem a certeza de que pretende apagar o cálculo de fecho de contas de ${target.employeeName}?`
            : 'Tem a certeza de que pretende apagar este cálculo guardado?';
        })()}
        confirmLabel="Confirmar"
        busy={Boolean(deletingSettlementId)}
        onCancel={() => {
          if (!deletingSettlementId) setConfirmDeleteId(null);
        }}
        onConfirm={() => {
          const target = savedSettlements.find((s) => s.id === confirmDeleteId);
          if (target) {
            void handleDeleteSavedSettlement(target);
          }
        }}
      />
    </div>
  );
}
