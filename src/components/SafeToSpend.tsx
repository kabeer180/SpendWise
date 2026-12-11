import { Info } from 'lucide-react';
import { formatDate, formatMonth } from '../domain/dates';
import { formatINR } from '../domain/money';
import type { CommitmentLine, SafeToSpend } from '../domain/safeToSpend';
import { Badge, Card, cx } from './ui';

function Line({ label, amount, sign, strong }: { label: string; amount: number; sign?: '−' | '='; strong?: boolean }) {
  return (
    <div className={cx('flex items-center justify-between gap-4 py-1.5 text-sm', strong && 'font-semibold')}>
      <span className="text-slate-600 dark:text-slate-300">
        {sign && <span className="mr-1.5 inline-block w-3 text-slate-400">{sign}</span>}
        {label}
      </span>
      <span className={cx('num', amount < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>{formatINR(amount)}</span>
    </div>
  );
}

function Commitments({ title, lines }: { title: string; lines: CommitmentLine[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="mt-3">
      <h3 className="text-xs font-medium uppercase tracking-wide text-slate-400">{title}</h3>
      <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0 truncate text-slate-700 dark:text-slate-300">
              {l.name}
              {l.date && <span className="ml-2 text-xs text-slate-400">{formatDate(l.date)}</span>}
              {l.overdue && (
                <Badge tone="warning" className="ml-2">
                  Not recorded yet
                </Badge>
              )}
            </span>
            <span className="num shrink-0 text-slate-900 dark:text-white">{formatINR(l.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SOURCE_TEXT: Record<SafeToSpend['incomeSource'], string> = {
  recorded: 'Income you recorded this month',
  expected: 'Your expected monthly income (from Budgets)',
  none: 'Income (none recorded or set yet)',
};

/** Full safe-to-spend calculation with every step shown. */
export function SafeToSpendBreakdown({ value }: { value: SafeToSpend }) {
  return (
    <Card
      title={`Safe to spend in ${formatMonth(value.month)}`}
      description="Worked out only from what you recorded in SpendWise. It is not your bank balance."
    >
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <div className="pb-2">
          <Line label={SOURCE_TEXT[value.incomeSource]} amount={value.incomeBasis} />
          <Line label="Spent so far this month" amount={value.spentSoFar} sign="−" />
          <Line label="Available money" amount={value.availableMoney} sign="=" strong />
        </div>
        <div className="py-2">
          <Line label="Upcoming bills and subscriptions" amount={value.upcomingBillsTotal} sign="−" />
          <Line label="Planned expenses" amount={value.plannedTotal} sign="−" />
          <Line label="Savings goal contributions still due" amount={value.savingsTotal} sign="−" />
        </div>
        <div className="pt-2">
          <Line label="Safe to spend" amount={value.safeToSpend} sign="=" strong />
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {value.safeToSpend > 0
              ? `About ${formatINR(value.dailyLimit)} a day for the ${value.daysLeft} day${value.daysLeft === 1 ? '' : 's'} left this month.`
              : 'Your planned commitments already use up the money available this month.'}
          </p>
          {value.limitDailyLimit !== null && value.remainingBudget !== null && (
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              {value.remainingBudget > 0
                ? `Your overall spending limit is tighter: it leaves ${formatINR(value.remainingBudget)} this month, about ${formatINR(value.limitDailyLimit)} a day.`
                : 'You have already reached your overall spending limit for this month.'}
            </p>
          )}
        </div>
      </div>
      {value.incomeSource === 'expected' && (
        <p className="mt-3 flex gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          <Info className="h-4 w-4 shrink-0" aria-hidden />
          You have recorded {formatINR(value.recordedIncome)} of income this month, so SpendWise uses your expected income of{' '}
          {formatINR(value.expectedIncome)} instead.
        </p>
      )}
      <Commitments title="Upcoming bills" lines={value.upcomingBills} />
      <Commitments title="Planned expenses" lines={value.plannedExpenses} />
      <Commitments title="Savings goals" lines={value.savingsCommitments} />
    </Card>
  );
}
