import { useEffect, useRef, useState } from 'react';
import { Download, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useStore } from '../state/store';
import { Button, Card, CategoryDot, Checkbox, ConfirmDialog, Field, IconButton, Input, Modal, PageHeader, Segmented } from '../components/ui';
import { errorMessage, useToast } from '../components/Toast';
import { CsvImport } from '../components/CsvImport';
import { parseBackup } from '../domain/backup';
import { allCategories, slugify } from '../domain/categories';
import { transactionsToCsv } from '../domain/csv';
import { formatINR } from '../domain/money';
import type { AppData, Category, CategoryKind, ThemePreference } from '../domain/types';
import { requestPersistentStorage } from '../data/db';
import { downloadText, readTextFile } from '../lib/files';
import { useDownloadBackup } from '../lib/useDownloadBackup';
import { formatDate, today as localToday } from '../domain/dates';
import { moneyToInput, parseMoneyInput, validateName } from '../lib/forms';

const COLORS = ['#0ea5e9', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#ef4444', '#6366f1', '#14b8a6', '#84cc16', '#64748b'];

function CategoryForm({ onClose }: { onClose: () => void }) {
  const { data, actions } = useStore();
  const toast = useToast();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [color, setColor] = useState(COLORS[0] ?? '#64748b');
  const [discretionary, setDiscretionary] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function save() {
    const trimmed = name.trim().replace(/\s+/g, ' ');
    const nameError = validateName(trimmed, 'a category name');
    if (nameError) return setError(nameError);
    const exists = allCategories(data.customCategories).some((c) => c.kind === kind && c.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) return setError('A category with this name already exists.');
    const base = `custom-${slugify(trimmed) || 'category'}`;
    const taken = new Set(allCategories(data.customCategories).map((c) => c.id));
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    const category: Category = { id, name: trimmed, kind, color, discretionary: kind === 'expense' && discretionary, builtIn: false };
    setSaving(true);
    try {
      await actions.saveCategory(category);
      toast.success(`Category “${trimmed}” added`);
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
      title="Add a category"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="category-form" busy={saving}>
            Add category
          </Button>
        </>
      }
    >
      <form
        id="category-form"
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Segmented
          label="Kind"
          className="flex"
          options={[
            { value: 'expense', label: 'Spending' },
            { value: 'income', label: 'Income' },
          ]}
          value={kind}
          onChange={setKind}
        />
        <Field label="Name" htmlFor="cat-name" error={error}>
          <Input id="cat-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} data-autofocus />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Colour</legend>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={`h-8 w-8 rounded-full ring-offset-2 dark:ring-offset-slate-900 ${color === c ? 'ring-2 ring-slate-900 dark:ring-white' : ''}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </fieldset>
        {kind === 'expense' && (
          <Checkbox
            label="Optional spending"
            description="Spending you could cut back on if needed, like entertainment. Used by insights."
            checked={discretionary}
            onChange={(e) => setDiscretionary(e.target.checked)}
          />
        )}
      </form>
    </Modal>
  );
}

function usePersistence() {
  const [state, setState] = useState<'unknown' | 'persisted' | 'not-persisted' | 'unsupported'>('unknown');
  useEffect(() => {
    let cancelled = false;
    if (!navigator.storage?.persisted) {
      setState('unsupported');
      return;
    }
    navigator.storage
      .persisted()
      .then((p) => !cancelled && setState(p ? 'persisted' : 'not-persisted'))
      .catch(() => !cancelled && setState('unsupported'));
    return () => {
      cancelled = true;
    };
  }, []);
  return [state, setState] as const;
}

export default function SettingsPage() {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const restoreInput = useRef<HTMLInputElement>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<AppData | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearText, setClearText] = useState('');
  const [busy, setBusy] = useState(false);
  const [threshold, setThreshold] = useState(moneyToInput(data.settings.smallPurchaseThreshold));
  const [thresholdError, setThresholdError] = useState<string | undefined>();
  const [persistence, setPersistence] = usePersistence();

  const setTheme = (theme: ThemePreference) => actions.updateSettings({ theme }).catch((err: unknown) => toast.error(errorMessage(err)));

  async function saveThreshold() {
    const parsed = parseMoneyInput(threshold);
    if (!parsed.ok) return setThresholdError(parsed.error);
    setThresholdError(undefined);
    try {
      await actions.updateSettings({ smallPurchaseThreshold: parsed.value });
      toast.success('Saved');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const downloadBackup = useDownloadBackup();

  async function onRestoreFile(file: File | undefined) {
    if (restoreInput.current) restoreInput.current.value = '';
    if (!file) return;
    try {
      setPendingRestore(parseBackup(await readTextFile(file)));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not read this backup file.'));
    }
  }

  async function withBusy(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Settings" description="Appearance, categories, backups and your data." />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="Appearance">
            <Segmented
              label="Theme"
              options={[
                { value: 'system', label: 'Match device' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              value={data.settings.theme}
              onChange={(t) => void setTheme(t)}
            />
          </Card>

          <Card title="Insights" description="Fine-tune the spending checks.">
            <form
              className="flex items-start gap-2"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void saveThreshold();
              }}
            >
              <Field
                label="Small purchase limit (₹)"
                htmlFor="s-threshold"
                error={thresholdError}
                hint={`Purchases up to this amount count as small, for the “small purchases add up” insight. Now ${formatINR(data.settings.smallPurchaseThreshold)}.`}
                className="flex-1"
              >
                <Input id="s-threshold" inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
              </Field>
              <Button type="submit" variant="secondary" className="mt-7">
                Save
              </Button>
            </form>
          </Card>

          <Card
            title="Your categories"
            description="Built-in categories can’t be removed. Add your own here."
            action={
              <Button size="sm" variant="secondary" onClick={() => setCategoryOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden /> Add
              </Button>
            }
          >
            {data.customCategories.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">You haven’t added any categories.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.customCategories.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                      <CategoryDot color={c.color} /> {c.name}
                      <span className="text-xs text-slate-400">{c.kind === 'income' ? 'Income' : 'Spending'}</span>
                    </span>
                    <IconButton label={`Delete ${c.name}`} onClick={() => setDeletingCategory(c)}>
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Backup and restore" description="Your data lives only in this browser. Download a backup regularly, especially before clearing browser data or changing devices.">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void downloadBackup()}>
                <Download className="h-4 w-4" aria-hidden /> Download backup (JSON)
              </Button>
              <Button variant="secondary" onClick={() => restoreInput.current?.click()}>
                <Upload className="h-4 w-4" aria-hidden /> Restore from backup
              </Button>
              <input
                ref={restoreInput}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                aria-label="Choose a backup file"
                tabIndex={-1}
                onChange={(e) => void onRestoreFile(e.target.files?.[0])}
              />
            </div>
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              {data.settings.lastBackupAt
                ? `Last backup: ${formatDate(localToday(new Date(data.settings.lastBackupAt)))}`
                : 'You haven’t downloaded a backup on this device yet.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" aria-hidden /> Import CSV
              </Button>
              <Button
                variant="secondary"
                disabled={data.transactions.length === 0}
                onClick={() => {
                  downloadText(`spendwise-all-${today}.csv`, transactionsToCsv(data.transactions, data.customCategories), 'text/csv;charset=utf-8');
                  toast.success(`Exported ${data.transactions.length} transactions`);
                }}
              >
                <Download className="h-4 w-4" aria-hidden /> Export all as CSV
              </Button>
            </div>
          </Card>

          <Card title="Privacy and storage">
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                No account, no server, no ads and no tracking. Nothing leaves this device unless you download a file.
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                SpendWise never asks for UPI PINs, passwords, card numbers or CVVs, and does not read SMS or connect to banks.
              </li>
            </ul>
            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              {persistence === 'persisted' && <p className="text-slate-700 dark:text-slate-300">Your browser has agreed to keep SpendWise data even when storage runs low.</p>}
              {persistence === 'not-persisted' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-slate-700 dark:text-slate-300">Your browser may clear this data if the device runs low on storage.</p>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const ok = await requestPersistentStorage();
                      setPersistence(ok ? 'persisted' : 'not-persisted');
                      if (!ok) toast.error('Your browser declined. Installing SpendWise as an app or keeping backups helps.');
                    }}
                  >
                    Ask to keep data
                  </Button>
                </div>
              )}
              {(persistence === 'unsupported' || persistence === 'unknown') && (
                <p className="text-slate-700 dark:text-slate-300">Keep regular backups; this browser doesn’t report whether storage is permanent.</p>
              )}
            </div>
          </Card>

          <Card title="Delete all data">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Permanently removes all transactions, budgets, goals, subscriptions and categories from this device.
            </p>
            <Button variant="danger" className="mt-3" onClick={() => setClearOpen(true)}>
              <Trash2 className="h-4 w-4" aria-hidden /> Delete everything
            </Button>
          </Card>
        </div>
      </div>

      {categoryOpen && <CategoryForm onClose={() => setCategoryOpen(false)} />}
      <CsvImport open={importOpen} onClose={() => setImportOpen(false)} />

      <ConfirmDialog
        open={!!pendingRestore}
        danger
        busy={busy}
        title="Replace your data with this backup?"
        confirmLabel="Restore backup"
        message={
          pendingRestore && (
            <>
              <p>
                The backup has {pendingRestore.transactions.length} transactions, {pendingRestore.budgets.length} budgets, {pendingRestore.goals.length} goals and{' '}
                {pendingRestore.recurring.length} recurring items.
              </p>
              <p className="mt-2">
                Everything currently in SpendWise ({data.transactions.length} transactions) will be replaced. Download a backup first if you might need it.
              </p>
            </>
          )
        }
        onCancel={() => setPendingRestore(null)}
        onConfirm={() =>
          withBusy(async () => {
            if (!pendingRestore) return;
            await actions.restore(pendingRestore);
            setPendingRestore(null);
            toast.success('Backup restored');
          })
        }
      />

      <ConfirmDialog
        open={!!deletingCategory}
        danger
        busy={busy}
        title={`Delete “${deletingCategory?.name ?? ''}”?`}
        confirmLabel="Delete category"
        message="Categories in use by transactions, budgets or recurring items can’t be deleted."
        onCancel={() => setDeletingCategory(null)}
        onConfirm={() =>
          withBusy(async () => {
            if (!deletingCategory) return;
            await actions.deleteCategory(deletingCategory.id);
            setDeletingCategory(null);
            toast.success('Category deleted');
          })
        }
      />

      <Modal
        open={clearOpen}
        onClose={() => {
          setClearOpen(false);
          setClearText('');
        }}
        title="Delete all SpendWise data?"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setClearOpen(false);
                setClearText('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={busy}
              disabled={clearText.trim().toUpperCase() !== 'DELETE'}
              onClick={() =>
                withBusy(async () => {
                  await actions.clearAll();
                  setClearOpen(false);
                  setClearText('');
                  toast.success('All data deleted');
                })
              }
            >
              Delete everything
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          This can’t be undone. Download a backup first if you might want this data later. Type <strong>DELETE</strong> to confirm.
        </p>
        <label htmlFor="clear-confirm" className="sr-only">
          Type DELETE to confirm
        </label>
        <Input id="clear-confirm" className="mt-3" value={clearText} autoComplete="off" onChange={(e) => setClearText(e.target.value)} />
      </Modal>
    </>
  );
}
