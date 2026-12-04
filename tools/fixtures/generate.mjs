/**
 * Generates deterministic, tiny media fixtures for the playground and the e2e tests:
 *   clip.mp4 (faststart) · clip-moov-end.mp4 · portrait.mp4 · noaudio.mp4 · poster.jpg
 *   hls/ (3-rung fMP4 ladder, muxed audio, our own master.m3u8) · storyboard/ (sprite + VTT)
 *   captions.fr.vtt · captions.en.vtt · chapters.vtt
 * The HLS/storyboard commands mirror a production transcoder (single-pass ffmpeg ladder) in miniature.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// FFMPEG_PATH lets you reuse an existing binary (no 80 MB download); otherwise ffmpeg-static.
const ffmpegPath = process.env.FFMPEG_PATH || (await import('ffmpeg-static')).default;
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'fixtures');
const DURATION = 24;

function ff(args) {
  execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}
// ffmpeg's HLS muxer finds the playlist directory with '/': on Windows, backslash paths would put
// the fMP4 init files in the current directory instead of next to their playlist.
const fwd = (p) => p.replaceAll('\\', '/');

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'hls'), { recursive: true });
mkdirSync(join(out, 'storyboard'), { recursive: true });

// Moving test pattern + 440/660 Hz tone, with a burnt-in timestamp so seeks are visible.
const video = `testsrc2=size=854x480:rate=30:duration=${DURATION}`;
const audio = `sine=frequency=440:sample_rate=48000:duration=${DURATION}`;
const x264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0'];
const aac = ['-c:a', 'aac', '-b:a', '64k', '-ac', '2'];

ff(['-f', 'lavfi', '-i', video, '-f', 'lavfi', '-i', audio, ...x264, '-crf', '30', '-maxrate', '600k', '-bufsize', '1200k', '-vf', 'scale=640:360', ...aac, '-movflags', '+faststart', join(out, 'clip.mp4')]);
ff(['-f', 'lavfi', '-i', video, '-f', 'lavfi', '-i', audio, ...x264, '-crf', '32', '-maxrate', '300k', '-bufsize', '600k', '-vf', 'scale=426:240', ...aac, join(out, 'clip-moov-end.mp4')]);
ff(['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=30:duration=10`, '-f', 'lavfi', '-i', `sine=frequency=660:sample_rate=48000:duration=10`, ...x264, '-crf', '32', '-maxrate', '400k', '-bufsize', '800k', ...aac, '-movflags', '+faststart', join(out, 'portrait.mp4')]);
ff(['-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=30:duration=10`, ...x264, '-crf', '32', '-an', '-movflags', '+faststart', join(out, 'noaudio.mp4')]);
ff(['-f', 'lavfi', '-i', `testsrc2=size=854x480:rate=1:duration=1`, '-frames:v', '1', '-q:v', '4', join(out, 'poster.jpg')]);

// HLS ladder: one pass, split, muxed audio per variant, fMP4 4 s segments, aligned 2 s GOPs.
const rungs = [
  { name: '240p', height: 240, crf: 32, max: '300k' },
  { name: '360p', height: 360, crf: 30, max: '600k' },
  { name: '480p', height: 480, crf: 28, max: '1000k' },
];
for (const r of rungs) mkdirSync(join(out, 'hls', r.name), { recursive: true });
const split = `[0:v]split=${rungs.length}${rungs.map((_, i) => `[s${i}]`).join('')};` + rungs.map((r, i) => `[s${i}]scale=-2:${r.height},setsar=1[v${i}]`).join(';') + `;[1:a]asplit=${rungs.length}${rungs.map((_, i) => `[a${i}]`).join('')}`;
const maps = rungs.flatMap((_, i) => ['-map', `[v${i}]`, '-map', `[a${i}]`]);
const rates = rungs.flatMap((r, i) => [`-crf:v:${i}`, String(r.crf), `-maxrate:v:${i}`, r.max, `-bufsize:v:${i}`, `${parseInt(r.max, 10) * 2}k`]);
ff([
  '-f', 'lavfi', '-i', video, '-f', 'lavfi', '-i', audio,
  '-filter_complex', split, ...maps,
  ...x264, ...rates, ...aac,
  '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-hls_list_size', '0', '-hls_segment_type', 'fmp4',
  '-hls_flags', 'independent_segments', '-hls_fmp4_init_filename', 'init.mp4',
  '-hls_segment_filename', fwd(join(out, 'hls', '%v', 'seg_%05d.m4s')),
  '-master_pl_name', 'master.ffmpeg.m3u8',
  '-var_stream_map', rungs.map((r, i) => `v:${i},a:${i},name:${r.name}`).join(' '),
  fwd(join(out, 'hls', '%v', 'index.m3u8')),
]);
rmSync(join(out, 'hls', 'master.ffmpeg.m3u8'), { force: true });

// Our own master playlist: measured peak bandwidth, lowest-but-one rung first (fast start).
function peakBandwidth(dir) {
  const playlist = readFileSync(join(dir, 'index.m3u8'), 'utf8');
  const durations = [...playlist.matchAll(/#EXTINF:([\d.]+)/g)].map((m) => Number(m[1]));
  const files = readdirSync(dir).filter((f) => f.endsWith('.m4s')).sort();
  let peak = 0;
  let total = 0;
  let seconds = 0;
  files.forEach((f, i) => {
    const bits = statSync(join(dir, f)).size * 8;
    const d = durations[i] ?? 4;
    peak = Math.max(peak, bits / d);
    total += bits;
    seconds += d;
  });
  return { peak: Math.ceil(peak * 1.1), average: Math.ceil(total / Math.max(seconds, 1)) };
}
const ordered = [rungs[1], rungs[0], rungs[2]];
const master = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];
for (const r of ordered) {
  const { peak, average } = peakBandwidth(join(out, 'hls', r.name));
  const width = Math.round((r.height * 16) / 9 / 2) * 2;
  master.push(`#EXT-X-STREAM-INF:BANDWIDTH=${peak},AVERAGE-BANDWIDTH=${average},CODECS="avc1.64001e,mp4a.40.2",RESOLUTION=${width}x${r.height},FRAME-RATE=30.000`);
  master.push(`${r.name}/index.m3u8`);
}
writeFileSync(join(out, 'hls', 'master.m3u8'), `${master.join('\n')}\n`);

// Storyboard: one 160×90 tile per second, 10×10 per sheet.
ff(['-f', 'lavfi', '-i', video, '-vf', 'fps=1,scale=160:90,tile=10x10', '-q:v', '5', join(out, 'storyboard', 'sb_%03d.jpg')]);
const pad = (n) => String(n).padStart(2, '0');
const ts = (s) => `00:${pad(Math.floor(s / 60))}:${pad(Math.floor(s % 60))}.${String(Math.round((s % 1) * 1000)).padStart(3, '0')}`;
const sb = ['WEBVTT', ''];
for (let i = 0; i < DURATION; i++) {
  const sheet = Math.floor(i / 100) + 1;
  const cell = i % 100;
  sb.push(`${ts(i)} --> ${ts(Math.min(i + 1, DURATION))}`, `sb_${String(sheet).padStart(3, '0')}.jpg#xywh=${(cell % 10) * 160},${Math.floor(cell / 10) * 90},160,90`, '');
}
writeFileSync(join(out, 'storyboard', 'storyboard.vtt'), sb.join('\n'));

writeFileSync(
  join(out, 'chapters.vtt'),
  ['WEBVTT', '', '00:00:00.000 --> 00:00:06.000', 'Introduction', '', '00:00:06.000 --> 00:00:15.000', 'Démonstration', '', '00:00:15.000 --> 00:00:24.000', 'Conclusion', ''].join('\n'),
);
writeFileSync(
  join(out, 'captions.fr.vtt'),
  ['WEBVTT', '', '00:00:01.000 --> 00:00:04.000', 'Bonjour et bienvenue dans <b>Kito Player</b>.', '', '00:00:05.000 --> 00:00:09.000', 'Les sous-titres suivent la barre de contrôle.', ''].join('\n'),
);
writeFileSync(
  join(out, 'captions.en.vtt'),
  ['WEBVTT', '', '00:00:01.000 --> 00:00:04.000', 'Hello and welcome to <b>Kito Player</b>.', '', '00:00:05.000 --> 00:00:09.000', 'Captions move above the control bar.', ''].join('\n'),
);

let total = 0;
const walk = (dir) => readdirSync(dir).forEach((f) => {
  const p = join(dir, f);
  const s = statSync(p);
  if (s.isDirectory()) walk(p);
  else total += s.size;
});
walk(out);
console.log(`fixtures written to ${out} (${(total / 1024 / 1024).toFixed(2)} MB)`);
