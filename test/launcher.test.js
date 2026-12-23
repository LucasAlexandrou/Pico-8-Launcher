'use strict';
// Runs the launcher against a small stand-in program, so no PICO-8 is needed.
// The stand-in is a shell script, so these tests run on Linux only.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// Keep the launcher's own folders out of the project while testing.
process.env.PICO8_LAUNCHER_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-root-'));
const { appFolders, createFolders, createFoldersBeside, programFolder } = require('../src/main/app-folders');
const { launchCart, closePico8, findPico8, launchSplore, checkPico8Path, outsideEnv } = require('../src/main/launcher');
const { currentPico8, choosePico8 } = require('../src/main/pico8-setup');

const skip = process.platform === 'win32' && 'uses a shell script as a stand-in';
let root;
let cart;

function fakePico8(name, script) {
  const folder = path.join(root, name);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'pico8.dat'), '');
  fs.writeFileSync(path.join(folder, 'pico8'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return path.join(folder, 'pico8');
}

function memorySettings(values = {}) {
  return { get: (key) => values[key], set: (key, value) => { values[key] = value; }, values };
}

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-test-'));
  cart = path.join(root, `Bob's "best" cart & été $HOME.p8.png`);
  fs.writeFileSync(cart, '');
});
after(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(process.env.PICO8_LAUNCHER_ROOT, { recursive: true, force: true });
});

test('runs the cart, blocks a second launch, and reports the exit', { skip }, async () => {
  const pico8Path = fakePico8('good', 'printf "%s\\n" "$@" > args.txt; echo "$P8FX_SHADER" > env.txt; sleep 1; exit 0');
  const options = { windowed: true, drawRect: { x: 1, y: 2, w: 3, h: 4 }, env: { P8FX_SHADER: 'crt' } };
  const result = await launchCart({ cartPath: cart, pico8Path, options });
  assert.equal(result.ok, true);
  assert.ok(result.pid > 0);

  const second = await launchSplore({ pico8Path });
  assert.equal(second.code, 'ALREADY_RUNNING');

  assert.equal((await result.exited).code, 0);
  const args = fs.readFileSync(path.join(path.dirname(pico8Path), 'args.txt'), 'utf8').trimEnd().split('\n');
  assert.deepEqual(args, ['-windowed', '1', '-draw_rect', '1,2,3,4', '-run', cart]);
  assert.equal(fs.readFileSync(path.join(path.dirname(pico8Path), 'env.txt'), 'utf8').trim(), 'crt');
  assert.equal(process.env.P8FX_SHADER, undefined);
});

test('can launch again after a game closes, and opens SPLORE', { skip }, async () => {
  const pico8Path = fakePico8('splore', 'echo "$@" > args.txt');
  for (let i = 0; i < 2; i++) {
    const result = await launchSplore({ pico8Path });
    assert.equal(result.ok, true);
    await result.exited;
  }
  assert.equal(fs.readFileSync(path.join(path.dirname(pico8Path), 'args.txt'), 'utf8').trim(), '-splore');
});

test('closes the open PICO-8 on request, and only then', { skip }, async () => {
  assert.equal(closePico8(), false);
  const result = await launchSplore({ pico8Path: fakePico8('close', 'exec sleep 20') });
  assert.equal(closePico8(), true);
  assert.equal((await result.exited).signal, 'SIGTERM');
  assert.equal(closePico8(), false);
});

test('two launches at the same moment start only one', { skip }, async () => {
  const pico8Path = fakePico8('double', 'sleep 1');
  const results = await Promise.all([1, 2].map(() => launchCart({ cartPath: cart, pico8Path })));
  assert.deepEqual(results.map((r) => r.ok), [true, false]);
  await results[0].exited;
});

test('reports an immediate crash and a program that cannot run', { skip }, async () => {
  const crash = await launchCart({ cartPath: cart, pico8Path: fakePico8('crash', 'exit 3') });
  assert.equal(crash.code, 'CLOSED_EARLY');

  const broken = fakePico8('broken', '');
  fs.writeFileSync(broken, '#!/no/such/interpreter\n');
  const result = await launchCart({ cartPath: cart, pico8Path: broken });
  assert.equal(result.code, 'SPAWN_FAILED');
  // A failed start must not leave the launcher thinking a game is open.
  assert.equal((await launchCart({ cartPath: cart, pico8Path: broken })).code, 'SPAWN_FAILED');
});

