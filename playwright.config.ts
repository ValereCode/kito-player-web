import { defineConfig } from '@playwright/test';

/**
 * E2E tests run in the locally installed Google Chrome (channel 'chrome'):
 * the Chromium bundled with Playwright cannot decode H.264/AAC.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 2,
  reporter: [['list']],
  use: {
    channel: 'chrome',
    baseURL: 'http://127.0.0.1:5180',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -w kito-playground',
    url: 'http://127.0.0.1:5180',
    reuseExistingServer: true,
    timeout: 90_000,
  },
});
