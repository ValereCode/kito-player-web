import type Hls from 'hls.js';
import type { ErrorData, HlsConfig, LevelSwitchedData, ManifestParsedData } from 'hls.js';
import { connectionInfo, deviceMemory } from '../core/env';
import { clamp } from '../core/time';
import type { KitoLevel } from '../types';
import type { EngineCallbacks, MediaEngine } from './engine';
import { qualityLabel, type ResolvedSource } from './sources';

type HlsCtor = typeof Hls;

export interface HlsEngineOptions {
  /** Extra hls.js configuration, merged last. */
  config?: Record<string, unknown> | null;
  /** Height chosen earlier by the user (fixed quality), 0/undefined = automatic. */
  preferredHeight?: number;
}

/** Streams that rely on alternate audio or subtitle renditions need the full hls.js build. */
export function needsFullBuild(master: string): boolean {
  return /#EXT-X-MEDIA:[^\n]*TYPE=(?:AUDIO|SUBTITLES)/i.test(master);
}

async function importHls(full: boolean): Promise<HlsCtor> {
  const mod = full ? await import('hls.js') : await import('hls.js/light');
  return (mod as unknown as { default: HlsCtor }).default;
}

/** Fetches the master playlist in parallel with the hls.js import; hls.js then reads it from the HTTP cache. */
async function prefetch(url: string): Promise<string> {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    return res.ok ? await res.text() : '';
  } catch {
    return '';
  }
}

