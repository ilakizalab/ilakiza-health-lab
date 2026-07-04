/**
 * IdleTimeoutWarning
 *
 * Modal dialog shown 1 minute before automatic logout due to inactivity.
 * Displays a live countdown and two actions:
 *   • "Stay Logged In" — resets the idle timer
 *   • "Log Out Now"    — immediately signs out
 */

import { useEffect, useState } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ShieldAlert, LogOut, Clock } from 'lucide-react';

const WARNING_SECONDS = 60;

interface IdleTimeoutWarningProps {
  open: boolean;
  onStayLoggedIn: () => void;
  onLogoutNow: () => void;
}

export function IdleTimeoutWarning({
  open,
  onStayLoggedIn,
  onLogoutNow,
}: IdleTimeoutWarningProps) {
  const [secondsLeft, setSecondsLeft] = useState(WARNING_SECONDS);

  // Reset and start countdown whenever the dialog opens
  useEffect(() => {
    if (!open) { setSecondsLeft(WARNING_SECONDS); return; }

    setSecondsLeft(WARNING_SECONDS);
    const interval = setInterval(() => {
      setSecondsLeft(s => {
        if (s <= 1) { clearInterval(interval); return 0; }
        return s - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [open]);

  const progress = (secondsLeft / WARNING_SECONDS) * 100;
  const urgent   = secondsLeft <= 15;

  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
        <AlertDialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className={`flex-shrink-0 rounded-full p-2 ${urgent ? 'bg-destructive/10' : 'bg-amber-500/10'}`}>
              <ShieldAlert className={`w-5 h-5 ${urgent ? 'text-destructive' : 'text-amber-600'}`} />
            </div>
            <AlertDialogTitle className="text-base text-balance">
              Session Expiring Soon
            </AlertDialogTitle>
          </div>

          <AlertDialogDescription className="text-sm text-pretty leading-relaxed">
            Your session will expire in{' '}
            <span className={`font-bold ${urgent ? 'text-destructive' : 'text-amber-600'}`}>
              {secondsLeft} second{secondsLeft !== 1 ? 's' : ''}
            </span>{' '}
            due to inactivity. Click <strong>Stay Logged In</strong> to continue your session.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* Countdown progress bar */}
        <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden my-2">
          <div
            className={`h-full rounded-full transition-all duration-1000 ${
              urgent ? 'bg-destructive' : 'bg-amber-500'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Countdown badge */}
        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground mb-1">
          <Clock className="w-3.5 h-3.5" />
          <span>
            Auto logout in <span className={`font-semibold tabular-nums ${urgent ? 'text-destructive' : ''}`}>
              {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:
              {String(secondsLeft % 60).padStart(2, '0')}
            </span>
          </span>
        </div>

        <AlertDialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            className="gap-2"
            onClick={onLogoutNow}
          >
            <LogOut className="w-4 h-4" />
            Log Out Now
          </Button>
          <Button
            className="gap-2"
            onClick={onStayLoggedIn}
            autoFocus
          >
            Stay Logged In
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
