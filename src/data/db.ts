import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppData,
  Category,
  CategoryBudget,
  InsightFeedback,
  PlannedExpense,
  RecurringItem,
  SavingsGoal,
  Settings,
  Transaction,
} from '../domain/types';
import { DEFAULT_SETTINGS, emptyAppData } from '../domain/types';

/**
 * IndexedDB persistence. This is the only module that talks to the browser database.
 * Every change goes through `commit`, which applies all puts and deletes in a single
 * IndexedDB transaction, so a change is either fully saved or not saved at all.
 */

export const DB_NAME = 'spendwise';
export const DB_VERSION = 1;

interface SpendWiseDB extends DBSchema {
  transactions: { key: string; value: Transaction; indexes: { date: string } };
  recurring: { key: string; value: RecurringItem };
  goals: { key: string; value: SavingsGoal };
  budgets: { key: string; value: CategoryBudget };
  planned: { key: string; value: PlannedExpense };
  categories: { key: string; value: Category };
  meta: { key: string; value: unknown };
}

export type StoreName = 'transactions' | 'recurring' | 'goals' | 'budgets' | 'planned' | 'categories';

export interface Changes {
  transactions?: { put?: Transaction[]; delete?: string[] };
  recurring?: { put?: RecurringItem[]; delete?: string[] };
  goals?: { put?: SavingsGoal[]; delete?: string[] };
  budgets?: { put?: CategoryBudget[]; delete?: string[] };
  planned?: { put?: PlannedExpense[]; delete?: string[] };
  categories?: { put?: Category[]; delete?: string[] };
  settings?: Settings;
  insightFeedback?: Record<string, InsightFeedback>;
}

const STORES: StoreName[] = ['transactions', 'recurring', 'goals', 'budgets', 'planned', 'categories'];
const ALL_STORES = [...STORES, 'meta'] as const;

let dbPromise: Promise<IDBPDatabase<SpendWiseDB>> | null = null;

/**
 * Other tabs or windows of SpendWise keep their own copy of the data in memory. After every
 * successful write this tab tells them, so they reload instead of later saving stale copies
 * over what this tab saved. A BroadcastChannel never delivers a message to the object that sent it.
 */
const CHANNEL_NAME = 'spendwise-data';
let channel: BroadcastChannel | null | undefined;

function getChannel(): BroadcastChannel | null {
  if (channel === undefined) {
    channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL_NAME) : null;
    // In Node (tests) an open channel would keep the process alive.
    (channel as { unref?: () => void } | null)?.unref?.();
  }
  return channel;
}

function announceChange() {
  try {
    getChannel()?.postMessage({ type: 'changed' });
  } catch {
    // Telling other tabs is best effort; the data is already saved.
  }
}

/** Calls `listener` whenever another tab saves a change. Returns a function that stops listening. */
export function onExternalChange(listener: () => void): () => void {
  const ch = getChannel();
  if (!ch) return () => undefined;
  const handler = (event: MessageEvent) => {
    if ((event.data as { type?: unknown } | null)?.type === 'changed') listener();
  };
  ch.addEventListener('message', handler);
  return () => ch.removeEventListener('message', handler);
}

export function getDb(): Promise<IDBPDatabase<SpendWiseDB>> {
  if (!dbPromise) {
    dbPromise = openDB<SpendWiseDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('transactions')) {
          const s = db.createObjectStore('transactions', { keyPath: 'id' });
          s.createIndex('date', 'date');
        }
        if (!db.objectStoreNames.contains('recurring')) db.createObjectStore('recurring', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('goals')) db.createObjectStore('goals', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('budgets')) db.createObjectStore('budgets', { keyPath: 'categoryId' });
        if (!db.objectStoreNames.contains('planned')) db.createObjectStore('planned', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('categories')) db.createObjectStore('categories', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      },
      blocked() {
        console.warn('SpendWise database upgrade is blocked by another open tab.');
      },
      blocking(_current, _next, event) {
        // A newer version of SpendWise opened in another tab and needs to upgrade the database.
        // Close this connection so the upgrade is not stuck; the next read or write reopens it.
        (event.target as IDBDatabase).close();
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    }).catch((err: unknown) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

/** Closes the connection (used by tests to simulate a page reload). */
export async function closeDb(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise.catch(() => null);
    db?.close();
    dbPromise = null;
  }
}

