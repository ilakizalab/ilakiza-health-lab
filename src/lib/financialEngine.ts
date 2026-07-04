/**
 * financialEngine.ts — Single source of truth for all financial calculations.
 *
 * Revenue sources:
 *   1. Lab Tests        — bills table (payment_status = 'paid')
 *   2. Treatments       — treatment_payments table (amount_paid > 0)
 *   3. Drug Sales       — other_payments where service_type matches drug/medicine
 *   4. Debt Recovered   — other_payments where service_type matches debt/deni/dept
 *   5. Other Payments   — all remaining non-treatment-linked other_payments
 *
 * Net Profit = Total Revenue − Expenses
 * Total Revenue = labTests + treatments + drugSales + debtRecovered + otherPayments
 *
 * ALL pages (Dashboard, MonthlyFinancialPage, RevenueAuditPage, DailyReports)
 * must call these functions so the same period always produces identical numbers.
 *
 * Double-counting prevention:
 *   treatment_payments.other_payment_id is a FK to other_payments.id.
 *   Any other_payment row referenced by a treatment_payment is EXCLUDED from
 *   the other_payments bucket (it is already counted in treatments).
 *   This FK-based dedup works regardless of free-text service_type values.
 */

import { supabase } from '@/db/supabase';

export interface PeriodFinancials {
  labTests: number;        // bills (payment_status='paid')
  treatments: number;      // treatment_payments.amount_paid
  drugSales: number;       // other_payments — drug/medicine/pharmacy service types
  debtRecovered: number;   // other_payments — debt-repayment service types
  otherPayments: number;   // other_payments — all other non-treatment-linked entries
  medicineSales: number;   // alias for drugSales — kept for backward compat
  totalRevenue: number;    // sum of all five sources above
  expenses: number;
  profit: number;
}

export interface ReconciliationResult {
  componentSum: number;
  displayedRevenue: number;
  mismatch: boolean;
  delta: number;
}

/** Granular source labels used in Revenue Audit */
export type AuditSourceLabel =
  | 'Lab Test'
  | 'Treatment'
  | 'Drug Sale'
  | 'Debt Recovery'
  | 'Injection'
  | 'Consultation / Procedure'
  | 'Other Payment';

/** A single enriched audit transaction row */
export interface AuditRow {
  id: string;
  date: string;
  source: AuditSourceLabel;
  description: string;
  amount: number;
  branch_id: string | null;
}

export interface AuditExpenseRow {
  id: string;
  amount: number;
  expense_date: string;
  category: string;
  description: string | null;
  branch_id: string | null;
}

/** Legacy row shapes — kept for FinancialDebugPanel compat */
export interface AuditBillRow {
  id: string;
  total_amount: number;
  payment_status: string;
  created_at: string;
  branch_id: string | null;
}
export interface AuditPaymentRow {
  id: string;
  amount: number;
  payment_date: string;
  description: string | null;
  branch_id: string | null;
}

