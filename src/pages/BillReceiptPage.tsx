import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { ArrowLeft, Printer, FileText, Receipt } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import type { Bill, Patient, TestOrder } from '@/types/types';
import { useLabSettings } from '@/contexts/LabSettingsContext';

export default function BillReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const printRef = useRef<HTMLDivElement>(null);
  const { settings: lab } = useLabSettings();
  const [bill, setBill] = useState<Bill & { patient: Patient } | null>(null);
  const [orders, setOrders] = useState<TestOrder[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    fetchData();
  }, [id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [{ data: b, error: be }, { data: o, error: oe }] = await Promise.all([
        supabase.from('bills').select('*, patient:patients(*)').eq('id', id!).maybeSingle(),
        supabase.from('test_orders').select('*, test_type:test_types(*)').eq('bill_id', id!),
      ]);
      if (be) throw be;
      if (oe) throw oe;
      setBill(b as Bill & { patient: Patient });
      setOrders(Array.isArray(o) ? o : []);
    } catch {
      toast.error('Failed to load receipt');
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => window.print();

  if (loading) {
    return (
      <MainLayout>
        <div className="max-w-xl mx-auto space-y-4">
          <Skeleton className="h-8 w-48 bg-muted" />
          <Skeleton className="h-80 w-full bg-muted" />
        </div>
      </MainLayout>
    );
  }

  if (!bill) {
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <p className="text-muted-foreground">Bill not found</p>
          <Button variant="link" onClick={() => navigate('/billing')}>Back to Billing</Button>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="max-w-xl mx-auto space-y-4">
        {/* Controls */}
        <div className="flex items-center gap-3 no-print">
          <Button variant="ghost" size="icon" onClick={() => navigate('/billing')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <PageHeader icon={Receipt} title="Receipt" className="mb-0 flex-1" />
          <Button variant="outline" size="sm" className="gap-2" onClick={handlePrint}>
            <Printer className="w-4 h-4" />
            <span className="hidden md:inline">Print</span>
          </Button>
          <Link to={`/reports?patient=${bill.patient_id}`}>
            <Button size="sm" className="gap-2">
              <FileText className="w-4 h-4" />
              <span className="hidden md:inline">Full Report</span>
            </Button>
          </Link>
        </div>

        {/* Receipt */}
        <div
          ref={printRef}
          className="bg-white border border-border rounded p-6 space-y-5 print-only"
          style={{ fontFamily: 'sans-serif' }}
        >
          {/* Lab header */}
          <div className="flex items-center gap-4">
            <img src={lab.logo} alt={lab.lab_name} className="w-16 h-16 rounded-full object-cover shrink-0 border-2 border-primary/20" />
            <div>
              <h2 className="text-base font-bold text-foreground leading-tight">{lab.lab_name}</h2>
              <p className="text-xs text-primary font-medium mt-0.5 tracking-wide">{lab.motto}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Email: {lab.email}</p>
              <p className="text-xs text-muted-foreground">Tel: {lab.phone1}</p>
            </div>
          </div>

          <Separator />

          {/* Receipt title */}
          <div className="text-center">
            <h3 className="text-sm font-bold uppercase tracking-widest text-primary">Official Receipt</h3>
            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">{bill.bill_number}</p>
          </div>

          {/* Patient details */}
          <div className="bg-muted/30 rounded p-3 space-y-1 text-sm">
            <div className="flex gap-2">
              <span className="text-muted-foreground w-24 shrink-0">Patient:</span>
              <span className="font-medium">{bill.patient?.full_name}</span>
            </div>
            <div className="flex gap-2">
              <span className="text-muted-foreground w-24 shrink-0">Patient ID:</span>
              <span className="tabular-nums font-mono">{bill.patient?.patient_id}</span>
            </div>
            <div className="flex gap-2">
              <span className="text-muted-foreground w-24 shrink-0">Phone:</span>
              <span className="tabular-nums">{bill.patient?.phone ?? '—'}</span>
            </div>
            <div className="flex gap-2">
              <span className="text-muted-foreground w-24 shrink-0">Date:</span>
              <span className="tabular-nums">
                {new Date(bill.created_at).toLocaleDateString('en-GB', { dateStyle: 'long' })}
              </span>
            </div>
          </div>

          {/* Tests table */}
          <div>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-primary/30">
                  <th className="text-left py-2 font-semibold">Test</th>
                  <th className="text-right py-2 font-semibold whitespace-nowrap">Price (TZS)</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o, i) => (
                  <tr key={o.id} className={i % 2 === 0 ? 'bg-muted/20' : ''}>
                    <td className="py-2 pr-4">
                      <p className="font-medium">{o.test_type?.name}</p>
                      <p className="text-xs text-muted-foreground">{o.test_type?.category}</p>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {Number(o.ordered_price).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-primary/30">
                  <td className="py-3 font-bold text-sm">TOTAL AMOUNT</td>
                  <td className="py-3 text-right font-bold text-primary tabular-nums text-base">
                    TZS {Number(bill.total_amount).toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <Separator />

          {/* Payment status */}
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Payment Status:</span>
            <span className={`font-bold uppercase tracking-wide ${
              bill.payment_status === 'paid'
                ? 'text-[hsl(var(--success))]'
                : 'text-[hsl(var(--warning))]'
            }`}>
              {bill.payment_status}
            </span>
          </div>

          <div className="text-center text-xs text-muted-foreground pt-2">
            <p>Thank you for choosing ILAKIZA HEALTH DIAGNOSTIC LABORATORY</p>
            <p className="mt-0.5">This is an official receipt. Please keep for your records.</p>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
