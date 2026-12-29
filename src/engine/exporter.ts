import type {
  AudioRedactionSegment,
  NormalizedBox,
  RedactionSegment,
  RedactionStyle,
  ScanTelemetry,
  VideoMeta,
} from '../types';
import { getActiveBoxAtTime } from './tracker';

/**
 * Draws a single redacted region (blur, pixelate, or solid blackout) directly
 * from the source video element onto the destination canvas.
 */
export function applyRedactionMask(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  box: NormalizedBox,
  canvasW: number,
  canvasH: number,
  style: RedactionStyle,
  intensity = 16,
  tempCanvas?: HTMLCanvasElement
) {
  const rx = Math.max(0, Math.floor(box.x * canvasW));
  const ry = Math.max(0, Math.floor(box.y * canvasH));
  const rw = Math.min(canvasW - rx, Math.ceil(box.w * canvasW));
  const rh = Math.min(canvasH - ry, Math.ceil(box.h * canvasH));
  if (rw <= 1 || rh <= 1) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  if (style === 'blackout') {
    ctx.fillStyle = '#070809';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.restore();
    return;
  }

  if (style === 'pixelate') {
    const block = Math.max(6, Math.round(intensity * 0.9));
    const sw = Math.max(1, Math.floor(rw / block));
    const sh = Math.max(1, Math.floor(rh / block));
    const scratch = tempCanvas ?? document.createElement('canvas');
    scratch.width = sw;
    scratch.height = sh;
    const sctx = scratch.getContext('2d')!;
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(source, rx, ry, rw, rh, 0, 0, sw, sh);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scratch, 0, 0, sw, sh, rx, ry, rw, rh);
    ctx.imageSmoothingEnabled = true;
    ctx.restore();
    return;
  }

  // Blur style
  ctx.filter = `blur(${Math.max(4, intensity)}px)`;
  // Draw slightly expanded region so blur edges don't bleed dark pixels inward
  ctx.drawImage(source, 0, 0, canvasW, canvasH);
  ctx.filter = 'none';
  // Slight darkening veil over blurred region for unmistakable privacy coverage
  ctx.fillStyle = 'rgba(10, 11, 14, 0.22)';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.restore();
}

export interface ExportOptions {
  meta: VideoMeta;
  segments: RedactionSegment[];
  globalStyle: RedactionStyle;
  intensity: number;
  onProgress: (ratio: number, message: string) => void;
  signal: AbortSignal;
}

export interface ExportArtifact {
  blob: Blob;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  elapsedMs: number;
}

/**
 * Exports a redacted WebM video completely client-side using Canvas + MediaRecorder.
 * Preserves audio track when supported by the browser.
 */
