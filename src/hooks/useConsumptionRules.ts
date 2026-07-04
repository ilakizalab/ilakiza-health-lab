/**
 * useConsumptionRules
 * Fetch test consumption rules and run auto-deductions when a test is completed.
 */
import { useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { toast } from 'sonner';

export interface ConsumptionRule {
  id: string;
  branch_id: string | null;
  test_name: string;
  inventory_item_id: string;
  quantity: number;
  notes: string | null;
  auto_created: boolean;
  created_at: string;
  inventory_items?: { name: string; unit: string; current_stock: number; min_stock: number } | null;
}

/** Returns true if str is a valid UUID v4 / any UUID format accepted by Postgres */
function isUUID(str: string | undefined | null): str is string {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

export function useConsumptionRules() {
  /**
   * Fetch all rules for a branch (or global rules where branch_id IS NULL).
   */
  const fetchRules = useCallback(async (
    branchId: string | null | undefined,
  ): Promise<ConsumptionRule[]> => {
    let q = supabase
      .from('test_consumption_rules')
      .select('*, inventory_items(name, unit, current_stock, min_stock)')
      .order('test_name');
    if (branchId) {
      q = q.or(`branch_id.eq.${branchId},branch_id.is.null`);
    }
    const { data, error } = await q;
    if (error) {
      console.error('[fetchRules] Failed to load consumption rules:', error);
    }
    return (data ?? []) as ConsumptionRule[];
  }, []);

  /**
   * Auto-deduct inventory for a given test name.
   * Finds all matching rules and deducts each linked item.
   * Returns a summary of what was deducted.
   */
  const autoDeductForTest = useCallback(async (
    testName: string,
    branchId: string | null | undefined,
    performedBy: string | undefined,
    referenceId?: string,
  ): Promise<{ deducted: number; alerts: string[] }> => {
    if (!testName) return { deducted: 0, alerts: [] };

    // Fetch matching rules (case-insensitive test name match)
    let q = supabase
      .from('test_consumption_rules')
      .select('*, inventory_items(id, name, unit, current_stock, min_stock)')
      .ilike('test_name', testName.trim());
    if (branchId) {
      q = q.or(`branch_id.eq.${branchId},branch_id.is.null`);
    }
    const { data: rules, error: rulesErr } = await q;
    if (rulesErr) {
      console.error('[autoDeductForTest] Failed to fetch consumption rules:', rulesErr);
      return { deducted: 0, alerts: [] };
    }
    if (!rules || rules.length === 0) return { deducted: 0, alerts: [] };

    let deducted = 0;
    const alerts: string[] = [];

    // Only pass reference_id if it is a valid UUID — the column type is uuid
    const safeReferenceId = isUUID(referenceId) ? referenceId : null;
    // Only pass performed_by if it is a valid UUID — references auth.users(id)
    const safePerformedBy = isUUID(performedBy) ? performedBy : null;

    for (const rule of rules) {
      const item = rule.inventory_items as { id: string; name: string; unit: string; current_stock: number; min_stock: number } | null;
      if (!item) continue;

      const itemId = rule.inventory_item_id;
      const qty    = rule.quantity;

      // Deduct stock
      const newStock = Math.max(0, item.current_stock - qty);
      const { error: upErr } = await supabase
        .from('inventory_items')
        .update({ current_stock: newStock })
        .eq('id', itemId);
      if (upErr) {
        console.error(`[autoDeductForTest] Failed to update stock for item ${itemId}:`, upErr);
        continue;
      }

      // Record movement — capture and log any insert error
      const { error: mvErr } = await supabase.from('stock_movements').insert({
        item_id:        itemId,
        branch_id:      isUUID(branchId) ? branchId : null,
        movement_type:  'used',
        quantity:       qty,
        reason:         `Auto-deducted for test: ${testName}`,
        performed_by:   safePerformedBy,
        reference_id:   safeReferenceId,
        reference_type: 'test_order',
      });
      if (mvErr) {
        console.error(`[autoDeductForTest] stock_movements insert failed for item ${itemId}:`, mvErr);
        // Stock was already deducted — still count it and continue
      }

      deducted++;

      // Check alerts
      if (newStock === 0) {
        alerts.push(`⚠️ ${item.name} is now OUT OF STOCK after deduction for ${testName}.`);
      } else if (newStock <= item.min_stock) {
        alerts.push(`⚠️ ${item.name} is running LOW — only ${newStock} ${item.unit}(s) left.`);
      }
    }

    return { deducted, alerts };
  }, []);

  /**
   * Given a newly-added inventory item, find all test_types whose name fuzzy-matches
   * the item name and create consumption rules for any that don't already have one.
   * Non-blocking — errors are logged, never surfaced as failures.
   */
  const autoSyncRulesForItem = useCallback(async (
    itemId:    string,
    itemName:  string,
    branchId:  string | null | undefined,
    userId:    string | null | undefined,
  ): Promise<number> => {
    try {
      // Fetch all test types
      const { data: testTypes } = await supabase
        .from('test_types')
        .select('id, name');
      if (!testTypes || testTypes.length === 0) return 0;

      // Build tokens from the item name to match against test type names
      const stopWords = new Set(['test', 'rapid', 'kit', 'for', 'and', 'the', 'with', 'strip', 'strips']);
      const itemTokens = itemName
        .toLowerCase()
        .split(/[\s\-\/,()]+/)
        .filter(w => w.length >= 3 && !stopWords.has(w));

      if (itemTokens.length === 0) return 0;

      let created = 0;
      for (const tt of testTypes as { id: string; name: string }[]) {
        const testName = tt.name.trim();
        const testTokens = testName.toLowerCase().split(/[\s\-\/,()]+/);
        // Match: any item token appears in the test name, or vice versa
        const matches = itemTokens.some(it =>
          testTokens.some((tt2: string) => tt2.includes(it) || it.includes(tt2)),
        );
        if (!matches) continue;

        // Check no rule already exists for this pair
        let checkQ = supabase
          .from('test_consumption_rules')
          .select('id')
          .ilike('test_name', testName)
          .eq('inventory_item_id', itemId)
          .limit(1);
        if (branchId) checkQ = checkQ.or(`branch_id.eq.${branchId},branch_id.is.null`);
        const { data: existing } = await checkQ;
        if (existing && existing.length > 0) continue;

        const { error } = await supabase.from('test_consumption_rules').insert({
          test_name:         testName,
          inventory_item_id: itemId,
          quantity:          1,
          branch_id:         isUUID(branchId) ? branchId : null,
          created_by:        isUUID(userId) ? userId : null,
          auto_created:      true,
          notes:             `Auto-linked: "${itemName}" ↔ "${testName}"`,
        });
        if (!error) created++;
        else console.error('[autoSyncRulesForItem] insert failed:', error);
      }
      return created;
    } catch (err) {
      console.error('[autoSyncRulesForItem] unexpected error:', err);
      return 0;
    }
  }, []);

  /**
   * Bulk sync: scan ALL inventory items against ALL test types and create any
   * missing consumption rules. Used by the "Auto-Sync All" button in InventoryPage.
   */
  const autoSyncAllRules = useCallback(async (
    branchId: string | null | undefined,
    userId:   string | null | undefined,
  ): Promise<number> => {
    try {
      const [{ data: items }, { data: testTypes }, { data: existingRules }] = await Promise.all([
        supabase.from('inventory_items').select('id, name'),
        supabase.from('test_types').select('id, name'),
        supabase.from('test_consumption_rules').select('test_name, inventory_item_id'),
      ]);

      if (!items || !testTypes) return 0;

      const stopWords = new Set(['test', 'rapid', 'kit', 'for', 'and', 'the', 'with', 'strip', 'strips']);
      const existingSet = new Set(
        ((existingRules ?? []) as { test_name: string; inventory_item_id: string }[])
          .map(r => `${r.test_name.toLowerCase()}::${r.inventory_item_id}`),
      );

      let created = 0;
      const toInsert: object[] = [];

      for (const tt of testTypes as { id: string; name: string }[]) {
        const testName   = tt.name.trim();
        const testTokens = testName.toLowerCase().split(/[\s\-\/,()]+/).filter(w => w.length >= 3);

        for (const item of items as { id: string; name: string }[]) {
          const key = `${testName.toLowerCase()}::${item.id}`;
          if (existingSet.has(key)) continue;

          const itemTokens = item.name
            .toLowerCase()
            .split(/[\s\-\/,()]+/)
            .filter(w => w.length >= 3 && !stopWords.has(w));

          const matches = itemTokens.some(it =>
            testTokens.some((tt2: string) => tt2.includes(it) || it.includes(tt2)),
          );
          if (!matches) continue;

          existingSet.add(key); // prevent duplicates within this batch
          toInsert.push({
            test_name:         testName,
            inventory_item_id: item.id,
            quantity:          1,
            branch_id:         isUUID(branchId) ? branchId : null,
            created_by:        isUUID(userId) ? userId : null,
            auto_created:      true,
            notes:             `Auto-linked: "${item.name}" ↔ "${testName}"`,
          });
        }
      }

      if (toInsert.length > 0) {
        const { error } = await supabase.from('test_consumption_rules').insert(toInsert);
        if (error) console.error('[autoSyncAllRules] bulk insert failed:', error);
        else created = toInsert.length;
      }
      return created;
    } catch (err) {
      console.error('[autoSyncAllRules] unexpected error:', err);
      return 0;
    }
  }, []);

  return { fetchRules, autoDeductForTest, autoSyncRulesForItem, autoSyncAllRules };
}

/**
 * Standalone helper: fetch all rules with item details (for admin config UI).
 */
export async function loadConsumptionRules(branchId?: string | null): Promise<ConsumptionRule[]> {
  let q = supabase
    .from('test_consumption_rules')
    .select('*, inventory_items(name, unit, current_stock, min_stock)')
    .order('test_name');
  if (branchId) {
    q = q.or(`branch_id.eq.${branchId},branch_id.is.null`);
  }
  const { data, error } = await q;
  if (error) {
    console.error('[loadConsumptionRules] Failed to load consumption rules:', error);
  }
  return (data ?? []) as ConsumptionRule[];
}

// Re-export toast for convenience in callers
export { toast };
