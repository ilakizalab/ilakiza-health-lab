/**
 * Shared bulk-report utilities used by both AnalyticsPage and BulkReportsPage.
 *
 * Exports:
 *  - generateBulkPDF  — jsPDF multi-page bulk export (one patient per page)
 *  - PatientReportCard — React component, exact individual-report format
 */

import jsPDF from 'jspdf';
import autoTableImport from 'jspdf-autotable';
import { CheckCircle2 } from 'lucide-react';
import { LAB_CONFIG } from '@/lib/labConfig';
import { useLabSettings, type ResolvedLabSettings } from '@/contexts/LabSettingsContext';
import { savePdf } from '@/lib/pdfDownload';
import type { PdfHandle } from '@/lib/pdfDownload';
import type { BulkPatientRecord } from '@/hooks/useBulkReport';
import { computeFinancialSummary } from '@/hooks/useBulkReport';
import { removeSignatureBackground } from '@/lib/removeSignatureBackground';
import { SignatureImage } from '@/components/ui/SignatureImage';

export type { PdfHandle };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const autoTable: typeof autoTableImport = (autoTableImport as any).default ?? autoTableImport;

// ── Helpers ───────────────────────────────────────────────────────────────────

export function fmtMoneyBulk(n: number) {
  return `TZS ${n.toLocaleString()}`;
}
export function patientAgeBulk(rec: BulkPatientRecord) {
  const p = rec.patient;
  return p.age_value != null ? `${p.age_value} ${p.age_unit ?? 'Years'}` : '—';
}
export function patientGenderBulk(rec: BulkPatientRecord) {
  const g = rec.patient.gender;
  if (!g) return '—';
  return g.charAt(0).toUpperCase() + g.slice(1);
}

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const res  = await fetch(url);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload  = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// ── PDF export ────────────────────────────────────────────────────────────────

