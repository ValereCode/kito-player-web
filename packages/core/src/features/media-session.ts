/** Media Session (lock screen / headset controls). Lazily loaded on the first play. */

export interface MediaSessionHost {
  title: string;
  poster: string | null;
  hasNext: boolean;
  play(): void;
  pause(): void;
  seekBy(seconds: number): void;
  seek(time: number): void;
  next(): void;
}

const ACTIONS: MediaSessionAction[] = ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'nexttrack'];

const available = (): boolean => typeof navigator !== 'undefined' && 'mediaSession' in navigator;

/** Publishes metadata and action handlers. Returns true when the session is now owned by this player. */
export function syncMediaSession(host: MediaSessionHost): boolean {
  if (!available()) return false;
  const session = navigator.mediaSession;
  try {
    if (typeof MediaMetadata !== 'undefined') {
      session.metadata = new MediaMetadata({ title: host.title, artwork: host.poster ? [{ src: host.poster }] : [] });
    }
    const handlers: Record<string, MediaSessionActionHandler | null> = {
      play: () => host.play(),
      pause: () => host.pause(),
      seekbackward: (details) => host.seekBy(-(details.seekOffset ?? 10)),
      seekforward: (details) => host.seekBy(details.seekOffset ?? 10),
      seekto: (details) => {
        if (typeof details.seekTime === 'number') host.seek(details.seekTime);
      },
      nexttrack: host.hasNext ? () => host.next() : null,
    };
    for (const action of ACTIONS) {
      try {
        session.setActionHandler(action, handlers[action] ?? null);
      } catch {
        /* action not supported by this browser */
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function setPlaybackState(paused: boolean): void {
  if (available()) navigator.mediaSession.playbackState = paused ? 'paused' : 'playing';
}

export function syncPositionState(duration: number, playbackRate: number, position: number): void {
  if (!available() || !(duration > 0) || position > duration) return;
  try {
    navigator.mediaSession.setPositionState?.({ duration, playbackRate: playbackRate || 1, position });
  } catch {
    /* invalid state: ignore */
  }
}

export function releaseMediaSession(): void {
  if (!available()) return;
  const session = navigator.mediaSession;
  session.metadata = null;
  for (const action of ACTIONS) {
    try {
      session.setActionHandler(action, null);
    } catch {
      /* ignore */
    }
  }
}
