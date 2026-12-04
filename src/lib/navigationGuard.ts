/** One controller owns traversal decisions, regardless of the number of URL subscribers. */
export interface NavigationHost {
  url(): string;
  state(): unknown;
  entryIndex(): number | null;
  replace(url: string, state: Record<string, unknown>): void;
  push(url: string, state: Record<string, unknown>): void;
  go(delta: number): void;
  confirm(message: string): boolean;
  onPopState(listener: (event: { stopImmediatePropagation(): void }) => void): () => void;
  onExternalNavigation(listener: () => void): () => void;
  onBeforeUnload(listener: (event: { preventDefault(): void; returnValue: unknown }) => void): () => void;
}

const positionKey = '__e3dadyHistory';
interface Position { chain: string; index: number }
interface Entry { url: string; state: Record<string, unknown>; position: Position; nativeIndex: number | null }
function stateObject(state: unknown): Record<string, unknown> {
  return state !== null && typeof state === 'object' ? { ...state } : {};
}
function positionFrom(state: unknown): Position | null {
  const value = stateObject(state)[positionKey] as Partial<Position> | undefined;
  return value && typeof value.chain === 'string' && Number.isInteger(value.index)
    ? { chain: value.chain, index: value.index! } : null;
}

export function createNavigationController(host: NavigationHost) {
  const initialPosition = positionFrom(host.state()) ?? { chain: `e3dady-${Date.now()}-${Math.random()}`, index: 0 };
  const listeners = new Set<() => void>();
  const guards = new Map<symbol, string>();
  let accepted: Entry = {
    url: host.url(), state: { ...stateObject(host.state()), [positionKey]: initialPosition },
    position: initialPosition, nativeIndex: host.entryIndex(),
  };
  // Merge our marker with Next's router fields instead of replacing its history state.
  host.replace(accepted.url, accepted.state);
  let restoring = false;
  let turnDecision: boolean | null = null;
  let removeBeforeUnload: (() => void) | undefined;
  const emit = () => listeners.forEach(listener => listener());
  function mayLeave() {
    if (!guards.size) return true;
    if (turnDecision !== null) return turnDecision;
    turnDecision = host.confirm(guards.values().next().value!);
    // Several query setters can form one tab change. Ask once for that synchronous action.
    queueMicrotask(() => { turnDecision = null; });
    return turnDecision;
  }
  function readEntry(): Entry {
    const rawState = stateObject(host.state());
    const nativeIndex = host.entryIndex();
    const stamped = positionFrom(rawState);
    const position = stamped?.chain === accepted.position.chain ? stamped : {
      chain: accepted.position.chain,
      index: accepted.position.index + (nativeIndex !== null && accepted.nativeIndex !== null ? nativeIndex - accepted.nativeIndex : 0),
    };
    return { url: host.url(), state: { ...rawState, [positionKey]: position }, position, nativeIndex };
  }
  const removePop = host.onPopState(event => {
    const target = readEntry();
    if (restoring) {
      // The first pop was vetoed before Next or the URL subscribers could process it.
      event.stopImmediatePropagation();
      restoring = false;
      host.replace(accepted.url, accepted.state);
      accepted.nativeIndex = host.entryIndex();
      return;
    }
    if (target.url === accepted.url || mayLeave()) {
      accepted = target;
      host.replace(accepted.url, accepted.state);
      emit();
      return;
    }
    event.stopImmediatePropagation();
    const rawPosition = positionFrom(host.state());
    const delta = accepted.nativeIndex !== null && target.nativeIndex !== null
      ? accepted.nativeIndex - target.nativeIndex
      : rawPosition?.chain === accepted.position.chain ? accepted.position.index - rawPosition.index : 0;
    if (delta) {
      restoring = true;
      host.go(delta);
    } else {
      // Older/uninstrumented entries have no direction on browsers without Navigation API.
      // Keep the current form and history length; no duplicate entry is pushed.
      host.replace(accepted.url, accepted.state);
      accepted.nativeIndex = host.entryIndex();
    }
  });
  const removeExternal = host.onExternalNavigation(() => {
    if (restoring) return;
    accepted = readEntry();
    host.replace(accepted.url, accepted.state);
    emit();
  });
  return {
    search: () => new URL(accepted.url, 'http://local.invalid').search,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    navigate(url: string, mode: 'replace' | 'push' = 'replace') {
      const nextUrl = new URL(url, accepted.url).href;
      if (nextUrl === accepted.url) return true;
      if (restoring || !mayLeave()) return false;
      const position = { ...accepted.position, index: accepted.position.index + (mode === 'push' ? 1 : 0) };
      const state = { ...stateObject(host.state()), [positionKey]: position };
      if (mode === 'push') host.push(nextUrl, state); else host.replace(nextUrl, state);
      accepted = { url: nextUrl, state, position, nativeIndex: host.entryIndex() };
      emit();
      return true;
    },
    guard(message: string) {
      const id = Symbol();
      guards.set(id, message);
      if (!removeBeforeUnload) removeBeforeUnload = host.onBeforeUnload(event => {
        if (!guards.size) return;
        event.preventDefault();
        event.returnValue = guards.values().next().value ?? '';
      });
      return () => {
        guards.delete(id);
        if (!guards.size) { removeBeforeUnload?.(); removeBeforeUnload = undefined; }
      };
    },
    destroy() { removePop(); removeExternal(); removeBeforeUnload?.(); listeners.clear(); guards.clear(); },
  };
}
