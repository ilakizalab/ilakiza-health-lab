/**
 * LabSettingsContext
 *
 * Provides dynamic lab settings (name, contact, logo, etc.) resolved per branch.
 *
 * Fallback chain (highest → lowest priority):
 *   1. Branch-specific row in `lab_settings` (branch_id = selectedBranchId)
 *   2. Branch row from `branches` table (name, phone, email, address, manager_name)
 *   3. Global row in `lab_settings` (branch_id IS NULL = main/global)
 *   4. Static LAB_CONFIG constants
 *
 * lab_name display rule:
 *   - Branch name contains "MAABARA" (Swahili for "laboratory") →
 *     replace "MAABARA" with "HEALTH DIAGNOSTIC LABORATORY"
 *     e.g. "IMANILAKIZA MAABARA" → "IMANILAKIZA HEALTH DIAGNOSTIC LABORATORY"
 *   - Otherwise → use globalRow.lab_name or LAB_CONFIG.name
 *
 * Used by: Dashboard header, PDF reports, receipts, invoices.
 */
import {
  createContext, useContext, useEffect, useState, useCallback,
  type ReactNode,
} from 'react';
import { supabase } from '@/db/supabase';
import { useBranch } from '@/contexts/BranchContext';
import { LAB_CONFIG } from '@/lib/labConfig';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface LabSettings {
  id?: string;
  branch_id: string | null;
  lab_name: string;
  branch_name: string | null;
  motto: string;
  phone1: string;
  phone2: string | null;
  email: string;
  address: string | null;
  po_box: string | null;
  region: string | null;
  district: string | null;
  license_number: string | null;
  registration_number: string | null;
  tin_number: string | null;
  branch_manager: string | null;
  logo_url: string | null;
}

/** Merged / resolved settings ready for display — no null values for core fields */
export interface ResolvedLabSettings extends LabSettings {
  lab_name: string;
  motto: string;
  phone1: string;
  email: string;
  logo: string;      // resolved logo URL (db > LAB_CONFIG fallback)
}

interface LabSettingsContextType {
  /** Fully resolved settings for the currently selected branch */
  settings: ResolvedLabSettings;
  loading: boolean;
  refetch: () => Promise<void>;
}

// ── Defaults (static fallback) ────────────────────────────────────────────────

