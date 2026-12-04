import type { KitoEngineKind, KitoErrorCode, KitoLevel, KitoPrefer } from '../types';
import type { SourceKind } from './sources';

export interface EngineFailure {
  code: KitoErrorCode;
  message: string;
}

export interface EngineCallbacks {
  /** Available qualities (empty when the engine cannot switch). */
  onLevels(levels: KitoLevel[]): void;
  /** Level actually being played (index in the level list, -1 when unknown). */
  onLevelPlaying(index: number): void;
  /** Unrecoverable error: the player moves on to the next source. */
  onFatal(failure: EngineFailure): void;
}

export interface MediaEngine {
  readonly kind: KitoEngineKind;
  /** Attaches the source to the video element. Resolves once loading has started. */
  load(startTime: number): Promise<void>;
  /** Selects a level; -1 enables automatic selection. */
  setLevel(index: number): void;
  /** Engine-specific diagnostics for the stats panel. */
  stats(): Record<string, string | number>;
  destroy(): void;
}

export interface EngineEnvironment {
  mse: boolean;
  nativeHls: boolean;
  iphone: boolean;
}

export type EngineChoice = 'hls' | 'native' | 'unsupported';

/**
 * Picks the engine for a source.
 *
 * MediaSource is tested first on purpose: Chrome/Edge 142+ answer "maybe" to
 * `canPlayType('application/vnd.apple.mpegurl')`, and native playback would lose the quality menu.
 * On iPhone, native HLS is preferred by default (AirPlay, native full screen, battery).
 */
export function pickEngine(kind: SourceKind, env: EngineEnvironment, prefer: KitoPrefer = 'auto'): EngineChoice {
  if (kind === 'file') return 'native';
  if (prefer === 'native' && env.nativeHls) return 'native';
  if (prefer !== 'mse' && env.iphone && env.nativeHls) return 'native';
  if (env.mse) return 'hls';
  if (env.nativeHls) return 'native';
  return 'unsupported';
}

/** Maps a MediaError code to a Kito error code. */
export function mediaErrorCode(error: MediaError | null): KitoErrorCode {
  switch (error?.code) {
    case 1:
      return 'aborted';
    case 2:
      return 'network';
    case 3:
      return 'decode';
    case 4:
      return 'unsupported';
    default:
      return 'unknown';
  }
}
