/**
 * RevenueDashboardPage
 *
 * Revenue KPI cards (today / this week / this month) + Revenue History table.
 * Source: bills table (payment_status = 'paid') ONLY — "completed paid invoices".
 *
 * History table columns: Date | Patients | Tests | Revenue (TZS)
 * Grouped by calendar date (bills.created_at::date).
 *
 * Exports: Print · PDF · Excel · CSV
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import AccessDenied from '@/components/common/AccessDenied';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  TrendingUp, CalendarDays, CalendarRange, BarChart3,
  Download, Printer, FileSpreadsheet, FileText, RefreshCw,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { canViewFinancials } from '@/lib/permissions';
import {
  today as engineToday, fetchPeriodFinancials,
  tzDayStart, tzDayEnd,
} from '@/lib/financialEngine';

// ── Local date helpers (display only — NOT used for DB queries) ───────────────

function localToday(): string {
  return engineToday();
}

function localWeekStart(): string {
  const d = new Date();
  d.setDate(d.getDate() - 6);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

function localMonthStart(): string {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    '01',
  ].join('-');
}

/** Last day of the current calendar month using the browser's local date */
function localMonthEnd(): string {
  const d   = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(last).padStart(2, '0'),
  ].join('-');
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface HistoryRow {
  date: string;        // 'YYYY-MM-DD'
  patients: number;    // distinct patient_ids
  tests: number;       // sum of test_orders linked to these bills
  labTests: number;    // revenue from bills
  treatments: number;  // revenue from treatment_payments
  medicine: number;    // revenue from other_payments (Drug Sale)
  others: number;      // revenue from other_payments (non-drug)
  revenue: number;     // total = labTests + treatments + medicine + others
}

type QuickFilter = 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'custom';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return 'TZS ' + Math.round(n).toLocaleString('en-TZ');
}

function fmtShort(n: number) {
  return Math.round(n).toLocaleString('en-TZ');
}

