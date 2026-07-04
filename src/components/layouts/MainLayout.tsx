import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useOffline } from '@/contexts/OfflineContext';
import { useProtection } from '@/contexts/ProtectionContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWallpaperStyle } from '@/contexts/WallpaperContext';
import { useBranch } from '@/contexts/BranchContext';
import { useNewResultsCount } from '@/hooks/useNewResultsCount';
import { usePendingResultsCount } from '@/hooks/usePendingResultsCount';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import PWAInstallButton from '@/components/common/PWAInstallButton';
import OfflineBanner from '@/components/common/OfflineBanner';
import {
  LayoutDashboard,
  Users,
  FlaskConical,
  Receipt,
  ClipboardList,
  FileText,
  LogOut,
  Menu,
  UserCog,
  TestTube2,
  Wifi,
  WifiOff,
  RefreshCw,
  Settings,
  Wallet,
  TrendingDown,
  FileBarChart2,
  Database,
  Bell,
  BarChart3,
  Layers,
  ShieldCheck,
  AlertTriangle,
  BookOpen,
  MessageSquare,
  Settings2,
  UserCheck,
  GitBranch,
  TrendingUp,
  DollarSign,
  Package,
} from 'lucide-react';
import { LAB_CONFIG } from '@/lib/labConfig';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import {
  isAdmin, canViewDashboard, canAccessBilling, canAccessExpenses,
  canAccessPaymentsMenu,
  canAccessOrders, canAccessResults, canViewReports, canRegisterPatients,
  canViewAnalytics, canAccessSettings, canAccessSystemIntegrity, canViewFinancials,
  canViewPatientFinancials, canViewInventory,
  ROLE_LABELS,
} from '@/lib/permissions';
import type { UserRole } from '@/types/types';

import type { TranslationDict } from '@/lib/translations';

interface NavItem {
  labelKey: keyof TranslationDict;
  path: string;
  icon: React.ElementType;
  visible?: (role: UserRole | null | undefined) => boolean;
}

