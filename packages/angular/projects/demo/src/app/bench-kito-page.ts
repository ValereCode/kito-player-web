import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, viewChild } from '@angular/core';
import { KitoPlayerComponent, type KitoSource } from 'ngx-kito-player';
import { exposeBench } from './bench';

/** /bench/kito?src=<hls or mp4>&fallback=<mp4>&poster=&storyboard= */
@Component({
  selector: 'app-bench-kito-page',
  imports: [KitoPlayerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <ngx-kito-player
        [sources]="sources()"
        [poster]="poster() ?? null"
        [storyboard]="storyboard() ?? null"
        videoTitle="Banc d'essai — Kito"
        autoplay
        noPrefs
      />
    </div>
  `,
})
export class BenchKitoPage {
  readonly src = input<string>('');
  readonly fallback = input<string | undefined>();
  readonly poster = input<string | undefined>();
  readonly storyboard = input<string | undefined>();

  private readonly player = viewChild.required(KitoPlayerComponent);
  private readonly sourceSetAt = performance.now();

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Attach the collector to the inner <video> as early as Videogular's (same hook, same moment).
    afterNextRender(() => {
      const qoe = exposeBench('kito', this.player().element.media, this.sourceSetAt);
      destroyRef.onDestroy(() => qoe.dispose());
    });
  }

  protected readonly sources = computed<KitoSource[]>(() => {
    const list: KitoSource[] = [{ src: this.src() }];
    const fallback = this.fallback();
    if (fallback) list.push({ src: fallback, type: 'video/mp4' });
    return list;
  });
}
