import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeDb, commit, DB_NAME, loadAll } from '../data/db';
import { DEFAULT_SETTINGS } from '../domain/types';
import { goal, rs, tx } from '../test/factories';
import { StoreProvider, useStore } from './store';

async function resetDb() {
  await closeDb();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

const wrapper = ({ children }: { children: ReactNode }) => <StoreProvider>{children}</StoreProvider>;

async function renderStore() {
  const hook = renderHook(() => useStore(), { wrapper });
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  return hook;
}

describe('store', () => {
  beforeEach(resetDb);

  it('keeps every change when actions are started at the same time', async () => {
    const { result } = await renderStore();
    const g = goal({ id: 'g1', target: rs(1000), contributions: [] });
    await act(() => result.current.actions.saveGoal(g));

    await act(async () => {
      const { actions } = result.current;
      await Promise.all([
        actions.setInsightFeedback('a', 'useful'),
        actions.setInsightFeedback('b', 'justified'),
        actions.updateSettings({ monthlyIncome: rs(50000) }),
        actions.updateSettings({ carryForward: true }),
        actions.addContribution('g1', { date: '2026-12-01', amount: rs(100) }),
        actions.addContribution('g1', { date: '2026-12-02', amount: rs(200) }),
      ]);
    });

    const expectAll = (d: Awaited<ReturnType<typeof loadAll>>) => {
      expect(d.insightFeedback).toEqual({ a: 'useful', b: 'justified' });
      expect(d.settings.monthlyIncome).toBe(rs(50000));
      expect(d.settings.carryForward).toBe(true);
      expect(d.goals[0]!.contributions.map((c) => c.amount)).toEqual([rs(100), rs(200)]);
    };
    expectAll(result.current.data);
    await closeDb();
    expectAll(await loadAll());
  });

  it('still runs later actions after one fails', async () => {
    const { result } = await renderStore();
    await act(async () => {
      const { actions } = result.current;
      await expect(actions.addContribution('missing', { date: '2026-12-01', amount: rs(1) })).rejects.toThrow();
      await actions.updateSettings({ monthlyIncome: rs(10) });
    });
    expect(result.current.data.settings.monthlyIncome).toBe(rs(10));
  });

  it('reloads when another tab saves, so it never writes stale data over it', async () => {
    const { result } = await renderStore();
    // Another tab saves a transaction and new settings, then announces it.
    const other = tx({ id: 'from-other-tab', amount: rs(99), date: '2026-12-01' });
    await commit({ transactions: { put: [other] }, settings: { ...DEFAULT_SETTINGS, monthlyIncome: rs(70000) } });
    const otherTab = new BroadcastChannel('spendwise-data');
    otherTab.postMessage({ type: 'changed' });
    otherTab.close();

    await waitFor(() => expect(result.current.data.transactions.map((t) => t.id)).toEqual(['from-other-tab']));
    // A change made here now builds on the other tab's data instead of replacing it.
    await act(() => result.current.actions.updateSettings({ carryForward: true }));
    const stored = await loadAll();
    expect(stored.settings.monthlyIncome).toBe(rs(70000));
    expect(stored.settings.carryForward).toBe(true);
  });
});
