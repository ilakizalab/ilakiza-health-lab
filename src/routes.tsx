import { lazy, type ReactNode } from 'react';

const LoginPage                   = lazy(() => import('./pages/LoginPage'));
const BranchPortalLoginPage       = lazy(() => import('./pages/BranchPortalLoginPage'));
const DashboardPage               = lazy(() => import('./pages/DashboardPage'));
const PatientListPage             = lazy(() => import('./pages/PatientListPage'));
const PatientRegistrationPage     = lazy(() => import('./pages/PatientRegistrationPage'));
const PatientDetailPage           = lazy(() => import('./pages/PatientDetailPage'));
const TestTypesPage               = lazy(() => import('./pages/TestTypesPage'));
const OrderTestsPage              = lazy(() => import('./pages/OrderTestsPage'));
const BillingListPage             = lazy(() => import('./pages/BillingListPage'));
const BillReceiptPage             = lazy(() => import('./pages/BillReceiptPage'));
const ResultsPage                 = lazy(() => import('./pages/ResultsPage'));
const ReportsPage                 = lazy(() => import('./pages/ReportsPage'));
const OtherPaymentsPage           = lazy(() => import('./pages/OtherPaymentsPage'));
const ExpensesPage                = lazy(() => import('./pages/ExpensesPage'));
const ExpenseReportsPage          = lazy(() => import('./pages/ExpenseReportsPage'));
const PendingResultsPage          = lazy(() => import('./pages/PendingResultsPage'));
const PatientRegisterPage         = lazy(() => import('./pages/PatientRegisterPage'));
const UserManagementPage          = lazy(() => import('./pages/UserManagementPage'));
const SettingsPage                = lazy(() => import('./pages/SettingsPage'));
const BackupPage                  = lazy(() => import('./pages/BackupPage'));
const NewResultsPage              = lazy(() => import('./pages/NewResultsPage'));
const AnalyticsPage               = lazy(() => import('./pages/AnalyticsPage'));
const BulkReportsPage             = lazy(() => import('./pages/BulkReportsPage'));
const AccessDeniedPage            = lazy(() => import('./pages/AccessDeniedPage'));
const SystemIntegrityPage         = lazy(() => import('./pages/SystemIntegrityPage'));
const WallpaperSettingsPage       = lazy(() => import('./pages/WallpaperSettingsPage'));
const NotificationCenterPage      = lazy(() => import('./pages/NotificationCenterPage'));
const NotificationSettingsPage    = lazy(() => import('./pages/NotificationSettingsPage'));
const SyncLogPage                 = lazy(() => import('./pages/SyncLogPage'));
const TechniciansPage             = lazy(() => import('./pages/TechniciansPage'));
const BranchesPage                = lazy(() => import('./pages/BranchesPage'));
const LabSettingsPage             = lazy(() => import('./pages/LabSettingsPage'));
const DrugDispensingPage          = lazy(() => import('./pages/DrugDispensingPage'));
const MonthlyFinancialPage        = lazy(() => import('./pages/MonthlyFinancialPage'));
const RevenueAuditPage            = lazy(() => import('./pages/RevenueAuditPage'));
const RevenueDashboardPage        = lazy(() => import('./pages/RevenueDashboardPage'));
const PatientFinancialReportsPage = lazy(() => import('./pages/PatientFinancialReportsPage'));
const InventoryPage               = lazy(() => import('./pages/InventoryPage'));
const DownloadSourcePage          = lazy(() => import('./pages/DownloadSourcePage'));

export interface RouteConfig {
  name: string;
  path: string;
  element: ReactNode;
  visible?: boolean;
  public?: boolean;
}

export const routes: RouteConfig[] = [
  { name: 'Login',             path: '/login',              element: <LoginPage />,              public: true },
  { name: 'Branch Portal',    path: '/branch-login',       element: <BranchPortalLoginPage />,  public: true },
  { name: 'Access Denied',    path: '/403',                element: <AccessDeniedPage />,       public: true },
  { name: 'Dashboard',        path: '/',                   element: <DashboardPage /> },
  { name: 'Patients',         path: '/patients',           element: <PatientListPage /> },
  { name: 'Register Patient', path: '/patients/new',       element: <PatientRegistrationPage /> },
  { name: 'Patient Detail',   path: '/patients/:id',       element: <PatientDetailPage /> },
  { name: 'Test Catalog',     path: '/test-types',         element: <TestTypesPage /> },
  { name: 'Order Tests',      path: '/orders',             element: <OrderTestsPage /> },
  { name: 'Billing',          path: '/billing',            element: <BillingListPage /> },
  { name: 'Bill Receipt',     path: '/billing/:id',        element: <BillReceiptPage /> },
  { name: 'Results',          path: '/results',            element: <ResultsPage /> },
  { name: 'Pending Results',  path: '/pending-results',    element: <PendingResultsPage /> },
  { name: 'New Results',      path: '/new-results',        element: <NewResultsPage /> },
  { name: 'Analytics',        path: '/analytics',          element: <AnalyticsPage /> },
  { name: 'BulkReports',      path: '/bulk-reports',       element: <BulkReportsPage /> },
  { name: 'Reports',          path: '/reports',            element: <ReportsPage /> },
  { name: 'Other Payments',   path: '/payments',           element: <OtherPaymentsPage /> },
  { name: 'Expenses',         path: '/expenses',           element: <ExpensesPage /> },
  { name: 'Expense Reports',    path: '/expense-reports',    element: <ExpenseReportsPage /> },
  { name: 'Patient Register',   path: '/patient-register',   element: <PatientRegisterPage /> },
  { name: 'Users',            path: '/users',              element: <UserManagementPage /> },
  { name: 'Settings',         path: '/settings',           element: <SettingsPage /> },
  { name: 'Wallpaper Settings', path: '/wallpaper-settings', element: <WallpaperSettingsPage /> },
  { name: 'Notification Center',   path: '/notifications',         element: <NotificationCenterPage /> },
  { name: 'Notification Settings', path: '/notification-settings', element: <NotificationSettingsPage /> },
  { name: 'Backup Center',    path: '/backup',             element: <BackupPage /> },
  { name: 'System Integrity', path: '/system-integrity',   element: <SystemIntegrityPage /> },
  { name: 'Sync Log',         path: '/sync-log',            element: <SyncLogPage /> },
  { name: 'Technicians',      path: '/technicians',         element: <TechniciansPage /> },
  { name: 'Branches',         path: '/branches',            element: <BranchesPage /> },
  { name: 'Lab Settings',       path: '/lab-settings',        element: <LabSettingsPage /> },
  { name: 'Drug Dispensing',    path: '/drug-dispensing',     element: <DrugDispensingPage /> },
  { name: 'Monthly Financial',     path: '/monthly-financial',      element: <MonthlyFinancialPage /> },
  { name: 'Revenue Audit',         path: '/revenue-audit',          element: <RevenueAuditPage /> },
  { name: 'Revenue Dashboard',     path: '/revenue-dashboard',      element: <RevenueDashboardPage /> },
  { name: 'Patient Financial Reports', path: '/patient-financial-reports', element: <PatientFinancialReportsPage /> },
  { name: 'Inventory',                 path: '/inventory',                 element: <InventoryPage /> },
  { name: 'Download Source',           path: '/download-source',           element: <DownloadSourcePage /> },
];

