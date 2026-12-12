import { DEFAULT_CATEGORIES } from './categories';
import { isValidDate, isValidMonth } from './dates';
import { MAX_AMOUNT } from './transactions';
import type {
  AppData,
  Category,
  CategoryBudget,
  GoalContribution,
  InsightFeedback,
  PlannedExpense,
  RecurringItem,
  SavingsGoal,
  Settings,
  Transaction,
} from './types';
import { DEFAULT_SETTINGS, FREQUENCIES, PAYMENT_METHODS, TRANSACTION_TYPES } from './types';

export const BACKUP_FORMAT = 'spendwise-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  data: AppData;
}

export function createBackup(data: AppData, now = new Date()): BackupFile {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

export class BackupError extends Error {}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(o: Obj, key: string, where: string, opts: { optional?: boolean; max?: number } = {}): string {
  const v = o[key];
  if (v === undefined && opts.optional) return '';
  if (typeof v !== 'string') throw new BackupError(`${where}: "${key}" must be text.`);
  if (opts.max !== undefined && v.length > opts.max) throw new BackupError(`${where}: "${key}" is too long.`);
  return v;
}

function money(o: Obj, key: string, where: string, opts: { allowNegative?: boolean; allowZero?: boolean } = {}): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new BackupError(`${where}: "${key}" must be a whole number of paise.`);
  if (Math.abs(v) > MAX_AMOUNT * 100) throw new BackupError(`${where}: "${key}" is too large.`);
  if (!opts.allowNegative && v < 0) throw new BackupError(`${where}: "${key}" cannot be negative.`);
  if (!opts.allowZero && v === 0) throw new BackupError(`${where}: "${key}" must be more than zero.`);
  return v;
}

function date(o: Obj, key: string, where: string): string {
  const v = o[key];
  if (typeof v !== 'string' || !isValidDate(v)) throw new BackupError(`${where}: "${key}" must be a date like 2026-12-31.`);
  return v;
}

function oneOf<T extends string>(o: Obj, key: string, allowed: readonly T[], where: string): T {
  const v = o[key];
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw new BackupError(`${where}: "${key}" must be one of ${allowed.join(', ')}.`);
  }
  return v as T;
}

function array(o: Obj, key: string): unknown[] {
  const v = o[key];
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new BackupError(`"${key}" must be a list.`);
  return v;
}

function uniqueIds<T extends { id: string }>(list: T[], label: string): T[] {
  const seen = new Set<string>();
  for (const item of list) {
    if (!item.id) throw new BackupError(`${label}: every item needs an id.`);
    if (seen.has(item.id)) throw new BackupError(`${label}: duplicate id "${item.id}".`);
    seen.add(item.id);
  }
  return list;
}

function parseTransaction(v: unknown, i: number): Transaction {
  const where = `Transaction ${i + 1}`;
  if (!isObj(v)) throw new BackupError(`${where} is not valid.`);
  const tx: Transaction = {
    id: str(v, 'id', where, { max: 100 }),
    type: oneOf(v, 'type', TRANSACTION_TYPES, where),
    amount: money(v, 'amount', where),
    categoryId: str(v, 'categoryId', where, { optional: true, max: 100 }),
    date: date(v, 'date', where),
    description: str(v, 'description', where, { optional: true, max: 500 }),
    paymentMethod: oneOf(v, 'paymentMethod', PAYMENT_METHODS, where),
    notes: str(v, 'notes', where, { optional: true, max: 5000 }),
    createdAt: str(v, 'createdAt', where, { optional: true }) || new Date(0).toISOString(),
    updatedAt: str(v, 'updatedAt', where, { optional: true }) || new Date(0).toISOString(),
  };
  if (tx.type !== 'transfer' && !tx.categoryId) throw new BackupError(`${where}: category is missing.`);
  if (v.split !== undefined) {
    if (!isObj(v.split)) throw new BackupError(`${where}: split is not valid.`);
    const people = v.split.people;
    if (typeof people !== 'number' || !Number.isInteger(people) || people < 2) throw new BackupError(`${where}: split people must be 2 or more.`);
    tx.split = { total: money(v.split, 'total', where), people };
  }
  if (v.recurringId !== undefined) tx.recurringId = str(v, 'recurringId', where, { max: 100 });
  return tx;
}

