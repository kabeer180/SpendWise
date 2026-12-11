import { daysBetween, occurrenceDate } from './dates';
import type { Frequency, ISODate, Paise, RecurringItem } from './types';

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  yearly: 'Yearly',
};

/** Average monthly cost: weekly × 52 ÷ 12, quarterly ÷ 3, yearly ÷ 12. Rounded to the paisa. */
export function monthlyCost(item: Pick<RecurringItem, 'amount' | 'frequency'>): Paise {
  switch (item.frequency) {
    case 'weekly':
      return Math.round((item.amount * 52) / 12);
    case 'monthly':
      return item.amount;
    case 'quarterly':
      return Math.round(item.amount / 3);
    case 'yearly':
      return Math.round(item.amount / 12);
  }
}

/** Cost over a full year: weekly × 52, monthly × 12, quarterly × 4, yearly × 1. */
export function annualCost(item: Pick<RecurringItem, 'amount' | 'frequency'>): Paise {
  switch (item.frequency) {
    case 'weekly':
      return item.amount * 52;
    case 'monthly':
      return item.amount * 12;
    case 'quarterly':
      return item.amount * 4;
    case 'yearly':
      return item.amount;
  }
}

export function nextDueDate(item: Pick<RecurringItem, 'startDate' | 'frequency' | 'nextIndex'>): ISODate {
  return occurrenceDate(item.startDate, item.frequency, item.nextIndex);
}

export interface Occurrence {
  item: RecurringItem;
  index: number;
  date: ISODate;
}

const MAX_OCCURRENCES = 500;

/** Unrecorded occurrences of an item due on or before `end` (oldest first). */
export function pendingOccurrences(item: RecurringItem, end: ISODate): Occurrence[] {
  const out: Occurrence[] = [];
  if (!item.active) return out;
  for (let i = item.nextIndex; out.length < MAX_OCCURRENCES; i++) {
    const date = occurrenceDate(item.startDate, item.frequency, i);
    if (date > end) break;
    out.push({ item, index: i, date });
  }
  return out;
}

/** Items with at least one occurrence due on or before today that has not been recorded or skipped. */
export function dueItems(items: readonly RecurringItem[], todayDate: ISODate): Occurrence[] {
  const out: Occurrence[] = [];
  for (const item of items) {
    if (!item.active) continue;
    const date = nextDueDate(item);
    if (date <= todayDate) out.push({ item, index: item.nextIndex, date });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function totalMonthlyCost(items: readonly RecurringItem[], type: 'expense' | 'income' = 'expense'): Paise {
  return items.filter((i) => i.active && i.type === type).reduce((s, i) => s + monthlyCost(i), 0);
}

/**
 * Reasons a subscription may be worth reviewing. These are facts from what the user recorded;
 * SpendWise never claims a subscription is unused because it has no usage data.
 */
export function reviewReasons(
  item: RecurringItem,
  all: readonly RecurringItem[],
  todayDate: ISODate,
  monthlyIncome: Paise,
): string[] {
  if (!item.active || item.type !== 'expense') return [];
  const reasons: string[] = [];
  if (item.flaggedForReview) reasons.push('You flagged this for review');
  const sameCategory = all.filter(
    (o) => o.active && o.type === 'expense' && o.isSubscription && o.categoryId === item.categoryId,
  );
  if (item.isSubscription && sameCategory.length >= 2) {
    reasons.push(`You pay for ${sameCategory.length} subscriptions in the same category`);
  }
  if (monthlyIncome > 0 && monthlyCost(item) >= monthlyIncome * 0.05) {
    reasons.push('Costs 5% or more of your monthly income');
  }
  if (item.frequency === 'yearly') {
    const days = daysBetween(todayDate, nextDueDate(item));
    if (days >= 0 && days <= 30) reasons.push(`Yearly renewal in ${days === 0 ? 'less than a day' : `${days} days`}`);
  }
  return reasons;
}
