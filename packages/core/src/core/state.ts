import type { KitoChapter, KitoEngineKind, KitoErrorDetail, KitoLevel, KitoNextItem } from '../types';

export interface CaptionTrackInfo {
  index: number;
  label: string;
  lang: string;
}

export type MenuPanel = 'main' | 'speed' | 'quality' | 'captions' | 'chapters';

export interface PlayerState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  engine: KitoEngineKind | null;
  /** First playback happened (poster hidden, big play button gone). */
  started: boolean;
  paused: boolean;
  ended: boolean;
  /** Spinner visible (waiting for more than 300 ms). */
  buffering: boolean;
  seeking: boolean;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  muted: boolean;
  rate: number;
  loop: boolean;
  levels: KitoLevel[];
  /** Selected level, -1 = automatic. */
  level: number;
  /** Level actually played, -1 = unknown. */
  playingLevel: number;
  /** Height of the decoded frames (videoHeight). */
  videoHeight: number;
  tracks: CaptionTrackInfo[];
  track: number;
  chapters: KitoChapter[];
  controls: boolean;
  idle: boolean;
  menu: MenuPanel | null;
  fullscreen: boolean;
  pip: boolean;
  pipSupported: boolean;
  theater: boolean;
  scrubbing: boolean;
  autoplayMuted: boolean;
  error: KitoErrorDetail | null;
  touch: boolean;
  next: KitoNextItem | null;
  ambient: boolean;
  remaining: boolean;
}

export function initialState(): PlayerState {
  return {
    status: 'idle',
    engine: null,
    started: false,
    paused: true,
    ended: false,
    buffering: false,
    seeking: false,
    currentTime: 0,
    duration: 0,
    bufferedEnd: 0,
    volume: 1,
    muted: false,
    rate: 1,
    loop: false,
    levels: [],
    level: -1,
    playingLevel: -1,
    videoHeight: 0,
    tracks: [],
    track: -1,
    chapters: [],
    controls: true,
    idle: false,
    menu: null,
    fullscreen: false,
    pip: false,
    pipSupported: false,
    theater: false,
    scrubbing: false,
    autoplayMuted: false,
    error: null,
    touch: false,
    next: null,
    ambient: false,
    remaining: false,
  };
}
