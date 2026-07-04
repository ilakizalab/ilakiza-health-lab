/**
 * InventoryPage — complete Inventory & Stock Management module
 *
 * Tabs:
 *  1. Inventory List    — table, search/filter, add/edit/delete, photo upload
 *  2. Stock Movements   — full movement history, filter, export
 *  3. Low Stock Alerts  — items below minimum stock
 *  4. Expiry Alerts     — items expiring within 30 days
 *
 * Dialogs: Add/Edit Item, Add Stock, Remove Stock, Stock Adjustment
 * Reports: Print + PDF + Excel export (inventory list)
 *
 * Permissions:
 *   canManageInventory  (admin | branch_admin) — add/edit/delete/stock-ops
 *   all authenticated   — read-only view
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { toast } from 'sonner';
import {
  Package, PackagePlus, PackageMinus, AlertTriangle, Clock,
  Search, Plus, Pencil, Trash2, Printer, Download,
  ArrowUpCircle, ArrowDownCircle, Settings2, History, RefreshCw,
  ShoppingCart, FlaskConical, TestTube2, Pill, Layers, Link2,
  Zap, Loader2, Bell,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { canManageInventory, canDoStockOperations, canEditInventoryPrices, canDeleteInventory, isAdminOrBranchAdmin } from '@/lib/permissions';
import { useConsumptionRules, type ConsumptionRule } from '@/hooks/useConsumptionRules';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type Category = 'kits' | 'reagents' | 'test_strips' | 'medicines' | 'consumables';
type Unit     = 'box' | 'bottle' | 'pack' | 'vial' | 'strip' | 'test' | 'piece';
type MovementType = 'added' | 'used' | 'removed' | 'adjusted' | 'expired';

type DiscountType = 'percent' | 'fixed';

interface InventoryItem {
  id: string;
  branch_id: string | null;
  category: Category;
  name: string;
  brand: string | null;
  unit: Unit;
  supplier: string | null;
  buying_price: number;
  selling_price: number;
  discount_type: DiscountType;
  discount_value: number;
  final_price: number;
  batch_number: string | null;
  expiry_date: string | null;
  min_stock: number;
  current_stock: number;
  pieces_per_unit: number | null;
  photo_url: string | null;
  barcode: string | null;
  created_at: string;
}

interface StockMovement {
  id: string;
  item_id: string;
  branch_id: string | null;
  movement_type: MovementType;
  quantity: number;
  reason: string | null;
  reference_id: string | null;
  reference_type: string | null;
  performed_by: string | null;
  created_at: string;
  inventory_items?: { name: string; unit: Unit } | null;
  profiles?: { full_name: string | null; username: string | null } | null;
}

const CATEGORIES: { value: Category; label: string; icon: React.ElementType }[] = [
  { value: 'kits',        label: 'Kits',         icon: Package },
  { value: 'reagents',    label: 'Reagents',      icon: FlaskConical },
  { value: 'test_strips', label: 'Test Strips',   icon: TestTube2 },
  { value: 'medicines',   label: 'Medicines',     icon: Pill },
  { value: 'consumables', label: 'Consumables',   icon: Layers },
];

const UNITS: Unit[] = ['box', 'bottle', 'pack', 'vial', 'strip', 'test', 'piece'];

const MOVEMENT_COLORS: Record<MovementType, string> = {
  added:    'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  used:     'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  removed:  'bg-red-500/10 text-red-700 dark:text-red-400',
  adjusted: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
  expired:  'bg-orange-500/10 text-orange-700 dark:text-orange-400',
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function stockStatus(item: InventoryItem): 'out' | 'low' | 'ok' {
  if (item.current_stock === 0)                       return 'out';
  if (item.current_stock <= item.min_stock)           return 'low';
  return 'ok';
}

function stockBadge(item: InventoryItem) {
  const s = stockStatus(item);
  if (s === 'out') return <Badge className="bg-destructive/10 text-destructive border-destructive/30 text-[11px]">Out of Stock</Badge>;
  if (s === 'low') return <Badge className="bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/30 text-[11px]">Low Stock</Badge>;
  return <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[11px]">In Stock</Badge>;
}

function daysUntilExpiry(dateStr: string): number {
  const d = new Date(dateStr);
  const now = new Date();
  return Math.ceil((d.getTime() - now.getTime()) / 86400000);
}

/** Compute final selling price after discount */
function calcFinalPrice(selling: number, dtype: DiscountType, dvalue: number): number {
  if (!dvalue || dvalue <= 0) return selling;
  if (dtype === 'percent') {
    const pct = Math.min(dvalue, 100);
    return Math.max(0, selling - (selling * pct) / 100);
  }
  return Math.max(0, selling - dvalue);
}

/** Format discount label for display */
function discountLabel(item: InventoryItem): string {
  if (!item.discount_value || item.discount_value <= 0) return '—';
  return item.discount_type === 'percent'
    ? `${item.discount_value}%`
    : `TZS ${item.discount_value.toLocaleString()}`;
}

function today(): string {
  return new Date().toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: '2-digit' });
}

function fmtDate(d: string | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-GB');
}

function fmtTs(ts: string): string {
  return new Date(ts).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
}

function categoryLabel(c: string): string {
  return CATEGORIES.find(x => x.value === c)?.label ?? c;
}

/** Format current stock as "N boxes (M pcs)" when pieces_per_unit > 1, else just "N unit(s)" */
function fmtStock(item: InventoryItem): string {
  const ppu = item.pieces_per_unit ?? 1;
  if (ppu > 1 && item.unit === 'box') {
    const boxes = Math.floor(item.current_stock / ppu);
    const rem   = item.current_stock % ppu;
    const parts: string[] = [];
    if (boxes > 0) parts.push(`${boxes} box${boxes !== 1 ? 'es' : ''}`);
    if (rem   > 0) parts.push(`${rem} pc${rem  !== 1 ? 's' : ''}`);
    return parts.length ? `${item.current_stock} pcs (${parts.join(' + ')})` : '0 pcs';
  }
  return `${item.current_stock} ${item.unit}(s)`;
}

