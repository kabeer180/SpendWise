import { describe, expect, it } from 'vitest';
import { recurring, rs, tx } from '../test/factories';
import { buildCategoryMap } from './categories';
import { generateInsights, summarizePotentialSavings, type InsightInput } from './insights';
import { DEFAULT_SETTINGS, type Transaction } from './types';

const categories = buildCategoryMap([]);
const input = (transactions: Transaction[], extra: Partial<InsightInput> = {}): InsightInput => ({
  transactions,
  recurring: [],
  settings: { ...DEFAULT_SETTINGS },
  categories,
  today: '2026-12-20',
  ...extra,
});

function months(amount: number, categoryId: string, monthsList: string[]): Transaction[] {
  return monthsList.map((m) => tx({ amount: rs(amount), date: `${m}-10`, categoryId }));
}

describe('generateInsights', () => {
  it('stays silent with too little data', () => {
    expect(generateInsights(input([tx({ amount: rs(5000), date: '2026-12-01' })]))).toEqual([]);
  });

  it('detects an unusually high category with amounts, reasons and savings', () => {
    const list = [
      ...months(1000, 'entertainment', ['2026-09', '2026-10', '2026-11']),
      tx({ amount: rs(3000), date: '2026-12-05', categoryId: 'entertainment' }),
      tx({ amount: rs(50), date: '2026-12-06', categoryId: 'transport' }),
    ];
    const spike = generateInsights(input(list)).find((i) => i.kind === 'category-spike');
    expect(spike).toBeDefined();
    expect(spike!.amount).toBe(rs(3000));
    expect(spike!.monthlySavings).toBe(rs(2000));
    expect(spike!.yearlySavings).toBe(rs(24000));
    expect(spike!.pattern).toMatch(/200% above/);
    expect(spike!.why).toBeTruthy();
    expect(spike!.suggestion).toBeTruthy();
  });

  it('gives no savings estimate when an essential category spikes', () => {
    const list = [
      ...months(500, 'health', ['2026-10', '2026-11']),
      tx({ amount: rs(4000), date: '2026-12-05', categoryId: 'health' }),
      ...months(10, 'transport', ['2026-10', '2026-11', '2026-12']),
    ];
    const spike = generateInsights(input(list)).find((i) => i.kind === 'category-spike');
    expect(spike?.monthlySavings).toBe(0);
  });

  it('does not flag small changes', () => {
    const list = [
      ...months(1000, 'shopping', ['2026-09', '2026-10', '2026-11']),
      tx({ amount: rs(1200), date: '2026-12-05', categoryId: 'shopping' }),
      ...months(10, 'transport', ['2026-10', '2026-11']),
    ];
    expect(generateInsights(input(list)).some((i) => i.kind === 'category-spike')).toBe(false);
  });

  it('detects repeated small purchases in the last 30 days', () => {
    const list = Array.from({ length: 10 }, (_, i) =>
      tx({ amount: rs(150), date: `2026-12-${String(i + 1).padStart(2, '0')}`, categoryId: 'eating-out' }),
    );
    const small = generateInsights(input(list)).find((i) => i.kind === 'small-purchases');
    expect(small?.amount).toBe(rs(1500));
    expect(small?.monthlySavings).toBe(rs(750));
  });

  it('detects rising food delivery and eating out', () => {
    const list = [
      ...months(2000, 'food-delivery', ['2026-10', '2026-11']),
      tx({ amount: rs(3500), date: '2026-12-02', categoryId: 'food-delivery' }),
      tx({ amount: rs(500), date: '2026-12-03', categoryId: 'eating-out' }),
      tx({ amount: rs(10), date: '2026-12-03', categoryId: 'transport' }),
    ];
    const food = generateInsights(input(list)).find((i) => i.kind === 'food-increase');
    expect(food?.amount).toBe(rs(4000));
    expect(food?.monthlySavings).toBe(rs(2000));
  });

  it('flags frequent shopping', () => {
    const list = Array.from({ length: 6 }, (_, i) => tx({ amount: rs(800), date: `2026-12-${10 + i}`, categoryId: 'shopping' }));
    const shop = generateInsights(input(list)).find((i) => i.kind === 'frequent-shopping');
    expect(shop?.amount).toBe(rs(4800));
    expect(shop?.monthlySavings).toBe(rs(1200));
  });

  it('reviews overlapping subscriptions without claiming they are unused', () => {
    const subs = [
      recurring({ name: 'Netflix', amount: rs(649), startDate: '2026-01-01', categoryId: 'entertainment' }),
      recurring({ name: 'Hotstar', amount: rs(299), startDate: '2026-01-01', categoryId: 'entertainment' }),
    ];
    const list = Array.from({ length: 5 }, (_, i) => tx({ amount: rs(10), date: `2026-12-0${i + 1}`, categoryId: 'transport' }));
    const s = generateInsights(input(list, { recurring: subs })).find((i) => i.kind === 'subscriptions');
    expect(s?.amount).toBe(rs(948));
    expect(s?.monthlySavings).toBe(rs(299));
    expect(`${s?.pattern} ${s?.suggestion}`).not.toMatch(/unused/i);
  });

  it('uses stable ids that include the month', () => {
    const list = Array.from({ length: 6 }, (_, i) => tx({ amount: rs(800), date: `2026-12-${10 + i}`, categoryId: 'shopping' }));
    const ids = generateInsights(input(list)).map((i) => i.id);
    expect(ids).toContain('frequent-shopping:2026-12');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('summarizePotentialSavings', () => {
  it('counts the largest estimate per area and skips justified ones', () => {
    const base = { title: '', pattern: '', amount: 0, amountLabel: '', why: '', suggestion: '', categoryIds: [], severity: 'info' as const, yearlySavings: 0 };
    const list = [
      { ...base, id: 'a', kind: 'food-increase' as const, monthlySavings: 1000, savingsKey: 'food' },
      { ...base, id: 'b', kind: 'frequent-delivery' as const, monthlySavings: 600, savingsKey: 'food' },
      { ...base, id: 'c', kind: 'frequent-shopping' as const, monthlySavings: 500, savingsKey: 'shopping' },
      { ...base, id: 'd', kind: 'subscriptions' as const, monthlySavings: 300, savingsKey: 'subscriptions' },
    ];
    expect(summarizePotentialSavings(list, {})).toEqual({ potentialMonthly: 1800, confirmedMonthly: 0 });
    expect(summarizePotentialSavings(list, { a: 'justified', c: 'unnecessary' })).toEqual({ potentialMonthly: 1400, confirmedMonthly: 500 });
  });
});
