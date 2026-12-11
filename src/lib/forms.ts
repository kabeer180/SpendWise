import { parseAmount, paiseToRupees } from '../domain/money';
import { MAX_AMOUNT } from '../domain/transactions';
import type { Paise } from '../domain/types';

/** Parses a rupee amount typed into a form. Empty input is allowed only when `allowEmpty` is set (gives 0). */
export function parseMoneyInput(
  text: string,
  opts: { allowZero?: boolean; allowEmpty?: boolean } = {},
): { ok: true; value: Paise } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) return opts.allowEmpty ? { ok: true, value: 0 } : { ok: false, error: 'Enter an amount.' };
  const parsed = parseAmount(trimmed);
  if (!parsed) return { ok: false, error: 'Enter a valid amount, like 5000 or 5,000.' };
  if (parsed.negative) return { ok: false, error: 'Enter the amount without a minus sign.' };
  if (parsed.paise === 0 && !opts.allowZero) return { ok: false, error: 'Amount must be more than ₹0.' };
  if (parsed.paise > MAX_AMOUNT) return { ok: false, error: 'That amount is too large.' };
  return { ok: true, value: parsed.paise };
}

/** Shows a stored amount in an input box ('' for zero). */
export function moneyToInput(paise: Paise): string {
  return paise === 0 ? '' : String(paiseToRupees(paise));
}

export function validateName(name: string, what = 'a name'): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return `Enter ${what}.`;
  if (trimmed.length > 80) return 'Keep it under 80 characters.';
  return undefined;
}
