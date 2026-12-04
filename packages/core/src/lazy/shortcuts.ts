import { h, svg } from '../core/dom';
import { fmt } from '../core/i18n';
import type { LazyHost } from '../core/lazy-host';
import { adoptExtraStyles } from '../core/styles';
import overlaysCss from '../styles/overlays.css?inline';
import { extraIcons as icons } from '../ui/icons-extra';

/** Keyboard shortcuts dialog (opened with "?"). */
export function openShortcuts(host: LazyHost, onClose: () => void): () => void {
  adoptExtraStyles(host.root, 'overlays', overlaysCss);
  const d = host.dict;
  const entries: [string[], string][] = [
    [['k', '␣'], `${d.play} / ${d.pause}`],
    [['j'], fmt(d.seekBack, { n: 10 })],
    [['l'], fmt(d.seekForward, { n: 10 })],
    [['←'], fmt(d.seekBack, { n: 5 })],
    [['→'], fmt(d.seekForward, { n: 5 })],
    [['↑', '↓'], d.volume],
    [['m'], `${d.mute} / ${d.unmute}`],
    [['f'], d.fullscreen],
    [['t'], d.theater],
    [['c'], d.subtitles],
    [['i'], d.pip],
    [['0', '…', '9'], d.jumpTo],
    [['Home', 'End'], d.startEnd],
    [[',', '.'], d.frameByFrame],
    [['<', '>'], d.slowerFaster],
  ];
  const list = h('dl');
  for (const [keys, label] of entries) {
    const dt = h('dt');
    keys.forEach((k, i) => {
      if (i > 0) dt.append(' ');
      dt.append(k === '…' ? k : h('kbd', null, k));
    });
    list.append(dt, h('dd', null, label));
  }
  const close = h('button', { class: 'panel-close', type: 'button', 'aria-label': d.close }, svg(icons.close));
  const panel = h('div', { class: 'panel shortcuts', role: 'dialog', 'aria-modal': 'false', 'aria-label': d.shortcuts }, close, h('h2', null, d.shortcuts), list);
  host.layer.append(panel);
  close.focus({ preventScroll: true });
  const dispose = (): void => panel.remove();
  close.addEventListener('click', () => {
    dispose();
    onClose();
  });
  return dispose;
}
