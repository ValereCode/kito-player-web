import { observeQoe, type QoeObserver, type QoeReport } from 'kito-player-web/qoe';

/**
 * Hook read by the Playwright bench (bench/run.mjs): the same QoE collector
 * is attached to the <video> of whichever player is mounted.
 */
export interface BenchHook {
  player: 'kito' | 'videogular';
  /** performance.now() when the source was handed to the player. */
  sourceSetAt: number;
  video: HTMLVideoElement;
  report(): QoeReport & { ttffFromSourceMs: number | null; jsHeapMb: number | null };
}

export function exposeBench(player: BenchHook['player'], video: HTMLVideoElement, sourceSetAt: number): QoeObserver {
  // origin 0 = navigation start, so ttffMs is the time to first frame from navigation.
  const qoe = observeQoe(video, { origin: 0 });
  const hook: BenchHook = {
    player,
    sourceSetAt,
    video,
    report: () => {
      const r = qoe.report();
      const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return {
        ...r,
        ttffFromSourceMs: r.ttffMs === null ? null : Math.max(0, r.ttffMs - sourceSetAt),
        jsHeapMb: memory ? Math.round((memory.usedJSHeapSize / 1048576) * 10) / 10 : null,
      };
    },
  };
  (window as unknown as { __bench?: BenchHook }).__bench = hook;
  return qoe;
}
