/**
 * pdfDownload — reliable PDF save + Open/Share across all browsers and Android WebView.
 *
 * Browser / platform behaviour matrix:
 *  ┌────────────────────────────┬────────────────────────────────────────────────────┐
 *  │ Environment                │ Strategy                                           │
 *  ├────────────────────────────┼────────────────────────────────────────────────────┤
 *  │ Android WebView + Bridge   │ AndroidBridge.downloadFile() → native DownloadMgr  │
 *  │                            │   saves to Downloads/ILAKIZA_HEALTH_LAB/           │
 *  │ Chrome/Edge Android        │ <a download> click → goes straight to Downloads    │
 *  │ Chrome/Edge desktop        │ <a download> click → goes straight to Downloads    │
 *  │ Safari iOS/iPadOS          │ Web Share API (files) → Save to Files / AirDrop    │
 *  │                            │   fallback: window.open (viewer has share button)  │
 *  │ Firefox Android            │ window.open → built-in PDF viewer with ↓ button   │
 *  │                            │   (anchor+download attr is silently ignored)       │
 *  │ Firefox Desktop            │ <a download> click → goes straight to Downloads    │
 *  │ Safari Desktop             │ <a download> click → goes straight to Downloads    │
 *  └────────────────────────────┴────────────────────────────────────────────────────┘
 *
 * AndroidBridge (injected by the native Android host via addJavascriptInterface):
 *   window.AndroidBridge.downloadFile(base64: string, filename: string, mimeType: string): void
 *   window.AndroidBridge.openFile(filePath: string): void
 *   window.AndroidBridge.shareFile(filePath: string, mimeType: string): void
 *
 * Android app must also call back into the page after save:
 *   window.onAndroidDownloadComplete(filePath: string, filename: string)
 *   window.onAndroidDownloadError(message: string)
 *
 * PdfHandle.downloadMethod:
 *   'android' — handed to Android native DownloadManager; banner says "Saved to Downloads/ILAKIZA_HEALTH_LAB/"
 *   'saved'   — file sent to Downloads folder via anchor click
 *   'opened'  — PDF opened in browser tab; banner tells user to tap ↓ to save
 *
 * Caller must call handle.revoke() when the banner is dismissed.
 */

import type jsPDF from 'jspdf';

// ── Android Bridge interface ──────────────────────────────────────────────────

/**
 * Interface injected by the Android host app via WebView.addJavascriptInterface.
 * The web layer calls these methods; the native layer executes them.
 */
interface AndroidBridge {
  /**
   * Hand the PDF to the native DownloadManager.
   * @param base64   Base-64 encoded PDF bytes (no data-URI prefix).
   * @param filename Suggested filename, e.g. "Report_2024.pdf".
   * @param mimeType Always "application/pdf".
   */
  downloadFile(base64: string, filename: string, mimeType: string): void;

  /**
   * Open a previously saved file using the device's default PDF viewer.
   * @param filePath Absolute path returned by onAndroidDownloadComplete.
   */
  openFile(filePath: string): void;

  /**
   * Share a previously saved file via the Android share sheet.
   * @param filePath  Absolute path returned by onAndroidDownloadComplete.
   * @param mimeType  "application/pdf"
   */
  shareFile(filePath: string, mimeType: string): void;
}

declare global {
  interface Window {
    AndroidBridge?: AndroidBridge;
    onAndroidDownloadComplete?: (filePath: string, filename: string) => void;
    onAndroidDownloadError?: (message: string) => void;
  }
}

// ── Download-method enum ──────────────────────────────────────────────────────

/** How the PDF was delivered to the user. Drives the success-banner copy. */
export type PdfDownloadMethod = 'android' | 'saved' | 'opened';

// ── PdfHandle ─────────────────────────────────────────────────────────────────

export interface PdfHandle {
  /** The suggested filename that was passed to the browser / Android. */
  filename: string;
  /** Human-readable file size, e.g. "248 KB". */
  size: string;
  /** Persistent blob URL — open in a new tab or pass to navigator.share. */
  blobUrl: string;
  /** Whether the Web Share API with file support is available (non-Android). */
  canShare: boolean;
  /**
   * 'android' → saved via Android DownloadManager to Downloads/ILAKIZA_HEALTH_LAB/.
   * 'saved'   → anchor-download worked (Chrome/Edge/Firefox desktop/Safari desktop).
   * 'opened'  → file was opened in a new tab instead (Firefox Android, iOS fallback).
   */
  downloadMethod: PdfDownloadMethod;
  /**
   * Absolute file path on the Android device, populated once the native host
   * calls window.onAndroidDownloadComplete.  Undefined for non-Android paths.
   */
  androidFilePath?: string;
  /** Open the PDF — uses native viewer on Android, new browser tab elsewhere. */
  open: () => void;
  /** Share the PDF — uses Android share sheet on Android, Web Share API elsewhere. */
  share: () => Promise<void>;
  /** Revoke the blob URL to free memory. Call when the banner is dismissed. */
  revoke: () => void;
}

// ── Environment detection ─────────────────────────────────────────────────────

interface EnvInfo {
  /** Running inside an Android WebView that has AndroidBridge injected. */
  isAndroidWebView: boolean;
  /** Firefox running on Android (anchor+download is silently ignored). */
  isFirefoxAndroid: boolean;
  /** Any browser on iOS / iPadOS (anchor+download unreliable; Share API preferred). */
  isIOS: boolean;
}

