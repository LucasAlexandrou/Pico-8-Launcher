'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFolders, gamesFolderIsNew } = require('../src/main/app-folders');
const { addStarterGame } = require('../src/main/starter');

const GAME = 'penguin_dodger.p8.png';

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const values = {};
  return { root, settings: { get: (k) => values[k], set: (k, v) => { values[k] = v; } } };
}

test('an existing Games folder is left alone, now and later', (t) => {
  const { root, settings } = setup(t);
  fs.mkdirSync(path.join(root, 'Games'));
  const { games } = createFolders([root]);
  assert.equal(gamesFolderIsNew(), false);
  addStarterGame({ settings, games, isNew: gamesFolderIsNew() });
  addStarterGame({ settings, games, isNew: true });
  assert.deepEqual(fs.readdirSync(games), []);
});

test('a new Games folder starts with one game, which stays deleted', (t) => {
  const { root, settings } = setup(t);
  const { games } = createFolders([root]);
  assert.equal(gamesFolderIsNew(), true);
  addStarterGame({ settings, games, isNew: true });
  assert.deepEqual(fs.readdirSync(games), [GAME]);
  fs.rmSync(path.join(games, GAME));
  addStarterGame({ settings, games, isNew: true });
  assert.deepEqual(fs.readdirSync(games), []);
});
