import { describe, expect, it } from 'vitest';
import { chapterIndexAt, findCueIndex } from '../src/features/cues';
import { cueToFragment, parseStoryboard, parseVtt, vttToChapters } from '../src/features/vtt';

const CAPTIONS = `WEBVTT

NOTE a comment

1
00:00:00.000 --> 00:00:02.000 align:center
Bonjour <b>tout</b> le monde

00:00:02.500 --> 00:00:04.000
Deuxième
ligne
`;

describe('parseVtt', () => {
  it('parses cues with and without ids, skipping NOTE blocks', () => {
    const cues = parseVtt(CAPTIONS);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ id: '1', start: 0, end: 2, text: 'Bonjour <b>tout</b> le monde' });
    expect(cues[1]).toMatchObject({ id: '', start: 2.5, end: 4, text: 'Deuxième\nligne' });
  });

  it('tolerates CRLF and BOM', () => {
    const cues = parseVtt('﻿WEBVTT\r\n\r\n00:01.000 --> 00:02.000\r\nHi\r\n');
    expect(cues).toEqual([{ id: '', start: 1, end: 2, text: 'Hi' }]);
  });
});

describe('chapters', () => {
  it('converts cues to chapters and finds the current one', () => {
    const chapters = vttToChapters(parseVtt('WEBVTT\n\n00:00.000 --> 00:10.000\nIntro\n\n00:10.000 --> 00:30.000\n<i>Partie 1</i>\n'));
    expect(chapters).toEqual([
      { start: 0, title: 'Intro' },
      { start: 10, title: 'Partie 1' },
    ]);
    expect(chapterIndexAt(chapters, 5)).toBe(0);
    expect(chapterIndexAt(chapters, 10)).toBe(1);
    expect(chapterIndexAt([{ start: 3, title: 'x' }], 1)).toBe(-1);
  });
});

describe('storyboard', () => {
  const VTT = `WEBVTT

00:00:00.000 --> 00:00:05.000
sb/sb_001.jpg#xywh=0,0,160,90

00:00:05.000 --> 00:00:10.000
sb/sb_001.jpg#xywh=160,0,160,90

00:00:10.000 --> 00:00:12.500
https://cdn.example.com/other.jpg#xywh=0,90,160,90
`;

  it('resolves sprite URLs against the VTT URL', () => {
    const frames = parseStoryboard(VTT, 'https://storage.example.com/b/a/abc/storyboard.vtt');
    expect(frames).toHaveLength(3);
    expect(frames[0]).toEqual({ start: 0, end: 5, url: 'https://storage.example.com/b/a/abc/sb/sb_001.jpg', x: 0, y: 0, w: 160, h: 90 });
    expect(frames[1]?.x).toBe(160);
    expect(frames[2]?.url).toBe('https://cdn.example.com/other.jpg');
  });

  it('finds the frame for a time with a binary search', () => {
    const frames = parseStoryboard(VTT, 'https://x.test/storyboard.vtt');
    expect(findCueIndex(frames, 0)).toBe(0);
    expect(findCueIndex(frames, 4.99)).toBe(0);
    expect(findCueIndex(frames, 5)).toBe(1);
    expect(findCueIndex(frames, 11)).toBe(2);
    expect(findCueIndex(frames, 99)).toBe(2);
    expect(findCueIndex([], 1)).toBe(-1);
  });
});

describe('cueToFragment', () => {
  it('keeps safe formatting tags and never creates arbitrary elements', () => {
    const container = document.createElement('div');
    container.append(cueToFragment(document, '<b>Gras</b> <script>alert(1)</script><i>it</i> &amp; <v Paul>voix</v>\nligne 2'));
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('Gras');
    expect(container.querySelector('em')?.textContent).toBe('it');
    expect(container.querySelectorAll('br')).toHaveLength(1);
    expect(container.textContent).toContain('alert(1)');
    expect(container.textContent).toContain('& voix');
  });
});
