# ngx-kito-player

Angular wrapper of [Kito Player](https://www.npmjs.com/package/kito-player-web), a fast YouTube-like video player Web Component.

- A standalone component with **signal inputs** and `OnPush`.
- Works **zoneless**: media listeners run outside Angular, and only the (throttled) outputs re-enter it.
- No `CUSTOM_ELEMENTS_SCHEMA` needed in your app.
- Requires Angular ≥ 20.1.

```sh
npm install ngx-kito-player
```

```ts
import { KitoPlayerComponent, readKitoPrefs, type KitoSource } from 'ngx-kito-player';

@Component({
  imports: [KitoPlayerComponent],
  template: `
    <ngx-kito-player
      [sources]="sources()"
      [poster]="lesson().thumbnail"
      [videoTitle]="lesson().title"
      [storyboard]="lesson().storyboardUrl"
      [resumeKey]="lesson().id"
      keyboard="page"
      [(theater)]="theater"
      (ended)="markCompleted()"
      (nextRequest)="openNext()"
    />
  `,
})
export class WatchPage {
  readonly theater = signal(readKitoPrefs().theater ?? false);
  readonly sources = computed<KitoSource[]>(() => [
    { src: this.lesson().hlsUrl },
    { src: this.lesson().mp4Url, type: 'video/mp4' },
  ]);
}
```

Give `sources`, `captions` and `chapters` a stable reference (`computed`). The player also ignores arrays whose content is identical, so a re-render never reloads the video.

**Inputs**:
- media: `sources`, `poster`, `videoTitle`, `storyboard`, `chapters`, `captions`;
- playback: `startTime`, `autoplay`, `muted`, `loop`, `preload`, `resumeKey`, `prefer`, `lazy`;
- interface: `keyboard`, `lang`, `ambient`, `shareUrl`, `next`, `i18n`;
- configuration: `noPrefs`, `hlsConfig`, `timeUpdateInterval` (ms, default 1000);
- two-way: `theater` (model).

**Outputs**:
- playback: `ready`, `play`, `pause`, `ended`, `timeUpdate`, `durationChange`;
- state: `qualityChange`, `fullscreenChange`, `pipChange`;
- `playerError`, `nextRequest`.

**Template reference** (`#p="kitoPlayer"`): `p.playVideo()`, `p.pauseVideo()`, `p.togglePlay()`, `p.seek(s)`, `p.toggleFullscreen()`. `p.element` gives the full `<kito-player>` API.

MIT
