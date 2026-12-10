import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ColorSchemePreference = 'system' | 'light' | 'dark';

interface ThemeContextValue {
  preference: ColorSchemePreference;
  resolvedTheme: 'light' | 'dark';
  setPreference: (next: ColorSchemePreference) => void;
  toggleTheme: () => void;
}

const STORAGE_KEY = 'color-scheme';

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function readStoredPreference(): ColorSchemePreference {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage block
  }
  return 'dark';
}

function getSystemIsDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function syncMetaTag(pref: ColorSchemePreference): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = pref === 'system' ? 'light dark' : pref;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ColorSchemePreference>(() =>
    typeof window !== 'undefined' ? readStoredPreference() : 'system'
  );
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemIsDark());

  const resolvedTheme: 'light' | 'dark' =
    preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  const applyPreference = useCallback((next: ColorSchemePreference) => {
    setPreferenceState(next);
    syncMetaTag(next);
    try {
      if (next === 'system') {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage write restriction
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const target: 'light' | 'dark' = resolvedTheme === 'dark' ? 'light' : 'dark';
    const currentSystemTheme = getSystemIsDark() ? 'dark' : 'light';
    // Revert to 'system' when toggling back to match system preference
    if (target === currentSystemTheme) {
      applyPreference('system');
    } else {
      applyPreference(target);
    }
  }, [resolvedTheme, applyPreference]);

  useEffect(() => {
    syncMetaTag(preference);
  }, [preference]);

  useEffect(() => {
    if (!window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    media.addEventListener('change', onMediaChange);

    const onStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setPreferenceState(readStoredPreference());
      }
    };
    window.addEventListener('storage', onStorageChange);

    return () => {
      media.removeEventListener('change', onMediaChange);
      window.removeEventListener('storage', onStorageChange);
    };
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        setPreference: applyPreference,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
