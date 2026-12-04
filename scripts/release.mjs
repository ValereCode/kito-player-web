/**
 * Publishes both packages (core from its folder, Angular wrapper from its ng-packagr dist).
 * Run only after `npm run build` + `npm run build -w @kito-player/angular-workspace` and the checks.
 *   node scripts/release.mjs            → npm publish --dry-run (default)
 *   node scripts/release.mjs --publish  → real publish (needs `npm login`, 2FA OTP prompt)
 *   node scripts/release.mjs --publish --tag next
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const publish = args.includes('--publish');
const tagIndex = args.indexOf('--tag');
const tag = tagIndex >= 0 ? args[tagIndex + 1] : undefined;
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const targets = [join('packages', 'core'), join('packages', 'angular', 'dist', 'ngx-kito-player')];
for (const dir of targets) {
  if (!existsSync(join(dir, 'package.json'))) {
    console.error(`missing build output: ${dir}`);
    process.exit(1);
  }
}
for (const dir of targets) {
  const cmd = ['publish', '--access', 'public', ...(tag ? ['--tag', tag] : []), ...(publish ? [] : ['--dry-run'])];
  console.log(`\n> npm ${cmd.join(' ')}   (${dir})`);
  execFileSync(npm, cmd, { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
}
