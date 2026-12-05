import { describe, expect, it } from 'vitest';
import { COUNTRIES, countryGroups, countryName, currencyForCountry } from './constants';
import { formatMoney, KNOWN_CURRENCIES } from './money';
import { amountInWords as words } from './words';

describe('countries', () => {
  it('lists every country with English names, Europe first', () => {
    expect(COUNTRIES.length).toBeGreaterThan(240);
    expect(countryName('NL')).toBe('Netherlands');
    expect(countryName('DE')).toBe('Germany');
    const [europe, rest] = countryGroups();
    expect(europe!.label).toBe('Europe');
    expect(europe!.countries.map((c) => c.code)).toEqual(
      expect.arrayContaining(['NL', 'DE', 'FR', 'GB', 'CH', 'IE', 'BE']),
    );
    expect(rest!.countries.some((c) => c.code === 'IN')).toBe(false);
    expect(rest!.countries.some((c) => c.code === 'US')).toBe(true);
  });

  it('picks the usual billing currency for a country', () => {
    expect(currencyForCountry('NL')).toBe('EUR');
    expect(currencyForCountry('DE')).toBe('EUR');
    expect(currencyForCountry('GB')).toBe('GBP');
    expect(currencyForCountry('CH')).toBe('CHF');
    expect(currencyForCountry('SE')).toBe('SEK');
    expect(currencyForCountry('US')).toBe('USD');
    expect(currencyForCountry('AE')).toBe('USD');
  });

  it('formats and spells European currencies', () => {
    expect(formatMoney(123456, KNOWN_CURRENCIES.GBP!)).toBe('£1,234.56');
    expect(words(100050, KNOWN_CURRENCIES.CHF!)).toBe('Swiss Francs One Thousand and Fifty Rappen Only');
  });
});
