import type { AudioMaskMode, AudioRedactionSegment, TranscriptWord } from '../types';
import {
  DEFAULT_ENABLED_CATEGORIES,
  detectSensitiveText,
  type EnabledCategoriesMap,
} from './detectors';

/**
 * Normalizes spoken forms from ASR transcripts (e.g. "maya dot patel at northstar dot dev")
 * so our standard regex/Luhn/entropy detectors catch spoken emails and keys.
 */
export function normalizeSpokenPii(input: string): string {
  const digitWords: Record<string, string> = {
    zero: '0',
    oh: '0',
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    six: '6',
    seven: '7',
    eight: '8',
    nine: '9',
  };

  let text = input
    // Spoken email punctuation
    .replace(/\b([a-z0-9._-]+)\s+dot\s+([a-z0-9._-]+)\s+at\s+/gi, '$1.$2@')
    .replace(/\s+at\s+([a-z0-9-]+)\s+dot\s+([a-z]{2,})\b/gi, '@$1.$2')
    .replace(/([a-z0-9._%+-]@[a-z0-9.-]+)\s+dot\s+([a-z]{2,})/gi, '$1.$2');

  // Convert sequences of 4+ spoken digit words into numeric digits
  text = text.replace(
    /\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?:[\s-]+(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)){3,}\b/gi,
    (seq) =>
      seq
        .toLowerCase()
        .split(/[\s-]+/)
        .map((w) => digitWords[w] ?? w)
        .join('')
  );

  // Compact hyphenated/spaced 10-digit spoken phone strings like "415 555 0194"
  return text;
}

/**
 * Scans timestamped Whisper word chunks for spoken PII/credentials and produces
 * mute/bleep AudioRedactionSegment intervals with safety padding.
 */
