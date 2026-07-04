/**
 * DrugSalesTab — Dispense drugs to a registered patient and record the sale.
 * Saves to: drug_sales + drug_sale_items + other_payments (auto-appears in revenue).
 * Access: Admin, Branch Admin, Technician
 */
import { useFinancialRefresh } from '@/contexts/FinancialRefreshContext';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import {
  Search, Plus, Trash2, Pill, ShoppingCart, User, Calendar,
  CheckCircle, Package, Printer,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { useStockCheck } from '@/hooks/useStockCheck';
import type { Patient, DrugSale, DrugSaleItem } from '@/types/types';

interface DraftItem {
  drug_name: string;
  quantity: string;
  unit_price: string;
}

const EMPTY_ITEM = (): DraftItem => ({ drug_name: '', quantity: '1', unit_price: '' });

const fmt = (n: number) =>
  'TZS ' + Math.round(n).toLocaleString();

// ── Helpers ────────────────────────────────────────────────────────────────
function itemTotal(item: DraftItem): number {
  const qty   = parseInt(item.quantity) || 0;
  const price = parseFloat(item.unit_price) || 0;
  return qty * price;
}

function grandTotal(items: DraftItem[]): number {
  return items.reduce((s, i) => s + itemTotal(i), 0);
}

// ── Recent sales list ──────────────────────────────────────────────────────
interface SaleRow extends DrugSale { items: DrugSaleItem[] }

export default function DrugSalesTab() {
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();
  const { notifyPaymentSaved } = useFinancialRefresh();
  const { checkStock, deductStock } = useStockCheck();
  const [patSearch, setPatSearch]     = useState('');
  const [patients, setPatients]       = useState<Patient[]>([]);
  const [patLoading, setPatLoading]   = useState(false);
  const [selectedPat, setSelectedPat] = useState<Patient | null>(null);

  // ── Drug items ────────────────────────────────────────────────
  const [items, setItems]   = useState<DraftItem[]>([EMPTY_ITEM()]);
  const [notes, setNotes]   = useState('');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  // ── Recent sales ──────────────────────────────────────────────
  const [sales, setSales]     = useState<SaleRow[]>([]);
  const [loadingSales, setLoadingSales] = useState(true);
  const [salesSearch, setSalesSearch] = useState('');

  // ── Fetch patients matching search ────────────────────────────
  const searchPatients = useCallback(async (q: string) => {
    if (!q.trim()) { setPatients([]); return; }
    setPatLoading(true);
    try {
      let query = supabase
        .from('patients')
        .select('id, patient_id, full_name, phone')
        .or(`full_name.ilike.%${q}%,patient_id.ilike.%${q}%,phone.ilike.%${q}%`)
        .limit(10);
      if (selectedBranchId) query = query.eq('branch_id', selectedBranchId);
      const { data } = await query;
      setPatients(Array.isArray(data) ? (data as Patient[]) : []);
    } finally {
      setPatLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    const t = setTimeout(() => searchPatients(patSearch), 300);
    return () => clearTimeout(t);
  }, [patSearch, searchPatients]);

  // ── Fetch recent drug sales ───────────────────────────────────
  const fetchSales = useCallback(async () => {
    setLoadingSales(true);
    try {
      let q = supabase
        .from('drug_sales')
        .select('*, items:drug_sale_items(*)')
        .order('sale_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50);
      if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
      const { data } = await q;
      setSales(Array.isArray(data) ? (data as SaleRow[]) : []);
    } finally {
      setLoadingSales(false);
    }
  }, [selectedBranchId]);

  useEffect(() => { fetchSales(); }, [fetchSales]);

  // ── Item management ───────────────────────────────────────────
  const updateItem = (idx: number, field: keyof DraftItem, value: string) => {
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, [field]: value } : it));
  };
  const addItem    = () => setItems(prev => [...prev, EMPTY_ITEM()]);
  const removeItem = (idx: number) =>
    setItems(prev => prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev);

  // ── Save sale ─────────────────────────────────────────────────
  const handleSave = async () => {
    if (!selectedPat) { toast.error('Please select a patient'); return; }
    const validItems = items.filter(i => i.drug_name.trim() && parseFloat(i.unit_price) > 0 && parseInt(i.quantity) > 0);
    if (!validItems.length) { toast.error('Add at least one drug with name, quantity, and price'); return; }
    const total = grandTotal(validItems);
    if (total <= 0) { toast.error('Total amount must be greater than 0'); return; }

    setSaving(true);
    try {
      // 1. Insert into other_payments → auto-tracked as revenue
      const { data: payRow, error: payErr } = await supabase
        .from('other_payments')
        .insert({
          payer_name:   selectedPat.full_name,
          service_type: 'Drug Sale',
          amount:       total,
          payment_date: saleDate,
          notes:        notes.trim() || null,
          branch_id:    selectedBranchId ?? null,
          created_by:   profile?.id ?? null,
        })
        .select('id')
        .single();
      if (payErr) throw payErr;

      // 2. Insert drug_sales header
      const { data: saleRow, error: saleErr } = await supabase
        .from('drug_sales')
        .insert({
          sale_date:    saleDate,
          patient_id:   selectedPat.id,
          patient_name: selectedPat.full_name,
          total_amount: total,
          notes:        notes.trim() || null,
          branch_id:    selectedBranchId ?? null,
          created_by:   profile?.id ?? null,
          payment_id:   payRow.id,
        })
        .select('id')
        .single();
      if (saleErr) throw saleErr;

      // 3. Insert line items
      const { error: itemsErr } = await supabase.from('drug_sale_items').insert(
        validItems.map(i => ({
          drug_sale_id: saleRow.id,
          drug_name:    i.drug_name.trim(),
          quantity:     parseInt(i.quantity),
          unit_price:   parseFloat(i.unit_price),
          total_price:  parseFloat(i.unit_price) * parseInt(i.quantity),
        }))
      );
      if (itemsErr) throw itemsErr;

      // 4. Auto-deduct inventory for each drug sold
      let deducted = 0;
      const lowAlerts: string[] = [];
      for (const i of validItems) {
        const qty      = parseInt(i.quantity);
        const drugName = i.drug_name.trim();
        // Search inventory for a matching item (any category — medicines, kits, etc.)
        const stock = await checkStock(drugName, 'medicines', selectedBranchId) ??
                      await checkStock(drugName, 'consumables', selectedBranchId) ??
                      await checkStock(drugName, 'kits', selectedBranchId) ??
                      await checkStock(drugName, 'reagents', selectedBranchId) ??
                      await checkStock(drugName, 'test_strips', selectedBranchId);
        if (!stock) continue; // item not in inventory — skip silently
        const ok = await deductStock(
          stock.itemId, qty,
          `Drug sale to ${selectedPat.full_name}`,
          profile?.id, selectedBranchId,
          saleRow.id, 'drug_sale',
        );
        if (ok) {
          deducted++;
          const remaining = stock.currentStock - qty;
          if (remaining <= 0)             lowAlerts.push(`${drugName} is now OUT OF STOCK`);
          else if (remaining <= stock.minStock) lowAlerts.push(`${drugName} is running LOW (${Math.max(0, remaining)} left)`);
        }
      }
      if (deducted > 0) toast.info(`Inventory auto-updated: ${deducted} item${deducted !== 1 ? 's' : ''} deducted`);
      lowAlerts.forEach(a => toast.warning(a));

      toast.success(`Drug sale saved — ${fmt(total)}`);
      notifyPaymentSaved();
      // Reset form
      setSelectedPat(null);
      setPatSearch('');
      setItems([EMPTY_ITEM()]);
      setNotes('');
      setSaleDate(new Date().toISOString().split('T')[0]);
      fetchSales();
    } catch (err: unknown) {
      toast.error('Failed to save drug sale: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSaving(false);
    }
  };

  const total = grandTotal(items);

  const visibleSales = sales.filter(s =>
    !salesSearch.trim() ||
    s.patient_name.toLowerCase().includes(salesSearch.toLowerCase()) ||
    s.sale_date.includes(salesSearch)
  );

  return (
    <div className="space-y-6">
      {/* ── New Sale Form ─────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Pill className="h-4 w-4 text-primary" />
            New Drug Sale
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Date + Patient row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Sale date */}
            <div className="space-y-1">
              <Label className="text-sm font-normal flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" /> Sale Date
              </Label>
              <Input
                type="date"
                value={saleDate}
                onChange={e => setSaleDate(e.target.value)}
                className="h-9"
              />
            </div>

            {/* Patient selector */}
            <div className="space-y-1">
              <Label className="text-sm font-normal flex items-center gap-1">
                <User className="h-3.5 w-3.5" /> Patient
              </Label>
              {selectedPat ? (
                <div className="flex items-center gap-2 h-9 px-3 rounded-md border border-border bg-muted/40">
                  <CheckCircle className="h-4 w-4 text-green-600 shrink-0" />
                  <span className="flex-1 min-w-0 truncate text-sm font-medium">{selectedPat.full_name}</span>
                  <Badge variant="outline" className="text-xs shrink-0">{selectedPat.patient_id}</Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0 shrink-0"
                    onClick={() => { setSelectedPat(null); setPatSearch(''); }}
                  >×</Button>
                </div>
              ) : (
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={patSearch}
                    onChange={e => setPatSearch(e.target.value)}
                    placeholder="Search by name, ID or phone…"
                    className="h-9 pl-8"
                  />
                  {(patLoading || patients.length > 0) && (
                    <div className="absolute z-20 top-full mt-1 w-full rounded-md border border-border bg-popover shadow-md max-h-48 overflow-y-auto">
                      {patLoading
                        ? <div className="p-2 text-sm text-muted-foreground">Searching…</div>
                        : patients.map(p => (
                          <button
                            key={p.id}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground flex items-center gap-2"
                            onClick={() => { setSelectedPat(p); setPatSearch(''); setPatients([]); }}
                          >
                            <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span className="flex-1 min-w-0 truncate">{p.full_name}</span>
                            <span className="text-xs text-muted-foreground shrink-0">{p.patient_id}</span>
                          </button>
                        ))
                      }
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Drug line items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-normal flex items-center gap-1">
                <Package className="h-3.5 w-3.5" /> Drugs Dispensed
              </Label>
              <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={addItem}>
                <Plus className="h-3 w-3" /> Add Drug
              </Button>
            </div>

            {/* Header row */}
            <div className="hidden md:grid grid-cols-[1fr_80px_120px_120px_32px] gap-2 px-1">
              {['Jina la Dawa', 'Idadi', 'Bei (TZS)', 'Jumla (TZS)', ''].map(h => (
                <span key={h} className="text-xs font-medium text-muted-foreground">{h}</span>
              ))}
            </div>

            {items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-[1fr_80px_120px_120px_32px] gap-2 p-3 md:p-0 rounded-md border md:border-none bg-muted/30 md:bg-transparent">
                <div className="space-y-1 md:space-y-0">
                  <span className="text-xs text-muted-foreground md:hidden">Drug Name</span>
                  <Input
                    value={item.drug_name}
                    onChange={e => updateItem(idx, 'drug_name', e.target.value)}
                    placeholder="Drug name…"
                    className="h-9"
                  />
                </div>
                <div className="space-y-1 md:space-y-0">
                  <span className="text-xs text-muted-foreground md:hidden">Qty</span>
                  <Input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={e => updateItem(idx, 'quantity', e.target.value)}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1 md:space-y-0">
                  <span className="text-xs text-muted-foreground md:hidden">Unit Price (TZS)</span>
                  <Input
                    type="number"
                    min={0}
                    step={100}
                    value={item.unit_price}
                    onChange={e => updateItem(idx, 'unit_price', e.target.value)}
                    placeholder="0"
                    className="h-9"
                  />
                </div>
                <div className="flex items-center">
                  <span className="text-xs text-muted-foreground md:hidden mr-1">Jumla:</span>
                  <span className={`text-sm font-semibold tabular-nums ${itemTotal(item) > 0 ? 'text-primary' : 'text-muted-foreground'}`}>
                    {itemTotal(item) > 0 ? `TZS ${itemTotal(item).toLocaleString()}` : 'TZS 0'}
                  </span>
                </div>
                <div className="flex items-center justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 w-9 p-0 text-destructive hover:bg-destructive/10"
                    onClick={() => removeItem(idx)}
                    disabled={items.length === 1}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <Label className="text-sm font-normal">Notes (optional)</Label>
            <Textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Additional notes…"
              rows={2}
              className="resize-none"
            />
          </div>

          {/* Total + save */}
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pt-3 border-t border-border">
            <div className="flex items-center gap-3 bg-primary/5 rounded-lg px-4 py-2.5 border border-primary/20">
              <ShoppingCart className="h-4 w-4 text-primary shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground font-medium">Jumla Yote</p>
                <p className="text-xl font-bold text-primary tabular-nums">{fmt(total)}</p>
              </div>
            </div>
            <Button
              onClick={handleSave}
              disabled={saving || !selectedPat || total <= 0}
              className="gap-2"
            >
              <Pill className="h-4 w-4" />
              {saving ? 'Inahifadhi…' : 'Hifadhi Mauzo ya Dawa'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ── Recent Sales ──────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CardTitle className="text-base">Mauzo ya Hivi Karibuni</CardTitle>
              {!loadingSales && visibleSales.length > 0 && (
                <span className="text-sm font-semibold text-primary tabular-nums">
                  Jumla: TZS {Math.round(visibleSales.reduce((s, r) => s + Number(r.total_amount), 0)).toLocaleString()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-full md:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={salesSearch}
                  onChange={e => setSalesSearch(e.target.value)}
                  placeholder="Tafuta mgonjwa au tarehe…"
                  className="h-8 pl-8 text-sm"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 shrink-0"
                onClick={() => window.print()}
                title="Chapisha mauzo"
              >
                <Printer className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Chapisha</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap">Tarehe</th>
                  <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap">Mgonjwa</th>
                  <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap">Dawa</th>
                  <th className="text-right px-4 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap">Jumla (TZS)</th>
                </tr>
              </thead>
              <tbody>
                {loadingSales
                  ? Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="border-b border-border">
                      <td className="px-4 py-2"><Skeleton className="h-4 w-20 bg-muted" /></td>
                      <td className="px-4 py-2"><Skeleton className="h-4 w-32 bg-muted" /></td>
                      <td className="px-4 py-2"><Skeleton className="h-4 w-40 bg-muted" /></td>
                      <td className="px-4 py-2"><Skeleton className="h-4 w-16 bg-muted ml-auto" /></td>
                    </tr>
                  ))
                  : visibleSales.length === 0
                    ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted-foreground">
                          Hakuna mauzo ya dawa yaliyorekodiwa bado.
                        </td>
                      </tr>
                    )
                    : visibleSales.map(s => (
                      <tr key={s.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{s.sale_date}</td>
                        <td className="px-4 py-2 whitespace-nowrap font-medium">{s.patient_name}</td>
                        <td className="px-4 py-2">
                          <div className="flex flex-wrap gap-1">
                            {(s.items ?? []).slice(0, 3).map(it => (
                              <Badge key={it.id} variant="secondary" className="text-xs font-normal">
                                {it.drug_name} ×{it.quantity}
                              </Badge>
                            ))}
                            {(s.items ?? []).length > 3 && (
                              <Badge variant="outline" className="text-xs">+{(s.items ?? []).length - 3} zaidi</Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                          {Math.round(s.total_amount).toLocaleString()}
                        </td>
                      </tr>
                    ))
                }
              </tbody>
              {!loadingSales && visibleSales.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/50">
                    <td colSpan={3} className="px-4 py-2.5 text-sm font-bold">Jumla Yote</td>
                    <td className="px-4 py-2.5 text-right font-bold text-primary tabular-nums whitespace-nowrap text-base">
                      TZS {Math.round(visibleSales.reduce((s, r) => s + Number(r.total_amount), 0)).toLocaleString()}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