export async function exportRedactedVideo(opts: ExportOptions): Promise<ExportArtifact> {
  const { meta, segments, globalStyle, intensity, onProgress, signal } = opts;
  const startedAt = performance.now();

  const video = document.createElement('video');
  video.src = meta.url;
  video.muted = false;
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Could not open video for export.'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = meta.width;
  canvas.height = meta.height;
  const ctx = canvas.getContext('2d')!;
  const tempCanvas = document.createElement('canvas');

  const canvasStream = canvas.captureStream(30);

  // Best-effort audio track preservation
  const videoWithCapture = video as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };
  try {
    const rawStream = videoWithCapture.captureStream?.() ?? videoWithCapture.mozCaptureStream?.();
    const audioTracks = rawStream?.getAudioTracks() ?? [];
    for (const track of audioTracks) {
      canvasStream.addTrack(track);
    }
  } catch {
    // Silent fallback when browser restricts captureStream on source element
  }

  const mimeCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';

  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: 4_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const renderFrame = () => {
    const tMs = video.currentTime * 1000;
    ctx.drawImage(video, 0, 0, meta.width, meta.height);
    for (const seg of segments) {
      const box = getActiveBoxAtTime(seg, tMs);
      if (!box) continue;
      applyRedactionMask(
        ctx,
        video,
        box,
        meta.width,
        meta.height,
        seg.style ?? globalStyle,
        intensity,
        tempCanvas
      );
    }
  };

  return new Promise<ExportArtifact>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      video.pause();
      video.src = '';
    };

    signal.addEventListener(
      'abort',
      () => {
        if (settled) return;
        settled = true;
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        cleanup();
        reject(new DOMException('Export cancelled', 'AbortError'));
      },
      { once: true }
    );

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const blob = new Blob(chunks, { type: mimeType });
      const baseName = meta.name.replace(/\.[^.]+$/, '');
      resolve({
        blob,
        url: URL.createObjectURL(blob),
        filename: `${baseName}-redacted.webm`,
        mimeType,
        sizeBytes: blob.size,
        elapsedMs: Math.round(performance.now() - startedAt),
      });
    };

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('MediaRecorder failed while encoding video.'));
    };

    const tick = () => {
      if (settled) return;
      renderFrame();
      const ratio = Math.min(1, video.currentTime / Math.max(0.01, video.duration));
      onProgress(ratio, `Rendering ${video.currentTime.toFixed(1)}s / ${video.duration.toFixed(1)}s`);
      if (video.ended || video.currentTime >= video.duration - 0.03) {
        onProgress(1, 'Finalizing WebM container…');
        setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, 120);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    video.currentTime = 0;
    video.onseeked = () => {
      video.onseeked = null;
      renderFrame();
      recorder.start(120);
      video.play().then(() => {
        rafId = requestAnimationFrame(tick);
      }).catch((err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      });
    };
  });
}

/**
 * Generates a privacy-safe JSON audit manifest containing NO plaintext secrets.
 */
export function buildAuditManifest(
  meta: VideoMeta,
  segments: RedactionSegment[],
  globalStyle: RedactionStyle,
  telemetry: ScanTelemetry | null,
  audioSegments: AudioRedactionSegment[] = []
): string {
  const activeSegments = segments.filter((s) => s.enabled);
  const activeAudio = audioSegments.filter((s) => s.enabled);
  const byCategory: Record<string, number> = {};
  for (const s of activeSegments) {
    byCategory[s.category] = (byCategory[s.category] ?? 0) + 1;
  }
  for (const a of activeAudio) {
    const key = `audio:${a.category}`;
    byCategory[key] = (byCategory[key] ?? 0) + 1;
  }

  return JSON.stringify(
    {
      schema: 'veil.redaction.manifest/v2',
      generatedAt: new Date().toISOString(),
      processedLocally: true,
      source: {
        filename: meta.name,
        resolution: `${meta.width}x${meta.height}`,
        durationMs: Math.round(meta.durationMs),
        sizeBytes: meta.sizeBytes,
      },
      redactionPolicy: {
        defaultStyle: globalStyle,
        totalVisualRegionsDetected: segments.length,
        totalVisualRegionsApplied: activeSegments.length,
        totalAudioRegionsDetected: audioSegments.length,
        totalAudioRegionsApplied: activeAudio.length,
        countsByCategory: byCategory,
      },
      telemetry,
      visualRegions: activeSegments.map((s) => ({
        id: s.id,
        category: s.category,
        label: s.label,
        maskedPreview: s.maskedText,
        fingerprint: s.fingerprint,
        confidence: Number(s.confidence.toFixed(2)),
        style: s.style ?? globalStyle,
        startMs: Math.round(s.startMs),
        endMs: Math.round(s.endMs),
        normalizedBox: {
          x: Number(s.box.x.toFixed(4)),
          y: Number(s.box.y.toFixed(4)),
          w: Number(s.box.w.toFixed(4)),
          h: Number(s.box.h.toFixed(4)),
        },
      })),
      audioRegions: activeAudio.map((a) => ({
        id: a.id,
        category: a.category,
        label: a.label,
        maskedPreview: a.maskedText,
        fingerprint: a.fingerprint,
        confidence: Number(a.confidence.toFixed(2)),
        mode: a.mode,
        startMs: Math.round(a.startMs),
        endMs: Math.round(a.endMs),
      })),
    },
    null,
    2
  );
}
