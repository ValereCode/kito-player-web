import type { KitoDictionary } from '../types';
import type { PlayerState } from './state';

/** What the lazily loaded modules (stats, shortcuts, context menu, ambient) may use. */
export interface LazyHost {
  readonly root: HTMLElement;
  readonly layer: HTMLElement;
  readonly video: HTMLVideoElement;
  readonly dict: KitoDictionary;
  state(): Readonly<PlayerState>;
  engineStats(): Record<string, string | number>;
}