export interface AuditReport {
  rows:          AuditRow[];      // all transactions, newest-first
  expenses:      AuditExpenseRow[];
  // subtotals per source
  labTests:      number;
  treatments:    number;
  drugSales:     number;
  debtRecovered: number;
  otherPayments: number;
  totalRevenue:  number;
  totalExpenses: number;
  profit:        number;
  dateFrom:      string;
  dateTo:        string;
  // legacy compat for FinancialDebugPanel
  bills:         AuditBillRow[];
  payments:      AuditPaymentRow[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Tanzania timezone — UTC+3, no DST.
 * Used as the single canonical timezone for ALL date calculations.
 */
export const TZ = 'Africa/Dar_es_Salaam';

/** Format a Date object as 'YYYY-MM-DD' in Tanzania local time. */
function _tzDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

/** Strip time from an ISO datetime string → 'YYYY-MM-DD' */
export function dateOf(s: string): string {
  return s.slice(0, 10);
}

/** First day of the given month: 'YYYY-MM-01' */
export function monthStart(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

/** Last day of the given month: 'YYYY-MM-DD' */
export function monthEnd(year: number, month: number): string {
  const last = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

/**
 * Today as 'YYYY-MM-DD' in Africa/Dar_es_Salaam (UTC+3).
 * Use this everywhere instead of new Date().toISOString().split('T')[0]
 * which returns UTC date and breaks at midnight in EAT.
 */
export function today(): string {
  return _tzDate(new Date());
}

/**
 * Yesterday as 'YYYY-MM-DD' in Africa/Dar_es_Salaam.
 * Derives from today() EAT string to avoid UTC-day-arithmetic bug
 * that gives the wrong date between 21:00–00:00 UTC (= midnight EAT).
 */
export function yesterday(): string {
  const t = today(); // already correct EAT date
  const [y, m, day] = t.split('-').map(Number);
  // Build noon-EAT of today then subtract 24 h — safe with fixed UTC+3 (no DST)
  const noon = new Date(`${y}-${String(m).padStart(2,'0')}-${String(day).padStart(2,'0')}T12:00:00+03:00`);
  noon.setDate(noon.getDate() - 1);
  return _tzDate(noon);
}

/**
 * Start-of-day boundary for bills (timestamptz column).
 * Returns ISO string with +03:00 so PostgreSQL interprets it in Tanzania time.
 */
export function tzDayStart(date: string): string {
  return `${date}T00:00:00+03:00`;
}

/**
 * End-of-day boundary for bills (timestamptz column).
 * Returns ISO string with +03:00.
 */
export function tzDayEnd(date: string): string {
  return `${date}T23:59:59+03:00`;
}

/** Format a timestamptz string as 'YYYY-MM-DD' in Tanzania local time (for grouping). */
export function tzLocalDate(ts: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ts));
}

/** First day of the current calendar month in Tanzania time. */
export function currentMonthStart(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).formatToParts(new Date());
  const y = parts.find(p => p.type === 'year')!.value;
  const m = parts.find(p => p.type === 'month')!.value;
  return `${y}-${m}-01`;
}

/** Last day of the current calendar month in Tanzania time. */
export function currentMonthEnd(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).formatToParts(new Date());
  const y = Number(parts.find(p => p.type === 'year')!.value);
  const m = Number(parts.find(p => p.type === 'month')!.value);
  return monthEnd(y, m);
}

/**
 * First day of the rolling 7-day window (6 days ago) in Tanzania time.
 * Derives from today() EAT string to avoid UTC-day-arithmetic bug
 * that gives the wrong date between 21:00–00:00 UTC (= midnight EAT).
 */
export function currentWeekStart(): string {
  const t = today();
  const [y, m, day] = t.split('-').map(Number);
  const noon = new Date(`${y}-${String(m).padStart(2,'0')}-${String(day).padStart(2,'0')}T12:00:00+03:00`);
  noon.setDate(noon.getDate() - 6);
  return _tzDate(noon);
}

/**
 * Monday of the current calendar week in Tanzania time.
 * Used for the "This Week" KPI card on the dashboard.
 */
export function currentCalWeekStart(): string {
  const d = new Date();
  const tzDateStr = _tzDate(d);
  // Reconstruct date at noon TZ so getDay() is correct for Tanzania
  const tzNoon = new Date(`${tzDateStr}T12:00:00+03:00`);
  const day = tzNoon.getDay(); // 0=Sun,1=Mon,...,6=Sat
  const diff = day === 0 ? -6 : 1 - day; // roll back to Monday
  const mon = new Date(tzNoon);
  mon.setDate(tzNoon.getDate() + diff);
  return _tzDate(mon);
}

/** First day of the current year in Tanzania time. */
export function currentYearStart(): string {
  return `${new Date().toLocaleString('en-US', { timeZone: TZ, year: 'numeric' })}-01-01`;
}

/** Last day of the current year in Tanzania time. */
export function currentYearEnd(): string {
  return `${new Date().toLocaleString('en-US', { timeZone: TZ, year: 'numeric' })}-12-31`;
}

// ── Service-type classifier ───────────────────────────────────────────────────