export async function generateBulkPDF(
  records: BulkPatientRecord[],
  techSignatureUrl: string | null,
  periodStr: string,
  labSettings?: ResolvedLabSettings,
): Promise<PdfHandle> {
  if (records.length === 0) {
    throw new Error('No patients to export. Select a period with patient data first.');
  }

  // Resolve lab info: passed settings > LAB_CONFIG fallback
  const labName  = labSettings?.lab_name  ?? LAB_CONFIG.name;
  const labMotto = labSettings?.motto     ?? LAB_CONFIG.motto;
  const labEmail = labSettings?.email     ?? LAB_CONFIG.email;
  const labPhone = labSettings?.phone1    ?? LAB_CONFIG.phone;
  const logoUrl  = labSettings?.logo      ?? LAB_CONFIG.logo;

  const doc   = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const [logoData, stampData, sigData] = await Promise.all([
    toDataUrl(logoUrl),
    toDataUrl(LAB_CONFIG.stamp),
    techSignatureUrl
      ? removeSignatureBackground(techSignatureUrl).then(toDataUrl)
      : Promise.resolve(null),
  ]);

  const reportDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit', month: 'long', year: 'numeric',
  });

  for (let i = 0; i < records.length; i++) {
    if (i > 0) doc.addPage();
    const rec = records[i];
    const p   = rec.patient;
    let y = 12;

    // ── Lab header ───────────────────────────────────────────────
    if (logoData) doc.addImage(logoData, 'JPEG', 12, y, 18, 18);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(13, 148, 136);
    doc.text(labName.toUpperCase(), 33, y + 4);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(55, 65, 81);
    doc.text(labMotto, 33, y + 9);
    doc.setTextColor(107, 114, 128);
    doc.text(`Email: ${labEmail}`, 33, y + 13);
    doc.text(`Tel: ${labPhone}`, 33, y + 17);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(107, 114, 128);
    doc.text('Report No:', pageW - 14, y + 4, { align: 'right' });
    doc.setFont('courier', 'bold'); doc.setTextColor(13, 148, 136);
    doc.text(`${p.patient_id}-${new Date().getFullYear()}`, pageW - 14, y + 9, { align: 'right' });
    y += 22;

    // Teal divider
    doc.setDrawColor(13, 148, 136); doc.setLineWidth(0.6);
    doc.line(12, y, pageW - 12, y); y += 5;

    // ── Report title ─────────────────────────────────────────────
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(13, 148, 136);
    doc.text('LABORATORY TEST REPORT', pageW / 2, y, { align: 'center' }); y += 4;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(107, 114, 128);
    doc.text(`Date: ${reportDate}`, pageW / 2, y, { align: 'center' }); y += 6;

    // ── Patient info ─────────────────────────────────────────────
    doc.setFillColor(243, 244, 246); doc.setDrawColor(229, 231, 235); doc.setLineWidth(0.3);
    doc.roundedRect(12, y, pageW - 24, 22, 2, 2, 'FD');
    const col1x = 16; const col2x = pageW / 2 + 4;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    const infoRows: [string, string, string, string][] = [
      ['Patient Name', p.full_name,                         'Patient ID',  p.patient_id],
      ['Phone',        p.phone ?? '—',                      'Gender',      patientGenderBulk(rec)],
      ['Age',          patientAgeBulk(rec),                 'Date Tested', new Date(rec.firstOrderedAt).toLocaleDateString('en-GB')],
    ];
    let iy = y + 5;
    for (const [l1, v1, l2, v2] of infoRows) {
      doc.setTextColor(107, 114, 128); doc.text(`${l1}:`, col1x, iy);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(17, 24, 39); doc.text(v1, col1x + 28, iy);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(107, 114, 128); doc.text(`${l2}:`, col2x, iy);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(17, 24, 39); doc.text(v2, col2x + 24, iy);
      doc.setFont('helvetica', 'normal'); iy += 6;
    }
    y += 26;

    // ── Tests table ──────────────────────────────────────────────
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(5, 150, 105);
    const completedCount = rec.orders.filter(o => o.status === 'completed').length;
    doc.text(`TEST RESULTS (${completedCount} completed / ${rec.orders.length} ordered)`, 12, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head:   [['Test Name', 'Result', 'Unit', 'Reference Range', 'Date']],
      body:   rec.orders.map(o => [
        o.test_type?.name ?? '—',
        o.status === 'completed' ? (o.result_value ?? '—') : 'Pending',
        o.test_type?.unit ?? '—',
        o.test_type?.reference_range ?? '—',
        o.result_entered_at ? new Date(o.result_entered_at).toLocaleDateString('en-GB') : '—',
      ]),
      styles: { fontSize: 7.5, cellPadding: 2, overflow: 'linebreak' },
      headStyles: { fillColor: [13, 148, 136], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [249, 250, 251] },
      columnStyles: {
        0: { cellWidth: 48 },
        1: { fontStyle: 'bold', cellWidth: 26 },
        2: { cellWidth: 18 },
        3: { cellWidth: 40 },
        4: { cellWidth: 24 },
      },
      showHead: 'everyPage',
      margin: { left: 12, right: 12 },
      tableLineColor: [229, 231, 235] as [number, number, number],
      tableLineWidth: 0.1,
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 1 && String(data.cell.raw) === 'Pending') {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fontStyle = 'normal';
        }
      },
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

    // ── Clinical notes ───────────────────────────────────────────
    const notedOrders = rec.orders.filter(o => o.result_notes);
    if (notedOrders.length > 0) {
      if (y > pageH - 60) { doc.addPage(); y = 12; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(107, 114, 128);
      doc.text('CLINICAL NOTES', 12, y); y += 3;
      for (const o of notedOrders) {
        const note  = `${o.test_type?.name ?? 'Test'}: ${o.result_notes}`;
        const lines = doc.splitTextToSize(note, pageW - 28) as string[];
        const boxH  = 4 + lines.length * 4;
        doc.setFillColor(243, 244, 246); doc.setDrawColor(229, 231, 235); doc.setLineWidth(0.25);
        doc.roundedRect(12, y, pageW - 24, boxH, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(55, 65, 81);
        doc.text(lines, 16, y + 4); y += boxH + 3;
      }
    }

    // ── Billing ──────────────────────────────────────────────────
    if (y > pageH - 50) { doc.addPage(); y = 12; }
    y += 2;
    doc.setDrawColor(229, 231, 235); doc.setLineWidth(0.25); doc.line(12, y, pageW - 12, y); y += 5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(17, 24, 39);
    doc.text('BILLING SUMMARY', 12, y); y += 5;
    for (const [label, val] of [
      ['Amount Charged:', fmtMoneyBulk(rec.amountCharged)],
      ['Amount Paid:',    fmtMoneyBulk(rec.amountPaid)],
      ['Balance:',        fmtMoneyBulk(rec.balance)],
    ]) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(107, 114, 128);
      doc.text(label, 16, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(label === 'Balance:' && rec.balance > 0 ? 220 : 17, label === 'Balance:' && rec.balance > 0 ? 38 : 24, 39);
      doc.text(val, 60, y); doc.setTextColor(17, 24, 39); y += 5;
    }

    // ── Signature + Stamp ────────────────────────────────────────
    if (y > pageH - 45) { doc.addPage(); y = 12; }
    y += 3;
    doc.setDrawColor(229, 231, 235); doc.setLineWidth(0.25); doc.line(12, y, pageW - 12, y); y += 6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(55, 65, 81);
    doc.text('Authorized By:', 14, y); y += 2;
    if (sigData) {
      doc.addImage(sigData, 'PNG', 14, y, 38, 15); y += 16;
    } else {
      doc.setDrawColor(209, 213, 219); doc.setLineWidth(0.3);
      doc.roundedRect(14, y, 38, 14, 1.5, 1.5, 'D');
      doc.setFont('helvetica', 'italic'); doc.setFontSize(6.5); doc.setTextColor(156, 163, 175);
      doc.text('No signature uploaded', 33, y + 8, { align: 'center' }); y += 15;
    }
    doc.setDrawColor(55, 65, 81); doc.setLineWidth(0.4); doc.line(14, y, 60, y); y += 4;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(17, 24, 39);
    doc.text(labSettings?.branch_manager ?? LAB_CONFIG.technicianName, 37, y, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(107, 114, 128);
    doc.text(LAB_CONFIG.technicianTitle, 37, y + 4, { align: 'center' });
    doc.text(labName, 37, y + 8, { align: 'center' });
    doc.text(`Date Reported: ${new Date().toLocaleDateString('en-GB')}`, 37, y + 12, { align: 'center' });
    if (stampData) doc.addImage(stampData, 'PNG', pageW - 42, y - 22, 30, 30);
    y += 16;

    // ── Footer ───────────────────────────────────────────────────
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(55, 65, 81);
    doc.text(labName, pageW / 2, pageH - 10, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setTextColor(13, 148, 136);
    doc.text(labMotto, pageW / 2, pageH - 6.5, { align: 'center' });
    doc.setTextColor(156, 163, 175); doc.setFontSize(6.5);
    doc.text(
      `Tel: ${labPhone}  ·  Email: ${labEmail}  ·  Page ${i + 1} of ${records.length}`,
      pageW / 2, pageH - 3, { align: 'center' },
    );
  }

  // ── Financial Summary page (appended after all patient pages) ────────────────
  doc.addPage();
  const fs = computeFinancialSummary(records);
  let sy = 12;

  // Lab header (compact)
  if (logoData) doc.addImage(logoData, 'JPEG', 12, sy, 14, 14);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(13, 148, 136);
  doc.text(labName.toUpperCase(), 29, sy + 4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(107, 114, 128);
  doc.text(labMotto, 29, sy + 8);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(107, 114, 128);
  doc.text(`Printed: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}`, pageW - 14, sy + 4, { align: 'right' });
  sy += 18;

  // Teal divider
  doc.setDrawColor(13, 148, 136); doc.setLineWidth(0.6);
  doc.line(12, sy, pageW - 12, sy); sy += 6;

  // Title
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(13, 148, 136);
  doc.text('FINANCIAL SUMMARY REPORT', pageW / 2, sy, { align: 'center' }); sy += 5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(107, 114, 128);
  doc.text(periodStr, pageW / 2, sy, { align: 'center' }); sy += 10;

  // Summary cards — two columns layout
  const cardW   = (pageW - 36) / 2;
  const cardH   = 22;
  const cardGap = 6;
  const summaryItems = [
    { label: 'Total Patients',           value: fs.totalPatients.toLocaleString(),            color: [17, 24, 39]   as [number,number,number], bg: [243, 244, 246] as [number,number,number], border: [209, 213, 219] as [number,number,number] },
    { label: 'Total Tests Performed',    value: fs.totalTestsPerformed.toLocaleString(),       color: [17, 24, 39]   as [number,number,number], bg: [243, 244, 246] as [number,number,number], border: [209, 213, 219] as [number,number,number] },
    { label: 'Total Amount Charged',     value: `TZS ${fs.totalAmountCharged.toLocaleString()}`,  color: [17, 24, 39]   as [number,number,number], bg: [239, 246, 255] as [number,number,number], border: [191, 219, 254] as [number,number,number] },
    { label: 'Total Amount Paid',        value: `TZS ${fs.totalAmountPaid.toLocaleString()}`,     color: [4, 120, 87]   as [number,number,number], bg: [240, 253, 244] as [number,number,number], border: [187, 247, 208] as [number,number,number] },
    { label: 'Total Amount Pending',     value: `TZS ${fs.totalAmountPending.toLocaleString()}`,  color: fs.totalAmountPending > 0 ? [185, 28, 28] as [number,number,number] : [17, 24, 39] as [number,number,number], bg: fs.totalAmountPending > 0 ? [254, 242, 242] as [number,number,number] : [243, 244, 246] as [number,number,number], border: fs.totalAmountPending > 0 ? [254, 202, 202] as [number,number,number] : [209, 213, 219] as [number,number,number] },
    { label: 'Total Revenue Collected',  value: `TZS ${fs.totalRevenueCollected.toLocaleString()}`, color: [4, 120, 87] as [number,number,number], bg: [240, 253, 244] as [number,number,number], border: [187, 247, 208] as [number,number,number] },
  ];

  for (let i = 0; i < summaryItems.length; i++) {
    const col  = i % 2;
    const row  = Math.floor(i / 2);
    const cx   = 12 + col * (cardW + cardGap);
    const cy   = sy + row * (cardH + cardGap);
    const item = summaryItems[i];

    // Card background
    doc.setFillColor(...item.bg);
    doc.setDrawColor(...item.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, cy, cardW, cardH, 2, 2, 'FD');

    // Label
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(107, 114, 128);
    doc.text(item.label, cx + 5, cy + 7);

    // Value
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...item.color);
    doc.text(item.value, cx + 5, cy + 16);
  }

  sy += Math.ceil(summaryItems.length / 2) * (cardH + cardGap) + 6;

  // Formula note box
  doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.25);
  doc.roundedRect(12, sy, pageW - 24, 14, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(107, 114, 128);
  doc.text('Pending = Total Charged − Total Paid  ·  Revenue Collected = Sum of all paid amounts  ·  All amounts in TZS', pageW / 2, sy + 6, { align: 'center' });
  doc.text(`Generated by ${labName}  ·  ${new Date().toLocaleDateString('en-GB')}`, pageW / 2, sy + 11, { align: 'center' });

  // Footer
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(55, 65, 81);
  doc.text(labName, pageW / 2, pageH - 10, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setTextColor(13, 148, 136);
  doc.text(labMotto, pageW / 2, pageH - 6.5, { align: 'center' });
  doc.setTextColor(156, 163, 175); doc.setFontSize(6.5);
  doc.text(
    `Tel: ${labPhone}  ·  Email: ${labEmail}  ·  Financial Summary`,
    pageW / 2, pageH - 3, { align: 'center' },
  );

  const filename = `ILAKIZA_BulkReport_${periodStr.replace(/[^a-z0-9]/gi, '_')}.pdf`;
  return savePdf(doc, filename);
}

// ── PatientReportCard (React) ─────────────────────────────────────────────────

export function PatientReportCard({
  rec,
  techSignature,
  idx,
  total,
}: {
  rec: BulkPatientRecord;
  techSignature: string | null;
  idx: number;
  total: number;
}) {
  const p = rec.patient;
  const { settings: lab } = useLabSettings();
  const labName  = lab.lab_name;
  const labMotto = lab.motto;
  const labEmail = lab.email;
  const labPhone = lab.phone1;
  const logoUrl  = lab.logo;
  const techName = lab.branch_manager ?? LAB_CONFIG.technicianName;

  return (
    <div
      className="print-patient-page bg-white border border-border rounded p-5 space-y-4 text-[13px]"
      style={{
        fontFamily: 'Arial, sans-serif',
        color: '#111827',
        pageBreakAfter: idx < total - 1 ? 'always' : 'auto',
      }}
    >
      {/* Lab header */}
      <div className="flex items-start gap-4">
        <img
          src={logoUrl}
          alt={labName}
          className="w-16 h-16 rounded-full object-cover shrink-0 border-2"
          style={{ borderColor: '#0D9488' }}
        />
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-bold leading-tight uppercase" style={{ color: '#0D9488' }}>
            {labName}
          </h2>
          <p className="text-xs font-medium mt-0.5" style={{ color: '#374151' }}>{labMotto}</p>
          <p className="text-xs mt-0.5" style={{ color: '#6B7280' }}>Email: {labEmail}</p>
          <p className="text-xs" style={{ color: '#6B7280' }}>Tel: {labPhone}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs" style={{ color: '#6B7280' }}>Report No:</p>
          <p className="text-xs font-mono font-semibold tabular-nums" style={{ color: '#0D9488' }}>
            {p.patient_id}-{new Date().getFullYear()}
          </p>
          <p className="text-xs mt-1" style={{ color: '#9CA3AF' }}>{idx + 1} of {total}</p>
        </div>
      </div>

      <div style={{ borderTop: '2px solid #0D9488' }} />

      {/* Report title */}
      <div className="text-center py-1">
        <h3 className="text-sm font-bold uppercase tracking-widest" style={{ color: '#0D9488' }}>
          Laboratory Test Report
        </h3>
        <p className="text-xs" style={{ color: '#6B7280' }}>
          Date: {new Date().toLocaleDateString('en-GB', { dateStyle: 'long' })}
        </p>
      </div>

      {/* Patient info grid */}
      <div className="rounded p-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs"
        style={{ background: '#F3F4F6', border: '1px solid #E5E7EB' }}>
        {[
          ['Patient Name', p.full_name],
          ['Patient ID',   p.patient_id],
          ['Phone',        p.phone ?? '—'],
          ['Gender',       patientGenderBulk(rec)],
          ['Age',          patientAgeBulk(rec)],
          ['Date Tested',  new Date(rec.firstOrderedAt).toLocaleDateString('en-GB')],
        ].map(([label, val]) => (
          <div key={label} className="flex gap-2">
            <span style={{ color: '#6B7280', flexShrink: 0 }}>{label}:</span>
            <span className="font-semibold">{val}</span>
          </div>
        ))}
      </div>

      {/* Tests table */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <CheckCircle2 className="w-3.5 h-3.5" style={{ color: '#059669' }} />
          <h4 className="text-xs font-bold uppercase tracking-wide" style={{ color: '#059669' }}>
            Tests Requested ({rec.orders.length})
          </h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs" style={{ borderCollapse: 'collapse', minWidth: 480 }}>
            <thead>
              <tr style={{ background: '#0D9488', color: '#fff' }}>
                {['Test Name', 'Result', 'Unit', 'Reference Range'].map(h => (
                  <th key={h} className="text-left px-2.5 py-1.5 font-semibold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rec.orders.map((o, i) => (
                <tr key={o.id} style={{
                  background: i % 2 === 0 ? '#F9FAFB' : '#fff',
                  borderBottom: '1px solid #E5E7EB',
                }}>
                  <td className="px-2.5 py-1.5">
                    <p className="font-medium">{o.test_type?.name ?? '—'}</p>
                    {o.test_type?.category && (
                      <p style={{ color: '#9CA3AF', fontSize: 10 }}>{o.test_type.category}</p>
                    )}
                  </td>
                  <td className="px-2.5 py-1.5 font-bold tabular-nums"
                    style={{ color: o.status === 'completed' ? '#111827' : '#B45309' }}>
                    {o.status === 'completed' ? (o.result_value ?? '—') : 'Pending'}
                  </td>
                  <td className="px-2.5 py-1.5 tabular-nums" style={{ color: '#6B7280' }}>
                    {o.test_type?.unit ?? '—'}
                  </td>
                  <td className="px-2.5 py-1.5" style={{ color: '#6B7280' }}>
                    {o.test_type?.reference_range ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clinical notes */}
      {rec.orders.filter(o => o.result_notes && o.status === 'completed').length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: '#6B7280' }}>
            Clinical Notes
          </p>
          {rec.orders.filter(o => o.result_notes && o.status === 'completed').map(o => (
            <div key={o.id} className="rounded p-1.5"
              style={{ background: '#F3F4F6', border: '1px solid #E5E7EB' }}>
              <p className="text-xs font-medium">{o.test_type?.name}</p>
              <p className="text-xs" style={{ color: '#6B7280' }}>{o.result_notes}</p>
            </div>
          ))}
        </div>
      )}

      {/* Billing summary */}
      <div className="rounded p-3 text-xs"
        style={{ background: '#F0FDF4', border: '1px solid #BBF7D0' }}>
        <p className="font-bold text-[10px] uppercase tracking-wide mb-2" style={{ color: '#065F46' }}>
          Billing Summary
        </p>
        <div className="grid grid-cols-3 gap-2">
          {[
            ['Amount Charged', fmtMoneyBulk(rec.amountCharged)],
            ['Amount Paid',    fmtMoneyBulk(rec.amountPaid)],
            ['Balance',        fmtMoneyBulk(rec.balance)],
          ].map(([label, val]) => (
            <div key={label}>
              <p style={{ color: '#6B7280' }}>{label}</p>
              <p className="font-bold"
                style={{ color: label === 'Balance' && rec.balance > 0 ? '#DC2626' : '#111827' }}>
                {val}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Signature + Stamp */}
      <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: 12 }}>
        <div className="flex items-end justify-between gap-4">
          {/* Technician block */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 180 }}>
            <p className="text-xs font-semibold mb-2"
              style={{ color: '#374151', alignSelf: 'flex-start' }}>
              Authorized By:
            </p>
            <div style={{
              width: 150, height: 59,
              display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4,
            }}>
              {techSignature ? (
                <SignatureImage
                  src={techSignature}
                  style={{ width: 150, height: 59, objectFit: 'contain', display: 'block' }}
                />
              ) : (
                <div style={{
                  width: 150, height: 59,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: '1px dashed #D1D5DB', borderRadius: 6,
                }}>
                  <span style={{ fontSize: 9, color: '#9CA3AF', textAlign: 'center', lineHeight: 1.4 }}>
                    No signature uploaded
                  </span>
                </div>
              )}
            </div>
            <div style={{
              borderTop: '1.5px solid #374151', width: 200,
              paddingTop: 5, textAlign: 'center',
            }}>
              <p style={{ fontSize: 11, fontWeight: 700, color: '#111827', margin: 0 }}>
                {techName}
              </p>
              <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0' }}>
                {LAB_CONFIG.technicianTitle}
              </p>
              <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0' }}>
                {labName}
              </p>
              <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0', fontVariantNumeric: 'tabular-nums' }}>
                Date Reported: {new Date().toLocaleDateString('en-GB', {
                  day: '2-digit', month: '2-digit', year: 'numeric',
                })}
              </p>
            </div>
          </div>

          {/* Stamp */}
          <div className="shrink-0">
            <img
              src={LAB_CONFIG.stamp}
              alt="Official Laboratory Stamp"
              style={{ width: 110, height: 110, objectFit: 'contain', opacity: 0.85 }}
            />
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center text-[10px]"
        style={{ color: '#9CA3AF', borderTop: '1px solid #E5E7EB', paddingTop: 8 }}>
        <p className="font-medium" style={{ color: '#374151' }}>{labName}</p>
        <p style={{ color: '#0D9488', fontWeight: 600 }}>{labMotto}</p>
        <p>Tel: {labPhone} · Email: {labEmail}</p>
        <p className="mt-1 italic">
          This report is generated electronically and is valid without a physical signature.
        </p>
      </div>
    </div>
  );
}
