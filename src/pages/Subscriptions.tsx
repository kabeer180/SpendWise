import { useMemo, useState } from 'react';
import { Flag, Pause, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { useStore } from '../state/store';
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, Segmented, Select, Stat, Textarea } from '../components/ui';
import { errorMessage, useToast } from '../components/Toast';
import { categoriesOfKind, findCategory, PAYMENT_METHOD_LABELS } from '../domain/categories';
import { isValidDate } from '../domain/dates';
import { dueText } from '../lib/dueText';
import { formatINR } from '../domain/money';
import { annualCost, FREQUENCY_LABELS, monthlyCost, nextDueDate, reviewReasons } from '../domain/recurring';
import { createId } from '../domain/transactions';
import { FREQUENCIES, PAYMENT_METHODS, type Frequency, type PaymentMethod, type RecurringItem } from '../domain/types';
import { moneyToInput, parseMoneyInput, validateName } from '../lib/forms';

interface FormState {
  name: string;
  type: 'expense' | 'income';
  amount: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  frequency: Frequency;
  nextDate: string;
  isSubscription: boolean;
  notes: string;
}

function RecurringForm({ editing, defaultSubscription, onClose }: { editing: RecurringItem | null; defaultSubscription: boolean; onClose: () => void }) {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<FormState>(() =>
    editing
      ? {
          name: editing.name,
          type: editing.type,
          amount: moneyToInput(editing.amount),
          categoryId: editing.categoryId,
          paymentMethod: editing.paymentMethod,
          frequency: editing.frequency,
          nextDate: nextDueDate(editing),
          isSubscription: editing.isSubscription,
          notes: editing.notes,
        }
      : {
          name: '',
          type: 'expense',
          amount: '',
          categoryId: defaultSubscription ? 'subscriptions' : '',
          paymentMethod: data.settings.lastPaymentMethod,
          frequency: 'monthly',
          nextDate: today,
          isSubscription: defaultSubscription,
          notes: '',
        },
  );
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const categories = categoriesOfKind(data.customCategories, form.type);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    const amount = parseMoneyInput(form.amount);
    const next = {
      name: validateName(form.name),
      amount: amount.ok ? undefined : amount.error,
      categoryId: categories.some((c) => c.id === form.categoryId) ? undefined : 'Choose a category.',
      nextDate: isValidDate(form.nextDate) ? undefined : 'Enter a valid date.',
      notes: form.notes.length > 1000 ? 'Keep notes under 1000 characters.' : undefined,
    };
    setErrors(next);
    if (!amount.ok || Object.values(next).some(Boolean)) return;

    // Due dates are calculated from startDate, so a changed schedule restarts from the new next date.
    const scheduleChanged = !editing || editing.frequency !== form.frequency || nextDueDate(editing) !== form.nextDate;
    const item: RecurringItem = {
      id: editing?.id ?? createId(),
      name: form.name.trim(),
      type: form.type,
      amount: amount.value,
      categoryId: form.categoryId,
      paymentMethod: form.paymentMethod,
      frequency: form.frequency,
      startDate: editing && !scheduleChanged ? editing.startDate : form.nextDate,
      nextIndex: editing && !scheduleChanged ? editing.nextIndex : 0,
      isSubscription: form.type === 'expense' && form.isSubscription,
      flaggedForReview: editing?.flaggedForReview ?? false,
      active: editing?.active ?? true,
      notes: form.notes.trim(),
      createdAt: editing?.createdAt ?? new Date().toISOString(),
    };
    setSaving(true);
    try {
      await actions.saveRecurring(item);
      toast.success(editing ? 'Saved' : `${item.name} added`);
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
      title={editing ? `Edit ${editing.name}` : form.isSubscription ? 'Add a subscription' : 'Add a recurring item'}
      description="SpendWise reminds you when it is due. It never pays or records anything without you."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="recurring-form" busy={saving}>
            Save
          </Button>
        </>
      }
    >
      <form
        id="recurring-form"
        className="grid gap-4 sm:grid-cols-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Segmented
          label="Type"
          className="flex sm:col-span-2"
          options={[
            { value: 'expense', label: 'Payment' },
            { value: 'income', label: 'Income' },
          ]}
          value={form.type}
          onChange={(type) => set({ type, categoryId: '', isSubscription: type === 'expense' ? form.isSubscription : false })}
        />
        <Field label="Name" htmlFor="rf-name" error={errors.name} className="sm:col-span-2">
          <Input id="rf-name" value={form.name} maxLength={80} placeholder={form.type === 'income' ? 'Monthly allowance' : 'Netflix, rent, gym…'} onChange={(e) => set({ name: e.target.value })} data-autofocus />
        </Field>
        <Field label="Amount (₹)" htmlFor="rf-amount" error={errors.amount}>
          <Input id="rf-amount" inputMode="decimal" value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
        </Field>
        <Field label="How often" htmlFor="rf-frequency">
          <Select id="rf-frequency" value={form.frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABELS[f]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Next due date" htmlFor="rf-date" error={errors.nextDate} hint="Later dates follow from this one.">
          <Input id="rf-date" type="date" value={form.nextDate} onChange={(e) => set({ nextDate: e.target.value })} />
        </Field>
        <Field label="Category" htmlFor="rf-category" error={errors.categoryId}>
          <Select id="rf-category" value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
            <option value="" disabled>
              Choose a category
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Payment method" htmlFor="rf-payment">
          <Select id="rf-payment" value={form.paymentMethod} onChange={(e) => set({ paymentMethod: e.target.value as PaymentMethod })}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </Select>
        </Field>
        {form.type === 'expense' && (
          <div className="flex items-end">
            <Checkbox label="This is a subscription" checked={form.isSubscription} onChange={(e) => set({ isSubscription: e.target.checked })} />
          </div>
        )}
        <Field label="Notes (optional)" htmlFor="rf-notes" error={errors.notes} className="sm:col-span-2">
          <Textarea id="rf-notes" rows={2} maxLength={1000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}

export default function Subscriptions() {
  const { data, today, categoryMap, actions } = useStore();
  const toast = useToast();
  const [view, setView] = useState<'subscriptions' | 'all'>('subscriptions');
  const [form, setForm] = useState<{ editing: RecurringItem | null } | null>(null);
  const [deleting, setDeleting] = useState<RecurringItem | null>(null);
  const [busy, setBusy] = useState(false);

  const items = useMemo(
    () =>
      data.recurring
        .filter((r) => (view === 'subscriptions' ? r.isSubscription : true))
        .sort((a, b) => Number(b.active) - Number(a.active) || nextDueDate(a).localeCompare(nextDueDate(b))),
    [data.recurring, view],
  );
  const activeSubs = data.recurring.filter((r) => r.active && r.isSubscription && r.type === 'expense');
  const subsMonthly = activeSubs.reduce((s, r) => s + monthlyCost(r), 0);
  const allMonthly = data.recurring.filter((r) => r.active && r.type === 'expense').reduce((s, r) => s + monthlyCost(r), 0);
  const toReview = activeSubs.filter((r) => reviewReasons(r, data.recurring, today, data.settings.monthlyIncome).length > 0).length;

  async function run(fn: () => Promise<void>, done: string) {
    try {
      await fn();
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <>
      <PageHeader
        title="Subscriptions"
        description="Subscriptions, bills and regular income in one place."
        actions={
          <Button onClick={() => setForm({ editing: null })}>
            <Plus className="h-4 w-4" aria-hidden /> Add
          </Button>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Subscriptions per month" value={formatINR(subsMonthly)} hint={`${activeSubs.length} active`} />
        <Stat label="Subscriptions per year" value={formatINR(subsMonthly * 12)} />
        <Stat label="All recurring payments" value={formatINR(allMonthly)} hint="Per month, including bills" />
        <Stat label="Worth reviewing" value={String(toReview)} tone={toReview > 0 ? 'warning' : 'neutral'} hint="Based on cost and overlap" />
      </div>

      <Card
        title={
          <Segmented
            label="Show"
            options={[
              { value: 'subscriptions', label: 'Subscriptions' },
              { value: 'all', label: 'All recurring' },
            ]}
            value={view}
            onChange={setView}
          />
        }
      >
        {items.length === 0 ? (
          <EmptyState
            icon={<Repeat className="h-6 w-6" aria-hidden />}
            title={view === 'subscriptions' ? 'No subscriptions yet' : 'No recurring items yet'}
            message="Add streaming, music, cloud storage, phone plans, rent or a regular allowance. SpendWise shows what each costs per month and per year, and reminds you when it is due."
            action={
              <Button onClick={() => setForm({ editing: null })}>
                <Plus className="h-4 w-4" aria-hidden /> Add one
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((r) => {
              const reasons = reviewReasons(r, data.recurring, today, data.settings.monthlyIncome);
              const due = nextDueDate(r);
              const category = findCategory(categoryMap, r.categoryId);
              return (
                <li key={r.id} className={`flex flex-col gap-3 py-4 sm:flex-row sm:items-start ${r.active ? '' : 'opacity-60'}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-slate-900 dark:text-white">{r.name}</p>
                      {!r.active && <Badge>Paused</Badge>}
                      {r.type === 'income' && <Badge tone="positive">Income</Badge>}
                      {reasons.length > 0 && <Badge tone="warning">Review</Badge>}
                    </div>
                    <p className="num mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                      {formatINR(r.amount)} {FREQUENCY_LABELS[r.frequency].toLowerCase()} · {category.name}
                      {r.active && ` · next ${dueText(due, today)}`}
                    </p>
                    {r.frequency !== 'monthly' && (
                      <p className="num text-xs text-slate-400">
                        About {formatINR(monthlyCost(r))} a month · {formatINR(annualCost(r))} a year
                      </p>
                    )}
                    {r.frequency === 'monthly' && <p className="num text-xs text-slate-400">{formatINR(annualCost(r))} a year</p>}
                    {reasons.length > 0 && (
                      <ul className="mt-1.5 space-y-0.5 text-xs text-amber-700 dark:text-amber-400">
                        {reasons.map((reason) => (
                          <li key={reason}>• {reason}</li>
                        ))}
                      </ul>
                    )}
                    {r.notes && <p className="mt-1 text-xs text-slate-400">{r.notes}</p>}
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    {r.type === 'expense' && (
                      <IconButton
                        label={r.flaggedForReview ? `Unflag ${r.name}` : `Flag ${r.name} for review`}
                        aria-pressed={r.flaggedForReview}
                        className={r.flaggedForReview ? 'text-amber-600 dark:text-amber-400' : ''}
                        onClick={() =>
                          run(
                            () => actions.saveRecurring({ ...r, flaggedForReview: !r.flaggedForReview }),
                            r.flaggedForReview ? 'Unflagged' : 'Flagged for review',
                          )
                        }
                      >
                        <Flag className="h-4 w-4" />
                      </IconButton>
                    )}
                    <IconButton
                      label={r.active ? `Pause ${r.name}` : `Resume ${r.name}`}
                      onClick={() => run(() => actions.saveRecurring({ ...r, active: !r.active }), r.active ? 'Paused' : 'Resumed')}
                    >
                      {r.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </IconButton>
                    <IconButton label={`Edit ${r.name}`} onClick={() => setForm({ editing: r })}>
                      <Pencil className="h-4 w-4" />
                    </IconButton>
                    <IconButton label={`Delete ${r.name}`} onClick={() => setDeleting(r)}>
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          SpendWise can’t see whether you use a subscription. “Review” only means it costs a lot, overlaps with another one, renews soon or you
          flagged it.
        </p>
      </Card>

      {form && <RecurringForm editing={form.editing} defaultSubscription={view === 'subscriptions'} onClose={() => setForm(null)} />}
      <ConfirmDialog
        open={!!deleting}
        danger
        busy={busy}
        title={`Delete ${deleting?.name ?? ''}?`}
        confirmLabel="Delete"
        message="The schedule is removed. Transactions you already recorded from it are kept."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setBusy(true);
          await run(() => actions.deleteRecurring(deleting.id), 'Deleted');
          setBusy(false);
          setDeleting(null);
        }}
      />
    </>
  );
}
