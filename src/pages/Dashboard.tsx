import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BellRing, Plus, Receipt, Upload, Wallet } from 'lucide-react';
import { useStore } from '../state/store';
import { useQuickAdd } from '../components/QuickAdd';
import { TransactionRow } from '../components/TransactionRow';
import { DeleteTransactionDialog } from '../components/DeleteTransaction';
import { BackupReminderCard } from '../components/BackupReminder';
import { Badge, Button, Card, CategoryDot, EmptyState, PageHeader, ProgressBar, Stat } from '../components/ui';
import { errorMessage, useToast } from '../components/Toast';
import { compareWithPreviousMonth, monthSummary, spendingByCategory, spendingPace, type Change } from '../domain/calculations';
import { budgetLevelLabel, overallBudgetStatus } from '../domain/budgets';
import { LEVEL_TONE } from '../lib/tones';
import { findCategory } from '../domain/categories';
import { formatDate, formatMonth, monthEnd, monthKey, monthStart, } from '../domain/dates';
import { dueText } from '../lib/dueText';
import { formatINR, formatPercent } from '../domain/money';
import { dueItems } from '../domain/recurring';
import { calculateSafeToSpend } from '../domain/safeToSpend';
import { sortTransactions } from '../domain/transactions';
import type { Transaction } from '../domain/types';

function ChangeText({ change, lowerIsBetter, label }: { change: Change; lowerIsBetter: boolean; label: string }) {
  if (change.previous === 0 && change.current === 0) return <span>No data for either month</span>;
  if (change.percent === null) return <span>Nothing {label} last month</span>;
  const up = change.difference > 0;
  const good = change.difference === 0 ? null : up !== lowerIsBetter;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={good === null ? '' : good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
      {change.difference !== 0 && <Icon className="mr-0.5 inline h-3.5 w-3.5" aria-hidden />}
      {formatINR(Math.abs(change.difference))} {change.difference === 0 ? 'same as' : up ? 'more than' : 'less than'} last month
    </span>
  );
}

