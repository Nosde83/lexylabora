import type { AppLanguage } from '../types';
import { toAngolaPreAO90 } from './ptAngolaOrthography';

export type SettlementContractType = 'indeterminado' | 'determinado' | 'experimental';

export type SettlementCessationReason =
  | 'despedimento_disciplinar'
  | 'causas_objectivas'
  | 'sem_justa_causa'
  | 'caducidade_termo'
  | 'mutuo_acordo'
  | 'iniciativa_trabalhador';

export type CompanySizeLgt = 'grande' | 'media' | 'pequena' | 'micro';

export type SeniorityInputMode = 'datas' | 'manual';

export type DailyRateDivisor = 30 | 22;

export type AllowancePaymentMode = 'integral' | 'proportional';

export interface OtherCreditEntry {
  id: string;
  description: string;
  amount: number;
}

export interface FinalSettlementInput {
  // Optional identification for official receipt
  employeeName: string;
  employeeMec: string;
  employeeRole: string;
  employeeDepartment: string;
  processCode: string;

  // Section A — Base data
  baseSalary: number;
  contractType: SettlementContractType;
  cessationReason: SettlementCessationReason;
  resignationLetterDate?: string;
  workerObservedNotice?: boolean;
  seniorityMode: SeniorityInputMode;
  admissionDate: string;
  cessationDate: string;
  seniorityYears: number;
  seniorityMonths: number;
  companySize: CompanySizeLgt;

  // Section B — Per-rubrica calculation inputs
  dailyDivisor: DailyRateDivisor; // 30 (default legal) or 22 (working days)
  daysWorkedCurrentMonth: number; // 0..30

  indemnifyNoticePeriod: boolean; // false = employer observed notice, true = indemnify missing notice
  missingNoticeDays: number; // suggested 30 or 60, editable

  // Mês de férias (salário do mês de férias) — separados Ano Anterior e Ano Corrente
  unusedVacationDaysPrevYear: number; // days from previous year (22 working days = 1 full vacation month)
  monthsWorkedCurrentYearVacation: number; // 0..12

  // Subsídio de férias — Ano anterior
  vacationAllowancePrevYearOwed: boolean; // false = Já foi pago, true = Ainda não foi pago
  vacationAllowancePrevYearMode: AllowancePaymentMode; // 'integral' | 'proportional'
  vacationAllowancePrevYearMonths: number; // 0..12 when proportional
  vacationAllowancePrevYearPercent: number; // default 50%, editable

  // Subsídio de férias — Ano corrente
  vacationAllowanceCurrentYearOwed: boolean; // false = Já foi pago, true = Ainda não foi pago
  vacationAllowanceCurrentYearMode: AllowancePaymentMode; // 'integral' | 'proportional'
  vacationAllowanceCurrentYearMonths: number; // 0..12 when proportional (synced with vacation unless manually edited)
  vacationAllowanceCurrentYearPercent: number; // default 50%, editable

  // Subsídio de Natal (percentual editável, padrão 50%)
  christmasAllowanceOwed: boolean; // false = Já foi pago, true = Ainda não foi pago
  christmasAllowanceMode: AllowancePaymentMode; // 'integral' | 'proportional'
  christmasAllowancePercent: number; // default 50%, editable
  monthsWorkedCurrentYearChristmas: number; // 0..12 when proportional (synced with vacation unless manually edited)

  // Compensação Conforme Legislação Laboral Vigente
  manualCompensationEnabled: boolean;
  manualCompensationAmount: number;

  // Outras compensações / Créditos laborais (múltiplas entradas dinâmicas)
  otherCredits: OtherCreditEntry[];
}

export interface SettlementLineItem {
  id: string;
  number: string;
  title: string;
  formulaMemory: string;
  legalNote: string;
  amount: number;
}

