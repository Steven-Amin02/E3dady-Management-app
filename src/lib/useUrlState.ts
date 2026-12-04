'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { updateQueryValue } from '@/lib/navigation';

const navigationEvent = 'e3dady:navigation';
function subscribe(listener: () => void) {
  window.addEventListener('popstate', listener);
  window.addEventListener(navigationEvent, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(navigationEvent, listener);
  };
}
const snapshot = () => window.location.search;
const serverSnapshot = () => '';

/** URL-backed working context; replacing filters does not fill browser history. */
export function useUrlState(key: string, fallback: string, mode: 'replace' | 'push' = 'replace'): [string, (value: string) => void] {
  const search = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const setValue = useCallback((value: string) => {
    const next = updateQueryValue(window.location.search, key, value);
    if (next === window.location.search) return;
    const url = window.location.pathname + next + window.location.hash;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    window.dispatchEvent(new Event(navigationEvent));
  }, [key, mode]);
  return [new URLSearchParams(search).get(key) ?? fallback, setValue];
}
