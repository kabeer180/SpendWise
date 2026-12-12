import { isValidDate } from './dates';
import { parseAmount } from './money';
import type { Category, ISODate, Paise, PaymentMethod, SplitInfo, Transaction, TransactionType } from './types';
import { PAYMENT_METHODS, TRANSACTION_TYPES } from './types';

export const MAX_AMOUNT: Paise = 100_00_00_000_00; // ₹10 crore per transaction (10,000,000,000 paise)
export const MAX_TEXT = 200;
export const MAX_NOTES = 1000;

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const TYPE_LABELS: Record<TransactionType, string> = {
  expense: 'Expense',
  income: 'Income',
  refund: 'Refund',
  transfer: 'Transfer',
};

/** Raw values from the transaction form. */
export interface TransactionDraft {
  type: TransactionType;
  amountText: string;
  categoryId: string;
  date: string;
  description: string;
  paymentMethod: PaymentMethod;
  notes: string;
  splitEnabled: boolean;
  splitTotalText: string;
  splitPeople: string;
}

export interface ValidatedTransaction {
  type: TransactionType;
  amount: Paise;
  categoryId: string;
  date: ISODate;
  description: string;
  paymentMethod: PaymentMethod;
  notes: string;
  split?: SplitInfo;
}

export type DraftErrors = Partial<Record<'amount' | 'categoryId' | 'date' | 'description' | 'notes' | 'split' | 'type' | 'paymentMethod', string>>;

/** Share of a split bill: total ÷ people, rounded to the nearest paisa. */
export function splitShare(total: Paise, people: number): Paise {
  return Math.round(total / people);
}

export function validateTransactionDraft(
  draft: TransactionDraft,
  categories: Map<string, Category>,
): { ok: true; value: ValidatedTransaction } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  if (!TRANSACTION_TYPES.includes(draft.type)) errors.type = 'Choose a transaction type.';
  if (!PAYMENT_METHODS.includes(draft.paymentMethod)) errors.paymentMethod = 'Choose a payment method.';

  let amount = 0;
  let split: SplitInfo | undefined;
  if (draft.type === 'expense' && draft.splitEnabled) {
    const total = parseAmount(draft.splitTotalText);
    const people = Number(draft.splitPeople);
    if (!total || total.negative || total.paise <= 0) errors.split = 'Enter the full bill amount.';
    else if (!Number.isInteger(people) || people < 2 || people > 100) errors.split = 'Split between 2 and 100 people.';
    else if (total.paise > MAX_AMOUNT) errors.split = 'That amount is too large.';
    else {
      split = { total: total.paise, people };
      amount = splitShare(total.paise, people);
      if (amount <= 0) errors.split = 'Your share must be more than ₹0.';
    }
  } else {
    const parsed = parseAmount(draft.amountText);
    if (!draft.amountText.trim()) errors.amount = 'Enter an amount.';
    else if (!parsed) errors.amount = 'Enter a valid amount, like 250 or 1,250.50.';
    else if (parsed.negative) errors.amount = 'Enter the amount without a minus sign. Choose the type instead.';
    else if (parsed.paise <= 0) errors.amount = 'Amount must be more than ₹0.';
    else if (parsed.paise > MAX_AMOUNT) errors.amount = 'That amount is too large.';
    else amount = parsed.paise;
  }

  let categoryId = draft.categoryId;
  if (draft.type === 'transfer') {
    categoryId = '';
  } else {
    const category = categories.get(categoryId);
    const expectedKind = draft.type === 'income' ? 'income' : 'expense';
    if (!category) errors.categoryId = 'Choose a category.';
    else if (category.kind !== expectedKind) {
      errors.categoryId = draft.type === 'income' ? 'Choose an income category.' : 'Choose a spending category.';
    }
  }

  if (!isValidDate(draft.date)) errors.date = 'Enter a valid date.';
  const description = draft.description.trim();
  if (description.length > MAX_TEXT) errors.description = `Keep it under ${MAX_TEXT} characters.`;
  if (draft.type === 'transfer' && !description) errors.description = 'Describe the transfer, e.g. "Bank to savings".';
  const notes = draft.notes.trim();
  if (notes.length > MAX_NOTES) errors.notes = `Keep notes under ${MAX_NOTES} characters.`;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const value: ValidatedTransaction = {
    type: draft.type,
    amount,
    categoryId,
    date: draft.date,
    description,
    paymentMethod: draft.paymentMethod,
    notes,
  };
  if (split) value.split = split;
  return { ok: true, value };
}

export interface TransactionFilters {
  query: string;
  type: TransactionType | 'all';
  categoryId: string | 'all';
  paymentMethod: PaymentMethod | 'all';
  start: ISODate | '';
  end: ISODate | '';
}

export const EMPTY_FILTERS: TransactionFilters = {
  query: '',
  type: 'all',
  categoryId: 'all',
  paymentMethod: 'all',
  start: '',
  end: '',
};

export function hasActiveFilters(f: TransactionFilters): boolean {
  return f.query.trim() !== '' || f.type !== 'all' || f.categoryId !== 'all' || f.paymentMethod !== 'all' || f.start !== '' || f.end !== '';
}

/** Newest first; ties broken by creation time so the order is stable. */
export function sortTransactions(list: readonly Transaction[]): Transaction[] {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export function filterTransactions(
  list: readonly Transaction[],
  filters: TransactionFilters,
  categories: Map<string, Category>,
): Transaction[] {
  const q = filters.query.trim().toLowerCase();
  return sortTransactions(
    list.filter((t) => {
      if (filters.type !== 'all' && t.type !== filters.type) return false;
      if (filters.categoryId !== 'all' && t.categoryId !== filters.categoryId) return false;
      if (filters.paymentMethod !== 'all' && t.paymentMethod !== filters.paymentMethod) return false;
      if (filters.start && t.date < filters.start) return false;
      if (filters.end && t.date > filters.end) return false;
      if (q) {
        const categoryName = categories.get(t.categoryId)?.name.toLowerCase() ?? '';
        const amountText = (t.amount / 100).toString();
        const haystack = `${t.description} ${t.notes} ${categoryName} ${amountText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    }),
  );
}

export function buildTransaction(value: ValidatedTransaction, existing?: Transaction): Transaction {
  const now = new Date().toISOString();
  const tx: Transaction = {
    id: existing?.id ?? createId(),
    type: value.type,
    amount: value.amount,
    categoryId: value.categoryId,
    date: value.date,
    description: value.description,
    paymentMethod: value.paymentMethod,
    notes: value.notes,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (value.split) tx.split = value.split;
  if (existing?.recurringId) tx.recurringId = existing.recurringId;
  return tx;
}
