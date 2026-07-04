/**
 * PdfProgressModal — lightweight overlay shown while a PDF is being generated.
 *
 * Usage:
 *   const [pdfProgress, setPdfProgress] = useState<ProgressUpdate | null>(null);
 *
 *   // while generating:
 *   reporter.next();  // updates setPdfProgress internally
 *
 *   <PdfProgressModal progress={pdfProgress} />
 */
import React from 'react';
import type { ProgressUpdate } from '@/lib/pdfUtils';

interface Props {
  /** null = hidden; non-null = visible */
  progress: ProgressUpdate | null;
  /** Optional title shown above the progress bar */
  title?: string;
}

const PdfProgressModal: React.FC<Props> = ({ progress, title = 'Generating PDF…' }) => {
  if (!progress) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
    >
      <div className="bg-card border border-border rounded-2xl shadow-2xl px-8 py-7 w-full max-w-xs mx-4 flex flex-col items-center gap-4">
        {/* Spinner */}
        <svg
          className="animate-spin h-8 w-8 text-primary"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
        </svg>

        <p className="text-sm font-semibold text-foreground text-center">{title}</p>

        {/* Progress bar */}
        <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden" aria-hidden="true">
          <div
            className="bg-primary h-2.5 rounded-full transition-all duration-200"
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        {/* Step label */}
        <p className="text-xs text-muted-foreground text-center leading-snug min-h-[2.5em]">
          {progress.label}
        </p>

        <p className="text-xs text-muted-foreground font-medium">{progress.percent}%</p>
      </div>
    </div>
  );
};

export default PdfProgressModal;