export function detectSpokenSecrets(
  chunks: Array<{ text: string; timestamp: [number, number | null] }>,
  options?: {
    enabled?: Partial<EnabledCategoriesMap>;
    padMs?: number;
    defaultMode?: AudioMaskMode;
  }
): { words: TranscriptWord[]; segments: AudioRedactionSegment[] } {
  const enabled = options?.enabled ?? DEFAULT_ENABLED_CATEGORIES;
  const padMs = options?.padMs ?? 120;
  const defaultMode = options?.defaultMode ?? 'bleep';

  // Build clean word timeline + character offset map
  const words: TranscriptWord[] = [];
  const wordSpans: Array<{ startIdx: number; endIdx: number; wordIdx: number }> = [];
  let joined = '';

  chunks.forEach((chunk, idx) => {
    const clean = (chunk.text ?? '').trim();
    if (!clean) return;
    const startSec = chunk.timestamp[0] ?? 0;
    const endSec = chunk.timestamp[1] ?? startSec + 0.4;
    if (joined.length > 0) joined += ' ';
    const startIdx = joined.length;
    joined += clean;
    const endIdx = joined.length;
    const wordIdx = words.length;
    words.push({
      text: clean,
      startMs: Math.max(0, Math.round(startSec * 1000)),
      endMs: Math.max(Math.round(startSec * 1000) + 120, Math.round(endSec * 1000)),
    });
    wordSpans.push({ startIdx, endIdx, wordIdx });
    void idx;
  });

  if (!joined) return { words: [], segments: [] };

  // Also test spoken-normalized text (handles "dot" and "at" spoken emails)
  const normalized = normalizeSpokenPii(joined);
  const rawMatches = detectSensitiveText(joined, enabled);
  const normMatches =
    normalized !== joined ? detectSensitiveText(normalized, enabled) : [];

  const segments: AudioRedactionSegment[] = [];
  const seenFingerprints = new Set<string>();
  let counter = 1;

  // Map raw character-span matches directly back to exact word timestamps
  for (const m of rawMatches) {
    const hitWords = wordSpans.filter(
      (ws) => ws.startIdx < m.endIndex && ws.endIdx > m.startIndex
    );
    if (hitWords.length === 0) continue;

    const first = words[hitWords[0].wordIdx];
    const last = words[hitWords[hitWords.length - 1].wordIdx];
    for (const hw of hitWords) {
      words[hw.wordIdx].flaggedCategory = m.category;
    }

    seenFingerprints.add(m.fingerprint);
    segments.push({
      id: `aud_${Date.now().toString(36)}_${counter++}`,
      category: m.category,
      label: `Spoken ${m.label}`,
      maskedText: m.maskedText,
      fingerprint: m.fingerprint,
      confidence: m.confidence,
      startMs: Math.max(0, first.startMs - padMs),
      endMs: last.endMs + padMs,
      enabled: true,
      mode: defaultMode,
    });
  }

  // Fallback mapping for spoken-normalized matches ("maya dot patel at northstar dot dev")
  for (const m of normMatches) {
    if (seenFingerprints.has(m.fingerprint)) continue;
    // Locate approximate word range using proportional offset inside the normalized string
    const ratioStart = m.startIndex / Math.max(1, normalized.length);
    const ratioEnd = m.endIndex / Math.max(1, normalized.length);
    const startWordIdx = Math.min(
      words.length - 1,
      Math.max(0, Math.floor(ratioStart * words.length))
    );
    const endWordIdx = Math.min(
      words.length - 1,
      Math.max(startWordIdx, Math.ceil(ratioEnd * words.length) - 1)
    );

    const first = words[startWordIdx];
    const last = words[endWordIdx];
    for (let i = startWordIdx; i <= endWordIdx; i++) {
      words[i].flaggedCategory = m.category;
    }

    seenFingerprints.add(m.fingerprint);
    segments.push({
      id: `aud_${Date.now().toString(36)}_${counter++}`,
      category: m.category,
      label: `Spoken ${m.label}`,
      maskedText: m.maskedText,
      fingerprint: m.fingerprint,
      confidence: m.confidence * 0.94,
      startMs: Math.max(0, first.startMs - padMs),
      endMs: last.endMs + padMs,
      enabled: true,
      mode: defaultMode,
    });
  }

  return {
    words,
    segments: segments.sort((a, b) => a.startMs - b.startMs),
  };
}

/**
 * Decodes a video/audio URL into 16kHz mono PCM Float32Array for Whisper ASR.
 */
export async function extractAudio16k(url: string): Promise<Float32Array> {
  const res = await fetch(url);
  const arrayBuffer = await res.arrayBuffer();
  const audioCtx = new AudioContext();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const targetRate = 16000;
    const targetLength = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, targetLength, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const resampled = await offline.startRendering();
    return resampled.getChannelData(0).slice();
  } finally {
    await audioCtx.close();
  }
}

/**
 * Runs Whisper-tiny entirely inside a Web Worker and returns flagged audio PII segments.
 */
