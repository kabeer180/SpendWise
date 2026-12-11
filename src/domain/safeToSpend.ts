import { overallBudgetStatus } from './budgets';
import { daysLeftInMonth, monthSummary } from './calculations';
import { monthEnd, monthKey, monthStart } from './dates';
import { goalProgress } from './goals';
import { pendingOccurrences } from './recurring';
import type { ISODate, MonthKey, Paise, PlannedExpense, RecurringItem, SavingsGoal, Settings, Transaction } from './types';

export interface CommitmentLine {
  id: string;
  name: string;
  amount: Paise;
  date?: ISODate;
  overdue?: boolean;
}

export interface SafeToSpend {
  month: MonthKey;
  /** The income figure used: the larger of recorded income this month and expected monthly income. */
  incomeBasis: Paise;
  incomeSource: 'recorded' | 'expected' | 'none';
  recordedIncome: Paise;
  expectedIncome: Paise;
  /** Net spending already recorded this month. */
  spentSoFar: Paise;
  /** incomeBasis − spentSoFar. */
  availableMoney: Paise;
  upcomingBills: CommitmentLine[];
  upcomingBillsTotal: Paise;
  plannedExpenses: CommitmentLine[];
  plannedTotal: Paise;
  savingsCommitments: CommitmentLine[];
  savingsTotal: Paise;
  /** availableMoney − bills − planned − savings. Negative means commitments exceed what's available. */
  safeToSpend: Paise;
  daysLeft: number;
  /** safeToSpend ÷ daysLeft, never below zero. */
  dailyLimit: Paise;
  /** Remaining overall budget for the month, or null when no overall limit is set. */
  remainingBudget: Paise | null;
  /**
   * Daily amount that keeps you within your overall limit, set only when that limit leaves
   * less to spend than safeToSpend does. Null when there is no limit or it isn't the tighter one.
   */
  limitDailyLimit: Paise | null;
}

/**
 * Safe-to-spend for the month containing `todayDate`:
 *
 *   available money (income basis − spent so far)
 *   − upcoming recorded bills (unrecorded recurring expenses due by month end, including overdue ones)
 *   − planned expenses for this month
 *   − savings commitments (this month's planned goal contributions not yet made)
 *
 * Everything comes from what the user recorded in SpendWise. It is not a bank balance.
 */
export function calculateSafeToSpend(input: {
  transactions: readonly Transaction[];
  recurring: readonly RecurringItem[];
  goals: readonly SavingsGoal[];
  planned: readonly PlannedExpense[];
  settings: Settings;
  today: ISODate;
}): SafeToSpend {
  const { transactions, recurring, goals, planned, settings, today } = input;
  const month = monthKey(today);
  const summary = monthSummary(transactions, month);
  const recordedIncome = summary.income;
  const expectedIncome = settings.monthlyIncome;

  let incomeBasis = 0;
  let incomeSource: SafeToSpend['incomeSource'] = 'none';
  if (recordedIncome > 0 || expectedIncome > 0) {
    if (recordedIncome >= expectedIncome) {
      incomeBasis = recordedIncome;
      incomeSource = 'recorded';
    } else {
      incomeBasis = expectedIncome;
      incomeSource = 'expected';
    }
  }

  const end = monthEnd(month);
  const upcomingBills: CommitmentLine[] = [];
  for (const item of recurring) {
    if (item.type !== 'expense') continue;
    for (const occ of pendingOccurrences(item, end)) {
      upcomingBills.push({
        id: `${item.id}:${occ.index}`,
        name: item.name,
        amount: item.amount,
        date: occ.date,
        overdue: occ.date < today,
      });
    }
  }
  upcomingBills.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

  const start = monthStart(month);
  const plannedExpenses: CommitmentLine[] = planned
    .filter((p) => p.date >= start && p.date <= end)
    .map((p) => ({ id: p.id, name: p.name, amount: p.amount, date: p.date, overdue: p.date < today }))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

  const savingsCommitments: CommitmentLine[] = goals
    .map((g) => ({ id: g.id, name: g.name, amount: goalProgress(g, today).remainingThisMonth }))
    .filter((c) => c.amount > 0);

  const upcomingBillsTotal = upcomingBills.reduce((s, b) => s + b.amount, 0);
  const plannedTotal = plannedExpenses.reduce((s, p) => s + p.amount, 0);
  const savingsTotal = savingsCommitments.reduce((s, c) => s + c.amount, 0);
  const availableMoney = incomeBasis - summary.expenses;
  const safeToSpend = availableMoney - upcomingBillsTotal - plannedTotal - savingsTotal;
  const daysLeft = daysLeftInMonth(today);
  const overall = overallBudgetStatus(transactions, settings, month);
  const remainingBudget = overall ? overall.remaining : null;
  const limitIsTighter = remainingBudget !== null && remainingBudget < safeToSpend;

  return {
    month,
    incomeBasis,
    incomeSource,
    recordedIncome,
    expectedIncome,
    spentSoFar: summary.expenses,
    availableMoney,
    upcomingBills,
    upcomingBillsTotal,
    plannedExpenses,
    plannedTotal,
    savingsCommitments,
    savingsTotal,
    safeToSpend,
    daysLeft,
    dailyLimit: safeToSpend > 0 ? Math.floor(safeToSpend / daysLeft) : 0,
    remainingBudget,
    limitDailyLimit: limitIsTighter ? Math.floor(Math.max(0, remainingBudget) / daysLeft) : null,
  };
}
