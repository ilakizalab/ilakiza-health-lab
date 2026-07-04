/**
 * ProtectionContext
 *
 * Manages Application Protection Mode — a system-level lock that:
 *   • Enforces all role-based access rules (no write to system config)
 *   • Displays a visible "Protected" indicator throughout the UI
 *   • Can only be toggled by an Admin from the Settings page
 *   • Persists across sessions via localStorage
 *
 * Default: ENABLED (secure out of the box)
 */

import {
  createContext, useContext, useState, useCallback,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';

const STORAGE_KEY = 'ilakiza_protection_mode';

function readStoredMode(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? true : raw === 'true'; // default ON
  } catch {
    return true;
  }
}

interface ProtectionContextType {
  /** True = system is locked; only admin can change system config */
  protectionEnabled: boolean;
  /** Toggle protection mode — caller must verify role === 'admin' first */
  toggleProtection: (enabled: boolean) => void;
}

const ProtectionContext = createContext<ProtectionContextType | undefined>(undefined);

export function ProtectionProvider({ children }: { children: ReactNode }) {
  const [protectionEnabled, setProtectionEnabled] = useState<boolean>(readStoredMode);

  const toggleProtection = useCallback((enabled: boolean) => {
    setProtectionEnabled(enabled);
    try {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch { /* ignore storage errors */ }

    toast.success(
      enabled
        ? 'Application Protection Mode enabled — system configuration is now locked.'
        : 'Application Protection Mode disabled — system configuration is now editable.',
      { duration: 4000 }
    );
  }, []);

  return (
    <ProtectionContext.Provider value={{ protectionEnabled, toggleProtection }}>
      {children}
    </ProtectionContext.Provider>
  );
}

export function useProtection() {
  const ctx = useContext(ProtectionContext);
  if (!ctx) throw new Error('useProtection must be used within a ProtectionProvider');
  return ctx;
}
