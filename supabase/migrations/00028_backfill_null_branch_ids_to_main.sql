
-- Backfill all legacy records with NULL branch_id to the main branch
-- so they are always included in main-lab financial calculations.
UPDATE bills
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE other_payments
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE expenses
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE patients
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;

UPDATE test_orders
   SET branch_id = '00000000-0000-0000-0000-000000000001'
 WHERE branch_id IS NULL;
