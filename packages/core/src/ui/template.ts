import { h, svg } from '../core/dom';
import { icons } from './icons';

/** Every element the player updates, built once per instance. */
export interface Refs {
  ambient: HTMLDivElement;
  root: HTMLDivElement;
  video: HTMLVideoElement;
  poster: HTMLDivElement;
  surface: HTMLDivElement;
  captions: HTMLDivElement;
  titlebar: HTMLDivElement;
  title: HTMLDivElement;
  bigPlay: HTMLButtonElement;
  bigPlayIcon: SVGSVGElement;
  spinner: HTMLDivElement;
  bezel: HTMLDivElement;
  bezelIcon: SVGSVGElement;
  rippleBack: HTMLDivElement;
  rippleBackText: HTMLSpanElement;
  rippleForward: HTMLDivElement;
  rippleForwardText: HTMLSpanElement;
  toast: HTMLDivElement;
  speedBadge: HTMLDivElement;
  unmute: HTMLButtonElement;
  unmuteText: HTMLSpanElement;
  error: HTMLDivElement;
  errorText: HTMLParagraphElement;
  errorRetry: HTMLButtonElement;
  end: HTMLDivElement;
  endReplay: HTMLButtonElement;
  endReplayLabel: HTMLSpanElement;
  endNext: HTMLDivElement;
  endNextLabel: HTMLSpanElement;
  endNextTitle: HTMLSpanElement;
  endNextThumb: HTMLDivElement;
  endNextRing: SVGCircleElement;
  endNextPlay: HTMLButtonElement;
  endNextCancel: HTMLButtonElement;
  bottom: HTMLDivElement;
  progress: HTMLDivElement;
  segments: HTMLDivElement;
  scrubber: HTMLDivElement;
  preview: HTMLDivElement;
  previewThumb: HTMLDivElement;
  previewChapter: HTMLDivElement;
  previewTime: HTMLDivElement;
  playBtn: HTMLButtonElement;
  playIcon: SVGSVGElement;
  nextBtn: HTMLButtonElement;
  volume: HTMLDivElement;
  muteBtn: HTMLButtonElement;
  muteIcon: SVGSVGElement;
  volumeSlider: HTMLDivElement;
  volumeFill: HTMLDivElement;
  volumeKnob: HTMLDivElement;
  time: HTMLButtonElement;
  timeCurrent: HTMLSpanElement;
  timeDuration: HTMLSpanElement;
  chapterChip: HTMLButtonElement;
  chapterChipText: HTMLSpanElement;
  captionsBtn: HTMLButtonElement;
  captionsIcon: SVGSVGElement;
  settingsBtn: HTMLButtonElement;
  settingsBadge: HTMLSpanElement;
  pipBtn: HTMLButtonElement;
  theaterBtn: HTMLButtonElement;
  theaterIcon: SVGSVGElement;
  fullscreenBtn: HTMLButtonElement;
  fullscreenIcon: SVGSVGElement;
  menu: HTMLDivElement;
  tooltip: HTMLDivElement;
  live: HTMLDivElement;
  layer: HTMLDivElement;
}

function iconButton(className: string, icon: SVGSVGElement, part: string): HTMLButtonElement {
  return h('button', { class: `btn ${className}`, type: 'button', part }, icon);
}

