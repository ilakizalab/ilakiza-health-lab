/**
 * PendingResultsPage
 *
 * 1.  Each patient shown once, grouped
 * 2.  All pending tests listed under the patient
 * 3.  Columns: # Pending Tests, Date Requested, Technician Assigned
 * 4.  Period filter tabs: Today / This Week / This Month / All Pending
 * 5.  Search by Patient Name, Patient ID, Phone Number
 * 6.  Summary cards: Total Pending Patients, Total Pending Tests, Overdue
 * 7.  "Enter All Results" batch entry Sheet for a patient
 * 8.  Sorted oldest request first (handled in hook)
 * 9.  Overdue highlight: tests older than 24 hours
 * 10. Auto-update after save via Supabase Realtime (handled in hook)
 */

import { useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet';
import { toast } from 'sonner';
import {
  ChevronDown, ChevronUp, Search, RefreshCw, AlertTriangle,
  CheckCircle2, FileDown, FileSpreadsheet, Printer,
  ClipboardList, Phone, Calendar, User, FlaskConical,
  Clock, Layers, Save, X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { canAccessResults } from '@/lib/permissions';
import AccessDenied from '@/components/common/AccessDenied';
import { LAB_CONFIG } from '@/lib/labConfig';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { updateTestOrderResult } from '@/lib/offlineData';
import { supabase } from '@/db/supabase';
import {
  usePendingResults, OVERDUE_HOURS,
  type PatientPendingGroup, type PendingTest,
} from '@/hooks/usePendingResults';
import jsPDF from 'jspdf';
import autoTableImport from 'jspdf-autotable';
import * as XLSX from 'xlsx';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const autoTable: typeof autoTableImport = (autoTableImport as any).default ?? autoTableImport;

// ── Period filter ─────────────────────────────────────────────────────────────

type PeriodFilter = 'today' | 'week' | 'month' | 'all';

function periodLabel(p: PeriodFilter) {
  if (p === 'today') return 'Today';
  if (p === 'week')  return 'This Week';
  if (p === 'month') return 'This Month';
  return 'All Pending';
}

/** Returns YYYY-MM-DD start boundary for a period filter (local time). */
function periodStart(p: PeriodFilter): string | null {
  const now = new Date();
  if (p === 'today') {
    return now.toISOString().split('T')[0];
  }
  if (p === 'week') {
    const d = new Date(now);
    d.setDate(d.getDate() - d.getDay());
    return d.toISOString().split('T')[0];
  }
  if (p === 'month') {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  }
  return null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${d} ${months[Number(m)-1]} ${y}`;
}

function fmtWaiting(hrs: number): string {
  if (hrs < 1)  return '< 1h';
  if (hrs < 24) return `${Math.round(hrs)}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

function slugDate(iso: string) { return iso.replace(/-/g, ''); }

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise<string>((ok, fail) => {
      const rd = new FileReader();
      rd.onload = () => ok(rd.result as string);
      rd.onerror = fail;
      rd.readAsDataURL(blob);
    });
  } catch { return null; }
}

// ── PDF export ────────────────────────────────────────────────────────────────

async function exportPDF(
  groups: PatientPendingGroup[],
  labName: string = LAB_CONFIG.name,
  labMotto: string = LAB_CONFIG.motto,
  labPhone: string = LAB_CONFIG.phone,
  labEmail: string = LAB_CONFIG.email,
) {
  const doc   = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const now   = new Date();
  const logo  = await toDataUrl(LAB_CONFIG.logo);

  doc.setFillColor(220, 38, 38);
  doc.rect(0, 0, pageW, 24, 'F');
  if (logo) doc.addImage(logo, 'JPEG', 5, 3, 18, 18, undefined, 'FAST');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 255, 255);
  doc.text(labName.toUpperCase(), 27, 10);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
  doc.text(`${labMotto}  |  ${labPhone}  |  ${labEmail}`, 27, 16);

  let y = 30;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(30, 30, 30);
  doc.text('PENDING RESULTS REPORT', pageW / 2, y, { align: 'center' });
  y += 6;
  const totalTests   = groups.reduce((s, g) => s + g.totalTests, 0);
  const overdueTests = groups.reduce((s, g) => s + g.overdueCount, 0);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(80, 80, 80);
  doc.text(
    `Generated: ${now.toLocaleString()}   |   Patients: ${groups.length}   |   Pending Tests: ${totalTests}   |   Overdue (>24h): ${overdueTests}`,
    pageW / 2, y, { align: 'center' }
  );
  y += 8;

  const bodyRows: (string | number)[][] = [];
  groups.forEach((g, gi) => {
    g.pendingTests.forEach((t, ti) => {
      bodyRows.push([
        gi + 1,
        g.patientId,
        g.patientName,
        g.phone ?? '—',
        t.testName + (t.testCategory ? ` (${t.testCategory})` : ''),
        fmtDate(t.orderedDate),
        fmtWaiting(t.hoursWaiting),
        t.technicianName ?? '—',
        t.status === 'in_progress' ? 'In Progress' : 'Pending',
        ti === 0 ? String(g.totalTests) : '',
      ]);
    });
  });

  autoTable(doc, {
    startY: y,
    head: [['#', 'Patient ID', 'Patient Name', 'Phone', 'Test Name', 'Date Requested', 'Waiting', 'Technician', 'Status', 'Tests']],
    body: bodyRows,
    styles: { fontSize: 7, cellPadding: 2 },
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 7 },
      1: { cellWidth: 22 },
      2: { cellWidth: 34 },
      3: { cellWidth: 22 },
      4: { cellWidth: 42 },
      5: { cellWidth: 22 },
      6: { cellWidth: 16, halign: 'center' },
      7: { cellWidth: 28 },
      8: { cellWidth: 20, halign: 'center' },
      9: { cellWidth: 12, halign: 'center' },
    },
    margin: { left: 8, right: 8 },
    tableWidth: pageW - 16,
  });

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setDrawColor(200, 200, 200); doc.line(8, pageH - 10, pageW - 8, pageH - 10);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(150, 150, 150);
    doc.text(labName, 8, pageH - 6);
    doc.text(`Page ${p} of ${total}`, pageW - 8, pageH - 6, { align: 'right' });
  }

  doc.save(`ILAKIZA_Pending_Results_${slugDate(now.toISOString().split('T')[0])}.pdf`);
  toast.success('PDF downloaded');
}

