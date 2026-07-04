/**
 * System role hierarchy:
 *   admin        → Super Admin  — full access, all branches, all system config
 *   branch_admin → Branch Admin — full branch operations + financials, locked to assigned branch
 *   technician   → Lab Staff    — patients + results only, locked to assigned branch
 *   receptionist → Receptionist — patients + billing/payments, locked to assigned branch
 *   viewer       → Viewer       — read-only, locked to assigned branch
 */
export type UserRole = 'admin' | 'branch_admin' | 'technician' | 'receptionist' | 'viewer';

export interface Profile {
  id: string;
  username: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  created_at: string;
  branch_id: string | null;
}

export interface Patient {
  id: string;
  patient_id: string;
  full_name: string;
  phone: string | null;
  date_of_birth: string | null;
  age_value: number | null;
  age_unit: 'Years' | 'Months' | 'Days';
  gender: 'male' | 'female' | 'other' | null;
  address: string | null;
  created_by: string | null;
  created_at: string;
  branch_id: string | null;
}

export interface TestType {
  id: string;
  name: string;
  category: string | null;
  price: number;
  unit: string | null;
  reference_range: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Bill {
  id: string;
  bill_number: string;
  patient_id: string;
  total_amount: number;
  payment_status: 'paid' | 'pending' | 'cancelled';
  notes: string | null;
  created_by: string | null;
  created_at: string;
  branch_id: string | null;
  patient?: Patient;
}

export interface TestOrder {
  id: string;
  patient_id: string;
  bill_id: string | null;
  test_type_id: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  ordered_price: number;
  ordered_by: string | null;
  ordered_at: string;
  result_value: string | null;
  result_notes: string | null;
  result_entered_by: string | null;
  result_entered_at: string | null;
  test_type?: TestType;
  patient?: Patient;
  bill?: Bill;
}

/** Other (non-lab) payment records */
export interface OtherPayment {
  id: string;
  payer_name: string;
  service_type: string;
  amount: number;
  payment_date: string;   // ISO date string YYYY-MM-DD
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  branch_id: string | null;
}

/** Medicine dispensing record */
export interface MedicineRecord {
  id: string;
  /** null for walk-in patients */
  patient_id: string | null;
  patient_type: 'registered' | 'walk_in';
  patient_phone: string | null;
  branch_id: string | null;
  payment_id: string | null;
  medicine_name: string;
  quantity_issued: number;
  route: 'Oral' | 'IM Injection' | 'IV Injection' | 'IV Infusion' | 'SC Injection' | 'Other';
  frequency: 'OD' | 'BD' | 'TDS' | 'QID' | 'Custom';
  custom_freq: string | null;
  duration: number;
  start_date: string;
  status: 'in_progress' | 'completed';
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** Walk-in patient fields — only set when patient_type === 'walk_in' */
  walkin_name:    string | null;
  walkin_phone:   string | null;
  walkin_sex:     string | null;
  walkin_age:     string | null;
  walkin_address: string | null;
}

export interface MedicineDose {
  id: string;
  record_id: string;
  dose_number: number;
  scheduled_at: string;
  status: 'pending' | 'given' | 'missed';
  given_at: string | null;
  given_by: string | null;
  notes: string | null;
  branch_id: string | null;
  created_at: string;
}

/** Expense records */
export interface Expense {
  id: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;   // ISO date string YYYY-MM-DD
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  branch_id: string | null;
}

/** Result notification — created when a technician saves a test result */
export interface ResultNotification {
  id: string;
  test_order_id: string | null;
  patient_id: string;
  patient_name: string;
  patient_ref: string;
  test_name: string;
  result_value: string;
  result_notes: string | null;
  result_unit: string | null;
  result_ref_range: string | null;
  entered_by_name: string | null;
  is_read: boolean;
  read_by: string | null;
  read_at: string | null;
  created_at: string;
}

export interface DashboardStats {
  totalPatients: number;
  todayPatients: number;
  pendingResults: number;
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  completedTests: number;
  totalTests: number;
}

/** Finance summary used by dashboard charts */
export interface FinanceSummary {
  month: string;        // e.g. "Jun 2026"
  revenue: number;
  expenses: number;
  profit: number;
}

// ── Analytics / Reports ────────────────────────────────────────────────

export interface AnalyticsSummary {
  totalPatients: number;
  totalTests: number;
  completedResults: number;
  totalRevenue: number;      // admin only
  totalExpenses: number;     // admin only
  netProfit: number;         // admin only
}

export interface TopTest {
  name: string;
  count: number;
}

export interface PatientRegisterRow {
  /* S/N is computed at render time (index + 1) */
  patientName: string;
  sex: string;
  age: string;
  address: string;
  patientId: string;      // formatted ID, e.g. ILZ-001
  dateTested: string;
  testName: string;
  result: string;
  referenceRange: string;
  amountCharged: number;
  paymentStatus: string;  // 'Paid' | 'Pending' | 'Cancelled' | '—'
  technician: string;
  /* legacy – kept for backward compat with old register tab */
  phone: string;
  /** true when this row comes from an actual test order; false for registered-only patients */
  hasTest: boolean;
}

export interface AnalyticsReport {
  summary: AnalyticsSummary;
  patients: { id: string; name: string; patient_id: string; date: string }[];
  topTests: TopTest[];
  registerRows: PatientRegisterRow[];
}

export type NotificationType     = 'sms' | 'whatsapp';
export type NotificationStatus   = 'pending' | 'sent' | 'delivered' | 'failed';

export interface PatientNotification {
  id:              string;
  patient_id:      string;
  order_id:        string | null;
  type:            NotificationType;
  phone:           string;
  message:         string;
  has_attachment:  boolean;
  delivery_status: NotificationStatus;
  error_message:   string | null;
  sent_by:         string | null;
  sent_at:         string;
  created_at:      string;
  /** Joined */
  patient?:        Pick<Patient, 'full_name' | 'patient_id'> | null;
}

export interface ReportArchiveRecord {
  id: string;
  report_type: string;
  report_label: string;
  date_from: string;
  date_to: string;
  generated_by: string | null;
  generated_by_name: string | null;
  row_count: number;
  file_name: string;
  file_format: string;
  file_size: number;
  storage_path: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  manager_name: string | null;
  status: 'active' | 'inactive';
  is_main: boolean;
  created_at: string;
  updated_at: string;
}

export type PaymentStatus = 'fully_paid' | 'partial_payment' | 'no_debt';
export type DebtStatus    = 'outstanding' | 'partial' | 'settled';
export type MedicineFrequency  = 'OD' | 'BD' | 'TDS' | 'QID' | 'Weekly' | 'Monthly';
export type MedicineRoute      = 'Oral' | 'IV' | 'IM' | 'SC' | 'Topical';
export type InjectionRoute     = 'IV' | 'IM' | 'SC' | 'ID' | 'Oral';
export type InjectionFrequency = 'OD' | 'BD' | 'TDS' | 'QID' | 'Weekly' | 'Monthly';

/** Doses-per-day map for auto-calculation of total doses */
export const INJECTION_FREQ_DOSES_PER_DAY: Record<InjectionFrequency, number> = {
  OD: 1, BD: 2, TDS: 3, QID: 4, Weekly: 1 / 7, Monthly: 1 / 30,
};

/** Hours between doses for auto-scheduling */
export const INJECTION_FREQ_INTERVAL_HOURS: Record<InjectionFrequency, number> = {
  OD: 24, BD: 12, TDS: 8, QID: 6, Weekly: 168, Monthly: 720,
};

/**
 * Given the first dose ISO datetime string + frequency, returns the
 * ISO datetime string for dose N (1-indexed).
 */
export function calcDoseScheduledAt(
  firstDoseDatetime: string,
  frequency: InjectionFrequency,
  doseNumber: number,          // 1-indexed (dose 1 = firstDoseDatetime)
): Date {
  const intervalMs = INJECTION_FREQ_INTERVAL_HOURS[frequency] * 3_600_000;
  return new Date(new Date(firstDoseDatetime).getTime() + (doseNumber - 1) * intervalMs);
}

/** Format a Date as YYYY-MM-DD */
export function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Format a Date as HH:MM (24-hour) */
export function toTimeStr(d: Date): string {
  return d.toISOString().slice(11, 16);
}

/** Returns "X hours Y minutes" countdown string from now to targetDatetime */
export function countdownLabel(targetISO: string): string {
  const diffMs = new Date(targetISO).getTime() - Date.now();
  if (diffMs <= 0) return 'Now';
  const totalMins = Math.floor(diffMs / 60_000);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} hr`;
  return `${h} hr ${m} min`;
}

export interface TreatmentMedicine {
  id?: string;
  treatment_payment_id?: string;
  medicine_name:  string;
  quantity:       number;
  dose_per_time:  string;
  frequency:      MedicineFrequency | '';
  duration_days:  number | '';
  total_doses:    number | '';
  route:          MedicineRoute | '';
}

export type InjectionStatus = 'in_progress' | 'completed';

/** Individual dose record — one row per scheduled dose */
export interface InjectionDose {
  id?:                   string;
  patient_injection_id?: string;
  dose_number:           number;
  completed:             boolean;
  date_given?:           string | null;
  time_given?:           string | null;
  technician_name?:      string | null;
  notes?:                string | null;
  branch_id?:            string | null;
  // Auto-scheduling fields
  scheduled_date?:       string | null;   // YYYY-MM-DD
  scheduled_time?:       string | null;   // HH:MM
  scheduled_datetime?:   string | null;   // ISO 8601 — used for countdown + alerts
  created_at?:           string;
  updated_at?:           string;
}

export interface PatientInjection {
  id?: string;
  treatment_payment_id?: string;
  patient_id?:          string | null;
  patient_name:         string;
  patient_phone?:       string;
  branch_id?:           string | null;
  injection_name:       string;
  strength?:            string;                // e.g. "500mg", "2ml"
  route?:               InjectionRoute | '';
  frequency?:           InjectionFrequency | '';
  total_treatment_days?: number | '';
  total_prescribed:     number;                // total doses required
  injections_given:     number;                // doses given so far
  remaining_injections?: number;               // generated column
  next_injection_date:  string;                // next dose date (auto from schedule)
  next_dose_time?:      string;                // next dose time HH:MM (auto from schedule)
  completed:            boolean;
  notes?:               string;
  // First dose anchor for auto-scheduling
  first_dose_date?:     string | null;         // YYYY-MM-DD
  first_dose_time?:     string | null;         // HH:MM
  first_dose_datetime?: string | null;         // ISO — reference point for all dose schedules
  created_at?:          string;
  updated_at?:          string;
  // populated by join
  injection_doses?:     InjectionDose[];
}

export interface TreatmentPayment {
  id: string;
  payment_date:    string;
  patient_id:      string | null;
  patient_name:    string;
  patient_ref_id:  string | null;
  patient_phone:   string | null;
  service_type:    string;
  diagnosis:       string | null;
  treatment_given: string | null;
  clinical_notes:  string | null;
  /** @deprecated kept for backward compat; no longer written */
  lab_tests:       string;
  /** @deprecated kept for backward compat; no longer written */
  medicines:       string;
  total_cost:      number;
  amount_paid:     number;
  balance:         number;
  payment_status:  PaymentStatus;
  notes:           string | null;
  branch_id:       string | null;
  created_by:      string | null;
  other_payment_id: string | null;
  created_at:      string;
  updated_at:      string;
  // populated by join queries
  treatment_medicines?: TreatmentMedicine[];
  patient_injections?:  PatientInjection[];
}

export interface PatientDebt {
  id: string;
  treatment_payment_id: string;
  patient_id: string | null;
  patient_name: string;
  patient_ref_id: string | null;
  original_balance: number;
  amount_cleared: number;
  remaining_balance: number;
  status: DebtStatus;
  branch_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DebtPayment {
  id: string;
  debt_id: string;
  amount: number;
  payment_date: string;
  notes: string | null;
  other_payment_id: string | null;
  created_by: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface DrugSaleItem {
  id: string;
  drug_sale_id: string;
  drug_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  created_at: string;
}

export interface DrugSale {
  id: string;
  sale_date: string;
  patient_id: string | null;
  patient_name: string;
  total_amount: number;
  notes: string | null;
  branch_id: string | null;
  created_by: string | null;
  payment_id: string | null;
  created_at: string;
  items?: DrugSaleItem[];
}

export interface Staff {
  id: string;
  full_name: string;
  registration_number: string | null;
  phone: string | null;
  email: string | null;
  role: string;
  status: string;
  license_number: string | null;
  department: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  user_id: string | null;
}
