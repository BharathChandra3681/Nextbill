import { formatMoney, KNOWN_CURRENCIES, type CurrencyInfo } from '@billing/shared';
import { useCurrencies } from './queries';

export function useCurrencyInfo() {
  const { data } = useCurrencies();
  return (code: string): CurrencyInfo => {
    const c = data?.find((x) => x.code === code);
    return c
      ? {
          code: c.code,
          symbol: c.symbol,
          minorDigits: c.minorDigits,
          wordsMajor: c.wordsMajor,
          wordsMinor: c.wordsMinor,
        }
      : (KNOWN_CURRENCIES[code] ?? { code, symbol: code + ' ', minorDigits: 2 });
  };
}

export function fmt(minor: number | null | undefined, cur: CurrencyInfo | string) {
  if (minor === null || minor === undefined) return '';
  const info =
    typeof cur === 'string'
      ? (KNOWN_CURRENCIES[cur] ?? { code: cur, symbol: cur + ' ', minorDigits: 2 })
      : cur;
  return formatMoney(minor, info);
}
