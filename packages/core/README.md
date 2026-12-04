# Kito Player

A fast, YouTube-like video player shipped as a framework-agnostic **Web Component** (`<kito-player>`).

- **Adaptive streaming**: HLS through [hls.js](https://github.com/video-dev/hls.js) *light*, loaded only for `.m3u8` sources, with an `Auto (720p)` quality menu. It falls back to native HLS on iPhone and to the next source on fatal errors.
- **YouTube ergonomics**:
  - a thin progress bar that grows on hover, with hover thumbnails (storyboard), chapter segments and buffered ranges;
  - the settings menu (speed, quality, subtitles, chapters, loop, ambient mode);
  - the play/pause bezel, a ±10 s ripple, auto-hiding controls, theater mode, picture-in-picture and full screen.
- **Keyboard shortcuts**: `k`/space, `j`/`l`, ←/→, ↑/↓, `m`, `f`, `t`, `c`, `i`, `0`–`9`, `,`/`.`, `<`/`>`, `?`.
- **Touch gestures**: double-tap to seek ±10 s, long-press for 2× speed.
- **Persistence**: saved preferences (volume, speed, quality, subtitles, theater) and resume where you left off (`resume-key`).
- **Performance-first**:
  - no layout work during playback, since the progress bar is updated with `transform` only;
  - a requestAnimationFrame loop that runs only while it is useful;
  - one constructable stylesheet shared by every instance;
  - lazy chunks for extras;
  - **≤ 24 KB gzip** for the player itself (hls.js excluded).
- **Accessible and localized**:
  - real buttons, ARIA sliders, `prefers-reduced-motion`;
  - French (default) and English, every string overridable.
- Original icons and artwork; it is "YouTube-like" in ergonomics only.

## Install

```sh
npm install kito-player-web
```

## Usage

```html
<script type="module">
  import 'kito-player-web/define';
</script>

<kito-player
  src="https://example.com/video/master.m3u8"
  poster="https://example.com/video/poster.jpg"
  video-title="Lesson 1"
  storyboard="https://example.com/video/storyboard.vtt"
  resume-key="lesson-1"
></kito-player>
```

```ts
import { defineKitoPlayer } from 'kito-player-web';

defineKitoPlayer();
const player = document.querySelector('kito-player')!;
player.sources = [
  { src: 'https://example.com/v/master.m3u8' },        // adaptive HLS
  { src: 'https://example.com/v/original.mp4', type: 'video/mp4' }, // fallback
];
player.captions = [{ src: '/subs.fr.vtt', srclang: 'fr', label: 'Français', default: true }];
player.chapters = [{ start: 0, title: 'Intro' }, { start: 95, title: 'Part 1' }];
player.addEventListener('kito-next', () => router.navigate(['/watch', nextId]));
```

For Angular, use [`ngx-kito-player`](https://www.npmjs.com/package/ngx-kito-player).

## Attributes and properties

| Attribute / property | Description |
|---|---|
| `src` / `sources` | One URL, or an ordered list of `{ src, type?, height?, label? }`. Files with a `height` are offered as qualities. |
| `poster`, `video-title` | Poster image and title (full-screen title bar, Media Session). |
| `storyboard` | WebVTT thumbnails (`sprite.jpg#xywh=x,y,w,h`) for hover previews. |
| `chapters` | WebVTT chapters URL, or an array `{ start, title }[]`. |
| `captions` (property) | `{ src, srclang, label, kind?, default? }[]`. Loaded with `fetch`, rendered by the player. |
| `start-time`, `resume-key` | Start position. With `resume-key`, the position is remembered per key. |
| `autoplay`, `muted`, `loop`, `preload` | Usual media options. Autoplay falls back to muted with an "unmute" chip. |
| `keyboard` | `focus` (default), `page` (shortcuts work on the whole page, never in fields or modals), or `none`. |
| `lang` / `i18n` | `fr` (default) or `en`, plus per-string overrides. |
| `theater` | Theater state (reflected; the page decides the layout). |
| `prefer` | `auto`, `mse` or `native` (HLS engine preference). |
| `lazy` | Load only when the player gets close to the viewport. |
| `ambient` | Offer the ambient glow. |
| `next` (property) | `{ title, poster?, countdown? }`. Enables the next button and the end-screen countdown. |
| `share-url` | Enables "copy URL (at current time)" in the context menu. |
| `no-prefs` | Do not read or write the shared preferences. |
| `hlsConfig` (property) | Extra hls.js configuration (applied on the next load). |

**Methods**:
- playback: `play()`, `pause()`, `togglePlay()`, `seek(seconds)`;
- display: `toggleFullscreen()`, `togglePictureInPicture()`, `toggleTheater()`;
- `reload()`.

**Read-only**: `media` (the `<video>`), `duration`, `paused`, `ended`, `levels`, `engine`.

**Read/write**: `currentTime`, `volume`, `playbackRate`, `level`.

**Events**:
- standard media events, re-dispatched on the element: `play`, `pause`, `timeupdate`, `ended`…
- Kito events:
  - `kito-ready`, `kito-qualitychange`, `kito-theaterchange`;
  - `kito-fullscreenchange`, `kito-pipchange`;
  - `kito-error` (`fatal: false` while falling back to the next source);
  - `kito-next`.

## Theming

```css
kito-player {
  --kito-accent: #ff1f44;       /* progress bar, big play button, badges */
  --kito-radius: 12px;
  --kito-font: 'Inter', system-ui, sans-serif;
  --kito-controls-height: 48px;
  --kito-aspect-ratio: 16 / 9;  /* reserved size, no layout shift */
}
kito-player::part(controls) { /* … */ }
```

## Streaming notes

- hls.js fetches playlists and segments with CORS: serve HLS from an origin that sends `Access-Control-Allow-Origin`.
- MP4 files and posters need no CORS: the player never sets `crossorigin` unless you ask for it.
- Captions, chapters and storyboard VTT files are fetched with CORS. Sprite images are plain CSS backgrounds.
- `kito-player-web/qoe` exports `observeQoe(video)`, which measures any `<video>` element: time to first frame, stalls, seek latency, dropped frames and time per resolution.

## License

MIT
