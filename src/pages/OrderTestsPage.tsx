import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useBranch } from '@/contexts/BranchContext';
import { saveBill, saveTestOrder } from '@/lib/offlineData';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import { Search, TestTube2, User, ChevronRight, ShoppingCart } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Patient, TestType } from '@/types/types';
export default function OrderTestsPage() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { selectedBranchId } = useBranch();

  const [patientSearch, setPatientSearch] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [patientLoading, setPatientLoading] = useState(false);

  const [testTypes, setTestTypes] = useState<TestType[]>([]);
  const [testSearch, setTestSearch] = useState('');
  const [selectedTests, setSelectedTests] = useState<Set<string>>(new Set());
  const [testsLoading, setTestsLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Pre-select patient from URL
  useEffect(() => {
    const pid = searchParams.get('patient');
    if (pid) loadPatientById(pid);
    fetchTestTypes();
  }, []);

  const loadPatientById = async (id: string) => {
    const { data } = await supabase.from('patients').select('*').eq('id', id).maybeSingle();
    if (data) setSelectedPatient(data);
  };

  // Fetch test types: try Supabase first, fall back to local cache
  const fetchTestTypes = async () => {
    setTestsLoading(true);
    if (navigator.onLine) {
      const { data } = await supabase.from('test_types').select('*')
        .eq('is_active', true).order('category').order('name');
      setTestTypes(Array.isArray(data) ? data : []);
    } else {
      const { offlineDB } = await import('@/lib/offlineDB');
      const local = await offlineDB.testTypes.toArray();
      setTestTypes(local.filter(t => t.is_active).sort((a, b) =>
        (a.category ?? '').localeCompare(b.category ?? '') || a.name.localeCompare(b.name)
      ) as unknown as TestType[]);
    }
    setTestsLoading(false);
  };

  // Search patients: try Supabase first, fall back to local cache
  const searchPatients = useCallback(async (q: string) => {
    if (!q.trim()) { setPatients([]); return; }
    setPatientLoading(true);
    if (navigator.onLine) {
      const { data } = await supabase.from('patients').select('*')
        .or(`full_name.ilike.%${q}%,phone.ilike.%${q}%,patient_id.ilike.%${q}%`)
        .limit(8);
      setPatients(Array.isArray(data) ? data : []);
    } else {
      const { offlineDB } = await import('@/lib/offlineDB');
      const lower = q.toLowerCase();
      const local = await offlineDB.patients.toArray();
      setPatients(
        local.filter(p =>
          p.full_name.toLowerCase().includes(lower) ||
          (p.phone ?? '').includes(q) ||
          p.patient_id.toLowerCase().includes(lower)
        ).slice(0, 8) as unknown as Patient[]
      );
    }
    setPatientLoading(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => searchPatients(patientSearch), 300);
    return () => clearTimeout(t);
  }, [patientSearch, searchPatients]);

  const toggle = (id: string) => {
    setSelectedTests(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const filteredTests = testTypes.filter(t =>
    t.name.toLowerCase().includes(testSearch.toLowerCase()) ||
    (t.category ?? '').toLowerCase().includes(testSearch.toLowerCase())
  );

  const selectedItems = testTypes.filter(t => selectedTests.has(t.id));
  const total = selectedItems.reduce((s, t) => s + t.price, 0);

  const handleSubmit = async () => {
    if (!selectedPatient) { toast.error(t('order.selectPatient')); return; }
    if (selectedTests.size === 0) { toast.error(t('order.selectTest')); return; }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const billId = crypto.randomUUID();

      // Guard: branch must be selected so bills are never saved with NULL branch_id
      if (!selectedBranchId) {
        toast.error('Please select a branch before ordering tests.');
        setSaving(false);
        return;
      }

      if (navigator.onLine) {
        // Online: write directly to Supabase
        const { data: bill, error: be } = await supabase
          .from('bills')
          .insert({
            patient_id: selectedPatient.id,
            total_amount: total,
            payment_status: 'paid',
            created_by: profile?.id ?? null,
            branch_id: selectedBranchId ?? null,
          })
          .select()
          .maybeSingle();
        if (be) throw be;

        const orders = selectedItems.map(t => ({
          patient_id: selectedPatient.id,
          bill_id: bill!.id,
          test_type_id: t.id,
          ordered_price: t.price,
          ordered_by: profile?.id ?? null,
          status: 'pending' as const,
          branch_id: selectedBranchId ?? null,
        }));
        const { error: oe } = await supabase.from('test_orders').insert(orders);
        if (oe) throw oe;

        toast.success(`${orders.length} test(s) ordered. Bill: ${bill!.bill_number}`);
        navigate(`/billing/${bill!.id}`);
      } else {
        // Offline: save locally + queue for sync
        const dateStr = now.slice(0, 10).replace(/-/g, '');
        const rand = Math.floor(1000 + Math.random() * 9000);
        const billNumber = `BILL-${dateStr}-${rand}`;

        const { error: be } = await saveBill({
          id: billId,
          bill_number: billNumber,
          patient_id: selectedPatient.id,
          total_amount: total,
          payment_status: 'paid',
          created_by: profile?.id ?? null,
          created_at: now,
          branch_id: selectedBranchId ?? null,
        });
        if (be) throw new Error(be);

        for (const t of selectedItems) {
          const { error: oe } = await saveTestOrder({
            id: crypto.randomUUID(),
            patient_id: selectedPatient.id,
            bill_id: billId,
            test_type_id: t.id,
            ordered_price: t.price,
            ordered_by: profile?.id ?? null,
            status: 'pending',
            ordered_at: now,
            result_value: null,
            result_notes: null,
            result_entered_by: null,
            result_entered_at: null,
            branch_id: selectedBranchId ?? null,
          });
          if (oe) throw new Error(oe);
        }

        toast.success(`${selectedItems.length} test(s) saved offline. Bill: ${billNumber}. Will sync when online.`);
        navigate('/billing');
      }
    } catch (e: unknown) {
      console.error(e);
      toast.error(t('order.failed'));
    } finally {
      setSaving(false);
    }
  };

  const grouped = filteredTests.reduce((acc, t) => {
    const cat = t.category ?? 'Other';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(t);
    return acc;
  }, {} as Record<string, TestType[]>);

  return (
    <MainLayout>
      <div className="space-y-4 max-w-3xl mx-auto">
        <PageHeader icon={TestTube2} title={t('nav.orderTests')} subtitle={t('order.subtitle')} />

        {/* Patient selection */}
        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <User className="w-4 h-4 text-primary" /> Select Patient
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {selectedPatient ? (
              <div className="flex items-center justify-between gap-3 p-3 bg-primary/5 border border-primary/20 rounded">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-xs font-bold text-primary uppercase">{selectedPatient.full_name[0]}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{selectedPatient.full_name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {selectedPatient.patient_id}
                      {selectedPatient.phone ? ` · ${selectedPatient.phone}` : ''}
                      {selectedPatient.age_value != null ? ` · ${selectedPatient.age_value} ${selectedPatient.age_unit ?? 'Years'}` : ''}
                    </p>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => setSelectedPatient(null)}>Change</Button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder={t('patient.searchPlaceholder')}
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    className="pl-9 px-9"
                  />
                </div>
                {patientLoading && <p className="text-xs text-muted-foreground px-1">{t('action.searching')}</p>}
                {!patientLoading && patientSearch && patients.length === 0 && (
                  <p className="text-xs text-muted-foreground px-1">No patients found</p>
                )}
                {patients.map(p => (
                  <button
                    key={p.id}
                    onClick={() => { setSelectedPatient(p); setPatients([]); setPatientSearch(''); }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 border border-border rounded hover:bg-muted/50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                        <span className="text-[11px] font-bold text-primary uppercase">{p.full_name[0]}</span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{p.full_name}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">{p.patient_id}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Test selection */}
        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TestTube2 className="w-4 h-4 text-primary" />
              Select Tests
              {selectedTests.size > 0 && (
                <Badge className="ml-auto text-xs">{selectedTests.size} selected</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder={t('order.searchTests')}
                value={testSearch}
                onChange={(e) => setTestSearch(e.target.value)}
                className="pl-9 px-9"
              />
            </div>
            {testsLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full bg-muted" />
                ))}
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto space-y-3">
                {Object.entries(grouped).map(([cat, items]) => (
                  <div key={cat}>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 mb-1">{cat}</p>
                    {items.map(t => (
                      <label
                        key={t.id}
                        className="flex items-center gap-3 p-2 rounded hover:bg-muted/30 cursor-pointer transition-colors"
                        htmlFor={`test-${t.id}`}
                      >
                        <Checkbox
                          id={`test-${t.id}`}
                          checked={selectedTests.has(t.id)}
                          onCheckedChange={() => toggle(t.id)}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{t.name}</p>
                          {t.reference_range && (
                            <p className="text-xs text-muted-foreground">Range: {t.reference_range}</p>
                          )}
                        </div>
                        <span className="text-sm font-semibold tabular-nums shrink-0 text-primary">
                          TZS {t.price.toLocaleString()}
                        </span>
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Order summary */}
        {selectedTests.size > 0 && (
          <Card className="border border-primary/30 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-primary" /> Order Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {selectedItems.map(t => (
                <div key={t.id} className="flex justify-between text-sm gap-2">
                  <span className="truncate">{t.name}</span>
                  <span className="tabular-nums shrink-0">TZS {t.price.toLocaleString()}</span>
                </div>
              ))}
              <Separator />
              <div className="flex justify-between font-bold text-sm gap-2">
                <span>Total</span>
                <span className="tabular-nums text-primary">TZS {total.toLocaleString()}</span>
              </div>
              <Button
                className="w-full mt-2"
                disabled={saving || !selectedPatient}
                onClick={handleSubmit}
              >
                {saving ? 'Placing Order…' : 'Place Order & Generate Bill'}
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </MainLayout>
  );
}
