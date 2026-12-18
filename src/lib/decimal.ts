// Exact fixed-point decimal helpers (4 decimal places) backed by BigInt.
// Avoids binary IEEE-754 floating-point drift for financial amounts.

export const AMOUNT_SCALE = 4;
const SCALE_FACTOR = 10_000n;
// Matches PostgreSQL numeric(18, 4): up to 14 integer digits and up to 4 fraction digits.
export const MAX_AMOUNT_SCALED = 99_999_999_999_999_9999n;
const STRICT_DECIMAL_REGEX = /^\d{1,14}(?:\.\d{1,4})?$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function parsePositiveDecimalToScaled(raw: string): bigint | null {
  const cleaned = raw.trim();
  if (!cleaned || !STRICT_DECIMAL_REGEX.test(cleaned)) {
    return null;
  }

  const [intPart = '0', fracPart = ''] = cleaned.split('.');
  const paddedFrac = fracPart.padEnd(AMOUNT_SCALE, '0');
  const scaled = BigInt(intPart) * SCALE_FACTOR + BigInt(paddedFrac);

  if (scaled <= 0n || scaled > MAX_AMOUNT_SCALED) {
    return null;
  }
  return scaled;
}

export function normalizePositiveDecimal(raw: string): string | null {
  const scaled = parsePositiveDecimalToScaled(raw);
  if (scaled === null) return null;
  return formatScaledToDbDecimal(scaled);
}

export function formatScaledToDbDecimal(scaled: bigint): string {
  const isNegative = scaled < 0n;
  const abs = isNegative ? -scaled : scaled;
  const intPart = abs / SCALE_FACTOR;
  const fracPart = (abs % SCALE_FACTOR).toString().padStart(AMOUNT_SCALE, '0');
  return `${isNegative ? '-' : ''}${intPart.toString()}.${fracPart}`;
}

export function formatDecimalForDisplay(raw: string, minDecimals = 2): string {
  const cleaned = raw.trim();
  if (!/^-?\d+(?:\.\d{1,4})?$/.test(cleaned)) {
    return raw;
  }
  const isNegative = cleaned.startsWith('-');
  const unsigned = isNegative ? cleaned.slice(1) : cleaned;
  const [intPart = '0', fracRaw = ''] = unsigned.split('.');
  const padded = fracRaw.padEnd(AMOUNT_SCALE, '0');
  // Preserve non-zero 3rd/4th decimal digits; otherwise show minDecimals (default 2).
  let trimmedFrac = padded;
  while (trimmedFrac.length > minDecimals && trimmedFrac.endsWith('0')) {
    trimmedFrac = trimmedFrac.slice(0, -1);
  }
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${isNegative ? '-' : ''}${groupedInt}.${trimmedFrac}`;
}

export function sumDecimalStrings(values: string[]): string {
  let total = 0n;
  for (const val of values) {
    const cleaned = val.trim();
    if (!/^-?\d+(?:\.\d{1,4})?$/.test(cleaned)) {
      throw new Error(`Invalid decimal string encountered: ${val}`);
    }
    const isNegative = cleaned.startsWith('-');
    const unsigned = isNegative ? cleaned.slice(1) : cleaned;
    const [intPart = '0', fracPart = ''] = unsigned.split('.');
    const padded = fracPart.padEnd(AMOUNT_SCALE, '0');
    const scaled = BigInt(intPart) * SCALE_FACTOR + BigInt(padded);
    total += isNegative ? -scaled : scaled;
  }
  return formatScaledToDbDecimal(total);
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate) || !Number.isInteger(days)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  const yy = dt.getUTCFullYear().toString().padStart(4, '0');
  const mm = (dt.getUTCMonth() + 1).toString().padStart(2, '0');
  const dd = dt.getUTCDate().toString().padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const yy = now.getUTCFullYear().toString().padStart(4, '0');
  const mm = (now.getUTCMonth() + 1).toString().padStart(2, '0');
  const dd = now.getUTCDate().toString().padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}
