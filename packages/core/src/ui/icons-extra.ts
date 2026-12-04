import type { IconShape } from '../core/dom';

/** Icons only used by lazily loaded UI (settings menu, context menu, overlays). */
export const extraIcons = {
  check: [{ d: 'M5 12.5l4.5 4.5L19 7.5' }],
  chevronLeft: [{ d: 'M14.5 6l-6 6 6 6' }],
  speed: [{ d: 'M4.4 16.5a8.5 8.5 0 1 1 15.2 0' }, { d: 'M12 13.5l3.8-4.3' }],
  quality: [{ d: 'M12 3.5l8.5 4.7-8.5 4.7-8.5-4.7L12 3.5z' }, { d: 'M3.5 12.5l8.5 4.7 8.5-4.7' }, { d: 'M3.5 16.4l8.5 4.6 8.5-4.6' }],
  chapters: [{ d: 'M8 6h12M8 12h12M8 18h12' }, { d: 'M4 6h.01M4 12h.01M4 18h.01' }],
  loop: [{ d: 'M17.5 3.5l3 3-3 3' }, { d: 'M3.5 11.5v-1a4 4 0 0 1 4-4h13' }, { d: 'M6.5 20.5l-3-3 3-3' }, { d: 'M20.5 12.5v1a4 4 0 0 1-4 4h-13' }],
  info: [{ d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z' }, { d: 'M12 11v5.5M12 7.8h.01' }],
  keyboard: [
    { d: 'M4 6h16a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 18H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 6z' },
    { d: 'M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8' },
  ],
  link: [{ d: 'M10 14a4.5 4.5 0 0 0 6.4 0l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4l-1 1' }, { d: 'M14 10a4.5 4.5 0 0 0-6.4 0L5 12.6a4.5 4.5 0 0 0 6.4 6.4l1-1' }],
  ambient: [{ d: 'M12 3v2M12 19v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M3 12h2M19 12h2M4.6 19.4L6 18M18 6l1.4-1.4' }, { d: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z' }],
  close: [{ d: 'M6 6l12 12M18 6L6 18' }],
} satisfies Record<string, readonly IconShape[]>;

export type ExtraIconName = keyof typeof extraIcons;
