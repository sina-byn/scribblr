import { useEffect, useState } from 'react';

type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'scribblr-theme';
const preferenceFrom = (value: string | null | undefined): ThemePreference =>
  value === 'light' || value === 'dark' ? value : 'system';

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(() =>
    preferenceFrom(document.documentElement.dataset.themePreference),
  );

  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const root = document.documentElement;

    function apply() {
      root.dataset.themePreference = preference;
      root.dataset.theme =
        preference === 'system' ? (query.matches ? 'dark' : 'light') : preference;
      const color = getComputedStyle(root).getPropertyValue('--page-bg').trim();
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    }

    apply();
    if (preference === 'system') query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [preference]);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null)
        setPreference(preferenceFrom(event.newValue));
    }

    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function chooseTheme(value: string) {
    const next = preferenceFrom(value);
    try {
      if (next === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The control still works when browser storage is unavailable.
    }
    setPreference(next);
  }

  return { preference, chooseTheme };
}
