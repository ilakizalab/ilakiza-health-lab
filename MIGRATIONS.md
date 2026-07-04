# MIGRATION HISTORY

All migrations are in `supabase/migrations/` and applied in numeric order.
Run `supabase db push` to apply them to a new Supabase project.

| # | File | Description |
|---|---|---|
| 00001 | `00001_initial_schema.sql` | Initial schema: profiles, patients, test_types, bills, test_orders, RLS, triggers, default test catalog |
| 00002 | `00002_admin_helper_function.sql` | admin_confirm_and_set_role helper function |
| 00003 | `00003_rpc_admin_role_policy.sql` | RPC admin role policy enforcement |
| 00004 | `00004_lab_assets_storage.sql` | lab-assets Storage bucket + policies |
| 00005 | `00005_add_patient_age_fields.sql` | Add age_years / age_months / age_days fields to patients |
| 00006 | `00006_add_payments_and_expenses.sql` | Add payments (other_payments) and expenses tables |
| 00007 | `00007_create_result_notifications.sql` | Create result_notifications table |
| 00008 | `00008_add_receptionist_viewer_roles.sql` | Add receptionist and viewer roles to user_role enum |
| 00009 | `00009_backup_system.sql` | Backup system: backup_history table |
| 00010 | `00010_google_drive_tokens.sql` | Google Drive tokens table |
| 00011 | `00011_create_technician_signatures.sql` | Technician signatures table + lab-assets bucket update |
| 00012 | `00012_create_report_archive.sql` | Report archive table |
| 00013 | `00013_create_wallpaper_settings.sql` | Wallpaper settings table |
| 00014 | `00014_create_patient_notifications.sql` | Patient notifications table |
| 00015 | `00015_notification_settings_and_templates.sql` | Notification settings and templates |
| 00016 | `00016_create_expense_categories.sql` | Expense categories table |
| 00017 | `00017_create_offline_sync_logs.sql` | Offline sync logs table |
| 00018 | `00018_create_staff_table.sql` | Staff table |
| 00019 | `00019_create_branches_module.sql` | Branches module: branches table, branch_id columns, RLS updates |
| 00020 | `00020_create_lab_settings_table.sql` | Lab settings table (per-branch logo/name/motto/contact) |
| 00021 | `00021_add_medicine_dispensing_tables.sql` | Medicine dispensing tables: medicine_records, patient_injections, injection_doses |
| 00022 | `00022_upgrade_medicine_mar_schema.sql` | Upgrade medicine MAR schema |
| 00023 | `00023_add_patient_phone_to_medicine_records.sql` | Add patient_phone to medicine_records |
| 00024 | `00024_medicine_records_walkin_support.sql` | Medicine records walk-in support |
| 00025 | `00025_add_branch_admin_role.sql` | Add branch_admin role |
| 00026 | `00026_add_branch_admin_to_user_role_enum.sql` | Add branch_admin to user_role enum |
| 00027 | `00027_create_default_branch_admin_imanilakiza.sql` | Create default MAIN branch and seed default branch_admin user |
| 00028 | `00028_backfill_null_branch_ids_to_main.sql` | Backfill NULL branch_ids to MAIN branch for all tables |
| 00029 | `00029_create_drug_sales_tables.sql` | Drug sales tables: drug_sales, drug_sale_items |
| 00030 | `00030_create_treatment_payments_and_debts.sql` | Treatment payments + debt management: treatment_payments, patient_debts, debt_payments |
| 00031 | `00031_treatment_medicine_injection_schema.sql` | Treatment medicine + injection schema extension |
| 00032 | `00032_extend_injection_monitoring.sql` | Extend injection monitoring fields |
| 00033 | `00033_add_injection_scheduling_fields.sql` | Add injection scheduling fields (scheduled_date, scheduled_time, scheduled_datetime) |
| 00034 | `00034_create_inventory_tables.sql` | Inventory tables: inventory_items, stock_movements |
| 00035 | `00035_add_discount_fields_to_inventory_items.sql` | Add discount fields to inventory_items |
| 00036 | `00036_add_pieces_per_unit_to_inventory.sql` | Add pieces_per_unit to inventory_items |
| 00037 | `00037_create_test_consumption_rules.sql` | Test consumption rules table |
| 00038 | `00038_fix_inventory_fk_to_profiles.sql` | Fix inventory FK to profiles |
| 00039 | `00039_allow_authenticated_read_profiles_for_joins.sql` | Allow authenticated read on profiles for JOIN queries |
| 00040 | `00040_add_auto_created_to_consumption_rules.sql` | Add auto_created flag to consumption_rules |
| 00041 | `00041_backfill_consumption_rules_for_existing_tests.sql` | Backfill consumption_rules for existing test types |

## Tables Created

| Table | Purpose |
|---|---|
| `backup_history` | Backup operation log |
| `bills` | Lab test bills (invoice per visit) |
| `branches` | Branch locations |
| `debt_payments` | Payments against patient debts |
| `drug_sale_items` | Line items for drug/pharmacy sales |
| `drug_sales` | Pharmacy / drug sale transactions |
| `expense_categories` | Expense category lookup |
| `expenses` | Operational expenses |
| `google_drive_tokens` | OAuth2 tokens for Google Drive backup |
| `injection_doses` | Individual injection dose records |
| `inventory_items` | Reagents, supplies, medicines stock |
| `lab_settings` | Per-branch lab configuration (logo, name, motto) |
| `medicine_records` | Dispensed medicine MAR records |
| `offline_sync_logs` | Offline write queue and sync status |
| `other_payments` | Miscellaneous income (walk-in, pharmacy) |
| `patient_debts` | Outstanding patient balances |
| `patient_injections` | Injection course tracking per patient |
| `patient_notifications` | SMS/WhatsApp notification log |
| `patients` | Patient demographics |
| `profiles` | User accounts (synced from auth.users) |
| `report_archive` | Archived PDF reports |
| `result_notifications` | Lab result notification queue |
| `staff` | Staff directory |
| `stock_movements` | Inventory stock movement ledger |
| `technician_signatures` | Digital signature images |
| `test_consumption_rules` | Inventory auto-deduct rules per test |
| `test_orders` | Individual test requests per patient/bill |
| `test_types` | Test catalog with prices |
| `treatment_medicines` | Medicines linked to a treatment payment |
| `treatment_payments` | Clinic treatment / consultation payments |
| `wallpaper_settings` | Per-screen background image settings |