export function buildTemplate(): { fragment: DocumentFragment; refs: Refs } {
  const video = h('video', { part: 'video', playsinline: true, 'webkit-playsinline': true, preload: 'metadata' });
  video.disableRemotePlayback = false;

  const bigPlayIcon = svg(icons.play);
  const bezelIcon = svg(icons.play);
  const playIcon = svg(icons.play);
  const muteIcon = svg(icons.volumeHigh);
  const captionsIcon = svg(icons.captions);
  const theaterIcon = svg(icons.theater);
  const fullscreenIcon = svg(icons.fullscreen);

  const rippleBackText = h('span', { class: 'ripple-text' });
  const rippleForwardText = h('span', { class: 'ripple-text' });
  const errorText = h('p', { class: 'error-text' });
  const errorRetry = h('button', { class: 'pill', type: 'button' });

  const endReplayLabel = h('span');
  const endReplay = h('button', { class: 'end-replay', type: 'button' }, svg(icons.replay), endReplayLabel);
  const endNextRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  endNextRing.setAttribute('cx', '22');
  endNextRing.setAttribute('cy', '22');
  endNextRing.setAttribute('r', '20');
  endNextRing.setAttribute('pathLength', '100');
  endNextRing.setAttribute('class', 'ring-fg');
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ring.setAttribute('viewBox', '0 0 44 44');
  ring.setAttribute('class', 'ring');
  ring.setAttribute('aria-hidden', 'true');
  const ringBg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  ringBg.setAttribute('cx', '22');
  ringBg.setAttribute('cy', '22');
  ringBg.setAttribute('r', '20');
  ringBg.setAttribute('class', 'ring-bg');
  ring.append(ringBg, endNextRing);
  const endNextPlay = h('button', { class: 'end-next-play', type: 'button' }, ring, svg(icons.next));
  const endNextLabel = h('span', { class: 'end-next-label' });
  const endNextTitle = h('span', { class: 'end-next-title' });
  const endNextThumb = h('div', { class: 'end-next-thumb' });
  const endNextCancel = h('button', { class: 'pill ghost', type: 'button' });
  const endNext = h(
    'div',
    { class: 'end-next', hidden: true },
    endNextThumb,
    h('div', { class: 'end-next-body' }, endNextLabel, endNextTitle, h('div', { class: 'end-next-actions' }, endNextPlay, endNextCancel)),
  );

  const scrubber = h('div', { class: 'scrubber', part: 'scrubber' });
  const segments = h('div', { class: 'segments' });
  const previewThumb = h('div', { class: 'preview-thumb' });
  const previewChapter = h('div', { class: 'preview-chapter' });
  const previewTime = h('div', { class: 'preview-time' });
  const preview = h('div', { class: 'preview', part: 'preview', 'aria-hidden': 'true' }, previewChapter, previewThumb, previewTime);
  const progress = h(
    'div',
    { class: 'progress', part: 'progress', role: 'slider', tabindex: 0, 'aria-valuemin': 0, 'aria-valuemax': 0, 'aria-valuenow': 0 },
    segments,
    scrubber,
  );

  const playBtn = iconButton('play', playIcon, 'play-button');
  const nextBtn = iconButton('next', svg(icons.next), 'next-button');
  nextBtn.hidden = true;
  const muteBtn = iconButton('mute', muteIcon, 'mute-button');
  const volumeFill = h('div', { class: 'volume-fill' });
  const volumeKnob = h('div', { class: 'volume-knob' });
  const volumeSlider = h(
    'div',
    { class: 'volume-slider', role: 'slider', tabindex: 0, 'aria-valuemin': 0, 'aria-valuemax': 100 },
    h('div', { class: 'volume-track' }, volumeFill),
    volumeKnob,
  );
  const volume = h('div', { class: 'volume' }, muteBtn, volumeSlider);
  const timeCurrent = h('span', { class: 'time-current' }, '0:00');
  const timeDuration = h('span', { class: 'time-duration' }, '0:00');
  const time = h('button', { class: 'time', type: 'button', part: 'time' }, timeCurrent, h('span', { class: 'time-sep' }, ' / '), timeDuration);
  const chapterChipText = h('span', { class: 'chip-text' });
  const chapterChip = h('button', { class: 'chapter-chip', type: 'button', hidden: true }, h('span', { class: 'chip-dot', 'aria-hidden': 'true' }, '•'), chapterChipText, svg(icons.chevronRight));

  const captionsBtn = iconButton('cc', captionsIcon, 'captions-button');
  captionsBtn.hidden = true;
  const settingsBadge = h('span', { class: 'badge', hidden: true }, 'HD');
  const settingsBtn = h('button', { class: 'btn settings', type: 'button', part: 'settings-button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, svg(icons.settings), settingsBadge);
  const pipBtn = iconButton('pip', svg(icons.pip), 'pip-button');
  pipBtn.hidden = true;
  const theaterBtn = iconButton('theater-btn', theaterIcon, 'theater-button');
  const fullscreenBtn = iconButton('fullscreen', fullscreenIcon, 'fullscreen-button');

  const bottom = h(
    'div',
    { class: 'bottom', part: 'controls' },
    progress,
    h(
      'div',
      { class: 'bar' },
      h('div', { class: 'left' }, playBtn, nextBtn, volume, time, chapterChip),
      h('div', { class: 'right' }, captionsBtn, settingsBtn, pipBtn, theaterBtn, fullscreenBtn),
    ),
  );

  const title = h('div', { class: 'title-text' });
  const titlebar = h('div', { class: 'titlebar', part: 'title' }, title);
  const bigPlay = h('button', { class: 'big-play', type: 'button', part: 'big-play' }, bigPlayIcon);
  const spinner = h('div', { class: 'spinner', role: 'progressbar' }, h('div', { class: 'spinner-ring' }));
  const bezel = h('div', { class: 'bezel', 'aria-hidden': 'true' }, bezelIcon);
  const rippleBack = h('div', { class: 'ripple back', 'aria-hidden': 'true' }, h('div', { class: 'ripple-body' }, svg(icons.backward), rippleBackText));
  const rippleForward = h('div', { class: 'ripple forward', 'aria-hidden': 'true' }, h('div', { class: 'ripple-body' }, svg(icons.forward), rippleForwardText));
  const toast = h('div', { class: 'toast', 'aria-hidden': 'true' });
  const speedBadge = h('div', { class: 'speed-badge', 'aria-hidden': 'true' }, '2x', svg(icons.forward));
  const unmuteText = h('span');
  const unmute = h('button', { class: 'unmute pill', type: 'button', part: 'unmute', hidden: true }, svg(icons.volumeMute), unmuteText);
  const error = h('div', { class: 'error', part: 'error', role: 'alert', hidden: true }, svg(icons.alert, 'icon error-icon'), errorText, errorRetry);
  const end = h('div', { class: 'end', hidden: true }, endReplay, endNext);
  const captions = h('div', { class: 'captions', part: 'captions' });
  const surface = h('div', { class: 'surface' });
  const poster = h('div', { class: 'poster', part: 'poster' });
  const menu = h('div', { class: 'menu', part: 'menu', role: 'menu', hidden: true });
  const tooltip = h('div', { class: 'tooltip', role: 'tooltip', 'aria-hidden': 'true' });
  const live = h('div', { class: 'sr-only', 'aria-live': 'polite' });
  const layer = h('div', { class: 'layer' });

  const root = h(
    'div',
    { class: 'kp', part: 'container', 'data-paused': '', 'data-controls': '' },
    video,
    poster,
    captions,
    surface,
    h('div', { class: 'shade top', 'aria-hidden': 'true' }),
    h('div', { class: 'shade bottom-shade', 'aria-hidden': 'true' }),
    titlebar,
    spinner,
    bezel,
    rippleBack,
    rippleForward,
    toast,
    speedBadge,
    unmute,
    bigPlay,
    end,
    error,
    bottom,
    preview,
    menu,
    tooltip,
    layer,
    live,
  );
  const ambient = h('div', { class: 'ambient', 'aria-hidden': 'true' });

  const fragment = document.createDocumentFragment();
  fragment.append(ambient, root);

  return {
    fragment,
    refs: {
      ambient,
      root,
      video,
      poster,
      surface,
      captions,
      titlebar,
      title,
      bigPlay,
      bigPlayIcon,
      spinner,
      bezel,
      bezelIcon,
      rippleBack,
      rippleBackText,
      rippleForward,
      rippleForwardText,
      toast,
      speedBadge,
      unmute,
      unmuteText,
      error,
      errorText,
      errorRetry,
      end,
      endReplay,
      endReplayLabel,
      endNext,
      endNextLabel,
      endNextTitle,
      endNextThumb,
      endNextRing,
      endNextPlay,
      endNextCancel,
      bottom,
      progress,
      segments,
      scrubber,
      preview,
      previewThumb,
      previewChapter,
      previewTime,
      playBtn,
      playIcon,
      nextBtn,
      volume,
      muteBtn,
      muteIcon,
      volumeSlider,
      volumeFill,
      volumeKnob,
      time,
      timeCurrent,
      timeDuration,
      chapterChip,
      chapterChipText,
      captionsBtn,
      captionsIcon,
      settingsBtn,
      settingsBadge,
      pipBtn,
      theaterBtn,
      theaterIcon,
      fullscreenBtn,
      fullscreenIcon,
      menu,
      tooltip,
      live,
      layer,
    },
  };
}
