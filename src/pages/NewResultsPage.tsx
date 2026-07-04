import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSignature } from '@/hooks/useSignature';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import {
  Bell, BellOff, CheckCircle2, Search, Trash2, Printer,
  RefreshCw, X, Eye, ChevronDown, ChevronUp, Filter,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import type { ResultNotification } from '@/types/types';
import { LAB_CONFIG } from '@/lib/labConfig';
import { useLabSettings } from '@/contexts/LabSettingsContext';

/* ─── Helpers ─────────────────────────────────────────────────────── */
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB');
}
function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB');
}

/* ─── Print styles injected once ─────────────────────────────────── */
const PRINT_STYLE = `
@media print {
  body * { visibility: hidden !important; }
  #print-area, #print-area * { visibility: visible !important; }
  #print-area { position: fixed; inset: 0; padding: 24px; font-size: 11px; }
  .no-print { display: none !important; }
}
`;

/* ─── Expandable row ──────────────────────────────────────────────── */
function NotificationRow({
  item,
  canDelete,
  onMarkRead,
  onDelete,
}: {
  item: ResultNotification;
  canDelete: boolean;
  onMarkRead: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  const handleExpand = () => {
    setExpanded(v => !v);
    if (!item.is_read) onMarkRead(item.id);
  };

  return (
    <div
      className={`border rounded transition-colors ${
        item.is_read
          ? 'border-border bg-card'
          : 'border-primary/30 bg-primary/5'
      }`}
    >
      {/* Main row */}
      <div
        className="flex items-center gap-3 px-4 py-3 cursor-pointer select-none"
        onClick={handleExpand}
        onKeyDown={e => e.key === 'Enter' && handleExpand()}
        tabIndex={0}
        role="button"
      >
        {/* Unread dot */}
        <div className="shrink-0 mt-0.5">
          {item.is_read
            ? <Eye className="w-4 h-4 text-muted-foreground" />
            : <div className="w-2.5 h-2.5 rounded-full bg-primary" />
          }
        </div>

        <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-5 gap-y-0.5 gap-x-3">
          {/* Patient name */}
          <div className="md:col-span-1 min-w-0">
            <p className="text-sm font-semibold truncate">{item.patient_name}</p>
            <p className="text-[11px] font-mono text-primary tabular-nums">{item.patient_ref}</p>
          </div>
          {/* Test name */}
          <div className="md:col-span-1 min-w-0">
            <p className="text-sm truncate">{item.test_name}</p>
            {item.result_unit && (
              <p className="text-[11px] text-muted-foreground">{item.result_unit}</p>
            )}
          </div>
          {/* Result */}
          <div className="md:col-span-1">
            <p className="text-sm font-bold tabular-nums">{item.result_value}</p>
            {item.result_ref_range && (
              <p className="text-[11px] text-muted-foreground">Ref: {item.result_ref_range}</p>
            )}
          </div>
          {/* Technician */}
          <div className="md:col-span-1">
            <p className="text-xs text-muted-foreground">{item.entered_by_name ?? '—'}</p>
          </div>
          {/* Date */}
          <div className="md:col-span-1">
            <p className="text-xs tabular-nums text-muted-foreground">{fmtDate(item.created_at)}</p>
            {item.is_read && item.read_at && (
              <p className="text-[10px] text-muted-foreground/60">Read {fmtDate(item.read_at)}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Status badge */}
          <Badge
            className={`text-[10px] border-none gap-1 hidden md:flex ${
              item.is_read
                ? 'bg-muted text-muted-foreground'
                : 'bg-primary/15 text-primary'
            }`}
          >
            {item.is_read
              ? <><CheckCircle2 className="w-3 h-3" />Read</>
              : <><Bell className="w-3 h-3" />New</>
            }
          </Badge>
          {/* Delete (admin only) */}
          {canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive no-print"
              onClick={e => { e.stopPropagation(); onDelete(item.id); }}
              title={t('action.delete')}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
          {/* Expand toggle */}
          {expanded
            ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
            : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          }
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-border px-4 py-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">Patient</p>
            <p className="font-medium">{item.patient_name}</p>
            <p className="font-mono text-xs text-primary">{item.patient_ref}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">Test</p>
            <p className="font-medium">{item.test_name}</p>
            {item.result_unit && <p className="text-xs text-muted-foreground">Unit: {item.result_unit}</p>}
            {item.result_ref_range && <p className="text-xs text-muted-foreground">Ref range: {item.result_ref_range}</p>}
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">Result</p>
            <p className="text-lg font-bold tabular-nums">{item.result_value} {item.result_unit ?? ''}</p>
          </div>
          {item.result_notes && (
            <div className="md:col-span-3">
              <p className="text-xs text-muted-foreground mb-0.5">Notes</p>
              <p className="text-sm text-pretty">{item.result_notes}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">Entered by</p>
            <p className="text-sm">{item.entered_by_name ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">Result date</p>
            <p className="text-sm tabular-nums">{fmtDateTime(item.created_at)}</p>
          </div>
          {item.is_read && item.read_at && (
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Viewed at</p>
              <p className="text-sm tabular-nums">{fmtDateTime(item.read_at)}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Main page ───────────────────────────────────────────────────── */
export default function NewResultsPage() {
  const { profile } = useAuth();
  const { t } = useLanguage();
  const { settings: lab } = useLabSettings();
  const isAdmin = profile?.role === 'admin';
  const { signature: techSignature } = useSignature();

  const [items, setItems] = useState<ResultNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [activeTab, setActiveTab] = useState<'new' | 'viewed'>('new');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState<'new' | 'viewed' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  /* Inject print styles once */
  useEffect(() => {
    const tag = document.createElement('style');
    tag.innerHTML = PRINT_STYLE;
    document.head.appendChild(tag);
    return () => { document.head.removeChild(tag); };
  }, []);

  /* ── Load all notifications ─────────────────────────────────── */
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('result_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      setItems(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      toast.error(`Failed to load notifications: ${err instanceof Error ? err.message : 'Error'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  /* ── Realtime subscription ──────────────────────────────────── */
  useEffect(() => {
    const ch = supabase
      .channel('new-results-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'result_notifications' }, () => {
        load();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  /* ── Mark as read ───────────────────────────────────────────── */
  const markRead = useCallback(async (id: string) => {
    const item = items.find(i => i.id === id);
    if (!item || item.is_read) return;
    // Optimistic update
    setItems(prev => prev.map(i =>
      i.id === id
        ? { ...i, is_read: true, read_at: new Date().toISOString(), read_by: profile?.id ?? null }
        : i
    ));
    await supabase.from('result_notifications').update({
      is_read: true,
      read_at: new Date().toISOString(),
      read_by: profile?.id ?? null,
    }).eq('id', id);
  }, [items, profile]);

  /* ── Delete single ──────────────────────────────────────────── */
  const deleteOne = async (id: string) => {
    if (!isAdmin) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('result_notifications').delete().eq('id', id);
      if (error) throw error;
      setItems(prev => prev.filter(i => i.id !== id));
      toast.success(t('result.notificationDeleted'));
    } catch (err: unknown) {
      toast.error(`Delete failed: ${err instanceof Error ? err.message : 'Error'}`);
    } finally {
      setDeleting(false);
      setConfirmDeleteId(null);
    }
  };

  /* ── Delete all in current tab ──────────────────────────────── */
  const deleteAllInTab = async (tab: 'new' | 'viewed') => {
    if (!isAdmin) return;
    setDeleting(true);
    try {
      const ids = displayedInTab(tab).map(i => i.id);
      if (ids.length === 0) { toast.info(t('result.nothingToDelete')); return; }
      const { error } = await supabase
        .from('result_notifications')
        .delete()
        .in('id', ids);
      if (error) throw error;
      setItems(prev => prev.filter(i => !ids.includes(i.id)));
      toast.success(t('result.notificationsDeleted', { count: String(ids.length) }));
    } catch (err: unknown) {
      toast.error(`Delete failed: ${err instanceof Error ? err.message : 'Error'}`);
    } finally {
      setDeleting(false);
      setConfirmDeleteAll(null);
    }
  };

  /* ── Filtering helpers ──────────────────────────────────────── */
  const applyFilters = (list: ResultNotification[]) => {
    return list.filter(i => {
      const q = search.toLowerCase();
      const matchSearch = !q ||
        i.patient_name.toLowerCase().includes(q) ||
        i.patient_ref.toLowerCase().includes(q) ||
        i.test_name.toLowerCase().includes(q) ||
        i.result_value.toLowerCase().includes(q);

      const itemDate = new Date(i.created_at).getTime();
      const matchFrom = !dateFrom || itemDate >= new Date(dateFrom).getTime();
      const matchTo = !dateTo || itemDate <= new Date(dateTo + 'T23:59:59').getTime();

      return matchSearch && matchFrom && matchTo;
    });
  };

  const newItems = applyFilters(items.filter(i => !i.is_read));
  const viewedItems = applyFilters(items.filter(i => i.is_read));

  const displayedInTab = (tab: 'new' | 'viewed') =>
    tab === 'new' ? newItems : viewedItems;

  /* ── Print ──────────────────────────────────────────────────── */
  const handlePrint = () => window.print();

  /* ── Confirm delete target label ────────────────────────────── */
  const deleteTarget = items.find(i => i.id === confirmDeleteId);

  /* ── Empty state ─────────────────────────────────────────────── */
  function EmptyState({ tab }: { tab: 'new' | 'viewed' }) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        {tab === 'new'
          ? <Bell className="w-10 h-10 mb-3 opacity-30" />
          : <BellOff className="w-10 h-10 mb-3 opacity-30" />
        }
        <p className="text-sm font-medium">
          {tab === 'new' ? t('result.noNew') : t('result.noViewed')}
        </p>
        <p className="text-xs mt-1">
          {tab === 'new'
            ? t('result.newHint')
            : 'Results you open will be moved here automatically'
          }
        </p>
      </div>
    );
  }

  /* ── Render ─────────────────────────────────────────────────── */
  return (
    <MainLayout>
      <div className="space-y-4 max-w-5xl mx-auto">

        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <PageHeader
              icon={Bell}
              title={t('nav.newResults')}
              subtitle={t('result.newSubtitle')}
              className="mb-0 flex-1"
            />
            {newItems.length > 0 && (
              <Badge className="bg-primary text-primary-foreground text-xs tabular-nums px-2 shrink-0">
                {newItems.length}
              </Badge>
            )}
          </div>
          <div className="flex gap-2 no-print shrink-0">
            <Button variant="outline" size="sm" className="gap-2 hidden md:flex" onClick={handlePrint}>
              <Printer className="w-4 h-4" />
              {t('action.print')}
            </Button>
            <Button variant="outline" size="sm" className="gap-2" onClick={load} disabled={loading}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{t('action.refresh')}</span>
            </Button>
          </div>
        </div>

        {/* Search + filters */}
        <div className="space-y-2 no-print">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by patient, test or result…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9 px-9"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 shrink-0"
              onClick={() => setShowFilters(v => !v)}
            >
              <Filter className="w-4 h-4" />
              <span className="hidden md:inline">Date Filter</span>
              {(dateFrom || dateTo) && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              )}
            </Button>
          </div>
          {showFilters && (
            <div className="flex flex-col md:flex-row gap-2 p-3 border border-border rounded bg-muted/30">
              <div className="flex-1 space-y-1">
                <label className="text-xs text-muted-foreground">From Date</label>
                <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="h-8 text-sm px-2" />
              </div>
              <div className="flex-1 space-y-1">
                <label className="text-xs text-muted-foreground">To Date</label>
                <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="h-8 text-sm px-2" />
              </div>
              {(dateFrom || dateTo) && (
                <div className="flex items-end">
                  <Button variant="ghost" size="sm" onClick={() => { setDateFrom(''); setDateTo(''); }} className="text-xs gap-1">
                    <X className="w-3 h-3" /> Clear dates
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Tabs: New Results | Viewed Results */}
        <Tabs value={activeTab} onValueChange={v => setActiveTab(v as 'new' | 'viewed')}>
          <TabsList className="w-full md:w-auto no-print">
            <TabsTrigger value="new" className="flex-1 md:flex-none gap-2">
              <Bell className="w-4 h-4" />
              {t('nav.newResults')}
              {newItems.length > 0 && (
                <Badge className="bg-primary text-primary-foreground text-[10px] px-1.5 py-0 leading-4">
                  {newItems.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="viewed" className="flex-1 md:flex-none gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {t('result.viewed')}
              {viewedItems.length > 0 && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 leading-4">
                  {viewedItems.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          {/* ── NEW tab ─────────────────────────────────────── */}
          <TabsContent value="new">
            <div id="print-area" ref={activeTab === 'new' ? printRef : undefined}>
              {/* Print header */}
              <div className="hidden print:block mb-4">
                <p className="font-bold text-lg">{lab.lab_name}</p>
                <p className="text-sm">New Results — Printed {new Date().toLocaleDateString('en-GB')}</p>
              </div>
              {/* Print signature footer */}
              <div className="hidden print:flex items-end justify-between mt-8 pt-4 border-t border-gray-200">
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 180 }}>
                  <div style={{ width: 150, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
                    {techSignature ? (
                      <img src={techSignature.public_url} alt="Technician Signature" style={{ width: 150, height: 56, objectFit: 'contain' }} />
                    ) : (
                      <span style={{ fontSize: 9, color: '#9CA3AF' }}>No signature uploaded</span>
                    )}
                  </div>
                  <div style={{ borderTop: '1.5px solid #374151', width: 200, paddingTop: 4, textAlign: 'center' }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: '#111827', margin: 0 }}>{LAB_CONFIG.technicianName}</p>
                    <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0' }}>{LAB_CONFIG.technicianTitle}</p>
                  </div>
                </div>
                <img src={LAB_CONFIG.stamp} alt="Lab Stamp" style={{ width: 90, height: 90, objectFit: 'contain', opacity: 0.85 }} />
              </div>

              <Card className="border border-border mt-3">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <Bell className="w-4 h-4 text-primary" />
                      Unread Results
                      <Badge className="bg-primary/15 text-primary border-none text-xs">{newItems.length}</Badge>
                    </CardTitle>
                    {isAdmin && newItems.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 no-print"
                        onClick={() => setConfirmDeleteAll('new')}
                        disabled={deleting}
                      >
                        <Trash2 className="w-3 h-3 mr-1" />
                        {t('action.deleteAll')}
                      </Button>
                    )}
                  </div>
                  {/* Column headers */}
                  {newItems.length > 0 && (
                    <div className="hidden md:grid grid-cols-5 gap-3 px-7 pt-2 text-[11px] font-medium text-muted-foreground">
                      <span>Patient Name</span>
                      <span>Test Name</span>
                      <span>Result</span>
                      <span>Technician</span>
                      <span>Date</span>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  {loading
                    ? Array.from({ length: 3 }).map((_, i) => (
                        <Skeleton key={i} className="h-14 w-full bg-muted" />
                      ))
                    : newItems.length === 0
                      ? <EmptyState tab="new" />
                      : newItems.map(item => (
                          <NotificationRow
                            key={item.id}
                            item={item}
                            canDelete={isAdmin}
                            onMarkRead={markRead}
                            onDelete={id => setConfirmDeleteId(id)}
                          />
                        ))
                  }
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── VIEWED tab ──────────────────────────────────── */}
          <TabsContent value="viewed">
            <div id="print-area" ref={activeTab === 'viewed' ? printRef : undefined}>
              {/* Print header */}
              <div className="hidden print:block mb-4">
                <p className="font-bold text-lg">{lab.lab_name}</p>
                <p className="text-sm">Viewed Results History — Printed {new Date().toLocaleDateString('en-GB')}</p>
              </div>
              {/* Print signature footer */}
              <div className="hidden print:flex items-end justify-between mt-8 pt-4 border-t border-gray-200">
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 180 }}>
                  <div style={{ width: 150, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
                    {techSignature ? (
                      <img src={techSignature.public_url} alt="Technician Signature" style={{ width: 150, height: 56, objectFit: 'contain' }} />
                    ) : (
                      <span style={{ fontSize: 9, color: '#9CA3AF' }}>No signature uploaded</span>
                    )}
                  </div>
                  <div style={{ borderTop: '1.5px solid #374151', width: 200, paddingTop: 4, textAlign: 'center' }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: '#111827', margin: 0 }}>{LAB_CONFIG.technicianName}</p>
                    <p style={{ fontSize: 10, color: '#6B7280', margin: '1px 0 0' }}>{LAB_CONFIG.technicianTitle}</p>
                  </div>
                </div>
                <img src={LAB_CONFIG.stamp} alt="Lab Stamp" style={{ width: 90, height: 90, objectFit: 'contain', opacity: 0.85 }} />
              </div>

              <Card className="border border-border mt-3">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-primary" />
                      {t('result.viewedHistory')}
                      <Badge variant="outline" className="text-xs">{viewedItems.length}</Badge>
                    </CardTitle>
                    {isAdmin && viewedItems.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 no-print"
                        onClick={() => setConfirmDeleteAll('viewed')}
                        disabled={deleting}
                      >
                        <Trash2 className="w-3 h-3 mr-1" />
                        {t('action.deleteAll')}
                      </Button>
                    )}
                  </div>
                  {/* Column headers */}
                  {viewedItems.length > 0 && (
                    <div className="hidden md:grid grid-cols-5 gap-3 px-7 pt-2 text-[11px] font-medium text-muted-foreground">
                      <span>Patient Name</span>
                      <span>Test Name</span>
                      <span>Result</span>
                      <span>Technician</span>
                      <span>Date / Read</span>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  {loading
                    ? Array.from({ length: 3 }).map((_, i) => (
                        <Skeleton key={i} className="h-14 w-full bg-muted" />
                      ))
                    : viewedItems.length === 0
                      ? <EmptyState tab="viewed" />
                      : viewedItems.map(item => (
                          <NotificationRow
                            key={item.id}
                            item={item}
                            canDelete={isAdmin}
                            onMarkRead={markRead}
                            onDelete={id => setConfirmDeleteId(id)}
                          />
                        ))
                  }
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Confirm delete single */}
      <AlertDialog open={!!confirmDeleteId} onOpenChange={o => { if (!o) setConfirmDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Notification?</AlertDialogTitle>
            <AlertDialogDescription>
              Delete the result notification for{' '}
              <strong>{deleteTarget?.test_name}</strong> (
              {deleteTarget?.patient_name})?
              This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => confirmDeleteId && deleteOne(confirmDeleteId)}
              disabled={deleting}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm delete all in tab */}
      <AlertDialog open={!!confirmDeleteAll} onOpenChange={o => { if (!o) setConfirmDeleteAll(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('result.deleteAllTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{' '}
              <strong>
                {confirmDeleteAll === 'new' ? newItems.length : viewedItems.length} notification(s)
              </strong>{' '}
              from the {confirmDeleteAll === 'new' ? 'New Results' : 'Viewed Results'} list.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => confirmDeleteAll && deleteAllInTab(confirmDeleteAll)}
              disabled={deleting}
            >
              {t('action.deleteAll')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
