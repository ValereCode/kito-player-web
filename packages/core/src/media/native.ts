import type { KitoLevel } from '../types';
import { mediaErrorCode, type EngineCallbacks, type MediaEngine } from './engine';
import { qualityLabel, type ResolvedSource } from './sources';

/**
 * Progressive files (MP4/WebM) and native HLS (Safari/iPhone).
 * A group of progressive files with heights is exposed as manual qualities.
 */
export class NativeEngine implements MediaEngine {
  readonly kind = 'native' as const;
  readonly #video: HTMLVideoElement;
  readonly #group: readonly ResolvedSource[];
  readonly #cb: EngineCallbacks;
  readonly #ac = new AbortController();
  #index: number;
  #switching = false;

  constructor(video: HTMLVideoElement, group: readonly ResolvedSource[], initialIndex: number, cb: EngineCallbacks) {
    this.#video = video;
    this.#group = group;
    this.#index = Math.min(Math.max(initialIndex, 0), group.length - 1);
    this.#cb = cb;
    video.addEventListener(
      'error',
      () => {
        // Errors raised while tearing down or switching are not fatal.
        if (this.#ac.signal.aborted || !video.error) return;
        this.#cb.onFatal({ code: mediaErrorCode(video.error), message: video.error.message || 'Media error' });
      },
      { signal: this.#ac.signal },
    );
  }

  async load(startTime: number): Promise<void> {
    const levels: KitoLevel[] =
      this.#group.length > 1
        ? this.#group.map((s, index) => ({
            index,
            height: s.height ?? 0,
            width: s.width ?? 0,
            bitrate: s.bitrate ?? 0,
            label: s.label ?? qualityLabel(s.height ?? 0),
          }))
        : [];
    this.#cb.onLevels(levels);
    this.#attach(startTime, false);
  }

  setLevel(index: number): void {
    if (index < 0 || index >= this.#group.length || index === this.#index || this.#switching) return;
    const video = this.#video;
    const resume = !video.paused;
    const rate = video.playbackRate;
    this.#index = index;
    this.#attach(video.currentTime, resume, rate);
  }

  stats(): Record<string, string | number> {
    const src = this.#group[this.#index];
    return {
      engine: src?.kind === 'hls' ? 'HLS natif' : 'Fichier progressif',
      source: src?.label ?? qualityLabel(src?.height ?? 0) ?? '',
    };
  }

  destroy(): void {
    this.#ac.abort();
  }

  #attach(startTime: number, resume: boolean, rate?: number): void {
    const video = this.#video;
    const source = this.#group[this.#index];
    if (!source) return;
    this.#switching = true;
    if (startTime > 0 || rate) {
      video.addEventListener(
        'loadedmetadata',
        () => {
          if (startTime > 0) video.currentTime = startTime;
          if (rate) video.playbackRate = rate;
          if (resume) void video.play().catch(() => undefined);
        },
        { once: true, signal: this.#ac.signal },
      );
    }
    video.addEventListener('loadeddata', () => (this.#switching = false), { once: true, signal: this.#ac.signal });
    video.src = source.src;
    this.#cb.onLevelPlaying(this.#group.length > 1 ? this.#index : -1);
    if (resume && !(startTime > 0 || rate)) void video.play().catch(() => undefined);
  }
}
