import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonthsClamped,
  addMonthsToKey,
  daysBetween,
  financialYear,
  formatDate,
  isValidDate,
  monthEnd,
  monthsBetweenKeys,
  occurrenceDate,
  startOfWeek,
  today,
  weekdayIndex,
} from './dates';

describe('today', () => {
  it('uses the local calendar date, not UTC', () => {
    // 11 Dec 2026, 00:30 local time. In IST this is 10 Dec 19:00 UTC; toISOString would give the 10th.
    const localMidnight = new Date(2026, 11, 11, 0, 30);
    expect(today(localMidnight)).toBe('2026-12-11');
  });
  it('runs the test suite in Asia/Kolkata', () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-330);
  });
});

describe('validation', () => {
  it('accepts real dates and rejects impossible ones', () => {
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2026-13-01')).toBe(false);
    expect(isValidDate('2026-1-1')).toBe(false);
    expect(isValidDate('not a date')).toBe(false);
  });
});

describe('arithmetic', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(daysBetween('2026-01-01', '2026-12-31')).toBe(364);
  });
  it('clamps month-end dates', () => {
    expect(addMonthsClamped('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsClamped('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsClamped('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonthsClamped('2026-11-15', -12)).toBe('2025-11-15');
  });
  it('handles month keys', () => {
    expect(addMonthsToKey('2026-12', 1)).toBe('2027-01');
    expect(addMonthsToKey('2026-01', -1)).toBe('2025-12');
    expect(monthsBetweenKeys('2026-11', '2027-02')).toBe(3);
    expect(monthEnd('2026-02')).toBe('2026-02-28');
  });
  it('finds weekdays and week starts (Monday)', () => {
    expect(weekdayIndex('2026-12-11')).toBe(5); // Friday
    expect(startOfWeek('2026-12-11')).toBe('2026-12-07');
    expect(startOfWeek('2026-12-07')).toBe('2026-12-07');
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07');
  });
});

describe('financialYear', () => {
  it('runs April to March', () => {
    expect(financialYear('2026-12-11')).toEqual({ label: '2026-27', start: '2026-04-01', end: '2027-03-31' });
    expect(financialYear('2027-03-31').label).toBe('2026-27');
    expect(financialYear('2027-04-01').label).toBe('2027-28');
  });
});

describe('occurrenceDate', () => {
  it('never drifts for month-end schedules', () => {
    const dates = [0, 1, 2, 3].map((n) => occurrenceDate('2026-01-31', 'monthly', n));
    expect(dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });
  it('supports weekly, quarterly and yearly', () => {
    expect(occurrenceDate('2026-12-01', 'weekly', 2)).toBe('2026-12-15');
    expect(occurrenceDate('2026-11-30', 'quarterly', 1)).toBe('2027-02-28');
    expect(occurrenceDate('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
  });
});

describe('formatDate', () => {
  it('formats in Indian style', () => {
    expect(formatDate('2026-12-11')).toBe('11 Dec 2026');
    expect(formatDate('2026-12-11', { withWeekday: true, withYear: false })).toBe('Fri, 11 Dec');
  });
});
