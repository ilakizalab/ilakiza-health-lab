/**
 * pdfUtils.ts — Shared PDF performance utilities
 *
 * Features:
 *  1. compressLogoImage()   — resize + JPEG-compress logo via canvas before addImage()
 *  2. logoCache             — module-level Map so the same URL is never fetched twice
 *  3. reportCache           — session cache keyed by report params (ArrayBuffer, 5 min TTL)
 *  4. yieldToUI()           — micro-yield so React can repaint between heavy loops
 *  5. ProgressReporter      — lightweight class to emit step updates to a callback
 *  6. triggerPdfDownload()  — Android-safe download: Blob + anchor click, returns {url, filename}
 *  7. sharePdf()            — Web Share API (Android Chrome 75+); falls back to triggerPdfDownload
 */

// ── Logo cache ────────────────────────────────────────────────────────────────

/** Module-level map: URL → compressed base-64 data URL */
const _logoCache = new Map<string, string | null>();

/**
 * Fetch a remote image, draw it onto an offscreen canvas at `maxPx` resolution,
 * encode as JPEG at `quality`, and return a data URL.
 *
 * Results are cached indefinitely for the browser session — subsequent calls
 * with the same URL return instantly from memory.
 *
 * @param url    Remote image URL
 * @param maxPx  Max dimension (width or height) of the compressed output (default 120 px)
 * @param quality JPEG quality 0–1 (default 0.7)
 */
export async function compressLogoImage(
  url: string,
  maxPx = 120,
  quality = 0.7,
): Promise<string | null> {
  if (_logoCache.has(url)) return _logoCache.get(url) ?? null;

  try {
    // Fetch the image as a blob
    const res  = await fetch(url, { cache: 'force-cache' });
    const blob = await res.blob();
    const bitmapUrl = URL.createObjectURL(blob);

    // Load into an HTMLImageElement
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload  = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });
    URL.revokeObjectURL(bitmapUrl);

    // Compute scaled dimensions
    const ratio = Math.min(maxPx / img.naturalWidth, maxPx / img.naturalHeight, 1);
    const w = Math.round(img.naturalWidth  * ratio);
    const h = Math.round(img.naturalHeight * ratio);

    // Draw to canvas
    const canvas = document.createElement('canvas');
    canvas.width  = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D context');
    ctx.drawImage(img, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    _logoCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    _logoCache.set(url, null);
    return null;
  }
}

// ── Report cache ──────────────────────────────────────────────────────────────

/**
 * Session-scoped report cache.
 * Key = arbitrary string (e.g. "reports:2026-06-01:2026-06-30:branch123")
 * Value = Uint8Array PDF bytes
 * TTL = 5 minutes (stale entries are evicted on next read or write)
 */
interface CacheEntry {
  bytes: ArrayBuffer;
  expiry: number;
}

const TTL_MS = 5 * 60 * 1000;
const _reportCache = new Map<string, CacheEntry>();

/** Store a generated PDF in the report cache. */
export function cacheReport(key: string, bytes: ArrayBuffer): void {
  const now = Date.now();
  for (const [k, v] of _reportCache) {
    if (v.expiry <= now) _reportCache.delete(k);
  }
  _reportCache.set(key, { bytes, expiry: now + TTL_MS });
}

/**
 * Retrieve a cached PDF.
 * Returns `null` if the key is absent or the entry has expired.
 */
export function getCachedReport(key: string): ArrayBuffer | null {
  const entry = _reportCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) { _reportCache.delete(key); return null; }
  return entry.bytes;
}

/** Invalidate a specific cache entry (e.g. after data mutation). */
export function invalidateCachedReport(key: string): void {
  _reportCache.delete(key);
}

// ── UI yield helper ───────────────────────────────────────────────────────────

/**
 * Yield control to the browser event loop so React can repaint a progress bar.
 * Call inside tight loops every N iterations.
 */
export function yieldToUI(): Promise<void> {
  return new Promise<void>(resolve => setTimeout(resolve, 0));
}

// ── Progress reporter ─────────────────────────────────────────────────────────

export interface ProgressUpdate {
  /** Human-readable step label, e.g. "Building table rows…" */
  label: string;
  /** 0–100 */
  percent: number;
}

export type ProgressCallback = (update: ProgressUpdate) => void;

export class ProgressReporter {
  private cb: ProgressCallback;
  private steps: string[];
  private currentStep = 0;

  constructor(steps: string[], cb: ProgressCallback) {
    this.steps = steps;
    this.cb = cb;
    // Emit the first step immediately
    if (steps.length > 0) this.advance(0);
  }

  /** Move to the next step and emit a progress update. */
  next(): void {
    this.currentStep = Math.min(this.currentStep + 1, this.steps.length - 1);
    this.advance(this.currentStep);
  }

  private advance(step: number): void {
    this.cb({
      label:   this.steps[step],
      percent: this.steps.length <= 1
        ? 50
        : Math.round((step / (this.steps.length - 1)) * 100),
    });
  }

  /** Force emit a specific percent with a custom label. */
  emit(label: string, percent: number): void {
    this.cb({ label, percent });
  }
}

