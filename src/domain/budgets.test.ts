import { describe, expect, it } from 'vitest';
import { tx, rs } from '../test/factories';
import { budgetLevel, categoryBudgetStatus, overallBudgetStatus } from './budgets';
import { DEFAULT_SETTINGS } from './types';

describe('budgetLevel', () => {
  it.each([
    [0, 'ok'],
    [49.99, 'ok'],
    [50, 'half'],
    [74, 'half'],
    [75, 'warning'],
    [90, 'danger'],
    [99.99, 'danger'],
    [100, 'over'],
    [130, 'over'],
  ])('%s%% is %s', (pct, level) => {
    expect(budgetLevel(Math.round(rs(1000) * (pct as number) / 100), rs(1000))).toBe(level);
  });
});

describe('categoryBudgetStatus', () => {
  const list = [
    tx({ amount: rs(800), date: '2026-12-05', categoryId: 'shopping' }),
    tx({ type: 'refund', amount: rs(100), date: '2026-12-06', categoryId: 'shopping' }),
    tx({ amount: rs(3000), date: '2026-11-10', categoryId: 'shopping' }),
    tx({ amount: rs(500), date: '2026-12-05', categoryId: 'transport' }),
  ];

  it('tracks spent and remaining with refunds netted', () => {
    const s = categoryBudgetStatus(list, { categoryId: 'shopping', amount: rs(1000), since: '2026-12' }, '2026-12', false);
    expect(s.spent).toBe(rs(700));
    expect(s.remaining).toBe(rs(300));
    expect(s.percent).toBeCloseTo(70);
    expect(s.level).toBe('half');
  });

  it('carries forward last month’s unused amount only', () => {
    const budget = { categoryId: 'shopping', amount: rs(5000), since: '2026-10' };
    const s = categoryBudgetStatus(list, budget, '2026-12', true);
    expect(s.carriedForward).toBe(rs(2000));
    expect(s.limit).toBe(rs(7000));
  });

  it('never carries forward an overspend or a budget created this month', () => {
    const over = categoryBudgetStatus(list, { categoryId: 'shopping', amount: rs(1000), since: '2026-01' }, '2026-12', true);
    expect(over.carriedForward).toBe(0);
    const fresh = categoryBudgetStatus(list, { categoryId: 'shopping', amount: rs(5000), since: '2026-12' }, '2026-12', true);
    expect(fresh.carriedForward).toBe(0);
  });

  it('reports overspending as a negative remaining amount', () => {
    const s = categoryBudgetStatus(list, { categoryId: 'transport', amount: rs(400), since: '2026-12' }, '2026-12', false);
    expect(s.remaining).toBe(-rs(100));
    expect(s.level).toBe('over');
  });
});

describe('overallBudgetStatus', () => {
  it('is null when no limit is set', () => {
    expect(overallBudgetStatus([], DEFAULT_SETTINGS, '2026-12')).toBeNull();
  });
  it('uses total net spending for the month', () => {
    const list = [tx({ amount: rs(9000), date: '2026-12-01' }), tx({ type: 'income', amount: rs(50000), date: '2026-12-01' })];
    const s = overallBudgetStatus(list, { ...DEFAULT_SETTINGS, overallLimit: rs(10000), overallLimitSince: '2026-12' }, '2026-12');
    expect(s?.spent).toBe(rs(9000));
    expect(s?.level).toBe('danger');
  });
});
