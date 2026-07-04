/**
 * Patient Financial Reports
 * - Individual: Patient Report, Receipt, Treatment History, Payment History
 * - Summary: Daily, Weekly, Monthly, Branch Revenue
 * - Scope: Single Patient | Selected Patients | All Patients
 * - Access: admin, branch_admin, receptionist
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import AccessDenied from '@/components/common/AccessDenied';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import {
  FileText, Printer, Download, Receipt, Stethoscope,
  CreditCard, Calendar, BarChart3, Building2, Users, AlertCircle,
  DollarSign,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { useLabSettings } from '@/contexts/LabSettingsContext';
import { canViewFinancials, canAccessBilling } from '@/lib/permissions';
import { usePatientFinancials } from '@/hooks/usePatientFinancials';
import type { PatientFinancialRow, RevenueRow, RevenueStats } from '@/hooks/usePatientFinancials';
import { useSignature } from '@/hooks/useSignature';
import { LAB_CONFIG } from '@/lib/labConfig';
import { removeSignatureBackground } from '@/lib/removeSignatureBackground';
import { supabase } from '@/db/supabase';

// ── helpers ────────────────────────────────────────────────────────────────
import {
  today as engineToday,
  currentWeekStart,
  currentMonthStart,
  currentMonthEnd,
} from '@/lib/financialEngine';

const fmt = (n: number) => `TZS ${Math.round(n).toLocaleString()}`;
// Use Tanzania-timezone helpers from financialEngine (UTC+3, no DST)
const today = engineToday;

function weekRange(): { from: string; to: string } {
  // Rolling 7 days (consistent with Dashboard weekly KPI)
  return { from: currentWeekStart(), to: engineToday() };
}

function monthRange(): { from: string; to: string } {
  return { from: currentMonthStart(), to: currentMonthEnd() };
}

function statusBadge(status: string) {
  const cls =
    status === 'Paid'    ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' :
    status === 'Partial' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' :
                           'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
  return <Badge className={`text-[10px] font-semibold px-1.5 py-0 ${cls}`}>{status}</Badge>;
}

// ── Printable: Patient Financial Report ───────────────────────────────────
function PrintPatientReport({
  patients, labName, date,
}: { patients: PatientFinancialRow[]; labName: string; date: string }) {
  return (
    <div className="print-area font-sans text-sm text-foreground">
      {patients.map((p, i) => (
        <div key={p.patientId} className={i > 0 ? 'page-break-before mt-8' : ''}>
          <div className="text-center mb-4">
            <p className="text-lg font-bold uppercase">{labName}</p>
            <p className="text-xs text-muted-foreground">Patient Financial Report — {date}</p>
          </div>
          <table className="w-full text-xs mb-2 border-collapse">
            <tbody>
              <tr><td className="font-semibold w-32 py-0.5">Patient Name:</td><td>{p.patientName}</td></tr>
              <tr><td className="font-semibold py-0.5">Patient ID:</td><td>{p.patientRef}</td></tr>
              <tr><td className="font-semibold py-0.5">Phone:</td><td>{p.phone ?? '—'}</td></tr>
            </tbody>
          </table>
          <table className="w-full border-collapse text-xs mt-3">
            <thead>
              <tr className="bg-muted">
                <th className="border px-2 py-1 text-left">Description</th>
                <th className="border px-2 py-1 text-right">Total Cost</th>
                <th className="border px-2 py-1 text-right">Amount Paid</th>
                <th className="border px-2 py-1 text-right">Balance</th>
                <th className="border px-2 py-1 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border px-2 py-1">All Services</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.totalCost)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.amountPaid)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.balance)}</td>
                <td className="border px-2 py-1 text-center">{p.paymentStatus}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="font-bold bg-muted/50">
                <td className="border px-2 py-1">TOTAL</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.totalCost)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.amountPaid)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.balance)}</td>
                <td className="border px-2 py-1 text-center">{p.paymentStatus}</td>
              </tr>
            </tfoot>
          </table>
          <p className="text-[10px] text-muted-foreground mt-4 text-center">Generated: {date}</p>
        </div>
      ))}
    </div>
  );
}

// ── Printable: Receipt ────────────────────────────────────────────────────
function PrintReceipt({
  patients, labName, date,
}: { patients: PatientFinancialRow[]; labName: string; date: string }) {
  return (
    <div className="print-area font-sans text-sm">
      {patients.map((p, i) => (
        <div key={p.patientId} className={i > 0 ? 'page-break-before mt-8' : ''}>
          <div className="text-center mb-3">
            <p className="text-base font-bold uppercase">{labName}</p>
            <p className="text-xs font-semibold uppercase tracking-wider">Official Receipt</p>
            <p className="text-[10px] text-muted-foreground">{date}</p>
          </div>
          <div className="border rounded p-3 text-xs space-y-1 mb-3">
            <p><span className="font-semibold">Received From:</span> {p.patientName}</p>
            <p><span className="font-semibold">Patient ID:</span> {p.patientRef}</p>
            <p><span className="font-semibold">Phone:</span> {p.phone ?? '—'}</p>
          </div>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-muted">
                <th className="border px-2 py-1 text-left">Item</th>
                <th className="border px-2 py-1 text-right">Total Cost</th>
                <th className="border px-2 py-1 text-right">Amount Paid</th>
                <th className="border px-2 py-1 text-right">Balance</th>
                <th className="border px-2 py-1 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border px-2 py-1">Medical Services</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.totalCost)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.amountPaid)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.balance)}</td>
                <td className="border px-2 py-1 text-center">{p.paymentStatus}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <td className="border px-2 py-1">TOTAL</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.totalCost)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.amountPaid)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(p.balance)}</td>
                <td className="border px-2 py-1 text-center">{p.paymentStatus}</td>
              </tr>
            </tfoot>
          </table>
          <div className="mt-6 flex justify-between text-[10px]">
            <div className="text-center">
              <div className="border-t border-foreground/40 w-28 mb-1" />
              <p>Cashier Signature</p>
            </div>
            <div className="text-center">
              <div className="border-t border-foreground/40 w-28 mb-1" />
              <p>Official Stamp</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Printable: Treatment History ──────────────────────────────────────────
interface TreatmentRecord {
  id: string; patient_name: string | null; service_type: string | null;
  diagnosis: string | null; total_cost: number; amount_paid: number;
  payment_date: string; payment_status: string | null;
}

function PrintTreatmentHistory({
  patients, treatments, labName, date,
}: {
  patients: PatientFinancialRow[];
  treatments: TreatmentRecord[];
  labName: string;
  date: string;
}) {
  return (
    <div className="print-area font-sans text-sm">
      {patients.map((p, i) => {
        const rows = treatments.filter(t => t.patient_name === p.patientName);
        const totalCost  = rows.reduce((s, r) => s + Number(r.total_cost  ?? 0), 0);
        const amountPaid = rows.reduce((s, r) => s + Number(r.amount_paid ?? 0), 0);
        const balance    = Math.max(0, totalCost - amountPaid);
        return (
          <div key={p.patientId} className={i > 0 ? 'page-break-before mt-8' : ''}>
            <div className="text-center mb-3">
              <p className="text-base font-bold uppercase">{labName}</p>
              <p className="text-xs font-semibold uppercase tracking-wider">Treatment History</p>
              <p className="text-[10px] text-muted-foreground">{date}</p>
            </div>
            <table className="w-full text-xs mb-3 border-collapse">
              <tbody>
                <tr><td className="font-semibold w-32 py-0.5">Patient:</td><td>{p.patientName}</td></tr>
                <tr><td className="font-semibold py-0.5">Patient ID:</td><td>{p.patientRef}</td></tr>
              </tbody>
            </table>
            {rows.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No treatment records found.</p>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-muted">
                    <th className="border px-2 py-1 text-left">Date</th>
                    <th className="border px-2 py-1 text-left">Service / Diagnosis</th>
                    <th className="border px-2 py-1 text-right">Total Cost</th>
                    <th className="border px-2 py-1 text-right">Paid</th>
                    <th className="border px-2 py-1 text-right">Balance</th>
                    <th className="border px-2 py-1 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => {
                    const cost = Number(r.total_cost ?? 0);
                    const paid = Number(r.amount_paid ?? 0);
                    const bal  = Math.max(0, cost - paid);
                    const st   = bal <= 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid';
                    return (
                      <tr key={r.id}>
                        <td className="border px-2 py-1 whitespace-nowrap">{r.payment_date}</td>
                        <td className="border px-2 py-1">{r.service_type ?? r.diagnosis ?? '—'}</td>
                        <td className="border px-2 py-1 text-right font-mono">{fmt(cost)}</td>
                        <td className="border px-2 py-1 text-right font-mono">{fmt(paid)}</td>
                        <td className="border px-2 py-1 text-right font-mono">{fmt(bal)}</td>
                        <td className="border px-2 py-1 text-center">{st}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-bold bg-muted/50">
                    <td colSpan={2} className="border px-2 py-1">TOTAL</td>
                    <td className="border px-2 py-1 text-right font-mono">{fmt(totalCost)}</td>
                    <td className="border px-2 py-1 text-right font-mono">{fmt(amountPaid)}</td>
                    <td className="border px-2 py-1 text-right font-mono">{fmt(balance)}</td>
                    <td className="border px-2 py-1 text-center">
                      {balance <= 0 ? 'Paid' : amountPaid > 0 ? 'Partial' : 'Unpaid'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Printable: Payment History ────────────────────────────────────────────
interface PaymentRecord {
  id: string; patient_name: string | null; description: string | null;
  service_type: string | null; amount: number; payment_date: string; payer_name: string | null;
}

function PrintPaymentHistory({
  patients, payments, labName, date,
}: {
  patients: PatientFinancialRow[];
  payments: PaymentRecord[];
  labName: string;
  date: string;
}) {
  return (
    <div className="print-area font-sans text-sm">
      {patients.map((p, i) => {
        const rows = payments.filter(r =>
          r.patient_name === p.patientName || r.payer_name === p.patientName
        );
        const totalPaid = rows.reduce((s, r) => s + Number(r.amount ?? 0), 0);
        return (
          <div key={p.patientId} className={i > 0 ? 'page-break-before mt-8' : ''}>
            <div className="text-center mb-3">
              <p className="text-base font-bold uppercase">{labName}</p>
              <p className="text-xs font-semibold uppercase tracking-wider">Payment History</p>
              <p className="text-[10px] text-muted-foreground">{date}</p>
            </div>
            <table className="w-full text-xs mb-3 border-collapse">
              <tbody>
                <tr><td className="font-semibold w-32 py-0.5">Patient:</td><td>{p.patientName}</td></tr>
                <tr><td className="font-semibold py-0.5">Patient ID:</td><td>{p.patientRef}</td></tr>
              </tbody>
            </table>
            {rows.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No payment records found.</p>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-muted">
                    <th className="border px-2 py-1 text-left">Date</th>
                    <th className="border px-2 py-1 text-left">Description</th>
                    <th className="border px-2 py-1 text-right">Amount Paid</th>
                    <th className="border px-2 py-1 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td className="border px-2 py-1 whitespace-nowrap">{r.payment_date}</td>
                      <td className="border px-2 py-1">{r.description ?? r.service_type ?? '—'}</td>
                      <td className="border px-2 py-1 text-right font-mono">{fmt(Number(r.amount ?? 0))}</td>
                      <td className="border px-2 py-1 text-center">Paid</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-bold bg-muted/50">
                    <td colSpan={2} className="border px-2 py-1">TOTAL PAID</td>
                    <td className="border px-2 py-1 text-right font-mono">{fmt(totalPaid)}</td>
                    <td className="border px-2 py-1 text-center">—</td>
                  </tr>
                </tfoot>
              </table>
            )}
            <div className="mt-2 text-xs">
              <p>Overall Balance: <span className="font-semibold">{fmt(p.balance)}</span></p>
              <p>Payment Status: <span className="font-semibold">{p.paymentStatus}</span></p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Interpretation helper ─────────────────────────────────────────────────
function interpretResult(value: string | null, refRange: string | null): string {
  if (!value || !refRange) return '—';
  const num = parseFloat(value);
  if (isNaN(num)) return '—';
  // Parse "low-high" e.g. "3.5-5.0" or "3.5 - 5.0"
  const match = refRange.replace(/\s/g, '').match(/^([<>]?\d+\.?\d*)[-–](\d+\.?\d*)$/);
  if (!match) return '—';
  const low  = parseFloat(match[1]);
  const high = parseFloat(match[2]);
  if (isNaN(low) || isNaN(high)) return '—';
  if (num < low  * 0.5 || num > high * 2) return 'Critical';
  if (num < low)  return 'Low';
  if (num > high) return 'High';
  return 'Normal';
}

// ── Printable: Lab Test Results Report ────────────────────────────────────
interface LabTestResult {
  id: string;
  patientId: string;
  patientName: string;
  patientRef: string;
  dob: string | null;
  phone: string | null;
  testName: string;
  resultValue: string | null;
  unit: string | null;
  referenceRange: string | null;
  interpretation: string;
  resultDate: string;
  branchName: string;
}

function PrintLabTestResults({
  results, labName, branchLabel, date, signatureUrl, stampUrl, technicianName,
}: {
  results: LabTestResult[];
  labName: string;
  branchLabel: string;
  date: string;
  signatureUrl: string | null;
  stampUrl: string | null;
  technicianName: string;
}) {
  // Group results by patient
  const byPatient: Record<string, LabTestResult[]> = {};
  results.forEach(r => {
    if (!byPatient[r.patientId]) byPatient[r.patientId] = [];
    byPatient[r.patientId].push(r);
  });
  const patients = Object.values(byPatient);

  if (patients.length === 0) {
    return (
      <div className="print-area font-sans text-sm text-center py-8">
        <p className="text-base font-bold uppercase">{labName}</p>
        <p className="text-xs text-muted-foreground mt-2">No completed test results found for the selected patient(s).</p>
      </div>
    );
  }

  const interpretColor = (v: string) =>
    v === 'Critical' ? '#dc2626' : v === 'High' ? '#d97706' : v === 'Low' ? '#2563eb' : '#16a34a';

  return (
    <div className="print-area font-sans text-sm">
      {patients.map((rows, i) => {
        const p = rows[0];
        return (
          <div key={p.patientId} className={i > 0 ? 'page-break-before mt-8' : ''}>
            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: '12px', borderBottom: '2px solid #0D9488', paddingBottom: '8px' }}>
              <p style={{ fontSize: '16px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{labName}</p>
              <p style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>{branchLabel}</p>
              <p style={{ fontSize: '13px', fontWeight: 600, marginTop: '4px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0D9488' }}>Laboratory Test Results Report</p>
              <p style={{ fontSize: '10px', color: '#6b7280', marginTop: '2px' }}>Report Date: {date}</p>
            </div>

            {/* Patient details */}
            <table style={{ width: '100%', fontSize: '11px', marginBottom: '12px', borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <td style={{ fontWeight: 600, width: '120px', paddingBottom: '3px' }}>Patient Name:</td>
                  <td style={{ paddingBottom: '3px' }}>{p.patientName}</td>
                  <td style={{ fontWeight: 600, width: '100px', paddingBottom: '3px' }}>Patient ID:</td>
                  <td style={{ paddingBottom: '3px', fontFamily: 'monospace' }}>{p.patientRef}</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600, paddingBottom: '3px' }}>Date of Birth:</td>
                  <td style={{ paddingBottom: '3px' }}>{p.dob ?? '—'}</td>
                  <td style={{ fontWeight: 600, paddingBottom: '3px' }}>Phone:</td>
                  <td style={{ paddingBottom: '3px' }}>{p.phone ?? '—'}</td>
                </tr>
              </tbody>
            </table>

            {/* Results table */}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
              <thead>
                <tr style={{ background: '#f0fdf9' }}>
                  <th style={{ border: '1px solid #d1d5db', padding: '5px 8px', textAlign: 'left' }}>#</th>
                  <th style={{ border: '1px solid #d1d5db', padding: '5px 8px', textAlign: 'left' }}>Test Name</th>
                  <th style={{ border: '1px solid #d1d5db', padding: '5px 8px', textAlign: 'left' }}>Result</th>
                  <th style={{ border: '1px solid #d1d5db', padding: '5px 8px', textAlign: 'left' }}>Unit</th>
                  <th style={{ border: '1px solid #d1d5db', padding: '5px 8px', textAlign: 'left' }}>Reference Range</th>
                  <th style={{ border: '1px solid #d1d5db', padding: '5px 8px', textAlign: 'center' }}>Interpretation</th>
                  <th style={{ border: '1px solid #d1d5db', padding: '5px 8px', textAlign: 'left' }}>Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={r.id} style={{ background: idx % 2 === 0 ? '#ffffff' : '#f9fafb' }}>
                    <td style={{ border: '1px solid #d1d5db', padding: '4px 8px' }}>{idx + 1}</td>
                    <td style={{ border: '1px solid #d1d5db', padding: '4px 8px', fontWeight: 500 }}>{r.testName}</td>
                    <td style={{ border: '1px solid #d1d5db', padding: '4px 8px', fontFamily: 'monospace', fontWeight: 600 }}>{r.resultValue ?? '—'}</td>
                    <td style={{ border: '1px solid #d1d5db', padding: '4px 8px', color: '#6b7280' }}>{r.unit ?? '—'}</td>
                    <td style={{ border: '1px solid #d1d5db', padding: '4px 8px', color: '#6b7280' }}>{r.referenceRange ?? '—'}</td>
                    <td style={{ border: '1px solid #d1d5db', padding: '4px 8px', textAlign: 'center', fontWeight: 600, color: interpretColor(r.interpretation) }}>
                      {r.interpretation}
                    </td>
                    <td style={{ border: '1px solid #d1d5db', padding: '4px 8px', whiteSpace: 'nowrap', color: '#6b7280' }}>{r.resultDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Signature + Stamp */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '32px', fontSize: '11px' }}>
              <div style={{ textAlign: 'center', width: '200px' }}>
                <p style={{ fontWeight: 600, marginBottom: '4px', textAlign: 'left', color: '#374151' }}>Authorized By:</p>
                {signatureUrl ? (
                  <img
                    src={signatureUrl}
                    alt="Technician Signature"
                    style={{ width: 150, height: 59, objectFit: 'contain', display: 'block', background: 'transparent' }}
                  />
                ) : (
                  <div style={{ width: 150, height: 59, border: '1.5px solid #f59e0b', borderRadius: '4px', background: '#fffbeb', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '4px' }}>
                    <span style={{ fontSize: '9px', color: '#b45309', textAlign: 'center', lineHeight: 1.4, padding: '2px 4px' }}>
                      ⚠ No active signature found.<br />Please upload one in Settings.
                    </span>
                  </div>
                )}
                <div style={{ borderTop: '1.5px solid #374151', width: 200, paddingTop: 5, textAlign: 'center', marginTop: 4 }}>
                  <p style={{ fontSize: 11, fontWeight: 700, color: '#111827', margin: 0 }}>{technicianName}</p>
                  <p style={{ fontSize: 10, color: '#6b7280', margin: '1px 0 0' }}>{LAB_CONFIG.technicianTitle}</p>
                  <p style={{ fontSize: 10, color: '#6b7280', margin: '1px 0 0' }}>{labName}</p>
                  <p style={{ fontSize: 10, color: '#6b7280', margin: '1px 0 0' }}>Date Reported: {date}</p>
                </div>
              </div>
              <div style={{ textAlign: 'center', flexShrink: 0 }}>
                {stampUrl ? (
                  <img
                    src={stampUrl}
                    alt="Official Laboratory Stamp"
                    style={{ width: 110, height: 110, objectFit: 'contain', opacity: 0.85 }}
                  />
                ) : (
                  <div style={{ width: 110, height: 110, border: '2px dashed #f59e0b', borderRadius: '4px', background: '#fffbeb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <p style={{ color: '#b45309', fontSize: '9px', textAlign: 'center', lineHeight: 1.4 }}>
                      ⚠ No stamp found.<br />Add stamp in Settings.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <p style={{ fontSize: '9px', color: '#9ca3af', textAlign: 'center', marginTop: '12px' }}>
              Generated: {date} — {labName}
            </p>
          </div>
        );
      })}
    </div>
  );
}

