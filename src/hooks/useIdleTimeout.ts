/**
 * useIdleTimeout
 *
 * Tracks user activity and enforces an inactivity logout policy:
 *   • After IDLE_TIMEOUT (19 min) with no activity → triggers onWarning
 *   • After WARNING_DURATION (1 min) with no activity → triggers onLogout
 *   • Any user activity resets all timers and hides the warning
 */

import { useEffect, useRef, useCallback } from 'react';

const IDLE_TIMEOUT_MS  = 19 * 60 * 1000; // 19 min → show warning
const WARNING_DURATION = 60;              // seconds before forced logout

// Activity events that reset the idle timer
const ACTIVITY_EVENTS = [
  'mousemove', 'mousedown', 'keydown',
  'touchstart', 'scroll', 'click', 'wheel',
] as const;

interface UseIdleTimeoutOptions {
  enabled: boolean;                // only active when user is logged in
  onWarning: () => void;           // called when idle timeout is near
  onLogout: () => void;            // called when forced logout should happen
  onReset?: () => void;            // called when activity detected (hides warning)
}

export function useIdleTimeout({
  enabled,
  onWarning,
  onLogout,
  onReset,
}: UseIdleTimeoutOptions) {
  const idleTimerRef    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const logoutTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningActiveRef = useRef(false);

  const clearAllTimers = useCallback(() => {
    if (idleTimerRef.current)   { clearTimeout(idleTimerRef.current);   idleTimerRef.current   = null; }
    if (logoutTimerRef.current) { clearTimeout(logoutTimerRef.current); logoutTimerRef.current = null; }
  }, []);

  const startIdleTimer = useCallback(() => {
    clearAllTimers();
    warningActiveRef.current = false;

    idleTimerRef.current = setTimeout(() => {
      warningActiveRef.current = true;
      onWarning();

      // After WARNING_DURATION seconds with no activity → force logout
      logoutTimerRef.current = setTimeout(() => {
        onLogout();
      }, WARNING_DURATION * 1000);
    }, IDLE_TIMEOUT_MS);
  }, [clearAllTimers, onWarning, onLogout]);

  const handleActivity = useCallback(() => {
    if (!enabled) return;
    if (warningActiveRef.current) {
      // User is active while warning is shown → cancel logout, hide warning
      warningActiveRef.current = false;
      onReset?.();
    }
    startIdleTimer();
  }, [enabled, startIdleTimer, onReset]);

  // Public method to manually reset (e.g. "Stay Logged In" button)
  const resetTimer = useCallback(() => {
    warningActiveRef.current = false;
    onReset?.();
    startIdleTimer();
  }, [startIdleTimer, onReset]);

  useEffect(() => {
    if (!enabled) { clearAllTimers(); return; }

    startIdleTimer();

    ACTIVITY_EVENTS.forEach(event =>
      window.addEventListener(event, handleActivity, { passive: true })
    );

    return () => {
      clearAllTimers();
      ACTIVITY_EVENTS.forEach(event =>
        window.removeEventListener(event, handleActivity)
      );
    };
  }, [enabled, startIdleTimer, handleActivity, clearAllTimers]);

  return { resetTimer, WARNING_DURATION };
}