export interface FinalSettlementResult {
  dailyRate: number;
  effectiveYears: number;
  effectiveMonths: number;
  totalYearsDecimal: number;
  autoCompensationAmount: number;
  autoCompensationFormula: string;
  // Named amounts for direct per-card display in the form
  amounts: {
    currentMonthSalary: number;
    noticeIndemnity: number;
    vacationMonthPrevYear: number;
    vacationMonthCurrentYear: number;
    vacationAllowancePrevYear: number;
    vacationAllowanceCurrentYear: number;
    christmasAllowance: number;
    lgtCompensation: number;
    otherCreditsTotal: number;
  };
  lines: SettlementLineItem[];
  totalGross: number;
}

/**
 * Formats a numeric amount in Angolan Kwanza with dot thousands separator and comma decimals.
 * Example: 250000 -> "250.000,00 Kz"
 */
export function formatKwanza(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const fixed = Math.abs(safe).toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = safe < -0.004 ? '-' : '';
  return `${sign}${withDots},${decPart} Kz`;
}

/**
 * Calculates full completed years, additional months, cessation day-of-month,
 * and proportional months worked in the cessation year from ISO dates.
 */
export function computeSeniorityFromDates(
  admissionDate: string,
  cessationDate: string
): {
  years: number;
  months: number;
  daysWorkedInCessationMonth: number;
  monthsInCessationYear: number;
  valid: boolean;
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(admissionDate) || !/^\d{4}-\d{2}-\d{2}$/.test(cessationDate)) {
    return {
      years: 0,
      months: 0,
      daysWorkedInCessationMonth: 15,
      monthsInCessationYear: 6,
      valid: false,
    };
  }

  const [ay, am, ad] = admissionDate.split('-').map(Number);
  const [cy, cm, cd] = cessationDate.split('-').map(Number);
  const start = new Date(ay, am - 1, ad);
  const end = new Date(cy, cm - 1, cd);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return {
      years: 0,
      months: 0,
      daysWorkedInCessationMonth: Math.min(30, Math.max(1, cd || 1)),
      monthsInCessationYear: Math.min(12, Math.max(1, cm || 1)),
      valid: false,
    };
  }

  let totalMonths = (cy - ay) * 12 + (cm - am);
  if (cd < ad) {
    totalMonths -= 1;
  }
  if (totalMonths < 0) totalMonths = 0;

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  const daysWorkedInCessationMonth = Math.min(30, Math.max(1, cd));

  let monthsInCessationYear = cm;
  if (ay === cy) {
    monthsInCessationYear = Math.max(1, cm - am + (cd >= ad ? 1 : 0));
  }
  monthsInCessationYear = Math.min(12, Math.max(1, monthsInCessationYear));

  return {
    years,
    months,
    daysWorkedInCessationMonth,
    monthsInCessationYear,
    valid: true,
  };
}

/**
 * Suggests statutory notice period days (LGT Legislação Laboral Vigente) according to
 * contract type, cessation reason, and seniority. Always remains manually editable.
 */
export function suggestNoticeDays(
  contractType: SettlementContractType,
  reason: SettlementCessationReason,
  seniorityYears: number
): number {
  if (contractType === 'experimental' || reason === 'despedimento_disciplinar') {
    return 0;
  }
  if (reason === 'iniciativa_trabalhador') {
    return contractType === 'determinado' ? 15 : 30;
  }
  if (reason === 'caducidade_termo') {
    return 15;
  }
  if (reason === 'causas_objectivas') {
    return seniorityYears >= 3 ? 60 : 30;
  }
  if (reason === 'sem_justa_causa') {
    return seniorityYears >= 5 ? 60 : 30;
  }
  return 30;
}

/**
 * Rounds seniority years according to Angola — Conforme Legislação Laboral Vigente:
 * any fraction of a year equal to or greater than 3 months counts as 1 full year
 * (e.g., 3 years and 3 months = 4 years; 3 years and 2 months = 3 years).
 */
export function computeComputableYearsLgt(years: number, months: number): number {
  const safeYears = Math.max(0, Math.floor(years));
  const safeMonths = Math.max(0, Math.min(11, Math.floor(months)));
  return safeYears + (safeMonths >= 3 ? 1 : 0);
}

