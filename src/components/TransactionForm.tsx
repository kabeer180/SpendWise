import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useStore } from '../state/store';
import { categoriesOfKind, PAYMENT_METHOD_LABELS } from '../domain/categories';
import { formatDate } from '../domain/dates';
import { findDuplicates } from '../domain/duplicates';
import { formatINR, parseAmount, paiseToRupees } from '../domain/money';
import {
  buildTransaction,
  splitShare,
  TYPE_LABELS,
  validateTransactionDraft,
  type DraftErrors,
  type TransactionDraft,
  type ValidatedTransaction,
} from '../domain/transactions';
import { PAYMENT_METHODS, TRANSACTION_TYPES, type Transaction, type TransactionType } from '../domain/types';
import { Button, Checkbox, Field, Input, Modal, Segmented, Select, Textarea } from './ui';
import { errorMessage, useToast } from './Toast';

function amountText(paise: number): string {
  return String(paiseToRupees(paise));
}

function initialDraft(editing: Transaction | null, today: string, lastPaymentMethod: TransactionDraft['paymentMethod']): TransactionDraft {
  if (!editing) {
    return {
      type: 'expense',
      amountText: '',
      categoryId: '',
      date: today,
      description: '',
      paymentMethod: lastPaymentMethod,
      notes: '',
      splitEnabled: false,
      splitTotalText: '',
      splitPeople: '2',
    };
  }
  return {
    type: editing.type,
    amountText: amountText(editing.amount),
    categoryId: editing.categoryId,
    date: editing.date,
    description: editing.description,
    paymentMethod: editing.paymentMethod,
    notes: editing.notes,
    splitEnabled: !!editing.split,
    splitTotalText: editing.split ? amountText(editing.split.total) : '',
    splitPeople: editing.split ? String(editing.split.people) : '2',
  };
}

const TYPE_HINTS: Record<TransactionType, string> = {
  expense: 'Money you spent.',
  income: 'Money you received, like allowance or salary.',
  refund: 'Money returned for something you bought. It lowers that category’s spending; it is not income.',
  transfer: 'Moving your own money, like bank to wallet or into savings. Not counted as income or spending.',
};

