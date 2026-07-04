import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/contexts/AuthContext';
import { OfflineProvider } from '@/contexts/OfflineContext';
import { ProtectionProvider } from '@/contexts/ProtectionContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { WallpaperProvider } from '@/contexts/WallpaperContext';
import { BranchProvider } from '@/contexts/BranchContext';
import { LabSettingsProvider } from '@/contexts/LabSettingsContext';
import { FinancialRefreshProvider } from '@/contexts/FinancialRefreshContext';
import { RouteGuard } from '@/components/common/RouteGuard';
import { routes } from './routes';

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-screen bg-background">
    <div className="flex flex-col items-center gap-3">
      <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      <p className="text-sm text-muted-foreground">Loading…</p>
    </div>
  </div>
);

const App: React.FC = () => {
  return (
    <Router>
      <AuthProvider>
        <LanguageProvider>
          <ProtectionProvider>
            <OfflineProvider>
              <WallpaperProvider>
                <BranchProvider>
                  <LabSettingsProvider>
                    <FinancialRefreshProvider>
                      <RouteGuard>
                        <Suspense fallback={<PageLoader />}>
                          <Routes>
                            {routes.map((route, index) => (
                              <Route key={index} path={route.path} element={route.element} />
                            ))}
                            <Route path="*" element={<Navigate to="/" replace />} />
                          </Routes>
                        </Suspense>
                      </RouteGuard>
                    </FinancialRefreshProvider>
                  </LabSettingsProvider>
                </BranchProvider>
              </WallpaperProvider>
            </OfflineProvider>
          </ProtectionProvider>
        </LanguageProvider>
      </AuthProvider>
      <Toaster richColors position="top-right" />
    </Router>
  );
};

export default App;
