import type { KitoDictionary } from '../types';

/** Formats seconds as `m:ss` or `h:mm:ss` (YouTube style). Negative or invalid values give `0:00`. */
export function formatTime(seconds: number, forceHours = false): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s < 10 ? `0${s}` : String(s);
  if (h > 0 || forceHours) {
    const mm = m < 10 ? `0${m}` : String(m);
    return `${h}:${mm}:${ss}`;
  }
  return `${m}:${ss}`;
}

/** Spoken form for screen readers, e.g. "1 minute 20 secondes". */
export function speakTime(seconds: number, dict: Pick<KitoDictionary, 'hours' | 'minutes' | 'secondsLong'>): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} ${dict.hours}`);
  if (m) parts.push(`${m} ${dict.minutes}`);
  if (s || parts.length === 0) parts.push(`${s} ${dict.secondsLong}`);
  return parts.join(' ');
}

/** Parses a WebVTT timestamp (`hh:mm:ss.ttt` or `mm:ss.ttt`). Returns NaN when invalid. */
export function parseTimestamp(value: string): number {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(value.trim());
  if (!match) return Number.NaN;
  const [, h, m, s, ms] = match;
  return (
    (h ? Number(h) * 3600 : 0) +
    Number(m) * 60 +
    Number(s) +
    (ms ? Number(ms.padEnd(3, '0')) / 1000 : 0)
  );
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
