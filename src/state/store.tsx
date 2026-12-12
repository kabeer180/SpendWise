import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { allCategories, buildCategoryMap } from '../domain/categories';
import { today as getToday } from '../domain/dates';
import { createId } from '../domain/transactions';
import { nextDueDate } from '../domain/recurring';
import { commit, loadAll, onExternalChange, replaceAll, requestPersistentStorage, type Changes } from '../data/db';
import type {
  AppData,
  Category,
  CategoryBudget,
  GoalContribution,
  ISODate,
  InsightFeedback,
  PlannedExpense,
  RecurringItem,
  SavingsGoal,
  Settings,
  Transaction,
} from '../domain/types';
import { emptyAppData } from '../domain/types';

/**
 * The single source of truth for app data. Components read from here and change data only
 * through these actions. Each action saves to IndexedDB first and updates the in-memory state
 * only after the save succeeds, so the screen never shows data that wasn't stored.
 *
 * Actions run one at a time, in the order they were called. Many of them read the current data
 * and write back a changed copy (settings, insight feedback, goal contributions), so two running
 * at once could each start from the same copy and the second would undo the first.
 */

export type LoadStatus = 'loading' | 'ready' | 'error';

export interface StoreActions {
  saveTransaction(tx: Transaction): Promise<void>;
  addTransactions(list: Transaction[]): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  saveRecurring(item: RecurringItem): Promise<void>;
  deleteRecurring(id: string): Promise<void>;
  /** Records the next due occurrence as a transaction and moves the schedule forward. */
  recordRecurring(id: string, date?: ISODate): Promise<Transaction>;
  /** Skips the next due occurrence without recording a transaction. */
  skipRecurring(id: string): Promise<void>;
  saveGoal(goal: SavingsGoal): Promise<void>;
  deleteGoal(id: string): Promise<void>;
  addContribution(goalId: string, contribution: Omit<GoalContribution, 'id'>): Promise<void>;
  saveBudget(budget: CategoryBudget): Promise<void>;
  deleteBudget(categoryId: string): Promise<void>;
  savePlanned(item: PlannedExpense): Promise<void>;
  deletePlanned(id: string): Promise<void>;
  saveCategory(category: Category): Promise<void>;
  deleteCategory(id: string): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  setInsightFeedback(id: string, value: InsightFeedback | null): Promise<void>;
  restore(data: AppData): Promise<void>;
  clearAll(): Promise<void>;
}

export interface StoreValue {
  status: LoadStatus;
  error: string | null;
  data: AppData;
  categories: Category[];
  categoryMap: Map<string, Category>;
  today: ISODate;
  actions: StoreActions;
  reload(): void;
}

const StoreContext = createContext<StoreValue | null>(null);

function upsert<T>(list: readonly T[], item: T, key: (x: T) => string): T[] {
  const k = key(item);
  const idx = list.findIndex((x) => key(x) === k);
  if (idx === -1) return [...list, item];
  const copy = [...list];
  copy[idx] = item;
  return copy;
}

const byId = (x: { id: string }) => x.id;