/**
 * Open a PDF in a new browser tab so the user can print from the PDF viewer.
 *
 * WHY NOT window.print():
 *  - Android Chrome and Samsung Internet do not support window.print() — the call
 *    is silently ignored, leaving any "loading" state permanently stuck.
 *  - Opening the PDF blob URL in a new tab invokes Chrome's built-in PDF viewer,
 *    where the user can tap Share → Print (or the ⋮ menu on Android).
 *
 * @returns 'opened' if the tab was created, 'blocked' if the popup was blocked.
 */
export function openPdfForPrint(buf: ArrayBuffer, _filename: string): 'opened' | 'blocked' {
  const blob = new Blob([buf], { type: 'application/pdf' });
  const url  = URL.createObjectURL(blob);

  // window.open is more reliable than anchor-click for new-tab opening on Android
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (win) {
    win.focus();
    // Revoke after 120 s — long enough for the PDF viewer to fully load
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return 'opened';
  }

  // Popup was blocked — clean up immediately
  URL.revokeObjectURL(url);
  return 'blocked';
}

/**
 * Yields after every `chunkSize` rows so the browser can repaint.
 * Calls `renderRow(row, index)` for each row.
 * Reports progress from `startPct` to `endPct` via `onProgress`.
 */
export async function renderRowsAsync<T>(
  rows: T[],
  renderRow: (row: T, index: number) => void,
  options?: {
    chunkSize?: number;
    onProgress?: (pct: number) => void;
    startPct?: number;
    endPct?: number;
  },
): Promise<void> {
  const chunkSize = options?.chunkSize ?? 50;
  const startPct  = options?.startPct  ?? 0;
  const endPct    = options?.endPct    ?? 100;
  const range     = endPct - startPct;

  for (let i = 0; i < rows.length; i++) {
    renderRow(rows[i], i);
    if ((i + 1) % chunkSize === 0) {
      options?.onProgress?.(startPct + Math.round(((i + 1) / rows.length) * range));
      await yieldToUI();
    }
  }
  options?.onProgress?.(endPct);
}

// ── Android-safe PDF download & share ────────────────────────────────────────

export interface PdfDownloadResult {
  /**
   * Object URL with MIME type `application/pdf` — use this for Open-in-tab and
   * Web Share API. Stays alive for 30 s then auto-revokes.
   */
  url: string;
  filename: string;
  /** Raw byte count of the PDF — use formatFileSize() to display it. */
  sizeBytes: number;
  /** Re-trigger the file-system download without regenerating the PDF. */
  downloadAgain: () => void;
  revoke: () => void;
}

/** Format a byte count as a human-readable string, e.g. "124 KB" or "2.1 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Force-download a PDF on Android Chrome, Samsung Internet, and all desktop browsers.
 *
 * WHY TWO BLOBS:
 *  - Android Chrome intercepts `application/pdf` blob URLs and shows its built-in
 *    PDF viewer instead of invoking the Download Manager.
 *  - Using `application/octet-stream` for the download anchor bypasses the PDF
 *    viewer and goes straight to the system download manager (Downloads folder).
 *  - A separate `application/pdf` blob URL is kept for Open-in-tab and Share,
 *    where the PDF viewer is exactly what we want.
 *
 * Returns a `PdfDownloadResult` so the caller can surface Open / Share / Re-download.
 */
export function triggerPdfDownload(buf: ArrayBuffer, filename: string): PdfDownloadResult {
  // ── View URL (application/pdf) — for Open + Share ────────────────────────
  const viewBlob = new Blob([buf], { type: 'application/pdf' });
  const viewUrl  = URL.createObjectURL(viewBlob);

  // ── Download helper (application/octet-stream) — forces Download Manager ─
  const doDownload = () => {
    const dlBlob = new Blob([buf], { type: 'application/octet-stream' });
    const dlUrl  = URL.createObjectURL(dlBlob);
    const a = document.createElement('a');
    a.href     = dlUrl;
    a.download = filename;
    a.rel      = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    // Remove anchor after propagation; revoke download blob quickly
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(dlUrl);
    }, 500);
  };

  // Trigger immediately
  doDownload();

  // Revoke view URL after 60 s — long enough for Open/Share to finish
  const revoke = () => URL.revokeObjectURL(viewUrl);
  setTimeout(revoke, 60_000);

  return {
    url:           viewUrl,
    filename,
    sizeBytes:     buf.byteLength,
    downloadAgain: doDownload,
    revoke,
  };
}

/**
 * Share a PDF using the Web Share API (Android Chrome 75+, iOS Safari 15+).
 * Falls back to `triggerPdfDownload` if the API is unavailable or the share is
 * cancelled/fails.
 *
 * @returns `true` if the share sheet was shown, `false` if fallback was used.
 */
export async function sharePdf(buf: ArrayBuffer, filename: string): Promise<boolean> {
  if (typeof navigator.share === 'function') {
    try {
      const file = new File([buf], filename, { type: 'application/pdf' });
      // canShare is available in modern browsers; check before sharing files
      const canShare = typeof navigator.canShare === 'function'
        ? navigator.canShare({ files: [file] })
        : true;
      if (canShare) {
        await navigator.share({ files: [file], title: filename });
        return true;
      }
    } catch (err) {
      // AbortError = user dismissed — not a failure
      if (err instanceof Error && err.name !== 'AbortError') {
        console.warn('Web Share API failed, falling back to download:', err);
      } else {
        return true; // User cancelled — don't also trigger download
      }
    }
  }
  triggerPdfDownload(buf, filename);
  return false;
}
