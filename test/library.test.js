'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCredits, titleFromFilename } = require('../src/main/cart');
const { scanFolders } = require('../src/main/library');

test('reads credits from the opening comments only', () => {
  assert.deepEqual(parseCredits('-- my game\n-- by someone\nx=1'), { title: 'my game', author: 'someone' });
  assert.deepEqual(parseCredits('--my game\nx=1'), { title: 'my game', author: null });
  assert.deepEqual(parseCredits('x=1\n-- by someone'), { title: null, author: null });
  assert.deepEqual(parseCredits('\n-- Climb\n-- Version 1.2\n-- Music by A\n-- Game by B\n'), { title: 'Climb', author: 'B' });
  assert.deepEqual(parseCredits(''), { title: null, author: null });
});

test('falls back to a readable file name', () => {
  assert.equal(titleFromFilename('some_game-12.p8.png'), 'some game');
});

test('scans nested folders, skips other files, keeps unreadable carts, removes repeats', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carts-'));
  fs.mkdirSync(path.join(dir, 'bbs', '1'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'bbs', '1', 'broken_one-3.p8.png'), 'nope');
  fs.writeFileSync(path.join(dir, 'photo.png'), 'nope');
  const carts = await scanFolders([dir, path.join(dir, 'bbs'), path.join(dir, 'missing')]);
  assert.deepEqual(carts.map((c) => c.title), ['broken one']);
  fs.rmSync(dir, { recursive: true });
});

// Real cartridges are not part of the source. Point TEST_CARTS at a folder with them.
test('reads real cartridges', { skip: !process.env.TEST_CARTS }, async () => {
  for (const c of await scanFolders([process.env.TEST_CARTS])) console.log(c.title, '|', c.author);
});
