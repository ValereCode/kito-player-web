import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

type KitoWindow = Window & {
  kito: HTMLElement & {
    currentTime: number;
    duration: number;
    paused: boolean;
    engine: string | null;
    levels: { height: number }[];
    level: number;
    media: HTMLVideoElement;
    play(): Promise<void>;
    pause(): void;
    seek(t: number): void;
  };
};

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const url = msg.location().url;
    if (/favicon/.test(url)) return;
    errors.push(`${msg.text()} ${url}`.trim());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

type KitoEvents = { type: string; detail: Record<string, unknown> }[];
const kitoEvents = (page: Page) => page.evaluate(() => (window as unknown as { kitoEvents: KitoEvents }).kitoEvents);

async function open(page: Page, demo: string): Promise<void> {
  await page.goto(`/?demo=${demo}`);
  await page.waitForFunction(() => !!(window as unknown as KitoWindow).kito);
}

const time = (page: Page) => page.evaluate(() => (window as unknown as KitoWindow).kito.currentTime);

test.beforeEach(async ({ page }) => {
  // Fresh preferences for each test, but kept across reloads within the test (resume test).
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('kito-e2e')) {
      localStorage.clear();
      sessionStorage.setItem('kito-e2e', '1');
    }
  });
});

test('MP4: plays, pauses and answers to YouTube shortcuts', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await open(page, 'mp4');
  const player = page.locator('kito-player');
  await player.locator('.big-play').click();
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.currentTime > 1);
  await expect(player.locator('.play')).toHaveAttribute('aria-label', 'Pause');

  await player.focus();
  await page.keyboard.press('k');
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.paused);
  const before = await time(page);
  await page.keyboard.press('l');
  expect(await time(page)).toBeGreaterThanOrEqual(before + 9.5);
  await page.keyboard.press('j');
  expect(Math.abs((await time(page)) - before)).toBeLessThan(0.6);
  await page.keyboard.press('5');
  const half = await page.evaluate(() => (window as unknown as KitoWindow).kito.duration / 2);
  expect(Math.abs((await time(page)) - half)).toBeLessThan(0.6);

  await page.keyboard.press('m');
  expect(await page.evaluate(() => (window as unknown as KitoWindow).kito.media.muted)).toBe(true);
  await page.keyboard.press('m');
  expect(await page.evaluate(() => (window as unknown as KitoWindow).kito.media.muted)).toBe(false);

  await page.keyboard.press('Shift+Period');
  expect(await page.evaluate(() => (window as unknown as KitoWindow).kito.media.playbackRate)).toBe(1.25);
  expect(errors).toEqual([]);
});

test('HLS: hls.js light engine, quality menu, manual switch keeps the position', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await open(page, 'hls');
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.levels.length === 3);
  expect(await page.evaluate(() => (window as unknown as KitoWindow).kito.engine)).toBe('hls');
  expect(await page.evaluate(() => (window as unknown as KitoWindow).kito.levels.map((l) => l.height).sort((a, b) => a - b))).toEqual([240, 360, 480]);

  // Pick 240p from the settings menu (paused, so the 24 s fixture cannot run out meanwhile).
  const player = page.locator('kito-player');
  await player.hover();
  await player.locator('.settings').click();
  await player.locator('.menu .mi', { hasText: 'Qualité' }).click();
  await expect(player.locator('.menu [role="menuitemradio"]')).toHaveCount(4);
  await player.locator('.menu [role="menuitemradio"]', { hasText: '240p' }).click();
  await expect(player.locator('.menu')).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as KitoWindow).kito.level)).toBeGreaterThanOrEqual(0);

  await page.evaluate(() => (window as unknown as KitoWindow).kito.play());
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.media.videoHeight === 240, null, { timeout: 20_000 });
  const switched = await time(page);
  await page.waitForFunction((t) => (window as unknown as KitoWindow).kito.currentTime > t + 1, switched);
  expect((await kitoEvents(page)).some((e) => e.type === 'kito-qualitychange' && e.detail['height'] === 240)).toBe(true);
  expect(errors).toEqual([]);
});

test('falls back from a broken HLS manifest to the MP4', async ({ page }) => {
  await open(page, 'fallback');
  await expect.poll(async () => (await kitoEvents(page)).some((e) => e.type === 'kito-ready')).toBe(true);
  const errors = (await kitoEvents(page)).filter((e) => e.type === 'kito-error');
  expect(errors).toHaveLength(1);
  expect(errors[0]?.detail).toMatchObject({ code: 'network', fatal: false });
  expect(await page.evaluate(() => (window as unknown as KitoWindow).kito.engine)).toBe('native');
});

test('shows a French error overlay when nothing can be played', async ({ page }) => {
  await open(page, 'error');
  const overlay = page.locator('kito-player .error');
  await expect(overlay).toBeVisible();
  await expect(overlay).toContainText('Impossible de lire cette vidéo.');
  await expect(overlay.locator('button')).toHaveText('Réessayer');
});

