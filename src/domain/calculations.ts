import {
  addDays,
  addMonthsToKey,
  daysBetween,
  daysInMonthKey,
  financialYear,
  makeDate,
  monthEnd,
  monthKey,
  monthStart,
  parts,
  startOfWeek,
} from './dates';
import { percentOf } from './money';
import type { ISODate, MonthKey, Paise, Transaction } from './types';

/**
 * Core financial calculations. Pure functions only: no React, no storage.
 *
 * How each transaction type counts:
 * - expense:  adds to spending in its category.
 * - refund:   money back for an earlier purchase; reduces spending in its category in the month
 *             it was received. It is NOT income.
 * - income:   adds to income.
 * - transfer: moving your own money (e.g. bank to wallet, or into savings). Counted in neither
 *             income nor spending.
 */

export interface PeriodSummary {
  income: Paise;
  /** Net spending = expenses − refunds. */
  expenses: Paise;
  grossExpenses: Paise;
  refunds: Paise;
  transfers: Paise;
  /** income − net spending. Can be negative. */
  savings: Paise;
  /** savings ÷ income × 100, or null when there is no income. */
  savingsRate: number | null;
  transactionCount: number;
}

export function inRange(tx: Transaction, start: ISODate, end: ISODate): boolean {
  return tx.date >= start && tx.date <= end;
}

export function transactionsInRange(transactions: readonly Transaction[], start: ISODate, end: ISODate): Transaction[] {
  return transactions.filter((t) => inRange(t, start, end));
}

/** Signed effect of a transaction on spending (expense +, refund −, others 0). */
export function spendingEffect(tx: Transaction): Paise {
  if (tx.type === 'expense') return tx.amount;
  if (tx.type === 'refund') return -tx.amount;
  return 0;
}

export function summarize(transactions: readonly Transaction[], start: ISODate, end: ISODate): PeriodSummary {
  let income = 0;
  let grossExpenses = 0;
  let refunds = 0;
  let transfers = 0;
  let transactionCount = 0;
  for (const t of transactions) {
    if (!inRange(t, start, end)) continue;
    transactionCount++;
    switch (t.type) {
      case 'income':
        income += t.amount;
        break;
      case 'expense':
        grossExpenses += t.amount;
        break;
      case 'refund':
        refunds += t.amount;
        break;
      case 'transfer':
        transfers += t.amount;
        break;
    }
  }
  const expenses = grossExpenses - refunds;
  const savings = income - expenses;
  return {
    income,
    expenses,
    grossExpenses,
    refunds,
    transfers,
    savings,
    savingsRate: percentOf(savings, income),
    transactionCount,
  };
}

export function monthSummary(transactions: readonly Transaction[], month: MonthKey): PeriodSummary {
  return summarize(transactions, monthStart(month), monthEnd(month));
}

export interface CategoryTotal {
  categoryId: string;
  amount: Paise; // net spending (expenses − refunds)
  count: number; // number of expense transactions
}

/** Net spending per category, largest first. Categories with zero net spending are omitted. */
export function spendingByCategory(transactions: readonly Transaction[], start: ISODate, end: ISODate): CategoryTotal[] {
  const totals = new Map<string, CategoryTotal>();
  for (const t of transactions) {
    if (!inRange(t, start, end)) continue;
    const effect = spendingEffect(t);
    if (effect === 0) continue;
    const entry = totals.get(t.categoryId) ?? { categoryId: t.categoryId, amount: 0, count: 0 };
    entry.amount += effect;
    if (t.type === 'expense') entry.count++;
    totals.set(t.categoryId, entry);
  }
  return [...totals.values()].filter((c) => c.amount !== 0).sort((a, b) => b.amount - a.amount);
}

export function categorySpendInMonth(transactions: readonly Transaction[], month: MonthKey, categoryIds: readonly string[]): Paise {
  const ids = new Set(categoryIds);
  let total = 0;
  const start = monthStart(month);
  const end = monthEnd(month);
  for (const t of transactions) {
    if (ids.has(t.categoryId) && inRange(t, start, end)) total += spendingEffect(t);
  }
  return total;
}

export interface MonthPoint {
  month: MonthKey;
  income: Paise;
  expenses: Paise;
  savings: Paise;
  savingsRate: number | null;
}

