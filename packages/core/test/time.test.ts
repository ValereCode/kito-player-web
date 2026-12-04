import { describe, expect, it } from 'vitest';
import { fr } from '../src/core/i18n';
import { clamp, formatTime, parseTimestamp, speakTime } from '../src/core/time';

describe('formatTime', () => {
  it('formats like YouTube', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(7.9)).toBe('0:07');
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3599)).toBe('59:59');
    expect(formatTime(3600)).toBe('1:00:00');
    expect(formatTime(3725)).toBe('1:02:05');
  });

  it('handles invalid values', () => {
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
    expect(formatTime(Infinity)).toBe('0:00');
  });

  it('can force hours', () => {
    expect(formatTime(65, true)).toBe('0:01:05');
  });
});

describe('parseTimestamp', () => {
  it('parses WebVTT timestamps', () => {
    expect(parseTimestamp('00:00:01.500')).toBe(1.5);
    expect(parseTimestamp('01:02.250')).toBe(62.25);
    expect(parseTimestamp('1:00:00.000')).toBe(3600);
    expect(parseTimestamp('00:00:05,1')).toBeCloseTo(5.1);
  });

  it('rejects garbage', () => {
    expect(parseTimestamp('abc')).toBeNaN();
    expect(parseTimestamp('')).toBeNaN();
  });
});

describe('speakTime', () => {
  it('builds a spoken label', () => {
    expect(speakTime(80, fr)).toBe('1 minutes 20 secondes');
    expect(speakTime(0, fr)).toBe('0 secondes');
    expect(speakTime(3600, fr)).toBe('1 heures');
  });
});

describe('clamp', () => {
  it('clamps', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.5, 0, 1)).toBe(0.5);
  });
});
