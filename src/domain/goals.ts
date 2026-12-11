import { addMonthsToKey, monthKey, monthsBetweenKeys } from './dates';
import type { ISODate, MonthKey, Paise, SavingsGoal } from './types';

export function savedAmount(goal: SavingsGoal): Paise {
  return goal.initialSaved + goal.contributions.reduce((s, c) => s + c.amount, 0);
}

export interface GoalProgress {
  saved: Paise;
  remaining: Paise;
  /** 0–100. */
  percent: number;
  complete: boolean;
  /** Number of monthly contributions left before the target month (including this month). */
  monthsLeft: number | null;
  /** Amount to save each month to reach the target on time (rounded up to the rupee). */
  requiredMonthly: Paise | null;
  overdue: boolean;
  /** Whether the planned monthly contribution is enough to reach the target on time. */
  onTrack: boolean | null;
  /** Month the goal will be reached at the planned contribution, or null if no contribution is planned. */
  projectedMonth: MonthKey | null;
  contributedThisMonth: Paise;
  /** Part of this month's planned contribution not yet saved. */
  remainingThisMonth: Paise;
}

function roundUpToRupee(paise: Paise): Paise {
  return Math.ceil(paise / 100) * 100;
}

export function goalProgress(goal: SavingsGoal, todayDate: ISODate): GoalProgress {
  const saved = savedAmount(goal);
  const remaining = Math.max(0, goal.target - saved);
  const complete = goal.target > 0 && remaining === 0;
  const percent = goal.target > 0 ? Math.min(100, Math.max(0, (saved / goal.target) * 100)) : 0;
  const currentMonth = monthKey(todayDate);

  const contributedThisMonth = goal.contributions
    .filter((c) => monthKey(c.date) === currentMonth)
    .reduce((s, c) => s + c.amount, 0);

  let monthsLeft: number | null = null;
  let requiredMonthly: Paise | null = null;
  let overdue = false;
  if (goal.targetDate) {
    if (goal.targetDate < todayDate) {
      overdue = !complete;
      monthsLeft = 0;
      requiredMonthly = remaining;
    } else {
      monthsLeft = monthsBetweenKeys(currentMonth, monthKey(goal.targetDate)) + 1;
      requiredMonthly = roundUpToRupee(remaining / monthsLeft);
    }
  }

  let projectedMonth: MonthKey | null = null;
  if (complete) projectedMonth = currentMonth;
  else if (goal.monthlyContribution > 0) {
    // Start counting from this month unless this month's contribution is already made.
    const startOffset = contributedThisMonth >= goal.monthlyContribution ? 1 : 0;
    const monthsNeeded = Math.ceil(remaining / goal.monthlyContribution);
    projectedMonth = addMonthsToKey(currentMonth, startOffset + monthsNeeded - 1);
  }

  let onTrack: boolean | null = null;
  if (complete) onTrack = true;
  else if (overdue) onTrack = false;
  else if (goal.targetDate && projectedMonth) onTrack = projectedMonth <= monthKey(goal.targetDate);
  // With a target date but no monthly plan there is nothing to be behind on yet, so leave it unknown.

  const remainingThisMonth = complete
    ? 0
    : Math.max(0, Math.min(goal.monthlyContribution, remaining) - Math.max(0, contributedThisMonth));

  return {
    saved,
    remaining,
    percent,
    complete,
    monthsLeft,
    requiredMonthly,
    overdue,
    onTrack,
    projectedMonth,
    contributedThisMonth,
    remainingThisMonth,
  };
}