function DueRecurring() {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const due = useMemo(() => dueItems(data.recurring, today), [data.recurring, today]);
  if (due.length === 0) return null;

  const run = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusyId(id);
    try {
      await fn();
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-amber-500" aria-hidden /> Due recurring items
        </span>
      }
      description="Record each one when it is actually paid or received, or skip it if it didn't happen."
      className="mb-6"
    >
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {due.map(({ item, date }) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                {item.name} <span className="num font-normal text-slate-500">· {formatINR(item.amount)}</span>
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {item.type === 'income' ? 'Income' : 'Payment'} · due {dueText(date, today)}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={busyId !== null}
                onClick={() => run(item.id, () => actions.skipRecurring(item.id), `Skipped ${item.name} for ${formatDate(date)}`)}
              >
                Skip
              </Button>
              <Button
                size="sm"
                busy={busyId === item.id}
                disabled={busyId !== null}
                onClick={() => run(item.id, () => actions.recordRecurring(item.id, date), `${item.name} recorded`)}
              >
                Record
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Welcome() {
  const quickAdd = useQuickAdd();
  return (
    <Card>
      <EmptyState
        icon={<Wallet className="h-6 w-6" aria-hidden />}
        title="Welcome to SpendWise"
        message={
          <>
            Add your first expense or income to see your dashboard. Everything stays on this device; there is no account and no bank access.
          </>
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => quickAdd.open()}>
              <Plus className="h-4 w-4" aria-hidden /> Add a transaction
            </Button>
            <a
              href="#/transactions?import"
              className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4" aria-hidden /> Import a CSV
            </a>
          </div>
        }
      />
    </Card>
  );
}

export function Dashboard() {
  const { data, today, categoryMap } = useStore();
  const quickAdd = useQuickAdd();
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const month = monthKey(today);
  const { transactions } = data;

  const view = useMemo(() => {
    const summary = monthSummary(transactions, month);
    return {
      summary,
      pace: spendingPace(transactions, today),
      comparison: compareWithPreviousMonth(transactions, month, today),
      topCategories: spendingByCategory(transactions, monthStart(month), monthEnd(month)).filter((c) => c.amount > 0).slice(0, 5),
      recent: sortTransactions(transactions).slice(0, 6),
      overall: overallBudgetStatus(transactions, data.settings, month),
      safe: calculateSafeToSpend({ ...data, today }),
    };
  }, [transactions, month, today, data]);

  const { summary, pace, comparison, topCategories, recent, overall, safe } = view;
  const hasAny = transactions.length > 0;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${formatMonth(month)} · ${formatDate(today, { withWeekday: true })}`}
        actions={
          <Button onClick={() => quickAdd.open()} className="hidden lg:inline-flex">
            <Plus className="h-4 w-4" aria-hidden /> Add transaction
          </Button>
        }
      />
      <DueRecurring />
      <BackupReminderCard />
      {!hasAny ? (
        <Welcome />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Income this month" value={formatINR(summary.income)} tone="positive" />
            <Stat
              label="Spent this month"
              value={formatINR(summary.expenses)}
              hint={summary.refunds > 0 ? `After ${formatINR(summary.refunds)} in refunds` : undefined}
            />
            <Stat label="Saved" value={formatINR(summary.savings)} tone={summary.savings < 0 ? 'negative' : 'neutral'} hint="Income minus spending" />
            <Stat
              label="Savings rate"
              value={formatPercent(summary.savingsRate)}
              tone={summary.savingsRate === null ? 'neutral' : summary.savingsRate < 0 ? 'negative' : 'positive'}
              hint={summary.savingsRate === null ? 'Add income to see this' : 'Of this month’s income'}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Safe to spend" description="From what you recorded; not a bank balance." className="lg:col-span-1">
              {safe.incomeSource === 'none' ? (
                <p className="num text-3xl font-semibold text-slate-400 dark:text-slate-500" aria-label="Not calculated yet">
                  —
                </p>
              ) : (
                <p className={`num text-3xl font-semibold ${safe.safeToSpend < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>
                  {formatINR(safe.safeToSpend)}
                </p>
              )}
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {safe.incomeSource === 'none'
                  ? 'Add income or set your monthly allowance in Budgets to calculate this.'
                  : safe.safeToSpend > 0
                    ? `About ${formatINR(safe.dailyLimit)} a day for ${safe.daysLeft} day${safe.daysLeft === 1 ? '' : 's'}`
                    : 'Commitments use up what is left this month.'}
              </p>
              {safe.incomeSource !== 'none' && safe.limitDailyLimit !== null && (
                <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
                  {safe.limitDailyLimit > 0
                    ? `To stay within your monthly limit: about ${formatINR(safe.limitDailyLimit)} a day.`
                    : 'You have reached your monthly limit.'}
                </p>
              )}
              <a href="#/budgets" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline dark:text-brand-500">
                See how this is calculated
              </a>
              {overall && (
                <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600 dark:text-slate-300">Monthly limit</span>
                    <Badge tone={LEVEL_TONE[overall.level]}>{budgetLevelLabel(overall.level, overall.spent, overall.limit)}</Badge>
                  </div>
                  <div className="mt-2">
                    <ProgressBar percent={overall.percent} tone={LEVEL_TONE[overall.level]} label="Monthly limit used" />
                  </div>
                  <p className="num mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {overall.remaining >= 0
                      ? `${formatINR(overall.remaining)} left of ${formatINR(overall.limit)}`
                      : `${formatINR(-overall.remaining)} over ${formatINR(overall.limit)}`}
                  </p>
                </div>
              )}
            </Card>

            <Card title="Spending pace" className="lg:col-span-1">
              <dl className="grid grid-cols-2 gap-4">
                {[
                  ['Today', pace.today],
                  ['This week', pace.thisWeek],
                  ['Last 7 days', pace.last7Days],
                  ['Daily average', pace.dailyAverage],
                ].map(([label, value]) => (
                  <div key={label as string}>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
                    <dd className="num mt-0.5 text-lg font-semibold text-slate-900 dark:text-white">{formatINR(value as number)}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-5 space-y-1 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <p>
                  Same days last month: <ChangeText change={comparison.expensesSamePeriod} lowerIsBetter label="spent" />
                </p>
                <p>
                  Income: <ChangeText change={comparison.income} lowerIsBetter={false} label="received" />
                </p>
              </div>
            </Card>

            <Card title="Top categories" description={formatMonth(month)} className="lg:col-span-1">
              {topCategories.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">No spending recorded this month yet.</p>
              ) : (
                <ul className="space-y-3">
                  {topCategories.map((c) => {
                    const category = findCategory(categoryMap, c.categoryId);
                    const share = summary.expenses > 0 ? (c.amount / summary.expenses) * 100 : 0;
                    return (
                      <li key={c.categoryId}>
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="flex min-w-0 items-center gap-2 text-slate-700 dark:text-slate-300">
                            <CategoryDot color={category.color} />
                            <span className="truncate">{category.name}</span>
                          </span>
                          <span className="num shrink-0 font-medium text-slate-900 dark:text-white">{formatINR(c.amount)}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, share)}%`, backgroundColor: category.color }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          <Card
            title="Recent transactions"
            action={
              <a href="#/transactions" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-500">
                View all
              </a>
            }
          >
            {recent.length === 0 ? (
              <EmptyState icon={<Receipt className="h-6 w-6" />} title="No transactions" message="Add one to get started." />
            ) : (
              <ul className="-my-3 divide-y divide-slate-100 dark:divide-slate-800">
                {recent.map((t) => (
                  <TransactionRow key={t.id} transaction={t} categoryMap={categoryMap} onEdit={quickAdd.open} onDelete={setDeleting} />
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      <DeleteTransactionDialog transaction={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
