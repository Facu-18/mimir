import { useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;

/**
 * False while React hydrates server HTML, true afterwards (and on any client-only render).
 * A screen that hydrates late, inside a Suspense boundary, can find the React Query cache
 * already filled by the shell; gating cached data on this keeps its first client render
 * equal to the server's, so hydration does not fail.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
