import { useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useStore } from '../state/store';
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, ProgressBar } from '../components/ui';
import { errorMessage, useToast } from '../components/Toast';
import { formatDate, formatMonth, isValidDate, monthKey, monthsBetweenKeys } from '../domain/dates';
import { formatINR } from '../domain/money';
import { goalProgress, savedAmount } from '../domain/goals';
import { createId } from '../domain/transactions';
import type { SavingsGoal } from '../domain/types';
import { moneyToInput, parseMoneyInput, validateName } from '../lib/forms';

function GoalForm({ editing, onClose }: { editing: SavingsGoal | null; onClose: () => void }) {
  const { today, actions } = useStore();
  const toast = useToast();
  const [name, setName] = useState(editing?.name ?? '');
  const [target, setTarget] = useState(editing ? moneyToInput(editing.target) : '');
  const [initial, setInitial] = useState(editing ? moneyToInput(editing.initialSaved) : '');
  const [targetDate, setTargetDate] = useState(editing?.targetDate ?? '');
  const [monthly, setMonthly] = useState(editing ? moneyToInput(editing.monthlyContribution) : '');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  // Live hint: how much per month the goal needs by the chosen date.
  const hint = useMemo(() => {
    const t = parseMoneyInput(target);
    const i = parseMoneyInput(initial, { allowEmpty: true, allowZero: true });
    if (!t.ok || !i.ok || !isValidDate(targetDate) || targetDate < today) return null;
    const base = editing ? savedAmount(editing) - editing.initialSaved : 0;
    const remaining = Math.max(0, t.value - i.value - base);
    const months = monthsBetweenKeys(monthKey(today), monthKey(targetDate)) + 1;
    return `To reach this by ${formatDate(targetDate, { withYear: true })}, save about ${formatINR(Math.ceil(remaining / months / 100) * 100)} a month for ${months} month${months === 1 ? '' : 's'}.`;
  }, [target, initial, targetDate, today, editing]);

  async function save() {
    const t = parseMoneyInput(target);
    const i = parseMoneyInput(initial, { allowEmpty: true, allowZero: true });
    const m = parseMoneyInput(monthly, { allowEmpty: true, allowZero: true });
    const next = {
      name: validateName(name, 'a goal name'),
      target: t.ok ? undefined : t.error,
      initial: i.ok ? undefined : i.error,
      monthly: m.ok ? undefined : m.error,
      targetDate: targetDate && !isValidDate(targetDate) ? 'Enter a valid date.' : undefined,
    };
    setErrors(next);
    if (!t.ok || !i.ok || !m.ok || next.name || next.targetDate) return;
    const goal: SavingsGoal = {
      id: editing?.id ?? createId(),
      name: name.trim(),
      target: t.value,
      initialSaved: i.value,
      contributions: editing?.contributions ?? [],
      targetDate: targetDate || null,
      monthlyContribution: m.value,
      createdAt: editing?.createdAt ?? new Date().toISOString(),
    };
    setSaving(true);
    try {
      await actions.saveGoal(goal);
      toast.success(editing ? 'Goal saved' : `Goal “${goal.name}” added`);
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
      title={editing ? 'Edit goal' : 'New savings goal'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="goal-form" busy={saving}>
            Save goal
          </Button>
        </>
      }
    >
      <form
        id="goal-form"
        className="grid gap-4 sm:grid-cols-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Goal" htmlFor="g-name" error={errors.name} className="sm:col-span-2">
          <Input id="g-name" value={name} maxLength={80} placeholder="New laptop, emergency fund, Goa trip…" onChange={(e) => setName(e.target.value)} data-autofocus />
        </Field>
        <Field label="Target amount (₹)" htmlFor="g-target" error={errors.target}>
          <Input id="g-target" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <Field label="Already saved (₹)" htmlFor="g-initial" error={errors.initial} hint="Money you saved before using SpendWise.">
          <Input id="g-initial" inputMode="decimal" value={initial} placeholder="0" onChange={(e) => setInitial(e.target.value)} />
        </Field>
        <Field label="Target date (optional)" htmlFor="g-date" error={errors.targetDate}>
          <Input id="g-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        </Field>
        <Field label="Plan to save per month (₹)" htmlFor="g-monthly" error={errors.monthly} hint="Set aside in safe-to-spend each month.">
          <Input id="g-monthly" inputMode="decimal" value={monthly} placeholder="Optional" onChange={(e) => setMonthly(e.target.value)} />
        </Field>
        {hint && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-700 sm:col-span-2 dark:bg-brand-500/10 dark:text-brand-500">{hint}</p>}
      </form>
    </Modal>
  );
}

function ContributionForm({ goal, onClose }: { goal: SavingsGoal; onClose: () => void }) {
  const { today, actions } = useStore();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [withdraw, setWithdraw] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const saved = savedAmount(goal);

  async function save() {
    const a = parseMoneyInput(amount);
    const next = {
      amount: !a.ok ? a.error : withdraw && a.value > saved ? `You can withdraw at most ${formatINR(saved)}.` : undefined,
      date: isValidDate(date) ? undefined : 'Enter a valid date.',
    };
    setErrors(next);
    if (!a.ok || next.amount || next.date) return;
    setSaving(true);
    try {
      await actions.addContribution(goal.id, { date, amount: withdraw ? -a.value : a.value });
      toast.success(withdraw ? `Withdrew ${formatINR(a.value)}` : `Added ${formatINR(a.value)} to ${goal.name}`);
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
      title={`Update ${goal.name}`}
      description={`Saved so far: ${formatINR(saved)} of ${formatINR(goal.target)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="contribution-form" busy={saving}>
            {withdraw ? 'Withdraw' : 'Add money'}
          </Button>
        </>
      }
    >
      <form
        id="contribution-form"
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Amount (₹)" htmlFor="c-amount" error={errors.amount}>
          <Input id="c-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-autofocus />
        </Field>
        <Field label="Date" htmlFor="c-date" error={errors.date}>
          <Input id="c-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Checkbox label="This is a withdrawal" description="Use this if you took money out of this goal." checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)} />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          This tracks your goal only. If you moved money to a savings account, you can also record a transfer.
        </p>
      </form>
    </Modal>
  );
}

export default function Goals() {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ editing: SavingsGoal | null } | null>(null);
  const [contributing, setContributing] = useState<SavingsGoal | null>(null);
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null);
  const [busy, setBusy] = useState(false);
  const goals = useMemo(
    () => data.goals.map((g) => ({ goal: g, progress: goalProgress(g, today) })).sort((a, b) => Number(a.progress.complete) - Number(b.progress.complete)),
    [data.goals, today],
  );

  return (
    <>
      <PageHeader
        title="Savings Goals"
        description="Track what you are saving for and how much you need each month."
        actions={
          <Button onClick={() => setForm({ editing: null })}>
            <Plus className="h-4 w-4" aria-hidden /> New goal
          </Button>
        }
      />
      {goals.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Target className="h-6 w-6" aria-hidden />}
            title="No savings goals yet"
            message="Add something you are saving for. SpendWise shows your progress and how much to save each month."
            action={<Button onClick={() => setForm({ editing: null })}>Create a goal</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map(({ goal, progress: p }) => (
            <Card key={goal.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-slate-900 dark:text-white">{goal.name}</h2>
                  <p className="num text-sm text-slate-500 dark:text-slate-400">
                    {formatINR(p.saved)} of {formatINR(goal.target)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {p.complete ? (
                    <Badge tone="positive">
                      <CheckCircle2 className="h-3 w-3" aria-hidden /> Reached
                    </Badge>
                  ) : p.overdue ? (
                    <Badge tone="negative">Past target date</Badge>
                  ) : p.onTrack === true ? (
                    <Badge tone="positive">On track</Badge>
                  ) : p.onTrack === false ? (
                    <Badge tone="warning">Behind plan</Badge>
                  ) : null}
                  <IconButton label={`Edit ${goal.name}`} onClick={() => setForm({ editing: goal })}>
                    <Pencil className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={`Delete ${goal.name}`} onClick={() => setDeleting(goal)}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
              </div>
              <div className="mt-4">
                <ProgressBar percent={p.percent} tone={p.complete ? 'positive' : 'info'} label={`${goal.name} progress`} />
                <p className="num mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {Math.floor(p.percent)}% · {formatINR(p.remaining)} to go
                </p>
              </div>
              {!p.complete && (
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  {p.requiredMonthly !== null && (
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">{p.overdue ? 'Still needed' : 'Needed per month'}</dt>
                      <dd className="num font-medium text-slate-900 dark:text-white">{formatINR(p.requiredMonthly)}</dd>
                    </div>
                  )}
                  {goal.targetDate && (
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Target date</dt>
                      <dd className="font-medium text-slate-900 dark:text-white">{formatDate(goal.targetDate, { withYear: true })}</dd>
                    </div>
                  )}
                  {goal.monthlyContribution > 0 && (
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Your plan</dt>
                      <dd className="num font-medium text-slate-900 dark:text-white">{formatINR(goal.monthlyContribution)} / month</dd>
                    </div>
                  )}
                  {p.projectedMonth && (
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">At this pace</dt>
                      <dd className="font-medium text-slate-900 dark:text-white">{formatMonth(p.projectedMonth)}</dd>
                    </div>
                  )}
                  {goal.monthlyContribution > 0 && (
                    <div className="col-span-2">
                      <dt className="text-xs text-slate-500 dark:text-slate-400">This month</dt>
                      <dd className="num text-slate-700 dark:text-slate-300">
                        {formatINR(Math.max(0, p.contributedThisMonth))} saved
                        {p.remainingThisMonth > 0 ? ` · ${formatINR(p.remainingThisMonth)} still planned` : ' · plan met'}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              <div className="mt-4">
                <Button size="sm" variant="secondary" onClick={() => setContributing(goal)}>
                  <Plus className="h-4 w-4" aria-hidden /> Add or withdraw money
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {form && <GoalForm editing={form.editing} onClose={() => setForm(null)} />}
      {contributing && <ContributionForm goal={contributing} onClose={() => setContributing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        danger
        busy={busy}
        title={`Delete “${deleting?.name ?? ''}”?`}
        confirmLabel="Delete goal"
        message="The goal and its saved-amount history are removed. Your transactions are not affected."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setBusy(true);
          try {
            await actions.deleteGoal(deleting.id);
            toast.success('Goal deleted');
            setDeleting(null);
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}
