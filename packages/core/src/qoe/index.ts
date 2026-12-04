/**
 * Quality-of-experience collector usable on ANY <video> (Kito, Videogular, native…),
 * so benchmarks measure every player the same way. Can also feed production telemetry.
 */

export interface QoeOptions {
  /** Reference time (performance.now()) for the time-to-first-frame. Defaults to the call time. */
  origin?: number;
}

export interface QoeReport {
  /** Time to first frame from `origin`, in ms (null until a frame was shown). */
  ttffMs: number | null;
  /** Rebuffering events after the first frame, seeks excluded. */
  stalls: number;
  stallMs: number;
  seeks: number;
  /** Latency between each seek and the next presented frame, in ms. */
  seekLatenciesMs: number[];
  droppedFrames: number;
  totalFrames: number;
  /** Changes of decoded height during playback. */
  qualitySwitches: number;
  /** Media time played at each decoded height, in ms. */
  timeAtHeightMs: Record<string, number>;
  playedMs: number;
  /** Weighted average decoded height (0 when nothing was played). */
  averageHeight: number;
}

export interface QoeObserver {
  report(): QoeReport;
  dispose(): void;
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number) => void) => number;
};

export function observeQoe(video: HTMLVideoElement, options: QoeOptions = {}): QoeObserver {
  const origin = options.origin ?? performance.now();
  const v = video as FrameCallbackVideo;
  const ac = new AbortController();
  const on = (type: string, fn: () => void): void => video.addEventListener(type, fn, { signal: ac.signal });
  const quality = (): { dropped: number; total: number } => {
    const q = typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;
    return { dropped: q?.droppedVideoFrames ?? 0, total: q?.totalVideoFrames ?? 0 };
  };
  const base = quality();

  let firstFrameAt: number | null = null;
  let stalls = 0;
  let stallMs = 0;
  let stallStart: number | null = null;
  let seeks = 0;
  let seekStart: number | null = null;
  const seekLatencies: number[] = [];
  let qualitySwitches = 0;
  let lastHeight = 0;
  const timeAtHeight: Record<string, number> = {};
  let playedMs = 0;
  let lastMediaTime: number | null = null;

  const onFrame = (now: number): void => {
    if (firstFrameAt === null) firstFrameAt = now;
    if (seekStart !== null) {
      seekLatencies.push(Math.max(0, now - seekStart));
      seekStart = null;
    }
  };
  const watchNextFrame = (): void => {
    if (typeof v.requestVideoFrameCallback === 'function') v.requestVideoFrameCallback((now) => onFrame(now));
  };
  watchNextFrame();

  on('playing', () => {
    const now = performance.now();
    if (firstFrameAt === null && typeof v.requestVideoFrameCallback !== 'function') firstFrameAt = now;
    if (stallStart !== null) {
      stalls++;
      stallMs += now - stallStart;
      stallStart = null;
    }
  });
  on('waiting', () => {
    if (firstFrameAt !== null && !video.seeking && seekStart === null && stallStart === null) stallStart = performance.now();
  });
  on('seeking', () => {
    seeks++;
    seekStart = performance.now();
    stallStart = null;
    lastMediaTime = null;
  });
  on('seeked', () => {
    if (typeof v.requestVideoFrameCallback === 'function') watchNextFrame();
    else if (seekStart !== null) {
      seekLatencies.push(performance.now() - seekStart);
      seekStart = null;
    }
  });
  on('resize', () => {
    if (lastHeight && video.videoHeight && video.videoHeight !== lastHeight) qualitySwitches++;
    lastHeight = video.videoHeight;
  });
  on('timeupdate', () => {
    const t = video.currentTime;
    if (lastMediaTime !== null && !video.paused) {
      const dt = t - lastMediaTime;
      if (dt > 0 && dt < 2) {
        const ms = (dt * 1000) / (video.playbackRate || 1);
        playedMs += ms;
        const key = String(video.videoHeight || 0);
        timeAtHeight[key] = (timeAtHeight[key] ?? 0) + ms;
      }
    }
    lastMediaTime = t;
  });

  return {
    report(): QoeReport {
      const q = quality();
      let weighted = 0;
      for (const [height, ms] of Object.entries(timeAtHeight)) weighted += Number(height) * ms;
      return {
        ttffMs: firstFrameAt === null ? null : Math.max(0, firstFrameAt - origin),
        stalls,
        stallMs: stallMs + (stallStart !== null ? performance.now() - stallStart : 0),
        seeks,
        seekLatenciesMs: [...seekLatencies],
        droppedFrames: q.dropped - base.dropped,
        totalFrames: q.total - base.total,
        qualitySwitches,
        timeAtHeightMs: { ...timeAtHeight },
        playedMs,
        averageHeight: playedMs > 0 ? weighted / playedMs : 0,
      };
    },
    dispose(): void {
      ac.abort();
    },
  };
}
