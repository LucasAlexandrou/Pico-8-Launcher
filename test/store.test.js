'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore, defaultDataDir, parseFavourites, parsePlayed } = require('../src/main/store');

// A 160x205 PNG header is all the store looks at.
function cart(file, salt = '') {
  const head = Buffer.alloc(24);
  head.write('\x89PNG\r\n\x1a\n', 'latin1');
  head.writeUInt32BE(160, 16);
  head.writeUInt32BE(205, 20);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([head, Buffer.from(`${salt}IEND`)]));
  return file;
}

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const values = {};
  const settings = { get: (k) => values[k], set: (k, v) => { values[k] = v; } };
  const dataDir = path.join(dir, 'pico-8');
  const elsewhere = path.join(dir, 'Elsewhere');
  fs.mkdirSync(dataDir);
  fs.mkdirSync(elsewhere);
  const games = path.join(dir, 'Games');
  const loose = path.join(dir, 'Beside');
  const store = createStore({ settings, dataDir, gamesDir: () => games, looseDir: () => loose });
  return { dir, dataDir, elsewhere, games, loose, store };
}

test('data folder per system', () => {
  assert.equal(defaultDataDir({ platform: 'linux', env: {}, home: '/home/p' }), path.join('/home/p', '.lexaloffle', 'pico-8'));
  assert.match(defaultDataDir({ platform: 'win32', env: { APPDATA: 'X' }, home: '' }), /^X.pico-8$/);
});

test('reads both kinds of favourite line, with Windows line ends', () => {
  const favs = parseFavourites(
    '|                     |                     |0      |                 |templescore.p8       |templescore\r\n'
    + '|lootslime-1 |lootslime |1794 |moleman | |lootslime 1.01\r\n|bbs/1/15133.p8.png |15133 |0 |a | |Old\n');
  assert.deepEqual(favs, [
    { id: 'lootslime-1', author: 'moleman', title: 'lootslime 1.01' },
    { id: '15133', author: 'a', title: 'Old' },
  ]);
});

test('reads the activity log', () => {
  assert.deepEqual([...parsePlayed('2026-01-01 10:00:00 C:/a/pico-8/bbs/carts/Foo-2.p8.png\n iii\n2026 C:/a/carts/b.p8.png')], ['foo-2']);
});

test('only chosen SPLORE carts reach Your Games', (t) => {
  const { dataDir, games, store } = setup(t);
  const bbs = ['fav-1', 'played-0', 'seen-3'].map((n) => cart(path.join(dataDir, 'bbs', 'carts', `${n}.p8.png`)));
  cart(path.join(dataDir, 'bbs', '1', '15133.p8.png'));
  store.syncSplore(); // the first start, before anything was chosen
  fs.writeFileSync(path.join(dataDir, 'favourites.txt'), '|fav-1 |fav |0 |ann | |Fav Game\n|15133 |x |0 |b | |Old\n');
  fs.writeFileSync(path.join(dataDir, 'activity_log.txt'), `2026-01-01 10:00:00 ${bbs[1]}\n`);
  store.syncSplore();
  assert.deepEqual(fs.readdirSync(games).sort(), ['15133.p8.png', 'fav-1.p8.png', 'played-0.p8.png']);
  // A game deleted from Games stays deleted, until the player adds it again.
  fs.rmSync(path.join(games, 'fav-1.p8.png'));
  store.syncSplore();
  assert.equal(fs.existsSync(path.join(games, 'fav-1.p8.png')), false);
  assert.equal(store.addFromSplore('fav-1').ok, true);
  assert.equal(store.addFromSplore('seen-3').ok, true);
  assert.equal(store.addFromSplore('nope').code, 'NOT_LISTED');
  assert.equal(fs.readdirSync(games).length, 4);
  assert.equal(store.sploreCarts().carts.every((c) => c.inGames), true);
  const fav = store.sploreCarts().carts.find((c) => c.id === 'fav-1');
  assert.equal(fav.title, 'Fav Game');
  assert.equal(fav.gamePath, path.join(games, 'fav-1.p8.png'));
  assert.equal(store.sploreCarts().total, 4);
  assert.equal(store.sploreCarts(2).carts.length, 2);
});

test('games chosen in SPLORE before the first start stay out of Games', (t) => {
  const { dataDir, games, store } = setup(t);
  const [before, after] = ['before-0', 'after-0'].map((n) => cart(path.join(dataDir, 'bbs', 'carts', `${n}.p8.png`)));
  const log = path.join(dataDir, 'activity_log.txt');
  fs.writeFileSync(log, `2026-01-01 10:00:00 ${before}\n`);
  store.syncSplore();
  assert.equal(fs.existsSync(games), false);
  fs.appendFileSync(log, `2026-01-02 10:00:00 ${before}\n2026-01-02 11:00:00 ${after}\n`);
  store.syncSplore();
  assert.deepEqual(fs.readdirSync(games), ['after-0.p8.png']);
  assert.equal(store.addFromSplore('before-0').ok, true);
});

test('imports without overwriting', (t) => {
  const { elsewhere, games, loose, store } = setup(t);
  // Already loose beside the launcher, so it is not copied again.
  cart(path.join(loose, 'have-1.p8.png'), 'h');
  assert.equal(store.importCart(cart(path.join(elsewhere, 'have-1.p8.png'), 'h')).already, true);
  fs.writeFileSync(path.join(elsewhere, 'photo.p8.png'), 'not a png');
  const a = cart(path.join(elsewhere, 'game-1.p8.png'), 'a');
  assert.equal(store.importCart(a).path, path.join(games, 'game-1.p8.png'));
  assert.equal(store.importCart(a).already, true);
  const b = cart(path.join(elsewhere, 'game-1.p8 (1).png'), 'b');
  assert.equal(store.importCart(b).path, path.join(games, 'game-1_2.p8.png'));
  assert.equal(fs.readFileSync(path.join(games, 'game-1.p8.png'), 'latin1').endsWith('aIEND'), true);
  assert.equal(store.importCart(path.join(elsewhere, 'photo.p8.png')).code, 'NOT_A_CART');
  const half = cart(path.join(elsewhere, 'half-1.p8.png'));
  fs.truncateSync(half, 24);
  assert.equal(store.importCart(half).code, 'INCOMPLETE');
});

test('a cart favourited offline keeps a readable title', (t) => {
  const { dataDir, store } = setup(t);
  cart(path.join(dataDir, 'bbs', 'carts', 'slime_climb-2.p8.png'));
  // The line PICO-8 0.2.7 wrote for a cached cart.
  fs.writeFileSync(path.join(dataDir, 'favourites.txt'),
    '|slime_climb-2 |                     |0      |                 |[cache]/slime_climb-2.p8.png |slime_climb-2\r\n');
  const [found] = store.sploreCarts().carts;
  assert.equal(found.reason, 'favourite');
  assert.equal(found.title, 'slime climb');
});

test('missing folders are fine', (t) => {
  const { store } = setup(t);
  assert.deepEqual(store.sploreCarts(), { carts: [], total: 0 });
});
