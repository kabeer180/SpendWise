import type { Paise } from './types';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const inrFormatterFixed = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const plainNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** Converts rupees (may have up to 2 decimals) to integer paise, rounding half away from zero. */
export function rupeesToPaise(rupees: number): Paise {
  if (!Number.isFinite(rupees)) throw new Error('Amount must be a finite number');
  const sign = rupees < 0 ? -1 : 1;
  // toFixed avoids binary representation errors like 1.005 * 100 = 100.49999.
  return sign * Math.round(Number((Math.abs(rupees) * 100).toFixed(4)));
}

export function paiseToRupees(paise: Paise): number {
  return paise / 100;
}

/** Formats paise as Indian rupees: 12345600 -> "₹1,23,456". Shows paise only when present. */
export function formatINR(paise: Paise, options: { fixed?: boolean; signed?: boolean } = {}): string {
  const value = paise / 100;
  const hasFraction = paise % 100 !== 0;
  const formatter = options.fixed || hasFraction ? inrFormatterFixed : inrFormatter;
  const text = formatter.format(Math.abs(value));
  if (paise < 0) return `−${text}`;
  if (options.signed && paise > 0) return `+${text}`;
  return text;
}

const COMPACT_UNITS: ReadonlyArray<{ size: number; suffix: string }> = [
  { size: 1, suffix: '' },
  { size: 1_000, suffix: 'K' },
  { size: 1_00_000, suffix: 'L' },
  { size: 1_00_00_000, suffix: 'Cr' },
];

/** Short form for chart axes: ₹950, ₹12.5K, ₹3.2L, ₹1.1Cr. */
export function formatINRCompact(paise: Paise): string {
  const rupees = Math.abs(paise) / 100;
  const sign = paise < 0 ? '−' : '';
  let i = COMPACT_UNITS.length - 1;
  while (i > 0 && rupees < COMPACT_UNITS[i]!.size) i--;
  // Rounding can push a value up to the next unit (₹99,960 is "100K"), so show it in that unit instead (₹1L).
  while (i < COMPACT_UNITS.length - 1 && roundCompact(rupees / COMPACT_UNITS[i]!.size) * COMPACT_UNITS[i]!.size >= COMPACT_UNITS[i + 1]!.size) i++;
  const unit = COMPACT_UNITS[i]!;
  return `${sign}₹${roundCompact(rupees / unit.size)}${unit.suffix}`;
}

function roundCompact(n: number): number {
  return n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
}

export function formatNumber(n: number): string {
  return plainNumber.format(n);
}

export function formatPercent(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

/**
 * Parses a user-typed or CSV amount into paise.
 * Accepts: "1234", "1,23,456.50", "₹ 500", "Rs. 500", "INR 500", "-200", "(200)", "500 Dr", "500 CR".
 * Returns null when the text is not a valid amount.
 * The sign is returned separately so callers can decide what a negative amount means.
 */
export function parseAmount(input: string): { paise: Paise; negative: boolean } | null {
  let text = input.trim();
  if (!text) return null;
  let negative = false;

  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  const drcr = /\s*(dr|cr)\.?$/i.exec(text);
  if (drcr) {
    if (drcr[1]!.toLowerCase() === 'dr') negative = true;
    text = text.slice(0, drcr.index).trim();
  }
  text = text.replace(/^(₹|rs\.?|inr)\s*/i, '');
  if (text.startsWith('-') || text.startsWith('−')) {
    negative = true;
    text = text.slice(1).trim();
  } else if (text.startsWith('+')) {
    text = text.slice(1).trim();
  }
  text = text.replace(/^(₹|rs\.?|inr)\s*/i, '');

  // Thousands separators must be commas in valid positions; we accept any comma grouping
  // (Indian 1,23,456 or western 123,456) but reject stray characters.
  if (!/^\d{1,3}(,\d{2,3})*(\.\d+)?$|^\d+(\.\d+)?$|^\.\d+$/.test(text)) return null;
  const numeric = Number(text.replace(/,/g, ''));
  if (!Number.isFinite(numeric)) return null;
  const decimals = text.includes('.') ? text.split('.')[1]!.length : 0;
  if (decimals > 2) return null;
  return { paise: rupeesToPaise(numeric), negative };
}

/** Sums paise values safely. */
export function sum(values: Iterable<Paise>): Paise {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/** Percentage of part in whole, or null when whole is zero. */
export function percentOf(part: number, whole: number): number | null {
  if (whole === 0) return null;
  return (part / whole) * 100;
}
