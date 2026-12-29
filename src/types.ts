export type RedactionCategory =
  | 'api_key'
  | 'jwt'
  | 'email'
  | 'card'
  | 'phone'
  | 'secret'
  | 'ip'
  | 'face'
  | 'manual';

export type RedactionStyle = 'blur' | 'pixelate' | 'blackout';
export type AudioMaskMode = 'mute' | 'bleep';

export interface NormalizedBox {
  /** Normalized 0..1 relative to video width */
  x: number;
  /** Normalized 0..1 relative to video height */
  y: number;
  /** Normalized 0..1 width */
  w: number;
  /** Normalized 0..1 height */
  h: number;
}

export interface RawDetection {
  category: RedactionCategory;
  label: string;
  /** Masked preview text — never expose raw secret values in reports */
  maskedText: string;
  /** SHA-256 or fast hash fingerprint for audit deduplication */
  fingerprint: string;
  confidence: number;
  box: NormalizedBox;
  timestampMs: number;
}

export interface RedactionSegment {
  id: string;
  category: RedactionCategory;
  label: string;
  maskedText: string;
  fingerprint: string;
  confidence: number;
  box: NormalizedBox;
  /** Optional keyframes when IoU tracking follows a moving element */
  keyframes?: Array<{ timestampMs: number; box: NormalizedBox }>;
  startMs: number;
  endMs: number;
  enabled: boolean;
  style?: RedactionStyle;
}

export interface AudioRedactionSegment {
  id: string;
  category: Exclude<RedactionCategory, 'manual' | 'face'>;
  label: string;
  maskedText: string;
  fingerprint: string;
  confidence: number;
  startMs: number;
  endMs: number;
  enabled: boolean;
  mode: AudioMaskMode;
}

export interface TranscriptWord {
  text: string;
  startMs: number;
  endMs: number;
  flaggedCategory?: Exclude<RedactionCategory, 'manual' | 'face'>;
}

export interface ScanTelemetry {
  totalSampledFrames: number;
  ocrFramesExecuted: number;
  framesSkippedByDiff: number;
  skipRatePercent: number;
  scanDurationMs: number;
  videoDurationMs: number;
  detectionsRaw: number;
  tracksMerged: number;
  scanFps: number;
  facesDetected?: number;
  audioRegionsDetected?: number;
}

export type AutoDetectorCategory = Exclude<RedactionCategory, 'manual'>;

export interface ScanConfig {
  fps: number;
  diffThreshold: number;
  enabledCategories: Record<AutoDetectorCategory, boolean>;
  paddingPx: number;
}

export interface VideoMeta {
  name: string;
  url: string;
  width: number;
  height: number;
  durationMs: number;
  sizeBytes: number;
  isSample: boolean;
  sampleHints?: Array<{
    category: AutoDetectorCategory;
    label: string;
    maskedText: string;
    box: NormalizedBox;
    startMs: number;
    endMs: number;
  }>;
}

export const CATEGORY_META: Record<
  RedactionCategory,
  { label: string; color: string; short: string; description: string }
> = {
  api_key: {
    label: 'API Key',
    color: '#ef4444',
    short: 'KEY',
    description: 'OpenAI, AWS, GitHub, Stripe, Slack, Google keys',
  },
  jwt: {
    label: 'JWT Token',
    color: '#f97316',
    short: 'JWT',
    description: 'Signed JSON Web Tokens (eyJ...)',
  },
  card: {
    label: 'Payment Card',
    color: '#f43f5e',
    short: 'CARD',
    description: '13–19 digit numbers passing Luhn checksum',
  },
  secret: {
    label: 'High-Entropy Secret',
    color: '#eab308',
    short: 'SEC',
    description: 'Assigned tokens & high-entropy strings',
  },
  email: {
    label: 'Email Address',
    color: '#38bdf8',
    short: 'MAIL',
    description: 'Standard email addresses',
  },
  phone: {
    label: 'Phone Number',
    color: '#2dd4bf',
    short: 'TEL',
    description: 'International and regional phone formats',
  },
  ip: {
    label: 'IP Address',
    color: '#94a3b8',
    short: 'IP',
    description: 'IPv4 host addresses',
  },
  face: {
    label: 'Face',
    color: '#a3e635',
    short: 'FACE',
    description: 'Faces detected locally via MediaPipe BlazeFace',
  },
  manual: {
    label: 'Manual Region',
    color: '#e2e8f0',
    short: 'BOX',
    description: 'User-drawn redaction region',
  },
};
