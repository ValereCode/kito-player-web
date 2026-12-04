/*
 * Public API of ngx-kito-player.
 */
export { KitoPlayerComponent, type KitoTimeUpdate } from './lib/kito-player.component';
export { readKitoPrefs } from 'kito-player-web';
export type {
  KitoChapter,
  KitoDictionary,
  KitoErrorDetail,
  KitoKeyboardMode,
  KitoLevel,
  KitoNextDetail,
  KitoNextItem,
  KitoPlayerElement,
  KitoPrefer,
  KitoPrefs,
  KitoQualityChangeDetail,
  KitoReadyDetail,
  KitoSource,
  KitoTextTrack,
} from 'kito-player-web';
