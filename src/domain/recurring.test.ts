import { describe, expect, it } from 'vitest';
import { recurring, rs } from '../test/factories';
import { annualCost, dueItems, monthlyCost, nextDueDate, pendingOccurrences, reviewReasons } from './recurring';

describe('costs', () => {
  it('normalises to monthly and annual amounts', () => {
    expect(monthlyCost({ amount: rs(100), frequency: 'weekly' })).toBe(Math.round((rs(100) * 52) / 12));
    expect(annualCost({ amount: rs(100), frequency: 'weekly' })).toBe(rs(5200));
    expect(monthlyCost({ amount: rs(649), frequency: 'monthly' })).toBe(rs(649));
    expect(annualCost({ amount: rs(649), frequency: 'monthly' })).toBe(rs(7788));
    expect(monthlyCost({ amount: rs(300), frequency: 'quarterly' })).toBe(rs(100));
    expect(annualCost({ amount: rs(300), frequency: 'quarterly' })).toBe(rs(1200));
    expect(monthlyCost({ amount: rs(1499), frequency: 'yearly' })).toBe(Math.round(rs(1499) / 12));
    expect(annualCost({ amount: rs(1499), frequency: 'yearly' })).toBe(rs(1499));
  });
});

describe('schedule', () => {
  it('computes the next due date from the start date and index', () => {
    const item = recurring({ amount: rs(199), startDate: '2026-01-31', nextIndex: 1 });
    expect(nextDueDate(item)).toBe('2026-02-28');
  });

  it('lists pending occurrences up to a date', () => {
    const item = recurring({ amount: rs(199), startDate: '2026-10-05', nextIndex: 1 });
    const pending = pendingOccurrences(item, '2026-12-31');
    expect(pending.map((p) => p.date)).toEqual(['2026-11-05', '2026-12-05']);
    expect(pending.map((p) => p.index)).toEqual([1, 2]);
  });

  it('ignores inactive items', () => {
    const item = recurring({ amount: rs(199), startDate: '2026-10-05', active: false });
    expect(pendingOccurrences(item, '2026-12-31')).toEqual([]);
    expect(dueItems([item], '2026-12-31')).toEqual([]);
  });

  it('finds items that are due today or overdue', () => {
    const a = recurring({ amount: rs(1), startDate: '2026-12-11' });
    const b = recurring({ amount: rs(1), startDate: '2026-12-01' });
    const c = recurring({ amount: rs(1), startDate: '2026-12-12' });
    expect(dueItems([a, b, c], '2026-12-11').map((d) => d.item.id)).toEqual([b.id, a.id]);
  });
});

describe('reviewReasons', () => {
  it('flags overlapping subscriptions, user flags, high cost and upcoming yearly renewals', () => {
    const netflix = recurring({ name: 'Netflix', amount: rs(649), startDate: '2026-01-05', categoryId: 'entertainment' });
    const prime = recurring({
      name: 'Prime',
      amount: rs(1499),
      frequency: 'yearly',
      startDate: '2026-01-01',
      nextIndex: 1,
      categoryId: 'entertainment',
      flaggedForReview: true,
    });
    const all = [netflix, prime];
    const reasons = reviewReasons(prime, all, '2026-12-11', rs(10000));
    expect(reasons).toContain('You flagged this for review');
    expect(reasons).toContain('You pay for 2 subscriptions in the same category');
    expect(reasons).toContain('Yearly renewal in 21 days');
    expect(reviewReasons(netflix, all, '2026-12-11', rs(10000))).toContain('Costs 5% or more of your monthly income');
  });

  it('never says anything about usage', () => {
    const item = recurring({ amount: rs(99), startDate: '2026-01-05' });
    const reasons = reviewReasons(item, [item], '2026-12-11', 0);
    expect(reasons.join(' ')).not.toMatch(/unused|not used/i);
  });
});
