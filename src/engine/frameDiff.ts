/**
 * Lightweight perceptual frame-diff deduplicator.
 * Computes mean absolute luminance difference (0..255) on a downsampled 64x36 grayscale grid
 * so static screen-recording frames skip redundant OCR passes.
 */
export const DIFF_WIDTH = 64;
export const DIFF_HEIGHT = 36;

export function toGrayscaleSignature(rgba: Uint8ClampedArray): Uint8Array {
  const pixelCount = rgba.length / 4;
  const sig = new Uint8Array(pixelCount);
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    // Rec. 709 luma approximation
    sig[p] = (rgba[i] * 54 + rgba[i + 1] * 183 + rgba[i + 2] * 19) >> 8;
  }
  return sig;
}

export function frameDiffScore(prev: Uint8Array | null, next: Uint8Array): number {
  if (!prev || prev.length !== next.length) return 255;
  let total = 0;
  for (let i = 0; i < next.length; i++) {
    total += Math.abs(next[i] - prev[i]);
  }
  return total / next.length;
}
