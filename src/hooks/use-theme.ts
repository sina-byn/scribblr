import { useEffect, useSyncExternalStore } from 'react';

type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'scribblr-theme';
const CHANGE_EVENT = 'scribblr-theme-change';
const preferenceFrom = (value: string | null | undefined): ThemePreference =>
  value === 'light' || value === 'dark' ? value : 'system';

const readPreference = () => preferenceFrom(document.documentElement.dataset.themePreference);
const serverPreference = (): ThemePreference => 'system';

function subscribe(onChange: () => void) {
  function sync(event: StorageEvent) {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    document.documentElement.dataset.themePreference = preferenceFrom(event.newValue);
    onChange();
  }

  window.addEventListener('storage', sync);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', sync);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function useTheme() {
  const preference = useSyncExternalStore(subscribe, readPreference, serverPreference);

  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const root = document.documentElement;
    // Hydration initially uses "system"; preserve the bootstrap's actual preference.
    const current = readPreference();

    function apply() {
      root.dataset.themePreference = current;
      root.dataset.theme = current === 'system' ? (query.matches ? 'dark' : 'light') : current;
      const color = getComputedStyle(root).getPropertyValue('--page-bg').trim();
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    }

    apply();
    if (current === 'system') query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [preference]);

  function chooseTheme(value: string) {
    const next = preferenceFrom(value);
    try {
      if (next === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The control still works when browser storage is unavailable.
    }
    document.documentElement.dataset.themePreference = next;
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return { preference, chooseTheme };
}
