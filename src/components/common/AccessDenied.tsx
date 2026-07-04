/**
 * AccessDenied — shown when a user tries to open a page they don't have
 * permission to view.  Drop it anywhere in a page component's render tree.
 */
import { useNavigate } from 'react-router-dom';
import { ShieldOff, ArrowLeft, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ROLE_LABELS } from '@/lib/permissions';
import { useAuth } from '@/contexts/AuthContext';

interface AccessDeniedProps {
  /** The specific resource the user tried to access, e.g. "Billing" */
  resource?: string;
}

export default function AccessDenied({ resource }: AccessDeniedProps) {
  const navigate   = useNavigate();
  const { profile } = useAuth();

  const roleLabel = profile?.role ? ROLE_LABELS[profile.role] : 'your role';

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <Card className="w-full max-w-md border border-border shadow-sm">
        <CardContent className="pt-8 pb-8 flex flex-col items-center text-center gap-4">

          {/* Icon */}
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center">
            <ShieldOff className="w-8 h-8 text-destructive" />
          </div>

          {/* Message */}
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-balance">Access Restricted</h2>
            <p className="text-sm text-muted-foreground text-pretty max-w-xs mx-auto">
              {resource
                ? <>The <span className="font-semibold text-foreground">{resource}</span> module is not available for <span className="font-medium">{roleLabel}</span> accounts.</>
                : <>This page is not available for <span className="font-medium">{roleLabel}</span> accounts.</>
              }
            </p>
            <p className="text-xs text-muted-foreground">
              Contact your system administrator if you need access.
            </p>
          </div>

          {/* Actions */}
          <div className="flex gap-2 mt-2">
            <Button variant="outline" size="sm" className="gap-2" onClick={() => navigate(-1)}>
              <ArrowLeft className="w-4 h-4" />
              Go Back
            </Button>
            <Button size="sm" className="gap-2" onClick={() => navigate('/')}>
              <Home className="w-4 h-4" />
              Dashboard
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
