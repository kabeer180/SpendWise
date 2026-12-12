import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export const CHUNK_RELOAD_KEY = 'spendwise-chunk-reload';

/**
 * Loads a screen's code on demand. After a new version is deployed, a tab that was opened
 * earlier still asks for the old file names, which no longer exist, so the import fails. Reload
 * the page once to pick up the new version. If it still fails after a reload (for example the
 * device is offline and the file was never cached), the error is shown as usual.
 */
export function loadWithReload<T>(
  importer: () => Promise<T>,
  deps: { storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null; reload?: () => void } = {},
): Promise<T> {
  const storage = deps.storage === undefined ? safeSessionStorage() : deps.storage;
  const reload = deps.reload ?? (() => window.location.reload());
  return importer().then(
    (mod) => {
      storage?.removeItem(CHUNK_RELOAD_KEY);
      return mod;
    },
    (err: unknown) => {
      if (!storage || storage.getItem(CHUNK_RELOAD_KEY)) throw err;
      storage.setItem(CHUNK_RELOAD_KEY, '1');
      reload();
      // Keep showing the loading state while the page reloads.
      return new Promise<T>(() => undefined);
    },
  );
}

export function lazyPage<P extends object>(
  importer: () => Promise<{ default: ComponentType<P> }>,
): LazyExoticComponent<ComponentType<P>> {
  return lazy(() => loadWithReload(importer));
}

function safeSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
