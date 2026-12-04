'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { updateQueryValue } from '@/lib/navigation';
import { createNavigationController } from '@/lib/navigationGuard';

const navigationEvent = 'e3dady:navigation';
let controller: ReturnType<typeof createNavigationController> | undefined;
function navigationController() {
  controller ??= createNavigationController({
    url: () => window.location.href,
    state: () => window.history.state,
    entryIndex: () => {
      const navigation = (window as Window & { navigation?: { currentEntry?: { index?: number } } }).navigation;
      const index = navigation?.currentEntry?.index;
      return typeof index === 'number' && index >= 0 ? index : null;
    },
    replace: (url, state) => window.history.replaceState(state, '', url),
    push: (url, state) => window.history.pushState(state, '', url),
    go: delta => window.history.go(delta),
    confirm: message => window.confirm(message),
    onPopState: listener => {
      // Capture the event before router and URL consumers can unmount a protected form.
      window.addEventListener('popstate', listener, true);
      return () => window.removeEventListener('popstate', listener, true);
    },
    onExternalNavigation: listener => {
      window.addEventListener(navigationEvent, listener);
      return () => window.removeEventListener(navigationEvent, listener);
    },
    onBeforeUnload: listener => {
      window.addEventListener('beforeunload', listener);
      return () => window.removeEventListener('beforeunload', listener);
    },
  });
  return controller;
}
const subscribe = (listener: () => void) => navigationController().subscribe(listener);
const snapshot = () => controller?.search() ?? window.location.search;
const serverSnapshot = () => '';

export function registerUnsavedNavigationGuard(message: string) {
  return navigationController().guard(message);
}

/** URL-backed working context; replacing filters does not fill browser history. */
export function useUrlState(key: string, fallback: string, mode: 'replace' | 'push' = 'replace'): [string, (value: string) => void] {
  const search = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const setValue = useCallback((value: string) => {
    const navigation = navigationController();
    const search = navigation.search();
    const next = updateQueryValue(search, key, value);
    if (next === search) return;
    const url = window.location.pathname + next + window.location.hash;
    navigation.navigate(url, mode);
  }, [key, mode]);
  return [new URLSearchParams(search).get(key) ?? fallback, setValue];
}
