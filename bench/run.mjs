/**
 * Benchmark: Videogular + MP4 (A) vs Kito + same MP4 (B) vs Kito + HLS (C).
 *
 *   node bench/run.mjs [--base http://127.0.0.1:4311] [--runs 7] [--seconds 90] [--profiles P0,P1,P2,P3,P4] [--cpu 4] [--quick]
 *
 * Needs the demo app production build served statically:
 *   npm run build -w kito-player && npm run build -w @kito-player/angular-workspace
 *   npm run demo:prod -w @kito-player/angular-workspace      (→ http://127.0.0.1:4311)
 *
 * Videos: bench/videos.local.json (gitignored — Firebase token URLs open premium videos):
 *   [{ "id": "lecon-12", "label": "Cours long", "mp4": "https://firebasestorage…", "hls": "https://storage.googleapis.com/…/master.m3u8" }]
 * Without it, the synthetic fixtures served by the demo are used.
 */
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const quick = args.includes('--quick');
const base = opt('base', 'http://127.0.0.1:4311');
const runs = Number(opt('runs', quick ? 2 : 7));
const seconds = Number(opt('seconds', quick ? 40 : 90));
const cpu = Number(opt('cpu', 1));
const kbps = (k) => (k * 1000) / 8; // CDP throughput is in bytes/s

const PROFILES = {
  P0: { label: 'Sans limite', latency: 0, down: -1, up: -1 },
  P1: { label: '4 Mb/s · 80 ms', latency: 80, down: kbps(4000), up: kbps(1000) },
  P2: { label: '1,5 Mb/s · 150 ms', latency: 150, down: kbps(1500), up: kbps(750) },
  P3: { label: '600 kb/s · 300 ms', latency: 300, down: kbps(600), up: kbps(300) },
  P4: { label: '3 Mb/s ↔ 400 kb/s (15 s)', latency: 120, down: kbps(3000), up: kbps(750), alternate: kbps(400) },
};
const profileIds = opt('profiles', quick ? 'P0,P2,P3' : 'P0,P1,P2,P3,P4').split(',');

const localFile = join(here, 'videos.local.json');
const videos = existsSync(localFile)
  ? JSON.parse(readFileSync(localFile, 'utf8'))
  : [{ id: 'fixture', label: 'Fixture synthétique (24 s)', mp4: '/clip.mp4', hls: '/hls/master.m3u8' }];
const selectedVideos = quick ? videos.slice(0, 1) : videos;

const ARMS = [
  { id: 'A', label: 'Videogular + MP4', url: (v) => `/bench/videogular?src=${encodeURIComponent(v.mp4)}` },
  { id: 'B', label: 'Kito + MP4', url: (v) => `/bench/kito?src=${encodeURIComponent(v.mp4)}` },
  { id: 'C', label: 'Kito + HLS', url: (v) => (v.hls ? `/bench/kito?src=${encodeURIComponent(v.hls)}&fallback=${encodeURIComponent(v.mp4)}` : null) },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runOnce(browser, video, profile, arm) {
  const path = arm.url(video);
  if (!path) return null;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const setNet = (down) =>
    cdp.send('Network.emulateNetworkConditions', { offline: false, latency: profile.latency, downloadThroughput: down, uploadThroughput: profile.up });
  await setNet(profile.down);
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  let flip;
  if (profile.alternate) {
    let low = false;
    flip = setInterval(() => {
      low = !low;
      void setNet(low ? profile.alternate : profile.down).catch(() => undefined);
    }, 15_000);
  }

  let mediaBytes = 0;
  let jsBytes = 0;
  page.on('requestfinished', async (req) => {
    try {
      const sizes = await req.sizes();
      const bytes = sizes.responseBodySize + sizes.responseHeadersSize;
      if (req.resourceType() === 'script') jsBytes += bytes;
      else if (/\.(m4s|mp4|m3u8|ts)(\?|$)/i.test(req.url()) || req.resourceType() === 'media') mediaBytes += bytes;
    } catch {
      /* request vanished */
    }
  });
  await page.addInitScript(() => {
    window.__longtasks = [];
    try {
      new PerformanceObserver((list) => list.getEntries().forEach((e) => window.__longtasks.push(e.duration))).observe({ type: 'longtask', buffered: true });
    } catch {
      /* unsupported */
    }
  });

  const started = Date.now();
  await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__bench, null, { timeout: 120_000 });
  let bytesBeforeFirstFrame = null;
  let ttffSeen = false;
  const deadline = Date.now() + 120_000;
  while (!ttffSeen && Date.now() < deadline) {
    ttffSeen = await page.evaluate(() => window.__bench.report().ttffMs !== null);
    if (ttffSeen) bytesBeforeFirstFrame = mediaBytes;
    else await sleep(100);
  }
  const playStart = Date.now();
  const seekAt = [
    { at: seconds * 0.33 * 1000, fraction: 0.4 },
    { at: seconds * 0.66 * 1000, fraction: 0.75 },
  ];
  for (const s of seekAt) {
    const wait = playStart + s.at - Date.now();
    if (wait > 0) await sleep(wait);
    await page.evaluate((f) => {
      const v = window.__bench.video;
      if (Number.isFinite(v.duration) && v.duration > 0) v.currentTime = v.duration * f;
    }, s.fraction);
  }
  const remaining = playStart + seconds * 1000 - Date.now();
  if (remaining > 0) await sleep(remaining);

  const report = await page.evaluate(() => ({ ...window.__bench.report(), longTasks: window.__longtasks }));
  clearInterval(flip);
  await context.close();
  const watchedMinutes = Math.max(report.playedMs / 60000, 1e-6);
  return {
    video: video.id,
    profile: profile.id,
    arm: arm.id,
    ttffNavMs: report.ttffMs,
    ttffSrcMs: report.ttffFromSourceMs,
    firstFrame: ttffSeen,
    bytesBeforeFirstFrame,
    stalls: report.stalls,
    stallMs: Math.round(report.stallMs),
    rebufferRatio: report.stallMs / Math.max(report.playedMs + report.stallMs, 1),
    seekLatencyMs: report.seekLatenciesMs.length ? report.seekLatenciesMs.reduce((a, b) => a + b, 0) / report.seekLatenciesMs.length : null,
    droppedFrames: report.droppedFrames,
    totalFrames: report.totalFrames,
    averageHeight: Math.round(report.averageHeight),
    longTasks: report.longTasks.length,
    longTaskMs: Math.round(report.longTasks.reduce((a, b) => a + b, 0)),
    mediaMbPerMinute: mediaBytes / 1048576 / watchedMinutes,
    jsKb: jsBytes / 1024,
    wallMs: Date.now() - started,
  };
}

