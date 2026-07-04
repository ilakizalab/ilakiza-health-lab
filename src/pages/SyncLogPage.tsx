import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, CheckCircle2, XCircle, AlertTriangle, Wifi, WifiOff, Database, Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/db/supabase';
import { offlineDB, type LocalSyncLog } from '@/lib/offlineDB';
import { useOffline } from '@/contexts/OfflineContext';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

interface RemoteSyncLog {
  id: string;
  synced_at: string;
  username: string | null;
  table_name: string;
  operation: string;
  row_id: string;
  status: 'success' | 'failed' | 'dropped';
  error_message: string | null;
  retries: number;
  device_info: string | null;
}

type LogEntry = {
  id: string;
  syncedAt: string;
  username: string;
  tableName: string;
  operation: string;
  rowId: string;
  status: 'success' | 'failed' | 'dropped';
  errorMessage: string | null;
  retries: number;
  source: 'remote' | 'local';
};

const TABLE_LABELS: Record<string, string> = {
  patients: 'Patients',
  test_orders: 'Test Orders',
  bills: 'Bills',
  other_payments: 'Other Payments',
  expenses: 'Expenses',
  test_types: 'Test Catalog',
};

const STATUS_CONFIG = {
  success: { label: 'Success', icon: CheckCircle2, classes: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400' },
  failed:  { label: 'Failed',  icon: XCircle,      classes: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400' },
  dropped: { label: 'Dropped', icon: AlertTriangle, classes: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400' },
};

const OP_CLASSES: Record<string, string> = {
  insert: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  update: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  delete: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
};

function formatDate(ts: string | number): string {
  const d = new Date(typeof ts === 'number' ? ts : ts);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export default function SyncLogPage() {
  const { isOnline, isSyncing, pendingCount, syncNow, recentLogs } = useOffline();
  const { profile } = useAuth();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterTable, setFilterTable] = useState<string>('all');
  const [stats, setStats] = useState({ total: 0, success: 0, failed: 0, dropped: 0 });

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const combined: LogEntry[] = [];

    // Load from Supabase if online and admin
    if (isOnline && profile?.role === 'admin') {
      const { data } = await supabase
        .from('offline_sync_logs')
        .select('*')
        .order('synced_at', { ascending: false })
        .limit(500);
      if (data) {
        (data as RemoteSyncLog[]).forEach((r) => {
          combined.push({
            id: r.id,
            syncedAt: r.synced_at,
            username: r.username ?? '—',
            tableName: r.table_name,
            operation: r.operation,
            rowId: r.row_id,
            status: r.status,
            errorMessage: r.error_message,
            retries: r.retries,
            source: 'remote',
          });
        });
      }
    }

    // Merge local logs (may have entries not yet pushed or when offline)
    const local: LocalSyncLog[] = await offlineDB.syncLogs.orderBy('syncedAt').reverse().limit(200).toArray();
    const remoteIds = new Set(combined.map((e) => e.rowId + e.tableName + e.syncedAt));
    local.forEach((l) => {
      const key = l.rowId + l.tableName + new Date(l.syncedAt).toISOString();
      if (!remoteIds.has(key)) {
        combined.push({
          id: String(l.id ?? Math.random()),
          syncedAt: new Date(l.syncedAt).toISOString(),
          username: l.username ?? '—',
          tableName: l.tableName,
          operation: l.operation,
          rowId: l.rowId,
          status: l.status,
          errorMessage: l.errorMessage ?? null,
          retries: l.retries,
          source: 'local',
        });
      }
    });

    // Sort by date desc
    combined.sort((a, b) => new Date(b.syncedAt).getTime() - new Date(a.syncedAt).getTime());
    setLogs(combined);

    // Stats
    const s = combined.reduce(
      (acc, l) => {
        acc.total++;
        acc[l.status]++;
        return acc;
      },
      { total: 0, success: 0, failed: 0, dropped: 0 }
    );
    setStats(s);
    setLoading(false);
  }, [isOnline, profile]);

  useEffect(() => { loadLogs(); }, [loadLogs, recentLogs]);

  const filtered = logs.filter((l) => {
    if (filterStatus !== 'all' && l.status !== filterStatus) return false;
    if (filterTable !== 'all' && l.tableName !== filterTable) return false;
    return true;
  });

  const uniqueTables = [...new Set(logs.map((l) => l.tableName))].sort();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Database className="w-5 h-5 text-primary" />
            Offline Sync Log
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Complete history of offline data synchronisation activity
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold',
            isOnline ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400'
                     : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400'
          )}>
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
          {pendingCount > 0 && (
            <Button
              size="sm"
              onClick={syncNow}
              disabled={isSyncing || !isOnline}
              className="gap-2"
            >
              <RefreshCw className={cn('w-4 h-4', isSyncing && 'animate-spin')} />
              {isSyncing ? 'Syncing…' : `Sync Now (${pendingCount})`}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={loadLogs} disabled={loading} className="gap-2">
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Events', value: stats.total, icon: Clock, cls: 'text-foreground', bg: 'bg-card' },
          { label: 'Successful', value: stats.success, icon: CheckCircle2, cls: 'text-emerald-700 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-900/20' },
          { label: 'Failed', value: stats.failed, icon: XCircle, cls: 'text-red-700 dark:text-red-400', bg: 'bg-red-50 dark:bg-red-900/20' },
          { label: 'Dropped', value: stats.dropped, icon: AlertTriangle, cls: 'text-amber-700 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-900/20' },
        ].map((s) => (
          <Card key={s.label} className={cn('h-full', s.bg)}>
            <CardContent className="p-4 flex items-center gap-3">
              <s.icon className={cn('w-8 h-8 shrink-0', s.cls)} />
              <div>
                <p className="text-2xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Pending queue card */}
      {pendingCount > 0 && (
        <Card className="border-amber-300 bg-amber-50 dark:bg-amber-900/10 dark:border-amber-700">
          <CardContent className="p-4 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-400 flex-1">
              {pendingCount} record{pendingCount !== 1 ? 's' : ''} pending sync
              {!isOnline ? ' — connect to the internet to sync' : ''}
            </p>
            {isOnline && (
              <Button size="sm" onClick={syncNow} disabled={isSyncing} className="gap-2 shrink-0">
                <RefreshCw className={cn('w-3.5 h-3.5', isSyncing && 'animate-spin')} />
                Sync Now
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Log table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
            <CardTitle className="text-sm font-bold">Sync Activity</CardTitle>
            <div className="flex items-center gap-2">
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="h-8 text-xs w-32">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="success">Success</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                  <SelectItem value="dropped">Dropped</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterTable} onValueChange={setFilterTable}>
                <SelectTrigger className="h-8 text-xs w-36">
                  <SelectValue placeholder="Table" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Tables</SelectItem>
                  {uniqueTables.map((t) => (
                    <SelectItem key={t} value={t}>{TABLE_LABELS[t] ?? t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Time</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">User</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Table</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Operation</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Status</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Retries</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Row ID</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Source</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="border-b border-border">
                      {Array.from({ length: 8 }).map((__, j) => (
                        <td key={j} className="px-4 py-2.5">
                          <div className="h-3 bg-muted rounded animate-pulse w-16" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                      No sync events found
                    </td>
                  </tr>
                ) : (
                  filtered.map((log) => {
                    const sc = STATUS_CONFIG[log.status];
                    const StatusIcon = sc.icon;
                    return (
                      <tr key={log.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-muted-foreground">{formatDate(log.syncedAt)}</td>
                        <td className="px-4 py-2.5 font-semibold text-foreground">{log.username}</td>
                        <td className="px-4 py-2.5 text-foreground">{TABLE_LABELS[log.tableName] ?? log.tableName}</td>
                        <td className="px-4 py-2.5">
                          <Badge className={cn('text-[10px] capitalize px-2', OP_CLASSES[log.operation])}>
                            {log.operation}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={cn('flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold', sc.classes)}>
                            <StatusIcon className="w-3 h-3" />
                            {sc.label}
                          </span>
                          {log.errorMessage && (
                            <p className="text-red-600 dark:text-red-400 text-[10px] mt-0.5 max-w-[200px] truncate" title={log.errorMessage}>
                              {log.errorMessage}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center text-muted-foreground">{log.retries}</td>
                        <td className="px-4 py-2.5 font-mono text-muted-foreground">{log.rowId.slice(0, 8)}…</td>
                        <td className="px-4 py-2.5">
                          <Badge variant="outline" className="text-[10px]">
                            {log.source === 'remote' ? '☁ Remote' : '📱 Local'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
