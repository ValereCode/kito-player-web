import 'kito-player-web/define';
import { observeQoe } from 'kito-player-web/qoe';
import type { KitoPlayerElement, KitoSource } from 'kito-player-web';

interface Demo {
  label: string;
  setup(stage: HTMLElement): KitoPlayerElement | void;
}

const FIXTURES = {
  mp4: '/clip.mp4',
  mp4MoovEnd: '/clip-moov-end.mp4',
  portrait: '/portrait.mp4',
  noAudio: '/noaudio.mp4',
  hls: '/hls/master.m3u8',
  storyboard: '/storyboard/storyboard.vtt',
  chapters: '/chapters.vtt',
  captionsFr: '/captions.fr.vtt',
  captionsEn: '/captions.en.vtt',
  poster: '/poster.jpg',
};

/** Public test stream (Big Buck Bunny, CC-BY Blender Foundation) — needs network. */
const REMOTE_HLS = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

function player(sources: KitoSource[] | string, extra: Partial<KitoPlayerElement> = {}): KitoPlayerElement {
  const el = document.createElement('kito-player');
  if (typeof sources === 'string') el.src = sources;
  else el.sources = sources;
  Object.assign(el, extra);
  return el;
}

const demos: Record<string, Demo> = {
  full: {
    label: 'Complet (HLS + aperçus + chapitres + sous-titres)',
    setup: (stage) => {
      const el = player([{ src: FIXTURES.hls }, { src: FIXTURES.mp4, type: 'video/mp4' }], {
        poster: FIXTURES.poster,
        videoTitle: 'Clip de test Kito — HLS adaptatif',
        storyboard: FIXTURES.storyboard,
        chapters: FIXTURES.chapters,
        resumeKey: 'playground:full',
        keyboard: 'page',
        ambient: true,
        shareUrl: location.href,
        next: { title: 'Vidéo suivante : clip portrait', poster: FIXTURES.poster, countdown: 5 },
        captions: [
          { src: FIXTURES.captionsFr, srclang: 'fr', label: 'Français', default: true },
          { src: FIXTURES.captionsEn, srclang: 'en', label: 'English' },
        ],
      });
      stage.append(el);
      return el;
    },
  },
  mp4: {
    label: 'MP4 progressif',
    setup: (stage) => {
      const el = player(FIXTURES.mp4, { poster: FIXTURES.poster, videoTitle: 'MP4 progressif', storyboard: FIXTURES.storyboard });
      stage.append(el);
      return el;
    },
  },
  qualities: {
    label: 'MP4 multi-qualités',
    setup: (stage) => {
      const el = player(
        [
          { src: FIXTURES.mp4, type: 'video/mp4', height: 360, label: '360p' },
          { src: FIXTURES.mp4MoovEnd, type: 'video/mp4', height: 240, label: '240p' },
        ],
        { videoTitle: 'Qualités progressives' },
      );
      stage.append(el);
      return el;
    },
  },
  hls: {
    label: 'HLS (fixture)',
    setup: (stage) => {
      const el = player(FIXTURES.hls, { videoTitle: 'HLS local', storyboard: FIXTURES.storyboard });
      stage.append(el);
      return el;
    },
  },
  fallback: {
    label: 'Repli HLS 404 → MP4',
    setup: (stage) => {
      const el = player([{ src: '/missing/master.m3u8' }, { src: FIXTURES.mp4, type: 'video/mp4' }], { videoTitle: 'Repli' });
      stage.append(el);
      return el;
    },
  },
  error: {
    label: 'Erreur (aucune source lisible)',
    setup: (stage) => {
      const el = player([{ src: '/missing/a.m3u8' }, { src: '/missing/b.mp4', type: 'video/mp4' }]);
      stage.append(el);
      return el;
    },
  },
  portrait: {
    label: 'Portrait',
    setup: (stage) => {
      const el = player(FIXTURES.portrait, { videoTitle: 'Portrait' });
      el.style.setProperty('--kito-aspect-ratio', '9 / 16');
      el.style.maxWidth = '360px';
      stage.append(el);
      return el;
    },
  },
  noaudio: {
    label: 'Sans audio',
    setup: (stage) => {
      const el = player(FIXTURES.noAudio, { videoTitle: 'Sans audio' });
      stage.append(el);
      return el;
    },
  },
  remote: {
    label: 'HLS distant (Mux test stream)',
    setup: (stage) => {
      const el = player(REMOTE_HLS, { videoTitle: 'Big Buck Bunny (CC-BY Blender Foundation)', ambient: true });
      stage.append(el);
      return el;
    },
  },
  many: {
    label: '12 lecteurs (lazy)',
    setup: (stage) => {
      const grid = document.createElement('div');
      grid.className = 'grid';
      for (let i = 0; i < 12; i++) grid.append(player(i % 2 ? FIXTURES.mp4 : FIXTURES.hls, { lazy: true, poster: FIXTURES.poster }));
      stage.append(grid);
    },
  },
};

const params = new URLSearchParams(location.search);
const current = params.get('demo') ?? 'full';
const nav = document.getElementById('nav')!;
for (const [id, demo] of Object.entries(demos)) {
  const a = document.createElement('a');
  a.href = `?demo=${id}`;
  a.textContent = demo.label;
  if (id === current) a.setAttribute('aria-current', 'page');
  nav.append(a, ' ');
}

const log = document.getElementById('log')!;
const write = (line: string): void => {
  log.textContent = `${new Date().toISOString().slice(11, 23)} ${line}\n${log.textContent ?? ''}`.slice(0, 8000);
};

const stage = document.getElementById('stage')!;
const main = document.getElementById('main')!;
const el = (demos[current] ?? demos['full']!).setup(stage);

if (el) {
  const qoe = observeQoe(el.media);
  // Every Kito event since creation (tests read it: some events fire before they could subscribe).
  const kitoEvents: { type: string; detail: unknown }[] = [];
  (window as unknown as Record<string, unknown>)['kito'] = el;
  (window as unknown as Record<string, unknown>)['kitoQoe'] = qoe;
  (window as unknown as Record<string, unknown>)['kitoEvents'] = kitoEvents;
  for (const type of ['kito-ready', 'kito-qualitychange', 'kito-theaterchange', 'kito-fullscreenchange', 'kito-pipchange', 'kito-error', 'kito-next']) {
    el.addEventListener(type, (e) => {
      const detail = (e as CustomEvent).detail;
      kitoEvents.push({ type, detail });
      write(`${type} ${JSON.stringify(detail)}`);
    });
  }
  for (const type of ['play', 'pause', 'ended', 'seeked']) el.addEventListener(type, () => write(type));
  el.addEventListener('kito-theaterchange', (e) => main.classList.toggle('theater', (e as CustomEvent<{ theater: boolean }>).detail.theater));
  el.addEventListener('kito-next', () => write('→ navigation vers la vidéo suivante (app)'));
}
