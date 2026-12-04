/**
 * Size budget of the published core, measured the way an app ships it:
 * re-bundled and minified (Rolldown, as in Vite 8), gzipped, hls.js excluded (lazy, counted apart).
 *   - eager  = `kito-player-web/define` + everything it imports statically   ≤ 24 KB gzip
 *   - each lazily imported chunk (stats, shortcuts, context menu, ambient) ≤ 10 KB gzip
 *   - `kito-player-web/qoe` alone                                            ≤ 3 KB gzip
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'packages', 'core', 'dist');
if (!existsSync(join(dist, 'define.js'))) {
  console.error('packages/core/dist is missing: run `npm run build` first.');
  process.exit(1);
}

const KB = 1024;
const BUDGET = { eager: 24 * KB, lazy: 10 * KB, qoe: 3 * KB };

const { rolldown } = await import('rolldown');
const bundle = await rolldown({
  input: { define: join(dist, 'define.js'), qoe: join(dist, 'qoe.js') },
  external: [/^hls\.js/],
  logLevel: 'silent',
});
const { output } = await bundle.generate({ format: 'es', minify: true, chunkFileNames: '[name]-[hash].js' });
await bundle.close();

const chunks = new Map(output.filter((o) => o.type === 'chunk').map((c) => [c.fileName, c]));
const gz = (code) => gzipSync(code, { level: 9 }).length;

function closure(fileName, seen = new Set()) {
  if (seen.has(fileName)) return seen;
  seen.add(fileName);
  for (const dep of chunks.get(fileName)?.imports ?? []) if (chunks.has(dep)) closure(dep, seen);
  return seen;
}

const entry = (name) => [...chunks.values()].find((c) => c.isEntry && c.name === name);
const define = entry('define');
const qoe = entry('qoe');
const eagerFiles = closure(define.fileName);
const eager = [...eagerFiles].reduce((sum, f) => sum + gz(chunks.get(f).code), 0);
const lazy = [...chunks.values()].filter((c) => !c.isEntry && !eagerFiles.has(c.fileName) && !closure(qoe.fileName).has(c.fileName));
const qoeSize = [...closure(qoe.fileName)].reduce((sum, f) => sum + gz(chunks.get(f).code), 0);

let failed = false;
const line = (label, size, budget) => {
  const ok = size <= budget;
  if (!ok) failed = true;
  console.log(`${ok ? '✔' : '✖'} ${label.padEnd(34)} ${(size / KB).toFixed(2).padStart(6)} KB gzip  (budget ${(budget / KB).toFixed(0)} KB)`);
};
line('eager (kito-player-web/define)', eager, BUDGET.eager);
for (const c of lazy) line(`lazy ${c.name}`, gz(c.code), BUDGET.lazy);
line('kito-player-web/qoe', qoeSize, BUDGET.qoe);
process.exit(failed ? 1 : 0);
