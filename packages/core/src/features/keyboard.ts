/**
 * YouTube-style keyboard shortcuts: pure mapping + the rules deciding when a key belongs to the player.
 */

export type KeyAction =
  | { type: 'toggle' }
  | { type: 'seekBy'; seconds: number; ripple: boolean }
  | { type: 'seekTo'; fraction: number }
  | { type: 'volumeBy'; delta: number }
  | { type: 'mute' }
  | { type: 'fullscreen' }
  | { type: 'theater' }
  | { type: 'captions' }
  | { type: 'pip' }
  | { type: 'frame'; direction: 1 | -1 }
  | { type: 'rate'; direction: 1 | -1 }
  | { type: 'help' }
  | { type: 'escape' };

export interface KeyLike {
  key: string;
  code?: string;
}

export function keyToAction(e: KeyLike): KeyAction | null {
  switch (e.key) {
    case ' ':
    case 'k':
    case 'K':
      return { type: 'toggle' };
    case 'j':
    case 'J':
      return { type: 'seekBy', seconds: -10, ripple: true };
    case 'l':
    case 'L':
      return { type: 'seekBy', seconds: 10, ripple: true };
    case 'ArrowLeft':
      return { type: 'seekBy', seconds: -5, ripple: true };
    case 'ArrowRight':
      return { type: 'seekBy', seconds: 5, ripple: true };
    case 'ArrowUp':
      return { type: 'volumeBy', delta: 0.05 };
    case 'ArrowDown':
      return { type: 'volumeBy', delta: -0.05 };
    case 'm':
    case 'M':
      return { type: 'mute' };
    case 'f':
    case 'F':
      return { type: 'fullscreen' };
    case 't':
    case 'T':
      return { type: 'theater' };
    case 'c':
    case 'C':
      return { type: 'captions' };
    case 'i':
    case 'I':
      return { type: 'pip' };
    case 'Home':
      return { type: 'seekTo', fraction: 0 };
    case 'End':
      return { type: 'seekTo', fraction: 1 };
    case ',':
      return { type: 'frame', direction: -1 };
    case '.':
      return { type: 'frame', direction: 1 };
    case '<':
      return { type: 'rate', direction: -1 };
    case '>':
      return { type: 'rate', direction: 1 };
    case '?':
      return { type: 'help' };
    case 'Escape':
      return { type: 'escape' };
  }
  if (/^[0-9]$/.test(e.key)) return { type: 'seekTo', fraction: Number(e.key) / 10 };
  // AZERTY top row without Shift: rely on the physical key.
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code ?? '');
  if (digit) return { type: 'seekTo', fraction: Number(digit[1]) / 10 };
  return null;
}

/** Keys that have a native meaning on focused interactive elements (buttons, links, sliders). */
const NATIVE_KEYS = new Set([' ', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);

export function isEditable(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'file', 'color', 'range'].includes(type);
  }
  return (el as HTMLElement).isContentEditable === true;
}

function isInteractive(el: Element | null): boolean {
  if (!el) return false;
  return !!el.closest(
    'button, a[href], input, select, textarea, summary, [role="button"], [role="link"], [role="slider"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="switch"], [role="option"]',
  );
}

export interface KeyContext {
  /** Element that has the focus (deepest, through shadow roots). */
  target: Element | null;
  /** True when the focus is inside the player (host or shadow content). */
  insidePlayer: boolean;
  /** True when the focus is on a control of the player (button, slider, menu item). */
  onPlayerControl: boolean;
}

export function shouldHandleKey(
  e: Pick<KeyboardEvent, 'key' | 'defaultPrevented' | 'isComposing' | 'ctrlKey' | 'metaKey' | 'altKey'>,
  ctx: KeyContext,
): boolean {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (isEditable(ctx.target)) return false;
  if (ctx.insidePlayer) {
    // A focused control keeps its native keys (Space/Enter on a button, arrows on a slider).
    return !(ctx.onPlayerControl && NATIVE_KEYS.has(e.key));
  }
  // Page mode, focus elsewhere: never act behind a modal, never steal native keys of focused widgets.
  if (ctx.target?.closest('[aria-modal="true"], dialog[open]')) return false;
  if (NATIVE_KEYS.has(e.key) && isInteractive(ctx.target)) return false;
  return true;
}

/** Speeds offered in the menu and stepped through with < and >. */
export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export function stepRate(current: number, direction: 1 | -1): number {
  const rates = PLAYBACK_RATES as readonly number[];
  if (direction > 0) return rates.find((r) => r > current + 1e-6) ?? rates[rates.length - 1]!;
  for (let i = rates.length - 1; i >= 0; i--) if (rates[i]! < current - 1e-6) return rates[i]!;
  return rates[0]!;
}
