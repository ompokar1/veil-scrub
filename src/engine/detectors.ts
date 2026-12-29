import type { RedactionCategory } from '../types';

export interface DetectionMatch {
  category: Exclude<RedactionCategory, 'manual' | 'face'>;
  label: string;
  rawText: string;
  maskedText: string;
  fingerprint: string;
  confidence: number;
  startIndex: number;
  endIndex: number;
}

/**
 * Standard Luhn mod-10 checksum to reject random digit sequences
 * that look like card numbers.
 */
export function passesLuhn(input: string): boolean {
  const digits = input.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  // Reject all-identical digits like 0000000000000000
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Computes Shannon entropy (bits per character).
 * Typical English words sit around 2.5–3.4; random API tokens usually exceed 3.8–4.2.
 */
export function shannonEntropy(value: string): number {
  if (!value) return 0;
  const freq = new Map<string, number>();
  for (const ch of value) {
    freq.set(ch, (freq.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  const len = value.length;
  for (const count of freq.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/**
 * Masks sensitive text for display and audit logs without storing raw secrets.
 */
export function maskSensitiveValue(value: string, category: Exclude<RedactionCategory, 'manual'>): string {
  const trimmed = value.trim();
  if (category === 'email') {
    const at = trimmed.indexOf('@');
    if (at > 1) {
      const domain = trimmed.slice(at);
      return `${trimmed.slice(0, 2)}${'•'.repeat(Math.min(6, Math.max(2, at - 2)))}${domain}`;
    }
  }
  if (category === 'card') {
    const digits = trimmed.replace(/\D/g, '');
    return `•••• •••• •••• ${digits.slice(-4)}`;
  }
  if (category === 'phone') {
    const digits = trimmed.replace(/\D/g, '');
    return `${'•'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
  }
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

/**
 * Deterministic FNV-1a 32-bit hex digest so audit manifests can deduplicate
 * findings without persisting plaintext credentials.
 */
export function fingerprintValue(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

interface PatternRule {
  category: Exclude<RedactionCategory, 'manual' | 'face'>;
  label: string;
  regex: RegExp;
  confidence: number;
  validate?: (match: RegExpExecArray) => boolean;
  /** Optional group index to redact instead of the entire match */
  valueGroup?: number;
}

const PATTERN_RULES: PatternRule[] = [
  // Specific provider API keys
  {
    category: 'api_key',
    label: 'OpenAI Key',
    regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{16,}\b/g,
    confidence: 0.98,
  },
  {
    category: 'api_key',
    label: 'AWS Access Key',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    confidence: 0.99,
  },
  {
    category: 'api_key',
    label: 'GitHub Token',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
    confidence: 0.99,
  },
  {
    category: 'api_key',
    label: 'Stripe Key',
    regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
    confidence: 0.98,
  },
  {
    category: 'api_key',
    label: 'Slack Token',
    regex: /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/g,
    confidence: 0.98,
  },
  {
    category: 'api_key',
    label: 'Google API Key',
    regex: /\bAIza[0-9A-Za-z_-]{28,}\b/g,
    confidence: 0.97,
  },
  // JWT tokens (3 base64url segments starting with eyJ)
  {
    category: 'jwt',
    label: 'JWT Token',
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{6,})?\b/g,
    confidence: 0.97,
  },
  // Email addresses
  {
    category: 'email',
    label: 'Email',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    confidence: 0.95,
  },
  // Payment cards (validated with Luhn checksum)
  {
    category: 'card',
    label: 'Payment Card',
    regex: /\b(?:\d[ -]?){13,18}\d\b/g,
    confidence: 0.96,
    validate: (m) => passesLuhn(m[0]),
  },
  // Assigned secrets / passwords / tokens with entropy check
  {
    category: 'secret',
    label: 'Assigned Secret',
    regex: /(?:api[_-]?key|secret|token|password|passwd|bearer|auth)[=:\s]+["']?([A-Za-z0-9+/=._-]{10,})["']?/gi,
    confidence: 0.88,
    valueGroup: 1,
    validate: (m) => {
      const candidate = m[1] ?? '';
      return shannonEntropy(candidate) >= 3.1 && /\d/.test(candidate);
    },
  },
  // Standalone high-entropy tokens (fallback for OCR wrapping where label is on another line)
  {
    category: 'secret',
    label: 'High-Entropy Token',
    regex: /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,}\b/g,
    confidence: 0.78,
    validate: (m) => {
      const candidate = m[0];
      // Skip common paths or pure hex strings shorter than 32? Allow high entropy mixed tokens
      return shannonEntropy(candidate) >= 3.85;
    },
  },
  // Phone numbers (careful not to match timestamps, order IDs, or tails of invalid card numbers)
  {
    category: 'phone',
    label: 'Phone Number',
    regex: /(?<![\dA-Za-z])(?:\+?\d{1,3}[\s.-])?(?:\(\d{2,4}\)[\s.-]?\d{3,4}[\s.-]\d{4}|\d{3}[\s.-]\d{3,4}[\s.-]\d{4})(?![\dA-Za-z])|\+\d{1,3}[\s.-]?\d{4,5}[\s.-]?\d{4,6}(?![\dA-Za-z])/g,
    confidence: 0.84,
    validate: (m) => {
      const digits = m[0].replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15 || passesLuhn(m[0])) return false;
      // Reject substrings carved out of larger digit sequences like invalid 16-digit cards
      const before = (m.input ?? '').slice(Math.max(0, m.index - 5), m.index);
      const after = (m.input ?? '').slice(m.index + m[0].length, m.index + m[0].length + 5);
      if (/\d[\s.-]$/.test(before) || /^[\s.-]\d/.test(after)) return false;
      return true;
    },
  },
  // IPv4 addresses
  {
    category: 'ip',
    label: 'IPv4 Address',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
    confidence: 0.82,
    validate: (m) => !['0.0.0.0', '127.0.0.1'].includes(m[0]),
  },
];

export type EnabledCategoriesMap = Record<Exclude<RedactionCategory, 'manual'>, boolean>;

export const DEFAULT_ENABLED_CATEGORIES: EnabledCategoriesMap = {
  api_key: true,
  jwt: true,
  email: true,
  card: true,
  phone: true,
  secret: true,
  ip: false,
  face: true,
};

/**
 * Scans a string for sensitive PII & credentials and returns non-overlapping matches
 * prioritized by specificity and confidence.
 */
export function detectSensitiveText(
  text: string,
  enabled: Partial<EnabledCategoriesMap> = DEFAULT_ENABLED_CATEGORIES
): DetectionMatch[] {
  if (!text || text.trim().length < 4) return [];

  const candidates: DetectionMatch[] = [];

  for (const rule of PATTERN_RULES) {
    if (enabled[rule.category] === false) continue;

    rule.regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.regex.exec(text)) !== null) {
      if (rule.validate && !rule.validate(match)) continue;

      const full = match[0];
      const value = rule.valueGroup ? (match[rule.valueGroup] ?? full) : full;
      const offsetInFull = rule.valueGroup ? full.lastIndexOf(value) : 0;
      const startIndex = match.index + Math.max(0, offsetInFull);
      const endIndex = startIndex + value.length;

      candidates.push({
        category: rule.category,
        label: rule.label,
        rawText: value,
        maskedText: maskSensitiveValue(value, rule.category),
        fingerprint: fingerprintValue(value),
        confidence: rule.confidence,
        startIndex,
        endIndex,
      });
    }
  }

  // Sort by highest confidence first, then longer match first, to resolve overlaps cleanly
  candidates.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return b.endIndex - b.startIndex - (a.endIndex - a.startIndex);
  });

  const accepted: DetectionMatch[] = [];
  for (const candidate of candidates) {
    const overlaps = accepted.some(
      (existing) => candidate.startIndex < existing.endIndex && candidate.endIndex > existing.startIndex
    );
    if (!overlaps) accepted.push(candidate);
  }

  return accepted.sort((a, b) => a.startIndex - b.startIndex);
}
