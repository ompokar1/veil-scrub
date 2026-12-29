import type { NormalizedBox, RawDetection, RedactionSegment } from '../types';

export function computeIoU(a: NormalizedBox, b: NormalizedBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);

  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const intersection = interW * interH;
  if (intersection === 0) return 0;

  const union = a.w * a.h + b.w * b.h - intersection;
  return union > 0 ? intersection / union : 0;
}

export function expandBox(box: NormalizedBox, padX = 0.008, padY = 0.01): NormalizedBox {
  const x = Math.max(0, box.x - padX);
  const y = Math.max(0, box.y - padY);
  const right = Math.min(1, box.x + box.w + padX);
  const bottom = Math.min(1, box.y + box.h + padY);
  return { x, y, w: Math.max(0.01, right - x), h: Math.max(0.01, bottom - y) };
}

export function mergeBoxes(a: NormalizedBox, b: NormalizedBox): NormalizedBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.w, b.x + b.w);
  const bottom = Math.max(a.y + a.h, b.y + b.h);
  return { x, y, w: right - x, h: bottom - y };
}

/**
 * Merges frame-level detections into smooth, flicker-free timeline segments
 * using category matching + IoU spatial proximity + temporal gap bridging.
 */
export function mergeDetectionsIntoSegments(
  detections: RawDetection[],
  options: {
    sampleIntervalMs: number;
    maxGapMs?: number;
    iouThreshold?: number;
    padX?: number;
    padY?: number;
  }
): RedactionSegment[] {
  const {
    sampleIntervalMs,
    maxGapMs = sampleIntervalMs * 2.2,
    iouThreshold = 0.25,
    padX = 0.006,
    padY = 0.008,
  } = options;

  const sorted = [...detections].sort((a, b) => a.timestampMs - b.timestampMs);
  const active: Array<{
    seg: RedactionSegment;
    lastSeenMs: number;
  }> = [];

  let counter = 1;

  for (const det of sorted) {
    const padded = expandBox(det.box, padX, padY);
    let bestMatch: (typeof active)[number] | null = null;
    let bestScore = -1;

    for (const track of active) {
      if (track.seg.category !== det.category) continue;
      if (det.timestampMs - track.lastSeenMs > maxGapMs) continue;

      const iou = computeIoU(track.seg.box, padded);
      const sameFingerprint = track.seg.fingerprint === det.fingerprint;
      if (iou >= iouThreshold || (sameFingerprint && iou >= 0.08)) {
        const score = iou + (sameFingerprint ? 0.35 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestMatch = track;
        }
      }
    }

    if (bestMatch) {
      bestMatch.seg.box = mergeBoxes(bestMatch.seg.box, padded);
      bestMatch.seg.endMs = Math.max(bestMatch.seg.endMs, det.timestampMs + sampleIntervalMs);
      bestMatch.seg.confidence = Math.max(bestMatch.seg.confidence, det.confidence);
      bestMatch.lastSeenMs = det.timestampMs;
      if (!bestMatch.seg.keyframes) bestMatch.seg.keyframes = [];
      bestMatch.seg.keyframes.push({ timestampMs: det.timestampMs, box: padded });
    } else {
      const seg: RedactionSegment = {
        id: `seg_${Date.now().toString(36)}_${counter++}`,
        category: det.category,
        label: det.label,
        maskedText: det.maskedText,
        fingerprint: det.fingerprint,
        confidence: det.confidence,
        box: padded,
        keyframes: [{ timestampMs: det.timestampMs, box: padded }],
        startMs: Math.max(0, det.timestampMs - sampleIntervalMs * 0.25),
        endMs: det.timestampMs + sampleIntervalMs,
        enabled: true,
      };
      active.push({ seg, lastSeenMs: det.timestampMs });
    }
  }

  return active
    .map((item) => item.seg)
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * Clamps segment end times to the video's duration.
 */
export function clampSegmentsToDuration(
  segments: RedactionSegment[],
  durationMs: number
): RedactionSegment[] {
  return segments.map((seg) => ({
    ...seg,
    startMs: Math.max(0, Math.min(seg.startMs, durationMs)),
    endMs: Math.max(Math.min(seg.endMs, durationMs), Math.min(seg.startMs + 250, durationMs)),
  }));
}

/**
 * Returns interpolated or bounding box for a segment at a given timestamp.
 * Uses the union box by default for zero leak risk across OCR jitter.
 */
export function getActiveBoxAtTime(
  seg: RedactionSegment,
  timeMs: number
): NormalizedBox | null {
  if (!seg.enabled) return null;
  if (timeMs < seg.startMs || timeMs > seg.endMs) return null;
  return seg.box;
}
