import { useMemo, useState, type ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore } from '../state/store';
import { Card, CategoryDot, EmptyState, PageHeader, ProgressBar, Segmented, Select, Stat } from '../components/ui';
import { calendarYearSummary, change, financialYearSummary, monthlySeries, spendingByCategory } from '../domain/calculations';
import { budgetLevelLabel, categoryBudgetStatus } from '../domain/budgets';
import { findCategory } from '../domain/categories';
import { addMonthsToKey, formatMonth, lastNMonths, monthEnd, monthKey, monthStart, parts } from '../domain/dates';
import { formatINR, formatINRCompact, formatPercent } from '../domain/money';
import { LEVEL_TONE } from '../lib/tones';
import { useIsDark } from '../lib/useIsDark';

// Categorical slots 1 and 2 of a colour-blind-checked palette, with separate light and dark steps.
const SERIES = {
  light: { income: '#257de0', expenses: '#f47230', grid: '#e5e7eb', axis: '#64748b' },
  dark: { income: '#338ced', expenses: '#e76624', grid: '#1f2937', axis: '#94a3b8' },
};

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid #e2e8f0',
  fontSize: 12,
  color: '#0f172a',
  backgroundColor: '#ffffff',
};

const rupees = (paise: number) => paise / 100;
const fmt = (value: unknown) => formatINR(Math.round(Number(value) * 100));
const tick = (value: number) => formatINRCompact(Math.round(value * 100));

/** Every chart has a table alternative for screen readers and exact numbers. */
function TableView({ children }: { children: ReactNode }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">Show as a table</summary>
      <div className="mt-2 overflow-x-auto">{children}</div>
    </details>
  );
}

const th = 'px-2 py-1.5 text-left text-xs font-medium text-slate-500';
const td = 'num px-2 py-1.5 text-slate-700 dark:text-slate-300';

