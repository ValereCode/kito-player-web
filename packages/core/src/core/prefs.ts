/**
 * Preferences and resume positions persisted in localStorage.
 * Every access is guarded: private mode, disabled storage and SSR simply do nothing.
 */

export interface KitoPrefs {
  volume?: number;
  muted?: boolean;
  rate?: number;
  /** Preferred height in pixels; 0 or absent = automatic. */
  quality?: number;
  /** Preferred subtitle language, null = off. */
  captions?: string | null;
  theater?: boolean;
  ambient?: boolean;
}

const PREFS_KEY = 'kito:prefs:v1';
const RESUME_KEY = 'kito:resume:v1';
const RESUME_MAX_ENTRIES = 200;
/** Positions this close to the start or the end are not worth resuming. */
const RESUME_MIN = 10;
const RESUME_TAIL = 15;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readJson<T>(key: string): T | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or disabled storage */
  }
}

/** Reads the saved player preferences (also useful to lay out a page before the player exists). */
export function readKitoPrefs(): KitoPrefs {
  const prefs = readJson<KitoPrefs>(PREFS_KEY);
  return prefs && typeof prefs === 'object' ? prefs : {};
}

export function writeKitoPrefs(patch: KitoPrefs): void {
  writeJson(PREFS_KEY, { ...readKitoPrefs(), ...patch });
}

interface ResumeEntry {
  /** Position in seconds. */
  t: number;
  /** Duration in seconds. */
  d: number;
  /** Last update (ms since epoch), used to evict old entries. */
  at: number;
}

type ResumeMap = Record<string, ResumeEntry>;

/**
 * True when `position` is worth resuming: not in the first seconds, not in the last ones.
 * Margins shrink with short videos (5 % / 10 % of the duration) so a 1-minute clip can resume too.
 */
function isResumable(position: number, duration: number): boolean {
  const head = Math.min(RESUME_MIN, duration * 0.05);
  const tail = Math.min(RESUME_TAIL, duration * 0.1);
  return position >= head && position <= duration - tail;
}

/** Returns the position to resume from, or null when there is nothing useful to resume. */
export function readResume(key: string): number | null {
  const map = readJson<ResumeMap>(RESUME_KEY);
  const entry = map?.[key];
  if (!entry || !Number.isFinite(entry.t) || !Number.isFinite(entry.d)) return null;
  return isResumable(entry.t, entry.d) ? entry.t : null;
}

export function writeResume(key: string, position: number, duration: number): void {
  if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return;
  const map = readJson<ResumeMap>(RESUME_KEY) ?? {};
  if (!isResumable(position, duration)) {
    if (!(key in map)) return;
    delete map[key];
  } else {
    map[key] = { t: Math.floor(position), d: Math.floor(duration), at: Date.now() };
  }
  const keys = Object.keys(map);
  if (keys.length > RESUME_MAX_ENTRIES) {
    keys
      .sort((a, b) => (map[a]?.at ?? 0) - (map[b]?.at ?? 0))
      .slice(0, keys.length - RESUME_MAX_ENTRIES)
      .forEach((k) => delete map[k]);
  }
  writeJson(RESUME_KEY, map);
}

export function clearResume(key: string): void {
  const map = readJson<ResumeMap>(RESUME_KEY);
  if (!map || !(key in map)) return;
  delete map[key];
  writeJson(RESUME_KEY, map);
}