function getEnvInfo(): EnvInfo {
  if (typeof navigator === 'undefined') {
    return { isAndroidWebView: false, isFirefoxAndroid: false, isIOS: false };
  }
  const ua = navigator.userAgent;
  const isAndroid = /Android/i.test(ua);
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

  // WebView is identified by the presence of the injected bridge object
  const isAndroidWebView = isAndroid && typeof window !== 'undefined' && !!window.AndroidBridge;

  return { isAndroidWebView, isFirefoxAndroid: isFirefox && isAndroid, isIOS };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtBytes(n: number): string {
  if (n < 1024)         return `${n} B`;
  if (n < 1024 * 1024)  return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function anchorDownload(blobUrl: string, filename: string): void {
  const a    = document.createElement('a');
  a.href     = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/** Convert ArrayBuffer to Base64 string without exceeding call-stack limits. */
function bufferToBase64(buf: ArrayBuffer): string {
  const bytes  = new Uint8Array(buf);
  const CHUNK  = 8192;
  let binary   = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

// ── Android native download ───────────────────────────────────────────────────

/**
 * Hand the PDF buffer to the Android DownloadManager via the injected bridge.
 * Registers one-shot window callbacks that the native side fires after save.
 * Returns a Promise that resolves with the saved file path, or rejects on error.
 */
function androidDownload(buf: ArrayBuffer, filename: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    // One-shot callbacks removed after first invocation
    window.onAndroidDownloadComplete = (filePath: string) => {
      delete window.onAndroidDownloadComplete;
      delete window.onAndroidDownloadError;
      resolve(filePath);
    };
    window.onAndroidDownloadError = (message: string) => {
      delete window.onAndroidDownloadComplete;
      delete window.onAndroidDownloadError;
      reject(new Error(message));
    };

    try {
      const base64 = bufferToBase64(buf);
      window.AndroidBridge!.downloadFile(base64, filename, 'application/pdf');
    } catch (err) {
      delete window.onAndroidDownloadComplete;
      delete window.onAndroidDownloadError;
      reject(err);
    }
  });
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Download a jsPDF document and return a PdfHandle for Open / Share.
 * @throws {Error} if the document output is empty.
 */
export function savePdf(doc: jsPDF, filename: string): PdfHandle {
  const buffer = doc.output('arraybuffer');
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('PDF generation produced an empty document. No file was saved.');
  }
  return savePdfFromBuffer(buffer, filename);
}

/**
 * Download from a raw ArrayBuffer / Uint8Array (e.g. buildSummaryPDF output).
 * @throws {Error} if the buffer is empty.
 */
export function savePdfFromBuffer(
  buffer: ArrayBuffer | Uint8Array,
  filename: string,
): PdfHandle {
  // Normalise to a plain ArrayBuffer (avoids SharedArrayBuffer TS error)
  const buf: ArrayBuffer =
    buffer instanceof Uint8Array
      ? buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
      : (buffer as ArrayBuffer);

  if (!buf || buf.byteLength === 0) {
    throw new Error('PDF generation produced an empty document. No file was saved.');
  }

  const blob    = new Blob([buf], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);
  // NOTE: blob URL is NOT revoked immediately — kept alive for Open / Share.

  const { isAndroidWebView, isFirefoxAndroid, isIOS } = getEnvInfo();

  const canShare =
    !isAndroidWebView &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';

  let downloadMethod: PdfDownloadMethod;

  // Mutable — populated asynchronously by the Android callback
  let androidFilePath: string | undefined;

  if (isAndroidWebView) {
    // ── Android WebView path ──
    // Kick off the native download asynchronously; the handle is returned
    // immediately so the UI can show a "saving…" state.  The caller listens
    // to handle.androidFilePath being set once the native callback fires.
    downloadMethod = 'android';
    androidDownload(buf, filename)
      .then((filePath) => { handle.androidFilePath = filePath; })
      .catch(() => { /* errors surfaced in onAndroidDownloadError */ });
  } else if (isFirefoxAndroid) {
    // Firefox Android silently ignores <a download> on blob URLs.
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    downloadMethod = 'opened';
  } else if (isIOS) {
    // iOS Safari / Chrome iOS: try Web Share (files) first.
    const file = new File([blob], filename, { type: 'application/pdf' });
    if (canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ title: filename.replace(/\.pdf$/i, ''), files: [file] })
        .catch(() => { /* user dismissed */ });
      downloadMethod = 'saved';
    } else {
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      downloadMethod = 'opened';
    }
  } else {
    // Chrome / Edge / Firefox desktop / Safari desktop
    anchorDownload(blobUrl, filename);
    downloadMethod = 'saved';
  }

  const handle: PdfHandle = {
    filename,
    size: fmtBytes(blob.size),
    blobUrl,
    canShare,
    downloadMethod,
    get androidFilePath() { return androidFilePath; },
    set androidFilePath(v) { androidFilePath = v; },

    open() {
      if (isAndroidWebView && window.AndroidBridge && androidFilePath) {
        window.AndroidBridge.openFile(androidFilePath);
      } else {
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
      }
    },

    async share() {
      if (isAndroidWebView && window.AndroidBridge && androidFilePath) {
        window.AndroidBridge.shareFile(androidFilePath, 'application/pdf');
        return;
      }
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: filename.replace(/\.pdf$/i, ''), files: [file] });
      } else {
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
      }
    },

    revoke() {
      URL.revokeObjectURL(blobUrl);
    },
  };

  return handle;
}
