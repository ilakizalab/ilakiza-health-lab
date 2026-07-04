import { useLanguage } from '@/contexts/LanguageContext';
import { useEffect, useState } from 'react';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import { FlaskConical, Plus, Pencil, Trash2, Search } from 'lucide-react';
import type { TestType } from '@/types/types';

interface TestForm {
  name: string;
  category: string;
  price: string;
  unit: string;
  reference_range: string;
  description: string;
}

const EMPTY_FORM: TestForm = {
  name: '', category: '', price: '', unit: '', reference_range: '', description: '',
};

const CATEGORIES = [
  'Hematology', 'Chemistry', 'Serology', 'Urinalysis', 'Parasitology',
  'Microbiology', 'Virology', 'Immunology', 'Hormones', 'Other',
];

export default function TestTypesPage() {
  const { t: tr } = useLanguage();
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const [tests, setTests] = useState<TestType[]>([]);
  const [filtered, setFiltered] = useState<TestType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TestType | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TestType | null>(null);
  const [form, setForm] = useState<TestForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetchTests(); }, []);
  useEffect(() => {
    const q = search.toLowerCase();
    setFiltered(tests.filter(t =>
      t.name.toLowerCase().includes(q) ||
      (t.category ?? '').toLowerCase().includes(q)
    ));
  }, [search, tests]);

  const fetchTests = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('test_types')
        .select('*').order('category').order('name');
      if (error) throw error;
      setTests(Array.isArray(data) ? data : []);
    } catch {
      toast.error(tr('testType.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const openAdd = () => {
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (t: TestType) => {
    setEditTarget(t);
    setForm({
      name: t.name,
      category: t.category ?? '',
      price: String(t.price),
      unit: t.unit ?? '',
      reference_range: t.reference_range ?? '',
      description: t.description ?? '',
    });
    setDialogOpen(true);
  };

  /**
   * After a new test type is inserted, try to find the best-matching inventory
   * item and automatically create a default consumption rule (qty = 1).
   * This is non-blocking — failures are logged but never shown as errors to
   * the user; stock deduction logic is untouched.
   */
  const autoCreateConsumptionRule = async (testName: string) => {
    try {
      // Build keyword tokens from the test name (words ≥ 3 chars, skip stop words)
      const stopWords = new Set(['test', 'rapid', 'kit', 'for', 'and', 'the', 'with']);
      const tokens = testName
        .toLowerCase()
        .split(/[\s\-\/,()]+/)
        .filter(w => w.length >= 3 && !stopWords.has(w));

      if (tokens.length === 0) return;

      // Search inventory items: try exact then progressively broader token matches
      let matchedItem: { id: string; name: string } | null = null;

      // 1. Try exact ilike match on full name first
      const { data: exactMatches } = await supabase
        .from('inventory_items')
        .select('id, name')
        .ilike('name', `%${testName.trim()}%`)
        .limit(1);
      if (exactMatches && exactMatches.length > 0) {
        matchedItem = exactMatches[0];
      }

      // 2. Fall back to most-significant token (first meaningful word)
      if (!matchedItem && tokens.length > 0) {
        for (const token of tokens) {
          const { data: tokenMatches } = await supabase
            .from('inventory_items')
            .select('id, name')
            .ilike('name', `%${token}%`)
            .limit(5);
          if (tokenMatches && tokenMatches.length > 0) {
            // Pick the item whose name most closely matches the test name
            const scored = tokenMatches.map(item => {
              const itemTokens = item.name.toLowerCase().split(/[\s\-\/,()]+/);
              const overlap = tokens.filter(t => itemTokens.some((it: string) => it.includes(t) || t.includes(it))).length;
              return { item, overlap };
            });
            scored.sort((a, b) => b.overlap - a.overlap);
            matchedItem = scored[0].item;
            break;
          }
        }
      }

      if (!matchedItem) {
        // No matching inventory item — inform user to add manually
        toast.info(
          `No matching inventory item found for "${testName}". ` +
          `Open Inventory → Consumption Rules to link one manually.`,
          { duration: 6000 },
        );
        return;
      }

      // Check if a rule already exists for this test name + item combination
      const { data: existing } = await supabase
        .from('test_consumption_rules')
        .select('id')
        .ilike('test_name', testName.trim())
        .eq('inventory_item_id', matchedItem.id)
        .limit(1);
      if (existing && existing.length > 0) return; // Rule already exists — skip silently

      // Insert the default rule
      const { error } = await supabase.from('test_consumption_rules').insert({
        test_name:         testName.trim(),
        inventory_item_id: matchedItem.id,
        quantity:          1,
        branch_id:         selectedBranchId ?? null,
        created_by:        profile?.id ?? null,
        auto_created:      true,
        notes:             `Auto-created: linked to "${matchedItem.name}"`,
      });

      if (error) {
        console.error('[autoCreateConsumptionRule] insert failed:', error);
        return;
      }

      toast.success(
        `Consumption rule auto-created: "${testName}" → ${matchedItem.name} (qty 1). ` +
        `Edit in Inventory → Consumption Rules if needed.`,
        { duration: 6000 },
      );
    } catch (err) {
      // Non-blocking — silently log, never surface to user
      console.error('[autoCreateConsumptionRule] unexpected error:', err);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error(tr('testType.nameRequired')); return; }
    const price = parseFloat(form.price);
    if (isNaN(price) || price < 0) { toast.error(tr('testType.priceRequired')); return; }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category.trim() || null,
        price,
        unit: form.unit.trim() || null,
        reference_range: form.reference_range.trim() || null,
        description: form.description.trim() || null,
      };
      if (editTarget) {
        const { error } = await supabase.from('test_types').update(payload).eq('id', editTarget.id);
        if (error) throw error;
        toast.success(tr('testType.updated'));
      } else {
        const { data: inserted, error } = await supabase
          .from('test_types')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        toast.success(tr('testType.added'));
        // Non-blocking: auto-create a default consumption rule for the new test
        autoCreateConsumptionRule(payload.name);
        void inserted; // id available if needed in future
      }
      setDialogOpen(false);
      fetchTests();
    } catch {
      toast.error(tr('testType.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error } = await supabase.from('test_types').delete().eq('id', deleteTarget.id);
      if (error) {
        if (error.code === '23503') {
          toast.error(tr('testType.cannotDelete'));
        } else {
          throw error;
        }
      } else {
        toast.success(tr('testType.deleted'));
        fetchTests();
      }
    } catch {
      toast.error(tr('testType.deleteFailed'));
    } finally {
      setDeleteTarget(null);
    }
  };

  const grouped = filtered.reduce((acc, t) => {
    const cat = t.category ?? 'Other';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(t);
    return acc;
  }, {} as Record<string, TestType[]>);

  return (
    <MainLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <PageHeader icon={FlaskConical} title={tr('nav.testTypes')} subtitle={`${tests.length} ${tr('testType.testsConfigured')}`} className="mb-0 flex-1" />
          <Button onClick={openAdd} className="shrink-0 gap-2">
            <Plus className="w-4 h-4" />
            <span className="hidden md:inline">{tr('testType.add')}</span>
            <span className="md:hidden">{tr('action.add')}</span>
          </Button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={tr('testType.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 px-9"
          />
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full bg-muted" />
            ))}
          </div>
        ) : (
          Object.entries(grouped).map(([cat, items]) => (
            <Card key={cat} className="border border-border">
              <CardHeader className="pb-2 px-4 pt-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-primary" />
                  {cat}
                  <span className="text-xs font-normal text-muted-foreground">({items.length})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-0 pb-0">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[500px]">
                    <thead>
                      <tr className="border-t border-border bg-muted/20">
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{tr('testType.name')}</th>
                        <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{tr('testType.price')}</th>
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{tr('testType.unit')}</th>
                        <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{tr('testType.refRange')}</th>
                        <th className="w-20 px-4 py-2 whitespace-nowrap"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((t) => (
                        <tr key={t.id} className="border-t border-border hover:bg-muted/20">
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <p className="text-sm font-medium">{t.name}</p>
                          </td>
                          <td className="px-4 py-2.5 text-sm tabular-nums text-right font-medium whitespace-nowrap">
                            {t.price.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-sm text-muted-foreground whitespace-nowrap">
                            {t.unit ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 text-sm text-muted-foreground whitespace-nowrap">
                            {t.reference_range ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-1 justify-end">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => openEdit(t)}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                                onClick={() => setDeleteTarget(t)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editTarget ? tr('testType.edit') : tr('testType.addNew')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-sm font-normal">{tr('testType.name')} *</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Complete Blood Count"
                className="px-3"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{tr('expense.category')}</Label>
                <Input
                  value={form.category}
                  onChange={(e) => setForm(f => ({ ...f, category: e.target.value }))}
                  placeholder="e.g. Hematology"
                  list="cat-list"
                  className="px-3"
                />
                <datalist id="cat-list">
                  {CATEGORIES.map(c => <option key={c} value={c} />)}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{tr('testType.price')} *</Label>
                <Input
                  type="number"
                  min="0"
                  value={form.price}
                  onChange={(e) => setForm(f => ({ ...f, price: e.target.value }))}
                  placeholder="0"
                  className="px-3"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{tr('testType.unit')}</Label>
                <Input
                  value={form.unit}
                  onChange={(e) => setForm(f => ({ ...f, unit: e.target.value }))}
                  placeholder="e.g. mmol/L"
                  className="px-3"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{tr('testType.refRange')}</Label>
                <Input
                  value={form.reference_range}
                  onChange={(e) => setForm(f => ({ ...f, reference_range: e.target.value }))}
                  placeholder="e.g. 3.9 - 5.6"
                  className="px-3"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-normal">{tr('testType.description')}</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder="Optional notes…"
                rows={2}
                className="px-3 resize-none"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>{tr('action.cancel')}</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? tr('action.saving') : (editTarget ? tr('action.update') : tr('testType.add'))}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('testType.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{deleteTarget?.name}</strong>?
              This cannot be undone. Tests with existing orders cannot be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {tr('action.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
