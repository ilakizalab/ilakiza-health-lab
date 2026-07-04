import { useLanguage } from '@/contexts/LanguageContext';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import MainLayout from '@/components/layouts/MainLayout';
import PageHeader from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import {
  ShieldCheck, ShieldAlert, ShieldOff, CheckCircle2, XCircle,
  AlertTriangle, RefreshCw, ArrowLeft, Database, Lock, LockOpen,
  Download, Trash2, RotateCcw, Clock, Zap, Activity,
  Server, Users, FlaskConical, Receipt, TrendingDown,
  Settings, HardDrive, BarChart3, FileText, Layers,
  PlayCircle, Info,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  runIntegrityCheck, createRestorePoint, listRestorePoints,
  deleteRestorePoint, restoreFromPoint, downloadRestorePoint,
  MODULE_LOCK_MAP,
  type IntegrityReport, type RestorePointMeta, type IntegrityStatus,
} from '@/lib/integrityManager';

// ── Helpers ──────────────────────────────────────────────────────────────

function formatBytes(bytes: number) {
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function relativeTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60)   return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function statusColor(status: IntegrityStatus) {
  if (status === 'ok')       return 'text-[hsl(var(--success))]';
  if (status === 'warn')     return 'text-amber-600';
  if (status === 'error')    return 'text-destructive';
  return 'text-muted-foreground';
}

function StatusIcon({ status, className }: { status: IntegrityStatus; className?: string }) {
  const cls = cn(statusColor(status), className);
  if (status === 'ok')    return <CheckCircle2 className={cls} />;
  if (status === 'warn')  return <AlertTriangle className={cls} />;
  if (status === 'error') return <XCircle className={cls} />;
  return <RefreshCw className={cn(cls, 'animate-spin')} />;
}

const MODULE_ICONS: Record<string, React.ElementType> = {
  Dashboard:         Activity,
  'Patient Registry': Users,
  'Order Tests':     FlaskConical,
  'Test Results':    CheckCircle2,
  'New Results':     Zap,
  Reports:           FileText,
  'Bulk Reports':    Layers,
  Analytics:         BarChart3,
  Billing:           Receipt,
  'Other Payments':  Receipt,
  Expenses:          TrendingDown,
  'Test Catalog':    Database,
  'User Management': Users,
  'Backup Center':   HardDrive,
  'System Integrity': ShieldCheck,
  Settings:          Settings,
};

// ── Component ─────────────────────────────────────────────────────────────