export function transcribeVideoAudio(
  url: string,
  options: {
    enabledCategories?: Partial<EnabledCategoriesMap>;
    defaultMode?: AudioMaskMode;
    onProgress: (progress: number, message: string) => void;
    signal: AbortSignal;
  }
): Promise<{
  transcript: string;
  words: TranscriptWord[];
  segments: AudioRedactionSegment[];
}> {
  return new Promise((resolve, reject) => {
    let worker: Worker | null = null;

    const cleanup = () => {
      worker?.terminate();
      worker = null;
    };

    if (options.signal.aborted) {
      reject(new DOMException('Audio scan cancelled', 'AbortError'));
      return;
    }

    options.signal.addEventListener(
      'abort',
      () => {
        cleanup();
        reject(new DOMException('Audio scan cancelled', 'AbortError'));
      },
      { once: true }
    );

    options.onProgress(0.04, 'Extracting 16 kHz mono audio track…');

    extractAudio16k(url)
      .then((pcm) => {
        if (options.signal.aborted) return;
        worker = new Worker(new URL('./whisperWorker.ts', import.meta.url), {
          type: 'module',
        });

        worker.onmessage = (e) => {
          const data = e.data;
          if (data.type === 'progress') {
            options.onProgress(data.progress, data.message);
          } else if (data.type === 'done') {
            cleanup();
            const detected = detectSpokenSecrets(data.chunks ?? [], {
              enabled: options.enabledCategories,
              defaultMode: options.defaultMode,
            });
            options.onProgress(1, `Found ${detected.segments.length} spoken region${detected.segments.length === 1 ? '' : 's'}`);
            resolve({
              transcript: data.text ?? '',
              words: detected.words,
              segments: detected.segments,
            });
          } else if (data.type === 'error') {
            cleanup();
            reject(new Error(data.error ?? 'Whisper worker failed.'));
          }
        };

        worker.onerror = (err) => {
          cleanup();
          reject(new Error(err.message || 'Whisper worker crashed.'));
        };

        worker.postMessage({ type: 'transcribe', audio: pcm }, [pcm.buffer]);
      })
      .catch((err) => {
        cleanup();
        reject(
          new Error(
            err instanceof Error
              ? `No decodable audio track found (${err.message}).`
              : 'Could not extract audio from this clip.'
          )
        );
      });
  });
}

/**
 * Applies mute or 1kHz sine-wave bleep directly to an AudioBuffer's channel data
 * for sample-accurate export redaction.
 */
export function applyAudioRedactionsToBuffer(
  buffer: AudioBuffer,
  audioSegments: AudioRedactionSegment[]
): void {
  const active = audioSegments.filter((s) => s.enabled);
  if (active.length === 0) return;

  const sampleRate = buffer.sampleRate;
  const freq = 1000;
  const fadeSamples = Math.min(256, Math.round(sampleRate * 0.008));

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (const seg of active) {
      const start = Math.max(0, Math.floor((seg.startMs / 1000) * sampleRate));
      const end = Math.min(data.length, Math.ceil((seg.endMs / 1000) * sampleRate));
      const len = end - start;
      if (len <= 0) continue;

      for (let i = 0; i < len; i++) {
        const idx = start + i;
        if (seg.mode === 'mute') {
          data[idx] = 0;
        } else {
          // Soft envelope avoids harsh clicks at bleep edges
          let env = 0.22;
          if (i < fadeSamples) env *= i / fadeSamples;
          else if (i > len - fadeSamples) env *= (len - i) / fadeSamples;
          data[idx] = Math.sin((2 * Math.PI * freq * i) / sampleRate) * env;
        }
      }
    }
  }
}

/**
 * Returns a clearly labeled sample transcript demonstrating spoken-PII detection
 * & audio bleeping/muting instantly without downloading the Whisper model.
 */
export function getDemoSpokenChunks(): Array<{ text: string; timestamp: [number, number] }> {
  const raw: Array<[string, number, number]> = [
    ['Hey', 0.4, 0.7],
    ['team,', 0.7, 1.1],
    ['for', 1.2, 1.4],
    ['billing', 1.4, 1.9],
    ['reach', 1.9, 2.2],
    ['me', 2.2, 2.4],
    ['at', 2.4, 2.6],
    ['maya.patel@northstar.dev', 2.6, 4.3],
    ['or', 4.4, 4.6],
    ['call', 4.6, 5.0],
    ['+1', 5.0, 5.4],
    ['415-555-0194.', 5.4, 6.7],
    ['My', 6.9, 7.1],
    ['test', 7.1, 7.4],
    ['card', 7.4, 7.7],
    ['is', 7.7, 7.9],
    ['4242', 7.9, 8.4],
    ['4242', 8.4, 8.8],
    ['4242', 8.8, 9.2],
    ['4242.', 9.2, 9.6],
  ];
  return raw.map(([text, s, e]) => ({ text, timestamp: [s, e] }));
}