const navItems: NavItem[] = [
  { labelKey: 'nav.dashboard',       path: '/',                  icon: LayoutDashboard, visible: canViewDashboard },
  { labelKey: 'nav.patients',        path: '/patients',          icon: Users,           visible: canRegisterPatients },
  { labelKey: 'nav.orderTests',      path: '/orders',            icon: TestTube2,       visible: canAccessOrders },
  { labelKey: 'nav.results',         path: '/results',           icon: ClipboardList,   visible: canAccessResults },
  { labelKey: 'nav.pendingResults',  path: '/pending-results',   icon: AlertTriangle,   visible: canAccessResults },
  { labelKey: 'nav.newResults',      path: '/new-results',       icon: Bell,            visible: canAccessResults },
  { labelKey: 'nav.notifications',        path: '/notifications',         icon: MessageSquare,   visible: canAccessResults },
  { labelKey: 'nav.notificationSettings', path: '/notification-settings', icon: Settings2,       visible: isAdmin },
  { labelKey: 'nav.reports',         path: '/reports',           icon: FileText,        visible: canViewReports },
  { labelKey: 'nav.analytics',       path: '/analytics',         icon: BarChart3,       visible: canViewAnalytics },
  { labelKey: 'nav.bulkReports',     path: '/bulk-reports',      icon: Layers,          visible: isAdmin },
  { labelKey: 'nav.billing',         path: '/billing',           icon: Receipt,         visible: canAccessBilling },
  { labelKey: 'nav.payments',        path: '/payments',          icon: Wallet,          visible: canAccessPaymentsMenu },
  { labelKey: 'nav.expenses',        path: '/expenses',          icon: TrendingDown,    visible: canAccessExpenses },
  { labelKey: 'nav.expenseReports',   path: '/expense-reports',    icon: FileBarChart2,   visible: canAccessExpenses },
  { labelKey: 'nav.patientRegister',  path: '/patient-register',   icon: BookOpen,        visible: canViewReports },
  { labelKey: 'nav.testCatalog',     path: '/test-types',        icon: FlaskConical,    visible: isAdmin },
  { labelKey: 'nav.branches',        path: '/branches',          icon: GitBranch,       visible: isAdmin },
  { labelKey: 'nav.labSettings',     path: '/lab-settings',      icon: Settings2,       visible: isAdmin },
  { labelKey: 'nav.monthlyFinancial',        path: '/monthly-financial',          icon: TrendingUp,  visible: canViewFinancials },
  { labelKey: 'nav.revenueDashboard',        path: '/revenue-dashboard',          icon: BarChart3,   visible: canViewFinancials },
  { labelKey: 'nav.revenueAudit',            path: '/revenue-audit',              icon: Receipt,     visible: canViewFinancials },
  { labelKey: 'nav.patientFinancialReports', path: '/patient-financial-reports',  icon: DollarSign,  visible: canViewPatientFinancials },
  { labelKey: 'nav.inventory',               path: '/inventory',                   icon: Package,     visible: canViewInventory },
  { labelKey: 'nav.userManagement',  path: '/users',             icon: UserCog,         visible: isAdmin },
  { labelKey: 'nav.technicians',     path: '/technicians',       icon: UserCheck,       visible: isAdmin },
  { labelKey: 'nav.backupCenter',    path: '/backup',            icon: Database,        visible: isAdmin },
  { labelKey: 'nav.systemIntegrity', path: '/system-integrity',  icon: ShieldCheck,     visible: canAccessSystemIntegrity },
  { labelKey: 'nav.syncLog',         path: '/sync-log',           icon: RefreshCw,       visible: isAdmin },
  { labelKey: 'nav.settings',        path: '/settings',          icon: Settings,        visible: canAccessSettings },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, signOut } = useAuth();
  const { settings: lab } = useLabSettings();
  const { isOnline, isSyncing, pendingCount, syncNow } = useOffline();
  const { protectionEnabled } = useProtection();
  const { t } = useLanguage();
  const { activeBranches, selectedBranchId, selectedBranch, setSelectedBranchId, isAllBranches } = useBranch();
  const newResultsCount     = useNewResultsCount();
  const pendingResultsCount = usePendingResultsCount();
  const adminUser = isAdmin(profile?.role);

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const visibleNav = navItems.filter(
    item => !item.visible || item.visible(profile?.role)
  );

  return (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground border-r border-sidebar-border shadow-md">
      {/* ── Logo / Branding header ── */}
      <div className="flex flex-col items-center gap-1.5 px-4 pt-4 pb-3 border-b border-sidebar-border bg-white dark:bg-sidebar">
        <div className="w-20 h-20 rounded-full shrink-0 border-2 border-sidebar-primary/40 shadow-md overflow-hidden bg-white flex items-center justify-center">
          <img
            src={LAB_CONFIG.logo}
            alt={LAB_CONFIG.shortName}
            className="w-full h-full object-contain"
          />
        </div>
        <div className="text-center min-w-0 w-full">
          <p className="text-[15px] font-extrabold text-sidebar-primary leading-tight text-balance uppercase tracking-wide">
            {lab.lab_name}
          </p>
          <p className="text-[11px] text-sidebar-foreground/70 dark:text-sidebar-foreground/70 leading-tight mt-0.5 font-bold tracking-widest uppercase">
            {LAB_CONFIG.motto}
          </p>
        </div>
      </div>

      {/* ── Offline status bar ── */}
      <div className={cn(
        'flex items-center gap-2 px-4 py-1.5 text-[10px] font-semibold border-b border-sidebar-border',
        isOnline
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-400'
          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/20 dark:text-amber-400'
      )}>
        {isOnline ? <Wifi className="w-3 h-3 shrink-0" /> : <WifiOff className="w-3 h-3 shrink-0" />}
        <span className="flex-1">{isOnline ? t('status.online') : t('status.offline')}</span>
        {isOnline && pendingCount > 0 && (
          <button
            onClick={syncNow}
            className="flex items-center gap-1 hover:opacity-70 transition-opacity"
            title={t('offline.syncNow')}
          >
            <RefreshCw className={cn('w-3 h-3', isSyncing && 'animate-spin')} />
            <span>{pendingCount}</span>
          </button>
        )}
        {!isOnline && pendingCount > 0 && (
          <span className="bg-amber-200/60 px-1.5 rounded text-[10px]">{pendingCount} {t('offline.pendingSync')}</span>
        )}
      </div>

      {/* ── Protection Mode status strip ── */}
      <div className={cn(
        'flex items-center gap-2 px-4 py-1.5 text-[10px] font-bold uppercase tracking-wide border-b',
        protectionEnabled
          ? 'bg-emerald-600 text-white border-emerald-700'
          : 'bg-amber-500 text-white border-amber-600'
      )}>
        <ShieldCheck className="w-3 h-3 shrink-0" />
        <span className="flex-1 truncate">
          {protectionEnabled ? t('protection.modeOn') : t('protection.modeOff')}
        </span>
      </div>

      {/* ── Navigation ── */}
      <nav className="flex-1 px-3 py-4 overflow-y-auto">
        <ul className="space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path ||
              (item.path !== '/' && location.pathname.startsWith(item.path));
            const isNewResults     = item.path === '/new-results';
            const isPendingResults = item.path === '/pending-results';
            return (
              <li key={item.path}>
                <Link
                  to={item.path}
                  onClick={onNavigate}
                  className={cn(
                    'flex items-center gap-3 px-4 py-3 rounded-lg text-[18px] font-bold transition-all duration-150',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground'
                  )}
                >
                  <Icon className={cn(
                    'w-6 h-6 shrink-0',
                    isActive ? 'text-sidebar-primary' : 'text-sidebar-foreground/60'
                  )} />
                  <span className="flex-1 min-w-0 truncate">{t(item.labelKey)}</span>
                  {isNewResults && newResultsCount > 0 && (
                    <Badge className="bg-primary text-primary-foreground text-[10px] px-1.5 py-0 leading-4 min-w-[18px] text-center tabular-nums shrink-0">
                      {newResultsCount > 99 ? '99+' : newResultsCount}
                    </Badge>
                  )}
                  {isPendingResults && pendingResultsCount > 0 && (
                    <Badge className="bg-destructive text-destructive-foreground text-[10px] px-1.5 py-0 leading-4 min-w-[18px] text-center tabular-nums shrink-0">
                      {pendingResultsCount > 99 ? '99+' : pendingResultsCount}
                    </Badge>
                  )}
                  {isActive && (
                    <div className="w-1.5 h-1.5 rounded-full bg-sidebar-primary shrink-0" />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* ── User info + logout ── */}
      <div className="px-3 py-3 border-t border-sidebar-border bg-white dark:bg-sidebar">
        <div className="mb-2">
          <PWAInstallButton variant="sidebar" />
        </div>
        <div className="flex items-center gap-2.5 mb-2 px-2 py-2 rounded-lg bg-sidebar-accent/50">
          <div className="w-8 h-8 rounded-full shrink-0 border-2 border-sidebar-primary/30 overflow-hidden shadow-sm">
            <img src={LAB_CONFIG.logo} alt="Lab" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-sidebar-foreground truncate">{profile?.username ?? 'User'}</p>
            <Badge
              variant="outline"
              className="text-[10px] px-1.5 py-0 border-sidebar-border text-sidebar-foreground/60 font-medium"
            >
              {profile?.role ? ROLE_LABELS[profile.role] : 'Technician'}
            </Badge>
          </div>
        </div>

        {/* ── Branch display / switcher ── */}
        {adminUser ? (
          <div className="mb-2 px-1">
            <Select
              value={isAllBranches ? 'all' : (selectedBranchId ?? 'all')}
              onValueChange={v => setSelectedBranchId(v === 'all' ? null : v)}
            >
              <SelectTrigger className="h-8 text-[11px] bg-sidebar-accent/50 border-sidebar-border text-sidebar-foreground gap-1.5">
                <GitBranch className="w-3 h-3 shrink-0 text-sidebar-primary" />
                <SelectValue placeholder="Select branch" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Branches</SelectItem>
                {activeBranches.map(b => (
                  <SelectItem key={b.id} value={b.id} className="text-xs">
                    {b.is_main ? '★ ' : ''}{b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : selectedBranch ? (
          <div className="mb-2 px-2 flex items-center gap-1.5 py-1.5 rounded-md bg-sidebar-accent/40 border border-sidebar-border/60">
            <GitBranch className="w-3 h-3 shrink-0 text-sidebar-primary" />
            <span className="text-[11px] font-semibold text-sidebar-foreground truncate flex-1">{selectedBranch.name}</span>
            {selectedBranch.is_main && (
              <span className="text-[9px] font-bold text-sidebar-primary/70 shrink-0">MAIN</span>
            )}
          </div>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground font-medium"
          onClick={handleLogout}
        >
          <LogOut className="w-4 h-4 text-sidebar-foreground/60" />
          {t('nav.logout')}
        </Button>
      </div>
    </div>
  );
}

/** Compact online/offline pill for mobile header */
function OnlineBadge() {
  const { isOnline, isSyncing, pendingCount, syncNow } = useOffline();
  const { t } = useLanguage();
  return (
    <button
      onClick={isOnline && pendingCount > 0 ? syncNow : undefined}
      className={cn(
        'flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold transition-colors',
        isOnline
          ? 'bg-green-500/15 text-green-700 dark:text-green-400'
          : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
      )}
    >
      {isOnline
        ? <Wifi className="w-3 h-3" />
        : <WifiOff className="w-3 h-3" />}
      <span className="sr-only md:not-sr-only">{isOnline ? t('status.online') : t('status.offline')}</span>
      {isSyncing && <RefreshCw className="w-3 h-3 animate-spin" />}
      {!isSyncing && pendingCount > 0 && (
        <span className="bg-amber-500/30 rounded-full px-1">{pendingCount}</span>
      )}
    </button>
  );
}

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { bgStyle, hasWallpaper, overlayOpacity } = useWallpaperStyle('home');
  const { settings: lab } = useLabSettings();
  const newResultsCount     = useNewResultsCount();
  const pendingResultsCount = usePendingResultsCount();
  const { protectionEnabled } = useProtection();

  return (
    <div
      className="relative flex min-h-dvh w-full bg-background"
      style={hasWallpaper ? bgStyle : {}}
    >
      {/* Wallpaper dark overlay */}
      {hasWallpaper && overlayOpacity > 0 && (
        <div
          className="fixed inset-0 pointer-events-none z-0"
          style={{ background: `rgba(0,0,0,${overlayOpacity.toFixed(2)})` }}
        />
      )}
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-[222px] shrink-0 border-r border-border relative z-10">
        <SidebarContent />
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden relative z-10">
        {/* Mobile header */}
        <header className="lg:hidden flex items-center gap-3 px-4 py-3 border-b border-border bg-card">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="shrink-0">
                <Menu className="w-5 h-5" />
                <span className="sr-only">Open menu</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-[222px] bg-sidebar">
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="flex items-center gap-2 min-w-0">
            <img src={LAB_CONFIG.logo} alt={LAB_CONFIG.shortName} className="w-7 h-7 rounded-full object-cover shrink-0 border border-primary/20" />
            <span className="font-bold text-sm truncate text-foreground">{lab.lab_name}</span>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <PWAInstallButton variant="header" />
            {/* New Results badge — mobile quick-access */}
            {newResultsCount > 0 && (
              <Link
                to="/new-results"
                className="relative flex items-center justify-center w-8 h-8 rounded hover:bg-muted/50 transition-colors"
                title={`${newResultsCount} new result(s)`}
              >
                <Bell className="w-5 h-5 text-foreground" />
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center px-1 tabular-nums">
                  {newResultsCount > 99 ? '99+' : newResultsCount}
                </span>
              </Link>
            )}
            {/* Pending Results badge — mobile quick-access */}
            {pendingResultsCount > 0 && (
              <Link
                to="/pending-results"
                className="relative flex items-center justify-center w-8 h-8 rounded hover:bg-muted/50 transition-colors"
                title={`${pendingResultsCount} pending result(s)`}
              >
                <AlertTriangle className="w-5 h-5 text-destructive" />
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center px-1 tabular-nums">
                  {pendingResultsCount > 99 ? '99+' : pendingResultsCount}
                </span>
              </Link>
            )}
            {/* Protection Mode pill */}
            <span
              className={cn(
                'hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold shadow-sm',
                protectionEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-500 text-white'
              )}
              title={protectionEnabled ? 'Application Protection Mode: Enabled' : 'Application Protection Mode: Disabled'}
            >
              <ShieldCheck className="w-3 h-3 shrink-0" />
              <span className="sr-only sm:not-sr-only">{protectionEnabled ? 'Protected' : 'Unprotected'}</span>
            </span>
            <OnlineBadge />
          </div>
        </header>

        {/* PWA install banner — shows once until dismissed or installed */}
        <PWAInstallButton variant="banner" />

        {/* Global offline banner — visible on all pages */}
        <OfflineBanner />

        {/* Page content */}
        <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
