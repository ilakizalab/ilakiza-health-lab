import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import {
  ArrowLeft, Download, Upload, FileSpreadsheet, FileText, Trash2,
  Clock, Database, CheckCircle2, AlertCircle,
  FileDown, RefreshCw, Table, Users, FlaskConical,
  ShieldCheck, HardDrive, RotateCcw, History, Lock, ShieldOff,
  Mail, Cloud, Calendar, Settings2, PlayCircle, CloudOff,
  FolderOpen, LogIn, LogOut, FolderSync, ExternalLink, File, X,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { isAdmin } from '@/lib/permissions';
import { savePdfFromBuffer } from '@/lib/pdfDownload';
import type { PdfHandle } from '@/lib/pdfDownload';
import { PdfDownloadResult } from '@/components/ui/PdfDownloadResult';
import { createRestorePoint } from '@/lib/integrityManager';
import { offlineDB } from '@/lib/offlineDB';
import { useOffline } from '@/contexts/OfflineContext';

/* ─── Types ─────────────────────────────────────────────────────── */
export interface BackupRecord {
  id: string;
  name: string;
  format: string;
  size: string;
  date: string;
  isoDate: string;
  tables: string[];
  status: 'success' | 'failed';
  encrypted: boolean;
}

interface CloudHistoryRecord {
  id: string;
  created_at: string;
  triggered_by: string;
  destination: string;
  file_name: string;
  file_size: number | null;
  storage_path: string | null;
  tables_count: number | null;
  row_count: number | null;
  status: string;
  error_msg: string | null;
  encrypted: boolean;
  metadata: Record<string, unknown> | null;
}

type ExportFormat = 'json' | 'excel' | 'csv' | 'pdf';

type DataSetKey =
  | 'patients'
  | 'test_requests'
  | 'results'
  | 'billing'
  | 'payments'
  | 'expenses'
  | 'users';

/* ─── Constants ──────────────────────────────────────────────────── */
const HISTORY_KEY       = 'ilakiza_backup_history';
const MAX_HISTORY       = 30;

const ALL_TABLES: DataSetKey[] = [
  'patients', 'test_requests', 'results', 'billing', 'payments', 'expenses', 'users',
];

const BACKUP_PASSPHRASE = 'ILAKIZA-HEALTH-LAB-SECURE-BACKUP-KEY-v1';
const ILZ_MAGIC         = new Uint8Array([0x49, 0x4c, 0x4b, 0x5a]);

/* ─── Web Crypto helpers ─────────────────────────────────────────── */
async function deriveKey(salt: Uint8Array): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(BACKUP_PASSPHRASE) as unknown as ArrayBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as unknown as ArrayBuffer, iterations: 100_000, hash: 'SHA-256' },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function encryptBytes(plainBytes: Uint8Array): Promise<Uint8Array> {
  const salt   = crypto.getRandomValues(new Uint8Array(16));
  const iv     = crypto.getRandomValues(new Uint8Array(12));
  const key    = await deriveKey(salt);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as ArrayBuffer },
      key,
      plainBytes.buffer as ArrayBuffer,
    ),
  );
  const out = new Uint8Array(4 + 16 + 12 + cipher.byteLength);
  out.set(ILZ_MAGIC, 0);
  out.set(salt,       4);
  out.set(iv,         20);
  out.set(cipher,     32);
  return out;
}

async function decryptBytes(data: Uint8Array): Promise<Uint8Array> {
  for (let i = 0; i < 4; i++) {
    if (data[i] !== ILZ_MAGIC[i]) throw new Error('Not a valid ILAKIZA encrypted backup (.ilz)');
  }
  const salt   = data.slice(4,  20);
  const iv     = data.slice(20, 32);
  const cipher = data.slice(32);
  const key    = await deriveKey(salt);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as ArrayBuffer },
      key,
      cipher.buffer as ArrayBuffer,
    ),
  );
}

/* ─── Storage helpers ────────────────────────────────────────────── */
function loadHistory(): BackupRecord[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]'); }
  catch { return []; }
}
function saveHistory(records: BackupRecord[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(records.slice(0, MAX_HISTORY)));
}

/* ─── Generic utils ──────────────────────────────────────────────── */
function formatBytes(bytes: number): string {
  if (bytes < 1024)         return `${bytes} B`;
  if (bytes < 1024 * 1024)  return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function isoDate() { return new Date().toISOString().slice(0, 10); }

/* ─── Export Info Banner ─────────────────────────────────────────── */
export interface ExportInfo {
  fileName:        string;
  fileSize:        string;
  storageLocation: string;
  reDownload:      (() => void) | null;
}

function ExportInfoBanner({ info, onDismiss }: { info: ExportInfo; onDismiss: () => void }) {
  const rows = [
    { icon: <File     className="w-3.5 h-3.5 shrink-0 text-primary mt-0.5" />, label: 'File Name',         value: info.fileName },
    { icon: <HardDrive className="w-3.5 h-3.5 shrink-0 text-primary mt-0.5" />, label: 'File Size',        value: info.fileSize },
    { icon: <FolderOpen className="w-3.5 h-3.5 shrink-0 text-primary mt-0.5" />, label: 'Storage Location', value: info.storageLocation },
  ];
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <p className="text-sm font-semibold text-foreground">Export Successful</p>
        </div>
        <button
          onClick={onDismiss}
          className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
          aria-label="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {rows.map(r => (
          <div key={r.label} className="flex items-start gap-2 bg-background/60 rounded-lg px-3 py-2.5 border border-border/60">
            {r.icon}
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">{r.label}</p>
              <p className="text-xs font-semibold text-foreground break-all leading-snug mt-0.5">{r.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5 h-8 text-xs"
          onClick={() => {
            toast.info('File saved to your Downloads folder. Open your file manager and navigate to Downloads to find the file.', { duration: 5000 });
          }}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Open File Location
        </Button>
        {info.reDownload && (
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5 h-8 text-xs text-muted-foreground"
            onClick={info.reDownload}
          >
            <Download className="w-3.5 h-3.5" />
            Re-download
          </Button>
        )}
        <p className="text-[11px] text-muted-foreground ml-auto">
          Saved to: <span className="font-mono font-medium">{info.storageLocation}/{info.fileName}</span>
        </p>
      </div>
    </div>
  );
}

/* ─── Data fetchers (online + offline fallback) ──────────────────── */
async function fetchPatients() {
  if (!navigator.onLine) {
    const rows = await offlineDB.patients.toArray();
    return rows.map(({ _synced, ...r }) => r);
  }
  const { data } = await supabase
    .from('patients')
    .select('patient_id, full_name, gender, age_value, age_unit, phone, address, date_of_birth, created_at')
    .order('created_at', { ascending: false });
  return Array.isArray(data) ? data : [];
}

async function fetchTestRequests() {
  if (!navigator.onLine) {
    const rows = await offlineDB.testOrders.toArray();
    return rows.map(({ _synced, ...r }) => r);
  }
  const { data } = await supabase
    .from('test_orders')
    .select('id, status, ordered_price, ordered_at, result_value, result_notes, result_entered_at, patient_id, test_type_id, bill_id, ordered_by')
    .order('ordered_at', { ascending: false });
  return Array.isArray(data) ? data : [];
}

async function fetchResults() {
  if (!navigator.onLine) {
    const rows = await offlineDB.testOrders.where('status').equals('completed').toArray();
    return rows.map(({ _synced, ...r }) => r);
  }
  const { data } = await supabase
    .from('test_orders')
    .select('id, ordered_at, status, result_value, result_notes, result_entered_at, patient:patients(patient_id, full_name), test_type:test_types(name, category, unit, reference_range)')
    .eq('status', 'completed')
    .order('result_entered_at', { ascending: false });
  return Array.isArray(data) ? data : [];
}

async function fetchBilling() {
  if (!navigator.onLine) {
    const rows = await offlineDB.bills.toArray();
    return rows.map(({ _synced, ...r }) => r);
  }
  const { data } = await supabase
    .from('bills')
    .select('bill_number, total_amount, payment_status, payment_method, notes, created_at, patient:patients(patient_id, full_name)')
    .order('created_at', { ascending: false });
  return Array.isArray(data) ? data : [];
}

async function fetchPayments() {
  if (!navigator.onLine) return []; // no local cache for other_payments
  const { data } = await supabase
    .from('other_payments')
    .select('payer_name, service_type, amount, payment_date, payment_method, notes, created_at')
    .order('payment_date', { ascending: false });
  return Array.isArray(data) ? data : [];
}

async function fetchExpenses() {
  if (!navigator.onLine) {
    const rows = await offlineDB.expenses.toArray();
    return rows.map(({ _synced, ...r }) => r);
  }
  const { data } = await supabase
    .from('expenses')
    .select('category, description, amount, expense_date, notes, created_at')
    .order('expense_date', { ascending: false });
  return Array.isArray(data) ? data : [];
}

async function fetchUsers() {
  if (!navigator.onLine) return []; // sensitive — no local cache
  const { data } = await supabase
    .from('profiles')
    .select('username, full_name, role, email, created_at')
    .order('created_at', { ascending: false });
  return Array.isArray(data) ? data : [];
}

const FETCHERS: Record<DataSetKey, () => Promise<unknown[]>> = {
  patients:      fetchPatients,
  test_requests: fetchTestRequests,
  results:       fetchResults,
  billing:       fetchBilling,
  payments:      fetchPayments,
  expenses:      fetchExpenses,
  users:         fetchUsers,
};

const TABLE_LABELS: Record<DataSetKey, string> = {
  patients:      'Patients',
  test_requests: 'Test Requests',
  results:       'Test Results',
  billing:       'Billing',
  payments:      'Payments',
  expenses:      'Expenses',
  users:         'Users',
};

/* ─── Flat-row converter ─────────────────────────────────────────── */
function flattenRow(row: unknown): Record<string, string | number> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        out[`${k}_${k2}`] = v2 ?? '';
      }
    } else {
      out[k] = v ?? '';
    }
  }
  return out as Record<string, string | number>;
}

/* ─── Export builders ────────────────────────────────────────────── */
function buildJSONBytes(payload: Record<string, unknown[]>): Uint8Array {
  const wrapper = {
    app: 'ILAKIZA HEALTH DIAGNOSTIC LABORATORY',
    version: '2.0',
    exported_at: new Date().toISOString(),
    tables: payload,
  };
  return new TextEncoder().encode(JSON.stringify(wrapper, null, 2));
}

function buildExcelBytes(payload: Record<string, unknown[]>): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [sheet, rows] of Object.entries(payload)) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet((rows as unknown[]).map(flattenRow)),
      sheet.slice(0, 31),
    );
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}

function buildCSVBytes(rows: unknown[], label: string): Uint8Array {
  const flat = rows.map(flattenRow);
  if (flat.length === 0) return new TextEncoder().encode(`# ${label}\nNo data`);
  const headers = Object.keys(flat[0]);
  const csv = [
    headers.join(','),
    ...flat.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
  ].join('\n');
  return new TextEncoder().encode(csv);
}

/* ─── PDF builders ───────────────────────────────────────────────── */
function buildTablePDF(rows: unknown[], label: string): Uint8Array {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const flat = rows.map(flattenRow);

  // Header bar
  doc.setFillColor(34, 139, 34);
  doc.rect(0, 0, 297, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('ILAKIZA HEALTH DIAGNOSTIC LABORATORY', 15, 8);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${label} Report  —  Exported: ${new Date().toLocaleString('en-GB')}`, 15, 14);

  if (flat.length === 0) {
    doc.setTextColor(80, 80, 80);
    doc.setFontSize(11);
    doc.text('No data available.', 15, 35);
    return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer);
  }

  const headers = Object.keys(flat[0]);
  autoTable(doc, {
    startY: 24,
    head: [headers],
    body: flat.map(r => headers.map(h => String(r[h] ?? ''))),
    styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [34, 139, 34], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 250, 245] },
    margin: { left: 10, right: 10 },
    didDrawPage: (data) => {
      const pageCount = (doc as jsPDF & { internal: { getNumberOfPages: () => number } }).internal.getNumberOfPages();
      doc.setFontSize(7);
      doc.setTextColor(150, 150, 150);
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}  |  ILAKIZA HEALTH LAB — Confidential`,
        297 / 2, 205, { align: 'center' }
      );
    },
  });

  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer);
}

