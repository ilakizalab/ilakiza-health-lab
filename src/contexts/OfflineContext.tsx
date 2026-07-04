import {
  createContext, useContext, useEffect, useState, useCallback,
  useRef, type ReactNode,
} from 'react';
import { supabase } from '@/db/supabase';
import { offlineDB, type LocalSyncLog } from '@/lib/offlineDB';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface OfflineContextType {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  syncNow: () => Promise<void>;
  recentLogs: LocalSyncLog[];
}

const OfflineContext = createContext<OfflineContextType>({
  isOnline: navigator.onLine,
  isSyncing: false,
  pendingCount: 0,
  syncNow: async () => {},
  recentLogs: [],
});

export function OfflineProvider({ children }: { children: ReactNode }) {
  const [isOnline, setIsOnline]         = useState(navigator.onLine);
  const [isSyncing, setIsSyncing]       = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [recentLogs, setRecentLogs]     = useState<LocalSyncLog[]>([]);
  const syncRef = useRef(false);
  const { profile } = useAuth();

  const refreshPendingCount = useCallback(async () => {
    const count = await offlineDB.syncQueue.count();
    setPendingCount(count);
  }, []);

  const refreshRecentLogs = useCallback(async () => {
    const logs = await offlineDB.syncLogs
      .orderBy('syncedAt')
      .reverse()
      .limit(100)
      .toArray();
    setRecentLogs(logs);
  }, []);

  /** Write one entry to local syncLogs + Supabase offline_sync_logs */
  const writeLog = useCallback(async (entry: Omit<LocalSyncLog, 'id'>) => {
    await offlineDB.syncLogs.add(entry);
    // Fire-and-forget to Supabase — don't block sync
    supabase.from('offline_sync_logs').insert({
      synced_at:     new Date(entry.syncedAt).toISOString(),
      user_id:       profile?.id ?? null,
      username:      entry.username ?? profile?.username ?? null,
      table_name:    entry.tableName,
      operation:     entry.operation,
      row_id:        entry.rowId,
      status:        entry.status,
      error_message: entry.errorMessage ?? null,
      retries:       entry.retries,
      device_info:   navigator.userAgent.slice(0, 200),
    }).then(({ error }) => {
      if (error) console.warn('[SyncLog] Failed to write remote log:', error.message);
    });
  }, [profile]);

  /** Seed local cache with latest Supabase data when online */
  const seedLocalCache = useCallback(async () => {
    try {
      const [{ data: patients }, { data: testTypes }, { data: testOrders }, { data: bills }] =
        await Promise.all([
          supabase.from('patients').select('*').order('created_at', { ascending: false }).limit(500),
          supabase.from('test_types').select('*').eq('is_active', true),
          supabase.from('test_orders').select('*').order('ordered_at', { ascending: false }).limit(1000),
          supabase.from('bills').select('*').order('created_at', { ascending: false }).limit(500),
        ]);

      if (patients) await offlineDB.patients.bulkPut(patients.map(p => ({ ...p, _synced: true })));
      if (testTypes) await offlineDB.testTypes.bulkPut(testTypes.map(t => ({ ...t, _synced: true } as Parameters<typeof offlineDB.testTypes.put>[0])));
      if (testOrders) await offlineDB.testOrders.bulkPut(testOrders.map(o => ({ ...o, _synced: true })));
      if (bills) await offlineDB.bills.bulkPut(bills.map(b => ({ ...b, _synced: true })));
    } catch (e) {
      console.warn('Cache seed failed:', e);
    }
  }, []);

  /** Process the sync queue — replay queued ops to Supabase */
  const syncNow = useCallback(async () => {
    if (syncRef.current || !navigator.onLine) return;
    syncRef.current = true;
    setIsSyncing(true);

    try {
      const items = await offlineDB.syncQueue.orderBy('createdAt').toArray();
      if (items.length === 0) {
        setIsSyncing(false);
        syncRef.current = false;
        return;
      }

      let successCount = 0;
      const failedCount = { n: 0 };

      for (const item of items) {
        let logStatus: LocalSyncLog['status'] = 'success';
        let errorMsg: string | undefined;

        try {
          if (item.operation === 'insert') {
            const { error } = await supabase.from(item.table).upsert(item.payload as Record<string, unknown>);
            if (error) throw error;
          } else if (item.operation === 'update') {
            const { id, ...rest } = item.payload as Record<string, unknown>;
            const { error } = await supabase.from(item.table).update(rest).eq('id', id);
            if (error) throw error;
          } else if (item.operation === 'delete') {
            const { error } = await supabase.from(item.table).delete().eq('id', item.rowId);
            if (error) throw error;
          }
          await offlineDB.syncQueue.delete(item.id!);
          successCount++;
        } catch (e) {
          errorMsg = e instanceof Error ? e.message : String(e);
          console.error(`Sync failed for ${item.table}:`, e);
          await offlineDB.syncQueue.update(item.id!, { retries: item.retries + 1 });
          failedCount.n++;

          if (item.retries >= 4) {
            logStatus = 'dropped';
            await offlineDB.syncQueue.delete(item.id!);
            console.error('Dropping item after 5 retries:', item);
          } else {
            logStatus = 'failed';
          }
        }

        await writeLog({
          syncedAt:     Date.now(),
          tableName:    item.table,
          operation:    item.operation,
          rowId:        item.rowId,
          status:       logStatus,
          errorMessage: errorMsg,
          retries:      item.retries,
          username:     profile?.username ?? undefined,
        });
      }

      if (successCount > 0) {
        toast.success(`Synced ${successCount} record${successCount !== 1 ? 's' : ''} to server`);
        await seedLocalCache();
      }
      if (failedCount.n > 0) {
        toast.error(`${failedCount.n} record${failedCount.n !== 1 ? 's' : ''} failed to sync`);
      }
    } finally {
      syncRef.current = false;
      setIsSyncing(false);
      refreshPendingCount();
      refreshRecentLogs();
    }
  }, [seedLocalCache, refreshPendingCount, refreshRecentLogs, writeLog, profile]);

  const handleOnline = useCallback(() => {
    setIsOnline(true);
    toast.info('Back online — syncing data…', { duration: 3000 });
    syncNow();
    seedLocalCache();
  }, [syncNow, seedLocalCache]);

  const handleOffline = useCallback(() => {
    setIsOnline(false);
    toast.warning('You are offline — changes will sync when reconnected', { duration: 4000 });
  }, []);

  useEffect(() => {
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (navigator.onLine) seedLocalCache();
    refreshPendingCount();
    refreshRecentLogs();
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [handleOnline, handleOffline, seedLocalCache, refreshPendingCount, refreshRecentLogs]);

  useEffect(() => {
    const t = setInterval(() => { refreshPendingCount(); refreshRecentLogs(); }, 5000);
    return () => clearInterval(t);
  }, [refreshPendingCount, refreshRecentLogs]);

  return (
    <OfflineContext.Provider value={{ isOnline, isSyncing, pendingCount, syncNow, recentLogs }}>
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  return useContext(OfflineContext);
}

