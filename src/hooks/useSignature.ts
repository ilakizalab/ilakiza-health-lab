/**
 * useSignature — global hook for the permanently stored technician signature.
 *
 * - Fetches the active signature row from `technician_signatures` table once.
 * - Caches the result in module-level state so all consumers share it.
 * - Exposes a `refresh()` function so SignatureManager can invalidate after upload/delete.
 */

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';

export interface SignatureRecord {
  id: string;
  storage_path: string;
  public_url: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  uploaded_at: string;
}

// Module-level cache — shared across all hook instances
let _cache: SignatureRecord | null | undefined = undefined; // undefined = not yet loaded
const _listeners = new Set<() => void>();

function notifyListeners() {
  _listeners.forEach(fn => fn());
}

export function useSignature() {
  const [signature, setSignature] = useState<SignatureRecord | null | undefined>(_cache);
  const [loading, setLoading] = useState(_cache === undefined);
  const [error, setError]   = useState<string | null>(null);

  useEffect(() => {
    // Subscribe to cache invalidation
    const onInvalidate = () => setSignature(_cache);
    _listeners.add(onInvalidate);
    return () => { _listeners.delete(onInvalidate); };
  }, []);

  const fetchSignature = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchErr } = await supabase
        .from('technician_signatures')
        .select('id, storage_path, public_url, file_name, file_size, mime_type, uploaded_by, uploaded_at')
        .eq('is_active', true)
        .order('uploaded_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      _cache = data ?? null;
      setSignature(_cache);
      notifyListeners();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load signature');
      _cache = null;
      setSignature(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch only if not yet loaded
  useEffect(() => {
    if (_cache === undefined) {
      fetchSignature();
    }
  }, [fetchSignature]);

  const refresh = useCallback(() => {
    _cache = undefined; // reset cache
    fetchSignature();
  }, [fetchSignature]);

  return { signature, loading, error, refresh };
}
