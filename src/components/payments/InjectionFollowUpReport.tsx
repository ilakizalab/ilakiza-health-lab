/**
 * InjectionFollowUpReport — per-dose tracking with countdown, auto-schedule,
 * one-tap "Dose Given" recording, and missed-dose alerts.
 * Technician taps "Dose Given" — system auto-records date, time, and name from profile.
 */
import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '@/db/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  Search, RefreshCw, AlertTriangle, CheckCircle, Clock, Syringe,
  Phone, Calendar, ChevronDown, ChevronRight, User, Activity, Zap, Timer, Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { PatientInjection, InjectionDose, InjectionFrequency } from '@/types/types';
import { useStockCheck } from '@/hooks/useStockCheck';
import {
  calcDoseScheduledAt, toDateStr, toTimeStr, countdownLabel,
  INJECTION_FREQ_INTERVAL_HOURS,
} from '@/types/types';

interface Props {
  branchId: string | null | undefined;
  canRecord: boolean; // admin + technician only
}

type FilterTab = 'all' | 'due_now' | 'due_today' | 'overdue' | 'pending' | 'completed';

interface InjectionRow extends PatientInjection {
  days_overdue: number;
  is_due_today: boolean;
  is_due_now: boolean;
  is_missed: boolean;
  doses: InjectionDose[];
  doses_given_count: number;
  pct: number;
  next_scheduled_dose: InjectionDose | null;
  next_scheduled_datetime: string | null;
  /** 'treatment' = from patient_injections, 'mar' = from medicine_records (read-only) */
  _source?: 'treatment' | 'mar';
}

function todayStr() { return new Date().toISOString().split('T')[0]; }

function calcOverdue(nextDate: string | null | undefined): number {
  if (!nextDate) return 0;
  const diff = Date.now() - new Date(nextDate).getTime();
  return Math.max(0, Math.floor(diff / 86_400_000));
}

/** Returns true if scheduled_datetime is within ±60 min of now */
function isDueNow(scheduledDatetime: string | null | undefined): boolean {
  if (!scheduledDatetime) return false;
  const diffMs = new Date(scheduledDatetime).getTime() - Date.now();
  return diffMs >= -3_600_000 && diffMs <= 3_600_000;
}

/** Returns true if scheduled_datetime + 2h has passed and dose is not completed */
function isMissed(scheduledDatetime: string | null | undefined, completed: boolean): boolean {
  if (completed || !scheduledDatetime) return false;
  return Date.now() > new Date(scheduledDatetime).getTime() + 7_200_000;
}

