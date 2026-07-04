/**
 * TreatmentPaymentForm — Simplified Treatment & Payment dialog.
 * Sections: Patient Info → Medicine Dispensing → Injection Dispensing → Payment Summary
 *
 * v10 — Simplified UI:
 *   - Removed: Patient Treatment Information (service type, diagnosis, treatment given, clinical notes)
 *   - Patient Info: name, gender, age, address, phone — auto-fill from existing patient
 *   - Medicine: name, strength, quantity, dose, frequency, duration, instructions (+ inventory dropdown)
 *   - Injection: name, dose, route, frequency, total prescribed, start date → auto MAR schedule
 *   - Save: atomic RPC (treatment + inventory deduction) + injection MAR dose rows in one flow
 */
import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '@/db/supabase';
import { useStockCheck } from '@/hooks/useStockCheck';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import {
  User, Stethoscope, Pill, Syringe,
  CreditCard, Search, CheckCircle, AlertCircle, Clock, Plus, Trash2, Phone, UserPlus,
  PackageX, ChevronDown, Calendar,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { useBranch } from '@/contexts/BranchContext';
import type {
  Patient, TreatmentPayment, TreatmentMedicine, PatientInjection,
  PaymentStatus, MedicineFrequency, InjectionRoute, InjectionFrequency,
} from '@/types/types';
import {
  INJECTION_FREQ_DOSES_PER_DAY, INJECTION_FREQ_INTERVAL_HOURS,
  calcDoseScheduledAt, toDateStr, toTimeStr,
} from '@/types/types';

// ── Inventory medicine ────────────────────────────────────────────────────────
interface InventoryMedicine {
  id: string;
  name: string;
  current_stock: number;
  unit: string;
  branch_id: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing?: TreatmentPayment | null;
  onSaved: () => void;
}

const FREQUENCIES: MedicineFrequency[]      = ['OD', 'BD', 'TDS', 'QID', 'Weekly', 'Monthly'];
// const ROUTES: MedicineRoute[] = ['Oral', 'IV', 'IM', 'SC', 'Topical']; // reserved for future use
const INJ_ROUTES: InjectionRoute[]          = ['IV', 'IM', 'SC', 'ID', 'Oral'];
const INJ_FREQUENCIES: InjectionFrequency[] = ['OD', 'BD', 'TDS', 'QID', 'Weekly', 'Monthly'];
const GENDERS = ['Male', 'Female', 'Other'] as const;
const AGE_UNITS = ['Years', 'Months', 'Days'] as const;

// ── Extended medicine row with stock + new fields ─────────────────────────────
interface TreatmentMedicineWithStock extends TreatmentMedicine {
  strength?:      string;
  instructions?:  string;
  item_id?:       string;
  availableStock?: number;
  stockUnit?:     string;
}

/** Auto-calculate total doses from frequency × days */
function calcTotalDoses(freq: InjectionFrequency | '', days: number | ''): number {
  if (!freq || !days) return 0;
  const perDay = INJECTION_FREQ_DOSES_PER_DAY[freq] ?? 1;
  return Math.max(1, Math.round(perDay * Number(days)));
}

const EMPTY_CORE = () => ({
  payment_date: new Date().toISOString().split('T')[0],
  patient_phone: '',
  total_cost:    '',
  amount_paid:   '',
  notes:         '',
});

const EMPTY_MED = (): TreatmentMedicineWithStock => ({
  medicine_name: '', quantity: 1, dose_per_time: '', strength: '',
  frequency: '', duration_days: '', total_doses: '', route: '',
  instructions: '', item_id: undefined, availableStock: undefined, stockUnit: undefined,
});

const EMPTY_INJ = (): PatientInjection => ({
  injection_name: '', strength: '', route: '', frequency: '',
  total_treatment_days: '', total_prescribed: 0,
  injections_given: 0, next_injection_date: '', next_dose_time: '',
  first_dose_date: '', first_dose_time: '08:00',
  completed: false, patient_name: '',
});

/** Build dose rows with pre-computed schedules when first_dose is known */
function buildDoseRows(
  injId: string,
  totalPrescribed: number,
  frequency: InjectionFrequency | '' | undefined,
  firstDoseDatetime: string | null | undefined,
  branchId: string | null,
) {
  return Array.from({ length: totalPrescribed }, (_, n) => {
    const doseNum = n + 1;
    let scheduledDate: string | null = null;
    let scheduledTime: string | null = null;
    let scheduledDatetime: string | null = null;
    if (firstDoseDatetime && frequency && INJECTION_FREQ_INTERVAL_HOURS[frequency as InjectionFrequency]) {
      const dt = calcDoseScheduledAt(firstDoseDatetime, frequency as InjectionFrequency, doseNum);
      scheduledDate = toDateStr(dt);
      scheduledTime = toTimeStr(dt);
      scheduledDatetime = dt.toISOString();
    }
    return {
      patient_injection_id: injId,
      dose_number: doseNum,
      completed: false,
      branch_id: branchId,
      scheduled_date: scheduledDate,
      scheduled_time: scheduledTime,
      scheduled_datetime: scheduledDatetime,
    };
  });
}

/** Build injection row payload (shared between create + update) */
function buildInjPayload(
  inj: PatientInjection,
  extra: { treatment_payment_id: string; patient_id: string | null; patient_name: string; patient_phone: string | null; branch_id: string | null; created_by?: string | null },
) {
  const freq = inj.frequency as InjectionFrequency | '';
  const firstDatetime =
    inj.first_dose_date && inj.first_dose_time
      ? new Date(`${inj.first_dose_date}T${inj.first_dose_time}:00`).toISOString()
      : null;

  // Auto-derive next_injection_date/time from scheduled dose 2 (if first dose known)
  let nextDate = inj.next_injection_date || null;
  let nextTime = inj.next_dose_time || null;
  if (firstDatetime && freq && Number(inj.total_prescribed) > 1) {
    const d2 = calcDoseScheduledAt(firstDatetime, freq as InjectionFrequency, 2);
    nextDate = toDateStr(d2);
    nextTime = toTimeStr(d2);
  }

  return {
    injection_name:       inj.injection_name,
    strength:             inj.strength   || null,
    route:                inj.route      || null,
    frequency:            freq           || null,
    total_treatment_days: Number(inj.total_treatment_days) || null,
    total_prescribed:     Number(inj.total_prescribed) || 1,
    injections_given:     Number(inj.injections_given) || 0,
    next_injection_date:  nextDate,
    next_dose_time:       nextTime,
    first_dose_date:      inj.first_dose_date || null,
    first_dose_time:      inj.first_dose_time || null,
    first_dose_datetime:  firstDatetime,
    patient_name:         extra.patient_name,
    patient_phone:        extra.patient_phone,
    treatment_payment_id: extra.treatment_payment_id,
    patient_id:           extra.patient_id,
    branch_id:            extra.branch_id,
    completed:            Number(inj.total_prescribed) - Number(inj.injections_given) <= 0,
    notes:                inj.notes || null,
    ...(extra.created_by !== undefined ? { created_by: extra.created_by } : {}),
  };
}

function deriveStatus(totalCost: number, amountPaid: number): PaymentStatus {
  if (totalCost <= 0) return 'no_debt';
  if (amountPaid >= totalCost) return 'fully_paid';
  return 'partial_payment';
}

const STATUS_META: Record<PaymentStatus, { label: string; icon: React.ReactNode; cls: string }> = {
  fully_paid:      { label: 'Fully Paid',      icon: <CheckCircle className="h-3.5 w-3.5" />, cls: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
  partial_payment: { label: 'Partial Payment', icon: <Clock       className="h-3.5 w-3.5" />, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  no_debt:         { label: 'No Debt',         icon: <CheckCircle className="h-3.5 w-3.5" />, cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
};


export default function TreatmentPaymentForm({ open, onOpenChange, editing, onSaved }: Props) {
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { notifyPaymentSaved } = useFinancialRefresh();
  const { checkStock, deductStock } = useStockCheck();

  const [form, setForm]             = useState(EMPTY_CORE());
  const [medicines, setMedicines]   = useState<TreatmentMedicineWithStock[]>([EMPTY_MED()]);
  const [injections, setInjections] = useState<PatientInjection[]>([]);
  const [saving, setSaving]         = useState(false);

  const [selectedPat, setSelectedPat] = useState<Patient | null>(null);
  const [patSearch, setPatSearch]     = useState('');
  const [patients, setPatients]       = useState<Patient[]>([]);
  const [patLoading, setPatLoading]   = useState(false);

  const [walkInMode, setWalkInMode]         = useState(false);
  const [walkInName, setWalkInName]         = useState('');
  const [walkInGender, setWalkInGender]     = useState('');
  const [walkInAge, setWalkInAge]           = useState('');
  const [walkInAgeUnit, setWalkInAgeUnit]   = useState<'Years'|'Months'|'Days'>('Years');
  const [walkInAddress, setWalkInAddress]   = useState('');
  const [walkInPhone, setWalkInPhone]       = useState('');

  const [invMedicines, setInvMedicines]         = useState<InventoryMedicine[]>([]);
  const [medDropdownOpen, setMedDropdownOpen]   = useState<number | null>(null);
  const [medSearchQuery, setMedSearchQuery]     = useState<Record<number, string>>({});
  const medDropdownRef = useRef<HTMLDivElement | null>(null);

  const totalCost  = parseFloat(form.total_cost)  || 0;
  const amountPaid = parseFloat(form.amount_paid) || 0;
  const balance    = Math.max(0, totalCost - amountPaid);
  const status     = deriveStatus(totalCost, amountPaid);
  const statusMeta = STATUS_META[status];

  const loadInvMedicines = useCallback(async () => {
    let q = supabase.from('inventory_items')
      .select('id, name, current_stock, unit, branch_id')
      .eq('category', 'medicines').order('name');
    if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
    const { data } = await q;
    setInvMedicines(Array.isArray(data) ? (data as InventoryMedicine[]) : []);
  }, [selectedBranchId]);

  const resetForm = useCallback(() => {
    setForm(EMPTY_CORE()); setMedicines([EMPTY_MED()]); setInjections([]);
    setSelectedPat(null); setPatSearch('');
    setWalkInMode(false); setWalkInName(''); setWalkInGender('');
    setWalkInAge(''); setWalkInAgeUnit('Years'); setWalkInAddress(''); setWalkInPhone('');
    setMedDropdownOpen(null); setMedSearchQuery({});
  }, []);

  useEffect(() => {
    if (!open) return;
    loadInvMedicines();
    if (editing) {
      setForm({
        payment_date:  editing.payment_date,
        patient_phone: editing.patient_phone ?? '',
        total_cost:    String(editing.total_cost),
        amount_paid:   String(editing.amount_paid),
        notes:         editing.notes ?? '',
      });
      // Set a minimal stub first so the patient name is visible immediately
      setSelectedPat({ id: editing.patient_id ?? '', full_name: editing.patient_name, patient_id: editing.patient_ref_id ?? '' } as Patient);

      // Fetch the full patient record to populate editable demographic fields.
      // Using Promise.all so meds/injs load in parallel with the patient fetch.
      Promise.all([
        supabase.from('treatment_medicines').select('*').eq('treatment_payment_id', editing.id),
        supabase.from('patient_injections').select('*').eq('treatment_payment_id', editing.id),
        editing.patient_id
          ? supabase.from('patients')
              .select('id, patient_id, full_name, phone, address, gender, age_value, age_unit')
              .eq('id', editing.patient_id)
              .single()
          : Promise.resolve({ data: null }),
      ]).then(([{ data: meds }, { data: injs }, { data: pt }]) => {
        setMedicines(Array.isArray(meds) && meds.length ? (meds as TreatmentMedicineWithStock[]) : [EMPTY_MED()]);
        setInjections(Array.isArray(injs) ? (injs as PatientInjection[]) : []);
        if (pt) {
          // Upgrade the stub to the real patient record
          setSelectedPat(pt as Patient);
          // Populate editable demographic fields from DB — staff can override before saving
          const p = pt as Patient;
          setWalkInGender(p.gender ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1) : '');
          setWalkInAge(p.age_value != null ? String(p.age_value) : '');
          setWalkInAgeUnit((p.age_unit as 'Years'|'Months'|'Days') || 'Years');
          setWalkInAddress(p.address ?? '');
        }
      });
    } else {
      resetForm();
    }
  }, [editing, open, loadInvMedicines, resetForm]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (medDropdownRef.current && !medDropdownRef.current.contains(e.target as Node))
        setMedDropdownOpen(null);
    }
    if (medDropdownOpen !== null) {
      document.addEventListener('mousedown', handleClick);
      return () => document.removeEventListener('mousedown', handleClick);
    }
  }, [medDropdownOpen]);

  const searchPatients = useCallback(async (q: string) => {
    if (!q.trim()) { setPatients([]); return; }
    setPatLoading(true);
    try {
      let query = supabase.from('patients')
        .select('id, patient_id, full_name, phone, address, gender, age_value, age_unit')
        .or(`full_name.ilike.%${q}%,patient_id.ilike.%${q}%,phone.ilike.%${q}%`)
        .limit(10);
      if (selectedBranchId) query = query.eq('branch_id', selectedBranchId);
      const { data } = await query;
      setPatients(Array.isArray(data) ? (data as Patient[]) : []);
    } finally { setPatLoading(false); }
  }, [selectedBranchId]);

  useEffect(() => {
    const t = setTimeout(() => searchPatients(patSearch), 300);
    return () => clearTimeout(t);
  }, [patSearch, searchPatients]);

  const handleSelectPatient = (p: Patient) => {
    setSelectedPat(p); setPatSearch(''); setPatients([]);
    // Auto-fill editable demographic fields from the patient record.
    // Staff can still override any of these before saving.
    if (p.phone)    setForm(prev => ({ ...prev, patient_phone: p.phone ?? '' }));
    if (p.gender)   setWalkInGender(p.gender.charAt(0).toUpperCase() + p.gender.slice(1));
    if (p.age_value != null) {
      setWalkInAge(String(p.age_value));
      setWalkInAgeUnit((p.age_unit as 'Years'|'Months'|'Days') || 'Years');
    }
    if (p.address)  setWalkInAddress(p.address);
  };

  const fCore = (key: keyof ReturnType<typeof EMPTY_CORE>) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm(prev => ({ ...prev, [key]: e.target.value }));

  const setMed = (i: number, key: keyof TreatmentMedicineWithStock, val: string | number | undefined) =>
    setMedicines(prev => prev.map((m, idx) => idx === i ? { ...m, [key]: val } : m));

  const selectInvMedicine = (i: number, item: InventoryMedicine) => {
    setMedicines(prev => prev.map((m, idx) => idx !== i ? m : {
      ...m, medicine_name: item.name, item_id: item.id,
      availableStock: item.current_stock, stockUnit: item.unit,
    }));
    setMedDropdownOpen(null);
    setMedSearchQuery(prev => ({ ...prev, [i]: '' }));
  };

  const addMed    = () => setMedicines(prev => [...prev, EMPTY_MED()]);
  const removeMed = (i: number) => {
    setMedicines(prev => prev.filter((_, idx) => idx !== i));
    setMedSearchQuery(prev => { const n = { ...prev }; delete n[i]; return n; });
  };

  const setInj = (i: number, key: keyof PatientInjection, val: string | number | boolean) =>
    setInjections(prev => prev.map((inj, idx) => {
      if (idx !== i) return inj;
      const updated = { ...inj, [key]: val };
      if (key === 'frequency' || key === 'total_treatment_days') {
        const freq = (key === 'frequency' ? val : inj.frequency) as InjectionFrequency | '';
        const days = (key === 'total_treatment_days' ? val : inj.total_treatment_days) as number | '';
        updated.total_prescribed = calcTotalDoses(freq, days);
      }
      return updated;
    }));

  const addInj    = () => setInjections(prev => [...prev, EMPTY_INJ()]);
  const removeInj = (i: number) => setInjections(prev => prev.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    const hasPatient = walkInMode ? walkInName.trim() : (selectedPat || editing);
    if (!hasPatient) { toast.error('Please select a patient or enter walk-in details'); return; }
    if (walkInMode && !walkInName.trim()) { toast.error('Walk-in patient name is required'); return; }
    if (totalCost <= 0)        { toast.error('Total cost must be greater than 0'); return; }
    if (amountPaid < 0)         { toast.error('Amount paid cannot be negative'); return; }
    if (amountPaid > totalCost) { toast.error('Amount paid cannot exceed total cost'); return; }

    const validMeds = medicines.filter(m => m.medicine_name.trim());

    if (!editing) {
      for (const med of validMeds) {
        const qty = Number(med.quantity) || 1;
        if (med.item_id && med.availableStock !== undefined) {
          if (med.availableStock < qty) {
            toast.error(`Insufficient stock for "${med.medicine_name}": available ${med.availableStock} ${med.stockUnit ?? ''}, requested ${qty}`);
            return;
          }
        } else if (med.medicine_name.trim()) {
          let q = supabase.from('inventory_items').select('id, current_stock, unit')
            .eq('category', 'medicines').ilike('name', med.medicine_name.trim()).limit(1);
          if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
          const { data: sd } = await q;
          if (sd && sd.length > 0 && (sd[0].current_stock as number) < qty) {
            toast.error(`Insufficient stock for "${med.medicine_name}": available ${sd[0].current_stock} ${sd[0].unit ?? ''}, requested ${qty}`);
            return;
          }
        }
      }
    }

    setSaving(true);
    try {
      const bid     = selectedBranchId ?? null;
      // Guard: branch must be selected so payments are never saved with NULL branch_id
      if (!bid) {
        toast.error('Please select a branch before saving a treatment payment.');
        setSaving(false);
        return;
      }
      const uid     = profile?.id ?? null;
      const patName = walkInMode ? walkInName.trim() : (selectedPat?.full_name ?? editing?.patient_name ?? '');
      const patRefId = walkInMode ? null : (selectedPat?.patient_id ?? editing?.patient_ref_id ?? null);
      const patId    = walkInMode ? null : (selectedPat?.id         ?? editing?.patient_id    ?? null);
      const phone    = walkInMode ? (walkInPhone.trim() || null) : (form.patient_phone.trim() || null);
      const finalSvcType = walkInMode ? 'Walk-in Treatment' : 'Treatment';

      // Persist any edited demographic fields (gender/age/address) back to the
      // patients table. Only non-empty values are written so we never overwrite
      // existing data with a blank accidentally.
      if (patId) {
        const patUpdate: Record<string, string | number | null> = {};
        if (walkInGender.trim())  patUpdate.gender   = walkInGender.toLowerCase();
        if (walkInAge.trim())     { patUpdate.age_value = Number(walkInAge); patUpdate.age_unit = walkInAgeUnit; }
        if (walkInAddress.trim()) patUpdate.address  = walkInAddress.trim();
        if (Object.keys(patUpdate).length > 0) {
          await supabase.from('patients').update(patUpdate).eq('id', patId);
        }
      }

      if (editing) {
        const { error } = await supabase.from('treatment_payments').update({
          payment_date: form.payment_date, patient_name: patName, patient_ref_id: patRefId,
          patient_phone: phone, service_type: finalSvcType,
          total_cost: totalCost, amount_paid: amountPaid, payment_status: status,
          notes: form.notes.trim() || null, updated_at: new Date().toISOString(),
        }).eq('id', editing.id);
        if (error) throw error;

        await supabase.from('treatment_medicines').delete().eq('treatment_payment_id', editing.id);
        if (validMeds.length) {
          await supabase.from('treatment_medicines').insert(
            validMeds.map(({ id: _id, item_id: _ii, availableStock: _as, stockUnit: _su, ...m }) => ({
              ...m, treatment_payment_id: editing.id, branch_id: bid,
            }))
          );
        }

        await supabase.from('patient_injections').delete().eq('treatment_payment_id', editing.id);
        const validInjs = injections.filter(inj => inj.injection_name.trim());
        if (validInjs.length) {
          const { data: savedInjs } = await supabase.from('patient_injections').insert(
            validInjs.map(inj => buildInjPayload(inj, {
              treatment_payment_id: editing.id,
              patient_id: patId, patient_name: patName, patient_phone: phone, branch_id: bid,
            }))
          ).select('id, total_prescribed, frequency, first_dose_datetime');
          if (Array.isArray(savedInjs)) {
            const doseRows = savedInjs.flatMap((si: { id: string; total_prescribed: number; frequency: string; first_dose_datetime: string | null }) =>
              buildDoseRows(si.id, si.total_prescribed, si.frequency as InjectionFrequency, si.first_dose_datetime, bid));
            if (doseRows.length) await supabase.from('injection_doses').insert(doseRows);
          }
          // ── Deduct injection stock (non-blocking, best-effort) ──────────
          for (const inj of validInjs) {
            const qty = Number(inj.total_prescribed) || 1;
            const stockInfo = await checkStock(inj.injection_name, 'medicines', bid);
            if (stockInfo?.found) {
              await deductStock(stockInfo.itemId, qty,
                `Injection dispensed: ${inj.injection_name} (edit)`,
                uid ?? undefined, bid, editing.id, 'treatment_payment');
            }
          }
        }
        if (editing.other_payment_id && amountPaid > 0) {
          await supabase.from('other_payments')
            .update({ amount: amountPaid, payment_date: form.payment_date, service_type: finalSvcType })
            .eq('id', editing.other_payment_id);
        }
        toast.success('Treatment record updated');
      } else {
        let otherPaymentId: string | null = null;
        if (amountPaid > 0) {
          const { data: op, error: opErr } = await supabase.from('other_payments').insert({
            payer_name: patName, service_type: finalSvcType, amount: amountPaid,
            payment_date: form.payment_date, notes: form.notes.trim() || null,
            branch_id: bid, created_by: uid,
          }).select('id').single();
          if (opErr) throw opErr;
          otherPaymentId = op.id;
        }

        const treatmentPayload = {
          payment_date: form.payment_date, patient_id: patId, patient_name: patName,
          patient_ref_id: patRefId, patient_phone: phone, service_type: finalSvcType,
          diagnosis: null, treatment_given: null, clinical_notes: null,
          lab_tests: '', medicines: '', total_cost: totalCost,
          amount_paid: amountPaid, payment_status: status, notes: form.notes.trim() || null,
        };

        const medsPayload = validMeds.map(m => ({
          item_id: m.item_id ?? null, medicine_name: m.medicine_name,
          quantity: Number(m.quantity) || 1, dose_per_time: m.dose_per_time ?? '',
          strength: m.strength ?? '', frequency: m.frequency ?? '',
          duration_days: m.duration_days ?? '', total_doses: m.total_doses ?? '',
          route: m.route ?? '', instructions: m.instructions ?? '',
        }));

        const { data: tpId, error: rpcErr } = await supabase.rpc('save_treatment_with_inventory', {
          p_treatment: treatmentPayload, p_medicines: medsPayload,
          p_other_payment_id: otherPaymentId, p_patient_name: patName,
          p_user_id: uid, p_branch_id: bid,
        });
        if (rpcErr) {
          if (otherPaymentId) await supabase.from('other_payments').delete().eq('id', otherPaymentId);
          throw new Error(rpcErr.message ?? String(rpcErr));
        }

        const newTpId = tpId as string;
        const validInjs = injections.filter(inj => inj.injection_name.trim());
        if (validInjs.length) {
          const { data: savedInjs } = await supabase.from('patient_injections').insert(
            validInjs.map(inj => buildInjPayload(inj, {
              treatment_payment_id: newTpId,
              patient_id: patId, patient_name: patName, patient_phone: phone,
              branch_id: bid, created_by: uid,
            }))
          ).select('id, total_prescribed, frequency, first_dose_datetime');
          if (Array.isArray(savedInjs)) {
            const doseRows = savedInjs.flatMap((si: { id: string; total_prescribed: number; frequency: string; first_dose_datetime: string | null }) =>
              buildDoseRows(si.id, si.total_prescribed, si.frequency as InjectionFrequency, si.first_dose_datetime, bid));
            if (doseRows.length) await supabase.from('injection_doses').insert(doseRows);
          }
          // ── Deduct injection stock (non-blocking, best-effort) ──────────
          let injDeductCount = 0;
          for (const inj of validInjs) {
            const qty = Number(inj.total_prescribed) || 1;
            const stockInfo = await checkStock(inj.injection_name, 'medicines', bid);
            if (stockInfo?.found) {
              const ok = await deductStock(stockInfo.itemId, qty,
                `Injection dispensed: ${inj.injection_name}`,
                uid ?? undefined, bid, newTpId, 'treatment_payment');
              if (ok) injDeductCount++;
            }
          }
          if (injDeductCount > 0) {
            toast.success(`📦 Inventory deducted for ${injDeductCount} injection(s)`);
          }
        }
        if (balance > 0) {
          await supabase.from('patient_debts').insert({
            treatment_payment_id: newTpId, patient_id: patId, patient_name: patName,
            patient_ref_id: patRefId, original_balance: balance, amount_cleared: 0,
            status: 'outstanding', branch_id: bid, created_by: uid,
          });
        }
        toast.success(
          `Saved — TZS ${amountPaid.toLocaleString()} collected` +
          (validMeds.length ? ` · ${validMeds.length} medicine(s) dispensed` : '') +
          (validInjs.length ? ` · ${validInjs.length} injection(s) + MAR schedule created` : '') +
          (balance > 0 ? ` · Debt TZS ${balance.toLocaleString()}` : '')
        );
      }
      notifyPaymentSaved(); onSaved(); onOpenChange(false);
    } catch (err: unknown) {
      toast.error('Failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally { setSaving(false); }
  };

  const SectionHead = ({ icon: Icon, label }: { icon: React.ElementType; label: string }) => (
    <div className="flex items-center gap-2">
      <Icon className="h-3.5 w-3.5 text-primary" />
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
    </div>
  );

  // displayAddress kept for backward compat but no longer rendered as read-only

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl p-0">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-border">
          <DialogTitle className="flex items-center gap-2 text-balance">
            <Stethoscope className="h-4 w-4 text-primary shrink-0" />
            {editing ? 'Edit Treatment & Payment' : 'New Patient Treatment & Payment'}
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="max-h-[calc(90dvh-8rem)]">
          <div className="px-6 py-4 space-y-5">

            {/* 1. PATIENT INFORMATION */}
            <section className="space-y-3">
              <SectionHead icon={User} label="Patient Information" />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Patient Name <span className="text-destructive">*</span></Label>
                  {walkInMode ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-primary/8 border border-primary/20 text-xs text-primary font-semibold">
                        <UserPlus className="h-3.5 w-3.5 shrink-0" />
                        Walk-in Patient
                        <Button variant="ghost" size="sm" className="h-5 w-5 p-0 ml-auto text-muted-foreground hover:text-foreground"
                          onClick={() => { setWalkInMode(false); setWalkInName(''); setWalkInPhone(''); }}>x</Button>
                      </div>
                      <Input value={walkInName} onChange={e => setWalkInName(e.target.value)}
                        placeholder="Full name *" className="h-9" autoFocus />
                    </div>
                  ) : selectedPat ? (
                    <div className="flex items-center gap-2 h-9 px-3 rounded-md border border-border bg-muted/40">
                      <CheckCircle className="h-4 w-4 text-green-600 shrink-0" />
                      <span className="flex-1 min-w-0 truncate text-sm font-medium">{selectedPat.full_name}</span>
                      {!editing && (
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0 shrink-0"
                          onClick={() => { setSelectedPat(null); setPatSearch(''); }}>x</Button>
                      )}
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input value={patSearch} onChange={e => setPatSearch(e.target.value)}
                        placeholder="Search by name, ID or phone..." className="h-9 pl-8" />
                      {(patLoading || patSearch.trim().length > 0) && (
                        <div className="absolute z-20 top-full mt-1 w-full rounded-md border border-border bg-popover shadow-md max-h-52 overflow-y-auto">
                          {patLoading ? (
                            <div className="p-2 text-sm text-muted-foreground">Searching...</div>
                          ) : (
                            <>
                              {patients.map(p => (
                                <button key={p.id} onClick={() => handleSelectPatient(p)}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground flex items-center gap-2">
                                  <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                  <span className="flex-1 truncate">{p.full_name}</span>
                                  <span className="text-xs text-muted-foreground shrink-0">{p.patient_id}</span>
                                </button>
                              ))}
                              <button onClick={() => { setWalkInMode(true); setWalkInName(patSearch.trim()); setPatSearch(''); setPatients([]); }}
                                className="w-full text-left px-3 py-2 text-sm border-t border-border hover:bg-primary/8 flex items-center gap-2 text-primary font-medium">
                                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                                {patients.length === 0 ? `No results - Add "${patSearch.trim()}" as Walk-in` : 'Add New Walk-in Patient'}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-sm font-normal flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" /> Date <span className="text-destructive">*</span>
                  </Label>
                  <Input type="date" value={form.payment_date} onChange={fCore('payment_date')} className="h-9" />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Gender</Label>
                  <Select value={walkInGender} onValueChange={setWalkInGender}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select..." /></SelectTrigger>
                    <SelectContent>{GENDERS.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-sm font-normal">Age</Label>
                  <div className="flex gap-1">
                    <Input type="number" min={0} value={walkInAge} onChange={e => setWalkInAge(e.target.value)}
                      placeholder="e.g. 25" className="h-9 tabular-nums flex-1 min-w-0" />
                    <Select value={walkInAgeUnit} onValueChange={v => setWalkInAgeUnit(v as 'Years'|'Months'|'Days')}>
                      <SelectTrigger className="h-9 w-24 shrink-0"><SelectValue /></SelectTrigger>
                      <SelectContent>{AGE_UNITS.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-sm font-normal flex items-center gap-1"><Phone className="h-3 w-3" /> Phone</Label>
                  {walkInMode ? (
                    <Input value={walkInPhone} onChange={e => setWalkInPhone(e.target.value)} placeholder="+255..." className="h-9" />
                  ) : (
                    <Input value={form.patient_phone} onChange={fCore('patient_phone')} placeholder="+255..." className="h-9" />
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-sm font-normal">Address</Label>
                <Input value={walkInAddress} onChange={e => setWalkInAddress(e.target.value)}
                  placeholder="Street, district, city..." className="h-9" />
              </div>
            </section>

            <Separator />

            {/* 2. MEDICINE DISPENSING */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <SectionHead icon={Pill} label="Medicine Dispensing" />
                <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={addMed}>
                  <Plus className="h-3 w-3" /> Add Medicine
                </Button>
              </div>

              {!editing && invMedicines.length === 0 && (
                <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                  <PackageX className="h-3.5 w-3.5 shrink-0" />
                  No medicines found in Pharmacy Inventory for this branch. Stock will not be deducted.
                </div>
              )}

              {medicines.map((med, i) => {
                const qty          = Number(med.quantity) || 1;
                const hasStock     = med.availableStock !== undefined;
                const sufficient   = hasStock && med.availableStock! >= qty;
                const insufficient = hasStock && med.availableStock! < qty;
                const filteredInv  = invMedicines.filter(item => {
                  const q = (medSearchQuery[i] ?? '').toLowerCase();
                  return !q || item.name.toLowerCase().includes(q);
                });
                return (
                  <div key={i} className="rounded-md border border-border bg-muted/20 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">Medicine {i + 1}</span>
                      {medicines.length > 1 && (
                        <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => removeMed(i)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    {/* Name + Strength + Quantity */}
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                      <div className="col-span-2 md:col-span-1 space-y-1" ref={medDropdownOpen === i ? medDropdownRef : undefined}>
                        <Label className="text-xs font-normal">Medicine Name</Label>
                        <div className="relative">
                          <button type="button"
                            onClick={() => { setMedDropdownOpen(prev => prev === i ? null : i); setMedSearchQuery(prev => ({ ...prev, [i]: '' })); }}
                            className={`flex w-full items-center justify-between h-8 px-2 rounded-md border text-sm bg-background hover:border-primary/60 transition-colors ${insufficient ? 'border-destructive ring-1 ring-destructive/40' : 'border-input'}`}>
                            <span className={`truncate ${med.medicine_name ? 'text-foreground' : 'text-muted-foreground'}`}>
                              {med.medicine_name || 'Select medicine...'}
                            </span>
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-1" />
                          </button>
                          {med.medicine_name && (
                            <div className={`mt-0.5 flex items-center gap-1 text-[10px] font-medium leading-tight ${insufficient ? 'text-destructive' : sufficient ? 'text-green-700 dark:text-green-400' : 'text-muted-foreground'}`}>
                              {insufficient
                                ? <><AlertCircle className="h-2.5 w-2.5 shrink-0" /> Low: {med.availableStock} {med.stockUnit ?? ''}</>
                                : sufficient
                                ? <><CheckCircle className="h-2.5 w-2.5 shrink-0" /> {med.availableStock} {med.stockUnit ?? ''} in stock</>
                                : <><PackageX className="h-2.5 w-2.5 shrink-0" /> Not in inventory</>}
                            </div>
                          )}
                          {medDropdownOpen === i && (
                            <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-popover shadow-lg">
                              <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-border">
                                <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                <input autoFocus value={medSearchQuery[i] ?? ''}
                                  onChange={e => setMedSearchQuery(prev => ({ ...prev, [i]: e.target.value }))}
                                  placeholder="Search medicines..."
                                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
                              </div>
                              <div className="max-h-44 overflow-y-auto">
                                {filteredInv.length === 0
                                  ? <div className="px-3 py-2 text-xs text-muted-foreground italic">No medicines match</div>
                                  : filteredInv.map(item => (
                                    <button key={item.id} type="button" onClick={() => selectInvMedicine(i, item)}
                                      className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground text-left">
                                      <span className="truncate">{item.name}</span>
                                      <span className={`ml-2 shrink-0 text-xs tabular-nums font-medium ${item.current_stock <= 0 ? 'text-destructive' : item.current_stock <= 10 ? 'text-amber-600 dark:text-amber-400' : 'text-green-700 dark:text-green-400'}`}>
                                        {item.current_stock} {item.unit}
                                      </span>
                                    </button>
                                  ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Strength</Label>
                        <Input value={med.strength ?? ''} onChange={e => setMed(i, 'strength', e.target.value)}
                          placeholder="e.g. 500mg, 5ml" className="h-8 text-sm" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Quantity</Label>
                        <Input type="number" min={1} value={med.quantity}
                          onChange={e => {
                            const v = parseInt(e.target.value) || 1;
                            setMedicines(prev => prev.map((m, idx) => idx !== i ? m : { ...m, quantity: v }));
                          }}
                          className={`h-8 text-sm tabular-nums ${insufficient ? 'border-destructive' : ''}`} />
                      </div>
                    </div>

                    {/* Dose + Frequency + Duration */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Dose</Label>
                        <Input value={med.dose_per_time} onChange={e => setMed(i, 'dose_per_time', e.target.value)}
                          placeholder="e.g. 1 tab, 5ml" className="h-8 text-sm" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Frequency</Label>
                        <Select value={String(med.frequency)} onValueChange={v => setMed(i, 'frequency', v)}>
                          <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Select..." /></SelectTrigger>
                          <SelectContent>{FREQUENCIES.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Duration (Days)</Label>
                        <Input type="number" min={1} value={med.duration_days}
                          onChange={e => setMed(i, 'duration_days', parseInt(e.target.value) || '')}
                          placeholder="7" className="h-8 text-sm tabular-nums" />
                      </div>
                    </div>

                    {/* Instructions */}
                    <div className="space-y-1">
                      <Label className="text-xs font-normal">Instructions</Label>
                      <Input value={med.instructions ?? ''} onChange={e => setMed(i, 'instructions', e.target.value)}
                        placeholder="e.g. Take after food, avoid alcohol..." className="h-8 text-sm" />
                    </div>
                  </div>
                );
              })}
            </section>

            <Separator />

            {/* 3. INJECTION DISPENSING */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <SectionHead icon={Syringe} label="Injection Dispensing" />
                <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={addInj}>
                  <Plus className="h-3 w-3" /> Add Injection
                </Button>
              </div>

              {injections.length === 0 && (
                <p className="text-xs text-muted-foreground px-1">No injections added. Injection schedules are auto-created in MAR on save.</p>
              )}

              {injections.map((inj, i) => {
                const totalDoses = Number(inj.total_prescribed) || 0;
                return (
                  <div key={i} className="rounded-md border border-border bg-muted/20 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-muted-foreground">Injection {i + 1}</span>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => removeInj(i)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    {/* Name + Dose */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Injection Name <span className="text-destructive">*</span></Label>
                        <Input value={inj.injection_name} onChange={e => setInj(i, 'injection_name', e.target.value)}
                          placeholder="e.g. Penicillin G, Vitamin B12" className="h-8 text-sm" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Dose / Strength</Label>
                        <Input value={inj.strength ?? ''} onChange={e => setInj(i, 'strength', e.target.value)}
                          placeholder="e.g. 500mg, 2ml" className="h-8 text-sm" />
                      </div>
                    </div>

                    {/* Route + Frequency + Total Prescribed */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Route</Label>
                        <Select value={String(inj.route ?? '')} onValueChange={v => setInj(i, 'route', v)}>
                          <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Select..." /></SelectTrigger>
                          <SelectContent>{INJ_ROUTES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Frequency</Label>
                        <Select value={String(inj.frequency ?? '')} onValueChange={v => setInj(i, 'frequency', v as InjectionFrequency)}>
                          <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Select..." /></SelectTrigger>
                          <SelectContent>{INJ_FREQUENCIES.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-normal">Total Doses</Label>
                        <Input type="number" min={1} value={inj.total_prescribed || ''}
                          onChange={e => setInj(i, 'total_prescribed', parseInt(e.target.value) || 0)}
                          placeholder="e.g. 7" className="h-8 text-sm tabular-nums" />
                      </div>
                    </div>

                    {/* Start Date + preview */}
                    <div className="grid grid-cols-2 gap-2 items-end">
                      <div className="space-y-1">
                        <Label className="text-xs font-normal flex items-center gap-1">
                          <Clock className="h-3 w-3" /> Start Date <span className="text-muted-foreground">(MAR anchor)</span>
                        </Label>
                        <Input type="date" value={inj.first_dose_date ?? ''}
                          onChange={e => setInj(i, 'first_dose_date', e.target.value)}
                          className="h-8 text-sm" />
                      </div>
                      <div>
                        {inj.first_dose_date && inj.frequency && totalDoses > 0 ? (() => {
                          const freq = inj.frequency as InjectionFrequency;
                          const firstISO = new Date(`${inj.first_dose_date}T08:00:00`).toISOString();
                          const interval = INJECTION_FREQ_INTERVAL_HOURS[freq];
                          const d2 = totalDoses > 1 ? calcDoseScheduledAt(firstISO, freq, 2) : null;
                          return (
                            <div className="flex items-start gap-1 text-[11px] text-primary/80 bg-primary/5 rounded-md px-2 py-1.5">
                              <CheckCircle className="h-3 w-3 shrink-0 mt-0.5" />
                              <span>
                                <strong>{totalDoses} doses</strong> every {interval}h
                                {d2 && <> &middot; next: <strong>{toDateStr(d2)}</strong></>}
                                <br /><span className="text-muted-foreground">MAR schedule auto-created on save</span>
                              </span>
                            </div>
                          );
                        })() : (
                          <div className="text-[11px] text-muted-foreground bg-muted/40 rounded-md px-2 py-1.5">
                            Set frequency + start date to preview MAR schedule
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>

            <Separator />

            {/* 4. PAYMENT SUMMARY */}
            <section className="space-y-3">
              <SectionHead icon={CreditCard} label="Payment Summary" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Total Cost (TZS) <span className="text-destructive">*</span></Label>
                  <Input type="number" min={0} step={100} value={form.total_cost} onChange={fCore('total_cost')}
                    placeholder="0" className="h-9 tabular-nums" />
                </div>
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Amount Paid (TZS)</Label>
                  <Input type="number" min={0} step={100} value={form.amount_paid} onChange={fCore('amount_paid')}
                    placeholder="0" className="h-9 tabular-nums" />
                </div>
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Balance (TZS)</Label>
                  <div className={`flex items-center h-9 px-3 rounded-md border font-mono text-sm font-semibold tabular-nums ${balance > 0 ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400' : 'border-border bg-muted/40 text-muted-foreground'}`}>
                    {balance.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <span className="text-sm text-muted-foreground">Status:</span>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${statusMeta.cls}`}>
                  {statusMeta.icon}{statusMeta.label}
                </span>
                {balance > 0 && (
                  <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                    <AlertCircle className="h-3.5 w-3.5" /> TZS {balance.toLocaleString()} will be recorded as debt
                  </span>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-sm font-normal">Notes (optional)</Label>
                <Textarea value={form.notes} onChange={fCore('notes')} placeholder="Any additional notes..." rows={2} className="resize-none" />
              </div>
            </section>

          </div>
        </ScrollArea>

        <DialogFooter className="px-6 py-4 border-t border-border gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2 min-w-32">
            <CreditCard className="h-4 w-4" />
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Record'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
