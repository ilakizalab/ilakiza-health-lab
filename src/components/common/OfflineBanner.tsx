import { WifiOff, RefreshCw, Wifi } from 'lucide-react';
import { useOffline } from '@/contexts/OfflineContext';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

/**
 * OfflineBanner — shown at the top of the main content area whenever the
 * device loses internet connectivity. Auto-hides 3 s after reconnection.
 */
export default function OfflineBanner() {
  const { isOnline, isSyncing, pendingCount, syncNow } = useOffline();
  const [justReconnected, setJustReconnected] = useState(false);

  /* Show a brief "Back Online" confirmation, then hide */
  useEffect(() => {
    if (isOnline && !justReconnected) return;
    if (isOnline) {
      setJustReconnected(true);
      const t = setTimeout(() => setJustReconnected(false), 3000);
      return () => clearTimeout(t);
    }
  }, [isOnline]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Hidden when fully online and reconnect confirmation has faded */
  if (isOnline && !justReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center gap-3 px-4 py-2.5 text-sm font-semibold transition-all duration-300 shrink-0',
        isOnline
          ? 'bg-emerald-600 text-white'
          : 'bg-amber-500 text-white'
      )}
    >
      {isOnline ? (
        <Wifi className="w-4 h-4 shrink-0" />
      ) : (
        <WifiOff className="w-4 h-4 shrink-0 animate-pulse" />
      )}

      <span className="flex-1 min-w-0">
        {isOnline
          ? isSyncing
            ? 'Back online — syncing pending data…'
            : 'Back online — all data synced.'
          : pendingCount > 0
            ? `Offline Mode — ${pendingCount} change${pendingCount !== 1 ? 's' : ''} queued for sync`
            : 'Offline Mode — viewing cached data'}
      </span>

      {!isOnline && pendingCount > 0 && (
        <button
          onClick={syncNow}
          disabled={isSyncing}
          className="flex items-center gap-1.5 shrink-0 px-3 py-1 rounded-full bg-white/20 hover:bg-white/30 text-white text-xs font-bold transition-colors disabled:opacity-60"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', isSyncing && 'animate-spin')} />
          {isSyncing ? 'Syncing…' : 'Sync Now'}
        </button>
      )}
    </div>
  );
}