function buildSummaryPDF(payload: Record<string, unknown[]>): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const patients      = (payload.patients      ?? []) as Record<string, unknown>[];
  const testRequests  = (payload.test_requests  ?? []) as Record<string, unknown>[];
  const results       = (payload.results        ?? []) as Record<string, unknown>[];
  const billing       = (payload.billing        ?? []) as Record<string, unknown>[];
  const payments      = (payload.payments       ?? []) as Record<string, unknown>[];
  const expenses      = (payload.expenses       ?? []) as Record<string, unknown>[];
  const users         = (payload.users          ?? []) as Record<string, unknown>[];
  const totalRows     = Object.values(payload).reduce((s, a) => s + a.length, 0);
  const totalBilled   = billing.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
  const totalExpenses = expenses.reduce((s, r) => s + Number(r.amount ?? 0), 0);
  const totalPayments = payments.reduce((s, r) => s + Number(r.amount ?? 0), 0);

  // Header
  doc.setFillColor(34, 139, 34);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('ILAKIZA HEALTH DIAGNOSTIC LABORATORY', 105, 11, { align: 'center' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('System Data Summary Report', 105, 18, { align: 'center' });
  doc.setFontSize(8);
  doc.text(`Generated: ${new Date().toLocaleString('en-GB')}  |  Admin Export`, 105, 24, { align: 'center' });

  // Summary KPI cards
  doc.setTextColor(40, 40, 40);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('System Overview', 14, 38);
  doc.setDrawColor(34, 139, 34);
  doc.setLineWidth(0.5);
  doc.line(14, 40, 196, 40);

  const kpis = [
    { label: 'Total Patients',    value: patients.length.toLocaleString()     },
    { label: 'Test Requests',     value: testRequests.length.toLocaleString() },
    { label: 'Completed Results', value: results.length.toLocaleString()      },
    { label: 'Bills Issued',      value: billing.length.toLocaleString()      },
    { label: 'Total Billed',      value: `TZS ${totalBilled.toLocaleString('en', { minimumFractionDigits: 2 })}` },
    { label: 'Total Expenses',    value: `TZS ${totalExpenses.toLocaleString('en', { minimumFractionDigits: 2 })}` },
    { label: 'Other Payments',    value: `TZS ${totalPayments.toLocaleString('en', { minimumFractionDigits: 2 })}` },
    { label: 'System Users',      value: users.length.toLocaleString()        },
    { label: 'Total Records',     value: totalRows.toLocaleString()           },
  ];

  let kx = 14, ky = 44;
  kpis.forEach((kpi, i) => {
    doc.setFillColor(245, 250, 245);
    doc.setDrawColor(200, 230, 200);
    doc.roundedRect(kx, ky, 58, 16, 2, 2, 'FD');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 120, 100);
    doc.text(kpi.label, kx + 4, ky + 6);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 80, 20);
    doc.text(kpi.value, kx + 4, ky + 13);
    kx += 62;
    if ((i + 1) % 3 === 0) { kx = 14; ky += 20; }
  });

  let curY = ky + 26;

  // Patient summary table (first 20)
  if (patients.length > 0) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(34, 139, 34);
    doc.text(`Patients (${patients.length} registered)`, 14, curY);
    doc.setTextColor(40, 40, 40);
    const patRows = patients.slice(0, 20).map(r => [
      r.patient_id ?? '', r.full_name ?? '', r.gender ?? '',
      `${r.age_value ?? ''} ${r.age_unit ?? ''}`.trim(), r.phone ?? '',
    ]);
    autoTable(doc, {
      startY: curY + 3,
      head: [['Patient ID', 'Full Name', 'Gender', 'Age', 'Phone']],
      body: patRows,
      styles: { fontSize: 7, cellPadding: 1.5 },
      headStyles: { fillColor: [34, 139, 34], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 250, 245] },
      margin: { left: 14, right: 14 },
    });
    curY = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    if (patients.length > 20) {
      doc.setFontSize(7);
      doc.setTextColor(120, 120, 120);
      doc.text(`… and ${patients.length - 20} more patients`, 14, curY);
      curY += 6;
    }
  }

  // Billing summary
  if (billing.length > 0) {
    if (curY > 240) { doc.addPage(); curY = 20; }
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(34, 139, 34);
    doc.text(`Billing Summary (${billing.length} bills)`, 14, curY);
    doc.setTextColor(40, 40, 40);
    const billRows = billing.slice(0, 15).map((r) => {
      const pat = r.patient as Record<string, unknown> | null;
      return [
        r.bill_number ?? '', pat?.full_name ?? 'N/A',
        `TZS ${Number(r.total_amount ?? 0).toLocaleString()}`,
        String(r.payment_status ?? ''), String(r.payment_method ?? ''),
        r.created_at ? new Date(r.created_at as string).toLocaleDateString('en-GB') : '',
      ];
    });
    autoTable(doc, {
      startY: curY + 3,
      head: [['Bill #', 'Patient', 'Amount', 'Status', 'Method', 'Date']],
      body: billRows,
      styles: { fontSize: 7, cellPadding: 1.5 },
      headStyles: { fillColor: [34, 139, 34], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 250, 245] },
      margin: { left: 14, right: 14 },
    });
    curY = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // Expenses summary
  if (expenses.length > 0) {
    if (curY > 240) { doc.addPage(); curY = 20; }
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(34, 139, 34);
    doc.text(`Expenses Summary (${expenses.length} entries)`, 14, curY);
    doc.setTextColor(40, 40, 40);
    const expRows = expenses.slice(0, 15).map(r => [
      String(r.category ?? ''), String(r.description ?? ''),
      `TZS ${Number(r.amount ?? 0).toLocaleString()}`,
      r.expense_date ? new Date(r.expense_date as string).toLocaleDateString('en-GB') : '',
      String(r.notes ?? ''),
    ]);
    autoTable(doc, {
      startY: curY + 3,
      head: [['Category', 'Description', 'Amount', 'Date', 'Notes']],
      body: expRows,
      styles: { fontSize: 7, cellPadding: 1.5 },
      headStyles: { fillColor: [34, 139, 34], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 250, 245] },
      margin: { left: 14, right: 14 },
    });
    curY = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // Footer on all pages
  const totalPages = (doc as jsPDF & { internal: { getNumberOfPages: () => number } }).internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(150, 150, 150);
    doc.text(
      `Page ${p} of ${totalPages}  |  ILAKIZA HEALTH LAB — Confidential — Not for public distribution`,
      105, 291, { align: 'center' }
    );
  }

  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer);
}

/* ─── Restore helpers ────────────────────────────────────────────── */
interface RestoreResult { table: string; inserted: number; errors: string[] }

async function restorePatients(rows: Record<string, unknown>[]): Promise<RestoreResult> {
  const mapped = rows.map(r => ({
    patient_id: r.patient_id ?? `IMP-${Date.now()}`,
    full_name:  r.full_name  ?? r['Full Name'] ?? 'Unknown',
    gender:     r.gender     ?? null,
    age_value:  r.age_value  != null ? Number(r.age_value) : null,
    age_unit:   r.age_unit   ?? 'Years',
    phone:      r.phone      ?? null,
    address:    r.address    ?? null,
  }));
  const { error } = await supabase
    .from('patients')
    .upsert(mapped, { onConflict: 'patient_id', ignoreDuplicates: true });
  return { table: 'Patients', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] };
}

async function restoreExpenses(rows: Record<string, unknown>[]): Promise<RestoreResult> {
  const mapped = rows.map(r => ({
    category:     r.category     ?? 'Other',
    description:  r.description  ?? '',
    amount:       Number(r.amount ?? 0),
    expense_date: r.expense_date ?? new Date().toISOString().slice(0, 10),
    notes:        r.notes        ?? null,
  }));
  const { error } = await supabase.from('expenses').insert(mapped);
  return { table: 'Expenses', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] };
}

async function restorePayments(rows: Record<string, unknown>[]): Promise<RestoreResult> {
  const mapped = rows.map(r => ({
    payer_name:   r.payer_name   ?? 'Unknown',
    service_type: r.service_type ?? 'General',
    amount:       Number(r.amount ?? 0),
    payment_date: r.payment_date ?? new Date().toISOString().slice(0, 10),
    notes:        r.notes        ?? null,
  }));
  const { error } = await supabase.from('other_payments').insert(mapped);
  return { table: 'Payments', inserted: error ? 0 : mapped.length, errors: error ? [error.message] : [] };
}

async function restoreFromTables(tables: Record<string, unknown>): Promise<RestoreResult[]> {
  const out: RestoreResult[] = [];
  if (Array.isArray(tables.patients)) {
    out.push(await restorePatients(tables.patients as Record<string, unknown>[]));
    // Mirror to IndexedDB for offline access
    try {
      await offlineDB.patients.bulkPut(
        (tables.patients as Record<string, unknown>[]).map(r => ({ ...(r as object), _synced: true })) as Parameters<typeof offlineDB.patients.put>[0][]
      );
    } catch { /* non-fatal */ }
  }
  if (Array.isArray(tables.expenses)) {
    out.push(await restoreExpenses(tables.expenses as Record<string, unknown>[]));
    try {
      await offlineDB.expenses.bulkPut(
        (tables.expenses as Record<string, unknown>[]).map(r => ({ ...(r as object), _synced: true })) as Parameters<typeof offlineDB.expenses.put>[0][]
      );
    } catch { /* non-fatal */ }
  }
  const payRows = (tables.payments ?? tables.other_payments);
  if (Array.isArray(payRows))
    out.push(await restorePayments(payRows as Record<string, unknown>[]));
  return out;
}

/* ─── Auto-backup constants ──────────────────────────────────────── */
const AUTO_BACKUP_KEY    = 'ilakiza_last_auto_backup';
const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 h

/* ─── Dataset cards config ───────────────────────────────────────── */
interface DatasetCard { key: DataSetKey; label: string; description: string; icon: React.ElementType; }

const EXPORT_DATASETS: DatasetCard[] = [
  { key: 'patients',      label: 'Patients',       description: 'All registered patients',        icon: Users },
  { key: 'test_requests', label: 'Test Requests',   description: 'All test orders (any status)',   icon: FlaskConical },
  { key: 'results',       label: 'Test Results',    description: 'Completed results with details', icon: CheckCircle2 },
  { key: 'billing',       label: 'Billing',         description: 'Bills and payment status',       icon: FileSpreadsheet },
  { key: 'payments',      label: 'Payments',        description: 'Other payment records',          icon: Table },
  { key: 'expenses',      label: 'Expenses',        description: 'Laboratory expenses',            icon: FileText },
  { key: 'users',         label: 'Users',           description: 'System user accounts',           icon: Users },
];

