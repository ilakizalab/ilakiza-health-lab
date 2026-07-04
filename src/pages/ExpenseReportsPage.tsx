import { useEffect, useRef, useState } from 'react';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import {
  FileDown, FileSpreadsheet, FileText, Printer, TrendingDown,
  RefreshCw, CalendarDays, Calendar, CalendarRange, Settings2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { canAccessExpenses } from '@/lib/permissions';
import AccessDenied from '@/components/common/AccessDenied';
import { LAB_CONFIG } from '@/lib/labConfig';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import {
  useExpenseReport,
  computeExpenseSummary,
  fmtExpenseMoney,
  periodLabel,
  type ReportPeriod,
  type ExpenseReportRow,
} from '@/hooks/useExpenseReport';

// ── jsPDF / xlsx imports ──────────────────────────────────────────────────────
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import {
  compressLogoImage, getCachedReport, cacheReport,
  triggerPdfDownload, sharePdf, openPdfForPrint,
  yieldToUI, type ProgressUpdate, type PdfDownloadResult,
} from '@/lib/pdfUtils';
import PdfProgressModal from '@/components/common/PdfProgressModal';
import PdfResultBar from '@/components/common/PdfResultBar';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${d} ${months[Number(m)-1]} ${y}`;
}

function slugDate(iso: string) { return iso.replace(/-/g, ''); }

// ── PDF generator ─────────────────────────────────────────────────────────────

async function generateExpensePDF(
  rows: ExpenseReportRow[],
  period: ReportPeriod,
  dateFrom: string,
  dateTo: string,
  download = true,
  categoryFilter = 'all',
  labName: string = LAB_CONFIG.name,
  labMotto: string = LAB_CONFIG.motto,
  labPhone: string = LAB_CONFIG.phone,
  labEmail: string = LAB_CONFIG.email,
): Promise<jsPDF> {
  const filtered = categoryFilter === 'all' ? rows : rows.filter(r => r.category === categoryFilter);
  const doc     = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW   = doc.internal.pageSize.getWidth();
  const pageH   = doc.internal.pageSize.getHeight();
  const marginL = 10;
  const marginR = 10;
  const summary = computeExpenseSummary(filtered);
  const label   = periodLabel(period, dateFrom, dateTo) + (categoryFilter !== 'all' ? ` · ${categoryFilter}` : '');
  const logoData = await compressLogoImage(LAB_CONFIG.logo);

  // ── Header band ──────────────────────────────────────────────
  doc.setFillColor(220, 38, 38);
  doc.rect(0, 0, pageW, 28, 'F');
  if (logoData) doc.addImage(logoData, 'JPEG', 6, 4, 20, 20, undefined, 'FAST');
  doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
  doc.text(labName.toUpperCase(), 30, 10);
  doc.setFontSize(8); doc.setFont('helvetica', 'normal');
  doc.text(labMotto, 30, 15);
  doc.text(`Tel: ${labPhone}  |  Email: ${labEmail}`, 30, 20);

  // ── Title ────────────────────────────────────────────────────
  let y = 34;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(30, 30, 30);
  doc.text('EXPENSE REPORT', pageW / 2, y, { align: 'center' });
  y += 6;
  doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(80, 80, 80);
  doc.text(label, pageW / 2, y, { align: 'center' });
  y += 5;
  doc.text(`Generated: ${new Date().toLocaleString()}`, pageW / 2, y, { align: 'center' });
  y += 6;

  // ── Summary band ─────────────────────────────────────────────
  doc.setFillColor(254, 242, 242);
  doc.roundedRect(marginL, y, pageW - marginL - marginR, 22, 3, 3, 'F');
  const summaryItems = [
    { label: 'Total Expenses', value: fmtExpenseMoney(summary.totalExpenses) },
    { label: 'Total Records',  value: String(summary.totalRecords) },
    { label: 'Categories',     value: String(summary.byCategory.length) },
  ];
  const bandColW = (pageW - marginL - marginR) / summaryItems.length;
  summaryItems.forEach((item, i) => {
    const cx = marginL + bandColW * i + bandColW / 2;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(185, 28, 28);
    doc.text(item.label, cx, y + 8, { align: 'center' });
    doc.setFontSize(11);
    doc.text(item.value, cx, y + 16, { align: 'center' });
  });
  y += 28;

  // ── Helper: draw a table manually ────────────────────────────
  const drawTable = (
    headers: string[],
    colWidths: number[],
    bodyRows: string[][],
    startY: number,
    footRow?: string[],
  ): number => {
    const headH  = 7;
    const rowH   = 6;
    const padL   = 1.5;
    const usable = pageW - marginL - marginR;
    const colX: number[] = [];
    let cx = marginL;
    for (const w of colWidths) { colX.push(cx); cx += w; }

    const drawHeaderRow = (ty: number) => {
      doc.setFillColor(185, 28, 28);
      doc.rect(marginL, ty, usable, headH, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(255, 255, 255);
      headers.forEach((h, ci) => {
        const label = doc.splitTextToSize(h, colWidths[ci] - padL * 2)[0] ?? h;
        doc.text(label, colX[ci] + padL, ty + headH - 2);
      });
    };

    drawHeaderRow(startY);
    let ty = startY + headH;

    bodyRows.forEach((row, ri) => {
      if (ty + rowH > pageH - 12) {
        doc.addPage();
        ty = 14;
        drawHeaderRow(ty);
        ty += headH;
      }
      if (ri % 2 === 1) { doc.setFillColor(249, 250, 251); doc.rect(marginL, ty, usable, rowH, 'F'); }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(20, 20, 20);
      row.forEach((cell, ci) => {
        const txt = doc.splitTextToSize(cell, colWidths[ci] - padL * 2)[0] ?? cell;
        doc.text(txt, colX[ci] + padL, ty + rowH - 1.8);
      });
      doc.setDrawColor(230, 230, 230); doc.setLineWidth(0.1);
      doc.line(marginL, ty + rowH, marginL + usable, ty + rowH);
      ty += rowH;
    });

    if (footRow) {
      doc.setFillColor(254, 242, 242);
      doc.rect(marginL, ty, usable, rowH, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(185, 28, 28);
      footRow.forEach((cell, ci) => {
        if (cell) {
          const txt = doc.splitTextToSize(cell, colWidths[ci] - padL * 2)[0] ?? cell;
          doc.text(txt, colX[ci] + padL, ty + rowH - 1.8);
        }
      });
      ty += rowH;
    }
    return ty;
  };

  // ── Category breakdown table ──────────────────────────────────
  if (summary.byCategory.length > 0) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(30, 30, 30);
    doc.text('BREAKDOWN BY CATEGORY', marginL, y);
    y += 4;
    const catColW = [pageW - marginL - marginR - 60, 20, 28, 18];
    const catRows = summary.byCategory.map(c => [
      c.category,
      String(c.count),
      fmtExpenseMoney(c.total),
      summary.totalExpenses > 0 ? `${((c.total / summary.totalExpenses) * 100).toFixed(1)}%` : '0%',
    ]);
    y = drawTable(['Category', 'Records', 'Total Amount', '% of Total'], catColW, catRows, y) + 8;
  }

  // ── Main expense detail table ─────────────────────────────────
  if (y > pageH - 40) { doc.addPage(); y = 14; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(30, 30, 30);
  doc.text('EXPENSE DETAILS', marginL, y);
  y += 4;
  const usable = pageW - marginL - marginR;
  const detailColW = [8, 22, 32, usable - 8 - 22 - 32 - 28 - 28, 28, 28];
  const detailRows = filtered.map((r, i) => [
    String(i + 1),
    fmtDate(r.expense_date),
    r.category,
    r.description + (r.notes ? ` (${r.notes})` : ''),
    Number(r.amount).toLocaleString(),
    r.recorded_by,
  ]);
  drawTable(
    ['#', 'Date', 'Category', 'Description', 'Amount (TZS)', 'Recorded By'],
    detailColW,
    detailRows,
    y,
    ['', '', '', 'TOTAL', summary.totalExpenses.toLocaleString(), ''],
  );

  // ── Footer on every page ──────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(200, 200, 200); doc.line(10, pageH - 12, pageW - 10, pageH - 12);
    doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(150, 150, 150);
    doc.text(labName, 10, pageH - 8);
    doc.text(`Page ${p} of ${totalPages}`, pageW - 10, pageH - 8, { align: 'right' });
  }

  if (download) triggerPdfDownload(doc.output('arraybuffer') as ArrayBuffer, `ILAKIZA_Expense_Report_${slugDate(dateFrom)}_${slugDate(dateTo)}.pdf`);
  return doc;
}

// ── Excel export ──────────────────────────────────────────────────────────────

function exportExpenseExcel(rows: ExpenseReportRow[], period: ReportPeriod, dateFrom: string, dateTo: string, categoryFilter = 'all', labName: string = LAB_CONFIG.name) {
  const filtered = categoryFilter === 'all' ? rows : rows.filter(r => r.category === categoryFilter);
  const summary  = computeExpenseSummary(filtered);
  const label    = periodLabel(period, dateFrom, dateTo) + (categoryFilter !== 'all' ? ` · ${categoryFilter}` : '');
  const wb = XLSX.utils.book_new();

  const detailData = [
    [`${labName} — EXPENSE REPORT`],
    [label],
    [`Generated: ${new Date().toLocaleString()}`],
    [],
    ['#', 'Date', 'Category', 'Description', 'Notes', 'Amount (TZS)', 'Recorded By'],
    ...filtered.map((r, i) => [
      i + 1, r.expense_date, r.category, r.description, r.notes ?? '', Number(r.amount), r.recorded_by,
    ]),
    [],
    ['', '', '', '', 'TOTAL EXPENSES:', summary.totalExpenses, ''],
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(detailData);
  ws1['!cols'] = [{ wch: 5 }, { wch: 14 }, { wch: 24 }, { wch: 35 }, { wch: 25 }, { wch: 18 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Expense Details');

  const catData = [
    ['EXPENSE SUMMARY BY CATEGORY'],
    [label],
    [],
    ['Category', 'Records', 'Total Amount (TZS)', '% of Total'],
    ...summary.byCategory.map(c => [
      c.category, c.count, c.total,
      summary.totalExpenses > 0 ? +((c.total / summary.totalExpenses) * 100).toFixed(2) : 0,
    ]),
    [],
    ['TOTAL', summary.totalRecords, summary.totalExpenses, 100],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(catData);
  ws2['!cols'] = [{ wch: 28 }, { wch: 12 }, { wch: 22 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Category Summary');

  XLSX.writeFile(wb, `ILAKIZA_Expense_Report_${slugDate(dateFrom)}_${slugDate(dateTo)}.xlsx`);
  toast.success('Excel report downloaded');
}

// ── CSV export ────────────────────────────────────────────────────────────────

function exportExpenseCSV(rows: ExpenseReportRow[], period: ReportPeriod, dateFrom: string, dateTo: string, categoryFilter = 'all', labName: string = LAB_CONFIG.name) {
  const filtered = categoryFilter === 'all' ? rows : rows.filter(r => r.category === categoryFilter);
  const summary  = computeExpenseSummary(filtered);
  const label    = periodLabel(period, dateFrom, dateTo) + (categoryFilter !== 'all' ? ` · ${categoryFilter}` : '');
  const header   = ['#', 'Date', 'Category', 'Description', 'Notes', 'Amount (TZS)', 'Recorded By'];
  const bodyRows = filtered.map((r, i) =>
    [i + 1, r.expense_date, r.category, `"${r.description.replace(/"/g, '""')}"`,
     `"${(r.notes ?? '').replace(/"/g, '""')}"`, r.amount, r.recorded_by]
  );
  const lines = [
    `# ${labName} — EXPENSE REPORT`,
    `# ${label}`,
    `# Generated: ${new Date().toLocaleString()}`,
    '#',
    header.join(','),
    ...bodyRows.map(r => r.join(',')),
    '#',
    `# TOTAL EXPENSES,${summary.totalExpenses}`,
    `# TOTAL RECORDS,${summary.totalRecords}`,
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `ILAKIZA_Expense_Report_${slugDate(dateFrom)}_${slugDate(dateTo)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success('CSV report downloaded');
}

// ── Summary Card component ────────────────────────────────────────────────────

function SummaryStatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="h-full">
      <CardContent className="p-4 flex flex-col gap-1">
        <p className="text-xs text-muted-foreground font-medium">{label}</p>
        <p className="text-lg font-bold text-destructive tabular-nums">{value}</p>
        {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ExpenseReportsPage() {
  const { profile } = useAuth();
  const { settings: lab } = useLabSettings();
  const {
    rows, loading, period, dateFrom, dateTo,
    setDateFrom: _setDateFrom, setDateTo: _setDateTo, loadPeriod,
  } = useExpenseReport();

  const [activeTab,      setActiveTab]      = useState<ReportPeriod>('daily');
  const [customFrom,     setCustomFrom]     = useState(dateFrom);
  const [customTo,       setCustomTo]       = useState(dateTo);
  const [exporting,      setExporting]      = useState(false);
  const [pdfProgress,    setPdfProgress]    = useState<ProgressUpdate | null>(null);
  const [pdfResult,      setPdfResult]      = useState<PdfDownloadResult | null>(null);
  const [printLoading,   setPrintLoading]   = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const printRef = useRef<HTMLDivElement>(null);

  // Derive unique category names from loaded rows
  const categoryOptions = Array.from(new Set(rows.map(r => r.category))).sort();
  // Apply category filter to rows
  const filteredRows = categoryFilter === 'all' ? rows : rows.filter(r => r.category === categoryFilter);

  useEffect(() => { loadPeriod('daily'); }, [loadPeriod]);
  // Reset category filter when period changes
  useEffect(() => { setCategoryFilter('all'); }, [period]);

  if (!canAccessExpenses(profile?.role)) return <AccessDenied />;

  const summary = computeExpenseSummary(filteredRows);
  const label   = periodLabel(period, dateFrom, dateTo);

  const handleTabChange = (tab: string) => {
    const p = tab as ReportPeriod;
    setActiveTab(p);
    if (p !== 'custom') loadPeriod(p);
  };

  const handleCustomLoad = () => {
    if (!customFrom || !customTo) { toast.error('Select both start and end dates'); return; }
    if (customFrom > customTo)    { toast.error('Start date must be before end date'); return; }
    loadPeriod('custom', customFrom, customTo);
  };

  const handlePDF = async () => {
    if (filteredRows.length === 0) { toast.error('No data to export'); return; }

    const cacheKey = `expense-pdf:${period}:${dateFrom}:${dateTo}:${categoryFilter}:${filteredRows.length}`;
    const cached = getCachedReport(cacheKey);
    if (cached) {
      const filename = `ILAKIZA_Expense_Report_${dateFrom}_${dateTo}.pdf`;
      const result = triggerPdfDownload(cached, filename);
      setPdfResult(result);
      toast.success(`PDF downloaded — ${filename}`);
      return;
    }

    setExporting(true);
    setPdfProgress({ label: 'Initialising…', percent: 0 });
    try {
      setPdfProgress({ label: 'Compressing logo…', percent: 10 });
      await yieldToUI();
      const doc = await generateExpensePDF(rows, period, dateFrom, dateTo, false, categoryFilter, lab.lab_name, lab.motto, lab.phone1, lab.email);
      setPdfProgress({ label: 'Saving PDF…', percent: 90 });
      await yieldToUI();
      const buf = doc.output('arraybuffer') as ArrayBuffer;
      cacheReport(cacheKey, buf);
      const filename = `ILAKIZA_Expense_Report_${dateFrom}_${dateTo}.pdf`;
      const result = triggerPdfDownload(buf, filename);
      setPdfResult(result);
      setPdfProgress({ label: 'Done!', percent: 100 });
      await yieldToUI();
      toast.success(`PDF downloaded — ${filename}`);
    } catch { toast.error('PDF export failed. Please try again.'); }
    finally {
      setExporting(false);
      setTimeout(() => setPdfProgress(null), 400);
    }
  };

  // ── Print: generate PDF → open in new tab for Android-compatible printing ──
  const handlePrint = async () => {
    const cacheKey = `expense-pdf:${period}:${dateFrom}:${dateTo}:${categoryFilter}:${filteredRows.length}`;
    const filename  = `ILAKIZA_Expense_Report_${dateFrom}_${dateTo}.pdf`;

    setPrintLoading(true);
    const safetyTimer = setTimeout(() => {
      setPrintLoading(false);
      toast.error('Print preparation timed out. Please try again.');
    }, 30_000);

    try {
      let bytes = getCachedReport(cacheKey);
      if (!bytes) {
        // generateExpensePDF with download=false returns the doc without saving
        const doc = await generateExpensePDF(filteredRows, period, dateFrom, dateTo, false, categoryFilter, lab.lab_name, lab.motto, lab.phone1, lab.email);
        bytes = doc.output('arraybuffer') as ArrayBuffer;
        cacheReport(cacheKey, bytes);
      }

      const outcome = openPdfForPrint(bytes, filename);
      if (outcome === 'blocked') {
        triggerPdfDownload(bytes, filename);
        toast.info('Print preview unavailable. PDF downloaded successfully.');
      } else {
        toast.success('PDF opened — tap Share or the ⋮ menu to Print');
      }
    } catch (err) {
      console.error('Print error:', err);
      const fallback = getCachedReport(cacheKey);
      if (fallback) {
        triggerPdfDownload(fallback, filename);
        toast.info('Print preview unavailable. PDF downloaded successfully.');
      } else {
        toast.error('Print preparation failed. Please try again.');
      }
    } finally {
      clearTimeout(safetyTimer);
      setPrintLoading(false);
    }
  };

  const handleExcel = () => {
    if (filteredRows.length === 0) { toast.error('No data to export'); return; }
    exportExpenseExcel(rows, period, dateFrom, dateTo, categoryFilter, lab.lab_name);
  };

  const handleCSV = () => {
    if (filteredRows.length === 0) { toast.error('No data to export'); return; }
    exportExpenseCSV(rows, period, dateFrom, dateTo, categoryFilter, lab.lab_name);
  };

  const tabConfig: { value: ReportPeriod; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { value: 'daily',   label: 'Daily',   icon: CalendarDays  },
    { value: 'weekly',  label: 'Weekly',  icon: Calendar      },
    { value: 'monthly', label: 'Monthly', icon: CalendarRange },
    { value: 'custom',  label: 'Custom',  icon: Settings2     },
  ];

  return (
    <MainLayout>
      <PdfProgressModal progress={pdfProgress} title="Generating Expense Report…" />
      <div className="flex flex-col gap-4 p-4 md:p-6">
        {pdfResult && (
          <PdfResultBar
            result={pdfResult}
            onShare={() => sharePdf(getCachedReport(`expense-pdf:${period}:${dateFrom}:${dateTo}:${categoryFilter}:${filteredRows.length}`) ?? new ArrayBuffer(0), pdfResult.filename)}
            onDismiss={() => setPdfResult(null)}
          />
        )}
        <PageHeader
          title="Expense Reports"
          subtitle="View, analyse and export laboratory expense reports by period."
          icon={TrendingDown}
        />

        {/* ── Export action bar ── */}
        <div className="flex flex-wrap items-center gap-2 justify-between">
          {/* Category filter */}
          <div className="flex items-center gap-2">
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-52 h-8 text-xs">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categoryOptions.map(c => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {categoryFilter !== 'all' && (
              <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setCategoryFilter('all')}>
                Clear
              </Button>
            )}
          </div>
          {/* Export buttons */}
          <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={handlePDF} disabled={exporting || loading || !!pdfProgress}>
              <FileDown className="w-4 h-4 mr-1.5" /> Download PDF
            </Button>
            <Button variant="outline" size="sm" onClick={handleExcel} disabled={loading}>
              <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={handleCSV} disabled={loading}>
              <FileText className="w-4 h-4 mr-1.5" /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint}
              disabled={loading || exporting || !!pdfProgress || printLoading}
            >
              <Printer className="w-4 h-4 mr-1.5" />
              {printLoading ? 'Preparing…' : 'Print'}
            </Button>
          </div>
        </div>

        {/* ── Period Tabs ── */}
        <Tabs value={activeTab} onValueChange={handleTabChange}>
          <TabsList className="grid grid-cols-4 w-full md:w-auto">
            {tabConfig.map(t => (
              <TabsTrigger key={t.value} value={t.value} className="flex items-center gap-1.5 min-h-[44px]">
                <t.icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          {/* Custom date range picker */}
          <TabsContent value="custom">
            <Card className="mb-2">
              <CardContent className="p-4 flex flex-col md:flex-row gap-3 items-end">
                <div className="flex flex-col gap-1 flex-1">
                  <Label className="text-xs">From</Label>
                  <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1 flex-1">
                  <Label className="text-xs">To</Label>
                  <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} />
                </div>
                <Button onClick={handleCustomLoad} disabled={loading} className="shrink-0">
                  <RefreshCw className="w-4 h-4 mr-1.5" /> Load Report
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Shared content for all tabs */}
          {tabConfig.map(t => (
            <TabsContent key={t.value} value={t.value}>
              {/* Report label */}
              <div className="flex items-center gap-2 mb-3">
                <Badge variant="secondary" className="text-xs font-semibold">{label}</Badge>
                {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
              </div>

              {/* Summary cards */}
              {loading ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                  {[0,1,2,3].map(i => <Skeleton key={i} className="h-[76px] w-full" />)}
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                  <SummaryStatCard
                    label="Total Expenses"
                    value={fmtExpenseMoney(summary.totalExpenses)}
                    sub="For selected period"
                  />
                  <SummaryStatCard
                    label="Total Records"
                    value={String(summary.totalRecords)}
                    sub="Expense entries"
                  />
                  <SummaryStatCard
                    label="Categories Used"
                    value={String(summary.byCategory.length)}
                    sub="Distinct categories"
                  />
                  <SummaryStatCard
                    label="Avg per Entry"
                    value={summary.totalRecords > 0
                      ? fmtExpenseMoney(Math.round(summary.totalExpenses / summary.totalRecords))
                      : 'TZS 0'}
                    sub="Average expense"
                  />
                </div>
              )}

              {/* Category breakdown */}
              {!loading && summary.byCategory.length > 0 && (
                <Card className="mb-4">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Category Breakdown</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="whitespace-nowrap">Category</TableHead>
                          <TableHead className="whitespace-nowrap text-right">Records</TableHead>
                          <TableHead className="whitespace-nowrap text-right">Total Amount</TableHead>
                          <TableHead className="whitespace-nowrap text-right">% of Total</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {summary.byCategory.map(c => (
                          <TableRow key={c.category}>
                            <TableCell className="whitespace-nowrap font-medium">{c.category}</TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">{c.count}</TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums text-destructive font-semibold">{fmtExpenseMoney(c.total)}</TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">
                              {summary.totalExpenses > 0 ? `${((c.total / summary.totalExpenses) * 100).toFixed(1)}%` : '0%'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}

              {/* Printable detail table */}
              <div ref={printRef}>
                {/* Print header (hidden on screen) */}
                <div className="hidden">
                  <h1>{lab.lab_name}</h1>
                  <h2>EXPENSE REPORT</h2>
                  <p>{label}</p>
                  <p>Generated: {new Date().toLocaleString()}</p>
                  <Separator />
                  <p>Total Expenses: {fmtExpenseMoney(summary.totalExpenses)}</p>
                  <p>Total Records: {summary.totalRecords}</p>
                </div>

                <Card>
                  <CardHeader className="pb-2 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm">Expense Details</CardTitle>
                    <span className="text-xs text-muted-foreground tabular-nums">{summary.totalRecords} records</span>
                  </CardHeader>
                  <CardContent className="p-0">
                    {loading ? (
                      <div className="p-4 space-y-2">
                        {[0,1,2,3,4].map(i => <Skeleton key={i} className="h-9 w-full" />)}
                      </div>
                    ) : filteredRows.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
                        <TrendingDown className="w-8 h-8 opacity-30" />
                        <p className="text-sm">No expenses found for this period.</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="whitespace-nowrap w-10">#</TableHead>
                              <TableHead className="whitespace-nowrap">Date</TableHead>
                              <TableHead className="whitespace-nowrap">Category</TableHead>
                              <TableHead className="whitespace-nowrap">Description</TableHead>
                              <TableHead className="whitespace-nowrap text-right">Amount (TZS)</TableHead>
                              <TableHead className="whitespace-nowrap">Recorded By</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredRows.map((r, i) => (
                              <TableRow key={r.id}>
                                <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground text-xs">{i + 1}</TableCell>
                                <TableCell className="whitespace-nowrap tabular-nums text-xs">{fmtDate(r.expense_date)}</TableCell>
                                <TableCell className="whitespace-nowrap">
                                  <Badge variant="outline" className="text-xs font-normal">{r.category}</Badge>
                                </TableCell>
                                <TableCell className="min-w-[140px]">
                                  <p className="text-sm font-medium leading-snug">{r.description}</p>
                                  {r.notes && <p className="text-xs text-muted-foreground mt-0.5">{r.notes}</p>}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right tabular-nums font-semibold text-destructive">
                                  {Number(r.amount).toLocaleString()}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.recorded_by}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>

                        {/* Footer total row */}
                        <div className="flex items-center justify-end gap-4 px-4 py-3 border-t bg-muted/30">
                          <span className="text-sm font-bold">Total Expenses:</span>
                          <span className="text-sm font-bold text-destructive tabular-nums">
                            {fmtExpenseMoney(summary.totalExpenses)}
                          </span>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

            </TabsContent>
          ))}
        </Tabs>
      </div>
    </MainLayout>
  );
}