/**
 * Classify an other_payments.service_type string into one of the canonical
 * AuditSourceLabel values.
 *
 * Rules are deliberately broad to handle free-text Swahili/English entries
 * seen in production:  "Deni", "Dept pd.", "Walk-in | Ceftriaxone injection",
 * "Procedure Abtn", "Ufuatiliaji wa mgonjwa", "Drug Sale", etc.
 */
export function classifyServiceType(serviceType: string | null): AuditSourceLabel {
  if (!serviceType) return 'Other Payment';
  const s = serviceType.toLowerCase().trim();

  // Drug / Pharmacy / Medicine
  if (s.includes('drug') || s.includes('medicine') || s.includes('pharmacy') ||
      s.includes('dawa') || s.includes('madawa'))
    return 'Drug Sale';

  // Debt recovery — Swahili "deni" = debt; "dept" is common staff abbreviation
  if (s.startsWith('deni') || s.startsWith('dept') || s.startsWith('debt') ||
      s === 'den' || s.startsWith('den ') || s.includes('madeni') ||
      s.includes('dept ') || s.includes('deni '))
    return 'Debt Recovery';

  // Injection
  if (s.includes('inject') || s.includes('sindano') || s.includes('ceftriaxone') ||
      s.includes('iv ') || s.includes('im ') || s.includes('drip'))
    return 'Injection';

  // Consultation / Procedure (clinical services that are not drug/debt/injection)
  if (s.includes('consult') || s.includes('procedure') || s.includes('proced') ||
      s.includes('follow') || s.includes('ufuatiliaji') || s.includes('dental') ||
      s.includes('medical') || s.includes('evacuation') || s.includes('tohara') ||
      s.includes('tohars') || s.includes('surgery') || s.includes('operation') ||
      s.includes('abtn') || s.includes('kutoa') || s.includes('harage') ||
      s.includes('dressing') || s.includes('suture') || s.includes('removal'))
    return 'Consultation / Procedure';

  return 'Other Payment';
}

// ── Core engine ───────────────────────────────────────────────────────────────

/**
 * Fetch all financial totals for a given date range and optional branch.
 *
 * Revenue sources and date semantics:
 *   - Lab Tests       : bills.created_at (timestamptz) filtered with ±03:00 TZ offset
 *   - Treatments      : treatment_payments.payment_date (DATE column)
 *   - Drug Sales      : other_payments classified as drug/medicine
 *   - Debt Recovered  : other_payments classified as debt repayment
 *   - Other Payments  : remaining non-treatment-linked other_payments
 *
 * Double-counting prevention:
 *   treatment_payments.other_payment_id is a FK to other_payments.id.
 *   Any other_payment row referenced by a treatment_payment is EXCLUDED from
 *   all other_payments buckets — it is already counted in treatments.
 *   This FK-based dedup works regardless of free-text service_type values.
 */
