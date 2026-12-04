/** Tiny DOM helpers (no innerHTML anywhere in the player). */

export type AttrValue = string | number | boolean | null | undefined;
export type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, AttrValue> | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const name in attrs) {
      const value = attrs[name];
      if (value === false || value === null || value === undefined) continue;
      if (name === 'class') el.className = String(value);
      else el.setAttribute(name, value === true ? '' : String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child);
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** One SVG shape: a path, filled or stroked. */
export interface IconShape {
  d: string;
  fill?: boolean;
}

export function svg(shapes: readonly IconShape[], className = 'icon'): SVGSVGElement {
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('class', className);
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('focusable', 'false');
  for (const shape of shapes) el.appendChild(path(shape));
  return el;
}

function path(shape: IconShape): SVGPathElement {
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', shape.d);
  if (shape.fill) {
    p.setAttribute('fill', 'currentColor');
  } else {
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
  }
  return p;
}

/** Replaces the shapes of an existing icon (used to swap play/pause etc. without new nodes). */
export function setIcon(el: SVGSVGElement, shapes: readonly IconShape[]): void {
  if (el.dataset['icon'] === shapes.map((s) => s.d).join('|')) return;
  el.replaceChildren(...shapes.map(path));
  el.dataset['icon'] = shapes.map((s) => s.d).join('|');
}

/** Deepest focused element, crossing open shadow roots. */
export function deepActiveElement(root: Document | ShadowRoot = document): Element | null {
  let active = root.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}
