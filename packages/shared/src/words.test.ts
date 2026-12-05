import { describe, expect, it } from 'vitest';
import { amountInWords, indianWords, internationalWords } from './words';
import { INR, USD, EUR } from './money';

describe('amount in words', () => {
  it('spells INR in the Indian system', () => {
    expect(amountInWords(0, INR)).toBe('Rupees Zero Only');
    expect(amountInWords(100, INR)).toBe('Rupees One Only');
    expect(amountInWords(9999, INR)).toBe('Rupees Ninety Nine and Ninety Nine Paise Only');
    expect(amountInWords(10000000, INR)).toBe('Rupees One Lakh Only');
    expect(amountInWords(1234567890, INR)).toBe(
      'Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight and Ninety Paise Only',
    );
    expect(amountInWords(11800000, INR)).toBe('Rupees One Lakh Eighteen Thousand Only');
    expect(amountInWords(12050050, INR)).toBe(
      'Rupees One Lakh Twenty Thousand Five Hundred and Fifty Paise Only',
    );
  });

  it('spells other currencies internationally with their currency words', () => {
    expect(amountInWords(756020, USD)).toBe(
      'US Dollars Seven Thousand Five Hundred Sixty and Twenty Cents Only',
    );
    expect(amountInWords(120000, EUR)).toBe('Euros One Thousand Two Hundred Only');
    expect(amountInWords(123456789, USD)).toBe(
      'US Dollars One Million Two Hundred Thirty Four Thousand Five Hundred Sixty Seven and Eighty Nine Cents Only',
    );
  });

  it('handles the building blocks', () => {
    expect(indianWords(1)).toBe('One');
    expect(indianWords(19)).toBe('Nineteen');
    expect(indianWords(100000)).toBe('One Lakh');
    expect(indianWords(1000000000)).toBe('One Hundred Crore');
    expect(indianWords(101)).toBe('One Hundred One');
    expect(internationalWords(1000000)).toBe('One Million');
    expect(internationalWords(2000000000)).toBe('Two Billion');
    expect(internationalWords(70)).toBe('Seventy');
  });

  it('marks negative amounts', () => {
    expect(amountInWords(-50, INR)).toBe('Minus Rupees Zero and Fifty Paise Only');
  });
});