/**
 * Calculates Conforme Legislação Laboral Vigente cessation compensation based on base salary, seniority
 * (with >= 3 months counting as +1 full year), company size floor, contract type,
 * and cessation reason:
 * - First 5 computable years: 100% of monthly base salary per year
 * - Remaining years (> 5): 50% of monthly base salary per year
 */
export function computeAutoLgtCompensation(params: {
  baseSalary: number;
  contractType: SettlementContractType;
  cessationReason: SettlementCessationReason;
  companySize: CompanySizeLgt;
  years: number;
  months: number;
  language: AppLanguage;
}): { amount: number; formula: string; computableYears: number } {
  const { baseSalary, contractType, cessationReason, companySize, years, months, language } = params;
  const isEn = language === 'en';
  const isFr = language === 'fr';
  const isEs = language === 'es';
  const ptFmt = (s: string) => (language === 'pt-ao' ? toAngolaPreAO90(s) : s);

  const safeSalary = Math.max(0, baseSalary);
  const safeYears = Math.max(0, Math.floor(years));
  const safeMonths = Math.max(0, Math.min(11, Math.floor(months)));
  const computableYears = computeComputableYearsLgt(safeYears, safeMonths);
  const roundedUp = safeMonths >= 3;

  if (contractType === 'experimental') {
    return {
      amount: 0,
      computableYears,
      formula: isEn
        ? 'Probationary period — no statutory severance compensation (Conforme Legislação Laboral Vigente)'
        : isFr
          ? 'Période d’essai — aucune indemnité de cessation légale (Conforme Legislação Laboral Vigente)'
          : isEs
            ? 'Período de prueba — sin compensación por cesación (Conforme Legislação Laboral Vigente)'
            : ptFmt('Período experimental — sem lugar a compensação por cessação (Conforme Legislação Laboral Vigente)'),
    };
  }

  if (cessationReason === 'despedimento_disciplinar') {
    return {
      amount: 0,
      computableYears,
      formula: isEn
        ? 'Disciplinary dismissal for just cause — 0,00 Kz severance (only accrued credits payable)'
        : isFr
          ? 'Licenciement disciplinaire pour juste motif — 0,00 Kz de compensation (crédits acquis dus)'
          : isEs
            ? 'Despido disciplinario con justa causa — 0,00 Kz de compensación (solo créditos devengados)'
            : ptFmt(
                'Despedimento disciplinar com justa causa — 0,00 Kz de compensação (devidos apenas créditos vencidos/proporcionais)'
              ),
    };
  }

  if (cessationReason === 'iniciativa_trabalhador') {
    return {
      amount: 0,
      computableYears,
      formula: isEn
        ? 'Employee resignation (resignation letter) — 0,00 Kz statutory severance (only accrued salary, vacation, and allowances payable)'
        : isFr
          ? 'Démission à l’initiative du travailleur — 0,00 Kz de compensation (salaire, congés et primes acquis dus)'
          : isEs
            ? 'Dimisión por iniciativa del trabajador (carta de renuncia) — 0,00 Kz de compensación (créditos devengados debidos)'
            : ptFmt(
                'Demissão por iniciativa do trabalhador (carta de demissão) — 0,00 Kz de compensação (devidos apenas salários, férias e subsídios vencidos/proporcionais)'
              ),
    };
  }

  if (safeSalary <= 0 || computableYears <= 0) {
    return {
      amount: 0,
      computableYears,
      formula: isEn
        ? 'Enter base salary and seniority (≥ 3 months = 1 year) to compute compensation'
        : isFr
          ? 'Indiquez le salaire de base et l’ancienneté (≥ 3 mois = 1 an) pour calculer'
          : isEs
            ? 'Indique salario base y antigüedad (≥ 3 meses = 1 año) para calcular'
            : ptFmt('Indique o salário base e a antiguidade (≥ 3 meses conta como 1 ano)'),
    };
  }

  const yrUnit = (n: number) =>
    isEn
      ? n === 1
        ? 'yr'
        : 'yrs'
      : isFr
        ? n === 1
          ? 'an'
          : 'ans'
        : isEs
          ? n === 1
            ? 'año'
            : 'años'
          : n === 1
            ? 'ano'
            : 'anos';

  const roundingPrefix = roundedUp
    ? isEn
      ? `[${safeYears}y ${safeMonths}m → ${computableYears} ${yrUnit(computableYears)}, ≥3m rule] `
      : isFr
        ? `[${safeYears}a ${safeMonths}m → ${computableYears} ${yrUnit(computableYears)}, règle ≥3m] `
        : isEs
          ? `[${safeYears}a ${safeMonths}m → ${computableYears} ${yrUnit(computableYears)}, regla ≥3m] `
          : ptFmt(`[${safeYears}a ${safeMonths}m → ${computableYears} ${yrUnit(computableYears)}, regra ≥3 meses] `)
    : '';

  if (cessationReason === 'caducidade_termo') {
    const rate = companySize === 'grande' || companySize === 'media' ? 0.5 : 0.3;
    const amount = safeSalary * rate * computableYears;
    const formula = `${roundingPrefix}${Math.round(rate * 100)}% × ${formatKwanza(safeSalary)} × ${computableYears} ${yrUnit(computableYears)} = ${formatKwanza(amount)}`;
    return { amount, computableYears, formula };
  }

  // Angola — Conforme Legislação Laboral Vigente statutory schedule:
  // 100% of monthly base salary for the first 5 years + 50% for each subsequent year
  // with statutory minimum floors by company dimension for dismissal without just cause
  const minMonthsFloorBySize: Record<CompanySizeLgt, number> = {
    grande: 3,
    media: 2,
    pequena: 2,
    micro: 1,
  };

  const tier1Years = Math.min(computableYears, 5);
  const tier2Years = Math.max(0, computableYears - 5);

  const part1 = tier1Years * safeSalary;
  const part2 = tier2Years * (safeSalary * 0.5);
  let amount = part1 + part2;

  let formulaParts = `${tier1Years} ${yrUnit(tier1Years)} × 100% (${formatKwanza(safeSalary)})`;
  if (tier2Years > 0) {
    formulaParts += ` + ${tier2Years} ${yrUnit(tier2Years)} × 50% (${formatKwanza(safeSalary * 0.5)})`;
  }

  if (cessationReason === 'sem_justa_causa') {
    const minMonths = minMonthsFloorBySize[companySize];
    const floor = safeSalary * minMonths;
    if (amount < floor) {
      amount = floor;
      const floorNote = isEn
        ? `${roundingPrefix}Statutory minimum (${minMonths} months × ${formatKwanza(safeSalary)}) = ${formatKwanza(amount)}`
        : isFr
          ? `${roundingPrefix}Minimum légal (${minMonths} mois × ${formatKwanza(safeSalary)}) = ${formatKwanza(amount)}`
          : isEs
            ? `${roundingPrefix}Mínimo legal (${minMonths} meses × ${formatKwanza(safeSalary)}) = ${formatKwanza(amount)}`
            : ptFmt(
                `${roundingPrefix}Mínimo legal aplicável (${minMonths} ${minMonths === 1 ? 'mês' : 'meses'} × ${formatKwanza(safeSalary)}) = ${formatKwanza(amount)}`
              );
      return { amount, computableYears, formula: floorNote };
    }
  }

  return {
    amount,
    computableYears,
    formula: `${roundingPrefix}${formulaParts} = ${formatKwanza(amount)}`,
  };
}

