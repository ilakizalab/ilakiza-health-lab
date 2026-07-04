/**
 * PdfResultBar — inline action bar shown after a PDF is generated.
 *
 * Displays:
 *  • ✅ filename  •  file size  •  "Downloads/ILAKIZA Reports" location hint
 *  • Download PDF  (re-triggers octet-stream download — bypasses Android preview)
 *  • Open PDF      (opens application/pdf URL in a new tab for preview)
 *  • Share         (Web Share API; hidden when unavailable)
 *  • × dismiss
 */
import React from 'react';
import { CheckCircle2, Download, ExternalLink, Share2, X, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { type PdfDownloadResult, formatFileSize } from '@/lib/pdfUtils';

interface Props {
  result: PdfDownloadResult | null;
  onShare?: () => void;
  onDismiss: () => void;
}

const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const PdfResultBar: React.FC<Props> = ({ result, onShare, onDismiss }) => {
  if (!result) return null;

  const handleOpen = () => {
    // Open PDF blob URL in a new tab — uses the browser's built-in PDF viewer
    const a = document.createElement('a');
    a.href   = result.url;
    a.target = '_blank';
    a.rel    = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => document.body.removeChild(a), 300);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-green-200 bg-green-50 p-3 shadow-sm dark:border-green-900 dark:bg-green-950/30"
    >
      {/* Top row: success icon + file info */}
      <div className="flex min-w-0 items-start gap-2">
        <CheckCircle2
          className="mt-0.5 h-5 w-5 shrink-0 text-green-600 dark:text-green-400"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{result.filename}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span>{formatFileSize(result.sizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-1">
              <FolderOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
              Downloads / ILAKIZA Reports
            </span>
          </div>
        </div>
        {/* Dismiss */}
        <Button
          size="sm"
          variant="ghost"
          className="h-7 w-7 shrink-0 p-0 text-muted-foreground hover:text-foreground"
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {/* Bottom row: action buttons */}
      <div className="mt-2 flex flex-wrap gap-2 pl-7">
        {/* Download PDF — octet-stream, bypasses Android PDF preview */}
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 border-green-300 text-xs text-green-800 hover:bg-green-100 dark:border-green-800 dark:text-green-300 dark:hover:bg-green-900/40"
          onClick={result.downloadAgain}
          aria-label="Download PDF to device"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download PDF
        </Button>

        {/* Open PDF — view URL in browser tab */}
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-xs"
          onClick={handleOpen}
          aria-label="Open PDF in browser"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          Open PDF
        </Button>

        {/* Share — only shown when Web Share API is available (Android / iOS) */}
        {canShare && onShare && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={onShare}
            aria-label="Share PDF"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            Share PDF
          </Button>
        )}
      </div>
    </div>
  );
};

export default PdfResultBar;
