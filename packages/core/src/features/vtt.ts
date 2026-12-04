import { parseTimestamp } from '../core/time';
import type { KitoChapter } from '../types';
import type { StoryboardFrame } from './cues';

/* Lazily loaded: only when chapters, a storyboard or captions are used. Lookups live in ./cues. */

export interface VttCue {
  id: string;
  start: number;
  end: number;
  text: string;
}

const ARROW = '-->';

/**
 * Small, tolerant WebVTT parser (cues only: NOTE/STYLE/REGION blocks are skipped).
 * Good enough for captions, chapters and storyboard files.
 */
export function parseVtt(input: string): VttCue[] {
  const text = input.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const cues: VttCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
    if (!lines.length) continue;
    const first = lines[0] ?? '';
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(first)) continue;
    let i = 0;
    let id = '';
    if (!first.includes(ARROW)) {
      id = first.trim();
      i = 1;
    }
    const timing = lines[i];
    if (!timing || !timing.includes(ARROW)) continue;
    const [left, right = ''] = timing.split(ARROW);
    const start = parseTimestamp(left ?? '');
    const end = parseTimestamp(right.trim().split(/\s+/)[0] ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    cues.push({ id, start, end, text: lines.slice(i + 1).join('\n') });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export function vttToChapters(cues: readonly VttCue[]): KitoChapter[] {
  return cues
    .map((c) => ({ start: c.start, title: c.text.replace(/<[^>]*>/g, '').trim() }))
    .filter((c) => c.title.length > 0);
}

/** Parses a thumbnails VTT (`sprite.jpg#xywh=x,y,w,h`), resolving image URLs against the VTT URL. */
export function parseStoryboard(input: string, baseUrl: string): StoryboardFrame[] {
  const frames: StoryboardFrame[] = [];
  for (const cue of parseVtt(input)) {
    const ref = cue.text.trim().split('\n')[0] ?? '';
    const hash = ref.indexOf('#');
    const file = hash >= 0 ? ref.slice(0, hash) : ref;
    const match = /xywh=(\d+),(\d+),(\d+),(\d+)/.exec(hash >= 0 ? ref.slice(hash + 1) : '');
    if (!file) continue;
    let url: string;
    try {
      url = new URL(file, baseUrl).href;
    } catch {
      continue;
    }
    frames.push({
      start: cue.start,
      end: cue.end,
      url,
      x: match ? Number(match[1]) : 0,
      y: match ? Number(match[2]) : 0,
      w: match ? Number(match[3]) : 0,
      h: match ? Number(match[4]) : 0,
    });
  }
  return frames;
}

/**
 * Turns cue text into safe DOM: only b, i, u, v and c tags are kept (as spans/strong/em),
 * everything else becomes text. Never uses innerHTML.
 */
export function cueToFragment(doc: Document, text: string): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  const stack: Node[] = [fragment];
  const tokenRe = /<\/?([a-z]+)(?:\.[\w.-]+)?(?:\s[^>]*)?>|([^<]+)|(<)/gi;
  let match: RegExpExecArray | null;
  const top = (): Node => stack[stack.length - 1]!;
  while ((match = tokenRe.exec(text))) {
    const [token, tag, chunk, lt] = match;
    if (chunk !== undefined || lt !== undefined) {
      const content = decodeEntities(chunk ?? '<');
      const parts = content.split('\n');
      parts.forEach((part, i) => {
        if (i > 0) top().appendChild(doc.createElement('br'));
        if (part) top().appendChild(doc.createTextNode(part));
      });
      continue;
    }
    const name = (tag ?? '').toLowerCase();
    const closing = token.startsWith('</');
    if (!['b', 'i', 'u', 'v', 'c'].includes(name)) continue;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const el = doc.createElement(name === 'b' ? 'strong' : name === 'i' ? 'em' : 'span');
    if (name === 'u') el.style.textDecoration = 'underline';
    top().appendChild(el);
    stack.push(el);
  }
  return fragment;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lrm;/g, '‎')
    .replace(/&rlm;/g, '‏')
    .replace(/&amp;/g, '&');
}
