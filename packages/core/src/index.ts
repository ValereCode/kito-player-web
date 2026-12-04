import { KitoPlayerElement } from './element';
import type { KitoPlayerEventMap } from './types';

export { KitoPlayerElement, defineKitoPlayer } from './element';
export { readKitoPrefs, type KitoPrefs } from './core/prefs';
export { formatTime } from './core/time';
export { fr } from './core/i18n';
export { detectKind } from './media/sources';
export { pickEngine } from './media/engine';
export type * from './types';

declare global {
  interface HTMLElementTagNameMap {
    'kito-player': KitoPlayerElement;
  }
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface HTMLElementEventMap extends KitoPlayerEventMap {}
}