test('rejects a missing or wrong cart', { skip }, async () => {
  const pico8Path = fakePico8('carts', '');
  const code = async (cartPath) => (await launchCart({ cartPath, pico8Path })).code;
  assert.equal(await code(undefined), 'CART_MISSING');
  assert.equal(await code(path.join(root, 'gone.p8.png')), 'CART_MISSING');
  const other = path.join(root, 'photo.png');
  fs.writeFileSync(other, '');
  assert.equal(await code(other), 'NOT_A_CART');
});

test('rejects a missing or wrong PICO-8', { skip }, async () => {
  const program = fakePico8('checks', '');
  assert.equal((await checkPico8Path(path.dirname(program))).path, program);
  for (const bad of [undefined, path.join(root, 'nowhere'), root, cart]) {
    assert.equal((await checkPico8Path(bad)).code, 'NO_PICO8');
  }
  // Copying can lose the permission to run, which is put back.
  fs.chmodSync(program, 0o644);
  assert.equal((await checkPico8Path(program)).ok, true);
  fs.rmSync(path.join(path.dirname(program), 'pico8.dat'));
  assert.match((await checkPico8Path(program)).message, /pico8\.dat is missing/);
});

test('remembers a good choice and ignores a bad or cancelled one', { skip }, async () => {
  const program = fakePico8('chosen', '');
  const settings = memorySettings();
  const choose = (answer) => choosePico8({ settings, dialog: { showOpenDialog: async () => answer } });

  assert.equal((await choose({ canceled: true, filePaths: [] })).code, 'CANCELLED');
  assert.equal((await choose({ canceled: false, filePaths: [cart] })).code, 'NO_PICO8');
  assert.equal(settings.values.pico8Path, undefined);
  assert.equal((await choose({ canceled: false, filePaths: [program] })).ok, true);
  assert.equal(await currentPico8({ settings }), program);
});

test('starts without effects when they make PICO-8 crash', { skip }, async () => {
  const pico8Path = fakePico8('effects', 'echo "$@" >> args.txt; [ -z "$P8FX_SHADER" ] || exit 5; sleep 1');
  const options = { windowed: false, drawRect: { x: 1, y: 2, w: 3, h: 4 }, env: { P8FX_SHADER: 'bad' } };
  const result = await launchCart({ cartPath: cart, pico8Path, options });
  assert.equal(result.ok, true);
  assert.equal(result.effectsOff, true);
  await result.exited;
  const runs = fs.readFileSync(path.join(path.dirname(pico8Path), 'args.txt'), 'utf8').trim().split('\n');
  assert.deepEqual(runs, [`-windowed 0 -draw_rect 1,2,3,4 -run ${cart}`, `-windowed 0 -run ${cart}`]);
});

test('finds PICO-8 in the folder beside the launcher', { skip }, async () => {
  const own = appFolders().pico8;
  assert.ok(fs.statSync(appFolders().games).isDirectory());
  assert.equal((await launchCart({ cartPath: cart })).code, 'NO_PICO8');

  const unpacked = path.join(own, 'pico-8');
  fs.cpSync(path.dirname(fakePico8('own', 'sleep 1')), unpacked, { recursive: true });
  const settings = memorySettings();
  assert.equal(await findPico8(), path.join(unpacked, 'pico8'));
  assert.equal(await currentPico8({ settings }), path.join(unpacked, 'pico8'));
  assert.equal(settings.values.pico8Path, undefined);

  fs.copyFileSync(path.join(unpacked, 'pico8'), path.join(own, 'pico8'));
  fs.rmSync(unpacked, { recursive: true });
  assert.match((await launchCart({ cartPath: cart })).message, /pico8\.dat is missing/);
});

