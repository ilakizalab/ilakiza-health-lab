import {
  createContext, useContext, useEffect, useState, useCallback, useRef,
  type ReactNode,
} from 'react';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { isAdmin } from '@/lib/permissions';
import type { Branch } from '@/types/types';

const MAIN_BRANCH_ID = '00000000-0000-0000-0000-000000000001';
const STORAGE_KEY = 'ilakiza_selected_branch';

/** Sentinel value meaning "show all branches" */
const ALL = 'all';

interface BranchContextType {
  branches: Branch[];
  activeBranches: Branch[];
  selectedBranch: Branch | null;
  /** null = "All Branches" (admin) or no branch yet loaded */
  selectedBranchId: string | null;
  /** Pass null or 'all' to select All Branches; pass a UUID to pick a specific branch */
  setSelectedBranchId: (id: string | null) => void;
  loading: boolean;
  refetchBranches: () => Promise<void>;
  /** true when admin has "All Branches" selected */
  isAllBranches: boolean;
}

const BranchContext = createContext<BranchContextType>({
  branches: [],
  activeBranches: [],
  selectedBranch: null,
  selectedBranchId: null,
  setSelectedBranchId: () => {},
  loading: true,
  refetchBranches: async () => {},
  isAllBranches: false,
});

export function BranchProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  // Internal state: a branch UUID, or the sentinel string 'all'
  const [selectedId, setSelectedId] = useState<string>(ALL);
  // Track whether we've already seeded the initial value for the current profile
  const initializedForProfile = useRef<string | null>(null);

  const fetchBranches = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('branches')
        .select('*')
        // main branch first, then alphabetical
        .order('is_main', { ascending: false })
        .order('name');
      setBranches(Array.isArray(data) ? (data as Branch[]) : []);
    } catch {
      // silently ignore — branches not critical for auth flow
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchBranches(); }, [fetchBranches]);

  // Seed selectedId ONCE per profile — NOT on every branches refetch
  useEffect(() => {
    if (loading || !profile) return;
    // Already initialized for this profile — don't overwrite the user's choice
    if (initializedForProfile.current === profile.id) return;
    initializedForProfile.current = profile.id;

    const adminUser = isAdmin(profile.role);
    if (adminUser) {
      const stored = localStorage.getItem(STORAGE_KEY);
      // Restore stored preference ('all' or a branch UUID); default to 'all' if nothing stored
      setSelectedId(stored ?? ALL);
    } else {
      // Non-admin (branch_admin, technician, receptionist, viewer): locked to assigned branch
      // If branch_id is null the user has a configuration problem — fall back to MAIN_BRANCH_ID
      // A toast warning is shown in the dashboard when selectedBranchId resolves to a missing branch
      setSelectedId(profile.branch_id ?? MAIN_BRANCH_ID);
    }
  }, [loading, profile]);

  const setSelectedBranchId = useCallback((id: string | null) => {
    if (!profile) return;
    if (!isAdmin(profile.role)) return; // only super admin can switch branches; branch_admin is locked

    // Normalize: null → 'all' so internal state is always a non-null string
    const next = id === null || id === ALL ? ALL : id;
    setSelectedId(next);
    localStorage.setItem(STORAGE_KEY, next);
  }, [profile]);

  // Main branch always first, then active, then rest — stable client-side sort
  const sortedBranches = [...branches].sort((a, b) => {
    if (a.is_main && !b.is_main) return -1;
    if (!a.is_main && b.is_main) return 1;
    return a.name.localeCompare(b.name);
  });

  const activeBranches = sortedBranches.filter(b => b.status === 'active');
  const isAllBranches = selectedId === ALL;
  const selectedBranch = isAllBranches
    ? null
    : (branches.find(b => b.id === selectedId) ?? null);

  return (
    <BranchContext.Provider value={{
      branches: sortedBranches,
      activeBranches,
      selectedBranch,
      // Expose null when "all" is active — pages use `if (selectedBranchId)` to decide filtering
      selectedBranchId: isAllBranches ? null : selectedId,
      setSelectedBranchId,
      loading,
      refetchBranches: fetchBranches,
      isAllBranches,
    }}>
      {children}
    </BranchContext.Provider>
  );
}

export function useBranch() {
  return useContext(BranchContext);
}
