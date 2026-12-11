import { beforeEach, describe, expect, it } from 'vitest';
import { appData, rs, tx } from '../test/factories';
import { DEFAULT_SETTINGS } from '../domain/types';
import { DB_NAME, closeDb, commit, loadAll, replaceAll } from './db';

async function resetDb() {
  await closeDb();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

describe('IndexedDB storage', () => {
  beforeEach(resetDb);

  it('starts empty with default settings', async () => {
    const data = await loadAll();
    expect(data).toEqual(appData());
  });

  it('persists data across a reload (closing and reopening the database)', async () => {
    const t = tx({ amount: rs(250), date: '2026-12-01' });
    await commit({ transactions: { put: [t] }, settings: { ...DEFAULT_SETTINGS, monthlyIncome: rs(1000) } });
    await closeDb();
    const data = await loadAll();
    expect(data.transactions).toEqual([t]);
    expect(data.settings.monthlyIncome).toBe(rs(1000));
  });

  it('updates and deletes records', async () => {
    const t = tx({ amount: rs(250), date: '2026-12-01' });
    await commit({ transactions: { put: [t] } });
    await commit({ transactions: { put: [{ ...t, amount: rs(300) }] } });
    expect((await loadAll()).transactions[0]?.amount).toBe(rs(300));
    await commit({ transactions: { delete: [t.id] } });
    expect((await loadAll()).transactions).toEqual([]);
  });

  it('is atomic: a failing change saves nothing', async () => {
    const good = tx({ amount: rs(1), date: '2026-12-01' });
    const bad = { ...tx({ amount: rs(2), date: '2026-12-01' }), id: undefined } as unknown as typeof good; // no key
    await expect(commit({ transactions: { put: [good, bad] } })).rejects.toBeTruthy();
    expect((await loadAll()).transactions).toEqual([]);
  });

  it('replaces everything on restore', async () => {
    await commit({ transactions: { put: [tx({ amount: rs(1), date: '2026-12-01' })] } });
    const next = appData({ transactions: [tx({ amount: rs(9), date: '2026-12-09' })], budgets: [{ categoryId: 'shopping', amount: rs(5), since: '2026-12' }] });
    await replaceAll(next);
    await closeDb();
    expect(await loadAll()).toEqual(next);
  });
});

describe('restore atomicity', () => {
  beforeEach(resetDb);

  it('keeps the old data when a restore fails part-way', async () => {
    const keep = tx({ amount: rs(7), date: '2026-12-07' });
    await commit({ transactions: { put: [keep] } });
    const broken = appData({ transactions: [{ ...tx({ amount: rs(1), date: '2026-12-01' }), id: undefined } as unknown as typeof keep] });
    await expect(replaceAll(broken)).rejects.toBeTruthy();
    expect((await loadAll()).transactions).toEqual([keep]);
  });
});
