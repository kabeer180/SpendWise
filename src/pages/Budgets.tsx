import { useMemo, useState } from 'react';
import { CalendarClock, Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { useStore } from '../state/store';
import { SafeToSpendBreakdown } from '../components/SafeToSpend';
import { Badge, Button, Card, CategoryDot, Checkbox, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, ProgressBar, Select } from '../components/ui';
import { errorMessage, useToast } from '../components/Toast';
import { budgetLevelLabel, categoryBudgetStatus, overallBudgetStatus, totalCategoryBudgets } from '../domain/budgets';
import { categoriesOfKind, findCategory } from '../domain/categories';
import { formatDate, formatMonth, isValidDate, monthKey } from '../domain/dates';
import { formatINR } from '../domain/money';
import { calculateSafeToSpend } from '../domain/safeToSpend';
import { createId } from '../domain/transactions';
import type { CategoryBudget, PlannedExpense } from '../domain/types';
import { moneyToInput, parseMoneyInput, validateName } from '../lib/forms';
import { LEVEL_TONE } from '../lib/tones';

function IncomeAndLimit() {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const { settings } = data;
  const [income, setIncome] = useState(moneyToInput(settings.monthlyIncome));
  const [limit, setLimit] = useState(moneyToInput(settings.overallLimit));
  const [carry, setCarry] = useState(settings.carryForward);
  const [errors, setErrors] = useState<{ income?: string; limit?: string }>({});
  const [saving, setSaving] = useState(false);

  const dirty =
    income !== moneyToInput(settings.monthlyIncome) || limit !== moneyToInput(settings.overallLimit) || carry !== settings.carryForward;

  async function save() {
    const i = parseMoneyInput(income, { allowEmpty: true, allowZero: true });
    const l = parseMoneyInput(limit, { allowEmpty: true, allowZero: true });
    const next: typeof errors = {};
    if (!i.ok) next.income = i.error;
    if (!l.ok) next.limit = l.error;
    setErrors(next);
    if (!i.ok || !l.ok) return;
    setSaving(true);
    try {
      const month = monthKey(today);
      // The "since" month stops carry-forward from inventing unused budget for months before the limit existed.
      const overallLimitSince = l.value === 0 ? null : settings.overallLimit > 0 && settings.overallLimitSince ? settings.overallLimitSince : month;
      await actions.updateSettings({ monthlyIncome: i.value, overallLimit: l.value, overallLimitSince, carryForward: carry });
      toast.success('Saved');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Income and monthly limit" description="Used for safe-to-spend, budget warnings and insights.">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
      >
        <Field label="Expected monthly income or allowance (₹)" htmlFor="b-income" error={errors.income} hint="Salary, pocket money or allowance. Leave empty if it varies.">
          <Input id="b-income" inputMode="decimal" placeholder="e.g. 15,000" value={income} invalid={!!errors.income} onChange={(e) => setIncome(e.target.value)} />
        </Field>
        <Field label="Overall spending limit per month (₹)" htmlFor="b-limit" error={errors.limit} hint="Leave empty for no overall limit.">
          <Input id="b-limit" inputMode="decimal" placeholder="e.g. 10,000" value={limit} invalid={!!errors.limit} onChange={(e) => setLimit(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Checkbox
            label="Carry forward unused budget"
            description="If you spend less than a budget, the unused part is added to next month’s budget. Overspending is never carried."
            checked={carry}
            onChange={(e) => setCarry(e.target.checked)}
          />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" busy={saving} disabled={!dirty}>
            Save
          </Button>
        </div>
      </form>
    </Card>
  );
}

function BudgetForm({ editing, onClose }: { editing: CategoryBudget | null; onClose: () => void }) {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const used = new Set(data.budgets.map((b) => b.categoryId));
  const options = categoriesOfKind(data.customCategories, 'expense').filter((c) => c.id === editing?.categoryId || !used.has(c.id));
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? options[0]?.id ?? '');
  const [amount, setAmount] = useState(editing ? moneyToInput(editing.amount) : '');
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function save() {
    const parsed = parseMoneyInput(amount);
    if (!parsed.ok) return setError(parsed.error);
    if (!categoryId) return setError('Choose a category.');
    setSaving(true);
    try {
      await actions.saveBudget({ categoryId, amount: parsed.value, since: editing?.since ?? monthKey(today) });
      toast.success('Budget saved');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? 'Edit budget' : 'Add a category budget'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="budget-form" busy={saving} disabled={options.length === 0}>
            Save budget
          </Button>
        </>
      }
    >
      {options.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">Every spending category already has a budget.</p>
      ) : (
        <form
          id="budget-form"
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="Category" htmlFor="bf-category">
            <Select id="bf-category" value={categoryId} disabled={!!editing} onChange={(e) => setCategoryId(e.target.value)}>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Monthly budget (₹)" htmlFor="bf-amount" error={error}>
            <Input id="bf-amount" inputMode="decimal" value={amount} invalid={!!error} onChange={(e) => setAmount(e.target.value)} data-autofocus />
          </Field>
        </form>
      )}
    </Modal>
  );
}

function PlannedForm({ onClose }: { onClose: () => void }) {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const categories = categoriesOfKind(data.customCategories, 'expense');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [categoryId, setCategoryId] = useState(categories.find((c) => c.id === 'other-expense')?.id ?? categories[0]?.id ?? '');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  async function save() {
    const parsed = parseMoneyInput(amount);
    const next = {
      name: validateName(name, 'what it is for'),
      amount: parsed.ok ? undefined : parsed.error,
      date: isValidDate(date) ? undefined : 'Enter a valid date.',
    };
    setErrors(next);
    if (next.name || next.date || !parsed.ok) return;
    const item: PlannedExpense = { id: createId(), name: name.trim(), amount: parsed.value, date, categoryId };
    setSaving(true);
    try {
      await actions.savePlanned(item);
      toast.success('Planned expense added');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Plan an upcoming expense"
      description="Something you know is coming, like a trip, fees or a gift. It is set aside in safe-to-spend for that month."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="planned-form" busy={saving}>
            Add
          </Button>
        </>
      }
    >
      <form
        id="planned-form"
        className="grid gap-4 sm:grid-cols-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="What for" htmlFor="pf-name" error={errors.name} className="sm:col-span-2">
          <Input id="pf-name" value={name} maxLength={80} placeholder="Exam fees" onChange={(e) => setName(e.target.value)} data-autofocus />
        </Field>
        <Field label="Amount (₹)" htmlFor="pf-amount" error={errors.amount}>
          <Input id="pf-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Date" htmlFor="pf-date" error={errors.date}>
          <Input id="pf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Category" htmlFor="pf-category" className="sm:col-span-2">
          <Select id="pf-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Modal>
  );
}

export default function Budgets() {
  const { data, today, categoryMap, actions } = useStore();
  const toast = useToast();
  const month = monthKey(today);
  const [budgetForm, setBudgetForm] = useState<{ editing: CategoryBudget | null } | null>(null);
  const [plannedOpen, setPlannedOpen] = useState(false);
  const [removing, setRemoving] = useState<{ kind: 'budget' | 'planned'; id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const overall = useMemo(() => overallBudgetStatus(data.transactions, data.settings, month), [data.transactions, data.settings, month]);
  const statuses = useMemo(
    () =>
      data.budgets
        .map((b) => ({ budget: b, status: categoryBudgetStatus(data.transactions, b, month, data.settings.carryForward) }))
        .sort((a, b) => b.status.percent - a.status.percent),
    [data.budgets, data.transactions, data.settings.carryForward, month],
  );
  const safe = useMemo(() => calculateSafeToSpend({ ...data, today }), [data, today]);
  const totalBudgets = totalCategoryBudgets(data.budgets);
  const planned = [...data.planned].sort((a, b) => a.date.localeCompare(b.date));
  const upcomingPlanned = planned.filter((p) => p.date >= today.slice(0, 8) + '01');

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      if (removing.kind === 'budget') await actions.deleteBudget(removing.id);
      else await actions.deletePlanned(removing.id);
      toast.success('Removed');
      setRemoving(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Budgets" description={`Plan and track your spending for ${formatMonth(month)}.`} />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <IncomeAndLimit key={`${data.settings.monthlyIncome}-${data.settings.overallLimit}-${data.settings.carryForward}`} />

          {overall && (
            <Card title="Overall limit this month">
              <div className="flex items-center justify-between text-sm">
                <span className="num text-slate-700 dark:text-slate-300">
                  {formatINR(overall.spent)} of {formatINR(overall.limit)}
                </span>
                <Badge tone={LEVEL_TONE[overall.level]}>{budgetLevelLabel(overall.level, overall.spent, overall.limit)}</Badge>
              </div>
              <div className="mt-2">
                <ProgressBar percent={overall.percent} tone={LEVEL_TONE[overall.level]} label="Overall limit used" />
              </div>
              <p className="num mt-2 text-xs text-slate-500 dark:text-slate-400">
                {overall.remaining >= 0 ? `${formatINR(overall.remaining)} left` : `${formatINR(-overall.remaining)} over`}
                {overall.carriedForward > 0 && ` · includes ${formatINR(overall.carriedForward)} carried from last month`}
              </p>
            </Card>
          )}

          <Card
            title="Category budgets"
            description="You get warnings at 50%, 75%, 90% and 100% of each budget."
            action={
              <Button size="sm" onClick={() => setBudgetForm({ editing: null })}>
                <Plus className="h-4 w-4" aria-hidden /> Add
              </Button>
            }
          >
            {statuses.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-6 w-6" aria-hidden />}
                title="No category budgets"
                message="Set a monthly budget for categories like food delivery or shopping to see how much is left."
              />
            ) : (
              <ul className="space-y-5">
                {statuses.map(({ budget, status }) => {
                  const category = findCategory(categoryMap, budget.categoryId);
                  return (
                    <li key={budget.categoryId}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                          <CategoryDot color={category.color} />
                          <span className="truncate">{category.name}</span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {status.level !== 'ok' && <Badge tone={LEVEL_TONE[status.level]}>{budgetLevelLabel(status.level, status.spent, status.limit)}</Badge>}
                          <IconButton label={`Edit ${category.name} budget`} onClick={() => setBudgetForm({ editing: budget })}>
                            <Pencil className="h-4 w-4" />
                          </IconButton>
                          <IconButton
                            label={`Remove ${category.name} budget`}
                            onClick={() => setRemoving({ kind: 'budget', id: budget.categoryId, name: `the ${category.name} budget` })}
                          >
                            <Trash2 className="h-4 w-4" />
                          </IconButton>
                        </div>
                      </div>
                      <div className="mt-1.5">
                        <ProgressBar percent={status.percent} tone={LEVEL_TONE[status.level]} label={`${category.name} budget used`} />
                      </div>
                      <p className="num mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {formatINR(status.spent)} of {formatINR(status.limit)} ·{' '}
                        {status.remaining >= 0 ? `${formatINR(status.remaining)} left` : `${formatINR(-status.remaining)} over`}
                        {status.carriedForward > 0 && ` · ${formatINR(status.carriedForward)} carried forward`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
            {data.settings.monthlyIncome > 0 && totalBudgets > data.settings.monthlyIncome && (
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                Your category budgets add up to {formatINR(totalBudgets)}, which is more than your monthly income of{' '}
                {formatINR(data.settings.monthlyIncome)}.
              </p>
            )}
          </Card>

          <Card
            title="Planned expenses"
            description="Known costs coming up, set aside in safe-to-spend."
            action={
              <Button size="sm" variant="secondary" onClick={() => setPlannedOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden /> Add
              </Button>
            }
          >
            {upcomingPlanned.length === 0 ? (
              <EmptyState
                icon={<CalendarClock className="h-6 w-6" aria-hidden />}
                title="Nothing planned"
                message="Add things like fees, a trip or a gift so they’re set aside before you spend."
              />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingPlanned.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{p.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(p.date, { withYear: true })} · {findCategory(categoryMap, p.categoryId).name}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="num text-sm font-medium text-slate-900 dark:text-white">{formatINR(p.amount)}</span>
                      <IconButton label={`Remove ${p.name}`} onClick={() => setRemoving({ kind: 'planned', id: p.id, name: p.name })}>
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              When you actually pay, add it as a transaction and remove it here so it isn’t counted twice.
            </p>
          </Card>
        </div>
        <div className="lg:col-span-2">
          <SafeToSpendBreakdown value={safe} />
        </div>
      </div>

      {budgetForm && <BudgetForm editing={budgetForm.editing} onClose={() => setBudgetForm(null)} />}
      {plannedOpen && <PlannedForm onClose={() => setPlannedOpen(false)} />}
      <ConfirmDialog
        open={!!removing}
        danger
        busy={busy}
        title="Remove this?"
        confirmLabel="Remove"
        message={<>This removes {removing?.name}. Your transactions are not affected.</>}
        onCancel={() => setRemoving(null)}
        onConfirm={confirmRemove}
      />
    </>
  );
}
