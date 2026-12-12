import { addDays, daysBetween, today as localToday } from './dates';
import type { AppData, ISODate } from './types';

/** Remind when the last backup is this many days old and something changed since. */
export const BACKUP_REMINDER_DAYS = 30;
/** Remind when this many transactions were added or edited since the last backup. */
export const BACKUP_REMINDER_CHANGES = 50;
/** Don't ask for a first backup until there is something worth keeping. */
export const BACKUP_REMINDER_MIN_TRANSACTIONS = 10;
/** "Remind me later" hides the reminder for this many days. */
export const BACKUP_SNOOZE_DAYS = 7;

export interface BackupReminder {
  reason: 'never' | 'old' | 'many-changes';
  /** Whole days since the last backup, or null when there has never been one. */
  daysSince: number | null;
  /** Transactions added or edited since the last backup (all of them when there was none). */
  changedSince: number;
  message: string;
}

/**
 * Decides whether to remind the user to download a backup. SpendWise keeps data only in this
 * browser, so a backup is the only copy that survives a lost phone or cleared site data.
 */
export function backupReminder(data: Pick<AppData, 'transactions' | 'settings'>, now: Date = new Date()): BackupReminder | null {
  const { lastBackupAt, backupReminderSnoozedUntil } = data.settings;
  const todayDate = localToday(now);
  if (backupReminderSnoozedUntil && todayDate < backupReminderSnoozedUntil) return null;

  const plural = (n: number, word: string) => `${n.toLocaleString('en-IN')} ${word}${n === 1 ? '' : 's'}`;

  if (!lastBackupAt) {
    const count = data.transactions.length;
    if (count < BACKUP_REMINDER_MIN_TRANSACTIONS) return null;
    return {
      reason: 'never',
      daysSince: null,
      changedSince: count,
      message: `You have ${plural(count, 'transaction')} and no backup yet. They are stored only in this browser.`,
    };
  }

  const last = new Date(lastBackupAt);
  if (Number.isNaN(last.getTime())) return null;
  const lastMs = last.getTime();
  const changedSince = data.transactions.filter((t) => Date.parse(t.updatedAt) > lastMs).length;
  if (changedSince === 0) return null;
  const daysSince = Math.max(0, daysBetween(localToday(last), todayDate));

  if (changedSince >= BACKUP_REMINDER_CHANGES) {
    return {
      reason: 'many-changes',
      daysSince,
      changedSince,
      message: `${plural(changedSince, 'transaction')} were added or changed since your last backup.`,
    };
  }
  if (daysSince >= BACKUP_REMINDER_DAYS) {
    return {
      reason: 'old',
      daysSince,
      changedSince,
      message: `Your last backup was ${plural(daysSince, 'day')} ago, and ${plural(changedSince, 'transaction')} changed since.`,
    };
  }
  return null;
}

export function snoozeUntil(todayDate: ISODate): ISODate {
  return addDays(todayDate, BACKUP_SNOOZE_DAYS);
}
