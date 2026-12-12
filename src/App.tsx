import { Component, Suspense, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { StoreProvider, useStore } from './state/store';
import { ToastProvider } from './components/Toast';
import { QuickAddProvider } from './components/QuickAdd';
import { Layout } from './components/Layout';
import { Button, Spinner } from './components/ui';
import { lazyPage } from './lib/lazyPage';
import { useRoute, type Route } from './lib/router';
import { resolveDark, THEME_STORAGE_KEY } from './lib/theme';
import { Dashboard } from './pages/Dashboard';
import { Transactions } from './pages/Transactions';

// Chart-heavy and rarely opened screens load on demand to keep the first load small.
const Budgets = lazyPage(() => import('./pages/Budgets'));
const Insights = lazyPage(() => import('./pages/Insights'));
const Subscriptions = lazyPage(() => import('./pages/Subscriptions'));
const Goals = lazyPage(() => import('./pages/Goals'));
const Reports = lazyPage(() => import('./pages/Reports'));
const SettingsPage = lazyPage(() => import('./pages/Settings'));

function ThemeSync() {
  const { data, status } = useStore();
  const theme = data.settings.theme;
  useEffect(() => {
    if (status !== 'ready') return;
    const apply = () => {
      const dark = resolveDark(theme);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1220' : '#059669');
    };
    apply();
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be blocked; the theme still applies for this session.
    }
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener?.('change', apply);
    return () => media.removeEventListener?.('change', apply);
  }, [theme, status]);
  return null;
}

class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }
  override componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">This screen ran into a problem</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Your saved data is safe. Reload the app, or open another screen from the menu.
        </p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          Reload SpendWise
        </Button>
      </div>
    );
  }
}

function Page({ route }: { route: Route }) {
  switch (route) {
    case 'dashboard':
      return <Dashboard />;
    case 'transactions':
      return <Transactions />;
    case 'budgets':
      return <Budgets />;
    case 'insights':
      return <Insights />;
    case 'subscriptions':
      return <Subscriptions />;
    case 'goals':
      return <Goals />;
    case 'reports':
      return <Reports />;
    case 'settings':
      return <SettingsPage />;
  }
}

function Shell() {
  const { status, error, reload } = useStore();
  const route = useRoute();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Opening SpendWise" />
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">SpendWise could not open</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{error}</p>
          <Button className="mt-6" onClick={reload}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  return (
    <Layout route={route}>
      <ErrorBoundary resetKey={route}>
        <Suspense fallback={<Spinner />}>
          <Page route={route} />
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <ToastProvider>
        <ThemeSync />
        <QuickAddProvider>
          <Shell />
        </QuickAddProvider>
      </ToastProvider>
    </StoreProvider>
  );
}
