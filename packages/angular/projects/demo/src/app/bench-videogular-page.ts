import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, viewChild } from '@angular/core';
import { VgBufferingModule } from '@videogular/ngx-videogular/buffering';
import { VgControlsModule } from '@videogular/ngx-videogular/controls';
import { VgCoreModule } from '@videogular/ngx-videogular/core';
import { VgOverlayPlayModule } from '@videogular/ngx-videogular/overlay-play';
import { exposeBench } from './bench';

/**
 * /bench/videogular?src=<mp4> — a typical Videogular player (the setup Kito is meant to replace)
 * (src/app/components/video-player/video-player.html) so the bench compares what is deployed.
 */
@Component({
  selector: 'app-bench-videogular-page',
  imports: [VgCoreModule, VgControlsModule, VgOverlayPlayModule, VgBufferingModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <section class="vg-box">
        <vg-player>
          <vg-overlay-play></vg-overlay-play>
          <vg-buffering></vg-buffering>
          <vg-scrub-bar>
            <vg-scrub-bar-current-time></vg-scrub-bar-current-time>
            <vg-scrub-bar-buffering-time></vg-scrub-bar-buffering-time>
          </vg-scrub-bar>
          <vg-controls [vgAutohide]="true" [vgAutohideTime]="1">
            <vg-play-pause></vg-play-pause>
            <vg-playback-button></vg-playback-button>
            <vg-time-display vgProperty="current" vgFormat="mm:ss"></vg-time-display>
            <vg-scrub-bar class="no-pointer-events"></vg-scrub-bar>
            <vg-time-display vgProperty="total" vgFormat="hh:mm:ss"></vg-time-display>
            <vg-mute></vg-mute>
            <vg-volume></vg-volume>
            <vg-fullscreen></vg-fullscreen>
          </vg-controls>
          <video #media [vgMedia]="$any(media)" id="singleVideo" preload="auto" [src]="src()" autoplay></video>
        </vg-player>
      </section>
    </div>
  `,
})
export class BenchVideogularPage {
  readonly src = input<string>('');
  private readonly media = viewChild.required<ElementRef<HTMLVideoElement>>('media');
  private readonly sourceSetAt = performance.now();

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const qoe = exposeBench('videogular', this.media().nativeElement, this.sourceSetAt);
      destroyRef.onDestroy(() => qoe.dispose());
    });
  }
}
