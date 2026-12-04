import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  NgZone,
  numberAttribute,
  output,
  PLATFORM_ID,
  viewChild,
} from '@angular/core';
import {
  defineKitoPlayer,
  type KitoChapter,
  type KitoDictionary,
  type KitoErrorDetail,
  type KitoKeyboardMode,
  type KitoNextDetail,
  type KitoNextItem,
  type KitoPlayerElement,
  type KitoPrefer,
  type KitoQualityChangeDetail,
  type KitoReadyDetail,
  type KitoSource,
  type KitoTextTrack,
} from 'kito-player-web';

export interface KitoTimeUpdate {
  currentTime: number;
  duration: number;
}

/**
 * Angular wrapper of `<kito-player>`.
 *
 * - Standalone, OnPush, zoneless-friendly: media listeners are registered outside the Angular zone
 *   and only the (throttled) outputs re-enter it, so playback never triggers change detection at 60 Hz.
 * - Consumers need no CUSTOM_ELEMENTS_SCHEMA.
 *
 * ```html
 * <ngx-kito-player [sources]="sources()" [poster]="poster()" videoTitle="Leçon 1"
 *                  [resumeKey]="id()" [(theater)]="theater" (ended)="markDone()" />
 * ```
 */
@Component({
  selector: 'ngx-kito-player',
  exportAs: 'kitoPlayer',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { ngSkipHydration: 'true' },
  styles: `
    :host {
      display: block;
    }
    kito-player {
      width: 100%;
    }
  `,
  template: `
    <kito-player
      #player
      [sources]="sources()"
      [poster]="poster()"
      [videoTitle]="videoTitle()"
      [storyboard]="storyboard()"
      [chapters]="chapters()"
      [captions]="captions()"
      [startTime]="startTime()"
      [autoplay]="autoplay()"
      [attr.muted]="muted() ? '' : null"
      [loop]="loop()"
      [preload]="preload()"
      [keyboard]="keyboard()"
      [lang]="lang() ?? ''"
      [resumeKey]="resumeKey()"
      [theater]="theater()"
      [prefer]="prefer()"
      [lazy]="lazy()"
      [ambient]="ambient()"
      [shareUrl]="shareUrl()"
      [noPrefs]="noPrefs()"
      [next]="next()"
      [hlsConfig]="hlsConfig()"
      [i18n]="i18n()"
    ></kito-player>
  `,
})
export class KitoPlayerComponent {
  /** Ordered sources (the player falls back to the next one on a fatal error). */
  readonly sources = input<KitoSource[] | null>(null);
  readonly poster = input<string | null>(null);
  readonly videoTitle = input<string | null>(null);
  /** WebVTT thumbnails URL (hover previews). */
  readonly storyboard = input<string | null>(null);
  /** Chapters array or WebVTT chapters URL. */
  readonly chapters = input<KitoChapter[] | string | null>(null);
  readonly captions = input<KitoTextTrack[] | null>(null);
  readonly startTime = input<number | null, unknown>(null, { transform: (v: unknown) => (v === null || v === undefined || v === '' ? null : numberAttribute(v)) });
  readonly autoplay = input(false, { transform: booleanAttribute });
  readonly muted = input(false, { transform: booleanAttribute });
  readonly loop = input(false, { transform: booleanAttribute });
  readonly preload = input<'none' | 'metadata' | 'auto'>('metadata');
  readonly keyboard = input<KitoKeyboardMode>('focus');
  readonly lang = input<string | null>(null);
  readonly resumeKey = input<string | null>(null);
  readonly prefer = input<KitoPrefer>('auto');
  readonly lazy = input(false, { transform: booleanAttribute });
  readonly ambient = input(false, { transform: booleanAttribute });
  readonly shareUrl = input<string | null>(null);
  readonly noPrefs = input(false, { transform: booleanAttribute });
  readonly next = input<KitoNextItem | null>(null);
  readonly hlsConfig = input<Record<string, unknown> | null>(null);
  readonly i18n = input<Partial<KitoDictionary> | null>(null);
  /** Minimum delay between two `timeUpdate` emissions, in ms. */
  readonly timeUpdateInterval = input(1000, { transform: numberAttribute });

  /** Two-way bindable: `[(theater)]="theater"`. */
  readonly theater = model(false);

  readonly ready = output<KitoReadyDetail>();
  readonly play = output<void>();
  readonly pause = output<void>();
  readonly ended = output<void>();
  readonly timeUpdate = output<KitoTimeUpdate>();
  readonly durationChange = output<number>();
  readonly qualityChange = output<KitoQualityChangeDetail>();
  readonly fullscreenChange = output<boolean>();
  readonly pipChange = output<boolean>();
  readonly playerError = output<KitoErrorDetail>();
  /** The user (or the end-screen countdown) asked for the next video. */
  readonly nextRequest = output<KitoNextDetail>();

  private readonly playerRef = viewChild.required<ElementRef<KitoPlayerElement>>('player');
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // Define the custom element before the template creates it, so it is upgraded immediately.
    if (isPlatformBrowser(inject(PLATFORM_ID))) defineKitoPlayer();
    afterNextRender(() => this.wire());
  }

  /** The underlying `<kito-player>` element (full imperative API). */
  get element(): KitoPlayerElement {
    return this.playerRef().nativeElement;
  }

  playVideo(): Promise<void> {
    return this.element.play();
  }

  pauseVideo(): void {
    this.element.pause();
  }

  togglePlay(): void {
    this.element.togglePlay();
  }

  seek(seconds: number): void {
    this.element.seek(seconds);
  }

  toggleFullscreen(): Promise<void> {
    return this.element.toggleFullscreen();
  }

  private wire(): void {
    const el = this.element;
    const ac = new AbortController();
    this.destroyRef.onDestroy(() => ac.abort());
    const emit = (fn: () => void): void => this.zone.run(fn);
    this.zone.runOutsideAngular(() => {
      const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void): void =>
        el.addEventListener(type, fn, { signal: ac.signal });
      on('kito-ready', (e) => emit(() => this.ready.emit(e.detail)));
      on('play', () => emit(() => this.play.emit()));
      on('pause', () => emit(() => this.pause.emit()));
      on('ended', () => emit(() => this.ended.emit()));
      on('durationchange', () => emit(() => this.durationChange.emit(el.duration)));
      on('kito-qualitychange', (e) => emit(() => this.qualityChange.emit(e.detail)));
      on('kito-fullscreenchange', (e) => emit(() => this.fullscreenChange.emit(e.detail.fullscreen)));
      on('kito-pipchange', (e) => emit(() => this.pipChange.emit(e.detail.pip)));
      on('kito-error', (e) => emit(() => this.playerError.emit(e.detail)));
      on('kito-next', (e) => emit(() => this.nextRequest.emit(e.detail)));
      on('kito-theaterchange', (e) => {
        if (e.detail.theater !== this.theater()) emit(() => this.theater.set(e.detail.theater));
      });
      let last = -Infinity;
      on('timeupdate', () => {
        const now = performance.now();
        if (now - last < this.timeUpdateInterval()) return;
        last = now;
        emit(() => this.timeUpdate.emit({ currentTime: el.currentTime, duration: el.duration }));
      });
    });
  }
}
