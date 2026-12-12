import { describe, expect, it, vi } from 'vitest';
import { CHUNK_RELOAD_KEY, loadWithReload } from './lazyPage';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('loadWithReload', () => {
  it('reloads the page once when a screen fails to load after an update', async () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    const pending = loadWithReload(() => Promise.reject(new Error('Failed to fetch dynamically imported module')), { storage, reload });
    await new Promise((r) => setTimeout(r, 0));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(CHUNK_RELOAD_KEY)).toBe('1');
    void pending;
  });

  it('shows the error instead of reloading again when it already reloaded', async () => {
    const storage = memoryStorage();
    storage.setItem(CHUNK_RELOAD_KEY, '1');
    const reload = vi.fn();
    await expect(loadWithReload(() => Promise.reject(new Error('offline')), { storage, reload })).rejects.toThrow('offline');
    expect(reload).not.toHaveBeenCalled();
  });

  it('clears the marker after a successful load', async () => {
    const storage = memoryStorage();
    storage.setItem(CHUNK_RELOAD_KEY, '1');
    await expect(loadWithReload(() => Promise.resolve('ok'), { storage })).resolves.toBe('ok');
    expect(storage.getItem(CHUNK_RELOAD_KEY)).toBeNull();
  });

  it('does not reload when session storage is unavailable', async () => {
    const reload = vi.fn();
    await expect(loadWithReload(() => Promise.reject(new Error('x')), { storage: null, reload })).rejects.toThrow('x');
    expect(reload).not.toHaveBeenCalled();
  });
});
