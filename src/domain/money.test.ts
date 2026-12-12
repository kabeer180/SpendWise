import { describe, expect, it } from 'vitest';
import { formatINR, formatINRCompact, parseAmount, percentOf, rupeesToPaise } from './money';

describe('rupeesToPaise', () => {
  it('converts without floating point errors', () => {
    expect(rupeesToPaise(1.005)).toBe(101);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(-12.5)).toBe(-1250);
  });
  it('rejects non-finite numbers', () => {
    expect(() => rupeesToPaise(Number.NaN)).toThrow();
    expect(() => rupeesToPaise(Infinity)).toThrow();
  });
});

describe('formatINR', () => {
  it('uses Indian digit grouping', () => {
    expect(formatINR(12345600)).toBe('₹1,23,456');
    expect(formatINR(1234567800)).toBe('₹1,23,45,678');
    expect(formatINR(0)).toBe('₹0');
  });
  it('shows paise only when present', () => {
    expect(formatINR(12350)).toBe('₹123.50');
    expect(formatINR(12300, { fixed: true })).toBe('₹123.00');
  });
  it('formats negative and signed values', () => {
    expect(formatINR(-50000)).toBe('−₹500');
    expect(formatINR(50000, { signed: true })).toBe('+₹500');
  });
});

describe('formatINRCompact', () => {
  it('uses K, L and Cr', () => {
    expect(formatINRCompact(95000)).toBe('₹950');
    expect(formatINRCompact(1250000)).toBe('₹12.5K');
    expect(formatINRCompact(32000000)).toBe('₹3.2L');
    expect(formatINRCompact(1100000000)).toBe('₹1.1Cr');
  });

  it('moves to the next unit when rounding reaches it', () => {
    expect(formatINRCompact(99960)).toBe('₹1K'); // ₹999.60
    expect(formatINRCompact(9996000)).toBe('₹1L'); // ₹99,960
    expect(formatINRCompact(999600000)).toBe('₹1Cr'); // ₹99.96 lakh
    expect(formatINRCompact(-9996000)).toBe('−₹1L');
    expect(formatINRCompact(9940000)).toBe('₹99.4K');
    expect(formatINRCompact(0)).toBe('₹0');
  });
});

describe('parseAmount', () => {
  it.each([
    ['1234', 123400, false],
    ['1,23,456.50', 12345650, false],
    ['123,456', 12345600, false],
    ['₹ 500', 50000, false],
    ['Rs. 500', 50000, false],
    ['INR 99.9', 9990, false],
    ['-200', 20000, true],
    ['−200', 20000, true],
    ['(200)', 20000, true],
    ['500 Dr', 50000, true],
    ['500 CR', 50000, false],
    ['.5', 50, false],
  ])('parses %s', (input, paise, negative) => {
    expect(parseAmount(input)).toEqual({ paise, negative });
  });

  it.each(['', 'abc', '12.345', '1,2,3', '12a', '--5', '1.2.3'])('rejects %s', (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe('percentOf', () => {
  it('returns null for a zero whole', () => {
    expect(percentOf(5, 0)).toBeNull();
    expect(percentOf(25, 100)).toBe(25);
  });
});
