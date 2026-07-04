import { useEffect, useRef, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { useSignature } from '@/hooks/useSignature';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { canExportFinancials } from '@/lib/permissions';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import {
  Search, FileText, Printer, Users, CheckCircle2, Pencil,
  Trash2, Eye, X, Download, FileSpreadsheet, FileDown,
  CalendarDays, CalendarRange, Calendar,
} from 'lucide-react';
import type { Patient, TestOrder } from '@/types/types';
import { LAB_CONFIG } from '@/lib/labConfig';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { SignatureImage } from '@/components/ui/SignatureImage';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import {
  compressLogoImage, getCachedReport, cacheReport,
  triggerPdfDownload, sharePdf, openPdfForPrint,
  type ProgressUpdate, type PdfDownloadResult,
} from '@/lib/pdfUtils';
import PdfProgressModal from '@/components/common/PdfProgressModal';
import PdfResultBar from '@/components/common/PdfResultBar';

// ── Types ─────────────────────────────────────────────────────────────────────

type DateFilter = 'today' | 'week' | 'month' | 'custom';

interface ReportRow {
  dateTested: string;
  patientName: string;
  patientId: string;
  sex: string;
  age: string;
  address: string;
  testName: string;
  result: string;
  referenceRange: string;
  amountCharged: string;
  paymentStatus: string;
  technician: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function patientAge(p: Patient) {
  return p.age_value != null ? `${p.age_value} ${p.age_unit ?? 'Years'}` : '—';
}

function fmtTZS(n: number) {
  return 'TZS ' + Math.round(n).toLocaleString();
}

function todayStr() { return new Date().toISOString().split('T')[0]; }

function weekFromStr() {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday
  d.setDate(d.getDate() + diff);
  return d.toISOString().split('T')[0];
}

function monthFromStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ReportsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { branches, selectedBranchId, setSelectedBranchId } = useBranch();
  const { settings: lab } = useLabSettings();
  const { signature: techSignature } = useSignature();

  // ── Patient list state ──────────────────────────────────────
  const [allPatients, setAllPatients] = useState<Patient[]>([]);
  const [patientSearch, setPatientSearch] = useState('');
  const [listLoading, setListLoading] = useState(true);

  // ── Selected patient / report state ─────────────────────────
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [orders, setOrders] = useState<TestOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  // ── Delete state ─────────────────────────────────────────────
  const [deleteTarget, setDeleteTarget] = useState<Patient | null>(null);
  const [deleting, setDeleting] = useState(false);

  // ── Export / filter state ────────────────────────────────────
  const [dateFilter, setDateFilter] = useState<DateFilter>('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [exportRows, setExportRows] = useState<ReportRow[]>([]);
  const [exportLoading, setExportLoading] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<ProgressUpdate | null>(null);
  const [pdfResult,   setPdfResult]   = useState<PdfDownloadResult | null>(null);
  const [printLoading, setPrintLoading] = useState(false);

  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchAllPatients().then(() => {
      const pid = searchParams.get('patient');
      if (pid) loadPatientById(pid);
    });
  }, []);

  // Auto-fetch export rows whenever filter or branch changes
  useEffect(() => {
    fetchExportRows();
  }, [dateFilter, customFrom, customTo, selectedBranchId]);

  const fetchAllPatients = useCallback(async () => {
    setListLoading(true);
    try {
      if (navigator.onLine) {
        const { data, error } = await supabase
          .from('patients')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200);
        if (error) throw error;
        setAllPatients(Array.isArray(data) ? data : []);
      } else {
        const { offlineDB } = await import('@/lib/offlineDB');
        const local = await offlineDB.patients.orderBy('created_at').reverse().toArray();
        setAllPatients(local as unknown as Patient[]);
      }
    } catch {
      toast.error('Failed to load patients');
    } finally {
      setListLoading(false);
    }
  }, []);

  // ── Date range from current filter ───────────────────────────
  const getDateRange = useCallback((): { from: string; to: string } | null => {
    const today = todayStr();
    if (dateFilter === 'today')  return { from: today, to: today };
    if (dateFilter === 'week')   return { from: weekFromStr(), to: today };
    if (dateFilter === 'month')  return { from: monthFromStr(), to: today };
    if (dateFilter === 'custom') {
      if (!customFrom || !customTo) return null;
      return { from: customFrom, to: customTo };
    }
    return null;
  }, [dateFilter, customFrom, customTo]);

  // ── Fetch rows for export table ───────────────────────────────
  const fetchExportRows = useCallback(async () => {
    const range = getDateRange();
    if (!range) { setExportRows([]); return; }
    setExportLoading(true);
    try {
      // Fetch completed test orders in date range (by result_entered_at)
      let query = supabase
        .from('test_orders')
        .select('*, test_type:test_types(*), patient:patients(*), bill:bills(payment_status, total_amount)')
        .eq('status', 'completed')
        .not('result_entered_at', 'is', null)
        .gte('result_entered_at', range.from + 'T00:00:00')
        .lte('result_entered_at', range.to + 'T23:59:59')
        .order('result_entered_at', { ascending: false });
      if (selectedBranchId) query = query.eq('branch_id', selectedBranchId);
      const { data: ordersData, error } = await query;

      if (error) throw error;

      const rows: ReportRow[] = (ordersData ?? []).map((o: TestOrder) => {
        const pat = o.patient;
        return {
          dateTested:     o.result_entered_at
                            ? new Date(o.result_entered_at).toLocaleDateString('en-GB')
                            : '—',
          patientName:    pat?.full_name ?? '—',
          patientId:      pat?.patient_id ?? '—',
          sex:            pat?.gender
                            ? pat.gender.charAt(0).toUpperCase() + pat.gender.slice(1)
                            : '—',
          age:            pat?.age_value != null
                            ? `${pat.age_value} ${pat.age_unit ?? 'Yrs'}`
                            : '—',
          address:        (pat as (typeof pat & { address?: string }) | undefined)?.address ?? '—',
          testName:       o.test_type?.name ?? '—',
          result:         o.result_value ?? '—',
          referenceRange: o.test_type?.reference_range ?? '—',
          amountCharged:  fmtTZS(o.ordered_price ?? o.test_type?.price ?? 0),
          paymentStatus:  (o.bill as { payment_status?: string } | null)?.payment_status
                            ? ((o.bill as { payment_status: string }).payment_status.charAt(0).toUpperCase()
                                + (o.bill as { payment_status: string }).payment_status.slice(1))
                            : 'Pending',
          technician:     o.result_entered_by ?? lab.branch_manager ?? LAB_CONFIG.technicianName,
        };
      });

      setExportRows(rows);
    } catch {
      toast.error('Failed to load report data');
    } finally {
      setExportLoading(false);
    }
  }, [getDateRange]);

  const displayedPatients = patientSearch.trim()
    ? allPatients.filter(p => {
        const q = patientSearch.toLowerCase();
        return (
          p.full_name.toLowerCase().includes(q) ||
          p.patient_id.toLowerCase().includes(q) ||
          (p.phone ?? '').includes(patientSearch)
        );
      })
    : allPatients;

  const loadPatientById = async (id: string) => {
    if (navigator.onLine) {
      const { data } = await supabase.from('patients').select('*').eq('id', id).maybeSingle();
      if (data) { setSelectedPatient(data); loadOrders(id); }
    } else {
      const { offlineDB } = await import('@/lib/offlineDB');
      const data = await offlineDB.patients.get(id);
      if (data) { setSelectedPatient(data as unknown as Patient); loadOrders(id); }
    }
  };

  const loadOrders = async (patientId: string) => {
    setOrdersLoading(true);
    try {
      if (navigator.onLine) {
        const { data, error } = await supabase
          .from('test_orders')
          .select('*, test_type:test_types(*), bill:bills(payment_status, total_amount)')
          .eq('patient_id', patientId)
          .order('ordered_at', { ascending: true });
        if (error) throw error;
        setOrders(Array.isArray(data) ? data : []);
      } else {
        const { offlineDB } = await import('@/lib/offlineDB');
        const localOrders = await offlineDB.testOrders.where('patient_id').equals(patientId).toArray();
        const testTypes = await offlineDB.testTypes.toArray();
        const typeMap = Object.fromEntries(testTypes.map(t => [t.id, t]));
        const joined = localOrders
          .sort((a, b) => a.ordered_at.localeCompare(b.ordered_at))
          .map(o => ({ ...o, test_type: typeMap[o.test_type_id] ?? null }));
        setOrders(joined as unknown as TestOrder[]);
      }
    } catch {
      toast.error('Failed to load test results');
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('patients').delete().eq('id', deleteTarget.id);
      if (error) throw new Error(error.message);
      toast.success(`Patient "${deleteTarget.full_name}" deleted permanently`);
      if (selectedPatient?.id === deleteTarget.id) { setSelectedPatient(null); setOrders([]); }
      setDeleteTarget(null);
      fetchAllPatients();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete patient');
    } finally {
      setDeleting(false);
    }
  };

  // ── Print ─────────────────────────────────────────────────────────────────
  // NOTE: defined after downloadPDF so it can call it on cache miss.


  const COLUMNS = [
    'Date Tested', 'Patient Name', 'Patient ID',
    'Sex', 'Age', 'Address', 'Test Name', 'Result',
    'Reference Range', 'Amount Charged (TZS)', 'Payment Status', 'Technician',
  ];

  const filterLabel = () => {
    if (dateFilter === 'today') return `Today — ${new Date().toLocaleDateString('en-GB')}`;
    if (dateFilter === 'week')  return `This Week (${weekFromStr()} to ${todayStr()})`;
    if (dateFilter === 'month') return `This Month (${monthFromStr()} to ${todayStr()})`;
    if (dateFilter === 'custom' && customFrom && customTo)
      return `${new Date(customFrom).toLocaleDateString('en-GB')} – ${new Date(customTo).toLocaleDateString('en-GB')}`;
    return '';
  };

  const rowsToMatrix = (r: ReportRow): string[] => [
    r.dateTested, r.patientName, r.patientId,
    r.sex, r.age, r.address, r.testName, r.result,
    r.referenceRange, r.amountCharged, r.paymentStatus, r.technician,
  ];

  const downloadPDF = async () => {
    if (!exportRows.length) { toast.error('No data to export'); return; }

    // Check report cache (key = filter + branch + row count)
    const cacheKey = `reports:${dateFilter}:${customFrom}:${customTo}:${selectedBranchId ?? 'all'}:${exportRows.length}`;
    const cached = getCachedReport(cacheKey);
    if (cached) {
      const filename = `ILAKIZA_PatientRegister_${dateFilter}_${todayStr()}.pdf`;
      const result = triggerPdfDownload(cached, filename);
      setPdfResult(result);
      toast.success(`PDF downloaded — ${filename}`);
      return;
    }

    setPdfProgress({ label: 'Initialising…', percent: 0 });
    try {
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageW   = doc.internal.pageSize.getWidth();
      const pageH   = doc.internal.pageSize.getHeight();
      const marginL = 10;
      const marginR = 10;

      // ── Logo (compressed, cached) ─────────────────────────────
      setPdfProgress({ label: 'Compressing logo…', percent: 5 });
      await Promise.resolve(); // let modal paint
      const logoData = lab.logo ? await compressLogoImage(lab.logo) : null;

      // ── Lab header ────────────────────────────────────────────
      setPdfProgress({ label: 'Building header…', percent: 15 });
      await Promise.resolve();
      if (logoData) doc.addImage(logoData, 'JPEG', marginL, 4, 16, 16, undefined, 'FAST');
      doc.setFontSize(12); doc.setTextColor(15, 118, 110);
      doc.text(lab.lab_name, pageW / 2, 12, { align: 'center' });
      doc.setFontSize(7.5); doc.setTextColor(80, 80, 80);
      doc.text(lab.motto, pageW / 2, 17, { align: 'center' });
      doc.text(`Tel: ${lab.phone1}  ·  Email: ${lab.email}`, pageW / 2, 21, { align: 'center' });
      doc.setFontSize(10); doc.setTextColor(20, 20, 20);
      doc.text('Patient Test Register', pageW / 2, 27, { align: 'center' });
      doc.setFontSize(7.5); doc.setTextColor(100, 100, 100);
      doc.text(`Period: ${filterLabel()}`, marginL, 33);
      doc.text(`Generated: ${new Date().toLocaleString('en-GB')}`, marginL, 37);
      doc.text(`Total Records: ${exportRows.length}`, marginL, 41);

      // ── Table layout ──────────────────────────────────────────
      const colW    = [22, 34, 20, 10, 12, 22, 36, 22, 34, 22, 18, 25];
      const rowH    = 7;
      const headH   = 7;
      const fontSize = 6.5;
      const padL    = 1.5;

      const colX: number[] = [];
      let cx = marginL;
      for (const w of colW) { colX.push(cx); cx += w; }

      const drawHeader = (y: number) => {
        doc.setFillColor(15, 118, 110);
        doc.rect(marginL, y, pageW - marginL - marginR, headH, 'F');
        doc.setFontSize(fontSize); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
        COLUMNS.forEach((col, ci) => {
          const maxW  = colW[ci] - padL * 2;
          const label = doc.splitTextToSize(col, maxW)[0] ?? col;
          doc.text(label, colX[ci] + padL, y + headH - 2);
        });
      };

      const drawRow = (data: string[], y: number, shade: boolean) => {
        if (shade) {
          doc.setFillColor(240, 253, 250);
          doc.rect(marginL, y, pageW - marginL - marginR, rowH, 'F');
        }
        doc.setFont('helvetica', 'normal'); doc.setFontSize(fontSize); doc.setTextColor(20, 20, 20);
        data.forEach((cell, ci) => {
          const maxW = colW[ci] - padL * 2;
          const line = doc.splitTextToSize(String(cell ?? ''), maxW)[0] ?? '';
          doc.text(line, colX[ci] + padL, y + rowH - 2);
        });
        doc.setDrawColor(220, 220, 220); doc.setLineWidth(0.1);
        doc.line(marginL, y + rowH, pageW - marginR, y + rowH);
      };

      // ── Async row render with pagination & progress ───────────
      setPdfProgress({ label: 'Building table rows…', percent: 20 });
      let curY = 45;
      drawHeader(curY);
      curY += headH;

      const CHUNK = 50;
      for (let i = 0; i < exportRows.length; i++) {
        if (curY + rowH > pageH - 10) {
          doc.addPage();
          curY = 10;
          drawHeader(curY);
          curY += headH;
        }
        drawRow(rowsToMatrix(exportRows[i]), curY, i % 2 === 1);
        curY += rowH;
        if ((i + 1) % CHUNK === 0) {
          const pct = 20 + Math.round(((i + 1) / exportRows.length) * 65);
          setPdfProgress({ label: `Rendering rows ${i + 1} / ${exportRows.length}…`, percent: pct });
          await Promise.resolve(); // yield to UI
        }
      }

      // ── Footer on every page ──────────────────────────────────
      setPdfProgress({ label: 'Adding page footers…', percent: 88 });
      await Promise.resolve();
      const pageCount = (doc as jsPDF & { internal: { getNumberOfPages: () => number } }).internal.getNumberOfPages();
      for (let p = 1; p <= pageCount; p++) {
        doc.setPage(p);
        doc.setFontSize(6.5); doc.setTextColor(150);
        doc.text(`${lab.lab_name} — Confidential — Page ${p} of ${pageCount}`, pageW / 2, pageH - 4, { align: 'center' });
      }

      // ── Save & cache ──────────────────────────────────────────
      setPdfProgress({ label: 'Saving PDF…', percent: 95 });
      await Promise.resolve();
      const pdfBytes = doc.output('arraybuffer') as ArrayBuffer;
      cacheReport(cacheKey, pdfBytes);
      const filename = `ILAKIZA_PatientRegister_${dateFilter}_${todayStr()}.pdf`;
      const result = triggerPdfDownload(pdfBytes, filename);
      setPdfResult(result);

      setPdfProgress({ label: 'Done!', percent: 100 });
      await Promise.resolve();
      toast.success(`PDF downloaded — ${filename}`);
    } catch (err) {
      console.error('PDF error:', err);
      toast.error('Failed to generate PDF. Please try again.');
    } finally {
      setTimeout(() => setPdfProgress(null), 400);
    }
  };

  // ── Print: generate PDF → open in new tab for Android-compatible printing ──
  const handlePrint = async () => {
    const cacheKey = `reports:${dateFilter}:${customFrom}:${customTo}:${selectedBranchId ?? 'all'}:${exportRows.length}`;
    const filename  = `ILAKIZA_PatientRegister_${dateFilter}_${todayStr()}.pdf`;

    setPrintLoading(true);
    // 30-second safety net — button can never stay stuck
    const safetyTimer = setTimeout(() => {
      setPrintLoading(false);
      toast.error('Print preparation timed out. Please try again.');
    }, 30_000);

    try {
      // Use cached bytes when available; otherwise generate + cache (also downloads as side-effect)
      if (!getCachedReport(cacheKey)) {
        await downloadPDF();
      }
      const bytes = getCachedReport(cacheKey);
      if (!bytes) throw new Error('PDF bytes unavailable after generation');

      const outcome = openPdfForPrint(bytes, filename);
      if (outcome === 'blocked') {
        // Popup blocked (common on Android with strict settings) — fall back to download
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

  const downloadExcel = () => {
    if (!exportRows.length) { toast.error('No data to export'); return; }
    try {
      const wsData = [
        [lab.lab_name],
        [`Period: ${filterLabel()}`],
        [`Generated: ${new Date().toLocaleString('en-GB')}`],
        [],
        COLUMNS,
        ...exportRows.map(rowsToMatrix),
      ];
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      // col widths: Date|Name|ID|Sex|Age|Addr|Test|Result|RefRange|Amount|Status|Tech
      ws['!cols'] = [14, 24, 16, 6, 8, 18, 22, 14, 18, 16, 12, 18].map(w => ({ wch: w }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Patient Register');
      XLSX.writeFile(wb, `ILAKIZA_PatientRegister_${dateFilter}_${todayStr()}.xlsx`);
      toast.success('Excel file downloaded successfully');
    } catch {
      toast.error('Failed to generate Excel file');
    }
  };

  const downloadCSV = () => {
    if (!exportRows.length) { toast.error('No data to export'); return; }
    try {
      const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
      const lines = [
        COLUMNS.map(escape).join(','),
        ...exportRows.map(r => rowsToMatrix(r).map(escape).join(',')),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href = url; a.download = `ILAKIZA_PatientRegister_${dateFilter}_${todayStr()}.csv`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('CSV downloaded successfully');
    } catch {
      toast.error('Failed to generate CSV');
    }
  };

  const completedOrders = orders.filter(o => o.status === 'completed');
  const reportDate = new Date().toLocaleDateString('en-GB', { dateStyle: 'long' });

  return (
    <MainLayout>
      <PdfProgressModal progress={pdfProgress} title="Generating PDF Report…" />
      <div className="space-y-4 max-w-5xl mx-auto">
        {pdfResult && (
          <PdfResultBar
            result={pdfResult}
            onShare={() => sharePdf(getCachedReport(`reports:${dateFilter}:${customFrom}:${customTo}:${selectedBranchId ?? 'all'}:${exportRows.length}`) ?? new ArrayBuffer(0), pdfResult.filename)}
            onDismiss={() => setPdfResult(null)}
          />
        )}

        {/* ── Page header ────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-3 no-print">
          <PageHeader
            icon={FileText}
            title="Patient Reports"
            subtitle={`${allPatients.length} registered patients`}
            className="mb-0 flex-1"
          />
          {selectedPatient && completedOrders.length > 0 && canExportFinancials(profile?.role) && (
            <Button variant="outline" size="sm" className="gap-2 shrink-0" onClick={handlePrint}
              disabled={exportLoading || !exportRows.length || !!pdfProgress || printLoading}
            >
              <Printer className="w-4 h-4" />
              <span className="hidden md:inline">{printLoading ? 'Preparing…' : 'Print'}</span>
            </Button>
          )}
        </div>

        {/* ── Export / Filter Panel ───────────────────────────── */}
        {canExportFinancials(profile?.role) && (
          <Card className="border border-border no-print">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Download className="w-4 h-4 text-primary" />
                Export Reports
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">

              {/* Branch filter */}
              {branches.length > 1 && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Branch</Label>
                  <Select value={selectedBranchId ?? 'all'} onValueChange={v => setSelectedBranchId(v === 'all' ? null : v)}>
                    <SelectTrigger className="h-8 text-sm w-full md:w-64">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Branches</SelectItem>
                      {branches.map(b => (
                        <SelectItem key={b.id} value={b.id}>{b.is_main ? '★ ' : ''}{b.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Date filter buttons */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Date Range</Label>
                <div className="flex flex-wrap gap-2">
                  {([
                    { key: 'today' as DateFilter, label: 'Today',      icon: Calendar },
                    { key: 'week'  as DateFilter, label: 'This Week',  icon: CalendarDays },
                    { key: 'month' as DateFilter, label: 'This Month', icon: CalendarRange },
                    { key: 'custom' as DateFilter, label: 'Custom Range', icon: CalendarDays },
                  ]).map(({ key, label, icon: Icon }) => (
                    <Button
                      key={key}
                      size="sm"
                      variant={dateFilter === key ? 'default' : 'outline'}
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => setDateFilter(key)}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Custom date inputs */}
              {dateFilter === 'custom' && (
                <div className="flex flex-wrap gap-3 items-end">
                  <div className="space-y-1">
                    <Label className="text-xs">From</Label>
                    <Input
                      type="date"
                      value={customFrom}
                      onChange={e => setCustomFrom(e.target.value)}
                      className="h-8 text-sm w-40"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">To</Label>
                    <Input
                      type="date"
                      value={customTo}
                      onChange={e => setCustomTo(e.target.value)}
                      className="h-8 text-sm w-40"
                    />
                  </div>
                </div>
              )}

              {/* Summary line */}
              {exportLoading ? (
                <Skeleton className="h-4 w-48 bg-muted" />
              ) : (
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{exportRows.length}</span> record{exportRows.length !== 1 ? 's' : ''} found
                  {filterLabel() ? <> · <span className="font-medium">{filterLabel()}</span></> : ''}
                </p>
              )}

              {/* Export buttons */}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 gap-2 border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/30"
                  onClick={downloadPDF}
                  disabled={exportLoading || !exportRows.length || !!pdfProgress}
                >
                  <FileDown className="w-4 h-4" />
                  Download PDF
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 gap-2 border-green-300 text-green-700 hover:bg-green-50 dark:border-green-800 dark:text-green-400 dark:hover:bg-green-950/30"
                  onClick={downloadExcel}
                  disabled={exportLoading || !exportRows.length}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 gap-2 border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 dark:hover:bg-blue-950/30"
                  onClick={downloadCSV}
                  disabled={exportLoading || !exportRows.length}
                >
                  <FileText className="w-4 h-4" />
                  Download CSV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 gap-2"
                  onClick={handlePrint}
                  disabled={exportLoading || !exportRows.length || !!pdfProgress || printLoading}
                >
                  <Printer className="w-4 h-4" />
                  {printLoading ? 'Preparing…' : 'Print Report'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Export data preview table ───────────────────────── */}
        {canExportFinancials(profile?.role) && (
          <Card className="border border-border no-print">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                Report Preview
                {exportRows.length > 0 && (
                  <Badge variant="secondary" className="ml-1 text-xs">{exportRows.length} records</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {exportLoading ? (
                <div className="space-y-px px-4 pb-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full bg-muted" />
                  ))}
                </div>
              ) : exportRows.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <FileText className="w-8 h-8 mb-2 opacity-30" />
                  <p className="text-sm">
                    {dateFilter === 'custom' && (!customFrom || !customTo)
                      ? 'Select a date range to preview records'
                      : 'No completed test records found for the selected period'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px]">
                    <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm">
                      <tr className="border-t border-border">
                        {COLUMNS.map(col => (
                          <th key={col} className="text-left text-xs font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {exportRows.map((row, i) => (
                        <tr key={i} className={`border-t border-border text-xs ${i % 2 === 0 ? 'bg-background' : 'bg-muted/20'}`}>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">{row.dateTested}</td>
                          <td className="px-3 py-2 font-medium whitespace-nowrap">{row.patientName}</td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap text-primary">{row.patientId}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.sex}</td>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">{row.age}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.address}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.testName}</td>
                          <td className="px-3 py-2 font-semibold whitespace-nowrap">{row.result}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{row.referenceRange}</td>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums font-medium">{row.amountCharged}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className={
                                row.paymentStatus.toLowerCase() === 'paid'
                                  ? 'border-green-300 text-green-700 bg-green-50 dark:border-green-800 dark:text-green-400'
                                  : row.paymentStatus.toLowerCase() === 'cancelled'
                                  ? 'border-destructive/50 text-destructive'
                                  : 'border-amber-300 text-amber-700 bg-amber-50 dark:border-amber-800 dark:text-amber-400'
                              }
                            >
                              {row.paymentStatus}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{row.technician}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Patient list card ──────────────────────────────── */}
        <Card className="border border-border no-print">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" /> All Patients
              </CardTitle>
              {patientSearch && (
                <button
                  onClick={() => setPatientSearch('')}
                  className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground transition-colors"
                >
                  <X className="w-3 h-3" /> Clear
                </button>
              )}
            </div>
            <div className="relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, ID or phone…"
                value={patientSearch}
                onChange={e => setPatientSearch(e.target.value)}
                className="pl-9 px-9"
              />
            </div>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {listLoading ? (
              <div className="space-y-px">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="px-4 py-3 border-t border-border">
                    <Skeleton className="h-4 w-44 bg-muted mb-1.5" />
                    <Skeleton className="h-3 w-28 bg-muted" />
                  </div>
                ))}
              </div>
            ) : displayedPatients.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <Users className="w-8 h-8 mb-2 opacity-30" />
                <p className="text-sm">
                  {patientSearch ? 'No patients match your search' : 'No patients registered yet'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full min-w-[580px]">
                    <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm">
                      <tr className="border-t border-border">
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Patient Name</th>
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Patient ID</th>
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Age</th>
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Gender</th>
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Reg. Date</th>
                        <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedPatients.map(p => {
                        const isSelected = selectedPatient?.id === p.id;
                        return (
                          <tr
                            key={p.id}
                            className={`border-t border-border transition-colors ${
                              isSelected ? 'bg-primary/5' : 'hover:bg-muted/30'
                            }`}
                          >
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${isSelected ? 'bg-primary text-primary-foreground' : 'bg-primary/10'}`}>
                                  <span className={`text-[10px] font-bold uppercase ${isSelected ? '' : 'text-primary'}`}>
                                    {p.full_name[0]}
                                  </span>
                                </div>
                                <span className="text-sm font-medium truncate max-w-[140px]">{p.full_name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span className="font-mono text-xs font-medium text-primary tabular-nums">{p.patient_id}</span>
                            </td>
                            <td className="px-4 py-2.5 text-sm tabular-nums whitespace-nowrap">{patientAge(p)}</td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {p.gender
                                ? <Badge variant="outline" className="capitalize text-xs">{p.gender}</Badge>
                                : <span className="text-muted-foreground text-xs">—</span>
                              }
                            </td>
                            <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                              {new Date(p.created_at).toLocaleDateString('en-GB')}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-primary"
                                  onClick={() => { setSelectedPatient(p); loadOrders(p.id); }}
                                  title="View report"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-primary"
                                  onClick={() => navigate(`/patients/${p.id}/edit`)}
                                  title="Edit patient"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  onClick={() => setDeleteTarget(p)}
                                  title="Delete patient"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Individual patient report ───────────────────────── */}
        {selectedPatient && (
          <>
            {ordersLoading ? (
              <div className="space-y-3 no-print">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 w-full bg-muted" />
                ))}
              </div>
            ) : orders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground no-print">
                <FileText className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">No test orders found for <strong>{selectedPatient.full_name}</strong></p>
              </div>
            ) : (
              <div
                ref={reportRef}
                className="print-report bg-white border border-border rounded p-5 space-y-4"
                style={{ fontFamily: 'Arial, sans-serif', color: '#111827' }}
              >
                {/* Lab header */}
                <div className="flex items-start gap-4">
                  <img
                    src={lab.logo}
                    alt={lab.lab_name}
                    className="w-16 h-16 rounded-full object-cover shrink-0 border-2"
                    style={{ borderColor: '#0D9488' }}
                  />
                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm font-bold leading-tight uppercase" style={{ color: '#0D9488' }}>
                      {lab.lab_name}
                    </h2>
                    <p className="text-xs font-medium mt-0.5" style={{ color: '#374151' }}>{lab.motto}</p>
                    <p className="text-xs text-gray-500 mt-0.5">Email: {lab.email}</p>
                    <p className="text-xs text-gray-500">Tel: {lab.phone1}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs text-gray-500">Report No:</p>
                    <p className="text-xs font-mono font-semibold tabular-nums" style={{ color: '#0D9488' }}>
                      {selectedPatient.patient_id}-{new Date().getFullYear()}
                    </p>
                  </div>
                </div>

                <div style={{ borderTop: '2px solid #0D9488', marginTop: 4, marginBottom: 4 }} />

                <div className="text-center py-1">
                  <h3 className="text-sm font-bold uppercase tracking-widest" style={{ color: '#0D9488' }}>
                    Laboratory Test Report
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">Date: {reportDate}</p>
                </div>

                <div className="rounded p-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs" style={{ background: '#F3F4F6', border: '1px solid #E5E7EB' }}>
                  {[
                    ['Patient Name', selectedPatient.full_name],
                    ['Patient ID', selectedPatient.patient_id],
                    ['Phone', selectedPatient.phone ?? '—'],
                    ['Gender', selectedPatient.gender ? selectedPatient.gender.charAt(0).toUpperCase() + selectedPatient.gender.slice(1) : '—'],
                    ['Age', patientAge(selectedPatient)],
                    ['Reg. Date', new Date(selectedPatient.created_at).toLocaleDateString('en-GB')],
                  ].map(([label, val]) => (
                    <div key={label} className="flex gap-2">
                      <span style={{ color: '#6B7280', flexShrink: 0 }}>{label}:</span>
                      <span className="font-semibold tabular-nums">{val}</span>
                    </div>
                  ))}
                </div>

                {completedOrders.length > 0 ? (
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <CheckCircle2 className="w-3.5 h-3.5" style={{ color: '#059669' }} />
                      <h4 className="text-xs font-bold uppercase tracking-wide" style={{ color: '#059669' }}>
                        Test Results ({completedOrders.length})
                      </h4>
                    </div>
                    <table className="w-full text-xs" style={{ borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: '#0D9488', color: '#ffffff' }}>
                          <th className="text-left px-2.5 py-1.5 font-semibold">Test Name</th>
                          <th className="text-left px-2.5 py-1.5 font-semibold">Result</th>
                          <th className="text-left px-2.5 py-1.5 font-semibold">Unit</th>
                          <th className="text-left px-2.5 py-1.5 font-semibold">Reference Range</th>
                          <th className="text-left px-2.5 py-1.5 font-semibold">Amount (TZS)</th>
                          <th className="text-left px-2.5 py-1.5 font-semibold">Payment</th>
                          <th className="text-left px-2.5 py-1.5 font-semibold">Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {completedOrders.map((o, i) => {
                          const billStatus = (o.bill as { payment_status?: string } | null)?.payment_status ?? 'pending';
                          return (
                            <tr key={o.id} style={{ background: i % 2 === 0 ? '#F9FAFB' : '#ffffff', borderBottom: '1px solid #E5E7EB' }}>
                              <td className="px-2.5 py-1.5">
                                <p className="font-medium">{o.test_type?.name}</p>
                                {o.test_type?.category && <p style={{ color: '#9CA3AF', fontSize: '10px' }}>{o.test_type.category}</p>}
                              </td>
                              <td className="px-2.5 py-1.5 font-bold tabular-nums">{o.result_value ?? '—'}</td>
                              <td className="px-2.5 py-1.5" style={{ color: '#6B7280' }}>{o.test_type?.unit ?? '—'}</td>
                              <td className="px-2.5 py-1.5" style={{ color: '#6B7280' }}>{o.test_type?.reference_range ?? '—'}</td>
                              <td className="px-2.5 py-1.5 tabular-nums font-semibold">{fmtTZS(o.ordered_price ?? o.test_type?.price ?? 0)}</td>
                              <td className="px-2.5 py-1.5">
                                <span style={{
                                  background: billStatus === 'paid' ? '#D1FAE5' : '#FEF3C7',
                                  color: billStatus === 'paid' ? '#065F46' : '#92400E',
                                  padding: '1px 6px', borderRadius: 4, fontSize: 10, fontWeight: 600,
                                }}>
                                  {billStatus.charAt(0).toUpperCase() + billStatus.slice(1)}
                                </span>
                              </td>
                              <td className="px-2.5 py-1.5 tabular-nums" style={{ color: '#6B7280' }}>
                                {o.result_entered_at ? new Date(o.result_entered_at).toLocaleDateString('en-GB') : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {completedOrders.some(o => o.result_notes) && (
                      <div className="mt-2 space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: '#6B7280' }}>Clinical Notes</p>
                        {completedOrders.filter(o => o.result_notes).map(o => (
                          <div key={o.id} className="rounded p-1.5" style={{ background: '#F3F4F6', border: '1px solid #E5E7EB' }}>
                            <p className="text-xs font-medium">{o.test_type?.name}</p>
                            <p className="text-xs" style={{ color: '#6B7280' }}>{o.result_notes}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-6 text-xs" style={{ color: '#9CA3AF' }}>
                    <FileText className="w-6 h-6 mx-auto mb-1 opacity-30" />
                    <p>No completed results available</p>
                  </div>
                )}

                {/* Signature + Stamp */}
                <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: 12, marginTop: 8 }}>
                  <div className="flex items-end justify-between gap-4">
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 180 }}>
                      <p className="text-xs font-semibold mb-2" style={{ color: '#374151', alignSelf: 'flex-start' }}>Authorized By:</p>
                      <div style={{ width: 150, height: 59, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
                        {techSignature ? (
                          <SignatureImage
                            src={techSignature.public_url}
                            style={{ width: 150, height: 59, objectFit: 'contain', display: 'block' }}
                          />
                        ) : (
                          <div style={{ width: 150, height: 59, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed #D1D5DB', borderRadius: 6 }}>
                            <span style={{ fontSize: 9, color: '#9CA3AF', textAlign: 'center', lineHeight: 1.4 }}>No signature uploaded</span>
                          </div>
                        )}
                      </div>
                      <div style={{ borderTop: '1.5px solid #374151', width: 200, paddingTop: 5, textAlign: 'center' }}>
                        <p style={{ fontSize: 11, fontWeight: 700, color: '#111827', margin: 0 }}>{lab.branch_manager ?? LAB_CONFIG.technicianName}</p>
                        <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0' }}>{LAB_CONFIG.technicianTitle}</p>
                        <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0' }}>{lab.lab_name}</p>
                        <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0', fontVariantNumeric: 'tabular-nums' }}>
                          Date Reported: {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <img
                        src={LAB_CONFIG.stamp}
                        alt="Official Laboratory Stamp"
                        style={{ width: 110, height: 110, objectFit: 'contain', opacity: 0.85 }}
                      />
                    </div>
                  </div>
                </div>

                <div className="text-center text-[10px]" style={{ color: '#9CA3AF', borderTop: '1px solid #E5E7EB', paddingTop: 8 }}>
                  <p className="font-medium" style={{ color: '#374151' }}>{lab.lab_name}</p>
                  <p style={{ color: '#0D9488', fontWeight: 600 }}>{lab.motto}</p>
                  <p>Tel: {lab.phone1} · Email: {lab.email}</p>
                  <p className="mt-1 italic">This report is generated electronically and is valid without a physical signature.</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Delete confirmation ─────────────────────────────── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Patient Permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{deleteTarget?.full_name}</strong> (ID: {deleteTarget?.patient_id}) and
              all associated records including test orders, results, and bills.
              <br /><br />
              <span className="text-destructive font-semibold">This action cannot be undone.</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? 'Deleting…' : 'Yes, Delete Permanently'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}

