'use strict';
// Puts the two downloads for a release in dist/release: a zip for Windows and the AppImage.
// Run on Linux with `npm run release`, which makes both builds first. Needs the zip program.
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const out = path.join(dist, 'release');
const folder = path.join(dist, 'Pico 8 Game Launcher');
const version = require('../package.json').version.replace(/\.0$/, '');

fs.rmSync(out, { recursive: true, force: true });
fs.rmSync(folder, { recursive: true, force: true });
fs.mkdirSync(out);
fs.cpSync(path.join(dist, 'pico8-launcher-win32-x64'), folder, { recursive: true });
fs.renameSync(path.join(folder, 'LICENSE'), path.join(folder, 'LICENSE.electron.txt'));
for (const name of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-LICENSES.txt']) {
  fs.copyFileSync(path.join(root, name), path.join(folder, name));
}
fs.mkdirSync(path.join(folder, 'PICO-8'));
fs.cpSync(path.join(root, 'src', 'starter'), path.join(folder, 'Games'), { recursive: true });

const zip = path.join(out, `Pico8-Launcher-v${version}-windows.zip`);
execFileSync('zip', ['-qrX', zip, path.basename(folder)], { cwd: dist });
fs.copyFileSync(path.join(dist, 'Pico8-Launcher.AppImage'), path.join(out, 'Pico8-Launcher.AppImage'));

const sums = fs.readdirSync(out).sort().map((name) => (
  `${crypto.createHash('sha256').update(fs.readFileSync(path.join(out, name))).digest('hex')}  ${name}\n`));
fs.writeFileSync(path.join(out, 'SHA256SUMS.txt'), sums.join(''));
process.stdout.write(sums.join(''));