export function monthlySeries(transactions: readonly Transaction[], months: readonly MonthKey[]): MonthPoint[] {
  return months.map((month) => {
    const s = monthSummary(transactions, month);
    return { month, income: s.income, expenses: s.expenses, savings: s.savings, savingsRate: s.savingsRate };
  });
}

export function spendingOn(transactions: readonly Transaction[], date: ISODate): Paise {
  let total = 0;
  for (const t of transactions) if (t.date === date) total += spendingEffect(t);
  return total;
}

export function spendingBetween(transactions: readonly Transaction[], start: ISODate, end: ISODate): Paise {
  let total = 0;
  for (const t of transactions) if (inRange(t, start, end)) total += spendingEffect(t);
  return total;
}

export interface SpendingPace {
  today: Paise;
  thisWeek: Paise; // Monday..today
  last7Days: Paise; // today and the 6 days before
  monthToDate: Paise;
  /** Average net spending per elapsed day this month (rounded to paise). */
  dailyAverage: Paise;
  daysElapsed: number;
  daysInMonth: number;
}

export function spendingPace(transactions: readonly Transaction[], todayDate: ISODate): SpendingPace {
  const month = monthKey(todayDate);
  const daysElapsed = parts(todayDate).day;
  const monthToDate = spendingBetween(transactions, monthStart(month), todayDate);
  return {
    today: spendingOn(transactions, todayDate),
    thisWeek: spendingBetween(transactions, startOfWeek(todayDate), todayDate),
    last7Days: spendingBetween(transactions, addDays(todayDate, -6), todayDate),
    monthToDate,
    dailyAverage: Math.round(monthToDate / daysElapsed),
    daysElapsed,
    daysInMonth: daysInMonthKey(month),
  };
}

export interface Change {
  current: Paise;
  previous: Paise;
  difference: Paise;
  /** Percentage change, or null when the previous value was zero. */
  percent: number | null;
}

export function change(current: Paise, previous: Paise): Change {
  return {
    current,
    previous,
    difference: current - previous,
    percent: previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100,
  };
}

export interface MonthComparison {
  income: Change;
  expenses: Change;
  savings: Change;
  /** Spending in the same number of days at the start of the previous month (fair mid-month comparison). */
  expensesSamePeriod: Change;
}

/**
 * Compares a month with the previous one. When `todayDate` falls inside `month`, the
 * same-period comparison uses the first N days of both months, which is fairer mid-month.
 */
export function compareWithPreviousMonth(transactions: readonly Transaction[], month: MonthKey, todayDate: ISODate): MonthComparison {
  const prev = addMonthsToKey(month, -1);
  const cur = monthSummary(transactions, month);
  const before = monthSummary(transactions, prev);
  let elapsed = daysInMonthKey(month);
  if (monthKey(todayDate) === month) elapsed = parts(todayDate).day;
  const prevDays = Math.min(elapsed, daysInMonthKey(prev));
  const prevParts = parts(monthStart(prev));
  const prevCutoff = makeDate(prevParts.year, prevParts.month, prevDays);
  const curCutoff = monthKey(todayDate) === month ? todayDate : monthEnd(month);
  return {
    income: change(cur.income, before.income),
    expenses: change(cur.expenses, before.expenses),
    savings: change(cur.savings, before.savings),
    expensesSamePeriod: change(
      spendingBetween(transactions, monthStart(month), curCutoff),
      spendingBetween(transactions, monthStart(prev), prevCutoff),
    ),
  };
}

export function calendarYearSummary(transactions: readonly Transaction[], year: number): PeriodSummary {
  return summarize(transactions, makeDate(year, 1, 1), makeDate(year, 12, 31));
}

export function financialYearSummary(transactions: readonly Transaction[], dateInYear: ISODate): PeriodSummary & { label: string } {
  const fy = financialYear(dateInYear);
  return { ...summarize(transactions, fy.start, fy.end), label: fy.label };
}

/** Months (ascending) that contain at least one transaction. */
export function monthsWithData(transactions: readonly Transaction[]): MonthKey[] {
  const set = new Set<MonthKey>();
  for (const t of transactions) set.add(monthKey(t.date));
  return [...set].sort();
}

/** Number of days from date until the end of its month, including the date itself. */
export function daysLeftInMonth(date: ISODate): number {
  return daysBetween(date, monthEnd(monthKey(date))) + 1;
}
