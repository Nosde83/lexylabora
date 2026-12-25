/**
 * Converts numeric values in Angolan Kwanzas (AOA / Kz) into Portuguese words ("por extenso")
 * for official HR documents such as Declaração de Serviço.
 */

const UNITS = [
  'Zero',
  'Um',
  'Dois',
  'Três',
  'Quatro',
  'Cinco',
  'Seis',
  'Sete',
  'Oito',
  'Nove',
];

const TEENS = [
  'Dez',
  'Onze',
  'Doze',
  'Treze',
  'Catorze',
  'Quinze',
  'Dezasseis',
  'Dezassete',
  'Dezoito',
  'Dezanove',
];

const TENS = [
  '',
  '',
  'Vinte',
  'Trinta',
  'Quarenta',
  'Cinquenta',
  'Sessenta',
  'Setenta',
  'Oitenta',
  'Noventa',
];

const HUNDREDS = [
  '',
  'Cento',
  'Duzentos',
  'Trezentos',
  'Quatrocentos',
  'Quinhentos',
  'Seiscentos',
  'Setecentos',
  'Oitocentos',
  'Novecentos',
];

function threeDigitsToWordsPt(n: number): string {
  const num = Math.floor(n);
  if (num <= 0) return '';
  if (num === 100) return 'Cem';

  const parts: string[] = [];
  const h = Math.floor(num / 100);
  const rem = num % 100;

  if (h > 0) parts.push(HUNDREDS[h]);

  if (rem > 0) {
    if (rem < 10) {
      parts.push(UNITS[rem]);
    } else if (rem < 20) {
      parts.push(TEENS[rem - 10]);
    } else {
      const t = Math.floor(rem / 10);
      const u = rem % 10;
      if (u === 0) {
        parts.push(TENS[t]);
      } else {
        parts.push(`${TENS[t]} e ${UNITS[u]}`);
      }
    }
  }

  return parts.join(' e ');
}

function joinPortugueseGroups(groups: Array<{ text: string; value: number }>): string {
  if (groups.length === 0) return 'Zero';
  if (groups.length === 1) return groups[0].text;

  // In Portuguese, use "e" before the last group if it is < 100 or an exact multiple of 100 (and not 0)
  let result = '';
  groups.forEach((g, idx) => {
    if (idx === 0) {
      result = g.text;
      return;
    }
    const isLast = idx === groups.length - 1;
    const remBelowThousand = g.value % 1000;
    const useConjunctionE =
      isLast &&
      remBelowThousand > 0 &&
      (remBelowThousand < 100 || remBelowThousand % 100 === 0);
    result += useConjunctionE ? ` e ${g.text}` : `, ${g.text}`;
  });
  return result;
}

export function integerToWordsPt(n: number): string {
  const clean = Math.floor(Math.abs(n));
  if (!Number.isFinite(clean)) return 'Zero';
  if (clean === 0) return 'Zero';

  const scales: Array<{ divisor: number; singular: string; plural: string }> = [
    { divisor: 1_000_000_000_000, singular: 'Bilião', plural: 'Biliões' },
    { divisor: 1_000_000_000, singular: 'Milhar de Milhões', plural: 'Milhares de Milhões' },
    { divisor: 1_000_000, singular: 'Milhão', plural: 'Milhões' },
    { divisor: 1_000, singular: 'Mil', plural: 'Mil' },
    { divisor: 1, singular: '', plural: '' },
  ];

  let remainder = clean;
  const groups: Array<{ text: string; value: number }> = [];

  for (const scale of scales) {
    const qty = Math.floor(remainder / scale.divisor);
    remainder = remainder % scale.divisor;
    if (qty <= 0) continue;

    if (scale.divisor === 1000) {
      const words = qty === 1 ? 'Mil' : `${threeDigitsToWordsPt(qty)} Mil`;
      groups.push({ text: words, value: qty });
    } else if (scale.divisor === 1) {
      groups.push({ text: threeDigitsToWordsPt(qty), value: qty });
    } else {
      const unitWord = qty === 1 ? scale.singular : scale.plural;
      groups.push({ text: `${threeDigitsToWordsPt(qty)} ${unitWord}`, value: qty });
    }
  }

  return joinPortugueseGroups(groups);
}

/**
 * Parses numeric amounts formatted in Portuguese/Angolan style ("250.000,50 Kz"),
 * US style ("250,000.50"), or plain numbers.
 */
export function parseFlexibleKzAmount(raw?: number | string | null): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  const trimmed = String(raw)
    .replace(/kz|aoa|kwanzas?/gi, '')
    .trim();
  if (!trimmed) return null;

  // Keep only digits, dots, commas, and spaces
  const cleaned = trimmed.replace(/[^\d.,\s]/g, '').replace(/\s+/g, '');
  if (!cleaned) return null;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let normalized = cleaned;
  if (hasComma && hasDot) {
    // Whichever appears last is the decimal separator
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = cleaned.split('.');
    // "250.000" -> thousands separator unless clearly 1-2 decimal digits on a single dot
    if (parts.length === 2 && parts[1].length <= 2 && parts[1].length > 0) {
      normalized = cleaned;
    } else {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function currencyToWordsKz(amount: number): string {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const roundedCents = Math.round(safe * 100);
  const intPart = Math.floor(roundedCents / 100);
  const centPart = roundedCents % 100;

  const intWords = integerToWordsPt(intPart);
  const needsDe =
    intPart >= 1_000_000 && intPart % 1_000_000 === 0;
  const currencyName = intPart === 1 ? 'Kwanza' : 'Kwanzas';
  const mainClause = `${intWords}${needsDe ? ' de' : ''} ${currencyName}`;

  if (centPart === 0) {
    return mainClause;
  }
  const centWords = integerToWordsPt(centPart);
  const centName = centPart === 1 ? 'Cêntimo' : 'Cêntimos';
  return `${mainClause} e ${centWords} ${centName}`;
}

export function formatSalaryNumericKz(amount: number): string {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const fixed = safe.toFixed(2);
  const [intStr, decStr] = fixed.split('.');
  const groupedInt = intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${groupedInt},${decStr} Kz`;
}

export function formatSalaryNumericAndWordsKz(
  raw?: number | string | null
): {
  amount: number | null;
  numeric: string;
  words: string;
  combined: string;
} {
  const parsed = parseFlexibleKzAmount(raw);
  if (parsed === null || parsed <= 0) {
    return {
      amount: null,
      numeric: '[Salário Base Kz]',
      words: '[Salário por extenso]',
      combined: '[Salário Base Kz] - ([Salário por extenso])',
    };
  }
  const numeric = formatSalaryNumericKz(parsed);
  const words = currencyToWordsKz(parsed);
  return {
    amount: parsed,
    numeric,
    words,
    combined: `${numeric} - (${words})`,
  };
}
