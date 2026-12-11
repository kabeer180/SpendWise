import type { BudgetLevel } from '../domain/budgets';
import type { Tone } from '../components/ui';

export const LEVEL_TONE: Record<BudgetLevel, Tone> = {
  ok: 'positive',
  half: 'info',
  warning: 'warning',
  danger: 'negative',
  over: 'negative',
};
