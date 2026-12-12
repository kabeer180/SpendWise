/**
 * SpendWise data model.
 *
 * Conventions used everywhere in the app:
 * - Money is stored as integer paise (₹1 = 100 paise) to avoid floating point errors.
 * - Calendar dates are local-date strings in the form YYYY-MM-DD (no time, no timezone).
 * - Months are keys in the form YYYY-MM.
 */

export type ISODate = string; // YYYY-MM-DD
export type MonthKey = string; // YYYY-MM
export type Paise = number; // integer

export const TRANSACTION_TYPES = ['expense', 'income', 'refund', 'transfer'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const PAYMENT_METHODS = ['upi', 'cash', 'debit_card', 'credit_card', 'bank_transfer'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type CategoryKind = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  /** Discretionary categories are the ones where cutting back is usually realistic. */
  discretionary: boolean;
  builtIn: boolean;
}

export interface SplitInfo {
  /** Full bill amount in paise. The transaction amount is the user's own share. */
  total: Paise;
  /** Number of people sharing the bill, including the user. */
  people: number;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  /** Always positive. For split expenses this is the user's share. */
  amount: Paise;
  /** Category id. Transfers have no category (empty string). Refunds use an expense category. */
  categoryId: string;
  date: ISODate;
  description: string;
  paymentMethod: PaymentMethod;
  notes: string;
  split?: SplitInfo;
  /** Set when the transaction was recorded from a recurring item. */
  recurringId?: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export const FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export interface RecurringItem {
  id: string;
  name: string;
  type: 'expense' | 'income';
  amount: Paise;
  categoryId: string;
  paymentMethod: PaymentMethod;
  frequency: Frequency;
  /** First due date. Later due dates are calculated from it so month-end dates never drift. */
  startDate: ISODate;
  /** Index of the next occurrence that has not been recorded or skipped yet (0 = startDate). */
  nextIndex: number;
  isSubscription: boolean;
  /** User marked this item for review. */
  flaggedForReview: boolean;
  active: boolean;
  notes: string;
  createdAt: string;
}

export interface GoalContribution {
  id: string;
  date: ISODate;
  amount: Paise; // positive adds, negative withdraws
}

export interface SavingsGoal {
  id: string;
  name: string;
  target: Paise;
  /** Amount already saved before contributions were tracked in SpendWise. */
  initialSaved: Paise;
  contributions: GoalContribution[];
  targetDate: ISODate | null;
  monthlyContribution: Paise;
  createdAt: string;
}

export interface CategoryBudget {
  categoryId: string;
  amount: Paise;
  /** First month this budget applies to; used so carry-forward never invents unused budget. */
  since: MonthKey;
}

export interface PlannedExpense {
  id: string;
  name: string;
  amount: Paise;
  date: ISODate;
  categoryId: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings {
  /** Expected monthly income or allowance. 0 = not set. */
  monthlyIncome: Paise;
  /** Overall monthly spending limit. 0 = not set. */
  overallLimit: Paise;
  overallLimitSince: MonthKey | null;
  carryForward: boolean;
  theme: ThemePreference;
  lastPaymentMethod: PaymentMethod;
  /** Purchases at or below this amount count as "small" for the repeated-purchase insight. */
  smallPurchaseThreshold: Paise;
  /** When a backup was last downloaded (ISO timestamp), or null if never. */
  lastBackupAt: string | null;
  /** The backup reminder stays hidden until this date. */
  backupReminderSnoozedUntil: ISODate | null;
}

export type InsightFeedback = 'useful' | 'unnecessary' | 'justified';

export interface AppData {
  transactions: Transaction[];
  recurring: RecurringItem[];
  goals: SavingsGoal[];
  budgets: CategoryBudget[];
  planned: PlannedExpense[];
  customCategories: Category[];
  settings: Settings;
  insightFeedback: Record<string, InsightFeedback>;
}

export const DEFAULT_SETTINGS: Settings = {
  monthlyIncome: 0,
  overallLimit: 0,
  overallLimitSince: null,
  carryForward: false,
  theme: 'system',
  lastPaymentMethod: 'upi',
  smallPurchaseThreshold: 20000, // ₹200
  lastBackupAt: null,
  backupReminderSnoozedUntil: null,
};

export function emptyAppData(): AppData {
  return {
    transactions: [],
    recurring: [],
    goals: [],
    budgets: [],
    planned: [],
    customCategories: [],
    settings: { ...DEFAULT_SETTINGS },
    insightFeedback: {},
  };
}
