/**
 */
import { useEffect, useState, useCallback, useRef } from 'react';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { toast } from 'sonner';
import { BarChart3, Download, FileText, FileSpreadsheet, Printer, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { isAdmin } from '@/lib/permissions';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import AccessDenied from '@/components/common/AccessDenied';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import type { Branch } from '@/types/types';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  compressLogoImage, getCachedReport, cacheReport,
  triggerPdfDownload, sharePdf, openPdfForPrint,
  type ProgressUpdate, type PdfDownloadResult,
} from '@/lib/pdfUtils';
import PdfProgressModal from '@/components/common/PdfProgressModal';
import PdfResultBar from '@/components/common/PdfResultBar';
import {
  fetchYearlyBreakdown,
  reconcile,
  type PeriodFinancials,
} from '@/lib/financialEngine';

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];
const SHORT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

interface MonthData extends PeriodFinancials {
  month: string;
  shortMonth: string;
  monthNum: number;
}

const EMPTY_MONTH = (m: number): MonthData => ({
  month: MONTHS[m], shortMonth: SHORT_MONTHS[m], monthNum: m + 1,
  labTests: 0, treatments: 0, drugSales: 0, debtRecovered: 0, otherPayments: 0,
  medicineSales: 0, totalRevenue: 0, expenses: 0, profit: 0,
});