// ── Printable: Summary Revenue Report ────────────────────────────────────
function PrintSummaryReport({
  title, subtitle, rows, stats, labName,
}: {
  title: string; subtitle: string;
  rows: RevenueRow[]; stats: RevenueStats; labName: string;
}) {
  return (
    <div className="print-area font-sans text-sm">
      <div className="text-center mb-4">
        <p className="text-lg font-bold uppercase">{labName}</p>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-4 gap-2 mb-4 text-xs">
        {[
          { label: 'Total Transactions', value: stats.totalTransactions },
          { label: 'Total Cost',         value: fmt(stats.totalCost) },
          { label: 'Total Revenue',      value: fmt(stats.totalRevenue) },
          { label: 'Outstanding',        value: fmt(stats.totalOutstanding) },
        ].map(s => (
          <div key={s.label} className="border rounded p-2 text-center">
            <p className="font-bold text-sm">{s.value}</p>
            <p className="text-muted-foreground text-[10px]">{s.label}</p>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground italic text-center py-4">
          No transactions found for this period.
        </p>
      ) : (
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-muted">
              <th className="border px-2 py-1 text-left">Date</th>
              <th className="border px-2 py-1 text-left">Source</th>
              <th className="border px-2 py-1 text-left">Patient / Payer</th>
              <th className="border px-2 py-1 text-left">Description</th>
              <th className="border px-2 py-1 text-right">Total Cost</th>
              <th className="border px-2 py-1 text-right">Amount Paid</th>
              <th className="border px-2 py-1 text-right">Balance</th>
              <th className="border px-2 py-1 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.id} className={idx % 2 === 0 ? '' : 'bg-muted/30'}>
                <td className="border px-2 py-1 whitespace-nowrap">{r.date}</td>
                <td className="border px-2 py-1 whitespace-nowrap">{r.source}</td>
                <td className="border px-2 py-1">{r.patientName}</td>
                <td className="border px-2 py-1">{r.description}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(r.totalCost)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(r.amountPaid)}</td>
                <td className="border px-2 py-1 text-right font-mono">{fmt(r.balance)}</td>
                <td className="border px-2 py-1 text-center">{r.paymentStatus}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold bg-muted/50">
              <td colSpan={4} className="border px-2 py-1">TOTALS</td>
              <td className="border px-2 py-1 text-right font-mono">{fmt(stats.totalCost)}</td>
              <td className="border px-2 py-1 text-right font-mono">{fmt(stats.totalRevenue)}</td>
              <td className="border px-2 py-1 text-right font-mono">{fmt(stats.totalOutstanding)}</td>
              <td className="border px-2 py-1" />
            </tr>
          </tfoot>
        </table>
      )}
      <p className="text-[10px] text-muted-foreground mt-4 text-center">
        Generated: {today()}
      </p>
    </div>
  );
}