/** Print HTML in a new window */
function printHTML(html: string, title: string) {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) { toast.error('Popup blocked — allow popups to print'); return; }
  win.document.write(`<!DOCTYPE html><html><head><title>${title}</title>
    <style>
      body{font-family:Arial,sans-serif;font-size:11px;color:#111;margin:24px}
      h1{font-size:15px;margin-bottom:4px}
      h2{font-size:12px;margin-bottom:16px;color:#555}
      table{width:100%;border-collapse:collapse}
      th,td{border:1px solid #ccc;padding:5px 8px;text-align:left;font-size:10px}
      th{background:#f0f4f8;font-weight:700}
      .low{color:#b45309}.out{color:#dc2626}.ok{color:#15803d}
      @media print{body{margin:0}}
    </style></head><body>${html}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => { win.print(); win.close(); }, 400);
}

/** Export data as CSV download */
function exportCSV(rows: string[][], filename: string) {
  const csv = rows.map(r => r.map(c => `"${(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────────────────────
// Print template
// ─────────────────────────────────────────────────────────────────────────────

function buildInventoryPrintHTML(items: InventoryItem[], branchLabel: string): string {
  const totalValue = items.reduce((s, i) => s + i.current_stock * i.buying_price, 0);
  const rows = items.map(i => {
    const s = stockStatus(i);
    return `<tr>
      <td>${i.name}</td>
      <td>${categoryLabel(i.category)}</td>
      <td>${i.brand ?? '—'}</td>
      <td>${i.unit}</td>
      <td class="${s}">${i.current_stock}</td>
      <td>${i.min_stock}</td>
      <td>${i.batch_number ?? '—'}</td>
      <td>${fmtDate(i.expiry_date)}</td>
      <td>${i.supplier ?? '—'}</td>
      <td>TZS ${i.buying_price.toLocaleString()}</td>
      <td>TZS ${i.selling_price.toLocaleString()}</td>
      <td>${discountLabel(i)}</td>
      <td>TZS ${i.final_price.toLocaleString()}</td>
      <td>TZS ${(i.current_stock * i.buying_price).toLocaleString()}</td>
    </tr>`;
  }).join('');

  return `
    <h1>ILAKIZA HEALTH DIAGNOSTIC LABORATORY</h1>
    <h2>Inventory Report — ${branchLabel} — ${today()}</h2>
    <p style="margin-bottom:12px">
      Total items: <strong>${items.length}</strong> &nbsp;|&nbsp;
      Total stock value: <strong>TZS ${totalValue.toLocaleString()}</strong>
    </p>
    <table>
      <thead><tr>
        <th>Name</th><th>Category</th><th>Brand</th><th>Unit</th>
        <th>Stock</th><th>Min</th><th>Batch</th><th>Expiry</th>
        <th>Supplier</th><th>Buy Price</th><th>Sell Price</th>
        <th>Discount</th><th>Final Price</th><th>Stock Value</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="margin-top:16px;font-size:10px;color:#888">
      Generated: ${new Date().toLocaleString('en-GB')}
    </p>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Empty form helpers
// ─────────────────────────────────────────────────────────────────────────────

function emptyForm(): Partial<InventoryItem> & { opening_stock_qty?: number } {
  return {
    category: 'kits', name: '', brand: '', unit: 'box', supplier: '',
    buying_price: 0, selling_price: 0,
    discount_type: 'percent', discount_value: 0, final_price: 0,
    batch_number: '', expiry_date: '',
    min_stock: 0, current_stock: 0, pieces_per_unit: 1, barcode: '',
    opening_stock_qty: 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Page Component
// ─────────────────────────────────────────────────────────────────────────────

export default function InventoryPage() {
  const { profile } = useAuth();
  const { selectedBranchId, selectedBranch, branches } = useBranch();
  const role = profile?.role;
  const canManage    = canManageInventory(role);
  const canStockOps  = canDoStockOperations(role);
  const canPrices    = canEditInventoryPrices(role);
  const canDelete    = canDeleteInventory(role);
  const canRules     = isAdminOrBranchAdmin(role);

  // ── Consumption rules ────────────────────────────────────────────────────
  const { fetchRules, autoSyncRulesForItem, autoSyncAllRules } = useConsumptionRules();
  const [rules, setRules]               = useState<ConsumptionRule[]>([]);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [ruleDialog, setRuleDialog]     = useState(false);
  const [editRule, setEditRule]         = useState<ConsumptionRule | null>(null);
  const [ruleForm, setRuleForm]         = useState<{ test_name: string; inventory_item_id: string; quantity: number; notes: string }>({
    test_name: '', inventory_item_id: '', quantity: 1, notes: '',
  });
  const [ruleSaving, setRuleSaving]     = useState(false);
  const [syncing, setSyncing]           = useState(false);

  const loadRules = useCallback(async () => {
    setRulesLoading(true);
    setRules(await fetchRules(selectedBranchId));
    setRulesLoading(false);
  }, [fetchRules, selectedBranchId]);

  useEffect(() => { loadRules(); }, [loadRules]);

  // ── Data state ──────────────────────────────────────────────────────────
  const [items, setItems]         = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading]     = useState(true);
  const [movLoading, setMovLoading] = useState(false);

  // stockTotals[itemId] = { totalIn, totalOut }
  const [stockTotals, setStockTotals] = useState<Record<string, { totalIn: number; totalOut: number }>>({});

  // ── Search / filter ─────────────────────────────────────────────────────
  const [search, setSearch]       = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<string>('list');
  const [movSearch, setMovSearch] = useState('');
  const [movTypeFilter, setMovTypeFilter] = useState<string>('all');

  // ── Usage History ────────────────────────────────────────────────────────
  const [histSearch, setHistSearch]   = useState('');
  const [histItemFilter, setHistItemFilter] = useState<string>('all');
  const [histExpanded, setHistExpanded] = useState<Set<string>>(new Set());

  // ── Item dialog ─────────────────────────────────────────────────────────
  const [itemDialog, setItemDialog] = useState(false);
  const [editItem, setEditItem]     = useState<InventoryItem | null>(null);
  const [form, setForm]             = useState<Partial<InventoryItem> & { opening_stock_qty?: number }>(emptyForm());
  const [photoFile, setPhotoFile]   = useState<File | null>(null);
  const [saving, setSaving]         = useState(false);

  // ── Stock operation dialogs ─────────────────────────────────────────────
  const [stockDialog, setStockDialog] = useState<'add' | 'remove' | 'adjust' | null>(null);
  const [activeItem, setActiveItem]   = useState<InventoryItem | null>(null);
  const [stockQty, setStockQty]       = useState('');
  const [stockReason, setStockReason] = useState('');
  const [stockBatch, setStockBatch]   = useState('');
  const [stockExpiry, setStockExpiry] = useState('');
  const [stockSaving, setStockSaving] = useState(false);

  // ── Delete ──────────────────────────────────────────────────────────────
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [deleteItem, setDeleteItem]     = useState<InventoryItem | null>(null);

  const branchLabel = selectedBranch?.name ?? (branches.length === 0 ? 'All Branches' : 'All Branches');

  // ─────────────────────────────────────────────────────────────────────────
  // Data fetching
  // ─────────────────────────────────────────────────────────────────────────

  const fetchItems = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('inventory_items')
      .select('*')
      .order('name');
    if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
    const { data, error } = await q;
    if (error) toast.error('Failed to load inventory');
    else setItems(data ?? []);
    setLoading(false);
  }, [selectedBranchId]);

  /** Fetch aggregate add/remove totals per item from stock_movements */
  const fetchStockTotals = useCallback(async () => {
    let q = supabase
      .from('stock_movements')
      .select('item_id, movement_type, quantity');
    if (selectedBranchId) q = q.or(`branch_id.eq.${selectedBranchId},branch_id.is.null`);
    const { data } = await q;
    if (!data) return;
    const totals: Record<string, { totalIn: number; totalOut: number }> = {};
    (data as { item_id: string; movement_type: string; quantity: number }[]).forEach(m => {
      if (!totals[m.item_id]) totals[m.item_id] = { totalIn: 0, totalOut: 0 };
      if (m.movement_type === 'added')                             totals[m.item_id].totalIn  += Number(m.quantity);
      if (['removed','used','expired'].includes(m.movement_type)) totals[m.item_id].totalOut += Number(m.quantity);
    });
    setStockTotals(totals);
  }, [selectedBranchId]);

  const fetchMovements = useCallback(async () => {
    setMovLoading(true);
    let q = supabase
      .from('stock_movements')
      .select('*, inventory_items(name, unit), profiles!performed_by(full_name, username)')
      .order('created_at', { ascending: false })
      .limit(300);
    if (selectedBranchId) q = q.or(`branch_id.eq.${selectedBranchId},branch_id.is.null`);
    const { data, error } = await q;
    if (error) {
      console.error('[fetchMovements] Supabase error:', error);
      toast.error(`Failed to load movements: ${error.message}`);
    } else {
      setMovements((data ?? []) as StockMovement[]);
    }
    setMovLoading(false);
  }, [selectedBranchId]);

  useEffect(() => {
    fetchItems();
    fetchMovements();
    fetchStockTotals();
  }, [fetchItems, fetchMovements, fetchStockTotals]);

  // ─────────────────────────────────────────────────────────────────────────
  // Filtered views
  // ─────────────────────────────────────────────────────────────────────────

  const filteredItems = items.filter(i => {
    const q = search.toLowerCase();
    const matchSearch = !q || i.name.toLowerCase().includes(q)
      || (i.brand ?? '').toLowerCase().includes(q)
      || (i.supplier ?? '').toLowerCase().includes(q)
      || (i.batch_number ?? '').toLowerCase().includes(q);
    const matchCat    = catFilter === 'all' || i.category === catFilter;
    const matchStatus = statusFilter === 'all' || stockStatus(i) === statusFilter;
    return matchSearch && matchCat && matchStatus;
  });

  const lowStockItems = items.filter(i => stockStatus(i) === 'low' || stockStatus(i) === 'out');

  const expiryItems = items.filter(i => {
    if (!i.expiry_date) return false;
    return daysUntilExpiry(i.expiry_date) <= 30;
  }).sort((a, b) => daysUntilExpiry(a.expiry_date!) - daysUntilExpiry(b.expiry_date!));

  const filteredMovements = movements.filter(m => {
    const q = movSearch.toLowerCase();
    const name = m.inventory_items?.name ?? '';
    const by   = m.profiles?.full_name ?? m.profiles?.username ?? '';
    const matchSearch = !q || name.toLowerCase().includes(q) || by.toLowerCase().includes(q);
    const matchType   = movTypeFilter === 'all' || m.movement_type === movTypeFilter;
    return matchSearch && matchType;
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Item CRUD
  // ─────────────────────────────────────────────────────────────────────────

  function openAdd() {
    setEditItem(null);
    setForm(emptyForm());
    setPhotoFile(null);
    setItemDialog(true);
  }

  function openEdit(item: InventoryItem) {
    setEditItem(item);
    const ppu = item.pieces_per_unit ?? 1;
    setForm({
      ...item,
      pieces_per_unit: ppu,
      // opening_stock_qty not relevant on edit; derive from current stock for display
      opening_stock_qty: ppu > 1 ? Math.floor(item.current_stock / ppu) : item.current_stock,
    });
    setPhotoFile(null);
    setItemDialog(true);
  }

  async function handleSaveItem() {
    if (!form.name?.trim()) { toast.error('Item name is required'); return; }
    if (!form.category)     { toast.error('Category is required');  return; }
    if (!form.unit)         { toast.error('Unit is required');      return; }
    setSaving(true);
    try {
      let photo_url = form.photo_url ?? null;

      // Upload photo if selected
      if (photoFile) {
        const ext  = photoFile.name.split('.').pop();
        const path = `${profile?.id ?? 'anon'}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('inventory-photos')
          .upload(path, photoFile, { upsert: true });
        if (upErr) { toast.error('Photo upload failed'); setSaving(false); return; }
        const { data: urlData } = supabase.storage.from('inventory-photos').getPublicUrl(path);
        photo_url = urlData.publicUrl;
      }

      const ppu = Number(form.pieces_per_unit) || 1;
      const openingQty = Number(form.opening_stock_qty) || 0;
      // For new items: current_stock = opening qty × pieces_per_unit (total pieces)
      // For edits: keep existing current_stock unchanged (stock ops manage it)
      const computedStock = editItem
        ? Number(form.current_stock) || 0
        : openingQty * ppu;

      const payload = {
        category:      form.category,
        name:          form.name!.trim(),
        brand:         form.brand?.trim() || null,
        unit:          form.unit,
        supplier:      form.supplier?.trim() || null,
        buying_price:  Number(form.buying_price) || 0,
        selling_price: Number(form.selling_price) || 0,
        discount_type:  form.discount_type ?? 'percent',
        discount_value: Number(form.discount_value) || 0,
        final_price:    calcFinalPrice(
          Number(form.selling_price) || 0,
          form.discount_type ?? 'percent',
          Number(form.discount_value) || 0,
        ),
        batch_number:  form.batch_number?.trim() || null,
        expiry_date:   form.expiry_date || null,
        min_stock:     Number(form.min_stock) || 0,
        current_stock: computedStock,
        pieces_per_unit: ppu,
        barcode:       form.barcode?.trim() || null,
        branch_id:     selectedBranchId ?? null,
        photo_url,
      };

      if (editItem) {
        const { error } = await supabase.from('inventory_items').update(payload).eq('id', editItem.id);
        if (error) throw error;
        toast.success('Item updated');
      } else {
        const { data: inserted, error } = await supabase
          .from('inventory_items')
          .insert({ ...payload, created_by: profile?.id })
          .select('id')
          .single();
        if (error) throw error;
        toast.success('Item added to inventory');
        // Auto-create consumption rules for any test types matching this item name
        if (inserted?.id) {
          autoSyncRulesForItem(inserted.id, payload.name, selectedBranchId, profile?.id)
            .then(n => {
              if (n > 0) {
                toast.success(`🔗 Auto-linked ${n} consumption rule${n !== 1 ? 's' : ''} for "${payload.name}"`);
                loadRules();
              }
            });
        }
      }
      setItemDialog(false);
      fetchItems();
    } catch (e: unknown) {
      toast.error((e as Error).message ?? 'Failed to save item');
    }
    setSaving(false);
  }

  async function handleDeleteItem() {
    if (!deleteItem) return;
    const { error } = await supabase.from('inventory_items').delete().eq('id', deleteItem.id);
    if (error) toast.error('Failed to delete item');
    else { toast.success('Item deleted'); fetchItems(); fetchMovements(); }
    setDeleteDialog(false);
    setDeleteItem(null);
  }  // ─────────────────────────────────────────────────────────────────────────
  // Consumption Rules CRUD
  // ─────────────────────────────────────────────────────────────────────────

  function openAddRule() {
    setEditRule(null);
    setRuleForm({ test_name: '', inventory_item_id: '', quantity: 1, notes: '' });
    setRuleDialog(true);
  }

  function openEditRule(r: ConsumptionRule) {
    setEditRule(r);
    setRuleForm({ test_name: r.test_name, inventory_item_id: r.inventory_item_id, quantity: r.quantity, notes: r.notes ?? '' });
    setRuleDialog(true);
  }

  async function handleSyncAll() {
    setSyncing(true);
    const n = await autoSyncAllRules(selectedBranchId, profile?.id);
    if (n > 0) {
      toast.success(`🔗 Auto-linked ${n} new consumption rule${n !== 1 ? 's' : ''} from your inventory`);
      loadRules();
    } else {
      toast.info('All inventory items are already linked — no new rules needed');
    }
    setSyncing(false);
  }

  async function handleSaveRule() {
    if (!ruleForm.test_name.trim())        { toast.error('Test name is required');      return; }
    if (!ruleForm.inventory_item_id)       { toast.error('Inventory item is required'); return; }
    if (ruleForm.quantity < 1)             { toast.error('Quantity must be at least 1'); return; }
    setRuleSaving(true);
    const payload = {
      test_name:         ruleForm.test_name.trim(),
      inventory_item_id: ruleForm.inventory_item_id,
      quantity:          ruleForm.quantity,
      notes:             ruleForm.notes.trim() || null,
      branch_id:         selectedBranchId ?? null,
    };
    if (editRule) {
      const { error } = await supabase.from('test_consumption_rules').update(payload).eq('id', editRule.id);
      if (error) { toast.error('Failed to update rule'); setRuleSaving(false); return; }
      toast.success('Rule updated');
    } else {
      const { error } = await supabase.from('test_consumption_rules').insert({ ...payload, created_by: profile?.id });
      if (error) { toast.error('Failed to create rule'); setRuleSaving(false); return; }
      toast.success('Consumption rule created');
    }
    setRuleDialog(false);
    loadRules();
    setRuleSaving(false);
  }

  async function handleDeleteRule(id: string) {
    const { error } = await supabase.from('test_consumption_rules').delete().eq('id', id);
    if (error) toast.error('Failed to delete rule');
    else { toast.success('Rule deleted'); loadRules(); }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Stock Operations
  // ─────────────────────────────────────────────────────────────────────────

  function openStockOp(type: 'add' | 'remove' | 'adjust', item: InventoryItem) {
    setActiveItem(item);
    setStockDialog(type);
    setStockQty('');
    setStockReason('');
    setStockBatch('');
    setStockExpiry('');
  }

  async function handleStockOp() {
    if (!activeItem || !stockDialog) return;
    const qty = parseInt(stockQty, 10);
    if (isNaN(qty) || qty <= 0) { toast.error('Enter a valid positive quantity'); return; }
    if (stockDialog === 'remove' && qty > activeItem.current_stock) {
      toast.error(`Cannot remove more than current stock (${activeItem.current_stock})`);
      return;
    }
    if (stockDialog === 'remove' && !stockReason) { toast.error('Reason is required'); return; }
    if (stockDialog === 'adjust' && !stockReason.trim()) { toast.error('Reason is required'); return; }
    setStockSaving(true);

    try {
      let newStock = activeItem.current_stock;
      let mvType: MovementType;

      if (stockDialog === 'add') {
        newStock += qty;
        mvType = 'added';
      } else if (stockDialog === 'remove') {
        newStock -= qty;
        mvType = 'removed';
      } else {
        newStock = qty; // adjust = set to
        mvType = 'adjusted';
      }

      // Update stock quantity
      const updatePayload: Partial<InventoryItem> = { current_stock: newStock };
      if (stockDialog === 'add') {
        if (stockBatch)  updatePayload.batch_number = stockBatch;
        if (stockExpiry) updatePayload.expiry_date  = stockExpiry;
      }

      const { error: upErr } = await supabase
        .from('inventory_items')
        .update(updatePayload)
        .eq('id', activeItem.id);
      if (upErr) throw upErr;

      // Record movement
      const { error: mvErr } = await supabase.from('stock_movements').insert({
        item_id:       activeItem.id,
        branch_id:     selectedBranchId ?? null,
        movement_type: mvType,
        quantity:      stockDialog === 'adjust' ? qty : qty,
        reason:        stockReason?.trim() || null,
        performed_by:  profile?.id,
        reference_type: 'manual',
      });
      if (mvErr) throw mvErr;

      const labels = { add: 'Stock added', remove: 'Stock removed', adjust: 'Stock adjusted' };
      toast.success(labels[stockDialog]);
      setStockDialog(null);
      fetchItems();
      fetchMovements();
    } catch (e: unknown) {
      toast.error((e as Error).message ?? 'Failed to update stock');
    }
    setStockSaving(false);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Reports
  // ─────────────────────────────────────────────────────────────────────────

  function handlePrint() {
    printHTML(buildInventoryPrintHTML(filteredItems, branchLabel), 'Inventory Report');
  }

  function handleExportCSV() {
    const header = ['Name', 'Category', 'Brand', 'Unit', 'Current Stock', 'Min Stock',
                    'Batch', 'Expiry', 'Supplier', 'Buying Price', 'Selling Price',
                    'Discount Type', 'Discount Value', 'Final Price', 'Stock Value'];
    const rows = filteredItems.map(i => [
      i.name, categoryLabel(i.category), i.brand ?? '', i.unit,
      String(i.current_stock), String(i.min_stock),
      i.batch_number ?? '', fmtDate(i.expiry_date),
      i.supplier ?? '', String(i.buying_price), String(i.selling_price),
      i.discount_type, String(i.discount_value), String(i.final_price),
      String(i.current_stock * i.buying_price),
    ]);
    exportCSV([header, ...rows], `inventory-${new Date().toISOString().split('T')[0]}.csv`);
    toast.success('CSV exported');
  }

  function handleExportMovementsCSV() {
    const header = ['Date', 'Item', 'Type', 'Qty', 'Reason', 'Performed By'];
    const rows = filteredMovements.map(m => [
      fmtTs(m.created_at),
      m.inventory_items?.name ?? '—',
      m.movement_type,
      String(m.quantity),
      m.reason ?? '',
      m.profiles?.full_name ?? m.profiles?.username ?? '—',
    ]);
    exportCSV([header, ...rows], `stock-movements-${new Date().toISOString().split('T')[0]}.csv`);
    toast.success('Movements exported');
  }

  // ── Summary counts + low-stock notification ─────────────────────────────
  const totalValue  = items.reduce((s, i) => s + i.current_stock * i.buying_price, 0);
  const outCount    = items.filter(i => stockStatus(i) === 'out').length;
  const lowCount    = items.filter(i => stockStatus(i) === 'low').length;
  const expiryCount = expiryItems.length;

  // Show notification once per load when low/out-of-stock items exist
  const notifiedRef = useRef(false);
  useEffect(() => {
    if (loading) { notifiedRef.current = false; return; }
    if (notifiedRef.current) return;
    notifiedRef.current = true;
    if (outCount > 0) {
      toast.warning(`⚠️ ${outCount} item${outCount > 1 ? 's are' : ' is'} OUT OF STOCK — restock immediately!`, {
        duration: 6000,
        action: { label: 'View', onClick: () => setActiveTab('lowstock') },
      });
    } else if (lowCount > 0) {
      toast.warning(`🔔 ${lowCount} item${lowCount > 1 ? 's are' : ' is'} running LOW on stock`, {
        duration: 5000,
        action: { label: 'View', onClick: () => setActiveTab('lowstock') },
      });
    }
  }, [loading, outCount, lowCount]);

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  if (!profile) return null;

  return (
    <MainLayout>
      <PageHeader
        icon={Package}
        title="Inventory & Stock Management"
        subtitle="Manage laboratory kits, reagents, test strips, medicines and consumables"
      />

      {/* ── Summary cards ──────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
        {[
          { label: 'Total Items',   value: items.length,  icon: Package,       color: 'text-primary',    bg: 'bg-primary/10',       onClick: () => { setActiveTab('list'); setStatusFilter('all'); } },
          { label: 'Stock Value',   value: `TZS ${totalValue.toLocaleString()}`, icon: ShoppingCart, color: 'text-emerald-600', bg: 'bg-emerald-500/10', onClick: () => { setActiveTab('list'); setStatusFilter('all'); } },
          { label: 'Low Stock',     value: lowCount,      icon: AlertTriangle, color: 'text-orange-600', bg: 'bg-orange-500/10',    onClick: () => { setActiveTab('list'); setStatusFilter('low'); } },
          { label: 'Out of Stock',  value: outCount,      icon: PackageMinus,  color: 'text-destructive', bg: 'bg-destructive/10',  onClick: () => { setActiveTab('list'); setStatusFilter('out'); } },
          { label: 'Expiring Soon', value: expiryCount,   icon: Clock,         color: 'text-amber-600',  bg: 'bg-amber-500/10',     onClick: () => setActiveTab('expiry') },
        ].map(c => {
          const Icon = c.icon;
          return (
            <Card
              key={c.label}
              className="h-full cursor-pointer hover:shadow-md hover:ring-1 hover:ring-border transition-all duration-150"
              onClick={c.onClick}
            >
              <CardContent className="p-4 flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl ${c.bg} flex items-center justify-center shrink-0`}>
                  <Icon className={`w-4 h-4 ${c.color}`} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">{c.label}</p>
                  <p className={`text-sm font-bold tabular-nums ${c.color}`}>{c.value}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* ── Tabs ───────────────────────────────────────────────────── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4 flex-wrap h-auto gap-1">
          <TabsTrigger value="list"      className="flex items-center gap-1.5"><Package className="w-3.5 h-3.5" />Inventory</TabsTrigger>
          <TabsTrigger value="movements" className="flex items-center gap-1.5"><History className="w-3.5 h-3.5" />Movements</TabsTrigger>
          <TabsTrigger value="usage"     className="flex items-center gap-1.5"><ArrowDownCircle className="w-3.5 h-3.5" />Usage History</TabsTrigger>
          <TabsTrigger value="lowstock"  className="flex items-center gap-1.5 relative">
            <AlertTriangle className="w-3.5 h-3.5" />Low Stock
            {(lowCount + outCount) > 0 && (
              <span className="ml-1 bg-orange-500 text-white text-[10px] rounded-full px-1.5 py-0.5 font-bold">
                {lowCount + outCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="expiry"    className="flex items-center gap-1.5 relative">
            <Clock className="w-3.5 h-3.5" />Expiry Alerts
            {expiryCount > 0 && (
              <span className="ml-1 bg-amber-500 text-white text-[10px] rounded-full px-1.5 py-0.5 font-bold">
                {expiryCount}
              </span>
            )}
          </TabsTrigger>
          {canRules && (
            <TabsTrigger value="rules" className="flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />Consumption Rules
            </TabsTrigger>
          )}
        </TabsList>

        {/* ────────────── TAB 1: Inventory List ────────────── */}
        <TabsContent value="list">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <CardTitle className="text-sm font-semibold flex-1">Inventory Items</CardTitle>
                {/* Toolbar */}
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => { fetchItems(); fetchMovements(); }} className="gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5" />Refresh
                  </Button>
                  <Button variant="outline" size="sm" onClick={handlePrint} className="gap-1.5">
                    <Printer className="w-3.5 h-3.5" />Print
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleExportCSV} className="gap-1.5">
                    <Download className="w-3.5 h-3.5" />CSV
                  </Button>
                  {canManage && (
                    <Button size="sm" onClick={openAdd} className="gap-1.5">
                      <Plus className="w-3.5 h-3.5" />Add Item
                    </Button>
                  )}
                </div>
              </div>
              {/* Filters */}
              <div className="flex flex-col md:flex-row gap-2 pt-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search name, brand, supplier, batch…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="pl-8 h-8 text-sm"
                  />
                </div>
                <Select value={catFilter} onValueChange={setCatFilter}>
                  <SelectTrigger className="h-8 w-full md:w-40 text-sm">
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-8 w-full md:w-36 text-sm">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="ok">In Stock</SelectItem>
                    <SelectItem value="low">Low Stock</SelectItem>
                    <SelectItem value="out">Out of Stock</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Photo</TableHead>
                      <TableHead className="whitespace-nowrap">Name</TableHead>
                      <TableHead className="whitespace-nowrap">Category</TableHead>
                      <TableHead className="whitespace-nowrap">Brand</TableHead>
                      <TableHead className="whitespace-nowrap">Unit</TableHead>
                      <TableHead className="whitespace-nowrap">Stock</TableHead>
                      <TableHead className="whitespace-nowrap text-center">Received</TableHead>
                      <TableHead className="whitespace-nowrap text-center">Used</TableHead>
                      <TableHead className="whitespace-nowrap text-center">Balance</TableHead>
                      <TableHead className="whitespace-nowrap">Min</TableHead>
                      <TableHead className="whitespace-nowrap">Expiry</TableHead>
                      <TableHead className="whitespace-nowrap">Buy Price</TableHead>
                      <TableHead className="whitespace-nowrap">Sell Price</TableHead>
                      <TableHead className="whitespace-nowrap">Discount</TableHead>
                      <TableHead className="whitespace-nowrap">Final Price</TableHead>
                      <TableHead className="whitespace-nowrap">Status</TableHead>
                      <TableHead className="whitespace-nowrap text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <TableRow key={i}>
                          {Array.from({ length: 11 }).map((__, j) => (
                            <TableCell key={j}><Skeleton className="h-4 w-full bg-muted" /></TableCell>
                          ))}
                        </TableRow>
                      ))
                    ) : filteredItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={11} className="text-center py-10 text-muted-foreground">
                          <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
                          {search || catFilter !== 'all' || statusFilter !== 'all'
                            ? 'No items match your filters'
                            : 'No inventory items yet — add your first item'}
                        </TableCell>
                      </TableRow>
                    ) : filteredItems.map(item => (
                      <TableRow key={item.id}>
                        <TableCell>
                          {item.photo_url
                            ? <img src={item.photo_url} alt={item.name} className="w-8 h-8 rounded object-cover border border-border" />
                            : <div className="w-8 h-8 rounded bg-muted flex items-center justify-center"><Package className="w-4 h-4 text-muted-foreground" /></div>
                          }
                        </TableCell>
                        <TableCell className="font-medium whitespace-nowrap">{item.name}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge variant="outline" className="text-[11px]">{categoryLabel(item.category)}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{item.brand ?? '—'}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm capitalize">{item.unit}</TableCell>
                        <TableCell className="whitespace-nowrap font-semibold tabular-nums">
                          <span title={`${item.current_stock} total pieces`}>{fmtStock(item)}</span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-center tabular-nums text-emerald-700 font-medium">
                          {(stockTotals[item.id ?? '']?.totalIn ?? 0).toLocaleString()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-center tabular-nums text-red-600 font-medium">
                          {(stockTotals[item.id ?? '']?.totalOut ?? 0).toLocaleString()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-center tabular-nums font-bold text-primary">
                          {/* Balance = current_stock from DB (authoritative), fall back to movement-derived if movements exist */}
                          {(() => {
                            const tot = stockTotals[item.id ?? ''];
                            const hasMovements = tot && (tot.totalIn > 0 || tot.totalOut > 0);
                            const balance = hasMovements
                              ? Math.max(0, tot.totalIn - tot.totalOut)
                              : item.current_stock;
                            const dbMismatch = hasMovements && balance !== item.current_stock;
                            return (
                              <span
                                className={dbMismatch ? 'text-orange-600' : ''}
                                title={dbMismatch ? `DB stock: ${item.current_stock} | Calculated: ${balance}` : ''}
                              >
                                {balance.toLocaleString()}
                              </span>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">{item.min_stock}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {item.expiry_date ? (
                            <span className={daysUntilExpiry(item.expiry_date) <= 30 ? 'text-amber-600 font-medium' : ''}>
                              {fmtDate(item.expiry_date)}
                            </span>
                          ) : '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm tabular-nums">
                          TZS {item.buying_price.toLocaleString()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm tabular-nums text-muted-foreground line-through">
                          TZS {item.selling_price.toLocaleString()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {item.discount_value > 0
                            ? <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[11px]">{discountLabel(item)}</Badge>
                            : <span className="text-muted-foreground">—</span>
                          }
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          TZS {item.final_price.toLocaleString()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{stockBadge(item)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {canStockOps && (
                              <>
                                <Button size="icon" variant="ghost" className="h-7 w-7" title="Add Stock"
                                  onClick={() => openStockOp('add', item)}>
                                  <ArrowUpCircle className="w-3.5 h-3.5 text-emerald-600" />
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7" title="Remove Stock"
                                  onClick={() => openStockOp('remove', item)}>
                                  <ArrowDownCircle className="w-3.5 h-3.5 text-red-600" />
                                </Button>
                              </>
                            )}
                            {canManage && (
                              <>
                                <Button size="icon" variant="ghost" className="h-7 w-7" title="Adjust Stock"
                                  onClick={() => openStockOp('adjust', item)}>
                                  <Settings2 className="w-3.5 h-3.5 text-violet-600" />
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7" title="Edit Item"
                                  onClick={() => openEdit(item)}>
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                              </>
                            )}
                            {canDelete && (
                              <Button size="icon" variant="ghost" className="h-7 w-7" title="Delete Item"
                                onClick={() => { setDeleteItem(item); setDeleteDialog(true); }}>
                                <Trash2 className="w-3.5 h-3.5 text-destructive" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────────── TAB 2: Stock Movements ────────────── */}
        <TabsContent value="movements">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <CardTitle className="text-sm font-semibold flex-1">Stock Movement History</CardTitle>
                <Button variant="outline" size="sm" onClick={handleExportMovementsCSV} className="gap-1.5">
                  <Download className="w-3.5 h-3.5" />Export CSV
                </Button>
              </div>
              <div className="flex flex-col md:flex-row gap-2 pt-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search item name or performed by…"
                    value={movSearch}
                    onChange={e => setMovSearch(e.target.value)}
                    className="pl-8 h-8 text-sm"
                  />
                </div>
                <Select value={movTypeFilter} onValueChange={setMovTypeFilter}>
                  <SelectTrigger className="h-8 w-full md:w-40 text-sm">
                    <SelectValue placeholder="Movement Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="added">Added</SelectItem>
                    <SelectItem value="used">Used</SelectItem>
                    <SelectItem value="removed">Removed</SelectItem>
                    <SelectItem value="adjusted">Adjusted</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Date</TableHead>
                      <TableHead className="whitespace-nowrap">Item</TableHead>
                      <TableHead className="whitespace-nowrap">Type</TableHead>
                      <TableHead className="whitespace-nowrap">Qty</TableHead>
                      <TableHead className="whitespace-nowrap">Reason</TableHead>
                      <TableHead className="whitespace-nowrap">Performed By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movLoading ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <TableRow key={i}>
                          {Array.from({ length: 6 }).map((__, j) => (
                            <TableCell key={j}><Skeleton className="h-4 w-full bg-muted" /></TableCell>
                          ))}
                        </TableRow>
                      ))
                    ) : filteredMovements.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                          <History className="w-8 h-8 mx-auto mb-2 opacity-30" />
                          No stock movements found
                        </TableCell>
                      </TableRow>
                    ) : filteredMovements.map(m => (
                      <TableRow key={m.id}>
                        <TableCell className="whitespace-nowrap text-sm">{fmtTs(m.created_at)}</TableCell>
                        <TableCell className="whitespace-nowrap font-medium">{m.inventory_items?.name ?? '—'}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge className={`${MOVEMENT_COLORS[m.movement_type]} border text-[11px] capitalize`}>
                            {m.movement_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-semibold tabular-nums">
                          {m.movement_type === 'removed' || m.movement_type === 'used' || m.movement_type === 'expired'
                            ? <span className="text-destructive">-{m.quantity}</span>
                            : <span className="text-emerald-600">+{m.quantity}</span>
                          }
                        </TableCell>
                        <TableCell className="text-sm">{m.reason ?? '—'}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {m.profiles?.full_name ?? m.profiles?.username ?? '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────────── TAB: Usage History ────────────── */}
        <TabsContent value="usage">
          {(() => {
            // Build per-item usage groups from movements (used + removed + expired)
            const usageMovements = movements.filter(m =>
              ['used','removed','expired'].includes(m.movement_type)
            );

            // Group by item
            const grouped = new Map<string, { name: string; unit: string; events: StockMovement[] }>();
            for (const m of usageMovements) {
              const key  = m.item_id;
              const name = m.inventory_items?.name ?? '—';
              const unit = m.inventory_items?.unit ?? '';
              if (!grouped.has(key)) grouped.set(key, { name, unit, events: [] });
              grouped.get(key)!.events.push(m);
            }

            // Filter by search
            const q = histSearch.toLowerCase();
            const filteredGroups = Array.from(grouped.entries()).filter(([id, g]) => {
              if (histItemFilter !== 'all' && id !== histItemFilter) return false;
              if (q && !g.name.toLowerCase().includes(q)) return false;
              return true;
            }).sort((a, b) => a[1].name.localeCompare(b[1].name));

            // Export CSV
            const handleExportUsageCSV = () => {
              const header = ['Item', 'Unit', 'Type', 'Qty', 'Date', 'Reason', 'Performed By'];
              const rows = filteredGroups.flatMap(([, g]) =>
                g.events.map(e => [
                  g.name, g.unit, e.movement_type, String(e.quantity),
                  fmtTs(e.created_at),
                  e.reason ?? '',
                  e.profiles?.full_name ?? e.profiles?.username ?? '',
                ])
              );
              exportCSV([header, ...rows], `usage-history-${new Date().toISOString().split('T')[0]}.csv`);
              toast.success('Usage history exported');
            };

            return (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-col md:flex-row md:items-center gap-3">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2 flex-1">
                      <ArrowDownCircle className="w-4 h-4 text-red-500" />
                      Item Usage History
                      <Badge variant="outline" className="text-[11px]">
                        {usageMovements.length} events
                      </Badge>
                    </CardTitle>
                    <Button variant="outline" size="sm" onClick={handleExportUsageCSV} className="gap-1.5" disabled={filteredGroups.length === 0}>
                      <Download className="w-3.5 h-3.5" />Export CSV
                    </Button>
                  </div>
                  <div className="flex flex-col md:flex-row gap-2 pt-2">
                    <div className="relative flex-1">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                      <Input
                        placeholder="Search item name…"
                        value={histSearch}
                        onChange={e => setHistSearch(e.target.value)}
                        className="pl-8 h-8 text-sm"
                      />
                    </div>
                    <Select value={histItemFilter} onValueChange={setHistItemFilter}>
                      <SelectTrigger className="h-8 w-full md:w-52 text-sm">
                        <SelectValue placeholder="All Items" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Items</SelectItem>
                        {Array.from(grouped.entries()).sort((a,b)=>a[1].name.localeCompare(b[1].name)).map(([id, g]) => (
                          <SelectItem key={id} value={id}>{g.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {movLoading ? (
                    <div className="space-y-2 p-4">
                      {[1,2,3].map(i => <Skeleton key={i} className="h-12 bg-muted" />)}
                    </div>
                  ) : filteredGroups.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground">
                      <ArrowDownCircle className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">No usage events found</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {filteredGroups.map(([id, g]) => {
                        const totalUsed = g.events.reduce((s, e) => s + Number(e.quantity), 0);
                        const isOpen    = histExpanded.has(id);
                        const toggle    = () => setHistExpanded(prev => {
                          const next = new Set(prev);
                          isOpen ? next.delete(id) : next.add(id);
                          return next;
                        });
                        return (
                          <div key={id}>
                            {/* Item summary row — click to expand */}
                            <button
                              onClick={toggle}
                              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors text-left"
                            >
                              <div className="w-8 h-8 rounded bg-red-500/10 flex items-center justify-center shrink-0">
                                <Package className="w-4 h-4 text-red-600" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold text-sm truncate">{g.name}</p>
                                <p className="text-xs text-muted-foreground">{g.events.length} event{g.events.length !== 1 ? 's' : ''}</p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="text-sm font-bold text-destructive tabular-nums">
                                  -{totalUsed.toLocaleString()} {g.unit}
                                </p>
                                <p className="text-xs text-muted-foreground">total used</p>
                              </div>
                              <div className={`w-4 h-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
                              </div>
                            </button>

                            {/* Expanded detail rows */}
                            {isOpen && (
                              <div className="bg-muted/20 border-t border-border/50">
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs whitespace-nowrap">
                                    <thead>
                                      <tr className="border-b border-border/50 bg-muted/30">
                                        <th className="text-left px-4 py-2 font-semibold text-muted-foreground">Date & Time</th>
                                        <th className="text-left px-4 py-2 font-semibold text-muted-foreground">Type</th>
                                        <th className="text-right px-4 py-2 font-semibold text-muted-foreground">Qty</th>
                                        <th className="text-left px-4 py-2 font-semibold text-muted-foreground">Reason</th>
                                        <th className="text-left px-4 py-2 font-semibold text-muted-foreground">Performed By</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {g.events.sort((a,b) => b.created_at.localeCompare(a.created_at)).map(e => (
                                        <tr key={e.id} className="border-b border-border/30 last:border-0 hover:bg-muted/30">
                                          <td className="px-4 py-2 text-muted-foreground">{fmtTs(e.created_at)}</td>
                                          <td className="px-4 py-2">
                                            <Badge className={`${MOVEMENT_COLORS[e.movement_type]} border text-[10px] capitalize`}>
                                              {e.movement_type}
                                            </Badge>
                                          </td>
                                          <td className="px-4 py-2 text-right tabular-nums font-semibold text-destructive">
                                            -{e.quantity} {g.unit}
                                          </td>
                                          <td className="px-4 py-2 text-muted-foreground max-w-[200px] truncate">{e.reason ?? '—'}</td>
                                          <td className="px-4 py-2 font-medium">
                                            {e.profiles?.full_name ?? e.profiles?.username ?? '—'}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })()}
        </TabsContent>

        {/* ────────────── TAB 3: Low Stock Alerts ────────────── */}
        <TabsContent value="lowstock">
          <div className="space-y-3">
            {/* Header card */}
            <Card className={`border-2 ${(outCount + lowCount) > 0 ? 'border-orange-400/50 bg-orange-500/5' : 'border-border'}`}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Bell className={`w-4 h-4 ${(outCount + lowCount) > 0 ? 'text-orange-500 animate-pulse' : 'text-muted-foreground'}`} />
                    Low Stock &amp; Out-of-Stock Alerts
                    {(outCount + lowCount) > 0 && (
                      <Badge className="bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30">
                        {outCount + lowCount} items need attention
                      </Badge>
                    )}
                  </CardTitle>
                  {outCount > 0 && (
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-destructive/10 text-destructive text-xs font-bold animate-pulse">
                      <AlertTriangle className="w-3 h-3" /> {outCount} Out of Stock
                    </div>
                  )}
                </div>
              </CardHeader>
            </Card>

            {/* Item cards */}
            {lowStockItems.length === 0 ? (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <PackagePlus className="w-10 h-10 mx-auto mb-3 text-emerald-500 opacity-60" />
                  <p className="font-medium">All items are sufficiently stocked</p>
                  <p className="text-xs mt-1">No restocking needed at this time</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {lowStockItems.map(item => {
                  const isOut    = stockStatus(item) === 'out';
                  const deficit  = Math.max(0, item.min_stock - item.current_stock);
                  const pct      = item.min_stock > 0 ? Math.round((item.current_stock / item.min_stock) * 100) : 0;
                  return (
                    <Card key={item.id}
                      className={`border-2 transition-all ${isOut
                        ? 'border-destructive/40 bg-destructive/5'
                        : 'border-orange-400/40 bg-orange-500/5'}`}>
                      <CardContent className="p-4">
                        <div className="flex items-start gap-3">
                          {/* Icon/photo */}
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${isOut ? 'bg-destructive/15' : 'bg-orange-500/15'}`}>
                            {item.photo_url
                              ? <img src={item.photo_url} alt={item.name} className="w-10 h-10 rounded-lg object-cover" />
                              : <Package className={`w-5 h-5 ${isOut ? 'text-destructive' : 'text-orange-600'}`} />
                            }
                          </div>

                          <div className="flex-1 min-w-0">
                            {/* Name + status badge */}
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm truncate">{item.name}</span>
                              {isOut
                                ? <Badge variant="destructive" className="text-[10px] h-4 animate-pulse">OUT OF STOCK</Badge>
                                : <Badge className="text-[10px] h-4 bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30">Low Stock</Badge>
                              }
                            </div>

                            {/* Category + unit */}
                            <div className="flex gap-2 mt-0.5">
                              <Badge variant="outline" className="text-[10px] h-4">{categoryLabel(item.category)}</Badge>
                              <span className="text-xs text-muted-foreground capitalize">{item.unit}</span>
                            </div>

                            {/* Progress bar */}
                            <div className="mt-2 space-y-1">
                              <div className="flex justify-between text-[11px]">
                                <span className={`font-bold tabular-nums ${isOut ? 'text-destructive' : 'text-orange-600'}`}>
                                  {item.current_stock} remaining
                                </span>
                                <span className="text-muted-foreground">Min: {item.min_stock}</span>
                              </div>
                              <div className="h-2 bg-muted rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${isOut ? 'bg-destructive' : 'bg-orange-500'}`}
                                  style={{ width: `${Math.min(100, pct)}%` }}
                                />
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                {deficit > 0
                                  ? <span className="font-medium text-orange-600">↑ Need {deficit} more {item.unit}(s) to reach minimum</span>
                                  : 'At minimum level'
                                }
                              </p>
                            </div>

                            {/* Action */}
                            {canStockOps && (
                              <Button size="sm" variant="outline"
                                className="mt-2 h-7 text-xs gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                                onClick={() => openStockOp('add', item)}>
                                <ArrowUpCircle className="w-3 h-3" /> Add Stock
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ────────────── TAB 4: Expiry Alerts ────────────── */}
        <TabsContent value="expiry">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-500" />
                Items Expiring Within 30 Days
                {expiryCount > 0 && (
                  <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30">
                    {expiryCount} items
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Photo</TableHead>
                      <TableHead className="whitespace-nowrap">Name</TableHead>
                      <TableHead className="whitespace-nowrap">Category</TableHead>
                      <TableHead className="whitespace-nowrap">Batch</TableHead>
                      <TableHead className="whitespace-nowrap">Expiry Date</TableHead>
                      <TableHead className="whitespace-nowrap">Days Left</TableHead>
                      <TableHead className="whitespace-nowrap">Stock</TableHead>
                      {canStockOps && <TableHead className="whitespace-nowrap text-right">Action</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {expiryItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={canStockOps ? 8 : 7} className="text-center py-10 text-muted-foreground">
                          <Clock className="w-8 h-8 mx-auto mb-2 opacity-30" />
                          No items expiring within 30 days
                        </TableCell>
                      </TableRow>
                    ) : expiryItems.map(item => {
                      const days = daysUntilExpiry(item.expiry_date!);
                      const urgent = days <= 7;
                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            {item.photo_url
                              ? <img src={item.photo_url} alt={item.name} className="w-8 h-8 rounded object-cover border border-border" />
                              : <div className="w-8 h-8 rounded bg-muted flex items-center justify-center"><Package className="w-4 h-4 text-muted-foreground" /></div>
                            }
                          </TableCell>
                          <TableCell className="font-medium whitespace-nowrap">{item.name}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="outline" className="text-[11px]">{categoryLabel(item.category)}</Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{item.batch_number ?? '—'}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm font-medium">{fmtDate(item.expiry_date)}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span className={`font-bold tabular-nums ${urgent ? 'text-destructive' : 'text-amber-600'}`}>
                              {days <= 0 ? 'EXPIRED' : `${days}d`}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap tabular-nums font-semibold">{fmtStock(item)}</TableCell>
                          {canStockOps && (
                            <TableCell className="whitespace-nowrap text-right">
                              <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs text-destructive border-destructive/30 hover:bg-destructive/10"
                                onClick={() => openStockOp('remove', item)}>
                                <ArrowDownCircle className="w-3.5 h-3.5" />Remove
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────────── TAB 5: Consumption Rules ────────────── */}
        {canRules && (
        <TabsContent value="rules">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-primary" />
                    Test Consumption Rules
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Define which inventory items are automatically deducted when a test is completed.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button size="sm" variant="outline" className="gap-1.5 h-8" onClick={handleSyncAll} disabled={syncing}>
                    {syncing
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <Zap className="w-3.5 h-3.5" />}
                    {syncing ? 'Syncing…' : 'Auto-Sync All'}
                  </Button>
                  <Button size="sm" className="gap-1.5 h-8" onClick={openAddRule}>
                    <Plus className="w-3.5 h-3.5" />Add Rule
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {rulesLoading ? (
                <div className="p-4 space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              ) : rules.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">
                  <Link2 className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm font-medium">No consumption rules yet</p>
                  <p className="text-xs mt-1 max-w-xs mx-auto text-pretty">
                    No inventory items could be auto-matched to your test types. Use{' '}
                    <span className="font-medium text-foreground">Add Rule</span> above to manually
                    link a test to an inventory item.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Test Name</TableHead>
                        <TableHead className="whitespace-nowrap">Inventory Item</TableHead>
                        <TableHead className="whitespace-nowrap text-center">Qty Deducted</TableHead>
                        <TableHead className="whitespace-nowrap">Current Stock</TableHead>
                        <TableHead className="whitespace-nowrap">Notes</TableHead>
                        <TableHead className="whitespace-nowrap text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rules.map(r => {
                        const inv = r.inventory_items;
                        const isLow = inv && inv.current_stock <= inv.min_stock;
                        return (
                          <TableRow key={r.id}>
                          <TableCell className="font-medium whitespace-nowrap">
                              <span className="flex items-center gap-1.5">
                                {r.test_name}
                                {r.auto_created && (
                                  <span className="inline-flex items-center rounded-full border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                    Auto
                                  </span>
                                )}
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {inv ? (
                                <span className="flex items-center gap-1.5">
                                  <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                  {inv.name}
                                </span>
                              ) : <span className="text-destructive text-xs">Item deleted</span>}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-center tabular-nums font-semibold">
                              {r.quantity} {inv?.unit ?? ''}
                            </TableCell>
                            <TableCell className="whitespace-nowrap tabular-nums">
                              {inv ? (
                                <span className={isLow ? 'text-orange-600 font-semibold' : 'text-emerald-700'}>
                                  {inv.current_stock} {inv.unit}(s)
                                  {inv.current_stock === 0 && <span className="ml-1 text-[10px] text-destructive font-bold">(OUT)</span>}
                                </span>
                              ) : '—'}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[160px] truncate">{r.notes ?? '—'}</TableCell>
                            <TableCell className="whitespace-nowrap text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEditRule(r)}>
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleDeleteRule(r.id)}>
                                  <Trash2 className="w-3.5 h-3.5 text-destructive" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        )}
      </Tabs>

      {/* ═══════════════════ DIALOGS ═══════════════════ */}

      {/* ── Add / Edit Consumption Rule dialog ──────────────────────── */}
      <Dialog open={ruleDialog} onOpenChange={setRuleDialog}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editRule ? 'Edit Consumption Rule' : 'Add Consumption Rule'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 py-2">
            <div className="space-y-1">
              <Label className="text-sm font-normal">Test Name *</Label>
              <Input
                value={ruleForm.test_name}
                onChange={e => setRuleForm(p => ({ ...p, test_name: e.target.value }))}
                placeholder="e.g. Malaria MRDT, HIV Rapid Test"
              />
              <p className="text-[11px] text-muted-foreground">Must match the test name exactly (case-insensitive).</p>
            </div>
            <div className="space-y-1">
              <Label className="text-sm font-normal">Inventory Item *</Label>
              <Select
                value={ruleForm.inventory_item_id}
                onValueChange={v => setRuleForm(p => ({ ...p, inventory_item_id: v }))}
              >
                <SelectTrigger><SelectValue placeholder="Select item…" /></SelectTrigger>
                <SelectContent>
                  {items.map(i => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.name} ({i.unit}) — {i.current_stock} left
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-sm font-normal">Quantity to Deduct *</Label>
              <Input
                type="number" min={1}
                value={ruleForm.quantity}
                onChange={e => setRuleForm(p => ({ ...p, quantity: Math.max(1, Number(e.target.value)) }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-sm font-normal">Notes</Label>
              <Input
                value={ruleForm.notes}
                onChange={e => setRuleForm(p => ({ ...p, notes: e.target.value }))}
                placeholder="Optional notes"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRuleDialog(false)}>Cancel</Button>
            <Button onClick={handleSaveRule} disabled={ruleSaving}>
              {ruleSaving ? 'Saving…' : editRule ? 'Update Rule' : 'Add Rule'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Add / Edit Item dialog ──────────────────────────────────── */}
      <Dialog open={itemDialog} onOpenChange={setItemDialog}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? 'Edit Inventory Item' : 'Add Inventory Item'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
            {/* Name */}
            <div className="md:col-span-2 space-y-1">
              <Label className="text-sm font-normal">Item Name *</Label>
              <Input value={form.name ?? ''} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Malaria RDT Kit" />
            </div>
            {/* Category */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Category *</Label>
              <Select value={form.category} onValueChange={v => setForm(p => ({ ...p, category: v as Category }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {/* Unit */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Unit *</Label>
              <Select value={form.unit} onValueChange={v => setForm(p => ({ ...p, unit: v as Unit }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {UNITS.map(u => <SelectItem key={u} value={u} className="capitalize">{u}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {/* Opening Stock Quantity */}
            {!editItem ? (
              <>
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Opening Stock Quantity</Label>
                  <Input
                    type="number" min={0}
                    value={form.opening_stock_qty ?? 0}
                    onChange={e => {
                      const qty = Math.max(0, Number(e.target.value));
                      const ppu = Number(form.pieces_per_unit) || 1;
                      setForm(p => ({ ...p, opening_stock_qty: qty, current_stock: qty * ppu }));
                    }}
                    placeholder="e.g. 10"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Number of {form.unit ?? 'units'} you are starting with
                  </p>
                </div>
                {form.unit === 'box' && (
                  <div className="space-y-1">
                    <Label className="text-sm font-normal">Pieces per Box</Label>
                    <Input
                      type="number" min={1}
                      value={form.pieces_per_unit ?? 1}
                      onChange={e => {
                        const ppu = Math.max(1, Number(e.target.value));
                        const qty = Number(form.opening_stock_qty) || 0;
                        setForm(p => ({ ...p, pieces_per_unit: ppu, current_stock: qty * ppu }));
                      }}
                      placeholder="e.g. 25"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      How many individual pieces are in one box
                    </p>
                  </div>
                )}
                {/* Total pieces preview */}
                {(form.opening_stock_qty ?? 0) > 0 && (
                  <div className="md:col-span-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 flex items-center gap-2">
                    <span className="text-sm text-emerald-700 dark:text-emerald-400 font-semibold">
                      Opening stock: {form.current_stock} {form.unit === 'box' && (form.pieces_per_unit ?? 1) > 1 ? 'pieces' : `${form.unit}(s)`}
                      {form.unit === 'box' && (form.pieces_per_unit ?? 1) > 1 && (
                        <span className="ml-1 text-muted-foreground font-normal">
                          ({form.opening_stock_qty} box{(form.opening_stock_qty ?? 1) !== 1 ? 'es' : ''} × {form.pieces_per_unit} pcs/box)
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </>
            ) : (
              /* On edit: allow direct stock correction */
              <div className="space-y-1">
                <Label className="text-sm font-normal">Current Stock (pieces)</Label>
                <Input
                  type="number" min={0}
                  value={form.current_stock ?? 0}
                  onChange={e => setForm(p => ({ ...p, current_stock: Math.max(0, Number(e.target.value)) }))}
                  placeholder="e.g. 20"
                />
                <p className="text-[11px] text-muted-foreground">
                  Edit to correct stock directly, or use "Add / Remove Stock" for tracked movements
                </p>
              </div>
            )}
            {/* Brand */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Brand</Label>
              <Input value={form.brand ?? ''} onChange={e => setForm(p => ({ ...p, brand: e.target.value }))} placeholder="e.g. SD Bioline" />
            </div>
            {/* Supplier */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Supplier</Label>
              <Input value={form.supplier ?? ''} onChange={e => setForm(p => ({ ...p, supplier: e.target.value }))} placeholder="e.g. MedVenture Tanzania" />
            </div>
            {/* Buying price */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">
                Buying Price (TZS){!canPrices && <span className="ml-1 text-[11px] text-muted-foreground">(Admin only)</span>}
              </Label>
              <Input type="number" min={0} value={form.buying_price ?? 0}
                readOnly={!canPrices} disabled={!canPrices}
                onChange={e => canPrices && setForm(p => ({ ...p, buying_price: Number(e.target.value) }))} />
            </div>
            {/* Selling price */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">
                Selling Price (TZS){!canPrices && <span className="ml-1 text-[11px] text-muted-foreground">(Admin only)</span>}
              </Label>
              <Input type="number" min={0} value={form.selling_price ?? 0}
                readOnly={!canPrices} disabled={!canPrices}
                onChange={e => {
                  if (!canPrices) return;
                  const sp = Number(e.target.value);
                  setForm(p => ({
                    ...p,
                    selling_price: sp,
                    final_price: calcFinalPrice(sp, p.discount_type ?? 'percent', Number(p.discount_value) || 0),
                  }));
                }} />
            </div>
            {/* Discount type */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">
                Discount Type{!canPrices && <span className="ml-1 text-[11px] text-muted-foreground">(Admin only)</span>}
              </Label>
              <Select value={form.discount_type ?? 'percent'} disabled={!canPrices}
                onValueChange={v => {
                  if (!canPrices) return;
                  const dt = v as DiscountType;
                  setForm(p => ({
                    ...p,
                    discount_type: dt,
                    final_price: calcFinalPrice(Number(p.selling_price) || 0, dt, Number(p.discount_value) || 0),
                  }));
                }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="percent">Percentage (%)</SelectItem>
                  <SelectItem value="fixed">Fixed Amount (TZS)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* Discount value */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">
                Discount Value {form.discount_type === 'percent' ? '(%)' : '(TZS)'}
                {!canPrices && <span className="ml-1 text-[11px] text-muted-foreground">(Admin only)</span>}
              </Label>
              <Input type="number" min={0} max={form.discount_type === 'percent' ? 100 : undefined}
                value={form.discount_value ?? 0}
                readOnly={!canPrices} disabled={!canPrices}
                onChange={e => {
                  if (!canPrices) return;
                  const dv = Number(e.target.value);
                  setForm(p => ({
                    ...p,
                    discount_value: dv,
                    final_price: calcFinalPrice(Number(p.selling_price) || 0, p.discount_type ?? 'percent', dv),
                  }));
                }} />
            </div>
            {/* Final price (read-only preview) */}
            <div className="md:col-span-2 space-y-1">
              <Label className="text-sm font-normal">Final Selling Price (TZS) — auto calculated</Label>
              <div className="flex items-center gap-3 rounded-md border border-border bg-muted/50 px-3 py-2">
                {(form.discount_value ?? 0) > 0 && (
                  <span className="text-sm text-muted-foreground line-through tabular-nums">
                    TZS {(Number(form.selling_price) || 0).toLocaleString()}
                  </span>
                )}
                <span className="text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  TZS {(form.final_price ?? Number(form.selling_price) ?? 0).toLocaleString()}
                </span>
                {(form.discount_value ?? 0) > 0 && (
                  <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[11px]">
                    {form.discount_type === 'percent'
                      ? `${form.discount_value}% off`
                      : `TZS ${(form.discount_value ?? 0).toLocaleString()} off`}
                  </Badge>
                )}
              </div>
            </div>
            {/* Batch */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Batch Number</Label>
              <Input value={form.batch_number ?? ''} onChange={e => setForm(p => ({ ...p, batch_number: e.target.value }))} placeholder="e.g. BT-2026-001" />
            </div>
            {/* Expiry */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Expiry Date</Label>
              <Input type="date" value={form.expiry_date ?? ''} onChange={e => setForm(p => ({ ...p, expiry_date: e.target.value }))} />
            </div>
            {/* Min stock */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Minimum Stock Level</Label>
              <Input type="number" min={0} value={form.min_stock ?? 0} onChange={e => setForm(p => ({ ...p, min_stock: Number(e.target.value) }))} />
            </div>
            {/* Current stock */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Current Stock Quantity</Label>
              <Input type="number" min={0} value={form.current_stock ?? 0} onChange={e => setForm(p => ({ ...p, current_stock: Number(e.target.value) }))} />
            </div>
            {/* Barcode */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Barcode / QR (optional)</Label>
              <Input value={form.barcode ?? ''} onChange={e => setForm(p => ({ ...p, barcode: e.target.value }))} placeholder="Scan or type barcode" />
            </div>
            {/* Photo */}
            <div className="space-y-1">
              <Label className="text-sm font-normal">Photo (optional)</Label>
              <Input type="file" accept="image/jpeg,image/png,image/webp"
                onChange={e => setPhotoFile(e.target.files?.[0] ?? null)}
                className="cursor-pointer" />
              {(form.photo_url || photoFile) && (
                <img
                  src={photoFile ? URL.createObjectURL(photoFile) : form.photo_url!}
                  alt="preview"
                  className="mt-1 h-14 w-14 rounded object-cover border border-border"
                />
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setItemDialog(false)}>Cancel</Button>
            <Button onClick={handleSaveItem} disabled={saving}>
              {saving ? 'Saving…' : editItem ? 'Save Changes' : 'Add Item'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Stock Operation dialog ──────────────────────────────────── */}
      <Dialog open={!!stockDialog} onOpenChange={open => { if (!open) setStockDialog(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {stockDialog === 'add' && <span className="flex items-center gap-2"><ArrowUpCircle className="w-4 h-4 text-emerald-600" />Add Stock</span>}
              {stockDialog === 'remove' && <span className="flex items-center gap-2"><ArrowDownCircle className="w-4 h-4 text-red-600" />Remove Stock</span>}
              {stockDialog === 'adjust' && <span className="flex items-center gap-2"><Settings2 className="w-4 h-4 text-violet-600" />Stock Adjustment</span>}
            </DialogTitle>
          </DialogHeader>
          {activeItem && (
            <div className="space-y-4 py-2">
              <div className="bg-muted/50 rounded-lg p-3 text-sm">
                <p className="font-semibold">{activeItem.name}</p>
                <p className="text-muted-foreground">
                  Current stock: <strong>{activeItem.current_stock} {activeItem.unit}(s)</strong>
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-sm font-normal">
                  {stockDialog === 'adjust' ? 'New Stock Quantity *' : 'Quantity *'}
                </Label>
                <Input type="number" min={1} value={stockQty}
                  onChange={e => setStockQty(e.target.value)}
                  placeholder={stockDialog === 'adjust' ? 'Enter new total quantity' : 'Enter quantity'} />
                {stockDialog === 'adjust' && (
                  <p className="text-xs text-muted-foreground">
                    Stock will be set to this exact quantity
                  </p>
                )}
              </div>

              {stockDialog === 'add' && (
                <>
                  <div className="space-y-1">
                    <Label className="text-sm font-normal">Batch Number (optional)</Label>
                    <Input value={stockBatch} onChange={e => setStockBatch(e.target.value)} placeholder="e.g. BT-2026-002" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-sm font-normal">Expiry Date (optional)</Label>
                    <Input type="date" value={stockExpiry} onChange={e => setStockExpiry(e.target.value)} />
                  </div>
                </>
              )}

              {stockDialog === 'remove' && (
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Reason *</Label>
                  <Select value={stockReason} onValueChange={setStockReason}>
                    <SelectTrigger><SelectValue placeholder="Select reason" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Damaged">Damaged</SelectItem>
                      <SelectItem value="Expired">Expired</SelectItem>
                      <SelectItem value="Lost">Lost</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {stockDialog === 'adjust' && (
                <div className="space-y-1">
                  <Label className="text-sm font-normal">Reason *</Label>
                  <Input value={stockReason} onChange={e => setStockReason(e.target.value)} placeholder="e.g. Physical count correction" />
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setStockDialog(null)}>Cancel</Button>
            <Button onClick={handleStockOp} disabled={stockSaving}>
              {stockSaving ? 'Saving…' : stockDialog === 'add' ? 'Add Stock' : stockDialog === 'remove' ? 'Remove Stock' : 'Apply Adjustment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirmation ──────────────────────────────────────────── */}
      <Dialog open={deleteDialog} onOpenChange={setDeleteDialog}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Inventory Item</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Are you sure you want to delete <strong>{deleteItem?.name}</strong>?
            This will also remove all stock movement records for this item. This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialog(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDeleteItem}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </MainLayout>
  );
}
