import { useMemo, useState } from 'react';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Search, RefreshCw, FileDown, FileSpreadsheet, Printer,
  BookOpen, Users, FlaskConical, CheckCircle2, Clock,
  TrendingUp, Banknote,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { canViewReports } from '@/lib/permissions';
import AccessDenied from '@/components/common/AccessDenied';
import { LAB_CONFIG } from '@/lib/labConfig';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { usePatientRegister, type PatientRegisterRecord } from '@/hooks/usePatientRegister';
import jsPDF from 'jspdf';
import autoTableImport from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  compressLogoImage, getCachedReport, cacheReport,
  triggerPdfDownload, sharePdf, openPdfForPrint,
  yieldToUI, type ProgressUpdate, type PdfDownloadResult,
} from '@/lib/pdfUtils';
import PdfProgressModal from '@/components/common/PdfProgressModal';
import PdfResultBar from '@/components/common/PdfResultBar';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const autoTable: typeof autoTableImport = (autoTableImport as any).default ?? autoTableImport;

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtMoney(n: number): string {
  return `TZS ${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}
function slugDate(iso: string) { return iso.replace(/-/g, ''); }
const now = new Date();
const todayISO = now.toISOString().split('T')[0];


// ── Excel export ──────────────────────────────────────────────────────────────

function exportExcel(rows: PatientRegisterRecord[], labName: string = LAB_CONFIG.name) {
  const wb = XLSX.utils.book_new();
  const genNow = new Date();
  const totalCharged = rows.reduce((s,r)=>s+r.amountCharged, 0);
  const totalPaid    = rows.filter(r=>r.paymentStatus==='Paid').reduce((s,r)=>s+r.amountCharged, 0);

  const data: (string | number)[][] = [
    [`${labName} — PATIENT REGISTER`],
    [`Generated: ${genNow.toLocaleString()}`],
    [`Total Records: ${rows.length}   |   Patients: ${new Set(rows.map(r=>r.patientDbId)).size}   |   Completed: ${rows.filter(r=>r.resultStatus==='completed').length}   |   Pending: ${rows.filter(r=>r.resultStatus==='pending'||r.resultStatus==='in_progress').length}`],
    [`Total Charged: ${fmtMoney(totalCharged)}   |   Total Paid: ${fmtMoney(totalPaid)}`],
    [],
    ['#', 'Patient ID', 'Patient Name', 'Sex', 'Age', 'Phone', 'Date Tested', 'Test Performed', 'Category', 'Result', 'Amount Charged (TZS)', 'Payment Status'],
  ];

  rows.forEach((r, i) => {
    data.push([
      i + 1,
      r.patientId,
      r.patientName,
      r.gender,
      r.age,
      r.phone ?? '',
      r.dateTested,
      r.testName,
      r.testCategory ?? '',
      r.result,
      r.amountCharged,
      r.paymentStatus,
    ]);
  });

  // Summary row
  data.push([]);
  data.push(['', '', '', '', '', '', '', '', '', 'TOTAL CHARGED', totalCharged, '']);
  data.push(['', '', '', '', '', '', '', '', '', 'TOTAL PAID', totalPaid, '']);

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [
    {wch:5},{wch:18},{wch:30},{wch:6},{wch:10},{wch:16},
    {wch:14},{wch:34},{wch:16},{wch:30},{wch:22},{wch:16},
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Patient Register');
  XLSX.writeFile(wb, `ILAKIZA_PatientRegister_${slugDate(todayISO)}.xlsx`);
  toast.success('Excel downloaded');
}

// ── CSV export ────────────────────────────────────────────────────────────────

function exportCSV(rows: PatientRegisterRecord[]) {
  const headers = ['#','Patient ID','Patient Name','Sex','Age','Phone','Date Tested','Test Performed','Category','Result','Amount Charged (TZS)','Payment Status'];
  const lines = [
    headers.join(','),
    ...rows.map((r, i) => [
      i+1, r.patientId,
      `"${r.patientName.replace(/"/g, '""')}"`,
      r.gender, r.age,
      r.phone ?? '',
      r.dateTested,
      `"${r.testName.replace(/"/g, '""')}"`,
      r.testCategory ?? '',
      `"${r.result.replace(/"/g, '""')}"`,
      r.amountCharged,
      r.paymentStatus,
    ].join(',')),
    '',
    `,,,,,,,,,"TOTAL CHARGED",${rows.reduce((s,r)=>s+r.amountCharged,0)},`,
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ILAKIZA_PatientRegister_${slugDate(todayISO)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success('CSV downloaded');
}

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({
  label, value, sub, icon: Icon, accent = false,
}: {
  label: string; value: string | number; sub?: string;
  icon: React.ElementType; accent?: boolean;
}) {
  return (
    <Card className="h-full">
      <CardContent className="p-4 flex items-start gap-3">
        <div className={`rounded-lg p-2 shrink-0 ${accent ? 'bg-primary/10' : 'bg-muted'}`}>
          <Icon className={`w-5 h-5 ${accent ? 'text-primary' : 'text-muted-foreground'}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground font-medium">{label}</p>
          <p className="text-xl font-bold tabular-nums text-foreground mt-0.5">{value}</p>
          {sub && <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Status badge helper ───────────────────────────────────────────────────────

function ResultBadge({ status, result }: { status: PatientRegisterRecord['resultStatus']; result: string }) {
  if (status === 'completed') {
    return (
      <span className="text-sm text-foreground">
        {result.length > 40 ? result.substring(0, 38) + '…' : result}
      </span>
    );
  }
  if (status === 'in_progress') {
    return <Badge variant="outline" className="text-xs border-primary/50 text-primary">In Progress</Badge>;
  }
  if (status === 'cancelled') {
    return <Badge variant="outline" className="text-xs text-muted-foreground">Cancelled</Badge>;
  }
  if (status === 'none') {
    return <Badge variant="outline" className="text-xs text-muted-foreground/60">Hakuna Kipimo</Badge>;
  }
  return <Badge variant="outline" className="text-xs text-muted-foreground">Pending</Badge>;
}

function PayBadge({ status }: { status: string }) {
  if (status === 'Paid')
    return <Badge className="text-xs bg-emerald-500/15 text-emerald-700 border-emerald-300 hover:bg-emerald-500/20">{status}</Badge>;
  if (status === 'Pending')
    return <Badge variant="outline" className="text-xs text-amber-600 border-amber-400">{status}</Badge>;
  if (status === 'Cancelled')
    return <Badge variant="outline" className="text-xs text-muted-foreground">{status}</Badge>;
  return <span className="text-xs text-muted-foreground">—</span>;
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function PatientRegisterPage() {
  const { profile, loading: authLoading } = useAuth();
  const { settings: lab } = useLabSettings();
  const { records, summary, loading, refetch } = usePatientRegister();

  const [search,       setSearch]       = useState('');
  const [filterStatus, setFilterStatus] = useState<'all'|'completed'|'pending'|'in_progress'|'none'>('all');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo,   setFilterDateTo]   = useState('');
  const [filterPayment,  setFilterPayment]  = useState<'all'|'Paid'|'Pending'|'Cancelled'>('all');
  const [exporting,    setExporting]    = useState(false);
  const [pdfProgress,  setPdfProgress]  = useState<ProgressUpdate | null>(null);
  const [pdfResult,    setPdfResult]    = useState<PdfDownloadResult | null>(null);
  const [printLoading, setPrintLoading] = useState(false);

  if (authLoading) return null;
  if (!canViewReports(profile?.role)) return <AccessDenied />;

  // ── Filter ────────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(r => {
      if (q && !(
        r.patientName.toLowerCase().includes(q) ||
        r.patientId.toLowerCase().includes(q)   ||
        r.testName.toLowerCase().includes(q)    ||
        r.result.toLowerCase().includes(q)
      )) return false;
      if (filterStatus !== 'all' && r.resultStatus !== filterStatus) return false;
      if (filterPayment !== 'all' && r.paymentStatus !== filterPayment) return false;
      if (filterDateFrom && r.dateTested < filterDateFrom) return false;
      if (filterDateTo   && r.dateTested > filterDateTo)   return false;
      return true;
    });
  }, [records, search, filterStatus, filterPayment, filterDateFrom, filterDateTo]);

  const isFiltered = search !== '' || filterStatus !== 'all' || filterPayment !== 'all' || filterDateFrom !== '' || filterDateTo !== '';

  const clearFilters = () => {
    setSearch('');
    setFilterStatus('all');
    setFilterPayment('all');
    setFilterDateFrom('');
    setFilterDateTo('');
  };

  const handlePDF = async () => {
    if (filtered.length === 0) { toast.error('No data to export'); return; }

    const cacheKey = `patient-register:${filterDateFrom}:${filterDateTo}:${filterStatus}:${filterPayment}:${filtered.length}`;
    const cached = getCachedReport(cacheKey);
    if (cached) {
      const filename = `ILAKIZA_PatientRegister_${slugDate(todayISO)}.pdf`;
      const result = triggerPdfDownload(cached, filename);
      setPdfResult(result);
      toast.success(`PDF downloaded — ${filename}`);
      return;
    }

    setExporting(true);
    setPdfProgress({ label: 'Initialising…', percent: 0 });
    try {
      // Re-run exportPDF with progress callbacks injected via a wrapper
      const doc   = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const genNow = new Date();

      setPdfProgress({ label: 'Compressing logo…', percent: 8 });
      await yieldToUI();
      const logo = await compressLogoImage(LAB_CONFIG.logo);

      setPdfProgress({ label: 'Building header…', percent: 18 });
      await yieldToUI();
      // ── Header band ──
      doc.setFillColor(30, 64, 175);
      doc.rect(0, 0, pageW, 26, 'F');
      if (logo) doc.addImage(logo, 'JPEG', 5, 3.5, 19, 19, undefined, 'FAST');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 255, 255);
      doc.text(lab.lab_name.toUpperCase(), 28, 11);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      doc.text(`${lab.motto}  |  ${lab.phone1}  |  ${lab.email}`, 28, 17);
      doc.setFontSize(7);
      doc.text(`Generated: ${genNow.toLocaleString()}`, pageW - 8, 11, { align: 'right' });

      let y = 32;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(20, 20, 20);
      doc.text('PATIENT REGISTER', pageW / 2, y, { align: 'center' });
      y += 5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(80, 80, 80);
      doc.text(
        `Total Records: ${filtered.length}   |   Patients: ${new Set(filtered.map(r=>r.patientDbId)).size}   |   Completed: ${filtered.filter(r=>r.resultStatus==='completed').length}   |   Pending: ${filtered.filter(r=>r.resultStatus==='pending'||r.resultStatus==='in_progress').length}`,
        pageW / 2, y + 4, { align: 'center' }
      );
      y += 12;

      setPdfProgress({ label: 'Building table rows…', percent: 25 });
      await yieldToUI();
      const bodyRows = filtered.map((r, i) => [
        i + 1,
        r.patientId,
        r.patientName,
        r.gender,
        r.age,
        r.dateTestedDisplay,
        r.testName + (r.testCategory ? ` (${r.testCategory})` : ''),
        r.result.length > 30 ? r.result.substring(0, 28) + '…' : r.result,
        fmtMoney(r.amountCharged),
        r.paymentStatus,
      ]);

      // Yield mid-way for large datasets
      if (bodyRows.length > 200) {
        setPdfProgress({ label: `Preparing ${bodyRows.length} rows…`, percent: 40 });
        await yieldToUI();
      }

      autoTable(doc, {
        startY: y,
        head: [['#', 'Patient ID', 'Patient Name', 'Sex', 'Age', 'Date Tested', 'Test Performed', 'Result', 'Charge (TZS)', 'Payment']],
        body: bodyRows,
        styles: { fontSize: 7, cellPadding: 2 },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [245, 248, 255] },
        columnStyles: {
          0: { cellWidth: 7,  halign: 'center' },
          1: { cellWidth: 24 },
          2: { cellWidth: 36 },
          3: { cellWidth: 10, halign: 'center' },
          4: { cellWidth: 14, halign: 'center' },
          5: { cellWidth: 24, halign: 'center' },
          6: { cellWidth: 44 },
          7: { cellWidth: 30 },
          8: { cellWidth: 28, halign: 'right' },
          9: { cellWidth: 20, halign: 'center' },
        },
        margin: { left: 8, right: 8 },
        tableWidth: pageW - 16,
        foot: [[
          '', '', '', '', '', '', `Total Records: ${filtered.length}`, '',
          fmtMoney(filtered.reduce((s,r)=>s+r.amountCharged, 0)),
          '',
        ]],
        footStyles: { fillColor: [220, 228, 255], textColor: [20, 20, 80], fontStyle: 'bold', fontSize: 7 },
      });

      setPdfProgress({ label: 'Adding page footers…', percent: 85 });
      await yieldToUI();
      const total = doc.getNumberOfPages();
      for (let p = 1; p <= total; p++) {
        doc.setPage(p);
        doc.setDrawColor(200, 200, 200); doc.line(8, pageH - 10, pageW - 8, pageH - 10);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(150, 150, 150);
        doc.text(lab.lab_name, 8, pageH - 6);
        doc.text(`${LAB_CONFIG.technicianName} — ${LAB_CONFIG.technicianTitle}`, pageW / 2, pageH - 6, { align: 'center' });
        doc.text(`Page ${p} of ${total}`, pageW - 8, pageH - 6, { align: 'right' });
      }

      setPdfProgress({ label: 'Saving PDF…', percent: 95 });
      await yieldToUI();
      const buf = doc.output('arraybuffer') as ArrayBuffer;
      cacheReport(cacheKey, buf);
      const filename = `ILAKIZA_PatientRegister_${slugDate(todayISO)}.pdf`;
      const result = triggerPdfDownload(buf, filename);
      setPdfResult(result);

      setPdfProgress({ label: 'Done!', percent: 100 });
      await yieldToUI();
      toast.success(`PDF downloaded — ${filename}`);
    } catch {
      toast.error('PDF export failed. Please try again.');
    } finally {
      setExporting(false);
      setTimeout(() => setPdfProgress(null), 400);
    }
  };

  // ── Print: generate PDF → open in new tab for Android-compatible printing ──
  const handlePrint = async () => {
    const cacheKey = `patient-register:${filterDateFrom}:${filterDateTo}:${filterStatus}:${filterPayment}:${filtered.length}`;
    const filename  = `ILAKIZA_PatientRegister_${slugDate(todayISO)}.pdf`;

    setPrintLoading(true);
    const safetyTimer = setTimeout(() => {
      setPrintLoading(false);
      toast.error('Print preparation timed out. Please try again.');
    }, 30_000);

    try {
      if (!getCachedReport(cacheKey)) {
        await handlePDF(); // generates, caches, downloads as side-effect
      }
      const bytes = getCachedReport(cacheKey);
      if (!bytes) throw new Error('PDF bytes unavailable after generation');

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

  const filteredTotal = filtered.reduce((s, r) => s + r.amountCharged, 0);

  return (
    <MainLayout>
      <PdfProgressModal progress={pdfProgress} title="Generating PDF Report…" />
      <div className="flex flex-col gap-4 p-4 md:p-6">
        {pdfResult && (
          <PdfResultBar
            result={pdfResult}
            onShare={() => sharePdf(getCachedReport(`patient-register:${filterDateFrom}:${filterDateTo}:${filterStatus}:${filterPayment}:${filtered.length}`) ?? new ArrayBuffer(0), pdfResult.filename)}
            onDismiss={() => setPdfResult(null)}
          />
        )}

        {/* Header */}
        <PageHeader
          title="Patient Register"
          subtitle="Complete record of all patients, tests performed, results and charges."
          icon={BookOpen}
          actions={
            <Button variant="outline" size="sm" onClick={refetch} disabled={loading}>
              <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          }
        />

        {/* Summary cards */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({length: 6}).map((_, i) => <Skeleton key={i} className="h-[84px]" />)}
          </div>
        ) : summary && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard label="Total Records"    value={summary.totalRecords}   sub="All test orders"             icon={BookOpen}      accent />
            <StatCard label="Patients"         value={summary.totalPatients}  sub="Unique patients"             icon={Users} />
            <StatCard label="Tests Ordered"    value={summary.totalTests}     sub="All time"                    icon={FlaskConical} />
            <StatCard label="Completed"        value={summary.completedTests} sub="Results entered"             icon={CheckCircle2} />
            <StatCard label="Pending"          value={summary.pendingTests}   sub="Awaiting results"            icon={Clock} />
            <StatCard label="Total Charged"    value={fmtMoney(summary.totalCharged)} sub={`Paid: ${fmtMoney(summary.totalPaid)}`} icon={Banknote} accent />
          </div>
        )}

        {/* Filters + Export bar */}
        <Card>
          <CardContent className="p-4 flex flex-col gap-3">
            <div className="flex flex-col md:flex-row gap-3 items-end flex-wrap">
              {/* Search */}
              <div className="flex-1 min-w-[200px]">
                <Label className="text-xs mb-1 block">Search</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Patient name, ID, test name or result…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>
              {/* Status */}
              <div className="w-full md:w-40">
                <Label className="text-xs mb-1 block">Result Status</Label>
                <Select value={filterStatus} onValueChange={v => setFilterStatus(v as typeof filterStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="none">Hakuna Kipimo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {/* Payment */}
              <div className="w-full md:w-36">
                <Label className="text-xs mb-1 block">Payment</Label>
                <Select value={filterPayment} onValueChange={v => setFilterPayment(v as typeof filterPayment)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="Paid">Paid</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {/* Date from */}
              <div className="w-full md:w-38">
                <Label className="text-xs mb-1 block">Date From</Label>
                <Input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} />
              </div>
              {/* Date to */}
              <div className="w-full md:w-38">
                <Label className="text-xs mb-1 block">Date To</Label>
                <Input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} />
              </div>
              {isFiltered && (
                <Button variant="ghost" size="sm" className="shrink-0 self-end" onClick={clearFilters}>Clear</Button>
              )}
            </div>
            {/* Export row */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-muted-foreground flex-1">
                Showing <strong className="text-foreground">{filtered.length}</strong> records
                {isFiltered && <> (filtered) — Total: <strong className="text-foreground">{fmtMoney(filteredTotal)}</strong></>}
                {isFiltered && <Badge variant="secondary" className="ml-2 text-xs">Filtered</Badge>}
              </span>
              <div className="flex gap-2 shrink-0">
                <Separator orientation="vertical" className="h-7 self-center hidden md:block" />
                <Button variant="outline" size="sm" onClick={handlePDF} disabled={exporting || loading || !!pdfProgress}>
                  <FileDown className="w-4 h-4 mr-1.5" /> Download PDF
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportExcel(filtered, lab.lab_name)} disabled={loading}>
                  <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportCSV(filtered)} disabled={loading}>
                  <TrendingUp className="w-4 h-4 mr-1.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={handlePrint}
                  disabled={loading || exporting || !!pdfProgress || printLoading}
                >
                  <Printer className="w-4 h-4 mr-1.5" />
                  {printLoading ? 'Preparing…' : 'Print'}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Table */}
        {loading ? (
          <div className="space-y-2">
            {Array.from({length: 8}).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <BookOpen className="w-12 h-12 opacity-20" />
            <p className="text-base font-medium">
              {records.length === 0 ? 'No records found.' : 'No records match your filters.'}
            </p>
            {isFiltered && (
              <Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>
            )}
          </div>
        ) : (
          <Card>
            <div className="w-full max-w-full overflow-x-auto bg-card rounded-lg">
              <Table className="[&>div]:max-w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap w-10 text-center">#</TableHead>
                    <TableHead className="whitespace-nowrap">Patient Name</TableHead>
                    <TableHead className="whitespace-nowrap">Patient ID</TableHead>
                    <TableHead className="whitespace-nowrap text-center">Sex</TableHead>
                    <TableHead className="whitespace-nowrap">Age</TableHead>
                    <TableHead className="whitespace-nowrap">Date Tested</TableHead>
                    <TableHead className="whitespace-nowrap">Test Performed</TableHead>
                    <TableHead className="whitespace-nowrap">Result</TableHead>
                    <TableHead className="whitespace-nowrap text-right">Charge</TableHead>
                    <TableHead className="whitespace-nowrap text-center">Payment</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((row, idx) => (
                    <TableRow key={row.orderId} className="hover:bg-muted/30">
                      <TableCell className="whitespace-nowrap text-center text-xs text-muted-foreground tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-medium text-sm">
                        {row.patientName}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {row.patientId}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center text-xs text-muted-foreground">
                        {row.gender}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {row.age}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm tabular-nums">
                        {row.dateTestedDisplay}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">
                        <div>
                          <span className="font-medium">{row.testName}</span>
                          {row.testCategory && (
                            <span className="ml-1.5 text-xs text-muted-foreground">({row.testCategory})</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap max-w-[220px]">
                        <ResultBadge status={row.resultStatus} result={row.result} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right text-sm tabular-nums font-medium">
                        {fmtMoney(row.amountCharged)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center">
                        <PayBadge status={row.paymentStatus} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                {/* Footer totals row */}
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/40">
                    <td colSpan={8} className="px-4 py-2.5 text-sm font-semibold text-right text-foreground">
                      Total ({filtered.length} records)
                    </td>
                    <td className="px-4 py-2.5 text-sm font-bold text-right text-foreground tabular-nums whitespace-nowrap">
                      {fmtMoney(filteredTotal)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </Table>
            </div>
          </Card>
        )}
      </div>

      {/* Print styles */}
      <style>{`
        @media print {
          body > *:not(#root) { display: none !important; }
          .no-print { display: none !important; }
          table { font-size: 11px; }
          thead { display: table-header-group; }
        }
      `}</style>
    </MainLayout>
  );
}
