/**
 * BulkReportsPage — Master Patient Report & Bulk Printing Module (Admin only)
 * PDF/Excel/CSV/Print export for all patients tested in a selected period.
 * generateBulkPDF and PatientReportCard are shared from @/lib/bulkPdfExport.
 */

import { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PdfDownloadResult } from '@/components/ui/PdfDownloadResult';
import { useAuth } from '@/contexts/AuthContext';
import { useSignature } from '@/hooks/useSignature';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { useBulkReport, getBulkRange } from '@/hooks/useBulkReport';
import type { BulkPeriod, BulkPatientRecord, BulkFinancialSummary } from '@/hooks/useBulkReport';
import { isAdmin } from '@/lib/permissions';
import {
  generateBulkPDF,
  PatientReportCard,
  patientAgeBulk,
  patientGenderBulk,
} from '@/lib/bulkPdfExport';
import type { PdfHandle } from '@/lib/pdfDownload';
import {
  BookOpen, Printer, Download, FileSpreadsheet, FileText,
  CalendarRange, Eye, Users, ShieldOff, RefreshCw, TrendingUp,
} from 'lucide-react';

// ── helpers ───────────────────────────────────────────────────────────────────

function periodLabel(period: BulkPeriod, from: string, to: string) {
  if (period === 'today')  return `Daily — ${new Date(from).toLocaleDateString('en-GB', { dateStyle: 'long' })}`;
  if (period === 'week')   return `Weekly — ${new Date(from).toLocaleDateString('en-GB')} to ${new Date(to).toLocaleDateString('en-GB')}`;
  if (period === 'month')  return `Monthly — ${new Date(from).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
  return `${new Date(from).toLocaleDateString('en-GB')} → ${new Date(to).toLocaleDateString('en-GB')}`;
}

function resultStatusBadge(status: string) {
  if (status === 'All Complete') return 'bg-green-100 text-green-800 border-green-200';
  if (status === 'Pending')      return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-blue-100 text-blue-800 border-blue-200';
}

function fmtTZS(n: number) {
  return `TZS ${n.toLocaleString()}`;
}

function FinancialSummaryCard({ summary, periodStr }: { summary: BulkFinancialSummary; periodStr: string }) {
  const items = [
    { label: 'Total Patients',         value: summary.totalPatients.toLocaleString(),        highlight: false, isNumber: false },
    { label: 'Total Tests Performed',  value: summary.totalTestsPerformed.toLocaleString(),  highlight: false, isNumber: false },
    { label: 'Total Amount Charged',   value: fmtTZS(summary.totalAmountCharged),           highlight: false, isNumber: true  },
    { label: 'Total Amount Paid',      value: fmtTZS(summary.totalAmountPaid),              highlight: false, isNumber: true  },
    { label: 'Total Amount Pending',   value: fmtTZS(summary.totalAmountPending),           highlight: summary.totalAmountPending > 0, isNumber: true },
    { label: 'Total Revenue Collected',value: fmtTZS(summary.totalRevenueCollected),        highlight: false, isNumber: true, green: true },
  ];
  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-border bg-muted/40">
        <TrendingUp className="w-4 h-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-foreground">Financial Summary</h3>
          {periodStr && <p className="text-xs text-muted-foreground truncate">{periodStr}</p>}
        </div>
      </div>
      {/* Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 divide-x-0 divide-y divide-border">
        {items.map((item, i) => (
          <div
            key={item.label}
            className={[
              'flex flex-col gap-0.5 px-5 py-4',
              i > 0 && i % 2 !== 0 ? '' : '',
              i >= 2 ? 'border-t border-border' : '',
            ].join(' ')}
          >
            <span className="text-xs text-muted-foreground leading-snug">{item.label}</span>
            <span
              className={[
                'text-base font-bold tabular-nums leading-snug',
                item.green ? 'text-emerald-600 dark:text-emerald-400' :
                item.highlight ? 'text-red-600 dark:text-red-400' :
                'text-foreground',
              ].join(' ')}
            >
              {item.value}
            </span>
          </div>
        ))}
      </div>
      {/* Formula note */}
      <div className="px-5 py-2.5 border-t border-border bg-muted/20">
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          <span className="font-medium">Pending</span> = Total Charged − Total Paid &nbsp;·&nbsp;
          <span className="font-medium">Revenue Collected</span> = Sum of all paid amounts &nbsp;·&nbsp;
          All amounts in <span className="font-medium">TZS</span>
        </p>
      </div>
    </div>
  );
}

function exportCSV(records: BulkPatientRecord[], periodStr: string) {
  if (records.length === 0) { toast.error('No data to export'); return; }
  const header = ['Patient Name', 'Tests Done', 'Result Status', 'Amount Charged (TZS)', 'Amount Paid (TZS)', 'Balance (TZS)', 'Date'];
  const rows = records.map(r => {
    const completed = r.orders.filter(o => o.status === 'completed').length;
    const total     = r.orders.length;
    const status    = completed === total ? 'All Complete' : completed === 0 ? 'Pending' : `${completed}/${total} Done`;
    return [r.patient.full_name, total, status, r.amountCharged, r.amountPaid, r.balance, new Date(r.firstOrderedAt).toLocaleDateString('en-GB')];
  });
  // Financial summary footer
  const totalTests    = records.reduce((s, r) => s + r.orders.length, 0);
  const totalCharged  = records.reduce((s, r) => s + r.amountCharged, 0);
  const totalPaid     = records.reduce((s, r) => s + r.amountPaid, 0);
  const totalPending  = totalCharged - totalPaid;
  const summaryRows = [
    [],
    ['FINANCIAL SUMMARY', '', '', '', '', '', ''],
    ['Total Patients',          records.length, '', '', '', '', ''],
    ['Total Tests Performed',   totalTests,     '', '', '', '', ''],
    ['Total Amount Charged',    '', '', totalCharged,             '', '', ''],
    ['Total Amount Paid',       '', '', '',       totalPaid,       '', ''],
    ['Total Amount Pending',    '', '', '',       '',  totalPending, ''],
    ['Total Revenue Collected', '', '', '',       totalPaid,       '', ''],
  ];
  const csv = [header, ...rows, ...summaryRows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `ILAKIZA_PatientRegister_${periodStr.replace(/[^a-z0-9]/gi, '_')}.csv`;
  a.click();
  toast.success('CSV exported');
}

function exportExcel(records: BulkPatientRecord[], periodStr: string) {
  if (records.length === 0) { toast.error('No data to export'); return; }
  const header = ['Patient Name', 'Age', 'Sex', 'Phone', 'Tests Ordered', 'Tests Completed', 'Result Status', 'Amount Charged (TZS)', 'Amount Paid (TZS)', 'Balance (TZS)', 'Date Tested'];
  const rows = records.map(r => {
    const completed = r.orders.filter(o => o.status === 'completed').length;
    const total     = r.orders.length;
    const status    = completed === total ? 'All Complete' : completed === 0 ? 'Pending' : `${completed}/${total} Done`;
    return [r.patient.full_name, patientAgeBulk(r), patientGenderBulk(r), r.patient.phone ?? '—', total, completed, status, r.amountCharged, r.amountPaid, r.balance, new Date(r.firstOrderedAt).toLocaleDateString('en-GB')];
  });

  // Financial summary section
  const totalTests   = records.reduce((s, r) => s + r.orders.length, 0);
  const totalCharged = records.reduce((s, r) => s + r.amountCharged, 0);
  const totalPaid    = records.reduce((s, r) => s + r.amountPaid, 0);
  const totalPending = totalCharged - totalPaid;
  const summaryData = [
    [],
    ['FINANCIAL SUMMARY'],
    ['Metric', 'Value'],
    ['Total Patients',           records.length],
    ['Total Tests Performed',    totalTests],
    ['Total Amount Charged (TZS)',  totalCharged],
    ['Total Amount Paid (TZS)',     totalPaid],
    ['Total Amount Pending (TZS)',  totalPending],
    ['Total Revenue Collected (TZS)', totalPaid],
  ];

  const ws = XLSX.utils.aoa_to_sheet([header, ...rows, ...summaryData]);
  ws['!cols'] = [24, 10, 8, 16, 14, 16, 16, 20, 18, 14, 14].map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Patient Register');
  XLSX.writeFile(wb, `ILAKIZA_PatientRegister_${periodStr.replace(/[^a-z0-9]/gi, '_')}.xlsx`);
  toast.success('Excel exported');
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function BulkReportsPage() {
  const { profile } = useAuth();
  const { signature: techSignature } = useSignature();
  const { settings: labSettings } = useLabSettings();

  const [period, setPeriod]         = useState<BulkPeriod>('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo,   setCustomTo]   = useState('');
  const [generating, setGenerating] = useState(false);
  const [activeTab,  setActiveTab]  = useState<'register' | 'preview'>('register');
  const [pdfHandle,  setPdfHandle]  = useState<PdfHandle | null>(null);

  const { records, registerRows, summary, loading, error, lastRange, fetch } = useBulkReport();
  const previewRef = useRef<HTMLDivElement>(null);

  // Admin guard
  if (!isAdmin(profile?.role)) {
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
          <ShieldOff className="w-14 h-14 text-muted-foreground opacity-40" />
          <h2 className="text-lg font-semibold text-foreground">Access Restricted</h2>
          <p className="text-sm text-muted-foreground max-w-sm">
            The Master Patient Report &amp; Bulk Printing module is available to
            <strong> Administrators only</strong>.
          </p>
        </div>
      </MainLayout>
    );
  }

  const handleGenerate = async () => {
    let range;
    if (period === 'custom') {
      if (!customFrom || !customTo) { toast.error('Please select both start and end dates'); return; }
      if (customFrom > customTo)    { toast.error('Start date must be before end date'); return; }
      range = getBulkRange('custom', { from: customFrom, to: customTo });
    } else {
      range = getBulkRange(period);
    }
    await fetch(range);
  };

  const currentPeriodStr = lastRange ? periodLabel(period, lastRange.from, lastRange.to) : '';

  const handleDownloadPDF = async () => {
    setGenerating(true);
    pdfHandle?.revoke();
    setPdfHandle(null);
    try {
      const handle = await generateBulkPDF(records, techSignature?.public_url ?? null, currentPeriodStr, labSettings);
      setPdfHandle(handle);
      toast.success(`PDF saved — ${records.length} patient report${records.length !== 1 ? 's' : ''}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'PDF generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const PERIOD_BUTTONS: { id: BulkPeriod; label: string }[] = [
    { id: 'today',  label: 'Today' },
    { id: 'week',   label: 'This Week' },
    { id: 'month',  label: 'This Month' },
    { id: 'custom', label: 'Custom Range' },
  ];

  return (
    <MainLayout>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-patient-page { page-break-after: always; border: none !important; padding: 12mm !important; }
          .print-patient-page:last-child { page-break-after: avoid; }
          body { background: white; }
        }
      `}</style>

      <div className="space-y-5">
        {/* Header */}
        <div className="no-print">
          <PageHeader
            icon={BookOpen}
            title="Master Patient Report"
            subtitle="Bulk printing & export for all patients tested in a selected period"
          />
        </div>

        {/* Period selector */}
        <Card className="no-print">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-primary" />
              Select Reporting Period
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {PERIOD_BUTTONS.map(btn => (
                <Button
                  key={btn.id}
                  variant={period === btn.id ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setPeriod(btn.id)}
                  className="h-9"
                >
                  {btn.label}
                </Button>
              ))}
            </div>

            {period === 'custom' && (
              <div className="flex flex-col md:flex-row gap-3">
                <div className="space-y-1.5 flex-1">
                  <Label className="text-xs">Start Date</Label>
                  <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="h-9" />
                </div>
                <div className="space-y-1.5 flex-1">
                  <Label className="text-xs">End Date</Label>
                  <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="h-9" />
                </div>
              </div>
            )}

            <Button onClick={handleGenerate} disabled={loading} className="gap-2 h-9">
              {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
              {loading ? 'Loading…' : 'Generate Report'}
            </Button>
          </CardContent>
        </Card>

        {/* Error */}
        {error && (
          <div className="no-print rounded-lg p-4 text-sm text-destructive bg-destructive/10 border border-destructive/20">
            {error}
          </div>
        )}

        {/* Results */}
        {lastRange && !loading && (
          <>
            {/* Summary bar + action buttons */}
            <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="gap-1.5 px-3 py-1.5 text-xs font-medium border-primary/30 text-primary">
                  <Users className="w-3.5 h-3.5" />
                  {records.length} Patient{records.length !== 1 ? 's' : ''}
                </Badge>
                <span className="text-sm text-muted-foreground">{currentPeriodStr}</span>
              </div>

              {records.length > 0 && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={() => window.print()}>
                    <Printer className="w-4 h-4" />
                    Print All
                  </Button>
                  <Button size="sm" className="gap-1.5 h-9" onClick={handleDownloadPDF} disabled={generating}>
                    {generating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    {generating ? 'Building PDF…' : 'Download PDF'}
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={() => exportExcel(records, currentPeriodStr)}>
                    <FileSpreadsheet className="w-4 h-4" />
                    Excel
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={() => exportCSV(records, currentPeriodStr)}>
                    <FileText className="w-4 h-4" />
                    CSV
                  </Button>
                </div>
              )}
            </div>

            {/* PDF download result banner */}
            {pdfHandle && (
              <PdfDownloadResult
                handle={pdfHandle}
                onDismiss={() => { pdfHandle.revoke(); setPdfHandle(null); }}
              />
            )}

            {records.length === 0 ? (
              <div className="no-print flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
                <Users className="w-10 h-10 opacity-30" />
                <p className="text-sm font-medium">No patients found for the selected period</p>
                <p className="text-xs">Try a different period or date range</p>
              </div>
            ) : (
              <Tabs value={activeTab} onValueChange={v => setActiveTab(v as 'register' | 'preview')} className="no-print">
                <TabsList className="grid w-full grid-cols-2 max-w-xs">
                  <TabsTrigger value="register" className="gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Register
                  </TabsTrigger>
                  <TabsTrigger value="preview" className="gap-1.5">
                    <Eye className="w-3.5 h-3.5" />
                    Preview All
                  </TabsTrigger>
                </TabsList>

                {/* Register tab */}
                <TabsContent value="register" className="mt-4">
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium">Patient Register Summary</CardTitle>
                    </CardHeader>
                    <CardContent className="px-0 pb-0">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[700px]">
                          <thead className="bg-muted/60 border-t border-border">
                            <tr>
                              {['#', 'Patient Name', 'Tests Done', 'Result Status', 'Amount Charged', 'Amount Paid', 'Balance', 'Date'].map(h => (
                                <th key={h} className="text-left text-xs font-medium text-muted-foreground px-4 py-2.5 whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {registerRows.map((row, i) => (
                              <tr key={i} className="border-t border-border hover:bg-muted/30 transition-colors">
                                <td className="px-4 py-2.5 text-xs text-muted-foreground tabular-nums">{i + 1}</td>
                                <td className="px-4 py-2.5 text-sm font-medium">{row.patientName}</td>
                                <td className="px-4 py-2.5 text-sm tabular-nums">{row.testsDone}</td>
                                <td className="px-4 py-2.5">
                                  <Badge variant="outline" className={`text-xs ${resultStatusBadge(row.resultStatus)}`}>
                                    {row.resultStatus}
                                  </Badge>
                                </td>
                                <td className="px-4 py-2.5 text-sm tabular-nums font-medium">{row.amountCharged}</td>
                                <td className="px-4 py-2.5 text-sm tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">{row.amountPaid}</td>
                                <td className={`px-4 py-2.5 text-sm tabular-nums font-medium ${row.balance !== 'TZS 0' ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}>{row.balance}</td>
                                <td className="px-4 py-2.5 text-xs text-muted-foreground tabular-nums">{row.date}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>
                  {/* Financial Summary — visible on screen and in print */}
                  {summary && (
                    <div className="mt-4">
                      <FinancialSummaryCard summary={summary} periodStr={currentPeriodStr} />
                    </div>
                  )}
                </TabsContent>

                {/* Preview tab */}
                <TabsContent value="preview" className="mt-4">
                  <p className="text-xs text-muted-foreground mb-3 no-print">
                    Showing {records.length} patient report{records.length !== 1 ? 's' : ''}.
                    Use <strong>Print All</strong> or <strong>Download PDF</strong> above to export.
                  </p>
                  <div ref={previewRef} className="space-y-6">
                    {records.map((rec, i) => (
                      <PatientReportCard
                        key={rec.patient.id}
                        rec={rec}
                        techSignature={techSignature?.public_url ?? null}
                        idx={i}
                        total={records.length}
                      />
                    ))}
                    {/* Financial summary at end of preview / print */}
                    {summary && (
                      <div className="mt-2">
                        <FinancialSummaryCard summary={summary} periodStr={currentPeriodStr} />
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </>
        )}

        {/* Skeleton while loading */}
        {loading && (
          <div className="space-y-3 no-print">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="border border-border rounded px-4 py-3 flex gap-3 items-center">
                <Skeleton className="w-8 h-8 rounded-full bg-muted" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-4 w-44 bg-muted" />
                  <Skeleton className="h-3 w-28 bg-muted" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </MainLayout>
  );
}
