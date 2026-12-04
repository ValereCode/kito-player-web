/**
 * Public types of Kito Player.
 */

/** A media source. The player tries sources in order and falls back to the next one on a fatal error. */
export interface KitoSource {
  src: string;
  /**
   * MIME type (`application/x-mpegurl`, `video/mp4`…) or the shortcuts `hls` / `file`.
   * Inferred from the URL when omitted.
   */
  type?: string;
  /**
   * Progressive files that declare a height are offered as alternative qualities of each other
   * (switching keeps the position and the play/pause state).
   */
  height?: number;
  width?: number;
  /** Menu label; defaults to `${height}p`. */
  label?: string;
  /** Bits per second, informative. */
  bitrate?: number;
}

export interface KitoTextTrack {
  /** URL of a WebVTT file (fetched with CORS). */
  src: string;
  srclang: string;
  label: string;
  kind?: 'subtitles' | 'captions';
  default?: boolean;
}

export interface KitoChapter {
  /** Start time in seconds. */
  start: number;
  title: string;
}

export interface KitoNextItem {
  title: string;
  poster?: string;
  /** Seconds before `kito-next` fires automatically at the end. 0 disables the countdown. Default 8. */
  countdown?: number;
}

export interface KitoLevel {
  /** Index in the engine's level list. */
  index: number;
  height: number;
  width: number;
  bitrate: number;
  label: string;
}

export type KitoKeyboardMode = 'focus' | 'page' | 'none';
export type KitoPrefer = 'auto' | 'mse' | 'native';
export type KitoEngineKind = 'native' | 'hls';

export type KitoErrorCode = 'network' | 'decode' | 'unsupported' | 'aborted' | 'unknown';

export interface KitoErrorDetail {
  code: KitoErrorCode;
  message: string;
  /** True when no source could be played (the error overlay is shown). */
  fatal: boolean;
  source?: string;
}

export interface KitoQualityChangeDetail {
  /** Selected level, -1 for automatic. */
  level: number;
  auto: boolean;
  /** Height currently played (0 if unknown). */
  height: number;
}

export interface KitoReadyDetail {
  engine: KitoEngineKind;
  duration: number;
  levels: KitoLevel[];
}

export interface KitoTheaterChangeDetail {
  theater: boolean;
}

export interface KitoFullscreenChangeDetail {
  fullscreen: boolean;
}

export interface KitoPipChangeDetail {
  pip: boolean;
}

export interface KitoNextDetail {
  /** True when fired by the end-screen countdown, false when the user clicked. */
  auto: boolean;
}

/** Strings displayed by the player. Every key can be overridden through the `i18n` property. */
export interface KitoDictionary {
  play: string;
  pause: string;
  replay: string;
  next: string;
  mute: string;
  unmute: string;
  volume: string;
  settings: string;
  speed: string;
  normal: string;
  custom: string;
  quality: string;
  auto: string;
  subtitles: string;
  off: string;
  chapters: string;
  theater: string;
  defaultView: string;
  fullscreen: string;
  exitFullscreen: string;
  pip: string;
  exitPip: string;
  seekBack: string;
  seekForward: string;
  seconds: string;
  progress: string;
  loading: string;
  tapToUnmute: string;
  errorTitle: string;
  errorNetwork: string;
  errorDecode: string;
  errorUnsupported: string;
  retry: string;
  upNext: string;
  playNow: string;
  cancel: string;
  resumed: string;
  loop: string;
  stats: string;
  shortcuts: string;
  close: string;
  ambient: string;
  copyUrl: string;
  copyUrlAtTime: string;
  copied: string;
  hours: string;
  minutes: string;
  secondsLong: string;
  of: string;
  jumpTo: string;
  frameByFrame: string;
  slowerFaster: string;
  startEnd: string;
}

export interface KitoPlayerEventMap {
  'kito-ready': CustomEvent<KitoReadyDetail>;
  'kito-qualitychange': CustomEvent<KitoQualityChangeDetail>;
  'kito-theaterchange': CustomEvent<KitoTheaterChangeDetail>;
  'kito-fullscreenchange': CustomEvent<KitoFullscreenChangeDetail>;
  'kito-pipchange': CustomEvent<KitoPipChangeDetail>;
  'kito-error': CustomEvent<KitoErrorDetail>;
  'kito-next': CustomEvent<KitoNextDetail>;
}
