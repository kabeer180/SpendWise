import type { Transaction } from './types';

export function normalizeDescription(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\p{Script=Devanagari}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

type DuplicateKeyFields = Pick<Transaction, 'type' | 'amount' | 'date' | 'description'>;

/**
 * Two transactions are likely duplicates when they have the same type, amount and date, and
 * their descriptions match (or one of them has no description, or one contains the other).
 */
export function isLikelyDuplicate(a: DuplicateKeyFields, b: DuplicateKeyFields): boolean {
  if (a.type !== b.type || a.amount !== b.amount || a.date !== b.date) return false;
  const da = normalizeDescription(a.description);
  const db = normalizeDescription(b.description);
  if (!da || !db) return true;
  return da === db || da.includes(db) || db.includes(da);
}

export function findDuplicates(
  candidate: DuplicateKeyFields,
  existing: readonly Transaction[],
  excludeId?: string,
): Transaction[] {
  return existing.filter((t) => t.id !== excludeId && isLikelyDuplicate(candidate, t));
}
