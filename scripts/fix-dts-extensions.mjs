/**
 * tsc (moduleResolution "bundler") emits extensionless relative imports in .d.ts files.
 * Consumers on moduleResolution "node16"/"nodenext" cannot resolve those, so every relative
 * specifier gets its explicit ESM form: './x' → './x.js', './dir' → './dir/index.js'.
 *   node scripts/fix-dts-extensions.mjs packages/core/dist/types
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'dist/types');
if (!existsSync(root)) {
  console.error(`fix-dts-extensions: ${root} does not exist`);
  process.exit(1);
}

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]*)\2/g;
let changed = 0;
const unresolved = [];

function rewrite(file) {
  const dir = dirname(file);
  const source = readFileSync(file, 'utf8');
  const output = source.replace(SPECIFIER, (match, lead, quote, spec) => {
    if (/\.(js|mjs|cjs|json)$/.test(spec)) return match;
    const base = join(dir, spec);
    let fixed;
    if (existsSync(`${base}.d.ts`)) fixed = `${spec}.js`;
    else if (existsSync(join(base, 'index.d.ts'))) fixed = `${spec}/index.js`;
    else {
      unresolved.push(`${file}: ${spec}`);
      return match;
    }
    changed++;
    return `${lead}${quote}${fixed}${quote}`;
  });
  if (output !== source) writeFileSync(file, output);
}

(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith('.d.ts')) rewrite(path);
  }
})(root);

if (unresolved.length) {
  console.error(`fix-dts-extensions: unresolved relative imports\n  ${unresolved.join('\n  ')}`);
  process.exit(1);
}
console.log(`fix-dts-extensions: ${changed} specifiers rewritten`);
