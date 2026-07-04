import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWallpaperStyle } from '@/contexts/WallpaperContext';
import { useBranch } from '@/contexts/BranchContext';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid,
} from 'recharts';
import {
  Users, TestTube2, Receipt, ClipboardList, TrendingUp, TrendingDown,
  DollarSign, Activity, Wallet, RefreshCw, FileBarChart2, AlertTriangle,
  CalendarDays, CalendarRange, GitBranch, Stethoscope, Syringe, AlertOctagon, BadgeDollarSign,
  CheckCircle, Calendar, Zap, Package, Clock, PackageMinus, BarChart3,
  Printer, FileDown, Sheet, ChevronDown, ChevronUp,
} from 'lucide-react';
import { useInventoryAlerts } from '@/hooks/useInventoryAlerts';
import type { DashboardStats } from '@/types/types';
import MedicationWidget from '@/components/common/MedicationWidget';
import FinancialDebugPanel from '@/components/common/FinancialDebugPanel';
import RevenueDetailSheet from '@/components/payments/RevenueDetailSheet';
import {  canViewFinancials, canAccessBilling, canAccessPayments, canAccessExpenses,
  canAccessOrders, canAccessResults, canRegisterPatients, ROLE_LABELS, isAdmin,
  isAdminOrBranchAdmin, canCreateTreatmentPayment,
} from '@/lib/permissions';
import {
  today as engineToday, yesterday as engineYesterday,
  currentMonthStart, currentMonthEnd, currentWeekStart, currentCalWeekStart,
  monthStart, monthEnd,
  fetchPeriodFinancials,
  tzDayStart, tzDayEnd,
} from '@/lib/financialEngine';

// ── _addDays: kept locally (used only for initialising custom date range state) ──
function _addDays(s: string, n: number): string {
  const d = new Date(s + 'T00:00:00+03:00');
  d.setDate(d.getDate() + n);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).format(d);
}


// ── Daily-report export utilities ────────────────────────────────────────────
function _filterLabel(f: string, from: string, to: string): string {
  if (f === 'today')     return 'Today';
  if (f === 'yesterday') return 'Yesterday';
  if (f === 'thisWeek')  return 'This Week';
  if (f === 'thisMonth') return 'This Month';
  return `${from} – ${to}`;
}
function _fmtDate(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
function _num(n: number) { return Math.round(n).toLocaleString(); }

async function _exportDailyPDF(
  rows: DailyReportRow[],
  filter: string, from: string, to: string,
  labName: string, motto: string, logoUrl: string,
) {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  let y = 15;

  // ── Logo ──
  try {
    const resp = await fetch(logoUrl);
    const blob = await resp.blob();
    const b64  = await new Promise<string>(res => {
      const fr = new FileReader(); fr.onload = () => res(fr.result as string); fr.readAsDataURL(blob);
    });
    const logoSize = 18;
    doc.addImage(b64, 'JPEG', (pw - logoSize) / 2, y, logoSize, logoSize);
    y += logoSize + 3;
  } catch { y += 5; }

  // ── Header text ──
  doc.setFontSize(13); doc.setFont('helvetica', 'bold');
  doc.text(labName.toUpperCase(), pw / 2, y, { align: 'center' }); y += 5.5;
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(motto.toUpperCase(), pw / 2, y, { align: 'center' }); y += 5;

  // ── Divider ──
  doc.setDrawColor(100, 100, 100); doc.setLineWidth(0.4);
  doc.line(14, y, pw - 14, y); y += 5;

  // ── Report title ──
  doc.setFontSize(11); doc.setFont('helvetica', 'bold');
  doc.text('DAILY REVENUE REPORT', pw / 2, y, { align: 'center' }); y += 5;
  doc.setFontSize(8); doc.setFont('helvetica', 'normal');
  doc.text(`Period: ${_filterLabel(filter, from, to)}`, pw / 2, y, { align: 'center' }); y += 4;
  doc.text(`Generated: ${new Date().toLocaleString('en-GB')}`, pw / 2, y, { align: 'center' }); y += 6;

  // ── Table ──
  const totPat = rows.reduce((s,r)=>s+r.patients,0);
  const totTst = rows.reduce((s,r)=>s+r.tests,0);
  const totRev = rows.reduce((s,r)=>s+r.revenue,0);
  const totExp = rows.reduce((s,r)=>s+r.expenses,0);
  const totPro = rows.reduce((s,r)=>s+r.profit,0);

  autoTable(doc, {
    startY: y,
    head: [['Date','Pts','Tests','Lab Tests','Treatment','Medicine','Others','Revenue','Expenses','Net Profit']],
    body: rows.map(r => [
      _fmtDate(r.date),
      r.patients,
      r.tests,
      _num(r.labTests),
      _num(r.treatments),
      _num(r.medicine),
      _num(r.others),
      _num(r.revenue),
      _num(r.expenses),
      (r.profit < 0 ? '-' : '') + _num(Math.abs(r.profit)),
    ]),
    foot: [['TOTAL', totPat, totTst,
      _num(rows.reduce((s,r)=>s+r.labTests,0)),
      _num(rows.reduce((s,r)=>s+r.treatments,0)),
      _num(rows.reduce((s,r)=>s+r.medicine,0)),
      _num(rows.reduce((s,r)=>s+r.others,0)),
      _num(totRev), _num(totExp),
      (totPro<0?'-':'')+_num(Math.abs(totPro))]],
    styles: { fontSize: 7, cellPadding: 2 },
    headStyles: { fillColor: [30, 80, 160], textColor: 255, fontStyle: 'bold', halign: 'center' },
    footStyles: { fillColor: [230, 230, 230], textColor: 30, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'left' },
      1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' },
      4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' },
      7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' },
    },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    margin: { left: 14, right: 14 },
  });

  doc.save(`daily-revenue-report-${engineToday()}.pdf`);
}

