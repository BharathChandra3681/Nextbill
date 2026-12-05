/**
 * Money helpers. Amounts are integers in minor units (paise / cents), always safe integers.
 * Anything that multiplies or divides goes through decimal.js and is rounded half-up.
 */
import DecimalBase from 'decimal.js';

/** Isolated Decimal constructor: 40 significant digits, ROUND_HALF_UP (away from zero on .5). */
export const Decimal = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_UP });
export type Decimal = DecimalBase;

export type CurrencyInfo = {
  code: string;
  symbol: string;
  minorDigits: number;
  wordsMajor?: string;
  wordsMinor?: string;
};

export const INR: CurrencyInfo = {
  code: 'INR',
  symbol: '₹',
  minorDigits: 2,
  wordsMajor: 'Rupees',
  wordsMinor: 'Paise',
};
export const USD: CurrencyInfo = {
  code: 'USD',
  symbol: '$',
  minorDigits: 2,
  wordsMajor: 'US Dollars',
  wordsMinor: 'Cents',
};
export const EUR: CurrencyInfo = {
  code: 'EUR',
  symbol: '€',
  minorDigits: 2,
  wordsMajor: 'Euros',
  wordsMinor: 'Cents',
};
export const GBP: CurrencyInfo = {
  code: 'GBP',
  symbol: '£',
  minorDigits: 2,
  wordsMajor: 'Pounds Sterling',
  wordsMinor: 'Pence',
};
export const KNOWN_CURRENCIES: Record<string, CurrencyInfo> = {
  INR,
  USD,
  EUR,
  GBP,
  CHF: { code: 'CHF', symbol: 'CHF ', minorDigits: 2, wordsMajor: 'Swiss Francs', wordsMinor: 'Rappen' },
  SEK: { code: 'SEK', symbol: 'SEK ', minorDigits: 2, wordsMajor: 'Swedish Kronor', wordsMinor: 'Öre' },
  NOK: { code: 'NOK', symbol: 'NOK ', minorDigits: 2, wordsMajor: 'Norwegian Kroner', wordsMinor: 'Øre' },
  DKK: { code: 'DKK', symbol: 'DKK ', minorDigits: 2, wordsMajor: 'Danish Kroner', wordsMinor: 'Øre' },
  PLN: { code: 'PLN', symbol: 'PLN ', minorDigits: 2, wordsMajor: 'Polish Zloty', wordsMinor: 'Groszy' },
  CZK: { code: 'CZK', symbol: 'CZK ', minorDigits: 2, wordsMajor: 'Czech Koruna', wordsMinor: 'Haléřů' },
};

export function assertMinor(n: number): number {
  if (!Number.isSafeInteger(n)) throw new Error(`Not a whole minor-unit amount: ${n}`);
  return n;
}

/** Rounds a Decimal (in minor units) half-up to a whole minor-unit integer. */
export function roundMinor(d: DecimalBase.Value): number {
  return assertMinor(new Decimal(d).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber());
}

/** quantity (decimal string) × rate (minor) → exact Decimal in minor units, not yet rounded. */
export function mulQty(
  quantity: string | number | null | undefined,
  rateMinor: number | null | undefined,
): DecimalBase {
  if (quantity === null || quantity === undefined || quantity === '' || !rateMinor) return new Decimal(0);
  return new Decimal(quantity).mul(rateMinor);
}

/** Parses user input like "1,06,250.5" or "7560" into minor units. Returns null when not a number. */
export function parseMoney(input: string | null | undefined, minorDigits = 2): number | null {
  if (input === null || input === undefined) return null;
  const cleaned = input.replace(/[,\s₹$€]/g, '').trim();
  if (cleaned === '' || !/^-?\d*(\.\d*)?$/.test(cleaned) || cleaned === '.' || cleaned === '-') return null;
  return roundMinor(new Decimal(cleaned).mul(new Decimal(10).pow(minorDigits)));
}

/** Minor units → plain decimal string "1062.50" (no grouping), for inputs. */
export function minorToDecimalString(minor: number, minorDigits = 2): string {
  return new Decimal(minor).div(new Decimal(10).pow(minorDigits)).toFixed(minorDigits);
}

/** Groups digits: Indian (12,34,567) for INR, international (1,234,567) otherwise. */
export function groupDigits(intPart: string, indian: boolean): string {
  if (!indian || intPart.length <= 3) return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const last3 = intPart.slice(-3);
  const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/** Formats minor units: ₹1,06,250.00 · $7,560.00 · €1,200.00. */
export function formatMoney(
  minor: number,
  currency: CurrencyInfo = INR,
  opts: { symbol?: boolean; code?: boolean } = {},
): string {
  const { symbol = true, code = false } = opts;
  const negative = minor < 0;
  const fixed = minorToDecimalString(Math.abs(minor), currency.minorDigits);
  const [intPart = '0', frac] = fixed.split('.');
  const grouped = groupDigits(intPart, currency.code === 'INR');
  const num = frac ? `${grouped}.${frac}` : grouped;
  const prefix = symbol ? currency.symbol : '';
  const suffix = code ? ` ${currency.code}` : '';
  return `${negative ? '-' : ''}${prefix}${num}${suffix}`;
}

/** Formats a plain number (quantity, hours) with up to 2 decimals and no trailing zeros. */
export function formatQty(q: string | number | null | undefined): string {
  if (q === null || q === undefined || q === '') return '';
  const d = new Decimal(q);
  return d.toDecimalPlaces(2).toString();
}

/** Converts an amount to INR minor units: round(amount × exchangeRate), adjusting for minor digits. */
export function toInrMinor(minor: number, exchangeRate: string | null | undefined, fromDigits = 2): number {
  if (!exchangeRate) return 0;
  return roundMinor(new Decimal(minor).mul(exchangeRate).mul(new Decimal(10).pow(2 - fromDigits)));
}
