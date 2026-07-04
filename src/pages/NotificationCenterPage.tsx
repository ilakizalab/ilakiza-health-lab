/**
 * NotificationCenterPage — Patient Communication Dashboard
 * Tabs: All Messages · SMS History · WhatsApp History · Statistics
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  MessageSquare, MessageCircle, Bell, Search,
  RefreshCw, CheckCircle2, XCircle, Clock,
  Send, Paperclip, TrendingUp, BarChart3,
  Filter,
} from 'lucide-react';
import type { PatientNotification, NotificationType, NotificationStatus } from '@/types/types';

// ── Status badge helpers ─────────────────────────────────────────────────────
const STATUS_CONFIG: Record<NotificationStatus, { label: string; icon: React.ElementType; cls: string }> = {
  pending:   { label: 'Pending',   icon: Clock,        cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' },
  sent:      { label: 'Sent',      icon: Send,         cls: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' },
  delivered: { label: 'Delivered', icon: CheckCircle2, cls: 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]' },
  failed:    { label: 'Failed',    icon: XCircle,      cls: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' },
};

function StatusBadge({ status }: { status: NotificationStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.cls}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function TypeBadge({ type }: { type: NotificationType }) {
  if (type === 'sms') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">
        <MessageSquare className="w-3 h-3" />SMS
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
      <MessageCircle className="w-3 h-3" />WhatsApp
    </span>
  );
}

// ── Notification row ─────────────────────────────────────────────────────────
function NotifRow({ n }: { n: PatientNotification }) {
  const date = new Date(n.sent_at).toLocaleString();
  return (
    <tr className="border-b border-border last:border-0 hover:bg-muted/40 transition-colors">
      <td className="px-3 py-3 text-sm font-medium whitespace-nowrap">
        {n.patient?.full_name ?? '—'}
        <div className="text-xs text-muted-foreground font-normal">{n.patient?.patient_id ?? ''}</div>
      </td>
      <td className="px-3 py-3 text-sm whitespace-nowrap">{n.phone}</td>
      <td className="px-3 py-3 whitespace-nowrap"><TypeBadge type={n.type} /></td>
      <td className="px-3 py-3 text-sm max-w-xs">
        <p className="line-clamp-2 text-muted-foreground text-xs">{n.message}</p>
        {n.has_attachment && (
          <span className="inline-flex items-center gap-0.5 text-xs text-blue-600 mt-0.5">
            <Paperclip className="w-3 h-3" />PDF attached
          </span>
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap"><StatusBadge status={n.delivery_status} /></td>
      <td className="px-3 py-3 text-xs text-muted-foreground whitespace-nowrap">{date}</td>
    </tr>
  );
}

// ── Skeleton rows ────────────────────────────────────────────────────────────
function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 6 }).map((_, i) => (
        <tr key={i} className="border-b border-border">
          {Array.from({ length: 6 }).map((_, j) => (
            <td key={j} className="px-3 py-3">
              <Skeleton className="h-4 w-full bg-muted" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

// ── Stat card ────────────────────────────────────────────────────────────────
function StatCard({
  label, value, icon: Icon, cls,
}: { label: string; value: number | string; icon: React.ElementType; cls: string }) {
  return (
    <Card className="border border-border h-full">
      <CardContent className="p-4 flex items-center gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${cls}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold tabular-nums">{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function NotificationCenterPage() {
  const [notifications, setNotifications] = useState<PatientNotification[]>([]);
  const [loading, setLoading]             = useState(true);
  const [refreshing, setRefreshing]       = useState(false);

  // Filters
  const [search, setSearch]               = useState('');
  const [filterStatus, setFilterStatus]   = useState<string>('all');
  const [filterType, setFilterType]       = useState<string>('all');

  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const { data, error } = await supabase
        .from('patient_notifications')
        .select('*, patient:patients(full_name, patient_id)')
        .order('sent_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      setNotifications(Array.isArray(data) ? (data as PatientNotification[]) : []);
    } catch (err: unknown) {
      toast.error(`Failed to load notifications: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadNotifications(); }, [loadNotifications]);

  // ── Derived data ──────────────────────────────────────────────────────────
  const smsList  = notifications.filter(n => n.type === 'sms');
  const waList   = notifications.filter(n => n.type === 'whatsapp');

  const totalSms  = smsList.length;
  const totalWa   = waList.length;
  const totalSent = notifications.filter(n => n.delivery_status === 'sent' || n.delivery_status === 'delivered').length;
  const totalFail = notifications.filter(n => n.delivery_status === 'failed').length;
  const successRate = notifications.length > 0
    ? Math.round((totalSent / notifications.length) * 100)
    : 0;

  const applyFilters = (list: PatientNotification[]) => {
    let result = list;
    if (filterStatus !== 'all') result = result.filter(n => n.delivery_status === filterStatus);
    if (filterType   !== 'all') result = result.filter(n => n.type === filterType);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(n =>
        (n.patient?.full_name ?? '').toLowerCase().includes(q) ||
        n.phone.includes(q) ||
        n.message.toLowerCase().includes(q),
      );
    }
    return result;
  };

  const filteredAll  = applyFilters(notifications);
  const filteredSms  = applyFilters(smsList);
  const filteredWa   = applyFilters(waList);

  // ── Filter bar (shared) ───────────────────────────────────────────────────
  const FilterBar = ({ showTypeFilter = true }: { showTypeFilter?: boolean }) => (
    <div className="flex flex-col md:flex-row gap-2 mb-4">
      <div className="relative flex-1 min-w-0">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          className="pl-9"
          placeholder="Search by patient name, phone, or message…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>
      <div className="flex gap-2 shrink-0">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-36">
            <Filter className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="sent">Sent</SelectItem>
            <SelectItem value="delivered">Delivered</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>
        {showTypeFilter && (
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="sms">SMS</SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );

  // ── Notification table ────────────────────────────────────────────────────
  const NotifTable = ({ rows }: { rows: PatientNotification[] }) => (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40">
            <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Patient</th>
            <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Phone</th>
            <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Type</th>
            <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground">Message</th>
            <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Status</th>
            <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Sent At</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <SkeletonRows />
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-3 py-12 text-center text-sm text-muted-foreground">
                No notifications found.
              </td>
            </tr>
          ) : (
            rows.map(n => <NotifRow key={n.id} n={n} />)
          )}
        </tbody>
      </table>
    </div>
  );

  // ── Statistics tab ────────────────────────────────────────────────────────
  // Build simple daily bar data (last 7 days)
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().slice(0, 10);
  });

  const barData = last7.map(day => ({
    day: day.slice(5),   // MM-DD
    sms: smsList.filter(n => n.sent_at.startsWith(day)).length,
    wa:  waList.filter(n => n.sent_at.startsWith(day)).length,
  }));

  const barMax = Math.max(...barData.map(d => d.sms + d.wa), 1);

  return (
    <MainLayout>
      <div className="flex flex-col gap-6 p-4 md:p-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <PageHeader
            title="Notification Center"
            subtitle="SMS &amp; WhatsApp communication history"
            icon={Bell}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadNotifications(true)}
            disabled={refreshing}
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Total SMS Sent"       value={totalSms}   icon={MessageSquare}  cls="bg-primary/10 text-primary" />
          <StatCard label="Total WhatsApp Sent"  value={totalWa}    icon={MessageCircle}  cls="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" />
          <StatCard label="Delivery Success Rate" value={`${successRate}%`} icon={TrendingUp} cls="bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]" />
          <StatCard label="Failed Deliveries"    value={totalFail}  icon={XCircle}        cls="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" />
        </div>

        {/* Tabs */}
        <Tabs defaultValue="all" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="all" className="gap-1.5">
              <Bell className="w-3.5 h-3.5" />
              All Messages
              <Badge variant="secondary" className="text-xs ml-1">{notifications.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="sms" className="gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              SMS
              <Badge variant="secondary" className="text-xs ml-1">{smsList.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="whatsapp" className="gap-1.5">
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
              <Badge variant="secondary" className="text-xs ml-1">{waList.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="stats" className="gap-1.5">
              <BarChart3 className="w-3.5 h-3.5" />
              Statistics
            </TabsTrigger>
          </TabsList>

          {/* ALL */}
          <TabsContent value="all">
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Bell className="w-4 h-4 text-primary" />
                  All Messages
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <FilterBar showTypeFilter />
                <NotifTable rows={filteredAll} />
                {filteredAll.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-3 text-right">
                    Showing {filteredAll.length} of {notifications.length} messages
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* SMS */}
          <TabsContent value="sms">
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-primary" />
                  SMS History
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <FilterBar showTypeFilter={false} />
                <NotifTable rows={filteredSms} />
                {filteredSms.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-3 text-right">
                    Showing {filteredSms.length} of {smsList.length} SMS messages
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* WhatsApp */}
          <TabsContent value="whatsapp">
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-green-600" />
                  WhatsApp History
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <FilterBar showTypeFilter={false} />
                <NotifTable rows={filteredWa} />
                {filteredWa.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-3 text-right">
                    Showing {filteredWa.length} of {waList.length} WhatsApp messages
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Statistics */}
          <TabsContent value="stats">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* Delivery breakdown */}
              <Card className="border border-border h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-primary" />
                    Delivery Status Breakdown
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(['sent', 'delivered', 'pending', 'failed'] as NotificationStatus[]).map(status => {
                    const count = notifications.filter(n => n.delivery_status === status).length;
                    const pct   = notifications.length > 0 ? Math.round((count / notifications.length) * 100) : 0;
                    const cfg   = STATUS_CONFIG[status];
                    const Icon  = cfg.icon;
                    return (
                      <div key={status}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="flex items-center gap-1.5 text-sm font-medium">
                            <Icon className="w-4 h-4" />
                            {cfg.label}
                          </span>
                          <span className="text-sm tabular-nums font-semibold">{count} <span className="text-muted-foreground font-normal">({pct}%)</span></span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              {/* Channel breakdown */}
              <Card className="border border-border h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-primary" />
                    Channel Usage
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between mb-1">
                        <span className="text-sm font-medium">SMS</span>
                        <span className="text-sm tabular-nums font-semibold">{totalSms}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-500"
                          style={{ width: notifications.length > 0 ? `${Math.round((totalSms / notifications.length) * 100)}%` : '0%' }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-green-100 dark:bg-green-900/30 flex items-center justify-center shrink-0">
                      <MessageCircle className="w-5 h-5 text-green-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between mb-1">
                        <span className="text-sm font-medium">WhatsApp</span>
                        <span className="text-sm tabular-nums font-semibold">{totalWa}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-green-500 transition-all duration-500"
                          style={{ width: notifications.length > 0 ? `${Math.round((totalWa / notifications.length) * 100)}%` : '0%' }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-border grid grid-cols-2 gap-3 text-center">
                    <div>
                      <p className="text-2xl font-bold tabular-nums">{notifications.length}</p>
                      <p className="text-xs text-muted-foreground">Total Sent</p>
                    </div>
                    <div>
                      <p className="text-2xl font-bold tabular-nums text-[hsl(var(--success))]">{successRate}%</p>
                      <p className="text-xs text-muted-foreground">Success Rate</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Last 7 days chart */}
              <Card className="border border-border md:col-span-2">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-primary" />
                    Notifications — Last 7 Days
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-end gap-2 h-40">
                    {barData.map(d => {
                      const total = d.sms + d.wa;
                      return (
                        <div key={d.day} className="flex-1 min-w-0 flex flex-col items-center gap-1">
                          <span className="text-xs tabular-nums text-muted-foreground">{total > 0 ? total : ''}</span>
                          <div className="w-full rounded-t-md bg-muted overflow-hidden flex flex-col-reverse" style={{ height: '112px' }}>
                            <div className="w-full bg-green-500 transition-all duration-500" style={{ height: `${Math.round((d.wa / barMax) * 100)}%` }} />
                            <div className="w-full bg-primary transition-all duration-500" style={{ height: `${Math.round((d.sms / barMax) * 100)}%` }} />
                          </div>
                          <span className="text-xs text-muted-foreground whitespace-nowrap">{d.day}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-4 mt-3 justify-center">
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="w-3 h-3 rounded-sm bg-primary inline-block" />SMS
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="w-3 h-3 rounded-sm bg-green-500 inline-block" />WhatsApp
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </MainLayout>
  );
}
