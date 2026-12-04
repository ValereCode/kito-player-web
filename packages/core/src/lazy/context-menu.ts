import { h, svg } from '../core/dom';
import type { LazyHost } from '../core/lazy-host';
import { adoptExtraStyles } from '../core/styles';
import { clamp } from '../core/time';
import menuCss from '../styles/menu.css?inline';
import overlaysCss from '../styles/overlays.css?inline';
import { extraIcons, type ExtraIconName } from '../ui/icons-extra';

export interface ContextItem {
  label: string;
  icon: ExtraIconName;
  /** Present for toggles. */
  checked?: boolean;
  action: () => void;
}

/** Custom right-click menu; a second right-click falls back to the browser menu. */
export function openContextMenu(host: LazyHost, clientX: number, clientY: number, items: readonly ContextItem[], onClose: () => void): () => void {
  adoptExtraStyles(host.root, 'menu', menuCss);
  adoptExtraStyles(host.root, 'overlays', overlaysCss);
  const panel = h('div', { class: 'panel ctx', role: 'menu' });
  const dispose = (): void => panel.remove();
  for (const item of items) {
    const toggle = item.checked !== undefined;
    const btn = h(
      'button',
      { class: 'mi', type: 'button', role: toggle ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': toggle ? String(item.checked) : null },
      svg(extraIcons[item.icon]),
      h('span', { class: 'mi-label' }, item.label),
      toggle ? h('span', { class: 'switch', 'aria-hidden': 'true' }) : null,
    );
    btn.addEventListener('click', () => {
      dispose();
      onClose();
      item.action();
    });
    panel.append(btn);
  }
  host.layer.append(panel);
  const rect = host.root.getBoundingClientRect();
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  panel.style.left = `${clamp(clientX - rect.left, 8, Math.max(8, rect.width - width - 8))}px`;
  panel.style.top = `${clamp(clientY - rect.top, 8, Math.max(8, rect.height - height - 8))}px`;
  panel.querySelector('button')?.focus({ preventScroll: true });
  return dispose;
}
