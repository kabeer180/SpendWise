import { describe, expect, it } from 'vitest';
import { goal, rs } from '../test/factories';
import { goalProgress, savedAmount } from './goals';

describe('goalProgress', () => {
  it('calculates progress and the monthly amount needed', () => {
    const g = goal({ target: rs(60000), initialSaved: rs(10000), targetDate: '2027-05-31', monthlyContribution: rs(10000) });
    const p = goalProgress(g, '2026-12-11');
    expect(p.saved).toBe(rs(10000));
    expect(p.remaining).toBe(rs(50000));
    expect(p.percent).toBeCloseTo(16.667, 2);
    expect(p.monthsLeft).toBe(6); // Dec..May
    expect(p.requiredMonthly).toBe(rs(8334)); // 50000 / 6 rounded up to the rupee
    expect(p.onTrack).toBe(true);
    expect(p.projectedMonth).toBe('2027-04');
  });

  it('counts contributions, including withdrawals', () => {
    const g = goal({
      target: rs(1000),
      contributions: [
        { id: 'a', date: '2026-12-01', amount: rs(600) },
        { id: 'b', date: '2026-12-02', amount: -rs(100) },
      ],
    });
    expect(savedAmount(g)).toBe(rs(500));
  });

  it('marks complete goals and caps percent at 100', () => {
    const p = goalProgress(goal({ target: rs(1000), initialSaved: rs(1500), monthlyContribution: rs(100) }), '2026-12-11');
    expect(p.complete).toBe(true);
    expect(p.percent).toBe(100);
    expect(p.remaining).toBe(0);
    expect(p.remainingThisMonth).toBe(0);
  });

  it('handles a target date in the past', () => {
    const p = goalProgress(goal({ target: rs(1000), targetDate: '2026-11-30' }), '2026-12-11');
    expect(p.overdue).toBe(true);
    expect(p.requiredMonthly).toBe(rs(1000));
    expect(p.onTrack).toBe(false);
  });

  it('says not on track when contributions are too small', () => {
    const p = goalProgress(goal({ target: rs(12000), targetDate: '2027-01-31', monthlyContribution: rs(1000) }), '2026-12-11');
    expect(p.onTrack).toBe(false);
  });

  it('does not call a goal behind when no monthly plan is set', () => {
    const p = goalProgress(goal({ target: rs(60000), initialSaved: rs(5000), targetDate: '2027-06-30' }), '2026-12-11');
    expect(p.onTrack).toBeNull();
    expect(p.requiredMonthly).toBe(rs(7858));
  });

  it('tracks this month’s remaining commitment', () => {
    const g = goal({ target: rs(10000), monthlyContribution: rs(2000), contributions: [{ id: 'x', date: '2026-12-03', amount: rs(500) }] });
    const p = goalProgress(g, '2026-12-11');
    expect(p.contributedThisMonth).toBe(rs(500));
    expect(p.remainingThisMonth).toBe(rs(1500));
  });

  it('does not commit more than what is left to save', () => {
    const g = goal({ target: rs(1000), initialSaved: rs(900), monthlyContribution: rs(500) });
    expect(goalProgress(g, '2026-12-11').remainingThisMonth).toBe(rs(100));
  });
});
