import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { closeDb, DB_NAME, loadAll, replaceAll } from '../data/db';
import { createBackup } from '../domain/backup';
import { today } from '../domain/dates';
import { appData, goal, recurring, rs, tx } from './factories';

async function resetDb() {
  await closeDb();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

async function renderApp(route = 'dashboard') {
  window.location.hash = `#/${route}`;
  const user = userEvent.setup();
  const utils = render(<App />);
  // Screens load lazily; under a busy test run the charts chunk can take over a second.
  await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
  return { user, ...utils };
}

/** Simulates closing the tab and opening the app again. */
async function reload(unmount: () => void, route = 'dashboard') {
  unmount();
  await closeDb();
  return renderApp(route);
}

async function addExpense(user: ReturnType<typeof userEvent.setup>, opts: { amount: string; category: string; description: string }) {
  await user.click(screen.getAllByRole('button', { name: /add transaction/i })[0]!);
  const dialog = await screen.findByRole('dialog', { name: 'Add transaction' });
  await user.type(within(dialog).getByLabelText('Amount (₹)'), opts.amount);
  await user.selectOptions(within(dialog).getByLabelText('Category'), opts.category);
  await user.type(within(dialog).getByLabelText('Merchant or description'), opts.description);
  await user.click(within(dialog).getByRole('button', { name: 'Add' }));
}

describe('SpendWise app', () => {
  beforeEach(async () => {
    await resetDb();
    window.location.hash = '';
  });

  it('adds an expense, shows it on the dashboard and keeps it after a reload', async () => {
    const { user, unmount } = await renderApp();
    expect(screen.getByText('Welcome to SpendWise')).toBeInTheDocument();

    await addExpense(user, { amount: '1,250.50', category: 'Groceries', description: 'BigBasket' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('BigBasket')).toBeInTheDocument();
    expect(screen.getAllByText('₹1,250.50').length).toBeGreaterThan(0);

    const stored = await loadAll();
    expect(stored.transactions).toHaveLength(1);
    expect(stored.transactions[0]).toMatchObject({ type: 'expense', amount: 125050, categoryId: 'groceries', date: today() });

    await reload(unmount);
    expect(await screen.findByText('BigBasket')).toBeInTheDocument();
  });

  it('shows validation errors and saves nothing for an empty form', async () => {
    const { user } = await renderApp();
    await user.click(screen.getAllByRole('button', { name: /add transaction/i })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Add transaction' });
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Enter an amount.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a category.')).toBeInTheDocument();
    expect((await loadAll()).transactions).toHaveLength(0);
  });

  it('warns about a likely duplicate and saves only when confirmed', async () => {
    const { user } = await renderApp();
    await addExpense(user, { amount: '180', category: 'Food delivery', description: 'Swiggy' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await addExpense(user, { amount: '180', category: 'Food delivery', description: 'Swiggy' });
    const dialog = screen.getByRole('dialog', { name: 'Add transaction' });
    expect(await within(dialog).findByText('This looks like a duplicate')).toBeInTheDocument();
    expect((await loadAll()).transactions).toHaveLength(1);

    await user.click(within(dialog).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect((await loadAll()).transactions).toHaveLength(2);
  });

  it('records a split bill as the user’s share', async () => {
    const { user } = await renderApp();
    await user.click(screen.getAllByRole('button', { name: /add transaction/i })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Add transaction' });
    await user.click(within(dialog).getByLabelText(/split this bill/i));
    await user.type(within(dialog).getByLabelText('Full bill (₹)'), '1200');
    await user.clear(within(dialog).getByLabelText('People (incl. you)'));
    await user.type(within(dialog).getByLabelText('People (incl. you)'), '4');
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'Eating out');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [saved] = (await loadAll()).transactions;
    expect(saved).toMatchObject({ amount: rs(300), split: { total: rs(1200), people: 4 } });
  });

  it('edits and deletes a transaction from the transactions screen', async () => {
    await replaceAll(appData({ transactions: [tx({ id: 't1', amount: rs(99), description: 'Chai', categoryId: 'eating-out', date: today() })] }));
    const { user } = await renderApp('transactions');
    await user.click(await screen.findByRole('button', { name: 'Edit Chai' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit transaction' });
    const amount = within(dialog).getByLabelText('Amount (₹)');
    expect(amount).toHaveValue('99');
    await user.clear(amount);
    await user.type(amount, '120');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect((await loadAll()).transactions[0]?.amount).toBe(rs(120));

    await user.click(screen.getByRole('button', { name: 'Delete Chai' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete this transaction?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('No transactions yet')).toBeInTheDocument();
    expect((await loadAll()).transactions).toHaveLength(0);
  });

  it('filters transactions by search text', async () => {
    await replaceAll(
      appData({
        transactions: [
          tx({ id: 'a', amount: rs(50), description: 'Metro card', categoryId: 'transport', date: today() }),
          tx({ id: 'b', amount: rs(400), description: 'Movie night', categoryId: 'entertainment', date: today() }),
        ],
      }),
    );
    const { user } = await renderApp('transactions');
    await screen.findByText('Metro card');
    await user.type(screen.getByLabelText('Search transactions'), 'movie');
    expect(screen.queryByText('Metro card')).not.toBeInTheDocument();
    expect(screen.getByText('Movie night')).toBeInTheDocument();
    expect(screen.getByText('1 transaction')).toBeInTheDocument();
  });

  it('imports a CSV after previewing it, skipping errors and duplicates', async () => {
    await replaceAll(appData({ transactions: [tx({ id: 'old', amount: rs(500), description: 'Rent share', categoryId: 'rent', date: '2026-11-01' })] }));
    const { user } = await renderApp('transactions');
    await user.click(await screen.findByRole('button', { name: /import csv/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Import transactions from CSV' });
    const csv = [
      'Date,Description,Amount,Category',
      '05/11/2026,Zomato order,-320.00,Food delivery',
      '06/11/2026,Allowance,5000,Allowance',
      'not a date,Broken row,10,',
      '01/11/2026,Rent share,-500,Rent',
    ].join('\n');
    await user.upload(within(dialog).getByLabelText(/choose a csv file/i), new File([csv], 'bank.csv', { type: 'text/csv' }));

    expect(await within(dialog).findByText('2 ready')).toBeInTheDocument();
    expect(within(dialog).getByText('1 possible duplicates')).toBeInTheDocument();
    expect(within(dialog).getByText('1 with errors')).toBeInTheDocument();
    // Without a type column, positive amounts default to expenses; mark them as income instead.
    await user.selectOptions(within(dialog).getByLabelText('Positive amounts are'), 'income');
    await user.click(within(dialog).getByRole('button', { name: 'Import 2 transactions' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const stored = (await loadAll()).transactions;
    expect(stored).toHaveLength(3);
    expect(stored.find((t) => t.description === 'Zomato order')).toMatchObject({ type: 'expense', amount: rs(320), categoryId: 'food-delivery', date: '2026-11-05' });
    expect(stored.find((t) => t.description === 'Allowance')).toMatchObject({ type: 'income', amount: rs(5000), categoryId: 'allowance' });
  });

  it('restores a backup after confirmation, replacing current data', async () => {
    await replaceAll(appData({ transactions: [tx({ id: 'cur', amount: rs(10), description: 'Current', date: '2026-12-01' })] }));
    const backup = createBackup(
      appData({ transactions: [tx({ id: 'b1', amount: rs(75), description: 'From backup', categoryId: 'transport', date: today() })] }),
    );
    const { user } = await renderApp('settings');
    const input = screen.getByLabelText('Choose a backup file');
    await user.upload(input, new File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' }));
    const confirm = await screen.findByRole('dialog', { name: 'Replace your data with this backup?' });
    await user.click(within(confirm).getByRole('button', { name: 'Restore backup' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const stored = await loadAll();
    expect(stored.transactions.map((t) => t.id)).toEqual(['b1']);
  });

  it('rejects an invalid backup file without changing data', async () => {
    await replaceAll(appData({ transactions: [tx({ id: 'cur', amount: rs(10), date: '2026-12-01' })] }));
    const { user } = await renderApp('settings');
    await user.upload(screen.getByLabelText('Choose a backup file'), new File(['{"hello": 1}'], 'x.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect((await loadAll()).transactions).toHaveLength(1);
  });

  it.each(['dashboard', 'transactions', 'budgets', 'insights', 'subscriptions', 'goals', 'reports', 'settings'])(
    'renders the %s screen with data without errors',
    async (route) => {
      const d = today();
      await replaceAll(
        appData({
          transactions: [
            tx({ id: 'i', type: 'income', amount: rs(20000), categoryId: 'allowance', date: d }),
            tx({ id: 'e1', amount: rs(450), categoryId: 'food-delivery', description: 'Swiggy', date: d }),
            tx({ id: 'e2', amount: rs(1200), categoryId: 'shopping', description: 'Myntra', date: d }),
            tx({ id: 'r', type: 'refund', amount: rs(200), categoryId: 'shopping', description: 'Return', date: d }),
            tx({ id: 'x', type: 'transfer', amount: rs(1000), categoryId: '', description: 'To savings', date: d }),
          ],
          budgets: [{ categoryId: 'shopping', amount: rs(1500), since: d.slice(0, 7) }],
          goals: [goal({ id: 'g', name: 'Laptop', target: rs(60000), initialSaved: rs(5000), monthlyContribution: rs(3000) })],
          recurring: [recurring({ id: 'n', name: 'Netflix', amount: rs(199), startDate: d })],
        }),
      );
      const { unmount } = await renderApp(route);
      const heading = await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
      expect(heading).toBeInTheDocument();
      expect(screen.queryByText('This screen ran into a problem')).not.toBeInTheDocument();
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      unmount();
    },
  );

  it('reminds about a backup on the dashboard until one is downloaded or snoozed', async () => {
    const transactions = Array.from({ length: 12 }, (_, i) => tx({ id: `b${i}`, amount: rs(100), categoryId: 'groceries', date: today() }));
    await replaceAll(appData({ transactions }));
    const { user, unmount } = await renderApp();
    expect(await screen.findByText('Time for a backup')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remind me in a week' }));
    await waitFor(() => expect(screen.queryByText('Time for a backup')).not.toBeInTheDocument());
    expect((await loadAll()).settings.backupReminderSnoozedUntil).not.toBeNull();
    unmount();

    await replaceAll(appData({ transactions }));
    await closeDb();
    const createObjectURL = vi.fn(() => 'blob:backup');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const second = await renderApp();
    await second.user.click(await screen.findByRole('button', { name: 'Download backup' }));
    await waitFor(() => expect(screen.queryByText('Time for a backup')).not.toBeInTheDocument());
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect((await loadAll()).settings.lastBackupAt).not.toBeNull();
    second.unmount();
  });
});
