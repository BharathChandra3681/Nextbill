/** Amount in words: Indian system (lakh/crore) for INR, international (million/billion) for others. */
import type { CurrencyInfo } from './money';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below100(n: number): string {
  if (n < 20) return ONES[n]!;
  const t = TENS[Math.floor(n / 10)]!;
  return n % 10 ? `${t} ${ONES[n % 10]}` : t;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ');
}

/** 1,23,45,678 → "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight" */
export function indianWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`Cannot spell ${n}`);
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  let rest = n % 10_000_000;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  const lakh = Math.floor(rest / 100_000);
  rest %= 100_000;
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  const thousand = Math.floor(rest / 1000);
  rest %= 1000;
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/** 7560 → "Seven Thousand Five Hundred Sixty" */
export function internationalWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`Cannot spell ${n}`);
  if (n === 0) return 'Zero';
  const scales: Array<[number, string]> = [
    [1e15, 'Quadrillion'],
    [1e12, 'Trillion'],
    [1e9, 'Billion'],
    [1e6, 'Million'],
    [1e3, 'Thousand'],
  ];
  const parts: string[] = [];
  let rest = n;
  for (const [value, name] of scales) {
    const q = Math.floor(rest / value);
    if (q) {
      parts.push(`${below1000(q)} ${name}`);
      rest -= q * value;
    }
  }
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/**
 * INR: "Rupees One Lakh Twenty Thousand Five Hundred and Fifty Paise Only"
 * USD: "US Dollars Seven Thousand Five Hundred Sixty and Twenty Cents Only"
 */
export function amountInWords(minor: number, currency: CurrencyInfo): string {
  if (!Number.isSafeInteger(minor)) throw new Error(`Not a minor-unit amount: ${minor}`);
  const negative = minor < 0;
  const abs = Math.abs(minor);
  const factor = 10 ** currency.minorDigits;
  const major = Math.floor(abs / factor);
  const fraction = abs % factor;
  const indian = currency.code === 'INR';
  const spell = indian ? indianWords : internationalWords;
  const majorWord = currency.wordsMajor ?? currency.code;
  const minorWord = currency.wordsMinor ?? '';
  let text = `${majorWord} ${spell(major)}`;
  if (fraction) text += ` and ${spell(fraction)} ${minorWord}`.trimEnd();
  return `${negative ? 'Minus ' : ''}${text} Only`;
}
