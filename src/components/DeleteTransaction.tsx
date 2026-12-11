import { useState } from 'react';
import { formatDate } from '../domain/dates';
import { formatINR } from '../domain/money';
import type { Transaction } from '../domain/types';
import { useStore } from '../state/store';
import { ConfirmDialog } from './ui';
import { errorMessage, useToast } from './Toast';

/** Confirmation dialog for deleting one transaction. */
export function DeleteTransactionDialog({ transaction, onClose }: { transaction: Transaction | null; onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!transaction) return null;
  return (
    <ConfirmDialog
      open
      danger
      busy={busy}
      title="Delete this transaction?"
      confirmLabel="Delete"
      message={
        <>
          {transaction.description || 'This transaction'} for <strong>{formatINR(transaction.amount)}</strong> on {formatDate(transaction.date)}{' '}
          will be removed. This cannot be undone.
        </>
      }
      onCancel={onClose}
      onConfirm={async () => {
        setBusy(true);
        try {
          await actions.deleteTransaction(transaction.id);
          toast.success('Transaction deleted');
          onClose();
        } catch (err) {
          toast.error(errorMessage(err, 'Could not delete the transaction. Please try again.'));
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
