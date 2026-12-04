import css from './styles/player.css?inline';
import { deepActiveElement, setIcon, type IconShape } from './core/dom';
import { canHover, isBrowser, isIPhone, mseSupported, nativeHlsSupported, prefersReducedMotion } from './core/env';
import { fmt, loadDictionary, needsDictionary, resolveDictionary } from './core/i18n';
import type { LazyHost } from './core/lazy-host';
import { clearResume, readKitoPrefs, readResume, writeKitoPrefs, writeResume, type KitoPrefs } from './core/prefs';
import { initialState, type MenuPanel, type PlayerState } from './core/state';
import { Store } from './core/store';
import { adoptExtraStyles } from './core/styles';
import { clamp, formatTime, speakTime } from './core/time';
import type { CaptionsController } from './features/captions';
import { chapterIndexAt, findCueIndex, type StoryboardFrame } from './features/cues';
import { keyToAction, shouldHandleKey, stepRate, type KeyAction } from './features/keyboard';
import type { ContextItem } from './lazy/context-menu';
import { pickEngine, type EngineCallbacks, type EngineEnvironment, type EngineFailure, type MediaEngine } from './media/engine';
import { NativeEngine } from './media/native';
import { normalizeSources, pickInitialQuality, qualityGroup, type ResolvedSource } from './media/sources';
import { icons } from './ui/icons';
import type { MenuContext } from './ui/menu';
import { buildTemplate, type Refs } from './ui/template';

/* Lazy chunks: the settings menu is prefetched when the browser is idle, VTT parsers and captions only when used. */
type MenuModule = typeof import('./ui/menu');
let menuModule: Promise<MenuModule> | null = null;
const loadMenu = (): Promise<MenuModule> => (menuModule ??= import('./ui/menu'));
const loadVtt = (): Promise<typeof import('./features/vtt')> => import('./features/vtt');
const loadMediaSession = (): Promise<typeof import('./features/media-session')> => import('./features/media-session');
/** The HLS engine and hls.js (light) are downloaded in parallel, only for HLS sources. */
const loadHlsEngine = (): Promise<typeof import('./media/hls')> => {
  void import('hls.js/light').catch(() => undefined);
  return import('./media/hls');
};
const whenIdle = (fn: () => void): void => {
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(fn, { timeout: 4000 });
  else setTimeout(fn, 1500);
};
import type {
  KitoChapter,
  KitoDictionary,
  KitoEngineKind,
  KitoErrorDetail,
  KitoKeyboardMode,
  KitoLevel,
  KitoNextItem,
  KitoPrefer,
  KitoSource,
  KitoTextTrack,
} from './types';

type WebkitVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
};
type WebkitDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type LockableOrientation = ScreenOrientation & { lock?: (orientation: string) => Promise<void>; unlock?: () => void };

interface Segment {
  start: number;
  end: number;
  el: HTMLDivElement;
  buf: HTMLDivElement;
  hover: HTMLDivElement;
  played: HTMLDivElement;
  p: number;
  b: number;
  h: number;
}

const BaseElement = (globalThis.HTMLElement ?? class {}) as typeof HTMLElement;

const OBSERVED = [
  'src',
  'poster',
  'video-title',
  'storyboard',
  'chapters',
  'start-time',
  'autoplay',
  'muted',
  'loop',
  'preload',
  'keyboard',
  'lang',
  'resume-key',
  'theater',
  'prefer',
  'lazy',
  'ambient',
  'crossorigin',
  'share-url',
  'no-prefs',
];

const ATTRIBUTE_DIRT: Record<string, string> = {
  src: 'source',
  poster: 'poster',
  'video-title': 'title',
  storyboard: 'storyboard',
  chapters: 'chapters',
  muted: 'muted',
  loop: 'loop',
  preload: 'preload',
  keyboard: 'keyboard',
  lang: 'lang',
  theater: 'theater',
  lazy: 'lazy',
  ambient: 'ambient',
  crossorigin: 'crossorigin',
};

const UPGRADABLE = [
  'sources',
  'src',
  'poster',
  'videoTitle',
  'storyboard',
  'chapters',
  'captions',
  'startTime',
  'autoplay',
  'muted',
  'loop',
  'preload',
  'keyboard',
  'resumeKey',
  'theater',
  'prefer',
  'lazy',
  'ambient',
  'crossOrigin',
  'shareUrl',
  'noPrefs',
  'next',
  'hlsConfig',
  'i18n',
  'volume',
  'playbackRate',
] as const;

let sharedSheet: CSSStyleSheet | null = null;

function adoptStyles(shadow: ShadowRoot): void {
  try {
    if ('adoptedStyleSheets' in shadow && typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype) {
      if (!sharedSheet) {
        sharedSheet = new CSSStyleSheet();
        sharedSheet.replaceSync(css);
      }
      shadow.adoptedStyleSheets = [sharedSheet];
      return;
    }
  } catch {
    /* fall back to a <style> element */
  }
  const style = document.createElement('style');
  style.textContent = css;
  shadow.append(style);
}

/* ---------- page-level keyboard shortcuts (keyboard="page") */
const pagePlayers = new Set<KitoPlayerElement>();
const pageHandlers = new WeakMap<KitoPlayerElement, (e: KeyboardEvent) => void>();
let lastActivePlayer: KitoPlayerElement | null = null;
let pageListenerInstalled = false;

function onPageKeydown(e: KeyboardEvent): void {
  if (!pagePlayers.size) return;
  const path = e.composedPath();
  for (const player of pagePlayers) if (path.includes(player)) return; // the player's own listener handles it
  const connected = [...pagePlayers].filter((p) => p.isConnected);
  const player = lastActivePlayer && connected.includes(lastActivePlayer) ? lastActivePlayer : connected[0];
  if (player) pageHandlers.get(player)?.(e);
}

function registerPagePlayer(player: KitoPlayerElement, handler: (e: KeyboardEvent) => void): void {
  pagePlayers.add(player);
  pageHandlers.set(player, handler);
  if (!pageListenerInstalled) {
    document.addEventListener('keydown', onPageKeydown);
    pageListenerInstalled = true;
  }
}

function unregisterPagePlayer(player: KitoPlayerElement): void {
  pagePlayers.delete(player);
  if (lastActivePlayer === player) lastActivePlayer = null;
}