function fmt(n: number) {
  return new Intl.NumberFormat('en-TZ', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
}

export default function MonthlyFinancialPage() {
  const { profile } = useAuth();
  const { branches } = useBranch();
  const { paymentVersion } = useFinancialRefresh();
  const { settings: lab } = useLabSettings();

  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [data, setData] = useState<MonthData[]>(MONTHS.map((_, i) => EMPTY_MONTH(i)));
  const [reconciliationWarning, setReconciliationWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pdfProgress, setPdfProgress] = useState<ProgressUpdate | null>(null);
  const [pdfResult,   setPdfResult]   = useState<PdfDownloadResult | null>(null);
  const [printLoading, setPrintLoading] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  if (!isAdmin(profile?.role) && profile?.role !== 'branch_admin') return <AccessDenied />;

  const fetchData = useCallback(async () => {
    setLoading(true);
    setReconciliationWarning(null);
    try {
      const bid = branchFilter === 'all' ? null : branchFilter;
      const engineResults = await fetchYearlyBreakdown(year, bid);
      const months: MonthData[] = MONTHS.map((_, i) => ({ ...EMPTY_MONTH(i), ...engineResults[i] }));
      setData(months);

      const annualTotals = months.reduce(
        (acc, m) => ({
          labTests:      acc.labTests      + m.labTests,
          treatments:    acc.treatments    + m.treatments,
          drugSales:     acc.drugSales     + m.drugSales,
          debtRecovered: acc.debtRecovered + m.debtRecovered,
          otherPayments: acc.otherPayments + m.otherPayments,
          medicineSales: 0,
          totalRevenue:  acc.totalRevenue  + m.totalRevenue,
          expenses:      acc.expenses      + m.expenses,
          profit:        acc.profit        + m.profit,
        }),
        { labTests: 0, treatments: 0, drugSales: 0, debtRecovered: 0, otherPayments: 0, medicineSales: 0, totalRevenue: 0, expenses: 0, profit: 0 },
      );
      const rec = reconcile(annualTotals);
      if (rec.mismatch) {
        setReconciliationWarning(
          `Revenue mismatch: components sum TZS ${fmt(rec.componentSum)} ≠ displayed TZS ${fmt(rec.displayedRevenue)} (Δ ${fmt(rec.delta)})`,
        );
      }
    } catch {
      toast.error('Failed to load financial data.');
    } finally {
      setLoading(false);
    }
  }, [year, branchFilter]);

  useEffect(() => { fetchData(); }, [fetchData, paymentVersion]);

  const totals = data.reduce(
    (acc, m) => ({
      labTests:      acc.labTests      + m.labTests,
      treatments:    acc.treatments    + m.treatments,
      drugSales:     acc.drugSales     + m.drugSales,
      debtRecovered: acc.debtRecovered + m.debtRecovered,
      otherPayments: acc.otherPayments + m.otherPayments,
      medicineSales: 0,
      totalRevenue:  acc.totalRevenue  + m.totalRevenue,
      expenses:      acc.expenses      + m.expenses,
      profit:        acc.profit        + m.profit,
    }),
    { labTests: 0, treatments: 0, drugSales: 0, debtRecovered: 0, otherPayments: 0, medicineSales: 0, totalRevenue: 0, expenses: 0, profit: 0 },
  );

  const branchLabel = branchFilter === 'all'
    ? 'All Branches'
    : (branches.find((b: Branch) => b.id === branchFilter)?.name ?? 'Selected Branch');

  const generatedDate = new Date().toLocaleDateString('en-TZ', {
    day: '2-digit', month: 'long', year: 'numeric',
  });

  // Table column definitions
  const TABLE_COLS = [
    { key: 'month',        label: 'Month',            right: false },
    { key: 'labTests',     label: 'Lab Tests',         right: true },
    { key: 'treatments',   label: 'Treatments',        right: true },
    { key: 'drugSales',    label: 'Drug Sales',        right: true },
    { key: 'debtRecovered',label: 'Debt Recovered',    right: true },
    { key: 'otherPayments',label: 'Other Income',      right: true },
    { key: 'totalRevenue', label: 'Total Revenue',     right: true, highlight: true },
    { key: 'expenses',     label: 'Expenses',          right: true },
    { key: 'profit',       label: 'Net Profit',        right: true },
  ] as const;

  const profitColor = (v: number) => v >= 0 ? 'text-green-600 dark:text-green-400' : 'text-destructive';

  // ── CSV Export ───────────────────────────────────────────────────────────────
  const exportCSV = () => {
    try {
      const headers = TABLE_COLS.map(c => `"${c.label} (TZS)"`).join(',');
      const bodyRows = data.map(m =>
        TABLE_COLS.map(c => {
          if (c.key === 'month') return `"${m.month}"`;
          return String(m[c.key as keyof MonthData] as number);
        }).join(',')
      );
      const totalRow = TABLE_COLS.map(c => {
        if (c.key === 'month') return '"ANNUAL TOTAL"';
        return String(totals[c.key as keyof typeof totals] ?? 0);
      }).join(',');
      const meta = [`"${lab.lab_name}"`, `"Branch: ${branchLabel}"`, `"Year: ${year}"`, `"Generated: ${generatedDate}"`];
      const csv = [...meta, '', headers, ...bodyRows, '', totalRow].join('\r\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `financial-${year}-${branchFilter}.csv`;
      document.body.appendChild(link); link.click();
      document.body.removeChild(link); URL.revokeObjectURL(url);
      toast.success('Report exported successfully');
    } catch { toast.error('CSV export failed.'); }
  };

  // ── Excel Export ─────────────────────────────────────────────────────────────
  const exportExcel = () => {
    try {
      const header = TABLE_COLS.map(c => c.label + (c.key !== 'month' ? ' (TZS)' : ''));
      const bodyRows = data.map(m => TABLE_COLS.map(c => c.key === 'month' ? m.month : m[c.key as keyof MonthData] as number));
      const totalRow = TABLE_COLS.map(c => c.key === 'month' ? 'ANNUAL TOTAL' : totals[c.key as keyof typeof totals] ?? 0);
      const wsData = [
        [lab.lab_name], [`Branch: ${branchLabel}`], [`Year: ${year}`], [`Generated: ${generatedDate}`],
        [], header, ...bodyRows, [], totalRow,
      ];
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      ws['!cols'] = TABLE_COLS.map((_c, i) => ({ wch: i === 0 ? 14 : 16 }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Monthly Financial');
      XLSX.writeFile(wb, `financial-${year}-${branchFilter}.xlsx`);
      toast.success('Report exported successfully');
    } catch { toast.error('Excel export failed.'); }
  };

  // ── PDF Export ────────────────────────────────────────────────────────────────
  const exportPDF = async () => {
    const cacheKey = `monthly-financial:${year}:${branchFilter}`;
    const cached = getCachedReport(cacheKey);
    if (cached) {
      const filename = `financial-${year}-${branchFilter}.pdf`;
      const result = triggerPdfDownload(cached, filename);
      setPdfResult(result);
      toast.success(`PDF downloaded — ${filename}`);
      return;
    }

    setPdfProgress({ label: 'Initialising…', percent: 0 });
    try {
      setPdfProgress({ label: 'Compressing logo…', percent: 10 });
      await Promise.resolve();
      const logo = lab.logo ? await compressLogoImage(lab.logo) : null;

      setPdfProgress({ label: 'Building document…', percent: 30 });
      await Promise.resolve();

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pw = doc.internal.pageSize.getWidth();
      let y = 15;

      if (logo) { doc.addImage(logo, 'JPEG', 14, 8, 16, 16, undefined, 'FAST'); }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
      doc.text(lab.lab_name || 'ILAKIZA HEALTH LAB SYSTEM', pw / 2, y, { align: 'center' });
      y += 7;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      if (lab.motto) { doc.text(lab.motto, pw / 2, y, { align: 'center' }); y += 5; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
      doc.text(`Monthly Financial Analysis — ${year}`, pw / 2, y, { align: 'center' });
      y += 6;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(`Branch: ${branchLabel}`, 14, y);
      doc.text(`Generated: ${generatedDate}`, pw - 14, y, { align: 'right' });
      y += 8;
      doc.setDrawColor(180, 180, 180); doc.line(14, y, pw - 14, y); y += 4;

      setPdfProgress({ label: 'Building table…', percent: 55 });
      await Promise.resolve();

      const pdfHeaders = TABLE_COLS.map(c => c.label + (c.key !== 'month' ? '\n(TZS)' : ''));
      const pdfBody = [
        ...data.map(m => TABLE_COLS.map(c => {
          if (c.key === 'month') return m.month;
          const v = m[c.key as keyof MonthData] as number;
          const content = c.key === 'profit' ? (v >= 0 ? '+' : '') + fmt(v) : fmt(v);
          const style: Record<string, unknown> = { halign: 'right' };
          if (c.key === 'totalRevenue') style.fontStyle = 'bold';
          if (c.key === 'profit') { style.fontStyle = 'bold'; style.textColor = v >= 0 ? [22,163,74] : [220,38,38]; }
          return { content, styles: style };
        })),
        TABLE_COLS.map(c => {
          if (c.key === 'month') return { content: 'ANNUAL TOTAL', styles: { fontStyle: 'bold' } };
          const v = totals[c.key as keyof typeof totals] as number ?? 0;
          const content = c.key === 'profit' ? (v >= 0 ? '+' : '') + fmt(v) : fmt(v);
          const style: Record<string, unknown> = { halign: 'right', fontStyle: 'bold' };
          if (c.key === 'profit') style.textColor = v >= 0 ? [22,163,74] : [220,38,38];
          return { content, styles: style };
        }),
      ];

      autoTable(doc, {
        startY: y, head: [pdfHeaders], body: pdfBody,
        styles: { fontSize: 7.5 },
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', fontSize: 7 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: { 0: { cellWidth: 22 } },
      });

      setPdfProgress({ label: 'Finalising…', percent: 85 });
      await Promise.resolve();

      const bytes = doc.output('arraybuffer');
      cacheReport(cacheKey, bytes);
      const filename = `financial-${year}-${branchFilter}.pdf`;
      const result = triggerPdfDownload(bytes, filename);
      setPdfResult(result);
      toast.success(`PDF downloaded — ${filename}`);
    } catch (err) {
      console.error('PDF error:', err);
      toast.error('PDF generation failed.');
    } finally {
      setPdfProgress(null);
    }
  };

  const handlePrint = async () => {
    const cacheKey = `monthly-financial:${year}:${branchFilter}`;
    const filename = `financial-${year}-${branchFilter}.pdf`;
    setPrintLoading(true);
    const safetyTimer = setTimeout(() => { setPrintLoading(false); toast.error('Print timed out.'); }, 30_000);
    try {
      if (!getCachedReport(cacheKey)) await exportPDF();
      const bytes = getCachedReport(cacheKey);
      if (!bytes) throw new Error('PDF unavailable');
      const outcome = openPdfForPrint(bytes, filename);
      if (outcome === 'blocked') { triggerPdfDownload(bytes, filename); toast.info('Print preview unavailable. PDF downloaded.'); }
      else toast.success('PDF opened — use Share / ⋮ to Print');
    } catch (err) {
      console.error(err);
      const fallback = getCachedReport(cacheKey);
      if (fallback) { triggerPdfDownload(fallback, filename); toast.info('PDF downloaded.'); }
      else toast.error('Print failed.');
    } finally {
      clearTimeout(safetyTimer); setPrintLoading(false);
    }
  };

  const yearOptions = Array.from({ length: 5 }, (_, i) => currentYear - i);
  const chartData = data.map(m => ({ ...m, revenue: m.totalRevenue }));

  return (
    <MainLayout>
      <PdfProgressModal progress={pdfProgress} title="Generating Financial Report…" />
      <div ref={printRef} className="hidden" />

      <div className="space-y-4 p-4 md:p-6">
        {pdfResult && (
          <PdfResultBar
            result={pdfResult}
            onShare={() => sharePdf(getCachedReport(`monthly-financial:${year}:${branchFilter}`) ?? new ArrayBuffer(0), pdfResult.filename)}
            onDismiss={() => setPdfResult(null)}
          />
        )}
        <PageHeader
          title="Financial Analysis"
          subtitle="All revenue sources — Lab Tests, Treatments, Drug Sales, Debt Recovered & Other Income"
          icon={BarChart3}
        />

        {reconciliationWarning && (
          <div className="flex items-start gap-2 rounded-md border border-yellow-300 bg-yellow-50 dark:bg-yellow-950/30 dark:border-yellow-700 px-4 py-3 text-sm text-yellow-800 dark:text-yellow-300">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{reconciliationWarning}</span>
          </div>
        )}

        {/* Controls */}
        <div className="flex flex-wrap gap-3 items-center">
          <Select value={String(year)} onValueChange={v => setYear(Number(v))}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {yearOptions.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Branches Combined</SelectItem>
              {branches.map((b: Branch) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex flex-wrap gap-2 ml-auto">
            <Button variant="outline" size="sm" onClick={exportCSV} disabled={loading}>
              <Download className="w-4 h-4 mr-1" /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportExcel} disabled={loading}>
              <FileSpreadsheet className="w-4 h-4 mr-1" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={exportPDF} disabled={loading || !!pdfProgress}>
              <FileText className="w-4 h-4 mr-1" /> PDF
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint} disabled={loading || !!pdfProgress || printLoading}>
              <Printer className="w-4 h-4 mr-1" />
              {printLoading ? 'Preparing…' : 'Print'}
            </Button>
          </div>
        </div>

        {/* Annual KPI Cards */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[1,2,3,4].map(i => <Skeleton key={i} className="h-20" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: `Total Revenue (${year})`, value: `TZS ${fmt(totals.totalRevenue)}`, color: 'text-primary',                bold: true },
              { label: 'Lab Tests',               value: `TZS ${fmt(totals.labTests)}`,       color: 'text-foreground' },
              { label: 'Treatments',              value: `TZS ${fmt(totals.treatments)}`,     color: 'text-blue-600 dark:text-blue-400' },
              { label: 'Drug Sales',              value: `TZS ${fmt(totals.drugSales)}`,      color: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Debt Recovered',          value: `TZS ${fmt(totals.debtRecovered)}`,  color: 'text-amber-600 dark:text-amber-400' },
              { label: 'Other Income',            value: `TZS ${fmt(totals.otherPayments)}`,  color: 'text-purple-600 dark:text-purple-400' },
              { label: 'Net Profit / Loss',       value: `TZS ${fmt(totals.profit)}`,         color: totals.profit >= 0 ? 'text-green-600' : 'text-destructive', bold: true },
            ].map(kpi => (
              <Card key={kpi.label} className={`h-full ${kpi.bold ? 'border-primary/30 bg-primary/5' : ''}`}>
                <CardContent className="py-3 px-4">
                  <p className="text-xs text-muted-foreground text-pretty">{kpi.label}</p>
                  <p className={`text-sm font-bold mt-1 tabular-nums ${kpi.color}`}>{kpi.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Charts */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1,2,3].map(i => <Skeleton key={i} className="h-56" />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="h-full">
              <CardHeader className="pb-2"><CardTitle className="text-sm">Total Revenue Trend</CardTitle></CardHeader>
              <CardContent>
                <div className="w-full min-w-0 overflow-hidden">
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={chartData} margin={{ top:4, right:8, bottom:0, left:-16 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="shortMonth" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: number) => [`TZS ${fmt(v)}`, 'Revenue']} />
                      <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={[3,3,0,0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
            <Card className="h-full">
              <CardHeader className="pb-2"><CardTitle className="text-sm">Expense Trend</CardTitle></CardHeader>
              <CardContent>
                <div className="w-full min-w-0 overflow-hidden">
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={chartData} margin={{ top:4, right:8, bottom:0, left:-16 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="shortMonth" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: number) => [`TZS ${fmt(v)}`, 'Expenses']} />
                      <Bar dataKey="expenses" fill="#2563EB" radius={[3,3,0,0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
            <Card className="h-full">
              <CardHeader className="pb-2"><CardTitle className="text-sm">Profit / Loss Trend</CardTitle></CardHeader>
              <CardContent>
                <div className="w-full min-w-0 overflow-hidden">
                  <ResponsiveContainer width="100%" height={180}>
                    <LineChart data={chartData} margin={{ top:4, right:8, bottom:0, left:-16 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="shortMonth" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: number) => [`TZS ${fmt(v)}`, 'Profit/Loss']} />
                      <Line type="monotone" dataKey="profit" stroke="#16A34A" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Monthly Summary Table */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-balance">
              Monthly Summary — {year} — {branchLabel}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto w-full max-w-full">
              <table className="w-full text-sm min-w-max">
                <thead>
                  <tr className="bg-muted/50 text-muted-foreground text-xs">
                    <th className="text-left px-3 py-2 whitespace-nowrap font-semibold sticky left-0 bg-muted/50 z-10">Month</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold">Lab Tests</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold">Treatments</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold">Drug Sales</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold">Debt Recovered</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold">Other Income</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold bg-primary/5">Total Revenue</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold">Expenses</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap font-semibold">Net Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {loading
                    ? Array.from({ length: 12 }).map((_, i) => (
                        <tr key={i} className="border-t border-border">
                          {[1,2,3,4,5,6,7,8,9].map(j => (
                            <td key={j} className="px-3 py-2"><Skeleton className="h-4 w-full" /></td>
                          ))}
                        </tr>
                      ))
                    : data.map(m => (
                        <tr key={m.month} className="border-t border-border hover:bg-muted/30">
                          <td className="px-3 py-2 whitespace-nowrap font-medium sticky left-0 bg-card z-10">{m.month}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums">{fmt(m.labTests)}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-blue-600 dark:text-blue-400">
                            {m.treatments > 0 ? fmt(m.treatments) : '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                            {m.drugSales > 0 ? fmt(m.drugSales) : '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-amber-600 dark:text-amber-400">
                            {m.debtRecovered > 0 ? fmt(m.debtRecovered) : '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-purple-600 dark:text-purple-400">
                            {m.otherPayments > 0 ? fmt(m.otherPayments) : '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-right font-semibold tabular-nums bg-primary/5">{fmt(m.totalRevenue)}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums">{fmt(m.expenses)}</td>
                          <td className={`px-3 py-2 whitespace-nowrap text-right font-semibold tabular-nums ${profitColor(m.profit)}`}>
                            {m.profit >= 0 ? '+' : ''}{fmt(m.profit)}
                          </td>
                        </tr>
                      ))
                  }
                  {!loading && (
                    <tr className="border-t-2 border-border bg-muted/70 font-bold text-sm">
                      <td className="px-3 py-2 whitespace-nowrap sticky left-0 bg-muted/70 z-10">ANNUAL TOTAL</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums">{fmt(totals.labTests)}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-blue-600 dark:text-blue-400">{fmt(totals.treatments)}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-emerald-600 dark:text-emerald-400">{fmt(totals.drugSales)}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-amber-600 dark:text-amber-400">{fmt(totals.debtRecovered)}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-purple-600 dark:text-purple-400">{fmt(totals.otherPayments)}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right bg-primary/5 tabular-nums">{fmt(totals.totalRevenue)}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums">{fmt(totals.expenses)}</td>
                      <td className={`px-3 py-2 whitespace-nowrap text-right tabular-nums ${profitColor(totals.profit)}`}>
                        {totals.profit >= 0 ? '+' : ''}{fmt(totals.profit)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Revenue Source Breakdown */}
        {!loading && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-balance">Revenue Source Breakdown — {year}</CardTitle>
            </CardHeader>
            <CardContent className="pt-2 pb-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Stacked bar chart */}
                <div className="w-full min-w-0 overflow-hidden">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={data.map(m => ({
                      month: m.shortMonth,
                      labTests: m.labTests,
                      treatments: m.treatments,
                      drugSales: m.drugSales,
                      debtRecovered: m.debtRecovered,
                      otherPayments: m.otherPayments,
                    }))} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: number, name: string) => [`TZS ${fmt(v)}`, name]} />
                      <Bar dataKey="labTests"      name="Lab Tests"      stackId="a" fill="hsl(var(--primary))" />
                      <Bar dataKey="treatments"    name="Treatments"     stackId="a" fill="#2563EB" />
                      <Bar dataKey="drugSales"     name="Drug Sales"     stackId="a" fill="#059669" />
                      <Bar dataKey="debtRecovered" name="Debt Recovered" stackId="a" fill="#D97706" />
                      <Bar dataKey="otherPayments" name="Other Income"   stackId="a" fill="#7C3AED" radius={[3,3,0,0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {/* Subtotal table */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Annual Revenue Breakdown</p>
                  {[
                    { label: 'Lab Tests',      value: totals.labTests,      color: 'bg-primary' },
                    { label: 'Treatments',     value: totals.treatments,    color: 'bg-blue-500' },
                    { label: 'Drug Sales',     value: totals.drugSales,     color: 'bg-emerald-500' },
                    { label: 'Debt Recovered', value: totals.debtRecovered, color: 'bg-amber-500' },
                    { label: 'Other Income',   value: totals.otherPayments, color: 'bg-purple-500' },
                  ].map(src => {
                    const pct = totals.totalRevenue > 0 ? Math.round((src.value / totals.totalRevenue) * 100) : 0;
                    return (
                      <div key={src.label}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <div className="flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${src.color}`} />
                            <span className="font-medium">{src.label}</span>
                          </div>
                          <div className="flex items-center gap-3 tabular-nums">
                            <span className="text-muted-foreground">{pct}%</span>
                            <span className="font-semibold">TZS {fmt(src.value)}</span>
                          </div>
                        </div>
                        <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                          <div className={`h-full ${src.color} rounded-full`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex justify-between text-xs font-bold pt-2 border-t border-border mt-2">
                    <span>Total Revenue</span>
                    <span>TZS {fmt(totals.totalRevenue)}</span>
                  </div>
                  <div className="flex justify-between text-xs pt-1">
                    <span className="text-muted-foreground">Expenses</span>
                    <span className="tabular-nums">TZS {fmt(totals.expenses)}</span>
                  </div>
                  <div className={`flex justify-between text-xs font-bold pt-1 ${profitColor(totals.profit)}`}>
                    <span>Net Profit / Loss</span>
                    <span className="tabular-nums">{totals.profit >= 0 ? '+' : ''}TZS {fmt(totals.profit)}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </MainLayout>
  );
}
