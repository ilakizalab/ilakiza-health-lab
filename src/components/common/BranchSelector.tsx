import { useBranch } from '@/contexts/BranchContext';
import { useAuth } from '@/contexts/AuthContext';
import { isAdmin } from '@/lib/permissions';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { GitBranch } from 'lucide-react';

interface BranchSelectorProps {
  /** Value controlled externally (a branch id or null) */
  value: string | null;
  onChange: (id: string) => void;
  label?: string;
  required?: boolean;
  /** Show an "All Branches" option (admin dashboard/reports use case) */
  showAll?: boolean;
  className?: string;
}

export default function BranchSelector({
  value,
  onChange,
  label,
  required,
  showAll = false,
  className = '',
}: BranchSelectorProps) {
  const { activeBranches, branches, loading } = useBranch();
  const { profile } = useAuth();
  const adminUser = isAdmin(profile?.role);

  // Non-admin: field is read-only, show their branch name only
  if (!adminUser) {
    const branch = branches.find(b => b.id === value);
    if (!branch) return null;
    return (
      <div className={`space-y-1.5 ${className}`}>
        {label && <Label className="text-sm font-normal">{label}{required && <span className="text-destructive"> *</span>}</Label>}
        <div className="flex items-center gap-2 h-10 px-3 rounded-md border border-border bg-muted/40 text-sm text-muted-foreground">
          <GitBranch className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{branch.name}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <Label className="text-sm font-normal">
          {label}{required && <span className="text-destructive"> *</span>}
        </Label>
      )}
      <Select
        value={value ?? (showAll ? 'all' : '')}
        onValueChange={onChange}
        disabled={loading}
      >
        <SelectTrigger>
          <SelectValue placeholder={loading ? 'Loading…' : 'Select branch'} />
        </SelectTrigger>
        <SelectContent>
          {showAll && <SelectItem value="all">All Branches</SelectItem>}
          {activeBranches.map(b => (
            <SelectItem key={b.id} value={b.id}>
              {b.is_main ? '★ ' : ''}{b.name}
              {b.code ? <span className="text-muted-foreground text-xs ml-1">({b.code})</span> : null}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
