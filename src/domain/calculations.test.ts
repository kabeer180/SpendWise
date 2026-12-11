import { describe, expect, it } from 'vitest';
import { tx, rs } from '../test/factories';
import {
  calendarYearSummary,
  compareWithPreviousMonth,
  financialYearSummary,
  monthSummary,
  monthlySeries,
  spendingByCategory,
  spendingPace,
} from './calculations';

const data = [
  tx({ type: 'income', amount: rs(20000), date: '2026-12-01', categoryId: 'allowance' }),
  tx({ amount: rs(1500), date: '2026-12-02', categoryId: 'shopping' }),
  tx({ amount: rs(450.5), date: '2026-12-05', categoryId: 'food-delivery' }),
  tx({ type: 'refund', amount: rs(500), date: '2026-12-06', categoryId: 'shopping' }),
  tx({ type: 'transfer', amount: rs(5000), date: '2026-12-07', description: 'To savings' }),
  tx({ amount: rs(300), date: '2026-11-30', categoryId: 'transport' }),
  tx({ type: 'income', amount: rs(15000), date: '2026-11-01', categoryId: 'allowance' }),
];

describe('monthSummary', () => {
  it('counts income, net expenses, refunds and ignores transfers', () => {
    const s = monthSummary(data, '2026-12');
    expect(s.income).toBe(rs(20000));
    expect(s.grossExpenses).toBe(rs(1950.5));
    expect(s.refunds).toBe(rs(500));
    expect(s.expenses).toBe(rs(1450.5));
    expect(s.transfers).toBe(rs(5000));
    expect(s.savings).toBe(rs(18549.5));
    expect(s.savingsRate).toBeCloseTo(92.7475, 4);
    expect(s.transactionCount).toBe(5);
  });

  it('keeps month boundaries exact', () => {
    const nov = monthSummary(data, '2026-11');
    expect(nov.expenses).toBe(rs(300));
    expect(nov.income).toBe(rs(15000));
  });

  it('returns null savings rate when there is no income', () => {
    const s = monthSummary([tx({ amount: rs(10), date: '2026-10-01' })], '2026-10');
    expect(s.savingsRate).toBeNull();
    expect(s.savings).toBe(-rs(10));
  });

  it('handles an empty list', () => {
    const s = monthSummary([], '2026-12');
    expect(s).toMatchObject({ income: 0, expenses: 0, savings: 0, savingsRate: null, transactionCount: 0 });
  });
});

describe('spendingByCategory', () => {
  it('nets refunds against their category and sorts largest first', () => {
    const list = spendingByCategory(data, '2026-12-01', '2026-12-31');
    expect(list).toEqual([
      { categoryId: 'shopping', amount: rs(1000), count: 1 },
      { categoryId: 'food-delivery', amount: rs(450.5), count: 1 },
    ]);
  });

  it('can show a negative net when a refund arrives in a later month', () => {
    const list = spendingByCategory([tx({ type: 'refund', amount: rs(200), date: '2026-12-01' })], '2026-12-01', '2026-12-31');
    expect(list[0]?.amount).toBe(-rs(200));
  });
});

describe('spendingPace', () => {
  it('computes today, week, last 7 days and the daily average', () => {
    const list = [
      tx({ amount: rs(100), date: '2026-12-11' }),
      tx({ amount: rs(200), date: '2026-12-07' }), // Monday of this week
      tx({ amount: rs(300), date: '2026-12-05' }), // last week, within 7 days
      tx({ amount: rs(400), date: '2026-12-01' }),
      tx({ amount: rs(999), date: '2026-11-30' }),
    ];
    const p = spendingPace(list, '2026-12-11');
    expect(p.today).toBe(rs(100));
    expect(p.thisWeek).toBe(rs(300));
    expect(p.last7Days).toBe(rs(600));
    expect(p.monthToDate).toBe(rs(1000));
    expect(p.dailyAverage).toBe(Math.round(rs(1000) / 11));
    expect(p.daysElapsed).toBe(11);
    expect(p.daysInMonth).toBe(31);
  });
});

describe('compareWithPreviousMonth', () => {
  it('compares full months and the same elapsed period', () => {
    const list = [
      tx({ amount: rs(1000), date: '2026-11-05' }),
      tx({ amount: rs(4000), date: '2026-11-25' }),
      tx({ amount: rs(1500), date: '2026-12-03' }),
    ];
    const c = compareWithPreviousMonth(list, '2026-12', '2026-12-11');
    expect(c.expenses.previous).toBe(rs(5000));
    expect(c.expenses.current).toBe(rs(1500));
    expect(c.expensesSamePeriod.previous).toBe(rs(1000));
    expect(c.expensesSamePeriod.percent).toBeCloseTo(50);
  });

  it('caps the same period at the shorter month', () => {
    const list = [tx({ amount: rs(100), date: '2026-02-28' })];
    const c = compareWithPreviousMonth(list, '2026-03', '2026-03-31');
    expect(c.expensesSamePeriod.previous).toBe(rs(100));
  });

  it('returns null percent when the previous value is zero', () => {
    const c = compareWithPreviousMonth([tx({ amount: rs(100), date: '2026-12-01' })], '2026-12', '2026-12-05');
    expect(c.expenses.percent).toBeNull();
  });
});

describe('yearly totals', () => {
  const list = [
    tx({ type: 'income', amount: rs(1000), date: '2026-03-31', categoryId: 'salary' }),
    tx({ type: 'income', amount: rs(2000), date: '2026-04-01', categoryId: 'salary' }),
    tx({ amount: rs(500), date: '2027-01-15' }),
  ];
  it('sums a calendar year', () => {
    expect(calendarYearSummary(list, 2026).income).toBe(rs(3000));
    expect(calendarYearSummary(list, 2027).expenses).toBe(rs(500));
  });
  it('sums an Indian financial year (April to March)', () => {
    const fy = financialYearSummary(list, '2026-12-11');
    expect(fy.label).toBe('2026-27');
    expect(fy.income).toBe(rs(2000));
    expect(fy.expenses).toBe(rs(500));
  });
});

describe('monthlySeries', () => {
  it('returns one point per month, including empty months', () => {
    const s = monthlySeries(data, ['2026-10', '2026-11', '2026-12']);
    expect(s.map((p) => p.expenses)).toEqual([0, rs(300), rs(1450.5)]);
    expect(s[0]?.savingsRate).toBeNull();
  });
});
