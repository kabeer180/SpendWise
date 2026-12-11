import { overallBudgetStatus, categoryBudgetStatus } from './budgets';
import { categorySpendInMonth, monthSummary, spendingByCategory, spendingBetween, summarize } from './calculations';
import { CATEGORY_ALIASES, CATEGORY_GROUPS, allCategories, findCategory } from './categories';
import {
  MONTH_NAMES,
  addDays,
  addMonthsToKey,
  financialYear,
  formatDate,
  formatMonth,
  makeDate,
  monthEnd,
  monthKey,
  monthStart,
  parts,
  startOfWeek,
} from './dates';
import { goalProgress } from './goals';
import { baselineMonths } from './insights';
import { formatINR, formatPercent } from './money';
import { totalMonthlyCost } from './recurring';
import { calculateSafeToSpend } from './safeToSpend';
import type { AppData, Category, ISODate, MonthKey, Paise } from './types';

/**
 * A deterministic personal finance assistant. It matches common questions with simple rules
 * and answers only from the user's stored data. It never calls an external service and never
 * makes numbers up: if there is no data, it says so.
 */

export interface AssistantAnswer {
  answer: string;
  details: string[];
}

export const EXAMPLE_QUESTIONS = [
  'How much did I spend this month?',
  'Where did most of my money go?',
  'How much did I spend on food?',
  'Which category increased the most?',
  'How much could I save by reducing shopping by 20%?',
  'Am I within my monthly budget?',
  'How much should I save every month to reach my goal?',
  'How much is safe to spend?',
];

interface Period {
  start: ISODate;
  end: ISODate;
  label: string;
  month?: MonthKey;
}

function parsePeriod(q: string, today: ISODate): Period {
  const thisMonth = monthKey(today);
  if (/\btoday\b/.test(q)) return { start: today, end: today, label: 'today' };
  if (/\byesterday\b/.test(q)) {
    const y = addDays(today, -1);
    return { start: y, end: y, label: 'yesterday' };
  }
  if (/\b(this|current) week\b/.test(q)) return { start: startOfWeek(today), end: today, label: 'this week' };
  if (/\blast week\b/.test(q)) {
    const start = addDays(startOfWeek(today), -7);
    return { start, end: addDays(start, 6), label: 'last week' };
  }
  if (/\b(last|previous) month\b/.test(q)) {
    const m = addMonthsToKey(thisMonth, -1);
    return { start: monthStart(m), end: monthEnd(m), label: `last month (${formatMonth(m)})`, month: m };
  }
  if (/\b(financial year|fy)\b/.test(q)) {
    const fy = financialYear(today);
    return { start: fy.start, end: today, label: `this financial year (FY ${fy.label}) so far` };
  }
  if (/\b(this|current) year\b/.test(q)) {
    const y = parts(today).year;
    return { start: makeDate(y, 1, 1), end: today, label: `this year (${y}) so far` };
  }
  for (let i = 0; i < 12; i++) {
    const full = MONTH_NAMES[i]!.toLowerCase();
    const short = full.slice(0, 3);
    const re = new RegExp(`\\b(${full}|${short})\\b(?:\\s+(\\d{4}))?`);
    const m = re.exec(q);
    if (m && !(short === 'may' && !/\bin may\b|\bmay \d{4}\b/.test(q))) {
      const { year, month } = parts(today);
      let y = m[2] ? Number(m[2]) : year;
      if (!m[2] && i + 1 > month) y -= 1; // a future month name means last year's
      const key = `${y}-${String(i + 1).padStart(2, '0')}`;
      return { start: monthStart(key), end: monthEnd(key), label: formatMonth(key), month: key };
    }
  }
  return { start: monthStart(thisMonth), end: today, label: 'this month', month: thisMonth };
}

