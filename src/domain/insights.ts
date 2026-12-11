import { categorySpendInMonth, monthSummary, monthsWithData, spendingEffect } from './calculations';
import { findCategory } from './categories';
import { addDays, addMonthsToKey, daysInMonthKey, lastNMonths, monthKey, parts } from './dates';
import { formatINR } from './money';
import { monthlyCost } from './recurring';
import type { Category, ISODate, InsightFeedback, MonthKey, Paise, RecurringItem, Settings, Transaction } from './types';

/**
 * Rule-based spending analysis. Every rule is transparent and documented, uses only the
 * user's recorded data, and stays quiet unless there is enough evidence.
 */

export type InsightKind =
  | 'category-spike'
  | 'small-purchases'
  | 'food-increase'
  | 'frequent-delivery'
  | 'frequent-shopping'
  | 'spending-pace'
  | 'subscriptions'
  | 'reduce-category';

export interface Insight {
  /** Stable id (includes the month) so feedback sticks to this insight. */
  id: string;
  kind: InsightKind;
  title: string;
  /** 1. What pattern was detected. */
  pattern: string;
  /** 2. The actual amount spent, and what period it covers. */
  amount: Paise;
  amountLabel: string;
  /** 3. Why it matters. */
  why: string;
  /** 4. A realistic suggestion. */
  suggestion: string;
  /** 5. Estimated potential savings (0 when no estimate is appropriate). */
  monthlySavings: Paise;
  yearlySavings: Paise;
  /** Insights about the same area share a key so overlapping estimates are not added twice. */
  savingsKey: string;
  categoryIds: string[];
  severity: 'info' | 'warning';
}

export interface InsightInput {
  transactions: readonly Transaction[];
  recurring: readonly RecurringItem[];
  settings: Settings;
  categories: Map<string, Category>;
  today: ISODate;
}

export const MIN_TRANSACTIONS_FOR_INSIGHTS = 5;
const FOOD_IDS = ['food-delivery', 'eating-out'];
const RUPEES = (r: number): Paise => r * 100;

function make(partial: Omit<Insight, 'yearlySavings'>): Insight {
  return { ...partial, monthlySavings: Math.max(0, Math.round(partial.monthlySavings)), yearlySavings: Math.max(0, Math.round(partial.monthlySavings)) * 12 };
}

/** Up to three previous months that contain any recorded transactions (the comparison baseline). */
export function baselineMonths(transactions: readonly Transaction[], current: MonthKey): MonthKey[] {
  const withData = new Set(monthsWithData(transactions));
  return lastNMonths(addMonthsToKey(current, -1), 3).filter((m) => withData.has(m));
}

function average(values: number[]): number {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;
}

function savingsKeyFor(categoryId: string): string {
  return FOOD_IDS.includes(categoryId) ? 'food' : categoryId;
}