/** Keeps "today" correct when the app stays open past midnight or is resumed later. */
function useToday(): ISODate {
  const [value, setValue] = useState(() => getToday());
  useEffect(() => {
    const update = () => setValue((prev) => {
      const next = getToday();
      return next === prev ? prev : next;
    });
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return value;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [data, setDataState] = useState<AppData>(emptyAppData);
  const dataRef = useRef<AppData>(data);
  const [loadCount, setLoadCount] = useState(0);
  const today = useToday();
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());

  /** Runs `task` after every earlier queued task has finished, successfully or not. */
  const serial = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const result = queueRef.current.then(task);
    queueRef.current = result.catch(() => undefined);
    return result;
  }, []);

  const setData = useCallback((next: AppData) => {
    dataRef.current = next;
    setDataState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    loadAll()
      .then((loaded) => {
        if (cancelled) return;
        setData(loaded);
        setStatus('ready');
        setError(null);
        if (loaded.transactions.length > 0) void requestPersistentStorage();
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error(err);
        setError(
          'SpendWise could not open its storage on this device. If you are in a private or incognito window, open SpendWise in a normal window. Your browser may also be blocking site storage.',
        );
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [loadCount, setData]);

  // Another tab saved a change: reload so this tab shows it and never writes back stale data.
  useEffect(() => {
    if (status !== 'ready') return;
    let active = true;
    const stop = onExternalChange(() => {
      void serial(async () => {
        try {
          const loaded = await loadAll();
          if (active) setData(loaded);
        } catch (err) {
          console.error(err);
        }
      });
    });
    return () => {
      active = false;
      stop();
    };
  }, [status, serial, setData]);

  /** Saves changes, then applies the same changes to memory. */
  const apply = useCallback(
    async (changes: Changes, update: (d: AppData) => AppData) => {
      await commit(changes);
      setData(update(dataRef.current));
    },
    [setData],
  );

  const actions = useMemo<StoreActions>(() => {
    const get = () => dataRef.current;
    const raw: StoreActions = {
      async saveTransaction(tx) {
        const settings: Settings = { ...get().settings, lastPaymentMethod: tx.paymentMethod };
        await apply({ transactions: { put: [tx] }, settings }, (d) => ({
          ...d,
          settings,
          transactions: upsert(d.transactions, tx, byId),
        }));
        if (get().transactions.length === 1) void requestPersistentStorage();
      },
      async addTransactions(list) {
        if (list.length === 0) return;
        await apply({ transactions: { put: list } }, (d) => {
          let next = d.transactions;
          for (const t of list) next = upsert(next, t, byId);
          return { ...d, transactions: next };
        });
        void requestPersistentStorage();
      },
      async deleteTransaction(id) {
        await apply({ transactions: { delete: [id] } }, (d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== id) }));
      },
      async saveRecurring(item) {
        await apply({ recurring: { put: [item] } }, (d) => ({ ...d, recurring: upsert(d.recurring, item, byId) }));
      },
      async deleteRecurring(id) {
        // Past transactions recorded from this item are kept; only the schedule is removed.
        await apply({ recurring: { delete: [id] } }, (d) => ({ ...d, recurring: d.recurring.filter((r) => r.id !== id) }));
      },
      async recordRecurring(id, date) {
        const item = get().recurring.find((r) => r.id === id);
        if (!item) throw new Error('This recurring item no longer exists.');
        const now = new Date().toISOString();
        const tx: Transaction = {
          id: createId(),
          type: item.type,
          amount: item.amount,
          categoryId: item.categoryId,
          date: date ?? nextDueDate(item),
          description: item.name,
          paymentMethod: item.paymentMethod,
          notes: '',
          recurringId: item.id,
          createdAt: now,
          updatedAt: now,
        };
        const updated: RecurringItem = { ...item, nextIndex: item.nextIndex + 1 };
        await apply({ transactions: { put: [tx] }, recurring: { put: [updated] } }, (d) => ({
          ...d,
          transactions: upsert(d.transactions, tx, byId),
          recurring: upsert(d.recurring, updated, byId),
        }));
        return tx;
      },
      async skipRecurring(id) {
        const item = get().recurring.find((r) => r.id === id);
        if (!item) throw new Error('This recurring item no longer exists.');
        const updated: RecurringItem = { ...item, nextIndex: item.nextIndex + 1 };
        await apply({ recurring: { put: [updated] } }, (d) => ({ ...d, recurring: upsert(d.recurring, updated, byId) }));
      },
      async saveGoal(goal) {
        await apply({ goals: { put: [goal] } }, (d) => ({ ...d, goals: upsert(d.goals, goal, byId) }));
      },
      async deleteGoal(id) {
        await apply({ goals: { delete: [id] } }, (d) => ({ ...d, goals: d.goals.filter((g) => g.id !== id) }));
      },
      async addContribution(goalId, contribution) {
        const goal = get().goals.find((g) => g.id === goalId);
        if (!goal) throw new Error('This goal no longer exists.');
        const updated: SavingsGoal = { ...goal, contributions: [...goal.contributions, { ...contribution, id: createId() }] };
        await apply({ goals: { put: [updated] } }, (d) => ({ ...d, goals: upsert(d.goals, updated, byId) }));
      },
      async saveBudget(budget) {
        await apply({ budgets: { put: [budget] } }, (d) => ({
          ...d,
          budgets: upsert(d.budgets, budget, (b) => b.categoryId),
        }));
      },
      async deleteBudget(categoryId) {
        await apply({ budgets: { delete: [categoryId] } }, (d) => ({
          ...d,
          budgets: d.budgets.filter((b) => b.categoryId !== categoryId),
        }));
      },
      async savePlanned(item) {
        await apply({ planned: { put: [item] } }, (d) => ({ ...d, planned: upsert(d.planned, item, byId) }));
      },
      async deletePlanned(id) {
        await apply({ planned: { delete: [id] } }, (d) => ({ ...d, planned: d.planned.filter((p) => p.id !== id) }));
      },
      async saveCategory(category) {
        await apply({ categories: { put: [category] } }, (d) => ({
          ...d,
          customCategories: upsert(d.customCategories, category, byId),
        }));
      },
      async deleteCategory(id) {
        const d = get();
        const inUse =
          d.transactions.some((t) => t.categoryId === id) ||
          d.recurring.some((r) => r.categoryId === id) ||
          d.budgets.some((b) => b.categoryId === id) ||
          d.planned.some((p) => p.categoryId === id);
        if (inUse) throw new Error('This category is used by transactions, budgets or recurring items, so it cannot be deleted.');
        await apply({ categories: { delete: [id] } }, (x) => ({
          ...x,
          customCategories: x.customCategories.filter((c) => c.id !== id),
        }));
      },
      async updateSettings(patch) {
        const settings: Settings = { ...get().settings, ...patch };
        await apply({ settings }, (d) => ({ ...d, settings }));
      },
      async setInsightFeedback(id, value) {
        const insightFeedback = { ...get().insightFeedback };
        if (value === null) delete insightFeedback[id];
        else insightFeedback[id] = value;
        await apply({ insightFeedback }, (d) => ({ ...d, insightFeedback }));
      },
      async restore(next) {
        await replaceAll(next);
        setData(next);
      },
      async clearAll() {
        const empty = emptyAppData();
        empty.settings.theme = get().settings.theme;
        await replaceAll(empty);
        setData(empty);
      },
    };
    const queued = {} as Record<string, (...args: unknown[]) => Promise<unknown>>;
    for (const [name, fn] of Object.entries(raw) as Array<[string, (...args: unknown[]) => Promise<unknown>]>) {
      queued[name] = (...args) => serial(() => fn(...args));
    }
    return queued as unknown as StoreActions;
  }, [apply, serial, setData]);

  const categories = useMemo(() => allCategories(data.customCategories), [data.customCategories]);
  const categoryMap = useMemo(() => buildCategoryMap(data.customCategories), [data.customCategories]);
  const reload = useCallback(() => setLoadCount((n) => n + 1), []);

  const value = useMemo<StoreValue>(
    () => ({ status, error, data, categories, categoryMap, today, actions, reload }),
    [status, error, data, categories, categoryMap, today, actions, reload],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
