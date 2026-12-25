import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface NumericInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'
  > {
  /** Controlled numeric value (or empty string / null / undefined for string-backed / optional fields). */
  value: number | string | null | undefined;
  /** Called with parsed numeric value on every change (receives 0 or clamped fallback when cleared). */
  onValueChange?: (value: number) => void;
  /** Called with formatted string representation (or '' when cleared) for string-backed fields. */
  onStringChange?: (formattedOrEmpty: string, numericValue: number | null) => void;
  /** Minimum allowed value (applied to emitted numeric value and enforced on blur). */
  min?: number;
  /** Maximum allowed value (applied to emitted numeric value and enforced on blur). */
  max?: number;
  /** Whether decimal values are permitted (defaults to true). */
  allowDecimals?: boolean;
  /** Maximum decimal digits allowed when allowDecimals is true (defaults to 2). */
  maxDecimals?: number;
  /** Whether negative numbers are allowed (defaults to false). */
  allowNegative?: boolean;
  /** Whether to automatically insert thousand grouping separators '.' (defaults to true). */
  formatGrouping?: boolean;
  /** If true, an initial value of 0 renders as empty string (useful for optional fields). */
  emptyWhenZero?: boolean;
}

/**
 * Adds dot thousand-separators to an integer digit string:
 * "250000" -> "250.000", "1250000" -> "1.250.000"
 */
