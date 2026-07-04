/**
 * useInventoryAlerts — lightweight hook for Dashboard alert counts.
 * Returns low/out-of-stock count and items expiring within 30 days.
 */
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/db/supabase';

export interface InventoryAlerts {
  lowStockCount:  number;
  outStockCount:  number;
  expiryCount:    number;
  loading:        boolean;
}

export function useInventoryAlerts(branchId: string | null | undefined): InventoryAlerts {
  const [lowStockCount, setLowStockCount] = useState(0);
  const [outStockCount, setOutStockCount] = useState(0);
  const [expiryCount,   setExpiryCount]   = useState(0);
  const [loading,       setLoading]       = useState(true);

  const fetch = useCallback(async () => {
    setLoading(true);
    const today     = new Date().toISOString().split('T')[0];
    const in30Days  = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];

    let q = supabase.from('inventory_items').select('current_stock, min_stock, expiry_date');
    if (branchId) q = q.eq('branch_id', branchId);
    const { data } = await q;
    if (data) {
      setOutStockCount(data.filter(i => i.current_stock === 0).length);
      setLowStockCount(data.filter(i => i.current_stock > 0 && i.current_stock <= i.min_stock).length);
      setExpiryCount(data.filter(i =>
        i.expiry_date && i.expiry_date >= today && i.expiry_date <= in30Days,
      ).length);
    }
    setLoading(false);
  }, [branchId]);

  useEffect(() => { fetch(); }, [fetch]);

  return { lowStockCount, outStockCount, expiryCount, loading };
}