function sameSources(a: readonly KitoSource[] | null, b: readonly KitoSource[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((s, i) => {
    const o = b[i];
    return !!o && s.src === o.src && s.type === o.type && s.height === o.height && s.width === o.width && s.label === o.label && s.bitrate === o.bitrate;
  });
}

function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function withTime(url: string, seconds: number): string {
  try {
    const u = new URL(url, location.href);
    u.searchParams.set('t', String(seconds));
    return u.href;
  } catch {
    return url;
  }
}

/**
 * `<kito-player>` — YouTube-like video player.
 *
 * @element kito-player
 * @attr src - Single source URL (MP4 or HLS). Use the `sources` property for fallbacks/qualities.
 * @attr poster - Image shown before playback.
 * @attr video-title - Title (full screen title bar, Media Session).
 * @attr storyboard - WebVTT thumbnails (`sprite.jpg#xywh=…`) for previews on the progress bar.
 * @attr chapters - WebVTT chapters URL (or set the `chapters` property to an array).
 * @attr start-time - Start position in seconds.
 * @attr autoplay - Starts playing (falls back to muted autoplay with an "unmute" chip).
 * @attr muted - Starts muted.
 * @attr loop - Loops the video.
 * @attr preload - none | metadata (default) | auto.
 * @attr keyboard - focus (default) | page | none.
 * @attr lang - fr (default) | en.
 * @attr resume-key - Remembers the position under this key and resumes from it.
 * @attr theater - Theater mode state (reflected, toggled with "t").
 * @attr prefer - auto (default) | mse | native — HLS engine preference.
 * @attr lazy - Waits until the player is near the viewport before loading.
 * @attr ambient - Enables the ambient glow option.
 * @attr crossorigin - Forwarded to the <video> (needed only for same-origin-policy features).
 * @attr share-url - Page URL offered in the context menu ("copy URL", "copy URL at current time").
 * @attr no-prefs - Do not read/write the shared preferences (volume, speed, quality, captions…).
 * @fires kito-ready - Source loaded (`{ engine, duration, levels }`).
 * @fires kito-qualitychange - Quality selected or switched (`{ level, auto, height }`).
 * @fires kito-theaterchange - `{ theater }`.
 * @fires kito-fullscreenchange - `{ fullscreen }`.
 * @fires kito-pipchange - `{ pip }`.
 * @fires kito-error - `{ code, message, fatal, source }`.
 * @fires kito-next - The user (or the end-screen countdown) asked for the next video (`{ auto }`).
 * @cssprop --kito-accent - Accent colour (progress, big play button, badges).
 * @cssprop --kito-font - Font family.
 * @cssprop --kito-radius - Corner radius of the player.
 * @cssprop --kito-controls-height - Height of the control bar.
 * @cssprop --kito-aspect-ratio - Reserved aspect ratio (default 16 / 9).
 * @csspart container - The clipped player box.
 * @csspart video - The <video> element.
 * @csspart controls - Bottom controls.
 * @csspart progress - Progress bar.
 */
export class KitoPlayerElement extends BaseElement {
  static get observedAttributes(): string[] {
    return OBSERVED;
  }

  readonly #refs: Refs;
  readonly #video: HTMLVideoElement;
  readonly #store = new Store<PlayerState>(initialState());
  /** Created on first use (captions are a lazy chunk). */
  #captions: CaptionsController | null = null;
  #captionsLoading: Promise<CaptionsController> | null = null;
  #dict: KitoDictionary = resolveDictionary(null);

  #sources: KitoSource[] | null = null;
  #captionList: KitoTextTrack[] = [];
  #chapterList: KitoChapter[] | null = null;
  #next: KitoNextItem | null = null;
  #hlsConfig: Record<string, unknown> | null = null;
  #i18n: Partial<KitoDictionary> | null = null;

  #dirty = new Set<string>();
  #commitQueued = false;

  #session: AbortController | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #intersectionObserver: IntersectionObserver | null = null;
  #onScreen = true;
  #nearViewport = false;

  #engine: MediaEngine | null = null;
  #resolved: ResolvedSource[] = [];
  #tried = new Set<number>();
  #loadToken = 0;
  #needsLoad = true;
  #pendingStart = 0;
  #lastFailure: EngineFailure | null = null;
  #readyEmitted = false;
  #autoplayPending = false;
  #autoMuted = false;
  #resumedFrom = 0;
  #activeResumeKey: string | null = null;
  #env: EngineEnvironment | null = null;

  #chaptersAC: AbortController | null = null;
  #storyboardAC: AbortController | null = null;
  #frames: StoryboardFrame[] = [];

  #segments: Segment[] = [];
  #segmentsKey = '';
  #raf = 0;
  #progressWidth = 0;
  #rootWidth = 0;
  #progressRect: DOMRect | null = null;
  #volumeRect: DOMRect | null = null;
  #scrubX = -1;
  #scrubTime = 0;
  #lastTimeKey = '';
  #lastChapter = -2;
  #previewKey = '';

  #hideTimer: ReturnType<typeof setTimeout> | undefined;
  #waitTimer: ReturnType<typeof setTimeout> | undefined;
  #pressTimer: ReturnType<typeof setTimeout> | undefined;
  #tapTimer: ReturnType<typeof setTimeout> | undefined;
  #prefsTimer: ReturnType<typeof setTimeout> | undefined;
  #prefsPatch: KitoPrefs | null = null;
  #overControls = false;
  #focusInControls = false;
  #menuFocus = false;
  #suppressClick = false;
  #pressStart: { x: number; y: number } | null = null;
  #boosting = false;
  #boostRate = 1;
  #lastPointerType = 'mouse';
  #lastTap = { zone: 0, at: 0 };
  #tapStreak = { zone: 0, at: 0 };
  #rippleDir = 0;
  #rippleSum = 0;
  #rippleAt = 0;
  #lastVolume = 1;
  #volumeDrag = false;
  #lastResumeSave = 0;
  #ownsMediaSession = false;
  #orientationLocked = false;
  #countdown: Animation | null = null;
  #overlayClose: (() => void) | null = null;
  #contextOpen = false;
  #ambientStop: (() => void) | null = null;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    adoptStyles(shadow);
    const { fragment, refs } = buildTemplate();
    shadow.append(fragment);
    this.#refs = refs;
    this.#video = refs.video;
    this.#bindRender();
    // Sliders must expose their value from the start (ARIA: aria-valuenow is required).
    this.#renderVolume(this.#store.state);
    this.#bindMedia();
    this.#bindControls();
    this.addEventListener('keydown', (e) => this.#handleKey(e, true));
    this.#applyDictionary();
    this.#store.set({ touch: !canHover() });
  }

  /* ================================================================ properties */

  /** Ordered sources: the player falls back to the next one on a fatal error. */
  get sources(): KitoSource[] | null {
    return this.#sources;
  }
  set sources(value: KitoSource[] | null) {
    const next = value?.length ? value.map((s) => ({ ...s })) : null;
    // Frameworks may hand over a new but identical array on every render: never reload for that.
    if (sameSources(this.#sources, next)) return;
    this.#sources = next;
    this.#queue('source');
  }

  get src(): string | null {
    return this.getAttribute('src');
  }
  set src(value: string | null) {
    this.#setAttr('src', value);
  }

  get poster(): string | null {
    return this.getAttribute('poster');
  }
  set poster(value: string | null) {
    this.#setAttr('poster', value);
  }

  get videoTitle(): string | null {
    return this.getAttribute('video-title');
  }
  set videoTitle(value: string | null) {
    this.#setAttr('video-title', value);
  }

  get storyboard(): string | null {
    return this.getAttribute('storyboard');
  }
  set storyboard(value: string | null) {
    this.#setAttr('storyboard', value);
  }

  /** Chapters as an array, or the URL of a WebVTT chapters file. */
  get chapters(): KitoChapter[] | string | null {
    return this.#chapterList ?? this.getAttribute('chapters');
  }
  set chapters(value: KitoChapter[] | string | null) {
    if (Array.isArray(value)) {
      if (this.#chapterList && sameJson(this.#chapterList, value)) return;
      this.#chapterList = value.map((c) => ({ ...c }));
      if (this.hasAttribute('chapters')) this.removeAttribute('chapters');
      this.#queue('chapters');
    } else {
      this.#chapterList = null;
      this.#setAttr('chapters', value);
      this.#queue('chapters');
    }
  }

  /** Subtitle tracks (WebVTT, fetched with CORS). */
  get captions(): KitoTextTrack[] {
    return this.#captionList;
  }
  set captions(value: KitoTextTrack[] | null) {
    const next = value ? value.map((t) => ({ ...t })) : [];
    if (sameJson(this.#captionList, next)) return;
    this.#captionList = next;
    this.#queue('captions');
  }

  get startTime(): number {
    const n = Number(this.getAttribute('start-time'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  set startTime(value: number | null) {
    this.#setAttr('start-time', value && value > 0 ? String(value) : null);
  }

  get autoplay(): boolean {
    return this.hasAttribute('autoplay');
  }
  set autoplay(value: boolean) {
    this.toggleAttribute('autoplay', !!value);
  }

  /** Live mute state (the `muted` attribute only sets the initial state). */
  get muted(): boolean {
    return this.#video.muted;
  }
  set muted(value: boolean) {
    this.#video.muted = !!value;
  }

  get loop(): boolean {
    return this.hasAttribute('loop');
  }
  set loop(value: boolean) {
    this.toggleAttribute('loop', !!value);
  }

  get preload(): 'none' | 'metadata' | 'auto' {
    const value = this.getAttribute('preload');
    return value === 'none' || value === 'auto' ? value : 'metadata';
  }
  set preload(value: 'none' | 'metadata' | 'auto' | null) {
    this.#setAttr('preload', value);
  }

  get keyboard(): KitoKeyboardMode {
    const value = this.getAttribute('keyboard');
    return value === 'page' || value === 'none' ? value : 'focus';
  }
  set keyboard(value: KitoKeyboardMode | null) {
    this.#setAttr('keyboard', value);
  }

  get resumeKey(): string | null {
    return this.getAttribute('resume-key');
  }
  set resumeKey(value: string | null) {
    this.#setAttr('resume-key', value);
  }

  get theater(): boolean {
    return this.hasAttribute('theater');
  }
  set theater(value: boolean) {
    this.toggleAttribute('theater', !!value);
  }

  get prefer(): KitoPrefer {
    const value = this.getAttribute('prefer');
    return value === 'mse' || value === 'native' ? value : 'auto';
  }
  set prefer(value: KitoPrefer | null) {
    this.#setAttr('prefer', value);
  }

  get lazy(): boolean {
    return this.hasAttribute('lazy');
  }
  set lazy(value: boolean) {
    this.toggleAttribute('lazy', !!value);
  }

  get ambient(): boolean {
    return this.hasAttribute('ambient');
  }
  set ambient(value: boolean) {
    this.toggleAttribute('ambient', !!value);
  }

  get crossOrigin(): string | null {
    return this.getAttribute('crossorigin');
  }
  set crossOrigin(value: string | null) {
    if (value === null) this.removeAttribute('crossorigin');
    else this.setAttribute('crossorigin', value);
  }

  get shareUrl(): string | null {
    return this.getAttribute('share-url');
  }
  set shareUrl(value: string | null) {
    this.#setAttr('share-url', value);
  }

  get noPrefs(): boolean {
    return this.hasAttribute('no-prefs');
  }
  set noPrefs(value: boolean) {
    this.toggleAttribute('no-prefs', !!value);
  }

  /** Next video announced by the next button and the end screen. */
  get next(): KitoNextItem | null {
    return this.#next;
  }
  set next(value: KitoNextItem | null) {
    const next = value ? { ...value } : null;
    if (sameJson(this.#next, next)) return;
    this.#next = next;
    this.#queue('next');
  }

  /** Extra hls.js configuration (applied on the next load). */
  get hlsConfig(): Record<string, unknown> | null {
    return this.#hlsConfig;
  }
  set hlsConfig(value: Record<string, unknown> | null) {
    this.#hlsConfig = value ? { ...value } : null;
  }

  /** Overrides of the displayed strings. */
  get i18n(): Partial<KitoDictionary> | null {
    return this.#i18n;
  }
  set i18n(value: Partial<KitoDictionary> | null) {
    this.#i18n = value ? { ...value } : null;
    this.#queue('lang');
  }

  /** The underlying <video> element (read-only escape hatch). */
  get media(): HTMLVideoElement {
    return this.#video;
  }

  get currentTime(): number {
    return this.#video.currentTime;
  }
  set currentTime(value: number) {
    this.seek(value);
  }

  get duration(): number {
    return this.#store.state.duration;
  }

  get paused(): boolean {
    return this.#video.paused;
  }

  get ended(): boolean {
    return this.#video.ended;
  }

  get volume(): number {
    return this.#video.volume;
  }
  set volume(value: number) {
    this.#setVolume(value);
  }

  get playbackRate(): number {
    return this.#video.playbackRate;
  }
  set playbackRate(value: number) {
    this.#setRate(value);
  }

  get levels(): KitoLevel[] {
    return this.#store.state.levels;
  }

  /** Selected quality level, -1 = automatic. */
  get level(): number {
    return this.#store.state.level;
  }
  set level(index: number) {
    this.#setLevel(index);
  }

  get engine(): KitoEngineKind | null {
    return this.#store.state.engine;
  }

  get isFullscreen(): boolean {
    return this.#store.state.fullscreen;
  }

  /* ================================================================ public methods */

  play(): Promise<void> {
    const video = this.#video;
    if (this.#store.state.status === 'error') {
      this.#retry(true);
      return Promise.resolve();
    }
    if (this.#store.state.ended || video.ended) video.currentTime = 0;
    return video.play();
  }

  pause(): void {
    this.#video.pause();
  }

  togglePlay(feedback = false): void {
    const video = this.#video;
    if (video.paused || video.ended) {
      void this.play().catch(() => undefined);
      if (feedback) this.#bezel(icons.play);
    } else {
      video.pause();
      if (feedback) this.#bezel(icons.pause);
    }
  }

  seek(time: number): void {
    if (!Number.isFinite(time)) return;
    const video = this.#video;
    const d = this.#store.state.duration || (Number.isFinite(video.duration) ? video.duration : 0);
    const t = d > 0 ? clamp(time, 0, d) : Math.max(0, time);
    if (this.#store.state.ended && t < d) this.#hideEnd();
    video.currentTime = t;
    this.#store.set({ currentTime: t, ended: t >= d && d > 0 ? this.#store.state.ended : false });
    this.#renderProgress(t);
  }

  async toggleFullscreen(): Promise<void> {
    const doc = document as WebkitDocument;
    const video = this.#video as WebkitVideo;
    const current = document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    try {
      if (current === this) {
        if (typeof document.exitFullscreen === 'function') await document.exitFullscreen();
        else doc.webkitExitFullscreen?.();
        return;
      }
      if (video.webkitDisplayingFullscreen) {
        video.webkitExitFullscreen?.();
        return;
      }
      const el = this as WebkitElement;
      if (typeof el.requestFullscreen === 'function' && document.fullscreenEnabled !== false) {
        await el.requestFullscreen({ navigationUI: 'hide' });
        this.#lockOrientation();
        return;
      }
      if (typeof el.webkitRequestFullscreen === 'function') {
        el.webkitRequestFullscreen();
        return;
      }
      video.webkitEnterFullscreen?.();
    } catch {
      video.webkitEnterFullscreen?.();
    }
  }

  async togglePictureInPicture(): Promise<void> {
    const video = this.#video as WebkitVideo;
    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
        return;
      }
      if (document.pictureInPictureEnabled && !video.disablePictureInPicture) {
        await video.requestPictureInPicture();
        return;
      }
      if (typeof video.webkitSetPresentationMode === 'function') {
        video.webkitSetPresentationMode(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
      }
    } catch {
      /* not allowed (no user gesture) or unsupported */
    }
  }

  toggleTheater(): void {
    if (this.#store.state.fullscreen) return;
    this.theater = !this.theater;
  }

  /** Reloads the current source, keeping the position. */
  reload(): void {
    this.#retry(!this.#video.paused);
  }

  /* ================================================================ lifecycle */

  connectedCallback(): void {
    this.#upgradeProperties();
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    if (!this.#session) this.#startSession();
    this.#queue('all');
  }

  disconnectedCallback(): void {
    // A move in the DOM (disconnect + connect in the same task) must not tear the player down.
    queueMicrotask(() => {
      if (!this.isConnected) this.#endSession();
    });
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;
    const key = ATTRIBUTE_DIRT[name];
    if (key) this.#queue(key);
  }

  #upgradeProperties(): void {
    for (const prop of UPGRADABLE) {
      if (Object.prototype.hasOwnProperty.call(this, prop)) {
        const self = this as unknown as Record<string, unknown>;
        const value = self[prop];
        delete self[prop];
        self[prop] = value;
      }
    }
  }

  #setAttr(name: string, value: string | null | undefined): void {
    if (value === null || value === undefined || value === '') this.removeAttribute(name);
    else this.setAttribute(name, value);
  }

  #queue(key: string): void {
    this.#dirty.add(key);
    if (this.#commitQueued) return;
    this.#commitQueued = true;
    queueMicrotask(() => this.#commit());
  }

  #commit(): void {
    this.#commitQueued = false;
    if (!this.isConnected || !this.#session) return; // kept dirty until connected
    const dirty = this.#dirty;
    this.#dirty = new Set();
    const all = dirty.has('all');
    const has = (key: string): boolean => all || dirty.has(key);
    const video = this.#video;

    if (has('lang')) this.#applyDictionary();
    if (has('poster')) {
      const poster = this.poster;
      this.#refs.poster.style.backgroundImage = poster ? `url(${JSON.stringify(poster)})` : '';
      if (poster) video.poster = poster;
      else video.removeAttribute('poster');
    }
    if (has('title')) {
      this.#refs.title.textContent = this.videoTitle ?? '';
      if (this.#ownsMediaSession) this.#syncMediaSession();
    }
    if (has('crossorigin')) {
      const co = this.crossOrigin;
      if (co === null) video.removeAttribute('crossorigin');
      else video.setAttribute('crossorigin', co);
    }
    if (has('preload')) video.preload = this.preload;
    if (has('loop')) {
      video.loop = this.loop;
      this.#store.set({ loop: this.loop });
    }
    if (has('muted') && this.hasAttribute('muted')) video.muted = true;
    if (has('keyboard')) {
      if (this.keyboard === 'page') registerPagePlayer(this, (e) => this.#handleKey(e, false));
      else unregisterPagePlayer(this);
    }
    if (has('next')) {
      this.#store.set({ next: this.#next });
      if (!this.#refs.end.hidden) this.#renderEndNext();
    }
    if (has('theater')) {
      const theater = this.theater;
      if (theater !== this.#store.state.theater) {
        this.#store.set({ theater });
        this.#writePrefs({ theater });
        this.dispatchEvent(new CustomEvent('kito-theaterchange', { detail: { theater }, bubbles: true, composed: true }));
      }
    }
    if (has('ambient')) this.#syncAmbient();
    if (has('source')) this.#needsLoad = true;
    if (has('captions')) this.#loadCaptions();
    if (has('chapters')) void this.#loadChapters();
    if (has('storyboard')) void this.#loadStoryboard();
    if (this.#needsLoad) this.#maybeLoad();
  }

  #startSession(): void {
    const session = (this.#session = new AbortController());
    const signal = session.signal;
    const r = this.#refs;
    const video = this.#video as WebkitVideo;

    const onFullscreen = (): void => {
      const doc = document as WebkitDocument;
      const element = document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      this.#setFullscreen(element === this);
    };
    document.addEventListener('fullscreenchange', onFullscreen, { signal });
    document.addEventListener('webkitfullscreenchange', onFullscreen, { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        this.#syncLoop();
        if (document.visibilityState === 'hidden') this.#saveResume();
      },
      { signal },
    );
    window.addEventListener('pagehide', () => this.#saveResume(), { signal });

    this.#resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === r.root) this.#rootWidth = entry.contentRect.width;
        else if (entry.target === r.progress) {
          this.#progressWidth = entry.contentRect.width;
          this.#progressRect = null;
          this.#scrubX = -1;
          this.#renderProgressNow();
        }
      }
    });
    this.#resizeObserver.observe(r.root);
    this.#resizeObserver.observe(r.progress);

    this.#intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        this.#onScreen = entry.isIntersecting;
        if (entry.isIntersecting) this.#nearViewport = true;
        if (this.#needsLoad && this.#nearViewport) this.#maybeLoad();
        this.#syncLoop();
      },
      { rootMargin: '200px 0px' },
    );
    this.#intersectionObserver.observe(this);

    const prefs = this.#prefs();
    if (typeof prefs.volume === 'number') video.volume = clamp(prefs.volume, 0, 1);
    video.muted = this.hasAttribute('muted') || !!prefs.muted;
    if (typeof prefs.rate === 'number' && prefs.rate > 0) {
      video.defaultPlaybackRate = prefs.rate;
      video.playbackRate = prefs.rate;
    }
    if (video.volume > 0) this.#lastVolume = video.volume;
    if (prefs.theater && !this.hasAttribute('theater')) this.theater = true;

    const pipSupported =
      (document.pictureInPictureEnabled === true && !video.disablePictureInPicture) || typeof video.webkitSetPresentationMode === 'function';
    this.#store.set({ pipSupported, volume: video.volume, muted: video.muted, rate: video.playbackRate });
  }

  #endSession(): void {
    this.#saveResume();
    this.#flushPrefs();
    this.#session?.abort();
    this.#session = null;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    this.#intersectionObserver?.disconnect();
    this.#intersectionObserver = null;
    cancelAnimationFrame(this.#raf);
    this.#raf = 0;
    for (const timer of [this.#hideTimer, this.#waitTimer, this.#pressTimer, this.#tapTimer]) clearTimeout(timer);
    this.#loadToken++;
    this.#destroyEngine();
    this.#chaptersAC?.abort();
    this.#storyboardAC?.abort();
    this.#captions?.clear();
    this.#closeOverlay();
    this.#ambientStop?.();
    this.#ambientStop = null;
    this.#hideEnd();
    this.#releaseMediaSession();
    this.#unlockOrientation();
    unregisterPagePlayer(this);
    if (typeof document !== 'undefined' && document.pictureInPictureElement === this.#video) {
      void document.exitPictureInPicture().catch(() => undefined);
    }
    this.#needsLoad = true;
    this.#nearViewport = false;
    this.#store.set({ menu: null, scrubbing: false, buffering: false });
  }

  /* ================================================================ loading & engines */

  #environment(): EngineEnvironment {
    return (this.#env ??= { mse: mseSupported(), nativeHls: nativeHlsSupported(this.#video), iphone: isIPhone() });
  }

  #maybeLoad(): void {
    if (!this.isConnected || !this.#session) return;
    if (this.lazy && !this.#nearViewport) return;
    this.#load();
  }

  #load(startOverride?: number, resume = false): void {
    this.#needsLoad = false;
    this.#saveResume();
    const token = ++this.#loadToken;
    this.#destroyEngine();
    this.#hideEnd();
    this.#resolved = normalizeSources(this.#sources, this.src);
    this.#tried.clear();
    this.#lastFailure = null;
    this.#readyEmitted = false;
    this.#activeResumeKey = this.resumeKey;
    this.#segmentsKey = '';
    this.#lastTimeKey = '';
    if (this.#autoMuted) {
      this.#autoMuted = false;
      this.#video.muted = this.hasAttribute('muted') || !!this.#prefs().muted;
    }
    this.#store.set({
      status: this.#resolved.length ? 'loading' : 'idle',
      engine: null,
      started: false,
      paused: true,
      ended: false,
      buffering: false,
      seeking: false,
      currentTime: 0,
      duration: 0,
      bufferedEnd: 0,
      levels: [],
      level: -1,
      playingLevel: -1,
      videoHeight: 0,
      error: null,
      autoplayMuted: false,
    });
    this.#buildSegments();
    this.#renderProgress(0);
    if (!this.#resolved.length) return;
    const start = startOverride ?? this.#initialStart();
    this.#pendingStart = start;
    this.#autoplayPending = this.autoplay && !resume;
    this.#tryFrom(0, start, token, resume);
  }

  #initialStart(): number {
    if (this.startTime > 0) return this.startTime;
    this.#resumedFrom = 0;
    const key = this.resumeKey;
    if (!key) return 0;
    const saved = readResume(key);
    if (saved) this.#resumedFrom = saved;
    return saved ?? 0;
  }

  #tryFrom(index: number, start: number, token: number, resume: boolean): void {
    for (let i = index; i < this.#resolved.length; i++) {
      const source = this.#resolved[i]!;
      if (this.#tried.has(source.order)) continue;
      const choice = pickEngine(source.kind, this.#environment(), this.prefer);
      if (choice === 'unsupported') {
        this.#tried.add(source.order);
        continue;
      }
      const group = choice === 'native' ? qualityGroup(this.#resolved, source) : [source];
      for (const s of group) this.#tried.add(s.order);
      const prefs = this.#prefs();
      const cb = this.#engineCallbacks(token, i);
      if (choice === 'hls') {
        this.#store.set({ engine: 'hls', status: 'loading' });
        loadHlsEngine().then(
          ({ HlsEngine }) => {
            if (token !== this.#loadToken) return;
            this.#startEngine(new HlsEngine(this.#video, source, cb, { config: this.#hlsConfig, preferredHeight: prefs.quality }), start, token, resume, cb);
          },
          () => cb.onFatal({ code: 'network', message: 'HLS engine could not be loaded' }),
        );
      } else {
        this.#startEngine(new NativeEngine(this.#video, group, pickInitialQuality(group, prefs.quality), cb), start, token, resume, cb);
      }
      return;
    }
    this.#fail(this.#lastFailure ?? { code: 'unsupported', message: 'No playable source' });
  }

  #startEngine(engine: MediaEngine, start: number, token: number, resume: boolean, cb: EngineCallbacks): void {
    this.#engine = engine;
    this.#store.set({ engine: engine.kind, status: 'loading' });
    engine.load(start).then(
      () => {
        if (token !== this.#loadToken || this.#engine !== engine) return;
        // Autoplay (also after a fallback during startup) keeps its muted retry; otherwise resume if playing.
        if (this.#autoplayPending) {
          this.#autoplayPending = false;
          void this.#autoplay();
        } else if (resume) void this.#video.play().catch(() => undefined);
      },
      (error: unknown) => cb.onFatal({ code: 'unknown', message: String(error) }),
    );
  }

  #engineCallbacks(token: number, index: number): EngineCallbacks {
    return {
      onLevels: (levels) => {
        if (token !== this.#loadToken) return;
        this.#store.set({ levels });
        if (this.#engine?.kind === 'hls') {
          const preferred = this.#prefs().quality;
          this.#store.set({ level: preferred ? levels.findIndex((l) => l.height === preferred) : -1 });
        }
      },
      onLevelPlaying: (playingLevel) => {
        if (token !== this.#loadToken) return;
        const previous = this.#store.state.playingLevel;
        const patch: Partial<PlayerState> = { playingLevel };
        if (this.#engine?.kind === 'native') patch.level = playingLevel;
        this.#store.set(patch);
        if (previous !== playingLevel) this.#emitQuality();
      },
      onFatal: (failure) => {
        if (token === this.#loadToken) this.#onFatal(failure, index, token);
      },
    };
  }

  #onFatal(failure: EngineFailure, index: number, token: number): void {
    this.#lastFailure = failure;
    const video = this.#video;
    const position = Math.max(video.currentTime || 0, this.#store.state.currentTime || 0, this.#pendingStart);
    const resume = !video.paused || this.#autoplayPending;
    this.dispatchEvent(
      new CustomEvent('kito-error', {
        detail: { ...failure, fatal: false, source: this.#resolved[index]?.src } satisfies KitoErrorDetail,
        bubbles: true,
        composed: true,
      }),
    );
    this.#destroyEngine();
    this.#pendingStart = position;
    this.#tryFrom(index + 1, position, token, resume);
  }

  #fail(failure: EngineFailure): void {
    const detail: KitoErrorDetail = { ...failure, fatal: true };
    this.#store.set({ status: 'error', error: detail, buffering: false });
    this.dispatchEvent(new CustomEvent('kito-error', { detail, bubbles: true, composed: true }));
  }

  #retry(resume: boolean): void {
    const at = this.#video.currentTime || this.#store.state.currentTime || this.#pendingStart;
    this.#load(at, resume);
  }

  #destroyEngine(): void {
    const engine = this.#engine;
    this.#engine = null;
    engine?.destroy();
    const video = this.#video;
    if (video.hasAttribute('src') || video.currentSrc) {
      video.removeAttribute('src');
      video.load();
    }
  }

  async #autoplay(): Promise<void> {
    const video = this.#video;
    try {
      await video.play();
      return;
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotAllowedError') return;
    }
    if (video.muted) {
      this.#showControls();
      return;
    }
    video.muted = true;
    this.#autoMuted = true;
    try {
      await video.play();
      this.#store.set({ autoplayMuted: true });
    } catch {
      video.muted = false;
      this.#autoMuted = false;
      this.#showControls();
    }
  }

  #emitQuality(): void {
    const st = this.#store.state;
    const height = st.levels[st.playingLevel]?.height ?? st.videoHeight;
    this.dispatchEvent(
      new CustomEvent('kito-qualitychange', { detail: { level: st.level, auto: st.level < 0, height }, bubbles: true, composed: true }),
    );
  }

  /* ================================================================ side resources */

  #ensureCaptions(): Promise<CaptionsController> {
    if (this.#captions) return Promise.resolve(this.#captions);
    return (this.#captionsLoading ??= import('./features/captions').then(({ CaptionsController }) => {
      this.#captions = new CaptionsController(this.#video, this.#refs.captions, {
        onTracks: (tracks) => this.#store.set({ tracks }),
        onActive: (track) => this.#store.set({ track }),
      });
      return this.#captions;
    }));
  }

  #loadCaptions(): void {
    const list = this.#captionList;
    if (!list.length) {
      this.#captions?.clear();
      return;
    }
    const preferred = this.#prefs().captions;
    void this.#ensureCaptions().then((captions) => captions.load(list, preferred === undefined ? undefined : preferred));
  }

  async #loadChapters(): Promise<void> {
    this.#chaptersAC?.abort();
    this.#chaptersAC = null;
    const list = this.#chapterList;
    if (list) {
      this.#store.set({
        chapters: list.filter((c) => Number.isFinite(c.start) && !!c.title).sort((a, b) => a.start - b.start),
      });
      return;
    }
    const url = this.getAttribute('chapters');
    if (!url) {
      this.#store.set({ chapters: [] });
      return;
    }
    const ac = (this.#chaptersAC = new AbortController());
    try {
      const [res, vtt] = await Promise.all([fetch(url, { signal: ac.signal, credentials: 'omit' }), loadVtt()]);
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      if (!ac.signal.aborted) this.#store.set({ chapters: vtt.vttToChapters(vtt.parseVtt(text)) });
    } catch {
      if (!ac.signal.aborted) this.#store.set({ chapters: [] });
    }
  }

  async #loadStoryboard(): Promise<void> {
    this.#storyboardAC?.abort();
    this.#storyboardAC = null;
    this.#frames = [];
    this.#previewKey = '';
    const url = this.storyboard;
    if (!url) return;
    const ac = (this.#storyboardAC = new AbortController());
    try {
      const [res, vtt] = await Promise.all([fetch(url, { signal: ac.signal, credentials: 'omit' }), loadVtt()]);
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      if (!ac.signal.aborted) this.#frames = vtt.parseStoryboard(text, new URL(url, location.href).href);
    } catch {
      /* previews simply stay text-only */
    }
  }

  /* ================================================================ media events */

  #bindMedia(): void {
    const video = this.#video as WebkitVideo;
    const relayed = [
      'play',
      'pause',
      'playing',
      'waiting',
      'seeking',
      'seeked',
      'timeupdate',
      'durationchange',
      'loadedmetadata',
      'loadeddata',
      'canplay',
      'ended',
      'volumechange',
      'ratechange',
      'progress',
    ];
    for (const type of relayed) video.addEventListener(type, () => this.dispatchEvent(new Event(type)));

    video.addEventListener('play', () => {
      this.#store.set({ paused: false, ended: false, started: true });
      this.#hideEnd();
      this.#syncMediaSession();
    });
    video.addEventListener('playing', () => this.#setWaiting(false));
    video.addEventListener('pause', () => {
      this.#store.set({ paused: true });
      if (!video.seeking) this.#setWaiting(false);
      this.#saveResume();
    });
    video.addEventListener('waiting', () => this.#setWaiting(true));
    video.addEventListener('canplay', () => {
      if (video.paused) this.#setWaiting(false);
    });
    video.addEventListener('seeking', () => this.#store.set({ seeking: true }));
    video.addEventListener('seeked', () => {
      this.#store.set({ seeking: false });
      this.#syncBuffered();
      if (video.readyState >= 3 || video.paused) this.#setWaiting(false);
    });
    video.addEventListener('timeupdate', () => this.#onTimeUpdate());
    video.addEventListener('durationchange', () => this.#onDuration());
    video.addEventListener('loadedmetadata', () => {
      this.#onDuration();
      this.#onMetadata();
    });
    video.addEventListener('progress', () => this.#syncBuffered());
    video.addEventListener('volumechange', () => this.#onVolume());
    video.addEventListener('ratechange', () => this.#onRate());
    video.addEventListener('ended', () => this.#onEnded());
    video.addEventListener('resize', () => this.#store.set({ videoHeight: video.videoHeight }));
    video.addEventListener('enterpictureinpicture', () => this.#store.set({ pip: true }));
    video.addEventListener('leavepictureinpicture', () => this.#store.set({ pip: false }));
    video.addEventListener('webkitpresentationmodechanged', () =>
      this.#store.set({ pip: video.webkitPresentationMode === 'picture-in-picture' }),
    );
    video.addEventListener('webkitbeginfullscreen', () => this.#setFullscreen(true));
    video.addEventListener('webkitendfullscreen', () => this.#setFullscreen(false));
  }

  #setWaiting(waiting: boolean): void {
    clearTimeout(this.#waitTimer);
    if (!waiting) {
      this.#store.set({ buffering: false });
      return;
    }
    this.#waitTimer = setTimeout(() => {
      const video = this.#video;
      if (!video.paused || video.seeking) this.#store.set({ buffering: true });
      // End-of-stream stall (e.g. after a quality switch flushed the last fragment): finish the video.
      const d = this.#store.state.duration;
      if (d > 0 && !video.paused && !video.seeking && d - video.currentTime < 0.5) {
        this.#waitTimer = setTimeout(() => {
          if (!video.paused && !video.ended && d - video.currentTime < 0.5) video.currentTime = d;
        }, 1000);
      }
    }, 300);
  }

  #onTimeUpdate(): void {
    const video = this.#video;
    const st = this.#store.state;
    if (!st.scrubbing) this.#store.set({ currentTime: video.currentTime });
    if (!this.#raf && st.controls && !st.scrubbing) this.#renderProgress(video.currentTime);
    const now = Date.now();
    if (now - this.#lastResumeSave > 5000) {
      this.#lastResumeSave = now;
      this.#saveResume();
      this.#syncPositionState();
    }
  }

  #onDuration(): void {
    const d = this.#video.duration;
    this.#store.set({ duration: Number.isFinite(d) && d > 0 ? d : 0 });
  }

  #onMetadata(): void {
    const video = this.#video;
    this.#store.set({ status: 'ready', videoHeight: video.videoHeight });
    if (this.#readyEmitted) return;
    this.#readyEmitted = true;
    const st = this.#store.state;
    this.dispatchEvent(
      new CustomEvent('kito-ready', { detail: { engine: st.engine ?? 'native', duration: st.duration, levels: st.levels }, bubbles: true, composed: true }),
    );
    if (this.#resumedFrom > 0) {
      this.#toast(fmt(this.#dict.resumed, { t: formatTime(this.#resumedFrom) }), 2200);
      this.#resumedFrom = 0;
    }
    // The settings menu is a lazy chunk: fetch it while nothing else is going on.
    whenIdle(() => void loadMenu().catch(() => undefined));
  }

  #syncBuffered(): void {
    const video = this.#video;
    const t = video.currentTime;
    const ranges = video.buffered;
    let end = 0;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= t + 0.5 && ranges.end(i) >= t) {
        end = ranges.end(i);
        break;
      }
    }
    this.#store.set({ bufferedEnd: end });
  }

  #onVolume(): void {
    const video = this.#video;
    if (this.#autoMuted && !video.muted) {
      this.#autoMuted = false;
      this.#store.set({ autoplayMuted: false });
    }
    this.#store.set({ volume: video.volume, muted: video.muted });
    if (video.volume > 0) this.#lastVolume = video.volume;
    if (!this.#autoMuted) this.#writePrefs({ volume: video.volume, muted: video.muted });
  }

  #onRate(): void {
    const rate = this.#video.playbackRate;
    this.#store.set({ rate });
    if (!this.#boosting) this.#writePrefs({ rate });
  }

  #onEnded(): void {
    this.#store.set({ ended: true, paused: true });
    const key = this.#activeResumeKey;
    if (key) clearResume(key);
    if (!this.loop) this.#showEnd();
    this.#showControls();
  }

  #saveResume(): void {
    const key = this.#activeResumeKey;
    const st = this.#store.state;
    if (!key || !(st.duration > 0) || st.ended || !st.started) return;
    writeResume(key, this.#video.currentTime || st.currentTime, st.duration);
  }

  /* ================================================================ preferences */

  #prefs(): KitoPrefs {
    return this.noPrefs ? {} : readKitoPrefs();
  }

  #writePrefs(patch: KitoPrefs): void {
    if (this.noPrefs) return;
    this.#prefsPatch = { ...this.#prefsPatch, ...patch };
    clearTimeout(this.#prefsTimer);
    this.#prefsTimer = setTimeout(() => this.#flushPrefs(), 300);
  }

  #flushPrefs(): void {
    clearTimeout(this.#prefsTimer);
    if (this.#prefsPatch) writeKitoPrefs(this.#prefsPatch);
    this.#prefsPatch = null;
  }

  /* ================================================================ rendering */

  #bindRender(): void {
    const s = this.#store;
    const r = this.#refs;
    s.on(['paused', 'ended'], (st) => {
      r.root.toggleAttribute('data-paused', st.paused);
      r.root.toggleAttribute('data-ended', st.ended);
      setIcon(r.playIcon, st.ended ? icons.replay : st.paused ? icons.play : icons.pause);
      setIcon(r.bigPlayIcon, st.paused || st.ended ? icons.play : icons.pause);
      this.#renderLabels();
      if (st.paused) this.#showControls();
      else this.#scheduleHide();
      this.#syncLoop();
      if (this.#ownsMediaSession) void loadMediaSession().then((m) => m.setPlaybackState(st.paused));
    });
    s.on(['started'], (st) => r.root.toggleAttribute('data-started', st.started));
    s.on(['buffering'], (st) => r.root.toggleAttribute('data-buffering', st.buffering));
    s.on(['controls'], (st) => {
      r.root.toggleAttribute('data-controls', st.controls);
      if (st.controls) this.#renderProgressNow();
      else this.#hideTooltip();
      this.#syncLoop();
    });
    s.on(['idle'], (st) => r.root.toggleAttribute('data-idle', st.idle));
    s.on(['scrubbing'], (st) => r.root.toggleAttribute('data-scrubbing', st.scrubbing));
    s.on(['touch'], (st) => r.root.toggleAttribute('data-touch', st.touch));
    s.on(['currentTime', 'duration', 'remaining'], (st) => this.#renderTime(st));
    s.on(['currentTime', 'chapters'], (st) => this.#renderChapterChip(st));
    s.on(['bufferedEnd', 'duration'], (st) => this.#renderBuffered(st.bufferedEnd));
    s.on(['duration', 'chapters'], () => this.#buildSegments());
    s.on(['volume', 'muted'], (st) => this.#renderVolume(st));
    s.on(['levels', 'level', 'playingLevel', 'videoHeight'], (st) => this.#renderQualityBadge(st));
    s.on(['tracks', 'track'], (st) => {
      r.captionsBtn.hidden = st.tracks.length === 0;
      setIcon(r.captionsIcon, st.track >= 0 ? icons.captionsOn : icons.captions);
      r.captionsBtn.setAttribute('aria-pressed', String(st.track >= 0));
    });
    s.on(['fullscreen'], (st) => {
      r.root.toggleAttribute('data-fs', st.fullscreen);
      setIcon(r.fullscreenIcon, st.fullscreen ? icons.fullscreenExit : icons.fullscreen);
      r.theaterBtn.hidden = st.fullscreen;
      this.#renderLabels();
      this.dispatchEvent(new CustomEvent('kito-fullscreenchange', { detail: { fullscreen: st.fullscreen }, bubbles: true, composed: true }));
    });
    s.on(['theater'], (st) => {
      setIcon(r.theaterIcon, st.theater ? icons.theaterExit : icons.theater);
      this.#renderLabels();
    });
    s.on(['pip', 'pipSupported'], (st) => {
      r.pipBtn.hidden = !st.pipSupported;
      this.#renderLabels();
    });
    s.on(['pip'], (st) => this.dispatchEvent(new CustomEvent('kito-pipchange', { detail: { pip: st.pip }, bubbles: true, composed: true })));
    s.on(['autoplayMuted'], (st) => (r.unmute.hidden = !st.autoplayMuted));
    s.on(['error'], (st) => this.#renderError(st.error));
    s.on(['next'], (st) => (r.nextBtn.hidden = !st.next));
    s.on(['menu'], (st) => this.#renderMenu(st.menu));
    s.on(['rate', 'loop', 'tracks', 'track', 'levels', 'level', 'playingLevel', 'ambient', 'chapters'], (st) => {
      if (st.menu) this.#renderMenu(st.menu);
    });
    s.on(['ambient'], (st) => {
      this.toggleAttribute('data-ambient', st.ambient);
      if (st.ambient && !this.#ambientStop) {
        void import('./lazy/ambient').then(({ startAmbient }) => {
          if (this.#store.state.ambient && !this.#ambientStop) this.#ambientStop = startAmbient(this.#video, this.#refs.ambient);
        });
      } else if (!st.ambient && this.#ambientStop) {
        this.#ambientStop();
        this.#ambientStop = null;
      }
    });
  }

  #applyDictionary(): void {
    const lang = this.lang || (isBrowser ? document.documentElement.lang : '');
    if (needsDictionary(lang)) {
      // French is shown meanwhile; other languages are small lazy chunks.
      void loadDictionary(lang).then(() => this.#applyDictionary(), () => undefined);
    }
    this.#dict = resolveDictionary(lang, this.#i18n);
    this.#lastTimeKey = '';
    this.#renderLabels();
    this.#renderTime(this.#store.state);
    const st = this.#store.state;
    if (st.menu) this.#renderMenu(st.menu);
    if (st.error) this.#renderError(st.error);
  }

  #renderLabels(): void {
    const d = this.#dict;
    const st = this.#store.state;
    const r = this.#refs;
    r.playBtn.setAttribute('aria-label', st.ended ? d.replay : st.paused ? d.play : d.pause);
    r.bigPlay.setAttribute('aria-label', st.paused || st.ended ? d.play : d.pause);
    r.nextBtn.setAttribute('aria-label', d.next);
    r.muteBtn.setAttribute('aria-label', st.muted || st.volume === 0 ? d.unmute : d.mute);
    r.captionsBtn.setAttribute('aria-label', d.subtitles);
    r.settingsBtn.setAttribute('aria-label', d.settings);
    r.pipBtn.setAttribute('aria-label', st.pip ? d.exitPip : d.pip);
    r.theaterBtn.setAttribute('aria-label', st.theater ? d.defaultView : d.theater);
    r.fullscreenBtn.setAttribute('aria-label', st.fullscreen ? d.exitFullscreen : d.fullscreen);
    r.progress.setAttribute('aria-label', d.progress);
    r.volumeSlider.setAttribute('aria-label', d.volume);
    r.spinner.setAttribute('aria-label', d.loading);
    r.menu.setAttribute('aria-label', d.settings);
    r.unmuteText.textContent = d.tapToUnmute;
    r.errorRetry.textContent = d.retry;
    r.endReplayLabel.textContent = d.replay;
    r.endNextLabel.textContent = d.upNext;
    r.endNextCancel.textContent = d.cancel;
    r.endNextPlay.setAttribute('aria-label', d.playNow);
  }

  #renderTime(st: Readonly<PlayerState>): void {
    const sec = Math.floor(st.currentTime);
    const dur = st.duration;
    const key = `${sec}|${Math.floor(dur)}|${st.remaining}`;
    if (key === this.#lastTimeKey) return;
    this.#lastTimeKey = key;
    const r = this.#refs;
    const d = this.#dict;
    r.timeCurrent.textContent = st.remaining && dur > 0 ? `-${formatTime(dur - st.currentTime)}` : formatTime(st.currentTime);
    r.timeDuration.textContent = formatTime(dur);
    r.progress.setAttribute('aria-valuemax', String(Math.floor(dur)));
    r.progress.setAttribute('aria-valuenow', String(sec));
    r.progress.setAttribute('aria-valuetext', `${speakTime(st.currentTime, d)} ${d.of} ${speakTime(dur, d)}`);
  }

  #renderChapterChip(st: Readonly<PlayerState>): void {
    const r = this.#refs;
    if (!st.chapters.length) {
      if (this.#lastChapter !== -2) {
        r.chapterChip.hidden = true;
        this.#lastChapter = -2;
      }
      return;
    }
    const index = chapterIndexAt(st.chapters, st.currentTime);
    if (index === this.#lastChapter) return;
    this.#lastChapter = index;
    r.chapterChip.hidden = index < 0;
    r.chapterChipText.textContent = index >= 0 ? (st.chapters[index]?.title ?? '') : '';
  }

  #renderVolume(st: Readonly<PlayerState>): void {
    const r = this.#refs;
    const level = st.muted ? 0 : st.volume;
    setIcon(r.muteIcon, level === 0 ? icons.volumeMute : level < 0.5 ? icons.volumeLow : icons.volumeHigh);
    r.volumeFill.style.transform = `scaleX(${level})`;
    r.volumeKnob.style.transform = `translateX(${6 + level * 52}px)`;
    r.volumeSlider.setAttribute('aria-valuenow', String(Math.round(level * 100)));
    r.volumeSlider.setAttribute('aria-valuetext', `${Math.round(level * 100)}%`);
    this.#renderLabels();
  }

  #renderQualityBadge(st: Readonly<PlayerState>): void {
    const height = st.levels[st.playingLevel]?.height || st.videoHeight;
    this.#refs.settingsBadge.hidden = !(height >= 720);
    this.#refs.settingsBadge.textContent = height >= 2160 ? '4K' : 'HD';
  }

  #renderError(error: KitoErrorDetail | null): void {
    const r = this.#refs;
    r.root.toggleAttribute('data-error', !!error);
    r.error.hidden = !error;
    if (!error) return;
    const d = this.#dict;
    const detail =
      error.code === 'network' ? d.errorNetwork : error.code === 'decode' ? d.errorDecode : error.code === 'unsupported' ? d.errorUnsupported : '';
    r.errorText.textContent = detail ? `${d.errorTitle}\n${detail}` : d.errorTitle;
    r.live.textContent = r.errorText.textContent;
  }

  #buildSegments(): void {
    const st = this.#store.state;
    const d = st.duration;
    const ranges: [number, number][] = [];
    if (d > 0 && st.chapters.length) {
      const sorted = st.chapters.filter((c) => c.start < d);
      const first = sorted[0];
      if (first && first.start > 0) ranges.push([0, first.start]);
      sorted.forEach((c, i) => ranges.push([Math.max(0, c.start), sorted[i + 1]?.start ?? d]));
    }
    if (!ranges.length) ranges.push([0, d > 0 ? d : 1]);
    const key = ranges.map(([a, b]) => `${a}-${b}`).join('|');
    if (key === this.#segmentsKey) return;
    this.#segmentsKey = key;
    const make = (className: string): HTMLDivElement => {
      const el = document.createElement('div');
      el.className = className;
      return el;
    };
    this.#segments = ranges.map(([start, end]) => {
      const el = make('seg');
      el.style.flex = `${Math.max(end - start, 0.0001)} 1 0`;
      const buf = make('seg-buf');
      const hover = make('seg-hover');
      const played = make('seg-played');
      el.append(make('seg-bg'), buf, hover, played);
      return { start, end, el, buf, hover, played, p: -1, b: -1, h: -1 };
    });
    this.#refs.segments.replaceChildren(...this.#segments.map((s) => s.el));
    this.#scrubX = -1;
    this.#renderProgressNow();
    this.#renderBuffered(st.bufferedEnd);
  }

  #fraction(segment: Segment, t: number): number {
    const span = segment.end - segment.start;
    return span > 0 ? clamp((t - segment.start) / span, 0, 1) : 0;
  }

  #renderProgress(t: number): void {
    const d = this.#store.state.duration;
    for (const s of this.#segments) {
      const f = d > 0 ? this.#fraction(s, t) : 0;
      if (f !== s.p) {
        s.p = f;
        s.played.style.transform = `scaleX(${f})`;
      }
    }
    const x = d > 0 ? (clamp(t, 0, d) / d) * this.#progressWidth : 0;
    if (x !== this.#scrubX) {
      this.#scrubX = x;
      this.#refs.scrubber.style.transform = `translateX(${x}px)`;
    }
  }

  #renderProgressNow(): void {
    const st = this.#store.state;
    this.#renderProgress(st.scrubbing ? this.#scrubTime : this.#video.currentTime || st.currentTime);
  }

  #renderBuffered(end: number): void {
    const d = this.#store.state.duration;
    for (const s of this.#segments) {
      const f = d > 0 ? this.#fraction(s, end) : 0;
      if (f !== s.b) {
        s.b = f;
        s.buf.style.transform = `scaleX(${f})`;
      }
    }
  }

  #renderHover(t: number | null): void {
    const d = this.#store.state.duration;
    for (const s of this.#segments) {
      const f = t === null || !(d > 0) ? 0 : this.#fraction(s, t);
      if (f !== s.h) {
        s.h = f;
        s.hover.style.transform = `scaleX(${f})`;
      }
      const over = t !== null && t >= s.start && t < s.end && this.#segments.length > 1;
      s.el.toggleAttribute('data-hover', over);
    }
  }

  #syncLoop(): void {
    const st = this.#store.state;
    const want =
      !st.paused && st.controls && !st.scrubbing && this.#onScreen && this.isConnected && typeof document !== 'undefined' && document.visibilityState !== 'hidden';
    if (want && !this.#raf) this.#raf = requestAnimationFrame(this.#tick);
    else if (!want && this.#raf) {
      cancelAnimationFrame(this.#raf);
      this.#raf = 0;
    }
  }

  #tick = (): void => {
    this.#raf = 0;
    this.#renderProgress(this.#video.currentTime);
    this.#syncLoop();
  };

  /* ================================================================ controls visibility */

  #showControls(): void {
    this.#store.set({ controls: true, idle: false });
    this.#scheduleHide();
  }

  #poke(): void {
    this.#showControls();
  }

  #scheduleHide(): void {
    clearTimeout(this.#hideTimer);
    const st = this.#store.state;
    if (st.paused || st.ended || st.menu || st.scrubbing || st.error || this.#overControls || this.#focusInControls) return;
    this.#hideTimer = setTimeout(() => this.#hideControls(), 3000);
  }

  #hideControls(): void {
    const st = this.#store.state;
    if (st.paused || st.ended || st.menu || st.scrubbing || this.#overControls || this.#focusInControls) return;
    this.#store.set({ controls: false, idle: true });
  }

  #toggleControls(): void {
    const st = this.#store.state;
    if (st.controls && !st.paused) {
      clearTimeout(this.#hideTimer);
      this.#store.set({ controls: false });
    } else this.#poke();
  }

  /* ================================================================ interactions */

  #bindControls(): void {
    const r = this.#refs;

    r.root.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        if (this.#store.state.touch) this.#store.set({ touch: false });
        this.#poke();
      }
    });
    r.root.addEventListener(
      'pointerdown',
      (e) => {
        lastActivePlayer = this;
        this.#lastPointerType = e.pointerType;
        this.#store.set({ touch: e.pointerType === 'touch' });
        const path = e.composedPath();
        if (this.#store.state.menu && !path.includes(r.menu) && !path.includes(r.settingsBtn) && !path.includes(r.chapterChip)) {
          this.#closeMenu(false);
          if (path.includes(r.surface)) this.#suppressClick = true;
        }
        if (this.#contextOpen && !path.some((n) => n instanceof Element && n.classList.contains('ctx'))) this.#closeOverlay();
      },
      { capture: true },
    );
    r.root.addEventListener('pointerleave', (e) => {
      this.#hideTooltip();
      if (e.pointerType !== 'mouse' || this.#store.state.paused || this.#store.state.menu) return;
      clearTimeout(this.#hideTimer);
      this.#hideTimer = setTimeout(() => this.#hideControls(), 400);
    });
    r.bottom.addEventListener('pointerenter', () => {
      this.#overControls = true;
      clearTimeout(this.#hideTimer);
    });
    r.bottom.addEventListener('pointerleave', () => {
      this.#overControls = false;
      this.#scheduleHide();
    });
    r.root.addEventListener('focusin', (e) => {
      lastActivePlayer = this;
      const target = e.target as Node;
      this.#focusInControls = r.bottom.contains(target) || r.menu.contains(target);
      if (this.#focusInControls) this.#poke();
    });
    r.root.addEventListener('focusout', () => {
      queueMicrotask(() => {
        const active = this.shadowRoot?.activeElement ?? null;
        this.#focusInControls = !!active && (r.bottom.contains(active) || r.menu.contains(active));
        this.#scheduleHide();
      });
    });
    r.root.addEventListener('contextmenu', (e) => this.#onContextMenu(e));

    // Video surface: click = play/pause, double click = full screen, taps, long press = 2x.
    r.surface.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.#pressStart = { x: e.clientX, y: e.clientY };
      clearTimeout(this.#pressTimer);
      this.#pressTimer = setTimeout(() => this.#startBoost(), 500);
    });
    r.surface.addEventListener('pointermove', (e) => {
      if (this.#pressStart && Math.hypot(e.clientX - this.#pressStart.x, e.clientY - this.#pressStart.y) > 12) {
        clearTimeout(this.#pressTimer);
        this.#pressStart = null;
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) r.surface.addEventListener(type, () => this.#endPress());
    r.surface.addEventListener('click', (e) => this.#onSurfaceClick(e));
    r.surface.addEventListener('dblclick', (e) => {
      if (this.#lastPointerType === 'touch') return;
      e.preventDefault();
      void this.toggleFullscreen();
    });

    // Progress bar.
    const p = r.progress;
    p.addEventListener('pointerenter', () => (this.#progressRect = p.getBoundingClientRect()));
    p.addEventListener('pointermove', (e) => this.#onProgressMove(e));
    p.addEventListener('pointerleave', () => {
      if (!this.#store.state.scrubbing) this.#clearHover();
    });
    p.addEventListener('pointerdown', (e) => this.#onProgressDown(e));
    p.addEventListener('pointerup', (e) => {
      if (this.#store.state.scrubbing) this.#finishScrub(e.pointerType);
    });
    p.addEventListener('pointercancel', () => {
      if (this.#store.state.scrubbing) this.#finishScrub('touch');
    });
    p.addEventListener('keydown', (e) => this.#onProgressKey(e));

    // Volume slider.
    const vs = r.volumeSlider;
    vs.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      vs.setPointerCapture(e.pointerId);
      this.#volumeDrag = true;
      r.root.setAttribute('data-volume-drag', '');
      this.#volumeRect = vs.getBoundingClientRect();
      this.#volumeFromX(e.clientX);
    });
    vs.addEventListener('pointermove', (e) => {
      if (this.#volumeDrag) this.#volumeFromX(e.clientX);
    });
    const endVolumeDrag = (): void => {
      this.#volumeDrag = false;
      r.root.removeAttribute('data-volume-drag');
    };
    vs.addEventListener('pointerup', endVolumeDrag);
    vs.addEventListener('pointercancel', endVolumeDrag);
    vs.addEventListener('keydown', (e) => {
      const video = this.#video;
      const current = video.muted ? 0 : video.volume;
      const next =
        e.key === 'ArrowUp' || e.key === 'ArrowRight'
          ? current + 0.05
          : e.key === 'ArrowDown' || e.key === 'ArrowLeft'
            ? current - 0.05
            : e.key === 'PageUp'
              ? current + 0.1
              : e.key === 'PageDown'
                ? current - 0.1
                : e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? 1
                    : null;
      if (next === null) return;
      e.preventDefault();
      this.#setVolume(next);
      if (next <= 0) video.muted = true;
    });

    // Buttons.
    r.playBtn.addEventListener('click', () => this.togglePlay(false));
    r.bigPlay.addEventListener('click', (e) => {
      e.stopPropagation();
      this.togglePlay(false);
    });
    r.nextBtn.addEventListener('click', () => this.#goNext(false));
    r.muteBtn.addEventListener('click', () => this.#toggleMute());
    r.captionsBtn.addEventListener('click', () => this.#toggleCaptions(false));
    r.settingsBtn.addEventListener('click', (e) => {
      if (this.#store.state.menu) this.#closeMenu(e.detail === 0);
      else this.#openMenu('main', e.detail === 0);
    });
    r.pipBtn.addEventListener('click', () => void this.togglePictureInPicture());
    r.theaterBtn.addEventListener('click', () => this.toggleTheater());
    r.fullscreenBtn.addEventListener('click', () => void this.toggleFullscreen());
    r.time.addEventListener('click', () => this.#store.set({ remaining: !this.#store.state.remaining }));
    r.chapterChip.addEventListener('click', (e) => this.#openMenu('chapters', e.detail === 0));
    r.unmute.addEventListener('click', (e) => {
      e.stopPropagation();
      const video = this.#video;
      video.muted = false;
      if (video.volume === 0) video.volume = this.#lastVolume || 1;
    });
    r.errorRetry.addEventListener('click', () => this.#retry(true));
    r.endReplay.addEventListener('click', () => {
      this.#hideEnd();
      this.seek(0);
      void this.#video.play().catch(() => undefined);
    });
    r.endNextPlay.addEventListener('click', () => this.#goNext(false));
    r.endNextCancel.addEventListener('click', () => this.#cancelCountdown());
    r.menu.addEventListener('keydown', (e) => this.#onMenuKey(e));

    // Tooltips with the YouTube shortcut hint.
    const shortcut = new Map<HTMLElement, string>([
      [r.playBtn, 'k'],
      [r.muteBtn, 'm'],
      [r.captionsBtn, 'c'],
      [r.pipBtn, 'i'],
      [r.theaterBtn, 't'],
      [r.fullscreenBtn, 'f'],
    ]);
    for (const btn of [r.playBtn, r.nextBtn, r.muteBtn, r.captionsBtn, r.settingsBtn, r.pipBtn, r.theaterBtn, r.fullscreenBtn]) {
      btn.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') this.#showTooltip(btn, shortcut.get(btn));
      });
      btn.addEventListener('pointerleave', () => this.#hideTooltip());
      btn.addEventListener('focus', () => {
        if (btn.matches(':focus-visible')) this.#showTooltip(btn, shortcut.get(btn));
      });
      btn.addEventListener('blur', () => this.#hideTooltip());
      btn.addEventListener('click', () => this.#hideTooltip());
    }
  }

  #onSurfaceClick(e: MouseEvent): void {
    if (this.#suppressClick) {
      this.#suppressClick = false;
      return;
    }
    if (this.#store.state.menu) {
      this.#closeMenu(false);
      return;
    }
    if (this.#lastPointerType === 'touch') {
      this.#onTap(e.offsetX, this.#rootWidth || this.#refs.root.clientWidth);
      return;
    }
    this.focus({ preventScroll: true });
    this.togglePlay(true);
  }

  /** Touch: single tap toggles the controls, double tap on the sides seeks ±10 s (and keeps seeking while tapping). */
  #onTap(x: number, width: number): void {
    const zone = x < width * 0.35 ? -1 : x > width * 0.65 ? 1 : 0;
    const now = performance.now();
    if (zone !== 0 && this.#tapStreak.zone === zone && now - this.#tapStreak.at < 700) {
      clearTimeout(this.#tapTimer);
      this.#tapStreak.at = now;
      this.#seekBy(zone * 10, true);
      return;
    }
    if (zone !== 0 && this.#lastTap.zone === zone && now - this.#lastTap.at < 300) {
      clearTimeout(this.#tapTimer);
      this.#tapStreak = { zone, at: now };
      this.#lastTap = { zone: 0, at: 0 };
      this.#seekBy(zone * 10, true);
      return;
    }
    this.#lastTap = { zone, at: now };
    this.#tapStreak = { zone: 0, at: 0 };
    clearTimeout(this.#tapTimer);
    this.#tapTimer = setTimeout(() => this.#toggleControls(), 250);
  }

  #startBoost(): void {
    this.#pressStart = null;
    const video = this.#video;
    if (video.paused || this.#boosting) return;
    this.#boosting = true;
    this.#boostRate = video.playbackRate;
    video.playbackRate = 2;
    this.#refs.root.setAttribute('data-boost', '');
  }

  #endPress(): void {
    clearTimeout(this.#pressTimer);
    this.#pressStart = null;
    if (!this.#boosting) return;
    this.#boosting = false;
    this.#video.playbackRate = this.#boostRate;
    this.#refs.root.removeAttribute('data-boost');
    this.#suppressClick = true;
  }

  #timeAt(clientX: number): number {
    const rect = (this.#progressRect ??= this.#refs.progress.getBoundingClientRect());
    const f = rect.width > 0 ? clamp((clientX - rect.left) / rect.width, 0, 1) : 0;
    return f * this.#store.state.duration;
  }

  #onProgressMove(e: PointerEvent): void {
    if (!(this.#store.state.duration > 0)) return;
    const t = this.#timeAt(e.clientX);
    if (this.#store.state.scrubbing) {
      this.#scrubTime = t;
      this.#store.set({ currentTime: t });
      this.#renderProgress(t);
    } else if (e.pointerType !== 'mouse') return;
    this.#renderHover(t);
    this.#showPreview(t);
  }

  #onProgressDown(e: PointerEvent): void {
    if (e.button !== 0 || !(this.#store.state.duration > 0)) return;
    e.preventDefault();
    const p = this.#refs.progress;
    this.#progressRect = p.getBoundingClientRect();
    p.setPointerCapture(e.pointerId);
    const t = this.#timeAt(e.clientX);
    this.#scrubTime = t;
    this.#store.set({ scrubbing: true, currentTime: t });
    this.#renderProgress(t);
    this.#renderHover(t);
    this.#showPreview(t);
    this.#syncLoop();
  }

  #finishScrub(pointerType: string): void {
    const t = this.#scrubTime;
    this.#store.set({ scrubbing: false });
    this.seek(t);
    if (pointerType !== 'mouse') this.#clearHover();
    this.#scheduleHide();
    this.#syncLoop();
  }

  #onProgressKey(e: KeyboardEvent): void {
    const st = this.#store.state;
    if (!(st.duration > 0)) return;
    const current = this.#video.currentTime;
    const target =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? current - 5
        : e.key === 'ArrowRight' || e.key === 'ArrowUp'
          ? current + 5
          : e.key === 'PageDown'
            ? current - 10
            : e.key === 'PageUp'
              ? current + 10
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? st.duration
                  : null;
    if (target === null) return;
    e.preventDefault();
    this.seek(target);
    this.#poke();
  }

  #clearHover(): void {
    this.#renderHover(null);
    this.#refs.root.removeAttribute('data-preview');
  }

  #showPreview(t: number): void {
    const r = this.#refs;
    const st = this.#store.state;
    r.previewTime.textContent = formatTime(t);
    const chapter = st.chapters.length ? chapterIndexAt(st.chapters, t) : -1;
    r.previewChapter.textContent = chapter >= 0 ? (st.chapters[chapter]?.title ?? '') : '';
    let width = 64;
    const frame = this.#frames.length ? this.#frames[findCueIndex(this.#frames, t)] : undefined;
    if (frame && frame.w > 0) {
      const key = `${frame.url}|${frame.x}|${frame.y}|${frame.w}|${frame.h}`;
      if (key !== this.#previewKey) {
        this.#previewKey = key;
        const thumb = r.previewThumb.style;
        thumb.backgroundImage = `url(${JSON.stringify(frame.url)})`;
        thumb.backgroundPosition = `-${frame.x}px -${frame.y}px`;
        thumb.width = `${frame.w}px`;
        thumb.height = `${frame.h}px`;
      }
      r.preview.setAttribute('data-thumb', '');
      width = frame.w + 4;
    } else {
      r.preview.removeAttribute('data-thumb');
    }
    const x = 12 + (st.duration > 0 ? (t / st.duration) * this.#progressWidth : 0);
    const left = clamp(x - width / 2, 8, Math.max(8, this.#rootWidth - width - 8));
    r.preview.style.width = `${width}px`;
    r.preview.style.transform = `translateX(${left}px)`;
    r.root.setAttribute('data-preview', '');
  }

  #volumeFromX(clientX: number): void {
    const rect = this.#volumeRect;
    if (!rect || rect.width <= 12) return;
    this.#setVolume(clamp((clientX - rect.left - 6) / (rect.width - 12), 0, 1));
  }

  #showTooltip(button: HTMLElement, key?: string): void {
    const st = this.#store.state;
    if (st.touch || (st.menu && button === this.#refs.settingsBtn)) return;
    const r = this.#refs;
    const label = button.getAttribute('aria-label') ?? '';
    r.tooltip.textContent = key ? `${label} (${key})` : label;
    const root = r.root.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const width = r.tooltip.offsetWidth;
    const x = clamp(b.left + b.width / 2 - root.left - width / 2, 8, Math.max(8, root.width - width - 8));
    r.tooltip.style.transform = `translateX(${x}px)`;
    r.tooltip.setAttribute('data-show', '');
  }

  #hideTooltip(): void {
    this.#refs.tooltip.removeAttribute('data-show');
  }

  /* ================================================================ keyboard */

  #handleKey(e: KeyboardEvent, inside: boolean): void {
    if (this.keyboard === 'none') return;
    if (!inside && this.keyboard !== 'page') return;
    const first = e.composedPath()[0];
    const target = first instanceof Element ? first : null;
    const onControl =
      inside && !!target && target !== this && !!target.closest('button, [role="slider"], [role^="menuitem"]');
    const context = { target: inside ? target : (deepActiveElement() ?? target), insidePlayer: inside, onPlayerControl: onControl };
    if (!shouldHandleKey(e, context)) return;
    const action = keyToAction(e);
    if (!action) return;
    if (action.type === 'escape') {
      if (this.#closeOverlays()) e.preventDefault();
      return;
    }
    e.preventDefault();
    this.#perform(action);
  }

  #perform(action: KeyAction): void {
    const video = this.#video;
    const st = this.#store.state;
    switch (action.type) {
      case 'toggle':
        this.togglePlay(true);
        break;
      case 'seekBy':
        this.#seekBy(action.seconds, action.ripple);
        break;
      case 'seekTo':
        if (st.duration > 0) this.seek(action.fraction * st.duration);
        break;
      case 'volumeBy': {
        const volume = clamp((video.muted ? 0 : video.volume) + action.delta, 0, 1);
        this.#setVolume(volume);
        if (volume === 0) video.muted = true;
        this.#bezel(volume === 0 ? icons.volumeMute : action.delta > 0 ? icons.volumeHigh : icons.volumeLow);
        this.#toast(`${Math.round(volume * 100)}%`);
        break;
      }
      case 'mute':
        this.#toggleMute();
        this.#bezel(video.muted ? icons.volumeMute : icons.volumeHigh);
        break;
      case 'fullscreen':
        void this.toggleFullscreen();
        break;
      case 'theater':
        this.toggleTheater();
        break;
      case 'captions':
        this.#toggleCaptions(true);
        break;
      case 'pip':
        void this.togglePictureInPicture();
        break;
      case 'frame':
        if (video.paused) this.seek(video.currentTime + action.direction / 30);
        break;
      case 'rate': {
        const rate = stepRate(video.playbackRate, action.direction);
        this.#setRate(rate);
        this.#toast(`${rate}x`);
        break;
      }
      case 'help':
        void this.#openShortcuts();
        break;
      case 'escape':
        break;
    }
    this.#poke();
  }

  #closeOverlays(): boolean {
    if (this.#overlayClose) {
      this.#closeOverlay();
      this.focus({ preventScroll: true });
      return true;
    }
    if (this.#store.state.menu) {
      this.#closeMenu(true);
      return true;
    }
    return false;
  }

  /* ================================================================ actions */

  #seekBy(delta: number, ripple: boolean): void {
    this.seek((this.#video.currentTime || this.#store.state.currentTime) + delta);
    if (ripple) this.#ripple(delta > 0 ? 1 : -1, Math.abs(delta));
    this.#poke();
  }

  #setVolume(value: number): void {
    const video = this.#video;
    const volume = clamp(Number.isFinite(value) ? value : 0, 0, 1);
    video.volume = volume;
    if (volume > 0 && video.muted) video.muted = false;
  }

  #toggleMute(): void {
    const video = this.#video;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) video.volume = this.#lastVolume || 0.5;
    } else video.muted = true;
  }

  #setRate(rate: number): void {
    if (!Number.isFinite(rate) || rate <= 0) return;
    const video = this.#video;
    const value = clamp(rate, 0.0625, 16);
    video.defaultPlaybackRate = value;
    video.playbackRate = value;
  }

  #setLevel(index: number): void {
    const st = this.#store.state;
    const valid = index < 0 ? -1 : st.levels[index] ? index : null;
    if (valid === null || !this.#engine) return;
    this.#engine.setLevel(valid);
    this.#store.set({ level: valid });
    this.#writePrefs({ quality: valid < 0 ? 0 : (st.levels[valid]?.height ?? 0) });
    this.#emitQuality();
  }

  #selectTrack(index: number): void {
    const captions = this.#captions;
    if (!captions) return;
    captions.select(index);
    this.#writePrefs({ captions: index >= 0 ? captions.langOf(index) : null });
  }

  #toggleCaptions(feedback: boolean): void {
    const st = this.#store.state;
    if (!st.tracks.length || !this.#captions) return;
    if (st.track >= 0) this.#selectTrack(-1);
    else {
      let index = this.#captions.lastActive;
      const preferred = this.#prefs().captions;
      if (index < 0 && preferred) index = st.tracks.findIndex((t) => t.lang === preferred);
      this.#selectTrack(index < 0 ? 0 : index);
    }
    if (feedback) {
      const active = this.#store.state.tracks[this.#store.state.track];
      this.#toast(active ? `${this.#dict.subtitles} : ${active.label}` : `${this.#dict.subtitles} : ${this.#dict.off}`);
    }
  }

  #setFullscreen(fullscreen: boolean): void {
    this.#store.set({ fullscreen });
    if (!fullscreen) this.#unlockOrientation();
    this.#syncAmbient();
    this.#poke();
  }

  #lockOrientation(): void {
    if (!this.#store.state.touch || typeof screen === 'undefined') return;
    const video = this.#video;
    const orientation = screen.orientation as LockableOrientation | undefined;
    if (!orientation?.lock || !(video.videoWidth > video.videoHeight)) return;
    orientation.lock('landscape').then(
      () => (this.#orientationLocked = true),
      () => undefined,
    );
  }

  #unlockOrientation(): void {
    if (!this.#orientationLocked) return;
    this.#orientationLocked = false;
    try {
      (screen.orientation as LockableOrientation | undefined)?.unlock?.();
    } catch {
      /* ignore */
    }
  }

  #syncAmbient(): void {
    const enabled = this.ambient && this.#prefs().ambient !== false && !this.#store.state.fullscreen && this.isConnected;
    this.#store.set({ ambient: enabled });
  }

  #toggleAmbientPref(): void {
    const next = !this.#store.state.ambient;
    this.#writePrefs({ ambient: next });
    this.#flushPrefs();
    this.#syncAmbient();
  }

  /* ================================================================ feedback */

  #animate(el: HTMLElement, frames: Keyframe[], duration: number): void {
    if (typeof el.animate !== 'function') return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(frames, { duration, easing: 'ease-out' });
  }

  #bezel(shapes: readonly IconShape[]): void {
    setIcon(this.#refs.bezelIcon, shapes);
    const grow = prefersReducedMotion() ? 'scale(1)' : 'scale(1.8)';
    this.#animate(this.#refs.bezel, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: grow }], 500);
  }

  #ripple(direction: 1 | -1, seconds: number): void {
    const now = performance.now();
    this.#rippleSum = direction === this.#rippleDir && now - this.#rippleAt < 1000 ? this.#rippleSum + seconds : seconds;
    this.#rippleDir = direction;
    this.#rippleAt = now;
    const r = this.#refs;
    const el = direction > 0 ? r.rippleForward : r.rippleBack;
    (direction > 0 ? r.rippleForwardText : r.rippleBackText).textContent = fmt(this.#dict.seconds, { n: this.#rippleSum });
    this.#animate(el, [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 800);
  }

  #toast(text: string, duration = 900): void {
    const r = this.#refs;
    r.toast.textContent = text;
    r.live.textContent = text;
    this.#animate(r.toast, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], duration);
  }

  /* ================================================================ menu */

  #openMenu(panel: MenuPanel, focusFirst: boolean): void {
    this.#menuFocus = focusFirst;
    this.#hideTooltip();
    this.#store.set({ menu: panel });
    this.#poke();
  }

  #closeMenu(restoreFocus: boolean): void {
    if (!this.#store.state.menu) return;
    const hadFocus = !!this.shadowRoot?.activeElement && this.#refs.menu.contains(this.shadowRoot.activeElement);
    this.#store.set({ menu: null });
    if (restoreFocus || hadFocus) this.#refs.settingsBtn.focus({ preventScroll: true });
    this.#scheduleHide();
  }

  #menuContext(): MenuContext {
    return {
      dict: this.#dict,
      state: this.#store.state,
      ambientAvailable: this.ambient,
      open: (panel) => {
        this.#menuFocus = true;
        this.#store.set({ menu: panel });
      },
      close: () => this.#closeMenu(true),
      setRate: (rate) => {
        this.#setRate(rate);
        this.#closeMenu(false);
      },
      setLevel: (index) => {
        this.#setLevel(index);
        this.#closeMenu(false);
      },
      setTrack: (index) => {
        this.#selectTrack(index);
        this.#closeMenu(false);
      },
      seek: (time) => {
        this.seek(time);
        this.#closeMenu(false);
      },
      toggleLoop: () => (this.loop = !this.loop),
      toggleAmbient: () => this.#toggleAmbientPref(),
    };
  }

  #renderMenu(panel: MenuPanel | null): void {
    const r = this.#refs;
    r.settingsBtn.setAttribute('aria-expanded', String(!!panel));
    if (!panel) {
      r.menu.hidden = true;
      r.menu.replaceChildren();
      delete r.menu.dataset['panel'];
      return;
    }
    void loadMenu().then((mod) => {
      if (this.#store.state.menu !== panel) return; // closed or changed while loading
      adoptExtraStyles(r.root, 'menu', mod.menuCss);
      this.#renderMenuWith(mod, panel);
    });
  }

  #renderMenuWith(mod: MenuModule, panel: MenuPanel): void {
    const r = this.#refs;
    const wasHidden = r.menu.hidden;
    const samePanel = r.menu.dataset['panel'] === panel;
    const active = this.shadowRoot?.activeElement ?? null;
    const previous = [...r.menu.querySelectorAll('button')];
    const focusIndex = active ? previous.indexOf(active as HTMLButtonElement) : -1;
    r.menu.replaceChildren(...mod.buildMenuPanel(panel, this.#menuContext()));
    r.menu.dataset['panel'] = panel;
    r.menu.hidden = false;
    if (wasHidden && !prefersReducedMotion() && typeof r.menu.animate === 'function') {
      r.menu.animate([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 120, easing: 'cubic-bezier(0, 0, 0.2, 1)' });
    }
    const buttons = [...r.menu.querySelectorAll<HTMLButtonElement>('button')];
    if (samePanel && focusIndex >= 0) buttons[focusIndex]?.focus({ preventScroll: true });
    else if (this.#menuFocus) {
      const checked = r.menu.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]');
      (checked ?? buttons[panel === 'main' ? 0 : 1] ?? buttons[0])?.focus({ preventScroll: true });
    }
  }

  #onMenuKey(e: KeyboardEvent): void {
    const buttons = [...this.#refs.menu.querySelectorAll<HTMLButtonElement>('button')];
    if (!buttons.length) return;
    const index = buttons.indexOf(this.shadowRoot?.activeElement as HTMLButtonElement);
    const focusAt = (i: number): void => buttons[(i + buttons.length) % buttons.length]?.focus({ preventScroll: true });
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        focusAt(index - 1);
        break;
      case 'Home':
        e.preventDefault();
        focusAt(0);
        break;
      case 'End':
        e.preventDefault();
        focusAt(buttons.length - 1);
        break;
      case 'Tab':
        e.preventDefault();
        focusAt(index + (e.shiftKey ? -1 : 1));
        break;
      case 'ArrowLeft':
        if (this.#store.state.menu !== 'main') {
          e.preventDefault();
          this.#menuFocus = true;
          this.#store.set({ menu: 'main' });
        }
        break;
      case 'ArrowRight': {
        const current = buttons[index];
        if (current?.getAttribute('aria-haspopup') === 'true') {
          e.preventDefault();
          this.#menuFocus = true;
          current.click();
        }
        break;
      }
    }
  }

  /* ================================================================ end screen */

  #showEnd(): void {
    this.#refs.end.hidden = false;
    this.#renderEndNext();
  }

  #renderEndNext(): void {
    const r = this.#refs;
    const next = this.#next;
    this.#countdown?.cancel();
    this.#countdown = null;
    r.endNext.hidden = !next;
    if (!next) return;
    r.endNextTitle.textContent = next.title;
    r.endNextThumb.style.backgroundImage = next.poster ? `url(${JSON.stringify(next.poster)})` : '';
    const seconds = next.countdown ?? 8;
    r.endNextCancel.hidden = !(seconds > 0);
    if (seconds > 0 && typeof r.endNextRing.animate === 'function') {
      const animation = r.endNextRing.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: seconds * 1000, fill: 'forwards' });
      animation.onfinish = () => {
        if (this.#countdown === animation) this.#goNext(true);
      };
      this.#countdown = animation;
    }
  }

  #cancelCountdown(): void {
    this.#countdown?.cancel();
    this.#countdown = null;
    this.#refs.endNextCancel.hidden = true;
  }

  #hideEnd(): void {
    this.#countdown?.cancel();
    this.#countdown = null;
    this.#refs.end.hidden = true;
  }

  #goNext(auto: boolean): void {
    this.#hideEnd();
    this.dispatchEvent(new CustomEvent('kito-next', { detail: { auto }, bubbles: true, composed: true }));
  }

  /* ================================================================ lazy overlays */

  #lazyHost(): LazyHost {
    return {
      root: this.#refs.root,
      layer: this.#refs.layer,
      video: this.#video,
      dict: this.#dict,
      state: () => this.#store.state,
      engineStats: () => this.#engine?.stats() ?? {},
    };
  }

  #closeOverlay(): void {
    const close = this.#overlayClose;
    this.#overlayClose = null;
    this.#contextOpen = false;
    close?.();
  }

  #overlayDone(): void {
    this.#overlayClose = null;
    this.#contextOpen = false;
  }

  async #openStats(): Promise<void> {
    const { openStats } = await import('./lazy/stats');
    this.#closeOverlay();
    this.#overlayClose = openStats(this.#lazyHost(), () => this.#overlayDone());
  }

  async #openShortcuts(): Promise<void> {
    const { openShortcuts } = await import('./lazy/shortcuts');
    this.#closeOverlay();
    this.#overlayClose = openShortcuts(this.#lazyHost(), () => {
      this.#overlayDone();
      this.focus({ preventScroll: true });
    });
  }

  #onContextMenu(e: MouseEvent): void {
    if (this.#contextOpen) {
      // Second right-click: let the browser menu open.
      this.#closeOverlay();
      return;
    }
    if (e.composedPath().includes(this.#refs.menu)) return;
    e.preventDefault();
    this.#closeMenu(false);
    const d = this.#dict;
    const items: ContextItem[] = [{ label: d.loop, icon: 'loop', checked: this.loop, action: () => (this.loop = !this.loop) }];
    const share = this.shareUrl;
    if (share) {
      items.push({ label: d.copyUrl, icon: 'link', action: () => this.#copy(share) });
      items.push({ label: d.copyUrlAtTime, icon: 'link', action: () => this.#copy(withTime(share, Math.floor(this.#video.currentTime))) });
    }
    items.push({ label: d.stats, icon: 'info', action: () => void this.#openStats() });
    items.push({ label: d.shortcuts, icon: 'keyboard', action: () => void this.#openShortcuts() });
    const { clientX, clientY } = e;
    void import('./lazy/context-menu').then(({ openContextMenu }) => {
      this.#closeOverlay();
      this.#overlayClose = openContextMenu(this.#lazyHost(), clientX, clientY, items, () => this.#overlayDone());
      this.#contextOpen = true;
    });
  }

  #copy(text: string): void {
    void navigator.clipboard?.writeText(text).then(
      () => this.#toast(this.#dict.copied),
      () => undefined,
    );
  }

  /* ================================================================ media session */

  #syncMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    void loadMediaSession().then((m) => {
      if (!this.isConnected) return;
      this.#ownsMediaSession = m.syncMediaSession({
        title: this.videoTitle ?? '',
        poster: this.poster,
        hasNext: !!this.#next,
        play: () => void this.play().catch(() => undefined),
        pause: () => this.pause(),
        seekBy: (seconds) => this.#seekBy(seconds, false),
        seek: (time) => this.seek(time),
        next: () => this.#goNext(false),
      });
      if (this.#ownsMediaSession) m.setPlaybackState(this.#video.paused);
    });
  }

  #syncPositionState(): void {
    if (!this.#ownsMediaSession) return;
    const video = this.#video;
    const duration = this.#store.state.duration;
    void loadMediaSession().then((m) => m.syncPositionState(duration, video.playbackRate, video.currentTime));
  }

  #releaseMediaSession(): void {
    if (!this.#ownsMediaSession) return;
    this.#ownsMediaSession = false;
    void loadMediaSession().then((m) => m.releaseMediaSession());
  }
}

/** Registers `<kito-player>` (or a custom tag name). Safe to call several times and on the server. */
export function defineKitoPlayer(tagName = 'kito-player'): void {
  if (!isBrowser || typeof customElements === 'undefined') return;
  if (customElements.get(tagName)) return;
  customElements.define(tagName, tagName === 'kito-player' ? KitoPlayerElement : class extends KitoPlayerElement {});
}