function parseRecurring(v: unknown, i: number): RecurringItem {
  const where = `Recurring item ${i + 1}`;
  if (!isObj(v)) throw new BackupError(`${where} is not valid.`);
  const nextIndex = v.nextIndex;
  if (typeof nextIndex !== 'number' || !Number.isInteger(nextIndex) || nextIndex < 0) throw new BackupError(`${where}: nextIndex is not valid.`);
  return {
    id: str(v, 'id', where, { max: 100 }),
    name: str(v, 'name', where, { max: 200 }),
    type: oneOf(v, 'type', ['expense', 'income'] as const, where),
    amount: money(v, 'amount', where),
    categoryId: str(v, 'categoryId', where, { max: 100 }),
    paymentMethod: oneOf(v, 'paymentMethod', PAYMENT_METHODS, where),
    frequency: oneOf(v, 'frequency', FREQUENCIES, where),
    startDate: date(v, 'startDate', where),
    nextIndex,
    isSubscription: v.isSubscription === true,
    flaggedForReview: v.flaggedForReview === true,
    active: v.active !== false,
    notes: str(v, 'notes', where, { optional: true, max: 5000 }),
    createdAt: str(v, 'createdAt', where, { optional: true }) || new Date(0).toISOString(),
  };
}

function parseGoal(v: unknown, i: number): SavingsGoal {
  const where = `Savings goal ${i + 1}`;
  if (!isObj(v)) throw new BackupError(`${where} is not valid.`);
  const targetDate = v.targetDate === null || v.targetDate === undefined ? null : date(v, 'targetDate', where);
  const contributions: GoalContribution[] = array(v, 'contributions').map((c, j) => {
    const w = `${where}, contribution ${j + 1}`;
    if (!isObj(c)) throw new BackupError(`${w} is not valid.`);
    return { id: str(c, 'id', w, { max: 100 }), date: date(c, 'date', w), amount: money(c, 'amount', w, { allowNegative: true }) };
  });
  return {
    id: str(v, 'id', where, { max: 100 }),
    name: str(v, 'name', where, { max: 200 }),
    target: money(v, 'target', where),
    initialSaved: money(v, 'initialSaved', where, { allowZero: true }),
    contributions,
    targetDate,
    monthlyContribution: money(v, 'monthlyContribution', where, { allowZero: true }),
    createdAt: str(v, 'createdAt', where, { optional: true }) || new Date(0).toISOString(),
  };
}

function parseBudget(v: unknown, i: number): CategoryBudget {
  const where = `Budget ${i + 1}`;
  if (!isObj(v)) throw new BackupError(`${where} is not valid.`);
  const since = str(v, 'since', where);
  if (!isValidMonth(since)) throw new BackupError(`${where}: "since" must be a month like 2026-12.`);
  return { categoryId: str(v, 'categoryId', where, { max: 100 }), amount: money(v, 'amount', where), since };
}

function parsePlanned(v: unknown, i: number): PlannedExpense {
  const where = `Planned expense ${i + 1}`;
  if (!isObj(v)) throw new BackupError(`${where} is not valid.`);
  return {
    id: str(v, 'id', where, { max: 100 }),
    name: str(v, 'name', where, { max: 200 }),
    amount: money(v, 'amount', where),
    date: date(v, 'date', where),
    categoryId: str(v, 'categoryId', where, { optional: true, max: 100 }) || 'other-expense',
  };
}

