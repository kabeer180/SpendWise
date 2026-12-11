import type { ThemePreference } from '../domain/types';

/** Mirrors the theme in localStorage so index.html can apply it before React loads (no flash). */
export const THEME_STORAGE_KEY = 'spendwise-theme';

export function resolveDark(theme: ThemePreference): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
