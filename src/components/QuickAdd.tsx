import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Transaction } from '../domain/types';
import { TransactionForm } from './TransactionForm';

interface QuickAddApi {
  /** Opens the transaction form. Pass a transaction to edit it. */
  open(transaction?: Transaction): void;
}

const QuickAddContext = createContext<QuickAddApi | null>(null);

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; editing: Transaction | null; key: number }>({
    open: false,
    editing: null,
    key: 0,
  });
  const open = useCallback((transaction?: Transaction) => {
    setState((s) => ({ open: true, editing: transaction ?? null, key: s.key + 1 }));
  }, []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  const api = useMemo(() => ({ open }), [open]);
  return (
    <QuickAddContext.Provider value={api}>
      {children}
      {state.open && <TransactionForm key={state.key} editing={state.editing} onClose={close} />}
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd(): QuickAddApi {
  const ctx = useContext(QuickAddContext);
  if (!ctx) throw new Error('useQuickAdd must be used inside QuickAddProvider');
  return ctx;
}
