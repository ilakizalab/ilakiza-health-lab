/**
 * useStockCheck — check current stock for a named inventory item.
 * Used to show out-of-stock warnings before completing a test or dispensing medicine.
 */
import { useCallback } from 'react';
import { supabase } from '@/db/supabase';

/** Returns true if str is a valid UUID (Postgres uuid column requirement). */
function isUUID(str: string | undefined | null): str is string {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

export interface StockCheckResult {
  found:         boolean;
  currentStock:  number;
  minStock:      number;
  unit:          string;
  itemId:        string;
}

/**
 * Returns a function that looks up stock by item name + category + branchId.
 * category: 'medicines' | 'kits' | 'reagents' | 'test_strips' | 'consumables'
 */
export function useStockCheck() {
  const checkStock = useCallback(async (
    itemName: string,
    category: string,
    branchId: string | null | undefined,
  ): Promise<StockCheckResult | null> => {
    // Try exact category first, then fall back to any category
    const categories = [category, 'medicines', 'kits', 'reagents', 'test_strips', 'consumables'];
    for (const cat of categories) {
      let q = supabase
        .from('inventory_items')
        .select('id, current_stock, min_stock, unit')
        .ilike('name', `%${itemName}%`)
        .eq('category', cat)
        .limit(1);
      if (branchId) q = q.eq('branch_id', branchId);
      const { data } = await q;
      if (data && data.length > 0) {
        const row = data[0];
        return {
          found:        true,
          currentStock: row.current_stock,
          minStock:     row.min_stock,
          unit:         row.unit,
          itemId:       row.id,
        };
      }
    }
    return null;
  }, []);

  /**
   * Deduct stock by itemId and record a movement.
   */
  const deductStock = useCallback(async (
    itemId:        string,
    quantity:      number,
    reason:        string,
    performedBy:   string | undefined,
    branchId:      string | null | undefined,
    referenceId?:  string,
    referenceType?: string,
  ): Promise<boolean> => {
    // Get current stock
    const { data: item } = await supabase
      .from('inventory_items')
      .select('current_stock')
      .eq('id', itemId)
      .single();
    if (!item) return false;
    const newStock = Math.max(0, item.current_stock - quantity);

    const { error: upErr } = await supabase
      .from('inventory_items')
      .update({ current_stock: newStock })
      .eq('id', itemId);
    if (upErr) {
      console.error('[deductStock] Failed to update inventory_items:', upErr);
      return false;
    }

    const { error: mvErr } = await supabase.from('stock_movements').insert({
      item_id:        itemId,
      branch_id:      isUUID(branchId) ? branchId : null,
      movement_type:  'used',
      quantity,
      reason,
      performed_by:   isUUID(performedBy) ? performedBy : null,
      reference_id:   isUUID(referenceId) ? referenceId : null,
      reference_type: referenceType ?? 'manual',
    });
    if (mvErr) {
      console.error('[deductStock] stock_movements insert failed:', mvErr);
    }
    return true;
  }, []);

  return { checkStock, deductStock };
}