function fmtDate(s: string) {
  return new Date(s + 'T00:00:00').toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function RevenueDashboardPage() {
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { paymentVersion } = useFinancialRefresh();
  const { settings: lab } = useLabSettings();
  const tableRef = useRef<HTMLDivElement>(null);

  // ── KPI state ─────────────────────────────────────────────────────
  const [kpi, setKpi] = useState({ daily: 0, weekly: 0, monthly: 0 });
  const [kpiLoading, setKpiLoading] = useState(true);

  // ── History filter state ───────────────────────────────────────────
  const now = localToday();
  const mStart = localMonthStart();
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('thisMonth');
  const [customFrom, setCustomFrom]   = useState(addDays(now, -6));
  const [customTo,   setCustomTo]     = useState(now);
  const [rows,       setRows]         = useState<HistoryRow[]>([]);
  const [loading,    setLoading]      = useState(false);

  if (!canViewFinancials(profile?.role)) return <AccessDenied />;

  // Compute active date range from quickFilter
  const { from, to } = (() => {
    const todayStr = localToday();
    if (quickFilter === 'today')     return { from: todayStr, to: todayStr };
    if (quickFilter === 'yesterday') return { from: addDays(todayStr, -1), to: addDays(todayStr, -1) };
    if (quickFilter === 'last7')     return { from: addDays(todayStr, -6), to: todayStr };
    if (quickFilter === 'thisMonth') return { from: mStart, to: localMonthEnd() };
    return { from: customFrom, to: customTo };
  })();

  // ── KPI fetch: today / this week / this month ─────────────────────
  // Uses fetchPeriodFinancials (the single source of truth) so KPI cards
  // include lab tests + treatment payments + other payments, all correctly
  // deduplicated — same logic as the main Dashboard revenue cards.
  const fetchKPI = useCallback(async () => {
    setKpiLoading(true);
    try {
      const todayStr = localToday();
      const weekFrom = localWeekStart();
      const mStart   = localMonthStart();
      const mEnd     = localMonthEnd();
      const bid      = selectedBranchId ?? null;

      const [dayFin, weekFin, monthFin] = await Promise.all([
        fetchPeriodFinancials(todayStr, todayStr, bid),
        fetchPeriodFinancials(weekFrom, todayStr, bid),
        fetchPeriodFinancials(mStart, mEnd, bid),
      ]);

      setKpi({
        daily:   dayFin.totalRevenue,
        weekly:  weekFin.totalRevenue,
        monthly: monthFin.totalRevenue,
      });
    } catch (e) {
      console.error('[RevenueDashboard] KPI fetch failed:', e);
      toast.error('Failed to load revenue KPIs');
    } finally {
      setKpiLoading(false);
    }
  }, [selectedBranchId]);

  // ── History fetch: per-day aggregation ────────────────────────────
  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const bid = selectedBranchId ?? null;
      const bf = <T,>(q: T): T => bid ? (q as any).eq('branch_id', bid) : q;

      // Fetch all revenue sources in parallel — same sources as fetchPeriodFinancials
      const [
        { data: bills,      error: billErr  },
        { data: treatRows,  error: treatErr },
        { data: otherRows,  error: otherErr },
      ] = await Promise.all([
        // 1. Paid lab bills (timestamptz) — use +03:00 boundaries so PostgreSQL
        //    correctly converts to UTC regardless of browser timezone
        bf(supabase.from('bills').select('id, total_amount, created_at, patient_id')
          .eq('payment_status', 'paid')
          .gte('created_at', tzDayStart(from))
          .lte('created_at', tzDayEnd(to))),
        // 2. Treatment payments — include other_payment_id for dedup
        bf(supabase.from('treatment_payments').select('amount_paid, payment_date, other_payment_id')
          .gt('amount_paid', 0)
          .gte('payment_date', from)
          .lte('payment_date', to)),
        // 3. All other_payments — include id + service_type for dedup and classification
        bf(supabase.from('other_payments').select('id, amount, payment_date, service_type')
          .gte('payment_date', from)
          .lte('payment_date', to)),
      ]);
      if (billErr)  throw billErr;
      if (treatErr) throw treatErr;
      if (otherErr) throw otherErr;

      const billList  = (bills     ?? []) as { id: string; total_amount: number; created_at: string; patient_id: string }[];
      const treatList = (treatRows ?? []) as { amount_paid: number; payment_date: string; other_payment_id: string | null }[];
      const allOthers = (otherRows ?? []) as { id: string; amount: number; payment_date: string; service_type: string | null }[];

      // Deduplicate: remove other_payment entries linked to treatment_payments
      const linkedOpIds = new Set(treatList.map(t => t.other_payment_id).filter(Boolean) as string[]);
      const otherList   = allOthers.filter(o => !linkedOpIds.has(o.id));

      if (billList.length === 0 && treatList.length === 0 && otherList.length === 0) {
        setRows([]);
        setLoading(false);
        return;
      }

      // Fetch test counts per bill_id in one query
      const billIds = billList.map(b => b.id);
      const testCountMap = new Map<string, number>();
      if (billIds.length > 0) {
        const { data: testRows, error: testErr } = await supabase
          .from('test_orders')
          .select('bill_id')
          .in('bill_id', billIds);
        if (testErr) throw testErr;
        for (const t of (testRows ?? []) as { bill_id: string }[]) {
          testCountMap.set(t.bill_id, (testCountMap.get(t.bill_id) ?? 0) + 1);
        }
      }

      const tz = 'Africa/Dar_es_Salaam';
      const tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz });

      // Aggregate by date with per-category breakdown
      const dateMap = new Map<string, {
        patientsSet: Set<string>; tests: number;
        labTests: number; treatments: number; medicine: number; others: number;
      }>();
      const getEntry = (date: string) => {
        if (!dateMap.has(date)) dateMap.set(date, {
          patientsSet: new Set(), tests: 0,
          labTests: 0, treatments: 0, medicine: 0, others: 0,
        });
        return dateMap.get(date)!;
      };

      for (const b of billList) {
        const date = tzFmt.format(new Date(b.created_at));
        const e = getEntry(date);
        if (b.patient_id) e.patientsSet.add(b.patient_id);
        e.tests    += testCountMap.get(b.id) ?? 0;
        e.labTests += Number(b.total_amount ?? 0);
      }
      for (const t of treatList) {
        getEntry(t.payment_date).treatments += Number(t.amount_paid ?? 0);
      }
      for (const o of otherList) {
        const amt = Number(o.amount ?? 0);
        const st  = (o.service_type ?? '').toLowerCase();
        const isMedicine = st.includes('drug') || st.includes('medicine') ||
          st.includes('pharmacy') || st.includes('dawa') || st.includes('madawa');
        const e = getEntry(o.payment_date);
        if (isMedicine) e.medicine += amt;
        else            e.others   += amt;
      }

      const result: HistoryRow[] = Array.from(dateMap.entries())
        .map(([date, d]) => ({
          date,
          patients:   d.patientsSet.size,
          tests:      d.tests,
          labTests:   d.labTests,
          treatments: d.treatments,
          medicine:   d.medicine,
          others:     d.others,
          revenue:    d.labTests + d.treatments + d.medicine + d.others,
        }))
        .sort((a, b) => b.date.localeCompare(a.date));

      setRows(result);
    } catch (e) {
      console.error('[RevenueDashboard] History fetch failed:', e);
      toast.error('Failed to load revenue history');
    } finally {
      setLoading(false);
    }
  }, [from, to, selectedBranchId]);

  useEffect(() => { fetchKPI(); fetchHistory(); }, [fetchKPI, fetchHistory, paymentVersion]);

  // ── Totals ────────────────────────────────────────────────────────
  const totalPatients  = rows.reduce((s, r) => s + r.patients,   0);
  const totalTests     = rows.reduce((s, r) => s + r.tests,      0);
  const totalLabTests  = rows.reduce((s, r) => s + r.labTests,   0);
  const totalTreatments= rows.reduce((s, r) => s + r.treatments, 0);
  const totalMedicine  = rows.reduce((s, r) => s + r.medicine,   0);
  const totalOthers    = rows.reduce((s, r) => s + r.others,     0);
  const totalRevenue   = rows.reduce((s, r) => s + r.revenue,    0);

  // ── Export helpers ────────────────────────────────────────────────
  const labName = lab.lab_name ?? 'Lab';
  const periodLabel = quickFilter === 'today'     ? 'Today'
    : quickFilter === 'yesterday' ? 'Yesterday'
    : quickFilter === 'last7'     ? 'Last 7 Days'
    : quickFilter === 'thisMonth' ? 'This Month'
    : `${from} to ${to}`;

  const exportCSV = () => {
    try {
      const header = ['Date', 'Patients', 'Tests', 'Lab Tests (TZS)', 'Treatment (TZS)', 'Medicine (TZS)', 'Others (TZS)', 'Total Revenue (TZS)'];
      const body   = rows.map(r => [fmtDate(r.date), r.patients, r.tests, Math.round(r.labTests), Math.round(r.treatments), Math.round(r.medicine), Math.round(r.others), Math.round(r.revenue)]);
      const footer = ['TOTAL', totalPatients, totalTests, Math.round(totalLabTests), Math.round(totalTreatments), Math.round(totalMedicine), Math.round(totalOthers), Math.round(totalRevenue)];
      const csv    = [header, ...body, footer].map(row => row.join(',')).join('\n');
      const blob   = new Blob([csv], { type: 'text/csv' });
      const url    = URL.createObjectURL(blob);
      const a      = document.createElement('a');
      a.href = url;
      a.download = `${labName.replace(/\s+/g, '_')}_revenue_${from}_${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('CSV exported');
    } catch { toast.error('CSV export failed'); }
  };

  const exportExcel = () => {
    try {
      const data = [
        ['Date', 'Patients', 'Tests', 'Lab Tests (TZS)', 'Treatment (TZS)', 'Medicine (TZS)', 'Others (TZS)', 'Total Revenue (TZS)'],
        ...rows.map(r => [fmtDate(r.date), r.patients, r.tests, Math.round(r.labTests), Math.round(r.treatments), Math.round(r.medicine), Math.round(r.others), Math.round(r.revenue)]),
        ['TOTAL', totalPatients, totalTests, Math.round(totalLabTests), Math.round(totalTreatments), Math.round(totalMedicine), Math.round(totalOthers), Math.round(totalRevenue)],
      ];
      const ws = XLSX.utils.aoa_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Revenue History');
      XLSX.writeFile(wb, `${labName.replace(/\s+/g, '_')}_revenue_${from}_${to}.xlsx`);
      toast.success('Excel exported');
    } catch { toast.error('Excel export failed'); }
  };

  const exportPDF = async () => {
    try {
      const { default: jsPDF }    = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      doc.setFontSize(14);
      doc.text(`${labName} — Revenue History`, 14, 16);
      doc.setFontSize(10);
      doc.text(`Period: ${periodLabel}`, 14, 23);
      autoTable(doc, {
        startY: 28,
        head: [['Date', 'Pts', 'Tests', 'Lab Tests', 'Treatment', 'Medicine', 'Others', 'Total']],
        body: rows.map(r => [fmtDate(r.date), r.patients, r.tests, fmtShort(r.labTests), fmtShort(r.treatments), fmtShort(r.medicine), fmtShort(r.others), fmtShort(r.revenue)]),
        foot: [['TOTAL', String(totalPatients), String(totalTests), fmtShort(totalLabTests), fmtShort(totalTreatments), fmtShort(totalMedicine), fmtShort(totalOthers), fmtShort(totalRevenue)]],
        headStyles:  { fillColor: [59, 130, 246], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        footStyles:  { fillColor: [241, 245, 249], textColor: 30, fontStyle: 'bold', fontSize: 8 },
        bodyStyles:  { fontSize: 7 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 14, right: 14 },
        columnStyles: {
          3: { halign: 'right' }, 4: { halign: 'right' },
          5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' },
        },
      });
      doc.save(`${labName.replace(/\s+/g, '_')}_revenue_${from}_${to}.pdf`);
      toast.success('PDF exported');
    } catch (e) { console.error(e); toast.error('PDF export failed'); }
  };

  const handlePrint = () => {
    try {
      const html = `
        <html><head><title>${labName} — Revenue History</title>
        <style>
          @page{size:A4 landscape;margin:14mm 12mm}
          body { font-family: Arial,sans-serif; font-size: 9px; margin: 0; color:#111; }
          h2 { font-size: 13px; margin-bottom: 3px; }
          p  { font-size: 9px; color: #666; margin-bottom: 10px; }
          table { width: 100%; border-collapse: collapse; font-size: 8.5px; }
          thead tr { background: #3b82f6; color: #fff; }
          th, td { border: 1px solid #ddd; padding: 4px 6px; }
          th { font-weight: 700; }
          th:first-child, td:first-child { text-align: left; }
          th:not(:first-child), td:not(:first-child) { text-align: right; }
          tbody tr:nth-child(even) { background: #f8fafc; }
          tfoot td { background: #f1f5f9; font-weight: bold; border-top: 2px solid #999; }
          @media print { button { display: none; } }
        </style></head><body>
        <h2>${labName} — Revenue History</h2>
        <p>Period: ${periodLabel}</p>
        <table>
          <thead><tr>
            <th>Date</th><th>Pts</th><th>Tests</th>
            <th>Lab Tests</th><th>Treatment</th><th>Medicine</th><th>Others</th>
            <th>Total (TZS)</th>
          </tr></thead>
          <tbody>
            ${rows.map(r => `<tr>
              <td>${fmtDate(r.date)}</td>
              <td>${r.patients}</td><td>${r.tests}</td>
              <td>${fmtShort(r.labTests)}</td><td>${fmtShort(r.treatments)}</td>
              <td>${fmtShort(r.medicine)}</td><td>${fmtShort(r.others)}</td>
              <td>${fmtShort(r.revenue)}</td>
            </tr>`).join('')}
          </tbody>
          <tfoot><tr>
            <td><strong>TOTAL</strong></td>
            <td>${totalPatients}</td><td>${totalTests}</td>
            <td>${fmtShort(totalLabTests)}</td><td>${fmtShort(totalTreatments)}</td>
            <td>${fmtShort(totalMedicine)}</td><td>${fmtShort(totalOthers)}</td>
            <td>${fmtShort(totalRevenue)}</td>
          </tr></tfoot>
        </table>
        </body></html>`;

      // Use hidden iframe — immune to popup blockers
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;border:none;visibility:hidden';
      document.body.appendChild(iframe);
      const iDoc = iframe.contentWindow?.document;
      if (!iDoc) { toast.error('Print failed — please try again'); return; }
      iDoc.open(); iDoc.write(html); iDoc.close();
      iframe.contentWindow?.focus();
      setTimeout(() => {
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 300);
      toast.success('Opening print dialog…');
    } catch (e) { console.error(e); toast.error('Print failed'); }
  };

  // ── KPI cards config ──────────────────────────────────────────────
  const kpiCards = [
    {
      label: "Today's Revenue",
      sublabel: 'Paid invoices today',
      value: kpi.daily,
      icon: TrendingUp,
      period: 'today',
    },
    {
      label: 'Weekly Revenue',
      sublabel: 'Siku 7 zilizopita (rolling)',
      value: kpi.weekly,
      icon: CalendarDays,
      period: 'week',
    },
    {
      label: 'Monthly Revenue',
      sublabel: 'This calendar month',
      value: kpi.monthly,
      icon: CalendarRange,
      period: 'month',
    },
  ];

  // ── Render ────────────────────────────────────────────────────────
  return (
    <MainLayout>
      <div className="space-y-5 p-4 md:p-6 max-w-5xl mx-auto">
        <PageHeader
          icon={BarChart3}
          title="Revenue Dashboard"
          subtitle="Income from completed paid invoices only"
          className="mb-0"
        />

        {/* ── KPI Cards ──────────────────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {kpiCards.map(c => {
            const Icon = c.icon;
            return (
              <Card key={c.label} className="border border-border shadow-sm">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-muted-foreground text-pretty">{c.label}</p>
                      {kpiLoading ? (
                        <Skeleton className="h-7 w-36 bg-muted mt-2" />
                      ) : (
                        <p className="text-xl font-extrabold tabular-nums text-primary mt-1.5 whitespace-nowrap">{fmt(c.value)}</p>
                      )}
                      <p className="text-[11px] text-muted-foreground mt-1">{c.sublabel}</p>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 text-primary" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* ── Revenue History ────────────────────────────────────── */}
        <Card className="border border-border shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2 shrink-0">
                <BarChart3 className="w-4 h-4 text-primary" />
                Revenue History
              </CardTitle>

              {/* Quick filter pills */}
              <div className="flex flex-wrap gap-1.5 md:ml-2">
                {([
                  { key: 'today',     label: 'Today' },
                  { key: 'yesterday', label: 'Yesterday' },
                  { key: 'last7',     label: 'Last 7 Days' },
                  { key: 'thisMonth', label: 'This Month' },
                  { key: 'custom',    label: 'Custom' },
                ] as { key: QuickFilter; label: string }[]).map(f => (
                  <button
                    key={f.key}
                    onClick={() => setQuickFilter(f.key)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                      quickFilter === f.key
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:bg-muted/80'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Refresh */}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 shrink-0 md:ml-auto"
                onClick={() => { fetchKPI(); fetchHistory(); }}
                disabled={loading || kpiLoading}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${(loading || kpiLoading) ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            {/* Custom date range */}
            {quickFilter === 'custom' && (
              <div className="flex flex-wrap gap-3 items-end pt-2">
                <div className="space-y-1">
                  <Label className="text-xs">From</Label>
                  <Input
                    type="date"
                    value={customFrom}
                    max={customTo}
                    onChange={e => setCustomFrom(e.target.value)}
                    className="h-8 text-xs w-36"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">To</Label>
                  <Input
                    type="date"
                    value={customTo}
                    min={customFrom}
                    max={engineToday()}
                    onChange={e => setCustomTo(e.target.value)}
                    className="h-8 text-xs w-36"
                  />
                </div>
              </div>
            )}

            {/* Export buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={handlePrint}
                disabled={loading || rows.length === 0}
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={exportPDF}
                disabled={loading || rows.length === 0}
              >
                <FileText className="w-3.5 h-3.5" />
                PDF
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={exportExcel}
                disabled={loading || rows.length === 0}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={exportCSV}
                disabled={loading || rows.length === 0}
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-2 p-4">
                {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-10 bg-muted" />)}
              </div>
            ) : rows.length === 0 ? (
              <div className="py-14 text-center space-y-1">
                <BarChart3 className="w-8 h-8 mx-auto mb-2 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground font-medium">No paid invoices in this period</p>
                <p className="text-xs text-muted-foreground">Try a different date range or filter.</p>
              </div>
            ) : (
              <div className="overflow-x-auto" ref={tableRef}>
                <table className="w-full text-xs whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-border bg-muted/40">
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground">Date</th>
                      <th className="text-right px-3 py-3 font-semibold text-muted-foreground">Patients</th>
                      <th className="text-right px-3 py-3 font-semibold text-muted-foreground">Tests</th>
                      <th className="text-right px-3 py-3 font-semibold text-primary/70">Lab Tests</th>
                      <th className="text-right px-3 py-3 font-semibold text-blue-600 dark:text-blue-400">Treatment</th>
                      <th className="text-right px-3 py-3 font-semibold text-emerald-600 dark:text-emerald-400">Medicine</th>
                      <th className="text-right px-3 py-3 font-semibold text-violet-600 dark:text-violet-400">Others</th>
                      <th className="text-right px-4 py-3 font-semibold text-muted-foreground">Total (TZS)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr
                        key={r.date}
                        className={`border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors ${
                          i % 2 === 1 ? 'bg-muted/15' : ''
                        }`}
                      >
                        <td className="px-4 py-2.5 font-medium">{fmtDate(r.date)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.patients}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.tests}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-primary/80">
                          {r.labTests > 0 ? fmtShort(r.labTests) : <span className="text-muted-foreground/40">—</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-blue-600 dark:text-blue-400">
                          {r.treatments > 0 ? fmtShort(r.treatments) : <span className="text-muted-foreground/40">—</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                          {r.medicine > 0 ? fmtShort(r.medicine) : <span className="text-muted-foreground/40">—</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-violet-600 dark:text-violet-400">
                          {r.others > 0 ? fmtShort(r.others) : <span className="text-muted-foreground/40">—</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-bold text-foreground">
                          {fmtShort(r.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/40">
                      <td className="px-4 py-2.5 font-bold">TOTAL — {rows.length} day{rows.length !== 1 ? 's' : ''}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold">{totalPatients}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold">{totalTests}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold text-primary/80">{fmtShort(totalLabTests)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold text-blue-600 dark:text-blue-400">{fmtShort(totalTreatments)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{fmtShort(totalMedicine)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold text-violet-600 dark:text-violet-400">{fmtShort(totalOthers)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold text-primary whitespace-nowrap">{fmtShort(totalRevenue)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
