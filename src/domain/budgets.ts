import { categorySpendInMonth, monthSummary } from './calculations';
import { addMonthsToKey } from './dates';
import type { CategoryBudget, MonthKey, Paise, Settings, Transaction } from './types';

/** Warning levels shown when spending reaches 50%, 75%, 90% and 100% of a budget. */
export type BudgetLevel = 'ok' | 'half' | 'warning' | 'danger' | 'over';

export const BUDGET_THRESHOLDS: ReadonlyArray<{ percent: number; level: BudgetLevel; label: string }> = [
  { percent: 100, level: 'over', label: 'Budget used up' },
  { percent: 90, level: 'danger', label: '90% used' },
  { percent: 75, level: 'warning', label: '75% used' },
  { percent: 50, level: 'half', label: 'Half used' },
];

export function budgetLevel(spent: Paise, limit: Paise): BudgetLevel {
  if (limit <= 0) return spent > 0 ? 'over' : 'ok';
  const percent = (spent / limit) * 100;
  for (const t of BUDGET_THRESHOLDS) if (percent >= t.percent) return t.level;
  return 'ok';
}

export function budgetLevelLabel(level: BudgetLevel, spent: Paise, limit: Paise): string {
  if (level === 'over') return spent > limit ? 'Over budget' : 'Budget used up';
  return BUDGET_THRESHOLDS.find((t) => t.level === level)?.label ?? 'On track';
}

export interface BudgetStatus {
  /** The budget set by the user. */
  base: Paise;
  /** Unused budget carried from last month (only when carry-forward is on). */
  carriedForward: Paise;
  /** base + carriedForward. */
  limit: Paise;
  spent: Paise;
  /** limit − spent; negative when overspent. */
  remaining: Paise;
  /** spent ÷ limit × 100 (0 when limit is 0). */
  percent: number;
  level: BudgetLevel;
}

function status(base: Paise, carried: Paise, spent: Paise): BudgetStatus {
  const limit = base + carried;
  return {
    base,
    carriedForward: carried,
    limit,
    spent,
    remaining: limit - spent,
    percent: limit > 0 ? (spent / limit) * 100 : 0,
    level: budgetLevel(spent, limit),
  };
}

/**
 * Status of one category budget for a month.
 * Carry-forward adds last month's unused amount (never a negative amount), and only when the
 * budget already existed last month — so a new budget never gets an invented bonus.
 */
export function categoryBudgetStatus(
  transactions: readonly Transaction[],
  budget: CategoryBudget,
  month: MonthKey,
  carryForward: boolean,
): BudgetStatus {
  const spent = categorySpendInMonth(transactions, month, [budget.categoryId]);
  let carried = 0;
  const prev = addMonthsToKey(month, -1);
  if (carryForward && budget.since <= prev) {
    const prevSpent = categorySpendInMonth(transactions, prev, [budget.categoryId]);
    carried = Math.max(0, budget.amount - prevSpent);
  }
  return status(budget.amount, carried, spent);
}

/** Status of the overall monthly spending limit, or null when no limit is set. */
export function overallBudgetStatus(
  transactions: readonly Transaction[],
  settings: Settings,
  month: MonthKey,
): BudgetStatus | null {
  if (settings.overallLimit <= 0) return null;
  const spent = monthSummary(transactions, month).expenses;
  let carried = 0;
  const prev = addMonthsToKey(month, -1);
  if (settings.carryForward && settings.overallLimitSince !== null && settings.overallLimitSince <= prev) {
    const prevSpent = monthSummary(transactions, prev).expenses;
    carried = Math.max(0, settings.overallLimit - prevSpent);
  }
  return status(settings.overallLimit, carried, spent);
}

/** Sum of all category budgets (without carry-forward). */
export function totalCategoryBudgets(budgets: readonly CategoryBudget[]): Paise {
  return budgets.reduce((s, b) => s + b.amount, 0);
}
