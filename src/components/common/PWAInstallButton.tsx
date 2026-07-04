import { Download, CheckCircle2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePWAInstall } from '@/hooks/use-pwa-install';

interface PWAInstallButtonProps {
  /** 'sidebar' → full-width text button; 'header' → compact icon+label; 'banner' → dismissible strip */
  variant?: 'sidebar' | 'header' | 'banner';
}

export default function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isInstalling, promptInstall, dismiss } = usePWAInstall();

  /* Already installed — show a quiet badge in sidebar, nothing elsewhere */
  if (isInstalled) {
    if (variant !== 'sidebar') return null;
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded text-xs text-sidebar-foreground/60">
        <CheckCircle2 className="w-3.5 h-3.5 text-green-500 shrink-0" />
        <span>App installed</span>
      </div>
    );
  }

  /* Not installable yet (browser hasn't fired beforeinstallprompt) */
  if (!canInstall) return null;

  /* ── Sidebar variant ─────────────────────────────────── */
  if (variant === 'sidebar') {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start gap-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        onClick={promptInstall}
        disabled={isInstalling}
      >
        <Download className="w-4 h-4 shrink-0" />
        {isInstalling ? 'Installing…' : 'Install App'}
      </Button>
    );
  }

  /* ── Header / compact variant ────────────────────────── */
  if (variant === 'header') {
    return (
      <button
        onClick={promptInstall}
        disabled={isInstalling}
        className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-primary/15 text-primary hover:bg-primary/25 transition-colors disabled:opacity-60"
        title="Install ILAKIZA LAB on this device"
      >
        <Download className="w-3 h-3" />
        <span className="sr-only md:not-sr-only">{isInstalling ? '…' : 'Install'}</span>
      </button>
    );
  }

  /* ── Banner variant ──────────────────────────────────── */
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 bg-primary text-primary-foreground text-xs font-medium">
      <Download className="w-4 h-4 shrink-0" />
      <span className="flex-1">Install ILAKIZA LAB for offline access on this device</span>
      <button
        onClick={promptInstall}
        disabled={isInstalling}
        className="shrink-0 bg-primary-foreground text-primary rounded px-2 py-0.5 font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity"
      >
        {isInstalling ? 'Installing…' : 'Install'}
      </button>
      <button
        onClick={dismiss}
        className="shrink-0 hover:opacity-70 transition-opacity"
        title="Dismiss"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
