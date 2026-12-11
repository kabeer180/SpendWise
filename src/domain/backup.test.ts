import { describe, expect, it } from 'vitest';
import { appData, goal, recurring, rs, tx } from '../test/factories';
import { BackupError, createBackup, parseBackup } from './backup';
import { DEFAULT_SETTINGS } from './types';

const data = appData({
  transactions: [tx({ amount: rs(250), date: '2026-12-01', split: { total: rs(500), people: 2 } })],
  recurring: [recurring({ amount: rs(199), startDate: '2026-12-05' })],
  goals: [goal({ target: rs(1000), contributions: [{ id: 'c1', date: '2026-12-01', amount: rs(100) }], targetDate: '2027-01-31' })],
  budgets: [{ categoryId: 'shopping', amount: rs(2000), since: '2026-12' }],
  planned: [{ id: 'p1', name: 'Gift', amount: rs(500), date: '2026-12-24', categoryId: 'gifts' }],
  customCategories: [{ id: 'custom-pets', name: 'Pets', kind: 'expense', color: '#123456', discretionary: false, builtIn: false }],
  settings: { ...DEFAULT_SETTINGS, monthlyIncome: rs(20000), theme: 'dark' },
  insightFeedback: { 'food-increase:2026-12': 'justified' },
});

describe('backup', () => {
  it('round-trips all data exactly', () => {
    const text = JSON.stringify(createBackup(data));
    expect(parseBackup(text)).toEqual(data);
  });

  it.each([
    ['not json', 'not valid JSON'],
    ['{"hello":1}', 'not a SpendWise backup'],
    ['{"format":"spendwise-backup","version":99,"data":{}}', 'newer version'],
  ])('rejects %s', (text, message) => {
    expect(() => parseBackup(text)).toThrow(message);
  });

  it('rejects invalid records with a readable message', () => {
    const bad = createBackup({ ...data, transactions: [{ ...data.transactions[0]!, amount: 12.5 }] });
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify(bad))).toThrow('Transaction 1: "amount" must be a whole number of paise.');
    const badDate = createBackup({ ...data, transactions: [{ ...data.transactions[0]!, date: '2026-02-31' }] });
    expect(() => parseBackup(JSON.stringify(badDate))).toThrow('"date" must be a date');
  });

  it('rejects duplicate ids and clashing category ids', () => {
    const dup = createBackup({ ...data, transactions: [data.transactions[0]!, data.transactions[0]!] });
    expect(() => parseBackup(JSON.stringify(dup))).toThrow('duplicate id');
    const clash = createBackup({ ...data, customCategories: [{ ...data.customCategories[0]!, id: 'shopping' }] });
    expect(() => parseBackup(JSON.stringify(clash))).toThrow('clashes');
  });
});