const DEFAULTS: ResolvedLabSettings = {
  id: undefined,
  branch_id: null,
  lab_name: LAB_CONFIG.name,
  branch_name: null,
  motto: LAB_CONFIG.motto,
  phone1: LAB_CONFIG.phone,
  phone2: null,
  email: LAB_CONFIG.email,
  address: `${LAB_CONFIG.poBox} · ${LAB_CONFIG.location}`,
  po_box: LAB_CONFIG.poBox,
  region: null,
  district: null,
  license_number: null,
  registration_number: null,
  tin_number: null,
  branch_manager: null,
  logo_url: null,
  logo: LAB_CONFIG.logo,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Derive the full display lab name from a branch name.
 *
 * Rule: "MAABARA" (Swahili for "laboratory") → "HEALTH DIAGNOSTIC LABORATORY"
 *   "IMANILAKIZA MAABARA" → "IMANILAKIZA HEALTH DIAGNOSTIC LABORATORY"
 *
 * If the branch name does not contain "MAABARA", returns null so the caller
 * can fall back to the global lab_name.
 */
function deriveBranchLabName(branchName: string): string | null {
  const upper = branchName.toUpperCase();
  if (upper.includes('MAABARA')) {
    return upper.replace('MAABARA', 'HEALTH DIAGNOSTIC LABORATORY').replace(/\s+/g, ' ').trim();
  }
  return null;
}

// ── Context ───────────────────────────────────────────────────────────────────

const LabSettingsContext = createContext<LabSettingsContextType>({
  settings: DEFAULTS,
  loading: true,
  refetch: async () => {},
});

// ── Provider ──────────────────────────────────────────────────────────────────

export function LabSettingsProvider({ children }: { children: ReactNode }) {
  // selectedBranchId: null = "All Branches"; UUID string = specific branch
  const { selectedBranchId, selectedBranch } = useBranch();
  const [settings, setSettings] = useState<ResolvedLabSettings>(DEFAULTS);
  const [loading, setLoading] = useState(true);

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      // ── Step 1: fetch branch-specific lab_settings row ────────────────────
      let branchRow: Partial<LabSettings> | null = null;
      if (selectedBranchId) {
        const { data } = await supabase
          .from('lab_settings')
          .select('*')
          .eq('branch_id', selectedBranchId)
          .maybeSingle();
        branchRow = data as Partial<LabSettings> | null;
      }

      // ── Step 2: fetch global/main lab_settings row ────────────────────────
      const { data: globalData } = await supabase
        .from('lab_settings')
        .select('*')
        .is('branch_id', null)
        .maybeSingle();
      const globalRow = globalData as Partial<LabSettings> | null;

      // ── Step 3: resolve the full lab name for the selected branch ─────────
      // Priority: branchRow.lab_name > derived from branch name > globalRow.lab_name > DEFAULTS
      let resolvedLabName: string = DEFAULTS.lab_name;
      if (branchRow?.lab_name) {
        resolvedLabName = branchRow.lab_name;
      } else if (selectedBranch) {
        // Derive branch-specific full lab name (MAABARA → HEALTH DIAGNOSTIC LABORATORY)
        resolvedLabName = deriveBranchLabName(selectedBranch.name)
          ?? globalRow?.lab_name
          ?? DEFAULTS.lab_name;
      } else {
        // "All Branches" selected → show main/global name
        resolvedLabName = globalRow?.lab_name ?? DEFAULTS.lab_name;
      }

      // ── Step 4: build resolved settings using the fallback chain ──────────
      //   branchRow fields  >  selectedBranch (branches table)  >  globalRow  >  DEFAULTS
      const resolved: ResolvedLabSettings = {
        ...DEFAULTS,

        // Global row fills in motto, compliance numbers, po_box, region, district
        ...(globalRow ? {
          motto:               globalRow.motto               || DEFAULTS.motto,
          po_box:              globalRow.po_box              ?? DEFAULTS.po_box,
          region:              globalRow.region              ?? DEFAULTS.region,
          district:            globalRow.district            ?? DEFAULTS.district,
          license_number:      globalRow.license_number      ?? DEFAULTS.license_number,
          registration_number: globalRow.registration_number ?? DEFAULTS.registration_number,
          tin_number:          globalRow.tin_number          ?? DEFAULTS.tin_number,
          logo_url:            globalRow.logo_url            ?? DEFAULTS.logo_url,
          logo:                globalRow.logo_url            || DEFAULTS.logo,
        } : {}),

        // Branch table data fills contact/identity fields for the selected branch
        ...(selectedBranch ? {
          phone1:         selectedBranch.phone        || globalRow?.phone1 || DEFAULTS.phone1,
          phone2:         null,
          email:          selectedBranch.email        || globalRow?.email  || DEFAULTS.email,
          address:        selectedBranch.address      || globalRow?.address || DEFAULTS.address,
          branch_manager: selectedBranch.manager_name ?? globalRow?.branch_manager ?? null,
          // branch_name stores the raw branch name (used in PDFs/receipts for the sub-header)
          branch_name:    selectedBranch.name,
        } : {
          // "All Branches" → show global/main contact details
          phone1:         globalRow?.phone1         || DEFAULTS.phone1,
          phone2:         globalRow?.phone2         ?? null,
          email:          globalRow?.email          || DEFAULTS.email,
          address:        globalRow?.address        || DEFAULTS.address,
          branch_manager: globalRow?.branch_manager ?? null,
          branch_name:    globalRow?.branch_name    ?? null,
        }),

        // Resolved full lab name (handles MAABARA → HEALTH DIAGNOSTIC LABORATORY)
        lab_name: resolvedLabName,

        // Branch-specific lab_settings row wins for any field it has explicitly set
        ...(branchRow ? {
          ...(branchRow.motto          ? { motto:          branchRow.motto }          : {}),
          ...(branchRow.phone1         ? { phone1:         branchRow.phone1 }         : {}),
          ...(branchRow.phone2         ? { phone2:         branchRow.phone2 }         : {}),
          ...(branchRow.email          ? { email:          branchRow.email }          : {}),
          ...(branchRow.address        ? { address:        branchRow.address }        : {}),
          ...(branchRow.po_box         ? { po_box:         branchRow.po_box }         : {}),
          ...(branchRow.region         ? { region:         branchRow.region }         : {}),
          ...(branchRow.district       ? { district:       branchRow.district }       : {}),
          ...(branchRow.branch_manager ? { branch_manager: branchRow.branch_manager } : {}),
          ...(branchRow.branch_name    ? { branch_name:    branchRow.branch_name }    : {}),
          ...(branchRow.logo_url       ? { logo_url: branchRow.logo_url, logo: branchRow.logo_url } : {}),
          id:        branchRow.id,
          branch_id: branchRow.branch_id ?? selectedBranchId,
        } : {}),
      };

      setSettings(resolved);
    } catch {
      setSettings(DEFAULTS);
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, selectedBranch]);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  return (
    <LabSettingsContext.Provider value={{ settings, loading, refetch: fetchSettings }}>
      {children}
    </LabSettingsContext.Provider>
  );
}

export function useLabSettings() {
  return useContext(LabSettingsContext);
}
