/**
 * FinancialRefreshContext
 * Provides a global `paymentVersion` counter that increments whenever
 * any payment is saved, and a `notifyPaymentSaved()` trigger.
 *
 * All financial pages (Dashboard, Revenue, Monthly, Analytics, Daily)
 * listen to `paymentVersion` in their useEffect dependency array so
 * they re-fetch automatically after every payment save.
 */
import { createContext, useContext, useState, useCallback } from 'react';
import type { ReactNode } from 'react';

interface FinancialRefreshContextValue {
  paymentVersion:     number;
  notifyPaymentSaved: () => void;
}

const FinancialRefreshContext = createContext<FinancialRefreshContextValue>({
  paymentVersion:     0,
  notifyPaymentSaved: () => {},
});

export function FinancialRefreshProvider({ children }: { children: ReactNode }) {
  const [paymentVersion, setPaymentVersion] = useState(0);

  const notifyPaymentSaved = useCallback(() => {
    setPaymentVersion(v => v + 1);
  }, []);

  return (
    <FinancialRefreshContext.Provider value={{ paymentVersion, notifyPaymentSaved }}>
      {children}
    </FinancialRefreshContext.Provider>
  );
}

export function useFinancialRefresh(): FinancialRefreshContextValue {
  return useContext(FinancialRefreshContext);
}