export async function fetchPeriodFinancials(
  dateFrom: string,
  dateTo: string,
  branchId: string | null,
): Promise<PeriodFinancials> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const br = (q: any) => (branchId ? q.eq('branch_id', branchId) : q);

  const [{ data: billRows }, { data: treatRows }, { data: payRows }, { data: expRows }] = await Promise.all([
    // Lab Tests — paid bills; created_at is timestamptz, use +03:00 boundaries
    br(supabase.from('bills').select('total_amount')
      .eq('payment_status', 'paid')
      .gte('created_at', tzDayStart(dateFrom))
      .lte('created_at', tzDayEnd(dateTo))),

    // Treatments — select other_payment_id for FK-based dedup
    br(supabase.from('treatment_payments').select('amount_paid, other_payment_id')
      .gt('amount_paid', 0)
      .gte('payment_date', dateFrom)
      .lte('payment_date', dateTo)),

    // Other Payments — fetch service_type so we can sub-categorise
    br(supabase.from('other_payments').select('id, amount, service_type')
      .gte('payment_date', dateFrom)
      .lte('payment_date', dateTo)),

    // Expenses
    br(supabase.from('expenses').select('amount')
      .gte('expense_date', dateFrom)
      .lte('expense_date', dateTo)),
  ]);

  const labTests   = (billRows  ?? []).reduce((s: number, r: { total_amount: number }) => s + Number(r.total_amount ?? 0), 0);
  const treatments = (treatRows ?? []).reduce((s: number, r: { amount_paid: number })  => s + Number(r.amount_paid  ?? 0), 0);

  // Build set of other_payment IDs already captured through treatment_payments
  const linkedOpIds = new Set(
    (treatRows ?? [])
      .map((r: { other_payment_id: string | null }) => r.other_payment_id)
      .filter(Boolean) as string[],
  );

  // Classify each non-linked other_payment into the correct bucket
  let drugSales = 0, debtRecovered = 0, otherPayments = 0;
  for (const r of (payRows ?? []) as { id: string; amount: number; service_type: string | null }[]) {
    if (linkedOpIds.has(r.id)) continue;            // already in treatments
    const amt = Number(r.amount ?? 0);
    const label = classifyServiceType(r.service_type);
    if (label === 'Drug Sale')    drugSales    += amt;
    else if (label === 'Debt Recovery') debtRecovered += amt;
    else                           otherPayments += amt;
  }

  const medicineSales = drugSales; // backward-compat alias
  const totalRevenue  = labTests + treatments + drugSales + debtRecovered + otherPayments;
  const expenses      = (expRows ?? []).reduce((s: number, r: { amount: number }) => s + Number(r.amount ?? 0), 0);

  return { labTests, treatments, drugSales, debtRecovered, otherPayments, medicineSales, totalRevenue, expenses, profit: totalRevenue - expenses };
}

/**
 * Fetch all individual revenue transactions for a period — used by
 * RevenueAuditPage and FinancialDebugPanel.
 * Returns every transaction enriched with a granular AuditSourceLabel so
 * the admin can inspect line-by-line and see subtotals per source.
 */
