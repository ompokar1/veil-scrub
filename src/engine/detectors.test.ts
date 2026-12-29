import { describe, expect, it } from 'vitest';
import {
  detectSensitiveText,
  maskSensitiveValue,
  passesLuhn,
  shannonEntropy,
} from './detectors';

describe('passesLuhn', () => {
  it('accepts valid Visa test card number', () => {
    expect(passesLuhn('4242 4242 4242 4242')).toBe(true);
  });

  it('rejects invalid checksum or repeated digits', () => {
    expect(passesLuhn('4242 4242 4242 4243')).toBe(false);
    expect(passesLuhn('0000 0000 0000 0000')).toBe(false);
    expect(passesLuhn('12345')).toBe(false);
  });
});

describe('shannonEntropy', () => {
  it('scores random keys higher than plain English words', () => {
    expect(shannonEntropy('x9K2mP8qV4bN7tR1wZ3cL')).toBeGreaterThan(shannonEntropy('production'));
  });
});

describe('detectSensitiveText', () => {
  it('detects provider API keys accurately', () => {
    const line = 'OPENAI_API_KEY=sk-proj-9kF2mL8qX4vB7nR1tY5wZ3pC6hD0jK';
    const matches = detectSensitiveText(line);
    expect(matches).toHaveLength(1);
    expect(matches[0].category).toBe('api_key');
    expect(matches[0].label).toBe('OpenAI Key');
  });

  it('detects AWS access keys and emails', () => {
    const matches = detectSensitiveText('key=AKIAIOSFODNN7EXAMPLE owner=maya.patel@northstar.dev');
    expect(matches.map((m) => m.category)).toEqual(['api_key', 'email']);
  });

  it('detects JWT tokens', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123xyz';
    const matches = detectSensitiveText(`Bearer ${jwt}`);
    expect(matches).toHaveLength(1);
    expect(matches[0].category).toBe('jwt');
  });

  it('detects valid cards and ignores invalid digit runs', () => {
    expect(detectSensitiveText('card 4242 4242 4242 4242')[0]?.category).toBe('card');
    expect(detectSensitiveText('order 4242 4242 4242 4243')).toHaveLength(0);
  });

  it('detects international and US phone numbers', () => {
    expect(detectSensitiveText('call +1 415-555-0194 now')[0]?.category).toBe('phone');
    expect(detectSensitiveText('support: (212) 555-0148')[0]?.category).toBe('phone');
  });

  it('respects category toggle flags', () => {
    const matches = detectSensitiveText('ops@example.com 10.20.30.40', {
      email: false,
      ip: true,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].category).toBe('ip');
  });

  it('masks previews without exposing plaintext secrets', () => {
    const masked = maskSensitiveValue('maya.patel@northstar.dev', 'email');
    expect(masked).toContain('@northstar.dev');
    expect(masked).not.toContain('maya.patel');
    expect(maskSensitiveValue('4242 4242 4242 4242', 'card')).toBe('•••• •••• •••• 4242');
  });
});
