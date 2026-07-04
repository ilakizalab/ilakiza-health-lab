/**
 * PdfDownloadResult — success banner shown after a PDF is downloaded.
 *
 * Adapts its message based on handle.downloadMethod:
 *  'android' → "Saved to Downloads/ILAKIZA_HEALTH_LAB/" (Android WebView + native bridge)
 *  'saved'   → "Saved to your Downloads folder"  (Chrome/Edge/Firefox desktop/Safari desktop)
 *  'opened'  → "PDF opened in browser — tap ↓ to save"  (Firefox Android / iOS fallback)
 *
 * Displays:
 *  - ✅ / ⏳ / ℹ️  title  (android-saving, android-saved, saved, opened)
 *  - filename + file size
 *  - path / instruction hint
 *  - [Open PDF]  — always shown (waits for androidFilePath on Android)
 *  - [Share PDF] — Android: uses native share sheet; others: Web Share API
 *  - [✕]         — dismiss
 */

import { useState, useEffect } from 'react';
import {
  CheckCircle2, Info, FileText, FolderOpen,
  Share2, X, ExternalLink, Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import type { PdfHandle } from '@/lib/pdfDownload';

interface Props {
  handle: PdfHandle;
  onDismiss: () => void;
}

export function PdfDownloadResult({ handle, onDismiss }: Props) {
  const [sharing, setSharing]       = useState(false);
  // For Android: poll until the native callback sets handle.androidFilePath
  const [androidReady, setAndroidReady] = useState(!!handle.androidFilePath);

  useEffect(() => {
    if (handle.downloadMethod !== 'android' || androidReady) return;

    // Poll every 300 ms until the native host fires onAndroidDownloadComplete
    const timer = setInterval(() => {
      if (handle.androidFilePath) {
        setAndroidReady(true);
        clearInterval(timer);
        toast.success(`Saved to Downloads/ILAKIZA_HEALTH_LAB/`);
      }
    }, 300);

    // Timeout after 30 s — show a soft error if the native side never responds
    const timeout = setTimeout(() => {
      clearInterval(timer);
      if (!handle.androidFilePath) {
        toast.error('Download timed out. Please try again.');
      }
    }, 30_000);

    return () => { clearInterval(timer); clearTimeout(timeout); };
  }, [handle, androidReady]);

  // ── Derived display values ──────────────────────────────────────────────────

  const isAndroid = handle.downloadMethod === 'android';
  const isSaved   = handle.downloadMethod === 'saved';

  const Icon = isAndroid
    ? (androidReady ? CheckCircle2 : Loader2)
    : isSaved ? CheckCircle2 : Info;

  const title = isAndroid
    ? (androidReady ? 'PDF saved to device' : 'Saving to device…')
    : isSaved ? 'PDF saved successfully' : 'PDF opened in browser';

  const hint = isAndroid
    ? (androidReady
        ? <><span className="font-semibold">Downloads/ILAKIZA_HEALTH_LAB/</span>{handle.filename}</>
        : <>Saving to <span className="font-semibold">Downloads/ILAKIZA_HEALTH_LAB/</span>…</>)
    : isSaved
      ? <>Saved to your <span className="font-semibold">Downloads</span> folder</>
      : <>Tap the <span className="font-semibold">download ↓</span> icon in your browser to save the file</>;

  // On Android: Open/Share require the native file path — disable until ready
  const canOpenShare  = !isAndroid || androidReady;
  // Show Share button: Android always (uses native share sheet), others: Web Share API
  const showShare     = isAndroid || handle.canShare;

  // ── Handlers ────────────────────────────────────────────────────────────────

  const handleShare = async () => {
    setSharing(true);
    try {
      await handle.share();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('AbortError') && !msg.includes('cancel')) {
        toast.error('Share failed. Try "Open PDF" instead.');
      }
    } finally {
      setSharing(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-950/30">
      {/* Header row */}
      <div className="flex items-start gap-3">
        <Icon
          className={[
            'mt-0.5 h-5 w-5 shrink-0 text-green-600 dark:text-green-400',
            isAndroid && !androidReady ? 'animate-spin' : '',
          ].join(' ')}
        />
        <div className="flex-1 min-w-0 space-y-0.5">
          <p className="text-sm font-semibold text-green-800 dark:text-green-200">
            {title}
          </p>

          {/* Filename + size */}
          <div className="flex items-center gap-1.5 min-w-0">
            <FileText className="h-3.5 w-3.5 shrink-0 text-green-600 dark:text-green-400" />
            <p className="text-xs font-mono font-medium text-green-700 dark:text-green-300 truncate">
              {handle.filename}
            </p>
            <span className="text-xs text-green-500 shrink-0">({handle.size})</span>
          </div>

          {/* Path / instruction hint */}
          <div className="flex items-center gap-1.5">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-green-500" />
            <p className="text-xs text-green-600 dark:text-green-400">{hint}</p>
          </div>
        </div>

        {/* Dismiss */}
        <button
          onClick={onDismiss}
          className="shrink-0 rounded p-0.5 text-green-500 hover:bg-green-100 hover:text-green-700 dark:hover:bg-green-900 dark:hover:text-green-300 transition-colors"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Action buttons */}
      <div className="flex flex-wrap gap-2 pl-8">
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 border-green-300 bg-white text-green-700 hover:bg-green-100 dark:border-green-700 dark:bg-transparent dark:text-green-300 dark:hover:bg-green-900"
          onClick={() => handle.open()}
          disabled={!canOpenShare}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open PDF
        </Button>

        {showShare && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 border-green-300 bg-white text-green-700 hover:bg-green-100 dark:border-green-700 dark:bg-transparent dark:text-green-300 dark:hover:bg-green-900"
            onClick={handleShare}
            disabled={sharing || !canOpenShare}
          >
            <Share2 className="h-3.5 w-3.5" />
            {sharing ? 'Sharing…' : 'Share PDF'}
          </Button>
        )}
      </div>
    </div>
  );
}
