import { useNavigate } from 'react-router-dom';
import { ShieldX, ArrowLeft, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { ROLE_LABELS, ROLE_DESCRIPTIONS, defaultHomePath } from '@/lib/permissions';

export default function AccessDeniedPage() {
  const navigate  = useNavigate();
  const { profile } = useAuth();
  const { t } = useLanguage();
  const role      = profile?.role;
  const homePath  = defaultHomePath(role);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background px-4 text-center">
      {/* Icon */}
      <div className="rounded-full bg-destructive/10 p-5 mb-6">
        <ShieldX className="w-12 h-12 text-destructive" />
      </div>

      {/* Heading */}
      <h1 className="text-2xl font-bold text-foreground mb-2 text-balance">
        {t('access.denied')}
      </h1>
      <p className="text-muted-foreground text-sm max-w-sm text-pretty mb-6">
{t('access.noPermission')}
        {role && (
          <>
            {' '}{t('access.yourRole')}{' '}
            <span className="font-semibold text-foreground">{ROLE_LABELS[role]}</span>
            {' '}— {ROLE_DESCRIPTIONS[role]}
          </>
        )}
      </p>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-3">
        <Button variant="outline" className="gap-2" onClick={() => navigate(-1)}>
          <ArrowLeft className="w-4 h-4" />
          {t('action.goBack')}
        </Button>
        <Button className="gap-2" onClick={() => navigate(homePath, { replace: true })}>
          <Home className="w-4 h-4" />
          {t('action.goHome')}
        </Button>
      </div>
    </div>
  );
}