// ── Excel export ──────────────────────────────────────────────────────────────

function exportExcel(groups: PatientPendingGroup[], labName: string = LAB_CONFIG.name) {
  const wb  = XLSX.utils.book_new();
  const now = new Date();
  const data: (string | number)[][] = [
    [`${labName} — PENDING RESULTS REPORT`],
    [],
    ['#', 'Patient ID', 'Patient Name', 'Phone', 'Test Name', 'Category', 'Date Requested', 'Waiting', 'Technician', 'Status', 'Total Tests', 'Overdue?'],
  ];

  groups.forEach((g, gi) => {
    g.pendingTests.forEach((t, ti) => {
      data.push([
        gi + 1,
        g.patientId,
        g.patientName,
        g.phone ?? '',
        t.testName,
        t.testCategory ?? '',
        t.orderedDate,
        fmtWaiting(t.hoursWaiting),
        t.technicianName ?? '',
        t.status === 'in_progress' ? 'In Progress' : 'Pending',
        ti === 0 ? g.totalTests : '',
        t.overdue ? 'YES' : 'No',
      ]);
    });
  });

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [
    {wch:5},{wch:18},{wch:28},{wch:18},{wch:32},{wch:16},
    {wch:16},{wch:12},{wch:24},{wch:14},{wch:12},{wch:10},
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Pending Results');
  XLSX.writeFile(wb, `ILAKIZA_Pending_Results_${slugDate(now.toISOString().split('T')[0])}.xlsx`);
  toast.success('Excel downloaded');
}

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, danger = false, accent = false }: {
  label: string; value: string | number; sub?: string;
  danger?: boolean; accent?: boolean;
}) {
  return (
    <Card className={`h-full ${danger ? 'border-destructive/40' : accent ? 'border-primary/30' : ''}`}>
      <CardContent className="p-4 flex flex-col gap-1">
        <p className="text-xs text-muted-foreground font-medium">{label}</p>
        <p className={`text-2xl font-bold tabular-nums ${danger ? 'text-destructive' : accent ? 'text-primary' : 'text-foreground'}`}>
          {value}
        </p>
        {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

// ── Batch Results Entry Sheet ─────────────────────────────────────────────────

interface BatchEntry {
  orderId: string;
  result: string;
  notes: string;
}

function BatchResultsSheet({
  group, open, onClose, onSaved,
}: {
  group: PatientPendingGroup | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { profile } = useAuth();
  const [entries, setEntries] = useState<Record<string, BatchEntry>>({});
  const [saving, setSaving] = useState(false);

  // Reset entries whenever the patient group changes
  const groupId = group?.patientDbId ?? null;
  useMemo(() => {
    if (!group) return;
    const init: Record<string, BatchEntry> = {};
    group.pendingTests.forEach(t => {
      init[t.orderId] = { orderId: t.orderId, result: '', notes: '' };
    });
    setEntries(init);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  const setField = (orderId: string, field: 'result' | 'notes', val: string) => {
    setEntries(prev => ({
      ...prev,
      [orderId]: { ...prev[orderId], [field]: val },
    }));
  };

  const filledCount = Object.values(entries).filter(e => e.result.trim()).length;

  const handleSaveAll = async () => {
    if (!group) return;
    const toSave = Object.values(entries).filter(e => e.result.trim());
    if (toSave.length === 0) {
      toast.error('Enter at least one result before saving');
      return;
    }
    setSaving(true);
    let saved = 0;
    let failed = 0;
    try {
      await Promise.all(
        toSave.map(async (e) => {
          const now = new Date().toISOString();
          const updates = {
            status:            'completed' as const,
            result_value:      e.result.trim(),
            result_notes:      e.notes.trim() || null,
            result_entered_by: profile?.id ?? null,
            result_entered_at: now,
          };
          const { error } = await updateTestOrderResult(e.orderId, updates);
          if (error) {
            console.error('[BatchSave] failed for order', e.orderId, error);
            failed++;
          } else {
            // Insert correct notification with all required fields
            try {
              const test = group.pendingTests.find(t => t.orderId === e.orderId);
              await supabase.from('result_notifications').insert({
                test_order_id:    e.orderId,
                patient_id:       group.patientDbId,
                patient_name:     group.patientName,
                patient_ref:      group.patientId,
                test_name:        test?.testName ?? 'Kipimo Kisichojulikana',
                result_value:     e.result.trim(),
                result_notes:     e.notes.trim() || null,
                result_unit:      test?.unit ?? null,
                result_ref_range: test?.referenceRange ?? null,
                entered_by_name:  profile?.full_name || profile?.username || null,
              });
            } catch { /* non-fatal */ }
            saved++;
          }
        })
      );
      if (saved > 0) {
        toast.success(`${saved} result${saved > 1 ? 's' : ''} saved successfully`);
        onSaved();
        onClose();
      }
      if (failed > 0) {
        toast.error(`${failed} result${failed > 1 ? 's' : ''} failed to save`);
      }
    } catch {
      toast.error('Failed to save results');
    } finally {
      setSaving(false);
    }
  };

  if (!group) return null;

  return (
    <Sheet open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <SheetContent
        side="right"
        className="w-full max-w-2xl sm:max-w-2xl flex flex-col p-0 gap-0"
      >
        {/* Header */}
        <SheetHeader className="px-5 pt-5 pb-4 border-b border-border shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle className="text-base font-bold leading-tight text-balance">
                Enter Results — {group.patientName}
              </SheetTitle>
              <SheetDescription className="text-xs mt-0.5">
                {group.patientId}
                {group.phone ? ` · ${group.phone}` : ''}
                {' · '}{group.pendingTests.length} pending test{group.pendingTests.length !== 1 ? 's' : ''}
              </SheetDescription>
            </div>
            {group.overdueCount > 0 && (
              <Badge variant="destructive" className="shrink-0 text-xs gap-1">
                <AlertTriangle className="w-3 h-3" />
                {group.overdueCount} overdue
              </Badge>
            )}
          </div>
        </SheetHeader>

        {/* Test entry list */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 min-h-0">
          {group.pendingTests.map((test, idx) => (
            <div
              key={test.orderId}
              className={`rounded-lg border p-4 space-y-3 ${
                test.overdue ? 'border-destructive/40 bg-destructive/4' : 'border-border bg-muted/20'
              }`}
            >
              {/* Test header */}
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                    {idx + 1}
                  </span>
                  <p className={`text-sm font-semibold ${test.overdue ? 'text-destructive' : 'text-foreground'}`}>
                    {test.testName}
                  </p>
                  {test.testCategory && (
                    <Badge variant="outline" className="text-[10px] py-0">{test.testCategory}</Badge>
                  )}
                  {test.overdue && (
                    <Badge variant="destructive" className="text-[10px] py-0 gap-1">
                      <AlertTriangle className="w-2.5 h-2.5" /> Overdue
                    </Badge>
                  )}
                  {test.status === 'in_progress' && (
                    <Badge variant="outline" className="text-[10px] py-0 border-primary/40 text-primary">
                      In Progress
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap gap-3">
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> {fmtDate(test.orderedDate)}
                  </span>
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Waiting: {fmtWaiting(test.hoursWaiting)}
                  </span>
                  {test.technicianName && (
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <User className="w-3 h-3" /> {test.technicianName}
                    </span>
                  )}
                  {test.referenceRange && (
                    <span className="text-[11px] text-muted-foreground">
                      Ref: {test.referenceRange}{test.unit ? ` ${test.unit}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* Result inputs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-medium">
                    Result{test.unit ? ` (${test.unit})` : ''}{' '}
                    <span className="text-muted-foreground font-normal">(required)</span>
                  </Label>
                  <Input
                    placeholder={test.referenceRange ? `Ref: ${test.referenceRange}` : 'Enter result value…'}
                    value={entries[test.orderId]?.result ?? ''}
                    onChange={e => setField(test.orderId, 'result', e.target.value)}
                    className={`h-9 ${entries[test.orderId]?.result.trim() ? 'border-primary/60' : ''}`}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium">
                    Notes <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>
                  <Textarea
                    placeholder="Clinical notes or remarks…"
                    value={entries[test.orderId]?.notes ?? ''}
                    onChange={e => setField(test.orderId, 'notes', e.target.value)}
                    className="h-9 min-h-[36px] resize-none text-xs"
                    rows={1}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-border px-5 py-4 flex items-center justify-between gap-3 bg-background">
          <p className="text-xs text-muted-foreground">
            {filledCount} of {group.pendingTests.length} test{group.pendingTests.length !== 1 ? 's' : ''} filled
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={onClose} disabled={saving}>
              <X className="w-3.5 h-3.5" /> Cancel
            </Button>
            <Button size="sm" className="h-9 gap-1.5" onClick={handleSaveAll} disabled={saving || filledCount === 0}>
              {saving
                ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                : <Save className="w-3.5 h-3.5" />}
              {saving
                ? 'Saving…'
                : `Save ${filledCount > 0 ? filledCount : ''} Result${filledCount !== 1 ? 's' : ''}`}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── Patient card (expandable) ─────────────────────────────────────────────────

function PatientCard({
  group, onEnterAll, onEnterOne,
}: {
  group: PatientPendingGroup;
  onEnterAll: (g: PatientPendingGroup) => void;
  onEnterOne: (g: PatientPendingGroup, t: PendingTest) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasOverdue = group.overdueCount > 0;

  return (
    <div className={`rounded-lg border overflow-hidden ${hasOverdue ? 'border-destructive/50' : 'border-border'}`}>
      {/* Patient header */}
      <div className={`flex items-center gap-3 px-4 py-3 ${hasOverdue ? 'bg-destructive/5' : 'bg-muted/40'}`}>
        <button
          type="button"
          onClick={() => setExpanded(e => !e)}
          className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-4 gap-x-4 gap-y-1 text-left"
        >
          {/* Name */}
          <div className="flex items-center gap-1.5 min-w-0">
            <User className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
            <span className={`font-semibold text-sm truncate ${hasOverdue ? 'text-destructive' : 'text-foreground'}`}>
              {group.patientName}
            </span>
            {hasOverdue && <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-destructive" />}
          </div>
          {/* Patient ID */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] text-muted-foreground font-mono truncate">{group.patientId}</span>
          </div>
          {/* Phone */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Phone className="w-3 h-3 shrink-0 text-muted-foreground" />
            <span className="text-xs text-muted-foreground truncate">{group.phone ?? 'N/A'}</span>
          </div>
          {/* Oldest date requested */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Calendar className="w-3 h-3 shrink-0 text-muted-foreground" />
            <span className="text-xs text-muted-foreground whitespace-nowrap">
              Since: {fmtDate(group.oldestOrderedDate)}
            </span>
          </div>
        </button>

        {/* Right actions */}
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant={hasOverdue ? 'destructive' : 'secondary'} className="text-xs tabular-nums">
            <FlaskConical className="w-3 h-3 mr-1" />
            {group.totalTests} test{group.totalTests !== 1 ? 's' : ''}
          </Badge>
          <Button
            size="sm"
            variant={hasOverdue ? 'destructive' : 'default'}
            className="h-7 text-xs gap-1 whitespace-nowrap shrink-0"
            onClick={e => { e.stopPropagation(); onEnterAll(group); }}
          >
            <Layers className="w-3.5 h-3.5" />
            Enter All Results
          </Button>
          <button
            type="button"
            onClick={() => setExpanded(e => !e)}
            className="p-1 text-muted-foreground hover:text-foreground shrink-0"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Tests sub-table */}
      {expanded && (
        <div className="border-t border-border divide-y divide-border/60">
          {/* Column headers */}
          <div className="hidden md:grid md:grid-cols-[1fr_120px_100px_140px_110px] gap-3 px-4 py-1.5 bg-muted/30">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Test Name</p>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Date Requested</p>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Waiting</p>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Technician</p>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide text-right">Action</p>
          </div>

          {group.pendingTests.map((test) => (
            <div
              key={test.orderId}
              className={`flex md:grid md:grid-cols-[1fr_120px_100px_140px_110px] items-center gap-3 px-4 py-2.5 flex-wrap
                ${test.overdue ? 'bg-destructive/4' : 'bg-background'}`}
            >
              {/* Test name */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className={`text-sm font-medium ${test.overdue ? 'text-destructive' : 'text-foreground'}`}>
                    {test.testName}
                  </p>
                  {test.testCategory && (
                    <Badge variant="outline" className="text-[10px] py-0 px-1">{test.testCategory}</Badge>
                  )}
                  {test.status === 'in_progress' && (
                    <Badge variant="outline" className="text-[10px] py-0 px-1 border-primary/40 text-primary">
                      In Progress
                    </Badge>
                  )}
                </div>
                {test.referenceRange && (
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Ref: {test.referenceRange}{test.unit ? ` ${test.unit}` : ''}
                  </p>
                )}
              </div>

              {/* Date requested */}
              <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                {fmtDate(test.orderedDate)}
              </span>

              {/* Waiting */}
              <Badge
                variant={test.overdue ? 'destructive' : 'outline'}
                className="text-xs tabular-nums shrink-0 whitespace-nowrap w-fit"
              >
                {test.hoursWaiting < 1
                  ? <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> &lt;1h</span>
                  : fmtWaiting(test.hoursWaiting)}
              </Badge>

              {/* Technician */}
              <span className="text-xs text-muted-foreground truncate">
                {test.technicianName ?? '—'}
              </span>

              {/* Individual action */}
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs shrink-0 whitespace-nowrap"
                  onClick={() => onEnterOne(group, test)}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                  Enter Result
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function PendingResultsPage() {
  const { profile, loading: authLoading } = useAuth();
  const { settings: lab } = useLabSettings();
  const navigate = useNavigate();
  const {
    groups, loading, refetch,
    totalPendingTests, totalPendingPatients, totalOverdueTests,
  } = usePendingResults();

  const [search,     setSearch]     = useState('');
  const [period,     setPeriod]     = useState<PeriodFilter>('all');
  const [exporting,  setExporting]  = useState(false);

  // Batch entry state
  const [batchGroup, setBatchGroup] = useState<PatientPendingGroup | null>(null);
  const [batchOpen,  setBatchOpen]  = useState(false);

  if (authLoading) return null;
  if (!canAccessResults(profile?.role)) return <AccessDenied />;

  // ── Filter + search ─────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q    = search.trim().toLowerCase();
    const from = periodStart(period);

    return groups
      .map((g) => {
        let tests = g.pendingTests;

        // Period: keep tests ordered on or after the period start
        if (from) {
          tests = tests.filter(t => t.orderedDate >= from);
        }

        // Search: patient name, patient ID, or phone
        if (q) {
          const matchPatient =
            g.patientName.toLowerCase().includes(q) ||
            g.patientId.toLowerCase().includes(q)   ||
            (g.phone ?? '').toLowerCase().includes(q);
          if (!matchPatient) {
            // Fall back to test name search if no patient match
            tests = tests.filter(t => t.testName.toLowerCase().includes(q));
          }
        }

        if (tests.length === 0) return null;

        const overdueCount = tests.filter(t => t.overdue).length;
        const oldest = tests.reduce(
          (min, t) => t.orderedAt < min ? t.orderedAt : min,
          tests[0].orderedAt
        );
        return {
          ...g,
          pendingTests:      tests,
          totalTests:        tests.length,
          overdueCount,
          oldestOrderedAt:   oldest,
          oldestOrderedDate: oldest.split('T')[0],
        };
      })
      .filter((g): g is PatientPendingGroup => g !== null);
  }, [groups, search, period]);

  const isFiltered    = search !== '' || period !== 'all';
  const filteredTests = filtered.reduce((s, g) => s + g.totalTests, 0);

  const handleEnterAll = useCallback((g: PatientPendingGroup) => {
    setBatchGroup(g);
    setBatchOpen(true);
  }, []);

  const handleEnterOne = useCallback((g: PatientPendingGroup, t: PendingTest) => {
    navigate(`/results?patient=${g.patientDbId}&order=${t.orderId}`);
  }, [navigate]);

  const handleBatchSaved = useCallback(() => {
    refetch();
    setBatchGroup(null);
  }, [refetch]);

  const handlePDF = async () => {
    if (filtered.length === 0) { toast.error('No data to export'); return; }
    setExporting(true);
    try { await exportPDF(filtered, lab.lab_name, lab.motto, lab.phone1, lab.email); }
    catch { toast.error('PDF export failed'); }
    finally { setExporting(false); }
  };

  const handleExcel = () => {
    if (filtered.length === 0) { toast.error('No data to export'); return; }
    exportExcel(filtered, lab.lab_name);
  };

  const periods: PeriodFilter[] = ['today', 'week', 'month', 'all'];

  return (
    <MainLayout>
      <div className="flex flex-col gap-4 p-4 md:p-6">

        {/* Header */}
        <PageHeader
          title="Pending Results"
          subtitle="Patients with outstanding tests — grouped by patient, sorted oldest first."
          icon={ClipboardList}
          actions={
            <Button variant="outline" size="sm" onClick={refetch} disabled={loading}>
              <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          }
        />

        {/* Overdue banner */}
        {!loading && totalOverdueTests > 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/8 px-4 py-3">
            <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-destructive">
                {totalOverdueTests} overdue test{totalOverdueTests > 1 ? 's' : ''} — waiting {OVERDUE_HOURS}+ hours
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Please enter results for overdue tests immediately.
              </p>
            </div>
            <Button
              variant="ghost" size="sm"
              className="border border-destructive/40 text-destructive hover:bg-destructive/10 shrink-0"
              onClick={() => { setPeriod('all'); setSearch(''); }}
            >
              View All
            </Button>
          </div>
        )}

        {/* Summary cards */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {[0,1,2].map(i => <Skeleton key={i} className="h-[76px]" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <StatCard
              label="Total Pending Patients"
              value={totalPendingPatients}
              sub="Patients with outstanding tests"
              accent
            />
            <StatCard
              label="Total Pending Tests"
              value={totalPendingTests}
              sub="Tests awaiting results"
              accent
            />
            <StatCard
              label="Overdue Tests"
              value={totalOverdueTests}
              sub={`Waiting ≥${OVERDUE_HOURS} hours`}
              danger={totalOverdueTests > 0}
            />
          </div>
        )}

        {/* Period filter tabs */}
        <div className="flex gap-2 flex-wrap">
          {periods.map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-4 py-2 rounded-lg border text-sm font-medium transition-colors
                ${period === p
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-background text-foreground border-border hover:bg-muted'}`}
            >
              {periodLabel(p)}
            </button>
          ))}
        </div>

        {/* Filters + Export bar */}
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col md:flex-row gap-3 items-end">
              <div className="flex-1 min-w-0">
                <Label className="text-xs mb-1 block">Search</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Patient name, Patient ID or phone number…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="pl-9"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {isFiltered && (
                <Button
                  variant="ghost" size="sm" className="shrink-0 self-end h-10"
                  onClick={() => { setSearch(''); setPeriod('all'); }}
                >
                  Clear Filters
                </Button>
              )}

              <Separator orientation="vertical" className="hidden md:block h-9 self-end" />

              <div className="flex gap-2 shrink-0 self-end">
                <Button variant="outline" size="sm" className="h-10" onClick={handlePDF} disabled={exporting || loading}>
                  {exporting
                    ? <RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />
                    : <FileDown className="w-4 h-4 mr-1.5" />}
                  PDF
                </Button>
                <Button variant="outline" size="sm" className="h-10" onClick={handleExcel} disabled={loading}>
                  <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Excel
                </Button>
                <Button variant="outline" size="sm" className="h-10" onClick={() => window.print()} disabled={loading}>
                  <Printer className="w-4 h-4 mr-1.5" /> Print
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Count line */}
        {!loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>
              Showing{' '}
              <strong className="text-foreground">{filtered.length}</strong>{' '}
              patient{filtered.length !== 1 ? 's' : ''} with{' '}
              <strong className="text-foreground">{filteredTests}</strong>{' '}
              pending test{filteredTests !== 1 ? 's' : ''}
            </span>
            {isFiltered && <Badge variant="secondary" className="text-xs">Filtered</Badge>}
          </div>
        )}

        {/* Patient list */}
        {loading ? (
          <div className="space-y-3">
            {[0,1,2,3].map(i => <Skeleton key={i} className="h-[120px] w-full" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <CheckCircle2 className="w-12 h-12 opacity-20" />
            <p className="text-base font-medium text-balance text-center">
              {groups.length === 0
                ? 'No pending results — all tests are complete!'
                : 'No patients match your current filters.'}
            </p>
            {isFiltered && (
              <Button variant="outline" size="sm"
                onClick={() => { setSearch(''); setPeriod('all'); }}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((group) => (
              <PatientCard
                key={group.patientDbId}
                group={group}
                onEnterAll={handleEnterAll}
                onEnterOne={handleEnterOne}
              />
            ))}
          </div>
        )}
      </div>

      {/* Batch Results Entry Sheet */}
      <BatchResultsSheet
        group={batchGroup}
        open={batchOpen}
        onClose={() => { setBatchOpen(false); setBatchGroup(null); }}
        onSaved={handleBatchSaved}
      />
    </MainLayout>
  );
}
