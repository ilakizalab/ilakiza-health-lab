import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
} from 'react';
import type { Language, TranslationDict } from '@/lib/translations';
import { translations } from '@/lib/translations';
import { AuthContext } from '@/contexts/AuthContext';

// ── Storage helpers ────────────────────────────────────────────────────────
const LANG_KEY_PREFIX = 'ilakiza_lang';

function storageKey(userId?: string | null): string {
  return userId ? `${LANG_KEY_PREFIX}_${userId}` : LANG_KEY_PREFIX;
}

function readStoredLang(userId?: string | null): Language {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (raw === 'en' || raw === 'sw') return raw;
    // Fallback: try guest key
    const guest = localStorage.getItem(LANG_KEY_PREFIX);
    if (guest === 'en' || guest === 'sw') return guest;
  } catch { /* ignore */ }
  return 'en';
}

function writeStoredLang(lang: Language, userId?: string | null): void {
  try {
    localStorage.setItem(storageKey(userId), lang);
  } catch { /* ignore */ }
}

// ── Context types ──────────────────────────────────────────────────────────
interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: keyof TranslationDict, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

// ── Provider ───────────────────────────────────────────────────────────────
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const auth = useContext(AuthContext);
  const userId = auth?.user?.id ?? null;

  const [language, setLanguageState] = useState<Language>(() =>
    readStoredLang(userId)
  );

  // Re-read preference whenever the logged-in user changes
  useEffect(() => {
    const stored = readStoredLang(userId);
    setLanguageState(stored);
  }, [userId]);

  const setLanguage = useCallback(
    (lang: Language) => {
      setLanguageState(lang);
      writeStoredLang(lang, userId);
    },
    [userId]
  );

  const t = useCallback(
    (key: keyof TranslationDict, vars?: Record<string, string | number>): string => {
      const dict = translations[language] ?? translations['en'];
      let str: string = dict[key] ?? translations['en'][key] ?? String(key);
      if (vars) {
        Object.entries(vars).forEach(([k, v]) => {
          str = str.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
        });
      }
      return str;
    },
    [language]
  );

  const value = useMemo(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

// ── Hook ───────────────────────────────────────────────────────────────────
export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    // Fallback for HMR/Fast-Refresh edge cases where the provider tree is
    // momentarily absent during module re-evaluation. In normal app flow this
    // branch is never reached because LanguageProvider wraps all routes.
    const t = (key: keyof TranslationDict, vars?: Record<string, string | number>): string => {
      const dict = translations['en'];
      let str: string = dict[key] ?? String(key);
      if (vars) {
        Object.entries(vars).forEach(([k, v]) => {
          str = str.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
        });
      }
      return str;
    };
    return { language: 'en', setLanguage: () => {}, t };
  }
  return ctx;
}