export async function fetchAuditReport(
  dateFrom: string,
  dateTo: string,
  branchId: string | null,
): Promise<AuditReport> {
  /**
   * Financial totals (labTests, treatments, drugSales, debtRecovered,
   * otherPayments, totalRevenue, expenses, profit) are sourced exclusively
   * from fetchPeriodFinancials — the single source of truth used by Dashboard
   * and all KPI cards.  This guarantees that "Profit Calculation Summary"
   * in FinancialDebugPanel and every other consumer of AuditReport always
   * shows numbers identical to the Dashboard, with no possible divergence.
   *
   * The raw audit rows are fetched separately for the line-by-line
   * transaction table displayed in FinancialDebugPanel / RevenueAuditPage.
   */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const br = (q: any) => (branchId ? q.eq('branch_id', branchId) : q);

  // Run the authoritative period financials alongside the audit row queries
  const [
    periodFin,
    { data: billRows },
    { data: treatRows },
    { data: payRows },
    { data: expRows },
  ] = await Promise.all([
    // ── Single source of truth for all financial totals ──────────────
    fetchPeriodFinancials(dateFrom, dateTo, branchId),

    // ── Raw rows — used only for the audit transaction table ─────────
    br(supabase.from('bills')
      .select('id, total_amount, payment_status, created_at, branch_id')
      .eq('payment_status', 'paid')
      .gte('created_at', tzDayStart(dateFrom))
      .lte('created_at', tzDayEnd(dateTo))
      .order('created_at', { ascending: false })),

    br(supabase.from('treatment_payments')
      .select('id, patient_name, service_type, amount_paid, payment_date, other_payment_id, branch_id')
      .gt('amount_paid', 0)
      .gte('payment_date', dateFrom)
      .lte('payment_date', dateTo)
      .order('payment_date', { ascending: false })),

    br(supabase.from('other_payments')
      .select('id, amount, payment_date, description, payer_name, service_type, branch_id')
      .gte('payment_date', dateFrom)
      .lte('payment_date', dateTo)
      .order('payment_date', { ascending: false })),

    br(supabase.from('expenses')
      .select('id, amount, expense_date, category, description, branch_id')
      .gte('expense_date', dateFrom)
      .lte('expense_date', dateTo)
      .order('expense_date', { ascending: false })),
  ]);

  // Build dedup set (needed for the rows table and legacy payments array)
  const linkedOpIds = new Set(
    (treatRows ?? [])
      .map((r: { other_payment_id: string | null }) => r.other_payment_id)
      .filter(Boolean) as string[],
  );

  // ── Assemble audit rows (display only — NOT used for financial totals) ──
  const rows: AuditRow[] = [];

  for (const b of (billRows ?? []) as { id: string; total_amount: number; created_at: string; branch_id: string | null }[]) {
    rows.push({
      id:          b.id,
      date:        b.created_at.slice(0, 10),
      source:      'Lab Test',
      description: `Lab Bill #${b.id.slice(0, 8).toUpperCase()}`,
      amount:      Number(b.total_amount ?? 0),
      branch_id:   b.branch_id,
    });
  }

  for (const t of (treatRows ?? []) as { id: string; patient_name: string; service_type: string | null; amount_paid: number; payment_date: string; branch_id: string | null }[]) {
    rows.push({
      id:          t.id,
      date:        t.payment_date,
      source:      'Treatment',
      description: `${t.patient_name ?? ''}${t.service_type ? ` — ${t.service_type}` : ''}`.trim(),
      amount:      Number(t.amount_paid ?? 0),
      branch_id:   t.branch_id,
    });
  }

  for (const p of (payRows ?? []) as { id: string; amount: number; payment_date: string; description: string | null; payer_name: string | null; service_type: string | null; branch_id: string | null }[]) {
    if (linkedOpIds.has(p.id)) continue;
    const source = classifyServiceType(p.service_type);
    rows.push({
      id:          p.id,
      date:        p.payment_date,
      source,
      description: p.description ?? p.payer_name ?? p.service_type ?? 'Payment',
      amount:      Number(p.amount ?? 0),
      branch_id:   p.branch_id,
    });
  }

  rows.sort((a, b) => b.date.localeCompare(a.date));

  const expenses = (expRows ?? []) as AuditExpenseRow[];

  // ── Financial totals — always from fetchPeriodFinancials (matches Dashboard) ──
  const {
    labTests, treatments, drugSales, debtRecovered, otherPayments,
    totalRevenue, expenses: totalExpenses, profit,
  } = periodFin;

  // Legacy compat arrays for FinancialDebugPanel raw-row display
  const bills: AuditBillRow[] = (billRows ?? []).map((b: { id: string; total_amount: number; payment_status: string; created_at: string; branch_id: string | null }) => b);
  const payments: AuditPaymentRow[] = (payRows ?? [])
    .filter((p: { id: string }) => !linkedOpIds.has(p.id))
    .map((p: { id: string; amount: number; payment_date: string; description: string | null; branch_id: string | null }) => ({
      id: p.id, amount: p.amount, payment_date: p.payment_date, description: p.description, branch_id: p.branch_id,
    }));

  return {
    rows, expenses, bills, payments,
    labTests, treatments, drugSales, debtRecovered, otherPayments,
    totalRevenue, totalExpenses,
    profit,
    dateFrom, dateTo,
  };
}

/**
 * Fetch a full year broken down into 12 months.
 * Returns an array of 12 PeriodFinancials, index 0 = January, 11 = December.
 */
export async function fetchYearlyBreakdown(
  year: number,
  branchId: string | null,
): Promise<PeriodFinancials[]> {
  const results: PeriodFinancials[] = [];
  // Parallel: all 12 months at once
  const promises = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    return fetchPeriodFinancials(monthStart(year, m), monthEnd(year, m), branchId);
  });
  const resolved = await Promise.all(promises);
  results.push(...resolved);
  return results;
}

/**
 * Reconciliation check.
 * Verifies that the sum of individual components equals totalRevenue.
 * A mismatch of more than 1 TZS indicates a calculation bug.
 */
export function reconcile(pf: PeriodFinancials): ReconciliationResult {
  const componentSum = pf.labTests + pf.treatments + pf.drugSales + pf.debtRecovered + pf.otherPayments;
  const delta = Math.abs(componentSum - pf.totalRevenue);
  return {
    componentSum,
    displayedRevenue: pf.totalRevenue,
    mismatch: delta > 1,
    delta,
  };
}
