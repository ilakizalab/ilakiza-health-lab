/**
 * PatientNotificationLog — shows all notifications sent to a specific patient.
 * Used inside PatientDetailPage.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Bell, MessageSquare, MessageCircle,
  Search, CheckCircle2, XCircle, Clock, Send, Paperclip,
} from 'lucide-react';
import type { PatientNotification, NotificationType, NotificationStatus } from '@/types/types';

const STATUS_CFG: Record<NotificationStatus, { label: string; icon: React.ElementType; cls: string }> = {
  pending:   { label: 'Pending',   icon: Clock,        cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' },
  sent:      { label: 'Sent',      icon: Send,         cls: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' },
  delivered: { label: 'Delivered', icon: CheckCircle2, cls: 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]' },
  failed:    { label: 'Failed',    icon: XCircle,      cls: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' },
};

function StatusPill({ status }: { status: NotificationStatus }) {
  const cfg = STATUS_CFG[status] ?? STATUS_CFG.pending;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.cls}`}>
      <Icon className="w-3 h-3" />{cfg.label}
    </span>
  );
}

function TypePill({ type }: { type: NotificationType }) {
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

interface Props {
  patientId: string;
}

export default function PatientNotificationLog({ patientId }: Props) {
  const [logs,    setLogs]    = useState<PatientNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [search,  setSearch]  = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterType,   setFilterType]   = useState<string>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('patient_notifications')
        .select('*')
        .eq('patient_id', patientId)
        .order('sent_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      setLogs(Array.isArray(data) ? (data as PatientNotification[]) : []);
    } catch (err: unknown) {
      toast.error(`Failed to load notification logs: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => { load(); }, [load]);

  const filtered = logs.filter(n => {
    if (filterStatus !== 'all' && n.delivery_status !== filterStatus) return false;
    if (filterType   !== 'all' && n.type            !== filterType)   return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!n.message.toLowerCase().includes(q) && !n.phone.includes(q)) return false;
    }
    return true;
  });

  return (
    <Card className="border border-border">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
          <Bell className="w-4 h-4" />
          Notification Logs
          {!loading && <Badge variant="secondary" className="text-xs">{logs.length}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        {/* Filters */}
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <Input
              className="pl-8 h-8 text-sm"
              placeholder="Search message or phone…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="flex gap-2 shrink-0">
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-32 h-8 text-xs">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="sms">SMS</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-32 h-8 text-xs">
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
          </div>
        </div>

        {/* Table */}
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Type</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">Message</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Status</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">Sent At</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1,2,3].map(i => (
                  <tr key={i} className="border-b border-border">
                    {[1,2,3,4].map(j => (
                      <td key={j} className="px-3 py-2"><Skeleton className="h-4 w-full bg-muted" /></td>
                    ))}
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-xs text-muted-foreground">
                    {logs.length === 0
                      ? 'No notifications have been sent to this patient yet.'
                      : 'No notifications match the current filters.'
                    }
                  </td>
                </tr>
              ) : (
                filtered.map(n => (
                  <tr key={n.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-2 whitespace-nowrap"><TypePill type={n.type} /></td>
                    <td className="px-3 py-2 max-w-xs">
                      <p className="text-xs text-muted-foreground line-clamp-2">{n.message}</p>
                      {n.has_attachment && (
                        <span className="inline-flex items-center gap-0.5 text-xs text-blue-600 mt-0.5">
                          <Paperclip className="w-3 h-3" />PDF
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap"><StatusPill status={n.delivery_status} /></td>
                    <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(n.sent_at).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > 0 && (
          <p className="text-xs text-muted-foreground text-right">
            {filtered.length} of {logs.length} entries
          </p>
        )}
      </CardContent>
    </Card>
  );
}
