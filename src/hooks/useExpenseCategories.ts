import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/db/supabase';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';

export interface ExpenseCategory {
  id: string;
  name: string;
  is_active: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export function useExpenseCategories() {
  const { profile } = useAuth();
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const fetch = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('expense_categories')
        .select('*')
        .order('name', { ascending: true });
      if (error) throw error;
      setCategories(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Failed to load expense categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  /** Active category names for dropdowns */
  const activeNames = categories
    .filter(c => c.is_active)
    .map(c => c.name);

  /** Create a new category and return the created record */
  const create = async (name: string): Promise<ExpenseCategory | null> => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const { data, error } = await supabase
      .from('expense_categories')
      .insert({ name: trimmed, created_by: profile?.id ?? null, updated_by: profile?.id ?? null })
      .select()
      .single();
    if (error) {
      if (error.code === '23505') toast.error('Category already exists');
      else toast.error(error.message);
      return null;
    }
    await fetch();
    return data as ExpenseCategory;
  };

  /** Rename an existing category */
  const rename = async (id: string, name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    const { error } = await supabase
      .from('expense_categories')
      .update({ name: trimmed, updated_by: profile?.id ?? null })
      .eq('id', id);
    if (error) {
      toast.error(error.message);
      return false;
    }
    await fetch();
    return true;
  };

  /** Toggle active/inactive */
  const setActive = async (id: string, is_active: boolean): Promise<boolean> => {
    const { error } = await supabase
      .from('expense_categories')
      .update({ is_active, updated_by: profile?.id ?? null })
      .eq('id', id);
    if (error) { toast.error(error.message); return false; }
    await fetch();
    return true;
  };

  /** Delete a category (admin only) */
  const remove = async (id: string): Promise<boolean> => {
    const { error } = await supabase
      .from('expense_categories')
      .delete()
      .eq('id', id);
    if (error) { toast.error(error.message); return false; }
    await fetch();
    return true;
  };

  return { categories, activeNames, loading, fetch, create, rename, setActive, remove };
}
