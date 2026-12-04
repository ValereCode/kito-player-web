import type { CaptionTrackInfo } from '../core/state';
import type { KitoTextTrack } from '../types';
import { cueToFragment } from './vtt';

export interface CaptionsCallbacks {
  onTracks(tracks: CaptionTrackInfo[]): void;
  onActive(index: number): void;
}

/**
 * Loads WebVTT files with fetch (CORS) and exposes them as <track> elements backed by blob URLs,
 * so they can be removed when the source changes and need no `crossorigin` on the video.
 * Cues are rendered by the player (never through innerHTML).
 */
export class CaptionsController {
  readonly #video: HTMLVideoElement;
  readonly #container: HTMLElement;
  readonly #cb: CaptionsCallbacks;
  #ac: AbortController | null = null;
  #elements: HTMLTrackElement[] = [];
  #urls: string[] = [];
  #meta: KitoTextTrack[] = [];
  #active = -1;
  #lastActive = -1;

  constructor(video: HTMLVideoElement, container: HTMLElement, cb: CaptionsCallbacks) {
    this.#video = video;
    this.#container = container;
    this.#cb = cb;
  }

  get active(): number {
    return this.#active;
  }

  get lastActive(): number {
    return this.#lastActive;
  }

  langOf(index: number): string | null {
    return this.#meta[index]?.srclang ?? null;
  }

  /**
   * @param preferred language to select, `null` for off, `undefined` to honour `default` tracks.
   */
  async load(list: readonly KitoTextTrack[], preferred: string | null | undefined): Promise<void> {
    this.clear();
    if (!list.length) return;
    const ac = (this.#ac = new AbortController());
    const results = await Promise.all(
      list.map(async (track) => {
        try {
          const res = await fetch(track.src, { signal: ac.signal, credentials: 'omit' });
          return res.ok ? { track, text: await res.text() } : null;
        } catch {
          return null;
        }
      }),
    );
    if (ac.signal.aborted) return;
    for (const result of results) {
      if (!result) continue;
      const url = URL.createObjectURL(new Blob([result.text], { type: 'text/vtt' }));
      const el = document.createElement('track');
      el.kind = result.track.kind ?? 'subtitles';
      el.label = result.track.label;
      el.srclang = result.track.srclang;
      el.src = url;
      this.#video.appendChild(el);
      el.track.mode = 'disabled';
      this.#elements.push(el);
      this.#urls.push(url);
      this.#meta.push(result.track);
    }
    this.#cb.onTracks(this.#meta.map((t, index) => ({ index, label: t.label, lang: t.srclang })));
    let initial = -1;
    if (preferred) initial = this.#meta.findIndex((t) => t.srclang === preferred);
    else if (preferred === undefined) initial = this.#meta.findIndex((t) => t.default);
    this.select(initial);
  }

  select(index: number): void {
    const target = index >= 0 && index < this.#elements.length ? index : -1;
    this.#elements.forEach((el, i) => {
      el.track.mode = i === target ? 'hidden' : 'disabled';
      el.track.oncuechange = i === target ? () => this.#render(el.track) : null;
    });
    this.#active = target;
    if (target >= 0) this.#lastActive = target;
    this.#container.replaceChildren();
    const el = this.#elements[target];
    if (el) this.#render(el.track);
    this.#cb.onActive(target);
  }

  clear(): void {
    this.#ac?.abort();
    this.#ac = null;
    for (const el of this.#elements) {
      el.track.oncuechange = null;
      el.remove();
    }
    for (const url of this.#urls) URL.revokeObjectURL(url);
    this.#elements = [];
    this.#urls = [];
    this.#meta = [];
    this.#active = -1;
    this.#lastActive = -1;
    this.#container.replaceChildren();
    this.#cb.onTracks([]);
    this.#cb.onActive(-1);
  }

  #render(track: TextTrack): void {
    const doc = this.#container.ownerDocument;
    const nodes: HTMLElement[] = [];
    const cues = track.activeCues;
    if (cues) {
      for (let i = 0; i < cues.length; i++) {
        const cue = cues[i] as VTTCue | undefined;
        if (!cue) continue;
        const span = doc.createElement('span');
        span.className = 'cue';
        span.append(cueToFragment(doc, cue.text));
        nodes.push(span);
      }
    }
    this.#container.replaceChildren(...nodes);
  }
}
