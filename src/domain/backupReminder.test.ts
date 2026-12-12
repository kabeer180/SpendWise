import { describe, expect, it } from 'vitest';
import { rs, tx } from '../test/factories';
import { backupReminder, snoozeUntil } from './backupReminder';
import { createBackup, parseBackup } from './backup';
import { DEFAULT_SETTINGS, emptyAppData, type Settings, type Transaction } from './types';

const now = new Date('2026-12-12T10:00:00+05:30');

function many(n: number, updatedAt = '2026-12-01T10:00:00.000Z'): Transaction[] {
  return Array.from({ length: n }, () => tx({ amount: rs(10), date: '2026-12-01', updatedAt }));
}

function data(transactions: Transaction[], settings: Partial<Settings> = {}) {
  return { transactions, settings: { ...DEFAULT_SETTINGS, ...settings } };
}

describe('backupReminder', () => {
  it('waits for a few transactions before asking for a first backup', () => {
    expect(backupReminder(data(many(9)), now)).toBeNull();
    const r = backupReminder(data(many(10)), now);
    expect(r?.reason).toBe('never');
    expect(r?.message).toContain('10 transactions and no backup yet');
  });

  it('asks again after 30 days when something changed', () => {
    const settings = { lastBackupAt: '2026-11-11T09:00:00.000Z' };
    expect(backupReminder(data(many(2, '2026-11-01T00:00:00.000Z'), settings), now)).toBeNull(); // nothing new
    const r = backupReminder(data(many(2, '2026-11-20T00:00:00.000Z'), settings), now);
    expect(r).toMatchObject({ reason: 'old', daysSince: 31, changedSince: 2 });
    expect(backupReminder(data(many(2, '2026-11-20T00:00:00.000Z'), { lastBackupAt: '2026-11-13T09:00:00.000Z' }), now)).toBeNull();
  });

  it('asks early when many transactions changed since the last backup', () => {
    const r = backupReminder(data(many(50, '2026-12-10T00:00:00.000Z'), { lastBackupAt: '2026-12-09T00:00:00.000Z' }), now);
    expect(r).toMatchObject({ reason: 'many-changes', changedSince: 50 });
  });

  it('stays hidden while snoozed', () => {
    expect(snoozeUntil('2026-12-12')).toBe('2026-12-19');
    expect(backupReminder(data(many(20), { backupReminderSnoozedUntil: '2026-12-19' }), now)).toBeNull();
    expect(backupReminder(data(many(20), { backupReminderSnoozedUntil: '2026-12-12' }), now)?.reason).toBe('never');
  });
});

describe('backup settings', () => {
  it('keeps the backup date and snooze through a backup file', () => {
    const d = emptyAppData();
    d.settings = { ...d.settings, lastBackupAt: '2026-12-12T04:30:00.000Z', backupReminderSnoozedUntil: '2026-12-19' };
    expect(parseBackup(JSON.stringify(createBackup(d))).settings).toEqual(d.settings);
  });

  it('reads older backups without these settings', () => {
    const d = emptyAppData();
    const json = JSON.parse(JSON.stringify(createBackup(d))) as { data: { settings: Record<string, unknown> } };
    delete json.data.settings.lastBackupAt;
    delete json.data.settings.backupReminderSnoozedUntil;
    expect(parseBackup(JSON.stringify(json)).settings).toMatchObject({ lastBackupAt: null, backupReminderSnoozedUntil: null });
  });
});
