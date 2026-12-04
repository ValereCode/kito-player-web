import type { KitoDictionary } from '../types';

export const fr: KitoDictionary = {
  play: 'Lire',
  pause: 'Pause',
  replay: 'Revoir',
  next: 'Suivante',
  mute: 'Couper le son',
  unmute: 'Réactiver le son',
  volume: 'Volume',
  settings: 'Paramètres',
  speed: 'Vitesse de lecture',
  normal: 'Normale',
  custom: 'Personnalisée',
  quality: 'Qualité',
  auto: 'Auto',
  subtitles: 'Sous-titres',
  off: 'Désactivés',
  chapters: 'Chapitres',
  theater: 'Mode cinéma',
  defaultView: 'Affichage par défaut',
  fullscreen: 'Plein écran',
  exitFullscreen: 'Quitter le plein écran',
  pip: 'Image dans l’image',
  exitPip: 'Quitter l’image dans l’image',
  seekBack: 'Reculer de {n} secondes',
  seekForward: 'Avancer de {n} secondes',
  seconds: '{n} secondes',
  progress: 'Barre de progression',
  loading: 'Chargement',
  tapToUnmute: 'Activer le son',
  errorTitle: 'Impossible de lire cette vidéo.',
  errorNetwork: 'Problème de connexion. Vérifiez votre réseau.',
  errorDecode: 'Ce format vidéo ne peut pas être décodé.',
  errorUnsupported: 'Ce format vidéo n’est pas pris en charge par votre navigateur.',
  retry: 'Réessayer',
  upNext: 'À suivre',
  playNow: 'Lire maintenant',
  cancel: 'Annuler',
  resumed: 'Reprise à {t}',
  loop: 'Lire en boucle',
  stats: 'Statistiques avancées',
  shortcuts: 'Raccourcis clavier',
  close: 'Fermer',
  ambient: 'Mode ambiant',
  copyUrl: 'Copier l’URL de la vidéo',
  copyUrlAtTime: 'Copier l’URL de la vidéo à cet instant',
  copied: 'Lien copié',
  hours: 'heures',
  minutes: 'minutes',
  secondsLong: 'secondes',
  of: 'sur',
  jumpTo: 'Aller à 0 % … 90 % de la vidéo',
  frameByFrame: 'Image précédente / suivante (en pause)',
  slowerFaster: 'Ralentir / accélérer',
  startEnd: 'Début / fin de la vidéo',
};

const dictionaries: Record<string, KitoDictionary> = { fr };

/** Languages shipped as lazy chunks (French is built in). */
const loaders: Record<string, () => Promise<KitoDictionary>> = {
  en: () => import('./i18n-en').then((m) => m.en),
};

export function baseLanguage(lang: string | null | undefined): string {
  return (lang || '').toLowerCase().split('-')[0] ?? '';
}

/** True when the language exists but its dictionary still has to be downloaded. */
export function needsDictionary(lang: string | null | undefined): boolean {
  const base = baseLanguage(lang);
  return !(base in dictionaries) && base in loaders;
}

/** Downloads (once) the dictionary of a language. */
export async function loadDictionary(lang: string | null | undefined): Promise<void> {
  const base = baseLanguage(lang);
  const load = loaders[base];
  if (!load || base in dictionaries) return;
  dictionaries[base] = await load();
}

/** Picks a dictionary from a BCP 47 tag (`fr-FR` → fr). Defaults to French (also while another one loads). */
export function resolveDictionary(lang: string | null | undefined, overrides?: Partial<KitoDictionary> | null): KitoDictionary {
  const dict = dictionaries[baseLanguage(lang)] ?? fr;
  return overrides ? { ...dict, ...overrides } : dict;
}

/** Replaces `{name}` placeholders. */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => (key in values ? String(values[key]) : `{${key}}`));
}
