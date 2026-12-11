import { describe, expect, it } from 'vitest';
import { rs, tx } from '../test/factories';
import { buildCategoryMap } from './categories';
import { findDuplicates, isLikelyDuplicate } from './duplicates';
import {
  EMPTY_FILTERS,
  buildTransaction,
  filterTransactions,
  splitShare,
  validateTransactionDraft,
  type TransactionDraft,
} from './transactions';

const categories = buildCategoryMap([]);
const draft = (patch: Partial<TransactionDraft> = {}): TransactionDraft => ({
  type: 'expense',
  amountText: '250',
  categoryId: 'food-delivery',
  date: '2026-12-11',
  description: 'Swiggy',
  paymentMethod: 'upi',
  notes: '',
  splitEnabled: false,
  splitTotalText: '',
  splitPeople: '2',
  ...patch,
});

describe('validateTransactionDraft', () => {
  it('accepts a valid expense', () => {
    const r = validateTransactionDraft(draft({ amountText: '1,250.50' }), categories);
    expect(r).toEqual({
      ok: true,
      value: {
        type: 'expense',
        amount: rs(1250.5),
        categoryId: 'food-delivery',
        date: '2026-12-11',
        description: 'Swiggy',
        paymentMethod: 'upi',
        notes: '',
      },
    });
  });

  it.each([
    [{ amountText: '' }, 'amount'],
    [{ amountText: '0' }, 'amount'],
    [{ amountText: '-5' }, 'amount'],
    [{ amountText: '12.345' }, 'amount'],
    [{ amountText: 'abc' }, 'amount'],
    [{ amountText: '9999999999' }, 'amount'],
    [{ date: '2026-02-30' }, 'date'],
    [{ categoryId: '' }, 'categoryId'],
    [{ type: 'income' as const, categoryId: 'food-delivery' }, 'categoryId'],
    [{ type: 'transfer' as const, description: '' }, 'description'],
  ])('rejects %o', (patch, field) => {
    const r = validateTransactionDraft(draft(patch), categories);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toContain(field);
  });

  it('stores only the user’s share of a split bill', () => {
    const r = validateTransactionDraft(draft({ splitEnabled: true, splitTotalText: '1000', splitPeople: '3' }), categories);
    expect(r.ok && r.value.amount).toBe(33333);
    expect(r.ok && r.value.split).toEqual({ total: rs(1000), people: 3 });
    expect(splitShare(rs(1000), 4)).toBe(rs(250));
  });

  it('validates split input', () => {
    const r = validateTransactionDraft(draft({ splitEnabled: true, splitTotalText: '100', splitPeople: '1' }), categories);
    expect(r.ok).toBe(false);
  });

  it('clears the category for transfers and requires an expense category for refunds', () => {
    const t = validateTransactionDraft(draft({ type: 'transfer', categoryId: 'shopping', description: 'To savings' }), categories);
    expect(t.ok && t.value.categoryId).toBe('');
    const r = validateTransactionDraft(draft({ type: 'refund', categoryId: 'shopping' }), categories);
    expect(r.ok).toBe(true);
  });
});

describe('duplicates', () => {
  const a = tx({ amount: rs(250), date: '2026-12-11', description: 'Swiggy order' });
  it('matches same type, amount, date and similar description', () => {
    expect(isLikelyDuplicate(a, { ...a, description: 'SWIGGY  order!' })).toBe(true);
    expect(isLikelyDuplicate(a, { ...a, description: 'Swiggy' })).toBe(true);
    expect(isLikelyDuplicate(a, { ...a, description: '' })).toBe(true);
  });
  it('does not match different amounts, dates, types or descriptions', () => {
    expect(isLikelyDuplicate(a, { ...a, amount: rs(251) })).toBe(false);
    expect(isLikelyDuplicate(a, { ...a, date: '2026-12-12' })).toBe(false);
    expect(isLikelyDuplicate(a, { ...a, type: 'income' })).toBe(false);
    expect(isLikelyDuplicate(a, { ...a, description: 'Zomato' })).toBe(false);
  });
  it('excludes the transaction being edited', () => {
    expect(findDuplicates(a, [a], a.id)).toEqual([]);
    expect(findDuplicates(a, [a])).toEqual([a]);
  });
});

describe('filterTransactions', () => {
  const list = [
    tx({ amount: rs(100), date: '2026-12-01', description: 'Metro card', categoryId: 'transport', paymentMethod: 'cash' }),
    tx({ amount: rs(250), date: '2026-12-05', description: 'Swiggy', categoryId: 'food-delivery' }),
    tx({ type: 'income', amount: rs(5000), date: '2026-12-03', categoryId: 'allowance' }),
  ];
  it('filters by text, type, category, method and dates, newest first', () => {
    expect(filterTransactions(list, { ...EMPTY_FILTERS, query: 'swig' }, categories)).toHaveLength(1);
    expect(filterTransactions(list, { ...EMPTY_FILTERS, query: 'transport' }, categories)).toHaveLength(1);
    expect(filterTransactions(list, { ...EMPTY_FILTERS, type: 'income' }, categories)).toHaveLength(1);
    expect(filterTransactions(list, { ...EMPTY_FILTERS, paymentMethod: 'cash' }, categories)).toHaveLength(1);
    expect(filterTransactions(list, { ...EMPTY_FILTERS, categoryId: 'food-delivery' }, categories)).toHaveLength(1);
    expect(filterTransactions(list, { ...EMPTY_FILTERS, start: '2026-12-02', end: '2026-12-04' }, categories)).toHaveLength(1);
    expect(filterTransactions(list, EMPTY_FILTERS, categories).map((t) => t.date)).toEqual(['2026-12-05', '2026-12-03', '2026-12-01']);
  });
});

describe('buildTransaction', () => {
  it('keeps id, creation time and recurring link when editing', () => {
    const original = tx({ amount: rs(10), date: '2026-12-01', recurringId: 'r1' });
    const edited = buildTransaction(
      { type: 'expense', amount: rs(20), categoryId: 'shopping', date: '2026-12-02', description: '', paymentMethod: 'upi', notes: '' },
      original,
    );
    expect(edited.id).toBe(original.id);
    expect(edited.createdAt).toBe(original.createdAt);
    expect(edited.recurringId).toBe('r1');
    expect(edited.amount).toBe(rs(20));
  });
});
