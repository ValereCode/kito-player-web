import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const core = (path: string): string => fileURLToPath(new URL(`../../packages/core/src/${path}`, import.meta.url));

export default defineConfig({
  // Work on the sources directly (HMR); the published build is tested separately.
  resolve: {
    alias: [
      { find: /^kito-player-web\/define$/, replacement: core('define.ts') },
      { find: /^kito-player-web\/qoe$/, replacement: core('qoe/index.ts') },
      { find: /^kito-player-web$/, replacement: core('index.ts') },
    ],
  },
  publicDir: fileURLToPath(new URL('../../fixtures', import.meta.url)),
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
});