export function generateInsights(input: InsightInput): Insight[] {
  const { transactions, recurring, settings, categories, today } = input;
  const insights: Insight[] = [];
  const expenseCount = transactions.filter((t) => t.type === 'expense').length;
  if (expenseCount < MIN_TRANSACTIONS_FOR_INSIGHTS && recurring.length === 0) return insights;

  const month = monthKey(today);
  const baseline = baselineMonths(transactions, month);
  const recentStart = addDays(today, -29);
  const recent = transactions.filter((t) => t.date >= recentStart && t.date <= today);
  const name = (id: string) => findCategory(categories, id).name;
  const usedKeys = new Set<string>();

  // Rule 1 — category spending unusually high: this month so far ≥ 1.5× the baseline average
  // and at least ₹500 more. Food categories are handled by rule 3.
  if (baseline.length > 0) {
    const ids = new Set(transactions.filter((t) => t.type === 'expense').map((t) => t.categoryId));
    for (const id of ids) {
      if (FOOD_IDS.includes(id)) continue;
      const current = categorySpendInMonth(transactions, month, [id]);
      const avg = average(baseline.map((m) => categorySpendInMonth(transactions, m, [id])));
      if (avg <= 0 || current < avg * 1.5 || current - avg < RUPEES(500)) continue;
      const category = findCategory(categories, id);
      const extra = current - avg;
      insights.push(
        make({
          id: `category-spike:${id}:${month}`,
          kind: 'category-spike',
          title: `${category.name} is much higher than usual`,
          pattern: `You've spent ${formatINR(current)} on ${category.name.toLowerCase()} this month, ${Math.round((current / avg) * 100 - 100)}% above your average of ${formatINR(Math.round(avg))} over the previous ${baseline.length === 1 ? 'month' : `${baseline.length} months`}.`,
          amount: current,
          amountLabel: 'Spent this month so far',
          why: `That's ${formatINR(Math.round(extra))} more than you normally spend here, and the month isn't over yet.`,
          suggestion: category.discretionary
            ? `Try to keep the rest of the month's ${category.name.toLowerCase()} spending low to get back near your usual ${formatINR(Math.round(avg))}.`
            : `If this was a one-off (like a repair or a fee), no action is needed. If not, check what changed.`,
          monthlySavings: category.discretionary ? extra : 0,
          savingsKey: savingsKeyFor(id),
          categoryIds: [id],
          severity: 'warning',
        }),
      );
      if (category.discretionary) usedKeys.add(savingsKeyFor(id));
    }
  }

  // Rule 2 — repeated small purchases in the last 30 days: 8+ purchases at or under the
  // small-purchase threshold in one discretionary category, adding up to at least ₹1,000.
  const smallByCategory = new Map<string, { count: number; total: Paise }>();
  for (const t of recent) {
    if (t.type !== 'expense' || t.amount > settings.smallPurchaseThreshold) continue;
    if (!findCategory(categories, t.categoryId).discretionary) continue;
    const entry = smallByCategory.get(t.categoryId) ?? { count: 0, total: 0 };
    entry.count++;
    entry.total += t.amount;
    smallByCategory.set(t.categoryId, entry);
  }
  for (const [id, { count, total }] of [...smallByCategory].sort((a, b) => b[1].total - a[1].total)) {
    if (count < 8 || total < RUPEES(1000)) continue;
    insights.push(
      make({
        id: `small-purchases:${id}:${month}`,
        kind: 'small-purchases',
        title: `Small ${name(id).toLowerCase()} purchases are adding up`,
        pattern: `${count} purchases of ${formatINR(settings.smallPurchaseThreshold)} or less in ${name(id).toLowerCase()} in the last 30 days, averaging ${formatINR(Math.round(total / count))} each.`,
        amount: total,
        amountLabel: 'Total in the last 30 days',
        why: 'Small amounts are easy to overlook, but together they cost as much as one large purchase.',
        suggestion: `Set a weekly limit for small ${name(id).toLowerCase()} buys. Halving them would save about ${formatINR(Math.round(total / 2))} a month.`,
        monthlySavings: total / 2,
        savingsKey: savingsKeyFor(id),
        categoryIds: [id],
        severity: 'info',
      }),
    );
    usedKeys.add(savingsKeyFor(id));
  }

  // Rule 3 — food delivery and eating out rising: this month ≥ 1.25× baseline and ₹300+ more.
  if (baseline.length > 0) {
    const current = categorySpendInMonth(transactions, month, FOOD_IDS);
    const avg = average(baseline.map((m) => categorySpendInMonth(transactions, m, FOOD_IDS)));
    if (avg > 0 && current >= avg * 1.25 && current - avg >= RUPEES(300)) {
      const extra = current - avg;
      insights.push(
        make({
          id: `food-increase:${month}`,
          kind: 'food-increase',
          title: 'Food delivery and eating out are rising',
          pattern: `${formatINR(current)} on food delivery and eating out this month so far, compared with your average of ${formatINR(Math.round(avg))}.`,
          amount: current,
          amountLabel: 'Spent this month so far',
          why: 'Delivery fees, packaging charges and menu markups make this one of the easiest areas to overspend in.',
          suggestion: 'Plan two or three more home-cooked or canteen meals a week, and order in groups to share delivery fees.',
          monthlySavings: extra,
          savingsKey: 'food',
          categoryIds: FOOD_IDS,
          severity: 'warning',
        }),
      );
      usedKeys.add('food');
    }
  }

  // Rule 3b — frequent delivery orders: 10+ food delivery orders in the last 30 days.
  const deliveries = recent.filter((t) => t.type === 'expense' && t.categoryId === 'food-delivery');
  if (deliveries.length >= 10) {
    const total = deliveries.reduce((s, t) => s + t.amount, 0);
    insights.push(
      make({
        id: `frequent-delivery:${month}`,
        kind: 'frequent-delivery',
        title: 'You order food delivery often',
        pattern: `${deliveries.length} food delivery orders in the last 30 days.`,
        amount: total,
        amountLabel: 'Total in the last 30 days',
        why: `That's about ${(deliveries.length / 4.3).toFixed(1)} orders a week, averaging ${formatINR(Math.round(total / deliveries.length))} per order.`,
        suggestion: 'Cutting three orders out of every ten would make a noticeable difference without giving it up.',
        monthlySavings: total * 0.3,
        savingsKey: 'food',
        categoryIds: ['food-delivery'],
        severity: 'info',
      }),
    );
    usedKeys.add('food');
  }

  // Rule 4 — frequent shopping: 5+ shopping purchases in the last 30 days.
  const shopping = recent.filter((t) => t.type === 'expense' && t.categoryId === 'shopping');
  if (shopping.length >= 5) {
    const total = recent.filter((t) => t.categoryId === 'shopping').reduce((s, t) => s + spendingEffect(t), 0);
    if (total > 0) {
      insights.push(
        make({
          id: `frequent-shopping:${month}`,
          kind: 'frequent-shopping',
          title: 'Frequent shopping purchases',
          pattern: `${shopping.length} shopping purchases in the last 30 days.`,
          amount: total,
          amountLabel: 'Net total in the last 30 days',
          why: 'Frequent buying often includes impulse purchases and items bought during sales that are not really needed.',
          suggestion: 'Try a 48-hour rule: add things to a wishlist and buy only if you still want them two days later.',
          monthlySavings: total * 0.25,
          savingsKey: 'shopping',
          categoryIds: ['shopping'],
          severity: 'info',
        }),
      );
      usedKeys.add('shopping');
    }
  }

  // Rule 5 — overall pace differs from previous months (needs 7+ days of this month).
  const day = parts(today).day;
  if (baseline.length > 0 && day >= 7) {
    const spent = monthSummary(transactions, month).expenses;
    const projected = Math.round((spent / day) * daysInMonthKey(month));
    const avg = average(baseline.map((m) => monthSummary(transactions, m).expenses));
    if (avg > 0 && projected >= avg * 1.2 && projected - avg >= RUPEES(1000)) {
      insights.push(
        make({
          id: `spending-pace:${month}`,
          kind: 'spending-pace',
          title: 'Your spending pace is higher than usual',
          pattern: `At your current pace you'd spend about ${formatINR(projected)} this month (estimate), versus your usual ${formatINR(Math.round(avg))}.`,
          amount: spent,
          amountLabel: `Spent in the first ${day} days`,
          why: 'Catching a fast month early leaves time to slow down before it affects your savings.',
          suggestion: 'Check the safe-to-spend daily limit on the dashboard and try to stay under it for the rest of the month.',
          monthlySavings: 0, // overlaps with category estimates, so no separate figure
          savingsKey: 'pace',
          categoryIds: [],
          severity: 'warning',
        }),
      );
    }
  }

  // Rule 6 — recurring payments worth reviewing (never claims anything is unused).
  const subs = recurring.filter((r) => r.active && r.type === 'expense' && r.isSubscription);
  if (subs.length > 0) {
    const monthlyTotal = subs.reduce((s, r) => s + monthlyCost(r), 0);
    const byCategory = new Map<string, RecurringItem[]>();
    for (const s of subs) byCategory.set(s.categoryId, [...(byCategory.get(s.categoryId) ?? []), s]);
    const overlapping = [...byCategory.values()].filter((list) => list.length >= 2);
    const flagged = subs.filter((s) => s.flaggedForReview);
    if (overlapping.length > 0 || flagged.length > 0 || (subs.length >= 3 && monthlyTotal >= RUPEES(500))) {
      const overlapSaving = overlapping.reduce((s, list) => s + Math.min(...list.map((r) => monthlyCost(r))), 0);
      const flaggedSaving = flagged.reduce((s, r) => s + monthlyCost(r), 0);
      const details: string[] = [];
      if (overlapping.length > 0) {
        details.push(
          overlapping
            .map((list) => `${list.length} in ${name(list[0]!.categoryId).toLowerCase()} (${list.map((r) => r.name).join(', ')})`)
            .join('; '),
        );
      }
      if (flagged.length > 0) details.push(`${flagged.length} you flagged for review`);
      insights.push(
        make({
          id: `subscriptions:${month}`,
          kind: 'subscriptions',
          title: 'Subscriptions worth a quick review',
          pattern: `You have ${subs.length} active subscription${subs.length === 1 ? '' : 's'} costing ${formatINR(monthlyTotal)} a month${details.length ? `: ${details.join('; ')}` : ''}.`,
          amount: monthlyTotal,
          amountLabel: 'Monthly cost of subscriptions',
          why: `That's ${formatINR(monthlyTotal * 12)} a year. Recurring payments are easy to forget once they're set up.`,
          suggestion:
            overlapping.length > 0
              ? 'If services in the same category overlap, keeping just one could save money. Only you know which ones you actually use.'
              : 'Check whether you still use each one. SpendWise has no usage data, so this is your call.',
          monthlySavings: Math.max(overlapSaving, flaggedSaving),
          savingsKey: 'subscriptions',
          categoryIds: [...new Set(subs.map((s) => s.categoryId))],
          severity: 'info',
        }),
      );
    }
  }

  // Rule 7 — realistic reduction in the biggest discretionary category over the last 30 days
  // (at least 20% of recent spending and ₹1,000), unless another insight already covers it.
  const recentByCategory = new Map<string, Paise>();
  let recentTotal = 0;
  for (const t of recent) {
    const e = spendingEffect(t);
    if (e === 0) continue;
    recentTotal += e;
    recentByCategory.set(t.categoryId, (recentByCategory.get(t.categoryId) ?? 0) + e);
  }
  const candidates = [...recentByCategory]
    .filter(([id, amt]) => findCategory(categories, id).discretionary && amt >= RUPEES(1000) && recentTotal > 0 && amt / recentTotal >= 0.2)
    .sort((a, b) => b[1] - a[1]);
  const top = candidates.find(([id]) => !usedKeys.has(savingsKeyFor(id)));
  if (top) {
    const [id, amt] = top;
    insights.push(
      make({
        id: `reduce-category:${id}:${month}`,
        kind: 'reduce-category',
        title: `${name(id)} is your biggest flexible expense`,
        pattern: `${name(id)} made up ${Math.round((amt / recentTotal) * 100)}% of your spending in the last 30 days.`,
        amount: amt,
        amountLabel: 'Spent in the last 30 days',
        why: 'Flexible spending is where small changes have the biggest effect on what you save.',
        suggestion: `Reducing ${name(id).toLowerCase()} by 20% would still leave room for it while adding to your savings.`,
        monthlySavings: amt * 0.2,
        savingsKey: savingsKeyFor(id),
        categoryIds: [id],
        severity: 'info',
      }),
    );
  }

  return insights;
}

export interface SavingsSummary {
  /** Sum of potential savings, counting only the largest estimate per area. Excludes justified ones. */
  potentialMonthly: Paise;
  /** Potential savings from insights the user confirmed as unnecessary spending. */
  confirmedMonthly: Paise;
}

export function summarizePotentialSavings(insights: readonly Insight[], feedback: Record<string, InsightFeedback>): SavingsSummary {
  const best = new Map<string, Paise>();
  const confirmed = new Map<string, Paise>();
  for (const i of insights) {
    const f = feedback[i.id];
    if (f === 'justified' || i.monthlySavings <= 0) continue;
    best.set(i.savingsKey, Math.max(best.get(i.savingsKey) ?? 0, i.monthlySavings));
    if (f === 'unnecessary') confirmed.set(i.savingsKey, Math.max(confirmed.get(i.savingsKey) ?? 0, i.monthlySavings));
  }
  const total = (m: Map<string, Paise>) => [...m.values()].reduce((s, v) => s + v, 0);
  return { potentialMonthly: total(best), confirmedMonthly: total(confirmed) };
}
