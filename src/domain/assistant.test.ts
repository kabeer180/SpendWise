import { describe, expect, it } from 'vitest';
import { appData, goal, rs, tx } from '../test/factories';
import { answerQuestion } from './assistant';
import { DEFAULT_SETTINGS } from './types';

const today = '2026-12-20';
const data = appData({
  transactions: [
    tx({ type: 'income', amount: rs(20000), date: '2026-12-01', categoryId: 'allowance' }),
    tx({ amount: rs(3000), date: '2026-12-02', categoryId: 'shopping' }),
    tx({ amount: rs(1200), date: '2026-12-03', categoryId: 'food-delivery' }),
    tx({ amount: rs(800), date: '2026-12-04', categoryId: 'groceries' }),
    tx({ type: 'refund', amount: rs(500), date: '2026-12-05', categoryId: 'shopping' }),
    tx({ amount: rs(1000), date: '2026-11-02', categoryId: 'shopping' }),
    tx({ amount: rs(400), date: '2026-11-03', categoryId: 'food-delivery' }),
  ],
  goals: [goal({ name: 'Laptop', target: rs(60000), initialSaved: rs(12000), targetDate: '2027-05-31' })],
  settings: { ...DEFAULT_SETTINGS, overallLimit: rs(10000), overallLimitSince: '2026-11' },
});

const ask = (q: string) => answerQuestion(q, data, today);

describe('answerQuestion', () => {
  it('answers total spending this month (net of refunds)', () => {
    expect(ask('How much did I spend this month?').answer).toBe('You spent ₹4,500 this month.');
  });
  it('answers spending last month', () => {
    expect(ask('how much did i spend last month').answer).toBe('You spent ₹1,400 last month (November 2026).');
  });
  it('answers where most money went', () => {
    expect(ask('Where did most of my money go?').answer).toMatch(/^Most of your money this month went to Shopping: ₹2,500 \(56% of spending\)\.$/);
  });
  it('answers spending on food as a group', () => {
    expect(ask('How much did I spend on food?').answer).toBe('You spent ₹2,000 on food (delivery, eating out and groceries) this month.');
  });
  it('answers spending on a single category by alias', () => {
    expect(ask('how much on swiggy this month').answer).toBe('You spent ₹1,200 on food delivery this month.');
  });
  it('answers which category increased the most', () => {
    expect(ask('Which category increased the most?').answer).toMatch(/^Shopping increased the most/);
  });
  it('estimates savings from a percentage cut', () => {
    const a = ask('How much could I save by reducing shopping expenses by 20%?');
    expect(a.answer).toBe('Reducing shopping by 20% could save about ₹200 a month, or ₹2,400 a year.');
    expect(a.details.join(' ')).toMatch(/not money already saved/);
  });
  it('answers the budget question', () => {
    expect(ask('Am I within my monthly budget?').answer).toBe("Yes. You've spent ₹4,500 of your ₹10,000 monthly limit, leaving ₹5,500.");
  });
  it('answers the goal question', () => {
    expect(ask('How much should I save every month to reach my goal?').answer).toBe('To reach "Laptop" on time, save ₹8,000 every month.');
  });
  it('answers safe to spend', () => {
    expect(ask('how much is safe to spend').answer).toMatch(/^You can safely spend about ₹15,500/);
  });
  it('falls back to example questions', () => {
    const a = ask('what is the meaning of life');
    expect(a.answer).toMatch(/didn't understand/);
    expect(a.details.length).toBeGreaterThan(3);
  });
  it('never invents numbers when there is no data', () => {
    const a = answerQuestion('How much did I spend this month?', appData(), today);
    expect(a.answer).toMatch(/haven't added any data/);
    expect(answerQuestion('how much did i spend on food in march', data, today).answer).toMatch(/haven't recorded/);
  });
});