export function formatIntegerGrouping(digits: string): string {
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Formats a numeric value (or numeric string) into Angolan/Portuguese display format:
 * 250000 -> "250.000"
 * 250000.5 -> "250.000,5"
 */
export function formatNumberForInput(
  val: number | string | null | undefined,
  opts: {
    allowDecimals?: boolean;
    maxDecimals?: number;
    formatGrouping?: boolean;
    emptyWhenZero?: boolean;
  } = {}
): string {
  const {
    allowDecimals = true,
    maxDecimals = 2,
    formatGrouping = true,
    emptyWhenZero = false,
  } = opts;

  if (val === null || val === undefined || val === '') return '';

  let num: number;
  if (typeof val === 'number') {
    num = val;
  } else {
    const parsed = parseFormattedNumberString(val);
    if (parsed === null) return '';
    num = parsed;
  }

  if (!Number.isFinite(num)) return '';
  if (emptyWhenZero && num === 0) return '';

  const isNeg = num < 0;
  const absNum = Math.abs(num);

  let str: string;
  if (!allowDecimals) {
    str = String(Math.round(absNum));
  } else {
    // Avoid scientific notation and trailing float artifacts like 1.2000000000000002
    const fixed = Number(absNum.toFixed(maxDecimals));
    str = String(fixed);
  }

  const [rawInt, rawDec] = str.split('.');
  const formattedInt = formatGrouping ? formatIntegerGrouping(rawInt) : rawInt;
  const decPart = allowDecimals && rawDec !== undefined ? `,${rawDec.slice(0, maxDecimals)}` : '';
  return `${isNeg ? '-' : ''}${formattedInt}${decPart}`;
}

/**
 * Parses a user-entered string (with '.' or space thousand separators and ',' or '.' decimal)
 * into a finite number, or null if empty/invalid.
 */
export function parseFormattedNumberString(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isNeg = trimmed.startsWith('-');
  const cleaned = trimmed.replace(/[^0-9.,]/g, '');
  if (!cleaned) return null;

  let normalized: string;
  if (cleaned.includes(',')) {
    // Portuguese/Angolan format: '.' are thousands, ',' is decimal
    const parts = cleaned.split(',');
    const intPart = parts[0].replace(/\./g, '');
    const decPart = parts.slice(1).join('').replace(/\./g, '');
    normalized = decPart.length > 0 ? `${intPart || '0'}.${decPart}` : intPart || '0';
  } else if (cleaned.includes('.')) {
    const dotParts = cleaned.split('.');
    if (dotParts.length === 2 && dotParts[1].length > 0 && dotParts[1].length <= 2) {
      // Ambiguous single dot with 1-2 trailing digits (e.g. pasted "250000.50") -> decimal
      normalized = `${dotParts[0] || '0'}.${dotParts[1]}`;
    } else {
      // Dots are thousand separators (e.g. "250.000" or "1.250.000")
      normalized = cleaned.replace(/\./g, '');
    }
  } else {
    normalized = cleaned;
  }

  if (!normalized || normalized === '.') return null;
  const num = Number(`${isNeg ? '-' : ''}${normalized}`);
  return Number.isFinite(num) ? num : null;
}

function clampNumericValue(num: number, min?: number, max?: number): number {
  let out = num;
  if (typeof min === 'number' && Number.isFinite(min) && out < min) out = min;
  if (typeof max === 'number' && Number.isFinite(max) && out > max) out = max;
  return out;
}

function normalizeAndFormatLiveInput(
  rawInput: string,
  prevFormatted: string,
  opts: {
    allowDecimals: boolean;
    maxDecimals: number;
    allowNegative: boolean;
    formatGrouping: boolean;
  }
): {
  formatted: string;
  numeric: number | null;
} {
  const { allowDecimals, maxDecimals, allowNegative, formatGrouping } = opts;

  if (!rawInput.trim()) {
    return { formatted: '', numeric: null };
  }

  let working = rawInput;
  const isNeg = allowNegative && working.trimStart().startsWith('-');

  // If user typed a trailing '.' on a decimal-enabled input (e.g. numpad decimal key),
  // convert that newly-typed trailing '.' into ',' so decimal entry works with both ',' and '.'.
  if (
    allowDecimals &&
    !working.includes(',') &&
    working.endsWith('.') &&
    working.length === prevFormatted.length + 1
  ) {
    working = `${working.slice(0, -1)},`;
  } else if (allowDecimals && !working.includes(',')) {
    // Also support pasting standard decimal notation like "12500.50" or "0.5"
    const onlyNumChars = working.replace(/[^0-9.]/g, '');
    const dotParts = onlyNumChars.split('.');
    if (
      dotParts.length === 2 &&
      dotParts[1].length >= 1 &&
      dotParts[1].length <= Math.max(2, maxDecimals) &&
      dotParts[1].length !== 3 &&
      rawInput.length > prevFormatted.length + 1
    ) {
      working = `${isNeg ? '-' : ''}${dotParts[0]},${dotParts[1]}`;
    }
  }

  const hasComma = allowDecimals && working.includes(',');
  let intDigits = '';
  let decDigits = '';

  if (hasComma) {
    const firstCommaIdx = working.indexOf(',');
    intDigits = working.slice(0, firstCommaIdx).replace(/\D/g, '');
    decDigits = working
      .slice(firstCommaIdx + 1)
      .replace(/\D/g, '')
      .slice(0, maxDecimals);
  } else {
    intDigits = working.replace(/\D/g, '');
  }

  if (!intDigits && !hasComma) {
    return {
      formatted: isNeg ? '-' : '',
      numeric: null,
    };
  }

  // Strip unnecessary leading zeros (e.g., typing "5" after "0" yields "5", not "05"),
  // while preserving a single "0" when the value is genuinely zero or "0,..."
  if (intDigits.length > 1) {
    intDigits = intDigits.replace(/^0+/, '') || '0';
  } else if (!intDigits && hasComma) {
    intDigits = '0';
  }

  const formattedInt = formatGrouping ? formatIntegerGrouping(intDigits) : intDigits;
  const formatted = `${isNeg ? '-' : ''}${formattedInt}${hasComma ? `,${decDigits}` : ''}`;

  const parsedStr = `${isNeg ? '-' : ''}${intDigits || '0'}${decDigits ? `.${decDigits}` : ''}`;
  const parsed = Number(parsedStr);

  return {
    formatted,
    numeric: Number.isFinite(parsed) ? parsed : null,
  };
}

/**
 * Count significant (non-grouping-dot) characters before `caretPos`.
 */
function countSignificantBefore(text: string, caretPos: number, formatGrouping: boolean): number {
  let count = 0;
  const limit = Math.min(caretPos, text.length);
  for (let i = 0; i < limit; i++) {
    const ch = text[i];
    if (formatGrouping && ch === '.') continue;
    if ((ch >= '0' && ch <= '9') || ch === ',' || ch === '-') {
      count += 1;
    }
  }
  return count;
}

/**
 * Find the caret index in `formatted` right after `sigCount` significant characters.
 */
function findCaretAfterSignificant(
  formatted: string,
  sigCount: number,
  formatGrouping: boolean
): number {
  if (sigCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    const ch = formatted[i];
    if (formatGrouping && ch === '.') continue;
    if ((ch >= '0' && ch <= '9') || ch === ',' || ch === '-') {
      seen += 1;
      if (seen === sigCount) {
        return i + 1;
      }
    }
  }
  return formatted.length;
}

/**
 * Universal numeric input across LexLabora:
 * - Allows deleting all digits including "0" down to an empty field without snapping back to "0".
 * - Automatically inserts thousand grouping separators (".") while typing (e.g. 250.000 or 1.250.000,50).
 * - Preserves cursor position across re-formatting and handles Backspace seamlessly across "." separators.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onValueChange,
  onStringChange,
  min,
  max,
  allowDecimals = true,
  maxDecimals = 2,
  allowNegative = false,
  formatGrouping = true,
  emptyWhenZero = false,
  onFocus,
  onBlur,
  onKeyDown,
  placeholder,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isFocusedRef = useRef(false);
  const lastEmittedRef = useRef<number | string | null | undefined>(value);
  const pendingCaretRef = useRef<number | null>(null);
  const userClearedToEmptyRef = useRef(false);

  const [displayText, setDisplayText] = useState<string>(() =>
    formatNumberForInput(value, {
      allowDecimals,
      maxDecimals,
      formatGrouping,
      emptyWhenZero,
    })
  );

  // Sync external prop changes (e.g., loading an employee, clicking Reset, syncing fields)
  useEffect(() => {
    if (Object.is(value, lastEmittedRef.current)) {
      return;
    }
    lastEmittedRef.current = value;
    userClearedToEmptyRef.current = false;
    setDisplayText(
      formatNumberForInput(value, {
        allowDecimals,
        maxDecimals,
        formatGrouping,
        emptyWhenZero,
      })
    );
  }, [value, allowDecimals, maxDecimals, formatGrouping, emptyWhenZero]);

  // Restore exact caret position after live grouping formatting
  useLayoutEffect(() => {
    if (pendingCaretRef.current !== null && inputRef.current && isFocusedRef.current) {
      const pos = Math.min(pendingCaretRef.current, displayText.length);
      try {
        inputRef.current.setSelectionRange(pos, pos);
      } catch {
        // ignore if input doesn't support selectionRange
      }
      pendingCaretRef.current = null;
    }
  }, [displayText]);

  const emitChange = (formatted: string, numeric: number | null) => {
    if (numeric === null) {
      userClearedToEmptyRef.current = true;
      const fallback = clampNumericValue(0, min, max);
      if (onValueChange) {
        lastEmittedRef.current = fallback;
        onValueChange(fallback);
      }
      if (onStringChange) {
        lastEmittedRef.current = '';
        onStringChange('', null);
      }
      return;
    }

    userClearedToEmptyRef.current = false;
    const clamped = clampNumericValue(numeric, min, max);
    if (onValueChange) {
      lastEmittedRef.current = clamped;
      onValueChange(clamped);
    }
    if (onStringChange) {
      lastEmittedRef.current = formatted;
      onStringChange(formatted, clamped);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;

    // Seamless Backspace when cursor sits immediately after a grouping separator "."
    if (formatGrouping && e.key === 'Backspace' && inputRef.current) {
      const el = inputRef.current;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (start === end && start >= 2 && displayText[start - 1] === '.') {
        e.preventDefault();
        // Delete the digit immediately before the dot
        const nextRaw = displayText.slice(0, start - 2) + displayText.slice(start);
        const sigBefore = Math.max(0, countSignificantBefore(displayText, start, true) - 1);
        const { formatted, numeric } = normalizeAndFormatLiveInput(nextRaw, displayText, {
          allowDecimals,
          maxDecimals,
          allowNegative,
          formatGrouping,
        });
        pendingCaretRef.current = findCaretAfterSignificant(formatted, sigBefore, formatGrouping);
        setDisplayText(formatted);
        emitChange(formatted, numeric);
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caret = e.target.selectionStart ?? raw.length;

    // Detect if user typed a digit after a lone "0" so caret moves cleanly past the new digit
    const replacedLeadingZero =
      displayText === '0' &&
      raw.length === 2 &&
      raw.startsWith('0') &&
      raw[1] >= '0' &&
      raw[1] <= '9';

    // Detect trailing '.' converted into ',' on decimal-enabled inputs
    const convertedTrailingDotToComma =
      allowDecimals &&
      !raw.includes(',') &&
      raw.endsWith('.') &&
      raw.length === displayText.length + 1;

    let sigBefore = countSignificantBefore(raw, caret, formatGrouping);
    if (replacedLeadingZero && sigBefore > 1) {
      sigBefore = 1;
    }
    if (convertedTrailingDotToComma && caret === raw.length) {
      sigBefore += 1;
    }

    const { formatted, numeric } = normalizeAndFormatLiveInput(raw, displayText, {
      allowDecimals,
      maxDecimals,
      allowNegative,
      formatGrouping,
    });

    pendingCaretRef.current = findCaretAfterSignificant(formatted, sigBefore, formatGrouping);
    setDisplayText(formatted);
    emitChange(formatted, numeric);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = true;
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = false;

    const trimmed = displayText.trim();
    if (!trimmed || trimmed === '-') {
      // Allow the field to remain visually empty when cleared (unless min > 0 mandates a floor)
      if (typeof min === 'number' && min > 0 && !onStringChange) {
        const minFormatted = formatNumberForInput(min, {
          allowDecimals,
          maxDecimals,
          formatGrouping,
          emptyWhenZero: false,
        });
        setDisplayText(minFormatted);
        lastEmittedRef.current = min;
        onValueChange?.(min);
      } else {
        setDisplayText('');
      }
      onBlur?.(e);
      return;
    }

    const parsed = parseFormattedNumberString(trimmed);
    if (parsed !== null) {
      const clamped = clampNumericValue(parsed, min, max);
      const cleanFormatted = formatNumberForInput(clamped, {
        allowDecimals,
        maxDecimals,
        formatGrouping,
        emptyWhenZero: emptyWhenZero && clamped === 0,
      });
      setDisplayText(cleanFormatted);
      if (onValueChange) {
        lastEmittedRef.current = clamped;
        onValueChange(clamped);
      }
      if (onStringChange) {
        lastEmittedRef.current = cleanFormatted;
        onStringChange(cleanFormatted, clamped);
      }
    }

    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      type="text"
      inputMode={allowDecimals ? 'decimal' : 'numeric'}
      value={displayText}
      placeholder={placeholder ?? '0'}
      onKeyDown={handleKeyDown}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
    />
  );
};