export default function InjectionFollowUpReport({ branchId, canRecord }: Props) {
  const { profile } = useAuth();
  const { checkStock, deductStock } = useStockCheck();
  const [rows, setRows]           = useState<InjectionRow[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [filter, setFilter]       = useState<FilterTab>('all');
  const [expanded, setExpanded]   = useState<Set<string>>(new Set());
  const [confirmDose, setConfirmDose] = useState<{ inj: InjectionRow; dose: InjectionDose } | null>(null);
  const [saving, setSaving]           = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; source: 'treatment' | 'mar'; name: string; patient: string } | null>(null);
  const [deleting, setDeleting]           = useState(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [, setTick] = useState(0); // force re-render for countdowns

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // ── 1. patient_injections (from Treatment & Payment) ──────────────
      let q = supabase
        .from('patient_injections')
        .select('*, injection_doses(*)')
        .order('next_injection_date', { ascending: true });
      if (branchId) q = q.or(`branch_id.eq.${branchId},branch_id.is.null`);
      const { data: piData } = await q;

      // ── 2. medicine_records (from Drug Dispensing / MAR) ─────────────
      let mq = supabase
        .from('medicine_records')
        .select('*, medicine_doses(*), patient:patients(full_name, phone)')
        .order('created_at', { ascending: false });
      if (branchId) mq = mq.or(`branch_id.eq.${branchId},branch_id.is.null`);
      const { data: mrData } = await mq;

      const today = todayStr();

      // Map patient_injections → InjectionRow
      const fromPI: InjectionRow[] = (Array.isArray(piData) ? piData : []).map((r) => {
        const doses: InjectionDose[] = Array.isArray(r.injection_doses)
          ? (r.injection_doses as InjectionDose[]).sort((a, b) => a.dose_number - b.dose_number)
          : [];
        const dosesGiven = doses.filter(d => d.completed).length;
        const total = Number(r.total_prescribed) || 0;
        const nextDose = doses.find(d => !d.completed) ?? null;
        const nextDT = nextDose?.scheduled_datetime ?? null;
        return {
          ...r,
          _source: 'treatment' as const,
          days_overdue:            calcOverdue(r.next_injection_date),
          is_due_today:            !r.completed && r.next_injection_date === today,
          is_due_now:              !r.completed && isDueNow(nextDT),
          is_missed:               !r.completed && isMissed(nextDT, false),
          doses,
          doses_given_count:       dosesGiven,
          pct:                     total > 0 ? Math.round((dosesGiven / total) * 100) : 0,
          next_scheduled_dose:     nextDose,
          next_scheduled_datetime: nextDT,
        };
      });

      // Map medicine_records → InjectionRow (read-only display)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fromMAR: InjectionRow[] = (Array.isArray(mrData) ? mrData : []).map((r: any) => {
        const mDoses = Array.isArray(r.medicine_doses)
          ? (r.medicine_doses as Array<{
              id: string; dose_number: number; scheduled_at: string | null;
              status: string; given_at: string | null;
            }>).sort((a, b) => a.dose_number - b.dose_number)
          : [];

        // Map medicine_doses → InjectionDose shape for display
        const doses: InjectionDose[] = mDoses.map(d => ({
          id:                 d.id,
          injection_id:       r.id,
          dose_number:        d.dose_number,
          scheduled_datetime: d.scheduled_at ?? null,
          scheduled_date:     d.scheduled_at ? d.scheduled_at.split('T')[0] : null,
          scheduled_time:     d.scheduled_at ? d.scheduled_at.split('T')[1]?.substring(0, 5) : null,
          completed:          d.status === 'given',
          date_given:         d.given_at ? d.given_at.split('T')[0] : null,
          time_given:         d.given_at ? d.given_at.split('T')[1]?.substring(0, 5) : null,
          technician_name:    null,
        }));

        const dosesGiven  = doses.filter(d => d.completed).length;
        const total       = Number(r.quantity_issued ?? r.duration) || 0;
        const isCompleted = r.status === 'completed';
        const nextDose    = doses.find(d => !d.completed) ?? null;
        const nextDT      = nextDose?.scheduled_datetime ?? null;
        const nextDate    = nextDT ? nextDT.split('T')[0] : null;
        const patientName = r.patient_type === 'walk_in'
          ? (r.walkin_name ?? 'Walk-in')
          : (r.patient?.full_name ?? '—');

        return {
          // PatientInjection-compatible fields
          id:                     r.id,
          patient_id:             r.patient_id ?? null,
          patient_name:           patientName,
          patient_phone:          r.patient?.phone ?? undefined,
          injection_name:         r.medicine_name,
          strength:               undefined,
          route:                  r.route ?? undefined,
          frequency:              r.frequency ?? undefined,
          total_prescribed:       total,
          total_treatment_days:   r.duration ?? undefined,
          injections_given:       dosesGiven,
          completed:              isCompleted,
          next_injection_date:    nextDate ?? '',
          next_dose_time:         nextDT ? nextDT.split('T')[1]?.substring(0, 5) : undefined,
          first_dose_datetime:    null,
          first_dose_date:        null,
          first_dose_time:        null,
          address:                null,
          notes:                  undefined,
          branch_id:              r.branch_id ?? null,
          created_at:             r.created_at,
          updated_at:             r.updated_at ?? undefined,
          injection_doses:        [],
          // enriched fields
          _source:                'mar' as const,
          days_overdue:           calcOverdue(nextDate),
          is_due_today:           !isCompleted && nextDate === today,
          is_due_now:             !isCompleted && isDueNow(nextDT),
          is_missed:              !isCompleted && isMissed(nextDT, false),
          doses,
          doses_given_count:      dosesGiven,
          pct:                    total > 0 ? Math.round((dosesGiven / total) * 100) : 0,
          next_scheduled_dose:    nextDose,
          next_scheduled_datetime: nextDT,
        };
      });

      // Merge, deduplicate by id, sort by next date (completed last)
      const merged = [...fromPI, ...fromMAR].sort((a, b) => {
        if (a.completed && !b.completed) return 1;
        if (!a.completed && b.completed) return -1;
        const da = a.next_injection_date ?? a.created_at ?? '';
        const db = b.next_injection_date ?? b.created_at ?? '';
        return da.localeCompare(db);
      });

      setRows(merged);
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => { load(); }, [load]);

  // Refresh countdown every minute
  useEffect(() => {
    tickRef.current = setInterval(() => setTick(t => t + 1), 60_000);
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
  }, []);

  const today = todayStr();
  const dueNowCount    = rows.filter(r => r.is_due_now).length;
  const dueTodayCount  = rows.filter(r => !r.completed && r.next_injection_date === today && !r.is_due_now).length;
  const missedCount    = rows.filter(r => r.is_missed).length;
  const overdueCount   = rows.filter(r => !r.completed && r.days_overdue > 0 && r.next_injection_date !== today).length;
  const pendingCount   = rows.filter(r => !r.completed && !r.is_due_now && !r.is_missed && r.days_overdue === 0 && r.next_injection_date !== today).length;
  const completedCount = rows.filter(r => r.completed).length;

  const visible = rows.filter(r => {
    const matchTab = (() => {
      if (filter === 'due_now')   return r.is_due_now;
      if (filter === 'due_today') return !r.completed && r.next_injection_date === today && !r.is_due_now;
      if (filter === 'overdue')   return !r.completed && r.days_overdue > 0 && r.next_injection_date !== today;
      if (filter === 'pending')   return !r.completed && !r.is_due_now && !r.is_missed && r.days_overdue === 0 && r.next_injection_date !== today;
      if (filter === 'completed') return r.completed;
      return true;
    })();
    if (!matchTab) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return r.patient_name.toLowerCase().includes(q) ||
           r.injection_name.toLowerCase().includes(q) ||
           (r.patient_phone ?? '').includes(q);
  });

  const toggleExpand = (id: string) =>
    setExpanded(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  /** One-tap: auto-records current datetime + technician from profile */
  const handleDoseGiven = async () => {
    if (!confirmDose) return;
    setSaving(true);
    try {
      const { inj, dose } = confirmDose;
      const now = new Date();
      const techName = profile?.full_name ?? profile?.username ?? 'Unknown';
      const dateGiven = toDateStr(now);
      const timeGiven = toTimeStr(now);
      const newGiven  = inj.doses_given_count + 1;
      const nowDone   = newGiven >= Number(inj.total_prescribed);

      if (inj._source === 'mar') {
        // ── MAR row: update medicine_doses + medicine_records ───────────
        const { error: dErr } = await supabase.from('medicine_doses').update({
          status:    'given',
          given_at:  now.toISOString(),
          given_by:  profile?.id ?? null,
        }).eq('id', dose.id!);
        if (dErr) throw dErr;

        await supabase.from('medicine_records').update({
          status: nowDone ? 'completed' : 'in_progress',
        }).eq('id', inj.id!);
      } else {
        // ── Treatment row: existing injection_doses + patient_injections logic ─
        const { error: dErr } = await supabase.from('injection_doses').update({
          completed:       true,
          date_given:      dateGiven,
          time_given:      timeGiven,
          technician_name: techName,
          updated_at:      now.toISOString(),
        }).eq('id', dose.id!);
        if (dErr) throw dErr;

        // Auto-schedule remaining doses if dose 1 given without prior first_dose_datetime
        let firstDatetime = inj.first_dose_datetime ?? null;
        const isFirstDose = dose.dose_number === 1 && !firstDatetime;
        if (isFirstDose && inj.frequency && INJECTION_FREQ_INTERVAL_HOURS[inj.frequency as InjectionFrequency]) {
          firstDatetime = now.toISOString();
          const freq = inj.frequency as InjectionFrequency;
          const scheduleUpdates = inj.doses
            .filter(d => !d.completed && d.dose_number !== dose.dose_number)
            .map(d => {
              const dt = calcDoseScheduledAt(firstDatetime!, freq, d.dose_number);
              return supabase.from('injection_doses').update({
                scheduled_date:     toDateStr(dt),
                scheduled_time:     toTimeStr(dt),
                scheduled_datetime: dt.toISOString(),
              }).eq('id', d.id!);
            });
          await Promise.all(scheduleUpdates);
        }

        const nextPending = inj.doses
          .filter(d => !d.completed && d.dose_number !== dose.dose_number)
          .sort((a, b) => a.dose_number - b.dose_number)[0];
        const nextDate = nextPending?.scheduled_date ?? inj.next_injection_date ?? null;
        const nextTime = nextPending?.scheduled_time ?? inj.next_dose_time ?? null;

        await supabase.from('patient_injections').update({
          injections_given:     newGiven,
          completed:            nowDone,
          next_injection_date:  nowDone ? inj.next_injection_date : nextDate,
          next_dose_time:       nowDone ? null : nextTime,
          ...(isFirstDose ? { first_dose_datetime: firstDatetime, first_dose_date: dateGiven, first_dose_time: timeGiven } : {}),
          updated_at: now.toISOString(),
        }).eq('id', inj.id!);

        // ── Deduct 1 dose unit from inventory ────────────────────────
        const stockInfo = await checkStock(inj.injection_name, 'medicines', branchId);
        const itemId = stockInfo?.itemId ?? '';
        if (itemId) {
          const ok = await deductStock(
            itemId, 1,
            `Dose ${dose.dose_number} given to ${inj.patient_name}`,
            profile?.id,
            branchId,
            inj.id!,
            'patient_injection',
          );
          if (ok) {
            const updated = await checkStock(inj.injection_name, 'medicines', branchId);
            const rem = updated?.currentStock ?? null;
            toast.success(nowDone
              ? `✓ Dozi zote ${inj.total_prescribed} za ${inj.injection_name} zimekamilika!` +
                (rem !== null ? ` · Inventory: ${rem} zimebaki` : '')
              : `✓ Dozi ${dose.dose_number} imerekodiwa — ${inj.total_prescribed - newGiven} zimebaki` +
                (rem !== null ? ` · Inventory: ${rem} ${inj.injection_name} zimebaki` : ''),
            );
          } else {
            toast.success(nowDone
              ? `✓ Dozi zote ${inj.total_prescribed} za ${inj.injection_name} zimekamilika!`
              : `✓ Dozi ${dose.dose_number} imerekodiwa — ${inj.total_prescribed - newGiven} zimebaki`,
            );
            toast.warning(`⚠️ Haikupata ${inj.injection_name} kwenye inventory — angalia orodha ya dawa`);
          }
        } else {
          toast.success(nowDone
            ? `✓ Dozi zote ${inj.total_prescribed} za ${inj.injection_name} zimekamilika!`
            : `✓ Dozi ${dose.dose_number} imerekodiwa — ${inj.total_prescribed - newGiven} zimebaki`,
          );
        }
      }
      setConfirmDose(null);
      load();
    } catch (err: unknown) {
      toast.error('Imeshindwa: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInjection = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.source === 'mar') {
        await supabase.from('medicine_doses').delete().eq('record_id', confirmDelete.id);
        const { error } = await supabase.from('medicine_records').delete().eq('id', confirmDelete.id);
        if (error) throw error;
      } else {
        await supabase.from('injection_doses').delete().eq('injection_id', confirmDelete.id);
        const { error } = await supabase.from('patient_injections').delete().eq('id', confirmDelete.id);
        if (error) throw error;
      }
      toast.success(`Rekodi ya sindano ya ${confirmDelete.patient} imefutwa.`);
      setConfirmDelete(null);
      load();
    } catch (err: unknown) {
      toast.error('Imeshindwa kufuta: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeleting(false);
    }
  };

  const TABS: { key: FilterTab; label: string; count: number; urgency: string }[] = [
    { key: 'all',       label: 'All',       count: rows.length,    urgency: '' },
    { key: 'due_now',   label: 'Due Now',   count: dueNowCount,    urgency: 'text-primary' },
    { key: 'due_today', label: 'Due Today', count: dueTodayCount,  urgency: 'text-primary' },
    { key: 'overdue',   label: 'Missed',    count: missedCount + overdueCount, urgency: 'text-destructive' },
    { key: 'pending',   label: 'Pending',   count: pendingCount,   urgency: 'text-[hsl(var(--warning))]' },
    { key: 'completed', label: 'Done',      count: completedCount, urgency: 'text-[hsl(var(--success))]' },
  ];

  return (
    <div className="space-y-3">
      {/* ── Alert chips ────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2">
        {dueNowCount > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-bold animate-pulse">
            <Zap className="h-3 w-3" />{dueNowCount} Due Now
          </div>
        )}
        {missedCount > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-destructive/15 text-destructive text-xs font-bold">
            <AlertTriangle className="h-3 w-3" />{missedCount} Missed (&gt;2h)
          </div>
        )}
        {dueTodayCount > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
            <Calendar className="h-3 w-3" />{dueTodayCount} Due Today
          </div>
        )}
        {overdueCount > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-destructive/10 text-destructive text-xs font-semibold">
            <AlertTriangle className="h-3 w-3" />{overdueCount} Overdue
          </div>
        )}
        {completedCount > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[hsl(var(--success))]/10 text-[hsl(var(--success))] text-xs font-semibold">
            <CheckCircle className="h-3 w-3" />{completedCount} Completed
          </div>
        )}
      </div>

      {/* ── Controls ───────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search patient, injection or phone…" className="h-9 pl-8" />
        </div>
        <div className="flex gap-1.5 flex-wrap shrink-0">
          {TABS.map(t => (
            <Button key={t.key} size="sm" variant={filter === t.key ? 'default' : 'outline'}
              className={`h-8 text-xs gap-1.5 ${filter !== t.key ? t.urgency : ''}`}
              onClick={() => setFilter(t.key)}>
              {t.label}
              {t.count > 0 && (
                <span className={`inline-flex items-center justify-center rounded-full w-4 h-4 text-[10px] font-bold
                  ${filter === t.key ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                  {t.count}
                </span>
              )}
            </Button>
          ))}
          <Button variant="outline" size="sm" className="h-8" onClick={load} title="Refresh">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* ── Injection cards ─────────────────────────────────────────────── */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-28 w-full bg-muted rounded-lg" />)}
        </div>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center text-sm text-muted-foreground">
            {search || filter !== 'all' ? 'No injections match the current filter.' : 'No injection records found.'}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {visible.map(r => {
            const isExp   = expanded.has(r.id ?? '');
            const remaining = r.total_prescribed - r.doses_given_count;
            const rowBg = r.completed
              ? 'border-[hsl(var(--success))]/30 bg-[hsl(var(--success))]/5'
              : r.is_missed
                ? 'border-destructive/50 bg-destructive/8'
                : r.is_due_now
                  ? 'border-primary/50 bg-primary/8'
                  : r.next_injection_date === today
                    ? 'border-primary/30 bg-primary/5'
                    : r.days_overdue > 0
                      ? 'border-destructive/30 bg-destructive/5'
                      : 'border-border bg-card';

            return (
              <Card key={r.id} className={`border ${rowBg}`}>
                <CardHeader className="pb-0 pt-3 px-4">
                  <div className="flex items-start gap-3">
                    <button className="mt-0.5 text-muted-foreground hover:text-foreground shrink-0"
                      onClick={() => toggleExpand(r.id ?? '')}>
                      {isExp ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      {/* Top row */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold text-sm text-foreground">{r.patient_name}</span>
                        {/* Delete button */}
                        {canRecord && (
                          <button
                            title="Futa rekodi hii"
                            onClick={() => setConfirmDelete({
                              id: r.id!,
                              source: r._source === 'mar' ? 'mar' : 'treatment',
                              name: r.injection_name,
                              patient: r.patient_name,
                            })}
                            className="ml-auto shrink-0 p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {r.patient_phone && (
                          <a href={`tel:${r.patient_phone}`}
                            className="flex items-center gap-1 text-xs text-primary hover:underline">
                            <Phone className="h-3 w-3" />{r.patient_phone}
                          </a>
                        )}
                        {/* Status badges */}
                        {r.completed ? (
                          <Badge className="text-[10px] h-4 bg-[hsl(var(--success))]/20 text-[hsl(var(--success))] border-[hsl(var(--success))]/30">Completed</Badge>
                        ) : r.is_missed ? (
                          <Badge variant="destructive" className="text-[10px] h-4 animate-pulse">⚠ Missed &gt;2h</Badge>
                        ) : r.is_due_now ? (
                          <Badge className="text-[10px] h-4 bg-primary/20 text-primary border-primary/30 animate-pulse">⚡ Due Now</Badge>
                        ) : r.next_injection_date === today ? (
                          <Badge className="text-[10px] h-4 bg-primary/15 text-primary border-primary/25">Due Today</Badge>
                        ) : r.days_overdue > 0 ? (
                          <Badge variant="destructive" className="text-[10px] h-4">{r.days_overdue}d Overdue</Badge>
                        ) : null}
                      </div>

                      {/* Injection info */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 mt-1">
                        <span className="flex items-center gap-1 text-xs font-medium text-foreground">
                          <Syringe className="h-3 w-3 text-primary" />
                          {r.injection_name}
                          {r.strength && <span className="text-muted-foreground">· {r.strength}</span>}
                        </span>
                        {r.route && <span className="text-xs text-muted-foreground">{r.route}</span>}
                        {r.frequency && <span className="text-xs text-muted-foreground">{r.frequency}</span>}
                      </div>

                      {/* Countdown row */}
                      {!r.completed && r.next_scheduled_datetime && (
                        <div className="flex items-center gap-2 mt-1.5">
                          <Timer className="h-3 w-3 text-muted-foreground shrink-0" />
                          {r.is_missed ? (
                            <span className="text-xs font-semibold text-destructive">
                              Overdue — missed scheduled time
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Next dose in: <strong className={r.is_due_now ? 'text-primary' : 'text-foreground'}>
                                {countdownLabel(r.next_scheduled_datetime)}
                              </strong>
                              <span className="ml-2 tabular-nums text-muted-foreground">
                                ({toDateStr(new Date(r.next_scheduled_datetime))} @ {toTimeStr(new Date(r.next_scheduled_datetime))})
                              </span>
                            </span>
                          )}
                        </div>
                      )}

                      {/* Progress bar */}
                      <div className="mt-2 space-y-0.5">
                        {(() => {
                          const effectivePct = r.completed ? 100 : r.pct;
                          const effectiveGiven = r.completed && r.doses_given_count === 0 ? r.total_prescribed : r.doses_given_count;
                          const effectiveRemaining = r.completed ? 0 : remaining;
                          return (
                            <>
                              <div className="flex justify-between text-[11px] text-muted-foreground">
                                <span>{effectiveGiven} of {r.total_prescribed} doses given</span>
                                <span className="font-semibold tabular-nums">{effectivePct}% · {effectiveRemaining} remaining</span>
                              </div>
                              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                                <div className={`h-full rounded-full transition-all ${
                                  effectivePct >= 100 ? 'bg-[hsl(var(--success))]'
                                  : r.is_missed ? 'bg-destructive'
                                  : 'bg-primary'}`}
                                  style={{ width: `${effectivePct}%` }} />
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                </CardHeader>

                {/* Dose checklist (expanded) */}
                {isExp && (
                  <CardContent className="pt-3 pb-3 px-4">
                    {r.doses.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No dose records found.</p>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Dose Schedule</div>
                        <div className="grid gap-1.5">
                          {r.doses.map(dose => {
                            const missed = isMissed(dose.scheduled_datetime, dose.completed);
                            const dueNow = !dose.completed && isDueNow(dose.scheduled_datetime);
                            return (
                              <div key={dose.id ?? dose.dose_number}
                                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm border ${
                                  dose.completed
                                    ? 'bg-[hsl(var(--success))]/8 border-[hsl(var(--success))]/20'
                                    : missed
                                      ? 'bg-destructive/8 border-destructive/30'
                                      : dueNow
                                        ? 'bg-primary/8 border-primary/30'
                                        : 'bg-muted/30 border-border'
                                }`}>
                                {/* Circle indicator */}
                                <div className={`shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                                  dose.completed
                                    ? 'bg-[hsl(var(--success))] border-[hsl(var(--success))]'
                                    : missed
                                      ? 'border-destructive bg-destructive/10'
                                      : dueNow
                                        ? 'border-primary bg-primary/10 animate-pulse'
                                        : 'border-muted-foreground bg-background'
                                }`}>
                                  {dose.completed && <CheckCircle className="h-3 w-3 text-white" />}
                                  {!dose.completed && missed && <AlertTriangle className="h-3 w-3 text-destructive" />}
                                  {!dose.completed && dueNow && <Zap className="h-3 w-3 text-primary" />}
                                </div>

                                {/* Dose info */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-medium">Dose {dose.dose_number}</span>
                                    {dose.scheduled_datetime && (
                                      <span className="text-xs text-muted-foreground tabular-nums">
                                        {toDateStr(new Date(dose.scheduled_datetime))} @ {toTimeStr(new Date(dose.scheduled_datetime))}
                                      </span>
                                    )}
                                    {missed && !dose.completed && (
                                      <span className="text-[10px] font-bold text-destructive">MISSED</span>
                                    )}
                                    {dueNow && (
                                      <span className="text-[10px] font-bold text-primary animate-pulse">DUE NOW</span>
                                    )}
                                  </div>
                                  {dose.completed && (
                                    <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap gap-x-2">
                                      {dose.date_given && <span>Given: {dose.date_given} @ {dose.time_given}</span>}
                                      {dose.technician_name && (
                                        <span className="flex items-center gap-0.5">
                                          <User className="h-2.5 w-2.5" />{dose.technician_name}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {!dose.completed && !missed && dose.scheduled_datetime && (
                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                      {countdownLabel(dose.scheduled_datetime)}
                                    </p>
                                  )}
                                </div>

                                {/* One-tap action — all sources; MAR rows use medicine_doses path */}
                                {canRecord && !dose.completed && !r.completed && (
                                  <Button size="sm"
                                    variant={missed || dueNow ? 'default' : 'outline'}
                                    className={`h-7 text-xs px-3 shrink-0 gap-1 ${missed ? 'bg-destructive hover:bg-destructive/90' : ''}`}
                                    onClick={() => setConfirmDose({ inj: r, dose })}>
                                    <Syringe className="h-3 w-3" /> Weka
                                  </Button>
                                )}
                                {dose.completed && <CheckCircle className="h-4 w-4 text-[hsl(var(--success))] shrink-0" />}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Summary table ───────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            Injection Follow-up Report
            {!loading && <Badge variant="secondary" className="text-xs">{visible.length} records</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {['Patient', 'Phone', 'Injection', 'Dose/Strength', 'Route', 'Given', 'Remaining', '%', 'Status', 'Next Due', 'Technician'].map(h => (
                    <th key={h} className="px-3 py-2 font-medium text-muted-foreground whitespace-nowrap text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? [1,2,3].map(i => (
                  <tr key={i} className="border-b border-border">
                    {Array.from({length:11}).map((_,j) => (
                      <td key={j} className="px-3 py-2"><Skeleton className="h-3 w-12 bg-muted" /></td>
                    ))}
                  </tr>
                )) : visible.length === 0 ? (
                  <tr><td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">No records</td></tr>
                ) : visible.map(r => {
                  const lastTech = r.doses.filter(d => d.completed && d.technician_name)
                    .sort((a,b) => (b.date_given ?? '').localeCompare(a.date_given ?? ''))[0]?.technician_name ?? '—';
                  return (
                    <tr key={r.id} className={`border-b border-border ${
                      r.completed ? 'bg-[hsl(var(--success))]/5'
                      : r.is_missed ? 'bg-destructive/8'
                      : r.is_due_now ? 'bg-primary/8'
                      : ''}`}>
                      <td className="px-3 py-2 whitespace-nowrap font-medium">{r.patient_name}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{r.patient_phone ?? '—'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.injection_name}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.strength ?? '—'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.route ?? '—'}</td>
                      <td className="px-3 py-2 text-center tabular-nums text-[hsl(var(--success))] font-semibold">{r.doses_given_count}</td>
                      <td className="px-3 py-2 text-center tabular-nums font-semibold">{r.total_prescribed - r.doses_given_count}</td>
                      <td className="px-3 py-2 text-center tabular-nums font-semibold">{r.pct}%</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {r.completed
                          ? <span className="text-[hsl(var(--success))] font-medium">Completed</span>
                          : r.is_missed
                            ? <span className="text-destructive font-bold">⚠ Missed</span>
                            : r.is_due_now
                              ? <span className="text-primary font-bold animate-pulse">⚡ Due Now</span>
                              : r.next_injection_date === today
                                ? <span className="text-primary font-medium">Due Today</span>
                                : r.days_overdue > 0
                                  ? <span className="text-destructive font-medium">{r.days_overdue}d Overdue</span>
                                  : <span className="text-muted-foreground">Scheduled</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground tabular-nums">
                        {r.next_scheduled_datetime
                          ? `${toDateStr(new Date(r.next_scheduled_datetime))} ${toTimeStr(new Date(r.next_scheduled_datetime))}`
                          : r.next_injection_date || '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{lastTech}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ── One-tap Dose Given confirm dialog ──────────────────────────── */}
      <Dialog open={!!confirmDose} onOpenChange={o => { if (!o) setConfirmDose(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-balance">
              <Syringe className="h-4 w-4 text-primary shrink-0" />
              Confirm Dose {confirmDose?.dose.dose_number} Given
            </DialogTitle>
          </DialogHeader>
          {confirmDose && (
            <div className="space-y-3 py-1">
              <div className="rounded-md bg-muted/40 p-3 space-y-1.5 text-sm">
                <div className="flex gap-2"><span className="text-muted-foreground w-24 shrink-0">Patient:</span><span className="font-medium">{confirmDose.inj.patient_name}</span></div>
                <div className="flex gap-2"><span className="text-muted-foreground w-24 shrink-0">Injection:</span><span className="font-medium">{confirmDose.inj.injection_name} {confirmDose.inj.strength && `· ${confirmDose.inj.strength}`}</span></div>
                <div className="flex gap-2"><span className="text-muted-foreground w-24 shrink-0">Dose:</span><span>{confirmDose.dose.dose_number} of {confirmDose.inj.total_prescribed}</span></div>
                {confirmDose.dose.scheduled_datetime && (
                  <div className="flex gap-2"><span className="text-muted-foreground w-24 shrink-0">Scheduled:</span>
                    <span className="tabular-nums">{toDateStr(new Date(confirmDose.dose.scheduled_datetime))} @ {toTimeStr(new Date(confirmDose.dose.scheduled_datetime))}</span>
                  </div>
                )}
              </div>
              <div className="rounded-md bg-primary/8 border border-primary/20 p-3 text-sm space-y-1">
                <p className="font-semibold text-primary text-xs uppercase tracking-wide">Auto-recorded</p>
                <div className="flex gap-2"><span className="text-muted-foreground w-24 shrink-0">Date/Time:</span><span className="tabular-nums font-medium">{new Date().toLocaleString()}</span></div>
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-24 shrink-0">Technician:</span>
                  <span className="font-medium flex items-center gap-1">
                    <User className="h-3 w-3" />{profile?.full_name ?? profile?.username ?? 'You'}
                  </span>
                </div>
              </div>
              {confirmDose.dose.dose_number === 1 && !confirmDose.inj.first_dose_datetime && confirmDose.inj.frequency && (
                <div className="rounded-md bg-[hsl(var(--success))]/10 border border-[hsl(var(--success))]/20 px-3 py-2 text-xs text-[hsl(var(--success))] font-medium">
                  <Clock className="h-3 w-3 inline mr-1" />
                  First dose — all future dose times will be auto-scheduled from now.
                </div>
              )}
              {confirmDose.inj.doses_given_count + 1 >= confirmDose.inj.total_prescribed && (
                <div className="flex items-center gap-2 text-sm text-[hsl(var(--success))] font-medium rounded-md bg-[hsl(var(--success))]/10 px-3 py-2">
                  <CheckCircle className="h-4 w-4 shrink-0" />
                  Final dose — course will be marked complete.
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmDose(null)}>Cancel</Button>
            <Button onClick={handleDoseGiven} disabled={saving} className="gap-2">
              <Syringe className="h-4 w-4" />
              {saving ? 'Recording…' : '✓ Dose Given'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* ── Delete Injection confirm dialog ────────────────────────────── */}
      <Dialog open={!!confirmDelete} onOpenChange={o => { if (!o) setConfirmDelete(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-balance text-destructive">
              <Trash2 className="h-4 w-4 shrink-0" />
              Futa Rekodi ya Sindano
            </DialogTitle>
          </DialogHeader>
          {confirmDelete && (
            <div className="space-y-3 py-1">
              <div className="rounded-md bg-destructive/8 border border-destructive/20 p-3 text-sm space-y-1.5">
                <div className="flex gap-2"><span className="text-muted-foreground w-24 shrink-0">Mgonjwa:</span><span className="font-medium">{confirmDelete.patient}</span></div>
                <div className="flex gap-2"><span className="text-muted-foreground w-24 shrink-0">Sindano:</span><span className="font-medium">{confirmDelete.name}</span></div>
              </div>
              <p className="text-sm text-muted-foreground">
                Rekodi hii na dozi zake zote zitafutwa kabisa. Kitendo hiki hakiwezi kurudishwa.
              </p>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>Ghairi</Button>
            <Button variant="destructive" onClick={handleDeleteInjection} disabled={deleting} className="gap-2">
              <Trash2 className="h-4 w-4" />
              {deleting ? 'Inafuta…' : 'Futa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
