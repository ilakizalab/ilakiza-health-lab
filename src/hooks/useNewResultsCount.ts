/**
 * useNewResultsCount
 * Returns the live count of unread result_notifications.
 * Subscribes to Supabase Realtime so the badge updates instantly
 * whenever a technician saves a new result.
 *
 * Each hook instance gets a unique channel name via useRef to prevent
 * the "cannot add postgres_changes after subscribe()" error when the
 * hook is mounted in multiple components simultaneously.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/db/supabase';

export function useNewResultsCount(): number {
  const [count, setCount] = useState(0);
  // Unique channel name per hook instance — avoids duplicate-channel errors
  const channelName = useRef(`result-notifications-count-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    let cancelled = false;

    const fetchCount = async () => {
      const { count: n } = await supabase
        .from('result_notifications')
        .select('*', { count: 'exact', head: true })
        .eq('is_read', false);
      if (!cancelled) setCount(n ?? 0);
    };

    fetchCount();

    const channel = supabase
      .channel(channelName.current)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'result_notifications' },
        () => { fetchCount(); },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  return count;
}
