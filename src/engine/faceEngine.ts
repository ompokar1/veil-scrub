import type { RawDetection, RedactionSegment, VideoMeta } from '../types';
import { DIFF_HEIGHT, DIFF_WIDTH, frameDiffScore, toGrayscaleSignature } from './frameDiff';
import { clampSegmentsToDuration, mergeDetectionsIntoSegments } from './tracker';

export interface FaceScanProgress {
  phase: 'init' | 'scanning' | 'done' | 'cancelled';
  progress: number;
  facesFound: number;
  framesSkipped: number;
  message: string;
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - timeSec) < 0.01) {
      resolve();
      return;
    }
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to seek video frame for face detection.'));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = timeSec;
  });
}

function loadDetachedVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.src = url;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('Could not decode video for face detection.'));
  });
}

/**
 * Runs MediaPipe BlazeFace detection locally in the browser across sampled frames
 * with frame-diff deduplication and IoU track smoothing.
 */
export async function scanVideoForFaces(
  meta: VideoMeta,
  options: {
    fps: number;
    diffThreshold: number;
    paddingPx: number;
    minConfidence?: number;
  },
  onProgress: (p: FaceScanProgress) => void,
  signal: AbortSignal
): Promise<{ segments: RedactionSegment[]; facesDetected: number }> {
  const { fps, diffThreshold, paddingPx, minConfidence = 0.55 } = options;
  const sampleIntervalMs = Math.round(1000 / Math.max(0.5, fps));

  onProgress({
    phase: 'init',
    progress: 0.05,
    facesFound: 0,
    framesSkipped: 0,
    message: 'Loading MediaPipe BlazeFace model…',
  });

  // Dynamic import keeps initial bundle tiny for users who only run OCR
  const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');

  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm'
  );

  const detector = await FaceDetector.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
      delegate: 'GPU',
    },
    runningMode: 'IMAGE',
    minDetectionConfidence: minConfidence,
  });

  const video = await loadDetachedVideo(meta.url);
  const maxWidth = 960;
  const scale = Math.min(1, maxWidth / Math.max(1, meta.width));
  const frameW = Math.max(320, Math.round(meta.width * scale));
  const frameH = Math.max(180, Math.round(meta.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = frameW;
  canvas.height = frameH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = DIFF_WIDTH;
  diffCanvas.height = DIFF_HEIGHT;
  const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true })!;

  const rawDetections: RawDetection[] = [];
  let prevSig: Uint8Array | null = null;
  let lastHits: RawDetection[] = [];
  let framesSkipped = 0;

  try {
    for (let t = 0; t <= meta.durationMs; t += sampleIntervalMs) {
      if (signal.aborted) {
        onProgress({
          phase: 'cancelled',
          progress: t / Math.max(1, meta.durationMs),
          facesFound: rawDetections.length,
          framesSkipped,
          message: 'Face scan cancelled',
        });
        throw new DOMException('Face scan cancelled', 'AbortError');
      }

      await seekVideo(video, Math.min(t / 1000, Math.max(0, meta.durationMs / 1000 - 0.05)));

      diffCtx.drawImage(video, 0, 0, DIFF_WIDTH, DIFF_HEIGHT);
      const sig = toGrayscaleSignature(diffCtx.getImageData(0, 0, DIFF_WIDTH, DIFF_HEIGHT).data);
      const diff = frameDiffScore(prevSig, sig);

      if (prevSig && diff < diffThreshold) {
        framesSkipped++;
        for (const prev of lastHits) {
          rawDetections.push({ ...prev, timestampMs: t });
        }
      } else {
        prevSig = sig;
        ctx.drawImage(video, 0, 0, frameW, frameH);
        const result = detector.detect(canvas);
        const hits: RawDetection[] = [];

        for (const det of result.detections ?? []) {
          const bb = det.boundingBox;
          if (!bb) continue;
          const conf = det.categories?.[0]?.score ?? 0.85;
          // Expand slightly around forehead and chin for full privacy coverage
          const padW = bb.width * 0.14;
          const padH = bb.height * 0.2;
          const x = Math.max(0, (bb.originX - padW) / frameW);
          const y = Math.max(0, (bb.originY - padH) / frameH);
          const w = Math.min(1 - x, (bb.width + padW * 2) / frameW);
          const h = Math.min(1 - y, (bb.height + padH * 2) / frameH);

          hits.push({
            category: 'face',
            label: 'Face',
            maskedText: `Confidence ${Math.round(conf * 100)}%`,
            fingerprint: `face_${Math.round((x + w / 2) * 10)}_${Math.round((y + h / 2) * 10)}`,
            confidence: conf,
            box: { x, y, w, h },
            timestampMs: t,
          });
        }

        lastHits = hits;
        rawDetections.push(...hits);
      }

      onProgress({
        phase: 'scanning',
        progress: 0.1 + 0.86 * Math.min(1, t / Math.max(1, meta.durationMs)),
        facesFound: rawDetections.length,
        framesSkipped,
        message: `Scanning faces (${framesSkipped} skipped by diff)`,
      });
    }
  } finally {
    detector.close();
    video.src = '';
  }

  const merged = clampSegmentsToDuration(
    mergeDetectionsIntoSegments(rawDetections, {
      sampleIntervalMs,
      iouThreshold: 0.18,
      padX: paddingPx / Math.max(320, meta.width),
      padY: paddingPx / Math.max(240, meta.height),
    }),
    meta.durationMs
  );

  onProgress({
    phase: 'done',
    progress: 1,
    facesFound: merged.length,
    framesSkipped,
    message: `Detected ${merged.length} face track${merged.length === 1 ? '' : 's'}`,
  });

  return { segments: merged, facesDetected: merged.length };
}
