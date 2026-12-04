/** Feature detection. Every function is safe to call on the server (returns false). */

export const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

interface MediaSourceLike {
  isTypeSupported?: (type: string) => boolean;
}

/** MediaSource or ManagedMediaSource (iOS 17.1+) able to play H.264/AAC fMP4. */
export function mseSupported(): boolean {
  if (!isBrowser) return false;
  const g = globalThis as unknown as Record<string, MediaSourceLike | undefined>;
  const MS = g['ManagedMediaSource'] ?? g['MediaSource'] ?? g['WebKitMediaSource'];
  return !!MS && typeof MS.isTypeSupported === 'function' && MS.isTypeSupported('video/mp4; codecs="avc1.42E01E,mp4a.40.2"');
}

export function nativeHlsSupported(video: HTMLVideoElement): boolean {
  return !!(video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('audio/mpegurl'));
}

/** iPhone / iPod (not iPad, which has full MSE and a desktop-class browser). */
export function isIPhone(): boolean {
  return isBrowser && /iPhone|iPod/.test(navigator.userAgent);
}

export function canHover(): boolean {
  return isBrowser && typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function prefersReducedMotion(): boolean {
  return isBrowser && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface NetworkInformationLike {
  downlink?: number;
  saveData?: boolean;
  effectiveType?: string;
}

export function connectionInfo(): NetworkInformationLike {
  if (!isBrowser) return {};
  return ((navigator as unknown as { connection?: NetworkInformationLike }).connection) ?? {};
}

export function deviceMemory(): number | undefined {
  if (!isBrowser) return undefined;
  return (navigator as unknown as { deviceMemory?: number }).deviceMemory;
}
