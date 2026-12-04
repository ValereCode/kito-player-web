import type { KitoChapter } from '../types';

/** Binary search of the cue covering `time` (falls back to the closest previous cue). */
export function findCueIndex<T extends { start: number; end: number }>(cues: readonly T[], time: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid]!;
    if (cue.start <= time) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/** Index of the chapter containing `time` (-1 before the first chapter). */
export function chapterIndexAt(chapters: readonly KitoChapter[], time: number): number {
  let idx = -1;
  for (let i = 0; i < chapters.length; i++) {
    if ((chapters[i]?.start ?? Infinity) <= time) idx = i;
    else break;
  }
  return idx;
}

export interface StoryboardFrame {
  start: number;
  end: number;
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