export function TransactionForm({ editing, onClose }: { editing: Transaction | null; onClose: () => void }) {
  const { data, categoryMap, today, actions } = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState<TransactionDraft>(() => initialDraft(editing, today, data.settings.lastPaymentMethod));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [duplicates, setDuplicates] = useState<Transaction[] | null>(null);
  const [saving, setSaving] = useState(false);

  const kind = draft.type === 'income' ? 'income' : 'expense';
  const categoryOptions = useMemo(() => categoriesOfKind(data.customCategories, kind), [data.customCategories, kind]);

  const update = (patch: Partial<TransactionDraft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      // Keep the category valid for the chosen type.
      if (patch.type && patch.type !== d.type) {
        const nextKind = patch.type === 'income' ? 'income' : 'expense';
        const current = categoryMap.get(next.categoryId);
        if (!current || current.kind !== nextKind) next.categoryId = '';
        if (patch.type !== 'expense') next.splitEnabled = false;
      }
      return next;
    });
    setDuplicates(null);
  };

  const splitPreview = useMemo(() => {
    if (!draft.splitEnabled) return null;
    const total = parseAmount(draft.splitTotalText);
    const people = Number(draft.splitPeople);
    if (!total || total.negative || total.paise <= 0 || !Number.isInteger(people) || people < 2 || people > 100) return null;
    return splitShare(total.paise, people);
  }, [draft.splitEnabled, draft.splitTotalText, draft.splitPeople]);

  async function save(value: ValidatedTransaction) {
    setSaving(true);
    try {
      await actions.saveTransaction(buildTransaction(value, editing ?? undefined));
      toast.success(editing ? 'Transaction updated' : `${TYPE_LABELS[value.type]} of ${formatINR(value.amount)} added`);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the transaction. Please try again.'));
      setSaving(false);
    }
  }

  function onSubmit(e: { preventDefault(): void }, confirmDuplicate = false) {
    e.preventDefault();
    if (saving) return;
    const result = validateTransactionDraft(draft, categoryMap);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    if (!confirmDuplicate) {
      const found = findDuplicates(result.value, data.transactions, editing?.id);
      if (found.length > 0) {
        setDuplicates(found);
        return;
      }
    }
    void save(result.value);
  }

  const title = editing ? 'Edit transaction' : 'Add transaction';
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          {duplicates ? (
            <Button busy={saving} onClick={(e) => onSubmit(e, true)}>
              Save anyway
            </Button>
          ) : (
            <Button type="submit" form="transaction-form" busy={saving}>
              {editing ? 'Save changes' : 'Add'}
            </Button>
          )}
        </>
      }
    >
      <form id="transaction-form" onSubmit={(e) => onSubmit(e)} noValidate className="space-y-4">
        <div>
          <Segmented
            label="Transaction type"
            className="flex w-full"
            options={TRANSACTION_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
            value={draft.type}
            onChange={(type) => update({ type })}
          />
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{TYPE_HINTS[draft.type]}</p>
        </div>

        {draft.splitEnabled ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Full bill (₹)" htmlFor="tx-split-total" error={errors.split}>
              <Input
                id="tx-split-total"
                inputMode="decimal"
                autoComplete="off"
                placeholder="1,200"
                value={draft.splitTotalText}
                invalid={!!errors.split}
                onChange={(e) => update({ splitTotalText: e.target.value })}
                data-autofocus
              />
            </Field>
            <Field label="People (incl. you)" htmlFor="tx-split-people">
              <Input
                id="tx-split-people"
                type="number"
                min={2}
                max={100}
                step={1}
                value={draft.splitPeople}
                onChange={(e) => update({ splitPeople: e.target.value })}
              />
            </Field>
            <p className="col-span-2 -mt-1 text-sm text-slate-600 dark:text-slate-300">
              Your share: <strong className="num">{splitPreview === null ? '—' : formatINR(splitPreview)}</strong>. Only your share counts as
              spending.
            </p>
          </div>
        ) : (
          <Field label="Amount (₹)" htmlFor="tx-amount" error={errors.amount}>
            <Input
              id="tx-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              className="text-lg font-semibold"
              value={draft.amountText}
              invalid={!!errors.amount}
              onChange={(e) => update({ amountText: e.target.value })}
              data-autofocus
            />
          </Field>
        )}

        {draft.type === 'expense' && (
          <Checkbox
            label="Split this bill"
            description="Enter the full bill and the number of people; SpendWise records your share."
            checked={draft.splitEnabled}
            onChange={(e) => update({ splitEnabled: e.target.checked })}
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {draft.type !== 'transfer' && (
            <Field label="Category" htmlFor="tx-category" error={errors.categoryId}>
              <Select
                id="tx-category"
                value={draft.categoryId}
                invalid={!!errors.categoryId}
                onChange={(e) => update({ categoryId: e.target.value })}
              >
                <option value="" disabled>
                  Choose a category
                </option>
                {categoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Date" htmlFor="tx-date" error={errors.date}>
            <Input
              id="tx-date"
              type="date"
              value={draft.date}
              max="9999-12-31"
              invalid={!!errors.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          </Field>
          <Field
            label={draft.type === 'income' ? 'From' : draft.type === 'transfer' ? 'Description' : 'Merchant or description'}
            htmlFor="tx-description"
            error={errors.description}
          >
            <Input
              id="tx-description"
              autoComplete="off"
              placeholder={draft.type === 'transfer' ? 'Bank to savings' : draft.type === 'income' ? 'Mom, employer…' : 'Swiggy, auto, chai…'}
              value={draft.description}
              maxLength={200}
              invalid={!!errors.description}
              onChange={(e) => update({ description: e.target.value })}
            />
          </Field>
          <Field label="Payment method" htmlFor="tx-payment" error={errors.paymentMethod}>
            <Select
              id="tx-payment"
              value={draft.paymentMethod}
              onChange={(e) => update({ paymentMethod: e.target.value as TransactionDraft['paymentMethod'] })}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="Notes (optional)" htmlFor="tx-notes" error={errors.notes}>
          <Textarea
            id="tx-notes"
            rows={2}
            maxLength={1000}
            value={draft.notes}
            onChange={(e) => update({ notes: e.target.value })}
          />
        </Field>

        {duplicates && (
          <div role="alert" className="flex gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p className="font-medium">This looks like a duplicate</p>
              <p className="mt-0.5">
                You already have {duplicates.length === 1 ? 'a transaction' : `${duplicates.length} transactions`} with the same amount and
                date
                {duplicates[0]?.description ? ` (“${duplicates[0].description}”, ${formatDate(duplicates[0].date)})` : ''}. Save it anyway if
                this is a separate purchase.
              </p>
            </div>
          </div>
        )}
        {/* Lets Enter submit the form from any field. */}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
