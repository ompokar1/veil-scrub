import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type {
  AudioRedactionSegment,
  RedactionSegment,
  RedactionStyle,
  VideoMeta,
} from '../types';
import { applyAudioRedactionsToBuffer } from './audioEngine';
import { applyRedactionMask, exportRedactedVideo, type ExportArtifact } from './exporter';
import { getActiveBoxAtTime } from './tracker';

export interface FastExportOptions {
  meta: VideoMeta;
  segments: RedactionSegment[];
  audioSegments: AudioRedactionSegment[];
  globalStyle: RedactionStyle;
  intensity: number;
  preferWebCodecs: boolean;
  targetFps?: number;
  onProgress: (ratio: number, message: string) => void;
  signal: AbortSignal;
}

export interface EnhancedExportArtifact extends ExportArtifact {
  engine: 'webcodecs-mp4' | 'mediarecorder-webm';
  speedMultiplier: number;
  audioRedactedCount: number;
}

/**
 * Checks whether the current browser supports WebCodecs H.264 MP4 video encoding.
 */
export async function checkWebCodecsSupport(width: number, height: number): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return false;
  }
  const evenW = Math.max(2, width - (width % 2));
  const evenH = Math.max(2, height - (height % 2));
  const codecs = ['avc1.4d002a', 'avc1.42001f', 'avc1.42E01E'];
  for (const codec of codecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width: evenW,
        height: evenH,
        bitrate: 4_000_000,
        framerate: 30,
      });
      if (support.supported) return true;
    } catch {
      // continue trying next profile
    }
  }
  return false;
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - timeSec) < 0.005) {
      resolve();
      return;
    }
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to seek frame during WebCodecs export.'));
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

async function tryDecodeAndRedactAudio(
  url: string,
  audioSegments: AudioRedactionSegment[]
): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(url);
    const ab = await res.arrayBuffer();
    const ctx = new AudioContext();
    try {
      const decoded = await ctx.decodeAudioData(ab);
      applyAudioRedactionsToBuffer(decoded, audioSegments);
      return decoded;
    } finally {
      await ctx.close();
    }
  } catch {
    // Video has no audio track or unsupported container audio
    return null;
  }
}

async function pickSupportedVideoCodec(width: number, height: number, fps: number): Promise<string | null> {
  const candidates = ['avc1.4d002a', 'avc1.42001f', 'avc1.42E01E'];
  for (const codec of candidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: Math.min(8_000_000, Math.max(2_000_000, Math.round(width * height * 4.5))),
        framerate: fps,
      });
      if (res.supported) return codec;
    } catch {
      // try next
    }
  }
  return null;
}

async function pickSupportedAudioCodec(sampleRate: number, channels: number): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
  try {
    const res = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: channels,
      bitrate: 128_000,
    });
    return Boolean(res.supported);
  } catch {
    return false;
  }
}

/**
 * Faster-than-realtime MP4 exporter powered by WebCodecs (`VideoEncoder` / `AudioEncoder`)
 * and `mp4-muxer`. Automatically falls back to MediaRecorder WebM when WebCodecs H.264
 * isn't supported. Explicitly calls `.close()` on every VideoFrame & AudioData object.
 */
