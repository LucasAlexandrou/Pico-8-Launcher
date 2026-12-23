'use strict';
// electron-builder adds a few old libraries to every AppImage. The launcher uses none of them, and
// some are under the GPL, so this packs the AppImage again without them.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Arch } = require('builder-util');
const { getAppImageTools } = require('app-builder-lib/out/toolsets/linux');
const { build } = require('../package.json');

async function trim(file) {
  const { runtime, mksquashfs } = await getAppImageTools(build.toolsets.appimage, Arch.x64);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'appimage-'));
  try {
    execFileSync(file, ['--appimage-extract'], { cwd: work, stdio: 'ignore' });
    const root = path.join(work, 'squashfs-root');
    fs.rmSync(path.join(root, 'usr', 'lib'), { recursive: true });
    const start = fs.readFileSync(runtime);
    const packed = path.join(work, 'packed');
    execFileSync(mksquashfs, [root, packed, '-offset', String(start.length), '-comp', 'zstd', '-all-root', '-noappend', '-no-progress', '-quiet', '-no-xattrs', '-no-fragments']);
    const out = fs.openSync(packed, 'r+');
    fs.writeSync(out, start, 0, start.length, 0);
    fs.closeSync(out);
    fs.copyFileSync(packed, file);
    fs.chmodSync(file, 0o755);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

trim(path.join(__dirname, '..', 'dist', 'Pico8-Launcher.AppImage'));
