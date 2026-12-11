import type { AppData, RecurringItem, SavingsGoal, Transaction } from '../domain/types';
import { emptyAppData } from '../domain/types';

let counter = 0;

export function tx(partial: Partial<Transaction> & Pick<Transaction, 'amount' | 'date'>): Transaction {
  counter++;
  return {
    id: `t${counter}`,
    type: 'expense',
    categoryId: partial.type === 'income' ? 'allowance' : partial.type === 'transfer' ? '' : 'shopping',
    description: '',
    paymentMethod: 'upi',
    notes: '',
    createdAt: `2026-01-01T00:00:${String(counter % 60).padStart(2, '0')}.000Z`,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

export function recurring(partial: Partial<RecurringItem> & Pick<RecurringItem, 'amount' | 'startDate'>): RecurringItem {
  counter++;
  return {
    id: `r${counter}`,
    name: 'Netflix',
    type: 'expense',
    categoryId: 'subscriptions',
    paymentMethod: 'upi',
    frequency: 'monthly',
    nextIndex: 0,
    isSubscription: true,
    flaggedForReview: false,
    active: true,
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

export function goal(partial: Partial<SavingsGoal> & Pick<SavingsGoal, 'target'>): SavingsGoal {
  counter++;
  return {
    id: `g${counter}`,
    name: 'New laptop',
    initialSaved: 0,
    contributions: [],
    targetDate: null,
    monthlyContribution: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

export function appData(partial: Partial<AppData> = {}): AppData {
  return { ...emptyAppData(), ...partial };
}

/** ₹ to paise, for readable tests. */
export const rs = (rupees: number) => Math.round(rupees * 100);