export async function exportRedactedVideoFast(
  opts: FastExportOptions
): Promise<EnhancedExportArtifact> {
  const {
    meta,
    segments,
    audioSegments,
    globalStyle,
    intensity,
    preferWebCodecs,
    targetFps = 30,
    onProgress,
    signal,
  } = opts;

  const startedAt = performance.now();
  const activeAudioCount = audioSegments.filter((s) => s.enabled).length;

  // Ensure even dimensions required by H.264 encoders
  const width = Math.max(2, meta.width - (meta.width % 2));
  const height = Math.max(2, meta.height - (meta.height % 2));

  const videoCodec =
    preferWebCodecs && typeof VideoEncoder !== 'undefined'
      ? await pickSupportedVideoCodec(width, height, targetFps)
      : null;

  if (!videoCodec) {
    onProgress(0.02, 'Using compatible WebM fallback exporter…');
    const fallback = await exportRedactedVideo({
      meta,
      segments,
      globalStyle,
      intensity,
      onProgress,
      signal,
    });
    return {
      ...fallback,
      engine: 'mediarecorder-webm',
      speedMultiplier: Number((meta.durationMs / Math.max(1, fallback.elapsedMs)).toFixed(2)),
      audioRedactedCount: 0,
    };
  }

  // Decode & apply sample-accurate mute/bleep to audio if present
  onProgress(0.03, 'Preparing audio track…');
  const redactedAudio = await tryDecodeAndRedactAudio(meta.url, audioSegments);
  const channels = redactedAudio ? Math.min(2, redactedAudio.numberOfChannels) : 0;
  const sampleRate = redactedAudio ? redactedAudio.sampleRate : 48000;
  const canEncodeAudio =
    Boolean(redactedAudio) && (await pickSupportedAudioCodec(sampleRate, channels));

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    audio: canEncodeAudio
      ? {
          codec: 'aac',
          sampleRate,
          numberOfChannels: channels,
        }
      : undefined,
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, metaInfo) => muxer.addVideoChunk(chunk, metaInfo),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: videoCodec,
    width,
    height,
    bitrate: Math.min(8_000_000, Math.max(2_000_000, Math.round(width * height * 4.5))),
    framerate: targetFps,
  });

  let audioEncoder: AudioEncoder | null = null;
  if (canEncodeAudio && redactedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, metaInfo) => muxer.addAudioChunk(chunk, metaInfo),
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: channels,
      bitrate: 128_000,
    });
  }

  const video = document.createElement('video');
  video.src = meta.url;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('Could not open video for WebCodecs export.'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const tempCanvas = document.createElement('canvas');

  const durationSec = Math.max(0.1, meta.durationMs / 1000);
  const totalFrames = Math.max(1, Math.ceil(durationSec * targetFps));
  const frameDurationUs = Math.round(1_000_000 / targetFps);

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (encodeError) throw encodeError;

      const tSec = Math.min(durationSec - 0.01, i / targetFps);
      const tMs = tSec * 1000;
      await seekVideo(video, tSec);

      ctx.drawImage(video, 0, 0, width, height);
      for (const seg of segments) {
        const box = getActiveBoxAtTime(seg, tMs);
        if (!box) continue;
        applyRedactionMask(
          ctx,
          video,
          box,
          width,
          height,
          seg.style ?? globalStyle,
          intensity,
          tempCanvas
        );
      }

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(frame, { keyFrame: i % (targetFps * 2) === 0 });
      frame.close();

      // Backpressure guard so memory stays flat on long 1080p clips
      if (videoEncoder.encodeQueueSize > 8) {
        await videoEncoder.flush();
      }

      if (i % 3 === 0 || i === totalFrames - 1) {
        const ratio = ((i + 1) / totalFrames) * (canEncodeAudio ? 0.85 : 0.96);
        onProgress(ratio, `WebCodecs frame ${i + 1}/${totalFrames} (MP4)`);
      }
    }

    await videoEncoder.flush();

    // Encode redacted PCM audio chunks into AAC
    if (audioEncoder && redactedAudio) {
      onProgress(0.88, 'Encoding redacted audio track (AAC)…');
      const chunkFrames = 1024;
      const totalSamples = redactedAudio.length;
      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
        const len = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(len * channels);
        for (let ch = 0; ch < channels; ch++) {
          planar.set(redactedAudio.getChannelData(ch).subarray(offset, offset + len), ch * len);
        }
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: len,
          numberOfChannels: channels,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
    }

    onProgress(0.98, 'Muxing MP4 container…');
    muxer.finalize();
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
    video.src = '';
  }

  if (encodeError) throw encodeError;

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  const elapsedMs = Math.round(performance.now() - startedAt);
  const baseName = meta.name.replace(/\.[^.]+$/, '');

  return {
    blob,
    url: URL.createObjectURL(blob),
    filename: `${baseName}-redacted.mp4`,
    mimeType: 'video/mp4',
    sizeBytes: blob.size,
    elapsedMs,
    engine: 'webcodecs-mp4',
    speedMultiplier: Number((meta.durationMs / Math.max(1, elapsedMs)).toFixed(2)),
    audioRedactedCount: canEncodeAudio ? activeAudioCount : 0,
  };
}
