import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/db/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { savePatient } from '@/lib/offlineData';
import { useLanguage } from '@/contexts/LanguageContext';
import { useBranch } from '@/contexts/BranchContext';
import MainLayout from '@/components/layouts/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import PageHeader from '@/components/common/PageHeader';
import BranchSelector from '@/components/common/BranchSelector';
import { UserPlus, ArrowLeft } from 'lucide-react';

export default function PatientRegistrationPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { t } = useLanguage();
  const { selectedBranchId } = useBranch();
  const [loading, setLoading] = useState(false);
  const [branchId, setBranchId] = useState<string | null>(selectedBranchId);
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    age_value: '',
    age_unit: 'Years' as 'Years' | 'Months' | 'Days',
    gender: '',
    address: '',
  });

  const set = (field: string, value: string) =>
    setForm((f) => ({ ...f, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      toast.error(t('patient.fullNameRequired'));
      return;
    }
    const ageNum = form.age_value ? parseInt(form.age_value, 10) : null;
    if (form.age_value && (isNaN(ageNum!) || ageNum! < 0 || ageNum! > 150)) {
      toast.error(t('patient.invalidAge'));
      return;
    }
    setLoading(true);
    try {
      const newId = crypto.randomUUID();
      const now = new Date().toISOString();
      const patientData = {
        full_name: form.full_name.trim(),
        phone: form.phone.trim() || null,
        age_value: ageNum,
        age_unit: form.age_unit,
        gender: form.gender || null,
        address: form.address.trim() || null,
        created_by: profile?.id ?? null,
        branch_id: branchId ?? null,
      };

      if (navigator.onLine) {
        const { data, error } = await supabase
          .from('patients')
          .insert(patientData)
          .select()
          .maybeSingle();
        if (error) throw error;
        toast.success(`${t('patient.registered')} ID: ${data?.patient_id}`);
        navigate(`/patients/${data?.id}`);
      } else {
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const rand = Math.floor(1000 + Math.random() * 9000);
        const patientId = `PAT-${dateStr}-${rand}`;
        const { error } = await savePatient({
          id: newId,
          patient_id: patientId,
          date_of_birth: null,
          ...patientData,
          created_at: now,
        });
        if (error) throw new Error(error);
        toast.success(t('patient.savedOffline'));
        navigate('/patients');
      }
    } catch (e: unknown) {
      console.error(e);
      toast.error(t('patient.saveFailed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <MainLayout>
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/patients')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <PageHeader icon={UserPlus} title={t('patient.registerNew')} subtitle={t('patient.createRecord')} className="mb-0" />
        </div>

        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-primary" />
              {t('patient.information')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <BranchSelector
                value={branchId}
                onChange={id => setBranchId(id)}
                label={t('branch.selectBranch')}
                required
              />
              <div className="space-y-1.5">
                <Label htmlFor="full_name" className="text-sm font-normal">
                  {t('patient.fullName')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="full_name"
                  placeholder={t('patient.fullNamePlaceholder')}
                  value={form.full_name}
                  onChange={(e) => set('full_name', e.target.value)}
                  className="px-3"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="phone" className="text-sm font-normal">{t('patient.phone')}</Label>
                  <Input
                    id="phone"
                    placeholder="e.g. 0712345678"
                    value={form.phone}
                    onChange={(e) => set('phone', e.target.value)}
                    className="px-3"
                  />
                </div>
                {/* Age: value + unit side-by-side */}
                <div className="space-y-1.5">
                  <Label className="text-sm font-normal">
                    {t('patient.age')} <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="age_value"
                      type="number"
                      min={0}
                      max={150}
                      placeholder="e.g. 35"
                      value={form.age_value}
                      onChange={(e) => set('age_value', e.target.value)}
                      className="px-3 w-24 shrink-0"
                      inputMode="numeric"
                      required
                    />
                    <Select
                      value={form.age_unit}
                      onValueChange={(v) => set('age_unit', v)}
                    >
                      <SelectTrigger className="flex-1 px-3">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Years">{t('patient.years')}</SelectItem>
                        <SelectItem value="Months">{t('patient.months')}</SelectItem>
                        <SelectItem value="Days">{t('patient.days')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.age_value && (
                    <p className="text-xs text-muted-foreground">
                      {form.age_value} {form.age_unit}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-sm font-normal">{t('patient.gender')}</Label>
                <Select value={form.gender} onValueChange={(v) => set('gender', v)}>
                  <SelectTrigger className="px-3">
                    <SelectValue placeholder={t('patient.selectGender')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">{t('patient.male')}</SelectItem>
                    <SelectItem value="female">{t('patient.female')}</SelectItem>
                    <SelectItem value="other">{t('patient.other')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="address" className="text-sm font-normal">{t('patient.address')}</Label>
                <Textarea
                  id="address"
                  placeholder="Street, ward, district…"
                  value={form.address}
                  onChange={(e) => set('address', e.target.value)}
                  rows={2}
                  className="px-3 resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate('/patients')}
                  disabled={loading}
                >
                  {t('action.cancel')}
                </Button>
                <Button type="submit" disabled={loading} className="flex-1">
                  {loading ? t('action.saving') : t('patient.registerNew')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