// ── Print helper ──────────────────────────────────────────────────────────
/** Copies innerHTML of a hidden div into a new print window */
function printZone(ref: React.RefObject<HTMLDivElement | null>, title: string) {
  const el = ref.current;
  if (!el) { toast.error('Nothing to print.'); return; }
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) { toast.error('Pop-up blocked — allow pop-ups and try again.'); return; }
  win.document.write(`
    <html><head><title>${title}</title>
    <style>
      body { font-family: sans-serif; font-size: 12px; color: #111; margin: 16px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #ccc; padding: 4px 8px; }
      th { background: #f3f4f6; font-weight: 600; }
      .page-break-before { page-break-before: always; }
      @media print { body { margin: 8px; } }
    </style>
    </head><body>${el.innerHTML}</body></html>
  `);
  win.document.close();
  win.focus();
  setTimeout(() => { win.print(); win.close(); }, 400);
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Page
// ═══════════════════════════════════════════════════════════════════════════
export default function PatientFinancialReportsPage() {
  const { profile }  = useAuth();
  const { branches, selectedBranchId, isAllBranches } = useBranch();
  const { settings: lab } = useLabSettings();
  const labName = lab?.lab_name ?? 'ILAKIZA HEALTH LAB';
  const { signature: techSignature } = useSignature();
  const signatureUrl = techSignature?.public_url ?? null;
  const stampUrl = LAB_CONFIG.stamp ?? null;
  const technicianName = lab?.branch_manager ?? LAB_CONFIG.technicianName;

  // Pre-process signature: remove paper/shadow background so print renders transparent PNG
  const [processedSignatureUrl, setProcessedSignatureUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!signatureUrl) { setProcessedSignatureUrl(null); return; }
    let cancelled = false;
    removeSignatureBackground(signatureUrl).then(url => {
      if (!cancelled) setProcessedSignatureUrl(url);
    });
    return () => { cancelled = true; };
  }, [signatureUrl]);

  // Access: admin, branch_admin, receptionist only
  const canAccess = canViewFinancials(profile?.role) || canAccessBilling(profile?.role);
  if (!canAccess) return <AccessDenied />;

  const branchLabel = isAllBranches
    ? 'All Branches'
    : (branches.find(b => b.id === selectedBranchId)?.name ?? 'Selected Branch');

  const {
    loading, error,
    patientRows, revenueRows, revenueStats,
    fetchPatients, fetchRevenue,
  } = usePatientFinancials();

  // ── Patient list for selector ──────────────────────────────────────────
  const [allPatients, setAllPatients] = useState<{ id: string; full_name: string; patient_id: string }[]>([]);
  const [scope, setScope] = useState<'single' | 'selected' | 'all'>('single');
  const [singlePatientId, setSinglePatientId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [patSearch, setPatSearch] = useState('');

  // ── Summary date range (for Branch Revenue) ───────────────────────────
  const [customFrom, setCustomFrom] = useState(today());
  const [customTo,   setCustomTo]   = useState(today());

  // ── Active report types ───────────────────────────────────────────────
  const [activeIndividual, setActiveIndividual] = useState<
    'patient' | 'receipt' | 'treatment' | 'payment' | 'lab' | null
  >(null);
  const [activeSummary, setActiveSummary] = useState<
    'daily' | 'weekly' | 'monthly' | 'branch' | null
  >(null);

  // ── Treatment + payment + lab results records ────────────────────────
  const [treatments, setTreatments] = useState<TreatmentRecord[]>([]);
  const [payments,   setPayments]   = useState<PaymentRecord[]>([]);
  const [labResults, setLabResults] = useState<LabTestResult[]>([]);

  // ── Print refs ────────────────────────────────────────────────────────
  const patientReportRef  = useRef<HTMLDivElement>(null);
  const receiptRef        = useRef<HTMLDivElement>(null);
  const treatHistRef      = useRef<HTMLDivElement>(null);
  const payHistRef        = useRef<HTMLDivElement>(null);
  const labResultsRef     = useRef<HTMLDivElement>(null);
  const summaryRef        = useRef<HTMLDivElement>(null);

  // ── Load patient list ─────────────────────────────────────────────────
  const loadPatientList = useCallback(async () => {
    let q = supabase.from('patients').select('id, full_name, patient_id').order('full_name');
    if (!isAllBranches && selectedBranchId) q = q.eq('branch_id', selectedBranchId);
    const { data } = await q;
    setAllPatients((data ?? []) as { id: string; full_name: string; patient_id: string }[]);
  }, [selectedBranchId, isAllBranches]);

  useEffect(() => { loadPatientList(); }, [loadPatientList]);

  // ── Compute active patient IDs for individual reports ─────────────────
  const getTargetIds = useCallback((): string[] => {
    if (scope === 'all')      return allPatients.map(p => p.id);
    if (scope === 'selected') return selectedIds;
    return singlePatientId ? [singlePatientId] : [];
  }, [scope, allPatients, selectedIds, singlePatientId]);

  // ── Load treatment + other_payments data for individual reports ────────
  const loadDetailRecords = useCallback(async (ids: string[]) => {
    const branchId = isAllBranches ? null : selectedBranchId;
    const applyBranch = <T,>(q: T) =>
      branchId
        ? (q as unknown as { eq: (k: string, v: string) => T }).eq('branch_id', branchId)
        : q;

    const [{ data: t }, { data: o }] = await Promise.all([
      applyBranch(
        supabase.from('treatment_payments')
          .select('id, patient_name, service_type, diagnosis, total_cost, amount_paid, payment_date, payment_status')
          .in('patient_id', ids)
      ),
      applyBranch(
        supabase.from('other_payments')
          .select('id, patient_id, payer_name, patient_name, description, service_type, amount, payment_date')
          .in('patient_id', ids)
      ),
    ]);
    setTreatments((t ?? []) as TreatmentRecord[]);
    setPayments((o ?? []) as PaymentRecord[]);
  }, [selectedBranchId, isAllBranches]);

  // ── Load lab test results for individual reports ───────────────────────
  const loadLabResults = useCallback(async (ids: string[]) => {
    const branchId = isAllBranches ? null : selectedBranchId;
    let q = supabase
      .from('test_orders')
      .select('id, patient_id, result_value, result_entered_at, ordered_at, branch_id, patient:patients(full_name, patient_id, date_of_birth, phone), test_type:test_types(name, unit, reference_range)')
      .in('patient_id', ids)
      .eq('status', 'completed')
      .not('result_value', 'is', null)
      .order('ordered_at', { ascending: false });
    if (branchId) q = q.eq('branch_id', branchId);
    const { data, error: qErr } = await q;
    if (qErr) { toast.error('Failed to load lab results.'); return; }

    const branchName = isAllBranches ? 'All Branches' : (branches.find(b => b.id === selectedBranchId)?.name ?? '');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: LabTestResult[] = (data ?? []).map((o: any) => {
      const pat = Array.isArray(o.patient) ? o.patient[0] : o.patient;
      const tt  = Array.isArray(o.test_type) ? o.test_type[0] : o.test_type;
      const refRange = tt?.reference_range ?? null;
      const interp = interpretResult(o.result_value, refRange);
      return {
        id:             o.id,
        patientId:      o.patient_id,
        patientName:    pat?.full_name ?? '—',
        patientRef:     pat?.patient_id ?? '—',
        dob:            pat?.date_of_birth ?? null,
        phone:          pat?.phone ?? null,
        testName:       tt?.name ?? '—',
        resultValue:    o.result_value,
        unit:           tt?.unit ?? null,
        referenceRange: refRange,
        interpretation: interp,
        resultDate:     (o.result_entered_at ?? o.ordered_at ?? '').slice(0, 10),
        branchName,
      };
    });
    setLabResults(rows);
  }, [selectedBranchId, isAllBranches, branches]);

  // ── Handle individual report generation ───────────────────────────────
  const handleIndividual = useCallback(async (type: typeof activeIndividual) => {
    const ids = getTargetIds();
    if (!ids.length) { toast.error('Please select a patient first.'); return; }
    setActiveIndividual(type);
    const branchId = isAllBranches ? null : selectedBranchId;
    if (type === 'lab') {
      await loadLabResults(ids);
    } else {
      await Promise.all([
        fetchPatients(branchId, ids),
        loadDetailRecords(ids),
      ]);
    }
  }, [getTargetIds, fetchPatients, loadDetailRecords, loadLabResults, selectedBranchId, isAllBranches]);

  // ── Handle summary report generation ─────────────────────────────────
  const handleSummary = useCallback(async (type: typeof activeSummary) => {
    setActiveSummary(type);
    const branchId = isAllBranches ? null : selectedBranchId;
    let from = today(), to = today();
    if (type === 'weekly')  { const r = weekRange();  from = r.from; to = r.to; }
    if (type === 'monthly') { const r = monthRange(); from = r.from; to = r.to; }
    if (type === 'branch')  { from = customFrom; to = customTo; }
    await fetchRevenue(branchId, from, to);
  }, [fetchRevenue, selectedBranchId, isAllBranches, customFrom, customTo]);

  // ── Filtered patient list for search ─────────────────────────────────
  const filteredPatients = patSearch.trim()
    ? allPatients.filter(p =>
        p.full_name.toLowerCase().includes(patSearch.toLowerCase()) ||
        p.patient_id.toLowerCase().includes(patSearch.toLowerCase())
      )
    : allPatients;

  // ── Resolved patients for print components ─────────────────────────────
  const printPatients = activeIndividual ? patientRows : [];

  // ── Summary labels ─────────────────────────────────────────────────────
  const summaryLabel = {
    daily:   { title: 'Daily Revenue Report',   subtitle: `Date: ${today()}` },
    weekly:  { title: 'Weekly Revenue Report',  subtitle: `Week: ${weekRange().from} — ${weekRange().to}` },
    monthly: { title: 'Monthly Revenue Report', subtitle: `Month: ${monthRange().from} — ${monthRange().to}` },
    branch:  { title: 'Branch Revenue Report',  subtitle: `Period: ${customFrom} — ${customTo} | Branch: ${branchLabel}` },
  };

  // ── Section card ─────────────────────────────────────────────────────
  const SectionCard = ({
    icon: Icon, title, children,
  }: { icon: React.ElementType; title: string; children: React.ReactNode }) => (
    <Card>
      <CardHeader className="pb-3 border-b">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="h-4 w-4 text-primary" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">{children}</CardContent>
    </Card>
  );

  return (
    <MainLayout>
      <div className="flex flex-col gap-6 p-4 md:p-6">
        <PageHeader
          title="Patient Financial Reports"
          subtitle="Generate, print and download individual and summary financial reports"
          icon={DollarSign}
        />

        {error && (
          <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-lg p-3">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {/* ── SCOPE + PATIENT SELECTOR ─────────────────────────────── */}
        <SectionCard icon={Users} title="Report Scope & Patient Selection">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Scope */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Printing Scope</Label>
              <Select value={scope} onValueChange={v => {
                setScope(v as typeof scope);
                setSelectedIds([]);
                setSinglePatientId('');
              }}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="single">Single Patient</SelectItem>
                  <SelectItem value="selected">Selected Patients</SelectItem>
                  <SelectItem value="all">All Patients</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Single patient selector */}
            {scope === 'single' && (
              <div className="space-y-1.5 md:col-span-2">
                <Label className="text-xs font-medium">Select Patient</Label>
                <Select value={singlePatientId} onValueChange={setSinglePatientId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Search and select patient…" />
                  </SelectTrigger>
                  <SelectContent>
                    <div className="px-2 py-1.5">
                      <Input
                        placeholder="Search patients…"
                        value={patSearch}
                        onChange={e => setPatSearch(e.target.value)}
                        className="h-7 text-xs"
                      />
                    </div>
                    {filteredPatients.slice(0, 50).map(p => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name} <span className="text-muted-foreground">({p.patient_id})</span>
                      </SelectItem>
                    ))}
                    {filteredPatients.length === 0 && (
                      <p className="text-xs text-muted-foreground px-3 py-2">No patients found.</p>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Multi-select patients */}
            {scope === 'selected' && (
              <div className="space-y-1.5 md:col-span-2">
                <Label className="text-xs font-medium">Select Patients</Label>
                <Input
                  placeholder="Search patients to filter list…"
                  value={patSearch}
                  onChange={e => setPatSearch(e.target.value)}
                  className="h-8 text-xs mb-2"
                />
                <div className="border rounded-md p-2 max-h-40 overflow-y-auto space-y-1">
                  {filteredPatients.slice(0, 100).map(p => (
                    <label key={p.id} className="flex items-center gap-2 cursor-pointer hover:bg-muted/50 rounded px-1 py-0.5">
                      <Checkbox
                        checked={selectedIds.includes(p.id)}
                        onCheckedChange={checked => {
                          setSelectedIds(prev =>
                            checked ? [...prev, p.id] : prev.filter(id => id !== p.id)
                          );
                        }}
                      />
                      <span className="text-xs">{p.full_name}</span>
                      <span className="text-[10px] text-muted-foreground">({p.patient_id})</span>
                    </label>
                  ))}
                  {filteredPatients.length === 0 && (
                    <p className="text-xs text-muted-foreground px-1">No patients found.</p>
                  )}
                </div>
                {selectedIds.length > 0 && (
                  <p className="text-xs text-muted-foreground">{selectedIds.length} patient(s) selected</p>
                )}
              </div>
            )}

            {scope === 'all' && (
              <div className="md:col-span-2 flex items-end">
                <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/40 rounded-md px-3 py-2">
                  <Users className="h-4 w-4 text-primary shrink-0" />
                  <span>All {allPatients.length} patient(s) in {branchLabel} will be included.</span>
                </div>
              </div>
            )}
          </div>
        </SectionCard>

        {/* ── INDIVIDUAL PATIENT REPORTS ────────────────────────────── */}
        <SectionCard icon={FileText} title="Individual Patient Reports">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            {/* Patient Report */}
            <div className="border rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <p className="text-sm font-semibold">Patient Report</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Full financial summary — all billing, treatment payments, and other payments.
              </p>
              <div className="flex gap-2 pt-1">
                <Button
                    size="sm" className="gap-1.5 h-8"
                    onClick={async () => { await handleIndividual('patient'); setTimeout(() => printZone(patientReportRef, 'Patient Report'), 300); }}
                    disabled={loading}
                  >
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
              </div>
              {activeIndividual === 'patient' && loading && (
                <div className="space-y-1 pt-1"><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-3/4" /></div>
              )}
            </div>

            {/* Receipt */}
            <div className="border rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-primary" />
                <p className="text-sm font-semibold">Receipt</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Official payment receipt showing total cost, amount paid, balance and status.
              </p>
              <div className="flex gap-2 pt-1">
                <Button
                    size="sm" className="gap-1.5 h-8"
                    onClick={async () => { await handleIndividual('receipt'); setTimeout(() => printZone(receiptRef, 'Receipt'), 300); }}
                    disabled={loading}
                  >
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
              </div>
            </div>

            {/* Treatment History */}
            <div className="border rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Stethoscope className="h-4 w-4 text-primary" />
                <p className="text-sm font-semibold">Treatment History</p>
              </div>
              <p className="text-xs text-muted-foreground">
                All treatment records with diagnosis, medicines, injections, and payment breakdown.
              </p>
              <div className="flex gap-2 pt-1">
                <Button
                    size="sm" className="gap-1.5 h-8"
                    onClick={async () => { await handleIndividual('treatment'); setTimeout(() => printZone(treatHistRef, 'Treatment History'), 300); }}
                    disabled={loading}
                  >
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
              </div>
            </div>

            {/* Payment History */}
            <div className="border rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary" />
                <p className="text-sm font-semibold">Payment History</p>
              </div>
              <p className="text-xs text-muted-foreground">
                All payments made by the patient with dates, amounts, and current balance.
              </p>
              <div className="flex gap-2 pt-1">
                <Button
                    size="sm" className="gap-1.5 h-8"
                    onClick={async () => { await handleIndividual('payment'); setTimeout(() => printZone(payHistRef, 'Payment History'), 300); }}
                    disabled={loading}
                  >
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
              </div>
            </div>

            {/* Lab Test Results Report */}
            <div className="border rounded-lg p-4 space-y-2 md:col-span-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <p className="text-sm font-semibold">Lab Test Results Report</p>
                <Badge variant="secondary" className="text-[10px] ml-auto">New</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                All completed laboratory test results with reference ranges, interpretation (Normal / High / Low / Critical), authorized signature, and laboratory stamp.
              </p>
              <div className="flex gap-2 pt-1">
                <Button
                  size="sm" className="gap-1.5 h-8"
                  onClick={async () => { await handleIndividual('lab'); setTimeout(() => printZone(labResultsRef, 'Lab Test Results Report'), 300); }}
                  disabled={loading}
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
                <Button
                  size="sm" variant="outline" className="gap-1.5 h-8"
                  onClick={() => handleIndividual('lab')}
                  disabled={loading}
                >
                  <Download className="h-3.5 w-3.5" /> Load Preview
                </Button>
              </div>
              {activeIndividual === 'lab' && loading && (
                <div className="space-y-1 pt-1">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              )}
              {activeIndividual === 'lab' && !loading && labResults.length > 0 && (
                <div className="mt-2 overflow-x-auto rounded border">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/30 border-b">
                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Patient</th>
                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Test Name</th>
                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Result</th>
                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Unit</th>
                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Ref Range</th>
                        <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Interpretation</th>
                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labResults.slice(0, 20).map((r, i) => (
                        <tr key={r.id} className={`border-b ${i % 2 === 0 ? '' : 'bg-muted/20'}`}>
                          <td className="px-3 py-2 font-medium whitespace-nowrap">{r.patientName}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{r.testName}</td>
                          <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">{r.resultValue ?? '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{r.unit ?? '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{r.referenceRange ?? '—'}</td>
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            <span className={
                              r.interpretation === 'Critical' ? 'text-destructive font-bold' :
                              r.interpretation === 'High'     ? 'text-amber-600 font-semibold' :
                              r.interpretation === 'Low'      ? 'text-blue-600 font-semibold' :
                              r.interpretation === 'Normal'   ? 'text-green-600 font-semibold' :
                              'text-muted-foreground'
                            }>
                              {r.interpretation}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{r.resultDate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {labResults.length > 20 && (
                    <p className="text-[10px] text-muted-foreground px-3 py-2">
                      Showing first 20 of {labResults.length} results. All results will be included when printing.
                    </p>
                  )}
                </div>
              )}
              {activeIndividual === 'lab' && !loading && labResults.length === 0 && (
                <p className="text-xs text-muted-foreground italic pt-1">No completed test results found for the selected patient(s).</p>
              )}
            </div>

          </div>

          {/* Preview table for individual reports */}
          {patientRows.length > 0 && activeIndividual && (
            <div className="mt-4 border rounded-lg overflow-hidden">
              <div className="bg-muted/40 px-4 py-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide">
                  Preview — {activeIndividual === 'patient' ? 'Patient Report' :
                              activeIndividual === 'receipt' ? 'Receipt' :
                              activeIndividual === 'treatment' ? 'Treatment History' :
                              activeIndividual === 'payment' ? 'Payment History' : 'Lab Test Results'}
                </p>
                <Badge variant="outline" className="text-[10px]">{patientRows.length} patient(s)</Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-muted/30 border-b">
                      <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Patient</th>
                      <th className="px-3 py-2 text-left font-medium whitespace-nowrap">ID</th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Total Cost</th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Amount Paid</th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Balance</th>
                      <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {patientRows.map((p, i) => (
                      <tr key={p.patientId} className={`border-b ${i % 2 === 0 ? '' : 'bg-muted/20'}`}>
                        <td className="px-3 py-2 font-medium whitespace-nowrap">{p.patientName}</td>
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap font-mono">{p.patientRef}</td>
                        <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{fmt(p.totalCost)}</td>
                        <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{fmt(p.amountPaid)}</td>
                        <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{fmt(p.balance)}</td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">{statusBadge(p.paymentStatus)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-muted/40 font-semibold border-t-2">
                      <td colSpan={2} className="px-3 py-2 text-xs uppercase">Total</td>
                      <td className="px-3 py-2 text-right font-mono text-xs">
                        {fmt(patientRows.reduce((s, r) => s + r.totalCost,   0))}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs">
                        {fmt(patientRows.reduce((s, r) => s + r.amountPaid,  0))}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs">
                        {fmt(patientRows.reduce((s, r) => s + r.balance,     0))}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </SectionCard>

        {/* ── SUMMARY REPORTS ──────────────────────────────────────────── */}
        <SectionCard icon={BarChart3} title="Summary Revenue Reports">
          {/* Branch Revenue custom date range */}
          <div className="flex flex-wrap gap-3 mb-4 items-end">
            <div className="space-y-1">
              <Label className="text-xs font-medium">Custom From (Branch Revenue)</Label>
              <Input
                type="date" value={customFrom}
                onChange={e => setCustomFrom(e.target.value)}
                className="h-8 text-xs w-36"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">To</Label>
              <Input
                type="date" value={customTo}
                onChange={e => setCustomTo(e.target.value)}
                className="h-8 text-xs w-36"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { type: 'daily'   as const, icon: Calendar,  title: 'Daily Revenue Report',   desc: `Today — ${today()}` },
              { type: 'weekly'  as const, icon: Calendar,  title: 'Weekly Revenue Report',  desc: `${weekRange().from} — ${weekRange().to}` },
              { type: 'monthly' as const, icon: BarChart3, title: 'Monthly Revenue Report', desc: `${monthRange().from} — ${monthRange().to}` },
              { type: 'branch'  as const, icon: Building2, title: 'Branch Revenue Report',  desc: `${customFrom} — ${customTo} | ${branchLabel}` },
            ].map(({ type, icon: Icon, title, desc }) => (
              <div key={type} className="border rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-primary" />
                  <p className="text-sm font-semibold">{title}</p>
                </div>
                <p className="text-xs text-muted-foreground">{desc}</p>
                <div className="flex gap-2 pt-1">
                  <Button
                      size="sm" className="gap-1.5 h-8"
                      onClick={async () => { await handleSummary(type); setTimeout(() => printZone(summaryRef, title), 300); }}
                      disabled={loading}
                    >
                      <Printer className="h-3.5 w-3.5" /> Print
                    </Button>
                    <Button
                      size="sm" variant="outline" className="gap-1.5 h-8"
                      onClick={() => handleSummary(type)}
                      disabled={loading}
                    >
                    <Download className="h-3.5 w-3.5" /> Load
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Summary stats preview */}
          {activeSummary && revenueRows.length >= 0 && !loading && (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Transactions',    value: revenueStats.totalTransactions, mono: false },
                  { label: 'Total Cost',       value: fmt(revenueStats.totalCost),      mono: true  },
                  { label: 'Total Revenue',    value: fmt(revenueStats.totalRevenue),   mono: true  },
                  { label: 'Outstanding',      value: fmt(revenueStats.totalOutstanding), mono: true },
                ].map(s => (
                  <div key={s.label} className="bg-muted/40 rounded-lg px-3 py-2 text-center">
                    <p className={`text-sm font-bold ${s.mono ? 'font-mono tabular-nums' : ''}`}>{s.value}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">{s.label}</p>
                  </div>
                ))}
              </div>

              {revenueRows.length === 0 ? (
                <div className="text-center py-6 text-sm text-muted-foreground">
                  No transactions found for the selected period.
                </div>
              ) : (
                <div className="border rounded-lg overflow-hidden">
                  <div className="bg-muted/40 px-4 py-2 flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide">
                      {activeSummary ? summaryLabel[activeSummary].title : 'Revenue Report'}
                    </p>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">{revenueRows.length} rows</Badge>
                      <Button
                        size="sm" variant="ghost" className="gap-1 h-7 text-xs"
                        onClick={() => printZone(summaryRef, activeSummary ? summaryLabel[activeSummary].title : 'Revenue Report')}
                      >
                        <Printer className="h-3 w-3" /> Print
                      </Button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/30 border-b">
                          {['Date','Source','Patient / Payer','Description','Total Cost','Amount Paid','Balance','Status'].map(h => (
                            <th key={h} className="px-3 py-2 text-left font-medium whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {revenueRows.slice(0, 200).map((r, i) => (
                          <tr key={r.id} className={`border-b ${i % 2 === 0 ? '' : 'bg-muted/20'}`}>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">{r.date}</td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Badge variant="outline" className="text-[10px] font-normal">{r.source}</Badge>
                            </td>
                            <td className="px-3 py-2">{r.patientName}</td>
                            <td className="px-3 py-2 max-w-[200px] truncate">{r.description}</td>
                            <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{fmt(r.totalCost)}</td>
                            <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{fmt(r.amountPaid)}</td>
                            <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{fmt(r.balance)}</td>
                            <td className="px-3 py-2 text-center whitespace-nowrap">{statusBadge(r.paymentStatus)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-muted/40 font-semibold border-t-2">
                          <td colSpan={4} className="px-3 py-2 text-xs uppercase">Totals</td>
                          <td className="px-3 py-2 text-right font-mono text-xs">{fmt(revenueStats.totalCost)}</td>
                          <td className="px-3 py-2 text-right font-mono text-xs">{fmt(revenueStats.totalRevenue)}</td>
                          <td className="px-3 py-2 text-right font-mono text-xs">{fmt(revenueStats.totalOutstanding)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {loading && (
            <div className="mt-4 space-y-2">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-5/6" />
              <Skeleton className="h-6 w-4/6" />
            </div>
          )}
        </SectionCard>
      </div>

      {/* ── HIDDEN PRINT ZONES ────────────────────────────────────────── */}
      <div className="hidden">
        <div ref={patientReportRef}>
          <PrintPatientReport patients={printPatients} labName={labName} date={today()} />
        </div>
        <div ref={receiptRef}>
          <PrintReceipt patients={printPatients} labName={labName} date={today()} />
        </div>
        <div ref={treatHistRef}>
          <PrintTreatmentHistory
            patients={printPatients} treatments={treatments}
            labName={labName} date={today()}
          />
        </div>
        <div ref={payHistRef}>
          <PrintPaymentHistory
            patients={printPatients} payments={payments}
            labName={labName} date={today()}
          />
        </div>
        <div ref={labResultsRef}>
          <PrintLabTestResults
            results={labResults}
            labName={labName}
            branchLabel={branchLabel}
            date={today()}
            signatureUrl={processedSignatureUrl}
            stampUrl={stampUrl}
            technicianName={technicianName}
          />
        </div>
        <div ref={summaryRef}>
          {activeSummary && (
            <PrintSummaryReport
              title={summaryLabel[activeSummary].title}
              subtitle={summaryLabel[activeSummary].subtitle}
              rows={revenueRows}
              stats={revenueStats}
              labName={labName}
            />
          )}
        </div>
      </div>
    </MainLayout>
  );
}
