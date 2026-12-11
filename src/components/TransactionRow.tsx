import { Pencil, Repeat, Trash2, Users } from 'lucide-react';
import { findCategory, PAYMENT_METHOD_LABELS } from '../domain/categories';
import { formatDate } from '../domain/dates';
import { formatINR } from '../domain/money';
import { TYPE_LABELS } from '../domain/transactions';
import type { Category, Transaction } from '../domain/types';
import { Badge, cx, IconButton } from './ui';

export function transactionTitle(t: Transaction, category: Category): string {
  if (t.description) return t.description;
  return t.type === 'transfer' ? 'Transfer' : category.name;
}

export function signedAmount(t: Transaction): { text: string; className: string } {
  switch (t.type) {
    case 'income':
      return { text: `+${formatINR(t.amount)}`, className: 'text-emerald-600 dark:text-emerald-400' };
    case 'refund':
      return { text: `+${formatINR(t.amount)}`, className: 'text-sky-600 dark:text-sky-400' };
    case 'transfer':
      return { text: formatINR(t.amount), className: 'text-slate-500 dark:text-slate-400' };
    case 'expense':
      return { text: `−${formatINR(t.amount)}`, className: 'text-slate-900 dark:text-white' };
  }
}

export function TransactionRow({
  transaction: t,
  categoryMap,
  onEdit,
  onDelete,
  showDate = true,
}: {
  transaction: Transaction;
  categoryMap: Map<string, Category>;
  onEdit?: (t: Transaction) => void;
  onDelete?: (t: Transaction) => void;
  showDate?: boolean;
}) {
  const category = findCategory(categoryMap, t.categoryId);
  const amount = signedAmount(t);
  const title = transactionTitle(t, category);
  const meta = [
    t.type === 'transfer' ? 'Transfer' : category.name,
    PAYMENT_METHOD_LABELS[t.paymentMethod],
    showDate ? formatDate(t.date) : null,
  ].filter(Boolean);

  return (
    <li className="group flex items-center gap-3 py-3">
      <span
        aria-hidden
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold text-white"
        style={{ backgroundColor: t.type === 'transfer' ? '#64748b' : category.color }}
      >
        {title.trim().charAt(0).toUpperCase() || '₹'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{title}</p>
          {t.type !== 'expense' && (
            <Badge tone={t.type === 'income' ? 'positive' : t.type === 'refund' ? 'info' : 'neutral'}>{TYPE_LABELS[t.type]}</Badge>
          )}
          {t.split && (
            <Badge>
              <Users className="h-3 w-3" aria-hidden />
              Split {t.split.people} ways
            </Badge>
          )}
          {t.recurringId && <Repeat className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Recurring" />}
        </div>
        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{meta.join(' · ')}</p>
        {t.notes && <p className="truncate text-xs text-slate-400 dark:text-slate-500">{t.notes}</p>}
      </div>
      <div className="text-right">
        <p className={cx('num text-sm font-semibold', amount.className)}>{amount.text}</p>
        {t.split && <p className="num text-xs text-slate-400">of {formatINR(t.split.total)}</p>}
      </div>
      {(onEdit || onDelete) && (
        <div className="flex shrink-0 gap-0.5 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:transition-opacity [@media(hover:hover)_and_(pointer:fine)]:group-focus-within:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100">
          {onEdit && (
            <IconButton label={`Edit ${title}`} onClick={() => onEdit(t)}>
              <Pencil className="h-4 w-4" />
            </IconButton>
          )}
          {onDelete && (
            <IconButton label={`Delete ${title}`} onClick={() => onDelete(t)} className="hover:text-red-600 dark:hover:text-red-400">
              <Trash2 className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      )}
    </li>
  );
}