interface CategoryMatch {
  ids: string[];
  label: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findCategoryInQuestion(q: string, custom: readonly Category[]): CategoryMatch | null {
  const options: Array<{ phrase: string; match: CategoryMatch }> = [];
  for (const c of allCategories(custom)) {
    if (c.kind !== 'expense') continue;
    options.push({ phrase: c.name.toLowerCase(), match: { ids: [c.id], label: c.name.toLowerCase() } });
    for (const alias of CATEGORY_ALIASES[c.id] ?? []) {
      options.push({ phrase: alias, match: { ids: [c.id], label: c.name.toLowerCase() } });
    }
  }
  for (const [phrase, group] of Object.entries(CATEGORY_GROUPS)) {
    options.push({ phrase, match: { ids: group.ids, label: group.label } });
  }
  // Longest phrase first so "food delivery" wins over "food".
  options.sort((a, b) => b.phrase.length - a.phrase.length);
  for (const o of options) {
    if (new RegExp(`\\b${escapeRegExp(o.phrase)}\\b`).test(q)) return o.match;
  }
  return null;
}

function noData(period: string): AssistantAnswer {
  return { answer: `You haven't recorded any transactions for ${period} yet, so I can't answer that.`, details: [] };
}

export function answerQuestion(question: string, data: AppData, today: ISODate): AssistantAnswer {
  const q = question.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
  if (!q) return { answer: 'Ask me something about your spending, budget or goals.', details: EXAMPLE_QUESTIONS };
  const tx = data.transactions;
  const categories = new Map(allCategories(data.customCategories).map((c) => [c.id, c]));
  const currentMonth = monthKey(today);

  if (tx.length === 0 && data.goals.length === 0 && data.recurring.length === 0) {
    return {
      answer: "You haven't added any data yet. Add a few transactions and I can answer questions about your money.",
      details: [],
    };
  }

  // Savings from reducing a category by a percentage.
  const pct = /(\d+(?:\.\d+)?)\s*(%|percent)/.exec(q);
  if (pct && /(reduc|cut|lower|less|decreas|save)/.test(q)) {
    const percent = Number(pct[1]);
    if (percent <= 0 || percent > 100) return { answer: 'Use a percentage between 1 and 100.', details: [] };
    const cat = findCategoryInQuestion(q, data.customCategories);
    const baseline = baselineMonths(tx, currentMonth);
    let base: Paise;
    let basis: string;
    if (baseline.length > 0) {
      const values = baseline.map((m) =>
        cat ? categorySpendInMonth(tx, m, cat.ids) : monthSummary(tx, m).expenses,
      );
      base = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
      basis = `your average over ${baseline.map((m) => formatMonth(m, true)).join(', ')}`;
    } else {
      base = cat ? categorySpendInMonth(tx, currentMonth, cat.ids) : monthSummary(tx, currentMonth).expenses;
      basis = 'what you have spent this month so far (no earlier months to average yet)';
    }
    const what = cat ? cat.label : 'total spending';
    if (base <= 0) return { answer: `You haven't recorded any spending on ${what} to base this on.`, details: [] };
    const monthly = Math.round((base * percent) / 100);
    return {
      answer: `Reducing ${what} by ${percent}% could save about ${formatINR(monthly)} a month, or ${formatINR(monthly * 12)} a year.`,
      details: [`Based on ${formatINR(base)} a month, which is ${basis}.`, 'This is an estimate of potential savings, not money already saved.'],
    };
  }

  // Savings goals.
  if (/\bgoals?\b|\breach\b|\btarget\b/.test(q)) {
    if (data.goals.length === 0) return { answer: "You don't have any savings goals yet. Add one on the Savings Goals page.", details: [] };
    const named = data.goals.find((g) => q.includes(g.name.toLowerCase()));
    const goals = named ? [named] : data.goals;
    const details = goals.map((g) => {
      const p = goalProgress(g, today);
      if (p.complete) return `${g.name}: reached (${formatINR(p.saved)} saved).`;
      if (p.requiredMonthly === null) {
        return `${g.name}: ${formatINR(p.remaining)} to go. It has no target date, so set one to get a monthly amount.`;
      }
      if (p.overdue) return `${g.name}: the target date has passed with ${formatINR(p.remaining)} still to save.`;
      return `${g.name}: save ${formatINR(p.requiredMonthly)} a month for ${p.monthsLeft} month${p.monthsLeft === 1 ? '' : 's'} (${formatINR(p.remaining)} to go).`;
    });
    const first = goals[0]!;
    const fp = goalProgress(first, today);
    const answer =
      goals.length === 1 && fp.requiredMonthly !== null && !fp.complete && !fp.overdue
        ? `To reach "${first.name}" on time, save ${formatINR(fp.requiredMonthly)} every month.`
        : `Here's what each goal needs:`;
    return { answer, details };
  }

  // Budget status.
  if (/budget|within|limit|overspen|over spen/.test(q)) {
    const overall = overallBudgetStatus(tx, data.settings, currentMonth);
    const catStatuses = data.budgets.map((b) => ({ b, s: categoryBudgetStatus(tx, b, currentMonth, data.settings.carryForward) }));
    if (!overall && catStatuses.length === 0) {
      return { answer: "You haven't set a budget yet. Set an overall limit or category budgets on the Budgets page.", details: [] };
    }
    const over = catStatuses.filter((x) => x.s.spent > x.s.limit);
    const details = catStatuses.map(
      ({ b, s }) => `${findCategory(categories, b.categoryId).name}: ${formatINR(s.spent)} of ${formatINR(s.limit)} (${formatPercent(s.percent)})`,
    );
    let answer: string;
    if (overall) {
      answer =
        overall.spent <= overall.limit
          ? `Yes. You've spent ${formatINR(overall.spent)} of your ${formatINR(overall.limit)} monthly limit, leaving ${formatINR(overall.remaining)}.`
          : `No. You've spent ${formatINR(overall.spent)}, which is ${formatINR(-overall.remaining)} over your ${formatINR(overall.limit)} monthly limit.`;
      if (over.length > 0) answer += ` ${over.length} category budget${over.length === 1 ? ' is' : 's are'} over.`;
    } else {
      answer =
        over.length === 0
          ? 'Yes, every category is within its budget this month.'
          : `${over.length} of ${catStatuses.length} category budgets ${over.length === 1 ? 'is' : 'are'} over this month.`;
    }
    return { answer, details };
  }

  // Safe to spend.
  if (/safe|afford|daily limit|left to spend|can i spend/.test(q)) {
    const s = calculateSafeToSpend({ ...data, today });
    if (s.incomeSource === 'none') {
      return { answer: 'Set your monthly income or allowance, or record income for this month, to calculate this.', details: [] };
    }
    return {
      answer:
        s.safeToSpend > 0
          ? `You can safely spend about ${formatINR(s.safeToSpend)} for the rest of this month, roughly ${formatINR(s.dailyLimit)} a day.`
          : `Your recorded commitments are ${formatINR(-s.safeToSpend)} more than what's available this month, so there's nothing safe to spend.`,
      details: [
        `Available: ${formatINR(s.availableMoney)} (${s.incomeSource === 'recorded' ? 'recorded income' : 'expected income'} minus spending so far)`,
        `Upcoming bills: ${formatINR(s.upcomingBillsTotal)}`,
        `Planned expenses: ${formatINR(s.plannedTotal)}`,
        `Savings still to set aside: ${formatINR(s.savingsTotal)}`,
        ...(s.limitDailyLimit !== null && s.remainingBudget !== null
          ? [
              s.remainingBudget > 0
                ? `Your overall spending limit is tighter: it leaves ${formatINR(s.remainingBudget)}, about ${formatINR(s.limitDailyLimit)} a day.`
                : `You have already reached your overall spending limit for this month.`,
            ]
          : []),
        'Based on what you recorded in SpendWise, not your bank balance.',
      ],
    };
  }

  // Category with the biggest increase.
  if (/increas|went up|gone up|grew|grown|rise|rose|jump/.test(q)) {
    const day = parts(today).day;
    const prev = addMonthsToKey(currentMonth, -1);
    const prevParts = parts(monthStart(prev));
    const prevEnd = makeDate(prevParts.year, prevParts.month, Math.min(day, Number(monthEnd(prev).slice(8))));
    const cur = new Map(spendingByCategory(tx, monthStart(currentMonth), today).map((c) => [c.categoryId, c.amount]));
    const before = new Map(spendingByCategory(tx, monthStart(prev), prevEnd).map((c) => [c.categoryId, c.amount]));
    const ids = new Set([...cur.keys(), ...before.keys()]);
    const changes = [...ids]
      .map((id) => ({ id, diff: (cur.get(id) ?? 0) - (before.get(id) ?? 0), now: cur.get(id) ?? 0, then: before.get(id) ?? 0 }))
      .filter((c) => c.diff > 0)
      .sort((a, b) => b.diff - a.diff);
    if (changes.length === 0) {
      return {
        answer: `No category has gone up compared with the same ${day} days of last month.`,
        details: [],
      };
    }
    const top = changes[0]!;
    return {
      answer: `${findCategory(categories, top.id).name} increased the most: ${formatINR(top.now)} this month vs ${formatINR(top.then)} in the same ${day} days of last month (+${formatINR(top.diff)}).`,
      details: changes.slice(1, 4).map((c) => `${findCategory(categories, c.id).name}: +${formatINR(c.diff)}`),
    };
  }

  const period = parsePeriod(q, today);

  // Where most money went.
  if (/where|most|biggest|top|largest|breakdown/.test(q) && !findCategoryInQuestion(q, data.customCategories)) {
    const list = spendingByCategory(tx, period.start, period.end).filter((c) => c.amount > 0);
    if (list.length === 0) return noData(period.label);
    const total = list.reduce((s, c) => s + c.amount, 0);
    const top = list[0]!;
    return {
      answer: `Most of your money ${period.label} went to ${findCategory(categories, top.categoryId).name}: ${formatINR(top.amount)} (${Math.round((top.amount / total) * 100)}% of spending).`,
      details: list.slice(0, 5).map((c) => `${findCategory(categories, c.categoryId).name}: ${formatINR(c.amount)}`),
    };
  }

  // Spending on a category.
  const cat = findCategoryInQuestion(q, data.customCategories);
  if (cat) {
    let total = 0;
    let count = 0;
    for (const t of tx) {
      if (!cat.ids.includes(t.categoryId) || t.date < period.start || t.date > period.end) continue;
      if (t.type === 'expense') {
        total += t.amount;
        count++;
      } else if (t.type === 'refund') total -= t.amount;
    }
    if (count === 0 && total === 0) return { answer: `You haven't recorded any spending on ${cat.label} ${period.label}.`, details: [] };
    return {
      answer: `You spent ${formatINR(total)} on ${cat.label} ${period.label}.`,
      details: [`${count} purchase${count === 1 ? '' : 's'}${total !== 0 && count > 0 ? `, averaging ${formatINR(Math.round(total / count))}` : ''}.`],
    };
  }

  // Subscriptions.
  if (/subscription|recurring/.test(q)) {
    const subs = data.recurring.filter((r) => r.active && r.type === 'expense');
    if (subs.length === 0) return { answer: "You haven't added any subscriptions or recurring payments yet.", details: [] };
    const monthly = totalMonthlyCost(data.recurring, 'expense');
    return {
      answer: `Your ${subs.length} active recurring payment${subs.length === 1 ? '' : 's'} cost about ${formatINR(monthly)} a month (${formatINR(monthly * 12)} a year).`,
      details: subs.map((s) => `${s.name}: ${formatINR(s.amount)} ${s.frequency}`),
    };
  }

  // Income.
  if (/income|earn|received|allowance|salary/.test(q)) {
    const s = summarize(tx, period.start, period.end);
    if (s.income === 0) return { answer: `You haven't recorded any income ${period.label}.`, details: [] };
    return { answer: `You received ${formatINR(s.income)} ${period.label}.`, details: [] };
  }

  // Savings.
  if (/saved|saving|savings rate/.test(q)) {
    const s = summarize(tx, period.start, period.end);
    if (s.transactionCount === 0) return noData(period.label);
    return {
      answer:
        s.savings >= 0
          ? `You saved ${formatINR(s.savings)} ${period.label}${s.savingsRate !== null ? `, a savings rate of ${formatPercent(s.savingsRate)}` : ''}.`
          : `You spent ${formatINR(-s.savings)} more than your recorded income ${period.label}.`,
      details: [`Income ${formatINR(s.income)}, spending ${formatINR(s.expenses)}.`, 'Saved = recorded income minus net spending.'],
    };
  }

  // Total spending in a period.
  if (/spen|spent|expense|cost|paid|pay/.test(q)) {
    const s = summarize(tx, period.start, period.end);
    if (s.transactionCount === 0) return noData(period.label);
    const details: string[] = [];
    if (s.refunds > 0) details.push(`That's after ${formatINR(s.refunds)} in refunds.`);
    if (period.month === currentMonth) {
      details.push(`Today is ${formatDate(today)}; the month isn't over yet.`);
      const prev = addMonthsToKey(currentMonth, -1);
      const prevTotal = spendingBetween(tx, monthStart(prev), monthEnd(prev));
      if (prevTotal > 0) details.push(`Last month you spent ${formatINR(prevTotal)} in total.`);
    }
    return { answer: `You spent ${formatINR(s.expenses)} ${period.label}.`, details };
  }

  return {
    answer: "I didn't understand that. I can answer questions like these:",
    details: EXAMPLE_QUESTIONS,
  };
}