export async function loadAll(): Promise<AppData> {
  const db = await getDb();
  const tx = db.transaction(ALL_STORES, 'readonly');
  const [transactions, recurring, goals, budgets, planned, customCategories, settings, insightFeedback] = await Promise.all([
    tx.objectStore('transactions').getAll(),
    tx.objectStore('recurring').getAll(),
    tx.objectStore('goals').getAll(),
    tx.objectStore('budgets').getAll(),
    tx.objectStore('planned').getAll(),
    tx.objectStore('categories').getAll(),
    tx.objectStore('meta').get('settings'),
    tx.objectStore('meta').get('insightFeedback'),
  ]);
  await tx.done;
  const base = emptyAppData();
  return {
    transactions,
    recurring,
    goals,
    budgets,
    planned,
    customCategories,
    settings: { ...DEFAULT_SETTINGS, ...((settings as Partial<Settings> | undefined) ?? {}) },
    insightFeedback: (insightFeedback as Record<string, InsightFeedback> | undefined) ?? base.insightFeedback,
  };
}

export async function commit(changes: Changes): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  await runInTransaction(tx, (ops) => {
    for (const name of STORES) {
      const change = changes[name] as { put?: unknown[]; delete?: string[] } | undefined;
      if (!change) continue;
      const store = tx.objectStore(name);
      for (const key of change.delete ?? []) ops.push(store.delete(key));
      for (const value of change.put ?? []) ops.push((store.put as (v: unknown) => Promise<unknown>)(value));
    }
    if (changes.settings) ops.push(tx.objectStore('meta').put(changes.settings, 'settings'));
    if (changes.insightFeedback) ops.push(tx.objectStore('meta').put(changes.insightFeedback, 'insightFeedback'));
  });
  announceChange();
}

/**
 * Queues the operations and waits for the transaction to finish. If queuing throws (for example
 * a record with an invalid key) or any operation fails, the whole transaction is aborted so
 * nothing from it is saved.
 */
async function runInTransaction(
  tx: { done: Promise<void>; abort(): void },
  queue: (ops: Promise<unknown>[]) => void,
): Promise<void> {
  const ops: Promise<unknown>[] = [];
  try {
    queue(ops);
  } catch (err) {
    // Requests queued before the error will reject with AbortError; that is expected.
    for (const op of ops) op.catch(() => undefined);
    safeAbort(tx);
    tx.done.catch(() => undefined);
    throw err;
  }
  try {
    await Promise.all([...ops, tx.done]);
  } catch (err) {
    for (const op of ops) op.catch(() => undefined);
    safeAbort(tx);
    tx.done.catch(() => undefined);
    throw err;
  }
}

function safeAbort(tx: { abort(): void }) {
  try {
    tx.abort();
  } catch {
    // already finished or aborted
  }
}

/** Replaces everything (used by restore). Runs in one transaction, so a failed restore changes nothing. */
export async function replaceAll(data: AppData): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  await runInTransaction(tx, (ops) => {
    for (const name of ALL_STORES) ops.push(tx.objectStore(name).clear());
    for (const t of data.transactions) ops.push(tx.objectStore('transactions').put(t));
    for (const r of data.recurring) ops.push(tx.objectStore('recurring').put(r));
    for (const g of data.goals) ops.push(tx.objectStore('goals').put(g));
    for (const b of data.budgets) ops.push(tx.objectStore('budgets').put(b));
    for (const p of data.planned) ops.push(tx.objectStore('planned').put(p));
    for (const c of data.customCategories) ops.push(tx.objectStore('categories').put(c));
    ops.push(tx.objectStore('meta').put(data.settings, 'settings'));
    ops.push(tx.objectStore('meta').put(data.insightFeedback, 'insightFeedback'));
  });
  announceChange();
}

/** Asks the browser not to evict SpendWise data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}
