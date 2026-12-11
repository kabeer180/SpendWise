import { describe, expect, it } from 'vitest';
import { goal, recurring, rs, tx } from '../test/factories';
import { calculateSafeToSpend } from './safeToSpend';
import { DEFAULT_SETTINGS } from './types';

describe('calculateSafeToSpend', () => {
  const base = {
    recurring: [],
    goals: [],
    planned: [],
    settings: { ...DEFAULT_SETTINGS },
    today: '2026-12-11',
  };

  it('subtracts spending, upcoming bills, planned expenses and savings commitments', () => {
    const result = calculateSafeToSpend({
      ...base,
      transactions: [
        tx({ type: 'income', amount: rs(20000), date: '2026-12-01' }),
        tx({ amount: rs(3000), date: '2026-12-02' }),
      ],
      recurring: [
        recurring({ name: 'Phone', amount: rs(299), startDate: '2026-12-20', categoryId: 'mobile-internet' }),
        recurring({ name: 'Gym', amount: rs(1000), startDate: '2026-12-05' }), // overdue, not recorded
        recurring({ name: 'Paid', amount: rs(500), startDate: '2026-12-01', nextIndex: 1 }), // next is January
        recurring({ name: 'Salary', type: 'income', amount: rs(5000), startDate: '2026-12-25', categoryId: 'salary' }),
      ],
      goals: [goal({ name: 'Bike', target: rs(50000), monthlyContribution: rs(2000) })],
      planned: [
        { id: 'p1', name: 'Gift', amount: rs(700), date: '2026-12-24', categoryId: 'gifts' },
        { id: 'p2', name: 'Next month', amount: rs(999), date: '2027-01-02', categoryId: 'gifts' },
      ],
    });
    expect(result.incomeBasis).toBe(rs(20000));
    expect(result.incomeSource).toBe('recorded');
    expect(result.availableMoney).toBe(rs(17000));
    expect(result.upcomingBillsTotal).toBe(rs(1299));
    expect(result.upcomingBills.find((b) => b.name === 'Gym')?.overdue).toBe(true);
    expect(result.plannedTotal).toBe(rs(700));
    expect(result.savingsTotal).toBe(rs(2000));
    expect(result.safeToSpend).toBe(rs(17000 - 1299 - 700 - 2000));
    expect(result.daysLeft).toBe(21);
    expect(result.dailyLimit).toBe(Math.floor(rs(13001) / 21));
  });

  it('uses expected income when less has been recorded', () => {
    const r = calculateSafeToSpend({
      ...base,
      settings: { ...DEFAULT_SETTINGS, monthlyIncome: rs(10000) },
      transactions: [tx({ type: 'income', amount: rs(4000), date: '2026-12-01' })],
    });
    expect(r.incomeSource).toBe('expected');
    expect(r.incomeBasis).toBe(rs(10000));
  });

  it('reports no income and never gives a negative daily limit', () => {
    const r = calculateSafeToSpend({ ...base, transactions: [tx({ amount: rs(100), date: '2026-12-01' })] });
    expect(r.incomeSource).toBe('none');
    expect(r.safeToSpend).toBe(-rs(100));
    expect(r.dailyLimit).toBe(0);
  });

  it('includes the remaining overall budget when a limit is set', () => {
    const r = calculateSafeToSpend({
      ...base,
      settings: { ...DEFAULT_SETTINGS, overallLimit: rs(5000), overallLimitSince: '2026-12' },
      transactions: [tx({ amount: rs(1200), date: '2026-12-01' })],
    });
    expect(r.remainingBudget).toBe(rs(3800));
  });

  it('gives a daily amount for the overall limit only when the limit is tighter', () => {
    const tight = calculateSafeToSpend({
      ...base,
      settings: { ...DEFAULT_SETTINGS, monthlyIncome: rs(15000), overallLimit: rs(10000), overallLimitSince: '2026-12' },
      transactions: [tx({ amount: rs(1250), date: '2026-12-11' })],
    });
    expect(tight.safeToSpend).toBe(rs(13750));
    expect(tight.remainingBudget).toBe(rs(8750));
    // 21 days left in December from the 11th.
    expect(tight.limitDailyLimit).toBe(Math.floor(rs(8750) / 21));

    const loose = calculateSafeToSpend({
      ...base,
      settings: { ...DEFAULT_SETTINGS, monthlyIncome: rs(5000), overallLimit: rs(10000), overallLimitSince: '2026-12' },
      transactions: [tx({ amount: rs(1250), date: '2026-12-11' })],
    });
    expect(loose.limitDailyLimit).toBeNull();

    const over = calculateSafeToSpend({
      ...base,
      settings: { ...DEFAULT_SETTINGS, monthlyIncome: rs(15000), overallLimit: rs(1000), overallLimitSince: '2026-12' },
      transactions: [tx({ amount: rs(1250), date: '2026-12-11' })],
    });
    expect(over.limitDailyLimit).toBe(0);
  });
});
