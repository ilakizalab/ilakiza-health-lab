import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { useBranch } from '@/contexts/BranchContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import {
  Search, Plus, Pencil, Trash2, TrendingDown, Settings2,
  CheckCircle2, XCircle, Tag, ToggleLeft, ToggleRight,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Expense } from '@/types/types';
import { useAuth } from '@/contexts/AuthContext';
import { canAccessExpenses, isAdmin } from '@/lib/permissions';
import AccessDenied from '@/components/common/AccessDenied';
import { useExpenseCategories } from '@/hooks/useExpenseCategories';
import type { ExpenseCategory } from '@/hooks/useExpenseCategories';

const OTHER_CATEGORY = '__other__';
const EMPTY_FORM = { category: '', customCategory: '', description: '', amount: '', expense_date: '', notes: '' };

export default function ExpensesPage() {
  const { t } = useLanguage();
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { categories, activeNames, loading: catLoading, fetch: refetchCategories, create: createCategory, rename, setActive, remove: removeCategory } = useExpenseCategories();

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Add/Edit expense dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  // Delete expense
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Manage Categories dialog (admin only)
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<ExpenseCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catSaving, setCatSaving] = useState(false);
  const [deleteCatId, setDeleteCatId] = useState<string | null>(null);
  const [deletingCat, setDeletingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [addingCat, setAddingCat] = useState(false);

  const today = new Date().toISOString().split('T')[0];

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('expenses')
        .select('*')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(500);
      if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
      if (dateFrom) q = q.gte('expense_date', dateFrom);
      if (dateTo)   q = q.lte('expense_date', dateTo);
      const { data, error } = await q;
      if (error) throw error;
      setExpenses(Array.isArray(data) ? (data as Expense[]) : []);
    } catch {
      toast.error(t('expense.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, selectedBranchId]);

  useEffect(() => { fetchExpenses(); }, [fetchExpenses]);

  const visible = expenses.filter(e => {
    const q = search.trim().toLowerCase();
    const matchSearch = q
      ? e.category.toLowerCase().includes(q) || e.description.toLowerCase().includes(q)
      : true;
    const matchCat = categoryFilter === 'all' || e.category === categoryFilter;
    return matchSearch && matchCat;
  });

  const totalAmount = visible.reduce((s, e) => s + Number(e.amount), 0);

  // All unique categories across the DB-loaded list + expense data (for filter dropdown)
  const allCategoryNames = Array.from(
    new Set([...activeNames, ...expenses.map(e => e.category)])
  ).sort();

  // ── Expense CRUD ─────────────────────────────────────────────

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, expense_date: today });
    setDialogOpen(true);
  };

  const openEdit = (e: Expense) => {
    setEditing(e);
    setForm({
      category: e.category,
      customCategory: '',
      description: e.description,
      amount: String(e.amount),
      expense_date: e.expense_date,
      notes: e.notes ?? '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    // Resolve category: if OTHER, use customCategory
    let resolvedCategory = form.category === OTHER_CATEGORY
      ? form.customCategory.trim()
      : form.category;

    if (!resolvedCategory || !form.description.trim() || !form.amount || !form.expense_date) {
      toast.error(t('label.fillRequired'));
      return;
    }

    // If "Other", auto-create the new category in DB so it's available next time
    if (form.category === OTHER_CATEGORY && resolvedCategory) {
      const existing = activeNames.find(n => n.toLowerCase() === resolvedCategory.toLowerCase());
      if (!existing) {
        setSaving(true);
        const created = await createCategory(resolvedCategory);
        if (!created) { setSaving(false); return; }
        resolvedCategory = created.name;
        toast.success(`Category "${resolvedCategory}" added to the list`);
      } else {
        resolvedCategory = existing;
      }
    }

    setSaving(true);
    try {
      const payload = {
        category:     resolvedCategory,
        description:  form.description.trim(),
        amount:       parseFloat(form.amount),
        expense_date: form.expense_date,
        notes:        form.notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('expenses').update(payload).eq('id', editing.id);
        if (error) throw new Error(error.message);
        toast.success(t('expense.updated'));
      } else {
        const { error } = await supabase.from('expenses').insert({ ...payload, created_by: profile?.id ?? null, branch_id: selectedBranchId ?? null });
        if (error) throw new Error(error.message);
        toast.success(t('expense.recorded'));
      }
      setDialogOpen(false);
      fetchExpenses();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('expense.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('expenses').delete().eq('id', deleteId);
      if (error) throw new Error(error.message);
      toast.success(t('expense.deleted'));
      setDeleteId(null);
      fetchExpenses();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('expense.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const f = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  // ── Category management ──────────────────────────────────────

  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    setAddingCat(true);
    const created = await createCategory(newCatName);
    if (created) { toast.success(`Category "${created.name}" created`); setNewCatName(''); }
    setAddingCat(false);
  };

  const handleRenameCategory = async () => {
    if (!editingCat || !catName.trim()) return;
    setCatSaving(true);
    const ok = await rename(editingCat.id, catName);
    if (ok) { toast.success('Category renamed'); setEditingCat(null); setCatName(''); }
    setCatSaving(false);
  };

  const handleToggleActive = async (cat: ExpenseCategory) => {
    await setActive(cat.id, !cat.is_active);
  };

  const handleDeleteCategory = async () => {
    if (!deleteCatId) return;
    setDeletingCat(true);
    const ok = await removeCategory(deleteCatId);
    if (ok) toast.success('Category deleted');
    setDeletingCat(false);
    setDeleteCatId(null);
  };

  if (!canAccessExpenses(profile?.role)) {
    return <MainLayout><AccessDenied resource="Expenses" /></MainLayout>;
  }

  return (
    <MainLayout>
      <div className="space-y-4">

        {/* ── Header ─────────────────────────────────────── */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageHeader
            icon={TrendingDown}
            title={t('nav.expenses')}
            subtitle={`${visible.length} ${t('label.records')} · TZS ${totalAmount.toLocaleString()}`}
            className="mb-0 flex-1"
          />
          <div className="flex items-center gap-2 shrink-0">
            {isAdmin(profile?.role) && (
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => setCatDialogOpen(true)}
              >
                <Settings2 className="w-4 h-4" />
                <span className="hidden md:inline">Manage Categories</span>
                <span className="md:hidden">Categories</span>
              </Button>
            )}
            <Button onClick={openAdd} className="gap-2">
              <Plus className="w-4 h-4" />
              <span className="hidden md:inline">{t('expense.add')}</span>
              <span className="md:hidden">{t('action.add')}</span>
            </Button>
          </div>
        </div>

        {/* ── Filters ────────────────────────────────────── */}
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={t('expense.searchPlaceholder')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9 px-9"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-52 shrink-0">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('expense.allCategories')}</SelectItem>
              {allCategoryNames.map(c => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex gap-2 shrink-0">
            <Input type="date" lang="en-GB" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-36" />
            <Input type="date" lang="en-GB" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-36" />
            {(dateFrom || dateTo) && (
              <Button variant="outline" size="sm" onClick={() => { setDateFrom(''); setDateTo(''); }}>{t('action.clear')}</Button>
            )}
          </div>
        </div>

        {/* ── Expense Table ───────────────────────────────── */}
        <Card className="border border-border">
          <CardHeader className="pb-2 px-4 pt-4">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <TrendingDown className="w-4 h-4" /> {t('expense.records')}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {loading ? (
              <div className="space-y-px">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="px-4 py-3 border-t border-border">
                    <Skeleton className="h-5 w-48 bg-muted mb-1" />
                    <Skeleton className="h-3.5 w-32 bg-muted" />
                  </div>
                ))}
              </div>
            ) : visible.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <TrendingDown className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">No expenses recorded</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={openAdd}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add First Expense
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px]">
                  <thead>
                    <tr className="border-t border-border bg-muted/30">
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('expense.category')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('expense.description')}</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.amountTZS')}</th>
                      <th className="text-left text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.date')}</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-4 py-2 whitespace-nowrap">{t('label.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(e => (
                      <tr key={e.id} className="border-t border-border hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-destructive/10 text-destructive border border-destructive/20">
                            {e.category}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-sm font-medium">{e.description}</p>
                          {e.notes && <p className="text-xs text-muted-foreground truncate max-w-[200px]">{e.notes}</p>}
                        </td>
                        <td className="px-4 py-3 text-sm font-semibold tabular-nums text-right whitespace-nowrap text-destructive">
                          {Number(e.amount).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                          {new Date(e.expense_date).toLocaleDateString('en-GB')}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={() => openEdit(e)}>
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => setDeleteId(e.id)}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {visible.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-border bg-muted/30">
                        <td colSpan={2} className="px-4 py-2 text-sm font-semibold">{t('label.total')}</td>
                        <td className="px-4 py-2 text-sm font-bold tabular-nums text-right text-destructive">
                          {totalAmount.toLocaleString()}
                        </td>
                        <td colSpan={2}></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Add / Edit Expense Dialog ───────────────────── */}
      <Dialog open={dialogOpen} onOpenChange={o => { if (!o) setDialogOpen(false); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? t('expense.edit') : t('expense.add')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>{t('expense.category')} <span className="text-destructive">*</span></Label>
              <Select
                value={form.category}
                onValueChange={v => setForm(p => ({ ...p, category: v, customCategory: '' }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('expense.selectCategory')} />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {catLoading ? (
                    <SelectItem value="loading" disabled>Loading categories…</SelectItem>
                  ) : (
                    <>
                      {activeNames.map(c => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                      <SelectItem value={OTHER_CATEGORY}>
                        ✦ Other / Custom Category
                      </SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Custom category input */}
            {form.category === OTHER_CATEGORY && (
              <div className="space-y-1.5">
                <Label>Enter New Category Name <span className="text-destructive">*</span></Label>
                <Input
                  placeholder="e.g. Laboratory Glassware"
                  value={form.customCategory}
                  onChange={f('customCategory')}
                  autoFocus
                />
                <p className="text-xs text-muted-foreground">
                  This category will be saved automatically for future use.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>{t('expense.description')} <span className="text-destructive">*</span></Label>
              <Input value={form.description} onChange={f('description')} placeholder={t('expense.descriptionPlaceholder')} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t('label.amountTZS')} <span className="text-destructive">*</span></Label>
                <Input type="number" min="0" value={form.amount} onChange={f('amount')} className="tabular-nums" />
              </div>
              <div className="space-y-1.5">
                <Label>{t('label.date')} <span className="text-destructive">*</span></Label>
                <Input type="date" lang="en-GB" value={form.expense_date} onChange={f('expense_date')} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t('expense.notes')}</Label>
              <Textarea value={form.notes} onChange={f('notes')} placeholder={t('expense.notesPlaceholder')} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{t('action.cancel')}</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? t('action.saving') : editing ? t('action.saveChanges') : t('expense.add')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Manage Categories Dialog (Admin Only) ──────── */}
      <Dialog open={catDialogOpen} onOpenChange={o => { if (!o) { setCatDialogOpen(false); setEditingCat(null); setCatName(''); } }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-primary" /> Manage Expense Categories
            </DialogTitle>
          </DialogHeader>

          {/* Add new category */}
          <div className="space-y-2 pb-2 border-b border-border">
            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Add New Category</Label>
            <div className="flex gap-2">
              <Input
                placeholder="Category name…"
                value={newCatName}
                onChange={e => setNewCatName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleAddCategory(); }}
                className="flex-1"
              />
              <Button size="sm" onClick={handleAddCategory} disabled={addingCat || !newCatName.trim()}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Category list */}
          <div className="max-h-80 overflow-y-auto space-y-1 pr-1">
            {catLoading ? (
              Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-9 w-full bg-muted" />)
            ) : categories.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No categories yet.</p>
            ) : (
              categories.map(cat => (
                <div
                  key={cat.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-md border transition-colors ${
                    cat.is_active ? 'border-border bg-background' : 'border-border/50 bg-muted/40 opacity-60'
                  }`}
                >
                  {editingCat?.id === cat.id ? (
                    <>
                      <Input
                        value={catName}
                        onChange={e => setCatName(e.target.value)}
                        className="h-7 flex-1 text-sm"
                        autoFocus
                        onKeyDown={e => { if (e.key === 'Enter') handleRenameCategory(); if (e.key === 'Escape') { setEditingCat(null); setCatName(''); } }}
                      />
                      <Button size="sm" className="h-7 px-2" onClick={handleRenameCategory} disabled={catSaving}>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setEditingCat(null); setCatName(''); }}>
                        <XCircle className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm font-medium truncate">{cat.name}</span>
                      <Badge variant="outline" className={`text-[10px] shrink-0 ${cat.is_active ? 'border-green-300 text-green-700' : 'border-border text-muted-foreground'}`}>
                        {cat.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                      {/* Toggle active */}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-primary"
                        onClick={() => handleToggleActive(cat)}
                        title={cat.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {cat.is_active
                          ? <ToggleRight className="w-4 h-4 text-primary" />
                          : <ToggleLeft className="w-4 h-4" />}
                      </Button>
                      {/* Rename */}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-primary"
                        onClick={() => { setEditingCat(cat); setCatName(cat.name); }}
                        title="Rename"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      {/* Delete */}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteCatId(cat.id)}
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Audit note */}
          <p className="text-xs text-muted-foreground border-t border-border pt-2">
            All changes are recorded with user and timestamp in the audit trail.
          </p>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setCatDialogOpen(false); refetchCategories(); }}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Expense Confirm ──────────────────────── */}
      <AlertDialog open={!!deleteId} onOpenChange={o => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('expense.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('expense.deleteConfirm')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? t('action.deleting') : t('expense.deleteButton')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Delete Category Confirm ─────────────────────── */}
      <AlertDialog open={!!deleteCatId} onOpenChange={o => { if (!o) setDeleteCatId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Category?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this expense category. Existing expense records that used this
              category will not be affected, but it will no longer appear in the dropdown.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDeleteCategory}
              disabled={deletingCat}
            >
              {deletingCat ? 'Deleting…' : 'Delete Category'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