test('removing the player stops every download', async ({ page }) => {
  await open(page, 'hls');
  await page.evaluate(() => (window as unknown as KitoWindow).kito.play());
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.currentTime > 1);
  await page.evaluate(() => (window as unknown as KitoWindow).kito.remove());
  await page.waitForTimeout(300);
  const late: string[] = [];
  page.on('request', (r) => late.push(r.url()));
  await page.waitForTimeout(1000);
  expect(late.filter((u) => /\.(m4s|mp4|m3u8)/.test(u))).toEqual([]);
});

test('storyboard previews and chapters on the progress bar', async ({ page }) => {
  await open(page, 'full');
  const player = page.locator('kito-player');
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.duration > 0);
  // Chapters (VTT) loaded → the bar is split in 3 segments.
  await expect(player.locator('.seg')).toHaveCount(3);
  await player.hover();
  const bar = player.locator('.progress');
  const box = (await bar.boundingBox())!;
  const preview = player.locator('.preview');
  // The storyboard VTT arrives asynchronously: hover until the thumbnail shows up.
  await expect
    .poll(async () => {
      await page.mouse.move(box.x + box.width * 0.5 + Math.random(), box.y + box.height / 2);
      return preview.getAttribute('data-thumb');
    })
    .toBe('');
  await expect(player.locator('.preview-chapter')).toHaveText('Démonstration');
  const thumb = await player.locator('.preview-thumb').evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(thumb).toContain('sb_001.jpg');
});

test('captions render and toggle with "c"', async ({ page }) => {
  await open(page, 'full');
  const player = page.locator('kito-player');
  await expect(player.locator('.cc')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    const kito = (window as unknown as KitoWindow).kito;
    kito.seek(1.5);
    return kito.play();
  });
  await expect(player.locator('.captions .cue')).toContainText('Bonjour');
  await player.focus();
  await page.keyboard.press('c');
  await expect(player.locator('.captions .cue')).toHaveCount(0);
});

test('theater mode with "t" and kito-theaterchange', async ({ page }) => {
  await open(page, 'full');
  const player = page.locator('kito-player');
  await player.focus();
  await page.keyboard.press('t');
  await expect(player).toHaveAttribute('theater', '');
  await expect(page.locator('main')).toHaveClass(/theater/);
  await page.keyboard.press('t');
  await expect(player).not.toHaveAttribute('theater', '');
});

test('resumes where the user left off', async ({ page }) => {
  await page.goto('/?demo=full');
  await page.waitForFunction(() => !!(window as unknown as KitoWindow).kito);
  await page.evaluate(async () => {
    const kito = (window as unknown as KitoWindow).kito;
    await new Promise((r) => kito.addEventListener('kito-ready', r, { once: true }));
    kito.seek(12);
    await kito.play();
    await new Promise((r) => setTimeout(r, 600));
    kito.pause();
  });
  await page.reload();
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito?.currentTime > 11, null, { timeout: 20_000 });
  await expect(page.locator('kito-player .toast')).toContainText('Reprise à 0:12');
});

test('touch: double tap on the right seeks forward 10 s', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 420, height: 800 } });
  const page = await context.newPage();
  await open(page, 'mp4');
  await page.evaluate(() => (window as unknown as KitoWindow).kito.play());
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.currentTime > 0.5);
  await page.evaluate(() => (window as unknown as KitoWindow).kito.pause());
  const before = await time(page);
  // Two touch taps ~80 ms apart, dispatched in the page: CDP round trips on a slow machine
  // can space real taps beyond the double-tap window and make the test flaky.
  await page.evaluate(async () => {
    const kito = (window as unknown as KitoWindow).kito;
    const surface = kito.shadowRoot!.querySelector('.surface') as HTMLElement;
    const r = surface.getBoundingClientRect();
    const init = { bubbles: true, composed: true, clientX: r.left + r.width * 0.85, clientY: r.top + r.height * 0.4, button: 0 };
    for (let i = 0; i < 2; i++) {
      surface.dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerType: 'touch', isPrimary: true }));
      surface.dispatchEvent(new PointerEvent('pointerup', { ...init, pointerType: 'touch', isPrimary: true }));
      surface.dispatchEvent(new MouseEvent('click', init));
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  });
  await page.waitForFunction((t) => (window as unknown as KitoWindow).kito.currentTime >= t + 9.5, before);
  await expect(page.locator('kito-player .ripple.forward')).toContainText('10');
  await context.close();
});

test('no long tasks during playback and no serious a11y violations', async ({ page }) => {
  await open(page, 'full');
  await page.evaluate(() => (window as unknown as KitoWindow).kito.play());
  await page.waitForFunction(() => (window as unknown as KitoWindow).kito.currentTime > 1);
  const longTasks = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const durations: number[] = [];
        new PerformanceObserver((list) => list.getEntries().forEach((e) => durations.push(e.duration))).observe({ type: 'longtask', buffered: false });
        setTimeout(() => resolve(durations), 8000);
      }),
  );
  expect(longTasks).toEqual([]);
  // video-caption depends on the content (a captions track), not on the player.
  const results = await new AxeBuilder({ page }).include('kito-player').disableRules(['video-caption']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
