import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void) {
  const query = matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const readPreference = () => matchMedia(QUERY).matches;
const serverPreference = () => false;

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, readPreference, serverPreference);
}