test('puts the folders beside the program, or in a writable place', { skip }, () => {
  assert.equal(programFolder({ env: {}, execPath: '/games/launcher/app', packaged: true }), '/games/launcher');
  assert.equal(programFolder({ env: { APPIMAGE: '/apps/launcher.AppImage' }, packaged: true }), '/apps');
  assert.equal(programFolder({ env: {}, packaged: false }), path.resolve(__dirname, '..'));

  // A file in the way stands in for a folder that cannot be written to.
  const spare = path.join(root, 'spare');
  assert.equal(createFolders([cart, spare]).root, spare);
});

function emptyFolder(name) {
  const folder = path.join(root, name);
  fs.mkdirSync(folder);
  return folder;
}

test('an AppImage makes its folders beside itself, and uses ones that are there', { skip }, () => {
  const bare = emptyFolder('bare');
  const made = createFoldersBeside(bare);
  assert.deepEqual(fs.readdirSync(bare).sort(), ['Games', 'PICO-8', 'Themes']);
  assert.equal(made.beside, bare);
  assert.equal(made.warning, undefined);

  const filled = emptyFolder('filled');
  fs.mkdirSync(path.join(filled, 'games'));
  fs.mkdirSync(path.join(filled, 'pico-8_0.2.7', 'pico-8'), { recursive: true });
  fs.writeFileSync(path.join(filled, 'pico-8_0.2.7', 'pico-8', 'pico8'), '');
  fs.mkdirSync(path.join(filled, 'pico8-launcher-source')); // a folder without PICO-8 in it
  const used = createFoldersBeside(filled);
  assert.equal(used.games, path.join(filled, 'games'));
  assert.equal(used.pico8, path.join(filled, 'pico-8_0.2.7'));
  assert.deepEqual(fs.readdirSync(filled).sort(), ['Themes', 'games', 'pico-8_0.2.7', 'pico8-launcher-source']);
});

test('an AppImage finds loose PICO-8 files, also ones added later', { skip }, () => {
  const loose = emptyFolder('loose');
  const folders = createFoldersBeside(loose);
  assert.equal(folders.pico8, path.join(loose, 'PICO-8'));
  fs.writeFileSync(path.join(loose, 'pico8'), '');
  assert.equal(folders.pico8, loose);
  fs.writeFileSync(path.join(loose, 'PICO-8', 'pico8'), '');
  assert.equal(folders.pico8, path.join(loose, 'PICO-8'));
});

test('an AppImage in a folder it cannot change says so, and still finds PICO-8 there', { skip }, () => {
  const locked = emptyFolder('locked');
  fs.writeFileSync(path.join(locked, 'Themes'), ''); // in the way, so the folder cannot be made
  fs.mkdirSync(path.join(locked, 'PICO-8'));
  fs.writeFileSync(path.join(locked, 'PICO-8', 'pico8'), '');
  const spare = path.join(root, 'spare-home');
  const folders = createFoldersBeside(locked, spare);
  assert.equal(folders.games, path.join(spare, 'Games'));
  assert.equal(folders.pico8, path.join(locked, 'PICO-8'));
  assert.match(folders.warning, /cannot save in its own folder/);
  assert.match(createFoldersBeside(locked, locked).warning, /will not be kept/);
});

test('says when the PICO-8 is the Windows one', { skip }, async () => {
  const folder = emptyFolder('windows');
  fs.writeFileSync(path.join(folder, 'pico8.exe'), '');
  assert.match((await checkPico8Path(folder)).message, /is for Windows/);
});

test('PICO-8 gets the system environment, not the AppImage one', { skip }, () => {
  const env = outsideEnv({
    APPDIR: '/tmp/.mount_a', APPIMAGE: '/x/a.AppImage', HOME: '/home/deck',
    PATH: '/tmp/.mount_a:/tmp/.mount_a/usr/sbin:/usr/bin', LD_LIBRARY_PATH: '/tmp/.mount_a/usr/lib',
    XDG_DATA_DIRS: '/tmp/.mount_a/usr/share/::/usr/share/',
  });
  assert.deepEqual(env, { HOME: '/home/deck', PATH: '/usr/bin', XDG_DATA_DIRS: '/usr/share/' });
  assert.deepEqual(outsideEnv({ PATH: '/a:', LD_LIBRARY_PATH: '' }), { PATH: '/a:', LD_LIBRARY_PATH: '' });
});
