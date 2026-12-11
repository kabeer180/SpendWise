import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Lightbulb,
  LayoutDashboard,
  Menu,
  PiggyBank,
  Plus,
  Repeat,
  Settings,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import type { Route } from '../lib/router';
import { useQuickAdd } from './QuickAdd';
import { Button, cx, IconButton } from './ui';

const NAV: ReadonlyArray<{ route: Route; label: string; icon: typeof LayoutDashboard }> = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { route: 'budgets', label: 'Budgets', icon: Wallet },
  { route: 'insights', label: 'Insights', icon: Lightbulb },
  { route: 'subscriptions', label: 'Subscriptions', icon: Repeat },
  { route: 'goals', label: 'Savings Goals', icon: Target },
  { route: 'reports', label: 'Reports', icon: BarChart3 },
  { route: 'settings', label: 'Settings', icon: Settings },
];

function Logo() {
  return (
    <a href="#/dashboard" className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm">
        <PiggyBank className="h-5 w-5" aria-hidden />
      </span>
      <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">SpendWise</span>
    </a>
  );
}

function NavLinks({ route, onNavigate }: { route: Route; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map(({ route: r, label, icon: Icon }) => (
        <a
          key={r}
          href={`#/${r}`}
          onClick={onNavigate}
          aria-current={route === r ? 'page' : undefined}
          className={cx(
            'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
            route === r
              ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-500'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
          )}
        >
          <Icon className="h-5 w-5" aria-hidden />
          {label}
        </a>
      ))}
    </nav>
  );
}

function PrivacyNote() {
  return (
    <p className="px-3 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
      Your data stays on this device. No account, no tracking, no bank access.
    </p>
  );
}

export function Layout({ route, children }: { route: Route; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const quickAdd = useQuickAdd();

  useEffect(() => setMenuOpen(false), [route]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-6 border-r border-slate-200 bg-white px-4 py-5 lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="px-2">
          <Logo />
        </div>
        <Button onClick={() => quickAdd.open()} className="w-full">
          <Plus className="h-4 w-4" aria-hidden /> Add transaction
        </Button>
        <NavLinks route={route} />
        <div className="mt-auto">
          <PrivacyNote />
        </div>
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <Logo />
        <IconButton label="Open menu" onClick={() => setMenuOpen(true)} aria-expanded={menuOpen}>
          <Menu className="h-5 w-5" />
        </IconButton>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-950/50" onClick={() => setMenuOpen(false)} aria-hidden />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] animate-fade-in flex-col gap-6 bg-white px-4 py-5 shadow-2xl dark:bg-slate-900"
          >
            <div className="flex items-center justify-between px-2">
              <Logo />
              <IconButton label="Close menu" onClick={() => setMenuOpen(false)}>
                <X className="h-5 w-5" />
              </IconButton>
            </div>
            <NavLinks route={route} onNavigate={() => setMenuOpen(false)} />
            <div className="mt-auto">
              <PrivacyNote />
            </div>
          </div>
        </div>
      )}

      <main id="main" tabIndex={-1} className="px-4 pb-28 pt-6 focus:outline-none sm:px-6 lg:ml-64 lg:px-10 lg:pb-12 lg:pt-10">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {/* Quick add on mobile */}
      <button
        type="button"
        onClick={() => quickAdd.open()}
        aria-label="Add transaction"
        className="fixed bottom-6 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30 transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/40 lg:hidden"
      >
        <Plus className="h-6 w-6" aria-hidden />
      </button>
    </div>
  );
}
