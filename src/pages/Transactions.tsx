import { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Receipt, Search, Upload, X } from 'lucide-react';
import { useStore } from '../state/store';
import { useQuickAdd } from '../components/QuickAdd';
import { TransactionRow } from '../components/TransactionRow';
import { DeleteTransactionDialog } from '../components/DeleteTransaction';
import { CsvImport } from '../components/CsvImport';
import { Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select } from '../components/ui';
import { useToast } from '../components/Toast';
import { summarize } from '../domain/calculations';
import { PAYMENT_METHOD_LABELS } from '../domain/categories';
import { formatDate, relativeDayLabel } from '../domain/dates';
import { formatINR } from '../domain/money';
import { transactionsToCsv } from '../domain/csv';
import { EMPTY_FILTERS, filterTransactions, hasActiveFilters, TYPE_LABELS, type TransactionFilters } from '../domain/transactions';
import { PAYMENT_METHODS, TRANSACTION_TYPES, type Transaction } from '../domain/types';
import { downloadText } from '../lib/files';

const PAGE_SIZE = 100;

export function Transactions() {
  const { data, categories, categoryMap, today } = useStore();
  const quickAdd = useQuickAdd();
  const toast = useToast();
  const [filters, setFilters] = useState<TransactionFilters>(EMPTY_FILTERS);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [importOpen, setImportOpen] = useState(() => window.location.hash.includes('?import'));
  const [exportOpen, setExportOpen] = useState(false);

  // Links like #/transactions?import open the importer once, then the address is tidied.
  useEffect(() => {
    if (window.location.hash.includes('?import')) history.replaceState(null, '', '#/transactions');
  }, []);

  const filtered = useMemo(() => filterTransactions(data.transactions, filters, categoryMap), [data.transactions, filters, categoryMap]);
  const totals = useMemo(() => summarize(filtered, '0000-01-01', '9999-12-31'), [filtered]);
  const active = hasActiveFilters(filters);
  const dateError = filters.start && filters.end && filters.start > filters.end ? 'The start date is after the end date.' : undefined;

  const groups = useMemo(() => {
    const out: Array<{ date: string; items: Transaction[] }> = [];
    for (const t of filtered.slice(0, limit)) {
      const last = out[out.length - 1];
      if (last && last.date === t.date) last.items.push(t);
      else out.push({ date: t.date, items: [t] });
    }
    return out;
  }, [filtered, limit]);

  const set = (patch: Partial<TransactionFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setLimit(PAGE_SIZE);
  };

  function exportCsv(list: readonly Transaction[], label: string) {
    if (list.length === 0) {
      toast.error('There are no transactions to export.');
      return;
    }
    downloadText(`spendwise-${label}-${today}.csv`, transactionsToCsv(list, data.customCategories), 'text/csv;charset=utf-8');
    toast.success(`Exported ${list.length} transaction${list.length === 1 ? '' : 's'}`);
    setExportOpen(false);
  }

  return (
    <>
      <PageHeader
        title="Transactions"
        description="Search, filter, edit and export everything you have recorded."
        actions={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" aria-hidden /> Import CSV
            </Button>
            <Button variant="secondary" onClick={() => setExportOpen(true)} disabled={data.transactions.length === 0}>
              <Download className="h-4 w-4" aria-hidden /> Export
            </Button>
            <Button onClick={() => quickAdd.open()}>
              <Plus className="h-4 w-4" aria-hidden /> Add
            </Button>
          </>
        }
      />

      {data.transactions.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Receipt className="h-6 w-6" aria-hidden />}
            title="No transactions yet"
            message="Add your first expense or income, or import a CSV from your bank or UPI app."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => quickAdd.open()}>
                  <Plus className="h-4 w-4" aria-hidden /> Add transaction
                </Button>
                <Button variant="secondary" onClick={() => setImportOpen(true)}>
                  <Upload className="h-4 w-4" aria-hidden /> Import CSV
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative sm:col-span-2">
                <label htmlFor="tx-search" className="sr-only">
                  Search transactions
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <Input
                  id="tx-search"
                  type="search"
                  placeholder="Search description, notes, category or amount"
                  className="pl-9"
                  value={filters.query}
                  onChange={(e) => set({ query: e.target.value })}
                />
              </div>
              <Select aria-label="Type" value={filters.type} onChange={(e) => set({ type: e.target.value as TransactionFilters['type'] })}>
                <option value="all">All types</option>
                {TRANSACTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
              <Select aria-label="Category" value={filters.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
                <option value="all">All categories</option>
                <optgroup label="Spending">
                  {categories
                    .filter((c) => c.kind === 'expense')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Income">
                  {categories
                    .filter((c) => c.kind === 'income')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              </Select>
              <Select
                aria-label="Payment method"
                className="lg:col-span-2"
                value={filters.paymentMethod}
                onChange={(e) => set({ paymentMethod: e.target.value as TransactionFilters['paymentMethod'] })}
              >
                <option value="all">All payment methods</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </Select>
              <Field label="From" htmlFor="tx-from" className="lg:col-span-2" error={dateError}>
                <Input id="tx-from" type="date" value={filters.start} onChange={(e) => set({ start: e.target.value })} />
              </Field>
              <Field label="To" htmlFor="tx-to" className="lg:col-span-2">
                <Input id="tx-to" type="date" value={filters.end} onChange={(e) => set({ end: e.target.value })} />
              </Field>
              <div className="flex items-end lg:col-span-2">
                {active && (
                  <Button variant="ghost" onClick={() => set(EMPTY_FILTERS)}>
                    <X className="h-4 w-4" aria-hidden /> Clear filters
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <div className="flex flex-wrap gap-x-6 gap-y-1 px-1 text-sm text-slate-500 dark:text-slate-400" aria-live="polite">
            <span>
              {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
            </span>
            <span>
              Spent <strong className="num text-slate-900 dark:text-white">{formatINR(totals.expenses)}</strong>
            </span>
            <span>
              Income <strong className="num text-emerald-600 dark:text-emerald-400">{formatINR(totals.income)}</strong>
            </span>
            {totals.transfers > 0 && (
              <span>
                Transfers <strong className="num text-slate-700 dark:text-slate-300">{formatINR(totals.transfers)}</strong>
              </span>
            )}
          </div>

          <Card>
            {filtered.length === 0 ? (
              <EmptyState
                icon={<Search className="h-6 w-6" aria-hidden />}
                title="No matching transactions"
                message="Try a different search or clear the filters."
                action={
                  <Button variant="secondary" onClick={() => set(EMPTY_FILTERS)}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <div className="-my-2">
                {groups.map((g) => (
                  <section key={g.date} aria-label={formatDate(g.date, { withYear: true })}>
                    <h3 className="sticky top-14 z-10 -mx-4 bg-white/95 px-4 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-slate-400 backdrop-blur sm:-mx-5 sm:px-5 lg:top-0 dark:bg-slate-900/95">
                      {relativeDayLabel(g.date, today)}
                    </h3>
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {g.items.map((t) => (
                        <TransactionRow
                          key={t.id}
                          transaction={t}
                          categoryMap={categoryMap}
                          showDate={false}
                          onEdit={quickAdd.open}
                          onDelete={setDeleting}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
                {filtered.length > limit && (
                  <div className="py-4 text-center">
                    <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
                      Show more ({filtered.length - limit} left)
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      <DeleteTransactionDialog transaction={deleting} onClose={() => setDeleting(null)} />
      <CsvImport open={importOpen} onClose={() => setImportOpen(false)} />
      <Modal open={exportOpen} onClose={() => setExportOpen(false)} title="Export transactions to CSV" description="The file opens in Excel, Google Sheets or Numbers.">
        <div className="space-y-3">
          <Button className="w-full" onClick={() => exportCsv(filtered, active ? 'filtered' : 'all')}>
            {active ? `Export the ${filtered.length} filtered transactions` : `Export all ${filtered.length} transactions`}
          </Button>
          {active && (
            <Button variant="secondary" className="w-full" onClick={() => exportCsv(data.transactions, 'all')}>
              Export all {data.transactions.length} transactions
            </Button>
          )}
        </div>
      </Modal>
    </>
  );
}