export class HlsEngine implements MediaEngine {
  readonly kind = 'hls' as const;
  readonly #video: HTMLVideoElement;
  readonly #source: ResolvedSource;
  readonly #cb: EngineCallbacks;
  readonly #opts: HlsEngineOptions;
  #Hls: HlsCtor | null = null;
  #hls: Hls | null = null;
  #destroyed = false;
  #full = false;
  #netRetries = 0;
  #mediaRecoveries = 0;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(video: HTMLVideoElement, source: ResolvedSource, cb: EngineCallbacks, opts: HlsEngineOptions = {}) {
    this.#video = video;
    this.#source = source;
    this.#cb = cb;
    this.#opts = opts;
  }

  async load(startTime: number): Promise<void> {
    const url = this.#source.src;
    const lightImport = importHls(false);
    lightImport.catch(() => undefined);
    const master = await prefetch(url);
    if (this.#destroyed) return;
    this.#full = needsFullBuild(master);
    let HlsClass: HlsCtor;
    try {
      HlsClass = this.#full ? await importHls(true) : await lightImport;
    } catch {
      if (!this.#destroyed) this.#cb.onFatal({ code: 'network', message: 'hls.js could not be loaded' });
      return;
    }
    if (this.#destroyed) return;
    if (!HlsClass.isSupported()) {
      this.#cb.onFatal({ code: 'unsupported', message: 'MediaSource is not supported' });
      return;
    }
    const hls = new HlsClass(this.#config(startTime));
    this.#Hls = HlsClass;
    this.#hls = hls;
    const { Events } = HlsClass;
    hls.on(Events.MANIFEST_PARSED, (_e, data: ManifestParsedData) => this.#onManifest(data));
    hls.on(Events.LEVEL_SWITCHED, (_e, data: LevelSwitchedData) => this.#cb.onLevelPlaying(data.level));
    hls.on(Events.FRAG_LOADED, () => (this.#netRetries = 0));
    hls.on(Events.ERROR, (_e, data: ErrorData) => this.#onError(data));
    hls.attachMedia(this.#video);
    hls.loadSource(url);
  }

  setLevel(index: number): void {
    const hls = this.#hls;
    if (!hls) return;
    if (index < 0) {
      // Back to ABR without flushing what is already buffered.
      hls.loadLevel = -1;
    } else {
      // Switch at the next fragment boundary (forward buffer flushed), like YouTube.
      hls.nextLevel = index;
    }
  }

  stats(): Record<string, string | number> {
    const hls = this.#hls;
    const HlsClass = this.#Hls;
    if (!hls || !HlsClass) return { engine: 'hls.js' };
    const level = hls.levels[hls.currentLevel];
    return {
      engine: `hls.js ${HlsClass.version}${this.#full ? '' : ' (light)'}`,
      bandwidth: `${Math.round(hls.bandwidthEstimate / 1000)} kb/s`,
      level: level ? `${level.height}p @ ${Math.round(level.bitrate / 1000)} kb/s` : '—',
      codecs: level ? [level.videoCodec, level.audioCodec].filter(Boolean).join(', ') : '—',
      abr: hls.autoLevelEnabled ? 'auto' : 'manuel',
    };
  }

  destroy(): void {
    this.#destroyed = true;
    clearTimeout(this.#retryTimer);
    this.#hls?.destroy();
    this.#hls = null;
  }

  #config(startTime: number): Partial<HlsConfig> {
    const conn = connectionInfo();
    const memory = deviceMemory();
    const user = this.#opts.config ?? {};
    const workerPath = typeof user['workerPath'] === 'string' ? user['workerPath'] : undefined;
    return {
      capLevelToPlayerSize: true,
      maxDevicePixelRatio: 2,
      startLevel: -1,
      startPosition: startTime > 0 ? startTime : -1,
      abrEwmaDefaultEstimate: conn.downlink ? clamp(conn.downlink * 1e6 * 0.8, 150_000, 20_000_000) : 500_000,
      startFragPrefetch: true,
      maxBufferLength: 30,
      backBufferLength: memory !== undefined && memory <= 2 ? 10 : 30,
      // The ESM build can only spawn its worker from an explicit workerPath.
      enableWorker: !!workerPath,
      ...(user as Partial<HlsConfig>),
    };
  }

  #onManifest(data: ManifestParsedData): void {
    const hls = this.#hls;
    if (!hls) return;
    const levels: KitoLevel[] = data.levels.map((l, index) => ({
      index,
      height: l.height || 0,
      width: l.width || 0,
      bitrate: l.bitrate || 0,
      label: qualityLabel(l.height || 0) || `${Math.round((l.bitrate || 0) / 1000)} kb/s`,
    }));
    this.#cb.onLevels(levels);
    const preferred = this.#opts.preferredHeight;
    if (preferred) {
      const idx = levels.findIndex((l) => l.height === preferred);
      if (idx >= 0) hls.currentLevel = idx;
    }
    if (connectionInfo().saveData) {
      let cap = -1;
      levels.forEach((l) => {
        if (l.height && l.height <= 480 && (cap < 0 || l.height > (levels[cap]?.height ?? 0))) cap = l.index;
      });
      if (cap >= 0) hls.autoLevelCapping = cap;
    }
  }

  #onError(data: ErrorData): void {
    const hls = this.#hls;
    const HlsClass = this.#Hls;
    if (!data.fatal || !hls || !HlsClass) return;
    const { ErrorTypes, ErrorDetails } = HlsClass;
    if (data.type === ErrorTypes.NETWORK_ERROR) {
      const manifest =
        data.details === ErrorDetails.MANIFEST_LOAD_ERROR ||
        data.details === ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
        data.details === ErrorDetails.MANIFEST_PARSING_ERROR;
      if (!manifest && this.#netRetries < 3) {
        this.#netRetries++;
        clearTimeout(this.#retryTimer);
        this.#retryTimer = setTimeout(() => this.#hls?.startLoad(), 1000 * this.#netRetries);
        return;
      }
      this.#cb.onFatal({ code: 'network', message: data.details });
      return;
    }
    if (data.type === ErrorTypes.MEDIA_ERROR) {
      if (this.#mediaRecoveries === 0) {
        this.#mediaRecoveries++;
        hls.recoverMediaError();
        return;
      }
      if (this.#mediaRecoveries === 1) {
        this.#mediaRecoveries++;
        hls.swapAudioCodec();
        hls.recoverMediaError();
        return;
      }
      this.#cb.onFatal({ code: 'decode', message: data.details });
      return;
    }
    this.#cb.onFatal({ code: 'unknown', message: data.details });
  }
}
