/**
 * MedicationWidget
 *
 * Dashboard card showing:
 *  - Due Now   (scheduled_at within next 2 hours, still pending)
 *  - Upcoming  (scheduled_at > 2h from now, still pending)
 *  - Missed    (scheduled_at < now, still pending)
 *  - Completed (given today)
 *
 * Branch-aware via useBranch().
 */
import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Pill, Clock, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';
import { useBranch } from '@/contexts/BranchContext';
import type { MedicineDose } from '@/types/types';

interface DoseCounts {
  dueNow: number;
  upcoming: number;
  missed: number;
  completedToday: number;
}

export default function MedicationWidget() {
  const { selectedBranchId } = useBranch();
  const [counts, setCounts] = useState<DoseCounts>({ dueNow: 0, upcoming: 0, missed: 0, completedToday: 0 });
  const [loading, setLoading] = useState(true);

  const fetchCounts = useCallback(async () => {
    setLoading(true);
    try {
      const now = new Date();
      const soon = new Date(now.getTime() + 2 * 60 * 60 * 1000); // +2 hours
      const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date(now); todayEnd.setHours(23, 59, 59, 999);

      let q = supabase.from('medicine_doses').select('*');
      if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
      const { data, error } = await q;
      if (error) throw error;

      const doses = (data ?? []) as MedicineDose[];
      const nowISO = now.toISOString();
      const soonISO = soon.toISOString();
      const todayStartISO = todayStart.toISOString();
      const todayEndISO = todayEnd.toISOString();

      const dueNow = doses.filter(d =>
        d.status === 'pending' &&
        d.scheduled_at <= soonISO &&
        d.scheduled_at >= nowISO
      ).length;

      const upcoming = doses.filter(d =>
        d.status === 'pending' && d.scheduled_at > soonISO
      ).length;

      const missed = doses.filter(d =>
        d.status === 'pending' && d.scheduled_at < nowISO
      ).length;

      const completedToday = doses.filter(d =>
        d.status === 'given' &&
        d.given_at != null &&
        d.given_at >= todayStartISO &&
        d.given_at <= todayEndISO
      ).length;

      setCounts({ dueNow, upcoming, missed, completedToday });
    } catch {
      // silent — widget is non-critical
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => { fetchCounts(); }, [fetchCounts]);

  const tiles = [
    {
      label: 'Due Now',
      value: counts.dueNow,
      icon: AlertTriangle,
      color: counts.dueNow > 0 ? 'text-amber-500' : 'text-muted-foreground',
      bg: counts.dueNow > 0 ? 'bg-amber-50 border-amber-200' : 'bg-muted/40 border-border',
    },
    {
      label: 'Upcoming',
      value: counts.upcoming,
      icon: Clock,
      color: 'text-primary',
      bg: 'bg-muted/40 border-border',
    },
    {
      label: 'Missed',
      value: counts.missed,
      icon: XCircle,
      color: counts.missed > 0 ? 'text-red-500' : 'text-muted-foreground',
      bg: counts.missed > 0 ? 'bg-red-50 border-red-200' : 'bg-muted/40 border-border',
    },
    {
      label: 'Given Today',
      value: counts.completedToday,
      icon: CheckCircle,
      color: 'text-green-600',
      bg: 'bg-muted/40 border-border',
    },
  ];

  return (
    <Card className="border border-border shadow-sm">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Pill className="w-4 h-4 text-primary" />
            Medication Doses
          </CardTitle>
          <Link to="/drug-dispensing">
            <Button variant="ghost" size="sm" className="h-7 text-xs font-bold text-primary hover:bg-primary/10">
              View MAR
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {[1,2,3,4].map(i => <Skeleton key={i} className="h-16 w-full" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {tiles.map(tile => (
              <div key={tile.label} className={`rounded-lg border p-3 flex flex-col gap-1 ${tile.bg}`}>
                <div className="flex items-center gap-1.5">
                  <tile.icon className={`w-3.5 h-3.5 shrink-0 ${tile.color}`} />
                  <span className="text-xs text-muted-foreground">{tile.label}</span>
                </div>
                <span className={`text-2xl font-bold tabular-nums ${tile.color}`}>
                  {tile.value}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
