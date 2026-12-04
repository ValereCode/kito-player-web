import { h, svg } from '../core/dom';
import type { LazyHost } from '../core/lazy-host';
import { adoptExtraStyles } from '../core/styles';
import overlaysCss from '../styles/overlays.css?inline';
import { extraIcons as icons } from '../ui/icons-extra';

function bufferAhead(video: HTMLVideoElement): number {
  const t = video.currentTime;
  const ranges = video.buffered;
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= t + 0.1 && ranges.end(i) >= t) return ranges.end(i) - t;
  }
  return 0;
}

/** "Stats for nerds" overlay, refreshed every 500 ms while open. Labels stay technical (English), like the original. */
export function openStats(host: LazyHost, onClose: () => void): () => void {
  adoptExtraStyles(host.root, 'overlays', overlaysCss);
  const body = h('div');
  const close = h('button', { class: 'panel-close', type: 'button', 'aria-label': host.dict.close }, svg(icons.close));
  const panel = h('div', { class: 'panel stats', role: 'dialog', 'aria-label': host.dict.stats }, close, body);
  host.layer.append(panel);

  const update = (): void => {
    const video = host.video;
    const state = host.state();
    const quality = typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;
    const engine = host.engineStats();
    const rows: [string, string][] = [
      ['Engine', String(engine['engine'] ?? state.engine ?? '—')],
      ['Viewport / Frames', `${host.root.clientWidth}×${host.root.clientHeight}*${window.devicePixelRatio} / ${quality ? `${quality.droppedVideoFrames} dropped of ${quality.totalVideoFrames}` : '—'}`],
      ['Current Res', video.videoWidth ? `${video.videoWidth}×${video.videoHeight}` : '—'],
      ['Volume', `${Math.round(video.volume * 100)}%${video.muted ? ' (muted)' : ''}`],
      ['Speed', `${video.playbackRate}x`],
      ['Buffer Health', `${bufferAhead(video).toFixed(2)} s`],
    ];
    for (const [key, value] of Object.entries(engine)) {
      if (key === 'engine') continue;
      rows.push([key.charAt(0).toUpperCase() + key.slice(1), String(value)]);
    }
    body.replaceChildren(
      ...rows.map(([key, value]) => h('div', { class: 'stats-row' }, h('span', { class: 'stats-key' }, key), h('span', null, value))),
    );
  };

  update();
  const timer = setInterval(update, 500);
  const dispose = (): void => {
    clearInterval(timer);
    panel.remove();
  };
  close.addEventListener('click', () => {
    dispose();
    onClose();
  });
  return dispose;
}
