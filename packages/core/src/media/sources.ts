import type { KitoSource } from '../types';

export type SourceKind = 'hls' | 'file';

export interface ResolvedSource extends KitoSource {
  kind: SourceKind;
  /** Position in the original list (used by the fallback chain). */
  order: number;
}

/**
 * Infers the source kind from an explicit type or from the URL.
 * Handles Firebase Storage URLs where the object path is URL-encoded (`…/o/a%2Fb.m3u8?alt=media`).
 */
export function detectKind(src: string, type?: string | null): SourceKind {
  const t = (type ?? '').trim().toLowerCase();
  if (t === 'hls' || t.includes('mpegurl')) return 'hls';
  if (t) return 'file';
  const path = src.split(/[?#]/, 1)[0] ?? '';
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    /* keep the raw path */
  }
  return /\.m3u8$/i.test(decoded) ? 'hls' : 'file';
}

/** Builds the ordered source list from the `sources` property or the `src` attribute. */
export function normalizeSources(sources: readonly KitoSource[] | null, src: string | null): ResolvedSource[] {
  const list: KitoSource[] = sources?.length ? [...sources] : src ? [{ src }] : [];
  return list
    .filter((s): s is KitoSource => !!s && typeof s.src === 'string' && s.src.length > 0)
    .map((s, order) => ({ ...s, kind: detectKind(s.src, s.type), order }));
}

/**
 * Progressive files that declare a height are alternative qualities of each other.
 * Returns the group (highest first) the given source belongs to, or just the source itself.
 */
export function qualityGroup(all: readonly ResolvedSource[], source: ResolvedSource): ResolvedSource[] {
  if (source.kind !== 'file' || !source.height) return [source];
  return all
    .filter((s) => s.kind === 'file' && !!s.height)
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));
}

/** Index in `group` of the preferred height: exact match, else the highest not above 720p, else the lowest. */
export function pickInitialQuality(group: readonly ResolvedSource[], preferredHeight?: number): number {
  if (group.length <= 1) return 0;
  if (preferredHeight) {
    const exact = group.findIndex((s) => s.height === preferredHeight);
    if (exact >= 0) return exact;
  }
  const capped = group.findIndex((s) => (s.height ?? 0) <= 720);
  return capped >= 0 ? capped : group.length - 1;
}

export function qualityLabel(height: number): string {
  return height > 0 ? `${height}p` : '';
}