const median = (xs) => {
  const v = xs.filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const p90 = (xs) => {
  const v = xs.filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.ceil(v.length * 0.9) - 1)] : null;
};
const fmt = (x, digits = 0) => (x === null || x === undefined ? '—' : Number(x).toFixed(digits));

const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const results = [];
for (const video of selectedVideos) {
  for (const pid of profileIds) {
    const profile = { id: pid, ...PROFILES[pid] };
    for (const arm of ARMS) {
      for (let i = 0; i < runs; i++) {
        process.stdout.write(`${video.id} ${pid} ${arm.id} run ${i + 1}/${runs}… `);
        try {
          const r = await runOnce(browser, video, profile, arm);
          if (r) results.push(r);
          console.log(r ? `ttff ${fmt(r.ttffNavMs)} ms, stalls ${r.stalls}, ${fmt(r.mediaMbPerMinute, 1)} MB/min` : 'skipped');
        } catch (error) {
          console.log(`failed: ${error.message}`);
          results.push({ video: video.id, profile: pid, arm: arm.id, failed: true });
        }
      }
    }
  }
}
await browser.close();

const outDir = join(here, 'results');
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
writeFileSync(join(outDir, `${stamp}.json`), JSON.stringify(results, null, 2));
const columns = Object.keys(results.find((r) => !r.failed) ?? {});
writeFileSync(join(outDir, `${stamp}.csv`), [columns.join(','), ...results.map((r) => columns.map((c) => r[c] ?? '').join(','))].join('\n'));

const lines = [
  `# Banc d'essai Kito vs Videogular — ${new Date().toISOString().slice(0, 16)}`,
  '',
  `Runs par cellule : ${runs} · lecture : ${seconds} s · CPU ×${cpu} · vidéos : ${selectedVideos.map((v) => v.label ?? v.id).join(', ')}`,
  '',
  '| Profil | Config | TTFF nav (méd / p90) | Rebuffering (méd) | Blocages | Seek (méd) | Images perdues | Hauteur moy. | Tâches longues | MB/min | JS (KB) |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
];
for (const pid of profileIds) {
  for (const arm of ARMS) {
    const rows = results.filter((r) => r.profile === pid && r.arm === arm.id && !r.failed);
    if (!rows.length) continue;
    const pick = (k) => rows.map((r) => r[k]);
    lines.push(
      `| ${pid} ${PROFILES[pid].label} | ${arm.id} ${arm.label} | ${fmt(median(pick('ttffNavMs')))} / ${fmt(p90(pick('ttffNavMs')))} ms | ${fmt((median(pick('rebufferRatio')) ?? 0) * 100, 1)} % | ${fmt(median(pick('stalls')), 1)} | ${fmt(median(pick('seekLatencyMs')))} ms | ${fmt(median(pick('droppedFrames')))} | ${fmt(median(pick('averageHeight')))}p | ${fmt(median(pick('longTasks')), 1)} | ${fmt(median(pick('mediaMbPerMinute')), 1)} | ${fmt(median(pick('jsKb')))} |`,
    );
  }
}
lines.push('', `Données brutes : bench/results/${stamp}.json`);
writeFileSync(join(here, 'report.md'), `${lines.join('\n')}\n`);
console.log(`\nreport → bench/report.md`);
