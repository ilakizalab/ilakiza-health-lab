/**
 * SignatureImage — renders a signature with full background removed.
 * Processes via Canvas API (fetch → data-URL → pixel analysis) so there
 * is never a flash of the raw image with its paper background.
 */
import { useEffect, useState } from 'react';
import { removeSignatureBackground } from '@/lib/removeSignatureBackground';

interface SignatureImageProps {
  src: string;
  style?: React.CSSProperties;
  className?: string;
  alt?: string;
}

export function SignatureImage({ src, style, className, alt = 'Technician Signature' }: SignatureImageProps) {
  const [processedSrc, setProcessedSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setProcessedSrc(null);
    removeSignatureBackground(src).then((url) => {
      if (!cancelled) setProcessedSrc(url);
    });
    return () => { cancelled = true; };
  }, [src]);

  // Hold space while processing — prevents layout shift
  if (!processedSrc) {
    return (
      <div
        style={{ ...style, background: 'transparent' }}
        className={className}
      />
    );
  }

  return (
    <img
      src={processedSrc}
      alt={alt}
      style={{ ...style, background: 'transparent' }}
      className={className}
    />
  );
}
