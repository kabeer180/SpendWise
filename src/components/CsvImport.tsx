import { useMemo, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { useStore } from '../state/store';
import { categoriesOfKind, PAYMENT_METHOD_LABELS } from '../domain/categories';
import { formatDate } from '../domain/dates';
import { formatINR } from '../domain/money';
import {
  buildImportPreview,
  DATE_FORMATS,
  defaultImportOptions,
  guessMapping,
  parseCsv,
  type ColumnMapping,
  type ImportOptions,
  type PreviewRow,
} from '../domain/csv';
import { createId, TYPE_LABELS } from '../domain/transactions';
import { PAYMENT_METHODS, type Transaction } from '../domain/types';
import { readTextFile } from '../lib/files';
import { Badge, Button, Checkbox, cx, Field, Modal, Select } from './ui';
import { errorMessage, useToast } from './Toast';

const FIELD_LABELS: Record<keyof ColumnMapping, string> = {
  date: 'Date',
  amount: 'Amount',
  debit: 'Debit (money out)',
  credit: 'Credit (money in)',
  type: 'Type',
  category: 'Category',
  description: 'Description / merchant',
  paymentMethod: 'Payment method',
  notes: 'Notes',
};

const STATUS: Record<PreviewRow['status'], { label: string; tone: 'positive' | 'negative' | 'warning' }> = {
  valid: { label: 'Ready', tone: 'positive' },
  error: { label: 'Error', tone: 'negative' },
  'duplicate-existing': { label: 'Already added', tone: 'warning' },
  'duplicate-file': { label: 'Repeated in file', tone: 'warning' },
};

const PREVIEW_LIMIT = 100;

interface Loaded {
  fileName: string;
  rows: string[][];
}

export function CsvImport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, actions } = useStore();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [options, setOptions] = useState<ImportOptions | null>(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const reset = () => {
    setLoaded(null);
    setMapping(null);
    setOptions(null);
    setIncludeDuplicates(false);
    setFileError(null);
    if (inputRef.current) inputRef.current.value = '';
  };
  const close = () => {
    if (importing) return;
    reset();
    onClose();
  };

  async function onFile(file: File | undefined) {
    if (!file) return;
    setFileError(null);
    try {
      const text = await readTextFile(file);
      const rows = parseCsv(text);
      if (rows.length === 0) throw new Error('This file is empty.');
      if (rows.length === 1) throw new Error('This file only has one row. Add at least one transaction below the header.');
      const m = guessMapping(rows[0] ?? []);
      setLoaded({ fileName: file.name, rows });
      setMapping(m);
      setOptions(defaultImportOptions(rows, m, data.settings.lastPaymentMethod));
    } catch (err) {
      setFileError(errorMessage(err, 'Could not read this file. Make sure it is a CSV file.'));
    }
  }

  const columnCount = useMemo(() => (loaded ? Math.max(0, ...loaded.rows.slice(0, 50).map((r) => r.length)) : 0), [loaded]);
  const columnNames = useMemo(() => {
    if (!loaded || !options) return [];
    return Array.from({ length: columnCount }, (_, i) => {
      const name = options.hasHeader ? (loaded.rows[0]?.[i] ?? '').trim() : '';
      return name ? `${name} (column ${i + 1})` : `Column ${i + 1}`;
    });
  }, [loaded, options, columnCount]);

  const preview = useMemo(() => {
    if (!loaded || !mapping || !options) return null;
    return buildImportPreview(loaded.rows, mapping, options, data.transactions, data.customCategories);
  }, [loaded, mapping, options, data.transactions, data.customCategories]);

  const toImport = useMemo(() => {
    if (!preview) return [];
    return preview.rows.filter((r) => r.status === 'valid' || (includeDuplicates && r.status !== 'error'));
  }, [preview, includeDuplicates]);

  async function doImport() {
    if (toImport.length === 0) return;
    setImporting(true);
    try {
      const now = new Date().toISOString();
      const list: Transaction[] = toImport.flatMap((r) => (r.transaction ? [{ ...r.transaction, id: createId(), createdAt: now, updatedAt: now }] : []));
      await actions.addTransactions(list);
      toast.success(`Imported ${list.length} transaction${list.length === 1 ? '' : 's'}`);
      setImporting(false);
      reset();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Import failed. Nothing was imported.'));
      setImporting(false);
    }
  }

  const setMap = (key: keyof ColumnMapping, value: string) =>
    setMapping((m) => (m ? { ...m, [key]: value === '' ? null : Number(value) } : m));
  const setOpt = (patch: Partial<ImportOptions>) => setOptions((o) => (o ? { ...o, ...patch } : o));

  const visibleFields: Array<keyof ColumnMapping> = options?.amountMode === 'debit-credit'
    ? ['date', 'debit', 'credit', 'description', 'category', 'type', 'paymentMethod', 'notes']
    : ['date', 'amount', 'description', 'category', 'type', 'paymentMethod', 'notes'];

  const errorRows = preview?.rows.filter((r) => r.status === 'error') ?? [];

  return (
    <Modal
      open={open}
      onClose={close}
      size="xl"
      title="Import transactions from CSV"
      description="Works with most bank, UPI app and spreadsheet exports. Nothing is uploaded; the file is read on this device."
      footer={
        loaded ? (
          <>
            <Button variant="secondary" onClick={reset} disabled={importing}>
              Choose another file
            </Button>
            <Button onClick={doImport} busy={importing} disabled={toImport.length === 0}>
              Import {toImport.length} transaction{toImport.length === 1 ? '' : 's'}
            </Button>
          </>
        ) : undefined
      }
    >
      {!loaded || !mapping || !options || !preview ? (
        <div>
          <label
            htmlFor="csv-file"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 px-6 py-12 text-center hover:border-brand-500 dark:border-slate-700"
          >
            <FileUp className="h-8 w-8 text-brand-600" aria-hidden />
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">Choose a CSV file</span>
            <span className="text-xs text-slate-500">Up to 10 MB. You can check everything before it is imported.</span>
          </label>
          <input
            id="csv-file"
            ref={inputRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          {fileError && (
            <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
              {fileError}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">1. Match your columns</h3>
            <p className="text-xs text-slate-500">
              File: {loaded.fileName} · {loaded.rows.length - (options.hasHeader ? 1 : 0)} rows. SpendWise guessed these from the headers; change any that
              are wrong.
            </p>
            <div className="mt-3 flex flex-wrap gap-4">
              <Checkbox label="First row is a header" checked={options.hasHeader} onChange={(e) => setOpt({ hasHeader: e.target.checked })} />
              <Checkbox
                label="Separate debit and credit columns"
                checked={options.amountMode === 'debit-credit'}
                onChange={(e) => setOpt({ amountMode: e.target.checked ? 'debit-credit' : 'single' })}
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {visibleFields.map((key) => (
                <Field key={key} label={FIELD_LABELS[key]} htmlFor={`map-${key}`}>
                  <Select id={`map-${key}`} value={mapping[key] === null ? '' : String(mapping[key])} onChange={(e) => setMap(key, e.target.value)}>
                    <option value="">Not in file</option>
                    {columnNames.map((name, i) => (
                      <option key={i} value={i}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">2. Check the details</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Date format" htmlFor="opt-date">
                <Select id="opt-date" value={options.dateFormat} onChange={(e) => setOpt({ dateFormat: e.target.value as ImportOptions['dateFormat'] })}>
                  {DATE_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </Select>
              </Field>
              {options.amountMode === 'single' && mapping.type === null && (
                <Field label="Positive amounts are" htmlFor="opt-positive" hint="Negative amounts are always expenses.">
                  <Select
                    id="opt-positive"
                    value={options.positiveMeans}
                    onChange={(e) => setOpt({ positiveMeans: e.target.value as ImportOptions['positiveMeans'] })}
                  >
                    <option value="expense">Expenses</option>
                    <option value="income">Income</option>
                  </Select>
                </Field>
              )}
              <Field label="Category for unknown expenses" htmlFor="opt-expcat">
                <Select id="opt-expcat" value={options.defaultExpenseCategory} onChange={(e) => setOpt({ defaultExpenseCategory: e.target.value })}>
                  {categoriesOfKind(data.customCategories, 'expense').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Category for unknown income" htmlFor="opt-inccat">
                <Select id="opt-inccat" value={options.defaultIncomeCategory} onChange={(e) => setOpt({ defaultIncomeCategory: e.target.value })}>
                  {categoriesOfKind(data.customCategories, 'income').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Payment method if not given" htmlFor="opt-pm">
                <Select
                  id="opt-pm"
                  value={options.defaultPaymentMethod}
                  onChange={(e) => setOpt({ defaultPaymentMethod: e.target.value as ImportOptions['defaultPaymentMethod'] })}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">3. Preview</h3>
            <div className="mt-2 flex flex-wrap gap-2 text-sm">
              <Badge tone="positive">{preview.validCount} ready</Badge>
              <Badge tone="warning">{preview.duplicateCount} possible duplicates</Badge>
              <Badge tone="negative">{preview.errorCount} with errors</Badge>
            </div>
            {preview.duplicateCount > 0 && (
              <div className="mt-3">
                <Checkbox
                  label="Import possible duplicates too"
                  description="Leave this off to skip rows that match a transaction you already have (same type, amount, date and description)."
                  checked={includeDuplicates}
                  onChange={(e) => setIncludeDuplicates(e.target.checked)}
                />
              </div>
            )}
            {errorRows.length > 0 && (
              <details className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300">
                <summary className="cursor-pointer font-medium">
                  {errorRows.length} row{errorRows.length === 1 ? '' : 's'} can’t be imported (they will be skipped)
                </summary>
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                  {errorRows.slice(0, 50).map((r) => (
                    <li key={r.line}>
                      Line {r.line}: {r.errors.join(' ')}
                    </li>
                  ))}
                  {errorRows.length > 50 && <li>…and {errorRows.length - 50} more.</li>}
                </ul>
              </details>
            )}
            <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-medium">Line</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 text-right font-medium">Amount</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.rows.slice(0, PREVIEW_LIMIT).map((r) => (
                    <tr key={r.line} className={cx(r.status === 'error' && 'bg-red-50/50 dark:bg-red-500/5')}>
                      <td className="num px-3 py-2 text-slate-500">{r.line}</td>
                      <td className="px-3 py-2">
                        <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                      </td>
                      {r.transaction ? (
                        <>
                          <td className="px-3 py-2 whitespace-nowrap">{formatDate(r.transaction.date)}</td>
                          <td className="px-3 py-2">{TYPE_LABELS[r.transaction.type]}</td>
                          <td className="num px-3 py-2 text-right">{formatINR(r.transaction.amount)}</td>
                          <td className="max-w-[240px] truncate px-3 py-2" title={r.warnings.join(' ')}>
                            {r.transaction.description || '—'}
                            {r.warnings.length > 0 && <span className="ml-1 text-amber-600">*</span>}
                          </td>
                        </>
                      ) : (
                        <td colSpan={4} className="px-3 py-2 text-red-700 dark:text-red-300">
                          {r.errors.join(' ')}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.rows.length > PREVIEW_LIMIT && (
              <p className="mt-2 text-xs text-slate-500">Showing the first {PREVIEW_LIMIT} rows. All ready rows will be imported.</p>
            )}
            {preview.rows.some((r) => r.warnings.length > 0) && (
              <p className="mt-1 text-xs text-slate-500">* Hover a row to see notes, such as a category that wasn’t recognised.</p>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
