import { relativeDayLabel } from '../domain/dates';
import type { ISODate } from '../domain/types';

/** "today", "in 3 days", "2 days ago" or "on 11 Dec", for use inside a sentence. */
export function dueText(date: ISODate, reference: ISODate): string {
  const label = relativeDayLabel(date, reference);
  return /^\d/.test(label) ? `on ${label}` : label.toLowerCase();
}
