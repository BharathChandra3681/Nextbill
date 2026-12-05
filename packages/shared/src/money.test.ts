import { describe, expect, it } from 'vitest';
import {
  formatMoney,
  parseMoney,
  roundMinor,
  toInrMinor,
  minorToDecimalString,
  INR,
  USD,
  EUR,
  formatQty,
} from './money';

describe('money', () => {
  it('rounds half-up to the minor unit', () => {
    expect(roundMinor('0.5')).toBe(1);
    expect(roundMinor('1.4999')).toBe(1);
    expect(roundMinor('2.5')).toBe(3);
    expect(roundMinor('-2.5')).toBe(-3);
  });

  it('parses user input into minor units', () => {
    expect(parseMoney('1,06,250.50')).toBe(10625050);
    expect(parseMoney('₹2,500')).toBe(250000);
    expect(parseMoney('45')).toBe(4500);
    expect(parseMoney('0.005')).toBe(1);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('')).toBeNull();
  });

  it('formats INR with Indian grouping and others internationally', () => {
    expect(formatMoney(10625000, INR)).toBe('₹1,06,250.00');
    expect(formatMoney(1234567890, INR)).toBe('₹1,23,45,678.90');
    expect(formatMoney(756000, USD)).toBe('$7,560.00');
    expect(formatMoney(120000, EUR)).toBe('€1,200.00');
    expect(formatMoney(100000000, USD)).toBe('$1,000,000.00');
    expect(formatMoney(-50, INR)).toBe('-₹0.50');
    expect(formatMoney(99, INR)).toBe('₹0.99');
    expect(formatMoney(756000, USD, { symbol: false })).toBe('7,560.00');
  });

  it('converts to INR at the document rate', () => {
    expect(toInrMinor(756000, '84.000000')).toBe(63504000);
    expect(toInrMinor(31040, '84.125')).toBe(2611240);
    expect(toInrMinor(1, '84.555')).toBe(85); // 0.84555 ₹ → 84.555 paise → 85
    expect(toInrMinor(100, null)).toBe(0);
  });

  it('prints decimals for inputs and quantities', () => {
    expect(minorToDecimalString(250000)).toBe('2500.00');
    expect(formatQty('42.50')).toBe('42.5');
    expect(formatQty('168.00')).toBe('168');
  });
});
