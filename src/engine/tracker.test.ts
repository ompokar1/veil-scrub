import { describe, expect, it } from 'vitest';
import type { RawDetection } from '../types';
import { computeIoU, mergeDetectionsIntoSegments } from './tracker';

describe('computeIoU', () => {
  it('returns 1 for identical boxes and 0 for disjoint boxes', () => {
    const a = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
    expect(computeIoU(a, a)).toBeCloseTo(1);
    expect(computeIoU(a, { x: 0.6, y: 0.6, w: 0.2, h: 0.2 })).toBe(0);
  });
});

describe('mergeDetectionsIntoSegments', () => {
  it('merges jittery detections of the same secret across consecutive frames', () => {
    const dets: RawDetection[] = [
      {
        category: 'api_key',
        label: 'OpenAI Key',
        maskedText: 'sk-p…0jK',
        fingerprint: 'fnv1a_1234',
        confidence: 0.98,
        box: { x: 0.2, y: 0.4, w: 0.3, h: 0.05 },
        timestampMs: 0,
      },
      {
        category: 'api_key',
        label: 'OpenAI Key',
        maskedText: 'sk-p…0jK',
        fingerprint: 'fnv1a_1234',
        confidence: 0.98,
        box: { x: 0.205, y: 0.402, w: 0.295, h: 0.05 },
        timestampMs: 1000,
      },
      {
        category: 'api_key',
        label: 'OpenAI Key',
        maskedText: 'sk-p…0jK',
        fingerprint: 'fnv1a_1234',
        confidence: 0.98,
        box: { x: 0.202, y: 0.401, w: 0.3, h: 0.05 },
        timestampMs: 2000,
      },
    ];

    const merged = mergeDetectionsIntoSegments(dets, { sampleIntervalMs: 1000 });
    expect(merged).toHaveLength(1);
    expect(merged[0].startMs).toBe(0);
    expect(merged[0].endMs).toBe(3000);
    expect(merged[0].keyframes).toHaveLength(3);
  });

  it('keeps separate tracks when temporal gap exceeds threshold', () => {
    const dets: RawDetection[] = [
      {
        category: 'email',
        label: 'Email',
        maskedText: 'a@b.co',
        fingerprint: 'fnv1a_1',
        confidence: 0.95,
        box: { x: 0.2, y: 0.4, w: 0.2, h: 0.05 },
        timestampMs: 0,
      },
      {
        category: 'email',
        label: 'Email',
        maskedText: 'a@b.co',
        fingerprint: 'fnv1a_1',
        confidence: 0.95,
        box: { x: 0.2, y: 0.4, w: 0.2, h: 0.05 },
        timestampMs: 6000,
      },
    ];

    const merged = mergeDetectionsIntoSegments(dets, { sampleIntervalMs: 1000 });
    expect(merged).toHaveLength(2);
  });
});