/* ─── Component ──────────────────────────────────────────────────── */
export default function BackupPage() {
  const navigate    = useNavigate();
  const { profile } = useAuth();
  const { isOnline } = useOffline();

  // Local backup state
  const [backingUp,   setBackingUp]   = useState(false);
  const [exporting,   setExporting]   = useState<string | null>(null);
  const [restoring,   setRestoring]   = useState(false);
  const [history,     setHistory]     = useState<BackupRecord[]>(loadHistory);
  const [restoreResults, setRestoreResults] = useState<RestoreResult[] | null>(null);
  const [pdfHandle,   setPdfHandle]   = useState<PdfHandle | null>(null);
  const [lastExport,  setLastExport]  = useState<ExportInfo | null>(null);
  const [activeTab,   setActiveTab]   = useState('local');
  const fileRef = useRef<HTMLInputElement>(null);

  // Auto-backup state
  const [autoBackupRunning, setAutoBackupRunning] = useState(false);
  const [lastAutoBackup,    setLastAutoBackup]    = useState<string | null>(
    () => localStorage.getItem(AUTO_BACKUP_KEY)
  );
  const [nextAutoBackup, setNextAutoBackup] = useState<Date | null>(null);

  // Email backup state
  const [sendingEmail,   setSendingEmail]   = useState(false);
  const [emailSent,      setEmailSent]      = useState(false);
  const [sendingTest,    setSendingTest]    = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null); // null = loading

  // Cloud (Supabase Storage) backup state
  const [cloudBackingUp,   setCloudBackingUp]   = useState(false);
  const [cloudHistory,     setCloudHistory]     = useState<CloudHistoryRecord[]>([]);
  const [loadingCloud,     setLoadingCloud]     = useState(false);
  const [cloudStorageOk,   setCloudStorageOk]   = useState<boolean | null>(null); // null = checking

  // Scheduled backup state
  const [runningScheduled, setRunningScheduled] = useState(false);

  // Google Drive state
  interface DriveFile { id: string; name: string; size: string; createdTime: string; }
  const [driveConnected,   setDriveConnected]   = useState(false);
  const [driveEmail,       setDriveEmail]        = useState<string | null>(null);
  const [driveExporting,   setDriveExporting]    = useState(false);
  const [driveProgress,    setDriveProgress]     = useState<string | null>(null);
  const [driveFiles,       setDriveFiles]        = useState<DriveFile[]>([]);
  const [loadingDriveFiles, setLoadingDriveFiles] = useState(false);
  const [driveRestoring,   setDriveRestoring]    = useState<string | null>(null);
  const [driveRestoreRes,  setDriveRestoreRes]   = useState<{table:string;inserted:number;errors:string[]}[] | null>(null);
  const [connectingDrive,  setConnectingDrive]   = useState(false);
  // Whether VITE_GOOGLE_OAUTH_CLIENT_ID is set in the environment
  const driveClientConfigured = !!(import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID);

  const adminUser = isAdmin(profile?.role);

  /* ── Load cloud backup history ───────────────────────────────── */
  const loadCloudHistory = useCallback(async () => {
    if (!adminUser) return;
    setLoadingCloud(true);
    try {
      const { data } = await supabase
        .from('backup_history')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(MAX_HISTORY);
      setCloudHistory(Array.isArray(data) ? (data as CloudHistoryRecord[]) : []);
    } catch { /* silent */ }
    finally { setLoadingCloud(false); }
  }, [adminUser]);

  /* ── Check email (Resend) configuration status ──────────────── */
  const checkEmailConfig = useCallback(async () => {
    try {
      const { data } = await supabase.functions.invoke('send-backup-email', {
        body: { action: 'check_config' },
      });
      setEmailConfigured(data?.configured === true);
    } catch {
      setEmailConfigured(false);
    }
  }, []);

  /* ── Check Supabase Storage bucket accessibility ─────────────── */
  const checkCloudStorage = useCallback(async () => {
    if (!adminUser) return;
    try {
      const { error } = await supabase.storage.from('backups').list('manual', { limit: 1 });
      setCloudStorageOk(!error);
    } catch {
      setCloudStorageOk(false);
    }
  }, [adminUser]);

  useEffect(() => { loadCloudHistory(); checkEmailConfig(); checkCloudStorage(); }, [loadCloudHistory, checkEmailConfig, checkCloudStorage]);

  /* ── Auto daily local backup scheduler ──────────────────────── */
  useEffect(() => {
    if (!adminUser) return;

    function computeNext(lastIso: string | null): Date {
      const base = lastIso ? new Date(lastIso) : new Date(0);
      return new Date(base.getTime() + AUTO_BACKUP_INTERVAL_MS);
    }

    const next = computeNext(lastAutoBackup);
    setNextAutoBackup(next);

    const msUntilNext = next.getTime() - Date.now();
    if (msUntilNext <= 0) {
      // Overdue — run immediately (silently)
      (async () => {
        setAutoBackupRunning(true);
        try {
          const payload  = await buildFullPayload();
          const plain    = buildJSONBytes(payload);
          const enc      = await encryptBytes(plain);
          const blob     = new Blob([enc.buffer as ArrayBuffer], { type: 'application/octet-stream' });
          const filename = `ILAKIZA_AutoBackup_${isoDate()}.ilz`;
          downloadBlob(blob, filename);
          const now = new Date().toISOString();
          localStorage.setItem(AUTO_BACKUP_KEY, now);
          setLastAutoBackup(now);
          setNextAutoBackup(computeNext(now));
          const totalRows = Object.values(payload).reduce((s, a) => s + a.length, 0);
          addHistory({
            id: crypto.randomUUID(), name: filename, format: 'ILZ',
            size: formatBytes(blob.size), date: new Date().toLocaleString('en-GB'),
            isoDate: new Date().toISOString(), tables: ALL_TABLES.map(t => TABLE_LABELS[t]),
            status: 'success', encrypted: true,
          });
          toast.success(`Auto daily backup saved — ${totalRows.toLocaleString()} records`, { duration: 4000 });
        } catch (e) {
          console.error('Auto-backup failed:', e);
        } finally {
          setAutoBackupRunning(false);
        }
      })();
      return;
    }

    // Schedule for the future
    const timer = setTimeout(async () => {
      if (!adminUser) return;
      setAutoBackupRunning(true);
      try {
        const payload  = await buildFullPayload();
        const plain    = buildJSONBytes(payload);
        const enc      = await encryptBytes(plain);
        const blob     = new Blob([enc.buffer as ArrayBuffer], { type: 'application/octet-stream' });
        const filename = `ILAKIZA_AutoBackup_${isoDate()}.ilz`;
        downloadBlob(blob, filename);
        const now = new Date().toISOString();
        localStorage.setItem(AUTO_BACKUP_KEY, now);
        setLastAutoBackup(now);
        setNextAutoBackup(computeNext(now));
        const totalRows = Object.values(payload).reduce((s, a) => s + a.length, 0);
        addHistory({
          id: crypto.randomUUID(), name: filename, format: 'ILZ',
          size: formatBytes(blob.size), date: new Date().toLocaleString('en-GB'),
          isoDate: new Date().toISOString(), tables: ALL_TABLES.map(t => TABLE_LABELS[t]),
          status: 'success', encrypted: true,
        });
        toast.success(`Auto daily backup saved — ${totalRows.toLocaleString()} records`, { duration: 4000 });
      } catch (e) {
        console.error('Auto-backup failed:', e);
      } finally {
        setAutoBackupRunning(false);
      }
    }, Math.min(msUntilNext, 2_147_483_647)); // clamp to max setTimeout value

    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminUser, lastAutoBackup]);

  const checkDriveStatus = useCallback(async () => {
    if (!adminUser) return;
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      const { data, error } = await supabase.functions.invoke('google-drive-auth', {
        body: { action: 'get_status' },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!error && data?.connected) {
        setDriveConnected(true);
        setDriveEmail(data.email ?? null);
      } else {
        setDriveConnected(false);
        setDriveEmail(null);
      }
    } catch { /* silent */ }
  }, [adminUser]);

  useEffect(() => { checkDriveStatus(); }, [checkDriveStatus]);

  /* ── Handle OAuth callback (code in URL) ─────────────────────── */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code   = params.get('gdrive_code');
    if (!code) return;
    // Clean URL
    const cleanUrl = window.location.pathname;
    window.history.replaceState({}, '', cleanUrl);
    // Exchange code
    (async () => {
      setConnectingDrive(true);
      try {
        const { data: session } = await supabase.auth.getSession();
        const token = session.session?.access_token;
        const redirectUri = `${window.location.origin}/backup?gdrive_code=__code__`;
        const { data, error } = await supabase.functions.invoke('google-drive-auth', {
          body: { action: 'exchange_code', code, redirectUri: redirectUri.replace('?gdrive_code=__code__', '') },
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (error) { const msg = await error?.context?.text?.(); throw new Error(msg || error.message); }
        if (!data?.success) throw new Error(data?.error ?? 'Connection failed');
        setDriveConnected(true);
        setDriveEmail(data.email ?? null);
        toast.success(`Google Drive connected: ${data.email}`);
      } catch (err) {
        toast.error(`Drive connect failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
      } finally {
        setConnectingDrive(false);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── History helpers ─────────────────────────────────────────── */
  function addHistory(record: BackupRecord) {
    const updated = [record, ...history].slice(0, MAX_HISTORY);
    setHistory(updated);
    saveHistory(updated);
  }

  /* ── CONNECT GOOGLE DRIVE ────────────────────────────────────── */
  function handleConnectDrive() {
    const clientId    = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID;
    const redirectUri = `${window.location.origin}/backup`;
    const scope       = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';
    const params = new URLSearchParams({
      client_id:     clientId || '',
      redirect_uri:  redirectUri,
      response_type: 'code',
      scope,
      access_type:   'offline',
      prompt:        'consent',
      state:         'gdrive_oauth',
    });
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
    window.location.href = authUrl;
  }

  /* ── DISCONNECT GOOGLE DRIVE ─────────────────────────────────── */
  async function handleDisconnectDrive() {
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      await supabase.functions.invoke('google-drive-auth', {
        body: { action: 'disconnect' },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      setDriveConnected(false);
      setDriveEmail(null);
      setDriveFiles([]);
      toast.success('Google Drive disconnected');
    } catch (err) {
      toast.error(`Disconnect failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }

  /* ── EXPORT TO GOOGLE DRIVE ──────────────────────────────────── */
  async function handleDriveExport() {
    if (!driveConnected) { toast.error('Connect Google Drive first'); return; }
    setDriveExporting(true);
    setDriveProgress('Collecting data from all tables…');
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      setDriveProgress('Encrypting backup with AES-256…');
      const { data, error } = await supabase.functions.invoke('google-drive-backup', {
        body: { triggeredBy: 'manual' },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (error) { const msg = await error?.context?.text?.(); throw new Error(msg || error.message); }
      if (!data?.success) throw new Error(data?.error ?? 'Drive export failed');

      setDriveProgress('Upload complete!');
      addHistory({
        id:        crypto.randomUUID(),
        name:      data.fileName,
        format:    'ILZ+DRIVE',
        size:      formatBytes(data.fileSize ?? 0),
        date:      new Date().toLocaleString('en-GB'),
        isoDate:   new Date().toISOString(),
        tables:    ALL_TABLES.map(t => TABLE_LABELS[t]),
        status:    'success',
        encrypted: true,
      });
      toast.success(`Backup exported to Google Drive: ${data.fileName}`);
      await loadCloudHistory();
      await loadDriveFiles();
    } catch (err) {
      toast.error(`Drive export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setDriveExporting(false);
      setTimeout(() => setDriveProgress(null), 3000);
    }
  }

  /* ── LIST GOOGLE DRIVE FILES ─────────────────────────────────── */
  async function loadDriveFiles() {
    if (!driveConnected) return;
    setLoadingDriveFiles(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      const { data, error } = await supabase.functions.invoke('google-drive-import', {
        body: { action: 'list_files' },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (error) { const msg = await error?.context?.text?.(); throw new Error(msg || error.message); }
      setDriveFiles(Array.isArray(data?.files) ? data.files : []);
    } catch (err) {
      toast.error(`Failed to list Drive files: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingDriveFiles(false);
    }
  }

  /* ── RESTORE FROM GOOGLE DRIVE ───────────────────────────────── */
  async function handleDriveRestore(fileId: string, fileName: string) {
    setDriveRestoring(fileId);
    setDriveRestoreRes(null);
    // Auto-save current state before overwriting data
    try { await createRestorePoint('pre-drive-restore'); } catch { /* non-fatal */ }
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      const { data, error } = await supabase.functions.invoke('google-drive-import', {
        body: { action: 'download_and_restore', fileId, fileName },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (error) { const msg = await error?.context?.text?.(); throw new Error(msg || error.message); }
      if (!data?.success) throw new Error(data?.error ?? 'Restore failed');

      setDriveRestoreRes(data.restoreResults ?? []);
      toast.success(`Restored ${data.totalRestored} records from Google Drive`);
      await loadCloudHistory();
    } catch (err) {
      toast.error(`Drive restore failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setDriveRestoring(null);
    }
  }

  /* ── DELETE FROM GOOGLE DRIVE ────────────────────────────────── */
  async function handleDriveDelete(fileId: string, fileName: string) {
    if (!confirm(`Delete "${fileName}" from Google Drive permanently?`)) return;
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      await supabase.functions.invoke('google-drive-import', {
        body: { action: 'delete_file', fileId },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      setDriveFiles(prev => prev.filter(f => f.id !== fileId));
      toast.success(`Deleted "${fileName}" from Google Drive`);
    } catch (err) {
      toast.error(`Delete failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }

  /* ── Build full payload helper ───────────────────────────────── */
  async function buildFullPayload() {
    const [patients, testRequests, results, billing, payments, expenses, users] =
      await Promise.all(ALL_TABLES.map(t => FETCHERS[t]()));
    return {
      patients, test_requests: testRequests, results, billing, payments, expenses, users,
    } as Record<string, unknown[]>;
  }

  /* ── LOCAL BACKUP NOW ────────────────────────────────────────── */
  async function handleBackupNow() {
    setBackingUp(true);
    setLastExport(null);
    try {
      const payload  = await buildFullPayload();
      const plain    = buildJSONBytes(payload);
      const enc      = await encryptBytes(plain);
      const blob     = new Blob([enc.buffer as ArrayBuffer], { type: 'application/octet-stream' });
      const filename = `ILAKIZA_Full_Backup_${isoDate()}.ilz`;
      downloadBlob(blob, filename);

      const totalRows = Object.values(payload).reduce((s, a) => s + a.length, 0);
      addHistory({
        id:        crypto.randomUUID(),
        name:      filename,
        format:    'ILZ',
        size:      formatBytes(blob.size),
        date:      new Date().toLocaleString('en-GB'),
        isoDate:   new Date().toISOString(),
        tables:    ALL_TABLES.map(t => TABLE_LABELS[t]),
        status:    'success',
        encrypted: true,
      });
      setLastExport({
        fileName:        filename,
        fileSize:        formatBytes(blob.size),
        storageLocation: 'Downloads',
        reDownload:      () => downloadBlob(blob, filename),
      });
      toast.success(`Encrypted backup saved — ${totalRows.toLocaleString()} records across 7 tables`);
    } catch (err) {
      toast.error(`Backup failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setBackingUp(false);
    }
  }

  /* ── SINGLE TABLE EXPORT ─────────────────────────────────────── */
  async function handleExport(key: DataSetKey, fmt: ExportFormat) {
    setExporting(`${key}-${fmt}`);
    setLastExport(null);
    try {
      const rows  = await FETCHERS[key]();
      const label = TABLE_LABELS[key];
      const base  = `ILAKIZA_${label.replace(/ /g, '_')}_${isoDate()}`;

      if (fmt === 'json') {
        const plain = buildJSONBytes({ [key]: rows });
        const enc   = await encryptBytes(plain);
        const blob  = new Blob([enc.buffer as ArrayBuffer], { type: 'application/octet-stream' });
        const fname = `${base}.ilz`;
        downloadBlob(blob, fname);
        addHistory({ id: crypto.randomUUID(), name: fname, format: 'ILZ', size: formatBytes(enc.byteLength),
          date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
          tables: [label], status: 'success', encrypted: true });
        setLastExport({ fileName: fname, fileSize: formatBytes(enc.byteLength), storageLocation: 'Downloads', reDownload: () => downloadBlob(blob, fname) });
        toast.success(`${label} JSON exported & encrypted (${rows.length} records)`);

      } else if (fmt === 'excel') {
        const bytes = buildExcelBytes({ [label]: rows });
        const blob  = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const fname = `${base}.xlsx`;
        downloadBlob(blob, fname);
        addHistory({ id: crypto.randomUUID(), name: fname, format: 'XLSX', size: formatBytes(bytes.byteLength),
          date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
          tables: [label], status: 'success', encrypted: false });
        setLastExport({ fileName: fname, fileSize: formatBytes(bytes.byteLength), storageLocation: 'Downloads', reDownload: () => downloadBlob(blob, fname) });
        toast.success(`${label} Excel exported (${rows.length} records)`);

      } else if (fmt === 'csv') {
        const bytes = buildCSVBytes(rows, label);
        const blob  = new Blob([bytes.buffer as ArrayBuffer], { type: 'text/csv;charset=utf-8;' });
        const fname = `${base}.csv`;
        downloadBlob(blob, fname);
        addHistory({ id: crypto.randomUUID(), name: fname, format: 'CSV', size: formatBytes(bytes.byteLength),
          date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
          tables: [label], status: 'success', encrypted: false });
        setLastExport({ fileName: fname, fileSize: formatBytes(bytes.byteLength), storageLocation: 'Downloads', reDownload: () => downloadBlob(blob, fname) });
        toast.success(`${label} CSV exported (${rows.length} records)`);

      } else if (fmt === 'pdf') {
        const bytes  = buildTablePDF(rows, label);
        const handle = savePdfFromBuffer(bytes, `${base}.pdf`);
        setPdfHandle(handle);
        addHistory({ id: crypto.randomUUID(), name: handle.filename, format: 'PDF', size: formatBytes(bytes.byteLength),
          date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
          tables: [label], status: 'success', encrypted: false });
        setLastExport({ fileName: handle.filename, fileSize: formatBytes(bytes.byteLength), storageLocation: 'Downloads', reDownload: null });
        toast.success(`${label} PDF saved — ${rows.length} records`);
      }
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setExporting(null);
    }
  }

  /* ── FULL EXPORT: EXCEL (all sheets) ─────────────────────────── */
  async function handleFullExcel() {
    setExporting('full-excel');
    setLastExport(null);
    try {
      const payload  = await buildFullPayload();
      const labeled: Record<string, unknown[]> = {};
      for (const [key, rows] of Object.entries(payload)) {
        labeled[TABLE_LABELS[key as DataSetKey] ?? key] = rows;
      }
      const bytes    = buildExcelBytes(labeled);
      const filename = `ILAKIZA_Full_Export_${isoDate()}.xlsx`;
      const blob     = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      downloadBlob(blob, filename);
      const total = Object.values(payload).reduce((s, a) => s + a.length, 0);
      addHistory({ id: crypto.randomUUID(), name: filename, format: 'XLSX', size: formatBytes(bytes.byteLength),
        date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
        tables: ALL_TABLES.map(t => TABLE_LABELS[t]), status: 'success', encrypted: false });
      setLastExport({ fileName: filename, fileSize: formatBytes(bytes.byteLength), storageLocation: 'Downloads', reDownload: () => downloadBlob(blob, filename) });
      toast.success(`Full Excel export — ${total.toLocaleString()} records across 7 sheets`);
    } catch (err) {
      toast.error(`Excel export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally { setExporting(null); }
  }

  /* ── FULL EXPORT: CSV (one file per table, sequential) ────────── */
  async function handleFullCSV() {
    setExporting('full-csv');
    setLastExport(null);
    try {
      const payload = await buildFullPayload();
      let count = 0;
      const fileNames: string[] = [];
      for (const key of ALL_TABLES) {
        const rows  = payload[key] ?? [];
        const label = TABLE_LABELS[key];
        const bytes = buildCSVBytes(rows, label);
        const fname = `ILAKIZA_${label.replace(/ /g, '_')}_${isoDate()}.csv`;
        downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'text/csv;charset=utf-8;' }), fname);
        fileNames.push(fname);
        count += rows.length;
        await new Promise(r => setTimeout(r, 80));
      }
      const histName = `ILAKIZA_CSV_Export_${isoDate()}`;
      addHistory({ id: crypto.randomUUID(), name: `${histName} (7 files)`, format: 'CSV', size: '—',
        date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
        tables: ALL_TABLES.map(t => TABLE_LABELS[t]), status: 'success', encrypted: false });
      setLastExport({
        fileName:        `${fileNames[0]} … (7 files)`,
        fileSize:        `${count.toLocaleString()} total records`,
        storageLocation: 'Downloads',
        reDownload:      null,
      });
      toast.success(`7 CSV files downloaded — ${count.toLocaleString()} total records`);
    } catch (err) {
      toast.error(`CSV export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally { setExporting(null); }
  }

  /* ── FULL EXPORT: PDF Summary Report ─────────────────────────── */
  async function handleFullPDF() {
    setExporting('full-pdf');
    setLastExport(null);
    pdfHandle?.revoke();
    setPdfHandle(null);
    try {
      const payload  = await buildFullPayload();
      const bytes    = buildSummaryPDF(payload);
      const filename = `ILAKIZA_Summary_Report_${isoDate()}.pdf`;
      const handle   = savePdfFromBuffer(bytes, filename);
      setPdfHandle(handle);
      const totalRows = Object.values(payload).reduce((s, a) => s + a.length, 0);
      addHistory({ id: crypto.randomUUID(), name: filename, format: 'PDF', size: formatBytes(bytes.byteLength),
        date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
        tables: ALL_TABLES.map(t => TABLE_LABELS[t]), status: 'success', encrypted: false });
      setLastExport({ fileName: filename, fileSize: formatBytes(bytes.byteLength), storageLocation: 'Downloads', reDownload: null });
      toast.success(`PDF Summary Report saved — ${totalRows.toLocaleString()} records`);
    } catch (err) {
      toast.error(`PDF export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally { setExporting(null); }
  }

  /* ── EMAIL BACKUP ────────────────────────────────────────────── */
  async function handleSendEmail() {
    if (!adminUser) { toast.error('Admin access required'); return; }
    setSendingEmail(true);
    setEmailSent(false);
    try {
      const payload  = await buildFullPayload();
      const totalRows = Object.values(payload).reduce((s, a) => s + a.length, 0);

      // 1. Encrypted .ilz (for restore)
      const plain    = buildJSONBytes(payload);
      const enc      = await encryptBytes(plain);
      const toB64 = (bytes: Uint8Array) => {
        let s = ''; const chunk = 8192;
        for (let i = 0; i < bytes.length; i += chunk)
          s += String.fromCharCode(...bytes.slice(i, i + chunk));
        return btoa(s);
      };
      const ilzBase64 = toB64(enc);
      const fileName  = `ILAKIZA_Email_Backup_${isoDate()}.ilz`;

      // 2. Excel workbook (human-readable)
      const labeled: Record<string, unknown[]> = {};
      for (const [key, rows] of Object.entries(payload))
        labeled[TABLE_LABELS[key as DataSetKey] ?? key] = rows;
      const excelBytes   = buildExcelBytes(labeled);
      const excelBase64  = toB64(excelBytes);
      const excelName    = `ILAKIZA_Export_${isoDate()}.xlsx`;

      // 3. PDF summary report
      const pdfBytes    = buildSummaryPDF(payload);
      const pdfBase64   = toB64(pdfBytes);
      const pdfName     = `ILAKIZA_Summary_${isoDate()}.pdf`;

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;

      const { data, error } = await supabase.functions.invoke('send-backup-email', {
        body: {
          fileName,
          fileBase64:   ilzBase64,
          excelBase64,  excelName,
          pdfBase64,    pdfName,
          rowCount:     totalRows,
          tablesCount:  ALL_TABLES.length,
          triggeredBy:  'manual',
        },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (error) {
        const msg = await error?.context?.text?.();
        throw new Error(msg || error.message);
      }
      if (!data?.success) throw new Error(data?.error ?? 'Email send failed');

      setEmailSent(true);
      addHistory({
        id: crypto.randomUUID(), name: fileName, format: 'ILZ+XLSX+PDF+EMAIL',
        size: formatBytes(enc.byteLength + excelBytes.byteLength + pdfBytes.byteLength),
        date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
        tables: ALL_TABLES.map(t => TABLE_LABELS[t]), status: 'success', encrypted: true,
      });
      toast.success(`Backup emailed — 3 attachments (.ilz + .xlsx + .pdf) sent to ilakizahealthlaboratory@gmail.com`);
      await loadCloudHistory();
    } catch (err) {
      toast.error(`Email failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setSendingEmail(false);
    }
  }

  /* ── SEND TEST EMAIL ─────────────────────────────────────────── */
  async function handleSendTest() {
    if (!adminUser) { toast.error('Admin access required'); return; }
    setSendingTest(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      const { data, error } = await supabase.functions.invoke('send-backup-email', {
        body: { action: 'send_test' },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (error) { const msg = await error?.context?.text?.(); throw new Error(msg || error.message); }
      if (!data?.success) throw new Error(data?.error ?? 'Test failed');
      setEmailConfigured(true);
      toast.success('Test email sent to ilakizahealthlaboratory@gmail.com — check your inbox');
    } catch (err) {
      toast.error(`Test email failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setSendingTest(false);
    }
  }

  /* ── CLOUD BACKUP (Supabase Storage) ─────────────────────────── */
  async function handleCloudBackup() {
    if (!adminUser) { toast.error('Admin access required'); return; }
    setCloudBackingUp(true);
    try {
      const payload   = await buildFullPayload();
      const plain     = buildJSONBytes(payload);
      const enc       = await encryptBytes(plain);
      const totalRows = Object.values(payload).reduce((s, a) => s + a.length, 0);
      const base      = `ILAKIZA_Cloud_Backup_${isoDate()}_${Date.now()}`;
      const ilzName   = `${base}.ilz`;

      // 1. Upload encrypted .ilz
      const { error: uploadErr } = await supabase.storage
        .from('backups')
        .upload(`manual/${ilzName}`, enc.buffer as ArrayBuffer, {
          contentType: 'application/octet-stream',
          upsert: false,
        });
      if (uploadErr) throw uploadErr;

      // 2. Upload plain Excel workbook
      const labeled: Record<string, unknown[]> = {};
      for (const [key, rows] of Object.entries(payload))
        labeled[TABLE_LABELS[key as DataSetKey] ?? key] = rows;
      const excelBytes = buildExcelBytes(labeled);
      const xlsxName   = `${base}.xlsx`;
      await supabase.storage
        .from('backups')
        .upload(`manual/${xlsxName}`, excelBytes.buffer as ArrayBuffer, {
          contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          upsert: false,
        });

      // 3. Upload plain PDF summary
      const pdfBytes = buildSummaryPDF(payload);
      const pdfName  = `${base}.pdf`;
      await supabase.storage
        .from('backups')
        .upload(`manual/${pdfName}`, pdfBytes.buffer as ArrayBuffer, {
          contentType: 'application/pdf',
          upsert: false,
        });

      // 4. Log to backup_history
      await supabase.from('backup_history').insert({
        triggered_by: 'manual',
        destination:  'storage',
        file_name:    ilzName,
        file_size:    enc.byteLength,
        storage_path: `manual/${ilzName}`,
        tables_count: ALL_TABLES.length,
        row_count:    totalRows,
        status:       'success',
        encrypted:    true,
        metadata:     { xlsx_path: `manual/${xlsxName}`, pdf_path: `manual/${pdfName}` },
      });

      addHistory({
        id: crypto.randomUUID(), name: ilzName, format: 'ILZ+XLSX+PDF+CLOUD',
        size: formatBytes(enc.byteLength + excelBytes.byteLength + pdfBytes.byteLength),
        date: new Date().toLocaleString('en-GB'), isoDate: new Date().toISOString(),
        tables: ALL_TABLES.map(t => TABLE_LABELS[t]), status: 'success', encrypted: true,
      });

      toast.success(`Cloud backup uploaded — 3 files (.ilz + .xlsx + .pdf) — ${totalRows.toLocaleString()} records`);
      await loadCloudHistory();
    } catch (err) {
      toast.error(`Cloud backup failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setCloudBackingUp(false);
    }
  }

  /* ── TRIGGER SCHEDULED BACKUP MANUALLY ──────────────────────── */
  async function handleRunScheduledNow() {
    if (!adminUser) { toast.error('Admin access required'); return; }
    setRunningScheduled(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;

      const { data, error } = await supabase.functions.invoke('scheduled-auto-backup', {
        body: { triggeredBy: 'manual' },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (error) {
        const msg = await error?.context?.text?.();
        throw new Error(msg || error.message);
      }
      if (!data?.success) throw new Error(data?.error ?? 'Scheduled backup failed');

      toast.success(`Auto-backup completed — ${data.rowCount?.toLocaleString()} records saved to cloud`);
      await loadCloudHistory();
    } catch (err) {
      toast.error(`Scheduled backup failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setRunningScheduled(false);
    }
  }

  /* ── DOWNLOAD FROM CLOUD ─────────────────────────────────────── */
  async function handleDownloadCloud(storagePath: string, fileName: string) {
    if (!adminUser) { toast.error('Admin access required'); return; }
    try {
      const { data, error } = await supabase.storage.from('backups').download(storagePath);
      if (error) throw error;
      downloadBlob(data, fileName);
      toast.success(`Downloaded: ${fileName}`);
    } catch (err) {
      toast.error(`Download failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }

  /* ── RESTORE ─────────────────────────────────────────────────── */
  async function handleRestoreFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!adminUser) {
      toast.error('Only Administrators can restore backup files.');
      if (fileRef.current) fileRef.current.value = '';
      return;
    }

    setRestoring(true);
    setRestoreResults(null);

    // Auto-save current state as a restore point before overwriting data
    try {
      await createRestorePoint('pre-restore');
    } catch {
      // Non-fatal: continue with restore even if snapshot fails
    }

    try {
      const out: RestoreResult[] = [];

      if (file.name.endsWith('.ilz')) {
        const buf       = await file.arrayBuffer();
        const decrypted = await decryptBytes(new Uint8Array(buf));
        const parsed    = JSON.parse(new TextDecoder().decode(decrypted));
        out.push(...await restoreFromTables(parsed.tables ?? parsed));
      } else if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(await file.text());
        out.push(...await restoreFromTables(parsed.tables ?? parsed));
      } else {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        for (const sheet of wb.SheetNames) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet]) as Record<string, unknown>[];
          if (!rows.length) continue;
          const lower = sheet.toLowerCase();
          if      (lower.includes('patient')) out.push(await restorePatients(rows));
          else if (lower.includes('expense')) out.push(await restoreExpenses(rows));
          else if (lower.includes('payment')) out.push(await restorePayments(rows));
          else out.push({ table: sheet, inserted: 0, errors: [`Sheet "${sheet}" not supported`] });
        }
      }

      setRestoreResults(out);
      const total = out.reduce((s, r) => s + r.inserted, 0);
      const errs  = out.flatMap(r => r.errors).length;
      if (total > 0)       toast.success(`Restored ${total} records successfully`);
      if (errs > 0)        toast.warning(`${errs} issue(s) — see details below`);
      if (!total && !errs) toast.info('No recognisable data found in backup file');

    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      if (msg.includes('ILAKIZA') || msg.includes('decrypt')) {
        toast.error('Decryption failed — invalid or corrupted .ilz file');
      } else {
        toast.error(`Restore failed: ${msg}`);
      }
    } finally {
      setRestoring(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  /* ── DELETE HISTORY ENTRY ────────────────────────────────────── */
  function deleteHistoryEntry(id: string) {
    const updated = history.filter(r => r.id !== id);
    setHistory(updated);
    saveHistory(updated);
    toast.success('Entry removed');
  }

  /* ─── Shared history table component ────────────────────────── */
  function HistoryTable({ records, onDelete, onDownload }: {
    records: BackupRecord[];
    onDelete?: (id: string) => void;
    onDownload?: (id: string) => void;
  }) {
    if (records.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
          <Clock className="w-8 h-8 mb-2 opacity-30" />
          <p className="text-sm">No backups yet</p>
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[580px] text-sm">
          <thead>
            <tr className="border-b border-border">
              {['File Name', 'Format', 'Size', 'Date & Time', 'Status', ''].map(h => (
                <th key={h} className="text-left text-xs font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {records.map(rec => (
              <tr key={rec.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    {rec.encrypted && <span title="AES-256 encrypted"><Lock className="w-3 h-3 text-primary shrink-0" /></span>}
                    <span className="font-mono text-xs max-w-[180px] truncate block">{rec.name}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <Badge variant="secondary" className="text-[10px] px-1.5">{rec.format}</Badge>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-xs tabular-nums text-muted-foreground">{rec.size}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <p className="text-xs tabular-nums text-muted-foreground">{rec.date}</p>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {rec.status === 'success'
                    ? <span className="flex items-center gap-1 text-[hsl(var(--success))] text-xs"><CheckCircle2 className="w-3 h-3" />Success</span>
                    : <span className="flex items-center gap-1 text-destructive text-xs"><AlertCircle className="w-3 h-3" />Failed</span>
                  }
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-right">
                  <div className="flex items-center gap-1 justify-end">
                    {onDownload && (
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-primary"
                        onClick={() => onDownload(rec.id)} title="Download">
                        <Download className="w-3 h-3" />
                      </Button>
                    )}
                    {onDelete && (
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive"
                        onClick={() => onDelete(rec.id)} title="Remove">
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  /* ─── Render ─────────────────────────────────────────────────── */
  if (!adminUser) {
    return (
      <MainLayout>
        <div className="max-w-lg mx-auto mt-16 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center">
            <ShieldOff className="w-8 h-8 text-destructive" />
          </div>
          <div>
            <p className="text-lg font-semibold">Access Restricted</p>
            <p className="text-sm text-muted-foreground mt-1 text-pretty">
              The Backup & Restore system is available to <span className="font-medium text-foreground">Administrators</span> only.
            </p>
          </div>
          <Button variant="outline" onClick={() => navigate(-1)} className="gap-2 mt-2">
            <ArrowLeft className="w-4 h-4" /> Go Back
          </Button>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="max-w-4xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <PageHeader
            icon={HardDrive}
            title="Backup & Restore"
            subtitle="Admin-only — AES-256 encrypted backups across local, email and cloud"
            className="mb-0"
          />
        </div>

        {/* Status bar — click to jump to tab */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Local Backups', value: history.length,                                                                                    icon: HardDrive,  color: 'text-primary',                   tab: 'local'   },
            { label: 'Cloud Backups', value: cloudHistory.filter(r => r.destination === 'storage').length,                                      icon: Cloud,      color: 'text-[hsl(var(--info))]',        tab: 'cloud'   },
            { label: 'Emails Sent',   value: cloudHistory.filter(r => r.destination === 'email').length,                                        icon: Mail,       color: 'text-[hsl(var(--success))]',     tab: 'email'   },
            { label: 'Google Drive',  value: driveConnected ? `${cloudHistory.filter(r => r.destination === 'gdrive').length} backups` : 'Not connected', icon: FolderSync, color: driveConnected ? 'text-primary' : 'text-muted-foreground', tab: 'gdrive' },
          ].map(s => {
            const Icon  = s.icon;
            const active = activeTab === s.tab;
            return (
              <Card
                key={s.label}
                className={`border h-full cursor-pointer transition-all select-none active:scale-[0.98] ${active ? 'border-primary/50 bg-primary/5 shadow-sm' : 'border-border hover:border-primary/30 hover:bg-muted/30'}`}
                onClick={() => setActiveTab(s.tab)}
                role="button"
                tabIndex={0}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab(s.tab); } }}
                aria-pressed={active}
              >
                <CardContent className="p-4 flex items-center gap-3">
                  <Icon className={`w-5 h-5 ${s.color} shrink-0`} />
                  <div className="min-w-0">
                    <p className="text-[11px] text-muted-foreground truncate">{s.label}</p>
                    <p className="text-sm font-bold tabular-nums">{s.value}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Tabs — controlled so status cards can drive navigation */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="w-full grid grid-cols-6 h-auto">
            <TabsTrigger value="local"   className="gap-1.5 text-xs py-2.5 min-h-[44px]"><HardDrive  className="w-3.5 h-3.5 shrink-0" /><span className="hidden sm:inline">Local</span></TabsTrigger>
            <TabsTrigger value="email"   className="gap-1.5 text-xs py-2.5 min-h-[44px]"><Mail       className="w-3.5 h-3.5 shrink-0" /><span className="hidden sm:inline">Email</span></TabsTrigger>
            <TabsTrigger value="cloud"   className="gap-1.5 text-xs py-2.5 min-h-[44px]"><Cloud      className="w-3.5 h-3.5 shrink-0" /><span className="hidden sm:inline">Cloud</span></TabsTrigger>
            <TabsTrigger value="gdrive"  className="gap-1.5 text-xs py-2.5 min-h-[44px]"><FolderSync className="w-3.5 h-3.5 shrink-0" /><span className="hidden sm:inline">Drive</span></TabsTrigger>
            <TabsTrigger value="restore" className="gap-1.5 text-xs py-2.5 min-h-[44px]"><RotateCcw  className="w-3.5 h-3.5 shrink-0" /><span className="hidden sm:inline">Restore</span></TabsTrigger>
            <TabsTrigger value="history" className="gap-1.5 text-xs py-2.5 min-h-[44px]"><History    className="w-3.5 h-3.5 shrink-0" /><span className="hidden sm:inline">History</span></TabsTrigger>
          </TabsList>

          {/* ─── LOCAL TAB ─────────────────────────────────────── */}
          <TabsContent value="local" className="space-y-4 mt-4">

            {/* ── Backup Status Dashboard ────────────────────────── */}
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Database className="w-4 h-4 text-primary" />
                  Backup Status Dashboard
                  {autoBackupRunning && (
                    <Badge variant="secondary" className="text-[10px] gap-1 animate-pulse">
                      <RefreshCw className="w-2.5 h-2.5 animate-spin" /> Auto-backup running…
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Status grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {/* Online/Offline */}
                  <div className={`rounded-lg border p-3 ${isOnline ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800' : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800'}`}>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium mb-1">Connection</p>
                    <p className={`text-sm font-bold flex items-center gap-1.5 ${isOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      {isOnline
                        ? <><CheckCircle2 className="w-3.5 h-3.5 shrink-0" />Online</>
                        : <><AlertCircle className="w-3.5 h-3.5 shrink-0" />Offline</>}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {isOnline ? 'Supabase + IndexedDB' : 'IndexedDB only'}
                    </p>
                  </div>

                  {/* Last backup */}
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium mb-1">Last Backup</p>
                    {history.length > 0 ? (
                      <>
                        <p className="text-xs font-bold text-foreground truncate">{history[0].date}</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{history[0].name}</p>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">No backups yet</p>
                    )}
                  </div>

                  {/* Next auto backup */}
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium mb-1">Next Auto Backup</p>
                    {nextAutoBackup ? (
                      <>
                        <p className="text-xs font-bold text-foreground">
                          {nextAutoBackup <= new Date() ? 'Overdue' : nextAutoBackup.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {nextAutoBackup <= new Date()
                            ? 'Will run on next page load'
                            : nextAutoBackup.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">Calculating…</p>
                    )}
                  </div>

                  {/* Total local backups */}
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium mb-1">Local Backups</p>
                    <p className="text-2xl font-bold text-foreground tabular-nums">{history.length}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">of {MAX_HISTORY} max stored</p>
                  </div>
                </div>

                {/* Offline capability notice */}
                <div className={`flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-xs ${isOnline ? 'bg-primary/5 border border-primary/20' : 'bg-amber-50 dark:bg-amber-900/10 border border-amber-300 dark:border-amber-700'}`}>
                  {isOnline
                    ? <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                    : <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />}
                  <p className={isOnline ? 'text-primary' : 'text-amber-800 dark:text-amber-300'}>
                    {isOnline
                      ? 'All export formats available. Data fetched from Supabase + local IndexedDB cache.'
                      : 'Offline mode — exports use locally cached IndexedDB data (patients, test orders, billing, expenses). Users and payment records require an internet connection.'}
                  </p>
                </div>

                {/* Quick actions row */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" className="gap-2 h-8 text-xs" onClick={handleBackupNow}
                    disabled={backingUp || !!exporting || autoBackupRunning}>
                    {backingUp
                      ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      : <Download className="w-3.5 h-3.5" />}
                    {backingUp ? 'Creating…' : 'Backup Now'}
                  </Button>
                  <Button size="sm" variant="outline" className="gap-2 h-8 text-xs"
                    onClick={handleFullExcel} disabled={backingUp || !!exporting}>
                    {exporting === 'full-excel'
                      ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      : <FileSpreadsheet className="w-3.5 h-3.5" />}
                    Export Excel
                  </Button>
                  <Button size="sm" variant="outline" className="gap-2 h-8 text-xs"
                    onClick={handleFullCSV} disabled={backingUp || !!exporting}>
                    {exporting === 'full-csv'
                      ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      : <Table className="w-3.5 h-3.5" />}
                    Export CSV
                  </Button>
                  <Button size="sm" variant="outline" className="gap-2 h-8 text-xs"
                    onClick={() => setActiveTab('restore')} disabled={restoring}>
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore
                  </Button>
                </div>
              </CardContent>
            </Card>
            <Card className="border-2 border-primary/20 bg-primary/5">
              <CardContent className="pt-5 pb-5">
                <div className="flex flex-col md:flex-row md:items-center gap-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-foreground">Encrypted Backup</p>
                        <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0">
                          <Lock className="w-2.5 h-2.5" /> AES-256
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        All 7 tables → encrypted <span className="font-mono">.ilz</span> file for restore &amp; archiving
                      </p>
                    </div>
                  </div>
                  <Button className="gap-2 shrink-0" onClick={handleBackupNow} disabled={backingUp || !!exporting}>
                    {backingUp ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    {backingUp ? 'Creating…' : 'Backup Now (.ilz)'}
                  </Button>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {ALL_TABLES.map(t => (
                    <Badge key={t} variant="secondary" className="text-xs">{TABLE_LABELS[t]}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* ── Human-readable full exports ───────────────────── */}
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <FileDown className="w-4 h-4 text-primary" />
                  Human-Readable Full Exports
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Unencrypted — open directly in Excel, Numbers, or any PDF viewer. Not for restore.
                </p>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Excel */}
                  <div className="p-4 border border-border rounded-lg space-y-3 hover:bg-muted/20 transition-colors">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">Excel Workbook</p>
                        <p className="text-[11px] text-muted-foreground">7 sheets, one per table</p>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      All tables as separate sheets in a single <span className="font-mono">.xlsx</span> file.
                      Open in Microsoft Excel or Google Sheets.
                    </p>
                    <Button className="w-full gap-2 h-8 text-xs" variant="outline"
                      onClick={handleFullExcel} disabled={backingUp || !!exporting}>
                      {exporting === 'full-excel' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                      {exporting === 'full-excel' ? 'Exporting…' : 'Download Excel (.xlsx)'}
                    </Button>
                  </div>

                  {/* CSV */}
                  <div className="p-4 border border-border rounded-lg space-y-3 hover:bg-muted/20 transition-colors">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
                        <Table className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">CSV Archive</p>
                        <p className="text-[11px] text-muted-foreground">7 individual .csv files</p>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Comma-separated format — one file per table. Compatible with all data tools and databases.
                    </p>
                    <Button className="w-full gap-2 h-8 text-xs" variant="outline"
                      onClick={handleFullCSV} disabled={backingUp || !!exporting}>
                      {exporting === 'full-csv' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                      {exporting === 'full-csv' ? 'Downloading…' : 'Download CSV (7 files)'}
                    </Button>
                  </div>

                  {/* PDF */}
                  <div className="p-4 border border-border rounded-lg space-y-3 hover:bg-muted/20 transition-colors">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-lg bg-red-100 dark:bg-red-950/40 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4 text-red-700 dark:text-red-400" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">PDF Summary Report</p>
                        <p className="text-[11px] text-muted-foreground">KPIs + key data tables</p>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Formatted report with system overview, patient list, billing &amp; expense summaries.
                    </p>
                    <Button className="w-full gap-2 h-8 text-xs" variant="outline"
                      onClick={handleFullPDF} disabled={backingUp || !!exporting}>
                      {exporting === 'full-pdf' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                      {exporting === 'full-pdf' ? 'Generating…' : 'Download PDF Report'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* PDF download result banner */}
            {pdfHandle && (
              <PdfDownloadResult
                handle={pdfHandle}
                onDismiss={() => { pdfHandle.revoke(); setPdfHandle(null); }}
              />
            )}

            {/* Export info banner — shown after every successful export */}
            {lastExport && (
              <ExportInfoBanner
                info={lastExport}
                onDismiss={() => setLastExport(null)}
              />
            )}

            {/* Individual table exports */}
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Database className="w-4 h-4 text-primary" />
                  Export Individual Tables
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><Lock className="w-3 h-3 text-primary" />JSON</span> = encrypted <span className="font-mono">.ilz</span> for restore ·
                  XLSX / CSV / PDF = plain human-readable files
                </p>
              </CardHeader>
              <CardContent className="space-y-2">
                {EXPORT_DATASETS.map(ds => {
                  const Icon = ds.icon;
                  return (
                    <div key={ds.key} className="flex items-center gap-3 p-3 border border-border rounded-lg hover:bg-muted/30 transition-colors">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{ds.label}</p>
                        <p className="text-xs text-muted-foreground">{ds.description}</p>
                      </div>
                      <div className="flex gap-1 shrink-0 flex-wrap justify-end">
                        {([
                          { fmt: 'json'  as ExportFormat, label: 'JSON', title: 'Encrypted .ilz for restore' },
                          { fmt: 'excel' as ExportFormat, label: 'XLSX', title: 'Plain Excel file'           },
                          { fmt: 'csv'   as ExportFormat, label: 'CSV',  title: 'Plain CSV file'             },
                          { fmt: 'pdf'   as ExportFormat, label: 'PDF',  title: 'Formatted PDF table'        },
                        ] as { fmt: ExportFormat; label: string; title: string }[]).map(({ fmt, label: fmtLabel, title }) => {
                          const busy = exporting === `${ds.key}-${fmt}`;
                          return (
                            <Button key={fmt} variant="outline" size="sm"
                              className={`h-7 px-2 text-xs gap-1 ${fmt === 'json' ? 'border-primary/40 text-primary' : ''}`}
                              title={title}
                              onClick={() => handleExport(ds.key, fmt)}
                              disabled={!!exporting || backingUp}>
                              {busy
                                ? <RefreshCw className="w-3 h-3 animate-spin" />
                                : fmt === 'json' ? <Lock className="w-3 h-3" />
                                : fmt === 'excel' ? <FileSpreadsheet className="w-3 h-3" />
                                : fmt === 'pdf'   ? <FileText className="w-3 h-3" />
                                : <Table className="w-3 h-3" />
                              }
                              {fmtLabel}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Local backup history — always visible */}
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <History className="w-4 h-4 text-primary" />
                    Saved Backup Files
                    <Badge variant="secondary" className="text-xs tabular-nums">{history.length}</Badge>
                  </CardTitle>
                  {history.length > 0 && (
                    <Button variant="ghost" size="sm"
                      className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => { setHistory([]); saveHistory([]); toast.success('History cleared'); }}>
                      <Trash2 className="w-3 h-3 mr-1" /> Clear
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  All files are saved to your browser's <span className="font-mono font-medium text-foreground">Downloads</span> folder.
                  Use the Restore tab to reload any <span className="font-mono">.ilz</span> file.
                </p>
              </CardHeader>
              <CardContent>
                {history.length === 0 ? (
                  <div className="flex flex-col items-center py-10 gap-3 text-muted-foreground">
                    <HardDrive className="w-9 h-9 opacity-25" />
                    <div className="text-center space-y-1">
                      <p className="text-sm font-medium">No backups created yet</p>
                      <p className="text-xs text-muted-foreground">
                        Click <span className="font-semibold text-foreground">Backup Now (.ilz)</span> above to create your first encrypted backup.
                      </p>
                    </div>
                    <Button size="sm" className="gap-2 mt-1" onClick={handleBackupNow} disabled={backingUp || !!exporting}>
                      {backingUp ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      {backingUp ? 'Creating…' : 'Create First Backup'}
                    </Button>
                  </div>
                ) : (
                  <HistoryTable records={history} onDelete={deleteHistoryEntry} />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ─── EMAIL TAB ─────────────────────────────────────── */}
          <TabsContent value="email" className="space-y-4 mt-4">

            {/* ── Config status banner ─────────────────────────── */}
            {emailConfigured === false && (
              <Card className="border-2 border-amber-500/40 bg-amber-50 dark:bg-amber-950/20">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-2">
                      <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">Resend API Key Not Configured</p>
                      <p className="text-xs text-amber-800 dark:text-amber-300 text-pretty">
                        Email backups require a Resend API key. Follow these steps to enable them:
                      </p>
                      <ol className="text-xs text-amber-800 dark:text-amber-300 space-y-1 list-decimal list-inside">
                        <li>Go to <span className="font-mono font-medium">resend.com</span> → Create a free account</li>
                        <li>Dashboard → API Keys → <span className="font-medium">Create API Key</span></li>
                        <li>Copy the key, then add it as a secret named <span className="font-mono font-medium">RESEND_API_KEY</span> in your app settings</li>
                        <li>Reload this page and click <span className="font-medium">Send Test Email</span> to verify</li>
                      </ol>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {emailConfigured === true && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-[hsl(var(--success))]/10 border border-[hsl(var(--success))]/30 rounded-lg text-xs text-[hsl(var(--success))] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Resend API configured — email delivery is active
              </div>
            )}

            {/* ── Manual send card ─────────────────────────────── */}
            <Card className={`border-2 h-full ${emailConfigured ? 'border-[hsl(var(--success))]/30 bg-[hsl(var(--success))]/5' : 'border-border'}`}>
              <CardContent className="pt-5 pb-5">
                <div className="flex flex-col md:flex-row md:items-start gap-4">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${emailConfigured ? 'bg-[hsl(var(--success))]/10' : 'bg-muted'}`}>
                    <Mail className={`w-5 h-5 ${emailConfigured ? 'text-[hsl(var(--success))]' : 'text-muted-foreground'}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground">Send Backup via Email</p>
                    <p className="text-xs text-muted-foreground mt-0.5 text-pretty">
                      Generates a full encrypted backup of all tables and delivers it as a <span className="font-mono">.ilz</span> attachment to
                      <span className="font-mono ml-1 text-foreground">ilakizahealthlaboratory@gmail.com</span>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge variant="outline" className="text-xs gap-1"><Lock className="w-3 h-3" />AES-256-GCM</Badge>
                      <Badge variant="outline" className="text-xs">All 7 Tables</Badge>
                      <Badge variant="outline" className="text-xs gap-1"><Calendar className="w-3 h-3" />Auto daily 11 PM</Badge>
                    </div>
                    {emailSent && (
                      <div className="mt-3 flex items-center gap-2 text-xs text-[hsl(var(--success))]">
                        <CheckCircle2 className="w-4 h-4" />
                        Email sent — check ilakizahealthlaboratory@gmail.com inbox
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    <Button
                      className="gap-2"
                      style={{ backgroundColor: 'hsl(var(--success))', color: 'white' }}
                      onClick={handleSendEmail}
                      disabled={sendingEmail || emailConfigured === false}>
                      {sendingEmail ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                      {sendingEmail ? 'Sending…' : 'Send Backup Email'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-2 text-xs"
                      onClick={handleSendTest}
                      disabled={sendingTest || emailConfigured === false}>
                      {sendingTest ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                      {sendingTest ? 'Sending…' : 'Send Test Email'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* ── Config details ────────────────────────────────── */}
            <Card className="border border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-muted-foreground" />
                  Email Backup Configuration
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Recipient',        value: 'ilakizahealthlaboratory@gmail.com' },
                    { label: 'Email Provider',   value: 'Resend (resend.com)' },
                    { label: 'Attachments',      value: '3 files per email: .ilz (encrypted) + .xlsx (Excel) + .pdf (Summary)' },
                    { label: 'Tables Included',  value: 'Patients, Tests, Results, Billing, Payments, Expenses, Users' },
                    { label: 'Daily Schedule',   value: 'Every day at 11:00 PM UTC (auto)' },
                    { label: 'Email Subject',    value: 'ILAKIZA Lab Backup — {filename}' },
                    { label: 'Admin Only',       value: 'Yes — only Administrators can send' },
                    { label: 'Restore Support',  value: 'Yes — use Restore tab with the .ilz attachment' },
                  ].map(item => (
                    <div key={item.label} className="p-3 bg-muted/40 rounded-lg border border-border">
                      <p className="text-muted-foreground">{item.label}</p>
                      <p className="font-medium mt-0.5 text-foreground break-words">{item.value}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* ── Email history ─────────────────────────────────── */}
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <History className="w-4 h-4 text-primary" />
                    Email Delivery Log
                    <Badge variant="secondary" className="text-xs tabular-nums">
                      {cloudHistory.filter(r => r.destination === 'email').length}
                    </Badge>
                  </CardTitle>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1.5"
                    onClick={loadCloudHistory} disabled={loadingCloud}>
                    <RefreshCw className={`w-3 h-3 ${loadingCloud ? 'animate-spin' : ''}`} /> Refresh
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {cloudHistory.filter(r => r.destination === 'email').length === 0 ? (
                  <div className="flex flex-col items-center py-8 text-muted-foreground gap-2">
                    <Mail className="w-8 h-8 opacity-30" />
                    <p className="text-sm">No emails sent yet</p>
                    <p className="text-xs">Click "Send Backup Email" above to send your first backup</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-xs">
                      <thead>
                        <tr className="border-b border-border">
                          {['File Name', 'Records', 'Size', 'Trigger', 'Sent At', 'Status'].map(h => (
                            <th key={h} className="text-left font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {cloudHistory.filter(r => r.destination === 'email').slice(0, MAX_HISTORY).map(rec => (
                          <tr key={rec.id} className="border-b border-border hover:bg-muted/30">
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <Lock className="w-3 h-3 text-primary shrink-0" />
                                <span className="font-mono max-w-[180px] truncate block">{rec.file_name}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{rec.row_count?.toLocaleString() ?? '—'}</td>
                            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">
                              {rec.file_size ? formatBytes(rec.file_size) : '—'}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <Badge variant="outline" className="text-[10px] capitalize">{rec.triggered_by}</Badge>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">
                              {new Date(rec.created_at).toLocaleString('en-GB')}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {rec.status === 'success'
                                ? <span className="flex items-center gap-1 text-[hsl(var(--success))]"><CheckCircle2 className="w-3 h-3" />Sent</span>
                                : <span className="flex items-center gap-1 text-destructive"><AlertCircle className="w-3 h-3" />Failed</span>
                              }
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ─── CLOUD TAB ─────────────────────────────────────── */}
          <TabsContent value="cloud" className="space-y-4 mt-4">

            {/* Storage connectivity banner */}
            {cloudStorageOk === null && (
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg border border-border bg-muted/40 text-xs text-muted-foreground">
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                Checking Supabase Storage connectivity…
              </div>
            )}
            {cloudStorageOk === false && (
              <Card className="border-2 border-destructive/40 bg-destructive/5">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                    <div className="space-y-2">
                      <p className="font-semibold text-destructive text-sm">Cloud Storage Not Accessible</p>
                      <p className="text-xs text-muted-foreground text-pretty">
                        The <span className="font-mono font-medium text-foreground">backups</span> storage bucket could not be reached.
                        Cloud backup and download are disabled until this is resolved.
                      </p>
                      <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
                        <li>Open your Supabase project → <span className="font-medium text-foreground">Storage</span></li>
                        <li>Create a bucket named exactly <span className="font-mono font-medium text-foreground">backups</span></li>
                        <li>Set bucket to <span className="font-medium text-foreground">Private</span> and enable RLS</li>
                        <li>Click <span className="font-medium text-foreground">Retry</span> below after creating the bucket</li>
                      </ol>
                      <Button size="sm" variant="outline" className="gap-2 mt-1 border-destructive/40"
                        onClick={checkCloudStorage}>
                        <RefreshCw className="w-3.5 h-3.5" /> Retry Connection
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
            {cloudStorageOk === true && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-[hsl(var(--success))]/10 border border-[hsl(var(--success))]/30 rounded-lg text-xs text-[hsl(var(--success))] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Supabase Storage connected — cloud backup is ready
              </div>
            )}

            {/* Manual cloud backup */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className={`border-2 h-full ${cloudStorageOk ? 'border-[hsl(var(--info))]/30 bg-[hsl(var(--info))]/5' : 'border-border opacity-60'}`}>
                <CardContent className="pt-5 pb-5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[hsl(var(--info))]/10 flex items-center justify-center shrink-0">
                      <Cloud className="w-5 h-5 text-[hsl(var(--info))]" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground text-sm">Manual Cloud Backup</p>
                      <p className="text-xs text-muted-foreground">Upload to Supabase Storage now</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground text-pretty">
                    Encrypts all 7 tables and uploads to the <span className="font-mono font-medium text-foreground">backups/manual/</span> bucket.
                    Accessible and downloadable by Admins.
                  </p>
                  <Button className="gap-2 w-full mt-auto"
                    onClick={handleCloudBackup}
                    disabled={cloudBackingUp || !cloudStorageOk}>
                    {cloudBackingUp ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
                    {cloudBackingUp ? 'Uploading…' : cloudStorageOk === false ? 'Storage Not Available' : 'Backup to Cloud'}
                  </Button>
                </CardContent>
              </Card>

              <Card className={`border-2 h-full ${cloudStorageOk ? 'border-primary/20 bg-primary/5' : 'border-border opacity-60'}`}>
                <CardContent className="pt-5 pb-5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <PlayCircle className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground text-sm">Run Auto-Backup Now</p>
                      <p className="text-xs text-muted-foreground">Trigger scheduled backup manually</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground text-pretty">
                    Runs the same full backup that executes automatically at <span className="font-medium text-foreground">11:00 PM daily</span>.
                    Saves to cloud + emails if configured.
                  </p>
                  <Button variant="outline" className="gap-2 w-full mt-auto"
                    onClick={handleRunScheduledNow}
                    disabled={runningScheduled || !cloudStorageOk}>
                    {runningScheduled ? <RefreshCw className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                    {runningScheduled ? 'Running…' : 'Run Now'}
                  </Button>
                </CardContent>
              </Card>
            </div>

            {/* Schedule info */}
            <Card className="border border-border">
              <CardContent className="pt-5">
                <p className="text-sm font-medium flex items-center gap-2 mb-3">
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                  Automatic Backup Schedule
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  {[
                    { label: 'Frequency',     value: 'Daily' },
                    { label: 'Time',          value: '11:00 PM UTC' },
                    { label: 'Storage',       value: 'backups/auto/' },
                    { label: 'Max Retained',  value: `${MAX_HISTORY} backups` },
                  ].map(item => (
                    <div key={item.label} className="p-3 bg-muted/40 rounded-lg border border-border">
                      <p className="text-muted-foreground">{item.label}</p>
                      <p className="font-semibold mt-0.5 text-foreground">{item.value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-start gap-2 p-3 rounded-lg bg-muted/30 border border-border text-xs text-muted-foreground">
                  <Database className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                  <span>
                    Each cloud backup uploads <strong>3 files</strong>: <span className="font-mono">.ilz</span> (encrypted restore),
                    <span className="font-mono ml-1">.xlsx</span> (Excel workbook), and <span className="font-mono">.pdf</span> (summary report).
                    Backups older than the last {MAX_HISTORY} are automatically pruned. All <span className="font-mono">.ilz</span> files are AES-256-GCM encrypted.
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Cloud history table */}
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <History className="w-4 h-4 text-primary" />
                    Cloud Backup Log
                    <Badge variant="secondary" className="text-xs tabular-nums">
                      {cloudHistory.filter(r => r.destination === 'storage').length}
                    </Badge>
                  </CardTitle>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1.5" onClick={loadCloudHistory} disabled={loadingCloud}>
                    <RefreshCw className={`w-3 h-3 ${loadingCloud ? 'animate-spin' : ''}`} /> Refresh
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {cloudHistory.filter(r => r.destination === 'storage').length === 0 ? (
                  <div className="flex flex-col items-center py-8 text-muted-foreground gap-2">
                    <CloudOff className="w-8 h-8 opacity-30" />
                    <p className="text-sm">No cloud backups yet</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-xs">
                      <thead>
                        <tr className="border-b border-border">
                          {['File', 'Size', 'Records', 'Trigger', 'Date', 'Status', ''].map(h => (
                            <th key={h} className="text-left font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {cloudHistory.filter(r => r.destination === 'storage').slice(0, MAX_HISTORY).map(rec => (
                          <tr key={rec.id} className="border-b border-border hover:bg-muted/30">
                            <td className="px-3 py-2 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {rec.encrypted && <span title="AES-256"><Lock className="w-3 h-3 text-primary" /></span>}
                                <span className="font-mono max-w-[160px] truncate block">{rec.file_name}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                              {rec.file_size ? formatBytes(rec.file_size) : '—'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {rec.row_count?.toLocaleString() ?? '—'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Badge variant="outline" className="text-[10px] capitalize">{rec.triggered_by}</Badge>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                              {new Date(rec.created_at).toLocaleString('en-GB')}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {rec.status === 'success'
                                ? <span className="flex items-center gap-1 text-[hsl(var(--success))]"><CheckCircle2 className="w-3 h-3" />OK</span>
                                : <span className="flex items-center gap-1 text-destructive"><AlertCircle className="w-3 h-3" />Failed</span>
                              }
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap text-right">
                              {rec.storage_path && rec.status === 'success' && (
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-primary"
                                  onClick={() => handleDownloadCloud(rec.storage_path!, rec.file_name)}
                                  title="Download from cloud">
                                  <Download className="w-3 h-3" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ─── GOOGLE DRIVE TAB ──────────────────────────── */}
          <TabsContent value="gdrive" className="space-y-4 mt-4">

            {/* OAuth client not configured banner */}
            {!driveClientConfigured && (
              <Card className="border-2 border-amber-500/40 bg-amber-50 dark:bg-amber-950/20">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-2">
                      <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">Google OAuth Not Configured</p>
                      <p className="text-xs text-amber-800 dark:text-amber-300 text-pretty">
                        A Google OAuth 2.0 Client ID is required to connect Google Drive. All Drive buttons are disabled until this is set up.
                      </p>
                      <ol className="text-xs text-amber-800 dark:text-amber-300 space-y-1 list-decimal list-inside">
                        <li>Go to <span className="font-mono font-medium">console.cloud.google.com</span> → Create / select a project</li>
                        <li>APIs &amp; Services → Credentials → <span className="font-medium">Create OAuth 2.0 Client ID</span></li>
                        <li>Application type: <span className="font-medium">Web application</span></li>
                        <li>Authorised redirect URI: <span className="font-mono font-medium break-all">{window.location.origin}/backup</span></li>
                        <li>Add the Client ID as env var <span className="font-mono font-medium">VITE_GOOGLE_OAUTH_CLIENT_ID</span> and rebuild</li>
                        <li>Also set <span className="font-mono font-medium">GOOGLE_CLIENT_SECRET</span> and <span className="font-mono font-medium">GOOGLE_REDIRECT_URI</span> as Supabase secrets</li>
                      </ol>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {driveClientConfigured && driveConnected && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-[hsl(var(--success))]/10 border border-[hsl(var(--success))]/30 rounded-lg text-xs text-[hsl(var(--success))] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Google Drive connected — {driveEmail}
              </div>
            )}
            {driveClientConfigured && !driveConnected && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-muted/60 border border-border rounded-lg text-xs text-muted-foreground">
                <FolderOpen className="w-4 h-4 shrink-0" />
                Google Drive not connected — click <span className="font-semibold text-foreground mx-1">Connect Google Account</span> below to authorise
              </div>
            )}

            {/* Connect / Disconnect buttons */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Connection status card */}
              <Card className={`border-2 h-full ${driveConnected ? 'border-[hsl(var(--success))]/40 bg-[hsl(var(--success))]/5' : driveClientConfigured ? 'border-border' : 'border-border opacity-60'}`}>
                <CardContent className="pt-5 pb-5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${driveConnected ? 'bg-[hsl(var(--success))]/15' : 'bg-muted'}`}>
                      <FolderOpen className={`w-5 h-5 ${driveConnected ? 'text-[hsl(var(--success))]' : 'text-muted-foreground'}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm">Google Drive</p>
                      {driveConnected
                        ? <p className="text-xs text-[hsl(var(--success))] truncate">Connected: {driveEmail}</p>
                        : <p className="text-xs text-muted-foreground">{driveClientConfigured ? 'Not connected' : 'OAuth not configured'}</p>
                      }
                    </div>
                    {driveConnected && <Badge variant="secondary" className="text-[10px] ml-auto shrink-0 bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]">Active</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground text-pretty">
                    Backups are stored in a folder named <span className="font-mono font-medium text-foreground">ILAKIZA HEALTH LAB BACKUPS</span> on your Google Drive.
                    Maximum 30 versions are kept automatically.
                  </p>
                  <div className="flex gap-2 mt-auto">
                    {!driveConnected ? (
                      <Button className="gap-2 flex-1" onClick={handleConnectDrive}
                        disabled={connectingDrive || !driveClientConfigured}>
                        {connectingDrive ? <RefreshCw className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                        {connectingDrive ? 'Connecting…' : driveClientConfigured ? 'Connect Google Account' : 'OAuth Not Configured'}
                      </Button>
                    ) : (
                      <Button variant="outline" className="gap-2 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive flex-1"
                        onClick={handleDisconnectDrive}>
                        <LogOut className="w-4 h-4" /> Disconnect Google Account
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Export card */}
              <Card className={`border-2 h-full ${driveConnected ? 'border-primary/20 bg-primary/5' : 'border-border opacity-60'}`}>
                <CardContent className="pt-5 pb-5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <FolderSync className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-semibold text-sm">Export to Google Drive</p>
                      <p className="text-xs text-muted-foreground">Encrypted backup → Drive folder</p>
                    </div>
                  </div>
                  {driveProgress && (
                    <div className="flex items-center gap-2 text-xs text-primary bg-primary/10 rounded-lg px-3 py-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      {driveProgress}
                    </div>
                  )}
                  {!driveConnected && (
                    <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-2 border border-amber-200 dark:border-amber-800/40">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {driveClientConfigured ? 'Connect your Google account first' : 'Google OAuth must be configured first'}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Filename: <span className="font-mono text-foreground">ILAKIZA_BACKUP_YYYY-MM-DD_HH-MM.ilz</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-auto">
                    <Button className="gap-2" onClick={handleDriveExport} disabled={!driveConnected || driveExporting}>
                      {driveExporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                      {driveExporting ? 'Exporting…' : 'Export to Google Drive'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Schedule info */}
            <Card className="border border-border">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-start gap-3">
                  <Calendar className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p className="font-medium text-foreground text-sm">Automatic Daily Backup to Google Drive</p>
                    <p>Runs every day at <span className="font-medium text-foreground">11:00 PM UTC</span> via scheduled Edge Function (pg_cron).</p>
                    <p>Keeps the latest <span className="font-medium text-foreground">30 versions</span> — older files are deleted automatically.</p>
                    <p>All files encrypted with <span className="font-medium text-foreground">AES-256-GCM</span>. Drive folder: <span className="font-mono">ILAKIZA HEALTH LAB BACKUPS</span>.</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Import from Google Drive */}
            <Card className={`border border-border ${!driveConnected ? 'opacity-60' : ''}`}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Download className="w-4 h-4 text-primary" />
                    Import from Google Drive
                    <Badge variant="outline" className="text-[10px] gap-1 px-1.5 py-0 border-destructive/40 text-destructive">
                      <Lock className="w-2.5 h-2.5" /> Admin only
                    </Badge>
                  </CardTitle>
                  <Button variant="outline" size="sm" className="h-7 px-2 text-xs gap-1.5"
                    onClick={loadDriveFiles} disabled={!driveConnected || loadingDriveFiles}>
                    <RefreshCw className={`w-3 h-3 ${loadingDriveFiles ? 'animate-spin' : ''}`} />
                    {driveFiles.length > 0 ? 'Refresh' : 'Browse Drive'}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Select any backup from Google Drive to verify and restore
                </p>
              </CardHeader>
              <CardContent>
                {!driveClientConfigured ? (
                  <div className="flex flex-col items-center py-8 gap-2 text-muted-foreground">
                    <AlertCircle className="w-8 h-8 opacity-30" />
                    <p className="text-sm font-medium">Google OAuth not configured</p>
                    <p className="text-xs text-center text-pretty max-w-xs">Set up <span className="font-mono font-medium text-foreground">VITE_GOOGLE_OAUTH_CLIENT_ID</span> to enable Drive integration</p>
                  </div>
                ) : !driveConnected ? (
                  <div className="flex flex-col items-center py-8 gap-2 text-muted-foreground">
                    <FolderOpen className="w-8 h-8 opacity-30" />
                    <p className="text-sm font-medium">Connect Google Drive to browse backups</p>
                    <Button size="sm" className="gap-2 mt-1" onClick={handleConnectDrive} disabled={connectingDrive}>
                      {connectingDrive ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
                      {connectingDrive ? 'Connecting…' : 'Connect Google Account'}
                    </Button>
                  </div>
                ) : driveFiles.length === 0 ? (
                  <div className="flex flex-col items-center py-8 gap-2 text-muted-foreground">
                    <CloudOff className="w-8 h-8 opacity-30" />
                    <p className="text-sm">No Drive backups found</p>
                    <p className="text-xs">Click "Browse Drive" to load available backups</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground mb-3">{driveFiles.length} backup{driveFiles.length !== 1 ? 's' : ''} found in Google Drive</p>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[480px] text-xs">
                        <thead>
                          <tr className="border-b border-border">
                            {['File Name', 'Size', 'Created', 'Actions'].map(h => (
                              <th key={h} className="text-left font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {driveFiles.map(f => (
                            <tr key={f.id} className="border-b border-border hover:bg-muted/30">
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <Lock className="w-3 h-3 text-primary shrink-0" />
                                  <span className="font-mono max-w-[200px] truncate block">{f.name}</span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">
                                {f.size ? formatBytes(Number(f.size)) : '—'}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">
                                {new Date(f.createdTime).toLocaleString('en-GB')}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <div className="flex gap-1.5">
                                  <Button variant="outline" size="sm"
                                    className="h-7 px-2 text-xs gap-1"
                                    onClick={() => handleDriveRestore(f.id, f.name)}
                                    disabled={driveRestoring === f.id}>
                                    {driveRestoring === f.id
                                      ? <RefreshCw className="w-3 h-3 animate-spin" />
                                      : <RotateCcw className="w-3 h-3" />
                                    }
                                    Restore
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                    onClick={() => handleDriveDelete(f.id, f.name)}>
                                    <Trash2 className="w-3 h-3" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Drive restore results */}
                {driveRestoreRes && (
                  <div className="space-y-2 mt-4 border-t border-border pt-4">
                    <p className="text-xs font-medium mb-2">Restore Results:</p>
                    {driveRestoreRes.map((r, i) => (
                      <div key={i} className={`flex items-start gap-2 rounded-lg p-3 text-xs border ${
                        r.errors.length > 0 ? 'bg-destructive/5 border-destructive/20' : 'bg-[hsl(var(--success))]/5 border-[hsl(var(--success))]/20'
                      }`}>
                        {r.errors.length > 0
                          ? <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                          : <CheckCircle2 className="w-4 h-4 text-[hsl(var(--success))] shrink-0 mt-0.5" />
                        }
                        <div className="min-w-0">
                          <p className="font-medium">{r.table}: {r.inserted} record{r.inserted !== 1 ? 's' : ''} restored</p>
                          {r.errors.map((e, ei) => <p key={ei} className="text-muted-foreground mt-0.5">{e}</p>)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ─── RESTORE TAB ───────────────────────────────────── */}
          <TabsContent value="restore" className="space-y-4 mt-4">
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-primary" />
                  Restore Backup
                  <Badge variant="outline" className="text-[10px] gap-1 px-1.5 py-0 border-destructive/40 text-destructive">
                    <Lock className="w-2.5 h-2.5" /> Admin only
                  </Badge>
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Restore data from encrypted <span className="font-mono">.ilz</span> or legacy backup files
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Supported tables */}
                <div className="text-xs text-muted-foreground rounded-lg bg-muted/40 border border-border p-3 space-y-1.5">
                  <p className="font-medium text-foreground">Restorable tables:</p>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {(['patients', 'expenses', 'payments'] as DataSetKey[]).map(t => (
                      <Badge key={t} variant="outline" className="text-[10px]">{TABLE_LABELS[t]}</Badge>
                    ))}
                  </div>
                  <p className="text-[11px]">
                    Existing patients are preserved (upsert on patient_id). Expenses and payments are inserted as new rows.
                    Test results, billing, and user accounts are read-only and cannot be overwritten via restore.
                  </p>
                </div>

                {/* Accepted formats */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Lock className="w-3 h-3 text-primary shrink-0" />
                  <span>Accepted formats:</span>
                  {['.ilz (encrypted)', '.json (legacy)', '.xlsx (legacy)', '.csv (legacy)'].map(f => (
                    <Badge key={f} variant="outline" className="text-[10px] font-mono">{f}</Badge>
                  ))}
                </div>

                <input
                  ref={fileRef}
                  type="file"
                  accept=".ilz,.json,.xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleRestoreFile}
                />
                <Button variant="outline" className="gap-2"
                  onClick={() => fileRef.current?.click()}
                  disabled={restoring || backingUp}>
                  {restoring ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {restoring ? 'Restoring…' : 'Choose Backup File'}
                </Button>

                {restoreResults && (
                  <div className="space-y-2 mt-1">
                    {restoreResults.map((r, i) => (
                      <div key={i} className={`flex items-start gap-2 rounded-lg p-3 text-xs border ${
                        r.errors.length > 0
                          ? 'bg-destructive/5 border-destructive/20'
                          : 'bg-[hsl(var(--success))]/5 border-[hsl(var(--success))]/20'
                      }`}>
                        {r.errors.length > 0
                          ? <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                          : <CheckCircle2 className="w-4 h-4 text-[hsl(var(--success))] shrink-0 mt-0.5" />
                        }
                        <div className="min-w-0">
                          <p className="font-medium">{r.table}: {r.inserted} record{r.inserted !== 1 ? 's' : ''} restored</p>
                          {r.errors.map((e, ei) => (
                            <p key={ei} className="text-muted-foreground mt-0.5">{e}</p>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ─── HISTORY TAB ───────────────────────────────────── */}
          <TabsContent value="history" className="space-y-4 mt-4">
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <History className="w-4 h-4 text-primary" />
                    All Backup Activity
                    <Badge variant="secondary" className="text-xs tabular-nums">
                      {history.length + cloudHistory.length}
                    </Badge>
                  </CardTitle>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1.5" onClick={loadCloudHistory} disabled={loadingCloud}>
                      <RefreshCw className={`w-3 h-3 ${loadingCloud ? 'animate-spin' : ''}`} /> Sync
                    </Button>
                    {history.length > 0 && (
                      <Button variant="ghost" size="sm"
                        className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => { setHistory([]); saveHistory([]); toast.success('Local history cleared'); }}>
                        <Trash2 className="w-3 h-3 mr-1" /> Clear Local
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Last {MAX_HISTORY} backups per type · Local stored on this device · Cloud synced from server
                </p>
              </CardHeader>
              <CardContent>
                <HistoryTable records={history} onDelete={deleteHistoryEntry} />
              </CardContent>
            </Card>

            {/* Cloud history summary */}
            {cloudHistory.length > 0 && (
              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-primary" /> Server-side Activity
                    <Badge variant="secondary" className="text-xs">{cloudHistory.length}</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-xs">
                      <thead>
                        <tr className="border-b border-border">
                          {['File', 'Destination', 'Records', 'Trigger', 'Date', 'Status'].map(h => (
                            <th key={h} className="text-left font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {cloudHistory.slice(0, MAX_HISTORY).map(rec => (
                          <tr key={rec.id} className="border-b border-border hover:bg-muted/30">
                            <td className="px-3 py-2 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {rec.encrypted && <Lock className="w-3 h-3 text-primary shrink-0" />}
                                <span className="font-mono max-w-[160px] truncate block">{rec.file_name}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Badge variant="outline" className="text-[10px] capitalize gap-1">
                                {rec.destination === 'storage' ? <Cloud className="w-2.5 h-2.5" /> : <Mail className="w-2.5 h-2.5" />}
                                {rec.destination}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">{rec.row_count?.toLocaleString() ?? '—'}</td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Badge variant="secondary" className="text-[10px] capitalize">{rec.triggered_by}</Badge>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                              {new Date(rec.created_at).toLocaleString('en-GB')}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {rec.status === 'success'
                                ? <span className="flex items-center gap-1 text-[hsl(var(--success))]"><CheckCircle2 className="w-3 h-3" />OK</span>
                                : <span className="flex items-center gap-1 text-destructive"><AlertCircle className="w-3 h-3" />Failed</span>
                              }
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>

      </div>
    </MainLayout>
  );
}


/* ─── Types ─────────────────────────────────────────────────────── */