export function calculateFinalSettlement(
  input: FinalSettlementInput,
  language: AppLanguage
): FinalSettlementResult {
  const isEn = language === 'en';
  const isFr = language === 'fr';
  const isEs = language === 'es';
  const ptFmt = (s: string) => (language === 'pt-ao' ? toAngolaPreAO90(s) : s);

  const salary = Math.max(0, Number(input.baseSalary) || 0);
  const divisor = input.dailyDivisor === 22 ? 22 : 30;
  const dailyRate = salary / divisor;
  const vacationDayRate = salary / 22;

  const seniorityFromDates =
    input.seniorityMode === 'datas'
      ? computeSeniorityFromDates(input.admissionDate, input.cessationDate)
      : null;

  const effectiveYears =
    seniorityFromDates && seniorityFromDates.valid
      ? seniorityFromDates.years
      : Math.max(0, Math.floor(Number(input.seniorityYears) || 0));
  const effectiveMonths =
    seniorityFromDates && seniorityFromDates.valid
      ? seniorityFromDates.months
      : Math.max(0, Math.min(11, Math.floor(Number(input.seniorityMonths) || 0)));
  const totalYearsDecimal = effectiveYears + effectiveMonths / 12;

  const daysWorked = Math.max(0, Math.min(30, Number(input.daysWorkedCurrentMonth) || 0));
  const missingNotice = input.indemnifyNoticePeriod
    ? Math.max(0, Number(input.missingNoticeDays) || 0)
    : 0;

  const prevVacDays = Math.max(0, Number(input.unusedVacationDaysPrevYear) || 0);
  const curVacMonths = Math.max(0, Math.min(12, Number(input.monthsWorkedCurrentYearVacation) || 0));
  const vacPrevPct = Math.max(0, Math.min(200, Number(input.vacationAllowancePrevYearPercent) || 0));
  const vacPrevMode: AllowancePaymentMode =
    input.vacationAllowancePrevYearMode === 'proportional' ? 'proportional' : 'integral';
  const vacPrevMonths = Math.max(
    0,
    Math.min(12, Number(input.vacationAllowancePrevYearMonths ?? 12) || 0)
  );

  const vacCurOwed = input.vacationAllowanceCurrentYearOwed ?? true;
  const vacCurMode: AllowancePaymentMode =
    input.vacationAllowanceCurrentYearMode === 'integral' ? 'integral' : 'proportional';
  const vacCurMonths = Math.max(
    0,
    Math.min(12, Number(input.vacationAllowanceCurrentYearMonths ?? curVacMonths) || 0)
  );
  const vacCurPct = Math.max(0, Math.min(200, Number(input.vacationAllowanceCurrentYearPercent) || 0));

  const xmasOwed = input.christmasAllowanceOwed ?? true;
  const xmasMode: AllowancePaymentMode =
    input.christmasAllowanceMode === 'integral' ? 'integral' : 'proportional';
  const xmasPct = Math.max(0, Math.min(200, Number(input.christmasAllowancePercent) || 0));
  const curXmasMonths = Math.max(0, Math.min(12, Number(input.monthsWorkedCurrentYearChristmas) || 0));

  const dayUnit = isEn ? 'days' : isFr ? 'jours' : isEs ? 'días' : 'dias';
  const monthUnit = isEn ? 'mo' : isFr ? 'mois' : isEs ? 'meses' : 'meses';

  const computeAllowance = (params: {
    owed: boolean;
    mode: AllowancePaymentMode;
    percent: number;
    months: number;
  }): { amount: number; memory: string } => {
    if (!params.owed) {
      return {
        amount: 0,
        memory: isEn
          ? 'Already paid = 0,00 Kz'
          : isFr
            ? 'Déjà payé = 0,00 Kz'
            : isEs
              ? 'Ya fue pagado = 0,00 Kz'
              : ptFmt('Já foi pago = 0,00 Kz'),
      };
    }
    const fullAllowance = salary * (params.percent / 100);
    if (params.mode === 'integral') {
      const modeTag = isEn ? 'Full' : isFr ? 'Intégral' : isEs ? 'Íntegro' : 'Integral';
      return {
        amount: fullAllowance,
        memory: `${formatKwanza(salary)} × ${params.percent}% (${modeTag}) = ${formatKwanza(fullAllowance)}`,
      };
    }
    const proportionalAmount = (fullAllowance / 12) * params.months;
    const modeTag = isEn ? 'Proportional' : isFr ? 'Prorata' : isEs ? 'Proporcional' : 'Proporcional';
    return {
      amount: proportionalAmount,
      memory:
        params.months > 0
          ? `(${formatKwanza(fullAllowance)} [${params.percent}%] ÷ 12) × ${params.months} ${monthUnit} (${modeTag}) = ${formatKwanza(proportionalAmount)}`
          : `0 ${monthUnit} (${modeTag}) = 0,00 Kz`,
    };
  };

  // 01. Salário do mês corrente
  const currentMonthAmount = dailyRate * daysWorked;
  const line1Memory = `${daysWorked} ${dayUnit} × ${formatKwanza(dailyRate)} (${formatKwanza(salary)} ÷ ${divisor}) = ${formatKwanza(currentMonthAmount)}`;

  // 02. Indemnização por falta de aviso prévio
  const noticeAmount = input.indemnifyNoticePeriod ? dailyRate * missingNotice : 0;
  const line2Memory = input.indemnifyNoticePeriod
    ? `${missingNotice} ${dayUnit} × ${formatKwanza(dailyRate)} = ${formatKwanza(noticeAmount)}`
    : isEn
      ? 'Notice period observed or not applicable = 0,00 Kz'
      : isFr
        ? 'Préavis respecté ou non applicable = 0,00 Kz'
        : isEs
          ? 'Preaviso cumplido o no aplicable = 0,00 Kz'
          : ptFmt('Aviso prévio cumprido ou não aplicável = 0,00 Kz');

  // 03. Mês de férias — Ano anterior (salário do mês em que o trabalhador vai de férias)
  const vacMonthPrevAmount = vacationDayRate * prevVacDays;
  const line3Memory =
    prevVacDays > 0
      ? `${prevVacDays} ${dayUnit} × ${formatKwanza(vacationDayRate)} (${formatKwanza(salary)} ÷ 22) = ${formatKwanza(vacMonthPrevAmount)}`
      : isEn
        ? 'No untaken prior-year vacation days = 0,00 Kz'
        : isFr
          ? 'Aucun jour de congé non pris (année préc.) = 0,00 Kz'
          : isEs
            ? 'Sin días de vacaciones vencidas del año anterior = 0,00 Kz'
            : ptFmt('Sem dias de férias vencidas do ano anterior = 0,00 Kz');

  // 04. Mês de férias — Ano corrente (proporcional)
  const vacMonthCurrAmount = (salary / 12) * curVacMonths;
  const line4Memory =
    curVacMonths > 0
      ? `(${formatKwanza(salary)} ÷ 12) × ${curVacMonths} ${monthUnit} = ${formatKwanza(vacMonthCurrAmount)}`
      : '0,00 Kz';

  // 05. Subsídio de férias — Ano anterior
  const vacAllowPrevCalc = computeAllowance({
    owed: Boolean(input.vacationAllowancePrevYearOwed),
    mode: vacPrevMode,
    percent: vacPrevPct,
    months: vacPrevMonths,
  });
  const vacAllowPrevAmount = vacAllowPrevCalc.amount;
  const line5Memory = vacAllowPrevCalc.memory;

  // 06. Subsídio de férias — Ano corrente
  const vacAllowCurrCalc = computeAllowance({
    owed: vacCurOwed,
    mode: vacCurMode,
    percent: vacCurPct,
    months: vacCurMonths,
  });
  const vacAllowCurrAmount = vacAllowCurrCalc.amount;
  const line6Memory = vacAllowCurrCalc.memory;

  // 07. Subsídio de Natal
  const xmasCalc = computeAllowance({
    owed: xmasOwed,
    mode: xmasMode,
    percent: xmasPct,
    months: curXmasMonths,
  });
  const xmasTotal = xmasCalc.amount;
  const line7Memory = xmasCalc.memory;

  // 08. Compensação Conforme Legislação Laboral Vigente
  const autoComp = computeAutoLgtCompensation({
    baseSalary: salary,
    contractType: input.contractType,
    cessationReason: input.cessationReason,
    companySize: input.companySize,
    years: effectiveYears,
    months: effectiveMonths,
    language,
  });

  const compAmount = input.manualCompensationEnabled
    ? Math.max(0, Number(input.manualCompensationAmount) || 0)
    : autoComp.amount;
  const line8Memory = input.manualCompensationEnabled
    ? `${isEn ? 'Manual adjustment applied' : isFr ? 'Ajustement manuel appliqué' : isEs ? 'Ajuste manual aplicado' : ptFmt('Ajuste manual aplicado')} = ${formatKwanza(compAmount)}`
    : autoComp.formula;

  const lines: SettlementLineItem[] = [
    {
      id: 'current_month_salary',
      number: '01',
      title: isEn
        ? 'Current Month Salary'
        : isFr
          ? 'Salaire du Mois en Cours'
          : isEs
            ? 'Salario del Mes en Curso'
            : ptFmt('Salário do Mês Corrente'),
      formulaMemory: line1Memory,
      legalNote: ptFmt('Remuneração devida pelos dias efectivamente trabalhados no mês da cessação (Conforme Legislação Laboral Vigente).'),
      amount: currentMonthAmount,
    },
    {
      id: 'notice_indemnity',
      number: '02',
      title: isEn
        ? 'Indemnity for Missing Notice Period'
        : isFr
          ? 'Indemnité Compensatrice de Préavis'
          : isEs
            ? 'Indemnización por Falta de Preaviso'
            : ptFmt('Indemnização por Falta de Aviso Prévio'),
      formulaMemory: line2Memory,
      legalNote: ptFmt('Devida quando o empregador não observa o aviso prévio legal aplicável (Conforme Legislação Laboral Vigente).'),
      amount: noticeAmount,
    },
    {
      id: 'vacation_month_prev_year',
      number: '03',
      title: isEn
        ? 'Vacation Month Salary — Prior Year'
        : isFr
          ? 'Mois de Congés — Année Précédente'
          : isEs
            ? 'Mes de Vacaciones — Año Anterior'
            : ptFmt('Mês de Férias — Ano Anterior'),
      formulaMemory: line3Memory,
      legalNote: ptFmt('Remuneração do período de férias vencidas e não gozadas do ano anterior (base 22 dias úteis, Conforme Legislação Laboral Vigente).'),
      amount: vacMonthPrevAmount,
    },
    {
      id: 'vacation_month_current_year',
      number: '04',
      title: isEn
        ? 'Vacation Month Salary — Current Year (Proportional)'
        : isFr
          ? 'Mois de Congés — Année en Cours (Prorata)'
          : isEs
            ? 'Mes de Vacaciones — Año en Curso (Proporcional)'
            : ptFmt('Mês de Férias — Ano Corrente (Proporcional)'),
      formulaMemory: line4Memory,
      legalNote: ptFmt('Remuneração proporcional do mês de férias referente aos meses trabalhados no ano da cessação (Conforme Legislação Laboral Vigente).'),
      amount: vacMonthCurrAmount,
    },
    {
      id: 'vacation_allowance_prev_year',
      number: '05',
      title: isEn
        ? 'Vacation Allowance — Prior Year'
        : isFr
          ? 'Prime de Congés — Année Précédente'
          : isEs
            ? 'Subsidio de Vacaciones — Año Anterior'
            : ptFmt('Subsídio de Férias — Ano Anterior'),
      formulaMemory: line5Memory,
      legalNote: ptFmt('Subsídio de férias vencido do ano anterior ainda em dívida (mínimo legal 50%, Conforme Legislação Laboral Vigente).'),
      amount: vacAllowPrevAmount,
    },
    {
      id: 'vacation_allowance_current_year',
      number: '06',
      title: isEn
        ? 'Vacation Allowance — Current Year'
        : isFr
          ? 'Prime de Congés — Année en Cours'
          : isEs
            ? 'Subsidio de Vacaciones — Año en Curso'
            : ptFmt('Subsídio de Férias — Ano Corrente'),
      formulaMemory: line6Memory,
      legalNote: ptFmt('Subsídio de férias referente ao ano da cessação, integral ou proporcional aos meses trabalhados (mínimo legal 50%, Conforme Legislação Laboral Vigente).'),
      amount: vacAllowCurrAmount,
    },
    {
      id: 'christmas_allowance',
      number: '07',
      title: isEn
        ? 'Christmas Allowance (Subsídio de Natal)'
        : isFr
          ? 'Prime de Noël (Subsídio de Natal)'
          : isEs
            ? 'Subsidio de Navidad'
            : ptFmt('Subsídio de Natal'),
      formulaMemory: line7Memory,
      legalNote: ptFmt('Mínimo obrigatório de 50% do salário base, proporcional aos meses trabalhados no ano da cessação (Conforme Legislação Laboral Vigente).'),
      amount: xmasTotal,
    },
    {
      id: 'lgt_compensation',
      number: '08',
      title: isEn
        ? 'Contract Termination Compensation (Conforme Legislação Laboral Vigente)'
        : isFr
          ? 'Compensation de Cessation de Contrat (Conforme Legislação Laboral Vigente)'
          : isEs
            ? 'Compensación por Cesación de Contrato (Conforme Legislação Laboral Vigente)'
            : ptFmt('Compensação por Cessação de Contrato (Conforme Legislação Laboral Vigente)'),
      formulaMemory: line8Memory,
      legalNote: ptFmt('Apurada por escalões de antiguidade, dimensão da empresa e motivo da cessação (Legislação Laboral Vigente).'),
      amount: compAmount,
    },
  ];

  // 09+. Outras compensações / Créditos laborais (múltiplas entradas)
  const validCredits = (input.otherCredits || [])
    .map((entry) => ({
      ...entry,
      safeAmount: Math.max(0, Number(entry.amount) || 0),
      cleanDesc: (entry.description || '').trim(),
    }))
    .filter((entry) => entry.safeAmount > 0 || entry.cleanDesc.length > 0);

  const otherCreditsTotal = validCredits.reduce((sum, e) => sum + e.safeAmount, 0);

  const defaultCreditTitle = isEn
    ? 'Other Compensation / Labour Credit'
    : isFr
      ? 'Autre Compensation / Crédit Salarial'
      : isEs
        ? 'Otra Compensación / Crédito Laboral'
        : ptFmt('Outra Compensação / Crédito Laboral');

  if (validCredits.length === 0) {
    lines.push({
      id: 'other_credits_empty',
      number: '09',
      title: isEn
        ? 'Other Compensations & Labour Credits'
        : isFr
          ? 'Autres Compensations / Crédits Salariaux'
          : isEs
            ? 'Otras Compensaciones / Créditos Laborales'
            : ptFmt('Outras Compensações / Créditos Laborais'),
      formulaMemory: isEn
        ? 'No additional credits entered'
        : isFr
          ? 'Aucun crédit supplémentaire saisi'
          : isEs
            ? 'Sin créditos adicionales'
            : ptFmt('Sem créditos adicionais inseridos'),
      legalNote: ptFmt('Horas extraordinárias em dívida, subsídios proporcionais, bónus ou outros créditos.'),
      amount: 0,
    });
  } else {
    validCredits.forEach((entry, idx) => {
      const seqNum = String(9 + idx).padStart(2, '0');
      lines.push({
        id: `other_credit_${entry.id}`,
        number: seqNum,
        title: entry.cleanDesc || `${defaultCreditTitle} #${idx + 1}`,
        formulaMemory: `${defaultCreditTitle}: ${formatKwanza(entry.safeAmount)}`,
        legalNote: ptFmt('Crédito laboral adicional incluído no acerto final.'),
        amount: entry.safeAmount,
      });
    });
  }

  const totalGross = lines.reduce((sum, item) => sum + item.amount, 0);

  return {
    dailyRate,
    effectiveYears,
    effectiveMonths,
    totalYearsDecimal,
    autoCompensationAmount: autoComp.amount,
    autoCompensationFormula: autoComp.formula,
    amounts: {
      currentMonthSalary: currentMonthAmount,
      noticeIndemnity: noticeAmount,
      vacationMonthPrevYear: vacMonthPrevAmount,
      vacationMonthCurrentYear: vacMonthCurrAmount,
      vacationAllowancePrevYear: vacAllowPrevAmount,
      vacationAllowanceCurrentYear: vacAllowCurrAmount,
      christmasAllowance: xmasTotal,
      lgtCompensation: compAmount,
      otherCreditsTotal,
    },
    lines,
    totalGross,
  };
}
