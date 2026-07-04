import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { routes } from '@/routes';
import { useIdleTimeout } from '@/hooks/useIdleTimeout';
import { IdleTimeoutWarning } from '@/components/common/IdleTimeoutWarning';
import {
  canViewDashboard, canRegisterPatients, canAccessOrders, canAccessResults,
  canViewReports, canViewAnalytics, canAccessBilling, canAccessPayments,
  canAccessExpenses, canAccessSettings, canAccessSystemIntegrity, isAdmin,
} from '@/lib/permissions';
import type { UserRole } from '@/types/types';

interface RouteGuardProps {
  children: React.ReactNode;
}

// System-level public routes (no need to register in routes.tsx)
const SYSTEM_PUBLIC_ROUTES = ['/login', '/403', '/404'];

// Derived from routes.tsx: all routes marked with public: true
const routePublicPaths = routes.filter(r => r.public).map(r => r.path);

const PUBLIC_ROUTES = [...SYSTEM_PUBLIC_ROUTES, ...routePublicPaths];

function matchPublicRoute(path: string, patterns: string[]) {
  return patterns.some(pattern => {
    if (pattern.includes('*')) {
      const regex = new RegExp('^' + pattern.replace('*', '.*') + '$');
      return regex.test(path);
    }
    return path === pattern;
  });
}

/**
 * Returns true if the given role is allowed to access the given path.
 * Unlisted/unguarded paths are allowed to all authenticated users.
 */
function canAccessPath(path: string, role: UserRole | null | undefined): boolean {
  if (path === '/')                             return canViewDashboard(role);
  if (path.startsWith('/patients'))             return canRegisterPatients(role);
  if (path.startsWith('/orders'))               return canAccessOrders(role);
  if (path.startsWith('/results'))              return canAccessResults(role);
  if (path.startsWith('/new-results'))          return canAccessResults(role);
  if (path.startsWith('/reports'))              return canViewReports(role);
  if (path.startsWith('/analytics'))            return canViewAnalytics(role);
  if (path.startsWith('/bulk-reports'))         return isAdmin(role);
  if (path.startsWith('/billing'))              return canAccessBilling(role);
  if (path.startsWith('/payments'))             return canAccessPayments(role);
  if (path.startsWith('/expenses'))             return canAccessExpenses(role);
  if (path.startsWith('/test-types'))           return isAdmin(role);
  if (path.startsWith('/users'))                return isAdmin(role);
  if (path.startsWith('/backup'))               return isAdmin(role);
  if (path.startsWith('/system-integrity'))     return canAccessSystemIntegrity(role);
  if (path.startsWith('/settings'))             return canAccessSettings(role);
  return true; // allow unknown routes (404 handler covers them)
}

export function RouteGuard({ children }: RouteGuardProps) {
  const { user, loading, signOut, profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [warningOpen, setWarningOpen] = useState(false);

  // ── Idle timeout callbacks ──────────────────────────────────────
  const handleWarning = useCallback(() => {
    setWarningOpen(true);
  }, []);

  const handleForceLogout = useCallback(async () => {
    setWarningOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  }, [signOut, navigate]);

  const handleReset = useCallback(() => {
    setWarningOpen(false);
  }, []);

  const { resetTimer } = useIdleTimeout({
    enabled: !!user && !loading,
    onWarning: handleWarning,
    onLogout:  handleForceLogout,
    onReset:   handleReset,
  });

  const handleStayLoggedIn = useCallback(() => {
    resetTimer();
  }, [resetTimer]);

  const handleLogoutNow = useCallback(async () => {
    setWarningOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  }, [signOut, navigate]);

  // ── Route protection ────────────────────────────────────────────
  useEffect(() => {
    if (loading) return;

    const isPublic = matchPublicRoute(location.pathname, PUBLIC_ROUTES);

    // Not logged in → redirect to login
    if (!user && !isPublic) {
      navigate('/login', { state: { from: location.pathname }, replace: true });
      return;
    }

    // Logged in but profile loaded → check role-based access
    if (user && profile && !isPublic) {
      if (!canAccessPath(location.pathname, profile.role)) {
        navigate('/403', { replace: true });
      }
    }
  }, [user, profile, loading, location.pathname, navigate]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <>
      {children}
      <IdleTimeoutWarning
        open={warningOpen}
        onStayLoggedIn={handleStayLoggedIn}
        onLogoutNow={handleLogoutNow}
      />
    </>
  );
}