export default function Reports() {
  const { data, today, categoryMap } = useStore();
  const dark = useIsDark();
  const colors = dark ? SERIES.dark : SERIES.light;
  const current = monthKey(today);
  const [range, setRange] = useState<'6' | '12'>('6');
  const months = useMemo(() => lastNMonths(current, Number(range)), [current, range]);
  const [selected, setSelected] = useState(current);

  const series = useMemo(() => monthlySeries(data.transactions, months), [data.transactions, months]);
  const chartData = series.map((p) => ({
    month: formatMonth(p.month, true),
    Income: rupees(p.income),
    Spending: rupees(p.expenses),
    Saved: rupees(p.savings),
  }));
  const byCategory = useMemo(
    () => spendingByCategory(data.transactions, monthStart(selected), monthEnd(selected)).filter((c) => c.amount > 0),
    [data.transactions, selected],
  );
  const prevByCategory = useMemo(() => {
    const prev = addMonthsToKey(selected, -1);
    return new Map(spendingByCategory(data.transactions, monthStart(prev), monthEnd(prev)).map((c) => [c.categoryId, c.amount]));
  }, [data.transactions, selected]);
  const selectedTotal = byCategory.reduce((s, c) => s + c.amount, 0);
  const budgets = useMemo(
    () => data.budgets.map((b) => ({ budget: b, status: categoryBudgetStatus(data.transactions, b, selected, data.settings.carryForward) })),
    [data.budgets, data.transactions, data.settings.carryForward, selected],
  );
  const fy = financialYearSummary(data.transactions, today);
  const year = parts(today).year;
  const cy = calendarYearSummary(data.transactions, year);

  // Show every category from both months so drops to zero are visible too.
  const comparisonIds = [...new Set([...byCategory.map((c) => c.categoryId), ...prevByCategory.keys()])];
  const comparison = comparisonIds
    .map((id) => change(byCategory.find((c) => c.categoryId === id)?.amount ?? 0, prevByCategory.get(id) ?? 0))
    .map((c, i) => ({ id: comparisonIds[i] ?? '', ...c }))
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));

  if (data.transactions.length === 0) {
    return (
      <>
        <PageHeader title="Reports" />
        <Card>
          <EmptyState icon={<BarChart3 className="h-6 w-6" aria-hidden />} title="No data to report yet" message="Reports appear once you have added some transactions." />
        </Card>
      </>
    );
  }

  const axisProps = { stroke: colors.axis, fontSize: 12, tickLine: false, axisLine: false } as const;

  return (
    <>
      <PageHeader
        title="Reports"
        description="Trends across months, by category and against your budgets."
        actions={
          <Segmented
            label="Range"
            options={[
              { value: '6', label: '6 months' },
              { value: '12', label: '12 months' },
            ]}
            value={range}
            onChange={setRange}
          />
        }
      />
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={`FY ${fy.label} spending`} value={formatINR(fy.expenses)} hint="April to March" />
          <Stat label={`FY ${fy.label} saved`} value={formatINR(fy.savings)} hint={`Savings rate ${formatPercent(fy.savingsRate)}`} tone={fy.savings < 0 ? 'negative' : 'neutral'} />
          <Stat label={`${year} spending`} value={formatINR(cy.expenses)} hint="January to December" />
          <Stat label={`${year} saved`} value={formatINR(cy.savings)} hint={`Savings rate ${formatPercent(cy.savingsRate)}`} tone={cy.savings < 0 ? 'negative' : 'neutral'} />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Income and spending" description="Per month. Transfers are not counted.">
            <div className="h-64" role="img" aria-label="Bar chart of income and spending per month">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={colors.grid} />
                  <XAxis dataKey="month" {...axisProps} />
                  <YAxis tickFormatter={tick} width={56} {...axisProps} />
                  <Tooltip formatter={fmt} contentStyle={tooltipStyle} cursor={{ fill: dark ? '#ffffff10' : '#0f172a08' }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Income" fill={colors.income} radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="Spending" fill={colors.expenses} radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <TableView>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>Month</th>
                    <th className={th}>Income</th>
                    <th className={th}>Spending</th>
                    <th className={th}>Saved</th>
                    <th className={th}>Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {series.map((p) => (
                    <tr key={p.month}>
                      <td className={td}>{formatMonth(p.month)}</td>
                      <td className={td}>{formatINR(p.income)}</td>
                      <td className={td}>{formatINR(p.expenses)}</td>
                      <td className={td}>{formatINR(p.savings)}</td>
                      <td className={td}>{formatPercent(p.savingsRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableView>
          </Card>

          <Card title="Savings trend" description="Income minus spending each month.">
            <div className="h-64" role="img" aria-label="Line chart of money saved per month">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={colors.grid} />
                  <XAxis dataKey="month" {...axisProps} />
                  <YAxis tickFormatter={tick} width={56} {...axisProps} />
                  <ReferenceLine y={0} stroke={colors.axis} strokeDasharray="3 3" />
                  <Tooltip formatter={fmt} contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="Saved" stroke={colors.income} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <Card
          title="Spending by category"
          description="Net of refunds."
          action={
            <Select aria-label="Month" value={selected} onChange={(e) => setSelected(e.target.value)} className="w-40">
              {[...months].reverse().map((m) => (
                <option key={m} value={m}>
                  {formatMonth(m)}
                </option>
              ))}
            </Select>
          }
        >
          {byCategory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No spending recorded in {formatMonth(selected)}.</p>
          ) : (
            <ul className="space-y-3">
              {byCategory.map((c) => {
                const category = findCategory(categoryMap, c.categoryId);
                const share = selectedTotal > 0 ? (c.amount / selectedTotal) * 100 : 0;
                return (
                  <li key={c.categoryId} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2 text-slate-700 dark:text-slate-300">
                      <CategoryDot color={category.color} />
                      <span className="truncate">{category.name}</span>
                    </span>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden>
                      <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: colors.income }} />
                    </div>
                    <span className="num text-right text-slate-900 dark:text-white">
                      {formatINR(c.amount)} <span className="text-xs text-slate-400">{formatPercent(share)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={`Compared with ${formatMonth(addMonthsToKey(selected, -1))}`} description={`Category spending in ${formatMonth(selected)}, biggest changes first.`}>
            {comparison.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No spending in either month.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={th}>Category</th>
                      <th className={`${th} text-right`}>{formatMonth(addMonthsToKey(selected, -1), true)}</th>
                      <th className={`${th} text-right`}>{formatMonth(selected, true)}</th>
                      <th className={`${th} text-right`}>Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {comparison.map((c) => (
                      <tr key={c.id}>
                        <td className="px-2 py-1.5 text-sm text-slate-700 dark:text-slate-300">{findCategory(categoryMap, c.id).name}</td>
                        <td className={`${td} text-right`}>{formatINR(c.previous)}</td>
                        <td className={`${td} text-right`}>{formatINR(c.current)}</td>
                        <td className={`${td} text-right ${c.difference > 0 ? 'text-red-600 dark:text-red-400' : c.difference < 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
                          {formatINR(c.difference, { signed: true })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Budget vs actual" description={formatMonth(selected)}>
            {budgets.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No category budgets yet. <a href="#/budgets" className="font-medium text-brand-600 hover:underline dark:text-brand-500">Set one up</a>.
              </p>
            ) : (
              <ul className="space-y-4">
                {budgets.map(({ budget, status }) => {
                  const category = findCategory(categoryMap, budget.categoryId);
                  return (
                    <li key={budget.categoryId}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="text-slate-700 dark:text-slate-300">{category.name}</span>
                        <span className="num text-slate-900 dark:text-white">
                          {formatINR(status.spent)} / {formatINR(status.limit)}
                        </span>
                      </div>
                      <div className="mt-1.5">
                        <ProgressBar percent={status.percent} tone={LEVEL_TONE[status.level]} label={`${category.name}: ${budgetLevelLabel(status.level, status.spent, status.limit)}`} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