export default function SystemIntegrityPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [report,          setReport]         = useState<IntegrityReport | null>(null);
  const [checking,        setChecking]       = useState(false);
  const [restorePoints,   setRestorePoints]  = useState<RestorePointMeta[]>([]);
  const [creatingPoint,   setCreatingPoint]  = useState(false);
  const [restoringPoint,  setRestoringPoint] = useState<string | null>(null);
  const [deletingPoint,   setDeletingPoint]  = useState<string | null>(null);
  const [confirmRestore,  setConfirmRestore] = useState<RestorePointMeta | null>(null);
  const [confirmDelete,   setConfirmDelete]  = useState<string | null>(null);
  const [restoreProgress, setRestoreProgress] = useState(0);

  const refreshPoints = useCallback(() => {
    setRestorePoints(listRestorePoints());
  }, []);

  useEffect(() => { refreshPoints(); }, [refreshPoints]);

  // ── Run integrity check ──────────────────────────────────────────────
  const handleCheck = useCallback(async () => {
    setChecking(true);
    try {
      const r = await runIntegrityCheck();
      setReport(r);
      if (r.overall === 'ok') toast.success(`${t('integrity.checkPassed')} — ${r.modules.length} ${t('integrity.modulesHealthy')}`);
      else toast.error(`${t('integrity.checkFailed')} — ${r.modules.filter(m => m.status === 'error').length} ${t('integrity.moduleErrors')}`);
    } catch (err) {
      toast.error(`${t('integrity.checkError')}: ${err instanceof Error ? err.message : t('label.unknownError')}`);
    } finally {
      setChecking(false);
    }
  }, []);

  // ── Create manual restore point ──────────────────────────────────────
  const handleCreatePoint = async () => {
    setCreatingPoint(true);
    try {
      await createRestorePoint('manual');
      refreshPoints();
      toast.success(t('integrity.pointCreated'));
    } catch (err) {
      toast.error(`${t('integrity.pointCreateFailed')}: ${err instanceof Error ? err.message : t('label.unknownError')}`);
    } finally {
      setCreatingPoint(false);
    }
  };

  // ── Restore from point ───────────────────────────────────────────────
  const handleRestoreFromPoint = async (point: RestorePointMeta) => {
    setConfirmRestore(null);
    setRestoringPoint(point.id);
    setRestoreProgress(10);
    try {
      // Auto-save current state before overwriting
      setRestoreProgress(30);
      await createRestorePoint('pre-point-restore');
      refreshPoints();

      setRestoreProgress(60);
      const results = await restoreFromPoint(point.id);
      setRestoreProgress(90);

      const total = results.reduce((s, r) => s + r.inserted, 0);
      const errs  = results.flatMap(r => r.errors);
      setRestoreProgress(100);

      if (total > 0) toast.success(`${t('integrity.restored')} ${total} ${t('integrity.recordsFrom')} "${point.name}"`);
      if (errs.length > 0) toast.warning(`${errs.length} ${t('integrity.issuesDuringRestore')}`);
    } catch (err) {
      toast.error(`${t('integrity.restoreFailed')}: ${err instanceof Error ? err.message : t('label.unknownError')}`);
    } finally {
      setRestoringPoint(null);
      setRestoreProgress(0);
    }
  };

  // ── Delete restore point ─────────────────────────────────────────────
  const handleDelete = (id: string) => {
    setConfirmDelete(null);
    setDeletingPoint(id);
    try {
      deleteRestorePoint(id);
      refreshPoints();
      toast.success(t('integrity.pointDeleted'));
    } finally {
      setDeletingPoint(null);
    }
  };

  // ── Download restore point ───────────────────────────────────────────
  const handleDownload = (id: string) => {
    try {
      downloadRestorePoint(id);
      toast.success(t('integrity.pointDownloaded'));
    } catch (err) {
      toast.error(`${t('integrity.downloadFailed')}: ${err instanceof Error ? err.message : t('label.unknownError')}`);
    }
  };

  // ── Overall health summary ───────────────────────────────────────────
  const lockedModules   = MODULE_LOCK_MAP.filter(m => m.protected).length;
  const totalModules    = MODULE_LOCK_MAP.length;
  const savedPoints     = restorePoints.length;

  return (
    <MainLayout>
      <div className="max-w-4xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <PageHeader
            icon={ShieldCheck}
            title={t('nav.systemIntegrity')}
            subtitle={t('integrity.subtitle')}
            className="mb-0"
          />
        </div>

        {/* ── Status summary cards ─────────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Integrity health */}
          <Card className={cn('border-2 h-full', report
            ? report.overall === 'ok' ? 'border-[hsl(var(--success))]/40 bg-[hsl(var(--success))]/5'
                                      : 'border-destructive/40 bg-destructive/5'
            : 'border-border')}>
            <CardContent className="p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                {report
                  ? <StatusIcon status={report.overall} className="w-5 h-5" />
                  : <Activity className="w-5 h-5 text-muted-foreground" />
                }
                <span className="text-sm font-semibold">System Health</span>
              </div>
              <p className="text-2xl font-bold tabular-nums">
                {report
                  ? report.modules.filter(m => m.status === 'ok').length
                  : '—'}
                <span className="text-sm font-normal text-muted-foreground"> / {report?.modules.length ?? '?'} modules</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {report
                  ? `Last checked ${relativeTime(report.checkedAt)} · ${report.durationMs}ms`
                  : 'Run a check to see health status'}
              </p>
            </CardContent>
          </Card>

          {/* Module lock */}
          <Card className="border-2 border-primary/30 bg-primary/5 h-full">
            <CardContent className="p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-primary" />
                <span className="text-sm font-semibold">Module Lock</span>
              </div>
              <p className="text-2xl font-bold tabular-nums text-primary">
                {lockedModules}
                <span className="text-sm font-normal text-muted-foreground"> / {totalModules} modules</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Role-based access control enforced on all protected modules
              </p>
            </CardContent>
          </Card>

          {/* Restore points */}
          <Card className={cn('border-2 h-full',
            savedPoints > 0 ? 'border-sky-500/30 bg-sky-500/5' : 'border-border')}>
            <CardContent className="p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <RotateCcw className={cn('w-5 h-5', savedPoints > 0 ? 'text-sky-600' : 'text-muted-foreground')} />
                <span className="text-sm font-semibold">{t('integrity.restorePoints')}</span>
              </div>
              <p className="text-2xl font-bold tabular-nums">
                {savedPoints}
                <span className="text-sm font-normal text-muted-foreground"> / 5 max</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {savedPoints > 0
                  ? `Latest: ${relativeTime(restorePoints[0].created_at)}`
                  : t('integrity.noPoints')}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* ── Integrity Check ──────────────────────────────────────── */}
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary" />
                {t('integrity.check')}
              </CardTitle>
              <Button
                size="sm"
                onClick={handleCheck}
                disabled={checking}
                className="gap-2 shrink-0"
              >
                {checking
                  ? <RefreshCw className="w-4 h-4 animate-spin" />
                  : <PlayCircle className="w-4 h-4" />
                }
                {checking ? t('action.checking') : t('integrity.runCheck')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Verifies all core database tables are reachable and responding correctly.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {!report ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground gap-2">
                <Server className="w-10 h-10 opacity-20" />
                <p className="text-sm">No integrity check has been run yet</p>
                <p className="text-xs">Click "Run Check Now" to verify system health</p>
              </div>
            ) : (
              <>
                {/* Overall result banner */}
                <div className={cn(
                  'flex items-center gap-3 p-3 rounded-lg border text-sm font-medium',
                  report.overall === 'ok'
                    ? 'bg-[hsl(var(--success))]/10 border-[hsl(var(--success))]/30 text-[hsl(var(--success))]'
                    : 'bg-destructive/10 border-destructive/30 text-destructive',
                )}>
                  <StatusIcon status={report.overall} className="w-5 h-5 shrink-0" />
                  <span className="flex-1">
                    {report.overall === 'ok'
                      ? `All ${report.modules.length} modules passed integrity check in ${report.durationMs}ms`
                      : `${report.modules.filter(m => m.status === 'error').length} module(s) failed — review errors below`}
                  </span>
                  <span className="text-xs opacity-70 shrink-0">
                    {new Date(report.checkedAt).toLocaleTimeString('en-GB')}
                  </span>
                </div>

                {/* Module results table */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        {[t('label.module'), t('label.table'), t('label.records'), t('label.latency'), t('label.status')].map(h => (
                          <th key={h} className="text-left text-xs font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.modules.map(mod => (
                        <tr key={mod.table} className="border-b border-border hover:bg-muted/30 transition-colors">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              {(() => {
                                const Icon = MODULE_ICONS[mod.module] ?? Server;
                                return <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
                              })()}
                              <span className="font-medium text-xs">{mod.module}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-mono text-xs text-muted-foreground">{mod.table}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-xs">
                            {mod.rowCount !== null ? mod.rowCount.toLocaleString() : '—'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-xs text-muted-foreground">
                            {mod.latencyMs !== null ? `${mod.latencyMs}ms` : '—'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <StatusIcon status={mod.status} className="w-3.5 h-3.5" />
                              <span className={cn('text-xs font-medium', statusColor(mod.status))}>
                                {mod.status === 'ok' ? 'Healthy' : mod.status === 'error' ? 'Error' : 'Warning'}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* ── Restore Points ───────────────────────────────────────── */}
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <CardTitle className="text-base flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-primary" />
                {t('integrity.restorePoints')}
                <Badge variant="outline" className="text-xs tabular-nums">
                  {savedPoints} / 5
                </Badge>
              </CardTitle>
              <Button
                size="sm"
                variant="secondary"
                onClick={handleCreatePoint}
                disabled={creatingPoint}
                className="gap-2 shrink-0"
              >
                {creatingPoint
                  ? <RefreshCw className="w-4 h-4 animate-spin" />
                  : <Database className="w-4 h-4" />
                }
                {creatingPoint ? t('action.creating') : t('integrity.createPoint')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('integrity.pointsDesc')}
            </p>
          </CardHeader>

          {/* Restore progress */}
          {restoringPoint && (
            <div className="px-6 pb-3 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">{t('integrity.restoring')}</p>
              <Progress value={restoreProgress} className="h-1.5" />
            </div>
          )}

          <CardContent className="space-y-2">
            {restorePoints.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground gap-2">
                <RotateCcw className="w-10 h-10 opacity-20" />
                <p className="text-sm">{t('integrity.noPointsSaved')}</p>
                <p className="text-xs">{t('integrity.pointsHint')}</p>
              </div>
            ) : (
              restorePoints.map(point => (
                <div
                  key={point.id}
                  className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg border border-border bg-muted/20 hover:bg-muted/40 transition-colors"
                >
                  {/* Icon + meta */}
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <RotateCcw className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{point.name}</p>
                      <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {relativeTime(point.created_at)}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {point.row_count.toLocaleString()} records
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatBytes(point.size_bytes)}
                        </span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 capitalize">
                          {point.trigger}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 gap-1.5 text-xs"
                      onClick={() => handleDownload(point.id)}
                      title={t('integrity.downloadIlz')}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="sr-only sm:not-sr-only">{t('action.download')}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 gap-1.5 text-xs text-sky-700 hover:text-sky-700 hover:bg-sky-500/10"
                      onClick={() => setConfirmRestore(point)}
                      disabled={restoringPoint !== null}
                      title={t('integrity.restoreTitle')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="sr-only sm:not-sr-only">{t('action.restore')}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => setConfirmDelete(point.id)}
                      disabled={deletingPoint === point.id}
                      title={t('integrity.deletePoint')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* ── Module Lock Map ──────────────────────────────────────── */}
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Lock className="w-4 h-4 text-primary" />
              {t('integrity.moduleMatrix')}
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('integrity.moduleMatrixDesc')}
            </p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="border-b border-border">
                    {[t('label.module'), t('label.route'), t('integrity.accessTier'), t('label.status'), t('label.description')].map(h => (
                      <th key={h} className="text-left text-xs font-medium text-muted-foreground px-3 py-2 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {MODULE_LOCK_MAP.map(mod => {
                    const Icon = MODULE_ICONS[mod.module] ?? Server;
                    return (
                      <tr key={mod.path} className="border-b border-border hover:bg-muted/30 transition-colors">
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="text-xs font-medium">{mod.module}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-mono text-xs text-muted-foreground">{mod.path}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={cn('text-[10px] px-1.5 py-0 capitalize', {
                              'bg-primary/10 text-primary border-primary/20':           mod.accessTier === 'admin',
                              'bg-sky-500/10 text-sky-700 border-sky-500/20':           mod.accessTier === 'admin+technician',
                              'bg-emerald-500/10 text-emerald-700 border-emerald-500/20': mod.accessTier === 'all',
                            })}
                          >
                            {mod.accessTier === 'admin'             ? t('integrity.adminOnly')
                             : mod.accessTier === 'admin+technician' ? t('integrity.adminTech')
                             : t('integrity.allRoles')}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {mod.protected
                              ? <Lock    className="w-3.5 h-3.5 text-primary shrink-0" />
                              : <LockOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            }
                            <span className={cn('text-xs', mod.protected ? 'text-primary font-medium' : 'text-muted-foreground')}>
                              {mod.protected ? t('integrity.locked') : t('integrity.open')}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground text-pretty max-w-[220px]">
                          {mod.description}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Legend */}
            <div className="flex flex-wrap gap-3 mt-4 pt-4 border-t border-border">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="w-3.5 h-3.5 text-primary" />
                <span>{t('integrity.lockedDesc')}</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <LockOpen className="w-3.5 h-3.5" />
                <span>{t('integrity.openDesc')}</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Info className="w-3.5 h-3.5 text-amber-600" />
                <span>{t('integrity.adminConfigNote')}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── System info banner ───────────────────────────────────── */}
        <Card className="border border-border bg-muted/30">
          <CardContent className="py-4 px-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">{t('integrity.howItWorks')}</p>
                <Separator className="my-2" />
                <ul className="text-xs text-muted-foreground space-y-1.5 list-none">
                  <li className="flex gap-2"><ShieldAlert className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" /><span><strong>Module Lock:</strong> All {lockedModules} protected modules enforce RBAC. Unauthorized access redirects to the 403 Access Denied page.</span></li>
                  <li className="flex gap-2"><RotateCcw className="w-3.5 h-3.5 text-sky-600 mt-0.5 shrink-0" /><span><strong>Auto Restore Points:</strong> A restore point is automatically created before every restore operation, preserving the current state.</span></li>
                  <li className="flex gap-2"><Lock className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" /><span><strong>Encryption:</strong> All restore points use AES-256-GCM with PBKDF2 key derivation — the same standard as full backups.</span></li>
                  <li className="flex gap-2"><ShieldOff className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" /><span><strong>Protection Mode:</strong> Toggle Application Protection Mode from Settings to show/hide the system-wide lock indicator.</span></li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ── Confirm restore ──────────────────────────────────────── */}
      <AlertDialog open={confirmRestore !== null} onOpenChange={open => { if (!open) setConfirmRestore(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-sky-600" />
              {t('integrity.restoreConfirmTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-pretty">
              This will restore <strong>{confirmRestore?.row_count.toLocaleString()} records</strong> from
              "{confirmRestore?.name}" ({relativeTime(confirmRestore?.created_at ?? '')}).
              Your current system state will be saved as a new restore point first.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-sky-600 text-white hover:bg-sky-700"
              onClick={() => confirmRestore && handleRestoreFromPoint(confirmRestore)}
            >
              {t('action.restoreNow')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Confirm delete ───────────────────────────────────────── */}
      <AlertDialog open={confirmDelete !== null} onOpenChange={open => { if (!open) setConfirmDelete(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="w-5 h-5" />
              {t('integrity.deletePointTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('integrity.deletePointConfirm')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => confirmDelete && handleDelete(confirmDelete)}
            >
              {t('action.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </MainLayout>
  );
}
