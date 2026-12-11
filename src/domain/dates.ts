import type { Frequency, ISODate, MonthKey } from './types';

/**
 * Date helpers that work on local calendar dates (YYYY-MM-DD strings).
 *
 * All arithmetic is done with UTC-based day numbers so the result never depends on the
 * device timezone or daylight saving changes. "Today" is read from the device's local clock,
 * which is what a user in India (or anywhere) expects to see.
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;
const DAY_MS = 86_400_000;

export const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

export function makeDate(year: number, month: number, day: number): ISODate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDate(value: string): boolean {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return y >= 1900 && y <= 2200 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function isValidMonth(value: string): boolean {
  const m = MONTH_RE.exec(value);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

export function parts(date: ISODate): { year: number; month: number; day: number } {
  const m = ISO_DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

/** Local "today" from the device clock. Never uses toISOString (which is UTC and shifts IST dates). */
export function today(now: Date = new Date()): ISODate {
  return makeDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function toDayNumber(date: ISODate): number {
  const { year, month, day } = parts(date);
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function fromDayNumber(dayNumber: number): ISODate {
  const d = new Date(dayNumber * DAY_MS);
  return makeDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return toDayNumber(b) - toDayNumber(a);
}

/** Adds months, clamping to the last day of the target month (31 Jan + 1 month = 28/29 Feb). */
export function addMonthsClamped(date: ISODate, months: number): ISODate {
  const { year, month, day } = parts(date);
  const total = year * 12 + (month - 1) + months;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return makeDate(y, m, Math.min(day, daysInMonth(y, m)));
}

export function monthKey(date: ISODate): MonthKey {
  return date.slice(0, 7);
}

export function monthParts(key: MonthKey): { year: number; month: number } {
  const m = MONTH_RE.exec(key);
  if (!m) throw new Error(`Invalid month: ${key}`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function addMonthsToKey(key: MonthKey, months: number): MonthKey {
  const { year, month } = monthParts(key);
  const total = year * 12 + (month - 1) + months;
  return `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1)}`;
}

export function monthStart(key: MonthKey): ISODate {
  return `${key}-01`;
}

export function monthEnd(key: MonthKey): ISODate {
  const { year, month } = monthParts(key);
  return makeDate(year, month, daysInMonth(year, month));
}

export function daysInMonthKey(key: MonthKey): number {
  const { year, month } = monthParts(key);
  return daysInMonth(year, month);
}

/** Number of month boundaries from a to b (b - a), e.g. 2026-01 -> 2026-03 = 2. */
export function monthsBetweenKeys(a: MonthKey, b: MonthKey): number {
  const pa = monthParts(a);
  const pb = monthParts(b);
  return (pb.year - pa.year) * 12 + (pb.month - pa.month);
}

/** Inclusive list of month keys ending at `end`. */
export function lastNMonths(end: MonthKey, n: number): MonthKey[] {
  const out: MonthKey[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(addMonthsToKey(end, -i));
  return out;
}

export function formatMonth(key: MonthKey, short = false): string {
  const { year, month } = monthParts(key);
  return `${(short ? MONTH_NAMES_SHORT : MONTH_NAMES)[month - 1]} ${year}`;
}

/** "11 Dec 2026" — the format most Indian users read naturally. */
export function formatDate(date: ISODate, opts: { withYear?: boolean; withWeekday?: boolean } = {}): string {
  const { year, month, day } = parts(date);
  const base = `${day} ${MONTH_NAMES_SHORT[month - 1]}`;
  const weekday = opts.withWeekday ? `${WEEKDAY_SHORT[weekdayIndex(date)]}, ` : '';
  return `${weekday}${base}${opts.withYear === false ? '' : ` ${year}`}`;
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayIndex(date: ISODate): number {
  // 1970-01-01 (day 0) was a Thursday (4).
  return (((toDayNumber(date) + 4) % 7) + 7) % 7;
}

/** Monday of the week containing `date` (weeks run Monday to Sunday). */
export function startOfWeek(date: ISODate): ISODate {
  const offset = (weekdayIndex(date) + 6) % 7;
  return addDays(date, -offset);
}

export function isBetween(date: ISODate, start: ISODate, end: ISODate): boolean {
  return date >= start && date <= end;
}

/**
 * Indian financial year (April to March) containing the date.
 * Returns the label "2026-27" and its inclusive start/end dates.
 */
export function financialYear(date: ISODate): { label: string; start: ISODate; end: ISODate } {
  const { year, month } = parts(date);
  const startYear = month >= 4 ? year : year - 1;
  return {
    label: `${startYear}-${pad((startYear + 1) % 100)}`,
    start: makeDate(startYear, 4, 1),
    end: makeDate(startYear + 1, 3, 31),
  };
}

/** The n-th due date of a recurring schedule (n = 0 is the start date). */
export function occurrenceDate(startDate: ISODate, frequency: Frequency, n: number): ISODate {
  switch (frequency) {
    case 'weekly':
      return addDays(startDate, 7 * n);
    case 'monthly':
      return addMonthsClamped(startDate, n);
    case 'quarterly':
      return addMonthsClamped(startDate, 3 * n);
    case 'yearly':
      return addMonthsClamped(startDate, 12 * n);
  }
}

export function relativeDayLabel(date: ISODate, reference: ISODate): string {
  const diff = daysBetween(reference, date);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1 && diff < 7) return `In ${diff} days`;
  if (diff < -1 && diff > -7) return `${-diff} days ago`;
  return formatDate(date, { withYear: parts(date).year !== parts(reference).year });
}
