import { describe, expect, it } from 'vitest';
import {
  detectSpokenSecrets,
  getDemoSpokenChunks,
  normalizeSpokenPii,
} from './audioEngine';

describe('normalizeSpokenPii', () => {
  it('reconstructs spoken email addresses', () => {
    expect(normalizeSpokenPii('reach maya dot patel at northstar dot dev')).toContain(
      'maya.patel@northstar.dev'
    );
  });

  it('converts sequences of spoken digits to numerals', () => {
    expect(normalizeSpokenPii('code four two four two')).toBe('code 4242');
  });
});

describe('detectSpokenSecrets', () => {
  it('flags spoken email, phone number, and Luhn-valid card with padded timestamps', () => {
    const result = detectSpokenSecrets(getDemoSpokenChunks());
    expect(result.segments.map((s) => s.category)).toEqual(['email', 'phone', 'card']);
    expect(result.segments[0].startMs).toBeLessThan(2600);
    expect(result.segments[0].endMs).toBeGreaterThan(4300);
    expect(result.words.some((w) => w.flaggedCategory === 'email')).toBe(true);
  });
});