function parseCategory(v: unknown, i: number): Category {
  const where = `Category ${i + 1}`;
  if (!isObj(v)) throw new BackupError(`${where} is not valid.`);
  const color = str(v, 'color', where, { optional: true });
  return {
    id: str(v, 'id', where, { max: 100 }),
    name: str(v, 'name', where, { max: 60 }),
    kind: oneOf(v, 'kind', ['expense', 'income'] as const, where),
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#94a3b8',
    discretionary: v.discretionary === true,
    builtIn: false,
  };
}

function parseSettings(v: unknown): Settings {
  if (v === undefined) return { ...DEFAULT_SETTINGS };
  if (!isObj(v)) throw new BackupError('Settings are not valid.');
  const s: Settings = { ...DEFAULT_SETTINGS };
  if (v.monthlyIncome !== undefined) s.monthlyIncome = money(v, 'monthlyIncome', 'Settings', { allowZero: true });
  if (v.overallLimit !== undefined) s.overallLimit = money(v, 'overallLimit', 'Settings', { allowZero: true });
  if (typeof v.overallLimitSince === 'string' && isValidMonth(v.overallLimitSince)) s.overallLimitSince = v.overallLimitSince;
  s.carryForward = v.carryForward === true;
  if (v.theme === 'light' || v.theme === 'dark' || v.theme === 'system') s.theme = v.theme;
  if (typeof v.lastPaymentMethod === 'string' && (PAYMENT_METHODS as readonly string[]).includes(v.lastPaymentMethod)) {
    s.lastPaymentMethod = v.lastPaymentMethod as Settings['lastPaymentMethod'];
  }
  if (v.smallPurchaseThreshold !== undefined) s.smallPurchaseThreshold = money(v, 'smallPurchaseThreshold', 'Settings');
  if (typeof v.lastBackupAt === 'string' && !Number.isNaN(Date.parse(v.lastBackupAt))) s.lastBackupAt = v.lastBackupAt;
  if (typeof v.backupReminderSnoozedUntil === 'string' && isValidDate(v.backupReminderSnoozedUntil)) {
    s.backupReminderSnoozedUntil = v.backupReminderSnoozedUntil;
  }
  return s;
}

/** Parses and fully validates a backup file. Throws BackupError with a readable message. */
export function parseBackup(text: string): AppData {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackupError('This file is not valid JSON. Choose a SpendWise backup file.');
  }
  if (!isObj(json) || json.format !== BACKUP_FORMAT) {
    throw new BackupError('This is not a SpendWise backup file.');
  }
  if (typeof json.version !== 'number' || json.version > BACKUP_VERSION) {
    throw new BackupError('This backup was made by a newer version of SpendWise. Update the app and try again.');
  }
  const d = json.data;
  if (!isObj(d)) throw new BackupError('The backup has no data.');

  const feedback: Record<string, InsightFeedback> = {};
  if (isObj(d.insightFeedback)) {
    for (const [k, val] of Object.entries(d.insightFeedback)) {
      if (val === 'useful' || val === 'unnecessary' || val === 'justified') feedback[k] = val;
    }
  }

  const budgets = array(d, 'budgets').map(parseBudget);
  const seenBudget = new Set<string>();
  for (const b of budgets) {
    if (seenBudget.has(b.categoryId)) throw new BackupError(`Two budgets exist for the same category.`);
    seenBudget.add(b.categoryId);
  }

  const customCategories = uniqueIds(array(d, 'customCategories').map(parseCategory), 'Categories');
  for (const c of customCategories) {
    if (DEFAULT_CATEGORIES.some((b) => b.id === c.id)) throw new BackupError(`Category id "${c.id}" clashes with a built-in category.`);
  }

  return {
    transactions: uniqueIds(array(d, 'transactions').map(parseTransaction), 'Transactions'),
    recurring: uniqueIds(array(d, 'recurring').map(parseRecurring), 'Recurring items'),
    goals: uniqueIds(array(d, 'goals').map(parseGoal), 'Savings goals'),
    budgets,
    planned: uniqueIds(array(d, 'planned').map(parsePlanned), 'Planned expenses'),
    customCategories,
    settings: parseSettings(d.settings),
    insightFeedback: feedback,
  };
}
