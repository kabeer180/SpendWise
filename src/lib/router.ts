import { useEffect, useState } from 'react';

export const ROUTES = ['dashboard', 'transactions', 'budgets', 'insights', 'subscriptions', 'goals', 'reports', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

/** Hash routing works offline, from any folder and on static hosts like GitHub Pages. */
export function parseHash(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'dashboard';
}

export function navigate(route: Route) {
  if (parseHash(window.location.hash) !== route || window.location.hash === '') window.location.hash = `/${route}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
