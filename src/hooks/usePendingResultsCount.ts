/**
 * usePendingResultsCount — live count of pending/in_progress test orders.
 * Subscribes to Supabase Realtime so the sidebar badge updates immediately.
 * Uses a unique per-instance channel name to avoid the
 * "cannot add callbacks after subscribe()" error when mounted in multiple places.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/db/supabase';

export function usePendingResultsCount(): number {
  const [count, setCount] = useState(0);
  // Unique channel name per hook instance — prevents conflict when the hook
  // is used in both SidebarContent and MainLayout at the same time.
  const channelName = useRef(`pending-results-count-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    let cancelled = false;

    const fetchCount = async () => {
      const { count: n } = await supabase
        .from('test_orders')
        .select('*', { count: 'exact', head: true })
        .in('status', ['pending', 'in_progress']);
      if (!cancelled) setCount(n ?? 0);
    };

    fetchCount();

    const channel = supabase
      .channel(channelName.current)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'test_orders' }, () => {
        fetchCount();
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  return count;
}
