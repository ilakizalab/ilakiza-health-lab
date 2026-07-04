/**
 * removeSignatureBackground
 *
 * Removes ALL background from a camera-captured signature image:
 * white paper, grey shadows, dark camera edges, artifacts — keeping
 * only the blue ink strokes on a fully transparent background.
 *
 * Strategy:
 *  1. Fetch image as data-URL (avoids canvas CORS taint entirely).
 *  2. For each pixel, decide: is it blue ink, or background/shadow?
 *     - Blue ink: HSV saturation > 0.10 AND blue channel dominant (b > r*1.12)
 *       → keep fully opaque, boost saturation × 2.2, deepen × 0.70
 *     - Everything else (white, grey, shadow, edge artifacts)
 *       → transparent (light areas instantly; dark shadows faded out)
 */

/** Fetch any URL and return a data-URL string, bypassing canvas CORS taint. */
async function toDataURL(url: string): Promise<string> {
  const res  = await fetch(url);
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function removeSignatureBackground(src: string): Promise<string> {
  // Step 1 – Fetch → data-URL so canvas is never cross-origin tainted
  let dataUrl = src;
  try {
    dataUrl = await toDataURL(src);
  } catch {
    // network error – fall through to best-effort canvas attempt
  }

  return new Promise((resolve) => {
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width  = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(src); return; }

        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imageData.data;

        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];

          const maxCh  = Math.max(r, g, b);
          const minCh  = Math.min(r, g, b);
          const hsvSat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;
          const lum    = (r + g + b) / 3;

          // Ink pixel: meaningfully blue (b dominant) + has colour saturation
          const isInk = hsvSat > 0.10 && b > r * 1.12 && b > g * 1.05 && lum < 210;

          if (isInk) {
            // Boost saturation and deepen so ink looks crisp and dark-blue
            const sat = 2.2;
            const dark = 0.70;
            d[i]     = Math.min(255, Math.max(0, Math.round((lum + (r - lum) * sat) * dark)));
            d[i + 1] = Math.min(255, Math.max(0, Math.round((lum + (g - lum) * sat) * dark)));
            d[i + 2] = Math.min(255, Math.max(0, Math.round((lum + (b - lum) * sat) * dark)));
            d[i + 3] = 255; // fully opaque
          } else {
            // Background / shadow / artifact → transparent
            // Light (paper, bright shadow) → instant transparent
            // Dark camera-edge shadows → fade based on how dark they are
            if (lum >= 100) {
              d[i + 3] = 0;
            } else {
              // Very dark non-blue area (deep shadow) — nearly transparent
              d[i + 3] = Math.round((lum / 100) * 40); // max 40/255 ≈ 16%
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(src);
      }
    };

    img.onerror = () => resolve(src);
    img.src = dataUrl;
  });
}
