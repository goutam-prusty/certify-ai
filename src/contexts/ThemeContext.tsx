import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { updateUserProfile } from '../services/firestoreService';
import type { ThemePreference } from '../types/models';

const STORAGE_KEY = 'certifyai-theme';

export type ResolvedTheme = 'light' | 'dark';

interface ThemeContextValue {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolvePreference(pref: ThemePreference): ResolvedTheme {
  if (pref === 'system') return getSystemTheme();
  return pref;
}

function readStoredPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'dark';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage failures
  }
  return 'dark';
}

function applyThemeToDocument(pref: ThemePreference, resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.classList.add(resolved);
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-theme-pref', pref);
  root.style.colorScheme = resolved;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { firebaseUser, profile, refreshUserData } = useAuth();
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() =>
    readStoredPreference(),
  );
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolvePreference(readStoredPreference()),
  );

  // Sync from user profile once authenticated if the user has a persisted Firestore theme
  useEffect(() => {
    const profileTheme = profile?.preferences?.theme;
    if (profileTheme === 'light' || profileTheme === 'dark' || profileTheme === 'system') {
      setThemePreferenceState(profileTheme);
      const res = resolvePreference(profileTheme);
      setResolvedTheme(res);
      applyThemeToDocument(profileTheme, res);
      try {
        window.localStorage.setItem(STORAGE_KEY, profileTheme);
      } catch {
        // ignore
      }
    }
  }, [profile?.preferences?.theme]);

  // Apply theme changes & listen for system OS theme changes when preference is 'system'
  useEffect(() => {
    const resolved = resolvePreference(themePreference);
    setResolvedTheme(resolved);
    applyThemeToDocument(themePreference, resolved);

    if (themePreference !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const nextResolved = mq.matches ? 'dark' : 'light';
      setResolvedTheme(nextResolved);
      applyThemeToDocument('system', nextResolved);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themePreference]);

  const setThemePreference = useCallback(
    (next: ThemePreference) => {
      setThemePreferenceState(next);
      const resolved = resolvePreference(next);
      setResolvedTheme(resolved);
      applyThemeToDocument(next, resolved);

      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }

      if (firebaseUser && profile) {
        void updateUserProfile(firebaseUser.uid, {
          preferences: {
            preferredDifficulty: profile.preferences?.preferredDifficulty || 'Intermediate',
            dailyStudyMinutes: profile.preferences?.dailyStudyMinutes || 30,
            preferredFormat: profile.preferences?.preferredFormat || 'mixed',
            emailNotifications: profile.preferences?.emailNotifications ?? true,
            dailyReminder: profile.preferences?.dailyReminder ?? true,
            examCountdownAlerts: profile.preferences?.examCountdownAlerts ?? true,
            theme: next,
          },
        })
          .then(() => refreshUserData())
          .catch(() => {
            // localStorage still preserves preference even if offline
          });
      }
    },
    [firebaseUser, profile, refreshUserData],
  );

  const value = useMemo(
    () => ({ themePreference, resolvedTheme, setThemePreference }),
    [themePreference, resolvedTheme, setThemePreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}

export function useChartTheme() {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';
  return useMemo(
    () => ({
      grid: isLight ? '#e2e8f0' : '#1e293b',
      axis: isLight ? '#475569' : '#94a3b8',
      tooltipBg: isLight ? '#ffffff' : '#0f172a',
      tooltipBorder: isLight ? '#cbd5e1' : '#334155',
      tooltipText: isLight ? '#0f172a' : '#f8fafc',
      primary: '#2563eb',
      indigo: '#6366f1',
      emerald: '#10b981',
      amber: '#f59e0b',
      rose: '#f43f5e',
    }),
    [isLight],
  );
}