function _exportDailyExcel(
  rows: DailyReportRow[],
  filter: string, from: string, to: string,
  labName: string, motto: string,
) {
  import('xlsx').then(XLSX => {
    const wb = XLSX.utils.book_new();
    const header = [
      [labName.toUpperCase()],
      [motto.toUpperCase()],
      ['DAILY REVENUE REPORT'],
      [`Period: ${_filterLabel(filter, from, to)}`],
      [`Generated: ${new Date().toLocaleString('en-GB')}`],
      [],
      ['Date','Patients','Tests','Lab Tests (TZS)','Treatment (TZS)','Medicine (TZS)','Others (TZS)','Revenue (TZS)','Expenses (TZS)','Net Profit (TZS)'],
      ...rows.map(r => [
        _fmtDate(r.date), r.patients, r.tests,
        Math.round(r.labTests), Math.round(r.treatments), Math.round(r.medicine), Math.round(r.others),
        Math.round(r.revenue), Math.round(r.expenses), Math.round(r.profit),
      ]),
      ['TOTAL',
        rows.reduce((s,r)=>s+r.patients,0),
        rows.reduce((s,r)=>s+r.tests,0),
        Math.round(rows.reduce((s,r)=>s+r.labTests,0)),
        Math.round(rows.reduce((s,r)=>s+r.treatments,0)),
        Math.round(rows.reduce((s,r)=>s+r.medicine,0)),
        Math.round(rows.reduce((s,r)=>s+r.others,0)),
        Math.round(rows.reduce((s,r)=>s+r.revenue,0)),
        Math.round(rows.reduce((s,r)=>s+r.expenses,0)),
        Math.round(rows.reduce((s,r)=>s+r.profit,0)),
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(header);
    ws['!cols'] = [{ wch: 18 },{ wch: 8 },{ wch: 8 },{ wch: 14 },{ wch: 14 },{ wch: 12 },{ wch: 12 },{ wch: 14 },{ wch: 14 },{ wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Daily Revenue');
    XLSX.writeFile(wb, `daily-revenue-report-${engineToday()}.xlsx`);
  });
}

function _printDailyReport(
  rows: DailyReportRow[],
  filter: string, from: string, to: string,
  labName: string, motto: string, logoUrl: string,
) {
  const totPat = rows.reduce((s,r)=>s+r.patients,0);
  const totTst = rows.reduce((s,r)=>s+r.tests,0);
  const totRev = rows.reduce((s,r)=>s+r.revenue,0);
  const totExp = rows.reduce((s,r)=>s+r.expenses,0);
  const totPro = rows.reduce((s,r)=>s+r.profit,0);
  const bodyRows = rows.map(r => `
    <tr>
      <td>${_fmtDate(r.date)}</td>
      <td class="r">${r.patients}</td>
      <td class="r">${r.tests}</td>
      <td class="r p">${_num(r.labTests)}</td>
      <td class="r b">${_num(r.treatments)}</td>
      <td class="r em">${_num(r.medicine)}</td>
      <td class="r v">${_num(r.others)}</td>
      <td class="r g">${_num(r.revenue)}</td>
      <td class="r e">${_num(r.expenses)}</td>
      <td class="r ${r.profit>=0?'g':'e'}">${r.profit<0?'-':''}${_num(Math.abs(r.profit))}</td>
    </tr>`).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
  <title>Daily Revenue Report</title>
  <style>
    @page{size:A4 landscape;margin:14mm 12mm}
    body{font-family:Arial,sans-serif;font-size:8.5pt;color:#111}
    .hdr{text-align:center;margin-bottom:8px}
    .hdr img{width:50px;height:50px;object-fit:contain;border-radius:50%;border:1px solid #ccc;display:block;margin:0 auto 5px}
    .hdr h1{font-size:12pt;font-weight:800;text-transform:uppercase;margin:2px 0}
    .hdr h2{font-size:8.5pt;font-weight:600;text-transform:uppercase;color:#555;margin:2px 0}
    .hdr h3{font-size:10pt;font-weight:700;text-transform:uppercase;margin:6px 0 2px}
    .hdr p{font-size:7.5pt;color:#444;margin:2px 0}
    hr{border:none;border-top:1px solid #888;margin:6px 0}
    table{width:100%;border-collapse:collapse;margin-top:4px;font-size:8pt}
    thead tr{background:#1e50a0;color:#fff}
    thead th{padding:4px 5px;font-weight:700}
    thead th:first-child{text-align:left}
    thead th:not(:first-child){text-align:right}
    tbody tr:nth-child(even){background:#f3f5fa}
    tbody td{padding:3px 5px;border-bottom:1px solid #e0e0e0}
    tfoot tr{background:#e6e6e6;font-weight:700;border-top:2px solid #999}
    tfoot td{padding:4px 5px}
    .r{text-align:right}
    .g{color:#166534}.e{color:#b91c1c}
    .p{color:#1d4ed8}.b{color:#1e40af}
    .em{color:#047857}.v{color:#6d28d9}
    @media print{button{display:none}}
  </style></head><body>
  <div class="hdr">
    <img src="${logoUrl}" alt="Logo"/>
    <h1>${labName}</h1>
    <h2>${motto}</h2>
    <hr/>
    <h3>Daily Revenue Report</h3>
    <p>Period: ${_filterLabel(filter, from, to)}</p>
    <p>Generated: ${new Date().toLocaleString('en-GB')}</p>
  </div>
  <table>
    <thead><tr>
      <th>Date</th><th>Pts</th><th>Tests</th>
      <th>Lab Tests</th><th>Treatment</th><th>Medicine</th><th>Others</th>
      <th>Revenue</th><th>Expenses</th><th>Net Profit</th>
    </tr></thead>
    <tbody>${bodyRows}</tbody>
    <tfoot><tr>
      <td>TOTAL</td>
      <td class="r">${totPat}</td>
      <td class="r">${totTst}</td>
      <td class="r p">${_num(rows.reduce((s,r)=>s+r.labTests,0))}</td>
      <td class="r b">${_num(rows.reduce((s,r)=>s+r.treatments,0))}</td>
      <td class="r em">${_num(rows.reduce((s,r)=>s+r.medicine,0))}</td>
      <td class="r v">${_num(rows.reduce((s,r)=>s+r.others,0))}</td>
      <td class="r g">${_num(totRev)}</td>
      <td class="r e">${_num(totExp)}</td>
      <td class="r ${totPro>=0?'g':'e'}">${totPro<0?'-':''}${_num(Math.abs(totPro))}</td>
    </tr></tfoot>
  </table>
  <script>window.onload=()=>window.print();</script>
  </body></html>`;

  const w = window.open('', '_blank', 'width=794,height=1123');
  if (w) { w.document.write(html); w.document.close(); }
}

// ── Daily report types ────────────────────────────────────────────────────────
type DailyFilter = 'today' | 'yesterday' | 'thisWeek' | 'thisMonth' | 'custom';
interface DailyReportRow {
  date: string;
  patients: number;
  tests: number;
  labTests: number;
  treatments: number;
  medicine: number;
  others: number;
  revenue: number;
  expenses: number;
  profit: number;
}

interface MonthlyData {  month: string;
  revenue: number;
  expenses: number;
  profit: number;
}

interface DailyData {
  day: string;
  revenue: number;
}

export default function DashboardPage() {
  const { profile } = useAuth();
  const { t } = useLanguage();
  const { bgStyle, hasWallpaper, overlayOpacity } = useWallpaperStyle('dashboard');
  const { branches, selectedBranchId, selectedBranch, setSelectedBranchId, isAllBranches } = useBranch();
  const { paymentVersion } = useFinancialRefresh();
  const { settings: labSettings } = useLabSettings();
  const invAlerts = useInventoryAlerts(selectedBranchId);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [monthlyData, setMonthlyData] = useState<MonthlyData[]>([]);
  const [weeklyChartData, setWeeklyChartData] = useState<DailyData[]>([]);
  const [recentPatients, setRecentPatients] = useState<Array<{
    id: string; patient_id: string; full_name: string; created_at: string;
  }>>([]);
  const [expenseSummary, setExpenseSummary] = useState<{
    daily: number; yesterday: number; thisCalWeek: number; weekly: number; monthly: number; total: number;
  }>({ daily: 0, yesterday: 0, thisCalWeek: 0, weekly: 0, monthly: 0, total: 0 });
  const [revenueSummary, setRevenueSummary] = useState<{
    daily: number; yesterday: number; weekly: number; thisCalWeek: number; monthly: number; allTime: number; allTimeProfit: number; lastMonthProfit: number;
  }>({ daily: 0, yesterday: 0, weekly: 0, thisCalWeek: 0, monthly: 0, allTime: 0, allTimeProfit: 0, lastMonthProfit: 0 });
  // Breakdown for Today's Revenue reconciliation widget
  const [todayBreakdown, setTodayBreakdown] = useState<{
    labTests: number; treatments: number; drugSales: number; debtRecovered: number; otherPayments: number;
  }>({ labTests: 0, treatments: 0, drugSales: 0, debtRecovered: 0, otherPayments: 0 });

  // ── Revenue Detail Sheet — opened by clicking revenue KPI cards ────
  const [revenueSheet, setRevenueSheet] = useState<{
    open: boolean; label: string; dateFrom: string; dateTo: string; isRange: boolean;
  }>({ open: false, label: '', dateFrom: '', dateTo: '', isRange: false });

  // Date ranges stored so cards can open the sheet with the correct range
  const [kpiRanges, setKpiRanges] = useState<{
    today: string; yesterday: string; weekFrom: string; calWeekFrom: string; monthFrom: string; monthTo: string;
  }>({ today: engineToday(), yesterday: engineYesterday(), weekFrom: currentWeekStart(), calWeekFrom: currentCalWeekStart(), monthFrom: currentMonthStart(), monthTo: currentMonthEnd() });

  // ── Daily Revenue Report state ────────────────────────────────────
  const initToday = engineToday();
  const [dailyFilter,     setDailyFilter]     = useState<DailyFilter>('thisMonth');
  const [dailyCustomFrom, setDailyCustomFrom] = useState(_addDays(initToday, -6));
  const [dailyCustomTo,   setDailyCustomTo]   = useState(initToday);
  const [dailyRows,       setDailyRows]       = useState<DailyReportRow[]>([]);
  const [dailyLoading,    setDailyLoading]    = useState(false);
  const [topExpenseCategories, setTopExpenseCategories] = useState<{ category: string; total: number; pct: number }[]>([]);
  const [yearlyStats, setYearlyStats] = useState<{ revenue: number; expenses: number; profit: number }>({ revenue: 0, expenses: 0, profit: 0 });
  const [yearlyLoading, setYearlyLoading] = useState(true);
  const [showPrevMonths, setShowPrevMonths] = useState(false);
  const [treatmentStats, setTreatmentStats] = useState({
    underTreatment:    0,
    pendingInjections: 0,
    missedDoses:       0,
    dueNow:            0,
    outstandingDebt:   0,
    dueToday:          0,
    completedCourses:  0,
  });

  useEffect(() => { fetchAll(); fetchYearly(); fetchTreatmentStats(); }, [selectedBranchId, paymentVersion]);

  // ── Supabase Realtime: auto-refresh when other devices make changes ──
  useEffect(() => {
    // Debounce rapid back-to-back events (e.g. bulk inserts) into one refresh
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        fetchAll();
        fetchTreatmentStats();
      }, 800);
    };

    const channel = supabase
      .channel('dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'patients' },          refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'test_orders' },       refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bills' },             refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'treatment_payments'}, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'other_payments' },    refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' },          refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'injection_doses' },   refresh)
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  // Re-subscribe when branch changes so filter stays correct
  }, [selectedBranchId]);

  // ── Compute active date range for the daily report ────────────────
  const { drFrom, drTo } = (() => {
    const t = engineToday();
    if (dailyFilter === 'today')     return { drFrom: t,              drTo: t };
    if (dailyFilter === 'yesterday') return { drFrom: _addDays(t,-1), drTo: _addDays(t,-1) };
    if (dailyFilter === 'thisWeek')  return { drFrom: currentWeekStart(),   drTo: t };
    if (dailyFilter === 'thisMonth') return { drFrom: currentMonthStart(),  drTo: currentMonthEnd() };
    return { drFrom: dailyCustomFrom, drTo: dailyCustomTo };
  })();

  // ── Fetch daily report rows ──────────────────────────────────────
  const fetchDailyReport = useCallback(async (from: string, to: string) => {
    setDailyLoading(true);
    try {
      const bid = selectedBranchId ?? null;
      const bf = <T,>(q: T): T => bid ? (q as any).eq('branch_id', bid) : q;

      const [billsRes, treatRes, otherRes, expensesRes, patientsRes, testsRes] = await Promise.all([
        // 1. Paid lab bills (timestamptz → use local day boundaries)
        bf(supabase.from('bills').select('id, total_amount, created_at, patient_id')
          .eq('payment_status', 'paid')
          .gte('created_at', tzDayStart(from))
          .lte('created_at', tzDayEnd(to))),
        // 2. Treatment payments — select other_payment_id for dedup
        bf(supabase.from('treatment_payments').select('amount_paid, payment_date, other_payment_id')
          .gt('amount_paid', 0)
          .gte('payment_date', from)
          .lte('payment_date', to)),
        // 3. Other payments — select id so we can exclude treatment-linked entries
        bf(supabase.from('other_payments').select('id, amount, payment_date, service_type')
          .gte('payment_date', from)
          .lte('payment_date', to)),
        bf(supabase.from('expenses').select('amount, expense_date')
          .gte('expense_date', from).lte('expense_date', to)),
        bf(supabase.from('patients').select('id, created_at')
          .gte('created_at', tzDayStart(from)).lte('created_at', tzDayEnd(to))),
        bf(supabase.from('test_orders').select('id, created_at')
          .gte('created_at', tzDayStart(from)).lte('created_at', tzDayEnd(to))),
      ]);

      const bills      = (billsRes.data    ?? []) as { id: string; total_amount: number; created_at: string; patient_id: string }[];
      const treatments = (treatRes.data    ?? []) as { amount_paid: number; payment_date: string; other_payment_id: string | null }[];
      const allOthers  = (otherRes.data    ?? []) as { id: string; amount: number; payment_date: string; service_type: string | null }[];
      const expenses   = (expensesRes.data ?? []) as { amount: number; expense_date: string }[];
      const patients   = (patientsRes.data ?? []) as { id: string; created_at: string }[];
      const tests      = (testsRes.data    ?? []) as { id: string; created_at: string }[];

      // Exclude other_payment entries already captured via treatment_payments.
      const linkedOpIds = new Set(treatments.map(t => t.other_payment_id).filter(Boolean) as string[]);
      const others = allOthers.filter(o => !linkedOpIds.has(o.id));

      // per-day maps — revenue broken down by category
      const revMap  = new Map<string, { patSet: Set<string>; labTests: number; treat: number; medicine: number; otherRev: number }>();
      const expMap  = new Map<string, number>();
      const patMap  = new Map<string, Set<string>>();
      const tstMap  = new Map<string, number>();

      const tz = 'Africa/Dar_es_Salaam';
      const tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz });

      const getRevEntry = (d: string) => {
        if (!revMap.has(d)) revMap.set(d, { patSet: new Set(), labTests: 0, treat: 0, medicine: 0, otherRev: 0 });
        return revMap.get(d)!;
      };

      for (const b of bills) {
        const d = tzFmt.format(new Date(b.created_at));
        const e = getRevEntry(d);
        if (b.patient_id) e.patSet.add(b.patient_id);
        e.labTests += Number(b.total_amount ?? 0);
      }
      for (const t of treatments) {
        getRevEntry(t.payment_date).treat += Number(t.amount_paid ?? 0);
      }
      for (const o of others) {
        const amt = Number(o.amount ?? 0);
        const st  = (o.service_type ?? '').toLowerCase();
        const isMedicine = st.includes('drug') || st.includes('medicine') ||
          st.includes('pharmacy') || st.includes('dawa') || st.includes('madawa');
        const e = getRevEntry(o.payment_date);
        if (isMedicine) e.medicine  += amt;
        else            e.otherRev  += amt;
      }
      for (const e of expenses) {
        expMap.set(e.expense_date, (expMap.get(e.expense_date) ?? 0) + Number(e.amount ?? 0));
      }
      for (const p of patients) {
        const d = tzFmt.format(new Date(p.created_at));
        if (!patMap.has(d)) patMap.set(d, new Set());
        patMap.get(d)!.add(p.id);
      }
      for (const t of tests) {
        const d = tzFmt.format(new Date(t.created_at));
        tstMap.set(d, (tstMap.get(d) ?? 0) + 1);
      }

      // union of all dates
      const allDates = new Set([...revMap.keys(), ...expMap.keys(), ...patMap.keys(), ...tstMap.keys()]);
      const rows: DailyReportRow[] = Array.from(allDates).map(date => {
        const re  = revMap.get(date);
        const labT = re?.labTests ?? 0;
        const trt  = re?.treat    ?? 0;
        const med  = re?.medicine  ?? 0;
        const oth  = re?.otherRev  ?? 0;
        const rev  = labT + trt + med + oth;
        const exp  = expMap.get(date) ?? 0;
        return {
          date,
          patients:   Math.max(re?.patSet.size ?? 0, patMap.get(date)?.size ?? 0),
          tests:      tstMap.get(date) ?? 0,
          labTests:   labT,
          treatments: trt,
          medicine:   med,
          others:     oth,
          revenue:    rev,
          expenses:   exp,
          profit:     rev - exp,
        };
      }).sort((a, b) => b.date.localeCompare(a.date));

      setDailyRows(rows);
    } catch (e) {
      console.error('[DashboardDailyReport] fetch failed:', e);
    } finally {
      setDailyLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    if (canViewFinancials(profile?.role)) fetchDailyReport(drFrom, drTo);
  }, [fetchDailyReport, drFrom, drTo, paymentVersion]);
  const fetchTreatmentStats = async () => {
    try {
      const bid = selectedBranchId ?? null;
      const todayISO  = engineToday();
      // Due Now window: scheduled_datetime within [now-1h, now+1h]
      const dueNowFrom = new Date(Date.now() - 3_600_000).toISOString();
      const dueNowTo   = new Date(Date.now() + 3_600_000).toISOString();
      // Missed: scheduled_datetime + 2h already passed
      const missedBefore = new Date(Date.now() - 7_200_000).toISOString();

      const [
        { count: underTreatment },
        { count: pendingInjections },
        { count: dueToday },
        { count: missedDoses },
        { count: dueNow },
        { data: debtData },
        { count: completedTreatments },
      ] = await Promise.all([
        // Active treatment records
        bid
          ? supabase.from('treatment_payments').select('*', { count: 'exact', head: true }).eq('branch_id', bid).neq('payment_status', 'fully_paid')
          : supabase.from('treatment_payments').select('*', { count: 'exact', head: true }).neq('payment_status', 'fully_paid'),

        // Pending doses (not yet given)
        bid
          ? supabase.from('injection_doses').select('*', { count: 'exact', head: true }).eq('branch_id', bid).eq('completed', false)
          : supabase.from('injection_doses').select('*', { count: 'exact', head: true }).eq('completed', false),

        // Due Today: scheduled_date = today, not completed
        bid
          ? supabase.from('injection_doses').select('*', { count: 'exact', head: true })
              .eq('branch_id', bid).eq('completed', false).eq('scheduled_date', todayISO)
          : supabase.from('injection_doses').select('*', { count: 'exact', head: true })
              .eq('completed', false).eq('scheduled_date', todayISO),

        // Missed: scheduled_datetime < (now - 2h), not completed — red alert
        bid
          ? supabase.from('injection_doses').select('*', { count: 'exact', head: true })
              .eq('branch_id', bid).eq('completed', false)
              .not('scheduled_datetime', 'is', null)
              .lt('scheduled_datetime', missedBefore)
          : supabase.from('injection_doses').select('*', { count: 'exact', head: true })
              .eq('completed', false)
              .not('scheduled_datetime', 'is', null)
              .lt('scheduled_datetime', missedBefore),

        // Due Now: scheduled_datetime within ±1h window, not completed
        bid
          ? supabase.from('injection_doses').select('*', { count: 'exact', head: true })
              .eq('branch_id', bid).eq('completed', false)
              .not('scheduled_datetime', 'is', null)
              .gte('scheduled_datetime', dueNowFrom)
              .lte('scheduled_datetime', dueNowTo)
          : supabase.from('injection_doses').select('*', { count: 'exact', head: true })
              .eq('completed', false)
              .not('scheduled_datetime', 'is', null)
              .gte('scheduled_datetime', dueNowFrom)
              .lte('scheduled_datetime', dueNowTo),

        // Outstanding debt sum
        bid
          ? supabase.from('patient_debts').select('remaining_balance').eq('branch_id', bid).in('status', ['outstanding', 'partial'])
          : supabase.from('patient_debts').select('remaining_balance').in('status', ['outstanding', 'partial']),

        // Completed injection courses
        bid
          ? supabase.from('patient_injections').select('*', { count: 'exact', head: true }).eq('branch_id', bid).eq('completed', true)
          : supabase.from('patient_injections').select('*', { count: 'exact', head: true }).eq('completed', true),
      ]);

      // Silence unused variable warning for nowISO (used implicitly above)

      const totalDebt = Array.isArray(debtData)
        ? (debtData as { remaining_balance: number }[]).reduce((s, r) => s + Number(r.remaining_balance), 0)
        : 0;

      setTreatmentStats({
        underTreatment:    underTreatment    ?? 0,
        pendingInjections: pendingInjections ?? 0,
        missedDoses:       missedDoses       ?? 0,
        dueNow:            dueNow            ?? 0,
        outstandingDebt:   totalDebt,
        dueToday:          dueToday          ?? 0,
        completedCourses:  completedTreatments ?? 0,
      });
    } catch { /* non-critical */ }
  };

  const fetchYearly = async () => {
    setYearlyLoading(true);
    try {
      const y = new Date().getFullYear();
      // bid: null = all branches (Super Admin "All Branches"), or specific branch ID
      const bid = selectedBranchId ?? null;
      const { totalRevenue, expenses, profit } = await fetchPeriodFinancials(
        `${y}-01-01`, `${y}-12-31`, bid,
      );
      setYearlyStats({ revenue: totalRevenue, expenses, profit });
    } catch { /* non-critical */ }
    finally { setYearlyLoading(false); }
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const nowD   = new Date();

      // Branch filter helper — works with any PostgrestFilterBuilder
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const br = (q: any) => selectedBranchId ? q.eq('branch_id', selectedBranchId) : q;
      const todayStr  = engineToday();
      const weekFrom  = currentWeekStart();
      const monthFrom = currentMonthStart();
      const now2      = new Date();
      // Full current calendar month end — use EAT month/year (matches currentMonthStart)
      const eatParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).formatToParts(now2);
      const eatYear  = Number(eatParts.find(p => p.type === 'year')!.value);
      const eatMonth = Number(eatParts.find(p => p.type === 'month')!.value);
      const monthToFull = monthEnd(eatYear, eatMonth);
      const yesterdayStr = engineYesterday();
      // bid: null = all branches (Super Admin "All Branches"), or specific branch UUID.
      // Rules:
      //   Super Admin + All Branches → selectedBranchId = null → bid = null → combined data
      //   Super Admin + selected branch → selectedBranchId = that id → bid = that id → filtered
      //   Branch Admin → BranchContext locks selectedBranchId to their branch → always filtered
      const bid = selectedBranchId ?? null;

      // ── Counts (unchanged) ─────────────────────────────────────────
      const [
        { count: totalPatients },
        { count: todayPatients },
        { count: pendingResults },
        { count: completedTests },
        { count: totalTests },
        { data: recent },
        { data: expensesData },
        // Period financials — shared engine, date-bounded server-side queries
        dailyFin, weeklyFin, monthlyFin, allTimeFin, yesterdayFin, calWeekFin, lastMonthFin,
      ] = await Promise.all([
        br(supabase.from('patients').select('*', { count: 'exact', head: true })),
        br(supabase.from('patients').select('*', { count: 'exact', head: true }).gte('created_at', tzDayStart(todayStr)).lte('created_at', tzDayEnd(todayStr))),
        br(supabase.from('test_orders').select('*', { count: 'exact', head: true })
          .in('status', ['pending', 'in_progress'])
          .is('result_value', null)),
        br(supabase.from('test_orders').select('*', { count: 'exact', head: true }).eq('status', 'completed')),
        br(supabase.from('test_orders').select('*', { count: 'exact', head: true }).neq('status', 'cancelled')),
        br(supabase.from('patients').select('id, patient_id, full_name, created_at').order('created_at', { ascending: false }).limit(5)),
        br(supabase.from('expenses').select('amount, expense_date, category')),
        fetchPeriodFinancials(todayStr, todayStr, bid),
        fetchPeriodFinancials(weekFrom, todayStr, bid),
        // Monthly: full calendar month — matches Financial Analysis
        fetchPeriodFinancials(monthFrom, monthToFull, bid),
        // All-time totals: bid scopes to selected branch (or null = all branches)
        fetchPeriodFinancials("2000-01-01", "2099-12-31", bid),
        // Yesterday revenue for KPI card
        fetchPeriodFinancials(yesterdayStr, yesterdayStr, bid),
        // This calendar week capped to current month start (week never crosses into previous month)
        fetchPeriodFinancials(monthFrom > currentCalWeekStart() ? monthFrom : currentCalWeekStart(), todayStr, bid),
        // Last month (previous calendar month)
        (() => { const d = new Date(now2.getFullYear(), now2.getMonth() - 1, 1); return fetchPeriodFinancials(monthStart(d.getFullYear(), d.getMonth() + 1), monthEnd(d.getFullYear(), d.getMonth() + 1), bid); })(),
      ]);

      setRevenueSummary({
        daily:          dailyFin.totalRevenue,
        yesterday:      yesterdayFin.totalRevenue,
        weekly:         weeklyFin.totalRevenue,
        thisCalWeek:    calWeekFin.totalRevenue,
        monthly:        monthlyFin.totalRevenue,
        allTime:        allTimeFin.totalRevenue,
        allTimeProfit:  allTimeFin.profit,
        lastMonthProfit: lastMonthFin.profit,
      });
      // Store live date ranges so KPI cards can open the sheet with the right bounds
      // calWeekFrom capped to monthFrom so "This Week" never exceeds "This Month"
      const calWeekFrom = monthFrom > currentCalWeekStart() ? monthFrom : currentCalWeekStart();
      setKpiRanges({
        today:       todayStr,
        yesterday:   yesterdayStr,
        weekFrom,
        calWeekFrom,
        monthFrom,
        monthTo:     monthToFull,
      });
      setTodayBreakdown({
        labTests:      dailyFin.labTests,
        treatments:    dailyFin.treatments,
        drugSales:     dailyFin.drugSales,
        debtRecovered: dailyFin.debtRecovered,
        otherPayments: dailyFin.otherPayments,
      });

      const expns = Array.isArray(expensesData)
        ? expensesData as { amount: number; expense_date: string; category: string }[]
        : [];

      // ── Expense period breakdowns (client-side from full expenses list) ──
      // Use monthToFull for monthly to match monthly revenue (full calendar month)
      const monthEndStr   = monthToFull;
      // calWeekFrom for expenses also capped to monthFrom (same logic as revenue)
      const calWeekFromStr  = monthFrom > currentCalWeekStart() ? monthFrom : currentCalWeekStart();
      const dailyExpenses     = expns.filter(e => e.expense_date === todayStr).reduce((s, e) => s + Number(e.amount), 0);
      const yesterdayExpenses = expns.filter(e => e.expense_date === yesterdayStr).reduce((s, e) => s + Number(e.amount), 0);
      const calWeekExpenses   = expns.filter(e => e.expense_date >= calWeekFromStr && e.expense_date <= todayStr).reduce((s, e) => s + Number(e.amount), 0);
      const weeklyExpenses    = expns.filter(e => e.expense_date >= weekFrom  && e.expense_date <= todayStr).reduce((s, e) => s + Number(e.amount), 0);
      const monthlyExpenses   = expns.filter(e => e.expense_date >= monthFrom && e.expense_date <= monthEndStr).reduce((s, e) => s + Number(e.amount), 0);
      const totalExpenses     = expns.reduce((s, e) => s + Number(e.amount), 0);
      setExpenseSummary({ daily: dailyExpenses, yesterday: yesterdayExpenses, thisCalWeek: calWeekExpenses, weekly: weeklyExpenses, monthly: monthlyExpenses, total: totalExpenses });

      // ── Top 5 expense categories (all-time) ────────────────────────
      const catMap = new Map<string, number>();
      for (const e of expns) catMap.set(e.category, (catMap.get(e.category) ?? 0) + Number(e.amount));
      const totalExp = expns.reduce((s, e) => s + Number(e.amount), 0);
      const top5 = Array.from(catMap.entries())
        .sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([category, total]) => ({
          category, total,
          pct: totalExp > 0 ? Math.round((total / totalExp) * 100) : 0,
        }));
      setTopExpenseCategories(top5);

      setStats({
        totalPatients: totalPatients ?? 0,
        todayPatients: todayPatients ?? 0,
        pendingResults: pendingResults ?? 0,
        totalRevenue:   allTimeFin.totalRevenue,
        totalExpenses:  allTimeFin.expenses,
        netProfit:      allTimeFin.profit,
        completedTests: completedTests ?? 0,
        totalTests: totalTests ?? 0,
      });
      setRecentPatients(recent ?? []);

      // ── Last 7 days revenue chart — one engine call per day ───────
      const sevenDays: DailyData[] = [];
      const dayPromises = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(nowD); d.setDate(nowD.getDate() - (6 - i));
        return { date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).format(d), label: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'Africa/Dar_es_Salaam' }) };
      });
      const dayRevs = await Promise.all(
        dayPromises.map(({ date }) => fetchPeriodFinancials(date, date, bid)),
      );
      dayPromises.forEach(({ label }, i) => sevenDays.push({ day: label, revenue: dayRevs[i].totalRevenue }));
      setWeeklyChartData(sevenDays);

      // ── Last 12 months chart — use shared engine per full calendar month ─
      const now = new Date();
      const monthlyChartData: MonthlyData[] = [];
      const monthPromises = Array.from({ length: 12 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
        return {
          label: d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }),
          from:  monthStart(d.getFullYear(), d.getMonth() + 1),
          to:    monthEnd(d.getFullYear(), d.getMonth() + 1),
        };
      });
      const monthRevs = await Promise.all(
        monthPromises.map(({ from, to }) => fetchPeriodFinancials(from, to, bid)),
      );
      monthPromises.forEach(({ label }, i) => {
        const { totalRevenue: revenue, expenses, profit } = monthRevs[i];
        monthlyChartData.push({ month: label, revenue, expenses, profit });
      });
      setMonthlyData(monthlyChartData);
    } finally {
      setLoading(false);
    }
  };

  const fmt = (n: number) => 'TZS ' + Math.round(n).toLocaleString();

  const role = profile?.role;

  const statCards = stats ? [
    // Financial cards — admin only
    ...(canViewFinancials(role) ? [
      // ── 6 KPI cards: Today Rev, Yesterday Rev, Week Rev, Month Rev, Today Exp, Today Profit
      {
        label: "Today's Revenue",
        value: fmt(revenueSummary.daily),
        icon: TrendingUp,
        iconBg: 'bg-[hsl(var(--success))]/12',
        iconColor: 'text-[hsl(var(--success))]',
        valueColor: 'text-[hsl(var(--success))]',
        borderColor: 'border-l-[hsl(var(--success))]',
        sub: 'Lab tests + treatments + other payments',
        to: '/billing',
        sheetRange: { dateFrom: kpiRanges.today, dateTo: kpiRanges.today, isRange: false },
      },
      {
        label: "Yesterday's Revenue",
        value: fmt(revenueSummary.yesterday),
        icon: CalendarDays,
        iconBg: 'bg-[hsl(var(--success))]/10',
        iconColor: 'text-[hsl(var(--success))]',
        valueColor: 'text-[hsl(var(--success))]',
        borderColor: 'border-l-[hsl(var(--success))]',
        sub: 'Lab tests + treatments + other payments',
        to: '/billing',
        sheetRange: { dateFrom: kpiRanges.yesterday, dateTo: kpiRanges.yesterday, isRange: false },
      },
      {
        label: 'This Week Revenue',
        value: fmt(revenueSummary.thisCalWeek),
        icon: CalendarDays,
        iconBg: 'bg-[hsl(var(--success))]/10',
        iconColor: 'text-[hsl(var(--success))]',
        valueColor: 'text-[hsl(var(--success))]',
        borderColor: 'border-l-[hsl(var(--success))]',
        sub: 'Mon – today (current week)',
        to: '/billing',
        sheetRange: { dateFrom: kpiRanges.calWeekFrom, dateTo: kpiRanges.today, isRange: true },
      },
      {
        label: 'This Month Revenue',
        value: fmt(revenueSummary.monthly),
        icon: CalendarRange,
        iconBg: 'bg-[hsl(var(--success))]/12',
        iconColor: 'text-[hsl(var(--success))]',
        valueColor: 'text-[hsl(var(--success))]',
        borderColor: 'border-l-[hsl(var(--success))]',
        sub: 'Current calendar month',
        to: '/billing',
        sheetRange: { dateFrom: kpiRanges.monthFrom, dateTo: kpiRanges.monthTo, isRange: true },
      },
      {
        label: "Today's Expenses",
        value: fmt(expenseSummary.daily),
        icon: TrendingDown,
        iconBg: 'bg-destructive/10',
        iconColor: 'text-destructive',
        valueColor: 'text-destructive',
        borderColor: 'border-l-destructive',
        sub: 'Recorded today',
        to: '/expense-reports',
      },
      {
        label: "Yesterday's Expenses",
        value: fmt(expenseSummary.yesterday),
        icon: TrendingDown,
        iconBg: 'bg-destructive/10',
        iconColor: 'text-destructive',
        valueColor: 'text-destructive',
        borderColor: 'border-l-destructive',
        sub: 'Recorded yesterday',
        to: '/expense-reports',
      },
      {
        label: 'This Week Expenses',
        value: fmt(expenseSummary.thisCalWeek),
        icon: TrendingDown,
        iconBg: 'bg-destructive/10',
        iconColor: 'text-destructive',
        valueColor: 'text-destructive',
        borderColor: 'border-l-destructive',
        sub: 'Mon – today (current week)',
        to: '/expense-reports',
      },
      {
        label: 'This Month Expenses',
        value: fmt(expenseSummary.monthly),
        icon: TrendingDown,
        iconBg: 'bg-destructive/10',
        iconColor: 'text-destructive',
        valueColor: 'text-destructive',
        borderColor: 'border-l-destructive',
        sub: 'Current calendar month',
        to: '/expense-reports',
      },
      {
        label: "Today's Net Profit",
        value: fmt(revenueSummary.daily - expenseSummary.daily),
        icon: DollarSign,
        iconBg: (revenueSummary.daily - expenseSummary.daily) >= 0 ? 'bg-primary/10' : 'bg-destructive/10',
        iconColor: (revenueSummary.daily - expenseSummary.daily) >= 0 ? 'text-primary' : 'text-destructive',
        valueColor: (revenueSummary.daily - expenseSummary.daily) >= 0 ? 'text-primary' : 'text-destructive',
        borderColor: (revenueSummary.daily - expenseSummary.daily) >= 0 ? 'border-l-primary' : 'border-l-destructive',
        sub: "Today's revenue − expenses",
        to: '/billing',
      },
      {
        label: 'This Week Profit',
        value: fmt(revenueSummary.thisCalWeek - expenseSummary.thisCalWeek),
        icon: DollarSign,
        iconBg: (revenueSummary.thisCalWeek - expenseSummary.thisCalWeek) >= 0 ? 'bg-primary/10' : 'bg-destructive/10',
        iconColor: (revenueSummary.thisCalWeek - expenseSummary.thisCalWeek) >= 0 ? 'text-primary' : 'text-destructive',
        valueColor: (revenueSummary.thisCalWeek - expenseSummary.thisCalWeek) >= 0 ? 'text-primary' : 'text-destructive',
        borderColor: (revenueSummary.thisCalWeek - expenseSummary.thisCalWeek) >= 0 ? 'border-l-primary' : 'border-l-destructive',
        sub: 'Mon – today (current week)',
        to: '/billing',
      },
      {
        label: 'This Month Profit',
        value: fmt(revenueSummary.monthly - expenseSummary.monthly),
        icon: DollarSign,
        iconBg: (revenueSummary.monthly - expenseSummary.monthly) >= 0 ? 'bg-primary/10' : 'bg-destructive/10',
        iconColor: (revenueSummary.monthly - expenseSummary.monthly) >= 0 ? 'text-primary' : 'text-destructive',
        valueColor: (revenueSummary.monthly - expenseSummary.monthly) >= 0 ? 'text-primary' : 'text-destructive',
        borderColor: (revenueSummary.monthly - expenseSummary.monthly) >= 0 ? 'border-l-primary' : 'border-l-destructive',
        sub: 'Current calendar month',
        to: '/billing',
      },
      {
        label: 'Last Month Profit',
        value: fmt(revenueSummary.lastMonthProfit),
        icon: DollarSign,
        iconBg: revenueSummary.lastMonthProfit >= 0 ? 'bg-primary/10' : 'bg-destructive/10',
        iconColor: revenueSummary.lastMonthProfit >= 0 ? 'text-primary' : 'text-destructive',
        valueColor: revenueSummary.lastMonthProfit >= 0 ? 'text-primary' : 'text-destructive',
        borderColor: revenueSummary.lastMonthProfit >= 0 ? 'border-l-primary' : 'border-l-destructive',
        sub: 'Previous calendar month',
        to: '/billing',
      },
      {
        label: 'Total Profit',
        value: fmt(revenueSummary.allTimeProfit),
        icon: Wallet,
        iconBg: revenueSummary.allTimeProfit >= 0 ? 'bg-primary/10' : 'bg-destructive/10',
        iconColor: revenueSummary.allTimeProfit >= 0 ? 'text-primary' : 'text-destructive',
        valueColor: revenueSummary.allTimeProfit >= 0 ? 'text-primary' : 'text-destructive',
        borderColor: revenueSummary.allTimeProfit >= 0 ? 'border-l-primary' : 'border-l-destructive',
        sub: 'All-time revenue − expenses',
        to: '/billing',
      },
    ] : []),
    // Non-financial cards — visible to all roles
    {
      label: t('dashboard.totalPatients'),
      value: String(stats.totalPatients),
      icon: Users,
      iconBg: 'bg-[hsl(var(--info))]/10',
      iconColor: 'text-[hsl(var(--info))]',
      valueColor: 'text-[hsl(var(--info))]',
      borderColor: 'border-l-[hsl(var(--info))]',
      sub: `${stats.todayPatients} ${t('dashboard.registeredToday')}`,
      to: '/patients',
    },
    {
      label: t('dashboard.pendingResults'),
      value: String(stats.pendingResults),
      icon: ClipboardList,
      iconBg: 'bg-[hsl(var(--warning))]/10',
      iconColor: 'text-[hsl(var(--warning))]',
      valueColor: 'text-[hsl(var(--warning))]',
      borderColor: 'border-l-[hsl(var(--warning))]',
      sub: t('dashboard.awaitingEntry'),
      to: '/pending-results',
    },
    {
      label: t('dashboard.testsCompleted'),
      value: String(stats.completedTests),
      icon: Activity,
      iconBg: 'bg-[hsl(var(--success))]/12',
      iconColor: 'text-[hsl(var(--success))]',
      valueColor: 'text-[hsl(var(--success))]',
      borderColor: 'border-l-[hsl(var(--success))]',
      sub: `${t('label.of')} ${stats.totalTests} ${t('label.total')}`,
      to: '/results',
    },
  ] : [];

  // Treatment / clinical cards — visible to roles that can access payments/treatment
  const treatmentCards = canCreateTreatmentPayment(role) ? [
    {
      label: 'Patients Under Treatment',
      value: String(treatmentStats.underTreatment),
      icon: Stethoscope,
      iconBg: 'bg-primary/10',
      iconColor: 'text-primary',
      valueColor: 'text-primary',
      borderColor: 'border-l-primary',
      sub: 'Active treatment records',
      to: '/payments',
    },
    {
      label: 'Due Now',
      value: String(treatmentStats.dueNow),
      icon: Zap,
      iconBg: treatmentStats.dueNow > 0 ? 'bg-primary/15' : 'bg-muted/40',
      iconColor: treatmentStats.dueNow > 0 ? 'text-primary' : 'text-muted-foreground',
      valueColor: treatmentStats.dueNow > 0 ? 'text-primary' : 'text-foreground',
      borderColor: treatmentStats.dueNow > 0 ? 'border-l-primary' : 'border-l-border',
      sub: 'Doses within ±1 hour window',
      to: '/payments',
    },
    {
      label: 'Due Today',
      value: String(treatmentStats.dueToday),
      icon: Calendar,
      iconBg: treatmentStats.dueToday > 0 ? 'bg-primary/10' : 'bg-muted/40',
      iconColor: treatmentStats.dueToday > 0 ? 'text-primary' : 'text-muted-foreground',
      valueColor: treatmentStats.dueToday > 0 ? 'text-primary' : 'text-foreground',
      borderColor: treatmentStats.dueToday > 0 ? 'border-l-primary' : 'border-l-border',
      sub: 'Injection doses scheduled today',
      to: '/payments',
    },
    {
      label: 'Missed Doses (>2h)',
      value: String(treatmentStats.missedDoses),
      icon: AlertOctagon,
      iconBg: treatmentStats.missedDoses > 0 ? 'bg-destructive/10' : 'bg-muted/40',
      iconColor: treatmentStats.missedDoses > 0 ? 'text-destructive' : 'text-muted-foreground',
      valueColor: treatmentStats.missedDoses > 0 ? 'text-destructive' : 'text-foreground',
      borderColor: treatmentStats.missedDoses > 0 ? 'border-l-destructive' : 'border-l-border',
      sub: 'Doses missed by more than 2 hours',
      to: '/payments',
    },
    {
      label: 'Pending Doses',
      value: String(treatmentStats.pendingInjections),
      icon: Syringe,
      iconBg: 'bg-[hsl(var(--warning))]/10',
      iconColor: 'text-[hsl(var(--warning))]',
      valueColor: 'text-[hsl(var(--warning))]',
      borderColor: 'border-l-[hsl(var(--warning))]',
      sub: 'Total doses not yet given',
      to: '/payments',
    },
    {
      label: 'Completed Courses',
      value: String(treatmentStats.completedCourses),
      icon: CheckCircle,
      iconBg: 'bg-[hsl(var(--success))]/10',
      iconColor: 'text-[hsl(var(--success))]',
      valueColor: 'text-[hsl(var(--success))]',
      borderColor: 'border-l-[hsl(var(--success))]',
      sub: 'Full injection courses done',
      to: '/payments',
    },
    ...(canViewFinancials(role) ? [{
      label: 'Outstanding Debts',
      value: fmt(treatmentStats.outstandingDebt),
      icon: BadgeDollarSign,
      iconBg: treatmentStats.outstandingDebt > 0 ? 'bg-destructive/10' : 'bg-muted/40',
      iconColor: treatmentStats.outstandingDebt > 0 ? 'text-destructive' : 'text-muted-foreground',
      valueColor: treatmentStats.outstandingDebt > 0 ? 'text-destructive' : 'text-foreground',
      borderColor: treatmentStats.outstandingDebt > 0 ? 'border-l-destructive' : 'border-l-border',
      sub: 'Total unpaid patient balances',
      to: '/payments',
    }] : []),
  ] : [];

  const quickLinks = [
    ...(canRegisterPatients(role) ? [{ label: t('patient.registerNew'),  path: '/patients/new', icon: Users }] : []),
    ...(canAccessOrders(role)     ? [{ label: t('nav.orderTests'),       path: '/orders',       icon: TestTube2 }] : []),
    ...(canAccessResults(role)    ? [{ label: t('result.enterResults'),      path: '/results',         icon: ClipboardList }] : []),
    ...(canAccessResults(role)    ? [{ label: t('nav.pendingResults'),        path: '/pending-results', icon: AlertTriangle }] : []),
    ...(canAccessBilling(role)    ? [{ label: t('nav.billing'),          path: '/billing',      icon: Receipt }] : []),
    ...(canAccessPayments(role)   ? [{ label: t('nav.payments'),         path: '/payments',     icon: Wallet }] : []),
    ...(canAccessExpenses(role)   ? [{ label: t('nav.expenses'),         path: '/expenses',        icon: TrendingDown }] : []),
    ...(canAccessExpenses(role)   ? [{ label: t('nav.expenseReports'),   path: '/expense-reports', icon: FileBarChart2 }] : []),
  ];

  return (
    <MainLayout>
      <div className="space-y-5">

        {/* ── Professional Lab Banner ───────────────────────────────── */}
        <div
          className="relative rounded-2xl overflow-hidden shadow-md"
          style={hasWallpaper ? bgStyle : {}}
        >
          {/* Gradient background (default, no wallpaper) */}
          {!hasWallpaper && (
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(135deg, hsl(210,100%,12%) 0%, hsl(207,90%,20%) 55%, hsl(204,82%,32%) 100%)',
              }}
            />
          )}
          {/* Dot pattern (default only) */}
          {!hasWallpaper && (
            <div
              className="absolute inset-0 opacity-5"
              style={{
                backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)',
                backgroundSize: '24px 24px',
              }}
            />
          )}
          {/* Dark overlay (wallpaper mode) */}
          {hasWallpaper && overlayOpacity > 0 && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: `rgba(0,0,0,${overlayOpacity.toFixed(2)})` }}
            />
          )}
          <div className="relative px-6 py-4">
            {/* ── Top row: logo left + refresh right ── */}
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="shrink-0 w-20 h-20 md:w-24 md:h-24 rounded-full border-2 border-white/40 shadow-lg overflow-hidden">
                <img
                  src={labSettings.logo}
                  alt={labSettings.lab_name}
                  className="w-full h-full object-cover"
                  style={{ display: 'block' }}
                />
              </div>
              {/* Refresh */}
              <Button
                variant="ghost"
                size="icon"
                onClick={fetchAll}
                title={t('action.refresh')}
                disabled={loading}
                className="shrink-0 border border-white/30 text-white hover:bg-white/10 w-9 h-9"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            {/* ── Lab name + contact info — full width, left-aligned ── */}
            <div className="w-full">
              <h1 className="text-[22px] md:text-[24px] font-extrabold text-white leading-tight uppercase tracking-wide break-words">
                {labSettings.lab_name}
              </h1>
              {labSettings.address && (
                <p className="text-[16px] md:text-[17px] text-white font-bold mt-1.5 tracking-wide break-words">
                  {labSettings.address}
                </p>
              )}
              {(labSettings.phone1 || labSettings.phone2) && (
                <p className="text-[16px] md:text-[17px] text-white font-bold mt-1 tracking-wide">
                  {[labSettings.phone1, labSettings.phone2].filter(Boolean).join(' / ')}
                </p>
              )}
              {labSettings.email && (
                <p className="text-[16px] md:text-[17px] text-white font-bold mt-1 break-all">
                  {labSettings.email}
                </p>
              )}
              {labSettings.branch_manager && (
                <p className="text-[16px] md:text-[17px] text-white font-bold mt-1">
                  Manager: {labSettings.branch_manager}
                </p>
              )}
              <p className="text-[16px] md:text-[17px] font-extrabold text-white mt-1.5 tracking-wider uppercase">
                {labSettings.motto}
              </p>
              <p className="text-[16px] md:text-[17px] text-white font-bold mt-1">
                {t('auth.welcomeBack')},{' '}
                <span className="font-extrabold text-white capitalize">{profile?.username}</span>
                {' '}·{' '}
                <span className="capitalize font-bold">{profile?.role ? ROLE_LABELS[profile.role] : ''}</span>
              </p>
            </div>
          </div>
        </div>

        {/* ── Branch Selector (Admin: switch branches) ──────────────── */}
        {isAdmin(profile?.role) && branches.length >= 1 && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm text-muted-foreground shrink-0">
              <GitBranch className="w-4 h-4" />
              <span className="hidden md:inline font-medium">Branch:</span>
            </div>
            <Select
              value={selectedBranchId ?? 'all'}
              onValueChange={v => setSelectedBranchId(v === 'all' ? null : v)}
            >
              <SelectTrigger className="h-8 text-sm w-48 md:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Branches</SelectItem>
                {branches.map(b => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.is_main ? '★ ' : ''}{b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* "Clear" resets to All Branches */}
            {!isAllBranches && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs px-2 text-muted-foreground"
                onClick={() => setSelectedBranchId('all')}
              >
                All Branches
              </Button>
            )}
            {/* Currently viewing badge */}
            <span className="text-xs text-muted-foreground bg-muted rounded px-2 py-1 shrink-0">
              {isAllBranches ? 'Viewing: All Branches' : `Viewing: ${selectedBranch?.name ?? ''}`}
            </span>
          </div>
        )}

        {/* ── Branch label for branch_admin and other non-super-admin roles ── */}
        {!isAdmin(profile?.role) && isAdminOrBranchAdmin(profile?.role) && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <GitBranch className="w-4 h-4 shrink-0" />
            <span className="font-medium">Branch:</span>
            <span className="font-semibold text-foreground">
              {selectedBranch?.name ?? branches.find(b => b.id === profile?.branch_id)?.name ?? 'Loading…'}
            </span>
          </div>
        )}

        {/* ── Missing branch warning (non-admin with no branch assigned) ── */}
        {!isAdmin(profile?.role) && !profile?.branch_id && (
          <div className="flex items-start gap-3 rounded-lg border-2 border-amber-500/60 bg-amber-500/10 px-4 py-3.5 shadow-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                No Branch Assigned
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                Your account has no branch assigned. You may not be able to view or create records.
                Please contact your Super Admin to assign you to a branch.
              </p>
            </div>
          </div>
        )}

        {/* ── Pending Results Notification Banner ──────────────────── */}
        {!loading && stats && stats.pendingResults > 0 && canAccessResults(role) && (          <Link to="/pending-results">
            <div className="flex items-center gap-3 rounded-lg border-2 border-destructive/60 bg-destructive/10 px-4 py-3.5 hover:bg-destructive/15 transition-colors cursor-pointer shadow-sm">
              <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-destructive">
                  {stats.pendingResults} pending test result{stats.pendingResults > 1 ? 's' : ''} awaiting entry
                </p>
                <p className="text-xs text-foreground font-semibold mt-0.5">
                  Click to view and complete pending results.
                </p>
              </div>
              <span className="text-sm font-bold text-destructive shrink-0 underline underline-offset-2">View All →</span>
            </div>
          </Link>
        )}

        {/* ── Stats grid — grouped by Revenue / Expenses / Other ─── */}
        {(() => {
          // ── card renderer (shared across all groups) ─────────────
          const renderCard = (s: typeof statCards[number]) => {
            const Icon = s.icon;
            const isTodayRevCard = s.label === "Today's Revenue";
            const hasSheet = 'sheetRange' in s && canViewFinancials(role);
            const cardEl = (
              <Card
                className={`h-full cursor-pointer border-l-4 ${s.borderColor} transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.97]`}
                onClick={hasSheet ? (e) => {
                  e.preventDefault();
                  const sr = (s as typeof s & { sheetRange: { dateFrom: string; dateTo: string; isRange: boolean } }).sheetRange;
                  setRevenueSheet({ open: true, label: s.label, dateFrom: sr.dateFrom, dateTo: sr.dateTo, isRange: sr.isRange });
                } : undefined}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-foreground font-bold truncate">{s.label}</p>
                      <p className={`text-sm md:text-base font-extrabold tabular-nums mt-1 whitespace-nowrap ${s.valueColor} leading-tight`}>
                        {s.value}
                      </p>
                      <p className="text-[11px] text-foreground font-semibold mt-0.5 truncate">{s.sub}</p>
                      {/* ── Revenue breakdown widget (Today's Revenue card only) ── */}
                      {isTodayRevCard && canViewFinancials(role) && (
                        <div className="mt-1.5 space-y-0.5 border-t border-border/50 pt-1.5">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-muted-foreground whitespace-nowrap shrink-0">Lab Tests</span>
                            <span className="tabular-nums font-medium text-foreground whitespace-nowrap">{fmt(todayBreakdown.labTests)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-muted-foreground whitespace-nowrap shrink-0">Treatments</span>
                            <span className="tabular-nums font-medium text-foreground whitespace-nowrap">{fmt(todayBreakdown.treatments)}</span>
                          </div>
                          {todayBreakdown.drugSales > 0 && (
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="text-muted-foreground whitespace-nowrap shrink-0">Drug Sales</span>
                              <span className="tabular-nums font-medium text-foreground whitespace-nowrap">{fmt(todayBreakdown.drugSales)}</span>
                            </div>
                          )}
                          {todayBreakdown.debtRecovered > 0 && (
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="text-muted-foreground whitespace-nowrap shrink-0">Debt Recovered</span>
                              <span className="tabular-nums font-medium text-foreground whitespace-nowrap">{fmt(todayBreakdown.debtRecovered)}</span>
                            </div>
                          )}
                          {todayBreakdown.otherPayments > 0 && (
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="text-muted-foreground whitespace-nowrap shrink-0">Other Payments</span>
                              <span className="tabular-nums font-medium text-foreground whitespace-nowrap">{fmt(todayBreakdown.otherPayments)}</span>
                            </div>
                          )}
                        </div>
                      )}
                      {hasSheet && (
                        <p className="text-[10px] text-primary/70 mt-1 font-medium">Tap to view details →</p>
                      )}
                    </div>
                    <div className={`w-9 h-9 rounded-xl ${s.iconBg} flex items-center justify-center shrink-0`}>
                      <Icon className={`w-4 h-4 ${s.iconColor}`} />
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
            return hasSheet ? (
              <div key={s.label} className="h-full">{cardEl}</div>
            ) : (
              <Link key={s.label} to={s.to} className="h-full">{cardEl}</Link>
            );
          };

          const skeletonCard = (i: number) => (
            <Card key={i} className="h-full border-l-4 border-l-border">
              <CardContent className="p-4">
                <Skeleton className="h-3 w-20 bg-muted mb-2" />
                <Skeleton className="h-6 w-28 bg-muted mb-1.5" />
                <Skeleton className="h-2.5 w-16 bg-muted" />
              </CardContent>
            </Card>
          );

          const revLabels  = ["Today's Revenue", "Yesterday's Revenue", "This Week Revenue", "This Month Revenue"];
          const expLabels  = ["Today's Expenses", "Yesterday's Expenses", "This Week Expenses", "This Month Expenses"];
          const profLabels = ["Today's Net Profit", "This Week Profit", "This Month Profit", "Last Month Profit", "Total Profit"];
          const revenueCards  = statCards.filter(s => revLabels.includes(s.label));
          const expenseCards  = statCards.filter(s => expLabels.includes(s.label));
          const profitCards   = statCards.filter(s => profLabels.includes(s.label));
          const otherCards    = statCards.filter(s => !revLabels.includes(s.label) && !expLabels.includes(s.label) && !profLabels.includes(s.label));

          return (
            <div className="space-y-4">
              {/* ── Revenue Group ───────────────────────────────── */}
              {canViewFinancials(role) && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[hsl(var(--success))]" />
                    <h3 className="text-sm font-bold text-foreground">Revenue</h3>
                    <div className="flex-1 h-px bg-border" />
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {loading
                      ? Array.from({ length: 4 }).map((_, i) => skeletonCard(i))
                      : revenueCards.map(renderCard)}
                  </div>
                </div>
              )}

              {/* ── Expenses Group ──────────────────────────────── */}
              {canViewFinancials(role) && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-destructive" />
                    <h3 className="text-sm font-bold text-foreground">Expenses</h3>
                    <div className="flex-1 h-px bg-border" />
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {loading
                      ? Array.from({ length: 4 }).map((_, i) => skeletonCard(i))
                      : expenseCards.map(renderCard)}
                  </div>
                </div>
              )}

              {/* ── Profit Group ─────────────────────────────────── */}
              {canViewFinancials(role) && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-bold text-foreground">Profit</h3>
                    <div className="flex-1 h-px bg-border" />
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {loading
                      ? Array.from({ length: 4 }).map((_, i) => skeletonCard(i))
                      : profitCards.map(renderCard)}
                  </div>
                </div>
              )}

              {/* ── Patient Stats ────────────────────────────────── */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {loading
                  ? Array.from({ length: 3 }).map((_, i) => skeletonCard(i))
                  : otherCards.map(renderCard)}
              </div>
            </div>
          );
        })()}

        {/* ── Revenue Detail Sheet ─────────────────────────────────── */}
        <RevenueDetailSheet
          open={revenueSheet.open}
          onClose={() => setRevenueSheet(p => ({ ...p, open: false }))}
          label={revenueSheet.label}
          dateFrom={revenueSheet.dateFrom}
          dateTo={revenueSheet.dateTo}
          branchId={selectedBranchId ?? null}
          isRange={revenueSheet.isRange}
        />

        {/* ── Daily Revenue Report ──────────────────────────────────── */}
        {canViewFinancials(role) && (
          <div>
            <h2 className="text-xs font-extrabold text-foreground mb-2.5 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-primary rounded-full inline-block" />
              Daily Revenue Report
            </h2>
            <Card className="border border-border shadow-sm">
              <CardHeader className="pb-2">
                {/* Filter pills + export buttons */}
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {([
                      { key: 'today',     label: 'Today' },
                      { key: 'yesterday', label: 'Yesterday' },
                      { key: 'thisWeek',  label: 'This Week' },
                      { key: 'thisMonth', label: 'This Month' },
                      { key: 'custom',    label: 'Custom' },
                    ] as { key: DailyFilter; label: string }[]).map(f => (
                      <button
                        key={f.key}
                        onClick={() => setDailyFilter(f.key)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                          dailyFilter === f.key
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground hover:bg-muted/80'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                    <span className="ml-auto text-xs text-muted-foreground shrink-0">
                      {dailyRows.length} day{dailyRows.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                  {/* Export buttons */}
                  {dailyRows.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 px-2.5"
                        onClick={() => _printDailyReport(dailyRows, dailyFilter, drFrom, drTo, labSettings.lab_name, labSettings.motto, labSettings.logo)}>
                        <Printer className="w-3.5 h-3.5" /> Print Report
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 px-2.5"
                        onClick={() => _exportDailyPDF(dailyRows, dailyFilter, drFrom, drTo, labSettings.lab_name, labSettings.motto, labSettings.logo)}>
                        <FileDown className="w-3.5 h-3.5" /> Export PDF
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 px-2.5"
                        onClick={() => _exportDailyExcel(dailyRows, dailyFilter, drFrom, drTo, labSettings.lab_name, labSettings.motto)}>
                        <Sheet className="w-3.5 h-3.5" /> Export Excel
                      </Button>
                    </div>
                  )}
                  {dailyFilter === 'custom' && (
                    <div className="flex flex-wrap gap-3 items-end">
                      <div className="space-y-1">
                        <Label className="text-xs">From</Label>
                        <Input type="date" value={dailyCustomFrom} max={dailyCustomTo}
                          onChange={e => setDailyCustomFrom(e.target.value)} className="h-8 text-xs w-36 px-2" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">To</Label>
                        <Input type="date" value={dailyCustomTo} min={dailyCustomFrom} max={engineToday()}
                          onChange={e => setDailyCustomTo(e.target.value)} className="h-8 text-xs w-36 px-2" />
                      </div>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {dailyLoading ? (
                  <div className="space-y-2 p-4">
                    {[1,2,3,4].map(i => <Skeleton key={i} className="h-9 bg-muted" />)}
                  </div>
                ) : dailyRows.length === 0 ? (
                  <div className="py-10 text-center">
                    <BarChart3 className="w-7 h-7 mx-auto mb-2 text-muted-foreground/30" />
                    <p className="text-sm text-muted-foreground">No paid invoices in this period</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs whitespace-nowrap">
                      <thead>
                        <tr className="border-b border-border bg-muted/40">
                          <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground">Date</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-muted-foreground">Patients</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-muted-foreground">Tests</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-primary/70">Lab Tests</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-blue-600 dark:text-blue-400">Treatment</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-emerald-600 dark:text-emerald-400">Medicine</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-violet-600 dark:text-violet-400">Others</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-[hsl(var(--success))]">Revenue (TZS)</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-destructive">Expenses (TZS)</th>
                          <th className="text-right px-3 py-2.5 font-semibold text-muted-foreground">Net Profit (TZS)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dailyRows.map((r, i) => {
                          const profitColor = r.profit >= 0 ? 'text-[hsl(var(--success))]' : 'text-destructive';
                          const dash = <span className="text-muted-foreground/40">—</span>;
                          return (
                            <tr key={r.date}
                              className={`border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors ${i%2===1?'bg-muted/15':''}`}
                            >
                              <td className="px-3 py-2 font-medium">
                                {new Date(r.date+'T00:00:00').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">{r.patients}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{r.tests}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-primary/80">
                                {r.labTests > 0 ? Math.round(r.labTests).toLocaleString() : dash}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-blue-600 dark:text-blue-400">
                                {r.treatments > 0 ? Math.round(r.treatments).toLocaleString() : dash}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                                {r.medicine > 0 ? Math.round(r.medicine).toLocaleString() : dash}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-violet-600 dark:text-violet-400">
                                {r.others > 0 ? Math.round(r.others).toLocaleString() : dash}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums font-semibold text-[hsl(var(--success))]">
                                {Math.round(r.revenue).toLocaleString()}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums font-semibold text-destructive">
                                {Math.round(r.expenses).toLocaleString()}
                              </td>
                              <td className={`px-3 py-2 text-right tabular-nums font-bold ${profitColor}`}>
                                {r.profit >= 0 ? '' : '-'}{Math.abs(Math.round(r.profit)).toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-border bg-muted/40">
                          <td className="px-3 py-2 font-bold">TOTAL</td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold">
                            {dailyRows.reduce((s,r)=>s+r.patients,0)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold">
                            {dailyRows.reduce((s,r)=>s+r.tests,0)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-primary/80">
                            {Math.round(dailyRows.reduce((s,r)=>s+r.labTests,0)).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-blue-600 dark:text-blue-400">
                            {Math.round(dailyRows.reduce((s,r)=>s+r.treatments,0)).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                            {Math.round(dailyRows.reduce((s,r)=>s+r.medicine,0)).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-violet-600 dark:text-violet-400">
                            {Math.round(dailyRows.reduce((s,r)=>s+r.others,0)).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-[hsl(var(--success))]">
                            {Math.round(dailyRows.reduce((s,r)=>s+r.revenue,0)).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-destructive">
                            {Math.round(dailyRows.reduce((s,r)=>s+r.expenses,0)).toLocaleString()}
                          </td>
                          <td className={`px-3 py-2 text-right tabular-nums font-bold ${
                            dailyRows.reduce((s,r)=>s+r.profit,0) >= 0 ? 'text-[hsl(var(--success))]' : 'text-destructive'
                          }`}>
                            {(() => {
                              const p = Math.round(dailyRows.reduce((s,r)=>s+r.profit,0));
                              return `${p<0?'-':''}${Math.abs(p).toLocaleString()}`;
                            })()}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── Inventory Alerts ──────────────────────────────────────── */}
        {(invAlerts.outStockCount > 0 || invAlerts.lowStockCount > 0 || invAlerts.expiryCount > 0) && (
          <div>
            <h2 className="text-xs font-extrabold text-foreground mb-2.5 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-orange-500 rounded-full inline-block" />
              Inventory Alerts
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {invAlerts.outStockCount > 0 && (
                <Link to="/inventory">
                  <Card className="h-full cursor-pointer border-l-4 border-l-destructive transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.97]">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-foreground font-bold">Out of Stock</p>
                          <p className="text-sm md:text-base font-extrabold tabular-nums mt-1 text-destructive leading-tight">{invAlerts.outStockCount} items</p>
                          <p className="text-[11px] text-foreground font-semibold mt-0.5">Require immediate restocking</p>
                        </div>
                        <div className="w-9 h-9 rounded-xl bg-destructive/10 flex items-center justify-center shrink-0">
                          <PackageMinus className="w-4 h-4 text-destructive" />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              )}
              {invAlerts.lowStockCount > 0 && (
                <Link to="/inventory">
                  <Card className="h-full cursor-pointer border-l-4 border-l-orange-500 transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.97]">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-foreground font-bold">Low Stock</p>
                          <p className="text-sm md:text-base font-extrabold tabular-nums mt-1 text-orange-600 leading-tight">{invAlerts.lowStockCount} items</p>
                          <p className="text-[11px] text-foreground font-semibold mt-0.5">Below minimum stock level</p>
                        </div>
                        <div className="w-9 h-9 rounded-xl bg-orange-500/10 flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4 text-orange-600" />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              )}
              {invAlerts.expiryCount > 0 && (
                <Link to="/inventory">
                  <Card className="h-full cursor-pointer border-l-4 border-l-amber-500 transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.97]">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-foreground font-bold">Expiring Soon</p>
                          <p className="text-sm md:text-base font-extrabold tabular-nums mt-1 text-amber-600 leading-tight">{invAlerts.expiryCount} items</p>
                          <p className="text-[11px] text-foreground font-semibold mt-0.5">Expiring within 30 days</p>
                        </div>
                        <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
                          <Clock className="w-4 h-4 text-amber-600" />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* ── Treatment & Clinical Stats ────────────────────────────── */}
        {treatmentCards.length > 0 && (
          <div>
            <h2 className="text-xs font-extrabold text-foreground mb-2.5 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-primary rounded-full inline-block" />
              Treatment &amp; Clinical
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {treatmentCards.map((s) => {
                const Icon = s.icon;
                return (
                  <Link key={s.label} to={s.to} className="h-full">
                    <Card
                      className={`h-full cursor-pointer border-l-4 ${s.borderColor} transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.97]`}
                    >
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-foreground font-bold truncate">{s.label}</p>
                            <p className={`text-sm md:text-base font-extrabold tabular-nums mt-1 whitespace-nowrap ${s.valueColor} leading-tight`}>
                              {s.value}
                            </p>
                            <p className="text-[11px] text-foreground font-semibold mt-0.5 truncate">{s.sub}</p>
                          </div>
                          <div className={`w-9 h-9 rounded-xl ${s.iconBg} flex items-center justify-center shrink-0`}>
                            <Icon className={`w-4 h-4 ${s.iconColor}`} />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Quick Access ─────────────────────────────────────────── */}
        <div>
          <h2 className="text-xs font-extrabold text-foreground mb-2.5 uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-primary rounded-full inline-block" />
            {t('dashboard.quickAccess')}
          </h2>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
            {quickLinks.map((l) => {
              const Icon = l.icon;
              return (
                <Link key={l.path} to={l.path}>
                  <div className="group flex flex-col items-center gap-2 p-3 border border-border rounded-xl bg-card hover:border-primary/40 hover:shadow-sm hover:-translate-y-0.5 transition-all duration-150 text-center h-full">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 group-hover:bg-primary/20 flex items-center justify-center transition-colors">
                      <Icon className="w-4 h-4 text-primary" />
                    </div>
                    <span className="text-xs font-bold text-foreground leading-tight text-balance">{l.label}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        {/* ── Yearly Summary Cards — admin only ─────────────────────── */}
        {canViewFinancials(role) && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {yearlyLoading
              ? [1,2,3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)
              : [
                  { label: `Total Revenue ${new Date().getFullYear()}`, value: fmt(yearlyStats.revenue), color: 'text-primary', sub: 'Lab Tests + Treatments + Drug Sales + Other' },
                  { label: `Total Expenses ${new Date().getFullYear()}`, value: fmt(yearlyStats.expenses), color: 'text-blue-600', sub: 'All expense categories' },
                  { label: `Net Profit ${new Date().getFullYear()}`, value: (yearlyStats.profit >= 0 ? '+' : '') + fmt(yearlyStats.profit), color: yearlyStats.profit >= 0 ? 'text-green-600' : 'text-destructive', sub: 'Revenue − Expenses' },
                ].map(card => (
                  <Card key={card.label} className="border border-border shadow-sm">
                    <CardContent className="py-3 px-4">
                      <p className="text-xs text-muted-foreground text-pretty">{card.label}</p>
                      <p className={`text-sm md:text-base font-bold mt-0.5 whitespace-nowrap ${card.color}`}>TZS {card.value}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{card.sub}</p>
                    </CardContent>
                  </Card>
                ))
            }
          </div>
        )}

        {/* ── Charts — admin only ────────────────────────────────── */}
        {canViewFinancials(role) && (
          <>
            {/* ── Previous Months Revenue — collapsible ──────────── */}
            <div className="border border-border rounded-lg overflow-hidden shadow-sm">
              <button
                className="w-full flex items-center justify-between px-4 py-3 bg-muted/50 hover:bg-muted transition-colors text-left"
                onClick={() => setShowPrevMonths(v => !v)}
              >
                <div className="flex items-center gap-2">
                  <CalendarRange className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-sm font-bold text-foreground">Previous Months Revenue</span>
                  <span className="text-xs text-muted-foreground font-normal">(last 11 months)</span>
                </div>
                {showPrevMonths
                  ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
                  : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
              </button>
              {showPrevMonths && (
                <div className="bg-card p-3">
                  {loading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full bg-muted" />)}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border">
                            <th className="text-left py-2 px-2 font-semibold text-muted-foreground whitespace-nowrap">Month</th>
                            <th className="text-right py-2 px-2 font-semibold text-muted-foreground whitespace-nowrap">Revenue</th>
                            <th className="text-right py-2 px-2 font-semibold text-muted-foreground whitespace-nowrap">Expenses</th>
                            <th className="text-right py-2 px-2 font-semibold text-muted-foreground whitespace-nowrap">Profit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {/* Skip the last entry (current month) — show only previous 11 */}
                          {monthlyData.slice(0, -1).reverse().map((row) => (
                            <tr key={row.month} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                              <td className="py-2 px-2 font-medium whitespace-nowrap">{row.month}</td>
                              <td className="py-2 px-2 text-right tabular-nums text-[hsl(var(--success))] font-semibold whitespace-nowrap">
                                {Math.round(row.revenue).toLocaleString()}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums text-destructive whitespace-nowrap">
                                {Math.round(row.expenses).toLocaleString()}
                              </td>
                              <td className={`py-2 px-2 text-right tabular-nums font-semibold whitespace-nowrap ${row.profit >= 0 ? 'text-primary' : 'text-destructive'}`}>
                                {Math.round(row.profit).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            {/* 7-day revenue trend */}
            <Card className="border border-border shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-primary" />
                  Revenue – Last 7 Days
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <Skeleton className="h-48 w-full bg-muted" />
                ) : (
                  <div className="w-full min-w-0 overflow-hidden">
                    <ResponsiveContainer width="100%" height={200}>
                      <LineChart data={weeklyChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                        <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                        <YAxis
                          tick={{ fontSize: 10 }}
                          tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}
                          width={38}
                        />
                        <Tooltip
                          formatter={(value: number) => [`TZS ${value.toLocaleString()}`, 'Revenue']}
                          contentStyle={{ fontSize: 12 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="revenue"
                          name="Revenue"
                          stroke="hsl(var(--primary))"
                          strokeWidth={2}
                          dot={{ r: 3, fill: 'hsl(var(--primary))' }}
                          activeDot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 12-month revenue/expenses/profit trend */}
            <Card className="border border-border shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <CalendarRange className="w-4 h-4 text-primary" />
                  Revenue – Last 12 Months
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <Skeleton className="h-48 w-full bg-muted" />
                ) : (
                  <div className="w-full min-w-0 overflow-hidden">
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={monthlyData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis
                          tick={{ fontSize: 10 }}
                          tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v)}
                          width={38}
                        />
                        <Tooltip
                          formatter={(value: number) => [`TZS ${value.toLocaleString()}`, undefined]}
                          contentStyle={{ fontSize: 12 }}
                        />
                        <Legend layout="horizontal" wrapperStyle={{ paddingTop: 6, fontSize: 11 }} />
                        <Bar dataKey="revenue"  name="Revenue"  fill="hsl(var(--primary))"    radius={[3, 3, 0, 0]} />
                        <Bar dataKey="expenses" name="Expenses" fill="hsl(var(--destructive))" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="profit"   name="Profit"   fill="hsl(var(--success))"    radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

          </div>
          </>
        )}

        {/* ── Top 5 Expense Categories ─────────────────────────────── */}
        {canAccessExpenses(role) && topExpenseCategories.length > 0 && (
          <Card className="border border-border shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-destructive" />
                Top 5 Expense Categories
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 pb-3">
              <div className="space-y-2">
                {loading
                  ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full bg-muted" />)
                  : topExpenseCategories.map((cat, i) => (
                    <div key={cat.category} className="flex items-center gap-3">
                      <span className="text-xs tabular-nums text-muted-foreground w-4 shrink-0">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-xs font-medium truncate">{cat.category}</span>
                          <span className="text-xs tabular-nums text-destructive font-semibold shrink-0 ml-2">
                            TZS {cat.total.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-destructive/70 rounded-full"
                            style={{ width: `${cat.pct}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground w-8 text-right shrink-0">{cat.pct}%</span>
                    </div>
                  ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Financial Debug Panel — admin only ───────────────────── */}
        {isAdmin(profile?.role) && canViewFinancials(role) && (
          <FinancialDebugPanel branchId={selectedBranchId ?? null} />
        )}

        {/* ── Medication doses widget ───────────────────────────────── */}
        {canAccessPayments(role) && <MedicationWidget />}

        {/* ── Recent patients ───────────────────────────────────────── */}        {recentPatients.length > 0 && (
          <Card className="border border-border shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  {t('dashboard.recentPatients')}
                </CardTitle>
                <Link to="/patients">
                  <Button variant="ghost" size="sm" className="h-7 text-xs font-bold text-primary hover:bg-primary/10">
                    {t('action.viewAll')}
                  </Button>
                </Link>
              </div>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {recentPatients.map((p, i) => (
                <Link key={p.id} to={`/patients/${p.id}`}>
                  <div
                    className={`flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors ${
                      i > 0 ? 'border-t border-border' : ''
                    }`}
                  >
                    {/* Use lab logo instead of text initial */}
                    <div className="w-8 h-8 rounded-full border border-primary/20 shrink-0 overflow-hidden shadow-sm">
                      <img
                        src={labSettings.logo}
                        alt="Lab"
                        className="w-full h-full object-cover"
                        style={{ display: 'block' }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold truncate">{p.full_name}</p>
                      <p className="text-xs text-foreground font-bold tabular-nums font-mono">{p.patient_id}</p>
                    </div>
                    <p className="text-xs text-foreground font-bold shrink-0 tabular-nums">
                      {new Date(p.created_at).toLocaleDateString('en-GB')}
                    </p>
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </MainLayout>
  );
}

