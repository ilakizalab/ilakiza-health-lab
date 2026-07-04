-- Backfill default consumption rules for all existing test_types that have a
-- matching inventory item (case-insensitive token overlap) but no rule yet.
-- Uses a cross-join scoring approach: picks the single best-matching item per test.
-- Skips tests that already have any rule to avoid duplicates.

INSERT INTO public.test_consumption_rules
  (test_name, inventory_item_id, quantity, branch_id, auto_created, notes)
SELECT DISTINCT ON (tt.name)
  tt.name                    AS test_name,
  ii.id                      AS inventory_item_id,
  1                          AS quantity,
  NULL                       AS branch_id,   -- global rule (applies to all branches)
  true                       AS auto_created,
  'Auto-backfilled: matched to "' || ii.name || '"' AS notes
FROM public.test_types tt
CROSS JOIN public.inventory_items ii
WHERE tt.is_active = true
  -- fuzzy name match: test name contains item's first word OR item name contains test's first word
  AND (
    lower(tt.name) ILIKE '%' || lower(split_part(ii.name, ' ', 1)) || '%'
    OR lower(ii.name) ILIKE '%' || lower(split_part(tt.name, ' ', 1)) || '%'
  )
  -- only backfill tests that have NO existing rule at all
  AND NOT EXISTS (
    SELECT 1 FROM public.test_consumption_rules r
    WHERE lower(r.test_name) = lower(tt.name)
  )
-- prefer item whose name has more overlapping words with the test name
ORDER BY tt.name,
  (
    length(ii.name) - length(replace(lower(tt.name), lower(split_part(ii.name,' ',1)), ''))
  ) DESC;