/**
 * AnalyticsPage — Laboratory Register & Reports Module
 *
 * Period buttons (Daily / Weekly / Monthly / Custom) →
 * Summary strip → Export bar → Patient Register table →
 * Report Certification footer → Archive
 *
 * Role rules:
 *   admin      — 13 columns (Amount Charged + Payment Status visible)
 *   technician — 11 columns (financials hidden)
 */

import { useEffect, useState, useCallback, useRef, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import { useAnalytics } from '@/hooks/useAnalytics';
import type { AnalyticsPeriod, DateRange } from '@/hooks/useAnalytics';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { useSignature } from '@/hooks/useSignature';
import { savePdf } from '@/lib/pdfDownload';
import type { PdfHandle } from '@/lib/pdfDownload';
import { removeSignatureBackground } from '@/lib/removeSignatureBackground';
import { PdfDownloadResult } from '@/components/ui/PdfDownloadResult';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  Users, FlaskConical, CheckCircle2, TrendingUp,
  DollarSign, Download, FileSpreadsheet, FileText, Printer,
  RefreshCw, ArrowLeft, Search, Archive, Trash2,
  AlertCircle, CalendarCheck, Calendar, CalendarDays, CalendarRange,
  ChevronDown, ChevronUp, BarChart3, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { LAB_CONFIG } from '@/lib/labConfig';
import { canViewFinancials } from '@/lib/permissions';
import type { ReportArchiveRecord } from '@/types/types';
import jsPDF from 'jspdf';
import autoTableImport from 'jspdf-autotable';
import * as XLSX from 'xlsx';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const autoTable: typeof autoTableImport = (autoTableImport as any).default ?? autoTableImport;

// ── Helpers ──────────────────────────────────────────────────────────

function fmt(n: number) { return n.toLocaleString('en-US'); }
function fmtMoney(n: number) {
  return `TZS ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
/** Parse ISO date string (YYYY-MM-DD) as LOCAL date to avoid UTC timezone shift */
function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function fmtDate(iso: string) {
  return parseLocalDate(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
const MONTH_NAMES_FULL_EN = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];
function periodLabel(period: AnalyticsPeriod, range: DateRange | null): string {
  if (!range) return '';
  if (period === 'daily')
    return `Daily Laboratory Register — ${fmtDate(range.from)}`;
  if (period === 'weekly')
    return `Weekly Laboratory Register — ${fmtDate(range.from)} to ${fmtDate(range.to)}`;
  if (period === 'monthly') {
    const [y, m] = range.from.split('-').map(Number);
    return `Monthly Laboratory Register — ${MONTH_NAMES_FULL_EN[m - 1]} ${y}`;
  }
  return `Laboratory Register — ${fmtDate(range.from)} to ${fmtDate(range.to)}`;
}

function registerCardTitle(period: AnalyticsPeriod): string {
  if (period === 'daily')   return 'Daily Laboratory Register';
  if (period === 'weekly')  return 'Weekly Laboratory Register';
  if (period === 'monthly') return 'Monthly Laboratory Register';
  return 'Custom Date Range Register';
}

function registerCardDesc(period: AnalyticsPeriod): string {
  if (period === 'daily')   return "Today's test records — all patients seen today";
  if (period === 'weekly')  return "This week's records — Monday to Sunday";
  if (period === 'monthly') return 'Full month records — all tests this month';
  return 'Select a custom start and end date';
}

// ── Export helpers ────────────────────────────────────────────────────

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
function exportCSV(rows: Record<string, string | number>[], filename: string) {
  if (rows.length === 0) { toast.error('No data to export'); return; }
  const headers = Object.keys(rows[0]);
  const lines   = [
    headers.join(','),
    ...rows.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
  ];
  downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv' }), filename);
}
function exportXLSX(sheets: { name: string; rows: Record<string, string | number>[] }[], filename: string) {
  const wb = XLSX.utils.book_new();
  for (const { name, rows } of sheets) {
    if (rows.length === 0) continue;
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  if (wb.SheetNames.length === 0) { toast.error('No data to export'); return; }
  XLSX.writeFile(wb, filename);
}

// ── 13-col landscape PDF ──────────────────────────────────────────────

async function exportRegisterPDF(params: {
  label: string;
  range: DateRange;
  isAdmin: boolean;
  summary: { totalPatients: number; totalTests: number; completedResults: number; totalRevenue: number };
  rows: RegisterRow[];
  techSignatureUrl: string | null;
}): Promise<PdfHandle> {
  const { label, range, isAdmin, summary, rows, techSignatureUrl } = params;

  let sigDataUrl: string | null = null;
  if (techSignatureUrl) {
    try { sigDataUrl = await removeSignatureBackground(techSignatureUrl); } catch { /* ignore */ }
  }

  async function toDataURL(url: string): Promise<string | null> {
    try {
      const res = await fetch(url); const blob = await res.blob();
      return new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch { return null; }
  }
  const [logoDataUrl, stampDataUrl] = await Promise.all([
    toDataURL(LAB_CONFIG.logo),
    toDataURL(LAB_CONFIG.stamp),
  ]);

  const doc     = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW   = doc.internal.pageSize.getWidth();   // 297
  const pageH   = doc.internal.pageSize.getHeight();  // 210
  const marginL = 10;
  const usable  = pageW - marginL * 2;
  let y = 0;

  const tealRGB  = [13, 148, 136]  as [number, number, number];
  const tealLite = [240, 253, 250] as [number, number, number];
  const tealBand = [204, 245, 240] as [number, number, number];
  const footerText = `${LAB_CONFIG.name}  —  Patient Register`;

  // ── Page header (reused on every page) ───────────────────────
  function drawPageHeader(d: jsPDF) {
    d.setFillColor(...tealRGB);
    d.rect(0, 0, pageW, 28, 'F');
    if (logoDataUrl) { try { d.addImage(logoDataUrl, 'JPEG', 4, 2, 22, 22); } catch { /* skip */ } }
    d.setTextColor(255, 255, 255);
    d.setFontSize(14); d.setFont('helvetica', 'bold');
    d.text(LAB_CONFIG.name, pageW / 2, 10, { align: 'center' });
    const nw = d.getTextWidth(LAB_CONFIG.name);
    d.setDrawColor(255, 255, 255); d.setLineWidth(0.4);
    d.line(pageW / 2 - nw / 2, 12, pageW / 2 + nw / 2, 12);
    d.setFontSize(9); d.setFont('helvetica', 'bolditalic');
    d.text(LAB_CONFIG.motto, pageW / 2, 18, { align: 'center' });
    d.setFont('helvetica', 'normal'); d.setFontSize(7.5);
    d.text(`Tel: ${LAB_CONFIG.phone}  ·  ${LAB_CONFIG.email}`, pageW / 2, 24, { align: 'center' });
    if (stampDataUrl) { try { d.addImage(stampDataUrl, 'PNG', pageW - 27, 2, 22, 22); } catch { /* skip */ } }
    return 32;
  }

  // ── Page footer helper ────────────────────────────────────────
  // Called after all pages exist; loops through all pages
  function stampFooters(totalPages: number) {
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(6.5); doc.setTextColor(120, 120, 120);
      doc.text(footerText, marginL, pageH - 4);
      doc.text(`Page ${i} of ${totalPages}`, pageW - marginL, pageH - 4, { align: 'right' });
    }
  }

  // ── Page 1: header + title + summary ─────────────────────────
  y = drawPageHeader(doc);

  // "PATIENT REGISTER — TESTS & RESULTS" title band
  doc.setFillColor(...tealRGB);
  doc.rect(marginL, y, usable, 12, 'F');
  doc.setTextColor(255, 255, 255); doc.setFontSize(11); doc.setFont('helvetica', 'bold');
  doc.text('PATIENT REGISTER — TESTS & RESULTS', pageW / 2, y + 8, { align: 'center' });
  y += 16;

  // Period subtitle
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(17, 24, 39);
  doc.text(label, pageW / 2, y, { align: 'center' });
  y += 6;

  // Summary stats strip
  const reportDateStr = range.from === range.to
    ? fmtDate(range.from)
    : `${fmtDate(range.from)} — ${fmtDate(range.to)}`;
  const statsCards = [
    { label: 'REPORT DATE',          value: reportDateStr },
    { label: 'TOTAL PATIENTS',        value: fmt(summary.totalPatients) },
    { label: 'TOTAL TESTS PERFORMED', value: fmt(summary.totalTests) },
    ...(isAdmin
      ? [{ label: 'TOTAL REVENUE (TZS)', value: fmtMoney(summary.totalRevenue) }]
      : [{ label: 'RESULTS COMPLETED',  value: fmt(summary.completedResults) }]
    ),
  ];
  const boxH  = 18;
  const cardW = usable / statsCards.length;
  doc.setDrawColor(...tealRGB); doc.setLineWidth(0.5);
  doc.rect(marginL, y, usable, boxH);
  statsCards.forEach((card, idx) => {
    const cx = marginL + idx * cardW;
    if (idx > 0) { doc.setLineWidth(0.3); doc.line(cx, y, cx, y + boxH); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(...tealRGB);
    doc.text(card.label, cx + cardW / 2, y + 5.5, { align: 'center' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(17, 24, 39);
    doc.text(card.value, cx + cardW / 2, y + 13.5, { align: 'center' });
  });
  y += boxH + 3;

  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(107, 114, 128);
  doc.text(`Generated: ${new Date().toLocaleString('en-GB')}  ·  ${rows.length} record${rows.length !== 1 ? 's' : ''}`,
    marginL + usable, y, { align: 'right' });
  y += 5;

  // ── Grouped patient register table ───────────────────────────
  // Build flat body: for each unique patient a teal header row,
  // then one compact row per test below it.

  type RegBodyRow = {
    __type: 'patient' | 'test';
    sn: string | number;
    name: string;
    pid: string;
    test: string;
    result: string;
    refrange: string;
    amount: string;
    date: string;
    tech: string;
  };

  // Group rows by patient
  const patientMap = new Map<string, { name: string; pid: string; tests: RegisterRow[] }>();
  rows.forEach(r => {
    const key = r.patientId || r.patientName;
    if (!patientMap.has(key)) patientMap.set(key, { name: r.patientName, pid: r.patientId, tests: [] });
    patientMap.get(key)!.tests.push(r);
  });
  const patients = Array.from(patientMap.values());

  const body: RegBodyRow[] = [];
  patients.forEach((pt, ptIdx) => {
    // Patient header row
    body.push({
      __type: 'patient',
      sn:     ptIdx + 1,
      name:   pt.name,
      pid:    pt.pid,
      test:   '',
      result: '',
      refrange: '',
      amount: '',
      date:   '',
      tech:   '',
    });
    // Test detail rows
    pt.tests.forEach((t, tIdx) => {
      body.push({
        __type: 'test',
        sn:       tIdx + 1,
        name:     '',
        pid:      '',
        test:     t.testName,
        result:   t.result,
        refrange: t.referenceRange,
        amount:   isAdmin && t.amountCharged > 0
          ? t.amountCharged.toLocaleString('en-US', { minimumFractionDigits: 2 })
          : '—',
        date:     t.dateTested,
        tech:     t.technician,
      });
    });
  });

  // Columns — admin shows Amount column, technician omits it
  const regCols = isAdmin ? [
    { header: '#',            dataKey: 'sn',       cellWidth:  8 },
    { header: 'Patient Name', dataKey: 'name',      cellWidth: 42 },
    { header: 'Patient ID',   dataKey: 'pid',       cellWidth: 22 },
    { header: 'Test Performed', dataKey: 'test',    cellWidth: 58 },
    { header: 'Result',       dataKey: 'result',    cellWidth: 36 },
    { header: 'Ref. Range',   dataKey: 'refrange',  cellWidth: 28 },
    { header: 'Amount (TZS)', dataKey: 'amount',    cellWidth: 28 },
    { header: 'Date Tested',  dataKey: 'date',      cellWidth: 26 },
    { header: 'Technician',   dataKey: 'tech',      cellWidth: 28 },
  ] : [
    { header: '#',            dataKey: 'sn',       cellWidth:  8 },
    { header: 'Patient Name', dataKey: 'name',      cellWidth: 52 },
    { header: 'Patient ID',   dataKey: 'pid',       cellWidth: 26 },
    { header: 'Test Performed', dataKey: 'test',    cellWidth: 68 },
    { header: 'Result',       dataKey: 'result',    cellWidth: 40 },
    { header: 'Ref. Range',   dataKey: 'refrange',  cellWidth: 32 },
    { header: 'Date Tested',  dataKey: 'date',      cellWidth: 28 },
    { header: 'Technician',   dataKey: 'tech',      cellWidth: 22 },
  ];

  autoTable(doc, {
    startY: y,
    columns: regCols,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: body as any[],
    styles: { fontSize: 7, cellPadding: 1.8, overflow: 'ellipsize', valign: 'middle' },
    headStyles: { fillColor: tealRGB, textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
    margin: { left: marginL, right: marginL, bottom: 10 },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    didParseCell: (data: any) => {
      const row = data.row.raw as RegBodyRow;
      if (row.__type === 'patient') {
        // Teal-tinted patient header spanning full width via colour
        data.cell.styles.fillColor  = tealBand;
        data.cell.styles.textColor  = [10, 90, 80];
        data.cell.styles.fontStyle  = 'bold';
        data.cell.styles.fontSize   = 7.5;
      } else {
        data.cell.styles.fillColor  = data.row.index % 2 === 0 ? [255, 255, 255] : tealLite;
        if (data.column.dataKey === 'sn') {
          data.cell.styles.textColor = [150, 150, 150];
          data.cell.styles.halign    = 'center';
        }
      }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) drawPageHeader(doc);
    },
  });

  const afterTable = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  y = afterTable + 8;

  // ── Certification footer ──────────────────────────────────────
  const footerH = 44;
  if (y + footerH > pageH - 12) { doc.addPage(); drawPageHeader(doc); y = 34; }

  doc.setFillColor(...tealRGB);
  doc.rect(marginL, y, usable, 9, 'F');
  doc.setTextColor(255, 255, 255); doc.setFontSize(8); doc.setFont('helvetica', 'bold');
  doc.text('REPORT CERTIFICATION', pageW / 2, y + 6, { align: 'center' });
  y += 9;

  const cardW3  = usable / 3;
  const cardTop = y;
  const cardBotH = 33;
  doc.setDrawColor(...tealRGB); doc.setLineWidth(0.5);
  doc.rect(marginL, cardTop, usable, cardBotH);
  [1, 2].forEach(i => { doc.line(marginL + i * cardW3, cardTop, marginL + i * cardW3, cardTop + cardBotH); });

  // Col 1: Authorized By
  const cx1 = marginL + 4;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...tealRGB);
  doc.text('AUTHORIZED BY', cx1, cardTop + 6);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(17, 24, 39);
  doc.text(LAB_CONFIG.technicianName, cx1, cardTop + 13);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(107, 114, 128);
  doc.text(LAB_CONFIG.technicianTitle, cx1, cardTop + 18);
  doc.setDrawColor(17, 24, 39); doc.setLineWidth(0.3);
  doc.line(cx1, cardTop + 28, cx1 + cardW3 - 10, cardTop + 28);
  doc.setFontSize(6); doc.setTextColor(150, 150, 150);
  doc.text('Authorized Signature', cx1, cardTop + 32);

  // Col 2: Technician Signature
  const cx2 = marginL + cardW3 + 4;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...tealRGB);
  doc.text('TECHNICIAN SIGNATURE', cx2, cardTop + 6);
  if (sigDataUrl) {
    try { doc.addImage(sigDataUrl, 'PNG', cx2, cardTop + 8, cardW3 - 10, 16); } catch { /* skip */ }
  } else {
    doc.setDrawColor(17, 24, 39); doc.setLineWidth(0.3);
    doc.line(cx2, cardTop + 23, cx2 + cardW3 - 10, cardTop + 23);
  }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(107, 114, 128);
  doc.text(LAB_CONFIG.technicianName, cx2, cardTop + 30);

  // Col 3: Lab Stamp
  const cx3 = marginL + cardW3 * 2 + 4;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...tealRGB);
  doc.text('OFFICIAL LABORATORY STAMP', cx3, cardTop + 6);
  if (stampDataUrl) {
    try { doc.addImage(stampDataUrl, 'PNG', cx3, cardTop + 8, 22, 22); } catch { /* skip */ }
  } else {
    doc.setDrawColor(167, 243, 208); doc.setLineWidth(0.4);
    doc.rect(cx3, cardTop + 8, 28, 20);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(150, 150, 150);
    doc.text('STAMP', cx3 + 14, cardTop + 20, { align: 'center' });
  }

  y = cardTop + cardBotH + 4;
  const genText = `Report Generated: ${new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'medium' })}`;
  doc.setFillColor(240, 253, 250); doc.setDrawColor(167, 243, 208); doc.setLineWidth(0.3);
  doc.rect(marginL, y, usable, 8, 'FD');
  doc.setFont('helvetica', 'italic'); doc.setFontSize(7); doc.setTextColor(...tealRGB);
  doc.text(genText, pageW / 2, y + 5.5, { align: 'center' });

  // ── Stamp "Page X of Y" + footer on every page ────────────────
  stampFooters(doc.getNumberOfPages());

  return savePdf(doc, `${label.replace(/[^a-z0-9]/gi, '_')}_Patient_Register.pdf`);
}

// ── Build export rows (grouped: one block per patient) ───────────────

type RegisterRow = NonNullable<ReturnType<typeof useAnalytics>['report']>['registerRows'][number];

/**
 * Returns rows in patient-grouped order for Excel / CSV.
 * A blank separator row is inserted between patients.
 */
function getExportRows(rows: RegisterRow[], isAdmin: boolean) {
  const patientMap = new Map<string, { name: string; pid: string; tests: RegisterRow[] }>();
  rows.forEach(r => {
    const key = r.patientId || r.patientName;
    if (!patientMap.has(key)) patientMap.set(key, { name: r.patientName, pid: r.patientId, tests: [] });
    patientMap.get(key)!.tests.push(r);
  });

  const out: Record<string, string | number>[] = [];
  Array.from(patientMap.values()).forEach((pt, ptIdx) => {
    // Patient header row
    const header: Record<string, string | number> = {
      'S/N':          ptIdx + 1,
      'Patient Name': pt.name,
      'Patient ID':   pt.pid,
      'Test Performed': '',
      'Result':       '',
      'Reference Range': '',
      'Date Tested':  '',
      'Technician':   '',
    };
    if (isAdmin) { header['Amount Charged (TZS)'] = ''; header['Payment Status'] = ''; }
    out.push(header);

    // Test rows
    pt.tests.forEach((t, tIdx) => {
      const row: Record<string, string | number> = {
        'S/N':           tIdx + 1,
        'Patient Name':  '',
        'Patient ID':    '',
        'Test Performed': t.testName,
        'Result':        t.result,
        'Reference Range': t.referenceRange,
        'Date Tested':   t.dateTested,
        'Technician':    t.technician,
      };
      if (isAdmin) {
        row['Amount Charged (TZS)'] = t.amountCharged > 0 ? t.amountCharged : 0;
        row['Payment Status']       = t.paymentStatus;
      }
      out.push(row);
    });

    // Blank separator (except after last patient)
    if (ptIdx < patientMap.size - 1) {
      const blank: Record<string, string | number> = {
        'S/N': '', 'Patient Name': '', 'Patient ID': '',
        'Test Performed': '', 'Result': '', 'Reference Range': '',
        'Date Tested': '', 'Technician': '',
      };
      if (isAdmin) { blank['Amount Charged (TZS)'] = ''; blank['Payment Status'] = ''; }
      out.push(blank);
    }
  });
  return out;
}

// ── Archive helpers ────────────────────────────────────────────────────

async function saveToArchive(params: {
  reportType: string; label: string; range: DateRange; rowCount: number;
  format: string; fileName: string; fileSize: number; storagePath?: string;
  metadata?: Record<string, unknown>; generatedBy: string | null; generatedByName: string | null;
}) {
  await supabase.from('report_archive').insert({
    report_type: params.reportType, report_label: params.label,
    date_from: params.range.from, date_to: params.range.to,
    generated_by: params.generatedBy, generated_by_name: params.generatedByName,
    row_count: params.rowCount, file_name: params.fileName,
    file_format: params.format, file_size: params.fileSize,
    storage_path: params.storagePath ?? null, metadata: params.metadata ?? null,
  });
}

// ── Loading skeleton ──────────────────────────────────────────────────

function ReportSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 bg-muted rounded-xl" />)}
      </div>
      <Skeleton className="h-8 w-full bg-muted" />
      <Skeleton className="h-64 bg-muted rounded-xl" />
    </div>
  );
}

// ── Summary strip ─────────────────────────────────────────────────────

function SummaryStrip({ summary, showFinancials }: {
  summary: { totalPatients: number; totalTests: number; completedResults: number; totalRevenue: number };
  showFinancials: boolean;
}) {
  const items = [
    { icon: Users,        label: 'Patients',          value: fmt(summary.totalPatients),    color: 'text-primary' },
    { icon: FlaskConical, label: 'Tests Ordered',      value: fmt(summary.totalTests),        color: 'text-sky-600' },
    { icon: CheckCircle2, label: 'Results Completed',  value: fmt(summary.completedResults),  color: 'text-emerald-600' },
    ...(showFinancials ? [
      { icon: TrendingUp, label: 'Total Revenue',      value: fmtMoney(summary.totalRevenue), color: 'text-emerald-600' },
      { icon: DollarSign, label: 'Pending Revenue',    value: '—',                            color: 'text-primary' },
    ] : []),
  ];
  return (
    <div className={`grid gap-3 ${showFinancials ? 'grid-cols-2 md:grid-cols-5' : 'grid-cols-3'}`}>
      {items.map(({ icon: Icon, label, value, color }) => (
        <Card key={label} className="border border-border">
          <CardContent className="py-3 px-4 flex items-center gap-3">
            <Icon className={`w-5 h-5 shrink-0 ${color}`} />
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
              <p className="text-base font-bold tabular-nums leading-tight">{value}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ── Laboratory Register Table (grouped by patient, screen + print) ───

function LaboratoryRegisterTable({ rows, showFinancials }: {
  rows: RegisterRow[];
  showFinancials: boolean;
}) {
  const [search, setSearch]       = useState('');
  const [testedOnly, setTestedOnly] = useState(false);

  const testedCount  = rows.filter(r => r.hasTest).length;
  const noTestCount  = rows.filter(r => !r.hasTest).length;

  const filtered = rows.filter(r => {
    if (testedOnly && !r.hasTest) return false;
    return (
      r.patientName.toLowerCase().includes(search.toLowerCase()) ||
      r.testName.toLowerCase().includes(search.toLowerCase())   ||
      r.patientId.toLowerCase().includes(search.toLowerCase())  ||
      r.technician.toLowerCase().includes(search.toLowerCase())
    );
  });

  // Group filtered rows by patient
  const patientMap = new Map<string, { name: string; pid: string; tests: RegisterRow[] }>();
  filtered.forEach(r => {
    const key = r.patientId || r.patientName;
    if (!patientMap.has(key)) patientMap.set(key, { name: r.patientName, pid: r.patientId, tests: [] });
    patientMap.get(key)!.tests.push(r);
  });
  const patients = Array.from(patientMap.values());

  const th = 'text-left py-2 px-2.5 font-semibold text-xs text-muted-foreground whitespace-nowrap';

  return (
    <div className="space-y-3">
      {/* Search + toggle row */}
      <div className="flex flex-col md:flex-row gap-2 items-start md:items-center no-print">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Tafuta jina, kipimo, ID au tekinishiani…" className="pl-8 h-9" />
        </div>
        {/* Tested-only toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setTestedOnly(!testedOnly)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all
              ${testedOnly
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-muted/50 text-muted-foreground border-border hover:border-primary/40 hover:text-foreground'}`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Vipimo Tu ({testedCount})
          </button>
          {noTestCount > 0 && !testedOnly && (
            <span className="text-xs text-muted-foreground/60 italic">
              +{noTestCount} hawana vipimo
            </span>
          )}
        </div>
      </div>

      <Card className="border border-border min-w-0">
        <CardHeader className="pb-2 pt-3 px-4 print:pb-1">
          <CardTitle className="text-sm flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-primary" />
            Patient Register — Tests &amp; Results
            <Badge variant="secondary" className="tabular-nums">
              {patients.length} patient{patients.length !== 1 ? 's' : ''} · {filtered.length} record{filtered.length !== 1 ? 's' : ''}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 px-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b-2 border-border bg-muted/50">
                  <th className={`${th} w-9 text-center`}>#</th>
                  <th className={th}>Patient Name</th>
                  <th className={th}>Patient ID</th>
                  <th className={th}>Test Performed</th>
                  <th className={th}>Result</th>
                  <th className={th}>Ref. Range</th>
                  {showFinancials && <th className={`${th} text-right`}>Amount (TZS)</th>}
                  <th className={th}>Date Tested</th>
                  <th className={th}>Technician</th>
                </tr>
              </thead>
              <tbody>
                {patients.length === 0 ? (
                  <tr>
                    <td colSpan={showFinancials ? 9 : 8} className="py-14 text-center text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <FlaskConical className="w-8 h-8 opacity-20" />
                        <span>No records found</span>
                      </div>
                    </td>
                  </tr>
                ) : patients.map((pt, ptIdx) => (
                  <Fragment key={`patient-${pt.pid || ptIdx}`}>
                    {/* Patient header row */}
                    <tr className="patient-row bg-primary/8 border-t-2 border-primary/20">
                      <td className="py-1.5 px-2.5 text-center text-xs font-bold text-primary tabular-nums">
                        {ptIdx + 1}
                      </td>
                      <td className="py-1.5 px-2.5 text-xs font-bold text-primary">{pt.name}</td>
                      <td className="py-1.5 px-2.5 text-xs font-mono text-primary/80">{pt.pid}</td>
                      <td colSpan={showFinancials ? 6 : 5}
                          className="py-1.5 px-2.5 text-[10px] text-primary/60 italic">
                        {pt.tests.length} test{pt.tests.length !== 1 ? 's' : ''}
                      </td>
                    </tr>
                    {/* Test rows */}
                    {pt.tests.map((t, tIdx) => (
                      <tr key={`${pt.pid || ptIdx}-test-${tIdx}`}
                          className={`border-b border-border/40 hover:bg-muted/30 ${tIdx % 2 !== 0 ? 'test-row-alt bg-muted/20' : ''}`}>
                        <td className="py-1.5 px-2.5 text-center text-[10px] text-muted-foreground tabular-nums">
                          {tIdx + 1}
                        </td>
                        <td className="py-1.5 px-2.5 text-muted-foreground/40 text-[10px]">—</td>
                        <td className="py-1.5 px-2.5 text-muted-foreground/40 text-[10px]">—</td>
                        {t.hasTest ? (
                          <>
                            <td className="py-1.5 px-2.5 text-xs font-medium max-w-[150px] truncate">{t.testName}</td>
                            <td className="py-1.5 px-2.5 text-xs">
                              <span className={
                                t.result === 'Pending' ? 'text-amber-600 font-medium' :
                                t.result === '—'       ? 'text-muted-foreground' : 'font-semibold text-foreground'
                              }>{t.result}</span>
                            </td>
                            <td className="py-1.5 px-2.5 text-xs text-muted-foreground">{t.referenceRange}</td>
                            {showFinancials && (
                              <td className="py-1.5 px-2.5 text-xs tabular-nums text-right">
                                {t.amountCharged > 0
                                  ? t.amountCharged.toLocaleString('en-US', { minimumFractionDigits: 2 })
                                  : '—'}
                              </td>
                            )}
                            <td className="py-1.5 px-2.5 text-xs tabular-nums text-muted-foreground">{t.dateTested}</td>
                            <td className="py-1.5 px-2.5 text-xs text-muted-foreground max-w-[120px] truncate">{t.technician}</td>
                          </>
                        ) : (
                          <td colSpan={showFinancials ? 6 : 5} className="py-1.5 px-2.5">
                            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/50 italic">
                              <FlaskConical className="w-3 h-3 opacity-50" />
                              Hakuna kipimo kilichorekodiwa
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
              {filtered.length > 0 && showFinancials && (
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/40">
                    <td colSpan={6} className="py-2 px-3 text-xs font-semibold text-right text-muted-foreground">
                      Total ({patients.length} patient{patients.length !== 1 ? 's' : ''}, {filtered.length} tests)
                    </td>
                    <td className="py-2 px-3 text-xs font-bold text-right tabular-nums whitespace-nowrap">
                      {fmtMoney(filtered.reduce((s, r) => s + r.amountCharged, 0))}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Archive section ────────────────────────────────────────────────────

function ArchiveSection() {
  const [open, setOpen]         = useState(false);
  const [records, setRecords]   = useState<ReportArchiveRecord[]>([]);
  const [loading, setLoading]   = useState(false);
  const [search, setSearch]     = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('report_archive').select('*')
      .order('created_at', { ascending: false }).limit(200);
    setRecords(Array.isArray(data) ? data : []);
    setLoading(false);
  }, []);
  useEffect(() => { if (open) load(); }, [open, load]);

  const filtered = records.filter(r =>
    r.report_label.toLowerCase().includes(search.toLowerCase()) ||
    r.report_type.toLowerCase().includes(search.toLowerCase())
  );
  const handleDelete = async (rec: ReportArchiveRecord) => {
    setDeleting(rec.id);
    try {
      if (rec.storage_path) await supabase.storage.from('report-archives').remove([rec.storage_path]);
      await supabase.from('report_archive').delete().eq('id', rec.id);
      toast.success('Report deleted from archive');
      load();
    } catch { toast.error('Failed to delete report'); }
    finally { setDeleting(null); }
  };

  const fmtBadge: Record<string, string> = {
    pdf: 'bg-red-500/10 text-red-600', xlsx: 'bg-green-500/10 text-green-700', csv: 'bg-blue-500/10 text-blue-700',
  };
  const typeBadge: Record<string, string> = {
    daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', range: 'Custom', patient_register: 'Register',
  };

  return (
    <div className="border border-border rounded-lg overflow-hidden no-print">
      <button className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-muted/40 hover:bg-muted/60 transition-colors text-left"
        onClick={() => setOpen(v => !v)}>
        <div className="flex items-center gap-2 min-w-0">
          <Archive className="w-4 h-4 text-primary shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight">Saved Reports Archive</p>
            <p className="text-xs text-muted-foreground leading-tight mt-0.5">View and manage previously saved reports</p>
          </div>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
      </button>
      {open && (
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search archives…" className="pl-8 h-9" />
            </div>
            <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={load}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
          </div>
          <Card className="border border-border min-w-0">
            <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2">
              <Archive className="w-4 h-4 text-primary" /> Saved Reports
              <Badge variant="secondary" className="tabular-nums">{filtered.length}</Badge>
            </CardTitle></CardHeader>
            <CardContent className="pt-0">
              {loading ? (
                <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 bg-muted rounded" />)}</div>
              ) : filtered.length === 0 ? (
                <div className="py-10 text-center">
                  <Archive className="w-8 h-8 mx-auto text-muted-foreground/30 mb-2" />
                  <p className="text-sm text-muted-foreground">No saved reports yet</p>
                  <p className="text-xs text-muted-foreground/70 mt-1">Generate a report and click Save to Archive</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs whitespace-nowrap">
                    <thead><tr className="border-b border-border bg-muted/30">
                      {['Report', 'Type', 'Period', 'Format', 'Records', 'Generated By', 'Date', ''].map(h => (
                        <th key={h} className="text-left py-2 px-3 font-medium text-muted-foreground">{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {filtered.map(rec => (
                        <tr key={rec.id} className="border-b border-border/50 hover:bg-muted/30">
                          <td className="py-2 px-3 font-medium max-w-[200px] truncate">{rec.report_label}</td>
                          <td className="py-2 px-3">
                            <Badge variant="outline" className="text-[10px]">{typeBadge[rec.report_type] ?? rec.report_type}</Badge>
                          </td>
                          <td className="py-2 px-3 text-muted-foreground">
                            {fmtDate(rec.date_from)}{rec.date_from !== rec.date_to && ` — ${fmtDate(rec.date_to)}`}
                          </td>
                          <td className="py-2 px-3">
                            <Badge className={`text-[10px] border-none ${fmtBadge[rec.file_format] ?? ''}`}>
                              {rec.file_format.toUpperCase()}
                            </Badge>
                          </td>
                          <td className="py-2 px-3 text-muted-foreground tabular-nums">{rec.row_count}</td>
                          <td className="py-2 px-3 text-muted-foreground">{rec.generated_by_name ?? '—'}</td>
                          <td className="py-2 px-3 text-muted-foreground">{fmtDate(rec.created_at)}</td>
                          <td className="py-2 px-3">
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive"
                              onClick={() => handleDelete(rec)} disabled={deleting === rec.id}>
                              {deleting === rec.id
                                ? <RefreshCw className="w-3 h-3 animate-spin" />
                                : <Trash2 className="w-3 h-3" />}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const navigate       = useNavigate();
  const { profile }    = useAuth();
  const showFinancials = canViewFinancials(profile?.role);
  const { report, loading, error, range, fetchReport } = useAnalytics();
  const { paymentVersion } = useFinancialRefresh();
  const { signature: techSignature } = useSignature();

  const [activePeriod, setActivePeriod] = useState<AnalyticsPeriod>('daily');
  const [customFrom, setCustomFrom]     = useState('');
  const [customTo, setCustomTo]         = useState('');
  const [saving, setSaving]             = useState(false);
  const [pdfLoading, setPdfLoading]     = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const [pdfHandle, setPdfHandle] = useState<PdfHandle | null>(null);

  // ── Month navigator state (for Monthly period) ──────────────────
  const now = new Date();
  const [selYear,  setSelYear]  = useState(now.getFullYear());
  const [selMonth, setSelMonth] = useState(now.getMonth()); // 0-based

  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONTHS_FULL = ['Januari','Februari','Machi','Aprili','Mei','Juni',
                       'Julai','Agosti','Septemba','Oktoba','Novemba','Desemba'];

  /** Build date range for the selected month and fetch report. */
  const fetchMonthly = useCallback((year: number, month: number) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const lastDay = new Date(year, month + 1, 0).getDate();
    const from = `${year}-${pad(month + 1)}-01`;
    const to   = `${year}-${pad(month + 1)}-${pad(lastDay)}`;
    pdfHandle?.revoke(); setPdfHandle(null);
    fetchReport('range', { from, to });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchReport]);

  const handleMonthSelect = (month: number) => {
    setSelMonth(month);
    fetchMonthly(selYear, month);
  };
  const handleYearPrev = () => {
    const y = selYear - 1;
    setSelYear(y);
    fetchMonthly(y, selMonth);
  };
  const handleYearNext = () => {
    const y = selYear + 1;
    setSelYear(y);
    fetchMonthly(y, selMonth);
  };

  useEffect(() => { fetchReport('daily'); }, [fetchReport, paymentVersion]);

  const handlePeriodChange = (p: AnalyticsPeriod) => {
    setActivePeriod(p);
    pdfHandle?.revoke(); setPdfHandle(null);
    if (p === 'monthly') {
      fetchMonthly(selYear, selMonth);
    } else if (p !== 'range') {
      fetchReport(p);
    }
  };
  const handleRangeApply = () => {
    if (!customFrom || !customTo)   { toast.error('Select start and end dates'); return; }
    if (customFrom > customTo)      { toast.error('Start date must be before end date'); return; }
    fetchReport('range', { from: customFrom, to: customTo });
  };

  const handlePDF = useCallback(async () => {
    if (!report || !range) { toast.error('No data to export'); return; }
    pdfHandle?.revoke(); setPdfHandle(null);
    setPdfLoading(true);
    try {
      const handle = await exportRegisterPDF({
        label: periodLabel(activePeriod, range), range,
        isAdmin: showFinancials, summary: report.summary,
        rows: report.registerRows,
        techSignatureUrl: techSignature?.public_url ?? null,
      });
      setPdfHandle(handle);
      toast.success(`PDF saved — ${handle.filename}`);
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed to generate PDF'); }
    finally { setPdfLoading(false); }
  }, [report, range, activePeriod, showFinancials, techSignature, pdfHandle]);

  const handleXLSX = useCallback(() => {
    if (!report) { toast.error('No data to export'); return; }
    const label = periodLabel(activePeriod, range) || 'Report';
    exportXLSX([{ name: 'Laboratory Register', rows: getExportRows(report.registerRows, showFinancials) }],
      `${label.replace(/[^a-z0-9]/gi, '_')}.xlsx`);
    toast.success('Excel downloaded');
  }, [report, activePeriod, range, showFinancials]);

  const handleCSV = useCallback(() => {
    if (!report) { toast.error('No data to export'); return; }
    const label = periodLabel(activePeriod, range) || 'Report';
    const rows  = getExportRows(report.registerRows, showFinancials);
    if (rows.length === 0) { toast.error('No records in this period'); return; }
    exportCSV(rows, `${label.replace(/[^a-z0-9]/gi, '_')}.csv`);
    toast.success('CSV downloaded');
  }, [report, activePeriod, range, showFinancials]);

  const handlePrint = useCallback(() => { window.print(); }, []);

  const handleSave = useCallback(async () => {
    if (!report || !range) { toast.error('Generate a report first'); return; }
    setSaving(true);
    try {
      const label = periodLabel(activePeriod, range) || 'Report';
      await saveToArchive({
        reportType: activePeriod, label, range,
        rowCount: report.registerRows.length, format: 'pdf',
        fileName: `${label.replace(/[^a-z0-9]/gi, '_')}.pdf`, fileSize: 0,
        metadata: { summary: report.summary },
        generatedBy: profile?.id ?? null,
        generatedByName: profile?.full_name || profile?.username || null,
      });
      toast.success('Report saved to archive');
    } catch { toast.error('Failed to save report'); }
    finally { setSaving(false); }
  }, [report, range, activePeriod, profile]);

  // Period filter cards
  const registerCards: {
    value: AnalyticsPeriod; icon: React.ElementType;
    color: string; border: string; bg: string;
  }[] = [
    { value: 'daily',   icon: CalendarCheck, color: 'text-primary',    border: 'border-primary/40',    bg: 'bg-primary/5' },
    { value: 'weekly',  icon: Calendar,      color: 'text-sky-600',    border: 'border-sky-500/40',    bg: 'bg-sky-500/5' },
    { value: 'monthly', icon: CalendarDays,  color: 'text-violet-600', border: 'border-violet-500/40', bg: 'bg-violet-500/5' },
  ];

  return (
    <MainLayout>
      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 12mm; }
          body * { visibility: hidden !important; }
          .print-area, .print-area * { visibility: visible !important; }
          .print-area { position: absolute; top: 0; left: 0; width: 100%; font-size: 10px; }
          .no-print { display: none !important; }
          table { border-collapse: collapse; width: 100%; page-break-inside: auto; }
          thead { display: table-header-group; }
          tr { page-break-inside: avoid; }
          th { background: #0d9488 !important; color: white !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 3px 5px; font-size: 8px; border: 1px solid #0d9488; }
          td { border: 1px solid #ccc; padding: 3px 5px; font-size: 8px; }
          .patient-row td { background: #ccf5f0 !important; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .test-row-alt td { background: #f0fdf4 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="max-w-6xl mx-auto space-y-5 p-4 md:p-6">
        {/* Page header */}
        <div className="flex items-center gap-3 no-print">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <PageHeader
            icon={BarChart3}
            title="Analytics & Reports"
            subtitle="Laboratory Register — Daily, Weekly, Monthly and Custom date range reports"
            className="mb-0"
          />
        </div>

        {/* Role notice */}
        {!showFinancials && (
          <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sm no-print">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-sky-600" />
            <span className="text-sky-700 dark:text-sky-400">
              Financial columns (Amount Charged, Revenue) are visible to Administrators only.
            </span>
          </div>
        )}

        {/* ── Period selection cards ──────────────────────────── */}
        <div className="space-y-3 no-print">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {registerCards.map(({ value, icon: Icon, color, border, bg }) => {
              const active = activePeriod === value;
              return (
                <button key={value} onClick={() => handlePeriodChange(value)}
                  className={`group w-full text-left rounded-xl border-2 p-4 transition-all duration-150
                    ${active ? `${border} ${bg} shadow-sm` : 'border-border hover:border-border/80 hover:bg-muted/30'}`}>
                  <div className="flex items-start gap-3">
                    <div className={`mt-0.5 rounded-lg p-2 shrink-0 ${active ? bg : 'bg-muted/50'}`}>
                      <Icon className={`w-4 h-4 ${active ? color : 'text-muted-foreground'}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold leading-tight text-balance ${active ? color : 'text-foreground'}`}>
                        {registerCardTitle(value)}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 text-pretty leading-snug">
                        {registerCardDesc(value)}
                      </p>
                    </div>
                    {active && (
                      <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${bg} ${color}`}>Active</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* ── Monthly Navigator (Jan–Dec) ────────────────── */}
          {activePeriod === 'monthly' && (
            <div className="rounded-xl border-2 border-violet-500/40 bg-violet-500/5 p-4 space-y-3">
              {/* Year row */}
              <div className="flex items-center justify-between gap-2">
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={handleYearPrev}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-sm font-bold text-violet-700 dark:text-violet-300 tabular-nums">
                  {selYear}
                </span>
                <Button
                  variant="ghost" size="icon" className="h-8 w-8 shrink-0"
                  onClick={handleYearNext}
                  disabled={selYear >= now.getFullYear()}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              {/* 12-month grid */}
              <div className="grid grid-cols-6 md:grid-cols-12 gap-1.5">
                {MONTHS.map((m, i) => {
                  const isSelected = selMonth === i;
                  const isFuture   = selYear === now.getFullYear() && i > now.getMonth();
                  return (
                    <button
                      key={m}
                      onClick={() => !isFuture && handleMonthSelect(i)}
                      disabled={isFuture}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition-all border
                        ${isSelected
                          ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                          : isFuture
                          ? 'border-transparent text-muted-foreground/40 cursor-not-allowed'
                          : 'border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/40'
                        }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
              {/* Selected label */}
              <p className="text-center text-xs text-violet-600 dark:text-violet-400 font-medium">
                {MONTHS_FULL[selMonth]} {selYear}
              </p>
            </div>
          )}

          {/* Custom date range */}
          <div className={`rounded-xl border-2 transition-all duration-150
            ${activePeriod === 'range' ? 'border-amber-500/40 bg-amber-500/5' : 'border-border'}`}>
            <button className="w-full flex items-center gap-3 px-4 py-3 text-left"
              onClick={() => handlePeriodChange('range')}>
              <div className={`rounded-lg p-2 shrink-0 ${activePeriod === 'range' ? 'bg-amber-500/10' : 'bg-muted/50'}`}>
                <CalendarRange className={`w-4 h-4 ${activePeriod === 'range' ? 'text-amber-600' : 'text-muted-foreground'}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold ${activePeriod === 'range' ? 'text-amber-600' : 'text-foreground'}`}>
                  Custom Date Range Register
                </p>
                <p className="text-xs text-muted-foreground">Select a start and end date to generate a custom register</p>
              </div>
              {activePeriod === 'range' && (
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600">Active</span>
              )}
            </button>
            {activePeriod === 'range' && (
              <div className="flex flex-col md:flex-row gap-2 items-end px-4 pb-3 border-t border-amber-500/20">
                <div className="space-y-1 pt-3">
                  <label className="text-xs text-muted-foreground font-medium">Start Date</label>
                  <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
                    max={customTo || undefined} className="px-3 h-9 w-44" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground font-medium">End Date</label>
                  <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
                    min={customFrom || undefined} className="px-3 h-9 w-44" />
                </div>
                <Button className="gap-2 h-9" onClick={handleRangeApply} disabled={loading}>
                  {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <BarChart3 className="w-4 h-4" />}
                  Generate Register
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* ── Main report area ──────────────────────────────────── */}
        {loading ? (
          <ReportSkeleton />
        ) : error ? (
          <div className="flex items-center gap-2 p-4 rounded-lg bg-destructive/10 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        ) : report ? (
          <div className="space-y-4 print-area" ref={printRef}>

            {/* Print header — only visible when printing */}
            <div className="hidden print:block text-center mb-4 border-b-2 pb-3" style={{ borderColor: '#0d9488' }}>
              <p className="text-lg font-bold tracking-wide">{LAB_CONFIG.name}</p>
              <p className="text-sm italic">{LAB_CONFIG.motto}</p>
              <p className="text-[11px] mt-0.5">Tel: {LAB_CONFIG.phone}  ·  {LAB_CONFIG.email}</p>
              <p className="text-base font-bold mt-2 uppercase tracking-widest"
                style={{ color: '#0d9488' }}>Patient Register — Tests &amp; Results</p>
              <p className="text-sm font-medium mt-0.5">{periodLabel(activePeriod, range)}</p>
              {range && (
                <p className="text-xs text-muted-foreground">
                  {fmtDate(range.from)}{range.from !== range.to ? ` — ${fmtDate(range.to)}` : ''}
                </p>
              )}
              <p className="text-xs text-muted-foreground mt-0.5">
                {report.registerRows.length} record{report.registerRows.length !== 1 ? 's' : ''}
                {' · '}Generated: {new Date().toLocaleString('en-GB')}
              </p>
            </div>

            {/* Summary strip */}
            <SummaryStrip summary={report.summary} showFinancials={showFinancials} />

            {/* Export action bar */}
            <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between no-print">
              <div className="min-w-0">
                <p className="text-base font-bold text-balance">{periodLabel(activePeriod, range)}</p>
                {range && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {fmtDate(range.from)}{range.from !== range.to ? ` — ${fmtDate(range.to)}` : ''}
                    {' · '}{report.registerRows.length} record{report.registerRows.length !== 1 ? 's' : ''}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handlePrint} disabled={loading}>
                  <Printer className="w-3.5 h-3.5" /> Print Register
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handlePDF} disabled={loading || pdfLoading}>
                  {pdfLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                  {pdfLoading ? 'Generating…' : 'Download PDF'}
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handleXLSX} disabled={loading}>
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handleCSV} disabled={loading}>
                  <Download className="w-3.5 h-3.5" /> CSV
                </Button>
                <Button size="sm" className="gap-1.5 h-9" onClick={handleSave} disabled={loading || saving}>
                  {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                  {saving ? 'Saving…' : 'Save to Archive'}
                </Button>
              </div>
            </div>

            {/* PDF download result */}
            {pdfHandle && (
              <PdfDownloadResult handle={pdfHandle} onDismiss={() => { pdfHandle.revoke(); setPdfHandle(null); }} />
            )}

            {/* ── 13-column Laboratory Register Table ─────── */}
            <LaboratoryRegisterTable rows={report.registerRows} showFinancials={showFinancials} />

            {/* ── Report Certification footer ──────────────── */}
            <div className="border border-border rounded-lg overflow-hidden mt-4 print:mt-8">
              <div className="px-4 py-2 text-center font-bold text-sm tracking-wide text-white"
                style={{ background: '#0d9488', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                REPORT CERTIFICATION
              </div>
              <div className="grid grid-cols-3 divide-x divide-border">
                {/* Authorized By */}
                <div className="flex flex-col gap-1 px-4 py-4">
                  <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#0d9488' }}>Authorized By</span>
                  <span className="text-sm font-semibold text-foreground">{LAB_CONFIG.technicianName}</span>
                  <span className="text-xs text-muted-foreground">{LAB_CONFIG.technicianTitle}</span>
                  <div className="mt-auto pt-5 border-t border-foreground/20 w-3/4" />
                  <span className="text-[10px] text-muted-foreground">Authorized Signature</span>
                </div>
                {/* Technician Signature */}
                <div className="flex flex-col gap-1 px-4 py-4">
                  <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#0d9488' }}>Technician Signature</span>
                  {techSignature?.public_url ? (
                    <img src={techSignature.public_url} alt="Technician signature" className="h-10 w-auto object-contain object-left mt-1" />
                  ) : (
                    <div className="mt-4 border-b border-foreground/30 w-3/4" />
                  )}
                  <span className="mt-auto text-xs text-muted-foreground">{LAB_CONFIG.technicianName}</span>
                </div>
                {/* Lab Stamp */}
                <div className="flex flex-col gap-1 px-4 py-4">
                  <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#0d9488' }}>Official Laboratory Stamp</span>
                  {LAB_CONFIG.stamp ? (
                    <img src={LAB_CONFIG.stamp} alt="Lab stamp" className="h-12 w-auto object-contain object-left mt-1" />
                  ) : (
                    <div className="mt-2 w-20 h-14 border-2 border-dashed border-border rounded flex items-center justify-center text-[10px] text-muted-foreground">STAMP</div>
                  )}
                </div>
              </div>
              <div className="px-4 py-2 text-center text-xs italic"
                style={{ background: '#f0fdf4', color: '#0d9488', borderTop: '1px solid #a7f3d0', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                Report Generated: {new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'medium' })}
              </div>
            </div>

            {/* Print footer — only visible when printing */}
            <div className="hidden print:block text-center mt-6 pt-3 border-t text-[9px]"
              style={{ borderColor: '#ccc', color: '#888' }}>
              {LAB_CONFIG.name} — Patient Register
              {' · '}Report Generated: {new Date().toLocaleString('en-GB')}
            </div>

          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <BarChart3 className="w-12 h-12 opacity-20" />
            <p className="text-sm font-medium">Select a register period above to load the report</p>
          </div>
        )}

        {/* Archive */}
        <ArchiveSection />
      </div>
    </MainLayout>
  );
}
