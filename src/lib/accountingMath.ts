// Exact BigInt-based double-entry accounting math engine.
// Supports numeric(18, 4) amounts, numeric(18, 8) FX rates,
// currency-specific precision, and configurable rounding modes.

export type RoundingMode = 'half_up' | 'half_even' | 'down';

export const AMOUNT_DECIMALS = 4;
export const AMOUNT_SCALE = 10_000n; // 10^4
export const RATE_DECIMALS = 8;
export const RATE_SCALE = 100_000_000n; // 10^8

export const MAX_AMOUNT_SCALED = 99_999_999_999_999_9999n; // numeric(18,4)
export const MAX_RATE_SCALED = 9_999_999_999_9999_9999n; // numeric(18,8)

const UNSIGNED_DECIMAL_RE = /^\d{1,14}(?:\.\d{1,4})?$/;
const SIGNED_DECIMAL_RE = /^-?\d{1,14}(?:\.\d{1,4})?$/;
const RATE_RE = /^\d{1,10}(?:\.\d{1,8})?$/;

export const CURRENCY_PRECISION: Record<string, number> = {
  SAR: 2,
  AED: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  EGP: 2,
  QAR: 2,
  JOD: 3,
  KWD: 3,
  BHD: 3,
  OMR: 3,
};

export function getCurrencyPrecision(currency: string): number {
  const code = currency.trim().toUpperCase();
  return CURRENCY_PRECISION[code] ?? 2;
}

export function parseNonNegativeAmount(raw: string): bigint | null {
  const cleaned = raw.trim();
  if (!cleaned || !UNSIGNED_DECIMAL_RE.test(cleaned)) return null;
  const [intPart = '0', fracPart = ''] = cleaned.split('.');
  const scaled = BigInt(intPart) * AMOUNT_SCALE + BigInt(fracPart.padEnd(AMOUNT_DECIMALS, '0'));
  if (scaled < 0n || scaled > MAX_AMOUNT_SCALED) return null;
  return scaled;
}

export function parsePositiveAmount(raw: string): bigint | null {
  const scaled = parseNonNegativeAmount(raw);
  if (scaled === null || scaled <= 0n) return null;
  return scaled;
}

export function parseSignedAmount(raw: string): bigint | null {
  const cleaned = raw.trim();
  if (!cleaned || !SIGNED_DECIMAL_RE.test(cleaned)) return null;
  const neg = cleaned.startsWith('-');
  const unsigned = neg ? cleaned.slice(1) : cleaned;
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  const scaled = BigInt(intPart) * AMOUNT_SCALE + BigInt(fracPart.padEnd(AMOUNT_DECIMALS, '0'));
  if (scaled > MAX_AMOUNT_SCALED) return null;
  return neg ? -scaled : scaled;
}

export function parseExchangeRate(raw: string): bigint | null {
  const cleaned = raw.trim();
  if (!cleaned || !RATE_RE.test(cleaned)) return null;
  const [intPart = '0', fracPart = ''] = cleaned.split('.');
  const scaled = BigInt(intPart) * RATE_SCALE + BigInt(fracPart.padEnd(RATE_DECIMALS, '0'));
  if (scaled <= 0n || scaled > MAX_RATE_SCALED) return null;
  return scaled;
}

export function scaledToAmountString(scaled: bigint): string {
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const intPart = abs / AMOUNT_SCALE;
  const fracPart = (abs % AMOUNT_SCALE).toString().padStart(AMOUNT_DECIMALS, '0');
  return `${neg ? '-' : ''}${intPart.toString()}.${fracPart}`;
}

export function scaledToRateString(scaled: bigint): string {
  const intPart = scaled / RATE_SCALE;
  const fracPart = (scaled % RATE_SCALE).toString().padStart(RATE_DECIMALS, '0');
  return `${intPart.toString()}.${fracPart}`;
}

export function roundDiv(numerator: bigint, divisor: bigint, mode: RoundingMode = 'half_up'): bigint {
  if (divisor === 0n) throw new Error('Division by zero in accounting math.');
  const neg = (numerator < 0n) !== (divisor < 0n);
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDiv = divisor < 0n ? -divisor : divisor;
  const q = absNum / absDiv;
  const r = absNum % absDiv;

  let rounded = q;
  if (r > 0n && mode !== 'down') {
    const twiceR = r * 2n;
    if (twiceR > absDiv) {
      rounded = q + 1n;
    } else if (twiceR === absDiv) {
      if (mode === 'half_up') {
        rounded = q + 1n;
      } else if (mode === 'half_even' && q % 2n === 1n) {
        rounded = q + 1n;
      }
    }
  }
  return neg ? -rounded : rounded;
}

export function roundScaledAmountToCurrency(
  amountScaled: bigint,
  currency: string,
  mode: RoundingMode = 'half_up',
): bigint {
  const precision = getCurrencyPrecision(currency);
  const dropDigits = AMOUNT_DECIMALS - precision;
  if (dropDigits <= 0) return amountScaled;
  const step = 10n ** BigInt(dropDigits);
  return roundDiv(amountScaled, step, mode) * step;
}

/**
 * Multiply a transaction-currency amount (scale 10^4) by an FX rate (scale 10^8)
 * to obtain the exact company base-currency amount (scale 10^4) rounded to
 * the target base currency's decimal precision.
 */
export function convertAmountToBase(
  amountCurrencyScaled: bigint,
  exchangeRateScaled: bigint,
  baseCurrency: string,
  mode: RoundingMode = 'half_up',
): bigint {
  const rawBaseScaled = roundDiv(amountCurrencyScaled * exchangeRateScaled, RATE_SCALE, mode);
  return roundScaledAmountToCurrency(rawBaseScaled, baseCurrency, mode);
}

export function formatMoneyDisplay(raw: string, currency?: string): string {
  const scaled = parseSignedAmount(raw);
  if (scaled === null) return raw;
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const intPart = (abs / AMOUNT_SCALE).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fullFrac = (abs % AMOUNT_SCALE).toString().padStart(AMOUNT_DECIMALS, '0');
  const minDec = currency ? getCurrencyPrecision(currency) : 2;
  let frac = fullFrac;
  while (frac.length > minDec && frac.endsWith('0')) {
    frac = frac.slice(0, -1);
  }
  return `${neg ? '-' : ''}${intPart}.${frac}`;
}

export function sumAmountsScaled(values: string[]): bigint {
  let total = 0n;
  for (const val of values) {
    const parsed = parseSignedAmount(val);
    if (parsed === null) {
      throw new Error(`Invalid accounting decimal value: ${val}`);
    }
    total += parsed;
  }
  return total;
}

export function compareAmounts(a: string, b: string): number {
  const sa = parseSignedAmount(a);
  const sb = parseSignedAmount(b);
  if (sa === null || sb === null) throw new Error('Invalid decimal comparison.');
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}
