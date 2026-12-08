import { h, svg } from '../core/dom';
import type { MenuPanel, PlayerState } from '../core/state';
import { formatTime } from '../core/time';
import { chapterIndexAt } from '../features/cues';
import { PLAYBACK_RATES } from '../features/keyboard';
import menuCssText from '../styles/menu.css?inline';
import type { KitoDictionary } from '../types';
import { extraIcons } from './icons-extra';
import { icons as baseIcons } from './icons';

/**
 * Lazily loaded with the settings menu (prefetched when the browser is idle).
 * Typed as a plain string so the emitted .d.ts never references a `?inline` CSS module.
 */
export const menuCss: string = menuCssText;

const icons = { ...baseIcons, ...extraIcons };
type IconName = keyof typeof icons;

export interface MenuContext {
  dict: KitoDictionary;
  state: Readonly<PlayerState>;
  ambientAvailable: boolean;
  open(panel: MenuPanel): void;
  close(): void;
  setRate(rate: number): void;
  setLevel(index: number): void;
  setTrack(index: number): void;
  seek(time: number): void;
  toggleLoop(): void;
  toggleAmbient(): void;
}

export function rateLabel(rate: number, dict: KitoDictionary): string {
  return Math.abs(rate - 1) < 1e-6 ? dict.normal : String(rate).replace('.', ',');
}

/** "Auto (720p)" when automatic, otherwise the label of the selected level. */
export function qualityValue(state: Readonly<PlayerState>, dict: KitoDictionary): string {
  if (state.level >= 0) return state.levels[state.level]?.label ?? dict.auto;
  const height = state.levels[state.playingLevel]?.height || state.videoHeight;
  return height ? `${dict.auto} (${height}p)` : dict.auto;
}

function row(icon: IconName, label: string, value: string, panel: MenuPanel, ctx: MenuContext): HTMLButtonElement {
  const btn = h(
    'button',
    { class: 'mi', type: 'button', role: 'menuitem', 'aria-haspopup': 'true' },
    svg(icons[icon]),
    h('span', { class: 'mi-label' }, label),
    h('span', { class: 'mi-value' }, value, svg(icons.chevronRight)),
  );
  btn.addEventListener('click', () => ctx.open(panel));
  return btn;
}

function toggle(icon: IconName, label: string, checked: boolean, onToggle: () => void): HTMLButtonElement {
  const btn = h(
    'button',
    { class: 'mi', type: 'button', role: 'menuitemcheckbox', 'aria-checked': String(checked) },
    svg(icons[icon]),
    h('span', { class: 'mi-label' }, label),
    h('span', { class: 'switch', 'aria-hidden': 'true' }),
  );
  btn.addEventListener('click', onToggle);
  return btn;
}

function radio(label: Node | string, checked: boolean, onSelect: () => void, extra?: Node): HTMLButtonElement {
  const check = checked ? svg(icons.check, 'icon mi-check') : h('span', { class: 'mi-check' });
  const btn = h(
    'button',
    { class: 'mi', type: 'button', role: 'menuitemradio', 'aria-checked': String(checked) },
    check,
    h('span', { class: 'mi-label' }, label),
    extra ?? null,
  );
  btn.addEventListener('click', onSelect);
  return btn;
}

function header(title: string, ctx: MenuContext): HTMLButtonElement {
  const btn = h('button', { class: 'menu-header', type: 'button' }, svg(icons.chevronLeft), h('span', null, title));
  btn.addEventListener('click', () => ctx.open('main'));
  return btn;
}

function heightLabel(label: string, height: number): Node {
  const span = h('span', null, label);
  if (height >= 2160) span.append(h('sup', { class: 'hd' }, '4K'));
  else if (height >= 720) span.append(h('sup', { class: 'hd' }, 'HD'));
  return span;
}

/** Builds the nodes of one menu panel. */
export function buildMenuPanel(panel: MenuPanel, ctx: MenuContext): HTMLElement[] {
  const { dict, state } = ctx;
  switch (panel) {
    case 'speed':
      return [
        header(dict.speed, ctx),
        ...PLAYBACK_RATES.map((rate) => radio(rateLabel(rate, dict), Math.abs(state.rate - rate) < 1e-6, () => ctx.setRate(rate))),
      ];
    case 'quality': {
      const sorted = [...state.levels].sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);
      const items = sorted.map((level) => radio(heightLabel(level.label, level.height), state.level === level.index, () => ctx.setLevel(level.index)));
      // Progressive qualities cannot switch automatically.
      if (state.engine === 'hls') items.push(radio(qualityValue({ ...state, level: -1 }, dict), state.level < 0, () => ctx.setLevel(-1)));
      return [header(dict.quality, ctx), ...items];
    }
    case 'captions':
      return [
        header(dict.subtitles, ctx),
        radio(dict.off, state.track < 0, () => ctx.setTrack(-1)),
        ...state.tracks.map((t) => radio(t.label, state.track === t.index, () => ctx.setTrack(t.index))),
      ];
    case 'chapters': {
      const current = chapterIndexAt(state.chapters, state.currentTime);
      return [
        header(dict.chapters, ctx),
        ...state.chapters.map((c, i) => radio(c.title, i === current, () => ctx.seek(c.start), h('span', { class: 'mi-time' }, formatTime(c.start)))),
      ];
    }
    case 'main':
    default: {
      const items: HTMLElement[] = [];
      if (state.chapters.length) items.push(row('chapters', dict.chapters, '', 'chapters', ctx));
      if (ctx.ambientAvailable) items.push(toggle('ambient', dict.ambient, state.ambient, ctx.toggleAmbient));
      items.push(toggle('loop', dict.loop, state.loop, ctx.toggleLoop));
      if (state.tracks.length) {
        const active = state.tracks[state.track];
        items.push(row('captions', dict.subtitles, active ? active.label : dict.off, 'captions', ctx));
      }
      items.push(row('speed', dict.speed, rateLabel(state.rate, dict), 'speed', ctx));
      if (state.levels.length) items.push(row('quality', dict.quality, qualityValue(state, dict), 'quality', ctx));
      return items;
    }
  }
}
