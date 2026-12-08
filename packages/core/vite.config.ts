/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: {
        index: 'src/index.ts',
        define: 'src/define.ts',
        qoe: 'src/qoe/index.ts',
      },
      formats: ['es'],
    },
    rollupOptions: {
      // Left to the consumer's bundler, which code-splits the dynamic import.
      external: [/^hls\.js(\/.*)?$/],
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
    // Worker threads start much faster than forked processes on slow/AV-scanned Windows machines.
    pool: 'threads',
    // One worker: on slow Windows machines, two threads starting at once time out ("Timeout waiting for worker").
    maxWorkers: 1,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
