import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { KitoPlayerComponent, readKitoPrefs, type KitoSource } from 'ngx-kito-player';

@Component({
  selector: 'app-home-page',
  imports: [KitoPlayerComponent, RouterLink, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <h1>ngx-kito-player — démo</h1>
      <ngx-kito-player
        [sources]="sources"
        poster="/poster.jpg"
        videoTitle="Démo Angular (zoneless)"
        storyboard="/storyboard/storyboard.vtt"
        chapters="/chapters.vtt"
        resumeKey="demo:home"
        keyboard="page"
        ambient
        [(theater)]="theater"
        (timeUpdate)="seconds.set($event.currentTime)"
        (ended)="ended.set(true)"
      />
      <p>
        Mode cinéma : {{ theater() ? 'oui' : 'non' }} · position : {{ seconds() | number: '1.0-0' }} s · terminé :
        {{ ended() ? 'oui' : 'non' }}
      </p>
      <p>
        Banc d'essai :
        <a routerLink="/bench/kito" [queryParams]="{ src: '/hls/master.m3u8', fallback: '/clip.mp4' }">Kito + HLS</a> ·
        <a routerLink="/bench/kito" [queryParams]="{ src: '/clip.mp4' }">Kito + MP4</a> ·
        <a routerLink="/bench/videogular" [queryParams]="{ src: '/clip.mp4' }">Videogular + MP4</a>
      </p>
    </div>
  `,
  styles: ``,
  host: { '[class.theater]': 'theater()' },
})
export class HomePage {
  protected readonly sources: KitoSource[] = [{ src: '/hls/master.m3u8' }, { src: '/clip.mp4', type: 'video/mp4' }];
  protected readonly theater = signal(readKitoPrefs().theater ?? false);
  protected readonly seconds = signal(0);
  protected readonly ended = signal(false);
}
