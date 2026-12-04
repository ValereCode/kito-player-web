import { describe, expect, it } from 'vitest';
import { mediaErrorCode, pickEngine, type EngineEnvironment } from '../src/media/engine';
import { needsFullBuild } from '../src/media/hls';
import { detectKind, normalizeSources, pickInitialQuality, qualityGroup } from '../src/media/sources';

const env = (overrides: Partial<EngineEnvironment>): EngineEnvironment => ({ mse: false, nativeHls: false, iphone: false, ...overrides });

describe('pickEngine', () => {
  it('plays files natively', () => {
    expect(pickEngine('file', env({}))).toBe('native');
    expect(pickEngine('file', env({ mse: true, nativeHls: true }))).toBe('native');
  });

  it('prefers hls.js when MediaSource exists, even if canPlayType says "maybe" (Chrome/Edge 142+)', () => {
    expect(pickEngine('hls', env({ mse: true, nativeHls: true }))).toBe('hls');
    expect(pickEngine('hls', env({ mse: true }))).toBe('hls');
  });

  it('uses native HLS on iPhone by default, hls.js on request', () => {
    expect(pickEngine('hls', env({ mse: true, nativeHls: true, iphone: true }))).toBe('native');
    expect(pickEngine('hls', env({ mse: true, nativeHls: true, iphone: true }), 'mse')).toBe('hls');
  });

  it('honours prefer="native" and falls back when MSE is missing', () => {
    expect(pickEngine('hls', env({ mse: true, nativeHls: true }), 'native')).toBe('native');
    expect(pickEngine('hls', env({ nativeHls: true }))).toBe('native');
    expect(pickEngine('hls', env({}))).toBe('unsupported');
  });
});

describe('mediaErrorCode', () => {
  it('maps MediaError codes', () => {
    expect(mediaErrorCode({ code: 2 } as MediaError)).toBe('network');
    expect(mediaErrorCode({ code: 3 } as MediaError)).toBe('decode');
    expect(mediaErrorCode({ code: 4 } as MediaError)).toBe('unsupported');
    expect(mediaErrorCode(null)).toBe('unknown');
  });
});

describe('needsFullBuild', () => {
  it('detects alternate audio/subtitle renditions', () => {
    expect(needsFullBuild('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n360p/index.m3u8')).toBe(false);
    expect(needsFullBuild('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="fr",URI="a.m3u8"\n')).toBe(true);
    expect(needsFullBuild('#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s"')).toBe(true);
  });
});

describe('sources', () => {
  it('detects HLS from type or URL, including Firebase-encoded paths', () => {
    expect(detectKind('https://x.test/a/master.m3u8')).toBe('hls');
    expect(detectKind('https://x.test/a/master.m3u8?token=1')).toBe('hls');
    expect(detectKind('https://firebasestorage.googleapis.com/v0/b/b/o/videos%2Fa%2Fmaster.m3u8?alt=media&token=x')).toBe('hls');
    expect(detectKind('https://firebasestorage.googleapis.com/v0/b/b/o/videos%2F2024_a.mp4?alt=media&token=x')).toBe('file');
    expect(detectKind('https://x.test/stream', 'application/x-mpegURL')).toBe('hls');
    expect(detectKind('https://x.test/a.m3u8', 'video/mp4')).toBe('file');
    expect(detectKind('https://x.test/a', 'hls')).toBe('hls');
  });

  it('normalizes the source list', () => {
    expect(normalizeSources(null, 'a.mp4')).toEqual([{ src: 'a.mp4', kind: 'file', order: 0 }]);
    expect(normalizeSources([{ src: 'm.m3u8' }, { src: '' }, { src: 'b.mp4' }], 'ignored.mp4').map((s) => s.kind)).toEqual(['hls', 'file']);
    expect(normalizeSources(null, null)).toEqual([]);
  });

  it('groups progressive qualities and picks a sensible default', () => {
    const list = normalizeSources(
      [
        { src: 'hls.m3u8' },
        { src: '360.mp4', height: 360 },
        { src: '1080.mp4', height: 1080 },
        { src: '720.mp4', height: 720 },
      ],
      null,
    );
    const group = qualityGroup(list, list[1]!);
    expect(group.map((s) => s.height)).toEqual([1080, 720, 360]);
    expect(pickInitialQuality(group)).toBe(1);
    expect(pickInitialQuality(group, 360)).toBe(2);
    expect(qualityGroup(list, list[0]!)).toHaveLength(1);
  });
});
